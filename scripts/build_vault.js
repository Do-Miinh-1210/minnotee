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

const REPO_ROOT = path.resolve(__dirname, '..');
const VAULT_SRC_DIR = path.join(REPO_ROOT, 'security', 'vault-src');
const VAULT_OUT_PATH = path.join(REPO_ROOT, 'Resources', 'Whiteboard', 'assets', 'minnote.vault.mnsec');

const MNSEC_MAGIC = Buffer.from('MNSEC1', 'ascii');
const MNSEC_VERSION = 1;
const DEFAULT_KEY_ID = 1;

const FLAG_GZIP = 0x01;
const FLAG_ECDSA_SIG = 0x02;

const CONTENT_TYPE = {
  VAULT: 0x01,
  GEO_MOTION: 0x02,
  CONFIG: 0x03,
  NOTEBOOK: 0x04
};

const PURPOSE_BY_CONTENT_TYPE = {
  [CONTENT_TYPE.VAULT]: 'vault',
  [CONTENT_TYPE.GEO_MOTION]: 'token',
  [CONTENT_TYPE.CONFIG]: 'config',
  [CONTENT_TYPE.NOTEBOOK]: 'notebook'
};

const EXPORT_COPYRIGHT =
  'Copyright (c) 2026 Đỗ Miinh Math — MinNote Proprietary (TDM-Reservation: 1).';

const CANONICAL_FEATURES = ['whiteboard', 'tikz', 'mindmap', 'bank'];

// Feature ownership for each vault entry (SEC-22 Key-per-Feature Encryption).
// Entries mapped here are AES-256-GCM encrypted with K_<feature> derived strictly from Admin's ECDSA private scalar.
const ENTRY_FEATURE_MAP = {
  ai_geo_system: 'tikz',
  tikz_optimize_geo: 'tikz',
  tikz_optimize_graph: 'tikz',
  mn_dsl_v3_opcodes: 'tikz',
  mindmap_ai: 'mindmap',
  math_ocr: 'whiteboard'
};

// Same Admin ECDSA P-256 public key embedded in Services/LicenseRpcClient.cs
const ADMIN_PUBLIC_KEY_PEM = [
  '-----BEGIN PUBLIC KEY-----',
  'MFkwEwYHKoZIzj0CAQYIKoZIzj0DAQcDQgAEMxKM+zT4UCqwwChZaqVD7Mmx0J1t',
  'n2a+2nVKEEVMR/p/4g4NOG5Aza3GolnLx2VAMiD6ppYkvhy6ZanbCu20Yw==',
  '-----END PUBLIC KEY-----'
].join('\n');

// Split-assembled key material shards for KeyId = 0x01 (masked with 0x5A ^ ((idx * 7) & 0xFF)).
// Byte-compatible across scripts/build_vault.js, Services/MinNoteCryptoCodec.cs, and minnote-vault.js.
const KEY_SHARDS_V1 = [
  [0x17, 0x33, 0xFD, 0x70, 0x87, 0xFF, 0x5B, 0x9C],
  [0xF3, 0x68, 0x3D, 0x6D, 0xED, 0x02, 0x4E, 0x8B],
  [0x12, 0xDB, 0x70, 0xE5, 0xDC, 0xBA, 0x5A, 0xA9],
  [0x2E, 0xDC, 0x6B, 0xE0, 0x9F, 0x5F, 0xB1, 0x6B]
];

function assembleMasterIkm(keyId) {
  if (keyId !== 1) {
    throw new Error(`Unsupported MinNote KeyId: 0x${Number(keyId).toString(16).padStart(2, '0')}`);
  }
  const out = Buffer.alloc(32);
  let idx = 0;
  for (const shard of KEY_SHARDS_V1) {
    for (let j = 0; j < shard.length; j++, idx++) {
      out[idx] = shard[j] ^ (0x5A ^ ((idx * 7) & 0xFF));
    }
  }
  return out;
}

