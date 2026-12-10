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
/** Kiểm thử công cụ Quy tròn số gần đúng (Mode D — Casio fx-580VN X).
 *  Chạy: node scripts/test_calc_rounding.js
 */
'use strict';

const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const ROOT = path.join(__dirname, '..');
const enginePath = path.join(ROOT, 'Resources', 'Whiteboard', 'assets', 'casio-calc-engine.js');
const engineCode = fs.readFileSync(enginePath, 'utf8');

// Boot Casio engine inside an isolated VM sandbox with minimal React/JSX stubs
const sandbox = {
  window: {},
  document: {},
  localStorage: { getItem: () => null, setItem: () => {} },
  console,
  setTimeout,
  clearTimeout,
  Date,
  Math,
  Number,
  BigInt,
  JSON,
  Array,
  Object,
  String,
  Boolean,
  Set,
  Map,
  RegExp,
  Error
};
sandbox.window = sandbox;
sandbox.globalThis = sandbox;

vm.runInNewContext(engineCode, sandbox, { filename: 'casio-calc-engine.js' });

const reactStub = { useState: () => [0, () => {}], useRef: () => ({ current: null }), useEffect: () => {}, useLayoutEffect: () => {} };
const jsxStub = { jsx: () => null, jsxs: () => null, Fragment: 'Fragment' };
sandbox.initCasioEngine(reactStub, jsxStub);

const { Machine, Rounding } = sandbox.CasioCalc;
assert.ok(Machine && Rounding, 'CasioCalc.Machine và CasioCalc.Rounding phải được khởi tạo');

let passed = 0;
function test(name, fn) {
  fn();
  passed += 1;
  console.log(`  ✓ ${name}`);
}

function tokensToText(tokens, setup = { comma: false, sep: false }) {
  if (!Array.isArray(tokens)) return '';
  return tokens.map(tok => {
    if (tok.k === 't') {
      const t = tok.t;
      if (t.startsWith('t:')) return t.slice(2);
      if (t === 'neg') return '-';
      if (t === '.') return setup.comma ? ',' : '.';
      if (t === 'sep') return setup.comma ? '.' : ',';
      return t;
    }
    if (tok.k === 'pow') return '^(' + tokensToText(tok.s[0], setup) + ')';
    if (tok.k === 'frac') return '(' + tokensToText(tok.s[0], setup) + ')/(' + tokensToText(tok.s[1], setup) + ')';
    if (tok.k === 'e10') return '×10^(' + tokensToText(tok.s[0], setup) + ')';
    if (tok.k === 'sqrt') return '√(' + tokensToText(tok.s[0], setup) + ')';
    return '';
  }).join('');
}

function typeKeys(m, keys) {
  for (const k of keys) m.press(k);
}

function typeNumStr(m, str) {
  for (const ch of str) {
    if (ch === '-') m.press('neg');
    else m.press(ch);
  }
}

console.log('=== Kiểm thử Mode D: Quy tròn số gần đúng (Casio fx-580VN X) ===');

test('1. Tìm hàng quy tròn k theo độ chính xác d (10^(k-1) ≤ d < 10^k)', () => {
  const m = new Machine();
  const evalNum = s => {
    m.setMode('calc');
    typeNumStr(m, s);
    m.press('=');
    return m.ans.re;
  };
  const cases = [
    ['200', 3],         // Ví dụ 5: d = 200 -> hàng nghìn (10^3)
    ['0.01', -1],       // Ví dụ 4b: d = 0.01 -> hàng phần chục (10^-1)
    ['150', 3],         // SGK: d = 150 -> hàng nghìn
    ['16', 2],          // SGK: d = 16 -> hàng trăm
    ['0.056', -1],      // SGK: d = 0.056 -> hàng phần chục
    ['0.002', -2],      // SGK: d = 0.002 -> hàng phần trăm
    ['100', 3],         // Đúng lũy thừa 10: d = 100 -> hàng nghìn
    ['10', 2],          // d = 10 -> hàng trăm
    ['1', 1],           // d = 1 -> hàng chục
    ['0.1', 0],         // d = 0.1 -> hàng đơn vị
    ['0.5', 0],         // Ví dụ 4a: d = 0.5 -> hàng đơn vị
    ['0.001', -2],      // d = 0.001 -> hàng phần trăm
    ['0.0009999', -3],  // d < 10^-3 -> hàng phần nghìn
    ['0.0001', -3]      // d = 10^-4 -> hàng phần nghìn
  ];
  for (const [dStr, expectedK] of cases) {
    const got = Rounding.placeFromD(evalNum(dStr));
    assert.strictEqual(got, expectedK, `d=${dStr}: mong đợi k=${expectedK}, nhận được ${got}`);
  }
});

