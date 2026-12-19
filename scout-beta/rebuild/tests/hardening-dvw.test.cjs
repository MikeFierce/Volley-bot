'use strict';
/* Release hardening: DVW export of complete real-world matches and lossless native re-import. */
const test=require('node:test'),assert=require('node:assert/strict');
const M=require('../match.js'),E=require('../engine.js'),W=require('../dvw-write.js'),A=require('../dvw-analysis.js');
const {realisticMatch}=require('./realistic-match.cjs');
const names={a:'Рубеж',b:'Гости'},opts={teamNames:names,date:'2026-12-19',time:'18:30:00'},bytes=s=>new TextEncoder().encode(s);
const skillName={serve:'Подача',receive:'Приём',set:'Передача',attack:'Атака',block:'Блок',dig:'Защита'};
const terminal=new Set(['Подача','Атака','Блок']);
function signature(match){
 return match.sets.map(set=>{const st=E.derive(set);return {
  server:set.initial.firstServer,lineups:set.initial.lineups,score:st.score,
  subs:set.events.filter(e=>e.type==='substitution').map(e=>[e.side,e.outId,e.inId]),
  timeouts:set.events.filter(e=>e.kind==='timeout').map(e=>e.side),
  rallies:st.rallies.map(r=>[r.winner,r.before.onCourt,r.before.setterRotation,r.contacts.map(c=>{const skill=skillName[c.skill]||c.skill;return [c.side,c.playerId,skill,c.quality,c.result??(terminal.has(skill)?'inplay':null),c.zone??null,c.attackType??null,c.videoTimeSec??null]})])
 }});
}
const scout=text=>{const lines=text.split('\r\n');return lines.slice(lines.indexOf('[3SCOUT]')+1).filter(Boolean).map(l=>l.split(';'))};
test('a realistic match with Liberos, substitutions, timeouts and 5-1/4-2/6-2 exports completely',()=>{
 const match=realisticMatch({seed:7}),report=W.writeWithReport(match,opts);
 assert.equal(report.text,W.writeWithReport(match,opts).text,'deterministic');
 assert.deepEqual(report.omitted.map(x=>x.key),['junction']);
 const rows=scout(report.text),codes=rows.map(r=>r[0]);
 const subs=match.sets.flatMap(s=>s.events.filter(e=>e.type==='substitution'));
 assert.equal(codes.filter(c=>/^[*a]c\d\d:\d\d$/.test(c)).length,subs.length);
 assert.equal(codes.filter(c=>/^[*a]T$/.test(c)).length,match.sets.flatMap(s=>s.events.filter(e=>e.kind==='timeout')).length);
 const contacts=match.sets.reduce((n,s)=>n+s.events.reduce((k,e)=>k+(e.contacts?.length||0),0),0);
 assert.equal(codes.filter(c=>/^[*a]\d\d[SREABD]/.test(c)).length,contacts);
 // ace + reception error, blocked attack followed by block point, end zones, attack subtype, blockers
 const ace=codes.findIndex(c=>/^[*a]\d\dS~#/.test(c)&&/^[*a]\d\dR~=/.test(codes[codes.indexOf(c)+1]||''));assert.ok(ace>=0);
 const stuffed=codes.findIndex(c=>/^[*a]\d\dA~\//.test(c));assert.ok(stuffed>=0);assert.match(codes[stuffed+1],/^[*a]\d\dB~#/);assert.match(codes[stuffed],/1$/);
 assert.ok(codes.some(c=>/^[*a]\d\dS~[+\-!\/]~~~~[1-9]$/.test(c)));
 assert.ok(codes.some(c=>/^[*a]\d\dA~.~~~~.~[HPT]/.test(c)));
 // video time in seconds, setter zones in both columns, Libero visible in the player columns
 assert.ok(rows.some(r=>/^[*a]\d\d[SREABD]/.test(r[0])&&/^\d+$/.test(r[12])));
 assert.ok(rows.some(r=>r[9]&&r[10]));
 assert.ok(rows.some(r=>r.slice(14,26).includes('12')));
 // 4-2 announces the front setter, 6-2 the back setter
 const set2=rows.filter(r=>r[8]==='2'&&/^[*a]\d\d[SREABD]/.test(r[0]));
 assert.ok(set2.every(r=>!r[9]||['2','3','4'].includes(r[9])));assert.ok(set2.every(r=>!r[10]||['1','5','6'].includes(r[10])));assert.ok(set2.filter(r=>r[9]&&r[10]).length>set2.length/2);
 // set summary partial scores and '*' for players who entered a set
 const lines=report.text.split('\r\n'),setRows=lines.slice(lines.indexOf('[3SET]')+1,lines.indexOf('[3PLAYERS-H]'));
 assert.match(setRows[0],/^True;\d+-\d+;\d+-\d+;\d+-\d+;25-\d+;;$/);
 assert.ok(lines.some(l=>/^0;8;\d+;(?:[1-6*]?;){5}/.test(l)&&l.split(';').slice(3,8).includes('*')));
 // the conservative analyzer reads the same rallies and set scores
 const summary=A.build(bytes(report.text));
 assert.deepEqual(summary.scores.map(s=>s.score),M.derive(match).sets.map(s=>[s.score.a,s.score.b]));
 assert.equal(summary.contacts.length,contacts);
});
test('native re-import restores contacts, outcomes, zones, video, substitutions, timeouts and Libero court',async()=>{
 for(const seed of [7,11,23,42]){
  const match=realisticMatch({seed,junctions:false}),text=W.write(match,opts);
  const restored=await A.toMatch(bytes(text));
  assert.deepEqual(restored.teamNames,names);
  assert.deepEqual(signature(restored),signature(match),'seed '+seed);
  assert.equal(W.write(restored,opts),text,'canonical bytes, seed '+seed);
  assert.match(restored.sourceDvwSha256,/^[0-9a-f]{64}$/);
  assert.deepEqual(restored.sets.map(s=>s.initial.systems),[{a:'5-1',b:'5-1'},{a:'4-2',b:'6-2'},{a:'5-1',b:'4-2'}]);
 }
});
test('re-import refuses tampered or lossy files instead of guessing',async()=>{
 const text=W.write(realisticMatch({seed:7,junctions:false}),opts);
 const sub=scout(text).find(r=>/^[*a]c\d\d:\d\d$/.test(r[0]))[0];
 await assert.rejects(()=>A.toMatch(bytes(text.replace(sub+';',sub.slice(0,-2)+'99;'))),{code:'DVW_NATIVE_UNSUPPORTED'});
 const lib=scout(text).find(r=>/^[*a]\d\dS/.test(r[0])&&r.slice(14,26).includes('12'));
 const moved=lib.map((v,i)=>i>=14&&i<26&&v==='12'?'99':v).join(';');
 await assert.rejects(()=>A.toMatch(bytes(text.replace(lib.join(';'),moved))),{code:'DVW_NATIVE_UNSUPPORTED'});
 // Zone junctions are reported as omitted on export and come back as their first zone.
 const lossy=W.writeWithReport(realisticMatch({seed:7,junctions:true}),opts);
 assert.deepEqual(lossy.omitted.map(x=>x.key),['junction']);
});
test('journal items without a DVW equivalent are reported, penalty points export as points',()=>{
 let match=realisticMatch({seed:11});
 const set=match.sets[0],rally=set.events.find(e=>e.type==='rally'&&e.contacts.length>3);
 const contact=rally.contacts.find(c=>['Передача','set'].includes(c.skill));
 if(contact)contact.passType='быстро';
 rally.contacts[0].origin={x:0.2,y:0.8};
 set.events.splice(5,0,{type:'annotation',id:'card-1',kind:'yellow',side:'a',playerId:null,note:'предупреждение'});
 M.validateSnapshot(match);
 const report=W.writeWithReport(match,opts),keys=report.omitted.map(x=>x.key).sort();
 assert.ok(keys.includes('annotation'));assert.ok(keys.includes('origin'));if(contact)assert.ok(keys.includes('passType'));
 assert.ok(report.omitted.every(x=>x.count>0&&typeof x.label==='string'));
 // A red card gives the opponent a penalty point: exported as a point without contacts.
 const {fixture}=require('./dvw-fixture.cjs'),f=fixture(),events=f.sets[0].events;
 events.pop();events.unshift({type:'annotation',id:'red-1',kind:'red',side:'b',playerId:null,note:''},{type:'rally',id:'pen-1',winner:'a',contacts:[],reason:'penalty'});
 M.validateSnapshot(f);
 const pen=W.writeWithReport(f,{teamNames:names});
 assert.deepEqual(pen.omitted.map(x=>x.key),['annotation']);
 const rows=scout(pen.text).map(r=>r[0]);
 assert.equal(rows[rows.findIndex(c=>/^[*a]\d\dS/.test(c))-1],'*p01:00');
});
test('DVW export still refuses unfinished or technical results',()=>{
 const match=realisticMatch({seed:7});match.sets.pop();
 assert.throws(()=>W.write(match,opts),/незавершён/);
});

test('native P4 exports remain editable and validate their original canonical bytes',async()=>{
 const old=require('../dvw-legacy-p4.js'),{fixture}=require('./dvw-fixture.cjs');
 for(const decisive of [false,true]){const source=fixture(decisive),raw=old.write(source,opts),restored=await A.toMatch(bytes(raw));assert.match(raw,/GENERATOR-REL: P4/);assert.equal(old.write(restored,opts),raw);assert.deepEqual(M.derive(restored).sets.map(x=>x.score),M.derive(source).sets.map(x=>x.score));await assert.rejects(()=>A.toMatch(bytes(raw.replace('GENERATOR-REL: P4','GENERATOR-REL: P4\r\nUPSTREAM: keep'))),{code:'DVW_NATIVE_UNSUPPORTED'});}
});
test('triple-block identities roundtrip; double-block ambiguity is disclosed and not guessed',async()=>{
 const match=realisticMatch({seed:7,junctions:false}),set=match.sets[0],r=E.derive(set).rallies.find(x=>x.contacts.some(c=>['block','Блок'].includes(c.skill)&&c.result==='point'));
 const c=set.events.find(e=>e.id===r.id).contacts.find(c=>['block','Блок'].includes(c.skill)&&c.result==='point');c.blockPartners=['2','3','4'].map(z=>r.before.onCourt[c.side][z]).filter(x=>x!==c.playerId);
 const full=W.writeWithReport(match,opts),restored=await A.toMatch(bytes(full.text));assert.equal(W.write(restored,opts),full.text);assert.equal(restored.sets[0].events.flatMap(e=>e.contacts||[]).filter(x=>x.blockPartners?.length===2).length,1);
 c.blockPartners.pop();const partial=W.writeWithReport(match,opts);assert.ok(partial.omitted.some(x=>x.key==='blockPartners'));const native=await A.toMatch(bytes(partial.text));const block=native.sets[0].events.flatMap(e=>e.contacts||[]).find(x=>x.blockCount===2);assert.ok(block);assert.equal(block.blockPartners,undefined);assert.equal(W.write(native,opts),partial.text);for(const side of ['a','b'])assert.deepEqual(E.statistics(native.sets[0]).teams[side].blockGroups,E.statistics(set).teams[side].blockGroups);assert.equal(Object.values(E.statistics(native.sets[0]).players).reduce((n,p)=>n+p.blockAssists,0),0);
 const invalid=structuredClone(native);invalid.sets[0].events.flatMap(e=>e.contacts||[]).find(x=>x.blockCount===2).blockCount=4;assert.throws(()=>M.validateSnapshot(invalid),/block count/i);
});

test('DVW warns about fractional video time rounding; JSON remains exact',async()=>{
 const match=realisticMatch({seed:7,junctions:false});const contact=match.sets[0].events.find(e=>e.type==='rally').contacts[0];contact.videoTimeSec=12.4;
 const report=W.writeWithReport(match,opts);assert.ok(report.omitted.some(x=>x.key==='videoPrecision'&&x.count===1));assert.equal(contact.videoTimeSec,12.4);
 const restored=await A.toMatch(bytes(report.text));assert.equal(restored.sets[0].events.find(e=>e.type==='rally').contacts[0].videoTimeSec,12);assert.equal(W.write(restored,opts),report.text);
});
