/* A recording is never stored, sent to a server, or added to match history.
 * All edits and times belong to the currently opened physical recording. */
window.ScoutVideoWorkspace=function(options){
 'use strict';
 const R=window.ScoutReview,V=window.ScoutVideoRender,$=id=>document.getElementById('rv'+id),v=$('Player');
 const say=(id,s)=>{$(id).textContent=s},notice=(s,bad=false)=>{say('Notice',s);$('Notice').classList.toggle('rv-error',bad)};
 const click=(id,fn)=>{$(id).onclick=fn};
 const button=(label,fn)=>{const b=document.createElement('button');b.type='button';b.textContent=label;b.onclick=fn;return b};
 const choices=(id,items,first=null)=>{
  const el=$(id),old=el.value;
  el.replaceChildren(...(first===null?[]:[new Option(first,'')]),...items.map(x=>new Option(x,x)));
  if(old&&items.includes(old))el.value=old;
 };
 for(const id of ['Grade','EditGrade','FilterGrade'])choices(id,R.GRADES.slice(1),id==='FilterGrade'?'Все оценки':'Без оценки');
 choices('FilterSkill',R.SKILLS,'Все элементы');choices('EditSkill',R.SKILLS);
 let file=null,url=null,p=null,revision=0,dirty=false,tail=Promise.resolve(),active=false,loading=false,job=null;
 let history=[],filtered=[],page=0,selected='',plan=null,queue=null,watchFrame=0;
 const ms=()=>Math.min(p.media.duration-1,Math.max(0,Math.round((v.currentTime||0)*1000)));
 const filename=()=>file.name.replace(/\.[^.]+$/,'').replace(/[^\p{L}0-9._ -]/gu,'_').slice(0,64)||'video';
 const safe=s=>{say('Save',s);$('Save').classList.toggle('rv-error',dirty)};
 function persist(){
  const snapshot=p;
  dirty=true;say('Save','Сохраняю разметку…');
  tail=tail.then(async()=>{
   if(snapshot!==p)return;
   try{
    const saved=await R.storage(indexedDB,snapshot.media,snapshot,revision);
    revision=saved.revision;
    if(snapshot===p){dirty=false;safe('Разметка сохранена на устройстве · '+p.marks.length)}
   }catch(e){safe('Разметка только в этой вкладке. Скачайте JSON. '+e.message)}
  });
 }
 window.addEventListener('beforeunload',e=>{if(dirty||job){e.preventDefault();e.returnValue=''}});
 function update(next,undo=true){
  if(loading)throw Error('Дождитесь загрузки записи.');
  if(undo){history.push(p);if(history.length>16)history.shift()}
  p=next;persist();render(true);
 }
 function roster(){
  const teams=options.rosters(),all=p?.marks||[];
  const hints=(id,values)=>$(id).replaceChildren(...Array.from(new Set(values.filter(Boolean)),s=>new Option(s,s)));
  hints('Teams',[...new Set(teams.map(t=>t.team)),...all.map(m=>m.team)]);
  const name=$('Team').value;
  hints('Names',[...teams.filter(t=>!name||t.team===name).flatMap(t=>t.players.map(x=>x.trim())),...all.filter(m=>!name||m.team===name).map(m=>m.player)]);
 }
 $('Team').oninput=roster;
 const demoMarks=()=>[1000,3600,5300,7500].map((at,i)=>({id:'demo:'+i,at,source:'Учебная',skill:R.SKILLS[i],team:i?'Синие':'Белые',player:'№'+(i||1),set:1,rally:1,grade:['+','+','#','#'][i],note:['Подача в глубину','Выход под мяч','Передача к сетке','Атака по диагонали'][i]}));
 function probe(src){
  return new Promise((resolve,reject)=>{
   const el=document.createElement('video');el.preload='metadata';el.playsInline=true;el.muted=true;
   let seeking=false;
   const done=(duration=0)=>{
    clearTimeout(timer);el.onerror=el.onloadedmetadata=el.ondurationchange=el.onseeked=null;
    el.removeAttribute('src');el.load();
    if(duration>0)resolve(Math.round(duration*1000));
    else reject(Error('Не удалось прочитать видео. Попробуйте MP4 с кодеком H.264 или WebM.'));
   };
   const timer=setTimeout(()=>done(),18000);
   el.onerror=()=>done();
   el.onloadedmetadata=el.onseeked=el.ondurationchange=()=>{
    if(!el.videoWidth||!el.videoHeight||el.readyState<1)return;
    if(Number.isFinite(el.duration))done(el.duration);
    else if(!seeking&&el.duration===Infinity){seeking=true;el.currentTime=1e8}
   };
   el.src=src;
  });
 }
 async function example(){
  const exts=v.canPlayType('video/mp4; codecs="avc1.42E01E"')?['mp4','webm']:['webm','mp4'];
  for(const ext of exts){
   try{
    const name='review-demo.'+ext,res=await fetch('./'+name);
    if(!res.ok||/text\/html/i.test(res.headers.get('content-type')))continue;
    const demo=new File([await res.blob()],name,{type:'video/'+ext});
    const src=URL.createObjectURL(demo);
    try{await probe(src);return demo}finally{URL.revokeObjectURL(src)}
   }catch{}
  }
  throw Error('Учебный ролик недоступен. Проверьте подключение или выберите запись с устройства.');
 }
 function buttons(){
  for(const id of ['Choose','FromLive','Pick','Example'])$(id).disabled=loading||!!job;
  $('FromLive').hidden=!options.liveFile()||options.liveFile()===file;
  $('ToLive').hidden=options.liveFile()===file;
  $('Editor').inert=loading;
 }
 async function open(input,demo=false){
  if(loading||job||(!input&&!demo))return;
  loading=true;buttons();stop();notice('Проверяю запись…');
  let fresh;
  try{
   await tail;
   if(dirty&&!confirm('Разметка не сохранена. Перед сменой записи скачайте JSON. Всё равно продолжить?')){notice('Смена записи отменена.');return}
   const chosen=demo?await example():input;
   if(!chosen.size)throw Error('Пустой видеофайл.');
   fresh=URL.createObjectURL(chosen);
   const [duration,fingerprint]=await Promise.all([probe(fresh),options.fingerprint(chosen)]);
   const media={duration,fingerprint,size:chosen.size};
   let loaded={project:R.project(media,[]),revision:0},storageError='';
   try{loaded=await R.storage(indexedDB,media)}catch(e){storageError=e.message}
   const seed=demo&&!loaded.revision&&!storageError;
   const project=seed?R.project(media,demoMarks()):loaded.project;
   const old=url;file=chosen;url=fresh;fresh=null;p=project;revision=loaded.revision;history=[];dirty=false;selected='';
   v.src=url;v.preload='auto';v.load();if(old)URL.revokeObjectURL(old);
   $('Welcome').hidden=true;$('Editor').hidden=false;
   say('FileName',(demo?'Учебный розыгрыш':file.name)+' · '+R.clock(duration));
   $('Choose').hidden=false;say('Clock',R.clock(0));say('RenderStatus','');
   for(const id of ['Team','PlayerName','Grade','Note'])$(id).value='';
   $('Set').value='0';$('Star').checked=false;$('Sound').checked=false;
   resetFilters();render(true);
   if(seed)persist();else safe(storageError?'Автосохранение недоступно. Скачайте JSON.':revision?'Восстановлено меток · '+p.marks.length:'Метки будут сохраняться на этом устройстве.');
   notice(storageError?'Локальная разметка недоступна. '+storageError:'',!!storageError);
  }catch(e){notice(e.message,true)}
  finally{if(fresh)URL.revokeObjectURL(fresh);loading=false;buttons()}
 }
 click('Pick',()=>$('File').click());click('Choose',()=>$('File').click());
 click('Example',()=>open(null,true));click('FromLive',()=>open(options.liveFile()));
 click('ToLive',()=>{if(!job)options.toLive(file);else notice('Дождитесь конца экспорта.',true)});
 $('File').onchange=e=>{const f=e.target.files[0];e.target.value='';open(f)};
 const pane=document.getElementById('reviewPane');
 for(const ev of ['dragenter','dragover','dragleave','drop'])pane.addEventListener(ev,e=>{
  e.preventDefault();$('Drop').classList.toggle('over',ev==='dragenter'||ev==='dragover');
  if(ev==='drop'&&!pane.querySelector('dialog[open]'))open(e.dataTransfer.files[0]);
 });
 function stop(){
  queue=null;cancelAnimationFrame(watchFrame);$('Stop').hidden=$('EndQueue').hidden=true;v.pause();
 }
 const play=()=>v.play().catch(e=>{if(e.name!=='AbortError'){stop();notice('Не удалось начать просмотр. '+e.message,true)}});
 function seek(at){stop();v.currentTime=Math.max(0,Math.min(at,p.media.duration/1000))}
 function toggle(){if(v.paused){if(v.ended)v.currentTime=0;play()}else v.pause()}
 function tick(){
  if(!queue)return;
  if(!v.seeking&&(v.ended||v.currentTime>=queue[0].end)){
   queue.shift();if(!queue.length){stop();return}
   v.currentTime=queue[0].start;play();
  }
  if(queue&&!v.paused)watchFrame=requestAnimationFrame(tick);
 }
 function watch(clips){
  if(!clips.length)return;
  stop();queue=clips.slice();$('Stop').hidden=$('EndQueue').hidden=false;
  v.currentTime=queue[0].start;play();$('PlayerBox').scrollIntoView({block:'nearest'});
 }
 v.addEventListener('loadedmetadata',()=>{v.playbackRate=Number($('Speed').value);if(v.duration===Infinity){
   const currentSrc=v.src;
   v.addEventListener('seeked',()=>{if(currentSrc===v.src)v.currentTime=0},{once:true});v.currentTime=p.media.duration/1000
  }});
 v.addEventListener('error',()=>{stop();notice('Браузер не смог воспроизвести эту запись. Откройте MP4 H.264 или WebM.',true)});
 v.onplay=()=>{say('Play','Пауза');cancelAnimationFrame(watchFrame);watchFrame=requestAnimationFrame(tick)};
 v.onpause=()=>{say('Play','Пуск');cancelAnimationFrame(watchFrame)};
 v.onended=tick;
 v.ontimeupdate=()=>{if(p){say('Clock',R.clock(v.currentTime*1000));$('Timeline').style.setProperty('--pos',(v.currentTime*100000/p.media.duration)+'%')}};
 $('Speed').onchange=()=>{v.playbackRate=Number($('Speed').value)};
 for(const [id,diff] of [['Back',-5],['Next',5],['StepBack',-.04],['StepNext',.04]])click(id,()=>seek(v.currentTime+diff));
 click('Play',toggle);click('Watch',()=>watch(plan.clips));click('Stop',stop);click('EndQueue',stop);
 function cue(direction){
  if(!filtered.length)return;
  const at=ms(),i=filtered.findIndex(m=>m.id===selected&&Math.abs(m.at-at)<60);
  const target=i>=0?filtered[i+direction]:direction===1?filtered.find(m=>m.at>at):filtered.findLast(m=>m.at<at);
  locate(target||(direction===1?filtered[0]:filtered.at(-1)),false);
 }
 click('PrevCue',()=>cue(-1));click('NextCue',()=>cue(1));
 function add(skill){
  try{
   if(loading||v.readyState<1)throw Error('Дождитесь открытия видео.');
   const m=R.mark({id:'m'+crypto.randomUUID(),skill,at:ms(),team:$('Team').value,player:$('PlayerName').value,grade:$('Grade').value,set:+$('Set').value,star:$('Star').checked,note:$('Note').value},p.media.duration);
   selected=m.id;update(R.project(p.media,[...p.marks,m]));
   $('Note').value='';$('Grade').value='';$('Star').checked=false;
   notice(skill+' · '+R.clock(m.at)+(filtered.some(x=>x.id===m.id)?'':' · метка скрыта фильтром'));
  }catch(e){notice(e.message,true)}
 }
 R.SKILLS.slice(0,7).forEach((s,i)=>$('Skills').append(button((i<6?i+1+'  ':'')+s,()=>add(s))));
 click('NoteMark',()=>add('Заметка'));
 click('Undo',()=>{if(history.length){selected='';update(history.pop(),false);notice('Последнее изменение отменено.')}});
 document.addEventListener('keydown',e=>{
  if(!active||!p||loading||e.defaultPrevented||e.metaKey||e.ctrlKey||e.altKey||document.querySelector('dialog[open]')||e.target.closest?.('input,textarea,select,video,[contenteditable]'))return;
  if(e.code==='Space'&&e.target.closest?.('button,summary,a'))return;
  const keys=['ArrowRight','ArrowLeft','Space','KeyM','KeyJ','KeyL','Digit1','Digit2','Digit3','Digit4','Digit5','Digit6'];
  if(!keys.includes(e.code))return;
  e.preventDefault();if(e.repeat&&!e.code.startsWith('Arrow'))return;
  if(e.code==='KeyJ'||e.code==='KeyL')cue(e.code==='KeyJ'?-1:1);else if(e.code==='Space')toggle();else if(e.code.startsWith('Arrow'))seek(v.currentTime+(e.shiftKey ? .04 : 5)*(e.code==='ArrowRight'?1:-1));
  else add(e.code==='KeyM'?'Заметка':R.SKILLS[Number(e.code.slice(-1))-1]);
 });
 // Filtering never removes a mark from the project or JSON backup.
 const filters=['FilterGrade','FilterSkill','FilterSet','FilterTeam','FilterPlayer','Search'];
 function resetFilters(){
  for(const name of filters)$(name).value='';
  $('FilterStar').checked=false;page=0;
 }
 for(const id of [...filters,'FilterStar'])$(id).addEventListener('input',()=>{page=0;render()});
 click('ResetFilters',()=>{resetFilters();render()});
 click('PageNext',()=>{page++;render()});click('PageBack',()=>{page--;render()});
 $('Join').onchange=$('Sound').onchange=()=>render();
 function draw(){
  const c=$('Timeline'),ctx=c.getContext('2d'),x=t=>c.width*t/p.media.duration;
  ctx.clearRect(0,0,c.width,c.height);
  ctx.fillStyle='#86b6e0';ctx.fillRect(0,22,c.width,1);
  for(const m of filtered){
   ctx.fillStyle=m.id===selected?'#fff':m.star?'#ffcd37':'#80ddfa';
   ctx.fillRect(Math.min(c.width-3,x(m.at)),m.id===selected?1:7,3,m.id===selected?43:31);
  }
  ctx.fillStyle='#3398ff66';
  for(const c1 of plan.clips)ctx.fillRect(x(c1.start*1000),39,x((c1.end-c1.start)*1000),5);
 }
 $('Timeline').onclick=e=>{
  const box=e.currentTarget.getBoundingClientRect(),at=(e.clientX-box.left)*p.media.duration/box.width;
  const near=filtered.reduce((a,m)=>Math.abs(at-m.at)<(a?Math.abs(at-a.at):12*p.media.duration/box.width)?m:a,null);
  if(near)locate(near,false);else seek(at/1000);
 };
 function locate(m,scroll=true){
  selected=m.id;seek(m.at/1000);page=Math.max(0,Math.floor(filtered.indexOf(m)/25));render();
  if(scroll)$('PlayerBox').scrollIntoView({block:'nearest'});
 }
 function item(m){
  const row=document.createElement('div');row.className='rv-item'+(selected===m.id?' rv-selected':'');row.dataset.id=m.id;
  const clock=button(R.clock(m.at),()=>locate(m));clock.className='rv-stamp';
  const info=document.createElement('div'),title=document.createElement('strong'),meta=document.createElement('small');
  title.textContent=[m.skill,m.grade,m.code,m.team,m.player].filter(Boolean).join(' · ');
  meta.textContent=[m.source,m.set?'Партия '+m.set:'',m.rally?'Розыгрыш '+m.rally:'',R.clock(m.start)+' – '+R.clock(m.end)].filter(Boolean).join(' · ');
  info.append(title,meta);
  if(m.note){const n=document.createElement('div');n.textContent=m.note;info.append(n)}
  const star=button(m.star?'★':'☆',()=>{update(R.project(p.media,p.marks.map(x=>m.id===x.id?{...x,star:!x.star}:x)))});
  star.className='rv-fav';star.setAttribute('aria-pressed',String(m.star));star.setAttribute('aria-label',(m.star?'Убрать из избранного ':'В избранное ')+R.clock(m.at));
  const controls=document.createElement('div');controls.className='rv-buttons';
  controls.append(star,button('Смотреть',()=>{selected=m.id;render();watch(R.plan([m]).clips)}),button('Изменить',()=>edit(m)));
  row.append(clock,info,controls);return row;
 }
 function render(changed=false){
  if(changed){
   roster();
   const values=key=>[...new Set(p.marks.map(m=>m[key]).filter(Boolean))].sort((a,b)=>a.localeCompare(b,'ru',{numeric:true}));
   choices('FilterTeam',values('team'),'Все команды');choices('FilterPlayer',values('player'),'Все игроки');
   $('Undo').disabled=!history.length;
  }
  filtered=R.filter(p.marks,{query:$('Search').value,star:$('FilterStar').checked,set:$('FilterSet').value,skill:$('FilterSkill').value,grade:$('FilterGrade').value,team:$('FilterTeam').value,player:$('FilterPlayer').value});
  plan=R.plan(filtered,$('Join').checked);
  const pages=Math.ceil(filtered.length/25);
  if(changed&&selected){const idx=filtered.findIndex(x=>x.id===selected);if(idx>=0)page=Math.floor(idx/25)}
  page=Math.max(0,Math.min(pages-1,page));
  say('Count',filtered.length+' из '+p.marks.length);
  $('List').replaceChildren(...filtered.slice(page*25,(page+1)*25).map(item));
  if(!filtered.length)say('List',p.marks.length?'Нет подходящих эпизодов. Измените фильтры.':'Во время просмотра нажмите на элемент или «Отметить без элемента».');
  $('Pages').hidden=pages<2;say('PageLabel',(page+1)+' / '+pages);$('PageBack').disabled=!page;$('PageNext').disabled=page>=pages-1;
  const idx=filtered.findIndex(x=>x.id===selected),cue=filtered[idx];
  $('PrevCue').disabled=$('NextCue').disabled=!filtered.length;
  say('CueLabel',cue?[(idx+1)+'/'+filtered.length,R.clock(cue.at),cue.skill,cue.player,cue.grade].filter(Boolean).join(' · '):'Метки · '+filtered.length);
  const groups=R.breakdown(filtered);
  $('ScoreRows').replaceChildren(...groups.map(group=>{
   const tr=document.createElement('tr');
   for(const value of [group.skill,group.total,group.total-group.graded,...group.grades,group.starred]){
    const cell=document.createElement('td');cell.textContent=value;tr.append(cell);
   }
   return tr;
  }));
  $('Summary').hidden=!filtered.length;
  say('Stats',groups.map(row=>row.skill+' '+row.total).join('  ·  '));
  draw();
  const formats=V.formats({includeAudio:$('Sound').checked});
  choices('Format',formats,formats.length?null:'Нет формата');
  for(const opt of $('Format').options)if(opt.value)opt.textContent=opt.value.toUpperCase();
  $('Format').disabled=!!job||!formats.length;$('Sound').disabled=!!job;
  const warning=formats.length?'':$('Sound').checked?' Браузер не поддерживает монтаж со звуком. Снимите флажок.':' В этом браузере доступен только монтажный CSV.';
  say('Plan','Фрагментов · '+plan.clips.length+'   /   '+R.clock(plan.total*1000)+(plan.reason?'   '+plan.reason:'')+warning);
  $('Csv').disabled=$('Watch').disabled=!filtered.length;$('Export').disabled=!!job||!plan.ready||!formats.length;
 }
 let editing=null;
 function edit(m){
  stop();editing=m;
  for(const key of ['Skill','Team','Player','Grade','Set','Code','Note'])$('Edit'+key).value=m[key.toLowerCase()];
  for(const key of ['Start','At','End']){$('Edit'+key).value=m[key.toLowerCase()]/1000;$('Edit'+key).max=p.media.duration/1000}
  $('EditStar').checked=m.star;say('EditStatus','');$('EditDialog').showModal();
 }
 click('EditCancel',()=>$('EditDialog').close());
 click('Remove',()=>{
  selected='';update(R.project(p.media,p.marks.filter(m=>m.id!==editing.id)));
  $('EditDialog').close();notice('Метка удалена. Её можно вернуть кнопкой «Отменить».');
 });
 $('EditForm').onsubmit=e=>{
  e.preventDefault();
  try{
   const next={...editing,set:+$('EditSet').value,star:$('EditStar').checked};
   for(const key of ['Skill','Team','Player','Grade','Code','Note'])next[key.toLowerCase()]=$('Edit'+key).value;
   for(const key of ['Start','At','End'])next[key.toLowerCase()]=Math.round($('Edit'+key).valueAsNumber*1000);
   selected=next.id;update(R.project(p.media,p.marks.map(m=>m.id===next.id?next:m)));
   $('EditDialog').close();notice('Эпизод изменён · '+R.clock(next.at));
  }catch(e){say('EditStatus',e.message)}
 };
 click('SaveJson',()=>options.downloadText(filename()+'-разметка.json',JSON.stringify(p),'application/json'));
 click('LoadJson',()=>$('JsonFile').click());
 $('JsonFile').onchange=async e=>{
  const f=e.target.files[0],source=file;e.target.value='';if(!f)return;
  try{
   if(f.size>R.MAX_BYTES)throw Error('Размер разметки превышает 16 МиБ.');
   const raw=await f.text();
   if(source!==file||loading)throw Error('Запись сменилась. Выберите JSON повторно.');
   const result=R.merge(p,R.parse(raw,p.media));
   if(result.added){resetFilters();update(result.project)}
   notice('Добавлено · '+result.added+'   Уже есть · '+result.duplicates);
  }catch(err){notice(err.message,true)}
 };
 click('Csv',()=>options.downloadText(filename()+'-эпизоды.csv',R.csv(filtered),'text/csv;charset=utf-8'));
 click('Abort',()=>job?.abort());
 click('Export',async()=>{
  if(job||loading||!plan.ready)return;
  const format=$('Format').value,includeAudio=$('Sound').checked,clips=plan.clips;
  stop();job=new AbortController();buttons();render();
  $('Progress').hidden=$('Abort').hidden=false;$('Progress').value=0;
  say('RenderStatus','Монтирую подборку. Оставьте вкладку открытой.');
  try{
   const out=await V.render(file,clips,{signal:job.signal,includeAudio,format,onProgress:f=>{$('Progress').value=f}});
   if(!job.signal.aborted){
    options.downloadBlob(filename()+'-монтаж.'+out.extension,out.blob);
    say('RenderStatus','Монтаж готов · '+out.extension.toUpperCase()+(out.audio?' со звуком':' без звука')+' · '+(out.blob.size/1048576).toFixed(1)+' МБ');
   }
  }catch(e){say('RenderStatus',job.signal.aborted?'Экспорт отменён.':'Не удалось собрать клип. '+e.message+' Можно скачать CSV.')}
  finally{job=null;$('Progress').hidden=$('Abort').hidden=true;buttons();render()}
 });
 // Only explicit timestamps are imported. Keep a preview and bind it to the
 // selected file, calibration and filters before committing the change.
 let imported=[],prepared=null,request=0;
 const sliced=()=>imported.filter(m=>!$('ImportSet').value||m.set===+$('ImportSet').value);
 const first=()=>sliced().find(m=>Number.isFinite(m.time));
 function preview(){
  const rows=sliced();prepared=null;$('ImportApply').disabled=true;$('Sync').disabled=!first();
  if(!imported.length){say('ImportStatus',$('ImportSource').value==='dvw'?'Выберите DVW с отметками времени.':'В текущем матче пока нет завершённых розыгрышей.');return}
  try{
   if(!$('Shift').validity.valid||!Number.isFinite($('Shift').valueAsNumber))throw Error('Проверьте сдвиг времени.');
   const candidate=R.transfer(p,rows,Math.round($('Shift').valueAsNumber*1000));
   prepared=candidate;$('ImportApply').disabled=!candidate.added;
   say('ImportStatus','Касаний '+rows.length+' · добавится '+candidate.added+' · без времени '+candidate.missing+' · вне записи '+candidate.outside+' · уже есть '+candidate.duplicates);
  }catch(e){say('ImportStatus',e.message)}
 }
 async function sourceRows(){
  const id=++request,isDvw=$('ImportSource').value==='dvw';
  $('DvwBox').hidden=!isDvw;imported=[];say('DvwInfo','');say('Calibration','');preview();
  try{
   if(!isDvw){
    const live=options.live(file);
    imported=live.rows;say('Calibration',live.calibrated?'Используется синхронизация камеры из LIVE.':'Используется время протокола. Проверьте сдвиг относительно записи.');
   }else{
    const f=$('DvwFile').files[0];if(!f)return;
    if(f.size>window.ScoutDvwPreview.LIMITS.maxBytes)throw Error('Файл DVW больше 4 МиБ.');
    say('DvwInfo','Чтение протокола…');
    const data=await f.arrayBuffer();if(id!==request)return;
    const D=window.ScoutDvwAnalysis,report=D.build(data,{encoding:$('DvwEncoding').value});
    const digest=await crypto.subtle.digest('SHA-256',data);if(id!==request)return;
    const key=Array.from(new Uint8Array(digest),n=>n.toString(16).padStart(2,'0')).join('');
    imported=R.dvwRows(report,D.skills).map(m=>({...m,id:m.id+':'+key}));
    say('DvwInfo',report.teams.join(' — '));say('Calibration','Время из файла DVW. Если запись начинается позже, задайте отрицательный сдвиг.');
   }
   preview();
  }catch(e){
   if(request!==id)return;
   say('DvwInfo','');say('ImportStatus',(isDvw?'Не удалось прочитать DVW. Проверьте кодировку и итоговый счёт. ':'')+e.message+(e.line?' · строка '+e.line:''));
  }
 }
 click('Protocol',()=>{
  stop();$('ImportSet').value='';$('Shift').value=0;$('DvwFile').value='';$('ImportSource').value='live';$('ImportDialog').showModal();sourceRows();
 });
 $('ImportSource').onchange=()=>{$('Shift').value=0;sourceRows()};
 $('DvwFile').onchange=$('DvwEncoding').onchange=sourceRows;
 $('Shift').oninput=$('ImportSet').onchange=preview;
 click('Sync',()=>{if(first()){$('Shift').value=(ms()-Math.round(first().time*1000))/1000;preview()}});
 $('ImportDialog').onclose=()=>{request++;prepared=null;imported=[];$('DvwFile').value=''};
 click('ImportCancel',()=>$('ImportDialog').close());
 click('ImportApply',()=>{
  if(!prepared?.added)return;
  resetFilters();selected='';update(prepared.project);notice('Из протокола добавлено эпизодов · '+prepared.added);
  $('ImportDialog').close();
 });
 const canvas=$('Canvas'),ctx=canvas.getContext('2d'),base=document.createElement('canvas');
 let arrows=[],start=null,stamp='';
 const pos=e=>{const box=canvas.getBoundingClientRect();return [(e.clientX-box.left)*canvas.width/box.width,(e.clientY-box.top)*canvas.height/box.height]};
 function paint(extra){
  ctx.drawImage(base,0,0);
  for(const [a,b,color] of extra?[...arrows,extra]:arrows){
   const angle=Math.atan2(b[1]-a[1],b[0]-a[0]),length=Math.max(10,canvas.width*.025);
   ctx.beginPath();ctx.moveTo(...a);ctx.lineTo(...b);
   for(const side of [-.54,.54]){ctx.moveTo(...b);ctx.lineTo(b[0]-length*Math.cos(angle+side),b[1]-length*Math.sin(angle+side))}
   ctx.lineCap=ctx.lineJoin='round';ctx.lineWidth=Math.max(2,canvas.width*.005)+3;ctx.strokeStyle='#071a35bb';ctx.stroke();
   ctx.lineWidth-=3;ctx.strokeStyle=color;ctx.stroke();
  }
  $('ArrowUndo').disabled=!arrows.length;
 }
 click('Frame',()=>{
  stop();if(v.readyState<2||v.seeking){notice('Дождитесь загрузки кадра.',true);return}
  const scale=Math.min(1,1920/Math.max(v.videoWidth,v.videoHeight));
  base.width=canvas.width=Math.round(v.videoWidth*scale);base.height=canvas.height=Math.round(v.videoHeight*scale);
  stamp=R.clock(ms());base.getContext('2d').drawImage(v,0,0,canvas.width,canvas.height);
  start=null;arrows=[];paint();say('FrameStatus','');say('FrameTitle','Кадр · '+stamp);$('FrameDialog').showModal();
 });
 canvas.onpointerdown=e=>{if(!e.isPrimary||e.button!==0)return;canvas.setPointerCapture(e.pointerId);start=pos(e)};
 canvas.onpointermove=e=>{if(start&&e.isPrimary)paint([start,pos(e),$('Ink').value])};
 canvas.onpointerup=e=>{
  if(start&&e.isPrimary){
   const end=pos(e);if(Math.hypot(end[0]-start[0],end[1]-start[1])>3)arrows.push([start,end,$('Ink').value]);
   start=null;paint();
  }
 };
 canvas.onpointercancel=()=>{start=null;paint()};
 click('ArrowUndo',()=>{arrows.pop();paint()});
 click('Png',()=>{
  const name=filename()+'-'+stamp.replaceAll(':','-')+'.png';
  canvas.toBlob(b=>{if(b)options.downloadBlob(name,b);else say('FrameStatus','Не удалось сохранить кадр.')},'image/png');
 });
 click('FrameClose',()=>$('FrameDialog').close());
 $('FrameDialog').onclose=()=>{base.width=canvas.width=1;arrows=[];start=null};
 return {open,active(on){active=on;if(on){buttons();roster()}else stop()}};
};
