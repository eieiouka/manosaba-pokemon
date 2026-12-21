import {createHash} from 'node:crypto'
import {existsSync,mkdtempSync,writeFileSync,renameSync,rmSync} from 'node:fs'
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
