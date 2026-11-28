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
 * Idempotent patch — 10 mẫu con trỏ chuột SVG (minnote-cursor-presets.js) cho bảng viết:
 *  1. vH (danh sách "Con trỏ chuột") + nhãn Việt/Anh sinh từ MinNoteCursorPresets (chạy lại = cập nhật).
 *  2. Cài đặt: biểu tượng xem trước từng mẫu, hiện "Cỡ con trỏ" cho mọi mẫu mn-*.
 *  3. Mọi chỗ coi "handPen" là con trỏ ảnh (luôn hiện, rê bút cảm ứng, hộp vẽ ướt, tablet) → cả mn-*.
 * Run: node scripts/apply_v930_cursor_presets_patch.js
 */
const fs = require('fs');
const path = require('path');
const P = require('../Resources/Whiteboard/assets/minnote-cursor-presets.js');

const TARGET = path.join(__dirname, '..', 'Resources', 'Whiteboard', 'assets', 'index-CTbULhps.js');
const TAG = '[v930-cursor]';
const IMG = (x) => `(${x}==="handPen"||String(${x}).startsWith("mn-"))`;
const HC = 'window.MinNoteHandCursor';

function count(src, s) { return src.split(s).length - 1; }

/** Thay thế cố định: bỏ qua nếu đã có `to`, ngược lại `from` phải xuất hiện đúng 1 lần. */
function patchFixed(src, label, from, to) {
  if (src.includes(to)) { console.log(`${TAG} ${label}: already applied.`); return src; }
  const hits = count(src, from);
  if (hits !== 1) throw new Error(`${TAG} ${label}: expected 1 anchor, found ${hits}.`);
  console.log(`${TAG} ${label}: patched.`);
  return src.replace(from, () => to);
}

/** Thay thế sinh từ dữ liệu: regex khớp cả bản gốc lẫn bản đã vá, phải khớp đúng 1 lần. */
function patchRegen(src, label, re, to) {
  const hits = (src.match(new RegExp(re.source, 'g')) || []).length;
  if (hits !== 1) throw new Error(`${TAG} ${label}: expected 1 match, found ${hits}.`);
  const next = src.replace(re, to);
  console.log(`${TAG} ${label}: ${next === src ? 'up to date' : 'written'}.`);
  return next;
}

function labelsLiteral(key) {
  return P.PRESETS.map((p) => `${JSON.stringify(p.id)}:${JSON.stringify(p[key])}`).join(',') + ',';
}

