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
 * Idempotent patch v0.1.0.20 — thêm ô "Bản quyền" vào cuối lưới Cài đặt.
 * React chỉ tạo <section class="mn-lic-settings">; nội dung (đếm ngược, Gia hạn, khóa)
 * do assets/minnote-license-settings.js vẽ. Không có module đó (Windows WPF) thì không hiện gì.
 * Run: node scripts/apply_v10120_license_settings_patch.js
 */
const fs = require('fs');
const path = require('path');

const ASSETS = path.join(__dirname, '..', 'Resources', 'Whiteboard', 'assets');
const MARKER = 'className:"mn-lic-settings"';
// cuối ô "Thư mục video" → đóng hàng nút, đóng Fragment, đóng <section>; ]}) tiếp theo đóng .settings-grid
const ANCHOR_HEAD = '"Cài đặt quay & lưu trữ..."})]})]})]})';
const ANCHOR_TAIL = ']}),h.jsxs("footer",{className:"dialog-actions"';
const SECTION =
  ',window.__minnoteLicenseSettings&&h.jsx("section",{' + MARKER + ',' +
  'ref:_mnl=>{_mnl&&window.__minnoteLicenseSettings.mount(_mnl)}})';

function isPatched(src) {
  return src.includes(MARKER);
}

function transform(src) {
  if (isPatched(src)) return src;
  const anchor = ANCHOR_HEAD + ANCHOR_TAIL;
  const count = src.split(anchor).length - 1;
  if (count !== 1) throw new Error(`Mốc vá Cài đặt xuất hiện ${count} lần (cần đúng 1)`);
  return src.replace(anchor, ANCHOR_HEAD + SECTION + ANCHOR_TAIL);
}

function findBundle() {
  const name = fs.readdirSync(ASSETS).find((f) => /^index-[A-Za-z0-9_-]+\.js$/.test(f));
  if (!name) throw new Error('Không tìm thấy assets/index-*.js');
  return path.join(ASSETS, name);
}

function run() {
  const file = findBundle();
  const src = fs.readFileSync(file, 'utf8');
  const out = transform(src);
  if (out === src) {
    console.log(`[v10120] Đã có mục Bản quyền trong Cài đặt: ${path.basename(file)}`);
    return false;
  }
  fs.writeFileSync(file, out);
  console.log(`[v10120] Đã thêm mục Bản quyền vào Cài đặt: ${path.basename(file)}`);
  return true;
}

if (require.main === module) {
  try {
    run();
  } catch (e) {
    console.error('[v10120] Lỗi:', e.message);
    process.exit(1);
  }
}

module.exports = { run, transform, isPatched };
// [DM-COPYRIGHT-CORE: DoMiinhMath] Copyright (c) 2026 Đỗ Miinh Math — MinNote Proprietary (TDM-Reservation: 1).
