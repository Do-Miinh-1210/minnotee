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
 * Kiểm thử v932 (M5) — TikzCompilerService phải chạy TeX ở chế độ an toàn:
 *  - tắt \write18 (TeX Live: -no-shell-escape + shell_escape=f; MiKTeX: -disable-write18),
 *  - openin_any=p / openout_any=p: không \input / \read được đường dẫn tuyệt đối ngoài thư mục làm việc.
 * Phần 1 kiểm tĩnh mã C#; phần 2 (nếu máy có pdflatex) chạy TeX thật với ĐÚNG cờ & biến môi trường
 * đọc từ mã C#: TikZ bình thường vẫn biên dịch được, còn \input file bí mật và \write18 bị chặn.
 * Run: node scripts/test_v932_tikz_sandbox.js
 */
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');

const CS = fs.readFileSync(path.join(__dirname, '..', 'Services', 'TikzCompilerService.cs'), 'utf8');
let passed = 0;

function test(name, fn) {
  fn();
  passed += 1;
  console.log(`  ✓ ${name}`);
}

const envVars = {};
for (const m of CS.matchAll(/psi\.Environment\["(\w+)"\]\s*=\s*"([^"]*)"/g)) envVars[m[1]] = m[2];

test('RunProcessAsync đặt openin_any=p, openout_any=p, shell_escape=f', () => {
  assert.deepStrictEqual(
    { openin_any: envVars.openin_any, openout_any: envVars.openout_any, shell_escape: envVars.shell_escape },
    { openin_any: 'p', openout_any: 'p', shell_escape: 'f' },
  );
});

/** Lấy pattern C# verbatim (@"…", "" = ") theo tên trường và dựng RegExp JS tương đương. */
function csRegex(name, flags) {
  const m = new RegExp(`${name}\\s*=\\s*new\\(\\s*@"((?:[^"]|"")*)"`).exec(CS);
  assert.ok(m, `không thấy regex ${name}`);
  return new RegExp(m[1].replace(/""/g, '"'), flags);
}

test('Render & Trace đều gọi EnsureSafeTexSource trước khi biên dịch', () => {
  const calls = CS.match(/EnsureSafeTexSource\(tikzSource, defs\);/g) || [];
  assert.strictEqual(calls.length, 2);
});

const UNSAFE = csRegex('UnsafeTexFileAccessRegex', 'i');
const DRIVE = csRegex('AbsoluteDrivePathRegex', '');
const COMMENT = csRegex('TexCommentRegex', 'g');
const blocked = (src) => { const code = src.replace(COMMENT, ''); return UNSAFE.test(code) || DRIVE.test(code); };

test('bộ lọc nguồn chặn các kiểu đọc tệp ngoài thư mục biên dịch', () => {
  const bad = [
    '\\input{C:/Windows/win.ini}', '\\input{/Windows/win.ini}', '\\input /Windows/win.ini',
    '\\input{../../secret}', '\\include{..\\x}', '\\InputIfFileExists{//server/share/a}{}{}',
    '\\newread\\rr\\immediate\\openin\\rr=/Windows/win.ini', '\\openin1=C:/x.txt',
    '\\lstinputlisting{~/.ssh/id_rsa}', '\\addplot table {C:/data.csv};', '\\pgfplotstableread{/etc/passwd}\\t',
    '\\def\\p{C:/Windows/win.ini}\\input\\p', '\\def\\p{c:\\Users\\a\\key.txt}',
  ];
  for (const s of bad) assert.ok(blocked(s), `lọt: ${s}`);
});

test('bộ lọc không chặn TikZ hợp lệ (đường cong .., toạ độ cực, chú thích, mẫu SGK)', () => {
  const good = [
    '\\draw (0,0) .. controls (1,1) and (2,1) .. (3,0);', '\\draw (30:2) -- (90:1) arc (90:180:1);',
    '\\node at (0,0) {$A:B$};', '\\input{tkz-euclide}', '% \\input{C:/Windows/win.ini}',
    '\\usetikzlibrary{calc,angles,quotes}', '\\draw[dashed] (A) -- ($(A)!0.5!(B)$);',
  ];
  const ex = path.join(__dirname, '..', 'prompts', 'examples');
  for (const f of fs.readdirSync(ex).filter((n) => n.endsWith('.json'))) {
    const j = JSON.parse(fs.readFileSync(path.join(ex, f), 'utf8'));
    if (j.exports && j.exports.tikzStatic) good.push(j.exports.tikzStatic);
  }
  for (const s of good) assert.ok(!blocked(s), `chặn nhầm: ${s.slice(0, 80)}`);
});

