/* Питерский Скаут: deterministic rally ledger v0.1, standalone browser/Node */
(function(root,factory){const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;else root.ScoutEngine=api;})(typeof globalThis!=='undefined'?globalThis:this,function(){
'use strict';
const zones=['1','6','5','4','3','2'],back=new Set(['1','6','5']),copy=x=>JSON.parse(JSON.stringify(x));
function validateLineup(l){if(!l||zones.some(z=>!l[z]))throw Error('Missing lineup zone');if(new Set(zones.map(z=>l[z])).size!==6)throw Error('Duplicate player')}
function rotate(l){const out={};for(let i=0;i<zones.length;i++)out[zones[(i+1)%6]]=l[zones[i]];return out}
function newMatch({lineups,rosters=null,firstServer='a',target=25,rulesVersion=2,unavailable={a:[],b:[]},systems={a:'free',b:'free'},redesignated={a:[],b:[]},liberoRetired={a:[],b:[]}}={}){if(!['a','b'].includes(firstServer))throw Error('Invalid first server');if(!lineups)throw Error('Lineups required');if(!Number.isInteger(target)||target<2)throw Error('Invalid target');validateLineup(lineups.a);validateLineup(lineups.b);
if(rosters){if(!rosters.a||!rosters.b)throw Error('Invalid roster');const allIds=new Set();for(const side of ['a','b']){const rs=rosters[side];if(!Array.isArray(rs)||rs.some(p=>!p||typeof p.id!=='string'||!p.id||!['field','libero'].includes(p.role))||new Set(rs.map(p=>p.id)).size!==rs.length)throw Error('Invalid roster');for(const p of rs){if(allIds.has(p.id))throw Error('Duplicate cross-team player ID');allIds.add(p.id)}for(const id of Object.values(lineups[side])){const p=rs.find(p=>p.id===id);if(!p||p.role==='libero')throw Error('Invalid starting six')}}}return {schema:1,initial:{lineups:copy(lineups),rosters:copy(rosters),firstServer,target,rulesVersion,unavailable:copy(unavailable),systems:copy(validateSystems(systems)),redesignated:copy(redesignated),liberoRetired:copy(liberoRetired)},events:[]}}
function validateSystems(systems){if(!systems||!['a','b'].every(side=>['free','5-1','4-2','6-2'].includes(systems[side])))throw Error('Invalid tactical system');return systems}
function tacticalState(m,s,side){const system=validateSystems(m.initial.systems||{a:'free',b:'free'})[side],lineup=s.lineups[side],setters=zones.filter(z=>s.positions[side][lineup[z]]==='setter').map(z=>({id:lineup[z],zone:z,front:!back.has(z)})),active=system==='5-1'&&setters.length===1?setters[0]:system==='4-2'&&setters.length===2&&Math.abs(zones.indexOf(setters[0].zone)-zones.indexOf(setters[1].zone))===3&&setters.filter(x=>x.front).length===1?setters.find(x=>x.front):system==='6-2'&&setters.length===2&&Math.abs(zones.indexOf(setters[0].zone)-zones.indexOf(setters[1].zone))===3&&setters.filter(x=>x.front).length===1?setters.find(x=>!x.front):null;const actual=onCourt(s,side),present=setters.filter(x=>actual[x.zone]===x.id);const playing=active&&present.some(x=>x.id===active.id)?active:null;return {system,setters:present,nominalSetters:setters,active:playing,valid:system==='free'||!!playing}}
// Data Volley rotation convention: P1..P6 is the zone of the playing setter.
function setterRotation(m,s,side){const t=tacticalState(m,s,side);if(t.active)return Number(t.active.zone);if(t.system==='free'&&t.setters.length===1)return Number(t.setters[0].zone);return null}
function rosterOf(m,side){return m.initial.rosters?.[side]||null}
function legalPlayer(m,side,id){const roster=rosterOf(m,side);return !roster||roster.some(p=>p.id===id)}
function liberoIds(m,side,s){return [...(rosterOf(m,side)||[]).filter(p=>p.role==='libero').map(p=>p.id),...(s?.redesignated?.[side]||m.initial.redesignated?.[side]||[])]}
function availableLiberos(m,s,side){return liberoIds(m,side,s).filter(id=>!s.unavailable[side].includes(id))}
function redesignationOptions(m,s,side){if(!['a','b'].includes(side)||!liberoIds(m,side,s).length||availableLiberos(m,s,side).length||s.liberos[side])return [];return (rosterOf(m,side)||[]).filter(p=>p.role==='field'&&!liberoIds(m,side,s).includes(p.id)&&!Object.values(s.lineups[side]).includes(p.id)&&!s.unavailable[side].includes(p.id)&&p.id!==s.lastLiberoReplacement[side]).map(p=>p.id)}
function redesignate(m,s,e){const {side,playerId}=e;if(!redesignationOptions(m,s,side).includes(playerId))throw Error('No eligible Libero redesignation');for(const id of liberoIds(m,side,s)){if(!s.liberoRetired[side].includes(id))s.liberoRetired[side].push(id);if(!s.unavailable[side].includes(id))s.unavailable[side].push(id)}s.redesignated[side].push(playerId);s.positions[side][playerId]='libero';}
function onCourt(s,side){const l=s.lineups[side],x=s.liberos[side];return Object.fromEntries(zones.map(z=>[z,x&&x.zone===z?x.id:l[z]]))}
function applyLibero(m,s,e){
 const {side,action}=e;if(!['a','b'].includes(side))throw Error('Invalid side');
 const active=s.liberos[side],ids=liberoIds(m,side,s);
 if(action==='enter'&&active)throw Error('Libero already on court');
 if((m.initial.rulesVersion===2?s.liberoActionAt[side]===s.completedRallies:s.liberoActionAt[side]===s.rallies.length))throw Error('Completed rally required between Libero replacements');
 if(action==='enter'){
  if(!ids.includes(e.liberoId)||s.unavailable[side].includes(e.liberoId))throw Error('Unregistered or sanctioned libero');
  if(e.zone==='1'&&s.serving===side)throw Error('Libero cannot serve');if(!back.has(e.zone))throw Error('Libero must enter back row');
  if(s.lineups[side][e.zone]!==e.replacedId)throw Error('Replacement player not in zone');
  s.liberos[side]={id:e.liberoId,replacedId:e.replacedId,zone:e.zone};
 }else if(action==='exit'){
  if(!active||active.id!==e.liberoId)throw Error('Libero not on court');
  if(e.replacedId!==undefined&&e.replacedId!==active.replacedId)throw Error('Only replaced player may return');
  s.liberos[side]=null;
 }else if(action==='switch'){
  if(!active||active.id!==e.outId)throw Error('Outgoing libero not on court');
  if(!ids.includes(e.inId)||e.inId===e.outId||s.unavailable[side].includes(e.inId))throw Error('Invalid incoming libero');
  s.liberos[side]={...active,id:e.inId};
 }else throw Error('Unknown libero action');
 s.liberoActionAt[side]=m.initial.rulesVersion===2?s.completedRallies:s.rallies.length;
}
function applySub(m,s,e){
 const {side,outId,inId}=e;if(!['a','b'].includes(side))throw Error('Invalid side');
 if(!legalPlayer(m,side,inId)||liberoIds(m,side,s).includes(inId)||s.unavailable[side].includes(inId))throw Error('Invalid substitute');
 const z=zones.find(z=>s.lineups[side][z]===outId);if(!z)throw Error('Outgoing player not on court');
 if(Object.values(s.lineups[side]).includes(inId))throw Error('Substitute already on court');
 if(s.substitutions[side].length>=6)throw Error('Six substitutions per set exceeded');
 const starters=new Set(Object.values(m.initial.lineups[side]));
 const pairs=s.substitutionPairs[side];
 if(starters.has(outId)){
  if(pairs[outId])throw Error('Starting player cannot be replaced twice');
  if(starters.has(inId)||Object.values(pairs).includes(inId))throw Error('Invalid incoming substitute');
  pairs[outId]=inId;
 }else{
  const original=Object.keys(pairs).find(k=>pairs[k]===outId);
  if(!original||inId!==original)throw Error('Substitute may only be replaced by original starter');
  if(s.returnedStarters[side].includes(original))throw Error('Starter already returned');
  s.returnedStarters[side].push(original);
 }
 if(s.liberos[side]?.zone===z)throw Error('Release libero before substitution');
 s.lineups[side][z]=inId;s.substitutions[side].push({outId,inId,zone:z});
}
function replacementOptions(m,s,side,outId){const roster=rosterOf(m,side)||[],active=s.liberos[side];if(!Object.values(s.lineups[side]).includes(outId))return {ordinary:[],exceptional:[]};const eligible=roster.filter(p=>p.role==='field'&&!liberoIds(m,side,s).includes(p.id)&&!Object.values(s.lineups[side]).includes(p.id)&&!s.unavailable[side].includes(p.id)).map(p=>p.id);const ordinary=eligible.filter(inId=>{try{const trial=copy(s);if(active?.replacedId===outId)trial.liberos[side]=null;applySub(m,trial,{side,outId,inId});return true}catch{return false}});return {ordinary,exceptional:ordinary.length?[]:eligible}}
// Enforced sanctions are explicit new annotations; legacy notes remain historical notes.
function applySanction(m,s,e){const {side,playerId,kind,replacementId,exceptional=false,incomplete=false}=e;if(!playerId||!legalPlayer(m,side,playerId)||s.unavailable[side].includes(playerId))throw Error('Select an eligible sanctioned player');const active=s.liberos[side],underlying=Object.values(s.lineups[side]).includes(playerId);
if((exceptional||incomplete)&&(!underlying||active?.id===playerId))throw Error('Exceptional procedure requires field player');if(active?.replacedId===playerId){s.liberos[side]=null;s.automaticLiberoExits.push({side,id:active.id,replacedId:playerId,from:active.zone,to:active.zone,reason:kind,annotationId:e.id});s.liberoActionAt[side]=m.initial.rulesVersion===2?s.completedRallies:s.rallies.length;}
if(active?.id===playerId){s.lastLiberoReplacement[side]=active.replacedId;if(replacementId)throw Error('Libero sanction returns replaced player');s.liberos[side]=null;s.liberoActionAt[side]=null;s.automaticLiberoExits.push({side,id:playerId,replacedId:active.replacedId,from:active.zone,to:active.zone,reason:kind,annotationId:e.id})}
else if(underlying){const choices=replacementOptions(m,s,side,playerId);if(incomplete){if(replacementId||exceptional||choices.ordinary.length||choices.exceptional.length)throw Error('Replacement available; incomplete set forbidden');const other=side==='a'?'b':'a',before=copy(s.score);s.score[other]=Math.max(m.initial.target,s.score[side]+2);s.incomplete={side,reason:kind,awarded:s.score[other]-before[other],before};s.finished=true}else if(exceptional){if(!choices.exceptional.includes(replacementId))throw Error('Exceptional replacement not allowed');const z=zones.find(z=>s.lineups[side][z]===playerId);s.lineups[side][z]=replacementId;s.exceptionalSubstitutions[side].push({outId:playerId,inId:replacementId,zone:z});s.positions[side][replacementId]=s.positions[side][playerId]||'player'}else{if(!replacementId)throw Error('Immediate legal replacement required');try{applySub(m,s,{side,outId:playerId,inId:replacementId});s.positions[side][replacementId]=s.positions[side][playerId]||'player'}catch(err){throw Error('Legal replacement unavailable: '+err.message)}}}
else if(replacementId)throw Error('Bench sanction does not require substitution');
const isLibero=liberoIds(m,side,s).includes(playerId);if(kind!=='injury'&&kind!=='illness'||exceptional||active?.id===playerId||incomplete||isLibero&&e.liberoUnavailableRules===1)s.unavailable[side].push(playerId);if(isLibero&&e.liberoUnavailableRules===1&&['injury','illness'].includes(kind)&&!s.liberoRetired[side].includes(playerId))s.liberoRetired[side].push(playerId);if(kind==='disqualification'||exceptional)s.disqualified[side].push(playerId)}
// A serve ace may be followed by exactly one mirrored reception error of the receiving team.
function isAceMirror(contacts,t){const serve=contacts[t],rec=contacts[t+1];return t===contacts.length-2&&!!serve&&!!rec&&['serve','Подача'].includes(serve.skill)&&serve.result==='point'&&['receive','Приём'].includes(rec.skill)&&rec.side!==serve.side&&rec.quality==='='&&(rec.result===undefined||rec.result===null)}
function validateTerminal(contacts){if(!Array.isArray(contacts))throw Error('Contacts must be array');const terminal=contacts.map((c,i)=>c?.result==='point'||c?.result==='error'?i:-1).filter(i=>i>=0);if(terminal.length>1)throw Error('Multiple terminal outcomes');if(terminal.length&&terminal[0]!==contacts.length-1&&!isAceMirror(contacts,terminal[0]))throw Error('Contact after terminal outcome');return true}
// Effective outcome of each contact. An attack immediately stuffed by an opposing block point is 'blocked'.
function contactOutcomes(contacts){return contacts.map((c,i)=>{if(!c)return null;const next=contacts[i+1];if(['attack','Атака'].includes(c.skill)&&c.result!=='point'&&c.result!=='error'&&next&&next.side!==c.side&&['block','Блок'].includes(next.skill)&&next.result==='point')return 'blocked';return c.result??null})}
function validateContactSequence(contacts,courts){for(let i=0;i<contacts.length;i++){const c=contacts[i];if(!c)continue;if(['serve','Подача'].includes(c.skill)&&i!==0)throw Error('Serve must be first and unique');if(['block','Блок'].includes(c.skill)&&!['2','3','4'].some(z=>courts[c.side]?.[z]===c.playerId))throw Error('Block requires front-row player')}return true}
// Optional professional scouting metadata. Keep it independent of the legacy schematic points.
function validateContactMetadata(c){
 if(!c||typeof c!=='object'||(c.attackCode==null&&c.setterCall==null&&c.serveType==null&&c.startZone==null&&c.endSubzone==null&&c.courtOrigin==null&&c.courtTarget==null))return;
 const present=key=>c[key]!==undefined&&c[key]!==null;
 const code=key=>typeof c[key]==='string'&&/^[A-Z0-9]{2}$/.test(c[key]);
 if(present('attackCode')&&(!['attack','Атака'].includes(c.skill)||!code('attackCode')))throw Error('Invalid attack code');
 if(present('setterCall')&&(!['set','Передача'].includes(c.skill)||!code('setterCall')))throw Error('Invalid setter call');
 if(present('serveType')&&(!['serve','Подача'].includes(c.skill)||!['H','M','Q','T'].includes(c.serveType)))throw Error('Invalid serve type');
 if(present('startZone')&&(typeof c.startZone!=='string'||!/^[1-9]$/.test(c.startZone)))throw Error('Invalid start zone');
 if(present('endSubzone')&&(!['A','B','C','D'].includes(c.endSubzone)||typeof c.zone!=='string'||!/^[1-9]$/.test(c.zone)))throw Error('Invalid end subzone (requires a numbered end zone)');
 for(const field of ['courtOrigin','courtTarget'])if(present(field)){
  const pt=c[field],proto=typeof pt==='object'?Object.getPrototypeOf(pt):undefined;if(typeof pt!=='object'||Array.isArray(pt)||(proto!==null&&Object.getPrototypeOf(proto)!==null)||Object.keys(pt).length!==2||!Object.hasOwn(pt,'x')||!Object.hasOwn(pt,'y')||!Number.isFinite(pt.x)||!Number.isFinite(pt.y)||pt.x<0||pt.x>1||pt.y<0||pt.y>1)throw Error('Invalid '+field+' coordinates');
 }
}
function validateMetadataBeforeCopy(contacts){if(Array.isArray(contacts))for(const c of contacts)validateContactMetadata(c)}
function validateContacts(m,s,contacts,strict=false){
 if(strict)validateContactSequence(contacts,{a:onCourt(s,'a'),b:onCourt(s,'b')});
 const allowed=new Set(['serve','receive','set','attack','block','dig','Подача','Приём','Передача','Атака','Блок','Защита']);
 for(const c of contacts){
  if(!c||typeof c!=='object'||!allowed.has(c.skill))throw Error('Invalid contact skill');validateContactMetadata(c);
  if(typeof c.playerId!=='string'||!c.playerId)throw Error('Contact player required');
  if(!['a','b'].includes(c.side))throw Error('Invalid contact side');
  const court=onCourt(s,c.side);
  if(!Object.values(court).includes(c.playerId))throw Error('Contact player not on court');
  const lib=liberoIds(m,c.side,s).includes(c.playerId);if(c.blockPartners!==undefined){const ids=c.blockPartners;if(!['Блок','block'].includes(c.skill)||!Array.isArray(ids)||ids.length>2||new Set(ids).size!==ids.length||ids.includes(c.playerId))throw Error('Invalid block partners');const front=['2','3','4'].map(z=>court[z]);if(!front.includes(c.playerId)||ids.some(id=>!front.includes(id)||liberoIds(m,c.side,s).includes(id)))throw Error('Joint block requires front-row players')}if(c.blockCount!==undefined&&(!['Блок','block'].includes(c.skill)||!Number.isInteger(c.blockCount)||c.blockCount<1+(c.blockPartners?.length||0)||c.blockCount>3||!['2','3','4'].some(z=>court[z]===c.playerId)))throw Error('Invalid block count');if(c.attackType!==undefined&&(!['Атака','attack'].includes(c.skill)||!['power','tip','roll','other'].includes(c.attackType)))throw Error('Invalid attack type');
  if(lib&&['serve','Подача','block','Блок'].includes(c.skill))throw Error('Illegal libero action');
  if(['serve','Подача'].includes(c.skill)&&(c.side!==s.serving||c.playerId!==court['1']))throw Error('Wrong server');
  if(c.quality!==undefined&&!['++','+','/','-','=','!'].includes(c.quality))throw Error('Invalid quality');if(c.videoTimeSec!==undefined&&(!Number.isFinite(c.videoTimeSec)||c.videoTimeSec<0))throw Error('Invalid video time');for(const field of ['origin','target'])if(c[field]!==undefined&&c[field]!==null){const pt=c[field];if(!pt||!Number.isFinite(pt.x)||!Number.isFinite(pt.y)||pt.x<0||pt.x>1||pt.y<0||pt.y>1)throw Error('Invalid '+field+' coordinates')}if(c.result!==undefined&&c.result!==null){if(!['point','error','inplay'].includes(c.result)||!['serve','attack','block','Подача','Атака','Блок'].includes(c.skill))throw Error('Invalid skill outcome')}
  if(c.zone!==undefined&&c.zone!==null&&!['1','2','3','4','5','6','7','8','9','стык 1/6','стык 5/6','стык 2/3','стык 3/4','стык 4/7','стык 3/8','стык 2/9','стык 7/8','стык 8/9'].includes(c.zone))throw Error('Invalid zone');if(c.passType!==undefined&&c.passType!==null&&!['быстро','высоко','иное','узко','широко'].includes(c.passType))throw Error('Invalid pass type');if(c.combination!==undefined&&c.combination!==null&&!['','вход в зону','забегание за голову'].includes(c.combination))throw Error('Invalid combination');if((c.passType!==undefined||c.combination!==undefined)&&!['set','Передача'].includes(c.skill))throw Error('Pass details require setting action');
 }
}
const positions=['player','setter','outside','opposite','middle','universal'];function initialPositions(m){const r={a:{},b:{}};for(const side of ['a','b'])for(const p of rosterOf(m,side)||[])r[side][p.id]=liberoIds(m,side).includes(p.id)?'libero':positions.includes(p.position)?p.position:'player';return r}function changePosition(m,s,side,id,position){if(!['a','b'].includes(side)||!positions.includes(position)||!legalPlayer(m,side,id)||liberoIds(m,side,s).includes(id)||!Object.values(s.lineups[side]).includes(id))throw Error('Invalid field position change');s.positions[side][id]=position}
function derive(m){validateSystems(m.initial.systems||{a:'free',b:'free'});const {lineups,firstServer,target}=m.initial;const unavailable=copy(m.initial.unavailable||{a:[],b:[]});for(const side of ['a','b']){if(!Array.isArray(unavailable[side])||new Set(unavailable[side]).size!==unavailable[side].length||unavailable[side].some(id=>!legalPlayer(m,side,id)))throw Error('Invalid unavailable players');if(Object.values(lineups[side]).some(id=>unavailable[side].includes(id)))throw Error('Sanctioned player in starting lineup')}const redesignated=copy(m.initial.redesignated||{a:[],b:[]}),liberoRetired=copy(m.initial.liberoRetired||{a:[],b:[]});for(const side of ['a','b']){if(!Array.isArray(redesignated[side])||new Set(redesignated[side]).size!==redesignated[side].length||redesignated[side].some(id=>!rosterOf(m,side)?.some(p=>p.id===id&&p.role==='field'))||Object.values(lineups[side]).some(id=>redesignated[side].includes(id)))throw Error('Invalid redesigned Libero lineup');if(!Array.isArray(liberoRetired[side])||new Set(liberoRetired[side]).size!==liberoRetired[side].length||liberoRetired[side].some(id=>!liberoIds(m,side).includes(id)||!unavailable[side].includes(id)))throw Error('Invalid retired Libero history')}const s={redesignated,liberoRetired,lastLiberoReplacement:{a:null,b:null},score:{a:0,b:0},serving:firstServer,lineups:copy(lineups),rallies:[],finished:false,liberos:{a:null,b:null},substitutions:{a:[],b:[]},substitutionPairs:{a:{},b:{}},returnedStarters:{a:[],b:[]},liberoActionAt:{a:null,b:null},timeouts:{a:0,b:0},completedRallies:0,unavailable,disqualified:{a:[],b:[]},exceptionalSubstitutions:{a:[],b:[]},incomplete:null,automaticLiberoExits:[],courtSwitched:false,courtSwitchAt:null,positions:initialPositions(m),rotation:{a:1,b:1}};for(const e of m.events){if(e.type==='liberoRedesignation'){if(s.finished)throw Error('Set already finished');redesignate(m,s,e);continue}if(e.type==='libero'){if(s.finished)throw Error('Set already finished');applyLibero(m,s,e);continue}
if(e.type==='substitution'){if(s.finished)throw Error('Set already finished');applySub(m,s,e);if(e.position!==undefined)changePosition(m,s,e.side,e.inId,e.position);continue}
if(e.type==='position'){if(s.finished)throw Error('Set already finished');changePosition(m,s,e.side,e.playerId,e.position);continue}
if(e.type==='annotation'){if(s.finished)throw Error('Set already finished');if(!['yellow','red','expulsion','disqualification','injury','illness','fault','timeout','note'].includes(e.kind)||!['a','b'].includes(e.side)||typeof e.note!=='string'||e.note.length>500)throw Error('Invalid journal event');if(e.kind==='timeout'&&++s.timeouts[e.side]>2)throw Error('Only two timeouts per team per set');if(e.enforced===true){if(!['expulsion','disqualification','injury','illness'].includes(e.kind))throw Error('Invalid enforced sanction');applySanction(m,s,e)}continue}
if(e.type!=='rally')throw Error('Unsupported event');if(s.finished)throw Error('Set already finished');if(!['a','b'].includes(e.winner))throw Error('Invalid winner');if(!Array.isArray(e.contacts))throw Error('Contacts must be array');
if(s.liberos[s.serving]?.zone==='1')throw Error('Libero cannot serve');if(e.reason!==undefined&&!['penalty'].includes(e.reason))throw Error('Invalid scoring reason');if(e.reason==='penalty'){if(e.contacts.length)throw Error('Penalty cannot include contacts');const previous=m.events[m.events.indexOf(e)-1];if(!previous||previous.type!=='annotation'||previous.kind!=='red'||previous.side===e.winner)throw Error('Penalty must follow red card of opponent')}validateContacts(m,s,e.contacts,e.contactRules===1);for(const c of e.contacts){if(c.result==='point'&&c.side!==e.winner)throw Error('Point outcome conflicts with winner');if(c.result==='error'&&c.side===e.winner)throw Error('Error outcome conflicts with winner')}
const before={score:copy(s.score),serving:s.serving,server:s.lineups[s.serving]['1'],lineups:copy(s.lineups),onCourt:{a:onCourt(s,'a'),b:onCourt(s,'b')},positions:copy(s.positions),rotation:copy(s.rotation),setterRotation:{a:setterRotation(m,s,'a'),b:setterRotation(m,s,'b')}};s.score[e.winner]++;if(e.winner!==s.serving){
 const active=s.liberos[e.winner];
 if(active){const next=zones[(zones.indexOf(active.zone)+1)%zones.length];if(!back.has(next)||next==='1'){s.automaticLiberoExits.push({side:e.winner,id:active.id,replacedId:active.replacedId,from:active.zone,to:next,rallyId:e.id,reason:e.reason||'rotation'});s.liberos[e.winner]=null;if(m.initial.rulesVersion===2&&e.reason==='penalty'&&next==='4')s.liberoActionAt[e.winner]=null;}}
 s.lineups[e.winner]=rotate(s.lineups[e.winner]);s.rotation[e.winner]=s.rotation[e.winner]%6+1;s.serving=e.winner
}for(const side of ['a','b']){const l=s.liberos[side];if(l){const newZone=zones.find(z=>s.lineups[side][z]===l.replacedId);if(!newZone||!back.has(newZone))throw Error('Libero replacement must be recorded explicitly');else l.zone=newZone}}
if(target===15&&!s.courtSwitched&&Math.max(s.score.a,s.score.b)>=8){s.courtSwitched=true;s.courtSwitchAt={rallyId:e.id,score:copy(s.score)}}if(e.reason!=='penalty')s.completedRallies++;s.finished=Math.max(s.score.a,s.score.b)>=target&&Math.abs(s.score.a-s.score.b)>=2;s.rallies.push({id:e.id,reason:e.reason||null,contacts:copy(e.contacts),winner:e.winner,before,after:{score:copy(s.score),serving:s.serving,server:s.lineups[s.serving]['1'],lineups:copy(s.lineups),onCourt:{a:onCourt(s,'a'),b:onCourt(s,'b')},positions:copy(s.positions),rotation:copy(s.rotation),setterRotation:{a:setterRotation(m,s,'a'),b:setterRotation(m,s,'b')}}})}return s}
// Normalize aliases from imported DVW and older JSON without changing the ledger.
const statSkill=skill=>({serve:'Подача',receive:'Приём',set:'Передача',attack:'Атака',block:'Блок',dig:'Защита'}[skill]||skill);
const blockCount=c=>c.blockCount??(1+(c.blockPartners?.length||0));
function efficiencyPct(by){return by.total&&by.outcomesTagged===by.total?Math.round(((by.outcomes?.point||0)-(by.outcomes?.error||0)-(by.outcomes?.blocked||0))/by.total*1000)/10:null}
function statistics(m){
 const state=derive(m),players={},newTeam=()=>({ralliesWon:0,receivingRallies:0,sideOuts:0,servingRallies:0,breakPoints:0,sideOutPct:null,breakPointPct:null,contacts:0,bySkill:{},qualities:{},annotations:{},substitutions:0,liberoActions:0,blockGroups:{1:{attempts:0,points:0},2:{attempts:0,points:0},3:{attempts:0,points:0}},rotations:{},setterRotations:{}}),teams={a:newTeam(),b:newTeam()};
 const addGrade=(v,q,result)=>{v.total++;if(q!==undefined){v.graded++;v.qualities[q]=(v.qualities[q]||0)+1}if(result){v.outcomes[result]=(v.outcomes[result]||0)+1;v.outcomesTagged++}};
 for(const e of m.events){
  if(e.type==='annotation')teams[e.side].annotations[e.kind]=(teams[e.side].annotations[e.kind]||0)+1;
  if(e.type==='substitution'||(e.type==='annotation'&&e.enforced&&e.replacementId&&!e.exceptional))teams[e.side].substitutions++;
  if(e.type==='libero')teams[e.side].liberoActions++;
 }
 for(const rally of state.rallies){
  if(rally.reason==='penalty'){teams[rally.winner].penaltyPoints=(teams[rally.winner].penaltyPoints||0)+1;continue}
  const server=rally.before.serving,receiver=server==='a'?'b':'a';teams[server].servingRallies++;teams[receiver].receivingRallies++;if(rally.winner===server)teams[server].breakPoints++;else teams[receiver].sideOuts++;
  teams[rally.winner].ralliesWon++;for(const side of ['a','b']){const key=String(rally.before.rotation?.[side]||'unknown');const row=teams[side].rotations[key]||(teams[side].rotations[key]={rallies:0,won:0,receiving:0,sideOuts:0,serving:0,breakPoints:0});row.rallies++;if(rally.winner===side)row.won++;if(server===side){row.serving++;if(rally.winner===side)row.breakPoints++}else{row.receiving++;if(rally.winner===side)row.sideOuts++}const sr=rally.before.setterRotation?.[side],skey=sr?'P'+sr:'unknown',srow=teams[side].setterRotations[skey]||(teams[side].setterRotations[skey]={rallies:0,won:0,receiving:0,sideOuts:0,serving:0,breakPoints:0});srow.rallies++;if(rally.winner===side)srow.won++;if(server===side){srow.serving++;if(rally.winner===side)srow.breakPoints++}else{srow.receiving++;if(rally.winner===side)srow.sideOuts++}}
  let ambiguous=false;try{validateTerminal(rally.contacts);validateContactSequence(rally.contacts,rally.before.onCourt)}catch{ambiguous=true}const outcomes=contactOutcomes(rally.contacts);for(const [ci,c] of rally.contacts.entries()){
   const ensure=id=>{const k=c.side+':'+id;return players[k]||(players[k]={side:c.side,playerId:id,total:0,skills:{},qualities:{},bySkill:{},passTypes:{},combinations:{},byPosition:{},byPositionSkill:{},blockAssists:0,successfulBlockAssists:0,attackTypes:{}})};const k=c.side+':'+c.playerId;ensure(c.playerId);if(['Блок','block'].includes(c.skill)){const partners=c.blockPartners||[],group=teams[c.side].blockGroups[blockCount(c)];group.attempts++;if(!ambiguous&&c.result==='point')group.points++;for(const id of partners){const participant=ensure(id);participant.blockAssists++;if(!ambiguous&&c.result==='point')participant.successfulBlockAssists++}}
   const p=players[k],t=teams[c.side];if(c.attackType)p.attackTypes[c.attackType]=(p.attackTypes[c.attackType]||0)+1;const position=rally.before.positions[c.side][c.playerId]||'player';p.byPosition[position]=(p.byPosition[position]||0)+1;if(c.passType)p.passTypes[c.passType]=(p.passTypes[c.passType]||0)+1;if(c.combination)p.combinations[c.combination]=(p.combinations[c.combination]||0)+1;p.total++;const skill=statSkill(c.skill);p.skills[skill]=(p.skills[skill]||0)+1;
   const by=p.bySkill[skill]||(p.bySkill[skill]={total:0,graded:0,qualities:{},outcomes:{},outcomesTagged:0});addGrade(by,c.quality,ambiguous?null:outcomes[ci]);const roleSkills=p.byPositionSkill[position]||(p.byPositionSkill[position]={});const roleBy=roleSkills[skill]||(roleSkills[skill]={total:0,graded:0,qualities:{},outcomes:{},outcomesTagged:0});addGrade(roleBy,c.quality,ambiguous?null:outcomes[ci]);
   const teamBy=t.bySkill[skill]||(t.bySkill[skill]={total:0,graded:0,qualities:{},outcomes:{},outcomesTagged:0});addGrade(teamBy,c.quality,ambiguous?null:outcomes[ci]);
   if(c.quality!==undefined){p.qualities[c.quality]=(p.qualities[c.quality]||0)+1;t.qualities[c.quality]=(t.qualities[c.quality]||0)+1;}
   t.contacts++;
  }
 }
 const summarize=by=>{by.positive=(by.qualities['++']||0)+(by.qualities['+']||0);by.negative=(by.qualities['-']||0)+(by.qualities['=']||0);by.positivePct=by.graded?Math.round(by.positive/by.graded*1000)/10:null;by.errorPct=by.graded?Math.round((by.qualities['=']||0)/by.graded*1000)/10:null;by.points=by.outcomes.point||0;by.errors=by.outcomes.error||0;by.blocked=by.outcomes.blocked||0;by.efficiencyPct=efficiencyPct(by)};
 for(const p of Object.values(players)){for(const by of Object.values(p.bySkill))summarize(by);for(const roleSkills of Object.values(p.byPositionSkill))for(const by of Object.values(roleSkills))summarize(by)}
 for(const side of ['a','b']){teams[side].exceptionalSubstitutions=state.exceptionalSubstitutions[side].length;teams[side].awardedPoints=state.incomplete&&state.incomplete.side!==side?state.incomplete.awarded:0}for(const t of Object.values(teams)){for(const by of Object.values(t.bySkill))summarize(by);t.sideOutPct=t.receivingRallies?Math.round(t.sideOuts/t.receivingRallies*1000)/10:null;t.breakPointPct=t.servingRallies?Math.round(t.breakPoints/t.servingRallies*1000)/10:null}
 return {score:copy(state.score),teams,players,rallies:state.rallies.length,ambiguousRallies:state.rallies.filter(r=>{try{validateTerminal(r.contacts);validateContactSequence(r.contacts,r.before.onCourt);return false}catch{return true}}).map(r=>r.id)};
}
function tactics(m){
 const state=derive(m),connections=[],setters={};
 const isSet=c=>c.skill==='Передача'||c.skill==='set',isReceive=c=>c.skill==='Приём'||c.skill==='receive',isAttack=c=>c.skill==='Атака'||c.skill==='attack';
 for(const rally of state.rallies){let ambiguous=false;try{validateTerminal(rally.contacts);validateContactSequence(rally.contacts,rally.before.onCourt)}catch{ambiguous=true}const cs=rally.contacts,outcomes=contactOutcomes(cs);
  for(let i=0;i<cs.length;i++){const c=cs[i];if(!isSet(c))continue;
   const key=c.side+':'+c.playerId,entry=setters[key]||(setters[key]={side:c.side,playerId:c.playerId,sets:0,linked:0,byAttacker:{}});
   entry.sets++;
   let reception=null;for(let j=i-1;j>=0;j--){if(cs[j].side!==c.side||['Защита','dig'].includes(cs[j].skill))break;if(isReceive(cs[j])){reception=cs[j];break}}
   let attacker=null,attackOutcome=null;for(let j=i+1;j<cs.length;j++){if(cs[j].side!==c.side||isSet(cs[j]))break;if(isAttack(cs[j])){attacker=cs[j];attackOutcome=outcomes[j];break}}
   const position=Object.entries(rally.before.lineups[c.side]).find(([,id])=>id===c.playerId)?.[0]||null;
   const link={rallyId:rally.id,side:c.side,setterId:c.playerId,attackerId:attacker?.playerId||null,rotation:position,receptionQuality:reception?.quality??null,passType:c.passType||null,combination:c.combination||null,attackResult:ambiguous?null:attackOutcome||null,videoTimeSec:c.videoTimeSec??null};
   connections.push(link);
   if(attacker){entry.linked++;const t=entry.byAttacker[attacker.playerId]||(entry.byAttacker[attacker.playerId]={count:0,points:0,errors:0,blocked:0,classified:0});t.count++;if(!ambiguous&&attackOutcome){t.classified++;if(attackOutcome==='point')t.points++;if(attackOutcome==='error')t.errors++;if(attackOutcome==='blocked')t.blocked++}}
  }
 }
 return {connections,setters};
}
function appendRally(m,{id,winner,contacts=[],reason=null}){validateTerminal(contacts);validateMetadataBeforeCopy(contacts);if(!id)throw Error('Rally ID required');if(m.events.some(e=>e.id===id))throw Error('Duplicate rally ID');const n=copy(m);n.events.push({type:'rally',id,winner,contacts:copy(contacts),contactRules:1,...(reason?{reason}:{})});derive(n);return n}
function editRally(m,id,patch){const n=copy(m),i=n.events.findIndex(e=>e.type==='rally'&&e.id===id);if(i<0)throw Error('Rally not found');if(patch.winner!==undefined){if(n.events[i].reason==='penalty'&&patch.winner!==n.events[i].winner)throw Error('Penalty winner cannot be edited');n.events[i].winner=patch.winner}if(patch.contacts!==undefined){validateTerminal(patch.contacts);validateMetadataBeforeCopy(patch.contacts);n.events[i].contacts=copy(patch.contacts)}else validateTerminal(n.events[i].contacts);n.events[i].contactRules=1;derive(n);return n}
function removeRally(m,id){const n=copy(m),i=n.events.findIndex(e=>e.type==='rally'&&e.id===id);if(i<0)throw Error('Rally not found');if(n.events[i].reason==='penalty'&&n.events[i-1]?.type==='annotation'&&n.events[i-1].kind==='red')n.events.splice(i-1,2);else n.events.splice(i,1);derive(n);return n}
function appendLineupEvent(m,event){if(!['libero','substitution','position','liberoRedesignation'].includes(event.type))throw Error('Unsupported lineup event');const n=copy(m);n.events.push(copy(event));derive(n);return n}
function appendAnnotation(m,{kind,side,playerId=null,note='',enforced=false,replacementId=null,exceptional=false,incomplete=false}){const n=copy(m);n.events.push({type:'annotation',id:'a'+Date.now()+'-'+Math.random().toString(36).slice(2,7),kind,side,playerId,note,...(enforced?{enforced:true,liberoUnavailableRules:1,replacementId,...(exceptional?{exceptional:true}:{}),...(incomplete?{incomplete:true}:{})}:{})});derive(n);return n}
function editEvent(m,eventIndex,patch){const n=copy(m);if(!Number.isInteger(eventIndex)||eventIndex<0||!n.events[eventIndex])throw Error('Event not found');if(!patch||typeof patch!=='object'||Array.isArray(patch)||'type' in patch||'id' in patch)throw Error('Event identity cannot be edited');if(n.events[eventIndex].type==='rally')validateMetadataBeforeCopy(patch.contacts);n.events[eventIndex]={...n.events[eventIndex],...copy(patch)};if(n.events[eventIndex].type==='rally'){validateTerminal(n.events[eventIndex].contacts);n.events[eventIndex].contactRules=1;}derive(n);return n}
function editContact(m,rallyId,index,patch){const e=m.events.find(e=>e.type==='rally'&&e.id===rallyId);if(!e)throw Error('Rally not found');if(!Number.isInteger(index)||index<0||index>=e.contacts.length)throw Error('Contact not found');validateContactMetadata({...e.contacts[index],...patch});const contacts=copy(e.contacts);contacts[index]={...contacts[index],...copy(patch)};return editRally(m,rallyId,{contacts})}
function addContact(m,id,contact){const e=m.events.find(e=>e.id===id);if(!e)throw Error('Rally not found');validateContactMetadata(contact);return editRally(m,id,{contacts:[...e.contacts,copy(contact)]})}
function validateDraft(m,contacts){return validateDraftAtState(m,contacts,derive(m))}
// Caller may reuse state only for the identical, unchanged set object.
function validateDraftAtState(m,contacts,state){if(state.finished)throw Error('Set already finished');if(!Array.isArray(contacts))throw Error('Contacts must be array');validateContacts(m,state,contacts,true);validateTerminal(contacts);return true}
return {newMatch,derive,statistics,tactics,validateTerminal,contactOutcomes,setterRotation,blockCount,efficiencyPct,validateDraft,validateDraftAtState,validateContactMetadata,appendRally,editRally,removeRally,addContact,editContact,appendLineupEvent,appendAnnotation,editEvent,onCourt,rotate,replacementOptions,tacticalState,liberoIds,availableLiberos,redesignationOptions,validateContactSequence};
});