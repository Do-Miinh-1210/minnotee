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
 * Kiểm thử bản vá v931: nhánh `default` của `_teePartial` gọi `drawPulseRing` (không tồn tại)
 * → dựng lại / xuất video hình có góc vuông (`right`) hoặc vạch bằng nhau (`tick`) bị ReferenceError.
 * Chạy thật `_teePartial` tách từ bundle trong vm (hàm phụ trợ được thay bằng stub).
 * Run: node scripts/test_v931_pulse_overlay_fix.js
 */
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const BUNDLE = path.join(__dirname, '..', 'Resources', 'Whiteboard', 'assets', 'index-CTbULhps.js');
const { run: patchBundle, MARKER, FROM, TO } = require('./apply_v931_pulse_overlay_fix_patch.js');

const SHAPES = [
  { kind: 'tick', pts: ['a', 'b'], color: '#1d4ed8', width: 2, n: 1 },
  { kind: 'right', pts: ['a', 'b', 'c'], color: '#1a1a1a', width: 1.8 },
];
const CASES = [['pulse', 0.5], ['pulse', 0.85], ['draw', 0.5], ['glow', 0.6]];
let passed = 0;

function test(name, fn) {
  fn();
  passed += 1;
  console.log(`  ✓ ${name}`);
}

function extractTee(src) {
  const start = src.indexOf('function _teePartial(');
  const end = src.indexOf('}function _drawInterGuideLine', start);
  assert.ok(start >= 0 && end > start, 'Không tìm thấy _teePartial trong bundle.');
  return src.slice(start, end + 1);
}

/** Canvas giả: mọi phương thức là no-op, mọi thuộc tính ghi được. */
function fakeCtx() {
  return new Proxy({}, {
    get: (o, k) => (k in o ? o[k] : () => undefined),
    set: (o, k, v) => { o[k] = v; return true; },
  });
}

/** Chạy _teePartial; tên tự do lạ → stub, trừ `drawPulseRing` (phải lỗi nếu còn bị gọi). */
function runTee(fnSrc, shape, effect, rawP) {
  const ctx = vm.createContext({ __args: null, __result: undefined });
  const builtins = new Set(vm.runInContext('Object.getOwnPropertyNames(globalThis)', ctx));
  const env = new Proxy({}, {
    has: (_, k) => typeof k === 'string' && k !== 'drawPulseRing' && !builtins.has(k),
    get: (_, k) => {
      if (typeof k === 'symbol') return undefined;
      if (k === 'window') return {};
      return () => undefined;
    },
  });
  ctx.__env = env;
  ctx.__args = {
    e: fakeCtx(),
    t: shape,
    n: new Map([['a', { x: 0, y: 0 }], ['b', { x: 40, y: 0 }], ['c', { x: 40, y: 40 }]]),
    p: rawP,
    fx: { effect, rawP },
  };
  vm.runInContext(
    `with(__env){${fnSrc}\n__result=_teePartial(__args.e,__args.t,__args.n,__args.p,false,__args.fx);}`,
    ctx,
  );
  return ctx.__result;
}

const bundle = fs.readFileSync(BUNDLE, 'utf8');

test('bundle đã có marker v931 đúng 1 lần', () => {
  assert.strictEqual(bundle.split(MARKER).length - 1, 1);
});

test('bundle không còn gọi drawPulseRing', () => {
  assert.strictEqual(bundle.includes('drawPulseRing'), false);
});

test('vá lại lần 2 không đổi gì (idempotent)', () => {
  assert.strictEqual(patchBundle(bundle), bundle);
});

test('bản chưa vá → vá được đúng 1 chỗ', () => {
  const unpatched = bundle.replace(TO, FROM);
  assert.notStrictEqual(unpatched, bundle);
  assert.strictEqual(patchBundle(unpatched), bundle);
});

const patchedTee = extractTee(bundle);
const unpatchedTee = patchedTee.replace(TO, FROM);

test('bộ kiểm thử bắt được lỗi cũ (bản chưa vá ném ReferenceError)', () => {
  assert.throws(() => runTee(unpatchedTee, SHAPES[0], 'pulse', 0.85), /drawPulseRing is not defined/);
});

for (const shape of SHAPES) {
  for (const [effect, rawP] of CASES) {
    test(`_teePartial ${shape.kind} • ${effect} @${rawP} không lỗi`, () => {
      assert.doesNotThrow(() => runTee(patchedTee, shape, effect, rawP));
    });
  }
}

console.log(`\n${passed} assertions passed.`);
/* [DM-COPYRIGHT-CORE: DoMiinhMath] Copyright (c) 2026 Đỗ Miinh Math — MinNote Proprietary (TDM-Reservation: 1). */
