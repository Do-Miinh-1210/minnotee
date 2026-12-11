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
using System.Windows.Input;
using System.Windows.Interop;
using System.Windows.Media;
using System.Windows.Media.Imaging;
using System.Windows.Shapes;

namespace MinNote.Views
{
    /// <summary>
    /// Bảng "Màn hình phụ" trên màn hình máy (giống Presenter View của PowerPoint): xem trước đúng hình TV đang/sẽ chiếu,
    /// xác nhận Bắt đầu chiếu, Màn đen, Dừng chiếu. Hình xem trước do DWM sao chép từ cửa sổ chính (GPU, không trễ).
    /// Cửa sổ đặt WDA_EXCLUDEFROMCAPTURE nên không lọt vào ảnh chụp vùng viết, màu giấy lấy mẫu hay video quay màn hình.
    /// </summary>
    public sealed class PresenterMonitor : IDisposable
    {
        private const int GWL_EXSTYLE = -20;
        private const int WS_EX_TOOLWINDOW = 0x00000080;
        private const int WS_EX_NOACTIVATE = 0x08000000;
        private const uint WDA_EXCLUDEFROMCAPTURE = 0x00000011;
        private const int DWMWA_WINDOW_CORNER_PREFERENCE = 33;
        private const int DWMWCP_ROUND = 2;
        private const int DWM_TNP_RECTDESTINATION = 0x1;
        private const int DWM_TNP_RECTSOURCE = 0x2;
        private const int DWM_TNP_OPACITY = 0x4;
        private const int DWM_TNP_VISIBLE = 0x8;
        private const int DWM_TNP_SOURCECLIENTAREAONLY = 0x10;
        private const uint MONITOR_DEFAULTTONEAREST = 2;
        private const double PanelWidth = 340;    // DIP
        private const double Pad = 12;
        private const double MarginDip = 16;       // cách mép vùng làm việc
        private const byte StandbyOpacity = 150;   // hình xem trước mờ đi khi chưa chiếu

        [StructLayout(LayoutKind.Sequential)]
        private struct RECT { public int Left, Top, Right, Bottom; }

        [StructLayout(LayoutKind.Sequential)]
        private struct MONITORINFO { public int cbSize; public RECT rcMonitor; public RECT rcWork; public int dwFlags; }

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

        [DllImport("dwmapi.dll")] private static extern int DwmRegisterThumbnail(IntPtr dest, IntPtr src, out IntPtr thumb);
        [DllImport("dwmapi.dll")] private static extern int DwmUnregisterThumbnail(IntPtr thumb);
        [DllImport("dwmapi.dll")] private static extern int DwmUpdateThumbnailProperties(IntPtr thumb, ref DWM_THUMBNAIL_PROPERTIES props);
        [DllImport("dwmapi.dll")] private static extern int DwmSetWindowAttribute(IntPtr hwnd, int attr, ref int value, int size);
        [DllImport("user32.dll")] private static extern int GetWindowLong(IntPtr hWnd, int nIndex);
        [DllImport("user32.dll")] private static extern int SetWindowLong(IntPtr hWnd, int nIndex, int dwNewLong);
        [DllImport("user32.dll", SetLastError = true)] private static extern bool SetWindowDisplayAffinity(IntPtr hWnd, uint affinity);
        [DllImport("user32.dll")] private static extern IntPtr MonitorFromWindow(IntPtr hwnd, uint flags);
        [DllImport("user32.dll")] private static extern bool GetMonitorInfo(IntPtr hMonitor, ref MONITORINFO info);

