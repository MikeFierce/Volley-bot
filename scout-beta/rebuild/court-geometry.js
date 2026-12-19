/* Explicit full-court coordinates, separate from the historical half-court origin/target.
   Canonical view: x increases across 18 m from A's end line to B's; y increases
   down across 9 m. A always occupies the left half, B the right, independent of
   game side changes. A reversed *view* rotates by 180 degrees, never the record.

   Team-local zone grid, from team left to right (rows), back line to net (columns):
             5 7 4
             6 8 3
             1 9 2
   In each zone the team-relative quarters are A back/right, B front/right,
   C front/left, D back/left, following the documented OpenVolley dv_xy
   subzone convention. Coordinates only describe geometry: wire metadata is
   not inferred or overwritten from this mapping. */
(function(root,factory){const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;else root.ScoutCourt=api})(typeof globalThis!=='undefined'?globalThis:this,function(){
'use strict';
const WIDTH=540,HEIGHT=270,SVG='http://www.w3.org/2000/svg';
const GRID=[['5','7','4'],['6','8','3'],['1','9','2']];
const sides=['a','b'],subzones=['A','B','C','D'];
const isUnit=x=>Number.isFinite(x)&&x>=0&&x<=1;
const validOrientation=orientation=>orientation==='normal'||orientation==='reversed';
function validPoint(point){
 if(!point||typeof point!=='object'||Array.isArray(point))return false;
 const proto=Object.getPrototypeOf(point);
 return (proto===null||proto===Object.prototype)&&Object.keys(point).length===2&&Object.hasOwn(point,'x')&&Object.hasOwn(point,'y')&&isUnit(point.x)&&isUnit(point.y);
}
const copyPoint=point=>({x:point.x,y:point.y});
function displayPoint(point,orientation='normal'){
 if(!validPoint(point)||!validOrientation(orientation))return null;
 return orientation==='normal'?copyPoint(point):{x:1-point.x,y:1-point.y};
}
function courtMeters(point){return validPoint(point)?{x:18*point.x,y:9*point.y}:null}
// Snap only floating-point arithmetic noise at grid boundaries, not approximate user input.
function scaleBoundary(value,count){const v=value*count,n=Math.round(v);return Math.abs(n-v)<=Number.EPSILON*count*4?n:v}
const bin=(value,count)=>Math.min(count-1,Math.floor(scaleBoundary(value,count)));
// Ties go toward the net and the team's right. At the net, an explicit team hint
// disambiguates the halves; otherwise the boundary belongs to B.
function zoneAt(point,sideHint){
 if(!validPoint(point)||(sideHint!==undefined&&sideHint!==null&&!sides.includes(sideHint)))return null;
 const side=point.x<.5?'a':point.x>.5?'b':sideHint||'b';
 const across=side==='a'?point.y:1-point.y,depth=side==='a'?2*point.x:2*(1-point.x);
 const row=bin(across,3),col=bin(depth,3);
 const right=bin(across,6)%2===1,front=bin(depth,6)%2===1;
 return {side,zone:GRID[row][col],subzone:right?(front?'B':'A'):(front?'C':'D')};
}
function fromLocal(side,depth,across){return side==='a'?{x:depth/2,y:across}:{x:1-depth/2,y:1-across}}
function zonePoint(side,zone,subzone=null){
 if(!sides.includes(side)||!(typeof zone==='string'||Number.isInteger(zone))||subzone!==null&&!subzones.includes(subzone))return null;
 zone=String(zone);
 const row=GRID.findIndex(z=>z.includes(zone));if(row<0)return null;
 const col=GRID[row].indexOf(zone),depthOffset=subzone===null?.5:subzone==='B'||subzone==='C'?.75:.25,acrossOffset=subzone===null?.5:subzone==='A'||subzone==='B'?.75:.25;
 return fromLocal(side,(col+depthOffset)/3,(row+acrossOffset)/3);
}
// SVG uses xMidYMid meet. Reject surrounding letterbox space rather than
// silently clamping an off-court click to a sideline. Coordinates are CSS pixels.
function pickPoint(clientX,clientY,rect,orientation='normal'){
 if(!rect||![clientX,clientY,rect.left,rect.top,rect.width,rect.height].every(Number.isFinite)||rect.width<=0||rect.height<=0||!validOrientation(orientation))return null;
 const width=Math.min(rect.width,2*rect.height),height=width/2;
 const left=rect.left+(rect.width-width)/2,top=rect.top+(rect.height-height)/2;
 const x=(clientX-left)/width,y=(clientY-top)/height;
 if(!isUnit(x)||!isUnit(y))return null;
 return displayPoint({x,y},orientation);
}
function trajectory(contact){
 if(!contact||!validPoint(contact.courtOrigin)||!validPoint(contact.courtTarget))return null;
 const origin=copyPoint(contact.courtOrigin),target=copyPoint(contact.courtTarget);
 // The contact's side is only a boundary hint for the starting point. Without
 // an explicit target-side field, the ending point uses the canonical net tie.
 // distanceMeters is the straight-line floor projection, not ball-flight length.
 return {origin,target,from:zoneAt(origin,sides.includes(contact.side)?contact.side:undefined),to:zoneAt(target),distanceMeters:Math.hypot((target.x-origin.x)*18,(target.y-origin.y)*9)};
}
function svgNode(svg,name,attrs={},label){
 const el=svg.ownerDocument.createElementNS(SVG,name);
 for(const [key,value] of Object.entries(attrs))el.setAttribute(key,String(value));
 if(label!==undefined)el.textContent=String(label);
 return el;
}
const pixels=(point,orientation)=>{const p=displayPoint(point,orientation);return {x:p.x*WIDTH,y:p.y*HEIGHT}};
const color=result=>result==='point'?'#13764e':result==='error'?'#b82f3b':'#205b97';
function renderCourt(svg,contacts=[],{orientation='normal',plot='trajectory',label}={}){
 if(!svg||svg.namespaceURI!==SVG||svg.localName!=='svg'||!svg.ownerDocument)throw Error('An SVG court is required');
 if(!Array.isArray(contacts))throw Error('Contacts must be an array');
 if(plot==='routes')plot='trajectory'; // presentation alias only, not a legacy-data conversion
 if(!validOrientation(orientation)||!['trajectory','both','origin','target','heat'].includes(plot))throw Error('Invalid court view');
 const add=(parent,name,attrs,text)=>{const el=svgNode(svg,name,attrs,text);parent.append(el);return el};
 const counts={origins:0,targets:0,trajectories:0},rows=[],bins=new Map();
 for(const c of contacts){
  if(!c||typeof c!=='object')continue;
  const origin=validPoint(c.courtOrigin)?copyPoint(c.courtOrigin):null,target=validPoint(c.courtTarget)?copyPoint(c.courtTarget):null;
  if(origin)counts.origins++;
  if(target){counts.targets++;if(plot==='heat'){const z=zoneAt(target),key=z.side+z.zone;bins.set(key,(bins.get(key)||0)+1)}}
  if(origin&&target)counts.trajectories++;
  if(origin||target)rows.push({origin,target,paint:color(c.result)});
 }
 svg.replaceChildren();svg.setAttribute('viewBox',`0 0 ${WIDTH} ${HEIGHT}`);svg.setAttribute('preserveAspectRatio','xMidYMid meet');
 svg.setAttribute('role','img');svg.setAttribute('aria-label',typeof label==='string'&&label.trim()?label:`Полная площадка 18 × 9 м. ${orientation==='normal'?'А слева, Б справа.':'Б слева, А справа.'} Начало: ${counts.origins}, цель: ${counts.targets}, траектории: ${counts.trajectories}.`);
 // Explicit aspect ratio gives a touch-friendly court without relying on the old
 // half-court CSS. No margin, padding, external resources or element IDs.
 svg.style.width='100%';svg.style.height='auto';svg.style.aspectRatio='2 / 1';svg.style.display='block';
 const base=add(svg,'g',{'aria-hidden':'true'}),marks=add(svg,'g',{'aria-hidden':'true'});
 const max=Math.max(1,...bins.values());
 for(const side of sides)for(const zone of GRID.flat()){
  const center=pixels(zonePoint(side,zone),orientation),x=center.x-45,y=center.y-45;
  const key=side+zone,n=bins.get(key)||0;
  add(base,'rect',{x,y,width:90,height:90,fill:side==='a'?'#fcf1e4':'#e7f2fc','data-zone':zone,'data-side':side});
  if(n){add(base,'rect',{x:x+2,y:y+2,width:86,height:86,fill:'#b82f3b',opacity:.18+.54*n/max,'data-role':'heat','data-zone':zone,'data-side':side,'data-count':n});add(base,'text',{x:center.x,y:center.y+8,'text-anchor':'middle','font-size':24,'font-weight':700,fill:'#10263e'},n)}
  add(base,'text',{x:x+9,y:y+22,fill:'#375169','font-size':18,'font-weight':650},zone);
 }
 // Regulation attack lines are solid. Middle/back division and transverse
 // thirds are analytical guides, explicitly differentiated with dashed strokes.
 for(const x of [90,450])add(base,'line',{x1:x,y1:0,x2:x,y2:HEIGHT,stroke:'#879aad','stroke-width':1,'stroke-dasharray':'5 5'});
 for(const x of [180,360])add(base,'line',{x1:x,y1:0,x2:x,y2:HEIGHT,stroke:'#48657b','stroke-width':2});
 for(const y of [90,180])add(base,'line',{x1:0,y1:y,x2:WIDTH,y2:y,stroke:'#879aad','stroke-width':1,'stroke-dasharray':'5 5'});
 add(base,'rect',{x:1,y:1,width:WIDTH-2,height:HEIGHT-2,fill:'none',stroke:'#314e68','stroke-width':2});
 add(base,'line',{x1:WIDTH/2,y1:0,x2:WIDTH/2,y2:HEIGHT,stroke:'#173852','stroke-width':4,'data-role':'net'});
 for(const side of sides){const point=pixels(fromLocal(side,.94,.06),orientation);add(base,'text',{x:point.x,y:Math.max(14,Math.min(HEIGHT-5,point.y+5)),'text-anchor':'middle','font-size':14,'font-weight':800,fill:'#173852'},side.toUpperCase())}
 if(plot==='heat')return counts;
 function route(a,b,paint){
  const dx=b.x-a.x,dy=b.y-a.y,d=Math.hypot(dx,dy);
  add(marks,'line',{x1:a.x,y1:a.y,x2:b.x,y2:b.y,stroke:paint,'stroke-width':2.2,'stroke-opacity':.68,'stroke-linecap':'round','data-role':'trajectory'});
  // Inline triangular arrowhead avoids duplicate SVG marker IDs across maps.
  // Centered along the line so the direction is visible even at court edges.
  if(d>2){const ux=dx/d,uy=dy/d,length=Math.min(11,d*.38),radius=length*.48,tip={x:a.x+dx*.6+ux*length/2,y:a.y+dy*.6+uy*length/2},back={x:tip.x-ux*length,y:tip.y-uy*length};add(marks,'polygon',{points:`${tip.x},${tip.y} ${back.x+uy*radius},${back.y-ux*radius} ${back.x-uy*radius},${back.y+ux*radius}`,fill:paint,opacity:.88,'data-role':'arrow'})}
 }
 function mark(point,role,paint){
  const p=pixels(point,orientation);
  if(role==='origin')add(marks,'circle',{cx:p.x,cy:p.y,r:5.8,fill:'#ffffff',stroke:paint,'stroke-width':2.2,opacity:.95,'data-role':role});
  else add(marks,'polygon',{points:`${p.x},${p.y-6} ${p.x+6},${p.y} ${p.x},${p.y+6} ${p.x-6},${p.y}`,fill:paint,stroke:'#ffffff','stroke-width':1.4,opacity:.95,'data-role':role});
 }
 if(plot==='trajectory')for(const row of rows)if(row.origin&&row.target)route(pixels(row.origin,orientation),pixels(row.target,orientation),row.paint);
 for(const row of rows){if(row.origin&&plot!=='target')mark(row.origin,'origin',row.paint);if(row.target&&plot!=='origin')mark(row.target,'target',row.paint)}
 return counts;
}
return {validPoint,displayPoint,courtMeters,zoneAt,zonePoint,pickPoint,trajectory,renderCourt};
});
