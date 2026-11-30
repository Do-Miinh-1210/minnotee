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
const os = require('os');
const path = require('path');
const zlib = require('zlib');
const crypto = require('crypto');

const BuildVault = require('./build_vault.js');

const REPO_ROOT = path.resolve(__dirname, '..');
const WHITEBOARD_DIR = path.join(REPO_ROOT, 'Resources', 'Whiteboard');
const PAK_OUT_PATH = path.join(REPO_ROOT, 'Resources', 'minnote.mnpak');

const MNPAK_MAGIC = Buffer.from('MNPAK1', 'ascii');
const MNPAK_VERSION = 1;
const DEFAULT_KEY_ID = 1;
const FLAG_GZIP = 0x01;
const FLAG_ECDSA_SIG = 0x02;

const ALREADY_COMPRESSED_EXT = new Set([
  '.png', '.jpg', '.jpeg', '.webp', '.gif', '.woff2', '.woff', '.mp4', '.webm', '.zip', '.mnsec'
]);

const MIME_MAP = {
  '.html': 'text/html; charset=utf-8',
  '.htm': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.cjs': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
  '.woff': 'font/woff',
  '.ttf': 'font/ttf',
  '.otf': 'font/otf',
  '.wasm': 'application/wasm',
  '.txt': 'text/plain; charset=utf-8',
  '.mnsec': 'application/octet-stream',
  '.mngeo': 'text/plain; charset=utf-8'
};

function getMimeType(relPath) {
  const ext = path.extname(relPath).toLowerCase();
  return MIME_MAP[ext] || 'application/octet-stream';
}