function hex2(n) {
  return (Number(n) & 0xFF).toString(16).padStart(2, '0');
}

function deriveAesKey(keyId, purpose) {
  const ikm = assembleMasterIkm(keyId);
  const salt = Buffer.from(`MinNote-SecVault-Salt-v1:${hex2(keyId)}`, 'ascii');
  const info = Buffer.from(`MinNote-AES256GCM:${String(purpose || 'vault')}`, 'ascii');
  return Buffer.from(crypto.hkdfSync('sha256', ikm, salt, info, 32));
}

function toBase64Url(buf) {
  return Buffer.from(buf)
    .toString('base64')
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/g, '');
}

function fromBase64Url(str) {
  const clean = String(str || '').replace(/\s+/g, '').replace(/-/g, '+').replace(/_/g, '/');
  if (!clean || /[^A-Za-z0-9+/=]/.test(clean)) {
    throw new Error('Invalid Base64Url characters.');
  }
  const pad = (4 - (clean.length % 4)) % 4;
  return Buffer.from(clean + '='.repeat(pad), 'base64');
}

function sealMnSec1(plainInput, opts = {}) {
  const keyId = opts.keyId || DEFAULT_KEY_ID;
  const contentType = opts.contentType || CONTENT_TYPE.VAULT;
  const compress = opts.compress !== false;
  const signingKeyPem = opts.signingKeyPem || null;

  const plainBuf = Buffer.isBuffer(plainInput) ? plainInput : Buffer.from(String(plainInput), 'utf8');
  const payloadBuf = compress ? zlib.gzipSync(plainBuf, { level: 9 }) : plainBuf;
  const nonce = opts.nonce ? Buffer.from(opts.nonce) : crypto.randomBytes(12);
  if (nonce.length !== 12) throw new Error('MNSEC1 nonce must be 12 bytes.');

  let flags = compress ? FLAG_GZIP : 0;
  if (signingKeyPem) flags |= FLAG_ECDSA_SIG;

  const header = Buffer.alloc(22);
  MNSEC_MAGIC.copy(header, 0);
  header[6] = MNSEC_VERSION;
  header[7] = keyId & 0xFF;
  header[8] = flags & 0xFF;
  header[9] = contentType & 0xFF;
  nonce.copy(header, 10);

  const purpose = PURPOSE_BY_CONTENT_TYPE[contentType] || 'vault';
  const aesKey = deriveAesKey(keyId, purpose);
  const cipher = crypto.createCipheriv('aes-256-gcm', aesKey, nonce);
  cipher.setAAD(header);
  const ciphertext = Buffer.concat([cipher.update(payloadBuf), cipher.final()]);
  const authTag = cipher.getAuthTag();

  const lenBuf = Buffer.alloc(4);
  lenBuf.writeUInt32BE(ciphertext.length, 0);

  const core = Buffer.concat([header, lenBuf, ciphertext, authTag]);
  if (!signingKeyPem) return core;

  const signer = crypto.createSign('SHA256');
  signer.update(core);
  signer.end();
  const derSig = signer.sign(signingKeyPem);
  const sigLenBuf = Buffer.alloc(2);
  sigLenBuf.writeUInt16BE(derSig.length, 0);

  return Buffer.concat([core, sigLenBuf, derSig]);
}

