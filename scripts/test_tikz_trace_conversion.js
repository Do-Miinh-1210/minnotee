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
'use strict';

const fs = require('fs');
const path = require('path');
const vm = require('vm');

const ROOT = path.resolve(__dirname, '..');
const bundle = fs.readFileSync(path.join(ROOT, 'Resources', 'Whiteboard', 'assets', 'index-CTbULhps.js'), 'utf8');
const aiGeo = fs.readFileSync(path.join(ROOT, 'Resources', 'Whiteboard', 'assets', 'minnote-ai-geo.js'), 'utf8');

const iStart = bundle.indexOf('const tE=2.54/72');
const iEnd = bundle.indexOf('const d2=26,joe=1e3');
if (iStart === -1 || iEnd === -1) throw new Error('Could not locate trace parser block in index-CTbULhps.js');
const traceCode = bundle.slice(iStart, iEnd);

const iRefStart = aiGeo.indexOf('function dist2D(');
const iRefEnd = aiGeo.indexOf('if (hasWindow) {', iRefStart);
if (iRefStart === -1 || iRefEnd === -1) throw new Error('Could not locate refineTikzConstraints in minnote-ai-geo.js');
const refCode = aiGeo.slice(iRefStart, iRefEnd);

function evalTt(g) {
  const pts = g.points;
  const cache = new Map();
  const visiting = new Set();
  const get = (id) => {
    if (cache.has(id)) return cache.get(id);
    if (visiting.has(id)) return null;
    const p = pts[id];
    if (!p || !p.def) return null;
    visiting.add(id);
    let r = null;
    const d = p.def;
    if (d.t === 'free') r = { x: d.x, y: d.y };
    else if (d.t === 'mid') {
      const a = get(d.a), b = get(d.b);
      if (a && b) r = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
    } else if (d.t === 'on') {
      const a = get(d.a), b = get(d.b);
      if (a && b) r = { x: a.x + (b.x - a.x) * d.k, y: a.y + (b.y - a.y) * d.k };
    } else if (d.t === 'inter' && !d.c1 && !d.c2) {
      const a = get(d.l1[0]), b = get(d.l1[1]), c = get(d.l2[0]), e = get(d.l2[1]);
      if (a && b && c && e) {
        const dx1 = b.x - a.x, dy1 = b.y - a.y, dx2 = e.x - c.x, dy2 = e.y - c.y;
        const den = dx1 * dy2 - dy1 * dx2;
        if (Math.abs(den) > 1e-12) {
          const t = ((c.x - a.x) * dy2 - (c.y - a.y) * dx2) / den;
          r = { x: a.x + t * dx1, y: a.y + t * dy1 };
        }
      }
    } else if (d.t === 'foot') {
      const a = get(d.a), b = get(d.b), q = get(d.p);
      if (a && b && q) {
        const dx = b.x - a.x, dy = b.y - a.y, l2 = dx * dx + dy * dy;
        if (l2 > 1e-12) {
          const t = ((q.x - a.x) * dx + (q.y - a.y) * dy) / l2;
          r = { x: a.x + t * dx, y: a.y + t * dy };
        }
      }
    }
    visiting.delete(id);
    if (r) cache.set(id, r);
    return r;
  };
  for (const id of Object.keys(pts)) get(id);
  return cache;
}

const K = {
  Tt: evalTt,
  Om(def) {
    if (!def) return [];
    if (def.t === 'mid' || def.t === 'on') return [def.a, def.b];
    if (def.t === 'foot') return [def.p, def.a, def.b];
    if (def.t === 'inter') return [...(def.l1 || []), ...(def.l2 || [])];
    return [];
  }
};

const ctx = {
  Math, Number, Array, Object, Map, Set, String, RegExp, console, JSON,
  Tt: evalTt,
  getKernel: () => K,
  window: {}
};
ctx.globalThis = ctx;
vm.createContext(ctx);
vm.runInContext(refCode + '; window.__mnRefineTikzConstraints = refineTikzConstraints;', ctx);
vm.runInContext(traceCode + '; globalThis._xoe = xoe; globalThis._Toe = Toe; globalThis._Soe = Soe;', ctx);

let passed = 0;
let failed = 0;

