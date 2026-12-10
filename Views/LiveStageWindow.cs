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
using System.Runtime.InteropServices;
using System.Windows;
using System.Windows.Controls;
using System.Windows.Interop;
using System.Windows.Media;
using System.Windows.Media.Imaging;
using System.Windows.Threading;
using MinNote.Services;

namespace MinNote.Views
{
    /// <summary>
    /// Cửa sổ "MinNote — Live" (tỉ lệ 16:9 sạch, ẩn toàn bộ thanh công cụ &amp; menu):
    /// dùng trực tiếp để Chia sẻ cửa sổ lên Google Meet, Zoom, Microsoft Teams hoặc Window Capture vào OBS / TikTok Live Studio.
    /// Render trực tiếp bằng WriteableBitmap (Bgr32) + con trỏ hệ thống để Windows Graphics Capture (Meet/Zoom/OBS)
    /// luôn bắt hình mượt 100% kể cả khi cửa sổ nằm phía sau MinNote trên máy 1 màn hình.
    /// </summary>
    public sealed class LiveStageController : IDisposable
    {
        private const uint SRCCOPY = 0x00CC0020;
        private const int CURSOR_SHOWING = 0x00000001;
        private const uint DI_NORMAL = 0x0003;
        private const int DefaultWidthDip = 1280;
        private const int DefaultHeightDip = 720;

        [StructLayout(LayoutKind.Sequential)]
        private struct POINT
        {
            public int X, Y;
        }

        [StructLayout(LayoutKind.Sequential)]
        private struct BITMAPINFOHEADER
        {
            public uint biSize;
            public int biWidth;
            public int biHeight;
            public ushort biPlanes;
            public ushort biBitCount;
            public uint biCompression;
            public uint biSizeImage;
            public int biXPelsPerMeter;
            public int biYPelsPerMeter;
            public uint biClrUsed;
            public uint biClrImportant;
        }

        [StructLayout(LayoutKind.Sequential)]
        private struct BITMAPINFO
        {
            public BITMAPINFOHEADER bmiHeader;
            public uint bmiColors;
        }

        [StructLayout(LayoutKind.Sequential)]
        private struct CURSORINFO
        {
            public int cbSize;
            public int flags;
            public IntPtr hCursor;
            public POINT ptScreenPos;
        }

        [StructLayout(LayoutKind.Sequential)]
        private struct ICONINFO
        {
            [MarshalAs(UnmanagedType.Bool)] public bool fIcon;
            public int xHotspot;
            public int yHotspot;
            public IntPtr hbmMask;
            public IntPtr hbmColor;
        }

        [DllImport("user32.dll")]
        private static extern IntPtr GetDC(IntPtr hWnd);

        [DllImport("user32.dll")]
        private static extern int ReleaseDC(IntPtr hWnd, IntPtr hDc);

        [DllImport("user32.dll")]
        [return: MarshalAs(UnmanagedType.Bool)]
        private static extern bool IsIconic(IntPtr hWnd);

        [DllImport("user32.dll")]
        [return: MarshalAs(UnmanagedType.Bool)]
        private static extern bool GetCursorInfo(ref CURSORINFO pci);

        [DllImport("user32.dll")]
        [return: MarshalAs(UnmanagedType.Bool)]
        private static extern bool GetIconInfo(IntPtr hIcon, out ICONINFO piconinfo);

        [DllImport("user32.dll")]
        [return: MarshalAs(UnmanagedType.Bool)]
        private static extern bool DrawIconEx(IntPtr hdc, int xLeft, int yTop, IntPtr hIcon,
            int cxWidth, int cyWidth, uint istepIfAniCur, IntPtr hbrFlickerFreeDraw, uint diFlags);

        [DllImport("gdi32.dll")]
        private static extern IntPtr CreateCompatibleDC(IntPtr hdc);

        [DllImport("gdi32.dll")]
        private static extern IntPtr CreateDIBSection(IntPtr hdc, ref BITMAPINFO pbmi, uint iUsage,
            out IntPtr ppvBits, IntPtr hSection, uint dwOffset);

        [DllImport("gdi32.dll")]
        private static extern IntPtr SelectObject(IntPtr hdc, IntPtr h);

