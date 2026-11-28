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
 * Kiểm thử v931 — iframe trình chiếu bài giảng HTML (mea-question-card.js) phải chạy trong sandbox
 * origin riêng: chỉ `allow-scripts`, không `allow-same-origin` (chặn parent/top, localStorage, cookie,
 * chrome.webview của app), và sandbox phải được đặt TRƯỚC khi gán srcdoc.
 * Run: node scripts/test_v931_lesson_iframe_sandbox.js
 */
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const SRC = path.join(__dirname, '..', 'Resources', 'Whiteboard', 'assets', 'mea-question-card.js');
const ALLOWED_TOKENS = new Set(['allow-scripts']);
const FORBIDDEN_TOKENS = [
  'allow-same-origin', 'allow-top-navigation', 'allow-top-navigation-by-user-activation',
  'allow-top-navigation-to-custom-protocols', 'allow-popups-to-escape-sandbox', 'allow-modals',
];
let passed = 0;

function test(name, fn) {
  fn();
  passed += 1;
  console.log(`  ✓ ${name}`);
}

function makeEl(tag, events) {
  const attrs = {};
  const el = {
    tagName: String(tag).toUpperCase(), id: '', className: '', innerHTML: '', textContent: '',
    style: { setProperty() {} }, dataset: {}, children: [],
    classList: { add() {}, remove() {}, contains: () => false, toggle() {} },
    appendChild(c) { this.children.push(c); return c; }, append() {}, remove() {}, replaceWith() {},
    setAttribute(k, v) { attrs[k] = String(v); events.push(['setAttribute', k, String(v)]); },
    getAttribute: (k) => (k in attrs ? attrs[k] : null),
    addEventListener() {}, removeEventListener() {}, click() {}, focus() {},
    querySelector: () => null, querySelectorAll: () => [], closest: () => null,
  };
  return el;
}

function load() {
  const events = [];
  const iframe = makeEl('iframe', events);
  Object.defineProperty(iframe, 'srcdoc', {
    set(v) { events.push(['srcdoc', v]); this._srcdoc = v; },
    get() { return this._srcdoc; },
  });
  const created = [];
  const toasts = [];
  const store = new Map();
  const g = vm.createContext({});
  Object.assign(g, {
    console, setTimeout: () => 0, clearTimeout() {}, setInterval: () => 0, clearInterval() {},
    requestAnimationFrame: () => 0, fetch: () => new Promise(() => {}),
    addEventListener() {}, removeEventListener() {}, dispatchEvent: () => true,
    localStorage: { getItem: (k) => (store.has(k) ? store.get(k) : null), setItem: (k, v) => store.set(k, String(v)), removeItem: (k) => store.delete(k) },
    showToast: (m) => toasts.push(String(m)),
    Blob: class { constructor(p) { this.parts = p; } },
    URL: { createObjectURL: () => 'blob:test', revokeObjectURL() {} },
  });
  g.window = g;
  g.document = {
    readyState: 'complete', compatMode: 'CSS1Compat', fullscreenElement: null,
    body: makeEl('body', events),
    createElement: (t) => { const e = makeEl(t, events); created.push(e); return e; },
    getElementById: (id) => (id === 'mea-html-iframe' ? iframe : null),
    querySelector: () => null, querySelectorAll: () => [], addEventListener() {}, removeEventListener() {},
  };
  vm.runInContext(fs.readFileSync(SRC, 'utf8'), g, { filename: 'mea-question-card.js' });
  return { g, events, iframe, created, toasts };
}

const EVIL_LESSON = '<!DOCTYPE html><html><body><h1>Bài giảng</h1>'
  + '<script>parent.chrome.webview.postMessage({type:"MEA_REVEAL_API_KEY"});'
  + 'top.localStorage.clear();</script></body></html>';

const { g, events, iframe, created, toasts } = load();
g.startFullHtmlPresentation(EVIL_LESSON, '<img src=x onerror=alert(1)>');
const overlay = created.find((e) => e.id === 'mea-html-presentation-overlay');

test('mở trình chiếu tạo overlay chứa iframe bài giảng', () => {
  assert.ok(overlay, 'không tạo overlay');
  assert.ok(/<iframe\b[^>]*id="mea-html-iframe"/.test(overlay.innerHTML));
});

