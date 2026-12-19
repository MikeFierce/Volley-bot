'use strict';
const assert=require('node:assert/strict'),test=require('node:test'),C=require('../court-geometry.js');
const near=(actual,expected)=>assert.ok(Math.abs(actual-expected)<1e-10,`${actual} != ${expected}`);
const nearPoint=(actual,expected)=>{near(actual.x,expected.x);near(actual.y,expected.y)};

test('full court is 18m × 9m with a left A half, right B half and team-relative zones 1–9',()=>{
 const expected=[['5','7','4','2','9','1'],['6','8','3','3','8','6'],['1','9','2','4','7','5']];
 for(let row=0;row<3;row++)for(let col=0;col<6;col++){
  const side=col<3?'a':'b',zone=expected[row][col],p={x:(col+.5)/6,y:(row+.5)/3};
  assert.equal(C.zoneAt(p).side,side);assert.equal(C.zoneAt(p).zone,zone);
  nearPoint(C.zonePoint(side,zone),p);
 }
 assert.deepEqual(C.courtMeters({x:1,y:1}),{x:18,y:9});
 assert.deepEqual(C.courtMeters({x:.5,y:.5}),{x:9,y:4.5});
});

test('corners and grid boundaries are deterministic; a net point may have a team hint',()=>{
 const cases=[[{x:0,y:0},'a','5'],[{x:0,y:1},'a','1'],[{x:1,y:0},'b','1'],[{x:1,y:1},'b','5'],[{x:1/6,y:0},'a','7'],[{x:5/6,y:1},'b','7'],[{x:.2,y:1/3},'a','8'],[{x:.8,y:2/3},'b','8']];
 for(const [point,side,zone] of cases){const z=C.zoneAt(point);assert.equal(z.side,side);assert.equal(z.zone,zone)}
 assert.equal(C.zoneAt({x:.5,y:.1}).side,'b');
 assert.deepEqual(C.zoneAt({x:.5,y:.1},'a'),{side:'a',zone:'4',subzone:'C'});
 assert.equal(C.zoneAt({x:.4,y:.1},'b').side,'a');
});

test('subzones A/B/C/D are back-right/front-right/front-left/back-left, rotated for B',()=>{
 for(const side of ['a','b'])for(let zone=1;zone<=9;zone++)for(const subzone of ['A','B','C','D']){
  const point=C.zonePoint(side,String(zone),subzone);
  assert.deepEqual(C.zoneAt(point),{side,zone:String(zone),subzone});
  const opposite=C.zonePoint(side==='a'?'b':'a',String(zone),subzone);
  nearPoint(opposite,{x:1-point.x,y:1-point.y});
 }
 const a=C.zonePoint('a','1','A'),b=C.zonePoint('a','1','B'),c=C.zonePoint('a','1','C'),d=C.zonePoint('a','1','D');
 assert.ok(a.x<b.x&&d.x<c.x&&a.y>d.y&&b.y>c.y);
 nearPoint(a,{x:1/24,y:11/12});nearPoint(b,{x:1/8,y:11/12});
 nearPoint(c,{x:1/8,y:3/4});nearPoint(d,{x:1/24,y:3/4});
 assert.deepEqual(C.zoneAt({x:1/24,y:11/12}),{side:'a',zone:'1',subzone:'A'});
 assert.deepEqual(C.zoneAt({x:1/8,y:11/12}),{side:'a',zone:'1',subzone:'B'});
 assert.deepEqual(C.zoneAt({x:1/8,y:3/4}),{side:'a',zone:'1',subzone:'C'});
 assert.deepEqual(C.zoneAt({x:1/24,y:3/4}),{side:'a',zone:'1',subzone:'D'});
 assert.deepEqual(C.zoneAt({x:23/24,y:1/12}),{side:'b',zone:'1',subzone:'A'});
 assert.deepEqual(C.zoneAt({x:7/8,y:1/12}),{side:'b',zone:'1',subzone:'B'});
 assert.deepEqual(C.zoneAt({x:7/8,y:1/4}),{side:'b',zone:'1',subzone:'C'});
 assert.deepEqual(C.zoneAt({x:23/24,y:1/4}),{side:'b',zone:'1',subzone:'D'});
});

