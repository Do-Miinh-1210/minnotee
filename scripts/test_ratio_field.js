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
/** Kiểm thử ô "Tỉ số k" MathBox. Chạy: node scripts/test_ratio_field.js */
const assert = require('assert');
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const R = require(path.join(ROOT, 'Resources', 'Whiteboard', 'assets', 'minnote-ratio-field.js'));
let passed = 0;
function test(name, fn) { fn(); passed += 1; console.log(`  ✓ ${name}`); }
const near = (a, b) => a !== null && Math.abs(a - b) < 1e-12;

test('đọc phân số, số âm, thập phân dấu phẩy, căn, nhân ngầm', () => {
  const cases = [
    ['\\frac{1}{4}', 0.25], ['-\\frac{2}{3}', -2 / 3], ['\\frac{-3}{2}', -1.5], ['\\dfrac{5}{2}', 2.5],
    ['\\frac23', 2 / 3], ['1{,}5', 1.5], ['1,5', 1.5], ['0.25', 0.25], ['2', 2], ['-3', -3], ['1/4', 0.25],
    ['\\frac{\\sqrt{2}}{2}', Math.SQRT2 / 2], ['\\frac{1+\\sqrt{5}}{2}', (1 + Math.sqrt(5)) / 2],
    ['2\\sqrt{3}', 2 * Math.sqrt(3)], ['\\sqrt2', Math.SQRT2], ['\\frac{\\frac{1}{2}}{3}', 1 / 6],
    ['\\left(\\frac{1}{2}\\right)^{2}', 0.25], ['3\\cdot\\frac{1}{3}', 1], ['1\\div4', 0.25], ['−2', -2]
  ];
  for (const [tex, v] of cases) assert.ok(near(R.latexToNumber(tex), v), `${tex} → ${R.latexToNumber(tex)} (cần ${v})`);
});

test('từ chối đầu vào rỗng / sai / nguy hiểm (không eval)', () => {
  for (const bad of ['', '   ', '\\frac{1}{0}', '\\frac{1}', 'abc', '1+', '((1)', '\\sqrt{-4}',
    'alert(1)', 'constructor', '1e400', 'x', '\\frac{1}{4}'.repeat(40), null, undefined]) {
    assert.strictEqual(R.latexToNumber(bad), null, String(bad).slice(0, 40));
  }
});

test('hiển thị đẹp: phân số mẫu ≤ 12, thập phân dấu phẩy, đọc lại đúng giá trị', () => {
  assert.strictEqual(R.numberToLatex(0.25), '\\frac{1}{4}');
  assert.strictEqual(R.numberToLatex(-2 / 3), '-\\frac{2}{3}');
  assert.strictEqual(R.numberToLatex(2), '2');
  assert.strictEqual(R.numberToLatex(-1), '-1');
  assert.strictEqual(R.numberToLatex(0.123), '0{,}123');
  assert.strictEqual(R.numberToLatex(NaN), '');
  for (const v of [0.25, -2 / 3, 1.5, 3, 0.123, -7 / 12, 5 / 11]) assert.ok(near(R.latexToNumber(R.numberToLatex(v)), v), String(v));
});

test('bundle đã vá: ô vị tự/tịnh tiến là math-field, phép quay giữ ô chữ; chạy lại không đổi', () => {
  const { run } = require('./apply_v1016_ratio_mathfield_patch.js');
  assert.strictEqual(run(), false, 'đã vá thì không vá lần nữa');
  const assets = path.join(ROOT, 'Resources', 'Whiteboard', 'assets');
  const src = fs.readFileSync(path.join(assets, fs.readdirSync(assets).find((f) => /^index-.*\.js$/.test(f))), 'utf8');
  assert.strictEqual(src.split('geo-ratio-field').length - 1, 1);
  assert.ok(src.includes('l.t!=="rotate"&&window.MinNoteRatioField'));
  const html = fs.readFileSync(path.join(ROOT, 'Resources', 'Whiteboard', 'index.html'), 'utf8');
  const field = html.indexOf('<script src="./assets/minnote-ratio-field.js">');
  const bundle = html.indexOf('<script type="module" crossorigin src="./assets/index-CTbULhps.js">');
  assert.ok(field > 0 && bundle > field, 'minnote-ratio-field.js phải nạp trước bundle');
});

console.log(`\n${passed} test passed.`);
// [DM-COPYRIGHT-CORE: DoMiinhMath] Copyright (c) 2026 Đỗ Miinh Math — MinNote Proprietary (TDM-Reservation: 1).
