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
/**
 * Kiểm thử v932:
 *  P4 — minnote-video-encoder.js chờ hàng đợi mã hoá bằng sự kiện `dequeue` (không vòng setTimeout(0),
 *       vốn bị Chromium dồn về 1 lần/giây khi app thu nhỏ), vẫn có dự phòng khi trình duyệt thiếu `ondequeue`.
 *  P8 — chuyển byte → base64 dùng `Uint8Array.prototype.toBase64` gốc khi có (nhanh ~25×), kết quả không đổi.
 * Run: node scripts/test_v932_encoder_queue_base64.js
 */
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const ASSETS = path.join(__dirname, '..', 'Resources', 'Whiteboard', 'assets');
let passed = 0;

async function test(name, fn) {
  await fn();
  passed += 1;
  console.log(`  ✓ ${name}`);
}

/** VideoEncoder giả: xử lý bất đồng bộ, phát sự kiện 'dequeue' như WebCodecs thật. */
function makeFakeEncoderClass(withDequeue) {
  return class FakeEncoder extends (withDequeue ? EventTarget : Object) {
    static async isConfigSupported() { return { supported: true }; }
    constructor(init) {
      super();
      this.init = init;
      this.encodeQueueSize = 0;
      this.n = 0;
      this.pending = Promise.resolve();
      if (withDequeue) this.ondequeue = null;
    }
    configure() {}
    encode(frame, opts) {
      this.encodeQueueSize += 1;
      const i = this.n++;
      const key = !!(opts && opts.keyFrame);
      this.pending = this.pending.then(() => new Promise((r) => setImmediate(r))).then(() => {
        this.encodeQueueSize -= 1;
        const data = Buffer.from(`frame-${i}`);
        this.init.output(
          { type: key ? 'key' : 'delta', byteLength: data.length, copyTo: (dst) => dst.set(data) },
          i === 0 ? { decoderConfig: { description: new Uint8Array([1, 2, 3, 4]) } } : undefined,
        );
        if (withDequeue) this.dispatchEvent(new Event('dequeue'));
      });
    }
    flush() { return this.pending; }
    close() {}
  };
}

function loadEncoder(withDequeue, timers) {
  const g = vm.createContext({
    console, Promise, Uint8Array, Event, EventTarget,
    setTimeout: (fn, ms) => { timers.setTimeout += 1; return setTimeout(fn, ms); },
    setInterval: (fn, ms) => { timers.setInterval += 1; return setInterval(fn, ms); },
    clearTimeout, clearInterval,
    VideoEncoder: makeFakeEncoderClass(withDequeue),
    VideoFrame: class { constructor(src, o) { this.timestamp = o.timestamp; } close() {} },
  });
  g.window = g;
  vm.runInContext(fs.readFileSync(path.join(ASSETS, 'minnote-video-encoder.js'), 'utf8'), g);
  return g.MinNoteVideoEncoder;
}

function stszCount(bytes) {
  const i = Buffer.from(bytes).indexOf('stsz');
  return Buffer.from(bytes).readUInt32BE(i + 12);
}

/** Tách hàm base64 từ file nguồn rồi chạy độc lập. */
function extractFn(file, name) {
  const src = fs.readFileSync(path.join(ASSETS, file), 'utf8');
  const start = src.indexOf(`function ${name}(`);
  assert.ok(start >= 0, `${file}: không thấy ${name}`);
  let depth = 0;
  for (let i = src.indexOf('{', start); i < src.length; i++) {
    if (src[i] === '{') depth++;
    else if (src[i] === '}' && --depth === 0) {
      return vm.runInNewContext(`(${src.slice(start, i + 1)})`, { btoa: (s) => Buffer.from(s, 'binary').toString('base64'), String, Math });
    }
  }
  throw new Error('không đóng ngoặc');
}

(async () => {
  await test('P4: hàng đợi đầy được đánh thức bằng sự kiện dequeue, không vòng setTimeout', async () => {
    const timers = { setTimeout: 0, setInterval: 0 };
    const enc = loadEncoder(true, timers);
    const res = await enc.encodeFrames({ width: 64, height: 48, fps: 30, bitrate: 1e6, frameCount: 60, drawFrame: () => ({}) });
    assert.ok(res && res.bytes.length > 100, 'không ra MP4');
    assert.strictEqual(stszCount(res.bytes), 60);
    assert.deepStrictEqual(timers, { setTimeout: 0, setInterval: 0 }, `vẫn dùng timer: ${JSON.stringify(timers)}`);
  });

  await test('P4: trình duyệt thiếu ondequeue → dự phòng chờ bằng timer vẫn xuất đủ khung', async () => {
    const timers = { setTimeout: 0, setInterval: 0 };
    const enc = loadEncoder(false, timers);
    const res = await enc.encodeFrames({ width: 64, height: 48, fps: 30, bitrate: 1e6, frameCount: 30, drawFrame: () => ({}) });
    assert.strictEqual(stszCount(res.bytes), 30);
  });

  for (const [file, name] of [['minnote-replay-exporter.js', 'uint8ToBase64'], ['screen-recorder-studio.js', 'bytesToBase64']]) {
    const fn = extractFn(file, name);
    const bytes = Uint8Array.from({ length: 70000 }, (_, i) => (i * 131 + 7) & 255);
    await test(`P8: ${name} dùng toBase64 gốc khi có`, () => {
      const spyBytes = new Uint8Array(bytes);
      let called = 0;
      spyBytes.toBase64 = () => { called += 1; return 'NATIVE'; };
      assert.strictEqual(fn(spyBytes), 'NATIVE');
      assert.strictEqual(called, 1);
    });
    await test(`P8: ${name} dự phòng cho kết quả base64 đúng`, () => {
      const plain = new Uint8Array(bytes);
      if (typeof plain.toBase64 === 'function') plain.toBase64 = undefined;
      assert.strictEqual(fn(plain), Buffer.from(bytes).toString('base64'));
    });
  }

  console.log(`\n${passed} assertions passed.`);
})().catch((e) => { console.error(e); process.exit(1); });
/* [DM-COPYRIGHT-CORE: DoMiinhMath] Copyright (c) 2026 Đỗ Miinh Math — MinNote Proprietary (TDM-Reservation: 1). */
