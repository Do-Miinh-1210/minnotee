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

// iPad / iPhone PWA: device detection, install card, tablet classes, service worker update path.
// Run: node scripts/test_ipad_pwa.js

const fs = require('fs');
const path = require('path');
const vm = require('vm');

const ROOT = path.resolve(__dirname, '..');
const WB = path.join(ROOT, 'Resources', 'Whiteboard');
const ENV_SRC = fs.readFileSync(path.join(WB, 'assets', 'minnote-mobile-env.js'), 'utf8');
const BRIDGE_SRC = fs.readFileSync(path.join(WB, 'assets', 'minnote-mobile-bridge.js'), 'utf8');
const SW_SRC = fs.readFileSync(path.join(WB, 'sw-mobile.js'), 'utf8');
const LICENSE_SRC = fs.readFileSync(path.join(WB, 'assets', 'minnote-mobile-license.js'), 'utf8');
const INDEX_HTML = fs.readFileSync(path.join(WB, 'index.html'), 'utf8');
const RELEASE_YML = fs.readFileSync(path.join(ROOT, '.github', 'workflows', 'release.yml'), 'utf8');

const UA = {
  ipadDesktopMode: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.2 Safari/605.1.15',
  ipadLegacy: 'Mozilla/5.0 (iPad; CPU OS 12_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/12.1 Mobile/15E148 Safari/604.1',
  ipadZalo: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 Zalo iOS/550',
  iphone: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.2 Mobile/15E148 Safari/604.1',
  androidPhone: 'Mozilla/5.0 (Linux; Android 15; SM-S921B) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Mobile Safari/537.36',
  androidTablet: 'Mozilla/5.0 (Linux; Android 14; SM-X710) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36',
  mac: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.2 Safari/605.1.15',
  windows: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36'
};

let passed = 0;
let failed = 0;

const TEST_TIMEOUT_MS = 3000;

// A hung service-worker promise would otherwise let Node exit 0 silently (false pass).
async function test(name, fn) {
  let timer = null;
  const timeout = new Promise((_, reject) => {
    timer = setTimeout(() => reject(new Error(`timed out after ${TEST_TIMEOUT_MS} ms (promise never settled)`)), TEST_TIMEOUT_MS);
  });
  try {
    await Promise.race([Promise.resolve().then(fn), timeout]);
    console.log(`  PASS  ${name}`);
    passed++;
  } catch (err) {
    console.error(`  FAIL  ${name}\n        ${err && err.message}`);
    failed++;
  } finally {
    clearTimeout(timer);
  }
}

function assert(cond, msg) {
  if (!cond) throw new Error(msg);
}

function eq(actual, expected, msg) {
  if (actual !== expected) throw new Error(`${msg}: expected ${JSON.stringify(expected)}, got ${JSON.stringify(actual)}`);
}

// ---------------------------------------------------------------------------
// Minimal fake DOM (enough for minnote-mobile-env.js + minnote-mobile-bridge.js)
// ---------------------------------------------------------------------------
function makeClassList() {
  const set = new Set();
  return {
    toggle(c, on) { const next = on === undefined ? !set.has(c) : !!on; if (next) set.add(c); else set.delete(c); return next; },
    add(c) { set.add(c); },
    remove(c) { set.delete(c); },
    contains(c) { return set.has(c); }
  };
}

function makeElement(tag) {
  const node = {
    tagName: String(tag).toUpperCase(),
    id: '',
    className: '',
    textContent: '',
    children: [],
    parent: null,
    attrs: {},
    listeners: {},
    setAttribute(k, v) { this.attrs[k] = String(v); },
    appendChild(child) { child.parent = this; this.children.push(child); return child; },
    addEventListener(type, fn) { this.listeners[type] = fn; },
    remove() { if (this.parent) this.parent.children = this.parent.children.filter((c) => c !== this); this.parent = null; }
  };
  return node;
}

function findById(node, id) {
  if (!node) return null;
  if (node.id === id) return node;
  for (const c of node.children || []) {
    const hit = findById(c, id);
    if (hit) return hit;
  }
  return null;
}

function allText(node) {
  return [node.textContent || ''].concat((node.children || []).map(allText)).join(' ');
}

function findByTag(node, tag) {
  if (node.tagName === tag) return node;
  for (const c of node.children || []) {
    const hit = findByTag(c, tag);
    if (hit) return hit;
  }
  return null;
}

