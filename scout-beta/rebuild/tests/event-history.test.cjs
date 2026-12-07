'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const root=path.resolve(__dirname,'..'),html=fs.readFileSync(path.join(root,'index.html'),'utf8'),window={};
vm.runInNewContext(html.match(/<script data-module="event-history">([\s\S]*?)<\/script>/)[1],{window});
const createHistory=window.ScoutEventHistory,E=require('../engine.js'),M=require('../match.js');
const lineups={a:{},b:{}},rosters={a:[],b:[]};
for(const side of ['a','b'])for(let n=1;n<=7;n++){const id=side+n;rosters[side].push({id,role:'field'});if(n<=6)lineups[side][n]=id}
let current={match:M.startSet(M.newMatch({rosters}),{lineups,firstServer:'a'}),draft:[]};
const initial=current,history=createHistory(32),apply=x=>{M.validateSnapshot(x.match);if(x.draft.length)E.validateDraft(x.match.sets.at(-1),x.draft);current=x;};
function action(next){const before=current;apply(next);history.record(before,next)}
const contact={side:'a',playerId:'a1',skill:'Подача',quality:'+',zone:null};
action({match:current.match,draft:[contact]});const touch=current;
action({match:M.appendRally(current.match,{id:'r1',winner:'a',contacts:current.draft}),draft:[]});const scored=current;
assert.equal(E.derive(current.match.sets[0]).score.a,1);
assert.ok(history.undo(current,apply));assert.equal(current,touch);assert.equal(current.draft.length,1);assert.equal(E.derive(current.match.sets[0]).score.a,0);
assert.ok(history.undo(current,apply));assert.equal(current,initial);
assert.ok(history.redo(current,apply));assert.equal(current,touch);
assert.throws(()=>history.redo(current,()=>{throw Error('Rejected write')}),/Rejected write/);assert.ok(history.canRedo(current));
assert.ok(history.redo(current,apply));assert.equal(current,scored);
let next=M.appendAnnotation(current.match,{side:'a',kind:'red',playerId:'a1'});next=M.appendRally(next,{id:'red1',winner:'b',reason:'penalty'});
action({match:next,draft:[]});const penalty=current;
assert.equal(E.derive(current.match.sets[0]).score.b,1);assert.ok(history.undo(current,apply));assert.equal(current,scored);
assert.ok(history.redo(current,apply));assert.equal(current,penalty);
assert.ok(history.undo(current,apply));
action({match:M.appendRally(current.match,{id:'r2',winner:'a'}),draft:[]});assert.ok(!history.canRedo(current));
history.clear();assert.ok(!history.canUndo(current));assert.ok(!history.canRedo(current));
const bounded=createHistory(1);bounded.record(initial,touch);bounded.record(touch,scored);assert.ok(bounded.undo(scored,apply));assert.ok(!bounded.canUndo(current));assert.ok(!bounded.canRedo(initial));
console.log('Event history: scoring, draft, atomic penalty, rejected write, branching, isolation, limit PASS');
