import {receive} from './import.mjs'
import {request} from 'node:https';
import {createReadStream,statSync,realpathSync,existsSync} from 'node:fs';
import {resolve,extname,sep} from 'node:path';
import {fileURLToPath} from 'node:url';
const here=fileURLToPath(new URL('.',import.meta.url));
const allowed=new Set('health analytics/event learning-presence cpu-presence admin-play-state queue-status player profile profile/name session events queue cancel leave-match resign rematch move'.split(' '));
const types={html:'text/html; charset=utf-8',css:'text/css',js:'text/javascript',mjs:'text/javascript',wasm:'application/wasm',json:'application/json',png:'image/png',webp:'image/webp',jpg:'image/jpeg',jpeg:'image/jpeg',svg:'image/svg+xml',gif:'image/gif',avif:'image/avif',ico:'image/x-icon',mp3:'audio/mpeg',wav:'audio/wav',ogg:'audio/ogg',m4a:'audio/mp4',mp4:'video/mp4',woff:'font/woff',woff2:'font/woff2',ttf:'font/ttf',otf:'font/otf'};
function send(req,res,base,file){
 const type=types[extname(file).slice(1).toLowerCase()];
 if(typeof type!=='string'||file.split('/').some(x=>x.startsWith('.')||x.includes('\\')))return res.writeHead(404).end();
 let target,size;
 try{
  target=realpathSync(resolve(base,file));
  if(!target.startsWith(realpathSync(base)+sep))throw Error();
  const stat=statSync(target);if(!stat.isFile())throw Error();size=stat.size
 }catch{return res.writeHead(404).end()}
 const h={'Content-Type':type,'Cache-Control':file.endsWith('.html')?'no-cache':'public, max-age=300','X-Content-Type-Options':'nosniff','Accept-Ranges':'bytes','Cross-Origin-Opener-Policy':'same-origin','Cross-Origin-Embedder-Policy':'require-corp'};
 let start=0,end=size-1,code=200;
 const m=/^bytes=(\d*)-(\d*)$/.exec(req.headers.range||'');
 if(m&&(m[1]||m[2])){
  start=m[1]?Number(m[1]):Math.max(0,size-Number(m[2]));
  if(m[1]&&m[2])end=Math.min(end,Number(m[2]));
  if(start>end)return res.writeHead(416,{'Content-Range':'bytes */'+size}).end();
  h['Content-Range']='bytes '+start+'-'+end+'/'+size;code=206
 }
 res.writeHead(code,{...h,'Content-Length':end-start+1});
 if(req.method==='HEAD'||!size)return res.end();
 const stream=createReadStream(target,{start,end});stream.on('error',()=>res.destroy());res.on('close',()=>stream.destroy());stream.pipe(res)
}
function bridge(req,res,path){
 const key=path.slice('/shogi-api/'.length);
 if(!allowed.has(key)||!['GET','POST'].includes(req.method))return res.writeHead(404).end();
 if(req.headers.origin&&req.headers.origin!=='https://manosaba-pokemon-online.onrender.com')return res.writeHead(403).end();
 const headers={};
 for(const k of ['content-type','authorization','x-player-key','accept','last-event-id'])if(req.headers[k])headers[k]=req.headers[k];
 const upstream=request({hostname:'nanochan-games.duckdns.org',method:req.method,path:req.url.slice('/shogi-api'.length),headers},reply=>{
  const mime=reply.headers['content-type']||'application/json';
  if(!/^(application\/json|text\/event-stream|text\/plain)\b/i.test(mime)){reply.resume();return res.writeHead(502).end()}
  res.writeHead(reply.statusCode,{'Content-Type':mime,'Cache-Control':'no-store','X-Content-Type-Options':'nosniff','X-Accel-Buffering':'no'});
  res.flushHeaders();reply.on('error',()=>res.destroy());reply.pipe(res)
 });
 upstream.setTimeout(35000,()=>upstream.destroy());
 upstream.on('error',()=>res.headersSent?res.destroy():res.writeHead(502).end());
 res.on('close',()=>upstream.destroy());req.pipe(upstream)
}
export function mount(server,root=resolve(here,'public-build'),shogi=null){
 const listeners=server.listeners('request');
 server.removeAllListeners('request');
 server.on('request',(req,res)=>{
  const path=req.url.split('?')[0];
  if(path==='/stage-shogi')return receive(req,res)
  if(path.startsWith('/shogi-api/')){
   if(!shogi)return bridge(req,res,path)
   req.url=req.url.slice('/shogi-api'.length)
   res.setHeader('X-Shogi-Backend','render')
   res.setHeader('Cache-Control','no-store')
   return shogi.emit('request',req,res)
  }
  if(req.method==='GET'||req.method==='HEAD'){
   if(path==='/')return send(req,res,here,'index.html');
   const match=/^\/(shogi|pokemon|onenight)(\/.*)?$/.exec(path);
   if(match&&!match[2])return res.writeHead(308,{Location:path+'/'+req.url.slice(path.length)}).end();
   let file;
   try{file=decodeURIComponent(match?match[2].slice(1):path.slice(1));if(file.includes('\0'))throw Error()}catch{return res.writeHead(400).end()}
   if(match)return send(req,res,match[1]==='onenight'?resolve(here,'onenight'):resolve(root,match[1]),file||'index.html');
   if(/^(images|audio|wasm|engines|workers|assets|fonts|characters|sounds)\//.test(file)||/^[\w.-]+\.(wasm|png|ico)$/.test(file)){
    const p=resolve(root,'pokemon');return send(req,res,existsSync(resolve(p,file))?p:resolve(root,'shogi'),file)
   }
  }
  for(const l of listeners)l.call(server,req,res)
 });
 return server
}
