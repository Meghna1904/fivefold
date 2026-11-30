import { DatabaseSync } from 'node:sqlite';
import { randomBytes, createHash, scrypt, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
import { readFileSync } from 'node:fs';
import { json, ledger, requestBody } from './api.mjs';

export function createLocalApi(database){
  const db=new DatabaseSync(database);
  db.exec('PRAGMA foreign_keys=ON; PRAGMA journal_mode=WAL;');
  db.exec(readFileSync(new URL('./schema.sql',import.meta.url),'utf8'));
  db.exec(`
    CREATE TABLE IF NOT EXISTS users(id TEXT PRIMARY KEY,email TEXT UNIQUE NOT NULL,password TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS sessions(token TEXT PRIMARY KEY,owner TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,expires INTEGER NOT NULL);
  `);
  const storage={
    read: owner=>db.prepare('SELECT revision,payload FROM ledgers WHERE owner=?').get(owner),
    write: (owner,next,payload,prev)=>prev===0
      ? db.prepare('INSERT OR IGNORE INTO ledgers VALUES(?,?,?)').run(owner,next,payload).changes===1
      : db.prepare('UPDATE ledgers SET revision=?,payload=? WHERE owner=? AND revision=?').run(next,payload,owner,prev).changes===1
  };
  const hash=token=>createHash('sha256').update(token).digest('hex');
  const makeKey=promisify(scrypt);
  const passwordHash=async (password,salt)=>(await makeKey(password,salt,64)).toString('hex');
  const sessionLife=60*60*24*14;
  const cookie=(token,lifetime,secure)=>`fivefold_session=${token}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${lifetime}${secure?'; Secure':''}`;
  const attempts=new Map();
  function limited(key){
    const now=Date.now();
    if(attempts.size>2000) for(const [k,v] of attempts) if(v.until<now) attempts.delete(k);
    const previous=attempts.get(key);
    if(!previous||previous.until<now){attempts.set(key,{count:1,until:now+600000});return false;}
    return ++previous.count>15;
  }
  async function api(request,ip='local'){
    const {pathname,origin,protocol}=new URL(request.url);
    const token=(request.headers.get('cookie')||'').match(/(?:^|; )fivefold_session=([a-f0-9]{64})(?:;|$)/)?.[1];
    const session=token?db.prepare('SELECT owner FROM sessions WHERE token=? AND expires>?').get(hash(token),Date.now()):null;
    const owner=session?.owner;
    if(pathname==='/api/ledger') return ledger(request,owner,storage);
    if(pathname==='/api/session'&&request.method==='GET') return json({authenticated:Boolean(owner),provider:'local'});
    if(!['/api/register','/api/login','/api/logout'].includes(pathname)||request.method!=='POST') return json({error:'Endpoint unavailable.'},404);
    if(request.headers.get('origin')!==origin) return json({error:'Invalid request origin.'},403);
    if(pathname==='/api/logout'){
      if(token) db.prepare('DELETE FROM sessions WHERE token=?').run(hash(token));
      return json({},200,{'Set-Cookie':cookie('',0,protocol==='https:')});
    }
    if(limited(ip)) return json({error:'Too many attempts. Try again in ten minutes.'},429);
    let body;
    try{body=await requestBody(request);}catch(error){return json({error:error.message},422);}
    const email=String(body.email||'').trim().toLowerCase();
    const password=typeof body.password==='string'?body.password:'';
    if(email.length>254||!/^\S+@\S+\.\S+$/.test(email)||password.length<10||password.length>128) return json({error:'Enter a valid email and a password of 10 to 128 characters.'},422);
    let user=db.prepare('SELECT * FROM users WHERE email=?').get(email);
    if(pathname==='/api/register'){
      const salt=randomBytes(16).toString('hex');
      const secret=await passwordHash(password,salt);
      user={id:crypto.randomUUID(),email};
      if(!db.prepare('INSERT OR IGNORE INTO users VALUES(?,?,?)').run(user.id,email,salt+':'+secret).changes) return json({error:'An account already exists for this email.'},409);
    } else {
      const [salt,expected]=user?.password.split(':')??['fivefold-local-auth-fallback','0'.repeat(128)];
      const actual=await passwordHash(password,salt);
      if(!timingSafeEqual(Buffer.from(actual,'hex'),Buffer.from(expected,'hex'))||!user) return json({error:'Check your email and password.'},401);
    }
    const next=randomBytes(32).toString('hex');
    db.prepare('DELETE FROM sessions WHERE expires<=?').run(Date.now());
    db.prepare('INSERT INTO sessions VALUES(?,?,?)').run(hash(next),user.id,Date.now()+sessionLife*1000);
    return json({authenticated:true},200,{'Set-Cookie':cookie(next,sessionLife,protocol==='https:')});
  }
  return { api, close:()=>db.close() };
}
