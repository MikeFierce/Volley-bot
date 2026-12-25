/* Coherent, self-contained application shell. Never mix live HTML and core JS. */
const BUILD='2026-12-25-p6.1-r2',CACHE='scout-rebuild-shell-'+BUILD,INDEX=new URL('./index.html',self.registration.scope).href,ASSETS=['./manifest.webmanifest','./icon.svg'],ICONS=['./apple-touch-icon.png','./icon-192.png','./icon-512.png','./review-demo.mp4','./review-demo.webm'];
// PNG icons and demo videos are cached best-effort: a host that omits them must not block the offline shell.
const marker='<meta name="volleyscout-build" content="'+BUILD+'">';
async function checked(response){return response.ok&&(await response.clone().text()).includes(marker)}
self.addEventListener('install',event=>event.waitUntil((async()=>{const cache=await caches.open(CACHE),html=await fetch(INDEX,{cache:'reload'});if(!await checked(html))throw Error('Release shell mismatch');await cache.put(INDEX,html);await cache.addAll(ASSETS);await Promise.allSettled(ICONS.map(icon=>cache.add(icon)));await self.skipWaiting()})()));
// Old shells may re-open their cache while they still answer a request during the handover,
// so stale caches are removed on activation and again on every navigation.
const prefix='scout-rebuild-shell-',versionOrder=new Intl.Collator('en',{numeric:true});
const cleanup=async()=>{for(const key of await caches.keys())if(key.startsWith(prefix)&&versionOrder.compare(key.slice(prefix.length),BUILD)<0)await caches.delete(key)};
self.addEventListener('activate',event=>event.waitUntil((async()=>{await cleanup();await self.clients.claim()})()));
self.addEventListener('fetch',event=>{const r=event.request,u=new URL(r.url),scope=new URL(self.registration.scope);if(r.method!=='GET'||u.origin!==scope.origin||!u.pathname.startsWith(scope.pathname))return;
if(r.mode==='navigate'&&(u.pathname===new URL(INDEX).pathname||u.pathname===scope.pathname)){event.waitUntil(cleanup());event.respondWith((async()=>{const cache=await caches.open(CACHE);try{const response=await fetch(r,{cache:'no-store'});if(response.ok){const html=await response.clone().text();if(html.includes(marker))return response;const next=html.match(/<meta name="volleyscout-build" content="([^"]+)">/);if(next&&versionOrder.compare(next[1],BUILD)>0&&html.includes('data-module="engine"')&&html.includes('data-module="match"')&&html.includes('data-module="durable"'))return response}}catch{}return await cache.match(INDEX)||Response.error()})());return}
if([...ASSETS,...ICONS].some(path=>new URL(path,self.registration.scope).pathname===u.pathname))event.respondWith(caches.open(CACHE).then(async c=>await c.match(r,{ignoreSearch:true})||fetch(r)))});
