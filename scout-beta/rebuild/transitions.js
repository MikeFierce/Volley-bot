/* Conservative reception-to-first-attack attribution on confirmed rally history. */
(function(root,factory){const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;else root.ScoutTransitions=api})(typeof globalThis!=='undefined'?globalThis:this,function(){
'use strict';
const labels={Подача:'serve',Приём:'receive',Передача:'set',Атака:'attack'};
const skill=c=>c?(labels[c.skill]??c.skill):null;
const terminal=c=>c?.result==='point'||c?.result==='error';
const pct=(n,d)=>d?Math.round(n/d*1000)/10:null;
const grades=['++','+','/','-','=','!'];
function classify(r,engine){
 const side=r.before.serving==='a'?'b':'a',cs=r.contacts;
 const out={side,rotation:r.before.rotation?.[side]??null,receiver:null,attacker:null,grade:null,result:null,status:'opening-missing'};
 try{engine.validateTerminal(cs);engine.validateContactSequence(cs,r.before.onCourt)}catch{return {...out,status:'ambiguous'}}
 if(skill(cs[0])!=='serve'||cs[0].side!==r.before.serving)return out;
 if(terminal(cs[0]))return {...out,status:'ended-on-serve'};
 if(skill(cs[1])!=='receive'||cs[1].side!==side)return out;
 out.receiver=cs[1].playerId;out.grade=grades.includes(cs[1].quality)?cs[1].quality:null;out.status='attack-missing';
 // An optional one recorded set can connect the receive and attack. Never
 // take an attack after the ball demonstrably crossed back to the opponent.
 const next=cs[2], attack=next?.side===side&&skill(next)==='set'?cs[3]:next;
 if(attack?.side!==side||skill(attack)!=='attack')return out;
 out.attacker=attack.playerId;out.status='linked';
 out.result=['point','error','inplay'].includes(attack.result)?attack.result:null;
 return out;
}
function entries(match,engine){
 const out=[];
 for(const [index,set] of match.sets.entries()){
  const state=engine.derive(set);
  for(const [rally,r] of state.rallies.entries())if(r.reason!=='penalty')out.push({set:index+1,rally:rally+1,...classify(r,engine)});
 }
 return out;
}
function aggregate(input,{side='',set='',rotation='',grade='',group='team'}={}){
 if(!['team','rotation','receiver','attacker'].includes(group))throw Error('Unknown transition grouping');
 const map=new Map();
 for(const r of input){
  if(side&&r.side!==side||set&&r.set!==Number(set)||rotation&&r.rotation!==Number(rotation)||grade&&(grade==='unknown'?r.grade!==null:r.grade!==grade))continue;
  const dimension=group==='team'?null:r[group],key=JSON.stringify([r.side,dimension]);
  if(!map.has(key))map.set(key,{side:r.side,dimension,opportunities:0,receives:0,linked:0,classified:0,points:0,errors:0,openingMissing:0,endedOnServe:0,attackMissing:0,ambiguous:0});
  const t=map.get(key);t.opportunities++;
  if(r.receiver!==null)t.receives++;
  if(r.status==='linked'){t.linked++;if(r.result!==null)t.classified++;if(r.result==='point')t.points++;if(r.result==='error')t.errors++}
  else if(r.status==='opening-missing')t.openingMissing++;
  else if(r.status==='ended-on-serve')t.endedOnServe++;
  else if(r.status==='attack-missing')t.attackMissing++;
  else if(r.status==='ambiguous')t.ambiguous++;
 }
 return Array.from(map.values(),t=>({...t,linkPct:pct(t.linked,t.opportunities),coveragePct:pct(t.classified,t.linked),efficiencyPct:t.linked===t.classified?pct(t.points-t.errors,t.linked):null})).sort((a,b)=>a.side.localeCompare(b.side)||Number(a.dimension===null)-Number(b.dimension===null)||String(a.dimension??'').localeCompare(String(b.dimension??''),undefined,{numeric:true}));
}
return {classify,entries,aggregate};
});
