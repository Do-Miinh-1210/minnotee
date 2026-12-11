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
/** Kiểm thử luật "đóng băng TV khi menu/bảng công cụ đè vùng viết". Chạy: node scripts/test_projector_freeze.js */
const assert = require('assert');
const path = require('path');

const P = require(path.join(__dirname, '..', 'Resources', 'Whiteboard', 'assets', 'minnote-projector.js'));
let passed = 0;
function test(name, fn) { fn(); passed += 1; console.log(`  ✓ ${name}`); }

const BOARD = 1800 * 900;
const clear = { bg: 'rgba(0, 0, 0, 0)', bgImage: 'none', backdrop: 'none' };

test('màu nền: trong suốt ⇒ không thấy; trắng / mờ một phần ⇒ thấy', () => {
  for (const c of ['transparent', 'rgba(0, 0, 0, 0)', 'rgb(0 0 0 / 0)', '', null]) assert.strictEqual(P.visibleColor(c), false, String(c));
  for (const c of ['rgb(255, 255, 255)', 'rgba(15, 23, 42, 0.45)', 'rgb(0 0 0 / 0.5)', 'white']) assert.strictEqual(P.visibleColor(c), true, c);
});

test('menu MinNote Studio / bảng Hình học (nền trắng, lớn) ⇒ đóng băng', () => {
  assert.ok(P.chainNeedsFreeze([{ ...clear, w: 40, h: 30, bg: 'rgb(37, 99, 235)' }, { ...clear, w: 380, h: 900, bg: 'rgb(255, 255, 255)' }], BOARD));
  assert.ok(P.chainNeedsFreeze([{ ...clear, w: 1150, h: 830, bg: 'rgb(255, 255, 255)' }], BOARD));
});

test('hộp thoại có nền mờ / kính mờ ⇒ đóng băng', () => {
  assert.ok(P.chainNeedsFreeze([{ ...clear, w: 1800, h: 900, bg: 'rgba(15, 23, 42, 0.45)' }], BOARD));
  assert.ok(P.chainNeedsFreeze([{ ...clear, w: 600, h: 400, backdrop: 'blur(10px)' }], BOARD));
});

test('lớp chứa trong suốt (float-layer) + thanh bút nhỏ ⇒ KHÔNG đóng băng (vẫn chiếu trực tiếp)', () => {
  assert.ok(!P.chainNeedsFreeze([
    { ...clear, w: 36, h: 36, bg: 'rgb(37, 99, 235)' },
    { ...clear, w: 700, h: 44, bg: 'rgb(255, 255, 255)' },
    { ...clear, w: 1780, h: 880 }
  ], BOARD));
  assert.ok(!P.chainNeedsFreeze([], BOARD));
  assert.ok(!P.chainNeedsFreeze([{ ...clear, w: 1400, h: 44, bg: 'rgb(255, 255, 255)' }], 900 * 650), 'thanh dài nhưng mỏng ⇒ để cắt mép');
  assert.ok(BOARD * P.FREEZE_MIN > 700 * 44, 'ngưỡng 3% lớn hơn một thanh công cụ');
});

const VIEW = { x: 0, y: 100, w: 1600, h: 800 };

test('trang hẹp hơn khung nhìn ⇒ chỉ chiếu cột trang giấy, bỏ nền bàn hai bên (chừa 1px mép bóng đổ)', () => {
  const a = P.clipToPaper(VIEW, { left: 400, width: 800, top: -2000, bottom: 5000 });
  assert.deepStrictEqual(a, { x: 401, y: 100, w: 798, h: 800 });
});

test('trang rộng hơn khung nhìn ⇒ giữ nguyên mép khung nhìn (không chiếu vùng đã cuộn khuất)', () => {
  assert.deepStrictEqual(P.clipToPaper(VIEW, { left: -300, width: 2400, top: -100, bottom: 3000 }), VIEW);
});

test('cuối sổ: nền bàn dưới trang cuối bị cắt; toạ độ lẻ được làm tròn vào trong trang', () => {
  assert.deepStrictEqual(P.clipToPaper(VIEW, { left: 0.4, width: 1600, top: 0, bottom: 600.6 }), { x: 2, y: 100, w: 1597, h: 499 });
});

test('dữ liệu engine hỏng / trang gần như khuất ⇒ giữ khung nhìn, không bao giờ trả vùng rỗng', () => {
  assert.deepStrictEqual(P.clipToPaper(VIEW, { left: NaN, width: 800, top: 0, bottom: 900 }), VIEW);
  assert.deepStrictEqual(P.clipToPaper(VIEW, null), VIEW);
  assert.deepStrictEqual(P.clipToPaper(VIEW, { left: 1560, width: 800, top: 0, bottom: 900 }), VIEW, 'chỉ thấy 40px trang');
  assert.strictEqual(P.clipToPaper(null, { left: 0, width: 10, top: 0, bottom: 10 }), null);
});

