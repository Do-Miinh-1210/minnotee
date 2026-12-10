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

const CACHE_VERSION = '0.1.0.14';
const CACHE_NAME = 'minnote-mobile-pwa-v' + CACHE_VERSION;
const CORE_SHELL = [
  './',
  './index.html',
  './manifest.webmanifest',
  './favicon.png',
  './katex.min.css',
  './katex.min.js',
  './assets/minnote-mobile.css',
  './assets/minnote-mobile-bridge.js',
  './assets/minnote-mobile-license.js',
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

function isNetworkFirstAsset(pathname) {
  return (
    pathname.endsWith('/index.html') ||
    pathname.endsWith('/mobile-build.json') ||
    pathname.endsWith('/manifest.webmanifest') ||
    pathname.endsWith('/sw-mobile.js') ||
    pathname.endsWith('/assets/minnote-mobile-bridge.js') ||
    pathname.endsWith('/assets/minnote-mobile-license.js') ||
    pathname.endsWith('/assets/minnote-mobile.css') ||
    pathname.endsWith('/assets/minnote-vault.js')
  );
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

  // Navigation & critical mobile shell: network-first with cached fallback
  if (req.mode === 'navigate' || isNetworkFirstAsset(url.pathname)) {
    event.respondWith(
      fetch(req, { cache: 'no-cache' })
        .then((res) => {
          if (res && res.ok) {
            const copy = res.clone();
            caches.open(CACHE_NAME).then((c) => c.put(req, copy)).catch(() => {});
          }
          return res;
        })
        .catch(() => caches.match(req).then((c) => c || (req.mode === 'navigate' ? caches.match('./index.html') : undefined)))
    );
    return;
  }

  // Static assets: stale-while-revalidate for fast offline mobile startup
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