function test(name, fn) {
  try {
    fn();
    console.log(`  PASS  ${name}`);
    passed++;
  } catch (err) {
    console.error(`  FAIL  ${name}\n        ${err.message}`);
    failed++;
  }
}

function assert(cond, msg) {
  if (!cond) throw new Error(msg);
}

// Helper: emit exact PDF circle path (as pdflatex pgfsys-pdftex does)
function pdfCircle(cx, cy, r) {
  const k = r * 0.55228475;
  return [
    `${cx} ${cy} m`,
    `${cx + r} ${cy} m`,
    `${cx + r} ${cy + k} ${cx + k} ${cy + r} ${cx} ${cy + r} c`,
    `${cx - k} ${cy + r} ${cx - r} ${cy + k} ${cx - r} ${cy} c`,
    `${cx - r} ${cy - k} ${cx - k} ${cy - r} ${cx} ${cy - r} c`,
    `${cx + k} ${cy - r} ${cx + r} ${cy - k} ${cx + r} ${cy} c`,
    'h',
    `${cx} ${cy} m`
  ].join('\n');
}

function runTrace(traceTxt) {
  const parsed = ctx._xoe(traceTxt);
  let idn = 0;
  const fig = ctx._Toe({ points: [], shapes: [], names: {} }, parsed, { color: '#000000', width: 2 }, () => 'p' + (++idn), () => '');
  const post = evalTt({ points: Object.fromEntries(fig.points.map(p => [p.id, p])), shapes: fig.shapes });
  return { parsed, fig, post };
}

console.log('[test_tikz_trace_conversion] Verifying TikZ trace -> editable geometry fixes...');

test('1. Soe detects exact circle (0,0) circle (3.6cm) and arc(0:360) without centroid bias', () => {
  const R = 102.04736; // 3.6 cm in bp
  const trace = `q\nC+ 0.94 g 0.94 G\n${pdfCircle(0, 0, R)}\nf\nC-\nQ\nq\n1 w\n${pdfCircle(0, 0, R)}\nS\nQ`;
  const { fig, post } = runTrace(trace);
  const circles = fig.shapes.filter(s => s.kind === 'circle');
  assert(circles.length === 2, `Expected 2 circles (fill base + stroke rim), got ${circles.length}`);
  assert(circles[0].fill === '#f0f0f0' && circles[0].width === 0, 'First circle must be fill-only #f0f0f0');
  assert(!circles[1].fill && circles[1].width > 0, 'Second circle must be stroked outer border');
  const o = post.get(circles[0].pts[0]), rPt = post.get(circles[0].pts[1]);
  const r = Math.hypot(rPt.x - o.x, rPt.y - o.y);
  assert(Math.abs(o.x) < 1e-3 && Math.abs(o.y) < 1e-3 && Math.abs(r - 3.6) < 0.02, `Bad circle center/radius: (${o.x},${o.y}) r=${r}`);
});

test('2. PDF clipping (W n) clips overflowing outer pentagons cleanly to circle radius R', () => {
  const R = 102.04736; // 3.6 cm
  const trace = [
    'q',
    pdfCircle(0, 0, R), 'W', 'n',
    'q', 'C+ 0 g 0 G', '0.8 w',
    '0 69.45 m', '30.25 83.11 l', '37.67 121.89 l', '-37.67 121.89 l', '-30.25 83.11 l', 'h', 'B',
    'C-', 'Q',
    'Q',
    'q', '1 w', pdfCircle(0, 0, R), 'S', 'Q'
  ].join('\n');
  const { fig, post } = runTrace(trace);
  const filledPolys = fig.shapes.filter(s => s.kind === 'polygon' && s.fill);
  assert(filledPolys.length === 1, `Expected 1 clipped filled pentagon, got ${filledPolys.length}`);
  let maxR = 0;
  for (const p of post.values()) maxR = Math.max(maxR, Math.hypot(p.x, p.y));
  assert(maxR <= 3.63, `Clipped vertices overflowed circle! maxR=${maxR.toFixed(3)}`);
});

