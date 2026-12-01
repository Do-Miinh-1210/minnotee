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

  const MAX_DEN = 12;
  const MAX_LEN = 200;
  const LIMIT = 1e6;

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

  /** Số → LaTeX: số nguyên, phân số tối giản nếu mẫu ≤ 12, ngược lại thập phân dấu phẩy. */
  function numberToLatex(v) {
    if (!Number.isFinite(v)) return '';
    if (Math.abs(Math.round(v) - v) < 1e-9) return String(Math.round(v));
    for (let d = 2; d <= MAX_DEN; d += 1) {
      const n = Math.round(v * d);
      if (Math.abs(n / d - v) < 1e-9) return (n < 0 ? '-' : '') + `\\frac{${Math.abs(n)}}{${d}}`;
    }
    return String(Number(v.toPrecision(10))).replace('.', '{,}');
  }

  /** Gắn ô MathLive; bảng viết gọi lại mỗi lần render (idempotent). */
  function bind(el, opts) {
    if (!el || !opts) return;
    el.__mnRatioOpts = opts;
    if (!el.__mnRatioInit) {
      el.__mnRatioInit = true;
      try {
        el.smartFence = true;
        el.defaultMode = 'math';
        el.popoverPolicy = 'off';
        el.menuItems = [];
      } catch (_) { /* thuộc tính tuỳ phiên bản MathLive */ }
      // Gõ "/" bằng bất kì cách nhập nào (bàn phím, Unikey, bàn phím ảo, dán) đều thành phân số xếp chồng
      el.addEventListener('beforeinput', (e) => {
        if (e.data !== '/' || typeof el.executeCommand !== 'function') return;
        e.preventDefault();
        el.executeCommand(['insert', '\\frac{#@}{#?}']);
      });
      el.addEventListener('input', () => {
        const v = latexToNumber(el.value);
        el.classList.toggle('invalid', v === null && String(el.value || '').trim() !== '');
        if (v !== null && typeof el.__mnRatioOpts.onValue === 'function') {
          el.__mnRatioLast = v;
          el.__mnRatioOpts.onValue(v);
        }
      });
      el.addEventListener('blur', () => {
        // Rời ô: hiện lại giá trị đang dùng dưới dạng đẹp (vd 0,25 → ¼)
        el.classList.remove('invalid');
        el.value = numberToLatex(Number(el.__mnRatioOpts.value));
      });
    }
    const v = Number(opts.value);
    if (Number.isFinite(v) && v !== el.__mnRatioLast && document.activeElement !== el) {
      el.__mnRatioLast = v;
      el.value = numberToLatex(v);
    }
  }

  const CSS =
    '.geo-amount math-field.geo-ratio-field{min-width:86px;max-width:180px;min-height:44px;padding:2px 8px;' +
    'font-size:20px;border:1px solid var(--line,#cbd5e1);border-radius:10px;background:#fff;color:#0f172a;' +
    '--caret-color:#2563eb;--selection-background-color:#dbeafe;--contains-highlight-background-color:transparent}' +
    '.geo-amount math-field.geo-ratio-field:focus-within{outline:2px solid #2563eb;outline-offset:1px}' +
    '.geo-amount math-field.geo-ratio-field.invalid{border-color:#dc2626;outline-color:#dc2626}' +
    '.geo-amount math-field.geo-ratio-field::part(virtual-keyboard-toggle),' +
    '.geo-amount math-field.geo-ratio-field::part(menu-toggle){display:none}' +
    'html.dark .geo-amount math-field.geo-ratio-field{background:#111;color:#f1f5f9;border-color:#334155}';

  if (typeof document !== 'undefined' && !document.getElementById('mn-ratio-field-css')) {
    const st = document.createElement('style');
    st.id = 'mn-ratio-field-css';
    st.textContent = CSS;
    (document.head || document.documentElement).appendChild(st);
  }

  return Object.freeze({ latexToExpr, latexToNumber, numberToLatex, bind });
});
// [DM-COPYRIGHT-CORE: DoMiinhMath] Copyright (c) 2026 Đỗ Miinh Math — MinNote Proprietary (TDM-Reservation: 1).
