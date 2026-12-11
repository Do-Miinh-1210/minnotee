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
using System.IO;
using System.Linq;
using System.Threading.Tasks;
using System.Windows;
using System.Windows.Automation;
using System.Windows.Controls;
using System.Windows.Controls.Primitives;
using System.Windows.Media;
using System.Windows.Media.Imaging;
using System.Windows.Shapes;
using System.Windows.Threading;
using MinNote.Services;

namespace MinNote.Views
{
    /// <summary>
    /// Bảng "Cảnh phát" (OBS rút gọn cho thầy cô): ảnh xem trước + 5 ô bố cục bấm một lần, webcam (hình, góc, cỡ, lật gương),
    /// logo, dòng chữ dưới màn hình, màn hình chờ, hiệu ứng mờ dần. Đổi gì cũng áp ngay vào cửa sổ Live + buổi phát đang chạy và tự lưu.
    /// Là một khung nhìn của cảnh dùng chung (<see cref="LiveSceneHost"/>): hộp thoại phát và bảng Cảnh Live luôn khớp nhau.
    /// </summary>
    internal sealed class LiveScenePanel : IDisposable
    {
        private const int PreviewW = 384, PreviewH = 216;
        internal static readonly (LiveLayout Layout, string Name)[] Layouts =
        {
            (LiveLayout.Board, "Chỉ bảng"), (LiveLayout.BoardCam, "Bảng + webcam"), (LiveLayout.CamBig, "Webcam lớn"),
            (LiveLayout.SideBySide, "Cạnh nhau"), (LiveLayout.Waiting, "Màn hình chờ")
        };
        private static readonly LiveCorner[] CamCorners = { LiveCorner.BottomRight, LiveCorner.BottomLeft, LiveCorner.TopRight, LiveCorner.TopLeft };
        private static readonly Brush TextMain = Frozen(0xF1, 0xF5, 0xF9), TextSoft = Frozen(0x94, 0xA3, 0xB8), TileBg = Frozen(0x1E, 0x29, 0x3B);
        private static readonly Brush TileOn = Frozen(0x1E, 0x3A, 0x8A), TileEdge = Frozen(0x33, 0x41, 0x55), TileEdgeOn = Frozen(0x3B, 0x82, 0xF6);
        private static readonly Brush Paper = Frozen(0xE2, 0xE8, 0xF0), CamInk = Frozen(0xF5, 0x9E, 0x0B), Warn = Frozen(0xFB, 0xBF, 0x24);

        private readonly LiveStageController _live;
        private readonly LiveSceneHost _host;
        private readonly Dispatcher _ui;
        private readonly DispatcherTimer _textTimer;
        private readonly Button[] _tiles;
        private readonly ComboBox _camDevice, _camShape, _camCorner, _camSize, _logoCorner;
        private readonly CheckBox _mirror, _fade;
        private readonly TextBox _banner, _waiting;
        private readonly TextBlock _camStatus, _logoName;
        private readonly Image _previewImg = new() { Stretch = Stretch.Uniform };
        private readonly Border _previewBox;
        private bool _loading, _disposed;

        /// <summary>Cột phải: xem trước, bố cục, webcam, logo.</summary>
        public FrameworkElement View { get; }

        /// <summary>Nhóm chữ trên sóng (dòng chữ dưới, màn hình chờ, mờ dần) — đặt dưới cột trái cho hộp thoại vừa màn hình 150%.</summary>
        public FrameworkElement TextView { get; }

        private LiveSceneSettings S => _host.Settings;

