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
using System.Linq;
using System.Runtime.InteropServices;
using System.Windows;
using System.Windows.Controls;
using System.Windows.Ink;
using System.Windows.Input;
using System.Windows.Interop;
using System.Windows.Media;
using System.Windows.Media.Imaging;
using System.Windows.Shapes;
using MinNote.Services;

namespace MinNote.Views
{
    /// <summary>
    /// Lớp kính trong suốt phủ đúng một màn hình: luôn nằm trên, không cướp focus, không hiện Alt+Tab.
    /// Chế độ Vẽ nhận bút / chuột / chạm vào InkCanvas; chế độ Chuột thêm WS_EX_TRANSPARENT ⇒ nét vẫn hiện
    /// nhưng mọi cú bấm đi xuyên xuống PowerPoint, PDF, trình duyệt… bên dưới.
    /// </summary>
    public sealed class ScreenInkOverlay
    {
        private const int GWL_EXSTYLE = -20;
        private const int WM_WINDOWPOSCHANGING = 0x0046;
        private const int WM_MOUSEACTIVATE = 0x0021, MA_NOACTIVATE = 3;
        private const int WM_POINTERACTIVATE = 0x024B, PA_NOACTIVATE = 3;
        private const uint SWP_NOSIZE = 0x0001;
        private const uint SWP_NOMOVE = 0x0002;
        private const uint WDA_NONE = 0x0;
        private const uint WDA_EXCLUDEFROMCAPTURE = 0x11;
        private const double MinShapeDrag = 3;
        private const double EraserPerSize = 6;

        [StructLayout(LayoutKind.Sequential)]
        private struct WINDOWPOS { public IntPtr hwnd, hwndInsertAfter; public int x, y, cx, cy; public uint flags; }

        [DllImport("user32.dll")] private static extern int GetWindowLong(IntPtr hWnd, int nIndex);
        [DllImport("user32.dll")] private static extern int SetWindowLong(IntPtr hWnd, int nIndex, int dwNewLong);
        [DllImport("user32.dll", SetLastError = true)] private static extern bool SetWindowDisplayAffinity(IntPtr hWnd, uint affinity);

        // Nền gần như trong suốt (alpha 1): cửa sổ layered để lọt chuột qua điểm ảnh alpha 0, nên phải có 1 chút nền mới nhận được nét vẽ
        private static readonly Brush CatchInput = Frozen(Color.FromArgb(1, 0, 0, 0));

        private readonly Window _win;
        private readonly Action<string> _log;
        private ScreenInkMode _mode = ScreenInkMode.Draw;
        private ScreenInkTool _tool = ScreenInkTool.Pen;
        private Color _color = Colors.Red;
        private double _size = 4;
        private Polyline? _preview;
        private SmoothInkPreview? _live;     // nét bút / dạ quang / laser đang vẽ
        private bool _liveStylus;            // nét đang vẽ đến từ bút cảm ứng / ngón tay (không phải chuột)
        private Point _shapeStart;
        private IntPtr _hwnd;

        public MonitorBounds Monitor { get; }
        public InkCanvas Canvas { get; }

        /// <summary>Bút / chuột / ngón tay vừa chạm lớp kính (bộ điều khiển đưa thanh công cụ lên trên).</summary>
        public event Action? InputStarted;

        /// <summary>Một nét laser vừa xong (bộ điều khiển cho nó mờ dần rồi xoá).</summary>
        public event Action<ScreenInkOverlay, Stroke>? LaserStroke;

