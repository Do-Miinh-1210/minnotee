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
using System.Linq;
using System.Windows;
using System.Windows.Ink;
using System.Windows.Input;
using System.Windows.Media;
using MinNote.Services;

namespace MinNote.Views
{
    /// <summary>Tắt / Vẽ (lớp kính nhận bút, chuột, chạm) / Chuột (nét vẫn hiện, thao tác xuyên xuống ứng dụng bên dưới).</summary>
    public enum ScreenInkMode { Off, Draw, Mouse }

    public enum ScreenInkTool { Pen, Highlighter, Laser, Eraser, Line, Arrow, Rect }

    /// <summary>Logic thuần của "Vẽ lên màn hình" — tách khỏi cửa sổ để test được.</summary>
    public static class ScreenInkLogic
    {
        public const int WS_EX_TRANSPARENT = 0x20;
        public const int WS_EX_TOOLWINDOW = 0x80;
        public const int WS_EX_NOACTIVATE = 0x08000000;

        public const double LaserHoldMs = 700;  // nét laser giữ rõ sau khi nhấc bút
        public const double LaserFadeMs = 600;  // rồi mờ dần trong khoảng này

        private const double ArrowWingAngle = 28 * Math.PI / 180;
        private const double ArrowWingPerThickness = 4;
        private const double ArrowWingMin = 12;
        private const double ArrowWingMaxOfShaft = 0.45;
        private const double HighlighterWidthRatio = 2;   // dạ quang: đầu tròn rộng gấp đôi cỡ đã chọn

        /// <summary>Đánh dấu nét laser (tự mờ, không vào lịch sử hoàn tác).</summary>
        public static readonly Guid LaserTag = new("5b0f3f8e-6a8f-4c35-9a3e-6f1f2b7d91a4");

        /// <summary>Cỡ bút logic của nét mượt (DrawingAttributes.Width chỉ là khung bao).</summary>
        public static readonly Guid InkWidthTag = new("c4a7e2d1-3b6f-4f0e-9d58-2a1b7e6c90f3");

        public static ScreenInkMode OnToggleKey(ScreenInkMode m) => m == ScreenInkMode.Off ? ScreenInkMode.Draw : ScreenInkMode.Off;

        public static ScreenInkMode OnSwitchKey(ScreenInkMode m) => m == ScreenInkMode.Draw ? ScreenInkMode.Mouse : ScreenInkMode.Draw;

        public static ScreenInkMode OnEscape(ScreenInkMode m) => m == ScreenInkMode.Draw ? ScreenInkMode.Mouse : m;

        /// <summary>
        /// Kiểu mở rộng của lớp kính: luôn là tool window + không kích hoạt (PowerPoint giữ focus, bút bấm chuyển slide vẫn chạy);
        /// chế độ Chuột thêm WS_EX_TRANSPARENT để mọi cú bấm đi xuyên xuống cửa sổ bên dưới.
        /// </summary>
        public static int ExStyleFor(int current, ScreenInkMode mode)
        {
            int ex = current | WS_EX_TOOLWINDOW | WS_EX_NOACTIVATE;
            return mode == ScreenInkMode.Mouse ? ex | WS_EX_TRANSPARENT : ex & ~WS_EX_TRANSPARENT;
        }

        /// <summary>Độ đậm (0–255) của nét laser sau khi nhấc bút được <paramref name="msSinceEnd"/> ms.</summary>
        public static int LaserAlpha(double msSinceEnd)
        {
            if (msSinceEnd <= LaserHoldMs) return 255;
            double t = (msSinceEnd - LaserHoldMs) / LaserFadeMs;
            return t >= 1 ? 0 : (int)Math.Round(255 * (1 - t));
        }

        public static bool IsShape(ScreenInkTool t) => t is ScreenInkTool.Line or ScreenInkTool.Arrow or ScreenInkTool.Rect;

        /// <summary>Nét tay vẽ bằng thuật toán bảng viết (SmoothInk): bút, dạ quang, laser.</summary>
        public static bool IsFreehand(ScreenInkTool t) => t is ScreenInkTool.Pen or ScreenInkTool.Highlighter or ScreenInkTool.Laser;

        public static bool IsLaser(DrawingAttributes da) => da.ContainsPropertyData(LaserTag);

        /// <summary>Mũi tên một nét liền: đuôi → mũi → cánh 1 → mũi → cánh 2. Chạm không kéo ⇒ chỉ 2 điểm.</summary>
        public static Point[] ArrowPoints(Point from, Point to, double thickness)
        {
            Vector shaft = to - from;
            double len = shaft.Length;
            if (len < 1) return new[] { from, to };
            double wing = Math.Min(Math.Max(ArrowWingPerThickness * thickness, ArrowWingMin), ArrowWingMaxOfShaft * len);
            double back = Math.Atan2(-shaft.Y, -shaft.X);
            Point Wing(double a) => new(to.X + wing * Math.Cos(back + a), to.Y + wing * Math.Sin(back + a));
            return new[] { from, to, Wing(ArrowWingAngle), to, Wing(-ArrowWingAngle) };
        }

        public static Point[] RectPoints(Point a, Point b) =>
            new[] { a, new Point(b.X, a.Y), b, new Point(a.X, b.Y), a };

