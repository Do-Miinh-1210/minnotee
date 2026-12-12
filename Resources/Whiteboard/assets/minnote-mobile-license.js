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
   MinNote Mobile License, 1-Day Trial & Admin Gift Key Engine
   - Runs ONLY outside Windows WPF WebView2 (Android APK, iOS Capacitor, Mobile PWA)
   - 24h free trial for new devices with multi-anchor persistence + HMAC + clock rollback guard
   - Hard full-screen unclosable lock overlay when trial or license expires
   - ECDSA P-256 verification (WebCrypto SubtleCrypto) matching Windows LicenseRpcClient:
       1. Supabase Cloud signed licenses (POST /rest/v1/rpc/get_license)
       2. Admin Gift Trial Keys (MNTRIAL-<b64url(payload)>.<b64url(derSig)>)
   ============================================================================ */
(function () {
  'use strict';

  // Windows WPF handles licensing natively in C# (LocalTrialService + SupabaseLicenseService + PanelLocked)
  if (window.__isMinNoteWebView2) return;

  const TRIAL_DURATION_MS = 24 * 60 * 60 * 1000;
  const CHECK_INTERVAL_MS = 15 * 1000;
  const CLOUD_SYNC_INTERVAL_MS = 10 * 60 * 1000;
  // Edge Functions (claim-trial) can cold-start slowly: 7 s aborted every first-run claim on a new device
  const EDGE_TIMEOUT_MS = 20 * 1000;
  const TOKEN_PREFIX = 'MNTRIAL-';
  const ZALO_ADMIN_URL = 'https://zalo.me/0339998261';
  const ADMIN_PHONE = '033.999.8261';

  // Exact ECDSA P-256 SPKI Public Key matching Services/LicenseRpcClient.cs
  const PUBLIC_KEY_SPKI_B64 =
    'MFkwEwYHKoZIzj0CAQYIKoZIzj0DAQcDQgAEMxKM+zT4UCqwwChZaqVD7Mmx0J1t' +
    'n2a+2nVKEEVMR/p/4g4NOG5Aza3GolnLx2VAMiD6ppYkvhy6ZanbCu20Yw==';

  // Exact XOR-masked Supabase endpoint, anon key & integrity salt matching Services/SupabaseLicenseService.cs
  const OBF_URL = [
    0x32, 0x2E, 0x2E, 0x2A, 0x29, 0x60, 0x75, 0x75, 0x28, 0x30, 0x33, 0x36, 0x3B, 0x20, 0x36, 0x22,
    0x28, 0x36, 0x2B, 0x29, 0x2B, 0x2C, 0x35, 0x38, 0x35, 0x38, 0x2C, 0x39, 0x74, 0x29, 0x2F, 0x2A,
    0x3B, 0x38, 0x3B, 0x29, 0x3F, 0x74, 0x39, 0x35
  ];
  const OBF_KEY = [
    0x29, 0x38, 0x05, 0x2A, 0x2F, 0x38, 0x36, 0x33, 0x29, 0x32, 0x3B, 0x38, 0x36, 0x3F, 0x05, 0x6E,
    0x22, 0x1B, 0x6D, 0x6C, 0x05, 0x0C, 0x34, 0x15, 0x6C, 0x1F, 0x1F, 0x6F, 0x1B, 0x36, 0x23, 0x31,
    0x10, 0x0A, 0x1B, 0x3F, 0x3D, 0x05, 0x0C, 0x3D, 0x2D, 0x00, 0x13, 0x1D, 0x6E, 0x10
  ];
  const OBF_SALT = [
    0x17, 0x1F, 0x1B, 0x05, 0x2C, 0x6F, 0x05, 0x09, 0x1F, 0x19, 0x0F, 0x08, 0x1F, 0x05, 0x09, 0x1B,
    0x16, 0x0E, 0x05, 0x63, 0x1C, 0x62, 0x68, 0x1B, 0x6E, 0x05, 0x1E, 0x15, 0x17, 0x13, 0x14, 0x12,
    0x05, 0x17, 0x1B, 0x0E, 0x12
  ];

  const LS_MID_KEY = 'mn_mob_mid_seed_v1';
  const LS_TRIAL_KEY = 'mn_mob_trial_anchor_v2';
  const LS_LICENSE_KEY = 'mn_mob_signed_lic_v1';
  const LS_HWM_KEY = 'mn_mob_clock_hwm_v1';
  const IDB_NAME = 'minnote-mobile-lic-db';
  const IDB_STORE = 'kv';
  const FS_TRIAL_PATH = '.mn_trial_anchor_v2.dat';
  const FS_LIC_PATH = '.mn_signed_lic_v1.dat';
  const FS_HWM_PATH = '.mn_clock_hwm_v1.dat';

  function deobfuscate(arr) {
    let out = '';
    for (let i = 0; i < arr.length; i++) out += String.fromCharCode(arr[i] ^ 0x5A);
    return out;
  }

  function getNowMs() {
    if (typeof window.__mnTestClockMs === 'function') {
      return Number(window.__mnTestClockMs());
    }
    return Date.now();
  }

  function getCapPlugin(name) {
    const cap = window.Capacitor;
    if (!cap) return null;
    if (cap.Plugins && cap.Plugins[name]) return cap.Plugins[name];
    if (typeof cap.registerPlugin === 'function') {
      try { return cap.registerPlugin(name); } catch (_) {}
    }
    return null;
  }

  function isCapacitorNative() {
    const cap = window.Capacitor;
    try { return !!(cap && typeof cap.isNativePlatform === 'function' && cap.isNativePlatform()); } catch (_) { return false; }
  }

  // ---- Base64 / Base64Url / Hex helpers ----
  function b64ToBytes(b64) {
    const bin = atob(String(b64 || ''));
    const out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  }

  function b64UrlToBytes(b64url) {
    let s = String(b64url || '').replace(/-/g, '+').replace(/_/g, '/');
    const pad = (4 - (s.length % 4)) % 4;
    if (pad > 0) s += '='.repeat(pad);
    return b64ToBytes(s);
  }

  function bytesToHex(u8) {
    let h = '';
    for (let i = 0; i < u8.length; i++) {
      h += u8[i].toString(16).padStart(2, '0').toUpperCase();
    }
    return h;
  }

  function utf8ToBytes(str) {
    return new TextEncoder().encode(String(str || ''));
  }

  function bytesToUtf8(bytes) {
    return new TextDecoder('utf-8').decode(bytes);
  }

  function bytesToB64(u8) {
    const CHUNK = 0x8000;
    const parts = [];
    for (let i = 0; i < u8.length; i += CHUNK) {
      parts.push(String.fromCharCode.apply(null, u8.subarray(i, i + CHUNK)));
    }
    return btoa(parts.join(''));
  }

  // ---- ASN.1 DER ECDSA signature -> IEEE P1363 raw 64-byte (r || s) for WebCrypto P-256 ----
  function derToP1363(derBytes) {
    if (!(derBytes instanceof Uint8Array)) return null;
    // Already raw 64-byte P1363 format
    if (derBytes.length === 64 && derBytes[0] !== 0x30) return derBytes;
    if (derBytes.length < 8 || derBytes[0] !== 0x30) return null;
    let offset = 2;
    if (derBytes[1] & 0x80) {
      const lenBytes = derBytes[1] & 0x7f;
      offset = 2 + lenBytes;
    }
    if (offset >= derBytes.length || derBytes[offset] !== 0x02) return null;
    const rLen = derBytes[offset + 1];
    const rStart = offset + 2;
    const rEnd = rStart + rLen;
    if (rEnd >= derBytes.length || derBytes[rEnd] !== 0x02) return null;
    const sLen = derBytes[rEnd + 1];
    const sStart = rEnd + 2;
    const sEnd = sStart + sLen;
    if (sEnd > derBytes.length) return null;

    const rRaw = derBytes.subarray(rStart, rEnd);
    const sRaw = derBytes.subarray(sStart, sEnd);
    const out = new Uint8Array(64);

    const copyFixed32 = (src, destOffset) => {
      let start = 0;
      while (start < src.length && src[start] === 0 && src.length - start > 32) start++;
      const trimmed = src.subarray(start);
      if (trimmed.length > 32) return false;
      out.set(trimmed, destOffset + (32 - trimmed.length));
      return true;
    };

    if (!copyFixed32(rRaw, 0) || !copyFixed32(sRaw, 32)) return null;
    return out;
  }

  // ---- WebCrypto ECDSA P-256 & HMAC-SHA256 ----
  let cachedPubKey = null;
  async function getVerifyPublicKey() {
    if (cachedPubKey) return cachedPubKey;
    const spki = b64ToBytes(PUBLIC_KEY_SPKI_B64);
    cachedPubKey = await crypto.subtle.importKey(
      'spki',
      spki.buffer,
      { name: 'ECDSA', namedCurve: 'P-256' },
      false,
      ['verify']
    );
    return cachedPubKey;
  }

  async function verifyAdminEcdsaBytes(payloadBytes, derSigBytes) {
    try {
      const raw64 = derToP1363(derSigBytes);
      if (!raw64) return false;
      const key = await getVerifyPublicKey();
      return await crypto.subtle.verify(
        { name: 'ECDSA', hash: 'SHA-256' },
        key,
        raw64,
        payloadBytes
      );
    } catch (_) {
      return false;
    }
  }

  async function sha256Hex(str) {
    const digest = await crypto.subtle.digest('SHA-256', utf8ToBytes(str));
    return bytesToHex(new Uint8Array(digest));
  }

  async function computeAnchorHmac(rec) {
    const salt = deobfuscate(OBF_SALT);
    const keyMat = await crypto.subtle.digest('SHA-256', utf8ToBytes('MinNote_MobTrialSign_v2|' + salt + '|' + rec.mid));
    const hmacKey = await crypto.subtle.importKey('raw', keyMat, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
    const redeemed = Array.isArray(rec.redeemedGiftIds) ? rec.redeemedGiftIds.slice().sort().join(',') : '';
    const msg = [
      'MNMOB2',
      rec.v,
      rec.mid,
      rec.startedMs,
      rec.expiresMs,
      rec.lastSeenMs,
      rec.tampered ? 1 : 0,
      rec.isGift ? 1 : 0,
      rec.giftGrantedMs || 0,
      rec.giftLabel || '',
      redeemed,
      rec.giftProofToken || ''
    ].join('|');
    const sig = await crypto.subtle.sign('HMAC', hmacKey, utf8ToBytes(msg));
    return bytesToHex(new Uint8Array(sig));
  }

  // ---- IndexedDB + Capacitor Filesystem multi-anchor storage ----
  let idbPromise = null;
  function openIdb() {
    if (idbPromise) return idbPromise;
    idbPromise = new Promise(function (resolve) {
      try {
        const req = indexedDB.open(IDB_NAME, 1);
        req.onupgradeneeded = function () {
          if (!req.result.objectStoreNames.contains(IDB_STORE)) {
            req.result.createObjectStore(IDB_STORE);
          }
        };
        req.onsuccess = function () { resolve(req.result); };
        req.onerror = function () { resolve(null); };
      } catch (_) {
        resolve(null);
      }
    });
    return idbPromise;
  }

  async function idbGet(key) {
    const db = await openIdb();
    if (!db) return null;
    return new Promise(function (resolve) {
      try {
        const tx = db.transaction(IDB_STORE, 'readonly');
        const req = tx.objectStore(IDB_STORE).get(key);
        req.onsuccess = function () { resolve(req.result == null ? null : String(req.result)); };
        req.onerror = function () { resolve(null); };
      } catch (_) {
        resolve(null);
      }
    });
  }

  async function idbSet(key, val) {
    const db = await openIdb();
    if (!db) return;
    return new Promise(function (resolve) {
      try {
        const tx = db.transaction(IDB_STORE, 'readwrite');
        tx.objectStore(IDB_STORE).put(String(val), key);
        tx.oncomplete = function () { resolve(); };
        tx.onerror = function () { resolve(); };
      } catch (_) {
        resolve();
      }
    });
  }

  async function fsReadText(path) {
    if (!isCapacitorNative()) return null;
    const fsPlugin = getCapPlugin('Filesystem');
    if (!fsPlugin || typeof fsPlugin.readFile !== 'function') return null;
    try {
      const res = await fsPlugin.readFile({ path: path, directory: 'DATA', encoding: 'utf8' });
      return (res && typeof res.data === 'string') ? res.data : null;
    } catch (_) {
      return null;
    }
  }

  async function fsWriteText(path, text) {
    if (!isCapacitorNative()) return;
    const fsPlugin = getCapPlugin('Filesystem');
    if (!fsPlugin || typeof fsPlugin.writeFile !== 'function') return;
    try {
      await fsPlugin.writeFile({ path: path, data: String(text), directory: 'DATA', encoding: 'utf8', recursive: true });
    } catch (_) {}
  }

  // ---- Monotonic Clock High-Water Mark (HWM) across LS + IDB + Capacitor FS ----
  async function readClockHwmMs() {
    let best = 0;
    const consider = function (raw) {
      const n = Number(raw);
      if (Number.isFinite(n) && n > best) best = n;
    };
    try { consider(localStorage.getItem(LS_HWM_KEY)); } catch (_) {}
    consider(await idbGet(LS_HWM_KEY));
    if (isCapacitorNative()) {
      consider(await fsReadText(FS_HWM_PATH));
    }
    return best;
  }

  async function writeClockHwmMs(ms) {
    if (!Number.isFinite(ms) || ms <= 0) return;
    const prev = await readClockHwmMs();
    if (ms <= prev) return;
    const val = String(Math.floor(ms));
    try { localStorage.setItem(LS_HWM_KEY, val); } catch (_) {}
    await idbSet(LS_HWM_KEY, val);
    if (isCapacitorNative()) {
      await fsWriteText(FS_HWM_PATH, val);
    }
  }

  // ---- Persistent Mobile Device / Machine ID (XXXX-XXXX-XXXX) ----
  let cachedMachineId = null;
  async function getOrCreateMachineId() {
    if (cachedMachineId) return cachedMachineId;
    let seed = null;

    // 1. Native Android ID / iOS IDFV via @capacitor/device
    if (isCapacitorNative()) {
      const dev = getCapPlugin('Device');
      if (dev && typeof dev.getId === 'function') {
        try {
          const res = await dev.getId();
          if (res && res.identifier) seed = 'CAP:' + String(res.identifier).trim();
        } catch (_) {}
      }
    }

    // 2. Fallback persistent seed across localStorage + IndexedDB
    if (!seed) {
      let lsSeed = null;
      try { lsSeed = localStorage.getItem(LS_MID_KEY); } catch (_) {}
      const idbSeed = await idbGet(LS_MID_KEY);
      seed = lsSeed || idbSeed;
      if (!seed) {
        const rand = new Uint8Array(16);
        crypto.getRandomValues(rand);
        seed = 'WEB:' + bytesToHex(rand);
      }
      try { localStorage.setItem(LS_MID_KEY, seed); } catch (_) {}
      await idbSet(LS_MID_KEY, seed);
    }

    const hex = await sha256Hex(seed);
    cachedMachineId = hex.slice(0, 4) + '-' + hex.slice(4, 8) + '-' + hex.slice(8, 12);
    return cachedMachineId;
  }

  // ---- Gift Trial Key Verification (exact match with GiftTrialKeyService.cs) ----
  function normalizeToken(raw) {
    return String(raw || '').replace(/\s+/g, '');
  }

  async function verifyGiftTrialToken(rawToken, currentMid, effectiveNowMs, checkDeadline) {
    const normalized = normalizeToken(rawToken);
    if (!normalized) {
      return { ok: false, error: 'Vui lòng nhập khóa tặng dùng thử (bắt đầu bằng MNTRIAL-...).' };
    }
    if (!normalized.toUpperCase().startsWith(TOKEN_PREFIX)) {
      return { ok: false, error: 'Định dạng khóa không hợp lệ. Khóa tặng dùng thử từ Admin phải bắt đầu bằng "MNTRIAL-".' };
    }
    const body = normalized.slice(TOKEN_PREFIX.length);
    const dot = body.indexOf('.');
    if (dot <= 0 || dot >= body.length - 1 || body.indexOf('.', dot + 1) >= 0) {
      return { ok: false, error: 'Khóa tặng dùng thử bị thiếu hoặc sai cấu trúc chữ ký.' };
    }
    const payloadPart = body.slice(0, dot);
    const sigPart = body.slice(dot + 1);
    let payloadBytes, sigBytes;
    try {
      payloadBytes = b64UrlToBytes(payloadPart);
      sigBytes = b64UrlToBytes(sigPart);
    } catch (_) {
      return { ok: false, error: 'Khóa tặng dùng thử chứa ký tự mã hóa không hợp lệ.' };
    }

    const sigValid = await verifyAdminEcdsaBytes(payloadBytes, sigBytes);
    if (!sigValid) {
      return { ok: false, error: 'Chữ ký số Admin không hợp lệ hoặc khóa đã bị chỉnh sửa.' };
    }

    let parsed;
    try {
      parsed = JSON.parse(bytesToUtf8(payloadBytes));
    } catch (_) {
      return { ok: false, error: 'Nội dung khóa tặng dùng thử bị lỗi định dạng.' };
    }

    if (!parsed || parsed.v !== 1 || String(parsed.kind || '').toLowerCase() !== 'gift_trial') {
      return { ok: false, error: 'Loại khóa không được hỗ trợ cho MinNote.' };
    }
    const codeId = String(parsed.id || '').trim();
    const hours = Number(parsed.hours || 0);
    if (!codeId || codeId.length > 64 || !Number.isFinite(hours) || hours < 1 || hours > 365 * 24) {
      return { ok: false, error: 'Thông số mã định danh hoặc thời lượng trong khóa không hợp lệ.' };
    }

    const targetMid = String(parsed.mid || '*').trim();
    if (targetMid && targetMid !== '*' && targetMid.toUpperCase() !== String(currentMid || '').toUpperCase()) {
      return { ok: false, error: 'Khóa này chỉ cấp riêng cho Mã máy ' + targetMid + ', không dùng được cho máy này (' + currentMid + ').' };
    }

    if (checkDeadline && parsed.redeem_before) {
      const deadlineMs = Date.parse(String(parsed.redeem_before));
      if (!Number.isFinite(deadlineMs)) {
        return { ok: false, error: 'Hạn chót kích hoạt trong khóa không hợp lệ.' };
      }
      if (effectiveNowMs > deadlineMs) {
        return { ok: false, error: 'Khóa tặng dùng thử này đã quá hạn kích hoạt (' + formatLocalDateTime(deadlineMs) + ').' };
      }
    }

    return {
      ok: true,
      normalizedToken: TOKEN_PREFIX + payloadPart + '.' + sigPart,
      payload: {
        codeId: codeId,
        machineId: targetMid || '*',
        hours: Math.floor(hours),
        label: String(parsed.label || (hours % 24 === 0 ? ('Quà tặng dùng thử ' + (hours / 24) + ' ngày') : ('Quà tặng dùng thử ' + hours + ' giờ'))).trim(),
        features: Array.isArray(parsed.features) && parsed.features.length ? parsed.features : ['whiteboard', 'mindmap', 'tikz', 'bank']
      }
    };
  }

  // ---- Anchor Read / Decode / Persist ----
  async function readAllTrialAnchors() {
    const rawList = [];
    try {
      const ls = localStorage.getItem(LS_TRIAL_KEY);
      if (ls !== null) rawList.push(ls);
    } catch (_) {}
    const idb = await idbGet(LS_TRIAL_KEY);
    if (idb !== null) rawList.push(idb);
    if (isCapacitorNative()) {
      const fsVal = await fsReadText(FS_TRIAL_PATH);
      if (fsVal !== null) rawList.push(fsVal);
    }
    return rawList;
  }

  async function writeAllTrialAnchors(rec) {
    const serialized = JSON.stringify(rec);
    try { localStorage.setItem(LS_TRIAL_KEY, serialized); } catch (_) {}
    await idbSet(LS_TRIAL_KEY, serialized);
    if (isCapacitorNative()) {
      await fsWriteText(FS_TRIAL_PATH, serialized);
    }
  }

  async function tryDecodeTrialAnchor(rawStr, mid) {
    try {
      const rec = JSON.parse(rawStr);
      if (!rec || rec.v !== 2 || String(rec.mid || '').toUpperCase() !== mid.toUpperCase()) return null;
      if (!Number.isFinite(rec.startedMs) || !Number.isFinite(rec.expiresMs) || !Number.isFinite(rec.lastSeenMs)) return null;
      if (rec.expiresMs <= rec.startedMs) return null;

      const expectedSig = await computeAnchorHmac(rec);
      if (String(rec.sig || '').toUpperCase() !== expectedSig.toUpperCase()) return null;

      if (rec.isGift) {
        // Fail-closed: MUST hold valid Admin ECDSA P-256 proof token
        if (!rec.giftProofToken) return null;
        const verified = await verifyGiftTrialToken(rec.giftProofToken, mid, rec.giftGrantedMs || rec.startedMs, false);
        if (!verified.ok) return null;
        const maxExp = (rec.giftGrantedMs || rec.startedMs) + verified.payload.hours * 3600000 + 60000;
        if (rec.expiresMs > maxExp) return null;
      } else {
        if (rec.expiresMs - rec.startedMs > TRIAL_DURATION_MS + 60000) return null;
      }
      return rec;
    } catch (_) {
      return null;
    }
  }

  // ---- Signed Cloud License (Supabase get_license RPC + ECDSA P-256 verification) ----
  function parseExpiryDateUtcMs(expiryStr) {
    const s = String(expiryStr || '').trim();
    if (!s || !/^\d/.test(s)) return null; // "Vĩnh viễn", etc.
    const isoMatch = /^(\d{4})[-/](\d{2})[-/](\d{2})/.exec(s);
    if (isoMatch) {
      return Date.UTC(Number(isoMatch[1]), Number(isoMatch[2]) - 1, Number(isoMatch[3]), 23, 59, 59, 999);
    }
    const dmyMatch = /^(\d{2})[-/](\d{2})[-/](\d{4})/.exec(s);
    if (dmyMatch) {
      return Date.UTC(Number(dmyMatch[3]), Number(dmyMatch[2]) - 1, Number(dmyMatch[1]), 23, 59, 59, 999);
    }
    const parsed = Date.parse(s);
    return Number.isFinite(parsed) ? parsed : 0; // fail-closed
  }

  async function verifySignedCloudLicense(signedPayloadB64, signatureB64, mid, nowMs) {
    if (!signedPayloadB64 || !signatureB64) return null;
    try {
      const payloadBytes = b64ToBytes(signedPayloadB64);
      const sigBytes = b64ToBytes(signatureB64);
      const ok = await verifyAdminEcdsaBytes(payloadBytes, sigBytes);
      if (!ok) return null;
      const row = JSON.parse(bytesToUtf8(payloadBytes));
      if (!row || String(row.machine_id || '').toUpperCase() !== mid.toUpperCase()) return null;

      const status = String(row.status || 'unregistered').toLowerCase();
      const tier = String(row.tier || 'basic').toUpperCase();
      const expiry = String(row.expiry || '').trim() || 'Vĩnh viễn';
      const name = String(row.name || 'Khách hàng').trim();
      const trialExpIso = String(row.trial_expires_utc || '').trim();
      const leaseExpIso = String(row.lease_exp || '').trim();
      const signedAtIso = String(row.signed_at || '').trim();
      const trialExpMs = trialExpIso ? Date.parse(trialExpIso) : null;
      const leaseExpMs = leaseExpIso ? Date.parse(leaseExpIso) : null;
      const expMs = (trialExpMs !== null && Number.isFinite(trialExpMs)) ? trialExpMs : parseExpiryDateUtcMs(expiry);
      const expired = (expMs !== null && nowMs >= expMs) || (leaseExpMs !== null && Number.isFinite(leaseExpMs) && nowMs >= leaseExpMs);
      const isOnlineActive = (status === 'active' || status === 'trial') && !expired;

      let features = Array.isArray(row.features) ? row.features.map(function (f) { return String(f).toLowerCase(); }) : [];
      const hasWhiteboard =
        tier === 'ULTRA' || tier === 'VIP' || tier === 'PREMIUM' || tier === 'MINNOTE' || tier === 'TRIAL' ||
        features.includes('whiteboard') || features.includes('minnote') || features.includes('all');

      return {
        isCloudSigned: true,
        isActive: isOnlineActive && hasWhiteboard,
        isExpired: expired,
        isRevoked: status === 'revoked',
        status: status,
        tier: tier,
        name: name,
        rawExpiry: expiry,
        expiry: trialExpMs ? ('Đến ' + formatLocalDateTime(trialExpMs)) : expiry,
        expiresMs: (expMs !== null && Number.isFinite(expMs)) ? expMs : null,
        leaseExpMs: (leaseExpMs !== null && Number.isFinite(leaseExpMs)) ? leaseExpMs : null,
        expiresUtc: trialExpIso || leaseExpIso || null,
        signedAt: signedAtIso,
        features: features,
        kb: (row.kb && typeof row.kb === 'object') ? row.kb : null,
        signedPayload: signedPayloadB64,
        signature: signatureB64
      };
    } catch (_) {
      return null;
    }
  }

  async function saveCachedCloudLicense(signedPayload, signature, checkedAtMs) {
    const raw = JSON.stringify({ signedPayload: signedPayload, signature: signature, checkedAtMs: checkedAtMs });
    try { localStorage.setItem(LS_LICENSE_KEY, raw); } catch (_) {}
    await idbSet(LS_LICENSE_KEY, raw);
    if (isCapacitorNative()) await fsWriteText(FS_LIC_PATH, raw);
  }

  async function loadCachedCloudLicense(mid, effectiveNowMs) {
    const candidates = [];
    try {
      const ls = localStorage.getItem(LS_LICENSE_KEY);
      if (ls) candidates.push(ls);
    } catch (_) {}
    const idb = await idbGet(LS_LICENSE_KEY);
    if (idb) candidates.push(idb);
    if (isCapacitorNative()) {
      const fsVal = await fsReadText(FS_LIC_PATH);
      if (fsVal) candidates.push(fsVal);
    }
    let expiredCandidate = null;
    for (let i = 0; i < candidates.length; i++) {
      try {
        const obj = JSON.parse(candidates[i]);
        const verified = await verifySignedCloudLicense(obj.signedPayload, obj.signature, mid, effectiveNowMs);
        if (!verified) continue;
        // Time-limited licenses require online sync within 14 days (same as Windows)
        const hasTimeLimit = verified.expiresMs !== null || verified.leaseExpMs !== null;
        if (hasTimeLimit && (!obj.checkedAtMs || (effectiveNowMs - obj.checkedAtMs) > 14 * 86400000)) {
          if (!verified.isActive) expiredCandidate = expiredCandidate || verified;
          continue;
        }
        if (verified.isActive) return verified;
        expiredCandidate = expiredCandidate || verified;
      } catch (_) {}
    }
    return expiredCandidate;
  }

  async function fetchCloudLicense(mid) {
    const baseUrl = deobfuscate(OBF_URL).replace(/\/+$/, '');
    const anonKey = deobfuscate(OBF_KEY);
    const controller = new AbortController();
    const timer = setTimeout(function () { controller.abort(); }, 7000);
    try {
      const resp = await fetch(baseUrl + '/rest/v1/rpc/get_license', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'apikey': anonKey,
          'Authorization': 'Bearer ' + anonKey
        },
        body: JSON.stringify({ p_machine_id: mid }),
        signal: controller.signal
      });
      clearTimeout(timer);
      if (!resp.ok) return { reachable: false };
      const dateHeader = resp.headers.get('date');
      const serverMs = dateHeader ? Date.parse(dateHeader) : null;
      const data = await resp.json();
      if (!data || typeof data !== 'object' || Array.isArray(data)) {
        return { reachable: true, found: false, serverMs: Number.isFinite(serverMs) ? serverMs : null };
      }
      return {
        reachable: true,
        found: true,
        signedPayload: String(data.signed_payload || ''),
        signature: String(data.signature || ''),
        serverMs: Number.isFinite(serverMs) ? serverMs : null
      };
    } catch (_) {
      clearTimeout(timer);
      return { reachable: false };
    }
  }

  async function callSupabaseEdge(functionName, bodyObj) {
    const baseUrl = deobfuscate(OBF_URL).replace(/\/+$/, '');
    const anonKey = deobfuscate(OBF_KEY);
    const controller = new AbortController();
    const timer = setTimeout(function () { controller.abort(); }, EDGE_TIMEOUT_MS);
    try {
      const resp = await fetch(baseUrl + '/functions/v1/' + functionName, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'apikey': anonKey,
          'Authorization': 'Bearer ' + anonKey
        },
        body: JSON.stringify(bodyObj || {}),
        signal: controller.signal
      });
      clearTimeout(timer);
      const dateHeader = resp.headers.get('date');
      const serverMs = dateHeader ? Date.parse(dateHeader) : null;
      const data = await resp.json().catch(function () { return {}; });
      return {
        reachable: true,
        ok: resp.ok && !!data.ok,
        statusCode: resp.status,
        status: String(data.status || ''),
        signedPayload: String(data.signed_payload || ''),
        signature: String(data.signature || ''),
        message: String(data.message || data.error || ''),
        serverMs: Number.isFinite(serverMs) ? serverMs : null
      };
    } catch (_) {
      clearTimeout(timer);
      return { reachable: false, ok: false, statusCode: 0, status: 'unreachable', signedPayload: '', signature: '', message: '', serverMs: null };
    }
  }

  async function syncVaultCapabilityFromCloud(cloudLic, mid) {
    if (!window.MinNoteVault) return;
    if (!cloudLic || !cloudLic.isActive) {
      if (typeof window.MinNoteVault.clearCapabilitySession === 'function') {
        window.MinNoteVault.clearCapabilitySession();
      }
      return;
    }
    let featureKeys = {};
    if (cloudLic.kb && typeof window.MinNoteVault.unwrapKeyBundle === 'function') {
      featureKeys = await window.MinNoteVault.unwrapKeyBundle(cloudLic.kb, mid, cloudLic.signedAt || '');
    }
    const feats = Array.isArray(cloudLic.features) && cloudLic.features.length
      ? cloudLic.features.slice()
      : ['whiteboard', 'tikz', 'mindmap', 'bank'];
    if (cloudLic.tier === 'ULTRA' || cloudLic.tier === 'VIP' || cloudLic.tier === 'PREMIUM' || cloudLic.tier === 'TRIAL') {
      feats.push('all', 'whiteboard', 'tikz', 'mindmap', 'bank');
    }
    if (typeof window.MinNoteVault.setCapabilitySession === 'function') {
      window.MinNoteVault.setCapabilitySession({
        active: true,
        locked: false,
        source: cloudLic.status === 'trial' ? 'supabase_trial' : 'supabase_signed',
        features: feats,
        featureKeys: featureKeys,
        expiresUtc: cloudLic.expiresUtc || null
      });
    }
  }

  async function syncVaultCapabilityFromGift(giftToken, mid, expiresMs) {
    if (!window.MinNoteVault) return;
    if (!giftToken) {
      if (typeof window.MinNoteVault.clearCapabilitySession === 'function') {
        window.MinNoteVault.clearCapabilitySession();
      }
      return;
    }
    const verified = await verifyGiftTrialToken(giftToken, mid, getNowMs(), false);
    if (!verified || !verified.ok || !verified.payload) {
      if (typeof window.MinNoteVault.clearCapabilitySession === 'function') {
        window.MinNoteVault.clearCapabilitySession();
      }
      return;
    }
    const p = verified.payload;
    const bindId = (!p.mid || p.mid === '*') ? String(p.id || '') : mid;
    let featureKeys = {};
    if (p.kb && typeof window.MinNoteVault.unwrapKeyBundle === 'function') {
      featureKeys = await window.MinNoteVault.unwrapKeyBundle(p.kb, bindId, p.issued_at || '');
    }
    if (typeof window.MinNoteVault.setCapabilitySession === 'function') {
      window.MinNoteVault.setCapabilitySession({
        active: true,
        locked: false,
        source: 'admin_gift_trial',
        features: Array.isArray(p.features) && p.features.length ? p.features : ['whiteboard', 'tikz', 'mindmap', 'bank'],
        featureKeys: featureKeys,
        expiresUtc: expiresMs ? new Date(expiresMs).toISOString() : null
      });
    }
  }

  // ---- Core Evaluation Engine ----
  async function evaluateTrial(mid, allowStartNew, serverMs) {
    const localNowMs = getNowMs();
    let effectiveNowMs = localNowMs;
    if (Number.isFinite(serverMs) && serverMs > effectiveNowMs) effectiveNowMs = serverMs;

    const rawBlobs = await readAllTrialAnchors();
    const validRecords = [];
    let anyCorrupted = false;

    for (let i = 0; i < rawBlobs.length; i++) {
      const dec = await tryDecodeTrialAnchor(rawBlobs[i], mid);
      if (dec) validRecords.push(dec);
      else anyCorrupted = true;
    }

    if (anyCorrupted) {
      if (validRecords.length > 0) {
        const merged = {
          v: 2,
          mid: mid,
          startedMs: Math.min.apply(null, validRecords.map(function (r) { return r.startedMs; })),
          expiresMs: Math.min.apply(null, validRecords.map(function (r) { return r.expiresMs; })),
          lastSeenMs: Math.max(effectiveNowMs, Math.max.apply(null, validRecords.map(function (r) { return r.lastSeenMs; }))),
          tampered: true,
          isGift: false,
          giftGrantedMs: 0,
          giftLabel: '',
          giftProofToken: '',
          redeemedGiftIds: Array.from(new Set(validRecords.reduce(function (acc, r) { return acc.concat(r.redeemedGiftIds || []); }, [])))
        };
        merged.sig = await computeAnchorHmac(merged);
        await writeAllTrialAnchors(merged);
      }
      return {
        exists: true,
        isActive: false,
        isTampered: true,
        isGift: false,
        giftLabel: '',
        startedMs: localNowMs,
        expiresMs: localNowMs,
        effectiveNowMs: effectiveNowMs
      };
    }

    if (validRecords.length > 0) {
      let earliestStart = Infinity;
      let strictestPlainExp = Infinity;
      let highestSeen = -Infinity;
      let anyTampered = false;
      const redeemedSet = new Set();
      let latestGift = null;

      for (let i = 0; i < validRecords.length; i++) {
        const r = validRecords[i];
        if (r.startedMs < earliestStart) earliestStart = r.startedMs;
        if (!r.isGift && r.expiresMs < strictestPlainExp) strictestPlainExp = r.expiresMs;
        if (r.lastSeenMs > highestSeen) highestSeen = r.lastSeenMs;
        if (r.tampered) anyTampered = true;
        if (Array.isArray(r.redeemedGiftIds)) {
          r.redeemedGiftIds.forEach(function (gid) { if (gid) redeemedSet.add(String(gid).toUpperCase()); });
        }
        if (r.isGift && r.giftProofToken) {
          if (!latestGift || (r.giftGrantedMs || 0) > (latestGift.giftGrantedMs || 0) ||
              ((r.giftGrantedMs || 0) === (latestGift.giftGrantedMs || 0) && r.expiresMs > latestGift.expiresMs)) {
            latestGift = r;
          }
        }
      }

      const expiresMs = latestGift
        ? latestGift.expiresMs
        : Math.min(strictestPlainExp === Infinity ? earliestStart + TRIAL_DURATION_MS : strictestPlainExp, earliestStart + TRIAL_DURATION_MS);

      if (highestSeen > effectiveNowMs) effectiveNowMs = highestSeen;

      const expiredNaturally = effectiveNowMs >= expiresMs;
      const clockRollback =
        localNowMs < highestSeen - 15 * 60 * 1000 ||
        localNowMs < earliestStart - 5 * 60 * 1000 ||
        (Number.isFinite(serverMs) && localNowMs < serverMs - 2 * 3600 * 1000);

      const tampered = anyTampered || (!expiredNaturally && clockRollback);
      const nextSeenMs = Math.max(effectiveNowMs, highestSeen);

      const updated = {
        v: 2,
        mid: mid,
        startedMs: earliestStart,
        expiresMs: expiresMs,
        lastSeenMs: nextSeenMs,
        tampered: tampered,
        isGift: !!latestGift,
        giftGrantedMs: latestGift ? (latestGift.giftGrantedMs || earliestStart) : 0,
        giftLabel: latestGift ? (latestGift.giftLabel || '') : '',
        giftProofToken: latestGift ? (latestGift.giftProofToken || '') : '',
        redeemedGiftIds: Array.from(redeemedSet).sort()
      };
      updated.sig = await computeAnchorHmac(updated);

      const expectedAnchors = isCapacitorNative() ? 3 : 2;
      if (rawBlobs.length < expectedAnchors || tampered !== anyTampered || nextSeenMs > highestSeen + 30000) {
        await writeAllTrialAnchors(updated);
      }

      return {
        exists: true,
        isActive: !tampered && effectiveNowMs < expiresMs,
        isTampered: tampered,
        isGift: !!latestGift,
        giftLabel: updated.giftLabel,
        giftProofToken: updated.giftProofToken || '',
        startedMs: earliestStart,
        expiresMs: expiresMs,
        effectiveNowMs: effectiveNowMs
      };
    }

    if (!allowStartNew) {
      return { exists: false, isActive: false, isTampered: false, isGift: false, giftLabel: '', startedMs: localNowMs, expiresMs: localNowMs, effectiveNowMs: effectiveNowMs };
    }

    const startMs = Number.isFinite(serverMs) ? serverMs : localNowMs;
    const expMs = startMs + TRIAL_DURATION_MS;
    const fresh = {
      v: 2,
      mid: mid,
      startedMs: startMs,
      expiresMs: expMs,
      lastSeenMs: startMs,
      tampered: false,
      isGift: false,
      giftGrantedMs: 0,
      giftLabel: '',
      giftProofToken: '',
      redeemedGiftIds: []
    };
    fresh.sig = await computeAnchorHmac(fresh);
    await writeAllTrialAnchors(fresh);

    return {
      exists: true,
      isActive: true,
      justStarted: true,
      isTampered: false,
      isGift: false,
      giftLabel: '',
      startedMs: startMs,
      expiresMs: expMs,
      effectiveNowMs: startMs
    };
  }

  async function redeemGiftKeyOnMobile(rawToken) {
    const mid = await getOrCreateMachineId();
    const localNowMs = getNowMs();
    const rawBlobs = await readAllTrialAnchors();
    const validRecords = [];
    for (let i = 0; i < rawBlobs.length; i++) {
      const dec = await tryDecodeTrialAnchor(rawBlobs[i], mid);
      if (dec) validRecords.push(dec);
      else {
        return { ok: false, message: 'Phát hiện dữ liệu dùng thử bị chỉnh sửa. Vui lòng liên hệ Admin để kích hoạt bản quyền.' };
      }
    }

    const highestSeen = validRecords.length ? Math.max.apply(null, validRecords.map(function (r) { return r.lastSeenMs; })) : localNowMs;
    if (localNowMs < highestSeen - 15 * 60 * 1000) {
      return { ok: false, message: 'Phát hiện đồng hồ thiết bị bị chỉnh lùi. Vui lòng bật cập nhật ngày giờ tự động rồi thử lại.' };
    }

    const effectiveNowMs = Math.max(localNowMs, highestSeen);
    const verified = await verifyGiftTrialToken(rawToken, mid, effectiveNowMs, true);
    if (!verified.ok) {
      return { ok: false, message: verified.error };
    }

    const redeemedSet = new Set();
    let anyTampered = false;
    let earliestStart = effectiveNowMs;
    let currentExp = 0;
    for (let i = 0; i < validRecords.length; i++) {
      const r = validRecords[i];
      if (r.tampered) anyTampered = true;
      if (r.startedMs < earliestStart) earliestStart = r.startedMs;
      if (r.expiresMs > currentExp) currentExp = r.expiresMs;
      if (Array.isArray(r.redeemedGiftIds)) {
        r.redeemedGiftIds.forEach(function (g) { if (g) redeemedSet.add(String(g).toUpperCase()); });
      }
    }

    const codeKey = verified.payload.codeId.toUpperCase();
    if (redeemedSet.has(codeKey)) {
      return { ok: false, message: 'Khóa tặng dùng thử (' + verified.payload.codeId + ') đã được sử dụng trên thiết bị này.' };
    }

    const grantBaseMs = (!anyTampered && currentExp > effectiveNowMs) ? currentExp : effectiveNowMs;
    const newExpiresMs = grantBaseMs + verified.payload.hours * 3600000;
    redeemedSet.add(codeKey);

    const updated = {
      v: 2,
      mid: mid,
      startedMs: Math.min(earliestStart, effectiveNowMs),
      expiresMs: newExpiresMs,
      lastSeenMs: effectiveNowMs,
      tampered: false,
      isGift: true,
      giftGrantedMs: grantBaseMs,
      giftLabel: verified.payload.label,
      giftProofToken: verified.normalizedToken,
      redeemedGiftIds: Array.from(redeemedSet).sort()
    };
    updated.sig = await computeAnchorHmac(updated);
    await writeAllTrialAnchors(updated);

    await refreshLicenseState(false);
    return {
      ok: true,
      message: 'Đã kích hoạt thành công "' + verified.payload.label + '" (hết hạn lúc ' + formatLocalDateTime(newExpiresMs) + ').'
    };
  }

  // ---- Formatting ----
  function formatLocalDateTime(ms) {
    const d = new Date(ms);
    const pad = function (n) { return String(n).padStart(2, '0'); };
    return pad(d.getHours()) + ':' + pad(d.getMinutes()) + ' ' + pad(d.getDate()) + '/' + pad(d.getMonth() + 1) + '/' + d.getFullYear();
  }

  function formatRemaining(expiresMs, nowMs) {
    const remMs = expiresMs - nowMs;
    if (remMs <= 0) return 'Hết hạn';
    const totalMins = Math.max(1, Math.ceil(remMs / 60000));
    const totalHours = Math.floor(totalMins / 60);
    const mins = totalMins % 60;
    if (totalHours >= 24) {
      const days = Math.floor(totalHours / 24);
      const remH = totalHours % 24;
      return remH > 0 ? (days + 'n ' + remH + 'g') : (days + ' ngày');
    }
    return totalHours > 0 ? (totalHours + 'g ' + String(mins).padStart(2, '0') + 'p') : (mins + ' phút');
  }

  // ---- UI Rendering (Hard Lock Overlay + Status Pill + Activation Sheet) ----
  let currentState = {
    ready: false,
    allowed: false,
    locked: false,
    machineId: '',
    mode: 'checking', // 'cloud' | 'trial' | 'gift' | 'locked'
    title: '',
    reason: '',
    badgeText: '',
    expiryText: '',
    expiresMs: null
  };
  let guardObserver = null;
  let expiryTimerId = 0;
  let pendingDomApply = false;
  let inputGuardInstalled = false;
  let lastCloudCap = null;
  let lastGiftCap = null;
  let pendingUpdateInfo = null;

  function clearExpiryTimer() {
    if (expiryTimerId) {
      clearTimeout(expiryTimerId);
      expiryTimerId = 0;
    }
  }

  function scheduleExpiryTimer(targetMs, refNowMs) {
    clearExpiryTimer();
    if (!Number.isFinite(targetMs) || !Number.isFinite(refNowMs)) return;
    const delayMs = targetMs - refNowMs + 500;
    if (delayMs <= 0) return;
    const capped = Math.min(2147483647, Math.max(500, Math.floor(delayMs)));
    expiryTimerId = setTimeout(function () {
      expiryTimerId = 0;
      refreshLicenseState(true);
    }, capped);
  }

  function installInputLockGuards() {
    if (inputGuardInstalled || typeof document === 'undefined' || !document.addEventListener) return;
    inputGuardInstalled = true;
    const blockIfLocked = function (e) {
      if (!currentState.locked) return;
      const target = e && e.target;
      if (target && typeof target.closest === 'function') {
        if (target.closest('#mn-mobile-lock-overlay') || target.closest('#mn-mobile-upd-sheet')) {
          return;
        }
      }
      if (e && typeof e.preventDefault === 'function') e.preventDefault();
      if (e && typeof e.stopImmediatePropagation === 'function') e.stopImmediatePropagation();
    };
    ['pointerdown', 'touchstart', 'mousedown', 'keydown'].forEach(function (evtName) {
      document.addEventListener(evtName, blockIfLocked, true);
    });
  }

  function syncLockUpdateBanner(ov) {
    const targetOv = ov || document.getElementById('mn-mobile-lock-overlay');
    if (!targetOv) return;
    const updBtn = targetOv.querySelector('#mn-mob-lock-upd-btn');
    if (!updBtn) return;
    if (pendingUpdateInfo && pendingUpdateInfo.hasUpdate && pendingUpdateInfo.remoteVersion) {
      updBtn.textContent = 'Cập nhật ngay lên v' + pendingUpdateInfo.remoteVersion;
      updBtn.classList.add('is-visible');
    } else {
      updBtn.classList.remove('is-visible');
    }
  }

  function copyTextSafe(text) {
    if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
      navigator.clipboard.writeText(text).catch(function () {});
    }
    if (window.__minnoteMobilePlatform && typeof window.__minnoteMobilePlatform.notifyToast === 'function') {
      window.__minnoteMobilePlatform.notifyToast('Đã sao chép Mã thiết bị: ' + text);
    }
  }

  function ensureLockOverlay() {
    let ov = document.getElementById('mn-mobile-lock-overlay');
    if (ov) return ov;
    ov = document.createElement('div');
    ov.id = 'mn-mobile-lock-overlay';
    ov.className = 'mn-mob-lock-overlay';
    ov.setAttribute('role', 'dialog');
    ov.setAttribute('aria-modal', 'true');
    ov.innerHTML = [
      '<div class="mn-mob-lock-card">',
      '  <div class="mn-mob-lock-icon" aria-hidden="true">',
      '    <svg width="36" height="36" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">',
      '      <rect x="4" y="11" width="16" height="10" rx="2"></rect>',
      '      <path d="M8 11V7a4 4 0 0 1 8 0v4"></path>',
      '    </svg>',
      '  </div>',
      '  <h2 class="mn-mob-lock-title" id="mn-mob-lock-title">Đã hết hạn dùng thử</h2>',
      '  <p class="mn-mob-lock-reason" id="mn-mob-lock-reason"></p>',
      '  <div class="mn-mob-lock-mid-box">',
      '    <span class="mn-mob-lock-mid-lbl">Mã thiết bị: <strong id="mn-mob-lock-mid">----</strong></span>',
      '    <button type="button" class="mn-mob-btn-sm" id="mn-mob-lock-copy">Chép</button>',
      '  </div>',
      '  <div class="mn-mob-gift-box">',
      '    <label class="mn-mob-gift-lbl" for="mn-mob-lock-gift-input">Nhập khóa tặng dùng thử từ Admin (MNTRIAL-...):</label>',
      '    <div class="mn-mob-gift-row">',
      '      <input type="text" id="mn-mob-lock-gift-input" class="mn-mob-gift-input" placeholder="Dán khóa MNTRIAL-..." autocomplete="off" spellcheck="false" />',
      '      <button type="button" class="mn-mob-btn-primary" id="mn-mob-lock-gift-btn">Kích hoạt</button>',
      '    </div>',
      '    <div class="mn-mob-gift-msg" id="mn-mob-lock-gift-msg"></div>',
      '  </div>',
      '  <div class="mn-mob-lock-actions">',
      '    <button type="button" class="mn-mob-btn-primary" id="mn-mob-lock-recheck">Kiểm tra trực tuyến</button>',
      '    <a class="mn-mob-btn-secondary" href="' + ZALO_ADMIN_URL + '" target="_blank" rel="noopener">Zalo Admin (' + ADMIN_PHONE + ')</a>',
      '  </div>',
      '  <button type="button" class="mn-mob-btn-secondary mn-mob-lock-upd-btn" id="mn-mob-lock-upd-btn">Cập nhật phiên bản mới</button>',
      '</div>'
    ].join('');

    (document.body || document.documentElement).appendChild(ov);

    ov.querySelector('#mn-mob-lock-copy').addEventListener('click', function () {
      copyTextSafe(currentState.machineId);
    });
    ov.querySelector('#mn-mob-lock-gift-btn').addEventListener('click', async function () {
      const inp = ov.querySelector('#mn-mob-lock-gift-input');
      const msgEl = ov.querySelector('#mn-mob-lock-gift-msg');
      const btn = ov.querySelector('#mn-mob-lock-gift-btn');
      btn.disabled = true;
      msgEl.textContent = 'Đang xác thực chữ ký Admin...';
      msgEl.className = 'mn-mob-gift-msg';
      const res = await redeemGiftKeyOnMobile(inp.value);
      btn.disabled = false;
      msgEl.textContent = res.message;
      msgEl.className = 'mn-mob-gift-msg ' + (res.ok ? 'is-ok' : 'is-err');
      if (res.ok) inp.value = '';
    });
    ov.querySelector('#mn-mob-lock-recheck').addEventListener('click', async function () {
      const btn = ov.querySelector('#mn-mob-lock-recheck');
      const msgEl = ov.querySelector('#mn-mob-lock-gift-msg');
      btn.disabled = true;
      btn.textContent = 'Đang kiểm tra...';
      await refreshLicenseState(true);
      btn.disabled = false;
      btn.textContent = 'Kiểm tra trực tuyến';
      if (currentState.locked) {
        msgEl.textContent = 'Máy chủ chưa ghi nhận bản quyền mới cho mã ' + currentState.machineId + '.';
        msgEl.className = 'mn-mob-gift-msg is-err';
      }
    });
    ov.querySelector('#mn-mob-lock-upd-btn').addEventListener('click', function () {
      if (window.__minnoteMobileUpdater && typeof window.__minnoteMobileUpdater.openModal === 'function') {
        window.__minnoteMobileUpdater.openModal(pendingUpdateInfo);
      }
    });
    syncLockUpdateBanner(ov);

    return ov;
  }

  function ensureLicenseSheet() {
    let sheet = document.getElementById('mn-mobile-lic-sheet');
    if (sheet) return sheet;
    sheet = document.createElement('div');
    sheet.id = 'mn-mobile-lic-sheet';
    sheet.className = 'mn-mob-lic-sheet';
    sheet.innerHTML = [
      '<div class="mn-mob-lock-card">',
      '  <div class="mn-mob-sheet-head">',
      '    <strong>Bản quyền &amp; Dùng thử MinNote</strong>',
      '    <button type="button" class="mn-mob-btn-sm" id="mn-mob-sheet-close">Đóng</button>',
      '  </div>',
      '  <p class="mn-mob-lock-reason" id="mn-mob-sheet-status"></p>',
      '  <div class="mn-mob-lock-mid-box">',
      '    <span class="mn-mob-lock-mid-lbl">Mã thiết bị: <strong id="mn-mob-sheet-mid">----</strong></span>',
      '    <button type="button" class="mn-mob-btn-sm" id="mn-mob-sheet-copy">Chép</button>',
      '  </div>',
      '  <div class="mn-mob-gift-box">',
      '    <label class="mn-mob-gift-lbl" for="mn-mob-sheet-gift-input">Nhập khóa tặng dùng thử từ Admin (MNTRIAL-...):</label>',
      '    <div class="mn-mob-gift-row">',
      '      <input type="text" id="mn-mob-sheet-gift-input" class="mn-mob-gift-input" placeholder="Dán khóa MNTRIAL-..." autocomplete="off" spellcheck="false" />',
      '      <button type="button" class="mn-mob-btn-primary" id="mn-mob-sheet-gift-btn">Kích hoạt</button>',
      '    </div>',
      '    <div class="mn-mob-gift-msg" id="mn-mob-sheet-gift-msg"></div>',
      '  </div>',
      '  <div class="mn-mob-lock-actions">',
      '    <button type="button" class="mn-mob-btn-primary" id="mn-mob-sheet-recheck">Kiểm tra trực tuyến</button>',
      '    <button type="button" class="mn-mob-btn-secondary" id="mn-mob-sheet-update">Kiểm tra cập nhật</button>',
      '    <a class="mn-mob-btn-secondary" href="' + ZALO_ADMIN_URL + '" target="_blank" rel="noopener">Zalo Admin (' + ADMIN_PHONE + ')</a>',
      '  </div>',
      '</div>'
    ].join('');
    (document.body || document.documentElement).appendChild(sheet);

    sheet.addEventListener('click', function (e) {
      if (e.target === sheet) sheet.classList.remove('is-open');
    });
    sheet.querySelector('#mn-mob-sheet-close').addEventListener('click', function () {
      sheet.classList.remove('is-open');
    });
    sheet.querySelector('#mn-mob-sheet-copy').addEventListener('click', function () {
      copyTextSafe(currentState.machineId);
    });
    sheet.querySelector('#mn-mob-sheet-gift-btn').addEventListener('click', async function () {
      const inp = sheet.querySelector('#mn-mob-sheet-gift-input');
      const msgEl = sheet.querySelector('#mn-mob-sheet-gift-msg');
      const btn = sheet.querySelector('#mn-mob-sheet-gift-btn');
      btn.disabled = true;
      const res = await redeemGiftKeyOnMobile(inp.value);
      btn.disabled = false;
      msgEl.textContent = res.message;
      msgEl.className = 'mn-mob-gift-msg ' + (res.ok ? 'is-ok' : 'is-err');
      if (res.ok) inp.value = '';
    });
    sheet.querySelector('#mn-mob-sheet-recheck').addEventListener('click', async function () {
      const btn = sheet.querySelector('#mn-mob-sheet-recheck');
      const msgEl = sheet.querySelector('#mn-mob-sheet-gift-msg');
      btn.disabled = true;
      await refreshLicenseState(true);
      btn.disabled = false;
      msgEl.textContent = currentState.reason;
      msgEl.className = 'mn-mob-gift-msg ' + (currentState.allowed ? 'is-ok' : 'is-err');
    });
    sheet.querySelector('#mn-mob-sheet-update').addEventListener('click', async function () {
      const btn = sheet.querySelector('#mn-mob-sheet-update');
      if (!window.__minnoteMobileUpdater || typeof window.__minnoteMobileUpdater.checkForUpdate !== 'function') return;
      btn.disabled = true;
      const oldText = btn.textContent;
      btn.textContent = 'Đang kiểm tra...';
      try {
        const res = await window.__minnoteMobileUpdater.checkForUpdate(true);
        if (res && res.hasUpdate) {
          sheet.classList.remove('is-open');
          window.__minnoteMobileUpdater.openModal(res);
        }
      } finally {
        btn.disabled = false;
        btn.textContent = oldText;
      }
    });
    return sheet;
  }

  function ensureLicensePill() {
    let pill = document.getElementById('mn-mobile-lic-pill');
    if (pill) return pill;
    pill = document.createElement('button');
    pill.id = 'mn-mobile-lic-pill';
    pill.type = 'button';
    pill.className = 'mn-mob-lic-pill';
    pill.title = 'Thông tin bản quyền & nhập khóa tặng dùng thử';
    pill.addEventListener('click', openLicenseModal);
    (document.body || document.documentElement).appendChild(pill);
    return pill;
  }

  function openLicenseModal() {
    if (currentState.locked) return;
    const sheet = ensureLicenseSheet();
    sheet.querySelector('#mn-mob-sheet-mid').textContent = currentState.machineId || '----';
    sheet.querySelector('#mn-mob-sheet-status').textContent = currentState.reason || '';
    sheet.classList.add('is-open');
  }

  function applyStateToDom() {
    if (!document.body) {
      if (!pendingDomApply && typeof document.addEventListener === 'function') {
        pendingDomApply = true;
        document.addEventListener('DOMContentLoaded', function () {
          pendingDomApply = false;
          applyStateToDom();
        }, { once: true });
      }
      return;
    }
    const root = document.documentElement;
    if (currentState.locked) {
      installInputLockGuards();
      root.classList.add('mn-license-locked');
      const ov = ensureLockOverlay();
      ov.querySelector('#mn-mob-lock-title').textContent = currentState.title || 'MinNote đang bị khóa';
      ov.querySelector('#mn-mob-lock-reason').textContent = currentState.reason || '';
      ov.querySelector('#mn-mob-lock-mid').textContent = currentState.machineId || '----';
      ov.classList.add('is-visible');
      ov.style.display = 'flex';
      syncLockUpdateBanner(ov);

      const pill = document.getElementById('mn-mobile-lic-pill');
      if (pill) pill.style.display = 'none';
      const sheet = document.getElementById('mn-mobile-lic-sheet');
      if (sheet) sheet.classList.remove('is-open');

      if (!guardObserver && typeof MutationObserver === 'function') {
        guardObserver = new MutationObserver(function () {
          if (!currentState.locked) return;
          if (!document.documentElement.classList.contains('mn-license-locked')) {
            document.documentElement.classList.add('mn-license-locked');
          }
          const curOv = document.getElementById('mn-mobile-lock-overlay');
          if (!curOv) {
            applyStateToDom();
          } else {
            if (!curOv.classList.contains('is-visible')) curOv.classList.add('is-visible');
            if (curOv.style.display !== 'flex') curOv.style.display = 'flex';
          }
        });
        guardObserver.observe(document.documentElement, { childList: true, subtree: true, attributes: true, attributeFilter: ['class', 'style'] });
        guardObserver.observe(ov, { attributes: true, attributeFilter: ['class', 'style'] });
      }
    } else {
      root.classList.remove('mn-license-locked');
      const ov = document.getElementById('mn-mobile-lock-overlay');
      if (ov) {
        ov.classList.remove('is-visible');
        ov.style.display = '';
      }

      const pill = ensureLicensePill();
      pill.textContent = currentState.badgeText || 'MinNote';
      pill.style.display = currentState.badgeText ? 'inline-flex' : 'none';
      pill.classList.toggle('is-paid', currentState.mode === 'cloud');

      const sheet = document.getElementById('mn-mobile-lic-sheet');
      if (sheet && sheet.classList.contains('is-open')) {
        sheet.querySelector('#mn-mob-sheet-mid').textContent = currentState.machineId || '----';
        sheet.querySelector('#mn-mob-sheet-status').textContent = currentState.reason || '';
      }
    }
  }

  function failClosedState(title, reason, mid) {
    clearExpiryTimer();
    lastCloudCap = null;
    lastGiftCap = null;
    if (window.MinNoteVault && typeof window.MinNoteVault.clearCapabilitySession === 'function') {
      window.MinNoteVault.clearCapabilitySession();
    }
    currentState = {
      ready: true,
      allowed: false,
      locked: true,
      machineId: mid || currentState.machineId || '----',
      mode: 'locked',
      title: title || 'Cần xác thực bản quyền',
      reason: reason || 'Không thể xác thực trạng thái bản quyền trên thiết bị này.',
      badgeText: 'Đã khóa',
      expiryText: 'Đã khóa'
    };
    applyStateToDom();
    return currentState;
  }

  let lastCloudSyncMs = 0;
  let refreshRunning = null;
  let refreshPending = null;
  let pendingForceOnline = false;

  // A claim can now take up to 20 s while boot() ticks every 15 s: never run two checks at once.
  // Callers during a run share ONE follow-up run, so a gift key redeemed mid-check is still applied.
  function refreshLicenseState(forceOnline) {
    if (!refreshRunning) {
      refreshRunning = refreshLicenseStateNow(!!forceOnline).finally(function () { refreshRunning = null; });
      return refreshRunning;
    }
    pendingForceOnline = pendingForceOnline || !!forceOnline;
    if (!refreshPending) {
      refreshPending = refreshRunning.catch(function () {}).then(function () {
        const force = pendingForceOnline;
        pendingForceOnline = false;
        refreshPending = null;
        return refreshLicenseState(force);
      });
    }
    return refreshPending;
  }

  async function refreshLicenseStateNow(forceOnline) {
    try {
      if (!window.crypto || !window.crypto.subtle) {
        return failClosedState(
          'Môi trường không hỗ trợ xác thực bảo mật',
          'Trình duyệt đang chạy không có WebCrypto (cần HTTPS hoặc ứng dụng MinNote chính thức). Vui lòng mở lại qua HTTPS hoặc cài ứng dụng MinNote.',
          currentState.machineId
        );
      }

      const mid = await getOrCreateMachineId();
      const nowMs = getNowMs();
      const prevHwm = await readClockHwmMs();
      let clockRolledBack = prevHwm > 0 && nowMs < prevHwm - 10 * 60 * 1000;
      let effectiveNowMs = Math.max(nowMs, prevHwm);
      await writeClockHwmMs(effectiveNowMs);
      let serverMs = null;

      // 1. Check cached signed Cloud license first (instant offline unlock for valid non-expired users)
      let cloudLic = await loadCachedCloudLicense(mid, effectiveNowMs);

      // 2. Sync online with Supabase when forced, near/past trial expiry, clock rollback, or every 10 minutes
      let cloudReachable = false;
      let cloudFound = false;
      const isNearOrPastTrialExpiry = !!(
        cloudLic &&
        cloudLic.status === 'trial' &&
        (
          !cloudLic.isActive ||
          (cloudLic.expiresMs !== null && effectiveNowMs >= cloudLic.expiresMs - 5 * 60 * 1000)
        )
      );
      const shouldSyncCloud =
        !!forceOnline ||
        !cloudLic ||
        !cloudLic.isActive ||
        isNearOrPastTrialExpiry ||
        clockRolledBack ||
        (effectiveNowMs - lastCloudSyncMs > CLOUD_SYNC_INTERVAL_MS);

      if (shouldSyncCloud) {
        lastCloudSyncMs = effectiveNowMs;
        const rpc = await fetchCloudLicense(mid);
        if (rpc.reachable) {
          cloudReachable = true;
          cloudFound = !!rpc.found;
          serverMs = rpc.serverMs;
          if (Number.isFinite(serverMs)) {
            if (nowMs < serverMs - 2 * 3600 * 1000) clockRolledBack = true;
            if (serverMs > effectiveNowMs) {
              effectiveNowMs = serverMs;
              await writeClockHwmMs(effectiveNowMs);
            }
          }
          if (rpc.found && rpc.signedPayload && rpc.signature) {
            let verified = await verifySignedCloudLicense(rpc.signedPayload, rpc.signature, mid, effectiveNowMs);
            if (verified && verified.isActive && !verified.kb) {
              const lease = await callSupabaseEdge('refresh-capability-lease', { machine_id: mid });
              if (lease.reachable && lease.ok && lease.signedPayload && lease.signature) {
                const upgraded = await verifySignedCloudLicense(lease.signedPayload, lease.signature, mid, lease.serverMs || effectiveNowMs);
                if (upgraded && upgraded.kb) {
                  verified = upgraded;
                  await saveCachedCloudLicense(lease.signedPayload, lease.signature, lease.serverMs || effectiveNowMs);
                }
              }
            }
            if (verified) {
              cloudLic = verified;
              await saveCachedCloudLicense(verified.signedPayload, verified.signature, effectiveNowMs);
            }
          } else if (cloudLic) {
            // Re-verify cached cloudLic against updated effectiveNowMs (e.g. from serverMs)
            cloudLic = await verifySignedCloudLicense(cloudLic.signedPayload, cloudLic.signature, mid, effectiveNowMs) || cloudLic;
          }
        }
      }

      if (cloudLic && cloudLic.isCloudSigned) {
        if (cloudLic.isActive) {
          if (cloudLic.status === 'trial' && clockRolledBack && !cloudReachable) {
            clearExpiryTimer();
            return failClosedState(
              'Phát hiện đồng hồ hệ thống không hợp lệ',
              'Đồng hồ thiết bị bị chỉnh lùi khi ngoại tuyến. Vui lòng bật cập nhật ngày giờ tự động hoặc kết nối mạng để xác thực lại gói dùng thử.',
              mid
            );
          }
          lastCloudCap = { lic: cloudLic, mid: mid };
          lastGiftCap = null;
          await syncVaultCapabilityFromCloud(cloudLic, mid);
          const nextExpMs = cloudLic.expiresMs !== null ? cloudLic.expiresMs : cloudLic.leaseExpMs;
          if (nextExpMs !== null && Number.isFinite(nextExpMs)) {
            scheduleExpiryTimer(nextExpMs, effectiveNowMs);
          } else {
            clearExpiryTimer();
          }
          currentState = {
            ready: true,
            allowed: true,
            locked: false,
            machineId: mid,
            mode: cloudLic.status === 'trial' ? 'trial' : 'cloud',
            title: cloudLic.status === 'trial' ? 'Dùng thử 1 ngày (Supabase)' : 'Đã kích hoạt',
            reason: 'Chủ sở hữu: ' + cloudLic.name + ' • Gói: ' + cloudLic.tier + ' • Hạn dùng: ' + cloudLic.expiry,
            badgeText: cloudLic.status === 'trial' && nextExpMs ? ('Dùng thử: ' + formatRemaining(nextExpMs, effectiveNowMs)) : cloudLic.tier,
            expiryText: cloudLic.expiry,
            expiresMs: (nextExpMs !== null && Number.isFinite(nextExpMs)) ? nextExpMs : null
          };
          applyStateToDom();
          return currentState;
        }

        // Revoked license ALWAYS hard-locks immediately
        if (cloudLic.isRevoked) {
          clearExpiryTimer();
          lastCloudCap = null;
          lastGiftCap = null;
          if (window.MinNoteVault && typeof window.MinNoteVault.clearCapabilitySession === 'function') {
            window.MinNoteVault.clearCapabilitySession();
          }
          currentState = {
            ready: true,
            allowed: false,
            locked: true,
            machineId: mid,
            mode: 'locked',
            title: 'Bản quyền đã bị khóa',
            reason: 'Bản quyền của thiết bị này đã bị Quản trị viên thu hồi. Liên hệ Admin để được hỗ trợ.',
            badgeText: 'Đã khóa',
            expiryText: cloudLic.expiry
          };
          applyStateToDom();
          return currentState;
        }

        // Expired cloud trial/license: allow valid active Admin Gift Key (MNTRIAL-...) before hard-locking
        const giftFallback = await evaluateTrial(mid, false, effectiveNowMs);
        if (giftFallback.exists && giftFallback.isGift && giftFallback.isActive && giftFallback.giftProofToken) {
          lastCloudCap = null;
          lastGiftCap = { token: giftFallback.giftProofToken, mid: mid, expiresMs: giftFallback.expiresMs };
          await syncVaultCapabilityFromGift(giftFallback.giftProofToken, mid, giftFallback.expiresMs);
          scheduleExpiryTimer(giftFallback.expiresMs, giftFallback.effectiveNowMs);
          const expDisplay = 'Đến ' + formatLocalDateTime(giftFallback.expiresMs);
          const rem = formatRemaining(giftFallback.expiresMs, giftFallback.effectiveNowMs);
          const kindLabel = giftFallback.giftLabel || 'Khóa tặng dùng thử';
          currentState = {
            ready: true,
            allowed: true,
            locked: false,
            machineId: mid,
            mode: 'gift',
            title: kindLabel,
            reason: kindLabel + ' • Còn lại: ' + rem + ' (' + expDisplay + '). Gửi Mã thiết bị cho Admin để kích hoạt bản quyền chính thức.',
            badgeText: 'Tặng: ' + rem,
            expiryText: expDisplay,
            expiresMs: giftFallback.expiresMs
          };
          applyStateToDom();
          return currentState;
        }

        // Cloud trial/license expired -> HARD LOCK
        clearExpiryTimer();
        lastCloudCap = null;
        lastGiftCap = null;
        if (window.MinNoteVault && typeof window.MinNoteVault.clearCapabilitySession === 'function') {
          window.MinNoteVault.clearCapabilitySession();
        }
        currentState = {
          ready: true,
          allowed: false,
          locked: true,
          machineId: mid,
          mode: 'locked',
          title: cloudLic.status === 'trial' ? 'Đã hết hạn dùng thử 1 ngày' : 'Bản quyền đã hết hạn',
          reason: cloudLic.status === 'trial'
            ? 'Gói dùng thử 1 ngày trên thiết bị này đã hết hạn (' + cloudLic.expiry + '). Nhập Khóa tặng MNTRIAL-... hoặc gửi Mã thiết bị cho Quản trị viên để kích hoạt.'
            : 'Bản quyền của thiết bị này đã hết hạn (' + cloudLic.expiry + '). Nhập khóa tặng dùng thử hoặc liên hệ Admin để gia hạn.',
          badgeText: 'Hết hạn',
          expiryText: cloudLic.expiry
        };
        applyStateToDom();
        return currentState;
      }

      // 3. Kiểm tra Khóa tặng dùng thử MNTRIAL-... đã ký ECDSA P-256 từ Admin (nếu có)
      const trial = await evaluateTrial(mid, false, effectiveNowMs);
      if (trial.exists && trial.isGift && trial.isActive && trial.giftProofToken) {
        lastCloudCap = null;
        lastGiftCap = { token: trial.giftProofToken, mid: mid, expiresMs: trial.expiresMs };
        await syncVaultCapabilityFromGift(trial.giftProofToken, mid, trial.expiresMs);
        scheduleExpiryTimer(trial.expiresMs, trial.effectiveNowMs);
        const expDisplay = 'Đến ' + formatLocalDateTime(trial.expiresMs);
        const rem = formatRemaining(trial.expiresMs, trial.effectiveNowMs);
        const kindLabel = trial.giftLabel || 'Khóa tặng dùng thử';
        currentState = {
          ready: true,
          allowed: true,
          locked: false,
          machineId: mid,
          mode: 'gift',
          title: kindLabel,
          reason: kindLabel + ' • Còn lại: ' + rem + ' (' + expDisplay + '). Gửi Mã thiết bị cho Admin để kích hoạt bản quyền chính thức.',
          badgeText: 'Tặng: ' + rem,
          expiryText: expDisplay,
          expiresMs: trial.expiresMs
        };
        applyStateToDom();
        return currentState;
      }

      // 4. PA1: Gọi Supabase Edge Function `claim-trial` (cấp 1 lần/thiết bị + key_bundle ký ECDSA P-256)
      if (cloudReachable && !cloudFound) {
        const claim = await callSupabaseEdge('claim-trial', { machine_id: mid, app_version: 'mobile' });
        if (Number.isFinite(claim.serverMs) && claim.serverMs > effectiveNowMs) {
          effectiveNowMs = claim.serverMs;
          await writeClockHwmMs(effectiveNowMs);
        }
        if (claim.reachable && claim.ok && claim.signedPayload && claim.signature) {
          const signedTrial = await verifySignedCloudLicense(claim.signedPayload, claim.signature, mid, effectiveNowMs);
          if (signedTrial && signedTrial.isActive) {
            await saveCachedCloudLicense(claim.signedPayload, claim.signature, effectiveNowMs);
            lastCloudCap = { lic: signedTrial, mid: mid };
            lastGiftCap = null;
            await syncVaultCapabilityFromCloud(signedTrial, mid);
            if (signedTrial.expiresMs !== null && Number.isFinite(signedTrial.expiresMs)) {
              scheduleExpiryTimer(signedTrial.expiresMs, effectiveNowMs);
            }
            currentState = {
              ready: true,
              allowed: true,
              locked: false,
              machineId: mid,
              mode: 'trial',
              title: 'Dùng thử 1 ngày (Supabase)',
              reason: 'Đã xác thực máy chủ Supabase • Hạn dùng: ' + signedTrial.expiry,
              badgeText: signedTrial.expiresMs ? ('Dùng thử: ' + formatRemaining(signedTrial.expiresMs, effectiveNowMs)) : 'Dùng thử 1 ngày',
              expiryText: signedTrial.expiry,
              expiresMs: signedTrial.expiresMs || null
            };
            applyStateToDom();
            return currentState;
          }
        }
        if (!claim.reachable) {
          // Still locked (fail-closed), but say what is happening: boot() retries every 15 s
          return failClosedState(
            'Đang kết nối máy chủ bản quyền',
            'Máy chủ cấp dùng thử phản hồi chậm hoặc mạng chập chờn. MinNote sẽ tự thử lại sau vài giây — hãy giữ ứng dụng mở và kiểm tra kết nối mạng.',
            mid
          );
        }
        return failClosedState(
          claim.status === 'trial_expired' ? 'Đã hết hạn dùng thử 1 ngày' : 'Chưa xác thực bản quyền',
          claim.message || 'Thiết bị chưa được máy chủ Supabase cấp quyền. Vui lòng nhập Khóa tặng MNTRIAL-... hoặc gửi Mã thiết bị cho Quản trị viên.',
          mid
        );
      }

      // PA1 Fail-closed khi offline lần đầu hoặc hết hạn khóa tặng
      if (trial.isTampered || clockRolledBack) {
        return failClosedState(
          'Phát hiện đồng hồ hệ thống không hợp lệ',
          'Phát hiện đồng hồ thiết bị bị chỉnh lùi hoặc dữ liệu dùng thử bị chỉnh sửa. Vui lòng đồng bộ lại ngày giờ chuẩn và liên hệ Admin để kích hoạt.',
          mid
        );
      }
      if (trial.exists && trial.isGift && !trial.isActive) {
        return failClosedState(
          'Đã hết hạn khóa tặng dùng thử',
          'Thời gian sử dụng khóa tặng trên thiết bị này đã kết thúc (Đến ' + formatLocalDateTime(trial.expiresMs) + '). Nhập khóa mới hoặc gửi Mã thiết bị cho Quản trị viên để kích hoạt.',
          mid
        );
      }
      return failClosedState(
        'Cần xác thực bản quyền',
        'Cần kết nối mạng lần đầu để máy chủ Supabase xác thực & cấp gói dùng thử 1 ngày (hoặc nhập Khóa tặng dùng thử MNTRIAL-... từ Quản trị viên).',
        mid
      );
    } catch (err) {
      console.error('[MinNoteMobileLicense] refreshLicenseState error:', err);
      return failClosedState(
        'Lỗi kiểm tra bản quyền',
        'Không thể xác minh trạng thái bản quyền (' + String((err && err.message) || err || 'Lỗi không xác định') + '). Vui lòng kiểm tra kết nối mạng hoặc liên hệ Quản trị viên.',
        currentState.machineId
      );
    }
  }

  // Public API
  window.__minnoteMobileLicense = {
    getState: function () { return Object.assign({}, currentState); },
    getMachineId: getOrCreateMachineId,
    refresh: refreshLicenseState,
    redeemGiftKey: redeemGiftKeyOnMobile,
    verifyGiftToken: verifyGiftTrialToken,
    openModal: openLicenseModal,
    isLocked: function () { return !!currentState.locked; },
    contact: { zalo: ZALO_ADMIN_URL, phone: ADMIN_PHONE },
    setUpdateInfo: function (info) {
      pendingUpdateInfo = info || null;
      syncLockUpdateBanner();
    }
  };

  function resyncVaultIfLoaded() {
    if (currentState.locked || !currentState.ready || !window.MinNoteVault) return;
    if (lastCloudCap && lastCloudCap.lic) {
      syncVaultCapabilityFromCloud(lastCloudCap.lic, lastCloudCap.mid).catch(function () {});
    } else if (lastGiftCap && lastGiftCap.token) {
      syncVaultCapabilityFromGift(lastGiftCap.token, lastGiftCap.mid, lastGiftCap.expiresMs).catch(function () {});
    }
  }

  function boot() {
    const runCheck = function (force) {
      refreshLicenseState(!!force).catch(function (err) {
        console.error('[MinNoteMobileLicense] boot check failed:', err);
        failClosedState('Lỗi kiểm tra bản quyền', 'Không thể xác minh bản quyền thiết bị. Vui lòng thử lại.', currentState.machineId);
      });
    };
    runCheck(false);
    setInterval(function () { runCheck(false); }, CHECK_INTERVAL_MS);
    document.addEventListener('visibilitychange', function () {
      if (document.visibilityState === 'visible') runCheck(false);
    });
    window.addEventListener('focus', function () {
      runCheck(false);
    });
    window.addEventListener('load', resyncVaultIfLoaded);
    if (isCapacitorNative()) {
      const appPlugin = getCapPlugin('App');
      if (appPlugin && typeof appPlugin.addListener === 'function') {
        try {
          appPlugin.addListener('appStateChange', function (st) {
            if (st && st.isActive) runCheck(false);
          });
        } catch (_) {}
      }
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot);
  } else {
    boot();
  }
})();
/* [DM-COPYRIGHT-CORE: DoMiinhMath] Copyright (c) 2026 Đỗ Miinh Math — MinNote Proprietary (TDM-Reservation: 1). */