test('3. Filled shapes with curved edges (arc/sector/Bezier) preserve fill color and alpha', () => {
  const trace = [
    'q',
    'C+ 0 0 1 rg 0 0 1 RG',
    '/pgf@ca0.25 gs',
    '0 0 m',
    '56.6929 0 l',
    '56.6929 31.311 31.311 56.6929 0 56.6929 c',
    'h',
    'f',
    'C-',
    'Q'
  ].join('\n');
  const { fig } = runTrace(trace);
  const polys = fig.shapes.filter(s => s.kind === 'polygon' && s.fill);
  assert(polys.length === 1, `Expected 1 filled curved sector polygon, got ${polys.length}`);
  assert(polys[0].fill === 'rgba(0,0,255,0.25)', `Expected rgba(0,0,255,0.25), got ${polys[0].fill}`);
});

test('4. tee renderer fills circle shapes and clears path for fill-only width===0 circles', () => {
  assert(
    bundle.includes('case"circle":e.arc(s[0].x,s[0].y,Math.hypot(s[1].x-s[0].x,s[1].y-s[0].y),0,Math.PI*2),t.fill&&(e.fillStyle=t.fill,e.fill()),t.width===0&&t.fill&&e.beginPath();break;'),
    'tee case"circle" must render t.fill and reset path when t.width===0'
  );
});

test('5. refineTikzConstraints never creates spikes on dense curved polygons (maxDrift guard)', () => {
  // Build a tricky figure with 5 arced pentagons whose chords previously caused 63cm spikes!
  const R = 102.04736; // 3.6 cm
  const lines = ['q', 'C+ 0.94 g 0.94 G', pdfCircle(0, 0, R), 'f', 'C-', 'Q'];
  for (let k = 0; k < 5; k++) {
    const a = (90 + 72 * k) * Math.PI / 180;
    const d = 20 * Math.PI / 180;
    const p1x = Math.cos(a) * 69.45, p1y = Math.sin(a) * 69.45;
    const p2x = Math.cos(a - d) * 88.44, p2y = Math.sin(a - d) * 88.44;
    const p3x = Math.cos(a - 0.42) * R, p3y = Math.sin(a - 0.42) * R;
    const p4x = Math.cos(a + 0.42) * R, p4y = Math.sin(a + 0.42) * R;
    const p5x = Math.cos(a + d) * 88.44, p5y = Math.sin(a + d) * 88.44;
    // Exact circular arc control point scale for half-angle 0.42 rad
    const cScale = R / Math.cos(0.42 / 2);
    const c1x = Math.cos(a - 0.21) * cScale, c1y = Math.sin(a - 0.21) * cScale;
    const c2x = Math.cos(a + 0.21) * cScale, c2y = Math.sin(a + 0.21) * cScale;
    lines.push('q', 'C+ 0 g 0 G', '0.8 w',
      `${p1x.toFixed(3)} ${p1y.toFixed(3)} m`,
      `${p2x.toFixed(3)} ${p2y.toFixed(3)} l`,
      `${p3x.toFixed(3)} ${p3y.toFixed(3)} l`,
      `${c1x.toFixed(3)} ${c1y.toFixed(3)} ${c2x.toFixed(3)} ${c2y.toFixed(3)} ${p4x.toFixed(3)} ${p4y.toFixed(3)} c`,
      `${p5x.toFixed(3)} ${p5y.toFixed(3)} l`,
      'h', 'B', 'C-', 'Q');
  }
  lines.push('q', '1 w', pdfCircle(0, 0, R), 'S', 'Q');
  const { fig, post } = runTrace(lines.join('\n'));
  const filledPolys = fig.shapes.filter(s => s.kind === 'polygon' && s.fill);
  assert(filledPolys.length === 5, `Expected 5 filled curved pentagons, got ${filledPolys.length}`);
  let maxR = 0;
  for (const p of post.values()) maxR = Math.max(maxR, Math.hypot(p.x, p.y));
  assert(maxR <= 3.65, `Spike detected after refineTikzConstraints! maxR=${maxR.toFixed(3)}`);
});

console.log(`[test_tikz_trace_conversion] Result: ${passed} passed, ${failed} failed.`);
if (failed > 0) process.exit(1);
// [DM-COPYRIGHT-CORE: DoMiinhMath] Copyright (c) 2026 Đỗ Miinh Math — MinNote Proprietary (TDM-Reservation: 1).
