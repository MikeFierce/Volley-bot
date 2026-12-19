/* Professional reporting uses recorded ledger values. Attack efficiency follows the Data Volley
 * convention: (points − errors − blocked) / attempts, where 'blocked' is derived by the engine. */
(function(root,factory){const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;else root.ScoutReports=api})(typeof globalThis!=='undefined'?globalThis:this,function(){
'use strict';
const grades=['++','+','/','-','=','!'],groups=['player','rotation','team','playerRotation'],percent=(n,d)=>d?Math.round(n/d*1000)/10:null;
const fresh=()=>({total:0,graded:0,positive:0,grades:Object.fromEntries(grades.map(x=>[x,0])),tagged:0,points:0,errors:0,blocked:0,ambiguous:0});
function add(x,r){x.total++;if(grades.includes(r.quality)){x.graded++;x.grades[r.quality]++;if(['++','+'].includes(r.quality))x.positive++}if(['point','error','inplay','blocked'].includes(r.result)){x.tagged++;if(r.result==='point')x.points++;if(r.result==='error')x.errors++;if(r.result==='blocked')x.blocked++}if(r.result==='ambiguous')x.ambiguous++}
function finish(x){return {...x,positivePct:percent(x.positive,x.graded),coveragePct:percent(x.tagged,x.total),efficiencyPct:x.total&&x.tagged===x.total?percent(x.points-x.errors-x.blocked,x.total):null}}
function grouped(rows,group='player'){
 if(!groups.includes(group))throw Error('Unknown report group');const map=new Map();
 for(const r of rows){const dimension=group==='player'?r.playerId:group==='rotation'?String(r.rotation??'-'):group==='playerRotation'?JSON.stringify([r.playerId,r.rotation??'-']):'',key=JSON.stringify([r.side,dimension,r.skill]);if(!map.has(key))map.set(key,{side:r.side,dimension,skill:r.skill,...fresh()});add(map.get(key),r)}
 return Array.from(map.values(),finish).sort((a,b)=>a.side.localeCompare(b.side)||a.dimension.localeCompare(b.dimension,undefined,{numeric:true})||a.skill.localeCompare(b.skill,'ru'));
}
function teamMatch(match,side,engine,eventSearch,{rotationBasis='start'}={}){
 if(!['a','b'].includes(side))throw Error('Invalid team');let received=0,sideOut=0,served=0,breakPoints=0,played=0,won=0;const rotation=Array.from({length:6},(_,i)=>({rotation:i+1,received:0,sideOut:0,served:0,breakPoints:0}));const sets=[];
 for(const set of match.sets){const state=engine.derive(set);sets.push({a:state.score.a,b:state.score.b,finished:state.finished});for(const r of state.rallies){if(r.reason==='penalty')continue;played++;if(r.winner===side)won++;const value=rotationBasis==='setter'?r.before.setterRotation?.[side]:r.before.rotation?.[side]||1,rot=rotation[value-1]||{received:0,sideOut:0,served:0,breakPoints:0};if(r.before.serving===side){served++;rot.served++;if(r.winner===side){breakPoints++;rot.breakPoints++}}else{received++;rot.received++;if(r.winner===side){sideOut++;rot.sideOut++}}}}
 const rows=eventSearch.rows(match,engine,{rotationBasis}).filter(r=>r.side===side);
 return {rotationBasis,sets,played,won,received,sideOut,served,breakPoints,sideOutPct:percent(sideOut,received),breakPointPct:percent(breakPoints,served),rotation:rotation.map(r=>({...r,sideOutPct:percent(r.sideOut,r.received),breakPointPct:percent(r.breakPoints,r.served)})),skills:grouped(rows,'team')};
}
function cues(rows,before=3,after=5){if(!Number.isFinite(before)||before<0||before>30||!Number.isFinite(after)||after<=0||after>60)throw Error('Invalid episode length');const by=new Map();for(const r of rows){if(!Number.isFinite(r.videoTimeSec)||r.videoTimeSec<0)continue;const key=JSON.stringify([r.set,r.rallyId,r.index]);if(!by.has(key))by.set(key,{...r,start:Math.max(0,r.videoTimeSec-before),end:r.videoTimeSec+after})}return Array.from(by.values()).sort((a,b)=>a.set-b.set||a.rally-b.rally||a.index-b.index)}
function csv(rows,header){const quote=x=>{let s=String(x??'');if(/^\s*[=+\-@\t\r\n]/.test(s))s="'"+s;return '"'+s.replaceAll('"','""')+'"'};return '\uFEFF'+[header,...rows].map(r=>r.map(quote).join(';')).join('\r\n')}
return {grouped,teamMatch,cues,csv};
});
