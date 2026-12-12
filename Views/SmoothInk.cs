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
using System.Windows.Media;

namespace MinNote.Views
{
    /// <summary>Một điểm bút thu được: toạ độ (DIP) và lực nhấn 0..1 (chuột / ngón tay = 0,5).</summary>
    public readonly record struct InkSample(double X, double Y, double P);

    /// <summary>Một điểm trên nét đã làm mượt: tâm và bán kính nét tại đó.</summary>
    public readonly record struct InkDisc(double X, double Y, double R);

    public enum InkShapeMode { Empty, Dot, Line, Outline }

    /// <summary>Lệnh vẽ giống Path2D của bảng viết: M/L (x=A, y=B), A (tâm A,B, bán kính C, góc D→E, ngược chiều kim), Z.</summary>
    public readonly record struct InkOp(char Kind, double A = 0, double B = 0, double C = 0, double D = 0, double E = 0, bool Ccw = false);

    /// <summary>Nét đã dựng: chấm tròn, đường đều (đầu/khớp tròn) hoặc viền tô kín khi độ dày đổi theo lực nhấn.</summary>
    public sealed record InkShape(InkShapeMode Mode, IReadOnlyList<InkDisc> Discs, IReadOnlyList<InkOp> Ops)
    {
        private Geometry? _geometry;
        internal Geometry Geometry => _geometry ??= SmoothInk.MakeGeometry(this);
    }

    /// <summary>
    /// Thuật toán bút bi của bảng viết MinNote (index-*.js: xZ → MZ → LS) chuyển nguyên sang C#, để nét vẽ lên
    /// màn hình mượt y như trong app: làm mượt theo tốc độ, lọc nhị thức, nội suy Catmull-Rom mỗi 1,2 px,
    /// độ dày theo lực nhấn. scripts/test_screen_ink.ps1 chạy chính mã JS của bảng viết để đối chiếu từng số.
    /// </summary>
    public static class SmoothInk
    {
        public const double MinStep = 0.5;          // bỏ điểm cách điểm trước dưới 0,5 (như bảng viết ở zoom 100%)
        public const double DefaultPressure = 0.5;  // chuột / ngón tay / bút không báo lực
        public const double PenMaxScale = 1.45;     // bán kính lúc nhấn mạnh nhất (lực 1) so với w/2
        private const int SmoothPasses = 1;         // mức "Độ mượt" mặc định của bảng viết
        private const double Spacing = 1.2;
        private const int MaxSegments = 24;
        private const double SharpJointCos = 0.7;   // khớp gấp hơn ~45° ⇒ thêm chấm tròn cho kín
        private const double ArcStep = 1.5;         // độ dài mỗi đoạn khi chia cung tròn
        private const int MaxArcSegments = 120;
        private const int StableLag = 5;            // đoạn Catmull-Rom cách điểm cuối từ 5 điểm trở lên thì đã chốt
        private static readonly double[] Binomial = { 1, 4, 6, 4, 1 };

        /// <summary>Bút bi: w/2 · (0,55 + 0,9 · lực).</summary>
        public static double PenRadius(double width, double pressure) => width / 2 * (0.55 + 0.9 * pressure);

        /// <summary>Bút thật dùng lực nhấn (0 ⇒ 0,5 như bảng viết); chuột / ngón tay luôn 0,5.</summary>
        public static double PressureOf(float factor, bool isPen) => isPen && factor > 0 ? factor : DefaultPressure;

        public static bool FarEnough(InkSample last, double x, double y) => Hypot(x - last.X, y - last.Y) >= MinStep;

        /// <summary>xZ: bám điểm theo tốc độ, lực làm mượt hai lần, lọc nhị thức [1,4,6,4,1]; điểm cuối giữ đúng chỗ nhấc bút.</summary>
        public static InkSample[] Smooth(IReadOnlyList<InkSample> raw)
        {
            int n = raw.Count;
            var s = new InkSample[n];
            if (n == 0) return s;
            s[0] = raw[0];
            double x = raw[0].X, y = raw[0].Y, a = raw[0].P, l = raw[0].P;
            for (int p = 1; p < n; p++)
            {
                var d = raw[p];
                double g = Math.Min(1, 0.25 + Hypot(d.X - x, d.Y - y) / 10);
                x += (d.X - x) * g;
                y += (d.Y - y) * g;
                a += (d.P - a) * 0.25;
                l += (a - l) * 0.25;
                s[p] = new InkSample(x, y, l);
            }
            for (int pass = 0; pass < SmoothPasses; pass++) s = BinomialPass(s);
            s[n - 1] = s[n - 1] with { X = raw[n - 1].X, Y = raw[n - 1].Y };
            return s;
        }

        /// <summary>MZ: các điểm nét dày đặc (cách nhau ≤ 1,2) kèm bán kính.</summary>
        public static List<InkDisc> Discs(IReadOnlyList<InkSample> raw, double width, bool highlighter) => Discs(raw, width, highlighter, out _);