test('point validation rejects coercion, malformed coordinates, unsupported zones, unknown orientation',()=>{
 for(const p of [null,undefined,[],{}, {x:'0.3',y:.2},{x:.2,y:NaN},{x:Infinity,y:.1},{x:-.01,y:.5},{x:.1,y:1.01},{x:.1,y:.3,extra:true}]){
  assert.equal(C.validPoint(p),false);assert.equal(C.zoneAt(p),null);assert.equal(C.courtMeters(p),null);
 }
 assert.equal(C.zonePoint('other','1'),null);assert.equal(C.zonePoint('a','0'),null);assert.equal(C.zonePoint('a','1','X'),null);
 assert.equal(C.pickPoint(1,1,{left:0,top:0,width:0,height:100}),null);
 assert.equal(C.pickPoint(1,1,{left:0,top:0,width:100,height:100},'other'),null);
});

test('screen picking accounts for letterboxing and opposite viewing orientation without modifying coordinates',()=>{
 const rect={left:10,top:20,width:400,height:300}; // actual court centered within 400×300: y=70..270
 nearPoint(C.pickPoint(110,120,rect),{x:.25,y:.25});
 nearPoint(C.pickPoint(110,120,rect,'reversed'),{x:.75,y:.75});
 nearPoint(C.pickPoint(10,70,rect),{x:0,y:0});
 nearPoint(C.pickPoint(410,270,rect),{x:1,y:1});
 assert.equal(C.pickPoint(110,30,rect),null);
 assert.equal(C.pickPoint(411,120,rect),null);
 assert.equal(C.pickPoint(NaN,120,rect),null);
 nearPoint(C.pickPoint(110,120,{left:10,top:20,width:400,height:200}),{x:.25,y:.5});
 const original={x:.25,y:.7};nearPoint(C.displayPoint(original,'reversed'),{x:.75,y:.3});assert.deepEqual(original,{x:.25,y:.7});
});

test('trajectories are based only on complete explicit full-court coordinate pairs',()=>{
 const origin={x:.15,y:.8},target={x:.7,y:.2},legacy={origin:{x:.8,y:.7},target:{x:.2,y:.4}};
 const c={side:'a',...legacy,courtOrigin:origin,courtTarget:target};
 const t=C.trajectory(c);assert.deepEqual(t.origin,origin);assert.deepEqual(t.target,target);assert.equal(t.from.side,'a');assert.equal(t.to.side,'b');
 near(t.distanceMeters,Math.hypot((.7-.15)*18,(.2-.8)*9));
 assert.notEqual(t.origin,c.courtOrigin);assert.notEqual(t.target,c.courtTarget);
 assert.equal(C.trajectory(legacy),null);assert.equal(C.trajectory({...legacy,courtOrigin:origin}),null);
 assert.equal(C.trajectory({...c,courtTarget:{x:1.1,y:.2}}),null);
 const same=C.trajectory({courtOrigin:origin,courtTarget:origin});assert.equal(same.distanceMeters,0);
 assert.deepEqual(c,{side:'a',...legacy,courtOrigin:origin,courtTarget:target});
});

