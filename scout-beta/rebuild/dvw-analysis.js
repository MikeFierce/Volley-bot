/* Conservative DVW ledger import. Raw codes and non-score rows are not reinterpreted
 * as VolleyScout actions. All scores must match explicit point and set markers.
 * Format observations: OpenVolley dv_read/dv_write and their published examples.
 */
(function(root,factory){
 'use strict';
 if(typeof module==='object'&&module.exports)module.exports=factory(require('./dvw-preview.js'),require('./match.js'),require('./engine.js'),()=>require('./dvw-write.js'),()=>require('./dvw-legacy-p4.js'));
 else root.ScoutDvwAnalysis=factory(root.ScoutDvwPreview,root.ScoutMatch,root.ScoutEngine,()=>root.ScoutDvwWrite,()=>root.ScoutDvwWriteP4);
})(globalThis,function(D,M,E,writer,legacyWriter){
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
    // Read only documented, lexically valid portions of third-party codes. Do not assign
    // operational meanings to unknown codebooks, suffixes, hit type conventions, or raster
    // coordinates. The original code stays available even if a field is unrecognized.
    if(c.skill==='S'&&['H','M','Q','T'].includes(c.type))c.serveType=c.type;
    const combo=code.slice(6,8);if(/^[A-Z0-9]{2}$/.test(combo)){if(c.skill==='A')c.attackCode=combo;else if(c.skill==='E')c.setterCall=combo}
    if(/^[1-9]$/.test(code[9]||''))c.startZone=code[9];
    const cones=c.skill==='A'&&(match[10]||'').toUpperCase()==='C';
    if(/^[1-9]$/.test(code[10]||''))c[cones?'endCone':'endZone']=code[10];
    if(!cones&&c.endZone&&/^[ABCD]$/.test(code[11]||''))c.endSubzone=code[11];
    for(const [key,column] of [['startCoordinate',4],['midCoordinate',5],['endCoordinate',6]]){const index=D.rawWireIndex(cols[column]);if(index!==null)c[key]=index}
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
  const unsupported=summary.rawEvents.find(r=>!(r.type==='lineup'&&/^[*a](?:P\d{2}>LUp|z[1-6](?:>LUp)?)$/.test(r.code)||r.type==='substitution'&&/^[*a]c\d{2}:\d{2}$/.test(r.code)||r.type==='timeout'&&/^[*a]T$/.test(r.code)));
  if(!summary.scoutProfile||unsupported)fail('DVW_NATIVE_UNSUPPORTED',unsupported);
  const {records}=D.scan(input,{encoding,allowTrailingNul:true});
  // A generator label never authorizes dropping other vendor data.
  const allowedSections=new Set(['3DATAVOLLEYSCOUT','3MATCH','3TEAMS','3MORE','3COMMENTS','3SET','3PLAYERS-H','3PLAYERS-V','3ATTACKCOMBINATION','3SETTERCALL','3WINNINGSYMBOLS','3RESERVE','3SCOUT']);
  const version=records.get('3DATAVOLLEYSCOUT'),legacy=version.some(x=>x.text==='GENERATOR-REL: P4'),pro=version.some(x=>x.text==='GENERATOR-REL: P6');
  for(const [key,rows] of records){
   if(!allowedSections.has(key)||(['3COMMENTS','3WINNINGSYMBOLS','3RESERVE'].includes(key)&&rows.length)||(!pro&&['3ATTACKCOMBINATION','3SETTERCALL'].includes(key)&&rows.length))fail('DVW_NATIVE_UNSUPPORTED',rows[0]);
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
     const z=v[3+i];if(z&&z!=='*'){if(!/^[1-6]$/.test(z)||lineups[i][side][z])fail('DVW_NATIVE_UNSUPPORTED',row);lineups[i][side][z]=id}
    }
    return {id,number:n,name,role:role==='libero'?'libero':'field',position:role==='libero'?'player':role};
   });
  }
  const lookup=new Map(records.get('3SCOUT').map(r=>[r.line,r.text.split(';')]));
  for(const row of summary.rawEvents.filter(r=>r.type==='lineup')){
   const f=lookup.get(row.line),side=row.code[0]==='*'?'a':'b',zoneText=f[side==='a'?9:10];
   const num=Number(f[(side==='a'?14:20)+Number(zoneText)-1]);
   const setter=rosters[side].find(p=>p.position==='setter'&&p.number===num);
   if(!setter||!(/^[1-6]$/).test(zoneText))fail('DVW_NATIVE_UNSUPPORTED',row);
   if(row.code[1]==='P'?Number(row.code.slice(2,4))!==setter.number:row.code[2]!==zoneText)fail('DVW_NATIVE_UNSUPPORTED',row);
  }
  const teamNames={a:summary.teams[0],b:summary.teams[1]};
  const grades={'#':'++','+':'+','/':'/','-':'-','=':'=','!':'!'},subtypes={H:'power',P:'roll',T:'tip'};
  const contactCode=/^([*a])(\d{2})([SREABD])([HMQT~])([#+!\/=-])([A-Z0-9~]{0,8})$/;
  const idOf=(side,n)=>{const p=rosters[side].find(p=>p.number===Number(n));if(!p)throw Error('unknown player');return p.id};
  const scoutLines=records.get('3SCOUT');
  // Rebuild every set row by row: contacts, points, substitutions, timeouts and Libero
  // presence read from the player columns. The canonical re-export below must match
  // the input byte for byte, so any information the ledger cannot hold is refused.
  // Systems are not stored by DVW: infer them per set from the designated setters on court
  // and the setter-zone column of the first scout row of the set.
  function systemsFor(setNo){
   if(legacy)return {a:'free',b:'free'};
   const court=lineups[setNo-1],first=scoutLines.map(r=>r.text.split(';')).find(f=>f[8]===String(setNo)&&(contactCode.test(f[0])||scoreCode.test(f[0])));
   return Object.fromEntries(sides.map((side,k)=>{
    const setters=Object.values(court?.[side]||{}).filter(id=>rosters[side].find(p=>p.id===id)?.position==='setter');
    if(setters.length===1)return [side,'5-1'];
    if(setters.length!==2)return [side,'free'];
    const z=first?.[9+k]||'';return [side,['2','3','4'].includes(z)?'4-2':z?'6-2':'free'];
   }));
  }
  function reconstruct(){
   let match=M.newMatch({rosters,bestOf:Math.max(...summary.won)===3?5:3}),setNo=0,pending=[],rallyNo=0,started=false;
   const columns=raw=>Object.fromEntries(sides.map((side,k)=>[side,Object.fromEntries(['1','2','3','4','5','6'].map((z,i)=>[z,Number(raw[14+k*6+i])]))]));
   const numberOn=(side,id)=>rosters[side].find(p=>p.id===id)?.number;
   // Libero presence is read from the player columns of a row. `state` is the court the row
   // describes; the resulting Libero events are applied to the current match before that row.
   function liberoEvents(raw,state){
    const want=columns(raw),events=[];
    for(const side of sides){
     const court=E.onCourt(state,side),diff=['1','2','3','4','5','6'].filter(z=>numberOn(side,court[z])!==want[side][z]);
     if(!diff.length)continue;
     if(diff.length!==1)throw Error('court mismatch');
     const z=diff[0],shown=rosters[side].find(p=>p.number===want[side][z]),active=state.liberos[side];
     if(!shown)throw Error('unknown player');
     let event;
     if(!active&&shown.role==='libero')event={type:'libero',side,action:'enter',liberoId:shown.id,replacedId:state.lineups[side][z],zone:z};
     else if(active&&active.zone===z&&shown.id===state.lineups[side][z])event={type:'libero',side,action:'exit',liberoId:active.id,replacedId:active.replacedId};
     else if(active&&active.zone===z&&shown.role==='libero')event={type:'libero',side,action:'switch',outId:active.id,inId:shown.id};
     else throw Error('court mismatch');
     events.push(event);
    }
    return events;
   }
   function syncLibero(raw,state=E.derive(match.sets.at(-1))){for(const event of liberoEvents(raw,state))match=M.appendLineupEvent(match,event)}
   for(const row of scoutLines){
    const raw=row.text.split(';'),code=raw[0];
    if(/^[*a](?:P\d{2}>LUp|z[1-6]>LUp)$/.test(code)){
     if(!started){
      setNo++;const court=lineups[setNo-1],opening=summary.points.find(p=>p.set===setNo&&p.contacts.length)?.contacts[0];
      if(!court||!opening||opening.skill!=='S'||!sides.every(k=>Object.keys(court[k]).length===6))throw Error('set start');
      match=M.startSet(match,{lineups:court,firstServer:opening.side,systems:systemsFor(setNo)});started=true;rallyNo=0;
     }
     continue;
    }
    if(/^[*a]z[1-6]$/.test(code))continue;
    if(endCode.test(code)){started=false;continue}
    if(!started){
     // A set without a designated setter has no >LUp rows: open it at its first scout row.
     setNo++;const court=lineups[setNo-1],opening=summary.points.find(p=>p.set===setNo&&p.contacts.length)?.contacts[0];
     if(!court||!opening||opening.skill!=='S')throw Error('set start');
     match=M.startSet(match,{lineups:court,firstServer:opening.side,systems:systemsFor(setNo)});started=true;rallyNo=0;
    }
    let m;
    if((m=/^([*a])T$/.exec(code))){syncLibero(raw);match=M.appendAnnotation(match,{kind:'timeout',side:m[1]==='*'?'a':'b',note:''});continue}
    if((m=/^([*a])c(\d{2}):(\d{2})$/.exec(code))){const side=m[1]==='*'?'a':'b',sub={type:'substitution',side,outId:idOf(side,m[2]),inId:idOf(side,m[3])};const trial=M.appendLineupEvent(match,sub);syncLibero(raw,E.derive(trial.sets.at(-1)));match=M.appendLineupEvent(match,sub);continue}
    if((m=contactCode.exec(code))){
     if(!pending.length)syncLibero(raw);
     const side=m[1]==='*'?'a':'b',skill=nativeSkills[m[3]],grade=m[5],terminal=['serve','attack','block'].includes(skill);
     const c={side,playerId:idOf(side,m[2]),skill,quality:grades[grade]};
     // Data Volley gives every serve/attack/block an outcome: # point, = error, anything else in play.
     if(terminal&&(grade==='#'||grade==='='||!legacy))c.result=grade==='#'?'point':grade==='='?'error':'inplay';
     const ext=m[6].padEnd(8,'~'),combo=ext.slice(0,2),start=ext[3],end=ext[4],subzone=ext[5],subtype=ext[6],players=ext[7];
     if(ext[2]!=='~')throw Error('unsupported set target');
     if(m[4]!=='~'){if(!pro||skill!=='serve')throw Error('unsupported type');c.serveType=m[4]}
     if(combo!=='~~'){if(!pro||!/^[A-Z0-9]{2}$/.test(combo))throw Error('combination');if(skill==='attack')c.attackCode=combo;else if(skill==='set')c.setterCall=combo;else throw Error('combination scope')}
     if(start!=='~'){if(!pro||!/^[1-9]$/.test(start))throw Error('start zone');c.startZone=start}
     if(end!=='~'){if(!/^[1-9]$/.test(end))throw Error('end zone');c.zone=end}
     if(subzone!=='~'){if(!pro||!c.zone||!/^[ABCD]$/.test(subzone))throw Error('end subzone');c.endSubzone=subzone}
     if(subtype!=='~'){if(skill!=='attack'||!Object.hasOwn(subtypes,subtype))throw Error('subtype');c.attackType=subtypes[subtype]}
     if(raw.slice(4,7).some(Boolean)){
      if(!pro||!['serve','attack','set'].includes(skill)||raw[5]!=='-1-1')throw Error('coordinates');
      for(const [key,column] of [['courtOrigin',4],['courtTarget',6]])if(raw[column]!=='-1-1'){
       const point=D.pointFromWireIndex(raw[column],side);if(!point)throw Error('coordinate');c[key]=point;
      }
      if(!c.courtOrigin&&!c.courtTarget)throw Error('coordinates');
     }
     if(raw[12])c.videoTimeSec=Number(raw[12]);
     // A double block has an unknown partner; preserve the count without
     // inventing assists. In a triple block all front-row players are known.
     if(skill==='block'&&players!=='~'){
      const count=Number(players);if(count===3){const state=E.derive(match.sets.at(-1)),court=E.onCourt(state,side);c.blockPartners=['2','3','4'].map(z=>court[z]).filter(id=>id!==c.playerId)}
      else if(count===2)c.blockCount=2;else if(count!==1)throw Error('block count');
     }
     pending.push(c);continue;
    }
    if((m=scoreCode.exec(code))){
     if(!pending.length)syncLibero(raw);
     rallyNo++;match=M.appendRally(match,{id:'dvw-'+setNo+'-'+rallyNo,winner:m[1]==='*'?'a':'b',contacts:pending});pending=[];continue;
    }
    throw Error('unsupported row');
   }
   const state=M.validateSnapshot(match);if(!state.finished||state.won.a!==summary.won[0]||state.won.b!==summary.won[1])throw Error('result');
   return match;
  }
  const original=input instanceof Uint8Array?input:new Uint8Array(input);
  const sameBytes=match=>{try{const canonical=new TextEncoder().encode((legacy?legacyWriter():writer()).write(match,{teamNames,date:matchFields[0],time:matchFields[1].replaceAll('.',':')}));return original.length===canonical.length&&canonical.every((byte,i)=>original[i]===byte)?canonical:null}catch{return null}};
  let match=null,canonical=null;
  if(encoding==='utf-8')try{const candidate=reconstruct();canonical=sameBytes(candidate);if(canonical)match=candidate}catch{}
  if(!match)fail('DVW_NATIVE_UNSUPPORTED');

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