test('iframe trong template có sandbox ngay từ markup', () => {
  const tag = /<iframe\b[^>]*id="mea-html-iframe"[^>]*>/.exec(overlay.innerHTML)[0];
  const m = /\bsandbox="([^"]*)"/.exec(tag);
  assert.ok(m, `thiếu sandbox: ${tag}`);
  const tokens = m[1].split(/\s+/).filter(Boolean);
  assert.ok(tokens.every((t) => ALLOWED_TOKENS.has(t)), `quyền thừa: ${m[1]}`);
  assert.ok(tokens.includes('allow-scripts'), 'bài giảng cần chạy script');
});

test('không cấp quyền phá sandbox (same-origin, top-navigation, popups-escape, modals)', () => {
  const tag = /<iframe\b[^>]*id="mea-html-iframe"[^>]*>/.exec(overlay.innerHTML)[0];
  for (const t of FORBIDDEN_TOKENS) assert.ok(!tag.includes(t), t);
  assert.ok(/\breferrerpolicy="no-referrer"/.test(tag), 'nên tắt referrer');
});

test('sandbox được đặt lại bằng DOM TRƯỚC khi gán srcdoc', () => {
  const iSandbox = events.findIndex((e) => e[0] === 'setAttribute' && e[1] === 'sandbox');
  const iSrcdoc = events.findIndex((e) => e[0] === 'srcdoc');
  assert.ok(iSandbox >= 0, 'không gọi setAttribute("sandbox")');
  assert.ok(iSrcdoc > iSandbox, 'srcdoc được gán trước sandbox');
  assert.strictEqual(iframe.getAttribute('sandbox'), 'allow-scripts');
});

test('nội dung bài giảng được nạp đủ, doctype vẫn đứng đầu, chèn đúng 1 shim liên kết neo', () => {
  const doc = iframe.srcdoc;
  assert.ok(doc.startsWith('<!DOCTYPE html>'), 'doctype phải đứng đầu (tránh Quirks Mode)');
  assert.ok(doc.includes('<h1>Bài giảng</h1>') && doc.includes('top.localStorage.clear();'));
  assert.strictEqual(doc.split('a[href^="#"]').length - 1, 1);
  assert.strictEqual(doc.length > EVIL_LESSON.length, true);
});

test('bài giảng lưu trong kho KHÔNG chứa shim (chỉ chèn lúc hiển thị)', () => {
  assert.strictEqual(g.__meaActiveHtmlLesson.htmlContent, EVIL_LESSON);
});

test('shim chèn sau <head> khi có, giữ nguyên bài không có head/doctype', () => {
  const withHead = '<!doctype html><html><head><meta charset="utf-8"></head><body>x</body></html>';
  g.startFullHtmlPresentation(withHead, 'head');
  assert.ok(/^<!doctype html><html><head><script>/.test(iframe.srcdoc), iframe.srcdoc.slice(0, 80));
  g.startFullHtmlPresentation('<!DOCTYPE html><body>no head</body>', 'nohead');
  assert.ok(/^<!DOCTYPE html><script>/.test(iframe.srcdoc), iframe.srcdoc.slice(0, 60));
});

test('file chỉ có đúng 1 chỗ gán srcdoc (không có đường nạp bài giảng nào khác bỏ sót sandbox)', () => {
  const src = fs.readFileSync(SRC, 'utf8');
  assert.strictEqual((src.match(/\.srcdoc\s*=/g) || []).length, 1);
});

test('tiêu đề bài giảng trong thanh trình chiếu được escape', () => {
  assert.ok(overlay.innerHTML.includes('&lt;img src=x onerror=alert(1)&gt;'));
  assert.ok(!/<img src=x/i.test(overlay.innerHTML));
});

test('phần 24 (ngoài IIFE) không gọi escHtml của IIFE (tránh ReferenceError)', () => {
  const src = fs.readFileSync(SRC, 'utf8');
  const tail = src.slice(src.indexOf('\n})();'));
  assert.strictEqual((tail.match(/(?<![\w.])escHtml\(/g) || []).length, 0);
});

test('lưu & tải bài giảng chạy không lỗi, toast escape tên bài', () => {
  toasts.length = 0;
  assert.doesNotThrow(() => g.saveActiveHtmlToStorage());
  const id = g.__meaActiveHtmlLesson.id;
  assert.doesNotThrow(() => g.downloadHtmlLessonFile(id));
  assert.ok(toasts.length >= 2, `toast: ${JSON.stringify(toasts)}`);
  for (const t of toasts) assert.ok(!t.includes('<img'), t);
});

console.log(`\n${passed} assertions passed.`);
/* [DM-COPYRIGHT-CORE: DoMiinhMath] Copyright (c) 2026 Đỗ Miinh Math — MinNote Proprietary (TDM-Reservation: 1). */
