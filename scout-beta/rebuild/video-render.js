/* Local-only, bounded WebM rendering. No match state is read or changed. */
(function(root){
'use strict';
const MIME=['video/webm;codecs=vp8','video/webm;codecs=vp9','video/webm'];
function mime(){return typeof MediaRecorder!=='undefined'&&MIME.find(s=>MediaRecorder.isTypeSupported(s))}
function supported(){return Boolean(mime()&&typeof HTMLCanvasElement!=='undefined'&&HTMLCanvasElement.prototype.captureStream)}
async function render(file,episodes,{signal,onProgress=()=>{}}={}){
 if(!supported())throw Error('Этот браузер не поддерживает локальный экспорт WebM.');
 if(!(file instanceof Blob)||!file.size)throw Error('Выберите исходную запись.');
 if(!Array.isArray(episodes)||!episodes.length||episodes.length>30)throw Error('Выберите от 1 до 30 эпизодов.');
 const clips=episodes.map(c=>{
  const {start,end}=c||{};
  if(!Number.isFinite(start)||!Number.isFinite(end)||start<0||end-start<0.25)throw Error('Длительность эпизода должна быть не менее 0,25 с.');
  return {start,end};
 });
 const total=clips.reduce((n,c)=>n+c.end-c.start,0);
 if(total>120)throw Error('За один экспорт можно обработать до 120 с видео.');
 const abort=()=>new DOMException('Экспорт отменён.','AbortError');
 if(signal?.aborted)throw abort();
 const v=document.createElement('video'),canvas=document.createElement('canvas'),url=URL.createObjectURL(file);
 let stream,recorder,failure=null,fault=()=>{};
 function wait(target,evt,begin,ms=12000){
  return new Promise((resolve,reject)=>{
   function cleanup(){clearTimeout(timer);target.removeEventListener(evt,done);target.removeEventListener('error',err);signal?.removeEventListener('abort',cancel)}
   const done=()=>{cleanup();resolve()},err=()=>{cleanup();reject(Error('Не удалось обработать видеозапись.'))},cancel=()=>{cleanup();reject(abort())};
   const timer=setTimeout(()=>{cleanup();reject(Error('Видеозапись не ответила вовремя.'))},ms);
   target.addEventListener(evt,done,{once:true});target.addEventListener('error',err,{once:true});signal?.addEventListener('abort',cancel,{once:true});
   if(signal?.aborted)return cancel();
   try{begin()}catch(e){cleanup();reject(e)}
  });
 }
 try{
  v.muted=true;v.playsInline=true;v.preload='auto';
  await wait(v,'loadeddata',()=>{v.src=url});
  if(!v.videoWidth||!v.videoHeight)throw Error('Файл не содержит поддерживаемого видеопотока.');
  if(v.duration===Infinity)await wait(v,'seeked',()=>{v.currentTime=1e10});
  if(!Number.isFinite(v.duration)||clips.some(c=>c.end>v.duration))throw Error('Границы выходят за пределы записи.');
  const scale=Math.min(1,1280/v.videoWidth,720/v.videoHeight);
  canvas.width=Math.max(2,Math.round(v.videoWidth*scale/2)*2);canvas.height=Math.max(2,Math.round(v.videoHeight*scale/2)*2);
  const ctx=canvas.getContext('2d',{alpha:false}),draw=()=>ctx.drawImage(v,0,0,canvas.width,canvas.height),seek=async time=>{if(Math.abs(v.currentTime-time)>0.001||v.seeking)await wait(v,'seeked',()=>{v.currentTime=time});draw()};
  await seek(clips[0].start);
  stream=canvas.captureStream(30);
  recorder=new MediaRecorder(stream,{mimeType:mime(),videoBitsPerSecond:2500000});
  let bytes=0,elapsed=0;
  const chunks=[];
  recorder.ondataavailable=({data})=>{if(!data.size||failure)return;bytes+=data.size;if(bytes>64*1024*1024){failure=Error('Файл превысил лимит 64 МБ.');fault(failure)}else chunks.push(data)};
  recorder.onerror=e=>{failure=e.error||Error('Не удалось записать WebM.');fault(failure)};
  for(const [index,c] of clips.entries()){
   if(signal?.aborted)throw abort();
   if(index)await seek(c.start);
   if(index)recorder.resume();else await wait(recorder,"start",()=>recorder.start(500)); draw();
   await v.play();
   if(signal?.aborted)throw abort();
   await new Promise((resolve,reject)=>{
    let frame;
    const cleanup=()=>{clearTimeout(timer);clearInterval(frame);v.removeEventListener('ended',finish);v.removeEventListener('error',bad);signal?.removeEventListener('abort',cancel);fault=()=>{}};
    const fail=e=>{cleanup();reject(e)},bad=()=>fail(Error('Ошибка воспроизведения исходного видео.')),cancel=()=>fail(abort());
    function finish(){cleanup();try{v.pause();if(index<clips.length-1)recorder.pause();resolve()}catch(e){reject(e)}}
    function step(){
     try{if(v.currentTime>=c.end)return finish();draw();onProgress(Math.min(.99,(elapsed+Math.max(0,v.currentTime-c.start))/total))}catch(e){fail(e)}
    }
    const timer=setTimeout(()=>fail(Error('Воспроизведение остановилось или замедлилось.')),(c.end-c.start+8)*1000);
    fault=fail;v.addEventListener('ended',finish,{once:true});v.addEventListener('error',bad,{once:true});signal?.addEventListener('abort',cancel,{once:true});
    frame=setInterval(step,1000/30);
   });
   elapsed+=c.end-c.start;
  }
  await wait(recorder,'stop',()=>recorder.stop());
  if(failure)throw failure;
  if(!bytes)throw Error('Браузер не создал видеофайл.');
  const blob=new Blob(chunks,{type:'video/webm'}),output=URL.createObjectURL(blob);
  try{
   await wait(v,'loadeddata',()=>{v.src=output});
   if(v.duration===Infinity){v.playbackRate=4;await wait(v,'ended',()=>{v.play().catch(()=>{})},(total+8)*1000)}
   const measured=Number.isFinite(v.duration)?v.duration:v.currentTime;
   if(!Number.isFinite(measured)||Math.abs(measured-total)>Math.max(.18,total*.03))throw Error('Экспорт не прошёл проверку длительности: '+measured+' с вместо '+total.toFixed(2)+' с. Повторите в активной вкладке.');
  }finally{URL.revokeObjectURL(output)}
  onProgress(1);
  return {blob,extension:'webm',audio:false};
 }finally{
  v.pause();if(recorder&&recorder.state!=='inactive')recorder.stop();
  stream?.getTracks().forEach(t=>t.stop());
  v.removeAttribute('src');v.load();URL.revokeObjectURL(url);
 }
}
root.ScoutVideoRender={supported,render};
})(globalThis);
