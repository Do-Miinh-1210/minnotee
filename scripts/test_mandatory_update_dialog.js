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
'use strict';

const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const xamlPath = path.join(ROOT, 'Views', 'MandatoryUpdateDialog.xaml');
const csPath = path.join(ROOT, 'Views', 'MandatoryUpdateDialog.xaml.cs');
const mainPath = path.join(ROOT, 'MainWindow.xaml.cs');
const svcPath = path.join(ROOT, 'Services', 'GitHubUpdateService.cs');

const xaml = fs.readFileSync(xamlPath, 'utf8');
const cs = fs.readFileSync(csPath, 'utf8');
const mainCs = fs.readFileSync(mainPath, 'utf8');
const svcCs = fs.readFileSync(svcPath, 'utf8');

let passed = 0;
let failed = 0;

function test(name, fn) {
  try {
    fn();
    console.log(`  PASS  ${name}`);
    passed++;
  } catch (err) {
    console.error(`  FAIL  ${name}\n        ${err.message}`);
    failed++;
  }
}

function assert(cond, msg) {
  if (!cond) throw new Error(msg);
}

console.log('[test_mandatory_update_dialog] Verifying mandatory update dialog invariants...');

test('1. MandatoryUpdateDialog.xaml has exactly ONE Button (BtnUpdateNow) and NO close/cancel/later UI', () => {
  const buttonTags = xaml.match(/<(?:ui:)?Button(?:\s|\/?>)/g) || [];
  assert(buttonTags.length === 1, `Expected exactly 1 Button, found ${buttonTags.length}`);
  assert(xaml.includes('x:Name="BtnUpdateNow"'), 'Missing BtnUpdateNow');
  assert(!/IsCancel\s*=\s*"True"/i.test(xaml), 'Must NOT have IsCancel="True"');
  assert(!/Content\s*=\s*"[✕×X]"/.test(xaml), 'Must NOT have X close button');
  assert(!/Để sau|Bỏ qua|Thoát|Đóng/.test(xaml.replace(/<!--[\s\S]*?-->/g, '')), 'Must NOT contain dismiss/exit labels');
});

test('2. MandatoryUpdateDialog.xaml.cs blocks OnClosing, WM_CLOSE, SC_CLOSE, WS_SYSMENU, Esc, Alt+F4, Alt+Space', () => {
  assert(cs.includes('WM_CLOSE = 0x0010'), 'Must define WM_CLOSE');
  assert(cs.includes('WM_SYSCOMMAND = 0x0112'), 'Must define WM_SYSCOMMAND');
  assert(cs.includes('SC_CLOSE = 0xF060'), 'Must define SC_CLOSE');
  assert(cs.includes('WS_SYSMENU'), 'Must strip WS_SYSMENU');
  assert(/OnClosing\s*\([\s\S]*?!_allowClose[\s\S]*?e\.Cancel\s*=\s*true/.test(cs), 'OnClosing must cancel when !_allowClose');
  assert(cs.includes('Key.Escape'), 'Must block Key.Escape');
  assert(cs.includes('e.SystemKey == Key.F4'), 'Must block Alt+F4');
  assert(cs.includes('e.SystemKey == Key.Space'), 'Must block Alt+Space');
});

test('3. Failed download or cancelled UAC keeps dialog open with retry prompt (never unlocks app)', () => {
  assert(cs.includes('_allowClose = false;'), 'Must reset _allowClose = false on failure');
  assert(cs.includes('Thử cập nhật lại'), 'Must switch button text to retry on failure');
  assert(cs.includes('PanelError.Visibility = Visibility.Visible'), 'Must show inline error banner on failure');
});

test('4. MainWindow automatically checks on startup, periodically (3 min), and on window activation', () => {
  assert(mainCs.includes('Loaded += (_, _) => _ = CheckForUpdateOnStartupAsync();'), 'Must hook startup check on Loaded');
  assert(mainCs.includes('_updateCheckTimer.Tick += (_, _) => _ = CheckForUpdateInBackgroundAsync("periodic");'), 'Must hook periodic update timer');
  assert(mainCs.includes('CheckForUpdateInBackgroundAsync("activated")'), 'Must re-check on window activation');
  assert(/CheckForUpdateInBackgroundAsync[\s\S]*?ShowMandatoryUpdateDialog\(update,\s*autoStartDelaySeconds:\s*3\)/.test(mainCs), 'Background check must open MandatoryUpdateDialog with 3s auto-start');
  assert(cs.includes('BeginAutoStartIfConfigured') && cs.includes('_autoStartTimer'), 'MandatoryUpdateDialog must auto-start countdown without requiring user click');
  assert(!mainCs.includes('ShowUpdatePromptDialog'), 'Old dismissable ShowUpdatePromptDialog must be removed');
  const updateRegionIdx = mainCs.indexOf('private async void BtnUpdateTop_Click');
  const updateRegion = mainCs.slice(updateRegionIdx, updateRegionIdx + 4500);
  assert(!updateRegion.includes('Để sau'), 'Update flow in MainWindow must NOT contain dismissable "Để sau" option');
});

test('5. MainWindow preserves SessionEnding shutdown release and pre-install whiteboard flush', () => {
  assert(/FlushForSessionEnding[\s\S]*?_activeMandatoryUpdateDialog\?\.AllowCloseForShutdown\(\)/.test(mainCs), 'FlushForSessionEnding must allow dialog close on OS shutdown');
  assert(mainCs.includes('FlushAndSaveWhiteboardAsync("pre_update_download"'), 'Must flush whiteboard before download');
  assert(mainCs.includes('FlushAndSaveWhiteboardAsync("pre_update_install"'), 'Must flush whiteboard before install');
  assert(mainCs.includes('MarkCleanExit("update", pendingUpdateRestore: true)'), 'Must mark clean update exit');
});

test('6. GitHubUpdateService supports inline onError and beforeShutdown right after installer launches', () => {
  assert(svcCs.includes('Action<string>? onError = null'), 'DownloadAndInstallUpdateAsync must accept onError');
  assert(svcCs.includes('Action? beforeShutdown = null'), 'DownloadAndInstallUpdateAsync must accept beforeShutdown');
  assert(/NativeErrorCode == 1223[\s\S]*?onError\?\.Invoke/.test(svcCs), 'UAC cancel must report inline error');
  assert(/beforeShutdown\?\.Invoke\(\);[\s\S]{0,120}Application\.Current\.Shutdown\(\)/.test(svcCs), 'beforeShutdown must run right before Application.Current.Shutdown()');
});

console.log(`[test_mandatory_update_dialog] Result: ${passed} passed, ${failed} failed.`);
if (failed > 0) process.exit(1);
// [DM-COPYRIGHT-CORE: DoMiinhMath] Copyright (c) 2026 Đỗ Miinh Math — MinNote Proprietary (TDM-Reservation: 1).