        public LiveScenePanel(LiveStageController live, Dispatcher ui)
        {
            _live = live;
            _host = live.Scene;
            _ui = ui;
            _loading = true;

            _tiles = Layouts.Select(l => Tile(l.Layout, l.Name)).ToArray();
            _camDevice = Combo("(Webcam mặc định)");
            _camShape = Combo("Tròn", "Bo góc", "Chữ nhật");
            _camCorner = Combo("Góc phải dưới", "Góc trái dưới", "Góc phải trên", "Góc trái trên");
            _camSize = Combo("Nhỏ", "Vừa", "Lớn");
            _logoCorner = Combo("Góc trái trên", "Góc phải trên");
            _mirror = Check("Lật gương (như soi gương)");
            _fade = Check("Hiệu ứng chuyển cảnh mờ dần");
            _banner = Text(S.BannerText);
            _waiting = Text(S.WaitingText);
            _camStatus = Note("");
            _logoName = Note("");
            _camDevice.SelectedIndex = 0;
            RenderOptions.SetBitmapScalingMode(_previewImg, BitmapScalingMode.HighQuality);
            _previewBox = new Border { Child = _previewImg, Width = PreviewW, Height = PreviewH, BorderBrush = TileEdge, BorderThickness = new Thickness(1), CornerRadius = new CornerRadius(4), Margin = new Thickness(0, 8, 0, 0), HorizontalAlignment = HorizontalAlignment.Left };

            _camShape.SelectionChanged += (_, _) => Apply(S with { CamShape = (LiveCamShape)Math.Max(0, _camShape.SelectedIndex) });
            _camCorner.SelectionChanged += (_, _) => Apply(S with { CamCorner = CamCorners[Math.Max(0, _camCorner.SelectedIndex)] });
            _camSize.SelectionChanged += (_, _) => Apply(S with { CamSize = Math.Max(0, _camSize.SelectedIndex) });
            _logoCorner.SelectionChanged += (_, _) => Apply(S with { LogoCorner = _logoCorner.SelectedIndex == 0 ? LiveCorner.TopLeft : LiveCorner.TopRight });
            _camDevice.SelectionChanged += (_, _) => Apply(S with { CamDevice = _camDevice.SelectedIndex <= 0 ? "" : (string)_camDevice.SelectedItem });
            _mirror.Click += (_, _) => Apply(S with { CamMirror = _mirror.IsChecked == true });
            _fade.Click += (_, _) => Apply(S with { Fade = _fade.IsChecked == true });

            // Gõ chữ: đợi ngừng gõ 0,35 giây mới vẽ lại (khỏi dựng ảnh mỗi phím)
            _textTimer = new DispatcherTimer(DispatcherPriority.Background, ui) { Interval = TimeSpan.FromMilliseconds(350) };
            _textTimer.Tick += (_, _) =>
            {
                _textTimer.Stop();
                Apply(S with { BannerText = _banner.Text, WaitingText = _waiting.Text });
            };
            _banner.TextChanged += (_, _) => RestartTextTimer();
            _waiting.TextChanged += (_, _) => RestartTextTimer();

            View = BuildView();
            TextView = BuildTextView();
            _loading = false;
            _host.Changed += SyncFromHost;
            _host.CameraChanged += ShowCamStatus;
            _live.PreviewChanged += ShowPreviewSource;
            SyncFromHost();
            ShowCamStatus();
            ShowPreviewSource();
            LoadDevices();
        }

        public void Dispose()
        {
            if (_disposed) return;
            _host.Changed -= SyncFromHost;
            _host.CameraChanged -= ShowCamStatus;
            _live.PreviewChanged -= ShowPreviewSource;
            _textTimer.Stop();
            if (_banner.Text != S.BannerText || _waiting.Text != S.WaitingText) // còn chữ đang gõ dở chưa áp
                _host.Apply(S with { BannerText = _banner.Text, WaitingText = _waiting.Text });
            _disposed = true;
            _host.Flush();
        }

        private void RestartTextTimer()
        {
            if (_loading) return;
            _textTimer.Stop();
            _textTimer.Start();
        }

        private void Apply(LiveSceneSettings next)
        {
            if (_loading || _disposed) return;
            _host.Apply(next); // cảnh dùng chung báo Changed ⇒ SyncFromHost vẽ lại ô bố cục
        }

