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
 * Idempotent patch v931 — sửa ReferenceError `drawPulseRing is not defined` trong `_teePartial`.
 * Bản vá v85 đổi `drawPulseRing` → `drawPulseOverlay` nhưng sót nhánh `default` (hình `right`, `tick`, …),
 * làm hỏng dựng lại trên bảng và xuất Video/GIF. Chỉ thay đúng 1 lời gọi, không đụng phần khác của bundle.
 * Run: node scripts/apply_v931_pulse_overlay_fix_patch.js
 */
const fs = require('fs');
const path = require('path');

const TARGET = path.join(__dirname, '..', 'Resources', 'Whiteboard', 'assets', 'index-CTbULhps.js');
const TAG = '[v931-pulse]';
const MARKER = '/*__MN_V931_PULSE_OVERLAY_FIX__*/';
const FROM = 'const dtTip=bb?{x:bb.cx,y:bb.cy,dx:1,dy:0}:null;drawPulseRing(dtTip);return dtTip;';
const TO = `const dtTip=bb?{x:bb.cx,y:bb.cy,dx:1,dy:0}:null;${MARKER}drawPulseOverlay();return dtTip;`;

function count(src, s) { return src.split(s).length - 1; }

function run(src) {
  if (src.includes(MARKER)) {
    console.log(`${TAG} already applied.`);
    return src;
  }
  const hits = count(src, FROM);
  if (hits !== 1) throw new Error(`${TAG} expected 1 anchor, found ${hits}.`);
  console.log(`${TAG} patched.`);
  return src.replace(FROM, () => TO);
}

if (require.main === module) {
  const src = fs.readFileSync(TARGET, 'utf8');
  let out;
  try {
    out = run(src);
  } catch (err) {
    console.error(err.message);
    process.exit(1);
  }
  if (out !== src) {
    fs.writeFileSync(TARGET, out, 'utf8');
    console.log(`${TAG} wrote ${path.relative(process.cwd(), TARGET)}`);
  } else {
    console.log(`${TAG} no changes.`);
  }
}

module.exports = { run, MARKER, FROM, TO };
/* [DM-COPYRIGHT-CORE: DoMiinhMath] Copyright (c) 2026 Đỗ Miinh Math — MinNote Proprietary (TDM-Reservation: 1). */
