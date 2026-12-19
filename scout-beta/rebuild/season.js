/* Season analysis from explicit identities and the recorded ledger only. */
(function(root,factory){
 const common=typeof module==='object'&&module.exports;
 const api=common?factory(require('./engine.js'),require('./match.js'),require('./event-search.js'),require('./transitions.js')):
  factory(root.ScoutEngine,root.ScoutMatch,root.ScoutEvents,root.ScoutTransitions);
 if(common)module.exports=api;else root.ScoutSeason=api;
})(typeof globalThis!=='undefined'?globalThis:this,function(engine,matchApi,events,transitions){
'use strict';
const grades=['++','+','/','-','=','!'];
const pct=(num,den)=>den?Math.round(num/den*1000)/10:null;
const validId=id=>typeof id==='string'&&id.trim().length>0;
const freshPhase=rotation=>({rotation,played:0,won:0,served:0,breakPoints:0,received:0,sideOut:0});
const finishPhase=r=>({...r,sideOutPct:pct(r.sideOut,r.received),breakPointPct:pct(r.breakPoints,r.served)});
function addPhase(row,r,side){row.played++;if(r.winner===side)row.won++;if(r.before.serving===side){row.served++;if(r.winner===side)row.breakPoints++}else if(['a','b'].includes(r.before.serving)){row.received++;if(r.winner===side)row.sideOut++}}
// R1..R6 count rotations since the starting lineup; actual setter zone is a separate dimension.
function setterZone(before,side){
 const court=before.onCourt?.[side]||{},positions=before.positions?.[side]||{};
 const zones=Object.entries(court).filter(([z,id])=>/^[1-6]$/.test(z)&&positions[id]==='setter').map(([z])=>Number(z));
 return zones.length===1?zones[0]:null;
}
const phaseMap=()=>new Map(Array.from({length:6},(_,i)=>[i+1,freshPhase(i+1)]));
const sorted=map=>[...map.entries()].sort(([a],[b])=>a<b?-1:a>b?1:0);
function add(skills,row){
 let x=skills.get(row.skill);
 if(!x){
  x={total:0,graded:0,positive:0,grades:Object.fromEntries(grades.map(g=>[g,0])),tagged:0,points:0,errors:0,blocked:0,ambiguous:0};
  skills.set(row.skill,x);
 }
 x.total++;
 if(grades.includes(row.quality)){x.graded++;x.grades[row.quality]++;if(row.quality==='++'||row.quality==='+')x.positive++}
 if(row.result==='point'||row.result==='error'||row.result==='inplay'||row.result==='blocked'){
  x.tagged++;if(row.result==='point')x.points++;if(row.result==='error')x.errors++;if(row.result==='blocked')x.blocked++;
 }else if(row.result==='ambiguous')x.ambiguous++;
}
const skillsOf=skills=>sorted(skills).map(([skill,x])=>({
 skill,...x,gradeUnknown:x.total-x.graded,outcomeUnknown:x.total-x.tagged,
 positivePct:pct(x.positive,x.graded),gradeCoveragePct:pct(x.graded,x.total),
 outcomeCoveragePct:pct(x.tagged,x.total),
 efficiencyPct:x.tagged===x.total?pct(x.points-x.errors-x.blocked,x.total):null,
}));
/**
 * entries: one explicitly selected side per matchId + side, mapped to teamId.
 * playerIds are optional rosterId -> canonical playerId links for that side only.
 * Only committed, non-penalty rallies are used; match/roster identity is never inferred.
 * Partial matches are included but counted separately; unmapped actions remain in team totals.
 */
function aggregate(entries){
 if(!Array.isArray(entries))throw Error('Invalid season entries');
 const seen=new Set(),teamAppearances=new Set(),teams=new Map(),sources=new Map();
 for(const entry of entries){
  if(!entry)throw Error('Invalid season entry');
  const {matchId,match,side,teamId,playerIds=[]}=entry;
  if(!validId(matchId)||!validId(teamId)||!['a','b'].includes(side)||!Array.isArray(playerIds))throw Error('Invalid season entry');
  const key=JSON.stringify([matchId,side]);
  if(seen.has(key))throw Error('Duplicate match side');seen.add(key);
  const appearance=JSON.stringify([matchId,teamId]);
  if(teamAppearances.has(appearance))throw Error('Same team assigned to both match sides');
  teamAppearances.add(appearance);
  // If both sides are selected, they must refer to the same snapshot object;
  // never silently join different revisions of the same match.
  let source=sources.get(matchId);
  if(!source){
   const state=matchApi.validateSnapshot(match);
   source={match,state,rows:events.rows(match,engine),rallies:match.sets.flatMap(s=>engine.derive(s).rallies),transitions:transitions.entries(match,engine)};
   sources.set(matchId,source);
  }else if(source.match!==match)throw Error('Conflicting match snapshots');
  const roster=new Set(match.rosters[side].map(p=>p.id)),links=new Map(),targets=new Set();
  for(const p of playerIds){
   if(!p||!roster.has(p.rosterId)||!validId(p.playerId)||links.has(p.rosterId)||targets.has(p.playerId))throw Error('Invalid player mapping');
   links.set(p.rosterId,p.playerId);targets.add(p.playerId);
  }
  let t=teams.get(teamId);
  if(!t){
   t={matches:{total:0,finished:0,partial:0},played:0,won:0,served:0,breakPoints:0,received:0,sideOut:0,
    serviceUnknown:0,recordedContacts:0,mappedContacts:0,unmappedRosterSlots:0,skills:new Map(),players:new Map(),unmappedPlayers:new Map(),sources:[],rotations:phaseMap(),opponentRotations:phaseMap(),setterZones:phaseMap(),opponentSetterZones:phaseMap(),transitions:[]};
   teams.set(teamId,t);
  }
  t.sources.push({matchId,side,finished:source.state.finished});
  t.matches.total++;t.matches[source.state.finished?'finished':'partial']++;
  t.unmappedRosterSlots+=roster.size-links.size;
  for(const playerId of targets)if(!t.players.has(playerId))t.players.set(playerId,new Map());
  for(const r of source.rallies){
   if(r.reason==='penalty')continue;
   const opponent=side==='a'?'b':'a';
   for(const [k,map] of [[side,t.rotations],[opponent,t.opponentRotations]]){const value=r.before.rotation?.[k],rotation=Number.isInteger(value)&&value>=1&&value<=6?value:null;if(!map.has(rotation))map.set(rotation,freshPhase(rotation));addPhase(map.get(rotation),r,side)}
   for(const [k,map] of [[side,t.setterZones],[opponent,t.opponentSetterZones]]){const zone=setterZone(r.before,k);if(!map.has(zone))map.set(zone,freshPhase(zone));addPhase(map.get(zone),r,side)}
   t.played++;if(r.winner===side)t.won++;
   if(r.before.serving===side){t.served++;if(r.winner===side)t.breakPoints++}
   else if(['a','b'].includes(r.before.serving)){t.received++;if(r.winner===side)t.sideOut++}
   else t.serviceUnknown++;
  }
  for(const row of source.transitions)if(row.side===side)t.transitions.push({...row,side:'a'});
  for(const row of source.rows){
   if(row.side!==side)continue;
   t.recordedContacts++;add(t.skills,row);
   const id=links.get(row.playerId);
   if(id!==undefined){t.mappedContacts++;add(t.players.get(id),row)}else add(t.unmappedPlayers,row);
  }
 }
 return {teams:sorted(teams).map(([teamId,t])=>{
  const {recordedContacts,mappedContacts,unmappedRosterSlots,skills,players,unmappedPlayers,rotations,opponentRotations,setterZones,opponentSetterZones,transitions:chains,...counts}=t;
  return {teamId,...counts,sideOutPct:pct(t.sideOut,t.received),breakPointPct:pct(t.breakPoints,t.served),
   playerCoverage:{recordedContacts,mappedContacts,unmappedContacts:recordedContacts-mappedContacts,unmappedRosterSlots,pct:pct(mappedContacts,recordedContacts)},
   rotations:Array.from(rotations.values(),finishPhase),opponentRotations:Array.from(opponentRotations.values(),finishPhase),setterZones:Array.from(setterZones.values(),finishPhase),opponentSetterZones:Array.from(opponentSetterZones.values(),finishPhase),
   receptionAttack:transitions.aggregate(chains,{group:'grade'}).map(({side,dimension,episodes,...row})=>({grade:dimension,...row})),
   skills:skillsOf(skills),players:sorted(players).map(([playerId,bySkill])=>({playerId,skills:skillsOf(bySkill)})),
   unmappedPlayers:{skills:skillsOf(unmappedPlayers)}};
 })};
}
// Archive IDs alone do not identify a match after copying/importing it.
function overlap(a,b){
 const byId=new Map(b.map(e=>[e.matchId,e])),ids=new Set(b.flatMap(e=>e.match.sets.flatMap(s=>s.events.filter(x=>x.type==='rally').map(x=>x.id))));
 let exact=0,possible=0;
 for(const entry of a){if(byId.has(entry.matchId))exact++;else if(entry.match.sets.some(s=>s.events.some(x=>x.type==='rally'&&ids.has(x.id))))possible++}
 return {exact,possible};
}
return {aggregate,overlap};
});
