import { DatabaseSync } from 'node:sqlite';
import { readFileSync } from 'node:fs';

export function createSqliteStorage(database){
  const db=new DatabaseSync(database);
  db.exec('PRAGMA foreign_keys=ON; PRAGMA journal_mode=WAL;');
  db.exec(readFileSync(new URL('./schema.sql',import.meta.url),'utf8'));
  db.exec(`
    CREATE TABLE IF NOT EXISTS users(id TEXT PRIMARY KEY,email TEXT UNIQUE NOT NULL,password TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS sessions(token TEXT PRIMARY KEY,owner TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,expires INTEGER NOT NULL);
  `);
  return {
    read: owner=>db.prepare('SELECT revision,payload FROM ledgers WHERE owner=?').get(owner),
    write: (owner,next,payload,prev)=>prev===0
      ? db.prepare('INSERT OR IGNORE INTO ledgers VALUES(?,?,?)').run(owner,next,payload).changes===1
      : db.prepare('UPDATE ledgers SET revision=?,payload=? WHERE owner=? AND revision=?').run(next,payload,owner,prev).changes===1,
    sessionOwner: (token,now)=>db.prepare('SELECT owner FROM sessions WHERE token=? AND expires>?').get(token,now)?.owner,
    deleteSession: token=>db.prepare('DELETE FROM sessions WHERE token=?').run(token),
    findUser: email=>db.prepare('SELECT id,password FROM users WHERE email=?').get(email),
    addUser: (id,email,password)=>db.prepare('INSERT OR IGNORE INTO users VALUES(?,?,?)').run(id,email,password).changes===1,
    createSession(token,owner,now,expires){
      db.exec('BEGIN');
      try{
        db.prepare('DELETE FROM sessions WHERE expires<=?').run(now);
        db.prepare('INSERT INTO sessions VALUES(?,?,?)').run(token,owner,expires);
        db.exec('COMMIT');
      }catch(error){
        db.exec('ROLLBACK');
        throw error;
      }
    },
    close: ()=>db.close()
  };
}
