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
using System.Runtime.CompilerServices;
using System.Threading.Tasks;

namespace MinNote.Services
{
    /// <summary>
    /// Vẽ thẳng lên khung NV12 của buổi phát: tô nền, chồng lớp BGRA nhân sẵn alpha (logo / chữ), trộn hai khung (chuyển cảnh),
    /// đổi ngược NV12 → BGRA cho ảnh xem trước. Ô 2×2 đục hoàn toàn dùng đúng công thức đổi màu chuẩn ⇒ khớp từng giá trị.
    /// </summary>
    public static class LiveBlend
    {
        internal static readonly ParallelOptions Par = new() { MaxDegreeOfParallelism = Math.Clamp(Environment.ProcessorCount / 2, 1, 4) };

        public static void FillNv12(byte[] nv, int w, int h, uint rgb, LiveRect? area = null)
        {
            var r = area ?? new LiveRect(0, 0, w, h);
            CheckRect(r, w, h, nv);
            int cr = (int)((rgb >> 16) & 0xFF), cg = (int)((rgb >> 8) & 0xFF), cb = (int)(rgb & 0xFF);
            byte y = LiveFrameScaler.Luma(cr, cg, cb), u = LiveFrameScaler.Cb(4 * cr, 4 * cg, 4 * cb), v = LiveFrameScaler.Cr(4 * cr, 4 * cg, 4 * cb);
            for (int row = r.Y; row < r.Bottom; row++) nv.AsSpan(row * w + r.X, r.W).Fill(y);
            for (int row = r.Y / 2; row < r.Bottom / 2; row++)
            {
                int o = w * h + row * w + r.X;
                for (int x = 0; x < r.W; x += 2)
                {
                    nv[o + x] = u;
                    nv[o + x + 1] = v;
                }
            }
        }

        /// <summary>Chồng một lớp vẽ sẵn (BGRA nhân sẵn alpha) lên khung NV12.</summary>
        public static void BlendImage(LiveOverlayImage o, byte[] nv, int w, int h)
        {
            var r = new LiveRect(o.X, o.Y, o.W, o.H);
            CheckRect(r, w, h, nv);
            if (o.Pbgra.Length < o.W * o.H * 4) throw new ArgumentException("Lớp vẽ sẵn thiếu byte");
            byte[] p = o.Pbgra;
            Parallel.For(0, o.H / 2, Par, br =>
            {
                int sy = 2 * br, rowA = (o.Y + sy) * w + o.X, rowB = rowA + w, uv = w * h + (o.Y / 2 + br) * w + o.X;
                int sa = sy * o.W * 4, sb = sa + o.W * 4;
                for (int x = 0; x < o.W; x += 2)
                {
                    int i0 = sa + x * 4, i1 = i0 + 4, i2 = sb + x * 4, i3 = i2 + 4;
                    int a4 = p[i0 + 3] + p[i1 + 3] + p[i2 + 3] + p[i3 + 3];
                    if (a4 == 0) continue;
                    BlendY(nv, rowA + x, p[i0 + 2], p[i0 + 1], p[i0], p[i0 + 3]);
                    BlendY(nv, rowA + x + 1, p[i1 + 2], p[i1 + 1], p[i1], p[i1 + 3]);
                    BlendY(nv, rowB + x, p[i2 + 2], p[i2 + 1], p[i2], p[i2 + 3]);
                    BlendY(nv, rowB + x + 1, p[i3 + 2], p[i3 + 1], p[i3], p[i3 + 3]);
                    BlendUv(nv, uv + x, p[i0 + 2] + p[i1 + 2] + p[i2 + 2] + p[i3 + 2], p[i0 + 1] + p[i1 + 1] + p[i2 + 1] + p[i3 + 1], p[i0] + p[i1] + p[i2] + p[i3], a4);
                }
            });
        }

        /// <summary>Chuyển cảnh: to = from·(256−t)/256 + to·t/256 trên len byte đầu (cả Y lẫn UV).</summary>
        public static void Mix(byte[] from, byte[] to, int t256, int len)
        {
            int t = Math.Clamp(t256, 0, 256), it = 256 - t;
            const int Chunk = 1 << 18;
            Parallel.For(0, (len + Chunk - 1) / Chunk, Par, c =>
            {
                int end = Math.Min(len, (c + 1) * Chunk);
                for (int i = c * Chunk; i < end; i++) to[i] = (byte)((from[i] * it + to[i] * t + 128) >> 8);
            });
        }