        /// <summary>
        /// Như trên, kèm <paramref name="stable"/>: số điểm đầu nét đã chốt, không đổi nữa khi bút đi tiếp.
        /// Điểm làm mượt thứ k chốt khi k ≤ n-3 (lọc nhị thức lấy tới k+2, điểm cuối bị ghim); đoạn Catmull-Rom l
        /// dùng điểm l-1..l+2 nên chốt khi l ≤ n-5.
        /// </summary>
        public static List<InkDisc> Discs(IReadOnlyList<InkSample> raw, double width, bool highlighter, out int stable)
        {
            Func<double, double> radius = highlighter ? _ => width / 2 : p => PenRadius(width, p);
            int o = raw.Count;
            var r = new List<InkDisc>();
            stable = 0;
            if (o == 0) return r;
            if (o == 1)
            {
                r.Add(new InkDisc(raw[0].X, raw[0].Y, radius(raw[0].P)));
                return r;
            }
            var i = Smooth(raw);
            r.Add(new InkDisc(i[0].X, i[0].Y, radius(i[0].P)));
            int At(int k) => Math.Max(0, Math.Min(o - 1, k));
            for (int l = 0; l < o - 1; l++)
            {
                InkSample c = i[At(l - 1)], u = i[At(l)], p = i[At(l + 1)], d = i[At(l + 2)];
                int m = Math.Max(1, Math.Min(MaxSegments, (int)Math.Ceiling(Hypot(p.X - u.X, p.Y - u.Y) / Spacing)));
                for (int g = 1; g <= m; g++)
                {
                    double v = (double)g / m, v2 = v * v, v3 = v2 * v;
                    r.Add(new InkDisc(CatmullRom(c.X, u.X, p.X, d.X, v, v2, v3), CatmullRom(c.Y, u.Y, p.Y, d.Y, v, v2, v3), radius(u.P + (p.P - u.P) * v)));
                }
                if (l <= o - StableLag) stable = r.Count;
            }
            return r;
        }

        /// <summary>Dựng nét như bảng viết chọn nhánh: 1 điểm ⇒ chấm; dạ quang hoặc độ dày đổi ⇒ viền tô kín; còn lại ⇒ đường đều.</summary>
        public static InkShape Build(IReadOnlyList<InkSample> raw, double width, bool highlighter) =>
            Piece(Discs(raw, width, highlighter), highlighter);

        /// <summary>Dựng một dãy điểm nét (cả nét hoặc một khúc của nét đang vẽ) theo đúng quy tắc trên.</summary>
        public static InkShape Piece(IReadOnlyList<InkDisc> discs, bool highlighter)
        {
            if (discs.Count == 0) return new InkShape(InkShapeMode.Empty, discs, Array.Empty<InkOp>());
            if (discs.Count == 1) return new InkShape(InkShapeMode.Dot, discs, Array.Empty<InkOp>());
            bool varies = highlighter || discs.Any(d => Math.Abs(d.R - discs[0].R) > 0.01);
            return varies
                ? new InkShape(InkShapeMode.Outline, discs, Outline(discs))
                : new InkShape(InkShapeMode.Line, discs, Array.Empty<InkOp>());
        }

        /// <summary>LS: viền hai bên theo pháp tuyến, đầu nét là nửa vòng tròn, chấm tròn lấp các khớp gấp.</summary>
        public static List<InkOp> Outline(IReadOnlyList<InkDisc> t)
        {
            int n = t.Count;
            var ops = new List<InkOp>(2 * n + 8);
            var nx = new double[n];
            var ny = new double[n];
            double l = 0, c = 1;
            for (int d = 0; d < n; d++)
            {
                int m = Math.Max(0, d - 1), g = Math.Min(n - 1, d + 1);
                double v = t[g].X - t[m].X, y = t[g].Y - t[m].Y, k = Hypot(v, y);
                if (k > 1e-9) { l = -y / k; c = v / k; }
                nx[d] = l;
                ny[d] = c;
            }
            double u = Math.Atan2(ny[0], nx[0]), p = Math.Atan2(ny[n - 1], nx[n - 1]);
            ops.Add(new InkOp('M', t[0].X + nx[0] * t[0].R, t[0].Y + ny[0] * t[0].R));
            for (int d = 1; d < n; d++) ops.Add(new InkOp('L', t[d].X + nx[d] * t[d].R, t[d].Y + ny[d] * t[d].R));
            ops.Add(new InkOp('A', t[n - 1].X, t[n - 1].Y, t[n - 1].R, p, p - Math.PI, true));
            for (int d = n - 2; d >= 0; d--) ops.Add(new InkOp('L', t[d].X - nx[d] * t[d].R, t[d].Y - ny[d] * t[d].R));
            ops.Add(new InkOp('A', t[0].X, t[0].Y, t[0].R, u + Math.PI, u, true));
            ops.Add(new InkOp('Z'));
            for (int d = 1; d < n - 1; d++)
            {
                double m = t[d].X - t[d - 1].X, g = t[d].Y - t[d - 1].Y, v = t[d + 1].X - t[d].X, y = t[d + 1].Y - t[d].Y;
                double k = Hypot(m, g), w = Hypot(v, y);
                if (k < 1e-9 || w < 1e-9 || (m * v + g * y) / (k * w) > SharpJointCos) continue;
                ops.Add(new InkOp('M', t[d].X + t[d].R, t[d].Y));
                ops.Add(new InkOp('A', t[d].X, t[d].Y, t[d].R, 0, -2 * Math.PI, true));
            }
            return ops;
        }

