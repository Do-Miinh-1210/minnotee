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
 * Kiểm thử v932 (H2) — installer.iss chạy quyền admin không được lấy đường dẫn gỡ cài đặt từ HKCU
 * (nhánh người dùng thường ghi được) rồi Exec, vì đó là đường leo thang đặc quyền.
 * Không có ISCC trên máy dev → kiểm tĩnh mã Pascal Script; CI vẫn biên dịch installer thật.
 * Run: node scripts/test_v932_installer_uninstall_hklm.js
 */
const assert = require('assert');
const fs = require('fs');
const path = require('path');

const ISS = fs.readFileSync(path.join(__dirname, '..', 'installer.iss'), 'utf8');
let passed = 0;

function test(name, fn) {
  fn();
  passed += 1;
  console.log(`  ✓ ${name}`);
}

/** Thân một function/procedure Pascal: từ khai báo tới `end;` đóng khối begin ngoài cùng. */
function pascalBody(src, header) {
  const start = src.indexOf(header);
  assert.ok(start >= 0, `không thấy ${header}`);
  const tail = src.slice(start);
  const lines = tail.split(/\r?\n/);
  let depth = 0;
  const out = [];
  for (const line of lines) {
    out.push(line);
    const code = line.replace(/\/\/.*$/, '');
    depth += (code.match(/\b(begin|case|try)\b/gi) || []).length;
    const ends = (code.match(/\bend\b/gi) || []).length;
    if (ends) {
      depth -= ends;
      if (depth <= 0 && out.length > 1) break;
    }
  }
  return out.join('\n');
}

test('PrivilegesRequired=admin (bộ cài chạy đặc quyền cao)', () => {
  assert.ok(/^PrivilegesRequired=admin\s*$/m.test(ISS));
});

const getUninstall = pascalBody(ISS, 'function GetUninstallString(');
const uninstallOld = pascalBody(ISS, 'procedure UnInstallOldVersion(');
const strip = (s) => s.split(/\r?\n/).map((l) => l.replace(/\/\/.*$/, '')).join('\n');

test('GetUninstallString chỉ đọc HKLM/HKLM64, không đọc HKCU/HKCU64', () => {
  const code = strip(getUninstall);
  assert.ok(!/\bHKCU(32|64)?\b|HKEY_CURRENT_USER/i.test(code), code);
  assert.ok(/RegQueryStringValue\(HKLM\b/.test(code), 'thiếu HKLM');
});

test('UnInstallOldVersion chỉ Exec chuỗi lấy từ GetUninstallString', () => {
  const code = strip(uninstallOld);
  assert.ok(/GetUninstallString\(/.test(code));
  assert.ok(!/RegQueryStringValue\(/.test(code), 'không được tự đọc registry khác');
  assert.ok(/Exec\(sUnInstallString/.test(code));
});

test('không chỗ nào khác Exec chuỗi đọc từ HKCU', () => {
  const code = strip(ISS);
  const hkcuReads = code.match(/RegQueryStringValue\(HKCU(32|64)?\b[^;]*/gi) || [];
  assert.deepStrictEqual(hkcuReads, []);
});

console.log(`\n${passed} assertions passed.`);
/* [DM-COPYRIGHT-CORE: DoMiinhMath] Copyright (c) 2026 Đỗ Miinh Math — MinNote Proprietary (TDM-Reservation: 1). */