        /// <summary>NV12 BT.709 dải hẹp → BGRA (alpha 255), cho ảnh xem trước nhỏ trong hộp thoại.</summary>
        public static void Nv12ToBgra(byte[] nv, int w, int h, byte[] bgra)
        {
            if (w % 2 != 0 || h % 2 != 0 || nv.Length < w * h * 3 / 2 || bgra.Length < w * h * 4) throw new ArgumentException("Kích thước ảnh xem trước không hợp lệ");
            // Mỗi lượt 2 hàng dùng chung 1 hàng màu; chia theo nhân (cửa sổ Live đổi 1280×720 mỗi khung)
            Parallel.For(0, h / 2, Par, yy =>
            {
                int uvRow = w * h + yy * w;
                for (int y = yy * 2; y < yy * 2 + 2; y++)
                {
                    for (int x = 0; x < w; x++)
                    {
                        int c = nv[y * w + x] - 16, d = nv[uvRow + (x & ~1)] - 128, e = nv[uvRow + (x & ~1) + 1] - 128, o = (y * w + x) * 4;
                        bgra[o] = Clamp8((298 * c + 541 * d + 128) >> 8);
                        bgra[o + 1] = Clamp8((298 * c - 55 * d - 136 * e + 128) >> 8);
                        bgra[o + 2] = Clamp8((298 * c + 459 * e + 128) >> 8);
                        bgra[o + 3] = 255;
                    }
                }
            });
        }

        // Gộp 2×2 (trung bình) — nguồn sw rộng, đích dw×dh = nửa nguồn
        internal static void Halve(byte[] s, int sw, byte[] d, int dw, int dh)
        {
            Parallel.For(0, dh, Par, y =>
            {
                int r0 = 2 * y * sw * 4, r1 = r0 + sw * 4, o = y * dw * 4;
                for (int x = 0; x < dw; x++, o += 4)
                {
                    int a = r0 + x * 8, c = r1 + x * 8;
                    d[o] = (byte)((s[a] + s[a + 4] + s[c] + s[c + 4] + 2) >> 2);
                    d[o + 1] = (byte)((s[a + 1] + s[a + 5] + s[c + 1] + s[c + 5] + 2) >> 2);
                    d[o + 2] = (byte)((s[a + 2] + s[a + 6] + s[c + 2] + s[c + 6] + 2) >> 2);
                    d[o + 3] = 255;
                }
            });
        }

        internal static void CheckRect(LiveRect r, int w, int h, byte[] nv)
        {
            if (w < 2 || h < 2 || w % 2 != 0 || h % 2 != 0 || nv.Length < w * h * 3 / 2) throw new ArgumentException("Khung NV12 không hợp lệ");
            if (r.X < 0 || r.Y < 0 || r.W < 0 || r.H < 0 || r.Right > w || r.Bottom > h || ((r.X | r.Y | r.W | r.H) & 1) != 0)
                throw new ArgumentException("Vùng vẽ phải chẵn và nằm trong khung phát");
        }

        // Một điểm Y: màu nhân sẵn alpha (0–255) chồng lên Y cũ. Đục ⇒ đúng công thức chuẩn.
        [MethodImpl(MethodImplOptions.AggressiveInlining)]
        internal static void BlendY(byte[] nv, int i, int rp, int gp, int bp, int a)
        {
            if (a == 0) return;
            nv[i] = a == 255
                ? LiveFrameScaler.Luma(rp, gp, bp)
                : (byte)((16 * a * 256 + (47 * rp + 157 * gp + 16 * bp) * 255 + nv[i] * (255 - a) * 256 + 32640) / 65280);
        }

        // Một cặp UV: tổng 4 điểm nhân sẵn alpha + tổng alpha (0–1020)
        [MethodImpl(MethodImplOptions.AggressiveInlining)]
        internal static void BlendUv(byte[] nv, int i, int sr, int sg, int sb, int a4)
        {
            if (a4 == 0) return;
            if (a4 == 1020)
            {
                nv[i] = LiveFrameScaler.Cb(sr, sg, sb);
                nv[i + 1] = LiveFrameScaler.Cr(sr, sg, sb);
                return;
            }
            int inv = (1020 - a4) * 1024;
            nv[i] = (byte)((128 * a4 * 1024 + (-26 * sr - 87 * sg + 113 * sb) * 1020 + nv[i] * inv + 522240) / 1044480);
            nv[i + 1] = (byte)((128 * a4 * 1024 + (112 * sr - 102 * sg - 10 * sb) * 1020 + nv[i + 1] * inv + 522240) / 1044480);
        }

