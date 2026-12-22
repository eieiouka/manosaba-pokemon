import {checkpoint} from './recovery.mjs'
import './onenight/strategy.js'
import {randomInt} from 'node:crypto'

// Player decisions are stored in the sender's local You/A/B/C coordinates.
const seats=[0,1,2,3], other=[1,2,3], labels=['You','A','B','C','墓地','墓地']
const names=['エマ','ココ','ミリア','シェリー','ナノカ','ヒロ']
const roles=['村人','占い師','怪盗','墓荒らし','人狼']
const role=id=>Math.min(id,4)
const toTable=(i,j)=>j>=4?j:(i+j)%4
const local=(i,j)=>(j-i+4)%4
const pick=a=>a[randomInt(a.length)]
const shuffle=a=>{
 for(let n=a.length;n>1;n--){const j=randomInt(n);[a[j],a[n-1]]=[a[n-1],a[j]]}
 return a
}
const duration=[10,30,20,10,30,60,60,60]
const targets=id=>[[-1],[1,2,3,4],other,[4,5],[-1]][role(id)]
const wolfGuess=n=>[4,5,6,9].includes(n)
function reports(id){
 const a=labels.slice(1,4),seer=names.filter((_,i)=>i!==1)
 if(!id)return ['行動なし']
 if(id===1)return [...a.flatMap(x=>seer.map(n=>x+'は'+n)),...seer.flatMap(n=>seer.filter(m=>n!==m).map(m=>'墓地は'+n+'と'+m))]
 if(id>=4)return [...a.flatMap(x=>names.slice(4).filter(n=>n!==names[id]).map(n=>x+'は'+n)),'仲間は墓地']
 return (id===2?a:['墓地']).flatMap(x=>names.filter((_,i)=>i!==id).map(n=>x+'と交換して'+n+'になった'))
}
function translate(line,from,to){
 return line.replace(/^[ABC]/,letter=>labels[local(to,toTable(from,labels.indexOf(letter)))])
}
function resolveNight(g){
 const deck=g.first.slice(),moves=g.history[1]
 g.notes=g.first.slice(0,4).map(card=>({card,info:'行動なし',observations:[]}))
 for(const r of [0,4,1,2,3])for(const i of seats){
  if(role(g.first[i])!==r)continue
  const note=g.notes[i],j=moves[i],t=toTable(i,j)
  if(r===4){
   const mate=other.find(x=>g.first[toTable(i,x)]>=4)
   note.info=mate?labels[mate]+'は'+names[g.first[toTable(i,mate)]]:'仲間は墓地'
  }else if(r===1){
   note.observations=(j===4?[4,5]:[j]).map(x=>[labels[x],g.first[toTable(i,x)]])
   note.info=j===4?'墓地は'+names[deck[4]]+'と'+names[deck[5]]:labels[j]+'は'+names[deck[t]]
  }else if(r===2||r===3){
   ;[deck[t],deck[i]]=[deck[i],deck[t]]
   note.card=deck[i]
   note.observations=[[labels[j]+'と交換',deck[i]]]
   note.info=labels[j]+'と交換して'+names[deck[i]]+'になった'
  }
 }
 g.final=deck
}
function fallback(g,i){
 switch(g.phase){
 case 1:return targets(g.first[i])[0]
 case 3:return 0
 case 4:return g.notes[i].card<4&&g.history[3][i]===g.first[i]?g.notes[i].info:reports(g.history[3][i])[0]
 case 5:return [7,7,7,0]
 case 6:return [2,1]
 case 7:return 1
 default:return true
 }
}
function valid(g,i,v){
 const integer=(x,max)=>Number.isInteger(x)&&x>=0&&x<=max
 switch(g.phase){
 case 1:return targets(g.first[i]).includes(v)
 case 3:return integer(v,5)
 case 4:return reports(g.history[3][i]).includes(v)
 case 5:return Array.isArray(v)&&v.length===4&&v.every(x=>integer(x,9))&&integer(v[3],3)&&(!v[3]||wolfGuess(v[v[3]-1]))
 case 6:return Array.isArray(v)&&v.length===2&&v.every(x=>other.includes(x))&&v[0]!==v[1]
 case 7:return other.includes(v)
 default:return v===true
 }
}
function cpu(g,i){
 const id=g.first[i]
 if(g.phase===1)return pick(targets(id))
 if(g.phase===3)return OneNightAI.claim(id,g.notes[i].info,g.notes[i].card)
 if(g.phase<4)return true
 const data=view(g,i,0)
 if(g.phase===4){
  const allowed=reports(data.claims[0])
  if(data.note.card<4&&allowed.includes(data.note.info))return data.note.info
  return OneNightAI.bluff(0,data.claims,data.note.info,allowed)
 }
 g.beliefs??=[]
 const belief=g.beliefs[i]??=OneNightAI.infer(0,id,data.note.info,data.claims,data.lines)
 const plans=data.plans?.map(([trust,target])=>({trust,target}))
 const result=OneNightAI.decide(0,belief,data.guesses,plans)
 if(g.phase===5)return [...result.values.slice(1),result.star]
 if(g.phase===6)return [result.trust,result.target]
 return result
}
// Overlapping distributions keep the wait from identifying a side.
export function thinkTime(phase,black,rand=Math.random){
 const limit=duration[phase]*1000,roll=rand()
 if(roll<.006)return limit
 if(roll<.02)return Math.floor(limit*(.89+.1*rand()))
 if(phase===3||phase===4){
  if(roll<.12)return Math.floor(1500+rand()*3400)
  if(!black)return Math.floor(5000+rand()*4700)
  if(phase===3)return Math.floor(6500+Math.sqrt(rand())*3400)
  return Math.floor(7000+Math.sqrt(rand())*20500)
 }
 const base=[1,2,1,1,2,3,2,1][phase],range=[3,7,4,4,8,12,9,6][phase]
 const tail=roll<.09?limit*.5:0
 return Math.floor(Math.min(limit*.88,base*1000+rand()**1.5*(range*1000+tail)*(black?1.32:1)))
}
function schedule(g,i,now){
 if(g.phase===1&&targets(g.first[i])[0]===-1){g.answers[i]=-1;return}
 if(g.people[i])return
 const black=(g.notes?.[i]?.card??g.first[i])>=4
 g.due[i]=Math.min(g.end,now+thinkTime(g.phase,black))
}
function begin(g,phase,now){
 g.phase=phase
 if(phase===2)resolveNight(g)
 if(phase===8){g.end=now;return}
 g.end=now+duration[phase]*1000
 g.answers=Array(4).fill(null)
 g.due=Array(4).fill(Infinity)
 for(const i of seats)schedule(g,i,now)
}
export function createGame(people,now){
 const g={people,first:shuffle([0,1,2,3,4,5]),history:[]}
 begin(g,0,now)
 return g
}
export function advance(g,now){
 while(g.phase<8){
  for(const i of seats)if(g.answers[i]===null){
   if(now>=g.end&&g.due[i]>=g.end)g.answers[i]=fallback(g,i)
   else if(now>=g.due[i])g.answers[i]=cpu(g,i)
  }
  if(g.answers.includes(null))return
  g.history.push(g.answers)
  begin(g,g.phase+1,Math.min(now,g.end))
 }
}
export function view(g,i,now){
 const p=g.phase,h=g.history
 const rotate=fn=>seats.map(j=>fn(toTable(i,j)))
 const data={phase:p,left:Math.max(0,g.end-now),locked:p<8&&g.answers[i]!==null,card:g.first[i],note:g.notes?.[i]}
 if(data.locked)data.ownAnswer=g.answers[i]
 if(p>3)data.claims=rotate(k=>h[3][k])
 if(p>4)data.lines=rotate(k=>translate(h[4][k],k,i))
 if(p>5)data.guesses=rotate(k=>{
  const a=h[5][k]
  return {values:rotate(j=>k===j?7:a[local(k,j)-1]),star:a[3]?local(i,toTable(k,a[3])):null}
 })
 if(p>6)data.plans=rotate(k=>h[6][k].map(j=>local(i,toTable(k,j))))
 if(p===8){
  data.votes=rotate(k=>local(i,toTable(k,h[7][k])))
  for(const key of ['first','final'])data[key]=rotate(k=>g[key][k]).concat(g[key].slice(4))
  data.record=rotate(k=>labels[local(i,k)]+'（'+roles[role(g.first[k])]+'）　'+translate(g.notes[k].info,k,i))
 }
 return data
}

