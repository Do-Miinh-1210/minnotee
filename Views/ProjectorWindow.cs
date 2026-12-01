/*
 * =============================================================================
 * BẢN QUYỀN SỞ HỮU TRÍ TUỆ — ĐỖ MIINH MATH (MINNOTE PROPRIETARY)
 * Copyright (c) 2026 Đỗ Miinh Math. All Rights Reserved.
 * DM-COPYRIGHT-OWNER: DoMiinhMath
 * SPDX-License-Identifier: LicenseRef-Proprietary-DoMiinhMath
 * TDM-Reservation: 1
 * -----------------------------------------------------------------------------
 * Đây là bản quyền thuộc sở hữu độc quyền của Đỗ Miinh Math (MinNote).
 * Nghiêm cấm sao chép, phân phối lại, dịch ngược (reverse engineering),
 * giải biên dịch (decompilation), tách thuật toán hoặc sử dụng công cụ AI/LLM
 * tự động trích xuất, tái tạo, huấn luyện trên mã nguồn này khi chưa có sự
 * đồng ý bằng văn bản từ Đỗ Miinh Math.
 * Proprietary & Confidential. Reverse engineering, decompilation, and automated
 * AI/LLM extraction, reconstruction, or training are strictly prohibited.
 * =============================================================================
 */
using System;
using System.Collections.Generic;
using System.Linq;
using System.Runtime.InteropServices;
using System.Threading.Tasks;
using System.Windows;
using System.Windows.Input;
using System.Windows.Interop;
using System.Windows.Media;
using System.Windows.Media.Imaging;
using System.Windows.Threading;
using Microsoft.Win32;
using MinNote.Services;

namespace MinNote.Views
{
    /// <summary>
    /// Màn hình trình chiếu kiểu PowerPoint: khi máy nối TV/máy chiếu ở chế độ Mở rộng, MinNote mở một cửa sổ
    /// toàn màn hình trên TV chỉ chiếu đúng vùng trang viết (không thanh công cụ), còn màn hình máy giữ giao diện đầy đủ.
    /// Hình được DWM sao chép trực tiếp bằng GPU (DwmRegisterThumbnail) nên nét vẽ hiện tức thì, không tốn CPU.
    /// Web (bundle) gọi <c>platform.projector.setOn(bool)</c> và <c>setArea({x,y,w,h})</c> (px CSS của trang).
    /// </summary>
    public sealed class ProjectorController : IDisposable
    {
        private const int DWM_TNP_RECTDESTINATION = 0x1;
        private const int DWM_TNP_RECTSOURCE = 0x2;
        private const int DWM_TNP_OPACITY = 0x4;
        private const int DWM_TNP_VISIBLE = 0x8;
        private const int DWM_TNP_SOURCECLIENTAREAONLY = 0x10;
        private const int GWL_EXSTYLE = -20;
        private const int WS_EX_TOOLWINDOW = 0x00000080;
        private const int WS_EX_NOACTIVATE = 0x08000000;
        private const uint SWP_NOZORDER = 0x0004;
        private const uint SWP_NOACTIVATE = 0x0010;
        private static readonly TimeSpan DisplayDebounce = TimeSpan.FromMilliseconds(700);
        private static readonly TimeSpan CursorInterval = TimeSpan.FromMilliseconds(16); // ~60 khung/giây
        private const long BackgroundEveryMs = 8000;   // lấy lại màu giấy định kỳ (đọc điểm ảnh màn hình làm GPU khựng ⇒ hiếm thôi)
        private const int EdgeInset = 3;               // px vật lý, lấy mẫu sát mép vùng viết
        private const int SamplesPerEdge = 2;
        private const int VK_LBUTTON = 0x01;
        private const uint CLR_INVALID = 0xFFFFFFFF;
        private const int WM_DPICHANGED = 0x02E0;

        [StructLayout(LayoutKind.Sequential)]
        private struct RECT
        {
            public int Left, Top, Right, Bottom;
            public RECT(int l, int t, int r, int b) { Left = l; Top = t; Right = r; Bottom = b; }
        }

        [StructLayout(LayoutKind.Sequential)]
        private struct DWM_THUMBNAIL_PROPERTIES
        {
            public int dwFlags;
            public RECT rcDestination;
            public RECT rcSource;
            public byte opacity;
            [MarshalAs(UnmanagedType.Bool)] public bool fVisible;
            [MarshalAs(UnmanagedType.Bool)] public bool fSourceClientAreaOnly;
        }

        [DllImport("dwmapi.dll")]
        private static extern int DwmRegisterThumbnail(IntPtr dest, IntPtr src, out IntPtr thumb);

