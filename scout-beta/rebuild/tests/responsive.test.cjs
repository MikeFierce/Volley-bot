'use strict';
const assert=require('node:assert/strict'),http=require('node:http'),fs=require('node:fs'),path=require('node:path'),{chromium,webkit}=require('playwright');
const root=path.resolve(__dirname,'..');
const server=http.createServer((req,res)=>{try{const file=new URL(req.url,'http://127.0.0.1').pathname.slice(1)||'index.html';if(!/^[a-z0-9.\-]+$/.test(file))throw Error('not found');const buf=fs.readFileSync(path.join(root,file));res.setHeader('content-type',file.endsWith('.html')?'text/html; charset=utf-8':file.endsWith('.js')?'application/javascript':file.endsWith('.svg')?'image/svg+xml':'application/json');res.end(buf)}catch{res.statusCode=404;res.end()}});
const saved=p=>p.waitForFunction(()=>document.querySelector('#saveState')?.textContent.startsWith('Сохранено')&&document.querySelector('#writerNotice').hidden,{},{timeout:20000});
async function bounds(p,selector,width,minHeight=0){const elements=p.locator(selector);for(const el of await elements.all()){if(!await el.isVisible())continue;const r=await el.boundingBox();assert.ok(r&&r.x>=-2&&r.x+r.width<=width+2,'Horizontal overflow '+selector+' at '+width+': '+JSON.stringify(r));assert.ok(r.height>=minHeight-1,'Touch target too small '+selector+' at '+width)}}
(async()=>{try{await new Promise(r=>server.listen(0,'127.0.0.1',r));const url='http://127.0.0.1:'+server.address().port+'/index.html';
for(const [name,runner,widths] of [['Chromium',chromium,[320,390,768,1440]],['WebKit',webkit,[390]]]){
 const browser=await runner.launch();try{for(const width of widths){const mobile=width<=650,ctx=await browser.newContext({viewport:{width,height:mobile?844:900},...(name==='WebKit'?{isMobile:true,hasTouch:true,deviceScaleFactor:3}:{}),serviceWorkers:'block'}),p=await ctx.newPage(),errors=[];p.on('pageerror',e=>errors.push(String(e)));
 try{
  await p.goto(url);await saved(p);await p.locator('#tabSetup').click();await p.locator('#editRosterA').click();await bounds(p,'#rosterDialog',width);await bounds(p,'#rosterDialog input,#rosterDialog select',width);await p.locator('#cancelRosterRows').click();
  await p.locator('#tabLive').click();await bounds(p,'.live-toolbar-actions button',width,mobile?44:0);await bounds(p,'#courts .player',width,mobile?44:0);
  await p.locator('#winA').evaluate(b=>b.click());await saved(p);assert.match(await p.locator('#score').innerText(),/1\s*:\s*0/);
  if(mobile){await bounds(p,'#mobileQuick button',width,44);assert.match(await p.locator('#mobileUndo').innerText(),/Действие/);await p.locator('#mobileUndo').click()}else{await p.locator('#tabLive').focus();await p.keyboard.press('Control+z')}
  await saved(p);assert.match(await p.locator('#score').innerText(),/0\s*:\s*0/);
  if(mobile)await p.locator('#quickRedoEvent').click();else await p.keyboard.press('Control+Shift+z');
  await saved(p);assert.match(await p.locator('#score').innerText(),/1\s*:\s*0/);
  await p.locator('#courts .player.serving').first().evaluate(b=>b.click());await p.locator('#actions button').first().evaluate(b=>b.click());await p.locator('#add').evaluate(b=>b.click());await saved(p);assert.match(await p.locator('#draft').innerText(),/розыгрыше: 1/);
  if(mobile){assert.match(await p.locator('#mobileUndo').innerText(),/Касание/);await p.locator('#mobileUndo').click()}else await p.locator('#quickUndoEvent').click();
  await saved(p);assert.match(await p.locator('#draft').innerText(),/розыгрыше: 0/);
  await p.reload();await saved(p);assert.match(await p.locator('#score').innerText(),/1\s*:\s*0/);
  await p.locator('#tabAnalysis').click();await bounds(p,'#historySet',width);await p.locator('#tabLibrary').click();await p.locator('#cloudPanel summary').click();await bounds(p,'#cloudConnect',width,mobile?44:0);assert.deepEqual(errors,[]);
  console.log('PASS '+name+' '+width+'px: roster, live actions, undo, redo, reload, analytics, cloud layout');
 }finally{await ctx.close()}}}finally{await browser.close()}}
}finally{server.close()}})().catch(e=>{console.error(e);process.exitCode=1;server.close()});
