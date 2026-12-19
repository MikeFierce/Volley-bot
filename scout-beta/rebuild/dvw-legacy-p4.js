/* Frozen P4 canonical writer for validating previously exported VolleyScout files. Wire-format references, not source dependencies:
 * https://datavolley.openvolley.org/reference/dv_read.html
 * https://datavolley.openvolley.org/reference/dv_write.html
 * Completeness is relative to this subset; original Data Volley 4 is not certified.
 */
(function(root,factory){
 'use strict';
 if(typeof module==='object'&&module.exports)module.exports=factory(require('./match.js'),require('./engine.js'));
 else root.ScoutDvwWriteP4=factory(root.ScoutMatch,root.ScoutEngine);
})(globalThis,function(M,E){
 'use strict';
 const sides=['a','b'],zones=['1','2','3','4','5','6'],prefix={a:'*',b:'a'};
 const roles={player:'',libero:'1',outside:'2',opposite:'3',middle:'4',setter:'5'};
 const skillCodes={serve:'S','Подача':'S',receive:'R','Приём':'R',set:'E','Передача':'E',attack:'A','Атака':'A',block:'B','Блок':'B',dig:'D','Защита':'D'};
 const analogGrades={'++':'#','+':'+','-':'-','=':'='};
 const allowed=new Set(['side','playerId','skill','quality','result','zone','origin','target','passType','combination','blockPartners','attackType']);
 const pad=n=>String(n).padStart(2,'0'),pair=s=>pad(s.a)+':'+pad(s.b);
 const semi=(...parts)=>parts.join(';');
 const nonempty=v=>v!==undefined&&v!==null&&v!==''&&(!Array.isArray(v)||v.length>0);
 const fail=reason=>{throw Error('Экспорт DVW недоступен: '+reason+'.')};
 function field(v){
  if(typeof v!=='string'||!v.trim()||v.length>120||/[;\u0000-\u001f\u007f-\u009f\u2028\u2029\ufeff]/.test(v)||/^\s*\[/.test(v)||/[\ud800-\udfff]/u.test(v))fail('недопустимое текстовое поле');
  return v.trim();
 }
 function metadata(date,time){
  if(date&&(!/^\d{4}-\d{2}-\d{2}$/.test(date)||Number.isNaN(Date.parse(date))||new Date(date).toISOString().slice(0,10)!==date))fail('недопустимая дата');
  if(time&&!/^(?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d$/.test(time))fail('недопустимое время');
  return [date,time.replaceAll(':','.')];
 }
 function roleOf(p){const role=p.role==='libero'?'libero':p.position||'player';if(!Object.hasOwn(roles,role))fail('неподдерживаемое амплуа');return role}
 function grades(c,skill){
  const terminalSkill=skill==='S'||skill==='A'||skill==='B',result=c.result??null;
  if(![null,'point','error'].includes(result))fail('неподдерживаемый исход касания');
  if(!terminalSkill&&result!==null)fail('неподдерживаемый исход касания');
  if(skill==='B'&&result==='error')fail('ошибка блока требует точного кода причины');
  if(result==='point'||result==='error'){
   const grade=result==='point'?'++':'=';
   if(c.quality===undefined||c.quality===null)fail('отсутствует оценка результативного касания');
   if(c.quality!==grade)fail('оценка расходится с исходом касания');
   return analogGrades[grade];
  }
  if(!Object.hasOwn(analogGrades,c.quality))fail('неоднозначная оценка касания');
  if(terminalSkill&&['++','='].includes(c.quality))fail('оценка без однозначного исхода касания');
  return analogGrades[c.quality];
 }
 function write(match,{teamNames,date='',time=''}={}){
  if(!M||!E||!match)fail('матч не выбран');
  if(!Array.isArray(match.sets)||!match.sets.length)fail('незавершённый матч');
  if(match.incompleteDecision||match.sets.some(s=>!Array.isArray(s.events)||s.events.some(e=>e.type!=='rally'||e.reason)))fail('неподдерживаемое событие, штрафное очко или технический результат');
  if(match.sets.reduce((sum,s)=>sum+s.events.length,0)>1000)fail('слишком много розыгрышей');
  let summary;try{summary=M.validateSnapshot(match)}catch{fail('некорректный протокол матча')}
  if(!summary.finished||summary.sets.some(s=>!s.finished||s.incomplete))fail('незавершённый матч');
  if(!sides.every(k=>match.rosters[k].length<=20))fail('слишком большая заявка');
  if(typeof date!=='string'||typeof time!=='string')fail('недопустимая дата или время');
  const [stamp,clock]=metadata(date,time);
  const title={a:field(teamNames?.a),b:field(teamNames?.b)};
  if(title.a.toLowerCase()===title.b.toLowerCase())fail('названия команд совпадают');
  const byId={a:new Map(),b:new Map()},setterId={a:null,b:null};
  for(const side of sides){
   const nums=new Set();
   for(const p of match.rosters[side]){
    if(!/^\d{1,2}$/.test(String(p.number))||Number(p.number)<1||Number(p.number)>99||nums.has(Number(p.number)))fail('уникальные игровые номера должны быть от 1 до 99');
    nums.add(Number(p.number));const who={number:Number(p.number),name:field(p.name),role:roleOf(p)};
    byId[side].set(p.id,who);
    if(who.role==='setter'){
     if(setterId[side])fail('несколько связующих не поддерживаются');
     setterId[side]=p.id;
    }
   }
  }
  const scoreRows=[],scoutRows=[];
  function jersey(side,id){const player=byId[side].get(id);if(!player)fail('игрок отсутствует в заявке');return player.number}
  function setterZone(side,court){return zones.find(z=>setterId[side]&&court[z]===setterId[side])||''}
  function scout(code,n,court,phase=''){
   scoutRows.push(semi(code,phase,'','','','','','',n,setterZone('a',court.a),setterZone('b',court.b),'','','',
    ...sides.flatMap(side=>zones.map(z=>jersey(side,court[side][z]))),''));
  }
  function announceSetter(side,n,court,opening){
   const z=setterZone(side,court[side]);if(!z)return;
   if(opening)scout(prefix[side]+'P'+pad(jersey(side,setterId[side]))+'>LUp',n,court);
   scout(prefix[side]+'z'+z+(opening?'>LUp':''),n,court);
  }
  for(const [si,set] of match.sets.entries()){
   const n=si+1;
   for(const side of sides){
    if(set.initial.systems?.[side]&&set.initial.systems[side]!=='free')fail('система расстановки '+set.initial.systems[side]+' не сохраняется в этом профиле DVW');
    for(const p of set.initial.rosters[side]){
     const original=byId[side].get(p.id);
     if(!original||roleOf(p)!==original.role)fail('изменение амплуа между партиями не поддерживается');
     if(!/^\d{1,2}$/.test(String(p.number))||Number(p.number)!==original.number||field(p.name)!==original.name)fail('изменение имени или номера между партиями не поддерживается');
    }
   }
   const state=E.derive(set);
   if(state.score.a>99||state.score.b>99)fail('счёт партии превышает 99 очков');
   const openingServe=state.rallies[0]?.contacts[0];
   if(!openingServe||skillCodes[openingServe.skill]!=='S'||openingServe.side!==set.initial.firstServer)fail('не записана первая подача партии');
   scoreRows.push(semi('True','','','',state.score.a+'-'+state.score.b,'',''));
   for(const side of sides)announceSetter(side,n,set.initial.lineups,true);
   for(const rally of state.rallies){
    if(rally.contacts.length>64)fail('слишком много касаний в розыгрыше');
    try{E.validateTerminal(rally.contacts);E.validateContactSequence(rally.contacts,rally.before.onCourt)}catch{fail('спорная последовательность касаний')}
    for(const c of rally.contacts){
     const skill=Object.hasOwn(skillCodes,c.skill)?skillCodes[c.skill]:null;if(!skill)fail('неподдерживаемое касание');
     for(const [name,value] of Object.entries(c)){
      if(nonempty(value)&&(!allowed.has(name)||['zone','origin','target','passType','combination','blockPartners','attackType'].includes(name)))
       fail('неподдерживаемое поле '+name);
     }
     const phase=c.result==='point'?(c.side===rally.before.serving?'p':'s'):'';
     // No made-up technique: the source ledger does not encode DV serve/tempo types.
     scout(prefix[c.side]+pad(jersey(c.side,c.playerId))+skill+'~'+grades(c,skill),n,rally.before.onCourt,phase);
    }
    scout(prefix[rally.winner]+'p'+pair(rally.after.score),n,rally.before.onCourt);
    if(rally.before.serving!==rally.after.serving)announceSetter(rally.winner,n,rally.after.onCourt,false);
   }
   scout('**'+n+'set',n,{a:E.onCourt(state,'a'),b:E.onCourt(state,'b')});
  }
  while(scoreRows.length<5)scoreRows.push('True;;;;;;');
  function teamRow(side){return semi(side==='a'?'H':'V',title[side],summary.won[side],'','','','')}
  function players(side){
   return match.rosters[side].map((p,i)=>{
    const who=byId[side].get(p.id),starts=Array.from({length:5},(_,j)=>{
     const lineup=match.sets[j]?.initial.lineups[side];
     return lineup?zones.find(z=>lineup[z]===p.id)||'':'';
    });
    return semi('0',who.number,i+1,...starts,(side==='a'?'H':'V')+'-'+who.number,who.name,'','','',roles[who.role],'False','','','','','');
   });
  }
  const body=['[3DATAVOLLEYSCOUT]','FILEFORMAT: 2.0','GENERATOR-IDP: VolleyScout','GENERATOR-PRG: VolleyScout','GENERATOR-REL: P4',
   '[3MATCH]',semi(stamp,clock,'','','','','','','UTF-8','1','Z','0',''),
   '[3TEAMS]',...sides.map(teamRow),'[3MORE]',';;;;;;',';0;0;','[3COMMENTS]',
   '[3SET]',...scoreRows,'[3PLAYERS-H]',...players('a'),'[3PLAYERS-V]',...players('b'),
   '[3ATTACKCOMBINATION]','[3SETTERCALL]','[3WINNINGSYMBOLS]','[3RESERVE]','[3SCOUT]',...scoutRows];
  if(body.length>20000)fail('слишком много строк');
  const result=body.join('\r\n')+'\r\n';
  if(new TextEncoder().encode(result).length>4*1024*1024)fail('слишком большой файл');
  return result;
 }
 return Object.freeze({write});
});
