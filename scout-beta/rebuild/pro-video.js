/* Professional contact selection and bounded video planning. A cue is always
 * measured in match time; a clip is measured in the calibrated recording.
 * Neither the match journal nor the user's calibration is changed. */
(function(root,factory){
 if(typeof module==='object'&&module.exports)module.exports=factory(require('./event-search.js'),require('./video-alignment.js'));
 else root.ScoutProVideo=factory(root.ScoutEvents,root.ScoutVideoAlignment);
})(globalThis,function(Q,A){
'use strict';
const limits=Object.freeze({maxClips:30,maxSeconds:180,minSeconds:0.25,maxMark:86400,maxRows:20000});
const names={serve:'Подача',receive:'Приём',set:'Передача',attack:'Атака',block:'Блок',dig:'Защита',S:'Подача',R:'Приём',E:'Передача',A:'Атака',B:'Блок',D:'Защита'};
const skillName=s=>Object.hasOwn(names,s)?names[s]:s;
const evaluation=g=>g==='++'?'#':g??'';
const fields=['attackCode','setterCall','serveType'];
const keys=new Set(['skill','side','attackCode','setterCall','serveType','evaluation','set']);
const key=r=>JSON.stringify([r.set,r.rallyId,r.index]);
// Reuse existing event rows: outcome, player, set and rally identity are the same as
// the existing event search/playlist/collection. Enrich only from the actual contact.
function rows(match,engine,options={}){
 const lookup=match.sets.map(set=>new Map(set.events.filter(e=>e.type==='rally').map(e=>[e.id,e.contacts])));
 return Q.rows(match,engine,options).map(r=>{
  const c=lookup[r.set-1].get(r.rallyId)?.[r.index];
  return {...r,evaluation:evaluation(c?.quality),...Object.fromEntries(fields.map(f=>[f,typeof c?.[f]==='string'?c[f]:'']))};
 });
}
function filter(data,filters={}){
 if(!Array.isArray(data)||data.length>limits.maxRows||!filters||typeof filters!=='object'||Array.isArray(filters)||Object.keys(filters).some(k=>!keys.has(k)))throw Error('Некорректная или слишком большая выборка касаний.');
 const active=k=>filters[k]!==undefined&&filters[k]!==null&&filters[k]!=='';
 for(const field of keys)if(active(field)&&!(field==='set'?(typeof filters.set==='number'||typeof filters.set==='string')&&Number.isInteger(Number(filters.set))&&Number(filters.set)>=1&&Number(filters.set)<=5:typeof filters[field]==='string'))throw Error('Некорректный фильтр касаний: '+field+'.');
 return data.filter(r=>r&&(!active('set')||r.set===Number(filters.set))&&(!active('side')||r.side===filters.side)&&(!active('skill')||skillName(r.skill)===skillName(filters.skill))&&(!active('evaluation')||evaluation(r.evaluation??r.quality)===evaluation(filters.evaluation))&&fields.every(f=>!active(f)||r[f]===filters[f]));
}
function calibration(m){
 if(m===null||m===undefined)return null;
 if(!m||typeof m!=='object')throw Error('Некорректная поправка.');
 if(Object.hasOwn(m,'segments')){
  if(Object.hasOwn(m,'scale')||Object.hasOwn(m,'offset'))throw Error('Неоднозначная поправка.');
  return A.segments(m.segments);
 }
 return A.model(m.offset??NaN,m.scale??NaN);
}
// Same half-open segment convention as ScoutVideoAlignment: later interval wins
// at a shared boundary, the final endpoint belongs to the final segment only.
function segmentAt(m,mark){return m.segments.findIndex((r,i)=>mark>=r[0]&&(mark<r[1]||mark===r[1]&&i===m.segments.length-1))}
const order=(a,b)=>a.row.set-b.row.set||a.start-b.start||a.row.rally-b.row.rally||a.row.index-b.row.index;
function asClip(c){return {...c.row,start:c.span.start,end:c.span.end,mark:c.span.mark,videoTimeSec:c.row.videoTimeSec,matchStart:c.start,matchEnd:c.end,limited:c.limited,contacts:c.contacts.slice()}}
function asCue(c){return {...c.row,start:c.start,end:c.end,defaultStart:c.start,defaultEnd:c.end,limited:c.limited,contacts:c.contacts.slice()}}
function build(data,{filters={},before=3,after=5,alignment=null,duration=null,merge=true,maxClips=limits.maxClips,maxSeconds=limits.maxSeconds}={}){
 if(!Number.isFinite(before)||before<0||before>30||!Number.isFinite(after)||after<=0||after>60)throw Error('Длина эпизода: до 30 с до метки и до 60 с после неё.');
 if(typeof merge!=='boolean'||!Number.isInteger(maxClips)||maxClips<1||maxClips>limits.maxClips||!Number.isFinite(maxSeconds)||maxSeconds<limits.minSeconds||maxSeconds>limits.maxSeconds)throw Error('Некорректный лимит подборки.');
 if(duration!==null&&(!Number.isFinite(duration)||duration<=0))throw Error('Некорректная длительность записи.');
 const m=calibration(alignment),selected=filter(data,filters),by=new Map();
 let duplicate=0,missingTime=0,unmatchedTime=0,limited=0,merged=0;
 const unmatchedTimeReasons={outsideTimeline:0,gap:0,outOfRange:0,tooShort:0,conflict:0};
 const reject=reason=>{unmatchedTime++;unmatchedTimeReasons[reason]++};
 for(const row of selected){
  if(!Number.isInteger(row.set)||row.set<1||row.set>5||!Number.isInteger(row.rally)||row.rally<1||typeof row.rallyId!=='string'||!row.rallyId||!Number.isInteger(row.index)||row.index<0||typeof row.skill!=='string'||!['a','b'].includes(row.side)||typeof row.playerId!=='string'||!row.playerId)throw Error('Некорректная идентичность касания.');
  const k=key(row),old=by.get(k),r={...row,skill:skillName(row.skill),evaluation:evaluation(row.evaluation??row.quality)};
  if(old){
   duplicate++;
   if(['rally','side','playerId','skill','quality','evaluation','videoTimeSec',...fields].some(f=>!Object.is(old.row[f],r[f])))old.conflict=true;
  }else by.set(k,{row:r,conflict:false});
 }
 const candidates=[];
 for(const {row:r,conflict} of by.values()){
  if(conflict){reject('conflict');continue}
  const t=r.videoTimeSec;
  if(!Number.isFinite(t)){missingTime++;continue}
  if(t<0||t>limits.maxMark){reject('outsideTimeline');continue}
  let start=Math.max(0,t-before),end=Math.min(limits.maxMark,t+after),segment=-1,span=null;
  let clipped=start!==t-before||end!==t+after;
  if(m?.segments){
   segment=segmentAt(m,t);
   if(segment<0){reject('gap');continue}
   const bounds=m.segments[segment],a=Math.max(start,bounds[0]),b=Math.min(end,bounds[1]);
   clipped=clipped||a!==start||b!==end;start=a;end=b;
  }
  if(end<=start){reject('tooShort');continue}
  if(m){
   const mark=A.at(m,t);
   if(!Number.isFinite(mark)||mark<0||duration!==null&&mark>=duration){reject('outOfRange');continue}
   try{span=A.clip(m,{start,end,videoTimeSec:t},duration)}catch{reject('outOfRange');continue}
   // A.clip's bounded footage interval is authoritative. Invert only clipped
   // boundaries within the chosen segment; a shared endpoint must never select
   // a different segment on the inverse timeline.
   if(span.limited){
    const invert=m.segments?x=>{const b=m.segments[segment];return b[0]+(x-b[2])*(b[1]-b[0])/(b[3]-b[2])}:x=>A.inverse(m,x);
    start=Math.max(start,invert(span.start));end=Math.min(end,invert(span.end));
    clipped=true;
   }
  }
  if((span?span.end-span.start:end-start)<limits.minSeconds||end<=start){reject('tooShort');continue}
  if(clipped)limited++;
  candidates.push({row:r,start,end,segment,span,limited:clipped,contacts:[r]});
 }
 // An unconfirmed timeline may contain unknown cuts. Leave provisional cues
 // unmerged. For known mapping only coalesce actual overlaps in the same set
 // and same continuous calibrated interval. Never merge across a cut or a set.
 candidates.sort(order);
 const groups=[];
 for(const c of candidates){
  const prev=groups.at(-1);
  if(merge&&m&&prev&&prev.row.set===c.row.set&&prev.segment===c.segment&&c.span.start<prev.span.end){
   prev.end=Math.max(prev.end,c.end);prev.span.end=Math.max(prev.span.end,c.span.end);prev.limited=prev.limited||c.limited;prev.contacts.push(c.row);merged++;
  }else groups.push(c);
 }
 // Keep the chronological prefix fitting the existing renderer's safety limits.
 // Do not truncate a selected action mid-clip to fit the budget. A merged group
 // which is itself too long is refused intact; narrow the filters/roll instead.
 const cues=[],clips=[];let total=0,rejectedByLimit=0,rejectedClips=0,covered=0,overLimit=false;
 for(const c of groups){
  const seconds=c.span?c.span.end-c.span.start:c.end-c.start;
  if(overLimit||cues.length===maxClips||total+seconds>maxSeconds+1e-8){
   overLimit=true;rejectedByLimit+=c.contacts.length;rejectedClips++;continue;
  }
  total+=seconds;cues.push(asCue(c));if(c.span)clips.push(asClip(c));covered+=c.contacts.length;
 }
 return {matched:selected.length,uniqueMatched:by.size,duplicate,missingTime,unmatchedTime,unmatchedTimeReasons,limited,merged,covered,rejectedByLimit,rejectedClips,overLimit,cues,clips,total:m?total:null,alignmentKnown:!!m,durationKnown:duration!==null,ready:!!m&&duration!==null&&clips.length>0,limits:{maxClips,maxSeconds,minSeconds:limits.minSeconds}};
}
return Object.freeze({rows,filter,build,limits});
});