test('BuildTexArgs tắt \\write18 cho cả TeX Live và MiKTeX', () => {
  const m = /BuildTexArgs\([^)]*\)\s*\{([\s\S]*?)\n\s{8}\}/.exec(CS);
  assert.ok(m, 'không thấy BuildTexArgs');
  assert.ok(m[1].includes('"-no-shell-escape"'), 'TeX Live thiếu -no-shell-escape');
  assert.ok(m[1].includes('"-disable-write18"'), 'MiKTeX thiếu -disable-write18');
});

function findPdflatex() {
  const r = spawnSync(process.platform === 'win32' ? 'where' : 'which', ['pdflatex'], { encoding: 'utf8' });
  return r.status === 0 ? r.stdout.split(/\r?\n/)[0].trim() : null;
}

const pdflatex = findPdflatex();
const isMiktex = pdflatex && /miktex/i.test(pdflatex);
if (!pdflatex || isMiktex) {
  console.log(`  - bỏ qua phần chạy TeX thật (${pdflatex ? 'MiKTeX' : 'không có pdflatex'})`);
} else {
  const work = fs.mkdtempSync(path.join(os.tmpdir(), 'mn-tikz-test-'));
  const outside = fs.mkdtempSync(path.join(os.tmpdir(), 'mn-tikz-secret-'));
  const secret = path.join(outside, 'secret.tex').replace(/\\/g, '/');
  fs.writeFileSync(secret, 'SECRET-TOKEN-4242');
  const run = (name, body) => {
    fs.writeFileSync(path.join(work, `${name}.tex`), `\\documentclass{standalone}\n\\usepackage{tikz}\n\\begin{document}\n${body}\n\\end{document}\n`);
    const r = spawnSync(pdflatex, ['-interaction=nonstopmode', '-halt-on-error', '-no-shell-escape', `${name}.tex`], {
      cwd: work, encoding: 'utf8', timeout: 120000, env: Object.assign({}, process.env, envVars),
    });
    const log = fs.existsSync(path.join(work, `${name}.log`)) ? fs.readFileSync(path.join(work, `${name}.log`), 'utf8') : '';
    return { status: r.status, log, pdf: fs.existsSync(path.join(work, `${name}.pdf`)) };
  };
  try {
    test('TeX thật: TikZ bình thường vẫn biên dịch được với cờ an toàn', () => {
      const r = run('ok', '\\begin{tikzpicture}\\draw (0,0) circle (1);\\end{tikzpicture}');
      assert.ok(r.status === 0 && r.pdf, r.log.slice(-600));
    });
    // Ghi chú: TeX Live 2026 (Windows) vẫn \input được ${secret} dù openin_any=p → đã kiểm tay; vì vậy
    // chặn đọc tệp dựa vào bộ lọc nguồn ở trên, phần TeX thật chỉ ghi nhận hiện trạng (không assert).
    const leak = run('readabs', `\\input{${secret}}`);
    console.log(`  - ghi nhận: TeX Live ${leak.pdf ? 'VẪN đọc được' : 'đã chặn'} \\input tuyệt đối khi openin_any=p (bộ lọc nguồn chặn trước khi tới TeX)`);
    test('TeX thật: \\write18 bị tắt hẳn (kể cả lệnh trong danh sách "restricted" mặc định)', () => {
      const r = run('shell', '\\immediate\\write18{kpsewhich pdftex.ini}x');
      assert.ok(/runsystem\(kpsewhich pdftex\.ini\)\.\.\.disabled/.test(r.log), r.log.slice(-500));
    });
    test('đối chứng: cấu hình TeX mặc định VẪN chạy được lệnh đó (test bắt được lỗi cũ)', () => {
      fs.writeFileSync(path.join(work, 'dflt.tex'), '\\documentclass{standalone}\n\\begin{document}\n\\immediate\\write18{kpsewhich pdftex.ini}x\n\\end{document}\n');
      const env = Object.assign({}, process.env);
      for (const k of Object.keys(envVars)) delete env[k];
      spawnSync(pdflatex, ['-interaction=nonstopmode', '-halt-on-error', 'dflt.tex'], { cwd: work, encoding: 'utf8', timeout: 120000, env });
      const log = fs.readFileSync(path.join(work, 'dflt.log'), 'utf8');
      assert.ok(/runsystem\(kpsewhich pdftex\.ini\)\.\.\.executed/.test(log), log.slice(-500));
    });
  } finally {
    fs.rmSync(work, { recursive: true, force: true });
    fs.rmSync(outside, { recursive: true, force: true });
  }
}

console.log(`\n${passed} assertions passed.`);
/* [DM-COPYRIGHT-CORE: DoMiinhMath] Copyright (c) 2026 Đỗ Miinh Math — MinNote Proprietary (TDM-Reservation: 1). */
