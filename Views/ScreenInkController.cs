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
using System.IO;
using System.Linq;
using System.Runtime.InteropServices;
using System.Threading.Tasks;
using System.Windows;
using System.Windows.Ink;
using System.Windows.Interop;
using System.Windows.Media;
using System.Windows.Media.Imaging;
using System.Windows.Threading;
using Microsoft.Win32;
using MinNote.Services;

namespace MinNote.Views
{
    /// <summary>
    /// "Vẽ lên màn hình": viết / vẽ đè lên toàn bộ Windows và mọi ứng dụng (PowerPoint, PDF, trình duyệt, Zoom…).
    /// Mỗi màn hình một lớp kính <see cref="ScreenInkOverlay"/>, một thanh công cụ nổi, phím tắt toàn hệ thống:
    /// Ctrl+Shift+D bật/tắt (tắt = xoá nét), Ctrl+Shift+M đổi Vẽ/Chuột, lúc đang vẽ: Esc → Chuột, Ctrl+Z hoàn tác.
    /// </summary>
    public sealed class ScreenInkController : IDisposable
    {
        private const int WM_HOTKEY = 0x0312;
        private const uint MOD_CONTROL = 0x2, MOD_SHIFT = 0x4, MOD_NOREPEAT = 0x4000;
        private const uint VK_D = 0x44, VK_M = 0x4D, VK_Z = 0x5A, VK_ESCAPE = 0x1B;
        private const int IdToggle = 0xA101, IdSwitch = 0xA102, IdEscape = 0xA103, IdUndo = 0xA104;
        private const int CaptureSettleMs = 80;          // chờ DWM dựng lại khung sau khi giấu cửa sổ khỏi ảnh chụp
        private const double HighlighterSizeFactor = 2.5;
        private const double LaserExtraSize = 2;
        private static readonly IntPtr HWND_MESSAGE = new(-3);

        [StructLayout(LayoutKind.Sequential)] private struct POINT { public int X, Y; }
        [DllImport("user32.dll", SetLastError = true)] private static extern bool RegisterHotKey(IntPtr hWnd, int id, uint mods, uint vk);
        [DllImport("user32.dll")] private static extern bool UnregisterHotKey(IntPtr hWnd, int id);
        [DllImport("user32.dll")] private static extern bool GetCursorPos(out POINT p);

        private readonly Action<string> _log;
        private readonly Func<bool> _allowed;
        private readonly Action<string> _notify;
        private readonly bool _hideToolbarFromCapture;
        private readonly Dispatcher _dispatcher;
        private readonly List<ScreenInkOverlay> _overlays = new();
        private readonly ScreenInkHistory _history = new();
        private readonly List<(StrokeCollection Owner, Stroke Stroke, Color Base, DateTime End)> _lasers = new();
        private readonly DispatcherTimer _laserTimer;
        private ScreenInkToolbar? _toolbar;
        private HwndSource? _hotkeys;
        private string? _hotkeyProblem;
        private bool _drawKeysOn;
        private bool _disposed;

        public ScreenInkMode Mode { get; private set; } = ScreenInkMode.Off;
        public ScreenInkTool Tool { get; private set; } = ScreenInkTool.Pen;
        public Color Color { get; private set; } = ScreenInkToolbar.Palette[0];
        public double Size { get; private set; } = ScreenInkToolbar.Sizes[1];

        public event Action<ScreenInkMode>? ModeChanged;

        /// <param name="allowed">Còn quyền dùng (bản quyền / dùng thử) — kiểm tra mỗi lần bật.</param>
        /// <param name="notify">Báo cho người dùng khi chưa có thanh công cụ để hiện thông báo (vd. hết hạn dùng thử).</param>
        /// <param name="hideToolbarFromCapture">Giấu thanh công cụ khỏi ảnh chụp / video quay màn hình (mặc định).</param>
        public ScreenInkController(Action<string> log, Func<bool> allowed, Action<string> notify, bool hideToolbarFromCapture = true)
        {
            _log = log;
            _allowed = allowed;
            _notify = notify;
            _hideToolbarFromCapture = hideToolbarFromCapture;
            _dispatcher = Dispatcher.CurrentDispatcher;
            _laserTimer = new DispatcherTimer(DispatcherPriority.Render, _dispatcher) { Interval = TimeSpan.FromMilliseconds(30) };
            _laserTimer.Tick += (_, _) => FadeLasers();
            SystemEvents.DisplaySettingsChanged += OnDisplaySettingsChanged;
        }