        private static byte Clamp8(int v) => (byte)(v < 0 ? 0 : v > 255 ? 255 : v);
    }

    /// <summary>
    /// Webcam lên khung phát: cắt phủ (cover) giữ tỉ lệ, gộp 2×2 khi nguồn lớn, nội suy song tuyến, mặt nạ tròn / bo góc khử răng cưa,
    /// viền trắng, lật gương. Mặt nạ tính một lần cho mỗi cỡ. Không an toàn đa luồng: mỗi bộ ghép cảnh một bộ.
    /// </summary>
    public sealed class LiveCamBlender
    {
        private byte[] _halfA = Array.Empty<byte>(), _halfB = Array.Empty<byte>();
        private (int W, int H, LiveCamShape Shape, int Border) _maskKey = (-1, -1, LiveCamShape.Rect, -1);
        private byte[] _cover = Array.Empty<byte>(), _inner = Array.Empty<byte>();

        public void Blend(byte[] src, int sw, int sh, bool mirror, LiveRect d, LiveCamShape shape, int border, byte[] nv, int w, int h)
        {
            LiveBlend.CheckRect(d, w, h, nv);
            if (sw < 1 || sh < 1 || (long)sw * sh * 4 > src.Length) throw new ArgumentException("Khung webcam không hợp lệ");
            if (d.W == 0 || d.H == 0) return;

            double scale = Math.Max((double)d.W / sw, (double)d.H / sh);
            double cropW = d.W / scale, cropH = d.H / scale, cx0 = (sw - cropW) / 2, cy0 = (sh - cropH) / 2;
            byte[] cur = src;
            int cw = sw, ch = sh;
            while (cropW >= 2 * d.W && cropH >= 2 * d.H && cw >= 4 && ch >= 4)
            {
                bool intoB = ReferenceEquals(cur, _halfA);
                int hw = cw / 2, hh = ch / 2;
                byte[] next = intoB ? _halfB : _halfA;
                if (next.Length < hw * hh * 4)
                {
                    next = new byte[hw * hh * 4];
                    if (intoB) _halfB = next;
                    else _halfA = next;
                }
                LiveBlend.Halve(cur, cw, next, hw, hh);
                (cur, cw, ch) = (next, hw, hh);
                (cropW, cropH, cx0, cy0) = (cropW / 2, cropH / 2, cx0 / 2, cy0 / 2);
            }

            var (x0, x1, xw) = Axis(d.W, cx0, cropW / d.W, cw, mirror);
            var (y0, y1, yw) = Axis(d.H, cy0, cropH / d.H, ch, false);
            bool masked = shape != LiveCamShape.Rect || border > 0;
            if (masked) EnsureMask(d.W, d.H, shape, border);
            byte[] s = cur, cover = _cover, inner = _inner;
            int stride = cw * 4;

            Parallel.For(0, d.H / 2, LiveBlend.Par, br =>
            {
                int py = 2 * br, rowA = (d.Y + py) * w + d.X, uv = w * h + (d.Y / 2 + br) * w + d.X;
                Span<int> px = stackalloc int[16]; // 4 điểm × (R G B A) nhân sẵn alpha
                for (int x = 0; x < d.W; x += 2)
                {
                    int a4 = 0, sr = 0, sg = 0, sb = 0;
                    for (int k = 0; k < 4; k++)
                    {
                        int lx = x + (k & 1), ly = py + (k >> 1), m = ly * d.W + lx;
                        int a = masked ? cover[m] : 255;
                        int q = k * 4;
                        if (a == 0) { px[q + 3] = 0; continue; }
                        int ci = masked ? inner[m] : 255, bw = a - ci;
                        int ya = y0[ly] * stride, yb = y1[ly] * stride, wy = yw[ly], iy = 256 - wy;
                        int xa = x0[lx] * 4, xb = x1[lx] * 4, wx = xw[lx], ix = 256 - wx;
                        int b = Bilerp(s, ya + xa, ya + xb, yb + xa, yb + xb, ix, wx, iy, wy);
                        int g = Bilerp(s, ya + xa + 1, ya + xb + 1, yb + xa + 1, yb + xb + 1, ix, wx, iy, wy);
                        int r = Bilerp(s, ya + xa + 2, ya + xb + 2, yb + xa + 2, yb + xb + 2, ix, wx, iy, wy);
                        px[q] = (r * ci + 255 * bw + 127) / 255;
                        px[q + 1] = (g * ci + 255 * bw + 127) / 255;
                        px[q + 2] = (b * ci + 255 * bw + 127) / 255;
                        px[q + 3] = a;
                        a4 += a;
                        sr += px[q];
                        sg += px[q + 1];
                        sb += px[q + 2];
                    }
                    if (a4 == 0) continue;
                    LiveBlend.BlendY(nv, rowA + x, px[0], px[1], px[2], px[3]);
                    LiveBlend.BlendY(nv, rowA + x + 1, px[4], px[5], px[6], px[7]);
                    LiveBlend.BlendY(nv, rowA + w + x, px[8], px[9], px[10], px[11]);
                    LiveBlend.BlendY(nv, rowA + w + x + 1, px[12], px[13], px[14], px[15]);
                    LiveBlend.BlendUv(nv, uv + x, sr, sg, sb, a4);
                }
            });
        }

