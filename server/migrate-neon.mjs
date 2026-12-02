import { neon } from '@neondatabase/serverless';
import { loadServerEnv } from './env.mjs';

loadServerEnv();
try{
  if(!process.env.DATABASE_URL_UNPOOLED) throw new Error('DATABASE_URL_UNPOOLED is required for migrations.');
  const sql=neon(process.env.DATABASE_URL_UNPOOLED);
  await sql.transaction([
    sql`SELECT pg_advisory_xact_lock(654172847)`,
    sql`CREATE SCHEMA IF NOT EXISTS fivefold`,
    sql`CREATE TABLE IF NOT EXISTS fivefold.users (
      id text PRIMARY KEY,
      email text NOT NULL UNIQUE,
      password text NOT NULL
    )`,
    sql`CREATE TABLE IF NOT EXISTS fivefold.sessions (
      token text PRIMARY KEY,
      owner text NOT NULL REFERENCES fivefold.users(id) ON DELETE CASCADE,
      expires bigint NOT NULL
    )`,
    sql`CREATE INDEX IF NOT EXISTS sessions_expiry ON fivefold.sessions (expires)`,
    sql`CREATE TABLE IF NOT EXISTS fivefold.ledgers (
      owner text PRIMARY KEY,
      revision integer NOT NULL CHECK (revision > 0),
      payload jsonb NOT NULL CHECK (jsonb_typeof(payload) = 'object')
    )`
  ]);
  console.log('Neon schema ready: fivefold.users, fivefold.sessions, fivefold.ledgers');
}catch(error){
  console.error('Neon schema migration failed'+(error.code?' ('+error.code+')':'')+
    (process.env.DATABASE_URL_UNPOOLED?'. Check the direct connection and database role.':'. DATABASE_URL_UNPOOLED is missing.'));
  process.exitCode=1;
}
