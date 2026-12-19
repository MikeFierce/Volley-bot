'use strict';
/* Deterministic generator of a realistic, rules-valid match for release tests: two Liberos,
 * substitutions with returns, timeouts, 5-1 / 4-2 / 6-2 systems, zones, attack types, video
 * time, aces with reception errors, serve errors, kills, attack errors and blocked attacks.
 * Every lineup event is offered to the engine and kept only when the engine accepts it. */
const M=require('../match.js'),E=require('../engine.js');
function rng(seed){let x=seed>>>0||1;return()=>{x^=x<<13;x>>>=0;x^=x>>17;x^=x<<5;x>>>=0;return x/4294967296}}
const positions=['setter','outside','middle','opposite','outside','middle','setter','outside','middle','opposite','universal'];
function roster(side){
 const out=positions.map((position,i)=>({id:side.toUpperCase()+'-'+(i+1),number:i+1,name:(side==='a'?'Рубеж ':'Гости ')+(i+1),role:'field',position}));
 out.push({id:side.toUpperCase()+'-12',number:12,name:(side==='a'?'Рубеж ':'Гости ')+'Л1',role:'libero',position:'player'});
 out.push({id:side.toUpperCase()+'-13',number:13,name:(side==='a'?'Рубеж ':'Гости ')+'Л2',role:'libero',position:'player'});
 return out;
}
// Setter in zone 1, opposite in 4, outsides 2/5, middles 3/6 (classic 5-1 start).
const lineup51=side=>{const id=n=>side.toUpperCase()+'-'+n;return {1:id(1),2:id(2),3:id(3),4:id(4),5:id(5),6:id(6)}};
// Two setters opposite each other (1 and 4) for 4-2 / 6-2.
const lineup2s=side=>{const id=n=>side.toUpperCase()+'-'+n;return {1:id(1),2:id(2),3:id(3),4:id(7),5:id(5),6:id(6)}};
function realisticMatch({seed=7,junctions=true,systems=[['5-1','5-1'],['4-2','6-2'],['5-1','4-2']],libero=true,subs=true,timeouts=true,zones=true,video=true}={}){
 const random=rng(seed),pick=a=>a[Math.floor(random()*a.length)];
 let match=M.newMatch({rosters:{a:roster('a'),b:roster('b')},bestOf:3});let clock=10;
 const winnerBias=[0.72,0.28,0.72];
 for(let setIndex=0;setIndex<3&&!M.derive(match).finished;setIndex++){
  const [sa,sb]=systems[setIndex%systems.length];
  const lineups={a:sa==='5-1'?lineup51('a'):lineup2s('a'),b:sb==='5-1'?lineup51('b'):lineup2s('b')};
  match=M.startSet(match,{lineups,firstServer:setIndex%2?'b':'a',systems:{a:sa,b:sb}});
  let rally=0,subsDone={a:0,b:0};
  while(!M.derive(match).sets.at(-1).finished){
   rally++;
   const tryEvent=fn=>{try{match=fn(match)}catch{}};
   let s=E.derive(match.sets.at(-1));
   for(const side of ['a','b']){
    if(!libero)break;
    const active=s.liberos[side];
    if(!active&&random()<0.7){
     const zone=['6','5','1'].find(z=>!(z==='1'&&s.serving===side)&&['middle'].includes(s.positions[side][s.lineups[side][z]]))||(random()<0.3?'5':null);
     if(zone)tryEvent(m=>M.appendLineupEvent(m,{type:'libero',side,action:'enter',liberoId:side.toUpperCase()+'-12',replacedId:s.lineups[side][zone],zone}));
    }else if(active&&random()<0.08)tryEvent(m=>M.appendLineupEvent(m,{type:'libero',side,action:'switch',outId:active.id,inId:active.id.endsWith('-12')?side.toUpperCase()+'-13':side.toUpperCase()+'-12'}));
    else if(active&&random()<0.05)tryEvent(m=>M.appendLineupEvent(m,{type:'libero',side,action:'exit',liberoId:active.id,replacedId:active.replacedId}));
    s=E.derive(match.sets.at(-1));
   }
   if(subs&&rally%11===0){
    const side=rally%22===0?'a':'b';s=E.derive(match.sets.at(-1));
    const outZone=['2','4'].find(z=>s.liberos[side]?.zone!==z);
    const outId=s.lineups[side][outZone],pairs=s.substitutionPairs[side];
    const back=Object.keys(pairs).find(k=>pairs[k]===outId);
    const inId=back||(side.toUpperCase()+'-'+(subsDone[side]%2?'10':'8'));
    tryEvent(m=>M.appendLineupEvent(m,{type:'substitution',side,outId,inId}));subsDone[side]++;
   }
   if(timeouts&&(rally===9||rally===17)){const side=rally===9?'a':'b';tryEvent(m=>M.appendAnnotation(m,{kind:'timeout',side,note:''}))}
   s=E.derive(match.sets.at(-1));
   const srv=s.serving,rcv=srv==='a'?'b':'a',on=side=>E.onCourt(s,side),t=()=>video?(clock+=2):undefined;
   const winner=random()<winnerBias[setIndex]?'a':'b';
   const z=()=>zones?pick(junctions?['1','5','6','7','9','стык 5/6']:['1','5','6','7','9']):undefined;
   const vt=c=>{const v=t();if(v!==undefined)c.videoTimeSec=v;if(c.zone===undefined)delete c.zone;return c};
   const contacts=[];const kind=random();
   const setterOf=side=>{const zz=s.rallies.length?null:null;const sr=E.setterRotation(match.sets.at(-1),s,side);return sr?on(side)[String(sr)]:on(side)['2']};
   if(kind<0.07){contacts.push(vt({side:srv,playerId:on(srv)['1'],skill:'Подача',quality:'++',result:'point',zone:z()}));if(random()<0.7)contacts.push(vt({side:rcv,playerId:on(rcv)['6'],skill:'Приём',quality:'='}));match=M.appendRally(match,{id:'g'+setIndex+'-'+rally,winner:srv,contacts});continue}
   if(kind<0.13){contacts.push(vt({side:srv,playerId:on(srv)['1'],skill:'Подача',quality:'=',result:'error'}));match=M.appendRally(match,{id:'g'+setIndex+'-'+rally,winner:rcv,contacts});continue}
   contacts.push(vt({side:srv,playerId:on(srv)['1'],skill:'Подача',quality:pick(['+','-','!','/']),zone:z()}));
   contacts.push(vt({side:rcv,playerId:on(rcv)[pick(['5','6','1'])],skill:'Приём',quality:pick(['++','+','!','-','/'])}));
   const setter=setterOf(rcv);
   const attacker=pick(['4','2','3'].map(k=>on(rcv)[k]).filter(id=>id!==setter));
   if(setter!==attacker&&!E.liberoIds(match.sets.at(-1),rcv,s).includes(setter))contacts.push(vt({side:rcv,playerId:setter,skill:'Передача',quality:pick(['+','++','-'])}));
   const attackType=pick(['power','tip','roll']);
   if(winner===rcv){contacts.push(vt({side:rcv,playerId:attacker,skill:'Атака',quality:'++',result:'point',attackType,zone:z()}))}
   else if(random()<0.45){contacts.push(vt({side:rcv,playerId:attacker,skill:'Атака',quality:'/',attackType}));contacts.push(vt({side:srv,playerId:on(srv)[pick(['2','3','4'])],skill:'Блок',quality:'++',result:'point'}))}
   else if(random()<0.5){contacts.push(vt({side:rcv,playerId:attacker,skill:'Атака',quality:'=',result:'error',attackType}))}
   else{contacts.push(vt({side:rcv,playerId:attacker,skill:'Атака',quality:'-',result:'inplay',attackType}));contacts.push(vt({side:srv,playerId:on(srv)[pick(['5','6'])],skill:'Защита',quality:'+'}));contacts.push(vt({side:srv,playerId:on(srv)['4'],skill:'Атака',quality:'++',result:'point',attackType:'power',zone:z()}))}
   match=M.appendRally(match,{id:'g'+setIndex+'-'+rally,winner,contacts});
  }
 }
 M.validateSnapshot(match);
 return match;
}
module.exports={realisticMatch,roster};