function openMnSec1(blob, opts = {}) {
  const buf = Buffer.isBuffer(blob) ? blob : Buffer.from(blob);
  if (buf.length < 22 + 4 + 16) {
    throw new Error('MNSEC1 container too short.');
  }
  if (!buf.subarray(0, 6).equals(MNSEC_MAGIC)) {
    throw new Error('Invalid MNSEC1 magic header.');
  }
  const version = buf[6];
  if (version !== MNSEC_VERSION) {
    throw new Error(`Unsupported MNSEC1 version: ${version}`);
  }
  const keyId = buf[7];
  const flags = buf[8];
  const contentType = buf[9];
  const nonce = buf.subarray(10, 22);
  const header = buf.subarray(0, 22);
  const cipherLen = buf.readUInt32BE(22);
  const cipherStart = 26;
  const cipherEnd = cipherStart + cipherLen;
  const tagEnd = cipherEnd + 16;

  if (tagEnd > buf.length) {
    throw new Error('Truncated MNSEC1 ciphertext/tag.');
  }

  let ecdsaVerified = false;
  if ((flags & FLAG_ECDSA_SIG) !== 0) {
    if (tagEnd + 2 > buf.length) {
      throw new Error('Truncated MNSEC1 signature length.');
    }
    const sigLen = buf.readUInt16BE(tagEnd);
    const sigStart = tagEnd + 2;
    const sigEnd = sigStart + sigLen;
    if (sigEnd > buf.length) {
      throw new Error('Truncated MNSEC1 signature bytes.');
    }
    const signedCore = buf.subarray(0, tagEnd);
    const derSig = buf.subarray(sigStart, sigEnd);
    const verifier = crypto.createVerify('SHA256');
    verifier.update(signedCore);
    verifier.end();
    const pubPem = opts.publicKeyPem || ADMIN_PUBLIC_KEY_PEM;
    if (!verifier.verify(pubPem, derSig)) {
      throw new Error('MNSEC1 ECDSA P-256 signature verification failed.');
    }
    ecdsaVerified = true;
  }

  const purpose = PURPOSE_BY_CONTENT_TYPE[contentType] || 'vault';
  const aesKey = deriveAesKey(keyId, purpose);
  const decipher = crypto.createDecipheriv('aes-256-gcm', aesKey, nonce);
  decipher.setAAD(header);
  decipher.setAuthTag(buf.subarray(cipherEnd, tagEnd));
  const decrypted = Buffer.concat([decipher.update(buf.subarray(cipherStart, cipherEnd)), decipher.final()]);
  const plainBuf = (flags & FLAG_GZIP) !== 0 ? zlib.gunzipSync(decrypted) : decrypted;

  return {
    plainBuf,
    plainText: plainBuf.toString('utf8'),
    version,
    keyId,
    flags,
    contentType,
    ecdsaVerified
  };
}

function encodeMnTok1(input, opts = {}) {
  const keyId = opts.keyId || DEFAULT_KEY_ID;
  const compress = opts.compress !== false;
  let obj = input;
  if (typeof input === 'string') {
    obj = JSON.parse(input);
  }
  if (obj && typeof obj === 'object' && !Array.isArray(obj) && !obj.$copyright) {
    obj = Object.assign({ $copyright: EXPORT_COPYRIGHT }, obj);
  }
  const plainBuf = Buffer.from(JSON.stringify(obj), 'utf8');
  const payloadBuf = compress ? zlib.gzipSync(plainBuf, { level: 9 }) : plainBuf;
  const flags = compress ? FLAG_GZIP : 0;
  const nonce = opts.nonce ? Buffer.from(opts.nonce) : crypto.randomBytes(12);
  if (nonce.length !== 12) throw new Error('MNTOK1 nonce must be 12 bytes.');

  const kidHex = hex2(keyId);
  const flagsHex = hex2(flags);
  const aad = Buffer.from(`MNTOK1-${kidHex}:${flagsHex}`, 'ascii');
  const aesKey = deriveAesKey(keyId, 'token');
  const cipher = crypto.createCipheriv('aes-256-gcm', aesKey, nonce);
  cipher.setAAD(aad);
  const ciphertext = Buffer.concat([cipher.update(payloadBuf), cipher.final()]);
  const authTag = cipher.getAuthTag();

  const body = Buffer.concat([Buffer.from([flags]), nonce, ciphertext, authTag]);
  return `MNTOK1-${kidHex}.${toBase64Url(body)}`;
}

