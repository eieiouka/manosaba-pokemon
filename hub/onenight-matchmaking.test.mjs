import assert from 'node:assert/strict'
import {needsHumanPartner,oneNight} from './onenight-match.mjs'
import {identity,nightProfiles} from './night-profiles.mjs'

// One player can have several tokens/devices; only distinct active pids matter.
const clock=100000,head={pid:'same',last:clock,queuedAt:clock-18000}
const active={pid:'other',last:clock,game:{phase:4}}
assert.equal(needsHumanPartner([head],[head,active],clock),true)
assert.equal(needsHumanPartner([head,{pid:'second',last:clock}],[head,active],clock),false)
assert.equal(needsHumanPartner([head,{...head}],[head,{...head,game:{phase:8,end:clock}}],clock),false)
assert.equal(needsHumanPartner([head,{...head}],[head,active],clock),true)

// Current result viewers count, but expired game/result/queue sessions do not.
assert.equal(needsHumanPartner([head],[head,{...active,game:{phase:8,end:clock}}],clock),true)
assert.equal(needsHumanPartner([head],[head,{...active,last:clock-90000}],clock),true)
assert.equal(needsHumanPartner([head],[head,{...active,last:clock-90001}],clock),false)
assert.equal(needsHumanPartner([head],[head,{...active,last:clock-90001,game:{phase:8,end:clock}}],clock),false)
assert.equal(needsHumanPartner([head],[head,{pid:'other',last:clock-30001}],clock),false)

const realNow=Date.now
let now=realNow()
const keys={a:'a'.repeat(64),b:'b'.repeat(64)}
async function request(id,op,extra={},expected=200){
 const profileKey=keys[id]
 if(op==='join')assert.ok(!nightProfiles.register(identity(profileKey),'presence-'+id).error)
 const req={method:'POST',headers:{'content-type':'application/json'},async *[Symbol.asyncIterator](){
  yield JSON.stringify({profileKey,token:id.repeat(48),op,...extra})
 }}
 let body,status
 await oneNight(req,{writeHead(value){status=value;return this},end(value){body=JSON.parse(value)}})
 assert.equal(status,expected,op+' response')
 return body
}
async function reachTitleHold(){
 const began=now
 while(now-began<=11000){
  now+=250
  const data=await request('a','poll')
  assert.equal(data.phase,-1)
  if(data.titleWait){assert.equal(data.busy,true);return now}
 }
 assert.fail('The title hold never began')
}
try{
 Date.now=()=>now
 // A lone waiter stays beyond 18 s, then starts when the last other human leaves.
 await request('a','join')
 now+=11000
 assert.equal((await request('a','poll')).phase,0)
 await request('b','join')
 now+=18001
 assert.equal((await request('b','poll')).humanWait,true)
 await request('a','leave')
 assert.equal((await request('b','poll')).phase,0)
 await request('b','leave')

 // An expired opponent cannot keep a fresh waiter blocked until the next cleanup tick.
 await request('a','join')
 now+=11000
 assert.equal((await request('a','poll')).phase,0)
 await request('b','join')
 now+=90001
 assert.equal((await request('b','poll')).phase,0)
 await request('a','leave')
 await request('b','leave')

 // A live title visitor adds one 10 s window, even if heartbeats continue.
 assert.deepEqual(await request('b','presence',{atTitle:true}),{ok:true})
 assert.equal((await request('a','join')).phase,-1)
 const hold=await reachTitleHold()
 for(let step=1;step<=9;step++){
  now=hold+step*1000
  await request('b','presence',{atTitle:true})
  assert.equal((await request('a','poll')).titleWait,true)
 }
 now=hold+10000
 await request('b','presence',{atTitle:true})
 assert.equal((await request('a','poll')).phase,0)
 await request('a','leave')
 await request('b','presence',{atTitle:false})

 // Expired title presence has no effect on the normal solo start window.
 await request('b','presence',{atTitle:true})
 now+=25001
 await request('a','join')
 now+=11000
 assert.equal((await request('a','poll')).phase,0)
 await request('a','leave')

 // A linked device at the title is still the same human, not an opponent.
 const owner=identity(keys.a),guest=identity('c'.repeat(64))
 const {code}=nightProfiles.pairing('issueCode',owner)
 const {deviceKey}=nightProfiles.pairing('useCode',guest,code)
 assert.equal(typeof deviceKey,'string')
 await request('a','presence',{profileKey:deviceKey,atTitle:true})
 await request('a','join')
 now+=11000
 assert.equal((await request('a','poll')).phase,0)
 await request('a','leave')
 await request('a','presence',{profileKey:deviceKey,atTitle:false})

 // A title visitor who joins completes a human pair immediately once ready.
 await request('b','presence',{atTitle:true})
 await request('a','join')
 await reachTitleHold()
 assert.equal((await request('b','join')).phase,0)
 assert.equal((await request('a','poll')).phase,0)
 await request('a','leave')
 await request('b','leave')

 // Explicitly leaving the title also releases an already-running title hold.
 await request('b','presence',{atTitle:true})
 await request('a','join')
 await reachTitleHold()
 await request('b','presence',{atTitle:false})
 assert.equal((await request('a','poll')).phase,0)
 await request('a','leave')
}finally{Date.now=realNow}
console.log('One Night human matching and title presence checks passed')
