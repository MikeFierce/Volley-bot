'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),http=require('node:http'),path=require('node:path'),fs=require('node:fs/promises');
const {chromium}=require('playwright');
function fixture(){
 const score=(n,i)=>'*p'+String(n).padStart(2,'0')+':00;;;;;;;;'+i+';';
 const list=[];
 for(let set=1;set<=3;set++){
  list.push('*01SH#;;;;;;;00.00.01;'+set+';;;;;','*02AH#;;;;;;;00.00.02;'+set+';;;;;');
  list.push('a$$&H#','xUNKNOWN;preserve-me');
  for(let n=1;n<=25;n++)list.push(score(n,set));
  list.push('**'+set+'set');
 }
 return Buffer.from(['[3DATAVOLLEYSCOUT]','VIS;synthetic;','[3MATCH]',';synthetic;;;;;;;;1;Z;','[3TEAMS]','A;=Synthetic A;3;','B;Synthetic B;0;','[3SET]','True;;;;25-0;;;','True;;;;25-0;;;','True;;;;25-0;;;','[3SCOUT]',...list].join('\r\n')+'\r\n\0');
}
test('DVW analysis, filtered CSV and exact source download do not change a confirmed match',{timeout:55000},async()=>{
 const root=path.join(__dirname,'..'),server=http.createServer(async(req,res)=>{
  try{const p=new URL(req.url,'http://127.0.0.1').pathname.slice(1)||'index.html';if(!/^[a-z0-9._-]+$/i.test(p))throw Error();
  res.setHeader('content-type',p.endsWith('.html')?'text/html; charset=utf-8':'application/javascript');res.end(await fs.readFile(path.join(root,p)));}
  catch{res.statusCode=404;res.end();}
 });
 const b=await chromium.launch(process.env.CHROME?{executablePath:process.env.CHROME}:{});
 try{
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  const ctx=await b.newContext({viewport:{width:390,height:844},acceptDownloads:true,isMobile:true,hasTouch:true,serviceWorkers:'block'}),p=await ctx.newPage(),errors=[];
  p.on('pageerror',e=>errors.push(String(e)));
  const ready=()=>p.waitForFunction(()=>document.querySelector('#saveState').textContent.startsWith('Сохранено')&&document.querySelector('#writerNotice').hidden);
  const snapshot=()=>p.evaluate(async()=>{const db=await ScoutDurable.open(indexedDB);try{return (await ScoutDurable.read(db)).snapshot}finally{db.close()}});
  await p.goto('http://127.0.0.1:'+server.address().port+'/index.html');await ready();
  await p.locator('#tabLive').tap();await p.locator('#winA').tap();await ready();const original=await snapshot();
  await p.locator('#tabLibrary').tap();await p.locator('#dvwDetails summary').tap();
  const data=fixture();
  const load=buffer=>p.locator('#dvwFile').setInputFiles({name:'synthetic.dvw',mimeType:'application/octet-stream',buffer});
  await load(data);
  await p.waitForFunction(()=>document.querySelector('#dvwStatus').textContent.includes('журнал')||!document.querySelector('#dvwTools').hidden);
  assert.match(await p.locator('#dvwLedger').innerText(),/3:0 · 25:0, 25:0, 25:0 · 75 очков/);
  await p.locator('#dvwSet').selectOption('2');await p.locator('#dvwSkill').selectOption('A');
  assert.equal(await p.locator('#dvwLedger tbody tr').count(),1);
  async function download(id){const done=p.waitForEvent('download');await p.locator(id).tap();return fs.readFile(await (await done).path());}
  const contacts=(await download('#dvwContactsCsv')).toString('utf8');
  assert.equal(contacts.trim().split('\r\n').length,2);
  assert.match(contacts,/"2";"1";"'=Synthetic A";"2";"Атака"/);
  assert.equal((await download('#dvwPointsCsv')).toString('utf8').trim().split('\r\n').length,76);
  const raw=(await download('#dvwRawCsv')).toString('utf8');assert.ok(raw.includes('a$$&H#'));assert.ok(raw.includes('xUNKNOWN;preserve-me'));
  assert.deepEqual(await download('#dvwOriginal'),data);
  await load(Buffer.from(data.toString('utf8').replace('*p01:00','*p02:00')));
  await p.waitForFunction(()=>document.querySelector('#dvwStatus').textContent.includes('нарушают последовательность'));
  assert.equal(await p.locator('#dvwTools').isVisible(),false);
  assert.deepEqual(await snapshot(),original);
  // Import a separate completed synthetic native match, then exercise the real
  // DVW download and JSON conversion through the library controls.
  const {fixture:nativeFixture}=require('./dvw-fixture.cjs'),fixtureMatch={...nativeFixture(true),teamNames:{a:'Synthetic Home',b:'Synthetic Away'}};
  await p.locator('#tabAnalysis').tap();
  p.once('dialog',d=>d.accept());
  await p.locator('#file').setInputFiles({name:'synthetic.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(fixtureMatch))});
  await p.waitForFunction(()=>document.querySelector('#score').textContent.trim()==='15 : 1');
  await ready();const finished=await snapshot();
  await p.locator('#tabLibrary').tap();if(!await p.locator('#dvwTools').isVisible()&&!await p.locator('#dvwDetails').evaluate(el=>el.open))await p.locator('#dvwDetails summary').tap();
  const nativeDvw=await download('#dvwWrite');assert.match(nativeDvw.toString('utf8'),/GENERATOR-PRG: VolleyScout/);
  await load(nativeDvw);
  await p.waitForFunction(()=>!document.querySelector('#dvwNative').disabled);
  assert.match(await p.locator('#dvwLedger').innerText(),/2:1 · 25:1, 1:25, 15:1/);
  const rosters=(await download('#dvwRostersCsv')).toString('utf8');assert.match(rosters,/Synthetic Home/);
  assert.deepEqual(await download('#dvwOriginal'),nativeDvw);
  const converted=JSON.parse((await download('#dvwNative')).toString('utf8'));
  const Match=require('../match.js');
  assert.deepEqual(Match.derive(converted).won,{a:2,b:1});assert.deepEqual(converted.teamNames,fixtureMatch.teamNames);
  assert.deepEqual(await snapshot(),finished);
  assert.deepEqual(errors,[]);
 }finally{await b.close();server.close()}
});
