'use strict';
const t=require('node:test');
const a=require('node:assert/strict');
const S=require('./season-registry.js');
const seed=()=>{let r=S.empty(); r=S.addTeam(r,'Club',()=> 't').registry; r=S.addPlayer(r,'t','Alex',()=> 'p').registry; return r};
const binding={matchId:'m1',side:'a',rosterId:'r7',teamId:'t',playerId:'p',stableRosterId:'club-lib'};
t('reuses only explicitly approved stable ID, regardless of match side',()=>{
 const r=S.link(seed(),binding);
 a.deepEqual(S.resolve(r,{matchId:'m2',side:'b',stableRosterId:'club-lib',rosterIds:['r7','r8']}),{teamId:'t',playerIds:[{rosterId:'r7',playerId:'p'}],unmappedRosterIds:['r8']});
 a.deepEqual(S.resolve(r,{matchId:'m2',side:'a',rosterIds:['r7']}),{teamId:null,playerIds:[],unmappedRosterIds:['r7']});
 a.equal(S.resolve(r,{matchId:'m1',side:'a',rosterIds:['r7']}).teamId,'t');
});
t('round trip does not mutate and permits unrelated players with the same label',()=>{
 const old=seed();const r=S.addPlayer(old,'t','Alex',()=> 'y').registry;
 a.equal(old.players.length,1);a.equal(r.players.length,2);
 a.deepEqual(S.parse(S.serialize(r)),r);
 a.throws(()=>S.parse('{"schema":999}'),/Invalid registry/);
 a.throws(()=>S.parse(JSON.stringify({...r,secret:'ignore'})),/Invalid registry/);
});
t('refuses conflicting approved IDs and two identities for the same stable player',()=>{
 const r=S.addPlayer(seed(),'t','Alex',()=> 'p2').registry;
 const approved=S.link(r,binding);
 a.throws(()=>S.link(approved,{...binding,matchId:'m2',playerId:'p2'}),/Conflicting/);
 a.throws(()=>S.link(approved,{...binding,rosterId:'r8'}),/Conflicting/);
});
t('direct and reusable approvals cannot silently contradict each other',()=>{
 let r=S.addPlayer(seed(),'t','Two',()=> 'p2').registry;
 r=S.link(r,binding);
 r=S.link(r,{...binding,matchId:'m2',stableRosterId:undefined,playerId:'p2'});
 a.throws(()=>S.resolve(r,{matchId:'m2',side:'a',stableRosterId:'club-lib',rosterIds:['r7']}),/Conflicting/);
});
t('explicit team-only approval persists without implying any player identity',()=>{
 const r=S.linkTeam(seed(),{matchId:'m1',side:'a',teamId:'t',stableRosterId:'club-lib'});
 a.deepEqual(S.resolve(r,{matchId:'m2',side:'b',stableRosterId:'club-lib',rosterIds:['r7']}),{teamId:'t',playerIds:[],unmappedRosterIds:['r7']});
});

t('default IDs are generated, never derived from labels',()=>{
 const first=S.addTeam(S.empty(),'Same'),second=S.addTeam(first.registry,'Same');
 const person=S.addPlayer(second.registry,first.id,'Same');
 for(const key of [first.id,second.id,person.id])a.match(key,/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
 a.equal(new Set([first.id,second.id,person.id]).size,3);
});
t('refuses malformed scope, stale direct roster IDs, and a cross-team player',()=>{
 const other=S.addTeam(seed(),'Other',()=> 'other').registry;
 a.throws(()=>S.link(other,{...binding,teamId:'other'}),/Invalid registry/);
 a.throws(()=>S.link(other,{...binding,stableRosterId:''}),/Invalid registry/);
 const r=S.link(other,binding);
 a.throws(()=>S.resolve(r,{matchId:'m1',side:'a',rosterIds:['r8']}),/Conflicting/);
 a.throws(()=>S.resolve(r,{matchId:'m2',side:'b',stableRosterId:'club-lib',rosterIds:['r8','r8']}),/Invalid registry/);
 a.deepEqual(S.resolve(r,{matchId:'m2',side:'b',stableRosterId:'club-lib',rosterIds:['r8']}),{teamId:'t',playerIds:[],unmappedRosterIds:['r8']});
});
