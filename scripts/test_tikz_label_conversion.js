#!/usr/bin/env node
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
 * Regression test v0.1.0.16 — nhãn & cung khi dựng hình TikZ ("Đề bài LaTeX").
 * Chạy mã thật trích từ bundle (vm), không cần TeX:
 *  - N0/_mnTexLabel: ^\circ, \degree → °; \text{m} đứng; {,}; \, ; \bigstar; tên điểm giữ nguyên.
 *  - _mnParseMathLabelRuns/_mnDrawGeoLabel: chữ đứng không nghiêng, dấu phẩy thập phân không giãn.
 *  - xoe/Toe/g9 trên trace giả: dòng T đặt nhãn đúng chỗ TeX, cung góc thành "arc" đúng bán kính & hướng,
 *    `double` thành 2 viền mảnh (không còn 1 nét đen dày), mốc góc 30px của app bị bỏ.
 * Run: node scripts/test_tikz_label_conversion.js
 */
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const ASSETS = path.join(__dirname, '..', 'Resources', 'Whiteboard', 'assets');

function findBundle() {
  const name = fs.readdirSync(ASSETS).find((f) => /^index-[A-Za-z0-9_-]+\.js$/.test(f));
  if (!name) throw new Error('Không tìm thấy assets/index-*.js');
  return fs.readFileSync(path.join(ASSETS, name), 'utf8');
}

function slice(src, from, to, label) {
  const a = src.indexOf(from);
  const b = a < 0 ? -1 : src.indexOf(to, a);
  if (a < 0 || b < 0) throw new Error(`Không trích được ${label} (bundle chưa vá? chạy scripts/apply_v1016_tikz_labels_patch.js)`);
  return src.slice(a, b);
}

function buildContext(bundle) {
  const labelCode = slice(bundle, 'const _MN_ROMAN_UP=', '}function I5(', 'khối nhãn') + '}';
  const traceCode = slice(bundle, 'const tE=2.54/72', 'const d2=26,joe=1e3', 'khối trace');
  const g9Code = slice(bundle, 'function g9(e,t,n){', 'const dC=.1,Jee', 'g9');
  const n0Code = slice(bundle, 'function N0(e){', '}', 'N0') + '}';
  const ctx = {
    Ll: 25,
    Tt: (g) => new Map(Object.values(g.points).map((p) => [p.id, { x: p.def.x, y: p.def.y }])),
    qh: (e) => {
      const xs = e.points.map((p) => p.def.x), ys = e.points.map((p) => p.def.y);
      return { x0: Math.min(...xs), x1: Math.max(...xs), y0: Math.min(...ys), y1: Math.max(...ys) };
    }
  };
  vm.createContext(ctx);
  vm.runInContext(
    `${labelCode}\n${n0Code}\n${traceCode}\n${g9Code}\n` +
      'this.api={N0,_mnTexLabel,runs:_mnParseMathLabelRuns,draw:_mnDrawGeoLabel,xoe,Toe,g9};',
    ctx
  );
  return ctx.api;
}

/* Trace giả: E(0,0) H(4,0) C(4,3) cm (TeX y lên); cung góc HEC bán kính 1 cm vẽ `double`; nhãn E và "36°". */
function fakeTrace() {
  const BP = 72 / 2.54, PT = 72.27 / 2.54, r = BP;
  const th = Math.atan2(3, 4), k = (4 / 3) * Math.tan(th / 4);
  const f = (v) => v.toFixed(4);
  const p1 = [r, r * k];
  const p2 = [r * (Math.cos(th) + k * Math.sin(th)), r * (Math.sin(th) - k * Math.cos(th))];
  const p3 = [r * Math.cos(th), r * Math.sin(th)];
  const arc = `${f(r)} 0 m ${f(p1[0])} ${f(p1[1])} ${f(p2[0])} ${f(p2[1])} ${f(p3[0])} ${f(p3[1])} c S`;
  const lbl = { x: 1.5 * Math.cos(th / 2) * PT, y: 1.5 * Math.sin(th / 2) * PT };
  return [
    'P 0pt 0pt E', `P ${f(4 * PT)}pt 0pt H`, `P ${f(4 * PT)}pt ${f(3 * PT)}pt C`,
    '0.4 w',
    `0 0 m ${f(4 * BP)} 0 l S`,
    `0 0 m ${f(4 * BP)} ${f(3 * BP)} l S`,
    `q 1.4 w ${arc} Q`,
    `q 1 1 1 RG 0.6 w ${arc} Q`,
    `T 0pt 0pt ${f(-0.2 * PT)}pt ${f(0.2 * PT)}pt`,
    `T ${f(lbl.x)}pt ${f(lbl.y)}pt ${f(lbl.x)}pt ${f(lbl.y)}pt`
  ].join('\n');
}

