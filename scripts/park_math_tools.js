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
 * Cất (park) 4 công cụ khỏi bản phát hành, giữ nguyên mã để làm lại sau:
 *   Xác suất (probTool), Lượng giác (trigTool), Thống kê (statTool), Trang web nổi (webPanel).
 * Cách cất giống gói đa môn v0.1.0.1 (archive/subjects-pack): tắt trong bundle, không xoá mã.
 *
 *   node scripts/park_math_tools.js            # cất (mặc định, chạy lại không sao)
 *   node scripts/park_math_tools.js --revert   # bật lại cả 4 công cụ
 *   node scripts/park_math_tools.js --status   # in trạng thái: parked | active
 *
 * Xem archive/math-tools-pack/README.md.
 */
const fs = require('fs');
const path = require('path');

const ASSETS = path.join(__dirname, '..', 'Resources', 'Whiteboard', 'assets');

// [gốc, đã cất]. Mỗi chuỗi phải xuất hiện đúng 1 lần trong bundle.
const EDITS = [
  // Nút trên thanh công cụ + danh sách "Nút nhanh": kC() trả false vì "parked" không phải môn đang bật
  ['probTool:["math"],trigTool:["math"],statTool:["math"],',
    'probTool:["parked"],trigTool:["parked"],statTool:["parked"],'],
  // Lệnh, phím tắt, bảng phím tắt: XR = danh sách công cụ đã tắt
  ['XR=["audioNote",', 'XR=["probTool","trigTool","statTool","webPanel","audioNote",'],
  // Trang web nổi: tắt khả năng ở cả 2 host (máy tính + web/điện thoại)
  ['pickPdf:qI,webPanel:!0,', 'pickPdf:qI,webPanel:!1,'],
  ['os:"web",webPanel:!0,', 'os:"web",webPanel:!1,'],
  // Nháy đúp hình cũ đã chèn không mở lại bảng công cụ đã cất (hình vẫn hiện như ảnh)
  ['ze.type==="image"&&ze.prob?Me(', 'ze.type==="image"&&ze.prob&&kC("probTool",["math"])?Me('],
  ['ze.type==="image"&&ze.trig?Me(', 'ze.type==="image"&&ze.trig&&kC("trigTool",["math"])?Me('],
  ['ze.type==="image"&&ze.stat?Me(', 'ze.type==="image"&&ze.stat&&kC("statTool",["math"])?Me(']
];

function count(src, needle) {
  return src.split(needle).length - 1;
}

function findBundle() {
  const name = fs.readdirSync(ASSETS).find((f) => /^index-[A-Za-z0-9_-]+\.js$/.test(f));
  if (!name) throw new Error('Không tìm thấy assets/index-*.js');
  return path.join(ASSETS, name);
}

/** 'parked' | 'active'; throws when the bundle is half-patched or an anchor is missing. */
function status(src) {
  const parked = EDITS.filter(([, to]) => count(src, to) === 1).length;
  const active = EDITS.filter(([from]) => count(src, from) === 1).length;
  if (parked === EDITS.length) return 'parked';
  if (active === EDITS.length) return 'active';
  throw new Error(`Bundle lẫn trạng thái: ${parked}/${EDITS.length} chỗ đã cất, ${active} chỗ gốc`);
}

/** Pure: returns the bundle text with the 4 tools parked (or restored when revert = true). */
function transform(src, revert) {
  const want = revert ? 'active' : 'parked';
  if (status(src) === want) return src;
  return EDITS.reduce((acc, [from, to]) => (revert ? acc.replace(to, from) : acc.replace(from, to)), src);
}

function run(argv) {
  const file = findBundle();
  const src = fs.readFileSync(file, 'utf8');
  if (argv.includes('--status')) {
    console.log(status(src));
    return status(src);
  }
  const revert = argv.includes('--revert');
  const out = transform(src, revert);
  if (out !== src) fs.writeFileSync(file, out);
  const now = status(out);
  console.log(`[park_math_tools] ${path.basename(file)}: ${now}${out === src ? ' (không đổi)' : ''}`);
  return now;
}

if (require.main === module) {
  try {
    run(process.argv.slice(2));
  } catch (e) {
    console.error('[park_math_tools] Lỗi:', e.message);
    process.exit(1);
  }
}

module.exports = { EDITS, status, transform, findBundle };
// [DM-COPYRIGHT-CORE: DoMiinhMath] Copyright (c) 2026 Đỗ Miinh Math — MinNote Proprietary (TDM-Reservation: 1).
