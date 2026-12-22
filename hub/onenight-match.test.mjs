import assert from 'node:assert/strict'
import {advance,createGame,view,thinkTime} from './onenight-match.mjs'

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
advance(human,280000)
assert.equal(human.phase,8)
assert.deepEqual(human.history[3],[0,0,0,0])
assert.deepEqual(human.history[5][0],[7,7,7,0])
assert.deepEqual(human.history[7],[1,1,1,1])
assert.equal(thinkTime(5,false,()=>0),60000)
assert.ok(thinkTime(5,false,()=>.015)>53000)
for(const phase of [3,4]){
 assert.ok(thinkTime(phase,false,()=>.6)>=5000)
 assert.ok(thinkTime(phase,true,()=>.6)>thinkTime(phase,false,()=>.6))
 assert.ok(thinkTime(phase,true,()=>.08)<5000)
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
   else assert.ok(x.claims[0]===x.card||x.claims[0]===0) // A timed-out CO defaults to Emma.
  }
  assert.ok(x.votes.every((j,k)=>j!==k&&j>=0&&j<4))
  assert.ok(x.plans.every(([a,b],j)=>a!==b&&a!==j&&b!==j))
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
const realNow=Date.now
let now=realNow()
async function request(id,op){
 const req={method:'POST',headers:{'content-type':'application/json'},
  async *[Symbol.asyncIterator](){yield JSON.stringify({token:String(id).repeat(48),op})}}
 let data
 await oneNight(req,{writeHead(status){assert.equal(status,200);return this},end(body){data=JSON.parse(body)}})
 return data
}
try{
 Date.now=()=>now
 for(const size of [1,2,3,4]){
  for(let id=1;id<=size;id++)assert.equal((await request(id,'join')).phase,id===4?0:-1)
  if(size<4){
   now+=14999
   assert.equal((await request(1,'poll')).phase,-1)
   now+=20001
  }
  for(let id=1;id<=size;id++)assert.equal((await request(id,'poll')).phase,0)
  for(let id=1;id<=size;id++)await request(id,'leave')
 }
}finally{Date.now=realNow}
// A timed-out CO overrides even a genuine seer. Never report the private result as Emma.
for(let n=0;n<30;n++){
 const g=createGame([null,null,null,null],0)
 while(g.phase<3)advance(g,g.end)
 g.due.fill(g.end)
 advance(g,g.end)
 advance(g,g.end)
 assert.deepEqual(g.history[4],Array(4).fill('行動なし'))
}
console.log('One Night checks passed')
