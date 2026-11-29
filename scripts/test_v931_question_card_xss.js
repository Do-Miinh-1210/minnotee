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
 * Kiểm thử v931 — chống XSS lưu trữ trong thẻ câu hỏi / đề thi (mea-question-card.js):
 * nạp thật mea-question-card.js + katex.min.js trong vm với DOM giả, bơm payload kiểu
 * `<img src=x onerror=…>` vào mọi trường của câu hỏi rồi kiểm HTML sinh ra.
 * Run: node scripts/test_v931_question_card_xss.js
 */
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const WB = path.join(__dirname, '..', 'Resources', 'Whiteboard');
const PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
const SVG_DATA = 'data:image/svg+xml;base64,PHN2ZyBvbmxvYWQ9YWxlcnQoMSk+';
// v932: C# (MatrixExamSyncService.ReadImageAsDataUrl) sinh cả image/bmp và image/svg+xml cho ảnh câu hỏi.
// SVG trong <img> không chạy script nên an toàn; chỉ nhận dạng base64 (không dấu nháy / ký tự HTML).
const BMP_DATA = 'data:image/bmp;base64,Qk06AAAAAAAAADYAAAAoAAAAAQAAAAEAAAABABgAAAAAAAQAAAAAAAAAAAAAAAAAAAAAAAAA////AA==';
const SVG_RAW = 'data:image/svg+xml,<svg onload=alert(13)>';
let passed = 0;

function test(name, fn) {
  fn();
  passed += 1;
  console.log(`  ✓ ${name}`);
}

function makeEl(tag, log) {
  const el = {
    tagName: String(tag).toUpperCase(), id: '', className: '', innerHTML: '', textContent: '', src: '', alt: '',
    children: [], dataset: {},
    style: { setProperty() {} },
    classList: { add() {}, remove() {}, contains: () => false, toggle() {} },
    appendChild(c) { this.children.push(c); return c; },
    append(...c) { this.children.push(...c); },
    remove() {}, replaceWith(n) { log.replaced.push(n); },
    setAttribute(k, v) { this[k] = String(v); }, getAttribute(k) { return this[k]; },
    addEventListener() {}, removeEventListener() {}, click() {}, focus() {},
    querySelector(sel) { const c = makeEl('div', log); c.selector = sel; this.queried.push(c); return c; },
    querySelectorAll: () => [],
    closest: () => null,
    queried: [],
  };
  log.created.push(el);
  return el;
}

function loadModule() {
  const log = { created: [], replaced: [], toasts: [], blobs: [] };
  const store = new Map();
  const ctx = vm.createContext({});
  const g = ctx;
  Object.assign(g, {
    console,
    setTimeout: () => 0, clearTimeout() {}, setInterval: () => 0, clearInterval() {},
    requestAnimationFrame: () => 0, cancelAnimationFrame() {},
    localStorage: {
      getItem: (k) => (store.has(k) ? store.get(k) : null),
      setItem: (k, v) => store.set(k, String(v)),
      removeItem: (k) => store.delete(k),
    },
    Blob: class { constructor(parts) { log.blobs.push(parts.join('')); } },
    URL: { createObjectURL: () => 'blob:test', revokeObjectURL() {} },
    showToast: (m) => log.toasts.push(String(m)),
    innerHeight: 900,
    addEventListener() {}, removeEventListener() {}, dispatchEvent() { return true; },
    fetch: () => new Promise(() => {}),
  });
  g.window = g;
  g.self = g;
  const body = makeEl('body', log);
  g.document = {
    readyState: 'complete', compatMode: 'CSS1Compat', body, documentElement: body, fullscreenElement: null,
    createElement: (t) => makeEl(t, log),
    getElementById: (id) => (String(id).startsWith('mea-qc-card-') ? makeEl('div', log) : null),
    querySelector: () => null, querySelectorAll: () => [],
    addEventListener() {}, removeEventListener() {},
  };
  vm.runInContext(fs.readFileSync(path.join(WB, 'katex.min.js'), 'utf8'), ctx, { filename: 'katex.min.js' });
  assert.strictEqual(typeof g.katex.renderToString, 'function', 'KaTeX chưa nạp được.');
  vm.runInContext(fs.readFileSync(path.join(WB, 'assets', 'mea-question-card.js'), 'utf8'), ctx, { filename: 'mea-question-card.js' });
  return { g, log };
}

