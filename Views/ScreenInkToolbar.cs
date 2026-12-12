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
using System.Runtime.InteropServices;
using System.Windows;
using System.Windows.Controls;
using System.Windows.Input;
using System.Windows.Interop;
using System.Windows.Media;
using System.Windows.Shapes;
using System.Windows.Threading;
using MinNote.Services;

namespace MinNote.Views
{
    /// <summary>
    /// Thanh công cụ nổi của "Vẽ lên màn hình": kéo đi được, thu gọn được, không cướp focus,
    /// mặc định không lọt vào ảnh chụp / video quay màn hình (học sinh chỉ thấy nét vẽ).
    /// </summary>
    public sealed class ScreenInkToolbar
    {
        public static readonly Color[] Palette =
        {
            Color.FromRgb(0xEF, 0x44, 0x44), Color.FromRgb(0xFA, 0xCC, 0x15), Color.FromRgb(0x22, 0xC5, 0x5E),
            Color.FromRgb(0x3B, 0x82, 0xF6), Color.FromRgb(0x11, 0x18, 0x27), Colors.White
        };
        public static readonly double[] Sizes = { 2.5, 4.5, 8 };

        private const int GWL_EXSTYLE = -20;
        private const int WS_EX_TOOLWINDOW = 0x80;
        private const int WS_EX_NOACTIVATE = 0x08000000;
        private const uint WDA_EXCLUDEFROMCAPTURE = 0x11;
        private const uint SWP_NOSIZE = 0x0001, SWP_NOMOVE = 0x0002, SWP_NOZORDER = 0x0004, SWP_NOACTIVATE = 0x0010;
        private const int TopMarginPx = 14;
        private static readonly IntPtr HWND_TOPMOST = new(-1);

        [StructLayout(LayoutKind.Sequential)] private struct RECT { public int Left, Top, Right, Bottom; }
        [DllImport("user32.dll")] private static extern int GetWindowLong(IntPtr hWnd, int nIndex);
        [DllImport("user32.dll")] private static extern int SetWindowLong(IntPtr hWnd, int nIndex, int dwNewLong);
        [DllImport("user32.dll", SetLastError = true)] private static extern bool SetWindowDisplayAffinity(IntPtr hWnd, uint affinity);
        [DllImport("user32.dll")] private static extern bool SetWindowPos(IntPtr h, IntPtr after, int x, int y, int cx, int cy, uint flags);
        [DllImport("user32.dll")] private static extern bool GetWindowRect(IntPtr h, out RECT r);

        private static readonly Brush PanelBg = Frozen(Color.FromArgb(0xF2, 0x0F, 0x17, 0x2A));
        private static readonly Brush PanelEdge = Frozen(Color.FromRgb(0x33, 0x41, 0x55));
        private static readonly Brush TextMain = Frozen(Color.FromRgb(0xF1, 0xF5, 0xF9));
        private static readonly Brush TextSoft = Frozen(Color.FromRgb(0x94, 0xA3, 0xB8));
        private static readonly Brush Hover = Frozen(Color.FromRgb(0x33, 0x41, 0x55));
        private static readonly Brush Accent = Frozen(Color.FromRgb(0x25, 0x63, 0xEB));
        private static readonly Brush Danger = Frozen(Color.FromRgb(0xDC, 0x26, 0x26));

