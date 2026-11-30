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
/**
 * Idempotent patch v1.0.1.1 — Màn hình trình chiếu kiểu PowerPoint (TV/máy chiếu qua HDMI).
 * Bundle đã có sẵn "Máy chiếu: chỉ hiện trang giấy" nhưng chỉ bật khi platform có `projector`.
 * Bản vá cấp `projector` cho platform web từ window.__minnoteProjector (assets/minnote-projector.js, chỉ có
 * trong WebView2), và đổi câu thông báo khi tắt cho đúng hành vi host WPF (tắt = đóng màn hình chiếu riêng).
 * Run: node scripts/apply_v1011_projector_patch.js
 */
const fs = require('fs');
const path = require('path');

const ASSETS = path.join(__dirname, '..', 'Resources', 'Whiteboard', 'assets');
const MARKER = 'projector:window.__minnoteProjector';

const REPLACEMENTS = [
  ['...document.fullscreenEnabled?{toggleFullScreen:',
    '...(window.__minnoteProjector?{projector:window.__minnoteProjector}:{}),...document.fullscreenEnabled?{toggleFullScreen:'],
  ['"Máy chiếu hiện cả màn hình như máy"', '"Đã tắt màn hình chiếu riêng (màn hình phụ dùng bình thường)"'],
  ['"The projector shows the whole screen"', '"Separate projector screen off (second display back to normal)"'],
];

function findBundle() {
  const name = fs.readdirSync(ASSETS).find((f) => /^index-[A-Za-z0-9_-]+\.js$/.test(f));
  if (!name) throw new Error('Không tìm thấy assets/index-*.js');
  return path.join(ASSETS, name);
}

function main() {
  const file = findBundle();
  let src = fs.readFileSync(file, 'utf8');
  if (src.includes(MARKER)) {
    console.log(`[v1011] Đã vá trước đó: ${path.basename(file)}`);
    return;
  }
  for (const [from, to] of REPLACEMENTS) {
    const count = src.split(from).length - 1;
    if (count !== 1) throw new Error(`Mốc vá xuất hiện ${count} lần (cần đúng 1): ${from}`);
    src = src.replace(from, to);
  }
  fs.writeFileSync(file, src);
  console.log(`[v1011] Đã vá projector cho ${path.basename(file)}`);
}

try {
  main();
} catch (e) {
  console.error('[v1011] Lỗi:', e.message);
  process.exit(1);
}
// [DM-COPYRIGHT-CORE: DoMiinhMath] Copyright (c) 2026 Đỗ Miinh Math — MinNote Proprietary (TDM-Reservation: 1).