function isThirdPartyOss(relPosix) {
  const base = path.basename(relPosix);
  if (/(^|\/)mathjax\//i.test(relPosix)) return true;
  if (/(^|\/)fonts\//i.test(relPosix)) return true;
  if (/^katex\.min\./i.test(base)) return true;
  if (/^pdf-.*\.js$/i.test(base) || /^pdf\.worker-/i.test(base)) return true;
  if (/^qrcode\.min\.js$/i.test(base)) return true;
  if (/^capacitor-.*\.js$/i.test(base)) return true;
  if (/^index-[A-Za-z0-9_-]+\.js$/i.test(base)) return true; // already Vite-bundled
  if (/^assets\/noteboard\/math\/physics\/(?:flat|space)\.js$/i.test(relPosix)) return true; // already bundled
  if (/^assets\/vinacal\//i.test(relPosix)) return true;
  return false;
}

function tryLoadEsbuild() {
  try { return require('esbuild'); } catch (_) {}
  try { return require(path.join(REPO_ROOT, 'mobile', 'node_modules', 'esbuild')); } catch (_) {}
  return null;
}

function tryLoadAdminSigningKeyPem() {
  const envPem = process.env.MINNOTE_VAULT_SIGN_KEY;
  if (envPem && envPem.includes('PRIVATE KEY')) return envPem;
  const candidate = process.env.MINNOTE_VAULT_SIGN_KEY_PATH ||
    path.join(os.homedir(), '.matrixexamai', 'license_signing_key.pem');
  if (candidate && fs.existsSync(candidate)) {
    try {
      const pem = fs.readFileSync(candidate, 'utf8');
      const pubFromPriv = crypto.createPublicKey(pem).export({ type: 'spki', format: 'pem' }).trim();
      if (pubFromPriv === BuildVault.ADMIN_PUBLIC_KEY_PEM.trim()) return pem;
    } catch (_) {}
  }
  return null;
}

function walkFiles(rootDir, currentDir, out) {
  const skip = new Set(['.DS_Store', 'Thumbs.db']);
  for (const ent of fs.readdirSync(currentDir, { withFileTypes: true })) {
    if (skip.has(ent.name)) continue;
    const full = path.join(currentDir, ent.name);
    if (ent.isDirectory()) {
      walkFiles(rootDir, full, out);
    } else if (ent.isFile()) {
      if (ent.name.endsWith('.map')) continue; // Never ship source maps inside .mnpak
      const rel = path.relative(rootDir, full).split(path.sep).join('/');
      out.push({ rel, full });
    }
  }
}

function buildPak(opts = {}) {
  if (!fs.existsSync(WHITEBOARD_DIR)) {
    throw new Error(`Whiteboard directory not found: ${WHITEBOARD_DIR}`);
  }

  // Ensure vault exists and is valid before packing
  BuildVault.runVerify();

  const files = [];
  walkFiles(WHITEBOARD_DIR, WHITEBOARD_DIR, files);
  files.sort((a, b) => (a.rel < b.rel ? -1 : a.rel > b.rel ? 1 : 0));

  const esbuild = opts.noMinify ? null : tryLoadEsbuild();
  const aesKey = BuildVault.deriveAesKey(DEFAULT_KEY_ID, 'pak');
  const signingKeyPem = opts.noSign ? null : tryLoadAdminSigningKeyPem();

  const indexEntries = [];
  const dataChunks = [];
  let dataOffset = 0;
  let totalRawBytes = 0;
  let minifiedCount = 0;

  for (const { rel, full } of files) {
    let rawBuf = fs.readFileSync(full);
    const ext = path.extname(rel).toLowerCase();

    // Selective first-party JS minification (strictly preserving third-party OSS per AGENTS.md §2)
    if (esbuild && ext === '.js' && !isThirdPartyOss(rel)) {
      try {
        const res = esbuild.transformSync(rawBuf.toString('utf8'), {
          loader: 'js',
          minify: true,
          legalComments: 'none',
          target: 'es2020'
        });
        if (res && res.code && res.code.length > 0) {
          rawBuf = Buffer.from(res.code, 'utf8');
          minifiedCount++;
        }
      } catch (_) {
        // Keep original file verbatim if transform warns/fails
      }
    }

    totalRawBytes += rawBuf.length;
    const sha256 = crypto.createHash('sha256').update(rawBuf).digest('hex');
    const shouldCompress = !ALREADY_COMPRESSED_EXT.has(ext) && rawBuf.length >= 256;
    const payloadBuf = shouldCompress ? zlib.gzipSync(rawBuf, { level: 6 }) : rawBuf;

    const fileNonce = crypto.randomBytes(12);
    const relLower = rel.toLowerCase();
    const aad = Buffer.from(`MNPAK1:${relLower}`, 'utf8');
    const cipher = crypto.createCipheriv('aes-256-gcm', aesKey, fileNonce);
    cipher.setAAD(aad);
    const enc = Buffer.concat([cipher.update(payloadBuf), cipher.final()]);
    const tag = cipher.getAuthTag();
    const record = Buffer.concat([fileNonce, enc, tag]);

    indexEntries.push({
      p: relLower,
      o: dataOffset,
      l: record.length,
      s: rawBuf.length,
      f: shouldCompress ? FLAG_GZIP : 0,
      m: getMimeType(rel),
      h: sha256
    });

    dataChunks.push(record);
    dataOffset += record.length;
  }

  const indexJsonBuf = Buffer.from(JSON.stringify({ v: 1, files: indexEntries }), 'utf8');
  const indexGzip = zlib.gzipSync(indexJsonBuf, { level: 9 });
  const indexNonce = crypto.randomBytes(12);
  let flags = FLAG_GZIP;
  if (signingKeyPem) flags |= FLAG_ECDSA_SIG;

  const header = Buffer.alloc(22);
  MNPAK_MAGIC.copy(header, 0);
  header[6] = MNPAK_VERSION;
  header[7] = DEFAULT_KEY_ID;
  header[8] = flags;
  header[9] = 0;
  indexNonce.copy(header, 10);

  const idxCipher = crypto.createCipheriv('aes-256-gcm', aesKey, indexNonce);
  idxCipher.setAAD(header);
  const idxEnc = Buffer.concat([idxCipher.update(indexGzip), idxCipher.final()]);
  const idxTag = idxCipher.getAuthTag();

  const idxLenBuf = Buffer.alloc(4);
  idxLenBuf.writeUInt32BE(idxEnc.length, 0);

  const indexCore = Buffer.concat([header, idxLenBuf, idxEnc, idxTag]);
  const parts = [indexCore];

  if (signingKeyPem) {
    const signer = crypto.createSign('SHA256');
    signer.update(indexCore);
    signer.end();
    const derSig = signer.sign(signingKeyPem);
    const sigLenBuf = Buffer.alloc(2);
    sigLenBuf.writeUInt16BE(derSig.length, 0);
    parts.push(sigLenBuf, derSig);
  }

  for (const c of dataChunks) parts.push(c);

  const outBuf = Buffer.concat(parts);
  fs.mkdirSync(path.dirname(PAK_OUT_PATH), { recursive: true });
  fs.writeFileSync(PAK_OUT_PATH, outBuf);

  const pakSha256 = crypto.createHash('sha256').update(outBuf).digest('hex');
  console.log(
    `[build_secure_pak] Built ${path.relative(REPO_ROOT, PAK_OUT_PATH)} ` +
    `(files=${indexEntries.length}, minifiedJs=${minifiedCount}, raw=${totalRawBytes}B -> pak=${outBuf.length}B, ` +
    `ecdsaSigned=${!!signingKeyPem}, sha256=${pakSha256.slice(0, 16)}...)`
  );

  return { outPath: PAK_OUT_PATH, fileCount: indexEntries.length, pakSha256, size: outBuf.length, ecdsaSigned: !!signingKeyPem };
}

function verifyPak(pakPath = PAK_OUT_PATH) {
  if (!fs.existsSync(pakPath)) throw new Error(`MNPAK1 file not found: ${pakPath}`);
  const buf = fs.readFileSync(pakPath);
  if (buf.length < 22 + 4 + 16 || !buf.subarray(0, 6).equals(MNPAK_MAGIC)) {
    throw new Error('Invalid MNPAK1 header.');
  }
  const keyId = buf[7];
  const flags = buf[8];
  const header = buf.subarray(0, 22);
  const idxNonce = buf.subarray(10, 22);
  const idxLen = buf.readUInt32BE(22);
  const idxEnd = 26 + idxLen;
  const idxTagEnd = idxEnd + 16;
  let dataStart = idxTagEnd;
  let ecdsaVerified = false;

  if ((flags & FLAG_ECDSA_SIG) !== 0) {
    const sigLen = buf.readUInt16BE(idxTagEnd);
    const sigStart = idxTagEnd + 2;
    const sigEnd = sigStart + sigLen;
    const verifier = crypto.createVerify('SHA256');
    verifier.update(buf.subarray(0, idxTagEnd));
    verifier.end();
    if (!verifier.verify(BuildVault.ADMIN_PUBLIC_KEY_PEM, buf.subarray(sigStart, sigEnd))) {
      throw new Error('MNPAK1 ECDSA P-256 signature verification FAILED.');
    }
    ecdsaVerified = true;
    dataStart = sigEnd;
  }

  const aesKey = BuildVault.deriveAesKey(keyId, 'pak');
  const idxDec = crypto.createDecipheriv('aes-256-gcm', aesKey, idxNonce);
  idxDec.setAAD(header);
  idxDec.setAuthTag(buf.subarray(idxEnd, idxTagEnd));
  const idxRaw = Buffer.concat([idxDec.update(buf.subarray(26, idxEnd)), idxDec.final()]);
  const indexObj = JSON.parse(zlib.gunzipSync(idxRaw).toString('utf8'));

  // Spot-verify critical files decrypt cleanly and match their indexed SHA-256
  const critical = ['index.html', 'assets/minnote-vault.js', 'assets/minnote.vault.mnsec', 'assets/minnote-ai-geo.js'];
  for (const rel of critical) {
    const entry = indexObj.files.find((x) => x.p === rel);
    if (!entry) throw new Error(`Critical asset missing from MNPAK1: ${rel}`);
    const rec = buf.subarray(dataStart + entry.o, dataStart + entry.o + entry.l);
    const fNonce = rec.subarray(0, 12);
    const fEnc = rec.subarray(12, rec.length - 16);
    const fTag = rec.subarray(rec.length - 16);
    const fDec = crypto.createDecipheriv('aes-256-gcm', aesKey, fNonce);
    fDec.setAAD(Buffer.from(`MNPAK1:${entry.p}`, 'utf8'));
    fDec.setAuthTag(fTag);
    const dec = Buffer.concat([fDec.update(fEnc), fDec.final()]);
    const plain = (entry.f & FLAG_GZIP) !== 0 ? zlib.gunzipSync(dec) : dec;
    const actualHash = crypto.createHash('sha256').update(plain).digest('hex');
    if (actualHash !== entry.h) throw new Error(`SHA-256 mismatch inside MNPAK1 for ${rel}`);
  }

  console.log(`[build_secure_pak] --verify PASSED (files=${indexObj.files.length}, ecdsaVerified=${ecdsaVerified}, size=${buf.length}B)`);
  return { fileCount: indexObj.files.length, ecdsaVerified };
}

if (require.main === module) {
  const args = process.argv.slice(2);
  try {
    if (args.includes('--verify')) {
      verifyPak();
    } else {
      buildPak({ noSign: args.includes('--no-sign'), noMinify: args.includes('--no-minify') });
      verifyPak();
    }
  } catch (err) {
    console.error('[build_secure_pak] ERROR:', err && err.message ? err.message : err);
    process.exit(1);
  }
}

module.exports = { buildPak, verifyPak, PAK_OUT_PATH };
// [DM-COPYRIGHT-CORE: DoMiinhMath] Copyright (c) 2026 Đỗ Miinh Math — MinNote Proprietary (TDM-Reservation: 1).
