'use strict';
/* Real browser: P4.0, P5.0-r1, P5.0-r2 P5.1, P6.0, P6.1-r1, P6.1-r2 each upgrade to P7.0 at the same address. */
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),http=require('node:http'),{execFileSync}=require('node:child_process'),{chromium}=require('playwright');
const root=path.resolve(__dirname,'..'),baselines=[['5a8a68d95f8927b968c6f82cbd217d7d12eb8ed3','2026-12-12-p4.0-r33','sw-p4-0.js'],['7f2fd7a9378545cd6f803694bfaa987e61d3dc3a','2026-12-19-p5.0-r1','sw-p5-0.js'],['b0a9a08236a4e47263b1b1074d09ccc1d368c082','2026-12-19-p5.0-r2','sw-p5-0.js'],['44058228ebfdf5dae819eb9c32925fb57fab6da7','2026-12-19-p5.1-r1','sw-p5-1.js'],['aceede2b36be5746727764cb59d2c3d736deaaf2','2026-12-19-p6.0-r1','sw-p6-0.js'],['e4a17f72870ab2f4c299bdd83a5c03e8f04515b4','2026-12-25-p6.1-r1','sw-p6-1.js'],['a30c77726e9312304ed8865bfe7df4dd8f5c5456','2026-12-25-p6.1-r2','sw-p6-1-r2.js']];let base;
const oldFile=f=>{try{return execFileSync('git',['show',base+':scout-beta/rebuild/'+f])}catch{return null}};
let mode='old';
const server=http.createServer((req,res)=>{try{const file=new URL(req.url,'http://127.0.0.1').pathname.slice(1)||'index.html';if(!/^[a-z0-9.\-]+$/.test(file))throw Error();const buf=mode==='old'?oldFile(file):fs.readFileSync(path.join(root,file));if(!buf)throw Error();res.setHeader('content-type',file.endsWith('.html')?'text/html; charset=utf-8':file.endsWith('.js')?'application/javascript':file.endsWith('.svg')?'image/svg+xml':file.endsWith('.png')?'image/png':'application/json');res.setHeader('cache-control','no-store');res.end(buf)}catch{res.statusCode=404;res.end()}});
(async()=>{let browser;try{
 await new Promise(r=>server.listen(0,'127.0.0.1',r));const url='http://127.0.0.1:'+server.address().port+'/index.html';
 browser=await chromium.launch();for(const [commit,oldBuild,oldWorker] of baselines){base=commit;mode='old';assert.ok(oldFile(oldWorker),'baseline commit must be available (git fetch '+base+')');const ctx=await browser.newContext(),page=await ctx.newPage(),errors=[];page.on('pageerror',e=>errors.push(String(e)));
 const saved=()=>page.waitForFunction(()=>document.querySelector('#saveState')?.textContent.startsWith('Сохранено')&&document.querySelector('#writerNotice').hidden);
 await page.goto(url);await page.waitForFunction(worker=>navigator.serviceWorker.controller?.scriptURL.endsWith(worker),oldWorker);await saved();
 await page.locator('#winA').evaluate(b=>b.click());await saved();await page.locator('#winB').evaluate(b=>b.click());await saved();
 assert.equal(await page.locator('meta[name=volleyscout-build]').getAttribute('content'),oldBuild);
 mode='new';await page.reload();await saved();
 assert.equal(await page.locator('meta[name=volleyscout-build]').getAttribute('content'),'2026-12-26-p7.0-r1');
 assert.match(await page.locator('#score').innerText(),/1\s*:\s*1/);
 await page.waitForFunction(()=>navigator.serviceWorker.controller?.scriptURL.endsWith('sw-p7-0.js'),null,{timeout:20000}).catch(async()=>{await page.reload();await page.waitForFunction(()=>navigator.serviceWorker.controller?.scriptURL.endsWith('sw-p7-0.js'))});
 await page.reload();await saved();const caches=await page.evaluate(()=>caches.keys());assert.deepEqual(caches.filter(k=>k.startsWith('scout-rebuild-shell-')),['scout-rebuild-shell-2026-12-26-p7.0-r1'],'old shell caches removed');
 await ctx.setOffline(true);await page.reload();await saved();
 assert.equal(await page.locator('meta[name=volleyscout-build]').getAttribute('content'),'2026-12-26-p7.0-r1');
 await page.locator('#winA').evaluate(b=>b.click());await saved();assert.match(await page.locator('#score').innerText(),/2\s*:\s*1/);
 assert.equal(await page.locator('link[rel=apple-touch-icon]').getAttribute('href'),'apple-touch-icon.png');
 assert.deepEqual(errors,[]);
 console.log('PASS '+oldBuild+' → P7.0: match retained, old caches removed, offline');await ctx.close()}
}finally{if(browser)await browser.close();server.close()}})().catch(e=>{console.error(e);process.exitCode=1});
