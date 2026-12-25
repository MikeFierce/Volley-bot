'use strict';
const fs=require('node:fs'),path=require('node:path'),os=require('node:os'),assert=require('node:assert/strict'),{execFileSync}=require('node:child_process'),crypto=require('node:crypto');
const {test}=require('node:test');
const fromRoot=f=>require(path.resolve(__dirname,'../rebuild',f));
const api=fromRoot('../server/server.cjs'),{realisticMatch}=fromRoot('tests/realistic-match.cjs'),R=fromRoot('video-review.js'),PV=fromRoot('pro-video.js'),E=fromRoot('engine.js'),A=fromRoot('dvw-analysis.js'),W=fromRoot('dvw-write.js');
test('two full match video ledgers agree with DVW and survive the deployment backup and restore script',{skip:process.platform==='win32'?'requires a POSIX shell':false},async()=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'scout-restoration-')),dump=path.join(dir,'dump'),dbfile=path.join(dir,'original.sqlite'),origin='https://scout.test';
 let db=api.openStore(dbfile),server=null;
 try{
  const password=crypto.randomBytes(24).toString('hex');
  await api.createUser(db,'coachtest',password);const user=(await api.authenticate(db,'coachtest',password)).id;
  const teamNames={a:'Рубеж',b:'Гости'},colorSchemes={a:{field:'#FFFFFF',libero:'#000000'},b:{field:'#000000',libero:'#FFFFFF'}},results=[];
  for(const seed of [7,11]){
   const match=realisticMatch({seed}),id=crypto.randomUUID();
   for(let revision=1;revision<3;revision++)api.putMatch(db,user,id,{expectedRevision:revision-1,requestId:crypto.randomUUID(),snapshot:{schema:1,revision,match,draft:[],teamNames,colorSchemes}});
   const source=PV.rows(match,E),live=R.liveRows(source,side=>teamNames[side],(side,id)=>match.rosters[side].find(p=>p.id===id).name);
   const report=A.build(new TextEncoder().encode(W.write(match,{teamNames,date:'2026-12-25',time:'19:00:00'}))),dvw=R.dvwRows(report,A.skills);
   const project=R.project({fingerprint:'f'.repeat(64),size:1024,duration:86400000},[]),notes=R.transfer(project,live),foreign=R.transfer(project,dvw);
   assert.equal(notes.added,source.filter(c=>Number.isFinite(c.videoTimeSec)).length);
   assert.ok(notes.added>300);assert.equal(notes.added,foreign.added);assert.equal(notes.duplicates,0);
   const meta=items=>items.project.marks.map(m=>[m.at,m.team,m.skill,m.grade,m.rally,m.set]);
   assert.deepEqual(meta(notes),meta(foreign));assert.equal(R.transfer(notes.project,live).added,0);
   assert.deepEqual(R.parse(JSON.stringify(notes.project),project.media),notes.project);
   results.push({sets:match.sets.length,points:report.points.length,live:notes.added,dvw:foreign.added});
  }
  const state=db=>db.prepare('SELECT id,revision,payload FROM matches ORDER BY id').all();
  const expected=state(db);execFileSync('sh',[path.resolve(__dirname,'../deploy/backup.sh')],{env:{...process.env,SCOUT_BACKUP_DAYS:'30',SCOUT_DB:dbfile,SCOUT_BACKUP_DIR:dump}});db.close();db=null;
  const fresh=path.join(dir,'restored.sqlite');fs.copyFileSync(path.join(dump,fs.readdirSync(dump)[0]),fresh);db=api.openStore(fresh);
  assert.equal(db.prepare('pragma integrity_check').get().integrity_check,'ok');assert.deepEqual(state(db),expected);assert.equal(api.listUsers(db)[0].matches,2);
  server=api.createServer({db,origin});await new Promise(ok=>server.listen(0,'127.0.0.1',ok));const host='http://127.0.0.1:'+server.address().port;
  const root=await fetch(host+'/',{method:'HEAD'});assert.equal(root.headers.get('x-frame-options'),'DENY');assert.match(root.headers.get('content-security-policy'),/media-src 'self' blob:/);
  assert.deepEqual(await (await fetch(host+'/api/health')).json(),{ok:true});
  const auth=await fetch(host+'/api/session',{method:'POST',headers:{Origin:origin,'Content-Type':'application/json'},body:JSON.stringify({login:'coachtest',password})});
  assert.equal(auth.status,200);const cookie=auth.headers.get('set-cookie').split(';')[0];
  const matches=await (await fetch(host+'/api/matches',{headers:{cookie}})).json();assert.deepEqual(matches.matches.map(m=>m.revision),[2,2]);
  console.log('PASS isolated API, restore on separate DB, payload and revisions, login and list after restore, full LIVE → DVW video ledger equality',results);
 }finally{if(server)await new Promise(done=>server.close(done));if(db)db.close();fs.rmSync(dir,{recursive:true,force:true})}
});
