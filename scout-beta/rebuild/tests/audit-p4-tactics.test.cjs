'use strict';
// A separate five-set oracle: numeric zone permutation, independent score and phase counts.
// No device or human input speed claim. The actual engine must match every point and player.
const assert=require('node:assert/strict'),E=require('../engine.js'),M=require('../match.js'),P=require('../phase-analysis.js'),T=require('../transitions.js'),S=require('../season.js'),Q=require('../event-search.js');
const sides=['a','b'],other=s=>s==='a'?'b':'a',zones=[1,2,3,4,5,6];
const roster=Object.fromEntries(sides.map(side=>[side,zones.map(z=>({id:side+z,number:z,name:side+z,position:z===3?'setter':'player',role:'field'}))]));
const initial=Object.fromEntries(sides.map(side=>[side,Object.fromEntries(zones.map(z=>[z,side+z]))]));
const specifications=[[25,23,'a'],[23,25,'b'],[26,24,'a'],[24,26,'b'],[16,14,'b']];
const counters=()=>({served:0,breakPoints:0,received:0,sideOut:0,played:0,won:0});
const total=Object.fromEntries(sides.map(k=>[k,counters()]));
const rotations=Object.fromEntries(sides.map(k=>[k,Array.from({length:6},counters)]));
const setterZones=Object.fromEntries(sides.map(k=>[k,Array.from({length:6},counters)]));
const copy=x=>JSON.parse(JSON.stringify(x));
function count(row,side,serving,winner){row.played++;if(winner===side)row.won++;if(serving===side){row.served++;if(winner===side)row.breakPoints++}else{row.received++;if(winner===side)row.sideOut++}}
let match=M.newMatch({rosters:roster}),allPoints=0,allTouches=0;
for(const [si,[a,b,firstServer]] of specifications.entries()){
 // Vary the starting zones every set; R1 is not always setter zone 3.
 const lineup=Object.fromEntries(sides.map((side,j)=>[side,Object.fromEntries(zones.map(z=>[z,initial[side][1+((z-1+si+j)%6)]]))]));
 match=M.startSet(match,{lineups:lineup,firstServer});
 let set=match.sets.at(-1),court=copy(lineup),serving=firstServer,score={a:0,b:0},rotation={a:1,b:1};
 const winners=[];for(let i=0;i<Math.min(a,b);i++)winners.push('a','b');winners.push(...Array(Math.abs(a-b)).fill(a>b?'a':'b'));
 for(const [ri,winner] of winners.entries()){
  const receiver=other(serving),setter=roster[receiver].find(p=>p.position==='setter').id;
  const contacts=[
   {side:serving,playerId:court[serving][1],skill:'serve',quality:'+'},
   {side:receiver,playerId:court[receiver][6],skill:'receive',quality:'+'},
   {side:receiver,playerId:setter,skill:'set',quality:'+'},
   {side:receiver,playerId:court[receiver][4],skill:'attack',quality:winner===receiver?'++':'=',result:winner===receiver?'point':'error',videoTimeSec:allPoints*2}
  ];
  const before=copy({score,serving,court,rotation});
  for(const side of sides){count(total[side],side,serving,winner);count(rotations[side][rotation[side]-1],side,serving,winner);const z=zones.find(z=>court[side][z]===roster[side][2].id);count(setterZones[side][z-1],side,serving,winner)}
  score[winner]++;
  if(serving!==winner){const previous=court[winner];court[winner]=Object.fromEntries(zones.map(z=>[z,previous[z===6?1:z+1]]));rotation[winner]=rotation[winner]===6?1:rotation[winner]+1;serving=winner}
  set=E.appendRally(set,{id:'independent-'+si+'-'+ri,winner,contacts});
  const state=E.derive(set),r=state.rallies.at(-1);
  assert.deepEqual(r.before.score,before.score);assert.deepEqual(r.before.lineups,before.court);assert.deepEqual(r.before.rotation,before.rotation);assert.equal(r.before.serving,before.serving);
  assert.deepEqual(state.score,score);assert.deepEqual(state.lineups,court);assert.deepEqual(state.rotation,rotation);assert.equal(state.serving,serving);
  assert.equal(state.finished,ri===winners.length-1);
  if(si===4){const switched=Math.max(score.a,score.b)>=8;assert.equal(state.courtSwitched,switched)}
  allPoints++;allTouches+=contacts.length;
 }
 match={...match,sets:[...match.sets.slice(0,-1),set]};
 assert.deepEqual(E.derive(set).score,{a,b});
}
const final=M.validateSnapshot(match);
assert.equal(final.finished,true);assert.deepEqual(final.won,{a:3,b:2});assert.equal(allPoints,226);assert.equal(allTouches,904);assert.equal(Q.rows(match,E).length,904);
const original=JSON.stringify(match),chains=T.entries(match,E);
for(const side of sides){
 const p=P.analyze(match,E,{side}),[s]=S.aggregate([{matchId:'oracle',match,side,teamId:side}]).teams;
 const t=total[side];
 assert.deepEqual([p.total.played,p.total.won,p.total.serve.opportunities,p.total.serve.wins,p.total.receive.opportunities,p.total.receive.wins],[t.played,t.won,t.served,t.breakPoints,t.received,t.sideOut]);
 const signature=r=>Object.fromEntries(Object.keys(t).map(k=>[k,r[k]]));
 assert.deepEqual(signature(s),t);
 assert.deepEqual(s.rotations.map(signature),rotations[side]);
 assert.deepEqual(s.setterZones.map(signature),setterZones[side]);
 const [first]=s.receptionAttack;
 assert.equal(first.grade,'+');assert.equal(first.linked,t.received);assert.equal(first.classified,t.received);assert.equal(first.points,t.sideOut);assert.equal(first.errors,t.received-t.sideOut);
 assert.equal(p.total.clips.serve.length,t.served);assert.equal(p.total.clips.receive.length,t.received);
}
assert.equal(chains.length,226);assert.equal(JSON.stringify(match),original);
console.log('PASS independent P4: five sets, 226 rallies, 904 contacts, every rotation, setter zone, K1, SO/BP and video anchors');
