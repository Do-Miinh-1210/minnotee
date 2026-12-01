# -*- coding: utf-8 -*-
# =============================================================================
# BẢN QUYỀN SỞ HỮU TRÍ TUỆ — ĐỖ MIINH MATH (MINNOTE PROPRIETARY)
# Copyright (c) 2026 Đỗ Miinh Math. All Rights Reserved.
# DM-COPYRIGHT-OWNER: DoMiinhMath
# SPDX-License-Identifier: LicenseRef-Proprietary-DoMiinhMath
# TDM-Reservation: 1
# -----------------------------------------------------------------------------
# Nghiêm cấm sao chép, phân phối lại, dịch ngược hoặc dùng AI/LLM trích xuất,
# tái tạo, huấn luyện trên mã nguồn này khi chưa có văn bản chấp thuận của Đỗ Miinh Math.
# Proprietary: reverse engineering, decompilation and automated AI/LLM extraction
# or training are strictly prohibited.
# =============================================================================
"""
Tạo con trỏ "bàn tay cầm dụng cụ" (bút chì, bút máy, bút dạ quang, phấn) từ ảnh
"Tay cầm bút" gốc (assets/hand-pen-cursor.png, 290×330):

1. Gỡ cây bút xanh gốc (mọi điểm ảnh không phải màu da trong dải bút).
2. Vá da tay ở chỗ bút để lại lỗ (nội suy theo pháp tuyến của trục bút).
3. Vẽ dụng cụ mới dọc đúng trục bút cũ (siêu lấy mẫu ×4, đổ bóng hình trụ) + bóng đổ lên tay.
4. Phủ lại những ngón tay vốn nằm ĐÈ lên bút gốc ⇒ trông như đang cầm thật.

Ảnh ra vuông 330×330 (đệm trong suốt bên phải), đầu dụng cụ tại TIP.
Chạy: python scripts/build_hand_tool_cursors.py   (cần Pillow + numpy)
"""
import math
import os
import sys

import numpy as np
from PIL import Image, ImageDraw, ImageFilter

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
ASSETS = os.path.join(ROOT, 'Resources', 'Whiteboard', 'assets')
SRC = os.path.join(ASSETS, 'hand-pen-cursor.png')
OUT_SIZE = 330
SS = 4  # hệ số siêu lấy mẫu khi vẽ dụng cụ

# Trục bút gốc (đo bằng hồi quy trên điểm ảnh xanh): y = SLOPE·x + ICPT
SLOPE, ICPT = 0.4167, 17.81
ANG = math.atan(SLOPE)
U = (math.cos(ANG), math.sin(ANG))       # dọc trục, từ ngòi về đuôi
N = (-math.sin(ANG), math.cos(ANG))      # pháp tuyến, hướng xuống-trái (phía dưới thân bút)
T0 = 1.0                                 # đầu dụng cụ nằm ở t = T0 trên trục
ORIGIN = (0.0, ICPT)                     # điểm t = 0 của trục
TIP = (round(ORIGIN[0] + T0 * U[0]), round(ORIGIN[1] + T0 * U[1]))
STRIP_HALF = 11.5                        # nửa bề rộng dải bút gốc (px)
PEN_T_MAX = 292
INPAINT_REACH = 30                       # > bề dày bút gốc (~20 px) để luôn chạm da ở cả hai mép
DARK_LUMA = 118                          # da tối hơn mức này cạnh bút = bóng của bút gốc
SHADOW_HALF = 15.0                       # nửa bề rộng dải tìm bóng đổ của bút gốc
ICON_CROP = (0, 0, 228, 228)            # vùng vuông cận cảnh tay cầm dụng cụ cho icon
ICON_SIZE = 96
EDGE_FEATHER = 4                        # px kéo dài viền tay chỗ bút gốc chìa ra ngoài


def to_xy(t, d):
    return (ORIGIN[0] + t * U[0] + d * N[0], ORIGIN[1] + t * U[1] + d * N[1])


def is_skin(rgb):
    r, g, b = rgb[..., 0], rgb[..., 1], rgb[..., 2]
    return (r > g) & (g >= b - 8) & (r - b > 18)


