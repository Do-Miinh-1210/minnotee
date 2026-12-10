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
using System.Text.Json;
using System.Text.Json.Serialization;

namespace MinNote.Services
{
    /// <summary>Bố cục cảnh phát (kiểu OBS rút gọn): Chỉ bảng / Bảng + webcam góc / Webcam lớn + bảng nhỏ / Cạnh nhau / Màn hình chờ.</summary>
    public enum LiveLayout { Board, BoardCam, CamBig, SideBySide, Waiting }

    public enum LiveCorner { TopLeft, TopRight, BottomLeft, BottomRight }

    public enum LiveCamShape { Circle, Rounded, Rect }

    /// <summary>Khung chữ nhật theo điểm ảnh của khung phát.</summary>
    public readonly record struct LiveRect(int X, int Y, int W, int H)
    {
        public int Right => X + W;
        public int Bottom => Y + H;
    }

    /// <summary>Lớp vẽ sẵn (logo, dòng chữ, chữ màn hình chờ): BGRA nhân sẵn alpha, toạ độ / cỡ chẵn.</summary>
    public sealed record LiveOverlayImage(int X, int Y, int W, int H, byte[] Pbgra);

    /// <summary>Cảnh đã dựng cho một cỡ khung phát: cài đặt + các lớp vẽ sẵn (bất biến, đổi cả cục khi người dùng sửa).</summary>
    public sealed record LiveScene(LiveSceneSettings Settings, int Width, int Height, IReadOnlyList<LiveOverlayImage> Overlays, LiveOverlayImage? CamPlaceholder)
    {
        public static LiveScene Plain(int w, int h) => new(LiveSceneSettings.Default, w, h, Array.Empty<LiveOverlayImage>(), null);
    }

    /// <summary>Cài đặt cảnh phát. Không chứa bí mật ⇒ lưu JSON thường cạnh cài đặt phát.</summary>
    public sealed record LiveSceneSettings(
        LiveLayout Layout = LiveLayout.Board,
        string CamDevice = "",
        LiveCamShape CamShape = LiveCamShape.Circle,
        LiveCorner CamCorner = LiveCorner.BottomRight,
        int CamSize = 1,
        bool CamMirror = true,
        string LogoPath = "",
        LiveCorner LogoCorner = LiveCorner.TopRight,
        int LogoOpacity = 90,
        string BannerText = "",
        string WaitingText = "Buổi học sắp bắt đầu…",
        uint BackgroundRgb = 0x0F172A,
        bool Fade = true)
    {
        public const int MaxText = 160;
        private const int MaxPath = 260;
        private static readonly JsonSerializerOptions Json = new() { WriteIndented = true, Converters = { new JsonStringEnumConverter() } };

        public static LiveSceneSettings Default { get; } = new();

        public static string DefaultPath =>
            Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "MinNote", "live-scene.json");

        /// <summary>Kẹp mọi giá trị về khoảng hợp lệ (tệp sửa tay / phiên bản cũ). Logo chỉ ở góc trên, chừa góc dưới cho dòng chữ.</summary>
        public LiveSceneSettings Normalize() => this with
        {
            Layout = Enum.IsDefined(Layout) ? Layout : LiveLayout.Board,
            CamDevice = Clip(CamDevice, MaxPath),
            CamShape = Enum.IsDefined(CamShape) ? CamShape : LiveCamShape.Circle,
            CamCorner = Enum.IsDefined(CamCorner) ? CamCorner : LiveCorner.BottomRight,
            CamSize = Math.Clamp(CamSize, 0, 2),
            LogoPath = Clip(LogoPath, MaxPath),
            LogoCorner = LogoCorner switch { LiveCorner.TopLeft or LiveCorner.BottomLeft => LiveCorner.TopLeft, _ => LiveCorner.TopRight },
            LogoOpacity = Math.Clamp(LogoOpacity, 10, 100),
            BannerText = Clip((BannerText ?? "").ReplaceLineEndings(" "), MaxText),
            WaitingText = Clip((WaitingText ?? "").ReplaceLineEndings(" "), MaxText),
            BackgroundRgb = BackgroundRgb & 0xFFFFFF
        };

        public static LiveSceneSettings Load(string path)
        {
            try
            {
                if (!File.Exists(path)) return Default;
                return JsonSerializer.Deserialize<LiveSceneSettings>(File.ReadAllText(path), Json)?.Normalize() ?? Default;
            }
            catch (Exception ex) when (ex is JsonException or IOException or UnauthorizedAccessException or NotSupportedException)
            {
                return Default;
            }
        }

        public static void Save(string path, LiveSceneSettings s)
        {
            Directory.CreateDirectory(Path.GetDirectoryName(path)!);
            File.WriteAllText(path, JsonSerializer.Serialize(s.Normalize(), Json));
        }

