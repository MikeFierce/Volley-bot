'use strict';
/* Release hardening in a real browser: always-visible rally bar, ace with reception error,
 * P1–P6 rotation basis, full DVW export from the UI, archive quota handling, phone layout. */
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),http=require('node:http'),{chromium}=require('playwright');
const {realisticMatch}=require('./realistic-match.cjs');
const root=path.resolve(__dirname,'..');
const types={'.html':'text/html; charset=utf-8','.js':'application/javascript','.svg':'image/svg+xml','.png':'image/png','.webmanifest':'application/manifest+json'};
const server=http.createServer((req,res)=>{try{const file=new URL(req.url,'http://127.0.0.1').pathname.slice(1)||'index.html';if(!/^[a-z0-9.\-]+$/.test(file))throw Error();const buf=fs.readFileSync(path.join(root,file));res.setHeader('content-type',types[path.extname(file)]||'application/octet-stream');res.end(buf)}catch{res.statusCode=404;res.end()}});
const saved=p=>p.waitForFunction(()=>document.querySelector('#saveState')?.textContent.startsWith('Сохранено')&&document.querySelector('#writerNotice').hidden);
const active=p=>p.evaluate(async()=>{const db=await ScoutDurable.open(indexedDB);try{return (await ScoutDurable.read(db)).snapshot.match}finally{db.close()}});
(async()=>{
 await new Promise(r=>server.listen(0,'127.0.0.1',r));const url='http://127.0.0.1:'+server.address().port+'/index.html';
 const browser=await chromium.launch();
 try{
  // Desktop 1440×900: the rally bar is on screen without scrolling and awards points.
  let ctx=await browser.newContext({viewport:{width:1440,height:900},serviceWorkers:'block',acceptDownloads:true});let page=await ctx.newPage();const errors=[];page.on('pageerror',e=>errors.push(String(e)));page.on('dialog',d=>d.accept());
  await page.goto(url);await saved(page);await page.locator('#tabLive').click();
  for(const id of ['mobileWinA','mobileWinB','mobileAce','mobileFault']){
   const box=await page.locator('#'+id).boundingBox();assert.ok(box&&box.y>=0&&box.y+box.height<=900,id+' must be inside the 900px viewport');
  }
  await page.locator('#mobileWinA').click();await saved(page);assert.match(await page.locator('#score').innerText(),/1\s*:\s*0/);
  await page.mouse.wheel(0,1200);await page.waitForTimeout(100);
  const after=await page.locator('#mobileWinB').boundingBox();assert.ok(after.y+after.height<=900,'bar stays fixed while scrolling');
  // Ace with the receiving player selected records the mirrored reception error.
  const state=await active(page),set=state.sets.at(-1);
  const E=require('../engine.js'),receiving=E.derive(set).serving==='a'?'b':'a';
  const receiverButton=page.locator('#courts .court.team-'+receiving+' button').filter({hasText:'Зона 6'}).first();
  await receiverButton.click();await page.locator('#mobileAce').click();await saved(page);
  const last=(await active(page)).sets.at(-1).events.filter(e=>e.type==='rally').at(-1);
  assert.equal(last.contacts.length,2);assert.equal(last.contacts[0].result,'point');assert.equal(last.contacts[1].quality,'=');assert.equal(last.contacts[1].side,receiving);
  assert.match(await page.locator('#message').innerText(),/ошибка приёма/);
  assert.ok(set);
  // Import a realistic match with designated setters: P1–P6 by default, R1–R6 on request.
  const match=realisticMatch({seed:7});
  // Verify the visible statistics, not just the engine. First set oracle:
  // A 8 kills / 0 errors / 1 stuff / 10 attempts; B 7 / 5 / 8 / 23.
  const one={...match,sets:[match.sets[0]],teamNames:{a:'Рубеж',b:'Гости'}};
  await page.locator('#file').setInputFiles({name:'one-set.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(one))});await page.waitForFunction(()=>/Матч импортирован|отклонён/.test(document.querySelector('#message')?.textContent||''));assert.match(await page.locator('#message').innerText(),/Матч импортирован/);await saved(page);await page.locator('#tabAnalysis').click();
  for(const all of [false,true]){await page.locator('#allSetsStats').setChecked(all);await page.waitForFunction(()=>document.querySelector('#teamStats')?.textContent.includes('эффективность: 70%')&&document.querySelector('#teamStats')?.textContent.includes('эффективность: -26.1%'));assert.match(await page.locator('#stats').innerText(),/Рубеж[^\n]*Атака: 2[^|\n]*эффективность 0%/)}
  await page.locator('#tabLibrary').click();
  await page.locator('#file').setInputFiles({name:'real.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify({...match,teamNames:{a:'Рубеж',b:'Гости'}}))});
  await page.waitForFunction(()=>/Матч импортирован|отклонён/.test(document.querySelector('#message')?.textContent||''));assert.match(await page.locator('#message').innerText(),/Матч импортирован/);await saved(page);
  await page.locator('#tabAnalysis').click();await page.locator('#allSetsStats').check();
  assert.equal(await page.locator('#rotationBasis').inputValue(),'setter');
  await page.waitForFunction(()=>/P1 \d+\/\d+/.test(document.querySelector('#teamStats')?.textContent||''));
  await page.locator('#rotationBasis').selectOption('start');
  await page.waitForFunction(()=>/R1 \d+\/\d+/.test(document.querySelector('#teamStats')?.textContent||''));
  await page.locator('#rotationBasis').selectOption('setter');
  // DVW export from the UI carries substitutions and timeouts and reports omissions.
  const download=page.waitForEvent('download');await page.locator('#dvwWrite').evaluate(b=>b.click());const dvw=fs.readFileSync(await (await download).path(),'utf8');
  assert.match(dvw,/^\[3DATAVOLLEYSCOUT\]/);assert.match(dvw,/\r\n[*a]c\d\d:\d\d;/);assert.match(dvw,/\r\n[*a]T;/);assert.match(dvw,/GENERATOR-REL: P5/);
  assert.match(await page.locator('#dvwWriteStatus').innerText(),/стыки зон/);
  // Archive quota: a full browser archive gives a clear message and keeps the current match.
  const before=JSON.stringify(await active(page));
  await page.evaluate(()=>{const original=Storage.prototype.setItem;window.__restoreStorage=()=>{Storage.prototype.setItem=original};Storage.prototype.setItem=function(k,v){if(String(k).endsWith('-match-archive-v1'))throw new DOMException('full','QuotaExceededError');return original.call(this,k,v)}});
  await page.locator('#tabLibrary').click();await page.locator('#archiveSave').click();
  await page.waitForFunction(()=>/заполнен/.test(document.querySelector('#message')?.textContent||''));
  assert.equal(JSON.stringify(await active(page)),before);
  await page.evaluate(()=>window.__restoreStorage());
  await page.locator('#archiveSave').click();await page.waitForFunction(()=>/В архиве [1-9]/.test(document.querySelector('#archiveInfo').textContent));
  const archived=page.waitForEvent('download');await page.locator('#archiveExport').click();const arch=JSON.parse(fs.readFileSync(await (await archived).path(),'utf8'));
  assert.equal(arch.format,'volley-scout-archive-v1');assert.ok(arch.matches.length>=1);
  assert.notEqual(await page.locator('#storagePersistence').innerText(),'');
  assert.deepEqual(errors,[]);await ctx.close();
  // Phone 390×844: four large bar buttons, ace/serve-error stay in the panel.
  ctx=await browser.newContext({viewport:{width:390,height:844},isMobile:true,hasTouch:true,serviceWorkers:'block'});page=await ctx.newPage();
  await page.goto(url);await saved(page);await page.locator('#tabLive').click();
  assert.equal(await page.locator('#mobileAce').isVisible(),false);
  for(const id of ['mobileAdd','mobileUndo','mobileWinA','mobileWinB']){const box=await page.locator('#'+id).boundingBox();assert.ok(box.y+box.height<=844&&box.height>=44,id)}
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
  await ctx.close();
  console.log('PASS hardening UI: fixed rally bar 1440/390, ace + reception error, P/R rotation basis, DVW export, archive quota, persistence notice');
 }finally{await browser.close();server.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
