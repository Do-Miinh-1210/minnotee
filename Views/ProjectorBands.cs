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
using System.Windows;
using System.Windows.Controls;
using System.Windows.Media;
using System.Windows.Media.Imaging;
using System.Windows.Shapes;

namespace MinNote.Views
{
    /// <summary>
    /// Phần trang thật (nền giấy + bài, chữ, hình, nét) ngay trên và ngay dưới vùng chiếu, do trang web vẽ bằng engine bảng.
    /// TV hẹp hơn vùng viết ⇒ hai dải trên/dưới hiện tiếp nội dung trang thay cho dải trống, trang trên TV liền mạch. ExtCss: chiều cao mỗi ảnh (px CSS); AreaCssWidth: bề ngang vùng chiếu ứng với bề ngang ảnh.
    /// </summary>
    public sealed record ProjectorBands(BitmapSource? Top, BitmapSource? Bottom, double ExtCss, double AreaCssWidth)
    {
        private const int MaxDataUrlChars = 8 * 1024 * 1024;
        private const string PngPrefix = "data:image/png;base64,";

        /// <summary>
        /// Thuần logic: hình (x,y,w,h) đặt trong khung cao boxH (cùng đơn vị) ⇒ khung hai dải và phần ảnh cần lấy
        /// (tỉ lệ 0..1). Dải trên lấy phần DƯỚI ảnh (sát mép trên vùng chiếu), dải dưới lấy phần TRÊN ảnh.
        /// Khoảng trống lớn hơn cả ảnh dải thì phần thừa để màu giấy trơn. Không cần dải ⇒ Rect.Empty.
        /// </summary>
        public static (Rect Top, Rect TopView, Rect Bottom, Rect BottomView) Layout(
            double x, double y, double w, double h, double boxH, double areaCssW, double extCss)
        {
            if (!(w > 0) || !(h > 0) || !(areaCssW > 0) || !(extCss > 0) || !double.IsFinite(boxH))
                return (Rect.Empty, Rect.Empty, Rect.Empty, Rect.Empty);
            double full = extCss * w / areaCssW; // cả ảnh dải tính theo đơn vị đích (cùng tỉ lệ với hình)
            double topH = Math.Clamp(y, 0, full);
            double botH = Math.Clamp(boxH - y - h, 0, full);
            bool hasTop = topH >= 0.5, hasBottom = botH >= 0.5;
            return (
                hasTop ? new Rect(x, y - topH, w, topH) : Rect.Empty,
                hasTop ? new Rect(0, 1 - topH / full, 1, topH / full) : Rect.Empty,
                hasBottom ? new Rect(x, y + h, w, botH) : Rect.Empty,
                hasBottom ? new Rect(0, 0, 1, botH / full) : Rect.Empty);
        }

        /// <summary>"data:image/png;base64,…" ⇒ ảnh WPF đã Freeze; rỗng / sai định dạng / quá lớn / hỏng ⇒ null.</summary>
        public static BitmapSource? Decode(string? dataUrl, Action<string> log)
        {
            if (string.IsNullOrEmpty(dataUrl) || dataUrl.Length > MaxDataUrlChars || !dataUrl.StartsWith(PngPrefix, StringComparison.Ordinal))
                return null;
            try
            {
                byte[] bytes = Convert.FromBase64String(dataUrl.Substring(PngPrefix.Length));
                using var ms = new MemoryStream(bytes);
                var img = new BitmapImage();
                img.BeginInit();
                img.CacheOption = BitmapCacheOption.OnLoad; // đọc hết ngay ⇒ đóng stream được
                img.StreamSource = ms;
                img.EndInit();
                img.Freeze();
                return img;
            }
            catch (Exception ex) when (ex is FormatException or NotSupportedException or IOException or ArgumentException or InvalidOperationException)
            {
                log($"[Projector] Ảnh dải trang liền mạch hỏng: {ex.Message}");
                return null;
            }
        }
    }

    /// <summary>Hai hình chữ nhật tô ảnh dải trên một Canvas phủ kín khung (cửa sổ TV hoặc khung xem trước).</summary>
    internal sealed class BandPainter
    {
        private readonly Rectangle _top = MakeRect();
        private readonly Rectangle _bottom = MakeRect();

        public BandPainter()
        {
            Surface.Children.Add(_top);
            Surface.Children.Add(_bottom);
        }

        public Canvas Surface { get; } = new() { IsHitTestVisible = false, ClipToBounds = true };

        /// <summary>dest: chỗ của hình trong Surface (DIP); boxH: chiều cao Surface (DIP). bands null / show=false ⇒ ẩn dải.</summary>
        public void Place(Rect dest, double boxH, ProjectorBands? bands, bool show, double opacity = 1.0)
        {
            if (!show || bands == null || dest.IsEmpty)
            {
                _top.Visibility = Visibility.Collapsed;
                _bottom.Visibility = Visibility.Collapsed;
                return;
            }
            var (top, topView, bottom, bottomView) = ProjectorBands.Layout(dest.X, dest.Y, dest.Width, dest.Height, boxH, bands.AreaCssWidth, bands.ExtCss);
            Set(_top, bands.Top, top, topView, opacity);
            Set(_bottom, bands.Bottom, bottom, bottomView, opacity);
        }

        private static void Set(Rectangle r, BitmapSource? img, Rect at, Rect view, double opacity)
        {
            if (img == null || at.IsEmpty)
            {
                r.Visibility = Visibility.Collapsed;
                return;
            }
            if (r.Fill is not ImageBrush brush || !ReferenceEquals(brush.ImageSource, img))
            {
                brush = new ImageBrush(img) { Stretch = Stretch.Fill, ViewboxUnits = BrushMappingMode.RelativeToBoundingBox };
                RenderOptions.SetBitmapScalingMode(brush, BitmapScalingMode.HighQuality);
                r.Fill = brush;
            }
            brush.Viewbox = view;
            Canvas.SetLeft(r, at.X);
            Canvas.SetTop(r, at.Y);
            r.Width = at.Width;
            r.Height = at.Height;
            r.Opacity = opacity;
            r.Visibility = Visibility.Visible;
        }

        private static Rectangle MakeRect()
        {
            var r = new Rectangle { Visibility = Visibility.Collapsed, SnapsToDevicePixels = true };
            RenderOptions.SetEdgeMode(r, EdgeMode.Aliased); // mép dải khít mép hình, không viền mờ
            return r;
        }
    }
}
// [DM-COPYRIGHT-CORE: DoMiinhMath] Copyright (c) 2026 Đỗ Miinh Math — MinNote Proprietary (TDM-Reservation: 1).
