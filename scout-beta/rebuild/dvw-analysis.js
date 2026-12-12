/* Conservative DVW ledger import. Raw codes and non-score rows are not reinterpreted
 * as VolleyScout actions. All scores must match explicit point and set markers.
 * Format observations: OpenVolley dv_read/dv_write and their published examples.
 */
(function(root,factory){
 'use strict';
 if(typeof module==='object'&&module.exports)module.exports=factory(require('./dvw-preview.js'),require('./match.js'),require('./engine.js'),()=>require('./dvw-write.js'));
 else root.ScoutDvwAnalysis=factory(root.ScoutDvwPreview,root.ScoutMatch,root.ScoutEngine,()=>root.ScoutDvwWrite);
})(globalThis,function(D,M,E,writer){
 'use strict';
 const skills=Object.freeze({S:'Подача',R:'Приём',E:'Передача',A:'Атака',B:'Блок',D:'Защита',F:'Свободный мяч'});
 const scoreCode=/^([*a])p(\d{2}):(\d{2})$/;
 const endCode=/^\*\*([1-5])set$/i;
 const playerCode=/^([*a])(\d{2})([SREABDF])([A-Z~])([#=+!/-])/;
 const pseudoCode=/^[*a]\$\$/;
 const same=(a,b)=>a[0]===b[0]&&a[1]===b[1];
 const equal=(a,b)=>a.length===b.length&&a.every((x,i)=>same(x,b[i]));
 function fail(code,row){throw Object.assign(Error(code),{code,line:row?.line??null})}
 function build(input,{encoding='utf-8'}={}){
  const {sections,records,metadata}=D.scan(input,{encoding,allowTrailingNul:true});
  if(!records.has('3SCOUT'))fail('MISSING_SCOUT');
  const match=records.get('3MATCH')[0]?.text.split(';')??[];
  if(match[9]==='0'||match[9]==='2')fail('DVW_NOT_INDOOR',records.get('3MATCH')[0]);
  const teams=metadata.teams.slice(0,2).map(x=>x.text.split(';')[1]?.trim()||'');
  if(teams.length!==2||teams.some(x=>!x))fail('DVW_TEAMS');
  const scoreRows=records.get('3SCOUT'),closed=scoreRows.reduce((n,r)=>n+Number(endCode.test(r.text.split(';',1)[0])),0);
  const scores=[],contacts=[],points=[],rawEvents=[],ignored={},diagnostics=[];
  const wins=[0,0];
  const targetFor=set=>set===5||set===3&&closed===3&&wins[0]===1&&wins[1]===1?15:25;
  const pointWins=(x,target)=>Math.max(...x)>=target&&Math.abs(x[0]-x[1])>=2;
  let score=[0,0],previousPointLine=0,setIndex=1,setRows=0,pending=[],nextStart=0;
  for(const row of scoreRows){
   const cols=row.text.split(';'),code=cols[0],scored=scoreCode.exec(code),ended=endCode.exec(code),player=playerCode.exec(code);
   if(scored){
    const side=scored[1]==='*'?'a':'b',after=[Number(scored[2]),Number(scored[3])],expected=score.slice();expected[side==='a'?0:1]++;
    if(setIndex>5||pointWins(score,targetFor(setIndex))||!same(after,expected))fail('DVW_SCORE_SEQUENCE',row);
    const rally=points.length-nextStart+1;
    const point={set:setIndex,rally,side,before:score,after,line:row.line,contacts:pending};
    for(const c of pending)c.rally=rally;
    pending=[];points.push(point);score=after;previousPointLine=row.line;setRows++;
   }else if(ended){
    if(Number(ended[1])!==setIndex||!setRows||pending.length)fail('DVW_SET_SEQUENCE',row);
    const target=targetFor(setIndex);
    if(!pointWins(score,target))fail('DVW_SET_SCORE',row);
    const winner=score[0]>score[1]?0:1;wins[winner]++;
    if(wins[winner]>=3&&setIndex<closed)fail('DVW_MATCH_SCORE',row);
    scores.push({set:setIndex,score,rallies:setRows,line:row.line});
    setIndex++;score=[0,0];nextStart=points.length;setRows=0;previousPointLine=row.line;
   }else if(player){
    if(setIndex>5)fail('DVW_SET_SEQUENCE',row);
    const video=cols[12]??'',videoSeconds=/^\d{1,5}(?:\.\d{1,3})?$/.test(video)?Number(video):null;
    const c={set:setIndex,rally:null,side:player[1]==='*'?'a':'b',jersey:Number(player[2]),skill:player[3],type:player[4],evaluation:player[5],videoSeconds,line:row.line,code};
    if(c.jersey===0)fail('DVW_PLAYER',row);
    pending.push(c);contacts.push(c);
   }else{
    if(/^[*a]p/.test(code)||/^\*\*\d+set$/i.test(code))fail('DVW_BAD_MARKER',row);
    const key=pseudoCode.test(code)?'pseudoPlayer':/^[*a](?:P\d{2}|z[1-6])(?:>|$)/.test(code)?'lineup':/^[*a]c\d{2}:\d{2}/.test(code)?'substitution':/^[*a]T/.test(code)?'timeout':'unclassified';
    ignored[key]=(ignored[key]||0)+1;rawEvents.push({set:setIndex<=5?setIndex:null,type:key,line:row.line,code,raw:row.text});
   }
  }
  if(!scores.length||setRows||pending.length)fail('DVW_INCOMPLETE',{line:previousPointLine||null});
  const declared=[];
  for(const row of (records.get('3SET')||[])){
   const value=(row.text.split(';')[4]||'').trim();
   if(!value)continue;
   const pair=/^(\d{1,2})-(\d{1,2})$/.exec(value)||/^(\d{1,2}):(\d{1,2})$/.exec(value);
   if(!pair)fail('DVW_DECLARED_SCORE',row);
   declared.push([Number(pair[1]),Number(pair[2])]);
  }
  if(declared.length&&!equal(declared,scores.map(x=>x.score)))fail('DVW_DECLARED_MISMATCH');
  if(!declared.length)diagnostics.push('DVW_NO_DECLARED_SCORE');
  const won=wins;
  if((scores.length>3?Math.max(...won)!==3:![2,3].includes(Math.max(...won)))||won[0]===won[1]||((won[0]>won[1])!==(scores.at(-1).score[0]>scores.at(-1).score[1])))fail('DVW_MATCH_SCORE');
  const sourceRosters={a:[],b:[]};
  for(const [side,key] of [['a','3PLAYERS-H'],['b','3PLAYERS-V']]){
   const rows=records.get(key)||[];
   sourceRosters[side]=rows.map(({line,text})=>{const f=text.split(';');return {line,number:f[1]||'',label:[f[9],f[10],f[11]].filter(Boolean).join(' '),role:f[13]||'',firstZones:f.slice(3,8)}});
  }
  const scoutProfile=records.get('3DATAVOLLEYSCOUT').some(x=>x.text==='GENERATOR-PRG: VolleyScout');
  return {format:'dvw-analysis-v1',encoding,teams,scores,points,contacts,rawEvents,sourceRosters,won,ignored,diagnostics,scoutProfile,sectionCount:sections.length};
 }
 // Converting an interchange file to a native match is a separate, optional
 // action. Restrict it to this app's explicit export profile and validate all
 // journal and on-court assertions before producing a standalone JSON.
 async function toMatch(input,{encoding='utf-8'}={}){
  const summary=build(input,{encoding});
  const unsupported=summary.rawEvents.find(r=>r.type!=='lineup'||!/^[*a](?:P\d{2}>LUp|z[1-6](?:>LUp)?)$/.test(r.code));
  if(!summary.scoutProfile||unsupported)fail('DVW_NATIVE_UNSUPPORTED',unsupported);
  const {records}=D.scan(input,{encoding,allowTrailingNul:true});
  // A generator label never authorizes dropping other vendor data.
  const allowedSections=new Set(['3DATAVOLLEYSCOUT','3MATCH','3TEAMS','3MORE','3COMMENTS','3SET','3PLAYERS-H','3PLAYERS-V','3ATTACKCOMBINATION','3SETTERCALL','3WINNINGSYMBOLS','3RESERVE','3SCOUT']);
  for(const [key,rows] of records){
   if(!allowedSections.has(key)||(['3COMMENTS','3ATTACKCOMBINATION','3SETTERCALL','3WINNINGSYMBOLS','3RESERVE'].includes(key)&&rows.length))fail('DVW_NATIVE_UNSUPPORTED',rows[0]);
  }
  const header=records.get('3MATCH'),matchFields=header[0]?.text.split(';')||[];
  if(header.length!==1||matchFields[9]!=='1'||matchFields[10]!=='Z')fail('DVW_NATIVE_UNSUPPORTED',header[0]);
  const teamRows=records.get('3TEAMS');
  if(teamRows.length!==2)fail('DVW_NATIVE_UNSUPPORTED',teamRows[2]);
  for(const [i,row] of teamRows.entries()){
   const f=row.text.split(';');
   if(f[0]!==['H','V'][i]||f[2]!==String(summary.won[i])||f.slice(3).some(Boolean))fail('DVW_NATIVE_UNSUPPORTED',row);
  }
  const nativeSkills={S:'serve',R:'receive',E:'set',A:'attack',B:'block',D:'dig'};
  const positions={'':'player','1':'libero','2':'outside','3':'opposite','4':'middle','5':'setter'};
  const qualities={'#':'++','+':'+','-':'-','=':'='};
  const sides=['a','b'],rosters={},lineups=[];
  if(summary.points.length>1000||summary.contacts.length>20000)fail('DVW_NATIVE_UNSUPPORTED');
  for(const [side,tag] of [['a','H'],['b','V']]){
   const people=records.get('3PLAYERS-'+tag)||[],ids=new Set();
   if(people.length<6||people.length>20)fail('DVW_NATIVE_UNSUPPORTED');
   rosters[side]=people.map(row=>{
    const v=row.text.split(';'),n=Number(v[1]),role=Object.hasOwn(positions,v[13]||'')?positions[v[13]||'']:null,name=v[9]?.trim();
    if(!/^\d{1,2}$/.test(v[1])||!n||ids.has(n)||!name||name.length>120||!role||v[10]||v[11]||v[12])fail('DVW_NATIVE_UNSUPPORTED',row);
    ids.add(n);const id=side.toUpperCase()+'-'+n;
    for(let i=0;i<summary.scores.length;i++){
     if(!lineups[i])lineups[i]={a:{},b:{}};
     const z=v[3+i];if(z){if(!/^[1-6]$/.test(z)||lineups[i][side][z])fail('DVW_NATIVE_UNSUPPORTED',row);lineups[i][side][z]=id}
    }
    return {id,number:n,name,role:role==='libero'?'libero':'field',position:role==='libero'?'player':role};
   });
  }
  const lookup=new Map(records.get('3SCOUT').map(r=>[r.line,r.text.split(';')]));
  for(const row of summary.rawEvents){
   const f=lookup.get(row.line),side=row.code[0]==='*'?'a':'b',zoneText=f[side==='a'?9:10];
   const num=Number(f[(side==='a'?14:20)+Number(zoneText)-1]);
   const setter=rosters[side].find(p=>p.position==='setter');
   if(!setter||!(/^[1-6]$/).test(zoneText)||num!==setter.number)fail('DVW_NATIVE_UNSUPPORTED',row);
   if(row.code[1]==='P'?Number(row.code.slice(2,4))!==setter.number:row.code[2]!==zoneText)fail('DVW_NATIVE_UNSUPPORTED',row);
  }
  let match=M.newMatch({rosters,bestOf:Math.max(...summary.won)===3?5:3});
  for(const entry of summary.scores){
   const points=summary.points.filter(p=>p.set===entry.set),opening=points[0]?.contacts[0],court=lineups[entry.set-1];
   if(!opening||opening.skill!=='S'||!sides.every(k=>Object.keys(court[k]).length===6))fail('DVW_NATIVE_UNSUPPORTED',opening);
   try{match=M.startSet(match,{lineups:court,firstServer:opening.side})}catch{fail('DVW_NATIVE_UNSUPPORTED',opening)}
   for(const p of points){
    const contacts=p.contacts.map((c,i)=>{
     const skill=nativeSkills[c.skill],quality=qualities[c.evaluation];
     if(!skill||!quality||c.type!=='~'||c.videoSeconds!==null||c.code.length!==6)fail('DVW_NATIVE_UNSUPPORTED',c);
     const terminal=['serve','attack','block'].includes(skill),result=terminal&&c.evaluation==='#'?'point':terminal&&c.evaluation==='='?'error':undefined;
     if(result&&(i!==p.contacts.length-1||(result==='point'?c.side!==p.side:c.side===p.side)))fail('DVW_NATIVE_UNSUPPORTED',c);
     return {side:c.side,playerId:c.side.toUpperCase()+'-'+c.jersey,skill,quality,...(result?{result}:{})};
    });
    try{
     const set=match.sets.at(-1),state=E.derive(set);
     if(!same([state.score.a,state.score.b],p.before))throw Error();
     const onCourt=Object.fromEntries(sides.map(side=>[side,E.onCourt(state,side)]));
     for(const line of [...p.contacts.map(c=>c.line),p.line]){
      const raw=lookup.get(line);
      if(!raw||raw.slice(3,8).some(Boolean)||raw[11]||raw[12]||raw[13]||raw.slice(26).some(Boolean))throw Error();
      const names=sides.flatMap(k=>['1','2','3','4','5','6'].map(z=>Number(onCourt[k][z]?.split('-').at(-1))));
      if(names.some((v,i)=>!v||v!==Number(raw[14+i])))throw Error();
     }
     E.validateContactSequence(contacts,onCourt);
     match=M.appendRally(match,{id:'dvw-'+p.set+'-'+p.rally,winner:p.side,contacts});
    }catch{fail('DVW_NATIVE_UNSUPPORTED',p)}
   }
  }
  try{const state=M.validateSnapshot(match);if(!state.finished||state.won.a!==summary.won[0]||state.won.b!==summary.won[1])throw Error()}
  catch{fail('DVW_NATIVE_UNSUPPORTED')}
  const teamNames={a:summary.teams[0],b:summary.teams[1]};
  // The profile is safe only when every byte can be produced from retained
  // match data and permitted date/time. Unrecognized metadata stays in the
  // original file and may be analyzed, but never silently removed by JSON.
  let canonical;
  try{
   canonical=new TextEncoder().encode(writer().write(match,{teamNames,date:matchFields[0],time:matchFields[1].replaceAll('.',':')}));
  }catch{fail('DVW_NATIVE_UNSUPPORTED')}
  const original=input instanceof Uint8Array?input:new Uint8Array(input);
  if(encoding!=='utf-8'||original.length!==canonical.length||canonical.some((byte,i)=>original[i]!==byte))fail('DVW_NATIVE_UNSUPPORTED');
  // Same byte-identical DVW has stable IDs across reimports; different files
  // no longer collide merely because their set and rally numbers coincide.
  if(!globalThis.crypto?.subtle)fail('DVW_IDENTITY_UNAVAILABLE');
  const digest=await globalThis.crypto.subtle.digest('SHA-256',canonical);
  const sourceDvwSha256=Array.from(new Uint8Array(digest),n=>n.toString(16).padStart(2,'0')).join('');
  for(const set of match.sets)for(const e of set.events)if(e.type==='rally')e.id='dvw-'+sourceDvwSha256+'-'+e.id.slice(4);
  M.validateSnapshot(match);
  return {...match,teamNames,sourceDvwSha256};
 }
 return Object.freeze({build,toMatch,skills});
});
