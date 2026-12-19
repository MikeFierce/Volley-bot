'use strict';
/* Real browser: an installed release-candidate shell (P4.0, sw-p4-0) updates to this build
 * (P5.0, sw-p5-0) at the same address without losing the confirmed match, then works offline. */
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),http=require('node:http'),{execFileSync}=require('node:child_process'),{chromium}=require('playwright');
const root=path.resolve(__dirname,'..'),base='5a8a68d95f8927b968c6f82cbd217d7d12eb8ed3';
const oldFile=f=>{try{return execFileSync('git',['show',base+':scout-beta/rebuild/'+f])}catch{return null}};
let mode='old';
const server=http.createServer((req,res)=>{try{const file=new URL(req.url,'http://127.0.0.1').pathname.slice(1)||'index.html';if(!/^[a-z0-9.\-]+$/.test(file))throw Error();const buf=mode==='old'?oldFile(file):fs.readFileSync(path.join(root,file));if(!buf)throw Error();res.setHeader('content-type',file.endsWith('.html')?'text/html; charset=utf-8':file.endsWith('.js')?'application/javascript':file.endsWith('.svg')?'image/svg+xml':file.endsWith('.png')?'image/png':'application/json');res.setHeader('cache-control','no-store');res.end(buf)}catch{res.statusCode=404;res.end()}});
(async()=>{let browser;try{
 assert.ok(oldFile('sw-p4-0.js'),'baseline commit must be available (git fetch '+base+')');
 await new Promise(r=>server.listen(0,'127.0.0.1',r));const url='http://127.0.0.1:'+server.address().port+'/index.html';
 browser=await chromium.launch();const ctx=await browser.newContext(),page=await ctx.newPage(),errors=[];page.on('pageerror',e=>errors.push(String(e)));
 const saved=()=>page.waitForFunction(()=>document.querySelector('#saveState')?.textContent.startsWith('Сохранено')&&document.querySelector('#writerNotice').hidden);
 await page.goto(url);await page.waitForFunction(()=>navigator.serviceWorker.controller?.scriptURL.endsWith('sw-p4-0.js'));await saved();
 await page.locator('#winA').evaluate(b=>b.click());await saved();await page.locator('#winB').evaluate(b=>b.click());await saved();
 assert.equal(await page.locator('meta[name=volleyscout-build]').getAttribute('content'),'2026-12-12-p4.0-r33');
 mode='new';await page.reload();await saved();
 assert.equal(await page.locator('meta[name=volleyscout-build]').getAttribute('content'),'2026-12-19-p5.0-r1');
 assert.match(await page.locator('#score').innerText(),/1\s*:\s*1/);
 await page.waitForFunction(()=>navigator.serviceWorker.controller?.scriptURL.endsWith('sw-p5-0.js'),null,{timeout:20000}).catch(async()=>{await page.reload();await page.waitForFunction(()=>navigator.serviceWorker.controller?.scriptURL.endsWith('sw-p5-0.js'))});
 await page.reload();await saved();const caches=await page.evaluate(()=>caches.keys());assert.deepEqual(caches.filter(k=>k.startsWith('scout-rebuild-shell-')),['scout-rebuild-shell-2026-12-19-p5.0-r1'],'old shell caches removed');
 await ctx.setOffline(true);await page.reload();await saved();
 assert.equal(await page.locator('meta[name=volleyscout-build]').getAttribute('content'),'2026-12-19-p5.0-r1');
 await page.locator('#winA').evaluate(b=>b.click());await saved();assert.match(await page.locator('#score').innerText(),/2\s*:\s*1/);
 assert.equal(await page.locator('link[rel=apple-touch-icon]').getAttribute('href'),'apple-touch-icon.png');
 assert.deepEqual(errors,[]);
 console.log('PASS installed P4.0 shell updates to P5.0, keeps the match, drops old caches, works offline');
}finally{if(browser)await browser.close();server.close()}})().catch(e=>{console.error(e);process.exitCode=1});
