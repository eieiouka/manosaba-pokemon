import assert from 'node:assert/strict';
import {cpuCoreIds,cpuCoreBuilds,cpuCoreParty} from '../src/cpu-core.js';
import {startSequence,rankedStat,damage,hitLimit} from '../src/battle.js';
import {roster} from '../src/data.js';
import {learnableMoves} from '../src/build-loadout.js';
import {legalActions,transition,seededRandom,chooseReserve} from '../src/ai.js';
import {corePlan,coreCocoActions} from '../src/core-strategy.js';
import {fastLearnedCpu} from '../src/league-cpu.js';
const position=id=>startSequence([id,'hiro','ema'].map((x,i)=>i&&x===id?'hanna':x),cpuCoreIds,null,{cpuBuilds:cpuCoreBuilds}).at(-1).state;
const plan=s=>corePlan(s,[s],legalActions(s,1),true)?.[0];
for(let i=0;i<20;i++){const p=cpuCoreParty(seededRandom(Math.imul(i,0x9e3779b9)>>>0)),ids=p.map(c=>c.id);assert.equal(new Set(ids).size,6);assert(cpuCoreIds.every(id=>ids.includes(id)));}
let s=position('sherry');const [c,n,k]=s.teams[1];assert.deepEqual([c.id,n.id,k.id],cpuCoreIds);assert.equal(c.stats[5],157);assert.equal(n.item,'sitrus');assert.equal(n.stats[2],147);assert.equal(k.item,'vest');assert.equal(rankedStat(k,4),222);
assert.deepEqual(n.moves.map(m=>m.name),['えきたいそうさ','クイックターン','あくび','まもる']);assert.deepEqual(k.moves.map(m=>m.name),['アイアンヘッド','かげぬい','インファイト','バレットパンチ']);
assert.equal(fastLearnedCpu(s,{recommendations:true,proofBudget:0})[0].index,1);c.hp=Math.floor(c.maxHp*.79);assert.equal(plan(s).detail.reason,'sherryGuard');
const fast=position('hanna');const fc=fast.teams[1][0];assert.equal(fastLearnedCpu(fast,{recommendations:true,proofBudget:0})[0].index,0);fc.lastMove=0;fc.clairvoyanceTurn=1;fc.protectStreak=1;fast.turn=2;fc.stages[5]=2;assert.equal(plan(fast).detail.reason,'fastSub');
// A slower actual spread does not establish a speed advantage against the
// opponent's possible maximum speed. Only a guaranteed guard is free here.
const probe=position('meruru');const pc=probe.teams[1][0];probe.teams[0][0].stats[5]=1;assert.equal(plan(probe).detail.reason,'speedProbe');
pc.lastMove=0;pc.clairvoyanceTurn=1;pc.protectStreak=1;probe.turn=2;probe.teams[0][0].stats[5]=180;
const allowed=s=>coreCocoActions(s,[s],legalActions(s,1));
assert.equal(plan(probe).kind,'switch');assert.equal(plan(probe).index,2);assert(allowed(probe).every(x=>x.kind==='switch'));
// +2 evasion is not enough by itself, +3 is an independent stay condition.
pc.evasionStage=2;assert(allowed(probe).every(x=>x.kind==='switch'));
pc.evasionStage=3;assert(allowed(probe).every(x=>x.kind==='move'));
assert(fastLearnedCpu(probe,{recommendations:true,proofBudget:0,budget:10,maxRounds:1}).every(x=>x.kind==='move'));pc.evasionStage=0;
// Condition 5: a faster status-free foe whose biggest hit still leaves HP
// for Substitute; the exact 1/4 HP boundary is insufficient.
const tank=position('hanna');const tc=tank.teams[1][0],th=tank.teams[0][0];
Object.assign(tc,{lastMove:0,clairvoyanceTurn:1,protectStreak:1});tank.turn=2;tc.stages[2]=2;th.stages[1]=-2;
const maxHit=Math.max(...learnableMoves(roster.find(x=>x.id==='hanna')).filter(m=>m.category!=='status'&&!m.sucker&&!m.snore).map(m=>damage(th,tc,m,100,false,false,tank)*hitLimit(tank,m)));
tc.hp=maxHit+Math.floor(tc.maxHp/4)+1;assert(tc.hp<=tc.maxHp);assert.equal(plan(tank).detail.reason,'tankSub');assert(allowed(tank).every(x=>x.kind==='move'));
assert.equal(fastLearnedCpu(tank,{recommendations:true,proofBudget:0})[0].detail.reason,'tankSub');
tc.hp--;assert(allowed(tank).every(x=>x.kind==='switch'));
// Even if Meruru has not revealed a freeze move, the species can learn one.
const hiddenStatus=position('meruru');const hc=hiddenStatus.teams[1][0],hm=hiddenStatus.teams[0][0];
Object.assign(hc,{lastMove:0,clairvoyanceTurn:1,protectStreak:1});hiddenStatus.turn=2;hm.stages[1]=-6;hm.stages[3]=-6;hm.moves=[hm.moves.find(m=>m.name==='こおりのつぶて')];hm.pp=[16];
assert(allowed(hiddenStatus).every(x=>x.kind==='switch'));
pc.subHp=30;assert(allowed(probe).every(x=>x.kind==='move'));pc.subHp=0;
for(const back of probe.teams[1].slice(1))back.hp=1;
assert.equal(plan(probe).detail.reason,'lastResort');assert(allowed(probe).every(x=>x.kind==='move'));
assert.equal(fastLearnedCpu(probe,{recommendations:true,proofBudget:0})[0].detail.reason,'lastResort');
// Actual engine Yawn -> Protect -> Sleep -> slow pivot into Coco.
s=position('sherry');s.active[1]=1;for(const x of s.teams[0].slice(1)){x.hp=0;x.seen=true;x.fainted=true;}
assert.equal(plan(s).detail.reason,'yawn');let next=transition(s,{kind:'move',index:3},{kind:'move',index:2},()=>.5);assert.equal(next.teams[0][0].drowsy,1);assert.equal(plan(next).detail.reason,'waitSleep');
next=transition(next,{kind:'move',index:3},{kind:'move',index:3},()=>.5);assert.equal(next.teams[0][0].status,'sleep');assert.equal(plan(next).detail.reason,'sleepPivot');next=transition(next,{kind:'move',index:3},{kind:'move',index:1},()=>.5);assert.equal(next.teams[1][next.active[1]].id,'coco');
const sub=position('sherry');sub.active[1]=1;sub.teams[0][0].subHp=35;assert.equal(plan(sub).detail.reason,'breakSub');
const iced=position('meruru');iced.active[1]=1;assert.equal(plan(iced).detail.reason,'meruruBack');assert.equal(plan(iced).index,2);assert(damage(iced.teams[1][2],iced.teams[0][0],iced.teams[1][2].moves[0],85,false,false,iced)>=iced.teams[0][0].hp);
const dead=position('hanna');dead.active[1]=1;dead.teams[1][1].hp=0;Object.assign(dead.teams[0][0],{status:'sleep',sleepTurns:2});assert.equal(chooseReserve(dead,1,[0,2],{freeEntry:true}),0);
const sacrifice=position('hanna');sacrifice.active[1]=1;sacrifice.teams[1][1].hp=1;sacrifice.teams[0][0].drowsy=1;
const after=transition(sacrifice,{kind:'move',index:0},{kind:'move',index:0},()=>.5);assert.equal(after.teams[1][1].hp,0);assert.equal(after.teams[0][0].status,'sleep');assert.equal(after.teams[1][after.active[1]].id,'coco');
console.log('Fixed core builds, random preview, speed plan, Yawn loop, safe pivot and Meruru counter passed.');
