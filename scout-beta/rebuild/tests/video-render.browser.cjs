'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),http=require('node:http'),path=require('node:path');
const {chromium}=require('playwright');
test('real local clip and ordered montage decode in Chromium',{timeout:45000},async()=>{
 const server=http.createServer((req,res)=>res.end('<!doctype html><meta charset="utf-8">')),browser=await chromium.launch(process.env.CHROME?{executablePath:process.env.CHROME}:{});
 try{
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  const page=await browser.newPage();await page.goto('http://127.0.0.1:'+server.address().port);
  await page.addScriptTag({path:path.resolve(__dirname,'../video-render.js')});
  const result=await page.evaluate(async()=>{
   const wait=(el,event)=>new Promise(resolve=>el.addEventListener(event,resolve,{once:true}));
   const canvas=document.createElement('canvas');canvas.width=96;canvas.height=64;const ctx=canvas.getContext('2d');
   const stream=canvas.captureStream(25),rec=new MediaRecorder(stream,{mimeType:'video/webm;codecs=vp8'}),chunks=[];
   rec.ondataavailable=e=>chunks.push(e.data);
   rec.start();
   const time=performance.now();
   const paint=setInterval(()=>{const t=performance.now()-time;ctx.fillStyle=t<900?'red':t<1800?'lime':'blue';ctx.fillRect(0,0,96,64);ctx.fillStyle='white';ctx.fillRect(Math.floor(t/20)%70,40,8,8)},40);
   await new Promise(resolve=>setTimeout(resolve,2700));
   const stopped=wait(rec,'stop');rec.stop();await stopped;clearInterval(paint);stream.getTracks().forEach(t=>t.stop());
   const source=new Blob(chunks,{type:'video/webm'});
   async function colors(blob){
    const v=document.createElement('video');v.muted=true;
    const url=URL.createObjectURL(blob),loaded=wait(v,'loadeddata');v.src=url;await loaded;
    await v.play();const found=[];await new Promise(resolve=>{
     v.addEventListener('ended',resolve,{once:true});
     function step(){ctx.drawImage(v,0,0);const rgb=[...ctx.getImageData(4,4,1,1).data].slice(0,3);const label=rgb.indexOf(Math.max(...rgb));if(found.at(-1)!==label)found.push(label);v.requestVideoFrameCallback(step)}
     v.requestVideoFrameCallback(step);
    });
    URL.revokeObjectURL(url);
    return {duration:v.currentTime,found};
   }
   const progress=[];
   const one=await ScoutVideoRender.render(source,[{start:.2,end:.65}],{onProgress:p=>progress.push(p)});
   const multi=await ScoutVideoRender.render(source,[{start:1.98,end:2.55},{start:.22,end:.72}]);
   let invalid,aborted,activeAbort;
   try{await ScoutVideoRender.render(source,[{start:1,end:.5}])}catch(e){invalid=e.message}
   const ac=new AbortController();ac.abort();
   try{await ScoutVideoRender.render(source,[{start:0,end:.5}],{signal:ac.signal})}catch(e){aborted=e.name}
   const during=new AbortController();
   try{await ScoutVideoRender.render(source,[{start:0,end:1}],{signal:during.signal,onProgress:()=>during.abort()})}catch(e){activeAbort=e.name}
   return {one:await colors(one.blob),multi:await colors(multi.blob),audio:multi.audio,progress,invalid,aborted,activeAbort};
  });
  console.log(JSON.stringify(result));assert.deepEqual(result.one.found,[0]);assert.deepEqual(result.multi.found,[2,0]);
  assert.ok(result.one.duration>.25&&result.one.duration<.85,JSON.stringify(result.one));
  assert.ok(result.multi.duration>.75&&result.multi.duration<1.6,JSON.stringify(result.multi));
  assert.equal(result.audio,false);assert.equal(result.progress.at(-1),1);assert.match(result.invalid,/0,25/);assert.equal(result.aborted,'AbortError');assert.equal(result.activeAbort,'AbortError');
 }finally{await browser.close();server.close()}
});
