#!/usr/bin/env node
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
 * Idempotent patch — Màn hình chiếu chỉ lấy đúng phần trang giấy, trang liền mạch trên TV.
 * Engine bảng (window.__minnoteBoard) có zoom/offsetX/pageTop/phOf nhưng không lộ:
 *  - `mnPageW`: bề rộng trang (= Kt(doc), px tài liệu) để minnote-projector.js cắt bỏ nền bàn hai bên trang;
 *  - `mnPaintPage(ctx, i)`: vẽ trọn trang i (nền giấy + bài, chữ, đồ thị, hình, nét viết) bằng đúng hàm vẽ trang I5
 *    và cùng tham số engine dùng khi vẽ lên màn hình — để TV hiện tiếp phần trang ngay trên/dưới vùng giáo viên
 *    đang thấy (TV hẹp hơn vùng viết) thay cho dải trống.
 * Run: node scripts/apply_projector_paper_patch.js
 */
const fs = require('fs');
const path = require('path');

const ASSETS = path.join(__dirname, '..', 'Resources', 'Whiteboard', 'assets');

// mnPaintPage gọi I5 y như engine vẽ trang lên màn hình ⇒ chỉ vá khi lời gọi đó còn đúng như lúc viết bản vá
const ENGINE_PAGE_CALL = 'n.infinite||v?0:this.pageBreaks?1.5/this.zoom:"paper",v,(y,k,w,x,S)=>GS(y,n.pdfs,k,w,x,S))';
const PAINT_PAGE =
  'mnPaintPage(e,i){const n=this.doc,v=this.gapOf(n);' +
  'I5(e,n,n.pages[i],i,n.infinite||v?0:this.pageBreaks?1.5/this.zoom:"paper",v,(y,k,w,x,S)=>GS(y,n.pdfs,k,w,x,S))}';

const PATCHES = [
  {
    name: 'mnPageW',
    marker: 'get mnPageW(){',
    anchor: 'get offsetX(){const t=Math.max(0,this.scroller.clientWidth-Kt(this.doc)*this.zoom);',
    insert: 'get mnPageW(){return Kt(this.doc)}',
  },
  {
    name: 'mnPaintPage',
    marker: 'mnPaintPage(e,i){',
    anchor: 'get mnPageW(){return Kt(this.doc)}',
    insert: PAINT_PAGE,
    requires: ['function I5(e,t,n,o,s=0,i=0,r){', 'function GS(e,t,n,o,s,i){', 'gapOf(t){return this.pagesApart', ENGINE_PAGE_CALL],
  },
];

function findBundle() {
  const name = fs.readdirSync(ASSETS).find((f) => /^index-[A-Za-z0-9_-]+\.js$/.test(f));
  if (!name) throw new Error('Không tìm thấy assets/index-*.js');
  return path.join(ASSETS, name);
}

function applyPatch(src, p) {
  if (src.includes(p.marker)) return { src, changed: false };
  for (const r of p.requires || []) {
    if (!src.includes(r)) throw new Error(`${p.name}: engine đã đổi (không thấy "${r.slice(0, 40)}…")`);
  }
  const count = src.split(p.anchor).length - 1;
  if (count !== 1) throw new Error(`${p.name}: mốc vá xuất hiện ${count} lần (cần đúng 1)`);
  return { src: src.replace(p.anchor, `${p.insert}${p.anchor}`), changed: true };
}

function main() {
  const file = findBundle();
  let src = fs.readFileSync(file, 'utf8');
  const done = [];
  for (const p of PATCHES) {
    const res = applyPatch(src, p);
    src = res.src;
    if (res.changed) done.push(p.name);
  }
  if (!done.length) {
    console.log(`[paper] Đã vá trước đó: ${path.basename(file)}`);
    return;
  }
  fs.writeFileSync(file, src);
  console.log(`[paper] Đã thêm ${done.join(', ')} cho ${path.basename(file)}`);
}

try {
  main();
} catch (e) {
  console.error('[paper] Lỗi:', e.message);
  process.exit(1);
}
// [DM-COPYRIGHT-CORE: DoMiinhMath] Copyright (c) 2026 Đỗ Miinh Math — MinNote Proprietary (TDM-Reservation: 1).
