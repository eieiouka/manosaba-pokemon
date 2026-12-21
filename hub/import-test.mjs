import {install} from './import.mjs'
import {mkdtempSync,writeFileSync,rmSync} from 'node:fs'
import {execFileSync} from 'node:child_process'
import {createHash} from 'node:crypto'
import assert from 'node:assert/strict'
const tmp=mkdtempSync('/tmp/mock-shogi-')
try{
const names=['player-profiles.json','match-history.jsonl','hourly-analytics.json']
const players=Array.from({length:214},(_,i)=>({id:'P'+i,wins:0,losses:0,rating:1000,draws:0}))
writeFileSync(tmp+'/'+names[0],JSON.stringify({players,processed:{}}))
writeFileSync(tmp+'/'+names[1],(JSON.stringify({id:'g',type:'move'})+'\n').repeat(23983))
writeFileSync(tmp+'/'+names[2],JSON.stringify({hours:{}}))
const file=execFileSync('tar',['czf','-',...names],{cwd:tmp})
const sha=createHash('sha256').update(file).digest('hex')
assert.throws(()=>install(file,tmp,'bad'),/checksum/)
assert.equal(install(file,tmp,sha).profiles,214)
assert.throws(()=>install(file,tmp,sha),/already installed/)
console.log('checksum, counts, overwrite protection passed')
}finally{rmSync(tmp,{recursive:true,force:true})}
