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
// Phải nạp TRƯỚC index-*.js (script thường, không defer) để platform thấy API khi khởi tạo.
(function () {
  'use strict';

  var wv = window.chrome && window.chrome.webview;
  if (!wv || typeof wv.postMessage !== 'function') return;

  function post(msg) {
    try {
      wv.postMessage(msg);
    } catch (e) {
      console.error('[MinNoteProjector] postMessage lỗi:', e);
    }
  }

  var EDGE_BAND = 48;      // thanh nổi phải chạm dải mép này (px) mới bị cắt
  var MAX_BAR = 140;       // bề dày tối đa của một thanh công cụ (px) — lớn hơn coi là hộp thoại, bỏ qua
  var SAMPLES = 8;         // số điểm dò dọc mỗi mép
  var POLL_MS = 1000;      // dò lại định kỳ (thanh bút có thể bật/ẩn mà kích thước bảng không đổi)
  var MIN_KEEP = 0.5;      // không bao giờ cắt quá nửa vùng viết

  var rawArea = null;
  var lastSent = '';
  var timer = 0;

  /** @param {unknown} v */
  function finite(v) {
    return typeof v === 'number' && isFinite(v) ? Math.round(v) : null;
  }

  var DEPTHS = [6, 20, 34]; // các độ sâu (px tính từ mép) để quét — thanh nổi thường cách mép vài chục px

  var BUTTONISH = 'button,[role="button"],[role="toolbar"]';
  var COVER_RATIO = 0.6;    // lớp phủ che ≥ 60% vùng viết (Thư viện, hộp thoại toàn màn) ⇒ TV để màn đen

  /** Các tổ tiên của phần tử tại (x,y) nằm ĐÈ lên bảng (không thuộc main.board, không bọc main.board). */
  function overlayChain(x, y, board) {
    var el = document.elementFromPoint(x, y);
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
  function overlayAt(x, y, board) {
    var chain = overlayChain(x, y, board), best = null;
    for (var i = 0; i < chain.length; i++) {
      var r = chain[i].getBoundingClientRect();
      if (Math.min(r.width, r.height) <= MAX_BAR && (chain[i].matches(BUTTONISH) || chain[i].querySelector(BUTTONISH))) best = r;
    }
    return best;
  }

  /** Bảng viết đang bị một lớp lớn che (Thư viện, Sơ đồ tư duy toàn màn, hộp thoại có nền mờ)? */
  function isCovered(a, board) {
    var chain = overlayChain(a.x + a.w / 2, a.y + a.h / 2, board);
    for (var i = 0; i < chain.length; i++) {
      var r = chain[i].getBoundingClientRect();
      if (r.width * r.height >= a.w * a.h * COVER_RATIO) return true;
    }
    return false;
  }

  /** Cắt bớt vùng chiếu để chừa các thanh công cụ nổi nằm sát mép trên/dưới/trái/phải của vùng viết. */
  function trimOverlays(a) {
    var board = document.querySelector('main.board');
    if (!board) return a;
    if (isCovered(a, board)) return null;
    var t = a.y, b = a.y + a.h, l = a.x, r = a.x + a.w, i, d, rc, x, y;
    for (d = 0; d < DEPTHS.length; d++) {
      for (i = 0; i < SAMPLES; i++) {
        x = a.x + (a.w * (i + 0.5)) / SAMPLES;
        y = a.y + (a.h * (i + 0.5)) / SAMPLES;
        rc = overlayAt(x, a.y + a.h - DEPTHS[d], board);
        if (rc && rc.height <= MAX_BAR && rc.bottom >= a.y + a.h - EDGE_BAND) b = Math.min(b, rc.top - 2);
        rc = overlayAt(x, a.y + DEPTHS[d], board);
        if (rc && rc.height <= MAX_BAR && rc.top <= a.y + EDGE_BAND) t = Math.max(t, rc.bottom + 2);
        rc = overlayAt(a.x + DEPTHS[d], y, board);
        if (rc && rc.width <= MAX_BAR && rc.left <= a.x + EDGE_BAND) l = Math.max(l, rc.right + 2);
        rc = overlayAt(a.x + a.w - DEPTHS[d], y, board);
        if (rc && rc.width <= MAX_BAR && rc.right >= a.x + a.w - EDGE_BAND) r = Math.min(r, rc.left - 2);
      }
    }
    if (b - t < a.h * MIN_KEEP || r - l < a.w * MIN_KEEP) return a;
    return { x: Math.round(l), y: Math.round(t), w: Math.round(r - l), h: Math.round(b - t) };
  }

  // Đang viết (giữ chuột/bút/ngón tay) thì không dò: elementFromPoint ép trình duyệt tính lại bố cục giữa nét bút
  var pointersDown = 0;
  var pendingWhileDrawing = false;
  window.addEventListener('pointerdown', function () { pointersDown++; }, true);
  function onPointerEnd() {
    pointersDown = Math.max(0, pointersDown - 1);
    if (pointersDown === 0 && pendingWhileDrawing) {
      pendingWhileDrawing = false;
      setTimeout(sendArea, 120);
    }
  }
  window.addEventListener('pointerup', onPointerEnd, true);
  window.addEventListener('pointercancel', onPointerEnd, true);
  window.addEventListener('blur', function () { pointersDown = 0; });

  function sendArea() {
    if (pointersDown > 0) {
      pendingWhileDrawing = true;
      return;
    }
    var a = null;
    try {
      a = rawArea ? trimOverlays(rawArea) : null;
    } catch (e) {
      console.error('[MinNoteProjector] dò thanh nổi lỗi:', e);
      a = rawArea;
    }
    var key = JSON.stringify(a);
    if (key === lastSent) return;
    lastSent = key;
    post({ type: 'PROJECTOR_SET_AREA', area: a });
  }

  window.__minnoteProjector = Object.freeze({
    /** @param {boolean} on */
    setOn: function (on) {
      post({ type: 'PROJECTOR_SET_ON', on: !!on });
      clearInterval(timer);
      timer = on ? setInterval(sendArea, POLL_MS) : 0;
      lastSent = '';
      if (on) sendArea();
    },
    /** @param {{x:number,y:number,w:number,h:number}|null} area px CSS của trang */
    setArea: function (area) {
      var a = area && typeof area === 'object'
        ? { x: finite(area.x), y: finite(area.y), w: finite(area.w), h: finite(area.h) }
        : null;
      var ok = a && a.x !== null && a.y !== null && a.w !== null && a.h !== null && a.w >= 1 && a.h >= 1;
      rawArea = ok ? a : null;
      sendArea();
    }
  });
})();
// [DM-COPYRIGHT-CORE: DoMiinhMath] Copyright (c) 2026 Đỗ Miinh Math — MinNote Proprietary (TDM-Reservation: 1).
