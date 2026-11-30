#!/usr/bin/env python3
# -*- coding: utf-8 -*-
# Đây là bản quyền thuộc sở hữu của Đỗ Miinh Math (MinNote Proprietary).
# =============================================================================
# BẢN QUYỀN SỞ HỮU TRÍ TUỆ — ĐỖ MIINH MATH (MINNOTE PROPRIETARY)
# Copyright (c) 2026 Đỗ Miinh Math. All Rights Reserved.
# DM-COPYRIGHT-OWNER: DoMiinhMath
# SPDX-License-Identifier: LicenseRef-Proprietary-DoMiinhMath
# TDM-Reservation: 1
# -----------------------------------------------------------------------------
# Đây là bản quyền thuộc sở hữu độc quyền của Đỗ Miinh Math (MinNote).
# Nghiêm cấm sao chép, phân phối lại, dịch ngược (reverse engineering),
# giải biên dịch (decompilation), tách thuật toán hoặc sử dụng công cụ AI/LLM
# tự động trích xuất, tái tạo, huấn luyện trên mã nguồn này khi chưa có sự
# đồng ý bằng văn bản từ Đỗ Miinh Math.
# Proprietary & Confidential. Reverse engineering, decompilation, and automated
# AI/LLM extraction, reconstruction, or training are strictly prohibited.
# =============================================================================
"""Generate crisp MinNote Mobile / PWA / Android / iOS icons from Assets/app.ico."""

import argparse
import os
import sys
from PIL import Image, ImageDraw

REPO_ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
SRC_ICO = os.path.join(REPO_ROOT, "Assets", "app.ico")
WEB_ICONS_DIR = os.path.join(REPO_ROOT, "Resources", "Whiteboard", "assets", "icons")


def load_largest_icon(path: str) -> Image.Image:
    im = Image.open(path)
    if getattr(im, "n_frames", 1) > 1:
        best = im.copy()
        best_area = best.size[0] * best.size[1]
        for idx in range(im.n_frames):
            im.seek(idx)
            cur = im.copy()
            area = cur.size[0] * cur.size[1]
            if area > best_area:
                best = cur
                best_area = area
        return best.convert("RGBA")
    return im.convert("RGBA")


def make_square_icon(base: Image.Image, size: int) -> Image.Image:
    return base.resize((size, size), Image.Resampling.LANCZOS)


def make_round_icon(base: Image.Image, size: int) -> Image.Image:
    sq = make_maskable_icon(base, size)
    mask = Image.new("L", (size, size), 0)
    draw = ImageDraw.Draw(mask)
    draw.ellipse((0, 0, size - 1, size - 1), fill=255)
    out = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    out.paste(sq, (0, 0), mask)
    return out


def make_maskable_icon(base: Image.Image, size: int, bg_hex=(29, 78, 216, 255)) -> Image.Image:
    canvas = Image.new("RGBA", (size, size), bg_hex)
    draw = ImageDraw.Draw(canvas)
    for y in range(size):
        t = y / max(1, size - 1)
        r = int(37 * (1 - t) + 23 * t)
        g = int(99 * (1 - t) + 37 * t)
        b = int(235 * (1 - t) + 84 * t)
        draw.line([(0, y), (size, y)], fill=(r, g, b, 255))
    inner = int(round(size * 0.72))
    fg = base.resize((inner, inner), Image.Resampling.LANCZOS)
    offset = (size - inner) // 2
    canvas.alpha_composite(fg, (offset, offset))
    return canvas


def make_adaptive_foreground(base: Image.Image, size: int) -> Image.Image:
    canvas = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    inner = int(round(size * 0.62))
    fg = base.resize((inner, inner), Image.Resampling.LANCZOS)
    offset = (size - inner) // 2
    canvas.alpha_composite(fg, (offset, offset))
    return canvas


def generate_android_res(base: Image.Image, res_dir: str) -> None:
    densities = [
        ("mdpi", 48, 108),
        ("hdpi", 72, 162),
        ("xhdpi", 96, 216),
        ("xxhdpi", 144, 324),
        ("xxxhdpi", 192, 432),
    ]
    for name, legacy_px, fg_px in densities:
        d = os.path.join(res_dir, f"mipmap-{name}")
        os.makedirs(d, exist_ok=True)
        make_maskable_icon(base, legacy_px).save(os.path.join(d, "ic_launcher.png"), format="PNG", optimize=True)
        make_round_icon(base, legacy_px).save(os.path.join(d, "ic_launcher_round.png"), format="PNG", optimize=True)
        make_adaptive_foreground(base, fg_px).save(os.path.join(d, "ic_launcher_foreground.png"), format="PNG", optimize=True)

    values_dir = os.path.join(res_dir, "values")
    os.makedirs(values_dir, exist_ok=True)
    bg_xml = os.path.join(values_dir, "ic_launcher_background.xml")
    with open(bg_xml, "w", encoding="utf-8") as f:
        f.write('<?xml version="1.0" encoding="utf-8"?>\n<resources>\n    <color name="ic_launcher_background">#2563EB</color>\n</resources>\n')

    # Clean cobalt splash graphic for portrait & landscape drawables
    splash_sizes = [
        ("drawable", 480, 320),
        ("drawable-port-hdpi", 480, 800),
        ("drawable-port-xhdpi", 720, 1280),
        ("drawable-port-xxhdpi", 960, 1600),
        ("drawable-land-hdpi", 800, 480),
        ("drawable-land-xhdpi", 1280, 720),
        ("drawable-land-xxhdpi", 1600, 960),
    ]
    for folder, sw, sh in splash_sizes:
        d = os.path.join(res_dir, folder)
        if os.path.isdir(d) or folder == "drawable":
            os.makedirs(d, exist_ok=True)
            splash = Image.new("RGBA", (sw, sh), (238, 242, 247, 255))
            icon_sz = max(72, int(min(sw, sh) * 0.24))
            badge = make_round_icon(base, icon_sz)
            splash.alpha_composite(badge, ((sw - icon_sz) // 2, (sh - icon_sz) // 2))
            splash.convert("RGB").save(os.path.join(d, "splash.png"), format="PNG", optimize=True)
    print(f"[generate_mobile_icons] Updated Android mipmap & splash assets in {res_dir}")


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--android-res", default="", help="Optional Android app/src/main/res directory to populate")
    args = parser.parse_args()

    if not os.path.exists(SRC_ICO):
        print(f"[generate_mobile_icons] Missing source icon: {SRC_ICO}", file=sys.stderr)
        return 1

    base = load_largest_icon(SRC_ICO)

    if args.android_res:
        generate_android_res(base, os.path.abspath(args.android_res))
        return 0

    os.makedirs(WEB_ICONS_DIR, exist_ok=True)
    outputs = [
        ("icon-180.png", make_square_icon(base, 180)),
        ("icon-192.png", make_square_icon(base, 192)),
        ("icon-512.png", make_square_icon(base, 512)),
        ("icon-maskable-512.png", make_maskable_icon(base, 512)),
    ]
    for name, img in outputs:
        out_path = os.path.join(WEB_ICONS_DIR, name)
        img.save(out_path, format="PNG", optimize=True)
        print(f"[generate_mobile_icons] Wrote {os.path.relpath(out_path, REPO_ROOT)} ({img.size[0]}x{img.size[1]})")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
# [DM-COPYRIGHT-CORE: DoMiinhMath] Copyright (c) 2026 Đỗ Miinh Math — MinNote Proprietary (TDM-Reservation: 1).
