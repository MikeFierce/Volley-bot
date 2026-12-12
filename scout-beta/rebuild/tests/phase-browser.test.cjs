'use strict';
const assert=require('node:assert/strict'),http=require('node:http'),fs=require('node:fs'),path=require('node:path');
const {chromium}=require('playwright'),M=require('../match.js');
const root=path.resolve(__dirname,'..');
const server=http.createServer((req,res)=>{try{
 const file=new URL(req.url,'http://127.0.0.1').pathname.slice(1)||'index.html';
 if(!/^[a-z0-9._-]+$/.test(file))throw Error();
 const fileBytes=fs.readFileSync(path.join(root,file));res.writeHead(200,{'Content-Type':file.endsWith('.html')?'text/html; charset=utf-8':'application/javascript'}).end(fileBytes);
}catch{res.writeHead(404).end()}});
function synthetic(){
 const rosters={a:[],b:[]},lineups={a:{},b:{}};
 for(const side of ['a','b'])for(let i=1;i<=6;i++){const id=side+i;rosters[side].push({id,name:'Player '+id,number:String(i),role:'field'});lineups[side][i]=id;}
 let m=M.startSet(M.newMatch({rosters}),{lineups,firstServer:'a'});
 m=M.appendRally(m,{id:'one',winner:'b',contacts:[{side:'a',playerId:'a1',skill:'serve'},{side:'b',playerId:'b6',skill:'receive',quality:'+'},{side:'b',playerId:'b3',skill:'attack',result:'inplay'},{side:'a',playerId:'a3',skill:'block',result:'inplay',quality:'+',videoTimeSec:2},{side:'a',playerId:'a5',skill:'dig',quality:'/',videoTimeSec:3}]});
 m=M.appendRally(m,{id:'two',winner:'a',contacts:[{side:'b',playerId:'b2',skill:'serve'},{side:'a',playerId:'a6',skill:'receive'},{side:'a',playerId:'a4',skill:'attack',result:'point',videoTimeSec:5}]});
 return m;
}
(async()=>{let b;try{
 await new Promise(r=>server.listen(0,'127.0.0.1',r));
 b=await chromium.launch(process.env.PW_CHROME_PATH?{executablePath:process.env.PW_CHROME_PATH}:{});
 const p=await b.newPage({viewport:{width:390,height:844},serviceWorkers:'block'}),errors=[];
 p.setDefaultTimeout(7500);p.on('pageerror',e=>errors.push(String(e)));p.on('dialog',d=>d.accept());
 await p.goto('http://127.0.0.1:'+server.address().port);
 await p.waitForFunction(()=>document.querySelector('#writerNotice').hidden);
 await p.locator('#tabAnalysis').click();
 await p.locator('#file').setInputFiles({name:'phases.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(synthetic()))});
 await p.waitForFunction(()=>document.querySelector('#message').textContent.includes('Матч импортирован')&&document.querySelector('#saveState').textContent.startsWith('Сохранено'));
 await p.locator('#eventSkill').selectOption({label:'Атака'});await p.locator('#reportGroup').selectOption('playerRotation');
 assert.match(await p.locator('#reportRows').innerText(),/Player b3.*R1/s);
 await p.locator('#phaseDetails > summary').click();await p.waitForFunction(()=>document.querySelector('#phaseStatus').textContent.includes('Снятие 1/1'));
 assert.match(await p.locator('#phaseStatus').textContent(),/брейки 0\/1/);
 await p.locator('#phaseGroup').selectOption('opponentRotations');await p.locator('#phaseOrder').selectOption('receive');await p.locator('#phaseMin').fill('1');
 assert.match(await p.locator('#phaseRows tr').first().innerText(),/R2/);
 const [csv]=await Promise.all([p.waitForEvent('download'),p.locator('#phaseCsv').click()]);
 assert.match(fs.readFileSync(await csv.path(),'utf8'),/Розыгрыши на приёме.*Брейк/);
 await p.locator('#phaseRows tr').first().getByRole('button',{name:/Видео: На приёме/}).click();
 assert.equal(await p.locator('#playlistSelect option').count(),1);
 assert.match(await p.locator('#playlistSelect option').first().textContent(),/Атака/);
 await p.locator('#tabAnalysis').click();
 await p.locator('#phaseDefenseGroup').selectOption('defenseByPlayer');await p.locator('#phaseDefenseSkill').selectOption('dig');
 const row=p.locator('#phaseDefenseRows tr').first(),cells=await row.locator('td').allTextContents();
 assert.match(cells[0],/Player a5/);assert.equal(cells[14],'1');assert.equal(cells[11],'0');
 await row.getByRole('button',{name:/Видео/}).click();assert.equal(await p.locator('#playlistSelect option').count(),1);
 assert.match(await p.locator('#playlistSelect option').first().textContent(),/Защита/);
 assert.deepEqual(errors,[]);
 console.log('PASS tactical phases: ratios, opponent rotation, CSV, defense unknown result, filtered defense playlist');
}finally{await b?.close();server.close()}})().catch(e=>{console.error(e);process.exitCode=1;server.close()});
