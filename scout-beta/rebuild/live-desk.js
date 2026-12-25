/* Fast input for the existing match. The adapter owns storage, camera timestamps and history. */
(function(root){
'use strict';
root.ScoutLiveDesk=function(api){
 const F=root.ScoutLiveFlow,$=id=>document.getElementById(id);
 const pane=$('deskPane'),sides=['a','b'],zones=[4,3,2,5,6,1],shortcut='QWERTY',skillKey='ASDFGH';
 const tag=side=>side.toUpperCase(),el=(name,text)=>{const x=document.createElement(name);x.textContent=text;return x};
 const players=[],actions=[],grades=[];
 let simple=false;
 let state,selection,auto,pending=null,writer=false,lastEnd=-Infinity;
 function text(id,value){$(id).textContent=value}
 function notify(message=''){$('ldNotice').hidden=!message;text('ldNotice',message)}
 function label(side,id){return state.players[side][id]||{number:id,name:'',role:''}}
 function number(side,id){return label(side,id).number}
 function hiddenMenu(){return !$('ldSheet').open}
 function button(parent,children,run){
  const b=document.createElement('button');b.type='button';b.append(...children);parent.append(b);b.onclick=run;return b;
 }
 for(const side of sides)for(const z of zones){
  const zone=el('span',z),role=el('i',''),num=el('b',''),name=el('small','');
  const btn=button($('ldCourt'+tag(side)),[zone,role,num,name],()=>selectPlayer(side,z));
  btn.dataset.zone=z;players.push({side,z,zone,role,num,name,btn});
 }
 F.skills.forEach((v,i)=>{
  const b=button($('ldSkills'),[el('span',v),el('kbd',skillKey[i])],()=>selectSkill(v));
  b.dataset.skill=v;b.setAttribute('aria-keyshortcuts',skillKey[i]);actions.push(b);
 });
 F.grades.forEach((v,i)=>{
  const b=button($('ldGrades'),[el('b',v==='-'?'−':v),el('span',''),el('kbd',shortcut[i])],()=>grade(v));
  b.dataset.grade=v;b.setAttribute('aria-keyshortcuts',shortcut[i]);grades.push(b);
 });
 function sync(){
  if(!state||!api.visible())return;
  const status=api.status(),changed=writer!==status.write;
  writer=status.write;
  const indicator=$('ldSave');indicator.dataset.mode=!writer?'blocked':status.busy?'busy':'ok';
  indicator.textContent=!writer?'Нет записи':status.busy?'Сохраняю…':status.confirmed?'Сохранено':'Готово';
  indicator.title=status.description;
  $('ldUndo').disabled=!pending&&!status.undo;
  $('ldRedo').disabled=!!pending||!status.redo;
  $('ldBackup').disabled=!status.backup;
  text('ldStorage',status.description+'. Матч хранится в этом браузере. Скачайте JSON до очистки данных.');
  if(changed)paint();
 }
 function layout(){
  const show=simple&&!state.finished&&!state.draft.length&&!pending;
  pane.classList.toggle('ld-simple',show);
  $('ldSimpleHelp').hidden=!show;
  $('ldSimple').hidden=state.finished;
  $('ldSimple').disabled=!!pending||!!state.draft.length;
  $('ldSimple').title=state.draft.length?'Завершите текущий розыгрыш':'Сменить режим записи';
  $('ldSimple').setAttribute('aria-pressed',String(show));
  text('ldSimple',show?'Касания':'Только счёт');
 }
 $('ldSimple').onclick=()=>{simple=!simple;api.setMode(simple);reset()};
 function refresh(){
  state=api.read();auto=F.suggest(state,state.draft);selection={...auto};pending=null;notify();
  for(const s of sides){
   const t=tag(s),serving=state.serving===s&&!state.finished;
   text('ldName'+t,state.teams[s]);
   text('ldScore'+t,state.score[s]);
   text('ldServe'+t,state.finished?'':serving?'Подаёт '+number(s,state.courts[s][1]):'Приём');
   $('ldServe'+t).classList.toggle('ld-serving',serving);
   text('ldRot'+t,state.rotations[s]);
   text('ldPoint'+t,'+ '+state.teams[s]);$('ldPoint'+t).title='Очко команде '+state.teams[s];
  }
  text('ldSet','Партия '+state.set);
  text('ldSets',state.sets.a+' : '+state.sets.b);
  $('ldSets').title='Счёт по партиям';
  $('ldDemo').hidden=$('ldExample').hidden=!state.demo;
  for(const {side,z,role,num,name,btn} of players){
   const id=state.courts[side][z],p=label(side,id),isServer=state.serving===side&&z===1&&!state.finished;
   num.textContent=p.number;name.textContent=p.name;role.textContent=p.role;role.hidden=!p.role;
   btn.dataset.role=p.role;btn.classList.toggle('ld-server',isServer);
   btn.title=[state.teams[side],p.number,p.name,p.description,'зона '+z,isServer?'подаёт':''].filter(Boolean).join(' · ');
   btn.setAttribute('aria-label',btn.title);
  }
  const last=state.last,trail=$('ldTrace'),current=state.draft.length>0;
  trail.replaceChildren();
  text('ldCount',current?'Касания · '+state.draft.length:last?'Очко · '+state.teams[last.winner]:'Первый мяч');
  const log=current?state.draft:last?.contacts||[];
  if(!log.length)trail.textContent=last?'Без касаний':'Начните с оценки подачи';
  for(const c of log.slice(-12)){
   const piece=el('span',number(c.side,c.playerId)+' '+F.canonical(c.skill)+' '+(c.quality||''));
   piece.dataset.team=c.side;trail.append(piece);
  }
  trail.scrollLeft=trail.scrollWidth;
  sync();paint();
 }
 function paint(){
  layout();
  const {side,skill,playerId,winner}=selection;
  const deciding=!!pending||state.finished||!!winner;
  const target=pending?F.other(state.serving):side;
  const ready=!deciding&&F.allowed(state,selection);
  const override=side!==auto.side||skill!==auto.skill||playerId!==auto.playerId;
  pane.dataset.current=target;
  for(const p of players){
   const selected=!deciding&&side===p.side&&playerId===state.courts[p.side][p.z];
   p.btn.setAttribute('aria-pressed',String(selected));
   p.btn.disabled=state.finished||!!winner||!!pending&&p.side!==target||skill==='Блок'&&![2,3,4].includes(p.z);
  }
  let title=skill+' · '+state.teams[side]+(playerId?' · '+number(side,playerId):'');
  let hint=ready?'Поставьте оценку':'Выберите игрока на площадке';
  if(ready&&skill==='Передача'&&playerId===state.setters[side])hint='Связующий выбран · оцените или смените';
  if(!ready&&skill==='Блок')hint='Выберите игрока у сетки';
  if(!ready&&skill==='Защита')hint='Выберите игрока или переключите на блок';
  if(state.finished){
   title=state.done?'Матч завершён':'Партия завершена';
   hint=state.done?'Откройте отчёты или скачайте JSON':'Счёт сохранится в протоколе';
   text('ldProceed',state.done?'Отчёты':state.blocked?'Решение судьи':'Следующая партия');
  }else if(pending){
   title='Эйс · Кто принимал?';hint='Нажмите игрока команды «'+state.teams[target]+'»';
   text('ldProceed','Без игрока');
  }else if(winner){
   title='Очко · '+state.teams[winner];hint='Подтвердите исход из обычного LIVE';
   text('ldProceed','Записать очко');
  }
  text('ldAction',title);text('ldHint',hint);
  $('ldAction').title=title;$('ldHint').title=hint;
  $('ldKeys').hidden=deciding;$('ldDecision').hidden=!deciding;
  $('ldCancel').hidden=!pending;$('ldProceed').disabled=!state.finished&&!writer;
  $('ldReset').hidden=deciding||!override;$('ldGuide').hidden=!$('ldReset').hidden;
  for(const b of actions){
   const k=b.dataset.skill;
   b.setAttribute('aria-pressed',String(k===skill));
   b.disabled=k==='Подача'&&!!state.draft.length;
  }
  const first=skill==='Подача'?'Эйс':F.decisive(skill)?'Очко':'Отлично';
  const names=[first,'Хорошо','Средне','Нейтр.','Плохо','Ошибка'];
  for(const [i,b] of grades.entries()){
   b.querySelector('span').textContent=names[i];
   b.disabled=!writer||!ready;
   b.title=names[i]+(i===5?' · очко сопернику':i===0&&F.decisive(skill)?' · очко своей команде':' · игра продолжается');
  }
  for(const s of sides)$('ldPoint'+tag(s)).disabled=!writer||deciding;
 }
 function selectPlayer(side,z){
  const playerId=state.courts[side][z];notify();
  if(pending){if(side!==state.serving)commitAce(playerId);return}
  if(!selection.skill||state.finished)return;
  let skill=selection.skill;
  if(skill==='Подача'&&(side!==state.serving||z!==1))skill=side===state.serving?'Атака':'Приём';
  if(skill==='Блок'&&![2,3,4].includes(z))return;
  selection={side,playerId,skill};paint();
 }
 function selectSkill(skill){
  if(pending||!selection.skill||state.finished||skill==='Подача'&&state.draft.length)return;
  notify();
  if(skill==='Подача'){reset();return}
  let {side,playerId}=selection;
  if(selection.skill==='Подача'){
   side=['Приём','Блок','Защита'].includes(skill)?F.other(state.serving):state.serving;
   playerId=null;
  }
  if(skill!==selection.skill&&selection.skill==='Передача'&&playerId===auto.playerId)playerId=null;
  if(skill==='Передача'&&!playerId&&state.setters[side]!==state.draft.at(-1)?.playerId)playerId=state.setters[side]||null;
  selection={skill,side,playerId};
  if(!F.allowed(state,selection))selection.playerId=null;
  paint();
 }
 function put(next){
  if(!writer)return;
  try{
   api.commit(next);
   if(next.winner)lastEnd=performance.now();
  }catch(e){notify(e.message)}
 }
 function grade(quality){
  if(!writer||pending||!F.allowed(state,selection)||performance.now()-lastEnd<240)return;
  try{
   const next=F.grade(state,state.draft,selection,quality,api.stamp());
   if(next.awaitReceiver){pending=next;sync();paint()}else put(next);
  }catch(e){notify(e.message)}
 }
 function commitAce(id){
  if(!pending)return;
  try{put(F.ace(state,id,pending.time,api.stamp()))}catch(e){notify(e.message)}
 }
 function reset(){pending=null;selection={...auto};notify();sync();paint()}
 function history(redo){
  if(pending){reset();return}
  const before=state;
  api.history(redo);
  lastEnd=-Infinity;
  if(before===state||redo)return;
  // Restore the player when re-grading the last touch is the obvious correction.
  const fromRally=!before.draft.length&&before.last&&state.last?.id!==before.last.id;
  const previous=before.draft.length?before.draft:fromRally?before.last.contacts:null;
  if(previous?.length!==state.draft.length+1||state.finished||state.set!==before.set)return;
  const last=previous.at(-1),pick={side:last.side,playerId:last.playerId,skill:F.canonical(last.skill)};
  if(F.allowed(state,pick)){selection=pick;paint()}
 }
 for(const side of sides)$('ldPoint'+tag(side)).onclick=()=>{
  if(performance.now()-lastEnd>=300)put({contacts:F.confirmed(state.draft,side),winner:side});
 };
 $('ldUndo').onclick=()=>history(false);$('ldRedo').onclick=()=>history(true);
 $('ldReset').onclick=$('ldCancel').onclick=reset;
 $('ldProceed').onclick=()=>{
  if(state.finished)api.go(state.done?'analysis':state.blocked?'sets':'next');
  else if(pending)commitAce(null);
  else if(selection.winner)put({contacts:state.draft,winner:selection.winner});
 };
 const tool=$('ldTool'),body=$('ldToolBody');
 let displaced=null;
 function restoreTool(){
  if(displaced){displaced.slot.replaceWith(displaced.panel);displaced=null}
  body.replaceChildren();body.className='';
 }
 tool.addEventListener('close',restoreTool);
 $('ldToolClose').onclick=()=>tool.close();
 function openTool(name){
  restoreTool();text('ldToolNotice','');
  if(name==='timeout'){
   text('ldToolTitle','Кто берёт тайм-аут?');body.className='ld-menu-grid';
   for(const side of sides){
    const used=state.timeouts[side];
    const b=button(body,[el('b',state.teams[side]),el('div','Осталось '+(2-used)+' из 2')],()=>{
     try{api.timeout(side);tool.close()}catch(e){text('ldToolNotice',e.message)}
    });
    b.disabled=used>=2||state.finished||!!state.draft.length||!writer;
   }
   if(state.draft.length)text('ldToolNotice','Сначала завершите розыгрыш.');
  }else{
   const panel=$(name==='subs'?'subsSection':'journalSection'),slot=document.createComment('live tool');
   text('ldToolTitle',panel.querySelector('h2').textContent);panel.replaceWith(slot);body.append(panel);
   displaced={slot,panel};
  }
  tool.showModal();
 }
 function sheet(tips){
  text('ldSheetTitle',tips?'Как вести матч':'Управление матчем');
  $('ldMenuBody').hidden=tips;$('ldTipsBody').hidden=!tips;
  if(hiddenMenu())$('ldSheet').showModal();
  $('ldSheet').scrollTop=0;$('ldClose').focus({preventScroll:true});
 }
 $('ldMenu').onclick=()=>sheet(false);
 $('ldTips').onclick=$('ldGuide').onclick=$('ldHelp').onclick=()=>sheet(true);
 $('ldClose').onclick=()=>$('ldSheet').close();
 $('ldBackup').onclick=()=>api.backup();
 for(const b of pane.querySelectorAll('[data-go]'))b.onclick=()=>{
  if(!hiddenMenu())$('ldSheet').close();
  if(['subs','events','timeout'].includes(b.dataset.go))openTool(b.dataset.go);
  else api.go(b.dataset.go);
 };
 document.addEventListener('keydown',e=>{
  if(!api.visible()||e.defaultPrevented||e.altKey||e.isComposing||document.querySelector('dialog[open]')||
     e.target.closest?.('input,textarea,select,[contenteditable]'))return;
  const key=e.code.replace(/^Key/,'');
  const mod=e.ctrlKey||e.metaKey;
  if(pane.classList.contains('ld-simple')&&!mod&&key!=='Backspace')return;
  let fn;
  if(mod&&['Z','Y'].includes(key)||!mod&&key==='Backspace')fn=()=>$((key==='Y'||e.shiftKey)?'ldRedo':'ldUndo').click();
  else if(mod)return;
  else if(key==='Escape')fn=reset;
  else if(/^(Digit|Numpad)[1-6]$/.test(key))fn=()=>selectPlayer(pending?F.other(state.serving):selection.side,+key.at(-1));
  else if(key.length===1&&shortcut.includes(key))fn=()=>grades[shortcut.indexOf(key)].click();
  else if(key.length===1&&skillKey.includes(key))fn=()=>actions[skillKey.indexOf(key)].click();
  else if(['ArrowLeft','ArrowRight'].includes(key)&&!pending&&selection.skill)fn=()=>{
   const side=key==='ArrowLeft'?'a':'b';
   if(side!==selection.side){
    selection={side,skill:selection.skill==='Подача'?'Приём':selection.skill,playerId:null};paint();
   }
  };
  if(fn){e.preventDefault();if(!e.repeat)fn()}
 });
 return {sync,refresh,mode(value){simple=value},close(){
  if(tool.open){tool.close();restoreTool()}
  if(!hiddenMenu())$('ldSheet').close();
 }};
};
})(globalThis);
