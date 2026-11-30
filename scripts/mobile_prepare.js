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
const { spawnSync } = require('child_process');

const REPO_ROOT = path.resolve(__dirname, '..');
const MOBILE_DIR = path.join(REPO_ROOT, 'mobile');
const WWW_DIR = path.join(MOBILE_DIR, 'www');
const WHITEBOARD_DIR = path.join(REPO_ROOT, 'Resources', 'Whiteboard');
const CSPROJ_PATH = path.join(REPO_ROOT, 'MinNote.csproj');

function parseArgs(argv) {
  const opts = { platform: 'android', skipSync: false };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--platform' && argv[i + 1]) {
      opts.platform = String(argv[++i]).toLowerCase();
    } else if (a === '--skip-sync') {
      opts.skipSync = true;
    }
  }
  return opts;
}

function readAppVersion() {
  const xml = fs.readFileSync(CSPROJ_PATH, 'utf8');
  const m = /<Version>\s*([^<\s]+)\s*<\/Version>/i.exec(xml);
  const versionName = m ? m[1].trim() : '0.0.9.39';
  const nums = versionName.split('.').map((n) => parseInt(n, 10) || 0);
  while (nums.length < 4) nums.push(0);
  const versionCode = Math.max(1, nums[0] * 1000000 + nums[1] * 10000 + nums[2] * 100 + nums[3]);
  return { versionName, versionCode };
}

