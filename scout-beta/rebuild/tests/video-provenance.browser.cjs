'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),http=require('node:http'),path=require('node:path'),fs=require('node:fs');
const {chromium}=require('playwright');
const root=path.resolve(process.env.SCOUT_REBUILD||path.join(__dirname,'..'));
const M=require(path.join(root,'match.js'));
const server=http.createServer((req,res)=>{
 const file=req.url.split('?')[0].slice(1)||'index.html';
 if(!/^[a-z0-9._-]+$/.test(file)){res.writeHead(404).end();return}
 try{const bytes=fs.readFileSync(path.join(root,file));res.writeHead(200,{'Content-Type':file.endsWith('.html')?'text/html; charset=utf-8':'application/javascript'}).end(bytes)}
 catch{res.writeHead(404).end()}
});
function fixture(){
 const rosters={a:[],b:[]},lineups={a:{},b:{}};
 for(const side of ['a','b'])for(let i=1;i<=6;i++){const id=side+i;rosters[side].push({id,name:'Synthetic '+id,number:String(i),role:'field'});lineups[side][i]=id;}
 const m=M.startSet(M.newMatch({rosters}),{lineups,firstServer:'a'});
 return M.appendRally(m,{id:'audit-r1',winner:'a',contacts:[{side:'a',playerId:'a1',skill:'serve',quality:'++',result:'point',videoTimeSec:5}]});
}
test('legacy marks and playlist never silently follow replaced local media',{timeout:45000},async()=>{
 let browser;try{
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 browser=await chromium.launch(process.env.CHROME?{executablePath:process.env.CHROME}:{});
 const page=await browser.newPage({serviceWorkers:'block'});page.setDefaultTimeout(5000);const loc=id=>page.locator('#'+id),errors=[];
 page.on('pageerror',e=>errors.push(String(e)));
 await page.goto('http://127.0.0.1:'+server.address().port);
 await page.waitForFunction(()=>document.querySelector('#writerNotice').hidden && document.querySelector('#saveState').textContent.startsWith('\u0421\u043e\u0445\u0440\u0430\u043d'));
 const recording=Buffer.from(await page.evaluate(async()=>{
  const canvas=document.createElement('canvas');canvas.width=32;canvas.height=32;document.body.append(canvas);
  const ctx=canvas.getContext('2d');ctx.fillRect(0,0,32,32);const stream=canvas.captureStream(12),recorder=new MediaRecorder(stream,{mimeType:'video/webm;codecs=vp8'}),chunks=[];
  return new Promise(resolve=>{
   let frame=0;const timer=setInterval(()=>{ctx.fillStyle=frame++%2?'blue':'yellow';ctx.fillRect(0,0,32,32)},80);
   recorder.ondataavailable=event=>chunks.push(event.data);
   recorder.onstop=async()=>{clearInterval(timer);stream.getTracks().forEach(track=>track.stop());resolve(Array.from(new Uint8Array(await new Blob(chunks).arrayBuffer())))};
   recorder.start();setTimeout(()=>recorder.stop(),700);
  });
 }));
 // A compact WAV has a known duration in all Chromium versions; used for timed Mark/seek assertions.
 const rate=8000,len=rate*10*2,wav=Buffer.alloc(44+len);
 for(const [offset,value] of [[0,'RIFF'],[8,'WAVEfmt '],[36,'data']])wav.write(value,offset);
 wav.writeUInt32LE(36+len,4);wav.writeUInt32LE(16,16);wav.writeUInt16LE(1,20);wav.writeUInt16LE(1,22);wav.writeUInt32LE(rate,24);wav.writeUInt32LE(rate*2,28);wav.writeUInt16LE(2,32);wav.writeUInt16LE(16,34);wav.writeUInt32LE(len,40);
 const selectFile=(name,mimeType,buffer)=>loc('videoFile').setInputFiles({name,mimeType,buffer});
 const src=()=>loc('videoPlayer').evaluate(v=>v.getAttribute('src'));
 const approveImport=dialog=>dialog.accept();page.on('dialog',approveImport);
 await loc('file').setInputFiles({name:'legacy.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(fixture()))});
 await loc('tabAnalysis').click();
 await loc('eventBuildPlaylist').click();page.off('dialog',approveImport);
 const dialogs=[];let accept=false;
 page.on('dialog',async dialog=>{dialogs.push(dialog.message());await (accept?dialog.accept():dialog.dismiss())});
 await selectFile('old.webm','video/webm',recording);
 assert.equal(dialogs.length,1,'legacy marks require explicit initial link');
 assert.equal(await src(),null);
 accept=true;
 await selectFile('old.wav','audio/wav',wav);
 await page.waitForFunction(()=>document.querySelector('#videoPlayer').duration===10);
 const original=await src();
 await loc('playlistStart').fill('4.2');
 await loc('playlistEnd').fill('3.9');
 await loc('playlistApply').click();
 assert.match(await loc('playlistTrimStatus').textContent(),/Начало/);
 await loc('playlistStart').fill('4.2');
 await loc('playlistEnd').fill('11');
 await loc('playlistApply').click();
 assert.match(await loc('playlistTrimStatus').textContent(),/длительность/);
 await loc('playlistStart').fill('4.2');
 await loc('playlistEnd').fill('5.3');
 await loc('playlistApply').click();
 const listDownload=page.waitForEvent('download');await loc('playlistCsv').click();
 const csv=fs.readFileSync(await (await listDownload).path(),'utf8');
 assert.match(csv,/;"5";"4.2";"5.3"/);
 await loc('playlistPlay').click();
 await page.waitForFunction(()=>!document.querySelector('#videoPlayer').paused);
 assert.ok(await loc('videoPlayer').evaluate(v=>v.currentTime)>=4.19);
 await page.waitForFunction(()=>document.querySelector('#videoPlayer').paused);
 assert.ok(await loc('videoPlayer').evaluate(v=>v.currentTime)>=5.3);
 await loc('playlistReset').click();
 assert.equal(await loc('playlistStart').inputValue(),'2');
 assert.equal(await loc('playlistEnd').inputValue(),'10');
 await loc('playlistPlay').click();
 await page.waitForFunction(()=>!document.querySelector('#videoPlayer').paused);
 accept=false;
 await selectFile('wrong.webm','video/webm',recording);
 assert.equal(dialogs.length,3,'changing source must ask before carrying the same timeline forward');
 assert.equal(await src(),original);
 assert.equal(await loc('playlistSelect').locator('option').count(),1);
 accept=true;
 await selectFile('correct.webm','video/webm',recording);
 await page.waitForFunction(()=>document.querySelector('#videoInfo').textContent.includes('correct.webm'));
 assert.notEqual(await src(),original);
 assert.equal(await loc('playlistSelect').locator('option').count(),1);
 const pending=page.waitForEvent('download');await loc('tabAnalysis').click();await loc('eventCsv').click();
 assert.match(fs.readFileSync(await (await pending).path(),'utf8'),/00:00:05|;"5"(?=;|\r?\n|$)/);
 assert.deepEqual(errors,[]);
 }finally{await browser?.close();server.close()}
});