        public ScreenInkOverlay(MonitorBounds monitor, Action<string> log)
        {
            Monitor = monitor;
            _log = log;
            Canvas = new InkCanvas { Background = Brushes.Transparent, UseCustomCursor = true };
            Canvas.PreviewMouseLeftButtonDown += OnShapeDown;
            Canvas.PreviewMouseMove += OnShapeMove;
            Canvas.PreviewMouseLeftButtonUp += OnShapeUp;
            Canvas.LostMouseCapture += (_, _) =>
            {
                if (_live != null && !_liveStylus) FinishInk();   // mất chuột giữa chừng: giữ phần đã vẽ
                CancelPreview();
            };
            Canvas.PreviewMouseDown += (_, _) => InputStarted?.Invoke();
            Canvas.PreviewStylusDown += (_, _) => InputStarted?.Invoke();   // trước OnInkStylusDown (nó đánh dấu Handled)
            Canvas.PreviewMouseLeftButtonDown += OnInkMouseDown;
            Canvas.PreviewMouseMove += OnInkMouseMove;
            Canvas.PreviewMouseLeftButtonUp += OnInkMouseUp;
            Canvas.PreviewStylusDown += OnInkStylusDown;
            Canvas.PreviewStylusMove += OnInkStylusMove;
            Canvas.PreviewStylusUp += OnInkStylusUp;
            Canvas.LostStylusCapture += (_, _) => { if (_live != null && _liveStylus) FinishInk(); };
            Stylus.SetIsPressAndHoldEnabled(Canvas, false);   // giữ bút không bật vòng tròn chuột phải
            Stylus.SetIsFlicksEnabled(Canvas, false);
            Stylus.SetIsTapFeedbackEnabled(Canvas, false);
            _win = new Window
            {
                Style = null,   // bỏ style Window ngầm định của WPF-UI
                MinWidth = 0,
                MinHeight = 0,
                Title = "MinNote — Vẽ lên màn hình",
                WindowStyle = WindowStyle.None,
                AllowsTransparency = true,
                ResizeMode = ResizeMode.NoResize,
                ShowInTaskbar = false,
                ShowActivated = false,
                Topmost = true,
                WindowStartupLocation = WindowStartupLocation.Manual,
                Left = -32000,
                Top = -32000,
                Width = 64,
                Height = 64,
                Background = CatchInput,
                Content = Canvas
            };
            _win.SourceInitialized += (_, _) => OnSourceInitialized();
            ScreenInkWindow.KeepRestored(_win);
            ApplyTool();
        }

        public IntPtr Handle => _hwnd;

        public void Show() => _win.Show();

        public void Close()
        {
            try { _win.Close(); }
            catch (InvalidOperationException ex) { _log($"[ScreenInk] Đóng lớp kính: {ex.Message}"); }
        }

        public void SetMode(ScreenInkMode mode)
        {
            _mode = mode;
            if (mode != ScreenInkMode.Draw) CancelPreview();
            ApplyExStyle();
        }

        public void SetTool(ScreenInkTool tool, Color color, double size)
        {
            _tool = tool;
            _color = color;
            _size = size;
            ApplyTool();
        }

        /// <summary>Đóng băng: ảnh chụp màn hình làm phông nền để vẽ lên (null = bỏ, trở lại trong suốt).</summary>
        public void SetFrozen(BitmapSource? still) =>
            Canvas.Background = still == null ? Brushes.Transparent : new ImageBrush(still) { Stretch = Stretch.Fill };

        public bool IsFrozen => Canvas.Background is ImageBrush;

        /// <summary>Tạm giấu lớp kính khỏi ảnh chụp màn hình (để chụp nền khi đóng băng mà không dính nét vẽ).</summary>
        public void SetCaptureHidden(bool hidden)
        {
            if (_hwnd != IntPtr.Zero && !SetWindowDisplayAffinity(_hwnd, hidden ? WDA_EXCLUDEFROMCAPTURE : WDA_NONE))
                _log($"[ScreenInk] SetWindowDisplayAffinity lỗi {Marshal.GetLastWin32Error()}");
        }

        private void OnSourceInitialized()
        {
            _hwnd = new WindowInteropHelper(_win).Handle;
            // Luôn ép cửa sổ khớp đúng khung màn hình (px thật), kể cả khi WPF tự co giãn theo DPI của màn hình đó
            HwndSource.FromHwnd(_hwnd)?.AddHook(OverlayHook);
            ApplyExStyle();
        }

        private IntPtr OverlayHook(IntPtr hwnd, int msg, IntPtr wp, IntPtr lp, ref bool handled)
        {
            // Bấm / chạm / bút không bao giờ kích hoạt lớp kính (PowerPoint giữ focus, thứ tự cửa sổ không đổi)
            if (msg == WM_MOUSEACTIVATE) { handled = true; return new IntPtr(MA_NOACTIVATE); }
            if (msg == WM_POINTERACTIVATE) { handled = true; return new IntPtr(PA_NOACTIVATE); }
            if (msg != WM_WINDOWPOSCHANGING || lp == IntPtr.Zero) return IntPtr.Zero;
            var pos = Marshal.PtrToStructure<WINDOWPOS>(lp);
            pos.x = Monitor.Left;
            pos.y = Monitor.Top;
            pos.cx = Monitor.Width;
            pos.cy = Monitor.Height;
            pos.flags &= ~(SWP_NOMOVE | SWP_NOSIZE);
            Marshal.StructureToPtr(pos, lp, false);
            return IntPtr.Zero;
        }