function makeBrowser(opts) {
  const o = Object.assign({ width: 1366, height: 1024, coarse: false, standalone: false, wpf: false }, opts);
  const store = new Map();
  const body = makeElement('body');
  const docEl = makeElement('html');
  docEl.classList = makeClassList();
  docEl.dataset = {};
  docEl.style = { setProperty() {} };
  docEl.clientWidth = o.width;
  docEl.clientHeight = o.height;
  const document = {
    readyState: 'complete',
    documentElement: docEl,
    body,
    createElement: makeElement,
    getElementById: (id) => findById(body, id),
    addEventListener() {},
    querySelector() { return null; },
    querySelectorAll() { return []; }
  };
  const win = {
    innerWidth: o.width,
    innerHeight: o.height,
    document,
    navigator: { userAgent: o.ua, platform: o.platform || '', maxTouchPoints: o.touch || 0, standalone: o.standalone },
    location: { search: '', protocol: 'https:', hostname: 'example.test' },
    localStorage: {
      getItem: (k) => (store.has(k) ? store.get(k) : null),
      setItem: (k, v) => store.set(k, String(v)),
      removeItem: (k) => store.delete(k)
    },
    matchMedia: (q) => ({ matches: (/coarse/.test(q) && o.coarse) || (/standalone/.test(q) && o.standalone) }),
    addEventListener() {},
    setTimeout: () => 0,
    clearTimeout() {},
    setInterval: () => 0,
    URLSearchParams,
    console
  };
  if (o.wpf) win.__isMinNoteWebView2 = true;
  win.window = win;
  win.globalThis = win;
  vm.createContext(win);
  return { win, store };
}

function loadEnvPure() {
  const ctx = vm.createContext({ console });
  vm.runInContext(ENV_SRC, ctx, { filename: 'minnote-mobile-env.js' });
  return ctx.__minnoteMobileEnv;
}

// ---------------------------------------------------------------------------
// Fake service worker runtime
// ---------------------------------------------------------------------------
function makeSwRuntime(networkPlan) {
  const listeners = {};
  const cache = new Map();
  const fetchCalls = [];
  const origin = 'https://example.test';
  const base = origin + '/minnotee/';
  const keyOf = (req) => new URL(typeof req === 'string' ? req : req.url, base).href;
  const cacheApi = {
    put: async (req, res) => { cache.set(keyOf(req), await res.text()); },
    add: async () => {}
  };
  const ctx = {
    console,
    URL,
    Response,
    Promise,
    setTimeout: (fn) => setTimeout(fn, 0), // collapse the network timeout for tests
    clearTimeout,
    caches: {
      open: async () => cacheApi,
      match: async (req) => {
        const k = keyOf(req);
        return cache.has(k) ? new Response(cache.get(k), { status: 200 }) : undefined;
      },
      keys: async () => [],
      delete: async () => true
    },
    fetch: (input, init) => {
      const url = typeof input === 'string' ? input : input.url;
      fetchCalls.push({ input, init, url });
      const plan = networkPlan(url);
      if (plan === 'fail') return Promise.reject(new TypeError('offline'));
      if (plan === 'hang') return new Promise(() => {});
      return Promise.resolve(new Response(plan, { status: 200 }));
    }
  };
  ctx.self = {
    location: { origin, href: base + 'sw-mobile.js' },
    addEventListener: (type, fn) => { listeners[type] = fn; },
    skipWaiting() {},
    clients: { claim() {} }
  };
  vm.createContext(ctx);
  vm.runInContext(SW_SRC, ctx, { filename: 'sw-mobile.js' });

  async function request(relUrl, mode) {
    const req = { url: new URL(relUrl, base).href, method: 'GET', mode: mode || 'cors' };
    let responded = null;
    listeners.fetch({ request: req, respondWith: (p) => { responded = p; } });
    assert(responded, `SW did not respond to ${relUrl}`);
    const res = await responded;
    return res && res.status === 200 ? res.text() : null;
  }
  return { request, cache, fetchCalls, base };
}

async function flushMicrotasks() {
  for (let i = 0; i < 5; i++) await new Promise((r) => setImmediate(r));
}

async function waitFor(cond, label) {
  const deadline = Date.now() + 2000; // WebCrypto digests resolve on the libuv thread pool
  while (Date.now() < deadline) {
    if (cond()) return;
    await new Promise((r) => setTimeout(r, 5));
  }
  throw new Error('condition never met: ' + label);
}

