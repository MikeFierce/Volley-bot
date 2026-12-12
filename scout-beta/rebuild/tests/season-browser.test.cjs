'use strict';
const assert=require('node:assert/strict'),http=require('node:http'),fs=require('node:fs'),path=require('node:path'),{chromium}=require('playwright');
const source=path.resolve(__dirname,'..'),M=require('../match.js');
const server=http.createServer((req,res)=>{try{
 const file=new URL(req.url,'http://127.0.0.1').pathname.slice(1)||'index.html';
 if(!/^[a-z0-9.\-]+$/.test(file))throw Error();res.setHeader('content-type',file.endsWith('.html')?'text/html; charset=utf-8':'application/javascript');res.end(fs.readFileSync(path.join(source,file)));
}catch{res.statusCode=404;res.end();}});
const lineups={a:{},b:{}},rosters={a:[],b:[]};
for(const side of ['a','b'])for(let i=1;i<=6;i++){const id=side+i;lineups[side][i]=id;rosters[side].push({id,name:'QA '+id,number:String(i),role:'field'});}
function fixture(key,name){
 let m=M.startSet(M.newMatch({rosters}),{lineups,firstServer:'a'});
 m=M.appendRally(m,{id:key+'-r1',winner:'a',contacts:[{side:'a',playerId:'a1',skill:'serve',quality:'++',result:'point'}]});
 return {...m,teamNames:{a:name,b:'Соперник '+name}};
}
(async()=>{let b;try{
 await new Promise(r=>server.listen(0,'127.0.0.1',r));const url='http://127.0.0.1:'+server.address().port+'/index.html';
 b=await chromium.launch(process.env.PW_CHROME_PATH?{executablePath:process.env.PW_CHROME_PATH}:{});const p=await b.newPage({viewport:{width:768,height:900},serviceWorkers:'block'});p.setDefaultTimeout(5000);
 const save=()=>p.waitForFunction(()=>document.querySelector('#saveState')?.textContent.startsWith('Сохранено')&&document.querySelector('#writerNotice').hidden);
 const errors=[];p.on('pageerror',e=>errors.push(String(e)));p.on('dialog',d=>d.accept());
 await p.goto(url);await save();
 for(const [id,name] of [['qa-first','Вымышленная 1'],['qa-second','Вымышленная 2'],['qa-first','Версия первого матча']]){
  await p.locator('#tabAnalysis').click();
  await p.locator('#file').setInputFiles({name:'qa.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(fixture(id,name)))});
  await p.waitForFunction(()=>document.querySelector('#message')?.textContent.includes('Матч импортирован'));
  await save();await p.locator('#tabLibrary').click();await p.locator('#archiveSave').click();await save();
 }
 await p.locator('#tabAnalysis').click();
 assert.ok(await p.locator('#seasonSection > details > summary').isVisible(),'season archive selection should exist');
 await p.locator('#seasonSection > details > summary').click();
 await p.locator('#seasonTeamName').fill('Сезон QA');
 const list=p.locator('#seasonMatchList .season-match');
 for(const name of ['Вымышленная 1','Вымышленная 2']){
  const row=list.filter({has:p.getByText(name+' — Соперник '+name,{exact:false})}).first();
  await row.locator('select').selectOption('a');await row.locator('details summary').click();
  await row.locator('input[data-player-id="a1"]').fill('qa-server');
 }
 await p.locator('#seasonRun').click();
 assert.match(await p.locator('#seasonStatus').innerText(),/2 матча/);
 const values=await p.locator('#seasonRows tr').allTextContents();
 assert.ok(values.some(t=>t.includes('qa-server')&&t.includes('2')));
 assert.ok(values.some(t=>t.includes('Своя R1 · брейки')&&t.includes('2/2 (100%')));
 assert.ok(values.some(t=>t.includes('Соперник R1 · брейки')&&t.includes('2/2 (100%')));
 const [d]=await Promise.all([p.waitForEvent('download'),p.locator('#seasonCsv').click()]);
 assert.equal(d.suggestedFilename(),'volleyscout-season.csv');
 const csv=fs.readFileSync(await d.path(),'utf8');assert.match(csv,/"qa-server";/);assert.match(csv,/"Сезон QA";/);assert.match(csv,/Своя R1 · брейки/);
 const dup=list.filter({has:p.getByText('Версия первого матча — Соперник',{exact:false})}).first();
 await dup.locator('select').selectOption('a');assert.ok(await p.locator('#seasonCsv').isDisabled());
 await p.locator('#seasonRun').click();assert.match(await p.locator('#seasonStatus').innerText(),/версии|дубликат/i);assert.ok(await p.locator('#seasonCsv').isDisabled());
 await p.reload();await save();assert.deepEqual(errors,[]);
 console.log('PASS season selection and explicit identity, unknown coverage, duplicate guard, CSV, no JS errors');
}finally{if(b)await b.close();server.close()}})().catch(e=>{console.error(e);process.exitCode=1;server.close()});
