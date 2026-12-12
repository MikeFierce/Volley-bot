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
