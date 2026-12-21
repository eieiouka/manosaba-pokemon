import {createHash} from 'node:crypto'
import {existsSync,mkdtempSync,writeFileSync,renameSync,rmSync,statSync} from 'node:fs'
import {execFileSync} from 'node:child_process'
import {validate} from './validate.mjs'
export function install(body,root,digest){
 if(!digest||createHash('sha256').update(body).digest('hex')!==digest)throw Error('checksum')
 if(existsSync(root+'/shogi'))throw Error('already installed')
 const stage=mkdtempSync(root+'/import-')
 try{
  writeFileSync(stage+'/original.tgz',body,{mode:0o600})
  for(const f of ['player-profiles.json','match-history.jsonl','hourly-analytics.json']){
   const bytes=execFileSync('tar',['-xzOf',stage+'/original.tgz',f],{maxBuffer:16000000})
   writeFileSync(stage+'/'+f,bytes,{mode:0o600})
  }
  const summary=validate(stage)
  if(summary.profiles!==214||summary.start+summary.move+summary.end!==23983)throw Error('counts')
  renameSync(stage,root+'/shogi')
  return summary
 }finally{rmSync(stage,{recursive:true,force:true})}
}
let busy=false
export async function receive(req,res){
 const root='/var/data'
 if(req.method!=='POST'||req.headers.origin||!process.env.SHOGI_IMPORT_SHA256||busy||existsSync(root+'/shogi'))return res.writeHead(404).end()
 if(req.headers['content-length']!=='404937')return res.writeHead(400).end()
 busy=true
 try{
  if(statSync(root).dev===statSync('/var').dev)throw Error('storage')
  let size=0;const chunks=[]
  for await(const chunk of req){size+=chunk.length;if(size>404937)throw Error('large');chunks.push(chunk)}
  const summary=install(Buffer.concat(chunks),root,process.env.SHOGI_IMPORT_SHA256)
  console.log('Shogi archive verified',JSON.stringify(summary))
  res.writeHead(201,{'Content-Type':'application/json'}).end(JSON.stringify(summary))
 }catch(e){
  const reason=['storage','checksum','counts'].includes(e.message)?e.message:'invalid'
  console.error('Shogi import failed',reason)
  res.writeHead(422).end(reason)
 }finally{busy=false}
}
