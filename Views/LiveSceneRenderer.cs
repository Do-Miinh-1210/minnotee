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
using System.Globalization;
using System.IO;
using System.Windows;
using System.Windows.Media;
using System.Windows.Media.Imaging;
using MinNote.Services;

namespace MinNote.Views
{
    /// <summary>
    /// Vẽ sẵn các lớp chữ / logo / màn hình chờ / chỗ chờ webcam bằng WPF (chữ tiếng Việt đẹp, khử răng cưa) thành BGRA nhân sẵn alpha.
    /// Chỉ chạy khi người dùng đổi cài đặt (luồng STA), mỗi khung phát chỉ việc chồng ảnh có sẵn.
    /// </summary>
    public static class LiveSceneRenderer
    {
        private static readonly Typeface Text = new(new FontFamily("Segoe UI Variable Text, Segoe UI"), FontStyles.Normal, FontWeights.SemiBold, FontStretches.Normal);
        private static readonly Typeface Title = new(new FontFamily("Segoe UI Variable Display, Segoe UI"), FontStyles.Normal, FontWeights.Bold, FontStretches.Normal);
        private static readonly Typeface Icons = new(new FontFamily("Segoe Fluent Icons, Segoe MDL2 Assets"), FontStyles.Normal, FontWeights.Normal, FontStretches.Normal);
        private static readonly Brush BannerBg = Frozen(new SolidColorBrush(Color.FromArgb(0xE6, 0x0F, 0x17, 0x2A)));
        private static readonly Brush Accent = Frozen(new SolidColorBrush(Color.FromRgb(0xF5, 0x9E, 0x0B)));
        private static readonly Brush Soft = Frozen(new SolidColorBrush(Color.FromArgb(0xC0, 0xFF, 0xFF, 0xFF)));

        /// <summary>Dựng cảnh cho khung phát w×h (chẵn). Logo hỏng / không đọc được ⇒ bỏ qua logo, không làm hỏng buổi phát.</summary>
        public static LiveScene Build(LiveSceneSettings settings, int w, int h)
        {
            var s = settings.Normalize();
            var overlays = new List<LiveOverlayImage>();
            if (s.Layout == LiveLayout.Waiting && s.WaitingText.Length > 0) overlays.Add(Waiting(s.WaitingText, w, h));
            if (Logo(s, w, h) is LiveOverlayImage logo) overlays.Add(logo);
            if (s.BannerText.Length > 0) overlays.Add(Banner(s, w, h));
            LiveOverlayImage? placeholder = null;
            var (_, cam, _) = LiveLayoutMath.Arrange(s, w, h);
            if (cam is LiveRect cr && cr.W >= 16 && cr.H >= 16) placeholder = CamWait(cr);
            return new LiveScene(s, w, h, overlays, placeholder);
        }

        private static LiveOverlayImage? Logo(LiveSceneSettings s, int w, int h)
        {
            if (s.LogoPath.Length == 0) return null;
            BitmapSource img;
            try
            {
                using var fs = File.OpenRead(s.LogoPath);
                var bi = new BitmapImage();
                bi.BeginInit();
                bi.CacheOption = BitmapCacheOption.OnLoad;
                bi.StreamSource = fs;
                bi.EndInit();
                bi.Freeze();
                img = bi;
            }
            catch (Exception ex) when (ex is IOException or UnauthorizedAccessException or NotSupportedException or ArgumentException or InvalidOperationException)
            {
                return null;
            }
            if (img.PixelWidth < 1 || img.PixelHeight < 1) return null;
            var box = LiveLayoutMath.LogoBox(s, w, h);
            double k = Math.Min((double)box.W / img.PixelWidth, (double)box.H / img.PixelHeight);
            int lw = Math.Max(2, LiveLayoutMath.Even(img.PixelWidth * k)), lh = Math.Max(2, LiveLayoutMath.Even(img.PixelHeight * k));
            bool right = box.X + box.W / 2 > w / 2;
            int x = right ? box.Right - lw : box.X;
            return Render(x, box.Y, lw, lh, dc =>
            {
                dc.PushOpacity(s.LogoOpacity / 100.0);
                dc.DrawImage(img, new Rect(0, 0, lw, lh));
                dc.Pop();
            });
        }

