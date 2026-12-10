'use strict';
/* Paired confirmation latency, unlike synchronous dispatch-only metric. */
const assert=require('node:assert/strict'),http=require('node:http'),fs=require('node:fs'),path=require('node:path'),{execFileSync}=require('node:child_process'),{chromium}=require('playwright');
const root=path.resolve(__dirname,'..'),baseline=execFileSync('git',['show','44f667de6dbe8298e595333c749ad458c686dd3b:scout-beta/rebuild/index.html']);
const server=http.createServer((req,res)=>{try{const file=new URL(req.url,'http://127.0.0.1').pathname.slice(1);if(!/^[a-z0-9.\-]+$/.test(file))throw Error('not found');const buf=file==='baseline.html'?baseline:fs.readFileSync(path.join(root,file));res.setHeader('content-type',file.endsWith('.html')?'text/html; charset=utf-8':file.endsWith('.js')?'application/javascript':file.endsWith('.svg')?'image/svg+xml':'application/json');res.end(buf)}catch{res.statusCode=404;res.end()}});
const median=a=>{const x=[...a].sort((a,b)=>a-b);return (x[Math.floor((x.length-1)/2)]+x[Math.ceil((x.length-1)/2)])/2};
(async()=>{let browser;try{
 await new Promise(r=>server.listen(0,'127.0.0.1',r));const url='http://127.0.0.1:'+server.address().port;browser=await chromium.launch();
 const result={baseline:[],candidate:[]},heights={};
 for(let round=0;round<2;round++)for(const type of round?['candidate','baseline']:['baseline','candidate']){
 const ctx=await browser.newContext({viewport:{width:390,height:844},serviceWorkers:'block'}),p=await ctx.newPage();try{
 await p.goto(url+'/'+(type==='baseline'?'baseline.html':'index.html'));await p.waitForFunction(()=>document.querySelector('#saveState')?.textContent.startsWith('Сохранено')&&document.querySelector('#writerNotice').hidden);await p.locator('#tabLive').click();await p.locator('#compactMode').click();
 heights[type]=await p.evaluate(()=>Object.fromEntries(['liveWorkspace','courtSection','touchSection','finishSection'].map(id=>[id,Math.round(document.getElementById(id).getBoundingClientRect().height)])));
 for(let i=0;i<20;i++){const elapsed=await p.evaluate(()=>new Promise((resolve,reject)=>{
  const el=document.querySelector('#saveState'),start=performance.now();let observedPending=false;const timer=setTimeout(()=>{observer.disconnect();reject(Error('Confirmation timeout'))},10000);
  const observer=new MutationObserver(()=>{if(el.textContent.startsWith('СОХРАНЯЕТСЯ'))observedPending=true;if(el.textContent.startsWith('ОШИБКА')){clearTimeout(timer);observer.disconnect();reject(Error(el.textContent))}else if(observedPending&&el.textContent.startsWith('Сохранено')){clearTimeout(timer);observer.disconnect();resolve(performance.now()-start)}});observer.observe(el,{childList:true,subtree:true,characterData:true});
  const click=id=>document.querySelector(id).click(),player=(side,zone)=>[...document.querySelectorAll('#courts .team-'+side+' .player')].find(x=>x.querySelector('small').textContent.startsWith('Зона '+zone)).click(),skill=n=>document.querySelector('#actions button:nth-child('+n+')').click();
  player('a','1');skill(1);click('#add');player('b','6');skill(2);click('#add');player('b','3');skill(3);click('#add');player('b','4');skill(4);click('#add');click('#winA');observedPending=el.textContent.startsWith('СОХРАНЯЕТСЯ');
 }));if(i>=4)result[type].push(elapsed)}
 assert.match(await p.locator('#score').innerText(),/20\s*:\s*0/);const s=await p.evaluate(async()=>{const db=await ScoutDurable.open(indexedDB);try{return (await ScoutDurable.read(db)).snapshot}finally{db.close()}});assert.equal(s.match.sets[0].events.length,20);assert.equal(s.match.sets[0].events.reduce((n,e)=>n+e.contacts.length,0),80);
 }finally{await ctx.close()}}
 console.log('SCOUT_ACK_PERF '+JSON.stringify({baseline:'P2.2 44f667d',candidate:fs.readFileSync(path.join(root,'index.html'),'utf8').match(/name="volleyscout-build" content="([^"]+)"/)?.[1]||'unknown',samplesPerBuild:result.baseline.length,baselineMedianMs:median(result.baseline),candidateMedianMs:median(result.candidate),heights,baselineSamples:result.baseline,candidateSamples:result.candidate}));
}finally{if(browser)await browser.close();server.close()}})().catch(e=>{console.error(e);process.exitCode=1;server.close()});