def load_hand():
    im = np.asarray(Image.open(SRC).convert('RGBA')).astype(np.float32)
    h, w = im.shape[:2]
    canvas = np.zeros((OUT_SIZE, OUT_SIZE, 4), np.float32)
    canvas[:h, :w] = im
    return canvas


def axis_coords(shape):
    yy, xx = np.mgrid[0:shape[0], 0:shape[1]].astype(np.float32)
    dx, dy = xx - ORIGIN[0], yy - ORIGIN[1]
    return dx * U[0] + dy * U[1], dx * N[0] + dy * N[1]


def remove_pen(img, t, d):
    """Mặt nạ điểm ảnh của bút gốc + hồ sơ che khuất occ[t] (ngón tay nằm trên bút)."""
    alpha = img[..., 3]
    skin = is_skin(img[..., :3])
    strip = (np.abs(d) <= STRIP_HALF) & (t >= -4) & (t <= PEN_T_MAX)
    core = (np.abs(d) <= 4) & (t >= 0) & (t <= PEN_T_MAX) & (alpha > 200)
    ti = np.clip(t.astype(int), 0, PEN_T_MAX + 7)
    hits = np.bincount(ti[core], weights=skin[core].astype(np.float32), minlength=PEN_T_MAX + 8)
    tot = np.bincount(ti[core], minlength=PEN_T_MAX + 8)
    occ = (tot > 0) & (hits / np.maximum(tot, 1) > 0.6)
    luma = img[..., :3] @ np.array([0.299, 0.587, 0.114], np.float32)
    # Vệt tối + bóng đổ của bút gốc lên da (ngoài đoạn ngón tay đè): gỡ luôn, dụng cụ mới tự đổ bóng riêng
    shadow_band = (np.abs(d) <= SHADOW_HALF) & (t >= 0) & (t <= PEN_T_MAX) & (luma < DARK_LUMA) & ~occ[ti]
    removed = (strip & (alpha > 0) & ~skin) | (shadow_band & (alpha > 0))
    return removed, occ


def inpaint(img, removed):
    """Vá lỗ: nội suy màu da giữa hai mép theo pháp tuyến; ngoài bóng bàn tay thì để trong suốt."""
    out = img.copy()
    out[removed] = 0
    hgt, wid = removed.shape
    keep = (~removed) & (img[..., 3] > 200)
    filled = np.zeros_like(removed)
    ys, xs = np.nonzero(removed)
    for y, x in zip(ys, xs):
        found = []
        for sgn in (1, -1):
            for k in range(1, INPAINT_REACH + 1):
                px, py = int(round(x + sgn * k * N[0])), int(round(y + sgn * k * N[1]))
                if not (0 <= px < wid and 0 <= py < hgt):
                    break
                if keep[py, px]:
                    found.append((k, img[py, px]))
                    break
                if not removed[py, px] and img[py, px, 3] < 20:
                    break  # ra ngoài bàn tay
        if len(found) == 2:
            (k1, c1), (k2, c2) = found
            w2 = k1 / (k1 + k2)
            lin = c1 * (1 - w2) + c2 * w2
            # Soi gương vân da thật qua hai mép lỗ (giữ màu, vân, ánh sáng), pha theo độ gần từng mép
            m1 = sample_keep(img, keep, x + 2 * k1 * N[0], y + 2 * k1 * N[1])
            m2 = sample_keep(img, keep, x - 2 * k2 * N[0], y - 2 * k2 * N[1])
            if m1 is not None and m2 is not None:
                out[y, x] = m1 * (1 - w2) + m2 * w2
            elif m1 is not None or m2 is not None:
                out[y, x] = 0.5 * lin + 0.5 * (m1 if m1 is not None else m2)
            else:
                out[y, x] = lin
                filled[y, x] = True
        elif len(found) == 1 and found[0][0] <= EDGE_FEATHER:
            # Mép bóng bàn tay bị bút gốc che: kéo dài viền da, mờ dần ra ngoài
            k, c = found[0]
            out[y, x] = c
            out[y, x, 3] = c[3] * (1 - k / (EDGE_FEATHER + 1))
    return smooth_fill(out, filled)


def sample_keep(img, keep, fx, fy):
    """Màu da gốc tại (fx, fy) nếu điểm đó là da giữ lại; None nếu ra ngoài/không hợp lệ."""
    px, py = int(round(fx)), int(round(fy))
    if 0 <= py < keep.shape[0] and 0 <= px < keep.shape[1] and keep[py, px]:
        return img[py, px]
    return None


