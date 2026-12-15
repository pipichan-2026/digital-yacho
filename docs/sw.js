// デジタル野帳 Service Worker：圏外でもアプリを開けるよう本体をキャッシュする
// index.html などを更新したら CACHE の番号を上げる
// ※ 同じ github.io に別のアプリ（ワナ記録など）も置くので、消すのは自分（shell-length-）のキャッシュだけ
const PREFIX = 'shell-length-';
const CACHE = PREFIX + 'v25';
const ASSETS = [
  './',
  './index.html',
  './manifest.webmanifest',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/icon-maskable-512.png',
  './icons/apple-touch-icon.png'
];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(ASSETS)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', e => {
  e.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(k => k.startsWith(PREFIX) && k !== CACHE && k !== CACHE + '-fonts').map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

// 同じサイト内のGETだけを扱う（Apps ScriptへのPOSTには触らない）
// キャッシュを即返し、裏でネットから更新（電波の弱い現場でも待たされない）
self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const u = new URL(req.url);
  // 文字（Google Fonts）は一度読み込んだら保存して、圏外でも同じ書体で表示する
  if (u.hostname === 'fonts.googleapis.com' || u.hostname === 'fonts.gstatic.com') {
    e.respondWith(caches.open(CACHE + '-fonts').then(async cache => {
      const hit = await cache.match(req);
      if (hit) return hit;
      try { const res = await fetch(req); if (res && (res.ok || res.type === 'opaque')) cache.put(req, res.clone()); return res; }
      catch (err) { return Response.error(); }
    }));
    return;
  }
  if (u.origin !== self.location.origin) return;
  // 自分のフォルダの外（同じ github.io の別アプリ）には触らない
  if (!u.pathname.startsWith(new URL('./', self.registration.scope).pathname)) return;
  e.respondWith(
    caches.open(CACHE).then(async cache => {
      const cached = await cache.match(req, { ignoreSearch: true });
      const net = fetch(req).then(res => {
        if (res && res.ok) cache.put(req, res.clone());
        return res;
      }).catch(() => null);
      if (cached) { e.waitUntil(net); return cached; }
      const res = await net;
      return res || (req.mode === 'navigate' ? cache.match('./index.html') : Response.error());
    })
  );
});
