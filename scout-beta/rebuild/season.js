/* Season analysis from explicit identities and the recorded ledger only. */
(function(root,factory){
 const common=typeof module==='object'&&module.exports;
 const api=common?factory(require('./engine.js'),require('./match.js'),require('./event-search.js')):
  factory(root.ScoutEngine,root.ScoutMatch,root.ScoutEvents);
 if(common)module.exports=api;else root.ScoutSeason=api;
})(typeof globalThis!=='undefined'?globalThis:this,function(engine,matchApi,events){
'use strict';
const grades=['++','+','/','-','=','!'];
const pct=(num,den)=>den?Math.round(num/den*1000)/10:null;
const validId=id=>typeof id==='string'&&id.trim().length>0;
const sorted=map=>[...map.entries()].sort(([a],[b])=>a<b?-1:a>b?1:0);
function add(skills,row){
 let x=skills.get(row.skill);
 if(!x){
  x={total:0,graded:0,positive:0,grades:Object.fromEntries(grades.map(g=>[g,0])),tagged:0,points:0,errors:0,ambiguous:0};
  skills.set(row.skill,x);
 }
 x.total++;
 if(grades.includes(row.quality)){x.graded++;x.grades[row.quality]++;if(row.quality==='++'||row.quality==='+')x.positive++}
 if(row.result==='point'||row.result==='error'||row.result==='inplay'){
  x.tagged++;if(row.result==='point')x.points++;if(row.result==='error')x.errors++;
 }else if(row.result==='ambiguous')x.ambiguous++;
}
const skillsOf=skills=>sorted(skills).map(([skill,x])=>({
 skill,...x,gradeUnknown:x.total-x.graded,outcomeUnknown:x.total-x.tagged,
 positivePct:pct(x.positive,x.graded),gradeCoveragePct:pct(x.graded,x.total),
 outcomeCoveragePct:pct(x.tagged,x.total),
 efficiencyPct:x.tagged===x.total?pct(x.points-x.errors,x.total):null,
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
   source={match,state,rows:events.rows(match,engine),rallies:match.sets.flatMap(s=>engine.derive(s).rallies)};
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
    serviceUnknown:0,recordedContacts:0,mappedContacts:0,unmappedRosterSlots:0,skills:new Map(),players:new Map(),unmappedPlayers:new Map(),sources:[]};
   teams.set(teamId,t);
  }
  t.sources.push({matchId,side,finished:source.state.finished});
  t.matches.total++;t.matches[source.state.finished?'finished':'partial']++;
  t.unmappedRosterSlots+=roster.size-links.size;
  for(const playerId of targets)if(!t.players.has(playerId))t.players.set(playerId,new Map());
  for(const r of source.rallies){
   if(r.reason==='penalty')continue;
   t.played++;if(r.winner===side)t.won++;
   if(r.before.serving===side){t.served++;if(r.winner===side)t.breakPoints++}
   else if(['a','b'].includes(r.before.serving)){t.received++;if(r.winner===side)t.sideOut++}
   else t.serviceUnknown++;
  }
  for(const row of source.rows){
   if(row.side!==side)continue;
   t.recordedContacts++;add(t.skills,row);
   const id=links.get(row.playerId);
   if(id!==undefined){t.mappedContacts++;add(t.players.get(id),row)}else add(t.unmappedPlayers,row);
  }
 }
 return {teams:sorted(teams).map(([teamId,t])=>{
  const {recordedContacts,mappedContacts,unmappedRosterSlots,skills,players,unmappedPlayers,...counts}=t;
  return {teamId,...counts,sideOutPct:pct(t.sideOut,t.received),breakPointPct:pct(t.breakPoints,t.served),
   playerCoverage:{recordedContacts,mappedContacts,unmappedContacts:recordedContacts-mappedContacts,unmappedRosterSlots,pct:pct(mappedContacts,recordedContacts)},
   skills:skillsOf(skills),players:sorted(players).map(([playerId,bySkill])=>({playerId,skills:skillsOf(bySkill)})),
   unmappedPlayers:{skills:skillsOf(unmappedPlayers)}};
 })};
}
return {aggregate};
});
