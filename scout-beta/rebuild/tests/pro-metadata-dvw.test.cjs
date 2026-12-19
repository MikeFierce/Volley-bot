'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const M=require('../match.js'),E=require('../engine.js'),W=require('../dvw-write.js'),A=require('../dvw-analysis.js');
const {realisticMatch}=require('./realistic-match.cjs');
const opts={teamNames:{a:'Рубеж',b:'Гости'},date:'2026-12-19',time:'18:30:00'},bytes=s=>new TextEncoder().encode(s);
const skill=(c,k)=>({serve:['serve','Подача'],set:['set','Передача'],attack:['attack','Атака'],receive:['receive','Приём']}[k].includes(c.skill));
function contacts(m){return m.sets.flatMap(s=>s.events.flatMap(e=>e.contacts||[]))}
const sample=()=>realisticMatch({seed:7,junctions:false});
function enrich(m){
 const cs=contacts(m),serve=cs.find(c=>skill(c,'serve')&&c.side==='a'),other=cs.find(c=>skill(c,'serve')&&c.side==='b'),set=cs.find(c=>skill(c,'set')),attack=cs.find(c=>skill(c,'attack'));
 // Exact grid centers (OpenVolley 100x101 index grid); no coordinate loss expected.
 const point={x:20.5/81,y:20.5/80},target={x:60.5/81,y:40.5/80};
 Object.assign(serve,{serveType:'M',startZone:'7',zone:'9',endSubzone:'D',courtOrigin:point,courtTarget:target});
 Object.assign(other,{serveType:'Q',courtOrigin:{x:1-point.x,y:1-point.y},courtTarget:{x:1-target.x,y:1-target.y}});
 Object.assign(set,{setterCall:'K7',startZone:'3'});
 Object.assign(attack,{attackCode:'X5',startZone:'4',zone:'5',endSubzone:'B'});
 return {serve,other,set,attack};
}
const rowFor=(text,prefix)=>text.split('\r\n').map(l=>l.split(';')).find(r=>r[0].startsWith(prefix));
test('professional metadata JSON validation preserves original values and guards fields by skill and type',()=>{
 const m=sample(),fields=enrich(m),snapshot=JSON.parse(JSON.stringify(m));
 assert.ok(M.validateSnapshot(snapshot).finished);assert.deepEqual(contacts(snapshot),contacts(m));
 for(const [kind,patch,err] of [
  ['serve',{attackCode:'X5'},/attack code/i],['attack',{setterCall:'K7'},/setter call/i],['set',{serveType:'Q'},/serve type/i],
  ['serve',{serveType:'X'},/serve type/i],['attack',{attackCode:'x5'},/attack code/i],['attack',{attackCode:';\n'},/attack code/i],['set',{setterCall:12},/setter call/i],
  ['serve',{startZone:3},/start zone/i],['serve',{startZone:'0'},/start zone/i],['attack',{endSubzone:'E'},/end subzone/i],['attack',{zone:null},/end subzone/i],['attack',{zone:'стык 1/6'},/end subzone/i],
  ['serve',{courtOrigin:{x:-.01,y:1}},/courtOrigin/i],['serve',{courtTarget:{x:0,y:'0.3'}},/courtTarget/i],['serve',{courtOrigin:{x:.5,y:.5,z:0}},/courtOrigin/i]
 ]){const candidate=structuredClone(m),cs=contacts(candidate),index=contacts(m).indexOf(fields[kind]);Object.assign(cs[index],patch);assert.throws(()=>M.validateSnapshot(candidate),err)}
});
test('writes the documented DVW positions and codebook placeholders without guessed semantics; preserves metadata in canonical native re-import',async()=>{
 const m=sample(),{serve,other,set,attack}=enrich(m),report=W.writeWithReport(m,opts);
 assert.equal(report.omitted.length,0);assert.match(report.text,/GENERATOR-REL: P6/);
 const s=rowFor(report.text,'*'+String(m.rosters.a.find(p=>p.id===serve.playerId).number).padStart(2,'0')+'SM');
 assert.equal(s[0].slice(6,12),'~~~79D');assert.deepEqual(s.slice(4,7),['3031','-1-1','7051']);
 const codeRows=report.text.split('\r\n').map(l=>l.split(';')[0]);
 assert.ok(codeRows.some(code=>/^[*a]\d\dE~.K7~3/.test(code)));assert.ok(codeRows.some(code=>/^[*a]\d\dA~.X5~45B/.test(code)));
 assert.match(report.text,/\[3ATTACKCOMBINATION\]\r\nX5;/);assert.match(report.text,/\[3SETTERCALL\]\r\nK7;/);
 const ledger=A.build(bytes(report.text));assert.equal(ledger.contacts.find(c=>c.serveType==='M').startZone,'7');assert.equal(ledger.contacts.find(c=>c.attackCode==='X5').endSubzone,'B');assert.equal(ledger.contacts.find(c=>c.setterCall==='K7').startZone,'3');
 const restored=await A.toMatch(bytes(report.text));assert.equal(W.write(restored,opts),report.text);
 const cs=contacts(restored),metadata=['attackCode','setterCall','serveType','startZone','endSubzone','courtOrigin','courtTarget'];
 for(const k of metadata){const actual=cs.map(c=>c[k]),expected=contacts(m).map(c=>c[k]);assert.deepEqual(actual,expected,k)}
});
test('point grid rounding, unsupported flight semantics, and legacy half-court coordinates are explicitly reported without changing JSON',async()=>{
 const m=sample(),cs=contacts(m),serve=cs.find(c=>skill(c,'serve')),recv=cs.find(c=>skill(c,'receive'));
 serve.courtOrigin={x:.23,y:.445};serve.origin={x:0.1,y:.3};recv.courtTarget={x:.8,y:.3};
 const original=JSON.stringify(m),r=W.writeWithReport(m,opts),keyCounts=Object.fromEntries(r.omitted.map(x=>[x.key,x.count]));
 assert.equal(JSON.stringify(m),original);assert.equal(keyCounts.courtCoordinatePrecision,1);assert.equal(keyCounts.courtTarget,1);assert.equal(keyCounts.origin,1);
 const out=await A.toMatch(bytes(r.text)),point=contacts(out).find(c=>c.courtOrigin).courtOrigin;assert.ok(Math.abs(point.x-.23)<.007&&Math.abs(point.y-.445)<.007);assert.ok(contacts(out).every(c=>!c.origin&&!c.courtTarget));assert.equal(W.write(out,opts),r.text);
});
test('a malformed or noncanonical P6 contact or codebook entry never reaches native JSON',async()=>{
 const m=sample();enrich(m);const text=W.write(m,opts);
 for(const variant of [text.replace(/(E~.)K7/,'$1k7'),text.replace('X5;','X5;99'),text.replace(';3031;-1-1;7051;',';bad;-1-1;7051;'),text.replace('GENERATOR-REL: P6','GENERATOR-REL: P5')]){assert.notEqual(variant,text);await assert.rejects(()=>A.toMatch(bytes(variant)),{code:'DVW_NATIVE_UNSUPPORTED'})}
});
test('old P4/P5 canonical files remain unmodified and editable without inferred metadata',async()=>{
 const {fixture}=require('./dvw-fixture.cjs');
 for(const writer of [require('../dvw-legacy-p4.js'),W]){const raw=writer.write(fixture(),opts),restored=await A.toMatch(bytes(raw));assert.equal(writer.write(restored,opts),raw);assert.ok(contacts(restored).every(c=>!c.serveType&&!c.startZone&&!c.endSubzone&&!c.setterCall&&!c.attackCode&&!c.courtOrigin&&!c.courtTarget));}
});

