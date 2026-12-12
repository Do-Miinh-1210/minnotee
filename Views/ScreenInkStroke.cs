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

namespace MinNote.Views
{
    /// <summary>
    /// Nét bút / dạ quang / laser trong InkCanvas, tự vẽ bằng thuật toán bảng viết (SmoothInk).
    /// StylusPoints giữ điểm gốc kèm lực nhấn; tẩy cắt nét hay hoàn tác vẫn ra SmoothInkStroke (qua Clone).
    /// </summary>
    public sealed class SmoothInkStroke : Stroke
    {
        private InkShape? _shape;

        public SmoothInkStroke(StylusPointCollection points, DrawingAttributes attributes) : base(points, attributes)
        {
            StylusPointsChanged += (_, _) => _shape = null;
            StylusPointsReplaced += (_, _) => _shape = null;
            DrawingAttributesReplaced += (_, _) => _shape = null;
            // Đổi màu (laser mờ dần) không cần dựng lại hình nét
            DrawingAttributesChanged += (_, e) => { if (e.PropertyGuid != DrawingAttributeIds.Color) _shape = null; };
        }

        /// <summary>Cỡ bút logic (DrawingAttributes.Width là khung bao, rộng hơn để đủ chỗ lúc nhấn mạnh).</summary>
        public static double WidthOf(DrawingAttributes da) =>
            da.ContainsPropertyData(ScreenInkLogic.InkWidthTag) && da.GetPropertyData(ScreenInkLogic.InkWidthTag) is double w ? w : da.Width;

        public static List<InkSample> SamplesOf(StylusPointCollection points) =>
            points.Select(p => new InkSample(p.X, p.Y, p.PressureFactor)).ToList();

        protected override void DrawCore(DrawingContext drawingContext, DrawingAttributes drawingAttributes)
        {
            _shape ??= SmoothInk.Build(SamplesOf(StylusPoints), WidthOf(DrawingAttributes), DrawingAttributes.IsHighlighter);
            var brush = new SolidColorBrush(drawingAttributes.Color);
            brush.Freeze();
            SmoothInk.Render(drawingContext, _shape, brush);
        }

        public override Stroke Clone() => new SmoothInkStroke(StylusPoints.Clone(), DrawingAttributes.Clone());
    }

    /// <summary>
    /// Nét đang vẽ (chưa nhấc bút), cùng thuật toán với nét đã lưu nên nhấc bút không "nhảy" nét.
    /// Như bảng viết (paintWet): phần đầu nét đã chốt được đóng thành từng khúc, mỗi khúc vẽ đúng một lần;
    /// mỗi lần có điểm mới chỉ vẽ lại đoạn đuôi gần đầu bút ⇒ nét dài bao nhiêu cũng không trễ thêm.
    /// Vẽ ngay trong sự kiện chuột / bút (Flush), không chờ CompositionTarget.Rendering: sự kiện đó bắt WPF
    /// chạy theo nhịp hoạt hình và làm nét trễ thêm 2–3 khung hình (đo: ~50 ms so với ~5 ms).
    /// </summary>
    public sealed class SmoothInkPreview : FrameworkElement
    {
        public const int ChunkDiscs = 64;               // số điểm nét mỗi khúc đóng băng
        private const double HighlighterOpacity = 0.5;   // bằng MS.Internal.Ink.StrokeRenderer.HighlighterOpacity
        private readonly List<InkSample> _samples = new();
        private readonly double _width;
        private readonly bool _highlighter;
        private readonly Brush _brush;
        private readonly VisualCollection _children;
        private readonly DrawingVisual _tail = new();
        private int _frozen;    // điểm nét [0.._frozen] đã nằm trong các khúc (khúc sau bắt đầu lại từ điểm cuối khúc trước)
        private bool _dirty;

        public SmoothInkPreview(Color color, double width, bool highlighter)
        {
            _width = width;
            _highlighter = highlighter;
            var brush = new SolidColorBrush(color);
            brush.Freeze();
            _brush = brush;
            _children = new VisualCollection(this) { _tail };
            IsHitTestVisible = false;
            Opacity = highlighter ? HighlighterOpacity : 1;   // mờ cả nhóm một lần: chỗ hai khúc chồng nhau không đậm hơn
        }

        public IReadOnlyList<InkSample> Samples => _samples;

        /// <summary>Số điểm nét của đoạn đuôi vừa vẽ lại (để kiểm tra không dựng lại cả nét).</summary>
        public int TailDiscCount { get; private set; }

        public void Add(InkSample s)
        {
            if (_samples.Count > 0 && !SmoothInk.FarEnough(_samples[^1], s.X, s.Y)) return;
            _samples.Add(s);
            _dirty = true;
        }

        /// <summary>Vẽ những điểm mới: đóng các khúc vừa chốt, vẽ lại đoạn đuôi. Gọi sau mỗi sự kiện chuột / bút.</summary>
        public void Flush()
        {
            if (!_dirty) return;
            _dirty = false;
            var discs = SmoothInk.Discs(_samples, _width, _highlighter, out int stable);
            while (stable - 1 - _frozen >= ChunkDiscs)
            {
                var chunk = new DrawingVisual();
                using (var dc = chunk.RenderOpen()) Draw(dc, discs, _frozen, _frozen + ChunkDiscs);
                _children.Insert(_children.Count - 1, chunk);   // đoạn đuôi luôn nằm trên cùng
                _frozen += ChunkDiscs;
            }
            using (var dc = _tail.RenderOpen()) if (discs.Count > 0) Draw(dc, discs, _frozen, discs.Count - 1);
            TailDiscCount = Math.Max(0, discs.Count - _frozen);
        }

        private void Draw(DrawingContext dc, List<InkDisc> discs, int from, int to) =>
            SmoothInk.Render(dc, SmoothInk.Piece(discs.GetRange(from, to - from + 1), _highlighter), _brush);

        protected override int VisualChildrenCount => _children.Count;

        protected override Visual GetVisualChild(int index) => _children[index];
    }
}
// [DM-COPYRIGHT-CORE: DoMiinhMath] Copyright (c) 2026 Đỗ Miinh Math — MinNote Proprietary (TDM-Reservation: 1).
