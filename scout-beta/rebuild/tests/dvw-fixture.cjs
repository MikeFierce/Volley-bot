'use strict';
const M=require('../match.js'),E=require('../engine.js');
function fixture(decider=false){
 const rosters={},lineups={};
 for(const side of ['a','b']){
  rosters[side]=Array.from({length:6},(_,i)=>({id:side+(i+1),name:side+' Player '+(i+1),number:i+1,role:'field',position:i===2?'setter':'player'}));
  lineups[side]=Object.fromEntries(rosters[side].map(p=>[p.number,p.id]));
 }
 let match=M.newMatch({rosters,bestOf:3});
 for(const [set,serving] of (decider?['a','b','b']:['a','b']).entries()){
  match=M.startSet(match,{lineups,firstServer:serving});
  for(let i=0;i<(set===2?16:26);i++){
   const current=E.derive(match.sets.at(-1)),side=current.serving,server=current.lineups[side]['1'];
   const setWinner=decider&&set===1?'b':'a';
   const winner=i===0?(setWinner==='a'?'b':'a'):setWinner,receiving=side==='a'?'b':'a';
   const serve={side,playerId:server,skill:'serve',quality:'+'};
   const receive={side:receiving,playerId:current.lineups[receiving]['6'],skill:'receive',quality:'++'};
   let contacts=i===5?[]:[serve,receive];
   if(i===2 && winner===side)contacts=[{...serve,quality:'++',result:'point'}];
   match=M.appendRally(match,{id:'r-'+set+'-'+i,winner,contacts});
  }
 }
 return match;
}
module.exports={fixture};
