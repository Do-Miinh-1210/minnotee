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
// Cầu nối "Máy chiếu: chỉ hiện trang giấy" cho bản Windows (WebView2).
// Bundle đọc window.__minnoteProjector làm platform.projector { setOn(bool), setArea({x,y,w,h}|null) };
// host WPF (ProjectorController) mở màn hình chiếu trên TV và chỉ chiếu đúng vùng trang viết.
// Menu / bảng công cụ / hộp thoại đè lên vùng viết ⇒ TV giữ ảnh chụp sạch gần nhất (như PowerPoint),
// không lộ giao diện điều khiển và không để màn đen.
// Phải nạp TRƯỚC index-*.js (script thường, không defer) để platform thấy API khi khởi tạo.
(function () {
  'use strict';

  var FREEZE_MIN = 0.03; // lớp phủ có nền ≥ 3% vùng viết (menu, bảng Hình học, Thư viện…) ⇒ TV đóng băng khung sạch
  var BAR_MAX = 140;     // bề dày tối đa của một thanh công cụ (px) — lớn hơn coi là bảng/hộp thoại

  /** Màu nền CSS có nhìn thấy được không (không phải transparent / alpha ≈ 0). */
  function visibleColor(c) {
    if (!c || c === 'transparent') return false;
    var m = /rgba?\(([^)]*)\)/.exec(c);
    if (!m) return true;
    var parts = m[1].split(/[\s,/]+/).filter(Boolean);
    return parts.length < 4 || parseFloat(parts[3]) > 0.05;
  }

  /**
   * Thuần logic: chuỗi tổ tiên tại một điểm ĐÈ lên vùng viết có phải lớp phủ cần giấu khỏi TV không.
   * items: [{w,h,bg,bgImage,backdrop}] — lớp chứa trong suốt (float-layer) và nút/thanh nhỏ được bỏ qua.
   */
  function chainNeedsFreeze(items, boardArea) {
    for (var i = 0; i < items.length; i++) {
      var it = items[i];
      if (it.w * it.h < boardArea * FREEZE_MIN || Math.min(it.w, it.h) <= BAR_MAX) continue; // thanh công cụ mỏng: để cắt mép
      if (visibleColor(it.bg) || (it.bgImage && it.bgImage !== 'none') || (it.backdrop && it.backdrop !== 'none')) return true;
    }
    return false;
  }

  if (typeof module === 'object' && module.exports) {
    module.exports = { visibleColor: visibleColor, chainNeedsFreeze: chainNeedsFreeze, FREEZE_MIN: FREEZE_MIN };
  }

  if (typeof window === 'undefined') return;
  var wv = window.chrome && window.chrome.webview;
  var hasHost = !!(wv && typeof wv.postMessage === 'function');

  function post(msg) {
    if (!hasHost) return;
    try {
      wv.postMessage(msg);
    } catch (e) {
      console.error('[MinNoteProjector] postMessage lỗi:', e);
    }
  }

  var EDGE_BAND = 120;     // thanh nổi phải nằm trong dải mép này (px) mới bị cắt (thanh bút nổi cách đáy ~50px)
  var MAX_BAR = BAR_MAX;
  var SAMPLES = 8;         // số điểm dò dọc mỗi mép
  var POLL_MS = 1000;      // dò lại định kỳ (thanh bút có thể bật/ẩn mà kích thước bảng không đổi)
  var MIN_KEEP = 0.5;      // không bao giờ cắt quá nửa vùng viết
  var DEPTHS = [6, 20, 34, 56, 80, 104]; // độ sâu (px tính từ mép) để quét — thanh nổi có thể cách mép tới ~100px
  var GRID_X = 6, GRID_Y = 4;            // lưới điểm dò lớp phủ bên trong vùng viết
  var SNAP_GAP_MS = 400;                 // tối thiểu giữa hai lần chụp ảnh sạch
  var BUTTONISH = 'button,[role="button"],[role="toolbar"]';

  var projectorOn = false;
  var liveStageOn = false;
  var cleanRecOn = false;
  var rawArea = null;
  var lastClean = null;    // vùng chiếu (đã cắt thanh nổi) ở lần gần nhất bảng KHÔNG bị lớp phủ đè
  var lastSent = '';
  var lastRecFrozen = null;
  var lastSnapMs = 0;
  var liveOverride = false; // viết lên bảng trong khi bảng công cụ vẫn mở ⇒ bỏ đóng băng tới khi lớp phủ đóng
  var timer = 0;
  var liveListeners = [];

  function anyActive() {
    return projectorOn || liveStageOn || cleanRecOn;
  }

  function syncPolling() {
    clearInterval(timer);
    timer = anyActive() ? setInterval(sendArea, POLL_MS) : 0;
  }

  function notifyLiveState(open) {
    liveStageOn = !!open;
    syncPolling();
    for (var i = 0; i < liveListeners.length; i++) {
      try { liveListeners[i](liveStageOn); } catch (_) {}
    }
  }

  if (hasHost && typeof wv.addEventListener === 'function') {
    wv.addEventListener('message', function (ev) {
      var msg = ev && ev.data;
      if (typeof msg === 'string') {
        try { msg = JSON.parse(msg); } catch (_) { return; }
      }
      if (msg && msg.type === 'LIVE_STAGE_STATE') {
        notifyLiveState(!!msg.open);
      }
    });
  }

  /** @param {unknown} v */
  function finite(v) {
    return typeof v === 'number' && isFinite(v) ? Math.round(v) : null;
  }

  function fallbackBoardArea() {
    var board = document.querySelector('main.board') || document.querySelector('.board-scroller');
    if (!board) return null;
    var r = board.getBoundingClientRect();
    if (!r || r.width < 40 || r.height < 40) return null;
    return { x: Math.round(r.left), y: Math.round(r.top), w: Math.round(r.width), h: Math.round(r.height) };
  }

  /** Phần tử trên cùng tại (x,y), luôn bỏ qua Webcam PiP (vì giáo viên cố ý đặt trên bảng) và tùy chọn bỏ qua khung chọn quay màn hình. */
  function topElementAt(x, y, ignoreRecUi) {
    if (typeof document.elementsFromPoint === 'function') {
      var list = document.elementsFromPoint(x, y);
      for (var i = 0; i < list.length; i++) {
        var el = list[i];
        if (!el || !el.closest) continue;
        if (el.closest('#mnrec-webcam-stage') || el.closest('.mnrec-crop-target')) continue;
        if (ignoreRecUi && (el.closest('.mnrec-select') || el.closest('.mnrec-live'))) continue;
        return el;
      }
      return null;
    }
    var single = document.elementFromPoint(x, y);
    if (single && single.closest && (single.closest('#mnrec-webcam-stage') || single.closest('.mnrec-crop-target'))) return null;
    return single;
  }

  /** Các tổ tiên của phần tử tại (x,y) nằm ĐÈ lên bảng (không thuộc main.board, không bọc main.board). */
  function overlayChain(x, y, board, ignoreRecUi) {
    var el = topElementAt(x, y, ignoreRecUi);
    var chain = [];
    for (var n = el; n && n !== board && n !== document.body && n !== document.documentElement; n = n.parentElement) {
      if (n.contains(board)) break;
      chain.push(n);
    }
    // Điểm nằm trong main.board (nét viết, trang giấy) ⇒ không phải lớp phủ
    return el && board.contains(el) ? [] : chain;
  }

  /**
   * Thanh công cụ nổi tại (x,y): tổ tiên MỎNG ngoài cùng (≤ MAX_BAR theo một chiều) có chứa nút bấm.
   * Ví dụ thanh bút: BUTTON.tb › … › ASIDE.tools-bar (chọn) › DIV.float-layer (phủ cả bảng, bỏ qua).
   */
  function overlayAt(x, y, board, ignoreRecUi) {
    var chain = overlayChain(x, y, board, ignoreRecUi), best = null;
    for (var i = 0; i < chain.length; i++) {
      var r = chain[i].getBoundingClientRect();
      if (Math.min(r.width, r.height) <= MAX_BAR && (chain[i].matches(BUTTONISH) || chain[i].querySelector(BUTTONISH))) best = r;
    }
    return best;
  }

  /** Có menu / bảng công cụ / hộp thoại (có nền) đang đè lên vùng viết không. */
  function hasBlockingOverlay(a, board) {
    var area = a.w * a.h;
    for (var gy = 0; gy < GRID_Y; gy++) {
      for (var gx = 0; gx < GRID_X; gx++) {
        var chain = overlayChain(a.x + (a.w * (gx + 0.5)) / GRID_X, a.y + (a.h * (gy + 0.5)) / GRID_Y, board, false);
        if (!chain.length) continue;
        var items = [];
        for (var i = 0; i < chain.length; i++) {
          var r = chain[i].getBoundingClientRect();
          if (r.width * r.height < area * FREEZE_MIN) continue; // nút / thanh nhỏ: khỏi đọc style
          var cs = getComputedStyle(chain[i]);
          items.push({ w: r.width, h: r.height, bg: cs.backgroundColor, bgImage: cs.backgroundImage, backdrop: cs.backdropFilter });
        }
        if (chainNeedsFreeze(items, area)) return true;
      }
    }
    return false;
  }

  /** Cắt bớt vùng chiếu để chừa các thanh công cụ nổi nằm gần mép trên/dưới/trái/phải của vùng viết. */
  function trimOverlays(a, board, ignoreRecUi) {
    var t = a.y, b = a.y + a.h, l = a.x, r = a.x + a.w, i, d, rc, x, y;
    for (d = 0; d < DEPTHS.length; d++) {
      for (i = 0; i < SAMPLES; i++) {
        x = a.x + (a.w * (i + 0.5)) / SAMPLES;
        y = a.y + (a.h * (i + 0.5)) / SAMPLES;
        rc = overlayAt(x, a.y + a.h - DEPTHS[d], board, ignoreRecUi);
        if (rc && rc.height <= MAX_BAR && rc.bottom >= a.y + a.h - EDGE_BAND) b = Math.min(b, rc.top - 2);
        rc = overlayAt(x, a.y + DEPTHS[d], board, ignoreRecUi);
        if (rc && rc.height <= MAX_BAR && rc.top <= a.y + EDGE_BAND) t = Math.max(t, rc.bottom + 2);
        rc = overlayAt(a.x + DEPTHS[d], y, board, ignoreRecUi);
        if (rc && rc.width <= MAX_BAR && rc.left <= a.x + EDGE_BAND) l = Math.max(l, rc.right + 2);
        rc = overlayAt(a.x + a.w - DEPTHS[d], y, board, ignoreRecUi);
        if (rc && rc.width <= MAX_BAR && rc.right >= a.x + a.w - EDGE_BAND) r = Math.min(r, rc.left - 2);
      }
    }
    if (b - t < a.h * MIN_KEEP || r - l < a.w * MIN_KEEP) return a;
    return { x: Math.round(l), y: Math.round(t), w: Math.round(r - l), h: Math.round(b - t) };
  }

  /** {area, frozen}: frozen = có lớp phủ đè vùng viết ⇒ TV / Live / Chỉ Note giữ ảnh chụp sạch, không lộ menu. */
  function measure() {
    var base = rawArea || fallbackBoardArea();
    if (!base) return { area: null, frozen: false };
    var board = document.querySelector('main.board');
    if (!board) return { area: base, frozen: false };
    if (hasBlockingOverlay(base, board)) {
      // Bảng công cụ để mở mà vẫn viết lên phần trống của trang ⇒ chiếu trực tiếp để HS thấy nét đang viết
      if (!liveOverride) return { area: lastClean || base, frozen: true };
    } else {
      liveOverride = false;
    }
    lastClean = trimOverlays(base, board);
    return { area: lastClean, frozen: false };
  }

  // Đang viết (giữ chuột/bút/ngón tay) thì không dò: elementFromPoint ép trình duyệt tính lại bố cục giữa nét bút
  var pointersDown = 0;
  var pendingWhileDrawing = false;

  function sendRecFreeze(frozen) {
    if (!cleanRecOn) return;
    var f = !!frozen;
    if (f === lastRecFrozen) return;
    lastRecFrozen = f;
    post({ type: 'REC_NATIVE_FREEZE', frozen: f });
  }

  function sendArea() {
    if (!anyActive()) return;
    if (pointersDown > 0) {
      pendingWhileDrawing = true;
      return;
    }
    var m;
    try {
      m = measure();
    } catch (e) {
      console.error('[MinNoteProjector] dò lớp phủ lỗi:', e);
      m = { area: rawArea || fallbackBoardArea(), frozen: false };
    }
    sendRecFreeze(m.frozen);
    if (projectorOn || liveStageOn) {
      var key = JSON.stringify(m);
      if (key !== lastSent) {
        lastSent = key;
        post({ type: 'PROJECTOR_SET_AREA', area: m.area, frozen: m.frozen });
      }
    }
  }

  /** Chụp vùng viết khi bảng còn sạch, NGAY TRƯỚC khi menu/bảng công cụ kịp hiện (lúc nhấn chuột / phím tắt). */
  function snapshot(freeze) {
    if (!anyActive()) return;
    if (cleanRecOn && freeze) sendRecFreeze(true);
    var now = Date.now();
    if (now - lastSnapMs < SNAP_GAP_MS) return;
    var m;
    try {
      m = measure();
    } catch (e) {
      console.error('[MinNoteProjector] dò lớp phủ lỗi:', e);
      return;
    }
    if (!m.area || m.frozen || liveOverride) return; // đang có lớp phủ ⇒ giữ ảnh sạch cũ
    lastSnapMs = now;
    if (projectorOn || liveStageOn) {
      var key = JSON.stringify(m);
      if (key !== lastSent) post({ type: 'PROJECTOR_SET_AREA', area: m.area, frozen: false });
      post({ type: 'PROJECTOR_SNAPSHOT', freeze: !!freeze });
      lastSent = freeze ? '' : key; // host vừa đóng băng ⇒ lần đo sau luôn gửi trạng thái mới
    }
  }

  function recheckSoon() {
    setTimeout(sendArea, 30);
    setTimeout(sendArea, 250); // bảng có hiệu ứng mở/đóng
  }

  window.addEventListener('pointerdown', function (e) {
    pointersDown++;
    if (!anyActive() || pointersDown > 1) return;
    var board = document.querySelector('main.board');
    var t = e.target;
    if (!board || !(t instanceof Node)) return;
    // Bấm vào Webcam PiP thì không đóng băng bảng
    if (t instanceof Element && t.closest('#mnrec-webcam-stage')) return;
    if (!board.contains(t)) snapshot(true); // bấm vào giao diện điều khiển ⇒ chụp trước khi menu kịp hiện
    else if (lastSent.indexOf('"frozen":true') >= 0 || lastRecFrozen === true) {
      liveOverride = true;
      sendRecFreeze(false);
    }
  }, true);
  function onPointerEnd() {
    pointersDown = Math.max(0, pointersDown - 1);
    if (pointersDown === 0 && (pendingWhileDrawing || anyActive())) {
      pendingWhileDrawing = false;
      if (anyActive()) recheckSoon();
    }
  }
  window.addEventListener('pointerup', onPointerEnd, true);
  window.addEventListener('pointercancel', onPointerEnd, true);
  window.addEventListener('blur', function () { pointersDown = 0; });
  window.addEventListener('keydown', function (e) {
    if (!anyActive() || e.repeat) return;
    var t = e.target;
    var editable = t instanceof HTMLElement && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT|MATH-FIELD)$/.test(t.tagName));
    if (!editable && (e.ctrlKey || e.altKey || e.metaKey || /^F\d+$/.test(e.key))) snapshot(true);
  }, true);
  window.addEventListener('keyup', function () {
    if (anyActive()) recheckSoon();
  }, true);

  window.__minnoteProjector = Object.freeze({
    /** @param {boolean} value */
    setOn: function (value) {
      projectorOn = !!value;
      post({ type: 'PROJECTOR_SET_ON', on: projectorOn });
      syncPolling();
      lastSent = '';
      lastClean = null;
      lastSnapMs = 0;
      liveOverride = false;
      if (!projectorOn) return;
      sendArea();
      setTimeout(function () { snapshot(false); }, 800); // có sẵn một ảnh sạch phòng khi menu mở theo cách khác
    },
    /** @param {{x:number,y:number,w:number,h:number}|null} area px CSS của trang */
    setArea: function (area) {
      var a = area && typeof area === 'object'
        ? { x: finite(area.x), y: finite(area.y), w: finite(area.w), h: finite(area.h) }
        : null;
      var ok = a && a.x !== null && a.y !== null && a.w !== null && a.h !== null && a.w >= 1 && a.h >= 1;
      rawArea = ok ? a : null;
      sendArea();
    },
    /** Trả về tọa độ vùng "Chỉ Note" sạch (đã cắt thanh công cụ trên/dưới/trái/phải và thanh cuộn). */
    getCleanArea: function () {
      try {
        var base = rawArea || fallbackBoardArea();
        if (!base) return null;
        var board = document.querySelector('main.board');
        var res = board ? trimOverlays(base, board, true) : { x: base.x, y: base.y, w: base.w, h: base.h };
        var scroller = document.querySelector('.board-scroller');
        if (scroller && scroller.clientWidth > 40) {
          var sr = scroller.getBoundingClientRect();
          var maxRight = Math.round(sr.left + scroller.clientWidth);
          if (res.x + res.w > maxRight && maxRight - res.x >= 80) {
            res = { x: res.x, y: res.y, w: maxRight - res.x, h: res.h };
          }
        }
        return res;
      } catch (_) {
        return rawArea || fallbackBoardArea();
      }
    },
    /** Bật/tắt chế độ đóng băng khung sạch khi quay màn hình ("Chỉ Note"). */
    setCleanRecord: function (value) {
      cleanRecOn = !!value;
      lastRecFrozen = null;
      liveOverride = false;
      syncPolling();
      if (cleanRecOn) {
        sendArea();
      } else {
        post({ type: 'REC_NATIVE_FREEZE', frozen: false });
      }
    },
    /** Bật/tắt cửa sổ phát sạch "Live" (dùng cho Google Meet, Zoom, Teams, OBS). */
    setLiveStage: function (value) {
      liveStageOn = !!value;
      post({ type: 'LIVE_STAGE_SET_ON', on: liveStageOn });
      syncPolling();
      lastSent = '';
      lastSnapMs = 0;
      liveOverride = false;
      notifyLiveState(liveStageOn);
      if (!liveStageOn) return;
      sendArea();
      setTimeout(function () { snapshot(false); }, 500);
    },
    isLiveStageOn: function () { return liveStageOn; },
    onLiveStageState: function (cb) {
      if (typeof cb !== 'function') return function () {};
      liveListeners.push(cb);
      return function () {
        var idx = liveListeners.indexOf(cb);
        if (idx >= 0) liveListeners.splice(idx, 1);
      };
    }
  });
})();
// [DM-COPYRIGHT-CORE: DoMiinhMath] Copyright (c) 2026 Đỗ Miinh Math — MinNote Proprietary (TDM-Reservation: 1).