        private static readonly Brush PanelBg = Frozen(Color.FromRgb(0x0F, 0x17, 0x2A));
        private static readonly Brush PanelEdge = Frozen(Color.FromRgb(0x33, 0x41, 0x55));
        private static readonly Brush TextMain = Frozen(Color.FromRgb(0xF1, 0xF5, 0xF9));
        private static readonly Brush TextSoft = Frozen(Color.FromRgb(0x94, 0xA3, 0xB8));
        private static readonly Brush DotLive = Frozen(Color.FromRgb(0xEF, 0x44, 0x44));
        private static readonly Brush DotBlack = Frozen(Color.FromRgb(0xF5, 0x9E, 0x0B));
        private static readonly Brush DotIdle = Frozen(Color.FromRgb(0x64, 0x74, 0x8B));
        private static readonly Brush StandbyScreen = Frozen(Color.FromRgb(0x1E, 0x29, 0x3B));
        private static readonly Brush BtnPrimary = Frozen(Color.FromRgb(0x25, 0x63, 0xEB));
        private static readonly Brush BtnPrimaryHover = Frozen(Color.FromRgb(0x1D, 0x4E, 0xD8));
        private static readonly Brush BtnGhost = Frozen(Color.FromRgb(0x1E, 0x29, 0x3B));
        private static readonly Brush BtnGhostHover = Frozen(Color.FromRgb(0x33, 0x41, 0x55));
        private static readonly Brush TextStop = Frozen(Color.FromRgb(0xFC, 0xA5, 0xA5));
        private static readonly FontFamily IconFont = new("Segoe Fluent Icons, Segoe MDL2 Assets");

        private readonly Window _owner;
        private readonly Action<string> _log;
        private Window? _win;
        private IntPtr _thumb;
        private Ellipse? _dot;
        private TextBlock? _title, _sub, _hint, _overlay;
        private Border? _screen;
        private Image? _still;
        private FrameworkElement? _body;
        private Button? _primary, _secondary, _corner, _quick;
        private bool _presenting, _blackout, _collapsed, _placed;
        private double _aspect = 16.0 / 9.0;
        private Int32Rect? _src;
        private ProjectorContent _content = ProjectorContent.Blank;
        private Brush _screenBg = Brushes.Black;
        private ProjectorBands? _bandsData;      // phần trang thật hai dải trên/dưới, giống hệt trên TV
        private BandPainter? _bandPainter;
        private bool _disposed;

        public event Action? StartRequested;
        public event Action? StopRequested;
        public event Action? BlackoutToggled;

        /// <summary>Chữ trên bảng theo trạng thái. Quick = nút bấm nhanh trên thanh thu nhỏ ("" khi bảng mở rộng).</summary>
        public readonly record struct PanelLook(string Title, string Primary, string Secondary, string Quick, bool Body);

        public PresenterMonitor(Window owner, Action<string> log)
        {
            _owner = owner;
            _log = log;
        }

        public bool IsShown => _win != null;

        /// <summary>Hiện / cập nhật bảng. presenting=false ⇒ đang chờ xác nhận (TV vẫn dùng như màn hình thường).</summary>
        public void Show(bool presenting, bool blackout, string tvLabel, double tvAspect, Int32Rect avoidPx)
        {
            if (_disposed) return;
            double aspect = ClampAspect(tvAspect);
            bool aspectChanged = Math.Abs(aspect - _aspect) > 0.001;
            _presenting = presenting;
            _blackout = presenting && blackout;
            _aspect = aspect;
            // Giữ thanh thu nhỏ qua các lần cập nhật (đổi màn hình, dừng chiếu…); chỉ mở rộng lại khi bảng được tạo mới (nối TV / bật nút TV)
            if (_win == null) Create();
            if (_win == null || _sub == null || _screen == null) return;
            _sub.Text = tvLabel;
            if (aspectChanged) _screen.Height = ScreenHeight(ScreenWidth, _aspect);
            ApplyState();
            if (!_placed) Place(avoidPx);
        }

        /// <summary>Đồng bộ khung xem trước với đúng hình đang/sẽ lên TV.</summary>
        public void Mirror(Int32Rect? srcRel, ProjectorContent content, Brush background, BitmapSource? still, ProjectorBands? bands)
        {
            if (_win == null || _still == null) return;
            _src = srcRel;
            _content = content;
            _screenBg = background;
            _bandsData = bands;
            _still.Source = still;
            ApplyState();
        }

        public void Hide()
        {
            if (_win == null) return;
            if (_thumb != IntPtr.Zero) { DwmUnregisterThumbnail(_thumb); _thumb = IntPtr.Zero; }
            try { _win.Close(); }
            catch (InvalidOperationException ex) { _log($"[Presenter] Đóng bảng màn hình phụ: {ex.Message}"); }
            _win = null;
            _placed = false;
            _collapsed = false;
        }

