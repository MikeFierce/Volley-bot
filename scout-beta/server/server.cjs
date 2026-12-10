'use strict';
/* Standalone Scout API, intentionally isolated from the bot. Node 22.13+. */
const http=require('node:http'),fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto'),{promisify}=require('node:util'),{DatabaseSync}=require('node:sqlite');
const M=require('../rebuild/match.js'),E=require('../rebuild/engine.js');
const scrypt=promisify(crypto.scrypt),hash=x=>crypto.createHash('sha256').update(x).digest('hex');
const MAX_BODY=4*1024*1024,SESSION_MS=12*60*60*1000,UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i,LOGIN=/^[a-z0-9_.-]{3,48}$/;
const error=(status,message)=>Object.assign(Error(message),{status});
function openStore(filename){
 const db=new DatabaseSync(filename);db.exec('PRAGMA journal_mode=WAL; PRAGMA synchronous=FULL; PRAGMA foreign_keys=ON; PRAGMA busy_timeout=5000;');
 db.exec(`CREATE TABLE IF NOT EXISTS users(id INTEGER PRIMARY KEY, login TEXT NOT NULL UNIQUE, salt TEXT NOT NULL, password_hash TEXT NOT NULL);
 CREATE TABLE IF NOT EXISTS sessions(token_hash TEXT PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE, expires INTEGER NOT NULL);
 CREATE TABLE IF NOT EXISTS matches(user_id INTEGER NOT NULL REFERENCES users(id), id TEXT NOT NULL, revision INTEGER NOT NULL, payload TEXT NOT NULL, digest TEXT NOT NULL, request_id TEXT NOT NULL, updated INTEGER NOT NULL, PRIMARY KEY(user_id,id));`);
 return db;
}
async function createUser(db,login,password){
 if(typeof login!=='string'||!LOGIN.test(login)||typeof password!=='string'||password.length<12||password.length>128)throw Error('Use a lowercase login (3–48 chars), password 12–128 chars');
 const salt=crypto.randomBytes(16).toString('hex'),digest=(await scrypt(password,salt,64)).toString('hex');db.prepare('INSERT INTO users(login,salt,password_hash) VALUES(?,?,?)').run(login,salt,digest);
}
async function authenticate(db,login,password){
 if(typeof login!=='string'||!LOGIN.test(login)||typeof password!=='string'||password.length>128)return null;
 const u=db.prepare('SELECT * FROM users WHERE login=?').get(login),computed=await scrypt(password,u?.salt||'00000000000000000000000000000000',64);
 const expected=Buffer.from(u?.password_hash||'00'.repeat(64),'hex');return crypto.timingSafeEqual(computed,expected)&&u?u:null;
}
function validateSnapshot(s){
 if(!s||s.schema!==1||!Number.isSafeInteger(s.revision)||s.revision<1||!Array.isArray(s.draft)||!s.teamNames||!s.colorSchemes||Object.keys(s).some(k=>!['schema','revision','match','draft','teamNames','colorSchemes'].includes(k)))throw error(400,'invalid_snapshot');
 for(const side of ['a','b']){if(typeof s.teamNames[side]!=='string'||!s.teamNames[side].trim()||s.teamNames[side].length>200||!s.colorSchemes[side]||!['field','libero'].every(k=>/^#[0-9a-f]{6}$/i.test(s.colorSchemes[side][k])))throw error(400,'invalid_metadata')}
 try{M.validateSnapshot(s.match);if(s.draft.length)E.validateDraft(s.match.sets.at(-1),s.draft)}catch{throw error(400,'invalid_match')}
}
function putMatch(db,user,id,body){
 if(!body||!Number.isSafeInteger(body.expectedRevision)||body.expectedRevision<0||!UUID.test(body.requestId||''))throw error(400,'invalid_request');
 validateSnapshot(body.snapshot);const payload=JSON.stringify(body.snapshot),digest=hash(payload),now=Date.now();
 db.exec('BEGIN IMMEDIATE');
 try{
  const prev=db.prepare('SELECT revision,digest,request_id,updated FROM matches WHERE user_id=? AND id=?').get(user,id);
  if(prev?.request_id===body.requestId){if(prev.digest!==digest||prev.revision!==body.expectedRevision+1)throw error(409,'request_id_reused');db.exec('COMMIT');return {revision:prev.revision,updated:prev.updated,replayed:true}}
  if((prev?.revision||0)!==body.expectedRevision)throw Object.assign(error(409,'revision_conflict'),{revision:prev?.revision||0});
  if(!prev&&db.prepare('SELECT COUNT(*) AS n FROM matches WHERE user_id=?').get(user).n>=500)throw error(409,'match_limit');
  const revision=body.expectedRevision+1;
  db.prepare('INSERT INTO matches(user_id,id,revision,payload,digest,request_id,updated) VALUES(?,?,?,?,?,?,?) ON CONFLICT(user_id,id) DO UPDATE SET revision=excluded.revision,payload=excluded.payload,digest=excluded.digest,request_id=excluded.request_id,updated=excluded.updated').run(user,id,revision,payload,digest,body.requestId,now);
  db.exec('COMMIT');return {revision,updated:now,replayed:false};
 }catch(e){try{db.exec('ROLLBACK')}catch{}throw e}
}
async function jsonBody(req){
 if(!/^application\/json(?:\s*;|$)/i.test(req.headers['content-type']||''))throw error(415,'json_required');
 const len=Number(req.headers['content-length']||0);if(len>MAX_BODY)throw error(413,'body_too_large');
 const chunks=[];let total=0;for await(const chunk of req){total+=chunk.length;if(total>MAX_BODY)throw error(413,'body_too_large');chunks.push(chunk)}
 try{return JSON.parse(Buffer.concat(chunks).toString('utf8'))}catch{throw error(400,'invalid_json')}
}
function createServer({db,origin,root=path.resolve(__dirname,'../rebuild')}){
 const publicURL=new URL(origin);if(publicURL.origin!==origin||!(publicURL.protocol==='https:'||publicURL.protocol==='http:'&&['localhost','127.0.0.1'].includes(publicURL.hostname)))throw Error('PUBLIC_ORIGIN must be an HTTPS origin (HTTP localhost allowed)');
 const cookieName=publicURL.protocol==='https:'?'__Host-scout_session':'scout_session',cookieAttrs='; Path=/; HttpOnly; SameSite=Strict'+(publicURL.protocol==='https:'?'; Secure':'');
 const attempts=new Map();let concurrentLogins=0;
 function rate(req){const now=Date.now();for(const [ip,v] of attempts)if(v.until<=now)attempts.delete(ip);const ip=req.socket.remoteAddress||'unknown';if(!attempts.has(ip)&&attempts.size>=2000)throw error(429,'try_later');const v=attempts.get(ip)||{count:0,until:now+60000};v.count++;attempts.set(ip,v);if(v.count>12||concurrentLogins>=4)throw error(429,'try_later')}
 const json=(res,status,value)=>{res.writeHead(status,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store'});res.end(JSON.stringify(value))};
 const readToken=req=>{const value=(req.headers.cookie||'').split(';').map(x=>x.trim()).find(x=>x.startsWith(cookieName+'='))?.slice(cookieName.length+1);return /^[a-f0-9]{64}$/.test(value||'')?hash(value):null};
 const session=req=>{const t=readToken(req);return t?db.prepare('SELECT s.user_id,u.login FROM sessions s JOIN users u ON u.id=s.user_id WHERE s.token_hash=? AND s.expires>?').get(t,Date.now()):null};
 return http.createServer({maxHeaderSize:8192,requestTimeout:30000,headersTimeout:10000},async(req,res)=>{
  res.setHeader('X-Content-Type-Options','nosniff');res.setHeader('Referrer-Policy','no-referrer');res.setHeader('X-Frame-Options','DENY');
  try{
   const url=new URL(req.url,origin),p=url.pathname,method=req.method;
   if(p.startsWith('/api/')){
    res.setHeader('Cache-Control','no-store');if(!['GET','HEAD'].includes(method)&&req.headers.origin!==origin)throw error(403,'origin_denied');
    if(p==='/api/status'&&method==='GET')return json(res,200,{service:'volleyscout',protocol:1});
    if(p==='/api/session'&&method==='POST'){
     rate(req);const b=await jsonBody(req);concurrentLogins++;let u;try{u=await authenticate(db,b?.login,b?.password)}finally{concurrentLogins--}if(!u)throw error(401,'invalid_credentials');
     db.prepare('DELETE FROM sessions WHERE expires<=?').run(Date.now());const prior=readToken(req);if(prior)db.prepare('DELETE FROM sessions WHERE token_hash=?').run(prior);
     const token=crypto.randomBytes(32).toString('hex');db.prepare('INSERT INTO sessions VALUES(?,?,?)').run(hash(token),u.id,Date.now()+SESSION_MS);res.setHeader('Set-Cookie',cookieName+'='+token+cookieAttrs+'; Max-Age='+SESSION_MS/1000);return json(res,200,{login:u.login});
    }
    const u=session(req);if(!u)throw error(401,'unauthorized');
    if(p==='/api/session'&&method==='GET')return json(res,200,{login:u.login});
    if(p==='/api/session'&&method==='DELETE'){db.prepare('DELETE FROM sessions WHERE token_hash=?').run(readToken(req));res.setHeader('Set-Cookie',cookieName+'='+cookieAttrs+'; Max-Age=0');return json(res,200,{ok:true})}
    if(p==='/api/matches'&&method==='GET'){const rows=db.prepare('SELECT id,revision,updated,payload FROM matches WHERE user_id=? ORDER BY updated DESC').all(u.user_id);return json(res,200,{matches:rows.map(({payload,...r})=>({...r,teamNames:JSON.parse(payload).teamNames}))})}
    const id=p.match(/^\/api\/matches\/([0-9a-f-]+)$/i)?.[1];if(!id||!UUID.test(id))throw error(404,'not_found');
    if(method==='GET'){const r=db.prepare('SELECT revision,updated,payload FROM matches WHERE user_id=? AND id=?').get(u.user_id,id);if(!r)throw error(404,'not_found');return json(res,200,{revision:r.revision,updated:r.updated,snapshot:JSON.parse(r.payload)})}
    if(method==='PUT')return json(res,200,putMatch(db,u.user_id,id,await jsonBody(req)));
    throw error(405,'method_not_allowed');
   }
   if(!['GET','HEAD'].includes(method))throw error(405,'method_not_allowed');
   const file=p==='/'?'index.html':p.slice(1);
   if(!/^(?:index\.html|manifest\.webmanifest|icon\.svg|sw(?:-[a-z0-9.-]+)?\.js)$/.test(file))throw error(404,'not_found');
   const body=fs.readFileSync(path.join(root,file)),type=file.endsWith('.html')?'text/html; charset=utf-8':file.endsWith('.js')?'application/javascript':file.endsWith('.svg')?'image/svg+xml':'application/manifest+json';
   res.writeHead(200,{'Content-Type':type,'Cache-Control':'no-cache','Content-Security-Policy':"default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; media-src 'self' blob:; connect-src 'self'; object-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'"});res.end(method==='HEAD'?undefined:body);
  }catch(e){if(!res.headersSent)json(res,e.status|| (e.code==='ENOENT'?404:500),{error:e.status?e.message:e.code==='ENOENT'?'not_found':'server_error',...(e.revision!==undefined?{revision:e.revision}:{})});else res.end()}
 });
}
if(require.main===module){
 process.umask(0o077);
 const filename=process.env.SCOUT_DB,origin=process.env.SCOUT_PUBLIC_ORIGIN;if(!filename||!origin)throw Error('SCOUT_DB and SCOUT_PUBLIC_ORIGIN required');
 fs.mkdirSync(path.dirname(path.resolve(filename)),{recursive:true,mode:0o700});const db=openStore(filename);
 if(process.argv[2]==='create-user'){const login=process.argv[3],password=fs.readFileSync(0,'utf8').replace(/\r?\n$/,'');createUser(db,login,password).then(()=>{console.log('User created');db.close()}).catch(e=>{console.error(e.message);db.close();process.exitCode=1})}
 else{const port=Number(process.env.PORT||8787);createServer({db,origin}).listen(port,'127.0.0.1',()=>console.log('Scout API listening on loopback:'+port))}
}
module.exports={openStore,createUser,createServer,validateSnapshot,putMatch};