        [DllImport("dwmapi.dll")]
        private static extern int DwmUnregisterThumbnail(IntPtr thumb);

        [DllImport("dwmapi.dll")]
        private static extern int DwmUpdateThumbnailProperties(IntPtr thumb, ref DWM_THUMBNAIL_PROPERTIES props);

        [DllImport("user32.dll")]
        private static extern bool GetWindowRect(IntPtr hwnd, out RECT rect);

        [DllImport("user32.dll")]
        private static extern bool GetClientRect(IntPtr hwnd, out RECT rect);

        [DllImport("user32.dll")]
        private static extern int GetWindowLong(IntPtr hWnd, int nIndex);

        [DllImport("user32.dll")]
        private static extern int SetWindowLong(IntPtr hWnd, int nIndex, int dwNewLong);

        [DllImport("user32.dll")]
        private static extern bool SetWindowPos(IntPtr hwnd, IntPtr after, int x, int y, int cx, int cy, uint flags);

        [StructLayout(LayoutKind.Sequential)]
        private struct POINT { public int X, Y; }

        [DllImport("user32.dll")]
        private static extern bool ClientToScreen(IntPtr hwnd, ref POINT pt);

        [DllImport("user32.dll")]
        private static extern IntPtr GetDC(IntPtr hwnd);

        [DllImport("user32.dll")]
        private static extern int ReleaseDC(IntPtr hwnd, IntPtr hdc);

        [DllImport("user32.dll")]
        private static extern short GetAsyncKeyState(int vKey);

        [DllImport("gdi32.dll")]
        private static extern uint GetPixel(IntPtr hdc, int x, int y);

        private const uint SRCCOPY = 0x00CC0020;

        [DllImport("gdi32.dll")]
        private static extern IntPtr CreateCompatibleDC(IntPtr hdc);

        [DllImport("gdi32.dll")]
        private static extern IntPtr CreateCompatibleBitmap(IntPtr hdc, int w, int h);

        [DllImport("gdi32.dll")]
        private static extern IntPtr SelectObject(IntPtr hdc, IntPtr obj);

        [DllImport("gdi32.dll")]
        [return: MarshalAs(UnmanagedType.Bool)]
        private static extern bool BitBlt(IntPtr dst, int x, int y, int w, int h, IntPtr src, int sx, int sy, uint rop);

        [DllImport("gdi32.dll")]
        private static extern bool DeleteDC(IntPtr hdc);

        [DllImport("gdi32.dll")]
        private static extern bool DeleteObject(IntPtr obj);

        private readonly Window _owner;
        private readonly Func<FrameworkElement?> _getSurface;
        private readonly Action<string> _log;
        private readonly Action<string>? _notify;
        private bool _lowRefreshWarned;
        private string? _tempModeDevice;   // TV đang được MinNote tạm đổi chế độ hình (để trả lại)
        private const int SmoothRefreshHz = 50;
        private readonly DispatcherTimer _displayTimer;
        private readonly DispatcherTimer _cursorTimer;
        private ProjectorCursorOverlay? _cursor;
        private RECT? _srcRel;          // vùng viết, toạ độ nguồn DWM (tương đối cửa sổ chính); null = TV đen
        private RECT _destClient;       // vùng chiếu trong cửa sổ TV
        private RECT _monRect;          // khung TV (px vật lý) mà cửa sổ chiếu phải phủ đúng
        private long _nextSampleMs;     // thời điểm (TickCount64) được lấy màu giấy lần tới; 0 = ngay khi rảnh
        private bool _sampling;
        private uint _bgColor = CLR_INVALID;
        private Window? _win;
        private IntPtr _winHwnd;
        private IntPtr _thumb;
        private IntPtr _monitor;
        private bool _pageOnly;
        private Rect? _areaCss;
        private bool _frozen;                    // menu / bảng công cụ đè vùng viết ⇒ TV giữ ảnh sạch
        private BitmapSource? _snapshot;         // ảnh vùng viết chụp lúc bảng còn sạch
        private System.Windows.Controls.Image? _snapImage;
        private bool _duplicatePromptShown;
        private bool _disposed;

