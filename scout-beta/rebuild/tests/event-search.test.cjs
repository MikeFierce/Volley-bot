'use strict';
const assert=require('node:assert/strict'),E=require('../engine.js'),M=require('../match.js'),Q=require('../event-search.js');
const rosters={a:[],b:[]},lineups={a:{},b:{}};
for(const side of ['a','b'])for(let i=1;i<=6;i++){const id=side+i;rosters[side].push({id,role:'field'});lineups[side][i]=id}
let m=M.startSet(M.newMatch({rosters}),{lineups,firstServer:'a'});
m=M.appendRally(m,{id:'r1',winner:'b',contacts:[{side:'a',playerId:'a1',skill:'serve',quality:'+'},{side:'b',playerId:'b6',skill:'Приём',quality:'++'},{side:'b',playerId:'b4',skill:'Атака',quality:'++',result:'point',zone:'5',videoTimeSec:10.5}]});
const before=JSON.stringify(m),rows=Q.rows(m,E);assert.equal(rows.length,3);assert.equal(rows[0].skill,'Подача');assert.equal(rows[2].rotation,1);assert.equal(rows[2].rallyId,'r1');assert.equal(rows[2].index,2);
assert.equal(Q.filter(rows,{side:'b',skill:'Атака',quality:'++',result:'point',rotation:'1',video:true}).length,1);assert.equal(Q.filter(rows,{player:'a:a1',video:true}).length,0);assert.equal(Q.filter(rows,{set:'2'}).length,0);
const csv=Q.csv(rows,(s,id)=>id===undefined?'=team':'@'+id);assert.ok(csv.startsWith('\uFEFF'));assert.ok(csv.includes('"\'=team"'));assert.ok(csv.includes('"\'@b4"'));assert.ok(csv.includes('"10.5"'));
assert.equal(JSON.stringify(m),before);
const legacy=JSON.parse(JSON.stringify(m));legacy.sets[0].events[0].contacts.push({side:'b',playerId:'b6',skill:'Защита',quality:'+'});delete legacy.sets[0].events[0].contactRules;
assert.ok(Q.rows(legacy,E).every(r=>r.result==='ambiguous'));assert.equal(Q.filter(Q.rows(legacy,E),{result:'point'}).length,0);
console.log('PASS event search: actual ledger, multi-filter, exact historical index, video marks, quarantined legacy and spreadsheet-safe CSV');