// ---------------------------------------------------------------------------
// Real minnote-mobile-license.js against a fake Supabase (no network, no real claims)
// ---------------------------------------------------------------------------
function makeRichElement(tag) {
  const node = makeElement(tag);
  node.classList = makeClassList();
  node.style = {};
  node.dataset = {};
  const subs = new Map();
  node.querySelector = (sel) => {
    if (!subs.has(sel)) subs.set(sel, makeRichElement('stub'));
    return subs.get(sel);
  };
  return node;
}

function loadLicense(fakeFetch) {
  const { win } = makeBrowser({ ua: UA.ipadDesktopMode, platform: 'MacIntel', touch: 5, standalone: true });
  win.document.createElement = makeRichElement;
  win.document.documentElement.classList = makeClassList();
  Object.assign(win, {
    crypto: require('crypto').webcrypto,
    TextEncoder,
    TextDecoder,
    atob,
    btoa,
    AbortController,
    URL,
    Response,
    setTimeout,
    clearTimeout,
    fetch: fakeFetch
  });
  vm.runInContext(LICENSE_SRC, win, { filename: 'minnote-mobile-license.js' });
  return win.__minnoteMobileLicense;
}

function supabaseReply(url) {
  if (/\/rpc\/get_license$/.test(url)) {
    return new Response('null', { status: 200, headers: { date: new Date().toUTCString() } }); // device not registered
  }
  const err = new Error('The operation was aborted.');
  err.name = 'AbortError'; // claim-trial cold start longer than the client timeout
  throw err;
}

