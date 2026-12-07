'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),os=require('node:os'),crypto=require('node:crypto');
const {openStore,createUser,createServer}=require('./server.cjs'),M=require('../rebuild/match.js');
test('authenticated revisioned match API, isolation, replay, restart',async()=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'scout-api-')),file=path.join(dir,'data.sqlite'),origin='https://scout.test';let db=openStore(file),server,url;
 const start=async()=>{server=createServer({db,origin});await new Promise(r=>server.listen(0,'127.0.0.1',r));url='http://127.0.0.1:'+server.address().port};
 const stop=async()=>{await new Promise(r=>server.close(r));server=null};
 try{
  await createUser(db,'andrey','synthetic-password-one');await createUser(db,'other','synthetic-password-two');await start();
  async function req(p,{method='GET',cookie,body,requestOrigin=origin}={}){
   const headers={};if(cookie)headers.Cookie=cookie;if(method!=='GET')headers.Origin=requestOrigin;if(body!==undefined)headers['Content-Type']='application/json';
   const r=await fetch(url+p,{method,headers,body:body===undefined?undefined:JSON.stringify(body)});return {status:r.status,body:await r.json(),cookie:r.headers.get('set-cookie')};
  }
  assert.equal((await req('/api/matches')).status,401);
  assert.equal((await req('/api/session',{method:'POST',body:{login:'andrey',password:'incorrect-password'}})).status,401);
  assert.equal((await req('/api/session',{method:'POST',requestOrigin:'https://wrong.test',body:{login:'andrey',password:'synthetic-password-one'}})).status,403);
  const a=await req('/api/session',{method:'POST',body:{login:'andrey',password:'synthetic-password-one'}}),b=await req('/api/session',{method:'POST',body:{login:'other',password:'synthetic-password-two'}});
  assert.equal(a.status,200);assert.equal(b.status,200);assert.match(a.cookie,/HttpOnly.*SameSite=Strict.*Secure/);
  const ca=a.cookie.split(';')[0],cb=b.cookie.split(';')[0];
  const rosters={a:[],b:[]},lineups={a:{},b:{}};for(const side of ['a','b'])for(let i=1;i<=6;i++){const id=side+i;rosters[side].push({id,role:'field'});lineups[side][i]=id}
  const match=M.startSet(M.newMatch({rosters}),{lineups,firstServer:'a'}),snapshot={schema:1,revision:1,match,draft:[],teamNames:{a:'A',b:'B'},colorSchemes:{a:{field:'#ffffff',libero:'#000000'},b:{field:'#000000',libero:'#ffffff'}}};
  const id=crypto.randomUUID(),p='/api/matches/'+id,first={expectedRevision:0,requestId:crypto.randomUUID(),snapshot};
  assert.equal((await req(p,{method:'PUT',cookie:ca,body:first})).body.revision,1);
  assert.equal((await req(p,{method:'PUT',cookie:ca,body:first})).body.replayed,true);
  assert.equal((await req(p,{method:'PUT',cookie:ca,body:{...first,snapshot:{...snapshot,revision:2}}})).status,409);
  assert.equal((await req(p,{cookie:cb})).status,404);assert.deepEqual((await req('/api/matches',{cookie:cb})).body.matches,[]);
  assert.equal((await req(p,{method:'PUT',cookie:cb,body:{...first,expectedRevision:1,requestId:crypto.randomUUID()}})).status,409);
  const second={expectedRevision:1,requestId:crypto.randomUUID(),snapshot:{...snapshot,revision:2,match:M.appendRally(match,{id:'point',winner:'a'})}};
  const race=await Promise.all([req(p,{method:'PUT',cookie:ca,body:second}),req(p,{method:'PUT',cookie:ca,body:{...second,requestId:crypto.randomUUID()}})]);
  assert.deepEqual(race.map(r=>r.status).sort(),[200,409]);
  assert.equal((await req(p,{method:'PUT',cookie:ca,body:{...second,expectedRevision:2,requestId:crypto.randomUUID(),snapshot:{...snapshot,draft:[{side:'a',playerId:'absent',skill:'Подача',quality:'+'}]}}})).status,400);
  assert.equal((await req(p,{method:'PUT',cookie:ca,requestOrigin:'https://wrong.test',body:second})).status,403);
  await stop();db.close();db=openStore(file);await start();
  const result=await req(p,{cookie:ca});assert.equal(result.body.revision,2);assert.equal(M.derive(result.body.snapshot.match).sets[0].score.a,1);
  assert.equal((await req('/api/session',{method:'DELETE',cookie:ca})).status,200);assert.equal((await req(p,{cookie:ca})).status,401);
  assert.equal((await fetch(url+'/.env')).status,404);assert.equal((await fetch(url+'/server.cjs')).status,404);
 }finally{if(server)await stop();db.close();fs.rmSync(dir,{recursive:true,force:true})}
});
