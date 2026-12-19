'use strict';
/* Release hardening: Data Volley statistical conventions (blocked attacks, ace with
 * reception error, P1–P6 rotations by setter zone, 6-2 system). */
const test=require('node:test'),assert=require('node:assert/strict');
const E=require('../engine.js'),M=require('../match.js'),Ev=require('../event-search.js'),R=require('../reports.js'),T=require('../transitions.js'),P=require('../phase-analysis.js');
const roster=(side,setters=[])=>[1,2,3,4,5,6,7,8].map(n=>({id:side+n,number:n,name:side+n,role:n===8?'libero':'field',position:setters.includes(n)?'setter':'player'}));
const lineup=side=>({1:side+1,2:side+2,3:side+3,4:side+4,5:side+5,6:side+6});
function set({systems={a:'free',b:'free'},settersA=[1],settersB=[]}={}){return E.newMatch({lineups:{a:lineup('a'),b:lineup('b')},rosters:{a:roster('a',settersA),b:roster('b',settersB)},firstServer:'a',systems})}
const serve=(side,id,q='+',extra={})=>({side,playerId:id,skill:'Подача',quality:q,...extra});
test('blocked attack lowers attacker efficiency (Data Volley (K−E−BS)/TA)',()=>{
 let m=set();
 m=E.appendRally(m,{id:'r1',winner:'a',contacts:[serve('a','a1'),{side:'b',playerId:'b6',skill:'Приём',quality:'+'},{side:'b',playerId:'b3',skill:'Передача',quality:'+'},{side:'b',playerId:'b4',skill:'Атака',quality:'/'},{side:'a',playerId:'a4',skill:'Блок',quality:'++',result:'point'}]});
 m=E.appendRally(m,{id:'r2',winner:'b',contacts:[serve('a','a1'),{side:'b',playerId:'b6',skill:'Приём',quality:'+'},{side:'b',playerId:'b4',skill:'Атака',quality:'++',result:'point'}]});
 m=E.appendRally(m,{id:'r3',winner:'a',contacts:[serve('b','b2'),{side:'a',playerId:'a6',skill:'Приём',quality:'+'},{side:'a',playerId:'a4',skill:'Атака',quality:'+',result:'inplay'},{side:'b',playerId:'b5',skill:'Защита',quality:'='}]});
 assert.deepEqual(E.contactOutcomes(m.events[0].contacts),[null,null,null,'blocked','point']);
 const at=E.statistics(m).players['b:b4'].bySkill['Атака'];
 assert.equal(at.total,2);assert.equal(at.points,1);assert.equal(at.blocked,1);assert.equal(at.efficiencyPct,0);
 // attack followed by a block that does not score is not 'blocked'
 assert.deepEqual(E.contactOutcomes([{side:'b',skill:'Атака',result:'inplay'},{side:'a',skill:'Блок',quality:'+'}]),['inplay',null]);
 const match={sets:[m]},rows=Ev.rows(match,E);
 assert.equal(rows.find(r=>r.rallyId==='r1'&&r.index===3).result,'blocked');
 const rep=R.grouped(rows.filter(r=>r.skill==='Атака'&&r.side==='b'),'player')[0];
 assert.equal(rep.blocked,1);assert.equal(rep.coveragePct,100);assert.equal(rep.efficiencyPct,0);
 const tr=T.aggregate(T.entries(match,E),{group:'attacker'}).find(x=>x.side==='b');
 assert.equal(tr.blocked,1);assert.equal(tr.efficiencyPct,0);
 const tac=E.tactics(m).setters['b:b3'].byAttacker.b4;assert.equal(tac.blocked,1);assert.equal(tac.errors,0);
});
test('ace may carry the mirrored reception error; other trailing contacts stay forbidden',()=>{
 let m=set();
 const ace=[serve('a','a1','++',{result:'point'}),{side:'b',playerId:'b5',skill:'Приём',quality:'='}];
 assert.equal(E.validateDraft(m,ace),true);
 m=E.appendRally(m,{id:'ace',winner:'a',contacts:ace});
 const st=E.statistics(m);
 assert.equal(st.teams.b.bySkill['Приём'].total,1);assert.equal(st.teams.b.bySkill['Приём'].errorPct,100);
 assert.equal(st.players['a:a1'].bySkill['Подача'].efficiencyPct,100);assert.deepEqual(st.ambiguousRallies,[]);
 assert.equal(Ev.rows({sets:[m]},E).find(r=>r.skill==='Приём').quality,'=');
 const bad=[
  [serve('a','a1','++',{result:'point'}),{side:'b',playerId:'b5',skill:'Приём',quality:'+'}],
  [serve('a','a1','++',{result:'point'}),{side:'a',playerId:'a5',skill:'Приём',quality:'='}],
  [serve('a','a1','++',{result:'point'}),{side:'b',playerId:'b5',skill:'Приём',quality:'='},{side:'b',playerId:'b3',skill:'Передача',quality:'='}],
  [serve('a','a1','=',{result:'error'}),{side:'b',playerId:'b5',skill:'Приём',quality:'='}],
  [{side:'a',playerId:'a1',skill:'Подача',quality:'+'},{side:'b',playerId:'b5',skill:'Атака',quality:'++',result:'point'},{side:'a',playerId:'a5',skill:'Защита',quality:'='}],
 ];
 for(const contacts of bad)assert.throws(()=>E.validateTerminal(contacts),/terminal/);
 assert.throws(()=>E.appendRally(m,{id:'x',winner:'b',contacts:[serve('a','a1','++',{result:'point'}),{side:'b',playerId:'b5',skill:'Приём',quality:'='}]}),/winner|Point outcome/);
});
test('setter rotations P1–P6 follow the setter zone, independent of the starting lineup',()=>{
 let m=set({systems:{a:'5-1',b:'free'},settersA:[3]});
 let s=E.derive(m);assert.equal(E.setterRotation(m,s,'a'),3);assert.equal(E.setterRotation(m,s,'b'),null);
 m=E.appendRally(m,{id:'so',winner:'b',contacts:[]});m=E.appendRally(m,{id:'so2',winner:'a',contacts:[]});
 const st=E.derive(m);assert.equal(st.rallies[0].before.setterRotation.a,3);assert.equal(st.rallies[1].before.setterRotation.a,3);assert.equal(st.rallies[1].after.setterRotation.a,2);
 const stats=E.statistics(m);assert.deepEqual(Object.keys(stats.teams.a.setterRotations).sort(),['P3']);assert.equal(stats.teams.a.setterRotations.P3.rallies,2);assert.equal(stats.teams.b.setterRotations.unknown.rallies,2);
 const rows=Ev.rows({sets:[E.appendRally(m,{id:'c',winner:'a',contacts:[serve('a','a2')]})]},E,{rotationBasis:'setter'});
 assert.equal(rows[0].rotation,2);assert.equal(rows[0].startRotation,2);assert.equal(rows[0].setterRotation,2);
 assert.throws(()=>Ev.rows({sets:[m]},E,{rotationBasis:'x'}),/rotation basis/);
});
test('4-2 uses the front-row setter, 6-2 the back-row setter',()=>{
 const four=set({systems:{a:'4-2',b:'free'},settersA:[1,4]}),six=set({systems:{a:'6-2',b:'free'},settersA:[1,4]});
 assert.equal(E.setterRotation(four,E.derive(four),'a'),4);assert.equal(E.setterRotation(six,E.derive(six),'a'),1);
 assert.equal(E.tacticalState(six,E.derive(six),'a').valid,true);
 const bad=set({systems:{a:'6-2',b:'free'},settersA:[1,2]});assert.equal(E.tacticalState(bad,E.derive(bad),'a').valid,false);
 assert.throws(()=>set({systems:{a:'7-1',b:'free'}}),/tactical system/);
});
test('phase analysis and team comparison accept the setter basis',()=>{
 let m=set({systems:{a:'5-1',b:'free'},settersA:[1]});
 for(let i=0;i<4;i++)m=E.appendRally(m,{id:'p'+i,winner:i%2?'a':'b',contacts:[]});
 const match={schema:2,bestOf:3,rosters:{a:roster('a',[1]),b:roster('b')},sets:[m]};
 const byStart=P.analyze(match,E,{side:'a'}),bySetter=P.analyze(match,E,{side:'a',rotationBasis:'setter'});
 assert.equal(bySetter.rotationBasis,'setter');
 assert.deepEqual(bySetter.ownRotations.filter(r=>r.played).map(r=>r.ownRotation).sort(),[1,6]);
 assert.deepEqual(byStart.ownRotations.filter(r=>r.played).map(r=>r.ownRotation).sort(),[1,2]);
 const tm=R.teamMatch(match,'a',E,Ev,{rotationBasis:'setter'});assert.equal(tm.rotationBasis,'setter');assert.equal(tm.rotation[0].received+tm.rotation[0].served+tm.rotation[5].received+tm.rotation[5].served,4);
});
