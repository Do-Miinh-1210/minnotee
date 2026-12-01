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
/** Kiểm thử luật "đóng băng TV khi menu/bảng công cụ đè vùng viết". Chạy: node scripts/test_projector_freeze.js */
const assert = require('assert');
const path = require('path');

const P = require(path.join(__dirname, '..', 'Resources', 'Whiteboard', 'assets', 'minnote-projector.js'));
let passed = 0;
function test(name, fn) { fn(); passed += 1; console.log(`  ✓ ${name}`); }

const BOARD = 1800 * 900;
const clear = { bg: 'rgba(0, 0, 0, 0)', bgImage: 'none', backdrop: 'none' };

test('màu nền: trong suốt ⇒ không thấy; trắng / mờ một phần ⇒ thấy', () => {
  for (const c of ['transparent', 'rgba(0, 0, 0, 0)', 'rgb(0 0 0 / 0)', '', null]) assert.strictEqual(P.visibleColor(c), false, String(c));
  for (const c of ['rgb(255, 255, 255)', 'rgba(15, 23, 42, 0.45)', 'rgb(0 0 0 / 0.5)', 'white']) assert.strictEqual(P.visibleColor(c), true, c);
});

test('menu MinNote Studio / bảng Hình học (nền trắng, lớn) ⇒ đóng băng', () => {
  assert.ok(P.chainNeedsFreeze([{ ...clear, w: 40, h: 30, bg: 'rgb(37, 99, 235)' }, { ...clear, w: 380, h: 900, bg: 'rgb(255, 255, 255)' }], BOARD));
  assert.ok(P.chainNeedsFreeze([{ ...clear, w: 1150, h: 830, bg: 'rgb(255, 255, 255)' }], BOARD));
});

test('hộp thoại có nền mờ / kính mờ ⇒ đóng băng', () => {
  assert.ok(P.chainNeedsFreeze([{ ...clear, w: 1800, h: 900, bg: 'rgba(15, 23, 42, 0.45)' }], BOARD));
  assert.ok(P.chainNeedsFreeze([{ ...clear, w: 600, h: 400, backdrop: 'blur(10px)' }], BOARD));
});

test('lớp chứa trong suốt (float-layer) + thanh bút nhỏ ⇒ KHÔNG đóng băng (vẫn chiếu trực tiếp)', () => {
  assert.ok(!P.chainNeedsFreeze([
    { ...clear, w: 36, h: 36, bg: 'rgb(37, 99, 235)' },
    { ...clear, w: 700, h: 44, bg: 'rgb(255, 255, 255)' },
    { ...clear, w: 1780, h: 880 }
  ], BOARD));
  assert.ok(!P.chainNeedsFreeze([], BOARD));
  assert.ok(!P.chainNeedsFreeze([{ ...clear, w: 1400, h: 44, bg: 'rgb(255, 255, 255)' }], 900 * 650), 'thanh dài nhưng mỏng ⇒ để cắt mép');
  assert.ok(BOARD * P.FREEZE_MIN > 700 * 44, 'ngưỡng 3% lớn hơn một thanh công cụ');
});

console.log(`\n${passed} test passed.`);
// [DM-COPYRIGHT-CORE: DoMiinhMath] Copyright (c) 2026 Đỗ Miinh Math — MinNote Proprietary (TDM-Reservation: 1).
