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

function isThirdPartyOss(relPosix) {
  const base = path.basename(relPosix);
  if (/(^|\/)mathjax\//i.test(relPosix)) return true;
  if (/(^|\/)fonts\//i.test(relPosix)) return true;
  if (/^katex\.min\./i.test(base)) return true;
  if (/^pdf-.*\.js$/i.test(base) || /^pdf\.worker-/i.test(base)) return true;
  if (/^qrcode\.min\.js$/i.test(base)) return true;
  if (/^capacitor-.*\.js$/i.test(base)) return true;
  if (/^index-[A-Za-z0-9_-]+\.js$/i.test(base)) return true;
  if (/^assets\/noteboard\/math\/physics\/(?:flat|space)\.js$/i.test(relPosix)) return true;
  if (/^assets\/vinacal\//i.test(relPosix)) return true;
  return false;
}

function tryLoadEsbuild() {
  try { return require(path.join(REPO_ROOT, 'mobile', 'node_modules', 'esbuild')); } catch (_) {}
  try { return require('esbuild'); } catch (_) {}
  return null;
}

function hardenPwaStage(stageDir) {
  const vaultPath = path.join(stageDir, 'assets', 'minnote.vault.mnsec');
  if (!fs.existsSync(vaultPath)) {
    throw new Error(`[mobile_build_pwa] Missing encrypted prompt vault: ${vaultPath}`);
  }
  const esbuild = tryLoadEsbuild();
  let removedMaps = 0;
  let minifiedJs = 0;
  let savedBytes = 0;

  const walk = (curDir) => {
    for (const ent of fs.readdirSync(curDir, { withFileTypes: true })) {
      const full = path.join(curDir, ent.name);
      if (ent.isDirectory()) {
        walk(full);
      } else if (ent.isFile()) {
        if (ent.name.endsWith('.map')) {
          fs.unlinkSync(full);
          removedMaps++;
          continue;
        }
        const relPosix = path.relative(stageDir, full).split(path.sep).join('/');
        if (esbuild && ent.name.toLowerCase().endsWith('.js') && !isThirdPartyOss(relPosix)) {
          try {
            const orig = fs.readFileSync(full, 'utf8');
            const res = esbuild.transformSync(orig, {
              loader: 'js',
              minify: true,
              legalComments: 'none',
              target: 'es2020'
            });
            if (res && res.code && res.code.length > 0 && res.code.length < orig.length) {
              fs.writeFileSync(full, res.code, 'utf8');
              minifiedJs++;
              savedBytes += (Buffer.byteLength(orig, 'utf8') - Buffer.byteLength(res.code, 'utf8'));
            }
          } catch (e) {
            console.warn(`[mobile_build_pwa] Minify skipped for ${relPosix}: ${e.message}`);
          }
        }
      }
    }
  };
  walk(stageDir);
  console.log(`[mobile_build_pwa] Hardened PWA bundle: minifiedJs=${minifiedJs} (saved ${(savedBytes / 1024).toFixed(1)} KB), removedMaps=${removedMaps}, esbuild=${Boolean(esbuild)}`);
}

function stampVersionMetadata(targetDir, version) {
  const swPath = path.join(targetDir, 'sw-mobile.js');
  if (fs.existsSync(swPath)) {
    let sw = fs.readFileSync(swPath, 'utf8');
    sw = sw.replace(/CACHE_VERSION\s*=\s*['"][^'"]*['"]/, `CACHE_VERSION="${version}"`);
    sw = sw.replace(/const CACHE_VERSION = ['"][^'"]*['"]/, `const CACHE_VERSION = '${version}'`);
    fs.writeFileSync(swPath, sw, 'utf8');
  }
  const indexPath = path.join(targetDir, 'index.html');
  if (fs.existsSync(indexPath)) {
    let html = fs.readFileSync(indexPath, 'utf8');
    if (/<meta\s+name=["']minnote-version["']/i.test(html)) {
      html = html.replace(/(<meta\s+name=["']minnote-version["']\s+content=["'])[^"']*(["'])/i, `$1${version}$2`);
    }
    fs.writeFileSync(indexPath, html, 'utf8');
  }
}

function main() {
  const version = readVersion();
  fs.mkdirSync(OUT_ROOT, { recursive: true });
  copyDirClean(WHITEBOARD_DIR, STAGE_DIR);
  hardenPwaStage(STAGE_DIR);
  stampVersionMetadata(STAGE_DIR, version);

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
