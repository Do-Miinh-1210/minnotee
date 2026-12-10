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

namespace MinNote.Services
{
    /// <summary>
    /// Ghép một khung phát từ cảnh: nền → bảng viết (co vào khung của bố cục) → webcam (khung tròn / bo góc / viền) → logo, dòng chữ.
    /// Đổi bố cục ⇒ mờ dần từ khung đang phát sang cảnh mới trong <see cref="FadeMs"/>. Mỗi đích (luồng phát / ảnh xem trước) một bộ.
    /// </summary>
    public sealed class LiveCompositor
    {
        public const int FadeMs = 450;
        private static readonly byte[] CamWaitPixel = { 0x3B, 0x29, 0x1E, 255 }; // #1E293B: chỗ webcam khi chưa có hình

        private readonly int _w, _h;
        private readonly LiveFrameScaler _scaler;
        private readonly LiveCamBlender _cam = new();
        private byte[] _from = Array.Empty<byte>();
        private LiveLayout? _lastLayout;
        private long _fadeStart = -1;

        public LiveCompositor(int w, int h)
        {
            _scaler = new LiveFrameScaler(w, h); // kiểm cạnh chẵn
            (_w, _h) = (w, h);
        }

        public bool Fading => _fadeStart >= 0;

        /// <summary>
        /// board / cam: BGRA top-down (null ⇒ trang trắng / chỗ chờ webcam). nv: khung đang phát, được ghi đè bằng khung mới
        /// (khung cũ trong nv làm điểm đầu khi chuyển cảnh). nowMs: đồng hồ của bên gọi (đo thời gian mờ dần).
        /// </summary>
        public void Compose(LiveScene scene, byte[]? board, int bw, int bh, uint boardBg, byte[]? cam, int cw, int ch, byte[] nv, long nowMs)
        {
            int len = _w * _h * 3 / 2;
            if (nv.Length < len) throw new ArgumentException("Bộ đệm NV12 quá nhỏ");
            if (scene.Width != _w || scene.Height != _h) throw new ArgumentException("Cảnh dựng cho cỡ khung khác");
            var s = scene.Settings;
            if (_lastLayout is LiveLayout prev && prev != s.Layout && s.Fade)
            {
                if (_from.Length < len) _from = new byte[len];
                Buffer.BlockCopy(nv, 0, _from, 0, len);
                _fadeStart = nowMs;
            }
            else if (_lastLayout != s.Layout) _fadeStart = -1;
            _lastLayout = s.Layout;

            var (boardRect, camRect, shape) = LiveLayoutMath.Arrange(s, _w, _h);
            if (s.Layout != LiveLayout.Board) LiveBlend.FillNv12(nv, _w, _h, s.BackgroundRgb);
            if (boardRect is LiveRect br)
            {
                if (board != null && bw > 0 && bh > 0) _scaler.Draw(board, bw, bh, boardBg, br, nv);
                else LiveBlend.FillNv12(nv, _w, _h, boardBg, br);
            }
            if (camRect is LiveRect cr)
            {
                int border = s.Layout == LiveLayout.BoardCam ? Math.Max(2, _h / 240) : 0;
                if (cam != null && cw > 0 && ch > 0) _cam.Blend(cam, cw, ch, s.CamMirror, cr, shape, border, nv, _w, _h);
                else
                {
                    _cam.Blend(CamWaitPixel, 1, 1, false, cr, shape, border, nv, _w, _h);
                    if (scene.CamPlaceholder is LiveOverlayImage ph) LiveBlend.BlendImage(ph, nv, _w, _h);
                }
            }
            foreach (var o in scene.Overlays) LiveBlend.BlendImage(o, nv, _w, _h);

            if (_fadeStart < 0) return;
            long elapsed = nowMs - _fadeStart;
            if (elapsed >= FadeMs) _fadeStart = -1;
            else LiveBlend.Mix(_from, nv, (int)(Math.Max(0, elapsed) * 256 / FadeMs), len);
        }
    }
}
// [DM-COPYRIGHT-CORE: DoMiinhMath] Copyright (c) 2026 Đỗ Miinh Math — MinNote Proprietary (TDM-Reservation: 1).