        public void Dispose()
        {
            if (_disposed) return;
            _disposed = true;
            Hide();
        }

        /// <summary>Thuần logic: tỉ lệ TV hợp lý (TV dọc / siêu rộng vẫn vừa bảng).</summary>
        public static double ClampAspect(double aspect) =>
            double.IsFinite(aspect) && aspect > 0 ? Math.Clamp(aspect, 0.75, 2.4) : 16.0 / 9.0;

        public static double ScreenHeight(double width, double aspect) => Math.Round(width / ClampAspect(aspect));

        /// <summary>
        /// Thuần logic: chữ trên bảng. Thu nhỏ ("Để sau" / nút góc) ⇒ thanh nhỏ luôn còn một nút bấm nhanh
        /// (▶ Chiếu / Bật lại hình / Màn đen) để không bao giờ mất hết nút điều khiển trình chiếu.
        /// </summary>
        public static PanelLook Look(bool presenting, bool blackout, bool collapsed)
        {
            blackout = presenting && blackout;
            string primary = !presenting ? "▶  Bắt đầu chiếu" : blackout ? "Bật lại hình" : "Màn đen";
            return new PanelLook(
                Title: !presenting ? "CHƯA CHIẾU" : blackout ? "MÀN ĐEN" : "ĐANG CHIẾU",
                Primary: primary,
                Secondary: !presenting ? "Để sau" : "■  Dừng chiếu",
                Quick: !collapsed ? "" : !presenting ? "▶  Chiếu" : primary,
                Body: !collapsed);
        }

        /// <summary>
        /// Thuần logic: góc dưới-phải vùng làm việc; nếu đè lên khung cần tránh (TV giả lập khi test) thì sang góc dưới-trái.
        /// Mọi giá trị cùng một hệ đơn vị.
        /// </summary>
        public static Point PlacePanel(Rect work, Size panel, Rect? avoid, double margin)
        {
            double y = Math.Max(work.Top, work.Bottom - panel.Height - margin);
            var right = new Point(Math.Max(work.Left, work.Right - panel.Width - margin), y);
            if (avoid is not Rect a || !a.IntersectsWith(new Rect(right, panel))) return right;
            return new Point(work.Left + margin, y);
        }

        private static double ScreenWidth => PanelWidth - 2 * Pad - 2;

