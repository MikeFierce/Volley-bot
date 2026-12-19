'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const html=fs.readFileSync(path.resolve(__dirname,'../index.html'),'utf8');
const main=html.slice(html.lastIndexOf('<script>'));
function fn(start,end){const a=main.indexOf('function '+start+'('),b=main.indexOf('function '+end+'(',a+1);return a<0||b<0?'':main.slice(a,b)}
function contact(skill,overrides={}){
 const values={proAttackCode:'x5',proSetterCall:'k1',proServeType:'M',proStartZone:'4',proEndSubzone:'C',blockPartner2:'',blockPartner3:'',attackType:'power',passType:'быстро',combination:'',touchResult:'',proOriginX:'.3',proOriginY:'.1',proTargetX:'.8',proTargetY:'.9',...overrides};
 const context={pick:{side:'a',id:'A1'},skill,quality:'+',zone:'5',pointDraft:{origin:{x:.5,y:.6},target:null},fullPointDraft:{origin:{x:.3,y:.1},target:{x:.8,y:.9}},fastEntry:false,videoTimestamp:()=>null,$:id=>({value:values[id]||''})};
 const code=fn('readPointInputs','putPointInputs')+fn('readProFields','selectedContact')+fn('selectedContact','addDraftContact');
 return JSON.parse(JSON.stringify(vm.runInNewContext(code+'\nselectedContact()',context)));
}
test('LIVE contact stores professional attack and full-court metadata without changing legacy points',()=>{
 const c=contact('Атака');assert.equal(c.attackCode,'X5');assert.equal(c.setterCall,undefined);assert.equal(c.serveType,undefined);assert.equal(c.startZone,'4');assert.equal(c.endSubzone,'C');assert.deepEqual(c.courtOrigin,{x:.3,y:.1});assert.deepEqual(c.courtTarget,{x:.8,y:.9});assert.deepEqual(c.origin,{x:.5,y:.6});
});
test('professional metadata remains scoped to the skill',()=>{const s=contact('Подача');assert.equal(s.serveType,'M');assert.equal(s.attackCode,undefined);const e=contact('Передача');assert.equal(e.setterCall,'K1');assert.equal(e.serveType,undefined);assert.equal(e.attackCode,undefined)});
test('professional code catalog normalizes codes, preserves labels and rejects conflicts',()=>{
 const code=fn('parseProCatalog','readProFields');const result=vm.runInNewContext(code+'\nparseProCatalog("x5 Быстрая атака\\nQ7 Передача за голову")');assert.deepEqual(JSON.parse(JSON.stringify(result)),[{code:'X5',label:'Быстрая атака'},{code:'Q7',label:'Передача за голову'}]);assert.throws(()=>vm.runInNewContext(code+'\nparseProCatalog("X5 Первый\\nx5 Второй")'),/повтор/i)
});
test('subzone cannot be stored against a junction or absent destination',()=>{assert.throws(()=>contact('Атака',{proEndSubzone:'E'}),/подзон/i)});

test('manual coordinate edits cannot silently disappear at commit',()=>{assert.throws(()=>contact('Атака',{proOriginX:'0.4',proOriginY:''}),/координат/i);assert.equal(contact('Атака',{proOriginX:'0.44'}).courtOrigin.x,0.44)});
