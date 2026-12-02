import { apply, blank } from './finance.mjs';

export const json = (body, status=200, headers={}) => Response.json(body,{status,headers:{'Cache-Control':'no-store',...headers}});
export async function requestBody(request){
  const body=await request.text();
  if(body.length>100000) throw new Error('This request is too large.');
  try { return JSON.parse(body); } catch { throw new Error('Invalid request body.'); }
}
export async function ledger(request,owner,db){
  if(!owner) return json({error:'Sign in to open your personal workspace.'},401);
  if(request.method!=='GET'&&request.method!=='POST') return json({error:'Unsupported method.'},405);
  const row=await db.read(owner);
  const state=row?(typeof row.payload==='string'?JSON.parse(row.payload):row.payload):blank();
  const revision=row?.revision??0;
  if(request.method==='GET') return json({state,revision});
  if(request.headers.get('origin')!==new URL(request.url).origin) return json({error:'Invalid request origin.'},403);
  let next, command;
  try{
    command=await requestBody(request);
    if(command.revision!==revision) return json({error:'Your records changed in another tab. Refresh and try again.'},409);
    next=apply(state,command.action);
  } catch(error){ return json({error:error.message},422); }
  const saved=await db.write(owner,revision+1,JSON.stringify(next),revision);
  return saved ? json({state:next,revision:revision+1}) : json({error:'Your records changed in another tab. Refresh and try again.'},409);
}
