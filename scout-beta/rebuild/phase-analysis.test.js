const test=require('node:test'),assert=require('node:assert/strict');
const E=require('./engine.js'),{analyze}=require('./phase-analysis.js');
const sides=['a','b'],L=Object.fromEntries(sides.map(s=>[s,Object.fromEntries(Array.from({length:6},(_,i)=>[i+1,s.toUpperCase()+(i+1)]))]));
const start=firstServer=>E.newMatch({lineups:L,firstServer});
const add=(m,id,winner,contacts=[],reason)=>E.appendRally(m,{id,winner,contacts,reason});
const touch=(side,playerId,skill,rest={})=>({side,playerId,skill,...rest});
test('phase counts pre-rally own/opponent rotation, side-outs, breaks and penalties',()=>{
 let m=start('a');
 m=add(m,'r1','a');m=add(m,'r2','b');m=add(m,'r3','b');
 m=E.appendAnnotation(m,{side:'b',kind:'red'});m=add(m,'pen','a',[],'penalty');m=add(m,'r4','b');m=add(m,'r5','a');
 const x=analyze({sets:[m]},E);
 assert.deepEqual(x.total.serve,{opportunities:3,wins:1,pct:33.3});
 assert.deepEqual(x.total.receive,{opportunities:2,wins:1,pct:50});
 assert.equal(x.total.played,5);assert.equal(x.total.won,2);
 assert.equal(x.ownRotations.length,6);assert.equal(x.opponentRotations.length,6);
 assert.equal(x.ownRotations[0].serve.opportunities,2);
 assert.equal(x.opponentRotations[0].serve.opportunities,2);
 assert.equal(x.opponentRotations[1].receive.opportunities,1);
 assert.equal(x.opponentRotations[2].receive.wins,1);
 assert.equal(x.matchups.find(r=>r.ownRotation===2&&r.opponentRotation===2).serve.opportunities,1);
 assert.deepEqual(x.ownRotations[5].receive,{opportunities:0,wins:0,pct:null});
 const pair=analyze({sets:[m]},E,{ownRotation:2,opponentRotation:2});
 assert.equal(pair.total.serve.opportunities,1);assert.equal(pair.total.receive.opportunities,0);
 const b=analyze({sets:[m,start('b')]},E,{side:'b',set:1});
 assert.deepEqual(b.total.serve,{opportunities:2,wins:1,pct:50});
 assert.deepEqual(b.total.receive,{opportunities:3,wins:2,pct:66.7});
 assert.equal(analyze({sets:[m,start('b')]},E,{set:2}).total.played,0);
 assert.throws(()=>analyze({sets:[m]},E,{set:2}),/set/i);
});
test('block/defense preserve independent quality and result; no credit merely for winning',()=>{
 let m=start('a');
 m=add(m,'one','a',[touch('a','A2','Блок',{quality:'++',videoTimeSec:0})]);
 m=add(m,'two','a',[touch('a','A5','Защита',{quality:'+',videoTimeSec:4.25}),touch('a','A3','block',{result:'point'})]);
 const x=analyze({sets:[m]},E);
 const block=x.defenseByRotation.find(r=>r.skill==='block');
 assert.equal(block.rotation,1);assert.equal(block.total,2);assert.equal(block.graded,1);assert.equal(block.unknownQuality,1);
 assert.equal(block.qualities['++'],1);
 assert.deepEqual(block.outcomes,{point:1,error:0,inplay:0,unknown:1,ambiguous:0});
 assert.deepEqual(block.clips,[{set:1,rally:1,rallyId:'one',index:0,side:'a',playerId:'A2',skill:'block',videoTimeSec:0}]);
 const dig=x.defenseByPlayer.find(r=>r.skill==='dig'&&r.playerId==='A5');
 assert.equal(dig.qualities['+'],1);assert.equal(dig.outcomes.unknown,1);
 assert.deepEqual(dig.clips,[{set:1,rally:2,rallyId:'two',index:0,side:'a',playerId:'A5',skill:'dig',videoTimeSec:4.25}]);
});
test('legacy inconsistencies are explicit and unknown rotation is not R1',()=>{
 const contacts=[touch('a','A2','block',{result:'point',quality:'+'}),touch('a','A5','dig',{videoTimeSec:-1})];
 const base=E.derive(add(start('a'),'base','a')).rallies[0];
 const rally={...base,id:'legacy',contacts,before:{...base.before,rotation:{a:null,b:6}}};
 const x=analyze({sets:[{}]},{...E,derive:()=>({rallies:[rally]})});
 assert.equal(x.ownRotations.find(r=>r.ownRotation===null).serve.wins,1);
 assert.equal(x.ownRotations[0].serve.opportunities,0);
 for(const d of x.defenseByRotation){assert.equal(d.rotation,null);assert.equal(d.outcomes.ambiguous,1);assert.equal(d.outcomes.point,0);assert.deepEqual(d.clips,[])}
});

test('rotation 6 wraps to 1 without leaking another set or mutating input',()=>{
 let m=start('a');
 for(let i=0;i<14;i++)m=add(m,'alt-'+i,i%2===0?'b':'a');
 const input={sets:[m]},snapshot=JSON.stringify(input),x=analyze(input,E,{side:'a'});
 assert.equal(JSON.stringify(input),snapshot);
 assert.equal(x.total.receive.opportunities,7);assert.equal(x.total.receive.wins,7);
 assert.equal(x.total.serve.opportunities,7);assert.equal(x.total.serve.wins,0);
 assert.ok(x.ownRotations.every(r=>r.played>0));assert.ok(x.opponentRotations.every(r=>r.played>0));
 assert.equal(x.ownRotations[5].played,2);
 assert.equal(x.matchups.reduce((n,r)=>n+r.played,0),14);
 const edited=E.editRally(m,'alt-0',{winner:'a'});
 assert.equal(analyze({sets:[edited]},E).total.serve.wins,2);
});

test('phase video uses exactly one real recorded contact per rally, honors both rotation filters and excludes penalties',()=>{
 let m=start('a');
 m=add(m,'one','b',[touch('a','A1','serve',{videoTimeSec:2}),touch('b','B6','receive',{videoTimeSec:3})]);
 m=add(m,'two','a',[touch('a','A4','attack',{videoTimeSec:5,result:'point'})]);
 m=add(m,'no-video','a');
 const x=analyze({sets:[m]},E);
 assert.deepEqual(x.total.clips.serve.map(c=>[c.rallyId,c.index,c.videoTimeSec]),[['one',0,2]]);
 assert.deepEqual(x.total.clips.receive.map(c=>[c.rallyId,c.index,c.videoTimeSec]),[['two',0,5]]);
 assert.equal(x.opponentRotations[1].clips.receive.length,1);
 assert.equal(analyze({sets:[m]},E,{opponentRotation:1}).total.clips.receive.length,0);
 assert.equal(analyze({sets:[m]},E,{side:'b'}).total.clips.receive[0].side,'a');
});