        /// <summary>Đăng ký Ctrl+Shift+D / Ctrl+Shift+M. Trùng phím với ứng dụng khác ⇒ ghi log, nhắc trên thanh công cụ, app vẫn chạy.</summary>
        public void RegisterHotkeys()
        {
            if (_hotkeys != null || _disposed) return;
            _hotkeys = new HwndSource(new HwndSourceParameters("MinNoteScreenInkHotkeys") { ParentWindow = HWND_MESSAGE, WindowStyle = 0 });
            _hotkeys.AddHook(OnHotkeyMessage);
            var failed = new List<string>();
            if (!RegisterHotKey(_hotkeys.Handle, IdToggle, MOD_CONTROL | MOD_SHIFT | MOD_NOREPEAT, VK_D)) failed.Add("Ctrl+Shift+D");
            if (!RegisterHotKey(_hotkeys.Handle, IdSwitch, MOD_CONTROL | MOD_SHIFT | MOD_NOREPEAT, VK_M)) failed.Add("Ctrl+Shift+M");
            if (failed.Count == 0) return;
            _hotkeyProblem = $"Phím {string.Join(", ", failed)} đang bị ứng dụng khác dùng — bật/tắt bằng nút trên thanh MinNote.";
            _log($"[ScreenInk] Không đăng ký được phím tắt {string.Join(", ", failed)} (lỗi {Marshal.GetLastWin32Error()}).");
        }

        public void Toggle() => SetMode(ScreenInkLogic.OnToggleKey(Mode));

        public void SetMode(ScreenInkMode next)
        {
            if (_disposed || next == Mode) return;
            if (Mode == ScreenInkMode.Off)
            {
                if (!_allowed()) { _notify("Vẽ lên màn hình cần bản quyền MinNote còn hạn (hoặc đang dùng thử)."); return; }
                if (!Open()) return;
            }
            if (next == ScreenInkMode.Off) CloseAll();
            else foreach (var o in _overlays) o.SetMode(next);
            Mode = next;
            UpdateDrawKeys();
            RefreshToolbar();
            _toolbar?.BringToFront();
            ModeChanged?.Invoke(Mode);
        }

        private bool Open()
        {
            var monitors = DisplayTopologyService.GetMonitors();
            if (monitors.Count == 0) { _notify("Không tìm thấy màn hình để vẽ lên."); return false; }
            foreach (var m in monitors)
            {
                var o = new ScreenInkOverlay(m, _log);
                o.SetTool(Tool, Color, EffectiveSize());
                o.LaserStroke += (ov, s) => TrackLaser(ov.Canvas.Strokes, s);
                o.InputStarted += () => _toolbar?.BringToFront();
                _history.Track(o.Canvas.Strokes);
                o.Show();
                _overlays.Add(o);
            }
            _toolbar = new ScreenInkToolbar(_log, _hideToolbarFromCapture);
            _toolbar.ToolPicked += PickTool;
            _toolbar.ColorPicked += c => { Color = c; if (Tool is ScreenInkTool.Eraser) Tool = ScreenInkTool.Pen; ApplyTool(); };
            _toolbar.SizePicked += s => { Size = s; ApplyTool(); };
            _toolbar.UndoClicked += Undo;
            _toolbar.ClearClicked += Clear;
            _toolbar.FreezeClicked += () => _ = ToggleFreezeAsync();
            _toolbar.SnapshotClicked += () => _ = SnapshotAsync();
            _toolbar.ModeClicked += () => SetMode(ScreenInkLogic.OnSwitchKey(Mode));
            _toolbar.CloseClicked += () => SetMode(ScreenInkMode.Off);
            var home = MonitorUnderCursor(monitors) ?? monitors.FirstOrDefault(m => m.IsPrimary) ?? monitors[0];
            _toolbar.Show(home);
            // Lớp kính layered dựng khung đầu tiên sau Show ⇒ đưa thanh lên trên lần nữa khi mọi thứ đã hiện
            _dispatcher.InvokeAsync(() => _toolbar?.BringToFront(), DispatcherPriority.ContextIdle);
            _toolbar.Flash(_hotkeyProblem ?? "Ctrl+Shift+D: bật / tắt  •  Esc hoặc Ctrl+Shift+M: dùng chuột, nét vẫn giữ");
            _log($"[ScreenInk] Bật trên {monitors.Count} màn hình.");
            return true;
        }

