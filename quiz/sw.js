/* Coach AY Quiz app: keeps the app shell on the phone so it opens fast and survives a weak network.
   Always tries the network first, so updates show up straight away. Never caches the database. */
const CACHE = "ayquiz-v19";
const SHELL = ["/quiz/", "/quiz/index.html", "/quiz/host.html", "/quiz/qz.css?v=3", "/quiz/qz.js?v=2", "/quiz/icons/icon-192.png",
  "https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.45.4/dist/umd/supabase.js"];
self.addEventListener("install", e => { e.waitUntil(caches.open(CACHE).then(c => c.addAll(SHELL)).catch(() => {})); self.skipWaiting(); });
self.addEventListener("activate", e => { e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE).map(k => caches.delete(k))))); self.clients.claim(); });
self.addEventListener("fetch", e => {
  const u = new URL(e.request.url);
  if(e.request.method !== "GET" || u.hostname.endsWith("supabase.co")) return;
  e.respondWith(fetch(e.request).then(r => { if(r.ok && (u.origin === location.origin || u.hostname.includes("jsdelivr") || u.hostname.includes("cdnjs") || u.hostname.includes("fonts."))) { const c = r.clone(); caches.open(CACHE).then(ca => ca.put(e.request, c)); } return r; })
    .catch(() => caches.match(e.request, { ignoreSearch: true }).then(m => m || caches.match("/quiz/index.html"))));
});
