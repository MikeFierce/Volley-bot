/* Conservative reception-to-first-attack attribution on confirmed rally history. */
(function(root,factory){const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;else root.ScoutTransitions=api})(typeof globalThis!=='undefined'?globalThis:this,function(){
'use strict';
const labels={Подача:'serve',Приём:'receive',Передача:'set',Атака:'attack'};
const skill=c=>c?(labels[c.skill]??c.skill):null;
const terminal=c=>c?.result==='point'||c?.result==='error';
const pct=(n,d)=>d?Math.round(n/d*1000)/10:null;
const grades=['++','+','/','-','=','!'];
function targetCell(p){return p&&Number.isFinite(p.x)&&Number.isFinite(p.y)&&p.x>=0&&p.x<=1&&p.y>=0&&p.y<=1?String(Math.min(4,1+Math.floor(p.x*4)))+'/'+String(Math.min(6,1+Math.floor(p.y*6))):null}
function classify(r,engine,rotationBasis='start'){
 const side=r.before.serving==='a'?'b':'a',cs=r.contacts;
 const out={side,rotation:(rotationBasis==='setter'?r.before.setterRotation?.[side]:r.before.rotation?.[side])??null,receiver:null,setter:null,attacker:null,grade:null,passType:null,combination:null,target:null,attackType:null,attackIndex:null,videoTimeSec:null,result:null,status:'opening-missing'};
 try{engine.validateTerminal(cs);engine.validateContactSequence(cs,r.before.onCourt)}catch{return {...out,status:'ambiguous'}}
 if(skill(cs[0])!=='serve'||cs[0].side!==r.before.serving)return out;
 if(terminal(cs[0]))return {...out,status:'ended-on-serve'};
 if(skill(cs[1])!=='receive'||cs[1].side!==side)return out;
 out.receiver=cs[1].playerId;out.grade=grades.includes(cs[1].quality)?cs[1].quality:null;out.status='attack-missing';
 // An optional one recorded set can connect the receive and attack. Never
 // take an attack after the ball demonstrably crossed back to the opponent.
 const next=cs[2], pass=next?.side===side&&skill(next)==='set'?next:null, attack=cs[pass?3:2];
 if(pass){out.setter=pass.playerId;out.passType=pass.passType||null;out.combination=pass.combination||null}
 if(attack?.side!==side||skill(attack)!=='attack')return out;
 out.attacker=attack.playerId;out.status='linked';out.attackIndex=pass?3:2;out.target=targetCell(attack.target);out.attackType=attack.attackType||null;out.videoTimeSec=Number.isFinite(attack.videoTimeSec)?attack.videoTimeSec:null;
 const derived=engine.contactOutcomes?engine.contactOutcomes(cs)[out.attackIndex]:attack.result;
 out.result=['point','error','inplay','blocked'].includes(derived)?derived:null;
 return out;
}
function entries(match,engine,{rotationBasis='start'}={}){
 if(!['start','setter'].includes(rotationBasis))throw Error('Unknown rotation basis');
 const out=[];
 for(const [index,set] of match.sets.entries()){
  const state=engine.derive(set);
  for(const [rally,r] of state.rallies.entries())if(r.reason!=='penalty')out.push({set:index+1,rally:rally+1,rallyId:r.id,...classify(r,engine,rotationBasis)});
 }
 return out;
}
function filter(input,{side='',set='',rotation='',grade='',setter=''}={}){
 return input.filter(r=>!(side&&r.side!==side||set&&r.set!==Number(set)||rotation&&r.rotation!==Number(rotation)||grade&&(grade==='unknown'?r.grade!==null:r.grade!==grade)||setter&&JSON.stringify([r.side,r.setter])!==setter));
}
function aggregate(input,scope={}){
 const group=scope.group||'team';
 if(!['team','rotation','receiver','attacker','grade','setter','passType','combination','target','attackType'].includes(group))throw Error('Unknown transition grouping');
 const map=new Map();
 for(const r of filter(input,scope)){
  const dimension=group==='team'?null:r[group],key=JSON.stringify([r.side,dimension]);
  if(!map.has(key))map.set(key,{side:r.side,dimension,opportunities:0,receives:0,linked:0,classified:0,points:0,errors:0,blocked:0,openingMissing:0,endedOnServe:0,attackMissing:0,ambiguous:0,episodes:[]});
  const t=map.get(key);t.opportunities++;
  if(r.receiver!==null)t.receives++;
  if(r.status==='linked'){t.linked++;if(r.videoTimeSec!==null)t.episodes.push(r);if(r.result!==null)t.classified++;if(r.result==='point')t.points++;if(r.result==='error')t.errors++;if(r.result==='blocked')t.blocked++}
  else if(r.status==='opening-missing')t.openingMissing++;
  else if(r.status==='ended-on-serve')t.endedOnServe++;
  else if(r.status==='attack-missing')t.attackMissing++;
  else if(r.status==='ambiguous')t.ambiguous++;
 }
 return Array.from(map.values(),t=>({...t,linkPct:pct(t.linked,t.opportunities),coveragePct:pct(t.classified,t.linked),efficiencyPct:t.linked===t.classified?pct(t.points-t.errors-t.blocked,t.linked):null})).sort((a,b)=>a.side.localeCompare(b.side)||Number(a.dimension===null)-Number(b.dimension===null)||String(a.dimension??'').localeCompare(String(b.dimension??''),undefined,{numeric:true}));
}
function distribution(input,scope={}){
 const totals=new Map(),rows=new Map();
 for(const r of filter(input,scope)){
  if(r.setter===null)continue;
  const owner=JSON.stringify([r.side,r.setter]), key=JSON.stringify([r.side,r.setter,r.attacker]);
  totals.set(owner,(totals.get(owner)||0)+1);
  if(!rows.has(key))rows.set(key,{side:r.side,setter:r.setter,attacker:r.attacker,passes:0,classified:0,points:0,errors:0,blocked:0,episodes:[]});
  const t=rows.get(key);t.passes++;
  if(r.result!==null)t.classified++;if(r.result==='point')t.points++;if(r.result==='error')t.errors++;if(r.result==='blocked')t.blocked++;
  if(r.videoTimeSec!==null)t.episodes.push(r);
 }
 return Array.from(rows.values(),r=>{
  const totalPasses=totals.get(JSON.stringify([r.side,r.setter]));
  return {...r,totalPasses,sharePct:pct(r.passes,totalPasses),efficiencyPct:r.classified===r.passes?pct(r.points-r.errors-r.blocked,r.passes):null};
 }).sort((a,b)=>a.side.localeCompare(b.side)||a.setter.localeCompare(b.setter)||b.passes-a.passes||String(a.attacker??'').localeCompare(String(b.attacker??'')));
}
return {classify,entries,filter,aggregate,distribution};
});
