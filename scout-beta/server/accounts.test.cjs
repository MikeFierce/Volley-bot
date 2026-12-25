'use strict';
/* Release hardening: account management, proxy-aware rate limits, migrations, health, backups. */
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),os=require('node:os'),crypto=require('node:crypto'),{execFileSync}=require('node:child_process');
const S=require('./server.cjs'),M=require('../rebuild/match.js');
const origin='https://scout.test';
async function harness(options={}){
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'scout-acc-')),file=path.join(dir,'data.sqlite'),db=S.openStore(file);
 const server=S.createServer({db,origin,...options});await new Promise(r=>server.listen(0,'127.0.0.1',r));const url='http://127.0.0.1:'+server.address().port;
 async function req(p,{method='GET',cookie,body,headers={}}={}){
  const h={...headers};if(cookie)h.Cookie=cookie;if(method!=='GET')h.Origin=origin;if(body!==undefined)h['Content-Type']='application/json';
  const r=await fetch(url+p,{method,headers:h,body:body===undefined?undefined:JSON.stringify(body)});return {status:r.status,body:await r.json().catch(()=>null),cookie:r.headers.get('set-cookie')?.split(';')[0]};
 }
 const close=async()=>{await new Promise(r=>server.close(r));db.close();fs.rmSync(dir,{recursive:true,force:true})};
 return {dir,file,db,req,close};
}
const snapshot=()=>{const rosters={a:[],b:[]},lineups={a:{},b:{}};for(const side of ['a','b'])for(let i=1;i<=6;i++){const id=side+i;rosters[side].push({id,role:'field'});lineups[side][i]=id}return {schema:1,revision:1,match:M.startSet(M.newMatch({rosters}),{lineups,firstServer:'a'}),draft:[],teamNames:{a:'Рубеж',b:'Гости'},colorSchemes:{a:{field:'#ffffff',libero:'#000000'},b:{field:'#000000',libero:'#ffffff'}}}};
test('password change rotates the session, signs out other devices and rejects weak or wrong input',async()=>{
 const h=await harness();try{
  await S.createUser(h.db,'andrey','synthetic-password-one');
  const a=await h.req('/api/session',{method:'POST',body:{login:'andrey',password:'synthetic-password-one'}}),b=await h.req('/api/session',{method:'POST',body:{login:'andrey',password:'synthetic-password-one'}});
  assert.equal(a.status,200);assert.equal(b.status,200);
  assert.equal((await h.req('/api/password',{method:'POST',cookie:a.cookie,body:{currentPassword:'wrong-password-xx',newPassword:'another-strong-pass'}})).status,401);
  assert.equal((await h.req('/api/password',{method:'POST',cookie:a.cookie,body:{currentPassword:'synthetic-password-one',newPassword:'short'}})).status,400);
  assert.equal((await h.req('/api/password',{method:'POST',cookie:a.cookie,body:{currentPassword:'synthetic-password-one',newPassword:'synthetic-password-one'}})).status,400);
  const changed=await h.req('/api/password',{method:'POST',cookie:a.cookie,body:{currentPassword:'synthetic-password-one',newPassword:'synthetic-password-two'}});
  assert.equal(changed.status,200);assert.match(changed.cookie,/scout_session=[0-9a-f]{64}/);
  assert.equal((await h.req('/api/session',{cookie:a.cookie})).status,401,'old cookie revoked');
  assert.equal((await h.req('/api/session',{cookie:b.cookie})).status,401,'other device signed out');
  assert.equal((await h.req('/api/session',{cookie:changed.cookie})).body.login,'andrey');
  assert.equal((await h.req('/api/session',{method:'POST',body:{login:'andrey',password:'synthetic-password-one'}})).status,401);
  assert.equal((await h.req('/api/session',{method:'POST',body:{login:'andrey',password:'synthetic-password-two'}})).status,200);
  // sign out everywhere
  const c=await h.req('/api/session',{method:'POST',body:{login:'andrey',password:'synthetic-password-two'}});
  assert.equal((await h.req('/api/sessions',{method:'DELETE',cookie:changed.cookie})).status,200);
  assert.equal((await h.req('/api/session',{cookie:c.cookie})).status,401);
 }finally{await h.close()}
});
test('operator commands: reset, disable, enable, revoke, list and backup',async()=>{
 const h=await harness();try{
  await S.createUser(h.db,'coach','synthetic-coach-pass');
  const s=await h.req('/api/session',{method:'POST',body:{login:'coach',password:'synthetic-coach-pass'}});
  const id=crypto.randomUUID();assert.equal((await h.req('/api/matches/'+id,{method:'PUT',cookie:s.cookie,body:{expectedRevision:0,requestId:crypto.randomUUID(),snapshot:snapshot()}})).status,200);
  S.setDisabled(h.db,'coach',true);
  assert.equal((await h.req('/api/matches',{cookie:s.cookie})).status,401,'disabled account loses its sessions');
  assert.equal((await h.req('/api/session',{method:'POST',body:{login:'coach',password:'synthetic-coach-pass'}})).status,401);
  S.setDisabled(h.db,'coach',false);
  const again=await h.req('/api/session',{method:'POST',body:{login:'coach',password:'synthetic-coach-pass'}});assert.equal(again.status,200);
  const list=(await h.req('/api/matches',{cookie:again.cookie})).body.matches;assert.equal(list.length,1);assert.deepEqual(list[0].teamNames,{a:'Рубеж',b:'Гости'});
  assert.equal(S.revokeSessions(h.db,'coach'),1);assert.equal((await h.req('/api/matches',{cookie:again.cookie})).status,401);
  await S.setPassword(h.db,'coach','operator-reset-pass');
  assert.equal((await h.req('/api/session',{method:'POST',body:{login:'coach',password:'operator-reset-pass'}})).status,200);
  await assert.rejects(()=>S.setPassword(h.db,'coach','short'),/weak_password/);
  assert.throws(()=>S.setDisabled(h.db,'nobody',true),/Unknown login/);
  const users=S.listUsers(h.db);assert.equal(users.length,1);assert.equal(users[0].login,'coach');assert.equal(users[0].matches,1);assert.equal(users[0].disabled,0);
  const target=path.join(h.dir,'backup.sqlite');S.backup(h.db,target);assert.throws(()=>S.backup(h.db,target),/exists/);
  const copy=S.openStore(target);try{assert.equal(copy.prepare('SELECT COUNT(*) AS n FROM matches').get().n,1)}finally{copy.close()}
  assert.equal((await h.req('/api/health')).body.ok,true);
 }finally{await h.close()}
});
test('per-login lockout and proxy-aware client address',async()=>{
 const h=await harness({trustProxy:true});try{
  await S.createUser(h.db,'target','synthetic-target-pass');
  for(let i=0;i<10;i++){const r=await h.req('/api/session',{method:'POST',body:{login:'target',password:'wrong-password-'+i},headers:{'X-Forwarded-For':'203.0.113.'+(i+1)}});assert.equal(r.status,401)}
  assert.equal((await h.req('/api/session',{method:'POST',body:{login:'target',password:'synthetic-target-pass'},headers:{'X-Forwarded-For':'203.0.113.200'}})).status,429,'account locked after 10 failures');
  // a different account through the same proxy is not affected by the lockout or by other clients' limits
  await S.createUser(h.db,'other','synthetic-other-pass');
  for(let i=0;i<12;i++)await h.req('/api/session',{method:'POST',body:{login:'nobody',password:'x'},headers:{'X-Forwarded-For':'198.51.100.7'}});
  assert.equal((await h.req('/api/session',{method:'POST',body:{login:'nobody',password:'x'},headers:{'X-Forwarded-For':'198.51.100.7'}})).status,429,'noisy client limited');
  assert.equal((await h.req('/api/session',{method:'POST',body:{login:'other',password:'synthetic-other-pass'},headers:{'X-Forwarded-For':'198.51.100.8'}})).status,200,'other clients still sign in');
  const fake={socket:{remoteAddress:'203.0.113.9'},headers:{'x-forwarded-for':'10.0.0.1'}};
  assert.equal(S.clientAddress(fake,true),'203.0.113.9','forwarded header ignored unless the peer is the loopback proxy');
  assert.equal(S.clientAddress({socket:{remoteAddress:'127.0.0.1'},headers:{'x-forwarded-for':'1.1.1.1, 192.0.2.4'}},true),'192.0.2.4');
  assert.equal(S.clientAddress({socket:{remoteAddress:'127.0.0.1'},headers:{'x-forwarded-for':'192.0.2.4'}},false),'127.0.0.1');
 }finally{await h.close()}
});
test('older databases migrate in place and PNG icons are served',async()=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'scout-mig-')),file=path.join(dir,'old.sqlite');
 try{
  const {DatabaseSync}=require('node:sqlite'),old=new DatabaseSync(file);
  old.exec(`CREATE TABLE users(id INTEGER PRIMARY KEY, login TEXT NOT NULL UNIQUE, salt TEXT NOT NULL, password_hash TEXT NOT NULL);CREATE TABLE sessions(token_hash TEXT PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE, expires INTEGER NOT NULL);CREATE TABLE matches(user_id INTEGER NOT NULL REFERENCES users(id), id TEXT NOT NULL, revision INTEGER NOT NULL, payload TEXT NOT NULL, digest TEXT NOT NULL, request_id TEXT NOT NULL, updated INTEGER NOT NULL, PRIMARY KEY(user_id,id));`);
  old.prepare('INSERT INTO users(login,salt,password_hash) VALUES(?,?,?)').run('legacy','00','00');old.prepare('INSERT INTO matches VALUES(1,?,1,?,?,?,1)').run(crypto.randomUUID(),JSON.stringify({teamNames:{a:'A',b:'B'}}),'d','r');old.close();
  const db=S.openStore(file);try{assert.equal(S.listUsers(db)[0].disabled,0);const server=S.createServer({db,origin});await new Promise(r=>server.listen(0,'127.0.0.1',r));const url='http://127.0.0.1:'+server.address().port;
   try{for(const f of ['apple-touch-icon.png','icon-192.png','icon-512.png']){const r=await fetch(url+'/'+f);assert.equal(r.status,200);assert.equal(r.headers.get('content-type'),'image/png')}assert.equal((await fetch(url+'/sw-p5-0.js')).status,200);for(const version of ['sw-p6-0.js','sw-p6-1.js','sw-p6-1-r2.js','sw-p7-0.js'])assert.equal((await fetch(url+'/'+version)).status,200);
   for(const ext of ['mp4','webm']){const res=await fetch(url+'/review-demo.'+ext);assert.equal(res.status,200);assert.equal(res.headers.get('content-type'),'video/'+ext);assert.ok((await res.arrayBuffer()).byteLength>10000)}
   assert.equal((await fetch(url+'/private.mp4')).status,404);assert.equal((await fetch(url+'/tests/realistic-match.cjs')).status,404)}
   finally{await new Promise(r=>server.close(r))}}finally{db.close()}
 }finally{fs.rmSync(dir,{recursive:true,force:true})}
});
test('command-line administration reads secrets from standard input only',()=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'scout-cli-')),env={...process.env,SCOUT_DB:path.join(dir,'cli.sqlite')},run=(args,input)=>execFileSync(process.execPath,[path.join(__dirname,'server.cjs'),...args],{env,input,encoding:'utf8'});
 try{
  assert.match(run(['create-user','andrey'],'synthetic-cli-password\n'),/User created/);
  assert.match(run(['list-users']),/andrey\tactive\tmatches=0\tsessions=0/);
  assert.match(run(['reset-password','andrey'],'replaced-cli-password\n'),/Password replaced/);
  assert.match(run(['disable-user','andrey']),/disabled/);assert.match(run(['list-users']),/andrey\tdisabled/);
  assert.match(run(['enable-user','andrey']),/enabled/);
  assert.match(run(['backup',path.join(dir,'b.sqlite')]),/Backup written/);
  assert.throws(()=>run(['unknown']),/Unknown command/);
 }finally{fs.rmSync(dir,{recursive:true,force:true})}
});

test('concurrent password changes accept only one verified session and revoke the other',async()=>{
 const h=await harness();try{
  await S.createUser(h.db,'coach','synthetic-original-password');
  const login=await h.req('/api/session',{method:'POST',body:{login:'coach',password:'synthetic-original-password'}});
  const next=['synthetic-replacement-one','synthetic-replacement-two'];
  const results=await Promise.all(next.map(newPassword=>h.req('/api/password',{method:'POST',cookie:login.cookie,body:{currentPassword:'synthetic-original-password',newPassword}})));
  assert.deepEqual(results.map(r=>r.status).sort(),[200,401]);const winner=results.findIndex(r=>r.status===200);
  assert.equal((await h.req('/api/session',{cookie:results[winner].cookie})).status,200);
  assert.equal((await h.req('/api/session',{cookie:login.cookie})).status,401);
  assert.equal((await h.req('/api/session',{method:'POST',body:{login:'coach',password:next[winner]}})).status,200);
  assert.equal((await h.req('/api/session',{method:'POST',body:{login:'coach',password:next[1-winner]}})).status,401);
 }finally{await h.close()}
});