        /// <summary>Vẽ nét (đầu và khớp tròn như bảng viết).</summary>
        public static void Render(DrawingContext dc, InkShape shape, Brush brush)
        {
            switch (shape.Mode)
            {
                case InkShapeMode.Dot:
                    var d = shape.Discs[0];
                    dc.DrawEllipse(brush, null, new Point(d.X, d.Y), d.R, d.R);
                    break;
                case InkShapeMode.Line:
                    var pen = new Pen(brush, shape.Discs[0].R * 2) { StartLineCap = PenLineCap.Round, EndLineCap = PenLineCap.Round, LineJoin = PenLineJoin.Round };
                    dc.DrawGeometry(null, pen, shape.Geometry);
                    break;
                case InkShapeMode.Outline:
                    dc.DrawGeometry(brush, null, shape.Geometry);
                    break;
            }
        }

        internal static Geometry MakeGeometry(InkShape shape)
        {
            var g = new StreamGeometry { FillRule = FillRule.Nonzero };   // như canvas.fill() mặc định
            using (var ctx = g.Open())
            {
                if (shape.Mode == InkShapeMode.Line)
                {
                    ctx.BeginFigure(ToPoint(shape.Discs[0]), false, false);
                    ctx.PolyLineTo(shape.Discs.Skip(1).Select(ToPoint).ToList(), true, true);
                }
                else if (shape.Mode == InkShapeMode.Outline)
                {
                    foreach (var figure in Figures(shape.Ops))
                    {
                        ctx.BeginFigure(figure[0], true, true);
                        ctx.PolyLineTo(figure.Skip(1).ToList(), true, true);
                    }
                }
            }
            g.Freeze();
            return g;
        }

        /// <summary>Đổi lệnh Path2D thành các hình kín (cung tròn chia thành đoạn ngắn).</summary>
        private static List<List<Point>> Figures(IReadOnlyList<InkOp> ops)
        {
            var figures = new List<List<Point>>();
            List<Point>? cur = null;
            foreach (var op in ops)
            {
                switch (op.Kind)
                {
                    case 'M':
                        cur = new List<Point> { new(op.A, op.B) };
                        figures.Add(cur);
                        break;
                    case 'L':
                        cur?.Add(new Point(op.A, op.B));
                        break;
                    case 'A':
                        if (cur == null) { cur = new List<Point>(); figures.Add(cur); }
                        AddArc(cur, op);
                        break;
                    case 'Z':
                        cur = null;
                        break;
                }
            }
            figures.RemoveAll(f => f.Count < 2);
            return figures;
        }

        private static void AddArc(List<Point> pts, InkOp op)
        {
            double cx = op.A, cy = op.B, r = op.C, a0 = op.D, a1 = op.E;
            double sweep = op.Ccw ? a0 - a1 : a1 - a0;
            if (sweep < 0) sweep = sweep % (2 * Math.PI) + 2 * Math.PI;
            sweep = Math.Min(sweep, 2 * Math.PI);
            int segs = Math.Max(6, Math.Min(MaxArcSegments, (int)Math.Ceiling(sweep * Math.Max(r, 1) / ArcStep)));
            double dir = op.Ccw ? -1 : 1;
            for (int k = 0; k <= segs; k++)
            {
                double a = a0 + dir * sweep * k / segs;
                pts.Add(new Point(cx + r * Math.Cos(a), cy + r * Math.Sin(a)));
            }
        }

        private static double CatmullRom(double x, double s, double j, double t, double v, double v2, double v3) =>
            0.5 * (2 * s + (j - x) * v + (2 * x - 5 * s + 4 * j - t) * v2 + (3 * s - x - 3 * j + t) * v3);

        private static InkSample[] BinomialPass(InkSample[] prev)
        {
            int n = prev.Length;
            var next = (InkSample[])prev.Clone();
            for (int m = 1; m < n - 1; m++)
            {
                double sx = 0, sy = 0, sp = 0, k = 0;
                for (int w = -2; w <= 2; w++)
                {
                    int idx = m + w;
                    if (idx < 0 || idx >= n) continue;
                    double c = Binomial[w + 2];
                    sx += prev[idx].X * c;
                    sy += prev[idx].Y * c;
                    sp += prev[idx].P * c;
                    k += c;
                }
                next[m] = new InkSample(sx / k, sy / k, sp / k);
            }
            return next;
        }

        private static double Hypot(double x, double y) => Math.Sqrt(x * x + y * y);

        private static Point ToPoint(InkDisc d) => new(d.X, d.Y);
    }
}
// [DM-COPYRIGHT-CORE: DoMiinhMath] Copyright (c) 2026 Đỗ Miinh Math — MinNote Proprietary (TDM-Reservation: 1).