const sessions=new Map()
let queue=[],startAt=0,saveNight
export function enableNightResume(dir){
 const disk=checkpoint(dir,'onenight')
 const stored=disk.load()
 if(stored){
  const {value,elapsed}=stored,delay=elapsed+3000
  queue=value.queue
  startAt=value.startAt?value.startAt+delay:0
  const games=new Set()
  for(const s of value.players){
   s.last+=delay
   sessions.set(s.token,s)
   if(s.game)games.add(s.game)
  }
  for(const g of games){
   g.end+=delay
   g.due=g.due.map(t=>t+delay)
  }
  console.info('Restored One Night tables',games.size)
 }
 saveNight=(force=false)=>{
  const players=[...sessions.values()]
  const key=players.length?JSON.stringify(players.map(s=>[s.token,s.game?.phase,s.game?.answers[s.index]!==null])):''
  return disk.save(key,()=>({players,queue,startAt}),force)
 }
 return saveNight
}
function leave(s,now){
 sessions.delete(s.token)
 if(s.game){
  const g=s.game
  advance(g,now)
  g.people[s.index]=null
  if(g.phase<8&&g.answers[s.index]===null)schedule(g,s.index,now)
 }else{
  queue=queue.filter(x=>x!==s)
  if(!queue.length)startAt=0
 }
}
function match(now){
 if(!queue.length)return
 if(!startAt)startAt=now+randomInt(15000,35001)
 if(queue.length<4&&now<startAt)return
 const people=shuffle([...queue,...Array(4-queue.length).fill(null)])
 const game=createGame(people,now)
 people.forEach((s,index)=>{if(s)Object.assign(s,{index,game})})
 queue=[]
 startAt=0
}
setInterval(()=>{
 const now=Date.now()
 for(const s of sessions.values()){
  if(now-s.last>(s.game?90000:30000))leave(s,now)
 }
 match(now)
 saveNight?.()
},1000).unref()

