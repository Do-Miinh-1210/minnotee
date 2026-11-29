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
 * Kiểm thử v932 (M4) — WebView2 không được tự cấp micro / camera / đọc clipboard / quay tab mà không hỏi.
 * Kiểm tĩnh MainWindow.xaml.cs (không có test project C#): mọi quyền nhạy cảm phải qua MinNoteDialog,
 * không lưu vĩnh viễn vào profile, và quyền đã lưu từ bản cũ phải được đặt lại khi khởi động.
 * Run: node scripts/test_v932_webview_permissions.js
 */
const assert = require('assert');
const fs = require('fs');
const path = require('path');

const CS = fs.readFileSync(path.join(__dirname, '..', 'MainWindow.xaml.cs'), 'utf8');
const SENSITIVE = ['Microphone', 'Camera', 'ClipboardRead'];
let passed = 0;

function test(name, fn) {
  fn();
  passed += 1;
  console.log(`  ✓ ${name}`);
}

/** Khối { … } đầu tiên sau `anchor` (đếm ngoặc, bỏ qua chuỗi đơn giản). */
function blockAfter(src, anchor) {
  const at = src.indexOf(anchor);
  assert.ok(at >= 0, `không thấy ${anchor}`);
  const open = src.indexOf('{', at);
  let depth = 0;
  for (let i = open; i < src.length; i++) {
    const c = src[i];
    if (c === '"') { i = src.indexOf('"', i + 1); continue; }
    if (c === '{') depth++;
    else if (c === '}' && --depth === 0) return src.slice(open, i + 1);
  }
  throw new Error(`khối sau ${anchor} không đóng`);
}

const perm = blockAfter(CS, 'CoreWebView2.PermissionRequested +=');
const capture = blockAfter(CS, 'CoreWebView2.ScreenCaptureStarting +=');

test('PermissionRequested: không còn tự Allow micro/camera/clipboard theo điều kiện cũ', () => {
  for (const k of SENSITIVE) {
    const re = new RegExp(`PermissionKind\\.${k}\\s*\\|\\|`);
    assert.ok(!re.test(perm), `vẫn gom ${k} vào nhánh tự Allow`);
  }
});

test('PermissionRequested: quyền nhạy cảm hỏi qua MinNoteDialog (có deferral)', () => {
  assert.ok(/MinNoteDialog\.ShowConfirm\(/.test(perm), 'thiếu hộp thoại xác nhận');
  assert.ok(/GetDeferral\(\)/.test(perm), 'thiếu deferral để chờ người dùng');
  assert.ok(/SavesInProfile\s*=\s*false/.test(perm), 'không được lưu vĩnh viễn vào profile');
});

test('PermissionRequested: chỉ tự Allow tải nhiều tệp (xuất ảnh hàng loạt)', () => {
  const autoAllow = perm.match(/PermissionKind\s*==\s*CoreWebView2PermissionKind\.(\w+)\)\s*\{\s*e\.State\s*=\s*CoreWebView2PermissionState\.Allow/g) || [];
  assert.deepStrictEqual(autoAllow.map((s) => /\.(\w+)\)/.exec(s)[1]), ['MultipleAutomaticDownloads']);
});

test('mô tả đủ 3 quyền nhạy cảm cho hộp thoại', () => {
  const desc = blockAfter(CS, 'DescribeSensitivePermission(CoreWebView2PermissionKind kind)');
  for (const k of SENSITIVE) assert.ok(desc.includes(`CoreWebView2PermissionKind.${k}`), k);
});

test('khởi động: đặt lại quyền đã lưu từ bản cũ về Default', () => {
  const reset = blockAfter(CS, 'private async Task ResetPersistedSensitivePermissionsAsync()');
  assert.ok(/SetPermissionStateAsync\(/.test(reset));
  assert.ok(/CoreWebView2PermissionState\.Default/.test(reset));
  for (const k of SENSITIVE) assert.ok(reset.includes(`CoreWebView2PermissionKind.${k}`), k);
  assert.ok(/_\s*=\s*ResetPersistedSensitivePermissionsAsync\(\)/.test(CS), 'chưa gọi khi khởi tạo');
});

test('ScreenCaptureStarting: hỏi người dùng trước lần quay đầu tiên của phiên', () => {
  assert.ok(/MinNoteDialog\.ShowConfirm\(/.test(capture));
  assert.ok(/GetDeferral\(\)/.test(capture));
  assert.ok(/e\.Cancel\s*=\s*true/.test(capture));
});

console.log(`\n${passed} assertions passed.`);
/* [DM-COPYRIGHT-CORE: DoMiinhMath] Copyright (c) 2026 Đỗ Miinh Math — MinNote Proprietary (TDM-Reservation: 1). */
