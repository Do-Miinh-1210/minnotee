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

  var PAPER_INSET = 1;   // bỏ 1px mép trang (bóng đổ của trang chạm mép) để TV không có vạch xám
  var MIN_PAPER = 80;    // phần trang thấy được nhỏ hơn ngưỡng này ⇒ giữ nguyên khung nhìn

  /**
   * Thuần logic: cắt khung nhìn của bảng (đã bỏ thanh cuộn) về đúng phần trang giấy đang thấy,
   * để TV không chiếu nền bàn hai bên trang. Phía nào trang tràn quá khung nhìn thì giữ mép khung nhìn.
   * view {x,y,w,h}, col {left,width,top,bottom}: px CSS cùng gốc toạ độ trang web.
   */
  function clipToPaper(view, col) {
    if (!view) return null;
    if (!col || !isFinite(col.left) || !isFinite(col.width) || !isFinite(col.top) || !isFinite(col.bottom)) return view;
    var vr = view.x + view.w, vb = view.y + view.h;
    var pl = col.left + PAPER_INSET, pr = col.left + col.width - PAPER_INSET;
    var pt = col.top + PAPER_INSET, pb = col.bottom - PAPER_INSET;
    var l = Math.max(view.x, Math.ceil(pl)), r = Math.min(vr, Math.floor(pr));
    var t = Math.max(view.y, Math.ceil(pt)), b = Math.min(vb, Math.floor(pb));
    if (r - l < MIN_PAPER || b - t < MIN_PAPER) return view;
    return { x: l, y: t, w: r - l, h: b - t };
  }

  /** Thuần logic: màu giấy dạng #rrggbb (chấp nhận #rgb); không hợp lệ ⇒ null (host tự lấy mẫu màu). */
  function normalizePaper(c) {
    if (typeof c !== 'string') return null;
    var s = c.trim().toLowerCase();
    if (/^#[0-9a-f]{6}$/.test(s)) return s;
    if (/^#[0-9a-f]{3}$/.test(s)) return '#' + s[1] + s[1] + s[2] + s[2] + s[3] + s[3];
    return null;
  }

  var BAND_MIN_ASPECT = 4 / 3; // dựng sẵn dải đủ cho TV / máy chiếu hẹp nhất thường gặp (4:3)
  var BAND_MAX_CSS = 900;      // vùng viết quá dẹt: không dựng dải cao hơn mức này
  var BAND_MAX_PX = 1920;      // bề ngang tối đa của ảnh dải (TV Full HD)

  /**
   * Thuần logic: chiều cao (px CSS) mỗi dải trên/dưới cần dựng để vùng w×h phủ kín TV tỉ lệ ≥ 4:3.
   * TV rộng hơn vùng viết thì hai bên là mép trang thật (không cần dải) ⇒ 0.
   */
  function bandExtent(w, h) {
    if (!(w > 0) || !(h > 0)) return 0;
    var need = Math.ceil((w / BAND_MIN_ASPECT - h) / 2);
    return need > 0 ? Math.min(need, BAND_MAX_CSS) : 0;
  }

  /** Thuần logic: chỉ số các trang (đỉnh tops[i], cao heights[i], px CSS màn hình) chạm dải dọc [y0, y1). */
  function pagesInBand(tops, heights, y0, y1) {
    var out = [];
    for (var i = 0; i < tops.length; i++) {
      if (tops[i] < y1 && tops[i] + heights[i] > y0) out.push(i);
    }
    return out;
  }

  var SHADOW_MAX = 48; // bóng đổ lớn hơn mức này coi như hiệu ứng lạ: không cắt thêm quá ngưỡng

  /**
   * Thuần logic: bóng đổ (box-shadow đã tính, px) lan ra ngoài mỗi cạnh bao xa — để cắt vùng chiếu tránh cả
   * bóng mờ của thanh công cụ nổi (không thì TV có vệt xám mờ ở mép). Bóng "inset" không lan ra ngoài.
   */
  function shadowReach(css) {
    var out = { top: 0, bottom: 0, left: 0, right: 0 };
    if (typeof css !== 'string' || css === 'none') return out;
    var layers = css.replace(/\([^)]*\)/g, '()').split(',');
    for (var i = 0; i < layers.length; i++) {
      if (/\binset\b/.test(layers[i])) continue;
      var n = (layers[i].match(/-?\d*\.?\d+px/g) || []).map(parseFloat);
      if (n.length < 2) continue;
      var e = Math.max(0, n[2] || 0) + (n[3] || 0);
      out.top = Math.max(out.top, e - n[1]);
      out.bottom = Math.max(out.bottom, e + n[1]);
      out.left = Math.max(out.left, e - n[0]);
      out.right = Math.max(out.right, e + n[0]);
    }
    for (var k in out) out[k] = Math.min(SHADOW_MAX, Math.ceil(out[k]));
    return out;
  }

  /**
   * Lớp nổi được phép hiện trên khung Live / TV (không đóng băng, không cắt vùng chiếu): Webcam PiP, khung chọn quay,
   * máy tính CASIO / VINACAL (.calc) và màn hình máy tính (.calc-screen) — thầy cô cố ý đặt lên trang để HS xem.
   */
  var ON_AIR_SELECTOR = '#mnrec-webcam-stage, .mnrec-crop-target, .calc, .calc-screen';
  function keepsOnAir(el) {
    return !!(el && typeof el.closest === 'function' && el.closest(ON_AIR_SELECTOR));
  }

  if (typeof module === 'object' && module.exports) {
    module.exports = {
      keepsOnAir: keepsOnAir,
      visibleColor: visibleColor,
      chainNeedsFreeze: chainNeedsFreeze,
      clipToPaper: clipToPaper,
      normalizePaper: normalizePaper,
      bandExtent: bandExtent,
      pagesInBand: pagesInBand,
      shadowReach: shadowReach,
      FREEZE_MIN: FREEZE_MIN
    };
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

  /** Engine bảng đang hiển thị (bỏ qua engine cũ đã tháo khỏi trang). */
  function liveBoard() {
    var b = window.__minnoteBoard;
    var sc = b && b.scroller;
    return sc && sc.isConnected && sc.clientWidth >= 40 && sc.clientHeight >= 40 ? b : null;
  }

  /**
   * Vùng chiếu gốc: phần trang giấy đang thấy trong khung cuộn (không gồm thanh cuộn, không gồm nền bàn).
   * Không đọc được engine ⇒ khung nhìn của bảng trừ thanh cuộn; không có bảng ⇒ null.
   */
  function paperArea() {
    var b = liveBoard();
    var sc = b ? b.scroller : document.querySelector('main.board .board-scroller');
    if (!sc || sc.clientWidth < 40 || sc.clientHeight < 40) return null;
    var r = sc.getBoundingClientRect();
    var view = { x: Math.round(r.left), y: Math.round(r.top), w: sc.clientWidth, h: sc.clientHeight };
    if (!b) return view;
    var z = b.zoom, pw = b.mnPageW, ox = b.offsetX;
    var pages = b.doc && b.doc.pages, n = pages ? pages.length : 0;
    if (!(z > 0) || !(pw > 0) || !isFinite(ox) || !n || typeof b.pageTop !== 'function') return view;
    var lastBottom = typeof b.phOf === 'function' ? b.pageTop(n - 1) + b.phOf(n - 1) : b.pageTop(n);
    return clipToPaper(view, {
      left: r.left + ox - sc.scrollLeft,
      width: pw * z,
      top: r.top + b.pageTop(0) * z - sc.scrollTop,
      bottom: r.top + lastBottom * z - sc.scrollTop
    });
  }

  /** Màu giấy của sổ đang mở (đúng màu engine tô trang) để TV tô hai dải viền liền màu trang. */
  function paperColor() {
    var b = liveBoard();
    var d = b && (b.view || b.doc);
    return normalizePaper(d && d.paperColor) || (b ? '#ffffff' : null);
  }

  var BAND_IDLE_MS = 700;     // chỉ nội dung trang đổi (vừa viết / sửa): chờ ngừng tay mới vẽ lại dải, khỏi giật nét
  var BAND_SETTLE_MS = 1500;  // sau khi cuộn / thu phóng: vẽ lại thêm một lần (hình, công thức có thể nạp chậm)

  /** Toạ độ màn hình (px CSS) của mọi trang: đỉnh, chiều cao; mép trái cột trang; độ thu phóng. */
  function pageGeometry(b) {
    var sc = b.scroller, r = sc.getBoundingClientRect(), z = b.zoom;
    var n = b.doc.pages.length, tops = [], hs = [];
    for (var i = 0; i < n; i++) {
      tops.push(r.top + b.pageTop(i) * z - sc.scrollTop);
      hs.push(b.phOf(i) * z);
    }
    return { tops: tops, hs: hs, left: r.left + b.offsetX - sc.scrollLeft, z: z };
  }

  /**
   * Vẽ phần trang THẬT (nền giấy + bài, chữ, đồ thị, hình, nét viết) của dải ngang [y0, y0 + hCss) px CSS màn hình,
   * cùng bề ngang vùng chiếu, bằng chính hàm vẽ trang của engine ⇒ TV hiện tiếp trang liền mạch phía trên / dưới
   * phần giáo viên đang thấy, không còn dải trống cắt ngang.
   */
  function paintBand(b, g, area, y0, hCss, q, paper) {
    var cv = document.createElement('canvas');
    cv.width = Math.max(1, Math.round(area.w * q));
    cv.height = Math.max(1, Math.round(hCss * q));
    var ctx = cv.getContext('2d');
    ctx.fillStyle = paper || '#ffffff'; // ngoài trang (đầu / cuối sổ, khe giữa hai trang): màu giấy trơn
    ctx.fillRect(0, 0, cv.width, cv.height);
    var hit = pagesInBand(g.tops, g.hs, y0, y0 + hCss);
    for (var k = 0; k < hit.length; k++) {
      var p = hit[k];
      ctx.save();
      ctx.setTransform(q * g.z, 0, 0, q * g.z, (g.left - area.x) * q, (g.tops[p] - y0) * q);
      ctx.beginPath();
      ctx.rect(0, 0, b.mnPageW, g.hs[p] / g.z);
      ctx.clip();
      b.mnPaintPage(ctx, p);
      ctx.restore();
    }
    return cv.toDataURL('image/png');
  }

  /** Hình học: vị trí vùng chiếu, cuộn, thu phóng, số / cỡ trang, kiểu giấy. Đổi ⇒ vẽ lại dải ngay. */
  function bandGeoKey(b, area, ext) {
    var d = b.doc, sc = b.scroller, n = d.pages.length;
    return [area.x, area.y, area.w, area.h, ext, sc.scrollTop, sc.scrollLeft, b.zoom, b.offsetX, n,
      b.pageTop(n - 1) + b.phOf(n - 1), d.paper, d.spacing, d.lineColor, d.lineWeight, d.paperColor, d.margins,
      d.titleBox, d.infinite, d.paperImage ? String(d.paperImage).length : 0, b.pagesApart, b.pageBreaks].join('|');
  }

  var pageIds = typeof WeakMap === 'function' ? new WeakMap() : null;
  var nextPageId = 1;

  /** Dấu nội dung một trang: đối tượng trang (engine thay khi sửa) + số hộp / nét (phòng khi sửa tại chỗ). */
  function pageSig(p) {
    if (!p || typeof p !== 'object') return '-';
    var id = 0;
    if (pageIds) {
      id = pageIds.get(p) || 0;
      if (!id) {
        id = nextPageId++;
        pageIds.set(p, id);
      }
    }
    return id + ':' + (p.items ? p.items.length : 0) + ':' + (p.strokes ? p.strokes.length : 0);
  }

  /** Nội dung các trang chạm hai dải (kèm trang kề: hộp / nét tràn sang). Đổi ⇒ vẽ lại khi người dùng ngừng tay. */
  function bandContentKey(b, g, area, ext) {
    var hit = pagesInBand(g.tops, g.hs, area.y - ext, area.y)
      .concat(pagesInBand(g.tops, g.hs, area.y + area.h, area.y + area.h + ext));
    if (!hit.length) return '';
    var pages = b.doc.pages;
    var lo = Math.max(0, Math.min.apply(null, hit) - 1), hi = Math.min(pages.length - 1, Math.max.apply(null, hit) + 1);
    var parts = [];
    for (var i = lo; i <= hi; i++) parts.push(pageSig(pages[i]));
    return lo + '@' + parts.join(',');
  }

  var lastBandKey = '', lastBandGeo = '', lastBandArea = null, bandTimer = 0;

  function scheduleBands(ms) {
    clearTimeout(bandTimer);
    bandTimer = setTimeout(function () {
      bandTimer = 0;
      if (pointersDown > 0) {
        scheduleBands(ms); // đang viết: đợi nhấc bút
        return;
      }
      try {
        sendBands(lastBandArea, true);
      } catch (e) {
        console.error('[MinNoteProjector] dải trang liền mạch lỗi:', e);
      }
    }, ms);
  }

  function clearBands() {
    clearTimeout(bandTimer);
    bandTimer = 0;
    if (lastBandKey !== 'none') post({ type: 'PROJECTOR_BANDS', top: null, bottom: null });
    lastBandKey = 'none';
    lastBandGeo = '';
  }

  /**
   * TV hẹp hơn vùng viết ⇒ gửi host ảnh phần trang thật ngay trên / dưới vùng chiếu để trang trên TV liền mạch.
   * Cuộn / thu phóng ⇒ vẽ lại ngay; chỉ nội dung đổi ⇒ vẽ lại khi ngừng tay. force: vẽ lại dù dấu không đổi.
   * Không có engine / không cần dải ⇒ báo host bỏ dải (về màu giấy trơn).
   */
  function sendBands(area, force) {
    if (!projectorOn || !hasHost) return;
    lastBandArea = area;
    var b = liveBoard();
    var ext = area ? bandExtent(area.w, area.h) : 0;
    if (!b || !ext || typeof b.mnPaintPage !== 'function' || !(b.mnPageW > 0) || !(b.zoom > 0) || !b.doc.pages.length) {
      clearBands();
      return;
    }
    var g = pageGeometry(b);
    var geo = bandGeoKey(b, area, ext);
    var key = geo + '#' + bandContentKey(b, g, area, ext);
    if (!force && key === lastBandKey) return;
    if (!force && geo === lastBandGeo) {
      scheduleBands(BAND_IDLE_MS);
      return;
    }
    var moved = geo !== lastBandGeo;
    lastBandGeo = geo;
    lastBandKey = key;
    var q = Math.min(2, BAND_MAX_PX / area.w);
    var paper = paperColor();
    try {
      post({
        type: 'PROJECTOR_BANDS',
        top: paintBand(b, g, area, area.y - ext, ext, q, paper),
        bottom: paintBand(b, g, area, area.y + area.h, ext, q, paper),
        ext: ext,
        w: area.w
      });
    } catch (e) {
      console.error('[MinNoteProjector] vẽ dải trang liền mạch lỗi:', e);
      clearBands();
      return;
    }
    if (moved) scheduleBands(BAND_SETTLE_MS);
  }

  /** Phần tử trên cùng tại (x,y), luôn bỏ qua lớp được hiện trên sóng (Webcam PiP, máy tính…) và tùy chọn bỏ qua khung chọn quay màn hình. */
  function topElementAt(x, y, ignoreRecUi) {
    if (typeof document.elementsFromPoint === 'function') {
      var list = document.elementsFromPoint(x, y);
      for (var i = 0; i < list.length; i++) {
        var el = list[i];
        if (!el || !el.closest) continue;
        if (keepsOnAir(el)) continue;
        if (ignoreRecUi && (el.closest('.mnrec-select') || el.closest('.mnrec-live'))) continue;
        return el;
      }
      return null;
    }
    var single = document.elementFromPoint(x, y);
    if (keepsOnAir(single)) return null;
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
   * Trả về khung đã nới thêm phần bóng đổ (top/bottom/left/right) + cỡ thật của thanh (width/height).
   */
  function overlayAt(x, y, board, ignoreRecUi) {
    var chain = overlayChain(x, y, board, ignoreRecUi), best = null, bestEl = null;
    for (var i = 0; i < chain.length; i++) {
      var r = chain[i].getBoundingClientRect();
      if (Math.min(r.width, r.height) <= MAX_BAR && (chain[i].matches(BUTTONISH) || chain[i].querySelector(BUTTONISH))) {
        best = r;
        bestEl = chain[i];
      }
    }
    if (!best) return null;
    var s = shadowReach(getComputedStyle(bestEl).boxShadow);
    return {
      top: best.top - s.top, bottom: best.bottom + s.bottom, left: best.left - s.left, right: best.right + s.right,
      width: best.width, height: best.height
    };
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

  /**
   * {area, frozen, paper}: frozen = có lớp phủ đè vùng viết ⇒ TV / Live / Chỉ Note giữ ảnh chụp sạch, không lộ menu;
   * paper = màu giấy (#rrggbb) để tô dải viền hai bên, null ⇒ host tự lấy mẫu.
   */
  function measure() {
    var base = null, paper = null;
    try {
      base = paperArea();
      paper = paperColor();
    } catch (e) {
      console.error('[MinNoteProjector] đo trang giấy lỗi:', e);
    }
    base = base || rawArea || fallbackBoardArea();
    if (!base) return { area: null, frozen: false, paper: paper };
    var board = document.querySelector('main.board');
    if (!board) return { area: base, frozen: false, paper: paper };
    if (hasBlockingOverlay(base, board)) {
      // Bảng công cụ để mở mà vẫn viết lên phần trống của trang ⇒ chiếu trực tiếp để HS thấy nét đang viết
      if (!liveOverride) return { area: lastClean || base, frozen: true, paper: paper };
    } else {
      liveOverride = false;
    }
    lastClean = trimOverlays(base, board);
    return { area: lastClean, frozen: false, paper: paper };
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
      m = { area: rawArea || fallbackBoardArea(), frozen: false, paper: null };
    }
    sendRecFreeze(m.frozen);
    if (projectorOn || liveStageOn) {
      var key = JSON.stringify(m);
      if (key !== lastSent) {
        lastSent = key;
        post({ type: 'PROJECTOR_SET_AREA', area: m.area, frozen: m.frozen, paper: m.paper });
      }
    }
    try {
      sendBands(m.area);
    } catch (e) {
      console.error('[MinNoteProjector] dải nền giấy lỗi:', e);
    }
  }

  // Cuộn / thu phóng / đổi cỡ cửa sổ làm phần trang thấy được đổi ⇒ đo lại ngay khi người dùng dừng tay
  var VIEW_SETTLE_MS = 120;
  var viewTimer = 0;
  function onViewChange() {
    if (!(projectorOn || liveStageOn)) return;
    clearTimeout(viewTimer);
    viewTimer = setTimeout(sendArea, VIEW_SETTLE_MS);
  }
  document.addEventListener('scroll', onViewChange, { capture: true, passive: true });
  window.addEventListener('wheel', onViewChange, { capture: true, passive: true });
  window.addEventListener('resize', onViewChange);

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
      if (key !== lastSent) post({ type: 'PROJECTOR_SET_AREA', area: m.area, frozen: false, paper: m.paper });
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
    // Bấm vào Webcam PiP / phím máy tính thì không đóng băng bảng (HS thấy máy tính đang bấm)
    if (keepsOnAir(t)) return;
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
      lastBandKey = '';
      lastBandGeo = '';
      clearTimeout(bandTimer);
      bandTimer = 0;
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
    /** Mở hộp thoại "Phát trực tiếp" (Facebook / YouTube) của ứng dụng; hình phát = cửa sổ Live nên bật Live trước. */
    openLiveStream: function () {
      if (!hasHost) return false;
      if (!liveStageOn) window.__minnoteProjector.setLiveStage(true);
      post({ type: 'LIVE_STREAM_OPEN' });
      return true;
    },
    onLiveStageState: function (cb) {
      if (typeof cb !== 'function') return function () {};
      liveListeners.push(cb);
      return function () {
        var idx = liveListeners.indexOf(cb);
        if (idx >= 0) liveListeners.splice(idx, 1);
      };
    }
  });

  /** Bút vẽ lên toàn màn hình Windows (ngoài MinNote); cùng tác dụng với phím Ctrl+Shift+D. */
  window.__minnoteScreenInk = Object.freeze({
    available: hasHost,
    toggle: function () {
      if (!hasHost) return false;
      post({ type: 'SCREEN_INK_TOGGLE' });
      return true;
    }
  });
})();
// [DM-COPYRIGHT-CORE: DoMiinhMath] Copyright (c) 2026 Đỗ Miinh Math — MinNote Proprietary (TDM-Reservation: 1).