        private static class Icons
        {
            public const string Grip = "M9 5h.01M9 12h.01M9 19h.01M15 5h.01M15 12h.01M15 19h.01";
            public const string Pen = "M17 3a2.85 2.83 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5Z";
            public const string Highlighter = "M9 11l-6 6v3h9l3-3M22 12l-4.6 4.6a2 2 0 0 1-2.8 0l-5.2-5.2a2 2 0 0 1 0-2.8L14 4";
            public const string Laser = "M12 9a3 3 0 1 1 0 6a3 3 0 1 1 0-6ZM12 2v3M12 19v3M2 12h3M19 12h3M4.9 4.9 7 7M17 17l2.1 2.1M4.9 19.1 7 17M17 7l2.1-2.1";
            public const string Eraser = "M7 21l-4.3-4.3c-1-1-1-2.5 0-3.4l9.6-9.6c1-1 2.5-1 3.4 0l5.6 5.6c1 1 1 2.5 0 3.4L13 21ZM22 21H7M5 11l9 9";
            public const string Line = "M5 19 19 5";
            public const string Arrow = "M7 17 17 7M8 7h9v9";
            public const string Rect = "M4 5h16v14H4Z";
            public const string Undo = "M9 14 4 9l5-5M4 9h10.5a5.5 5.5 0 0 1 0 11H11";
            public const string Trash = "M3 6h18M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2";
            public const string Freeze = "M12 2v20M3.3 7l17.4 10M3.3 17 20.7 7M9 4l3 2 3-2M9 20l3-2 3 2";
            public const string Camera = "M14.5 4h-5L7 7H4a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V9a2 2 0 0 0-2-2h-3ZM15 13a3 3 0 1 1-6 0a3 3 0 1 1 6 0Z";
            public const string Cursor = "M5 3l14 7-6.2 1.8L10 18Z";
            public const string Collapse = "M15 18l-6-6 6-6";
            public const string Expand = "M9 18l6-6-6-6";
            public const string Close = "M6 6l12 12M18 6 6 18";
        }

        private readonly Action<string> _log;
        private readonly bool _hideFromCapture;
        private readonly Dictionary<ScreenInkTool, Button> _tools = new();
        private readonly List<(Button Btn, Color Color, Ellipse Dot)> _colors = new();
        private readonly List<(Button Btn, double Size)> _sizes = new();
        private readonly List<UIElement> _full = new();   // phần ẩn khi thu gọn
        private readonly DispatcherTimer _flashTimer;
        private Window? _win;
        private IntPtr _hwnd;
        private Button _mode = null!, _freeze = null!, _collapse = null!;
        private TextBlock _modeText = null!, _status = null!;
        private Viewbox _modeIcon = null!;
        private bool _collapsed;

        public event Action<ScreenInkTool>? ToolPicked;
        public event Action<Color>? ColorPicked;
        public event Action<double>? SizePicked;
        public event Action? UndoClicked, ClearClicked, FreezeClicked, SnapshotClicked, ModeClicked, CloseClicked;

        public ScreenInkToolbar(Action<string> log, bool hideFromCapture)
        {
            _log = log;
            _hideFromCapture = hideFromCapture;
            _flashTimer = new DispatcherTimer { Interval = TimeSpan.FromSeconds(3) };
            _flashTimer.Tick += (_, _) => { _flashTimer.Stop(); _status.Visibility = Visibility.Collapsed; };
        }

        public IntPtr Handle => _hwnd;

        public void Show(MonitorBounds mon)
        {
            _win ??= Create();
            _win.Show();
            if (_hwnd == IntPtr.Zero || !GetWindowRect(_hwnd, out var r)) return;
            var (x, y) = ScreenInkLogic.ToolbarPosition(mon, r.Right - r.Left, TopMarginPx);
            SetWindowPos(_hwnd, HWND_TOPMOST, x, y, 0, 0, SWP_NOSIZE | SWP_NOACTIVATE);
        }

        /// <summary>Đưa thanh lên trên các lớp kính (cùng là cửa sổ luôn-nằm-trên).</summary>
        public void BringToFront()
        {
            if (_hwnd != IntPtr.Zero) SetWindowPos(_hwnd, HWND_TOPMOST, 0, 0, 0, 0, SWP_NOMOVE | SWP_NOSIZE | SWP_NOACTIVATE);
        }

        /// <summary>Tạm giấu thanh khỏi ảnh chụp (đóng băng / chụp màn hình); false = trở lại mặc định lúc tạo.</summary>
        public void SetCaptureHidden(bool hidden)
        {
            if (_hwnd != IntPtr.Zero) SetWindowDisplayAffinity(_hwnd, hidden || _hideFromCapture ? WDA_EXCLUDEFROMCAPTURE : 0);
        }

