// Private, short-lived checkpoints on the single instance's attached disk.
// v8 preserves shared references, Maps and Infinity (CPU timers).
import {serialize,deserialize} from 'node:v8'
import {readFileSync,writeFileSync,renameSync,rmSync,mkdirSync} from 'node:fs'
import {join} from 'node:path'

export function checkpoint(dir,name,clock=Date.now){
 mkdirSync(dir,{recursive:true,mode:0o700})
 const file=join(dir,name+'.bin')
 let previous='',saved=0
 function load(){
  try{
   const {version,at,value}=deserialize(readFileSync(file))
   const elapsed=clock()-at
   if(version===1&&elapsed>=0&&elapsed<=120000)return {value,elapsed}
   rmSync(file,{force:true})
  }catch(e){if(e.code!=='ENOENT')console.error('Invalid match checkpoint',name)}
 }
 function save(key,build,force=false){
  try{
   const at=clock()
   if(!key){
    if(previous||force)rmSync(file,{force:true})
   }else{
    if(!force&&key===previous&&at-saved<15000)return true
    const bytes=serialize({version:1,at,value:build()})
    writeFileSync(file+'.tmp',bytes,{mode:0o600})
    renameSync(file+'.tmp',file)
   }
   previous=key;saved=at
   return true
  }catch(e){console.error('Match checkpoint failed',name,e.code??e.name);return false}
 }
 return {load,save}
}

export function pokemonRecovery({dir,clock,profiles,sessions,matches,queue,playing}){
 const disk=checkpoint(dir,'pokemon',clock)
 const stored=disk.load()
 if(stored){
  const {value,elapsed}=stored
  const resume=elapsed+3000
  for(const p of value.people){
   if(p.profile){
    p.profile=profiles.resolvePlayer(p.profile)
    if(!p.profile)continue
   }
   p.last+=resume
   sessions.set(p.token,p)
  }
  for(const m of value.games){
   if(!m.result&&m.players.some(p=>!p.cpu&&!sessions.has(p.token))){
    for(const p of m.players)sessions.delete(p.token)
    continue
   }
   if(m.deadline)m.deadline+=resume
   for(const p of m.players)p.match=m
   matches.set(m.id,m)
  }
  for(const [key,list] of value.waiting){
   const live=list.filter(p=>sessions.has(p.token))
   if(live.length)queue.set(key,live)
  }
  for(const p of sessions.values())if(p.profile&&!p.match?.result)playing.set(p.profile,p)
  console.info('Restored Pokémon matches',matches.size)
 }
 return (force=false)=>{
  const games=[...matches.values()].filter(m=>!m.result||clock()-m.finished<60000&&m.players.some(p=>sessions.has(p.token)))
  const retained=new Set(games)
  const people=[...sessions.values()].filter(p=>!p.match||retained.has(p.match))
  const key=JSON.stringify([people.map(p=>[p.token,p.lowerOnly]),games.map(m=>[m.id,m.revision,m.selections.map(Boolean),m.actions.map(Boolean),!!m.pendingResult])])
  return disk.save(people.length?key:'',()=>{
   const copies=new Map()
   function copy(p){
    if(!copies.has(p))copies.set(p,{...p,profile:p.profile&&sessions.has(p.token)?profiles.playerRef(p.profile):null,match:null})
    return copies.get(p)
   }
   return {
    people:people.map(copy),
    waiting:[...queue].map(([k,list])=>[k,list.map(copy)]),
    games:games.map(m=>{
     const game={...m,players:m.players.map(copy),finalizing:null}
     // Reconcile a partially persisted result by match ID against the restored profile store.
     if(game.pendingResult){delete game.settled;delete game.changes}
     return game
    })
   }
  },force)
 }
}
