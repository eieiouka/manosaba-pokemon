// Run after the hub build, using the same patched game server as production.
import assert from 'node:assert/strict'
import {mkdtempSync,rmSync,readFileSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {createGameServer} from './runtime/server/index.js'
import {generateAllLegalActions} from './runtime/src/game/rules.js'
const dir=mkdtempSync(tmpdir()+'/shogi-restart-')
let server,base
const tokens=[],keys=[]
function stop(){
 server.close()
 server.closeAllConnections()
}
async function boot(){
 server=createGameServer({profilesPath:dir+'/profiles',historyPath:dir+'/history',animationMs:0,startDelayMs:0})
 server.enableRecovery(dir)
 await new Promise(r=>server.listen(0,'127.0.0.1',r))
 base='http://127.0.0.1:'+server.address().port
}
async function post(i,path,body={}){
 const headers={}
 if(keys[i])headers['x-player-key']=keys[i]
 if(tokens[i])headers.authorization='Bearer '+tokens[i]
 const res=await fetch(base+path,{method:'POST',headers,body:JSON.stringify(body)})
 const data=await res.json()
 assert.equal(res.status,200,data.error)
 return data
}
async function connect(i){
 const res=await fetch(base+'/events?token='+tokens[i],{signal:AbortSignal.timeout(10000)})
 assert.equal(res.status,200)
 const reader=res.body.pipeThrough(new TextDecoderStream()).getReader()
 let buf=''
 return async function next(type){
  while(true){
   while(!buf.includes('\n\n')){
    const {value,done}=await reader.read()
    assert(!done)
    buf+=value
   }
   const n=buf.indexOf('\n\n'),line=buf.slice(0,n)
   buf=buf.slice(n+2)
   if(!line.startsWith('data: '))continue
   const item=JSON.parse(line.slice(6))
   if(item.type===type)return item
  }
 }
}
try{
 await boot()
 for(const i of [0,1]){
  keys[i]=(await post(i,'/player')).key
  tokens[i]=(await post(i,'/session')).token
 }
 const a=await connect(0)
 await post(0,'/queue',{nickname:'test0'})
 await a('queued')
 assert(server.saveShogi())
 stop()
 await boot()
 const first=await connect(0)
 await first('queued')
 const second=await fetch(base+'/events?token='+tokens[1])
 // Idle sessions are not retained.
 assert.equal(second.status,401)
 tokens[1]=null
 tokens[1]=(await post(1,'/session')).token
 await connect(1)
 await post(1,'/queue',{nickname:'test1'})
 const start=await first('match')
 const sente=start.side==='sente'?0:1
 await post(sente,'/move',{id:start.id,revision:0,action:generateAllLegalActions(start.state)[0]})
 const moved=await first('match')
 assert.equal(moved.revision,1)
 assert(server.saveShogi())
 stop()
 await boot()
 const next=await connect(0)
 const paused=await next('match')
 assert.equal(paused.id,start.id)
 assert.equal(paused.paused,true)
 assert.deepEqual(paused.state,moved.state)
 await connect(1)
 const restored=await next('match')
 assert(!restored.paused)
 assert(Math.abs((restored.deadline-restored.serverNow)-(moved.deadline-moved.serverNow))<2000)
 await post(1-sente,'/move',{id:start.id,revision:1,action:generateAllLegalActions(restored.state)[0]})
 assert.equal((await next('match')).revision,2)
 await post(0,'/resign',{id:start.id})
 assert.equal((await next('match')).result.reason,'resign')
 const rows=readFileSync(dir+'/history','utf8').trim().split('\n').map(x=>JSON.parse(x).type)
 assert.deepEqual(rows,['start','move','move','end'])
 assert(Object.values(JSON.parse(readFileSync(dir+'/profiles')).players).every(p=>p.wins+p.losses===1))
 console.log('Shogi queue, moves, clocks and settlement restored')
}finally{stop();rmSync(dir,{recursive:true,force:true})}