async function main() {
  console.log('[test_ipad_pwa] iPad / iPhone PWA trial & update invariants...');
  const env = loadEnvPure();

  await test('1. iPadOS Safari (reports Macintosh + touch) → iPad, tablet, mobile UI forced', () => {
    const d = env.classifyDevice({ ua: UA.ipadDesktopMode, platform: 'MacIntel', maxTouchPoints: 5, width: 1376 });
    assert(d.isIpad && d.isIos, 'must detect iPad');
    eq(d.formFactor, 'tablet', '13" landscape form factor');
    eq(d.deviceKind, 'ipad', 'deviceKind');
    assert(d.forceMobileUi, 'iPad with trackpad must still get mobile UI');
  });

  await test('2. Real Mac (no touch points) is NOT an iPad', () => {
    const d = env.classifyDevice({ ua: UA.mac, platform: 'MacIntel', maxTouchPoints: 0, width: 1440 });
    assert(!d.isIpad && !d.isIos && !d.forceMobileUi, 'Mac must stay desktop');
    eq(d.formFactor, 'desktop', 'Mac form factor');
  });

  await test('3. iPad Split View / Slide Over (narrow) → phone layout; legacy iPad UA → iPad', () => {
    eq(env.classifyDevice({ ua: UA.ipadDesktopMode, platform: 'MacIntel', maxTouchPoints: 5, width: 375 }).formFactor, 'phone', 'Slide Over');
    assert(env.classifyDevice({ ua: UA.ipadLegacy, maxTouchPoints: 5, width: 1024 }).isIpad, 'legacy UA');
  });

  await test('4. iPhone / Android phone / Android tablet / Windows classification', () => {
    const ip = env.classifyDevice({ ua: UA.iphone, maxTouchPoints: 5, width: 393 });
    assert(ip.isIphone && ip.isIos && !ip.isIpad, 'iPhone');
    eq(ip.formFactor, 'phone', 'iPhone form factor');
    const ap = env.classifyDevice({ ua: UA.androidPhone, maxTouchPoints: 5, width: 412 });
    eq(ap.deviceKind, 'android', 'Android phone kind');
    assert(!ap.forceMobileUi, 'Android keeps the width/pointer rule (DeX safe)');
    const at = env.classifyDevice({ ua: UA.androidTablet, maxTouchPoints: 5, width: 1280 });
    eq(at.formFactor, 'tablet', 'Android tablet wider than 1180');
    const win = env.classifyDevice({ ua: UA.windows, platform: 'Win32', maxTouchPoints: 0, width: 1920 });
    assert(!win.isIos && !win.isAndroid && win.formFactor === 'desktop', 'Windows desktop');
  });

  await test('5. Install card shows only on iOS web not yet on Home Screen, respects snooze', () => {
    const ipad = env.classifyDevice({ ua: UA.ipadDesktopMode, platform: 'MacIntel', maxTouchPoints: 5, width: 1024 });
    const installed = env.classifyDevice({ ua: UA.ipadDesktopMode, platform: 'MacIntel', maxTouchPoints: 5, width: 1024, navigatorStandalone: true });
    const android = env.classifyDevice({ ua: UA.androidPhone, maxTouchPoints: 5, width: 412 });
    const now = 1765000000000;
    assert(env.shouldShowIosInstallHint(ipad, { nowMs: now }), 'Safari tab must show card');
    assert(!env.shouldShowIosInstallHint(installed, { nowMs: now }), 'installed app must not');
    assert(!env.shouldShowIosInstallHint(ipad, { nowMs: now, isWpf: true }), 'WPF must not');
    assert(!env.shouldShowIosInstallHint(ipad, { nowMs: now, isNative: true }), 'Capacitor must not');
    assert(!env.shouldShowIosInstallHint(android, { nowMs: now }), 'Android must not');
    assert(!env.shouldShowIosInstallHint(ipad, { nowMs: now, dismissedUntilMs: now + 1000 }), 'snoozed');
    assert(env.shouldShowIosInstallHint(ipad, { nowMs: now, dismissedUntilMs: now - 1 }), 'snooze expired');
  });

  await test('6. Zalo / Facebook in-app browser: first step says open in Safari', () => {
    const d = env.classifyDevice({ ua: UA.ipadZalo, platform: 'MacIntel', maxTouchPoints: 5, width: 1024 });
    assert(d.isInAppBrowser && d.inAppName === 'Zalo', 'detect Zalo');
    const steps = env.getIosInstallSteps(d);
    assert(/Safari/.test(steps[0]) && /Zalo/.test(steps[0]), 'first step must redirect to Safari');
    assert(steps.some((s) => /Thêm vào MH chính/.test(s)), 'must mention Add to Home Screen');
  });

  await test('7. DOM: card appears on iPad Safari, "Để sau" snoozes 3 days & removes it', () => {
    const { win, store } = makeBrowser({ ua: UA.ipadDesktopMode, platform: 'MacIntel', touch: 5 });
    vm.runInContext(ENV_SRC, win, { filename: 'minnote-mobile-env.js' });
    const card = win.document.getElementById('mn-ios-install-hint');
    assert(card, 'card must be appended to body');
    assert(/Cài MinNote lên iPad/.test(allText(card)), 'title must name iPad');
    const btn = findByTag(card, 'BUTTON');
    assert(btn && btn.listeners.click, 'snooze button');
    const before = Date.now();
    btn.listeners.click();
    assert(!win.document.getElementById('mn-ios-install-hint'), 'card removed');
    const until = Number(store.get('mn_ios_install_hint_until_v1'));
    assert(until >= before + 3 * 86400000 - 1000, 'snooze ≈ 3 days');
  });

  await test('8. DOM: no card in the installed app, on Windows WPF, or on Windows Chrome', () => {
    const cases = [
      makeBrowser({ ua: UA.ipadDesktopMode, platform: 'MacIntel', touch: 5, standalone: true }),
      makeBrowser({ ua: UA.windows, platform: 'Win32', wpf: true }),
      makeBrowser({ ua: UA.windows, platform: 'Win32' })
    ];
    for (const { win } of cases) {
      vm.runInContext(ENV_SRC, win, { filename: 'minnote-mobile-env.js' });
      assert(!win.document.getElementById('mn-ios-install-hint'), 'card must not show: ' + win.navigator.userAgent);
    }
  });

  await test('9. Bridge: iPad 13" + trackpad (pointer fine) gets mn-mobile-ui + mn-mobile-tablet', () => {
    const { win } = makeBrowser({ ua: UA.ipadDesktopMode, platform: 'MacIntel', touch: 5, width: 1376, coarse: false });
    vm.runInContext(ENV_SRC, win, { filename: 'minnote-mobile-env.js' });
    vm.runInContext(BRIDGE_SRC, win, { filename: 'minnote-mobile-bridge.js' });
    const html = win.document.documentElement;
    assert(html.classList.contains('mn-mobile-ui'), 'mn-mobile-ui');
    assert(html.classList.contains('mn-mobile-tablet'), 'mn-mobile-tablet');
    assert(!html.classList.contains('mn-mobile-phone'), 'not phone');
    assert(html.classList.contains('mn-ios-device'), 'mn-ios-device');
    eq(html.dataset.mobileDevice, 'ipad', 'data-mobile-device');
    eq(html.dataset.mobilePlatform, 'web', 'PWA platform stays web');
    assert(win.__minnoteMobilePlatform.isMobileUi(), 'isMobileUi()');
  });

  await test('10. Bridge: Windows desktop browser and WPF stay desktop (no mobile classes)', () => {
    for (const wpf of [false, true]) {
      const { win } = makeBrowser({ ua: UA.windows, platform: 'Win32', width: 1920, wpf });
      vm.runInContext(ENV_SRC, win, { filename: 'minnote-mobile-env.js' });
      vm.runInContext(BRIDGE_SRC, win, { filename: 'minnote-mobile-bridge.js' });
      const html = win.document.documentElement;
      assert(!html.classList.contains('mn-mobile-ui') && !html.classList.contains('mn-mobile-tablet'), 'desktop wpf=' + wpf);
    }
  });

  await test('11. Bridge still works without the env module (old cached index.html)', () => {
    const { win } = makeBrowser({ ua: UA.androidPhone, touch: 5, width: 412, height: 915, coarse: true });
    vm.runInContext(BRIDGE_SRC, win, { filename: 'minnote-mobile-bridge.js' });
    const html = win.document.documentElement;
    assert(html.classList.contains('mn-mobile-ui') && html.classList.contains('mn-mobile-phone'), 'phone classes');
  });

  await test('12. Update sheet only shows APK size on Android', () => {
    assert(/plat === 'android' && data\.apkSize > 0/.test(BRIDGE_SRC), 'APK size must be Android-only');
  });

  await test('13. SW: JS served fresh from network when online (no new-HTML/old-JS mix)', async () => {
    const sw = makeSwRuntime((url) => (url.endsWith('.js') ? 'NEW-JS' : 'NEW'));
    sw.cache.set(sw.base + 'assets/index-CTbULhps.js', 'OLD-JS');
    eq(await sw.request('assets/index-CTbULhps.js'), 'NEW-JS', 'online response');
    await flushMicrotasks();
    eq(sw.cache.get(sw.base + 'assets/index-CTbULhps.js'), 'NEW-JS', 'cache refreshed');
  });

  await test('14. SW: offline falls back to cache; navigation falls back to index.html', async () => {
    const sw = makeSwRuntime(() => 'fail');
    sw.cache.set(sw.base + 'assets/minnote-mobile-env.js', 'CACHED-ENV');
    sw.cache.set(sw.base + 'index.html', 'CACHED-INDEX');
    eq(await sw.request('assets/minnote-mobile-env.js'), 'CACHED-ENV', 'asset offline');
    eq(await sw.request('?from=homescreen', 'navigate'), 'CACHED-INDEX', 'navigation offline');
  });

  await test('15. SW: slow network serves cached copy after timeout', async () => {
    const sw = makeSwRuntime(() => 'hang');
    sw.cache.set(sw.base + 'index.html', 'CACHED-INDEX');
    eq(await sw.request('index.html', 'navigate'), 'CACHED-INDEX', 'timeout fallback');
  });

  await test('16. SW: navigations are refetched by URL string (never Request + init)', async () => {
    const sw = makeSwRuntime(() => 'NEW-INDEX');
    eq(await sw.request('index.html', 'navigate'), 'NEW-INDEX', 'navigation online');
    const call = sw.fetchCalls[0];
    eq(typeof call.input, 'string', 'fetch input type for navigate');
    eq(call.init && call.init.cache, 'no-cache', 'revalidate');
  });

  await test('17. SW: images stay cache-first; mobile-build.json?t= is never cached', async () => {
    const sw = makeSwRuntime(() => 'NET');
    sw.cache.set(sw.base + 'assets/icons/icon-192.png', 'CACHED-PNG');
    eq(await sw.request('assets/icons/icon-192.png'), 'CACHED-PNG', 'png from cache');
    eq(await sw.request('mobile-build.json?t=123'), 'NET', 'build json from network');
    await flushMicrotasks();
    assert(![...sw.cache.keys()].some((k) => /mobile-build\.json/.test(k)), 'mobile-build.json must not be cached');
  });

  await test('18. Wiring: env script before bridge, in SW shell, CACHE_VERSION stampable', () => {
    const envIdx = INDEX_HTML.indexOf('./assets/minnote-mobile-env.js');
    const bridgeIdx = INDEX_HTML.indexOf('./assets/minnote-mobile-bridge.js');
    assert(envIdx > 0 && envIdx < bridgeIdx, 'env must load before bridge');
    assert(!/minnote-mobile-env\.js"\s+(defer|async)/.test(INDEX_HTML), 'env must be synchronous');
    assert(SW_SRC.includes("'./assets/minnote-mobile-env.js'"), 'SW CORE_SHELL');
    assert(/const CACHE_VERSION = '[^']+'/.test(SW_SRC), 'CACHE_VERSION format for mobile_build_pwa.js');
  });

  await test('19. CI: GitHub Pages deploy for iPad is opt-in (repo variable) and main-only', () => {
    assert(/upload-pages-artifact@v\d+[\s\S]*?path: dist\/mobile\/MinNote_Mobile_PWA/.test(RELEASE_YML), 'artifact path');
    const gates = RELEASE_YML.match(/vars\.MINNOTE_PWA_PAGES == 'true' && github\.ref == 'refs\/heads\/main'/g) || [];
    eq(gates.length, 2, 'both upload step and deploy job gated');
    assert(/pwa-pages:[\s\S]*?pages: write[\s\S]*?id-token: write[\s\S]*?deploy-pages@v\d+/.test(RELEASE_YML), 'deploy job permissions');
  });

  await test('20. Trial: slow claim-trial shows "Đang kết nối" (still locked), not "chưa được cấp quyền"', async () => {
    const lic = loadLicense(async (url) => supabaseReply(url));
    await waitFor(() => lic.getState().ready, 'license ready');
    const st = lic.getState();
    assert(st.locked && !st.allowed, 'must stay fail-closed while offline/slow');
    eq(st.title, 'Đang kết nối máy chủ bản quyền', 'lock title');
    assert(/tự thử lại/.test(st.reason), 'reason must say it retries');
    assert(/^[0-9A-F]{4}-[0-9A-F]{4}-[0-9A-F]{4}$/.test(st.machineId), 'device code format');
  });

  await test('21. Trial: overlapping checks (15 s tick + focus + button) coalesce into one follow-up', async () => {
    const calls = { lic: 0, claim: 0 };
    let release = null;
    const gate = new Promise((r) => { release = r; });
    const lic = loadLicense(async (url) => {
      if (/get_license$/.test(url)) {
        calls.lic++;
        if (calls.lic === 1) await gate; // boot() check hangs on a slow network
      } else {
        calls.claim++;
      }
      return supabaseReply(url);
    });
    await waitFor(() => calls.lic === 1, 'boot check reached the network');
    const followUps = [lic.refresh(false), lic.refresh(false), lic.refresh(true)];
    eq(followUps[0], followUps[2], 'callers during a run share one follow-up promise');
    release();
    await Promise.all(followUps);
    eq(calls.lic, 2, 'get_license calls (boot + ONE follow-up)');
    eq(calls.claim, 2, 'claim-trial calls');
  });

  await test('22. Trial: Edge Function timeout covers cold starts (>= 15 s)', () => {
    const m = /const EDGE_TIMEOUT_MS = (\d+) \* 1000;/.exec(LICENSE_SRC);
    assert(m && Number(m[1]) >= 15, 'EDGE_TIMEOUT_MS must be >= 15 s');
    assert(/setTimeout\(function \(\) \{ controller\.abort\(\); \}, EDGE_TIMEOUT_MS\)/.test(LICENSE_SRC), 'callSupabaseEdge must use it');
  });

  await test('23. No window.alert / confirm / prompt in new mobile code', () => {
    for (const [name, src] of [['env', ENV_SRC], ['sw', SW_SRC], ['license', LICENSE_SRC]]) {
      assert(!/\b(?:window\.)?(?:alert|confirm|prompt)\s*\(/.test(src), name + ' uses a native dialog');
    }
  });

  console.log(`\n[test_ipad_pwa] ${passed} passed, ${failed} failed`);
  process.exit(failed ? 1 : 0);
}

main().catch((err) => {
  console.error('[test_ipad_pwa] crashed:', err);
  process.exit(1);
});
/* [DM-COPYRIGHT-CORE: DoMiinhMath] Copyright (c) 2026 Đỗ Miinh Math — MinNote Proprietary (TDM-Reservation: 1). */
