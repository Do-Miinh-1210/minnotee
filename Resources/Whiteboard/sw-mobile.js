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
/* MinNote Mobile PWA Offline Service Worker (Web/PWA only; inert on Windows WPF & Capacitor native) */
'use strict';

const CACHE_VERSION = '0.1.0.20';
const CACHE_NAME = 'minnote-mobile-pwa-v' + CACHE_VERSION;
const CORE_SHELL = [
  './',
  './index.html',
  './manifest.webmanifest',
  './favicon.png',
  './katex.min.css',
  './katex.min.js',
  './assets/minnote-mobile.css',
  './assets/minnote-mobile-env.js',
  './assets/minnote-mobile-bridge.js',
  './assets/minnote-mobile-license.js',
  './assets/minnote-license-settings.js',
  './assets/minnote-vault.js',
  './assets/index-BQ73TrLm.css',
  './assets/index-CTbULhps.js',
  './assets/ui-v2/minnote-ui-v2.css',
  './assets/ui-v2/minnote-signature-ui.css',
  './assets/casio-calc.css',
  './assets/casio-calc-engine.js',
  './assets/icons/icon-192.png',
  './assets/icons/icon-512.png'
];

self.addEventListener('message', (event) => {
  if (event && event.data && event.data.type === 'SKIP_WAITING') {
    self.skipWaiting();
  }
});

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then((cache) => Promise.allSettled(CORE_SHELL.map((url) => cache.add(url))))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

// Fonts / images / audio rarely change: stale-while-revalidate keeps startup fast.
// Code & markup (html, js, css, json) is network-first so a new release never runs
// new index.html against old cached scripts (iPad/iPhone PWA update path).
const STATIC_BINARY_RE = /\.(?:png|jpe?g|gif|webp|avif|svg|ico|woff2?|ttf|otf|eot|mp3|wav|ogg|m4a|mp4|webm|wasm)$/i;
const NETWORK_TIMEOUT_MS = 4000;

function isStaticBinary(pathname) {
  return STATIC_BINARY_RE.test(pathname);
}

// fetch(navigateRequest, init) throws in some engines; refetch navigations by URL instead.
function fetchFresh(req) {
  if (req.mode === 'navigate') {
    return fetch(req.url, { cache: 'no-cache', credentials: 'same-origin' }).then((res) => {
      if (!res || !res.redirected) return res;
      // Safari rejects redirected responses for navigations served by a service worker
      return res.blob().then((body) => new Response(body, { status: res.status, statusText: res.statusText, headers: res.headers }));
    });
  }
  return fetch(req, { cache: 'no-cache' });
}

function cachedFallback(req) {
  return caches.match(req).then((c) => c || (req.mode === 'navigate' ? caches.match('./index.html') : undefined));
}

function networkFirst(req) {
  return new Promise((resolve) => {
    let settled = false;
    const finish = (res) => {
      if (settled) return;
      settled = true;
      resolve(res || Response.error());
    };
    // Weak school Wi-Fi: after NETWORK_TIMEOUT_MS serve the cached copy if there is one
    const timer = setTimeout(() => {
      cachedFallback(req).then((c) => { if (c) finish(c); }).catch(() => {});
    }, NETWORK_TIMEOUT_MS);
    fetchFresh(req)
      .then((res) => {
        clearTimeout(timer);
        // mobile-build.json?t=<now> is a per-check cache-buster: caching it would grow the cache forever
        if (res && res.ok && !/\/mobile-build\.json$/i.test(new URL(req.url).pathname)) {
          const copy = res.clone();
          caches.open(CACHE_NAME).then((c) => c.put(req, copy)).catch(() => {});
        }
        finish(res);
      })
      .catch(() => {
        clearTimeout(timer);
        cachedFallback(req).then(finish).catch(() => finish(null));
      });
  });
}

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (!req || req.method !== 'GET') return;
  let url;
  try {
    url = new URL(req.url);
  } catch (_) {
    return;
  }
  if (url.origin !== self.location.origin) return;

  if (req.mode === 'navigate' || !isStaticBinary(url.pathname)) {
    event.respondWith(networkFirst(req));
    return;
  }

  // Static binary assets: stale-while-revalidate for fast offline mobile startup
  event.respondWith(
    caches.match(req).then((cached) => {
      const networkFetch = fetch(req)
        .then((res) => {
          if (res && res.ok && res.type === 'basic') {
            const copy = res.clone();
            caches.open(CACHE_NAME).then((c) => c.put(req, copy)).catch(() => {});
          }
          return res;
        })
        .catch(() => cached);
      return cached || networkFetch;
    })
  );
});
/* [DM-COPYRIGHT-CORE: DoMiinhMath] Copyright (c) 2026 Đỗ Miinh Math — MinNote Proprietary (TDM-Reservation: 1). */
