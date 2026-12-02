import { json, ledger } from './api.mjs';
import { assets } from './site-assets.mjs';
import { createNeonStorage } from './neon-storage.mjs';

function database(env){
  return {
    read: owner=>env.DB.prepare('SELECT revision,payload FROM ledgers WHERE owner=?').bind(owner).first(),
    async write(owner,next,payload,prev){
      const result=prev===0
        ? await env.DB.prepare('INSERT OR IGNORE INTO ledgers VALUES(?,?,?)').bind(owner,next,payload).run()
        : await env.DB.prepare('UPDATE ledgers SET revision=?,payload=? WHERE owner=? AND revision=?').bind(next,payload,owner,prev).run();
      return result.meta.changes===1;
    }
  };
}
export default {
  async fetch(request,env){
    const url=new URL(request.url);
    const owner=request.headers.get('oai-authenticated-user-id');
    if(url.pathname==='/api/session') return json({authenticated:Boolean(owner),provider:'sites'});
    if(url.pathname==='/api/ledger'){
      try{
        const storage=env.DATABASE_URL?createNeonStorage(env.DATABASE_URL):database(env);
        const ledgerOwner=owner&&env.DATABASE_URL?'sites:'+owner:owner;
        return await ledger(request,ledgerOwner,storage);
      }
      catch(error){console.error(error);return json({error:'The workspace is temporarily unavailable.'},500);}
    }
    if(url.pathname.startsWith('/api/')) return json({error:'Endpoint unavailable.'},404);
    if(request.method!=='GET'&&request.method!=='HEAD') return new Response(null,{status:405});
    const route=url.pathname==='/'?'/index.html':url.pathname;
    const asset=assets[route];
    if(!asset) return new Response('Page unavailable.',{status:404});
    const [mime,base64]=asset;
    return new Response(request.method==='HEAD'?null:Uint8Array.from(atob(base64),char=>char.charCodeAt(0)),{headers:{
      'Content-Type':mime,
      'Cache-Control':route.startsWith('/assets/')?'public, max-age=31536000, immutable':'no-cache',
      'X-Content-Type-Options':'nosniff',
      'Referrer-Policy':'same-origin'
    }});
  }
};
