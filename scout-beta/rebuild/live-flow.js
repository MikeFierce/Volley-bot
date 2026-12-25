/* LIVE PRO. The match ledger is the sole source of truth. Suggestions never write contacts. */
(function(root,factory){
 const api=factory();
 if(typeof module==='object'&&module.exports)module.exports=api;
 else root.ScoutLiveFlow=api;
})(globalThis,function(){
'use strict';
const skills=['Подача','Приём','Передача','Атака','Блок','Защита'];
const grades=['++','+','!','/','-','='];
const aliases=['serve','receive','set','attack','block','dig'];
const canonical=s=>skills[aliases.indexOf(s)]||s;
const other=side=>side==='a'?'b':'a';
const decisive=skill=>['Подача','Атака','Блок'].includes(canonical(skill));
function terminal(contacts){
 const last=contacts.find(c=>c.result==='point'||c.result==='error');
 return last?(last.result==='point'?last.side:other(last.side)):null;
}
function suggest(state,draft){
 const last=draft.at(-1),winning=terminal(draft);
 if(state.finished||winning)return {side:winning||state.serving,skill:null,playerId:null,winner:winning};
 let side=state.serving,skill='Подача',playerId=null;
 if(last){
  side=last.side;
  switch(canonical(last.skill)){
   case 'Подача': side=other(side);skill='Приём';break;
   case 'Приём':case 'Защита':skill='Передача';break;
   case 'Передача':skill='Атака';break;
   default: side=other(side);skill='Защита';
  }
 }
 if(skill==='Подача')playerId=state.courts[side][1];
 if(skill==='Передача'&&last.playerId!==state.setters[side])playerId=state.setters[side]||null;
 return {side,skill,playerId};
}
function allowed(state,selection){
 const {side,playerId,skill}=selection,court=state.courts[side];
 if(!court||!playerId||!Object.values(court).includes(playerId)||state.finished)return false;
 if(skill==='Подача')return side===state.serving&&court[1]===playerId;
 if(skill==='Блок')return [2,3,4].some(z=>court[z]===playerId);
 return skills.includes(skill);
}
function stamped(c,time){return time==null?c:{...c,videoTimeSec:time}}
function ace(state,receiver,time,receiverTime=time){
 const side=state.serving,opponent=other(side);
 if(state.finished)throw Error('Партия завершена');
 const contacts=[stamped({skill:'Подача',side,playerId:state.courts[side][1],quality:'++',result:'point'},time)];
 if(receiver!=null){
  if(!Object.values(state.courts[opponent]).includes(receiver))throw Error('Выберите игрока принимающей команды');
  contacts.push(stamped({skill:'Приём',side:opponent,playerId:receiver,quality:'='},receiverTime));
 }
 return {contacts,winner:side};
}
function grade(state,draft,selection,quality,time){
 const {skill,side,playerId}=selection;
 if(!allowed(state,selection)||!grades.includes(quality))throw Error('Проверьте игрока и действие');
 if(terminal(draft))throw Error('Сначала подтвердите очко');
 if(skill==='Подача'&&draft.length)throw Error('Подача уже выполнена');
 if(skill==='Подача'&&quality==='++')return {awaitReceiver:true,time};
 const c=stamped({skill,side,playerId,quality},time);
 const last=draft.at(-1);
 if(quality==='='&&skill==='Приём'&&draft.length===1&&canonical(last.skill)==='Подача'&&last.side!==side){
  return {contacts:[{...last,quality:'++',result:'point'},c],winner:last.side};
 }
 // The ledger reserves result for serve, attack and block. A reception, set or dig
 // error still loses the rally, without inventing a scoring contact for the opponent.
 const winner=quality==='='?other(side):quality==='++'&&decisive(skill)?side:null;
 if(decisive(skill))c.result=winner?(winner===side?'point':'error'):'inplay';
 return {contacts:[...draft,c],winner};
}
function confirmed(draft,winner){
 const last=draft.at(-1);
 if(!last||last.result||!decisive(last.skill)||terminal(draft))return draft;
 const result=last.quality==='++'&&last.side===winner?'point':last.quality==='='&&last.side!==winner?'error':null;
 return result?[...draft.slice(0,-1),{...last,result}]:draft;
}
return {skills,grades,canonical,other,decisive,terminal,suggest,allowed,ace,grade,confirmed};
});
