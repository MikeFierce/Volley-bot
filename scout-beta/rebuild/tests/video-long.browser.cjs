'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),http=require('node:http'),path=require('node:path');
const {chromium}=require('playwright');
test('175 seconds of a 30-cut export stays bounded and decodes after the old two-minute limit',{timeout:285000},async()=>{
 const server=http.createServer((req,res)=>res.end('<!doctype html><meta charset="utf-8">'));
 const browser=await chromium.launch({executablePath:process.env.CHROME,args:['--autoplay-policy=no-user-gesture-required']});
 try{
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  const page=await browser.newPage();await page.goto('http://127.0.0.1:'+server.address().port);
  await page.addScriptTag({path:path.resolve(__dirname,'../video-render.js')});
  const result=await page.evaluate(async()=>{
   const wait=(el,event)=>new Promise((resolve,reject)=>{el.addEventListener(event,resolve,{once:true});el.addEventListener('error',reject,{once:true})});
   const clips=Array.from({length:30},(_,i)=>({start:i%2?.2:6.25,end:i%2?6.05:12.1}));
   const plan=ScoutVideoRender.plan(clips,{includeAudio:true});
   const short=ScoutVideoRender.plan([{start:0,end:90}]);
   let tooLong=false;
   try{ScoutVideoRender.plan([{start:0,end:180.01}])}catch{tooLong=true}
   const ac=new AudioContext(),audio=ac.createMediaStreamDestination(),osc=ac.createOscillator(),gain=ac.createGain();
   osc.frequency.value=440;gain.gain.value=.5;osc.connect(gain).connect(audio);osc.start();await ac.resume();
   const c=document.createElement('canvas');c.width=1280;c.height=720;const x=c.getContext('2d');
   const stream=c.captureStream(30);stream.addTrack(audio.stream.getAudioTracks()[0]);
   const rec=new MediaRecorder(stream,{mimeType:'video/webm;codecs=vp8,opus'}),chunks=[];
   rec.ondataavailable=e=>chunks.push(e.data);rec.start(500);const t=performance.now();
   function frame(){const elapsed=performance.now()-t;x.fillStyle=elapsed<6100?'red':'blue';x.fillRect(0,0,c.width,c.height);x.fillStyle='white';x.fillRect(elapsed/12%1150,40,120,120)}
   frame();const ticker=setInterval(frame,33);
   await new Promise(r=>setTimeout(r,12800));
   const stopped=wait(rec,'stop');rec.stop();await stopped;clearInterval(ticker);osc.stop();stream.getTracks().forEach(track=>track.stop());
   const started=performance.now(),progress=[];
   const out=await ScoutVideoRender.render(new Blob(chunks,{type:'video/webm'}),clips,{format:'webm',includeAudio:true,onProgress:f=>{if(progress.length===0||f-progress.at(-1)>.05||f===1)progress.push(f)}});
   const elapsed=(performance.now()-started)/1000,url=URL.createObjectURL(out.blob),v=document.createElement('video');v.muted=true;
   const loaded=wait(v,'loadeddata');v.src=url;await loaded;
   if(v.duration===Infinity){const ended=wait(v,'seeked');v.currentTime=1e10;await ended}
   const duration=Number.isFinite(v.duration)?v.duration:v.currentTime,colors=[];
   for(const time of [2,8,122,131,171,174]){
    const seek=wait(v,'seeked');v.currentTime=time;await seek;
    x.drawImage(v,0,0);const [r,,b]=x.getImageData(12,12,1,1).data;colors.push(r>b?'red':'blue');
   }
   const audioTracks=v.captureStream().getAudioTracks().length;
   URL.revokeObjectURL(url);await ac.close();
   return {plan,short,tooLong,bytes:out.blob.size,audioTracks,colors,elapsed,progress,duration,width:v.videoWidth,height:v.videoHeight};
  });
  console.log(JSON.stringify(result));
  assert.equal(result.tooLong,true);assert.equal(result.short.videoBitsPerSecond,2500000);
  assert.ok(result.plan.videoBitsPerSecond<2500000);assert.ok(result.plan.targetBytes<64*1024*1024);
  assert.ok(result.bytes>0&&result.bytes<=64*1024*1024);assert.ok(Math.abs(result.duration-175.5)<3,JSON.stringify(result));
  assert.equal(result.audioTracks,1);assert.equal(result.progress.at(-1),1);
  assert.ok(result.colors.slice(0,2).includes('blue')&&result.colors.slice(0,2).includes('red'));
  assert.ok(result.colors.slice(2).includes('blue')&&result.colors.slice(2).includes('red'),JSON.stringify(result));
  assert.equal(result.width,1280);assert.equal(result.height,720);
 }finally{await browser.close();server.close()}
});
