'use strict';
const assert=require('node:assert/strict'),http=require('node:http'),fs=require('node:fs'),path=require('node:path');
const {chromium}=require('playwright');
const root=path.resolve(__dirname,'..'),server=http.createServer((req,res)=>{try{
 const file=new URL(req.url,'http://127.0.0.1').pathname.slice(1)||'index.html';if(!/^[a-z0-9._-]+$/.test(file))throw Error();
 const bytes=fs.readFileSync(path.join(root,file));res.writeHead(200,{'Content-Type':file.endsWith('.html')?'text/html; charset=utf-8':'application/javascript'}).end(bytes);
}catch{res.writeHead(404).end()}});
(async()=>{let b;try{
 await new Promise(r=>server.listen(0,'127.0.0.1',r));const url='http://127.0.0.1:'+server.address().port;
 b=await chromium.launch(process.env.PW_CHROME_PATH?{executablePath:process.env.PW_CHROME_PATH}:{});
 for(const width of [320,390]){
  const ctx=await b.newContext({viewport:{width,height:844},serviceWorkers:'block',hasTouch:true}),p=await ctx.newPage(),errors=[];
  p.setDefaultTimeout(7500);p.on('pageerror',e=>errors.push(String(e)));
  const tap=id=>p.locator('#'+id).tap();
  try{
   await p.goto(url);await p.waitForFunction(()=>document.querySelector('#writerNotice').hidden);
   await tap('tabLive');assert.equal(await p.locator('#compactToolsOpen').isVisible(),false);
   await tap('compactMode');await tap('compactToolsOpen');
   const button=p.locator('#compactSubs');assert.ok((await button.boundingBox()).height>=44);
   await p.keyboard.press('Escape');assert.equal(await p.locator('#compactTools').isVisible(),false);
   assert.equal(await p.locator('#compactToolsOpen').evaluate(e=>e===document.activeElement),true);
   for(const [id,target] of [['compactSubs','subsSection'],['compactJournal','journalSection'],['compactVideo','videoSection'],['compactSets','sets']]){
    await tap('compactToolsOpen');await tap(id);
    assert.equal(await p.locator('#compactTools').isVisible(),false);
    assert.equal(await p.locator('#'+target).evaluate(e=>e.contains(document.activeElement)),true);
    if(id==='compactVideo')assert.equal(await p.locator('#videoSection').evaluate(e=>e.open),true);
   }
   await tap('tabAnalysis');await p.locator('#screenLinks').getByRole('button',{name:'Приём–атака'}).tap();
   await p.waitForFunction(()=>document.querySelector('#transitionDetails').open);
   assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
   assert.deepEqual(errors,[]);
  }finally{await ctx.close()}
 }
 console.log('PASS compact workspace: 320/390 touch navigation, focus, Escape, min target size, analysis disclosure');
}finally{await b?.close();server.close()}})().catch(e=>{console.error(e);process.exitCode=1;server.close()});
