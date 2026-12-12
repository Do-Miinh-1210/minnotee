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
 * Vá bảng viết: dùng bút cảm ứng không còn hiện HAI bàn tay.
 * paintPenTip() tự vẽ con trỏ ở đầu bút (tay cầm bút: lúc lơ lửng và lúc viết; con trỏ khác: lúc bút chạm giấy),
 * trong khi Windows vẫn vẽ con trỏ của trang (CSS "tay cầm bút luôn hiện") ⇒ hai bàn tay lệch nhau.
 * Bản vá gắn lớp .pen-tip lên vùng viết đúng những lúc bảng tự vẽ (CSS ở minnote-v80-studios.css → cursor:none),
 * tẩy / kéo trang (bảng không vẽ) thì giữ con trỏ Windows. Chuột và bản điện thoại không đổi.
 * Chạy: node scripts/apply_pen_tip_cursor_patch.js   (kiểm thử: node scripts/test_pen_tip_cursor.js)
 */
const fs = require('fs');
const path = require('path');

const ASSETS = path.join(__dirname, '..', 'Resources', 'Whiteboard', 'assets');
const MARKER = 'classList.toggle("pen-tip"';

// Tay cầm bút / 10 mẫu mn-*: bảng vẽ con trỏ ở đầu bút cả lúc bút lơ lửng
const HAND = 'this.host&&this.host.dataset&&(this.host.dataset.cursor==="handPen"||String(this.host.dataset.cursor).startsWith("mn-"))';
// Giữ nguyên văn đoạn này: apply_v930_cursor_presets_patch.js dựa vào nó để biết bảng đã vá (chạy lại không lỗi)
const KEEP_VISIBLE = `${HAND}||(this.pointerTimer=window.setTimeout(()=>this.scroller.classList.add("no-pointer"),pte))`;

const OLD =
  'showPointer(t){clearTimeout(this.pointerTimer),t.pointerType!=="touch"&&(this.scroller.classList.remove("no-pointer"),' +
  `${KEEP_VISIBLE})}`;

// Bút chạm giấy: bảng vẽ con trỏ trừ khi đang tẩy / kéo trang (paintPenTip bỏ qua drag "erase" / "pan")
const NO_TIP =
  'this.tool.k==="eraser"||this.tool.k==="pan"||t.button===1||t.button===2||t.button===5||(t.buttons&32)!==0' +
  '||!!this.drag&&(this.drag.k==="erase"||this.drag.k==="pan")';

const NEW =
  'showPointer(t){clearTimeout(this.pointerTimer);if(t.pointerType==="touch")return;' +
  `this.scroller.${MARKER},t.pointerType==="pen"&&!document.documentElement.classList.contains("mobile")` +
  `&&((t.buttons&1)!==0?!(${NO_TIP}):!!(${HAND}))),` +
  `this.scroller.classList.remove("no-pointer"),${KEEP_VISIBLE}}`;

function isPatched(src) {
  return src.includes(MARKER);
}

function transform(src) {
  if (isPatched(src)) return src;
  const n = src.split(OLD).length - 1;
  if (n !== 1) throw new Error(`Mốc vá showPointer xuất hiện ${n} lần (cần đúng 1)`);
  return src.replace(OLD, () => NEW);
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
    console.log(`[pen-tip] Đã vá sẵn: ${path.basename(file)}`);
    return false;
  }
  fs.writeFileSync(file, out);
  console.log(`[pen-tip] Đã vá con trỏ bút cảm ứng: ${path.basename(file)}`);
  return true;
}

if (require.main === module) {
  try {
    run();
  } catch (e) {
    console.error('[pen-tip] Lỗi:', e.message);
    process.exit(1);
  }
}

module.exports = { run, transform, isPatched, OLD, NEW };
// [DM-COPYRIGHT-CORE: DoMiinhMath] Copyright (c) 2026 Đỗ Miinh Math — MinNote Proprietary (TDM-Reservation: 1).
