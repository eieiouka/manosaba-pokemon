import assert from 'node:assert/strict'
import {mkdtempSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {createServer} from '../server/index.js'
import {createProfiles} from '../server/profiles.js'
import {roster} from '../src/data.js'
const dir=mkdtempSync(tmpdir()+'/resume-')
let server,now=Date.now(),profiles
const db={version:1,players:{}}
const keys=['a'.repeat(64),'b'.repeat(64)]
async function boot(){
 profiles=createProfiles(db)
 server=createServer({clock:()=>now,profiles})
 await server.enableResume(dir)
 await new Promise(ok=>server.listen(0,'127.0.0.1',ok))
}
async function restart(){
 assert.equal(server.saveMatches(),true)
 await new Promise(ok=>server.close(ok))
 now+=52000
 await boot()
}
async function call(path,token,body){
 const res=await fetch('http://127.0.0.1:'+server.address().port+path,{
  method:body?'POST':'GET',headers:token?{authorization:'Bearer '+token}:{},body:JSON.stringify(body)
 })
 const data=await res.json()
 assert.equal(res.status,200,data.error)
 return data
}
try{
 await boot()
 const party={ids:roster.slice(0,6).map(c=>c.id)}
 keys.forEach((k,i)=>profiles.register(k,'テスト'+i))
 const join=i=>call('/queue',null,{party,profileKey:keys[i]})
 const a=(await join(0)).token
 await restart()
 assert.equal((await call('/state',a)).phase,'queue')
 const b=(await join(1)).token
 const before=await call('/state',a)
 const ids=party.ids.slice(0,3)
 await call('/select',a,{ids,revision:before.revision})
 await restart()
 const state=await call('/state',a)
 assert.equal(state.matchId,before.matchId)
 assert.ok(state.deadline>=now+120000)
 const battle=await call('/select',b,{ids,revision:state.revision})
 assert.equal(battle.phase,'battle')
 const turn=await call('/state',a)
 await call('/action',a,{revision:turn.revision,action:turn.allowed[0]})
 await restart()
 assert.ok((await call('/state',a)).waiting)
 const next=await call('/action',b,{revision:battle.revision,action:battle.allowed[0]})
 assert.ok(next.revision>turn.revision)
 await call('/leave',a,{})
 assert.equal(profiles.get(keys[0]).losses,1)
 assert.equal(profiles.get(keys[1]).wins,1)
 await restart()
 assert.equal(profiles.get(keys[1]).wins,1)
 assert.equal((await call('/state',b)).phase,'finished')
 assert.equal(profiles.get(keys[1]).wins,1)
 const bot=await call('/queue',null,{party,profileKey:keys[0],allowRatedCpu:true})
 await restart()
 assert.equal((await call('/state',bot.token)).matchId,bot.state.matchId)
 const opponent=await join(1)
 assert.equal((await call('/state',bot.token)).matchId,(await call('/state',opponent.token)).matchId)
 console.log('Pokémon resume OK')
 const night=await import('./onenight-match.mjs?before')
 const save=night.enableNightResume(dir)
 async function act(api,j,op,phase,value){
  const profileKey=String(j).repeat(64)
  if(op==='join'){
   const {nightProfiles,identity}=await import('./night-profiles.mjs')
   nightProfiles.register(identity(profileKey),'test'+j)
  }
  const req={method:'POST',headers:{'content-type':'application/json'},async *[Symbol.asyncIterator](){yield JSON.stringify({profileKey,token:String(j).repeat(48),op,phase,value})}}
  let response
  await api.oneNight(req,{writeHead(n){assert.equal(n,200);return this},end(s){response=JSON.parse(s)}})
  return response
 }
 for(let i=1;i<=4;i++)await act(night,i,'join')
 const original=await act(night,1,'answer',0,true)
 assert.ok(save(true))
 const after=await import('./onenight-match.mjs?after')
 after.enableNightResume(dir)
 const restored=await act(after,1,'poll')
 assert.equal(restored.card,original.card)
 assert.equal(restored.locked,true)
 for(let i=2;i<=4;i++)await act(after,i,'answer',0,true)
 assert.equal((await act(after,1,'poll')).phase,1)
 console.log('One Night resume OK')
}finally{
 server?.close()
 rmSync(dir,{recursive:true,force:true})
}