function fakeAppFigure(N0) {
  const pt = (id, x, y, label) => ({ id, def: { t: 'free', x, y }, label, show: true });
  const half = Math.atan2(3, 4) / 2;
  return {
    points: [
      pt('E', 0, 0, N0('$E$')), pt('H', 4, 0, N0('$H$')), pt('C', 4, -3, N0('$C$')),
      pt('L', 1.5 * Math.cos(half), -1.5 * Math.sin(half), N0('$36^\\circ$'))
    ],
    shapes: [
      { id: 's1', kind: 'segment', pts: ['E', 'H'], color: '#000000', width: 2 },
      { id: 's2', kind: 'segment', pts: ['E', 'C'], color: '#000000', width: 2 },
      { id: 'g1', kind: 'angle', pts: ['H', 'E', 'C'], color: '#000000', width: 2 }
    ],
    names: { E: 'E', H: 'H', C: 'C' }
  };
}

function runToe(api) {
  let n = 0;
  return api.Toe(fakeAppFigure(api.N0), api.xoe(fakeTrace()), { color: '#000000', width: 2 }, () => 'n' + ++n, () => '');
}

const results = [];
function check(name, fn) {
  try {
    fn();
    results.push({ name, ok: true });
  } catch (e) {
    results.push({ name, ok: false, err: e.message });
  }
}
function eq(actual, expected, what) {
  if (actual !== expected) throw new Error(`${what}: được ${JSON.stringify(actual)}, cần ${JSON.stringify(expected)}`);
}
function near(actual, expected, tol, what) {
  if (!(Math.abs(actual - expected) <= tol)) throw new Error(`${what}: được ${actual}, cần ${expected} ±${tol}`);
}