        private void Create()
        {
            _dot = new Ellipse { Width = 9, Height = 9, Margin = new Thickness(0, 0, 8, 0), VerticalAlignment = VerticalAlignment.Center };
            _title = new TextBlock { Foreground = TextMain, FontWeight = FontWeights.Bold, FontSize = 12.5 };
            _sub = new TextBlock { Foreground = TextSoft, FontSize = 11.5, TextTrimming = TextTrimming.CharacterEllipsis };
            var titles = new StackPanel { VerticalAlignment = VerticalAlignment.Center };
            titles.Children.Add(_title);
            titles.Children.Add(_sub);
            _corner = MakeButton("", BtnGhost, BtnGhostHover, TextSoft, 28, 26);
            _corner.FontFamily = IconFont;
            _corner.FontSize = 10;
            _corner.Click += (_, _) => OnCorner();
            DockPanel.SetDock(_corner, Dock.Right);
            // Nút bấm nhanh trên thanh thu nhỏ: chiếu / bật lại hình không cần mở rộng bảng
            _quick = MakeButton("", BtnPrimary, BtnPrimaryHover, Brushes.White, 0, 26);
            _quick.MinWidth = 96; // khuôn nút không có lề trong ⇒ chữ căn giữa trong độ rộng tối thiểu
            _quick.FontSize = 12;
            _quick.Margin = new Thickness(6, 0, 6, 0);
            _quick.Click += (_, _) => OnPrimary();
            DockPanel.SetDock(_quick, Dock.Right);
            var header = new DockPanel { LastChildFill = true, Background = Brushes.Transparent, Cursor = Cursors.SizeAll };
            header.Children.Add(_corner);
            header.Children.Add(_quick);
            var left = new StackPanel { Orientation = Orientation.Horizontal };
            left.Children.Add(_dot);
            left.Children.Add(titles);
            header.Children.Add(left);
            header.MouseLeftButtonDown += OnHeaderDown;

            _still = new Image { Stretch = Stretch.Uniform };
            RenderOptions.SetBitmapScalingMode(_still, BitmapScalingMode.HighQuality);
            _overlay = new TextBlock
            {
                Foreground = TextMain, FontSize = 12.5, TextWrapping = TextWrapping.Wrap, TextAlignment = TextAlignment.Center,
                HorizontalAlignment = HorizontalAlignment.Center, VerticalAlignment = VerticalAlignment.Center, Margin = new Thickness(12)
            };
            var screenGrid = new Grid();
            _bandPainter = new BandPainter();
            screenGrid.Children.Add(_bandPainter.Surface);
            screenGrid.Children.Add(_still);
            screenGrid.Children.Add(_overlay);
            _screen = new Border
            {
                Width = ScreenWidth, Height = ScreenHeight(ScreenWidth, _aspect), Margin = new Thickness(0, 10, 0, 0),
                Background = Brushes.Black, BorderBrush = PanelEdge, BorderThickness = new Thickness(1), ClipToBounds = true,
                Child = screenGrid
            };
            _screen.SizeChanged += (_, _) => UpdateThumbnail();

            _hint = new TextBlock { Foreground = TextSoft, FontSize = 11.5, TextWrapping = TextWrapping.Wrap, Margin = new Thickness(0, 8, 0, 0) };
            _primary = MakeButton("", BtnPrimary, BtnPrimaryHover, Brushes.White, 0, 34);
            _secondary = MakeButton("", BtnGhost, BtnGhostHover, TextMain, 0, 34);
            _primary.Click += (_, _) => OnPrimary();
            _secondary.Click += (_, _) => OnSecondary();
            var buttons = new Grid { Margin = new Thickness(0, 10, 0, 0) };
            buttons.ColumnDefinitions.Add(new ColumnDefinition { Width = new GridLength(1, GridUnitType.Star) });
            buttons.ColumnDefinitions.Add(new ColumnDefinition { Width = new GridLength(8) });
            buttons.ColumnDefinitions.Add(new ColumnDefinition { Width = new GridLength(1, GridUnitType.Star) });
            Grid.SetColumn(_secondary, 2);
            buttons.Children.Add(_primary);
            buttons.Children.Add(_secondary);

            var body = new StackPanel();
            body.Children.Add(_screen);
            body.Children.Add(_hint);
            body.Children.Add(buttons);
            _body = body;

            var root = new StackPanel { Margin = new Thickness(Pad, 10, Pad, Pad) };
            root.Children.Add(header);
            root.Children.Add(body);

            var win = new Window
            {
                Style = null,   // bỏ style Window ngầm định của WPF-UI (ép kích thước tối thiểu ⇒ không thu gọn được)
                MinWidth = 0,
                MinHeight = 0,
                Title = "MinNote — Màn hình phụ",
                WindowStyle = WindowStyle.None,
                ResizeMode = ResizeMode.NoResize,
                ShowInTaskbar = false,
                ShowActivated = false,
                Owner = _owner,
                WindowStartupLocation = WindowStartupLocation.Manual,
                Width = PanelWidth,
                Background = PanelBg,
                BorderBrush = PanelEdge,
                BorderThickness = new Thickness(1),
                FontFamily = new FontFamily("Segoe UI Variable Text, Segoe UI"),
                Left = -32000,
                Top = -32000,
                Content = root
            };
            win.SourceInitialized += (_, _) => OnSourceInitialized(win);
            win.SizeChanged += (_, _) => UpdateThumbnail();
            win.LocationChanged += (_, _) => UpdateThumbnail();
            _win = win;
            ApplyState();
            win.Show();
        }

