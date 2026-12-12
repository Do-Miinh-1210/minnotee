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
 * Kiểm thử: viết bằng bút cảm ứng chỉ hiện MỘT con trỏ (không còn hai bàn tay).
 * Bảng tự vẽ con trỏ ở đầu bút (paintPenTip) ⇒ lúc đó phải ẩn con trỏ Windows (lớp .pen-tip → cursor:none).
 * Chạy: node scripts/test_pen_tip_cursor.js
 */
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const vm = require('vm');
const { execFileSync } = require('child_process');
const { pathToFileURL } = require('url');

const ASSETS = path.join(__dirname, '..', 'Resources', 'Whiteboard', 'assets');
const patch = require('./apply_pen_tip_cursor_patch.js');

let passed = 0;
function test(name, fn) { fn(); passed += 1; console.log(`  ✓ ${name}`); }
function count(s, needle) { return s.split(needle).length - 1; }
const pick = (re) => path.join(ASSETS, fs.readdirSync(ASSETS).find((f) => re.test(f)));

const bundleFile = pick(/^index-[A-Za-z0-9_-]+\.js$/);
const bundle = fs.readFileSync(bundleFile, 'utf8');
const out = patch.transform(bundle);

/** Lấy hàm showPointer đã vá ra chạy riêng với bảng giả. */
function loadShowPointer(src) {
  const from = src.indexOf('showPointer(t){');
  const to = src.indexOf('paintOverlay(t,n){', from);
  assert.ok(from >= 0 && to > from, 'không tìm thấy showPointer');
  const timers = [];
  const root = new Set();
  const sandbox = {
    pte: 3000,
    window: { setTimeout: (fn, ms) => { timers.push({ fn, ms }); return timers.length; } },
    clearTimeout: () => {},
    document: { documentElement: { classList: { contains: (c) => root.has(c) } } },
  };
  const proto = vm.runInNewContext(`({${src.slice(from, to)}})`, sandbox);
  return { proto, timers, root };
}

function fakeBoard(api, { cursor = 'handPen', tool = 'pen', drag = null, cls = [] } = {}) {
  const set = new Set(cls);
  const classList = {
    add: (c) => set.add(c),
    remove: (c) => set.delete(c),
    contains: (c) => set.has(c),
    toggle: (c, on) => { if (on) set.add(c); else set.delete(c); return !!on; },
  };
  return { board: { scroller: { classList }, host: { dataset: { cursor } }, tool: { k: tool }, drag, showPointer: api.proto.showPointer }, set };
}

const ev = (pointerType, extra = {}) => ({ pointerType, button: -1, buttons: 0, ...extra });
const PEN_DOWN = { button: 0, buttons: 1 };
const PEN_MOVE_DOWN = { button: -1, buttons: 1 };

function hidden(opts, e, mobile = false) {
  const api = loadShowPointer(out);
  if (mobile) api.root.add('mobile');
  const { board, set } = fakeBoard(api, opts);
  board.showPointer(e);
  return set.has('pen-tip');
}

test('bản vá thay đúng 1 hàm showPointer và chạy lại không đổi gì', () => {
  assert.ok(!patch.isPatched(bundle) || out === bundle);
  assert.ok(patch.isPatched(out));
  assert.strictEqual(count(out, 'showPointer(t){'), 1);
  assert.strictEqual(count(out, '"pen-tip"'), 1);
  assert.strictEqual(patch.transform(out), out);
});

test('tay cầm bút: bút lơ lửng và đang viết ⇒ ẩn con trỏ Windows (bảng đã vẽ bàn tay)', () => {
  for (const cursor of ['handPen', 'mn-pencil', 'mn-chalk']) {
    assert.strictEqual(hidden({ cursor }, ev('pen')), true, `${cursor} lơ lửng`);
    assert.strictEqual(hidden({ cursor }, ev('pen', PEN_DOWN)), true, `${cursor} chạm bút`);
    assert.strictEqual(hidden({ cursor, drag: { k: 'pen' } }, ev('pen', PEN_MOVE_DOWN)), true, `${cursor} đang viết`);
  }
});

test('tay cầm bút + tẩy / kéo trang: bảng không vẽ bàn tay ⇒ giữ con trỏ Windows', () => {
  assert.strictEqual(hidden({ tool: 'eraser' }, ev('pen', PEN_DOWN)), false, 'công cụ tẩy');
  assert.strictEqual(hidden({ tool: 'pan' }, ev('pen', PEN_DOWN)), false, 'công cụ kéo');
  assert.strictEqual(hidden({}, ev('pen', { button: 5, buttons: 33 })), false, 'đầu tẩy của bút');
  assert.strictEqual(hidden({}, ev('pen', { button: 2, buttons: 3 })), false, 'nút bên thân bút');
  assert.strictEqual(hidden({ drag: { k: 'erase' } }, ev('pen', PEN_MOVE_DOWN)), false, 'đang tẩy');
  assert.strictEqual(hidden({ drag: { k: 'pan' } }, ev('pen', PEN_MOVE_DOWN)), false, 'đang kéo trang');
});

test('con trỏ thường (bút / chấm): chỉ ẩn lúc bút chạm giấy, lơ lửng thì giữ', () => {
  for (const cursor of ['pen', 'dot', 'system', 'hand']) {
    assert.strictEqual(hidden({ cursor }, ev('pen')), false, `${cursor} lơ lửng`);
    assert.strictEqual(hidden({ cursor }, ev('pen', PEN_DOWN)), true, `${cursor} chạm bút`);
  }
});

