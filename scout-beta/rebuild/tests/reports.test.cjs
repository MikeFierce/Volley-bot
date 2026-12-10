'use strict';
const assert=require('node:assert/strict'),E=require('../engine.js'),M=require('../match.js'),Q=require('../event-search.js'),R=require('../reports.js');
const rosters={a:[],b:[]},lineups={a:{},b:{}};
for(const side of ['a','b'])for(let i=1;i<=6;i++){const id=side+i;rosters[side].push({id,role:'field'});lineups[side][i]=id}
let m=M.startSet(M.newMatch({rosters}),{lineups,firstServer:'a'});
m=M.appendRally(m,{id:'r1',winner:'b',contacts:[{side:'a',playerId:'a1',skill:'serve',quality:'+'},{side:'b',playerId:'b6',skill:'Приём',quality:'++'},{side:'b',playerId:'b4',skill:'Атака',quality:'++',result:'point',zone:'5',videoTimeSec:2}]});
m=M.appendRally(m,{id:'r2',winner:'b',contacts:[{side:'b',playerId:'b2',skill:'Подача',quality:'+',result:'inplay',videoTimeSec:10.5},{side:'a',playerId:'a6',skill:'Приём',quality:'-'},{side:'a',playerId:'a4',skill:'Атака',quality:'=',result:'error'}]});
const before=JSON.stringify(m),rows=Q.rows(m,E),report=R.grouped(rows,'player');
assert.equal(report.reduce((n,r)=>n+r.total,0),6);const attack=report.find(r=>r.dimension==='b4');assert.equal(attack.points,1);assert.equal(attack.efficiencyPct,100);assert.equal(attack.positivePct,100);
const serve=report.find(r=>r.dimension==='a1');assert.equal(serve.efficiencyPct,null);assert.equal(serve.coveragePct,0);
const b=R.teamMatch(m,'b',E,Q);assert.equal(b.sideOutPct,100);assert.equal(b.breakPointPct,100);assert.equal(b.rotation[0].sideOut,1);assert.equal(b.rotation[1].breakPoints,1);
const a=R.teamMatch(m,'a',E,Q);assert.equal(a.sideOutPct,0);assert.equal(a.breakPointPct,0);assert.equal(a.skills.find(r=>r.skill==='Атака').efficiencyPct,-100);
const mixed=R.grouped([{...rows[2],result:'ambiguous'},rows[2]],'team')[0];assert.equal(mixed.points,1);assert.equal(mixed.ambiguous,1);assert.equal(mixed.efficiencyPct,null);
const noGrade=R.grouped([{...rows[2],quality:''}])[0];assert.equal(noGrade.positivePct,null);
const c=R.cues([...rows,...rows]);assert.equal(c.length,2);assert.equal(c[0].start,0);assert.equal(c[0].end,7);assert.equal(c[1].start,7.5);assert.equal(c[1].end,15.5);assert.throws(()=>R.cues(rows,-1,5),/Invalid/);
assert.ok(R.csv([['=X','a"b','-100%']],['A','B','C']).includes('"\'=X";"a""b";"\'-100%"'));assert.equal(JSON.stringify(m),before);
console.log('PASS grouped reports, denominator coverage, rotation sideout/break, distinct match metrics, cue bounds, safe CSV');
