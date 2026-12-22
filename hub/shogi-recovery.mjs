import {checkpoint} from './recovery.mjs'

// Reattach the original profiles. Never serialize sockets or profile credentials.
export function recoverShogi({dir,sessions,matches,queue,profiles,history,server}){
 const disk=checkpoint(dir,'shogi')
 const stored=disk.load()
 if(stored){
  const now=Date.now()
  for(const game of stored.value.games){
   const record=history.get(game.id)
   if(!record||record.result||record.moves.length!==game.revision)continue
   const players=game.players.map(p=>({...p,profile:profiles.byId(p.profileId),stream:null,
    lastSeen:now,disconnectedAt:now+40000,match:game}))
   if(players.some(p=>!p.profile))continue
   game.players=players
   game.paused=true
   game.deadline=null
   game.readyAt=null
   matches.set(game.id,game)
   for(const p of players)sessions.set(p.token,p)
  }
  for(const p of stored.value.waiting){
   const profile=profiles.byId(p.profileId)
   if(profile&&!sessions.has(p.token))sessions.set(p.token,{...p,profile,stream:null,match:null,lastSeen:now,restoreQueue:true})
  }
  console.info('Restored shogi matches',matches.size)
 }
 const player=p=>({token:p.token,profileId:p.profile.id,nickname:p.nickname,queueMode:p.queueMode})
 function save(force=false){
  const live=[...matches.values()].filter(m=>!m.result)
  const waiting=[...queue,...[...sessions.values()].filter(p=>p.restoreQueue)]
  const key=live.length||waiting.length?JSON.stringify([live.map(m=>[m.id,m.revision,m.paused]),waiting.map(p=>p.token)]):''
  return disk.save(key,()=>{
   const now=Date.now()
   return {waiting:waiting.map(player),games:live.map(m=>({...m,players:m.players.map(player),
    delay:m.paused?m.delay:Math.max(0,m.readyAt-now),
    remaining:m.paused?m.remaining:Math.max(0,m.deadline-Math.max(now,m.readyAt))}))}
  },force)
 }
 const timer=setInterval(()=>save(),1000)
 timer.unref()
 server.on('request',(req,res)=>{if(req.method==='POST')res.once('finish',()=>save())})
 server.on('close',()=>clearInterval(timer))
 return ()=>save(true)
}
