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
return {parse,skills,grades,results};
});
