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
 * Kiểm thử v932 (B2/P2) — xuất GIF mã hoá dần từng khung, không giữ toàn bộ khung RGBA trong RAM.
 *  - So từng byte với bộ mã hoá cũ (bản HEAD lấy qua `git show`) trên khung tổng hợp.
 *  - Bằng chứng không giữ khung: mọi khung đi qua CÙNG MỘT bộ đệm bị ghi đè; nếu bộ mã hoá còn giữ
 *    tham chiếu khung cũ thì kết quả sẽ sai khác bản cũ.
 * Run: node scripts/test_v932_gif_streaming.js
 */
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { execFileSync } = require('child_process');

const REL = 'Resources/Whiteboard/assets/minnote-replay-exporter.js';
const ROOT = path.join(__dirname, '..');
let passed = 0;

async function test(name, fn) {
  await fn();
  passed += 1;
  console.log(`  ✓ ${name}`);
}

function load(src) {
  const g = vm.createContext({ console, setTimeout, clearTimeout });
  g.window = g;
  vm.runInContext(src, g, { filename: 'minnote-replay-exporter.js' });
  return g.MinNoteReplayExporter;
}

const NEW_SRC = fs.readFileSync(path.join(ROOT, REL), 'utf8');
const NEW = load(NEW_SRC);
let OLD = null;
try {
  OLD = load(execFileSync('git', ['show', `HEAD:${REL}`], { cwd: ROOT, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 }));
} catch (_) { /* không có git → bỏ phần so byte */ }

// Khung tổng hợp: nền trắng, ô vuông chạy, dải màu, có chuỗi khung giống hệt nhau (gộp delay)
const W = 97, H = 61, N = 40;
function paint(fi, out) {
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const p = (y * W + x) * 4;
      let r = 255, g = 255, b = 255;
      if (y > 50) { r = (x * 2) & 255; g = 120; b = (255 - x * 2) & 255; }
      const t = fi >= 10 && fi <= 15 ? 10 : fi; // khung 10..15 giống hệt
      if (x >= t && x < t + 12 && y >= 10 && y < 22) { r = 37; g = 99; b = 235; }
      if ((x + y + t) % 29 === 0) { r = 20; g = 20; b = 20; }
      out[p] = r; out[p + 1] = g; out[p + 2] = b; out[p + 3] = 255;
    }
  }
  return out;
}
const frames = Array.from({ length: N }, (_, i) => paint(i, new Uint8Array(W * H * 4)));
const OPTS = { fps: 30, loop: true };

(async () => {
  await test('API mới có encodeGifStreaming', () => {
    assert.strictEqual(typeof NEW.encodeGifStreaming, 'function');
  });

  if (OLD) {
    const ref = OLD.encodeGif89a(W, H, frames, OPTS);
    const refAsync = await OLD.encodeGif89aAsync(W, H, frames, OPTS);

    await test('encodeGif89a (đồng bộ) ra đúng từng byte như bản cũ', () => {
      assert.ok(Buffer.from(NEW.encodeGif89a(W, H, frames, OPTS)).equals(Buffer.from(ref)));
    });
    await test('encodeGif89aAsync ra đúng từng byte như bản cũ', async () => {
      assert.ok(Buffer.from(await NEW.encodeGif89aAsync(W, H, frames, OPTS)).equals(Buffer.from(refAsync)));
    });

    await test('encodeGifStreaming qua 1 bộ đệm dùng chung (không giữ khung) vẫn ra đúng từng byte', async () => {
      const shared = new Uint8Array(W * H * 4);
      const passes = [];
      const calls = { 1: { all: 0, pixels: 0 }, 2: { all: 0, pixels: 0 } };
      let pass = 0;
      const out = await NEW.encodeGifStreaming(W, H, N, (fi, needPixels) => {
        calls[pass].all += 1;
        if (!needPixels) return null;
        calls[pass].pixels += 1;
        return paint(fi, shared); // ghi đè cùng một bộ đệm cho mọi khung
      }, Object.assign({ beforePass: (p) => { pass = p; passes.push(p); } }, OPTS));
      assert.ok(Buffer.from(out).equals(Buffer.from(refAsync)), 'byte khác bản cũ → còn giữ/đọc lại khung cũ');
      assert.deepStrictEqual(passes, [1, 2]);
      assert.strictEqual(calls[1].all, N, 'lượt 1 phải vẽ đủ khung theo thứ tự (giữ trạng thái tay bút)');
      assert.ok(calls[1].pixels <= 12, `lượt 1 chỉ đọc pixel ≤12 khung, đọc ${calls[1].pixels}`);
      assert.strictEqual(calls[2].pixels, N);
    });
  } else {
    console.log('  - bỏ qua so byte với bản HEAD (không chạy được git)');
  }

  await test('GIF đúng cấu trúc: GIF89a … trailer 0x3B', async () => {
    const out = await NEW.encodeGifStreaming(W, H, N, (fi) => paint(fi, new Uint8Array(W * H * 4)), OPTS);
    assert.strictEqual(Buffer.from(out.slice(0, 6)).toString('latin1'), 'GIF89a');
    assert.strictEqual(out[out.length - 1], 0x3B);
  });

  await test('hủy giữa chừng ném lỗi "Đã hủy xuất GIF."', async () => {
    const sig = { cancelled: false };
    await assert.rejects(
      NEW.encodeGifStreaming(W, H, N, (fi) => { if (fi === 5) sig.cancelled = true; return paint(fi, new Uint8Array(W * H * 4)); },
        Object.assign({ cancelSignal: sig }, OPTS)),
      /Đã hủy xuất GIF\./,
    );
  });

  await test('exportGif không còn gom toàn bộ khung (rgbaFrames.push) và dùng encodeGifStreaming', () => {
    const start = NEW_SRC.indexOf('async function exportGif(');
    const end = NEW_SRC.indexOf('async function exportVideo(', start);
    const body = NEW_SRC.slice(start, end);
    assert.ok(!/rgbaFrames\.push/.test(body), 'exportGif vẫn giữ mọi khung');
    assert.ok(/encodeGifStreaming\(/.test(body));
  });

  console.log(`\n${passed} assertions passed.`);
})().catch((e) => { console.error(e); process.exit(1); });
/* [DM-COPYRIGHT-CORE: DoMiinhMath] Copyright (c) 2026 Đỗ Miinh Math — MinNote Proprietary (TDM-Reservation: 1). */
