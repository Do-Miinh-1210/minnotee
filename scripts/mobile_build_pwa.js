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
'use strict';

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { spawnSync } = require('child_process');

const REPO_ROOT = path.resolve(__dirname, '..');
const WHITEBOARD_DIR = path.join(REPO_ROOT, 'Resources', 'Whiteboard');
const OUT_ROOT = path.join(REPO_ROOT, 'dist', 'mobile');
const STAGE_DIR = path.join(OUT_ROOT, 'MinNote_Mobile_PWA');
const ZIP_PATH = path.join(OUT_ROOT, 'MinNote_Mobile_PWA.zip');
const SHA_PATH = ZIP_PATH + '.sha256';
const CSPROJ_PATH = path.join(REPO_ROOT, 'MinNote.csproj');

function readVersion() {
  const xml = fs.readFileSync(CSPROJ_PATH, 'utf8');
  const m = /<Version>\s*([^<\s]+)\s*<\/Version>/i.exec(xml);
  return m ? m[1].trim() : '0.0.9.39';
}

function copyDirClean(src, dst) {
  fs.rmSync(dst, { recursive: true, force: true });
  fs.mkdirSync(dst, { recursive: true });
  const skipNames = new Set(['.DS_Store', 'Thumbs.db']);
  const walk = (curSrc, curDst) => {
    for (const ent of fs.readdirSync(curSrc, { withFileTypes: true })) {
      if (skipNames.has(ent.name)) continue;
      const s = path.join(curSrc, ent.name);
      const d = path.join(curDst, ent.name);
      if (ent.isDirectory()) {
        fs.mkdirSync(d, { recursive: true });
        walk(s, d);
      } else if (ent.isFile()) {
        fs.copyFileSync(s, d);
      }
    }
  };
  walk(src, dst);
}

function createZipWithPython(srcDir, zipPath) {
  const pyCmd = process.platform === 'win32' ? 'python' : 'python3';
  const pyCode = [
    'import os, sys, zipfile',
    'src, out = sys.argv[1], sys.argv[2]',
    'with zipfile.ZipFile(out, "w", zipfile.ZIP_DEFLATED, compresslevel=6) as zf:',
    '    for root, dirs, files in os.walk(src):',
    '        dirs.sort()',
    '        for f in sorted(files):',
    '            full = os.path.join(root, f)',
    '            rel = os.path.relpath(full, src).replace("\\\\", "/")',
    '            zf.write(full, rel)'
  ].join('\n');
  const res = spawnSync(pyCmd, ['-c', pyCode, srcDir, zipPath], { stdio: 'inherit' });
  if (res.status !== 0) {
    throw new Error(`Python zip creation failed with exit code ${res.status}`);
  }
}

function main() {
  const version = readVersion();
  fs.mkdirSync(OUT_ROOT, { recursive: true });
  copyDirClean(WHITEBOARD_DIR, STAGE_DIR);

  // Stamp build metadata JSON for PWA deployments
  const metaPath = path.join(STAGE_DIR, 'mobile-build.json');
  fs.writeFileSync(
    metaPath,
    JSON.stringify({
      $copyright: 'Copyright (c) 2026 Đỗ Miinh Math — MinNote Proprietary (TDM-Reservation: 1).',
      app: 'MinNote Mobile PWA',
      version,
      builtUtc: new Date().toISOString()
    }, null, 2) + '\n',
    'utf8'
  );

  if (fs.existsSync(ZIP_PATH)) fs.unlinkSync(ZIP_PATH);
  createZipWithPython(STAGE_DIR, ZIP_PATH);

  const buf = fs.readFileSync(ZIP_PATH);
  const sha = crypto.createHash('sha256').update(buf).digest('hex').toLowerCase();
  fs.writeFileSync(SHA_PATH, `${sha}  MinNote_Mobile_PWA.zip\n`, 'utf8');

  const mb = (buf.length / (1024 * 1024)).toFixed(2);
  console.log(`[mobile_build_pwa] Built ${path.relative(REPO_ROOT, ZIP_PATH)} (${mb} MB, v${version})`);
  console.log(`[mobile_build_pwa] SHA-256: ${sha}`);
}

main();
/* [DM-COPYRIGHT-CORE: DoMiinhMath] Copyright (c) 2026 Đỗ Miinh Math — MinNote Proprietary (TDM-Reservation: 1). */