test('2. Quy tròn chính xác (nửa làm tròn ra xa 0, không lỗi float nhị phân)', () => {
  const m = new Machine();
  const evalNum = s => {
    m.setMode('calc');
    typeNumStr(m, s);
    m.press('=');
    return m.ans.re;
  };
  const cases = [
    ['581268', 3, '581000'],    // Ví dụ 5
    ['2.53', -1, '2.5'],        // Ví dụ 4b
    ['2359.3', 1, '2360'],      // Ví dụ 4a
    ['18.693', -2, '18.69'],    // Ví dụ 4a
    ['5.5', 0, '6'],            // Ví dụ 4a (biên 5,5)
    ['6.499', 0, '6'],          // Ví dụ 4a
    ['37975421', 3, '37975000'],
    ['17658', 2, '17700'],
    ['15.318', -1, '15.3'],
    ['-3.4126', -2, '-3.41'],
    ['-2.35', -1, '-2.4'],      // Số âm nửa làm tròn ra xa 0
    ['-5.5', 0, '-6'],          // Số âm .5 -> -6
    ['-0.04', -1, '0'],         // Không tạo -0
    ['1.005', -2, '1.01'],      // Bẫy float IEEE-754 (.toFixed(2) sai thành 1.00)
    ['2.675', -2, '2.68'],      // Bẫy float IEEE-754
    ['35.855', -2, '35.86'],    // Bẫy float IEEE-754
    ['999.6', 0, '1000'],       // Nhớ qua chữ số 9
    ['19.996', -2, '20']        // Nhớ phần thập phân qua 9
  ];
  for (const [aStr, k, expected] of cases) {
    const res = Rounding.roundToPlace(evalNum(aStr), k);
    const actual = Rounding.fracToDecStr(res.frac);
    assert.strictEqual(actual, expected, `round(${aStr}, 10^${k}): mong đợi ${expected}, nhận được ${actual}`);
  }
});

test('3. MENU có mục D: Quy tròn (phím sin/D) và điều hướng lưới 4 cột chuẩn', () => {
  const m = new Machine();
  m.press('menu');
  const v0 = m.view();
  assert.strictEqual(v0.k, 'menu');
  assert.strictEqual(v0.items.length, 13);
  assert.strictEqual(v0.items[12], '@modeRound');
  assert.strictEqual(m.status().down, true, 'MENU ban đầu phải bật mũi tên ▼');

  // Kiểm tra di chuyển cột 0: 0 -> 4 -> 8 -> 12 -> 0
  m.press('down'); assert.strictEqual(m.view().sel, 4);
  m.press('down'); assert.strictEqual(m.view().sel, 8);
  m.press('down'); assert.strictEqual(m.view().sel, 12);
  assert.strictEqual(m.status().up, true);
  assert.strictEqual(m.status().down, false);
  m.press('down'); assert.strictEqual(m.view().sel, 0);
  m.press('up'); assert.strictEqual(m.view().sel, 12);

  // Kiểm tra cột 1: 1 -> 5 -> 9 -> 1
  m.press('right'); // 12 -> 0
  m.press('right'); // 0 -> 1
  assert.strictEqual(m.view().sel, 1);
  m.press('down'); assert.strictEqual(m.view().sel, 5);
  m.press('down'); assert.strictEqual(m.view().sel, 9);
  m.press('down'); assert.strictEqual(m.view().sel, 1);

  // Nhấn phím sin (D) vào thẳng Mode D: Quy tròn
  m.press('sin');
  assert.strictEqual(m.mode, 'round');
  assert.strictEqual(m.status().mode, 'Rnd');
  assert.strictEqual(m.view().title, '@roundMenuTitle');
  assert.strictEqual(m.view().items.length, 4);
});