function decodeMnTok1(rawToken) {
  const clean = String(rawToken || '').replace(/\s+/g, '');
  const m = /^MNTOK1-([0-9a-fA-F]{2})\.([A-Za-z0-9_-]+)$/.exec(clean);
  if (!m) {
    throw new Error('Invalid MNTOK1 token format.');
  }
  const kidHex = m[1].toLowerCase();
  const keyId = parseInt(kidHex, 16);
  const body = fromBase64Url(m[2]);
  if (body.length < 1 + 12 + 16) {
    throw new Error('MNTOK1 payload too short.');
  }
  const flags = body[0];
  const nonce = body.subarray(1, 13);
  const authTag = body.subarray(body.length - 16);
  const ciphertext = body.subarray(13, body.length - 16);
  const aad = Buffer.from(`MNTOK1-${kidHex}:${hex2(flags)}`, 'ascii');

  const aesKey = deriveAesKey(keyId, 'token');
  const decipher = crypto.createDecipheriv('aes-256-gcm', aesKey, nonce);
  decipher.setAAD(aad);
  decipher.setAuthTag(authTag);
  const decrypted = Buffer.concat([decipher.update(ciphertext), decipher.final()]);
  const plainBuf = (flags & FLAG_GZIP) !== 0 ? zlib.gunzipSync(decrypted) : decrypted;
  const json = plainBuf.toString('utf8');
  return {
    json,
    obj: JSON.parse(json),
    keyId,
    flags
  };
}

function tryLoadAdminSigningKeyPem() {
  const envPem = process.env.MINNOTE_VAULT_SIGN_KEY;
  if (envPem && envPem.includes('BEGIN') && envPem.includes('PRIVATE KEY')) {
    return envPem;
  }
  const envPath = process.env.MINNOTE_VAULT_SIGN_KEY_PATH;
  const defaultPath = path.join(os.homedir(), '.matrixexamai', 'license_signing_key.pem');
  const candidate = envPath || defaultPath;
  if (candidate && fs.existsSync(candidate)) {
    try {
      const pem = fs.readFileSync(candidate, 'utf8');
      if (pem.includes('PRIVATE KEY')) {
        // Verify this private key matches ADMIN_PUBLIC_KEY_PEM before signing
        const pubFromPriv = crypto.createPublicKey(pem).export({ type: 'spki', format: 'pem' }).trim();
        if (pubFromPriv === ADMIN_PUBLIC_KEY_PEM.trim()) {
          return pem;
        }
      }
    } catch (_) {
      return null;
    }
  }
  return null;
}

function extractP256PrivateScalar32(signingKeyPem) {
  const keyObj = crypto.createPrivateKey(signingKeyPem);
  const jwk = keyObj.export({ format: 'jwk' });
  if (!jwk || !jwk.d) {
    throw new Error('ECDSA private key missing scalar d.');
  }
  const raw = fromBase64Url(jwk.d);
  if (raw.length === 32) return raw;
  const out = Buffer.alloc(32);
  raw.copy(out, Math.max(0, 32 - raw.length), Math.max(0, raw.length - 32));
  return out;
}

function deriveFeatureKeyFromSigningPem(signingKeyPem, featureName) {
  const d32 = extractP256PrivateScalar32(signingKeyPem);
  const feat = String(featureName || 'whiteboard').trim().toLowerCase();
  const salt = Buffer.from('MinNote-FeatureMaster-v1', 'ascii');
  const info = Buffer.from(`MinNote-FKey:${feat}`, 'ascii');
  return Buffer.from(crypto.hkdfSync('sha256', d32, salt, info, 32));
}

function deriveKeyBundleWrapKey(featureName, bindingId, wrapScope, keyId = DEFAULT_KEY_ID) {
  const ikm = assembleMasterIkm(keyId);
  const feat = String(featureName || 'whiteboard').trim().toLowerCase();
  const bind = String(bindingId || '').trim().toUpperCase();
  const scope = String(wrapScope || '').trim();
  const salt = Buffer.from(`MinNote-KBWrap-v1:${bind}`, 'utf8');
  const info = Buffer.from(`Wrap:${feat}:${scope}`, 'utf8');
  return Buffer.from(crypto.hkdfSync('sha256', ikm, salt, info, 32));
}

