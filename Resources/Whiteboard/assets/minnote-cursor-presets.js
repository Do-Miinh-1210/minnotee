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
 * MinNote — 10 mẫu con trỏ chuột vẽ bằng SVG (bên cạnh "Tay cầm bút").
 * - Mỗi mẫu: id `mn-*`, tên Việt/Anh, emoji cho thông báo, cỡ gốc (CSS px ở cỡ "Nhỏ"),
 *   điểm nóng `tip` (toạ độ viewBox 48×48) đặt đúng đầu bút / tâm ngắm.
 * - Nét tối + viền trắng (halo) + mép mờ: rõ trên nền sáng lẫn nền tối.
 * - "Cỡ con trỏ" trong Cài đặt nhân cùng tỉ lệ với Tay cầm bút (64/76/88/100 ÷ 64).
 * - Lựa chọn lưu ở localStorage "cursor" (chung khoá với bảng viết), kiểm hợp lệ khi đọc.
 * Chạy được trong Node (module.exports) để kiểm thử: scripts/test_cursor_presets.js
 */
(function (root, factory) {
  'use strict';
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) root.MinNoteCursorPresets = api;
})(typeof window !== 'undefined' ? window : null, function () {
  'use strict';

  const VB = 48;
  const HAND_ID = 'handPen';
  const STORAGE_KEY = 'cursor';
  const MAX_PHYS_PX = 124; // Windows/WebView2 bỏ con trỏ > 128 px vật lý
  const HAND_HEIGHTS = [64, 76, 88, 100]; // Nhỏ / Vừa / To / Rất to của Tay cầm bút
  const INK = '#0f172a';
  const PEN_ROT = 'rotate(-45 3 45)'; // bút vẽ ngang (đầu bút trái) rồi xoay chéo, đầu bút giữ nguyên tại (3,45)

  /** Lớp nền chung: mép mờ + viền trắng quanh hình bóng `#s` (khai báo trong defs). */
  const HALO =
    '<use href="#s" fill="none" stroke="rgba(15,23,42,.28)" stroke-width="5" stroke-linejoin="round"/>' +
    '<use href="#s" fill="#fff" stroke="#fff" stroke-width="3.2" stroke-linejoin="round"/>';

  function penArt(silhouette, body, defs) {
    return `<defs>${defs || ''}<path id="s" d="${silhouette}"/></defs><g transform="${PEN_ROT}">${HALO}${body}</g>`;
  }

  function rulerTicks() {
    let d = '';
    for (let k = 1; k <= 20; k += 1) {
      const x = 3 + 2.5 * k;
      const len = k % 4 === 0 ? 3.3 : (k % 2 === 0 ? 2.3 : 1.5);
      d += `M${x} 41.5V${(41.5 + len).toFixed(1)}`;
    }
    return d;
  }

  const ART = {
    'mn-pencil': penArt(
      'M3 45L14 41H54.5a2 2 0 0 1 2 2V47a2 2 0 0 1-2 2H14Z',
      `<path d="M3 45L14 41V49Z" fill="#f6d2a8" stroke="${INK}" stroke-width="1.1" stroke-linejoin="round"/>` +
      '<path d="M3 45L7.4 43.4V46.6Z" fill="#1e293b"/>' +
      `<rect x="14" y="41" width="32" height="8" fill="#facc15" stroke="${INK}" stroke-width="1.1"/>` +
      '<path d="M14 43.7H46M14 46.3H46" stroke="#ca8a04" stroke-width=".8"/>' +
      '<path d="M15 42.1H45" stroke="#fef9c3" stroke-width=".9"/>' +
      `<rect x="46" y="40.6" width="5" height="8.8" fill="#cbd5e1" stroke="${INK}" stroke-width="1.1"/>` +
      '<path d="M47.7 40.9V49.1M49.3 40.9V49.1" stroke="#64748b" stroke-width=".7"/>' +
      `<path d="M51 40.8H54.5a2 2 0 0 1 2 2V47.2a2 2 0 0 1-2 2H51Z" fill="#f9a8d4" stroke="${INK}" stroke-width="1.1"/>`
    ),
    'mn-fountain': penArt(
      'M3 45L9 42.2L16 41.3V40.3H49.5A4.7 4.7 0 0 1 49.5 49.7H16V48.7L9 47.8Z',
      `<path d="M3 45L9 42.2L16.5 41.4V48.6L9 47.8Z" fill="url(#g)" stroke="${INK}" stroke-width="1.05" stroke-linejoin="round"/>` +
      '<path d="M3.9 45H11" stroke="#78350f" stroke-width=".9" stroke-linecap="round"/>' +
      '<circle cx="11.8" cy="45" r=".95" fill="#78350f"/>' +
      `<rect x="16" y="41.3" width="7" height="7.4" rx="1" fill="#111827" stroke="${INK}" stroke-width="1.05"/>` +
      `<path d="M23 40.3H49.5A4.7 4.7 0 0 1 49.5 49.7H23Z" fill="url(#b)" stroke="${INK}" stroke-width="1.1"/>` +
      `<rect x="24" y="40.3" width="2.2" height="9.4" fill="#f59e0b" stroke="${INK}" stroke-width=".6"/>` +
      '<path d="M28 42.2H48" stroke="#93c5fd" stroke-width=".9" stroke-linecap="round"/>' +
      `<path d="M30 39.6H46.5a1 1 0 0 1 0 2H30Z" fill="#e2e8f0" stroke="${INK}" stroke-width=".8"/>`,
      '<linearGradient id="g" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fde68a"/><stop offset="1" stop-color="#d97706"/></linearGradient>' +
      '<linearGradient id="b" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#3b82f6"/><stop offset="1" stop-color="#1e3a8a"/></linearGradient>'
    ),
    'mn-highlighter': penArt(
      'M3 43.4L9 42V41H13V39.5H49a2.5 2.5 0 0 1 2.5 2.5V48a2.5 2.5 0 0 1-2.5 2.5H13V49H9V48L3 46.6Z',
      `<path d="M3 43.4L9.3 42V48L3 46.6Z" fill="#ecfc5a" stroke="${INK}" stroke-width="1.05" stroke-linejoin="round"/>` +
      `<rect x="9" y="41" width="4.4" height="8" fill="#65a30d" stroke="${INK}" stroke-width="1.05"/>` +
      `<path d="M13 39.5H49a2.5 2.5 0 0 1 2.5 2.5V48a2.5 2.5 0 0 1-2.5 2.5H13Z" fill="url(#h)" stroke="${INK}" stroke-width="1.1"/>` +
      `<rect x="13" y="39.5" width="8" height="11" fill="#4d7c0f" stroke="${INK}" stroke-width="1.1"/>` +
      '<path d="M24 41.7H48" stroke="#f7fee7" stroke-width="1.2" stroke-linecap="round"/>',
      '<linearGradient id="h" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#d9f99d"/><stop offset="1" stop-color="#84cc16"/></linearGradient>'
    ),
    'mn-chalk': penArt(
      'M3 45C3 43.2 5.2 41.6 8.5 41.3H41a1.6 3.7 0 0 1 0 7.4H8.5C5.2 48.4 3 46.8 3 45Z',
      '<path d="M3 45C3 43.2 5.2 41.6 8.5 41.3H41a1.6 3.7 0 0 1 0 7.4H8.5C5.2 48.4 3 46.8 3 45Z" fill="#f8fafc" stroke="#475569" stroke-width="1.1"/>' +
      '<path d="M9 46.6H41V48.6H8.5C7 48.5 6 48.1 5.4 47.6Z" fill="#e2e8f0"/>' +
      '<ellipse cx="41" cy="45" rx="1.6" ry="3.7" fill="#e2e8f0" stroke="#475569" stroke-width="1"/>' +
      '<path d="M14 43.1H20M24 44.3H31M18 46H23" stroke="#cbd5e1" stroke-width=".7" stroke-linecap="round"/>' +
      '<circle cx="5.5" cy="50" r=".9" fill="#94a3b8"/><circle cx="9" cy="51.3" r=".7" fill="#94a3b8"/>'
    ),
    'mn-ruler':
      '<defs><path id="s" d="M3 41.5H57V47.5H3Z"/></defs><g transform="rotate(-45 3 41.5)">' + HALO +
      `<path d="M3 41.5H57V47.5H3Z" fill="#a5f3fc" stroke="${INK}" stroke-width="1.1" stroke-linejoin="miter"/>` +
      `<path d="${rulerTicks()}" stroke="${INK}" stroke-width=".7"/>` +
      '<path d="M3 41.5V47.5" stroke="#dc2626" stroke-width="1.3"/>' +
      '<path d="M3 41.5L6.4 41.5L3 44.9Z" fill="#dc2626"/>' +
      '<path d="M8 46.4H55" stroke="#ecfeff" stroke-width=".9"/></g>',
    'mn-compass':
      '<g fill="none" stroke-linecap="round" stroke-linejoin="round">' +
      '<path d="M24 10L10 36.5M24 10L39.1 39.3" stroke="rgba(15,23,42,.28)" stroke-width="8.6"/>' +
      '<path d="M24 10L10 36.5M24 10L39.1 39.3" stroke="#fff" stroke-width="7"/>' +
      '<path d="M39.1 39.3L42 45M24 4.5V8" stroke="#fff" stroke-width="4.2"/>' +
      '<path d="M7.6 37L11 38.7L5 46Z" stroke="#fff" stroke-width="3.2"/>' +
      `<path d="M24 10L10 36.5M24 10L39.1 39.3" stroke="${INK}" stroke-width="4.6"/>` +
      '<path d="M24 10L10 36.5M24 10L39.1 39.3" stroke="#94a3b8" stroke-width="2.4"/>' +
      `<path d="M39.1 39.3L42 45" stroke="${INK}" stroke-width="1.3"/>` +
      `<path d="M10.5 35.6L9.4 37.7" stroke="${INK}" stroke-width="5"/>` +
      '<path d="M10.5 35.6L9.4 37.7" stroke="#f59e0b" stroke-width="3.2"/></g>' +
      `<path d="M7.6 37L11 38.7L5 46Z" fill="#f6d2a8" stroke="${INK}" stroke-width="1" stroke-linejoin="round"/>` +
      '<path d="M6 42.3L7.4 43.1L5 46Z" fill="#1e293b"/>' +
      `<rect x="22.5" y="1.8" width="3" height="5.6" rx="1.2" fill="#1e293b" stroke="#fff" stroke-width="1.2"/>` +
      '<circle cx="24" cy="10" r="4.3" fill="#fff" stroke="#fff" stroke-width="2.6"/>' +
      `<circle cx="24" cy="10" r="4.3" fill="url(#m)" stroke="${INK}" stroke-width="1.1"/>` +
      `<circle cx="24" cy="10" r="1.3" fill="${INK}"/>` +
      '<defs><linearGradient id="m" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#f1f5f9"/><stop offset="1" stop-color="#64748b"/></linearGradient></defs>',
    'mn-crosshair':
      '<g fill="none" stroke-linecap="round">' +
      '<path d="M24 3V17M24 31V45M3 24H17M31 24H45" stroke="rgba(15,23,42,.28)" stroke-width="5.4"/>' +
      '<path d="M24 3V17M24 31V45M3 24H17M31 24H45" stroke="#fff" stroke-width="4"/>' +
      '<circle cx="24" cy="24" r="10" stroke="#fff" stroke-width="3.6"/>' +
      `<path d="M24 3V17M24 31V45M3 24H17M31 24H45" stroke="${INK}" stroke-width="1.7"/>` +
      '<circle cx="24" cy="24" r="10" stroke="#2563eb" stroke-width="1.4"/></g>' +
      `<circle cx="24" cy="24" r="2.8" fill="#fff" stroke="rgba(15,23,42,.35)" stroke-width=".6"/>` +
      '<circle cx="24" cy="24" r="1.7" fill="#ef4444"/>',
    'mn-laser':
      '<defs><radialGradient id="w"><stop offset="0" stop-color="#ef4444" stop-opacity=".62"/><stop offset=".5" stop-color="#ef4444" stop-opacity=".22"/><stop offset="1" stop-color="#ef4444" stop-opacity="0"/></radialGradient>' +
      '<radialGradient id="c" cx=".38" cy=".35" r=".72"><stop offset="0" stop-color="#fff1f2"/><stop offset=".35" stop-color="#f87171"/><stop offset="1" stop-color="#b91c1c"/></radialGradient></defs>' +
      '<circle cx="24" cy="24" r="22" fill="url(#w)"/>' +
      '<circle cx="24" cy="24" r="8" fill="#fff" stroke="rgba(15,23,42,.5)" stroke-width="1"/>' +
      '<circle cx="24" cy="24" r="6.2" fill="url(#c)"/>',
    'mn-magnifier':
      '<g fill="none" stroke-linecap="round">' +
      '<path d="M28.5 28.5L43 43" stroke="rgba(15,23,42,.28)" stroke-width="10.4"/>' +
      '<path d="M28.5 28.5L43 43" stroke="#fff" stroke-width="9"/>' +
      '<circle cx="19" cy="19" r="12.5" stroke="rgba(15,23,42,.28)" stroke-width="7.6"/>' +
      '<circle cx="19" cy="19" r="12.5" stroke="#fff" stroke-width="6.2"/>' +
      `<path d="M28.5 28.5L43 43" stroke="${INK}" stroke-width="7.2"/>` +
      '<path d="M31 31L43 43" stroke="#92400e" stroke-width="4.8"/>' +
      `<path d="M27.6 27.6L31 31" stroke="#94a3b8" stroke-width="4.8" stroke-linecap="butt"/></g>` +
      '<circle cx="19" cy="19" r="12.5" fill="rgba(224,242,254,.55)"/>' +
      `<circle cx="19" cy="19" r="12.5" fill="none" stroke="${INK}" stroke-width="3"/>` +
      '<circle cx="19" cy="19" r="10.9" fill="none" stroke="#94a3b8" stroke-width=".8"/>' +
      '<path d="M11.6 15.2A8.6 8.6 0 0 1 15.4 11.3" fill="none" stroke="#fff" stroke-width="1.6" stroke-linecap="round"/>' +
      `<path d="M19 16.2V21.8M16.2 19H21.8" stroke="${INK}" stroke-width="1" stroke-linecap="round"/>` +
      '<circle cx="19" cy="19" r=".95" fill="#ef4444"/>',
    'mn-finger':
      '<defs><path id="s" d="M13 7A4 4 0 0 1 21 7V20.6C21 18.4 26 18.4 26 21C26 19 31 19 31 21.4C31 19.8 36 20 36 23V33C36 38 33 41 29 41H19C15 41 13 39 11.5 36L6.5 27.5C5.5 25.5 7 23.5 9 24.5L13 28Z"/>' +
      '<linearGradient id="k" x1="0" y1="0" x2=".6" y2="1"><stop offset="0" stop-color="#fde3c8"/><stop offset="1" stop-color="#eaa877"/></linearGradient></defs>' +
      HALO +
      '<use href="#s" fill="url(#k)" stroke="#5b2d0e" stroke-width="1.15" stroke-linejoin="round"/>' +
      '<rect x="14.7" y="4.4" width="4.6" height="5.2" rx="2.1" fill="#fff4ea" stroke="#b9784d" stroke-width=".6"/>' +
      '<path d="M26 21V26.5M31 21.4V26.8M21 20.6V26M13 28L15.5 30.6" fill="none" stroke="#9a5b33" stroke-width=".9" stroke-linecap="round"/>' +
      `<rect x="15.5" y="40.2" width="20.5" height="6.3" rx="1.6" fill="#2563eb" stroke="${INK}" stroke-width="1.1"/>` +
      '<path d="M17.5 42.2H34" stroke="#93c5fd" stroke-width=".9" stroke-linecap="round"/>'
  };

  /** @type {ReadonlyArray<{id:string,name:string,nameEn:string,emoji:string,base:number,tip:[number,number]}>} */
  const PRESETS = Object.freeze([
    { id: 'mn-pencil', name: 'Bút chì', nameEn: 'Pencil', emoji: '✏️', base: 36, tip: [3, 45] },
    { id: 'mn-fountain', name: 'Bút máy', nameEn: 'Fountain pen', emoji: '🖋️', base: 36, tip: [3, 45] },
    { id: 'mn-highlighter', name: 'Bút dạ quang', nameEn: 'Highlighter', emoji: '🖍️', base: 36, tip: [3, 45] },
    { id: 'mn-chalk', name: 'Phấn bảng', nameEn: 'Chalk', emoji: '🧑‍🏫', base: 34, tip: [3, 45] },
    { id: 'mn-ruler', name: 'Thước kẻ', nameEn: 'Ruler', emoji: '📏', base: 38, tip: [3, 41.5] },
    { id: 'mn-compass', name: 'Compa', nameEn: 'Compass', emoji: '📐', base: 38, tip: [5, 46] },
    { id: 'mn-crosshair', name: 'Tâm ngắm chữ thập', nameEn: 'Crosshair', emoji: '🎯', base: 30, tip: [24, 24] },
    { id: 'mn-laser', name: 'Laser chấm đỏ', nameEn: 'Red laser dot', emoji: '🔴', base: 26, tip: [24, 24] },
    { id: 'mn-magnifier', name: 'Kính lúp', nameEn: 'Magnifier', emoji: '🔍', base: 34, tip: [19, 19] },
    { id: 'mn-finger', name: 'Ngón tay chỉ', nameEn: 'Pointing finger', emoji: '👆', base: 32, tip: [17, 3] }
  ].map((p) => Object.freeze(Object.assign({}, p, { tip: Object.freeze(p.tip.slice()) }))));

  const BY_ID = new Map(PRESETS.map((p) => [p.id, p]));
  const IDS = Object.freeze(PRESETS.map((p) => p.id));
  /** Thứ tự đầy đủ của "Con trỏ chuột" trong Cài đặt (= mảng vH của bảng viết sau khi vá). */
  const ALL_KINDS = Object.freeze(['pen', HAND_ID].concat(IDS, ['hand', 'system', 'dot']));
  /** Vòng chuyển của nút "Tay bút": Tay cầm bút → 10 mẫu → (tắt). */
  const CYCLE = Object.freeze([HAND_ID].concat(IDS));
  const HAND_TOAST = '✍ Con trỏ chuột: Tay cầm bút (chỉnh cỡ trong Cài đặt)';

  function get(id) { return BY_ID.get(id) || null; }
  function has(id) { return BY_ID.has(id); }
  function isImageCursor(kind) { return kind === HAND_ID || has(kind); }

  /** Mẫu kế tiếp trong vòng; null = hết vòng (tắt, về con trỏ trước đó). */
  function nextInCycle(current) {
    const i = CYCLE.indexOf(current);
    if (i < 0) return CYCLE[0];
    return i + 1 < CYCLE.length ? CYCLE[i + 1] : null;
  }

  function toastText(id) {
    const p = get(id);
    if (!p) return HAND_TOAST;
    return `${p.emoji} Con trỏ chuột: ${p.name} (chỉnh cỡ trong Cài đặt)`;
  }

  function normalize(kind, fallback) {
    return ALL_KINDS.includes(kind) ? kind : (fallback === undefined ? HAND_ID : fallback);
  }

  /** Đọc lựa chọn đã lưu (cùng quy tắc với bảng viết: không hợp lệ → Tay cầm bút). */
  function readSaved(storage) {
    try { return normalize(storage && storage.getItem(STORAGE_KEY)); } catch (_) { return HAND_ID; }
  }

  /** Lưu lựa chọn; trả về false nếu id không hợp lệ hoặc bộ nhớ lỗi. */
  function save(storage, kind) {
    if (!ALL_KINDS.includes(kind) || !storage) return false;
    try { storage.setItem(STORAGE_KEY, kind); return true; } catch (_) { return false; }
  }

  /** Tỉ lệ cỡ theo cursorScale [1, 1.5, 2, 3] — cùng bậc với Tay cầm bút. */
  function heightRatio(scale) {
    const s = Number(scale);
    let h = HAND_HEIGHTS[0];
    if (Number.isFinite(s) && s > 1.15) h = s <= 1.75 ? HAND_HEIGHTS[1] : (s <= 2.4 ? HAND_HEIGHTS[2] : HAND_HEIGHTS[3]);
    return h / HAND_HEIGHTS[0];
  }

  function sizeFor(id, scale) {
    const p = get(id);
    return p ? Math.round(p.base * heightRatio(scale)) : 0;
  }

  /** Điểm nóng (px) cho ảnh vuông cạnh `size`, kẹp trong [0, size-1]. */
  function hotspot(id, size) {
    const p = get(id);
    if (!p || !(size > 0)) return null;
    const max = Math.max(0, Math.floor(size) - 1);
    const clamp = (v) => Math.max(0, Math.min(max, Math.round(v)));
    return { x: clamp((p.tip[0] / VB) * size), y: clamp((p.tip[1] / VB) * size) };
  }

  function svg(id, w, h) {
    const p = get(id);
    if (!p) return '';
    const W = Number((w || VB).toFixed(2));
    const H = Number((h || w || VB).toFixed(2));
    return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${VB} ${VB}">${ART[id]}</svg>`;
  }

  function svgUrl(id, w, h) {
    return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg(id, w, h));
  }

  // ---------------------------------------------------------------------------
  // Phần chạy trong trình duyệt: nạp ảnh, rasterize theo DPI, vẽ lên canvas (bút cảm ứng).
  // ---------------------------------------------------------------------------
  const images = new Map(); // id -> { img, ready }
  const entryCache = new Map();
  const iconCache = new Map();
  const readyHandlers = new Set();

  function ensureImage(id) {
    if (!has(id) || typeof Image === 'undefined') return null;
    let rec = images.get(id);
    if (!rec) {
      rec = { img: new Image(), ready: false };
      images.set(id, rec);
      rec.img.onload = () => {
        rec.ready = true;
        entryCache.clear();
        readyHandlers.forEach((fn) => { try { fn(id); } catch (_) {} });
      };
      rec.img.src = svgUrl(id, 192, 192);
    }
    return rec;
  }

  /** Đăng ký hàm gọi khi ảnh một mẫu nạp xong; trả về hàm huỷ đăng ký. */
  function onImageReady(fn) {
    if (typeof fn !== 'function') return () => {};
    readyHandlers.add(fn);
    return () => readyHandlers.delete(fn);
  }

  function currentDpr() {
    const d = (typeof window !== 'undefined' && Number(window.devicePixelRatio)) || 1;
    return Math.max(1, Math.min(3, d));
  }

  /** Cỡ CSS thực dùng (đã kẹp ≤ MAX_PHYS_PX vật lý) — chung cho con trỏ chuột và hình vẽ khi rê bút. */
  function effectiveSize(id, scale) {
    const dpr = currentDpr();
    const phys = Math.min(MAX_PHYS_PX, Math.max(16, Math.round(sizeFor(id, scale) * dpr)));
    return { dpr, phys, eff: phys / dpr };
  }

  function rasterize(rec, phys) {
    if (!rec || !rec.ready || typeof document === 'undefined') return null;
    try {
      const cv = document.createElement('canvas');
      cv.width = phys;
      cv.height = phys;
      const c = cv.getContext('2d');
      if (!c) return null;
      c.imageSmoothingEnabled = true;
      c.imageSmoothingQuality = 'high';
      c.drawImage(rec.img, 0, 0, phys, phys);
      return cv.toDataURL('image/png');
    } catch (_) {
      return null; // canvas bị chặn → dùng thẳng SVG
    }
  }

  /** CSS + kích thước + điểm nóng của con trỏ (cùng dạng với MinNoteHandCursor.getTabletCursorInfo). */
  function cursorEntry(id, scale) {
    if (!has(id)) return null;
    const rec = ensureImage(id);
    const { dpr, phys, eff } = effectiveSize(id, scale);
    const key = `${id}_${phys}_${Math.round(dpr * 100)}_${rec && rec.ready ? 'p' : 's'}`;
    if (entryCache.has(key)) return entryCache.get(key);
    const hot = hotspot(id, eff);
    const png = rasterize(rec, phys);
    const url = png || svgUrl(id, eff, eff);
    const dprStr = Number(dpr.toFixed(2));
    const css = (png && dpr > 1.01)
      ? `image-set(url("${url}") ${dprStr}x) ${hot.x} ${hot.y}, default`
      : `url("${url}") ${hot.x} ${hot.y}, default`;
    const entry = Object.freeze({ url, w: Math.round(eff), h: Math.round(eff), physW: phys, physH: phys, dpr, hotX: hot.x, hotY: hot.y, css });
    entryCache.set(key, entry);
    return entry;
  }

  function tipMetrics(id, scale) {
    const p = get(id);
    if (!p) return null;
    const s = effectiveSize(id, scale).eff;
    return { w: s, h: s, nibX: (p.tip[0] / VB) * s, nibY: (p.tip[1] / VB) * s };
  }

  /** Vẽ mẫu tại gốc toạ độ hiện tại của ctx (đầu bút trùng (0,0)) — dùng khi rê bút cảm ứng. */
  function paintTip(ctx, id, scale) {
    const rec = ensureImage(id);
    const m = tipMetrics(id, scale);
    if (!ctx || !m || !rec || !rec.ready) return false;
    ctx.drawImage(rec.img, -m.nibX, -m.nibY, m.w, m.h);
    return true;
  }

  function iconUrl(id) {
    if (!has(id)) return '';
    if (!iconCache.has(id)) iconCache.set(id, svgUrl(id, 28, 28));
    return iconCache.get(id);
  }

  return Object.freeze({
    VB,
    HAND_ID,
    STORAGE_KEY,
    PRESETS,
    IDS,
    ALL_KINDS,
    CYCLE,
    get,
    has,
    isImageCursor,
    nextInCycle,
    toastText,
    normalize,
    readSaved,
    save,
    heightRatio,
    sizeFor,
    hotspot,
    svg,
    svgUrl,
    ensureImage,
    onImageReady,
    cursorEntry,
    tipMetrics,
    paintTip,
    iconUrl
  });
});
/* [DM-COPYRIGHT-CORE: DoMiinhMath] Copyright (c) 2026 Đỗ Miinh Math — MinNote Proprietary (TDM-Reservation: 1). */