def smooth_fill(img, mask, iters=90, grain=4.5):
    """Khuếch tán (Jacobi) trong vùng vá để xoá vệt sọc, rồi rắc hạt da nhẹ cho tự nhiên."""
    out = img.copy()
    rgb = out[..., :3]
    for _ in range(iters):
        p = np.pad(rgb, ((1, 1), (1, 1), (0, 0)), mode='edge')
        avg = (p[:-2, 1:-1] + p[2:, 1:-1] + p[1:-1, :-2] + p[1:-1, 2:]) / 4.0
        rgb[mask] = avg[mask]
    rng = np.random.default_rng(11)
    noise = rng.normal(0.0, grain, mask.shape).astype(np.float32)
    rgb[mask] = np.clip(rgb[mask] + noise[mask][:, None], 0, 255)
    out[..., :3] = rgb
    return out


# ------------------------------------------------------------------ vẽ dụng cụ
class Pen:
    """Vẽ trong hệ (t, d) của trục bút, siêu lấy mẫu ×SS."""

    def __init__(self):
        self.im = Image.new('RGBA', (OUT_SIZE * SS, OUT_SIZE * SS), (0, 0, 0, 0))
        self.dr = ImageDraw.Draw(self.im)

    def P(self, t, d):
        x, y = to_xy(t + T0, d)
        return (x * SS, y * SS)

    def poly(self, pts, fill):
        self.dr.polygon([self.P(t, d) for t, d in pts], fill=fill)

    def line(self, pts, fill, width):
        self.dr.line([self.P(t, d) for t, d in pts], fill=fill, width=max(1, int(width * SS)), joint='curve')

    def dot(self, t, d, r, fill):
        x, y = self.P(t, d)
        self.dr.ellipse([x - r * SS, y - r * SS, x + r * SS, y + r * SS], fill=fill)

    def cylinder(self, t0, t1, half, stops):
        """Thân trụ t0→t1, bề rộng ±half, đổ bóng theo dải màu (từ mép trên → mép dưới)."""
        bands = len(stops)
        for i, col in enumerate(stops):
            d0 = -half + 2 * half * i / bands
            d1 = -half + 2 * half * (i + 1) / bands + 0.35
            self.poly([(t0, d0), (t1, d0), (t1, d1), (t0, d1)], col)

    def cap_round(self, t, half, stops, depth):
        """Đầu tròn ở đuôi (nửa elip) có dải bóng."""
        bands = len(stops)
        for i, col in enumerate(stops):
            d0 = -half + 2 * half * i / bands
            d1 = min(half, -half + 2 * half * (i + 1) / bands + 0.35)
            a0, a1 = math.asin(max(-1.0, d0 / half)), math.asin(min(1.0, d1 / half))
            arc = [(t + depth * math.cos(a), half * math.sin(a)) for a in np.linspace(a0, a1, 6)]
            self.poly([(t, d0)] + arc + [(t, d1)], col)

    def done(self):
        return self.im.resize((OUT_SIZE, OUT_SIZE), Image.LANCZOS)


def shade(base, n=9, light=0.55, dark=-0.45):
    """Dải màu hình trụ: ánh sáng từ trên-trái (vệt sáng ở 1/3 trên), tối dần xuống mép dưới."""
    r, g, b = base
    out = []
    for i in range(n):
        x = (i + 0.5) / n                       # 0 = mép trên, 1 = mép dưới
        k = light * 0.85 * math.exp(-((x - 0.28) / 0.13) ** 2) + dark * max(0.0, x - 0.35) / 0.65 - 0.18 * math.exp(-(x / 0.08) ** 2)
        c = tuple(int(v + (255 - v) * k) for v in (r, g, b)) if k >= 0 else tuple(int(v * (1 + k)) for v in (r, g, b))
        out.append(c + (255,))
    return out


