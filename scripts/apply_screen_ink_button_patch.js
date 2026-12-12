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
 * Idempotent patch — nút "Vẽ lên toàn màn hình (Ctrl+Shift+D)" cạnh nút Máy chiếu trên thanh công cụ.
 * Nút gọi window.__minnoteScreenInk.toggle() (assets/minnote-projector.js) ⇒ host WPF bật ScreenInkController.
 * Chỉ hiện ở bản Windows (có e.projector và WebView2 host); web / iPad / Electron không thấy.
 * Run: node scripts/apply_screen_ink_button_patch.js
 */
const fs = require('fs');
const path = require('path');

const ASSETS = path.join(__dirname, '..', 'Resources', 'Whiteboard', 'assets');
const MARKER = 'title:n.screenInk';

const PROJECTOR_ICON =
  'projectorPage:()=>h.jsxs(Te,{children:[h.jsx("rect",{x:"2.5",y:"6",width:"19",height:"13",rx:"2.4"}),' +
  'h.jsx("path",{d:"M8.5 2.5 12 6l3.5-3.5M8 21.5h8M12 19v2.5"})]}),';
// màn hình + nét bút ngoằn ngoèo
const INK_ICON =
  'screenInk:()=>h.jsxs(Te,{children:[h.jsx("rect",{x:"2.5",y:"3.5",width:"19",height:"13",rx:"2"}),' +
  'h.jsx("path",{d:"M8 20.5h8M12 16.5v4"}),h.jsx("path",{d:"m6.5 12 3-3.2 2.4 2.4 2.6-3.4 3 2.6"})]}),';

const LABEL_VI = 'projectorPage:"Máy chiếu chỉ hiện trang giấy: bật / tắt",';
const LABEL_EN = 'projectorPage:"Projector shows only the page: on / off",';
const INK_VI = 'screenInk:"Vẽ lên toàn màn hình (Ctrl+Shift+D)",';
const INK_EN = 'screenInk:"Draw on the whole screen (Ctrl+Shift+D)",';

const OLD_BUTTON = 'h.jsx(zt,{title:n.projectorPage,on:ru,onClick:np,children:h.jsx(oe.projectorPage,{})})';
const BUTTON_SLOT = 'projectorPage:()=>e.projector&&Pt("projectorPage")&&' + OLD_BUTTON + '}';
const NEW_SLOT =
  'projectorPage:()=>h.jsxs(h.Fragment,{children:[e.projector&&Pt("projectorPage")&&' + OLD_BUTTON + ',' +
  'e.projector&&window.__minnoteScreenInk&&window.__minnoteScreenInk.available&&h.jsx(zt,{' + MARKER + ',' +
  'onClick:()=>window.__minnoteScreenInk.toggle(),children:h.jsx(oe.screenInk,{})})]})}';

function isPatched(src) {
  return src.includes(MARKER);
}

function replaceOnce(src, anchor, replacement, what) {
  const n = src.split(anchor).length - 1;
  if (n !== 1) throw new Error(`Mốc vá "${what}" xuất hiện ${n} lần (cần đúng 1)`);
  return src.replace(anchor, () => replacement);
}

function transform(src) {
  if (isPatched(src)) return src;
  let out = replaceOnce(src, PROJECTOR_ICON, PROJECTOR_ICON + INK_ICON, 'biểu tượng máy chiếu');
  out = replaceOnce(out, LABEL_VI, LABEL_VI + INK_VI, 'nhãn tiếng Việt');
  out = replaceOnce(out, LABEL_EN, LABEL_EN + INK_EN, 'nhãn tiếng Anh');
  return replaceOnce(out, BUTTON_SLOT, NEW_SLOT, 'nút máy chiếu');
}

function findBundle() {
  const name = fs.readdirSync(ASSETS).find((f) => /^index-[A-Za-z0-9_-]+\.js$/.test(f));
  if (!name) throw new Error('Không tìm thấy assets/index-*.js');
  return path.join(ASSETS, name);
}

function run() {
  const file = findBundle();
  const src = fs.readFileSync(file, 'utf8');
  const out = transform(src);
  if (out === src) {
    console.log(`[screen-ink] Đã có nút Vẽ lên màn hình: ${path.basename(file)}`);
    return false;
  }
  fs.writeFileSync(file, out);
  console.log(`[screen-ink] Đã thêm nút Vẽ lên màn hình: ${path.basename(file)}`);
  return true;
}

if (require.main === module) {
  try {
    run();
  } catch (e) {
    console.error('[screen-ink] Lỗi:', e.message);
    process.exit(1);
  }
}

module.exports = { run, transform, isPatched };
// [DM-COPYRIGHT-CORE: DoMiinhMath] Copyright (c) 2026 Đỗ Miinh Math — MinNote Proprietary (TDM-Reservation: 1).
