// Private single-writer snapshot for the Render match server. No browser can
// request the ladder directly. Both load and commit need a fresh, single-use
// proof checked against the fixed live match host over HTTPS.
import {createHash} from 'node:crypto';
import {get,head,put} from '@vercel/blob';
const file='ladder/v1.json';
const verifier='https://manosaba-pokemon-online.onrender.com/internal/prove';
const digest=db=>createHash('sha256').update(JSON.stringify(db)).digest('hex');
const sameTag=(a,b)=>typeof a==='string'&&typeof b==='string'&&a.replace(/^"|"$/g,'')===b.replace(/^"|"$/g,'');
async function readSnapshot(){
 const obj=await get(file,{access:'private',useCache:false});
 if(!obj)return {data:null,etag:null};
 const data=await new Response(obj.stream).json();
 const metadata=await head(file);
 if(!sameTag(metadata.etag,obj.blob.etag))throw Error('Snapshot changed during read');
 return {data,etag:metadata.etag};
}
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
  const {action,etag,db,baseDigest}=JSON.parse(payload);
  if(action==='load'){
   stage='blob-read';
   return res.status(200).json(await readSnapshot());
  }
  if(action!=='save'||!db?.players||db.version!==1||!(etag===null||typeof etag==='string'&&etag))return res.status(400).end();
  stage='blob-write';
  // Recover a lost success response or stale metadata only if the current
  // contents are the same base. Never disable the conditional overwrite.
  const current=await readSnapshot();
  if(current.data!==null&&digest(current.data)===digest(db))return res.status(200).json({etag:current.etag});
  const matchesBase=typeof baseDigest==='string'&&/^[a-f0-9]{64}$/.test(baseDigest)&&digest(current.data)===baseDigest;
  if(!(matchesBase||etag===null&&current.etag===null||sameTag(etag,current.etag)))return res.status(409).json({error:'snapshot_conflict'});
  const result=await put(file,JSON.stringify(db),{access:'private',addRandomSuffix:false,contentType:'application/json',
   ...(current.etag?{allowOverwrite:true,ifMatch:current.etag}:{allowOverwrite:false}),cacheControlMaxAge:60});
  return res.status(200).json({etag:result.etag});
 }catch(e){
  // Do not log the request body, credentials or database contents.
  const detail=String(e?.message??'').replace(/https?:\/\/\S+/g,'[url]').replace(/vercel_blob_\S+|Bearer\s+\S+|[0-9a-f]{64}/gi,'[redacted]').slice(0,240);
  console.error('Profile storage request failed',stage,e?.name,detail);
  return res.status(503).end();
 }
}