        public void Close()
        {
            _flashTimer.Stop();
            var w = _win;
            _win = null;   // trước Close(): sự kiện Closed thấy đã chủ động đóng, không báo CloseClicked
            _hwnd = IntPtr.Zero;
            try { w?.Close(); }
            catch (InvalidOperationException ex) { _log($"[ScreenInk] Đóng thanh công cụ: {ex.Message}"); }
        }

        public void Update(ScreenInkMode mode, ScreenInkTool tool, Color color, double size, bool frozen)
        {
            if (_win == null) return;
            foreach (var (t, b) in _tools) SetSelected(b, mode == ScreenInkMode.Draw && t == tool);
            foreach (var (b, c, dot) in _colors)
            {
                bool on = c == color;
                dot.Stroke = on ? TextMain : PanelEdge;
                dot.StrokeThickness = on ? 2.5 : 1;
            }
            foreach (var (b, s) in _sizes) SetSelected(b, s == size);
            SetSelected(_freeze, frozen);
            bool drawing = mode == ScreenInkMode.Draw;
            _modeText.Text = drawing ? "Vẽ" : "Chuột";
            _modeIcon.Child = IconCanvas(drawing ? Icons.Pen : Icons.Cursor);
            _mode.ToolTip = drawing
                ? "Đang VẼ — bấm (hoặc Ctrl+Shift+M / Esc) để dùng chuột bình thường, nét vẫn giữ trên màn hình"
                : "Đang dùng CHUỘT (bấm xuyên xuống ứng dụng) — bấm (hoặc Ctrl+Shift+M) để vẽ tiếp";
            SetSelected(_mode, !drawing);
        }

        /// <summary>Dòng thông báo ngắn dưới thanh (tự ẩn sau 3 giây).</summary>
        public void Flash(string message)
        {
            if (_win == null) return;
            _status.Text = message;
            _status.Visibility = Visibility.Visible;
            _flashTimer.Stop();
            _flashTimer.Start();
        }