        private void OnSourceInitialized(Window win)
        {
            IntPtr h = new WindowInteropHelper(win).Handle;
            SetWindowLong(h, GWL_EXSTYLE, GetWindowLong(h, GWL_EXSTYLE) | WS_EX_TOOLWINDOW | WS_EX_NOACTIVATE);
#if DEBUG
            // Kiểm thử bằng ảnh chụp màn hình (MINNOTE_PROJECTOR_TEST=1): cho phép chụp bảng
            bool capturable = Environment.GetEnvironmentVariable("MINNOTE_PROJECTOR_TEST") == "1";
#else
            const bool capturable = false;
#endif
            if (!capturable && !SetWindowDisplayAffinity(h, WDA_EXCLUDEFROMCAPTURE))
                _log($"[Presenter] SetWindowDisplayAffinity lỗi {Marshal.GetLastWin32Error()} (Windows cũ: bảng có thể lọt vào ảnh chụp)");
            int round = DWMWCP_ROUND;
            DwmSetWindowAttribute(h, DWMWA_WINDOW_CORNER_PREFERENCE, ref round, sizeof(int));
            IntPtr owner = new WindowInteropHelper(_owner).Handle;
            int hr = owner == IntPtr.Zero ? -1 : DwmRegisterThumbnail(h, owner, out _thumb);
            if (hr != 0) _log($"[Presenter] DwmRegisterThumbnail lỗi 0x{hr:X8} (bảng vẫn dùng được, không có hình xem trước)");
        }

        /// <summary>Đặt bảng ở góc dưới-phải vùng làm việc của màn hình máy (lần đầu hiện).</summary>
        private void Place(Int32Rect avoidPx)
        {
            if (_win == null) return;
            var src = PresentationSource.FromVisual(_owner);
            double sx = src?.CompositionTarget?.TransformToDevice.M11 ?? 1.0;
            double sy = src?.CompositionTarget?.TransformToDevice.M22 ?? 1.0;
            var info = new MONITORINFO { cbSize = Marshal.SizeOf<MONITORINFO>() };
            IntPtr mon = MonitorFromWindow(new WindowInteropHelper(_owner).Handle, MONITOR_DEFAULTTONEAREST);
            Rect work = mon != IntPtr.Zero && GetMonitorInfo(mon, ref info)
                ? new Rect(info.rcWork.Left / sx, info.rcWork.Top / sy, (info.rcWork.Right - info.rcWork.Left) / sx, (info.rcWork.Bottom - info.rcWork.Top) / sy)
                : SystemParameters.WorkArea;
            FitHeight();
            double height = double.IsNaN(_win.Height) ? 300 : _win.Height;
            Rect? avoid = avoidPx.Width > 0 && avoidPx.Height > 0
                ? new Rect(avoidPx.X / sx, avoidPx.Y / sy, avoidPx.Width / sx, avoidPx.Height / sy)
                : null;
            var at = PlacePanel(work, new Size(PanelWidth, height), avoid, MarginDip);
            _win.Left = at.X;
            _win.Top = at.Y;
            _placed = true;
        }

