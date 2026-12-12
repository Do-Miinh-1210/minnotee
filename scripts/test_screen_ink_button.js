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
/** Kiểm thử nút "Vẽ lên toàn màn hình" (bản vá bundle + cầu nối WebView2). Chạy: node scripts/test_screen_ink_button.js */
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const vm = require('vm');
const { execFileSync } = require('child_process');

const ASSETS = path.join(__dirname, '..', 'Resources', 'Whiteboard', 'assets');
const patch = require('./apply_screen_ink_button_patch.js');

let passed = 0;
function test(name, fn) { fn(); passed += 1; console.log(`  ✓ ${name}`); }
function count(s, needle) { return s.split(needle).length - 1; }

const bundleFile = path.join(ASSETS, fs.readdirSync(ASSETS).find((f) => /^index-[A-Za-z0-9_-]+\.js$/.test(f)));
const bundle = fs.readFileSync(bundleFile, 'utf8');
const out = patch.transform(bundle);

test('bản vá thêm đúng 1 biểu tượng, 2 nhãn (Việt / Anh) và 1 nút', () => {
  assert.ok(patch.isPatched(out));
  assert.strictEqual(count(out, 'screenInk:()=>h.jsxs(Te,'), 1, 'biểu tượng');
  assert.strictEqual(count(out, 'screenInk:"Vẽ lên toàn màn hình (Ctrl+Shift+D)"'), 1, 'nhãn tiếng Việt');
  assert.strictEqual(count(out, 'screenInk:"Draw on the whole screen (Ctrl+Shift+D)"'), 1, 'nhãn tiếng Anh');
  assert.strictEqual(count(out, 'title:n.screenInk'), 1, 'nút trên thanh công cụ');
});

test('nút máy chiếu cũ giữ nguyên; nút mới chỉ hiện khi có host Windows', () => {
  assert.strictEqual(count(out, 'h.jsx(zt,{title:n.projectorPage,on:ru,onClick:np,children:h.jsx(oe.projectorPage,{})})'), 1);
  assert.ok(out.includes('e.projector&&window.__minnoteScreenInk&&window.__minnoteScreenInk.available&&h.jsx(zt,{title:n.screenInk'));
});

test('chạy lại không đổi gì (idempotent)', () => {
  assert.strictEqual(patch.transform(out), out);
});

test('bundle sau vá vẫn đúng cú pháp (node --check)', () => {
  const tmp = path.join(os.tmpdir(), `mn-screenink-${process.pid}.mjs`);
  fs.writeFileSync(tmp, out);
  try {
    execFileSync(process.execPath, ['--check', tmp], { stdio: 'pipe' });
  } finally {
    fs.unlinkSync(tmp);
  }
});

test('mốc vá thiếu ⇒ báo lỗi, không ghi bậy', () => {
  assert.throws(() => patch.transform('var x=1;'), /Mốc/);
});

/** Nạp minnote-projector.js trong sandbox có (hoặc không có) WebView2 host giả. */
function loadBridge(withHost) {
  const posted = [];
  const noop = () => {};
  const el = { addEventListener: noop, removeEventListener: noop, querySelectorAll: () => [], getBoundingClientRect: () => ({}) };
  const window = {
    chrome: withHost ? { webview: { postMessage: (m) => posted.push(m), addEventListener: noop } } : undefined,
    addEventListener: noop,
    removeEventListener: noop,
    innerWidth: 1600,
    innerHeight: 900,
    devicePixelRatio: 1
  };
  const document = Object.assign({ documentElement: el, body: el, querySelector: () => null, elementsFromPoint: () => [] }, el);
  const ctx = { window, document, console, setTimeout, clearTimeout, setInterval, clearInterval, getComputedStyle: () => ({}) };
  window.window = window;
  vm.runInNewContext(fs.readFileSync(path.join(ASSETS, 'minnote-projector.js'), 'utf8'), ctx);
  return { api: window.__minnoteScreenInk, posted };
}

test('cầu nối: có host ⇒ toggle() gửi SCREEN_INK_TOGGLE', () => {
  const { api, posted } = loadBridge(true);
  assert.ok(api && api.available === true);
  assert.strictEqual(api.toggle(), true);
  assert.deepStrictEqual(JSON.parse(JSON.stringify(posted)), [{ type: 'SCREEN_INK_TOGGLE' }]);
  assert.ok(Object.isFrozen(api));
});

test('cầu nối: không có host (web / iPad) ⇒ không gửi gì', () => {
  const { api, posted } = loadBridge(false);
  assert.strictEqual(api.available, false);
  assert.strictEqual(api.toggle(), false);
  assert.strictEqual(posted.length, 0);
});

console.log(`ALL PASSED (${passed})`);
// [DM-COPYRIGHT-CORE: DoMiinhMath] Copyright (c) 2026 Đỗ Miinh Math — MinNote Proprietary (TDM-Reservation: 1).
