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
using System.Runtime.InteropServices;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using System.Windows;
using System.Windows.Controls;
using System.Windows.Input;
using System.Windows.Interop;
using System.Windows.Media;
using System.Windows.Threading;
using MinNote.Services;

namespace MinNote.Views
{
    /// <summary>
    /// Cài đặt phát trực tiếp (%LOCALAPPDATA%\MinNote\live-stream.json). Khoá luồng mã hoá DPAPI theo tài khoản Windows
    /// (máy khác / người khác chép tệp cũng không giải được); bỏ "Ghi nhớ" ⇒ không lưu khoá.
    /// </summary>
    public sealed record LiveStreamSettings(string Server, string Key, bool RememberKey, bool Mic, int Quality)
    {
        public const string FacebookServer = "rtmps://live-api-s.facebook.com:443/rtmp/";
        private static readonly byte[] Entropy = Encoding.UTF8.GetBytes("MinNote.LiveStream.v1");

        public static readonly (string Label, int Width, int Height, int Kbps)[] Qualities =
        {
            ("720p · 30 hình/giây · 3 Mbps (khuyên dùng)", 1280, 720, 3000),
            ("1080p · 30 hình/giây · 5 Mbps (mạng tải lên khoẻ)", 1920, 1080, 5000)
        };

        public static LiveStreamSettings Default => new(FacebookServer, "", true, true, 0);

        public static string DefaultPath =>
            Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "MinNote", "live-stream.json");

        public override string ToString() => $"LiveStreamSettings {{ Server = {Server}, Key = {RtmpWire.MaskKey(Key)}, Mic = {Mic}, Quality = {Quality} }}";

        public static LiveStreamSettings Load(string path)
        {
            try
            {
                if (!File.Exists(path)) return Default;
                using var doc = JsonDocument.Parse(File.ReadAllText(path));
                JsonElement r = doc.RootElement;
                bool remember = Bool(r, "rememberKey", true);
                int q = r.TryGetProperty("quality", out JsonElement qv) && qv.TryGetInt32(out int qi) && qi >= 0 && qi < Qualities.Length ? qi : 0;
                return new LiveStreamSettings(Str(r, "server") ?? FacebookServer, remember ? Unprotect(Str(r, "key")) ?? "" : "", remember, Bool(r, "mic", true), q);
            }
            catch
            {
                return Default;
            }
        }

        public static void Save(string path, LiveStreamSettings s)
        {
            Directory.CreateDirectory(Path.GetDirectoryName(path)!);
            string json = JsonSerializer.Serialize(new
            {
                server = s.Server,
                key = s.RememberKey && s.Key.Length > 0 ? Protect(s.Key) : "",
                rememberKey = s.RememberKey,
                mic = s.Mic,
                quality = s.Quality
            });
            string tmp = path + ".tmp";
            File.WriteAllText(tmp, json);
            File.Move(tmp, path, overwrite: true);
        }

        public static string Protect(string plain) =>
            Convert.ToBase64String(ProtectedData.Protect(Encoding.UTF8.GetBytes(plain), Entropy, DataProtectionScope.CurrentUser));

        public static string? Unprotect(string? b64)
        {
            if (string.IsNullOrEmpty(b64)) return null;
            try { return Encoding.UTF8.GetString(ProtectedData.Unprotect(Convert.FromBase64String(b64), Entropy, DataProtectionScope.CurrentUser)); }
            catch { return null; }
        }

        private static string? Str(JsonElement r, string k) =>
            r.TryGetProperty(k, out JsonElement v) && v.ValueKind == JsonValueKind.String ? v.GetString() : null;