        private static LiveOverlayImage Banner(LiveSceneSettings s, int w, int h)
        {
            var slot = LiveLayoutMath.BannerSlot(s, w, h);
            double pad = slot.H * 0.5, dot = slot.H * 0.22;
            var ft = Formatted(s.BannerText, Text, slot.H * 0.46, Brushes.White);
            ft.MaxTextWidth = Math.Max(8, slot.W - 2 * pad - dot * 2);
            ft.MaxLineCount = 1;
            ft.Trimming = TextTrimming.CharacterEllipsis;
            int bw = Math.Min(slot.W, LiveLayoutMath.Even(ft.WidthIncludingTrailingWhitespace + 2 * pad + dot * 2));
            return Render(slot.X, slot.Y, bw, slot.H, dc =>
            {
                dc.DrawRoundedRectangle(BannerBg, null, new Rect(0, 0, bw, slot.H), slot.H * 0.28, slot.H * 0.28);
                dc.DrawEllipse(Accent, null, new Point(pad * 0.55 + dot / 2, slot.H / 2.0), dot / 2, dot / 2);
                dc.DrawText(ft, new Point(pad * 0.55 + dot * 1.6, (slot.H - ft.Height) / 2));
            });
        }

        private static LiveOverlayImage Waiting(string text, int w, int h)
        {
            var ft = Formatted(text, Title, h * 0.075, Brushes.White);
            ft.MaxTextWidth = w * 0.8;
            ft.MaxLineCount = 3;
            ft.TextAlignment = TextAlignment.Center;
            ft.Trimming = TextTrimming.CharacterEllipsis;
            double gap = h * 0.04, bar = Math.Max(2, h * 0.006);
            int ow = LiveLayoutMath.Even(w * 0.84), oh = Math.Min(h - 4, LiveLayoutMath.Even(ft.Height + 2 * gap + bar));
            int ox = LiveLayoutMath.Even((w - ow) / 2.0), oy = LiveLayoutMath.Even((h - oh) / 2.0);
            return Render(ox, oy, ow, oh, dc =>
            {
                dc.DrawText(ft, new Point((ow - ft.MaxTextWidth) / 2, gap / 2));
                double bw = Math.Min(ow * 0.25, h * 0.12);
                dc.DrawRoundedRectangle(Accent, null, new Rect((ow - bw) / 2, gap / 2 + ft.Height + gap * 0.6, bw, bar), bar / 2, bar / 2);
            });
        }

        // Chỗ webcam khi chưa có hình (chưa cắm / app khác đang giữ): biểu tượng máy quay mờ ở giữa
        private static LiveOverlayImage CamWait(LiveRect r)
        {
            double size = Math.Min(r.W, r.H) * 0.28;
            var icon = Formatted("", Icons, size, Soft);
            var label = Formatted("Webcam", Text, Math.Max(8, size * 0.32), Soft);
            bool withLabel = r.H > size * 2.2;
            return Render(r.X, r.Y, r.W, r.H, dc =>
            {
                double total = icon.Height + (withLabel ? label.Height : 0);
                double top = (r.H - total) / 2;
                dc.DrawText(icon, new Point((r.W - icon.Width) / 2, top));
                if (withLabel) dc.DrawText(label, new Point((r.W - label.Width) / 2, top + icon.Height));
            });
        }

        private static FormattedText Formatted(string text, Typeface face, double size, Brush brush) =>
            new(text, CultureInfo.GetCultureInfo("vi-VN"), FlowDirection.LeftToRight, face, Math.Max(1, size), brush, 1.0);

        private static LiveOverlayImage Render(int x, int y, int w, int h, Action<DrawingContext> draw)
        {
            var dv = new DrawingVisual();
            RenderOptions.SetBitmapScalingMode(dv, BitmapScalingMode.HighQuality);
            TextOptions.SetTextFormattingMode(dv, TextFormattingMode.Ideal);
            using (var dc = dv.RenderOpen()) draw(dc);
            var rtb = new RenderTargetBitmap(w, h, 96, 96, PixelFormats.Pbgra32);
            rtb.Render(dv);
            var px = new byte[w * h * 4];
            rtb.CopyPixels(px, w * 4, 0);
            return new LiveOverlayImage(x, y, w, h, px);
        }

        private static Brush Frozen(Brush b)
        {
            b.Freeze();
            return b;
        }
    }
}
// [DM-COPYRIGHT-CORE: DoMiinhMath] Copyright (c) 2026 Đỗ Miinh Math — MinNote Proprietary (TDM-Reservation: 1).
