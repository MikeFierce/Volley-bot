/* Independent browser regression. Run with Node and Playwright installed. */
const assert=require('node:assert/strict'),http=require('node:http'),fs=require('node:fs'),path=require('node:path');
const {chromium}=require('playwright');
const root=process.env.SCOUT_REBUILD||__dirname;
const server=http.createServer((req,res)=>{if(req.url==='/park'){res.setHeader('content-type','text/html');res.end('<title>Parked</title>');return}const file=new URL(req.url,'http://127.0.0.1').pathname.slice(1)||'index.html';if(!/^[a-z0-9.\-]+$/.test(file)){res.writeHead(404).end();return}try{res.setHeader('content-type',file.endsWith('.html')?'text/html; charset=utf-8':'application/javascript');res.end(fs.readFileSync(path.join(root,file)))}catch{res.writeHead(404).end()}});
(async()=>{
 let browser;try{
 await new Promise(r=>server.listen(0,'127.0.0.1',r));
 browser=await chromium.launch(process.env.CHROME_PATH?{executablePath:process.env.CHROME_PATH}:{});
 const context=await browser.newContext(),page=await context.newPage(),url='http://127.0.0.1:'+server.address().port+'/';
 const saved=p=>p.waitForFunction(()=>document.querySelector('#writerNotice').hidden&&/ревизия \d+/.test(document.querySelector('#saveState').textContent));
 page.setDefaultTimeout(5000);const pageErrors=[];page.on('pageerror',e=>pageErrors.push(e.message));
 const raw='a1s+ >a',codes=page.locator('#proCodes'),score=page.locator('#score');
 await page.goto(url);await saved(page).catch(async e=>{console.error(await page.locator('#writerNotice').textContent());throw e});await page.locator('#tabLive').click();await page.locator('#proMode').click();
 await codes.fill(raw);await page.waitForFunction(()=>document.querySelector('#proDraftState')?.textContent.includes('сохранён'),undefined,{timeout:3000});await page.reload();await saved(page);
 await page.waitForFunction(value=>document.querySelector('#proCodes').value===value,raw, {timeout:3000});
 assert.equal(await codes.inputValue(),raw,'same-tab reload must preserve raw PRO text');
 assert.match(await page.locator('#proDraftState').innerText(),/не записан в матч/i);
 assert.ok(await page.locator('#proApply').isDisabled());
 assert.match(await score.innerText(),/0\s*:\s*0/);
 const other=await context.newPage();await other.goto(url);
 await other.waitForFunction(()=>document.querySelector('#writerNotice').textContent.includes('просмотр'));
 assert.equal(await other.locator('#proCodes').inputValue(),'');
 assert.ok(await other.locator('#proCodes').isDisabled());
 await other.close();
 await page.locator('#winA').evaluate(el=>el.click());await saved(page);
 assert.equal(await codes.inputValue(),'','old raw text must not carry into next rally');
 await codes.fill(raw);await page.locator('#proClear').click();await page.reload();await saved(page);
 assert.equal(await codes.inputValue(),'','cleared text must not be recovered');
 await page.locator('#proPlayers button:not([disabled])').first().click();const inserted=await codes.inputValue();assert.notEqual(inserted,'');
 await page.waitForFunction(()=>document.querySelector('#proDraftState').textContent.includes('сохранён'));await page.reload();await saved(page);await page.waitForFunction(value=>document.querySelector('#proCodes').value===value,inserted,{timeout:3000});assert.equal(await codes.inputValue(),inserted,'roster-generated code persists too');
 await page.locator('#proClear').click();
 await codes.fill('>a');await page.locator('#proPreview').click();await page.locator('#proApply').click();await saved(page);await page.reload();await saved(page);
 assert.equal(await codes.inputValue(),'');assert.match(await score.innerText(),/2\s*:\s*0/);
 await codes.fill(raw);await page.waitForFunction(()=>document.querySelector('#proDraftState').textContent.includes('сохранён'));
 // Navigate away to release the writer lock while retaining same-tab sessionStorage.
 await page.goto(url+'park');const newer=await context.newPage();await newer.goto(url);await saved(newer);
 await newer.locator('#winB').evaluate(el=>el.click());await saved(newer);await newer.close();
 await page.goto(url);await saved(page);assert.equal(await codes.inputValue(),'','session draft must not cross a confirmed revision written by another tab');
 assert.match(await score.innerText(),/2\s*:\s*1/);assert.deepEqual(pageErrors,[]);
 console.log('PASS PRO session draft: same-context recovery, no implicit preview/commit, readonly isolation, stale-rally and newer-writer rejection, clear, roster insertion, explicit apply');
 }finally{if(browser)await browser.close();server.close()}
})().catch(err=>{console.error(err);process.exitCode=1});
