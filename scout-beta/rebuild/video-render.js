/* Local-only, bounded video rendering. No match state is read or changed. */
(function(root){
'use strict';
const MIME={
 webm:{silent:['video/webm;codecs=vp8','video/webm;codecs=vp9','video/webm'],audio:['video/webm;codecs=vp8,opus','video/webm;codecs=vp9,opus','video/webm']},
 mp4:{silent:['video/mp4;codecs=avc1.42001f','video/mp4'],audio:['video/mp4;codecs=avc1.42001f,mp4a.40.2','video/mp4']}
};
function codec(format,includeAudio){return typeof MediaRecorder!=='undefined'&&MIME[format][includeAudio?'audio':'silent'].find(s=>MediaRecorder.isTypeSupported(s))}
function formats({includeAudio=false}={}){
 if(typeof HTMLCanvasElement==='undefined'||!HTMLCanvasElement.prototype.captureStream)return [];
 if(includeAudio&&!(HTMLVideoElement.prototype.captureStream||HTMLVideoElement.prototype.mozCaptureStream))return [];
 return Object.keys(MIME).filter(f=>codec(f,includeAudio));
}
function supported(options){return formats(options).length>0}
function captureAudio(element){
 const stream=(element.captureStream||element.mozCaptureStream).call(element);
 const tracks=stream.getAudioTracks();
 for(const video of stream.getVideoTracks())video.stop();
 return {stream,tracks};
}
const maxSeconds=180,maxBytes=64*1024*1024,targetLongBytes=45*1024*1024,audioRate=128000;
function plan(episodes,{includeAudio=false}={}){
 if(!Array.isArray(episodes)||!episodes.length||episodes.length>30)throw Error('Выберите от 1 до 30 эпизодов.');
 const clips=episodes.map(c=>{
  const {start,end,source}=c||{};
  if(!Number.isFinite(start)||!Number.isFinite(end)||start<0||end-start<0.25)throw Error('Длительность эпизода должна быть не менее 0,25 с.');
  if(source!==undefined&&(!Number.isInteger(source)||source<0||source>3))throw Error('Некорректный индекс камеры.');
  return {start,end,...(source===undefined?{}:{source})};
 });
 const total=clips.reduce((n,c)=>n+c.end-c.start,0);
 if(total>maxSeconds+1e-8)throw Error('Лимит экспорта — 180 с. Сократите подборку или скачайте монтажный CSV.');
 const audioBitsPerSecond=includeAudio?audioRate:0;
 const videoBitsPerSecond=total<=120?2500000:Math.min(2500000,Math.floor(targetLongBytes*8/total-audioBitsPerSecond));
 return {clips,total,videoBitsPerSecond,audioBitsPerSecond,targetBytes:Math.ceil(total*(videoBitsPerSecond+audioBitsPerSecond)/8)};
}
async function render(file,episodes,{signal,onProgress=()=>{},includeAudio=false,format='auto'}={}){
 const candidates=formats({includeAudio}),extension=format==='auto'?candidates[0]:format;
 if(!candidates.includes(extension))throw Error('Браузер не поддерживает выбранный формат экспорта'+(includeAudio?' со звуком.':'.'));
 const mime=codec(extension,includeAudio);
 const sources=Array.isArray(file)?file:[file];
 if(!sources.length||sources.length>4||sources.some(f=>!(f instanceof Blob)||!f.size))throw Error('Выберите от одной до четырёх исходных записей.');
 const {clips,total,videoBitsPerSecond,audioBitsPerSecond}=plan(episodes,{includeAudio});
 if(clips.some(c=>(c.source??0)>=sources.length))throw Error('Камера эпизода недоступна.');
 const used=new Set(clips.map(c=>c.source??0)),multi=used.size>1;
 if(multi&&includeAudio)throw Error('Монтаж из разных камер пока доступен только без звука.');

 const abort=()=>new DOMException('Экспорт отменён.','AbortError');
 if(signal?.aborted)throw abort();
 const v=document.createElement('video'),canvas=document.createElement('canvas'),urls=sources.map(f=>URL.createObjectURL(f));
 let activeSource=-1;
 let stream,sourceAudio,checkAudio,recorder,failure=null,fault=()=>{};
 function wait(target,evt,begin,ms=12000){
  return new Promise((resolve,reject)=>{
   function cleanup(){clearTimeout(timer);target.removeEventListener(evt,done);target.removeEventListener('error',err);signal?.removeEventListener('abort',cancel)}
   const done=()=>{cleanup();resolve()},err=()=>{cleanup();reject(Error('Не удалось обработать видеозапись.'))},cancel=()=>{cleanup();reject(abort())};
   const timer=setTimeout(()=>{cleanup();reject(Error('Видеозапись не ответила вовремя: '+evt+'.'))},ms);
   target.addEventListener(evt,done,{once:true});target.addEventListener('error',err,{once:true});signal?.addEventListener('abort',cancel,{once:true});
   if(signal?.aborted)return cancel();
   try{begin()}catch(e){cleanup();reject(e)}
  });
 }
 try{
  v.muted=true;v.playsInline=true;v.preload='auto';
  async function loadSource(index){
   if(activeSource===index)return;
   v.pause();
   await wait(v,'loadeddata',()=>{v.src=urls[index]});
   if(!v.videoWidth||!v.videoHeight)throw Error('Файл камеры не содержит поддерживаемого видеопотока.');
   if(v.duration===Infinity)await wait(v,'seeked',()=>{v.currentTime=1e10});
   if(!Number.isFinite(v.duration)||clips.some(c=>(c.source??0)===index&&c.end>v.duration))throw Error('Границы выходят за пределы записи камеры.');
   activeSource=index;
  }
  await loadSource(clips[0].source??0);
  const scale=Math.min(1,1280/v.videoWidth,720/v.videoHeight);
  canvas.width=Math.max(2,Math.round(v.videoWidth*scale/2)*2);canvas.height=Math.max(2,Math.round(v.videoHeight*scale/2)*2);
  const ctx=canvas.getContext('2d',{alpha:false});
  const draw=()=>{if(!multi){ctx.drawImage(v,0,0,canvas.width,canvas.height);return}
   const fit=Math.min(canvas.width/v.videoWidth,canvas.height/v.videoHeight),w=v.videoWidth*fit,h=v.videoHeight*fit;
   ctx.fillStyle='#000';ctx.fillRect(0,0,canvas.width,canvas.height);ctx.drawImage(v,(canvas.width-w)/2,(canvas.height-h)/2,w,h)
  };
  const seek=async time=>{if(Math.abs(v.currentTime-time)>0.001||v.seeking)await wait(v,'seeked',()=>{v.currentTime=time});draw()};
  await seek(clips[0].start);
  stream=canvas.captureStream(30);
  if(includeAudio){
   const captured=captureAudio(v);sourceAudio=captured.stream;
   const track=captured.tracks[0];
   if(!track||track.readyState!=='live')throw Error('В исходном файле не найдена доступная звуковая дорожка.');
   stream.addTrack(track);
  }
  recorder=new MediaRecorder(stream,{mimeType:mime,videoBitsPerSecond,...(includeAudio?{audioBitsPerSecond}:{})});
  let bytes=0,elapsed=0;
  const chunks=[];
  recorder.ondataavailable=({data})=>{if(!data.size||failure)return;bytes+=data.size;if(bytes>maxBytes){failure=Error('Файл превысил лимит 64 МБ.');fault(failure)}else chunks.push(data)};
  recorder.onerror=e=>{failure=e.error||Error('Не удалось записать видео в выбранном формате.');fault(failure)};
  for(const [index,c] of clips.entries()){
   if(signal?.aborted)throw abort();
   if(index){await loadSource(c.source??0);await seek(c.start)}
   if(index)recorder.resume();
   else if(includeAudio)recorder.start(500);
   // Some encoders do not emit 'start' until they receive a frame.
   else await wait(recorder,'start',()=>{recorder.start(500);draw()});
   draw();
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
  sourceAudio?.getTracks().forEach(t=>t.stop());
  if(failure)throw failure;
  if(!bytes)throw Error('Браузер не создал видеофайл.');
  if(!recorder.mimeType.toLowerCase().startsWith('video/'+extension))throw Error('Браузер записал видео не в выбранном формате.');
  const blob=new Blob(chunks,{type:'video/'+extension});
  const header=new Uint8Array(await blob.slice(0,8).arrayBuffer());
  if(extension==='mp4'?(String.fromCharCode(...header.slice(4,8))!=='ftyp'):!(header[0]===0x1a&&header[1]===0x45&&header[2]===0xdf&&header[3]===0xa3))throw Error('Выходной файл не соответствует выбранному формату.');
  const output=URL.createObjectURL(blob),verify=document.createElement('video');verify.muted=true;verify.playsInline=true;
  try{
   await wait(verify,'loadeddata',()=>{verify.src=output});
   if(includeAudio){
    const checked=captureAudio(verify);checkAudio=checked.stream;
    if(!checked.tracks.length)throw Error('В выходном файле не обнаружена звуковая дорожка. Файл не сохранён.');
   }
   if(verify.duration===Infinity){verify.playbackRate=4;await wait(verify,'ended',()=>{verify.play().catch(()=>{})},(total+8)*1000)}
   const measured=Number.isFinite(verify.duration)?verify.duration:verify.currentTime;
   if(!Number.isFinite(measured)||Math.abs(measured-total)>Math.max(.18,total*.03))throw Error('Экспорт не прошёл проверку длительности: '+measured+' с вместо '+total.toFixed(2)+' с. Повторите в активной вкладке.');
  }finally{verify.pause();verify.removeAttribute('src');verify.load();URL.revokeObjectURL(output)}
  if(signal?.aborted)throw abort();
  onProgress(1);
  if(signal?.aborted)throw abort();
  return {blob,extension,audio:includeAudio};
 }catch(e){
  if(signal?.aborted)throw abort();
  throw e;
 }finally{
  // Cleanup is best-effort per resource. A stop/decoder race must never mask
  // the primary error, especially the explicit cancellation outcome.
  const release=fn=>{try{fn()}catch{}};
  release(()=>v.pause());
  if(recorder){recorder.ondataavailable=null;recorder.onerror=null;release(()=>{if(recorder.state!=='inactive')recorder.stop()})}
  for(const s of [stream,sourceAudio,checkAudio])for(const t of s?.getTracks()||[])release(()=>t.stop());
  release(()=>{v.removeAttribute('src');v.load()});
  for(const url of urls)release(()=>URL.revokeObjectURL(url));
  if(signal?.aborted)throw abort();
 }
}
root.ScoutVideoRender={supported,formats,plan,render};
})(globalThis);
