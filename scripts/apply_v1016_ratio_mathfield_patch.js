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
 * Idempotent patch v1.0.1.6 — ô "Tỉ số k" (phép vị tự / tịnh tiến k·AB) thành MathBox phân số.
 * Thay <input type=text> bằng <math-field> (MathLive) do assets/minnote-ratio-field.js điều khiển,
 * chỉ khi MathLive + module có mặt; không có thì giữ ô chữ cũ. Phép quay (độ) giữ nguyên ô chữ.
 * Run: node scripts/apply_v1016_ratio_mathfield_patch.js
 */
const fs = require('fs');
const path = require('path');

const ASSETS = path.join(__dirname, '..', 'Resources', 'Whiteboard', 'assets');
const MARKER = 'geo-ratio-field';
const ANCHOR = 'h.jsx("input",{type:"text",spellCheck:!1,autoComplete:"off",value:C1??(l.t==="rotate"';
const FIELD =
  'l.t!=="rotate"&&window.MinNoteRatioField&&window.customElements&&window.customElements.get("math-field")?' +
  'h.jsx("math-field",{class:"geo-ratio-field","aria-label":l.t==="translate"?n.geoShift:n.geoRatio,' +
  'ref:A=>{A&&window.MinNoteRatioField.bind(A,{value:l.t==="translate"?mf:ov,onValue:W=>{' +
  'l.t==="translate"?(xx(W),ht({geoShift:W}),s.current.geoShift=W):(wx(W),ht({geoRatio:W}),s.current.geoRatio=W)}})}},' +
  '"mf-"+l.t):';

function findBundle() {
  const name = fs.readdirSync(ASSETS).find((f) => /^index-[A-Za-z0-9_-]+\.js$/.test(f));
  if (!name) throw new Error('Không tìm thấy assets/index-*.js');
  return path.join(ASSETS, name);
}

function run() {
  const file = findBundle();
  let src = fs.readFileSync(file, 'utf8');
  if (src.includes(MARKER)) {
    console.log(`[v1016] Đã vá trước đó: ${path.basename(file)}`);
    return false;
  }
  const count = src.split(ANCHOR).length - 1;
  if (count !== 1) throw new Error(`Mốc vá xuất hiện ${count} lần (cần đúng 1)`);
  src = src.replace(ANCHOR, FIELD + ANCHOR);
  fs.writeFileSync(file, src);
  console.log(`[v1016] Đã vá ô Tỉ số k thành MathBox cho ${path.basename(file)}`);
  return true;
}

if (require.main === module) {
  try {
    run();
  } catch (e) {
    console.error('[v1016] Lỗi:', e.message);
    process.exit(1);
  }
}

module.exports = { run };
// [DM-COPYRIGHT-CORE: DoMiinhMath] Copyright (c) 2026 Đỗ Miinh Math — MinNote Proprietary (TDM-Reservation: 1).
