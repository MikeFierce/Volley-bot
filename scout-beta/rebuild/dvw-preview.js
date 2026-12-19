/* Bounded local DVW inspection, not a match importer. Format observations:
 * https://github.com/openvolley/datavolley/blob/master/R/read_dv.R
 * https://datavolley.openvolley.org/reference/dv_read.html
 * Content is deliberately opaque; no codebook, outcome, or match reconstruction.
 */
(function(root,factory){
 'use strict';
 if(typeof module==='object'&&module.exports)module.exports=factory();
 else root.ScoutDvwPreview=factory();
})(globalThis,function(){
 'use strict';
 const LIMITS=Object.freeze({maxBytes:4*1024*1024,maxRows:20000,maxLineChars:8192,maxSections:128,previewRows:200});
 const magic='3DATAVOLLEYSCOUT',known=new Set([magic,'3MATCH','3TEAMS','3SCOUT']);
 const encodings=new Set(['utf-8','windows-1250','windows-1251','windows-1252']);
 function fail(code,line=null){throw Object.assign(new Error(code),{code,line})}
 function scan(input,{encoding='utf-8',allowTrailingNul=false,keepRecords=true}={}){
  const bytes=input instanceof Uint8Array?input:input instanceof ArrayBuffer?new Uint8Array(input):null;
  if(!bytes)fail('INVALID_INPUT');
  if(bytes.length>LIMITS.maxBytes)fail('FILE_TOO_LARGE');
  if(!encodings.has(encoding))fail('UNSUPPORTED_ENCODING');
  const hasUtf8Bom=bytes[0]===0xef&&bytes[1]===0xbb&&bytes[2]===0xbf;
  const utf16=(bytes[0]===0xff&&bytes[1]===0xfe)||(bytes[0]===0xfe&&bytes[1]===0xff);
  const utf32=bytes[0]===0&&bytes[1]===0&&bytes[2]===0xfe&&bytes[3]===0xff;
  if(utf16||utf32)fail('UNSUPPORTED_BOM');
  if(hasUtf8Bom&&encoding!=='utf-8')fail('ENCODING_CONFLICT');
  let text;
  try{text=new TextDecoder(encoding,{fatal:true,ignoreBOM:true}).decode(hasUtf8Bom?bytes.subarray(3):bytes)}
  catch{fail('INVALID_ENCODING')}
  if(allowTrailingNul)text=text.replace(/\r?\n\x00{1,32}(?:\r?\n)?$/,'\n');
  const lines=text.split(/\r?\n/);
  if(lines.at(-1)==='')lines.pop();
  if(lines.length>LIMITS.maxRows)fail('TOO_MANY_LINES');
  if(lines[0]!=='['+magic+']')fail('INVALID_HEADER',1);
  const sections=[],seen=new Set(),records=new Map(),diagnostics=[],metadata={match:[],teams:[]},events=[];
  const outputs={'3MATCH':metadata.match,'3TEAMS':metadata.teams,'3SCOUT':events};
  let active;
  for(let i=0;i<lines.length;i++){
   const row=lines[i],line=i+1;
   if(row.length>LIMITS.maxLineChars)fail('LINE_TOO_LONG',line);
   // Tabs are allowed in display-only data, but binary/C1 control characters are not.
   if(/[\u0000-\u0008\u000b-\u001f\u007f-\u009f\ufeff]/.test(row))fail('INVALID_CONTROL',line);
   if(row.startsWith('[')){
    const section=/^\[([A-Z0-9][A-Z0-9_-]{0,62})\]$/.exec(row)?.[1];
    if(!section)fail('INVALID_SECTION',line);
    if(seen.has(section))fail('DUPLICATE_SECTION',line);
    if(sections.length>=LIMITS.maxSections)fail('TOO_MANY_SECTIONS',line);
    seen.add(section);active={name:section,line,rowCount:0};sections.push(active);if(keepRecords)records.set(section,[]);
    if(!known.has(section))diagnostics.push({code:'UNSUPPORTED_SECTION',line,section});
   }else if(row.trim()!==''){
    active.rowCount++;
    if(keepRecords)records.get(active.name).push({line,text:row});
    const output=outputs[active.name];
    if(output&&output.length<LIMITS.previewRows)output.push({line,text:row});
   }
  }
  for(const name of ['3MATCH','3TEAMS'])if(!seen.has(name))fail('MISSING_SECTION');
  for(const section of sections){
   if(outputs[section.name]&&section.rowCount>LIMITS.previewRows)
    diagnostics.push({code:'PREVIEW_TRUNCATED',line:section.line,section:section.name});
  }
  if(!seen.has('3SCOUT'))diagnostics.push({code:'NO_SCOUT_SECTION',line:null});
  return {format:'dvw-preview-v1',encoding,hasUtf8Bom,sections,metadata,events,eventCount:sections.find(s=>s.name==='3SCOUT')?.rowCount??0,diagnostics,...(keepRecords?{records}:{})};
 }
 // The external DVW court raster uses 100 transverse x 101 longitudinal bins including
 // margins (OpenVolley R/plot.R dv_xy2index/dv_index2xy). DVW shot/set coordinates put
 // the acting team at the lower end; our normalized full court always has A on the left.
 // These converters are only used by our documented native profile for S/A/E. Reception
 // and dig coordinates in vendor files may refer to an opponent's preceding serve/attack.
 const pointWireIndex=(point,side)=>{
  if(!['a','b'].includes(side)||!point||![point.x,point.y].every(n=>Number.isFinite(n)&&n>=0&&n<=1))return null;
  const x=side==='a'?point.y:1-point.y,y=side==='a'?point.x:1-point.x;
  // Avoid selecting a grid cell whose centre lies beyond the closed in-bounds court.
  const xi=Math.min(90,Math.max(11,Math.floor(80*x+11))),yi=Math.min(91,Math.max(11,Math.floor(81*y+11)));
  return String(xi+(yi-1)*100).padStart(4,'0');
 };
 const rawWireIndex=value=>typeof value==='string'&&/^\d{1,5}$/.test(value)&&Number(value)>=1&&Number(value)<=10100?Number(value):null;
 function pointFromWireIndex(value,side){
  const index=rawWireIndex(value);if(!index||!['a','b'].includes(side))return null;
  const xi=(index-1)%100+1,yi=Math.floor((index-1)/100)+1,x=(yi-10.5)/81,y=(xi-10.5)/80;
  if(x<0||x>1||y<0||y>1)return null;
  return side==='a'?{x,y}:{x:1-x,y:1-y};
 }
 const preview=(input,options={})=>scan(input,{...options,allowTrailingNul:false,keepRecords:false});
 return Object.freeze({preview,scan,LIMITS,pointWireIndex,pointFromWireIndex,rawWireIndex});
});
