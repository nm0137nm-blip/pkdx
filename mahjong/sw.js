// 本体は通信できるとき最新版を取り、できないとき保存版で動かす。mortal/ は大きく変わらないので保存版を優先する
// mortal/ の中身を変えたら V を上げる
const V = 2, C = 'hitori-mahjong-' + V, CORE = ['./', 'manifest.webmanifest', 'icon.png'];
const BIG = ['mortal.mjs', 'worker.mjs', 'encoder.js', 'encoder_bg.wasm', 'sha256.mjs', 'ort.min.mjs', 'ort-wasm-simd-threaded.mjs', 'ort-wasm-simd-threaded.wasm'].map(f => 'mortal/' + f);
self.addEventListener('install', e => e.waitUntil((async () => {
  const c = await caches.open(C); await c.addAll(CORE);
  for (const f of BIG) await c.add(f).catch(() => { }); // 保存できなくても本体は使える
  await self.skipWaiting();
})()));
self.addEventListener('activate', e => e.waitUntil((async () => {
  for (const k of await caches.keys()) if (k.startsWith('hitori-mahjong') && k !== C) await caches.delete(k);
  await self.clients.claim();
})()));
self.addEventListener('fetch', e => {
  const q = e.request; if (q.method !== 'GET' || !q.url.startsWith(self.registration.scope)) return;
  e.respondWith((async () => {
    const c = await caches.open(C), hit = await c.match(q, { ignoreSearch: true });
    if (hit && q.url.includes('/mortal/')) return hit;
    try { const r = await fetch(q); if (r.ok) e.waitUntil(c.put(q, r.clone())); return r; }
    catch { return hit || c.match('./'); }
  })());
});
