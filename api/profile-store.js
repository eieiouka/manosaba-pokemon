// Private single-writer snapshot for the Render match server. No browser can
// request the ladder directly. Both load and commit need a fresh, single-use
// proof checked against the fixed live match host over HTTPS.
import {createHash} from 'node:crypto';
import {get,put} from '@vercel/blob';
const file='ladder/v1.json';
const verifier='https://manosaba-pokemon-online.onrender.com/internal/prove';
export default async function handler(req,res){
 res.setHeader('Cache-Control','private, no-store');
 const token=req.headers.authorization;
 if(req.method!=='POST'||!/^Bearer [0-9a-f]{64}$/.test(token??''))return res.status(403).end();
 const payload=req.body;
 let stage='verify';
 if(typeof payload!=='string'||payload.length>3000000)return res.status(400).end();
 try{
  const hash=createHash('sha256').update(payload).digest('hex');
  const check=await fetch(verifier,{method:'POST',headers:{authorization:token,'x-request-digest':hash},redirect:'error',signal:AbortSignal.timeout(8000)});
  if(check.status!==204)return res.status(403).end();
  stage='parse';
  const {action,etag,db}=JSON.parse(payload);
  if(action==='load'){
   stage='blob-read';
   const obj=await get(file,{access:'private',useCache:false});
   stage='snapshot-decode';
   return res.status(200).json(obj?{data:await new Response(obj.stream).json(),etag:obj.blob.etag}:{data:null,etag:null});
  }
  if(action!=='save'||!db?.players||db.version!==1||!(etag===null||typeof etag==='string'&&etag))return res.status(400).end();
  stage='blob-write';
  const result=await put(file,JSON.stringify(db),{access:'private',addRandomSuffix:false,contentType:'application/json',
   ...(etag?{allowOverwrite:true,ifMatch:etag}:{allowOverwrite:false})});
  return res.status(200).json({etag:result.etag});
 }catch(e){
  // Do not log the request body, credentials or database contents.
  const detail=String(e?.message??'').replace(/https?:\/\/\S+/g,'[url]').replace(/vercel_blob_\S+|Bearer\s+\S+|[0-9a-f]{64}/gi,'[redacted]').slice(0,240);
  console.error('Profile storage request failed',stage,e?.name,detail);
  return res.status(503).end();
 }
}