        private void ApplyState()
        {
            if (_win == null || _dot == null || _title == null || _hint == null || _overlay == null || _screen == null
                || _still == null || _body == null || _primary == null || _secondary == null || _corner == null || _quick == null) return;

            var look = Look(_presenting, _blackout, _collapsed);
            _dot.Fill = !_presenting ? DotIdle : _blackout ? DotBlack : DotLive;
            _title.Text = look.Title;
            _corner.Content = _collapsed ? "\uE740" : "\uE921";
            _corner.ToolTip = _collapsed ? "Mở rộng bảng màn hình phụ" : "Thu nhỏ bảng (vẫn còn nút để chiếu / bật lại hình)";
            _body.Visibility = look.Body ? Visibility.Visible : Visibility.Collapsed;

            _hint.Visibility = _presenting ? Visibility.Collapsed : Visibility.Visible;
            _hint.Text = "TV / máy chiếu vẫn đang dùng như màn hình thường. Khung trên là hình sẽ chiếu (chỉ trang viết, không có thanh công cụ). " +
                         "Không dùng máy chiếu thì tắt nút TV trên thanh công cụ.";
            bool primaryBlue = !_presenting || _blackout;
            string primaryTip = !_presenting ? "Chiếu trang viết lên TV / máy chiếu" : _blackout ? "TV hiện lại trang viết" : "Tạm che bảng: TV hiện logo MinNote chạy vòng vòng (học sinh không thấy bảng)";
            _primary.Content = look.Primary;
            _primary.ToolTip = primaryTip;
            SetButtonColors(_primary, primaryBlue ? BtnPrimary : BtnGhost, primaryBlue ? BtnPrimaryHover : BtnGhostHover, primaryBlue ? Brushes.White : TextMain);
            _quick.Content = look.Quick;
            _quick.ToolTip = primaryTip;
            _quick.Visibility = look.Quick.Length > 0 ? Visibility.Visible : Visibility.Collapsed;
            SetButtonColors(_quick, primaryBlue ? BtnPrimary : BtnGhost, primaryBlue ? BtnPrimaryHover : BtnGhostHover, primaryBlue ? Brushes.White : TextMain);
            _secondary.Content = look.Secondary;
            _secondary.Foreground = _presenting ? TextStop : TextMain;
            _secondary.ToolTip = !_presenting ? "Thu bảng thành thanh nhỏ (vẫn còn nút ▶ Chiếu), TV dùng như màn hình thường" : "Thôi chiếu, TV trở lại màn hình thường";

            bool picture = !_blackout && _content != ProjectorContent.Blank;
            _screen.Background = !_presenting ? StandbyScreen : picture ? _screenBg : Brushes.Black;
            _still.Visibility = !_blackout && _content == ProjectorContent.Still ? Visibility.Visible : Visibility.Collapsed;
            _still.Opacity = _presenting ? 1.0 : StandbyOpacity / 255.0;
            _overlay.Text = _blackout ? "Học sinh đang thấy logo MinNote chạy vòng vòng (màn đen)"
                : picture ? ""
                : _presenting ? "Bảng viết đang bị che — TV để màn đen" : "Chưa có trang viết để chiếu";
            _overlay.Visibility = _overlay.Text.Length > 0 ? Visibility.Visible : Visibility.Collapsed;
            FitHeight();
            UpdateThumbnail();
        }

        /// <summary>
        /// Chiều cao cửa sổ = chiều cao nội dung (không dùng SizeToContent: cửa sổ WS_EX_NOACTIVATE không tự co khi thu gọn).
        /// Giữ nguyên mép dưới để bảng không nhảy lên che trang viết.
        /// </summary>
        private void FitHeight()
        {
            if (_win?.Content is not FrameworkElement root) return;
            root.Measure(new Size(PanelWidth - 2, double.PositiveInfinity));
            double h = Math.Ceiling(root.DesiredSize.Height) + 2; // + viền 1px trên/dưới
            if (!double.IsNaN(_win.Height) && Math.Abs(_win.Height - h) < 0.5) return;
            double bottom = double.IsNaN(_win.Height) ? double.NaN : _win.Top + _win.Height;
            _win.Height = h;
            if (_placed && double.IsFinite(bottom)) _win.Top = bottom - h;
        }

        private void UpdateThumbnail()
        {
            if (_win == null || _screen == null) return;
            var props = new DWM_THUMBNAIL_PROPERTIES
            {
                dwFlags = DWM_TNP_VISIBLE | DWM_TNP_OPACITY | DWM_TNP_SOURCECLIENTAREAONLY,
                opacity = _presenting ? (byte)255 : StandbyOpacity,
                fSourceClientAreaOnly = false
            };
            var winSrc = PresentationSource.FromVisual(_win);
            bool visible = !_collapsed && !_blackout && _content != ProjectorContent.Blank && _src is { Width: > 0, Height: > 0 }
                && _screen.IsVisible && winSrc?.CompositionTarget != null;
            if (visible && _src is Int32Rect s && winSrc?.CompositionTarget is { } target)
            {
                var m = target.TransformToDevice;
                Point tl = _screen.TransformToAncestor(_win).Transform(new Point(1, 1)); // bên trong viền 1px
                int bx = (int)Math.Round(tl.X * m.M11), by = (int)Math.Round(tl.Y * m.M22);
                int bw = (int)Math.Round((_screen.ActualWidth - 2) * m.M11), bh = (int)Math.Round((_screen.ActualHeight - 2) * m.M22);
                var (x, y, w, h) = ProjectorController.FitRect(s.Width, s.Height, bw, bh);
                // Hai dải trang liền mạch (DIP, gốc = góc trong viền khung) — giống hệt hai dải trên TV
                _bandPainter?.Place(new Rect(x / m.M11, y / m.M22, w / m.M11, h / m.M22), bh / m.M22, _bandsData, true,
                    _presenting ? 1.0 : StandbyOpacity / 255.0);
                if (_content == ProjectorContent.Live)
                {
                    props.dwFlags |= DWM_TNP_RECTSOURCE | DWM_TNP_RECTDESTINATION;
                    props.rcSource = new RECT { Left = s.X, Top = s.Y, Right = s.X + s.Width, Bottom = s.Y + s.Height };
                    props.rcDestination = new RECT { Left = bx + x, Top = by + y, Right = bx + x + w, Bottom = by + y + h };
                    props.fVisible = true;
                }
            }
            else
            {
                _bandPainter?.Place(Rect.Empty, 0, null, false);
            }
            if (_thumb == IntPtr.Zero) return;
            int hr = DwmUpdateThumbnailProperties(_thumb, ref props);
            if (hr != 0) _log($"[Presenter] DwmUpdateThumbnailProperties lỗi 0x{hr:X8}");
        }