def draw_pencil(p):
    L, h = 286, 9.3
    p.poly([(0, 0), (26, -h), (26, h)], (232, 196, 150, 255))                       # gỗ vót
    p.poly([(9, -h * 0.35), (26, -h), (26, -h * 0.35)], (246, 216, 176, 255))
    p.poly([(9, h * 0.35), (26, h), (26, h * 0.35)], (205, 165, 118, 255))
    p.poly([(0, 0), (9, -h * 0.35), (9, h * 0.35)], (45, 45, 52, 255))             # ruột chì
    for k in range(4):                                                                # mép sơn lượn sóng
        d0 = -h + k * 2 * h / 4
        p.poly([(26, d0), (29.5, d0 + h / 4), (26, d0 + h / 2)], (250, 204, 21, 255))
    p.cylinder(26, 258, h, shade((246, 190, 20), 11))                               # thân vàng
    p.line([(30, -h / 3), (256, -h / 3)], (202, 138, 4, 255), 0.8)                   # cạnh lục giác
    p.line([(30, h / 3), (256, h / 3)], (180, 120, 4, 255), 0.8)
    p.cylinder(258, 274, h + 0.6, shade((180, 186, 196), 9, light=0.7))              # đai kim loại
    for t in (261, 265, 269):
        p.line([(t, -h - 0.4), (t, h + 0.4)], (110, 118, 130, 255), 1.0)
    p.cylinder(274, L - 5, h, shade((244, 140, 170), 9))                             # tẩy hồng
    p.cap_round(L - 5, h, shade((244, 140, 170), 9), 5)


def draw_fountain(p):
    h = 10.2
    gold = (214, 160, 40)
    p.poly([(0, 0), (6, -2.8), (24, -6.6), (24, 6.6), (6, 2.8)], (231, 186, 76, 255))  # ngòi vàng
    p.poly([(0, 0), (6, -2.8), (24, -6.6), (24, -2.0)], (246, 214, 128, 255))
    p.line([(1.5, 0), (15, 0)], (92, 60, 10, 255), 0.9)                                # khe ngòi
    p.dot(15.5, 0, 1.6, (92, 60, 10, 255))                                             # lỗ thoát khí
    p.cylinder(23, 48, 7.8, shade((38, 38, 44), 9, light=0.45))                      # cổ cầm đen
    p.poly([(48, -7.8), (54, -h), (54, h), (48, 7.8)], (30, 30, 36, 255))
    p.cylinder(54, 58, h + 0.4, shade(gold, 9, light=0.8))                           # vòng vàng
    p.cylinder(58, 276, h, shade((30, 64, 175), 11))                                 # thân xanh navy
    p.cylinder(200, 205, h + 0.4, shade(gold, 9, light=0.8))                         # vòng nắp gài
    p.cap_round(276, h, shade((30, 64, 175), 11), 8)
    p.poly([(208, -h - 2.4), (270, -h - 2.4), (274, -h - 0.6), (270, -h + 0.6), (208, -h + 0.6)], (226, 176, 58, 255))  # kẹp
    p.line([(210, -h - 1.6), (268, -h - 1.6)], (252, 228, 160, 255), 0.9)


def draw_highlighter(p):
    h = 12.0
    p.poly([(-0.5, -5), (14, -6.5), (14, 6.5), (5, 6.5), (-0.5, 2)], (226, 255, 64, 255))  # đầu vát dạ quang (cạnh viết ở t≈0)
    p.poly([(-0.5, -5), (14, -6.5), (14, -2), (-0.5, -1.5)], (244, 255, 170, 255))
    p.poly([(14, -7.5), (24, -h), (24, h), (14, 7.5)], (77, 124, 15, 255))             # cổ
    p.cylinder(24, 250, h, shade((163, 230, 53), 11))                                  # thân xanh dạ quang
    p.line([(34, -h / 2.2), (240, -h / 2.2)], (236, 252, 203, 255), 1.6)
    p.cylinder(250, 282, h + 0.8, shade((77, 124, 15), 11))                            # đuôi nắp
    p.cap_round(282, h + 0.8, shade((77, 124, 15), 11), 5)


