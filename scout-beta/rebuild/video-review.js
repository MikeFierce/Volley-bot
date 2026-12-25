/* Coach's video notebook. Integer milliseconds on one physical recording.
 * Does not depend on score, roster, session, or access to a network. */
(function(root,factory){
 const api=factory();
 if(typeof module==='object'&&module.exports)module.exports=api;else root.ScoutReview=api;
})(globalThis,()=>{
'use strict';
const SKILLS=Object.freeze(['Подача','Приём','Передача','Атака','Блок','Защита','Свободный мяч','Заметка']);
const GRADES=Object.freeze(['','#','+','!','/','-','=']);
const FORMAT='volleyscout-video-notes-v1',MAX_MARKS=5000,MAX_BYTES=16*1024*1024;
function check(value,msg='Неверный формат разметки.'){if(!value)throw Error(msg)}
const finite=(n,lo,hi)=>Number.isSafeInteger(n)&&n>=lo&&n<=hi;
function clean(s,n){
 check(typeof s==='string'&&s.length<=n&&!/[\0-\x08\x0b\x0c\x0e-\x1f]/.test(s),'Проверьте длину и формат текста.');
 return s.trim();
}
function mediaKey(data){
 check(data&&/^[a-f0-9]{64}$/.test(data.fingerprint)&&typeof data.fingerprint==='string'&&finite(data.size,1,Number.MAX_SAFE_INTEGER)&&finite(data.duration,1,86400000),'Не удалось определить запись или её длительность. Поддерживаются записи до 24 ч.');
 return {fingerprint:data.fingerprint,size:data.size,duration:data.duration};
}
function matchMedia(a,b){
 a=mediaKey(a);b=mediaKey(b);
 check(a.fingerprint===b.fingerprint&&a.size===b.size&&Math.abs(a.duration-b.duration)<=50,'Разметка относится к другой записи. Выберите исходный видеофайл.');
}
function mark(input,duration){
 check(input&&typeof input==='object'&&!Array.isArray(input));
 const {id,at,start=Math.max(0,at-3000),end=Math.min(duration,at+5000),skill,team='',player='',note='',grade='',star=false,set=0,rally=0,source='Ручная',code=''}=input;
 check(typeof id==='string'&&/^[a-zA-Z0-9_.:-]{1,140}$/.test(id));
 check(finite(duration,1,86400000)&&finite(at,0,duration-1)&&finite(start,0,at)&&finite(end,at+1,duration),'Проверьте границы эпизода. Метка должна попадать в выбранный отрезок.');
 check(SKILLS.includes(skill)&&GRADES.includes(grade)&&typeof star==='boolean'&&['Ручная','LIVE','DVW','Учебная'].includes(source));
 check(finite(set,0,5)&&finite(rally,0,10000));
 return {id,at,start,end,skill,team:clean(team,120),player:clean(player,120),note:clean(note,500),grade,star,set,rally,source,code:clean(code,32)};
}
function project(media,items){
 media=mediaKey(media);
 check(Array.isArray(items)&&items.length<=MAX_MARKS,'Лимит разметки — 5000 эпизодов на запись.');
 const seen=new Set(),marks=items.map(x=>{const m=mark(x,media.duration);check(!seen.has(m.id),'Повтор идентификатора эпизода.');seen.add(m.id);return m});
 marks.sort((a,b)=>a.at-b.at);return {format:FORMAT,media,marks};
}
function validate(p,media){
 check(p?.format===FORMAT&&Array.isArray(p.marks)&&p.marks.length<=MAX_MARKS,'Ожидается JSON видеоразбора Питерского Скаута.');
 matchMedia(p.media,media);
 for(const m of p.marks)check(m&&['start','at','end','id','skill','source','star','grade','note','player','team','code','set','rally'].every(k=>Object.hasOwn(m,k)));
 return project(media,p.marks.map(m=>({...m,end:Math.min(media.duration,m.end)})).map((m,i)=>{
  check(finite(p.marks[i].end,1,p.media.duration));return m
 }));
}
function parse(raw,media){
 check(typeof raw==='string'&&raw.length<=MAX_BYTES&&new TextEncoder().encode(raw).length<=MAX_BYTES,'Размер файла разметки превышает 16 МиБ.');
 let p;try{p=JSON.parse(raw)}catch{throw Error('Файл разметки не читается. Выберите JSON видеоразбора.')}
 return validate(p,media);
}
function merge(base,newer){
 matchMedia(base.media,newer.media);
 const ids=new Set(base.marks.map(m=>m.id)),extra=newer.marks.filter(m=>!ids.has(m.id));
 return {project:project(base.media,[...base.marks,...extra]),added:extra.length,duplicates:newer.marks.length-extra.length};
}
function clock(ms){
 const n=Math.max(0,Math.round(ms)),two=v=>String(v).padStart(2,'0');
 return (n>=3600000?two(Math.floor(n/3600000))+':':'')+two(Math.floor(n/60000)%60)+':'+two(Math.floor(n/1000)%60)+'.'+String(n%1000).padStart(3,'0');
}
function stableRallyId(r){
 // Prefer a stable event identity to the displayed ordinal, which can move after a correction.
 const id=String(r.rallyId||r.rally);
 if(/^[a-zA-Z0-9._:-]{1,108}$/.test(id))return id;
 // Legacy imported IDs can contain arbitrary text. Encode a compact deterministic suffix.
 let a=2166136261,b=1;for(let i=0;i<id.length;i++){a=Math.imul(a^id.charCodeAt(i),16777619);b=(Math.imul(b,31)+id.charCodeAt(i))|0}
 return 'legacy.'+(a>>>0).toString(36)+'.'+(b>>>0).toString(36);
}
function liveRows(rows,team,player,map=t=>t){
 return rows.map(r=>({
  id:'live:'+r.set+':'+stableRallyId(r)+':'+r.index,source:'LIVE',set:r.set,rally:r.rally,team:team(r.side),player:player(r.side,r.playerId),skill:r.skill,
  code:r.attackCode||r.setterCall||r.serveType||'',grade:r.quality==='++'?'#':r.quality||'',
  time:Number.isFinite(r.videoTimeSec)?map(r.videoTimeSec):null
 }));
}
function dvwRows(report,skills){
 check(report?.format==='dvw-analysis-v1','В библиотеке откройте проверенный DVW.');
 return report.contacts.map(c=>({id:'dvw:'+c.line,source:'DVW',set:c.set,rally:c.rally,team:report.teams[c.side==='a'?0:1],player:'№'+c.jersey,
  skill:skills[c.skill],grade:c.evaluation,code:c.attackCode||c.setterCall||c.serveType||'',time:c.videoSeconds}));
}
function transfer(base,items,offset=0){
 check(finite(offset,-86400000,86400000),'Укажите сдвиг времени в секундах.');
 const marks=base.marks.slice(),existing=new Set(marks.map(m=>m.id));let missing=0,outside=0,duplicates=0;
 const duration=base.media.duration;
 for(const item of items){
  if(item.time===null||item.time===undefined){missing++;continue}
  const at=Math.round(item.time*1000)+offset;
  if(!Number.isFinite(item.time)||!finite(at,0,duration-1)){outside++;continue}
  if(existing.has(item.id)){duplicates++;continue}
  marks.push(mark({...item,at},duration));existing.add(item.id);
 }
 return {project:project(base.media,marks),added:marks.length-base.marks.length,missing,outside,duplicates};
}
function filter(items,{query='',skill='',grade='',player='',team='',star=false,set=''}={}){
 const q=query.trim().toLocaleLowerCase('ru');
 return items.filter(m=>(!star||m.star)&&(!skill||skill===m.skill)&&(!grade||grade===m.grade)&&(!player||player===m.player)&&(!team||team===m.team)&&(!set||m.set===Number(set))&&(!q||[m.team,m.player,m.note,m.code,m.skill].join(' ').toLocaleLowerCase('ru').includes(q)));
}
function breakdown(items){
 const groups=new Map();
 for(const m of items){
  if(!groups.has(m.skill))groups.set(m.skill,{skill:m.skill,total:0,graded:0,grades:GRADES.slice(1).map(()=>0),starred:0});
  const row=groups.get(m.skill);row.total++;if(m.star)row.starred++;
  if(m.grade){row.graded++;row.grades[GRADES.indexOf(m.grade)-1]++}
 }
 return SKILLS.filter(s=>groups.has(s)).map(s=>groups.get(s));
}
function plan(items,join=true){
 const clips=[];
 for(const m of items.slice().sort((a,b)=>a.start-b.start)){
  const prev=clips.at(-1),start=m.start/1000,end=m.end/1000;
  if(join&&prev&&prev.end>start)prev.end=Math.max(prev.end,end);
  else clips.push({start,end});
 }
 const total=clips.reduce((n,c)=>n+c.end-c.start,0);
 const reason=!clips.length?'Нет эпизодов в выборке.':clips.some(c=>c.end-c.start<.25)?'Эпизод короче 0,25 с. Измените границы.':clips.length>30||total>180+1e-8?'Для монтажа выберите до 30 фрагментов общей длительностью до 180 с. CSV доступен без этого ограничения.':'';
 return {clips,total,reason,ready:!reason};
}
function csv(rows){
 const esc=v=>{let s=String(v??'');if(/^\s*[=+\-@\t\r\n]/.test(s))s="'"+s;return '"'+s.replaceAll('"','""')+'"'};
 return '\uFEFF'+[['Метка','Метка, с','Начало, с','Конец, с','Команда','Игрок','Элемент','Оценка','Код','Партия','Розыгрыш','Заметка','Избранное','Источник'],...rows.map(m=>[clock(m.at),m.at/1000,m.start/1000,m.end/1000,m.team,m.player,m.skill,m.grade,m.code,m.set||'',m.rally||'',m.note,m.star?'Да':'',m.source])].map(r=>r.map(esc).join(';')).join('\r\n');
}
function nextRecord(old,p,revision){
 check((old?.revision??0)===revision&&finite(revision,0,Number.MAX_SAFE_INTEGER-1),'Разметку изменила другая вкладка. Скачайте JSON и откройте запись заново.');
 if(old)matchMedia(old.project.media,p.media);
 return {revision:revision+1,project:validate(p,p.media)};
}
// Keep the match DB and editor lock independent. The read and revision-checked put
// are atomic, including when two tabs are editing the same recording.
function storage(indexedDB,media,p=null,revision=0){
 return new Promise((resolve,reject)=>{
  const req=indexedDB.open('volley-scout-film-notes',1);
  req.onupgradeneeded=()=>req.result.createObjectStore('projects');
  req.onerror=()=>reject(req.error);req.onblocked=()=>reject(Error('Хранилище занято другой вкладкой.'));
  req.onsuccess=()=>{
   const db=req.result;let result,problem;
   try{
    const tx=db.transaction('projects',p?'readwrite':'readonly'),store=tx.objectStore('projects'),get=store.get(media.fingerprint);
    tx.oncomplete=()=>{db.close();resolve(result)};
    tx.onabort=()=>{db.close();reject(problem||tx.error||Error('Не удалось сохранить разметку.'))};
    get.onsuccess=()=>{try{
     if(p){matchMedia(media,p.media);result=nextRecord(get.result,p,revision);store.put(result,media.fingerprint)}
     else{const r=get.result;if(r)check(finite(r.revision,1,Number.MAX_SAFE_INTEGER));result=r?{revision:r.revision,project:validate(r.project,media)}:{revision:0,project:project(media,[])}}
    }catch(e){problem=e;tx.abort()}};
   }catch(e){db.close();reject(e)}
  };
 });
}
return Object.freeze({SKILLS,GRADES,FORMAT,MAX_BYTES,MAX_MARKS,project,mark,parse,merge,transfer,liveRows,dvwRows,filter,clock,breakdown,plan,csv,nextRecord,storage});
});
