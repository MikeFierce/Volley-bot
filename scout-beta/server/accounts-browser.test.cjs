'use strict';
/* Real browser: change password and sign out everywhere from the cloud panel. */
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),os=require('node:os'),net=require('node:net'),{chromium}=require('playwright'),{openStore,createUser,createServer}=require('./server.cjs');
async function port(){const s=net.createServer();await new Promise(r=>s.listen(0,'127.0.0.1',r));const n=s.address().port;await new Promise(r=>s.close(r));return n}
(async()=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'scout-accb-')),db=openStore(path.join(dir,'data.sqlite'));let server,browser;
 try{
  await createUser(db,'andrey','synthetic-cloud-password');const n=await port(),origin='http://127.0.0.1:'+n;server=createServer({db,origin});await new Promise(r=>server.listen(n,'127.0.0.1',r));browser=await chromium.launch();
  const saved=p=>p.waitForFunction(()=>document.querySelector('#saveState')?.textContent.startsWith('Сохранено')&&document.querySelector('#writerNotice').hidden);
  const status=(p,part)=>p.waitForFunction(t=>document.querySelector('#cloudStatus')?.textContent.includes(t),part);
  const open=async(password)=>{const ctx=await browser.newContext({serviceWorkers:'block',viewport:{width:1280,height:900}}),p=await ctx.newPage(),errors=[];p.on('pageerror',e=>errors.push(String(e)));p.on('dialog',d=>d.accept());await p.goto(origin+'/index.html');await saved(p);await p.locator('#tabLibrary').click();await p.locator('#cloudPanel summary').click();await p.locator('#cloudConnect').click();await status(p,'Сервер доступен');await p.locator('#cloudLogin').fill('andrey');await p.locator('#cloudPassword').fill(password);await p.locator('#cloudSignIn').click();return {ctx,p,errors}};
  const a=await open('synthetic-cloud-password');await status(a.p,'Вы вошли');
  const b=await open('synthetic-cloud-password');await status(b.p,'Вы вошли');
  await a.p.locator('#cloudAccountToggle').click();
  await a.p.locator('#cloudCurrentPassword').fill('synthetic-cloud-password');await a.p.locator('#cloudNewPassword').fill('brand-new-password-1');await a.p.locator('#cloudRepeatPassword').fill('brand-new-password-2');await a.p.locator('#cloudChangePassword').click();
  await status(a.p,'не совпадают');
  assert.equal(await a.p.locator('#cloudAccountBody').isVisible(),true);
  await a.p.locator('#cloudCurrentPassword').fill('synthetic-cloud-password');await a.p.locator('#cloudNewPassword').fill('brand-new-password-1');await a.p.locator('#cloudRepeatPassword').fill('brand-new-password-1');await a.p.locator('#cloudChangePassword').click();
  await status(a.p,'Пароль изменён');
  assert.equal(await a.p.locator('#cloudCurrentPassword').inputValue(),'');
  await b.p.locator('#cloudRefresh').click();await status(b.p,'Войдите в аккаунт заново');
  const c=await open('brand-new-password-1');await status(c.p,'Вы вошли');
  await c.p.locator('#cloudAccountToggle').click();await c.p.locator('#cloudLogoutAll').click();await status(c.p,'вышли на всех устройствах');
  await a.p.locator('#cloudRefresh').click();await status(a.p,'Войдите в аккаунт заново');
  for(const x of [a,b,c])assert.deepEqual(x.errors,[]);
  console.log('PASS cloud account: mismatch check, password change signs out other devices, sign out everywhere');
 }finally{if(browser)await browser.close();if(server)await new Promise(r=>server.close(r));db.close();fs.rmSync(dir,{recursive:true,force:true})}
})().catch(e=>{console.error(e);process.exitCode=1});
