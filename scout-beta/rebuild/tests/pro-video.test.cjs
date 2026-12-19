'use strict';
const assert=require('node:assert/strict'),test=require('node:test');
const V=require('../pro-video.js'),A=require('../video-alignment.js'),E=require('../engine.js'),M=require('../match.js'),Q=require('../event-search.js');
require('../video-render.js');const R=globalThis.ScoutVideoRender;
const row=(index,time,extra={})=>({set:1,rally:1,rallyId:'r1',index,side:'a',playerId:'a4',skill:'Атака',attackCode:'Q7',setterCall:'',evaluation:'#',quality:'++',videoTimeSec:time,...extra});
const ready={alignment:A.model(),duration:86400};
const close=(actual,expected)=>assert.ok(Math.abs(actual-expected)<1e-8,`${actual} != ${expected}`);
const assertRenderCompatible=plan=>{const render=R.plan(plan.clips);close(render.total,plan.total);};

test('native row enrichment retains ledger identity, actual metadata and legacy missing values',()=>{
 const rosters={a:[],b:[]},lineups={a:{},b:{}};
 for(const side of ['a','b'])for(let i=1;i<=6;i++){const id=side+i;rosters[side].push({id,role:'field'});lineups[side][i]=id;}
 let m=M.startSet(M.newMatch({rosters}),{lineups,firstServer:'a'});
 m=M.appendRally(m,{id:'rich',winner:'b',contacts:[{side:'a',playerId:'a1',skill:'serve',quality:'+',serveType:'H'},{side:'b',playerId:'b6',skill:'Приём',quality:'++'},{side:'b',playerId:'b3',skill:'set',quality:'+',setterCall:'X1',videoTimeSec:8},{side:'b',playerId:'b4',skill:'attack',quality:'++',result:'point',attackCode:'Q7',videoTimeSec:10.25}]});
 const before=JSON.stringify(m),rows=V.rows(m,E),old=Q.rows(m,E);
 assert.equal(rows.length,4);for(let i=0;i<rows.length;i++)for(const key of ['set','rally','rallyId','index','side','playerId','skill','quality','videoTimeSec','score','result'])assert.equal(rows[i][key],old[i][key]);
 assert.equal(rows[0].serveType,'H');assert.equal(rows[1].attackCode,'');assert.equal(rows[1].videoTimeSec,null);assert.equal(rows[2].setterCall,'X1');assert.equal(rows[3].attackCode,'Q7');assert.equal(rows[3].evaluation,'#');
 const result=V.build(rows,{...ready,filters:{skill:'attack',side:'b',attackCode:'Q7',evaluation:'++',set:'1'}});
 assert.equal(result.matched,1);assert.equal(result.cues[0].rallyId,'rich');assert.equal(result.cues[0].index,3);assert.equal(result.cues[0].skill,'Атака');assert.equal(result.cues[0].videoTimeSec,10.25);
 assert.equal(JSON.stringify(m),before);
});

test('exact contact-level filters never attribute a setter call to an attacking player',()=>{
 const rows=[row(0,20),row(1,21,{skill:'Передача',attackCode:'',setterCall:'X1',evaluation:'+',quality:'+'}),row(2,22,{attackCode:'Q70'}),row(3,60,{side:'b',set:2})];
 assert.equal(V.build(rows,{...ready,filters:{attackCode:'Q7',set:1}}).matched,1);
 assert.equal(V.build(rows,{...ready,filters:{setterCall:'X1'}}).matched,1);
 assert.equal(V.build(rows,{...ready,filters:{attackCode:'Q7',setterCall:'X1'}}).matched,0);
 assert.equal(V.build(rows,{...ready,filters:{skill:'Атака',evaluation:'#',side:'b'}}).matched,1);
 assert.equal(V.build(rows,{...ready,filters:{attackCode:'missing'}}).matched,0);
});

test('fractional calibration uses the original mark and separately reports both timebases',()=>{
 const original=[row(0,12.25)],before=JSON.stringify(original),alignment=A.model(2.4,1.05),plan=V.build(original,{alignment,duration:100,before:2,after:4});
 assert.equal(plan.cues[0].start,10.25);assert.equal(plan.cues[0].end,16.25);
 assert.equal(plan.cues[0].defaultStart,10.25);assert.equal(plan.cues[0].defaultEnd,16.25);assert.equal(plan.clips[0].matchStart,10.25);assert.equal(plan.clips[0].matchEnd,16.25);
 close(plan.clips[0].start,A.at(alignment,10.25));close(plan.clips[0].end,A.at(alignment,16.25));close(plan.clips[0].mark,A.at(alignment,12.25));close(plan.total,6.3);
 assert.equal(plan.alignmentKnown,true);assert.equal(plan.durationKnown,true);assert.equal(plan.ready,true);assert.equal(JSON.stringify(original),before);assertRenderCompatible(plan);
});

