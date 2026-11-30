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
   MinNote Mobile Bridge (Capacitor Android/iOS + Mobile Web/PWA)
   - First-party platform adapter (bypasses third-party store/paywall bindings)
   - Native Capacitor Filesystem + Share export (PDF, PNG, 4K PNG, .nrn, SVG)
   - Android hardware Back button smart overlay dismissal + double-back exit
   - Responsive viewport/orientation/safe-area & floating panel clamping
   - 100% inert on Windows WPF WebView2 (zero desktop behavior change)
   ============================================================================ */
(function () {
  'use strict';

  function isDesktopWpf() {
    return !!window.__isMinNoteWebView2;
  }

  function getCapacitor() {
    return (typeof window !== 'undefined' && window.Capacitor) ? window.Capacitor : null;
  }

  function isCapacitorNative() {
    const cap = getCapacitor();
    try {
      return !!(cap && typeof cap.isNativePlatform === 'function' && cap.isNativePlatform());
    } catch (_) {
      return false;
    }
  }

  function getNativePlatform() {
    if (!isCapacitorNative()) return 'web';
    try {
      const p = String(getCapacitor().getPlatform() || 'android').toLowerCase();
      return p === 'ios' ? 'ios' : 'android';
    } catch (_) {
      return 'android';
    }
  }

  function isQueryForcedMobile() {
    try {
      const params = new URLSearchParams(window.location.search || '');
      return params.get('mobile') === '1';
    } catch (_) {
      return false;
    }
  }

  function isCoarsePointer() {
    try {
      return !!(window.matchMedia && window.matchMedia('(pointer: coarse)').matches);
    } catch (_) {
      return false;
    }
  }

  function shouldEnableMobileUi() {
    if (isDesktopWpf()) return false;
    if (isCapacitorNative() || isQueryForcedMobile()) return true;
    const w = window.innerWidth || document.documentElement.clientWidth || 1280;
    return w <= 960 || isCoarsePointer();
  }

  function notifyToast(message) {
    if (!message) return;
    if (typeof window.showToast === 'function') {
      try { window.showToast(message); return; } catch (_) {}
    }
    let el = document.getElementById('mn-mobile-toast');
    if (!el) {
      el = document.createElement('div');
      el.id = 'mn-mobile-toast';
      el.className = 'mn-mobile-toast';
      document.body && document.body.appendChild(el);
    }
    el.textContent = String(message);
    el.classList.add('is-visible');
    clearTimeout(el.__hideTimer);
    el.__hideTimer = setTimeout(function () {
      el.classList.remove('is-visible');
    }, 2400);
  }

  function sanitizeFilename(name, fallback) {
    const cleaned = String(name || fallback || 'MinNote')
      .replace(/[\\/:*?"<>|\u0000-\u001f]+/g, '_')
      .replace(/\s+/g, ' ')
      .trim();
    return cleaned || (fallback || 'MinNote');
  }

  function bytesToBase64(input) {
    let u8;
    if (input instanceof Uint8Array) {
      u8 = input;
    } else if (input instanceof ArrayBuffer) {
      u8 = new Uint8Array(input);
    } else if (ArrayBuffer.isView(input)) {
      u8 = new Uint8Array(input.buffer, input.byteOffset, input.byteLength);
    } else {
      return '';
    }
    const CHUNK = 0x8000;
    const parts = [];
    for (let i = 0; i < u8.length; i += CHUNK) {
      parts.push(String.fromCharCode.apply(null, u8.subarray(i, i + CHUNK)));
    }
    return btoa(parts.join(''));
  }

  async function blobToBase64(blob) {
    const ab = await blob.arrayBuffer();
    return bytesToBase64(new Uint8Array(ab));
  }

  function dataUrlToBase64(dataUrl) {
    const s = String(dataUrl || '');
    const idx = s.indexOf(',');
    return idx >= 0 ? s.slice(idx + 1) : s;
  }

  async function dataUrlToBlob(dataUrl, fallbackMime) {
    const b64 = dataUrlToBase64(dataUrl);
    const mimeMatch = /^data:([^;,]+)/i.exec(String(dataUrl || ''));
    const mime = (mimeMatch && mimeMatch[1]) || fallbackMime || 'application/octet-stream';
    const bin = atob(b64);
    const out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return new Blob([out], { type: mime });
  }

  function getCapPlugin(name) {
    const cap = getCapacitor();
    if (!cap) return null;
    if (cap.Plugins && cap.Plugins[name]) return cap.Plugins[name];
    if (typeof cap.registerPlugin === 'function') {
      try {
        return cap.registerPlugin(name);
      } catch (_) {}
    }
    return null;
  }

  async function writeNativeCacheFile(fileName, base64Data) {
    const fsPlugin = getCapPlugin('Filesystem');
    if (!fsPlugin || typeof fsPlugin.writeFile !== 'function') {
      throw new Error('Filesystem plugin unavailable');
    }
    const safeName = sanitizeFilename(fileName, 'MinNote_Export');
    const relPath = 'minnote_export/' + Date.now() + '_' + safeName;
    const res = await fsPlugin.writeFile({
      path: relPath,
      data: base64Data,
      directory: 'CACHE',
      recursive: true
    });
    return res && res.uri ? res.uri : null;
  }

  async function saveNativeDocumentFallback(fileName, base64Data) {
    const fsPlugin = getCapPlugin('Filesystem');
    if (!fsPlugin || typeof fsPlugin.writeFile !== 'function') return false;
    const safeName = sanitizeFilename(fileName, 'MinNote_Export');
    await fsPlugin.writeFile({
      path: 'MinNote/' + safeName,
      data: base64Data,
      directory: 'DOCUMENTS',
      recursive: true
    });
    notifyToast('Đã lưu vào Documents/MinNote/' + safeName);
    return true;
  }

  async function shareNativeFiles(uris, title) {
    const sharePlugin = getCapPlugin('Share');
    if (!sharePlugin || typeof sharePlugin.share !== 'function') return false;
    const payload = {
      title: title || 'MinNote',
      dialogTitle: title || 'Chia sẻ từ MinNote'
    };
    if (uris.length === 1) {
      payload.url = uris[0];
      payload.files = uris;
    } else {
      payload.files = uris;
    }
    await sharePlugin.share(payload);
    return true;
  }

  async function shareOrSaveNativeSingle(fileName, base64Data, title) {
    try {
      const uri = await writeNativeCacheFile(fileName, base64Data);
      if (uri) {
        try {
          const ok = await shareNativeFiles([uri], title || fileName);
          if (ok) return true;
        } catch (shareErr) {
          const msg = String((shareErr && shareErr.message) || shareErr || '');
          if (/cancel|abort|dismiss/i.test(msg)) return false;
        }
      }
    } catch (_) {}
    try {
      return await saveNativeDocumentFallback(fileName, base64Data);
    } catch (_) {
      return false;
    }
  }

  async function shareWebFile(blob, fileName, title) {
    try {
      if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
        const file = new File([blob], sanitizeFilename(fileName, 'MinNote'), { type: blob.type || 'application/octet-stream' });
        if (!navigator.canShare || navigator.canShare({ files: [file] })) {
          await navigator.share({ title: title || fileName, files: [file] });
          return true;
        }
      }
    } catch (err) {
      if (err && err.name === 'AbortError') return false;
    }
    return false;
  }

  function triggerBrowserDownload(blob, fileName) {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = sanitizeFilename(fileName, 'MinNote');
    a.style.display = 'none';
    document.body && document.body.appendChild(a);
    a.click();
    setTimeout(function () {
      try { a.remove(); } catch (_) {}
      URL.revokeObjectURL(url);
    }, 1500);
  }

  // ---- Responsive HTML classes & safe viewport height ----
  function syncViewportClasses() {
    const root = document.documentElement;
    if (!root) return;
    const isNative = isCapacitorNative();
    const isMobile = shouldEnableMobileUi();
    const w = window.innerWidth || root.clientWidth || 1280;
    const h = window.innerHeight || root.clientHeight || 800;

    root.classList.toggle('mn-mobile-app', isNative);
    root.classList.toggle('mn-mobile-ui', isMobile);
    root.classList.toggle('mn-mobile-phone', isMobile && w <= 640);
    root.classList.toggle('mn-mobile-tablet', isMobile && w > 640 && w <= 1180);
    root.classList.toggle('mn-mobile-landscape', isMobile && w > h && h <= 520);

    if (isMobile) {
      root.dataset.mobilePlatform = getNativePlatform();
    } else {
      delete root.dataset.mobilePlatform;
    }

    const vvh = (window.visualViewport && window.visualViewport.height) ? window.visualViewport.height : h;
    root.style.setProperty('--mn-vvh', Math.round(vvh) + 'px');
  }

  // ---- First-party MinNote Mobile Platform Adapter for index-CTbULhps.js qpe() ----
  function createPlatformAdapter(base, extras) {
    if (isDesktopWpf()) return base;

    const nativeMode = isCapacitorNative();
    const platformOs = nativeMode ? getNativePlatform() : 'web';
    const encodeDoc = extras && typeof extras.encodeDoc === 'function' ? extras.encodeDoc : null;

    if (!nativeMode && !shouldEnableMobileUi()) {
      return base;
    }

    const adapted = Object.assign({}, base, {
      os: platformOs,
      mobile: nativeMode ? true : shouldEnableMobileUi(),
      licensing: null,
      autosaveCapable: true
    });

    if (nativeMode) {
      adapted.appVersion = async function () {
        try {
          const appPlugin = getCapPlugin('App');
          if (appPlugin && typeof appPlugin.getInfo === 'function') {
            const info = await appPlugin.getInfo();
            if (info && info.version) return String(info.version);
          }
        } catch (_) {}
        return 'mobile';
      };

      adapted.exportPdf = async function (pdfBytes, name) {
        const fname = sanitizeFilename(name || 'MinNote', 'MinNote') + '.pdf';
        const b64 = bytesToBase64(pdfBytes);
        const ok = await shareOrSaveNativeSingle(fname, b64, 'Xuất PDF • ' + (name || 'MinNote'));
        if (!ok) {
          triggerBrowserDownload(new Blob([pdfBytes], { type: 'application/pdf' }), fname);
        }
        return true;
      };

      adapted.exportPngs = async function (pages) {
        if (!Array.isArray(pages) || !pages.length) return false;
        const uris = [];
        for (let i = 0; i < pages.length; i++) {
          const p = pages[i];
          const dataUrl = await p.image();
          const fname = sanitizeFilename(p.name || ('Trang_' + (i + 1)), 'Trang_' + (i + 1)) + '.png';
          try {
            const uri = await writeNativeCacheFile(fname, dataUrlToBase64(dataUrl));
            if (uri) uris.push(uri);
          } catch (_) {}
        }
        if (uris.length) {
          try {
            const shared = await shareNativeFiles(uris, (pages[0] && pages[0].name) || 'Xuất ảnh MinNote');
            if (shared) return true;
          } catch (err) {
            if (/cancel|abort|dismiss/i.test(String((err && err.message) || err || ''))) return false;
          }
        }
        // Fallback: save first page to Documents
        for (let i = 0; i < pages.length; i++) {
          const dataUrl = await pages[i].image();
          const fname = sanitizeFilename(pages[i].name || ('Trang_' + (i + 1)), 'Trang_' + (i + 1)) + '.png';
          await saveNativeDocumentFallback(fname, dataUrlToBase64(dataUrl));
        }
        return true;
      };

      if (encodeDoc) {
        adapted.saveElsewhere = async function (doc, name) {
          const bytes = await encodeDoc(doc);
          const fname = sanitizeFilename(name || 'MinNote', 'MinNote') + '.nrn';
          const ok = await shareOrSaveNativeSingle(fname, bytesToBase64(bytes), 'Lưu sổ MinNote • ' + (name || 'MinNote'));
          if (!ok) {
            triggerBrowserDownload(new Blob([bytes], { type: 'application/octet-stream' }), fname);
          }
          return { ref: null, name: name };
        };
      }

      adapted.setFullScreen = function (enable) {
        const sb = getCapPlugin('StatusBar');
        if (sb) {
          try {
            if (enable && typeof sb.hide === 'function') sb.hide().catch(function () {});
            else if (!enable && typeof sb.show === 'function') sb.show().catch(function () {});
          } catch (_) {}
        }
      };

      adapted.toggleFullScreen = (function () {
        let hidden = false;
        return function () {
          hidden = !hidden;
          adapted.setFullScreen(hidden);
        };
      })();
    } else {
      // Mobile Web / PWA: prefer native Web Share sheet when available
      adapted.exportPdf = async function (pdfBytes, name) {
        const fname = sanitizeFilename(name || 'MinNote', 'MinNote') + '.pdf';
        const blob = new Blob([pdfBytes], { type: 'application/pdf' });
        if (await shareWebFile(blob, fname, 'Xuất PDF • ' + (name || 'MinNote'))) return true;
        return base.exportPdf ? base.exportPdf(pdfBytes, name) : (triggerBrowserDownload(blob, fname), true);
      };

      adapted.exportPngs = async function (pages) {
        if (!Array.isArray(pages) || !pages.length) return false;
        try {
          if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
            const files = [];
            for (let i = 0; i < pages.length; i++) {
              const dataUrl = await pages[i].image();
              const blob = await dataUrlToBlob(dataUrl, 'image/png');
              const fname = sanitizeFilename(pages[i].name || ('Trang_' + (i + 1)), 'Trang_' + (i + 1)) + '.png';
              files.push(new File([blob], fname, { type: 'image/png' }));
            }
            if (!navigator.canShare || navigator.canShare({ files: files })) {
              await navigator.share({ title: 'Xuất ảnh MinNote', files: files });
              return true;
            }
          }
        } catch (err) {
          if (err && err.name === 'AbortError') return false;
        }
        return base.exportPngs ? base.exportPngs(pages) : false;
      };
    }

    return adapted;
  }

  // ---- Mobile 4K PNG upgrade for Windows-only EMF Copy/Save ----
  async function renderSvgTo4kPngBlob(svgString, fallbackPngDataUrl) {
    if (svgString && typeof svgString === 'string' && svgString.includes('<svg')) {
      try {
        const wMatch = /\bwidth=["']([0-9.]+)/i.exec(svgString);
        const hMatch = /\bheight=["']([0-9.]+)/i.exec(svgString);
        const vbMatch = /\bviewBox=["'][\s0-9.\-]+\s+([0-9.]+)\s+([0-9.]+)["']/i.exec(svgString);
        const baseW = Math.max(32, parseFloat((wMatch && wMatch[1]) || (vbMatch && vbMatch[1]) || '600'));
        const baseH = Math.max(32, parseFloat((hMatch && hMatch[1]) || (vbMatch && vbMatch[2]) || '400'));
        // Cap max dimension at 3840px (true 4K UHD) while avoiding mobile GPU OOM
        const scale = Math.min(4, 3200 / Math.max(baseW, baseH));
        const cw = Math.max(64, Math.round(baseW * scale));
        const ch = Math.max(64, Math.round(baseH * scale));
        const svgBlob = new Blob([svgString], { type: 'image/svg+xml;charset=utf-8' });
        const url = URL.createObjectURL(svgBlob);
        try {
          const img = await new Promise(function (resolve, reject) {
            const im = new Image();
            im.onload = function () { resolve(im); };
            im.onerror = reject;
            im.src = url;
          });
          const canvas = document.createElement('canvas');
          canvas.width = cw;
          canvas.height = ch;
          const ctx = canvas.getContext('2d');
          ctx.clearRect(0, 0, cw, ch);
          ctx.drawImage(img, 0, 0, cw, ch);
          const pngBlob = await new Promise(function (resolve) {
            canvas.toBlob(resolve, 'image/png');
          });
          if (pngBlob) return pngBlob;
        } finally {
          URL.revokeObjectURL(url);
        }
      } catch (_) {}
    }
    if (fallbackPngDataUrl) {
      return await dataUrlToBlob(fallbackPngDataUrl, 'image/png');
    }
    return null;
  }

  function installMobileEmfFallback() {
    if (isDesktopWpf()) return;
    const emf = window.__MinNoteEmf;
    if (!emf || emf.__mobileUpgraded) return;
    emf.__mobileUpgraded = true;

    emf.copySelectionToClipboard = function (pngDataUrl, svgString) {
      (async function () {
        try {
          const pngBlob = await renderSvgTo4kPngBlob(svgString, pngDataUrl);
          if (!pngBlob) {
            notifyToast('Không tạo được ảnh 4K từ vùng chọn.');
            return;
          }
          // Try clipboard image write on supported browsers
          let copied = false;
          if (!isCapacitorNative() && navigator.clipboard && typeof navigator.clipboard.write === 'function' && typeof window.ClipboardItem === 'function') {
            try {
              await navigator.clipboard.write([new window.ClipboardItem({ 'image/png': pngBlob })]);
              copied = true;
              notifyToast('Đã sao chép ảnh 4K sắc nét!');
            } catch (_) {}
          }
          if (copied) return;

          const fname = 'MinNote_4K_' + Date.now() + '.png';
          if (isCapacitorNative()) {
            const b64 = await blobToBase64(pngBlob);
            const ok = await shareOrSaveNativeSingle(fname, b64, 'Ảnh 4K MinNote');
            if (ok) notifyToast('Đã xuất ảnh 4K sắc nét!');
            return;
          }
          if (await shareWebFile(pngBlob, fname, 'Ảnh 4K MinNote')) {
            notifyToast('Đã chia sẻ ảnh 4K!');
            return;
          }
          triggerBrowserDownload(pngBlob, fname);
          notifyToast('Đã tải ảnh 4K PNG!');
        } catch (err) {
          console.error('[MinNoteMobile] 4K PNG export error:', err);
          notifyToast('Lỗi xuất ảnh 4K trên thiết bị di động.');
        }
      })();
      return true;
    };

    emf.saveEmfFile = function (svgString, fileName) {
      if (!svgString) return false;
      const svgName = sanitizeFilename(String(fileName || 'MinNote_HinhVe').replace(/\.emf$/i, ''), 'MinNote_HinhVe') + '.svg';
      const blob = new Blob([svgString], { type: 'image/svg+xml;charset=utf-8' });
      if (isCapacitorNative()) {
        blobToBase64(blob)
          .then(function (b64) { return shareOrSaveNativeSingle(svgName, b64, 'Xuất SVG MinNote'); })
          .catch(function () {});
        return true;
      }
      shareWebFile(blob, svgName, 'Xuất SVG MinNote').then(function (ok) {
        if (!ok) triggerBrowserDownload(blob, svgName);
      });
      return true;
    };
  }

  // ---- Android Hardware Back Button handler ----
  let lastBackTs = 0;
  function handleHardwareBack() {
    // 0. If license/trial lock screen is active, NEVER dismiss it — only allow double-back to exit app
    if (document.documentElement.classList.contains('mn-license-locked') ||
        (window.__minnoteMobileLicense && typeof window.__minnoteMobileLicense.isLocked === 'function' && window.__minnoteMobileLicense.isLocked())) {
      const nowLocked = Date.now();
      if (nowLocked - lastBackTs < 2000) {
        const appPlugin = getCapPlugin('App');
        if (appPlugin && typeof appPlugin.exitApp === 'function') appPlugin.exitApp();
        return;
      }
      lastBackTs = nowLocked;
      notifyToast('Nhấn Quay lại lần nữa để thoát MinNote');
      return;
    }

    // 0b. Close open mobile license sheet
    const licSheet = document.getElementById('mn-mobile-lic-sheet');
    if (licSheet && licSheet.classList.contains('is-open')) {
      licSheet.classList.remove('is-open');
      return;
    }

    // 1. Close open in-app MinNoteDialog
    const dlgCancel = document.querySelector('.mn-dlg-overlay .mn-dlg-cancel, .mn-dlg-overlay .mn-dlg-close, .mn-dlg-overlay button');
    if (dlgCancel) { dlgCancel.click(); return; }

    // 2. Close active modal/dialog overlay
    const modalClose = document.querySelector(
      '.dialog-backdrop .dialog-close, .mn-ai-modal.open .mn-ai-close, #mea-mindmap-container:not(.mode-closed) .mindmap-btn-group.window-controls .danger'
    );
    if (modalClose) { modalClose.click(); return; }

    // 3. Close open floating calculators
    const gspCalcClose = document.querySelector('#mn-calc-window.is-open .mn-calc-close, #mn-calc-window[style*="display: flex"] .mn-calc-close');
    if (gspCalcClose) { gspCalcClose.click(); return; }
    const casioClose = document.querySelector('.calc-screen .calc-close, .calc .calc-close');
    if (casioClose) { casioClose.click(); return; }

    // 4. Close presentation mode
    const showEnd = document.querySelector('.show .show-end');
    if (showEnd) { showEnd.click(); return; }

    // 5. Close dropdown / selection popover / GSP popover
    const openPop = document.querySelector('.dropdown-menu, .sel-menu-pop, .sel-copy-pop, #mn-gsp-pop.show');
    if (openPop) {
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
      if (window.MinNoteGeoTools && typeof window.MinNoteGeoTools.closePop === 'function') {
        try { window.MinNoteGeoTools.closePop(); } catch (_) {}
      }
      return;
    }

    // 6. Double-back to exit Android app
    const now = Date.now();
    if (now - lastBackTs < 2000) {
      const appPlugin = getCapPlugin('App');
      if (appPlugin && typeof appPlugin.exitApp === 'function') {
        appPlugin.exitApp();
      }
      return;
    }
    lastBackTs = now;
    notifyToast('Nhấn Quay lại lần nữa để thoát MinNote');
  }

  function setupCapacitorLifecycle() {
    if (!isCapacitorNative()) return;
    const appPlugin = getCapPlugin('App');
    if (appPlugin && typeof appPlugin.addListener === 'function') {
      try {
        appPlugin.addListener('backButton', function () {
          handleHardwareBack();
        });
      } catch (_) {}
    }
    // Style StatusBar to match MinNote Cobalt / Light header if plugin exists
    const sb = getCapPlugin('StatusBar');
    if (sb) {
      try {
        if (typeof sb.setBackgroundColor === 'function') {
          sb.setBackgroundColor({ color: '#ffffff' }).catch(function () {});
        }
        if (typeof sb.setStyle === 'function') {
          sb.setStyle({ style: 'LIGHT' }).catch(function () {});
        }
      } catch (_) {}
    }
  }

  // ---- Clamp floating overlays inside phone viewport ----
  function clampFloatingPanels() {
    if (!shouldEnableMobileUi()) return;
    const vw = window.innerWidth || 390;
    const vh = window.innerHeight || 844;
    if (vw > 720) return;

    document.querySelectorAll('.calc, .calc-screen, #mn-calc-window').forEach(function (el) {
      const cs = window.getComputedStyle(el);
      if (cs.display === 'none' || cs.visibility === 'hidden') return;
      const r = el.getBoundingClientRect();
      if (r.width <= 0 || r.height <= 0) return;
      if (r.right > vw - 4) {
        const nextLeft = Math.max(4, Math.round((vw - r.width) / 2));
        el.style.left = nextLeft + 'px';
        el.style.right = 'auto';
      } else if (r.left < 4 && r.width <= vw - 8) {
        const nextLeft = Math.max(4, Math.round((vw - r.width) / 2));
        el.style.left = nextLeft + 'px';
        el.style.right = 'auto';
      }
      if (r.bottom > vh - 4) {
        const nextTop = Math.max(44, vh - r.height - 6);
        el.style.top = nextTop + 'px';
        el.style.bottom = 'auto';
      }
    });
  }

  // ---- Register PWA Service Worker (Web only, never WPF or Capacitor native) ----
  function registerPwaServiceWorker() {
    if (isDesktopWpf() || isCapacitorNative()) return;
    if (!('serviceWorker' in navigator)) return;
    const proto = window.location.protocol;
    const host = window.location.hostname;
    const isSecure = proto === 'https:' || host === 'localhost' || host === '127.0.0.1';
    if (!isSecure) return;
    window.addEventListener('load', function () {
      navigator.serviceWorker.register('./sw-mobile.js').catch(function () {});
    });
  }

  // Expose public API immediately (before index-CTbULhps.js boots qpe())
  window.__minnoteMobilePlatform = {
    isCapacitorNative: isCapacitorNative,
    getPlatform: getNativePlatform,
    isMobileUi: shouldEnableMobileUi,
    create: createPlatformAdapter,
    handleHardwareBack: handleHardwareBack,
    clampFloatingPanels: clampFloatingPanels,
    notifyToast: notifyToast
  };

  // Run immediately so <html> has mobile classes before first paint
  syncViewportClasses();
  window.addEventListener('resize', function () {
    syncViewportClasses();
    clampFloatingPanels();
  }, { passive: true });
  window.addEventListener('orientationchange', function () {
    setTimeout(function () {
      syncViewportClasses();
      clampFloatingPanels();
    }, 120);
  }, { passive: true });
  if (window.visualViewport) {
    window.visualViewport.addEventListener('resize', syncViewportClasses, { passive: true });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', function () {
      syncViewportClasses();
      installMobileEmfFallback();
      setupCapacitorLifecycle();
    });
  } else {
    installMobileEmfFallback();
    setupCapacitorLifecycle();
  }

  // Re-check EMF bridge after deferred scripts finish
  window.addEventListener('load', function () {
    syncViewportClasses();
    installMobileEmfFallback();
    clampFloatingPanels();
  });

  // Periodically guard floating calculator/panel bounds when opened on phone
  setInterval(clampFloatingPanels, 1200);
  registerPwaServiceWorker();
})();
/* [DM-COPYRIGHT-CORE: DoMiinhMath] Copyright (c) 2026 Đỗ Miinh Math — MinNote Proprietary (TDM-Reservation: 1). */