test('chuột, ngón tay, điện thoại: không đổi', () => {
  assert.strictEqual(hidden({}, ev('mouse')), false, 'chuột');
  assert.strictEqual(hidden({}, ev('mouse', { button: 0, buttons: 1 })), false, 'chuột bấm');
  assert.strictEqual(hidden({}, ev('pen'), true), false, 'bản điện thoại');
  const api = loadShowPointer(out);
  const { board, set } = fakeBoard(api, { cls: ['pen-tip'] });
  board.showPointer(ev('touch'));
  assert.ok(set.has('pen-tip'), 'ngón tay không đụng tới con trỏ');
});

test('cầm chuột lại sau khi dùng bút ⇒ con trỏ Windows hiện lại ngay', () => {
  const api = loadShowPointer(out);
  const { board, set } = fakeBoard(api);
  board.showPointer(ev('pen', PEN_DOWN));
  assert.ok(set.has('pen-tip'));
  board.showPointer(ev('mouse'));
  assert.ok(!set.has('pen-tip') && !set.has('no-pointer'));
});

test('giữ nguyên hành vi cũ: con trỏ thường tự ẩn sau 3 giây, tay cầm bút thì không', () => {
  const a = loadShowPointer(out);
  const p = fakeBoard(a, { cursor: 'pen', cls: ['no-pointer'] });
  p.board.showPointer(ev('mouse'));
  assert.ok(!p.set.has('no-pointer'));
  assert.strictEqual(a.timers.length, 1);
  assert.strictEqual(a.timers[0].ms, 3000);
  a.timers[0].fn();
  assert.ok(p.set.has('no-pointer'));
  const b = loadShowPointer(out);
  fakeBoard(b).board.showPointer(ev('mouse'));
  assert.strictEqual(b.timers.length, 0);
});

/** CSS thật trong Edge: lớp .pen-tip phải thắng luật "tay cầm bút luôn hiện" (!important). */
function computedCursors() {
  const edge = [
    'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
    'C:/Program Files/Microsoft/Edge/Application/msedge.exe',
  ].find((f) => fs.existsSync(f));
  if (!edge) return null;
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mn-pentip-'));
  try {
    const css = [pick(/^index-[A-Za-z0-9_-]+\.css$/), path.join(ASSETS, 'minnote-v80-studios.css')];
    const cases = [];
    for (const cursor of ['handPen', 'mn-pencil', 'pen', 'dot']) {
      for (const tool of ['pen', 'eraser', 'select']) {
        for (const cls of ['', 'no-pointer', 'pen-tip', 'no-pointer pen-tip']) cases.push({ cursor, tool, cls });
      }
    }
    const body = cases.map((c, i) =>
      `<div class="board" data-cursor="${c.cursor}" style="--board-cursor:url(x.png) 1 1, pointer">` +
      `<div id="s${i}" class="board-scroller ${c.cls}" data-tool="${c.tool}"><span></span></div></div>`).join('');
    const html = `<!doctype html><html><head>${css.map((f) => `<link rel="stylesheet" href="${pathToFileURL(f).href}">`).join('')}` +
      `</head><body>${body}<pre id="out"></pre><script>` +
      `const r=[];for(let i=0;i<${cases.length};i++){const s=document.getElementById('s'+i);` +
      `r.push([getComputedStyle(s).cursor,getComputedStyle(s.firstChild).cursor]);}` +
      `document.getElementById('out').textContent=JSON.stringify(r);</script></body></html>`;
    const page = path.join(dir, 'cursor.html');
    fs.writeFileSync(page, html);
    const dom = execFileSync(edge, ['--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check',
      `--user-data-dir=${path.join(dir, 'profile')}`, '--allow-file-access-from-files', '--dump-dom', pathToFileURL(page).href],
    { encoding: 'utf8', timeout: 90000, stdio: ['ignore', 'pipe', 'ignore'] });
    const m = /<pre id="out">([^<]*)<\/pre>/.exec(dom);
    assert.ok(m && m[1], 'Edge không trả kết quả');
    const got = JSON.parse(m[1].replace(/&quot;/g, '"').replace(/&amp;/g, '&'));
    return cases.map((c, i) => ({ ...c, scroller: got[i][0], child: got[i][1] }));
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

const cursors = computedCursors();
if (!cursors) {
  console.log('  - bỏ qua kiểm tra CSS: máy không có Edge');
} else {
  test('CSS (Edge thật): có lớp .pen-tip ⇒ không còn con trỏ Windows, kể cả tay cầm bút', () => {
    for (const c of cursors.filter((x) => x.cls.includes('pen-tip'))) {
      assert.strictEqual(c.scroller, 'none', JSON.stringify(c));
      assert.strictEqual(c.child, 'none', JSON.stringify(c));
    }
  });
  test('CSS (Edge thật): không có .pen-tip ⇒ tay cầm bút vẫn luôn hiện như cũ', () => {
    for (const c of cursors.filter((x) => !x.cls.includes('pen-tip') && /^(handPen|mn-)/.test(x.cursor))) {
      assert.notStrictEqual(c.scroller, 'none', JSON.stringify(c));
      assert.ok(/x\.png/.test(c.scroller), JSON.stringify(c));
    }
  });
}

test('bảng viết trên đĩa đã được vá', () => {
  assert.ok(patch.isPatched(fs.readFileSync(bundleFile, 'utf8')), 'chạy: node scripts/apply_pen_tip_cursor_patch.js');
});

console.log(`\nTất cả ${passed} kiểm thử đạt.`);
// [DM-COPYRIGHT-CORE: DoMiinhMath] Copyright (c) 2026 Đỗ Miinh Math — MinNote Proprietary (TDM-Reservation: 1).