        private static string Clip(string? s, int max) => s == null ? "" : s.Length <= max ? s.Trim() : s[..max].Trim();
    }

    /// <summary>Thuần logic: đặt bảng / webcam / logo / dòng chữ vào khung phát. Mọi khung chẵn (NV12 lấy sắc độ theo ô 2×2).</summary>
    public static class LiveLayoutMath
    {
        private static readonly double[] CamFactor = { 0.24, 0.32, 0.42 };

        public static int Even(double v) => (int)Math.Round(v / 2, MidpointRounding.AwayFromZero) * 2;

        public static int Margin(int h) => Math.Max(2, Even(h * 0.03));

        public static bool UsesCam(LiveLayout l) => l is LiveLayout.BoardCam or LiveLayout.CamBig or LiveLayout.SideBySide;

        public static bool Overlaps(LiveRect a, LiveRect b) => a.X < b.Right && b.X < a.Right && a.Y < b.Bottom && b.Y < a.Bottom;

        public static (LiveRect? Board, LiveRect? Cam, LiveCamShape Shape) Arrange(LiveSceneSettings s, int w, int h)
        {
            int m = Margin(h);
            var full = new LiveRect(0, 0, w, h);
            switch (s.Layout)
            {
                case LiveLayout.BoardCam:
                {
                    var (cw, ch) = CamBox(s, h);
                    return (full, Corner(s.CamCorner, cw, ch, w, h, m), s.CamShape);
                }
                case LiveLayout.CamBig:
                {
                    int bw = Even(w * 0.34), bh = Even(bw * 9 / 16.0);
                    return (Corner(s.CamCorner, bw, bh, w, h, m), full, LiveCamShape.Rect);
                }
                case LiveLayout.SideBySide:
                {
                    int avail = w - 3 * m, bw = Even(avail * 0.66), cw = avail - bw;
                    int ch = Math.Min(h - 2 * m, Even(cw * 4 / 3.0));
                    var shape = s.CamShape == LiveCamShape.Rect ? LiveCamShape.Rect : LiveCamShape.Rounded;
                    return (new LiveRect(m, m, bw, h - 2 * m), new LiveRect(2 * m + bw, Even((h - ch) / 2.0), cw, ch), shape);
                }
                case LiveLayout.Waiting:
                    return (null, null, s.CamShape);
                default:
                    return (full, null, s.CamShape);
            }
        }

        /// <summary>Ô logo ở góc trên; trùng góc với webcam / bảng nhỏ thì sang góc đối diện.</summary>
        public static LiveRect LogoBox(LiveSceneSettings s, int w, int h)
        {
            var corner = s.LogoCorner is LiveCorner.TopLeft or LiveCorner.BottomLeft ? LiveCorner.TopLeft : LiveCorner.TopRight;
            if (s.Layout is LiveLayout.BoardCam or LiveLayout.CamBig && corner == s.CamCorner)
                corner = corner == LiveCorner.TopLeft ? LiveCorner.TopRight : LiveCorner.TopLeft;
            return Corner(corner, Even(w * 0.16), Even(h * 0.12), w, h, Margin(h));
        }

        /// <summary>Ô dòng chữ chạy dưới: sát đáy, né webcam / bảng nhỏ nếu chúng nằm ở góc dưới.</summary>
        public static LiveRect BannerSlot(LiveSceneSettings s, int w, int h)
        {
            int m = Margin(h), bh = Even(h * 0.085), x = m, maxW = w - 2 * m;
            var (board, cam, _) = Arrange(s, w, h);
            LiveRect? small = s.Layout == LiveLayout.BoardCam ? cam : s.Layout == LiveLayout.CamBig ? board : null;
            if (small is LiveRect sm && s.CamCorner is LiveCorner.BottomLeft or LiveCorner.BottomRight)
            {
                int reserve = sm.W + m;
                if (s.CamCorner == LiveCorner.BottomLeft) x += reserve;
                maxW -= reserve;
            }
            return new LiveRect(x, h - m - bh, Math.Max(2, maxW), bh);
        }

        private static (int W, int H) CamBox(LiveSceneSettings s, int h)
        {
            int side = Even(h * CamFactor[Math.Clamp(s.CamSize, 0, 2)]);
            if (s.CamShape != LiveCamShape.Rect) return (side, side);
            int ch = Even(side * 0.75);
            return (Even(ch * 16 / 9.0), ch);
        }

        private static LiveRect Corner(LiveCorner c, int bw, int bh, int w, int h, int m) => c switch
        {
            LiveCorner.TopLeft => new LiveRect(m, m, bw, bh),
            LiveCorner.TopRight => new LiveRect(w - m - bw, m, bw, bh),
            LiveCorner.BottomLeft => new LiveRect(m, h - m - bh, bw, bh),
            _ => new LiveRect(w - m - bw, h - m - bh, bw, bh)
        };
    }
}
// [DM-COPYRIGHT-CORE: DoMiinhMath] Copyright (c) 2026 Đỗ Miinh Math — MinNote Proprietary (TDM-Reservation: 1).
