'use strict';
const assert=require('node:assert/strict'),http=require('node:http'),fs=require('node:fs'),path=require('node:path');
const {chromium}=require('playwright'),M=require('../match.js'),D=require('../durable.js');
const root=path.resolve(__dirname,'..'),server=http.createServer((req,res)=>{try{
 const file=new URL(req.url,'http://127.0.0.1').pathname.slice(1)||'index.html';if(!/^[a-z0-9._-]+$/.test(file))throw Error();
 const bytes=fs.readFileSync(path.join(root,file));res.writeHead(200,{'Content-Type':file.endsWith('.html')?'text/html; charset=utf-8':'application/javascript'}).end(bytes);
}catch{res.writeHead(404).end()}});
function synthetic(){const rosters={a:[],b:[]},lineups={a:{},b:{}};for(const side of ['a','b'])for(let i=1;i<=6;i++){const id=side+i;rosters[side].push({id,number:String(i),role:'field',name:'QA '+id});lineups[side][i]=id;}
 const m=M.startSet(M.newMatch({rosters}),{lineups,firstServer:'a'});
 return M.appendRally(m,{id:'material-r1',winner:'a',contacts:[{side:'a',playerId:'a1',skill:'serve',result:'point',quality:'++',videoTimeSec:5}]});
}
function capture(p){return p.evaluate(async()=>{const db=await ScoutDurable.open(indexedDB);try{const r=await ScoutDurable.read(db),s=r.snapshot;return {match:s.match,draft:s.draft,history:s.eventHistory}}finally{db.close()}})}
const saved=p=>p.waitForFunction(()=>document.querySelector('#writerNotice').hidden&&document.querySelector('#saveState').textContent.startsWith('Сохранено'));
const upload=(p,id,data)=>p.locator('#'+id).setInputFiles({name:'fixture.json',mimeType:'application/json',buffer:Buffer.from(typeof data==='string'?data:JSON.stringify(data))});
(async()=>{let b;try{
 await new Promise(r=>server.listen(0,'127.0.0.1',r));const url='http://127.0.0.1:'+server.address().port;
 b=await chromium.launch(process.env.PW_CHROME_PATH?{executablePath:process.env.PW_CHROME_PATH}:{});
 const newPage=async()=>{const ctx=await b.newContext({viewport:{width:390,height:844},serviceWorkers:'block'}),p=await ctx.newPage();p.setDefaultTimeout(7500);p.on('dialog',d=>d.accept());await p.goto(url);await saved(p);return p};
 const a=await newPage(),click=(p,id)=>p.locator('#'+id).click(),details=(p,id)=>p.locator('#'+id+' > summary').click();
 await upload(a,'file',synthetic());await a.waitForFunction(()=>document.querySelector('#message').textContent.includes('Матч импортирован'));await saved(a);
 await click(a,'tabLibrary');await click(a,'archiveSave');
 await click(a,'tabAnalysis');await details(a,'reportPresets');
 await a.locator('#reportPresetName').fill('Материалы теста');await click(a,'reportPresetSave');
 await a.locator('#seasonSection > details > summary').click();
 await a.locator('#seasonTeamName').fill('QA сезон');
 await a.locator('#seasonMatchList .season-match select').first().selectOption('a');
 await a.locator('#seasonSelectionName').fill('Сезон теста');await click(a,'seasonSelectionSave');
 await a.waitForFunction(()=>document.querySelector('#seasonSelectionList').value==='Сезон теста');
 await click(a,'eventBuildPlaylist');await a.locator('#playlistName').fill('QA видеоподборка');await click(a,'playlistSave');
 await a.waitForFunction(()=>document.querySelector('#playlistTrimStatus').textContent.includes('сохранена'));
 await a.evaluate(key=>localStorage.setItem(key,JSON.stringify([{scope:'1'.repeat(64),media:'2'.repeat(64),offset:1.75},{scope:'3'.repeat(64),media:'4'.repeat(64),model:{offset:0.75,scale:1.05}},{scope:'5'.repeat(64),media:'6'.repeat(64),segments:[[0,5,0,5],[6,11,5,10]]}])),D.materialKeys.videoAlignmentRaw);
 await a.locator('#backupPanel').evaluate(e=>e.open=true);
 const [download]=await Promise.all([a.waitForEvent('download'),click(a,'backupAll')]);
 const pack=JSON.parse(fs.readFileSync(await download.path(),'utf8'));assert.equal(pack.version,2);assert.equal(Object.keys(pack.materials).length,4);
 const original=await capture(a),bpage=await newPage();
 async function restore(p,data){await Promise.all([p.waitForEvent('load'),upload(p,'restoreFile',data)]);await saved(p)}
 await restore(bpage,pack);assert.deepEqual(await capture(bpage),original);
 const materials=await bpage.evaluate(keys=>Object.fromEntries(Object.entries(keys).map(([k,v])=>[k,localStorage.getItem(v)])),D.materialKeys);
 assert.deepEqual(materials,pack.materials);
 await click(bpage,'tabAnalysis');await details(bpage,'reportPresets');await bpage.locator('#reportPresetSelect').selectOption({label:'Материалы теста'});await click(bpage,'reportPresetApply');
 await bpage.locator('#seasonSection > details > summary').click();await bpage.locator('#seasonSelectionList').selectOption('Сезон теста');await click(bpage,'seasonSelectionOpen');
 await bpage.waitForFunction(()=>document.querySelector('#seasonStatus').textContent.includes('открыта'));await click(bpage,'seasonRun');
 assert.match(await bpage.locator('#seasonStatus').textContent(),/1 матча/);
 await click(bpage,'videoCollectionsOpen');
 await bpage.waitForFunction(()=>document.querySelector('#videoCollectionsSelect').selectedOptions[0]?.textContent==='QA видеоподборка');await click(bpage,'videoCollectionsLoad');
 assert.equal(await bpage.locator('#playlistSelect option').count(),1);
 for(const [fixture,needle] of [[{...pack,materials:{...pack.materials,videoAlignmentRaw:'null'}},'Повреждены рабочие материалы'],[{...pack,materials:{...pack.materials,videoAlignmentRaw:'[]'}},'Конфликт рабочих материалов']]){
  await upload(bpage,'restoreFile',fixture);await bpage.waitForFunction(n=>document.querySelector('#message').textContent.includes(n),needle);
  assert.deepEqual(await capture(bpage),original);assert.equal(await bpage.evaluate(key=>localStorage.getItem(key),D.materialKeys.videoAlignmentRaw),pack.materials.videoAlignmentRaw);
 }
 const old={...pack,version:1};delete old.materials;
 await restore(bpage,old);assert.equal(await bpage.evaluate(key=>localStorage.getItem(key),D.materialKeys.reportPresetsRaw),pack.materials.reportPresetsRaw);
 assert.deepEqual(await capture(bpage),original);
 console.log('PASS recovery v2: four materials, real restore to a fresh profile, live reports, pinned season, playlist, safe conflict, v1 compatibility');
}finally{await b?.close();server.close()}})().catch(e=>{console.error(e);process.exitCode=1;server.close()});
