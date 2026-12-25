'use strict';
// Synthetic matches only. Verify each tap, the ledger and the hit targets after scrolling.
const {chromium,webkit}=require('playwright');
const assert=require('node:assert/strict'),http=require('node:http'),path=require('node:path'),fs=require('node:fs');
const E=require('../engine.js');
const root=path.resolve(__dirname,'..');
const server=http.createServer((req,res)=>{
 const file=new URL(req.url,'http://127.0.0.1').pathname.slice(1)||'index.html';
 if(!/^[a-z0-9.\-]+$/.test(file)||!fs.existsSync(path.join(root,file)))return res.writeHead(404).end();
 res.setHeader('content-type',file.endsWith('.html')?'text/html; charset=utf-8':file.endsWith('.svg')?'image/svg+xml':'application/octet-stream');
 res.end(fs.readFileSync(path.join(root,file)));
});
const snapshot=p=>p.evaluate(async()=>{
 const db=await ScoutDurable.open(indexedDB);
 try{return (await ScoutDurable.read(db)).snapshot}finally{db.close()}
});
const saved=p=>p.waitForFunction(()=>document.querySelector('#saveState')?.dataset.confirmed==='true'&&document.querySelector('#writerNotice').hidden);
const last=s=>s.match.sets.at(-1).events.at(-1);
async function exercise(browser,width,height){
 const ctx=await browser.newContext({viewport:{width,height},hasTouch:true,serviceWorkers:'block'}),p=await ctx.newPage();
 const errors=[];p.setDefaultTimeout(7500);p.on('pageerror',err=>errors.push(err.message));
 const tap=sel=>p.locator(sel).tap(),txt=id=>p.locator('#'+id).innerText();
 const grade=v=>'#ldGrades [data-grade="'+v+'"]';
 const player=(s,z)=>'#ldCourt'+s+' [data-zone="'+z+'"]';
 try{
  await p.goto('http://127.0.0.1:'+server.address().port+'/index.html#live');await saved(p);
  assert.equal(await p.locator('#deskPane').isVisible(),true);
  const checkGeometry=async()=>{
   const clipped=await p.evaluate(()=>{
    const failures=[];
    for(const node of document.querySelectorAll('.ld-grid button,#ldSkills button,#ldGrades button,.ld-controls button,#ldSimple,#ldMenu')){
     const r=node.getBoundingClientRect();
     if(!r.height)continue;
     const target=document.elementFromPoint(r.x+r.width/2,r.y+r.height/2);
     if(!node.contains(target)||r.left<0||r.right>innerWidth+1||r.top<0||r.bottom>innerHeight+1||r.width<43||r.height<39)
      failures.push([node.id||node.textContent,r.x,r.y,r.width,r.height]);
    }
    if(document.documentElement.scrollWidth>innerWidth)failures.push('page overflow');
    return failures;
   });
   assert.deepEqual(clipped,[],width+'×'+height+' primary controls');
  };
  await checkGeometry();assert.match(await txt('ldAction'),/Подача.*A1/);
  const touches=[grade('+'),player('B',6),grade('++'),grade('+'),player('B',4),grade('++')];
  for(const [i,selector] of touches.entries()){
   await tap(selector);
   if(i===2)assert.match(await txt('ldAction'),/Передача.*B3/);
   if(i===3)assert.match(await txt('ldAction'),/Атака/);
  }
  await saved(p);let current=await snapshot(p);
  assert.deepEqual(last(current).contacts.map(c=>c.playerId),['A1','B6','B3','B4']);
  assert.equal(last(current).contacts[3].result,'point');
  assert.equal(await txt('ldScoreB'),'1');assert.match(await txt('ldAction'),/Подача.*B2/);
  await tap('#ldUndo');await saved(p);assert.equal(await txt('ldScoreB'),'0');
  assert.equal((await snapshot(p)).draft.length,3);assert.match(await txt('ldAction'),/Атака.*B4/);
  await tap('#ldRedo');await saved(p);
  await p.reload();await saved(p);assert.equal(await txt('ldScoreB'),'1');
  await tap(grade('++'));await tap(player('A',5));await saved(p);
  current=await snapshot(p);assert.deepEqual(last(current).contacts.map(c=>c.quality),['++','=']);
  assert.equal(await txt('ldScoreB'),'2');
  await tap('#ldUndo');await saved(p);await tap(grade('='));await saved(p);assert.equal(await txt('ldScoreA'),'1');
  await tap('#ldUndo');await saved(p);
  await tap('#ldSimple');assert.equal(await p.locator('.ld-courts').isVisible(),false);
  await tap('#ldPointA');await saved(p);assert.equal(last(await snapshot(p)).contacts.length,0);
  await tap('#ldUndo');await saved(p);await tap('#ldSimple');
  await tap('.ld-aux [data-go=timeout]');await tap('#ldToolBody button:first-child');await saved(p);
  assert.equal(last(await snapshot(p)).kind,'timeout');
  await tap('.ld-aux [data-go=subs]');assert.equal(await p.locator('#ldTool #out').isVisible(),true);
  await tap('#ldToolClose');
  await p.keyboard.press('w');await p.keyboard.press('6');await p.keyboard.press('q');
  await p.keyboard.press('w');await p.keyboard.press('4');await p.keyboard.press('q');await saved(p);
  assert.equal(last(await snapshot(p)).winner,'a');
  await tap('.ld-aux [data-go=live]');
  assert.equal(await p.locator('#subsSection #out').isVisible(),true);
  assert.equal(await p.locator('#deskPane').isVisible(),false);
  const overlap=()=>p.evaluate(()=>{
   const main=document.querySelector('main'),dock=document.querySelector('#mobileQuick').getBoundingClientRect(),fails=[];
   if(main.getBoundingClientRect().bottom>dock.top+1||dock.bottom>innerHeight+1)fails.push('dock overlaps main');
   for(const id of ['proPanel','touchSection']){
    const b=document.getElementById(id);
    if(b.getBoundingClientRect().width>0&&(b.clientWidth<260||b.scrollWidth>b.clientWidth+1))fails.push([id,b.scrollWidth,b.clientWidth]);
   }
   if(main.scrollWidth>main.clientWidth+1)fails.push(['overflow',main.scrollWidth,main.clientWidth]);
   for(const selector of ['.court-column','#message','.app-nav','.live-toolbar']){
    if(['fixed','sticky'].includes(getComputedStyle(document.querySelector(selector)).position))fails.push(selector);
   }
   for(const id of ['side','operation','out','incoming','journalKind','journalAdd']){
    const b=document.getElementById(id);b.scrollIntoView({block:'center',behavior:'instant'});
    const r=b.getBoundingClientRect(),target=document.elementFromPoint(r.x+r.width/2,r.y+r.height/2);
    if(!b.contains(target)||r.bottom>dock.top+1)fails.push([id,target?.id]);
   }
   return fails;
  });
  assert.deepEqual(await overlap(),[],width+' no overlap, manual');
  await tap('#proMode');assert.deepEqual(await overlap(),[],width+' no overlap, codes');await tap('#proMode');
  await tap('#fastMode');await tap('#courts .team-a .player:first-child');
  await tap('#actions button:nth-child(4)');await tap('#qualities button:first-child');await saved(p);
  await tap('#mobileWinA');await saved(p);current=await snapshot(p);
  assert.equal(last(current).contacts.at(-1).result,'point');
  assert.equal(E.derive(current.match.sets.at(-1)).score.a,2);
  await tap('#tabDesk');await p.goto('http://127.0.0.1:'+server.address().port+'/index.html#simple');
  await p.waitForSelector('#ldSimpleHelp');await saved(p);
  assert.equal(await p.locator('.ld-courts').isVisible(),false);assert.equal(await txt('ldScoreA'),'2');
  await tap('#ldSimple');assert.equal(await p.locator('.ld-courts').isVisible(),true);
  assert.deepEqual(errors,[]);
  console.log('PASS '+width+'×'+height+' six taps, undo, redo, reload, ace, fault, simple score, timeout, keyboard, clear scrolling, manual scoring');
 }finally{await ctx.close()}
}
(async()=>{
 try{
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  for(const [engine,sizes] of [[chromium,[[1440,900],[1366,768],[1024,768],[768,1024],[390,844],[320,640]]],[webkit,[[390,844],[1024,768]]]]){
   const b=await engine.launch();try{console.log(engine.name());for(const [w,h] of sizes)await exercise(b,w,h)}finally{await b.close()}
  }
 }finally{server.close()}
})().catch(err=>{console.error(err);process.exitCode=1});
