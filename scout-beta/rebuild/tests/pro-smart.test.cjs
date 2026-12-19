'use strict';
const assert=require('node:assert/strict'),C=require('../coding.js'),E=require('../engine.js');
const rosters={a:[],b:[]},courts={a:{},b:{}};
for(const side of ['a','b'])for(let i=1;i<=7;i++){const id=side.toUpperCase()+'-'+i;rosters[side].push({id,number:String(i),role:'field'});if(i<=6)courts[side][i]=id}
const set=E.newMatch({lineups:courts,rosters}),smart=(text,profile)=>C.parseSmart(text,rosters,courts,profile);
const snapshot=JSON.stringify({rosters,courts});
// Omitted next skill is inferable only from a named player, team, grade, and the previous contact.
const rally=smart(' A01S+ b6# b3+ b4#@5 ');
assert.deepEqual(rally.contacts.map(c=>[c.playerId,c.skill,c.quality,c.result]),[['A-1','Подача','+',undefined],['B-6','Приём','++',undefined],['B-3','Передача','+',undefined],['B-4','Атака','++','point']]);
assert.equal(rally.contacts[3].zone,'5');assert.equal(rally.winner,'b');assert.equal(rally.inferred,true);
assert.equal(E.derive(E.appendRally(set,{id:'smart-rally',winner:rally.winner,contacts:rally.contacts})).score.b,1);
assert.equal(smart('b6+', {previousContact:rally.contacts[0]}).contacts[0].skill,'Приём');
assert.equal(smart('b6+', {previousContact:{side:'a',skill:'serve'}}).contacts[0].skill,'Приём');
assert.throws(()=>smart('b6+'),/явно|однозначн/);
for(const input of ['a1s+ a2+','a1s+ b2+ a3+','a1s+ b2+ b3+ a4+','a2d+ a3+','b4a+:i a2+','a1s+ b+','a1s+ b2','a1s+ 2+'])assert.throws(()=>smart(input),/Код/);
assert.throws(()=>smart('a1s+ b7+'),/не на площадке/);
assert.throws(()=>smart('b8r+'),/однозначно/);
assert.throws(()=>C.parseSmart('a1s+', {a:[{id:'one',number:'1'},{id:'two',number:'01'}]}, {a:{1:'one'}}),/однозначно/);
assert.equal(C.parseSmart('a1s+', {a:[{id:'A1'}]}, {a:{1:'A1'}}).contacts[0].playerId,'A1');
// Terminals are recorded as outcomes, not fabricated for neutral grades or other skills.
for(const skill of ['s','a','b']){
 assert.equal(smart('a1'+skill+'#').contacts[0].result,'point');
 assert.equal(smart('a1'+skill+'=').winner,'b');
 assert.equal(smart('a1'+skill+'+').winner,null);
 assert.equal(smart('a1'+skill+'#:i').contacts[0].result,'inplay');
 assert.equal(smart('a1'+skill+'#:e').winner,'b');
}
for(const skill of ['r','p','d'])assert.equal(smart('a1'+skill+'#').contacts[0].result,undefined);
const ace=smart('a1s# b2=');assert.equal(ace.winner,'a');assert.ok(E.appendRally(set,{id:'ace',winner:ace.winner,contacts:ace.contacts}));
const contradiction=smart('a1s# >b');assert.equal(contradiction.inferred,false);assert.equal(contradiction.winner,'b');assert.throws(()=>E.appendRally(set,{id:'contradiction',winner:contradiction.winner,contacts:contradiction.contacts}),/conflicts/);
const early=smart('a1s# b2+');assert.throws(()=>E.appendRally(set,{id:'early',winner:early.winner,contacts:early.contacts}),/Contact after terminal/);
const multiple=smart('a1s# b3a# >a');assert.throws(()=>E.appendRally(set,{id:'multiple',winner:multiple.winner,contacts:multiple.contacts}),/Multiple terminal/);
assert.deepEqual(smart(' >A '),{contacts:[],winner:'a',inferred:false});
// Aliases are opt-in, normalized without altering legacy grammar or leaking to other calls.
const profile={skillAliases:{H:'S',hit:'a'},gradeAliases:{G:'#',weak:'-'},terminalGrades:{s:{'#':null},a:{'+':'point'}}};
const originalProfile=JSON.stringify(profile),normalized=C.normalizeProfile(profile);
assert.equal(normalized.skillAliases.h,'s');assert.equal(normalized.gradeAliases.g,'#');assert.equal(normalized.terminalGrades.s['#'],null);
assert.equal(smart('a1HG',profile).winner,null);
assert.equal(smart('a4hit+',profile).winner,'a');
assert.equal(smart('a4hit+:i',profile).winner,null);
assert.equal(smart('a1s+ b2weak',profile).contacts[1].quality,'-');
assert.equal(smart('A01S+ B6G B3+ B4HITG',normalized).winner,'b');
assert.equal(JSON.stringify(profile),originalProfile);assert.deepEqual(C.normalizeProfile(normalized),normalized);
assert.equal(smart('a1sG',{gradeAliases:{G:'++'}}).winner,'a');
assert.throws(()=>smart('a1hg'),/Код/);
assert.equal(C.parse('a1s#',rosters,courts).winner,null);
assert.throws(()=>C.parse('a1hg',rosters,courts),/формат/);
assert.throws(()=>C.parse('a1s+ b2+',rosters,courts),/формат/);
for(const invalid of [{skillAliases:{s:'a'}},{gradeAliases:{'#':'='}},{skillAliases:{H:'s',h:'a'}},{skillAliases:{h:'not-a-skill'}},{gradeAliases:{g:'not-a-grade'}},{skillAliases:[]},{gradeAliases:{'@':'#'}},{terminalGrades:{r:{'#':'point'}}},{terminalGrades:{a:{'?':'point'}}},{terminalGrades:{s:{'#':'win'}}}])assert.throws(()=>C.normalizeProfile(invalid),/Профиль/);
assert.throws(()=>smart('a1sg', {skillAliases:{s:'s'},gradeAliases:{sg:'#',g:'+'}}),/однозначн/);
// Optional explicit metadata do not change the zone or declared outcome; case is canonicalized.
const rich=smart('a1s+@6:i~st=h~z=1~sub=c b6+ b3+~sc=x1 b4#@5~ac=q7~z=2~sub=d');
assert.deepEqual(rich.contacts[0],{side:'a',playerId:'A-1',skill:'Подача',quality:'+',zone:'6',result:'inplay',serveType:'H',startZone:'1',endSubzone:'C'});
assert.equal(rich.contacts[2].setterCall,'X1');assert.equal(rich.contacts[3].attackCode,'Q7');assert.equal(rich.contacts[3].endSubzone,'D');
assert.deepEqual(E.derive(E.appendRally(set,{id:'rich',winner:rich.winner,contacts:rich.contacts})).rallies[0].contacts,rich.contacts);
for(const type of ['H','M','Q','T'])assert.equal(smart('a1s+~st='+type).contacts[0].serveType,type);
for(const input of ['a1s+~st=X','a1s+~st=HH','a1s+~z=0','a1s+~sub=E','a1s+~sub=A','a1s+~z=1~z=2','a1s+~foo=Q1','a1s+~ac=Q1','a1s+~sc=X1','a4a+~st=H','a4a+~ac=X','a4a+~ac=XYZ','a3p+~sc=X-','a1s+~z=1@6','a1s+~z=1~'])assert.throws(()=>smart(input),/Код/);
assert.throws(()=>C.parse('a1s+~st=H',rosters,courts),/формат/);
assert.equal(smart('a1d+ '.repeat(64)+'>a').contacts.length,64);
assert.throws(()=>smart('a1s+ '.repeat(65)),/64/);
assert.throws(()=>smart(' '.repeat(2049)),/2048/);
assert.throws(()=>smart(''),/Введите/);
assert.throws(()=>smart('a1s+ >a b2+'),/в конце/);
assert.equal(JSON.stringify({rosters,courts}),snapshot);
console.log('PASS smart-code inference, original aliases, explicit metadata, terminal contracts and independent legacy parser');
