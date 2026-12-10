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
    /// Co / giãn khung BGRA của cửa sổ Live vào khung phát (giữ tỉ lệ, căn giữa, viền cùng màu trang) rồi đổi thẳng sang
    /// NV12 BT.709, chia hàng cho nhiều lõi. Thay StretchBlt HALFTONE của GDI: chỉ chạy một lõi, mất 13–22 ms mỗi khung
    /// khi phóng lên 1080p, và giữ khoá khung suốt lúc đó nên luồng giao diện phải chờ.
    /// Nguồn lớn gấp 2 lần khung trở lên ⇒ gộp 2×2 trước (nét mảnh không rơi mất), phần còn lại nội suy song tuyến.
    /// Không an toàn đa luồng: mỗi buổi phát một bộ, chỉ luồng phát gọi.
    /// </summary>
    public sealed class LiveFrameScaler
    {
        private readonly int _dw, _dh;
        // ≤ 4 luồng: 1080p chỉ còn ~2–3 ms; nhiều luồng hơn chỉ tốn thêm CPU chờ quay vòng. Chừa lõi cho app + WebView2.
        private readonly ParallelOptions _par = new() { MaxDegreeOfParallelism = Math.Clamp(Environment.ProcessorCount / 2, 1, 4) };
        private byte[] _halfA = Array.Empty<byte>(), _halfB = Array.Empty<byte>();
        private int _tabSrcW = -1, _tabSrcH = -1, _tabW = -1, _tabH = -1;
        private int[] _x0 = Array.Empty<int>(), _x1 = Array.Empty<int>(), _xw = Array.Empty<int>();
        private int[] _y0 = Array.Empty<int>(), _y1 = Array.Empty<int>(), _yw = Array.Empty<int>();

        public LiveFrameScaler(int dstW, int dstH)
        {
            if (dstW < 2 || dstH < 2 || dstW % 2 != 0 || dstH % 2 != 0) throw new ArgumentException("Khung phát NV12 phải có cạnh chẵn");
            _dw = dstW;
            _dh = dstH;
        }

        /// <summary>src: BGRA top-down, stride sw*4 (sw = sh = 0 ⇒ cả khung màu nền). Ghi đủ dw*dh*3/2 byte NV12.</summary>
        public void ToNv12(byte[] src, int sw, int sh, uint bgRgb, byte[] nv12) => Draw(src, sw, sh, bgRgb, new LiveRect(0, 0, _dw, _dh), nv12);

        /// <summary>
        /// Co nguồn vừa khít khung con t (giữ tỉ lệ, căn giữa), phần trống trong t tô màu trang; ngoài t giữ nguyên
        /// (bố cục bảng nhỏ / cạnh webcam). t phải chẵn và nằm trong khung phát.
        /// </summary>
        public void Draw(byte[] src, int sw, int sh, uint bgRgb, LiveRect t, byte[] nv12)
        {
            if (nv12.Length < _dw * _dh * 3 / 2) throw new ArgumentException("Bộ đệm NV12 quá nhỏ");
            if (sw < 0 || sh < 0 || (long)sw * sh * 4 > src.Length) throw new ArgumentException("Khung nguồn không hợp lệ");
            LiveBlend.CheckRect(t, _dw, _dh, nv12);
            if (sw == _dw && sh == _dh && t.W == _dw && t.H == _dh)
            {
                LiveStreamSession.BgraToNv12(src, sw, sh, nv12);
                return;
            }

            var (fx, fy, fw, fh) = LiveStreamSession.FitRect(sw, sh, t.W, t.H);
            (fx, fy) = (fx + t.X, fy + t.Y);
            byte[] cur = src;
            int cw = sw, ch = sh;
            while (fw > 0 && fw * 2 <= cw && fh * 2 <= ch)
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
            }
            if (fw > 0) BuildTables(cw, ch, fw, fh);

            byte[] s = cur;
            int srcW = cw, bb = (int)(bgRgb & 0xFF), bg = (int)((bgRgb >> 8) & 0xFF), br = (int)((bgRgb >> 16) & 0xFF);
            Parallel.For(t.Y / 2, t.Bottom / 2, _par, r => BlockRow(r, s, srcW, t.X, t.W, fx, fy, fw, fh, bb, bg, br, nv12));
        }

        private void BuildTables(int cw, int ch, int fw, int fh)
        {
            if (cw == _tabSrcW && ch == _tabSrcH && fw == _tabW && fh == _tabH) return;
            (_x0, _x1, _xw) = Axis(cw, fw, 3); // lệch trong hàng đã nội suy dọc (3 kênh)
            (_y0, _y1, _yw) = Axis(ch, fh, cw * 4);
            (_tabSrcW, _tabSrcH, _tabW, _tabH) = (cw, ch, fw, fh);
        }

        // Mỗi điểm đích i (lấy tâm điểm ảnh): byte lệch của 2 điểm nguồn kề và trọng số 0–256 của điểm sau. Cùng cỡ ⇒ trọng số 0 (chép y nguyên).
        private static (int[] Off0, int[] Off1, int[] Wt) Axis(int srcLen, int dstLen, int stride)
        {
            var o0 = new int[dstLen];
            var o1 = new int[dstLen];
            var wt = new int[dstLen];
            double k = (double)srcLen / dstLen;
            for (int i = 0; i < dstLen; i++)
            {
                double p = Math.Clamp((i + 0.5) * k - 0.5, 0, srcLen - 1);
                int i0 = (int)p;
                o0[i] = i0 * stride;
                o1[i] = Math.Min(i0 + 1, srcLen - 1) * stride;
                wt[i] = (int)Math.Round((p - i0) * 256);
            }
            return (o0, o1, wt);
        }

        [ThreadStatic] private static int[]? t_rowA, t_rowB;

        // Hai hàng đích 2r, 2r+1 (cột tx … tx+tw) ⇒ Y của cả hai + một hàng UV (trung bình 2×2). Nội suy dọc cả hàng nguồn trước, rồi mới ngang.
        private void BlockRow(int r, byte[] s, int cw, int tx, int tw, int fx, int fy, int fw, int fh, int bb, int bg, int br, byte[] nv)
        {
            int w = _dw, ya = 2 * r, yb = ya + 1, xEnd = tx + tw;
            int rowA = ya * w, rowB = yb * w, uv = w * _dh + r * w;
            bool ina = fw > 0 && ya >= fy && ya < fy + fh, inb = fw > 0 && yb >= fy && yb < fy + fh;
            if (!ina && !inb)
            {
                byte yBg = Luma(br, bg, bb), u = Cb(4 * br, 4 * bg, 4 * bb), v = Cr(4 * br, 4 * bg, 4 * bb);
                nv.AsSpan(rowA + tx, tw).Fill(yBg);
                nv.AsSpan(rowB + tx, tw).Fill(yBg);
                for (int x = tx; x < xEnd; x += 2)
                {
                    nv[uv + x] = u;
                    nv[uv + x + 1] = v;
                }
                return;
            }
            int need = cw * 3;
            int[] va = t_rowA is { Length: var la } ra && la >= need ? ra : (t_rowA = new int[need]);
            int[] vb = t_rowB is { Length: var lb } rb && lb >= need ? rb : (t_rowB = new int[need]);
            if (ina) VRow(s, _y0[ya - fy], _y1[ya - fy], _yw[ya - fy], cw, va);
            if (inb) VRow(s, _y0[yb - fy], _y1[yb - fy], _yw[yb - fy], cw, vb);
            for (int x = tx; x < xEnd; x += 2)
            {
                int sb = 0, sg = 0, sr = 0;
                nv[rowA + x] = Pix(va, x, ina, fx, fw, bb, bg, br, ref sb, ref sg, ref sr);
                nv[rowA + x + 1] = Pix(va, x + 1, ina, fx, fw, bb, bg, br, ref sb, ref sg, ref sr);
                nv[rowB + x] = Pix(vb, x, inb, fx, fw, bb, bg, br, ref sb, ref sg, ref sr);
                nv[rowB + x + 1] = Pix(vb, x + 1, inb, fx, fw, bb, bg, br, ref sb, ref sg, ref sr);
                nv[uv + x] = Cb(sr, sg, sb);
                nv[uv + x + 1] = Cr(sr, sg, sb);
            }
        }

        // Một hàng nguồn đã nội suy dọc giữa hàng r0 và r1 (byte lệch), giá trị ×256, 3 kênh B G R
        private static void VRow(byte[] s, int r0, int r1, int wy, int cw, int[] d)
        {
            int iy = 256 - wy;
            for (int c = 0, o = 0, p0 = r0, p1 = r1; c < cw; c++, o += 3, p0 += 4, p1 += 4)
            {
                d[o] = s[p0] * iy + s[p1] * wy;
                d[o + 1] = s[p0 + 1] * iy + s[p1 + 1] * wy;
                d[o + 2] = s[p0 + 2] * iy + s[p1 + 2] * wy;
            }
        }

        [MethodImpl(MethodImplOptions.AggressiveInlining)]
        private byte Pix(int[] v, int x, bool inRow, int fx, int fw, int bb, int bg, int br, ref int sb, ref int sg, ref int sr)
        {
            int b, g, r, i = x - fx;
            if (!inRow || (uint)i >= (uint)fw)
            {
                b = bb;
                g = bg;
                r = br;
            }
            else
            {
                int wx = _xw[i], ix = 256 - wx, p = _x0[i], q = _x1[i];
                b = (v[p] * ix + v[q] * wx + 32768) >> 16;
                g = (v[p + 1] * ix + v[q + 1] * wx + 32768) >> 16;
                r = (v[p + 2] * ix + v[q + 2] * wx + 32768) >> 16;
            }
            sb += b;
            sg += g;
            sr += r;
            return Luma(r, g, b);
        }

        // BT.709 dải hẹp (Y 16–235); Cb/Cr nhận tổng 4 điểm của một ô 2×2
        internal static byte Luma(int r, int g, int b) => (byte)(16 + ((47 * r + 157 * g + 16 * b + 128) >> 8));
        internal static byte Cb(int sr, int sg, int sb) => (byte)(128 + ((-26 * sr - 87 * sg + 113 * sb + 512) >> 10));
        internal static byte Cr(int sr, int sg, int sb) => (byte)(128 + ((112 * sr - 102 * sg - 10 * sb + 512) >> 10));
    }
}
// [DM-COPYRIGHT-CORE: DoMiinhMath] Copyright (c) 2026 Đỗ Miinh Math — MinNote Proprietary (TDM-Reservation: 1).
