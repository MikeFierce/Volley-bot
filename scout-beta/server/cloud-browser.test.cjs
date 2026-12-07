'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),os=require('node:os'),net=require('node:net'),{chromium}=require('playwright'),{openStore,createUser,createServer}=require('./server.cjs');
async function port(){const s=net.createServer();await new Promise(r=>s.listen(0,'127.0.0.1',r));const n=s.address().port;await new Promise(r=>s.close(r));return n}
(async()=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'scout-cloud-')),db=openStore(path.join(dir,'data.sqlite'));let server,browser;
 try{
  await createUser(db,'andrey','synthetic-cloud-password');const n=await port(),origin='http://127.0.0.1:'+n;server=createServer({db,origin});await new Promise(r=>server.listen(n,'127.0.0.1',r));browser=await chromium.launch();
  const saved=p=>p.waitForFunction(()=>document.querySelector('#saveState')?.textContent.startsWith('Сохранено')&&document.querySelector('#writerNotice').hidden);
  const score=async(p,re)=>assert.match(await p.locator('#score').innerText(),re);
  const status=(p,part)=>p.waitForFunction(t=>document.querySelector('#cloudStatus')?.textContent.includes(t),part);
  const open=async()=>{const ctx=await browser.newContext({serviceWorkers:'block',viewport:{width:390,height:844}}),p=await ctx.newPage(),errors=[];p.on('pageerror',e=>errors.push(String(e)));p.on('dialog',d=>d.accept());await p.goto(origin+'/index.html');await saved(p);await p.locator('#tabLibrary').click();await p.locator('#cloudPanel summary').click();await p.locator('#cloudConnect').click();await status(p,'Сервер доступен');await p.locator('#cloudLogin').fill('andrey');await p.locator('#cloudPassword').fill('synthetic-cloud-password');await p.locator('#cloudSignIn').click();await status(p,'Вы вошли');assert.ok(!(await p.evaluate(()=>document.cookie)).includes('scout_session'));return {ctx,p,errors}};
  const a=await open();await a.p.locator('#winA').evaluate(b=>b.click());await saved(a.p);await a.p.locator('#cloudNew').click();await status(a.p,'Облачная копия подтверждена');await saved(a.p);await score(a.p,/1\s*:\s*0/);
  const b=await open();const id=await b.p.locator('#cloudMatches option').nth(1).getAttribute('value');assert.ok(id);await b.p.locator('#cloudMatches').selectOption(id);await b.p.locator('#cloudLoad').click();await status(b.p,'открыта и сохранена');await saved(b.p);await score(b.p,/1\s*:\s*0/);
  await a.p.locator('#winA').evaluate(x=>x.click());await saved(a.p);await a.p.locator('#cloudUpdate').click();await status(a.p,'версия 2');await saved(a.p);
  await b.p.locator('#winB').evaluate(x=>x.click());await saved(b.p);await b.p.locator('#cloudUpdate').click();await status(b.p,'На сервере уже есть другая версия');await score(b.p,/1\s*:\s*1/);
  await a.p.reload();await saved(a.p);await score(a.p,/2\s*:\s*0/);await a.p.locator('#tabLibrary').click();await a.p.locator('#cloudPanel summary').click();await a.p.locator('#cloudConnect').click();await status(a.p,'Соединение установлено');assert.equal(await a.p.locator('#cloudUpdate').isDisabled(),false);
  await a.p.locator('#cloudAuto').click();await status(a.p,'Автоотправка включена');await saved(a.p);assert.equal(await a.p.locator('#cloudAuto').getAttribute('aria-pressed'),'true');
  await a.ctx.setOffline(true);await a.p.locator('#winA').evaluate(x=>x.click());await saved(a.p);await score(a.p,/3\s*:\s*0/);assert.match(await a.p.locator('#cloudSyncIndicator').innerText(),/после подключения/);assert.equal(db.prepare('SELECT revision FROM matches WHERE id=?').get(id).revision,2);
  await a.ctx.setOffline(false);await status(a.p,'версия 3');await saved(a.p);assert.equal(db.prepare('SELECT revision FROM matches WHERE id=?').get(id).revision,3);assert.match(await a.p.locator('#cloudSyncIndicator').innerText(),/копия сохранена/);
  const c=await open();await c.p.locator('#cloudMatches').selectOption(id);await c.p.locator('#cloudLoad').click();await status(c.p,'открыта и сохранена');await saved(c.p);await c.p.locator('#cloudAuto').click();await status(c.p,'Автоотправка включена');await saved(c.p);
  await c.ctx.setOffline(true);await c.p.locator('#winB').evaluate(x=>x.click());await saved(c.p);await score(c.p,/3\s*:\s*1/);
  await a.p.locator('#winA').evaluate(x=>x.click());await saved(a.p);await status(a.p,'версия 4');await saved(a.p);await c.ctx.setOffline(false);await status(c.p,'На сервере уже есть другая версия');await saved(c.p);await score(c.p,/3\s*:\s*1/);assert.equal(await c.p.locator('#cloudAuto').getAttribute('aria-pressed'),'false');assert.match(await c.p.locator('#cloudSyncIndicator').innerText(),/конфликт версий/);assert.equal(db.prepare('SELECT revision FROM matches WHERE id=?').get(id).revision,4);assert.deepEqual(c.errors,[]);
  await c.p.reload();await saved(c.p);assert.match(await c.p.locator('#cloudSyncIndicator').innerText(),/конфликт версий/);await score(c.p,/3\s*:\s*1/);await c.ctx.close();
  await b.ctx.setOffline(true);await b.p.locator('#winB').evaluate(x=>x.click());await saved(b.p);await score(b.p,/1\s*:\s*2/);await b.ctx.setOffline(false);
  await b.p.locator('#cloudNew').click();await status(b.p,'Облачная копия подтверждена');await saved(b.p);await b.p.waitForFunction(()=>document.querySelector('#cloudMatches')?.options.length===3);
  await a.p.locator('#cloudLogout').click();await status(a.p,'Локальные матчи сохранены');await score(a.p,/4\s*:\s*0/);
  assert.deepEqual(a.errors,[]);assert.deepEqual(b.errors,[]);console.log('PASS two independent browsers: authentication, versioned cloud copy, conflict, offline scoring, fork, reload, logout');
 }finally{if(browser)await browser.close();if(server)await new Promise(r=>server.close(r));db.close();fs.rmSync(dir,{recursive:true,force:true})}
})().catch(e=>{console.error(e);process.exitCode=1});
