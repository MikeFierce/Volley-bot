/* Tactical reports over the recorded ledger. Unknown is a real bucket, not zero.
 * These summaries never infer outcomes from the rally winner, or zones from old
 * half-court coordinates. A blocked attack uses the canonical engine outcome. */
(function(root,factory){const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;else root.ScoutProReports=api})(typeof globalThis!=='undefined'?globalThis:this,function(){
'use strict';
const UNKNOWN='unknown';
const grades=['++','+','/','-','=','!'];
const skills={'Подача':'serve','Приём':'receive','Передача':'set','Атака':'attack','Блок':'block','Защита':'dig'};
const skillOf=c=>c?(skills[c.skill]||c.skill):null;
const skillLabels={attack:'Атака',serve:'Подача',receive:'Приём'};
const common=['playerId','setterRotation','startZone','endZone','endSubzone','set','side'];
const dimensions={attack:['attackCode','attackType','setterCall','setterId','receptionGrade',...common],serve:['serveType',...common],receive:['serveType','receptionGrade',...common]};
const dimensionLabels={attackCode:'Код атаки',attackType:'Тип атаки',setterCall:'Код передачи',setterId:'Связующий',serveType:'Тип подачи',receptionGrade:'Оценка приёма',playerId:'Игрок',setterRotation:'Зона связующего (P)',startZone:'Начальная зона',endZone:'Конечная зона',endSubzone:'Подзона попадания',set:'Партия',side:'Команда'};
const defaultGroup={attack:'attackCode',serve:'serveType',receive:'receptionGrade'};
const code=value=>typeof value==='string'&&/^[A-Z0-9]{2}$/.test(value)?value:UNKNOWN;
const grade=value=>grades.includes(value)?value:UNKNOWN;
const zone=value=>typeof value==='string'&&/^[1-9]$/.test(value)?value:UNKNOWN;
const endZone=value=>zone(value)!==UNKNOWN||['стык 1/6','стык 5/6','стык 2/3','стык 3/4','стык 4/7','стык 3/8','стык 2/9','стык 7/8','стык 8/9'].includes(value)?value:UNKNOWN;
const rotation=value=>Number.isInteger(value)&&value>=1&&value<=6?value:UNKNOWN;
const serveType=value=>['H','M','Q','T'].includes(value)?value:UNKNOWN;
const percent=(n,d)=>d?Math.round(n/d*1000)/10:null;
const any=value=>value===undefined||value===null||value==='';
const fresh=()=>({attempts:0,points:0,errors:0,blocked:0,inplay:0,unknownOutcome:0,ambiguous:0,graded:0,positive:0,perfect:0,qualityErrors:0,qualities:Object.fromEntries(grades.map(g=>[g,0]))});
function add(row,contact,outcome,ambiguous,skill){
 row.attempts++;
 if(grades.includes(contact.quality)){
  row.graded++;row.qualities[contact.quality]++;
  if(['++','+'].includes(contact.quality))row.positive++;
  if(contact.quality==='++')row.perfect++;
  if(contact.quality==='=')row.qualityErrors++;
 }
 if(ambiguous)row.ambiguous++;
 // A reception has a recorded quality, not a separately tagged terminal outcome.
 if(skill==='receive'){if(contact.quality==='=')row.errors++;return;}
 switch(ambiguous?null:outcome){
  case 'point':row.points++;break;
  case 'error':row.errors++;break;
  case 'blocked':row.blocked++;break;
  case 'inplay':row.inplay++;break;
  default:row.unknownOutcome++;
 }
}
function finish(row,skill,engine){
 const outcomesTagged=row.attempts-row.unknownOutcome,gradeCoveragePct=percent(row.graded,row.attempts),outcomeCoveragePct=skill==='receive'?null:percent(outcomesTagged,row.attempts);
 return {...row,positivePct:percent(row.positive,row.graded),perfectPct:percent(row.perfect,row.graded),qualityErrorPct:percent(row.qualityErrors,row.graded),
  pointPct:skill==='receive'?null:percent(row.points,outcomesTagged),errorPct:skill==='receive'?percent(row.errors,row.graded):percent(row.errors,outcomesTagged),
  blockedPct:skill==='attack'?percent(row.blocked,outcomesTagged):null,gradeCoveragePct,outcomeCoveragePct,
  coveragePct:skill==='receive'?gradeCoveragePct:outcomeCoveragePct,
  efficiencyPct:skill==='receive'?null:engine.efficiencyPct({total:row.attempts,outcomesTagged,outcomes:{point:row.points,error:row.errors,blocked:row.blocked}})};
}
function tags(rally,index,set,skill,ambiguous){
 const c=rally.contacts[index],prior=rally.contacts[index-1],prevSame=!ambiguous&&prior?.side===c.side;
 const result={side:c.side,set,playerId:c.playerId,setterRotation:rotation(rally.before.setterRotation?.[c.side]),startZone:zone(c.startZone),endZone:endZone(c.zone),endSubzone:zone(c.zone)!==UNKNOWN&&['A','B','C','D'].includes(c.endSubzone)?c.endSubzone:UNKNOWN};
 if(skill==='attack'){
  // Deliberately conservative: a direct, adjacent setter contact can be
  // attributed to this attack; do not jump across opponents, attacks, blocks,
  // digs or other intervening contacts. A direct pass shares the same rule.
  const setter=prevSame&&skillOf(prior)==='set'?prior:null;
  const reception=setter?rally.contacts[index-2]:prior;
  Object.assign(result,{attackCode:code(c.attackCode),attackType:['power','tip','roll','other'].includes(c.attackType)?c.attackType:UNKNOWN,
   setterCall:code(setter?.setterCall),setterId:setter?.playerId??UNKNOWN,
   receptionGrade:!ambiguous&&reception?.side===c.side&&skillOf(reception)==='receive'?grade(reception.quality):UNKNOWN});
 }else if(skill==='serve')result.serveType=serveType(c.serveType);
 else Object.assign(result,{serveType:!ambiguous&&prior&&prior.side!==c.side&&skillOf(prior)==='serve'?serveType(prior.serveType):UNKNOWN,receptionGrade:grade(c.quality)});
 return result;
}
function analyze(match,engine,{skill='attack',group=defaultGroup[skill],side=null,set=null,filters={}}={}){
 if(!Object.prototype.hasOwnProperty.call(dimensions,skill))throw Error('Unknown report skill');
 const valid=dimensions[skill];
 const fields=typeof group==='string'?[group]:Array.isArray(group)?[...group]:null;
 if(!fields||fields.some(field=>!valid.includes(field)))throw Error('Unknown report dimension');
 // Always keep teams separate, even when both are in scope. Side may also be
 // explicitly requested, but appears only once in the key/output.
 const keys=['side',...new Set(fields.filter(field=>field!=='side'))];
 if(any(side))side=null;else if(!['a','b'].includes(side))throw Error('Invalid team');
 if(any(set))set=null;else if(!Number.isInteger(set=Number(set))||set<1||set>match.sets.length)throw Error('Invalid set');
 if(!filters||typeof filters!=='object'||Array.isArray(filters)||Object.keys(filters).some(field=>!valid.includes(field)))throw Error('Unknown filter dimension');
 const activeFilters=Object.fromEntries(Object.entries(filters).filter(([,v])=>!any(v)).map(([k,v])=>[k,['set','setterRotation'].includes(k)&&v!==UNKNOWN?Number(v):v]));
 const total=fresh(),map=new Map();
 for(const [si,data] of match.sets.entries()){
  if(set!==null&&set!==si+1)continue;
  for(const rally of engine.derive(data).rallies){
   if(rally.reason==='penalty')continue;
   let ambiguous=false;
   try{engine.validateTerminal(rally.contacts);engine.validateContactSequence(rally.contacts,rally.before.onCourt)}catch{ambiguous=true;}
   const outcomes=ambiguous?[]:engine.contactOutcomes(rally.contacts);
   for(const [index,c] of rally.contacts.entries()){
    if(side!==null&&c.side!==side||skillOf(c)!==skill)continue;
    const detail=tags(rally,index,si+1,skill,ambiguous);
    if(Object.entries(activeFilters).some(([field,value])=>detail[field]!==value))continue;
    const key=JSON.stringify(keys.map(field=>detail[field]));
    if(!map.has(key))map.set(key,{...Object.fromEntries(keys.map(field=>[field,detail[field]])),...fresh()});
    add(map.get(key),c,outcomes[index],ambiguous,skill);add(total,c,outcomes[index],ambiguous,skill);
   }
  }
 }
 const compare=(a,b)=>a===b?0:a===UNKNOWN?1:b===UNKNOWN?-1:String(a).localeCompare(String(b),undefined,{numeric:true});
 const rows=Array.from(map.values(),row=>finish(row,skill,engine)).sort((a,b)=>{for(const field of keys){const order=compare(a[field],b[field]);if(order)return order;}return 0;});
 return {skill,group:keys.filter(field=>field!=='side'),side,set,filters:activeFilters,dimensions:[...valid],total:finish(total,skill,engine),rows};
}
function csv(report,{labelSide=side=>side,labelPlayer=(side,id)=>id}={}){
 // A CSV is one filtered dataset; scope is explicit even where it is not a
 // grouping dimension. Russian headers match existing report exports.
 const fields=['side',...report.group.filter(field=>field!=='side')];
 const value=(field,raw,side)=>raw===UNKNOWN?'Не указано':field==='side'?labelSide(raw):['playerId','setterId'].includes(field)?labelPlayer(side,raw):raw;
 const filterText=Object.entries(report.filters).map(([field,raw])=>`${dimensionLabels[field]}: ${raw===UNKNOWN?'Не указано':raw}`).join('; ');
 const metricFields=report.skill==='receive'?
  ['attempts','graded','positive','perfect','errors','positivePct','perfectPct','errorPct','gradeCoveragePct','ambiguous']:
  ['attempts','points','errors',...(report.skill==='attack'?['blocked']:[]),'inplay','unknownOutcome','coveragePct','pointPct','errorPct',...(report.skill==='attack'?['blockedPct']:[]),'efficiencyPct','graded','positivePct','ambiguous'];
 const metricLabels={attempts:'Попытки',points:report.skill==='serve'?'Эйсы':'Очки атаки',errors:'Ошибки',blocked:'На блоке',inplay:'В игре',unknownOutcome:'Неопределённые исходы',graded:'Оценено',positive:'Позитивный приём',perfect:'Отличный приём',positivePct:'Позитивный % (оценённые)',perfectPct:'Отличный % (оценённые)',pointPct:'Очки % (известные исходы)',errorPct:report.skill==='receive'?'Ошибка % (оценённые)':'Ошибка % (известные исходы)',blockedPct:'На блоке % (известные исходы)',gradeCoveragePct:'Охват оценок %',coveragePct:'Охват исходов %',efficiencyPct:'Эффективность %',ambiguous:'В неоднозначных розыгрышах'};
 const header=['Элемент','Охват партий','Фильтры',...fields.map(f=>dimensionLabels[f]),...metricFields.map(f=>metricLabels[f]),...grades.map(g=>'Оценка '+g)];
 const quote=x=>{let s=String(x??'');if(typeof x==='string'&&/^\s*[=+\-@\t\r\n]/.test(s))s="'"+s;return '"'+s.replaceAll('"','""')+'"'};
 const rows=report.rows.map(row=>[skillLabels[report.skill],report.set??'Все партии',filterText,...fields.map(f=>value(f,row[f],row.side)),...metricFields.map(f=>row[f]),...grades.map(g=>row.qualities[g])]);
 return '\uFEFF'+[header,...rows].map(row=>row.map(quote).join(';')).join('\r\n');
}
return {analyze,csv,dimensions,dimensionLabels,skillLabels,UNKNOWN};
});