        private void CloseAll()
        {
            _laserTimer.Stop();
            _lasers.Clear();
            foreach (var o in _overlays) o.Close();
            _overlays.Clear();
            _toolbar?.Close();
            _toolbar = null;
            _history.Reset();
            _log("[ScreenInk] Tắt.");
        }

        private void PickTool(ScreenInkTool tool)
        {
            Tool = tool;
            ApplyTool();
            if (Mode == ScreenInkMode.Mouse) SetMode(ScreenInkMode.Draw);
        }

        private void ApplyTool()
        {
            foreach (var o in _overlays) o.SetTool(Tool, Color, EffectiveSize());
            RefreshToolbar();
        }

        private double EffectiveSize() => Tool switch
        {
            ScreenInkTool.Highlighter => Size * HighlighterSizeFactor,
            ScreenInkTool.Laser => Size + LaserExtraSize,
            _ => Size,
        };

        public void Undo()
        {
            if (Mode == ScreenInkMode.Off) return;
            if (!_history.Undo()) _toolbar?.Flash("Không còn gì để hoàn tác.");
        }

        public void Clear()
        {
            _history.Group(() => { foreach (var o in _overlays) o.Canvas.Strokes.Clear(); });
            _lasers.Clear();
        }

        private void RefreshToolbar() =>
            _toolbar?.Update(Mode, Tool, Color, Size, _overlays.Any(o => o.IsFrozen));

        // --- Phím tắt

        private IntPtr OnHotkeyMessage(IntPtr hwnd, int msg, IntPtr wp, IntPtr lp, ref bool handled)
        {
            if (msg != WM_HOTKEY) return IntPtr.Zero;
            handled = true;
            _log($"[ScreenInk] Phím tắt 0x{wp.ToInt32():X} (chế độ {Mode}).");
            switch (wp.ToInt32())
            {
                case IdToggle: SetMode(ScreenInkLogic.OnToggleKey(Mode)); break;
                case IdSwitch: SetMode(ScreenInkLogic.OnSwitchKey(Mode)); break;
                case IdEscape: SetMode(ScreenInkLogic.OnEscape(Mode)); break;
                case IdUndo: Undo(); break;
            }
            return IntPtr.Zero;
        }

        /// <summary>Esc và Ctrl+Z chỉ giữ lúc đang Vẽ (ngoài lúc đó trả lại cho ứng dụng khác).</summary>
        private void UpdateDrawKeys()
        {
            if (_hotkeys == null) return;
            bool want = Mode == ScreenInkMode.Draw;
            if (want == _drawKeysOn) return;
            _drawKeysOn = want;
            IntPtr h = _hotkeys.Handle;
            if (want)
            {
                if (!RegisterHotKey(h, IdEscape, MOD_NOREPEAT, VK_ESCAPE)) _log("[ScreenInk] Không giữ được phím Esc.");
                if (!RegisterHotKey(h, IdUndo, MOD_CONTROL, VK_Z)) _log("[ScreenInk] Không giữ được Ctrl+Z.");
            }
            else
            {
                UnregisterHotKey(h, IdEscape);
                UnregisterHotKey(h, IdUndo);
            }
        }

