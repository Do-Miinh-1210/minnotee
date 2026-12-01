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
 * Kiểm thử 10 mẫu con trỏ chuột (minnote-cursor-presets.js + minnote-hand-cursor.js + bundle patch).
 * Run: node scripts/test_cursor_presets.js
 */
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const ASSETS = path.join(__dirname, '..', 'Resources', 'Whiteboard', 'assets');
const P = require(path.join(ASSETS, 'minnote-cursor-presets.js'));
const { run: patchBundle } = require('./apply_v930_cursor_presets_patch.js');

const HAND_TOAST = '✍ Con trỏ chuột: Tay cầm bút (chỉnh cỡ trong Cài đặt)';
const SCALES = [1, 1.5, 2, 3];
let passed = 0;

function test(name, fn) {
  fn();
  passed += 1;
  console.log(`  ✓ ${name}`);
}

function fakeStorage(initial) {
  const m = new Map(Object.entries(initial || {}));
  return {
    getItem: (k) => (m.has(k) ? m.get(k) : null),
    setItem: (k, v) => { m.set(k, String(v)); },
    removeItem: (k) => { m.delete(k); },
    dump: () => Object.fromEntries(m)
  };
}

console.log('minnote-cursor-presets');

test('có đúng 10 mẫu mới, id mn-* duy nhất, đủ tên/emoji/cỡ', () => {
  assert.strictEqual(P.PRESETS.length, 10);
  assert.strictEqual(new Set(P.IDS).size, 10);
  for (const p of P.PRESETS) {
    assert.match(p.id, /^mn-[a-z]+$/);
    assert.ok(p.name && p.nameEn && p.emoji, p.id);
    if (P.isHandArt(p.id)) assert.strictEqual(p.base, 64, `${p.id} cùng cỡ Tay cầm bút`);
    else assert.ok(p.base >= 20 && p.base <= 48, `${p.id} base ${p.base}`);
    assert.ok(Object.isFrozen(p) && Object.isFrozen(p.tip), `${p.id} immutable`);
  }
  assert.deepStrictEqual(P.IDS, ['mn-pencil', 'mn-fountain', 'mn-highlighter', 'mn-chalk', 'mn-ruler',
    'mn-compass', 'mn-crosshair', 'mn-laser', 'mn-magnifier', 'mn-finger']);
});

test('ALL_KINDS giữ 5 con trỏ cũ, chèn 10 mẫu sau Tay cầm bút', () => {
  assert.deepStrictEqual(P.ALL_KINDS, ['pen', 'handPen', ...P.IDS, 'hand', 'system', 'dot']);
  assert.ok(P.isImageCursor('handPen') && P.isImageCursor('mn-laser'));
  assert.ok(!P.isImageCursor('pen') && !P.isImageCursor('mn-nope') && !P.isImageCursor(null));
});

test('chuyển vòng: (thường) → Tay cầm bút → 10 mẫu → tắt', () => {
  const seen = [];
  let k = 'pen';
  for (let i = 0; i < 20; i += 1) {
    k = P.nextInCycle(k);
    if (k === null) break;
    seen.push(k);
  }
  assert.deepStrictEqual(seen, ['handPen', ...P.IDS]);
  assert.strictEqual(P.nextInCycle('mn-finger'), null);
  assert.strictEqual(P.nextInCycle('dot'), 'handPen');
  assert.strictEqual(P.nextInCycle(undefined), 'handPen');
});

test('toast cùng kiểu chữ với "Tay cầm bút"', () => {
  assert.strictEqual(P.toastText('handPen'), HAND_TOAST);
  assert.strictEqual(P.toastText('mn-pencil'), '✏️ Con trỏ chuột: Bút chì (chỉnh cỡ trong Cài đặt)');
  for (const id of P.IDS) {
    assert.match(P.toastText(id), /^\S+ Con trỏ chuột: .+ \(chỉnh cỡ trong Cài đặt\)$/u);
    assert.ok(P.toastText(id).includes(P.get(id).name));
  }
});

test('cỡ theo Cài đặt (Nhỏ/Vừa/To/Rất to) cùng tỉ lệ Tay cầm bút cho mọi mẫu', () => {
  const ratios = SCALES.map((s) => P.heightRatio(s));
  assert.deepStrictEqual(ratios, [1, 76 / 64, 88 / 64, 100 / 64]);
  assert.strictEqual(P.heightRatio('rác'), 1);
  for (const id of P.IDS) {
    const sizes = SCALES.map((s) => P.sizeFor(id, s));
    for (let i = 1; i < sizes.length; i += 1) assert.ok(sizes[i] > sizes[i - 1], `${id} grows: ${sizes}`);
    assert.strictEqual(sizes[0], P.get(id).base);
    if (P.isHandArt(id)) assert.deepStrictEqual(sizes, [64, 76, 88, 100], `${id} cùng bậc cỡ Tay cầm bút`);
    else assert.ok(Math.round(sizes[3] * 2) <= 124, `${id} @2x vẫn ≤ 124 px vật lý`);
  }
  assert.strictEqual(P.sizeFor('handPen', 1), 0);
});