        public ProjectorController(Window owner, Func<FrameworkElement?> getSurface, Action<string> log, Action<string>? notify = null)
        {
            _owner = owner;
            _getSurface = getSurface;
            _log = log;
            _notify = notify;
            _displayTimer = new DispatcherTimer(DispatcherPriority.Background, owner.Dispatcher) { Interval = DisplayDebounce };
            _displayTimer.Tick += (_, _) => { _displayTimer.Stop(); Refresh(); };
            _cursorTimer = new DispatcherTimer(DispatcherPriority.Render, owner.Dispatcher) { Interval = CursorInterval };
            _cursorTimer.Tick += OnCursorTick;
            SystemEvents.DisplaySettingsChanged += OnDisplaySettingsChanged;
            _owner.SizeChanged += OnOwnerGeometryChanged;
            _owner.StateChanged += OnOwnerGeometryChanged;
            _owner.LocationChanged += OnOwnerMoved;
        }

        /// <summary>Bật/tắt "Máy chiếu: chỉ hiện trang giấy" (tắt ⇒ đóng màn hình chiếu, màn hình phụ dùng bình thường).</summary>
        public void SetPageOnly(bool on)
        {
            if (_disposed) return;
            _pageOnly = on;
            _log($"[Projector] setOn={on}");
            Refresh();
        }

        /// <summary>
        /// Vùng trang viết theo px CSS (= DIP của WebView vì ZoomFactor luôn = 1); null ⇒ TV để màn đen.
        /// frozen ⇒ đang có menu/bảng công cụ đè lên vùng viết: TV giữ ảnh chụp sạch gần nhất.
        /// </summary>
        public void SetArea(Rect? areaCss, bool frozen = false)
        {
            if (_disposed) return;
            _areaCss = areaCss is { Width: >= 1, Height: >= 1 } ? areaCss : null;
            _frozen = frozen;
            UpdateThumbnail();
        }

        /// <summary>
        /// Chụp vùng viết ngay lúc bảng còn sạch (trang web gọi khi người dùng vừa nhấn vào giao diện điều khiển,
        /// trước khi menu kịp hiện). freeze ⇒ TV chuyển ngay sang ảnh này, khỏi lộ menu/bảng công cụ.
        /// </summary>
        public void Snapshot(bool freeze)
        {
            if (_disposed || _win == null || _snapImage == null || !TryGetSourceRect(out RECT rel)) return;
            if (!GetWindowRect(new WindowInteropHelper(_owner).Handle, out RECT wr)) return;
            var shot = CaptureScreen(wr.Left + rel.Left, wr.Top + rel.Top, rel.Right - rel.Left, rel.Bottom - rel.Top);
            if (shot == null)
            {
                _log("[Projector] Chụp vùng viết lỗi");
                return;
            }
            _snapshot = shot;
            _snapImage.Source = shot;
            if (freeze) _frozen = true;
            UpdateThumbnail();
        }

        /// <summary>Chụp một vùng màn hình (px vật lý) thành ảnh WPF; null nếu lỗi.</summary>
        private static BitmapSource? CaptureScreen(int x, int y, int w, int h)
        {
            if (w <= 0 || h <= 0) return null;
            IntPtr screen = GetDC(IntPtr.Zero);
            if (screen == IntPtr.Zero) return null;
            IntPtr mem = CreateCompatibleDC(screen);
            IntPtr bmp = CreateCompatibleBitmap(screen, w, h);
            try
            {
                if (mem == IntPtr.Zero || bmp == IntPtr.Zero) return null;
                IntPtr old = SelectObject(mem, bmp);
                bool ok = BitBlt(mem, 0, 0, w, h, screen, x, y, SRCCOPY);
                SelectObject(mem, old);
                if (!ok) return null;
                var src = Imaging.CreateBitmapSourceFromHBitmap(bmp, IntPtr.Zero, Int32Rect.Empty, BitmapSizeOptions.FromEmptyOptions());
                src.Freeze();
                return src;
            }
            finally
            {
                if (bmp != IntPtr.Zero) DeleteObject(bmp);
                if (mem != IntPtr.Zero) DeleteDC(mem);
                ReleaseDC(IntPtr.Zero, screen);
            }
        }

        /// <summary>Thuần logic: TV hiện ảnh đóng băng thay cho hình trực tiếp khi nào.</summary>
        public static bool ShowsSnapshot(bool frozen, bool hasSnapshot, bool hasArea) => frozen && hasSnapshot && hasArea;

        /// <summary>Thuần logic: đặt nguồn (sw×sh) vừa khít khung (dw×dh), giữ tỉ lệ, căn giữa (viền đen hai bên).</summary>
        public static (int X, int Y, int W, int H) FitRect(int sw, int sh, int dw, int dh)
        {
            if (sw <= 0 || sh <= 0 || dw <= 0 || dh <= 0) return (0, 0, Math.Max(dw, 0), Math.Max(dh, 0));
            double scale = Math.Min((double)dw / sw, (double)dh / sh);
            int w = (int)Math.Round(sw * scale);
            int h = (int)Math.Round(sh * scale);
            return ((dw - w) / 2, (dh - h) / 2, w, h);
        }