test('màu giấy: #rgb / #rrggbb hợp lệ ⇒ chuẩn hoá; còn lại ⇒ null để host tự lấy mẫu', () => {
  assert.strictEqual(P.normalizePaper('#FFF'), '#ffffff');
  assert.strictEqual(P.normalizePaper(' #FdF6E3 '), '#fdf6e3');
  for (const c of [undefined, null, '', 'white', 'rgb(1,2,3)', '#12345', '#1234567', 42]) assert.strictEqual(P.normalizePaper(c), null, String(c));
});

test('dải trang liền mạch: vùng 1126×595 (TV 16:10 / 4:3) cần dải; vùng đã hẹp hơn 4:3 ⇒ không cần', () => {
  assert.strictEqual(P.bandExtent(1126, 595), 125, '(1126 / (4/3) − 595) / 2 = 124,75 ⇒ làm tròn lên');
  assert.strictEqual(P.bandExtent(800, 600), 0, 'đúng 4:3');
  assert.strictEqual(P.bandExtent(600, 900), 0, 'vùng dọc: hai bên là mép trang thật');
  assert.strictEqual(P.bandExtent(4000, 100), 900, 'vùng quá dẹt ⇒ chặn trần');
  for (const [w, h] of [[0, 500], [500, 0], [NaN, 500], [-5, 5]]) assert.strictEqual(P.bandExtent(w, h), 0, `${w}×${h}`);
});

test('dải trang liền mạch: chỉ vẽ các trang chạm dải (kể cả trang cắt ngang mép dải)', () => {
  const tops = [-1500, -400, 700, 1800], hs = [1000, 1000, 1000, 1000]; // khe 100px giữa các trang
  assert.deepStrictEqual(P.pagesInBand(tops, hs, -125, 0), [1], 'dải trên nằm trong trang 2');
  assert.deepStrictEqual(P.pagesInBand(tops, hs, 600, 725), [2], 'khe giữa trang + đầu trang 3');
  assert.deepStrictEqual(P.pagesInBand(tops, hs, 610, 690), [], 'nằm gọn trong khe ⇒ để màu giấy trơn');
  assert.deepStrictEqual(P.pagesInBand(tops, hs, -450, 800), [1, 2]);
  assert.deepStrictEqual(P.pagesInBand(tops, hs, 2800, 2900), [], 'dưới trang cuối');
});

test('bóng đổ thanh nổi: cắt vùng chiếu tránh cả bóng (không vệt xám mờ trên TV)', () => {
  // .tools-bar.float: box-shadow 0 1px 2px …, 0 12px 32px … (Chrome trả màu trước, px sau)
  const s = P.shadowReach('rgba(60, 20, 22, 0.08) 0px 1px 2px 0px, rgba(60, 20, 22, 0.16) 0px 12px 32px 0px');
  assert.deepStrictEqual(s, { top: 20, bottom: 44, left: 32, right: 32 });
  assert.deepStrictEqual(P.shadowReach('none'), { top: 0, bottom: 0, left: 0, right: 0 });
  assert.deepStrictEqual(P.shadowReach('rgb(0, 0, 0) 0px 0px 0px 1px inset'), { top: 0, bottom: 0, left: 0, right: 0 }, 'inset không lan ra ngoài');
  assert.deepStrictEqual(P.shadowReach('rgb(0, 0, 0) 0px 0px 0px 2px'), { top: 2, bottom: 2, left: 2, right: 2 }, 'viền giả bằng spread');
  assert.strictEqual(P.shadowReach('rgb(0, 0, 0) 0px 0px 400px 0px').top, 48, 'bóng quá lớn bị chặn trần');
  assert.deepStrictEqual(P.shadowReach(undefined), { top: 0, bottom: 0, left: 0, right: 0 });
});

test('máy tính CASIO / VINACAL, màn hình máy tính, webcam PiP ⇒ được hiện trên khung Live / TV (không đóng băng, không cắt)', () => {
  // closest() giả: phần tử nằm trong các lớp gốc đã cho
  const el = (...roots) => ({ closest: (sel) => (sel.split(',').some((x) => roots.includes(x.trim())) ? {} : null) });
  for (const root of ['.calc', '.calc-screen', '#mnrec-webcam-stage', '.mnrec-crop-target']) assert.strictEqual(P.keepsOnAir(el(root)), true, root);
  for (const root of ['.calc-close', '.tools-bar', 'aside.menu', '.mn-dialog']) assert.strictEqual(P.keepsOnAir(el(root)), false, root);
  assert.strictEqual(P.keepsOnAir(null), false);
  assert.strictEqual(P.keepsOnAir({}), false, 'không có closest (nút văn bản)');
});

console.log(`\n${passed} test passed.`);
// [DM-COPYRIGHT-CORE: DoMiinhMath] Copyright (c) 2026 Đỗ Miinh Math — MinNote Proprietary (TDM-Reservation: 1).
