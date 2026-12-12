'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const Match=require('./match.js');
const {aggregate}=require('./season.js');

function match(actions, firstServer='a'){
 const rosters=Object.fromEntries(['a','b'].map(s=>[s,Array.from({length:6},(_,i)=>({id:s+(i+1),name:'Same name',number:String(i+1),role:'field'}))]));
 const lineups=Object.fromEntries(['a','b'].map(s=>[s,Object.fromEntries(rosters[s].map((p,i)=>[i+1,p.id]))]));
 let m=Match.startSet(Match.newMatch({rosters}),{lineups,firstServer});
 for(let i=0;i<actions.length;i++){
  const [side,skill,quality,result,winner=side]=actions[i];
  const c={side,playerId:side+'1',skill};
  if(quality!==undefined)c.quality=quality;
  if(result!==undefined)c.result=result;
  m=Match.appendRally(m,{id:'r'+i,winner,contacts:[c]});
 }
 return m;
}
const entry=(matchId,match,extra={})=>({matchId,match,side:'a',teamId:'T',...extra});
const skill=(row)=>row.skills[0];
test('sums raw observations before percentages, discloses missing grades/outcomes and partial matches',()=>{
 const small=match([['a','attack','++','point']]);
 const big=match([['a','attack','=','error','b'],['a','attack','=','error','b'],['a','attack',undefined,undefined]]);
 const input=[entry('s',small),entry('b',big)];
 const snapshot=JSON.stringify(input);
 const {teams:[t]}=aggregate(input);
 assert.equal(JSON.stringify(input),snapshot);
 assert.deepEqual(t.matches,{total:2,finished:0,partial:2});
 assert.equal(skill(t).total,4);
 assert.equal(skill(t).graded,3);
 assert.equal(skill(t).gradeUnknown,1);
 assert.equal(skill(t).positive,1);
 assert.equal(skill(t).positivePct,33.3);
 assert.equal(skill(t).tagged,3);
 assert.equal(skill(t).outcomeUnknown,1);
 assert.equal(skill(t).outcomeCoveragePct,75);
 assert.equal(skill(t).efficiencyPct,null);
 assert.equal(t.served,2);
 assert.equal(t.breakPoints,1);
 assert.equal(t.received,2);
 assert.equal(t.sideOut,1);
});
test('same jersey/name/id on another match is never auto-linked',()=>{
 const m=match([['a','attack','+','point']]);
 const result=aggregate([entry('first',m,{playerIds:[{rosterId:'a1',playerId:'P'}]}),entry('second',m)]);
 const [team]=result.teams;
 assert.equal(skill(team.players[0]).total,1);
 assert.equal(skill(team.unmappedPlayers).total,1);
 assert.equal(team.playerCoverage.recordedContacts,2);
 assert.equal(team.playerCoverage.mappedContacts,1);
 assert.equal(team.playerCoverage.pct,50);
 assert.equal(team.playerCoverage.unmappedRosterSlots,11);
 assert.equal(skill(team).efficiencyPct,100);
});
test('identity mapping is scoped to a match and side and supports an explicitly linked player on either side',()=>{
 const m=match([['a','attack','+','point'],['b','attack','+','point']]);
 const {teams}=aggregate([entry('one',m,{playerIds:[{rosterId:'a1',playerId:'P'}]}),entry('one',m,{side:'b',teamId:'S',playerIds:[{rosterId:'b1',playerId:'P'}]})]);
 assert.deepEqual(teams.map(t=>[t.teamId,t.players[0].playerId,skill(t.players[0]).total]),[['S','P',1],['T','P',1]]);
});
test('rejects duplicate source, unknown roster identity and duplicate target within a match side',()=>{
 const m=match([]);
 assert.throws(()=>aggregate([entry('x',m),entry('x',m)]),/Duplicate match side/);
 assert.throws(()=>aggregate([entry('x',m,{playerIds:[{rosterId:'b1',playerId:'p'}]})]),/Invalid player mapping/);
 assert.throws(()=>aggregate([entry('x',m,{playerIds:[{rosterId:'a1',playerId:'p'},{rosterId:'a2',playerId:'p'}]})]),/Invalid player mapping/);
});