test('4. Công cụ 1 (Theo độ chính xác d): Ví dụ 5 & Ví dụ 4b, Ans, STO, S⇔D, AC', () => {
  const m = new Machine();
  typeKeys(m, ['menu', 'sin', '1']);
  assert.strictEqual(m.view().k, 'form');
  assert.strictEqual(m.view().title, '@roundByDTitle');

  // Ví dụ 5: a = 581268, d = 200
  typeNumStr(m, '581268'); m.press('=');
  typeNumStr(m, '200'); m.press('=');
  m.press('='); // Tính kết quả

  const res5 = m.view();
  assert.strictEqual(res5.k, 'list');
  assert.strictEqual(tokensToText(res5.lines[0].value), '581000');
  assert.strictEqual(tokensToText(res5.lines[1].value), 'Nghìn (10^(3))');
  assert.strictEqual(tokensToText(res5.lines[2].value), '[581068; 581468]');
  assert.strictEqual(tokensToText(res5.lines[3].value), '500');
  assert.strictEqual(tokensToText(res5.lines[4].value), '268');
  assert.strictEqual(tokensToText(res5.lines[5].value), '468');
  assert.strictEqual(m.ans.re.v, 581000);

  // STO -> A lưu số quy tròn
  m.press('sto');
  m.press('neg'); // A
  assert.strictEqual(m.vars.A.re.v, 581000);

  // AC quay về form (giữ lại giá trị để sửa nhanh) -> Ví dụ 4b: a = 2.53, d = 0.01
  m.press('ac');
  assert.strictEqual(m.view().k, 'form');
  m.press('up'); // về dòng a=
  typeNumStr(m, '2.53'); m.press('=');
  typeNumStr(m, '0.01'); m.press('=');
  m.press('=');

  const res4b = m.view();
  assert.strictEqual(tokensToText(res4b.lines[0].value), '2.5');
  assert.strictEqual(tokensToText(res4b.lines[1].value), 'Phần chục (10^(-1))');
  assert.strictEqual(tokensToText(res4b.lines[2].value), '[2.52; 2.54]');
  assert.strictEqual(tokensToText(res4b.lines[3].value), '0.05');
  assert.strictEqual(tokensToText(res4b.lines[4].value), '0.03');
  assert.strictEqual(tokensToText(res4b.lines[5].value), '0.04');

  // S⇔D đổi qua lại giữa 2.5 và phân số 5/2
  m.press('sd');
  assert.strictEqual(tokensToText(m.view().lines[0].value), '(5)/(2)');
  m.press('sd');
  assert.strictEqual(tokensToText(m.view().lines[0].value), '2.5');

  // Kiểm tra lỗi d = 0 -> thông báo @err_math
  m.press('ac');
  typeNumStr(m, '0'); m.press('=');
  m.press('=');
  assert.strictEqual(m.view().k, 'message');
  assert.strictEqual(m.view().lines[0], '@err_math');
});

test('5. Công cụ 2 (Đến hàng cho trước): Ví dụ 4a, phím ◀▶, nhập k, chọn qua OPTN', () => {
  const m = new Machine();
  typeKeys(m, ['menu', 'sin', '2']);
  // 2359.3 đến hàng chục (nhấn ▶ 1 lần từ Đơn vị -> Chục)
  typeNumStr(m, '2359.3'); m.press('=');
  m.press('right');
  assert.strictEqual(tokensToText(m.view().rows[1].value), '◀ Chục (10^(1)) ▶');
  m.press('=');

  const res1 = m.view();
  assert.strictEqual(tokensToText(res1.lines[0].value), '2360');
  assert.strictEqual(tokensToText(res1.lines[1].value), 'Chục (10^(1))');
  assert.strictEqual(tokensToText(res1.lines[2].value), '5');
  assert.strictEqual(tokensToText(res1.lines[3].value), '0.7');
  assert.strictEqual(tokensToText(res1.lines[4].value), '[2355; 2365)');

  // 18.693 đến hàng phần trăm (nhập trực tiếp -2)
  m.press('ac');
  m.press('up');
  typeNumStr(m, '18.693'); m.press('=');
  typeNumStr(m, '-2'); m.press('=');
  m.press('=');

  const res2 = m.view();
  assert.strictEqual(tokensToText(res2.lines[0].value), '18.69');
  assert.strictEqual(tokensToText(res2.lines[1].value), 'Phần trăm (10^(-2))');
  assert.strictEqual(tokensToText(res2.lines[2].value), '0.005');
  assert.strictEqual(tokensToText(res2.lines[3].value), '0.003');
  assert.strictEqual(tokensToText(res2.lines[4].value), '[18.685; 18.695)');

  // Chọn hàng qua OPTN (mục 3: Phần nghìn 10^-3) với √2
  m.press('ac');
  m.press('up');
  typeKeys(m, ['sqrt', '2', '=']);
  m.press('optn');
  assert.strictEqual(m.view().title, '@roundPickPlace');
  m.press('3'); // Phần nghìn (10^-3)
  assert.strictEqual(tokensToText(m.view().rows[1].value), '◀ Phần nghìn (10^(-3)) ▶');
  m.press('=');
  assert.strictEqual(tokensToText(m.view().lines[0].value), '1.414');

  // Số âm -5.5 làm tròn đến hàng đơn vị -> -6, miền (-6.5; -5.5]
  m.press('ac');
  m.press('up');
  typeNumStr(m, '-5.5'); m.press('=');
  typeNumStr(m, '0'); m.press('=');
  m.press('=');
  assert.strictEqual(tokensToText(m.view().lines[0].value), '-6');
  assert.strictEqual(tokensToText(m.view().lines[4].value), '(-6.5; -5.5]');
});

