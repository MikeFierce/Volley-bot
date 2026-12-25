'use strict';
/* Standalone Scout API, intentionally isolated from the bot. Node 22.13+.
 * Accounts: operator-provisioned (CLI), self-service password change, sign-out everywhere,
 * disable/enable, per-login and per-client rate limits that stay correct behind a reverse
 * proxy (SCOUT_TRUST_PROXY=1), health check and consistent SQLite backups. */
const http=require('node:http'),fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto'),{promisify}=require('node:util'),{DatabaseSync}=require('node:sqlite');
const M=require('../rebuild/match.js'),E=require('../rebuild/engine.js');
const scrypt=promisify(crypto.scrypt),hash=x=>crypto.createHash('sha256').update(x).digest('hex');
const MAX_BODY=4*1024*1024,SESSION_MS=12*60*60*1000,UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i,LOGIN=/^[a-z0-9_.-]{3,48}$/;
const LOGIN_FAILURES=10,LOGIN_WINDOW_MS=15*60*1000;
const error=(status,message)=>Object.assign(Error(message),{status});
const STATIC=/^(?:review-demo\.(?:mp4|webm)|index\.html|manifest\.webmanifest|icon\.svg|apple-touch-icon\.png|icon-(?:192|512)\.png|sw(?:-[a-z0-9.-]+)?\.js)$/;
const TYPES={'.mp4':'video/mp4','.webm':'video/webm','.html':'text/html; charset=utf-8','.js':'application/javascript','.svg':'image/svg+xml','.png':'image/png','.webmanifest':'application/manifest+json'};
function columns(db,table){return new Set(db.prepare('PRAGMA table_info('+table+')').all().map(c=>c.name))}
function transaction(db,fn){db.exec('BEGIN IMMEDIATE');try{const result=fn();db.exec('COMMIT');return result}catch(e){try{db.exec('ROLLBACK')}catch{}throw e}}
function openStore(filename){
 const db=new DatabaseSync(filename);db.exec('PRAGMA journal_mode=WAL; PRAGMA synchronous=FULL; PRAGMA foreign_keys=ON; PRAGMA busy_timeout=5000;');
 db.exec(`CREATE TABLE IF NOT EXISTS users(id INTEGER PRIMARY KEY, login TEXT NOT NULL UNIQUE, salt TEXT NOT NULL, password_hash TEXT NOT NULL);
 CREATE TABLE IF NOT EXISTS sessions(token_hash TEXT PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE, expires INTEGER NOT NULL);
 CREATE TABLE IF NOT EXISTS matches(user_id INTEGER NOT NULL REFERENCES users(id), id TEXT NOT NULL, revision INTEGER NOT NULL, payload TEXT NOT NULL, digest TEXT NOT NULL, request_id TEXT NOT NULL, updated INTEGER NOT NULL, PRIMARY KEY(user_id,id));`);
 // Additive migrations: older databases keep working and gain the new columns.
 transaction(db,()=>{const users=columns(db,'users'),matches=columns(db,'matches');
 if(!users.has('disabled'))db.exec('ALTER TABLE users ADD COLUMN disabled INTEGER NOT NULL DEFAULT 0');
 if(!users.has('created'))db.exec('ALTER TABLE users ADD COLUMN created INTEGER');
 if(!users.has('password_changed'))db.exec('ALTER TABLE users ADD COLUMN password_changed INTEGER');
 if(!users.has('auth_epoch'))db.exec('ALTER TABLE users ADD COLUMN auth_epoch INTEGER NOT NULL DEFAULT 0');
 if(!matches.has('team_names'))db.exec('ALTER TABLE matches ADD COLUMN team_names TEXT');
 db.exec('CREATE INDEX IF NOT EXISTS sessions_user ON sessions(user_id); CREATE INDEX IF NOT EXISTS matches_updated ON matches(user_id,updated)')});
 return db;
}
function checkPassword(password){if(typeof password!=='string'||password.length<12||password.length>128)throw error(400,'weak_password')}
async function digestPassword(password){const salt=crypto.randomBytes(16).toString('hex');return {salt,digest:(await scrypt(password,salt,64)).toString('hex')}}
async function createUser(db,login,password){
 if(typeof login!=='string'||!LOGIN.test(login)||typeof password!=='string'||password.length<12||password.length>128)throw Error('Use a lowercase login (3–48 chars), password 12–128 chars');
 const {salt,digest}=await digestPassword(password),now=Date.now();db.prepare('INSERT INTO users(login,salt,password_hash,created,password_changed) VALUES(?,?,?,?,?)').run(login,salt,digest,now,now);
}
async function verify(u,password){
 const valid=typeof password==='string'&&password.length<=128;
 const computed=await scrypt(valid?password:'',u?.salt||'00000000000000000000000000000000',64);
 const expected=Buffer.from(u?.password_hash||'00'.repeat(64),'hex');return computed.length===expected.length&&crypto.timingSafeEqual(computed,expected)&&!!u&&valid;
}
async function authenticate(db,login,password){
 if(typeof login!=='string'||!LOGIN.test(login)||typeof password!=='string'||password.length>128)return null;
 const u=db.prepare('SELECT * FROM users WHERE login=?').get(login);
 return await verify(u,password)&&!u.disabled?u:null;
}
const userByLogin=(db,login)=>{const u=typeof login==='string'&&LOGIN.test(login)?db.prepare('SELECT id,login,disabled FROM users WHERE login=?').get(login):null;if(!u)throw Error('Unknown login');return u};
// A credential read before an asynchronous scrypt is only a snapshot. All
// issue/reset/revoke/disable operations must serialize in SQLite, including CLI
// calls on another connection, and reject snapshots invalidated in the meantime.
function assertCurrentAccount(db,u){
 const current=db.prepare('SELECT auth_epoch,disabled,password_hash,salt FROM users WHERE id=?').get(u.id);
 if(!current||current.disabled||current.auth_epoch!==u.auth_epoch||current.password_hash!==u.password_hash||current.salt!==u.salt)throw error(401,'invalid_credentials');
}
function eraseSessions(db,userId){return Number(db.prepare('DELETE FROM sessions WHERE user_id=?').run(userId).changes)}
function replacePassword(db,userId,{salt,digest}){db.prepare('UPDATE users SET salt=?,password_hash=?,password_changed=?,auth_epoch=auth_epoch+1 WHERE id=?').run(salt,digest,Date.now(),userId);eraseSessions(db,userId)}
function newSession(db,userId){const token=crypto.randomBytes(32).toString('hex');db.prepare('INSERT INTO sessions VALUES(?,?,?)').run(hash(token),userId,Date.now()+SESSION_MS);return token}
async function setPassword(db,login,password){checkPassword(password);const u=userByLogin(db,login),credentials=await digestPassword(password);transaction(db,()=>replacePassword(db,u.id,credentials))}
function setDisabled(db,login,disabled){const u=userByLogin(db,login);transaction(db,()=>{const changed=db.prepare('UPDATE users SET disabled=?,auth_epoch=auth_epoch+1 WHERE id=? AND disabled<>?').run(disabled?1:0,u.id,disabled?1:0).changes;if(disabled||changed)eraseSessions(db,u.id)})}
function revokeUserSessions(db,userId){return transaction(db,()=>{db.prepare('UPDATE users SET auth_epoch=auth_epoch+1 WHERE id=?').run(userId);return eraseSessions(db,userId)})}
function revokeSessions(db,login){return revokeUserSessions(db,userByLogin(db,login).id)}
function listUsers(db){return db.prepare('SELECT u.login,u.disabled,u.created,u.password_changed,(SELECT COUNT(*) FROM matches m WHERE m.user_id=u.id) AS matches,(SELECT COUNT(*) FROM sessions s WHERE s.user_id=u.id AND s.expires>?) AS sessions FROM users u ORDER BY u.login').all(Date.now())}
function backup(db,destination){const target=path.resolve(destination);if(fs.existsSync(target))throw Error('Backup target exists');db.exec('VACUUM INTO '+"'"+target.replaceAll("'","''")+"'");return target}
function validateSnapshot(s){
 if(!s||s.schema!==1||!Number.isSafeInteger(s.revision)||s.revision<1||!Array.isArray(s.draft)||!s.teamNames||!s.colorSchemes||Object.keys(s).some(k=>!['schema','revision','match','draft','teamNames','colorSchemes'].includes(k)))throw error(400,'invalid_snapshot');
 for(const side of ['a','b']){if(typeof s.teamNames[side]!=='string'||!s.teamNames[side].trim()||s.teamNames[side].length>200||!s.colorSchemes[side]||!['field','libero'].every(k=>/^#[0-9a-f]{6}$/i.test(s.colorSchemes[side][k])))throw error(400,'invalid_metadata')}
 try{M.validateSnapshot(s.match);if(s.draft.length)E.validateDraft(s.match.sets.at(-1),s.draft)}catch{throw error(400,'invalid_match')}
}
function putMatch(db,user,id,body){
 if(!body||!Number.isSafeInteger(body.expectedRevision)||body.expectedRevision<0||!UUID.test(body.requestId||''))throw error(400,'invalid_request');
 validateSnapshot(body.snapshot);const payload=JSON.stringify(body.snapshot),digest=hash(payload),now=Date.now(),teamNames=JSON.stringify(body.snapshot.teamNames);
 db.exec('BEGIN IMMEDIATE');
 try{
  const prev=db.prepare('SELECT revision,digest,request_id,updated FROM matches WHERE user_id=? AND id=?').get(user,id);
  if(prev?.request_id===body.requestId){if(prev.digest!==digest||prev.revision!==body.expectedRevision+1)throw error(409,'request_id_reused');db.exec('COMMIT');return {revision:prev.revision,updated:prev.updated,replayed:true}}
  if((prev?.revision||0)!==body.expectedRevision)throw Object.assign(error(409,'revision_conflict'),{revision:prev?.revision||0});
  if(!prev&&db.prepare('SELECT COUNT(*) AS n FROM matches WHERE user_id=?').get(user).n>=500)throw error(409,'match_limit');
  const revision=body.expectedRevision+1;
  db.prepare('INSERT INTO matches(user_id,id,revision,payload,digest,request_id,updated,team_names) VALUES(?,?,?,?,?,?,?,?) ON CONFLICT(user_id,id) DO UPDATE SET revision=excluded.revision,payload=excluded.payload,digest=excluded.digest,request_id=excluded.request_id,updated=excluded.updated,team_names=excluded.team_names').run(user,id,revision,payload,digest,body.requestId,now,teamNames);
  db.exec('COMMIT');return {revision,updated:now,replayed:false};
 }catch(e){try{db.exec('ROLLBACK')}catch{}throw e}
}
async function jsonBody(req){
 if(!/^application\/json(?:\s*;|$)/i.test(req.headers['content-type']||''))throw error(415,'json_required');
 const len=Number(req.headers['content-length']||0);if(len>MAX_BODY)throw error(413,'body_too_large');
 const chunks=[];let total=0;for await(const chunk of req){total+=chunk.length;if(total>MAX_BODY)throw error(413,'body_too_large');chunks.push(chunk)}
 try{return JSON.parse(Buffer.concat(chunks).toString('utf8'))}catch{throw error(400,'invalid_json')}
}
// Behind the documented reverse proxy every request arrives from loopback. Only then, and only
// when SCOUT_TRUST_PROXY is set, the right-most X-Forwarded-For entry (added by our proxy) is used.
function clientAddress(req,trustProxy,proxies=['127.0.0.1','::1','::ffff:127.0.0.1']){
 const socket=req.socket.remoteAddress||'unknown';
 if(!trustProxy||!proxies.includes(socket))return socket;
 const forwarded=String(req.headers['x-forwarded-for']||'').split(',').map(x=>x.trim()).filter(Boolean).at(-1);
 return forwarded&&forwarded.length<=64&&/^[0-9a-f:.]+$/i.test(forwarded)?forwarded:socket;
}
function createServer({db,origin,root=path.resolve(__dirname,'../rebuild'),trustProxy=false,proxies}){
 const publicURL=new URL(origin);if(publicURL.origin!==origin||!(publicURL.protocol==='https:'||publicURL.protocol==='http:'&&['localhost','127.0.0.1'].includes(publicURL.hostname)))throw Error('PUBLIC_ORIGIN must be an HTTPS origin (HTTP localhost allowed)');
 const cookieName=publicURL.protocol==='https:'?'__Host-scout_session':'scout_session',cookieAttrs='; Path=/; HttpOnly; SameSite=Strict'+(publicURL.protocol==='https:'?'; Secure':'');
 const attempts=new Map(),failures=new Map();let concurrentLogins=0;
 function rate(req){const now=Date.now();for(const [ip,v] of attempts)if(v.until<=now)attempts.delete(ip);const ip=clientAddress(req,trustProxy,proxies);if(!attempts.has(ip)&&attempts.size>=2000)throw error(429,'try_later');const v=attempts.get(ip)||{count:0,until:now+60000};v.count++;attempts.set(ip,v);if(v.count>12||concurrentLogins>=4)throw error(429,'try_later')}
 // Per-login lockout protects an account even when many clients share one address.
 function loginLocked(login){const now=Date.now();for(const [k,v] of failures)if(v.until<=now)failures.delete(k);const v=failures.get(login);return !!v&&v.count>=LOGIN_FAILURES}
 function loginFailed(login){if(typeof login!=='string'||!LOGIN.test(login))return;const now=Date.now(),v=failures.get(login)||{count:0,until:now+LOGIN_WINDOW_MS};v.count++;if(failures.size<10000||failures.has(login))failures.set(login,v)}
 const json=(res,status,value)=>{res.writeHead(status,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store'});res.end(JSON.stringify(value))};
 const readToken=req=>{const value=(req.headers.cookie||'').split(';').map(x=>x.trim()).find(x=>x.startsWith(cookieName+'='))?.slice(cookieName.length+1);return /^[a-f0-9]{64}$/.test(value||'')?hash(value):null};
 const session=req=>{const t=readToken(req);return t?db.prepare('SELECT s.user_id,u.login FROM sessions s JOIN users u ON u.id=s.user_id WHERE s.token_hash=? AND s.expires>? AND u.disabled=0').get(t,Date.now()):null};
 const issue=(res,token)=>res.setHeader('Set-Cookie',cookieName+'='+token+cookieAttrs+'; Max-Age='+SESSION_MS/1000);
 const reserveLogin=()=>{if(concurrentLogins>=4)throw error(429,'try_later');concurrentLogins++};
 return http.createServer({maxHeaderSize:8192,requestTimeout:30000,headersTimeout:10000},async(req,res)=>{
  res.setHeader('X-Content-Type-Options','nosniff');res.setHeader('Referrer-Policy','no-referrer');res.setHeader('X-Frame-Options','DENY');
  try{
   const url=new URL(req.url,origin),p=url.pathname,method=req.method;
   if(p.startsWith('/api/')){
    res.setHeader('Cache-Control','no-store');if(!['GET','HEAD'].includes(method)&&req.headers.origin!==origin)throw error(403,'origin_denied');
    if(p==='/api/status'&&method==='GET')return json(res,200,{service:'volleyscout',protocol:1});
    if(p==='/api/health'&&method==='GET'){db.prepare('SELECT 1').get();return json(res,200,{ok:true})}
    if(p==='/api/session'&&method==='POST'){
     rate(req);const b=await jsonBody(req);if(loginLocked(b?.login))throw error(429,'try_later');
     reserveLogin();let u;try{u=await authenticate(db,b?.login,b?.password)}finally{concurrentLogins--}
     if(!u){loginFailed(b?.login);throw error(401,'invalid_credentials')}
     const token=transaction(db,()=>{assertCurrentAccount(db,u);db.prepare('DELETE FROM sessions WHERE expires<=?').run(Date.now());const prior=readToken(req);if(prior)db.prepare('DELETE FROM sessions WHERE token_hash=?').run(prior);return newSession(db,u.id)});
     failures.delete(u.login);issue(res,token);return json(res,200,{login:u.login});
    }
    const u=session(req);if(!u)throw error(401,'unauthorized');
    if(p==='/api/session'&&method==='GET')return json(res,200,{login:u.login});
    if(p==='/api/session'&&method==='DELETE'){db.prepare('DELETE FROM sessions WHERE token_hash=?').run(readToken(req));res.setHeader('Set-Cookie',cookieName+'='+cookieAttrs+'; Max-Age=0');return json(res,200,{ok:true})}
    if(p==='/api/sessions'&&method==='DELETE'){revokeUserSessions(db,u.user_id);res.setHeader('Set-Cookie',cookieName+'='+cookieAttrs+'; Max-Age=0');return json(res,200,{ok:true})}
    if(p==='/api/password'&&method==='POST'){
     rate(req);const b=await jsonBody(req);if(loginLocked(u.login))throw error(429,'try_later');
     const record=db.prepare('SELECT * FROM users WHERE id=?').get(u.user_id);
     reserveLogin();try{
      const ok=await verify(record,b?.currentPassword);if(!ok){loginFailed(u.login);throw error(401,'invalid_credentials')}
      checkPassword(b?.newPassword);if(b.newPassword===b.currentPassword)throw error(400,'same_password');
      const credentials=await digestPassword(b.newPassword);
      const token=transaction(db,()=>{assertCurrentAccount(db,record);if(session(req)?.user_id!==u.user_id)throw error(401,'unauthorized');replacePassword(db,u.user_id,credentials);return newSession(db,u.user_id)});
      failures.delete(u.login);issue(res,token);return json(res,200,{ok:true,login:u.login});
     }finally{concurrentLogins--}
    }
    if(p==='/api/matches'&&method==='GET'){const rows=db.prepare('SELECT id,revision,updated,team_names,CASE WHEN team_names IS NULL THEN payload END AS payload FROM matches WHERE user_id=? ORDER BY updated DESC').all(u.user_id);return json(res,200,{matches:rows.map(({payload,team_names,...r})=>({...r,teamNames:team_names?JSON.parse(team_names):JSON.parse(payload).teamNames}))})}
    const id=p.match(/^\/api\/matches\/([0-9a-f-]+)$/i)?.[1];if(!id||!UUID.test(id))throw error(404,'not_found');
    if(method==='GET'){const r=db.prepare('SELECT revision,updated,payload FROM matches WHERE user_id=? AND id=?').get(u.user_id,id);if(!r)throw error(404,'not_found');return json(res,200,{revision:r.revision,updated:r.updated,snapshot:JSON.parse(r.payload)})}
    if(method==='PUT')return json(res,200,putMatch(db,u.user_id,id,await jsonBody(req)));
    throw error(405,'method_not_allowed');
   }
   if(!['GET','HEAD'].includes(method))throw error(405,'method_not_allowed');
   const file=p==='/'?'index.html':p.slice(1);
   if(!STATIC.test(file))throw error(404,'not_found');
   const body=fs.readFileSync(path.join(root,file)),type=TYPES[path.extname(file)]||'application/octet-stream';
   res.writeHead(200,{'Content-Type':type,'Cache-Control':'no-cache','Content-Security-Policy':"default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; media-src 'self' blob:; connect-src 'self'; object-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'"});res.end(method==='HEAD'?undefined:body);
  }catch(e){if(!res.headersSent)json(res,e.status|| (e.code==='ENOENT'?404:500),{error:e.status?e.message:e.code==='ENOENT'?'not_found':'server_error',...(e.revision!==undefined?{revision:e.revision}:{})});else res.end()}
 });
}
const readSecret=()=>fs.readFileSync(0,'utf8').replace(/\r?\n$/,'');
async function cli(argv,env=process.env){
 process.umask(0o077);
 const filename=env.SCOUT_DB,origin=env.SCOUT_PUBLIC_ORIGIN,[command,arg]=argv;
 if(!filename)throw Error('SCOUT_DB required');
 fs.mkdirSync(path.dirname(path.resolve(filename)),{recursive:true,mode:0o700});const db=openStore(filename);
 const done=message=>{console.log(message);db.close()};
 try{
  switch(command){
   case 'create-user':await createUser(db,arg,readSecret());return done('User created');
   case 'reset-password':await setPassword(db,arg,readSecret());return done('Password replaced; all sessions of '+arg+' were signed out');
   case 'disable-user':setDisabled(db,arg,true);return done('User disabled and signed out');
   case 'enable-user':setDisabled(db,arg,false);return done('User enabled');
   case 'revoke-sessions':return done('Signed out sessions: '+revokeSessions(db,arg));
   case 'list-users':return done(listUsers(db).map(u=>[u.login,u.disabled?'disabled':'active','matches='+u.matches,'sessions='+u.sessions].join('\t')).join('\n')||'No users');
   case 'backup':return done('Backup written: '+backup(db,arg));
   case undefined:case 'serve':{
    if(!origin){db.close();throw Error('SCOUT_PUBLIC_ORIGIN required')}
    // Loopback by default; containers set SCOUT_BIND=0.0.0.0 and publish the port on the host loopback only.
    const port=Number(env.PORT||8787),bind=env.SCOUT_BIND||'127.0.0.1',trustProxy=env.SCOUT_TRUST_PROXY==='1';
    if(!['127.0.0.1','::1','0.0.0.0','::'].includes(bind)){db.close();throw Error('SCOUT_BIND must be 127.0.0.1, ::1, 0.0.0.0 or ::')}
    if(!Number.isInteger(port)||port<1||port>65535){db.close();throw Error('PORT must be 1–65535')}
    const proxies=env.SCOUT_PROXY_ADDRESSES?env.SCOUT_PROXY_ADDRESSES.split(',').map(x=>x.trim()).filter(Boolean):undefined;
    const server=createServer({db,origin,trustProxy,proxies});
    server.listen(port,bind,()=>console.log('Scout API listening on '+bind+':'+port+(trustProxy?' (trusting loopback proxy)':'')));
    const stop=()=>server.close(()=>{db.close();process.exit(0)});process.once('SIGTERM',stop);process.once('SIGINT',stop);return;
   }
   default:db.close();throw Error('Unknown command. Use: serve | create-user | reset-password | disable-user | enable-user | revoke-sessions | list-users | backup <file>');
  }
 }catch(e){try{db.close()}catch{}throw e}
}
if(require.main===module)cli(process.argv.slice(2)).catch(e=>{console.error(e.message);process.exitCode=1});
module.exports={openStore,createUser,createServer,validateSnapshot,putMatch,authenticate,setPassword,setDisabled,revokeSessions,listUsers,backup,clientAddress,cli};
