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
 * MinNote v0.0.8.0 — Integer-Normalized TikZ Exporter (DoMinhMath / MatrixExamAI Pro v5 Standard)
 *
 * Implements:
 *   1. Optimal Integer Grid Normalization (Z^2 / optional clean 0.5 grid for 3D skew)
 *      with alignment snapping, non-degeneracy checks, and aspect ratio preservation (< 6%)
 *   2. Symbolic TikZ calc / intersection reconstruction for derived points
 *      (mid, foot, on, sum, rot, vec, line-line inter) in topological order
 *   3. Exact 5-Layer DoMinhMath rendering order (fills -> dashed -> solid -> angles/ticks -> points/labels)
 *      including 3D solids & revolution solids (cone, cylinder, sphere, frustumCone, truncCylinder, cap)
 *   4. Smart angular-gap label placement via exact 2-var `\foreach \p/\g`
 *   5. 12-Rule Preflight Validator (`validateTikz`)
 *   6. Rich Studio Modal (Copy, Save .tex, Compile Preview, AI Optimize MEA v5, Push to MEA Figure Bank)
 */
(function (root) {
  'use strict';

  function getBoard() {
    if (typeof window === 'undefined') return null;
    return window.__minnoteBoard || window.__meaBoard || (window.__meaBoardRef && window.__meaBoardRef.current) || null;
  }

  function toast(msg) {
    if (typeof window !== 'undefined' && typeof window.showToast === 'function') {
      window.showToast(msg);
    }
  }

  function escHtml(str) {
    return String(str == null ? '' : str).replace(/[&<>"']/g, (c) => ({
      '&': '&amp;',
      '<': '&lt;',
      '>': '&gt;',
      '"': '&quot;',
      "'": '&#39;'
    }[c]));
  }

  // ============================================================================
  // 1. STANDALONE GEOMETRY EVALUATOR (Works in both Browser & Node.js)
  // ============================================================================
  function dist2(a, b) {
    return Math.hypot(b.x - a.x, b.y - a.y);
  }

  function evalDef(def, getPt, geo) {
    if (!def || !def.t) return null;
    switch (def.t) {
      case 'free':
        return Number.isFinite(def.x) && Number.isFinite(def.y) ? { x: def.x, y: def.y } : null;
      case 'mid': {
        const a = getPt(def.a), b = getPt(def.b);
        return a && b ? { x: (a.x + b.x) * 0.5, y: (a.y + b.y) * 0.5 } : null;
      }
      case 'foot': {
        const p = getPt(def.p), a = getPt(def.a), b = getPt(def.b);
        if (!p || !a || !b) return null;
        const dx = b.x - a.x, dy = b.y - a.y;
        const d2 = dx * dx + dy * dy;
        if (d2 < 1e-12) return { x: a.x, y: a.y };
        const t = ((p.x - a.x) * dx + (p.y - a.y) * dy) / d2;
        return { x: a.x + dx * t, y: a.y + dy * t };
      }
      case 'sum': {
        const a = getPt(def.a), b = getPt(def.b), c = getPt(def.c);
        return a && b && c ? { x: a.x + b.x - c.x, y: a.y + b.y - c.y } : null;
      }
      case 'rot': {
        const c = getPt(def.c), p = getPt(def.p);
        if (!c || !p) return null;
        const ang = (def.ang || 0) * Math.PI / 180;
        const k = def.k != null ? def.k : 1;
        const dx = p.x - c.x, dy = p.y - c.y;
        const cs = Math.cos(ang), sn = Math.sin(ang);
        return { x: c.x + (dx * cs - dy * sn) * k, y: c.y + (dx * sn + dy * cs) * k };
      }
      case 'vec': {
        const o = getPt(def.o), a = getPt(def.a), b = getPt(def.b);
        if (!o || !a || !b) return null;
        let dx = b.x - a.x, dy = b.y - a.y;
        if (def.perp) { const t = dx; dx = dy; dy = -t; }
        if (def.distVal != null) {
          const len = Math.hypot(dx, dy);
          if (len < 1e-12) return { x: o.x, y: o.y };
          const dPx = def.distVal * ((geo && (geo.cmPx || geo.pxPerCm)) || 37.79527559);
          return { x: o.x + dx * dPx / len, y: o.y + dy * dPx / len };
        }
        const k = def.k != null ? def.k : 1;
        return { x: o.x + dx * k, y: o.y + dy * k };
      }
      case 'on': {
        const a = getPt(def.a), b = getPt(def.b);
        if (!a || !b) return null;
        let k = def.k != null ? def.k : 0.5;
        if (def.seg) k = Math.max(0, Math.min(1, k));
        return { x: a.x + (b.x - a.x) * k, y: a.y + (b.y - a.y) * k };
      }
      case 'len': {
        const a = getPt(def.a);
        if (!a) return null;
        const dPx = Math.max(1e-3, (def.val != null ? def.val : 2) * ((geo && (geo.cmPx || geo.pxPerCm)) || 37.79527559));
        const ang = def.ang || 0;
        return { x: a.x + dPx * Math.cos(ang), y: a.y + dPx * Math.sin(ang) };
      }
      case 'polar': {
        const o = getPt(def.o), r = getPt(def.ref);
        if (!o || !r) return null;
        const base = Math.atan2(r.y - o.y, r.x - o.x);
        const deg = def.fixedAng ? (def.angVal != null ? def.angVal : 60) : (def.curAngDeg != null ? def.curAngDeg : 60);
        const rad = base - deg * Math.PI / 180;
        const dPx = def.fixedDist ? Math.max(1e-3, (def.distVal != null ? def.distVal : 2) * ((geo && (geo.cmPx || geo.pxPerCm)) || 37.79527559)) : Math.max(4, def.curDistPx || 120);
        return { x: o.x + dPx * Math.cos(rad), y: o.y + dPx * Math.sin(rad) };
      }
      case 'inter': {
        if (!def.l1 || !def.l2) return null;
        const p1 = getPt(def.l1[0]), p2 = getPt(def.l1[1]), p3 = getPt(def.l2[0]), p4 = getPt(def.l2[1]);
        if (!p1 || !p2 || !p3 || !p4) return null;
        if (!def.c1 && !def.c2) {
          const d1x = p2.x - p1.x, d1y = p2.y - p1.y;
          const d2x = p4.x - p3.x, d2y = p4.y - p3.y;
          const det = d1x * d2y - d1y * d2x;
          if (Math.abs(det) < 1e-9) return null;
          const t = ((p3.x - p1.x) * d2y - (p3.y - p1.y) * d2x) / det;
          return { x: p1.x + d1x * t, y: p1.y + d1y * t };
        }
        const pts = [];
        if (def.c1 && def.c2) {
          const r1 = dist2(p1, p2), r2 = dist2(p3, p4);
          const dx = p3.x - p1.x, dy = p3.y - p1.y, d = Math.hypot(dx, dy);
          if (d > 1e-9 && d <= r1 + r2 + 1e-6 && d >= Math.abs(r1 - r2) - 1e-6) {
            const a = (r1 * r1 - r2 * r2 + d * d) / (2 * d);
            const h = Math.sqrt(Math.max(0, r1 * r1 - a * a));
            const xm = p1.x + a * dx / d, ym = p1.y + a * dy / d;
            pts.push({ x: xm + h * dy / d, y: ym - h * dx / d });
            pts.push({ x: xm - h * dy / d, y: ym + h * dx / d });
          }
        } else {
          const c = def.c1 ? p1 : p3;
          const r = def.c1 ? dist2(p1, p2) : dist2(p3, p4);
          const a = def.c1 ? p3 : p1;
          const b = def.c1 ? p4 : p2;
          const dx = b.x - a.x, dy = b.y - a.y, d2 = dx * dx + dy * dy;
          if (d2 > 1e-9) {
            const fx = a.x - c.x, fy = a.y - c.y;
            const B = 2 * (fx * dx + fy * dy);
            const C = fx * fx + fy * fy - r * r;
            const disc = B * B - 4 * d2 * C;
            if (disc >= -1e-6) {
              const s = Math.sqrt(Math.max(0, disc));
              const t1 = (-B - s) / (2 * d2);
              const t2 = (-B + s) / (2 * d2);
              pts.push({ x: a.x + dx * t1, y: a.y + dy * t1 });
              pts.push({ x: a.x + dx * t2, y: a.y + dy * t2 });
            }
          }
        }
        return pts[Math.min(def.which || 0, Math.max(0, pts.length - 1))] || null;
      }
      case 'bis': {
        const a = getPt(def.a), o = getPt(def.o), b = getPt(def.b);
        if (!a || !o || !b) return null;
        const d1 = dist2(a, o), d2 = dist2(b, o);
        if (d1 < 1e-9 || d2 < 1e-9) return null;
        let lx = (a.x - o.x) / d1 + (b.x - o.x) / d2;
        let ly = (a.y - o.y) / d1 + (b.y - o.y) / d2;
        const m = Math.hypot(lx, ly);
        if (m < 1e-9) { lx = (a.y - o.y) / d1; ly = -(a.x - o.x) / d1; }
        else { lx /= m; ly /= m; }
        return { x: o.x + lx * d1, y: o.y + ly * d1 };
      }
      case 'path': {
        if (!Array.isArray(def.pts) || !def.pts.length) return null;
        const ps = def.pts.map(getPt);
        if (ps.some((p) => !p)) return null;
        const kind = def.kind || def.on || 'circle';
        const k = def.k != null ? def.k : 0;
        const rad = (def.angleDeg != null && def.k == null) ? (-def.angleDeg * Math.PI / 180) : (k * Math.PI * 2);
        if (kind === 'circle' && ps.length >= 2) {
          const r = dist2(ps[0], ps[1]);
          return { x: ps[0].x + r * Math.cos(rad), y: ps[0].y + r * Math.sin(rad) };
        }
        if (kind === 'ellipse' && ps.length >= 3) {
          const rx = dist2(ps[0], ps[1]), ry = dist2(ps[0], ps[2]);
          const rot = Math.atan2(ps[1].y - ps[0].y, ps[1].x - ps[0].x);
          const lx = rx * Math.cos(rad), ly = ry * Math.sin(rad);
          return {
            x: ps[0].x + lx * Math.cos(rot) - ly * Math.sin(rot),
            y: ps[0].y + lx * Math.sin(rot) + ly * Math.cos(rot)
          };
        }
        return ps[0];
      }
      case 'ctan': {
        if (!def.c1 || !def.c2) return null;
        const p1 = getPt(def.c1[0]), p2 = getPt(def.c1[1]), p3 = getPt(def.c2[0]), p4 = getPt(def.c2[1]);
        if (!p1 || !p2 || !p3 || !p4) return null;
        const r1 = dist2(p1, p2), r2 = dist2(p3, p4);
        const dx = p3.x - p1.x, dy = p3.y - p1.y, d = Math.hypot(dx, dy);
        if (d < 1e-9) return null;
        const l = (def.inner ? -(r1 + r2) : (r2 - r1)) / d;
        if (Math.abs(l) > 1) return null;
        const ux = dx / d, uy = dy / d;
        const h = Math.sqrt(Math.max(0, 1 - l * l)) * (def.which ? -1 : 1);
        const nx = ux * l + uy * h, ny = uy * l - ux * h;
        const t1 = { x: p1.x - nx * r1, y: p1.y - ny * r1 };
        const t2 = def.inner ? { x: p3.x + nx * r2, y: p3.y + ny * r2 } : { x: p3.x - nx * r2, y: p3.y - ny * r2 };
        return def.on === 2 ? t2 : t1;
      }
      case 'p3d': {
        const o = getPt(def.o);
        if (!o) return null;
        const cm = (geo && (geo.cmPx || geo.pxPerCm)) || 37.79527559;
        const x = (def.vx || 0) * cm, y = (def.vy || 0) * cm, z = (def.vz || 0) * cm;
        return { x: o.x + x - 0.35 * y, y: o.y - z + 0.28 * y };
      }
      default:
        return null;
    }
  }

  function evalGeo(geo) {
    if (typeof window !== 'undefined' && window.__mnGeoKernel && typeof window.__mnGeoKernel.Tt === 'function' && geo && geo.points && !Array.isArray(geo.points)) {
      try {
        const kMap = window.__mnGeoKernel.Tt(geo);
        if (kMap && kMap.size > 0) return kMap;
      } catch (_) {}
    }
    const map = new Map();
    if (!geo || !geo.points) return map;
    const visiting = new Set();
    const getPt = (id) => {
      if (map.has(id)) return map.get(id);
      const pt = geo.points[id];
      if (!pt || visiting.has(id)) return null;
      visiting.add(id);
      const res = evalDef(pt.def, getPt, geo);
      visiting.delete(id);
      const valid = res && Number.isFinite(res.x) && Number.isFinite(res.y) ? res : null;
      map.set(id, valid);
      return valid;
    };
    for (const id of Object.keys(geo.points)) getPt(id);
    return map;
  }

  function pointDeps(def) {
    if (!def) return [];
    switch (def.t) {
      case 'mid': return [def.a, def.b];
      case 'foot': return [def.p, def.a, def.b];
      case 'rot': return [def.c, def.p];
      case 'sum': return [def.a, def.b, def.c];
      case 'vec': return [def.o, def.a, def.b];
      case 'on': return [def.a, def.b];
      case 'len': return [def.a];
      case 'polar': return [def.o, def.ref];
      case 'p3d': return [def.o];
      case 'inter': return [...(def.l1 || []), ...(def.l2 || [])];
      case 'bis': return [def.a, def.o, def.b];
      case 'path': return Array.isArray(def.pts) ? def.pts : [];
      case 'ctan': return [...(def.c1 || []), ...(def.c2 || [])];
      default: return [];
    }
  }

  // ============================================================================
  // 2. NUMBER & IDENTIFIER FORMATTING HELPERS
  // ============================================================================
  function fmtNum(v, decimals) {
    if (!Number.isFinite(v)) return '0';
    const d = decimals != null ? decimals : 2;
    const rounded = Math.abs(v) < 1e-9 ? 0 : Number(v.toFixed(d));
    if (Object.is(rounded, -0)) return '0';
    return String(rounded).replace(/(\.\d*?[1-9])0+$/, '$1').replace(/\.0+$/, '');
  }

  function snapCleanFraction(k) {
    const table = [
      [0.5, '0.5'],
      [1 / 3, '1/3'],
      [2 / 3, '2/3'],
      [0.25, '0.25'],
      [0.75, '0.75'],
      [0.2, '0.2'],
      [0.4, '0.4'],
      [0.6, '0.6'],
      [0.8, '0.8'],
      [1 / 6, '1/6'],
      [5 / 6, '5/6'],
      [-0.5, '-0.5'],
      [-1, '-1'],
      [1.5, '1.5'],
      [2, '2']
    ];
    for (const [val, repr] of table) {
      if (Math.abs(k - val) <= 1e-4) return repr;
    }
    return fmtNum(k, 5);
  }

  function snapCleanDeg(deg) {
    let d = ((deg % 360) + 540) % 360 - 180; // (-180, 180]
    if (d <= -180) d += 360;
    const specials = [-150, -135, -120, -90, -60, -45, -30, 0, 30, 45, 60, 90, 120, 135, 150, 180];
    for (const sp of specials) {
      if (Math.abs(d - sp) <= 1e-4) return sp;
    }
    return Math.abs(d - Math.round(d)) <= 1e-4 ? Math.round(d) : Number(fmtNum(d, 6));
  }

  function sanitizeTikzPointIdentity(rawLabel, usedIds, fallbackCounter) {
    const cleanRaw = String(rawLabel || '').trim();
    // Standard single uppercase/lowercase letter or with single prime (A, B, S, O, A', O')
    if (/^[A-Za-z]'?$/.test(cleanRaw) && !usedIds.has(cleanRaw)) {
      usedIds.add(cleanRaw);
      return { tid: cleanRaw, texLabel: cleanRaw, simpleForEach: true };
    }
    // Letter + subscript like A_1 or A1 or A'_1
    const subMatch = cleanRaw.match(/^([A-Za-z])('?)_?\{?(\d+)\}?$/);
    if (subMatch) {
      const base = subMatch[1];
      const prime = subMatch[2] || '';
      const num = subMatch[3];
      let tid = base + (prime ? 'p' : '') + num;
      while (usedIds.has(tid)) tid += 'x';
      usedIds.add(tid);
      const texLabel = prime ? `${base}'_{${num}}` : `${base}_{${num}}`;
      return { tid, texLabel, simpleForEach: false };
    }
    // Letter + double prime A''
    const dpMatch = cleanRaw.match(/^([A-Za-z])''$/);
    if (dpMatch) {
      let tid = dpMatch[1] + 'pp';
      while (usedIds.has(tid)) tid += 'x';
      usedIds.add(tid);
      return { tid, texLabel: `${dpMatch[1]}''`, simpleForEach: false };
    }
    // Clean ASCII word
    const ascii = cleanRaw.replace(/[^A-Za-z0-9]/g, '');
    if (ascii && /^[A-Za-z]/.test(ascii) && ascii.length <= 6 && !usedIds.has(ascii)) {
      usedIds.add(ascii);
      return { tid: ascii, texLabel: cleanRaw || ascii, simpleForEach: ascii === cleanRaw };
    }
    // Fallback auto-id (hidden or unlabeled anchor point)
    let tid = 'P' + (fallbackCounter.n++);
    while (usedIds.has(tid)) tid = 'P' + (fallbackCounter.n++);
    usedIds.add(tid);
    return { tid, texLabel: cleanRaw || '', simpleForEach: false };
  }

  function formatShapeLabelTex(raw) {
    let s = String(raw == null ? '' : raw).trim().replace(/^\$+|\$+$/g, '').trim();
    if (!s) return '';
    const greekMap = {
      'α': '\\alpha',
      'β': '\\beta',
      'γ': '\\gamma',
      'δ': '\\delta',
      'ε': '\\varepsilon',
      'ζ': '\\zeta',
      'η': '\\eta',
      'θ': '\\theta',
      'λ': '\\lambda',
      'μ': '\\mu',
      'π': '\\pi',
      'ρ': '\\rho',
      'σ': '\\sigma',
      'τ': '\\tau',
      'φ': '\\varphi',
      'ψ': '\\psi',
      'ω': '\\omega',
      'Δ': '\\Delta',
      'Γ': '\\Gamma',
      'Λ': '\\Lambda',
      'Σ': '\\Sigma',
      'Φ': '\\Phi',
      'Ψ': '\\Psi',
      'Ω': '\\Omega'
    };
    s = s.replace(/[αβγδεζηθλμπρστφψωΔΓΛΣΦΨΩ]/g, (ch, offset, full) => {
      const cmd = greekMap[ch] || ch;
      const next = full[offset + 1] || '';
      return /[A-Za-z]/.test(next) ? cmd + ' ' : cmd;
    });
    const subMatch = s.match(/^(\\[A-Za-z]+|[A-Za-z])('*)_?\{?(\d+)\}?$/);
    if (subMatch) {
      const base = subMatch[1];
      const primes = subMatch[2] || '';
      const digits = subMatch[3];
      return digits.length === 1 ? `${base}${primes}_${digits}` : `${base}${primes}_{${digits}}`;
    }
    s = s.replace(/_([A-Za-z0-9]{2,})(?!\})/g, '_{$1}');
    return s;
  }

  // ============================================================================
  // 3. OPTIMAL INTEGER GRID NORMALIZATION ENGINE
  // ============================================================================
  function isRevolutionKind(kind) {
    return ['cone', 'cylinder', 'sphere', 'frustumCone', 'truncCylinder', 'cap'].includes(kind);
  }

  function canExportSymbolically(pt, exportedSet, shapes) {
    if (!pt || !pt.def) return false;
    const d = pt.def;
    // Revolution solid control vertices should stay primary so their r, h, b variables stay crisp!
    const isRevControl = shapes.some((sh) => isRevolutionKind(sh.kind) && Array.isArray(sh.pts) && sh.pts.includes(pt.id));
    if (isRevControl && d.t !== 'mid' && d.t !== 'sum') return false;

    const deps = pointDeps(d);
    if (!deps.length || !deps.every((id) => exportedSet.has(id))) return false;

    switch (d.t) {
      case 'mid':
      case 'foot':
      case 'sum':
      case 'on':
      case 'rot':
        return true;
      case 'vec':
        return !d.distVal && !d.distParamId && !d.distExpr;
      case 'inter':
        return !d.c1 && !d.c2 && Array.isArray(d.l1) && Array.isArray(d.l2) && d.l1.length === 2 && d.l2.length === 2;
      default:
        return false;
    }
  }

  function optimizePrimaryGrid(primaryIds, rawMathMap, originId, opts) {
    const strictInteger = !!opts.strictInteger;
    const allowHalf = !strictInteger && opts.allowHalf !== false;
    const originRaw = rawMathMap.get(originId) || { x: 0, y: 0 };

    // Shift to origin (0, 0)
    const shifted = new Map();
    let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
    for (const id of primaryIds) {
      const p = rawMathMap.get(id);
      if (!p) continue;
      const sp = { x: p.x - originRaw.x, y: p.y - originRaw.y };
      shifted.set(id, sp);
      if (sp.x < minX) minX = sp.x;
      if (sp.x > maxX) maxX = sp.x;
      if (sp.y < minY) minY = sp.y;
      if (sp.y > maxY) maxY = sp.y;
    }

    const spanX = Math.max(maxX - minX, 1e-6);
    const spanY = Math.max(maxY - minY, 1e-6);
    const span = Math.max(spanX, spanY, 1e-4);

    // Pre-snap truly intended horizontal/vertical alignments within tight 0.6% tolerance
    const alignTol = 0.006 * span;
    const aligned = new Map();
    for (const [id, p] of shifted.entries()) {
      aligned.set(id, { x: p.x, y: p.y });
    }
    // Snap near-zero axes to exact 0 first
    for (const [id, p] of aligned.entries()) {
      if (id === originId) { p.x = 0; p.y = 0; continue; }
      if (Math.abs(p.x) < alignTol) p.x = 0;
      if (Math.abs(p.y) < alignTol) p.y = 0;
    }
    // Cluster remaining near-equal x / y values
    const clusterAxis = (axis) => {
      const entries = [...aligned.entries()].filter(([id]) => id !== originId).sort((a, b) => a[1][axis] - b[1][axis]);
      let i = 0;
      while (i < entries.length) {
        let j = i + 1;
        while (j < entries.length && Math.abs(entries[j][1][axis] - entries[i][1][axis]) < alignTol) j++;
        if (j - i > 1) {
          const vals = entries.slice(i, j).map((e) => e[1][axis]);
          const hasZero = vals.some((v) => v === 0);
          const avg = hasZero ? 0 : vals.reduce((s, v) => s + v, 0) / vals.length;
          for (let k = i; k < j; k++) entries[k][1][axis] = avg;
        }
        i = j;
      }
    };
    clusterAxis('x');
    clusterAxis('y');

    // Edge case: only 1 primary point
    if (primaryIds.length <= 1) {
      const out = new Map();
      if (primaryIds.length === 1) out.set(primaryIds[0], { x: 0, y: 0 });
      return { coords: out, scale: 1 / 56, gridStep: 1, error: 0, aspectErr: 0 };
    }

    // Build candidate scales s (cm / px)
    const candSet = new Set();
    const minWidthCm = (opts.targetWidthRange && opts.targetWidthRange[0]) || 3.5;
    const maxWidthCm = (opts.targetWidthRange && opts.targetWidthRange[1]) || (strictInteger ? 9.5 : 9.0);
    const idealSpan = opts.idealSpan || 5.2;
    const addScale = (s) => {
      if (!Number.isFinite(s) || s <= 0) return;
      const w = spanX * s;
      const h = spanY * s;
      const dom = Math.max(w, h);
      if (dom >= Math.max(2.0, minWidthCm - 0.5) && dom <= maxWidthCm + 0.6) {
        candSet.add(Number(s.toFixed(6)));
      }
    };

    // 1) Uniform sweep over [minWidthCm..maxWidthCm] cm dominant span
    for (let target = minWidthCm; target <= maxWidthCm + 1e-9; target += 0.05) {
      addScale(target / span);
      if (spanX > 0.2 * span) addScale(target / spanX);
      if (spanY > 0.2 * span) addScale(target / spanY);
    }
    // 2) Exact pairwise edge-length integer & half-integer ratios k / dist(Pi, Pj)
    const idList = [...aligned.keys()];
    for (let i = 0; i < idList.length; i++) {
      const pi = aligned.get(idList[i]);
      for (let j = i + 1; j < idList.length; j++) {
        const pj = aligned.get(idList[j]);
        const d = Math.hypot(pj.x - pi.x, pj.y - pi.y);
        if (d > 0.12 * span) {
          for (let k = 1; k <= 8; k++) addScale(k / d);
        }
      }
      if (Math.abs(pi.x) > 0.1 * span) {
        for (let k = 1; k <= 8; k++) addScale(k / Math.abs(pi.x));
      }
      if (Math.abs(pi.y) > 0.1 * span) {
        for (let k = 1; k <= 8; k++) addScale(k / Math.abs(pi.y));
      }
    }

    const candidates = [...candSet];
    const rawAspect = spanY > 1e-4 ? spanX / spanY : 1;

    function evaluateStep(step, strictGeo) {
      let best = null;
      for (const s of candidates) {
        const qMap = new Map();
        const seen = new Set();
        let degenerate = false;
        let sqErrSum = 0;
        let qMinX = Infinity, qMaxX = -Infinity, qMinY = Infinity, qMaxY = -Infinity;

        for (const id of idList) {
          const p = aligned.get(id);
          const sx = p.x * s;
          const sy = p.y * s;
          const qx = id === originId ? 0 : Math.round(sx / step) * step;
          const qy = id === originId ? 0 : Math.round(sy / step) * step;
          const key = `${qx.toFixed(4)},${qy.toFixed(4)}`;
          if (seen.has(key)) { degenerate = true; break; }
          seen.add(key);
          qMap.set(id, { x: qx, y: qy });
          const dx = qx - sx, dy = qy - sy;
          sqErrSum += dx * dx + dy * dy;
          if (qx < qMinX) qMinX = qx;
          if (qx > qMaxX) qMaxX = qx;
          if (qy < qMinY) qMinY = qy;
          if (qy > qMaxY) qMaxY = qy;
        }
        if (degenerate) continue;
        if (typeof opts.isValidSnap === 'function' && !opts.isValidSnap(qMap, s, strictGeo)) continue;

        const qW = qMaxX - qMinX;
        const qH = qMaxY - qMinY;
        const qDom = Math.max(qW, qH);
        if (qDom < 2.5 || qDom > 10.2) continue;

        // Check aspect ratio preservation (only meaningful when figure is 2D, not 1D segment)
        let aspectErr = 0;
        if (spanX > 0.15 * span && spanY > 0.15 * span) {
          if (qH < 1e-4 || qW < 1e-4) continue;
          const qAspect = qW / qH;
          aspectErr = Math.abs(qAspect - rawAspect) / rawAspect;
        }

        const normScale = Math.max(1e-4, s * span);
        const rmsErr = Math.sqrt(sqErrSum / idList.length) / normScale;
        const angleErr = typeof opts.edgeAnglePenalty === 'function' ? opts.edgeAnglePenalty(qMap) : 0;

        // Mild preference for compact textbook width ~4..7 cm (or ~2.5..4cm radius for revolution solids)
        const idealPenalty = Math.abs(qDom - idealSpan) * 0.0025;
        const score = rmsErr + aspectErr * 0.45 + angleErr * 0.18 + idealPenalty;

        if (!best || score < best.score) {
          best = { coords: qMap, scale: s, gridStep: step, error: rmsErr, aspectErr, score };
        }
      }
      return best;
    }

    // Pass 1: Strict geometric invariants (anti-false-parallelism, convexity, right-angle guards)
    const bestInt = evaluateStep(1, true);
    if (bestInt && (!allowHalf || (bestInt.error <= 0.024 && bestInt.aspectErr <= 0.045))) {
      return bestInt;
    }
    if (allowHalf) {
      const bestHalf = evaluateStep(0.5, true);
      if (bestHalf && (!bestInt || bestHalf.score + 0.012 < bestInt.score || bestInt.error > 0.024 || bestInt.aspectErr > 0.045)) {
        return bestHalf;
      }
    }
    if (bestInt) return bestInt;

    // Quarter-grid (0.25) fallback ONLY if both step = 1 and step = 0.5 failed strict isValidSnap
    if (allowHalf) {
      const bestQuarter = evaluateStep(0.25, true);
      if (bestQuarter) return bestQuarter;
    }

    // Pass 2: Two-tier fallback when strictInteger=true has zero non-parallel Z^2 candidates (or tight multi-circle config)
    if (strictInteger) {
      const relaxedInt = evaluateStep(1, false);
      if (relaxedInt) return relaxedInt;
    } else {
      const fineStrict = evaluateStep(0.125, true) || evaluateStep(0.25, false) || evaluateStep(0.5, false);
      if (fineStrict) return fineStrict;
    }

    // Ultimate distortion-free fallback: exact scaled coordinates at idealSpan
    const s = idealSpan / span;
    const out = new Map();
    for (const id of idList) {
      const p = aligned.get(id);
      out.set(id, {
        x: id === originId ? 0 : Number((p.x * s).toFixed(4)),
        y: id === originId ? 0 : Number((p.y * s).toFixed(4))
      });
    }
    return { coords: out, scale: s, gridStep: 0.25, error: 0, aspectErr: 0 };
  }

  // ============================================================================
  // 4. TARGET GEOMETRY EXTRACTION & TOPOLOGICAL ORDERING
  // ============================================================================
  function extractTargetGeo(geoArg) {
    const unwrapped = (geoArg && geoArg.geometry && geoArg.geometry.points && Array.isArray(geoArg.geometry.shapes))
      ? geoArg.geometry
      : geoArg;
    if (unwrapped && unwrapped.points && Array.isArray(unwrapped.shapes)) {
      const ptsObj = Array.isArray(unwrapped.points)
        ? Object.fromEntries(unwrapped.points.filter(Boolean).map((p) => [p.id, p]))
        : unwrapped.points;
      const defSpace = unwrapped.defCoordSpace || unwrapped._coordSpace || (geoArg && geoArg.meta && geoArg.meta.defCoordSpace) || '';
      return {
        points: ptsObj,
        shapes: unwrapped.shapes.filter((s) => s && !s.hidden && s.kind !== 'flatLink'),
        ...(unwrapped.cmPx || unwrapped.pxPerCm ? { cmPx: unwrapped.cmPx || unwrapped.pxPerCm } : {}),
        ...(defSpace ? { _coordSpace: defSpace } : {})
      };
    }
    const b = getBoard();
    if (!b || !b.doc || !b.doc.pages) return null;
    const pgIdx = (b.sel && Number.isInteger(b.sel.page))
      ? b.sel.page
      : (typeof b.currentPage === 'function' ? b.currentPage() : 0);
    const pg = b.doc.pages[pgIdx];
    if (!pg || !pg.geo) return null;
    const geo = pg.geo;

    const hasSelShapes = b.sel && b.sel.shapes && b.sel.shapes.size > 0;
    const hasSelPts = b.sel && b.sel.points && b.sel.points.size > 0;
    if (!hasSelShapes && !hasSelPts) {
      return {
        points: geo.points || {},
        shapes: (geo.shapes || []).filter((s) => s && !s.hidden && s.kind !== 'flatLink')
      };
    }

    const ptIds = new Set(hasSelPts ? [...b.sel.points] : []);
    const shapes = (geo.shapes || []).filter((s) => {
      if (!s || s.hidden || s.kind === 'flatLink') return false;
      if (hasSelShapes && b.sel.shapes.has(s.id)) return true;
      if (hasSelPts && Array.isArray(s.pts) && s.pts.every((id) => ptIds.has(id))) return true;
      return false;
    });
    shapes.forEach((s) => (s.pts || []).forEach((id) => ptIds.add(id)));

    // Expand parent deps
    let changed = true;
    while (changed) {
      changed = false;
      for (const pid of [...ptIds]) {
        const pt = geo.points[pid];
        if (!pt) continue;
        for (const dep of pointDeps(pt.def)) {
          if (geo.points[dep] && !ptIds.has(dep)) {
            ptIds.add(dep);
            changed = true;
          }
        }
      }
    }
    const points = {};
    for (const pid of ptIds) {
      if (geo.points[pid]) points[pid] = geo.points[pid];
    }
    return { points, shapes };
  }

  function topoSortPoints(pointIds, pointsObj, derivedSet) {
    const visited = new Set();
    const temp = new Set();
    const order = [];
    const visit = (id) => {
      if (visited.has(id) || temp.has(id)) return;
      temp.add(id);
      if (derivedSet.has(id)) {
        const pt = pointsObj[id];
        for (const dep of pointDeps(pt && pt.def)) {
          if (pointsObj[dep]) visit(dep);
        }
      }
      temp.delete(id);
      visited.add(id);
      order.push(id);
    };
    for (const id of pointIds) visit(id);
    return order;
  }

  // ============================================================================
  // 5. MAIN GENERATOR: generateTikz(geoArg, opts)
  // ============================================================================
  function generateTikz(geoArg, opts) {
    const o = Object.assign({
      strictInteger: false,
      allowHalf: true,
      useForeach: true,
      showDots: true,
      hatchFills: false
    }, opts || {});

    const target = extractTargetGeo(geoArg);
    if (!target || !target.points || Object.keys(target.points).length === 0) {
      return {
        code: '',
        stats: { points: 0, shapes: 0, gridStep: 1 },
        validation: validateTikz('')
      };
    }

    const shapes = target.shapes.filter((s) => s && !s.hidden && s.kind !== 'flatLink');
    const renderShapes = shapes.filter((s) => s.kind !== 'solid');
    const liveCoords = evalGeo(target);

    // Collect active points (used by shapes OR shown visibly)
    const activePtSet = new Set();
    for (const sh of renderShapes) {
      for (const pid of (sh.pts || [])) {
        if (target.points[pid] && liveCoords.get(pid)) activePtSet.add(pid);
      }
    }
    for (const pt of Object.values(target.points)) {
      if (pt && pt.show && !pt.hidden && liveCoords.get(pt.id)) activePtSet.add(pt.id);
    }
    // Pull in transitive deps for ALL derived points so every constraint can be re-evaluated after snapping free points
    let expanded = true;
    while (expanded) {
      expanded = false;
      for (const pid of [...activePtSet]) {
        const pt = target.points[pid];
        if (!pt || !pt.def || pt.def.t === 'free') continue;
        const deps = pointDeps(pt.def);
        if (deps.length && deps.every((d) => target.points[d] && liveCoords.get(d))) {
          for (const d of deps) {
            if (!activePtSet.has(d)) { activePtSet.add(d); expanded = true; }
          }
        }
      }
    }

    const activeIds = [...activePtSet];
    if (!activeIds.length) {
      return {
        code: '',
        stats: { points: 0, shapes: 0, gridStep: 1 },
        validation: validateTikz('')
      };
    }

    // Flip Y axis unless input def is already in math_y_up
    const isInputMathYUp = target._coordSpace === 'math_y_up' || target._coordSpace === 'math-y-up';
    const rawMathMap = new Map();
    for (const id of activeIds) {
      const c = liveCoords.get(id);
      rawMathMap.set(id, { x: c.x, y: isInputMathYUp ? c.y : -c.y });
    }

    // Separate true free degrees of freedom (`primaryIds`) from constrained/derived points (`derivedSet`)
    // NEVER snap derived points (mid, foot, sum, on, rot, vec, inter ll/lc/cc, bis, path, ctan, polar, len, p3d) independently!
    const derivedSet = new Set();
    const symbolicSet = new Set();
    for (const id of activeIds) {
      const pt = target.points[id];
      const d = pt && pt.def;
      if (d && d.t && d.t !== 'free') {
        const isRevCtrl = renderShapes.some((sh) => isRevolutionKind(sh.kind) && Array.isArray(sh.pts) && sh.pts.includes(id));
        const deps = pointDeps(d);
        if (!(isRevCtrl && d.t !== 'mid' && d.t !== 'sum') && deps.length > 0 && deps.every((dep) => activePtSet.has(dep))) {
          derivedSet.add(id);
          if (canExportSymbolically(pt, activePtSet, renderShapes)) {
            symbolicSet.add(id);
          }
        }
      }
    }

    // Break any cycle in derivedSet safely before topological evaluation
    const checkVisited = new Set();
    const checkStack = new Set();
    const breakCycles = (id) => {
      if (checkVisited.has(id)) return;
      if (checkStack.has(id)) {
        derivedSet.delete(id);
        symbolicSet.delete(id);
        return;
      }
      checkStack.add(id);
      if (derivedSet.has(id)) {
        for (const dep of pointDeps(target.points[id] && target.points[id].def)) {
          if (activePtSet.has(dep)) breakCycles(dep);
        }
      }
      checkStack.delete(id);
      checkVisited.add(id);
    };
    for (const id of activeIds) breakCycles(id);

    const primaryIds = activeIds.filter((id) => !derivedSet.has(id));
    if (primaryIds.length === 0) {
      derivedSet.delete(activeIds[0]);
      symbolicSet.delete(activeIds[0]);
      primaryIds.push(activeIds[0]);
    }

    const sortedIds = topoSortPoints(activeIds, target.points, derivedSet);
    const cmPx = (target && (target.cmPx || target.pxPerCm)) || 37.79527559;

    function evalDerivedInMathSpace(id, coordLookup, scaleFactor) {
      const pt = target.points[id];
      const d = pt && pt.def;
      if (!d) return null;
      const g = (k) => coordLookup.get(k);
      switch (d.t) {
        case 'mid': {
          const a = g(d.a), b = g(d.b);
          return a && b ? { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 } : null;
        }
        case 'foot': {
          const p = g(d.p), a = g(d.a), b = g(d.b);
          if (!p || !a || !b) return null;
          const dx = b.x - a.x, dy = b.y - a.y, d2 = dx * dx + dy * dy;
          if (d2 < 1e-9) return null;
          const t = ((p.x - a.x) * dx + (p.y - a.y) * dy) / d2;
          return { x: a.x + dx * t, y: a.y + dy * t };
        }
        case 'sum': {
          const a = g(d.a), b = g(d.b), c = g(d.c);
          return a && b && c ? { x: a.x + b.x - c.x, y: a.y + b.y - c.y } : null;
        }
        case 'on': {
          const a = g(d.a), b = g(d.b);
          if (!a || !b) return null;
          let k = d.k != null ? d.k : 0.5;
          if (d.seg) k = Math.max(0, Math.min(1, k));
          return { x: a.x + (b.x - a.x) * k, y: a.y + (b.y - a.y) * k };
        }
        case 'rot': {
          const c = g(d.c), p = g(d.p);
          if (!c || !p) return null;
          const rawDeg = isInputMathYUp ? (d.ang || 0) : -(d.ang || 0);
          const deg = snapCleanDeg(rawDeg);
          const rad = deg * Math.PI / 180;
          const k = d.k != null ? d.k : 1;
          const dx = p.x - c.x, dy = p.y - c.y;
          return { x: c.x + (dx * Math.cos(rad) - dy * Math.sin(rad)) * k, y: c.y + (dx * Math.sin(rad) + dy * Math.cos(rad)) * k };
        }
        case 'vec': {
          const vo = g(d.o), a = g(d.a), b = g(d.b);
          if (!vo || !a || !b) return null;
          let dx = b.x - a.x, dy = b.y - a.y;
          if (d.perp) {
            // Kernel Hg in Canvas Y-down is (dy_c, -dx_c) -> in Math Y-up is (-dy_m, dx_m), i.e., +90 deg CCW
            const t = dx; dx = -dy; dy = t;
          }
          if (d.distVal != null) {
            const len = Math.hypot(dx, dy);
            if (len < 1e-9) return { x: vo.x, y: vo.y };
            const dCm = d.distVal * cmPx * scaleFactor;
            return { x: vo.x + dx * dCm / len, y: vo.y + dy * dCm / len };
          }
          const k = d.k != null ? d.k : 1;
          return { x: vo.x + dx * k, y: vo.y + dy * k };
        }
        case 'len': {
          const a = g(d.a);
          if (!a) return null;
          const dCm = Math.max(1e-4, (d.val != null ? d.val : 2) * cmPx * scaleFactor);
          const ang = -(d.ang || 0);
          return { x: a.x + dCm * Math.cos(ang), y: a.y + dCm * Math.sin(ang) };
        }
        case 'polar': {
          const po = g(d.o), pr = g(d.ref);
          if (!po || !pr) return null;
          const base = Math.atan2(pr.y - po.y, pr.x - po.x);
          const deg = d.fixedAng ? (d.angVal != null ? d.angVal : 60) : (d.curAngDeg != null ? d.curAngDeg : 60);
          const rad = base + deg * Math.PI / 180;
          const dCm = (d.fixedDist ? Math.max(1e-4, (d.distVal != null ? d.distVal : 2) * cmPx) : Math.max(4, d.curDistPx || 120)) * scaleFactor;
          return { x: po.x + dCm * Math.cos(rad), y: po.y + dCm * Math.sin(rad) };
        }
        case 'inter': {
          if (!d.l1 || !d.l2) return null;
          const p1 = g(d.l1[0]), p2 = g(d.l1[1]), p3 = g(d.l2[0]), p4 = g(d.l2[1]);
          if (!p1 || !p2 || !p3 || !p4) return null;
          if (!d.c1 && !d.c2) {
            const d1x = p2.x - p1.x, d1y = p2.y - p1.y;
            const d2x = p4.x - p3.x, d2y = p4.y - p3.y;
            const det = d1x * d2y - d1y * d2x;
            if (Math.abs(det) < 1e-6) return null;
            const t = ((p3.x - p1.x) * d2y - (p3.y - p1.y) * d2x) / det;
            return { x: p1.x + d1x * t, y: p1.y + d1y * t };
          }
          const pts = [];
          if (d.c1 && d.c2) {
            const r1 = dist2(p1, p2), r2 = dist2(p3, p4);
            const dx = p3.x - p1.x, dy = p3.y - p1.y, dist = Math.hypot(dx, dy);
            if (dist > 1e-7 && dist <= r1 + r2 + 1e-5 && dist >= Math.abs(r1 - r2) - 1e-5) {
              const a = (r1 * r1 - r2 * r2 + dist * dist) / (2 * dist);
              const h = Math.sqrt(Math.max(0, r1 * r1 - a * a));
              const xm = p1.x + a * dx / dist, ym = p1.y + a * dy / dist;
              // Exact R_Y image of Canvas _Y roots (which=0 -> -h*dy, +h*dx; which=1 -> +h*dy, -h*dx)
              pts.push({ x: xm - h * dy / dist, y: ym + h * dx / dist });
              pts.push({ x: xm + h * dy / dist, y: ym - h * dx / dist });
            }
          } else {
            const c = d.c1 ? p1 : p3;
            const r = d.c1 ? dist2(p1, p2) : dist2(p3, p4);
            const la = d.c1 ? p3 : p1;
            const lb = d.c1 ? p4 : p2;
            const dx = lb.x - la.x, dy = lb.y - la.y, d2 = dx * dx + dy * dy;
            if (d2 > 1e-9) {
              const fx = la.x - c.x, fy = la.y - c.y;
              const B = 2 * (fx * dx + fy * dy);
              const C = fx * fx + fy * fy - r * r;
              const disc = B * B - 4 * d2 * C;
              if (disc >= -1e-5) {
                const s = Math.sqrt(Math.max(0, disc));
                const t1 = (-B - s) / (2 * d2);
                const t2 = (-B + s) / (2 * d2);
                pts.push({ x: la.x + dx * t1, y: la.y + dy * t1 });
                pts.push({ x: la.x + dx * t2, y: la.y + dy * t2 });
              }
            }
          }
          return pts[Math.min(d.which || 0, Math.max(0, pts.length - 1))] || null;
        }
        case 'bis': {
          const a = g(d.a), bo = g(d.o), b = g(d.b);
          if (!a || !bo || !b) return null;
          const d1 = dist2(a, bo), d2 = dist2(b, bo);
          if (d1 < 1e-9 || d2 < 1e-9) return null;
          let lx = (a.x - bo.x) / d1 + (b.x - bo.x) / d2;
          let ly = (a.y - bo.y) / d1 + (b.y - bo.y) / d2;
          const m = Math.hypot(lx, ly);
          if (m < 1e-9) { lx = -(a.y - bo.y) / d1; ly = (a.x - bo.x) / d1; }
          else { lx /= m; ly /= m; }
          return { x: bo.x + lx * d1, y: bo.y + ly * d1 };
        }
        case 'path': {
          if (!Array.isArray(d.pts) || !d.pts.length) return null;
          const ps = d.pts.map(g);
          if (ps.some((p) => !p)) return null;
          const kind = d.kind || d.on || 'circle';
          const k = d.k != null ? d.k : 0;
          const rad = (d.angleDeg != null && d.k == null) ? (d.angleDeg * Math.PI / 180) : (-k * Math.PI * 2);
          if (kind === 'circle' && ps.length >= 2) {
            const r = dist2(ps[0], ps[1]);
            return { x: ps[0].x + r * Math.cos(rad), y: ps[0].y + r * Math.sin(rad) };
          }
          if (kind === 'ellipse' && ps.length >= 3) {
            const rx = dist2(ps[0], ps[1]), ry = dist2(ps[0], ps[2]);
            const rot = Math.atan2(ps[1].y - ps[0].y, ps[1].x - ps[0].x);
            const lx = rx * Math.cos(rad), ly = ry * Math.sin(rad);
            return {
              x: ps[0].x + lx * Math.cos(rot) - ly * Math.sin(rot),
              y: ps[0].y + lx * Math.sin(rot) + ly * Math.cos(rot)
            };
          }
          return ps[0];
        }
        case 'ctan': {
          if (!d.c1 || !d.c2) return null;
          const p1 = g(d.c1[0]), p2 = g(d.c1[1]), p3 = g(d.c2[0]), p4 = g(d.c2[1]);
          if (!p1 || !p2 || !p3 || !p4) return null;
          const r1 = dist2(p1, p2), r2 = dist2(p3, p4);
          const dx = p3.x - p1.x, dy = p3.y - p1.y, dist = Math.hypot(dx, dy);
          if (dist < 1e-9) return null;
          const l = (d.inner ? -(r1 + r2) : (r2 - r1)) / dist;
          if (Math.abs(l) > 1) return null;
          const ux = dx / dist, uy = dy / dist;
          const h = Math.sqrt(Math.max(0, 1 - l * l)) * (d.which ? -1 : 1);
          const nx = ux * l - uy * h, ny = uy * l + ux * h;
          const t1 = { x: p1.x - nx * r1, y: p1.y - ny * r1 };
          const t2 = d.inner ? { x: p3.x + nx * r2, y: p3.y + ny * r2 } : { x: p3.x - nx * r2, y: p3.y - ny * r2 };
          return d.on === 2 ? t2 : t1;
        }
        case 'p3d': {
          const po = g(d.o);
          if (!po) return null;
          const sCm = cmPx * scaleFactor;
          const x = (d.vx || 0) * sCm, y = (d.vy || 0) * sCm, z = (d.vz || 0) * sCm;
          return { x: po.x + x - 0.35 * y, y: po.y + z - 0.28 * y };
        }
        default:
          return null;
      }
    }

    // Pick canonical origin (0, 0)
    let originId = primaryIds[0];
    const revShape = renderShapes.find((sh) => isRevolutionKind(sh.kind) && sh.pts && primaryIds.includes(sh.pts[0]));
    const conicShape = renderShapes.find((sh) => ['circle', 'ellipse', 'annulus', 'hyperbola'].includes(sh.kind) && sh.pts && primaryIds.includes(sh.pts[0]));
    if (revShape) {
      originId = revShape.pts[0];
    } else if (conicShape && primaryIds.length <= 4) {
      originId = conicShape.pts[0];
    } else {
      // Bottom-leftmost primary point (preferring labeled vertices like A or O)
      let minY = Infinity;
      for (const id of primaryIds) {
        const p = rawMathMap.get(id);
        if (p.y < minY) minY = p.y;
      }
      const ys = primaryIds.map((id) => rawMathMap.get(id).y);
      const ySpan = Math.max(...ys) - Math.min(...ys) || 1;
      const bottomBand = primaryIds.filter((id) => rawMathMap.get(id).y <= minY + 0.06 * ySpan);
      bottomBand.sort((a, b) => rawMathMap.get(a).x - rawMathMap.get(b).x);
      originId = bottomBand[0] || primaryIds[0];
    }

    // Precompute geometric invariants on rawMathMap so candidate grid snaps NEVER distort convexity, parallelism, or right angles!
    let pMinX = Infinity, pMaxX = -Infinity, pMinY = Infinity, pMaxY = -Infinity;
    for (const id of primaryIds) {
      const p = rawMathMap.get(id);
      if (!p) continue;
      if (p.x < pMinX) pMinX = p.x;
      if (p.x > pMaxX) pMaxX = p.x;
      if (p.y < pMinY) pMinY = p.y;
      if (p.y > pMaxY) pMaxY = p.y;
    }
    const rawPrimarySpan = Math.max(pMaxX - pMinX, pMaxY - pMinY, 1e-4);
    const rawCrossThresh = 0.035 * rawPrimarySpan * rawPrimarySpan;
    const primaryTriples = [];
    for (let i = 0; i < primaryIds.length; i++) {
      const idA = primaryIds[i], pA = rawMathMap.get(idA);
      for (let j = i + 1; j < primaryIds.length; j++) {
        const idB = primaryIds[j], pB = rawMathMap.get(idB);
        for (let k = j + 1; k < primaryIds.length; k++) {
          const idC = primaryIds[k], pC = rawMathMap.get(idC);
          const cr = (pB.x - pA.x) * (pC.y - pA.y) - (pB.y - pA.y) * (pC.x - pA.x);
          if (Math.abs(cr) > rawCrossThresh) {
            primaryTriples.push({ idA, idB, idC, sign: Math.sign(cr) });
          }
        }
      }
    }

    // Extract all undirected drawn edges from renderShapes (segments, lines/rays, and polygon edges)
    const drawnEdgeMap = new Map();
    const registerDrawnEdge = (u, v) => {
      if (!u || !v || u === v || !rawMathMap.has(u) || !rawMathMap.has(v)) return;
      const key = u < v ? `${u}|${v}` : `${v}|${u}`;
      if (drawnEdgeMap.has(key)) return;
      const pu = rawMathMap.get(u), pv = rawMathMap.get(v);
      const dx = pv.x - pu.x, dy = pv.y - pu.y;
      const len = Math.hypot(dx, dy);
      if (len < 1e-5) return;
      drawnEdgeMap.set(key, { u, v, ux: dx / len, uy: dy / len, rawLen: len });
    };
    for (const sh of renderShapes) {
      const pts = sh.pts || [];
      if ((sh.kind === 'segment' || sh.kind === 'line' || sh.kind === 'ray') && pts.length >= 2) {
        registerDrawnEdge(pts[0], pts[1]);
      } else if (sh.kind === 'polygon' && pts.length >= 3 && sh.width !== 0) {
        const gapSet = new Set(sh.gaps || []);
        for (let i = 0; i < pts.length; i++) {
          if (!gapSet.has(i)) registerDrawnEdge(pts[i], pts[(i + 1) % pts.length]);
        }
      }
    }
    const drawnEdges = [...drawnEdgeMap.values()];
    const primaryDrawnEdges = drawnEdges.filter((e) => !derivedSet.has(e.u) && !derivedSet.has(e.v));
    const hasDashed = renderShapes.some((s) => !!s.dashed || (Array.isArray(s.hiddenSides) && s.hiddenSides.length > 0))
      || shapes.some((s) => s.kind === 'solid' || isRevolutionKind(s.kind));

    const edgePairs = [];
    for (let i = 0; i < drawnEdges.length; i++) {
      const e1 = drawnEdges[i];
      for (let j = i + 1; j < drawnEdges.length; j++) {
        const e2 = drawnEdges[j];
        const sinRaw = Math.abs(e1.ux * e2.uy - e1.uy * e2.ux);
        const absCosRaw = Math.abs(e1.ux * e2.ux + e1.uy * e2.uy);
        const sharesVertex = (e1.u === e2.u || e1.u === e2.v || e1.v === e2.u || e1.v === e2.v);
        edgePairs.push({ i, j, sinRaw, absCosRaw, sharesVertex });
      }
    }

    const euclidRightShapes = [];
    for (const sh of renderShapes) {
      if (sh.kind === 'right' && Array.isArray(sh.pts) && sh.pts.length >= 3) {
        const [a, v, b] = sh.pts;
        const pa = rawMathMap.get(a), pv = rawMathMap.get(v), pb = rawMathMap.get(b);
        if (pa && pv && pb) {
          const dx1 = pa.x - pv.x, dy1 = pa.y - pv.y, l1 = Math.hypot(dx1, dy1);
          const dx2 = pb.x - pv.x, dy2 = pb.y - pv.y, l2 = Math.hypot(dx2, dy2);
          if (l1 > 1e-5 && l2 > 1e-5) {
            const cosRaw = (dx1 * dx2 + dy1 * dy2) / (l1 * l2);
            if (Math.abs(cosRaw) < 0.015) euclidRightShapes.push({ a, v, b });
          }
        }
      }
    }

    const edgeAnglePenalty = (qMap) => {
      if (!primaryDrawnEdges.length) return 0;
      let sqSum = 0;
      let cnt = 0;
      for (const e of primaryDrawnEdges) {
        const qu = qMap.get(e.u), qv = qMap.get(e.v);
        if (!qu || !qv) continue;
        const dx = qv.x - qu.x, dy = qv.y - qu.y, len = Math.hypot(dx, dy);
        if (len < 1e-5) continue;
        const sinDiff = (dx / len) * e.uy - (dy / len) * e.ux;
        sqSum += sinDiff * sinDiff;
        cnt++;
      }
      return cnt ? Math.sqrt(sqSum / cnt) : 0;
    };

    const visIds = sortedIds.filter((id) => target.points[id] && target.points[id].show);
    const snapUx = new Float64Array(drawnEdges.length);
    const snapUy = new Float64Array(drawnEdges.length);

    // Validate candidate primary grid snap against orientation, parallelism, orthogonality & circle/tangent existence!
    const isValidSnap = (qMap, sFactor, strictGeo) => {
      const enforceStrictAngles = strictGeo !== false;

      // (a) Orientation / Convexity Preservation on primary triples
      const minSnapCross = 0.012 * (rawPrimarySpan * sFactor) * (rawPrimarySpan * sFactor);
      for (let t = 0; t < primaryTriples.length; t++) {
        const tr = primaryTriples[t];
        const qA = qMap.get(tr.idA), qB = qMap.get(tr.idB), qC = qMap.get(tr.idC);
        const crSnap = (qB.x - qA.x) * (qC.y - qA.y) - (qB.y - qA.y) * (qC.x - qA.x);
        if (Math.sign(crSnap) !== tr.sign || Math.abs(crSnap) <= minSnapCross) return false;
      }

      // Evaluate full simulated coordinate map (primary qMap + re-evaluated derivedSet)
      const simMap = new Map(qMap);
      for (const id of sortedIds) {
        if (!derivedSet.has(id)) continue;
        const ev = evalDerivedInMathSpace(id, simMap, sFactor);
        if (!ev || !Number.isFinite(ev.x) || !Number.isFinite(ev.y)) return false;
        simMap.set(id, ev);
      }

      // Ensure distinct visible points (e.g. two tangent points B, C or close vertices) do not collapse
      for (let i = 0; i < visIds.length; i++) {
        for (let j = i + 1; j < visIds.length; j++) {
          const rA = rawMathMap.get(visIds[i]), rB = rawMathMap.get(visIds[j]);
          const sA = simMap.get(visIds[i]), sB = simMap.get(visIds[j]);
          if (rA && rB && sA && sB && dist2(rA, rB) * sFactor > 0.25 && dist2(sA, sB) < 0.08) {
            return false;
          }
        }
      }

      // Unit direction vectors of all drawn edges in simMap
      for (let k = 0; k < drawnEdges.length; k++) {
        const e = drawnEdges[k];
        const su = simMap.get(e.u), sv = simMap.get(e.v);
        if (!su || !sv) return false;
        const dx = sv.x - su.x, dy = sv.y - su.y;
        const len = Math.hypot(dx, dy);
        if (e.rawLen * sFactor > 0.15 && len < 0.06) return false;
        if (len < 1e-6) return false;
        snapUx[k] = dx / len;
        snapUy[k] = dy / len;
      }

      // (b) Anti-False-Parallelism & True-Parallelism Preservation + (c2) 2D False-Orthogonality Guard
      for (let pIdx = 0; pIdx < edgePairs.length; pIdx++) {
        const ep = edgePairs[pIdx];
        const u1x = snapUx[ep.i], u1y = snapUy[ep.i];
        const u2x = snapUx[ep.j], u2y = snapUy[ep.j];
        const sinSnap = Math.abs(u1x * u2y - u1y * u2x);
        if (ep.sinRaw < 0.008 && sinSnap >= 0.01) return false;
        if (enforceStrictAngles && ep.sinRaw > 0.06 && sinSnap < 0.045) return false;
        if (enforceStrictAngles && !hasDashed && ep.sharesVertex && ep.absCosRaw > 0.10) {
          const absCosSnap = Math.abs(u1x * u2x + u1y * u2y);
          if (absCosSnap < 0.015) return false;
        }
      }

      // (c1) 2D Euclidean Right-Angle Preservation
      for (let rIdx = 0; rIdx < euclidRightShapes.length; rIdx++) {
        const rt = euclidRightShapes[rIdx];
        const sa = simMap.get(rt.a), sv = simMap.get(rt.v), sb = simMap.get(rt.b);
        if (!sa || !sv || !sb) return false;
        const dx1 = sa.x - sv.x, dy1 = sa.y - sv.y, l1 = Math.hypot(dx1, dy1);
        const dx2 = sb.x - sv.x, dy2 = sb.y - sv.y, l2 = Math.hypot(dx2, dy2);
        if (l1 < 1e-4 || l2 < 1e-4) return false;
        const absCosSnap = Math.abs((dx1 * dx2 + dy1 * dy2) / (l1 * l2));
        if (absCosSnap >= 0.02) return false;
      }

      return true;
    };

    // Run Optimal Integer Grid Normalization on FREE primary points only
    const gridOpts = revShape
      ? Object.assign({}, o, { targetWidthRange: [2.2, 4.5], idealSpan: 3.0, isValidSnap, edgeAnglePenalty })
      : Object.assign({}, o, { isValidSnap, edgeAnglePenalty });
    const grid = optimizePrimaryGrid(primaryIds, rawMathMap, originId, gridOpts);

    // Evaluate final TikZ coordinates for ALL points (snapped primary + exact re-evaluated derived!)
    const tikzCoords = new Map(grid.coords);
    const resolvedSymbolic = new Set();

    for (const id of sortedIds) {
      if (!derivedSet.has(id)) continue;
      const ev = evalDerivedInMathSpace(id, tikzCoords, grid.scale);
      if (ev && Number.isFinite(ev.x) && Number.isFinite(ev.y)) {
        tikzCoords.set(id, ev);
        if (symbolicSet.has(id)) resolvedSymbolic.add(id);
      } else {
        // Safe non-NaN fallback scaled from rawMathMap without destructive grid rounding
        const raw = rawMathMap.get(id);
        const origRaw = rawMathMap.get(originId);
        tikzCoords.set(id, {
          x: Number(((raw.x - origRaw.x) * grid.scale).toFixed(5)),
          y: Number(((raw.y - origRaw.y) * grid.scale).toFixed(5))
        });
      }
    }

    // Assign clean unique TikZ IDs & labels
    const usedIds = new Set();
    const autoCtr = { n: 1 };
    const idInfo = new Map();
    // Process labeled points first so single letters get priority
    const labelFirst = sortedIds.slice().sort((a, b) => {
      const la = (target.points[a] && target.points[a].label) ? 0 : 1;
      const lb = (target.points[b] && target.points[b].label) ? 0 : 1;
      return la - lb;
    });
    for (const id of labelFirst) {
      const pt = target.points[id];
      idInfo.set(id, sanitizeTikzPointIdentity(pt && pt.label, usedIds, autoCtr));
    }

    // Build `declare function={...}` variables for clean DoMinhMath style (Rules 4.2 & 4.3)
    const declVars = []; // [{ name, val }]
    const declMap = new Map(); // name -> val
    const addDecl = (name, val) => {
      const vStr = fmtNum(val, 5);
      if (declMap.has(name)) {
        if (declMap.get(name) === vStr) return name;
        return null;
      }
      declMap.set(name, vStr);
      declVars.push({ name, val: vStr });
      return name;
    };

    const primaryExpr = new Map(); // ptId -> TikZ coord expr string
    const primaryOrder = sortedIds.filter((id) => !derivedSet.has(id));
    const nonSymbolicDerivedOrder = sortedIds.filter((id) => derivedSet.has(id) && !resolvedSymbolic.has(id));

    // Check if there is a revolution solid for canonical variable names (r, h, b, R)
    const revRadiusVar = new Map(); // shape.id -> { rVar, bVar, r2Var, b2Var, hVar }
    for (const sh of renderShapes) {
      if (!isRevolutionKind(sh.kind) || !sh.pts || sh.pts.length < 2) continue;
      const oPt = tikzCoords.get(sh.pts[0]);
      const rPt = tikzCoords.get(sh.pts[1]);
      if (!oPt || !rPt) continue;
      const rVal = Math.max(0.5, Number(dist2(oPt, rPt).toFixed(2)));
      const bVal = Number((rVal * 0.32).toFixed(2));
      const rName = sh.kind === 'sphere' || sh.kind === 'frustumCone'
        ? (addDecl('R', rVal) || addDecl('rA', rVal))
        : (addDecl('r', rVal) || addDecl('rA', rVal));
      const bName = sh.kind === 'frustumCone'
        ? (addDecl('bA', bVal) || addDecl('b', bVal))
        : (addDecl('b', bVal) || addDecl('bA', bVal));

      let r2Name = null, b2Name = null, hName = null;
      if (sh.pts[2]) {
        const topPt = tikzCoords.get(sh.pts[2]);
        if (topPt && Math.abs(topPt.x - oPt.x) < 1e-4 && topPt.y > oPt.y) {
          hName = addDecl('h', topPt.y - oPt.y) || addDecl('hA', topPt.y - oPt.y);
        }
      }
      if (sh.kind === 'frustumCone' && sh.pts[2] && sh.pts[3]) {
        const o2 = tikzCoords.get(sh.pts[2]), r2 = tikzCoords.get(sh.pts[3]);
        if (o2 && r2) {
          const r2Val = Math.max(0.3, Number(dist2(o2, r2).toFixed(2)));
          const b2Val = Number((r2Val * 0.32).toFixed(2));
          r2Name = addDecl('r', r2Val) || addDecl('rB', r2Val);
          b2Name = addDecl('bB', b2Val);
        }
      }
      revRadiusVar.set(sh.id, { rName, bName, r2Name, b2Name, hName, rVal, bVal });
    }

    // Assign clean named variables & polar coordinates for primary points on axes
    const usedPosXNames = ['a', 'b', 'c', 'd'];
    const usedPosYNames = ['h', 'k', 'c'];
    let skewAssigned = false;

    for (const id of primaryOrder) {
      const p = tikzCoords.get(id);
      if (!p) continue;
      const x = Number(fmtNum(p.x, 6));
      const y = Number(fmtNum(p.y, 6));

      if (x === 0 && y === 0) {
        primaryExpr.set(id, '(0,0)');
        continue;
      }

      // Check if matches an existing declared variable on an axis
      const findVarWithVal = (val, preferredList) => {
        const s = fmtNum(val, 5);
        for (const pref of preferredList) {
          if (declMap.get(pref) === s) return pref;
        }
        for (const [k, v] of declMap.entries()) {
          if (v === s && /^[a-zA-Z]$/.test(k)) return k;
        }
        return null;
      };

      if (y === 0 && x > 0) {
        let vName = findVarWithVal(x, ['r', 'R', 'a', 'b']);
        if (!vName) {
          for (const cand of usedPosXNames) {
            if (!declMap.has(cand)) { vName = addDecl(cand, x); break; }
          }
        }
        primaryExpr.set(id, vName ? `(0:${vName})` : `(0:${fmtNum(x, 6)})`);
      } else if (y === 0 && x < 0) {
        const ax = Math.abs(x);
        const vName = findVarWithVal(ax, ['r', 'R', 'a', 'b']);
        primaryExpr.set(id, vName ? `(180:${vName})` : `(180:${fmtNum(ax, 6)})`);
      } else if (x === 0 && y > 0) {
        let vName = findVarWithVal(y, ['h', 'c', 'b']);
        if (!vName) {
          for (const cand of usedPosYNames) {
            if (!declMap.has(cand)) { vName = addDecl(cand, y); break; }
          }
        }
        primaryExpr.set(id, vName ? `(90:${vName})` : `(90:${fmtNum(y, 6)})`);
      } else if (x === 0 && y < 0) {
        const ay = Math.abs(y);
        const vName = findVarWithVal(ay, ['h', 'R', 'r']);
        primaryExpr.set(id, vName ? `(-90:${vName})` : `(0,${fmtNum(y, 6)})`);
      } else if (!skewAssigned && shapes.some((s) => s.kind === 'solid') && x !== 0 && y !== 0) {
        // First off-axis 3D base vertex -> dx, dy (matches Sample 2 of tikz-domiinhmath.md!)
        const dxVar = addDecl('dx', x);
        const dyVar = addDecl('dy', y);
        if (dxVar && dyVar) {
          skewAssigned = true;
          primaryExpr.set(id, `({${dxVar}},{${dyVar}})`);
        } else {
          primaryExpr.set(id, `(${fmtNum(x, 6)},${fmtNum(y, 6)})`);
        }
      } else {
        primaryExpr.set(id, `(${fmtNum(x, 6)},${fmtNum(y, 6)})`);
      }
    }
    for (const id of nonSymbolicDerivedOrder) {
      const p = tikzCoords.get(id);
      if (!p) continue;
      primaryExpr.set(id, `(${fmtNum(p.x, 8)},${fmtNum(p.y, 8)})`);
    }

    // Build symbolic TikZ expression for each derived point
    const T = (id) => idInfo.get(id).tid;
    const isOriginCoord = (id) => {
      const c = tikzCoords.get(id);
      return c && Math.abs(c.x) < 1e-6 && Math.abs(c.y) < 1e-6;
    };

    function buildSymbolicExpr(id) {
      const d = target.points[id].def;
      switch (d.t) {
        case 'mid':
          return `($(${T(d.a)})!0.5!(${T(d.b)})$)`;
        case 'foot':
          return `($(${T(d.a)})!(${T(d.p)})!(${T(d.b)})$)`;
        case 'on': {
          let k = d.k != null ? d.k : 0.5;
          if (d.seg) k = Math.max(0, Math.min(1, k));
          return `($(${T(d.a)})!${snapCleanFraction(k)}!(${T(d.b)})$)`;
        }
        case 'sum': {
          if (isOriginCoord(d.c)) {
            return `($(${T(d.a)})+(${T(d.b)})$)`;
          }
          return `($(${T(d.a)})+(${T(d.b)})-(${T(d.c)})$)`;
        }
        case 'rot': {
          const rawDeg = isInputMathYUp ? (d.ang || 0) : -(d.ang || 0);
          const deg = snapCleanDeg(rawDeg);
          const k = d.k != null ? d.k : 1;
          const cCoord = tikzCoords.get(d.c);
          const pCoord = tikzCoords.get(d.p);
          const targetCoord = tikzCoords.get(id);
          if (cCoord && pCoord && targetCoord) {
            const rad = deg * Math.PI / 180;
            const dx = pCoord.x - cCoord.x, dy = pCoord.y - cCoord.y;
            const calcX = cCoord.x + (dx * Math.cos(rad) - dy * Math.sin(rad)) * k;
            const calcY = cCoord.y + (dx * Math.sin(rad) + dy * Math.cos(rad)) * k;
            if (Math.hypot(calcX - targetCoord.x, calcY - targetCoord.y) >= 1e-4) {
              return `(${fmtNum(targetCoord.x, 6)},${fmtNum(targetCoord.y, 6)})`;
            }
          }
          if (Math.abs(k - 1) < 1e-5 && (deg === 180 || deg === -180)) {
            return `($(${T(d.c)})!-1!(${T(d.p)})$)`;
          }
          return `($(${T(d.c)})!${fmtNum(k, 6)}!${deg}:(${T(d.p)})$)`;
        }
        case 'vec': {
          const k = d.k != null ? d.k : 1;
          if (!d.perp) {
            if (Math.abs(k - 1) < 1e-4) {
              return isOriginCoord(d.a)
                ? `($(${T(d.o)})+(${T(d.b)})$)`
                : `($(${T(d.o)})+(${T(d.b)})-(${T(d.a)})$)`;
            }
            if (Math.abs(k + 1) < 1e-4) {
              return `($(${T(d.o)})+(${T(d.a)})-(${T(d.b)})$)`;
            }
            const ks = fmtNum(k, 5);
            return `($(${T(d.o)})+${ks}*(${T(d.b)})-${ks}*(${T(d.a)})$)`;
          }
          // Perpendicular vector from o along +90 deg CCW of (a->b) in Math Y-up
          if (d.o === d.a) {
            return `($(${T(d.a)})!${fmtNum(k, 5)}!90:(${T(d.b)})$)`;
          }
          const c = tikzCoords.get(id);
          return `(${fmtNum(c.x, 5)},${fmtNum(c.y, 5)})`;
        }
        case 'inter':
          return `(intersection of ${T(d.l1[0])}--${T(d.l1[1])} and ${T(d.l2[0])}--${T(d.l2[1])})`;
        default: {
          const c = tikzCoords.get(id);
          return `(${fmtNum(c.x, 5)},${fmtNum(c.y, 5)})`;
        }
      }
    }

    // Determine whether curve mode needs `line join=round` (Rule 4.5: ONLY for graphs/curves, NEVER geometry!)
    const hasSmoothCurve = renderShapes.some((s) => s.kind === 'parabola' || s.kind === 'hyperbola' || s.kind === 'spline' || s.kind === 'bezier' || s.kind === 'spiral');

    // ============================================================================
    // Assemble 5-Layer Output (Rule 7) — ZERO blank lines inside tikzpicture!
    // ============================================================================
    const lines = [];
    const headerOpts = [];
    if (hasSmoothCurve) headerOpts.push('line join=round');
    headerOpts.push('every node/.style={font=\\normalsize}');
    if (declVars.length) {
      headerOpts.push(`declare function={${declVars.map((v) => `${v.name}=${v.val};`).join(' ')}}`);
    }
    lines.push(`\\begin{tikzpicture}[${headerOpts.join(', ')}]`);

    // Coordinates (topological order!)
    for (const id of sortedIds) {
      const tid = T(id);
      const expr = resolvedSymbolic.has(id) ? buildSymbolicExpr(id) : primaryExpr.get(id);
      if (expr) {
        lines.push(`\\coordinate (${tid}) at ${expr};`);
      }
    }

    // Track incident rays at each point for optimal label angle placement
    const incidentAngles = new Map();
    const addIncidentEdge = (id1, id2) => {
      const p1 = tikzCoords.get(id1), p2 = tikzCoords.get(id2);
      if (!p1 || !p2) return;
      if (dist2(p1, p2) < 1e-6) return;
      const a12 = Math.atan2(p2.y - p1.y, p2.x - p1.x);
      const a21 = Math.atan2(p1.y - p2.y, p1.x - p2.x);
      if (!incidentAngles.has(id1)) incidentAngles.set(id1, []);
      if (!incidentAngles.has(id2)) incidentAngles.set(id2, []);
      incidentAngles.get(id1).push(a12);
      incidentAngles.get(id2).push(a21);
    };

    // Edge deduplication & grouping for clean output (solid cleanly supersedes any duplicate dashed edge)
    const dashedPlainPaths = []; // plain dashed paths (`dashed, line width=0.4pt`)
    const solidPlainPaths = [];  // plain solid paths (`line width=0.6pt`)
    const drawnDashedEdges = new Map(); // ek -> index in dashedPlainPaths (-1 for polygon cycle)
    const drawnSolidEdges = new Set();
    const edgeKey = (a, b) => (a < b ? `${a}|${b}` : `${b}|${a}`);
    const removeSupersededDashed = (ek) => {
      if (drawnDashedEdges.has(ek)) {
        const idx = drawnDashedEdges.get(ek);
        if (idx >= 0 && idx < dashedPlainPaths.length) dashedPlainPaths[idx] = '';
        drawnDashedEdges.delete(ek);
      }
    };

    function computeShapeLabelAngleDeg(pa, pb, nameAt) {
      let deg;
      if (nameAt && Number.isFinite(Number(nameAt.x)) && Number.isFinite(Number(nameAt.y)) && Math.hypot(Number(nameAt.x), Number(nameAt.y)) > 1e-3) {
        // Canvas Y is down while TikZ Y is up -> negate Y
        deg = Math.atan2(-Number(nameAt.y), Number(nameAt.x)) * 180 / Math.PI;
      } else if (pa && pb) {
        const dx = pb.x - pa.x;
        const dy = pb.y - pa.y;
        const len = Math.hypot(dx, dy);
        if (len < 1e-6) {
          deg = 90;
        } else {
          let nx = -dy / len;
          let ny = dx / len;
          if (!(ny > 0.15 || (Math.abs(ny) <= 0.15 && nx > 0))) {
            nx = -nx;
            ny = -ny;
          }
          deg = Math.atan2(ny, nx) * 180 / Math.PI;
        }
      } else {
        deg = 90;
      }
      deg = ((deg % 360) + 360) % 360;
      return (Math.round(deg / 15) * 15) % 360;
    }

    const layer1Fills = [];
    const layer2Dashed = [];
    const layer3Solid = [];
    const layer4Marks = [];
    const angleMarkCounts = new Map();
    const incMark = (id) => angleMarkCounts.set(id, (angleMarkCounts.get(id) || 0) + 1);

    // Helper for radius expression
    const radiusExprBetween = (id1, id2, shId) => {
      const rv = shId ? revRadiusVar.get(shId) : null;
      if (rv && rv.rName) return rv.rName;
      const p1 = tikzCoords.get(id1), p2 = tikzCoords.get(id2);
      const r = dist2(p1, p2);
      for (const [k, v] of declMap.entries()) {
        if (Math.abs(Number(v) - r) < 1e-5) return k;
      }
      return fmtNum(r, 5);
    };

    const fillStyleStr = () => o.hatchFills
      ? 'pattern={Lines[angle=45, distance=4pt, line width=0.3pt]}, pattern color=gray!70'
      : 'gray!20';

    for (const sh of renderShapes) {
      const pIds = (sh.pts || []).filter((pid) => tikzCoords.has(pid));
      if (!pIds.length) continue;

      switch (sh.kind) {
        case 'segment': {
          if (pIds.length < 2) break;
          const [a, b] = pIds;
          addIncidentEdge(a, b);
          const ek = edgeKey(a, b);
          if (sh.arrow) {
            const style = sh.dashed ? 'dashed, -Stealth, line width=0.4pt' : '-Stealth, line width=0.6pt';
            (sh.dashed ? layer2Dashed : layer3Solid).push(`\\draw[${style}] (${T(a)}) -- (${T(b)});`);
          } else if (sh.dashed) {
            if (!drawnDashedEdges.has(ek) && !drawnSolidEdges.has(ek)) {
              drawnDashedEdges.set(ek, dashedPlainPaths.length);
              dashedPlainPaths.push(`(${T(a)})--(${T(b)})`);
            }
          } else {
            if (!drawnSolidEdges.has(ek)) {
              removeSupersededDashed(ek);
              drawnSolidEdges.add(ek);
              solidPlainPaths.push(`(${T(a)})--(${T(b)})`);
            }
          }
          const segLbl = sh.name ? formatShapeLabelTex(sh.name) : '';
          if (segLbl) {
            const pa = tikzCoords.get(a), pb = tikzCoords.get(b);
            const deg = computeShapeLabelAngleDeg(pa, pb, sh.nameAt);
            layer4Marks.push(`\\path ($(${T(a)})!0.5!(${T(b)})$) node[shift={(${deg}:9pt)}]{$${segLbl}$};`);
          }
          break;
        }

        case 'line':
        case 'ray': {
          if (pIds.length < 2) break;
          const [a, b] = pIds;
          addIncidentEdge(a, b);
          const startExpr = sh.kind === 'line' ? `($(${T(a)})!-0.25!(${T(b)})$)` : `(${T(a)})`;
          const endExpr = `($(${T(a)})!1.25!(${T(b)})$)`;
          if (sh.dashed) {
            dashedPlainPaths.push(`${startExpr}--${endExpr}`);
          } else {
            solidPlainPaths.push(`${startExpr}--${endExpr}`);
          }
          const lineLbl = sh.name ? formatShapeLabelTex(sh.name) : '';
          if (lineLbl) {
            const pa = tikzCoords.get(a), pb = tikzCoords.get(b);
            const deg = computeShapeLabelAngleDeg(pa, pb, sh.nameAt);
            const anchorExpr = sh.kind === 'line'
              ? ((pa && pb && (pa.x > pb.x + 1e-4 || (Math.abs(pa.x - pb.x) <= 1e-4 && pa.y > pb.y))) ? startExpr : endExpr)
              : endExpr;
            layer4Marks.push(`\\path ${anchorExpr} node[shift={(${deg}:8pt)}]{$${lineLbl}$};`);
          }
          break;
        }

        case 'extend': {
          if (pIds.length < 3) break;
          const [extPt, c1, c2] = pIds;
          const pe = tikzCoords.get(extPt), p1 = tikzCoords.get(c1), p2 = tikzCoords.get(c2);
          const dx = p2.x - p1.x, dy = p2.y - p1.y, d2 = dx * dx + dy * dy;
          const t = d2 ? ((pe.x - p1.x) * dx + (pe.y - p1.y) * dy) / d2 : 0;
          const anchor = t < 0 ? c1 : c2;
          addIncidentEdge(anchor, extPt);
          const ek = edgeKey(anchor, extPt);
          if (sh.dashed) {
            if (!drawnDashedEdges.has(ek) && !drawnSolidEdges.has(ek)) {
              drawnDashedEdges.set(ek, dashedPlainPaths.length);
              dashedPlainPaths.push(`(${T(anchor)})--(${T(extPt)})`);
            }
          } else {
            if (!drawnSolidEdges.has(ek)) {
              removeSupersededDashed(ek);
              drawnSolidEdges.add(ek);
              solidPlainPaths.push(`(${T(anchor)})--(${T(extPt)})`);
            }
          }
          break;
        }

        case 'polygon': {
          if (pIds.length < 3) break;
          const polyFillPath = pIds.map((id) => `(${T(id)})`).join(' -- ') + ' -- cycle';
          const polyCompactPath = pIds.map((id) => `(${T(id)})`).join('--') + '--cycle';
          if (sh.fill) {
            layer1Fills.push(`\\fill[${fillStyleStr()}] ${polyFillPath};`);
          }
          const hiddenSet = new Set([...(sh.gaps || []), ...(sh.hiddenSides || [])]);
          for (let i = 0; i < pIds.length; i++) {
            const u = pIds[i], v = pIds[(i + 1) % pIds.length];
            addIncidentEdge(u, v);
          }
          if (sh.width === 0) break;
          if (hiddenSet.size === 0) {
            if (sh.dashed) {
              dashedPlainPaths.push(polyCompactPath);
              for (let i = 0; i < pIds.length; i++) {
                const ek = edgeKey(pIds[i], pIds[(i + 1) % pIds.length]);
                if (!drawnDashedEdges.has(ek)) drawnDashedEdges.set(ek, -1);
              }
            } else {
              for (let i = 0; i < pIds.length; i++) {
                const ek = edgeKey(pIds[i], pIds[(i + 1) % pIds.length]);
                removeSupersededDashed(ek);
                drawnSolidEdges.add(ek);
              }
              solidPlainPaths.push(polyCompactPath);
            }
          } else {
            for (let i = 0; i < pIds.length; i++) {
              const u = pIds[i], v = pIds[(i + 1) % pIds.length];
              const ek = edgeKey(u, v);
              if ((sh.gaps || []).includes(i)) continue;
              const isHid = sh.dashed || (sh.hiddenSides || []).includes(i);
              if (isHid) {
                if (!drawnDashedEdges.has(ek) && !drawnSolidEdges.has(ek)) {
                  drawnDashedEdges.set(ek, dashedPlainPaths.length);
                  dashedPlainPaths.push(`(${T(u)})--(${T(v)})`);
                }
              } else if (!drawnSolidEdges.has(ek)) {
                removeSupersededDashed(ek);
                drawnSolidEdges.add(ek);
                solidPlainPaths.push(`(${T(u)})--(${T(v)})`);
              }
            }
          }
          break;
        }

        case 'plane': {
          if (pIds.length < 3) break;
          const polyPath = pIds.map((id) => `(${T(id)})`).join(' -- ') + ' -- cycle';
          layer1Fills.push(`\\fill[gray!12] ${polyPath};`);
          if (sh.dashed) {
            layer2Dashed.push(`\\draw[dashed, line width=0.4pt] ${polyPath};`);
          } else {
            layer3Solid.push(`\\draw[line width=0.5pt] ${polyPath};`);
          }
          const pname = formatShapeLabelTex(sh.name || 'P') || 'P';
          const anchor = pIds[0];
          layer4Marks.push(`\\path (${T(anchor)}) node[shift={(45:14pt)}]{$(${pname})$};`);
          break;
        }

        case 'circle': {
          if (pIds.length < 2) break;
          const rExpr = radiusExprBetween(pIds[0], pIds[1]);
          if (sh.fill) {
            layer1Fills.push(`\\fill[${fillStyleStr()}] (${T(pIds[0])}) circle[radius=${rExpr}];`);
          }
          const cmd = sh.dashed
            ? `\\draw[dashed, line width=0.4pt] (${T(pIds[0])}) circle[radius=${rExpr}];`
            : `\\draw[line width=0.6pt] (${T(pIds[0])}) circle[radius=${rExpr}];`;
          (sh.dashed ? layer2Dashed : layer3Solid).push(cmd);
          break;
        }

        case 'annulus': {
          if (pIds.length < 3) break;
          const rOut = radiusExprBetween(pIds[0], pIds[1]);
          const rIn = radiusExprBetween(pIds[0], pIds[2]);
          layer1Fills.push(`\\fill[${fillStyleStr()}, even odd rule] (${T(pIds[0])}) circle[radius=${rOut}] (${T(pIds[0])}) circle[radius=${rIn}];`);
          layer3Solid.push(`\\draw[line width=0.6pt] (${T(pIds[0])}) circle[radius=${rOut}];`);
          layer3Solid.push(`\\draw[line width=0.6pt] (${T(pIds[0])}) circle[radius=${rIn}];`);
          break;
        }

        case 'arc':
        case 'sector': {
          if (pIds.length < 3) break;
          const oPt = tikzCoords.get(pIds[0]), p1 = tikzCoords.get(pIds[1]), p2 = tikzCoords.get(pIds[2]);
          const r = dist2(oPt, p1);
          const a1 = Math.atan2(p1.y - oPt.y, p1.x - oPt.x) * 180 / Math.PI;
          let a2 = Math.atan2(p2.y - oPt.y, p2.x - oPt.x) * 180 / Math.PI;
          let diff = sh.cw
            ? (((a1 - a2) % 360 + 360) % 360)
            : (((a2 - a1) % 360 + 360) % 360);
          if (diff < 1e-3) diff = 360;
          const endDeg = sh.cw ? (a1 - diff) : (a1 + diff);
          const rExpr = radiusExprBetween(pIds[0], pIds[1]);
          if (sh.kind === 'sector') {
            layer1Fills.push(`\\fill[${fillStyleStr()}] (${T(pIds[0])}) -- (${T(pIds[1])}) arc[start angle=${fmtNum(a1, 1)}, end angle=${fmtNum(endDeg, 1)}, radius=${rExpr}] -- cycle;`);
            const sStyle = sh.dashed ? 'dashed, line width=0.4pt' : 'line width=0.6pt';
            (sh.dashed ? layer2Dashed : layer3Solid).push(`\\draw[${sStyle}] (${T(pIds[0])}) -- (${T(pIds[1])}) arc[start angle=${fmtNum(a1, 1)}, end angle=${fmtNum(endDeg, 1)}, radius=${rExpr}] -- cycle;`);
          } else {
            const style = sh.dashed ? 'dashed, line width=0.4pt' : 'line width=0.6pt';
            (sh.dashed ? layer2Dashed : layer3Solid).push(
              `\\draw[${style}] (${T(pIds[0])}) ++(${fmtNum(a1, 1)}:${rExpr}) arc[start angle=${fmtNum(a1, 1)}, end angle=${fmtNum(endDeg, 1)}, radius=${rExpr}];`
            );
          }
          break;
        }

        case 'arc3': {
          if (pIds.length < 3) break;
          const [p1, p2, p3] = pIds.map((id) => tikzCoords.get(id));
          const d = 2 * (p1.x * (p2.y - p3.y) + p2.x * (p3.y - p1.y) + p3.x * (p1.y - p2.y));
          if (Math.abs(d) > 1e-5) {
            const s1 = p1.x * p1.x + p1.y * p1.y;
            const s2 = p2.x * p2.x + p2.y * p2.y;
            const s3 = p3.x * p3.x + p3.y * p3.y;
            const cx = (s1 * (p2.y - p3.y) + s2 * (p3.y - p1.y) + s3 * (p1.y - p2.y)) / d;
            const cy = (s1 * (p3.x - p2.x) + s2 * (p1.x - p3.x) + s3 * (p2.x - p1.x)) / d;
            const r = Math.hypot(p1.x - cx, p1.y - cy);
            const a1 = Math.atan2(p1.y - cy, p1.x - cx) * 180 / Math.PI;
            const norm = (a) => ((a - a1) % 360 + 360) % 360;
            const a2n = norm(Math.atan2(p2.y - cy, p2.x - cx) * 180 / Math.PI);
            const a3n = norm(Math.atan2(p3.y - cy, p3.x - cx) * 180 / Math.PI);
            const span = a2n <= a3n ? a3n : (a3n - 360);
            const aStyle = sh.dashed ? 'dashed, line width=0.4pt' : 'line width=0.6pt';
            (sh.dashed ? layer2Dashed : layer3Solid).push(`\\draw[${aStyle}] (${fmtNum(cx, 2)},${fmtNum(cy, 2)}) ++(${fmtNum(a1, 1)}:${fmtNum(r, 2)}) arc[start angle=${fmtNum(a1, 1)}, end angle=${fmtNum(a1 + span, 1)}, radius=${fmtNum(r, 2)}];`);
          }
          break;
        }

        case 'ellipse': {
          if (pIds.length < 3) break;
          const oPt = tikzCoords.get(pIds[0]), aPt = tikzCoords.get(pIds[1]), bPt = tikzCoords.get(pIds[2]);
          const rx = fmtNum(dist2(oPt, aPt), 2);
          const ry = fmtNum(dist2(oPt, bPt), 2);
          const rotDeg = Math.round(Math.atan2(aPt.y - oPt.y, aPt.x - oPt.x) * 180 / Math.PI);
          const rotOpt = Math.abs(rotDeg) > 1 ? `, rotate around={${rotDeg}:(${T(pIds[0])})}` : '';
          const style = sh.dashed ? `dashed, line width=0.4pt${rotOpt}` : `line width=0.6pt${rotOpt}`;
          (sh.dashed ? layer2Dashed : layer3Solid).push(`\\draw[${style}] (${T(pIds[0])}) ellipse (${rx} and ${ry});`);
          break;
        }

        case 'parabola': {
          if (pIds.length < 3) break;
          // Exact single cubic Bezier for quadratic parabola P(t) = N + (O-N)t^2 + (S-O)t on [-1, 1] (Rule 5.5!)
          const [n, oPt, s] = pIds.map((id) => tikzCoords.get(id));
          const pStart = { x: 2 * oPt.x - s.x, y: 2 * oPt.y - s.y };
          const pEnd = { x: s.x, y: s.y };
          const qCtrl = { x: 2 * n.x - oPt.x, y: 2 * n.y - oPt.y };
          // Degree elevate quadratic (pStart, qCtrl, pEnd) to cubic Bezier
          const c1 = { x: pStart.x + (2 / 3) * (qCtrl.x - pStart.x), y: pStart.y + (2 / 3) * (qCtrl.y - pStart.y) };
          const c2 = { x: pEnd.x + (2 / 3) * (qCtrl.x - pEnd.x), y: pEnd.y + (2 / 3) * (qCtrl.y - pEnd.y) };
          const pStyle = sh.dashed ? 'dashed, line width=0.4pt' : 'line width=0.6pt';
          (sh.dashed ? layer2Dashed : layer3Solid).push(
            `\\draw[${pStyle}] (${fmtNum(pStart.x, 2)},${fmtNum(pStart.y, 2)}) .. controls (${fmtNum(c1.x, 2)},${fmtNum(c1.y, 2)}) and (${fmtNum(c2.x, 2)},${fmtNum(c2.y, 2)}) .. (${fmtNum(pEnd.x, 2)},${fmtNum(pEnd.y, 2)});`
          );
          break;
        }

        case 'hyperbola': {
          if (pIds.length < 3) break;
          const oPt = tikzCoords.get(pIds[0]), aPt = tikzCoords.get(pIds[1]), bPt = tikzCoords.get(pIds[2]);
          const a = fmtNum(Math.max(0.2, dist2(oPt, aPt)), 2);
          const b = fmtNum(Math.max(0.2, dist2(oPt, bPt)), 2);
          const cx = fmtNum(oPt.x, 2), cy = fmtNum(oPt.y, 2);
          layer2Dashed.push(`\\draw[dashed, line width=0.4pt] (${fmtNum(oPt.x - 2.2 * Number(a), 2)},${fmtNum(oPt.y - 2.2 * Number(b), 2)}) -- (${fmtNum(oPt.x + 2.2 * Number(a), 2)},${fmtNum(oPt.y + 2.2 * Number(b), 2)});`);
          layer2Dashed.push(`\\draw[dashed, line width=0.4pt] (${fmtNum(oPt.x - 2.2 * Number(a), 2)},${fmtNum(oPt.y + 2.2 * Number(b), 2)}) -- (${fmtNum(oPt.x + 2.2 * Number(a), 2)},${fmtNum(oPt.y - 2.2 * Number(b), 2)});`);
          layer3Solid.push(`\\draw[line width=0.6pt, smooth, samples=80, domain=-1.4:1.4] plot ({${cx}+${a}*cosh(\\x)},{${cy}+${b}*sinh(\\x)});`);
          layer3Solid.push(`\\draw[line width=0.6pt, smooth, samples=80, domain=-1.4:1.4] plot ({${cx}-${a}*cosh(\\x)},{${cy}+${b}*sinh(\\x)});`);
          break;
        }

        case 'spline': {
          if (pIds.length < 2) break;
          const cPts = pIds.map((id) => tikzCoords.get(id)).filter(Boolean);
          if (cPts.length < 2) break;
          const coordStr = cPts.map((p) => `(${fmtNum(p.x, 3)},${fmtNum(p.y, 3)})`).join(' ');
          const plotOpt = sh.closed ? 'smooth cycle' : 'smooth';
          if (sh.closed && sh.fill) {
            layer1Fills.push(`\\fill[${fillStyleStr()}] plot[${plotOpt}] coordinates {${coordStr}};`);
          }
          const sStyle = sh.dashed ? 'dashed, line width=0.4pt' : 'line width=0.6pt';
          (sh.dashed ? layer2Dashed : layer3Solid).push(
            `\\draw[${sStyle}] plot[${plotOpt}] coordinates {${coordStr}};`
          );
          break;
        }

        case 'bezier': {
          if (pIds.length < 3) break;
          const bPts = pIds.map((id) => tikzCoords.get(id)).filter(Boolean);
          if (bPts.length < 3) break;
          const bStyle = sh.dashed ? 'dashed, line width=0.4pt' : 'line width=0.6pt';
          if (bPts.length === 3) {
            const [p0, q, p2] = bPts;
            const c1 = { x: p0.x + (2 / 3) * (q.x - p0.x), y: p0.y + (2 / 3) * (q.y - p0.y) };
            const c2 = { x: p2.x + (2 / 3) * (q.x - p2.x), y: p2.y + (2 / 3) * (q.y - p2.y) };
            (sh.dashed ? layer2Dashed : layer3Solid).push(
              `\\draw[${bStyle}] (${T(pIds[0])}) .. controls (${fmtNum(c1.x, 3)},${fmtNum(c1.y, 3)}) and (${fmtNum(c2.x, 3)},${fmtNum(c2.y, 3)}) .. (${T(pIds[2])});`
            );
          } else {
            const segs = [];
            for (let bi = 0; bi + 3 < pIds.length; bi += 3) {
              segs.push(`${bi === 0 ? `(${T(pIds[bi])})` : ''} .. controls (${T(pIds[bi + 1])}) and (${T(pIds[bi + 2])}) .. (${T(pIds[bi + 3])})`);
            }
            if (segs.length) {
              (sh.dashed ? layer2Dashed : layer3Solid).push(`\\draw[${bStyle}] ${segs.join(' ')};`);
            }
          }
          break;
        }

        case 'spiral': {
          if (pIds.length < 2) break;
          const oPt = tikzCoords.get(pIds[0]), aPt = tikzCoords.get(pIds[1]);
          if (!oPt || !aPt) break;
          const R = dist2(oPt, aPt);
          if (R < 1e-4) break;
          const sk = sh.spiralKind || 'golden';
          const turns = Math.max(0.25, Math.min(10, Number(sh.turns) || (sk === 'archimedean' ? 3 : 2.5)));
          const thMax = 2 * Math.PI * turns;
          const base = Math.atan2(aPt.y - oPt.y, aPt.x - oPt.x);
          const bG = (2 * Math.log((1 + Math.sqrt(5)) / 2)) / Math.PI;
          const nSamp = Math.max(48, Math.min(200, Math.round(turns * 40)));
          const coordsArr = [];
          for (let k = 0; k <= nSamp; k++) {
            const u = k / nSamp;
            const th = u * thMax;
            const r = sk === 'archimedean' ? R * u : R * Math.exp(bG * (th - thMax));
            const ang = sh.cw ? (base + (thMax - th)) : (base - (thMax - th));
            coordsArr.push(`(${fmtNum(oPt.x + r * Math.cos(ang), 3)},${fmtNum(oPt.y + r * Math.sin(ang), 3)})`);
          }
          const spStyle = sh.dashed ? 'dashed, line width=0.4pt' : 'line width=0.6pt';
          (sh.dashed ? layer2Dashed : layer3Solid).push(
            `\\draw[${spStyle}] plot[smooth] coordinates {${coordsArr.join(' ')}};`
          );
          break;
        }

        case 'cone': {
          if (pIds.length < 3) break;
          const [oId, rId, sId] = pIds;
          const rv = revRadiusVar.get(sh.id) || {};
          const r = rv.rName || radiusExprBetween(oId, rId);
          const b = rv.bName || fmtNum(dist2(tikzCoords.get(oId), tikzCoords.get(rId)) * 0.32, 2);
          const leftPt = isOriginCoord(oId) ? `(180:${r})` : `($(${T(oId)})+(180:${r})$)`;
          const rightPt = isOriginCoord(oId) ? `(0:${r})` : `($(${T(oId)})+(0:${r})$)`;
          // Rule 4.10 & 4.11: Back half-ellipse dashed 0.5pt, front half-ellipse solid 0.6pt, generatrices solid 0.6pt
          layer2Dashed.push(`\\draw[dashed, line width=0.5pt] ${leftPt} arc (180:0:${r} and ${b});`);
          layer3Solid.push(`\\draw[line width=0.6pt] ${leftPt} arc (180:360:${r} and ${b});`);
          layer3Solid.push(`\\draw[line width=0.6pt] ${leftPt} -- (${T(sId)}) -- ${rightPt};`);
          addIncidentEdge(oId, sId);
          addIncidentEdge(oId, rId);
          break;
        }

        case 'cylinder': {
          if (pIds.length < 3) break;
          const [oId, rId, topId] = pIds;
          const rv = revRadiusVar.get(sh.id) || {};
          const r = rv.rName || radiusExprBetween(oId, rId);
          const b = rv.bName || fmtNum(dist2(tikzCoords.get(oId), tikzCoords.get(rId)) * 0.32, 2);
          const botL = isOriginCoord(oId) ? `(180:${r})` : `($(${T(oId)})+(180:${r})$)`;
          const botR = isOriginCoord(oId) ? `(0:${r})` : `($(${T(oId)})+(0:${r})$)`;
          const topL = `($(${T(topId)})+(180:${r})$)`;
          const topR = `($(${T(topId)})+(0:${r})$)`;
          layer2Dashed.push(`\\draw[dashed, line width=0.5pt] ${botL} arc (180:0:${r} and ${b});`);
          layer3Solid.push(`\\draw[line width=0.6pt] ${botL} arc (180:360:${r} and ${b});`);
          layer3Solid.push(`\\draw[line width=0.6pt] (${T(topId)}) ellipse (${r} and ${b});`);
          layer3Solid.push(`\\draw[line width=0.6pt] ${botL} -- ${topL} ${botR} -- ${topR};`);
          addIncidentEdge(oId, topId);
          addIncidentEdge(oId, rId);
          break;
        }

        case 'sphere': {
          if (pIds.length < 2) break;
          const [oId, rId] = pIds;
          const rv = revRadiusVar.get(sh.id) || {};
          const R = rv.rName || radiusExprBetween(oId, rId);
          const b = rv.bName || fmtNum(dist2(tikzCoords.get(oId), tikzCoords.get(rId)) * 0.32, 2);
          const leftPt = isOriginCoord(oId) ? `(180:${R})` : `($(${T(oId)})+(180:${R})$)`;
          layer1Fills.push(`\\shade[ball color=cyan!15, opacity=0.3] (${T(oId)}) circle[radius=${R}];`);
          layer2Dashed.push(`\\draw[dashed, line width=0.5pt] ${leftPt} arc (180:0:${R} and ${b});`);
          layer3Solid.push(`\\draw[line width=0.7pt] (${T(oId)}) circle[radius=${R}];`);
          layer3Solid.push(`\\draw[line width=0.6pt] ${leftPt} arc (180:360:${R} and ${b});`);
          addIncidentEdge(oId, rId);
          break;
        }

        case 'frustumCone': {
          if (pIds.length < 4) break;
          const [o1, r1, o2, r2] = pIds;
          const rv = revRadiusVar.get(sh.id) || {};
          const R = rv.rName || radiusExprBetween(o1, r1);
          const b1 = rv.bName || fmtNum(dist2(tikzCoords.get(o1), tikzCoords.get(r1)) * 0.32, 2);
          const r = rv.r2Name || radiusExprBetween(o2, r2);
          const b2 = rv.b2Name || fmtNum(dist2(tikzCoords.get(o2), tikzCoords.get(r2)) * 0.32, 2);
          const botL = isOriginCoord(o1) ? `(180:${R})` : `($(${T(o1)})+(180:${R})$)`;
          const botR = isOriginCoord(o1) ? `(0:${R})` : `($(${T(o1)})+(0:${R})$)`;
          const topL = `($(${T(o2)})+(180:${r})$)`;
          const topR = `($(${T(o2)})+(0:${r})$)`;
          layer2Dashed.push(`\\draw[dashed, line width=0.5pt] ${botL} arc (180:0:${R} and ${b1});`);
          layer3Solid.push(`\\draw[line width=0.6pt] ${botL} arc (180:360:${R} and ${b1});`);
          layer3Solid.push(`\\draw[line width=0.6pt] (${T(o2)}) ellipse (${r} and ${b2});`);
          layer3Solid.push(`\\draw[line width=0.6pt] ${botL} -- ${topL} ${botR} -- ${topR};`);
          break;
        }

        case 'truncCylinder': {
          if (pIds.length < 3) break;
          const [oId, rId, topId] = pIds;
          const rv = revRadiusVar.get(sh.id) || {};
          const r = rv.rName || radiusExprBetween(oId, rId);
          const b = rv.bName || fmtNum(dist2(tikzCoords.get(oId), tikzCoords.get(rId)) * 0.32, 2);
          const botL = isOriginCoord(oId) ? `(180:${r})` : `($(${T(oId)})+(180:${r})$)`;
          const botR = isOriginCoord(oId) ? `(0:${r})` : `($(${T(oId)})+(0:${r})$)`;
          const topL = `($(${T(topId)})+(180:${r})$)`;
          const topR = `($(${T(topId)})+(0:${r})$)`;
          layer2Dashed.push(`\\draw[dashed, line width=0.5pt] ${botL} arc (180:0:${r} and ${b});`);
          layer3Solid.push(`\\draw[line width=0.6pt] ${botL} arc (180:360:${r} and ${b});`);
          layer3Solid.push(`\\draw[line width=0.6pt] (${T(topId)}) ellipse (${r} and ${b});`);
          layer3Solid.push(`\\draw[line width=0.6pt] ${botL} -- ${topL} ${botR} -- ${topR};`);
          addIncidentEdge(oId, topId);
          addIncidentEdge(oId, rId);
          break;
        }

        case 'cap': {
          if (pIds.length < 3) break;
          const [oId, rId, tId] = pIds;
          const rv = revRadiusVar.get(sh.id) || {};
          const r = rv.rName || radiusExprBetween(oId, rId);
          const b = rv.bName || fmtNum(dist2(tikzCoords.get(oId), tikzCoords.get(rId)) * 0.32, 2);
          const h = fmtNum(dist2(tikzCoords.get(oId), tikzCoords.get(tId)), 2);
          const leftPt = isOriginCoord(oId) ? `(180:${r})` : `($(${T(oId)})+(180:${r})$)`;
          layer2Dashed.push(`\\draw[dashed, line width=0.5pt] ${leftPt} arc (180:0:${r} and ${b});`);
          layer3Solid.push(`\\draw[line width=0.6pt] ${leftPt} arc (180:360:${r} and ${b});`);
          layer3Solid.push(`\\draw[line width=0.6pt] ${leftPt} arc (180:0:${r} and ${h});`);
          break;
        }

        case 'right': {
          if (pIds.length < 3) break;
          const [a, v, b] = pIds;
          incMark(v);
          layer4Marks.push(`\\path pic[draw, line width=0.6pt, angle radius=6pt]{right angle=${T(a)}--${T(v)}--${T(b)}};`);
          break;
        }

        case 'angle': {
          if (pIds.length < 3) break;
          const [a, v, b] = pIds;
          const pa = tikzCoords.get(a), pv = tikzCoords.get(v), pb = tikzCoords.get(b);
          const cross = (pa.x - pv.x) * (pb.y - pv.y) - (pa.y - pv.y) * (pb.x - pv.x);
          // TikZ angle pic sweeps CCW from first leg to second leg -> order so interior angle <= 180°
          const leg1 = cross >= 0 ? T(a) : T(b);
          const leg2 = cross >= 0 ? T(b) : T(a);
          incMark(v);
          const lblPart = sh.plain ? '' : `, "${sh.label ? `$${sh.label}$` : '$\\alpha$'}", angle eccentricity=1.6`;
          layer4Marks.push(`\\path pic[draw, line width=0.6pt, angle radius=8pt${lblPart}]{angle=${leg1}--${T(v)}--${leg2}};`);
          break;
        }

        case 'tick': {
          if (pIds.length < 2) break;
          const [a, b] = pIds;
          const n = Math.max(1, Math.min(3, sh.n || 1));
          for (let k = 0; k < n; k++) {
            const shiftFrac = 0.5 + (k - (n - 1) / 2) * 0.04;
            const sf = fmtNum(shiftFrac, 2);
            layer4Marks.push(`\\draw[line width=0.6pt] ($(${T(a)})!${sf}!(${T(b)})!3pt!90:(${T(b)})$) -- ($(${T(a)})!${sf}!(${T(b)})!3pt!-90:(${T(b)})$);`);
          }
          break;
        }

        default:
          break;
      }
    }

    const validDashed = dashedPlainPaths.filter(Boolean);
    const validSolid = solidPlainPaths.filter(Boolean);
    const emittedLayer2 = [];
    if (validDashed.length) {
      if (o.useForeach) {
        emittedLayer2.push(`\\draw[dashed, line width=0.4pt] ${validDashed.join(' ')};`);
      } else {
        for (const p of validDashed) {
          emittedLayer2.push(`\\draw[dashed, line width=0.4pt] ${p};`);
        }
      }
    }
    emittedLayer2.push(...layer2Dashed.filter(Boolean));

    const emittedLayer3 = [];
    if (validSolid.length) {
      if (o.useForeach) {
        emittedLayer3.push(`\\draw[line width=0.6pt] ${validSolid.join(' ')};`);
      } else {
        for (const p of validSolid) {
          emittedLayer3.push(`\\draw[line width=0.6pt] ${p};`);
        }
      }
    }
    emittedLayer3.push(...layer3Solid.filter(Boolean));

    lines.push(...layer1Fills);
    lines.push(...emittedLayer2);
    lines.push(...emittedLayer3);
    lines.push(...layer4Marks);

    // Layer 5 — Points & Smart Non-Overlapping Labels (Rule 4.6)
    function computeBestLabelAngleDeg(ptId) {
      const rays = (incidentAngles.get(ptId) || []).slice().sort((a, b) => a - b);
      if (!rays.length) return 90;
      let bestGap = -1;
      let bestMid = Math.PI / 4;
      for (let i = 0; i < rays.length; i++) {
        const cur = rays[i];
        const next = i + 1 < rays.length ? rays[i + 1] : rays[0] + Math.PI * 2;
        const gap = next - cur;
        if (gap > bestGap) {
          bestGap = gap;
          bestMid = (cur + next) * 0.5;
        }
      }
      let deg = ((bestMid * 180 / Math.PI) % 360 + 360) % 360;
      // Snap to clean 45° cardinal/diagonal if within 12°, else nearest 15°
      const near45 = Math.round(deg / 45) * 45;
      if (Math.abs(deg - near45) <= 12) {
        deg = near45 % 360;
      } else {
        deg = (Math.round(deg / 15) * 15) % 360;
      }
      return deg;
    }

    const simpleEntries = [];
    const customEntries = [];
    for (const id of sortedIds) {
      const pt = target.points[id];
      if (!pt || !pt.show || pt.hidden) continue;
      const info = idInfo.get(id);
      if (!info || !info.texLabel) continue;
      const deg = computeBestLabelAngleDeg(id);
      const radiusPt = (angleMarkCounts.get(id) || 0) >= 2 ? 14 : 9;
      if (info.simpleForEach && radiusPt === 9 && o.useForeach) {
        simpleEntries.push(`${info.tid}/${deg}`);
      } else {
        customEntries.push({ tid: info.tid, texLabel: info.texLabel, deg, radiusPt });
      }
    }

    const dotCmd = o.showDots ? '\\draw[line width=0.6pt] (\\p) circle (0.4pt);' : '';
    if (simpleEntries.length) {
      lines.push(`\\foreach \\p/\\g in {${simpleEntries.join(', ')}}{`);
      if (dotCmd) lines.push(dotCmd);
      lines.push('\\path (\\p) node[shift={(\\g:9pt)}]{$\\p$};}');
    }
    for (const ce of customEntries) {
      if (o.showDots) lines.push(`\\draw[line width=0.6pt] (${ce.tid}) circle (0.4pt);`);
      lines.push(`\\path (${ce.tid}) node[shift={(${ce.deg}:${ce.radiusPt}pt)}]{$${ce.texLabel}$};`);
    }

    lines.push('\\end{tikzpicture}');

    // Ensure zero empty lines inside tikzpicture (Rule T08)
    const code = lines.filter((l) => l.trim().length > 0).join('\n');
    const validation = validateTikz(code);

    return {
      code,
      stats: {
        points: sortedIds.length,
        primaryPoints: primaryOrder.length,
        symbolicPoints: resolvedSymbolic.size,
        shapes: renderShapes.length,
        gridStep: grid.gridStep,
        rmsError: Number((grid.error || 0).toFixed(4)),
        aspectError: Number((grid.aspectErr || 0).toFixed(4))
      },
      validation
    };
  }

  // ============================================================================
  // 6. 12-RULE PREFLIGHT VALIDATOR (DoMinhMath / MEA v5 Invariants)
  // ============================================================================
  function validateTikz(code) {
    const src = String(code || '').trim();
    const errors = [];
    const warnings = [];
    const checks = [];

    const record = (id, label, passed, severity, detail) => {
      checks.push({ id, label, passed, severity, detail });
      if (!passed) {
        if (severity === 'warn') warnings.push(`[${id}] ${detail}`);
        else errors.push(`[${id}] ${detail}`);
      }
    };

    if (!src) {
      record('R01', 'Mã TikZ không rỗng', false, 'err', 'Chưa có mã TikZ để kiểm tra.');
      return { ok: false, errors, warnings, checks, passedCount: 0, totalCount: 12 };
    }

    // Rule 1: Pure tikzpicture / circuitikz (NO preamble!)
    const hasPreamble = /\\(documentclass|usepackage|usetikzlibrary|begin\{document\}|end\{document\})/.test(src);
    record('R01', 'Mã thuần không preamble (T01)', !hasPreamble, 'err',
      hasPreamble ? 'Phát hiện \\documentclass / \\usepackage / \\begin{document} — phải chỉ xuất môi trường tikzpicture thuần.' : 'Đạt');

    // Rule 2: Proper begin/end envelope
    const properEnv = /^\\begin\{(tikzpicture|circuitikz)\}[\s\S]*\\end\{\1\}$/.test(src);
    record('R02', 'Mở/đóng đúng môi trường tikzpicture (T06)', properEnv, 'err',
      properEnv ? 'Đạt' : 'Mã phải bắt đầu bằng \\begin{tikzpicture} và kết thúc bằng \\end{tikzpicture}.');

    // Rule 3: Balanced environments
    const envStack = [];
    let envOk = true;
    const envRe = /\\(begin|end)\{([a-zA-Z0-9*]+)\}/g;
    let m;
    while ((m = envRe.exec(src)) !== null) {
      if (m[1] === 'begin') envStack.push(m[2]);
      else {
        const top = envStack.pop();
        if (top !== m[2]) { envOk = false; break; }
      }
    }
    if (envStack.length !== 0) envOk = false;
    record('R03', 'Môi trường \\begin/\\end cân bằng (T06)', envOk, 'err',
      envOk ? 'Đạt' : 'Môi trường lồng nhau mở/đóng không khớp.');

    // Rule 4: Balanced braces {}, brackets [], parens ()
    let b1 = 0, b2 = 0, b3 = 0, balOk = true;
    for (let i = 0; i < src.length; i++) {
      const ch = src[i];
      if (ch === '\\' && i + 1 < src.length) { i++; continue; }
      if (ch === '{') b1++; else if (ch === '}') b1--;
      else if (ch === '[') b2++; else if (ch === ']') b2--;
      else if (ch === '(') b3++; else if (ch === ')') b3--;
      if (b1 < 0 || b2 < 0 || b3 < 0) { balOk = false; break; }
    }
    if (b1 !== 0 || b2 !== 0 || b3 !== 0) balOk = false;
    record('R04', 'Dấu ngoặc {}, [], () cân bằng (T07)', balOk, 'err',
      balOk ? 'Đạt' : `Ngoặc mất cân bằng ({}:${b1}, []:${b2}, ():${b3}).`);

    // Rule 5: No blank lines inside tikzpicture (T08)
    const hasBlankLine = /\n[ \t]*\n/.test(src);
    record('R05', 'Không có dòng trống trong tikzpicture (T08)', !hasBlankLine, 'err',
      hasBlankLine ? 'Có dòng trống bên trong tikzpicture (dễ gây lỗi Paragraph ended).' : 'Đạt');

    // Rule 6: No line cap=round (Rule 4.4)
    const hasLineCapRound = /line\s+cap\s*=\s*round/.test(src);
    record('R06', 'Cấm line cap=round (Quy tắc 4.4)', !hasLineCapRound, 'err',
      hasLineCapRound ? 'Phát hiện line cap=round — bị cấm theo chuẩn DoMinhMath.' : 'Đạt');

    // Rule 7: Font \normalsize & no forbidden size commands (Rule 4.1, T16)
    const hasNormFont = /every\s+node\/\.style\s*=\s*\{[^}]*font\s*=\s*\\normalsize/.test(src);
    const hasBadFont = /\\(Large|LARGE|huge|Huge|large|small|tiny|footnotesize|scriptsize|bf\b|textbf)/.test(src);
    record('R07', 'Font chuẩn \\normalsize (Quy tắc 4.1)', hasNormFont && !hasBadFont, hasBadFont ? 'err' : 'warn',
      hasBadFont ? 'Chứa lệnh cỡ chữ bị cấm (\\Large/\\small/\\tiny/\\textbf).' : (!hasNormFont ? 'Nên đặt every node/.style={font=\\normalsize}.' : 'Đạt'));

    // Rule 8: No comma decimals in coordinates/dimensions (T12) — ignore valid TikZ coordinate pairs like (-2,2pt)
    const srcNoParenCoord = src.replace(/\(\s*-?\d+(?:\.\d+)?\s*,\s*-?\d+(?:\.\d+)?\s*(?:cm|pt|mm)?\s*\)/g, '(0,0)');
    const hasCommaDec = /(?:scale\s*=|line\s+width\s*=|radius\s*=|circle\s*\()\s*-?\d+,\d+/.test(src) ||
      /\d+,\d+\s*(?:cm|pt|mm)\b/.test(srcNoParenCoord);
    record('R08', 'Số thập phân dùng dấu chấm (T12)', !hasCommaDec, 'err',
      hasCommaDec ? 'Phát hiện số thập phân dùng dấu phẩy trong mã TikZ.' : 'Đạt');

    // Rule 9: No raw (x,y) coordinates in right angle / angle pics (Rule 4.10, T14)
    const hasRawAngleCoord = /(?:right\s+angle|angle)\s*=\s*[^}]*\(\s*-?\d/.test(src);
    record('R09', 'Góc/góc vuông chỉ dùng TÊN đỉnh (T14)', !hasRawAngleCoord, 'err',
      hasRawAngleCoord ? 'Phát hiện tọa độ số (x,y) trong right angle/angle — phải dùng tên \\coordinate.' : 'Đạt');

    // Rule 10: No unsupported libraries / forbidden legacy commands (Rules 2, T02, T18, T19)
    const hasForbidden = /\\tkzTabVar\b|pattern\s*=\s*north\s+(?:west|east)\s+lines|\bhobby\b|\bdrop\s+shadow\b/.test(src);
    record('R10', 'Chỉ dùng thư viện chuẩn MEA v5 (T02/T19)', !hasForbidden, 'err',
      hasForbidden ? 'Chứa lệnh/pattern cũ không được hỗ trợ trong MEA v5.' : 'Đạt');

    // Rule 11: Drawing commands properly terminated with semicolon (T05)
    const cmdLines = src.split('\n').map((l) => l.trim()).filter((l) => /^\\(coordinate|draw|fill|path|shade|clip)\b/.test(l));
    let missingSemi = false;
    for (const cl of cmdLines) {
      if (!cl.endsWith(';') && !cl.endsWith('}') && !cl.endsWith('{')) {
        // Multi-line statements allowed if full text ends before next backslash command; check simple single-line case
        missingSemi = true;
        break;
      }
    }
    record('R11', 'Lệnh vẽ kết thúc đúng dấu ";" (T05)', !missingSemi, 'err',
      missingSemi ? 'Có lệnh \\coordinate/\\draw/\\fill/\\path thiếu dấu ";" cuối dòng.' : 'Đạt');

    // Rule 12: No % comments inside declare function & no above/below inside \foreach body (4.2, 4.6)
    const declMatch = src.match(/declare\s+function\s*=\s*\{([^}]*)\}/);
    const declHasComment = !!(declMatch && declMatch[1].includes('%'));
    let foreachBadDir = false;
    const feRe = /\\foreach\b/g;
    let feM;
    while ((feM = feRe.exec(src)) !== null) {
      const inIdx = src.indexOf('{', feM.index);
      if (inIdx < 0) continue;
      let d1 = 0, p1 = inIdx;
      for (; p1 < src.length; p1++) {
        if (src[p1] === '{') d1++; else if (src[p1] === '}') { d1--; if (d1 === 0) break; }
      }
      const bodyStart = src.indexOf('{', p1 + 1);
      if (bodyStart < 0) continue;
      let d2 = 0, p2 = bodyStart;
      for (; p2 < src.length; p2++) {
        if (src[p2] === '{') d2++; else if (src[p2] === '}') { d2--; if (d2 === 0) break; }
      }
      const feBody = src.slice(bodyStart + 1, p2);
      if (/node\s*\[\s*(?:above|below|left|right)\b/.test(feBody)) {
        foreachBadDir = true;
        break;
      }
    }
    record('R12', 'Chuẩn declare function & \\foreach góc (4.2/4.6)', !declHasComment && !foreachBadDir, 'warn',
      declHasComment ? 'Có comment % trong declare function.' : (foreachBadDir ? 'Nên dùng shift={(\\g:9pt)} trong \\foreach thay cho above/below.' : 'Đạt'));

    const passedCount = checks.filter((c) => c.passed).length;
    return {
      ok: errors.length === 0,
      errors,
      warnings,
      checks,
      passedCount,
      totalCount: checks.length
    };
  }

  // ============================================================================
  // 6B. GRAPH-TO-TIKZ ENGINE (DoMinhMath / MatrixExamAI Pro v5 — tikz-domiinhmath.md)
  // ============================================================================
  const PGF_RESERVED_FN_NAMES = new Set([
    'sin', 'cos', 'tan', 'cot', 'sec', 'csc', 'asin', 'acos', 'atan', 'atan2',
    'sinh', 'cosh', 'tanh', 'exp', 'ln', 'log', 'log10', 'log2', 'sqrt', 'cbrt',
    'abs', 'min', 'max', 'mod', 'int', 'frac', 'floor', 'ceil', 'round', 'pow',
    'rad', 'deg', 'sign', 'rand', 'rnd', 'pi', 'e', 'x', 'y', 'xmin', 'xmax', 'ymin', 'ymax'
  ]);
  const GRAPH_SAFE_FN_POOL = ['f', 'g', 'h', 'p', 'q', 'u', 'v', 'w', 'fa', 'fb', 'fc', 'fd', 'fe', 'ff'];
  const GRAPH_HATCH_ANGLES = [45, 135, 30, 60, 120, 150];
  const GRAPH_FUNC_WORDS = new Set([
    'arcsin', 'arccos', 'arctan', 'asin', 'acos', 'atan',
    'sinh', 'cosh', 'tanh', 'sin', 'cos', 'tan', 'cot', 'sec', 'csc',
    'sqrt', 'cbrt', 'abs', 'exp', 'ln', 'log', 'lg', 'sgn', 'sign', 'floor', 'ceil', 'round'
  ]);

  function normalizeGraphInputExpr(raw) {
    let s = String(raw || '').trim();
    if (!s) return '';
    s = s
      .replace(/\u2212|\u2013|\u2014/g, '-')
      .replace(/\u00d7|\u00b7/g, '*')
      .replace(/\u00f7/g, '/')
      .replace(/\u03c0/g, 'pi')
      .replace(/\u221a\s*\(/g, 'sqrt(')
      .replace(/\u221a\s*([0-9a-zA-Z]+)/g, 'sqrt($1)')
      .replace(/(\d),(\d)/g, '$1.$2')
      .replace(/\u00b2/g, '^2')
      .replace(/\u00b3/g, '^3');
    // Strip leading y= or f(x)= when evaluating pure rhs
    s = s.replace(/^[a-zA-Z][a-zA-Z0-9_]?\s*\(\s*x\s*\)\s*=\s*/i, '');
    if (/^y\s*=\s*/i.test(s) && !/y/i.test(s.replace(/^y\s*=\s*/i, ''))) {
      s = s.replace(/^y\s*=\s*/i, '');
    }
    // Shorthand trig/log power & bare argument: sin^2 x -> sin(x)^2, sinx -> sin(x), cos2x -> cos(2*x)
    s = s.replace(/\b(sin|cos|tan|cot|sec|csc|sinh|cosh|tanh|ln|log|lg)\s*\^\s*(\d+|\([^)]+\))\s*\(\s*([^()]+)\s*\)/gi, '($1($3))^$2');
    s = s.replace(/\b(sin|cos|tan|cot|sec|csc|sinh|cosh|tanh|ln|log|lg)\s*\^\s*(\d+)\s*([a-zA-Z](?![a-zA-Z]))/gi, '($1($3))^$2');
    s = s.replace(/\b(arcsin|arccos|arctan|sinh|cosh|tanh|asin|acos|atan|sin|cos|tan|cot|sec|csc|sqrt|cbrt|abs|exp|ln|log|lg)(?!\s*\()(?=\s*(?:\d*\.?\d*\s*x\b|\d*\.?\d*\s*pi\b|pi\b|x\b))/gi, (m, fn) => fn + ' ');
    // Convert "sin 2x" or "sin x" into "sin(2x)" / "sin(x)"
    s = s.replace(/\b(arcsin|arccos|arctan|sinh|cosh|tanh|asin|acos|atan|sin|cos|tan|cot|sec|csc|sqrt|cbrt|abs|exp|ln|log|lg)\s+(\d*\.?\d*\s*(?:pi\b|x\b)(?:\s*\^\s*\d+)?)/gi, '$1($2)');
    // Convert concatenated sinx, cosx, lnx, sqrtx
    s = s.replace(/\b(arcsin|arccos|arctan|sinh|cosh|tanh|asin|acos|atan|sin|cos|tan|cot|sec|csc|sqrt|cbrt|abs|exp|ln|log|lg)(\d*\.?\d*x)\b/gi, '$1($2)');
    // Convert |...| into abs(...)
    let guard = 0;
    while (s.includes('|') && guard++ < 8) {
      const next = s.replace(/\|([^|]+)\|/g, 'abs($1)');
      if (next === s) break;
      s = next;
    }
    return s.trim();
  }

  function tokenizeMathExpr(raw) {
    const s = normalizeGraphInputExpr(raw);
    const toks = [];
    let i = 0;
    while (i < s.length) {
      const ch = s[i];
      if (/\s/.test(ch)) { i++; continue; }
      if (/\d/.test(ch) || (ch === '.' && /\d/.test(s[i + 1] || ''))) {
        let j = i;
        while (j < s.length && /[\d.]/.test(s[j])) j++;
        if ((s[j] === 'e' || s[j] === 'E') && /[+\-\d]/.test(s[j + 1] || '')) {
          j++;
          if (s[j] === '+' || s[j] === '-') j++;
          while (j < s.length && /\d/.test(s[j])) j++;
        }
        toks.push({ t: 'num', v: s.slice(i, j) });
        i = j;
        continue;
      }
      if (/[a-zA-Z]/.test(ch)) {
        // Check log_base first (e.g., log_2, log_10)
        const lm = /^log_([0-9]+(?:\.[0-9]+)?|[a-zA-Z])/.exec(s.slice(i));
        if (lm) {
          toks.push({ t: 'id', v: 'log_' + lm[1] });
          i += lm[0].length;
          continue;
        }
        let j = i;
        while (j < s.length && /[a-zA-Z]/.test(s[j])) j++;
        const word = s.slice(i, j);
        const low = word.toLowerCase();
        if (GRAPH_FUNC_WORDS.has(low) || low === 'pi') {
          toks.push({ t: 'id', v: low });
        } else if (word.length > 1) {
          // Split multi-letter product like xy or ex into individual tokens unless known fn prefix
          let matched = false;
          for (const fw of ['arcsin', 'arccos', 'arctan', 'sinh', 'cosh', 'tanh', 'asin', 'acos', 'atan', 'sqrt', 'cbrt', 'sin', 'cos', 'tan', 'cot', 'sec', 'csc', 'abs', 'exp', 'log', 'ln', 'lg', 'pi']) {
            if (low.startsWith(fw)) {
              toks.push({ t: 'id', v: fw });
              i += fw.length;
              matched = true;
              break;
            }
          }
          if (matched) continue;
          for (let k = 0; k < word.length; k++) toks.push({ t: 'id', v: word[k] });
        } else {
          toks.push({ t: 'id', v: word });
        }
        i = j;
        continue;
      }
      if ('+-*/^(),'.includes(ch)) {
        toks.push({ t: 'op', v: ch });
        i++;
        continue;
      }
      i++;
    }
    return toks;
  }

  function parseMathExprToAst(raw) {
    const toks = tokenizeMathExpr(raw);
    if (!toks.length) return null;
    let pos = 0;
    const peek = () => toks[pos] || null;
    const consume = () => toks[pos++];
    const isFuncTok = (tk) => tk && tk.t === 'id' && (GRAPH_FUNC_WORDS.has(tk.v) || /^log_/.test(tk.v));

    function parseAdd() {
      let node = parseMul();
      while (peek() && peek().t === 'op' && (peek().v === '+' || peek().v === '-')) {
        const op = consume().v;
        const right = parseMul();
        node = { type: 'bin', op, left: node, right };
      }
      return node;
    }

    function canImplicitMul(nextTk) {
      if (!nextTk) return false;
      if (nextTk.t === 'id') return true;
      if (nextTk.t === 'num') return true;
      if (nextTk.t === 'op' && nextTk.v === '(') return true;
      return false;
    }

    function parseMul() {
      let node = parseUnary();
      while (peek()) {
        const tk = peek();
        if (tk.t === 'op' && (tk.v === '*' || tk.v === '/')) {
          const op = consume().v;
          const right = parseUnary();
          node = { type: 'bin', op, left: node, right };
        } else if (canImplicitMul(tk)) {
          const right = parseUnary();
          node = { type: 'bin', op: '*', left: node, right, implicit: true };
        } else {
          break;
        }
      }
      return node;
    }

    function parseUnary() {
      if (peek() && peek().t === 'op' && (peek().v === '+' || peek().v === '-')) {
        const op = consume().v;
        const arg = parseUnary();
        return op === '-' ? { type: 'neg', arg } : arg;
      }
      return parsePow();
    }

    function parsePow() {
      let base = parsePrimary();
      if (peek() && peek().t === 'op' && peek().v === '^') {
        consume();
        const exp = parseUnary();
        base = { type: 'pow', base, exp };
      }
      return base;
    }

    function parsePrimary() {
      const tk = peek();
      if (!tk) return { type: 'num', v: '0' };
      if (tk.t === 'num') {
        consume();
        return { type: 'num', v: tk.v };
      }
      if (tk.t === 'op' && tk.v === '(') {
        consume();
        const inner = parseAdd();
        if (peek() && peek().t === 'op' && peek().v === ')') consume();
        return { type: 'group', inner };
      }
      if (tk.t === 'id') {
        consume();
        if (isFuncTok(tk)) {
          let fnExp = null;
          if (peek() && peek().t === 'op' && peek().v === '^') {
            consume();
            fnExp = parsePrimary();
          }
          let arg;
          if (peek() && peek().t === 'op' && peek().v === '(') {
            consume();
            arg = parseAdd();
            if (peek() && peek().t === 'op' && peek().v === ')') consume();
          } else {
            arg = parsePow();
          }
          const callNode = { type: 'call', fn: tk.v, arg };
          return fnExp ? { type: 'pow', base: callNode, exp: fnExp } : callNode;
        }
        return { type: 'var', v: tk.v };
      }
      consume();
      return { type: 'num', v: '0' };
    }

    return parseAdd();
  }

  function evalMathAst(node, xVal) {
    if (!node) return NaN;
    switch (node.type) {
      case 'num': return Number(node.v);
      case 'var': {
        const v = node.v.toLowerCase();
        if (v === 'x') return xVal;
        if (v === 'pi') return Math.PI;
        if (v === 'e') return Math.E;
        return NaN;
      }
      case 'group': return evalMathAst(node.inner, xVal);
      case 'neg': return -evalMathAst(node.arg, xVal);
      case 'bin': {
        const a = evalMathAst(node.left, xVal);
        const b = evalMathAst(node.right, xVal);
        if (node.op === '+') return a + b;
        if (node.op === '-') return a - b;
        if (node.op === '*') return a * b;
        if (node.op === '/') return Math.abs(b) < 1e-15 ? NaN : a / b;
        return NaN;
      }
      case 'pow': {
        const a = evalMathAst(node.base, xVal);
        const b = evalMathAst(node.exp, xVal);
        if (a < 0 && Number.isFinite(b) && !Number.isInteger(b)) {
          // Real odd root check (e.g., x^(1/3))
          for (const den of [3, 5, 7, 9]) {
            const num = Math.round(b * den);
            if (Math.abs(num / den - b) < 1e-7) {
              return (num % 2 !== 0 ? -1 : 1) * Math.pow(Math.abs(a), b);
            }
          }
          return NaN;
        }
        return Math.pow(a, b);
      }
      case 'call': {
        const u = evalMathAst(node.arg, xVal);
        const fn = node.fn;
        if (/^log_(.+)$/.test(fn)) {
          const baseStr = fn.slice(4);
          const b = baseStr === 'e' ? Math.E : (baseStr === 'pi' ? Math.PI : Number(baseStr));
          return u > 0 && b > 0 && Math.abs(b - 1) > 1e-12 ? Math.log(u) / Math.log(b) : NaN;
        }
        switch (fn) {
          case 'sin': return Math.sin(u);
          case 'cos': return Math.cos(u);
          case 'tan': return Math.abs(Math.cos(u)) < 1e-12 ? NaN : Math.tan(u);
          case 'cot': return Math.abs(Math.sin(u)) < 1e-12 ? NaN : Math.cos(u) / Math.sin(u);
          case 'sec': return Math.abs(Math.cos(u)) < 1e-12 ? NaN : 1 / Math.cos(u);
          case 'csc': return Math.abs(Math.sin(u)) < 1e-12 ? NaN : 1 / Math.sin(u);
          case 'asin': case 'arcsin': return Math.asin(u);
          case 'acos': case 'arccos': return Math.acos(u);
          case 'atan': case 'arctan': return Math.atan(u);
          case 'sinh': return Math.sinh(u);
          case 'cosh': return Math.cosh(u);
          case 'tanh': return Math.tanh(u);
          case 'sqrt': return u < 0 ? NaN : Math.sqrt(u);
          case 'cbrt': return Math.cbrt(u);
          case 'abs': return Math.abs(u);
          case 'exp': return Math.exp(u);
          case 'ln': return u <= 0 ? NaN : Math.log(u);
          case 'log': case 'lg': return u <= 0 ? NaN : Math.log10(u);
          case 'sgn': case 'sign': return Math.sign(u);
          case 'floor': return Math.floor(u);
          case 'ceil': return Math.ceil(u);
          case 'round': return Math.round(u);
          default: return NaN;
        }
      }
      default: return NaN;
    }
  }

  function astToPgfExpr(node, mode) {
    // mode: 'tikz' (\x + trig r) | 'pgfplots' (x + trig deg(...))
    const isPlot = mode === 'pgfplots';
    const xTok = isPlot ? 'x' : '\\x';

    const unwrap = (n) => (n && n.type === 'group' ? unwrap(n.inner) : n);
    const wrapIf = (n, cond) => {
      const s = emit(n);
      return cond ? `(${s})` : s;
    };

    function emit(rawNode) {
      const n = unwrap(rawNode);
      if (!n) return '0';
      switch (n.type) {
        case 'num': return n.v;
        case 'var': {
          const v = n.v.toLowerCase();
          if (v === 'x') return xTok;
          if (v === 'pi') return 'pi';
          if (v === 'e') return 'e';
          return n.v;
        }
        case 'neg': {
          const inner = unwrap(n.arg);
          if (inner.type === 'bin' && (inner.op === '+' || inner.op === '-')) {
            return `-(${emit(inner)})`;
          }
          if (inner.type === 'neg') {
            return emit(inner.arg);
          }
          return `-${emit(inner)}`;
        }
        case 'bin': {
          const l = unwrap(n.left);
          const r = unwrap(n.right);
          if (n.op === '+' || n.op === '-') {
            const ls = emit(l);
            const rs = wrapIf(r, n.op === '-' && (r.type === 'bin' && (r.op === '+' || r.op === '-') || r.type === 'neg'));
            return `${ls}${n.op}${rs}`;
          }
          if (n.op === '*') {
            const ls = wrapIf(l, l.type === 'bin' && (l.op === '+' || l.op === '-'));
            const rs = wrapIf(r, (r.type === 'bin' && (r.op === '+' || r.op === '-')) || r.type === 'neg');
            return `${ls}*${rs}`;
          }
          if (n.op === '/') {
            const ls = wrapIf(l, l.type === 'bin' && (l.op === '+' || l.op === '-'));
            const rs = wrapIf(r, r.type === 'bin' || r.type === 'neg');
            return `${ls}/${rs}`;
          }
          return `${emit(l)}${n.op}${emit(r)}`;
        }
        case 'pow': {
          const b = unwrap(n.base);
          const e = unwrap(n.exp);
          // Rule T11: always wrap x or compound/negative base before ^ so -\x^2 or (\x)^2 is crystal clear
          const bStr = b.type === 'num'
            ? b.v
            : (b.type === 'var' && b.v.toLowerCase() === 'e' ? null : `(${emit(b)})`);
          if (b.type === 'var' && b.v.toLowerCase() === 'e') {
            return `exp(${emit(e)})`;
          }
          // Check odd rational exponent like (1/3)
          if (e.type === 'bin' && e.op === '/' && unwrap(e.left).type === 'num' && unwrap(e.right).type === 'num') {
            const num = Number(unwrap(e.left).v), den = Number(unwrap(e.right).v);
            if (den === 3 && num === 1) {
              const bs = emit(b);
              return `(sign(${bs})*pow(abs(${bs}),1/3))`;
            }
          }
          const eStr = wrapIf(e, e.type === 'bin' || e.type === 'neg' || e.type === 'pow');
          return `${bStr}^${eStr}`;
        }
        case 'call': {
          const a = unwrap(n.arg);
          const aStr = emit(a);
          const trigArg = isPlot
            ? `deg(${aStr})`
            : ((a.type === 'var' && a.v.toLowerCase() === 'x') ? `${xTok} r` : `(${aStr}) r`);
          if (/^log_(.+)$/.test(n.fn)) {
            const base = n.fn.slice(4);
            return `(ln(${aStr})/ln(${base}))`;
          }
          switch (n.fn) {
            case 'sin': return `sin(${trigArg})`;
            case 'cos': return `cos(${trigArg})`;
            case 'tan': return `tan(${trigArg})`;
            case 'cot': return `(1/tan(${trigArg}))`;
            case 'sec': return `(1/cos(${trigArg}))`;
            case 'csc': return `(1/sin(${trigArg}))`;
            case 'asin': case 'arcsin': return `rad(asin(${aStr}))`;
            case 'acos': case 'arccos': return `rad(acos(${aStr}))`;
            case 'atan': case 'arctan': return `rad(atan(${aStr}))`;
            case 'sinh': return `sinh(${aStr})`;
            case 'cosh': return `cosh(${aStr})`;
            case 'tanh': return `tanh(${aStr})`;
            case 'sqrt': return `sqrt(${aStr})`;
            case 'cbrt': return `(sign(${aStr})*pow(abs(${aStr}),1/3))`;
            case 'abs': return `abs(${aStr})`;
            case 'exp': return `exp(${aStr})`;
            case 'ln': return `ln(${aStr})`;
            case 'log': case 'lg': return `log10(${aStr})`;
            case 'sgn': case 'sign': return `sign(${aStr})`;
            case 'floor': return `floor(${aStr})`;
            case 'ceil': return `ceil(${aStr})`;
            case 'round': return `round(${aStr})`;
            default: return `${n.fn}(${aStr})`;
          }
        }
        default: return '0';
      }
    }

    return emit(node);
  }

  function formatMathNumLabel(val, useComma, maxDec) {
    if (!Number.isFinite(val)) return '0';
    const d = maxDec != null ? maxDec : 3;
    const rounded = Math.abs(val) < 1e-9 ? 0 : Number(val.toFixed(d));
    let s = Object.is(rounded, -0) ? '0' : String(rounded).replace(/(\.\d*?[1-9])0+$/, '$1').replace(/\.0+$/, '');
    if (useComma) s = s.replace('.', '{,}');
    return s;
  }

  function astToLatexExpr(rawNode, useComma) {
    const unwrap = (n) => (n && n.type === 'group' ? unwrap(n.inner) : n);
    const fmtN = (v) => (useComma ? String(v).replace('.', '{,}') : String(v));

    function emit(node) {
      const n = unwrap(node);
      if (!n) return '';
      switch (n.type) {
        case 'num': return fmtN(n.v);
        case 'var': {
          const v = n.v.toLowerCase();
          if (v === 'pi') return '\\pi';
          return n.v;
        }
        case 'neg': {
          const inner = unwrap(n.arg);
          if (inner.type === 'bin' && (inner.op === '+' || inner.op === '-')) return `-(${emit(inner)})`;
          return `-${emit(inner)}`;
        }
        case 'bin': {
          const l = unwrap(n.left), r = unwrap(n.right);
          if (n.op === '+' || n.op === '-') {
            const rs = (n.op === '-' && ((r.type === 'bin' && (r.op === '+' || r.op === '-')) || r.type === 'neg'))
              ? `(${emit(r)})` : emit(r);
            return `${emit(l)}${n.op}${rs}`;
          }
          if (n.op === '/') {
            return `\\dfrac{${emit(l)}}{${emit(r)}}`;
          }
          if (n.op === '*') {
            const ls = (l.type === 'bin' && (l.op === '+' || l.op === '-')) ? `(${emit(l)})` : emit(l);
            const rs = ((r.type === 'bin' && (r.op === '+' || r.op === '-')) || r.type === 'neg') ? `(${emit(r)})` : emit(r);
            const needsDot = (l.type === 'num' && r.type === 'num') || (l.type === 'var' && r.type === 'num');
            return needsDot ? `${ls}\\cdot ${rs}` : `${ls}${rs}`;
          }
          return `${emit(l)}${n.op}${emit(r)}`;
        }
        case 'pow': {
          const b = unwrap(n.base), e = unwrap(n.exp);
          const bs = (b.type === 'bin' || b.type === 'neg' || b.type === 'pow') ? `\\left(${emit(b)}\\right)` : emit(b);
          return `${bs}^{${emit(e)}}`;
        }
        case 'call': {
          const a = unwrap(n.arg);
          const as = emit(a);
          if (n.fn === 'sqrt') return `\\sqrt{${as}}`;
          if (n.fn === 'cbrt') return `\\sqrt[3]{${as}}`;
          if (n.fn === 'abs') return `\\left|${as}\\right|`;
          if (n.fn === 'exp') return `e^{${as}}`;
          if (/^log_(.+)$/.test(n.fn)) return `\\log_{${n.fn.slice(4)}}(${as})`;
          const stdTex = {
            sin: '\\sin', cos: '\\cos', tan: '\\tan', cot: '\\cot',
            arcsin: '\\arcsin', asin: '\\arcsin', arccos: '\\arccos', acos: '\\arccos',
            arctan: '\\arctan', atan: '\\arctan', ln: '\\ln', log: '\\log', lg: '\\lg',
            sinh: '\\sinh', cosh: '\\cosh', tanh: '\\tanh'
          }[n.fn];
          if (stdTex) {
            const simpleArg = a.type === 'var' || a.type === 'num';
            return simpleArg ? `${stdTex} ${as}` : `${stdTex}(${as})`;
          }
          return `\\operatorname{${n.fn}}(${as})`;
        }
        default: return '';
      }
    }
    return emit(rawNode);
  }

  function exprStrToLatex(raw, useComma) {
    const clean = String(raw || '').trim();
    if (!clean) return '0';
    const ast = parseMathExprToAst(clean);
    if (!ast) return clean;
    return astToLatexExpr(ast, useComma);
  }

  function evalGraphNumber(raw) {
    if (typeof raw === 'number') return raw;
    const s = String(raw == null ? '' : raw).trim();
    if (!s) return NaN;
    const gk = typeof window !== 'undefined' ? window.__mnGraphKernel : null;
    if (gk && typeof gk.evalNum === 'function') {
      const v = gk.evalNum(s.replace(/(\d),(\d)/g, '$1.$2'));
      if (Number.isFinite(v)) return v;
    }
    const ast = parseMathExprToAst(s);
    return ast ? evalMathAst(ast, 0) : NaN;
  }

  function parseVerticalLineX(expr) {
    const gk = typeof window !== 'undefined' ? window.__mnGraphKernel : null;
    if (gk && typeof gk.verticalX === 'function') {
      const vx = gk.verticalX(expr);
      if (vx !== null && Number.isFinite(vx)) return vx;
    }
    const m = /^\s*x\s*=\s*(.+)$/i.exec(String(expr || '').trim());
    if (!m) return null;
    if (/[xy]/i.test(m[1].replace(/\b(exp)\b/gi, ''))) return null;
    const v = evalGraphNumber(m[1]);
    return Number.isFinite(v) ? v : null;
  }

  function isImplicitGraphExpr(expr) {
    const gk = typeof window !== 'undefined' ? window.__mnGraphKernel : null;
    if (gk && typeof gk.isImplicit === 'function') {
      return !!gk.isImplicit(expr);
    }
    const s = String(expr || '').trim();
    if (!s.includes('=')) return false;
    const parts = s.split('=');
    if (parts.length !== 2) return false;
    const lhs = parts[0].trim();
    const rhs = parts[1].trim();
    if (/^(y|f\s*\(\s*x\s*\))$/i.test(lhs)) return /\by\b/i.test(rhs);
    if (/^x$/i.test(lhs)) return /[xy]/i.test(rhs.replace(/\bexp\b/gi, ''));
    return true;
  }

  function makeGraphFnEvaluator(expr) {
    const gk = typeof window !== 'undefined' ? window.__mnGraphKernel : null;
    if (gk && typeof gk.evalFn === 'function') {
      try {
        const ev = gk.evalFn(expr);
        if (typeof ev === 'function') return ev;
      } catch (_) {}
    }
    const ast = parseMathExprToAst(expr);
    if (!ast) return null;
    return (x) => evalMathAst(ast, x);
  }

  function detectStandaloneAsymptotes(ev, xmin, xmax, ymin, ymax) {
    const res = [];
    const xSpan = Math.max(1e-3, xmax - xmin);
    const ySpan = Math.max(1e-3, ymax - ymin);
    const thresh = 15 * Math.max(1, ySpan);
    const N = 1600;
    const xs = new Array(N + 1);
    const ys = new Array(N + 1);
    for (let i = 0; i <= N; i++) {
      xs[i] = xmin + (xSpan * i) / N;
      ys[i] = ev(xs[i]);
    }
    // 1. Vertical asymptotes
    const vPoles = [];
    for (let i = 1; i < N; i++) {
      const y1 = ys[i], y2 = ys[i + 1];
      const signFlip = Number.isFinite(y1) && Number.isFinite(y2) && y1 * y2 < 0 && Math.max(Math.abs(y1), Math.abs(y2)) > thresh;
      const finFlip = Number.isFinite(y1) !== Number.isFinite(y2);
      const peak = Number.isFinite(y1) && Math.abs(y1) > thresh && Math.abs(y1) >= Math.abs(ys[i - 1]) && Math.abs(y1) >= Math.abs(ys[i + 1] || 0);
      if (!signFlip && !finFlip && !peak) continue;
      let a = xs[peak ? i - 1 : i], b = xs[i + 1];
      for (let k = 0; k < 50; k++) {
        const m = 0.5 * (a + b);
        const ym = ev(m);
        if (signFlip) {
          if (!Number.isFinite(ym) || Math.sign(ym) === Math.sign(ev(a))) a = m; else b = m;
        } else if (finFlip) {
          if (Number.isFinite(ym) === Number.isFinite(ev(a))) a = m; else b = m;
        } else {
          const m1 = a + (b - a) / 3, m2 = b - (b - a) / 3;
          const v1 = Math.abs(ev(m1)), v2 = Math.abs(ev(m2));
          if (!Number.isFinite(v1) || v1 >= v2) b = m2; else a = m1;
        }
      }
      let px = 0.5 * (a + b);
      const nearInt = Math.round(px * 4) / 4;
      if (Math.abs(px - nearInt) < 1e-3 * xSpan) px = nearInt;
      // Confirm blows up on at least one side
      const probe = (dir) => {
        const vals = [1e-2, 1e-4, 1e-6].map((h) => Math.abs(ev(px + dir * h * Math.max(1, xSpan))));
        return vals.every(Number.isFinite) && vals[1] > vals[0] && vals[2] > vals[1] && vals[2] > Math.max(8, 2 * ySpan);
      };
      if ((probe(1) || probe(-1)) && !vPoles.some((p) => Math.abs(p - px) < 0.02 * xSpan)) {
        vPoles.push(px);
        res.push({ k: 'v', x: px, text: `x = ${fmtNum(px, 3)}` });
      }
    }
    // 2. Horizontal / Oblique asymptotes via large |x|
    const checkEnd = (sgn) => {
      const x1 = sgn * 1e4, x2 = sgn * 2e4, x3 = sgn * 4e4;
      const y1 = ev(x1), y2 = ev(x2), y3 = ev(x3);
      if (!Number.isFinite(y1) || !Number.isFinite(y2) || !Number.isFinite(y3)) return null;
      const a1 = (y2 - y1) / (x2 - x1), a2 = (y3 - y2) / (x3 - x2);
      if (Math.abs(a1 - a2) > 1e-4 || Math.abs(a2) > 50) return null;
      const slope = Math.abs(a2) < 1e-4 ? 0 : (Math.abs(a2 - Math.round(a2 * 4) / 4) < 1e-3 ? Math.round(a2 * 4) / 4 : Number(a2.toFixed(3)));
      const b1 = y2 - slope * x2, b2 = y3 - slope * x3;
      if (!Number.isFinite(b1) || !Number.isFinite(b2) || Math.abs(b1 - b2) > 1e-2 || Math.abs(b2) > 1e3) return null;
      const intercept = Math.abs(b2 - Math.round(b2 * 4) / 4) < 1e-3 ? Math.round(b2 * 4) / 4 : Number(b2.toFixed(3));
      return slope === 0 ? { k: 'h', y: intercept, text: `y = ${fmtNum(intercept, 3)}` } : { k: 's', a: slope, b: intercept, text: `y = ${fmtNum(slope, 3)}x${intercept >= 0 ? ' + ' : ' - '}${fmtNum(Math.abs(intercept), 3)}` };
    };
    for (const cand of [checkEnd(1), checkEnd(-1)]) {
      if (!cand) continue;
      if (cand.k === 'h' && !res.some((r) => r.k === 'h' && Math.abs(r.y - cand.y) < 1e-2)) res.push(cand);
      if (cand.k === 's' && !res.some((r) => r.k === 's' && Math.abs(r.a - cand.a) < 1e-2 && Math.abs(r.b - cand.b) < 1e-2)) res.push(cand);
    }
    return res;
  }

  function computeSafePlotBranches(ev, domMin, domMax, ymin, ymax) {
    if (!(domMax > domMin)) return [];
    const ySpan = Math.max(1, ymax - ymin);
    // Rule 5.3: stop domain cleanly just outside [ymin, ymax] (with \clip) to avoid PGF Dimension too large!
    const pad = Math.min(Math.max(0.18 * ySpan, 0.45), Math.max(2.5, 0.25 * ySpan));
    const yLo = Math.max(ymin - pad, -1500);
    const yHi = Math.min(ymax + pad, 1500);
    const jumpMax = Math.max(1.5 * ySpan, 10);

    const N = 1600;
    const step = (domMax - domMin) / N;
    const branches = [];
    let curStart = null;
    let prevX = domMin;
    let prevY = NaN;
    let prevOk = false;

    const refineEdge = (xIn, yIn, xOut) => {
      let lo = xIn, hi = xOut;
      const target = yIn > ymax ? yHi : (yIn < ymin ? yLo : null);
      for (let k = 0; k < 22; k++) {
        const mid = 0.5 * (lo + hi);
        const ym = ev(mid);
        const ok = Number.isFinite(ym) && ym >= yLo && ym <= yHi && Math.abs(ym - yIn) < jumpMax;
        if (ok) {
          lo = mid;
          if (target !== null && Math.abs(ym - target) < 0.02) break;
        } else {
          hi = mid;
        }
      }
      return lo;
    };

    for (let i = 0; i <= N; i++) {
      const x = i === N ? domMax : domMin + step * i;
      const y = ev(x);
      const ok = Number.isFinite(y) && y >= yLo && y <= yHi;
      const jumped = ok && prevOk && Math.abs(y - prevY) > jumpMax;

      if (ok && !jumped) {
        if (!prevOk) {
          curStart = i === 0 ? x : refineEdge(x, y, prevX);
        }
      } else {
        if (prevOk && curStart !== null) {
          const endX = refineEdge(prevX, prevY, x);
          if (endX - curStart > 1e-3 * (domMax - domMin)) {
            branches.push([curStart, endX]);
          }
          curStart = null;
        }
        if (jumped) {
          curStart = refineEdge(x, y, prevX);
        }
      }
      prevX = x;
      prevY = y;
      prevOk = ok;
    }
    if (prevOk && curStart !== null && domMax - curStart > 1e-3 * (domMax - domMin)) {
      branches.push([curStart, domMax]);
    }
    // Keep only branches that actually visit near [ymin - 0.1*ySpan, ymax + 0.1*ySpan]
    return branches.filter(([a, b]) => {
      for (let k = 0; k <= 24; k++) {
        const y = ev(a + ((b - a) * k) / 24);
        if (Number.isFinite(y) && y >= ymin - 0.12 * ySpan && y <= ymax + 0.12 * ySpan) return true;
      }
      return false;
    });
  }

  function niceGraphTickStep(span, targetTicks) {
    const raw = Math.abs(span) / Math.max(2, targetTicks || 7);
    if (!(raw > 0)) return 1;
    const p10 = Math.pow(10, Math.floor(Math.log10(raw)));
    const m = raw / p10;
    const step = m <= 1.25 ? 1 : (m <= 2.5 ? 2 : (m <= 6 ? 5 : 10));
    return step * p10;
  }

  function hexToTikzColorDef(hex, name) {
    const m = /^#?([0-9a-f]{6})$/i.exec(String(hex || '').trim());
    if (!m) return null;
    return `\\definecolor{${name}}{HTML}{${m[1].toUpperCase()}}`;
  }

  function snapCleanRationalTex(val, useComma) {
    if (!Number.isFinite(val)) return '0';
    if (Math.abs(val) < 1e-7) return '0';
    const nearInt = Math.round(val);
    if (Math.abs(val - nearInt) < 1e-6) return String(nearInt);
    for (const den of [2, 3, 4, 5, 6, 8]) {
      const num = Math.round(val * den);
      if (Math.abs(num / den - val) < 1e-6) {
        const sgn = num < 0 ? '-' : '';
        return `${sgn}\\dfrac{${Math.abs(num)}}{${den}}`;
      }
    }
    // Also snap clean multiples of \pi (e.g. \pi, \pm\dfrac{\pi}{2}, \pm\dfrac{3\pi}{2}, \pm 2\pi)
    const piRatio = val / Math.PI;
    for (const den of [1, 2, 3, 4, 6]) {
      const num = Math.round(piRatio * den);
      if (num !== 0 && Math.abs((num / den) * Math.PI - val) < 2e-3) {
        const sgn = num < 0 ? '-' : '';
        const aNum = Math.abs(num);
        if (den === 1) return `${sgn}${aNum === 1 ? '' : aNum}\\pi`;
        return `${sgn}\\dfrac{${aNum === 1 ? '' : aNum}\\pi}{${den}}`;
      }
    }
    return formatMathNumLabel(val, useComma, 3);
  }

  function integrateAbsDiffSimpson(ev1, ev2, a, b) {
    if (!(b > a)) return NaN;
    const N = 400; // even
    const h = (b - a) / N;
    let sum = 0;
    const valAt = (x) => {
      const y1 = ev1(x);
      const y2 = ev2 ? ev2(x) : 0;
      if (!Number.isFinite(y1) || !Number.isFinite(y2)) return 0;
      return Math.abs(y1 - y2);
    };
    for (let i = 0; i <= N; i++) {
      const x = a + i * h;
      const w = (i === 0 || i === N) ? 1 : (i % 2 === 1 ? 4 : 2);
      sum += w * valAt(x);
    }
    return (sum * h) / 3;
  }

  function parseStandaloneIneq(exprStr) {
    const raw = String(exprStr || '').trim()
      .replace(/\u2264/g, '<=')
      .replace(/\u2265/g, '>=')
      .replace(/\u2212/g, '-');
    const m = /^(.*?)(<=|>=|<|>)(.*)$/.exec(raw);
    if (!m) return null;
    const lhs = m[1].trim(), op = m[2], rhs = m[3].trim();
    if (!lhs || !rhs) return null;
    const strict = op === '<' || op === '>';
    const isLess = op === '<' || op === '<='; // lhs <= rhs  <=>  lhs - rhs <= 0
    // Case 1: functional y <= f(x) or y >= f(x)
    if (/^y$/i.test(lhs) && !/\by\b/i.test(rhs)) {
      const ast = parseMathExprToAst(rhs);
      const ev = makeGraphFnEvaluator(rhs);
      if (ast && ev) {
        return { kind: 'fn', ast, ev, rhs, less: isLess, strict };
      }
    }
    if (/^y$/i.test(rhs) && !/\by\b/i.test(lhs)) {
      const ast = parseMathExprToAst(lhs);
      const ev = makeGraphFnEvaluator(lhs);
      if (ast && ev) {
        return { kind: 'fn', ast, ev, rhs: lhs, less: !isLess, strict };
      }
    }
    // Case 2: general linear a*x + b*y + c <= 0 (evaluate at 3 affine points!)
    const evalXY = (s, xv, yv) => {
      const sub = s.replace(/\by\b/gi, `(${yv})`);
      const ast = parseMathExprToAst(sub);
      return ast ? evalMathAst(ast, xv) : NaN;
    };
    const f00 = evalXY(lhs, 0, 0) - evalXY(rhs, 0, 0);
    const f10 = evalXY(lhs, 1, 0) - evalXY(rhs, 1, 0);
    const f01 = evalXY(lhs, 0, 1) - evalXY(rhs, 0, 1);
    const f11 = evalXY(lhs, 1, 1) - evalXY(rhs, 1, 1);
    const f20 = evalXY(lhs, 2, 0) - evalXY(rhs, 2, 0);
    if ([f00, f10, f01, f11, f20].every(Number.isFinite)) {
      const a = f10 - f00;
      const b = f01 - f00;
      const c = f00;
      if (Math.abs((a + b + c) - f11) < 1e-6 && Math.abs((2 * a + c) - f20) < 1e-6 && (Math.abs(a) > 1e-9 || Math.abs(b) > 1e-9)) {
        // Note: MinNote's qJ uses (less?1:-1)*(a*x+b*y+c) > 0? Wait: lhs <= rhs means a*x+b*y+c <= 0!
        return { kind: 'linear', a, b, c, less: isLess, strict };
      }
    }
    return null;
  }

  function clipHalfPlaneRect(a, b, c, isLess, xmin, xmax, ymin, ymax) {
    // Region satisfies: isLess ? (a*x + b*y + c <= 0) : (a*x + b*y + c >= 0)
    const insideVal = (pt) => (isLess ? -1 : 1) * (a * pt.x + b * pt.y + c);
    const rect = [{ x: xmin, y: ymin }, { x: xmax, y: ymin }, { x: xmax, y: ymax }, { x: xmin, y: ymax }];
    const poly = [];
    for (let i = 0; i < 4; i++) {
      const A = rect[i], B = rect[(i + 1) % 4];
      const vA = insideVal(A), vB = insideVal(B);
      if (vA >= -1e-9) poly.push(A);
      if ((vA > 0) !== (vB > 0)) {
        const t = vA / (vA - vB);
        poly.push({ x: A.x + (B.x - A.x) * t, y: A.y + (B.y - A.y) * t });
      }
    }
    let bSeg = null;
    const xSpan = xmax - xmin, ySpan = ymax - ymin;
    if (Math.abs(b) * xSpan >= Math.abs(a) * ySpan && Math.abs(b) > 1e-12) {
      bSeg = [{ x: xmin, y: -(a * xmin + c) / b }, { x: xmax, y: -(a * xmax + c) / b }];
    } else if (Math.abs(a) > 1e-12) {
      bSeg = [{ x: -(b * ymin + c) / a, y: ymin }, { x: -(b * ymax + c) / a, y: ymax }];
    }
    return { poly: poly.length >= 3 ? poly : null, bSeg };
  }

  function traceImplicitContours(rawExpr, xmin, xmax, ymin, ymax) {
    const parts = String(rawExpr || '').split('=');
    if (parts.length !== 2) return [];
    const evalXY = (s, xv, yv) => {
      const sub = s.replace(/\by\b/gi, `(${yv})`);
      const ast = parseMathExprToAst(sub);
      return ast ? evalMathAst(ast, xv) : NaN;
    };
    // Pre-parse with placeholder token y handled dynamically
    const lhsRaw = normalizeGraphInputExpr(parts[0]);
    const rhsRaw = normalizeGraphInputExpr(parts[1]);
    const makeEval2D = (exprTxt) => {
      const ast = parseMathExprToAst(exprTxt);
      if (!ast) return null;
      const ev = (node, xv, yv) => {
        if (!node) return NaN;
        switch (node.type) {
          case 'num': return Number(node.v);
          case 'var': {
            const v = node.v.toLowerCase();
            if (v === 'x') return xv;
            if (v === 'y') return yv;
            if (v === 'pi') return Math.PI;
            if (v === 'e') return Math.E;
            return NaN;
          }
          case 'group': return ev(node.inner, xv, yv);
          case 'neg': return -ev(node.arg, xv, yv);
          case 'bin': {
            const a = ev(node.left, xv, yv), b = ev(node.right, xv, yv);
            if (node.op === '+') return a + b;
            if (node.op === '-') return a - b;
            if (node.op === '*') return a * b;
            if (node.op === '/') return Math.abs(b) < 1e-15 ? NaN : a / b;
            return NaN;
          }
          case 'pow': return Math.pow(ev(node.base, xv, yv), ev(node.exp, xv, yv));
          case 'call': {
            const u = ev(node.arg, xv, yv);
            if (node.fn === 'sin') return Math.sin(u);
            if (node.fn === 'cos') return Math.cos(u);
            if (node.fn === 'sqrt') return u < 0 ? NaN : Math.sqrt(u);
            if (node.fn === 'abs') return Math.abs(u);
            if (node.fn === 'exp') return Math.exp(u);
            if (node.fn === 'ln') return u <= 0 ? NaN : Math.log(u);
            return NaN;
          }
          default: return NaN;
        }
      };
      return (xv, yv) => ev(ast, xv, yv);
    };
    const eL = makeEval2D(lhsRaw), eR = makeEval2D(rhsRaw);
    if (!eL || !eR) return [];
    const F = (x, y) => eL(x, y) - eR(x, y);
    const nx = 64, ny = 64;
    const dx = (xmax - xmin) / nx, dy = (ymax - ymin) / ny;
    const grid = new Array(ny + 1);
    for (let j = 0; j <= ny; j++) {
      grid[j] = new Float64Array(nx + 1);
      const y = ymin + j * dy;
      for (let i = 0; i <= nx; i++) grid[j][i] = F(xmin + i * dx, y);
    }
    const segs = [];
    const interp = (x1, y1, v1, x2, y2, v2) => {
      const d = v1 - v2;
      const t = Math.abs(d) < 1e-12 ? 0.5 : Math.max(0, Math.min(1, v1 / d));
      return { x: x1 + (x2 - x1) * t, y: y1 + (y2 - y1) * t };
    };
    for (let j = 0; j < ny; j++) {
      const y0 = ymin + j * dy, y1 = y0 + dy;
      for (let i = 0; i < nx; i++) {
        const x0 = xmin + i * dx, x1 = x0 + dx;
        const v00 = grid[j][i], v10 = grid[j][i + 1], v11 = grid[j + 1][i + 1], v01 = grid[j + 1][i];
        if (![v00, v10, v11, v01].every(Number.isFinite)) continue;
        const pts = [];
        if ((v00 > 0) !== (v10 > 0)) pts.push(interp(x0, y0, v00, x1, y0, v10));
        if ((v10 > 0) !== (v11 > 0)) pts.push(interp(x1, y0, v10, x1, y1, v11));
        if ((v11 > 0) !== (v01 > 0)) pts.push(interp(x1, y1, v11, x0, y1, v01));
        if ((v01 > 0) !== (v00 > 0)) pts.push(interp(x0, y1, v01, x0, y0, v00));
        if (pts.length === 2) segs.push([pts[0], pts[1]]);
        else if (pts.length === 4) { segs.push([pts[0], pts[1]], [pts[2], pts[3]]); }
      }
    }
    // Chain segments into polylines
    const used = new Uint8Array(segs.length);
    const eps = 0.05 * Math.hypot(dx, dy);
    const near = (a, b) => Math.hypot(a.x - b.x, a.y - b.y) <= eps;
    const chains = [];
    for (let i = 0; i < segs.length; i++) {
      if (used[i]) continue;
      used[i] = 1;
      const chain = [segs[i][0], segs[i][1]];
      let grew = true;
      while (grew) {
        grew = false;
        for (let k = 0; k < segs.length; k++) {
          if (used[k]) continue;
          const [a, b] = segs[k];
          if (near(chain[chain.length - 1], a)) { chain.push(b); used[k] = 1; grew = true; }
          else if (near(chain[chain.length - 1], b)) { chain.push(a); used[k] = 1; grew = true; }
          else if (near(chain[0], b)) { chain.unshift(a); used[k] = 1; grew = true; }
          else if (near(chain[0], a)) { chain.unshift(b); used[k] = 1; grew = true; }
        }
      }
      if (chain.length >= 4) chains.push(chain);
    }
    return chains;
  }

  function extractTargetGraph(graphArg) {
    if (graphArg && Array.isArray(graphArg.fns) && Number.isFinite(Number(graphArg.xmin)) && Number.isFinite(Number(graphArg.xmax))) {
      return graphArg;
    }
    const b = getBoard();
    if (!b || !b.doc || !b.doc.pages) return null;
    if (typeof b.selectedItem === 'function') {
      const selIt = b.selectedItem();
      if (selIt && selIt.item && selIt.item.type === 'graph') return selIt.item;
    }
    const pgIdx = (b.sel && Number.isInteger(b.sel.page))
      ? b.sel.page
      : (typeof b.currentPage === 'function' ? b.currentPage() : 0);
    const pg = b.doc.pages[pgIdx];
    if (!pg || !Array.isArray(pg.items)) return null;
    for (let i = pg.items.length - 1; i >= 0; i--) {
      if (pg.items[i] && pg.items[i].type === 'graph') return pg.items[i];
    }
    return null;
  }

  function generateGraphTikz(graphArg, opts) {
    const g = extractTargetGraph(graphArg);
    if (!g) {
      return {
        code: '',
        stats: { fns: 0, points: 0, areas: 0, asymptotes: 0, engine: 'tikz' },
        validation: validateTikz('')
      };
    }

    const o = Object.assign({
      engine: 'tikz',          // 'tikz' (Chuẩn Đỗ Minh — tikz-domiinhmath.md) | 'pgfplots'
      scaleMode: 'auto',       // 'auto' | '1' | '0.8' | '0.7' | '0.6' | '0.5'
      useColors: false,        // false = chuẩn đen-trắng SGK / ex_test; true = giữ màu MinNote
      showGrid: !!g.grid,
      showTicks: !g.hideCoords,
      hatchAreas: true,        // Rule 4.9: pattern={Lines[angle=45, distance=4pt, line width=0.3pt]}
      showEqLabels: false,     // false = comment % postaction=... (Rule 4.7); true = bật nhãn trên đồ thị
      samples: 150
    }, opts || {});

    const xmin = Number(g.xmin);
    const xmax = Number(g.xmax);
    const ymin = Number(g.ymin);
    const ymax = Number(g.ymax);
    if (!(xmax > xmin && ymax > ymin)) {
      return {
        code: '',
        stats: { fns: 0, points: 0, areas: 0, asymptotes: 0, engine: o.engine },
        validation: validateTikz('')
      };
    }

    const xSpan = xmax - xmin;
    const ySpan = ymax - ymin;
    const useComma = !!g.comma;
    const xAxisLbl = (g.xName && g.xName.trim()) ? g.xName.trim() : 'x';
    const yAxisLbl = (g.yName && g.yName.trim()) ? g.yName.trim() : 'y';

    // Compute faithful unit vectors x=...cm, y=...cm (Rule 9: 4–10 cm width/height, works for ANY range!).
    // Using x=...cm, y=...cm instead of scale=... ensures physical dimensions (2pt axis ticks,
    // 1pt dots, 9pt label shifts, 4pt hatch spacing) NEVER shrink or distort at small scales!
    const roundUnitCm = (raw) => {
      if (!(raw > 0) || !Number.isFinite(raw)) return 1;
      if (raw >= 0.2) return Math.round(raw * 20) / 20;
      if (raw >= 0.02) return Math.round(raw * 200) / 200;
      return Math.max(0.001, Number(raw.toPrecision(2)));
    };
    let xUnitCm = 1;
    let yUnitCm = 1;
    if (o.scaleMode === 'auto') {
      const hasBox = !g.equal && Number(g.w) > 40 && Number(g.h) > 40;
      const boxAspect = hasBox ? (Number(g.w) / Number(g.h)) : (xSpan / ySpan);
      const unitRatio = (xSpan / ySpan) / Math.max(0.25, Math.min(4, boxAspect));
      if (hasBox && (unitRatio > 1.18 || unitRatio < 0.85)) {
        const targetW = 7.6;
        const targetH = Math.max(4.2, Math.min(8.2, targetW / Math.max(0.55, Math.min(2.2, boxAspect))));
        xUnitCm = Math.min(2.0, roundUnitCm(targetW / xSpan));
        yUnitCm = Math.min(2.0, roundUnitCm(targetH / ySpan));
        if (Math.abs(xUnitCm - yUnitCm) / Math.max(xUnitCm, yUnitCm) < 0.08) yUnitCm = xUnitCm;
      } else {
        const domSpan = Math.max(xSpan, ySpan);
        if (domSpan > 9.5) {
          const s = Math.min(0.95, roundUnitCm(8.0 / domSpan));
          xUnitCm = s;
          yUnitCm = s;
        } else if (domSpan < 3.6) {
          const s = Math.min(1.6, roundUnitCm(5.2 / domSpan));
          xUnitCm = s;
          yUnitCm = s;
        }
      }
    } else if (o.scaleMode && o.scaleMode !== '1') {
      const parsedScale = Number(o.scaleMode);
      if (Number.isFinite(parsedScale) && parsedScale > 0 && Math.abs(parsedScale - 1) > 1e-4) {
        xUnitCm = parsedScale;
        yUnitCm = parsedScale;
      }
    }
    const scaleVal = (Math.abs(xUnitCm - yUnitCm) < 1e-4 && Math.abs(xUnitCm - 1) > 1e-4) ? xUnitCm : null;
    const xscaleVal = Math.abs(xUnitCm - yUnitCm) >= 1e-4 ? xUnitCm : null;
    const yscaleVal = Math.abs(xUnitCm - yUnitCm) >= 1e-4 ? yUnitCm : null;
    const cmPerX = xUnitCm;
    const cmPerY = yUnitCm;

    // Prepare functions with safe PGF alphabetic identifiers
    const usedFnNames = new Set();
    const fnEntries = (g.fns || []).map((fnObj, idx) => {
      if (!fnObj || fnObj.hidden) return null;
      const rawExpr = String(fnObj.expr || '').trim();
      if (!rawExpr) return null;
      const vx = parseVerticalLineX(rawExpr);
      if (vx !== null) {
        return { idx, fnObj, kind: 'vertical', vx, color: fnObj.color || '#2563eb' };
      }
      if (isImplicitGraphExpr(rawExpr)) {
        return { idx, fnObj, kind: 'implicit', rawExpr, color: fnObj.color || '#2563eb' };
      }
      const ast = parseMathExprToAst(rawExpr);
      const ev = makeGraphFnEvaluator(rawExpr);
      if (!ast || !ev) return null;

      // Pick safe alphabetic PGF name (no digits, no PGF reserved keywords!)
      let pgfName = String(fnObj.name || '').replace(/[^a-zA-Z]/g, '');
      if (!pgfName || PGF_RESERVED_FN_NAMES.has(pgfName.toLowerCase()) || usedFnNames.has(pgfName)) {
        pgfName = GRAPH_SAFE_FN_POOL.find((cand) => !usedFnNames.has(cand)) || ('fn' + String.fromCharCode(97 + (idx % 26)));
      }
      usedFnNames.add(pgfName);

      const lim = fnObj.lim || null;
      const lXmin = lim && lim.xmin !== '' && lim.xmin != null ? evalGraphNumber(lim.xmin) : -Infinity;
      const lXmax = lim && lim.xmax !== '' && lim.xmax != null ? evalGraphNumber(lim.xmax) : Infinity;
      const lYmin = lim && lim.ymin !== '' && lim.ymin != null ? evalGraphNumber(lim.ymin) : -Infinity;
      const lYmax = lim && lim.ymax !== '' && lim.ymax != null ? evalGraphNumber(lim.ymax) : Infinity;
      const effXmin = Math.max(xmin, Number.isFinite(lXmin) ? lXmin : xmin);
      const effXmax = Math.min(xmax, Number.isFinite(lXmax) ? lXmax : xmax);
      const effYmin = Math.max(ymin, Number.isFinite(lYmin) ? lYmin : ymin);
      const effYmax = Math.min(ymax, Number.isFinite(lYmax) ? lYmax : ymax);

      const branches = computeSafePlotBranches(ev, effXmin, effXmax, effYmin, effYmax);
      const pgfBody = astToPgfExpr(ast, o.engine);
      const texBody = astToLatexExpr(ast, useComma);
      const eqPrefix = fnObj.labelMode === 'fn' ? `${pgfName}(x)` : 'y';
      const eqTex = `${eqPrefix}=${texBody}`;

      return {
        idx,
        fnObj,
        kind: 'explicit',
        pgfName,
        pgfBody,
        texBody,
        eqTex,
        ev,
        branches,
        effXmin,
        effXmax,
        effYmin,
        effYmax,
        hasYLim: Number.isFinite(lYmin) || Number.isFinite(lYmax),
        hasLim: !!(Number.isFinite(lXmin) || Number.isFinite(lXmax) || Number.isFinite(lYmin) || Number.isFinite(lYmax)),
        color: fnObj.color || '#2563eb'
      };
    }).filter(Boolean);

    const fnByIdx = new Map(fnEntries.map((e) => [e.idx, e]));

    // Collect asymptotes (Rule 4.7: drawn AFTER \clip, BEFORE curves!)
    let asymEntries = [];
    if (g.asymptotes) {
      const gk = typeof window !== 'undefined' ? window.__mnGraphKernel : null;
      if (gk && typeof gk.asymptotes === 'function') {
        try {
          asymEntries = (gk.asymptotes(g) || []).map((it) => ({ a: it.a, color: it.color }));
        } catch (_) { asymEntries = []; }
      }
      if (!asymEntries.length) {
        for (const fe of fnEntries) {
          if (fe.kind !== 'explicit') continue;
          const det = detectStandaloneAsymptotes(fe.ev, xmin, xmax, ymin, ymax);
          for (const a0 of det) asymEntries.push({ a: a0, color: fe.color });
        }
      }
    }

    // Collect valid points
    const ptEntries = (g.points || []).map((pt, idx) => {
      if (!pt || pt.hidden) return null;
      const px = evalGraphNumber(pt.x);
      let py = NaN;
      const onFn = Number.isInteger(pt.fn) && pt.fn >= 0 && fnByIdx.has(pt.fn);
      if (onFn) {
        const fe = fnByIdx.get(pt.fn);
        if (fe && fe.ev && Number.isFinite(px)) py = fe.ev(px);
      } else {
        py = evalGraphNumber(pt.y);
      }
      if (!Number.isFinite(px) || !Number.isFinite(py)) return null;
      const xRaw = String(pt.x || '').trim();
      const yRaw = onFn ? '' : String(pt.y || '').trim();
      const xTex = xRaw && /[a-zA-Z/√π]/.test(xRaw) ? exprStrToLatex(xRaw, useComma) : snapCleanRationalTex(px, useComma);
      const yTex = yRaw && /[a-zA-Z/√π]/.test(yRaw) ? exprStrToLatex(yRaw, useComma) : snapCleanRationalTex(py, useComma);
      return {
        idx,
        pt,
        x: px,
        y: py,
        xTex,
        yTex,
        label: String(pt.label || '').trim(),
        guides: !!pt.guides,
        coords: !!pt.coords,
        hideLabel: !!pt.hideLabel,
        color: pt.color || (onFn ? fnByIdx.get(pt.fn).color : '#0f172a')
      };
    }).filter(Boolean);

    // Collect valid integral areas (Rule 4.9 & 6.7 & Sample 6)
    const areaEntries = (g.areas || []).map((ar, idx) => {
      if (!ar) return null;
      const fe1 = fnByIdx.get(ar.fn);
      if (!fe1 || fe1.kind !== 'explicit') return null;
      const fe2 = (ar.fn2 !== undefined && ar.fn2 !== null) ? fnByIdx.get(ar.fn2) : null;
      let a0 = evalGraphNumber(ar.a);
      let b0 = evalGraphNumber(ar.b);
      if (!Number.isFinite(a0) || !Number.isFinite(b0) || Math.abs(b0 - a0) < 1e-6) return null;
      if (a0 > b0) { const tmp = a0; a0 = b0; b0 = tmp; }
      const areaVal = integrateAbsDiffSimpson(fe1.ev, fe2 ? fe2.ev : null, a0, b0);
      // Area-weighted centroid so $S \approx ...$ sits squarely inside the shaded region (matching t9)
      let wSum = 0, cxSum = 0, cySum = 0;
      const cSteps = 40;
      for (let ci = 0; ci <= cSteps; ci++) {
        const cx0 = a0 + ((b0 - a0) * ci) / cSteps;
        const y1c = fe1.ev(cx0);
        const y2c = fe2 ? fe2.ev(cx0) : 0;
        if (!Number.isFinite(y1c) || !Number.isFinite(y2c)) continue;
        const c1 = Math.max(ymin, Math.min(ymax, y1c));
        const c2 = Math.max(ymin, Math.min(ymax, y2c));
        const wt = Math.abs(c1 - c2);
        if (wt > 1e-6) {
          wSum += wt;
          cxSum += cx0 * wt;
          cySum += 0.5 * (c1 + c2) * wt;
        }
      }
      const midX = wSum > 1e-6 ? cxSum / wSum : 0.5 * (a0 + b0);
      const midY = wSum > 1e-6 ? cySum / wSum : 0;
      return {
        idx,
        ar,
        fe1,
        fe2: fe2 && fe2.kind === 'explicit' ? fe2 : null,
        a: a0,
        b: b0,
        fillMode: ar.fill || '', // '' | 'hatch' | 'cross'
        areaVal,
        centroid: { x: midX, y: midY },
        aTex: ar.a && /[a-zA-Z/√π]/.test(String(ar.a)) ? exprStrToLatex(ar.a, useComma) : formatMathNumLabel(a0, useComma, 3),
        bTex: ar.b && /[a-zA-Z/√π]/.test(String(ar.b)) ? exprStrToLatex(ar.b, useComma) : formatMathNumLabel(b0, useComma, 3),
        color: ar.color || fe1.color
      };
    }).filter(Boolean);

    // Collect valid vectors
    const vecEntries = (g.vectors || []).map((vc) => {
      if (!vc) return null;
      const splitPair = (str) => {
        const parts = String(str || '').split(/[;,]/).map((s) => evalGraphNumber(s));
        return parts.length >= 2 && Number.isFinite(parts[0]) && Number.isFinite(parts[1]) ? { x: parts[0], y: parts[1] } : null;
      };
      const p1 = splitPair(vc.from), p2 = splitPair(vc.to);
      if (!p1 || !p2) return null;
      return { p1, p2, label: String(vc.label || '').trim(), color: vc.color || '#2563eb' };
    }).filter(Boolean);

    // Collect valid inequalities (both linear half-planes AND functional y <= f(x) / y >= f(x)!)
    const ineqEntries = (g.ineqs || []).map((iq) => {
      if (!iq || !iq.expr) return null;
      const parsed = parseStandaloneIneq(iq.expr);
      if (parsed && parsed.kind === 'linear') {
        const clipped = clipHalfPlaneRect(parsed.a, parsed.b, parsed.c, parsed.less, xmin, xmax, ymin, ymax);
        if (!clipped.poly) return null;
        return { kind: 'linear', iq, strict: parsed.strict, poly: clipped.poly, bSeg: clipped.bSeg, color: iq.color || '#2563eb' };
      }
      if (parsed && parsed.kind === 'fn') {
        const branches = computeSafePlotBranches(parsed.ev, xmin, xmax, ymin, ymax);
        if (!branches.length) return null;
        return {
          kind: 'fn',
          iq,
          strict: parsed.strict,
          less: parsed.less,
          pgfBody: astToPgfExpr(parsed.ast, o.engine),
          branches,
          color: iq.color || '#2563eb'
        };
      }
      return null;
    }).filter(Boolean);

    // =========================================================================
    // ENGINE B: PGFPLOTS MODE (03_PROMPT_VE_HINH_TIKZ & 08_PROMPT_OVERLEAF_TIKZ)
    // =========================================================================
    if (o.engine === 'pgfplots') {
      const pLines = [];
      pLines.push('\\begin{tikzpicture}[every node/.style={font=\\normalsize}]');
      const colorMap = new Map();
      if (o.useColors) {
        fnEntries.forEach((fe, k) => {
          const cname = 'mnFn' + String.fromCharCode(65 + (k % 26));
          const def = hexToTikzColorDef(fe.color, cname);
          if (def) { colorMap.set(fe.idx, cname); pLines.push(def); }
        });
      }
      const pgfHasOrigin = xmin <= 0 && xmax >= 0 && ymin <= 0 && ymax >= 0;
      const axOpts = [
        `axis lines=${pgfHasOrigin ? 'middle' : 'left'}`,
        `xlabel={$${xAxisLbl}$}`,
        `ylabel={$${yAxisLbl}$}`,
        `xmin=${fmtNum(xmin, 3)}`,
        `xmax=${fmtNum(xmax, 3)}`,
        `ymin=${fmtNum(ymin, 3)}`,
        `ymax=${fmtNum(ymax, 3)}`,
        'axis line style={-Stealth, line width=0.7pt}',
        'xlabel style={below}',
        'ylabel style={below left}'
      ];
      if (o.showGrid) axOpts.push('grid=major', 'grid style={gray!20, line width=0.3pt}');
      if (o.showTicks) {
        const sxP = g.stepX && Number(g.stepX) > 0 ? Number(g.stepX) : niceGraphTickStep(xSpan, 7);
        const syP = g.stepY && Number(g.stepY) > 0 ? Number(g.stepY) : niceGraphTickStep(ySpan, 7);
        const xts = [];
        for (let xv = Math.ceil((xmin + 0.35 * sxP) / sxP) * sxP; xv <= xmax - 0.55 * sxP; xv += sxP) {
          if (Math.abs(xv) >= 0.25 * sxP) xts.push(fmtNum(xv, 3));
        }
        const yts = [];
        for (let yv = Math.ceil((ymin + 0.35 * syP) / syP) * syP; yv <= ymax - 0.55 * syP; yv += syP) {
          if (Math.abs(yv) >= 0.25 * syP) yts.push(fmtNum(yv, 3));
        }
        if (xts.length) axOpts.push(`xtick={${xts.join(',')}}`);
        if (yts.length) axOpts.push(`ytick={${yts.join(',')}}`);
      } else {
        axOpts.push('xtick=\\empty', 'ytick=\\empty');
      }
      if (g.equal) axOpts.push('axis equal image');
      if (scaleVal) axOpts.push(`scale=${fmtNum(scaleVal, 2)}`);
      pLines.push(`\\begin{axis}[${axOpts.join(', ')}]`);
      if (xmin < 0 && xmax > 0 && ymin < 0 && ymax > 0) {
        pLines.push('\\node[below left] at (axis cs:0,0) {$O$};');
      }
      // Inequalities (Layer 1)
      const hDist = (areaEntries.length + ineqEntries.length) >= 3 ? '5pt' : '4pt';
      ineqEntries.forEach((ie, k) => {
        const ang = GRAPH_HATCH_ANGLES[k % GRAPH_HATCH_ANGLES.length];
        const fStyle = o.hatchAreas
          ? `pattern={Lines[angle=${ang}, distance=${hDist}, line width=0.3pt]}, pattern color=gray!60`
          : 'gray!15';
        if (ie.kind === 'linear') {
          const coords = ie.poly.map((p) => `(axis cs:${fmtNum(p.x, 3)},${fmtNum(p.y, 3)})`).join(' -- ') + ' -- cycle';
          pLines.push(`\\fill[${fStyle}] ${coords};`);
          if (ie.bSeg) {
            const ds = ie.strict ? 'dashed, ' : '';
            pLines.push(`\\draw[${ds}line width=0.6pt] (axis cs:${fmtNum(ie.bSeg[0].x, 3)},${fmtNum(ie.bSeg[0].y, 3)}) -- (axis cs:${fmtNum(ie.bSeg[1].x, 3)},${fmtNum(ie.bSeg[1].y, 3)});`);
          }
        }
      });
      // Areas (1-curve via \closedcycle, 2-curve via pgfplots fillbetween name path!)
      areaEntries.forEach((ae, k) => {
        const ang = GRAPH_HATCH_ANGLES[(k + ineqEntries.length) % GRAPH_HATCH_ANGLES.length];
        const useHatch = o.hatchAreas || ae.fillMode === 'hatch' || ae.fillMode === 'cross';
        const fillOpt = useHatch
          ? `pattern={Lines[angle=${ang}, distance=${hDist}, line width=0.3pt]}, pattern color=gray!70`
          : (o.useColors && colorMap.has(ae.fe1.idx) ? `${colorMap.get(ae.fe1.idx)}, opacity=0.22` : 'gray!20');
        const aS = fmtNum(ae.a, 3), bS = fmtNum(ae.b, 3);
        if (ae.fe2) {
          const pA = `mnAreaA${k}`, pB = `mnAreaB${k}`;
          pLines.push(`\\addplot[draw=none, name path=${pA}, domain=${aS}:${bS}, samples=${o.samples}, smooth] {${ae.fe1.pgfBody}};`);
          pLines.push(`\\addplot[draw=none, name path=${pB}, domain=${aS}:${bS}, samples=${o.samples}, smooth] {${ae.fe2.pgfBody}};`);
          pLines.push(`\\addplot[${fillOpt}] fill between[of=${pA} and ${pB}];`);
        } else {
          const pA = `mnAreaA${k}`, pZero = `mnAxisX${k}`;
          pLines.push(`\\addplot[draw=none, name path=${pA}, domain=${aS}:${bS}, samples=${o.samples}, smooth] {${ae.fe1.pgfBody}};`);
          pLines.push(`\\path[name path=${pZero}] (axis cs:${aS},0) -- (axis cs:${bS},0);`);
          pLines.push(`\\addplot[${fillOpt}] fill between[of=${pA} and ${pZero}];`);
        }
        if (g.areaValues !== false && Number.isFinite(ae.areaVal)) {
          pLines.push(`\\node[fill=white, fill opacity=0.78, text opacity=1, inner sep=1pt] at (axis cs:${fmtNum(ae.centroid.x, 3)},${fmtNum(ae.centroid.y, 3)}) {$S\\approx ${formatMathNumLabel(ae.areaVal, useComma, 3)}$};`);
        }
      });
      // Asymptotes
      for (const asy of asymEntries) {
        const a0 = asy.a;
        if (a0.k === 'v') {
          pLines.push(`\\addplot[dashed, line width=0.6pt] coordinates {(${fmtNum(a0.x, 3)},${fmtNum(ymin, 3)}) (${fmtNum(a0.x, 3)},${fmtNum(ymax, 3)})};`);
        } else if (a0.k === 'h') {
          pLines.push(`\\addplot[dashed, line width=0.6pt, domain=${fmtNum(xmin, 3)}:${fmtNum(xmax, 3)}, samples=2] {${fmtNum(a0.y, 3)}};`);
        } else if (a0.k === 's') {
          pLines.push(`\\addplot[dashed, line width=0.6pt, domain=${fmtNum(xmin, 3)}:${fmtNum(xmax, 3)}, samples=2] {${fmtNum(a0.a, 3)}*x+(${fmtNum(a0.b, 3)})};`);
        }
      }
      // Functions
      for (const fe of fnEntries) {
        const colOpt = (o.useColors && colorMap.has(fe.idx)) ? `, ${colorMap.get(fe.idx)}` : '';
        const dashOpt = fe.fnObj.dashStyle === 'dot' ? ', dotted' : (fe.fnObj.dashed ? ', dashed' : '');
        if (fe.kind === 'vertical') {
          pLines.push(`\\addplot[line width=0.6pt${dashOpt}${colOpt}] coordinates {(${fmtNum(fe.vx, 3)},${fmtNum(ymin, 3)}) (${fmtNum(fe.vx, 3)},${fmtNum(ymax, 3)})};`);
        } else if (fe.kind === 'explicit') {
          for (const [bA, bB] of fe.branches) {
            pLines.push(`\\addplot[line width=0.6pt${dashOpt}${colOpt}, smooth, samples=${o.samples}, domain=${fmtNum(bA, 3)}:${fmtNum(bB, 3)}] {${fe.pgfBody}};`);
          }
        }
      }
      // Points & Guides & Vectors
      for (const pe of ptEntries) {
        if (pe.guides) {
          pLines.push(`\\draw[dashed, line width=0.4pt] (axis cs:${fmtNum(pe.x, 3)},0) -- (axis cs:${fmtNum(pe.x, 3)},${fmtNum(pe.y, 3)}) -- (axis cs:0,${fmtNum(pe.y, 3)});`);
        }
        pLines.push(`\\fill (axis cs:${fmtNum(pe.x, 3)},${fmtNum(pe.y, 3)}) circle (1pt);`);
        if (!pe.hideLabel && (pe.label || pe.coords)) {
          const txt = pe.coords
            ? `${pe.label}(${pe.xTex};\\,${pe.yTex})`
            : pe.label;
          pLines.push(`\\node[above right] at (axis cs:${fmtNum(pe.x, 3)},${fmtNum(pe.y, 3)}) {$${txt}$};`);
        }
      }
      for (const vc of vecEntries) {
        const lblPart = vc.label ? ` node[pos=0.5, sloped, above]{$\\vec{${vc.label}}$}` : '';
        pLines.push(`\\draw[-Stealth, line width=0.6pt] (axis cs:${fmtNum(vc.p1.x, 3)},${fmtNum(vc.p1.y, 3)}) -- (axis cs:${fmtNum(vc.p2.x, 3)},${fmtNum(vc.p2.y, 3)})${lblPart};`);
      }
      pLines.push('\\end{axis}');
      pLines.push('\\end{tikzpicture}');
      const pCode = pLines.filter((l) => l.trim().length > 0).join('\n');
      return {
        code: pCode,
        stats: { fns: fnEntries.length, points: ptEntries.length, areas: areaEntries.length, asymptotes: asymEntries.length, engine: 'pgfplots' },
        validation: validateTikz(pCode)
      };
    }

    // =========================================================================
    // ENGINE A: CHUẨN ĐỖ MINH / MATRIXEXAMAI PRO v5 (tikz-domiinhmath.md)
    // =========================================================================
    const lines = [];
    const declParts = [];
    for (const fe of fnEntries) {
      if (fe.kind === 'explicit') {
        declParts.push(`${fe.pgfName}(\\x)=${fe.pgfBody};`);
      }
    }
    declParts.push(`xmin=${fmtNum(xmin, 3)};`);
    declParts.push(`xmax=${fmtNum(xmax, 3)};`);
    declParts.push(`ymin=${fmtNum(ymin, 3)};`);
    declParts.push(`ymax=${fmtNum(ymax, 3)};`);

    const headerOpts = ['line join=round', 'every node/.style={font=\\normalsize}'];
    if (Math.abs(xUnitCm - 1) > 1e-4 || Math.abs(yUnitCm - 1) > 1e-4) {
      headerOpts.push(`x=${fmtNum(xUnitCm, 4)}cm`, `y=${fmtNum(yUnitCm, 4)}cm`);
    }
    headerOpts.push(`declare function={${declParts.join(' ')}}`);
    lines.push(`\\begin{tikzpicture}[${headerOpts.join(', ')}]`);

    // Optional color definitions (only when user enables Giữ màu đồ thị)
    const colorMap = new Map();
    if (o.useColors) {
      fnEntries.forEach((fe, k) => {
        const cname = 'mnFn' + String.fromCharCode(65 + (k % 26));
        const def = hexToTikzColorDef(fe.color, cname);
        if (def) { colorMap.set(fe.idx, cname); lines.push(def); }
      });
    }

    // LAYER 1: Grid + Inequality Regions + Integral Area Fills (Rule 7, 4.9, 6.7, Sample 6)
    if (o.showGrid) {
      const gxStep = g.stepX && Number(g.stepX) > 0 ? Number(g.stepX) : niceGraphTickStep(xSpan, 8);
      const gyStep = g.stepY && Number(g.stepY) > 0 ? Number(g.stepY) : niceGraphTickStep(ySpan, 8);
      lines.push(`\\draw[gray!20, line width=0.3pt] (xmin,ymin) grid[xstep=${fmtNum(gxStep, 3)}, ystep=${fmtNum(gyStep, 3)}] (xmax,ymax);`);
    }

    if (ineqEntries.length || areaEntries.length) {
      lines.push('\\begin{scope}');
      lines.push('\\clip (xmin,ymin) rectangle (xmax,ymax);');
      const totalRegions = ineqEntries.length + areaEntries.length;
      const hatchDist = totalRegions >= 3 ? '5pt' : '4pt';
      let regionIdx = 0;

      for (const ie of ineqEntries) {
        const ang = GRAPH_HATCH_ANGLES[regionIdx++ % GRAPH_HATCH_ANGLES.length];
        const fStyle = o.hatchAreas
          ? `pattern={Lines[angle=${ang}, distance=${hatchDist}, line width=0.3pt]}, pattern color=gray!60`
          : 'gray!15';
        if (ie.kind === 'linear') {
          const polyPath = ie.poly.map((p) => `(${fmtNum(p.x, 3)},${fmtNum(p.y, 3)})`).join(' -- ') + ' -- cycle';
          lines.push(`\\fill[${fStyle}] ${polyPath};`);
        } else if (ie.kind === 'fn') {
          const edgeY = ie.less ? 'ymin' : 'ymax';
          for (const [bA, bB] of ie.branches) {
            const aS = fmtNum(bA, 3), bS = fmtNum(bB, 3);
            lines.push(`\\fill[${fStyle}] (${aS},${edgeY}) -- plot[domain=${aS}:${bS}, samples=${o.samples}, smooth] (\\x,{${ie.pgfBody}}) -- (${bS},${edgeY}) -- cycle;`);
          }
        }
      }

      for (const ae of areaEntries) {
        const ang = GRAPH_HATCH_ANGLES[regionIdx++ % GRAPH_HATCH_ANGLES.length];
        const aS = fmtNum(ae.a, 3), bS = fmtNum(ae.b, 3);
        const useHatch = o.hatchAreas || ae.fillMode === 'hatch' || ae.fillMode === 'cross';
        const fStyle = useHatch
          ? `pattern={Lines[angle=${ang}, distance=${hatchDist}, line width=0.3pt]}, pattern color=gray!70`
          : (o.useColors && colorMap.has(ae.fe1.idx) ? `${colorMap.get(ae.fe1.idx)}, opacity=0.22` : 'gray!20');
        const fillPath = ae.fe2
          ? `plot[domain=${aS}:${bS}, samples=${o.samples}, smooth] (\\x,{${ae.fe1.pgfName}(\\x)}) -- plot[domain=${bS}:${aS}, samples=${o.samples}, smooth] (\\x,{${ae.fe2.pgfName}(\\x)}) -- cycle`
          : `(${aS},0) -- plot[domain=${aS}:${bS}, samples=${o.samples}, smooth] (\\x,{${ae.fe1.pgfName}(\\x)}) -- (${bS},0) -- cycle`;
        lines.push(`\\fill[${fStyle}] ${fillPath};`);
        if (ae.fillMode === 'cross') {
          const ang2 = (ang + 90) % 180 || 135;
          lines.push(`\\fill[pattern={Lines[angle=${ang2}, distance=${hatchDist}, line width=0.3pt]}, pattern color=gray!70] ${fillPath};`);
        }
      }
      lines.push('\\end{scope}');
    }

    // LAYER 2: Dashed Projection Guides + Integral Bound Guides (Sample 3 & Sample 6)
    const guideSegs = [];
    const guideFootDots = [];
    const axisLabelsX = []; // { x, side: 'below'|'above', tex, priority }
    const axisLabelsY = []; // { y, side: 'left'|'right', tex, priority }
    const dotCoords = [];   // { x, y }
    const clampY = (yv) => Math.max(ymin, Math.min(ymax, yv));

    const pushDotUniq = (x, y) => {
      if (!dotCoords.some((d) => Math.hypot(d.x - x, d.y - y) < 1e-3)) {
        dotCoords.push({ x, y });
      }
    };
    const hasOrigin = !g.hideAxes && xmin <= 0 && xmax >= 0 && ymin <= 0 && ymax >= 0;
    const isTooCloseToOriginX = (x) => hasOrigin && (x < 0 ? (Math.abs(x) * cmPerX < 0.72) : (Math.abs(x) * cmPerX < 0.42));
    const isTooCloseToOriginY = (y) => hasOrigin && (y < 0 ? (Math.abs(y) * cmPerY < 0.56) : (Math.abs(y) * cmPerY < 0.40));

    const pushXLabelUniq = (x, side, tex, priority) => {
      if (Math.abs(x) < 1e-3) return;
      if (x <= xmin + 0.03 * xSpan || x >= xmax - 0.05 * xSpan) return;
      if ((priority || 0) < 2 && isTooCloseToOriginX(x)) return;
      const conflict = axisLabelsX.find((it) => Math.abs(it.x - x) * cmPerX < 0.48);
      if (!conflict) {
        axisLabelsX.push({ x, side, tex, priority: priority || 1 });
      } else if ((priority || 1) > conflict.priority) {
        // Flip lower-priority label or replace if almost identical coordinate
        if (Math.abs(conflict.x - x) * cmPerX < 0.14) {
          conflict.x = x; conflict.side = side; conflict.tex = tex; conflict.priority = priority || 1;
        } else if (conflict.side === side && (side === 'below' || side === 'above')) {
          axisLabelsX.push({ x, side: side === 'below' ? 'above' : 'below', tex, priority: priority || 1 });
        }
      }
    };
    const pushYLabelUniq = (y, side, tex, priority) => {
      if (Math.abs(y) < 1e-3) return;
      if (y <= ymin + 0.03 * ySpan || y >= ymax - 0.05 * ySpan) return;
      if ((priority || 0) < 2 && isTooCloseToOriginY(y)) return;
      const conflict = axisLabelsY.find((it) => Math.abs(it.y - y) * cmPerY < 0.44);
      if (!conflict) {
        axisLabelsY.push({ y, side, tex, priority: priority || 1 });
      } else if ((priority || 1) > conflict.priority) {
        if (Math.abs(conflict.y - y) * cmPerY < 0.14) {
          conflict.y = y; conflict.side = side; conflict.tex = tex; conflict.priority = priority || 1;
        } else if (conflict.side === side && (side === 'left' || side === 'right')) {
          axisLabelsY.push({ y, side: side === 'left' ? 'right' : 'left', tex, priority: priority || 1 });
        }
      }
    };

    // Point dots & projection guides FIRST (priority=3 so exact point labels like \sqrt{2} win!)
    for (const pe of ptEntries) {
      if (pe.x < xmin - 1e-3 || pe.x > xmax + 1e-3 || pe.y < ymin - 1e-3 || pe.y > ymax + 1e-3) continue;
      pushDotUniq(pe.x, pe.y);
      if (pe.guides) {
        const xs = fmtNum(pe.x, 3), ys = fmtNum(pe.y, 3);
        const onX = Math.abs(pe.y) < 1e-3;
        const onY = Math.abs(pe.x) < 1e-3;
        if (!onX && !onY) {
          guideSegs.push(`(${xs},0) -- (${xs},${ys}) -- (0,${ys})`);
          guideFootDots.push({ x: pe.x, y: 0 }, { x: 0, y: pe.y });
          pushXLabelUniq(pe.x, pe.y >= 0 ? 'below' : 'above', pe.xTex, 3);
          pushYLabelUniq(pe.y, pe.x <= 0 ? 'right' : 'left', pe.yTex, 3);
        } else if (onX && !onY) {
          pushXLabelUniq(pe.x, 'below', pe.xTex, 3);
        } else if (onY && !onX) {
          pushYLabelUniq(pe.y, 'left', pe.yTex, 3);
        }
      }
    }
    for (const fd of guideFootDots) pushDotUniq(fd.x, fd.y);

    // Integral bound guides (Sample 6: dashed vertical drop clamped strictly within [ymin, ymax]!)
    for (const ae of areaEntries) {
      for (const [bv, bTex] of [[ae.a, ae.aTex], [ae.b, ae.bTex]]) {
        const y1 = ae.fe1.ev(bv);
        const y2 = ae.fe2 ? ae.fe2.ev(bv) : 0;
        if (Math.abs(bv) > 1e-3 && bv >= xmin && bv <= xmax) {
          pushDotUniq(bv, 0);
          const avgY = Number.isFinite(y1) ? y1 : 0;
          pushXLabelUniq(bv, avgY >= 0 ? 'below' : 'above', bTex, 2);
          if (Number.isFinite(y1) && Math.abs(y1 - y2) > 1e-2) {
            const bS = fmtNum(bv, 3);
            const cy1 = clampY(y1), cy2 = clampY(y2);
            const useExact1 = Math.abs(cy1 - y1) < 1e-6;
            const useExact2 = !ae.fe2 || Math.abs(cy2 - y2) < 1e-6;
            const fromExpr = ae.fe2
              ? (useExact2 ? `(${bS},{${ae.fe2.pgfName}(${bS})})` : `(${bS},${fmtNum(cy2, 3)})`)
              : `(${bS},0)`;
            const toExpr = useExact1 ? `(${bS},{${ae.fe1.pgfName}(${bS})})` : `(${bS},${fmtNum(cy1, 3)})`;
            guideSegs.push(`${fromExpr} -- ${toExpr}`);
          }
        }
      }
    }

    // Axes & Origin (Rule 4.7 — gracefully anchor at frame edge when 0 is outside [xmin,xmax] or [ymin,ymax]!)
    const hasXAxis = ymin <= 0 && ymax >= 0;
    const hasYAxis = xmin <= 0 && xmax >= 0;
    const axY = hasXAxis ? 0 : ymin;
    const axX = hasYAxis ? 0 : xmin;
    const axYStr = hasXAxis ? '0' : 'ymin';
    const axXStr = hasYAxis ? '0' : 'xmin';
    if (!g.hideAxes) {
      lines.push(`\\draw[-Stealth, line width=0.7pt] (xmin,${axYStr}) -- (xmax,${axYStr}) node[below]{$${xAxisLbl}$};`);
      lines.push(`\\draw[-Stealth, line width=0.7pt] (${axXStr},ymin) -- (${axXStr},ymax) node[below left]{$${yAxisLbl}$};`);
      if (hasXAxis && hasYAxis) {
        lines.push('\\path (0,0) node[below left]{$O$};');
      }
    }

    if (guideSegs.length) {
      lines.push(`\\draw[dashed, line width=0.4pt] ${guideSegs.join(' ')};`);
    }

    // LAYER 3: Scoped Clip — Asymptotes FIRST (dashed 0.6pt), THEN Inequality Boundaries & Curves (0.6pt smooth samples=150)
    const asymEqNodes = [];
    const hasScopedContent = asymEntries.length > 0 || fnEntries.length > 0 || ineqEntries.length > 0;
    if (hasScopedContent) {
      lines.push('\\begin{scope}');
      lines.push('\\clip (xmin,ymin) rectangle (xmax,ymax);');

      // Asymptotes (Rule 4.7: AFTER \clip, BEFORE curves!)
      if (asymEntries.length) {
        const asymPaths = [];
        const evalClosestFn = (xv) => {
          let bestY = NaN, bestDist = Infinity;
          for (const fe of fnEntries) {
            if (fe.kind !== 'explicit' || !fe.ev) continue;
            const yv = fe.ev(xv);
            if (Number.isFinite(yv) && yv >= ymin && yv <= ymax && Math.abs(yv) < bestDist) {
              bestDist = Math.abs(yv); bestY = yv;
            }
          }
          return bestY;
        };
        for (const asy of asymEntries) {
          const a0 = asy.a;
          if (a0.k === 'v') {
            const xs = fmtNum(a0.x, 3);
            const xLblTex = snapCleanRationalTex(a0.x, useComma);
            const xSide = (xmax - a0.x) * cmPerX < 1.1 ? 'below left' : 'below right';
            asymPaths.push(`(${xs},ymin) -- (${xs},ymax)`);
            pushXLabelUniq(a0.x, xSide, xLblTex, 2);
            if (g.asymptoteEqs) {
              const ly = ymax - 0.11 * ySpan;
              // Pick the empty side of x = c near top of frame (away from curve!)
              const yL = evalClosestFn(a0.x - 0.08 * xSpan);
              const yR = evalClosestFn(a0.x + 0.08 * xSpan);
              const distL = Number.isFinite(yL) ? Math.abs(yL - ly) : 99;
              const distR = Number.isFinite(yR) ? Math.abs(yR - ly) : 99;
              const side = (distL > distR && (a0.x - xmin) * cmPerX > 1.4) ? 'left' : 'right';
              asymEqNodes.push({ x: a0.x, y: ly, side, tex: `x=${xLblTex}` });
            }
          } else if (a0.k === 'h') {
            const ys = fmtNum(a0.y, 3);
            const yLblTex = snapCleanRationalTex(a0.y, useComma);
            asymPaths.push(`(xmin,${ys}) -- (xmax,${ys})`);
            pushYLabelUniq(a0.y, 'above left', yLblTex, 2);
            if (g.asymptoteEqs) {
              const lx = xmax - 0.16 * xSpan;
              const yCurve = evalClosestFn(lx);
              // Place y = d on the OPPOSITE side from the approaching curve!
              const side = (Number.isFinite(yCurve) && yCurve > a0.y) ? 'below' : 'above';
              asymEqNodes.push({ x: lx, y: a0.y, side, tex: `y=${yLblTex}` });
            }
          } else if (a0.k === 's') {
            const yL = a0.a * xmin + a0.b;
            const yR = a0.a * xmax + a0.b;
            asymPaths.push(`(xmin,${fmtNum(yL, 3)}) -- (xmax,${fmtNum(yR, 3)})`);
            if (g.asymptoteEqs) {
              const mx = xmax - 0.24 * xSpan;
              const my = a0.a * mx + a0.b;
              if (my >= ymin + 0.1 * ySpan && my <= ymax - 0.1 * ySpan) {
                const yCurve = evalClosestFn(mx);
                const side = (Number.isFinite(yCurve) && yCurve > my) ? 'below right' : 'above left';
                const aS = Math.abs(a0.a - 1) < 1e-6 ? '' : (Math.abs(a0.a + 1) < 1e-6 ? '-' : formatMathNumLabel(a0.a, useComma, 2));
                const bPart = Math.abs(a0.b) < 1e-6 ? '' : (a0.b > 0 ? `+${formatMathNumLabel(a0.b, useComma, 2)}` : `-${formatMathNumLabel(Math.abs(a0.b), useComma, 2)}`);
                asymEqNodes.push({ x: mx, y: my, side, tex: `y=${aS}x${bPart}` });
              }
            }
          }
        }
        if (asymPaths.length) {
          lines.push(`\\draw[dashed, line width=0.6pt] ${asymPaths.join(' ')};`);
        }
      }

      // Inequality boundary lines/curves
      for (const ie of ineqEntries) {
        const dashOpt = ie.strict ? ', dashed' : '';
        if (ie.kind === 'linear' && ie.bSeg) {
          lines.push(`\\draw[line width=0.6pt${dashOpt}] (${fmtNum(ie.bSeg[0].x, 3)},${fmtNum(ie.bSeg[0].y, 3)}) -- (${fmtNum(ie.bSeg[1].x, 3)},${fmtNum(ie.bSeg[1].y, 3)});`);
        } else if (ie.kind === 'fn') {
          for (const [bA, bB] of ie.branches) {
            lines.push(`\\draw[line width=0.6pt${dashOpt}, smooth, samples=${o.samples}, domain=${fmtNum(bA, 3)}:${fmtNum(bB, 3)}] plot (\\x,{${ie.pgfBody}});`);
          }
        }
      }

      // Function curves
      const eqLabelNodes = [];
      for (const fe of fnEntries) {
        const colOpt = (o.useColors && colorMap.has(fe.idx)) ? `, ${colorMap.get(fe.idx)}` : '';
        const dashOpt = fe.fnObj.dashStyle === 'dot' ? ', dotted' : (fe.fnObj.dashed ? ', dashed' : '');
        const opOpt = (fe.fnObj.opacity != null && fe.fnObj.opacity < 0.99) ? `, opacity=${fmtNum(fe.fnObj.opacity, 2)}` : '';

        if (fe.kind === 'vertical') {
          const xs = fmtNum(fe.vx, 3);
          lines.push(`\\draw[line width=0.6pt${dashOpt}${colOpt}${opOpt}] (${xs},ymin) -- (${xs},ymax);`);
          continue;
        }
        if (fe.kind === 'implicit') {
          const normImp = normalizeGraphInputExpr(fe.rawExpr);
          // 1. Exact circle: (x-a)^2 + (y-b)^2 = r^2
          const cM = /^\s*(?:\(\s*x\s*([+-]\s*[\d.]+)\s*\)|x)\s*\^\s*2\s*\+\s*(?:\(\s*y\s*([+-]\s*[\d.]+)\s*\)|y)\s*\^\s*2\s*=\s*([\d.]+)\s*$/i.exec(normImp);
          if (cM) {
            const cx = cM[1] ? -Number(cM[1].replace(/\s+/g, '')) : 0;
            const cy = cM[2] ? -Number(cM[2].replace(/\s+/g, '')) : 0;
            const rad = Math.sqrt(Math.max(0, Number(cM[3])));
            if (rad > 0) {
              lines.push(`\\draw[line width=0.6pt${dashOpt}${colOpt}${opOpt}] (${fmtNum(cx, 3)},${fmtNum(cy, 3)}) circle[radius=${fmtNum(rad, 3)}];`);
              continue;
            }
          }
          // 2. Exact ellipse: (x-h)^2/A + (y-k)^2/B = 1
          const eM = /^\s*(?:\(\s*x\s*([+-]\s*[\d.]+)\s*\)|x)\s*\^\s*2\s*\/\s*([\d.]+)\s*\+\s*(?:\(\s*y\s*([+-]\s*[\d.]+)\s*\)|y)\s*\^\s*2\s*\/\s*([\d.]+)\s*=\s*1\s*$/i.exec(normImp);
          if (eM) {
            const cx = eM[1] ? -Number(eM[1].replace(/\s+/g, '')) : 0;
            const rx = Math.sqrt(Math.max(0, Number(eM[2])));
            const cy = eM[3] ? -Number(eM[3].replace(/\s+/g, '')) : 0;
            const ry = Math.sqrt(Math.max(0, Number(eM[4])));
            if (rx > 0 && ry > 0) {
              lines.push(`\\draw[line width=0.6pt${dashOpt}${colOpt}${opOpt}] (${fmtNum(cx, 3)},${fmtNum(cy, 3)}) ellipse (${fmtNum(rx, 3)} and ${fmtNum(ry, 3)});`);
              continue;
            }
          }
          // 3. General implicit curve via marching squares contour polylines
          const contours = traceImplicitContours(fe.rawExpr, xmin, xmax, ymin, ymax);
          for (const chain of contours) {
            const stepDec = Math.max(1, Math.floor(chain.length / 80));
            const sampled = chain.filter((_, k) => k === 0 || k === chain.length - 1 || k % stepDec === 0);
            const coords = sampled.map((p) => `(${fmtNum(p.x, 3)},${fmtNum(p.y, 3)})`).join(' ');
            lines.push(`\\draw[line width=0.6pt${dashOpt}${colOpt}${opOpt}] plot[smooth] coordinates {${coords}};`);
          }
          continue;
        }

        const markPost = `postaction={decoration={markings, mark=at position 0.8 with {\\node[transform shape, sloped, above left]{$${fe.eqTex}$};}}, decorate}`;
        if (!o.showEqLabels && !fe.fnObj.hideLabel) {
          // Rule 4.7: curve equation label provided as comment so teacher can uncomment anytime
          lines.push(`% ${markPost}`);
        }
        if (fe.hasYLim) {
          lines.push('\\begin{scope}');
          lines.push(`\\clip (${fmtNum(fe.effXmin, 3)},${fmtNum(fe.effYmin, 3)}) rectangle (${fmtNum(fe.effXmax, 3)},${fmtNum(fe.effYmax, 3)});`);
        }
        fe.branches.forEach(([bA, bB]) => {
          lines.push(`\\draw[line width=0.6pt${dashOpt}${colOpt}${opOpt}, smooth, samples=${o.samples}, domain=${fmtNum(bA, 3)}:${fmtNum(bB, 3)}] plot (\\x,{${fe.pgfName}(\\x)});`);
        });
        if (fe.hasYLim) {
          lines.push('\\end{scope}');
        }
        if (o.showEqLabels && !fe.fnObj.hideLabel && fe.branches.length) {
          let bestPt = null;
          for (let bi = fe.branches.length - 1; bi >= 0 && !bestPt; bi--) {
            const [bA, bB] = fe.branches[bi];
            for (const frac of [0.78, 0.72, 0.65, 0.35, 0.5, 0.25, 0.85]) {
              const cx = bA + (bB - bA) * frac;
              const cy = fe.ev(cx);
              if (Number.isFinite(cy) && cx >= xmin + 0.1 * xSpan && cx <= xmax - 0.12 * xSpan && cy >= ymin + 0.12 * ySpan && cy <= ymax - 0.12 * ySpan) {
                const eps = Math.max(1e-3, 0.005 * xSpan);
                const dy = (fe.ev(cx + eps) - fe.ev(cx - eps)) / (2 * eps);
                const side = Number.isFinite(dy) && dy > 0.3 ? 'above left' : (Number.isFinite(dy) && dy < -0.3 ? 'above right' : 'above');
                bestPt = { x: cx, y: cy, side, eqTex: fe.eqTex, colOpt };
                break;
              }
            }
          }
          if (bestPt) eqLabelNodes.push(bestPt);
        }
      }

      lines.push('\\end{scope}');
      if (eqLabelNodes.length) {
        const eqParts = eqLabelNodes.map((n) => `(${fmtNum(n.x, 3)},${fmtNum(n.y, 3)}) node[${n.side}${n.colOpt}]{$${n.eqTex}$}`);
        lines.push(`\\path ${eqParts.join(' ')};`);
      }
      if (asymEqNodes.length) {
        const asyParts = asymEqNodes.map((n) => `(${fmtNum(n.x, 3)},${fmtNum(n.y, 3)}) node[${n.side}, fill=white, fill opacity=0.82, text opacity=1, inner sep=1pt]{$${n.tex}$}`);
        lines.push(`\\path ${asyParts.join(' ')};`);
      }
    }

    // LAYER 4: Solid Graph Dots (\fill circle (1pt)) & Vectors (Rule 4.6, Sample 3 & 6)
    if (dotCoords.length === 1) {
      lines.push(`\\fill (${fmtNum(dotCoords[0].x, 3)},${fmtNum(dotCoords[0].y, 3)}) circle (1pt);`);
    } else if (dotCoords.length > 1) {
      const pairs = dotCoords.map((d) => `${fmtNum(d.x, 3)}/${fmtNum(d.y, 3)}`).join(', ');
      lines.push(`\\foreach \\x/\\y in {${pairs}}{\\fill (\\x,\\y) circle (1pt);}`);
    }

    for (const vc of vecEntries) {
      const lblPart = vc.label ? ` node[pos=0.5, sloped, above]{$\\vec{${vc.label}}$}` : '';
      lines.push(`\\draw[-Stealth, line width=0.6pt] (${fmtNum(vc.p1.x, 3)},${fmtNum(vc.p1.y, 3)}) -- (${fmtNum(vc.p2.x, 3)},${fmtNum(vc.p2.y, 3)})${lblPart};`);
    }

    // LAYER 5: Idiomatic TikZ Axis Ticks (\foreach with physical 2pt ticks immune to x/y scaling!), Labels & Area Values
    const xTicksLabeled = []; // { valStr, texStr, simple }
    const xTicksBare = [];    // valStr (tick line only, label handled in \path or omitted near O)
    const yTicksLabeled = [];
    const yTicksBare = [];

    const hasAxisDotAt = (ax, ay) => dotCoords.some((d) => Math.hypot((d.x - ax) * cmPerX, (d.y - ay) * cmPerY) < 0.14);

    if (o.showTicks && !g.hideAxes) {
      const sx = g.stepX && Number(g.stepX) > 0 ? Number(g.stepX) : niceGraphTickStep(xSpan, 7);
      const sy = g.stepY && Number(g.stepY) > 0 ? Number(g.stepY) : niceGraphTickStep(ySpan, 7);
      if (xSpan / sx <= 30) {
        for (let xv = Math.ceil((xmin + 0.35 * sx) / sx) * sx; xv <= xmax - 0.55 * sx; xv += sx) {
          if (hasYAxis && Math.abs(xv) < 0.25 * sx) continue;
          if (!hasYAxis && Math.abs(xv - axX) * cmPerX < 0.45) continue;
          const xs = fmtNum(xv, 3);
          const onDot = hasAxisDotAt(xv, axY);
          const nearExisting = axisLabelsX.some((it) => {
            const minCm = /\\d?frac|\\sqrt/.test(it.tex) ? 0.74 : 0.58;
            return Math.abs(it.x - xv) * cmPerX < minCm || Math.abs(it.x - xv) < 0.36 * sx;
          });
          const nearOrigin = isTooCloseToOriginX(xv);
          if (onDot) continue; // Guide foot dot already marks this exact axis point cleanly
          if (!nearExisting && !nearOrigin) {
            const texLbl = formatMathNumLabel(xv, useComma, 3);
            xTicksLabeled.push({ valStr: xs, texStr: texLbl, simple: texLbl === xs });
          } else {
            xTicksBare.push(xs);
          }
        }
      }
      if (ySpan / sy <= 30) {
        for (let yv = Math.ceil((ymin + 0.35 * sy) / sy) * sy; yv <= ymax - 0.55 * sy; yv += sy) {
          if (hasXAxis && Math.abs(yv) < 0.25 * sy) continue;
          if (!hasXAxis && Math.abs(yv - axY) * cmPerY < 0.45) continue;
          const ys = fmtNum(yv, 3);
          const onDot = hasAxisDotAt(axX, yv);
          const nearExisting = axisLabelsY.some((it) => {
            const minCm = /\\d?frac/.test(it.tex) ? 0.88 : 0.56;
            return Math.abs(it.y - yv) * cmPerY < minCm || Math.abs(it.y - yv) < 0.36 * sy;
          });
          const nearOrigin = isTooCloseToOriginY(yv);
          if (onDot) continue;
          if (!nearExisting && !nearOrigin) {
            const texLbl = formatMathNumLabel(yv, useComma, 3);
            yTicksLabeled.push({ valStr: ys, texStr: texLbl, simple: texLbl === ys });
          } else {
            yTicksBare.push(ys);
          }
        }
      }
    }

    // Emit ultra-clean idiomatic TikZ \foreach axis ticks (anchor=north/east stays 100% R12/MEA-v5 compliant!)
    const emitAxisTicks = (labeled, bare, isX) => {
      const anchorOpt = isX ? 'anchor=north' : 'anchor=east';
      const segFor = (v) => {
        if (isX) return hasXAxis ? `(${v},2pt) -- (${v},-2pt)` : `([yshift=2pt]${v},${axYStr}) -- ([yshift=-2pt]${v},${axYStr})`;
        return hasYAxis ? `(2pt,${v}) -- (-2pt,${v})` : `([xshift=2pt]${axXStr},${v}) -- ([xshift=-2pt]${axXStr},${v})`;
      };
      const loopVar = isX ? '\\x' : '\\y';
      if (labeled.length === 1) {
        const it = labeled[0];
        lines.push(`\\draw[line width=0.5pt] ${segFor(it.valStr)} node[${anchorOpt}]{$${it.texStr}$};`);
      } else if (labeled.length > 1) {
        if (labeled.every((it) => it.simple)) {
          lines.push(`\\foreach ${loopVar} in {${labeled.map((it) => it.valStr).join(',')}}{\\draw[line width=0.5pt] ${segFor(loopVar)} node[${anchorOpt}]{$${loopVar}$};}`);
        } else {
          const pairs = labeled.map((it) => `${it.valStr}/{${it.texStr}}`).join(', ');
          lines.push(`\\foreach ${loopVar}/\\lbl in {${pairs}}{\\draw[line width=0.5pt] ${segFor(loopVar)} node[${anchorOpt}]{$\\lbl$};}`);
        }
      }
      if (bare.length === 1) {
        lines.push(`\\draw[line width=0.5pt] ${segFor(bare[0])};`);
      } else if (bare.length > 1) {
        lines.push(`\\foreach ${loopVar} in {${bare.join(',')}}{\\draw[line width=0.5pt] ${segFor(loopVar)};}`);
      }
    };
    emitAxisTicks(xTicksLabeled, xTicksBare, true);
    emitAxisTicks(yTicksLabeled, yTicksBare, false);

    // Special axis coordinate labels (guide feet, asymptote intercepts, integral bounds)
    const axisNodeParts = [];
    axisLabelsX.sort((a, b) => a.x - b.x);
    axisLabelsY.sort((a, b) => a.y - b.y);
    for (const lx of axisLabelsX) {
      axisNodeParts.push(`(${fmtNum(lx.x, 3)},0) node[${lx.side}]{$${lx.tex}$}`);
    }
    for (const ly of axisLabelsY) {
      axisNodeParts.push(`(0,${fmtNum(ly.y, 3)}) node[${ly.side}]{$${ly.tex}$}`);
    }
    if (axisNodeParts.length) {
      lines.push(`\\path ${axisNodeParts.join(' ')};`);
    }

    // Point name / coordinate labels (smartly shifted away from axes & guides)
    const ptNodeParts = [];
    for (const pe of ptEntries) {
      if (pe.hideLabel || (!pe.label && !pe.coords)) continue;
      if (pe.x < xmin - 1e-3 || pe.x > xmax + 1e-3 || pe.y < ymin - 1e-3 || pe.y > ymax + 1e-3) continue;
      const txt = pe.coords
        ? `${pe.label ? pe.label : ''}(${pe.xTex};\\,${pe.yTex})`
        : pe.label;
      const deg = (pe.x >= 0 && pe.y >= 0) ? 45 : (pe.x < 0 && pe.y >= 0 ? 135 : (pe.x < 0 && pe.y < 0 ? 225 : 315));
      const radPt = pe.coords ? 12 : 9;
      ptNodeParts.push(`(${fmtNum(pe.x, 3)},${fmtNum(pe.y, 3)}) node[shift={(${deg}:${radPt}pt)}]{$${txt}$}`);
    }
    if (ptNodeParts.length) {
      lines.push(`\\path ${ptNodeParts.join(' ')};`);
    }

    // Optional integral area value labels ($S \approx ...$) placed at the widest unobstructed interior spot!
    if (g.areaValues !== false && areaEntries.length) {
      // Build list of occupied label anchor boxes in physical cm (origin, axis labels, ticks, points)
      const busyPtsCm = [];
      if (hasOrigin) busyPtsCm.push({ x: -0.35, y: -0.32, rx: 0.55, ry: 0.42 });
      for (const lx of axisLabelsX) busyPtsCm.push({ x: lx.x * cmPerX, y: (lx.side === 'above' ? 0.36 : -0.36), rx: 0.72, ry: 0.42 });
      for (const tx of xTicksLabeled) busyPtsCm.push({ x: Number(tx.valStr) * cmPerX, y: -0.36, rx: 0.62, ry: 0.40 });
      for (const ly of axisLabelsY) busyPtsCm.push({ x: (ly.side === 'right' ? 0.68 : -0.68), y: ly.y * cmPerY, rx: 0.92, ry: 0.48 });
      for (const ty of yTicksLabeled) busyPtsCm.push({ x: -0.58, y: Number(ty.valStr) * cmPerY, rx: 0.70, ry: 0.42 });
      for (const pe of ptEntries) busyPtsCm.push({ x: pe.x * cmPerX, y: pe.y * cmPerY, rx: 0.55, ry: 0.45 });

      const areaNodes = [];
      for (const ae of areaEntries) {
        if (!Number.isFinite(ae.areaVal)) continue;
        let best = { x: ae.centroid.x, y: ae.centroid.y, score: -1e9 };
        for (let fi = 1; fi <= 15; fi++) {
          const cx = ae.a + ((ae.b - ae.a) * (0.12 + 0.76 * (fi / 16)));
          const y1 = ae.fe1.ev(cx);
          const y2 = ae.fe2 ? ae.fe2.ev(cx) : 0;
          if (!Number.isFinite(y1) || !Number.isFinite(y2)) continue;
          const lo = Math.max(ymin + 0.08 * ySpan, Math.min(y1, y2));
          const hi = Math.min(ymax - 0.08 * ySpan, Math.max(y1, y2));
          const gapCm = (hi - lo) * cmPerY;
          if (gapCm < 0.30) continue;
          for (const vr of [0.26, 0.38, 0.5, 0.62, 0.74]) {
            const cy = lo + (hi - lo) * vr;
            const pxCm = cx * cmPerX, pyCm = cy * cmPerY;
            let minBusyNorm = 99;
            for (const bp of busyPtsCm) {
              const dNorm = Math.hypot((pxCm - bp.x) / bp.rx, (pyCm - bp.y) / bp.ry);
              if (dNorm < minBusyNorm) minBusyNorm = dNorm;
            }
            // Heavy penalty if overlapping any existing label box (dNorm < 1.05)!
            const overlapPen = minBusyNorm < 1.05 ? (1.05 - minBusyNorm) * 6.0 : 0;
            const axisPen = (Math.abs(pyCm) < 0.28 ? 0.55 : 0) + (Math.abs(pxCm) < 0.35 ? 0.3 : 0);
            const wallClearCm = Math.min(cy - lo, hi - cy) * cmPerY;
            const score = Math.min(minBusyNorm, 1.8) * 2.5 + Math.min(wallClearCm, 0.7) * 1.4 - overlapPen - axisPen;
            if (score > best.score) best = { x: cx, y: cy, score };
          }
        }
        if (best.x >= xmin && best.x <= xmax && best.y >= ymin && best.y <= ymax) {
          areaNodes.push(`(${fmtNum(best.x, 3)},${fmtNum(best.y, 3)}) node[fill=white, fill opacity=0.85, text opacity=1, inner sep=1pt]{$S\\approx ${formatMathNumLabel(ae.areaVal, useComma, 3)}$}`);
        }
      }
      if (areaNodes.length) lines.push(`\\path ${areaNodes.join(' ')};`);
    }

    lines.push('\\end{tikzpicture}');
    const code = lines.filter((l) => l.trim().length > 0).join('\n');
    const validation = validateTikz(code);
    return {
      code,
      stats: {
        fns: fnEntries.length,
        points: ptEntries.length,
        areas: areaEntries.length,
        asymptotes: asymEntries.length,
        scale: xscaleVal ? `${xscaleVal}/${yscaleVal}` : (scaleVal || 1),
        engine: 'tikz'
      },
      validation
    };
  }

  // ============================================================================
  // 6C. TIKZ-TO-MINNOTE GRAPH PARSER (Bidirectional Round-Trip: TikZ -> Graph!)
  // ============================================================================
  const TIKZ_NAMED_COLORS = {
    red: '#dc2626', blue: '#2563eb', green: '#16a34a', orange: '#ea580c',
    purple: '#7c3aed', violet: '#7c3aed', magenta: '#db2777', cyan: '#0891b2',
    teal: '#0d9488', brown: '#92400e', olive: '#65a30d', pink: '#ec4899',
    yellow: '#ca8a04', black: '#0f172a', gray: '#64748b', darkgray: '#334155'
  };
  const GRAPH_IMPORT_PALETTE = ['#2563eb', '#dc2626', '#16a34a', '#7c3aed', '#ea580c', '#0891b2', '#db2777'];

  function resolveTikzColor(token, colorDefs) {
    const t = String(token || '').trim();
    if (!t) return null;
    if (colorDefs && colorDefs.has(t)) return colorDefs.get(t);
    const base = t.split('!')[0].trim().toLowerCase();
    if (colorDefs && colorDefs.has(base)) return colorDefs.get(base);
    if (TIKZ_NAMED_COLORS[base]) return TIKZ_NAMED_COLORS[base];
    return null;
  }

  function findMatchingDelim(str, openIdx, openCh, closeCh) {
    let depth = 0;
    for (let i = openIdx; i < str.length; i++) {
      if (str[i] === '\\' && i + 1 < str.length) { i++; continue; }
      if (str[i] === openCh) depth++;
      else if (str[i] === closeCh) {
        depth--;
        if (depth === 0) return i;
      }
    }
    return -1;
  }

  function splitTopLevelCommas(str, sep) {
    const chSep = sep || ',';
    const out = [];
    let cur = '', d1 = 0, d2 = 0, d3 = 0;
    for (let i = 0; i < str.length; i++) {
      const ch = str[i];
      if (ch === '\\' && i + 1 < str.length) { cur += ch + str[++i]; continue; }
      if (ch === '{') d1++; else if (ch === '}') d1--;
      else if (ch === '[') d2++; else if (ch === ']') d2--;
      else if (ch === '(') d3++; else if (ch === ')') d3--;
      if (ch === chSep && d1 === 0 && d2 === 0 && d3 === 0) {
        out.push(cur.trim());
        cur = '';
      } else {
        cur += ch;
      }
    }
    if (cur.trim()) out.push(cur.trim());
    return out;
  }

  function parseKvOptions(optStr) {
    const map = new Map();
    const flags = [];
    for (const part of splitTopLevelCommas(optStr || '', ',')) {
      if (!part) continue;
      let eq = -1, d1 = 0, d2 = 0, d3 = 0;
      for (let i = 0; i < part.length; i++) {
        const ch = part[i];
        if (ch === '{') d1++; else if (ch === '}') d1--;
        else if (ch === '[') d2++; else if (ch === ']') d2--;
        else if (ch === '(') d3++; else if (ch === ')') d3--;
        else if (ch === '=' && d1 === 0 && d2 === 0 && d3 === 0) { eq = i; break; }
      }
      if (eq >= 0) {
        const k = part.slice(0, eq).trim();
        let v = part.slice(eq + 1).trim();
        if (v.startsWith('{') && v.endsWith('}') && findMatchingDelim(v, 0, '{', '}') === v.length - 1) {
          v = v.slice(1, -1).trim();
        }
        map.set(k, v);
      } else {
        flags.push(part);
        map.set(part, '');
      }
    }
    return { map, flags };
  }

  function pgfExprToMinNoteExpr(rawPgf, fnDefs, scalarMap) {
    let s = String(rawPgf || '').trim();
    if (!s) return '';
    // Strip outer braces { ... }
    while (s.startsWith('{') && s.endsWith('}') && findMatchingDelim(s, 0, '{', '}') === s.length - 1) {
      s = s.slice(1, -1).trim();
    }
    // Replace \x with x
    s = s.replace(/\\x\b/g, 'x');
    // Substitute user-declared functions f(arg) recursively (up to 3 passes)
    if (fnDefs && fnDefs.size) {
      for (let pass = 0; pass < 3; pass++) {
        let changed = false;
        for (const [fname, fbody] of fnDefs.entries()) {
          const re = new RegExp(`\\b${fname}\\s*\\(`, 'g');
          let m;
          while ((m = re.exec(s)) !== null) {
            const openP = m.index + m[0].length - 1;
            const closeP = findMatchingDelim(s, openP, '(', ')');
            if (closeP < 0) break;
            const argStr = s.slice(openP + 1, closeP).trim();
            const subBody = fbody.replace(/\\x\b/g, 'x').replace(/\bx\b/g, argStr === 'x' ? 'x' : `(${argStr})`);
            s = s.slice(0, m.index) + `(${subBody})` + s.slice(closeP + 1);
            changed = true;
            break;
          }
          if (changed) break;
        }
        if (!changed) break;
      }
    }
    // Substitute scalar constants (except reserved math names)
    if (scalarMap && scalarMap.size) {
      for (const [k, v] of scalarMap.entries()) {
        if (!/^[a-zA-Z][a-zA-Z0-9_]*$/.test(k) || PGF_RESERVED_FN_NAMES.has(k.toLowerCase())) continue;
        s = s.replace(new RegExp(`\\b${k}\\b`, 'g'), String(v));
      }
    }
    // Unwrap PGF-specific constructs back to clean MinNote syntax (balanced-paren aware for nested exprs like sin(x^2)!):
    const stripOuterParens = (txt) => {
      let t = String(txt || '').trim();
      while (t.startsWith('(') && t.endsWith(')') && findMatchingDelim(t, 0, '(', ')') === t.length - 1) {
        t = t.slice(1, -1).trim();
      }
      return t;
    };

    // 1. cbrt: (sign(U)*pow(abs(U),1/3)) -> cbrt(U) (handles nested parens inside U!)
    for (let guard = 0; guard < 12; guard++) {
      const m = /\(?\s*sign\s*\(/.exec(s);
      if (!m) break;
      const signOpen = m.index + m[0].length - 1;
      const signClose = findMatchingDelim(s, signOpen, '(', ')');
      if (signClose < 0) break;
      const u = s.slice(signOpen + 1, signClose).trim();
      const afterSign = s.slice(signClose + 1);
      const powM = /^\s*\*\s*pow\s*\(/.exec(afterSign);
      if (!powM) break;
      const powOpen = signClose + 1 + powM[0].length - 1;
      const powClose = findMatchingDelim(s, powOpen, '(', ')');
      if (powClose < 0) break;
      const powArgs = splitTopLevelCommas(s.slice(powOpen + 1, powClose), ',');
      if (powArgs.length !== 2 || !/^1\s*\/\s*3$/.test(powArgs[1].trim())) break;
      let endIdx = powClose + 1;
      let startIdx = m.index;
      if (s[startIdx] === '(' && s[endIdx] === ')') endIdx++;
      else if (s[startIdx] === '(') startIdx++;
      s = s.slice(0, startIdx) + `cbrt(${stripOuterParens(u)})` + s.slice(endIdx);
    }

    // 2. log_b: (ln(U)/ln(base)) -> log_b(U) (handles nested parens inside U!)
    for (let guard = 0; guard < 12; guard++) {
      const m = /\(?\s*ln\s*\(/.exec(s);
      if (!m) break;
      let matched = false;
      const lnRe = /\bln\s*\(/g;
      let lm;
      while ((lm = lnRe.exec(s)) !== null) {
        const uOpen = lm.index + lm[0].length - 1;
        const uClose = findMatchingDelim(s, uOpen, '(', ')');
        if (uClose < 0) continue;
        const tail = s.slice(uClose + 1);
        const denM = /^\s*\/\s*ln\s*\(\s*([0-9]+(?:\.[0-9]+)?)\s*\)/.exec(tail);
        if (!denM) continue;
        const u = s.slice(uOpen + 1, uClose).trim();
        let stIdx = lm.index, enIdx = uClose + 1 + denM[0].length;
        if (stIdx > 0 && s[stIdx - 1] === '(' && s[enIdx] === ')') { stIdx--; enIdx++; }
        s = s.slice(0, stIdx) + `log_${denM[1]}(${stripOuterParens(u)})` + s.slice(enIdx);
        matched = true;
        break;
      }
      if (!matched) break;
    }

    // 3. log10(U) -> log(U)
    s = s.replace(/\blog10\s*\(/g, 'log(');

    // 4. rad(asin(U)) / rad(acos(U)) / rad(atan(U)) -> arcsin(U) / arccos(U) / arctan(U) (balanced!)
    for (let guard = 0; guard < 12; guard++) {
      const m = /\brad\s*\(\s*(asin|acos|atan)\s*\(/.exec(s);
      if (!m) break;
      const radOpen = s.indexOf('(', m.index);
      const radClose = findMatchingDelim(s, radOpen, '(', ')');
      const fnOpen = m.index + m[0].length - 1;
      const fnClose = findMatchingDelim(s, fnOpen, '(', ')');
      if (radClose < 0 || fnClose < 0) break;
      const innerU = s.slice(fnOpen + 1, fnClose).trim();
      const mapInv = { asin: 'arcsin', acos: 'arccos', atan: 'arctan' }[m[1]];
      s = s.slice(0, m.index) + `${mapInv}(${stripOuterParens(innerU)})` + s.slice(radClose + 1);
    }

    // 5. PGFPlots deg(U) & TikZ radian suffix `(U) r` / `U r` inside trig calls (balanced!)
    for (let guard = 0; guard < 24; guard++) {
      const trigRe = /\b(sin|cos|tan|cot|sec|csc)\s*\(/g;
      let tm, changed = false;
      while ((tm = trigRe.exec(s)) !== null) {
        const openP = tm.index + tm[0].length - 1;
        const closeP = findMatchingDelim(s, openP, '(', ')');
        if (closeP < 0) continue;
        const inner = s.slice(openP + 1, closeP).trim();
        let nextInner = null;
        if (/^deg\s*\(/.test(inner)) {
          const dOpen = inner.indexOf('(');
          const dClose = findMatchingDelim(inner, dOpen, '(', ')');
          if (dClose === inner.length - 1) nextInner = stripOuterParens(inner.slice(dOpen + 1, dClose));
        } else if (/\s+r$/.test(inner)) {
          nextInner = stripOuterParens(inner.replace(/\s+r$/, '').trim());
        }
        if (nextInner !== null) {
          s = s.slice(0, openP + 1) + nextInner + s.slice(closeP);
          changed = true;
          break;
        }
      }
      if (!changed) break;
    }

    // 6. cot: (1/tan(U)) -> cot(U) (balanced!)
    for (let guard = 0; guard < 12; guard++) {
      const m = /\(\s*1\s*\/\s*tan\s*\(/.exec(s);
      if (!m) break;
      const outerClose = findMatchingDelim(s, m.index, '(', ')');
      const tanOpen = m.index + m[0].length - 1;
      const tanClose = findMatchingDelim(s, tanOpen, '(', ')');
      if (outerClose < 0 || tanClose < 0 || s.slice(tanClose + 1, outerClose).trim() !== '') break;
      const innerU = s.slice(tanOpen + 1, tanClose).trim();
      s = s.slice(0, m.index) + `cot(${stripOuterParens(innerU)})` + s.slice(outerClose + 1);
    }

    // 7. pow(a, b) -> (a)^(b) (balanced!)
    for (let guard = 0; guard < 12; guard++) {
      const m = /\bpow\s*\(/.exec(s);
      if (!m) break;
      const openP = m.index + m[0].length - 1;
      const closeP = findMatchingDelim(s, openP, '(', ')');
      if (closeP < 0) break;
      const args = splitTopLevelCommas(s.slice(openP + 1, closeP), ',');
      if (args.length !== 2) break;
      s = s.slice(0, m.index) + `(${args[0]})^(${args[1]})` + s.slice(closeP + 1);
    }

    // 8. Clean redundant parentheses around bare x before ^ : (x)^2 -> x^2
    s = s.replace(/\(\s*x\s*\)\s*\^/g, 'x^');
    // 9. Clean outer parens if wrapping entire expr
    s = stripOuterParens(s);
    // 10. Light readability formatting: 3*x -> 3x (keep * between numbers or before parens/fn)
    s = s.replace(/(\d)\*x\b/g, '$1x');
    s = s.replace(/\s+/g, ' ').trim();
    return s;
  }

  function latexMathToMinNoteExpr(rawTex) {
    let s = String(rawTex || '').trim();
    s = s.replace(/^\$+|\$+$/g, '').trim();
    s = s.replace(/\\left|\\right|\\,|\\;|\\!/g, '');
    s = s.replace(/\{,\}/g, '.');
    // Convert \dfrac{a}{b} / \frac{a}{b}
    let guard = 0;
    while (/\\d?frac\s*\{/.test(s) && guard++ < 8) {
      const m = /\\d?frac\s*\{/.exec(s);
      const aOpen = m.index + m[0].length - 1;
      const aClose = findMatchingDelim(s, aOpen, '{', '}');
      if (aClose < 0) break;
      const bOpen = s.indexOf('{', aClose + 1);
      if (bOpen < 0) break;
      const bClose = findMatchingDelim(s, bOpen, '{', '}');
      if (bClose < 0) break;
      const num = s.slice(aOpen + 1, aClose).trim();
      const den = s.slice(bOpen + 1, bClose).trim();
      const nWrap = /[+-]/.test(num) ? `(${num})` : num;
      const dWrap = /[+-/*]/.test(den) ? `(${den})` : den;
      s = s.slice(0, m.index) + `${nWrap}/${dWrap}` + s.slice(bClose + 1);
    }
    s = s.replace(/\\sqrt\[3\]\{([^}]+)\}/g, 'cbrt($1)');
    s = s.replace(/\\sqrt\{([^}]+)\}/g, 'sqrt($1)');
    s = s.replace(/\\pi\b/g, 'pi');
    s = s.replace(/\\cdot/g, '*');
    s = s.replace(/\u2212/g, '-');
    return s.trim();
  }

  function isGraphTikz(rawCode) {
    const src = String(rawCode || '').trim();
    if (!src) return false;
    // Strip comment lines
    const uncommented = src.split(/\r?\n/).filter((l) => !l.trim().startsWith('%')).join('\n');
    if (/\\begin\s*\{(axis|semilogxaxis|semilogyaxis|loglogaxis)\}/i.test(uncommented)) return true;
    if (/\\addplot\b/.test(uncommented)) return true;
    if (/\bplot\s*(?:\[[^\]]*\])?\s*\(\s*\\x\s*,/.test(uncommented)) return true;
    if (/declare\s+function\s*=\s*\{[^}]*[a-zA-Z]+\s*\(\s*\\x\s*\)\s*=/.test(uncommented)) return true;
    // Coordinate plane graph with implicit curves (circle/ellipse/vertical line) or linear inequalities
    if (/declare\s+function\s*=\s*\{[^}]*\bxmin\s*=[^}]*\bxmax\s*=[^}]*\bymin\s*=[^}]*\bymax\s*=/i.test(uncommented)) return true;
    if (/\(\s*xmin\s*,\s*0\s*\)\s*--\s*\(\s*xmax\s*,\s*0\s*\)/.test(uncommented) && /\(\s*0\s*,\s*ymin\s*\)\s*--\s*\(\s*0\s*,\s*ymax\s*\)/.test(uncommented)) return true;
    return false;
  }

  function parseTikzToGraph(rawCode) {
    const raw = String(rawCode || '').trim();
    if (!isGraphTikz(raw)) return null;

    // Remove pure comment lines (keep inline code intact)
    const noComments = raw.split(/\r?\n/).map((line) => {
      let out = '';
      for (let i = 0; i < line.length; i++) {
        if (line[i] === '\\' && i + 1 < line.length) { out += line[i] + line[++i]; continue; }
        if (line[i] === '%') break;
        out += line[i];
      }
      return out;
    }).join('\n');

    const colorDefs = new Map();
    const fnDefs = new Map();     // name -> raw PGF body
    const scalarMap = new Map();  // name -> number
    const evalScalar = (expr) => {
      let s = String(expr || '').trim();
      while (s.startsWith('{') && s.endsWith('}') && findMatchingDelim(s, 0, '{', '}') === s.length - 1) {
        s = s.slice(1, -1).trim();
      }
      for (const [k, v] of scalarMap.entries()) {
        if (/^[a-zA-Z][a-zA-Z0-9_]*$/.test(k)) {
          s = s.replace(new RegExp(`\\b${k}\\b`, 'g'), `(${v})`);
        }
      }
      // Also support evaluating declared functions at numeric constants like f(2)
      for (const [fn, fb] of fnDefs.entries()) {
        const re = new RegExp(`\\b${fn}\\s*\\(([^()]+)\\)`, 'g');
        s = s.replace(re, (_, arg) => {
          const xv = evalGraphNumber(arg);
          const ev = makeGraphFnEvaluator(pgfExprToMinNoteExpr(fb, fnDefs, scalarMap));
          return (ev && Number.isFinite(xv)) ? `(${ev(xv)})` : 'NaN';
        });
      }
      return evalGraphNumber(s);
    };

    // 1. Parse \definecolor{name}{HTML|rgb|RGB}{val}
    const dcRe = /\\definecolor\s*\{([^}]+)\}\s*\{([^}]+)\}\s*\{([^}]+)\}/g;
    let dcM;
    while ((dcM = dcRe.exec(noComments)) !== null) {
      const cname = dcM[1].trim(), model = dcM[2].trim().toLowerCase(), val = dcM[3].trim();
      if (model === 'html' && /^[0-9a-f]{6}$/i.test(val)) {
        colorDefs.set(cname, '#' + val.toLowerCase());
      } else if (model === 'rgb') {
        const parts = val.split(',').map(Number);
        if (parts.length === 3 && parts.every(Number.isFinite)) {
          const mul = dcM[2].trim() === 'RGB' ? 1 : 255;
          const hx = parts.map((v) => Math.max(0, Math.min(255, Math.round(v * mul))).toString(16).padStart(2, '0')).join('');
          colorDefs.set(cname, '#' + hx);
        }
      }
    }

    // 2. Parse \begin{tikzpicture}[opts] & declare function={...}
    let scale = 1, xscale = 1, yscale = 1;
    const parseDeclareFunction = (declBody) => {
      for (const chunk of String(declBody || '').split(';')) {
        const trimmed = chunk.trim();
        if (!trimmed) continue;
        const fm = /^([a-zA-Z][a-zA-Z0-9_]*)\s*\(\s*\\x\s*\)\s*=\s*(.+)$/.exec(trimmed);
        if (fm) {
          fnDefs.set(fm[1].trim(), fm[2].trim());
          continue;
        }
        const sm = /^([a-zA-Z][a-zA-Z0-9_]*)\s*=\s*(.+)$/.exec(trimmed);
        if (sm) {
          const val = evalScalar(sm[2].trim());
          if (Number.isFinite(val)) scalarMap.set(sm[1].trim(), val);
        }
      }
    };

    const tpStart = /\\begin\s*\{tikzpicture\}\s*/.exec(noComments);
    const parseCmLen = (rawV) => {
      const s = String(rawV || '').trim();
      const cmM = /^([+-]?\d+(?:\.\d+)?)\s*cm$/i.exec(s);
      if (cmM) return Number(cmM[1]);
      const mmM = /^([+-]?\d+(?:\.\d+)?)\s*mm$/i.exec(s);
      if (mmM) return Number(mmM[1]) / 10;
      const num = Number(s);
      return Number.isFinite(num) && num > 0 ? num : NaN;
    };
    if (tpStart) {
      const idxAfter = tpStart.index + tpStart[0].length;
      if (noComments[idxAfter] === '[') {
        const closeB = findMatchingDelim(noComments, idxAfter, '[', ']');
        if (closeB > idxAfter) {
          const kv = parseKvOptions(noComments.slice(idxAfter + 1, closeB));
          if (kv.map.has('declare function')) parseDeclareFunction(kv.map.get('declare function'));
          if (kv.map.has('scale')) { const v = Number(kv.map.get('scale')); if (v > 0) scale = v; }
          if (kv.map.has('xscale')) { const v = Number(kv.map.get('xscale')); if (v > 0) xscale = v; }
          if (kv.map.has('yscale')) { const v = Number(kv.map.get('yscale')); if (v > 0) yscale = v; }
          if (kv.map.has('x')) { const v = parseCmLen(kv.map.get('x')); if (v > 0) xscale = v; }
          if (kv.map.has('y')) { const v = parseCmLen(kv.map.get('y')); if (v > 0) yscale = v; }
        }
      }
    }
    // Also support \tikzset{declare function={...}}
    const tsRe = /declare\s+function\s*=\s*\{/g;
    let tsM;
    while ((tsM = tsRe.exec(noComments)) !== null) {
      const openB = tsM.index + tsM[0].length - 1;
      const closeB = findMatchingDelim(noComments, openB, '{', '}');
      if (closeB > openB) parseDeclareFunction(noComments.slice(openB + 1, closeB));
    }

    let xmin = scalarMap.has('xmin') ? scalarMap.get('xmin') : NaN;
    let xmax = scalarMap.has('xmax') ? scalarMap.get('xmax') : NaN;
    let ymin = scalarMap.has('ymin') ? scalarMap.get('ymin') : NaN;
    let ymax = scalarMap.has('ymax') ? scalarMap.get('ymax') : NaN;
    let xName = '', yName = '';
    let grid = false, stepX, stepY, equal = false, hideCoords = false, hideAxes = false;
    let comma = /\{,\}/.test(noComments);
    let asymptotes = false, asymptoteEqs = false, areaValue = false;

    const isPgfplots = /\\begin\s*\{(axis|semilogxaxis|semilogyaxis|loglogaxis)\}/i.test(noComments);

    // 3. Parse \begin{axis}[...] if PGFPlots
    if (isPgfplots) {
      const axM = /\\begin\s*\{(?:axis|semilogxaxis|semilogyaxis|loglogaxis)\}\s*/i.exec(noComments);
      if (axM) {
        const after = axM.index + axM[0].length;
        if (noComments[after] === '[') {
          const closeB = findMatchingDelim(noComments, after, '[', ']');
          if (closeB > after) {
            const kv = parseKvOptions(noComments.slice(after + 1, closeB));
            if (kv.map.has('xmin')) xmin = evalScalar(kv.map.get('xmin'));
            if (kv.map.has('xmax')) xmax = evalScalar(kv.map.get('xmax'));
            if (kv.map.has('ymin')) ymin = evalScalar(kv.map.get('ymin'));
            if (kv.map.has('ymax')) ymax = evalScalar(kv.map.get('ymax'));
            if (kv.map.has('xlabel')) xName = kv.map.get('xlabel').replace(/^\$+|\$+$/g, '').trim();
            if (kv.map.has('ylabel')) yName = kv.map.get('ylabel').replace(/^\$+|\$+$/g, '').trim();
            if (kv.map.has('grid') && kv.map.get('grid') !== 'none') grid = true;
            if (kv.map.has('xtick distance')) { const v = evalScalar(kv.map.get('xtick distance')); if (v > 0) stepX = v; }
            if (kv.map.has('ytick distance')) { const v = evalScalar(kv.map.get('ytick distance')); if (v > 0) stepY = v; }
            if (kv.map.has('xtick') && /\\empty/.test(kv.map.get('xtick'))) hideCoords = true;
            if (kv.map.has('axis equal') || kv.map.has('axis equal image')) equal = true;
            if (kv.map.has('scale')) { const v = Number(kv.map.get('scale')); if (v > 0) scale = v; }
          }
        }
      }
    }

    // 4. Parse \clip (x0,y0) rectangle (x1,y1) for bounds fallback
    const clipM = /\\clip\s*\(\s*([^,()]+)\s*,\s*([^,()]+)\s*\)\s*rectangle\s*\(\s*([^,()]+)\s*,\s*([^,()]+)\s*\)/.exec(noComments);
    if (clipM) {
      const cx0 = evalScalar(clipM[1]), cy0 = evalScalar(clipM[2]), cx1 = evalScalar(clipM[3]), cy1 = evalScalar(clipM[4]);
      if (!Number.isFinite(xmin) && Number.isFinite(cx0)) xmin = cx0;
      if (!Number.isFinite(xmax) && Number.isFinite(cx1)) xmax = cx1;
      if (!Number.isFinite(ymin) && Number.isFinite(cy0)) ymin = cy0;
      if (!Number.isFinite(ymax) && Number.isFinite(cy1)) ymax = cy1;
    }

    // Parse grid statement
    const gridM = /\\draw\s*\[[^\]]*\]\s*\([^)]+\)\s*grid\s*(?:\[([^\]]*)\])?/.exec(noComments);
    if (gridM) {
      grid = true;
      if (gridM[1]) {
        const gkv = parseKvOptions(gridM[1]);
        if (gkv.map.has('xstep')) { const v = evalScalar(gkv.map.get('xstep')); if (v > 0) stepX = v; }
        if (gkv.map.has('ystep')) { const v = evalScalar(gkv.map.get('ystep')); if (v > 0) stepY = v; }
      }
    }

    // Helper: parse coordinate pair `(x, y)` or `(axis cs:x, y)`
    const parseCoordPair = (rawPair) => {
      const clean = String(rawPair || '').trim().replace(/^axis\s+cs\s*:\s*/i, '');
      const parts = splitTopLevelCommas(clean, ',');
      if (parts.length !== 2) return null;
      const x = evalScalar(parts[0]), y = evalScalar(parts[1]);
      return Number.isFinite(x) && Number.isFinite(y) ? { x, y } : null;
    };

    // 5. Extract axes & axis names if bounds still missing
    const axisXRe = /\\draw\s*\[[^\]]*(?:Stealth|latex|->)[^\]]*\]\s*\(\s*([^,()]+)\s*,\s*0\s*\)\s*--\s*\(\s*([^,()]+)\s*,\s*0\s*\)(?:\s*node(?:\[[^\]]*\])?\s*\{([^}]*)\})?/g;
    let axXm;
    while ((axXm = axisXRe.exec(noComments)) !== null) {
      const x0 = evalScalar(axXm[1]), x1 = evalScalar(axXm[2]);
      if (Number.isFinite(x0) && Number.isFinite(x1) && x1 > x0) {
        if (!Number.isFinite(xmin)) xmin = x0;
        if (!Number.isFinite(xmax)) xmax = x1;
        if (axXm[3] && !xName) {
          const lbl = axXm[3].replace(/^\$+|\$+$/g, '').trim();
          if (lbl && lbl !== 'x') xName = lbl;
        }
      }
    }
    const axisYRe = /\\draw\s*\[[^\]]*(?:Stealth|latex|->)[^\]]*\]\s*\(\s*0\s*,\s*([^,()]+)\s*\)\s*--\s*\(\s*0\s*,\s*([^,()]+)\s*\)(?:\s*node(?:\[[^\]]*\])?\s*\{([^}]*)\})?/g;
    let axYm;
    while ((axYm = axisYRe.exec(noComments)) !== null) {
      const y0 = evalScalar(axYm[1]), y1 = evalScalar(axYm[2]);
      if (Number.isFinite(y0) && Number.isFinite(y1) && y1 > y0) {
        if (!Number.isFinite(ymin)) ymin = y0;
        if (!Number.isFinite(ymax)) ymax = y1;
        if (axYm[3] && !yName) {
          const lbl = axYm[3].replace(/^\$+|\$+$/g, '').trim();
          if (lbl && lbl !== 'y') yName = lbl;
        }
      }
    }

    // 6. Split statements by top-level ';' (expanding \foreach for \fill dots!)
    const fnsMap = new Map(); // canonicalExprKey -> { expr, name, color, dashed, dashStyle, opacity, domains: [[a,b]] }
    const fnsList = [];
    const registerFn = (rawBody, optsInfo, domPair, explicitName) => {
      const cleanExpr = pgfExprToMinNoteExpr(rawBody, fnDefs, scalarMap);
      if (!cleanExpr) return -1;
      const canonKey = cleanExpr.replace(/\s+/g, '');
      if (fnsMap.has(canonKey)) {
        const existing = fnsMap.get(canonKey);
        if (domPair) existing.domains.push(domPair);
        if (!existing.name && explicitName) existing.name = explicitName;
        return existing.index;
      }
      let col = null;
      for (const fl of (optsInfo.flags || [])) {
        const c = resolveTikzColor(fl, colorDefs);
        if (c && c !== '#0f172a') { col = c; break; }
      }
      if (!col && optsInfo.map && optsInfo.map.has('color')) col = resolveTikzColor(optsInfo.map.get('color'), colorDefs);
      if (!col) col = GRAPH_IMPORT_PALETTE[fnsList.length % GRAPH_IMPORT_PALETTE.length];
      const dashed = !!(optsInfo.map && (optsInfo.map.has('dashed') || optsInfo.map.has('densely dashed') || optsInfo.map.has('loosely dashed')));
      const dotted = !!(optsInfo.map && (optsInfo.map.has('dotted') || optsInfo.map.has('densely dotted')));
      const opacity = optsInfo.map && optsInfo.map.has('opacity') ? Number(optsInfo.map.get('opacity')) : undefined;
      const entry = {
        index: fnsList.length,
        expr: cleanExpr,
        ...(explicitName ? { name: explicitName } : {}),
        color: col,
        ...(dashed || dotted ? { dashed: true } : {}),
        ...(dotted ? { dashStyle: 'dot' } : {}),
        ...(Number.isFinite(opacity) && opacity < 0.99 ? { opacity } : {}),
        domains: domPair ? [domPair] : []
      };
      fnsMap.set(canonKey, entry);
      fnsList.push(entry);
      return entry.index;
    };

    let ineqSeq = 0;
    const rawAreas = []; // { fnIdx, fn2Idx, a, b, fillMode }
    const rawFnIneqs = []; // { seq, canonKey, expr, less, strict, color }
    const rawPolyFills = []; // { seq, pts: [{x,y}], cx, cy }
    const rawLinBounds = []; // { p1, p2, strict }
    const rawDots = [];  // { x, y }
    const guidedPts = []; // { x, y }
    const guideFeet = []; // { x, y }
    const rawVectors = [];
    const nodeLabels = []; // { x, y, text, raw }
    const namedPaths = new Map(); // pgfplots name path -> { fnIdx, isZero }

    const parseDomain = (domStr) => {
      if (!domStr) return null;
      const p = String(domStr).split(':');
      if (p.length !== 2) return null;
      const a = evalScalar(p[0]), b = evalScalar(p[1]);
      return Number.isFinite(a) && Number.isFinite(b) ? [a, b] : null;
    };

    const detectFnNameFromExpr = (exprStr) => {
      const m = /^\s*\{?\s*([a-zA-Z][a-zA-Z0-9_]*)\s*\(\s*\\x\s*\)\s*\}?\s*$/.exec(String(exprStr || '').trim());
      return (m && fnDefs.has(m[1])) ? m[1] : undefined;
    };

    // Expand \foreach \x/\y in {...}{\fill (\x,\y) circle (...);}
    const feFillRe = /\\foreach\s+\\([a-zA-Z]+)\s*\/\s*\\([a-zA-Z]+)\s+in\s*\{([^}]+)\}\s*\{([^}]*\\fill[^}]*)\}/g;
    let feM;
    while ((feM = feFillRe.exec(noComments)) !== null) {
      for (const pair of feM[3].split(',')) {
        const ab = pair.trim().split('/');
        if (ab.length === 2) {
          const xv = evalScalar(ab[0]), yv = evalScalar(ab[1]);
          if (Number.isFinite(xv) && Number.isFinite(yv)) rawDots.push({ x: xv, y: yv });
        }
      }
    }

    // Strip \foreach tick-drawing loops cleanly (and infer stepX/stepY if not already set!)
    const stripForeachTicks = (srcStr) => {
      let out = srcStr;
      const feTickRe = /\\foreach\s+\\([a-zA-Z]+)(?:\s*\/\s*\\[a-zA-Z]+)?\s+in\s*\{/g;
      const spans = [];
      let m;
      while ((m = feTickRe.exec(srcStr)) !== null) {
        const vName = m[1];
        const listOpen = m.index + m[0].length - 1;
        const listClose = findMatchingDelim(srcStr, listOpen, '{', '}');
        if (listClose < 0) continue;
        const bodyOpen = srcStr.indexOf('{', listClose + 1);
        if (bodyOpen < 0) continue;
        const bodyClose = findMatchingDelim(srcStr, bodyOpen, '{', '}');
        if (bodyClose < 0) continue;
        const body = srcStr.slice(bodyOpen + 1, bodyClose);
        if (/\\draw\b[^;]*pt/.test(body)) {
          spans.push([m.index, bodyClose + 1]);
          const nums = splitTopLevelCommas(srcStr.slice(listOpen + 1, listClose), ',')
            .map((tok) => evalScalar(tok.split('/')[0]))
            .filter(Number.isFinite)
            .sort((a, b) => a - b);
          if (nums.length >= 2) {
            let minDiff = Infinity;
            for (let k = 1; k < nums.length; k++) {
              const d = nums[k] - nums[k - 1];
              if (d > 1e-4 && d < minDiff) minDiff = d;
            }
            if (Number.isFinite(minDiff) && minDiff > 0) {
              const cleanStep = Math.round(minDiff * 1000) / 1000;
              if (vName === 'x' && !stepX) stepX = cleanStep;
              if (vName === 'y' && !stepY) stepY = cleanStep;
            }
          }
        }
      }
      for (let i = spans.length - 1; i >= 0; i--) {
        out = out.slice(0, spans[i][0]) + out.slice(spans[i][1]);
      }
      return out;
    };

    // Parse standalone statements terminated by ';'
    const cleanBody = stripForeachTicks(noComments)
      .replace(/\\begin\s*\{tikzpicture\}(?:\s*\[[\s\S]*?\])?/g, '')
      .replace(/\\end\s*\{tikzpicture\}/g, '')
      .replace(/\\begin\s*\{(?:axis|semilogxaxis|semilogyaxis|loglogaxis)\}(?:\s*\[[\s\S]*?\])?/gi, '')
      .replace(/\\end\s*\{(?:axis|semilogxaxis|semilogyaxis|loglogaxis)\}/gi, '')
      .replace(/\\begin\s*\{scope\}(?:\s*\[[^\]]*\])?/g, '')
      .replace(/\\end\s*\{scope\}/g, '')
      .replace(/\\foreach\s+\\([a-zA-Z]+)\s*\/\s*\\([a-zA-Z]+)\s+in\s*\{[^}]+\}\s*\{[^}]*\}/g, '');

    const stmts = splitTopLevelCommas(cleanBody, ';');

    for (const stmt of stmts) {
      const st = stmt.trim();
      if (!st) continue;

      // A. PGFPlots \addplot[...] ...
      if (/^\\addplot\b/.test(st)) {
        let rest = st.replace(/^\\addplot\+?\s*/, '');
        let kv = { map: new Map(), flags: [] };
        if (rest[0] === '[') {
          const cb = findMatchingDelim(rest, 0, '[', ']');
          if (cb > 0) { kv = parseKvOptions(rest.slice(1, cb)); rest = rest.slice(cb + 1).trim(); }
        }
        // Check fill between
        const fbM = /fill\s+between\s*\[([^\]]*)\]/i.exec(rest);
        if (fbM) {
          const fkv = parseKvOptions(fbM[1]);
          const ofStr = fkv.map.get('of') || '';
          const ofM = /^([^\s]+)\s+and\s+([^\s]+)$/i.exec(ofStr.trim());
          let dom = null;
          const scStr = fkv.map.get('soft clip') || '';
          const dM = /domain\s*=\s*([^,}\]]+)/.exec(scStr);
          if (dM) dom = parseDomain(dM[1]);
          if (ofM) {
            const p1 = namedPaths.get(ofM[1]), p2 = namedPaths.get(ofM[2]);
            if (!dom) dom = (p1 && p1.dom) || (p2 && p2.dom) || null;
            const fillMode = kv.map.has('pattern') ? 'hatch' : '';
            if (dom && p1 && !p1.isZero && p2 && p2.isZero) {
              rawAreas.push({ fnIdx: p1.fnIdx, fn2Idx: undefined, a: Math.min(dom[0], dom[1]), b: Math.max(dom[0], dom[1]), fillMode });
            } else if (dom && p1 && !p1.isZero && p2 && !p2.isZero) {
              rawAreas.push({ fnIdx: p1.fnIdx, fn2Idx: p2.fnIdx, a: Math.min(dom[0], dom[1]), b: Math.max(dom[0], dom[1]), fillMode });
            }
          }
          continue;
        }
        // Check coordinates { (x1,y1) (x2,y2) } -> vertical asymptote or line
        const crdM = /^coordinates\s*\{([^}]+)\}/.exec(rest);
        if (crdM) {
          const pts = [...crdM[1].matchAll(/\(([^)]+)\)/g)].map((m) => parseCoordPair(m[1])).filter(Boolean);
          if (pts.length === 2 && Math.abs(pts[0].x - pts[1].x) < 1e-4) {
            if (kv.map.has('dashed')) asymptotes = true;
            else registerFn(`x = ${fmtNum(pts[0].x, 4)}`, kv, null);
          }
          continue;
        }
        // Expression \addplot[...] {expr} [\closedcycle]
        if (rest[0] === '{') {
          const cb = findMatchingDelim(rest, 0, '{', '}');
          if (cb > 0) {
            const body = rest.slice(1, cb).trim();
            const isClosed = /\\closedcycle/.test(rest.slice(cb + 1));
            const dom = parseDomain(kv.map.get('domain'));
            const samples = Number(kv.map.get('samples') || 0);
            if (kv.map.has('dashed') && samples === 2) {
              asymptotes = true;
              continue;
            }
            const namePath = kv.map.get('name path');
            const isHiddenHelper = kv.map.get('draw') === 'none';
            const fnIdx = registerFn(body, kv, isHiddenHelper ? null : dom);
            if (namePath && fnIdx >= 0) namedPaths.set(namePath, { fnIdx, isZero: false, dom });
            if (isClosed && dom && fnIdx >= 0) {
              const fillMode = kv.map.has('pattern') ? 'hatch' : '';
              rawAreas.push({ fnIdx, fn2Idx: undefined, a: Math.min(dom[0], dom[1]), b: Math.max(dom[0], dom[1]), fillMode });
            }
          }
        }
        continue;
      }

      // B. \fill[...] ... (Integral area, inequality region, OR dot!)
      if (/^\\fill\b/.test(st)) {
        let rest = st.replace(/^\\fill\s*/, '');
        let kv = { map: new Map(), flags: [] };
        if (rest[0] === '[') {
          const cb = findMatchingDelim(rest, 0, '[', ']');
          if (cb > 0) { kv = parseKvOptions(rest.slice(1, cb)); rest = rest.slice(cb + 1).trim(); }
        }
        // Dot: \fill (x,y) circle (...)
        const dotM = /^\(([^)]+)\)\s*circle\b/.exec(rest);
        if (dotM) {
          const pt = parseCoordPair(dotM[1]);
          if (pt) rawDots.push(pt);
          continue;
        }
        // Check plot inside \fill
        const plotRe = /plot\s*(?:\[([^\]]*)\])?\s*\(\s*\\x\s*,\s*(\{[\s\S]*?\}|[^)]+)\)/g;
        const plots = [...rest.matchAll(plotRe)];
        if (plots.length >= 1) {
          const p1Kv = parseKvOptions(plots[0][1] || '');
          const dom1 = parseDomain(p1Kv.map.get('domain'));
          const nm1 = detectFnNameFromExpr(plots[0][2]);
          const fillMode = kv.map.has('pattern') ? 'hatch' : '';
          // Detect functional inequality: (a, ymin) -- plot(...) -- (b, ymin) -- cycle OR (a, ymax)
          const leadPtM = /^\(([^)]+)\)\s*--\s*plot\b/.exec(rest);
          const leadPt = leadPtM ? parseCoordPair(leadPtM[1]) : null;
          const isYminFill = plots.length === 1 && leadPt && Number.isFinite(ymin) && Math.abs(leadPt.y - ymin) < 1e-2 && Math.abs(ymin) > 1e-2;
          const isYmaxFill = plots.length === 1 && leadPt && Number.isFinite(ymax) && Math.abs(leadPt.y - ymax) < 1e-2 && Math.abs(ymax) > 1e-2;
          if (isYminFill || isYmaxFill) {
            const iqExpr = pgfExprToMinNoteExpr(plots[0][2], fnDefs, scalarMap);
            const ck = iqExpr.replace(/\s+/g, '');
            if (iqExpr && !rawFnIneqs.some((q) => q.canonKey === ck)) {
              rawFnIneqs.push({
                seq: ineqSeq++,
                canonKey: ck,
                expr: iqExpr,
                less: isYminFill,
                strict: false,
                color: GRAPH_IMPORT_PALETTE[(fnsList.length + rawFnIneqs.length) % GRAPH_IMPORT_PALETTE.length]
              });
            }
            continue;
          }
          const fn1 = registerFn(plots[0][2], { map: new Map(), flags: [] }, null, nm1);
          if (plots.length >= 2 && dom1 && fn1 >= 0) {
            const nm2 = detectFnNameFromExpr(plots[1][2]);
            const fn2 = registerFn(plots[1][2], { map: new Map(), flags: [] }, null, nm2);
            if (fn2 >= 0) {
              const a = Math.min(dom1[0], dom1[1]), b = Math.max(dom1[0], dom1[1]);
              const dup = rawAreas.find((ar) => ar.fnIdx === fn1 && ar.fn2Idx === fn2 && Math.abs(ar.a - a) < 1e-3 && Math.abs(ar.b - b) < 1e-3);
              if (dup) dup.fillMode = 'cross';
              else rawAreas.push({ fnIdx: fn1, fn2Idx: fn2, a, b, fillMode });
            }
          } else if (dom1 && fn1 >= 0) {
            const a = Math.min(dom1[0], dom1[1]), b = Math.max(dom1[0], dom1[1]);
            const dup = rawAreas.find((ar) => ar.fnIdx === fn1 && ar.fn2Idx === undefined && Math.abs(ar.a - a) < 1e-3 && Math.abs(ar.b - b) < 1e-3);
            if (dup) dup.fillMode = 'cross';
            else rawAreas.push({ fnIdx: fn1, fn2Idx: undefined, a, b, fillMode });
          }
          continue;
        }
        // Linear inequality polygon fill: \fill[...] (x1,y1) -- (x2,y2) -- ... -- cycle
        if (/--\s*cycle\s*$/.test(rest)) {
          const polyPts = [...rest.matchAll(/\(([^)]+)\)/g)].map((m) => parseCoordPair(m[1])).filter(Boolean);
          if (polyPts.length >= 3) {
            const cx = polyPts.reduce((s, p) => s + p.x, 0) / polyPts.length;
            const cy = polyPts.reduce((s, p) => s + p.y, 0) / polyPts.length;
            rawPolyFills.push({ seq: ineqSeq++, pts: polyPts, cx, cy });
          }
        }
        continue;
      }

      // C. \draw[...] ... (Curves, asymptotes, projection guides, circles, ellipses, vectors, inequality boundaries!)
      if (/^\\draw\b/.test(st)) {
        let rest = st.replace(/^\\draw\s*/, '');
        let kv = { map: new Map(), flags: [] };
        if (rest[0] === '[') {
          const cb = findMatchingDelim(rest, 0, '[', ']');
          if (cb > 0) { kv = parseKvOptions(rest.slice(1, cb)); rest = rest.slice(cb + 1).trim(); }
        }
        if (/\bgrid\b/.test(rest)) continue;
        // C1. Function plot: plot (\x, {expr})
        const plotM = /\bplot\s*(?:\[([^\]]*)\])?\s*\(\s*\\x\s*,\s*(\{[\s\S]*?\}|[^)]+)\)/.exec(rest);
        if (plotM) {
          const cleanBody = pgfExprToMinNoteExpr(plotM[2], fnDefs, scalarMap);
          const ck = cleanBody.replace(/\s+/g, '');
          const iqMatch = rawFnIneqs.find((q) => q.canonKey === ck);
          if (iqMatch) {
            if (kv.map.has('dashed')) iqMatch.strict = true;
            continue;
          }
          const pkv = parseKvOptions(plotM[1] || '');
          const dom = parseDomain(pkv.map.get('domain') || kv.map.get('domain'));
          const nm = detectFnNameFromExpr(plotM[2]);
          registerFn(plotM[2], kv, dom, nm);
          continue;
        }
        // C2. Circle: (cx,cy) circle[radius=r] or circle (r)
        const cirM = /^\(([^)]+)\)\s*circle\s*(?:\[\s*radius\s*=\s*([^\]]+)\s*\]|\(\s*([^)]+)\s*\))/.exec(rest);
        if (cirM) {
          const ctr = parseCoordPair(cirM[1]);
          const r = evalScalar(cirM[2] || cirM[3]);
          if (ctr && Number.isFinite(r) && r > 0.05) {
            const xTerm = Math.abs(ctr.x) < 1e-6 ? 'x^2' : `(x${ctr.x > 0 ? '-' : '+'}${fmtNum(Math.abs(ctr.x), 3)})^2`;
            const yTerm = Math.abs(ctr.y) < 1e-6 ? 'y^2' : `(y${ctr.y > 0 ? '-' : '+'}${fmtNum(Math.abs(ctr.y), 3)})^2`;
            registerFn(`${xTerm} + ${yTerm} = ${fmtNum(r * r, 3)}`, kv, null);
          }
          continue;
        }
        // C3. Ellipse: (cx,cy) ellipse (rx and ry)
        const ellM = /^\(([^)]+)\)\s*ellipse\s*\(\s*([^\s)]+)\s+and\s+([^\s)]+)\s*\)/.exec(rest);
        if (ellM) {
          const ctr = parseCoordPair(ellM[1]);
          const rx = evalScalar(ellM[2]), ry = evalScalar(ellM[3]);
          if (ctr && rx > 0 && ry > 0) {
            const xTerm = Math.abs(ctr.x) < 1e-6 ? 'x^2' : `(x${ctr.x > 0 ? '-' : '+'}${fmtNum(Math.abs(ctr.x), 3)})^2`;
            const yTerm = Math.abs(ctr.y) < 1e-6 ? 'y^2' : `(y${ctr.y > 0 ? '-' : '+'}${fmtNum(Math.abs(ctr.y), 3)})^2`;
            registerFn(`${xTerm}/${fmtNum(rx * rx, 3)} + ${yTerm}/${fmtNum(ry * ry, 3)} = 1`, kv, null);
          }
          continue;
        }
        // C4. Dashed projection guides (x0,0) -- (x0,y0) -- (0,y0), linear strict ineq boundary, OR asymptotes!
        if (kv.map.has('dashed')) {
          const lGuideRe = /\(([^)]+)\)\s*--\s*\(([^)]+)\)\s*--\s*\(([^)]+)\)/g;
          let gm, foundGuide = false;
          while ((gm = lGuideRe.exec(rest)) !== null) {
            const p1 = parseCoordPair(gm[1]), p2 = parseCoordPair(gm[2]), p3 = parseCoordPair(gm[3]);
            if (p1 && p2 && p3) {
              const isXFoot1 = Math.abs(p1.y) < 1e-4 && Math.abs(p1.x - p2.x) < 1e-4 && Math.abs(p3.x) < 1e-4 && Math.abs(p3.y - p2.y) < 1e-4;
              const isYFoot1 = Math.abs(p1.x) < 1e-4 && Math.abs(p1.y - p2.y) < 1e-4 && Math.abs(p3.y) < 1e-4 && Math.abs(p3.x - p2.x) < 1e-4;
              if (isXFoot1 || isYFoot1) {
                guidedPts.push(p2);
                guideFeet.push(p1, p3);
                foundGuide = true;
              }
            }
          }
          if (!foundGuide) {
            const segRe = /\(([^)]+)\)\s*--\s*\(([^)]+)\)/g;
            const segs = [];
            let sm;
            while ((sm = segRe.exec(rest)) !== null) {
              const p1 = parseCoordPair(sm[1]), p2 = parseCoordPair(sm[2]);
              if (p1 && p2) segs.push([p1, p2]);
            }
            let matchedPolyBound = false;
            if (segs.length === 1 && rawPolyFills.length) {
              const [p1, p2] = segs[0];
              const vx = p2.x - p1.x, vy = p2.y - p1.y;
              const len = Math.hypot(vx, vy);
              if (len > 1e-4) {
                const onPoly = rawPolyFills.some((pf) => pf.pts.filter((q) => Math.abs((q.x - p1.x) * vy - (q.y - p1.y) * vx) / len < 0.05).length >= 2);
                if (onPoly) {
                  rawLinBounds.push({ p1, p2, strict: true });
                  matchedPolyBound = true;
                }
              }
            }
            if (!matchedPolyBound) {
              for (const [p1, p2] of segs) {
                const isVertSpan = Math.abs(p1.x - p2.x) < 1e-4 && Math.abs(p2.y - p1.y) >= 0.85 * ((ymax - ymin) || 4);
                const isHorizSpan = Math.abs(p1.y - p2.y) < 1e-4 && Math.abs(p2.x - p1.x) >= 0.85 * ((xmax - xmin) || 4);
                const isObliqueSpan = Math.abs(p2.x - p1.x) >= 0.85 * ((xmax - xmin) || 4) && Math.abs(p2.y - p1.y) > 0.5;
                if (isVertSpan || isHorizSpan || isObliqueSpan) asymptotes = true;
              }
            }
          }
          continue;
        }
        // C5. Non-axis vectors: \draw[-Stealth] (x1,y1) -- (x2,y2) node[...]{$\vec{u}$} (balanced brace parse!)
        const hasArrow = kv.flags.some((fl) => /^-?(Stealth|latex|>)|->/.test(fl)) || kv.map.has('-Stealth') || kv.map.has('->');
        if (hasArrow) {
          const vm = /^\(([^)]+)\)\s*--\s*\(([^)]+)\)/.exec(rest);
          if (vm) {
            const p1 = parseCoordPair(vm[1]), p2 = parseCoordPair(vm[2]);
            if (p1 && p2) {
              const isXAxis = Math.abs(p1.y) < 1e-4 && Math.abs(p2.y) < 1e-4 && Math.abs(p1.x - xmin) < 0.2 && Math.abs(p2.x - xmax) < 0.2;
              const isYAxis = Math.abs(p1.x) < 1e-4 && Math.abs(p2.x) < 1e-4 && Math.abs(p1.y - ymin) < 0.2 && Math.abs(p2.y - ymax) < 0.2;
              if (!isXAxis && !isYAxis) {
                const isOffOriginXAxis = Math.abs(p1.y - p2.y) < 1e-4 && Math.abs(p1.x - xmin) < 0.2 && Math.abs(p2.x - xmax) < 0.2 && (Math.abs(p1.y - ymin) < 0.2 || Math.abs(p1.y - ymax) < 0.2);
                const isOffOriginYAxis = Math.abs(p1.x - p2.x) < 1e-4 && Math.abs(p1.y - ymin) < 0.2 && Math.abs(p2.y - ymax) < 0.2 && (Math.abs(p1.x - xmin) < 0.2 || Math.abs(p1.x - xmax) < 0.2);
                if (isOffOriginXAxis || isOffOriginYAxis) continue;
                let rawNodeTxt = '';
                const tail = rest.slice(vm[0].length);
                const nm = /node\s*(?:\[[^\]]*\])?\s*\{/.exec(tail);
                if (nm) {
                  const ob = nm.index + nm[0].length - 1;
                  const cb = findMatchingDelim(tail, ob, '{', '}');
                  if (cb > ob) rawNodeTxt = tail.slice(ob + 1, cb);
                }
                const rawLbl = rawNodeTxt.replace(/^\$+|\$+$/g, '').replace(/\\(?:vec|overrightarrow)\{([^}]+)\}/g, '$1').trim();
                rawVectors.push({ from: `${fmtNum(p1.x, 3)}; ${fmtNum(p1.y, 3)}`, to: `${fmtNum(p2.x, 3)}; ${fmtNum(p2.y, 3)}`, label: rawLbl || 'u', color: GRAPH_IMPORT_PALETTE[(fnsList.length + rawVectors.length) % GRAPH_IMPORT_PALETTE.length] });
              }
            }
          }
          continue;
        }
        // C6. Solid linear inequality boundary OR vertical line x = c spanning viewport
        const vSegM = /^\(([^)]+)\)\s*--\s*\(([^)]+)\)$/.exec(rest);
        if (vSegM && !/pt\b/.test(rest)) {
          const p1 = parseCoordPair(vSegM[1]), p2 = parseCoordPair(vSegM[2]);
          if (p1 && p2) {
            const vx = p2.x - p1.x, vy = p2.y - p1.y, len = Math.hypot(vx, vy);
            const onPoly = len > 1e-4 && rawPolyFills.some((pf) => pf.pts.filter((q) => Math.abs((q.x - p1.x) * vy - (q.y - p1.y) * vx) / len < 0.05).length >= 2);
            if (onPoly) {
              rawLinBounds.push({ p1, p2, strict: false });
            } else if (Math.abs(p1.x - p2.x) < 1e-4 && Math.abs(p2.y - p1.y) >= 0.85 * ((ymax - ymin) || 4)) {
              registerFn(`x = ${fmtNum(p1.x, 3)}`, kv, null);
            }
          }
        }
        continue;
      }

      // D. \path[name path=...] (for PGFPlots zero axis) OR \path (x,y) node[...]{...} OR \node[...] at (x,y) {...}
      if (/^\\path\b/.test(st)) {
        const npM = /name\s+path\s*=\s*([^,\]]+)/.exec(st);
        if (npM) {
          namedPaths.set(npM[1].trim(), { fnIdx: -1, isZero: true });
          continue;
        }
        const nRe = /\(([^)]+)\)\s*node\s*(?:\[([^\]]*)\])?\s*\{/g;
        let nm;
        while ((nm = nRe.exec(st)) !== null) {
          const pt = parseCoordPair(nm[1]);
          const braceOpen = nm.index + nm[0].length - 1;
          const braceClose = findMatchingDelim(st, braceOpen, '{', '}');
          if (pt && braceClose > braceOpen) {
            const txt = st.slice(braceOpen + 1, braceClose).trim();
            nodeLabels.push({ x: pt.x, y: pt.y, text: txt });
          }
        }
        continue;
      }

      if (/^\\node\b/.test(st)) {
        const atM = /\bat\s*\(([^)]+)\)\s*\{/.exec(st);
        if (atM) {
          const pt = parseCoordPair(atM[1]);
          const braceOpen = atM.index + atM[0].length - 1;
          const braceClose = findMatchingDelim(st, braceOpen, '{', '}');
          if (pt && braceClose > braceOpen) {
            nodeLabels.push({ x: pt.x, y: pt.y, text: st.slice(braceOpen + 1, braceClose).trim() });
          }
        }
      }
    }

    // Fallback bounds if still missing
    if (!Number.isFinite(xmin) || !Number.isFinite(xmax) || !(xmax > xmin)) { xmin = -5; xmax = 5; }
    if (!Number.isFinite(ymin) || !Number.isFinite(ymax) || !(ymax > ymin)) { ymin = -5; ymax = 5; }
    const xSpan = xmax - xmin, ySpan = ymax - ymin;

    // Fallback: if declare function defined f(\x) but no plot statement matched, still register f!
    if (!fnsList.length && fnDefs.size) {
      for (const [fnName, body] of fnDefs.entries()) {
        registerFn(body, { map: new Map(), flags: [] }, null, fnName);
      }
    }

    // Reconstruct inequalities preserving original TikZ source order
    const orderedIneqs = rawFnIneqs.map((q) => ({
      seq: q.seq,
      expr: `y ${q.less ? (q.strict ? '<' : '<=') : (q.strict ? '>' : '>=')} ${q.expr}`,
      color: q.color
    }));
    for (let pi = 0; pi < rawPolyFills.length; pi++) {
      const pf = rawPolyFills[pi];
      // Find matching boundary segment whose endpoints lie on pf's boundary
      let bestBound = rawLinBounds.find((b) => {
        const vx = b.p2.x - b.p1.x, vy = b.p2.y - b.p1.y, len = Math.hypot(vx, vy);
        return len > 1e-4 && pf.pts.filter((q) => Math.abs((q.x - b.p1.x) * vy - (q.y - b.p1.y) * vx) / len < 0.05).length >= 2;
      });
      if (!bestBound) {
        // Infer non-frame edge directly from polygon vertices
        for (let k = 0; k < pf.pts.length; k++) {
          const a0 = pf.pts[k], b0 = pf.pts[(k + 1) % pf.pts.length];
          const onFrame = (Math.abs(a0.x - xmin) < 0.05 && Math.abs(b0.x - xmin) < 0.05) ||
            (Math.abs(a0.x - xmax) < 0.05 && Math.abs(b0.x - xmax) < 0.05) ||
            (Math.abs(a0.y - ymin) < 0.05 && Math.abs(b0.y - ymin) < 0.05) ||
            (Math.abs(a0.y - ymax) < 0.05 && Math.abs(b0.y - ymax) < 0.05);
          if (!onFrame && Math.hypot(b0.x - a0.x, b0.y - a0.y) > 0.2) {
            bestBound = { p1: a0, p2: b0, strict: false };
            break;
          }
        }
      }
      if (bestBound) {
        const { p1, p2, strict } = bestBound;
        const dx = p2.x - p1.x, dy = p2.y - p1.y;
        // Line equation: A*x + B*y = C where A = -dy, B = dx
        let A = -dy, B = dx;
        if (Math.abs(B) > 1e-6) { A /= B; B = 1; } else if (Math.abs(A) > 1e-6) { B /= A; A = 1; }
        let C = A * p1.x + B * p1.y;
        // Check sign at polygon centroid (pf.cx, pf.cy)
        const valCent = A * pf.cx + B * pf.cy - C;
        const isLess = valCent < 0;
        const op = isLess ? (strict ? '<' : '<=') : (strict ? '>' : '>=');
        let lhsStr = '';
        if (Math.abs(A) < 1e-4) {
          lhsStr = 'y';
        } else if (Math.abs(B) < 1e-4) {
          lhsStr = 'x';
        } else {
          const aR = Math.round(A * 1000) / 1000;
          const aPart = Math.abs(aR - 1) < 1e-3 ? 'x' : (Math.abs(aR + 1) < 1e-3 ? '-x' : `${fmtNum(aR, 3)}x`);
          lhsStr = `${aPart} + y`;
        }
        orderedIneqs.push({
          seq: pf.seq,
          expr: `${lhsStr} ${op} ${fmtNum(C, 3)}`,
          color: GRAPH_IMPORT_PALETTE[(fnsList.length + orderedIneqs.length) % GRAPH_IMPORT_PALETTE.length]
        });
      }
    }
    orderedIneqs.sort((a, b) => a.seq - b.seq);
    const finalIneqs = orderedIneqs.map(({ expr, color }) => ({ expr, color }));

    // Check areaValues & asymptoteEqs from nodeLabels
    const axisLabelXMap = []; // { x, expr }
    const axisLabelYMap = []; // { y, expr }
    const ptLabelList = [];   // { x, y, label, xExpr, yExpr, coords }

    for (const nl of nodeLabels) {
      const inner = nl.text.replace(/^\$+|\$+$/g, '').trim();
      if (!inner || inner === 'O' || inner === xName || inner === yName || inner === 'x' || inner === 'y') continue;
      if (/^S\s*(?:\\approx|=)/.test(inner)) { areaValue = true; continue; }
      // Skip function equation labels (y = ... or f(x) = ...); only flag asymptoteEqs for clean linear/const asymptote equations!
      if (/^[a-zA-Z]\s*\(\s*x\s*\)\s*=/.test(inner)) continue;
      if (/^[xy]\s*=/.test(inner)) {
        const cleanEq = inner.replace(/\{,\}/g, '.').replace(/\s+/g, '');
        const isAsymEq = /^x=-?[\d.]+$/.test(cleanEq) || /^y=-?[\d.]+$/.test(cleanEq) || /^y=-?[\d.]*x(?:[+-][\d.]+)?$/.test(cleanEq);
        if (asymptotes && isAsymEq) asymptoteEqs = true;
        continue;
      }
      // Point label like A, B, I, A(\sqrt{2};\,\dfrac{3}{2}), M(1;\,-1), or bare (2;\,3)
      const cleanedInner = inner.replace(/\\,|\\;|\\left|\\right/g, '').trim();
      const ptWithCoords = /^(?:([A-Za-z][A-Za-z0-9'_]*)\s*)?\(\s*([^;]+)\s*;\s*([^)]+)\s*\)$/.exec(cleanedInner);
      const ptBareName = /^([A-Za-z][A-Za-z0-9'_]*)$/.exec(cleanedInner);
      if (ptWithCoords) {
        ptLabelList.push({
          x: nl.x,
          y: nl.y,
          label: ptWithCoords[1] || '',
          coords: true,
          xExpr: latexMathToMinNoteExpr(ptWithCoords[2]),
          yExpr: latexMathToMinNoteExpr(ptWithCoords[3])
        });
        continue;
      }
      if (ptBareName) {
        ptLabelList.push({
          x: nl.x,
          y: nl.y,
          label: ptBareName[1],
          coords: false,
          xExpr: '',
          yExpr: ''
        });
        continue;
      }
      // Pure numeric/math label on Ox or Oy axis
      if (Math.abs(nl.y) < 1e-4 && Math.abs(nl.x) > 1e-4) {
        axisLabelXMap.push({ x: nl.x, expr: latexMathToMinNoteExpr(inner) });
      } else if (Math.abs(nl.x) < 1e-4 && Math.abs(nl.y) > 1e-4) {
        axisLabelYMap.push({ y: nl.y, expr: latexMathToMinNoteExpr(inner) });
      }
    }

    // Reconstruct clean MinNote points (deduplicating foot dots & integral bound dots!)
    const isFootDot = (d) => guideFeet.some((f) => Math.hypot(f.x - d.x, f.y - d.y) < 1e-2);
    const isAreaBoundDot = (d) => Math.abs(d.y) < 1e-3 && rawAreas.some((ar) => Math.abs(ar.a - d.x) < 1e-2 || Math.abs(ar.b - d.x) < 1e-2);
    const findPtLabel = (d) => ptLabelList.find((pl) => Math.hypot(pl.x - d.x, pl.y - d.y) < 0.08 * Math.max(1, Math.min(xSpan, ySpan)));

    const uniqDots = [];
    for (const d of [...guidedPts, ...rawDots]) {
      if (!uniqDots.some((u) => Math.hypot(u.x - d.x, u.y - d.y) < 1e-2)) uniqDots.push(d);
    }

    const finalPoints = [];
    const fnEvals = fnsList.map((fe) => makeGraphFnEvaluator(fe.expr));

    for (const d of uniqDots) {
      const lblInfo = findPtLabel(d);
      const isGuided = guidedPts.some((gp) => Math.hypot(gp.x - d.x, gp.y - d.y) < 1e-2);
      if (!isGuided && !lblInfo && (isFootDot(d) || isAreaBoundDot(d))) continue;

      const axX = axisLabelXMap.find((it) => Math.abs(it.x - d.x) < 1e-2);
      const axY = axisLabelYMap.find((it) => Math.abs(it.y - d.y) < 1e-2);
      const xStr = (lblInfo && lblInfo.xExpr) || (axX && axX.expr) || fmtNum(d.x, 3);
      const yStr = (lblInfo && lblInfo.yExpr) || (axY && axY.expr) || fmtNum(d.y, 3);

      // Attach to curve if point lies cleanly on curve and no custom free y-expression overrides it
      let fnIdx = -1;
      const hasCustomY = !!(lblInfo && lblInfo.yExpr && /[/a-zA-Z]/.test(lblInfo.yExpr));
      if (!hasCustomY) {
        for (let fi = 0; fi < fnEvals.length; fi++) {
          const ev = fnEvals[fi];
          if (ev) {
            const fy = ev(d.x);
            if (Number.isFinite(fy) && Math.abs(fy - d.y) < 0.015) { fnIdx = fi; break; }
          }
        }
      }

      finalPoints.push({
        label: lblInfo ? lblInfo.label : '',
        x: xStr,
        y: fnIdx >= 0 ? '' : yStr,
        fn: fnIdx,
        guides: isGuided,
        coords: !!(lblInfo && lblInfo.coords),
        ...(!lblInfo ? { hideLabel: true } : {})
      });
    }

    // Build final fns (attach lim ONLY if a single branch was genuinely bounded inside viewport!)
    const finalFns = fnsList.map((fe, idx) => {
      const out = {
        expr: fe.expr,
        color: fe.color,
        ...(fe.name ? { name: fe.name } : {}),
        ...(fe.dashed ? { dashed: true } : {}),
        ...(fe.dashStyle ? { dashStyle: fe.dashStyle } : {}),
        ...(fe.opacity != null ? { opacity: fe.opacity } : {})
      };
      if (fe.domains.length === 1) {
        const [dA, dB] = fe.domains[0];
        const ev = fnEvals[idx];
        const yAtA = ev ? ev(dA) : NaN;
        const yAtB = ev ? ev(dB) : NaN;
        const genuineMin = dA > xmin + 0.08 * xSpan && Number.isFinite(yAtA) && yAtA > ymin + 0.05 * ySpan && yAtA < ymax - 0.05 * ySpan;
        const genuineMax = dB < xmax - 0.08 * xSpan && Number.isFinite(yAtB) && yAtB > ymin + 0.05 * ySpan && yAtB < ymax - 0.05 * ySpan;
        if (genuineMin || genuineMax) {
          out.lim = {
            xmin: genuineMin ? fmtNum(dA, 3) : '',
            xmax: genuineMax ? fmtNum(dB, 3) : '',
            ymin: '',
            ymax: ''
          };
        }
      }
      return out;
    });

    if (!finalFns.length && !finalPoints.length && !rawVectors.length && !finalIneqs.length) return null;

    // Build final areas
    const finalAreas = rawAreas.map((ar) => ({
      fn: ar.fnIdx,
      ...(ar.fn2Idx !== undefined ? { fn2: ar.fn2Idx } : {}),
      a: fmtNum(ar.a, 3),
      b: fmtNum(ar.b, 3),
      ...(ar.fillMode ? { fill: ar.fillMode } : {})
    }));

    // Compute proportional MinNote box dimensions w, h & equal flag
    const effXScale = xscale !== 1 ? xscale : scale;
    const effYScale = yscale !== 1 ? yscale : scale;
    const isEqualUnits = isPgfplots ? equal : (Math.abs(effXScale - effYScale) < 0.05);
    const physW = xSpan * effXScale;
    const physH = ySpan * effYScale;
    const ratio = physH > 1e-3 ? Math.max(0.55, Math.min(2.0, physW / physH)) : 1.25;
    const boxW = Math.round(Math.max(320, Math.min(520, 420)));
    const boxH = Math.round(Math.max(240, Math.min(460, boxW / ratio)));

    return {
      type: 'graph',
      w: boxW,
      h: boxH,
      xmin,
      xmax,
      ymin,
      ymax,
      fns: finalFns.length ? finalFns : [{ expr: '', color: GRAPH_IMPORT_PALETTE[0] }],
      grid,
      ...(stepX ? { stepX } : {}),
      ...(stepY ? { stepY } : {}),
      ...(xName ? { xName } : {}),
      ...(yName ? { yName } : {}),
      ...(isEqualUnits ? { equal: true } : {}),
      ...(comma ? { comma: true } : {}),
      ...(hideCoords ? { hideCoords: true } : {}),
      ...(hideAxes ? { hideAxes: true } : {}),
      ...(asymptotes ? { asymptotes: true } : {}),
      ...(asymptoteEqs ? { asymptoteEqs: true } : {}),
      ...(finalAreas.length && !areaValue ? { areaValues: false } : {}),
      ...(finalPoints.length ? { points: finalPoints } : {}),
      ...(finalAreas.length ? { areas: finalAreas } : {}),
      ...(finalIneqs.length ? { ineqs: finalIneqs } : {}),
      ...(rawVectors.length ? { vectors: rawVectors } : {})
    };
  }

  // ============================================================================
  // 7. UNIFIED TIKZ STUDIO MODAL (Geometry + Graph + Animated BetaTikz)
  // ============================================================================
  let modalBackdrop = null;
  let lastRenderedPng = '';
  let currentMode = 'static'; // 'static' | 'graph' | 'animated'
  let pendingGraphObj = null;
  let pendingOnApplyGraph = null;
  let graphOptsState = {
    engine: 'tikz',
    scaleMode: 'auto',
    useColors: false,
    showGrid: null,   // null = sync from graph.grid on open
    showTicks: null,  // null = sync from !graph.hideCoords on open
    hatchAreas: true,
    showEqLabels: false
  };
  let animState = {
    fmt: 'out_tikz', // 'out_tikz' | 'animate'
    fps: 24,
    durationSec: 8,
    preset: '', // '' | 'domiinh' | 'manim' | '3d_standard'
    loop: true,
    allowDemoFallback: false,
    lastResult: null
  };

  const DOMIINH_AI_SYSTEM_PROMPT =
    'Bạn là chuyên gia TikZ Toán học phong cách Thầy Đỗ Minh (MatrixExamAI Pro v5). ' +
    'Hãy tối ưu mã TikZ sau sao cho tọa độ gọn đẹp (số nguyên hoặc .5 sạch), dùng declare function={...}, ' +
    'every node/.style={font=\\normalsize}, không dùng line cap=round, không dòng trống, không preamble, ' +
    'gộp các đoạn nét đứt vào 1 lệnh \\draw[dashed, line width=0.4pt] ...; và nét liền vào 1 lệnh \\draw[line width=0.6pt] ...;, ' +
    'điểm circle (0.4pt) và nhãn \\foreach \\p/\\g dùng shift={(\\g:9pt)}. ' +
    'CHỈ trả về đúng một khối \\begin{tikzpicture}...\\end{tikzpicture}, không giải thích thêm.';

  const DOMIINH_AI_GRAPH_PROMPT =
    'Bạn là chuyên gia vẽ Đồ thị hàm số TikZ phong cách Thầy Đỗ Minh (MatrixExamAI Pro v5 / tikz-domiinhmath). ' +
    'Hãy tối ưu mã TikZ đồ thị sau giữ nguyên chính xác hàm số, tiệm cận, cực trị, điểm và miền tích phân: ' +
    'dùng [line join=round, every node/.style={font=\\normalsize}, declare function={f(\\x)=...; xmin=...; xmax=...; ymin=...; ymax=...;}], ' +
    'KHÔNG dùng line cap=round, KHÔNG dòng trống, KHÔNG preamble, lượng giác radian có r (sin(\\x r)), ' +
    'trục [-Stealth, line width=0.7pt], đồ thị [line width=0.6pt, smooth, samples=150] trong scope có \\clip (xmin,ymin) rectangle (xmax,ymax);, ' +
    'tiệm cận [dashed, line width=0.6pt] vẽ SAU \\clip và TRƯỚC đồ thị, tách nhánh không vắt qua tiệm cận, ' +
    'điểm đồ thị \\fill (x,y) circle (1pt);, miền tích phân dùng pattern={Lines[angle=45, distance=4pt, line width=0.3pt]}, pattern color=gray!70, ' +
    'nhãn số trục không chạm đường gióng. CHỈ trả về đúng một khối \\begin{tikzpicture}...\\end{tikzpicture}, không giải thích thêm.';

  const ANIM_FX_CLASSES = new Set([
    'draw', 'chalk', 'glow', 'pop', 'pulse', 'fade', 'wipe', 'stamp'
  ]);

  function extractTikzBlock(text) {
    const raw = String(text || '').trim();
    const m = raw.match(/\\begin\{(tikzpicture|circuitikz)\}[\s\S]*?\\end\{\1\}/);
    return m ? m[0].trim() : raw.replace(/^```[a-z]*\s*/i, '').replace(/```$/i, '').trim();
  }

  async function copyEditorText(txt, fallbackEl, msg) {
    const clean = String(txt || '').trim();
    if (!clean) return;
    try {
      await navigator.clipboard.writeText(clean);
      toast(msg || '📋 Đã sao chép mã TikZ!');
    } catch (_) {
      if (fallbackEl && typeof fallbackEl.select === 'function') {
        fallbackEl.select();
        document.execCommand('copy');
      }
      toast(msg || '📋 Đã sao chép mã TikZ!');
    }
  }

  async function saveMediaOrBlob(textData, fileName, ext, mime) {
    const clean = String(textData || '').trim();
    if (!clean) return;
    if (typeof window !== 'undefined' && window.MinNoteMeaSync && typeof window.MinNoteMeaSync.isDesktopBridge === 'function' && window.MinNoteMeaSync.isDesktopBridge()) {
      try {
        const res = await window.MinNoteMeaSync.request('SAVE_MEDIA_FILE', {
          fileName,
          ext,
          textData: clean
        });
        if (res && !res.cancelled) toast('💾 Đã lưu tệp ' + (res.fileName || fileName));
        return;
      } catch (err) {
        toast('Lỗi lưu tệp: ' + (err.message || err));
        return;
      }
    }
    const blob = new Blob([clean], { type: mime || 'text/plain;charset=utf-8' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = fileName;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
    toast('💾 Đã lưu tệp ' + fileName);
  }

  function ensureModal() {
    if (modalBackdrop) return modalBackdrop;
    const el = document.createElement('div');
    el.id = 'mn-tikz-export-backdrop';
    el.className = 'mn-v80-backdrop';
    el.innerHTML = `
      <div class="mn-v80-modal wide" role="dialog" aria-modal="true" aria-label="Xuất mã TikZ Tĩnh &amp; TikZ Chuyển Động">
        <div class="mn-v80-head mn-tikz-head">
          <div class="mn-tikz-head-left">
            <div class="mn-v80-title">
              <span>📐 Xuất TikZ</span>
            </div>
            <div class="mn-tikz-mode-switch" role="tablist" aria-label="Chế độ xuất TikZ">
              <button type="button" role="tab" aria-selected="true" class="mn-tikz-mode-btn active" id="mn-tikz-tab-static" data-tikz-mode="static">📐 Hình học (Chuẩn SGK)</button>
              <button type="button" role="tab" aria-selected="false" class="mn-tikz-mode-btn" id="mn-tikz-tab-graph" data-tikz-mode="graph">📈 Đồ thị (Chuẩn SGK)</button>
              <button type="button" role="tab" aria-selected="false" class="mn-tikz-mode-btn" id="mn-tikz-tab-animated" data-tikz-mode="animated">🎬 Chuyển động (BetaTikz)</button>
            </div>
          </div>
          <div class="mn-tikz-head-right">
            <span class="mn-v80-badge ok" id="mn-tikz-pf-badge">Preflight</span>
            <button type="button" class="mn-v80-close" id="mn-tikz-close" title="Đóng (Esc)">✕</button>
          </div>
        </div>

        <div class="mn-v80-body">
          <div class="mn-tikz-opts-bar">
            <div class="mn-tikz-static-opts" id="mn-tikz-static-opts">
              <label class="mn-v80-toggle">
                <input type="checkbox" id="mn-tikz-opt-strict" />
                <span>Số nguyên nghiêm ngặt (Z²)</span>
              </label>
              <label class="mn-v80-toggle">
                <input type="checkbox" id="mn-tikz-opt-foreach" checked />
                <span>Gộp nét &amp; \\foreach</span>
              </label>
              <label class="mn-v80-toggle">
                <input type="checkbox" id="mn-tikz-opt-dots" checked />
                <span>Hiện chấm điểm (0.4pt)</span>
              </label>
              <label class="mn-v80-toggle">
                <input type="checkbox" id="mn-tikz-opt-hatch" />
                <span>Tô gạch chéo thiết diện</span>
              </label>
            </div>

            <div class="mn-tikz-graph-opts" id="mn-tikz-graph-opts" style="display:none;">
              <div class="mn-tikz-fmt-group" role="group" aria-label="Động cơ xuất TikZ Đồ thị">
                <button type="button" class="mn-tikz-fmt-pill active" data-graph-engine="tikz">Chuẩn Đỗ Minh</button>
                <button type="button" class="mn-tikz-fmt-pill" data-graph-engine="pgfplots">PGFPlots</button>
              </div>
              <label class="mn-tikz-ctrl-inline">
                <span>Tỉ lệ</span>
                <select id="mn-tikz-graph-scale" class="mn-tikz-inline-select">
                  <option value="auto" selected>Tự động (4–10cm)</option>
                  <option value="1">1.0</option>
                  <option value="0.8">0.8</option>
                  <option value="0.7">0.7</option>
                  <option value="0.6">0.6</option>
                  <option value="0.5">0.5</option>
                </select>
              </label>
              <label class="mn-v80-toggle">
                <input type="checkbox" id="mn-tikz-graph-colors" />
                <span>Giữ màu đồ thị</span>
              </label>
              <label class="mn-v80-toggle">
                <input type="checkbox" id="mn-tikz-graph-grid" />
                <span>Lưới</span>
              </label>
              <label class="mn-v80-toggle">
                <input type="checkbox" id="mn-tikz-graph-ticks" checked />
                <span>Vạch trục</span>
              </label>
              <label class="mn-v80-toggle">
                <input type="checkbox" id="mn-tikz-graph-hatch" checked />
                <span>Gạch chéo miền</span>
              </label>
              <label class="mn-v80-toggle">
                <input type="checkbox" id="mn-tikz-graph-eqs" />
                <span>Nhãn hàm</span>
              </label>
            </div>

            <div class="mn-tikz-anim-opts" id="mn-tikz-anim-opts" style="display:none;">
              <div class="mn-tikz-fmt-group" role="group" aria-label="Định dạng mã TikZ Động">
                <button type="button" class="mn-tikz-fmt-pill active" data-anim-fmt="out_tikz">out_tikz (\\t ∈ [0,1])</button>
                <button type="button" class="mn-tikz-fmt-pill" data-anim-fmt="animate">LaTeX animateinline</button>
              </div>
              <label class="mn-tikz-ctrl-inline">
                <span>FPS</span>
                <select id="mn-tikz-anim-fps" class="mn-tikz-inline-select">
                  <option value="24" selected>24 FPS</option>
                  <option value="30">30 FPS</option>
                  <option value="60">60 FPS</option>
                </select>
              </label>
              <label class="mn-tikz-ctrl-inline">
                <span>Thời lượng</span>
                <select id="mn-tikz-anim-dur" class="mn-tikz-inline-select">
                  <option value="6">6s</option>
                  <option value="8" selected>8s</option>
                  <option value="10">10s</option>
                  <option value="12">12s</option>
                  <option value="16">16s</option>
                </select>
              </label>
              <label class="mn-tikz-ctrl-inline">
                <span>Phong cách</span>
                <select id="mn-tikz-anim-preset" class="mn-tikz-inline-select">
                  <option value="" selected>Theo kịch bản</option>
                  <option value="domiinh">✨ Đỗ Miinh</option>
                  <option value="manim">🎬 Manim</option>
                  <option value="3d_standard">🧊 3D Chuẩn</option>
                </select>
              </label>
              <label class="mn-v80-toggle">
                <input type="checkbox" id="mn-tikz-anim-loop" checked />
                <span>🔁 Vòng lặp mượt</span>
              </label>
            </div>

            <button type="button" class="mn-v80-btn sm" id="mn-tikz-regen">🔄 Tạo lại từ bảng</button>
          </div>

          <div class="mn-tikz-split">
            <div style="display:flex;flex-direction:column;gap:8px;min-width:0;">
              <textarea id="mn-tikz-code" class="mn-tikz-editor" spellcheck="false" placeholder="% Mã TikZ sẽ xuất hiện ở đây..."></textarea>
              <div id="mn-tikz-stats" style="font-size:11.5px;color:var(--mn80-text-muted);"></div>
            </div>

            <div class="mn-tikz-preview-pane" id="mn-tikz-static-side">
              <div class="mn-tikz-preview-stage empty" id="mn-tikz-preview-stage">
                <div style="max-width:300px;line-height:1.55;">Nhấn <b>"▶ Biên dịch xem thử"</b> để xem ảnh kết quả biên dịch bằng LaTeX/TikZ.</div>
              </div>
              <div class="mn-tikz-diag-list" id="mn-tikz-diag-list"></div>
            </div>

            <div class="mn-tikz-preview-pane mn-tikz-anim-side" id="mn-tikz-anim-side" style="display:none;">
              <div class="mn-tikz-anim-card">
                <div class="mn-tikz-anim-card-head">
                  <strong>Trục thời gian diễn hoạt \\t ∈ [0, 1]</strong>
                  <span id="mn-tikz-anim-summary">0 điểm • 0 nét • 0 bước</span>
                </div>
                <div class="mn-tikz-anim-timeline" id="mn-tikz-anim-timeline"></div>
                <div class="mn-tikz-anim-step-list" id="mn-tikz-anim-steps"></div>
              </div>

              <div class="mn-tikz-anim-empty-box" id="mn-tikz-anim-empty-box" style="display:none;">
                <div>Trang hiện tại chưa có hình học để sinh kịch bản TikZ Động. Bạn có thể nạp nhanh hình mẫu để xem thử ngay:</div>
                <button type="button" class="mn-v80-btn sm primary" id="mn-tikz-anim-load-demo">🚀 Chèn mẫu Chóp S.ABCD lên bảng để thử ngay</button>
              </div>

              <div class="mn-tikz-anim-card mn-tikz-anim-guide">
                <div class="mn-tikz-anim-card-head">
                  <strong>Hướng dẫn sử dụng nhanh</strong>
                </div>
                <div class="mn-tikz-guide-item">
                  <b>1. BetaTikz:</b> Bấm <b>Sao chép TikZ Động</b> (chế độ <code>out_tikz</code>) để dán thẳng vào BetaTikz, hoặc bấm <b>Lưu gói <code>.betatikz.json</code></b> để mở trực tiếp dự án Video Loop trong BetaTikz.
                </div>
                <div class="mn-tikz-guide-item">
                  <b>2. LaTeX / Overleaf:</b> Chọn <b>LaTeX animateinline</b> rồi bấm <b>Lưu <code>.tex</code></b> để biên dịch PDF chuyển động độc lập.
                </div>
              </div>
            </div>
          </div>
        </div>

        <div class="mn-v80-foot" id="mn-tikz-foot-static">
          <div class="mn-v80-foot-group">
            <button type="button" class="mn-v80-btn primary" id="mn-tikz-copy">📋 Sao chép TikZ</button>
            <button type="button" class="mn-v80-btn" id="mn-tikz-save">💾 Lưu .tex</button>
            <button type="button" class="mn-v80-btn" id="mn-tikz-compile">▶ Biên dịch xem thử</button>
            <button type="button" class="mn-v80-btn success" id="mn-tikz-apply-graph" style="display:none;" title="Dịch ngược mã TikZ đang sửa sang Đồ thị MinNote sống">⬅ Áp dụng vào Đồ thị</button>
          </div>
          <div class="mn-v80-foot-group">
            <button type="button" class="mn-v80-btn" id="mn-tikz-ai">✨ AI tối ưu chuẩn MEA v5</button>
            <button type="button" class="mn-v80-btn primary" id="mn-tikz-push">📤 Đẩy sang Kho hình MatrixExamAI Pro</button>
          </div>
        </div>

        <div class="mn-v80-foot" id="mn-tikz-foot-anim" style="display:none;">
          <div class="mn-v80-foot-group">
            <button type="button" class="mn-v80-btn primary" id="mn-tikz-anim-copy">📋 Sao chép TikZ Động</button>
            <button type="button" class="mn-v80-btn" id="mn-tikz-anim-save-tex">💾 Lưu .tex</button>
            <button type="button" class="mn-v80-btn success" id="mn-tikz-anim-save-bt">📦 Lưu gói .betatikz.json</button>
          </div>
          <div class="mn-v80-foot-group">
            <button type="button" class="mn-v80-btn" id="mn-tikz-anim-video">🎥 Xuất Video MP4 / GIF</button>
          </div>
        </div>
      </div>
    `;
    document.body.appendChild(el);
    modalBackdrop = el;

    const codeArea = el.querySelector('#mn-tikz-code');
    const pfBadge = el.querySelector('#mn-tikz-pf-badge');
    const diagList = el.querySelector('#mn-tikz-diag-list');
    const statsEl = el.querySelector('#mn-tikz-stats');
    const stageEl = el.querySelector('#mn-tikz-preview-stage');

    const tabStaticBtn = el.querySelector('#mn-tikz-tab-static');
    const tabGraphBtn = el.querySelector('#mn-tikz-tab-graph');
    const tabAnimBtn = el.querySelector('#mn-tikz-tab-animated');
    const staticOptsEl = el.querySelector('#mn-tikz-static-opts');
    const graphOptsEl = el.querySelector('#mn-tikz-graph-opts');
    const animOptsEl = el.querySelector('#mn-tikz-anim-opts');
    const staticSideEl = el.querySelector('#mn-tikz-static-side');
    const animSideEl = el.querySelector('#mn-tikz-anim-side');
    const footStaticEl = el.querySelector('#mn-tikz-foot-static');
    const footAnimEl = el.querySelector('#mn-tikz-foot-anim');
    const applyGraphBtn = el.querySelector('#mn-tikz-apply-graph');

    const animSummaryEl = el.querySelector('#mn-tikz-anim-summary');
    const animTimelineEl = el.querySelector('#mn-tikz-anim-timeline');
    const animStepsEl = el.querySelector('#mn-tikz-anim-steps');
    const animEmptyBox = el.querySelector('#mn-tikz-anim-empty-box');

    const close = () => {
      el.classList.remove('open');
      pendingGraphObj = null;
      pendingOnApplyGraph = null;
    };
    el.querySelector('#mn-tikz-close').addEventListener('click', close);
    el.addEventListener('click', (e) => { if (e.target === el) close(); });
    window.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && el.classList.contains('open')) {
        e.preventDefault();
        e.stopPropagation();
        e.stopImmediatePropagation();
        close();
      }
    }, true);

    const readStaticOpts = () => ({
      strictInteger: !!el.querySelector('#mn-tikz-opt-strict').checked,
      allowHalf: !el.querySelector('#mn-tikz-opt-strict').checked,
      useForeach: !!el.querySelector('#mn-tikz-opt-foreach').checked,
      showDots: !!el.querySelector('#mn-tikz-opt-dots').checked,
      hatchFills: !!el.querySelector('#mn-tikz-opt-hatch').checked
    });

    const readGraphOpts = () => ({
      engine: graphOptsState.engine === 'pgfplots' ? 'pgfplots' : 'tikz',
      scaleMode: el.querySelector('#mn-tikz-graph-scale').value || 'auto',
      useColors: !!el.querySelector('#mn-tikz-graph-colors').checked,
      showGrid: !!el.querySelector('#mn-tikz-graph-grid').checked,
      showTicks: !!el.querySelector('#mn-tikz-graph-ticks').checked,
      hatchAreas: !!el.querySelector('#mn-tikz-graph-hatch').checked,
      showEqLabels: !!el.querySelector('#mn-tikz-graph-eqs').checked
    });

    const renderValidation = (val) => {
      if (!val) return;
      if (val.ok && val.warnings.length === 0) {
        pfBadge.className = 'mn-v80-badge ok';
        pfBadge.textContent = `✓ ${val.passedCount}/${val.totalCount} Chuẩn MEA v5`;
      } else if (val.ok) {
        pfBadge.className = 'mn-v80-badge warn';
        pfBadge.textContent = `⚠ ${val.passedCount}/${val.totalCount} (${val.warnings.length} cảnh báo)`;
      } else {
        pfBadge.className = 'mn-v80-badge danger';
        pfBadge.textContent = `✕ ${val.errors.length} lỗi Preflight`;
      }
      diagList.innerHTML = val.checks.map((c) => {
        const cls = c.passed ? 'ok' : (c.severity === 'warn' ? 'warn' : 'err');
        const ic = c.passed ? '✓' : (c.severity === 'warn' ? '⚠' : '✕');
        return `<div class="mn-tikz-diag-item ${cls}">${ic} <b>${escHtml(c.id)}</b> ${escHtml(c.label)}${c.passed ? '' : ' — ' + escHtml(c.detail)}</div>`;
      }).join('');
    };

    const regenerateStatic = () => {
      lastRenderedPng = '';
      const res = generateTikz(null, readStaticOpts());
      if (!res.code) {
        codeArea.value = '% Chưa có đối tượng hình học nào trên trang hiện tại để xuất mã TikZ.';
        statsEl.textContent = 'Hãy vẽ hình bằng công cụ Hình học MinNote (hoặc dùng AI Hình) rồi mở lại cửa sổ này.';
        renderValidation(validateTikz(''));
        return;
      }
      codeArea.value = res.code;
      const st = res.stats;
      statsEl.textContent =
        `Điểm: ${st.points} (${st.primaryPoints} gốc + ${st.symbolicPoints} tính bằng calc) • ` +
        `Hình: ${st.shapes} • Lưới: ${st.gridStep === 1 ? 'Số nguyên Z²' : 'Nửa nguyên (.5)'} • ` +
        `Sai số chuẩn hóa: ${(st.rmsError * 100).toFixed(1)}%`;
      renderValidation(res.validation);
    };

    const regenerateGraph = (syncDefaultsFromGraph) => {
      lastRenderedPng = '';
      const targetG = extractTargetGraph(pendingGraphObj);
      if (!targetG) {
        codeArea.value = '% Chưa có Đồ thị hàm số nào trên trang hiện tại để xuất mã TikZ.';
        statsEl.textContent = 'Hãy tạo Đồ thị hàm số (phím G) hoặc chọn 1 đồ thị trên bảng rồi bấm Xuất TikZ.';
        renderValidation(validateTikz(''));
        return;
      }
      if (syncDefaultsFromGraph) {
        el.querySelector('#mn-tikz-graph-grid').checked = !!targetG.grid;
        el.querySelector('#mn-tikz-graph-ticks').checked = !targetG.hideCoords;
      }
      const res = generateGraphTikz(targetG, readGraphOpts());
      if (!res.code) {
        codeArea.value = '% Đồ thị chưa có khung miền hợp lệ để xuất mã TikZ.';
        statsEl.textContent = 'Kiểm tra lại miền [xmin; xmax], [ymin; ymax] của đồ thị.';
        renderValidation(validateTikz(''));
        return;
      }
      codeArea.value = res.code;
      const st = res.stats;
      statsEl.textContent =
        `Đồ thị chuẩn ${st.engine === 'pgfplots' ? 'PGFPlots' : 'Đỗ Minh (tikz-domiinhmath)'} • ` +
        `Hàm: ${st.fns} • Điểm: ${st.points} • Tiệm cận: ${st.asymptotes} • Miền tích phân: ${st.areas}` +
        (st.scale && st.scale !== 1 ? ` • scale=${st.scale}` : '');
      renderValidation(res.validation);
    };

    const updateAnimBadge = () => {
      pfBadge.className = 'mn-v80-badge ok';
      pfBadge.textContent = animState.fmt === 'animate' ? '🎬 animateinline' : '🎬 BetaTikz \\t ∈ [0,1]';
    };

    const regenerateAnimated = () => {
      updateAnimBadge();
      const bridge = typeof window !== 'undefined' ? window.MinNoteMotionBridge : null;
      if (!bridge || typeof bridge.exportBetaTikzAnimated !== 'function') {
        animState.lastResult = null;
        codeArea.value = '% Chưa nạp mô-đun MinNoteMotionBridge.';
        statsEl.textContent = 'Mô-đun TikZ Chuyển Động chưa sẵn sàng.';
        animSummaryEl.textContent = '0 điểm • 0 nét • 0 bước';
        animTimelineEl.innerHTML = '<div class="mn-tikz-tl-empty">Chưa sẵn sàng</div>';
        animStepsEl.innerHTML = '';
        animEmptyBox.style.display = 'none';
        return;
      }

      const holdEndSec = Math.min(2.0, Math.max(0.6, Number((animState.durationSec * 0.125).toFixed(1))));
      const res = bridge.exportBetaTikzAnimated({
        fps: animState.fps,
        durationSec: animState.durationSec,
        holdEndSec,
        loop: animState.loop,
        preset: animState.preset || undefined,
        forcePreset: !!animState.preset,
        allowDemoFallback: !!animState.allowDemoFallback
      });

      if (!res || !res.outTikz) {
        animState.lastResult = null;
        codeArea.value =
          '% Trang hiện tại chưa có hình học nào để xuất TikZ Chuyển Động.\n' +
          '% Hãy vẽ hình trên bảng, mở "AI Hình" (Ctrl+Alt+G), hoặc bấm nút chèn hình mẫu ở cột bên phải.';
        statsEl.textContent = 'Chưa có hình học trên trang hiện tại • Có thể bấm nút chèn mẫu Chóp S.ABCD bên phải để thử ngay.';
        animSummaryEl.textContent = '0 điểm • 0 nét • 0 bước • 0 frames';
        animTimelineEl.innerHTML = '<div class="mn-tikz-tl-empty">Chưa có kịch bản chuyển động trên trang</div>';
        animStepsEl.innerHTML = '';
        animEmptyBox.style.display = 'flex';
        return;
      }

      animState.lastResult = res;
      animEmptyBox.style.display = 'none';
      codeArea.value = animState.fmt === 'animate' ? (res.animateInlineTex || res.outTikz) : res.outTikz;

      const st = res.stats || { points: 0, shapes: 0, steps: 0, fps: animState.fps, durationSec: animState.durationSec };
      const totalFrames = Math.round((st.fps || animState.fps) * (st.durationSec || animState.durationSec));
      const summaryStr = `${st.points} điểm • ${st.shapes} nét • ${st.steps} bước • ${totalFrames} frames`;
      animSummaryEl.textContent = summaryStr;
      statsEl.textContent =
        `Định dạng: ${animState.fmt === 'animate' ? 'LaTeX animateinline độc lập' : 'BetaTikz liên tục \\t ∈ [0,1]'} • ` +
        `${summaryStr} (${st.fps} FPS, ${st.durationSec}s${animState.loop ? ', lặp mượt' : ''})`;

      // Render visual timeline segments
      const timelineSteps = Array.isArray(res.timeline) ? res.timeline : [];
      const segHtml = timelineSteps.map((step, idx) => {
        const [t0, t1] = Array.isArray(step.tRange) ? step.tRange : [0, 0.1];
        const leftPct = (t0 * 100).toFixed(2);
        const rawWidth = Math.max(1.5, (t1 - t0) * 100);
        const widthPct = rawWidth.toFixed(2);
        const fx = ANIM_FX_CLASSES.has(step.effect) ? step.effect : 'draw';
        const stepTitle = step.customTitle || step.refId || `Bước ${idx + 1}`;
        const segLabel = rawWidth >= 5.2 ? `B${idx + 1}` : (rawWidth >= 2.8 ? `${idx + 1}` : '');
        return `<div class="mn-tikz-tl-seg fx-${fx}" style="left:${leftPct}%;width:${widthPct}%;" title="B${idx + 1} [${t0.toFixed(2)}..${t1.toFixed(2)}] (${escHtml(fx)}): ${escHtml(stepTitle)}">${segLabel}</div>`;
      });
      if (holdEndSec > 0 && animState.durationSec > 0) {
        const hRatio = Math.min(0.38, Math.max(0.04, holdEndSec / animState.durationSec));
        segHtml.push(
          `<div class="mn-tikz-tl-seg fx-hold" style="left:${((1 - hRatio) * 100).toFixed(2)}%;width:${(hRatio * 100).toFixed(2)}%;" title="Giữ khung cuối (${holdEndSec}s)">Hold</div>`
        );
      }
      animTimelineEl.innerHTML = segHtml.join('');

      animStepsEl.innerHTML = timelineSteps.map((step, idx) => {
        const [t0, t1] = Array.isArray(step.tRange) ? step.tRange : [0, 0.1];
        const fx = step.effect || 'draw';
        const stepTitle = step.customTitle || step.refId || `Bước ${idx + 1}`;
        return (
          `<div class="mn-tikz-step-row">` +
            `<span class="mn-tikz-step-t">[${t0.toFixed(2)}..${t1.toFixed(2)}]</span>` +
            `<span class="mn-tikz-step-fx">${escHtml(fx)}</span>` +
            `<span class="mn-tikz-step-lbl">${escHtml(stepTitle)}</span>` +
          `</div>`
        );
      }).join('');
    };

    const regenerate = () => {
      if (currentMode === 'animated') regenerateAnimated();
      else if (currentMode === 'graph') regenerateGraph(false);
      else regenerateStatic();
    };

    const applyModeUI = (mode, opts) => {
      currentMode = mode === 'animated' ? 'animated' : (mode === 'graph' ? 'graph' : 'static');
      if (opts && typeof opts === 'object') {
        if (opts.graph !== undefined) pendingGraphObj = opts.graph || null;
        if (opts.onApplyGraph !== undefined) pendingOnApplyGraph = typeof opts.onApplyGraph === 'function' ? opts.onApplyGraph : null;
        if (opts.fmt === 'animate' || opts.fmt === 'out_tikz') animState.fmt = opts.fmt;
        if (Number.isFinite(Number(opts.fps)) && Number(opts.fps) > 0) animState.fps = Number(opts.fps);
        if (Number.isFinite(Number(opts.durationSec)) && Number(opts.durationSec) > 0) animState.durationSec = Number(opts.durationSec);
        if (opts.preset !== undefined) animState.preset = String(opts.preset || '');
        if (opts.loop !== undefined) animState.loop = !!opts.loop;
        animState.allowDemoFallback = !!opts.allowDemoFallback;
      } else {
        animState.allowDemoFallback = false;
      }

      const isAnim = currentMode === 'animated';
      const isGraph = currentMode === 'graph';
      const isStatic = currentMode === 'static';
      tabStaticBtn.classList.toggle('active', isStatic);
      tabStaticBtn.setAttribute('aria-selected', String(isStatic));
      tabGraphBtn.classList.toggle('active', isGraph);
      tabGraphBtn.setAttribute('aria-selected', String(isGraph));
      tabAnimBtn.classList.toggle('active', isAnim);
      tabAnimBtn.setAttribute('aria-selected', String(isAnim));

      staticOptsEl.style.display = isStatic ? 'flex' : 'none';
      graphOptsEl.style.display = isGraph ? 'flex' : 'none';
      animOptsEl.style.display = isAnim ? 'flex' : 'none';
      staticSideEl.style.display = isAnim ? 'none' : 'flex';
      animSideEl.style.display = isAnim ? 'flex' : 'none';
      footStaticEl.style.display = isAnim ? 'none' : 'flex';
      footAnimEl.style.display = isAnim ? 'flex' : 'none';
      if (applyGraphBtn) applyGraphBtn.style.display = isGraph ? 'inline-flex' : 'none';

      if (isAnim) {
        el.querySelectorAll('[data-anim-fmt]').forEach((btn) => {
          btn.classList.toggle('active', btn.dataset.animFmt === animState.fmt);
        });
        const fpsSel = el.querySelector('#mn-tikz-anim-fps');
        const durSel = el.querySelector('#mn-tikz-anim-dur');
        const preSel = el.querySelector('#mn-tikz-anim-preset');
        const loopChk = el.querySelector('#mn-tikz-anim-loop');
        if (fpsSel && [...fpsSel.options].some((o) => Number(o.value) === animState.fps)) fpsSel.value = String(animState.fps);
        if (durSel && [...durSel.options].some((o) => Number(o.value) === animState.durationSec)) durSel.value = String(animState.durationSec);
        if (preSel) preSel.value = animState.preset;
        if (loopChk) loopChk.checked = animState.loop;
      }

      if (isGraph) {
        el.querySelectorAll('[data-graph-engine]').forEach((btn) => {
          btn.classList.toggle('active', btn.dataset.graphEngine === graphOptsState.engine);
        });
        regenerateGraph(true);
      } else {
        regenerate();
      }
    };

    tabStaticBtn.addEventListener('click', () => applyModeUI('static'));
    tabGraphBtn.addEventListener('click', () => applyModeUI('graph'));
    tabAnimBtn.addEventListener('click', () => applyModeUI('animated'));

    codeArea.addEventListener('input', () => {
      if (currentMode === 'static' || currentMode === 'graph') {
        renderValidation(validateTikz(codeArea.value));
      }
    });

    ['#mn-tikz-opt-strict', '#mn-tikz-opt-foreach', '#mn-tikz-opt-dots', '#mn-tikz-opt-hatch'].forEach((id) => {
      el.querySelector(id).addEventListener('change', () => {
        if (currentMode === 'static') regenerateStatic();
      });
    });

    el.querySelectorAll('[data-graph-engine]').forEach((btn) => {
      btn.addEventListener('click', () => {
        graphOptsState.engine = btn.dataset.graphEngine === 'pgfplots' ? 'pgfplots' : 'tikz';
        el.querySelectorAll('[data-graph-engine]').forEach((b) => b.classList.toggle('active', b === btn));
        if (currentMode === 'graph') regenerateGraph(false);
      });
    });

    ['#mn-tikz-graph-scale', '#mn-tikz-graph-colors', '#mn-tikz-graph-grid', '#mn-tikz-graph-ticks', '#mn-tikz-graph-hatch', '#mn-tikz-graph-eqs'].forEach((id) => {
      el.querySelector(id).addEventListener('change', () => {
        if (currentMode === 'graph') regenerateGraph(false);
      });
    });

    el.querySelectorAll('[data-anim-fmt]').forEach((btn) => {
      btn.addEventListener('click', () => {
        animState.fmt = btn.dataset.animFmt === 'animate' ? 'animate' : 'out_tikz';
        el.querySelectorAll('[data-anim-fmt]').forEach((b) => b.classList.toggle('active', b === btn));
        if (animState.lastResult && animState.lastResult.outTikz) {
          updateAnimBadge();
          codeArea.value = animState.fmt === 'animate'
            ? (animState.lastResult.animateInlineTex || animState.lastResult.outTikz)
            : animState.lastResult.outTikz;
          const st = animState.lastResult.stats || {};
          const totalFrames = Math.round((st.fps || animState.fps) * (st.durationSec || animState.durationSec));
          statsEl.textContent =
            `Định dạng: ${animState.fmt === 'animate' ? 'LaTeX animateinline độc lập' : 'BetaTikz liên tục \\t ∈ [0,1]'} • ` +
            `${st.points || 0} điểm • ${st.shapes || 0} nét • ${st.steps || 0} bước • ${totalFrames} frames`;
        } else {
          regenerateAnimated();
        }
      });
    });

    el.querySelector('#mn-tikz-anim-fps').addEventListener('change', (e) => {
      animState.fps = parseInt(e.target.value, 10) || 24;
      if (currentMode === 'animated') regenerateAnimated();
    });
    el.querySelector('#mn-tikz-anim-dur').addEventListener('change', (e) => {
      animState.durationSec = parseFloat(e.target.value) || 8;
      if (currentMode === 'animated') regenerateAnimated();
    });
    el.querySelector('#mn-tikz-anim-preset').addEventListener('change', (e) => {
      animState.preset = e.target.value || '';
      if (currentMode === 'animated') regenerateAnimated();
    });
    el.querySelector('#mn-tikz-anim-loop').addEventListener('change', (e) => {
      animState.loop = !!e.target.checked;
      if (currentMode === 'animated') regenerateAnimated();
    });

    el.querySelector('#mn-tikz-anim-load-demo').addEventListener('click', () => {
      const bridge = window.MinNoteMotionBridge;
      if (!bridge || typeof bridge.importMotionJson !== 'function' || !bridge.QUICK_SAMPLES || !bridge.QUICK_SAMPLES.pyramid3d) {
        toast('Chưa nạp mô-đun mẫu hình học MinNoteMotionBridge.');
        return;
      }
      try {
        bridge.importMotionJson(bridge.QUICK_SAMPLES.pyramid3d, { autoPlay: false });
        regenerateAnimated();
        toast('✨ Đã chèn mẫu Chóp S.ABCD lên bảng và tạo mã TikZ Chuyển Động!');
      } catch (err) {
        toast('Lỗi nạp hình mẫu: ' + (err.message || err));
      }
    });

    el.querySelector('#mn-tikz-regen').addEventListener('click', () => {
      if (currentMode === 'graph' && !document.querySelector('.mn-geo-graph-dlg')) {
        pendingGraphObj = null;
      }
      regenerate();
    });

    // Static & Graph Footer Actions
    el.querySelector('#mn-tikz-copy').addEventListener('click', () => {
      copyEditorText(codeArea.value, codeArea, currentMode === 'graph' ? '📋 Đã sao chép mã TikZ Đồ thị chuẩn DoMinhMath!' : '📋 Đã sao chép mã TikZ chuẩn DoMinhMath!');
    });

    el.querySelector('#mn-tikz-save').addEventListener('click', () => {
      const txt = codeArea.value.trim();
      if (!txt) return;
      const prefix = currentMode === 'graph' ? 'minnote_graph_' : 'minnote_figure_';
      saveMediaOrBlob(txt, `${prefix}${Date.now().toString(36)}.tex`, '.tex', 'text/plain;charset=utf-8');
    });

    el.querySelector('#mn-tikz-compile').addEventListener('click', async () => {
      const txt = codeArea.value.trim();
      if (!txt) return;
      if (!window.noteRenderer || typeof window.noteRenderer.renderTikz !== 'function') {
        stageEl.className = 'mn-tikz-preview-stage empty';
        stageEl.innerHTML = '<div style="max-width:300px;line-height:1.55;">Trình biên dịch TeX/TikZ trực tiếp chỉ khả dụng trên ứng dụng MinNote Windows có cài TeX Live / MiKTeX.</div>';
        return;
      }
      const btn = el.querySelector('#mn-tikz-compile');
      btn.disabled = true;
      btn.textContent = '⏳ Đang biên dịch...';
      stageEl.className = 'mn-tikz-preview-stage empty';
      stageEl.innerHTML = '<div>Đang biên dịch bằng pdflatex...</div>';
      try {
        const res = await window.noteRenderer.renderTikz(txt);
        if (res && res.src) {
          lastRenderedPng = res.src;
          stageEl.className = 'mn-tikz-preview-stage';
          stageEl.innerHTML = `<img src="${res.src}" alt="TikZ Preview" />`;
          toast('✓ Biên dịch xem trước TikZ thành công!');
        } else {
          stageEl.innerHTML = '<div>Không nhận được ảnh biên dịch từ pdflatex.</div>';
        }
      } catch (err) {
        stageEl.className = 'mn-tikz-preview-stage empty';
        stageEl.innerHTML = `<div style="max-width:320px;line-height:1.5;color:var(--mn80-danger);">Lỗi biên dịch TikZ: ${escHtml(err.message || err)}</div>`;
      } finally {
        btn.disabled = false;
        btn.textContent = '▶ Biên dịch xem thử';
      }
    });

    if (applyGraphBtn) {
      applyGraphBtn.addEventListener('click', () => {
        const txt = codeArea.value.trim();
        if (!txt) {
          toast('Chưa có mã TikZ đồ thị để áp dụng.');
          return;
        }
        const parsed = parseTikzToGraph(txt);
        if (!parsed) {
          toast('Không nhận diện được đồ thị hàm số hợp lệ trong mã TikZ này.');
          return;
        }
        if (typeof pendingOnApplyGraph === 'function') {
          const cb = pendingOnApplyGraph;
          close();
          cb(parsed);
          toast(`✓ Đã đồng bộ ngược ${parsed.fns.length} hàm số từ TikZ vào Đồ thị!`);
          return;
        }
        const b = getBoard();
        if (b) {
          const selIt = typeof b.selectedItem === 'function' ? b.selectedItem() : null;
          if (selIt && selIt.item && selIt.item.type === 'graph' && typeof b.replaceItem === 'function') {
            b.replaceItem(selIt.page, { ...parsed, id: selIt.item.id, x: selIt.item.x, y: selIt.item.y, w: selIt.item.w, h: selIt.item.h });
            close();
            toast(`✓ Đã cập nhật Đồ thị đang chọn (${parsed.fns.length} hàm) từ mã TikZ!`);
            return;
          }
          if (typeof b.insertItem === 'function') {
            const genId = (window.__mnAiGeoKernel && typeof window.__mnAiGeoKernel.nt === 'function')
              ? window.__mnAiGeoKernel.nt
              : () => 'g_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
            b.insertItem({ ...parsed, id: genId(), type: 'graph', x: 0, y: 0 });
            close();
            toast(`✓ Đã chèn Đồ thị sống (${parsed.fns.length} hàm) từ mã TikZ lên bảng!`);
            return;
          }
        }
        toast('Không tìm thấy bảng vẽ để áp dụng Đồ thị.');
      });
    }

    el.querySelector('#mn-tikz-ai').addEventListener('click', async () => {
      const txt = codeArea.value.trim();
      if (!txt) return;
      if (!window.MinNoteMeaSync || typeof window.MinNoteMeaSync.executeAiPrompt !== 'function') {
        toast('Chưa kết nối mô-đun AI MatrixExamAI Pro.');
        return;
      }
      const btn = el.querySelector('#mn-tikz-ai');
      btn.disabled = true;
      btn.textContent = '✨ AI đang tối ưu...';
      try {
        const isGraphMode = currentMode === 'graph';
        const res = await window.MinNoteMeaSync.executeAiPrompt(
          (isGraphMode
            ? 'Hãy tối ưu mã TikZ đồ thị hàm số sau giữ nguyên chính xác hàm số, tiệm cận, điểm và miền tích phân:\n\n'
            : 'Hãy tối ưu mã TikZ sau giữ nguyên chính xác hình học và nhãn điểm:\n\n') + txt,
          isGraphMode ? DOMIINH_AI_GRAPH_PROMPT : DOMIINH_AI_SYSTEM_PROMPT,
          { timeoutMs: 180000 }
        );
        const cleaned = extractTikzBlock(res && res.content);
        if (cleaned && cleaned.includes('\\begin{tikzpicture}')) {
          codeArea.value = cleaned;
          renderValidation(validateTikz(cleaned));
          toast(`✨ AI (${res.provider || 'MEA'}) đã tối ưu mã TikZ chuẩn DoMinhMath!`);
        } else {
          toast('AI không trả về khối tikzpicture hợp lệ.');
        }
      } catch (err) {
        toast('Lỗi AI tối ưu TikZ: ' + (err.message || err));
      } finally {
        btn.disabled = false;
        btn.textContent = '✨ AI tối ưu chuẩn MEA v5';
      }
    });

    el.querySelector('#mn-tikz-push').addEventListener('click', async () => {
      const txt = codeArea.value.trim();
      if (!txt || !txt.includes('\\begin{tikzpicture}')) {
        toast('Cần mã TikZ hợp lệ trước khi đẩy sang MatrixExamAI Pro.');
        return;
      }
      if (!window.MinNoteMeaSync || typeof window.MinNoteMeaSync.pushCurrentFigure !== 'function') {
        toast('Chưa nạp mô-đun đồng bộ MatrixExamAI Pro.');
        return;
      }
      const btn = el.querySelector('#mn-tikz-push');
      btn.disabled = true;
      btn.textContent = '⏳ Đang đẩy sang MEA...';
      try {
        await window.MinNoteMeaSync.pushCurrentFigure({
          tikzCode: txt,
          pngDataUrl: lastRenderedPng || undefined,
          tags: currentMode === 'graph' ? ['MinNote', 'TikZ', 'DoThi'] : ['MinNote', 'TikZ']
        });
      } catch (err) {
        toast('Lỗi đẩy sang Kho hình MEA: ' + (err.message || err));
      } finally {
        btn.disabled = false;
        btn.textContent = '📤 Đẩy sang Kho hình MatrixExamAI Pro';
      }
    });

    // Animated Footer Actions
    el.querySelector('#mn-tikz-anim-copy').addEventListener('click', () => {
      const txt = codeArea.value.trim();
      if (!txt || !txt.includes('\\begin{tikzpicture}')) {
        toast('Chưa có mã TikZ Động trên trang để sao chép.');
        return;
      }
      const label = animState.fmt === 'animate'
        ? '📋 Đã sao chép mã LaTeX animateinline!'
        : '📋 Đã sao chép mã TikZ Động (out_tikz \\t ∈ [0,1])!';
      copyEditorText(txt, codeArea, label);
    });

    el.querySelector('#mn-tikz-anim-save-tex').addEventListener('click', () => {
      const txt = codeArea.value.trim();
      if (!txt || !txt.includes('\\begin{tikzpicture}')) {
        toast('Chưa có mã TikZ Động trên trang để lưu .tex.');
        return;
      }
      const prefix = animState.fmt === 'animate' ? 'minnote_animate_' : 'minnote_betatikz_';
      saveMediaOrBlob(txt, `${prefix}${Date.now().toString(36)}.tex`, '.tex', 'text/plain;charset=utf-8');
    });

    el.querySelector('#mn-tikz-anim-save-bt').addEventListener('click', () => {
      if (!animState.lastResult || !animState.lastResult.betatikzProject) {
        toast('Chưa có hình học trên trang để xuất gói .betatikz.json.');
        return;
      }
      const jsonStr = JSON.stringify(animState.lastResult.betatikzProject, null, 2);
      saveMediaOrBlob(jsonStr, `minnote_betatikz_${Date.now().toString(36)}.betatikz.json`, '.json', 'application/json;charset=utf-8');
    });

    el.querySelector('#mn-tikz-anim-video').addEventListener('click', () => {
      if (window.MinNoteReplayExporter && typeof window.MinNoteReplayExporter.openModal === 'function') {
        close();
        window.MinNoteReplayExporter.openModal(null);
      } else {
        toast('Mô-đun xuất Video MP4 / GIF chưa sẵn sàng.');
      }
    });

    el._regenerate = regenerate;
    el._applyModeUI = applyModeUI;
    return el;
  }

  function setMode(mode, opts) {
    const el = ensureModal();
    if (typeof el._applyModeUI === 'function') {
      const m = mode === 'animated' ? 'animated' : (mode === 'graph' ? 'graph' : 'static');
      el._applyModeUI(m, opts);
    }
  }

  function openModal(opts) {
    const el = ensureModal();
    let requestedMode = 'static';
    if (opts && (opts.mode === 'animated' || opts.mode === 'betatikz')) {
      requestedMode = 'animated';
    } else if (opts && (opts.mode === 'graph' || opts.graph)) {
      requestedMode = 'graph';
    } else if (!opts || !opts.mode) {
      pendingGraphObj = null;
      const b = getBoard();
      const selIt = b && typeof b.selectedItem === 'function' ? b.selectedItem() : null;
      if (selIt && selIt.item && selIt.item.type === 'graph') {
        requestedMode = 'graph';
      } else {
        const hasGeo = !!(extractTargetGeo(null) && Object.keys(extractTargetGeo(null).points || {}).length > 0);
        const hasGraph = !!extractTargetGraph(null);
        if (!hasGeo && hasGraph) requestedMode = 'graph';
      }
    }
    if (typeof el._applyModeUI === 'function') {
      el._applyModeUI(requestedMode, opts);
    } else if (typeof el._regenerate === 'function') {
      el._regenerate();
    }
    el.classList.add('open');
    return el;
  }

  function closeModal() {
    if (modalBackdrop) modalBackdrop.classList.remove('open');
  }

  function isOpen() {
    return !!(modalBackdrop && modalBackdrop.classList.contains('open'));
  }

  function getMode() {
    return currentMode;
  }

  const api = {
    openModal,
    closeModal,
    setMode,
    getMode,
    isOpen,
    generateTikz,
    generateGraphTikz,
    parseTikzToGraph,
    isGraphTikz,
    extractTargetGraph,
    validateTikz,
    evalGeo,
    formatShapeLabelTex
  };

  if (typeof window !== 'undefined') {
    window.MinNoteTikzExport = api;
  }
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this);
/* [DM-COPYRIGHT-CORE: DoMiinhMath] Copyright (c) 2026 Đỗ Miinh Math — MinNote Proprietary (TDM-Reservation: 1). */