/** Bỏ giá trị thuộc tính đã đặt trong ngoặc kép rồi tìm thuộc tính sự kiện nguy hiểm thật sự trong thẻ. */
function dangerousAttrs(html) {
  const stripped = html.replace(/"[^"]*"/g, '""').replace(/'[^']*'/g, "''");
  return (stripped.match(/<[a-z][^>]*\son(error|load|mouseover|focus|toggle|begin)\s*=/gi) || []);
}
function rawTags(html, names) {
  return html.match(new RegExp(`<(${names})\\b`, 'gi')) || [];
}
function imgSrcs(html) {
  return (html.match(/<img\b[^>]*>/gi) || []).map((t) => (/\bsrc="([^"]*)"/i.exec(t) || [])[1] || '');
}

const XSS = '<img src=x onerror=alert(1)>';
const evilQuestion = () => ({
  code: XSS,
  level: '<b onmouseover=alert(2)>VD</b>',
  topic: '" onmouseover="alert(3)',
  content: `Tính $x^2+1$ và \\(a<b\\) khi $$\\frac{1}{2}$$ ${XSS} <script>alert(4)</script> <svg onload=alert(5)> <img src="${PNG}" onerror="alert(6)"> [đúng]`,
  options: { A: '$\\sqrt{2}$', B: '<iframe src=javascript:alert(7)>', "C');alert(8);//": 'x' },
  correctAnswer: '<img src=x onerror=alert(9)>',
  explanation: `<details open ontoggle=alert(10)>`,
  resolvedImages: ['javascript:alert(11)', PNG, { dataUrl: SVG_DATA }, '" onerror="alert(12)', 'https://example.com/a.png', BMP_DATA, SVG_RAW],
});

const { g, log } = loadModule();

// ---------------- Thẻ câu hỏi trên bảng ----------------
g.__meaQuestionCards[0] = { question: evilQuestion(), x: 0, y: 0, w: 600, h: 400, isRevealed: true, userSelected: 'A' };
g.toggleCollapseQc(0); // ép render lại (isCollapsed=true) → toggle tiếp để hiện thân thẻ
g.toggleCollapseQc(0);
const cardEl = log.replaced[log.replaced.length - 1];
const cardHtml = cardEl.innerHTML;

test('thẻ: không còn thuộc tính sự kiện chèn từ dữ liệu', () => {
  assert.deepStrictEqual(dangerousAttrs(cardHtml), []);
});
test('thẻ: không còn thẻ <script>/<iframe>/<details> thô', () => {
  assert.deepStrictEqual(rawTags(cardHtml, 'script|iframe|details'), []);
});
test('thẻ: <svg> chỉ còn của giao diện/KaTeX (không có onload)', () => {
  assert.ok(!/<svg[^>]*onload/i.test(cardHtml));
});
test('thẻ: payload hiện thành chữ đã escape', () => {
  assert.ok(cardHtml.includes('&lt;img src=x onerror=alert(1)&gt;'));
  assert.ok(cardHtml.includes('&lt;script&gt;alert(4)&lt;/script&gt;'));
});
test('thẻ: qCode / level / topic được escape', () => {
  assert.ok(cardHtml.includes('<span class="mea-qc-badge-num">&lt;img src=x onerror=alert(1)&gt;</span>'));
  assert.ok(cardHtml.includes('&lt;b onmouseover=alert(2)&gt;VD&lt;/b&gt;'));
  assert.ok(cardHtml.includes('title="&quot; onmouseover=&quot;alert(3)"'));
});
test('thẻ: khóa phương án lạ bị loại khỏi onclick', () => {
  assert.ok(!cardHtml.includes("alert(8)"));
  assert.ok(cardHtml.includes("window.selectQcOption(0, 'A')"));
});
test('thẻ: ảnh trong nội dung chỉ giữ data:image raster, dựng lại sạch', () => {
  assert.deepStrictEqual(imgSrcs(cardHtml), [PNG]);
});
test('thẻ: KaTeX vẫn hiển thị (x^2, a<b, \\frac, \\sqrt)', () => {
  assert.ok(cardHtml.includes('class="katex"'));
  assert.ok(/<msup>/.test(cardHtml), 'thiếu x^2');
  assert.ok(cardHtml.includes('<mo>&lt;</mo>'), 'thiếu a<b');
  assert.ok(/<mfrac>/.test(cardHtml), 'thiếu \\frac');
  assert.ok(/<msqrt>/.test(cardHtml), 'thiếu \\sqrt');
  assert.ok(cardHtml.includes('[đúng]'), 'chữ thường bị mất');
});
test('thẻ: gallery ảnh gán qua DOM API, chỉ nhận data:image raster / https:', () => {
  // Gallery chỉ dựng khi nội dung chưa nhúng sẵn <img>
  g.__meaQuestionCards[1] = { question: Object.assign(evilQuestion(), { content: 'Hình vẽ bên:' }), x: 0, y: 0, w: 600, h: 400 };
  g.toggleCollapseQc(1);
  g.toggleCollapseQc(1);
  const galCard = log.replaced[log.replaced.length - 1];
  assert.ok(galCard.innerHTML.includes('<div class="mea-qc-resolved-imgs"></div>'), 'khung gallery phải rỗng trong HTML');
  assert.deepStrictEqual(imgSrcs(galCard.innerHTML), []);
  const gal = galCard.queried.find((c) => c.selector === '.mea-qc-resolved-imgs');
  assert.ok(gal, 'không tìm thấy khung gallery');
  assert.deepStrictEqual(gal.children.map((c) => c.src), [PNG, SVG_DATA, 'https://example.com/a.png', BMP_DATA]);
});