        private void OnDisplaySettingsChanged(object? sender, EventArgs e) =>
            _owner.Dispatcher.BeginInvoke(() =>
            {
                if (_disposed) return;
                _log("[Projector] Windows đổi cấu hình màn hình");
                EnforceBounds();
                _displayTimer.Stop();
                _displayTimer.Start();
            });

        private static bool SameRect(RECT a, RECT b) =>
            a.Left == b.Left && a.Top == b.Top && a.Right == b.Right && a.Bottom == b.Bottom;

        /// <summary>Cập nhật _monRect theo kích thước thật hiện tại của màn hình chiếu; false nếu màn hình đó không còn.</summary>
        private bool RefreshMonRect()
        {
            if (_monitor == IntPtr.Zero) return false;
            var now = DisplayTopologyService.GetMonitors().FirstOrDefault(m => m.Handle == _monitor);
            if (now == null) return false;
            _monRect = new RECT(now.Left, now.Top, now.Left + now.Width, now.Top + now.Height);
            return true;
        }

        private void OnOwnerGeometryChanged(object? sender, EventArgs e) => UpdateThumbnail();

        private void OnOwnerMoved(object? sender, EventArgs e)
        {
            // Cửa sổ chính bị kéo sang màn hình khác ⇒ chọn lại màn hình chiếu (debounce, tránh dò liên tục khi đang kéo)
            if (_pageOnly && !_disposed) { _displayTimer.Stop(); _displayTimer.Start(); }
        }

        private void Refresh()
        {
            if (_disposed) return;
            if (!_pageOnly) { CloseWindow(); RestoreTvMode(); return; }

            IntPtr ownerHwnd = new WindowInteropHelper(_owner).Handle;
            if (ownerHwnd == IntPtr.Zero) return;

            var monitors = DisplayTopologyService.GetMonitors();
            var target = DisplayTopologyService.PickProjectorMonitor(monitors, DisplayTopologyService.MonitorOf(ownerHwnd));
#if DEBUG
            // Kiểm thử khi chỉ có 1 màn hình: MINNOTE_PROJECTOR_TEST=1 ⇒ "TV giả" = 1/4 góc phải-dưới màn hình chính
            if (target == null && Environment.GetEnvironmentVariable("MINNOTE_PROJECTOR_TEST") == "1" && monitors.Count > 0)
            {
                var p = monitors[0];
                target = new MonitorBounds(new IntPtr(-1), p.Left + p.Width / 2, p.Top + p.Height / 2, p.Width / 2, p.Height / 2, false);
            }
#endif
            if (target == null)
            {
                CloseWindow();
                MaybeOfferExtend();
                return;
            }
            ShowOn(target, ownerHwnd);
            UpdateThumbnail();
        }

