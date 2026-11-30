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
/* ============================================================================
   MinNote Admin CLI — Xuất Khóa Tặng Dùng Thử (MNTRIAL-...) ký số ECDSA P-256
   Cách dùng:
     node scripts/admin_export_trial_key.js --days 7
     node scripts/admin_export_trial_key.js --days 3 --mid ABCD-1234-EF56 --label "Tặng thầy A"
     node scripts/admin_export_trial_key.js --days 7 --count 5 --window 30
   ============================================================================ */
'use strict';

const fs = require('fs');
const os = require('os');
const path = require('path');
const crypto = require('crypto');

const TOKEN_PREFIX = 'MNTRIAL-';
const DEFAULT_FEATURES = ['whiteboard', 'mindmap', 'tikz', 'bank'];
const PUBLIC_KEY_PEM = [
  '-----BEGIN PUBLIC KEY-----',
  'MFkwEwYHKoZIzj0CAQYIKoZIzj0DAQcDQgAEMxKM+zT4UCqwwChZaqVD7Mmx0J1t',
  'n2a+2nVKEEVMR/p/4g4NOG5Aza3GolnLx2VAMiD6ppYkvhy6ZanbCu20Yw==',
  '-----END PUBLIC KEY-----'
].join('\n');

function toBase64Url(buf) {
  return Buffer.from(buf).toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function parseArgs(argv) {
  const opts = {
    days: 7,
    hours: 0,
    mid: '*',
    windowDays: 30,
    label: '',
    count: 1,
    keyPath: path.join(os.homedir(), '.matrixexamai', 'license_signing_key.pem'),
    json: false
  };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--days' && argv[i + 1]) opts.days = parseInt(argv[++i], 10);
    else if (a === '--hours' && argv[i + 1]) opts.hours = parseInt(argv[++i], 10);
    else if (a === '--mid' && argv[i + 1]) opts.mid = String(argv[++i]).trim().toUpperCase() || '*';
    else if (a === '--window' && argv[i + 1]) opts.windowDays = parseInt(argv[++i], 10);
    else if (a === '--label' && argv[i + 1]) opts.label = String(argv[++i]).trim();
    else if (a === '--count' && argv[i + 1]) opts.count = Math.max(1, Math.min(100, parseInt(argv[++i], 10) || 1));
    else if (a === '--key' && argv[i + 1]) opts.keyPath = path.resolve(argv[++i]);
    else if (a === '--json') opts.json = true;
    else if (a === '--help' || a === '-h') {
      console.log('Usage: node scripts/admin_export_trial_key.js [--days 7 | --hours 24] [--mid *|XXXX-XXXX-XXXX] [--window 30] [--label "text"] [--count 1] [--json]');
      process.exit(0);
    }
  }
  return opts;
}

function formatUtcIso(date) {
  return date.toISOString().replace(/\.\d{3}Z$/, 'Z');
}

function formatDateYmd(date) {
  const pad = (n) => String(n).padStart(2, '0');
  return `${date.getUTCFullYear()}${pad(date.getUTCMonth() + 1)}${pad(date.getUTCDate())}`;
}

function generateGiftTrialKey(privateKeyPem, opts) {
  const totalHours = opts.hours > 0 ? opts.hours : Math.max(1, (opts.days || 7) * 24);
  if (totalHours < 1 || totalHours > 365 * 24) {
    throw new Error('Thời lượng phải từ 1 giờ đến 8760 giờ (365 ngày).');
  }
  const now = new Date();
  const windowDays = Math.max(1, Math.min(365, opts.windowDays || 30));
  const redeemBefore = new Date(now.getTime() + windowDays * 86400000);
  const randHex = crypto.randomBytes(4).toString('hex').toUpperCase();
  const codeId = `GT-${formatDateYmd(now)}-${randHex}`;
  const label = opts.label || (totalHours % 24 === 0 ? `Quà tặng dùng thử ${totalHours / 24} ngày` : `Quà tặng dùng thử ${totalHours} giờ`);

  const payload = {
    v: 1,
    kind: 'gift_trial',
    id: codeId,
    mid: opts.mid || '*',
    hours: totalHours,
    redeem_before: formatUtcIso(redeemBefore),
    issued_at: formatUtcIso(now),
    label,
    features: DEFAULT_FEATURES
  };

  const payloadBytes = Buffer.from(JSON.stringify(payload), 'utf8');
  const sigDer = crypto.sign('sha256', payloadBytes, {
    key: privateKeyPem,
    dsaEncoding: 'der'
  });

  // Self-verify against embedded MinNote public key
  const verified = crypto.verify('sha256', payloadBytes, { key: PUBLIC_KEY_PEM, dsaEncoding: 'der' }, sigDer);
  if (!verified) {
    throw new Error('Khóa bí mật không khớp với khóa công khai nhúng trong MinNote.');
  }

  const token = `${TOKEN_PREFIX}${toBase64Url(payloadBytes)}.${toBase64Url(sigDer)}`;
  return { token, payload };
}

function main() {
  const opts = parseArgs(process.argv.slice(2));
  if (!fs.existsSync(opts.keyPath)) {
    console.error(`[admin_export_trial_key] Không tìm thấy khóa bí mật Admin: ${opts.keyPath}`);
    process.exit(1);
  }
  const privateKeyPem = fs.readFileSync(opts.keyPath, 'utf8');
  const results = [];
  for (let i = 0; i < opts.count; i++) {
    results.push(generateGiftTrialKey(privateKeyPem, opts));
  }

  if (opts.json) {
    console.log(JSON.stringify(results.length === 1 ? results[0] : results, null, 2));
    return;
  }

  console.log(`=== XUẤT KHÓA TẶNG DÙNG THỬ MINNOTE (${results.length} mã • Ký số ECDSA P-256) ===`);
  results.forEach((r, idx) => {
    const scope = r.payload.mid === '*' ? 'Mọi máy Windows/Mobile (1 lần/máy)' : `Riêng Mã máy ${r.payload.mid}`;
    console.log(`\n[${idx + 1}] Mã ID: ${r.payload.id} | ${r.payload.label} (${r.payload.hours} giờ)`);
    console.log(`    Phạm vi: ${scope} | Hạn chót nhập: ${r.payload.redeem_before}`);
    console.log(`    KHÓA:    ${r.token}`);
  });
}

if (require.main === module) {
  main();
}

module.exports = { generateGiftTrialKey, PUBLIC_KEY_PEM };
/* [DM-COPYRIGHT-CORE: DoMiinhMath] Copyright (c) 2026 Đỗ Miinh Math — MinNote Proprietary (TDM-Reservation: 1). */
