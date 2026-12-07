/*
 * Lappen's service worker: makes the app open without a connection.
 *
 * The lists themselves live on the device and sync when there is a connection;
 * that is handled by the app. This only keeps what is needed to start the app:
 * the pages that have been visited and the scripts, styles and fonts they use.
 *
 * Bump VERSION to throw away everything cached by an older version.
 */
const VERSION = "v3";
const STATIC = `lappen-static-${VERSION}`;
const PAGES = `lappen-pages-${VERSION}`;
const MAX_PAGES = 80;
const MAX_STATIC = 300;
/** How long to wait for the network before showing what is cached. */
const PATIENCE_MS = 3000;

const isStatic = (url) =>
  url.pathname.startsWith("/_next/static/") || url.pathname.startsWith("/icons/") || /\.(?:woff2?|png|svg|ico)$/.test(url.pathname);

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(PAGES)
      .then((cache) => cache.addAll(["/", "/kampanjer"]))
      .catch(() => {})
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(keys.filter((k) => k.startsWith("lappen-") && k !== STATIC && k !== PAGES).map((k) => caches.delete(k))),
      )
      // Offers saved by an older version of this worker: no longer read, so let them go.
      .then(() => caches.open(PAGES))
      .then((cache) =>
        cache
          .keys()
          .then((requests) =>
            Promise.all(requests.filter((r) => new URL(r.url).pathname.startsWith("/api/")).map((r) => cache.delete(r))),
          ),
      )
      .catch(() => {})
      .then(() => self.clients.claim()),
  );
});

async function trim(cacheName, max) {
  const cache = await caches.open(cacheName);
  const keys = await cache.keys();
  // Oldest entries first.
  await Promise.all(keys.slice(0, Math.max(0, keys.length - max)).map((k) => cache.delete(k)));
}

async function put(cacheName, request, response) {
  if (!response || !response.ok || response.type === "opaque") return;
  const cache = await caches.open(cacheName);
  await cache.put(request, response);
}

/** Scripts, styles and fonts never change under the same address: the cached copy is always right. */
async function cacheFirst(request) {
  const cached = await caches.match(request, { ignoreVary: true });
  if (cached) return cached;
  const response = await fetch(request);
  put(STATIC, request, response.clone()).then(() => trim(STATIC, MAX_STATIC));
  return response;
}

/**
 * Pages (never /api/): fresh when the network answers in time, otherwise the copy from last
 * time. A slow answer still updates the copy for next time.
 */
async function networkFirst(request, fallbackUrl) {
  const cached = await caches.match(request, { ignoreVary: true });
  const fromNetwork = fetch(request).then((response) => {
    put(PAGES, request, response.clone()).then(() => trim(PAGES, MAX_PAGES));
    return response;
  });
  if (!cached) {
    try {
      return await fromNetwork;
    } catch (error) {
      const fallback = fallbackUrl && (await caches.match(fallbackUrl, { ignoreVary: true }));
      if (fallback) return fallback;
      throw error;
    }
  }
  const slow = new Promise((resolve) => setTimeout(() => resolve(null), PATIENCE_MS));
  const first = await Promise.race([fromNetwork.catch(() => null), slow]);
  return first ?? cached;
}

self.addEventListener("fetch", (event) => {
  const request = event.request;
  if (request.method !== "GET") return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  if (isStatic(url)) {
    event.respondWith(cacheFirst(request));
    return;
  }
  // Lists and offers are the app's job and never answered from a cache here. The app keeps
  // its own copy of the offers for when there is no connection; a copy kept here was
  // shown in place of a slow answer, and on a Monday that was last week's offers.
  if (url.pathname.startsWith("/api/")) return;
  // A page that was never visited has nothing cached: fall back to the home page,
  // which is always there and knows the lists on this device.
  event.respondWith(networkFirst(request, request.mode === "navigate" ? "/" : undefined));
});

/**
 * A page's document asks for its own data as soon as it loads, with a request
 * written into the document itself. Without that answer the page stays blank,
 * so whenever a document is stored, its data request is made and stored too.
 * The request is read from the document rather than guessed.
 */
async function storePageData(pageUrl, document) {
  try {
    const html = await document.text();
    const found = /__NEXT_CLIENT_RESUME=fetch\(location\.pathname\+'(\?_rsc=[\w-]+)',\{[^}]*headers:\{([^}]*)\}/.exec(html);
    if (!found) return;
    const headers = {};
    for (const pair of found[2].matchAll(/'([\w-]+)':\s*'([^']*)'/g)) headers[pair[1]] = pair[2];
    const request = new Request(pageUrl.origin + pageUrl.pathname + found[1], { headers, credentials: "same-origin" });
    if (await caches.match(request, { ignoreVary: true })) return;
    const response = await fetch(request);
    // Asked the wrong way, the server answers with a whole page. Never store that as data.
    if (!(response.headers.get("content-type") ?? "").includes("text/x-component")) return;
    await put(PAGES, request, response);
  } catch {
    // Offline or changed: the page will ask for it itself next time it is online.
  }
}

/**
 * The page tells us what it has loaded and which page it is on. The first visit
 * happens before this worker is in control, and the app moves between pages
 * without loading them as documents, so without this a page could be missing
 * from the cache the first time it is needed offline.
 */
self.addEventListener("message", (event) => {
  const data = event.data;
  if (!data || data.type !== "cache" || !Array.isArray(data.urls)) return;
  event.waitUntil(
    Promise.all(
      data.urls.slice(0, 200).map(async (raw) => {
        try {
          const url = new URL(raw, self.location.origin);
          if (url.origin !== self.location.origin || url.pathname.startsWith("/api/")) return;
          // Data requests are told apart by headers that cannot be seen from here; see storePageData.
          if (url.searchParams.has("_rsc")) return;
          const request = new Request(url.href);
          let response = await caches.match(request, { ignoreVary: true });
          if (!response) {
            response = await fetch(request);
            await put(isStatic(url) ? STATIC : PAGES, request, response.clone());
          }
          if (!isStatic(url) && response.ok) await storePageData(url, response);
        } catch {
          // Offline, or the address is gone: nothing to cache.
        }
      }),
    ),
  );
});