        private void ApplyExStyle()
        {
            if (_hwnd == IntPtr.Zero) return;
            SetWindowLong(_hwnd, GWL_EXSTYLE, ScreenInkLogic.ExStyleFor(GetWindowLong(_hwnd, GWL_EXSTYLE), _mode));
        }

        private void ApplyTool()
        {
            CancelPreview();
            Canvas.DefaultDrawingAttributes = ScreenInkLogic.AttributesFor(_tool, _color, _size);
            if (_tool == ScreenInkTool.Eraser)
            {
                double d = Math.Max(16, _size * EraserPerSize);
                Canvas.EraserShape = new EllipseStylusShape(d, d);
                Canvas.EditingMode = InkCanvasEditingMode.EraseByPoint;
            }
            else Canvas.EditingMode = InkCanvasEditingMode.None;   // bút / dạ quang / laser / hình: tự thu điểm
            Canvas.UseCustomCursor = _tool != ScreenInkTool.Eraser;   // cục tẩy dùng con trỏ hình cục tẩy của InkCanvas
            Canvas.Cursor = _tool switch
            {
                ScreenInkTool.Pen or ScreenInkTool.Highlighter => Cursors.Pen,
                ScreenInkTool.Eraser => null,
                _ => Cursors.Cross
            };
        }

        // --- Bút / dạ quang / laser: thu điểm như bảng viết (bỏ điểm sát nhau, lực nhấn của bút), vẽ bằng SmoothInk

        private bool CanInk => ScreenInkLogic.IsFreehand(_tool) && _mode == ScreenInkMode.Draw && _live == null;

        private void OnInkMouseDown(object sender, MouseButtonEventArgs e)
        {
            if (!CanInk || e.StylusDevice != null) return;   // chuột "giả" sinh từ bút / ngón tay: đã xử lý ở Stylus
            StartInk(stylus: false);
            AddMouse(e);
            Canvas.CaptureMouse();
            e.Handled = true;
        }

        private void OnInkMouseMove(object sender, MouseEventArgs e)
        {
            if (_live != null && !_liveStylus && e.StylusDevice == null) AddMouse(e);
        }

        private void OnInkMouseUp(object sender, MouseButtonEventArgs e)
        {
            if (_live == null || _liveStylus || e.StylusDevice != null) return;
            AddMouse(e);
            FinishInk();
            e.Handled = true;
        }

        private void OnInkStylusDown(object sender, StylusDownEventArgs e)
        {
            if (!CanInk) return;
            StartInk(stylus: true);
            AddStylus(e);
            e.StylusDevice.Capture(Canvas);
            e.Handled = true;
        }

        private void OnInkStylusMove(object sender, StylusEventArgs e)
        {
            if (_live != null && _liveStylus && !e.InAir) AddStylus(e);
        }

        private void OnInkStylusUp(object sender, StylusEventArgs e)
        {
            if (_live == null || !_liveStylus) return;
            AddStylus(e);
            FinishInk();
            e.Handled = true;
        }

        private void AddMouse(MouseEventArgs e)
        {
            Point p = e.GetPosition(Canvas);
            _live?.Add(new InkSample(p.X, p.Y, SmoothInk.DefaultPressure));
            _live?.Flush();
        }

        private void AddStylus(StylusEventArgs e)
        {
            if (_live == null) return;
            bool pen = e.StylusDevice.TabletDevice?.Type == TabletDeviceType.Stylus;
            foreach (StylusPoint sp in e.GetStylusPoints(Canvas))
                _live.Add(new InkSample(sp.X, sp.Y, SmoothInk.PressureOf(sp.PressureFactor, pen)));
            _live.Flush();   // cả gói điểm của sự kiện vẽ một lần
        }

        private void StartInk(bool stylus)
        {
            var da = ScreenInkLogic.AttributesFor(_tool, _color, _size);
            _live = new SmoothInkPreview(_color, SmoothInkStroke.WidthOf(da), da.IsHighlighter);
            _liveStylus = stylus;
            Canvas.Children.Add(_live);
        }

