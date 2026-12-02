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
  try { return require(path.join(MOBILE_DIR, 'node_modules', 'esbuild')); } catch (_) {}
  try { return require('esbuild'); } catch (_) {}
  return null;
}

function hardenWebBundle(targetDir) {
  const vaultPath = path.join(targetDir, 'assets', 'minnote.vault.mnsec');
  if (!fs.existsSync(vaultPath)) {
    throw new Error(`[mobile_prepare] Missing encrypted prompt vault: ${vaultPath}`);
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
        const relPosix = path.relative(targetDir, full).split(path.sep).join('/');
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
            console.warn(`[mobile_prepare] Minify skipped for ${relPosix}: ${e.message}`);
          }
        }
      }
    }
  };
  walk(targetDir);

  const savedKb = (savedBytes / 1024).toFixed(1);
  console.log(`[mobile_prepare] Hardened web bundle: minifiedJs=${minifiedJs} (saved ${savedKb} KB), removedMaps=${removedMaps}, esbuild=${Boolean(esbuild)}`);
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
        /(release\s*\{[\s\S]*?minifyEnabled\s+)\w+/,
        '$1true\n            signingConfig System.getenv("MINNOTE_KEYSTORE_PATH") ? signingConfigs.release : signingConfigs.debug'
      );
    } else {
      gradle = gradle.replace(/(release\s*\{[\s\S]*?minifyEnabled\s+)false/, '$1true');
    }
    gradle = gradle.replace(
      /getDefaultProguardFile\(\s*['"]proguard-android\.txt['"]\s*\)/g,
      "getDefaultProguardFile('proguard-android-optimize.txt')"
    );
    fs.writeFileSync(appGradlePath, gradle, 'utf8');
    console.log(`[mobile_prepare] Patched app/build.gradle (versionName=${versionName}, versionCode=${versionCode}, R8 minifyEnabled=true)`);
  }

  // 1b. Write Capacitor 8 safe R8 / ProGuard keep rules
  const proguardPath = path.join(androidDir, 'app', 'proguard-rules.pro');
  if (fs.existsSync(proguardPath)) {
    let rules = fs.readFileSync(proguardPath, 'utf8');
    if (!rules.includes('MINNOTE_CAPACITOR_R8_RULES')) {
      const extraRules = [
        '',
        '# MINNOTE_CAPACITOR_R8_RULES (DM-COPYRIGHT-OWNER: DoMiinhMath)',
        '-keep class com.getcapacitor.** { *; }',
        '-keep class io.ionic.** { *; }',
        '-keep class com.domiinhmath.minnote.** { *; }',
        '-keep @com.getcapacitor.annotation.CapacitorPlugin class * { *; }',
        '-keep class * extends com.getcapacitor.Plugin { *; }',
        '-keep class * extends com.getcapacitor.BridgeActivity { *; }',
        '-keepattributes *Annotation*,Signature,InnerClasses,EnclosingMethod,JavascriptInterface',
        '-keepclassmembers class * {',
        '    @android.webkit.JavascriptInterface <methods>;',
        '    @com.getcapacitor.PluginMethod <methods>;',
        '}',
        '-keep class androidx.webkit.** { *; }',
        '-dontwarn com.getcapacitor.**',
        '-dontwarn org.apache.cordova.**',
        '-dontwarn kotlinx.coroutines.**',
        '-dontwarn org.codehaus.mojo.**',
        '-dontwarn javax.annotation.**',
        ''
      ].join('\n');
      rules = rules.trimEnd() + '\n' + extraRules;
      fs.writeFileSync(proguardPath, rules, 'utf8');
      console.log('[mobile_prepare] Appended Capacitor 8 R8 keep rules to app/proguard-rules.pro');
    }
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

function stampWebVersion(targetDir, versionName) {
  const swPath = path.join(targetDir, 'sw-mobile.js');
  if (fs.existsSync(swPath)) {
    let sw = fs.readFileSync(swPath, 'utf8');
    sw = sw.replace(/CACHE_VERSION\s*=\s*['"][^'"]*['"]/, `CACHE_VERSION="${versionName}"`);
    sw = sw.replace(/const CACHE_VERSION = ['"][^'"]*['"]/, `const CACHE_VERSION = '${versionName}'`);
    fs.writeFileSync(swPath, sw, 'utf8');
  }
  const indexPath = path.join(targetDir, 'index.html');
  if (fs.existsSync(indexPath)) {
    let html = fs.readFileSync(indexPath, 'utf8');
    if (/<meta\s+name=["']minnote-version["']/i.test(html)) {
      html = html.replace(/(<meta\s+name=["']minnote-version["']\s+content=["'])[^"']*(["'])/i, `$1${versionName}$2`);
    }
    fs.writeFileSync(indexPath, html, 'utf8');
  }
}

function main() {
  const opts = parseArgs(process.argv.slice(2));
  const { versionName, versionCode } = readAppVersion();

  console.log(`[mobile_prepare] MinNote v${versionName} (versionCode=${versionCode}) -> platform=${opts.platform}`);

  // 1. Copy Resources/Whiteboard into mobile/www
  copyDirClean(WHITEBOARD_DIR, WWW_DIR);
  console.log(`[mobile_prepare] Synced Whiteboard bundle to ${path.relative(REPO_ROOT, WWW_DIR)}`);

  if (opts.skipSync) {
    hardenWebBundle(WWW_DIR);
    stampWebVersion(WWW_DIR, versionName);
    console.log('[mobile_prepare] --skip-sync specified; done.');
    return;
  }

  if (!fs.existsSync(path.join(MOBILE_DIR, 'node_modules', '@capacitor', 'cli'))) {
    console.log('[mobile_prepare] Installing mobile/node_modules...');
    runCmd('npm', ['install'], MOBILE_DIR, false);
  }

  // 1b. Harden mobile/www (verify encrypted vault, strip .map, selectively minify first-party JS)
  hardenWebBundle(WWW_DIR);
  stampWebVersion(WWW_DIR, versionName);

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
