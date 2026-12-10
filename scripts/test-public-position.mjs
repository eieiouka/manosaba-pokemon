import assert from 'node:assert/strict';
import {test} from 'node:test';
import {publicPosition} from '../src/public-position.js';
import {makeTeam,startSequence,resolveSequence} from '../src/battle.js';
import {cpuVariants} from '../src/cpu-core.js';
import {legalActions,rankActions} from '../src/ai.js';
import {roster} from '../src/data.js';

const p=[['ema','hiro','hanna','nanoka','sherry','coco'],['noa','miria','reia','margo','anan','meruru']];
const position=()=>startSequence(['hiro','nanoka','sherry'],['noa','miria','reia'],p).at(-1).state;

for(const side of [0,1]){
 test('only public information affects predicted opposition for side '+side,()=>{
  const s=position(),foe=1-side,seen=s.teams[foe][0];
  seen.hp=73;seen.maxHp=100;
  seen.status='sleep';seen.sleepTurns=2;seen.confusion=3;
  seen.subHp=22;seen.lastMove=2;seen.revealedMoves=[2];seen.pp[2]--;
  const v=publicPosition(s,side),known=v.teams[foe][0];
  assert.deepEqual(v.teams[side],s.teams[side]);
  assert.deepEqual(v.active[side],s.active[side]);
  assert.equal(Math.ceil(known.hp/known.maxHp*100),73);
  assert.equal(known.moves[0].name,seen.moves[2].name);
  assert.equal(known.pp[0],seen.pp[2]);
  assert.equal(known.lastMove,0);
  assert.deepEqual(known.revealedMoves,[0]);
  const other=structuredClone(s),c=other.teams[foe][0];
  const [m,pp]=[c.moves[2],c.pp[2]];
  Object.assign(c,{item:'specs',initialItem:'specs',lockedMove:0,variant:'SECRET',points:[0,32,0,0,0,32],
   nature:[100,110,100,90,100,100],stats:[199,200,201,202,203,204],
   moves:[m,...cpuVariants(c.id)[3].moves.slice(0,3)],pp:[pp,4,5,6],lastMove:0,revealedMoves:[0],
   sleepTurns:0,confusion:1,subHp:2,hp:145,maxHp:200});
  other.teams[foe]=[...makeTeam(p[foe].filter(id=>!s.teams[foe].some(x=>x.id===id)).slice(0,2)),c];
  other.active[foe]=2;
  assert.deepEqual(publicPosition(other,side),v);
  known.stages[1]++;v.teams[side][0].stages[1]++;
  assert.equal(seen.stages[1],0);
  assert.equal(s.teams[side][0].stages[1],0);
 });
}
test('observed order, locks, PP, spent items and pending switches',()=>{
 const s=position(),c=s.teams[0][0];
 c.revealedItem=c.item='band';c.lastMove=c.lockedMove=c.encoreMove=1;c.encoreTurns=2;
 c.revealedMoves=[3,1];c.pp[1]=2;c.pp[3]=0;
 s.pendingSwitch={reason:'pivot',side:1,next:1,actions:[{kind:'move',index:2},{kind:'move',index:1}]};
 const view=publicPosition(s),d=view.teams[0][0];
 assert.equal(d.item,'band');
 assert.equal(d.lockedMove,1);
 assert.equal(d.encoreMove,1);
 assert.deepEqual(d.pp.slice(0,2),[0,2]);
 assert(!view.pendingSwitch.actions);
 c.item=null;
 const spent=publicPosition(s).teams[0][0];
 assert.equal(spent.revealedItem,'band');
 assert.equal(spent.item,null);
 assert.equal(spent.lockedMove,null);
});
test('known reserves remain in the hypothesis, unseen reserves inherit team screens',()=>{
 const s=position();
 s.teams[0][2].seen=true;
 s.teams[0][2].hp=0;
 s.teams[0][2].fainted=true;
 s.teams[0].forEach(c=>c.reflect=3);
 const team=publicPosition(s).teams[0];
 assert.deepEqual(team.map(c=>c.id),['hiro','sherry','ema']);
 assert(team[1].fainted&&team[1].hp===0);
 assert(team.every(c=>c.reflect===3));
 assert(!team[2].seen);
});
test('all 78 sets remain playable through the estimator',()=>{
 for(const c of roster)for(const set of cpuVariants(c.id)){
  const s=startSequence([c.id],['ema'],null,{playerBuilds:{[c.id]:set}}).at(-1).state;
  const lead=s.teams[0][0];
  lead.revealedMoves=[2,0,1,3];lead.revealedItem=lead.item;
  const v=publicPosition(s);
  assert.deepEqual(v.teams[0][0].moves.map(m=>m.name),lead.revealedMoves.map(i=>lead.moves[i].name));
  for(const side of [0,1])assert(rankActions(v,side).length);
  const [a,b]=[0,1].map(i=>legalActions(v,i)[0]);
  assert(resolveSequence(v,a,()=>.5,{pvp:true,opponentAction:b}).length);
 }
});