test('6. Công cụ 3 (Từ đoạn [L; R] → a ± d): Ví dụ 4a & 4b + biên lỗi', () => {
  const m = new Machine();
  typeKeys(m, ['menu', 'sin', '3']);
  typeNumStr(m, '5.5'); m.press('=');
  typeNumStr(m, '6.5'); m.press('=');
  m.press('=');

  const res = m.view();
  assert.strictEqual(tokensToText(res.lines[0].value), '6');
  assert.strictEqual(tokensToText(res.lines[1].value), 'Đơn vị (10^(0))');
  assert.strictEqual(tokensToText(res.lines[2].value), '6');
  assert.strictEqual(tokensToText(res.lines[3].value), '0.5');
  assert.strictEqual(tokensToText(res.lines[4].value), '0.5');
  assert.strictEqual(tokensToText(res.lines[5].value), '0');

  // L = 2.52, R = 2.54 -> a = 2.53, d = 0.01, a' = 2.5
  m.press('ac');
  m.press('up');
  typeNumStr(m, '2.52'); m.press('=');
  typeNumStr(m, '2.54'); m.press('=');
  m.press('=');
  const res2 = m.view();
  assert.strictEqual(tokensToText(res2.lines[0].value), '2.5');
  assert.strictEqual(tokensToText(res2.lines[1].value), 'Phần chục (10^(-1))');
  assert.strictEqual(tokensToText(res2.lines[2].value), '2.53');
  assert.strictEqual(tokensToText(res2.lines[3].value), '0.01');

  // L > R -> @err_math
  m.press('ac');
  m.press('up');
  typeNumStr(m, '10'); m.press('=');
  typeNumStr(m, '5'); m.press('=');
  m.press('=');
  assert.strictEqual(m.view().k, 'message');
  assert.strictEqual(m.view().lines[0], '@err_math');
});

test('7. Công cụ 4 (Sai số ā và a): π vs 3.14 & phân số', () => {
  const m = new Machine();
  typeKeys(m, ['menu', 'sin', '4']);
  typeKeys(m, ['shift', 'exp', '=']); // π
  typeNumStr(m, '3.14'); m.press('=');
  m.press('=');

  const res = m.view();
  assert.strictEqual(res.k, 'list');
  const deltaText = tokensToText(res.lines[0].value);
  assert.ok(deltaText.startsWith('0.00159265'), `Δa không đúng: ${deltaText}`);
  const pctText = tokensToText(res.lines[1].value);
  assert.ok(pctText.startsWith('0.0507') && pctText.endsWith('%'), `δa(%) không đúng: ${pctText}`);
  assert.strictEqual(tokensToText(res.lines[3].value), 'Phần trăm (10^(-2))');
  assert.strictEqual(tokensToText(res.lines[4].value), '3.14');
});

test('8. Tương thích dấu phẩy thập phân (comma), tách nhóm chữ số (sep) và save/load', () => {
  const m = new Machine();
  m.setup.comma = true;
  m.setup.sep = true;
  typeKeys(m, ['menu', 'sin', '1']);
  typeNumStr(m, '2359.3'); m.press('=');
  typeNumStr(m, '5'); m.press('=');
  m.press('=');
  const res = m.view();
  assert.strictEqual(tokensToText(res.lines[0].value, m.setup), '2.360');
  assert.strictEqual(tokensToText(res.lines[2].value, m.setup), '[2.354,3; 2.364,3]');

  // Lưu và nạp lại trạng thái máy tính ở chế độ round
  const snap = m.save();
  assert.strictEqual(snap.mode, 'round');
  const m2 = new Machine();
  m2.load(snap);
  assert.strictEqual(m2.mode, 'round');
  assert.strictEqual(m2.view().title, '@roundMenuTitle');
});

console.log(`\nTất cả ${passed}/${passed} bài kiểm thử Quy tròn số gần đúng đều ĐẠT!`);
/* [DM-COPYRIGHT-CORE: DoMiinhMath] Copyright (c) 2026 Đỗ Miinh Math — MinNote Proprietary (TDM-Reservation: 1). */
