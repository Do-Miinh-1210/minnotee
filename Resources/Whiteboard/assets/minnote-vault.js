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
(function (root, factory) {
  const api = factory(root);
  if (typeof module === 'object' && module.exports) {
    module.exports = api;
  }
  if (root) {
    root.MinNoteVault = api;
  }
})(typeof globalThis !== 'undefined' ? globalThis : (typeof window !== 'undefined' ? window : this), function (root) {
  'use strict';

  const MNSEC_MAGIC = [0x4D, 0x4E, 0x53, 0x45, 0x43, 0x31]; // "MNSEC1"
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
    1: 'vault',
    2: 'token',
    3: 'config',
    4: 'notebook'
  };

  const CANONICAL_FEATURES = ['whiteboard', 'tikz', 'mindmap', 'bank'];

  const EXPORT_COPYRIGHT =
    'Copyright (c) 2026 Đỗ Miinh Math — MinNote Proprietary (TDM-Reservation: 1).';

  // Admin ECDSA P-256 SPKI public key (identical to LicenseRpcClient.cs & build_vault.js)
  const ADMIN_PUBKEY_SPKI_B64 =
    'MFkwEwYHKoZIzj0CAQYIKoZIzj0DAQcDQgAEMxKM+zT4UCqwwChZaqVD7Mmx0J1t' +
    'n2a+2nVKEEVMR/p/4g4NOG5Aza3GolnLx2VAMiD6ppYkvhy6ZanbCu20Yw==';

  // Split-assembled key shards for KeyId = 0x01 (byte-compatible with build_vault.js & MinNoteCryptoCodec.cs)
  const KEY_SHARDS_V1 = [
    [0x17, 0x33, 0xFD, 0x70, 0x87, 0xFF, 0x5B, 0x9C],
    [0xF3, 0x68, 0x3D, 0x6D, 0xED, 0x02, 0x4E, 0x8B],
    [0x12, 0xDB, 0x70, 0xE5, 0xDC, 0xBA, 0x5A, 0xA9],
    [0x2E, 0xDC, 0x6B, 0xE0, 0x9F, 0x5F, 0xB1, 0x6B]
  ];

  // Minimal public MN-DSL/3 prompt fallback (contains ZERO internal healing/TikZ/3D-occlusion logic)
  const FALLBACK_MN_DSL3_TEMPLATE = [
    'Bạn là bộ chuyển đổi đề Toán sang định dạng lệnh chuẩn MN-DSL/3 của MinNote.',
    'CHỈ trả về duy nhất 1 khối JSON theo khung bên dưới, không giải thích thêm.',
    '',
    'KHUNG BẮT BUỘC:',
    '{"v":"MN3","m":"2D|3D","t":"Tiêu đề ngắn","s":[...],"a":[...]}',
    '',
    '1) MÃ LỆNH DỰNG HÌNH TRONG "s" (chỉ ghi đúng mã, không tự tính nét khuất hay tọa độ thừa):',
    '- ["K3", "S.ABCD", "quad|para|rect|square|rhomb|trap|tri|reg", "SA|SB|center|face|free"] : Khối chóp 3D',
    '- ["KL", "ABC.A\'B\'C\'", "tri|rect|para|cube", "stand|oblique"]                           : Lăng trụ / Hộp / Lập phương 3D',
    '- ["KR", "ten", "cone|cyl|sph|frust", "O", r, h]                                       : Khối tròn xoay 3D',
    '- ["PT", "A", x, y] hoặc ["PT", {"A":[x1,y1],"B":[x2,y2]}]                             : Điểm tự do 2D',
    '- ["MD", "M", "A-B"] | ["RT", "P", "A-B", k, "lock|slide"]                             : Trung điểm / Chia tỉ số k',
    '- ["IX", "O", "A-C", "B-D"] | ["VS", "C", "B", "D", "A"]                               : Giao điểm 2 đường / Tổng véc-tơ C=B+D-A',
    '- ["FT", "H", "S", "A-B"] | ["PR", "d", "M", "A-B"] | ["LP", "d", "M", "A-B"]          : Chân đường cao / Song song / Vuông góc',
    '- ["QX", "C", "B", "A", deg] | ["PG", "D", "B-A-C"]                                    : Phép quay / Phân giác trong',
    '- ["SG", ["M-N", ...], ["A-C", ...]]                                                   : Đoạn thẳng [nhóm chính, nhóm phụ/khuất]',
    '- ["CC", "O", r] | ["TG", "A", "O", r, ["B","C"]] | ["SC", ["A","B","M","I"]]         : Đường tròn / 2 tiếp tuyến / Thiết diện',
    '- ["AG", "A-B-C", "90|eq|arc"] | ["TK", "A-B", 1]                                      : Ký hiệu góc / Bằng nhau',
    '',
    '2) MÃ LỆNH CHUYỂN ĐỘNG & DIỄN HOẠT TRONG "a" ({{MOTION_HINT}}):',
    '- ["ST", 1, ["K3:S.ABCD"], "FX1", 1.2]        : Bước 1 hiện khối khung (FX1: vẽ nét, FX2: phát sáng, FX3: bật nổi, FX4: nhấn nháy)',
    '- ["ST", 2, ["MD:M", "IX:O"], "FX2", 0.8]     : Bước 2 dựng điểm & giao điểm',
    '- ["ST", 3, ["SC:ABMI"], "FX3", 1.0]          : Bước 3 tô thiết diện',
    '- ["MV", "M", "S-C", 0.15, 0.85, "loop"]      : Điểm M trượt động trên cạnh SC',
    '- ["CM", "orbit", -25, 25, 4.0]               : Xoay góc nhìn 3D nhẹ',
    '',
    'QUY TẮC:',
    '- Chỉ dùng mã lệnh trong bảng trên; mọi điểm phụ thuộc phải khai báo sau điểm gốc.',
    '- Không tự viết mã TikZ, không tự tính nét đứt/liền 3D (MinNote sẽ tự biên dịch & khóa ràng buộc động).',
    '- Không bọc giải thích ngoài khối ```json ... ```.',
    '',
    'ĐỀ BÀI CẦN DỰNG:',
    '{{PROBLEM}}'
  ].join('\n');

  const textEncoder = new TextEncoder();
  const textDecoder = new TextDecoder('utf-8');

  let _cachedNodeCrypto = null;
  let _cachedNodeZlib = null;
  function getNodeCrypto() {
    if (_cachedNodeCrypto !== null) return _cachedNodeCrypto;
    if (typeof process !== 'undefined' && process.versions && process.versions.node && typeof require === 'function') {
      try { _cachedNodeCrypto = require('crypto'); return _cachedNodeCrypto; } catch (_) {}
    }
    _cachedNodeCrypto = false;
    return false;
  }

  function getNodeZlib() {
    if (_cachedNodeZlib !== null) return _cachedNodeZlib;
    if (typeof process !== 'undefined' && process.versions && process.versions.node && typeof require === 'function') {
      try { _cachedNodeZlib = require('zlib'); return _cachedNodeZlib; } catch (_) {}
    }
    _cachedNodeZlib = false;
    return false;
  }

  function getSubtle() {
    if (typeof crypto !== 'undefined' && crypto && crypto.subtle) return crypto.subtle;
    const nc = getNodeCrypto();
    if (nc && nc.webcrypto && nc.webcrypto.subtle) return nc.webcrypto.subtle;
    return null;
  }

  function randomBytes(len) {
    const out = new Uint8Array(len);
    if (typeof crypto !== 'undefined' && crypto && typeof crypto.getRandomValues === 'function') {
      crypto.getRandomValues(out);
      return out;
    }
    const nc = getNodeCrypto();
    if (nc) return new Uint8Array(nc.randomBytes(len));
    throw new Error('Không có nguồn sinh số ngẫu nhiên an toàn.');
  }

  function hex2(n) {
    return (Number(n) & 0xFF).toString(16).padStart(2, '0');
  }

  function bytesToBase64(bytes) {
    if (typeof Buffer !== 'undefined') {
      return Buffer.from(bytes).toString('base64');
    }
    let bin = '';
    const chunk = 0x8000;
    for (let i = 0; i < bytes.length; i += chunk) {
      bin += String.fromCharCode.apply(null, bytes.subarray(i, i + chunk));
    }
    return btoa(bin);
  }

  function base64ToBytes(b64) {
    if (typeof Buffer !== 'undefined') {
      return new Uint8Array(Buffer.from(b64, 'base64'));
    }
    const bin = atob(b64);
    const out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  }

  function toBase64Url(bytes) {
    return bytesToBase64(bytes).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
  }

  function fromBase64Url(str) {
    const clean = String(str || '').replace(/\s+/g, '').replace(/-/g, '+').replace(/_/g, '/');
    if (!clean || /[^A-Za-z0-9+/=]/.test(clean)) {
      throw new Error('Chuỗi mã hóa Base64Url không hợp lệ.');
    }
    const pad = (4 - (clean.length % 4)) % 4;
    return base64ToBytes(clean + '='.repeat(pad));
  }

  function concatBytes(arrays) {
    let total = 0;
    for (const a of arrays) total += a.length;
    const out = new Uint8Array(total);
    let offset = 0;
    for (const a of arrays) {
      out.set(a, offset);
      offset += a.length;
    }
    return out;
  }

  async function gzipCompress(bytes) {
    const nz = getNodeZlib();
    if (nz) return new Uint8Array(nz.gzipSync(Buffer.from(bytes), { level: 9 }));
    if (typeof CompressionStream === 'function') {
      const cs = new CompressionStream('gzip');
      const writer = cs.writable.getWriter();
      writer.write(bytes);
      writer.close();
      const resp = new Response(cs.readable);
      return new Uint8Array(await resp.arrayBuffer());
    }
    return null; // Caller will fall back to uncompressed flag=0x00
  }

  async function gzipDecompress(bytes) {
    const nz = getNodeZlib();
    if (nz) return new Uint8Array(nz.gunzipSync(Buffer.from(bytes)));
    if (typeof DecompressionStream === 'function') {
      const ds = new DecompressionStream('gzip');
      const writer = ds.writable.getWriter();
      writer.write(bytes);
      writer.close();
      const resp = new Response(ds.readable);
      return new Uint8Array(await resp.arrayBuffer());
    }
    throw new Error('Trình duyệt không hỗ trợ giải nén Gzip (DecompressionStream).');
  }

  function assembleMasterIkm(keyId) {
    if (keyId !== 1) {
      throw new Error('Không hỗ trợ KeyId 0x' + hex2(keyId));
    }
    const out = new Uint8Array(32);
    let idx = 0;
    for (let s = 0; s < KEY_SHARDS_V1.length; s++) {
      const shard = KEY_SHARDS_V1[s];
      for (let j = 0; j < shard.length; j++, idx++) {
        out[idx] = shard[j] ^ (0x5A ^ ((idx * 7) & 0xFF));
      }
    }
    return out;
  }

  const _derivedKeyCache = new Map();

  async function deriveAesCryptoKey(keyId, purpose) {
    const cacheKey = `${keyId}:${purpose}`;
    if (_derivedKeyCache.has(cacheKey)) return _derivedKeyCache.get(cacheKey);
    const subtle = getSubtle();
    if (!subtle) throw new Error('WebCrypto API không khả dụng.');

    const ikm = assembleMasterIkm(keyId);
    const hkdfKey = await subtle.importKey('raw', ikm, 'HKDF', false, ['deriveKey']);
    const salt = textEncoder.encode(`MinNote-SecVault-Salt-v1:${hex2(keyId)}`);
    const info = textEncoder.encode(`MinNote-AES256GCM:${String(purpose || 'vault')}`);
    const aesKey = await subtle.deriveKey(
      { name: 'HKDF', hash: 'SHA-256', salt, info },
      hkdfKey,
      { name: 'AES-GCM', length: 256 },
      false,
      ['encrypt', 'decrypt']
    );
    _derivedKeyCache.set(cacheKey, aesKey);
    return aesKey;
  }

  // Convert ASN.1 DER ECDSA P-256 signature to 64-byte IEEE P1363 raw (r||s) for WebCrypto
  function derSigToP1363(der) {
    if (!der || der.length < 8 || der[0] !== 0x30) {
      throw new Error('Chữ ký DER ECDSA không hợp lệ.');
    }
    let pos = 1;
    let seqLen = der[pos++];
    if (seqLen & 0x80) {
      const nBytes = seqLen & 0x7F;
      seqLen = 0;
      for (let i = 0; i < nBytes; i++) seqLen = (seqLen << 8) | der[pos++];
    }
    if (der[pos++] !== 0x02) throw new Error('Thiếu thành phần r trong chữ ký DER.');
    const rLen = der[pos++];
    const rBytes = der.subarray(pos, pos + rLen);
    pos += rLen;
    if (der[pos++] !== 0x02) throw new Error('Thiếu thành phần s trong chữ ký DER.');
    const sLen = der[pos++];
    const sBytes = der.subarray(pos, pos + sLen);

    const out = new Uint8Array(64);
    const writeCoord = (src, dstOffset) => {
      let start = 0;
      while (start < src.length && src[start] === 0 && src.length - start > 32) start++;
      const trimmed = src.subarray(start);
      if (trimmed.length > 32) throw new Error('Độ dài tọa độ ECDSA vượt quá 32 byte.');
      out.set(trimmed, dstOffset + (32 - trimmed.length));
    };
    writeCoord(rBytes, 0);
    writeCoord(sBytes, 32);
    return out;
  }

  let _adminVerifyKeyPromise = null;
  function getAdminVerifyKey() {
    if (!_adminVerifyKeyPromise) {
      const subtle = getSubtle();
      const spki = base64ToBytes(ADMIN_PUBKEY_SPKI_B64);
      _adminVerifyKeyPromise = subtle.importKey(
        'spki',
        spki,
        { name: 'ECDSA', namedCurve: 'P-256' },
        false,
        ['verify']
      );
    }
    return _adminVerifyKeyPromise;
  }

  async function openMnSec1(rawBytes) {
    const buf = rawBytes instanceof Uint8Array ? rawBytes : new Uint8Array(rawBytes);
    if (buf.length < 22 + 4 + 16) {
      throw new Error('Gói MNSEC1 quá ngắn.');
    }
    for (let i = 0; i < 6; i++) {
      if (buf[i] !== MNSEC_MAGIC[i]) throw new Error('Header MNSEC1 không hợp lệ.');
    }
    const version = buf[6];
    if (version !== MNSEC_VERSION) throw new Error('Phiên bản MNSEC1 không hỗ trợ: ' + version);

    const keyId = buf[7];
    const flags = buf[8];
    const contentType = buf[9];
    const header = buf.subarray(0, 22);
    const nonce = buf.subarray(10, 22);
    const view = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
    const cipherLen = view.getUint32(22, false);
    const cipherStart = 26;
    const cipherEnd = cipherStart + cipherLen;
    const tagEnd = cipherEnd + 16;

    if (tagEnd > buf.length) throw new Error('Gói MNSEC1 bị cắt cụt.');

    let ecdsaVerified = false;
    if ((flags & FLAG_ECDSA_SIG) !== 0) {
      if (tagEnd + 2 > buf.length) throw new Error('Thiếu chữ ký số MNSEC1.');
      const sigLen = view.getUint16(tagEnd, false);
      const sigStart = tagEnd + 2;
      const sigEnd = sigStart + sigLen;
      if (sigEnd > buf.length) throw new Error('Chữ ký số MNSEC1 bị cắt cụt.');
      const subtle = getSubtle();
      const verifyKey = await getAdminVerifyKey();
      const p1363Sig = derSigToP1363(buf.subarray(sigStart, sigEnd));
      const ok = await subtle.verify(
        { name: 'ECDSA', hash: 'SHA-256' },
        verifyKey,
        p1363Sig,
        buf.subarray(0, tagEnd)
      );
      if (!ok) throw new Error('Chữ ký số ECDSA P-256 của gói MNSEC1 không hợp lệ.');
      ecdsaVerified = true;
    }

    const purpose = PURPOSE_BY_CONTENT_TYPE[contentType] || 'vault';
    const aesKey = await deriveAesCryptoKey(keyId, purpose);
    const subtle = getSubtle();
    const cipherAndTag = buf.subarray(cipherStart, tagEnd);
    const decryptedBuf = await subtle.decrypt(
      { name: 'AES-GCM', iv: nonce, additionalData: header, tagLength: 128 },
      aesKey,
      cipherAndTag
    );
    const decrypted = new Uint8Array(decryptedBuf);
    const plainBytes = (flags & FLAG_GZIP) !== 0 ? await gzipDecompress(decrypted) : decrypted;
    const plainText = textDecoder.decode(plainBytes);
    return {
      plainBytes,
      plainText,
      version,
      keyId,
      flags,
      contentType,
      ecdsaVerified
    };
  }

  function hasDesktopBridge() {
    return !!(
      root &&
      root.MinNoteMeaSync &&
      typeof root.MinNoteMeaSync.isDesktopBridge === 'function' &&
      root.MinNoteMeaSync.isDesktopBridge() &&
      typeof root.MinNoteMeaSync.request === 'function'
    );
  }

  function ensureExportCopyrightObj(input) {
    let obj = input;
    if (typeof obj === 'string') obj = JSON.parse(obj);
    if (obj && typeof obj === 'object' && !Array.isArray(obj) && !obj.$copyright) {
      obj = Object.assign({ $copyright: EXPORT_COPYRIGHT }, obj);
    }
    return obj;
  }

  async function encodeTokenLocal(input, opts = {}) {
    const keyId = opts.keyId || DEFAULT_KEY_ID;
    const obj = ensureExportCopyrightObj(input);
    const plainBytes = textEncoder.encode(JSON.stringify(obj));

    let payload = plainBytes;
    let flags = 0;
    if (opts.compress !== false) {
      const gz = await gzipCompress(plainBytes);
      if (gz) {
        payload = gz;
        flags = FLAG_GZIP;
      }
    }

    const nonce = opts.nonce ? new Uint8Array(opts.nonce) : randomBytes(12);
    const kidHex = hex2(keyId);
    const flagsHex = hex2(flags);
    const aad = textEncoder.encode(`MNTOK1-${kidHex}:${flagsHex}`);
    const aesKey = await deriveAesCryptoKey(keyId, 'token');
    const subtle = getSubtle();
    const cipherAndTag = new Uint8Array(
      await subtle.encrypt(
        { name: 'AES-GCM', iv: nonce, additionalData: aad, tagLength: 128 },
        aesKey,
        payload
      )
    );

    const body = concatBytes([new Uint8Array([flags]), nonce, cipherAndTag]);
    return `MNTOK1-${kidHex}.${toBase64Url(body)}`;
  }

  async function decodeTokenLocal(rawToken) {
    const clean = String(rawToken || '').replace(/\s+/g, '');
    const m = /^MNTOK1-([0-9a-fA-F]{2})\.([A-Za-z0-9_-]+)$/.exec(clean);
    if (!m) throw new Error('Định dạng chuỗi MNTOK1 không hợp lệ.');

    const kidHex = m[1].toLowerCase();
    const keyId = parseInt(kidHex, 16);
    const body = fromBase64Url(m[2]);
    if (body.length < 1 + 12 + 16) throw new Error('Dữ liệu MNTOK1 quá ngắn.');

    const flags = body[0];
    const nonce = body.subarray(1, 13);
    const cipherAndTag = body.subarray(13);
    const aad = textEncoder.encode(`MNTOK1-${kidHex}:${hex2(flags)}`);

    const aesKey = await deriveAesCryptoKey(keyId, 'token');
    const subtle = getSubtle();
    const decrypted = new Uint8Array(
      await subtle.decrypt(
        { name: 'AES-GCM', iv: nonce, additionalData: aad, tagLength: 128 },
        aesKey,
        cipherAndTag
      )
    );
    const plainBytes = (flags & FLAG_GZIP) !== 0 ? await gzipDecompress(decrypted) : decrypted;
    const json = textDecoder.decode(plainBytes);
    return { json, obj: JSON.parse(json), keyId, flags, format: 'MNTOK1' };
  }

  // ==========================================================================
  // SEC-22: KEY-PER-FEATURE CAPABILITY RUNTIME (Chống patch UI / lấy code chạy rời)
  // Khóa 32-byte K_<feature> KHÔNG tồn tại trong mã nguồn MinNote — chỉ được nạp
  // vào RAM từ bản quyền/dùng thử có chữ ký ECDSA P-256 của Supabase/Admin (kb).
  // ==========================================================================
  const _capState = {
    active: false,
    source: 'none',
    sessionToken: '',
    features: new Set(),
    featureKeys: new Map(), // featureName -> Uint8Array(32)
    expiresMs: null,
    enforceInRuntime: typeof window !== 'undefined'
  };

  function normalizeFeatureName(feat) {
    const f = String(feat || 'whiteboard').trim().toLowerCase();
    if (f === 'ai_geo' || f === 'motion' || f === 'geometry') return 'tikz';
    if (f === 'ocr' || f === 'board' || f === 'emf' || f === 'record') return 'whiteboard';
    return f;
  }

  function clearCapabilitySession() {
    _capState.featureKeys.forEach((arr) => {
      try { arr.fill(0); } catch (_) {}
    });
    _capState.featureKeys.clear();
    _capState.features.clear();
    _capState.active = false;
    _capState.source = 'none';
    _capState.sessionToken = '';
    _capState.expiresMs = null;
  }

  function isCapabilityActive() {
    if (!_capState.active) return false;
    if (_capState.expiresMs !== null && Date.now() >= _capState.expiresMs) {
      clearCapabilitySession();
      return false;
    }
    return true;
  }

  function setCapabilitySession(cap) {
    clearCapabilitySession();
    if (!cap || cap.locked || !cap.active) return;

    const expMs = cap.expiresUtc ? Date.parse(cap.expiresUtc) : null;
    if (expMs !== null && Number.isFinite(expMs) && Date.now() >= expMs) {
      return;
    }

    _capState.active = true;
    _capState.source = String(cap.source || 'verified');
    _capState.sessionToken = String(cap.sessionToken || '');
    _capState.expiresMs = (expMs !== null && Number.isFinite(expMs)) ? expMs : null;

    if (Array.isArray(cap.features)) {
      cap.features.forEach((f) => _capState.features.add(normalizeFeatureName(f)));
    }
    if (cap.featureKeysB64 && typeof cap.featureKeysB64 === 'object') {
      Object.keys(cap.featureKeysB64).forEach((k) => {
        try {
          const bytes = fromBase64Url(cap.featureKeysB64[k]);
          if (bytes.length === 32) {
            const nf = normalizeFeatureName(k);
            _capState.featureKeys.set(nf, bytes);
            _capState.features.add(nf);
          }
        } catch (_) {}
      });
    }
    if (cap.featureKeys && typeof cap.featureKeys === 'object') {
      Object.keys(cap.featureKeys).forEach((k) => {
        const val = cap.featureKeys[k];
        if (val instanceof Uint8Array && val.length === 32) {
          const nf = normalizeFeatureName(k);
          _capState.featureKeys.set(nf, new Uint8Array(val));
          _capState.features.add(nf);
        }
      });
    }
  }

  function requireRuntimeCapability(featureName, opName) {
    if (!_capState.enforceInRuntime) return;
    const feat = normalizeFeatureName(featureName);
    if (!isCapabilityActive() || (!_capState.features.has(feat) && !_capState.features.has('all'))) {
      throw new Error(
        `Tính năng "${opName}" bị khóa: yêu cầu xác thực bản quyền MinNote hợp lệ từ máy chủ Supabase/Quản trị viên.`
      );
    }
  }

  async function deriveKeyBundleWrapKey(featureName, bindingId, wrapScope, keyId = DEFAULT_KEY_ID) {
    const subtle = getSubtle();
    if (!subtle) throw new Error('WebCrypto API không khả dụng.');
    const ikm = assembleMasterIkm(keyId);
    const hkdfKey = await subtle.importKey('raw', ikm, 'HKDF', false, ['deriveKey']);
    const feat = String(featureName || 'whiteboard').trim().toLowerCase();
    const bind = String(bindingId || '').trim().toUpperCase();
    const scope = String(wrapScope || '').trim();
    const salt = textEncoder.encode(`MinNote-KBWrap-v1:${bind}`);
    const info = textEncoder.encode(`Wrap:${feat}:${scope}`);
    return await subtle.deriveKey(
      { name: 'HKDF', hash: 'SHA-256', salt, info },
      hkdfKey,
      { name: 'AES-GCM', length: 256 },
      false,
      ['decrypt']
    );
  }

  async function unwrapKeyBundle(kbObj, bindingId, wrapScope, keyId = DEFAULT_KEY_ID) {
    const out = {};
    if (!kbObj || typeof kbObj !== 'object') return out;
    const subtle = getSubtle();
    if (!subtle) return out;
    const bind = String(bindingId || '').trim().toUpperCase();
    const scope = String(wrapScope || '').trim();

    for (const rawFeat of Object.keys(kbObj)) {
      const feat = String(rawFeat || '').trim().toLowerCase();
      if (!CANONICAL_FEATURES.includes(feat)) continue;
      const wrappedB64 = kbObj[rawFeat];
      if (typeof wrappedB64 !== 'string' || !wrappedB64.trim()) continue;
      try {
        const packed = fromBase64Url(wrappedB64);
        if (packed.length < 12 + 32 + 16) continue;
        const nonce = packed.subarray(0, 12);
        const cipherAndTag = packed.subarray(12);
        const aad = textEncoder.encode(`KB1:${feat}:${bind}:${scope}`);
        const wrapKey = await deriveKeyBundleWrapKey(feat, bind, scope, keyId);
        const plainBuf = await subtle.decrypt(
          { name: 'AES-GCM', iv: nonce, additionalData: aad, tagLength: 128 },
          wrapKey,
          cipherAndTag
        );
        const plainBytes = new Uint8Array(plainBuf);
        if (plainBytes.length === 32) {
          out[feat] = plainBytes;
        }
      } catch (_) {}
    }
    return out;
  }

  async function openFeatureEntry(sealedB64Url, featureName, entryId, featureKeyBytes) {
    if (!(featureKeyBytes instanceof Uint8Array) || featureKeyBytes.length !== 32) {
      throw new Error(`Thiếu khóa tính năng "${featureName}" hợp lệ từ Supabase/Admin để giải mã "${entryId}".`);
    }
    const subtle = getSubtle();
    if (!subtle) throw new Error('WebCrypto API không khả dụng.');
    const packed = fromBase64Url(sealedB64Url);
    if (packed.length < 12 + 16) throw new Error(`Dữ liệu mã hóa "${entryId}" bị hỏng.`);
    const feat = String(featureName || 'whiteboard').trim().toLowerCase();
    const nonce = packed.subarray(0, 12);
    const cipherAndTag = packed.subarray(12);
    const aad = textEncoder.encode(`MNFV2:${feat}:${entryId}`);
    const aesKey = await subtle.importKey('raw', featureKeyBytes, 'AES-GCM', false, ['decrypt']);
    const plainBuf = await subtle.decrypt(
      { name: 'AES-GCM', iv: nonce, additionalData: aad, tagLength: 128 },
      aesKey,
      cipherAndTag
    );
    return JSON.parse(textDecoder.decode(plainBuf));
  }

  async function encodeToken(input, opts = {}) {
    requireRuntimeCapability('whiteboard', 'Xuất mã kín MNTOK1');
    if (!opts.forceLocal && hasDesktopBridge()) {
      try {
        const obj = ensureExportCopyrightObj(input);
        const res = await root.MinNoteMeaSync.request('MN_TOK_ENCODE', { json: JSON.stringify(obj) }, 15000);
        if (res && typeof res.token === 'string' && res.token.startsWith('MNTOK1-')) {
          return res.token;
        }
      } catch (err) {
        if (err && /bị khóa|bản quyền/i.test(String(err.message || ''))) throw err;
      }
    }
    return encodeTokenLocal(input, opts);
  }

  async function decodeToken(rawToken, opts = {}) {
    requireRuntimeCapability('whiteboard', 'Giải mã gói kín MNTOK1');
    if (!opts.forceLocal && hasDesktopBridge()) {
      try {
        const res = await root.MinNoteMeaSync.request('MN_TOK_DECODE', { token: String(rawToken || '') }, 15000);
        if (res && typeof res.json === 'string') {
          return { json: res.json, obj: JSON.parse(res.json), keyId: res.keyId || 1, format: 'MNTOK1' };
        }
      } catch (err) {
        if (err && /bị khóa|bản quyền/i.test(String(err.message || ''))) throw err;
      }
    }
    return decodeTokenLocal(rawToken);
  }

  function isMnTok1String(raw) {
    const clean = String(raw || '').replace(/\s+/g, '');
    return /^MNTOK1-[0-9a-fA-F]{2}\.[A-Za-z0-9_-]{24,}$/.test(clean);
  }

  function isMnDsl3Object(obj) {
    if (!obj || typeof obj !== 'object' || Array.isArray(obj)) return false;
    const v = String(obj.v || obj.dsl || '').trim().toUpperCase();
    return (v === 'MN3' || v === 'MN-DSL/3') && Array.isArray(obj.s);
  }

  // ==========================================================================
  // MN-DSL/3 COMPILER — Transforms standardized compact opcodes into full
  // mn-geo-motion/2.0 dynamic geometry + animation plan (secret sauce lives here)
  // ==========================================================================
  const FX_ALIAS_MAP = {
    FX1: 'chalk',
    FX2: 'glow',
    FX3: 'pop',
    FX4: 'pulse',
    FX5: 'fade',
    FX6: 'draw'
  };

  function mapFx(code, fallback) {
    const k = String(code || '').trim().toUpperCase();
    return FX_ALIAS_MAP[k] || fallback || 'chalk';
  }

  function toStrArr(val) {
    if (Array.isArray(val)) return val.map((x) => String(x || '').trim()).filter(Boolean);
    if (typeof val === 'string' && val.trim()) return [val.trim()];
    return [];
  }

  function splitPointTokens(val) {
    if (Array.isArray(val)) return val.map((x) => String(x || '').trim()).filter(Boolean);
    return String(val || '').split(/[-,\s]+/).map((x) => x.trim()).filter(Boolean);
  }

  function mapPyramidBaseType(raw) {
    const k = String(raw || 'quad').trim().toLowerCase();
    const map = {
      quad: 'quad',
      para: 'parallelogram',
      parallelogram: 'parallelogram',
      rect: 'rect',
      rectangle: 'rect',
      square: 'square',
      sq: 'square',
      rhomb: 'rhombus',
      rhombus: 'rhombus',
      trap: 'trapezoid',
      trapezoid: 'trapezoid',
      tri: 'triangle',
      triangle: 'triangle',
      reg: 'square',
      regular: 'square'
    };
    return map[k] || 'quad';
  }

  function mapPyramidAltitude(raw, rawBase) {
    const k = String(raw || '').trim();
    const kl = k.toLowerCase();
    if (!k) return String(rawBase || '').toLowerCase() === 'reg' ? 'center' : 'free';
    if (kl === 'sa') return 'SA';
    if (kl === 'sb') return 'SB';
    if (kl === 'face' || kl === 'face_sab' || kl === 'sab') return 'face_SAB';
    if (kl === 'center' || kl === 'so' || kl === 'reg') return 'center';
    return 'free';
  }

  function compileMnDsl3(dslObj, motionOpts = {}) {
    requireRuntimeCapability('tikz', 'Biên dịch chuẩn lệnh MN-DSL/3');
    if (!isMnDsl3Object(dslObj)) {
      throw new Error('Không phải cấu trúc MN-DSL/3 hợp lệ (cần {"v":"MN3","s":[...]}).');
    }

    const modeStr = String(dslObj.m || '3D').trim().toUpperCase();
    const is3D = modeStr !== '2D';
    const title = String(dslObj.t || dslObj.title || (is3D ? 'Hình không gian MinNote (MN3)' : 'Hình học phẳng MinNote (MN3)')).trim();

    const ops = [];
    const opTagIndex = new Map(); // tag like "K3:S.ABCD", "MD:M", "M", "SC:ABMI" -> op indices

    const registerTag = (tag, idx) => {
      if (!tag) return;
      const key = String(tag).trim().toUpperCase();
      if (!opTagIndex.has(key)) opTagIndex.set(key, []);
      opTagIndex.get(key).push(idx);
    };

    for (let i = 0; i < dslObj.s.length; i++) {
      const row = dslObj.s[i];
      if (!Array.isArray(row) || row.length === 0) continue;
      const code = String(row[0] || '').trim().toUpperCase();
      const opIdx = ops.length;

      switch (code) {
        case 'K3': {
          const name = String(row[1] || 'S.ABCD').trim();
          const rawBase = String(row[2] || 'quad').trim();
          const baseType = mapPyramidBaseType(rawBase);
          const altitude = mapPyramidAltitude(row[3], rawBase);
          const extra = (row[4] && typeof row[4] === 'object') ? row[4] : {};
          ops.push(Object.assign({
            op: 'pyramid',
            name,
            baseType,
            altitude,
            height: Number(extra.h || extra.height) || 3.8,
            diagonals: extra.diagonals !== undefined ? !!extra.diagonals : (altitude === 'center'),
            step: `Dựng hình chóp ${name}`
          }, extra));
          registerTag(`K3:${name}`, opIdx);
          registerTag(name, opIdx);
          break;
        }
        case 'KL': {
          const name = String(row[1] || "ABC.A'B'C'").trim();
          const kind = String(row[2] || 'tri').trim().toLowerCase();
          const orient = String(row[3] || 'stand').trim().toLowerCase();
          const extra = (row[4] && typeof row[4] === 'object') ? row[4] : {};
          if (kind === 'cube') {
            ops.push(Object.assign({
              op: 'cube',
              name: name || "ABCD.A'B'C'D'",
              edge: Number(extra.edge) || 3.2,
              depthAngle: orient === 'left' ? 135 : (Number(extra.depthAngle) || 40),
              depthRatio: Number(extra.depthRatio) || 0.5,
              step: `Dựng hình lập phương ${name}`
            }, extra));
          } else {
            ops.push(Object.assign({
              op: 'prism',
              name,
              baseType: (kind === 'tri' || kind === 'triangle') ? 'triangle' : 'parallelogram',
              upright: orient !== 'oblique' && orient !== 'xien',
              height: Number(extra.h || extra.height) || 3.5,
              step: `Dựng hình lăng trụ ${name}`
            }, extra));
          }
          registerTag(`KL:${name}`, opIdx);
          registerTag(name, opIdx);
          break;
        }
        case 'KR': {
          const name = String(row[1] || 'S').trim();
          const kind = String(row[2] || 'cone').trim().toLowerCase();
          const center = String(row[3] || 'O').trim();
          const r = Number(row[4]) || 2.2;
          const h = Number(row[5]) || 3.6;
          if (kind === 'cyl' || kind === 'cylinder') {
            ops.push({ op: 'cylinder', center, topCenter: `${center}'`, r, h, step: `Dựng hình trụ ${name}` });
          } else if (kind === 'sph' || kind === 'sphere') {
            ops.push({ op: 'sphere', center, r, step: `Dựng mặt cầu tâm ${center}` });
          } else if (kind === 'frust' || kind === 'frustum') {
            ops.push({ op: 'frustumCone', center, r, h, step: `Dựng hình nón cụt ${name}` });
          } else {
            ops.push({ op: 'cone', apex: name || 'S', center, r, h, step: `Dựng hình nón đỉnh ${name || 'S'}` });
          }
          registerTag(`KR:${name}`, opIdx);
          registerTag(name, opIdx);
          break;
        }
        case 'PT': {
          if (row[1] && typeof row[1] === 'object' && !Array.isArray(row[1])) {
            ops.push({ op: 'points', pts: row[1], step: 'Đặt các điểm gốc' });
            Object.keys(row[1]).forEach((k) => {
              registerTag(`PT:${k}`, opIdx);
              registerTag(k, opIdx);
            });
          } else {
            const id = String(row[1] || 'A').trim();
            ops.push({ op: 'point_free', id, x: Number(row[2]) || 0, y: Number(row[3]) || 0, step: `Đặt điểm ${id}` });
            registerTag(`PT:${id}`, opIdx);
            registerTag(id, opIdx);
          }
          break;
        }
        case 'MD': {
          const id = String(row[1] || 'M').trim();
          const seg = String(row[2] || '').trim();
          ops.push({ op: 'midpoint', id, s: seg, effect: 'pop', step: `Lấy ${id} là trung điểm ${seg.replace('-', '')}` });
          registerTag(`MD:${id}`, opIdx);
          registerTag(id, opIdx);
          break;
        }
        case 'RT': {
          const id = String(row[1] || 'P').trim();
          const seg = String(row[2] || '').trim();
          const ratio = Number(row[3]);
          const mode = String(row[4] || 'lock').trim().toLowerCase();
          const safeRatio = Number.isFinite(ratio) ? ratio : 0.36;
          ops.push({
            op: (safeRatio < 0 || safeRatio > 1) ? 'point_on_line' : 'point_on_segment',
            id,
            s: seg,
            ratio: safeRatio,
            lock: mode !== 'slide' && mode !== 'drag' && mode !== 'free',
            effect: 'pop',
            step: `Lấy điểm ${id} trên ${seg.replace('-', '')}`
          });
          registerTag(`RT:${id}`, opIdx);
          registerTag(id, opIdx);
          break;
        }
        case 'IX': {
          const id = String(row[1] || 'O').trim();
          const l1 = String(row[2] || '').trim();
          const l2 = String(row[3] || '').trim();
          ops.push({
            op: 'intersection_ll',
            id,
            l1,
            l2,
            drawExtensions: true,
            effect: 'pop',
            step: `Giao điểm ${id} = ${l1.replace('-', '')} ∩ ${l2.replace('-', '')}`
          });
          registerTag(`IX:${id}`, opIdx);
          registerTag(id, opIdx);
          break;
        }
        case 'VS': {
          const id = String(row[1] || 'C').trim();
          ops.push({
            op: 'point_sum',
            id,
            a: String(row[2] || '').trim(),
            b: String(row[3] || '').trim(),
            c: String(row[4] || '').trim(),
            step: `Dựng đỉnh ${id} theo quy tắc hình bình hành`
          });
          registerTag(`VS:${id}`, opIdx);
          registerTag(id, opIdx);
          break;
        }
        case 'FT': {
          const id = String(row[1] || 'H').trim();
          const p = String(row[2] || '').trim();
          const line = String(row[3] || '').trim();
          ops.push({
            op: 'foot_perp',
            id,
            p,
            line,
            drawDropSegment: true,
            markRightAngle: true,
            aux: true,
            step: `Hạ ${p}${id} ⊥ ${line.replace('-', '')}`
          });
          registerTag(`FT:${id}`, opIdx);
          registerTag(id, opIdx);
          break;
        }
        case 'PR':
        case 'LP': {
          const isPar = code === 'PR';
          const id = String(row[1] || (isPar ? 'd' : 'h')).trim();
          const through = String(row[2] || '').trim();
          const line = String(row[3] || '').trim();
          const flag = String(row[4] || '').trim().toLowerCase();
          const isSlidePt = flag === 'slide' || flag === 'drag' || flag === 'point';
          ops.push({
            op: isPar ? 'line_parallel' : 'line_perp',
            id,
            through,
            line,
            k: 1.2,
            asLine: !isSlidePt,
            noDot: !isSlidePt,
            drag: flag === 'slide' || flag === 'drag',
            aux: !isSlidePt,
            effect: isPar ? 'glow' : 'draw',
            step: `Dựng ${id} qua ${through} ${isPar ? '//' : '⊥'} ${line.replace('-', '')}`
          });
          registerTag(`${code}:${id}`, opIdx);
          registerTag(id, opIdx);
          break;
        }
        case 'QX': {
          const id = String(row[1] || "B'").trim();
          const point = String(row[2] || '').trim();
          const center = String(row[3] || '').trim();
          const angleDeg = Number(row[4]) || 60;
          const k = Number(row[5]) || 1;
          ops.push({
            op: 'rotate',
            id,
            center,
            point,
            angleDeg,
            k,
            step: `Quay ${point} quanh ${center} góc ${angleDeg}° được ${id}`
          });
          registerTag(`QX:${id}`, opIdx);
          registerTag(id, opIdx);
          break;
        }
        case 'PG': {
          const id = String(row[1] || 'D').trim();
          const pts = String(row[2] || '').trim();
          ops.push({
            op: 'angle_bisector',
            id,
            pts,
            onOpposite: true,
            step: `Dựng chân phân giác trong ${id}`
          });
          registerTag(`PG:${id}`, opIdx);
          registerTag(id, opIdx);
          break;
        }
        case 'SG': {
          const solid = toStrArr(row[1]);
          const dashed = toStrArr(row[2]);
          ops.push({
            op: 'segments',
            solid,
            dashed,
            aux: true,
            step: 'Nối các đoạn thẳng dựng hình'
          });
          registerTag('SG', opIdx);
          solid.concat(dashed).forEach((seg) => registerTag(`SG:${seg}`, opIdx));
          break;
        }
        case 'CC': {
          const center = String(row[1] || 'O').trim();
          const r = Number(row[2]) || 2.2;
          ops.push({ op: 'circle', center, r, step: `Vẽ đường tròn (${center})` });
          registerTag(`CC:${center}`, opIdx);
          break;
        }
        case 'TG': {
          const p = String(row[1] || 'A').trim();
          const center = String(row[2] || 'O').trim();
          const r = Number(row[3]) || 2.2;
          const pts = toStrArr(row[4]);
          ops.push({
            op: 'tangents_from_point',
            p,
            center,
            r,
            pts: pts.length ? pts : ['B', 'C'],
            drawRadii: true,
            step: `Kẻ hai tiếp tuyến từ ${p} tới (${center})`
          });
          registerTag(`TG:${p}`, opIdx);
          break;
        }
        case 'SC': {
          const pts = splitPointTokens(row[1]);
          const dashedEdges = toStrArr(row[2]);
          const polyName = pts.join('');
          ops.push({
            op: 'connect_polygon',
            pts,
            dashedEdges,
            fill: 'rgba(15, 23, 42, 0.06)',
            effect: 'fade',
            step: `Thiết diện ${polyName}`
          });
          registerTag(`SC:${polyName}`, opIdx);
          registerTag('SC', opIdx);
          break;
        }
        case 'AG': {
          const pts = String(row[1] || '').trim();
          const style = String(row[2] || '90').trim().toLowerCase();
          if (style === '90' || style === 'right') {
            ops.push({ op: 'right_angle', pts, step: `Ký hiệu góc vuông ${pts.replace(/-/g, '')}` });
          } else if (style === 'arc') {
            ops.push({ op: 'arc', pts: splitPointTokens(pts), step: `Vẽ cung ${pts.replace(/-/g, '')}` });
          } else {
            ops.push({ op: 'angle_mark', pts, n: Number(style) || 1, step: `Đánh dấu góc ${pts.replace(/-/g, '')}` });
          }
          registerTag(`AG:${pts}`, opIdx);
          break;
        }
        case 'TK': {
          const seg = String(row[1] || '').trim();
          const n = Number(row[2]) || 1;
          ops.push({ op: 'tick_mark', s: seg, n, step: `Đánh dấu đoạn ${seg.replace('-', '')}` });
          registerTag(`TK:${seg}`, opIdx);
          break;
        }
        default:
          break;
      }
    }

    // Compile standardized motion directives in "a"
    const motion = {
      preset: (motionOpts && motionOpts.preset) || (is3D ? '3d_standard' : 'domiinh'),
      defaultEffect: (motionOpts && motionOpts.defaultEffect) || 'chalk',
      loop: motionOpts && motionOpts.loop !== undefined ? !!motionOpts.loop : true,
      handPen: motionOpts && motionOpts.handPen !== undefined ? !!motionOpts.handPen : true,
      followCamera: !!(motionOpts && motionOpts.followCamera),
      orbit3d: !!(motionOpts && motionOpts.orbit3d)
    };

    const pointDrivers = [];
    let cameraCue = null;

    if (Array.isArray(dslObj.a)) {
      for (const act of dslObj.a) {
        if (!Array.isArray(act) || !act.length) continue;
        const ac = String(act[0] || '').trim().toUpperCase();
        if (ac === 'ST') {
          const stepNum = Number(act[1]) || 0;
          const targets = toStrArr(act[2]);
          const fx = mapFx(act[3], motion.defaultEffect);
          const durSec = Number(act[4]) || 0;
          for (const tgt of targets) {
            const keyUpper = tgt.toUpperCase();
            const indices = opTagIndex.get(keyUpper) || opTagIndex.get(keyUpper.split(':').pop() || '') || [];
            for (const idx of indices) {
              if (ops[idx]) {
                ops[idx].effect = fx;
                if (durSec > 0) ops[idx].durationSec = durSec;
                if (stepNum > 0 && ops[idx].step && !/^Bước\s+\d+/i.test(ops[idx].step)) {
                  ops[idx].step = `Bước ${stepNum}: ${ops[idx].step}`;
                }
              }
            }
          }
        } else if (ac === 'MV') {
          const ptId = String(act[1] || '').trim();
          const seg = String(act[2] || '').trim();
          const tMin = Number.isFinite(Number(act[3])) ? Number(act[3]) : 0.15;
          const tMax = Number.isFinite(Number(act[4])) ? Number(act[4]) : 0.85;
          const mode = String(act[5] || 'loop').trim().toLowerCase();
          pointDrivers.push({ pointId: ptId, segment: seg, min: tMin, max: tMax, mode });
          // Unlock target point op if it was created via RT/MD so it can slide smoothly
          const indices = opTagIndex.get(ptId.toUpperCase()) || [];
          for (const idx of indices) {
            if (ops[idx] && (ops[idx].op === 'point_on_segment' || ops[idx].op === 'point_on_line')) {
              ops[idx].lock = false;
            }
          }
        } else if (ac === 'CM') {
          const kind = String(act[1] || 'orbit').trim().toLowerCase();
          if (kind === 'orbit') motion.orbit3d = true;
          cameraCue = {
            kind,
            fromDeg: Number(act[2]) || -20,
            toDeg: Number(act[3]) || 20,
            durationSec: Number(act[4]) || 4.0
          };
        }
      }
    }

    if (pointDrivers.length) motion.pointDrivers = pointDrivers;
    if (cameraCue) motion.cameraCue = cameraCue;

    return {
      $copyright: EXPORT_COPYRIGHT,
      schema: 'mn-geo-motion/2.0',
      dslOrigin: 'MN-DSL/3',
      title,
      is3D,
      ops,
      motion
    };
  }

  // ==========================================================================
  // UNIVERSAL DECODER — Transparently decodes MNTOK1-..., MNSEC1 binary,
  // MN-DSL/3 JSON, or legacy mn-geo-motion/2.0 / tikzvid-project/1 JSON!
  // ==========================================================================
  async function decodeAnyPayload(input, motionOpts = {}) {
    if (input instanceof Uint8Array || input instanceof ArrayBuffer) {
      const bytes = input instanceof Uint8Array ? input : new Uint8Array(input);
      // Check MNSEC1 magic
      let isMnSec = bytes.length >= 6;
      for (let i = 0; isMnSec && i < 6; i++) {
        if (bytes[i] !== MNSEC_MAGIC[i]) isMnSec = false;
      }
      if (isMnSec) {
        const opened = await openMnSec1(bytes);
        const obj = JSON.parse(opened.plainText);
        if (isMnDsl3Object(obj)) {
          return { format: 'MNSEC1+MN3', obj: compileMnDsl3(obj, motionOpts), rawObj: obj, ecdsaVerified: opened.ecdsaVerified };
        }
        return { format: 'MNSEC1', obj, ecdsaVerified: opened.ecdsaVerified };
      }
      // UTF-8 text file (could be MNTOK1-... or JSON)
      return decodeAnyPayload(textDecoder.decode(bytes), motionOpts);
    }

    if (input && typeof input === 'object') {
      if (isMnDsl3Object(input)) {
        return { format: 'MN-DSL/3', obj: compileMnDsl3(input, motionOpts), rawObj: input };
      }
      return { format: input.schema || input.format || 'json', obj: input };
    }

    const str = String(input || '').trim();
    if (!str) throw new Error('Dữ liệu đầu vào trống.');

    if (isMnTok1String(str)) {
      const dec = await decodeToken(str);
      if (isMnDsl3Object(dec.obj)) {
        return { format: 'MNTOK1+MN3', obj: compileMnDsl3(dec.obj, motionOpts), rawObj: dec.obj, keyId: dec.keyId };
      }
      return { format: 'MNTOK1', obj: dec.obj, keyId: dec.keyId };
    }

    // Try JSON parse (strip ```json fences if present)
    const stripped = str.replace(/^```(?:json|javascript|js)?\s*/i, '').replace(/```\s*$/i, '').trim();
    const parsed = JSON.parse(stripped);
    if (isMnDsl3Object(parsed)) {
      return { format: 'MN-DSL/3', obj: compileMnDsl3(parsed, motionOpts), rawObj: parsed };
    }
    return { format: parsed.schema || parsed.format || 'json', obj: parsed };
  }

  // ==========================================================================
  // VAULT ACCESSOR (Public templates on Desktop via C# IPC; Mobile encrypted vault)
  // ==========================================================================
  let _cachedPublicExternalTemplate = null;
  let _mobileVaultPromise = null;

  async function loadMobileVaultDoc() {
    if (_mobileVaultPromise) return _mobileVaultPromise;
    _mobileVaultPromise = (async () => {
      if (typeof window === 'undefined' || typeof fetch !== 'function') {
        // Node.js fallback for tests
        const nc = getNodeCrypto();
        if (nc && typeof require === 'function') {
          const fs = require('fs');
          const path = require('path');
          const p = path.join(__dirname, 'minnote.vault.mnsec');
          if (fs.existsSync(p)) {
            const opened = await openMnSec1(new Uint8Array(fs.readFileSync(p)));
            return JSON.parse(opened.plainText);
          }
        }
        return null;
      }
      const resp = await fetch('./assets/minnote.vault.mnsec', { cache: 'no-cache' });
      if (!resp.ok) throw new Error('Không nạp được minnote.vault.mnsec (' + resp.status + ')');
      const buf = new Uint8Array(await resp.arrayBuffer());
      const opened = await openMnSec1(buf);
      return JSON.parse(opened.plainText);
    })().catch((err) => {
      _mobileVaultPromise = null;
      console.warn('[MinNoteVault] Vault load failed:', err && err.message ? err.message : err);
      return null;
    });
    return _mobileVaultPromise;
  }

  async function warmPublicTemplates() {
    if (_cachedPublicExternalTemplate) return _cachedPublicExternalTemplate;
    if (hasDesktopBridge()) {
      try {
        const res = await root.MinNoteMeaSync.request('MN_VAULT_GET_PUBLIC', { kind: 'prompt', key: 'external_mn_dsl_v3' }, 8000);
        if (res && typeof res.template === 'string' && res.template.includes('MN-DSL/3')) {
          _cachedPublicExternalTemplate = res.template;
          return _cachedPublicExternalTemplate;
        }
      } catch (_) {}
    } else {
      const doc = await loadMobileVaultDoc();
      if (doc && doc.prompts && doc.prompts.external_mn_dsl_v3 && doc.prompts.external_mn_dsl_v3.systemTemplate) {
        _cachedPublicExternalTemplate = doc.prompts.external_mn_dsl_v3.systemTemplate;
        return _cachedPublicExternalTemplate;
      }
    }
    return FALLBACK_MN_DSL3_TEMPLATE;
  }

  // Synchronous external prompt builder (uses pre-warmed vault template or minimal MN-DSL/3 fallback)
  function buildExternalMnDsl3Prompt(problemText, motionOpts = {}) {
    const tpl = _cachedPublicExternalTemplate || FALLBACK_MN_DSL3_TEMPLATE;
    const preset = ['domiinh', 'manim', '3d_standard'].includes(motionOpts.preset) ? motionOpts.preset : 'domiinh';
    const orbit = motionOpts.orbit3d !== undefined ? !!motionOpts.orbit3d : (preset === '3d_standard');
    const motionHint = `preset=${preset}${orbit ? ', bật CM orbit' : ''}`;
    const prob = String(problemText || '').trim() || '[DÁN ĐỀ BÀI TOÁN HÌNH HỌC 2D/3D HOẶC ĐÍNH KÈM ẢNH ĐỀ BÀI VÀO ĐÂY]';
    return tpl
      .replace('{{MOTION_HINT}}', motionHint)
      .replace('{{PROBLEM}}', prob);
  }

  // Used strictly by Mobile/PWA standalone AI execution when no C# desktop backend exists.
  // On mn-vault/2.0, decrypts sealed entries strictly using the live K_<feature> from Supabase/Admin kb!
  async function resolveMobilePrompt(promptId) {
    if (!promptId) return null;
    const doc = await loadMobileVaultDoc();
    if (!doc || !doc.prompts || !doc.prompts[promptId]) return null;
    const entry = doc.prompts[promptId];
    if (entry.sealed) {
      const feat = normalizeFeatureName(entry.feature || 'whiteboard');
      const fk = isCapabilityActive() ? _capState.featureKeys.get(feat) : null;
      if (!fk) {
        throw new Error(
          `Không thể mở khóa tính năng AI "${promptId}": thiếu khóa tính năng "${feat}" hợp lệ từ Supabase/Admin.`
        );
      }
      return await openFeatureEntry(entry.sealed, feat, entry.id || promptId, fk);
    }
    return entry;
  }

  async function syncDesktopCapability() {
    if (!hasDesktopBridge()) return;
    try {
      const cap = await root.MinNoteMeaSync.request('MN_CAPABILITY_GET', {}, 8000);
      if (cap && typeof cap === 'object') setCapabilitySession(cap);
    } catch (_) {}
  }

  if (typeof window !== 'undefined') {
    try {
      if (window.chrome && window.chrome.webview && typeof window.chrome.webview.addEventListener === 'function') {
        window.chrome.webview.addEventListener('message', (ev) => {
          const msg = ev && ev.data;
          if (msg && msg.type === 'MN_CAPABILITY_SYNC' && msg.capability) {
            setCapabilitySession(msg.capability);
          }
        });
      }
    } catch (_) {}
    if (typeof setTimeout === 'function') {
      setTimeout(() => {
        syncDesktopCapability().catch(() => {});
        warmPublicTemplates().catch(() => {});
      }, 200);
    }
  }

  // ==========================================================================
  // MOBILE SECURE STORAGE (AES-256-GCM encrypted wrapper for localStorage keys)
  // ==========================================================================
  const STORAGE_ENC_PREFIX = 'enc:mnsec1:';

  async function encryptStorageString(plainText) {
    const str = String(plainText || '');
    if (!str) return '';
    if (str.startsWith(STORAGE_ENC_PREFIX)) return str;
    const subtle = getSubtle();
    if (!subtle) return str;
    const aesKey = await deriveAesCryptoKey(DEFAULT_KEY_ID, 'storage');
    const nonce = randomBytes(12);
    const aad = textEncoder.encode('MinNote-LocalStorage-v1');
    const cipherAndTag = new Uint8Array(
      await subtle.encrypt(
        { name: 'AES-GCM', iv: nonce, additionalData: aad, tagLength: 128 },
        aesKey,
        textEncoder.encode(str)
      )
    );
    return STORAGE_ENC_PREFIX + toBase64Url(concatBytes([nonce, cipherAndTag]));
  }

  async function decryptStorageString(storedValue) {
    const str = String(storedValue || '');
    if (!str) return '';
    if (!str.startsWith(STORAGE_ENC_PREFIX)) return str; // Legacy plaintext fallback
    const subtle = getSubtle();
    if (!subtle) return '';
    const packed = fromBase64Url(str.slice(STORAGE_ENC_PREFIX.length));
    if (packed.length < 12 + 16) return '';
    const nonce = packed.subarray(0, 12);
    const cipherAndTag = packed.subarray(12);
    const aad = textEncoder.encode('MinNote-LocalStorage-v1');
    const aesKey = await deriveAesCryptoKey(DEFAULT_KEY_ID, 'storage');
    const plainBuf = await subtle.decrypt(
      { name: 'AES-GCM', iv: nonce, additionalData: aad, tagLength: 128 },
      aesKey,
      cipherAndTag
    );
    return textDecoder.decode(plainBuf);
  }

  const secureStorage = {
    async setItem(key, value) {
      if (typeof localStorage === 'undefined') return;
      const enc = await encryptStorageString(value);
      localStorage.setItem(key, enc);
    },
    async getItem(key) {
      if (typeof localStorage === 'undefined') return null;
      const raw = localStorage.getItem(key);
      if (raw == null) return null;
      if (!raw.startsWith(STORAGE_ENC_PREFIX)) {
        // Lazily migrate legacy plaintext secret to encrypted storage
        try {
          const enc = await encryptStorageString(raw);
          if (enc.startsWith(STORAGE_ENC_PREFIX)) localStorage.setItem(key, enc);
        } catch (_) {}
        return raw;
      }
      try {
        return await decryptStorageString(raw);
      } catch (_) {
        return null;
      }
    },
    removeItem(key) {
      if (typeof localStorage !== 'undefined') localStorage.removeItem(key);
    },
    encryptString: encryptStorageString,
    decryptString: decryptStorageString
  };

  return {
    VERSION: '2.0.0',
    EXPORT_COPYRIGHT,
    CONTENT_TYPE,
    CANONICAL_FEATURES,
    isMnTok1String,
    isMnDsl3Object,
    openMnSec1,
    openFeatureEntry,
    unwrapKeyBundle,
    setCapabilitySession,
    clearCapabilitySession,
    isCapabilityActive,
    syncDesktopCapability,
    getCapabilityInfo: () => ({
      active: isCapabilityActive(),
      source: _capState.source,
      features: Array.from(_capState.features),
      hasCryptoKeys: _capState.featureKeys.size > 0
    }),
    _setEnforceCapabilityForTest: (flag) => {
      if (typeof window === 'undefined') _capState.enforceInRuntime = !!flag;
    },
    encodeToken,
    decodeToken,
    encodeTokenLocal,
    decodeTokenLocal,
    compileMnDsl3,
    decodeAnyPayload,
    buildExternalMnDsl3Prompt,
    warmPublicTemplates,
    resolveMobilePrompt,
    secureStorage
  };
});
// [DM-COPYRIGHT-CORE: DoMiinhMath] Copyright (c) 2026 Đỗ Miinh Math — MinNote Proprietary (TDM-Reservation: 1).