test('new native profile preserves isolated coordinates and handles court boundary rounding',async()=>{
 const {fixture}=require('./dvw-fixture.cjs'),m=fixture(),serve=contacts(m).filter(c=>skill(c,'serve'));
 serve[0].courtOrigin={x:0,y:1};serve[1].courtTarget={x:1,y:0};
 const r=W.writeWithReport(m,opts),rows=r.text.split('\r\n').map(l=>l.split(';')).filter(cols=>/^[*a]\d{2}S/.test(cols[0]));
 assert.ok(rows[0][4]&&rows[0][4]!=='-1-1');assert.deepEqual(rows[0].slice(5,7),['-1-1','-1-1']);
 assert.deepEqual(rows[1].slice(4,6),['-1-1','-1-1']);assert.ok(rows[1][6]&&rows[1][6]!=='-1-1');
 assert.ok(r.omitted.some(x=>x.key==='courtCoordinatePrecision'&&x.count===2));
 const out=await A.toMatch(bytes(r.text)),points=contacts(out).filter(c=>c.courtOrigin||c.courtTarget);
 assert.equal(points.length,2);assert.ok(points[0].courtOrigin.x<.007&&points[0].courtOrigin.y>.993);assert.ok(points[1].courtTarget.x>.993&&points[1].courtTarget.y<.007);assert.equal(W.write(out,opts),r.text);
});
test('raw external analysis parses bounded codes without reconstructing foreign semantics',async()=>{
 const {fixture}=require('./dvw-fixture.cjs'),m=fixture(),r=W.write(m,opts).replace('GENERATOR-PRG: VolleyScout','GENERATOR-PRG: Vendor');
 // Turn one raw serve row into a vendor-style attack with metadata and special/custom suffix,
 // then into a malformed professional-code row. The validated point ledger is unchanged.
 const row=r.split('\r\n').find(row=>/^\*01S~\+;/.test(row)),fields=row.split(';');fields[0]='*01AH+X5~45BH2Zcustom';fields[4]='3031';fields[5]='-1-1';fields[6]='7051';
 const ext=r.replace(row,fields.join(';')),analysis=A.build(bytes(ext)),c=analysis.contacts.find(x=>x.code===fields[0]);
 assert.deepEqual([c.attackCode,c.startZone,c.endZone,c.endSubzone,c.startCoordinate,c.endCoordinate],['X5','4','5','B',3031,7051]);assert.equal(c.courtOrigin,undefined);
 const cones=A.build(bytes(ext.replace(';UTF-8;1;Z;',';UTF-8;1;C;'))).contacts.find(x=>x.code===fields[0]);assert.equal(cones.endZone,undefined);assert.equal(cones.endSubzone,undefined);assert.equal(cones.endCone,'5');
 fields[0]='*01AH+X$~0Z?H2Zcustom';fields[4]='0000';fields[6]='10101';
 const malformed=A.build(bytes(r.replace(row,fields.join(';')))).contacts.find(x=>x.code===fields[0]);
 for(const field of ['attackCode','startZone','endZone','endSubzone','startCoordinate','endCoordinate'])assert.equal(malformed[field],undefined,field);
 await assert.rejects(()=>A.toMatch(bytes(ext)),{code:'DVW_NATIVE_UNSUPPORTED'});
});
test('professional metadata mutations fail before JSON copying can erase invalid numeric values',()=>{
 const {fixture}=require('./dvw-fixture.cjs'),m=fixture(),s=m.sets[0],r=s.events[0],c=r.contacts[0];
 const fresh={...s,events:[]};assert.throws(()=>E.appendRally(fresh,{id:'bad',winner:r.winner,contacts:[{...c,startZone:NaN}]}),/start zone/i);
 assert.throws(()=>E.editRally(s,r.id,{contacts:[{...c,serveType:Infinity}]}),/serve type/i);
 assert.throws(()=>E.editContact(s,r.id,0,{courtOrigin:{x:.5,y:NaN}}),/courtOrigin/i);
 assert.throws(()=>E.editEvent(s,0,{contacts:[{...c,attackCode:NaN}]}),/attack code/i);
 const original=JSON.stringify(s),updated=E.editContact(s,r.id,0,{serveType:'T'});assert.equal(JSON.stringify(s),original);assert.equal(updated.events[0].contacts[0].serveType,'T');
 assert.equal(E.editContact(updated,r.id,0,{serveType:null}).events[0].contacts[0].serveType,null);
});