function wrapFeatureKeyBundle(signingKeyPem, features, bindingId, wrapScope, keyId = DEFAULT_KEY_ID) {
  const bind = String(bindingId || '').trim().toUpperCase();
  const scope = String(wrapScope || '').trim();
  const featSet = new Set(
    (Array.isArray(features) && features.length ? features : CANONICAL_FEATURES)
      .map((f) => String(f || '').trim().toLowerCase())
      .filter((f) => CANONICAL_FEATURES.includes(f))
  );
  if (featSet.size === 0) featSet.add('whiteboard');

  const kb = {};
  for (const feat of CANONICAL_FEATURES) {
    if (!featSet.has(feat)) continue;
    const fk = deriveFeatureKeyFromSigningPem(signingKeyPem, feat);
    const wrapKey = deriveKeyBundleWrapKey(feat, bind, scope, keyId);
    const nonce = crypto.randomBytes(12);
    const aad = Buffer.from(`KB1:${feat}:${bind}:${scope}`, 'utf8');
    const cipher = crypto.createCipheriv('aes-256-gcm', wrapKey, nonce);
    cipher.setAAD(aad);
    const enc = Buffer.concat([cipher.update(fk), cipher.final()]);
    const tag = cipher.getAuthTag();
    kb[feat] = toBase64Url(Buffer.concat([nonce, enc, tag]));
  }
  return kb;
}

function unwrapFeatureKeyBundle(kbObj, bindingId, wrapScope, keyId = DEFAULT_KEY_ID) {
  const out = {};
  if (!kbObj || typeof kbObj !== 'object') return out;
  const bind = String(bindingId || '').trim().toUpperCase();
  const scope = String(wrapScope || '').trim();
  for (const [rawFeat, wrappedB64] of Object.entries(kbObj)) {
    const feat = String(rawFeat || '').trim().toLowerCase();
    if (!CANONICAL_FEATURES.includes(feat) || typeof wrappedB64 !== 'string') continue;
    const packed = fromBase64Url(wrappedB64);
    if (packed.length < 12 + 32 + 16) continue;
    const nonce = packed.subarray(0, 12);
    const enc = packed.subarray(12, packed.length - 16);
    const tag = packed.subarray(packed.length - 16);
    const wrapKey = deriveKeyBundleWrapKey(feat, bind, scope, keyId);
    const aad = Buffer.from(`KB1:${feat}:${bind}:${scope}`, 'utf8');
    const decipher = crypto.createDecipheriv('aes-256-gcm', wrapKey, nonce);
    decipher.setAAD(aad);
    decipher.setAuthTag(tag);
    out[feat] = Buffer.concat([decipher.update(enc), decipher.final()]);
  }
  return out;
}

function sealFeatureEntry(entryObj, featureName, entryId, featureKey) {
  const feat = String(featureName).trim().toLowerCase();
  const nonce = crypto.randomBytes(12);
  const aad = Buffer.from(`MNFV2:${feat}:${entryId}`, 'utf8');
  const plainBuf = Buffer.from(JSON.stringify(entryObj), 'utf8');
  const cipher = crypto.createCipheriv('aes-256-gcm', featureKey, nonce);
  cipher.setAAD(aad);
  const enc = Buffer.concat([cipher.update(plainBuf), cipher.final()]);
  const tag = cipher.getAuthTag();
  return toBase64Url(Buffer.concat([nonce, enc, tag]));
}

