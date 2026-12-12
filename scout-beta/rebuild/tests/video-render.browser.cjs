'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),http=require('node:http'),path=require('node:path');
const {chromium}=require('playwright');
test('real local clip and ordered montage decode in Chromium',{timeout:60000},async()=>{
 const server=http.createServer((req,res)=>res.end('<!doctype html><meta charset="utf-8">')),browser=await chromium.launch({executablePath:process.env.CHROME,args:['--autoplay-policy=no-user-gesture-required']});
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
   function frame(){const t=performance.now()-time;ctx.fillStyle=t<1200?'red':t<2000?'lime':'blue';ctx.fillRect(0,0,96,64);ctx.fillStyle='white';ctx.fillRect(Math.floor(t/20)%70,40,8,8)}
   frame();const paint=setInterval(frame,40);
   await new Promise(resolve=>setTimeout(resolve,4100));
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
   const multi=await ScoutVideoRender.render(source,[{start:2.45,end:3.05},{start:.22,end:.72}]);
   let invalid,aborted,activeAbort;
   try{await ScoutVideoRender.render(source,[{start:1,end:.5}])}catch(e){invalid=e.message}
   const ac=new AbortController();ac.abort();
   try{await ScoutVideoRender.render(source,[{start:0,end:.5}],{signal:ac.signal})}catch(e){aborted=e.name}
   const during=new AbortController();let activeAbortMessage,activeAbortProgress=0;
   try{await ScoutVideoRender.render(source,[{start:0,end:1}],{signal:during.signal,onProgress:()=>{activeAbortProgress++;during.abort()}})}catch(e){activeAbort=e.name;activeAbortMessage=e.message}
   // A recorder may wait for its first canvas frame before emitting "start".
   // Force that ordering so the old "await start; draw" deadlock fails deterministically.
   const NativeRecorder=window.MediaRecorder,nativeDraw=CanvasRenderingContext2D.prototype.drawImage;
   let waiting=null,paintAfterStart=false,paintGateAbort;
   class FrameGatedRecorder extends NativeRecorder {
    start(...args){const start=()=>super.start(...args);waiting={start,rec:this};}
   }
   window.MediaRecorder=FrameGatedRecorder;
   CanvasRenderingContext2D.prototype.drawImage=function(...args){
    const drawn=nativeDraw.apply(this,args);
    if(waiting){const {start}=waiting;waiting=null;paintAfterStart=true;start()}
    return drawn;
   };
   const gated=new AbortController(),deadline=setTimeout(()=>gated.abort(),1500);
   try{await ScoutVideoRender.render(source,[{start:.2,end:1.2}],{signal:gated.signal,onProgress:f=>{if(f>0)gated.abort()}})}
   catch(e){paintGateAbort=e.name}
   finally{clearTimeout(deadline);window.MediaRecorder=NativeRecorder;CanvasRenderingContext2D.prototype.drawImage=nativeDraw;}
   const stopRace=new AbortController();let stopRaceAbort,stopRaceReached=false,cleanupThrew=false;
   class StopRaceRecorder extends NativeRecorder {
    stop(){const value=super.stop();if(stopRace.signal.aborted){cleanupThrew=true;throw Error('simulated cleanup race')}return value}
   }
   window.MediaRecorder=StopRaceRecorder;
   try{await ScoutVideoRender.render(source,[{start:.2,end:1.2}],{signal:stopRace.signal,onProgress:()=>{stopRaceReached=true;stopRace.abort()}})}
   catch(e){stopRaceAbort=e.name}
   finally{window.MediaRecorder=NativeRecorder}
   const atFinish=new AbortController();let finishAbort;
   try{await ScoutVideoRender.render(source,[{start:.2,end:.65}],{signal:atFinish.signal,onProgress:f=>{if(f===1)atFinish.abort()}})}
   catch(e){finishAbort=e.name}
   const formats=ScoutVideoRender.formats({includeAudio:true}),encoded={};
   const acx=new AudioContext(),dest=acx.createMediaStreamDestination(),osc=acx.createOscillator();
   osc.frequency.value=440;osc.connect(dest);osc.start();await acx.resume();
   const av=canvas.captureStream(25);av.addTrack(dest.stream.getAudioTracks()[0]);
   const avRecorder=new MediaRecorder(av,{mimeType:'video/webm;codecs=vp8,opus'}),avChunks=[];
   avRecorder.ondataavailable=e=>avChunks.push(e.data);
   avRecorder.start();
   const avPaint=setInterval(frame,40);
   await new Promise(resolve=>setTimeout(resolve,2200));
   const avStopped=wait(avRecorder,'stop');avRecorder.stop();await avStopped;clearInterval(avPaint);osc.stop();av.getTracks().forEach(t=>t.stop());
   const avSource=new Blob(avChunks,{type:'video/webm'});
   async function decodeAudio(blob){
    const player=document.createElement('video'),url=URL.createObjectURL(blob),loaded=wait(player,'loadeddata');
    const analyzer=acx.createAnalyser(),silence=acx.createGain();silence.gain.value=0;
    acx.createMediaElementSource(player).connect(analyzer);analyzer.connect(silence).connect(acx.destination);
    const spectrum=new Float32Array(analyzer.frequencyBinCount),end=wait(player,'ended');
    player.src=url;await loaded;await player.play();
    let peak=-Infinity,maxTone=-Infinity;
    const poll=setInterval(()=>{
     analyzer.getFloatFrequencyData(spectrum);const hi=Math.max(...spectrum);if(hi>peak){peak=hi;maxTone=spectrum.indexOf(hi)*acx.sampleRate/analyzer.fftSize}
    },30);
    await end;clearInterval(poll);URL.revokeObjectURL(url);
    return {peak,maxTone,duration:player.currentTime};
   }
   for(const format of formats){
    const out=await ScoutVideoRender.render(avSource,[{start:.2,end:1.35}],{includeAudio:true,format});
    encoded[format]={type:out.blob.type,audio:out.audio,...await decodeAudio(out.blob)};
   }
   const cameras=await ScoutVideoRender.render([source,avSource],[{source:0,start:.2,end:.7},{source:1,start:.2,end:.7},{source:0,start:.3,end:.8}]);
   let mixedAudio;try{await ScoutVideoRender.render([source,avSource],[{source:0,start:.2,end:.7},{source:1,start:.2,end:.7}],{includeAudio:true})}catch(e){mixedAudio=e.message}
   let noAudio,unsupported;
   try{await ScoutVideoRender.render(source,[{start:.2,end:.9}],{format:'mov'})}catch(e){unsupported=e.message}
   try{await ScoutVideoRender.render(source,[{start:.2,end:.9}],{includeAudio:true,format:'webm'})}catch(e){noAudio=e.message}
   await acx.close();
   return {one:await colors(one.blob),multi:await colors(multi.blob),cameras:await colors(cameras.blob),mixedAudio,audio:multi.audio,progress,invalid,aborted,activeAbort,activeAbortMessage,activeAbortProgress,paintGateAbort,paintAfterStart,stopRaceAbort,stopRaceReached,cleanupThrew,finishAbort,formats,encoded,noAudio,unsupported};
  });
  console.log(JSON.stringify(result));assert.deepEqual(result.one.found,[0]);assert.deepEqual(result.multi.found,[2,0]);assert.deepEqual(result.cameras.found,[0,2,0]);assert.match(result.mixedAudio,/только без звука/);
  assert.ok(result.one.duration>.25&&result.one.duration<.85,JSON.stringify(result.one));
  assert.ok(result.multi.duration>.75&&result.multi.duration<1.6,JSON.stringify(result.multi));
  assert.ok(result.formats.includes('webm'));assert.match(result.noAudio,/звуковая дорожка/);assert.match(result.unsupported,/не поддерживает/);
  for(const [format,track] of Object.entries(result.encoded)){assert.equal(track.audio,true);assert.equal(track.type,'video/'+format);assert.ok(Math.abs(track.duration-1.15)<.2,JSON.stringify(track));assert.ok(track.peak>-55,JSON.stringify(track));assert.ok(Math.abs(track.maxTone-440)<30,JSON.stringify(track))}
  assert.equal(result.audio,false);assert.equal(result.progress.at(-1),1);assert.match(result.invalid,/0,25/);assert.equal(result.aborted,'AbortError');assert.ok(result.activeAbortProgress>0,JSON.stringify(result));assert.equal(result.activeAbort,'AbortError',JSON.stringify(result));assert.equal(result.paintAfterStart,true);assert.equal(result.paintGateAbort,'AbortError');assert.equal(result.finishAbort,'AbortError');assert.equal(result.stopRaceReached,true);assert.equal(result.cleanupThrew,true);assert.equal(result.stopRaceAbort,'AbortError');
 }finally{await browser.close();server.close()}
});
