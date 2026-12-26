import assert from 'node:assert/strict'
import {randomUUID} from 'node:crypto'
import {mkdtempSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {identity,nightProfiles} from './night-profiles.mjs'

// Capture the scheduler without waiting on wall-clock timers or contacting a service.
const scheduled=[]
const originalInterval=globalThis.setInterval,originalNow=Date.now
let now=Date.UTC(2026,11,26,12)
globalThis.setInterval=fn=>{scheduled.push(fn);return {unref(){return this}}}
const engine=await import('./onenight-match.mjs?audit-capture-test')
let activeEngine=engine
globalThis.setInterval=originalInterval
Date.now=()=>now
const events=[],starts=[],snapshots=[]
const originalAudit=nightProfiles.audit
nightProfiles.audit={
 event(entry){events.push(structuredClone(entry))},
 start(g,at,context){starts.push({matchId:g.matchId,at,context:structuredClone(context),
  members:g.members.map(p=>p?.id??null),startedAt:g.startedAt})},
 snapshot(g,at){snapshots.push({matchId:g.matchId,at,phase:g.phase,startedAt:g.startedAt,
  auditCoverage:g.auditCoverage,auditQuitSeats:g.auditQuitSeats?.slice(),
  auditAbandonedAt:g.auditAbandonedAt,rawVotes:g.rawVotes?.slice(),
  delegates:g.delegates?.slice(),history:structuredClone(g.history),
  people:g.people.map(Boolean),members:g.members?.map(p=>p?.id??null)})}
}
const playerKey=n=>n.toString(16).repeat(64)
const activeTokens=new Map()
const tokenFor=n=>activeTokens.get(n)??n.toString(16).repeat(48)
const playerId=n=>identity(playerKey(n))
function assertPublic(data,viewer){
 for(const key of ['matchId','playerId','queueId','startedAt','auditCoverage','auditVersion','rawVotes','auditQuitSeats','members']){
  assert.equal(Object.hasOwn(data,key),false,'Audit field leaked: '+key)
 }
 if(data.phase>=0&&data.phase<8){
  for(const key of ['first','final','votes','delegates','record','resultNames'])assert.equal(Object.hasOwn(data,key),false)
 }
 const encoded=JSON.stringify(data)
 for(let id=1;id<=8;id++){
  assert.ok(!encoded.includes(playerKey(id)))
  assert.ok(!encoded.includes(tokenFor(id)))
  if(id!==viewer)assert.ok(!encoded.includes('audit-user'+id))
 }
}
async function request(n,op,extra={},expected=200){
 const req={method:'POST',headers:{'content-type':'application/json'},
  async *[Symbol.asyncIterator](){yield JSON.stringify({profileKey:playerKey(n),token:tokenFor(n),op,...extra})}}
 let data,status
 await activeEngine.oneNight(req,{writeHead(code){status=code;return this},end(body){data=JSON.parse(body)}})
 assert.equal(status,expected,data?.error)
 assertPublic(data,n)
 return data
}
async function submitAll(phase,choice){
 for(let id=1;id<=4;id++){
  const state=await request(id,'poll')
  if(state.phase===phase&&!state.locked)await request(id,'answer',{phase,value:choice(state,id)})
 }
 return request(1,'poll')
}

try{
 for(let id=1;id<=8;id++)await request(id,'register',{nickname:'audit-user'+id})
 for(let id=1;id<=4;id++)await request(id,'join')
 assert.equal(starts.length,1)
 const matchId=starts[0].matchId
 const firstQueue=events.find(e=>e.type==='queue_join'&&e.playerId===playerId(1)).queueId
 assert.ok(firstQueue)
 assert.notEqual(firstQueue,tokenFor(1))
 assert.equal(events.filter(e=>e.type==='queue_join').length,4)
 assert.equal(events.filter(e=>e.type==='queue_match'&&e.matchId===matchId).length,4)
 assert.equal(starts[0].context.queuedPlayers.length,4)
 assert.deepEqual(starts[0].context.queuedPlayers.map(p=>p.playerId),[1,2,3,4].map(playerId))

 // Rebinding the session records a resume but keeps the same player, queue and seat.
 const before=await request(1,'answer',{phase:0,value:true})
 const oldToken=tokenFor(1)
 activeTokens.set(1,'e'.repeat(48))
 const resumed=await request(1,'resume')
 assert.equal(resumed.card,before.card)
 assert.equal(resumed.locked,true)
 const resume=events.findLast(e=>e.type==='resume'&&e.playerId===playerId(1))
 assert.equal(resume.queueId,firstQueue)
 assert.equal(resume.matchId,matchId)
 await request(1,'poll',{token:oldToken},410)

 assert.equal((await submitAll(0,()=>true)).phase,1)
 assert.equal((await submitAll(1,state=>state.card===1?4:state.card===2?1:4)).phase,2)
 assert.equal((await submitAll(2,()=>true)).phase,3)
 assert.equal((await submitAll(3,()=>0)).phase,4)
 assert.equal((await submitAll(4,()=>'行動なし')).phase,5)
 assert.equal((await submitAll(5,(_state,id)=>id===1?[10,10,7,0]:[7,7,7,0])).phase,5.5)
 const narrow=events.filter(e=>e.type==='answer'&&e.matchId===matchId&&e.phase===5.5)
 assert.equal(narrow.filter(e=>e.source==='automatic').length,3)
 assert.equal((await request(1,'answer',{phase:5.5,value:1})).phase,6)
 assert.equal((await submitAll(6,()=>[2,1])).phase,7)
 assert.equal((await submitAll(7,(_state,id)=>id===1?4:1)).phase,8)
 const final=snapshots.findLast(s=>s.matchId===matchId&&s.phase===8)
 assert.equal(final.rawVotes.filter(v=>v===4).length,1)
 assert.equal(final.rawVotes.filter(v=>v===1).length,3)
 assert.equal(final.delegates.filter(v=>v!==null).length,1)
 assert.ok(final.history[7].every(v=>Number.isInteger(v)&&v>=1&&v<=3))
 const phases=events.filter(e=>e.matchId===matchId&&e.type==='phase_start').map(e=>e.phase)
 assert.deepEqual(phases,[0,1,2,3,4,5,5.5,6,7,8])
 assert.equal(events.filter(e=>e.matchId===matchId&&e.type==='match_end').length,1)
 assert.equal(events.filter(e=>e.matchId===matchId&&e.type==='night_resolved').length,1)
 assert.ok(events.some(e=>e.matchId===matchId&&e.type==='answer'&&e.source==='human'))
 const countAfterEnd=events.length
 for(let i=0;i<4;i++)await request(1,'poll')
 assert.equal(events.length,countAfterEnd,'Polling must not generate repeated audit events')
 for(let id=1;id<=4;id++)await request(id,'leave')
 assert.deepEqual(final.auditQuitSeats,[],'Leaving a result screen is not a mid-game quit')

 // CPU and timeout answers are distinguishable, including automatic no-action roles.
 const synthetic=engine.createGame([{},null,null,{}],now)
 synthetic.matchId=randomUUID()
 synthetic.members=[{id:playerId(1)},null,null,{id:playerId(4)}]
 synthetic.first=[0,4,1,2,3,5]
 synthetic.due=[Infinity,now+500,now+1500,Infinity]
 synthetic.answers[0]=true
 engine.advance(synthetic,now+1000)
 assert.ok(events.some(e=>e.matchId===synthetic.matchId&&e.source==='cpu'&&e.seat===1))
 now+=10000
 engine.advance(synthetic,now)
 assert.ok(events.some(e=>e.matchId===synthetic.matchId&&e.source==='timeout'&&e.seat===3))
 assert.equal(events.filter(e=>e.matchId===synthetic.matchId&&e.phase===1&&e.source==='automatic').length,2)
 while(synthetic.phase<8){now=synthetic.end;engine.advance(synthetic,now)}

 // Cancellations and expiring waits retain the independent queue identifier.
 await request(5,'join')
 now+=500
 await request(5,'leave')
 const cancelled=events.findLast(e=>e.playerId===playerId(5)&&e.type==='queue_leave')
 assert.equal(cancelled.payload.waitMs,500)
 assert.equal(cancelled.payload.queuedPlayers.length,1)
 await request(6,'join')
 now+=31000
 scheduled.forEach(fn=>fn())
 assert.ok(events.some(e=>e.type==='queue_expire'&&e.playerId===playerId(6)))

 // Once every human leaves an unfinished table, preserve an abandoned record.
 await request(7,'join')
 await request(8,'join')
 now+=18000
 assert.equal((await request(7,'poll')).phase,0)
 const abandonedMatch=starts.at(-1).matchId
 await request(7,'leave')
 await request(8,'leave')
 const abandoned=snapshots.findLast(s=>s.matchId===abandonedMatch)
 assert.equal(abandoned.auditQuitSeats.length,2)
 assert.equal(new Set(abandoned.auditQuitSeats).size,2)
 assert.equal(abandoned.auditAbandonedAt,now)
 assert.ok(abandoned.people.every(p=>!p))
 assert.equal(events.filter(e=>e.type==='disconnect'&&e.matchId===abandonedMatch).length,2)

 // Queue/answer event payloads contain no authentication material.
 const recorded=JSON.stringify(events)
 assert.doesNotMatch(recorded,/profileKey|"token"|Authorization|"password"/)
 for(let id=1;id<=8;id++)assert.ok(!recorded.includes(playerKey(id)))
 assert.ok(events.every(e=>e.id&&e.at!==undefined))
 assert.equal(new Set(events.map(e=>e.id)).size,events.length)
 // An operational write failure does not reject a game action. Later writes
 // retain a partial-coverage marker instead of claiming an intact timeline.
 const workingSnapshot=nightProfiles.audit.snapshot,originalError=console.error
 const degraded=engine.createGame([{}, {}, {}, {}],now)
 degraded.matchId=randomUUID()
 degraded.members=[1,2,3,4].map(id=>({id:playerId(id)}))
 try{
  nightProfiles.audit.snapshot=()=>{throw Error('synthetic audit write failure')}
  console.error=()=>{}
  engine.advance(degraded,degraded.end)
  assert.equal(degraded.phase,1)
  assert.equal(degraded.auditCoverage,'partial')
  assert.equal(degraded.auditNeedsSnapshot,true)
 }finally{nightProfiles.audit.snapshot=workingSnapshot;console.error=originalError}
 engine.advance(degraded,degraded.end)
 assert.equal(degraded.auditNeedsSnapshot,false)
 assert.equal(snapshots.findLast(s=>s.matchId===degraded.matchId).auditCoverage,'partial')
 console.log('Night audit capture: queue, rebind, all phases, PP, delegation, CPU/fallback, quits and private views passed')
}finally{
 nightProfiles.audit=originalAudit
 Date.now=originalNow
 globalThis.setInterval=originalInterval
}

// Use the actual SQLite store and a real checkpoint round trip. This also
// verifies that finished evidence is available only through the admin facade.
const dir=mkdtempSync(tmpdir()+'/night-audit-capture-')
try{
 now=originalNow()
 Date.now=()=>now
 activeTokens.clear()
 globalThis.setInterval=fn=>{scheduled.push(fn);return {unref(){return this}}}
 activeEngine=await import('./onenight-match.mjs?audit-before-restart')
 const save=activeEngine.enableNightResume(dir)
 for(let id=1;id<=4;id++)await request(id,'register',{nickname:'audit-user'+id})
 for(let id=1;id<=4;id++)await request(id,'join')
 const matchId=nightProfiles.audit.list({q:'audit-user1'}).matches[0].id
 const original=await request(1,'answer',{phase:0,value:true})
 assert.equal(nightProfiles.audit.detail(matchId),null)
 assert.ok(nightProfiles.audit.events({matchId}).events.every(e=>!['answer','phase_start','night_resolved'].includes(e.type)))
 assert.equal(save(true),true)
 now+=3000
 activeEngine=await import('./onenight-match.mjs?audit-after-restart')
 activeEngine.enableNightResume(dir)
 globalThis.setInterval=originalInterval
 const restored=await request(1,'poll')
 assert.equal(restored.card,original.card)
 assert.equal(restored.locked,true)
 assert.equal(nightProfiles.audit.list({q:matchId}).matches[0].coverage,'partial')
 await request(2,'register',{nickname:'changed2'})
 assert.equal((await submitAll(0,()=>true)).phase,1)
 assert.equal((await submitAll(1,state=>state.card===1?4:state.card===2?1:4)).phase,2)
 assert.equal((await submitAll(2,()=>true)).phase,3)
 assert.equal((await submitAll(3,()=>0)).phase,4)
 assert.equal((await submitAll(4,()=>'行動なし')).phase,5)
 assert.equal((await submitAll(5,()=>[7,7,7,0])).phase,6)
 assert.equal((await submitAll(6,()=>[2,1])).phase,7)
 assert.equal((await submitAll(7,()=>1)).phase,8)
 const detail=nightProfiles.audit.detail(matchId)
 assert.equal(detail.coverage,'partial')
 assert.equal(detail.humans,4)
 assert.equal(detail.participants.find(p=>p.playerId===playerId(2)).nicknameAtStart,'audit-user2')
 assert.deepEqual(detail.rawVotes,[1,1,1,1])
 assert.deepEqual(detail.delegates,[null,null,null,null])
 assert.ok(detail.events.some(e=>e.type==='restored'))
 assert.ok(detail.events.some(e=>e.type==='answer'&&e.source==='human'))
 const wolfCount=detail.final.slice(0,4).filter(c=>c>=4).length
 assert.equal(detail.wolves,wolfCount)
 assert.equal(detail.winner,wolfCount?'wolves':'village')
 const statistics=nightProfiles.audit.statistics(now)
 assert.equal(statistics.periods.all.knownTables,1)
 assert.equal(statistics.periods.all.cells.find(c=>c.source==='recorded'&&c.humans===4&&c.wolves===wolfCount).tables,1)
 const encoded=JSON.stringify(detail)
 assert.doesNotMatch(encoded,/profileKey|"token"|Authorization|"password"/)
 for(let id=1;id<=4;id++){
  assert.ok(!encoded.includes(playerKey(id)))
  assert.ok(!encoded.includes(tokenFor(id)))
 }
 for(let id=1;id<=4;id++)await request(id,'leave')
 assert.equal(nightProfiles.audit.statistics(now).periods.all.knownTables,1)
 console.log('Night audit integration: real persistence, checkpoint coverage, private live events, fixed names and one-table statistics passed')
}finally{
 Date.now=originalNow
 globalThis.setInterval=originalInterval
 nightProfiles.close()
 rmSync(dir,{recursive:true,force:true})
}
