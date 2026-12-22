// Ostal Plan installé sur le téléphone : les fichiers de la page (jamais les plans) gardés pour s'ouvrir vite.
// Toujours le réseau d'abord ; la copie ne sert que si le PC ne répond pas. Les données (/api/) ne sont jamais gardées.
"use strict";
const CACHE = "ostal-plan-page-v1";
self.addEventListener("install", (e) => { self.skipWaiting(); });
self.addEventListener("activate", (e) => e.waitUntil((async () => {
  for (const nom of await caches.keys()) if (nom !== CACHE) await caches.delete(nom);
  await self.clients.claim();
})()));
self.addEventListener("fetch", (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== "GET" || url.origin !== self.location.origin || url.pathname.startsWith("/api/")) return;
  e.respondWith((async () => {
    const cache = await caches.open(CACHE);
    try {
      const r = await fetch(e.request);
      if (r.ok) cache.put(url.pathname, r.clone()).catch(() => {});
      return r;
    } catch (erreur) {
      const garde = await cache.match(url.pathname);
      if (garde) return garde;
      throw erreur;
    }
  })());
});
