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
using System.Windows;
using System.Windows.Controls;
using System.Windows.Media;
using System.Windows.Media.Animation;
using System.Windows.Media.Imaging;

namespace MinNote.Views
{
    /// <summary>
    /// Màn đen trên TV: logo MinNote chạy vòng vòng, dội bốn cạnh màn hình (kiểu màn chờ) để học sinh biết
    /// thầy cô đang tạm che bảng, không phải TV hỏng. Hai hoạt ảnh WPF (ngang / dọc lệch nhịp) ⇒ không cần vòng lặp từng khung.
    /// </summary>
    public sealed class ProjectorIdleLogo
    {
        public const double SizeOfHeight = 0.22;   // logo cao 22% màn TV
        public const double CrossSeconds = 14;     // chạy hết bề ngang TV trong ~14 giây: chậm, dịu mắt
        private const double VerticalPace = 0.77;  // dọc chậm hơn ngang (tỉ lệ không tròn) ⇒ logo đi khắp màn, không lặp mãi một đường chéo
        private const string LogoUri = "pack://application:,,,/MinNote;component/Assets/app.ico";

        public readonly record struct Bounce(double RangeX, double RangeY, double SecondsX, double SecondsY);

        private readonly Canvas _canvas = new() { ClipToBounds = true, IsHitTestVisible = false, Visibility = Visibility.Collapsed };
        private readonly StackPanel _logo = new();
        private readonly Image _image = new() { Stretch = Stretch.Uniform };
        private readonly TextBlock _name = new()
        {
            Text = "MinNote", Foreground = Brushes.White, FontWeight = FontWeights.SemiBold, HorizontalAlignment = HorizontalAlignment.Center,
            FontFamily = new FontFamily("Segoe UI Variable Display, Segoe UI"), Opacity = 0.9
        };
        private readonly TranslateTransform _move = new();
        private bool _active;

        public ProjectorIdleLogo(Action<string> log)
        {
            Logo = LoadLogo(log);
            _image.Source = Logo;
            RenderOptions.SetBitmapScalingMode(_image, BitmapScalingMode.HighQuality);
            if (Logo != null) _logo.Children.Add(_image);
            _logo.Children.Add(_name);
            _logo.RenderTransform = _move;
            _canvas.Children.Add(_logo);
            _canvas.SizeChanged += (_, _) => Restart();
        }

        /// <summary>Lớp phủ đặt trên cùng cửa sổ chiếu (hình DWM tự ẩn khi Màn đen nên logo lộ ra).</summary>
        public FrameworkElement Surface => _canvas;

        public ImageSource? Logo { get; }

        public bool IsAnimating => _move.HasAnimatedProperties;

        /// <summary>Tầm chạy đang dùng (kiểm thử: logo phải chạm đủ bốn mép TV).</summary>
        public Bounce Current { get; private set; }

        public void SetActive(bool on)
        {
            if (on == _active) return;
            _active = on;
            _canvas.Visibility = on ? Visibility.Visible : Visibility.Collapsed;
            Restart();
        }

        /// <summary>Thuần logic: tầm chạy (logo luôn nằm trọn trong TV) và thời gian mỗi lượt ngang / dọc.</summary>
        public static Bounce Plan(double areaW, double areaH, double logoW, double logoH)
        {
            double rx = Clean(areaW - logoW), ry = Clean(areaH - logoH);
            double speed = Math.Max(1, Clean(areaW)) / CrossSeconds; // DIP mỗi giây
            return new Bounce(rx, ry, Math.Max(1, rx / speed), Math.Max(1, ry / (speed * VerticalPace)));
        }

        private static double Clean(double v) => double.IsFinite(v) && v > 0 ? v : 0;

        private void Restart()
        {
            _move.BeginAnimation(TranslateTransform.XProperty, null);
            _move.BeginAnimation(TranslateTransform.YProperty, null);
            double w = _canvas.ActualWidth, h = _canvas.ActualHeight;
            if (!_active || w <= 0 || h <= 0) return;
            // Kích thước khối logo đặt cố định theo chiều cao TV (không đo Measure: lúc vừa hiện lớp phủ còn cỡ ảnh gốc 256 px ⇒ dội sớm trước mép)
            double side = Math.Round(h * SizeOfHeight), font = Math.Max(12, Math.Round(h * 0.05)), gap = Math.Round(h * 0.012);
            double line = Math.Ceiling(font * 1.3);
            _image.Width = _image.Height = side;
            _name.FontSize = font;
            _name.LineHeight = line;
            _name.LineStackingStrategy = LineStackingStrategy.BlockLineHeight;
            _name.Margin = new Thickness(0, Logo != null ? gap : 0, 0, 0);
            _logo.Width = side;
            _logo.Height = (Logo != null ? side + gap : 0) + line;
            var plan = Plan(w, h, _logo.Width, _logo.Height);
            Current = plan;
            Animate(TranslateTransform.XProperty, plan.RangeX, plan.SecondsX, 0.5);
            Animate(TranslateTransform.YProperty, plan.RangeY, plan.SecondsY, 0.3);
        }

        /// <summary>Đi tới đi lui 0 ↔ range mãi mãi; phase = bắt đầu giữa đường (logo hiện gần giữa TV, đang chạy).</summary>
        private void Animate(DependencyProperty prop, double range, double seconds, double phase)
        {
            var anim = new DoubleAnimation(0, range, TimeSpan.FromSeconds(seconds))
            {
                AutoReverse = true,
                RepeatBehavior = RepeatBehavior.Forever,
                BeginTime = TimeSpan.FromSeconds(-seconds * phase)
            };
            anim.Freeze();
            _move.BeginAnimation(prop, anim);
        }

        private static ImageSource? LoadLogo(Action<string> log)
        {
            try
            {
                _ = System.IO.Packaging.PackUriHelper.UriSchemePack; // đăng ký pack:// khi chạy ngoài App (kiểm thử)
                var frames = new IconBitmapDecoder(new Uri(LogoUri), BitmapCreateOptions.None, BitmapCacheOption.OnLoad).Frames;
                var best = frames.OrderByDescending(f => f.PixelWidth).FirstOrDefault();
                best?.Freeze();
                return best;
            }
            catch (Exception ex) when (ex is System.IO.IOException or NotSupportedException or UriFormatException or InvalidOperationException)
            {
                log($"[Projector] Không nạp được logo màn đen: {ex.Message} (chỉ hiện chữ MinNote)");
                return null;
            }
        }
    }
}
// [DM-COPYRIGHT-CORE: DoMiinhMath] Copyright (c) 2026 Đỗ Miinh Math — MinNote Proprietary (TDM-Reservation: 1).