        // Cảnh đổi (từ bảng này, bảng còn lại hoặc menu chuột phải của cửa sổ Live) ⇒ các ô / hộp chọn khớp theo
        private void SyncFromHost()
        {
            if (_disposed) return;
            var s = S;
            _loading = true;
            _camShape.SelectedIndex = (int)s.CamShape;
            _camCorner.SelectedIndex = Array.IndexOf(CamCorners, s.CamCorner);
            _camSize.SelectedIndex = s.CamSize;
            _logoCorner.SelectedIndex = s.LogoCorner == LiveCorner.TopLeft ? 0 : 1;
            _mirror.IsChecked = s.CamMirror;
            _fade.IsChecked = s.Fade;
            int dev = s.CamDevice.Length == 0 ? 0 : _camDevice.Items.IndexOf(s.CamDevice);
            if (dev >= 0) _camDevice.SelectedIndex = dev;
            if (!_textTimer.IsEnabled) // đang gõ dở thì giữ chữ đang gõ
            {
                if (_banner.Text != s.BannerText) _banner.Text = s.BannerText;
                if (_waiting.Text != s.WaitingText) _waiting.Text = s.WaitingText;
            }
            _loading = false;
            UpdateTiles();
            ShowLogoName();
        }

        private void ShowCamStatus()
        {
            if (_disposed) return;
            _camStatus.Text = _host.CamStatus;
            _camStatus.Foreground = _host.CamFailed ? Warn : TextSoft;
        }

        // Ảnh xem trước = chính ảnh cửa sổ Live đang hiện (dùng chung WriteableBitmap, không ghép thêm lần nào)
        private void ShowPreviewSource()
        {
            if (_disposed) return;
            _previewImg.Source = _live.PreviewImage;
            _previewBox.Background = _live.PreviewBackground;
        }

        // Việc nặng chạy nền, kết quả quay về luồng giao diện (không phụ thuộc SynchronizationContext lúc tạo bảng)
        private void OnUiWhenDone<T>(Task<T> task, Action<Task<T>> then) =>
            task.ContinueWith(t => _ui.BeginInvoke(() => then(t)), TaskScheduler.Default);

        private void LoadDevices()
        {
            OnUiWhenDone(Task.Run(LiveWebcam.ListDevices), t =>
            {
                if (_disposed || t.Status != TaskStatus.RanToCompletion) return;
                _loading = true;
                foreach (var name in t.Result.Distinct()) _camDevice.Items.Add(name);
                int i = S.CamDevice.Length == 0 ? 0 : _camDevice.Items.IndexOf(S.CamDevice);
                _camDevice.SelectedIndex = Math.Max(0, i);
                if (t.Result.Count == 0) _camDevice.Items[0] = "(Không thấy webcam nào)";
                _loading = false;
            });
        }

        // ------------------------------------------------------------------ giao diện
        private FrameworkElement BuildView()
        {
            var root = new StackPanel { Margin = new Thickness(4, 16, 20, 18) };
            root.Children.Add(new TextBlock { Text = "Cảnh phát", Foreground = TextMain, FontSize = 16, FontWeight = FontWeights.SemiBold });
            root.Children.Add(Note("Ghép bảng viết, webcam, logo, dòng chữ — hiện cả trên cửa sổ Live (Meet / Zoom) và luồng phát, đổi được ngay khi đang phát."));
            root.Children.Add(_previewBox);

            root.Children.Add(Label("Bố cục"));
            var tiles = new UniformGrid { Columns = 5, Margin = new Thickness(0, 4, 0, 0), Width = PreviewW, HorizontalAlignment = HorizontalAlignment.Left };
            foreach (var t in _tiles) tiles.Children.Add(t);
            root.Children.Add(tiles);

            root.Children.Add(Label("Webcam"));
            _camDevice.Width = PreviewW;
            _camDevice.HorizontalAlignment = HorizontalAlignment.Left;
            root.Children.Add(_camDevice);
            root.Children.Add(Row(("Hình", _camShape), ("Góc", _camCorner), ("Cỡ", _camSize)));
            root.Children.Add(_mirror);
            root.Children.Add(_camStatus);

            root.Children.Add(Label("Logo (PNG nền trong suốt đẹp nhất)"));
            var pick = SmallButton("Chọn logo…");
            pick.Click += (_, _) => PickLogo();
            var drop = SmallButton("Bỏ logo");
            drop.Click += (_, _) => Apply(S with { LogoPath = "" });
            var logoRow = new Grid { Margin = new Thickness(0, 4, 0, 0), Width = PreviewW, HorizontalAlignment = HorizontalAlignment.Left };
            foreach (var w in new[] { 1.0, 0.06, 1.0, 0.06, 1.2 }) logoRow.ColumnDefinitions.Add(new ColumnDefinition { Width = new GridLength(w, GridUnitType.Star) });
            Grid.SetColumn(drop, 2);
            Grid.SetColumn(_logoCorner, 4);
            logoRow.Children.Add(pick);
            logoRow.Children.Add(drop);
            logoRow.Children.Add(_logoCorner);
            root.Children.Add(logoRow);
            root.Children.Add(_logoName);
            return root;
        }