        /// <summary>Nhấc bút: nét đang vẽ thành một SmoothInkStroke (một bước hoàn tác; laser thì tự mờ).</summary>
        private void FinishInk()
        {
            var live = _live;
            if (live == null) return;
            _live = null;   // trước khi nhả chuột: LostMouseCapture gọi lại hàm này
            Canvas.Children.Remove(live);
            ReleaseInkCapture();
            if (live.Samples.Count == 0) return;
            var da = ScreenInkLogic.AttributesFor(_tool, _color, _size);
            var points = new StylusPointCollection(live.Samples.Select(s => new StylusPoint(s.X, s.Y, (float)s.P)));
            var stroke = new SmoothInkStroke(points, da);
            Canvas.Strokes.Add(stroke);
            if (ScreenInkLogic.IsLaser(da)) LaserStroke?.Invoke(this, stroke);
        }

        private void DropInk()
        {
            var live = _live;
            if (live == null) return;
            _live = null;
            Canvas.Children.Remove(live);
            ReleaseInkCapture();
        }

        private void ReleaseInkCapture()
        {
            if (Canvas.IsMouseCaptured) Canvas.ReleaseMouseCapture();
            if (Canvas.IsStylusCaptured) Canvas.ReleaseStylusCapture();
        }

        // --- Đường thẳng / mũi tên / khung: kéo để xem trước, thả ra thành một nét (vào lịch sử hoàn tác như nét tay)

        private void OnShapeDown(object sender, MouseButtonEventArgs e)
        {
            if (!ScreenInkLogic.IsShape(_tool) || _mode != ScreenInkMode.Draw) return;
            _shapeStart = e.GetPosition(Canvas);
            _preview = new Polyline
            {
                Stroke = new SolidColorBrush(_color), StrokeThickness = _size, IsHitTestVisible = false,
                StrokeLineJoin = PenLineJoin.Round, StrokeStartLineCap = PenLineCap.Round, StrokeEndLineCap = PenLineCap.Round
            };
            Canvas.Children.Add(_preview);
            Canvas.CaptureMouse();
            e.Handled = true;
        }

        private void OnShapeMove(object sender, MouseEventArgs e)
        {
            if (_preview == null) return;
            _preview.Points = new PointCollection(ScreenInkLogic.ShapePoints(_tool, _shapeStart, e.GetPosition(Canvas), _size));
        }

        private void OnShapeUp(object sender, MouseButtonEventArgs e)
        {
            if (_preview == null) return;
            Point end = e.GetPosition(Canvas);
            CancelPreview();
            if ((end - _shapeStart).Length < MinShapeDrag) return;
            var pts = ScreenInkLogic.ShapePoints(_tool, _shapeStart, end, _size).Select(p => new StylusPoint(p.X, p.Y));
            Canvas.Strokes.Add(new Stroke(new StylusPointCollection(pts), ScreenInkLogic.AttributesFor(_tool, _color, _size)));
            e.Handled = true;
        }

        private void CancelPreview()
        {
            DropInk();
            if (_preview == null) return;
            var p = _preview;
            _preview = null;   // trước ReleaseMouseCapture: LostMouseCapture gọi lại hàm này
            Canvas.Children.Remove(p);
            if (Canvas.IsMouseCaptured) Canvas.ReleaseMouseCapture();
        }

        private static Brush Frozen(Color c)
        {
            var b = new SolidColorBrush(c);
            b.Freeze();
            return b;
        }
    }

    /// <summary>Cửa sổ của "Vẽ lên màn hình" không ở lại trạng thái thu nhỏ (Win+D, phần mềm khác…): hiện lại ngay, không cướp focus.</summary>
    internal static class ScreenInkWindow
    {
        private const int SW_SHOWNOACTIVATE = 4;
        [DllImport("user32.dll")] private static extern bool ShowWindow(IntPtr hWnd, int cmd);

        public static void KeepRestored(Window w) => w.StateChanged += (_, _) =>
        {
            if (w.WindowState != WindowState.Minimized) return;
            w.Dispatcher.InvokeAsync(() =>
            {
                IntPtr h = new WindowInteropHelper(w).Handle;
                if (h != IntPtr.Zero) ShowWindow(h, SW_SHOWNOACTIVATE);
            });
        };
    }
}
// [DM-COPYRIGHT-CORE: DoMiinhMath] Copyright (c) 2026 Đỗ Miinh Math — MinNote Proprietary (TDM-Reservation: 1).
