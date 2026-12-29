/* Say It SW v10: network-first HTML so updates always land; cache only as offline fallback. */
const C='sayit-v10';
self.addEventListener('install',e=>{self.skipWaiting();e.waitUntil(caches.open(C).then(c=>c.addAll(['./bank.js','./manifest.json','./icon-192.png','./icon-512.png'])))});
self.addEventListener('activate',e=>e.waitUntil((async()=>{
  const ks=await caches.keys();
  const old=ks.filter(k=>k!==C);
  await Promise.all(old.map(k=>caches.delete(k)));
  await self.clients.claim();
  /* upgrading from the old cache-first worker: reload open pages once onto fresh HTML */
  if(old.length){const cs=await self.clients.matchAll({type:'window'});for(const c of cs){try{await c.navigate(c.url)}catch(_){}}}
})()));
self.addEventListener('fetch',e=>{
  const req=e.request;
  if(req.method!=='GET')return;
  const url=new URL(req.url);
  const isHTML=req.mode==='navigate'||url.pathname.endsWith('/')||url.pathname.endsWith('index.html');
  if(isHTML){
    e.respondWith(fetch(req,{cache:'no-store'}).then(r=>{
      const copy=r.clone();caches.open(C).then(c=>c.put('./index.html',copy));return r;
    }).catch(()=>caches.match('./index.html')));
    return;
  }
  e.respondWith(caches.match(req).then(hit=>{
    const net=fetch(req).then(r=>{if(r.ok){const copy=r.clone();caches.open(C).then(c=>c.put(req,copy))}return r}).catch(()=>hit);
    return hit||net;
  }));
});
