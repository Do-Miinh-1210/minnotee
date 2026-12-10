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
 * Idempotent patch v0.1.0.16 — "Đề bài LaTeX" dựng hình từ TikZ: nhãn, cung góc, nét đôi.
 *  - Nhãn: `^\circ`/`\degree` → °, `\text{m}`/`\mathrm` đứng thẳng, `{,}` dấu phẩy thập phân, `\,` khoảng mảnh,
 *    `\bigstar`/Hy Lạp/ký hiệu → Unicode, lệnh lạ bị bỏ thay vì in thô (N0 + _mnParseMathLabelRuns).
 *  - Vị trí nhãn: đọc dòng `T <neo> <tâm>` do TraceHookPreamble (TikzCompilerService.cs) ghi cho mọi nút chữ,
 *    đặt nhãn đúng chỗ TeX đặt (texLabelAt cm → labelAt px trong g9).
 *  - Cung tròn TeX → hình "arc" đúng bán kính, đúng nét (thay mốc góc 30px cố định của app).
 *  - `double` (nét đôi): ghép nét ngoài + lõi trắng thành 2 viền mảnh thay vì 1 nét đen dày.
 * Run: node scripts/apply_v1016_tikz_labels_patch.js
 */
const fs = require('fs');
const path = require('path');

const ASSETS = path.join(__dirname, '..', 'Resources', 'Whiteboard', 'assets');

/* ---------- Mã chèn vào bundle (serialize bằng toString, không gọi trong script này) ---------- */

const MN_TEX_SYM = {
  alpha: 'α', beta: 'β', gamma: 'γ', delta: 'δ', epsilon: 'ϵ', varepsilon: 'ε', zeta: 'ζ', eta: 'η',
  theta: 'θ', vartheta: 'ϑ', iota: 'ι', kappa: 'κ', lambda: 'λ', mu: 'μ', nu: 'ν', xi: 'ξ', pi: 'π',
  varpi: 'ϖ', rho: 'ρ', varrho: 'ϱ', sigma: 'σ', varsigma: 'ς', tau: 'τ', upsilon: 'υ', phi: 'ϕ',
  varphi: 'φ', chi: 'χ', psi: 'ψ', omega: 'ω', Gamma: 'Γ', Delta: 'Δ', Theta: 'Θ', Lambda: 'Λ',
  Xi: 'Ξ', Pi: 'Π', Sigma: 'Σ', Upsilon: 'Υ', Phi: 'Φ', Psi: 'Ψ', Omega: 'Ω',
  degree: '°', textdegree: '°', circ: '∘', bigstar: '★', star: '⋆', ast: '∗', bullet: '•',
  textbullet: '•', cdot: '·', cdots: '⋯', ldots: '…', dots: '…', times: '×', div: '÷', pm: '±',
  mp: '∓', le: '≤', leq: '≤', leqslant: '⩽', ge: '≥', geq: '≥', geqslant: '⩾', ne: '≠', neq: '≠',
  approx: '≈', equiv: '≡', sim: '∼', simeq: '≃', cong: '≅', infty: '∞', angle: '∠',
  measuredangle: '∡', triangle: '△', perp: '⊥', parallel: '∥', in: '∈', notin: '∉', subset: '⊂',
  subseteq: '⊆', cup: '∪', cap: '∩', emptyset: '∅', varnothing: '∅', forall: '∀', exists: '∃',
  partial: '∂', nabla: '∇', to: '→', rightarrow: '→', leftarrow: '←', Rightarrow: '⇒',
  Leftrightarrow: '⇔', prime: '′', ell: 'ℓ', square: '□', Box: '□', blacksquare: '■',
  diamond: '◇', checkmark: '✓', dagger: '†', euro: '€', percent: '%', textbackslash: '\\'
};

function _mnTexGrp(a) {
  return [...a].length > 1 && !/^[\w.,]+$/.test(a) ? '(' + a + ')' : a;
}

