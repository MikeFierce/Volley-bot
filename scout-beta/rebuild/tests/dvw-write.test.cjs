'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const M=require('../match.js'),E=require('../engine.js'),W=require('../dvw-write.js');
const {fixture}=require('./dvw-fixture.cjs');
const names={a:'Рубеж',b:'Гости'};
test('emits deterministic independent DVW section, score and contact records',()=>{
 const match=fixture(),before=JSON.stringify(match),opts={teamNames:names,date:'2026-02-28',time:'19:30:45'};
 const a=W.write(match,opts),b=W.write(match,opts);
 assert.equal(a,b);assert.equal(JSON.stringify(match),before);
 assert.match(a,/^\[3DATAVOLLEYSCOUT\]\r\nFILEFORMAT: 2\.0/);
 const split=a.trimEnd().split('\r\n'),section=name=>{const n=split.indexOf('['+name+']'); assert.ok(n>=0);let stop=n+1;while(stop<split.length&&!split[stop].startsWith('['))stop++;return split.slice(n+1,stop)};
 const matchInfo=section('3MATCH')[0].split(';');
 assert.equal(matchInfo[0],'2026-02-28');assert.equal(matchInfo[1],'19.30.45');assert.equal(matchInfo[8],'UTF-8');
 assert.deepEqual(section('3TEAMS').map(s=>s.split(';').slice(0,3)),[['H','Рубеж','2'],['V','Гости','0']]);
 assert.equal(section('3SET').length,5);
 assert.deepEqual(section('3SET').map(s=>s.split(';')[4]),['25-1','25-1','','','']);
 assert.equal(section('3PLAYERS-H')[2].split(';')[13],'5');
 const rows=section('3SCOUT').map(s=>s.split(';'));
 assert.ok(rows.every(r=>r.length===27));
 assert.equal(rows[0][0],'*P03>LUp');
 assert.deepEqual(rows[0].slice(14,20),['1','2','3','4','5','6']);
 assert.deepEqual(rows.filter(r=>/^\*\*[12]set/.test(r[0])).map(r=>r[0]),['**1set','**2set']);
 const scored=rows.filter(r=>/^[*a]p\d\d:\d\d$/.test(r[0]));
 assert.equal(scored.length,52);assert.equal(scored[0][0],'ap00:01');
 assert.equal(scored[25][0],'*p25:01');assert.equal(scored[51][0],'*p25:01');
 const play=rows.filter(r=>/^[*a]\d{2}[SREADB]/.test(r[0]));
 assert.equal(play.length,98);assert.equal(play[0][0],'*01S~+');
 assert.equal(play[1][0],'a06R~#');assert.equal(play.filter(x=>/S~#$/.test(x[0])).length,2);
});
test('refuses partial, unsupported, or ambiguous information without modifying match',()=>{
 function bad(mut,re){const m=fixture();mut(m);const before=JSON.stringify(m);assert.throws(()=>W.write(m,{teamNames:names}),re);assert.equal(JSON.stringify(m),before)}
 bad(m=>{m.sets.pop()},/незавершён/);
 bad(m=>{m.sets[0].events[0].contacts=[]},/первая подача/);
 bad(m=>{m.sets[0].events[0].contacts[0].unknownField=1},/неподдерживаемое поле unknownField/);
 bad(m=>{m.sets[0].events[1].contacts[1].quality='?'},/некорректный протокол/);
 bad(m=>{m.rosters.a[1].number='01'},/номера/);
 assert.throws(()=>W.write(fixture(),{teamNames:{a:'x;injected',b:'y'}}),/поле/);
 assert.throws(()=>W.write(fixture(),{teamNames:{a:'x\n[3SCOUT]',b:'y'}}),/поле/);
 assert.throws(()=>W.write(fixture(),{teamNames:names,date:'2026-02-31'}),/дата/);
});
test('exports a recorded fifteen-point decisive third set without fabricating a full fourth set',()=>{
 const out=W.write(fixture(true),{teamNames:names});
 assert.match(out,/True;;;;15-1;;/);
 assert.match(out,/\*\*3set/);
 assert.doesNotMatch(out,/\*\*4set/);
});
test('exports and independently rebuilds ordinary and decisive matches, but rejects false on-court data',async()=>{
 const A=require('../dvw-analysis.js'),bytes=s=>new TextEncoder().encode(s);
 for(const decider of [false,true]){
  const original=fixture(decider),serialized=W.write(original,{teamNames:names}),restored=await A.toMatch(bytes(serialized));
  const signature=match=>match.sets.map(set=>{
   const state=E.derive(set);
   // DVW gives every serve/attack/block an outcome, so an untagged one returns as 'inplay'.
   const outcome=c=>c.result??(['serve','attack','block','Подача','Атака','Блок'].includes(c.skill)?'inplay':null);
   return [set.initial.firstServer,state.score,state.rallies.map(r=>[r.winner,r.contacts.map(c=>[c.side,c.skill,c.quality,outcome(c)])])];
  });
  assert.deepEqual(restored.teamNames,names);assert.deepEqual(signature(restored),signature(original));
  for(const side of ['a','b']){
   const roster=m=>m.rosters[side].map(p=>[Number(p.number),p.name,p.role,p.position]);
   const lineups=m=>m.sets.map(s=>Object.values(s.initial.lineups[side]).map(id=>Number(m.rosters[side].find(p=>p.id===id).number)));
   assert.deepEqual(roster(restored),roster(original));assert.deepEqual(lineups(restored),lineups(original));
  }
  const unknown=serialized.replace('**1set','xUNKNOWN;preserve-me\r\n**1set');
  assert.match(A.build(bytes(unknown)).rawEvents.find(row=>row.code==='xUNKNOWN').raw,/preserve-me/);
  await assert.rejects(()=>A.toMatch(bytes(unknown)),{code:'DVW_NATIVE_UNSUPPORTED'});
  assert.equal(A.build(bytes(serialized)).contacts.length,original.sets.reduce((n,s)=>n+s.events.reduce((k,e)=>k+e.contacts.length,0),0));
  const corrupted=serialized.replace(/^(\*01S~\+[^\r\n]*)/m,x=>x.split(';').map((v,i)=>i===14?'99':v).join(';'));
  assert.notEqual(corrupted,serialized);await assert.rejects(()=>A.toMatch(bytes(corrupted)),{code:'DVW_NATIVE_UNSUPPORTED'});
  await assert.rejects(()=>A.toMatch(bytes(serialized.replace('GENERATOR-PRG: VolleyScout','GENERATOR-PRG: External'))),{code:'DVW_NATIVE_UNSUPPORTED'});
 }
});

test('native conversion rejects discordant regulation, metadata, setter and vendor sections',async()=>{
 const A=require('../dvw-analysis.js'),raw=W.write(fixture(true),{teamNames:names});
 for(const input of [
  raw.replace(';UTF-8;1;Z;',';UTF-8;9;Z;'),
  raw.replace('H;Рубеж;2;','H;Рубеж;0;'),
  raw.replace('*P03>LUp','*P09>LUp'),
  raw.replace('[3SCOUT]','[3VIDEO]\r\nCamera0=example-file.mp4\r\n[3SCOUT]')
 ]){
  assert.notEqual(input,raw);await assert.rejects(()=>A.toMatch(new TextEncoder().encode(input)),{code:'DVW_NATIVE_UNSUPPORTED'});
 }
});

test('native DVW does not silently drop a tactical system or noncanonical content',async()=>{
 const A=require('../dvw-analysis.js'),source=fixture(true);
 source.sets[0].initial.systems={a:'5-1',b:'5-1'};
 assert.match(W.write(source,{teamNames:names}),/\*z3>LUp/);
 const raw=W.write(fixture(true),{teamNames:names,date:'2026-02-28',time:'19:30:45'});
 assert.equal((await A.toMatch(new TextEncoder().encode(raw))).sets.length,3);
 const extra=raw.replace('GENERATOR-REL: P5','GENERATOR-REL: P5\r\nUPSTREAM: keep');
 await assert.rejects(()=>A.toMatch(new TextEncoder().encode(extra)),{code:'DVW_NATIVE_UNSUPPORTED'});
});

test('native DVW rejects missing grades and roster identity changes without altering the ledger',()=>{
 function bad(mut,re){const m=fixture();mut(m);M.validateSnapshot(m);const before=JSON.stringify(m);assert.throws(()=>W.write(m,{teamNames:names}),re);assert.equal(JSON.stringify(m),before)}
 bad(m=>{delete m.sets[0].events.flatMap(e=>e.contacts).find(c=>c.result===undefined).quality},/нет оценки/);
 bad(m=>{m.sets[0].initial.rosters.a[0].number=77},/имени или номера/);
 bad(m=>{m.sets[0].initial.rosters.a[0].name='Different name'},/имени или номера/);
});

test('native imports namespace rally IDs by exact DVW SHA-256, not just set and rally number',async()=>{
 const A=require('../dvw-analysis.js'),S=require('../season.js'),{createHash}=require('node:crypto'),raw=W.write(fixture(),{teamNames:names,date:'2026-02-28'}),next=W.write(fixture(),{teamNames:names,date:'2026-03-01'});
 const bytes=s=>new TextEncoder().encode(s),first=await A.toMatch(bytes(raw)),copy=await A.toMatch(bytes(raw)),other=await A.toMatch(bytes(next));
 const digest=createHash('sha256').update(raw,'utf8').digest('hex');
 assert.equal(first.sourceDvwSha256,digest);assert.equal(copy.sourceDvwSha256,digest);assert.notEqual(other.sourceDvwSha256,digest);
 const ids=m=>m.sets.flatMap(s=>s.events.filter(e=>e.type==='rally').map(e=>e.id));
 assert.deepEqual(ids(first),ids(copy));assert.ok(ids(first).every(id=>id.startsWith('dvw-'+digest+'-')));
 assert.equal(new Set([...ids(first),...ids(other)]).size,ids(first).length+ids(other).length);
 const entry=(id,match)=>({matchId:id,match,side:'a',teamId:'same'});
 assert.deepEqual(S.overlap([entry('first',first)],[entry('copy',copy)]),{exact:0,possible:1});
 assert.deepEqual(S.overlap([entry('first',first)],[entry('other',other)]),{exact:0,possible:0});
 assert.equal(W.write(first,{teamNames:names,date:'2026-02-28'}),raw);
});