        private Window Create()
        {
            var row = new StackPanel { Orientation = Orientation.Horizontal, VerticalAlignment = VerticalAlignment.Center };
            var grip = new Border
            {
                Width = 22, Height = 34, Background = Brushes.Transparent, Cursor = Cursors.SizeAll,
                ToolTip = "Kéo để di chuyển thanh công cụ", Child = Icon(Icons.Grip, 16, 2.6)
            };
            grip.MouseLeftButtonDown += (_, _) =>
            {
                try { _win?.DragMove(); }
                catch (InvalidOperationException ex) { _log($"[ScreenInk] Kéo thanh: {ex.Message}"); }
            };
            row.Children.Add(grip);

            AddTool(row, ScreenInkTool.Pen, Icons.Pen, "Bút");
            AddTool(row, ScreenInkTool.Highlighter, Icons.Highlighter, "Bút dạ quang");
            AddTool(row, ScreenInkTool.Laser, Icons.Laser, "Bút laser (nét tự mờ)");
            AddTool(row, ScreenInkTool.Eraser, Icons.Eraser, "Tẩy");
            AddFull(row, Separator());
            AddTool(row, ScreenInkTool.Line, Icons.Line, "Đường thẳng");
            AddTool(row, ScreenInkTool.Arrow, Icons.Arrow, "Mũi tên");
            AddTool(row, ScreenInkTool.Rect, Icons.Rect, "Khung chữ nhật");
            AddFull(row, Separator());
            foreach (var c in Palette)
            {
                var dot = new Ellipse { Width = 17, Height = 17, Fill = Frozen(c), Stroke = PanelEdge, StrokeThickness = 1 };
                var b = MakeButton(28, dot, "Màu nét");
                b.Click += (_, _) => ColorPicked?.Invoke(c);
                _colors.Add((b, c, dot));
                AddFull(row, b);
            }
            AddFull(row, Separator());
            foreach (var s in Sizes)
            {
                var dot = new Ellipse { Width = s + 2.5, Height = s + 2.5, Fill = TextMain };
                var b = MakeButton(28, dot, "Cỡ nét");
                b.Click += (_, _) => SizePicked?.Invoke(s);
                _sizes.Add((b, s));
                AddFull(row, b);
            }
            AddFull(row, Separator());
            AddFull(row, ActionButton(Icons.Undo, "Hoàn tác (Ctrl+Z khi đang vẽ)", () => UndoClicked?.Invoke()));
            AddFull(row, ActionButton(Icons.Trash, "Xoá hết nét vẽ", () => ClearClicked?.Invoke()));
            _freeze = ActionButton(Icons.Freeze, "Đóng băng màn hình: giữ hình hiện tại đứng yên để vẽ lên (bấm lại để bỏ)", () => FreezeClicked?.Invoke());
            AddFull(row, _freeze);
            AddFull(row, ActionButton(Icons.Camera, "Chụp màn hình kèm nét vẽ (chép vào clipboard + lưu ảnh)", () => SnapshotClicked?.Invoke()));
            row.Children.Add(Separator());

            _modeIcon = Icon(Icons.Pen, 16, 1.9);
            _modeText = new TextBlock { Foreground = TextMain, FontSize = 12.5, FontWeight = FontWeights.SemiBold, Margin = new Thickness(5, 0, 0, 0), VerticalAlignment = VerticalAlignment.Center };
            var modeContent = new StackPanel { Orientation = Orientation.Horizontal, Margin = new Thickness(8, 0, 9, 0) };
            modeContent.Children.Add(_modeIcon);
            modeContent.Children.Add(_modeText);
            _mode = MakeButton(0, modeContent, "");
            _mode.Click += (_, _) => ModeClicked?.Invoke();
            row.Children.Add(_mode);

            _collapse = ActionButton(Icons.Collapse, "Thu gọn thanh công cụ", () => SetCollapsed(!_collapsed));
            row.Children.Add(_collapse);
            var close = ActionButton(Icons.Close, "Tắt vẽ lên màn hình và xoá nét (Ctrl+Shift+D)", () => CloseClicked?.Invoke());
            close.MouseEnter += (_, _) => close.Background = Danger;
            row.Children.Add(close);

            _status = new TextBlock
            {
                Foreground = TextSoft, FontSize = 12, Margin = new Thickness(8, 2, 8, 4), TextWrapping = TextWrapping.Wrap,
                MaxWidth = 520, Visibility = Visibility.Collapsed
            };
            var root = new StackPanel();
            root.Children.Add(row);
            root.Children.Add(_status);

            var win = new Window
            {
                Style = null,   // bỏ style Window ngầm định của WPF-UI
                MinWidth = 0,
                MinHeight = 0,
                Title = "MinNote — Thanh vẽ lên màn hình",
                WindowStyle = WindowStyle.None,
                AllowsTransparency = true,
                Background = Brushes.Transparent,
                ResizeMode = ResizeMode.NoResize,
                ShowInTaskbar = false,
                ShowActivated = false,
                Topmost = true,
                SizeToContent = SizeToContent.WidthAndHeight,
                WindowStartupLocation = WindowStartupLocation.Manual,
                Left = -32000,
                Top = -32000,
                FontFamily = new FontFamily("Segoe UI Variable Text, Segoe UI"),
                Content = new Border
                {
                    Background = PanelBg, BorderBrush = PanelEdge, BorderThickness = new Thickness(1), CornerRadius = new CornerRadius(12),
                    Padding = new Thickness(5, 4, 5, 4), Child = root
                }
            };
            // Cửa sổ bị đóng từ bên ngoài (không qua Close()) ⇒ coi như bấm tắt, để không bỏ lại lớp kính chặn chuột
            win.Closed += (_, _) => { if (ReferenceEquals(_win, win)) { _win = null; _hwnd = IntPtr.Zero; CloseClicked?.Invoke(); } };
            ScreenInkWindow.KeepRestored(win);
            win.SourceInitialized += (_, _) =>
            {
                _hwnd = new WindowInteropHelper(win).Handle;
                SetWindowLong(_hwnd, GWL_EXSTYLE, GetWindowLong(_hwnd, GWL_EXSTYLE) | WS_EX_TOOLWINDOW | WS_EX_NOACTIVATE);
                if (_hideFromCapture && !SetWindowDisplayAffinity(_hwnd, WDA_EXCLUDEFROMCAPTURE))
                    _log($"[ScreenInk] Giấu thanh khỏi ảnh chụp lỗi {Marshal.GetLastWin32Error()}");
            };
            return win;
        }

