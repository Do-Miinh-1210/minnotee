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
 * Mục "Bản quyền" trong Cài đặt (điện thoại / iPad / PWA): đếm ngược ngày-giờ-phút đến khi
 * hết hạn dùng thử, Mã thiết bị, nút Gia hạn qua Zalo, ô nhập khóa gia hạn MNTRIAL-...
 * Bundle (index-*.js) gắn <section class="mn-lic-settings"> rồi gọi mount(section).
 * Chỉ bật khi minnote-mobile-license.js đang chạy (Windows WPF có bản quyền riêng bằng C#).
 */
(function (root) {
  'use strict';

  const TICK_MS = 15 * 1000;
  const URGENT_MS = 6 * 60 * 60 * 1000;
  const MIN_MS = 60 * 1000;
  const DAY_MIN = 24 * 60;

  /** { expired, days, hours, minutes, urgent } or null when there is no end date. */
  function countdownParts(expiresMs, nowMs) {
    if (typeof expiresMs !== 'number' || !Number.isFinite(expiresMs)) return null;
    const remMs = expiresMs - nowMs;
    if (remMs <= 0) return { expired: true, days: 0, hours: 0, minutes: 0, urgent: true };
    const totalMin = Math.ceil(remMs / MIN_MS);
    return {
      expired: false,
      days: Math.floor(totalMin / DAY_MIN),
      hours: Math.floor((totalMin % DAY_MIN) / 60),
      minutes: totalMin % 60,
      urgent: remMs <= URGENT_MS
    };
  }

  function pad2(n) {
    return String(n).padStart(2, '0');
  }

  function formatDateTime(ms) {
    const d = new Date(ms);
    return pad2(d.getHours()) + ':' + pad2(d.getMinutes()) + ' ' +
      pad2(d.getDate()) + '/' + pad2(d.getMonth() + 1) + '/' + d.getFullYear();
  }

  /** What the section shows for a license state, as plain data (tested in scripts/test_license_settings.js). */
  function panelModel(state, nowMs) {
    const s = state || {};
    const cd = countdownParts(s.expiresMs, nowMs);
    const paid = s.mode === 'cloud';
    let lead = paid ? 'Bản quyền không thời hạn' : '';
    if (cd) lead = cd.expired ? 'Đã hết hạn' : (paid ? 'Bản quyền còn' : 'Dùng thử còn');
    return {
      title: s.title || 'Bản quyền MinNote',
      lead: lead,
      units: cd && !cd.expired
        ? [{ n: cd.days, label: 'ngày' }, { n: cd.hours, label: 'giờ' }, { n: cd.minutes, label: 'phút' }]
        : [],
      until: cd ? 'Hết hạn lúc ' + formatDateTime(s.expiresMs) : '',
      tone: !cd ? 'ok' : (cd.expired ? 'expired' : (cd.urgent ? 'urgent' : 'ok')),
      machineId: s.machineId || '----'
    };
  }

  function esc(v) {
    return String(v).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  function statusHtml(m) {
    const units = m.units.map(function (u) {
      return '<div class="mn-lic-unit"><b>' + esc(u.n) + '</b><span>' + esc(u.label) + '</span></div>';
    }).join('');
    return '<div class="mn-lic-title">' + esc(m.title) + '</div>' +
      (m.lead ? '<div class="mn-lic-lead">' + esc(m.lead) + '</div>' : '') +
      (units ? '<div class="mn-lic-countdown" data-mn-lic="countdown">' + units + '</div>' : '') +
      (m.until ? '<div class="mn-lic-until">' + esc(m.until) + '</div>' : '') +
      '<div class="mn-lic-mid">Mã thiết bị: <strong>' + esc(m.machineId) + '</strong>' +
      '<button type="button" data-mn-lic="copy">Chép</button></div>';
  }

  function skeletonHtml(zaloUrl) {
    return '<h4>Bản quyền</h4>' +
      '<div class="mn-lic-status" data-mn-lic="status"></div>' +
      '<div class="row mn-lic-actions">' +
      '<a class="mn-lic-extend" data-mn-lic="extend" href="' + esc(zaloUrl) + '" target="_blank" rel="noopener">Gia hạn</a>' +
      '<button type="button" data-mn-lic="recheck">Kiểm tra lại</button>' +
      '</div>' +
      '<div class="mn-lic-hint">Gia hạn: Mã thiết bị được chép sẵn, mở Zalo Admin, dán mã vào tin nhắn để nhận khóa gia hạn hoặc mua bản quyền.</div>' +
      '<label class="mn-lic-key-lbl">Khóa gia hạn từ Admin (MNTRIAL-...)</label>' +
      '<div class="row mn-lic-key-row">' +
      '<input type="text" data-mn-lic="key" placeholder="Dán khóa MNTRIAL-..." autocomplete="off" spellcheck="false">' +
      '<button type="button" class="primary" data-mn-lic="redeem">Kích hoạt</button>' +
      '</div>' +
      '<div class="mn-lic-msg" data-mn-lic="msg" role="status"></div>';
  }

  function copyText(text) {
    try {
      const nav = root.navigator;
      if (nav && nav.clipboard && typeof nav.clipboard.writeText === 'function') {
        return nav.clipboard.writeText(text).then(function () { return true; }, function () { return false; });
      }
    } catch (_) { /* clipboard blocked: the message still shows the code */ }
    return Promise.resolve(false);
  }

  function create(api) {
    function paint(el) {
      const box = el.querySelector('[data-mn-lic="status"]');
      if (!box) return;
      const m = panelModel(api.getState(), Date.now());
      box.innerHTML = statusHtml(m);
      el.classList.toggle('is-urgent', m.tone === 'urgent');
      el.classList.toggle('is-expired', m.tone === 'expired');
    }

    function say(el, text, ok) {
      const msg = el.querySelector('[data-mn-lic="msg"]');
      if (!msg) return;
      msg.textContent = text || '';
      msg.className = 'mn-lic-msg ' + (ok ? 'is-ok' : 'is-err');
    }

    async function onClick(el, ev) {
      const target = ev.target && ev.target.closest ? ev.target.closest('[data-mn-lic]') : null;
      if (!target) return;
      const role = target.getAttribute('data-mn-lic');
      const mid = api.getState().machineId || '';
      if (role === 'copy') {
        const ok = await copyText(mid);
        say(el, ok ? 'Đã chép Mã thiết bị ' + mid + '.' : 'Mã thiết bị: ' + mid + ' (chép tay giúp).', true);
      } else if (role === 'extend') {
        // the link itself opens Zalo; copying first lets the user paste the code straight away
        const ok = await copyText(mid);
        say(el, (ok ? 'Đã chép Mã thiết bị ' + mid + '. ' : 'Mã thiết bị: ' + mid + '. ') +
          'Dán vào Zalo gửi Admin để gia hạn, có khóa thì dán vào ô bên dưới.', true);
      } else if (role === 'recheck') {
        target.disabled = true;
        try {
          const st = await api.refresh(true);
          say(el, (st && st.reason) || api.getState().reason || '', !!(st && st.allowed));
        } finally {
          target.disabled = false;
          paint(el);
        }
      } else if (role === 'redeem') {
        const input = el.querySelector('[data-mn-lic="key"]');
        target.disabled = true;
        try {
          const res = await api.redeemGiftKey(input ? input.value : '');
          say(el, res && res.message, !!(res && res.ok));
          if (res && res.ok && input) input.value = '';
        } finally {
          target.disabled = false;
          paint(el);
        }
      }
    }

    /** Idempotent: React calls the ref on every render. */
    function mount(el) {
      if (!el || typeof el.querySelector !== 'function') return;
      if (!el.__mnLicMounted) {
        el.__mnLicMounted = true;
        const contact = api.contact || {};
        el.innerHTML = skeletonHtml(contact.zalo || 'https://zalo.me/');
        el.addEventListener('click', function (ev) {
          onClick(el, ev).catch(function (err) { say(el, String((err && err.message) || err), false); });
        });
        const timer = root.setInterval(function () {
          if (!el.isConnected) { root.clearInterval(timer); return; }
          paint(el);
        }, TICK_MS);
      }
      paint(el);
    }

    return { mount: mount };
  }

  const helpers = { countdownParts: countdownParts, panelModel: panelModel, formatDateTime: formatDateTime };
  const api = root.__minnoteMobileLicense;
  if (api && typeof api.getState === 'function') {
    root.__minnoteLicenseSettings = Object.assign({ mount: create(api).mount }, helpers);
  } else {
    root.__minnoteLicenseSettingsHelpers = helpers; // tests + WPF: no section in Cài đặt
  }
})(typeof window !== 'undefined' ? window : globalThis);
/* [DM-COPYRIGHT-CORE: DoMiinhMath] Copyright (c) 2026 Đỗ Miinh Math — MinNote Proprietary (TDM-Reservation: 1). */