        private static bool Bool(JsonElement r, string k, bool def) =>
            r.TryGetProperty(k, out JsonElement v) && v.ValueKind is JsonValueKind.True or JsonValueKind.False ? v.GetBoolean() : def;
    }

    /// <summary>
    /// Hộp thoại "Phát trực tiếp" (Facebook / YouTube / máy chủ RTMP bất kỳ): hình phát là đúng cửa sổ "MinNote — Live".
    /// Đóng hộp thoại hoặc đóng cửa sổ Live ⇒ dừng phát.
    /// </summary>
    public sealed class LiveStreamDialog
    {
        private const string LiveProducerUrl = "https://www.facebook.com/live/producer";
        private const uint WDA_EXCLUDEFROMCAPTURE = 0x11;
        [DllImport("user32.dll", SetLastError = true)] private static extern bool SetWindowDisplayAffinity(IntPtr hWnd, uint affinity);
        private static readonly Brush PanelBg = Frozen(0x0F, 0x17, 0x2A);
        private static readonly Brush PanelEdge = Frozen(0x33, 0x41, 0x55);
        private static readonly Brush TextMain = Frozen(0xF1, 0xF5, 0xF9);
        private static readonly Brush TextSoft = Frozen(0x94, 0xA3, 0xB8);
        private static readonly Brush TextLive = Frozen(0xF8, 0x71, 0x71);
        private static readonly Brush TextWait = Frozen(0xFB, 0xBF, 0x24);
        private static readonly Brush BtnGo = Frozen(0x25, 0x63, 0xEB);
        private static readonly Brush BtnStop = Frozen(0xDC, 0x26, 0x26);
        private static readonly Brush BtnLink = Frozen(0x1E, 0x29, 0x3B);

        private static LiveStreamDialog? _open;

        private readonly LiveStageController _live;
        private readonly Action<string> _log;
        private readonly Window _win;
        private readonly TextBox _server;
        private readonly PasswordBox _key;
        private readonly CheckBox _remember;
        private readonly CheckBox _mic;
        private readonly ComboBox _quality;
        private readonly Button _go;
        private readonly TextBlock _status;
        private readonly TextBlock _stats;
        private readonly DispatcherTimer _timer;
        private readonly LiveScenePanel _scene;
        private LiveStreamSession? _session;
        private string? _stopReason;

        public static void ShowOrActivate(Window owner, LiveStageController live, Action<string> log)
        {
            if (_open != null)
            {
                _open._win.Activate();
                return;
            }
            _open = new LiveStreamDialog(owner, live, log);
            _open._win.Show();
        }

        private LiveStreamDialog(Window owner, LiveStageController live, Action<string> log)
        {
            _live = live;
            _log = log;
            LiveStreamSettings s = LiveStreamSettings.Load(LiveStreamSettings.DefaultPath);

            _server = new TextBox { Text = s.Server, Margin = new Thickness(0, 4, 0, 0) };
            _key = new PasswordBox { Password = s.Key, Margin = new Thickness(0, 4, 0, 0) };
            _remember = new CheckBox { Content = "Ghi nhớ khoá trên máy này (mã hoá theo tài khoản Windows)", IsChecked = s.RememberKey, Foreground = TextSoft, Margin = new Thickness(0, 6, 0, 0) };
            _quality = new ComboBox { Margin = new Thickness(0, 4, 0, 0) };
            foreach (var q in LiveStreamSettings.Qualities) _quality.Items.Add(q.Label);
            _quality.SelectedIndex = s.Quality;
            _mic = new CheckBox { Content = "Thu tiếng micro (tắt ⇒ phát im lặng)", IsChecked = s.Mic, Foreground = TextMain, Margin = new Thickness(0, 10, 0, 0) };
            _mic.Click += (_, _) =>
            {
                if (_session != null) _session.MicOn = _mic.IsChecked == true;
                SaveSettings();
            };
            _go = MakeButton("Bắt đầu phát", BtnGo);
            _go.Click += (_, _) => OnGo();
            var producer = MakeButton("Mở Facebook Live Producer", BtnLink);
            producer.Margin = new Thickness(0, 0, 0, 0);
            producer.Click += (_, _) => OpenProducer();
            _status = new TextBlock { Text = "Chưa phát.", Foreground = TextSoft, FontWeight = FontWeights.SemiBold, FontSize = 13.5, Margin = new Thickness(0, 12, 0, 0), TextWrapping = TextWrapping.Wrap };
            _stats = new TextBlock { Foreground = TextSoft, FontSize = 12, Margin = new Thickness(0, 2, 0, 0) };

            var buttons = new Grid { Margin = new Thickness(0, 14, 0, 0) };
            buttons.ColumnDefinitions.Add(new ColumnDefinition());
            buttons.ColumnDefinitions.Add(new ColumnDefinition { Width = new GridLength(10) });
            buttons.ColumnDefinitions.Add(new ColumnDefinition());
            Grid.SetColumn(producer, 2);
            buttons.Children.Add(_go);
            buttons.Children.Add(producer);

            var root = new StackPanel { Margin = new Thickness(20, 16, 20, 18) };
            root.Children.Add(new TextBlock { Text = "Phát trực tiếp lên Facebook / YouTube", Foreground = TextMain, FontSize = 16, FontWeight = FontWeights.SemiBold });
            root.Children.Add(Hint("Facebook: Live Producer → chọn \"Phần mềm phát trực tiếp\" (Streaming software) → chép URL máy chủ và Khoá luồng dán vào đây. " +
                                   "Hình phát lấy trang viết trong cửa sổ \"MinNote — Live\", ghép theo Cảnh phát bên phải. YouTube: Studio → Phát trực tiếp → URL & khoá luồng."));
            root.Children.Add(Label("URL máy chủ (Server URL)"));
            root.Children.Add(_server);
            root.Children.Add(Label("Khoá luồng (Stream key) — giữ bí mật, ai có khoá đều phát được lên trang của bạn"));
            root.Children.Add(_key);
            root.Children.Add(_remember);
            root.Children.Add(Label("Chất lượng"));
            root.Children.Add(_quality);
            root.Children.Add(_mic);
            root.Children.Add(buttons);
            root.Children.Add(_status);
            root.Children.Add(_stats);
            root.Children.Add(Hint("Sau khi \"Đang phát\", quay lại Facebook bấm \"Phát trực tiếp\" (Go live). Đóng hộp thoại này hoặc cửa sổ Live sẽ dừng phát."));
            root.Width = 460;

            // Cột phải: Cảnh phát (xem trước, bố cục, webcam, logo); chữ trên sóng nằm dưới cột trái — cao hơn màn hình nhỏ thì cuộn
            _scene = new LiveScenePanel(live, log, owner.Dispatcher);
            root.Children.Add(_scene.TextView);
            var layout = new Grid();
            layout.ColumnDefinitions.Add(new ColumnDefinition { Width = GridLength.Auto });
            layout.ColumnDefinitions.Add(new ColumnDefinition { Width = GridLength.Auto });
            var sceneScroll = new ScrollViewer
            {
                Content = _scene.View,
                VerticalScrollBarVisibility = ScrollBarVisibility.Auto,
                MaxHeight = Math.Max(420, SystemParameters.WorkArea.Height - 90)
            };
            Grid.SetColumn(sceneScroll, 1);
            layout.Children.Add(root);
            layout.Children.Add(sceneScroll);

            _win = new Window
            {
                Style = null, // bỏ style Window ngầm định của WPF-UI (ép kích thước tối thiểu)
                MinWidth = 0,
                MinHeight = 0,
                Title = "MinNote — Phát trực tiếp",
                Owner = owner,
                Icon = owner.Icon,
                SizeToContent = SizeToContent.WidthAndHeight,
                ResizeMode = ResizeMode.NoResize,
                ShowInTaskbar = false,
                WindowStartupLocation = WindowStartupLocation.CenterOwner,
                Background = PanelBg,
                BorderBrush = PanelEdge,
                Foreground = TextMain,
                FontFamily = new FontFamily("Segoe UI Variable Text, Segoe UI"),
                Content = layout
            };
            _win.Closed += (_, _) => OnClosed();
            _win.SourceInitialized += (_, _) =>
            {
                // Hộp thoại đè lên vùng viết suốt buổi phát: loại khỏi ảnh chụp ⇒ không lọt lên sóng, và Live vẫn chụp màn hình
                // nhanh (BitBlt) thay vì coi là "bị che" rồi phải PrintWindow cả cửa sổ app mỗi khung
                if (!SetWindowDisplayAffinity(new WindowInteropHelper(_win).Handle, WDA_EXCLUDEFROMCAPTURE))
                    _log($"[LiveStream] SetWindowDisplayAffinity lỗi {Marshal.GetLastWin32Error()} (Windows cũ: Live lấy hình bằng PrintWindow khi hộp thoại đè vùng viết)");
            };
            _timer = new DispatcherTimer(DispatcherPriority.Background, _win.Dispatcher) { Interval = TimeSpan.FromMilliseconds(500) };
            _timer.Tick += (_, _) => Refresh();
            _live.StateChanged += OnLiveState;
        }

        private void OnGo()
        {
            if (_session != null)
            {
                _session.Stop();
                _go.IsEnabled = false;
                SetStatus("Đang dừng phát…", TextWait);
                return;
            }
            RtmpEndpoint? ep = RtmpWire.ParseServerUrl(_server.Text);
            if (ep == null)
            {
                SetStatus("URL máy chủ không hợp lệ — phải có dạng rtmps://máy-chủ/ứng-dụng (vd. " + LiveStreamSettings.FacebookServer + ").", TextLive);
                return;
            }
            if (!ep.Tls && ep.Host.EndsWith("facebook.com", StringComparison.OrdinalIgnoreCase))
            {
                SetStatus("Facebook chỉ nhận rtmps:// (có chữ s) — dùng " + LiveStreamSettings.FacebookServer, TextLive);
                return;
            }
            string? key = RtmpWire.NormalizeKey(_key.Password);
            if (key == null)
            {
                SetStatus("Chưa nhập khoá luồng (Stream key), hoặc khoá có khoảng trắng ở giữa.", TextLive);
                return;
            }
            SaveSettings();
            var q = LiveStreamSettings.Qualities[Math.Clamp(_quality.SelectedIndex, 0, LiveStreamSettings.Qualities.Length - 1)];
            try
            {
                _session = new LiveStreamSession(new LiveStreamOptions(_server.Text.Trim(), key, q.Width, q.Height, q.Kbps, _mic.IsChecked == true), _log);
            }
            catch (Exception ex)
            {
                SetStatus(ex.Message, TextLive);
                return;
            }
            if (!_live.IsOpen) _live.SetOpen(true);
            _stopReason = null;
            _scene.Attach(_session);
            _live.Streamer = _session;
            _session.Start();
            SetEditable(false);
            _go.Content = "Dừng phát";
            _go.Background = BtnStop;
            _timer.Start();
            Refresh();
        }

        private void Refresh()
        {
            if (_session == null) return;
            var (state, msg, liveFor, kbps) = _session.Snapshot();
            switch (state)
            {
                case LiveStreamState.Live:
                    SetStatus($"● ĐANG PHÁT   {(int)liveFor.TotalHours:00}:{liveFor.Minutes:00}:{liveFor.Seconds:00}", TextLive);
                    _stats.Text = $"Tốc độ gửi {kbps / 1000.0:0.0} Mbps · {_quality.SelectedItem}";
                    break;
                case LiveStreamState.Connecting:
                case LiveStreamState.Reconnecting:
                    SetStatus(msg, TextWait);
                    _stats.Text = "";
                    break;
                default:
                    Finish(state == LiveStreamState.Failed ? TextLive : TextSoft, _stopReason ?? msg);
                    break;
            }
        }

        private void Finish(Brush color, string message)
        {
            _timer.Stop();
            _scene.Detach();
            if (_session != null)
            {
                if (_live.Streamer == _session) _live.Streamer = null;
                _session.Dispose();
                _session = null;
            }
            SetEditable(true);
            _go.IsEnabled = true;
            _go.Content = "Bắt đầu phát";
            _go.Background = BtnGo;
            _stats.Text = "";
            SetStatus(message, color);
        }

        private void OnLiveState(bool open)
        {
            if (open || _session == null) return;
            _stopReason = "Đã dừng phát vì cửa sổ \"MinNote — Live\" đã đóng.";
            _session.Stop();
        }

        private void OnClosed()
        {
            _timer.Stop();
            _live.StateChanged -= OnLiveState;
            _scene.Dispose();
            if (_session != null)
            {
                if (_live.Streamer == _session) _live.Streamer = null;
                _session.Dispose(); // dừng không chặn, luồng phát tự báo kết thúc với máy chủ
                _session = null;
                _log("[LiveStream] Đóng hộp thoại ⇒ dừng phát");
            }
            SaveSettings();
            _open = null;
        }

        private void SaveSettings()
        {
            try
            {
                var s = new LiveStreamSettings(_server.Text.Trim(), _key.Password.Trim(), _remember.IsChecked == true, _mic.IsChecked == true,
                    Math.Max(0, _quality.SelectedIndex));
                LiveStreamSettings.Save(LiveStreamSettings.DefaultPath, s);
            }
            catch (Exception ex)
            {
                _log($"[LiveStream] Không lưu được cài đặt phát: {ex.Message}");
            }
        }

        private void OpenProducer()
        {
            try { Process.Start(new ProcessStartInfo(LiveProducerUrl) { UseShellExecute = true }); }
            catch (Exception ex) { SetStatus($"Không mở được trình duyệt: {ex.Message}", TextLive); }
        }

        private void SetEditable(bool on)
        {
            _server.IsEnabled = on;
            _key.IsEnabled = on;
            _remember.IsEnabled = on;
            _quality.IsEnabled = on;
        }

        private void SetStatus(string text, Brush color)
        {
            _status.Text = text;
            _status.Foreground = color;
        }

        private static TextBlock Label(string text) =>
            new() { Text = text, Foreground = TextSoft, FontSize = 12, Margin = new Thickness(0, 12, 0, 0), TextWrapping = TextWrapping.Wrap };

        private static TextBlock Hint(string text) =>
            new() { Text = text, Foreground = TextSoft, FontSize = 12, Margin = new Thickness(0, 8, 0, 0), TextWrapping = TextWrapping.Wrap };

        private static Button MakeButton(string text, Brush bg)
        {
            var bd = new FrameworkElementFactory(typeof(Border));
            bd.SetValue(Border.CornerRadiusProperty, new CornerRadius(7));
            bd.SetValue(Border.BackgroundProperty, new TemplateBindingExtension(Control.BackgroundProperty));
            var cp = new FrameworkElementFactory(typeof(ContentPresenter));
            cp.SetValue(FrameworkElement.HorizontalAlignmentProperty, HorizontalAlignment.Center);
            cp.SetValue(FrameworkElement.VerticalAlignmentProperty, VerticalAlignment.Center);
            bd.AppendChild(cp);
            return new Button
            {
                Content = text,
                Template = new ControlTemplate(typeof(Button)) { VisualTree = bd },
                Background = bg,
                Foreground = TextMain,
                FontWeight = FontWeights.SemiBold,
                FontSize = 13,
                Height = 36,
                Cursor = Cursors.Hand,
                HorizontalAlignment = HorizontalAlignment.Stretch
            };
        }

        private static Brush Frozen(byte r, byte g, byte b)
        {
            var brush = new SolidColorBrush(Color.FromRgb(r, g, b));
            brush.Freeze();
            return brush;
        }
    }
}
// [DM-COPYRIGHT-CORE: DoMiinhMath] Copyright (c) 2026 Đỗ Miinh Math — MinNote Proprietary (TDM-Reservation: 1).
