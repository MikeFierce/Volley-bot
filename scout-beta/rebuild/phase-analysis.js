/* Tactical summaries of played rallies. The ledger, not the result of a rally,
   is authoritative for the result of individual blocks and digs. */
(function(root,factory){const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;else root.ScoutPhases=api})(typeof globalThis!=='undefined'?globalThis:this,function(){
'use strict';
const rotations=[1,2,3,4,5,6],grades=['++','+','/','-','=','!'];
const phases=['serve','receive'];
const rotate=value=>rotations.includes(value)?value:null;
const skillOf=skill=>skill==='block'||skill==='Блок'?'block':skill==='dig'||skill==='Защита'?'dig':null;
const counts=()=>({opportunities:0,wins:0,pct:null});
const phaseRow=(ownRotation,opponentRotation)=>({ownRotation,opponentRotation,serve:counts(),receive:counts(),played:0,won:0,clips:{serve:[],receive:[]}});
function addPhase(row,phase,won){
 row.played++;if(won)row.won++;row[phase].opportunities++;if(won)row[phase].wins++;
}
function finishPhase(row){
 for(const phase of phases){const count=row[phase];if(count.opportunities)count.pct=Math.round(count.wins/count.opportunities*1000)/10}
 return row;
}
const contactRow=(skill,dimension)=>({skill,...dimension,total:0,graded:0,unknownQuality:0,qualities:Object.fromEntries(grades.map(quality=>[quality,0])),outcomes:{point:0,error:0,inplay:0,unknown:0,ambiguous:0},clips:[]});
function addContact(row,contact,ambiguous,clip,outcome=contact.result){
 row.total++;
 if(grades.includes(contact.quality)){row.graded++;row.qualities[contact.quality]++}else row.unknownQuality++;
 const result=['point','error','inplay'].includes(outcome)?outcome:'unknown';
 row.outcomes[ambiguous?'ambiguous':result]++;
 if(clip)row.clips.push(clip);
}
function getOrCreate(map,key,make){if(!map.has(key))map.set(key,make());return map.get(key)}
function analyze(match,engine,{side='a',set=null,ownRotation=null,opponentRotation=null,rotationBasis='start'}={}){
 if(!['start','setter'].includes(rotationBasis))throw Error('Unknown rotation basis');
 const rotationOf=(r,k)=>rotationBasis==='setter'?r.before.setterRotation?.[k]:r.before.rotation?.[k];
 if(side!=='a'&&side!=='b')throw Error('Invalid team');
 if(set!==null&&(!Number.isInteger(set)||set<1||set>match.sets.length))throw Error('Invalid set');
 for(const filter of [ownRotation,opponentRotation])if(filter!==null&&!rotations.includes(filter))throw Error('Invalid rotation');
 const opponent=side==='a'?'b':'a',total=phaseRow(null,null);
 const own=new Map(rotations.map(r=>[r,phaseRow(r,null)])),versus=new Map(rotations.map(r=>[r,phaseRow(null,r)])),matchups=new Map();
 const byRotation=new Map(),byPlayer=new Map();
 for(const [si,data] of match.sets.entries()){
  if(set!==null&&set!==si+1)continue;
  for(const [ri,r] of engine.derive(data).rallies.entries()){
   if(r.reason==='penalty')continue;
   const ownR=rotate(rotationOf(r,side)),oppR=rotate(rotationOf(r,opponent));
   if((ownRotation!==null&&ownR!==ownRotation)||(opponentRotation!==null&&oppR!==opponentRotation))continue;
   const phase=r.before.serving===side?'serve':'receive',won=r.winner===side;
   const ownRow=getOrCreate(own,ownR,()=>phaseRow(ownR,null)),oppRow=getOrCreate(versus,oppR,()=>phaseRow(null,oppR));
   const pair=getOrCreate(matchups,JSON.stringify([ownR,oppR]),()=>phaseRow(ownR,oppR));
   // One recorded anchor per rally; it may be a later action, not the rally start.
   const index=r.contacts.findIndex(c=>Number.isFinite(c.videoTimeSec)&&c.videoTimeSec>=0),c=r.contacts[index];
   const clip=c?{set:si+1,rally:ri+1,rallyId:r.id,index,side:c.side,playerId:c.playerId,skill:({serve:'Подача',receive:'Приём',set:'Передача',attack:'Атака',block:'Блок',dig:'Защита'})[c.skill]||c.skill,videoTimeSec:c.videoTimeSec}:null;
   for(const row of [total,ownRow,oppRow,pair]){addPhase(row,phase,won);if(clip)row.clips[phase].push(clip)}
   let ambiguous=false;
   try{engine.validateTerminal(r.contacts);engine.validateContactSequence(r.contacts,r.before.onCourt)}catch{ambiguous=true}
   const outcomes=engine.contactOutcomes?engine.contactOutcomes(r.contacts):r.contacts.map(c=>c.result);
   for(const [index,c] of r.contacts.entries()){
    if(c.side!==side)continue;
    const skill=skillOf(c.skill);if(!skill)continue;
    const playerId=c.playerId;
    const clip=Number.isFinite(c.videoTimeSec)&&c.videoTimeSec>=0?{set:si+1,rally:ri+1,rallyId:r.id,index,side,playerId,skill,videoTimeSec:c.videoTimeSec}:null;
    const rotating=getOrCreate(byRotation,JSON.stringify([ownR,skill]),()=>contactRow(skill,{rotation:ownR}));
    const player=getOrCreate(byPlayer,JSON.stringify([playerId,skill]),()=>contactRow(skill,{playerId}));
    addContact(rotating,c,ambiguous,clip,outcomes[index]);addContact(player,c,ambiguous,clip,outcomes[index]);
   }
  }
 }
 const rotationOrder=(a,b)=>(a??7)-(b??7);
 return {
  rotationBasis,
  total:finishPhase(total),
  ownRotations:Array.from(own.values(),finishPhase),
  opponentRotations:Array.from(versus.values(),finishPhase),
  matchups:Array.from(matchups.values(),finishPhase).sort((a,b)=>rotationOrder(a.ownRotation,b.ownRotation)||rotationOrder(a.opponentRotation,b.opponentRotation)),
  defenseByRotation:Array.from(byRotation.values()).sort((a,b)=>rotationOrder(a.rotation,b.rotation)||a.skill.localeCompare(b.skill)),
  defenseByPlayer:Array.from(byPlayer.values()).sort((a,b)=>String(a.playerId).localeCompare(String(b.playerId),undefined,{numeric:true})||a.skill.localeCompare(b.skill))
 };
}
return {analyze};
});