        // --- Bút laser: nét tự mờ rồi biến mất (không vào lịch sử hoàn tác)

        private void TrackLaser(StrokeCollection owner, Stroke s)
        {
            _lasers.Add((owner, s, s.DrawingAttributes.Color, DateTime.UtcNow));
            if (!_laserTimer.IsEnabled) _laserTimer.Start();
        }

        private void FadeLasers()
        {
            var now = DateTime.UtcNow;
            for (int i = _lasers.Count - 1; i >= 0; i--)
            {
                var (owner, stroke, c, end) = _lasers[i];
                int alpha = ScreenInkLogic.LaserAlpha((now - end).TotalMilliseconds);
                if (alpha > 0) { stroke.DrawingAttributes.Color = Color.FromArgb((byte)alpha, c.R, c.G, c.B); continue; }
                if (owner.Contains(stroke)) owner.Remove(stroke);
                _lasers.RemoveAt(i);
            }
            if (_lasers.Count == 0) _laserTimer.Stop();
        }

        // --- Đóng băng màn hình / chụp màn hình kèm nét vẽ

        private async Task ToggleFreezeAsync()
        {
            if (_overlays.Any(o => o.IsFrozen))
            {
                foreach (var o in _overlays) o.SetFrozen(null);
                RefreshToolbar();
                return;
            }
            var targets = _overlays.ToList();
            foreach (var o in targets) o.SetCaptureHidden(true);   // ảnh nền không được dính nét vẽ đang có
            _toolbar?.SetCaptureHidden(true);
            try
            {
                await Task.Delay(CaptureSettleMs);
                if (Mode == ScreenInkMode.Off || !targets.SequenceEqual(_overlays)) return;
                foreach (var o in targets) o.SetFrozen(ScreenInkCapture.Grab(o.Monitor));
            }
            finally
            {
                foreach (var o in targets) o.SetCaptureHidden(false);
                _toolbar?.SetCaptureHidden(false);
            }
            if (Mode == ScreenInkMode.Mouse) SetMode(ScreenInkMode.Draw);
            RefreshToolbar();
            _toolbar?.Flash("Đã đóng băng màn hình — vẽ thoải mái; bấm lại nút bông tuyết để bỏ.");
        }

        private async Task SnapshotAsync()
        {
            var mon = MonitorUnderCursor(_overlays.Select(o => o.Monitor)) ?? _overlays.FirstOrDefault()?.Monitor;
            if (mon == null) return;
            _toolbar?.SetCaptureHidden(true);
            BitmapSource? img;
            try
            {
                await Task.Delay(CaptureSettleMs);
                img = ScreenInkCapture.Grab(mon);
            }
            finally { _toolbar?.SetCaptureHidden(false); }
            if (img == null) { _toolbar?.Flash("Không chụp được màn hình."); return; }
            try
            {
                string file = SaveSnapshot(img);
                bool copied = TryCopy(img);
                _toolbar?.Flash(copied ? $"Đã chụp: chép vào clipboard và lưu {file}" : $"Đã lưu ảnh {file}");
            }
            catch (Exception ex) when (ex is IOException or UnauthorizedAccessException)
            {
                _log($"[ScreenInk] Lưu ảnh chụp: {ex.Message}");
                _toolbar?.Flash(TryCopy(img) ? "Không lưu được tệp ảnh, nhưng đã chép vào clipboard." : "Không lưu được ảnh chụp.");
            }
        }

        private static string SaveSnapshot(BitmapSource img)
        {
            string root = Environment.GetFolderPath(Environment.SpecialFolder.MyPictures);
            if (string.IsNullOrWhiteSpace(root)) root = Environment.GetFolderPath(Environment.SpecialFolder.MyDocuments);
            string dir = Path.Combine(root, "MinNote");
            Directory.CreateDirectory(dir);
            string file = Path.Combine(dir, ScreenInkLogic.SnapshotFileName(DateTime.Now));
            using var fs = File.Create(file);
            var enc = new PngBitmapEncoder();
            enc.Frames.Add(BitmapFrame.Create(img));
            enc.Save(fs);
            return file;
        }

