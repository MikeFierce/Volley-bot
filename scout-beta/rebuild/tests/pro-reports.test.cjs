'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const E=require('../engine.js'),P=require('../pro-reports.js');
const lineup=side=>Object.fromEntries([1,2,3,4,5,6].map(n=>[n,side+n]));
const roster=(side,setter)=>[1,2,3,4,5,6].map(n=>({id:side+n,role:'field',position:n===setter?'setter':'player'}));
const set=()=>E.newMatch({lineups:{a:lineup('a'),b:lineup('b')},rosters:{a:roster('a',1),b:roster('b',3)},systems:{a:'5-1',b:'5-1'}});
const c=(side,playerId,skill,details={})=>({side,playerId,skill,...details});
function fixture(){
 let m=set();
 m=E.appendRally(m,{id:'blocked',winner:'a',contacts:[
  c('a','a1','serve',{serveType:'H',result:'inplay',startZone:'1',zone:'5',endSubzone:'D'}),
  c('b','b5','Приём',{quality:'++',zone:'3'}),
  c('b','b3','Передача',{setterCall:'X1',passType:'быстро'}),
  c('b','b4','Атака',{attackCode:'A1',attackType:'power',startZone:'4',zone:'1',endSubzone:'A',result:'inplay'}),
  c('a','a4','block',{result:'point'})]});
 m=E.appendRally(m,{id:'point',winner:'b',contacts:[
  c('a','a1','Подача',{serveType:'H',result:'inplay',startZone:'1',zone:'5'}),
  c('b','b5','receive',{quality:'+'}),c('b','b3','set',{setterCall:'X1'}),
  c('b','b4','attack',{attackCode:'A1',startZone:'4',zone:'1',endSubzone:'B',result:'point'})]});
 m=E.appendRally(m,{id:'ace',winner:'b',contacts:[c('b','b2','serve',{serveType:'Q',result:'point'}),c('a','a5','receive',{quality:'='})]});
 m=E.appendRally(m,{id:'error',winner:'a',contacts:[c('b','b2','serve',{serveType:'Q',result:'error'})]});
 m=E.appendRally(m,{id:'missing',winner:'a',contacts:[
  c('a','a2','serve',{zone:'стык 1/6',origin:{x:0.2,y:0.5},target:{x:0.9,y:0.9}}),
  c('b','b5','receive'),c('b','b4','attack')]});
 m=E.appendRally(m,{id:'non-link',winner:'a',contacts:[
  c('a','a2','serve',{serveType:'M',result:'inplay'}),
  c('b','b3','set',{setterCall:'Y2'}),c('a','a4','dig',{quality:'+'}),
  c('b','b4','attack',{attackCode:'A1',result:'error'})]});
 let s=set();s=E.appendRally(s,{id:'set2',winner:'a',contacts:[
  c('b','b3','set',{setterCall:'Z9'}),c('b','b4','attack',{attackCode:'A1',result:'error'})]});
 return {sets:[m,s]};
}
const selRow=(report,field,value)=>report.rows.find(row=>row[field]===value);
test('attack efficiency with blocked exactly once, explicit unknowns and match/set/side filtering',()=>{
 const m=fixture(),report=P.analyze(m,E,{skill:'attack',group:'attackCode',side:'b',set:1});
 const a=selRow(report,'attackCode','A1'),u=selRow(report,'attackCode','unknown');
 assert.deepEqual([a.attempts,a.points,a.errors,a.blocked,a.efficiencyPct,a.coveragePct],[3,1,1,1,-33.3,100]);
 assert.deepEqual([u.attempts,u.unknownOutcome,u.efficiencyPct,u.coveragePct],[1,1,null,0]);
 assert.deepEqual([report.total.attempts,report.total.efficiencyPct],[4,null]);
 assert.equal(P.analyze(m,E,{skill:'attack',group:'attackCode',side:'a'}).rows.length,0);
 const full=P.analyze(m,E,{skill:'attack',group:['attackCode','setterRotation'],side:'b'});
 assert.equal(full.total.attempts,5);
 const older=P.analyze(m,E,{skill:'attack',group:'setterRotation',side:'b',set:'2'});
 assert.equal(older.rows[0].setterRotation,3); assert.equal(older.total.efficiencyPct,-100);
});
test('only adjacent same-side setter→attack, valid sequence and direct reception grade are linked',()=>{
 const m=fixture(),report=P.analyze(m,E,{skill:'attack',side:'b',set:1,group:['setterCall','setterId','receptionGrade']});
 assert.deepEqual(report.rows.find(r=>r.setterCall==='X1'&&r.receptionGrade==='++').blocked,1);
 assert.equal(report.rows.find(r=>r.setterCall==='X1'&&r.receptionGrade==='+').points,1);
 assert.ok(report.rows.filter(r=>r.setterCall==='X1').every(r=>r.setterId==='b3'));
 assert.equal(report.rows.find(r=>r.setterCall==='unknown').attempts,2);
 const filtered=P.analyze(m,E,{skill:'attack',group:'endSubzone',filters:{setterCall:'X1',startZone:'4',endZone:'1',side:'b'}});
 assert.deepEqual(filtered.rows.map(r=>[r.endSubzone,r.attempts]),[['A',1],['B',1]]);
 assert.equal(P.analyze(m,E,{skill:'attack',group:'attackCode',filters:{setterCall:'Y2'}}).rows.length,0);
});
test('serve type, reception quality, zone and rotation use actual tags and correct coverage denominators',()=>{
 const m=fixture(),serve=P.analyze(m,E,{skill:'serve',group:['serveType','startZone','endZone','endSubzone']});
 assert.equal(serve.total.attempts,6); assert.equal(serve.total.efficiencyPct,null);
 assert.deepEqual([serve.total.errors,serve.total.points,serve.total.coveragePct],[1,1,83.3]);
 const unknown=serve.rows.find(r=>r.serveType==='unknown');assert.deepEqual([unknown.startZone,unknown.endZone,unknown.endSubzone],['unknown','стык 1/6','unknown']);
 const receive=P.analyze(m,E,{skill:'receive',group:['serveType','receptionGrade','setterRotation']});
 assert.equal(receive.total.attempts,4);assert.equal(receive.total.graded,3);
 assert.deepEqual([receive.total.positive,receive.total.perfect,receive.total.errors,receive.total.positivePct,receive.total.perfectPct,receive.total.errorPct,receive.total.coveragePct,receive.total.efficiencyPct],[2,1,1,66.7,33.3,33.3,75,null]);
 assert.equal(receive.rows.find(r=>r.side==='a'&&r.serveType==='Q').errors,1);
 assert.equal(receive.rows.find(r=>r.serveType==='H'&&r.receptionGrade==='++').setterRotation,3);
 assert.equal(receive.rows.find(r=>r.serveType==='unknown').receptionGrade,'unknown');
 const onlyUnknown=P.analyze(m,E,{skill:'receive',group:'receptionGrade',filters:{receptionGrade:'unknown'}});
 assert.equal(onlyUnknown.total.graded,0); assert.equal(onlyUnknown.total.positivePct,null);
 assert.equal(onlyUnknown.total.attempts,1);
});
test('legacy valid records remain usable and ambiguous terminal order does not create links or known outcomes',()=>{
 const m=set();m.events.push({type:'rally',id:'legacy',winner:'a',contacts:[
  c('a','a1','serve',{result:'point'}),c('b','b3','set',{setterCall:'X1'}),c('b','b4','attack',{attackCode:'A1',result:'error'})]});
 assert.equal(E.derive(m).rallies.length,1);
 const r=P.analyze({sets:[m]},E,{skill:'attack',group:['attackCode','setterCall']});
 assert.deepEqual([r.rows[0].attackCode,r.rows[0].setterCall,r.rows[0].ambiguous,r.rows[0].errors,r.rows[0].unknownOutcome,r.rows[0].efficiencyPct],['A1','unknown',1,0,1,null]);
 // No known setter rotation in a valid older ledger without role metadata.
 const old=E.newMatch({lineups:{a:lineup('a'),b:lineup('b')}});
 const older=E.appendRally(old,{id:'one',winner:'b',contacts:[c('b','b4','attack',{result:'point',quality:'++'})]});
 const unknown=P.analyze({sets:[older]},E,{skill:'attack',group:['attackCode','setterRotation','setterCall','receptionGrade']});
 assert.deepEqual([unknown.rows[0].attackCode,unknown.rows[0].setterRotation,unknown.rows[0].setterCall,unknown.rows[0].receptionGrade,unknown.total.efficiencyPct],['unknown','unknown','unknown','unknown',100]);
});
test('teams stay separate in a combined scope; known direct reception can be grouped without inventing a setter',()=>{
 let m=set();
 m=E.appendRally(m,{id:'home',winner:'b',contacts:[c('a','a1','serve',{serveType:'H',result:'inplay'}),c('b','b5','receive',{quality:'+'}),c('b','b4','attack',{attackCode:'A1',result:'point'})]});
 m=E.appendRally(m,{id:'away',winner:'a',contacts:[c('b','b2','serve',{serveType:'H',result:'inplay'}),c('a','a5','receive',{quality:'+'}),c('a','a4','attack',{attackCode:'A1',result:'point'})]});
 const r=P.analyze({sets:[m]},E,{skill:'attack',group:['attackCode','receptionGrade','setterCall']});
 assert.deepEqual(r.rows.map(x=>[x.side,x.attackCode,x.receptionGrade,x.setterCall,x.attempts,x.efficiencyPct]),[['a','A1','+','unknown',1,100],['b','A1','+','unknown',1,100]]);
 assert.equal(r.total.attempts,2);
 const byServe=P.analyze(fixture(),E,{skill:'serve',group:'serveType',filters:{serveType:'Q'}});
 assert.deepEqual([byServe.total.attempts,byServe.total.points,byServe.total.errors,byServe.total.efficiencyPct,byServe.total.pointPct,byServe.total.errorPct],[2,1,1,0,50,50]);
 const blank=P.analyze({sets:[]},E,{skill:'receive'});
 assert.equal(blank.total.attempts,0);assert.equal(blank.total.coveragePct,null);assert.deepEqual(blank.rows,[]);
});
test('CSV exports filtered rows, preserved identifiers, numeric efficiency and neutralized label formulas',()=>{
 const report=P.analyze(fixture(),E,{skill:'attack',group:['attackCode','playerId'],side:'b',set:1,filters:{attackCode:'A1'}});
 const csv=P.csv(report,{labelSide:()=>'=TEAM()',labelPlayer:()=>'+Danger;"quote"'});
 assert.equal(csv[0],'\uFEFF'); const lines=csv.slice(1).split('\r\n');
 assert.equal(lines.length,2); assert.match(lines[1],/"'=TEAM\(\)"/);assert.match(lines[1],/"'\+Danger;""quote"""/);
 assert.match(lines[1],/"A1"/); assert.match(lines[1],/"-33\.3"/);assert.doesNotMatch(lines[1],/"unknown"/);
 assert.throws(()=>P.analyze(fixture(),E,{skill:'attack',group:['serveType']}),/dimension/i);
 assert.throws(()=>P.analyze(fixture(),E,{skill:'set'}),/skill/i);
 assert.throws(()=>P.analyze(fixture(),E,{set:3}),/set/i);
 assert.throws(()=>P.analyze(fixture(),E,{filters:{unrecognized:'X'}}),/dimension/i);
});
