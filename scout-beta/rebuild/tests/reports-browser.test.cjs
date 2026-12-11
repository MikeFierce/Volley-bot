'use strict';
const assert=require('node:assert/strict'),http=require('node:http'),fs=require('node:fs'),path=require('node:path'),{chromium}=require('playwright'),E=require('../engine.js'),M=require('../match.js');
const root=path.resolve(__dirname,'..'),server=http.createServer((req,res)=>{try{const file=new URL(req.url,'http://127.0.0.1').pathname.slice(1)||'index.html';if(!/^[a-z0-9.\-]+$/.test(file))throw Error('not found');const buf=fs.readFileSync(path.join(root,file));res.setHeader('content-type',file.endsWith('.html')?'text/html; charset=utf-8':file.endsWith('.js')?'application/javascript':file.endsWith('.svg')?'image/svg+xml':'application/json');res.end(buf)}catch{res.statusCode=404;res.end()}});
function synthetic(){const rosters={a:[],b:[]},lineups={a:{},b:{}};for(const side of ['a','b'])for(let i=1;i<=6;i++){const id=side+i;rosters[side].push({id,number:String(i),role:'field',name:'Игрок '+i});lineups[side][i]=id}let mt=M.startSet(M.newMatch({rosters}),{lineups,firstServer:'a'});mt=M.appendRally(mt,{id:'r1',winner:'b',contacts:[{side:'a',playerId:'a1',skill:'Подача',quality:'+'},{side:'b',playerId:'b6',skill:'Приём',quality:'++'},{side:'b',playerId:'b2',skill:'Передача',passType:'быстро',combination:'вход в зону'},{side:'b',playerId:'b4',skill:'Атака',quality:'++',result:'point',videoTimeSec:1,target:{x:1,y:.4}}]});mt=M.appendRally(mt,{id:'r2',winner:'b',contacts:[{side:'b',playerId:'b2',skill:'Подача',quality:'+',result:'inplay',videoTimeSec:2}]});return {...mt,teamNames:{a:'Синяя',b:'Жёлтая'}}}
function wav(){const rate=8000,seconds=10,n=rate*seconds*2,b=Buffer.alloc(44+n);b.write('RIFF',0);b.writeUInt32LE(36+n,4);b.write('WAVEfmt ',8);b.writeUInt32LE(16,16);b.writeUInt16LE(1,20);b.writeUInt16LE(1,22);b.writeUInt32LE(rate,24);b.writeUInt32LE(rate*2,28);b.writeUInt16LE(2,32);b.writeUInt16LE(16,34);b.write('data',36);b.writeUInt32LE(n,40);return b}
(async()=>{let browser;try{
 await new Promise(r=>server.listen(0,'127.0.0.1',r));const url='http://127.0.0.1:'+server.address().port+'/index.html';browser=await chromium.launch();
 for(const width of [390,1440]){const ctx=await browser.newContext({viewport:{width,height:900},serviceWorkers:'block'}),p=await ctx.newPage(),errors=[];p.on('pageerror',e=>errors.push(String(e)));p.on('dialog',d=>d.accept());try{
 await p.goto(url);const saved=()=>p.waitForFunction(()=>document.querySelector('#saveState')?.textContent.startsWith('Сохранено')&&document.querySelector('#writerNotice').hidden);await saved();
 await p.locator('#tabAnalysis').click();await p.locator('#file').setInputFiles({name:'report.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(synthetic()))});await p.waitForFunction(()=>document.querySelector('#message')?.textContent.includes('Матч импортирован'));await saved();
 await p.locator('#eventSkill').selectOption('Атака');assert.match(await p.locator('#reportCount').innerText(),/1 строк из 1 · 1 касаний из 1/);assert.match(await p.locator('#reportRows').innerText(),/100/);
 await p.locator('#reportGroup').selectOption('rotation');assert.match(await p.locator('#reportRows').innerText(),/R1/);
 const [report]=await Promise.all([p.waitForEvent('download'),p.locator('#reportCsv').click()]);assert.equal(report.suggestedFilename(),'volleyscout-report.csv');assert.ok(fs.readFileSync(await report.path(),'utf8').includes('Эффективность'));
 await p.locator('#transitionDetails > summary').click();
 await p.waitForFunction(()=>document.querySelector('#transitionStatus').textContent.includes('из 2'));
 assert.match(await p.locator('#transitionStatus').textContent(),/1 связок из 2/);
 await p.locator('#transitionSide').selectOption('b');
 await p.locator('#transitionGroup').selectOption('attacker');
 await p.locator('#transitionRotation').selectOption('1');
 assert.match(await p.locator('#transitionStatus').textContent(),/1 связок из 1/);
 const [row]=await p.locator('#transitionRows tr').all();
 const cells=await row.locator('td').allTextContents();
 assert.deepEqual(cells.slice(1,10),['1','1','1','100%','1/1','100%','1','0','100%']);
 assert.match(cells[0],/Игрок 4/);
 const [transitions]=await Promise.all([p.waitForEvent('download'),p.locator('#transitionCsv').click()]);
 assert.equal(transitions.suggestedFilename(),'volleyscout-receive-first-attack.csv');
 assert.match(fs.readFileSync(await transitions.path(),'utf8'),/Розыгрыши на приёме.*Покрытие исходов/);
 await p.locator('#transitionGroup').selectOption('combination');
 assert.match(await p.locator('#transitionRows').innerText(),/вход в зону/);
 await p.locator('#transitionGroup').selectOption('target');
 assert.match(await p.locator('#transitionRows').innerText(),/4\/3/);
 await p.locator('#transitionGroup').selectOption('grade');
 assert.match(await p.locator('#transitionRows').innerText(),/\+\+/);
 await p.locator('#transitionDistribution summary').click();
 assert.match(await p.locator('#transitionDistributionRows').innerText(),/Игрок 2[\s\S]*Игрок 4/);
 const [distCsv]=await Promise.all([p.waitForEvent('download'),p.locator('#transitionDistributionCsv').click()]);
 assert.match(fs.readFileSync(await distCsv.path(),'utf8'),/Передавший.*Всего передач/);
 await p.locator('#transitionVideo').click();
 assert.equal(await p.locator('#playlistSelect option').count(),1);
 assert.match(await p.locator('#playlistSelect option').first().textContent(),/№1\.4.*Атака/);
 assert.equal(await p.locator('#playlistKind').inputValue(),'coach');
 await p.locator('#tabAnalysis').click();
 await p.locator('#transitionGrade').selectOption('unknown');
 assert.equal(await p.locator('#transitionCsv').isDisabled(),true);
 await p.locator('#tabLibrary').click();await p.locator('#archiveSave').click();await p.locator('#tabAnalysis').click();
 const archived=await p.locator('#compareMatchB option').allTextContents();assert.ok(archived.some(t=>t.includes('Синяя')));
 const id=await p.locator('#compareMatchB option').filter({hasText:'Синяя — Жёлтая'}).last().getAttribute('value');
 await p.locator('#compareMatchA').selectOption('current');await p.locator('#compareSideA').selectOption('a');await p.locator('#compareMatchB').selectOption(id);await p.locator('#compareSideB').selectOption('b');await p.locator('#compareRun').click();
 const so=p.locator('#compareRows tr').filter({has:p.locator('td').getByText('Side-Out',{exact:true})});assert.match(await so.innerText(),/0\/1.*1\/1/s);
 assert.equal(await p.locator('#compareCsv').isDisabled(),false);await p.locator('#compareSideB').selectOption('a');assert.equal(await p.locator('#compareCsv').isDisabled(),true);
 await p.locator('#eventReset').click();await p.locator('#eventVideo').check();assert.match(await p.locator('#eventCount').innerText(),/Найдено: 2 из 5/);await p.locator('#eventBuildPlaylist').click();assert.equal(await p.locator('#playlistSelect option').count(),2);await p.locator('#playlistPlay').click();assert.match(await p.locator('#playlistStatus').innerText(),/Сначала выберите видео/);
 await p.locator('#videoFile').setInputFiles({name:'fixture.wav',mimeType:'audio/wav',buffer:wav()});await p.waitForFunction(()=>document.querySelector('#videoPlayer').duration>=10);
 await p.locator('#playlistNext').click();assert.match(await p.locator('#playlistStatus').innerText(),/2 \/ 2/);await p.locator('#playlistPlay').click();await p.waitForFunction(()=>!document.querySelector('#videoPlayer').paused);await p.locator('#videoPlayer').evaluate(v=>{v.currentTime=7.1});await p.waitForFunction(()=>document.querySelector('#playlistStatus').textContent.includes('Эпизод завершён'));assert.equal(await p.locator('#videoPlayer').evaluate(v=>v.paused),true);
 await p.locator('#playlistClear').click();assert.equal(await p.locator('#playlistPanel').isVisible(),false);assert.deepEqual(errors,[]);
 console.log('PASS reports '+width+'px: filter groups, actual CSV, archive comparison, playlist selection and real local media stop');
 }finally{await ctx.close()}}
}finally{if(browser)await browser.close();server.close()}})().catch(e=>{console.error(e);process.exitCode=1;server.close()});
