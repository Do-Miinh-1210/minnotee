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
 * Cài đặt → Bản quyền (đếm ngược + Gia hạn) và việc cất 4 công cụ (Xác suất, Lượng giác,
 * Thống kê, Trang web nổi). Không mạng, không DOM thật.
 * Run: node scripts/test_license_settings.js
 */
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const ROOT = path.join(__dirname, '..');
const WB = path.join(ROOT, 'Resources', 'Whiteboard');
const SETTINGS_SRC = fs.readFileSync(path.join(WB, 'assets', 'minnote-license-settings.js'), 'utf8');
const LICENSE_SRC = fs.readFileSync(path.join(WB, 'assets', 'minnote-mobile-license.js'), 'utf8');
const park = require('./park_math_tools');
const hook = require('./apply_v10120_license_settings_patch');

let passed = 0;
let failed = 0;
function check(cond, name) {
  if (cond) { passed++; } else { failed++; console.error('FAIL:', name); }
}

function loadHelpers(api) {
  const win = { console, setInterval: () => 0, clearInterval() {}, navigator: {} };
  if (api) win.__minnoteMobileLicense = api;
  win.window = win;
  vm.createContext(win);
  vm.runInContext(SETTINGS_SRC, win, { filename: 'minnote-license-settings.js' });
  return win;
}

const H = loadHelpers(null).__minnoteLicenseSettingsHelpers;
const NOW = Date.UTC(2026, 11, 11, 9, 40, 0);
const MIN = 60 * 1000;
const HOUR = 60 * MIN;
const DAY = 24 * HOUR;

// --- countdown -------------------------------------------------------------
const c1 = H.countdownParts(NOW + 23 * HOUR + 41 * MIN, NOW);
check(c1 && c1.days === 0 && c1.hours === 23 && c1.minutes === 41 && !c1.expired && !c1.urgent, 'đếm 23 giờ 41 phút');
const c2 = H.countdownParts(NOW + 3 * DAY + 5 * HOUR + 30 * 1000, NOW);
check(c2.days === 3 && c2.hours === 5 && c2.minutes === 1, 'làm tròn lên phút: 3 ngày 5 giờ 1 phút');
check(H.countdownParts(NOW + 5 * HOUR, NOW).urgent === true, 'còn dưới 6 giờ thì báo gấp');
check(H.countdownParts(NOW - 1, NOW).expired === true, 'quá hạn thì expired');
check(H.countdownParts(null, NOW) === null && H.countdownParts(undefined, NOW) === null, 'không có hạn thì null');

// --- panel model -------------------------------------------------------------
const trial = H.panelModel({ mode: 'trial', title: 'Dùng thử 1 ngày (Supabase)', machineId: 'DCF3-0CE3-B47E', expiresMs: NOW + 23 * HOUR + 41 * MIN }, NOW);
check(trial.lead === 'Dùng thử còn', 'dùng thử: dòng "Dùng thử còn"');
check(JSON.stringify(trial.units.map((u) => u.n + ' ' + u.label)) === '["0 ngày","23 giờ","41 phút"]', 'ba ô ngày / giờ / phút');
check(/^Hết hạn lúc \d\d:\d\d \d\d\/\d\d\/2026$/.test(trial.until), 'dòng hết hạn lúc HH:MM DD/MM/YYYY: ' + trial.until);
check(trial.machineId === 'DCF3-0CE3-B47E' && trial.tone === 'ok', 'mã thiết bị + màu bình thường');
const gone = H.panelModel({ mode: 'trial', expiresMs: NOW - MIN }, NOW);
check(gone.lead === 'Đã hết hạn' && gone.units.length === 0 && gone.tone === 'expired', 'hết hạn: không còn ô đếm');
const life = H.panelModel({ mode: 'cloud', title: 'Đã kích hoạt', expiresMs: null }, NOW);
check(life.lead === 'Bản quyền không thời hạn' && life.units.length === 0 && life.until === '', 'bản quyền vĩnh viễn');
const paid = H.panelModel({ mode: 'cloud', expiresMs: NOW + 30 * DAY }, NOW);
check(paid.lead === 'Bản quyền còn' && paid.units[0].n === 30, 'bản quyền có hạn: còn 30 ngày');

// --- module wiring -------------------------------------------------------------
const fakeApi = { getState: () => ({ mode: 'trial', expiresMs: NOW + HOUR }), refresh: async () => ({}), redeemGiftKey: async () => ({ ok: false }) };
const withApi = loadHelpers(fakeApi);
check(typeof withApi.__minnoteLicenseSettings.mount === 'function', 'có API bản quyền điện thoại thì Cài đặt có mục Bản quyền');
check(loadHelpers(null).__minnoteLicenseSettings === undefined, 'Windows (không có API điện thoại): không thêm mục');
check(/contact: \{ zalo: ZALO_ADMIN_URL, phone: ADMIN_PHONE \}/.test(LICENSE_SRC), 'license API đưa liên hệ Zalo cho nút Gia hạn');
check((LICENSE_SRC.match(/expiresMs: (\(nextExpMs|giftFallback\.expiresMs$|trial\.expiresMs$|signedTrial\.expiresMs)/gm) || []).length === 4,
  'cả 4 trạng thái được dùng đều mang expiresMs (đám mây, tặng dự phòng, tặng, dùng thử ký)');

const html = fs.readFileSync(path.join(WB, 'index.html'), 'utf8');
const sw = fs.readFileSync(path.join(WB, 'sw-mobile.js'), 'utf8');
check(html.indexOf('minnote-mobile-license.js') < html.indexOf('minnote-license-settings.js') &&
  /<script src="\.\/assets\/minnote-license-settings\.js" defer><\/script>/.test(html), 'index.html nạp mục Bản quyền sau license (defer)');
check(sw.includes("'./assets/minnote-license-settings.js'"), 'PWA lưu sẵn tệp mục Bản quyền (ngoại tuyến)');

// --- bundle: hook into Cài đặt + parked tools ---------------------------------
const bundlePath = park.findBundle();
const bundle = fs.readFileSync(bundlePath, 'utf8');
check(hook.isPatched(bundle), 'bundle: Cài đặt có chỗ gắn mục Bản quyền');
check(bundle.split('className:"mn-lic-settings"').length - 1 === 1, 'bundle: đúng 1 mục Bản quyền');
check(park.status(bundle) === 'parked', 'bundle: 4 công cụ đã cất');
check(/XR=\["probTool","trigTool","statTool","webPanel",/.test(bundle), 'lệnh + phím tắt của 4 công cụ đã tắt');
check(!/webPanel:!0/.test(bundle), 'Trang web nổi tắt ở mọi host');

// cất ↔ bật lại phải trả về đúng từng byte
const restored = park.transform(bundle, true);
check(park.status(restored) === 'active', 'revert: 4 công cụ bật lại');
check(park.transform(restored, false) === bundle, 'cất lại sau revert ra đúng bundle hiện tại');
check(park.transform(bundle, false) === bundle, 'cất 2 lần không đổi gì');
check(hook.transform(hook.transform(bundle)) === bundle, 'móc Cài đặt chạy 2 lần không đổi gì');

console.log(`[test_license_settings] ${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
// [DM-COPYRIGHT-CORE: DoMiinhMath] Copyright (c) 2026 Đỗ Miinh Math — MinNote Proprietary (TDM-Reservation: 1).