        private FrameworkElement BuildTextView()
        {
            var root = new StackPanel { Margin = new Thickness(0, 6, 0, 0) };
            root.Children.Add(Label("Dòng chữ dưới màn hình (để trống ⇒ không hiện)"));
            root.Children.Add(_banner);
            root.Children.Add(Label("Chữ trên màn hình chờ"));
            root.Children.Add(_waiting);
            root.Children.Add(_fade);
            return root;
        }

        private void UpdateTiles()
        {
            for (int i = 0; i < _tiles.Length; i++)
            {
                bool on = Layouts[i].Layout == S.Layout;
                _tiles[i].Background = on ? TileOn : TileBg;
                _tiles[i].BorderBrush = on ? TileEdgeOn : TileEdge;
                if (_tiles[i].Content is StackPanel sp && sp.Children[0] is Canvas c) DrawMini(c, Layouts[i].Layout);
            }
        }

        // Hình thu nhỏ của bố cục, vẽ từ chính phép đặt khung của luồng phát ⇒ luôn khớp góc / hình / cỡ webcam đang chọn
        private void DrawMini(Canvas c, LiveLayout layout)
        {
            c.Children.Clear();
            const double k = 56.0 / 1280;
            var s = S with { Layout = layout };
            var (board, cam, shape) = LiveLayoutMath.Arrange(s, 1280, 720);
            if (board is LiveRect b) c.Children.Add(Place(new Rectangle { Fill = Paper, RadiusX = 1, RadiusY = 1 }, b, k));
            if (cam is LiveRect r)
            {
                Shape sh = shape == LiveCamShape.Circle ? new Ellipse() : new Rectangle { RadiusX = shape == LiveCamShape.Rounded ? 2 : 0, RadiusY = shape == LiveCamShape.Rounded ? 2 : 0 };
                sh.Fill = CamInk;
                // Webcam lớn: webcam phủ nền, bảng nhỏ nằm trên (đúng thứ tự ghép của luồng phát)
                c.Children.Insert(layout == LiveLayout.CamBig ? 0 : c.Children.Count, Place(sh, r, k));
            }
            if (layout == LiveLayout.Waiting) c.Children.Add(Place(new Rectangle { Fill = Paper, RadiusX = 1, RadiusY = 1 }, new LiveRect(400, 330, 480, 60), k));
        }

        private static Shape Place(Shape s, LiveRect r, double k)
        {
            s.Width = Math.Max(1, r.W * k);
            s.Height = Math.Max(1, r.H * k);
            Canvas.SetLeft(s, r.X * k);
            Canvas.SetTop(s, r.Y * k);
            return s;
        }