        private bool TryCopy(BitmapSource img)
        {
            try { Clipboard.SetImage(img); return true; }
            catch (ExternalException ex) { _log($"[ScreenInk] Clipboard bận: {ex.Message}"); return false; }
        }

        private static MonitorBounds? MonitorUnderCursor(IEnumerable<MonitorBounds> monitors) =>
            GetCursorPos(out var p) ? ScreenInkLogic.MonitorAt(monitors, p.X, p.Y) : null;

        /// <summary>Cắm / rút TV, đổi độ phân giải ⇒ dựng lại lớp kính theo bố cục mới (nét cũ không còn đúng chỗ nên bỏ).</summary>
        private void OnDisplaySettingsChanged(object? sender, EventArgs e) => _dispatcher.InvokeAsync(() =>
        {
            if (_disposed || Mode == ScreenInkMode.Off) return;
            var mode = Mode;
            SetMode(ScreenInkMode.Off);
            SetMode(mode);
            _toolbar?.Flash("Màn hình vừa thay đổi — đã dựng lại lớp vẽ.");
        });

        public void Dispose()
        {
            if (_disposed) return;
            SetMode(ScreenInkMode.Off);
            _disposed = true;
            SystemEvents.DisplaySettingsChanged -= OnDisplaySettingsChanged;
            if (_hotkeys != null)
            {
                foreach (int id in new[] { IdToggle, IdSwitch, IdEscape, IdUndo }) UnregisterHotKey(_hotkeys.Handle, id);
                _hotkeys.Dispose();
                _hotkeys = null;
            }
        }
    }

    /// <summary>Chụp một vùng màn hình (px thật) bằng GDI. Cửa sổ đặt WDA_EXCLUDEFROMCAPTURE không lọt vào ảnh.</summary>
    public static class ScreenInkCapture
    {
        private const int SRCCOPY = 0x00CC0020;
        private const int CAPTUREBLT = 0x40000000;   // lấy cả cửa sổ layered (lớp kính chứa nét vẽ)

        [DllImport("user32.dll")] private static extern IntPtr GetDC(IntPtr hWnd);
        [DllImport("user32.dll")] private static extern int ReleaseDC(IntPtr hWnd, IntPtr hdc);
        [DllImport("gdi32.dll")] private static extern IntPtr CreateCompatibleDC(IntPtr hdc);
        [DllImport("gdi32.dll")] private static extern IntPtr CreateCompatibleBitmap(IntPtr hdc, int w, int h);
        [DllImport("gdi32.dll")] private static extern IntPtr SelectObject(IntPtr hdc, IntPtr obj);
        [DllImport("gdi32.dll")] private static extern bool BitBlt(IntPtr dst, int x, int y, int w, int h, IntPtr src, int sx, int sy, int rop);
        [DllImport("gdi32.dll")] private static extern bool DeleteObject(IntPtr obj);
        [DllImport("gdi32.dll")] private static extern bool DeleteDC(IntPtr hdc);

        public static BitmapSource? Grab(MonitorBounds m, bool includeLayered = true)
        {
            if (m.Width <= 0 || m.Height <= 0) return null;
            IntPtr screen = GetDC(IntPtr.Zero);
            if (screen == IntPtr.Zero) return null;
            IntPtr mem = CreateCompatibleDC(screen);
            IntPtr bmp = CreateCompatibleBitmap(screen, m.Width, m.Height);
            try
            {
                if (mem == IntPtr.Zero || bmp == IntPtr.Zero) return null;
                IntPtr old = SelectObject(mem, bmp);
                bool ok = BitBlt(mem, 0, 0, m.Width, m.Height, screen, m.Left, m.Top, SRCCOPY | (includeLayered ? CAPTUREBLT : 0));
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
    }
}
// [DM-COPYRIGHT-CORE: DoMiinhMath] Copyright (c) 2026 Đỗ Miinh Math — MinNote Proprietary (TDM-Reservation: 1).
