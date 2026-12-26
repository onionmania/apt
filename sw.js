// 화면 파일만 보관한다. 항상 새 버전을 먼저 받고, 연결이 안 될 때만 저장분을 쓴다.
const CACHE="apt-shell-1";
self.addEventListener("install",e=>{self.skipWaiting();e.waitUntil(caches.open(CACHE).then(c=>c.addAll(["./","manifest.webmanifest","icons/icon-192.png"])))});
self.addEventListener("activate",e=>e.waitUntil(self.clients.claim()));
self.addEventListener("fetch",e=>{
  const u=new URL(e.request.url);
  if(e.request.method!=="GET"||u.origin!==location.origin)return; // 거래 자료 요청은 건드리지 않는다
  const key=e.request.mode==="navigate"?"./":e.request;
  e.respondWith(fetch(e.request,{cache:"no-cache"}).then(r=>{if(r.ok){const copy=r.clone();caches.open(CACHE).then(c=>c.put(key,copy))}return r})
    .catch(()=>caches.match(key).then(r=>r||Response.error())));
});