        [MethodImpl(MethodImplOptions.AggressiveInlining)]
        private static int Bilerp(byte[] s, int p00, int p01, int p10, int p11, int ix, int wx, int iy, int wy) =>
            ((s[p00] * ix + s[p01] * wx) * iy + (s[p10] * ix + s[p11] * wx) * wy + 32768) >> 16;

        // Điểm đích i (tâm điểm ảnh) ⇒ byte lệch / chỉ số 2 điểm nguồn kề + trọng số 0–256 của điểm sau
        private static (int[] I0, int[] I1, int[] Wt) Axis(int dst, double start, double step, int srcLen, bool mirror)
        {
            var i0 = new int[dst];
            var i1 = new int[dst];
            var wt = new int[dst];
            for (int i = 0; i < dst; i++)
            {
                int u = mirror ? dst - 1 - i : i;
                double p = Math.Clamp(start + (u + 0.5) * step - 0.5, 0, srcLen - 1);
                int a = (int)p;
                i0[i] = a;
                i1[i] = Math.Min(a + 1, srcLen - 1);
                wt[i] = (int)Math.Round((p - a) * 256);
            }
            return (i0, i1, wt);
        }

        private void EnsureMask(int w, int h, LiveCamShape shape, int border)
        {
            if (_maskKey == (w, h, shape, border)) return;
            var cover = new byte[w * h];
            var inner = new byte[w * h];
            double hw = w / 2.0, hh = h / 2.0, rr = Math.Min(w, h) * 0.12, rc = Math.Min(w, h) / 2.0;
            for (int y = 0; y < h; y++)
                for (int x = 0; x < w; x++)
                {
                    double fx = x + 0.5 - hw, fy = y + 0.5 - hh, sd;
                    if (shape == LiveCamShape.Circle) sd = Math.Sqrt(fx * fx + fy * fy) - rc;
                    else if (shape == LiveCamShape.Rounded)
                    {
                        double qx = Math.Abs(fx) - (hw - rr), qy = Math.Abs(fy) - (hh - rr);
                        sd = Math.Sqrt(Math.Max(qx, 0) * Math.Max(qx, 0) + Math.Max(qy, 0) * Math.Max(qy, 0)) + Math.Min(Math.Max(qx, qy), 0) - rr;
                    }
                    else sd = Math.Max(Math.Abs(fx) - hw, Math.Abs(fy) - hh);
                    double c = Math.Clamp(0.5 - sd, 0, 1), n = border > 0 ? Math.Clamp(0.5 - (sd + border), 0, 1) : c;
                    cover[y * w + x] = (byte)Math.Round(c * 255);
                    inner[y * w + x] = (byte)Math.Round(Math.Min(n, c) * 255);
                }
            (_cover, _inner, _maskKey) = (cover, inner, (w, h, shape, border));
        }
    }
}
// [DM-COPYRIGHT-CORE: DoMiinhMath] Copyright (c) 2026 Đỗ Miinh Math — MinNote Proprietary (TDM-Reservation: 1).