def draw_chalk(p):
    # Viên phấn dài phủ trọn đường bút gốc ⇒ không lộ vùng da phải vá trên mu bàn tay
    h, L = 9.4, 280
    p.cylinder(7, L, h, shade((246, 246, 240), 9, light=0.4, dark=-0.22))
    tip = [(7 + 7.2 * math.cos(a) * 0.95, h * math.sin(a) * 0.98) for a in np.linspace(math.pi / 2, 1.5 * math.pi, 17)]
    p.poly(tip, (236, 236, 230, 255))                                                     # đầu phấn mòn tròn
    end = [(L + 2.2 * math.cos(a), h * math.sin(a)) for a in np.linspace(-math.pi / 2, math.pi / 2, 13)]
    p.poly([(L, -h)] + end + [(L, h)], (214, 214, 206, 255))                              # mặt cắt cuối
    rng = np.random.default_rng(7)
    for _ in range(190):                                                                   # vân phấn xốp
        c = int(rng.uniform(198, 228))
        p.dot(rng.uniform(10, L - 2), rng.uniform(-h + 1, h - 1), rng.uniform(0.25, 0.65), (c, c, c - 4, 255))
    for _ in range(26):                                                                    # bụi phấn rơi quanh đầu phấn
        t, d = rng.uniform(-2, 16), rng.uniform(h + 1, h + 7)
        g = int(rng.uniform(225, 250))
        p.dot(t, d, rng.uniform(0.35, 0.8), (g, g, g, int(rng.uniform(150, 230))))


TOOLS = {
    'pencil': (draw_pencil, 9.9),
    'fountain': (draw_fountain, 12.6),
    'highlighter': (draw_highlighter, 13.0),
    'chalk': (draw_chalk, 10.0),
}


def over(dst, src):
    """Alpha-composite src lên dst (mảng float 0..255, alpha thẳng)."""
    sa = src[..., 3:4] / 255.0
    da = dst[..., 3:4] / 255.0
    oa = sa + da * (1 - sa)
    rgb = (src[..., :3] * sa + dst[..., :3] * da * (1 - sa)) / np.maximum(oa, 1e-6)
    return np.concatenate([rgb, oa * 255.0], axis=-1)


def build(name, draw, tool_half, hand, base, occ, removed, t, d):
    pen = Pen()
    draw(pen)
    tool = np.asarray(pen.done()).astype(np.float32)
    # Bóng đổ của dụng cụ lên bàn tay (chỉ trên da)
    sh = Image.fromarray(tool[..., 3].astype(np.uint8)).filter(ImageFilter.GaussianBlur(3.2))
    sh = np.roll(np.roll(np.asarray(sh).astype(np.float32), 3, axis=0), 2, axis=1)
    shadow = np.zeros_like(base)
    shadow[..., 3] = sh * 0.33 * (base[..., 3] / 255.0)
    out = over(base, shadow)
    out = over(out, tool)
    # Ngón tay vốn đè lên bút gốc thì phủ lại lên trên dụng cụ
    ti = np.clip(t.astype(int), 0, len(occ) - 1)
    occl = occ[ti] & (np.abs(d) <= tool_half + 1.5) & (t >= 0) & ~removed & (hand[..., 3] > 0) & is_skin(hand[..., :3])
    out = over(out, np.where(occl[..., None], hand, 0))
    img = Image.fromarray(np.clip(out, 0, 255).astype(np.uint8), 'RGBA')
    path = os.path.join(ASSETS, f'hand-{name}-cursor.png')
    img.save(path, optimize=True)
    # Icon cận cảnh cho bảng chọn trong Cài đặt (tay + dụng cụ, không lấy cổ tay/ống tay áo)
    img.crop(ICON_CROP).resize((ICON_SIZE, ICON_SIZE), Image.LANCZOS).save(
        os.path.join(ASSETS, f'hand-{name}-icon.png'), optimize=True)
    return path, img


def main():
    hand = load_hand()
    t, d = axis_coords(hand.shape)
    removed, occ = remove_pen(hand, t, d)
    base = inpaint(hand, removed)
    spans = np.flatnonzero(np.diff(np.r_[0, occ.astype(int), 0])).reshape(-1, 2).tolist()
    print(f'TIP={TIP} removed={int(removed.sum())}px occluded t-spans={spans}')
    for name, (draw, half) in TOOLS.items():
        path, img = build(name, draw, half, hand, base, occ, removed, t, d)
        a = np.asarray(img)[TIP[1], TIP[0], 3]
        print(f'{os.path.relpath(path, ROOT)}  {os.path.getsize(path) // 1024} KB  alpha@tip={a}')
    return 0


if __name__ == '__main__':
    sys.exit(main())
# DM-COPYRIGHT-CORE: DoMiinhMath
