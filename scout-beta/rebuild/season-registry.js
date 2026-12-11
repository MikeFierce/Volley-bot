/* Local season identity registry. Labels and jersey numbers never establish identity. */
(function(root,factory){
 const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;else root.ScoutSeasonRegistry=api;
})(typeof globalThis!=='undefined'?globalThis:this,function(){
'use strict';
const fields={teams:['id','label'],players:['id','teamId','label'],matchTeams:['matchId','side','teamId'],
 rosterTeams:['stableRosterId','teamId'],matchPlayers:['matchId','side','rosterId','playerId'],
 rosterPlayers:['stableRosterId','rosterId','playerId']};
const names=Object.keys(fields);
const empty=()=>({schema:1,...Object.fromEntries(names.map(name=>[name,[]]))});
const repr=(...items)=>JSON.stringify(items);
const id=x=>typeof x==='string'&&x.length>0&&x.length<=256&&x===x.trim()&&!/[\x00-\x1f\x7f]/.test(x);
const label=x=>typeof x==='string'&&x.length<=120&&x.trim()!==''&&!/[\x00-\x1f\x7f]/.test(x);
const side=x=>x==='a'||x==='b';
const shape=(x,keys)=>x&&typeof x==='object'&&!Array.isArray(x)&&Object.keys(x).length===keys.length&&keys.every(k=>Object.hasOwn(x,k));
const invalid=()=>{throw Error('Invalid registry or identity')};
const conflict=()=>{throw Error('Conflicting season identity bindings')};
function index(r){
 if(!shape(r,['schema',...names])||r.schema!==1)invalid();
 for(const n of names){
  if(!Array.isArray(r[n]))invalid();
  for(const x of r[n]){
   if(!shape(x,fields[n]))invalid();
   for(const k of fields[n])if(!(k==='side'?side(x[k]):k==='label'?label(x[k]):id(x[k])))invalid();
  }
 }
 const unique=(list,key)=>{const m=new Map();for(const x of list){const k=key(x);if(m.has(k))conflict();m.set(k,x)}return m};
 const teams=unique(r.teams,x=>x.id),players=unique(r.players,x=>x.id);
 for(const p of players.values())if(!teams.has(p.teamId))invalid();
 const mk=x=>repr(x.matchId,x.side),rk=x=>x.stableRosterId;
 const matchTeams=unique(r.matchTeams,mk),rosterTeams=unique(r.rosterTeams,rk);
 unique(r.matchTeams,x=>repr(x.matchId,x.teamId));
 for(const x of [...matchTeams.values(),...rosterTeams.values()])if(!teams.has(x.teamId))invalid();
 function playerIndex(list,parent,key){
  const indexed=new Map();unique(list,x=>repr(key(x),x.rosterId));unique(list,x=>repr(key(x),x.playerId));
  for(const x of list){
   const k=key(x),p=players.get(x.playerId);
   if(!p||parent.get(k)?.teamId!==p.teamId)invalid();
   if(!indexed.has(k))indexed.set(k,new Map());
   indexed.get(k).set(x.rosterId,x.playerId);
  }
  return indexed;
 }
 return {teams,players,matchTeams,rosterTeams,matchPlayers:playerIndex(r.matchPlayers,matchTeams,mk),rosterPlayers:playerIndex(r.rosterPlayers,rosterTeams,rk)};
}
function validate(r){index(r);return r}
function serialize(r){return JSON.stringify(validate(r))}
function parse(json){return validate(JSON.parse(json))}
const uuid=()=>globalThis.crypto.randomUUID();
function addTeam(r,name,identify=uuid){
 const i=index(r),x={id:identify(),label:typeof name==='string'?name.trim():name};
 if(i.teams.has(x.id)||i.players.has(x.id))conflict();
 return {id:x.id,registry:validate({...r,teams:[...r.teams,x]})};
}
function addPlayer(r,teamId,name,identify=uuid){
 const i=index(r),x={id:identify(),teamId,label:typeof name==='string'?name.trim():name};
 if(i.teams.has(x.id)||i.players.has(x.id))conflict();
 return {id:x.id,registry:validate({...r,players:[...r.players,x]})};
}
function upsert(list,key,x){
 const before=list.find(p=>key(p)===key(x));
 if(!before)return [...list,x];
 if(Object.keys(x).some(k=>x[k]!==before[k]))conflict();
 return list;
}
function linkTeam(r,{matchId,side,teamId,stableRosterId}){
 validate(r);
 const matchTeams=upsert(r.matchTeams,x=>repr(x.matchId,x.side),{matchId,side,teamId});
 const rosterTeams=stableRosterId===undefined?r.rosterTeams:upsert(r.rosterTeams,x=>x.stableRosterId,{stableRosterId,teamId});
 return validate({...r,matchTeams,rosterTeams});
}
function link(r,{matchId,side,teamId,rosterId,playerId,stableRosterId}){
 const next=linkTeam(r,{matchId,side,teamId,stableRosterId});
 const matchPlayers=upsert(next.matchPlayers,x=>repr(x.matchId,x.side,x.rosterId),{matchId,side,rosterId,playerId});
 const rosterPlayers=stableRosterId===undefined?next.rosterPlayers:upsert(next.rosterPlayers,x=>repr(x.stableRosterId,x.rosterId),{stableRosterId,rosterId,playerId});
 return validate({...next,matchPlayers,rosterPlayers});
}
function resolve(r,{matchId,side:sideId,rosterIds,stableRosterId}){
 const i=index(r);
 if(!id(matchId)||!side(sideId)||!Array.isArray(rosterIds)||(stableRosterId!==undefined&&!id(stableRosterId)))invalid();
 const eligible=new Set();for(const x of rosterIds){if(!id(x)||eligible.has(x))invalid();eligible.add(x)}
 const mk=repr(matchId,sideId),directTeam=i.matchTeams.get(mk)?.teamId,stableTeam=i.rosterTeams.get(stableRosterId)?.teamId;
 if(directTeam&&stableTeam&&directTeam!==stableTeam)conflict();
 const direct=i.matchPlayers.get(mk)||new Map(),stable=i.rosterPlayers.get(stableRosterId)||new Map();
 if([...direct.keys()].some(x=>!eligible.has(x)))conflict();
 const playerIds=[],unmappedRosterIds=[],resolved=new Set();
 for(const rosterId of rosterIds){
  const d=direct.get(rosterId),s=stable.get(rosterId);
  if(d&&s&&d!==s)conflict();
  const playerId=d||s;
  if(!playerId){unmappedRosterIds.push(rosterId);continue}
  if(resolved.has(playerId))conflict();
  resolved.add(playerId);playerIds.push({rosterId,playerId});
 }
 return {teamId:directTeam||stableTeam||null,playerIds,unmappedRosterIds};
}
return {empty,validate,serialize,parse,addTeam,addPlayer,linkTeam,link,resolve};
});
