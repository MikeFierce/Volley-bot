/* Best-of-five match orchestration, built on the per-set ScoutEngine ledger. */
(function(root,factory){const api=factory(typeof module==='object'&&module.exports?require('./engine.js'):root.ScoutEngine);if(typeof module==='object'&&module.exports)module.exports=api;else root.ScoutMatch=api;})(typeof globalThis!=='undefined'?globalThis:this,function(E){
'use strict';
const clone=x=>JSON.parse(JSON.stringify(x));
function newMatch({rosters=null,bestOf=5}={}){if(![3,5].includes(bestOf))throw Error('Only best-of-three or best-of-five');return {schema:2,bestOf,rosters:clone(rosters),sets:[]}}
function derive(m){
 if(!m||m.schema!==2||![3,5].includes(m.bestOf)||!Array.isArray(m.sets))throw Error('Invalid match');
 const need=Math.floor(m.bestOf/2)+1,won={a:0,b:0},sets=[];let finished=false;const disqualified={a:[],b:[]};
 for(let i=0;i<m.sets.length;i++){
  if(finished)throw Error('Match already finished');
  const set=m.sets[i],expected=i===m.bestOf-1?15:25;
  if(set.initial.target!==expected)throw Error('Wrong set target');
  if(i>0&&(!sets[i-1].finished))throw Error('Previous set unfinished');
  if(i>0&&i<m.bestOf-1&&set.initial.firstServer===m.sets[i-1].initial.firstServer)throw Error('Starting service must alternate');
  for(const side of ['a','b']){const declared=set.initial.unavailable?.[side]||[];if(JSON.stringify([...declared].sort())!==JSON.stringify([...disqualified[side]].sort()))throw Error('Disqualification history conflicts with set lineup')}
  const state=E.derive(set);for(const side of ['a','b'])disqualified[side].push(...state.disqualified[side]);
  sets.push({number:i+1,score:clone(state.score),finished:state.finished,firstServer:set.initial.firstServer,rallies:state.rallies.length,incomplete:state.incomplete});
  if(state.finished){const winner=state.score.a>state.score.b?'a':'b';won[winner]++;if(won[winner]===need)finished=true}
 }
 const playedWon=clone(won),shortTeams=['a','b'].filter(side=>Array.isArray(m.rosters?.[side])&&m.rosters[side].filter(p=>p.role==='field'&&!disqualified[side].includes(p.id)).length<6);let awardedSets={a:0,b:0};if(m.incompleteDecision!==undefined){const d=m.incompleteDecision;if(finished||!sets.length||!sets.at(-1).finished||!d||!['a','b'].includes(d.side)||!shortTeams.includes(d.side)||shortTeams.length!==1||d.afterSet!==sets.length||typeof d.note!=='string'||d.note.length>500||!d.id)throw Error('Invalid incomplete match decision');const other=d.side==='a'?'b':'a';awardedSets[other]=need-won[other];won[other]=need;finished=true}return {sets,won,playedWon,awardedSets,shortTeams,finished,disqualified,winner:finished?(won.a>won.b?'a':'b'):null,nextSet:finished?null:sets.length+1};
}
function validateSnapshot(m){const state=derive(m);if(!m.sets.length)throw Error('Match has no sets');for(const set of m.sets){E.newMatch(set.initial);const ids=set.events.filter(e=>e.type==='rally').map(e=>e.id);if(ids.some(id=>typeof id!=='string'||!id)||new Set(ids).size!==ids.length)throw Error('Invalid rally identifiers')}for(const side of ['a','b']){const roster=m.rosters?.[side];if(!Array.isArray(roster)||roster.length<6||roster.length>20)throw Error('Invalid match roster');const ids=new Map();for(const p of roster){if(!p||typeof p.id!=='string'||!p.id||ids.has(p.id)||!['field','libero'].includes(p.role))throw Error('Invalid match roster');ids.set(p.id,p.role)}for(const set of m.sets){const actual=set.initial.rosters?.[side];if(!Array.isArray(actual)||actual.length!==ids.size||new Set(actual.map(p=>p.id)).size!==ids.size||actual.some(p=>ids.get(p.id)!==p.role))throw Error('Set roster differs from match roster')}}return state}
function finishIncompleteMatch(m,{side,note=''}={}){const n=clone(m),state=derive(n);if(state.finished||!state.sets.at(-1)?.finished||state.shortTeams.length!==1||state.shortTeams[0]!==side)throw Error('Incomplete match decision unavailable');n.incompleteDecision={side,note,afterSet:n.sets.length,id:'incomplete-'+Date.now()};derive(n);return n}
function startSet(m,{lineups,firstServer,positions=null,systems=null}={}){
 const n=clone(m),state=derive(n),i=n.sets.length;
 if(state.finished)throw Error('Match already finished');
 if(i>0&&!state.sets[i-1].finished)throw Error('Previous set unfinished');if(i>0&&state.shortTeams.length)throw Error('Incomplete match decision required');
 if(i>=n.bestOf)throw Error('Maximum sets reached');
 const server=firstServer||(i===0?'a':n.sets[i-1].initial.firstServer==='a'?'b':'a');
 if(i===n.bestOf-1&&!firstServer)throw Error('Deciding set requires explicit first server');
 const rs=clone(n.rosters);if(positions)for(const side of ['a','b'])for(const p of rs?.[side]||[]){const value=positions[side]?.[p.id];if(value!==undefined){if(p.role==='libero'||!['player','setter','outside','opposite','middle','universal'].includes(value))throw Error('Invalid set position');p.position=value}}n.sets.push(E.newMatch({lineups,rosters:rs,firstServer:server,target:i===n.bestOf-1?15:25,unavailable:state.disqualified,systems:systems||n.sets.at(-1)?.initial.systems||{a:'free',b:'free'}}));
 derive(n);return n;
}
function updateCurrentSet(m,fn){
 const n=clone(m),s=derive(n);if(s.finished||!n.sets.length)throw Error('No active set');
 const i=n.sets.length-1;if(s.sets[i].finished)throw Error('Start next set');
 const updated=fn(clone(n.sets[i]));E.derive(updated);n.sets[i]=updated;derive(n);return n;
}
function appendRally(m,rally){return updateCurrentSet(m,s=>E.appendRally(s,rally))}
function appendLineupEvent(m,event){return updateCurrentSet(m,s=>E.appendLineupEvent(s,event))}
function appendAnnotation(m,event){return updateCurrentSet(m,s=>E.appendAnnotation(s,event))}
function editHistoricalRally(m,setIndex,id,patch){if(!Number.isInteger(setIndex)||setIndex<0||setIndex>=m.sets.length)throw Error('Invalid set index');const n=clone(m),set=n.sets[setIndex],original=set.events.find(e=>e.type==='rally'&&e.id===id);if(!original)throw Error('Rally not found');const updated=E.editRally(set,id,patch);n.sets[setIndex]=updated;validateSnapshot(n);const revised=updated.events.find(e=>e.type==='rally'&&e.id===id);if(JSON.stringify(original)!==JSON.stringify(revised)){if(n.corrections!==undefined&&!Array.isArray(n.corrections))throw Error('Invalid correction history');n.corrections=[...(n.corrections||[]),{set:setIndex+1,rallyId:id,at:new Date().toISOString(),before:clone(original),after:clone(revised)}]}return n}
// Read-only historical coach report; contact and rally denominators are distinct.
function coachReport(m,filters={}){
 const {set=0,side='a',player='',skill='',role='',rotation=0,phase='',group='player'}=filters;
 if(!Number.isInteger(set)||set<0||set>m.sets.length||!['a','b'].includes(side)||!Number.isInteger(rotation)||rotation<0||rotation>6||!['','serve','receive'].includes(phase)||!['player','skill','role','rotation'].includes(group))throw Error('Invalid report filters');
 const aliases={serve:'Подача',receive:'Приём',set:'Передача',attack:'Атака',block:'Блок',dig:'Защита'},pct=(n,d)=>d?Math.round(n/d*1000)/10:null;
 const rows=new Map(),lineups=new Map(),pairs=new Map(),episodes=[];
 const fresh=()=>({attempts:0,graded:0,positive:0,points:0,errors:0,tagged:0,rallies:0,won:0,receiving:0,sideOuts:0,serving:0,breakPoints:0});
 const totals={...fresh(),ambiguous:0};
 const ensure=(map,key,metadata)=>{if(!map.has(key))map.set(key,{...metadata,...fresh()});return map.get(key)};
 const rallyCount=(row,r,serve)=>{row.rallies++;if(r.winner===side)row.won++;if(serve){row.serving++;if(r.winner===side)row.breakPoints++}else{row.receiving++;if(r.winner===side)row.sideOuts++}};
 const count=(row,c,ambiguous)=>{row.attempts++;if(c.quality!==undefined){row.graded++;if(['++','+'].includes(c.quality))row.positive++}if(!ambiguous&&c.result){row.tagged++;if(c.result==='point')row.points++;if(c.result==='error')row.errors++}};
 m.sets.forEach((current,i)=>{if(set&&set!==i+1)return;E.derive(current).rallies.forEach((r,ri)=>{if(r.reason==='penalty')return;const serve=r.before.serving===side,rot=r.before.rotation?.[side]||0;if(rotation&&rotation!==rot||phase&&(phase==='serve')!==serve)return;const ids=Object.values(r.before.onCourt[side]).sort();if(player&&!ids.includes(player))return;if(role&&!ids.some(id=>(!player||id===player)&&(r.before.positions[side][id]||'player')===role))return;
 let ambiguous=false;try{E.validateTerminal(r.contacts)}catch{ambiguous=true}if(ambiguous)totals.ambiguous++;
 rallyCount(totals,r,serve);rallyCount(ensure(lineups,JSON.stringify(ids),{ids}),r,serve);
 for(let a=0;a<ids.length;a++)for(let b=a+1;b<ids.length;b++){if(player&&ids[a]!==player&&ids[b]!==player)continue;const pair=[ids[a],ids[b]];rallyCount(ensure(pairs,JSON.stringify(pair),{ids:pair}),r,serve)}
 const seen=new Set();r.contacts.forEach((c,ci)=>{if(c.side!==side||player&&c.playerId!==player)return;const historicalRole=r.before.positions[side][c.playerId]||'player',element=aliases[c.skill]||c.skill;if(skill&&element!==skill||role&&historicalRole!==role)return;
 const key=group==='player'?c.playerId:group==='skill'?element:group==='role'?historicalRole:String(rot);const row=ensure(rows,key,{key});count(row,c,ambiguous);count(totals,c,ambiguous);if(!seen.has(key)){rallyCount(row,r,serve);seen.add(key)}
 episodes.push({set:i+1,rallyId:r.id,rally:ri+1,contact:ci+1,playerId:c.playerId,role:historicalRole,skill:element,quality:c.quality??'',result:ambiguous?'':c.result||'',ambiguous,rotation:rot,phase:serve?'serve':'receive',videoTimeSec:Number.isFinite(c.videoTimeSec)?c.videoTimeSec:null,score:r.before.score.a+':'+r.before.score.b});
 });
 })});
 const summary=r=>({...r,positivePct:pct(r.positive,r.graded),efficiencyPct:r.attempts&&r.tagged===r.attempts?pct(r.points-r.errors,r.attempts):null,coveragePct:pct(r.tagged,r.attempts),winPct:pct(r.won,r.rallies),sideOutPct:pct(r.sideOuts,r.receiving),breakPct:pct(r.breakPoints,r.serving)});
 return {filters:{set,side,player,skill,role,rotation,phase,group},totals:summary(totals),rows:[...rows.values()].map(summary),lineups:[...lineups.values()].map(summary),pairs:[...pairs.values()].map(summary),episodes};
}
// Edit-decision list from filtered contacts; no synthetic timestamps and no media mutation.
function videoPlaylist(episodes,{before=4,after=3,duration=null}={}){
 if(!Array.isArray(episodes)||!Number.isFinite(before)||before<0||before>60||!Number.isFinite(after)||after<=0||after>60||duration!==null&&(!Number.isFinite(duration)||duration<=0))throw Error('Invalid video interval');
 const groups=new Map();let missing=0,outside=0;
 for(const e of episodes){const sec=e.videoTimeSec;if(!Number.isFinite(sec)||sec<0){missing++;continue}if(duration!==null&&sec>=duration){outside++;continue}const key=JSON.stringify([e.set,e.rallyId]);let clip=groups.get(key);if(!clip){clip={set:e.set,rally:e.rally,rallyId:e.rallyId,first:sec,last:sec,contacts:[]};groups.set(key,clip)}clip.first=Math.min(clip.first,sec);clip.last=Math.max(clip.last,sec);clip.contacts.push({playerId:e.playerId,skill:e.skill,quality:e.quality,result:e.result,ambiguous:e.ambiguous,videoTimeSec:sec})}
 return {missing,outside,clips:[...groups.values()].map(c=>({...c,start:Math.max(0,c.first-before),end:duration===null?c.last+after:Math.min(duration,c.last+after)})).sort((a,b)=>a.set-b.set||a.rally-b.rally)};
}
function statistics(m){const state=derive(m);return {match:state,sets:m.sets.map((set,i)=>({number:i+1,statistics:E.statistics(set)}))}}
return {newMatch,derive,validateSnapshot,finishIncompleteMatch,startSet,updateCurrentSet,appendRally,appendLineupEvent,appendAnnotation,editHistoricalRally,coachReport,videoPlaylist,statistics};
});
