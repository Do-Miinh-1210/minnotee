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
    /// <summary>Kết quả một lượt ghép cho cửa sổ Live.</summary>
    public enum LiveMix
    {
        /// <summary>Không cần ghép: cửa sổ hiện thẳng hình bảng (giữ nét gốc, không tốn CPU).</summary>
        Raw,
        /// <summary>Đang ghép nhưng không có gì mới: giữ khung cũ.</summary>
        Unchanged,
        /// <summary><see cref="LiveWindowMixer.Output"/> có khung ghép mới.</summary>
        Updated
    }

    /// <summary>
    /// Khung hình của cửa sổ "MinNote — Live" (Meet / Zoom / OBS chia sẻ cửa sổ này): cùng cảnh với luồng phát Facebook / YouTube.
    /// Chỉ bảng trơn ⇒ <see cref="LiveMix.Raw"/>; có webcam / logo / chữ / màn hình chờ ⇒ ghép 1280×720 (BGRA) bằng chính bộ ghép của luồng phát.
    /// Bật / tắt ghép đều mờ dần từ khung đang hiện. Chỉ một luồng gọi (luồng chụp).
    /// </summary>
    public sealed class LiveWindowMixer
    {
        public const int Width = 1280, Height = 720;

        private readonly LiveCompositor _comp = new(Width, Height);
        private readonly byte[] _nv = new byte[Width * Height * 3 / 2];
        private readonly LiveScene _primer; // Chỉ bảng, không mờ dần: khung đầu khi bật ghép = hình bảng đang hiện
        private byte[] _board = Array.Empty<byte>();
        private int _bw, _bh;
        private bool _active;
        private LiveScene? _lastScene;

        public LiveWindowMixer()
        {
            var plain = LiveScene.Plain(Width, Height);
            _primer = plain with { Settings = plain.Settings with { Fade = false } };
        }

        /// <summary>Khung ghép mới nhất, BGRA top-down 1280×720.</summary>
        public byte[] Output { get; } = new byte[Width * Height * 4];

        /// <summary>Màu (RGB) ở mép khung ghép, để tô viền cửa sổ khi cửa sổ không đúng 16:9.</summary>
        public uint OutputBackground { get; private set; } = 0xFFFFFF;

        /// <summary>Cảnh cần ghép: có webcam, màn hình chờ, logo hoặc dòng chữ.</summary>
        public static bool NeedsComposite(LiveScene scene) => scene.Settings.Layout != LiveLayout.Board || scene.Overlays.Count > 0;

        /// <summary>
        /// board: BGRA top-down của vùng viết (rỗng ⇒ chưa có, tô màu trang); boardFresh: bảng vừa có khung mới.
        /// cam: khung webcam của bên gọi (giữ nguyên giữa các lượt), null ⇒ chỗ chờ webcam. nowMs: đồng hồ của bên gọi.
        /// </summary>
        public LiveMix Mix(LiveScene? scene, ReadOnlySpan<byte> board, int bw, int bh, uint boardBg, bool boardFresh,
            byte[]? cam, int cw, int ch, bool camFresh, long nowMs)
        {
            bool fadeOut = _active && scene != null && _lastScene is LiveScene prev && !ReferenceEquals(prev, scene)
                && scene.Settings.Fade && prev.Settings.Layout != scene.Settings.Layout;
            if (scene == null || !(NeedsComposite(scene) || fadeOut || (_active && _comp.Fading)))
            {
                _active = false;
                _lastScene = null;
                return LiveMix.Raw;
            }
            if (scene.Width != Width || scene.Height != Height) throw new ArgumentException("Cảnh dựng cho cỡ khung khác");

            bool hasBoard = bw > 0 && bh > 0 && board.Length >= bw * bh * 4;
            if (!hasBoard) (_bw, _bh) = (0, 0);
            else if (boardFresh || !_active || bw != _bw || bh != _bh)
            {
                int n = bw * bh * 4;
                if (_board.Length < n) _board = new byte[n];
                board[..n].CopyTo(_board);
                (_bw, _bh) = (bw, bh);
            }
            byte[]? b = _bw > 0 ? _board : null;
            bool hasCam = cam != null && cw > 0 && ch > 0 && cam.Length >= cw * ch * 4;

            bool dirty = false;
            if (!_active)
            {
                _comp.Compose(_primer, b, _bw, _bh, boardBg, null, 0, 0, _nv, nowMs);
                _active = true;
                dirty = true;
            }
            if (!dirty && !boardFresh && !camFresh && ReferenceEquals(scene, _lastScene) && !_comp.Fading) return LiveMix.Unchanged;

            _comp.Compose(scene, b, _bw, _bh, boardBg, hasCam ? cam : null, cw, ch, _nv, nowMs);
            _lastScene = scene;
            LiveBlend.Nv12ToBgra(_nv, Width, Height, Output);
            int o = (3 * Width + 3) * 4;
            OutputBackground = (uint)(Output[o] | Output[o + 1] << 8 | Output[o + 2] << 16);
            return LiveMix.Updated;
        }
    }
}
// [DM-COPYRIGHT-CORE: DoMiinhMath] Copyright (c) 2026 Đỗ Miinh Math — MinNote Proprietary (TDM-Reservation: 1).
