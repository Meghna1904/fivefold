import { createServer } from 'node:http';
import { createReadStream, existsSync, mkdirSync, statSync } from 'node:fs';
import { resolve, extname, sep } from 'node:path';
import { Readable } from 'node:stream';
import { createApi } from './auth-api.mjs';
import { createLocalApi } from './local-api.mjs';
import { createNeonStorage } from './neon-storage.mjs';
import { loadServerEnv } from './env.mjs';

loadServerEnv();
const dev=process.argv.includes('--dev');
const explicitPort=process.env.PORT!==undefined;
let port=Number(process.env.PORT??5173);
const host=process.env.HOST||'127.0.0.1';
const database=process.env.FIVEFOLD_DB||'data/fivefold.sqlite';
let api;
if(process.env.DATABASE_URL){
  try{
    const storage=createNeonStorage(process.env.DATABASE_URL);
    await storage.ready();
    ({api}=createApi(storage));
    console.log('Database connection verified (Neon Postgres)');
  }catch(error){
    console.error('Neon Postgres is unavailable'+(error.code?' ('+error.code+')':'')+
      '. Check DATABASE_URL and run npm run db:migrate.');
    process.exit(1);
  }
}else{
  if(database!==':memory:') mkdirSync(resolve(database,'..'),{recursive:true});
  ({api}=createLocalApi(database));
}
const mime={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.svg':'image/svg+xml','.webmanifest':'application/manifest+json','.png':'image/png','.ico':'image/vnd.microsoft.icon'};
const dir=resolve('dist');
let vite;
const server=createServer(async(req,res)=>{
  const pathname=(req.url||'/').split('?')[0];
  if(!pathname.startsWith('/api/')){
    if(vite) return vite.middlewares(req,res);
    const route=resolve(dir,'.'+pathname);
    if(route!==dir&&!route.startsWith(dir+sep)){res.writeHead(404).end();return;}
    const file=existsSync(route)&&statSync(route).isFile()?route:resolve(dir,'index.html');
    if(!existsSync(file)){res.writeHead(404).end('Run npm run build first.');return;}
    res.setHeader('Content-Type',mime[extname(file)]||'application/octet-stream');
    createReadStream(file).pipe(res);
    return;
  }
  try{
    const chunks=[];
    let size=0;
    for await(const chunk of req){
      size+=chunk.length;
      if(size>100000){res.writeHead(413).end();return;}
      chunks.push(chunk);
    }
    const protocol=req.socket.encrypted||process.env.TRUST_PROXY==='true'&&req.headers['x-forwarded-proto']==='https'?'https':'http';
    const request=new Request(protocol+'://'+req.headers.host+(req.url||'/'),{method:req.method,headers:req.headers,body:chunks.length?Buffer.concat(chunks):undefined});
    const response=await api(request,req.socket.remoteAddress);
    res.writeHead(response.status,Object.fromEntries(response.headers));
    Readable.fromWeb(response.body).pipe(res);
  }catch(error){
    console.error(error);
    res.writeHead(500,{'Content-Type':'application/json','Cache-Control':'no-store'}).end(JSON.stringify({error:'The workspace is temporarily unavailable.'}));
  }
});
if(dev){
  const {createServer:createVite}=await import('vite');
  vite=await createVite({server:{middlewareMode:true,hmr:{server}},appType:'spa'});
}
server.on('error',error=>{
  if(error.code==='EADDRINUSE'&&dev&&!explicitPort&&port<5183){
    port++;
    server.listen(port,host);
    return;
  }
  console.error(error.code==='EADDRINUSE'?`Port ${port} is in use. Set PORT to a free port and try again.`:error.message);
  process.exit(1);
});
server.once('listening',()=>{
  const address= server.address();
  console.log(`Fivefold is running at http://${host}:${address.port}`);
});
server.listen(port,host);
