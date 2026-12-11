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
/* ============================================================================
   MinNote Mobile Environment (iPad / iPhone / Android, PWA install state)
   - iPadOS 13+ Safari reports itself as "Macintosh": detect via touch points
   - Form factor (phone / tablet / desktop) for html.mn-mobile-* classes
   - "Thêm vào MH chính" install card for iOS Safari & in-app browsers
   - Loaded before minnote-mobile-bridge.js; DOM work is inert on Windows WPF
   ============================================================================ */
(function (root) {
  'use strict';

  const PHONE_MAX_WIDTH = 640;
  const TABLET_MAX_WIDTH = 1180;
  const HINT_SNOOZE_MS = 3 * 24 * 60 * 60 * 1000;
  const LS_HINT_UNTIL = 'mn_ios_install_hint_until_v1';
  const HINT_ID = 'mn-ios-install-hint';

  const IN_APP_BROWSERS = [
    { re: /Zalo/i, name: 'Zalo' },
    { re: /FBAN|FBAV|FB_IAB|FBIOS/i, name: 'Facebook' },
    { re: /Instagram/i, name: 'Instagram' },
    { re: /musical_ly|TikTok|BytedanceWebview/i, name: 'TikTok' },
    { re: /\bLine\//i, name: 'LINE' }
  ];

  /**
   * Pure device classification (no DOM access) so it can be unit-tested in Node.
   * @param {{ua?: string, platform?: string, maxTouchPoints?: number, width?: number,
   *   navigatorStandalone?: boolean, displayModeStandalone?: boolean}} env
   */
  function classifyDevice(env) {
    const e = env || {};
    const ua = String(e.ua || '');
    const platform = String(e.platform || '');
    const touchPoints = Number(e.maxTouchPoints) || 0;
    const width = Number(e.width) || 1280;

    const looksLikeMac = /Macintosh/i.test(ua) || platform === 'MacIntel';
    const isIpad = /iPad/i.test(ua) || (looksLikeMac && touchPoints > 1);
    const isIphone = !isIpad && /iPhone|iPod/i.test(ua);
    const isIos = isIpad || isIphone;
    const isAndroid = !isIos && /Android/i.test(ua);
    const isAndroidTablet = isAndroid && !/Mobile/i.test(ua);
    const isStandalone = e.navigatorStandalone === true || e.displayModeStandalone === true;

    let inAppName = '';
    for (let i = 0; i < IN_APP_BROWSERS.length && !inAppName; i++) {
      if (IN_APP_BROWSERS[i].re.test(ua)) inAppName = IN_APP_BROWSERS[i].name;
    }

    let formFactor;
    if (width <= PHONE_MAX_WIDTH) formFactor = 'phone';
    else if (isIpad || isAndroidTablet || width <= TABLET_MAX_WIDTH) formFactor = 'tablet';
    else formFactor = 'desktop';

    let deviceKind = 'other';
    if (isIpad) deviceKind = 'ipad';
    else if (isIphone) deviceKind = 'iphone';
    else if (isAndroidTablet) deviceKind = 'android-tablet';
    else if (isAndroid) deviceKind = 'android';

    return {
      isIpad: isIpad,
      isIphone: isIphone,
      isIos: isIos,
      isAndroid: isAndroid,
      isStandalone: isStandalone,
      isInAppBrowser: !!inAppName,
      inAppName: inAppName,
      formFactor: formFactor,
      deviceKind: deviceKind,
      // iPad with Magic Keyboard / trackpad reports (pointer: fine) and can be 1376px wide
      forceMobileUi: isIos
    };
  }

  /** Install card only for iOS web (Safari / in-app browser) that is not yet on the Home Screen. */
  function shouldShowIosInstallHint(dev, opts) {
    const o = opts || {};
    if (!dev || o.isWpf || o.isNative) return false;
    if (!dev.isIos || dev.isStandalone) return false;
    const until = Number(o.dismissedUntilMs) || 0;
    return !(until > (Number(o.nowMs) || 0));
  }

  function getIosInstallSteps(dev) {
    const where = dev && dev.isIpad ? 'góc trên bên phải' : 'thanh dưới cùng';
    const share = 'Chạm nút Chia sẻ (ô vuông có mũi tên ↑) ở ' + where + ' — nếu không thấy, chạm nút ••• trước.';
    const add = 'Chọn "Thêm vào MH chính" rồi bấm "Thêm".';
    const open = 'Mở MinNote từ biểu tượng mới trên màn hình chính.';
    if (dev && dev.isInAppBrowser) {
      return [
        'Bạn đang mở trong ' + dev.inAppName + ': chạm ••• rồi chọn "Mở bằng Safari" (hoặc "Mở trong trình duyệt").',
        share,
        add,
        open
      ];
    }
    return [share, add, open];
  }

  // ---------------------------------------------------------------------------
  // Browser-only part
  // ---------------------------------------------------------------------------
  const hasDom = typeof root.document !== 'undefined' && typeof root.navigator !== 'undefined';

  function isWpf() {
    return !!root.__isMinNoteWebView2;
  }

  function isCapacitorNative() {
    const cap = root.Capacitor;
    try { return !!(cap && typeof cap.isNativePlatform === 'function' && cap.isNativePlatform()); } catch (_) { return false; }
  }

  function matches(query) {
    try { return !!(root.matchMedia && root.matchMedia(query).matches); } catch (_) { return false; }
  }

  function getDevice() {
    if (!hasDom) return classifyDevice({});
    const nav = root.navigator;
    const docEl = root.document.documentElement;
    return classifyDevice({
      ua: nav.userAgent,
      platform: nav.platform,
      maxTouchPoints: nav.maxTouchPoints,
      width: root.innerWidth || (docEl && docEl.clientWidth) || 1280,
      navigatorStandalone: nav.standalone === true,
      displayModeStandalone: matches('(display-mode: standalone)') || matches('(display-mode: fullscreen)')
    });
  }

  function readSnoozeUntil() {
    try { return Number(root.localStorage.getItem(LS_HINT_UNTIL)) || 0; } catch (_) { return 0; }
  }

  function snoozeHint() {
    try { root.localStorage.setItem(LS_HINT_UNTIL, String(Date.now() + HINT_SNOOZE_MS)); } catch (_) {}
  }

  function el(tag, className, text) {
    const node = root.document.createElement(tag);
    if (className) node.className = className;
    if (text) node.textContent = text;
    return node;
  }

  function closeInstallHint() {
    const card = root.document.getElementById(HINT_ID);
    if (card) card.remove();
  }

  function buildInstallHint(dev) {
    const card = el('section', 'mn-ios-hint');
    card.id = HINT_ID;
    card.setAttribute('role', 'region');
    card.setAttribute('aria-label', 'Hướng dẫn cài MinNote lên màn hình chính');

    const head = el('div', 'mn-ios-hint-head');
    const icon = el('img', 'mn-ios-hint-icon');
    icon.src = './assets/icons/icon-180.png';
    icon.alt = '';
    icon.width = 40;
    icon.height = 40;
    const titles = el('div', 'mn-ios-hint-titles');
    titles.appendChild(el('strong', 'mn-ios-hint-title', 'Cài MinNote lên ' + (dev.isIpad ? 'iPad' : 'iPhone')));
    titles.appendChild(el('span', 'mn-ios-hint-sub', 'Toàn màn hình • dùng được khi mất mạng • giữ cố định Mã thiết bị'));
    head.appendChild(icon);
    head.appendChild(titles);
    card.appendChild(head);

    const list = el('ol', 'mn-ios-hint-steps');
    getIosInstallSteps(dev).forEach(function (step) { list.appendChild(el('li', '', step)); });
    card.appendChild(list);

    card.appendChild(el('p', 'mn-ios-hint-note',
      'Dùng thử trong tab trình duyệt và trong ứng dụng đã cài được tính riêng. Khi mua bản quyền, hãy gửi Admin Mã thiết bị hiển thị trong ứng dụng đã cài.'));

    const actions = el('div', 'mn-ios-hint-actions');
    const later = el('button', 'mn-ios-hint-btn', 'Để sau');
    later.type = 'button';
    later.addEventListener('click', function () {
      snoozeHint();
      closeInstallHint();
    });
    actions.appendChild(later);
    card.appendChild(actions);
    return card;
  }

  function showInstallHint(force) {
    if (!hasDom || !root.document.body) return false;
    const dev = getDevice();
    const allowed = shouldShowIosInstallHint(dev, {
      isWpf: isWpf(),
      isNative: isCapacitorNative(),
      nowMs: Date.now(),
      dismissedUntilMs: force ? 0 : readSnoozeUntil()
    });
    if (!allowed || root.document.getElementById(HINT_ID)) return false;
    root.document.body.appendChild(buildInstallHint(dev));
    return true;
  }

  function requestPersistentStorage() {
    const dev = getDevice();
    if (!(dev.isIos || dev.isAndroid)) return; // Firefox desktop would show a permission prompt
    const storage = root.navigator.storage;
    if (!storage || typeof storage.persist !== 'function') return;
    storage.persist().catch(function () {});
  }

  function onReady() {
    if (isWpf() || isCapacitorNative()) return;
    requestPersistentStorage();
    showInstallHint(false);
  }

  root.__minnoteMobileEnv = {
    classifyDevice: classifyDevice,
    shouldShowIosInstallHint: shouldShowIosInstallHint,
    getIosInstallSteps: getIosInstallSteps,
    getDevice: getDevice,
    showInstallHint: showInstallHint,
    closeInstallHint: closeInstallHint
  };

  if (!hasDom || isWpf()) return;
  if (root.document.readyState === 'loading') {
    root.document.addEventListener('DOMContentLoaded', onReady, { once: true });
  } else {
    onReady();
  }
})(typeof window !== 'undefined' ? window : globalThis);
/* [DM-COPYRIGHT-CORE: DoMiinhMath] Copyright (c) 2026 Đỗ Miinh Math — MinNote Proprietary (TDM-Reservation: 1). */
