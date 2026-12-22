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
  assert.ok(x.votes.every((j,k)=>j!==k&&j>=0&&j<4))
  assert.ok(x.plans.every(([a,b],j)=>a!==b&&a!==j&&b!==j))
  assert.ok(x.lines.every(s=>typeof s==='string'))
  assert.deepEqual(x.votes.map(v=>(v+i)%4),g.history[7].map((v,k)=>(v+k)%4).slice(i).concat(g.history[7].map((v,k)=>(v+k)%4).slice(0,i)))
 }
}
console.log('One Night checks passed')
