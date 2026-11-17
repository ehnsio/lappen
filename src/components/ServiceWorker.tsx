"use client";

import { usePathname } from "next/navigation";
import { useEffect } from "react";

/**
 * Registers the service worker that lets the app start without a connection,
 * and tells it what each page has loaded so it can keep a copy.
 * Only in production: in development a cache would serve stale code.
 */
export function ServiceWorker() {
  const pathname = usePathname();

  useEffect(() => {
    if (process.env.NODE_ENV !== "production" || !("serviceWorker" in navigator)) return;
    let cancelled = false;

    navigator.serviceWorker
      .register("/sw.js")
      .then(() => navigator.serviceWorker.ready)
      .then((registration) => {
        if (cancelled) return;
        const loaded = performance
          .getEntriesByType("resource")
          .map((entry) => entry.name)
          .filter((url) => url.startsWith(location.origin));
        registration.active?.postMessage({ type: "cache", page: location.pathname, urls: [location.pathname, ...loaded] });
      })
      .catch(() => {
        // No service worker: the app still works, just not offline.
      });

    return () => {
      cancelled = true;
    };
  }, [pathname]);

  return null;
}