test('hotspot = đầu bút, kẹp trong ảnh, đúng vùng theo loại', () => {
  const where = {
    hand: ['mn-pencil', 'mn-fountain', 'mn-highlighter', 'mn-chalk'],
    pen: ['mn-ruler', 'mn-compass'],
    center: ['mn-crosshair', 'mn-laser'],
    lens: ['mn-magnifier'],
    top: ['mn-finger']
  };
  for (const id of P.IDS) {
    for (const s of SCALES) {
      const size = P.sizeFor(id, s);
      const h = P.hotspot(id, size);
      assert.ok(h.x >= 0 && h.y >= 0 && h.x <= size - 1 && h.y <= size - 1, `${id}@${s} ${JSON.stringify(h)}`);
      const vb = P.get(id).vb || P.VB;
      assert.strictEqual(h.x, Math.round((P.get(id).tip[0] / vb) * size));
      const fx = h.x / size;
      const fy = h.y / size;
      if (where.hand.includes(id)) assert.ok(fx < 0.03 && fy < 0.08, `${id} đầu dụng cụ góc trái-trên như Tay cầm bút`);
      if (where.pen.includes(id)) assert.ok(fx < 0.15 && fy > 0.8, `${id} đầu bút góc trái-dưới`);
      if (where.center.includes(id)) assert.ok(Math.abs(fx - 0.5) < 0.04 && Math.abs(fy - 0.5) < 0.04, `${id} tâm`);
      if (where.lens.includes(id)) assert.ok(fx < 0.45 && fy < 0.45, `${id} tâm kính`);
      if (where.top.includes(id)) assert.ok(fy < 0.1, `${id} đầu ngón tay`);
    }
  }
  assert.strictEqual(P.hotspot('mn-pencil', 0), null);
  assert.strictEqual(P.hotspot('bogus', 32), null);
  assert.deepStrictEqual(P.hotspot('mn-pencil', 1), { x: 0, y: 0 });
});

test('4 dụng cụ viết là ảnh bàn tay cầm dụng cụ: tệp có thật, PNG 330×330, icon 96×96', () => {
  const pngSize = (file) => {
    const b = fs.readFileSync(path.join(ASSETS, '..', file));
    assert.strictEqual(b.toString('latin1', 1, 4), 'PNG', file);
    return [b.readUInt32BE(16), b.readUInt32BE(20)];
  };
  for (const id of ['mn-pencil', 'mn-fountain', 'mn-highlighter', 'mn-chalk']) {
    const p = P.get(id);
    assert.ok(P.isHandArt(id), id);
    assert.match(p.src, /^\.\/assets\/hand-[a-z]+-cursor\.png$/);
    assert.deepStrictEqual(pngSize(p.src), [330, 330], p.src);
    assert.deepStrictEqual(pngSize(p.icon), [96, 96], p.icon);
    assert.strictEqual(P.imageUrl(id), p.src);
    assert.strictEqual(P.iconUrl(id), p.icon);
    assert.strictEqual(P.svg(id, 36, 36), '', `${id} không còn SVG cây bút trơn`);
  }
  assert.ok(!P.isHandArt('mn-ruler') && P.imageUrl('mn-ruler', 36).startsWith('data:image/svg+xml'));
});

