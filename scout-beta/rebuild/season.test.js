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
