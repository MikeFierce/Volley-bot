'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const D=require('../dvw-analysis.js');
const bytes=s=>new TextEncoder().encode(s);
function make({tail='',declared='25-0',bad=false,unclosed=false}={}){
 const row=(i,code)=>[code,'','','','','','','00.00.01',i,'','','','1.25'].join(';');
 const set=i=>[row(i,'*01SH#'),row(i,'a$$&H#'),...Array.from({length:25},(_,j)=>row(i,'*p'+String(j+1+(bad&&i===1&&j===0?1:0)).padStart(2,'0')+':00')),...(unclosed&&i===3?[]:[row(i,'**'+i+'set')])].join('\n');
 return ['[3DATAVOLLEYSCOUT]','VIS;synthetic;','[3MATCH]',';synthetic;;;;;;;;1;Z;','[3TEAMS]','A;Synthetic A;3;','B;Synthetic B;0;','[3SET]','True;;;;'+declared+';;;','True;;;;25-0;;;','True;;;;25-0;;;','[3SCOUT]',set(1),set(2),set(3)].join('\n')+'\n'+tail;
}
test('DVW imports verified scores and raw skill evaluations without assigning a rally outcome to a player',()=>{
 const r=D.build(bytes(make({tail:'\0'})));
 assert.deepEqual(r.won,[3,0]);assert.deepEqual(r.scores.map(s=>s.score),[[25,0],[25,0],[25,0]]);
 assert.equal(r.points.length,75);assert.equal(r.ignored.pseudoPlayer,3);assert.equal(r.contacts.length,3);
 assert.deepEqual(r.contacts.map(c=>[c.set,c.rally,c.skill,c.evaluation,c.videoSeconds,c.result]),[[1,1,'S','#',1.25,undefined],[2,1,'S','#',1.25,undefined],[3,1,'S','#',1.25,undefined]]);
 assert.equal(r.points[0].contacts.length,1);assert.equal(r.points[1].contacts.length,0);
});
test('DVW refuses impossible score progress, mismatched declared score, unclosed set and embedded NUL',()=>{
 assert.throws(()=>D.build(bytes(make({bad:true}))),{code:'DVW_SCORE_SEQUENCE'});
 assert.throws(()=>D.build(bytes(make({declared:'25-1'}))),{code:'DVW_DECLARED_MISMATCH'});
 assert.throws(()=>D.build(bytes(make({unclosed:true}))),{code:'DVW_INCOMPLETE'});
 assert.throws(()=>D.build(bytes(make().replace('Synthetic A','Synthetic\0 A'))),{code:'INVALID_CONTROL'});
});
test('DVW recognizes Windows-1250 without guessing or permitting binary content',()=>{
 const text=make().replace('Synthetic A','@');
 const raw=bytes(text),i=raw.indexOf(64);raw[i]=0xe8;
 assert.throws(()=>D.build(raw),{code:'INVALID_ENCODING'});
 assert.equal(D.build(raw,{encoding:'windows-1250'}).teams[0],'č');
});