        [DllImport("gdi32.dll")]
        [return: MarshalAs(UnmanagedType.Bool)]
        private static extern bool BitBlt(IntPtr hdcDest, int xDest, int yDest, int w, int h,
            IntPtr hdcSrc, int xSrc, int ySrc, uint rop);

        [DllImport("gdi32.dll")]
        [return: MarshalAs(UnmanagedType.Bool)]
        private static extern bool DeleteDC(IntPtr hdc);

        [DllImport("gdi32.dll")]
        [return: MarshalAs(UnmanagedType.Bool)]
        private static extern bool DeleteObject(IntPtr ho);

        [DllImport("kernel32.dll", EntryPoint = "RtlMoveMemory")]
        private static extern void CopyMemory(IntPtr dest, IntPtr src, UIntPtr count);

        private readonly Window _owner;
        private readonly Func<FrameworkElement?> _getSurface;
        private readonly Action<string> _log;
        private readonly Action<string>? _notify;
        private readonly DispatcherTimer _timer;

        private Window? _win;
        private IntPtr _winHwnd;
        private Image? _image;
        private WriteableBitmap? _wb;

        private IntPtr _desktopDc;
        private IntPtr _memDc;
        private IntPtr _hBitmap;
        private IntPtr _oldObj;
        private IntPtr _dibBits;
        private int _bufW;
        private int _bufH;

        private Rect? _areaCss;
        private bool _frozen;
        private bool _hasFrame;
        private uint _bgColor = 0xFFFFFFFF;
        private long _nextBgSampleMs;
        private LiveStageCapture? _appGrab; // lấy hình từ chính cửa sổ app khi có cửa sổ khác đè lên vùng viết
        private bool _closingFromCode;
        private bool _disposed;

        public bool IsOpen => _win != null;
        public event Action<bool>? StateChanged;

        /// <summary>Buổi phát trực tiếp (Facebook / YouTube) đang nhận khung của cửa sổ Live; null = không phát.</summary>
        public LiveStreamSession? Streamer { get; set; }

        public LiveStageController(Window owner, Func<FrameworkElement?> getSurface, Action<string> log, Action<string>? notify = null)
        {
            _owner = owner;
            _getSurface = getSurface;
            _log = log;
            _notify = notify;
            _timer = new DispatcherTimer(DispatcherPriority.Render, owner.Dispatcher)
            {
                Interval = TimeSpan.FromMilliseconds(33) // ~30fps ổn định cho Meet/Zoom/OBS
            };
            _timer.Tick += OnFrameTick;
        }

        public void SetOpen(bool open)
        {
            if (_disposed) return;
            if (open) OpenWindow();
            else CloseWindow(notifyState: true);
        }

        public void SetArea(Rect? areaCss, bool frozen = false)
        {
            if (_disposed) return;
            _areaCss = areaCss is { Width: >= 1, Height: >= 1 } ? areaCss : null;
            _frozen = frozen;
        }

        public void Snapshot(bool freeze)
        {
            if (_disposed || _win == null) return;
            // Chụp ngay một khung sạch trước khi menu kịp hiện, rồi đóng băng nếu freeze=true
            if (!_frozen) CaptureFrameNow();
            if (freeze) _frozen = true;
        }

