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

// A complete best-of-five: compare all state and analytics to the unmodified ledger.
const rs=JSON.parse(JSON.stringify(rosters));rs.b.push({id:'lb',role:'libero'});
current={match:M.startSet(M.newMatch({rosters:rs}),{lineups,firstServer:'a'}),draft:[]};history.clear();
const append=(fn)=>action({match:fn(current.match),draft:[]});
function roundTrip(steps){const expected=JSON.stringify(current),derived=JSON.stringify(M.statistics(current.match));for(let i=0;i<steps;i++)assert.ok(history.undo(current,apply));for(let i=0;i<steps;i++)assert.ok(history.redo(current,apply));assert.equal(JSON.stringify(current),expected);assert.equal(JSON.stringify(M.statistics(current.match)),derived)}
append(m=>M.appendLineupEvent(m,{type:'libero',side:'b',action:'enter',liberoId:'lb',replacedId:'b1',zone:'1'}));
append(m=>M.appendLineupEvent(m,{type:'substitution',side:'a',outId:'a1',inId:'a7'}));
append(m=>M.appendRally(m,{id:'opening-a',winner:'a'}));
append(m=>M.appendRally(m,{id:'side-out-b',winner:'b'}));
append(m=>M.appendRally(m,{id:'break-b',winner:'b'}));
roundTrip(5);
for(let set=0;set<5;set++){
 const winner=set%2===0?'a':'b',target=set===4?15:25;
 const st=E.derive(current.match.sets.at(-1));for(let n=st.score[winner];n<target;n++)append(m=>M.appendRally(m,{id:'set'+set+'-'+n,winner}));
 roundTrip(3);
 if(set<4){append(m=>M.startSet(m,{lineups,firstServer:set%2===0?'b':'a'}));roundTrip(2)}
}
assert.equal(M.derive(current.match).finished,true);assert.equal(M.derive(current.match).won.a,3);assert.equal(M.derive(current.match).won.b,2);
const reload=JSON.parse(JSON.stringify(current));assert.equal(JSON.stringify(M.statistics(reload.match)),JSON.stringify(M.statistics(current.match)));assert.ok(!createHistory().canUndo(reload));
console.log('Full five-set match: libero, replacement, side-out, break, transitions, multiple undo/redo and reload PASS');

const packed=JSON.parse(JSON.stringify(history.pack(current))),reloaded=JSON.parse(JSON.stringify(current)),restored=createHistory();
const validate=(s,anchor)=>{M.validateSnapshot(s.match);if(s.draft.length)E.validateDraft(s.match.sets.at(-1),s.draft);assert.equal(JSON.stringify(s.match.rosters),JSON.stringify(anchor.match.rosters))};
restored.restore(packed,reloaded,validate);assert.ok(restored.canUndo(reloaded));current=reloaded;assert.ok(restored.undo(current,apply));const undone=JSON.parse(JSON.stringify(current)),mid=JSON.parse(JSON.stringify(restored.pack(current))),again=createHistory();
again.restore(mid,undone,validate);current=undone;assert.ok(again.canRedo(current));assert.ok(again.redo(current,apply));assert.equal(JSON.stringify(current),JSON.stringify(reloaded));
assert.throws(()=>again.restore({...mid,cursor:999},undone,validate),/Invalid history format/);
assert.throws(()=>again.restore(mid,reloaded,validate),/History does not match/);
const invalid=JSON.parse(JSON.stringify(mid));invalid.states[0].matchIndex=999;assert.throws(()=>again.restore(invalid,undone,validate),/Invalid history state/);
const legacy=createHistory();legacy.restore(undefined,reloaded,validate);assert.ok(!legacy.canUndo(reloaded));
console.log('Durable history: reload, redo cursor, malformed payload and migration PASS');