function copyDirClean(src, dst) {
  fs.rmSync(dst, { recursive: true, force: true });
  fs.mkdirSync(dst, { recursive: true });
  const skipNames = new Set(['.DS_Store', 'Thumbs.db']);
  const walk = (curSrc, curDst) => {
    const entries = fs.readdirSync(curSrc, { withFileTypes: true });
    for (const ent of entries) {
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

function runCmd(cmd, args, cwd, allowFail) {
  const isWin = process.platform === 'win32';
  const res = spawnSync(cmd, args, {
    cwd,
    stdio: 'inherit',
    shell: isWin
  });
  if (res.status !== 0 && !allowFail) {
    throw new Error(`Command failed (${res.status}): ${cmd} ${args.join(' ')}`);
  }
  return res.status === 0;
}

function patchAndroidProject(versionName, versionCode) {
  const androidDir = path.join(MOBILE_DIR, 'android');
  if (!fs.existsSync(androidDir)) return;

  // 1. Patch app/build.gradle: versionCode, versionName, and optional release keystore signing
  const appGradlePath = path.join(androidDir, 'app', 'build.gradle');
  if (fs.existsSync(appGradlePath)) {
    let gradle = fs.readFileSync(appGradlePath, 'utf8');
    gradle = gradle.replace(/versionCode\s+\d+/, `versionCode ${versionCode}`);
    gradle = gradle.replace(/versionName\s+"[^"]*"/, `versionName "${versionName}"`);

    if (!gradle.includes('MINNOTE_KEYSTORE_PATH')) {
      const signingBlock = [
        '    signingConfigs {',
        '        release {',
        '            def ksPath = System.getenv("MINNOTE_KEYSTORE_PATH")',
        '            if (ksPath != null && !ksPath.trim().isEmpty()) {',
        '                storeFile file(ksPath)',
        '                storePassword System.getenv("MINNOTE_KEYSTORE_PASSWORD") ?: ""',
        '                keyAlias System.getenv("MINNOTE_KEY_ALIAS") ?: "minnote"',
        '                keyPassword System.getenv("MINNOTE_KEY_PASSWORD") ?: ""',
        '            }',
        '        }',
        '    }',
        '    buildTypes {'
      ].join('\n');
      gradle = gradle.replace(/^[ \t]*buildTypes\s*\{/m, signingBlock);
      gradle = gradle.replace(
        /(release\s*\{[\s\S]*?minifyEnabled\s+\w+)/,
        '$1\n            signingConfig System.getenv("MINNOTE_KEYSTORE_PATH") ? signingConfigs.release : signingConfigs.debug'
      );
    }
    fs.writeFileSync(appGradlePath, gradle, 'utf8');
    console.log(`[mobile_prepare] Patched app/build.gradle (versionName=${versionName}, versionCode=${versionCode})`);
  }

  // 2. Patch AndroidManifest.xml: hardware acceleration + full configChanges so rotation preserves strokes
  const manifestPath = path.join(androidDir, 'app', 'src', 'main', 'AndroidManifest.xml');
  if (fs.existsSync(manifestPath)) {
    let manifest = fs.readFileSync(manifestPath, 'utf8');
    if (!manifest.includes('android:hardwareAccelerated="true"')) {
      manifest = manifest.replace('<application', '<application\n        android:hardwareAccelerated="true"');
    }
    manifest = manifest.replace(
      /android:configChanges="[^"]*"/,
      'android:configChanges="orientation|keyboardHidden|keyboard|screenSize|locale|smallestScreenSize|screenLayout|uiMode|navigation|density"'
    );
    fs.writeFileSync(manifestPath, manifest, 'utf8');
    console.log('[mobile_prepare] Patched AndroidManifest.xml (hardwareAccelerated + safe rotation configChanges)');
  }

  // 3. Patch strings.xml app_name
  const stringsPath = path.join(androidDir, 'app', 'src', 'main', 'res', 'values', 'strings.xml');
  if (fs.existsSync(stringsPath)) {
    let stringsXml = fs.readFileSync(stringsPath, 'utf8');
    stringsXml = stringsXml.replace(/<string name="app_name">[^<]*<\/string>/, '<string name="app_name">MinNote</string>');
    stringsXml = stringsXml.replace(/<string name="title_activity_main">[^<]*<\/string>/, '<string name="title_activity_main">MinNote</string>');
    fs.writeFileSync(stringsPath, stringsXml, 'utf8');
  }

  // 4. Populate crisp MinNote Android icons & splash screen from Assets/app.ico
  const resDir = path.join(androidDir, 'app', 'src', 'main', 'res');
  const pyCmd = process.platform === 'win32' ? 'python' : 'python3';
  const okIcons = runCmd(pyCmd, [path.join(REPO_ROOT, 'scripts', 'generate_mobile_icons.py'), '--android-res', resDir], REPO_ROOT, true);
  if (!okIcons) {
    console.warn('[mobile_prepare] Warning: Pillow icon generation skipped (install Pillow to regenerate Android mipmaps).');
  }
}

function patchIosProject(versionName, versionCode) {
  const plistPath = path.join(MOBILE_DIR, 'ios', 'App', 'App', 'Info.plist');
  if (!fs.existsSync(plistPath)) return;
  let plist = fs.readFileSync(plistPath, 'utf8');
  plist = plist.replace(
    /(<key>CFBundleShortVersionString<\/key>\s*<string>)[^<]*(<\/string>)/,
    `$1${versionName}$2`
  );
  plist = plist.replace(
    /(<key>CFBundleVersion<\/key>\s*<string>)[^<]*(<\/string>)/,
    `$1${versionCode}$2`
  );
  fs.writeFileSync(plistPath, plist, 'utf8');
  console.log(`[mobile_prepare] Patched iOS Info.plist (version=${versionName}, build=${versionCode})`);
}

function main() {
  const opts = parseArgs(process.argv.slice(2));
  const { versionName, versionCode } = readAppVersion();

  console.log(`[mobile_prepare] MinNote v${versionName} (versionCode=${versionCode}) -> platform=${opts.platform}`);

  // 1. Copy Resources/Whiteboard into mobile/www
  copyDirClean(WHITEBOARD_DIR, WWW_DIR);
  console.log(`[mobile_prepare] Synced Whiteboard bundle to ${path.relative(REPO_ROOT, WWW_DIR)}`);

  if (opts.skipSync) {
    console.log('[mobile_prepare] --skip-sync specified; done.');
    return;
  }

  if (!fs.existsSync(path.join(MOBILE_DIR, 'node_modules', '@capacitor', 'cli'))) {
    console.log('[mobile_prepare] Installing mobile/node_modules...');
    runCmd('npm', ['install'], MOBILE_DIR, false);
  }

  const platforms = opts.platform === 'all' ? ['android', 'ios'] : [opts.platform];
  for (const plat of platforms) {
    if (plat !== 'android' && plat !== 'ios') {
      throw new Error(`Unsupported mobile platform: ${plat}`);
    }
    const platDir = path.join(MOBILE_DIR, plat);
    if (!fs.existsSync(platDir)) {
      console.log(`[mobile_prepare] Adding Capacitor ${plat} project...`);
      runCmd('npx', ['cap', 'add', plat], MOBILE_DIR, false);
    }
    console.log(`[mobile_prepare] Running npx cap sync ${plat}...`);
    // On non-macOS hosts, `cap sync ios` runs `pod install` which may exit non-zero; copy step still succeeds.
    if (plat === 'ios' && process.platform !== 'darwin') {
      runCmd('npx', ['cap', 'copy', 'ios'], MOBILE_DIR, false);
    } else {
      runCmd('npx', ['cap', 'sync', plat], MOBILE_DIR, false);
    }
    if (plat === 'android') patchAndroidProject(versionName, versionCode);
    if (plat === 'ios') patchIosProject(versionName, versionCode);
  }

  console.log('[mobile_prepare] Mobile project preparation COMPLETE!');
}

main();
/* [DM-COPYRIGHT-CORE: DoMiinhMath] Copyright (c) 2026 Đỗ Miinh Math — MinNote Proprietary (TDM-Reservation: 1). */
