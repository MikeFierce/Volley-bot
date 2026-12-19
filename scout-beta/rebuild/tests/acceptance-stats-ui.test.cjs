'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const E=require('../engine.js'),{realisticMatch}=require('./realistic-match.cjs');
function renderStatistics(match,allSets=false){
 const html=fs.readFileSync(path.join(__dirname,'../index.html'),'utf8'),start=html.indexOf("const allSets=$('allSetsStats').checked,names="),end=html.indexOf('reportNames=names;}',start)+'reportNames=names;}'.length;
 assert.ok(start>0&&end>start,'statistics renderer found');
 const element=()=>({children:[],textContent:'',append(...els){this.children.push(...els)},replaceChildren(){this.children=[]}}),nodes=new Map(),$=id=>{if(!nodes.has(id))nodes.set(id,element());return nodes.get(id)};$('allSetsStats').checked=allSets;
 const last=match.sets.at(-1),ctx={E,match,m:last,ms:{won:{a:0,b:0}},$,document:{createElement:element},team:side=>side==='a'?'Рубеж':'Гости',playerLabel:(side,id)=>id,roleNames:{},activeScreen:'analysis',reportMatch:null,reportAllSets:null,reportNames:null,reportBasis:null,rotationBasisValue:()=> 'setter',rotationLabel:n=>n,renderTeamChart:()=>{},renderHistory:()=>{}};
 vm.runInNewContext(html.slice(start,end),ctx);return {teams:$('teamStats').children.map(x=>x.textContent),players:$('stats').children.map(x=>x.textContent)};
}
test('visible team and player efficiency subtracts stuff blocks, for set and match view',()=>{
 const match=realisticMatch({seed:7,junctions:false});match.sets=match.sets.slice(0,1);
 for(const allSets of [false,true]){const r=renderStatistics(match,allSets);assert.match(r.teams[0],/Атака 10 \([^)]*эффективность: 70%/);assert.match(r.teams[1],/Атака 23 \([^)]*эффективность: -26(?:[.,]1)?%/);
 const player=r.players.find(p=>p.includes('A-5 ·'));assert.ok(player);assert.match(player,/Атака: 2 [^|]+эффективность 0%/)}
});

test('native DVW English skill aliases are combined with Russian live contacts in the statistics view',()=>{
 const match=realisticMatch({seed:7,junctions:false});match.sets=match.sets.slice(0,1);const alias={Подача:'serve',Приём:'receive',Передача:'set',Атака:'attack',Блок:'block',Защита:'dig'};
 for(const [i,event] of match.sets[0].events.entries())if(i%2&&event.contacts)for(const contact of event.contacts)contact.skill=alias[contact.skill]||contact.skill;
 const r=renderStatistics(match);assert.match(r.teams[0],/Атака 10 \([^)]*эффективность: 70%/);assert.doesNotMatch(r.teams[0],/attack \d/);
});
