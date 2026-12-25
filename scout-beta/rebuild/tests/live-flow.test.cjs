'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const E=require('../engine.js'),F=require('../live-flow.js');
const lineup=side=>Object.fromEntries([1,2,3,4,5,6].map(z=>[z,side+z]));
const courts={a:lineup('a'),b:lineup('b')},state={courts,serving:'a',setters:{a:'a3',b:'b3'}};
const set=()=>E.newMatch({lineups:courts});
const save=res=>E.derive(E.appendRally(set(),{id:'p',...res}));
const go=(draft,quality,id,time=0)=>{
 const pick=F.suggest(state,draft);
 if(id)pick.playerId=id;
 return F.grade(state,draft,pick,quality,time);
};
test('6 taps with a setter, 4 contacts, one side-out and the correct scorer',()=>{
 const s=go([],'+'),r=go(s.contacts,'++','b6'),p=go(r.contacts,'+'),a=go(p.contacts,'++','b4');
 const result=save(a);assert.deepEqual(result.score,{a:0,b:1});assert.equal(result.serving,'b');
 assert.deepEqual(a.contacts.map(c=>c.playerId),['a1','b6','b3','b4']);
 assert.equal(a.contacts[3].result,'point');assert.equal(a.contacts[0].videoTimeSec,0);
 assert.equal(p.contacts.length,3);assert.equal(F.suggest({...state,courts:result.lineups,serving:'b'},[]).playerId,'b2');
});
test('no invented setter after first touch or when unavailable',()=>{
 const s=go([],'+'),r=go(s.contacts,'+','b3');
 assert.equal(F.suggest(state,r.contacts).playerId,null);
 assert.equal(F.suggest({...state,setters:{}},go(s.contacts,'+','b6').contacts).playerId,null);
 assert.equal(F.suggest(state,[{skill:'dig',side:'a',playerId:'a5'}]).playerId,'a3');
});
test('ace in either order, unknown receiver, fault and video timing',()=>{
 assert.equal(go([],'++').awaitReceiver,true);
 const pair=F.ace(state,'b5',18,19);assert.equal(save(pair).score.a,1);
 assert.deepEqual(pair.contacts.map(c=>[c.quality,c.result,c.videoTimeSec]),[['++','point',18],['=',undefined,19]]);
 assert.equal(save(F.ace(state,null)).rallies[0].contacts.length,1);
 assert.throws(()=>F.ace(state,'a5'));assert.equal(save(go([],'=')).score.b,1);
 const first=go([],'+',null,12);first.contacts[0].serveType='H';
 const rec=go(first.contacts,'=','b5',13);
 assert.equal(rec.contacts[0].serveType,'H');assert.equal(first.contacts[0].quality,'+');
 assert.equal(save(rec).score.a,1);assert.deepEqual(rec.contacts.map(c=>c.videoTimeSec),[12,13]);
});
test('a live attack can be blocked and back row cannot block',()=>{
 const attack=F.grade(state,[],{side:'a',skill:'Атака',playerId:'a4'},'+');
 assert.equal(F.suggest(state,attack.contacts).skill,'Защита');
 assert.throws(()=>F.grade(state,attack.contacts,{side:'b',skill:'Блок',playerId:'b1'},'++'));
 const block=F.grade(state,attack.contacts,{side:'b',skill:'Блок',playerId:'b2'},'++');
 assert.deepEqual(E.contactOutcomes(block.contacts),['blocked','point']);assert.equal(save(block).score.b,1);
 assert.equal(save(go(attack.contacts,'=','b5')).score.a,1);
 assert.throws(()=>go(block.contacts,'+','a2'));
});
test('classic fast completion respects an explicit result, a different winner and nonterminal grades',()=>{
 const draft=[{side:'a',playerId:'a2',quality:'++',skill:'Атака'}];
 assert.equal(F.confirmed(draft,'a')[0].result,'point');assert.equal(draft[0].result,undefined);
 assert.equal(F.confirmed(draft,'b'),draft);
 for(const partial of [{quality:'+'},{skill:'Передача'},{result:'inplay'},{result:'error'}]){
  const d=[{...draft[0],...partial}];assert.equal(F.confirmed(d,'a'),d);
 }
});