function _mnTexConv(s) {
  let t = String(s)
    .replace(/\\\\/g, ' ')
    .replace(/\\([%&#])/g, '$1')
    .replace(/\^\s*\{\s*\\circ\s*\}|\^\s*\\circ(?![A-Za-z])|\\(?:degree|textdegree)(?![A-Za-z])(?:\s*\{\s*\})?/g, '°')
    .replace(/\{\s*([,.])\s*\}/g, '$1')
    .replace(/\\,|\\thinspace(?![A-Za-z])/g, ' ')
    .replace(/\\[:;> ]|\\enspace(?![A-Za-z])/g, ' ')
    .replace(/\\qquad(?![A-Za-z])/g, '  ')
    .replace(/\\quad(?![A-Za-z])/g, ' ')
    .replace(/\\!/g, '')
    .replace(/~/g, ' ')
    .replace(/\\(?:textcolor|colorbox)\s*\{[^{}]*\}/g, '')
    .replace(/\\color\s*\{[^{}]*\}/g, '')
    .replace(/\\(?:displaystyle|textstyle|scriptstyle|scriptscriptstyle|tiny|scriptsize|footnotesize|small|normalsize|large|Large|LARGE|huge|Huge|bfseries|itshape|upshape|rmfamily|sffamily|ttfamily|mdseries|normalfont|boldmath|left|right|bigl|bigr|Bigl|Bigr|big|Big|limits|nolimits)(?![A-Za-z])/g, '')
    .replace(/\\(?:mathrm|textrm|textup|textnormal|mbox|hbox|operatorname\*?|mathbf|textbf|boldsymbol|bm|mathsf|textsf|mathtt|texttt|mathup|text)\s*\{/g, '\\text{')
    .replace(/\\(?:mathit|textit|emph|textsl|mathnormal)\s*\{/g, '{');
  for (let k = 0; k < 3; k++) {
    t = t
      .replace(/\\sqrt\s*\{([^{}]*)\}/g, (m, a) => '√' + _mnTexGrp(_mnTexConv(a)))
      .replace(/\\[dt]?frac\s*\{([^{}]*)\}\s*\{([^{}]*)\}/g, (m, a, b) => _mnTexGrp(_mnTexConv(a)) + '/' + _mnTexGrp(_mnTexConv(b)));
  }
  return t
    .replace(/\\sqrt\s*([A-Za-z0-9])/g, '√$1')
    .replace(/\\(?:vec|overrightarrow)\s*\{([^{}]*)\}/g, '$1⃗')
    .replace(/\\vec\s*([A-Za-z])/g, '$1⃗')
    .replace(/\\(?:overline|bar)\s*\{([^{}]*)\}/g, (m, a) => [...a].map((ch) => ch + '̅').join(''))
    .replace(/\\bar\s*([A-Za-z])/g, '$1̅')
    .replace(/\\(?:widehat|hat)\s*\{([^{}]*)\}/g, (m, a) => {
      const k = [...a], i = Math.floor((k.length - 1) / 2);
      return k.map((ch, j) => (j === i ? ch + '̂' : ch)).join('');
    })
    .replace(/\\hat\s*([A-Za-z])/g, '$1̂')
    .replace(/\\([A-Za-z]+)\s?/g, (m, w) => (w === 'text' ? '\\text' : _MN_TEX_SYM[w] ?? ''));
}

function _mnTexBraces(s) {
  let out = '';
  const st = [];
  for (const ch of s) {
    if (ch === '{') {
      const isText = /\\text$/.test(out);
      if (isText && st.includes('t')) { out = out.slice(0, -5); st.push('d'); continue; }
      const keep = isText || /[\^_]\s*$/.test(out);
      st.push(keep ? (isText ? 't' : 'k') : 'd');
      if (keep) out += '{';
      continue;
    }
    if (ch === '}') { const t = st.pop(); if (t && t !== 'd') out += '}'; continue; }
    out += ch;
  }
  while (st.length) { if (st.pop() !== 'd') out += '}'; }
  return out.replace(/\\text\{\}/g, '').replace(/[\^_]\{\}/g, '');
}

function _mnTexLabel(src, opts) {
  const raw = String(src ?? '');
  const ws = (x) => x.replace(/[ \t\r\n]+/g, ' ');
  if (opts && opts.render) return ws(_mnTexBraces(_mnTexConv(raw.replace(/\$|\\[()[\]]/g, '')))).trim();
  const segs = raw.split(/(\$\$[\s\S]*?\$\$|\$[^$]*\$|\\\([\s\S]*?\\\)|\\\[[\s\S]*?\\\])/);
  const hasMath = segs.length > 1;
  const out = [];
  segs.forEach((seg, ix) => {
    if (ix % 2) { out.push(_mnTexBraces(_mnTexConv(seg.replace(/^(?:\$\$?|\\[([])|(?:\$\$?|\\[)\]])$/g, '')))); return; }
    const t = ws(_mnTexBraces(_mnTexConv(seg)));
    if (!t.trim()) { if (/\s/.test(seg)) out.push(' '); return; }
    if (!hasMath && /^[A-Z][0-9]*'*$/.test(t.trim())) { out.push(t.trim()); return; }
    out.push('\\text{' + t.replace(/\\text\{([^{}]*)\}/g, '$1') + '}');
  });
  return ws(out.join('')).trim();
}

const _mnTexRC = new Map();
function _mnTexRender(s) {
  if (!/[\\$]|\{[,.]\}/.test(s)) return s;
  let v = _mnTexRC.get(s);
  if (v === undefined) {
    if (_mnTexRC.size > 400) _mnTexRC.clear();
    v = _mnTexLabel(s, { render: true });
    _mnTexRC.set(s, v);
  }
  return v;
}

/* Cung tròn từ nét TeX (y hướng xuống, cm). Trả {o,r,a0,sw}: sw<0 ⇒ ngược kim đồng hồ trên màn hình. */
function _mnArcFit(sub) {
  if (!sub || !sub.pieces || !sub.pieces.length || sub.closed) return null;
  if (!sub.pieces.some((pc) => pc.kind === 'c') && !sub.clipped) return null;
  const pts = u2(sub, 16);
  if (pts.length < 6) return null;
  const A = pts[0], B = pts[Math.floor(pts.length / 2)], C = pts[pts.length - 1];
  const d = 2 * (A.x * (B.y - C.y) + B.x * (C.y - A.y) + C.x * (A.y - B.y));
  if (Math.abs(d) < 1e-9) return null;
  const sq = (p) => p.x * p.x + p.y * p.y;
  const o = {
    x: (sq(A) * (B.y - C.y) + sq(B) * (C.y - A.y) + sq(C) * (A.y - B.y)) / d,
    y: (sq(A) * (C.x - B.x) + sq(B) * (A.x - C.x) + sq(C) * (B.x - A.x)) / d
  };
  const r = qo(o, A);
  if (!(r > 0.02 && r < 60)) return null;
  const tol = Math.max(0.003, r * 0.012);
  if (pts.some((p) => Math.abs(qo(p, o) - r) > tol)) return null;
  const a0 = Math.atan2(A.y - o.y, A.x - o.x);
  let sw = 0, sa = 0, prev = a0;
  for (let k = 1; k < pts.length; k++) {
    const an = Math.atan2(pts[k].y - o.y, pts[k].x - o.x);
    let dd = an - prev;
    while (dd > Math.PI) dd -= 2 * Math.PI;
    while (dd <= -Math.PI) dd += 2 * Math.PI;
    sw += dd; sa += Math.abs(dd); prev = an;
  }
  const as = Math.abs(sw);
  if (as < 0.05 || as > 2 * Math.PI - 0.05 || sa - as > 1e-3) return null;
  return { o, r, a0, sw };
}

function _mnSameSubs(a, b) {
  if (!a || !b || a.length !== b.length) return false;
  for (let k = 0; k < a.length; k++) {
    const p = a[k], q = b[k];
    if (p.pieces.length !== q.pieces.length || qo(p.start, q.start) > 1e-3) return false;
    for (let m = 0; m < p.pieces.length; m++) {
      if (p.pieces[m].kind !== q.pieces[m].kind || qo(p.pieces[m].b, q.pieces[m].b) > 1e-3) return false;
    }
  }
  return true;
}

function _mnOffsetSub(sub, dist) {
  const pts = u2(sub, 16), n = pts.length;
  if (n < 2) return sub;
  const out = pts.map((p, k) => {
    const p0 = pts[Math.max(0, k - 1)], p1 = pts[Math.min(n - 1, k + 1)];
    const L = Math.hypot(p1.x - p0.x, p1.y - p0.y) || 1;
    return { x: p.x - ((p1.y - p0.y) / L) * dist, y: p.y + ((p1.x - p0.x) / L) * dist };
  });
  const pieces = out.slice(1).map((b, k) => ({ kind: 'l', a: out[k], b }));
  return { pieces, closed: !!sub.closed, start: out[0], clipped: true };
}

/* TikZ `double`: nét ngoài W1 rồi lõi W2 cùng hình ⇒ 2 viền rộng (W1-W2)/2 lệch ±(W1+W2)/4 (+ lõi nếu không trắng). */
function _mnExpandDraws(draws) {
  const out = [];
  for (let k = 0; k < draws.length; k++) {
    const d = draws[k], nx = draws[k + 1];
    if (d && d.stroke && nx && nx.stroke && !nx.fill && nx.width > 0 && nx.width < d.width - 1e-6 && _mnSameSubs(d.subs, nx.subs)) {
      const rw = (d.width - nx.width) / 2, off = ((d.width + nx.width) / 4) * tE, grp = {};
      if (d.fill) out.push({ ...d, stroke: false });
      if (!/^#f{6}$/i.test(nx.color || '')) out.push({ ...nx });
      for (const sg of [1, -1]) {
        out.push({
          ...d, fill: false, width: rw, rim: true, grp, rimOff: sg * off,
          subs: d.subs.map((s) => (Soe(s) || _mnArcFit(s) ? s : _mnOffsetSub(s, sg * off)))
        });
      }
      k++;
      continue;
    }
    out.push(d);
  }
  return out;
}

/* Nhãn app ↔ nút chữ TeX: khớp neo (≤0,02 cm) trước, rồi tâm gần nhất (≤1 cm, gần nhau nhất hai chiều). */
function _mnPlaceTexLabels(points, texts, coords) {
  if (!texts || !texts.length) return points;
  const want = points.filter((p) => p.label && p.show && !p.hidden && !p.noName && coords.get(p.id));
  const used = new Set(), lab = new Map();
  const nearest = (P, key, lim) => {
    let best = -1, bd = lim;
    texts.forEach((t, ix) => { if (!used.has(ix)) { const dd = qo(t[key], P); if (dd < bd) { bd = dd; best = ix; } } });
    return { best, bd };
  };
  for (const p of want) {
    const { best } = nearest(coords.get(p.id), 'at', 0.02);
    if (best >= 0) { used.add(best); lab.set(p.id, texts[best]); }
  }
  for (const p of want) {
    if (lab.has(p.id)) continue;
    const { best, bd } = nearest(coords.get(p.id), 'c', 1);
    if (best < 0) continue;
    const c = texts[best].c;
    if (want.some((q) => q !== p && !lab.has(q.id) && qo(coords.get(q.id), c) < bd - 1e-9)) continue;
    used.add(best); lab.set(p.id, texts[best]);
  }
  if (!lab.size) return points;
  return points.map((p) => {
    const t = lab.get(p.id);
    if (!t) return p;
    const P = coords.get(p.id);
    return { ...p, texLabelAt: { x: t.c.x - P.x, y: t.c.y - P.y } };
  });
}

/* ---------- Danh sách vá: find (đúng 1 lần) → replace; marker để chạy lại không vá 2 lần ---------- */

const LABEL_HELPERS =
  '/*__MN_V01016_TEXLABEL__*/const _MN_TEX_SYM=' + JSON.stringify(MN_TEX_SYM) + ';\r\n' +
  [_mnTexGrp, _mnTexConv, _mnTexBraces, _mnTexLabel].map(String).join('\r\n') + '\r\n' +
  'const _mnTexRC=new Map();\r\n' + String(_mnTexRender) + '\r\n';

const TRACE_HELPERS =
  '/*__MN_V01016_TRACE__*/' +
  [_mnArcFit, _mnSameSubs, _mnOffsetSub, _mnExpandDraws, _mnPlaceTexLabels].map(String).join('\n') + '\n';

const N0_OLD =
  String.raw`function N0(e){return e.replace(/\\textbf|\\mathrm|\\mathbf|\\textit|\\text|\\displaystyle|\\small|\\large|\\scriptsize/g,"").replace(/\\[()[\]]|[` +
  '${}' +
  String.raw`]/g,"").replace(/\\prime/g,"'").replace(/_/g,"").trim()}`;

const ARC_BRANCH = String.raw`{const _af=_mnArcFit($);if(_af){const _rr=_af.r+(z.rimOff||0),_pa=an=>({x:_af.o.x+_rr*Math.cos(an),y:_af.o.y+_rr*Math.sin(an)}),_ps=_pa(_af.a0),_pe=_pa(_af.a0+_af.sw);if(_rr>1e-3&&!Z.some(ce=>qo(ce,_ps)<sE/2||qo(ce,_pe)<sE/2)){if([.2,.5,.8].every(f=>_dz(_pa(_af.a0+_af.sw*f))))continue;for(const sh of a)if(sh.kind==="angle"){const vx=c.get(sh.pts[1]);vx&&qo(vx,_af.o)<2*Ca&&_mnDrop.add(sh.id)}const _oc=y(_af.o,{_noRefine:!0}),_q1=z.rim?v(_ps,{_noRefine:!0}):y(_ps,{_noRefine:!0}),_q2=z.rim?v(_pe,{_noRefine:!0}):y(_pe,{_noRefine:!0});L("arc",_af.sw<0?[_oc,_q1,_q2]:[_oc,_q2,_q1],P(z));T.push({o:_af.o,r:_rr});continue}}}`;

const EDITS = [
  {
    name: 'nhãn TeX helpers',
    marker: '/*__MN_V01016_TEXLABEL__*/',
    find: 'function _mnParseMathLabelRuns(raw){',
    replace: LABEL_HELPERS + 'function _mnParseMathLabelRuns(raw){'
  },
  {
    name: 'N0 → _mnTexLabel',
    marker: 'function N0(e){return _mnTexLabel(e)}',
    find: N0_OLD,
    replace: 'function N0(e){return _mnTexLabel(e)}'
  },
  {
    name: 'nhãn: đổi lệnh TeX khi vẽ',
    marker: 'const s=_mnTexRender(String(raw??"")).trim();',
    find: 'function _mnParseMathLabelRuns(raw){\r\n  const s=String(raw??"").trim();',
    replace: 'function _mnParseMathLabelRuns(raw){\r\n  const s=_mnTexRender(String(raw??"")).trim();'
  },
  {
    name: 'nhãn: chữ đứng \\text{}',
    marker: 'const pushText=(str,pos,up)=>{',
    find: 'const pushText=(str,pos)=>{\r\n    for(const ch of [...str]){\r\n',
    replace: 'const pushText=(str,pos,up)=>{\r\n    for(const ch of [...str]){\r\n' +
      '      if(up){const c=_mnClassifyChar(ch);tokens.push({t:ch==="-"?"-":ch==="\'"?"’":c.t,fam:c.fam==="it"?"rm":c.fam,pos});continue;}\r\n'
  },
  {
    name: 'nhãn: nhóm \\text{...}',
    marker: '/*__MN_V01016_TEXTGRP__*/',
    find: '    if((ch==="_"||ch==="^")&&i+1<chars.length){',
    replace: String.raw`    /*__MN_V01016_TEXTGRP__*/if(ch==="\\"&&chars.slice(i+1,i+6).join("")==="text{"){let j=i+6,depth=1;while(j<chars.length&&depth>0){if(chars[j]==="{")depth++;else if(chars[j]==="}")depth--;if(depth>0)j++;}const inner=chars.slice(i+6,j).join("").replace(/\\text\{/g,"").replace(/[{}]/g,"");if(inner)pushText(inner,"base",!0);i=j+1;continue;}` +
      '\r\n    if((ch==="_"||ch==="^")&&i+1<chars.length){'
  },
  {
    name: 'nhãn: \\text trong chỉ số',
    marker: '/*__MN_V01016_SUPTEXT__*/',
    find: 'if(inner)pushText(inner,pos);',
    replace: String.raw`/*__MN_V01016_SUPTEXT__*/if(inner){const up=/\\text\{/.test(inner);pushText(up?inner.replace(/\\text\{/g,"").replace(/[{}]/g,""):inner,pos,up);}`
  },
  {
    name: 'nhãn: dấu kết hợp (gạch trên, mũ, vectơ)',
    marker: '/*__MN_V01016_COMBINING__*/',
    find: 'for(const tk of tokens){\r\n    const prev=merged[merged.length-1];\r\n',
    replace: 'for(const tk of tokens){\r\n    const prev=merged[merged.length-1];\r\n' +
      String.raw`    /*__MN_V01016_COMBINING__*/if(prev&&/^[̀-ͯ⃐-⃿]+$/.test(tk.t)){prev.t+=tk.t;continue;}` + '\r\n'
  },
  {
    name: 'nhãn: dấu phẩy thập phân không giãn',
    marker: '/*__MN_V01016_DECIMAL__*/',
    find: String.raw`if(r.pos==="base"&&r.fam==="rm"&&(r.t===";"||r.t===",")&&next&&next.pos==="base"&&!/^[\s)\]}]/.test(next.t))postGap=h*.15;`,
    replace: String.raw`if(r.pos==="base"&&r.fam==="rm"&&(r.t===";"||r.t===",")&&next&&next.pos==="base"&&!/^[\s)\]}]/.test(next.t)&&!(r.t===","&&prev&&/[0-9]$/.test(prev.t)&&/^[0-9]/.test(next.t)))postGap=h*.15;/*__MN_V01016_DECIMAL__*/`
  },
  {
    name: 'trace helpers',
    marker: '/*__MN_V01016_TRACE__*/',
    find: 'function xoe(e){',
    replace: TRACE_HELPERS + 'function xoe(e){'
  },
  {
    name: 'xoe: dòng T (nút chữ)',
    marker: 'lastName="";const _mnTx=[];',
    find: 'let r=[],a=null,l={x:0,y:0},pendingClip=null,lastName="";',
    replace: 'let r=[],a=null,l={x:0,y:0},pendingClip=null,lastName="";const _mnTx=[];'
  },
  {
    name: 'xoe: đọc T',
    marker: 'const _mt=/^T ',
    find: String.raw`const g=/^P (-?[\d.]+)pt (-?[\d.]+)pt (.+)$/.exec(m);`,
    replace: String.raw`const _mt=/^T (-?[\d.]+)pt (-?[\d.]+)pt (-?[\d.]+)pt (-?[\d.]+)pt$/.exec(m);if(_mt){_mnTx.push({at:{x:Number(_mt[1])*nE,y:-Number(_mt[2])*nE},c:{x:Number(_mt[3])*nE,y:-Number(_mt[4])*nE}});continue}const g=/^P (-?[\d.]+)pt (-?[\d.]+)pt (.+)$/.exec(m);`
  },
  {
    name: 'xoe: trả texts',
    marker: 'return{names:t,draws:n,texts:_mnTx}}',
    find: 'return{names:t,draws:n}}const qo=',
    replace: 'return{names:t,draws:n,texts:_mnTx}}const qo='
  },
  {
    name: 'Toe: nét đôi + chống trùng theo nhóm',
    marker: 'const _mnDA=_mnExpandDraws(t.draws)',
    find: 'for(const z of t.draws)if(!X(z))for(const $ of z.subs){const B=u2($,4),F=G(B),K=Soe($);',
    replace: 'const _mnDA=_mnExpandDraws(t.draws),_mnDrop=new Set,_mnDupOf=z=>{if(z.grp&&z.grp.j0==null){z.grp.j0=j.length;z.grp.t0=T.length}const jl=z.grp?z.grp.j0:1/0,tl=z.grp?z.grp.t0:1/0;return pt=>j.some((s,ix)=>ix<jl&&xC(pt,s[0],s[1])<Ca)||T.some((s,ix)=>ix<tl&&Math.abs(qo(pt,s.o)-s.r)<Ca)};' +
      'for(const z of _mnDA)if(!X(z))for(const $ of z.subs){const _dz=_mnDupOf(z),B=u2($,4),F=G(B),K=(_k=>_k&&z.rimOff?{o:_k.o,r:_k.r+z.rimOff}:_k)(Soe($));'
  },
  {
    name: 'Toe: viền tròn nét đôi',
    marker: 'ce=L("circle",[ee,z.rim?v(',
    find: 'ce=L("circle",[ee,y({x:K.o.x+K.r,y:K.o.y})]',
    replace: 'ce=L("circle",[ee,z.rim?v({x:K.o.x+K.r,y:K.o.y},{_noRefine:!0}):y({x:K.o.x+K.r,y:K.o.y})]'
  },
  {
    name: 'Toe: cung tròn TeX',
    marker: 'if(!z.stroke)continue;{const _af=_mnArcFit($);',
    find: 'if(!z.stroke)continue;',
    replace: 'if(!z.stroke)continue;' + ARC_BRANCH
  },
  {
    name: 'Toe: chống trùng đoạn theo nhóm',
    marker: '[.2,.5,.8].every(Ae=>_dz(Dy(ce,he,Ae)))',
    find: 'if(qo(ce,he)<1e-4||[.2,.5,.8].every(Ae=>_(Dy(ce,he,Ae))))continue;',
    replace: 'if(qo(ce,he)<1e-4||[.2,.5,.8].every(Ae=>_dz(Dy(ce,he,Ae))))continue;'
  },
  {
    name: 'Toe: bỏ mốc góc đã thay bằng cung + đặt nhãn TeX',
    marker: 'r=_mnPlaceTexLabels(r,t.texts,c);',
    find: 'const _toeRes={points:r,shapes:a,skipped:[],names:i};',
    replace: 'a=a.filter(_s=>!_mnDrop.has(_s.id));r=_mnPlaceTexLabels(r,t.texts,c);const _toeRes={points:r,shapes:a,skipped:[],names:i};'
  },
  {
    name: 'g9: texLabelAt cm → labelAt px',
    marker: 'const{texLabelAt:q,...w}=l;',
    find: 'points:e.points.map(l=>l.def.t==="free"?{...l,def:{t:"free",x:n.x+(l.def.x-r)*t,y:n.y+(l.def.y-a)*t}}:l)',
    replace: 'points:e.points.map(l=>l.def.t==="free"?{...l,def:{t:"free",x:n.x+(l.def.x-r)*t,y:n.y+(l.def.y-a)*t}}:l).map(l=>{if(!l.texLabelAt)return l;const{texLabelAt:q,...w}=l;return{...w,labelAt:{x:q.x*t,y:q.y*t}}})'
  }
];

function findBundle() {
  const name = fs.readdirSync(ASSETS).find((f) => /^index-[A-Za-z0-9_-]+\.js$/.test(f));
  if (!name) throw new Error('Không tìm thấy assets/index-*.js');
  return path.join(ASSETS, name);
}

function applyEdit(src, p) {
  if (src.includes(p.marker)) return { src, changed: false };
  const count = src.split(p.find).length - 1;
  if (count !== 1) throw new Error(`${p.name}: mốc vá xuất hiện ${count} lần (cần đúng 1)`);
  const at = src.indexOf(p.find);
  return { src: src.slice(0, at) + p.replace + src.slice(at + p.find.length), changed: true };
}

function main() {
  const file = findBundle();
  let src = fs.readFileSync(file, 'utf8');
  const done = [];
  for (const p of EDITS) {
    const res = applyEdit(src, p);
    src = res.src;
    if (res.changed) done.push(p.name);
  }
  if (!done.length) {
    console.log(`[tikz-labels] Đã vá trước đó: ${path.basename(file)}`);
    return;
  }
  fs.writeFileSync(file, src);
  console.log(`[tikz-labels] Đã vá ${done.length}/${EDITS.length}: ${done.join('; ')} → ${path.basename(file)}`);
}

if (require.main === module) {
  try {
    main();
  } catch (e) {
    console.error('[tikz-labels] Lỗi:', e.message);
    process.exit(1);
  }
}

module.exports = { EDITS };
// [DM-COPYRIGHT-CORE: DoMiinhMath] Copyright (c) 2026 Đỗ Miinh Math — MinNote Proprietary (TDM-Reservation: 1).
