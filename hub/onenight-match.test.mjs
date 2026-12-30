import assert from 'node:assert/strict'
import {advance,createGame,view,thinkTime,groupWait,valid} from './onenight-match.mjs'

// Grave-to-wolf is code 11. Existing protocol codes, including PP=10, remain stable.
assert.equal(valid({phase:5},0,[11,7,7,1]),true)
assert.equal(valid({phase:5},0,[7,11,7,2]),true)
assert.equal(valid({phase:5},0,[7,7,11,3]),true)
assert.equal(valid({phase:5},0,[10,7,7,1]),false)
assert.equal(valid({phase:5},0,[14,7,7,0]),false)
assert.equal(valid({phase:5},0,[12,13,11,3]),true)
assert.equal(valid({phase:5},0,[12,13,7,0]),true)
assert.equal(valid({phase:5},0,[12,13,7,1]),false)
assert.equal(valid({phase:5},0,[12,13,7,2]),false)
assert.equal(valid({phase:5},0,[11,7,7,4]),false)
assert.equal(valid({phase:5},0,[9,7,7,1]),true)
assert.equal(valid({phase:5},0,[10,7,7,0]),true)
const game=createGame([{},null,null,{}],0)
game.due=[Infinity,1200,7500,Infinity]
game.answers[0]=true
advance(game,7400)
assert.equal(game.phase,0)
assert.equal(game.answers[1],true)
assert.equal(game.answers[2],null)
advance(game,7600)
assert.equal(game.phase,0)
game.answers[3]=true
advance(game,7700)
assert.equal(game.phase,1)
assert.equal(game.end,37700)
const human=createGame([{}, {}, {}, {}],0)
human.first=[2,1,3,4,0,5]
advance(human,315000)
assert.equal(human.phase,8)
assert.deepEqual(human.history[3],[2,1,3,0])
assert.deepEqual(human.history[4],human.notes.map(n=>n.card<4?n.info:'行動なし'))
const swapped=createGame([{}, {}, {}, {}],0)
swapped.first=[2,4,3,0,5,1]
while(swapped.phase<4)advance(swapped,swapped.end)
assert.deepEqual(swapped.history[3],[0,0,0,0]) // Both swaps drew wolves. The original wolf cannot see the theft.
assert.deepEqual(human.history[5][0],[7,7,7,0])
assert.deepEqual(human.history[7],[1,1,1,1])
assert.equal(thinkTime(5,false,()=>0),15000)
assert.equal(thinkTime(5,false,()=>.5),20180)
assert.equal(thinkTime(7,false,()=>0),5000)
assert.equal(thinkTime(7,false,()=>.5),11331)
// Reduce the slow tail only during predictions and votes; preserve the
// original distribution in other daytime phases and both timing bounds.
for(const phase of [4,5,5.5,6,7]){
 const min=phase===7?5000:15000
 const previous=u=>min+Math.floor((60000-min)*(-Math.log1p(-u*(1-Math.exp(-5)))/5))
 for(const roll of [.25,.5,.9,.95,.99]){
  const time=thinkTime(phase,false,()=>roll)
  if(phase===5||phase===7)assert.ok(time<previous(roll))
  else assert.equal(time,previous(roll))
 }
 assert.equal(thinkTime(phase,false,()=>0),min)
 assert.ok(thinkTime(phase,false,()=>.999999)>59990)
}
// CO retains the former timing, but each real CPU decision after CO
// has an independent randomized wait of at least 15 seconds (5 for voting),
// with a steadily decreasing probability density up to the deadline.
assert.ok(thinkTime(3,false,()=>.6)>=5000)
assert.ok(thinkTime(3,true,()=>.6)>thinkTime(3,false,()=>.6))
assert.ok(thinkTime(3,true,()=>.08)<5000)
for(const phase of [4,5,5.5,6,7]){
 const min=phase===7?5000:15000
 for(const black of [false,true]){
  const draws=Array.from({length:1000},(_,i)=>thinkTime(phase,black,()=>i/1000))
  assert.ok(draws.every(t=>t>=min&&t<60000))
  assert.equal(draws[0],min)
  assert.equal(new Set(draws).size,1000)
  assert.ok(thinkTime(phase,black,()=>.999999)>59990)
  // Evenly spaced quantiles make this distribution test deterministic.
  const bins=Array(5).fill(0)
  for(const t of draws)bins[Math.floor(5*(t-min)/(60000-min))]++
  assert.ok(bins.every((n,i)=>i===0||n<bins[i-1]))
  assert.ok(bins[0]>600) // over 60% in the earliest fifth
  assert.ok(bins[4]<15)  // under 1.5% in the last fifth
  assert.ok(draws.filter(t=>t>=50000).length<20)
 }
 assert.equal(thinkTime(phase,false,()=>.6),thinkTime(phase,true,()=>.6))
}
// The scheduler draws separate delays for every seat, and a fast human
// answer cannot force the CPU seats to reveal their reports early.
{
 const realRandom=Math.random
 let seq=0
 Math.random=()=>[.3,.1,.4,.5,.6,.7,.8,.9][seq++%8]
 try{
  const g=createGame([{},null,null,null],0)
  g.first=[0,1,2,3,4,5]
  while(g.phase<4)advance(g,g.end)
  const start=g.end-60000
  const waits=g.due.slice(1).map(t=>t-start)
  assert.ok(waits.every(t=>t>=15000&&t<60000))
  assert.equal(new Set(waits).size,3)
  g.answers[0]='行動なし'
  advance(g,start+14999)
  assert.equal(g.phase,4)
  assert.deepEqual(g.answers.slice(1),[null,null,null])
  advance(g,Math.min(...g.due.slice(1)))
  assert.equal(g.phase,4)
  assert.equal(g.answers.slice(1).filter(a=>a!==null).length,1)
 }finally{Math.random=realRandom}
}
for(let n=0;n<1000;n++){
 const g=createGame([null,null,null,null],0)
 while(g.phase<8){
  const x=view(g,0,g.end)
  assert.ok(!x.first&&!x.final&&!x.votes&&!x.people&&!x.due)
  if(g.phase<=3)assert.ok(!x.claims)
  if(g.phase<=4)assert.ok(!x.lines)
  advance(g,g.end)
 }
 for(let i=0;i<4;i++){
  const x=view(g,i,g.end)
  assert.equal(new Set(x.final).size,6)
  assert.equal(x.card,x.first[0])
  if(x.card===2||x.card===3){
   if(x.note.card>=4)assert.ok([0,1,2].includes(x.claims[0]))
   else assert.equal(x.claims[0],x.card)
  }
  assert.ok(x.votes.every((j,k)=>j!==k&&j>=0&&j<4))
  assert.ok(x.plans.every(([a,b],j)=>a!==b&&b!==j&&(a!==j||x.guesses[j].values[b]===10)))
  assert.ok(x.lines.every(s=>typeof s==='string'))
  x.claims.forEach((id,j)=>{
   if(id===0)assert.equal(x.lines[j],'行動なし')
   if(id===1)assert.match(x.lines[j],/^(?:You|[ABC]|墓地)は(?!.*ココ)(?:エマ|ミリア|シェリー|ナノカ|ヒロ)(?:と(?:エマ|ミリア|シェリー|ナノカ|ヒロ))?$/)
   if(id===2||id===3)assert.doesNotMatch(x.lines[j],/交換して(ナノカ|ヒロ)になった/)
  })
  assert.deepEqual(x.votes.map(v=>(v+i)%4),g.history[7].map((v,k)=>(v+k)%4).slice(i).concat(g.history[7].map((v,k)=>(v+k)%4).slice(0,i)))
 }
}

