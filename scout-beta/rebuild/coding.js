/* VolleyScout original compact input grammar; not Data Volley file syntax. */
(function(root,factory){const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;else root.ScoutCoding=api})(typeof globalThis!=='undefined'?globalThis:this,function(){
'use strict';
const skills={s:'Подача',r:'Приём',p:'Передача',a:'Атака',b:'Блок',d:'Защита'},grades={'#':'++','+':'+','/':'/','-':'-','=':'=','!':'!'},results={p:'point',e:'error',i:'inplay'};
function parse(text,rosters,courts){
 if(typeof text!=='string'||text.length>2048)throw Error('Максимум 2048 символов');const tokens=text.trim().toLowerCase().split(/\s+/).filter(Boolean);
 if(!tokens.length)throw Error('Введите хотя бы одно действие или победителя розыгрыша');if(tokens.length>65)throw Error('Не более 64 касаний за ввод');
 const contacts=[];let winner=null;
 for(const [index,token] of tokens.entries()){
  if(/^>[ab]$/.test(token)){if(index!==tokens.length-1||winner)throw Error('Победитель указывается один раз в конце');winner=token[1];continue}
  const parsed=/^([ab])(\d{1,2})([srpabd])([#+/!=\-])(?:@([1-9]))?(?::([pei]))?$/.exec(token);
  if(!parsed)throw Error('Код '+(index+1)+': неверный формат ('+token+')');
  const [,side,number,skill,grade,zone,result]=parsed;const roster=rosters?.[side]||[],active=new Set(Object.values(courts?.[side]||{}));
  const candidates=roster.filter(p=>{const n=p.number??new RegExp('^'+side+'-?(\\d{1,2})$','i').exec(p.id)?.[1];return n!==undefined&&/^\d{1,2}$/.test(String(n))&&Number(n)===Number(number)});
  if(candidates.length!==1)throw Error('Код '+(index+1)+': номер '+number+' не определён однозначно');
  const playerId=candidates[0].id;if(!active.has(playerId))throw Error('Код '+(index+1)+': игрок '+number+' не на площадке');
  if(result&&!['s','a','b'].includes(skill))throw Error('Код '+(index+1)+': исход допустим для подачи, атаки и блока');
  contacts.push({side,playerId,skill:skills[skill],quality:grades[grade],zone:zone||null,...(result?{result:results[result]}:{})});
 }
 if(contacts.length>64)throw Error('Не более 64 касаний за ввод');
 // Without an explicit '>a'/'>b', a single marked outcome (:p or :e) decides the rally.
 let inferred=false;if(!winner){const terminal=contacts.filter(c=>c.result==='point'||c.result==='error');if(terminal.length===1){const c=terminal[0];winner=c.result==='point'?c.side:c.side==='a'?'b':'a';inferred=true}}
 return {contacts,winner,inferred};
}
// Smart mode is independent of the legacy compact contract above. A profile can add
// aliases but may not redefine existing skill/evaluation symbols.
const owns=(obj,key)=>Object.prototype.hasOwnProperty.call(obj,key),dict=obj=>obj&&typeof obj==='object'&&!Array.isArray(obj)&&[null,Object.prototype].includes(Object.getPrototypeOf(obj));
const skillNames={serve:'s',receive:'r',set:'p',attack:'a',block:'b',dig:'d'};
const terminalSkills=new Set(['s','a','b']);
const defaults=()=>Object.fromEntries([...terminalSkills].map(skill=>[skill,{'#':'point','=':'error'}]));
const normalizedSymbol=value=>typeof value==='string'?value.trim().toLowerCase():'';
function normalizeProfile(profile={}){
 const bad=message=>{throw Error('Профиль: '+message)};
 if(!dict(profile)||Object.keys(profile).some(key=>!['skillAliases','gradeAliases','terminalGrades'].includes(key)))bad('неверные настройки');
 const skillAliases={},gradeAliases={},terminalGrades=defaults();
 function aliases(input,output,base,grade=false){
  if(input===undefined)return;
  if(!dict(input))bad('псевдонимы задаются объектом');
  for(const [rawAlias,rawTarget] of Object.entries(input)){
   const alias=normalizedSymbol(rawAlias);let target=normalizedSymbol(rawTarget);if(grade&&target==='++')target='#';
   if(!(owns(base,alias)||/^[a-z]{1,8}$/.test(alias))||!owns(base,target))bad('неверный псевдоним '+rawAlias);
   if(owns(output,alias)||owns(base,alias)&&alias!==target)bad('конфликт псевдонима '+rawAlias);
   output[alias]=target;
  }
 }
 aliases(profile.skillAliases,skillAliases,skills);aliases(profile.gradeAliases,gradeAliases,grades,true);
 if(profile.terminalGrades!==undefined){
  if(!dict(profile.terminalGrades))bad('исходы задаются объектом');const seenSkills=new Set();
  for(const [rawSkill,mapping] of Object.entries(profile.terminalGrades)){
   const key=normalizedSymbol(rawSkill),skill=owns(skillAliases,key)?skillAliases[key]:key;
   if(!terminalSkills.has(skill)||seenSkills.has(skill)||!dict(mapping))bad('исходы только для подачи, атаки и блока');seenSkills.add(skill);const seenGrades=new Set();
   for(const [rawGrade,result] of Object.entries(mapping)){
    const key=normalizedSymbol(rawGrade),grade=owns(gradeAliases,key)?gradeAliases[key]:key==='++'?'#':key;
    if(!owns(grades,grade)||seenGrades.has(grade)||!['point','error',null].includes(result))bad('неверный исход '+rawGrade);seenGrades.add(grade);terminalGrades[skill][grade]=result;
   }
  }
 }
 return {skillAliases,gradeAliases,terminalGrades};
}
function parseSmart(text,rosters,courts,options={}){
 if(typeof text!=='string'||text.length>2048)throw Error('Максимум 2048 символов');const tokens=text.trim().toLowerCase().split(/\s+/).filter(Boolean);
 if(!tokens.length)throw Error('Введите хотя бы одно действие или победителя розыгрыша');if(tokens.length>65)throw Error('Не более 64 касаний за ввод');
 if(!dict(options))throw Error('Профиль: неверные настройки');const {previousContact,...profile}=options;
 const {skillAliases,gradeAliases,terminalGrades}=normalizeProfile(profile);
 const skillSymbols={...Object.fromEntries(Object.keys(skills).map(k=>[k,k])),...skillAliases},gradeSymbols={...Object.fromEntries(Object.keys(grades).map(k=>[k,k])),...gradeAliases};
 const contacts=[];let winner=null;
 for(const [index,token] of tokens.entries()){
  if(/^>[ab]$/.test(token)){if(index!==tokens.length-1||winner)throw Error('Победитель указывается один раз в конце');winner=token[1];continue}
  const fail=message=>{throw Error('Код '+(index+1)+': '+message+' ('+token+')')};
  // Original suffix syntax: contact[@end-zone][:outcome]~ac=X1~sc=X1~st=H~z=1~sub=B.
  const [base,...suffixes]=token.split('~'),p=/^([ab])(\d{1,2})([a-z#+/!=\-]+)(?:@([1-9]))?(?::([pei]))?$/.exec(base);
  if(!p)fail('неверный формат');const [,side,number,body,zone,result]=p;
  const meanings=[];
  if(owns(gradeSymbols,body))meanings.push({skill:null,grade:gradeSymbols[body]});
  for(const [symbol,skill] of Object.entries(skillSymbols))if(body.startsWith(symbol)&&owns(gradeSymbols,body.slice(symbol.length)))meanings.push({skill,grade:gradeSymbols[body.slice(symbol.length)]});
  if(meanings.length!==1)fail(meanings.length?'неоднозначный псевдоним действия/оценки':'неверный формат действия/оценки');
  let {skill,grade}=meanings[0];
  if(!skill){
   const prev=contacts.at(-1)||previousContact,prevSkill=prev&&(skillNames[prev.skill]||Object.keys(skills).find(k=>skills[k]===prev.skill));
   const next=({s:'r',r:'p',p:'a'})[prevSkill];
   if(!next||!['a','b'].includes(prev?.side))fail('укажите действие явно');
   if((prevSkill==='s')===(side===prev.side))fail('неверная команда для сокращённого действия');
   skill=next;
  }
  // Player resolution and court membership match legacy exactly; never infer a player.
  const roster=rosters?.[side]||[],active=new Set(Object.values(courts?.[side]||{}));
  const candidates=roster.filter(p=>{const n=p.number??new RegExp('^'+side+'-?(\\d{1,2})$','i').exec(p.id)?.[1];return n!==undefined&&/^\d{1,2}$/.test(String(n))&&Number(n)===Number(number)});
  if(candidates.length!==1)fail('номер '+number+' не определён однозначно');const playerId=candidates[0].id;if(!active.has(playerId))fail('игрок '+number+' не на площадке');
  if(result&&!terminalSkills.has(skill))fail('исход допустим для подачи, атаки и блока');
  const outcome=result?results[result]:terminalGrades[skill]?.[grade];
  const contact={side,playerId,skill:skills[skill],quality:grades[grade],zone:zone||null,...(outcome?{result:outcome}:{})};
  const seen=new Set();for(const suffix of suffixes){
   const p=/^(ac|sc|st|z|sub)=([a-z0-9]+)$/.exec(suffix);if(!p)fail('неверные дополнительные данные');const [,key,value]=p;if(seen.has(key))fail('дублирование дополнительного поля '+key);seen.add(key);
   const val=value.toUpperCase();switch(key){
    case 'ac':if(skill!=='a'||!(/^[A-Z0-9]{2}$/.test(val)))fail('код атаки — два символа A-Z/0-9, только для атаки');contact.attackCode=val;break;
    case 'sc':if(skill!=='p'||!(/^[A-Z0-9]{2}$/.test(val)))fail('код передачи — два символа A-Z/0-9, только для передачи');contact.setterCall=val;break;
    case 'st':if(skill!=='s'||!(/^[HMQT]$/.test(val)))fail('тип подачи — H/M/Q/T, только для подачи');contact.serveType=val;break;
    case 'z':if(!(/^[1-9]$/.test(val)))fail('начальная зона — 1-9');contact.startZone=val;break;
    case 'sub':if(!zone||!(/^[A-D]$/.test(val)))fail('подзона — A-D, требуется зона назначения @1-9');contact.endSubzone=val;break;
   }
  }
  contacts.push(contact);
 }
 if(contacts.length>64)throw Error('Не более 64 касаний за ввод');
 // Deliberately leave contradictory outcomes intact for existing rally validation.
 let inferred=false;if(!winner){const terminal=contacts.filter(c=>c.result==='point'||c.result==='error');if(terminal.length===1){const c=terminal[0];winner=c.result==='point'?c.side:c.side==='a'?'b':'a';inferred=true}}
 return {contacts,winner,inferred};
}
return {parse,parseSmart,normalizeProfile,skills,grades,results};
});
