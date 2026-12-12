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
 * Số liệu đối chiếu cho bút "Vẽ lên màn hình": chạy CHÍNH các hàm dựng nét của bảng viết (trong index-*.js)
 * trên vài nét mẫu, ghi ra JSON để scripts/test_screen_ink.ps1 so với bản C# (Views/SmoothInk.cs).
 * Run: node scripts/screen_ink_parity.js <out.json>
 */
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const ASSETS = path.join(__dirname, '..', 'Resources', 'Whiteboard', 'assets');
// Tên đã nén trong bundle hiện tại: dựng lại bundle thì đổi tên ở đây (script báo rõ tên nào thiếu)
const FUNCS = { smooth: 'xZ', samples: 'MZ', radius: 'AI', brushTaper: 'KN', outline: 'LS' };
const CONSTS = ['PI', 'gZ', 'wZ', 'NI', '$I'];

function findBundle() {
  const name = fs.readdirSync(ASSETS).find((f) => /^index-[A-Za-z0-9_-]+\.js$/.test(f));
  if (!name) throw new Error('Không tìm thấy assets/index-*.js');
  return fs.readFileSync(path.join(ASSETS, name), 'utf8');
}

function grabFunction(src, name) {
  const at = src.indexOf(`function ${name}(`);
  if (at < 0) throw new Error(`Bundle không còn hàm ${name}(): cập nhật FUNCS trong screen_ink_parity.js`);
  let depth = 0;
  for (let j = src.indexOf('{', at); j < src.length; j++) {
    if (src[j] === '{') depth++;
    else if (src[j] === '}' && --depth === 0) return src.slice(at, j + 1);
  }
  throw new Error(`Hàm ${name}() không đóng ngoặc`);
}

function grabConst(src, name) {
  const re = new RegExp(`[,; ]${name.replace(/\$/g, '\\$')}=`);
  const m = re.exec(src);
  if (!m) throw new Error(`Bundle không còn hằng ${name}: cập nhật CONSTS trong screen_ink_parity.js`);
  const start = m.index + 1;
  let depth = 0;
  for (let j = start + name.length + 1; j < src.length; j++) {
    const ch = src[j];
    if ('([{'.includes(ch)) depth++;
    else if (')]}'.includes(ch)) depth--;
    else if ((ch === ',' || ch === ';') && depth === 0) return src.slice(start, j);
  }
  throw new Error(`Hằng ${name} không kết thúc`);
}

/** Path2D giả: ghi lại các lệnh moveTo / lineTo / arc / closePath. */
function recorder() {
  const ops = [];
  return {
    ops,
    moveTo: (x, y) => ops.push(['M', x, y]),
    lineTo: (x, y) => ops.push(['L', x, y]),
    arc: (cx, cy, r, a0, a1, ccw) => ops.push(['A', cx, cy, r, a0, a1, !!ccw]),
    closePath: () => ops.push(['Z'])
  };
}

function loadEngine() {
  const src = findBundle();
  const code = CONSTS.map((c) => `var ${grabConst(src, c)};`).join('\n') + '\n' +
    Object.values(FUNCS).map((f) => grabFunction(src, f)).join('\n') + '\n' +
    `engine = { samples: ${FUNCS.samples}, outline: ${FUNCS.outline} };`;
  const ctx = { Math, Float64Array, engine: null };
  vm.runInNewContext(code, ctx);
  return ctx.engine;
}

/** Nét mẫu cố định (không ngẫu nhiên) để hai bên cùng đầu vào. */
function samplePath(count, pressure) {
  const pts = [];
  for (let i = 0; i < count; i++) {
    const x = 20 + i * 3.7 + (i % 3) * 0.6;
    const y = 80 + Math.sin(i / 4) * 25 + ((i * 7) % 5) * 0.8;
    pts.push(x, y, pressure(i));
  }
  return pts;
}

/** Nhánh vẽ như bảng viết: chấm / viền tô kín / đường đều. */
function modeOf(stroke, s) {
  const n = s.length / 3;
  if (n === 1) return 'dot';
  if (stroke.kind === 'highlighter') return 'outline';
  if (s.some((v, i) => i % 3 === 2 && Math.abs(v - s[2]) > 0.01)) return 'outline';
  return 'line';
}

function run(out) {
  const engine = loadEngine();
  const cases = [
    { name: 'chuột (lực 0,5)', kind: 'pen', width: 4.5, pts: samplePath(40, () => 0.5) },
    { name: 'bút có lực nhấn', kind: 'pen', width: 4.5, pts: samplePath(40, (i) => 0.2 + 0.7 * Math.abs(Math.sin(i / 6))) },
    { name: 'dạ quang', kind: 'highlighter', width: 22.5, pts: samplePath(30, () => 0.5) },
    { name: 'góc gấp', kind: 'pen', width: 8, pts: [10, 10, 0.3, 60, 10, 0.6, 61, 60, 0.9, 10, 62, 0.4] },
    { name: 'một chấm', kind: 'pen', width: 4.5, pts: [50, 50, 0.5] },
    { name: 'hai điểm', kind: 'pen', width: 2.5, pts: [5, 5, 0.5, 30, 12, 0.5] }
  ].map((c) => {
    const stroke = { kind: c.kind, pen: 'ballpoint', width: c.width, pts: c.pts, smooth: 1 };
    const s = engine.samples(stroke);
    const mode = modeOf(stroke, s);
    let ops = [];
    if (mode === 'outline') {
      const rec = recorder();
      engine.outline(rec, s);
      ops = rec.ops;
    }
    return { name: c.name, highlighter: c.kind === 'highlighter', width: c.width, raw: c.pts, discs: s, mode, ops };
  });
  fs.writeFileSync(out, JSON.stringify({ cases }));
  console.log(`[screen-ink-parity] ${cases.length} nét mẫu -> ${out}`);
}

if (require.main === module) {
  try {
    const out = process.argv[2];
    if (!out) throw new Error('Thiếu đường dẫn tệp JSON ra');
    run(out);
  } catch (e) {
    console.error('[screen-ink-parity] Lỗi:', e.message);
    process.exit(1);
  }
}

module.exports = { loadEngine };
// [DM-COPYRIGHT-CORE: DoMiinhMath] Copyright (c) 2026 Đỗ Miinh Math — MinNote Proprietary (TDM-Reservation: 1).