// A minimal DOM double verifies the SVG renderer uses namespaced elements and data-safe operations.
function svgDouble(){
 const svgNS='http://www.w3.org/2000/svg';
 const ownerDocument={createElementNS(namespace,localName){assert.equal(namespace,svgNS);return make(localName)}};
 function make(localName){return {localName,namespaceURI:svgNS,ownerDocument,attributes:{},children:[],style:{},textContent:'',setAttribute(k,v){this.attributes[k]=String(v)},getAttribute(k){return this.attributes[k]??null},replaceChildren(...nodes){this.children=nodes},append(...nodes){this.children.push(...nodes)}}}
 return make('svg');
}
function flatten(node){return [node,...node.children.flatMap(flatten)]}
test('renderCourt draws responsive geometry, labels, endpoint markers and directed trajectories with safe counts',()=>{
 const svg=svgDouble(),contacts=[{courtOrigin:{x:.25,y:.25},courtTarget:{x:.75,y:.75},result:'point'}, {courtTarget:{x:.8,y:.8},result:'error'}, {origin:{x:.5,y:.5},target:{x:.6,y:.6}}, {courtOrigin:{x:'<script>',y:.5}}];
 const result=C.renderCourt(svg,contacts,{plot:'trajectory',orientation:'normal',label:'<test>'});
 assert.deepEqual(result,{origins:1,targets:2,trajectories:1});
 assert.equal(svg.getAttribute('viewBox'),'0 0 540 270');assert.equal(svg.getAttribute('preserveAspectRatio'),'xMidYMid meet');assert.equal(svg.getAttribute('aria-label'),'<test>');
 let nodes=flatten(svg);assert.equal(nodes.filter(n=>n.getAttribute('data-zone')).length,18);
 assert.equal(nodes.filter(n=>n.getAttribute('data-role')==='trajectory').length,1);
 assert.equal(nodes.filter(n=>n.getAttribute('data-role')==='arrow').length,1);
 assert.equal(nodes.filter(n=>n.getAttribute('data-role')==='origin').length,1);
 assert.equal(nodes.filter(n=>n.getAttribute('data-role')==='target').length,2);
 const line=nodes.find(n=>n.getAttribute('data-role')==='trajectory');assert.equal(line.getAttribute('x1'),'135');assert.equal(line.getAttribute('x2'),'405');
 C.renderCourt(svg,contacts,{plot:'trajectory',orientation:'reversed'});nodes=flatten(svg);
 const reversed=nodes.find(n=>n.getAttribute('data-role')==='trajectory');assert.equal(reversed.getAttribute('x1'),'405');assert.equal(reversed.getAttribute('x2'),'135');
 assert.equal(nodes.filter(n=>n.getAttribute('data-role')==='trajectory').length,1);
});

test('heat renders only measured targets in the corresponding zones and omits invalid/legacy coords',()=>{
 const svg=svgDouble(),p=C.zonePoint('b','7','A');
 const contacts=[{courtTarget:p},{courtTarget:p},{courtTarget:C.zonePoint('a','1','D')},{courtOrigin:p,target:p},{courtTarget:{x:.25,y:2}}];
 assert.deepEqual(C.renderCourt(svg,contacts,{plot:'heat'}),{origins:1,targets:3,trajectories:0});
 const bins=flatten(svg).filter(n=>n.getAttribute('data-role')==='heat');assert.equal(bins.length,2);
 assert.ok(bins.some(n=>n.getAttribute('data-side')==='b'&&n.getAttribute('data-zone')==='7'&&n.getAttribute('data-count')==='2'));
 assert.equal(flatten(svg).filter(n=>n.getAttribute('data-role')==='trajectory').length,0);
});

test('endpoint-only views and the reverse view leave canonical contact data unchanged',()=>{
 const svg=svgDouble(),c={courtOrigin:C.zonePoint('a','1','A'),courtTarget:C.zonePoint('b','9','C')},before=JSON.stringify(c);
 for(const [plot,origins,targets] of [['origin',1,0],['target',0,1],['both',1,1]]){
  assert.deepEqual(C.renderCourt(svg,[c],{plot,orientation:'reversed'}),{origins:1,targets:1,trajectories:1});
  const nodes=flatten(svg);assert.equal(nodes.filter(n=>n.getAttribute('data-role')==='origin').length,origins);assert.equal(nodes.filter(n=>n.getAttribute('data-role')==='target').length,targets);assert.equal(nodes.filter(n=>n.getAttribute('data-role')==='trajectory').length,0);
  assert.match(svg.getAttribute('aria-label'),/Б слева, А справа/);
 }
 assert.equal(JSON.stringify(c),before);assert.throws(()=>C.renderCourt(svg,[c],{orientation:'unknown'}),/Invalid court view/);assert.throws(()=>C.renderCourt(svg,[c],{plot:'invalid'}),/Invalid court view/);
});
