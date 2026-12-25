'use strict';
// End-to-end P6 acceptance in an isolated demo match, without cloud or production data.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),http=require('node:http'),{chromium,webkit}=require('playwright');
const root=path.resolve(__dirname,'..');
const server=http.createServer((req,res)=>{try{const file=new URL(req.url,'http://127.0.0.1').pathname.slice(1)||'index.html';if(!/^[a-z0-9.\-]+$/.test(file))throw Error();res.setHeader('content-type',file.endsWith('.html')?'text/html; charset=utf-8':file.endsWith('.js')?'application/javascript':file.endsWith('.svg')?'image/svg+xml':file.endsWith('.png')?'image/png':'application/json');res.end(fs.readFileSync(path.join(root,file)))}catch{res.statusCode=404;res.end()}});
const saved=p=>p.waitForFunction(()=>document.querySelector('#saveState')?.textContent.startsWith('Сохранено')&&document.querySelector('#writerNotice').hidden);
const active=p=>p.evaluate(async()=>{const db=await ScoutDurable.open(indexedDB);try{return (await ScoutDurable.read(db)).snapshot.match}finally{db.close()}});
const lastRally=async p=>(await active(p)).sets.at(-1).events.filter(e=>e.type==='rally').at(-1);
async function exercise(engine,viewport){
 const browser=await engine.launch();try{
  const context=await browser.newContext({viewport,serviceWorkers:'block'}),page=await context.newPage(),errors=[];
  page.on('pageerror',e=>errors.push(String(e)));
  await page.goto('http://127.0.0.1:'+server.address().port+'/index.html');await saved(page);await page.locator('#tabLive').click();
  assert.equal(await page.locator('meta[name=volleyscout-build]').getAttribute('content'),'2026-12-25-p6.1-r1');
  await page.locator('#proMode').click();assert.equal(await page.locator('#proSmartMode').isChecked(),false);
  await page.locator('#proSmartMode').check();
  await page.locator('#proProfileOpen').click();await page.locator('#proSkillAliases').fill('h=s');await page.locator('#proAttackCatalog').fill('X5 Быстрая атака');await page.locator('#proSetterCatalog').fill('K1 Передача в зону 4');await page.locator('#proProfileSave').click();
  assert.equal(await page.locator('#proProfileDialog').isVisible(),false);
  await page.locator('#proCodes').fill('a1h+@6:i~st=H~z=1~sub=C b6# b3+~sc=K1 b4#@5~ac=X5~z=2~sub=D');
  await page.locator('#proPreview').click();assert.equal(await page.locator('#proApply').isEnabled(),true);
  assert.match(await page.locator('#proPreviewList').innerText(),/X5/);
  await page.locator('#proApply').click();await saved(page);assert.match(await page.locator('#score').innerText(),/0\s*:\s*1/);
  assert.match(await page.locator('#proStatus').innerText(),/Сохранено на устройстве/);
  const event=await lastRally(page);assert.equal(event.winner,'b');assert.equal(event.contacts.length,4);assert.equal(event.contacts[0].serveType,'H');assert.equal(event.contacts[0].endSubzone,'C');assert.equal(event.contacts[2].setterCall,'K1');assert.equal(event.contacts[3].attackCode,'X5');assert.equal(event.contacts[3].endSubzone,'D');
  await page.locator('#tabAnalysis').click();await page.locator('#proAdvancedReport summary').click();await page.waitForFunction(()=>document.querySelector('#proReportRows')?.textContent.includes('X5'));
  assert.equal(await page.locator('#proReportGroup').inputValue(),'attackCode');assert.match(await page.locator('#proReportRows').innerText(),/X5/);
  await page.reload();await saved(page);assert.match(await page.locator('#score').innerText(),/0\s*:\s*1/);assert.equal((await lastRally(page)).contacts[3].attackCode,'X5');
  await page.locator('#tabLive').click();
  if(!(await page.locator('#proPanel').isVisible()))await page.locator('#proMode').click();
  assert.equal(await page.locator('#proSmartMode').isChecked(),true);
  await page.locator('#proProfileOpen').click();assert.match(await page.locator('#proSkillAliases').inputValue(),/h=s/);assert.match(await page.locator('#proAttackCatalog').inputValue(),/X5 Быстрая атака/);await page.locator('#proProfileCancel').click();
  // The actual full-court control must save explicit coordinates and render the trajectory.
  await page.locator('#courts .court.team-b button').filter({hasText:'Зона 1'}).first().click();
  await page.locator('#proTouchDetails summary').click();await page.locator('#proServeType').selectOption('M');await page.locator('#proStartZone').selectOption('1');
  for(const [id,v] of [['proOriginX','0.9'],['proOriginY','0.7'],['proTargetX','0.2'],['proTargetY','0.3']])await page.locator('#'+id).fill(v);
  await page.locator('#proPointApply').click();await page.locator('#add').click();await saved(page);await page.locator('#mobileWinB').click();await saved(page);
  const served=(await lastRally(page)).contacts[0];assert.equal(served.serveType,'M');assert.deepEqual(served.courtOrigin,{x:.9,y:.7});assert.deepEqual(served.courtTarget,{x:.2,y:.3});
  await page.locator('#tabAnalysis').click();await page.locator('#proFullMap summary').click();await page.locator('#mapSide').selectOption('b');await page.locator('#mapSkill').selectOption('Подача');
  await page.waitForFunction(()=>document.querySelector('#proMapStatus')?.textContent.includes('полные траектории: 1'));
  assert.match(await page.locator('#mapInfo').innerText(),/Полная площадка/);
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
  assert.deepEqual(errors,[]);await context.close();
  console.log('PASS professional SMART score, metadata persistence, attack report and local profile '+engine.name()+' '+viewport.width);
 }finally{await browser.close()}
}
(async()=>{await new Promise(r=>server.listen(0,'127.0.0.1',r));try{await exercise(chromium,{width:1440,height:900});await exercise(webkit,{width:390,height:844})}finally{server.close()}})().catch(e=>{console.error(e);process.exitCode=1});
