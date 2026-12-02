import { createApi } from '../server/auth-api.mjs';
import { json } from '../server/api.mjs';
import { createNeonStorage } from '../server/neon-storage.mjs';

let api;

export default {
  async fetch(request){
    if(!process.env.DATABASE_URL) return json({error:'Fivefold’s database connection is not configured.'},503);
    try{
      api??=createApi(createNeonStorage(process.env.DATABASE_URL)).api;
      return await api(request,request.headers.get('x-vercel-forwarded-for')??'unknown');
    }catch(error){
      console.error('Fivefold API error',error.code??error.name);
      return json({error:'The workspace is temporarily unavailable.'},503);
    }
  }
};
