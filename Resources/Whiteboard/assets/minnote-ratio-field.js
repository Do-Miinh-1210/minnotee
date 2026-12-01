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
 * Ô "Tỉ số k" (phép vị tự, phép tịnh tiến k·AB) dạng MathBox (MathLive <math-field>):
 * gõ 1/4 → hiện phân số xếp chồng ¼; nhận cả −2/3, 1,5, √2/2, (1+√5)/2.
 * - latexToNumber: đổi LaTeX của ô sang số (bộ đọc biểu thức riêng, KHÔNG dùng eval).
 * - numberToLatex: số → LaTeX đẹp (phân số mẫu ≤ 12, còn lại số thập phân dấu phẩy).
 * - bind(el, {value, onValue}): gắn vào <math-field> do bảng viết tạo (gọi lại mỗi lần render, idempotent).
 * Chạy được trong Node (module.exports) để kiểm thử: scripts/test_ratio_field.js
 */
(function (root, factory) {
  'use strict';
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) root.MinNoteRatioField = api;
})(typeof window !== 'undefined' ? window : null, function () {
  'use strict';

  const MAX_DEN = 500;
  const MAX_LEN = 200;
  const LIMIT = 1e6;
  const DISPLAY_STORE_KEY = 'minnote_ratio_display_v1';

  /** Đọc nhóm {…} hoặc một kí tự đơn bắt đầu từ i; trả về {body, end}. */
  function readGroup(s, i) {
    while (s[i] === ' ') i += 1;
    if (s[i] !== '{') return i < s.length ? { body: s[i], end: i + 1 } : null;
    let depth = 0;
    for (let j = i; j < s.length; j += 1) {
      if (s[j] === '{') depth += 1;
      else if (s[j] === '}') {
        depth -= 1;
        if (depth === 0) return { body: s.slice(i + 1, j), end: j + 1 };
      }
    }
    return null;
  }

  /** Thay \frac{a}{b} (lồng nhau được) bằng ((a)/(b)). */
  function expandFracs(s) {
    const re = /\\[dt]?frac\s*/;
    let guard = 0;
    for (let m = re.exec(s); m; m = re.exec(s)) {
      guard += 1;
      if (guard > 50) return null;
      const a = readGroup(s, m.index + m[0].length);
      if (!a) return null;
      const b = readGroup(s, a.end);
      if (!b) return null;
      s = s.slice(0, m.index) + '((' + a.body + ')/(' + b.body + '))' + s.slice(b.end);
    }
    return s;
  }

  /** LaTeX (từ MathLive) → biểu thức thuần: số, + - * / ^ ( ) và sqrt. */
  function latexToExpr(latex) {
    let s = String(latex == null ? '' : latex);
    if (s.length > MAX_LEN) return null;
    s = s.replace(/\{,\}/g, '.').replace(/\\left|\\right|\\!|\\,|\\;|\\ /g, '');
    s = expandFracs(s);
    if (s === null) return null;
    s = s.replace(/\\sqrt\s*\{/g, 'sqrt{').replace(/\\sqrt\s*(\d)/g, 'sqrt{$1}')
      .replace(/\\cdot|\\times/g, '*').replace(/\\div/g, '/')
      .replace(/−/g, '-').replace(/[{[]/g, '(').replace(/[}\]]/g, ')')
      .replace(/(\d),(\d)/g, '$1.$2').replace(/\s+/g, '');
    return /^[0-9.+\-*/^()sqrt]*$/.test(s) ? s : null;
  }

  /** Bộ đọc đệ quy: expr := term (± term)*, term := power ((*|/|nhân ngầm) power)*, power := unary (^ power)?. */
  function evaluate(src) {
    let i = 0;
    const peek = () => src[i];
    function number() {
      const m = /^(\d+\.?\d*|\.\d+)/.exec(src.slice(i));
      if (!m) throw new Error('num');
      i += m[0].length;
      return parseFloat(m[0]);
    }
    function primary() {
      if (src.startsWith('sqrt', i)) {
        i += 4;
        const v = primary();
        if (v < 0) throw new Error('sqrt');
        return Math.sqrt(v);
      }
      if (peek() === '(') {
        i += 1;
        const v = expr();
        if (peek() !== ')') throw new Error('paren');
        i += 1;
        return v;
      }
      return number();
    }
    function unary() {
      if (peek() === '-') { i += 1; return -unary(); }
      if (peek() === '+') { i += 1; return unary(); }
      return primary();
    }
    function power() {
      const b = unary();
      if (peek() === '^') { i += 1; return Math.pow(b, power()); }
      return b;
    }
    function term() {
      let v = power();
      for (;;) {
        const c = peek();
        if (c === '*') { i += 1; v *= power(); }
        else if (c === '/') { i += 1; v /= power(); }
        else if (c === '(' || c === 's' || (c >= '0' && c <= '9')) v *= power(); // nhân ngầm: 2√3, 2(1+√5)
        else return v;
      }
    }
    function expr() {
      let v = term();
      while (peek() === '+' || peek() === '-') {
        const op = src[i];
        i += 1;
        v = op === '+' ? v + term() : v - term();
      }
      return v;
    }
    const v = expr();
    if (i !== src.length) throw new Error('trailing');
    return v;
  }

  /** LaTeX → số hữu hạn trong ±1e6, hoặc null nếu không hợp lệ / để trống. */
  function latexToNumber(latex) {
    const e = latexToExpr(latex);
    if (!e) return null;
    try {
      const v = evaluate(e);
      return Number.isFinite(v) && Math.abs(v) <= LIMIT ? v : null;
    } catch (_) {
      return null;
    }
  }

  /** Số → LaTeX: số nguyên, phân số tối giản (mẫu ≤ 500, liên phân số), ngược lại thập phân dấu phẩy. */
  function numberToLatex(v) {
    if (!Number.isFinite(v)) return '';
    if (Math.abs(Math.round(v) - v) < 1e-9) return String(Math.round(v));
    const neg = v < 0;
    const absV = Math.abs(v);
    // Tìm phân số tối giản p/q gần nhất với q ≤ MAX_DEN bằng liên phân số (O(log q))
    let p0 = 0, q0 = 1, p1 = 1, q1 = 0;
    let x = absV;
    let bestP = 0, bestQ = 1, bestErr = Infinity;
    for (let step = 0; step < 32; step += 1) {
      const a = Math.floor(x);
      const p2 = a * p1 + p0;
      const q2 = a * q1 + q0;
      if (q2 > MAX_DEN) {
        const k = Math.floor((MAX_DEN - q0) / q1);
        if (k >= 1) {
          const pk = k * p1 + p0;
          const qk = k * q1 + q0;
          const errK = Math.abs(pk / qk - absV);
          if (errK < bestErr) { bestP = pk; bestQ = qk; bestErr = errK; }
        }
        break;
      }
      const err = Math.abs(p2 / q2 - absV);
      if (err < bestErr) { bestP = p2; bestQ = q2; bestErr = err; }
      if (err < 1e-12) break;
      const rem = x - a;
      if (rem < 1e-12) break;
      p0 = p1; q0 = q1; p1 = p2; q1 = q2;
      x = 1 / rem;
    }
    if (bestQ >= 2 && bestQ <= MAX_DEN && bestErr < 1e-9) {
      return (neg ? '-' : '') + `\\frac{${bestP}}{${bestQ}}`;
    }
    return String(Number(v.toPrecision(10))).replace('.', '{,}');
  }

  // Ghi nhớ dạng hiển thị người dùng tự gõ (giữ nguyên phân số mẫu lớn như 2/23, căn thức,
  // và CHỈ hiện số thập phân khi chính người dùng chủ động gõ số thập phân).
  const displayMem = new Map();
  function numKey(v) {
    return Number.isFinite(v) ? Number(v.toPrecision(12)).toString() : '';
  }
  function loadDisplayMem() {
    if (typeof localStorage === 'undefined') return;
    try {
      const raw = JSON.parse(localStorage.getItem(DISPLAY_STORE_KEY) || '{}');
      if (raw && typeof raw === 'object') {
        Object.keys(raw).forEach((k) => {
          if (typeof raw[k] === 'string' && raw[k].length <= MAX_LEN) displayMem.set(k, raw[k]);
        });
      }
    } catch (_) {}
  }
  function saveDisplayMem() {
    if (typeof localStorage === 'undefined') return;
    try {
      const entries = Array.from(displayMem.entries()).slice(-24);
      const obj = {};
      entries.forEach(([k, val]) => { obj[k] = val; });
      localStorage.setItem(DISPLAY_STORE_KEY, JSON.stringify(obj));
    } catch (_) {}
  }
  loadDisplayMem();

  function canonicalTypedLatex(rawLatex) {
    const s = String(rawLatex == null ? '' : rawLatex).trim();
    if (!s || s.length > MAX_LEN) return '';
    // Người dùng chủ động gõ số thập phân thuần (vd: 0,25 hoặc 1.5 hoặc -0,125)
    const plainDec = s.replace(/\{,\}/g, ',').replace(/−/g, '-').replace(/\s+/g, '');
    if (/^[+-]?(?:\d+[.,]\d+|[.,]\d+)$/.test(plainDec)) {
      const norm = plainDec.replace(/^\+/, '').replace(/^([+-]?)[.,]/, '$10,').replace('.', ',');
      return norm.replace(',', '{,}');
    }
    // Dán phân số dạng a/b → chuyển sang \frac{a}{b}
    const simpleFrac = /^([+-]?)\s*(\d+)\s*\/\s*(\d+)$/.exec(plainDec);
    if (simpleFrac && Number(simpleFrac[3]) !== 0) {
      const sign = simpleFrac[1] === '-' ? '-' : '';
      return `${sign}\\frac{${simpleFrac[2]}}{${simpleFrac[3]}}`;
    }
    return s;
  }

  function rememberDisplay(v, rawLatex) {
    const k = numKey(v);
    if (!k) return;
    const tex = canonicalTypedLatex(rawLatex);
    if (!tex) return;
    displayMem.set(k, tex);
    saveDisplayMem();
  }

  function formatDisplayLatex(v) {
    if (!Number.isFinite(v)) return '';
    const k = numKey(v);
    const saved = k && displayMem.get(k);
    if (saved) {
      const check = latexToNumber(saved);
      if (check !== null && Math.abs(check - v) < 1e-9) return saved;
    }
    return numberToLatex(v);
  }

  let savedPillPos = null;

  function clampPillPos(left, top, w, h) {
    const vw = typeof window !== 'undefined' ? window.innerWidth : 1280;
    const vh = typeof window !== 'undefined' ? window.innerHeight : 720;
    return {
      left: Math.max(8, Math.min(vw - Math.max(80, w) - 8, Math.round(left))),
      top: Math.max(52, Math.min(vh - Math.max(36, h) - 8, Math.round(top)))
    };
  }

  function applySavedPillPos(pill) {
    if (!pill || !savedPillPos) return;
    const r = pill.getBoundingClientRect();
    const pos = clampPillPos(savedPillPos.left, savedPillPos.top, r.width || 130, r.height || 44);
    savedPillPos = pos;
    pill.style.position = 'fixed';
    pill.style.left = pos.left + 'px';
    pill.style.top = pos.top + 'px';
    pill.style.right = 'auto';
    pill.style.bottom = 'auto';
  }

  function focusAndSelectField(field) {
    if (!field || !field.isConnected) return;
    try {
      field.focus({ preventScroll: true });
      if (typeof field.executeCommand === 'function') {
        field.executeCommand('selectAll');
      } else if (typeof field.select === 'function') {
        field.select();
      }
    } catch (_) {}
  }

  let activeDrag = null;
  let globalDragBound = false;

  function ensureGlobalDragListeners() {
    if (globalDragBound || typeof window === 'undefined') return;
    globalDragBound = true;
    window.addEventListener('pointermove', (e) => {
      const drag = activeDrag;
      if (!drag || e.pointerId !== drag.pid) return;
      if (!drag.pill.isConnected) { activeDrag = null; return; }
      const dx = e.clientX - drag.sx;
      const dy = e.clientY - drag.sy;
      if (!drag.moved) {
        if (Math.hypot(dx, dy) < 5) return;
        drag.moved = true;
        drag.pill.classList.add('mn-dragging');
        if (drag.inField) {
          try { drag.pill.setPointerCapture(e.pointerId); } catch (_) {}
        }
      }
      const pos = clampPillPos(drag.ox + dx, drag.oy + dy, drag.w, drag.h);
      savedPillPos = pos;
      drag.pill.style.position = 'fixed';
      drag.pill.style.left = pos.left + 'px';
      drag.pill.style.top = pos.top + 'px';
      drag.pill.style.right = 'auto';
      drag.pill.style.bottom = 'auto';
    }, { passive: true });

    const onEnd = (e) => {
      const drag = activeDrag;
      if (!drag || e.pointerId !== drag.pid) return;
      activeDrag = null;
      drag.pill.classList.remove('mn-dragging');
      if (drag.moved) {
        try { drag.pill.releasePointerCapture(e.pointerId); } catch (_) {}
      } else if (drag.pill.isConnected) {
        const field = typeof drag.getField === 'function' ? drag.getField() : drag.pill.querySelector('math-field, input');
        if (field) setTimeout(() => focusAndSelectField(field), 0);
      }
    };
    window.addEventListener('pointerup', onEnd);
    window.addEventListener('pointercancel', onEnd);
  }

  function attachFreeDrag(pill, getField) {
    if (!pill || pill.__mnFreeDragInit) return;
    pill.__mnFreeDragInit = true;
    ensureGlobalDragListeners();
    applySavedPillPos(pill);

    pill.addEventListener('pointerdown', (e) => {
      if (e.button !== 0) return;
      const inField = !!(e.target && e.target.closest && e.target.closest('math-field, input, button'));
      if (inField && e.target.closest('button')) return;
      const field = typeof getField === 'function' ? getField() : pill.querySelector('math-field, input');
      const wasFocused = !!(field && document.activeElement === field);
      if (inField && wasFocused) return;
      const r = pill.getBoundingClientRect();
      activeDrag = {
        pill,
        getField,
        pid: e.pointerId,
        sx: e.clientX,
        sy: e.clientY,
        ox: r.left,
        oy: r.top,
        w: r.width,
        h: r.height,
        inField,
        moved: false
      };
      if (!inField) {
        e.preventDefault();
        try { pill.setPointerCapture(e.pointerId); } catch (_) {}
      }
    });
  }

  /** Gắn ô MathLive; bảng viết gọi lại mỗi lần render (idempotent). */
  function bind(el, opts) {
    if (!el || !opts) return;
    el.__mnRatioOpts = opts;
    const v = Number(opts.value);
    if (!el.__mnRatioInit) {
      el.__mnRatioInit = true;
      try {
        el.smartFence = true;
        el.defaultMode = 'math';
        el.popoverPolicy = 'off';
        el.menuItems = [];
      } catch (_) { /* thuộc tính tuỳ phiên bản MathLive */ }

      if (Number.isFinite(v)) {
        el.__mnRatioLast = v;
        el.value = formatDisplayLatex(v);
      }

      // Gõ "/" bằng bất kì cách nhập nào (bàn phím, Unikey, bàn phím ảo, dán) đều thành phân số xếp chồng
      el.addEventListener('beforeinput', (e) => {
        if (e.data !== '/' || typeof el.executeCommand !== 'function') return;
        e.preventDefault();
        el.executeCommand(['insert', '\\frac{#@}{#?}']);
      });
      el.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') {
          e.preventDefault();
          e.stopPropagation();
          el.blur();
          return;
        }
        if (e.key !== 'Escape') e.stopPropagation();
      });
      el.addEventListener('focus', () => {
        if (el.__mnAutoSelectPending) {
          el.__mnAutoSelectPending = false;
          requestAnimationFrame(() => {
            try { if (typeof el.executeCommand === 'function') el.executeCommand('selectAll'); } catch (_) {}
          });
        }
      });
      el.addEventListener('pointerdown', () => {
        if (document.activeElement !== el) {
          el.__mnAutoSelectPending = true;
        }
      });
      el.addEventListener('input', () => {
        const parsed = latexToNumber(el.value);
        el.classList.toggle('invalid', parsed === null && String(el.value || '').trim() !== '');
        if (parsed !== null && typeof el.__mnRatioOpts.onValue === 'function') {
          el.__mnRatioLast = parsed;
          rememberDisplay(parsed, el.value);
          el.__mnRatioOpts.onValue(parsed);
        }
      });
      el.addEventListener('blur', () => {
        // Rời ô: giữ nguyên dạng phân số đã nhập (vd 2/23), chỉ hiện thập phân khi người dùng tự nhập thập phân
        el.classList.remove('invalid');
        el.value = formatDisplayLatex(Number(el.__mnRatioOpts.value));
      });

      // Tự động đặt sẵn con trỏ & bôi đen ngay khi mở công cụ Vị tự / Tịnh tiến
      const pill = el.closest && el.closest('.geo-amount');
      if (pill) attachFreeDrag(pill, () => el);
      requestAnimationFrame(() => {
        focusAndSelectField(el);
        setTimeout(() => {
          if (el.isConnected && document.activeElement !== el) focusAndSelectField(el);
        }, 45);
      });
    } else if (Number.isFinite(v) && v !== el.__mnRatioLast && document.activeElement !== el) {
      el.__mnRatioLast = v;
      el.value = formatDisplayLatex(v);
    }
  }

  // Cũng hỗ trợ kéo thả tự do + tự đặt con trỏ cho các ô .geo-amount thường (phép quay, chia đoạn)
  if (typeof document !== 'undefined' && typeof MutationObserver !== 'undefined') {
    const enhanceGeoAmountPills = () => {
      document.querySelectorAll('.geo-amount').forEach((pill) => {
        if (pill.classList.contains('geo-iter-bar')) return;
        const field = pill.querySelector('math-field.geo-ratio-field, input');
        if (!field) return;
        const isNew = !pill.__mnFreeDragInit;
        attachFreeDrag(pill, () => pill.querySelector('math-field.geo-ratio-field, input'));
        if (isNew && field.tagName === 'INPUT') {
          requestAnimationFrame(() => focusAndSelectField(field));
        }
      });
    };
    const startObs = () => {
      enhanceGeoAmountPills();
      new MutationObserver(enhanceGeoAmountPills).observe(document.body, { childList: true, subtree: true });
    };
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', startObs);
    else startObs();
  }

  const CSS =
    '.geo-amount:not(.geo-iter-bar){padding:4px 6px 4px 10px !important;gap:6px !important;border-radius:12px !important;' +
    'font-size:12.5px !important;font-weight:600;white-space:nowrap;cursor:grab;user-select:none;touch-action:none}' +
    '.geo-amount.mn-dragging{cursor:grabbing !important;box-shadow:0 8px 22px rgba(15,23,42,.22) !important}' +
    '.geo-amount:not(.geo-iter-bar) input{width:56px;height:30px;padding:2px 6px;font-size:14.5px;text-align:center;border-radius:8px;cursor:text}' +
    '.geo-amount math-field.geo-ratio-field{display:inline-flex;align-items:center;justify-content:center;' +
    'width:auto;min-width:44px;max-width:144px;min-height:34px;padding:1px 6px;' +
    'font-size:17px;line-height:1.1;border:1px solid var(--line,#cbd5e1);border-radius:8px;background:#fff;color:#0f172a;cursor:text;' +
    '--caret-color:#2563eb;--selection-background-color:#dbeafe;--selection-color:#0f172a;--contains-highlight-background-color:transparent}' +
    '.geo-amount math-field.geo-ratio-field::part(container){padding:0}' +
    '.geo-amount math-field.geo-ratio-field::part(content){padding:0 1px}' +
    '.geo-amount math-field.geo-ratio-field:focus-within{outline:2px solid #2563eb;outline-offset:1px}' +
    '.geo-amount math-field.geo-ratio-field.invalid{border-color:#dc2626;outline-color:#dc2626}' +
    '.geo-amount math-field.geo-ratio-field::part(virtual-keyboard-toggle),' +
    '.geo-amount math-field.geo-ratio-field::part(menu-toggle){display:none}' +
    'html.dark .geo-amount math-field.geo-ratio-field{background:#111;color:#f1f5f9;border-color:#334155;--selection-background-color:#2563eb;--selection-color:#ffffff}';

  if (typeof document !== 'undefined' && !document.getElementById('mn-ratio-field-css')) {
    const st = document.createElement('style');
    st.id = 'mn-ratio-field-css';
    st.textContent = CSS;
    (document.head || document.documentElement).appendChild(st);
  }

  return Object.freeze({ latexToExpr, latexToNumber, numberToLatex, formatDisplayLatex, rememberDisplay, bind });
});
// [DM-COPYRIGHT-CORE: DoMiinhMath] Copyright (c) 2026 Đỗ Miinh Math — MinNote Proprietary (TDM-Reservation: 1).