test('unknown mapping or footage duration is not replaced with identity calibration or a guessed duration',()=>{
 const plan=V.build([row(0,12.25),row(1,null)]);
 assert.equal(plan.alignmentKnown,false);assert.equal(plan.durationKnown,false);assert.equal(plan.ready,false);assert.equal(plan.total,null);assert.deepEqual(plan.clips,[]);assert.equal(plan.cues[0].start,9.25);assert.equal(plan.missingTime,1);
 const aligned=V.build([row(0,12.25)],{alignment:A.model(10)});
 assert.equal(aligned.alignmentKnown,true);assert.equal(aligned.durationKnown,false);assert.equal(aligned.ready,false);assert.equal(aligned.clips[0].start,19.25);
 assert.equal(aligned.clips[0].end,27.25);
});

test('timestamps in gaps, outside the source, or too short cannot be turned into clips',()=>{
 const model=A.segments([[0,10,0,10],[15,25,10,20],[30,40,25,35]]),rows=[row(0,8),row(1,12),row(2,15),row(3,22),row(4,40),row(5,86401),row(6,'5'),row(7,null)];
 const plan=V.build(rows,{alignment:model,duration:15,before:3,after:5});
 assert.equal(plan.matched,8);assert.equal(plan.missingTime,2);assert.equal(plan.unmatchedTime,4);assert.equal(plan.clips.length,2);assert.equal(plan.limited,2);
 assert.deepEqual(plan.clips.map(c=>[c.start,c.end,c.mark,c.limited]),[[5,10,8,true],[10,15,10,true]]);
 assert.deepEqual(plan.cues.map(c=>[c.start,c.end,c.videoTimeSec]),[[5,10,8],[15,20,15]]);
 assertRenderCompatible(plan);
 const tiny=V.build([row(0,9.99)],{alignment:A.model(),duration:10,before:0,after:3});assert.equal(tiny.unmatchedTime,1);assert.equal(tiny.clips.length,0);
});

test('deduplicates identity and merges actual overlapping but never merely touching footage',()=>{
 const a=row(0,10),b=row(1,12),c=row(2,16),d=row(3,16,{set:2,rallyId:'r3'}),plan=V.build([c,a,a,b,d],{...ready,before:1,after:3});
 assert.equal(plan.matched,5);assert.equal(plan.duplicate,1);assert.equal(plan.covered,4);assert.equal(plan.merged,1);
 assert.deepEqual(plan.cues.map(c=>[c.start,c.end,c.index,c.set]),[[9,15,0,1],[15,19,2,1],[15,19,3,2]]);
 assert.deepEqual(plan.clips[0].contacts.map(c=>c.index),[0,1]);assertRenderCompatible(plan);
 const separate=V.build([a,b],{...ready,merge:false,before:1,after:3});assert.equal(separate.clips.length,2);assert.equal(separate.merged,0);
});

test('render limits are enforced on calibrated durations without silently shortening or discarding contacts',()=>{
 const many=Array.from({length:35},(_,i)=>row(i,10+10*i));
 let plan=V.build(many,{...ready,before:0,after:1});
 assert.equal(plan.clips.length,30);assert.equal(plan.rejectedByLimit,5);assert.equal(plan.overLimit,true);assert.equal(plan.total,30);assertRenderCompatible(plan);
 plan=V.build(many,{...ready,alignment:A.model(0,1.1),before:0,after:10,merge:false});
 assert.equal(plan.clips.length,16);assert.equal(plan.rejectedByLimit,19);close(plan.total,176);assertRenderCompatible(plan);
 const oversized=V.build(Array.from({length:28},(_,i)=>row(i,10+9*i)),{...ready,before:3,after:7});
 assert.equal(oversized.clips.length,0);assert.equal(oversized.rejectedByLimit,28);assert.equal(oversized.overLimit,true);assert.equal(oversized.total,0);
});

test('rejects invalid roll, alignment, duration and limit parameters without coercion',()=>{
 for(const config of [{before:-1},{before:31},{after:0},{after:61},{before:'3'},{after:Infinity},{alignment:{offset:0,scale:0}},{alignment:{segments:[]}},{duration:0},{duration:Infinity},{maxClips:31},{maxSeconds:181},{merge:'yes'}])assert.throws(()=>V.build([row(0,3)],config));
});

test('the existing playlist recalculates the same video spans after roll limiting and merging',()=>{
 const configs=[{alignment:A.model(-5.3,.96),duration:16.5},{alignment:A.segments([[5,20,0,14.4],[20,35,18,33]]),duration:24.27}];
 const times=[5.7,6.1,10.43,18.3,18.9,19.5,20,23,24.5,26.269,32.9];
 for(const c of configs){
  const plan=V.build(times.map((t,i)=>row(i,t)),{...c,before:3.75,after:3.5});
  for(const [i,cue] of plan.cues.entries()){
   const source=A.clip(c.alignment,cue,c.duration),span=plan.clips[i];
   close(source.start,span.start);close(source.end,span.end);close(source.mark,span.mark);
  }
  assertRenderCompatible(plan);
 }
});

test('conflicting duplicate identity is not arbitrarily reassigned to a different timestamp',()=>{
 const plan=V.build([row(0,20),row(0,25),row(1,30)],ready);
 assert.equal(plan.uniqueMatched,2);assert.equal(plan.duplicate,1);assert.equal(plan.unmatchedTime,1);assert.equal(plan.unmatchedTimeReasons.conflict,1);assert.equal(plan.covered,1);assert.equal(plan.cues[0].index,1);
});
