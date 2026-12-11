'use strict';
const assert=require('node:assert/strict'),http=require('node:http'),fs=require('node:fs'),path=require('node:path'),{chromium}=require('playwright');
const source=path.resolve(__dirname,'..');
const server=http.createServer((req,res)=>{try{
 const file=new URL(req.url,'http://127.0.0.1').pathname.slice(1)||'index.html';
 if(!/^[a-z0-9.\-]+$/.test(file))throw Error();
 res.setHeader('content-type',file.endsWith('.html')?'text/html; charset=utf-8':file.endsWith('.js')?'application/javascript':file.endsWith('.svg')?'image/svg+xml':'application/json');
 res.end(fs.readFileSync(path.join(source,file)));
}catch{res.statusCode=404;res.end();}});
(async()=>{let b;try{
 await new Promise(r=>server.listen(0,'127.0.0.1',r));const url='http://127.0.0.1:'+server.address().port+'/index.html';
 b=await chromium.launch(process.env.PW_CHROME_PATH?{executablePath:process.env.PW_CHROME_PATH}:{});const p=await b.newPage({viewport:{width:1440,height:900},serviceWorkers:'block'});p.setDefaultTimeout(5000);
 const save=()=>p.waitForFunction(()=>document.querySelector('#saveState')?.textContent.startsWith('Сохранено')&&document.querySelector('#writerNotice').hidden);
 await p.goto(url);await save();await p.locator('#tabLive').click();await p.locator('#proMode').click();
 const codes=p.locator('#proCodes'),warning=p.locator('#proSequenceWarning');
 await codes.fill('a1s+ b6r# b3p+ b4a+:i b4a#:p >b');await codes.press('Control+Shift+Enter');
 assert.ok(await warning.isVisible(),'four same-side non-block contacts should be flagged');
 assert.match(await warning.innerText(),/4 касания|4 касаний/i);
 assert.ok(await p.locator('#proApply').isDisabled());
 await codes.press('Control+Enter');await save();
 assert.match(await p.locator('#proStatus').innerText(),/подтверд/i);
 await p.locator('#proSequenceAccept').check();assert.equal(await p.locator('#proApply').isDisabled(),false);
 assert.match(await p.locator('#score').innerText(),/0\s*:\s*0/);
 await codes.fill('a1s+ b6r# b3p+ b4a#@5:p >b');assert.equal(await warning.isVisible(),false);
 await codes.press('Control+Shift+Enter');assert.equal(await warning.isVisible(),false);
 await codes.press('Control+Enter');await save();assert.match(await p.locator('#score').innerText(),/0\s*:\s*1/);
 console.log('PASS PRO sequence quality guard, no ledger mutation before commit, clean correction and legal rally');
}finally{if(b)await b.close();server.close()}})().catch(e=>{console.error(e);process.exitCode=1;server.close()});
