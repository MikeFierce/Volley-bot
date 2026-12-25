'use strict';
// Opens a real ten-second fixture in the release shell. No external API or match.
const assert=require('node:assert/strict'),http=require('node:http'),path=require('node:path'),fs=require('node:fs');
const {chromium,webkit}=require('playwright');
const root=path.resolve(__dirname,'..');
const server=http.createServer((req,res)=>{
 const file=req.url.slice(1)||'index.html';
 if(!/^[a-z0-9.\-]+$/.test(file)||!fs.existsSync(path.join(root,file))){res.writeHead(404).end();return}
 const mime={'.html':'text/html; charset=utf-8','.js':'application/javascript','.mp4':'video/mp4','.webm':'video/webm','.svg':'image/svg+xml','.png':'image/png','.webmanifest':'application/manifest+json'};
 res.setHeader('content-type',mime[path.extname(file)]||'application/octet-stream');res.end(fs.readFileSync(path.join(root,file)));
});
function protocol(){
 const row=(n,code,t='')=>[code,'','','','','','','00.00.01',n,'','','',t].join(';');
 const set=n=>[row(n,'*01SH+',n+'.25'),row(n,'a02RH#'),...Array.from({length:25},(_,j)=>row(n,'*p'+String(j+1).padStart(2,'0')+':00')),row(n,'**'+n+'set')].join('\n');
 return Buffer.from(['[3DATAVOLLEYSCOUT]','VIS;synthetic;','[3MATCH]',';synthetic;;;;;;;;1;Z;','[3TEAMS]','A;Team A;3;','B;Team B;0;','[3SCOUT]',set(1),set(2),set(3)].join('\n'));
}
async function run(engine){
 const browser=await engine.launch(),ctx=await browser.newContext({viewport:{width:390,height:844},serviceWorkers:engine===chromium?'allow':'block',acceptDownloads:true});
 const page=await ctx.newPage(),errors=[],outgoing=[];
 page.setDefaultTimeout(20000);
 page.on('pageerror',e=>errors.push(String(e)));page.on('request',req=>{if(req.method()!=='GET'||req.url().includes('/api/'))outgoing.push(req.method()+' '+req.url())});
 const el=id=>page.locator('#'+id),click=id=>el(id).click(),text=id=>el(id).textContent();
 const waitSaved=()=>page.waitForFunction(()=>/сохранена|Восстановлено/.test(document.querySelector('#rvSave').textContent));
 const checkWidth=async w=>{
  await page.setViewportSize({width:w,height:850});
  const body=await page.evaluate(()=>document.documentElement.scrollWidth);assert.ok(body<=w+1,'Page scroll width '+body+' for '+w);
  const clipped=await page.locator('.app-nav button:visible,#reviewPane button:visible').evaluateAll(nodes=>nodes.filter(e=>e.getBoundingClientRect().right>innerWidth+1||e.getBoundingClientRect().left< -1||e.scrollWidth>e.clientWidth+2).map(e=>e.id||e.innerText));
  assert.deepEqual(clipped,[]);
 };
 const download=async id=>{const [dl]=await Promise.all([page.waitForEvent('download',{timeout:35000}),click(id)]);return fs.readFileSync(await dl.path())};
 const example=async()=>{
  await click('rvExample');
  await page.waitForFunction(()=>document.querySelector('#rvPlayer').readyState>=2||document.querySelector('#rvNotice').classList.contains('rv-error'));
  assert.ok(await el('rvEditor').isVisible(),await text('rvNotice'));await waitSaved();
 };
 try{
  await page.goto('http://127.0.0.1:'+server.address().port+'/index.html#video');
  await page.waitForFunction(()=>document.querySelector('#saveState').textContent.startsWith('Сохранено'));
  const score=await text('score'),saved=await text('saveState');
  await checkWidth(320);await example();assert.equal(await text('rvCount'),'4 из 4');
  for(const w of [320,390,768,1024,1440])await checkWidth(w);
  await click('rvNext');await page.waitForFunction(()=>!document.querySelector('#rvPlayer').seeking);
  await el('rvPlayerName').fill('№5');await el('rvNote').fill('Страховка у сетки');await el('rvStar').check();
  await el('rvSkills').getByText('Защита',{exact:false}).click();await waitSaved();
  assert.equal(await text('rvCount'),'5 из 5');await el('rvFilterStar').check();assert.equal(await text('rvCount'),'1 из 5');
  await el('rvSummary').locator('summary').click();
  assert.deepEqual(await page.locator('#rvScoreRows td').allTextContents(),['Защита','1','1','0','0','0','0','0','0','1']);
  await click('rvNextCue');assert.match(await text('rvCueLabel'),/1\/1.*Защита/);await el('rvSummary').locator('summary').click();
  const row=page.locator('.rv-item');assert.match(await row.innerText(),/Страховка у сетки/);
  await row.getByText('Изменить').click();await el('rvEditStart').fill('6');
  await el('rvEditForm').getByRole('button',{name:'Сохранить'}).click();assert.match(await text('rvEditStatus'),/границы/);
  await el('rvEditStart').fill('4.5');await el('rvEditEnd').fill('6');await el('rvEditForm').getByRole('button',{name:'Сохранить'}).click();
  await waitSaved();assert.match(await text('rvPlan'),/00:01.500/);
  await click('rvFrame');const box=await el('rvCanvas').boundingBox();
  await page.mouse.move(box.x+80,box.y+55);await page.mouse.down();await page.mouse.move(box.x+166,box.y+112);await page.mouse.up();
  assert.ok(await el('rvArrowUndo').isEnabled());await click('rvArrowUndo');assert.ok(await el('rvArrowUndo').isDisabled());
  if(engine===chromium){
   const image=await download('rvPng');assert.equal(image.readUInt32BE(0),0x89504e47);
  }
  await click('rvFrameClose');
  if(engine===chromium){
   const json=await download('rvSaveJson'),contents=JSON.parse(json);assert.equal(contents.marks.length,5);assert.equal(contents.media.duration,10000);
   await el('rvJsonFile').setInputFiles({name:'other.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify({...contents,media:{...contents.media,size:1}}))});
   await page.waitForFunction(()=>document.querySelector('#rvNotice').textContent.includes('другой записи'));
   await el('rvJsonFile').setInputFiles({name:'same.json',mimeType:'application/json',buffer:json});
   await page.waitForFunction(()=>document.querySelector('#rvNotice').textContent.includes('Уже есть · 5'));
   assert.equal((await download('rvCsv')).toString().split('\r\n').length,2);
   await el('rvFormat').selectOption('webm');
   const clip=await download('rvExport');assert.ok(clip.length>1000);
   const decoded=await page.evaluate(async s=>{
    const v=document.createElement('video');v.muted=true;
    const url=URL.createObjectURL(new Blob([Uint8Array.from(atob(s),x=>x.charCodeAt(0))],{type:'video/webm'}));
    try{v.src=url;await v.play();await new Promise((ok,no)=>{v.onended=ok;v.onerror=no;setTimeout(()=>no(Error('decode timeout')),8000)});return [v.videoWidth,v.currentTime]}finally{URL.revokeObjectURL(url)}
   },clip.toString('base64'));
   assert.ok(decoded[0]>0&&decoded[1]>.6&&decoded[1]<4,JSON.stringify(decoded));
   await page.evaluate(()=>navigator.serviceWorker.ready.then(()=>true));await page.waitForFunction(()=>!!navigator.serviceWorker.controller);
   await ctx.setOffline(true);
  }
  await page.reload();await example();assert.equal(await text('rvCount'),'5 из 5');assert.match(await text('rvList'),/Страховка у сетки/);
  await click('rvProtocol');await el('rvImportSource').selectOption('dvw');
  await el('rvDvwFile').setInputFiles({name:'match.dvw',mimeType:'application/octet-stream',buffer:protocol()});
  await page.waitForFunction(()=>!document.querySelector('#rvImportApply').disabled);
  assert.match(await text('rvImportStatus'),/добавится 3 · без времени 3/);
  await click('rvSync');assert.equal(await el('rvShift').inputValue(),'-1.25');
  await click('rvImportApply');assert.equal(await text('rvCount'),'8 из 8');
  await click('rvUndo');await waitSaved();assert.equal(await text('rvCount'),'5 из 5');
  await el('rvFile').setInputFiles({name:'bad.mp4',mimeType:'video/mp4',buffer:Buffer.from('bad')});
  await page.waitForFunction(()=>document.querySelector('#rvNotice').classList.contains('rv-error'));
  assert.equal(await text('rvCount'),'5 из 5');await click('tabLive');
  assert.equal(await text('score'),score);assert.equal(await text('saveState'),saved);
  assert.deepEqual(errors,[]);assert.deepEqual(outgoing,[]);
  console.log(engine.name()+' PASS video review, 320–1440, notes, frame, DVW, bad file, preserved match'+(engine===chromium?', JSON, CSV, WebM decode, offline':''));
 }catch(e){console.error(engine.name(),errors,await text('rvNotice'),await text('rvSave'),await text('rvImportStatus'),await text('rvRenderStatus'));throw e}
 finally{await browser.close()}
}
(async()=>{try{await new Promise(done=>server.listen(0,'127.0.0.1',done));await run(chromium);await run(webkit)}finally{server.close()}})().catch(e=>{console.error(e);process.exitCode=1});