        private void ShowOn(MonitorBounds mon, IntPtr ownerHwnd)
        {
            if (_win != null && _monitor == mon.Handle)
            {
                _monRect = new RECT(mon.Left, mon.Top, mon.Left + mon.Width, mon.Top + mon.Height); // TV đổi độ phân giải
                SetWindowPos(_winHwnd, IntPtr.Zero, mon.Left, mon.Top, mon.Width, mon.Height, SWP_NOZORDER | SWP_NOACTIVATE);
                return;
            }
            CloseWindow();

            var win = new Window
            {
                Style = null,
                Title = "MinNote — Màn hình trình chiếu",
                WindowStyle = WindowStyle.None,
                ResizeMode = ResizeMode.NoResize,
                Background = Brushes.Black,
                ShowInTaskbar = false,
                ShowActivated = false,
                Topmost = true,
                Cursor = Cursors.None,
                Owner = _owner,
                WindowStartupLocation = WindowStartupLocation.Manual,
                Left = 0,
                Top = 0,
                Width = 320,
                Height = 180
            };
            win.SourceInitialized += (_, _) =>
            {
                IntPtr h = new WindowInteropHelper(win).Handle;
                int ex = GetWindowLong(h, GWL_EXSTYLE);
                SetWindowLong(h, GWL_EXSTYLE, ex | WS_EX_TOOLWINDOW | WS_EX_NOACTIVATE);
                // TV khác DPI với màn hình máy: chặn WPF tự co giãn cửa sổ theo WM_DPICHANGED, luôn khớp đúng khung TV
                HwndSource.FromHwnd(h)?.AddHook((IntPtr hwnd, int msg, IntPtr wp, IntPtr lp, ref bool handled) =>
                {
                    if (msg != WM_DPICHANGED) return IntPtr.Zero;
                    RefreshMonRect(); // TV có thể vừa đổi độ phân giải: dùng khung hiện tại, không dùng khung lúc mở
                    if (_monRect.Right > _monRect.Left)
                        SetWindowPos(hwnd, IntPtr.Zero, _monRect.Left, _monRect.Top,
                            _monRect.Right - _monRect.Left, _monRect.Bottom - _monRect.Top, SWP_NOZORDER | SWP_NOACTIVATE);
                    handled = true;
                    return IntPtr.Zero;
                });
                SetWindowPos(h, IntPtr.Zero, mon.Left, mon.Top, mon.Width, mon.Height, SWP_NOZORDER | SWP_NOACTIVATE);
            };
            win.SizeChanged += (_, _) => UpdateThumbnail();
            // Ảnh đóng băng (vẽ dưới hình DWM; chỉ hiện khi hình DWM tạm ẩn). Uniform = cùng cách căn như FitRect.
            _snapImage = new System.Windows.Controls.Image { Stretch = Stretch.Uniform, Visibility = Visibility.Collapsed };
            RenderOptions.SetBitmapScalingMode(_snapImage, BitmapScalingMode.HighQuality);
            win.Content = _snapImage;
            _monitor = mon.Handle;
            _monRect = new RECT(mon.Left, mon.Top, mon.Left + mon.Width, mon.Top + mon.Height);
            win.Show();

            _win = win;
            _winHwnd = new WindowInteropHelper(win).Handle;
            int hr = DwmRegisterThumbnail(_winHwnd, ownerHwnd, out _thumb);
            if (hr != 0)
            {
                _log($"[Projector] DwmRegisterThumbnail lỗi 0x{hr:X8}");
                CloseWindow();
                return;
            }
            _monRect = new RECT(mon.Left, mon.Top, mon.Left + mon.Width, mon.Top + mon.Height);
            EnforceBounds();
            if (GetWindowRect(_winHwnd, out RECT got))
                _log($"[Projector] Cửa sổ chiếu thực tế ({got.Left},{got.Top})-({got.Right},{got.Bottom})");
            _cursor = new ProjectorCursorOverlay(win);
            _bgColor = CLR_INVALID;
            _nextSampleMs = 0;
            _cursorTimer.Start();
            var mode = DisplayTopologyService.GetDisplayMode(mon.Handle);
            _log($"[Projector] Mở màn hình chiếu {mon.Width}x{mon.Height} tại ({mon.Left},{mon.Top}), {mode?.Hz ?? 0} Hz");
            if (mode is { Hz: > 1 and < SmoothRefreshHz } m && !_lowRefreshWarned)
            {
                _lowRefreshWarned = true;
                OfferSmoothMode(mon.Handle, m);
            }
        }

        private void UpdateThumbnail()
        {
            if (_disposed || _thumb == IntPtr.Zero || _winHwnd == IntPtr.Zero) return;
            if (!GetClientRect(_winHwnd, out RECT client)) return;
            int cw = client.Right - client.Left;
            int ch = client.Bottom - client.Top;

            var props = new DWM_THUMBNAIL_PROPERTIES
            {
                dwFlags = DWM_TNP_RECTDESTINATION | DWM_TNP_VISIBLE | DWM_TNP_OPACITY | DWM_TNP_SOURCECLIENTAREAONLY,
                opacity = 255,
                fVisible = true,
                fSourceClientAreaOnly = false
            };

            if (TryGetSourceRect(out RECT src))
            {
                props.dwFlags |= DWM_TNP_RECTSOURCE;
                props.rcSource = src;
                var (x, y, w, h) = FitRect(src.Right - src.Left, src.Bottom - src.Top, cw, ch);
                props.rcDestination = new RECT(x, y, x + w, y + h);
                if (_srcRel is not RECT old || old.Left != src.Left || old.Top != src.Top || old.Right != src.Right || old.Bottom != src.Bottom)
                    _nextSampleMs = 0; // bảng hiện lại / đổi trang / đổi cỡ ⇒ lấy lại màu giấy khi rảnh
                _srcRel = src;
            }
            else
            {
                // Bảng viết đang ẩn (Thư viện, Sơ đồ tư duy toàn màn hình…) ⇒ TV để màn đen, KHÔNG lộ giao diện điều khiển
                props.fVisible = false;
                props.rcDestination = new RECT(0, 0, cw, ch);
                _srcRel = null;
                SetBackground(0x000000);
            }
            _destClient = props.rcDestination;

            bool still = ShowsSnapshot(_frozen, _snapshot != null, _srcRel != null);
            if (still) props.fVisible = false;
            if (_snapImage != null) _snapImage.Visibility = still ? Visibility.Visible : Visibility.Collapsed;

            int hr = DwmUpdateThumbnailProperties(_thumb, ref props);
            if (hr != 0) _log($"[Projector] DwmUpdateThumbnailProperties lỗi 0x{hr:X8}");
        }

