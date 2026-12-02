import { mkdir, readFile, readdir } from 'node:fs/promises';
import { extname, join } from 'node:path';
import { build } from 'esbuild';

const mime={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.svg':'image/svg+xml','.webmanifest':'application/manifest+json','.png':'image/png','.ico':'image/vnd.microsoft.icon'};
const assets={};
for(const relative of await readdir('dist',{recursive:true})){
  const contentType=mime[extname(relative)];
  if(!contentType||relative.startsWith('server')) continue;
  assets['/'+relative.replaceAll('\\','/')]=[contentType,(await readFile(join('dist',relative))).toString('base64')];
}
await mkdir('dist/server',{recursive:true});
await build({
  entryPoints:['server/site.mjs'], outfile:'dist/server/index.js', bundle:true, format:'esm', target:'es2022', minify:true,
  plugins:[{name:'fivefold-assets',setup(buildApi){
    buildApi.onResolve({filter:/site-assets\.mjs$/},()=>({path:'site-assets',namespace:'fivefold'}));
    buildApi.onLoad({filter:/.*/,namespace:'fivefold'},()=>({contents:'export const assets='+JSON.stringify(assets),loader:'js'}));
  }}]
});