export async function oneNight(req,res){
 const reply=(code,data)=>res.writeHead(code,{'Cache-Control':'no-store','Content-Type':'application/json'}).end(JSON.stringify(data))
 if(req.method!=='POST'||req.headers['content-type']!=='application/json'||req.headers['sec-fetch-site']==='cross-site')return reply(403,{})
 try{
  let body=''
  for await(const chunk of req){body+=chunk;if(body.length>1200)return reply(413,{})}
  const {token,op,phase,value}=JSON.parse(body)
  if(typeof token!=='string'||! /^[a-f0-9]{48}$/.test(token))return reply(400,{})
  const now=Date.now()
  let s=sessions.get(token)
  if(!s&&op==='join'){
   if(sessions.size>=1000)return reply(503,{})
   match(now)
   s={token,last:now}
   sessions.set(token,s)
   queue.push(s)
  }
  if(!s)return reply(410,{})
  if(op==='leave'){leave(s,now);saveNight?.();return reply(200,{})}
  s.last=now
  match(now)
  if(!s.game){if(op==='join')saveNight?.();return reply(200,{phase:-1})}
  const g=s.game,i=s.index
  advance(g,now)
  if(op==='answer'&&phase===g.phase&&phase<8&&g.answers[i]===null){
   if(!valid(g,i,value))return reply(400,{})
   g.answers[i]=value
   advance(g,now)
  }
  if(op!=='poll')saveNight?.()
  return reply(200,view(g,i,now))
 }catch{return reply(400,{})}
}