        private Button Tile(LiveLayout layout, string name)
        {
            var mini = new Canvas { Width = 56, Height = 31.5, Background = Frozen(0x0F, 0x17, 0x2A), ClipToBounds = true };
            var content = new StackPanel { HorizontalAlignment = HorizontalAlignment.Center };
            content.Children.Add(mini);
            content.Children.Add(new TextBlock { Text = name, Foreground = TextMain, FontSize = 10.5, TextAlignment = TextAlignment.Center, TextWrapping = TextWrapping.Wrap, Margin = new Thickness(0, 3, 0, 0) });
            var bd = new FrameworkElementFactory(typeof(Border));
            bd.SetValue(Border.CornerRadiusProperty, new CornerRadius(6));
            bd.SetValue(Border.BorderThicknessProperty, new Thickness(1.5));
            bd.SetValue(Border.BackgroundProperty, new TemplateBindingExtension(Control.BackgroundProperty));
            bd.SetValue(Border.BorderBrushProperty, new TemplateBindingExtension(Control.BorderBrushProperty));
            bd.SetValue(Border.PaddingProperty, new Thickness(4, 5, 4, 4));
            bd.AppendChild(new FrameworkElementFactory(typeof(ContentPresenter)));
            var b = new Button
            {
                Content = content,
                Template = new ControlTemplate(typeof(Button)) { VisualTree = bd },
                Margin = new Thickness(0, 0, 4, 0),
                Cursor = System.Windows.Input.Cursors.Hand // không ToolTip: cửa sổ nổi đè vùng viết sẽ bắt Live chuyển sang chụp chậm
            };
            AutomationProperties.SetName(b, name);
            b.Click += (_, _) => Apply(S with { Layout = layout });
            return b;
        }

        private void PickLogo()
        {
            var dlg = new Microsoft.Win32.OpenFileDialog { Title = "Chọn logo", Filter = "Ảnh (*.png;*.jpg;*.jpeg;*.bmp)|*.png;*.jpg;*.jpeg;*.bmp" };
            if (dlg.ShowDialog(Window.GetWindow(View)) != true) return;
            Apply(S with { LogoPath = dlg.FileName });
        }

        private void ShowLogoName()
        {
            string p = S.LogoPath;
            _logoName.Text = p.Length == 0 ? "Chưa có logo." : File.Exists(p) ? System.IO.Path.GetFileName(p) : "Không thấy tệp logo: " + System.IO.Path.GetFileName(p);
        }

        private Grid Row(params (string Label, ComboBox Box)[] items)
        {
            var g = new Grid { Margin = new Thickness(0, 6, 0, 0), Width = PreviewW, HorizontalAlignment = HorizontalAlignment.Left };
            for (int i = 0; i < items.Length; i++)
            {
                if (i > 0) g.ColumnDefinitions.Add(new ColumnDefinition { Width = new GridLength(8) });
                g.ColumnDefinitions.Add(new ColumnDefinition { Width = new GridLength(items[i].Label == "Góc" ? 1.4 : 1, GridUnitType.Star) });
                var cell = new StackPanel();
                cell.Children.Add(new TextBlock { Text = items[i].Label, Foreground = TextSoft, FontSize = 11.5 });
                items[i].Box.Margin = new Thickness(0, 2, 0, 0);
                cell.Children.Add(items[i].Box);
                Grid.SetColumn(cell, i * 2);
                g.Children.Add(cell);
            }
            return g;
        }

        private static ComboBox Combo(params string[] items)
        {
            var c = new ComboBox { Margin = new Thickness(0, 4, 0, 0), Width = double.NaN };
            foreach (var i in items) c.Items.Add(i);
            return c;
        }

        private static CheckBox Check(string text) => new() { Content = text, Foreground = TextMain, Margin = new Thickness(0, 8, 0, 0) };

        private static TextBox Text(string value) => new() { Text = value, MaxLength = LiveSceneSettings.MaxText, Margin = new Thickness(0, 4, 0, 0) };

        private static TextBlock Label(string text) => new() { Text = text, Foreground = TextSoft, FontSize = 12, Margin = new Thickness(0, 12, 0, 0) };

        private static TextBlock Note(string text) => new() { Text = text, Foreground = TextSoft, FontSize = 11.5, Margin = new Thickness(0, 4, 0, 0), TextWrapping = TextWrapping.Wrap, MaxWidth = PreviewW, HorizontalAlignment = HorizontalAlignment.Left };

        private static Button SmallButton(string text) => new() { Content = text, Height = 28, Margin = new Thickness(0) };

        private static Brush Frozen(byte r, byte g, byte b)
        {
            var brush = new SolidColorBrush(Color.FromRgb(r, g, b));
            brush.Freeze();
            return brush;
        }
    }
}
// [DM-COPYRIGHT-CORE: DoMiinhMath] Copyright (c) 2026 Đỗ Miinh Math — MinNote Proprietary (TDM-Reservation: 1).