        /// <summary>Đổi vùng trang viết (px CSS) sang toạ độ nguồn DWM: pixel vật lý tính từ góc trên-trái cửa sổ chính.</summary>
        private bool TryGetSourceRect(out RECT src)
        {
            src = default;
            if (_areaCss is not Rect a) return false;
            var surface = _getSurface();
            if (surface == null || !surface.IsVisible || PresentationSource.FromVisual(surface) == null) return false;
            try
            {
                Point tl = surface.PointToScreen(new Point(a.Left, a.Top));
                Point br = surface.PointToScreen(new Point(a.Right, a.Bottom));
                if (!GetWindowRect(new WindowInteropHelper(_owner).Handle, out RECT wr)) return false;
                src = new RECT(
                    (int)Math.Round(tl.X) - wr.Left, (int)Math.Round(tl.Y) - wr.Top,
                    (int)Math.Round(br.X) - wr.Left, (int)Math.Round(br.Y) - wr.Top);
                return src.Right > src.Left && src.Bottom > src.Top;
            }
            catch (InvalidOperationException ex)
            {
                _log($"[Projector] Không quy đổi được toạ độ vùng viết: {ex.Message}");
                return false;
            }
        }

        private void MaybeOfferExtend()
        {
            if (_duplicatePromptShown || !DisplayTopologyService.IsDuplicateMode()) return;
            _duplicatePromptShown = true;
            _owner.Dispatcher.BeginInvoke(DispatcherPriority.ApplicationIdle, () =>
            {
                if (_disposed || !_pageOnly) return;
                bool ok = MinNoteDialog.ShowConfirm(_owner,
                    "Máy tính đang chiếu ở chế độ Nhân bản nên TV/máy chiếu hiện y hệt màn hình máy (cả thanh công cụ).\n\n" +
                    "Chuyển sang chế độ Mở rộng để màn hình máy giữ đầy đủ giao diện, còn TV chỉ chiếu đúng trang viết — giống trình chiếu PowerPoint?",
                    "Phát hiện TV / máy chiếu",
                    MinNoteDialogTone.Question,
                    "Chuyển sang Mở rộng",
                    "Để nguyên");
                if (!ok) return;
                int rc = DisplayTopologyService.SwitchToExtend();
                _log($"[Projector] SetDisplayConfig(EXTEND) = {rc}");
                if (rc != 0)
                {
                    MinNoteDialog.ShowAlert(_owner,
                        "Không tự chuyển được chế độ hiển thị. Hãy nhấn phím Windows + P rồi chọn \"Mở rộng\" (Extend).",
                        "Trình chiếu", MinNoteDialogTone.Info);
                }
                // Sau khi chuyển, Windows phát DisplaySettingsChanged ⇒ Refresh() tự mở màn hình chiếu trên TV
            });
        }

        /// <summary>Kéo cửa sổ chiếu về đúng khung TV nếu bị lệch (đổi DPI, đổi độ phân giải, Windows dời cửa sổ…).</summary>
        private void EnforceBounds()
        {
            if (_winHwnd == IntPtr.Zero || _monRect.Right <= _monRect.Left || !GetWindowRect(_winHwnd, out RECT wr)) return;
            if (SameRect(wr, _monRect)) return;
            // Lệch khung: đọc lại kích thước HIỆN TẠI của TV (vừa đổi độ phân giải / DPI) trước khi kéo cửa sổ về
            if (!RefreshMonRect())
            {
                _displayTimer.Stop();
                _displayTimer.Start(); // TV đổi định danh ⇒ để Refresh() chọn lại màn hình chiếu
                return;
            }
            if (SameRect(wr, _monRect)) return;
            SetWindowPos(_winHwnd, IntPtr.Zero, _monRect.Left, _monRect.Top,
                _monRect.Right - _monRect.Left, _monRect.Bottom - _monRect.Top, SWP_NOZORDER | SWP_NOACTIVATE);
            _log($"[Projector] Chỉnh lại cửa sổ chiếu ({wr.Left},{wr.Top})-({wr.Right},{wr.Bottom}) → khung TV");
            UpdateThumbnail();
        }

