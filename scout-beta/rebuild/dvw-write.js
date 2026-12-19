/* VolleyScout DVW writer (profiles P5/P6). Wire-format references, not source dependencies:
 * https://datavolley.openvolley.org/reference/dv_read.html
 * https://datavolley.openvolley.org/reference/dv_write.html
 * Exports a complete indoor match: contacts with Data Volley skill codes and evaluations,
 * end zones, attack subtype, number of blockers, substitutions (c-codes), timeouts (T),
 * setter positions, penalty points and video time. P6 adds raw attack/call codes, serve type,
 * start zone, end subzone, and in-bounds serve/attack/set raster coordinates. Fields Data Volley cannot carry
 * (cards, notes, schematic half-court points, local pass labels) are listed in `omitted`
 * instead of being silently dropped. P6 reports coordinate quantization and unsupported
 * reception/dig/block physical points. Original Data Volley 4 compatibility is not certified.
 */
(function(root,factory){
 'use strict';
 if(typeof module==='object'&&module.exports)module.exports=factory(require('./match.js'),require('./engine.js'),require('./dvw-preview.js'));
 else root.ScoutDvwWrite=factory(root.ScoutMatch,root.ScoutEngine,root.ScoutDvwPreview);
})(globalThis,function(M,E,D){
 'use strict';
 const sides=['a','b'],zones=['1','2','3','4','5','6'],prefix={a:'*',b:'a'};
 const roles={player:'',universal:'',libero:'1',outside:'2',opposite:'3',middle:'4',setter:'5'};
 const skillCodes={serve:'S','Подача':'S',receive:'R','Приём':'R',set:'E','Передача':'E',attack:'A','Атака':'A',block:'B','Блок':'B',dig:'D','Защита':'D'};
 const grades={'++':'#','+':'+','/':'/','-':'-','=':'=','!':'!'};
 const attackSubtype={power:'H',roll:'P',tip:'T',other:'~'};
 const known=new Set(['side','playerId','skill','quality','result','zone','origin','target','passType','combination','blockPartners','blockCount','attackType','videoTimeSec','attackCode','setterCall','serveType','startZone','endSubzone','courtOrigin','courtTarget']);
 const omittedLabels={courtOrigin:'точка начала касания полного поля: DVW не подтверждает такую семантику для этого навыка',courtTarget:'точка окончания касания полного поля: DVW не подтверждает такую семантику для этого навыка',courtCoordinatePrecision:'точки полного поля (округлены до целочисленной сетки DVW)',origin:'точки «Откуда» на схеме половины поля',target:'точки «Куда» на схеме половины поля',passType:'тип передачи',combination:'комбинация',junction:'стыки зон (выгружена первая зона стыка)',annotation:'карточки, травмы и заметки журнала',redesignation:'переназначение либеро',grade:'оценка ++ без очка у подачи/атаки/блока (выгружена как +)',quality:'оценка, расходящаяся с исходом (выгружен код исхода)',blockPartners:'имена партнёров двойного блока (число сохранено; личности — только в исходном JSON)',role:'смена амплуа между партиями (сохранено первое)',videoPrecision:'дробное время видео (округлено до секунды)'};
 const pad=n=>String(n).padStart(2,'0'),pair=s=>pad(s.a)+':'+pad(s.b);
 const semi=(...parts)=>parts.join(';');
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
 function writeWithReport(match,{teamNames,date='',time=''}={}){
  if(!M||!E||!match)fail('матч не выбран');
  if(!Array.isArray(match.sets)||!match.sets.length)fail('незавершённый матч');
  if(match.incompleteDecision)fail('технический результат матча не представим в DVW');
  if(match.sets.reduce((sum,s)=>sum+(Array.isArray(s.events)?s.events.length:0),0)>2000)fail('слишком много событий');
  let summary;try{summary=M.validateSnapshot(match)}catch{fail('некорректный протокол матча')}
  if(!summary.finished||summary.sets.some(s=>!s.finished||s.incomplete))fail('незавершённый матч');
  if(!sides.every(k=>match.rosters[k].length<=20))fail('слишком большая заявка');
  if(typeof date!=='string'||typeof time!=='string')fail('недопустимая дата или время');
  const [stamp,clock]=metadata(date,time);
  const title={a:field(teamNames?.a),b:field(teamNames?.b)};
  if(title.a.toLowerCase()===title.b.toLowerCase())fail('названия команд совпадают');
  const byId={a:new Map(),b:new Map()},omitted=new Map();
  const omit=(key,n=1)=>omitted.set(key,(omitted.get(key)||0)+n);
  for(const side of sides){
   const nums=new Set();
   for(const p of match.rosters[side]){
    if(!/^\d{1,2}$/.test(String(p.number))||Number(p.number)<1||Number(p.number)>99||nums.has(Number(p.number)))fail('уникальные игровые номера должны быть от 1 до 99');
    nums.add(Number(p.number));byId[side].set(p.id,{number:Number(p.number),name:field(p.name),role:roleOf(p)});
   }
  }
  const scoreRows=[],scoutRows=[],attackCodes=new Set(),setterCalls=new Set();let proMetadata=false;
  function jersey(side,id){const player=byId[side].get(id);if(!player)fail('игрок отсутствует в заявке');return player.number}
  const setterZoneOf=snap=>side=>{const z=snap.setterRotation?.[side];return z?String(z):''};
  // Player columns show who is actually on court, the Libero included (as in the P4 profile).
  function row(code,n,court,setterZone,{phase='',video='',coords=['','','']}={}){
   scoutRows.push(semi(code,phase,'','',...coords,'',n,setterZone('a'),setterZone('b'),'',video,'',
    ...sides.flatMap(side=>zones.map(z=>jersey(side,court[side][z]))),''));
  }
  function announceSetter(side,n,lineups,court,setterZone,opening){
   const z=setterZone(side);if(!z)return;
   if(opening)row(prefix[side]+'P'+pad(jersey(side,lineups[side][z]))+'>LUp',n,court,setterZone);
   row(prefix[side]+'z'+z+(opening?'>LUp':''),n,court,setterZone);
  }
  const courtOf=state=>({a:E.onCourt(state,'a'),b:E.onCourt(state,'b')});
  function contactCode(c,outcome,rally,ci){
   const skill=Object.hasOwn(skillCodes,c.skill)?skillCodes[c.skill]:null;if(!skill)fail('неподдерживаемое касание');
   for(const [name,value] of Object.entries(c))if(value!==undefined&&value!==null&&value!==''&&!known.has(name))fail('неподдерживаемое поле '+name);
   const terminal=skill==='S'||skill==='A'||skill==='B';
   let grade;
   if(outcome==='point'){grade='#';if(c.quality!==undefined&&c.quality!=='++')omit('quality')}
   else if(outcome==='error'){grade='=';if(c.quality!==undefined&&c.quality!=='=')omit('quality')}
   else if(outcome==='blocked')grade='/';
   else{
    if(c.quality===undefined||c.quality===null)fail('у касания нет оценки (Data Volley требует оценку каждого кода)');
    if(!Object.hasOwn(grades,c.quality))fail('неизвестная оценка касания');
    grade=grades[c.quality];if(terminal&&grade==='#'){grade='+';omit('grade')}
   }
   let endZone='~';
   if(c.zone){const z=String(c.zone),m=/^стык (\d)\/\d$/.exec(z);if(/^[1-9]$/.test(z))endZone=z;else if(m){endZone=m[1];omit('junction')}}
   const subtype=skill==='A'&&c.attackType?attackSubtype[c.attackType]||'~':'~';
   let players='~';
   if(skill==='B'){players=String(E.blockCount(c));if(players==='2'&&c.blockPartners?.length)omit('blockPartners')}
   if(skill==='A'){const next=rally.contacts[ci+1];if(next&&next.side!==c.side&&['block','Блок'].includes(next.skill))players=String(E.blockCount(next))}
   for(const name of ['origin','target','passType','combination'])if(c[name]!==undefined&&c[name]!==null&&c[name]!=='')omit(name);
   if(c.attackCode)attackCodes.add(c.attackCode);if(c.setterCall)setterCalls.add(c.setterCall);
   const combo=c.attackCode||c.setterCall||'~~',type=c.serveType||'~',start=c.startZone||'~',subzone=c.endSubzone||'~';
   if(type!=='~'||combo!=='~~'||start!=='~'||subzone!=='~')proMetadata=true;
   // combination(2) set target(1) start(1) end(1) subzone(1) subtype(1) players(1)
   const ext=(combo+'~'+start+endZone+subzone+subtype+players).replace(/~+$/,'');
   return prefix[c.side]+pad(jersey(c.side,c.playerId))+skill+type+grade+ext;
  }
  function coordinates(c){
   const coord=key=>{
    const point=c[key];if(!point)return '';
    if(!['S','A','E'].includes(skillCodes[c.skill])){omit(key);return ''}
    const wire=D.pointWireIndex(point,c.side),decoded=D.pointFromWireIndex(wire,c.side);
    if(Math.abs(decoded.x-point.x)>1e-12||Math.abs(decoded.y-point.y)>1e-12)omit('courtCoordinatePrecision');
    proMetadata=true;return wire;
   };
   const start=coord('courtOrigin'),end=coord('courtTarget');
   return start||end?[start||'-1-1','-1-1',end||'-1-1']:['','',''];
  }
  for(const [si,set] of match.sets.entries()){
   const n=si+1;
   for(const side of sides){
    for(const p of set.initial.rosters[side]){
     const original=byId[side].get(p.id);
     if(!original)fail('игрок отсутствует в заявке');
     const first=match.sets[0].initial.rosters[side].find(x=>x.id===p.id);if(first&&roleOf(first)!==roleOf(p))omit('role');
     if(!/^\d{1,2}$/.test(String(p.number))||Number(p.number)!==original.number||field(p.name)!==original.name)fail('изменение имени или номера между партиями не поддерживается');
    }
   }
   const state=E.derive(set);
   if(state.score.a>99||state.score.b>99)fail('счёт партии превышает 99 очков');
   const openingServe=state.rallies.find(r=>r.reason!=='penalty')?.contacts[0];
   if(!openingServe||skillCodes[openingServe.skill]!=='S'||openingServe.side!==set.initial.firstServer)fail('не записана первая подача партии '+n);
   // Partial scores at 8/16/21 for 25-point sets, as in Data Volley set summaries.
   const partial=[];if(set.initial.target===25)for(const mark of [8,16,21]){const hit=state.rallies.find(r=>Math.max(r.after.score.a,r.after.score.b)>=mark);partial.push(hit?hit.after.score.a+'-'+hit.after.score.b:'')}else partial.push('','','');
   scoreRows.push(semi('True',...partial,state.score.a+'-'+state.score.b,'',''));
   const initial=E.derive({...set,events:[]}),first={lineups:initial.lineups,onCourt:courtOf(initial),setterRotation:{a:E.setterRotation(set,initial,'a'),b:E.setterRotation(set,initial,'b')}};
   const openingSetter=setterZoneOf(first);
   for(const side of sides)announceSetter(side,n,first.lineups,first.onCourt,openingSetter,true);
   let rallyIndex=0,prefixSet={...set,events:[]},lastSetter={a:openingSetter('a'),b:openingSetter('b')},lastLineups=JSON.parse(JSON.stringify(first.lineups));
   // Rally setter zones come from the engine snapshot; journal rows recompute the court.
   for(const event of set.events){
    prefixSet={...prefixSet,events:[...prefixSet.events,event]};
    if(event.type==='rally'){
     const rally=state.rallies[rallyIndex++],setter=setterZoneOf(rally.before);
     if(rally.contacts.length>64)fail('слишком много касаний в розыгрыше');
     try{E.validateTerminal(rally.contacts);E.validateContactSequence(rally.contacts,rally.before.onCourt)}catch{fail('спорная последовательность касаний в партии '+n)}
     const outcomes=E.contactOutcomes(rally.contacts);
     for(const [ci,c] of rally.contacts.entries()){
      const phase=outcomes[ci]==='point'?(c.side===rally.before.serving?'p':'s'):'';
      const video=Number.isFinite(c.videoTimeSec)&&c.videoTimeSec>=0?String(Math.round(c.videoTimeSec)):'';if(video&&Number(video)!==c.videoTimeSec)omit('videoPrecision');
      row(contactCode(c,outcomes[ci],rally,ci),n,rally.before.onCourt,setter,{phase,video,coords:coordinates(c)});
     }
     row(prefix[rally.winner]+'p'+pair(rally.after.score),n,rally.before.onCourt,setter);
     const after=setterZoneOf(rally.after);
     if(rally.before.serving!==rally.after.serving)announceSetter(rally.winner,n,rally.after.lineups,rally.after.onCourt,after,false);
     lastSetter={a:after('a'),b:after('b')};lastLineups=rally.after.lineups;
     continue;
    }
    // Lineup-affecting and journal events: compare the court before and after the event.
    const now=E.derive(prefixSet),lineups=now.lineups,court=courtOf(now),setter=side=>{const z=E.setterRotation(prefixSet,now,side);return z?String(z):''};
    if(event.type==='annotation'&&event.kind==='timeout')row(prefix[event.side]+'T',n,court,setter);
    else if(event.type==='annotation'&&event.kind!=='timeout'&&!(event.enforced&&event.replacementId))omit('annotation');
    else if(event.type==='liberoRedesignation')omit('redesignation');
    for(const side of sides)for(const z of zones){
     const out=lastLineups[side][z],inn=lineups[side][z];
     if(out!==inn)row(prefix[side]+'c'+pad(jersey(side,out))+':'+pad(jersey(side,inn)),n,court,setter);
    }
    for(const side of sides)if(setter(side)&&setter(side)!==lastSetter[side])row(prefix[side]+'z'+setter(side),n,court,setter);
    lastSetter={a:setter('a'),b:setter('b')};lastLineups=JSON.parse(JSON.stringify(lineups));
   }
   const finalSetter=side=>{const z=E.setterRotation(set,state,side);return z?String(z):''};
   row('**'+n+'set',n,courtOf(state),finalSetter);
  }
  while(scoreRows.length<5)scoreRows.push('True;;;;;;');
  function teamRow(side){return semi(side==='a'?'H':'V',title[side],summary.won[side],'','','','')}
  function players(side){
   return match.rosters[side].map((p,i)=>{
    const who=byId[side].get(p.id),starts=Array.from({length:5},(_,j)=>{
     const set=match.sets[j],lineup=set?.initial.lineups[side];if(!lineup)return '';
     const z=zones.find(z=>lineup[z]===p.id);if(z)return z;
     // Data Volley marks players who entered a set with '*'.
     return set.events.some(e=>e.type==='substitution'&&e.side===side&&e.inId===p.id||e.type==='libero'&&e.side===side&&(e.liberoId===p.id||e.inId===p.id))?'*':'';
    });
    const setRole=match.sets[0]?.initial.rosters[side].find(x=>x.id===p.id);
    return semi('0',who.number,i+1,...starts,(side==='a'?'H':'V')+'-'+who.number,who.name,'','','',roles[setRole?roleOf(setRole):who.role],'False','','','','','');
   });
  }
  const body=['[3DATAVOLLEYSCOUT]','FILEFORMAT: 2.0','GENERATOR-IDP: VolleyScout','GENERATOR-PRG: VolleyScout','GENERATOR-REL: '+(proMetadata?'P6':'P5'),
   '[3MATCH]',semi(stamp,clock,'','','','','','','UTF-8','1','Z','0',''),
   '[3TEAMS]',...sides.map(teamRow),'[3MORE]',';;;;;;',';0;0;','[3COMMENTS]',
   '[3SET]',...scoreRows,'[3PLAYERS-H]',...players('a'),'[3PLAYERS-V]',...players('b'),
   // The codebook contains only the observed raw codes as descriptions, never fabricated
   // tempo, attacker position, target, or setter path. This permits reference lookup.
   '[3ATTACKCOMBINATION]',...[...attackCodes].sort().map(code=>semi(code,'','','',code,'','','','-','','')),
   '[3SETTERCALL]',...[...setterCalls].sort().map(code=>semi(code,'',code,'','','','','','','','')),'[3WINNINGSYMBOLS]','[3RESERVE]','[3SCOUT]',...scoutRows];
  if(body.length>40000)fail('слишком много строк');
  const text=body.join('\r\n')+'\r\n';
  if(new TextEncoder().encode(text).length>4*1024*1024)fail('слишком большой файл');
  return {text,omitted:[...omitted].map(([key,count])=>({key,label:omittedLabels[key]||key,count}))};
 }
 const write=(match,options)=>writeWithReport(match,options).text;
 return Object.freeze({write,writeWithReport});
});