        private void OnCorner() => SetCollapsed(!_collapsed);

        private void SetCollapsed(bool collapsed)
        {
            if (_collapsed == collapsed) return;
            _collapsed = collapsed;
            _log($"[Presenter] {(collapsed ? "Thu nhỏ bảng màn hình phụ" : "Mở rộng bảng màn hình phụ")}");
            ApplyState();
        }

        private void OnPrimary()
        {
            if (!_presenting) StartRequested?.Invoke();
            else BlackoutToggled?.Invoke();
        }

        private void OnSecondary()
        {
            if (!_presenting) SetCollapsed(true); // "Để sau": thu thành thanh nhỏ, không đóng hẳn (trước đây mất hết nút, phải tắt/bật nút TV)
            else StopRequested?.Invoke();
        }

        private void OnHeaderDown(object sender, MouseButtonEventArgs e)
        {
            if (_win == null || IsInsideButton(e.OriginalSource as DependencyObject)) return;
            if (_collapsed && e.ClickCount == 2) { SetCollapsed(false); return; }
            try { _win.DragMove(); }
            catch (InvalidOperationException ex) { _log($"[Presenter] Kéo bảng: {ex.Message}"); }
        }

        private static bool IsInsideButton(DependencyObject? d)
        {
            for (; d != null; d = d is Visual ? VisualTreeHelper.GetParent(d) : LogicalTreeHelper.GetParent(d))
                if (d is Button) return true;
            return false;
        }

        private static Button MakeButton(string text, Brush bg, Brush hover, Brush fg, double width, double height)
        {
            var bd = new FrameworkElementFactory(typeof(Border), "bd");
            bd.SetValue(Border.CornerRadiusProperty, new CornerRadius(7));
            bd.SetValue(Border.BackgroundProperty, new TemplateBindingExtension(Control.BackgroundProperty));
            var cp = new FrameworkElementFactory(typeof(ContentPresenter));
            cp.SetValue(FrameworkElement.HorizontalAlignmentProperty, HorizontalAlignment.Center);
            cp.SetValue(FrameworkElement.VerticalAlignmentProperty, VerticalAlignment.Center);
            bd.AppendChild(cp);
            var btn = new Button
            {
                Content = text, Template = new ControlTemplate(typeof(Button)) { VisualTree = bd }, Foreground = fg, Background = bg,
                FontSize = 12.5, FontWeight = FontWeights.SemiBold, Height = height, Cursor = Cursors.Hand, Focusable = false, Tag = (bg, hover)
            };
            if (width > 0) btn.Width = width;
            else btn.HorizontalAlignment = HorizontalAlignment.Stretch; // style ngầm của WPF-UI căn trái ⇒ ép giãn đủ cột
            btn.MouseEnter += (_, _) => { if (btn.Tag is ValueTuple<Brush, Brush> t) btn.Background = t.Item2; };
            btn.MouseLeave += (_, _) => { if (btn.Tag is ValueTuple<Brush, Brush> t) btn.Background = t.Item1; };
            return btn;
        }

        private static void SetButtonColors(Button btn, Brush bg, Brush hover, Brush fg)
        {
            btn.Tag = (bg, hover);
            btn.Background = btn.IsMouseOver ? hover : bg;
            btn.Foreground = fg;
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
