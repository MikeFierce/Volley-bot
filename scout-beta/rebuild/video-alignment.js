/* Two-point linear timebase calibration. Never rewrites original contact timestamps. */
(function(root,factory){const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;else root.ScoutVideoAlignment=api})(typeof globalThis!=='undefined'?globalThis:this,function(){
'use strict';
const valid=m=>!!m&&Number.isFinite(m.offset)&&Math.abs(m.offset)<=86400&&Number.isFinite(m.scale)&&m.scale>=0.9&&m.scale<=1.1;
function model(offset=0,scale=1){const m={offset,scale};if(!valid(m))throw Error('Недопустимая поправка или скорость (90–110%).');return m}
function calibrate(first,second){
 if(![first,second].every(p=>p&&Number.isFinite(p.mark)&&p.mark>=0&&Number.isFinite(p.video)&&p.video>=0)||second.mark-first.mark<1||second.video<=first.video)throw Error('Нужны две последовательные контрольные точки с разницей не менее 1 с.');
 const scale=(second.video-first.video)/(second.mark-first.mark),offset=first.video-first.mark*scale;
 return model(offset,scale);
}
// Explicit, non-overlapping intervals. Never interpolate across missing footage.
// Both timelines must advance monotonically; adjacent boundaries may touch.
function segments(rows){
 if(!Array.isArray(rows)||!rows.length||rows.length>30)throw Error('Нужно от 1 до 30 интервалов.');
 const out=rows.map((r,i)=>{
  if(!Array.isArray(r)||r.length!==4||!r.every(x=>Number.isFinite(x)&&x>=0&&x<=86400)||r[1]-r[0]<1||r[3]<=r[2])throw Error('Некорректные границы интервала '+(i+1)+'.');
  const scale=(r[3]-r[2])/(r[1]-r[0]);if(scale<0.9-1e-10||scale>1.1+1e-10)throw Error('Скорость интервала должна быть 90–110%.');
  return r.slice();
 });
 for(let i=1;i<out.length;i++)if(out[i][0]<out[i-1][1]||out[i][2]<out[i-1][3])throw Error('Интервалы пересекаются или расположены не по порядку.');
 return {segments:out};
}
// All intervals are half-open, except the final endpoint. Clip boundaries use the chosen interval.
const find=(m,x,k)=>m.segments.find((r,i)=>x>=r[k]&&(x<r[k+1]||x===r[k+1]&&i===m.segments.length-1));
const translate=(r,x,k)=>r[2-k]+(x-r[k])*(r[3-k]-r[2-k])/(r[k+1]-r[k]);
const at=(m,mark)=>{if(!m.segments)return mark*m.scale+m.offset;const r=find(m,mark,0);return r?translate(r,mark,0):NaN};
const inverse=(m,video)=>{if(!m.segments)return (video-m.offset)/m.scale;const r=find(m,video,2);return r?translate(r,video,2):NaN};
function stamp(m,video){const mark=inverse(m,video);if(!Number.isFinite(mark)||mark<0)return null;const rounded=Math.round(mark*100)/100;if(m.segments&&find(m,mark,0)!==find(m,rounded,0))return mark;return rounded}
function clip(m,{start,end,videoTimeSec:mark},duration=null){
 if(![start,end,mark].every(Number.isFinite)||start<0||end<=start||mark<0)throw Error('Некорректные границы эпизода.');
 let a,b,c,limited=false;
 if(m.segments){
  const r=find(m,mark,0);
  // Only the interval containing the recorded action can be used. No silent clipping at a cut.
  if(!r||start<r[0]||end>r[1])throw Error('Эпизод пересекает разрыв или не привязан. Уточните границы.');
  a=translate(r,start,0);b=translate(r,end,0);c=translate(r,mark,0);
 }else{a=at(m,start);b=at(m,end);c=at(m,mark)}
 if(![a,b,c].every(Number.isFinite)||c<0||duration!==null&&(!Number.isFinite(duration)||duration<=0||c>=duration))throw Error('Метка за пределами выбранной записи.');
 const x=Math.max(0,a),y=duration===null?b:Math.min(duration,b);limited=x!==a||y!==b;
 if(y<=x)throw Error('Нет доступного отрезка.');
 return {start:x,end:y,mark:c,limited};
}
// Match-time synchronized comparison only for fully covered intervals.
function comparison(cue,rows){
 if(!Array.isArray(rows)||rows.length!==2)throw Error('Выберите два ракурса.');
 const duration=cue.end-cue.start;
 if(!Number.isFinite(duration)||duration<0.25)throw Error('Слишком короткий эпизод.');
 const spans=rows.map(row=>{
  if(!row?.alignment||!Number.isFinite(row.duration)||row.duration<=0)throw Error('Камера не синхронизирована.');
  const span=clip(row.alignment,cue,row.duration);
  if(span.limited)throw Error('Эпизод не полностью доступен в обеих камерах. Уточните границы.');
  return {...span,rate:(span.end-span.start)/duration};
 });
 return {duration,spans};
}
function fromRecord(row){
 if(!row||typeof row!=='object')throw Error('Повреждена поправка.');
 if(['model','offset','segments'].filter(k=>Object.hasOwn(row,k)).length!==1)throw Error('Неоднозначная версия поправки.');
 if(Object.hasOwn(row,'segments'))return segments(row.segments);
 return Object.hasOwn(row,'model')?model(row.model?.offset??NaN,row.model?.scale??NaN):model(row.offset??NaN,1);
}
function record(scope,media,m){
 if(m?.segments)return {scope,media,segments:segments(m.segments).segments};
 if(!valid(m))throw Error('Недопустимая поправка.');
 return m.scale===1?{scope,media,offset:m.offset}:{scope,media,model:{offset:m.offset,scale:m.scale}};
}
function validRecord(row){try{return typeof row.scope==='string'&&/^[0-9a-f]{64}$/.test(row.scope)&&typeof row.media==='string'&&/^[0-9a-f]{64}$/.test(row.media)&&!!fromRecord(row)}catch{return false}}
return {model,calibrate,segments,at,inverse,stamp,clip,comparison,fromRecord,record,validRecord};
});