function run(src) {
  let s = src;

  s = patchRegen(s, 'vH list',
    /vH=(?:\/\*__MN_V930_CURSOR_PRESETS__\*\/)?\["pen","handPen"[^\]]*\]/,
    () => `vH=/*__MN_V930_CURSOR_PRESETS__*/${JSON.stringify(P.ALL_KINDS)}`);

  s = patchRegen(s, 'labels vi',
    /(cursors:\{pen:"Bút viết",handPen:"Tay cầm bút",)(?:\/\*__MN_CURSOR_LABELS__\*\/[^}]*?\/\*__END_MN_CURSOR_LABELS__\*\/)?(hand:"Bàn tay")/,
    (_, a, b) => `${a}/*__MN_CURSOR_LABELS__*/${labelsLiteral('name')}/*__END_MN_CURSOR_LABELS__*/${b}`);

  s = patchRegen(s, 'labels en',
    /(cursors:\{pen:"Pen",handPen:"Hand pen",)(?:\/\*__MN_CURSOR_LABELS__\*\/[^}]*?\/\*__END_MN_CURSOR_LABELS__\*\/)?(hand:"Hand")/,
    (_, a, b) => `${a}/*__MN_CURSOR_LABELS__*/${labelsLiteral('nameEn')}/*__END_MN_CURSOR_LABELS__*/${b}`);

  // Ảnh xem trước 28×28 như icon SVG sẵn có; style inline thắng `.paper-choice img {54×76, viền}` của ô chọn giấy.
  s = patchRegen(s, 'settings icon',
    /children:\[(?:window\.MinNoteCursorPresets&&window\.MinNoteCursorPresets\.has\(Ne\)\?h\.jsx\("img",\{[^{}]*\{[^{}]*\}\}\):)?Ne==="pen"\|\|Ne==="handPen"\?h\.jsx\(oe\.pencil,\{\}\):Ne==="hand"/,
    () => 'children:[window.MinNoteCursorPresets&&window.MinNoteCursorPresets.has(Ne)?h.jsx("img",{src:window.MinNoteCursorPresets.iconUrl(Ne),alt:"",draggable:!1,style:{flex:"none",display:"block",width:28,height:28,border:"none",objectFit:"contain"}}):Ne==="pen"||Ne==="handPen"?h.jsx(oe.pencil,{}):Ne==="hand"');

  s = patchFixed(s, 'settings size row',
    '(_==="pen"||_==="handPen"||_==="dot")&&h.jsxs(h.Fragment,{children:[h.jsx("h4",{children:kt.cursorSize})',
    '(_==="pen"||_==="handPen"||_==="dot"||String(_).startsWith("mn-"))&&h.jsxs(h.Fragment,{children:[h.jsx("h4",{children:kt.cursorSize})');

  s = patchFixed(s, 'board cursor css (vpe)',
    `function vpe(e,t){if(e==="handPen")return ${HC}&&typeof ${HC}.getNativeCursorCss==="function"?${HC}.getNativeCursorCss(t):"default";`,
    `function vpe(e,t){if(${IMG('e')})return ${HC}&&typeof ${HC}.getNativeCursorCss==="function"?${HC}.getNativeCursorCss(t,e):"default";`);

  s = patchFixed(s, 'tablet cursor (Ooe)',
    `const isHP=e==="handPen"&&${HC}&&typeof ${HC}.getTabletCursorInfo==="function";const hpInfo=isHP?${HC}.getTabletCursorInfo(t):null;`,
    `const isHP=${IMG('e')}&&${HC}&&typeof ${HC}.getTabletCursorInfo==="function";const hpInfo=isHP?${HC}.getTabletCursorInfo(t,e):null;`);

  s = patchFixed(s, 'tipBoxNow bounds',
    `if(this.host&&this.host.dataset&&this.host.dataset.cursor==="handPen"){const _m=${HC}&&typeof ${HC}.getNativeTipMetrics==="function"?${HC}.getNativeTipMetrics(o):{w:96,h:108};return{x0:t*(n.sx-16),y0:t*(n.sy-20),x1:t*(n.sx+_m.w+20),y1:t*(n.sy+_m.h+20)};}`,
    `const _ck=this.host&&this.host.dataset?this.host.dataset.cursor:"";if(${IMG('_ck')}){const _m=${HC}&&typeof ${HC}.getNativeTipMetrics==="function"?${HC}.getNativeTipMetrics(o,_ck):{w:96,h:108};const _nx=_m.nibX||0,_ny=_m.nibY||0;return{x0:t*(n.sx-_nx-20),y0:t*(n.sy-_ny-24),x1:t*(n.sx-_nx+_m.w+20),y1:t*(n.sy-_ny+_m.h+20)};}`);

  s = patchFixed(s, 'paintPenTip hover',
    'const _handHover=i==="handPen"&&!!o&&!s;',
    `const _handHover=${IMG('i')}&&!!o&&!s;`);

  s = patchFixed(s, 'paintPenTip draw',
    `i==="handPen"&&${HC}&&typeof ${HC}.paintNativeTip==="function"?${HC}.paintNativeTip(t,this.cursorScale):`,
    `${IMG('i')}&&${HC}&&typeof ${HC}.paintNativeTip==="function"?${HC}.paintNativeTip(t,this.cursorScale,i):`);

  const DS = 'this.host.dataset.cursor';
  s = patchFixed(s, 'showPointer keep visible',
    `this.host&&this.host.dataset&&${DS}==="handPen"||(this.pointerTimer=`,
    `this.host&&this.host.dataset&&${IMG(DS)}||(this.pointerTimer=`);

  s = patchFixed(s, 'stylus hover tip',
    `const _isPenHand=t.pointerType==="pen"&&this.host&&this.host.dataset&&${DS}==="handPen";`,
    `const _isPenHand=t.pointerType==="pen"&&this.host&&this.host.dataset&&${IMG(DS)};`);

  s = patchFixed(s, 'hoverAt keep cursor',
    `const _kh=this.host&&this.host.dataset&&${DS}==="handPen";`,
    `const _kh=this.host&&this.host.dataset&&${IMG(DS)};`);

  s = patchFixed(s, 'pen up keep tip',
    `this.penTip=(this.host&&this.host.dataset&&${DS}==="handPen"&&this.penTip)?`,
    `this.penTip=(this.host&&this.host.dataset&&${IMG(DS)}&&this.penTip)?`);

  return s;
}

if (require.main === module) {
  const src = fs.readFileSync(TARGET, 'utf8');
  let out;
  try {
    out = run(src);
  } catch (err) {
    console.error(err.message);
    process.exit(1);
  }
  if (out !== src) {
    fs.writeFileSync(TARGET, out, 'utf8');
    console.log(`${TAG} wrote ${path.relative(process.cwd(), TARGET)}`);
  } else {
    console.log(`${TAG} no changes.`);
  }
}

module.exports = { run };
/* [DM-COPYRIGHT-CORE: DoMiinhMath] Copyright (c) 2026 Đỗ Miinh Math — MinNote Proprietary (TDM-Reservation: 1). */
