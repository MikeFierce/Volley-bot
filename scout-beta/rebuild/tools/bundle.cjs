'use strict';
/* Synchronises the self-contained inline bundle in index.html with the module sources.
 * Usage: node tools/bundle.cjs        — rewrite index.html in place
 *        node tools/bundle.cjs --check — exit 1 if any inline copy differs */
const fs=require('node:fs'),path=require('node:path');
const root=path.resolve(__dirname,'..'),file=path.join(root,'index.html');
const modules=['durable','engine','match','coding','event-search','reports','season-registry','season','dvw-preview','dvw-legacy-p4','dvw-analysis','dvw-write','phase-analysis','transitions','video-alignment','video-render','court-geometry','pro-reports','pro-video'];
let html=fs.readFileSync(file,'utf8');const stale=[];
for(const name of modules){
 const source=fs.readFileSync(path.join(root,name+'.js'),'utf8').replace(/\r\n/g,'\n');
 const open='<script data-module="'+name+'">\n',start=html.indexOf(open);
 if(start<0)throw Error('Missing inline module '+name);
 const end=html.indexOf('</script>',start+open.length)-1;
 if(end<0)throw Error('Unterminated inline module '+name);
 if(!html.startsWith(source+'\n</script>',start+open.length)){stale.push(name);html=html.slice(0,start+open.length)+source+html.slice(end)}
}
if(process.argv.includes('--check')){if(stale.length){console.error('Inline bundle differs: '+stale.join(', '));process.exit(1)}console.log('Inline bundle in sync');}
else{fs.writeFileSync(file,html);console.log(stale.length?'Updated: '+stale.join(', '):'Already in sync');}
