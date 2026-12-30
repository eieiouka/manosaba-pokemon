import {checkpoint} from './recovery.mjs'
import './onenight/strategy.js'
import {identity,nightProfiles,useNightDisk} from './night-profiles.mjs'
import {randomInt,randomUUID} from 'node:crypto'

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
const duration=[10,30,20,15,60,60,60,60]
const targets=id=>[[-1],[1,2,3,4],other,[4,5],[-1]][role(id)]
// Between predictions and appeals. Keep history indices 0..7 stable for resumed games.
const narrow=5.5, PP=10, narrowSeconds=60
const candidates=row=>other.filter(j=>row[j-1]===PP)
const wolfGuess=n=>[4,5,6,9,11].includes(n)
const gameRevision=/^[a-f0-9]{40}$/.test(process.env.RENDER_GIT_COMMIT??'')?process.env.RENDER_GIT_COMMIT:null
// Operational records stay on the server. Never put these fields in view().
// A failed audit write must not change a player's action or its game result.
let auditWarningAt=-Infinity
const auditFailed=Symbol('audit-write-failed')
function auditWrite(method,args,owner){
 try{return nightProfiles.audit?.[method](...args)}
 catch(e){
  if(owner){owner.auditCoverage='partial';owner.auditIncomplete=true;owner.auditNeedsSnapshot=true}
  const now=Date.now()
  if(now-auditWarningAt>=60000){
   auditWarningAt=now
   console.error('Night audit write failed',e.code??e.name)
  }
  return auditFailed
 }
}
function gameEvent(g,type,now,entry={}){
 if(!g.matchId)return
 const stable=type==='match_start'||type==='match_end'
 return auditWrite('event',[{id:stable?g.matchId+':'+type:randomUUID(),type,at:now,
  matchId:g.matchId,phase:g.phase,source:'server',...entry}],g)
}
function gameSnapshot(g,now){
 if(g.matchId&&auditWrite('snapshot',[g,now],g)!==auditFailed)g.auditNeedsSnapshot=false
}
function answer(g,i,value,source,now){
 g.answers[i]=value
 gameEvent(g,'answer',now,{seat:i,playerId:g.members?.[i]?.id??null,
  queueId:g.people[i]?.queueId??null,source,payload:{value,deadline:g.end}})
}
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
 case 3:return g.notes[i].card<4?g.first[i]:0
 case 4:return g.notes[i].card<4&&g.history[3][i]===g.first[i]?g.notes[i].info:reports(g.history[3][i])[0]
 case narrow:return pick(candidates(g.history[5][i]))
 case 5:return [7,7,7,0]
 case 6:return [2,1]
 case 7:return 1
 default:return true
 }
}
export function valid(g,i,v){
 const integer=(x,max)=>Number.isInteger(x)&&x>=0&&x<=max
 switch(g.phase){
 case 1:return targets(g.first[i]).includes(v)
 case 3:return integer(v,3)
 case 4:return reports(g.history[3][i]).includes(v)
 case 5:return Array.isArray(v)&&v.length===4&&v.slice(0,3).every(x=>integer(x,13))&&integer(v[3],3)&&(!v[3]||wolfGuess(v[v[3]-1]))
 case narrow:return candidates(g.history[5][i]).includes(v)
 case 6:
  if(!Array.isArray(v)||v.length!==2||!other.includes(v[1]))return false
  // Trusting oneself encodes a PP appeal for the previously announced seat.
  if(v[0]===0)return g.history[5][i][v[1]-1]===10
  return other.includes(v[0])&&v[0]!==v[1]
 case 7:return Number.isInteger(v)&&v>=1&&v<=6
 default:return v===true
 }
}
// Online opponents see only their own night action and the shared statements.
// A thief who received a wolf knows the robbed seat is now white.
function onlinePP(phase,id,move,data,belief){
 const {risk}=belief
 const thief=id===2&&data.note.card>=4
 const likely=other.reduce((sum,j)=>sum+risk[j],0)
 const best=(pool,score)=>pool.reduce((a,b)=>score(b)>score(a)?b:a)
 if(phase===5){
  if(!thief||likely<.8)return
  // When the partner is clear, call for the known white seat immediately.
  const options=other.filter(j=>j!==move)
  const uncertain=options.every(j=>risk[j]>=.3)
  const second=uncertain?best(options,j=>1-risk[j]+belief.cover[j]):null
  return [...other.map(j=>j===move||j===second?PP:7),0]
 }
 const {guesses}=data
 const own=other.filter(j=>guesses[0].values[j]===PP)
 if(phase===narrow){
  // Prefer a safe target that another likely wolf already suspects.
  return best(own,j=>{
   let support=0
   for(const k of other)if(k!==j){
    const a=guesses[k]
    support+=(.25+risk[k])*(a.values[j]===PP?1.2:a.star===j?1:wolfGuess(a.values[j]) ? .4 : 0)
   }
   return support-1.5*risk[j]+(thief&&j===move ? .25 : 0)
  })
 }
 if(own.length&&thief)return phase===6?[0,own[0]]:own[0]
 if(risk[0]<.6||data.note.card<4)return
 for(const speaker of other){
  const j=guesses[speaker].values.indexOf(PP)
  if(j<1||j===speaker)continue
  const mate=id>=4?labels.indexOf(data.note.info[0]):-1
  // A PP against the original partner can signal the thief took their wolf.
  const stolen=mate===j&&speaker!==mate
  if(thief&&j!==move&&speaker!==move&&risk[j]>.45)continue
  if(!stolen&&(risk[speaker]<.35||risk[j]>.55))continue
  if(phase===7&&data.plans[speaker][1]!==j)continue
  return phase===6?[speaker,j]:j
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
 const pp=onlinePP(g.phase,id,g.history[1][i],data,belief)
 if(pp!==undefined)return pp
 const plans=data.plans?.map(([trust,target])=>({trust,target}))
 const result=OneNightAI.decide(0,belief,data.guesses,plans)
 if(g.phase===5)return [...result.values.slice(1),result.star]
 if(g.phase===6)return [result.trust,result.target]
 return result
}
// Keep the original timing through CO. After CO, every CPU independently
// draws a fresh, role-independent delay for each phase. Use a truncated
// exponential distribution so longer waits are progressively less likely.
export function thinkTime(phase,black,rand=Math.random){
 if(phase>3){
  const min=phase===7?5000:15000
  // Predictions and votes have a slightly lighter long-wait tail. The
  // minimum and 60-second ceiling stay unchanged in every phase.
  const decay=phase===5||phase===7?6:5
  const fraction=-Math.log1p(-rand()*(1-Math.exp(-decay)))/decay
  return min+Math.floor((60000-min)*fraction)
 }
 const limit=duration[phase]*1000,roll=rand()
 if(roll<.006)return limit
 if(roll<.02)return Math.floor(limit*(.89+.1*rand()))
 if(phase===3){
  if(roll<.12)return Math.floor(1500+rand()*3400)
  if(!black)return Math.floor(5000+rand()*4700)
  return Math.floor(6500+Math.sqrt(rand())*3400)
 }
 const base=[1,2,1,1][phase],range=[3,7,4,4][phase]
 const tail=roll<.09?limit*.5:0
 return Math.floor(Math.min(limit*.88,base*1000+rand()**1.5*(range*1000+tail)*(black?1.32:1)))
}
function schedule(g,i,now,observedAt=now){
 if(g.phase===narrow&&candidates(g.history[5][i]).length<2){answer(g,i,0,'automatic',observedAt);return}
 if(g.phase===1&&targets(g.first[i])[0]===-1){answer(g,i,-1,'automatic',observedAt);return}
 if(g.people[i])return
 const black=(g.notes?.[i]?.card??g.first[i])>=4
 g.due[i]=Math.min(g.end,now+thinkTime(g.phase,black))
}
function begin(g,phase,now,observedAt=now){
 g.phase=phase
 if(phase===2){resolveNight(g);gameEvent(g,'night_resolved',observedAt)}
 if(phase===8){
  // Local choices 1..3 vote directly, 4..6 follow A..C respectively.
  const choices=g.history[7]
  g.rawVotes=choices.slice()
  const targets=choices.map((v,i)=>toTable(i,v>3?v-3:v))
  const follow=choices.map(v=>v>3)
  g.delegates=targets.map((j,i)=>follow[i]?j:null)
  const votes=OneNightAI.resolveVotes(targets,follow,pick)
  g.history[7]=votes.map((j,i)=>local(i,j))
  g.end=now
  gameEvent(g,'phase_start',observedAt,{payload:{effectiveAt:now,deadline:g.end}})
  gameEvent(g,'match_end',observedAt)
  gameSnapshot(g,observedAt)
  return
 }
 g.end=now+(phase===narrow?narrowSeconds:duration[phase])*1000
 g.answers=Array(4).fill(null)
 g.due=Array(4).fill(Infinity)
 gameEvent(g,'phase_start',observedAt,{payload:{effectiveAt:now,deadline:g.end}})
 for(const i of seats)schedule(g,i,now,observedAt)
 gameSnapshot(g,observedAt)
}
export function createGame(people,now){
 const g={people,first:shuffle([0,1,2,3,4,5]),history:[],startedAt:now,auditCoverage:'full',auditVersion:1,gameRevision}
 begin(g,0,now)
 return g
}
export function advance(g,now){
 while(g.phase<8){
  for(const i of seats)if(g.answers[i]===null){
   if(now>=g.end&&g.due[i]>=g.end)answer(g,i,fallback(g,i),'timeout',now)
   else if(now>=g.due[i])answer(g,i,cpu(g,i),'cpu',now)
  }
  if(g.answers.includes(null))return
  const nextAt=Math.min(now,g.end)
  if(g.phase===narrow){
   g.predictionsBeforeNarrowing=g.history[5].map(row=>row.slice())
   g.ppMainChoices=g.answers.slice()
   // Publish all final choices together, never leak an early answer.
   for(const i of seats)if(g.answers[i]){
    const row=g.history[5][i]
    for(const j of candidates(row))if(j!==g.answers[i])row[j-1]=7
   }
   begin(g,6,nextAt,now)
  }else{
   g.history.push(g.answers)
   const multi=g.phase===5&&g.answers.some(row=>candidates(row).length>1)
   begin(g,multi?narrow:g.phase+1,nextAt,now)
  }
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
 if(p===5){data.canPP=true;data.multiPP=true}
 if(p===7)data.canDelegate=true
 if(p===8){
  // Older open clients still read these fields. Send seat aliases, never identity.
  data.resultNames=labels.slice(0,4)
  data.resultPoints=[null,null,null,null]
  data.delegates=rotate(k=>g.delegates?.[k]==null?null:local(i,g.delegates[k]))
  data.votes=rotate(k=>local(i,toTable(k,h[7][k])))
  for(const key of ['first','final'])data[key]=rotate(k=>g[key][k]).concat(g[key].slice(4))
  data.record=rotate(k=>labels[local(i,k)]+'（'+roles[role(g.first[k])]+'）　'+translate(g.notes[k].info,k,i))
 }
 return data
}

// The waiting window starts when the current number of humans has assembled,
// not when the first person entered the queue. A full table starts immediately.
export const groupWait={2:{normal:20000,prospect:35000},3:{normal:5000,prospect:12000}}
// Draw a single independent fallback deadline for a lone queued player.
// Heartbeats, rebinds and checkpoint restores never reset it.
export function soloStartTime(queuedAt,draw=randomInt){
 return queuedAt+draw(40000,80001)
}
// Inverse CDF of a truncated exponential: short waits have a higher
// probability density, while much longer waits remain possible.
function earlyDelay(min,max,draw){
 const u=draw(0,1000000)/1000000,decay=4
 return min+Math.floor((max-min)*(-Math.log1p(-u*(1-Math.exp(-decay)))/decay))
}
// Draw replaceable visual reservations once per entry. Each stage is biased
// early, with a gap so 2/4 is visible before 3/4. A rare third arrival can
// take almost 20 seconds; these reservations never authorize a start.
export function soloFillTimes(queuedAt,draw=randomInt){
 // Select the third arrival first; the second's upper bound preserves
 // the gap. Both marginal distributions therefore decrease with time.
 const third=earlyDelay(4500,20000,draw)
 const second=earlyDelay(1500,Math.min(10000,third-1800),draw)
 return {second:queuedAt+second,third:queuedAt+third}
}
// After the initial arrivals, provisional CPU slots can come and go until
// the real human group is ready. Draw a deadline only at a transition, not
// on each heartbeat; everyone waiting in the same group sees the same state.
function reservationDwell(count,draw){
 return count===3?earlyDelay(15000,35000,draw):earlyDelay(1200,3500,draw)
}
// Sparse lobbies use the same sampled arrival times stretched twofold.
// Keep the sample fixed across polls and mode changes, without changing
// the independently scheduled solo fallback deadline.
export function sparseFillTimes(queuedAt,fill){
 return {second:queuedAt+2*(fill.second-queuedAt),third:queuedAt+2*(fill.third-queuedAt)}
}
export function waitingSlots(head,humans,now,draw=randomInt,sparse=false){
 const floor=Math.min(3,humans)
 if(!head.waitDisplay){
  const fill=sparse?sparseFillTimes(head.queuedAt,head.soloFill):head.soloFill
  const reserved=now>=fill.third?3:now>=fill.second?2:1
  // If population changes while waiting, never undo an arrival already
  // displayed (or reduce the count below actual queued humans).
  const count=head.waitInitialCount=Math.max(head.waitInitialCount??1,floor,reserved)
  if(count<3)return Math.max(humans,count)
  head.waitDisplay={count:3,floor,nextAt:now+reservationDwell(3,draw)}
 }
 const state=head.waitDisplay
 // A real join/leave changes only the lower bound; reservations cannot
 // displace a human or change the independently scheduled match start.
 if(state.floor!==floor){
  state.floor=floor
  state.count=Math.max(floor,state.count)
  state.nextAt=now+reservationDwell(state.count,draw)
 }
 if(floor===3)return humans
 if(now>=state.nextAt){
  // Most checks keep a nearly full lobby intact. A rare release of a
  // provisional seat is brief; do not cascade downward to 1/4.
  state.count=state.count===3?(draw(0,100)<10?2:3):state.count+1
  state.count=Math.max(floor,state.count)
  state.nextAt=now+reservationDwell(state.count,draw)
 }
 return Math.max(humans,state.count)
}
const sessions=new Map()
const titlePresence=new Map(),titlePresenceMs=25000
let queue=[],saveNight
function queueContext(now){
 const population=nightPopulation(now)
 return {queuedPlayers:queue.map(s=>({playerId:s.pid,queueId:s.queueId,queuedAt:s.queuedAt})),
  queueLength:queue.length,waitingHumans:population.waiting,playingHumans:population.playing,
  titleHumans:population.title,resultHumans:population.viewingResult}
}
function queueEvent(s,type,now,payload={}){
 return auditWrite('event',[{id:randomUUID(),type,at:now,playerId:s.pid,queueId:s.queueId,
  matchId:s.game?.matchId??null,seat:s.game?s.index:null,phase:s.game?.phase??null,source:'server',
  payload:{...queueContext(now),...payload}}],s.game??s)
}
export function nightPopulation(now=Date.now()){
 const people=new Map(),tables=new Set()
 const priority={title:0,viewingResult:1,waiting:2,playing:3}
 function include(pid,state){
  pid=nightProfiles.resolve(pid)
  if(!pid)return
  const previous=people.get(pid)
  if(previous===undefined||priority[state]>priority[previous])people.set(pid,state)
 }
 for(const s of sessions.values()){
  if(!activeSession(s,now))continue
  if(!s.game)include(s.pid,'waiting')
  else if(s.game.phase<8){include(s.pid,'playing');tables.add(s.game)}
  else if(s.game.phase===8)include(s.pid,'viewingResult')
 }
 for(const p of titlePresence.values()){
  if(p.pid&&Number.isFinite(p.last)&&now-p.last<=titlePresenceMs)include(p.pid,'title')
 }
 // A linked device can be at the title while another is playing. Count the
 // person once in their highest-priority state, without pruning either map.
 const result={waiting:0,playing:0,viewingResult:0,title:0,total:people.size,tables:tables.size}
 for(const state of people.values())result[state]++
 return result
}
export function enableNightResume(dir){
 const disk=checkpoint(dir,'onenight')
 useNightDisk(dir)
 const stored=disk.load()
 if(stored){
  const {value,elapsed}=stored,delay=elapsed+3000
  const restoredAt=Date.now()
  queue=value.queue
  for(const s of queue){
   s.queueId??=randomUUID()
   s.auditIncomplete=true
   s.queuedAt??=s.last
   s.soloDeadline??=soloStartTime(s.queuedAt)
   s.soloFill??=soloFillTimes(s.queuedAt)
  }
  const games=new Set()
  for(const s of value.players){
   s.queueId??=randomUUID()
   s.last+=delay
   sessions.set(s.token,s)
   if(s.game)games.add(s.game)
  }
  for(const g of games){
   g.end+=delay
   g.due=g.due.map(t=>t+delay)
   if(!Number.isSafeInteger(g.startedAt))g.startedAt=null
   g.auditCoverage='partial'
   g.auditVersion??=1
   g.auditQuitSeats??=[]
   auditWrite('start',[g,restoredAt,{restored:true}],g)
   gameEvent(g,'restored',restoredAt,{payload:{restored:true}})
   gameSnapshot(g,restoredAt)
  }
  for(const s of queue)queueEvent(s,'restored',restoredAt,{restored:true})
  console.info('Restored One Night tables',games.size)
 }
 saveNight=(force=false)=>{
  const players=[...sessions.values()]
  const key=players.length?JSON.stringify(players.map(s=>[s.token,s.game?.phase,s.game?.answers[s.index]!==null])):''
  return disk.save(key,()=>({players,queue}),force)
 }
 // Private operational logs contain aggregate counts only, never player identities.
 setTimeout(()=>{
  try{
   const now=Date.now()
   console.info('[onenight-population]',JSON.stringify({asOf:new Date(now).toISOString(),live:nightPopulation(now),history:nightProfiles.statistics(now)}))
   const factions=nightProfiles.audit?.statistics(now)
   if(factions)for(const period of ['all','24h']){
    const {from,to,totalTables,knownTables,unknownWolfTables,quitTables,excludedTestTables,unfinishedTables,cells}=factions.periods[period]
    console.info('[onenight-faction-stats]',JSON.stringify({asOf:now,period,from,to,totalTables,knownTables,
     unknownWolfTables,quitTables,excludedTestTables,unfinishedTables,
     cells:cells.filter(c=>c.tables).map(({source,humans,wolves,tables,wolfWins,villageWins})=>({source,humans,wolves,tables,wolfWins,villageWins}))}))
    console.info('[onenight-thief-stats]',JSON.stringify({asOf:now,period,cells:factions.periods[period].thiefStats}))
    for(const ranks of [factions.periods[period].oneWolfRanks,factions.periods[period].twoWolfRanks,factions.periods[period].oneWolfRanksAll,factions.periods[period].twoWolfRanksAll])if(ranks)console.info('[onenight-rank-stats]',JSON.stringify({asOf:now,period,...ranks}))
   }
   if(factions?.gameplayArchive)console.info('[onenight-gameplay-archive]',JSON.stringify({asOf:now,...factions.gameplayArchive}))
  }catch(e){console.error('One Night population summary unavailable',e.code??e.name)}
 },5000).unref()
 return saveNight
}
function record(g){
 if(g.phase!==8)return
 if(!g.recorded||g.auditNeedsSnapshot)gameSnapshot(g,Date.now())
 if(!g.recorded){
  nightProfiles.settle(g)
  g.recorded=true
 }
}
function leave(s,now,reason='leave'){
 if(s.game){
  const g=s.game
  advance(g,now)
  if(g.phase===8)record(g)
  else{
   g.auditQuitSeats??=[]
   if(!g.auditQuitSeats.includes(s.index))g.auditQuitSeats.push(s.index)
   gameEvent(g,'disconnect',now,{seat:s.index,playerId:s.pid,queueId:s.queueId,
    source:reason==='timeout'?'timeout':'human',payload:{reason}})
   nightProfiles.settle(g,s.index)
  }
  g.people[s.index]=null
  if(g.phase<8&&g.answers[s.index]===null)schedule(g,s.index,now)
  if(g.phase<8&&!g.people.some(Boolean))g.auditAbandonedAt=now
  gameSnapshot(g,now)
 }else{
  queueEvent(s,reason==='timeout'?'queue_expire':'queue_leave',now,
   {reason,waitMs:Math.max(0,now-s.queuedAt)})
  queue=queue.filter(x=>x!==s)
 }
 sessions.delete(s.token)
}
// Seats in each group of four are FIFO. CPU reservations are replaceable
// until the game starts, so they never split two waiting humans.
function activeSession(s,now){
 return !!s.pid&&Number.isFinite(s.last)&&now-s.last<=(s.game?90000:30000)
}
function pruneTitlePresence(now){
 for(const [key,p] of titlePresence)if(now-p.last>titlePresenceMs)titlePresence.delete(key)
}
function occupied(now){
 for(const s of sessions.values())if(s.game&&s.game.phase<8&&activeSession(s,now))return true
 return false
}
function reviewing(now){
 for(const s of sessions.values()){
  if(s.game?.phase===8&&activeSession(s,now)&&now-Math.max(s.last,s.game.end)<15000)return true
 }
 return false
}
// Title visitors and recent result viewers can enter right away. Players
// in voting or just about to reach voting may be available shortly.
function likelyJoiner(now){
 if(nightPopulation(now).title>0||reviewing(now))return true
 for(const s of sessions.values()){
  if(!activeSession(s,now)||!s.game)continue
  if(s.game.phase===7||s.game.phase===6&&s.game.end-now<=10000)return true
 }
 return false
}
function waitingView(s,now){
 const offset=Math.floor(queue.indexOf(s)/4)*4
 const head=queue[offset]
 const humanCount=Math.min(4,queue.length-offset)
 const humanWait=humanCount===1
 const titleWait=humanCount>1&&humanCount<4&&likelyJoiner(now)
 const population=nightPopulation(now)
 const sparse=population.total-population.playing===1
 // Display-only slots remain replaceable by actual players.
 return {phase:-1,waiting:waitingSlots(head,humanCount,now,randomInt,sparse),busy:offset>0||humanWait||occupied(now)||reviewing(now),
  ...(humanWait?{humanWait:true}:titleWait?{titleWait:true}:{})}
}
function match(now){
 pruneTitlePresence(now)
 // A disconnected or expired waiter must not count as a second human.
 for(const s of [...queue])if(!activeSession(s,now))leave(s,now,'timeout')
 // Prefer human opponents, but allow a lone player to start after the
 // independent 40–80 second window. Reservations do not authorize a start.
 while(queue.length){
  const head=queue[0],count=queue.length
  if(count===1){
   head.soloDeadline??=soloStartTime(head.queuedAt)
   if(now<head.soloDeadline)return
  }else if(count<4){
   // Always give the newly formed group a chance to attract one more
   // human, even if its oldest waiter has already waited a long time.
   const elapsed=now-queue[count-1].queuedAt
   const window=groupWait[count]
   if(elapsed<window.normal||elapsed<window.prospect&&likelyJoiner(now))return
  }
  // Four humans never wait for either the CPU display or a future arrival.
  if(!startTable(now))return
 }
}
function startTable(now){
 // Guard the actual table creation as well as the scheduling loop.
 const entrants=queue.slice(0,4)
 if(!entrants.length||entrants.some(s=>!activeSession(s,now)||sessions.get(s.token)!==s))return false
 const context=queueContext(now)
 const people=queue.splice(0,4)
 while(people.length<4)people.push(null)
 shuffle(people)
 const game=createGame(people,now)
 game.matchId=randomUUID()
 game.members=people.map(s=>s?.pid?{id:s.pid}:null)
 game.auditQuitSeats=[]
 if(people.some(s=>s?.auditIncomplete))game.auditCoverage='partial'
 nightProfiles.markTestPlayers(game.members)
 people.forEach((s,index)=>{if(s)Object.assign(s,{index,game})})
 auditWrite('start',[game,now,context],game)
 gameEvent(game,'match_start',now,{payload:context})
 gameEvent(game,'phase_start',now,{payload:{effectiveAt:now,deadline:game.end}})
 for(const s of people)if(s)queueEvent(s,'queue_match',now,{...context,waitMs:Math.max(0,now-s.queuedAt)})
 return true
}
setInterval(()=>{
 try{
 const now=Date.now()
 for(const s of sessions.values()){
  if(now-s.last>(s.game?90000:30000))leave(s,now,'timeout')
 }
 match(now)
 saveNight?.()
 }catch(e){console.error('Night settlement retry',e.code??e.name)}
},1000).unref()

export const nightOrigin='https://manosaba-online.onrender.com'
export async function oneNight(req,res){
 const client=req.headers.origin===nightOrigin
 if(client){
  res.setHeader('Access-Control-Allow-Origin',nightOrigin)
  res.setHeader('Vary','Origin')
  if(req.method==='OPTIONS'){
   res.writeHead(204,{'Access-Control-Allow-Methods':'POST','Access-Control-Allow-Headers':'Content-Type','Access-Control-Max-Age':'3600'}).end()
   return
  }
 }
 const reply=(code,data)=>res.writeHead(code,{'Cache-Control':'no-store','Content-Type':'application/json'}).end(JSON.stringify(data))
 if(req.method!=='POST'||req.headers['content-type']!=='application/json'||(!client&&req.headers['sec-fetch-site']==='cross-site'))return reply(403,{})
 try{
  let body=''
  for await(const chunk of req){body+=chunk;if(body.length>1200)return reply(413,{})}
  const {token,op,phase,value,profileKey,nickname,revealName,offset,code,resume,atTitle}=JSON.parse(body)
  if(op==='ranking')return reply(200,nightProfiles.ranking(Number.isSafeInteger(offset)&&offset>0?Math.min(10000,offset):0))
  const digest=identity(profileKey)
  const pid=nightProfiles.resolve(digest)
  if(op==='presence'){
   if(!pid||typeof atTitle!=='boolean')return reply(400,{})
   const now=Date.now()
   pruneTitlePresence(now)
   if(atTitle)titlePresence.set(digest,{pid,last:now})
   else titlePresence.delete(digest)
   return reply(200,{ok:true})
  }
  if(['issueCode','checkCode','useCode','cancelCode','unlinkAll','unlinkDevice'].includes(op)){
   const result=nightProfiles.pairing(op,digest,code)
   return reply(result.error?400:200,result)
  }
  if(op==='profile'||op==='register'||op==='revealName'){
   if(!pid)return reply(400,{error:'プロフィールを確認できません。'})
   if(op==='profile')return reply(200,{profile:nightProfiles.get(pid),linked:pid!==digest})
   const result=op==='revealName'?nightProfiles.setRevealName(pid,revealName):nightProfiles.register(pid,nickname,revealName)
   return reply(result.error?400:200,result)
  }
  if(typeof token!=='string'||! /^[a-f0-9]{48}$/.test(token))return reply(400,{})
  const now=Date.now()
  let s=sessions.get(token)
  let rebound=false
  // Rebind the existing seat in place. The old tab can no longer submit or leave.
  if(op==='join'||op==='resume'){
   if(!pid||!nightProfiles.get(pid)||s&&s.pid!==pid)return reply(403,{})
   titlePresence.delete(digest)
   if(!s){
    const active=[...sessions.values()].find(x=>x.pid===pid&&(!x.game||x.game.phase<8))
    if(active){
     if(op==='join'&&resume!==true)return reply(409,{error:'すでに待機中か対戦中です。'})
     sessions.delete(active.token)
     active.token=token
     sessions.set(token,active)
     s=active
     rebound=true
    }
   }
  }
  if(!s&&op==='join'){
   // Retire the returning player's result session atomically with requeue.
   const previous=[...sessions.values()].find(x=>x.pid===pid&&x.game?.phase===8)
   if(previous)leave(previous,now)
   if(sessions.size>=1000)return reply(503,{})
   s={token,pid,last:now,queuedAt:now,queueId:randomUUID(),soloDeadline:soloStartTime(now),soloFill:soloFillTimes(now)}
   sessions.set(token,s)
   queue.push(s)
   queueEvent(s,'queue_join',now,{rematch:!!previous})
  }
  if(!s)return reply(410,{})
  if(op==='resume'||rebound){
   s.queueId??=randomUUID()
   queueEvent(s,'resume',now,{restored:false})
  }
  if(op==='leave'){leave(s,now);match(now);saveNight?.();return reply(200,{})}
  if(op==='review'){
   if(s.game?.phase!==8)return reply(400,{})
   s.last=now
   return reply(200,{})
  }
  s.last=now
  match(now)
  if(!s.game){if(op==='join'||op==='resume')saveNight?.();return reply(200,waitingView(s,now))}
  const g=s.game,i=s.index
  advance(g,now)
  if(op==='answer'&&phase===g.phase&&phase<8&&g.answers[i]===null){
   if(!valid(g,i,value))return reply(400,{})
   answer(g,i,value,'human',now)
   gameSnapshot(g,now)
   advance(g,now)
  }
  if(g.phase===8){record(g);match(now)}
  if(op!=='poll')saveNight?.()
  const data=view(g,i,now)
  if(s.pid&&g.phase===8)data.score=nightProfiles.score(g.matchId,s.pid)
  return reply(200,data)
 }catch(e){
  if(e instanceof SyntaxError)return reply(400,{})
  console.error('Night operation failed',e.code??e.name)
  return reply(503,{})
 }
}


