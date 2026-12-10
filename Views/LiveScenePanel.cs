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
using System.Diagnostics;
using System.IO;
using System.Linq;
using System.Threading;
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
    /// logo, dòng chữ dưới màn hình, màn hình chờ, hiệu ứng mờ dần. Đổi gì cũng áp ngay vào buổi phát đang chạy và tự lưu.
    /// </summary>
    internal sealed class LiveScenePanel : IDisposable
    {
        private const int PreviewW = 384, PreviewH = 216;
        private static readonly (LiveLayout Layout, string Name)[] Layouts =
        {
            (LiveLayout.Board, "Chỉ bảng"), (LiveLayout.BoardCam, "Bảng + webcam"), (LiveLayout.CamBig, "Webcam lớn"),
            (LiveLayout.SideBySide, "Cạnh nhau"), (LiveLayout.Waiting, "Màn hình chờ")
        };
        private static readonly LiveCorner[] CamCorners = { LiveCorner.BottomRight, LiveCorner.BottomLeft, LiveCorner.TopRight, LiveCorner.TopLeft };
        private static readonly Brush TextMain = Frozen(0xF1, 0xF5, 0xF9), TextSoft = Frozen(0x94, 0xA3, 0xB8), TileBg = Frozen(0x1E, 0x29, 0x3B);
        private static readonly Brush TileOn = Frozen(0x1E, 0x3A, 0x8A), TileEdge = Frozen(0x33, 0x41, 0x55), TileEdgeOn = Frozen(0x3B, 0x82, 0xF6);
        private static readonly Brush Paper = Frozen(0xE2, 0xE8, 0xF0), CamInk = Frozen(0xF5, 0x9E, 0x0B), Warn = Frozen(0xFB, 0xBF, 0x24);

        private readonly LiveStageController _live;
        private readonly Action<string> _log;
        private readonly Dispatcher _ui;
        private readonly Stopwatch _clock = Stopwatch.StartNew();
        private readonly DispatcherTimer _previewTimer, _saveTimer, _textTimer;
        private readonly Button[] _tiles;
        private readonly ComboBox _camDevice, _camShape, _camCorner, _camSize, _logoCorner;
        private readonly CheckBox _mirror, _fade;
        private readonly TextBox _banner, _waiting;
        private readonly TextBlock _camStatus, _logoName;
        private readonly WriteableBitmap _previewWb = new(PreviewW, PreviewH, 96, 96, PixelFormats.Bgr32, null);
        private readonly LiveCompositor _previewComp = new(PreviewW, PreviewH);
        private readonly byte[] _previewNv = new byte[PreviewW * PreviewH * 3 / 2], _previewBgra = new byte[PreviewW * PreviewH * 4];

        private LiveSceneSettings _settings;
        private LiveScene _previewScene;
        private LiveStreamSession? _session;
        private LiveWebcam? _cam;
        private bool _camStarting, _loading, _disposed, _loggedPreview;
        private int _previewBusy;
        private byte[] _boardBuf = Array.Empty<byte>(), _camBuf = Array.Empty<byte>();
        private int _camW, _camH;
        private long _camSeq;
        private LiveWebcam? _camOfBuf;

        /// <summary>Cột phải: xem trước, bố cục, webcam, logo.</summary>
        public FrameworkElement View { get; }

        /// <summary>Nhóm chữ trên sóng (dòng chữ dưới, màn hình chờ, mờ dần) — đặt dưới cột trái cho hộp thoại vừa màn hình 150%.</summary>
        public FrameworkElement TextView { get; }

        public LiveScenePanel(LiveStageController live, Action<string> log, Dispatcher ui)
        {
            _live = live;
            _log = log;
            _ui = ui;
            _settings = LiveSceneSettings.Load(LiveSceneSettings.DefaultPath);
            _previewScene = LiveSceneRenderer.Build(_settings, PreviewW, PreviewH);
            _loading = true;

            _tiles = Layouts.Select(l => Tile(l.Layout, l.Name)).ToArray();
            _camDevice = Combo("(Webcam mặc định)");
            _camShape = Combo("Tròn", "Bo góc", "Chữ nhật");
            _camCorner = Combo("Góc phải dưới", "Góc trái dưới", "Góc phải trên", "Góc trái trên");
            _camSize = Combo("Nhỏ", "Vừa", "Lớn");
            _logoCorner = Combo("Góc trái trên", "Góc phải trên");
            _mirror = Check("Lật gương (như soi gương)");
            _fade = Check("Hiệu ứng chuyển cảnh mờ dần");
            _banner = Text(_settings.BannerText);
            _waiting = Text(_settings.WaitingText);
            _camStatus = Note("");
            _logoName = Note("");

            _camShape.SelectedIndex = (int)_settings.CamShape;
            _camCorner.SelectedIndex = Array.IndexOf(CamCorners, _settings.CamCorner);
            _camSize.SelectedIndex = _settings.CamSize;
            _logoCorner.SelectedIndex = _settings.LogoCorner == LiveCorner.TopLeft ? 0 : 1;
            _mirror.IsChecked = _settings.CamMirror;
            _fade.IsChecked = _settings.Fade;
            _camDevice.SelectedIndex = 0;
            ShowLogoName();

            _camShape.SelectionChanged += (_, _) => Apply(_settings with { CamShape = (LiveCamShape)Math.Max(0, _camShape.SelectedIndex) });
            _camCorner.SelectionChanged += (_, _) => Apply(_settings with { CamCorner = CamCorners[Math.Max(0, _camCorner.SelectedIndex)] });
            _camSize.SelectionChanged += (_, _) => Apply(_settings with { CamSize = Math.Max(0, _camSize.SelectedIndex) });
            _logoCorner.SelectionChanged += (_, _) => Apply(_settings with { LogoCorner = _logoCorner.SelectedIndex == 0 ? LiveCorner.TopLeft : LiveCorner.TopRight });
            _camDevice.SelectionChanged += (_, _) => Apply(_settings with { CamDevice = _camDevice.SelectedIndex <= 0 ? "" : (string)_camDevice.SelectedItem });
            _mirror.Click += (_, _) => Apply(_settings with { CamMirror = _mirror.IsChecked == true });
            _fade.Click += (_, _) => Apply(_settings with { Fade = _fade.IsChecked == true });

            // Gõ chữ: đợi ngừng gõ 0,35 giây mới vẽ lại (khỏi dựng ảnh mỗi phím)
            _textTimer = new DispatcherTimer(DispatcherPriority.Background, ui) { Interval = TimeSpan.FromMilliseconds(350) };
            _textTimer.Tick += (_, _) =>
            {
                _textTimer.Stop();
                Apply(_settings with { BannerText = _banner.Text, WaitingText = _waiting.Text });
            };
            _banner.TextChanged += (_, _) => RestartTextTimer();
            _waiting.TextChanged += (_, _) => RestartTextTimer();
            _saveTimer = new DispatcherTimer(DispatcherPriority.Background, ui) { Interval = TimeSpan.FromMilliseconds(800) };
            _saveTimer.Tick += (_, _) =>
            {
                _saveTimer.Stop();
                Save();
            };
            _previewTimer = new DispatcherTimer(DispatcherPriority.Background, ui) { Interval = TimeSpan.FromMilliseconds(100) };
            _previewTimer.Tick += (_, _) => PreviewTick();

            View = BuildView();
            TextView = BuildTextView();
            _loading = false;
            UpdateTiles();
            UpdateCamera();
            LoadDevices();
            _previewTimer.Start();
        }

        /// <summary>Gắn buổi phát: nhận cảnh (đúng cỡ khung phát) + webcam ngay.</summary>
        public void Attach(LiveStreamSession session)
        {
            _session = session;
            session.Scene = LiveSceneRenderer.Build(_settings, session.Width, session.Height);
            session.Camera = _cam;
        }

        public void Detach() => _session = null;

        public void Dispose()
        {
            if (_disposed) return;
            _disposed = true;
            _previewTimer.Stop();
            _textTimer.Stop();
            _saveTimer.Stop();
            if (_banner.Text != _settings.BannerText || _waiting.Text != _settings.WaitingText) // còn chữ đang gõ dở chưa áp
                _settings = (_settings with { BannerText = _banner.Text, WaitingText = _waiting.Text }).Normalize();
            Save();
            if (_session != null) _session.Camera = null;
            _session = null;
            StopCamera();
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
            next = next.Normalize();
            if (next == _settings) return;
            if (next.Layout != _settings.Layout) _log($"[LiveScene] Bố cục: {_settings.Layout} → {next.Layout}");
            _settings = next;
            _previewScene = LiveSceneRenderer.Build(next, PreviewW, PreviewH);
            if (_session is LiveStreamSession s) s.Scene = LiveSceneRenderer.Build(next, s.Width, s.Height);
            UpdateTiles();
            UpdateCamera();
            ShowLogoName();
            _saveTimer.Stop();
            _saveTimer.Start();
        }

        private void Save()
        {
            try { LiveSceneSettings.Save(LiveSceneSettings.DefaultPath, _settings); }
            catch (Exception ex) when (ex is IOException or UnauthorizedAccessException)
            {
                _log($"[LiveScene] Không lưu được cài đặt cảnh: {ex.Message}");
            }
        }

        // ------------------------------------------------------------------ webcam: chỉ bật khi bố cục cần (đèn webcam tắt khi không dùng)
        private void UpdateCamera()
        {
            if (_disposed) return;
            bool want = LiveLayoutMath.UsesCam(_settings.Layout);
            if (!want)
            {
                StopCamera();
                _camStatus.Text = "";
                return;
            }
            string dev = _settings.CamDevice;
            if (_camStarting || (_cam != null && (dev.Length == 0 || _cam.Name == dev))) return;
            StopCamera();
            _camStarting = true;
            _camStatus.Text = "Đang mở webcam…";
            _camStatus.Foreground = TextSoft;
            OnUiWhenDone(Task.Run(() => LiveWebcam.Start(dev, _log)), t =>
            {
                _camStarting = false;
                LiveWebcam? cam = t.Status == TaskStatus.RanToCompletion ? t.Result : null;
                if (_disposed || !LiveLayoutMath.UsesCam(_settings.Layout))
                {
                    cam?.Dispose();
                    return;
                }
                _cam = cam;
                if (_session != null) _session.Camera = cam;
                _camStatus.Text = cam == null ? "Không mở được webcam (chưa cắm, hoặc Zoom / Meet đang dùng)." : "Webcam: " + cam.Name;
                _camStatus.Foreground = cam == null ? Warn : TextSoft;
                if (cam != null && dev != _settings.CamDevice) UpdateCamera(); // người dùng đổi máy quay trong lúc đang mở
            });
        }

        // Việc nặng chạy nền, kết quả quay về luồng giao diện (không phụ thuộc SynchronizationContext lúc tạo bảng)
        private void OnUiWhenDone<T>(Task<T> task, Action<Task<T>> then) =>
            task.ContinueWith(t => _ui.BeginInvoke(() => then(t)), TaskScheduler.Default);

        private void StopCamera()
        {
            if (_session != null) _session.Camera = null;
            var c = _cam;
            _cam = null;
            if (c != null) Task.Run(c.Dispose);
        }

        private void LoadDevices()
        {
            OnUiWhenDone(Task.Run(LiveWebcam.ListDevices), t =>
            {
                if (_disposed || t.Status != TaskStatus.RanToCompletion) return;
                _loading = true;
                foreach (var name in t.Result.Distinct()) _camDevice.Items.Add(name);
                int i = _settings.CamDevice.Length == 0 ? 0 : _camDevice.Items.IndexOf(_settings.CamDevice);
                _camDevice.SelectedIndex = Math.Max(0, i);
                if (t.Result.Count == 0) _camDevice.Items[0] = "(Không thấy webcam nào)";
                _loading = false;
            });
        }

        // ------------------------------------------------------------------ ảnh xem trước: ghép ở luồng nền, giao diện chỉ chép 384×216
        private void PreviewTick()
        {
            if (_disposed || Interlocked.CompareExchange(ref _previewBusy, 1, 0) != 0) return;
            var scene = _previewScene;
            var cam = LiveLayoutMath.UsesCam(scene.Settings.Layout) ? _cam : null;
            long now = _clock.ElapsedMilliseconds;
            Task.Run(() =>
            {
                try
                {
                    bool board = _live.TryCopyLatestFrame(ref _boardBuf, out int bw, out int bh, out uint bg);
                    if (!ReferenceEquals(cam, _camOfBuf)) (_camOfBuf, _camW, _camH, _camSeq) = (cam, 0, 0, 0);
                    if (cam != null && cam.TryCopyLatest(ref _camBuf, out int cw, out int ch, ref _camSeq)) (_camW, _camH) = (cw, ch);
                    _previewComp.Compose(scene, board ? _boardBuf : null, bw, bh, board ? bg : 0xFFFFFF,
                        cam != null && _camW > 0 ? _camBuf : null, _camW, _camH, _previewNv, now);
                    LiveBlend.Nv12ToBgra(_previewNv, PreviewW, PreviewH, _previewBgra);
                    _ui.BeginInvoke(DispatcherPriority.Background, () =>
                    {
                        if (!_disposed) _previewWb.WritePixels(new Int32Rect(0, 0, PreviewW, PreviewH), _previewBgra, PreviewW * 4, 0);
                        Volatile.Write(ref _previewBusy, 0);
                    });
                }
                catch (Exception ex)
                {
                    if (!_loggedPreview) _log($"[LiveScene] Lỗi ảnh xem trước: {ex.Message}");
                    _loggedPreview = true;
                    Volatile.Write(ref _previewBusy, 0);
                }
            });
        }

        // ------------------------------------------------------------------ giao diện
        private FrameworkElement BuildView()
        {
            var root = new StackPanel { Margin = new Thickness(4, 16, 20, 18) };
            root.Children.Add(new TextBlock { Text = "Cảnh phát", Foreground = TextMain, FontSize = 16, FontWeight = FontWeights.SemiBold });
            root.Children.Add(Note("Ghép bảng viết, webcam, logo, dòng chữ — đổi được ngay khi đang phát."));
            var img = new Image { Source = _previewWb, Width = PreviewW, Height = PreviewH, Stretch = Stretch.Fill };
            RenderOptions.SetBitmapScalingMode(img, BitmapScalingMode.HighQuality);
            root.Children.Add(new Border { Child = img, BorderBrush = TileEdge, BorderThickness = new Thickness(1), CornerRadius = new CornerRadius(4), Margin = new Thickness(0, 8, 0, 0), HorizontalAlignment = HorizontalAlignment.Left });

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
            drop.Click += (_, _) => Apply(_settings with { LogoPath = "" });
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
                bool on = Layouts[i].Layout == _settings.Layout;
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
            var s = _settings with { Layout = layout };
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
            b.Click += (_, _) => Apply(_settings with { Layout = layout });
            return b;
        }

        private void PickLogo()
        {
            var dlg = new Microsoft.Win32.OpenFileDialog { Title = "Chọn logo", Filter = "Ảnh (*.png;*.jpg;*.jpeg;*.bmp)|*.png;*.jpg;*.jpeg;*.bmp" };
            if (dlg.ShowDialog(Window.GetWindow(View)) != true) return;
            Apply(_settings with { LogoPath = dlg.FileName });
        }

        private void ShowLogoName()
        {
            string p = _settings.LogoPath;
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
