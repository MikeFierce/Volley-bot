'use strict';
const assert=require('node:assert/strict'),http=require('node:http'),fs=require('node:fs'),path=require('node:path'),{chromium}=require('playwright'),E=require('../engine.js');
const root=path.resolve(__dirname,'..'),server=http.createServer((req,res)=>{try{const file=new URL(req.url,'http://127.0.0.1').pathname.slice(1)||'index.html';if(!/^[a-z0-9.\-]+$/.test(file))throw Error('not found');const buf=fs.readFileSync(path.join(root,file));res.setHeader('content-type',file.endsWith('.html')?'text/html; charset=utf-8':file.endsWith('.js')?'application/javascript':file.endsWith('.svg')?'image/svg+xml':'application/json');res.end(buf)}catch{res.statusCode=404;res.end()}});
(async()=>{let browser;try{
 await new Promise(r=>server.listen(0,'127.0.0.1',r));const url='http://127.0.0.1:'+server.address().port+'/index.html';browser=await chromium.launch();
 for(const width of [390,1440]){
 const ctx=await browser.newContext({viewport:{width,height:900},serviceWorkers:'block'}),p=await ctx.newPage(),errors=[];p.on('pageerror',e=>errors.push(String(e)));
 try{
 const saved=async()=>{try{await p.waitForFunction(()=>document.querySelector('#saveState')?.textContent.startsWith('Сохранено')&&document.querySelector('#writerNotice').hidden)}catch(e){throw Error(e.message+'; '+await p.locator('#writerNotice').innerText()+'; page errors '+errors.join('; '))}};
 const snap=()=>p.evaluate(async()=>{const db=await ScoutDurable.open(indexedDB);try{return (await ScoutDurable.read(db)).snapshot}finally{db.close()}});
 await p.goto(url);await saved();await p.locator('#tabLive').click();await p.locator('#proMode').click();
 const codes=p.locator('#proCodes'),preview=p.locator('#proPreview'),apply=p.locator('#proApply'),status=p.locator('#proStatus');
 assert.equal(await p.locator('#proPlayers button').count(),12);await p.locator('#proPlayers button').filter({hasText:/^a1$/}).click();assert.equal(await codes.inputValue(),'a1');await p.locator('#proClear').click();
 await p.locator('#proFocus').click();assert.equal(await p.locator('#touchSection').isVisible(),false);await p.locator('#proFocusCode').click();assert.equal(await codes.evaluate(x=>x===document.activeElement),true);await p.locator('#proFocus').click();assert.equal(await p.locator('#touchSection').isVisible(),true);
 const start=await snap();await codes.fill('a1s+ a1s+ >a');await preview.click();assert.match(await status.innerText(),/unique/);assert.equal(await apply.isDisabled(),true);assert.equal((await snap()).revision,start.revision);
 await codes.fill('a6b# >a');await preview.click();assert.match(await status.innerText(),/front-row/);assert.equal(await apply.isDisabled(),true);
 await codes.fill('a1s+ b6r# b3p+ b4a#@5:p >b');await codes.press('Control+Shift+Enter');assert.equal(await p.locator('#proPreviewList li').count(),4);assert.equal(await apply.isDisabled(),false);await codes.press('Control+Enter');await saved();
 const scored=await snap(),first=E.derive(scored.match.sets[0]);assert.equal(first.score.b,1);assert.equal(first.rallies[0].contacts.length,4);assert.equal(scored.revision,start.revision+1);assert.equal(scored.draft.length,0);
 await p.locator('#quickUndoEvent').click();await saved();assert.equal(E.derive((await snap()).match.sets[0]).score.b,0);
 await p.locator('#quickRedoEvent').click();await saved();assert.equal(E.derive((await snap()).match.sets[0]).score.b,1);
 await p.locator('#proFocus').click();await p.reload();await saved();assert.equal(await p.locator('#proMode').getAttribute('aria-pressed'),'true');assert.equal(await p.locator('#proFocus').getAttribute('aria-pressed'),'true');assert.equal(await p.locator('#touchSection').isVisible(),false);await p.locator('#proFocus').click();assert.equal(await p.locator('#touchSection').isVisible(),true);assert.equal(E.derive((await snap()).match.sets[0]).score.b,1);
 // Existing engine resolves current rotation, and the same draft is shared between touch/code modes.
 const state=E.derive((await snap()).match.sets[0]),serverId=E.onCourt(state,'b')['1'],number=serverId.match(/\d+$/)[0];
 await codes.fill('b'+number+'s+');await preview.click();await apply.click();await saved();assert.equal((await snap()).draft.length,1);assert.equal(await p.locator('#proJournal li').count(),1);
 await codes.fill('>a');await preview.click();assert.equal(await apply.isDisabled(),false);
 await p.locator('#undoTouch').evaluate(x=>x.click());await saved();assert.equal(await apply.isDisabled(),true);assert.equal((await snap()).draft.length,0);
 await codes.fill('>a');await preview.click();await apply.click();await saved();assert.equal(E.derive((await snap()).match.sets[0]).score.a,1);
 await p.locator('#proMode').click();assert.equal(await p.locator('#proPanel').isVisible(),false);assert.equal(await p.locator('#add').isVisible(),true);
 await p.locator('#tabAnalysis').click();assert.match(await p.locator('#eventCount').innerText(),/Найдено: 4 из 4/);
 await p.locator('#eventSide').selectOption('b');await p.locator('#eventSkill').selectOption('Атака');await p.locator('#eventResult').selectOption('point');assert.match(await p.locator('#eventCount').innerText(),/Найдено: 1 из 4/);
 const row=p.locator('#eventRows tr');assert.match(await row.innerText(),/Атака/);await row.getByRole('button',{name:'Правка'}).click();assert.equal(await p.locator('#editContactIndex').inputValue(),'3');await p.locator('#editRallyDialog').evaluate(d=>d.close());
 await p.locator('#eventVideo').check();assert.match(await p.locator('#eventCount').innerText(),/Найдено: 0 из 4/);assert.equal(await p.locator('#eventCsv').isDisabled(),true);
 await p.locator('#eventReset').click();assert.match(await p.locator('#eventCount').innerText(),/Найдено: 4 из 4/);
 const [download]=await Promise.all([p.waitForEvent('download'),p.locator('#eventCsv').click()]);assert.equal(download.suggestedFilename(),'volleyscout-events.csv');const csv=fs.readFileSync(await download.path(),'utf8');assert.ok(csv.includes('Партия'));assert.ok(csv.includes('Атака'));assert.deepEqual(errors,[]);
 console.log('PASS PRO '+width+'px: validated batch, atomic revision, invalid input, undo/redo, reload, stale preview, shared draft and touch mode');
 }finally{await ctx.close()}}
}finally{if(browser)await browser.close();server.close()}})().catch(e=>{console.error(e);process.exitCode=1;server.close()});