// ---------------- Kho đề: trình chiếu trên bảng + xuất HTML + toast ----------------
const evilExam = { id: 'ex1', title: '</title><script>alert(13)</script>', questions: [evilQuestion()] };
g.__meaExamsList = [evilExam];

test('trình chiếu: title/level/topic/nội dung được escape', () => {
  g.startExamPresentation('ex1', 0);
  const ov = log.created.filter((e) => e.id === 'mea-presentation-overlay').pop();
  assert.ok(ov && ov.innerHTML, 'không có overlay trình chiếu');
  assert.deepStrictEqual(dangerousAttrs(ov.innerHTML), []);
  assert.deepStrictEqual(rawTags(ov.innerHTML, 'script|iframe|details'), []);
  assert.ok(!ov.innerHTML.includes('alert(8)'));
  assert.ok(ov.innerHTML.includes('class="katex"'));
});

test('xuất HTML trình chiếu: không thoát khỏi <title>/<script>', () => {
  g.exportStandaloneHtmlPresentation('ex1');
  const html = log.blobs[log.blobs.length - 1];
  assert.ok(html, 'không sinh được file HTML');
  assert.strictEqual((html.match(/<script\b/gi) || []).length, 2, 'chỉ được có 2 thẻ script (katex + engine)');
  assert.ok(!html.includes('<script>alert(13)'));
  assert.ok(html.includes('&lt;/title&gt;&lt;script&gt;alert(13)&lt;/script&gt;'));
});

test('xuất HTML trình chiếu: renderMath bên trong escape chữ, vẫn render KaTeX', () => {
  const html = log.blobs[log.blobs.length - 1];
  const m = /(function renderMath\(text\)[\s\S]*?\n    }\n)/.exec(html);
  assert.ok(m, 'không tách được renderMath của file xuất');
  const esc = /(function esc\(s\)[\s\S]*?\n    }\n)/.exec(html);
  assert.ok(esc, 'thiếu hàm esc trong file xuất');
  const fn = vm.runInContext(`(function(){${esc[1]}${m[1]}return renderMath;})()`, vm.createContext({ katex: g.katex }));
  const out = fn(`$x^2$ ${XSS}\n<b>`);
  assert.ok(out.includes('&lt;img src=x onerror=alert(1)&gt;'));
  assert.ok(out.includes('&lt;b&gt;'));
  assert.ok(out.includes('class="katex"'));
});

test('toast & hộp xác nhận: tên đề được escape', () => {
  log.toasts.length = 0;
  g.exportStandaloneHtmlPresentation('ex1');
  const t = log.toasts.pop() || '';
  assert.ok(!t.includes('<script>'), t);
  assert.ok(t.includes('&lt;/title&gt;'), t);
});

console.log(`\n${passed} assertions passed.`);
/* [DM-COPYRIGHT-CORE: DoMiinhMath] Copyright (c) 2026 Đỗ Miinh Math — MinNote Proprietary (TDM-Reservation: 1). */