        private void OpenWindow()
        {
            if (_win != null)
            {
                if (_win.WindowState == WindowState.Minimized) _win.WindowState = WindowState.Normal;
                StateChanged?.Invoke(true);
                return;
            }

            double wDip = Math.Min(DefaultWidthDip, Math.Max(640, SystemParameters.WorkArea.Width * 0.8));
            double hDip = Math.Round(wDip * 9.0 / 16.0);
            if (hDip > SystemParameters.WorkArea.Height * 0.85)
            {
                hDip = Math.Round(SystemParameters.WorkArea.Height * 0.85);
                wDip = Math.Round(hDip * 16.0 / 9.0);
            }

            var img = new Image
            {
                Stretch = Stretch.Uniform,
                HorizontalAlignment = HorizontalAlignment.Center,
                VerticalAlignment = VerticalAlignment.Center
            };
            RenderOptions.SetBitmapScalingMode(img, BitmapScalingMode.HighQuality);

            var win = new Window
            {
                Title = "MinNote — Live",
                Icon = _owner.Icon,
                Width = wDip,
                Height = hDip,
                MinWidth = 480,
                MinHeight = 270,
                Background = Brushes.White,
                WindowStyle = WindowStyle.SingleBorderWindow,
                ResizeMode = ResizeMode.CanResize,
                ShowInTaskbar = true,
                ShowActivated = false,
                Topmost = false,
                Content = img
            };

            // Nếu có màn hình phụ thì đặt sẵn sang màn hình phụ; nếu chỉ có 1 màn hình thì đặt gọn giữa màn hình
            bool hasSecondMonitor = false;
            try
            {
                IntPtr ownerHwnd = new WindowInteropHelper(_owner).Handle;
                var monitors = DisplayTopologyService.GetMonitors();
                var other = ownerHwnd != IntPtr.Zero
                    ? DisplayTopologyService.PickProjectorMonitor(monitors, DisplayTopologyService.MonitorOf(ownerHwnd))
                    : null;
                if (other != null)
                {
                    hasSecondMonitor = true;
                    var ps = PresentationSource.FromVisual(_owner);
                    double dpiX = ps?.CompositionTarget?.TransformToDevice.M11 ?? 1.0;
                    double dpiY = ps?.CompositionTarget?.TransformToDevice.M22 ?? 1.0;
                    win.WindowStartupLocation = WindowStartupLocation.Manual;
                    win.Left = other.Left / dpiX + Math.Max(0, (other.Width / dpiX - wDip) / 2.0);
                    win.Top = other.Top / dpiY + Math.Max(0, (other.Height / dpiY - hDip) / 2.0);
                }
                else
                {
                    win.WindowStartupLocation = WindowStartupLocation.CenterScreen;
                }
            }
            catch
            {
                win.WindowStartupLocation = WindowStartupLocation.CenterScreen;
            }

            win.Closed += (_, _) =>
            {
                if (_closingFromCode) return;
                CleanupBuffers();
                _appGrab?.Dispose();
                _appGrab = null;
                _timer.Stop();
                _win = null;
                _winHwnd = IntPtr.Zero;
                _image = null;
                _hasFrame = false;
                _log("[LiveStage] Người dùng đã đóng cửa sổ MinNote — Live");
                StateChanged?.Invoke(false);
            };

            _win = win;
            _image = img;
            _hasFrame = false;
            _bgColor = 0xFFFFFFFF;
            _nextBgSampleMs = 0;

            win.Show();
            _winHwnd = new WindowInteropHelper(win).Handle;
            _timer.Start();
            CaptureFrameNow();

            // Trên máy 1 màn hình: đưa MinNote chính lên trước để thầy viết luôn, giữ cửa sổ Live mở phía sau (không thu nhỏ)
            if (!hasSecondMonitor)
            {
                _owner.Dispatcher.BeginInvoke(DispatcherPriority.ApplicationIdle, () =>
                {
                    if (_disposed || _win == null) return;
                    try { _owner.Activate(); } catch { }
                });
            }

            _log($"[LiveStage] Đã mở cửa sổ MinNote — Live ({(int)wDip}x{(int)hDip})");
            _notify?.Invoke("Đã mở cửa sổ \"MinNote — Live\". Trên Google Meet / Zoom / OBS, hãy chọn Chia sẻ cửa sổ → MinNote — Live (không thu nhỏ cửa sổ này).");
            StateChanged?.Invoke(true);
        }

        private void OnFrameTick(object? sender, EventArgs e)
        {
            if (_disposed || _win == null) return;
            if (_frozen && _hasFrame) return;
            CaptureFrameNow();
        }