test('rejects conflicting snapshots for the same match and a team assigned to both sides',()=>{
 const m=match([]);
 assert.throws(()=>aggregate([entry('x',m),entry('x',m,{side:'b'})]),/Same team assigned/);
 assert.throws(()=>aggregate([entry('x',m),entry('x',match([]),{side:'b',teamId:'other'})]),/Conflicting match snapshots/);
});
test('explicit links combine recorded actions across matches without extrapolating absent grades or data',()=>{
 const ids=[{rosterId:'a1',playerId:'P'}];
 const x=match([['a','attack',undefined,undefined]]);
 const y=match([['a','attack','+','point']]);
 const {teams:[t]}=aggregate([entry('x',x,{playerIds:ids}),entry('y',y,{playerIds:ids})]);
 assert.deepEqual(t.players.map(p=>p.playerId),['P']);
 assert.equal(skill(t.players[0]).total,2);
 assert.equal(skill(t.players[0]).gradeCoveragePct,50);
 assert.equal(skill(t.players[0]).outcomeCoveragePct,50);
 assert.equal(skill(t.players[0]).efficiencyPct,null);
 const {teams:[blank]}=aggregate([entry('empty',match([]),{playerIds:ids})]);
 assert.equal(blank.playerCoverage.pct,null);
 assert.equal(blank.sideOutPct,null);
 assert.deepEqual(blank.players[0].skills,[]);
});

test('season tactics sum rotation counts and receive-to-attack outcomes across opposite match sides',()=>{
 const E=require('./engine.js');
 const roster=Object.fromEntries(['a','b'].map(s=>[s,Array.from({length:6},(_,i)=>({id:s+(i+1),role:'field'}))]));
 const lineups=Object.fromEntries(['a','b'].map(s=>[s,Object.fromEntries(roster[s].map((p,i)=>[i+1,p.id]))]));
 function fixture(side,results){
  const other=side==='a'?'b':'a';let m=Match.startSet(Match.newMatch({rosters:roster}),{lineups,firstServer:other});
  for(const [i,result] of results.entries()){
   const state=E.derive(m.sets.at(-1)),server=state.serving,receiver=server==='a'?'b':'a';
   const court=k=>E.onCourt(state,k);
   const contacts=[{side:server,playerId:court(server)[1],skill:'serve',quality:'+'},{side:receiver,playerId:court(receiver)[6],skill:'receive',quality:'+'},{side:receiver,playerId:court(receiver)[3],skill:'set'},{side:receiver,playerId:court(receiver)[4],skill:'attack',...(result?{result}: {})}];
   m=Match.appendRally(m,{id:side+i,contacts,winner:result==='point'?receiver:server});
  }
  return m;
 }
 const a=fixture('a',['error','point','point']),b=fixture('b',['error','error',null]);
 const {teams:[t]}=aggregate([entry('a',a),entry('b',b,{side:'b'})]);
 assert.equal(t.played,6);assert.equal(t.received,5);assert.equal(t.sideOut,1);assert.equal(t.served,1);assert.equal(t.breakPoints,0);
 assert.equal(t.rotations.reduce((n,r)=>n+r.played,0),6);assert.equal(t.opponentRotations.reduce((n,r)=>n+r.received,0),5);
 assert.equal(t.rotations[0].received,5);assert.equal(t.rotations[0].sideOutPct,20);assert.equal(t.rotations[1].served,1);
 const grade=t.receptionAttack.find(r=>r.grade==='+');assert.deepEqual([grade.opportunities,grade.linked,grade.classified,grade.points,grade.errors,grade.efficiencyPct],[5,5,4,1,3,null]);
 const full=aggregate([entry('a',a)]).teams[0].receptionAttack.find(r=>r.grade==='+');assert.equal(full.efficiencyPct,0);
 assert.equal(t.receptionAttack.some(r=>Object.hasOwn(r,'episodes')),false);
});

test('actual setter zone differs from relative rotation and unknown or multiple setters stay unknown',()=>{
 const first=match([['a','attack','+','point']]),second=match([['a','attack','+','point']]),none=match([['a','attack','+','point']]),two=match([['a','attack','+','point']]);
 for(const [m,z] of [[first,2],[second,5],[two,2],[two,3]]){
  m.rosters.a[z-1].position='setter';m.sets[0].initial.rosters.a[z-1].position='setter';
 }
 const {teams:[t]}=aggregate([entry('first',first),entry('second',second),entry('none',none),entry('two',two)]);
 assert.equal(t.rotations[0].played,4);
 assert.equal(t.setterZones.find(x=>x.rotation===2).breakPoints,1);
 assert.equal(t.setterZones.find(x=>x.rotation===5).breakPoints,1);
 assert.equal(t.setterZones.find(x=>x.rotation===null).breakPoints,2);
 assert.equal(t.opponentSetterZones.find(x=>x.rotation===null).played,4);
});
test('season comparison warns about potential copies even when archive IDs differ',()=>{
 const first=match([['a','attack','+','point']]),copy=JSON.parse(JSON.stringify(first)),other=match([['a','attack','+','point']]);other.sets[0].events[0].id='unrelated';
 const {overlap}=require('./season.js');
 assert.deepEqual(overlap([entry('first',first)],[entry('copy',copy)]),{exact:0,possible:1});
 assert.deepEqual(overlap([entry('first',first)],[entry('first',copy)]),{exact:1,possible:0});
 assert.deepEqual(overlap([entry('first',first)],[entry('other',other)]),{exact:0,possible:0});
});
