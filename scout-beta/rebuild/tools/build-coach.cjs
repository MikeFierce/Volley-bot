'use strict';
// Static coach build. No API connection or user material in the output.
// Usage: node tools/build-coach.cjs /absolute/path/to/empty-or-existing-scout-dist
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const root=path.resolve(__dirname,'..'),dist=process.argv[2];
if(!dist||!path.isAbsolute(dist)||path.resolve(dist)===root)throw Error('Choose a separate absolute output directory.');
const assets=['icon.svg','apple-touch-icon.png','icon-192.png','icon-512.png','manifest.webmanifest','review-demo.mp4','review-demo.webm','sw-p6-0.js','sw-p6-1.js','sw-p6-1-r2.js','sw-p7-0.js'];
fs.mkdirSync(dist,{recursive:true});
for(const f of fs.readdirSync(dist))if(!['index.html',...assets].includes(f))throw Error('Unexpected file in static directory: '+f);
let html=fs.readFileSync(path.join(root,'index.html'),'utf8');
function replace(pattern,insert){
 if((html.match(pattern)||[]).length!==1)throw Error('Static patch failed for '+pattern);
 html=html.replace(pattern,()=>insert);
}
replace(/<summary>Облачные копии матчей<\/summary>.*?(?=<button id="cloudConnect")/g,'<summary>Облачные копии отключены</summary><p class="muted">Матч и разметка хранятся в этом браузере. Скачайте отдельные JSON-копии протокола и видеоразбора. Сохраните исходное видео.</p>');
replace(/<\/head>/g,'<style>#cloudConnect,#cloudLoginForm,#cloudWorkspace{display:none!important}</style></head>');
replace(/<div id="cloudSyncIndicator"/g,'<div class="tag">Матчи хранятся на этом устройстве</div><div id="cloudSyncIndicator"');
replace(/async function cloudRequest\(endpoint,\{method='GET',body\}=\{\}\)\{/g,"async function cloudRequest(endpoint,{method='GET',body}={}){\n throw Error('В тестовой версии облачная синхронизация отключена.');");
// The shared test link opens the game immediately. The user can always resume an explicit view.
replace(/if\(location.hash==='#live'\)initialScreen='desk';/g,"if(location.hash==='#live')initialScreen='desk';try{if(!location.hash&&initialScreen==='setup'&&!localStorage.getItem(key+'-screen'))initialScreen='desk'}catch{}");
for(const m of html.matchAll(/<script(?:\s[^>]*)?>([\s\S]*?)<\/script>/g))new vm.Script(m[1]);
for(const name of assets)fs.copyFileSync(path.join(root,name),path.join(dist,name));
fs.writeFileSync(path.join(dist,'index.html'),html);
console.log('Coach build ready. '+assets.length+' assets plus verified standalone HTML.');
