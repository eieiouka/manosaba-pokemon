import assert from 'node:assert/strict'
import {mkdtempSync,readFileSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {deserialize} from 'node:v8'
import {soloStartTime,soloFillTimes,groupWait,oneNight} from './onenight-match.mjs'
import {identity,nightProfiles} from './night-profiles.mjs'

const clock=100000
assert.equal(soloStartTime(clock,(lo,hi)=>lo),clock+40000)
assert.equal(soloStartTime(clock,(lo,hi)=>hi-1),clock+80000)
assert.deepEqual(soloFillTimes(clock,(lo,hi)=>lo),{second:clock+1500,third:clock+4500})
const latest=soloFillTimes(clock,(lo,hi)=>hi-1)
assert.ok(latest.second>clock+9990&&latest.second<clock+10000)
assert.ok(latest.third>clock+19990&&latest.third<clock+20000)
const secondBins=Array(5).fill(0),thirdBins=Array(5).fill(0)
for(let i=0;i<10000;i++){
 // Use independent, evenly spaced quantiles for both draws.
 const rolls=[Math.floor(i/100)*10000+5000,(i%100)*10000+5000]
 const sample=soloFillTimes(clock,()=>rolls.shift())
 assert.ok(sample.second>=clock+1500&&sample.second<clock+10000)
 assert.ok(sample.third>=Math.max(clock+4500,sample.second+1800)&&sample.third<clock+20000)
 secondBins[Math.floor(5*(sample.second-clock-1500)/8500)]++
 thirdBins[Math.floor(5*(sample.third-clock-4500)/15500)]++
}
for(const bins of [secondBins,thirdBins]){
 assert.ok(bins.every((n,i)=>i===0||n<bins[i-1]))
 assert.ok(bins[4]<300)
}

const realNow=Date.now
let now=realNow()
const keys={a:'a'.repeat(64),b:'b'.repeat(64),c:'d'.repeat(64),d:'e'.repeat(64)}
let endpoint=oneNight
async function request(id,op,extra={},expected=200){
 const profileKey=keys[id]
 if(op==='join'&&!nightProfiles.get(identity(profileKey)))assert.ok(!nightProfiles.register(identity(profileKey),'presence-'+id).error)
 const req={method:'POST',headers:{'content-type':'application/json'},async *[Symbol.asyncIterator](){
  yield JSON.stringify({profileKey,token:id.repeat(48),op,...extra})
 }}
 let body,status
 await endpoint(req,{writeHead(value){status=value;return this},end(value){body=JSON.parse(value)}})
 assert.equal(status,expected,op+' response')
 return body
}
const starts=[]
const originalStart=nightProfiles.audit.start
nightProfiles.audit.start=(game,at,context)=>{
 starts.push({at,people:game.people.filter(Boolean).map(s=>({pid:s.pid,queuedAt:s.queuedAt,deadline:s.soloDeadline,fill:s.soloFill}))})
 return originalStart(game,at,context)
}
function assertLoneWaiting(data){
 assert.deepEqual(data,{phase:-1,waiting:data.waiting,busy:true,humanWait:true})
 assert.ok([1,2,3].includes(data.waiting))
}
async function waitForFallback(id,began,heartbeat=false,samples=[]){
 while(now<began+80000){
  now=Math.min(now+1000,began+80000)
  if(heartbeat)await request('b','presence',{atTitle:true})
  const data=await request(id,'poll')
  if(data.phase===0){
   const start=starts.at(-1)
   assert.equal(start.people.length,1)
   assert.equal(start.people[0].queuedAt,began)
   assert.ok(start.people[0].deadline>=began+40000&&start.people[0].deadline<=began+80000)
   assert.ok(start.at>=start.people[0].deadline&&start.at-start.people[0].deadline<1000)
   const {second,third}=start.people[0].fill
   assert.ok(second>=began+1500&&second<began+10000)
   assert.ok(third>=Math.max(began+4500,second+1800)&&third<began+20000)
   for(const [at,count] of samples){
    assert.equal(count,at>=third?3:at>=second?2:1)
   }
   return
  }
  assertLoneWaiting(data)
  samples.push([now,data.waiting])
 }
 assert.fail('The queue did not start by its fallback deadline')
}
try{
 Date.now=()=>now
 // A lone player waits beyond the old cap, even when nobody else is playing.
 // Active title heartbeats neither accelerate nor postpone the fallback deadline.
 await request('b','presence',{atTitle:true})
 let began=now
 assert.equal((await request('a','join')).waiting,1)
 const samples=[[now,1]]
 for(let elapsed=1000;elapsed<40000;elapsed+=1000){
  now=began+elapsed
  await request('b','presence',{atTitle:true})
  const data=await request('a','poll')
  assertLoneWaiting(data)
  samples.push([now,data.waiting])
 }
 await waitForFallback('a',began,true,samples)
 assert.deepEqual([...new Set(samples.map(([,count])=>count))],[1,2,3])
 await request('a','leave')
 await request('b','presence',{atTitle:false})

 // A late second player must not trigger immediate backfill. The new
 // pair receives a full 20-second window even after the oldest player waited.
 await request('a','join')
 now+=20000
 assert.equal((await request('a','poll')).phase,-1)
 assert.equal((await request('b','join')).phase,-1)
 now+=groupWait[2].normal-1
 assert.equal((await request('a','poll')).phase,-1)
 assert.equal((await request('b','poll')).phase,-1)
 now++
 assert.equal((await request('a','poll')).phase,0)
 assert.equal(starts.at(-1).people.length,2)
 await request('a','leave')
 await request('b','leave')

 // A title-screen visitor keeps a pair open longer, then the third member
 // gets a fresh shorter window and the fourth starts the table at once.
 await request('c','presence',{atTitle:true})
 await request('a','join')
 await request('b','join')
 now+=groupWait[2].normal
 assert.equal((await request('a','poll')).phase,-1)
 assert.equal((await request('b','poll')).phase,-1)
 await request('d','presence',{atTitle:true})
 assert.equal((await request('c','join')).phase,-1)
 now+=groupWait[3].normal
 assert.equal((await request('a','poll')).phase,-1)
 assert.equal((await request('d','join')).phase,0)
 assert.equal(starts.at(-1).people.length,4)
 for(const id of ['a','b','c','d'])await request(id,'leave')

 // Persistent title activity cannot block a pair indefinitely.
 await request('c','presence',{atTitle:true})
 await request('a','join')
 await request('b','join')
 now+=groupWait[2].normal
 assert.equal((await request('a','poll')).phase,-1)
 assert.equal((await request('b','poll')).phase,-1)
 await request('c','presence',{atTitle:true})
 now+=groupWait[2].prospect-groupWait[2].normal-1
 assert.equal((await request('a','poll')).phase,-1)
 assert.equal((await request('b','poll')).phase,-1)
 now++
 assert.equal((await request('a','poll')).phase,0)
 assert.equal(starts.at(-1).people.length,2)
 await request('a','leave')
 await request('b','leave')
 await request('c','presence',{atTitle:false})

 // Three players wait only briefly, extended by a potential fourth.
 await request('d','presence',{atTitle:true})
 for(const id of ['a','b','c'])assert.equal((await request(id,'join')).phase,-1)
 now+=groupWait[3].normal
 assert.equal((await request('a','poll')).phase,-1)
 now+=groupWait[3].prospect-groupWait[3].normal-1
 assert.equal((await request('a','poll')).phase,-1)
 now++
 assert.equal((await request('a','poll')).phase,0)
 assert.equal(starts.at(-1).people.length,3)
 for(const id of ['a','b','c'])await request(id,'leave')
 await request('d','presence',{atTitle:false})

 // Humans in an active table's final vote are also potential returners.
 // Once they leave, a pair that has already passed its normal window starts.
 await request('a','join')
 await request('b','join')
 now+=groupWait[2].normal
 let voting=await request('a','poll')
 assert.equal(voting.phase,0)
 await request('b','poll')
 while(voting.phase<7){
  now+=voting.left
  voting=await request('a','poll')
  await request('b','poll')
 }
 assert.equal(voting.phase,7)
 await request('c','join')
 await request('d','join')
 now+=groupWait[2].normal
 assert.equal((await request('c','poll')).phase,-1)
 assert.equal((await request('d','poll')).phase,-1)
 await request('a','leave')
 assert.equal((await request('c','poll')).phase,-1)
 await request('b','leave')
 assert.equal((await request('c','poll')).phase,0)
 assert.equal(starts.at(-1).people.length,2)
 await request('c','leave')
 await request('d','leave')

 // If a second waiter cancels, the original lone deadline still applies.
 began=now
 await request('a','join')
 await request('b','join')
 await request('b','leave')
 now+=20000
 assert.equal((await request('a','poll')).phase,-1)
 await waitForFallback('a',began)
 await request('a','leave')

 // An expired second waiter cannot be used to start a table early, even if
 // the scheduler cleanup has not run yet.
 await request('a','join')
 await request('b','join')
 now+=31000
 assert.equal((await request('a','poll')).phase,-1)
 await request('b','poll',{},410)
 await request('a','leave')

 // A second linked device cannot create an additional human seat.
 // Rebinding retains the original place and deadline.
 const owner=identity(keys.a),guest=identity('c'.repeat(64))
 const {code}=nightProfiles.pairing('issueCode',owner)
 const {deviceKey}=nightProfiles.pairing('useCode',guest,code)
 assert.equal(typeof deviceKey,'string')
 began=now
 await request('a','join')
 now+=20000
 assert.equal((await request('a','poll')).phase,-1)
 await request('b','join',{profileKey:deviceKey},409)
 assert.equal((await request('b','resume',{profileKey:deviceKey})).phase,-1)
 await request('a','poll',{},410)
 await waitForFallback('b',began)
 await request('b','leave')
}finally{
 nightProfiles.audit.start=originalStart
 Date.now=realNow
}

// The random deadline is saved in the queue checkpoint, not regenerated
// on a process restart or when the token changes.
const dir=mkdtempSync(join(tmpdir(),'night-queue-deadline-'))
try{
 Date.now=()=>now
 const before=await import('./onenight-match.mjs?lone-before-restart')
 const save=before.enableNightResume(dir)
 endpoint=before.oneNight
 const began=now
 await request('a','join')
 const saved=()=>deserialize(readFileSync(join(dir,'onenight.bin'))).value.queue[0]
 const deadline=saved().soloDeadline
 const fill=saved().soloFill
 assert.ok(deadline>=began+40000&&deadline<=began+80000)
 // Restart before the first reservation; both times must survive unchanged.
 now+=1000
 assert.equal((await request('a','poll')).waiting,1)
 assert.equal(save(true),true)
 now+=1000
 const after=await import('./onenight-match.mjs?lone-after-restart')
 after.enableNightResume(dir)
 endpoint=after.oneNight
 const resumed=await request('a','resume',{token:'c'.repeat(48)})
 assertLoneWaiting(resumed)
 assert.equal(resumed.waiting,now>=fill.third?3:now>=fill.second?2:1)
 assert.equal(saved().soloDeadline,deadline)
 assert.deepEqual(saved().soloFill,fill)
 assert.equal(saved().queuedAt,began)
 await request('a','poll',{},410)
 now=fill.third
 assert.equal((await request('a','poll',{token:'c'.repeat(48)})).waiting,3)
 while(now+20000<deadline){now+=20000;assert.equal((await request('a','poll',{token:'c'.repeat(48)})).waiting,3)}
 now=deadline-1
 assert.equal((await request('a','poll',{token:'c'.repeat(48)})).waiting,3)
 now++
 assert.equal((await request('a','poll',{token:'c'.repeat(48)})).phase,0)
 await request('a','leave',{token:'c'.repeat(48)})
}finally{Date.now=realNow;rmSync(dir,{recursive:true,force:true})}
console.log('One Night matching: biased visual arrivals, group windows, human priority, expiry, rebind and restart passed')
