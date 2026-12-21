import {readFileSync} from 'node:fs'
import {join} from 'node:path'
export function validate(dir){
 const read=name=>readFileSync(join(dir,name),'utf8')
 const db=JSON.parse(read('player-profiles.json'))
 const analytics=JSON.parse(read('hourly-analytics.json'))
 if(!db.players||!db.processed||!analytics.hours)throw Error('Invalid format')
 const ids=new Set()
 for(const p of Object.values(db.players)){
  if(!p.id||ids.has(p.id)||![p.rating,p.wins,p.draws,p.losses].every(Number.isFinite))throw Error('Invalid profile')
  ids.add(p.id)
 }
 const history=read('match-history.jsonl')
 if(!history.endsWith('\n'))throw Error('Partial last record')
 const counts={start:0,move:0,end:0},active=new Set()
 for(const row of history.split('\n')){
  if(!row.trim())continue
  const e=JSON.parse(row)
  if(!Object.hasOwn(counts,e.type)||!e.id)throw Error('Unknown event')
  counts[e.type]++
  if(e.type==='start')active.add(e.id)
  if(e.type==='end')active.delete(e.id)
 }
 return {profiles:ids.size,hours:Object.keys(analytics.hours).length,...counts,unfinished:active.size}
}