        public static Point[] ShapePoints(ScreenInkTool tool, Point a, Point b, double thickness) => tool switch
        {
            ScreenInkTool.Arrow => ArrowPoints(a, b, thickness),
            ScreenInkTool.Rect => RectPoints(a, b),
            _ => new[] { a, b },
        };

        public static DrawingAttributes AttributesFor(ScreenInkTool tool, Color color, double size)
        {
            var da = new DrawingAttributes { Color = color, Width = size, Height = size, FitToCurve = true, StylusTip = StylusTip.Ellipse };
            switch (tool)
            {
                case ScreenInkTool.Pen:
                case ScreenInkTool.Laser:
                    // khung bao đủ cho bán kính lớn nhất (lực 1) để tẩy / vẽ lại đúng vùng
                    SetSmooth(da, size, size * SmoothInk.PenMaxScale);
                    if (tool == ScreenInkTool.Laser) da.AddPropertyData(LaserTag, true);
                    break;
                case ScreenInkTool.Highlighter:
                    da.IsHighlighter = true;
                    SetSmooth(da, size * HighlighterWidthRatio, size * HighlighterWidthRatio);
                    break;
                case ScreenInkTool.Line:
                case ScreenInkTool.Arrow:
                case ScreenInkTool.Rect:
                    da.FitToCurve = false;
                    da.IgnorePressure = true;
                    break;
            }
            return da;
        }

        private static void SetSmooth(DrawingAttributes da, double width, double bounds)
        {
            da.Width = bounds;
            da.Height = bounds;
            da.FitToCurve = false;      // SmoothInk tự làm mượt
            da.IgnorePressure = true;   // lực nhấn đã nằm trong nét (SmoothInk), khung bao cố định
            da.AddPropertyData(InkWidthTag, width);
        }

        /// <summary>Thanh công cụ nằm giữa cạnh trên màn hình (px thật); màn hẹp hơn thanh ⇒ sát mép trái.</summary>
        public static (int X, int Y) ToolbarPosition(MonitorBounds mon, int toolbarWidth, int top) =>
            (mon.Left + Math.Max(0, (mon.Width - toolbarWidth) / 2), mon.Top + top);

        public static MonitorBounds? MonitorAt(IEnumerable<MonitorBounds> monitors, int x, int y) =>
            monitors.FirstOrDefault(m => x >= m.Left && x < m.Left + m.Width && y >= m.Top && y < m.Top + m.Height);

        public static string SnapshotFileName(DateTime t) => $"Ve-man-hinh-{t:yyyyMMdd-HHmmss}.png";
    }

    /// <summary>
    /// Lịch sử hoàn tác chung cho mọi màn hình: mỗi bước = các nét thêm / bớt trong một lần thay đổi (vẽ, tẩy, xoá hết).
    /// Nét laser tự mờ nên không bao giờ vào lịch sử.
    /// </summary>
    public sealed class ScreenInkHistory
    {
        public const int MaxSteps = 200;

        private sealed record Step(List<(StrokeCollection Target, Stroke[] Added, Stroke[] Removed)> Parts);

        private readonly List<Step> _steps = new();
        private List<(StrokeCollection, Stroke[], Stroke[])>? _group;
        private bool _applying;

        public int Count => _steps.Count;

        public void Track(StrokeCollection strokes) => strokes.StrokesChanged += (_, e) => OnChanged(strokes, e);

        /// <summary>Gộp mọi thay đổi trong <paramref name="action"/> thành một bước (vd. xoá hết trên mọi màn hình).</summary>
        public void Group(Action action)
        {
            _group = new();
            try { action(); }
            finally
            {
                var parts = _group;
                _group = null;
                if (parts.Count > 0) Push(new Step(parts));
            }
        }

        public bool Undo()
        {
            if (_steps.Count == 0) return false;
            var step = _steps[^1];
            _steps.RemoveAt(_steps.Count - 1);
            _applying = true;
            try
            {
                for (int i = step.Parts.Count - 1; i >= 0; i--)
                {
                    var (target, added, removed) = step.Parts[i];
                    foreach (var s in added) if (target.Contains(s)) target.Remove(s);
                    foreach (var s in removed) if (!target.Contains(s)) target.Add(s);
                }
            }
            finally { _applying = false; }
            return true;
        }

        public void Reset() => _steps.Clear();

        private void OnChanged(StrokeCollection target, StrokeCollectionChangedEventArgs e)
        {
            if (_applying) return;
            var added = e.Added.Where(s => !ScreenInkLogic.IsLaser(s.DrawingAttributes)).ToArray();
            var removed = e.Removed.Where(s => !ScreenInkLogic.IsLaser(s.DrawingAttributes)).ToArray();
            if (added.Length == 0 && removed.Length == 0) return;
            if (_group != null) { _group.Add((target, added, removed)); return; }
            Push(new Step(new() { (target, added, removed) }));
        }

        private void Push(Step step)
        {
            _steps.Add(step);
            if (_steps.Count > MaxSteps) _steps.RemoveAt(0);
        }
    }
}
// [DM-COPYRIGHT-CORE: DoMiinhMath] Copyright (c) 2026 Đỗ Miinh Math — MinNote Proprietary (TDM-Reservation: 1).