        private void CaptureFrameNow()
        {
            if (_disposed || _win == null || _image == null) return;
            IntPtr ownerHwnd = new WindowInteropHelper(_owner).Handle;
            if (ownerHwnd == IntPtr.Zero || IsIconic(ownerHwnd)) return;

            if (!TryGetScreenSourceRect(out int sx, out int sy, out int sw, out int sh)) return;
            if (sw < 32 || sh < 32) return;

            if (!EnsureBuffers(sw, sh)) return;

            // Cửa sổ khác (PowerPoint, Meet, Zalo, chính cửa sổ Live…) đè lên vùng viết / vùng viết ra ngoài màn hình:
            // chụp màn hình sẽ lộ thứ bên ngoài app ⇒ lấy hình từ chính cửa sổ MinNote (luồng nền), chưa có khung mới thì giữ khung cũ
            if (LiveStageCapture.IsCovered(ownerHwnd, sx, sy, sw, sh))
            {
                _appGrab ??= new LiveStageCapture(_log);
                bool got = _appGrab.TryTakeFrame(sw, sh, _dibBits);
                _appGrab.Request(ownerHwnd, sx, sy, sw, sh);
                if (!got) return;
            }
            else if (!BitBlt(_memDc, 0, 0, sw, sh, _desktopDc, sx, sy, SRCCOPY))
            {
                if (_desktopDc != IntPtr.Zero) ReleaseDC(IntPtr.Zero, _desktopDc);
                _desktopDc = GetDC(IntPtr.Zero);
                if (_desktopDc == IntPtr.Zero || !BitBlt(_memDc, 0, 0, sw, sh, _desktopDc, sx, sy, SRCCOPY))
                    return;
            }

            if (LiveStageCapture.CursorOverApp(ownerHwnd)) DrawSystemCursor(_memDc, sx, sy);
            Streamer?.PushFrame(_dibBits, sw, sh, _bgColor);

            if (_wb == null || _wb.BackBufferStride != sw * 4) return;
            _wb.Lock();
            try
            {
                CopyMemory(_wb.BackBuffer, _dibBits, (UIntPtr)((long)sw * sh * 4));
                _wb.AddDirtyRect(new Int32Rect(0, 0, sw, sh));
            }
            finally
            {
                _wb.Unlock();
            }

            _hasFrame = true;

            if (Environment.TickCount64 >= _nextBgSampleMs)
            {
                _nextBgSampleMs = Environment.TickCount64 + 4000;
                SyncEdgeBackground(sw, sh);
            }
        }

        private bool TryGetScreenSourceRect(out int sx, out int sy, out int sw, out int sh)
        {
            sx = sy = sw = sh = 0;
            var surface = _getSurface();
            if (surface == null || !surface.IsVisible || PresentationSource.FromVisual(surface) == null) return false;
            try
            {
                Rect area = _areaCss ?? new Rect(0, 0, Math.Max(64, surface.ActualWidth), Math.Max(64, surface.ActualHeight));
                if (area.Width < 32 || area.Height < 32) return false;
                Point tl = surface.PointToScreen(new Point(area.Left, area.Top));
                Point br = surface.PointToScreen(new Point(area.Right, area.Bottom));
                sx = (int)Math.Round(tl.X);
                sy = (int)Math.Round(tl.Y);
                sw = Math.Max(0, ((int)Math.Round(br.X - tl.X) / 2) * 2);
                sh = Math.Max(0, ((int)Math.Round(br.Y - tl.Y) / 2) * 2);
                return sw >= 32 && sh >= 32;
            }
            catch
            {
                return false;
            }
        }

        private bool EnsureBuffers(int w, int h)
        {
            if (_bufW == w && _bufH == h && _memDc != IntPtr.Zero && _dibBits != IntPtr.Zero && _wb != null)
                return true;

            CleanupBuffers();

            _desktopDc = GetDC(IntPtr.Zero);
            if (_desktopDc == IntPtr.Zero) return false;

            _memDc = CreateCompatibleDC(_desktopDc);
            if (_memDc == IntPtr.Zero) { CleanupBuffers(); return false; }

            var bmi = new BITMAPINFO
            {
                bmiHeader = new BITMAPINFOHEADER
                {
                    biSize = (uint)Marshal.SizeOf<BITMAPINFOHEADER>(),
                    biWidth = w,
                    biHeight = -h, // top-down DIB khớp trực tiếp với WriteableBitmap Bgr32
                    biPlanes = 1,
                    biBitCount = 32,
                    biCompression = 0
                }
            };
            _hBitmap = CreateDIBSection(_memDc, ref bmi, 0, out _dibBits, IntPtr.Zero, 0);
            if (_hBitmap == IntPtr.Zero || _dibBits == IntPtr.Zero)
            {
                CleanupBuffers();
                return false;
            }
            _oldObj = SelectObject(_memDc, _hBitmap);
            _bufW = w;
            _bufH = h;
            _wb = new WriteableBitmap(w, h, 96, 96, PixelFormats.Bgr32, null);
            if (_image != null) _image.Source = _wb;
            return true;
        }