function openFeatureEntry(sealedB64Url, featureName, entryId, featureKey) {
  const feat = String(featureName).trim().toLowerCase();
  const packed = fromBase64Url(sealedB64Url);
  if (packed.length < 12 + 16) throw new Error(`Truncated sealed entry ${entryId}.`);
  const nonce = packed.subarray(0, 12);
  const enc = packed.subarray(12, packed.length - 16);
  const tag = packed.subarray(packed.length - 16);
  const aad = Buffer.from(`MNFV2:${feat}:${entryId}`, 'utf8');
  const decipher = crypto.createDecipheriv('aes-256-gcm', featureKey, nonce);
  decipher.setAAD(aad);
  decipher.setAuthTag(tag);
  const plainBuf = Buffer.concat([decipher.update(enc), decipher.final()]);
  return JSON.parse(plainBuf.toString('utf8'));
}

function loadJsonDir(dirPath) {
  const out = {};
  if (!fs.existsSync(dirPath)) return out;
  const files = fs.readdirSync(dirPath).filter((f) => f.endsWith('.json')).sort();
  for (const file of files) {
    const abs = path.join(dirPath, file);
    const parsed = JSON.parse(fs.readFileSync(abs, 'utf8'));
    const id = parsed.id || path.basename(file, '.json');
    const clean = Object.assign({}, parsed);
    delete clean.$copyright;
    out[id] = clean;
  }
  return out;
}

function buildVaultDocument(signingKeyPem = null) {
  const rawPrompts = loadJsonDir(path.join(VAULT_SRC_DIR, 'prompts'));
  const rawConfigs = loadJsonDir(path.join(VAULT_SRC_DIR, 'configs'));
  const promptIds = Object.keys(rawPrompts).sort();
  const configIds = Object.keys(rawConfigs).sort();
  if (promptIds.length === 0) {
    throw new Error(`No prompt JSON files found in ${path.join(VAULT_SRC_DIR, 'prompts')}`);
  }

  const featureKeys = {};
  if (signingKeyPem) {
    for (const f of CANONICAL_FEATURES) {
      featureKeys[f] = deriveFeatureKeyFromSigningPem(signingKeyPem, f);
    }
  }

  const prompts = {};
  let featureSealedCount = 0;
  for (const id of promptIds) {
    const entry = rawPrompts[id];
    const feat = ENTRY_FEATURE_MAP[id];
    if (feat && featureKeys[feat]) {
      prompts[id] = {
        id,
        version: entry.version || '1.0.0',
        category: entry.category || 'general',
        feature: feat,
        public: false,
        sealed: sealFeatureEntry(entry, feat, id, featureKeys[feat])
      };
      featureSealedCount++;
    } else {
      prompts[id] = entry;
    }
  }

  const configs = {};
  for (const id of configIds) {
    const entry = rawConfigs[id];
    const feat = ENTRY_FEATURE_MAP[id];
    if (feat && featureKeys[feat]) {
      configs[id] = {
        id,
        version: entry.version || '1.0.0',
        feature: feat,
        public: false,
        sealed: sealFeatureEntry(entry, feat, id, featureKeys[feat])
      };
      featureSealedCount++;
    } else {
      configs[id] = entry;
    }
  }

  const isV2 = featureSealedCount > 0;
  return {
    schema: isV2 ? 'mn-vault/2.0' : 'mn-vault/1.0',
    $copyright: EXPORT_COPYRIGHT,
    vaultVersion: isV2 ? '2.0.0' : '1.0.0',
    featureLocked: isV2,
    featureSealedCount,
    promptCount: promptIds.length,
    configCount: configIds.length,
    prompts,
    configs
  };
}

