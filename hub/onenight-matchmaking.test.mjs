import assert from 'node:assert/strict'
import {mkdtempSync,readFileSync,writeFileSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {deserialize,serialize} from 'node:v8'
import {runInNewContext} from 'node:vm'
import {soloFillTimes,waitingSlots,groupWait,oneNight} from './onenight-match.mjs'
import {identity,nightProfiles} from './night-profiles.mjs'

const clock=100000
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

// Deterministic clocks and draws: initial growth, subsequent reversals,
// a rare empty-looking slot, and a real-human floor of two or three.
{
 const head={soloFill:soloFillTimes(clock,lo=>lo)}
 const low=lo=>lo
 assert.equal(waitingSlots(head,1,clock,low),1)
 assert.equal(waitingSlots(head,1,clock+1500,low),2)
 assert.equal(waitingSlots(head,1,clock+4500,low),3)
 const first=head.waitDisplay.nextAt
 let draws=0
 assert.equal(waitingSlots(head,1,first-1,()=>{draws++;return 0}),3)
 assert.equal(draws,0)
 assert.equal(waitingSlots(head,1,first,low),2)
 assert.equal(waitingSlots(head,1,first,low),2)
 assert.equal(waitingSlots(head,1,head.waitDisplay.nextAt,low),1)
 assert.equal(waitingSlots(head,1,head.waitDisplay.nextAt,low),2)
 assert.equal(waitingSlots(head,2,head.waitDisplay.nextAt-1,low),2)
 assert.equal(waitingSlots(head,2,head.waitDisplay.nextAt,low),3)
 assert.equal(waitingSlots(head,2,head.waitDisplay.nextAt,low),2)
 assert.equal(waitingSlots(head,3,head.waitDisplay.nextAt,low),3)
 assert.equal(waitingSlots(head,4,head.waitDisplay.nextAt,low),4)
}
{
 const samples=new Set()
 for(let k=0;k<100;k++){
  const head={soloFill:{second:clock-2000,third:clock}}
  const draw=(lo,hi)=>lo+Math.floor((hi-lo)*k/100)
  waitingSlots(head,1,clock,draw)
  samples.add(head.waitDisplay.nextAt-clock)
 }
 assert.ok(samples.size>90,'Reservation dwell must not be fixed')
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
 const people=game.people.filter(Boolean).map(s=>({pid:s.pid,queuedAt:s.queuedAt,fill:s.soloFill}))
 assert.ok(new Set(people.map(s=>s.pid)).size>=2,'A ranked table must start with two humans')
 starts.push({at,people})
 return originalStart(game,at,context)
}
function assertLoneWaiting(data){
 assert.deepEqual(data,{phase:-1,waiting:data.waiting,busy:true,humanWait:true})
 assert.ok([1,2,3].includes(data.waiting))
}
async function waitWithoutStarting(id,began,heartbeat=false,samples=[]){
 const initialStarts=starts.length
 while(now<began+120000){
  now=Math.min(now+1000,began+120000)
  if(heartbeat)await request('b','presence',{atTitle:true})
  const data=await request(id,'poll')
  assertLoneWaiting(data)
  samples.push([now,data.waiting])
 }
 assert.equal(starts.length,initialStarts)
}
try{
 Date.now=()=>now
 // A lone player waits beyond the old cap, even when nobody else is playing.
 // Active title heartbeats never count as a queued human.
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
 await waitWithoutStarting('a',began,true,samples)
 assert.deepEqual([...new Set(samples.map(([,count])=>count))],[1,2,3])
 assert.ok(samples.some(([,n],i)=>i>0&&n<samples[i-1][1]),'Display must not stall at 3/4')
 await request('a','leave')
 await request('b','presence',{atTitle:false})

 // A late second player must not trigger immediate backfill. The new
 // pair receives a full 20-second window even after the oldest player waited.
 await request('a','join')
 now+=20000
 assert.equal((await request('a','poll')).phase,-1)
 assert.equal((await request('b','join')).phase,-1)
 const pairCounts=new Set()
 for(let k=0;k<19;k++){
  now+=1000
  const a=await request('a','poll'),b=await request('b','poll')
  assert.equal(a.phase,-1);assert.equal(b.phase,-1)
  assert.equal(a.waiting,b.waiting);assert.ok([2,3].includes(a.waiting))
  pairCounts.add(a.waiting)
 }
 assert.deepEqual([...pairCounts].sort(),[2,3])
 now+=999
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

 // If a second waiter cancels, the remaining player waits indefinitely.
 began=now
 await request('a','join')
 await request('b','join')
 await request('b','leave')
 now+=20000
 assert.equal((await request('a','poll')).phase,-1)
 await waitWithoutStarting('a',began)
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
 // Rebinding retains the original place and cannot trigger a solo start.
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
 await waitWithoutStarting('b',began)
 await request('b','leave')
}finally{
 nightProfiles.audit.start=originalStart
 Date.now=realNow
}

// A restarted lone queue must preserve reservations but never start solo,
// even when restoring a legacy checkpoint with a solo fallback deadline.
const dir=mkdtempSync(join(tmpdir(),'night-queue-deadline-'))
try{
 Date.now=()=>now
 const before=await import('./onenight-match.mjs?lone-before-restart')
 const save=before.enableNightResume(dir)
 endpoint=before.oneNight
 const began=now
 await request('a','join')
 const saved=()=>deserialize(readFileSync(join(dir,'onenight.bin'))).value.queue[0]
 const fill=saved().soloFill
 assert.equal(saved().soloDeadline,undefined)
 // Restart before the first reservation; both times must survive unchanged.
 now+=1000
 assert.equal((await request('a','poll')).waiting,1)
 assert.equal(save(true),true)
 const legacy=deserialize(readFileSync(join(dir,'onenight.bin')))
 legacy.value.queue[0].soloDeadline=began+40000
 writeFileSync(join(dir,'onenight.bin'),serialize(legacy))
 now+=1000
 const after=await import('./onenight-match.mjs?lone-after-restart')
 after.enableNightResume(dir)
 endpoint=after.oneNight
 const resumed=await request('a','resume',{token:'c'.repeat(48)})
 assertLoneWaiting(resumed)
 assert.equal(resumed.waiting,now>=fill.third?3:now>=fill.second?2:1)
 assert.equal(saved().soloDeadline,undefined)
 assert.deepEqual(saved().soloFill,fill)
 assert.equal(saved().queuedAt,began)
 await request('a','poll',{},410)
 now=fill.third
 assert.equal((await request('a','poll',{token:'c'.repeat(48)})).waiting,3)
 while(now<began+120000){
  now=Math.min(now+10000,began+120000)
  assertLoneWaiting(await request('a','poll',{token:'c'.repeat(48)}))
 }
 assert.equal((await request('b','join')).phase,-1)
 now+=groupWait[2].normal
 assert.equal((await request('a','poll',{token:'c'.repeat(48)})).phase,0)
 assert.equal((await request('b','poll')).phase,0)
 await request('b','leave')
 await request('a','leave',{token:'c'.repeat(48)})
}finally{Date.now=realNow;rmSync(dir,{recursive:true,force:true})}
console.log('One Night matching: fluctuating visual reservations, group windows, human priority, expiry, rebind and restart passed')