        private void SyncEdgeBackground(int w, int h)
        {
            if (_win == null || _dibBits == IntPtr.Zero || w < 10 || h < 10) return;
            try
            {
                // Lấy mẫu 1 pixel sạch ở mép trên-trái (BGR32) để tô viền letterbox đồng màu trang giấy
                int px = Marshal.ReadInt32(_dibBits, (3 * w + 3) * 4);
                uint rgb = (uint)(px & 0x00FFFFFF);
                if (rgb == _bgColor) return;
                _bgColor = rgb;
                byte b = (byte)(rgb & 0xFF);
                byte g = (byte)((rgb >> 8) & 0xFF);
                byte r = (byte)((rgb >> 16) & 0xFF);
                var brush = new SolidColorBrush(Color.FromRgb(r, g, b));
                brush.Freeze();
                _win.Background = brush;
            }
            catch { }
        }

        private static void DrawSystemCursor(IntPtr memDc, int originX, int originY)
        {
            var ci = new CURSORINFO { cbSize = Marshal.SizeOf<CURSORINFO>() };
            if (!GetCursorInfo(ref ci) || (ci.flags & CURSOR_SHOWING) == 0 || ci.hCursor == IntPtr.Zero) return;

            int x = ci.ptScreenPos.X - originX;
            int y = ci.ptScreenPos.Y - originY;
            if (GetIconInfo(ci.hCursor, out ICONINFO ii))
            {
                x -= ii.xHotspot;
                y -= ii.yHotspot;
                if (ii.hbmMask != IntPtr.Zero) DeleteObject(ii.hbmMask);
                if (ii.hbmColor != IntPtr.Zero) DeleteObject(ii.hbmColor);
            }
            DrawIconEx(memDc, x, y, ci.hCursor, 0, 0, 0, IntPtr.Zero, DI_NORMAL);
        }

        private void CleanupBuffers()
        {
            if (_memDc != IntPtr.Zero && _oldObj != IntPtr.Zero)
            {
                SelectObject(_memDc, _oldObj);
                _oldObj = IntPtr.Zero;
            }
            if (_hBitmap != IntPtr.Zero)
            {
                DeleteObject(_hBitmap);
                _hBitmap = IntPtr.Zero;
            }
            if (_memDc != IntPtr.Zero)
            {
                DeleteDC(_memDc);
                _memDc = IntPtr.Zero;
            }
            if (_desktopDc != IntPtr.Zero)
            {
                ReleaseDC(IntPtr.Zero, _desktopDc);
                _desktopDc = IntPtr.Zero;
            }
            _dibBits = IntPtr.Zero;
            _bufW = 0;
            _bufH = 0;
            _wb = null;
        }

        private void CloseWindow(bool notifyState)
        {
            _timer.Stop();
            CleanupBuffers();
            _appGrab?.Dispose();
            _appGrab = null;
            _hasFrame = false;
            _frozen = false;
            if (_win != null)
            {
                _closingFromCode = true;
                try { _win.Close(); } catch { }
                finally { _closingFromCode = false; }
                _win = null;
                _winHwnd = IntPtr.Zero;
                _image = null;
                _log("[LiveStage] Đã đóng cửa sổ MinNote — Live");
                if (notifyState) StateChanged?.Invoke(false);
            }
        }

        public void Dispose()
        {
            if (_disposed) return;
            _disposed = true;
            CloseWindow(notifyState: false);
        }
    }
}
// [DM-COPYRIGHT-CORE: DoMiinhMath] Copyright (c) 2026 Đỗ Miinh Math — MinNote Proprietary (TDM-Reservation: 1).