        private void SetCollapsed(bool collapsed)
        {
            _collapsed = collapsed;
            foreach (var e in _full) e.Visibility = collapsed ? Visibility.Collapsed : Visibility.Visible;
            ((Viewbox)_collapse.Content).Child = IconCanvas(collapsed ? Icons.Expand : Icons.Collapse);
            _collapse.ToolTip = collapsed ? "Mở rộng thanh công cụ" : "Thu gọn thanh công cụ";
        }

        private void AddTool(Panel row, ScreenInkTool tool, string icon, string tip)
        {
            var b = ActionButton(icon, tip, () => ToolPicked?.Invoke(tool));
            _tools[tool] = b;
            // Khi thu gọn vẫn giữ Bút + Tẩy để vẽ / xoá nhanh
            if (tool is ScreenInkTool.Pen or ScreenInkTool.Eraser) row.Children.Add(b);
            else AddFull(row, b);
        }

        private void AddFull(Panel row, UIElement e)
        {
            _full.Add(e);
            row.Children.Add(e);
        }

        private static Button ActionButton(string icon, string tip, Action click)
        {
            var b = MakeButton(34, Icon(icon, 18, 1.9), tip);
            b.Click += (_, _) => click();
            return b;
        }

        private static Button MakeButton(double width, object content, string tip)
        {
            var bd = new FrameworkElementFactory(typeof(Border));
            bd.SetValue(Border.CornerRadiusProperty, new CornerRadius(8));
            bd.SetValue(Border.BackgroundProperty, new TemplateBindingExtension(Control.BackgroundProperty));
            var cp = new FrameworkElementFactory(typeof(ContentPresenter));
            cp.SetValue(FrameworkElement.HorizontalAlignmentProperty, HorizontalAlignment.Center);
            cp.SetValue(FrameworkElement.VerticalAlignmentProperty, VerticalAlignment.Center);
            bd.AppendChild(cp);
            var b = new Button
            {
                Content = content, Template = new ControlTemplate(typeof(Button)) { VisualTree = bd }, Background = Brushes.Transparent,
                Foreground = TextMain, Height = 34, Margin = new Thickness(1, 0, 1, 0), Cursor = Cursors.Hand, Focusable = false, Tag = false
            };
            if (width > 0) b.Width = width;
            if (tip.Length > 0) b.ToolTip = tip;
            b.MouseEnter += (_, _) => Paint(b);
            b.MouseLeave += (_, _) => Paint(b);
            return b;
        }

        private static void SetSelected(Button b, bool selected)
        {
            b.Tag = selected;
            Paint(b);
        }

        private static void Paint(Button b) =>
            b.Background = b.Tag is true ? Accent : b.IsMouseOver ? Hover : Brushes.Transparent;

        private static Border Separator() =>
            new() { Width = 1, Height = 22, Margin = new Thickness(4, 0, 4, 0), Background = PanelEdge };

        private static Viewbox Icon(string data, double size, double thickness) =>
            new() { Width = size, Height = size, Child = IconCanvas(data, thickness) };

        /// <summary>Biểu tượng nét 24×24 (kiểu Lucide) — vẽ bằng Path nên không phụ thuộc phông biểu tượng của máy.</summary>
        private static Canvas IconCanvas(string data, double thickness = 1.9)
        {
            var path = new Path
            {
                Data = Geometry.Parse(data), Stroke = TextMain, StrokeThickness = thickness,
                StrokeLineJoin = PenLineJoin.Round, StrokeStartLineCap = PenLineCap.Round, StrokeEndLineCap = PenLineCap.Round
            };
            var c = new Canvas { Width = 24, Height = 24 };
            c.Children.Add(path);
            return c;
        }

        private static Brush Frozen(Color c)
        {
            var b = new SolidColorBrush(c);
            b.Freeze();
            return b;
        }
    }
}
// [DM-COPYRIGHT-CORE: DoMiinhMath] Copyright (c) 2026 Đỗ Miinh Math — MinNote Proprietary (TDM-Reservation: 1).