function runBuild(opts = {}) {
  const signingKeyPem = opts.noSign ? null : tryLoadAdminSigningKeyPem();
  if (!signingKeyPem && !opts.allowUnlocked) {
    throw new Error('Admin ECDSA signing key (~/.matrixexamai/license_signing_key.pem) required to seal Key-per-Feature mn-vault/2.0.');
  }
  const doc = buildVaultDocument(signingKeyPem);
  const plainJson = JSON.stringify(doc);
  const sealed = sealMnSec1(Buffer.from(plainJson, 'utf8'), {
    contentType: CONTENT_TYPE.VAULT,
    keyId: DEFAULT_KEY_ID,
    compress: true,
    signingKeyPem
  });

  // Self-verify outer container AND inner Key-per-Feature entries before writing
  const opened = openMnSec1(sealed);
  const roundTrip = JSON.parse(opened.plainText);
  if ((roundTrip.schema !== 'mn-vault/2.0' && roundTrip.schema !== 'mn-vault/1.0') || roundTrip.promptCount !== doc.promptCount) {
    throw new Error('Vault self-verification mismatch.');
  }
  if (signingKeyPem && roundTrip.featureLocked) {
    for (const [id, feat] of Object.entries(ENTRY_FEATURE_MAP)) {
      const target = roundTrip.prompts[id] || roundTrip.configs[id];
      if (!target || !target.sealed || target.systemTemplate) {
        throw new Error(`Entry '${id}' failed Key-per-Feature sealing invariant!`);
      }
      const fk = deriveFeatureKeyFromSigningPem(signingKeyPem, feat);
      const dec = openFeatureEntry(target.sealed, feat, id, fk);
      if (!dec || dec.id !== id) throw new Error(`Entry '${id}' round-trip decryption failed!`);
    }
  }

  fs.mkdirSync(path.dirname(VAULT_OUT_PATH), { recursive: true });
  fs.writeFileSync(VAULT_OUT_PATH, sealed);

  const rawBytes = Buffer.byteLength(plainJson, 'utf8');
  console.log(
    `[build_vault] Built ${path.relative(REPO_ROOT, VAULT_OUT_PATH)} ` +
    `(schema=${doc.schema}, prompts=${doc.promptCount}, configs=${doc.configCount}, ` +
    `featureSealed=${doc.featureSealedCount}, plain=${rawBytes}B -> sealed=${sealed.length}B, ` +
    `ecdsaSigned=${opened.ecdsaVerified})`
  );
  return { outPath: VAULT_OUT_PATH, doc, sealed, ecdsaVerified: opened.ecdsaVerified };
}

function runVerify() {
  if (!fs.existsSync(VAULT_OUT_PATH)) {
    throw new Error(`Vault file not found: ${VAULT_OUT_PATH}`);
  }
  const blob = fs.readFileSync(VAULT_OUT_PATH);
  const opened = openMnSec1(blob);
  const doc = JSON.parse(opened.plainText);
  const srcPrompts = loadJsonDir(path.join(VAULT_SRC_DIR, 'prompts'));
  const srcConfigs = loadJsonDir(path.join(VAULT_SRC_DIR, 'configs'));
  const hasLocalSources = Object.keys(srcPrompts).length > 0;
  const vaultPromptKeys = Object.keys(doc.prompts || {}).sort();

  if (hasLocalSources) {
    const srcKeys = Object.keys(srcPrompts).sort().join(',');
    const vaultKeys = vaultPromptKeys.join(',');
    if (srcKeys !== vaultKeys) {
      throw new Error(`Vault prompt keys out of sync with security/vault-src (src=[${srcKeys}] vs vault=[${vaultKeys}]). Run: npm run vault:build`);
    }
  } else {
    // Public CI checkout: plaintext security/vault-src/ is intentionally excluded; verify signed vault invariants directly.
    if (vaultPromptKeys.length < 6) {
      throw new Error(`Vault prompt count too low (${vaultPromptKeys.length}); expected >= 6.`);
    }
    if (!doc.prompts || !doc.prompts.external_mn_dsl_v3 || !doc.prompts.external_mn_dsl_v3.systemTemplate) {
      throw new Error('Vault missing public external_mn_dsl_v3 prompt.');
    }
  }

  if (doc.schema === 'mn-vault/2.0') {
    if (!opened.ecdsaVerified) {
      throw new Error('mn-vault/2.0 MUST carry a valid Admin ECDSA P-256 signature.');
    }
    for (const [id, feat] of Object.entries(ENTRY_FEATURE_MAP)) {
      const target = (doc.prompts && doc.prompts[id]) || (doc.configs && doc.configs[id]);
      if (!target || !target.sealed || target.feature !== feat || target.systemTemplate) {
        throw new Error(`Protected entry '${id}' is missing feature-level encryption (${feat})!`);
      }
    }
    // If Admin signing key AND local plaintext sources are available, also decrypt & compare every protected entry
    const signingPem = hasLocalSources ? tryLoadAdminSigningKeyPem() : null;
    if (signingPem) {
      for (const [id, feat] of Object.entries(ENTRY_FEATURE_MAP)) {
        const target = (doc.prompts && doc.prompts[id]) || (doc.configs && doc.configs[id]);
        const fk = deriveFeatureKeyFromSigningPem(signingPem, feat);
        const dec = openFeatureEntry(target.sealed, feat, id, fk);
        const src = srcPrompts[id] || srcConfigs[id];
        if (!dec || JSON.stringify(dec) !== JSON.stringify(src)) {
          throw new Error(`Sealed vault entry '${id}' is out of sync with security/vault-src! Run: npm run vault:build`);
        }
      }
    }
  }
  console.log(
    `[build_vault] --verify PASSED (schema=${doc.schema}, ${doc.promptCount} prompts, ${doc.configCount} configs, ` +
    `featureSealed=${doc.featureSealedCount || 0}, keyId=0x${hex2(opened.keyId)}, ecdsaVerified=${opened.ecdsaVerified}, ` +
    `sourceSync=${hasLocalSources}, size=${blob.length}B)`
  );
}

