'use strict';
const assert=require('node:assert/strict'),test=require('node:test'),A=require('../video-alignment.js');
test('two anchors map and invert drift without rewriting timeline',()=>{
 const first={mark:5,video:6},second={mark:7,video:8.1},m=A.calibrate(first,second);
 assert.ok(Math.abs(m.scale-1.05)<1e-9);assert.ok(Math.abs(A.at(m,5)-6)<1e-9);assert.ok(Math.abs(A.at(m,7)-8.1)<1e-9);assert.ok(Math.abs(A.inverse(m,8.1)-7)<1e-9);
 assert.deepEqual(first,{mark:5,video:6});assert.deepEqual(second,{mark:7,video:8.1});
});
test('refuses reversed, non-finite, excessively short and implausible anchors',()=>{
 for(const b of [{mark:5,video:5},{mark:5.1,video:6.1},{mark:7,video:3},{mark:7,video:100},{mark:Infinity,video:8}])assert.throws(()=>A.calibrate({mark:5,video:6},b));
});
test('legacy offset remains readable and new drift records cannot be mistaken for old offsets',()=>{
 const scope='1'.repeat(64),media='2'.repeat(64),legacy={scope,media,offset:1.75};
 assert.deepEqual(A.fromRecord(legacy),{offset:1.75,scale:1});assert.equal(A.validRecord(legacy),true);
 const m=A.calibrate({mark:5,video:6},{mark:7,video:8.1}),row=A.record(scope,media,m);
 assert.equal(Object.hasOwn(row,'offset'),false);assert.equal(A.validRecord(row),true);assert.deepEqual(A.fromRecord(row),m);
 assert.equal(A.validRecord({...row,offset:1}),false);assert.equal(A.validRecord({...row,model:{offset:1,scale:0}}),false);
 assert.equal(A.validRecord({...row,model:{offset:null,scale:1}}),false);
});

test('explicit segments correct cuts and reject unmapped intervals without guessing',()=>{
 const m=A.segments([[0,6,0,6],[8,12,6,10],[14,20,12,18]]);
 assert.equal(A.at(m,5),5);assert.equal(A.at(m,9),7);assert.equal(A.inverse(m,7),9);
 assert.ok(Number.isNaN(A.at(m,7)));assert.ok(Number.isNaN(A.inverse(m,11)));
 assert.equal(A.inverse(m,6),8);assert.ok(Number.isNaN(A.at(m,6)));
 assert.deepEqual(A.clip(m,{start:8,end:10,videoTimeSec:9},18),{start:6,end:8,mark:7,limited:false});
 assert.throws(()=>A.clip(m,{start:5,end:9,videoTimeSec:9},18),/разрыв/);
 assert.throws(()=>A.clip(m,{start:6,end:8,videoTimeSec:7},18),/разрыв/);
 assert.throws(()=>A.clip(m,{start:10,end:12,videoTimeSec:11},9),/пределами/);
});
test('segment boundaries touching on the match timeline choose the later interval',()=>{
 const m=A.segments([[0,5,0,5],[5,10,7,12]]);
 assert.equal(A.at(m,5),7);assert.ok(Number.isNaN(A.inverse(m,6)));
 assert.deepEqual(A.clip(m,{start:4,end:5,videoTimeSec:4.5},12),{start:4,end:5,mark:4.5,limited:false});
});
test('segmented records round trip, reject overlaps, invalid scale and mixed versions',()=>{
 const rows=[[0,6,0,6],[8,12,6,10]],m=A.segments(rows),row=A.record('1'.repeat(64),'2'.repeat(64),m);
 assert.equal(A.validRecord(row),true);assert.deepEqual(A.fromRecord(row),m);assert.equal(A.validRecord({...row,offset:0}),false);
 rows[0][0]=99;assert.equal(m.segments[0][0],0);
 for(const x of [[],[[0,5,0,50]],[[0,5,0,5],[4,9,5,10]],[[0,5,0,5],[6,11,4,9]],[[0,5,0,5],[6,11,10,9]]])assert.throws(()=>A.segments(x));
});
test('legacy clip keeps safe duration clipping',()=>{
 assert.deepEqual(A.clip(A.model(1),{start:2,end:12,videoTimeSec:5},10),{start:3,end:10,mark:6,limited:true});
});

test('half-open cuts cannot assign two match instants to the same video instant',()=>{
 const m=A.segments([[0,6,0,6],[8,12,6,10]]);
 assert.ok(Number.isNaN(A.at(m,6)));assert.equal(A.inverse(m,6),8);assert.equal(A.at(m,8),6);
 assert.equal(A.stamp(m,5.999),5.999);assert.equal(A.stamp(m,6),8);
 assert.equal(A.stamp(A.model(1),0.5),null);assert.equal(A.stamp(A.model(1),1.234),0.23);
 assert.equal(A.stamp(A.segments([[0,5,0,5],[5,10,7,12]]),6),null);
});

test('two camera comparison matches the full interval and independent playback rates',()=>{
 const cue={start:5,end:7,videoTimeSec:6};
 const rows=[{alignment:A.model(1),duration:10},{alignment:A.model(0,1.05),duration:10}];
 const p=A.comparison(cue,rows);
 assert.equal(p.duration,2);assert.equal(p.spans[0].start,6);assert.equal(p.spans[0].end,8);
 assert.ok(Math.abs(p.spans[1].rate-1.05)<1e-8);
 assert.throws(()=>A.comparison(cue,[rows[0],{...rows[1],duration:6.5}]),/не полностью/);
 assert.throws(()=>A.comparison(cue,[rows[0],{alignment:A.segments([[0,5,0,5],[6,9,5,8]]),duration:10}]),/разрыв/);
});