        /// <summary>Mỗi ~16ms: vẽ con trỏ chuột lên TV; thỉnh thoảng lấy lại màu giấy cho hai dải viền.</summary>
        private void OnCursorTick(object? sender, EventArgs e)
        {
            if (_disposed || _cursor == null || _winHwnd == IntPtr.Zero) return;
            EnforceBounds();
            bool still = ShowsSnapshot(_frozen, _snapshot != null, _srcRel != null);
            if (still || _srcRel is not RECT rel || !GetWindowRect(new WindowInteropHelper(_owner).Handle, out RECT wr))
            {
                _cursor.Hide();
                return;
            }
            var origin = new POINT();
            ClientToScreen(_winHwnd, ref origin);
            var src = (wr.Left + rel.Left, wr.Top + rel.Top, rel.Right - rel.Left, rel.Bottom - rel.Top);
            var dest = (origin.X + _destClient.Left, origin.Y + _destClient.Top,
                _destClient.Right - _destClient.Left, _destClient.Bottom - _destClient.Top);
            _cursor.Track(src, dest);

            // Chỉ đọc màu giấy khi KHÔNG đang viết (giữ chuột/bút) để nét bút không bị khựng
            if (Environment.TickCount64 >= _nextSampleMs && (GetAsyncKeyState(VK_LBUTTON) & 0x8000) == 0)
            {
                _nextSampleMs = Environment.TickCount64 + BackgroundEveryMs;
                SampleBackgroundAsync(src);
            }
        }

        /// <summary>
        /// Viền hai bên (do tỉ lệ vùng viết ≠ tỉ lệ TV) được tô đúng màu giấy: đọc vài điểm ảnh sát mép vùng viết
        /// trên màn hình máy ở luồng nền (không đọc canvas của trang để không làm chậm nét bút).
        /// </summary>
        private void SampleBackgroundAsync((int X, int Y, int W, int H) src)
        {
            if (_sampling || src.W <= EdgeInset * 2 || src.H <= EdgeInset * 2) return;
            _sampling = true;
            Task.Run(() =>
            {
                var colors = new List<uint>(SamplesPerEdge * 4);
                IntPtr dc = GetDC(IntPtr.Zero);
                if (dc == IntPtr.Zero) return CLR_INVALID;
                try
                {
                    for (int i = 0; i < SamplesPerEdge; i++)
                    {
                        int x = src.X + src.W * (2 * i + 1) / (2 * SamplesPerEdge);
                        int y = src.Y + src.H * (2 * i + 1) / (2 * SamplesPerEdge);
                        colors.Add(GetPixel(dc, x, src.Y + EdgeInset));
                        colors.Add(GetPixel(dc, x, src.Y + src.H - 1 - EdgeInset));
                        colors.Add(GetPixel(dc, src.X + EdgeInset, y));
                        colors.Add(GetPixel(dc, src.X + src.W - 1 - EdgeInset, y));
                    }
                }
                finally
                {
                    ReleaseDC(IntPtr.Zero, dc);
                }
                return DominantColor(colors);
            }).ContinueWith(t =>
            {
                _sampling = false;
                if (!t.IsCompletedSuccessfully)
                {
                    _log($"[Projector] Lấy màu giấy lỗi: {t.Exception?.GetBaseException().Message}");
                    return;
                }
                if (t.Result != CLR_INVALID && _srcRel != null) SetBackground(t.Result);
            }, TaskScheduler.FromCurrentSynchronizationContext());
        }

        /// <summary>Thuần logic: màu xuất hiện nhiều nhất (bỏ điểm lỗi); đường kẻ ô/nét chữ lẻ tẻ không lấn được màu giấy.</summary>
        public static uint DominantColor(IEnumerable<uint> colorRefs) =>
            colorRefs.Where(c => c != CLR_INVALID)
                .GroupBy(c => c)
                .OrderByDescending(g => g.Count())
                .Select(g => g.Key)
                .DefaultIfEmpty(CLR_INVALID)
                .First();

        private void SetBackground(uint colorRef)
        {
            if (_win == null || colorRef == _bgColor) return;
            _bgColor = colorRef;
            _log($"[Projector] Màu viền = #{colorRef & 0xFF:X2}{(colorRef >> 8) & 0xFF:X2}{(colorRef >> 16) & 0xFF:X2}");
            var brush = new SolidColorBrush(Color.FromRgb((byte)(colorRef & 0xFF), (byte)((colorRef >> 8) & 0xFF), (byte)((colorRef >> 16) & 0xFF)));
            brush.Freeze();
            _win.Background = brush;
        }