function main() {
  const api = buildContext(findBundle());
  const fams = (s) => api.runs(s).map((r) => r.fam).join(',');

  check('1. ^\\circ, ^{\\circ}, \\degree → °', () => {
    eq(api.N0('$36^\\circ$'), '36°', '$36^\\circ$');
    eq(api.N0('$44^{\\circ}$'), '44°', '$44^{\\circ}$');
    eq(api.N0('$60\\degree$'), '60°', '$60\\degree$');
    eq(api.runs('36^\\circ').map((r) => r.t).join(''), '36°', 'nhãn cũ lưu thô 36^\\circ khi vẽ');
  });

  check('2. 1{,}6\\,\\text{m} / 20\\,\\text{m}: phẩy thập phân, khoảng mảnh, "m" đứng', () => {
    eq(api.N0('$1{,}6\\,\\text{m}$'), '1,6 \\text{m}', 'N0');
    eq(api.N0('$20\\,\\mathrm{m}$'), '20 \\text{m}', 'N0 mathrm');
    eq(api.runs(api.N0('$1{,}6\\,\\text{m}$')).map((r) => r.t).join(''), '1,6 m', 'chữ hiển thị');
    if (fams(api.N0('$1{,}6\\,\\text{m}$')).includes('it')) throw new Error('"m" vẫn nghiêng');
    if (fams(api.N0('20 m')).includes('it')) throw new Error('chữ thường (text mode) vẫn nghiêng');
  });

  check("3. Ký hiệu & tên điểm: \\bigstar → ★, $A$/A/B' giữ nghiêng, M_1 chỉ số", () => {
    eq(api.N0('$\\bigstar$'), '★', '\\bigstar');
    eq(api.N0('$\\alpha$'), 'α', '\\alpha');
    eq(api.N0('$A$'), 'A', '$A$');
    eq(api.N0('A'), 'A', 'A');
    eq(api.N0("$B'$"), "B'", "B'");
    eq(fams('A'), 'it', 'A nghiêng');
    eq(api.N0('$M_1$'), 'M_1', 'M_1');
    eq(api.runs('M_1').map((r) => r.pos).join(','), 'base,sub', 'M_1 chỉ số dưới');
    eq(api.N0('$\\foo X$'), 'X', 'lệnh lạ bị bỏ, không in thô');
  });

  check('4. Vẽ "1,6 m": không chèn khoảng sau dấu phẩy thập phân', () => {
    const drawn = [];
    const ctx = {
      save() {}, restore() {}, font: '', textBaseline: '', textAlign: '',
      measureText: (t) => ({ width: [...t].length * 10 }),
      fillText: (t, x) => drawn.push({ t, x })
    };
    api.draw(ctx, api.N0('$1{,}6\\,\\text{m}$'), 0, 0, 25);
    const comma = drawn.find((d) => d.t === ','), six = drawn.find((d) => d.t.startsWith('6'));
    if (!comma || !six) throw new Error('thiếu đoạn chữ: ' + JSON.stringify(drawn));
    near(six.x - comma.x, 10, 1e-6, 'khoảng từ "," tới "6"');
  });

  check('5. Trace: dòng T đặt nhãn đúng chỗ TeX (texLabelAt cm → labelAt px)', () => {
    eq(api.xoe(fakeTrace()).texts.length, 2, 'số dòng T');
    const res = runToe(api);
    const E = res.points.find((p) => p.id === 'E');
    if (!E.texLabelAt) throw new Error('E không có texLabelAt');
    near(E.texLabelAt.x, -0.2, 1e-3, 'E.x');
    near(E.texLabelAt.y, -0.2, 1e-3, 'E.y');
    const L = res.points.find((p) => p.id === 'L');
    near(Math.hypot(L.texLabelAt.x, L.texLabelAt.y), 0, 1e-3, 'nhãn 36° tại tâm TeX');
    const E2 = api.g9(res, 50, { x: 0, y: 0 }).points.find((p) => p.id === 'E');
    if (E2.texLabelAt) throw new Error('g9 còn texLabelAt');
    near(E2.labelAt.x, -10, 1e-3, 'labelAt.x px');
    near(E2.labelAt.y, -10, 1e-3, 'labelAt.y px');
  });

  check('6. Cung `double`: 2 viền mảnh đúng bán kính, đúng hướng; mốc góc app bị bỏ', () => {
    const res = runToe(api);
    eq(res.shapes.filter((s) => s.kind === 'angle').length, 0, 'mốc góc 30px còn lại');
    const arcs = res.shapes.filter((s) => s.kind === 'arc');
    eq(arcs.length, 2, 'số viền cung');
    const co = new Map(res.points.map((p) => [p.id, p.def]));
    const radius = (s) => Math.hypot(co.get(s.pts[1]).x - co.get(s.pts[0]).x, co.get(s.pts[1]).y - co.get(s.pts[0]).y);
    const radii = arcs.map(radius).sort((a, b) => a - b);
    const off = ((1.4 + 0.6) / 4) * (2.54 / 72);
    near(radii[0], 1 - off, 2e-3, 'viền trong');
    near(radii[1], 1 + off, 2e-3, 'viền ngoài');
    for (const s of arcs) {
      eq(s.width, 2, 'bề rộng viền (0,4pt như TeX, không phải nét dày)');
      const [c, a, b] = s.pts.map((id) => co.get(id));
      const sweep = (((Math.atan2(a.y - c.y, a.x - c.x) - Math.atan2(b.y - c.y, b.x - c.x)) % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI);
      near(sweep, Math.atan2(3, 4), 0.02, 'góc quét (cung trong góc, không phải phần bù)');
    }
    if (res.shapes.some((s) => s.width > 2.4)) throw new Error('còn nét dày: ' + JSON.stringify(res.shapes.map((s) => s.kind + ':' + s.width)));
  });

  for (const r of results) console.log(`  ${r.ok ? 'PASS' : 'FAIL'}  ${r.name}${r.ok ? '' : '\n        ' + r.err}`);
  const failed = results.filter((r) => !r.ok).length;
  console.log(`[test_tikz_label_conversion] Result: ${results.length - failed} passed, ${failed} failed.`);
  process.exit(failed ? 1 : 0);
}

try {
  console.log('[test_tikz_label_conversion] Kiểm tra nhãn, cung và nét đôi khi dựng hình TikZ...');
  main();
} catch (e) {
  console.error('[test_tikz_label_conversion] Lỗi:', e.message);
  process.exit(1);
}
// [DM-COPYRIGHT-CORE: DoMiinhMath] Copyright (c) 2026 Đỗ Miinh Math — MinNote Proprietary (TDM-Reservation: 1).
