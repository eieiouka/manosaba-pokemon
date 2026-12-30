import assert from 'node:assert/strict'
import {mkdtempSync,readFileSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {deserialize} from 'node:v8'
import {runInNewContext} from 'node:vm'
import {soloStartTime,soloFillTimes,sparseFillTimes,waitingSlots,groupWait,nightPopulation,oneNight} from './onenight-match.mjs'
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

// Sparse lobbies stretch both arrivals using the same random sample.
// This timing is only a display effect, and cannot undo an already
// displayed arrival when title visitors connect or disconnect.
{
 const low=lo=>lo
 const head={queuedAt:clock,soloFill:soloFillTimes(clock,low)}
 assert.deepEqual(sparseFillTimes(clock,head.soloFill),{second:clock+3000,third:clock+9000})
 assert.equal(waitingSlots(head,1,clock+2999,low,true),1)
 assert.equal(waitingSlots(head,1,clock+3000,low,true),2)
 assert.equal(waitingSlots(head,1,clock+8999,low,true),2)
 assert.equal(waitingSlots(head,1,clock+9000,low,true),3)
 const changed={queuedAt:clock,soloFill:soloFillTimes(clock,low)}
 assert.equal(waitingSlots(changed,1,clock+1500,low,false),2)
 assert.equal(waitingSlots(changed,1,clock+1600,low,true),2)
 assert.equal(waitingSlots(changed,1,clock+4500,low,false),3)
 assert.equal(waitingSlots(changed,1,clock+4501,low,true),3)
 const late=sparseFillTimes(clock,soloFillTimes(clock,(lo,hi)=>hi-1))
 assert.ok(late.second<clock+20000&&late.third<clock+40000)
}
// The first 2/4 and 3/4 reservations still arrive in order. After that a
// full-looking lobby usually stays put; releases are rare and brief.
{
 const head={soloFill:soloFillTimes(clock,lo=>lo)}
 const low=lo=>lo,high=(lo,hi)=>hi-1
 assert.equal(waitingSlots(head,1,clock,low),1)
 assert.equal(waitingSlots(head,1,clock+1500,low),2)
 assert.equal(waitingSlots(head,1,clock+4500,low),3)
 const first=head.waitDisplay.nextAt
 assert.equal(first,clock+4500+15000)
 assert.equal(waitingSlots(head,1,first-1,()=>{assert.fail('Heartbeat redrew the transition')}),3)
 assert.equal(waitingSlots(head,1,first,high),3)
 const release=head.waitDisplay.nextAt
 assert.ok(release-first>=15000&&release-first<35000)
 assert.equal(waitingSlots(head,1,release,low),2)
 assert.equal(head.waitDisplay.nextAt,release+1200)
 assert.equal(waitingSlots(head,1,release+1199,low),2)
 assert.equal(waitingSlots(head,1,release+1200,low),3)
 assert.equal(waitingSlots(head,2,head.waitDisplay.nextAt,low),3)
 assert.equal(waitingSlots(head,2,head.waitDisplay.nextAt,low),2)
 assert.equal(waitingSlots(head,3,head.waitDisplay.nextAt,low),3)
 assert.equal(waitingSlots(head,4,head.waitDisplay.nextAt,low),4)
}
{
 const samples=new Set()
 let drops=0
 for(let k=0;k<100;k++){
  const head={soloFill:{second:clock-2000,third:clock}}
  const draw=(lo,hi)=>lo+Math.floor((hi-lo)*k/100)
  waitingSlots(head,1,clock,draw)
  const dwell=head.waitDisplay.nextAt-clock
  samples.add(dwell)
  assert.ok(dwell>=15000&&dwell<35000)
  const count=waitingSlots(head,1,head.waitDisplay.nextAt,draw)
  if(count===2){
   drops++
   assert.equal(waitingSlots(head,1,head.waitDisplay.nextAt,draw),3)
  }else assert.equal(count,3)
 }
 assert.ok(samples.size>90,'Reservation dwell must not be fixed')
 assert.equal(drops,10,'Only one in ten 3/4 transitions can release a seat')
}

// Test the actual browser's transition function, including an immediate
// server-side match (the first response may already be phase 0).
{
 const html=readFileSync(new URL('./onenight/index.html',import.meta.url),'utf8')
 const anim=html.slice(html.indexOf('async function animateWaitingCount('),html.indexOf('async function syncMatch('))
 for(const first of [1,2,3]){
  const changes=[],delays=[]
  let count=String(first)
  const node={isConnected:true,get textContent(){return count},set textContent(n){count=n;changes.push(+n)}}
  const s={controller:{}}
  let k=0
  const run=runInNewContext(anim+';animateWaitingCount',{
   $:()=>node,net:s,Math:{floor:Math.floor,min:Math.min,max:Math.max,random:()=>[.1,.8,.4][k++%3]},
   pause:async ms=>delays.push(ms)
  })
  assert.equal(await run(s,s.controller,4,true),true)
  assert.deepEqual(changes,[2,3].filter(n=>n>first))
  assert.equal(count,'3')
  assert.equal(delays.length,4-first)
  assert.ok(delays.every(n=>n>=180&&n<600))
  assert.ok(delays.at(-1)>=250)
  assert.equal(await run(s,s.controller,first,false),true)
  assert.equal(count,String(first))
 }
 const s={controller:{}},old=s.controller
 const node={isConnected:true,textContent:'1'}
 const run=runInNewContext(anim+';animateWaitingCount',{$:()=>node,net:s,Math,pause:async()=>{s.controller={}}})
 assert.equal(await run(s,old,3,true),false)
 assert.equal(node.textContent,'1','A cancelled poll must not continue animating')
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
   const fill=heartbeat?{second,third}:sparseFillTimes(began,{second,third})
   for(const [at,count] of samples){
    if(at<fill.third)assert.equal(count,at>=fill.second?2:1)
    else assert.ok([2,3].includes(count))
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

 // Players in ongoing tables do not accelerate a lone waiting player's
 // provisional arrivals. The same 40–80s start window still applies.
 await request('a','join')
 await request('b','join')
 now+=groupWait[2].normal
 assert.equal((await request('a','poll')).phase,0)
 assert.equal((await request('b','poll')).phase,0)
 began=now
 assert.equal((await request('c','join')).waiting,1)
 assert.equal(nightPopulation(now).total-nightPopulation(now).playing,1)
 const sparseSamples=[[now,1]]
 await waitForFallback('c',began,false,sparseSamples)
 const sparseSeen=[...new Set(sparseSamples.map(([,count])=>count))]
 // The last server poll may coincide with a very late third reservation;
 // the browser animation is separately tested to show 3/4 before entry.
 const slowThird=sparseFillTimes(began,starts.at(-1).people[0].fill).third
 assert.ok(sparseSeen.includes(1)&&sparseSeen.includes(2))
 if(starts.at(-1).at-slowThird>1000)assert.ok(sparseSeen.includes(3))
 for(const id of ['a','b','c'])await request(id,'leave')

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
 const slow=sparseFillTimes(began,fill)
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
 assert.equal(resumed.waiting,now>=slow.third?3:now>=slow.second?2:1)
 assert.equal(saved().soloDeadline,deadline)
 assert.deepEqual(saved().soloFill,fill)
 assert.equal(saved().queuedAt,began)
 await request('a','poll',{},410)
 while(now+10000<slow.third){now+=10000;assertLoneWaiting(await request('a','poll',{token:'c'.repeat(48)}))}
 now=slow.third
 assert.equal((await request('a','poll',{token:'c'.repeat(48)})).waiting,3)
 while(now+20000<deadline){now+=20000;assert.ok([2,3].includes((await request('a','poll',{token:'c'.repeat(48)})).waiting))}
 now=deadline-1
 assert.ok([2,3].includes((await request('a','poll',{token:'c'.repeat(48)})).waiting))
 now++
 assert.equal((await request('a','poll',{token:'c'.repeat(48)})).phase,0)
 await request('a','leave',{token:'c'.repeat(48)})
}finally{Date.now=realNow;rmSync(dir,{recursive:true,force:true})}
console.log('One Night matching: 40–80 second fallback, rare reservation releases, staged start, human priority, expiry, rebind and restart passed')