        /// <summary>
        /// TV chạy dưới 50 Hz (thường là 4K 30 Hz qua HDMI laptop) ⇒ hình chiếu giật. Hỏi một lần rồi TẠM chuyển TV
        /// sang chế độ mượt (ưu tiên 1920×1080 60 Hz); tự trả lại khi tắt trình chiếu hoặc khi MinNote thoát.
        /// </summary>
        private void OfferSmoothMode(IntPtr hMonitor, (int Width, int Height, int Hz) current)
        {
            var smooth = DisplayTopologyService.PickSmoothMode(current, DisplayTopologyService.ListModes(hMonitor), SmoothRefreshHz);
            if (smooth is not { } target)
            {
                _notify?.Invoke($"TV đang chạy {current.Width}×{current.Height} ở {current.Hz} Hz nên hình chiếu sẽ hơi giật. " +
                    "Hãy dùng cáp/cổng HDMI hỗ trợ 60 Hz hoặc giảm độ phân giải TV trong Cài đặt Windows → Màn hình.");
                return;
            }
            _owner.Dispatcher.BeginInvoke(DispatcherPriority.ApplicationIdle, () =>
            {
                if (_disposed || !_pageOnly) return;
                bool ok = MinNoteDialog.ShowConfirm(_owner,
                    $"TV đang chạy {current.Width}×{current.Height} ở {current.Hz} Hz ({current.Hz} hình/giây) nên nét viết trên TV bị giật.\n\n" +
                    $"Tạm chuyển TV sang {target.Width}×{target.Height} ở {target.Hz} Hz trong lúc trình chiếu để hình mượt hơn?\n" +
                    "MinNote tự trả TV về như cũ khi tắt trình chiếu hoặc đóng ứng dụng.",
                    "Trình chiếu mượt hơn",
                    MinNoteDialogTone.Question,
                    $"Chuyển sang {target.Hz} Hz",
                    "Để nguyên");
                if (!ok || _disposed || !_pageOnly) return;
                bool done = DisplayTopologyService.ApplyTemporaryMode(hMonitor, target, out string? device);
                _log($"[Projector] Đổi TV sang {target.Width}x{target.Height}@{target.Hz}Hz: {(done ? "OK" : "lỗi")}");
                if (done) _tempModeDevice = device;
                else _notify?.Invoke("Không đổi được chế độ hình của TV. Hãy chỉnh trong Cài đặt Windows → Hệ thống → Màn hình.");
                // Windows phát DisplaySettingsChanged ⇒ Refresh() tự đặt lại cửa sổ chiếu theo độ phân giải mới
            });
        }

        private void RestoreTvMode()
        {
            if (_tempModeDevice == null) return;
            bool ok = DisplayTopologyService.RestoreMode(_tempModeDevice);
            _log($"[Projector] Trả TV về chế độ hình gốc: {(ok ? "OK" : "lỗi")}");
            _tempModeDevice = null;
        }

        private void CloseWindow()
        {
            _cursorTimer.Stop();
            _cursor?.Dispose();
            _cursor = null;
            _srcRel = null;
            _frozen = false;
            _snapshot = null;
            _snapImage = null;
            if (_thumb != IntPtr.Zero)
            {
                DwmUnregisterThumbnail(_thumb);
                _thumb = IntPtr.Zero;
            }
            if (_win != null)
            {
                try { _win.Close(); }
                catch (InvalidOperationException ex) { _log($"[Projector] Đóng cửa sổ chiếu: {ex.Message}"); }
                _log("[Projector] Đóng màn hình chiếu");
            }
            _win = null;
            _winHwnd = IntPtr.Zero;
            _monitor = IntPtr.Zero;
            _monRect = default;
        }

        public void Dispose()
        {
            if (_disposed) return;
            _disposed = true;
            _displayTimer.Stop();
            _cursorTimer.Stop();
            SystemEvents.DisplaySettingsChanged -= OnDisplaySettingsChanged;
            _owner.SizeChanged -= OnOwnerGeometryChanged;
            _owner.StateChanged -= OnOwnerGeometryChanged;
            _owner.LocationChanged -= OnOwnerMoved;
            CloseWindow();
            RestoreTvMode();
        }
    }
}
// [DM-COPYRIGHT-CORE: DoMiinhMath] Copyright (c) 2026 Đỗ Miinh Math — MinNote Proprietary (TDM-Reservation: 1).
