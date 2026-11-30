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
const assert = require('assert');

const REPO_ROOT = path.resolve(__dirname, '..');
const ASSETS = path.join(REPO_ROOT, 'Resources', 'Whiteboard', 'assets');
const BuildVault = require(path.join(__dirname, 'build_vault.js'));
const MinNoteVault = require(path.join(ASSETS, 'minnote-vault.js'));
const MinNoteAiGeo = require(path.join(ASSETS, 'minnote-ai-geo.js'));

let passed = 0;
let failed = 0;

async function test(name, fn) {
  try {
    await fn();
    passed++;
    console.log(`  PASS: ${name}`);
  } catch (err) {
    failed++;
    console.error(`  FAIL: ${name}\n    ${err && err.stack ? err.stack : err}`);
  }
}

async function main() {
  console.log('[test_security_vault] Running Phase 1 Security & MN-DSL/3 verification suite...');

  const vaultPath = path.join(ASSETS, 'minnote.vault.mnsec');
  const vaultBytes = fs.readFileSync(vaultPath);

  await test('MNSEC1 vault v2 opens, verifies ECDSA P-256, and proves ZERO plaintext secret prompts even after outer decrypt', async () => {
    const nodeOpened = BuildVault.openMnSec1(vaultBytes);
    const webOpened = await MinNoteVault.openMnSec1(new Uint8Array(vaultBytes));
    assert.strictEqual(nodeOpened.plainText, webOpened.plainText, 'plaintext mismatch');
    assert.strictEqual(nodeOpened.keyId, 1);
    assert.strictEqual(webOpened.keyId, 1);
    assert.strictEqual(nodeOpened.ecdsaVerified, true);
    assert.strictEqual(webOpened.ecdsaVerified, true);

    const doc = JSON.parse(webOpened.plainText);
    assert.strictEqual(doc.schema, 'mn-vault/2.0');
    assert.strictEqual(doc.featureLocked, true);
    for (const id of ['ai_geo_system', 'tikz_optimize_geo', 'tikz_optimize_graph', 'mindmap_ai', 'math_ocr']) {
      assert.ok(doc.prompts[id] && doc.prompts[id].sealed, `missing feature-sealed prompt ${id}`);
      assert.ok(!doc.prompts[id].systemTemplate, `SECURITY LEAK: ${id} must NOT contain plaintext systemTemplate`);
    }
    assert.ok(doc.configs.mn_dsl_v3_opcodes && doc.configs.mn_dsl_v3_opcodes.sealed, 'mn_dsl_v3_opcodes must be sealed by K_tikz');
    assert.strictEqual(doc.prompts.external_mn_dsl_v3.public, true);
  });

  await test('SEC-22 Crack-Resistance: without Supabase/Admin key_bundle in RAM, core JS features FAIL (cannot be bypassed by patching UI)', async () => {
    MinNoteVault.clearCapabilitySession();
    MinNoteVault._setEnforceCapabilityForTest(true);
    try {
      await assert.rejects(() => MinNoteVault.resolveMobilePrompt('ai_geo_system'), /thiếu khóa tính năng/i);
      assert.throws(() => MinNoteVault.compileMnDsl3({ v: 'MN3', m: '3D', s: [['K3', 'S.ABCD', 'quad', 'free']] }), /xác thực bản quyền/i);
      await assert.rejects(() => MinNoteVault.encodeToken({ schema: 'mn-geo-motion/2.0', ops: [] }), /xác thực bản quyền/i);

      // Test valid Admin-signed key_bundle bound to MID-TEST-1111
      const os = require('os');
      const pemPath = path.join(os.homedir(), '.matrixexamai', 'license_signing_key.pem');
      if (fs.existsSync(pemPath)) {
        const pem = fs.readFileSync(pemPath, 'utf8');
        const signedAt = new Date().toISOString();
        const kb = BuildVault.wrapFeatureKeyBundle(pem, ['whiteboard', 'tikz', 'mindmap'], 'MID-TEST-1111', signedAt);

        // Stolen kb replayed on another MachineId MUST yield 0 unwrapped keys
        const stolen = await MinNoteVault.unwrapKeyBundle(kb, 'MID-THIEF-9999', signedAt);
        assert.strictEqual(Object.keys(stolen).length, 0, 'stolen kb must NOT unwrap on wrong MachineId');

        // Valid MachineId unwraps all 3 feature keys and unlocks sealed prompts + MN-DSL/3 + MNTOK1!
        const validKeys = await MinNoteVault.unwrapKeyBundle(kb, 'MID-TEST-1111', signedAt);
        assert.strictEqual(Object.keys(validKeys).length, 3);
        MinNoteVault.setCapabilitySession({
          active: true,
          locked: false,
          source: 'supabase_signed',
          features: ['whiteboard', 'tikz', 'mindmap'],
          featureKeys: validKeys
        });

        const geoPrompt = await MinNoteVault.resolveMobilePrompt('ai_geo_system');
        assert.ok(geoPrompt && geoPrompt.systemTemplate.includes('LUẬT CHA–CON'), 'K_tikz unlocked ai_geo_system');
        const compiled = MinNoteVault.compileMnDsl3({ v: 'MN3', m: '3D', s: [['K3', 'S.ABCD', 'quad', 'free']] });
        assert.strictEqual(compiled.schema, 'mn-geo-motion/2.0');
        const tok = await MinNoteVault.encodeToken({ schema: 'mn-geo-motion/2.0', ops: [] });
        assert.ok(tok.startsWith('MNTOK1-01.'));
      }
    } finally {
      MinNoteVault.clearCapabilitySession();
      MinNoteVault._setEnforceCapabilityForTest(false);
    }
  });

  await test('MNSEC1 tamper detection rejects 1-bit flip in ciphertext or header', async () => {
    const tamperedBody = Buffer.from(vaultBytes);
    tamperedBody[40] ^= 0x01;
    assert.throws(() => BuildVault.openMnSec1(tamperedBody), 'Node must reject tampered MNSEC1');
    await assert.rejects(() => MinNoteVault.openMnSec1(new Uint8Array(tamperedBody)), 'WebCrypto must reject tampered MNSEC1');

    const tamperedHeader = Buffer.from(vaultBytes);
    tamperedHeader[9] ^= 0x01; // flip contentType byte in AAD
    assert.throws(() => BuildVault.openMnSec1(tamperedHeader), 'Node must reject tampered header');
    await assert.rejects(() => MinNoteVault.openMnSec1(new Uint8Array(tamperedHeader)), 'WebCrypto must reject tampered header');
  });

  await test('MNTOK1 cross-interop: Node encode -> WebCrypto decode & WebCrypto encode -> Node decode + $copyright', async () => {
    const sample = {
      schema: 'mn-geo-motion/2.0',
      title: 'Hình chóp S.ABCD kiểm thử bảo mật',
      is3D: true,
      ops: [
        { op: 'pyramid', name: 'S.ABCD', baseType: 'quad', altitude: 'free' },
        { op: 'midpoint', id: 'M', s: 'S-C' }
      ]
    };

    const nodeTok = BuildVault.encodeMnTok1(sample);
    assert.ok(MinNoteVault.isMnTok1String(nodeTok), 'Node token recognized');
    const decByWeb = await MinNoteVault.decodeTokenLocal(nodeTok);
    assert.strictEqual(decByWeb.obj.title, sample.title);
    assert.ok(decByWeb.obj.$copyright && decByWeb.obj.$copyright.includes('Đỗ Miinh Math'), '$copyright embedded');

    const webTok = await MinNoteVault.encodeTokenLocal(sample);
    // Simulate line-wrapping from Zalo/Word copy-paste
    const wrappedTok = webTok.slice(0, 28) + '\n  ' + webTok.slice(28);
    const decByNode = BuildVault.decodeMnTok1(wrappedTok);
    assert.strictEqual(decByNode.obj.title, sample.title);
    assert.strictEqual(decByNode.obj.ops.length, 2);
    assert.ok(decByNode.obj.$copyright.includes('TDM-Reservation: 1'));

    // Tamper check on MNTOK1
    const badTok = webTok.slice(0, -3) + (webTok.endsWith('A') ? 'BBB' : 'AAA');
    assert.throws(() => BuildVault.decodeMnTok1(badTok), 'Node rejects tampered MNTOK1');
    await assert.rejects(() => MinNoteVault.decodeTokenLocal(badTok), 'WebCrypto rejects tampered MNTOK1');
  });

  await test('MN-DSL/3 compiler transforms 3D pyramid, cross-section, orbit & sliding point into valid healed mn-geo-motion/2.0', async () => {
    const dsl3 = {
      v: 'MN3',
      m: '3D',
      t: 'Chóp S.ABCD thiết diện ABMI',
      s: [
        ['K3', 'S.ABCD', 'quad', 'free'],
        ['MD', 'M', 'S-C'],
        ['RT', 'N', 'S-D', 0.36, 'lock'],
        ['IX', 'O', 'A-C', 'B-D'],
        ['IX', 'K', 'A-M', 'S-O'],
        ['IX', 'I', 'B-K', 'S-D'],
        ['SG', ['A-M', 'M-I'], ['A-C', 'B-D', 'S-O']],
        ['SC', ['A', 'B', 'M', 'I'], ['A-I']]
      ],
      a: [
        ['ST', 1, ['K3:S.ABCD'], 'FX1', 1.2],
        ['ST', 2, ['MD:M', 'IX:O', 'IX:K'], 'FX2', 0.8],
        ['ST', 3, ['SC:ABMI'], 'FX3', 1.0],
        ['MV', 'N', 'S-D', 0.15, 0.85, 'loop'],
        ['CM', 'orbit', -20, 20, 4.0]
      ]
    };

    const compiled = MinNoteVault.compileMnDsl3(dsl3);
    assert.strictEqual(compiled.schema, 'mn-geo-motion/2.0');
    assert.strictEqual(compiled.is3D, true);
    assert.strictEqual(compiled.motion.orbit3d, true);
    assert.strictEqual(compiled.motion.pointDrivers.length, 1);
    assert.strictEqual(compiled.motion.pointDrivers[0].pointId, 'N');
    // MV unlocked N so it can slide
    const opN = compiled.ops.find((o) => o.id === 'N');
    assert.strictEqual(opN.lock, false);
    // ST applied FX2 -> glow on M
    const opM = compiled.ops.find((o) => o.id === 'M');
    assert.strictEqual(opM.effect, 'glow');

    // Feed directly into MinNoteAiGeo.validateAndHealAiGeoPlan (accepting raw MN-DSL/3 directly!)
    const healed = MinNoteAiGeo.validateAndHealAiGeoPlan(dsl3);
    assert.ok(healed.ops.length >= 10, 'healed plan expanded ops');
    assert.ok(healed.healReport.stats.pointCount >= 8, 'healed plan has all points');
  });

  await test('MN-DSL/3 compiler handles 3D cube (KL) & 2D circle tangents (CC/TG/AG)', async () => {
    const cubeDsl = {
      v: 'MN3',
      m: '3D',
      s: [
        ['KL', "ABCD.A'B'C'D'", 'cube', 'stand'],
        ['MD', 'K', "A'-B'"]
      ]
    };
    const healedCube = MinNoteAiGeo.validateAndHealAiGeoPlan(cubeDsl);
    assert.ok(healedCube.ops.length >= 8);

    const circleDsl = {
      v: 'MN3',
      m: '2D',
      s: [
        ['PT', { O: [0, 0], A: [4.2, 0] }],
        ['CC', 'O', 2.0],
        ['TG', 'A', 'O', 2.0, ['B', 'C']],
        ['AG', 'O-B-A', '90']
      ]
    };
    const healedCircle = MinNoteAiGeo.validateAndHealAiGeoPlan(circleDsl);
    assert.strictEqual(healedCircle.is3D, false);
    assert.ok(healedCircle.ops.some((o) => o.op === 'right_angle'));
  });

  await test('Mobile secureStorage encrypts & decrypts API keys with enc:mnsec1: prefix', async () => {
    const enc = await MinNoteVault.secureStorage.encryptString('AIzaSyTestSecretKey123456');
    assert.ok(enc.startsWith('enc:mnsec1:'), 'encrypted prefix');
    assert.ok(!enc.includes('AIzaSyTestSecretKey'), 'plaintext secret not visible');
    const dec = await MinNoteVault.secureStorage.decryptString(enc);
    assert.strictEqual(dec, 'AIzaSyTestSecretKey123456');
    // Legacy plaintext passes through cleanly
    assert.strictEqual(await MinNoteVault.secureStorage.decryptString('AIzaLegacyPlain'), 'AIzaLegacyPlain');
  });

  await test('Static zero-leak check: secret system prompts removed from client Whiteboard JS files', async () => {
    const checks = [
      { file: 'minnote-ai-geo.js', forbidden: 'LUẬT CHA–CON: KHÓA BẤT BIẾN HÌNH HỌC' },
      { file: 'minnote-tikz-exporter.js', forbidden: 'chuyên gia TikZ Toán học phong cách Thầy Đỗ Minh' },
      { file: 'mea-mindmap.js', forbidden: 'chuyên gia sư phạm Toán học THPT. Hãy tạo dàn ý sơ đồ tư duy' },
      { file: 'ai-math-assistant.js', forbidden: 'precise mathematical handwriting OCR engine' }
    ];
    for (const c of checks) {
      const content = fs.readFileSync(path.join(ASSETS, c.file), 'utf8');
      assert.ok(!content.includes(c.forbidden), `Plaintext secret prompt still present in ${c.file}`);
    }
  });

  console.log(`\n[test_security_vault] Summary: ${passed} passed, ${failed} failed.`);
  if (failed > 0) process.exit(1);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
// [DM-COPYRIGHT-CORE: DoMiinhMath] Copyright (c) 2026 Đỗ Miinh Math — MinNote Proprietary (TDM-Reservation: 1).
