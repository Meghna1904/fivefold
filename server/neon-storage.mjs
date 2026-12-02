import { neon } from '@neondatabase/serverless';

export function createNeonStorage(connectionString){
  const sql=neon(connectionString);
  return {
    async read(owner){
      const [row]=await sql`SELECT revision,payload FROM fivefold.ledgers WHERE owner=${owner}`;
      return row;
    },
    async write(owner,next,payload,prev){
      const rows=prev===0
        ? await sql`INSERT INTO fivefold.ledgers (owner,revision,payload) VALUES (${owner},${next},${payload}::jsonb)
          ON CONFLICT (owner) DO NOTHING RETURNING revision`
        : await sql`UPDATE fivefold.ledgers SET revision=${next},payload=${payload}::jsonb
          WHERE owner=${owner} AND revision=${prev} RETURNING revision`;
      return rows.length===1;
    },
    async sessionOwner(token,now){
      const [row]=await sql`SELECT owner FROM fivefold.sessions WHERE token=${token} AND expires>${now}`;
      return row?.owner;
    },
    async deleteSession(token){
      await sql`DELETE FROM fivefold.sessions WHERE token=${token}`;
    },
    async findUser(email){
      const [row]=await sql`SELECT id,password FROM fivefold.users WHERE email=${email}`;
      return row;
    },
    async addUser(id,email,password){
      const rows=await sql`INSERT INTO fivefold.users (id,email,password) VALUES (${id},${email},${password})
        ON CONFLICT (email) DO NOTHING RETURNING id`;
      return rows.length===1;
    },
    async createSession(token,owner,now,expires){
      await sql.transaction([
        sql`DELETE FROM fivefold.sessions WHERE expires<=${now}`,
        sql`INSERT INTO fivefold.sessions (token,owner,expires) VALUES (${token},${owner},${expires})`
      ]);
    },
    async ready(){
      await sql.transaction([
        sql`SELECT id,email,password FROM fivefold.users LIMIT 0`,
        sql`SELECT token,owner,expires FROM fivefold.sessions LIMIT 0`,
        sql`SELECT owner,revision,payload FROM fivefold.ledgers LIMIT 0`
      ]);
    }
  };
}