test('SVG hợp lệ: đủ viewBox, mọi #id được tham chiếu đều khai báo, không NaN/undefined', () => {
  for (const id of P.IDS.filter((x) => !P.isHandArt(x))) {
    const svg = P.svg(id, 36, 36);
    assert.ok(svg.startsWith('<svg xmlns="http://www.w3.org/2000/svg" width="36" height="36" viewBox="0 0 48 48">'), id);
    assert.ok(svg.endsWith('</svg>'), id);
    assert.ok(!/undefined|NaN/.test(svg), id);
    const refs = [...svg.matchAll(/(?:url\(#|href="#)([\w-]+)/g)].map((m) => m[1]);
    for (const r of refs) assert.ok(svg.includes(`id="${r}"`), `${id} thiếu #${r}`);
    const opens = (svg.match(/<(?!\/)[a-zA-Z][^>]*[^/]>/g) || []).length;
    const closes = (svg.match(/<\/[a-zA-Z]+>/g) || []).length;
    assert.strictEqual(opens, closes, `${id} thẻ mở/đóng`);
    assert.ok(P.svgUrl(id, 36).startsWith('data:image/svg+xml;charset=utf-8,%3Csvg'), id);
  }
  assert.strictEqual(P.svg('bogus'), '');
});

test('lưu / đọc lựa chọn (localStorage "cursor") có kiểm hợp lệ', () => {
  const st = fakeStorage();
  assert.strictEqual(P.readSaved(st), 'handPen');
  assert.strictEqual(P.save(st, 'mn-compass'), true);
  assert.strictEqual(P.readSaved(st), 'mn-compass');
  assert.strictEqual(P.save(st, 'mn-không-có'), false);
  assert.strictEqual(P.readSaved(st), 'mn-compass');
  assert.strictEqual(P.readSaved(fakeStorage({ cursor: '<script>' })), 'handPen');
  assert.strictEqual(P.readSaved(fakeStorage({ cursor: 'dot' })), 'dot');
  const broken = { getItem() { throw new Error('denied'); }, setItem() { throw new Error('denied'); } };
  assert.strictEqual(P.readSaved(broken), 'handPen');
  assert.strictEqual(P.save(broken, 'mn-laser'), false);
  assert.strictEqual(P.readSaved(null), 'handPen');
});

console.log('minnote-hand-cursor (sandbox)');

function loadHandCursor(storage, startCursor) {
  let boardCursor = startCursor;
  const toasts = [];
  const win = {
    MinNoteCursorPresets: P,
    devicePixelRatio: 1,
    showToast: (m) => toasts.push(m),
    addEventListener() {},
    // Cầu nối bảng viết giống bundle: chỉ nhận id trong vH, lưu localStorage "cursor".
    __mnGetBoardCursor: () => boardCursor,
    __mnSetBoardCursor: (k) => { if (!P.ALL_KINDS.includes(k)) return; boardCursor = k; storage.setItem('cursor', k); }
  };
  const doc = {
    readyState: 'complete',
    querySelector: () => null,
    querySelectorAll: () => [],
    getElementById: () => null,
    addEventListener() {},
    documentElement: { classList: { contains: () => false } }
  };
  storage.setItem('minnote_hand_default_v87', '1'); // bỏ qua migration mặc định cũ
  const ctx = vm.createContext({ window: win, document: doc, localStorage: storage, setTimeout: (f) => f(), console });
  vm.runInContext(fs.readFileSync(path.join(ASSETS, 'minnote-hand-cursor.js'), 'utf8'), ctx);
  return { H: win.MinNoteHandCursor, toasts, get cursor() { return boardCursor; } };
}

test('nút Tay bút chuyển vòng đủ 11 mẫu rồi tắt về con trỏ trước đó, toast từng mẫu', () => {
  const st = fakeStorage();
  const env = loadHandCursor(st, 'dot');
  const visited = [];
  for (let i = 0; i < 11; i += 1) {
    assert.strictEqual(env.H.toggleLive(), true);
    visited.push(env.cursor);
    assert.strictEqual(env.H.isLive(), true);
    assert.strictEqual(st.getItem('cursor'), env.cursor);
  }
  assert.deepStrictEqual(visited, ['handPen', ...P.IDS]);
  assert.deepStrictEqual(env.toasts, [HAND_TOAST, ...P.IDS.map((id) => P.toastText(id))]);
  assert.strictEqual(env.H.toggleLive(), false);
  assert.strictEqual(env.cursor, 'dot');
  assert.strictEqual(env.H.isLive(), false);
  assert.strictEqual(env.toasts[env.toasts.length - 1], 'Đã chuyển về con trỏ bút mặc định');
});

test('setPreset lưu lựa chọn, từ chối id lạ; CSS/metrics dùng hotspot của mẫu', () => {
  const st = fakeStorage();
  const env = loadHandCursor(st, 'pen');
  assert.strictEqual(env.H.setPreset('mn-laser'), 'mn-laser');
  assert.strictEqual(st.getItem('cursor'), 'mn-laser');
  assert.strictEqual(env.H.setPreset('mn-bogus'), null);
  assert.strictEqual(st.getItem('cursor'), 'mn-laser');
  const css = env.H.getNativeCursorCss(1, 'mn-ruler');
  const h = P.hotspot('mn-ruler', 38);
  assert.ok(css.startsWith('url("data:image/svg+xml') && css.endsWith(`") ${h.x} ${h.y}, default`), css);
  // Ảnh tay cầm bút chì chưa thu nhỏ được (không có canvas) ⇒ tạm dùng Tay cầm bút, không rơi về con trỏ mặc định.
  const handFallback = env.H.getNativeCursorCss(1, 'mn-pencil');
  assert.ok(handFallback.includes(encodeURIComponent('viewBox="0 0 290 330"')), handFallback.slice(0, 80));
  const info = env.H.getTabletCursorInfo(3, 'mn-crosshair');
  assert.deepStrictEqual([info.w, info.hotX, info.hotY], [47, 24, 24]);
  const m = env.H.getNativeTipMetrics(2, 'mn-finger');
  assert.deepStrictEqual([m.w, m.h], [44, 44]);
  assert.ok(Math.abs(m.nibX - (17 / 48) * 44) < 1e-9 && Math.abs(m.nibY - (3 / 48) * 44) < 1e-9);
  // Không truyền kind → theo con trỏ đang dùng (mn-laser).
  assert.strictEqual(env.H.getTabletCursorInfo(1).w, P.sizeFor('mn-laser', 1));
});

test('DPI cao bị kẹp ≤124 px: con trỏ chuột và hình rê bút cùng cỡ, cùng đầu bút', () => {
  global.window = { devicePixelRatio: 3 }; // currentDpr() đọc window lúc gọi
  try {
    for (const id of P.IDS) {
      const e = P.cursorEntry(id, 3);
      const m = P.tipMetrics(id, 3);
      if (P.isHandArt(id)) {
        // Node không có canvas ⇒ chưa có ảnh con trỏ thu nhỏ; vẫn kiểm cỡ hình rê bút đã bị kẹp
        assert.strictEqual(e, null, `${id} chưa nạp ảnh`);
        assert.ok(m.w * 3 <= 124 + 1e-9, `${id} ${m.w * 3}px`);
        continue;
      }
      assert.ok(e.physW <= 124, `${id} ${e.physW}px`);
      assert.ok(Math.abs(m.w - e.physW / e.dpr) < 1e-9, `${id} tip ${m.w} vs cursor ${e.physW / e.dpr}`);
      assert.ok(Math.abs(m.nibX - e.hotX) <= 0.5 && Math.abs(m.nibY - e.hotY) <= 0.5, `${id} nib lệch hotspot`);
    }
  } finally {
    delete global.window;
  }
});

console.log('bundle index-CTbULhps.js');

test('bundle đã vá: vH + nhãn Việt/Anh + mọi chỗ handPen nhận cả mn-*, chạy lại không đổi', () => {
  const src = fs.readFileSync(path.join(ASSETS, 'index-CTbULhps.js'), 'utf8');
  assert.ok(src.includes(`vH=/*__MN_V930_CURSOR_PRESETS__*/${JSON.stringify(P.ALL_KINDS)}`), 'vH chưa vá');
  for (const p of P.PRESETS) {
    assert.ok(src.includes(`${JSON.stringify(p.id)}:${JSON.stringify(p.name)}`), `thiếu nhãn vi ${p.id}`);
    assert.ok(src.includes(`${JSON.stringify(p.id)}:${JSON.stringify(p.nameEn)}`), `thiếu nhãn en ${p.id}`);
  }
  const imgChecks = (src.match(/==="handPen"\|\|String\([^)]*\)\.startsWith\("mn-"\)/g) || []).length;
  assert.ok(imgChecks >= 9, `chỉ có ${imgChecks} chỗ kiểm con trỏ ảnh`);
  assert.ok(!/dataset\.cursor==="handPen"[^|]/.test(src), 'còn chỗ kiểm handPen chưa vá');
  assert.ok(src.includes('getNativeCursorCss(t,e)') && src.includes('paintNativeTip(t,this.cursorScale,i)'));
  assert.ok(src.includes('window.MinNoteCursorPresets.iconUrl(Ne)'));
  assert.strictEqual(patchBundle(src), src, 'patch phải idempotent');
});

test('index.html nạp minnote-cursor-presets.js trước minnote-hand-cursor.js', () => {
  const html = fs.readFileSync(path.join(ASSETS, '..', 'index.html'), 'utf8');
  const a = html.indexOf('./assets/minnote-cursor-presets.js');
  const b = html.indexOf('./assets/minnote-hand-cursor.js');
  assert.ok(a > 0 && b > a);
});

console.log(`\n${passed} test passed.`);
/* [DM-COPYRIGHT-CORE: DoMiinhMath] Copyright (c) 2026 Đỗ Miinh Math — MinNote Proprietary (TDM-Reservation: 1). */
