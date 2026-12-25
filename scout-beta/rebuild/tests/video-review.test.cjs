'use strict';
const {test}=require('node:test'),a=require('node:assert/strict'),R=require('../video-review.js'),DV=require('../dvw-analysis.js');
const media={fingerprint:'a'.repeat(64),size:43625,duration:10000};
const mk=(id,at,options={})=>R.mark({id,at,skill:'Атака',...options},media.duration);
const pack=marks=>R.project(media,marks);
test('manual video analysis does not require a match and keeps physical millisecond bounds',()=>{
 const first=mk('p1',0),last=mk('p2',9999);
 a.deepEqual([first.start,first.at,first.end],[0,0,5000]);
 a.deepEqual([last.start,last.at,last.end],[6999,9999,10000]);
 a.deepEqual(pack([last,first]).marks.map(x=>x.id),['p1','p2']);
 a.equal(R.clock(3610023),'01:00:10.023');a.equal(R.clock(2523),'00:02.523');
 a.throws(()=>mk('t',10000));a.throws(()=>mk('x',500,{start:600}));
 a.throws(()=>mk('x',500,{end:400}));a.throws(()=>mk('x',500,{end:11000}));
 a.throws(()=>mk('x',-1));a.throws(()=>mk('x','300'));a.throws(()=>mk('x',.5));
 a.throws(()=>mk('x',500,{skill:'fake'}));a.throws(()=>mk('x',500,{grade:'X'}));a.throws(()=>mk('x',500,{note:'a'.repeat(501)}));
});
test('a project contains no recording, is tied to the source, and never accepts duplicate keys or ill-typed values',()=>{
 const p=pack([mk('a',1000,{team:'Рубеж',player:'2 Пётр',note:'болт',star:true,grade:'#'})]);
 a.deepEqual(R.parse(JSON.stringify(p),media),p);
 for(const mismatch of [{size:1},{fingerprint:'b'.repeat(64)},{duration:3800}])a.throws(()=>R.parse(JSON.stringify(p),{...media,...mismatch}),/друг|запис/i);
 a.throws(()=>pack([mk('a',1),mk('a',2)]));a.throws(()=>R.parse('null',media));
 for(const field of [{id:1},{id:'a b'},{source:'unknown'},{star:'false'},{note:{}},{start:null},{set:6},{at:undefined},{end:undefined}])a.throws(()=>R.parse(JSON.stringify({...p,marks:[{...p.marks[0],...field}]}),media));
 a.throws(()=>R.parse(JSON.stringify({...p,format:'other'}),media));a.throws(()=>R.parse(' '.repeat(R.MAX_BYTES+1),media));
 a.throws(()=>R.project(media,Array.from({length:R.MAX_MARKS+1},(_,i)=>mk('t'+i,0))));
});
test('LIVE import honors calibration and out-of-range points, includes zero, and repeats are idempotent',()=>{
 const items=[0,0.5,null,1.8,20].map((time,i)=>({set:1,rally:1,rallyId:'r1',index:i,side:'a',playerId:'A1',skill:'Атака',quality:'++',videoTimeSec:time,attackCode:'X5'}));
 const list=R.liveRows(items,()=> 'Рубеж',()=> '2 Пётр',t=>t===1.8?NaN:t*2);
 const res=R.transfer(pack([]),list,0);
 a.deepEqual([res.added,res.missing,res.outside,res.duplicates],[2,1,2,0]);
 a.deepEqual(res.project.marks.map(x=>x.at),[0,1000]);a.equal(res.project.marks[0].grade,'#');a.equal(res.project.marks[0].code,'X5');
 const again=R.transfer(res.project,list,0);a.equal(again.added,0);a.equal(again.duplicates,2);
 a.equal(R.transfer(pack([]),list,-500).project.marks[0].at,500);
 a.throws(()=>R.transfer(pack([]),list,NaN));
});
test('verified DVW ledger import keeps the reported jersey, source line, rally and raw grades',()=>{
 const row=(n,code,t='')=>[code,'','','','','','','00.00.01',n,'','','',t].join(';');
 const set=n=>[row(n,'*01SH+',n+'.25'),row(n,'a02RH#'),...Array.from({length:25},(_,j)=>row(n,'*p'+String(j+1).padStart(2,'0')+':00')),row(n,'**'+n+'set')].join('\n');
 const bytes=new TextEncoder().encode(['[3DATAVOLLEYSCOUT]','VIS;synthetic;','[3MATCH]',';synthetic;;;;;;;;1;Z;','[3TEAMS]','A;Team A;3;','B;Team B;0;','[3SCOUT]',set(1),set(2),set(3)].join('\n'));
 const dvw=DV.build(bytes),list=R.dvwRows(dvw,DV.skills),result=R.transfer(pack([]),list,500);
 a.equal(result.missing,3);a.equal(result.added,3);a.equal(result.project.marks[0].at,1750);
 a.equal(result.project.marks[0].rally,1);a.equal(result.project.marks[0].grade,'+');a.equal(result.project.marks[0].player,'№1');a.equal(result.project.marks[0].team,'Team A');
 a.equal(result.project.marks[0].source,'DVW');a.equal(result.project.marks[0].skill,'Подача');
});
test('filtered results can be played as a merged montage, preserving separate marks and explicit limits',()=>{
 const marks=[mk('1',1000,{star:true,player:'Вася',grade:'#'}),mk('2',2000,{player:'Вася',grade:'='}),mk('3',9000,{skill:'Блок',start:8000,grade:'#'})];
 a.equal(R.filter(marks,{query:'ВАСЯ',star:true}).length,1);a.equal(R.filter(marks,{skill:'Блок',grade:'='}).length,0);
 a.equal(R.filter(marks,{player:'Вася',grade:'='})[0].id,'2');
 const plan=R.plan(marks);a.deepEqual(plan.clips,[{start:0,end:7},{start:8,end:10}]);a.equal(plan.total,9);a.equal(plan.ready,true);a.equal(R.plan(marks,false).clips.length,3);
 a.equal(R.plan([]).ready,false);a.equal(R.plan([mk('q',5,{end:20})]).ready,false);
 a.equal(R.plan(Array(31).fill(marks[0]),false).ready,false);
 a.equal(R.plan([R.mark({id:'abc',at:10,start:0,end:190000,skill:'Защита'},200000)]).ready,false);
});
test('safe spreadsheet cells and non-destructive JSON merges',()=>{
 const m=mk('a',2000,{player:'=HYPERLINK(1)',note:'  +1;"\nтекст',star:true});
 const txt=R.csv([m]);a.match(txt,/'=HYPERLINK/);a.match(txt,/'\+1;/);a.match(txt,/""/);
 const combined=R.merge(pack([m]),pack([{...m,note:'other'},mk('b',9000)]));
 a.equal(combined.added,1);a.equal(combined.duplicates,1);a.equal(combined.project.marks[0].note,m.note);
});
test('a source-specific revision prevents an older tab overwriting newer work',()=>{
 const p=pack([mk('x',1200)]);
 a.equal(R.nextRecord(null,p,0).revision,1);
 a.throws(()=>R.nextRecord({revision:2,project:p},p,1),/вкладк/);
 a.throws(()=>R.nextRecord({revision:2,project:p},{...p,media:{...media,size:100}},2));
});
test('coach breakdown counts only assigned grades, separating ungraded and starred events',()=>{
 const rows=[mk('x',10,{grade:'#',player:'2 Пётр',star:true}),mk('y',800,{grade:'+',player:'2 Пётр'}),mk('z',2000,{player:'2 Пётр'}),mk('s',9000,{skill:'Заметка',note:'Страховка'})];
 const [attack,note]=R.breakdown(rows);
 a.equal(attack.skill,'Атака');a.equal(attack.total,3);a.equal(attack.graded,2);a.equal(attack.starred,1);
 a.deepEqual(attack.grades,[1,1,0,0,0,0]);a.equal(note.graded,0);a.equal(note.total,1);
 a.deepEqual(R.breakdown(R.filter(rows,{star:true}))[0].grades,[1,0,0,0,0,0]);a.deepEqual(R.breakdown([]),[]);
});
test('distinct rallies with the same ordinal in different LIVE ledgers do not mask each other',()=>{
 const row=id=>({set:1,rally:1,rallyId:id,index:0,side:'a',playerId:'A1',skill:'Атака',quality:'++',videoTimeSec:2});
 const list=R.liveRows([row('aabb'),row('aa00')],()=> 'А',()=> '2');
 a.equal(R.transfer(pack([]),list).added,2);
});