// The seer saw a wolf at A before B stole A's card and lied about the result.
const observation=OneNightAI.infer(0,1,'Aはヒロ',[1,0,2,3],
 ['Aはヒロ','行動なし','Aと交換してエマになった','墓地と交換してエマになった'])
assert.ok(observation.risk[2]>observation.risk[1])
assert.equal(OneNightAI.decide(0,observation).star,2)
const knownWhite=OneNightAI.infer(0,2,'Cと交換してヒロになった',[2,0,3,0],
 ['Cと交換してエマになった','行動なし','墓地と交換してココになった','行動なし'])
assert.equal(knownWhite.risk[0],1)
assert.equal(knownWhite.risk[3],0)

// Exercise the lobby through the same endpoint as the browser, without sleeping.
const {oneNight}=await import('./onenight-match.mjs')
assert.deepEqual(groupWait,{2:{normal:20000,prospect:35000},3:{normal:5000,prospect:12000}})
const realNow=Date.now
let now=realNow()
import {nightProfiles,identity} from './night-profiles.mjs'
async function request(id,op,seat=id,extra={},expected=200){
 const profileKey=String(id).repeat(64)
 if(op==='join')nightProfiles.register(identity(profileKey),'test'+id)
 const req={method:'POST',headers:{'content-type':'application/json'},
  async *[Symbol.asyncIterator](){yield JSON.stringify({profileKey,token:String(seat).repeat(48),op,...extra})}}
 let data
 await oneNight(req,{writeHead(status){assert.equal(status,expected);return this},end(body){data=JSON.parse(body)}})
 return data
}
try{
 Date.now=()=>now
 for(const size of [1,2,3,4]){
  for(let id=1;id<=size;id++)assert.equal((await request(id,'join')).phase,id===4?0:-1)
  if(size<4){
   assert.equal((await request(1,'poll')).waiting,size)
   let last=size,elapsed=0
   const visibleCounts=new Set([size])
   const maxWait=size===1?80000:groupWait[size].prospect
   while(elapsed<maxWait){
    now+=250
    elapsed+=250
    const state=await request(1,'poll')
    for(let i=2;i<=size&&state.phase===-1;i++)await request(i,'poll')
    if(state.phase===0){assert.ok(elapsed>=(size===1?40000:groupWait[size].normal));break}
    assert.ok(state.waiting>=size&&state.waiting<=3)
    assert.ok(Math.abs(state.waiting-last)<=1)
    last=state.waiting
    visibleCounts.add(last)
   }
   if(size===3)assert.equal(last,3)
   else assert.ok(last>=Math.max(size,2)&&last<=3)
   if(size===1)assert.ok(visibleCounts.has(1)&&visibleCounts.has(2)) // browser animation completes the last seat if the start and third reservation coincide
  }
  for(let id=1;id<=size;id++)assert.equal((await request(id,'poll')).phase,0)
  for(let id=1;id<=size;id++)await request(id,'leave')
 }
 // Staged seats cannot hold humans out of the next table.
 await request(1,'join')
 now+=7250
 assert.ok([1,2,3].includes((await request(1,'poll')).waiting))
 for(const id of [2,3])assert.equal((await request(id,'join')).phase,-1)
 assert.equal((await request(4,'join')).phase,0)
 // A second complete table starts right away during another game.
 for(const id of [5,6,7])assert.equal((await request(id,'join')).busy,true)
 assert.equal((await request(8,'join')).phase,0)
 for(const id of [5,6,7,8])assert.equal((await request(id,'poll')).phase,0)
 assert.equal((await request(9,'join')).busy,true)
 now+=17999
 assert.equal((await request(9,'poll')).phase,-1)
 now++
 assert.equal((await request(9,'poll')).phase,-1)
 assert.equal((await request(9,'poll')).humanWait,true)
 // A late second human is given a fresh group wait (not an immediate start).
 assert.equal((await request('a','join')).phase,-1)
 assert.equal((await request(9,'poll')).phase,-1)
 now+=groupWait[2].normal-1
 assert.equal((await request(9,'poll')).phase,-1)
 await request('a','poll')
 now++
 assert.equal((await request(9,'poll')).phase,0)
 assert.equal((await request('a','poll')).phase,0)
 for(const id of [1,2,3,4,5,6,7,8,9,'a'])await request(id,'leave')
 // Two humans in the previous table, one waiting. Keep both CPU seats replaceable.
 await request(1,'join')
 await request(2,'join')
 now+=groupWait[2].normal
 let state=await request(1,'poll')
 while(state.phase<7){
  now+=state.left
  state=await request(1,'poll')
 }
 assert.equal(state.phase,7)
 now+=state.left-12000
 await request(3,'join')
 now+=10000
 const soloState=await request(3,'poll')
 assert.ok([1,2,3].includes(soloState.waiting)&&soloState.humanWait&&soloState.busy)
 now+=2000
 assert.equal((await request(1,'poll')).phase,8)
 await request(2,'poll')
 for(let k=0;k<3;k++){
  now+=1000
  await request(2,'review')
  const soloState=await request(3,'poll')
  assert.ok([1,2,3].includes(soloState.waiting)&&soloState.humanWait&&soloState.busy)
 }
 await request(1,'join',4)
 now+=1000
 assert.equal((await request(3,'poll')).busy,true)
 assert.equal((await request(2,'join',5)).waiting,3)
 // Three returning humans get the same short window for a fourth human.
 now+=groupWait[3].normal-1
 assert.equal((await request(3,'poll')).phase,-1)
 now++
 for(const id of [3,4,5])assert.equal((await request(id,'poll')).phase,0)
 for(const id of [3,4,5])await request(id,'leave')
 // A lone rematch waits for the same 40–80-second fallback.
 await request(1,'join')
 await request(2,'join')
 now+=groupWait[2].normal
 let gameState=await request(1,'poll')
 while(gameState.phase<8){
  now+=gameState.left
  gameState=await request(1,'poll')
 }
 await request(2,'poll')
 const loneStart=now
 assert.equal((await request(1,'join',4)).waiting,1)
 now+=2300
 const initial=await request(4,'poll')
 assert.ok([1,2].includes(initial.waiting)&&initial.humanWait)
 now+=2900
 const next=await request(4,'poll')
 assert.ok(next.waiting>=1&&next.waiting<=3&&next.humanWait)
 now+=5700
 assert.equal((await request(4,'poll')).phase,-1)
 await request(2,'leave')
 now+=7000
 assert.equal((await request(4,'poll')).phase,-1)
 while(now-loneStart<80000){
  now=Math.min(loneStart+80000,now+1000)
  if((await request(4,'poll')).phase===0){assert.ok(now-loneStart>=40000);break}
 }
 assert.equal((await request(4,'poll')).phase,0)
 await request(4,'leave')
 // A missing tab token must not create another seat, forfeit, or reset a locked answer.
 await request(1,'resume',5,{},410)
 await request(1,'join')
 assert.equal((await request(1,'resume',5)).waiting,1)
 await request(1,'leave',1,{},410)
 for(const id of [2,3,4])await request(id,'join')
 const before=await request(1,'answer',5,{phase:0,value:true})
 assert.equal(before.locked,true)
 await request(2,'resume',5,{},403)
 await request(1,'join',6,{},409)
 const restored=await request(1,'join',6,{resume:true})
 assert.deepEqual(restored,before)
 await request(1,'leave',5,{},410)
 assert.deepEqual(await request(1,'poll',6),before)
 for(const id of [2,3,4])await request(id,'answer',id,{phase:0,value:true})
 assert.equal((await request(1,'poll',6)).phase,1)
 await request(1,'leave',6)
 await request(1,'resume',7,{},410)
 for(const id of [2,3,4])await request(id,'leave')
 // PP is public only after predictions lock. Only the same target can be repeated.
 const ids=[1,2,3,4]
 for(const id of ids)await request(id,'join')
 const answer=(id,phase,value,status)=>request(id,'answer',id,{phase,value},status)
 for(let t=0;t<3;t++){
  now+=20000
  for(const id of ids)await request(id,'poll')
 }
 assert.equal((await request(1,'poll')).left,15000)
 now+=11000
 assert.equal((await request(1,'poll')).left,4000)
 for(const wolf of [4,5])await answer(1,3,wolf,400)
 for(const id of ids)await answer(id,3,id-1)
 now+=60000
 assert.equal((await request(1,'poll')).canPP,true)
 await answer(1,5,[10,10,7,1],400)
 await answer(1,5,[10,7,7,1],400)
 await answer(1,5,[14,7,7,0],400)
 await answer(1,5,[12,7,7,1],400)
 await answer(1,5,[13,7,7,1],400)
 await answer(1,5,[10,7,7,0])
 assert.equal((await request(2,'poll')).guesses,undefined)
 await answer(2,5,[11,12,13,1])
 for(const id of [3,4])await answer(id,5,[7,7,7,0])
 const graveGuess=await request(2,'poll')
 assert.deepEqual(graveGuess.guesses[0].values,[7,11,12,13])
 assert.equal(graveGuess.guesses[0].star,1)
 await answer(1,6,[0,2],400)
 await answer(2,6,[0,1],400)
 await answer(1,6,[0,1])
 for(const id of [2,3,4])await answer(id,6,[1,2])
 const targetsSeen=[]
 for(const id of ids){
  const d=await request(id,'poll')
  assert.equal(d.phase,7)
  const actor=d.guesses.findIndex(g=>g.values.includes(10))
  const target=(actor+1)%4
  assert.equal(d.guesses[actor].values[target],10)
  assert.deepEqual(d.plans[actor],[actor,target])
  targetsSeen.push(target)
 }
 assert.deepEqual(targetsSeen.sort(),[0,1,2,3])
 for(const id of ids)await request(id,'leave')
 // All tentative targets are public. Early picks are private until everyone locks.
 for(const id of ids)await request(id,'join')
 for(let t=0;t<5;t++){
  now+=(await request(1,"poll")).left
  for(const id of ids)await request(id,'poll')
 }
 assert.equal((await request(1,'poll')).multiPP,true)
 await answer(1,5,[10,10,6,3])
 await answer(2,5,[10,10,10,0])
 await answer(3,5,[7,10,7,0])
 const waiting=await answer(4,5,[7,7,7,0])
 assert.equal(waiting.phase,5.5)
 assert.equal(waiting.left,60000)
 assert.equal(waiting.locked,true)
 assert.deepEqual(waiting.guesses.map(a=>a.values.filter(x=>x===10).length).sort(),[0,1,2,3])
 await answer(1,5.5,3,400)
 await answer(1,5.5,0,400)
 const early=await answer(1,5.5,2)
 assert.equal(early.ownAnswer,2)
 assert.equal((await request(1,'poll')).ownAnswer,2)
 assert.deepEqual((await request(2,'poll')).guesses.map(a=>a.values.filter(x=>x===10).length).sort(),[0,1,2,3])
 now+=59999
 assert.equal((await request(2,'poll')).phase,5.5)
 now++
 const done=await request(1,'poll')
 assert.equal(done.phase,6)
 assert.equal(done.left,60000)
 assert.deepEqual(done.guesses[0],{values:[7,7,10,6],star:3})
 assert.deepEqual(done.guesses.map(a=>a.values.filter(x=>x===10).length).sort(),[0,1,1,1])
 await answer(1,6,[0,1],400)
 await answer(1,6,[0,2])
 for(const id of [2,3,4])await answer(id,6,[1,2])
 for(const id of ids)await answer(id,7,1)
 assert.equal((await request(1,'poll')).phase,8)
 for(const id of ids)await request(id,'leave')
}finally{Date.now=realNow}
// Timed-out claims use the observed alignment and never reveal a wolf's private result.
for(let n=0;n<30;n++){
 const g=createGame([null,null,null,null],0)
 while(g.phase<3)advance(g,g.end)
 g.due.fill(g.end)
 advance(g,g.end)
 advance(g,g.end)
 assert.deepEqual(g.history[3],g.notes.map((n,i)=>n.card<4?g.first[i]:0))
 assert.deepEqual(g.history[4],g.notes.map(n=>n.card<4?n.info:'行動なし'))
}
// Each of four seats has three direct and three delegated choices.
const resolve=OneNightAI.resolveVotes
for(let code=0;code<6**4;code++){
 const choices=Array.from({length:4},(_,i)=>1+Math.floor(code/6**i)%6)
 const targets=choices.map((v,i)=>(i+1+(v-1)%3)%4)
 const follow=choices.map(v=>v>3)
 for(const draw of [a=>a[0],a=>a.at(-1)]){
  const votes=resolve(targets,follow,draw)
  for(const [i,j] of targets.entries()){
   assert.ok([0,1,2,3].includes(votes[i])&&votes[i]!==i)
   if(!follow[i])assert.equal(votes[i],j)
   else if(follow[j]&&targets[j]===i)assert.equal(votes[i],votes[j])
   if(follow[i]&&!follow.every(Boolean)){
    if(votes[j]===i)assert.equal(follow[votes[i]],false)
    else assert.equal(votes[i],votes[j])
   }
  }
 }
}
for(const target of [2,3]){
 const pick=pool=>{assert.deepEqual(pool,[2,3]);return target}
 assert.deepEqual(resolve([1,0,1,2],[true,true,false,false],pick),[target,target,1,2])
 assert.deepEqual(resolve([1,2,0,2],[true,true,false,false],pick),[target,0,0,2])
}
const delegated=createGame([{}, {}, {}, {}],0)
while(delegated.phase<7)advance(delegated,delegated.end)
assert.equal(view(delegated,0,delegated.end-1).canDelegate,true)
delegated.answers=[4,6,2,1]
advance(delegated,delegated.end-1)
assert.equal(delegated.phase,8)
const result=view(delegated,0,delegated.end)
assert.deepEqual(result.delegates,[1,0,null,null])
assert.equal(result.votes[0],result.votes[1])
assert.ok([2,3].includes(result.votes[0]))
for(let i=0;i<4;i++){
 const d=view(delegated,i,delegated.end+50)
 for(let j=0;j<4;j++){
  assert.equal((d.votes[j]+i)%4,result.votes[(i+j)%4])
  assert.equal(d.delegates[j]===null?null:(d.delegates[j]+i)%4,result.delegates[(i+j)%4])
 }
}
for(const target of [2,3]){
 const votes=resolve([1,0,0,2],[true,true,true,false],pool=>{
  if(pool.length===1){assert.deepEqual(pool,[3]);return 3}
  assert.deepEqual(pool,[2,3]);return target
 })
 assert.deepEqual(votes,[target,target,3,2])
}
// A thief only considers PP after seeing a wolf and strong evidence of a partner.
for(const [card,prob,expectPP] of [[5,.5,true],[4,.32,false],[0,.98,false]]){
 const g=createGame([null,{}, {}, {}],0)
 g.first=[2,card,1,3,card===5?0:5,card===4?0:4]
 advance(g,g.end)
 g.answers=[1,-1,2,4]
 advance(g,g.end-1)
 while(g.phase<5)advance(g,g.end)
 g.beliefs=[{risk:[card>=4?1:0,0,prob,.35],prob:Array.from({length:4},()=>Array(6).fill(0)),cover:[0,0,0,0],stolen:[0,0,0,0]}]
 g.due[0]=0
 g.answers=[null,[7,7,7,0],[7,6,7,2],[7,7,7,0]]
 advance(g,g.end-1)
 assert.equal(g.phase,expectPP?5.5:6)
 if(expectPP){
  assert.deepEqual(g.history[5][0],[10,7,10,0])
  const narrowStart=g.end-60000
  assert.ok(g.due[0]>=narrowStart+15000&&g.due[0]<g.end)
  advance(g,narrowStart+14999)
  assert.equal(g.phase,5.5)
  assert.equal(g.answers[0],null)
  advance(g,g.due[0])
  assert.equal(g.phase,6)
  assert.deepEqual(g.history[5][0],[10,7,7,0])
  g.due[0]=0
  advance(g,g.end-1)
  assert.deepEqual(g.answers[0],[0,1])
 }
}
// With an identifiable partner the thief can go straight to one PP target.
// The original wolf can follow the call against their former partner.
{
 const g=createGame([null,{},null,{}],0)
 g.first=[2,4,5,0,1,3]
 advance(g,g.end)
 g.answers=[1,-1,-1,-1]
 advance(g,g.end-1)
 while(g.phase<5)advance(g,g.end)
 g.beliefs=[{risk:[1,0,.95,.02],cover:[0,0,0,0]},null,{risk:[1,.02,.1,.88]}]
 g.due[0]=0
 g.answers=[null,[7,7,7,0],[7,7,7,0],[7,7,7,0]]
 advance(g,g.end-1)
 assert.equal(g.phase,6)
 assert.deepEqual(g.history[5][0],[10,7,7,0])
 g.answers=[null,[1,2],null,[1,2]]
 g.due.fill(0)
 advance(g,g.end-1)
 assert.deepEqual(g.history[6][2],[2,3])
 g.due.fill(0)
 advance(g,g.end-1)
 assert.equal(g.answers[0],1)
 assert.equal(g.answers[2],3)
}
console.log('One Night checks passed')