if (require.main === module) {
  const args = process.argv.slice(2);
  try {
    if (args.includes('--verify')) {
      runVerify();
    } else if (args.includes('--encode-tok')) {
      const idx = args.indexOf('--encode-tok');
      const filePath = args[idx + 1];
      const raw = filePath ? fs.readFileSync(filePath, 'utf8') : fs.readFileSync(0, 'utf8');
      process.stdout.write(encodeMnTok1(raw) + '\n');
    } else if (args.includes('--decode-tok')) {
      const idx = args.indexOf('--decode-tok');
      const tokenArg = args[idx + 1];
      const raw = tokenArg && fs.existsSync(tokenArg) ? fs.readFileSync(tokenArg, 'utf8') : (tokenArg || fs.readFileSync(0, 'utf8'));
      const res = decodeMnTok1(raw);
      process.stdout.write(JSON.stringify(res.obj, null, 2) + '\n');
    } else {
      runBuild({ noSign: args.includes('--no-sign') });
    }
  } catch (err) {
    console.error('[build_vault] ERROR:', err && err.message ? err.message : err);
    process.exit(1);
  }
}

module.exports = {
  MNSEC_MAGIC,
  MNSEC_VERSION,
  DEFAULT_KEY_ID,
  FLAG_GZIP,
  FLAG_ECDSA_SIG,
  CONTENT_TYPE,
  CANONICAL_FEATURES,
  ENTRY_FEATURE_MAP,
  EXPORT_COPYRIGHT,
  ADMIN_PUBLIC_KEY_PEM,
  assembleMasterIkm,
  deriveAesKey,
  deriveFeatureKeyFromSigningPem,
  deriveKeyBundleWrapKey,
  wrapFeatureKeyBundle,
  unwrapFeatureKeyBundle,
  sealFeatureEntry,
  openFeatureEntry,
  sealMnSec1,
  openMnSec1,
  encodeMnTok1,
  decodeMnTok1,
  buildVaultDocument,
  runBuild,
  runVerify
};
// [DM-COPYRIGHT-CORE: DoMiinhMath] Copyright (c) 2026 Đỗ Miinh Math — MinNote Proprietary (TDM-Reservation: 1).
