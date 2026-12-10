import assert from 'node:assert/strict';
import {cpuCoreIds as currentIds,cpuCoreBuilds as currentBuilds,cpuCoreParty,chooseCoreTeam,coreMoveOptions} from '../src/cpu-core.js';
import {startSequence,rankedStat,damage,hitLimit,publicSpeedOrder,damageRange} from '../src/battle.js';
import {roster} from '../src/data.js';
import {learnableMoves} from '../src/build-loadout.js';
import {legalActions,transition,seededRandom,chooseReserve,policyActions,quickAction} from '../src/ai.js';
import {corePlan,coreCocoActions} from '../src/core-strategy.js';
import {fastLearnedCpu} from '../src/league-cpu.js';
// Regression fixtures for the old core keep its original stats and ordering.
const liveIds=['anan','nanoka','coco'],liveBuilds={...currentBuilds,noa:{...currentBuilds.noa,types:['water'],item:'sitrus',moves:[roster.find(c=>c.id==='noa').moves.find(m=>m.liquidControl),...coreMoveOptions.noa.slice(0,3)]},nanoka:{...currentBuilds.nanoka,points:[32,2,0,0,32,0],nature:[100,100,100,90,110,100],item:'vest',moves:[coreMoveOptions.nanoka[0],currentBuilds.nanoka.moves[1],coreMoveOptions.nanoka[1],currentBuilds.nanoka.moves[3]]}};
const cpuCoreIds=['coco','noa','nanoka'],cpuCoreBuilds={...liveBuilds,noa:{...liveBuilds.noa,points:[32,0,32,0,2,0],nature:[100,100,110,100,100,90],ivs:undefined},nanoka:{...liveBuilds.nanoka,moves:[...liveBuilds.nanoka.moves.slice(0,3),coreMoveOptions.nanoka[2]]}};
const position=id=>startSequence([id,'hiro','ema'].map((x,i)=>i&&x===id?'hanna':x),cpuCoreIds,null,{cpuBuilds:cpuCoreBuilds}).at(-1).state;
const plan=s=>corePlan(s,[s],legalActions(s,1),true)?.[0];
const observe=(s,first)=>{s.speedObservation={signature:JSON.stringify([!!s.trickRoom,...s.teams.map((t,i)=>{const c=t[s.active[i]];return [c.id,c.stages[5],c.revealedItem==='scarf'];})]),first}};
for(let i=0;i<20;i++){const p=cpuCoreParty(seededRandom(Math.imul(i,0x9e3779b9)>>>0)),ids=p.map(c=>c.id);assert.equal(new Set(ids).size,6);assert(ids.every(id=>roster.some(c=>c.id===id)));assert.equal(new Set(p.map(c=>c.item)).size,6);}
// The player preview (not their hidden selection) determines the third CPU
// member. Both candidate receivers must be present in the CPU preview.
for(const threats of [[],['hiro'],['meruru'],['hiro','meruru'],['coco'],['hiro','coco'],['coco','meruru']]){
 const own=[...threats,'ema','sherry','hanna','margo','reia','nanoka'].slice(0,6),other=cpuCoreParty(seededRandom(15)).map(c=>c.id);
 const ids=chooseCoreTeam(own),expected=threats.includes('meruru')||threats.includes('coco')?'nanoka':'noa';
 assert.deepEqual(ids,['coco','anan',expected]);assert(ids.every(id=>other.includes(id)));
 assert.deepEqual(chooseCoreTeam(own.map(id=>roster.find(c=>c.id===id))),ids);
 for(const selection of [own.slice(0,3),own.slice(-3)]){const state=startSequence(selection,ids,[own,other],{cpuBuilds:currentBuilds}).at(-1).state;assert.deepEqual(state.teams[1].map(c=>c.id),ids);assert.equal(state.teams[1][state.active[1]].id,'coco');}
}
let s=position('sherry');const [c,n,k]=s.teams[1];assert.deepEqual([c.id,n.id,k.id],cpuCoreIds);assert.equal(c.stats[5],157);assert.equal(n.item,'sitrus');assert.equal(n.stats[2],147);assert.equal(k.item,'vest');assert.equal(rankedStat(k,4),222);
assert.deepEqual(n.moves.map(m=>m.name),['えきたいそうさ','クイックターン','あくび','まもる']);assert.deepEqual(k.moves.map(m=>m.name),['アイアンヘッド','かげぬい','インファイト','バレットパンチ']);
const openingSherry=fastLearnedCpu(s,{recommendations:true,proofBudget:0});assert.equal(openingSherry.length,2);assert.equal(openingSherry.find(x=>x.index===0).detail.probability,.5);c.hp=Math.floor(c.maxHp*.79);assert.equal(plan(s).detail.reason,'sherryGuard');
const fast=position('hanna');const fc=fast.teams[1][0];assert.equal(fastLearnedCpu(fast,{recommendations:true,proofBudget:0})[0].detail.reason,'speedProbe');fc.lastMove=0;fc.clairvoyanceTurn=1;fc.protectStreak=1;fast.turn=2;fc.stages[5]=2;assert.equal(plan(fast).detail.reason,'fastSub');
// Unknown speed does not justify an exposed Substitute: the scout rule
// only applies with an existing doll, regardless of the species.
const probe=position('meruru');const pc=probe.teams[1][0];assert.equal(fastLearnedCpu(probe,{recommendations:true,proofBudget:0})[0].detail.reason,'speedProbe');probe.teams[0][0].stats[5]=1;assert.equal(plan(probe).detail.reason,'speedProbe');
const meruruOpening=position('meruru');const afterProbe=transition(meruruOpening,{kind:'move',index:0},{kind:'move',index:0},()=>.5);assert.equal(afterProbe.teams[1][0].stages[5],0);assert.equal(fastLearnedCpu(afterProbe,{recommendations:true,proofBudget:0})[0].kind,'switch');
const uncertain=position('hiro');assert.equal(publicSpeedOrder(uncertain,1),'unknown');assert.equal(plan(uncertain).detail.reason,'speedProbe');
uncertain.teams[1][0].subHp=42;assert.equal(plan(uncertain).detail.reason,'subGuard');Object.assign(uncertain.teams[1][0],{lastMove:0,clairvoyanceTurn:1,protectStreak:1});uncertain.turn=2;assert.equal(plan(uncertain).detail.reason,'scoutSub');
pc.lastMove=0;pc.clairvoyanceTurn=1;pc.protectStreak=1;probe.turn=2;probe.teams[0][0].stats[5]=180;observe(probe,0);
const allowed=s=>coreCocoActions(s,[s],legalActions(s,1));
assert.equal(plan(probe).kind,'switch');assert.equal(plan(probe).index,2);assert(allowed(probe).every(x=>x.kind==='switch'));
// +2 evasion is not enough by itself, +3 is an independent stay condition.
pc.evasionStage=2;assert(allowed(probe).every(x=>x.kind==='switch'));
pc.evasionStage=3;assert(allowed(probe).every(x=>x.kind==='move'));
assert(fastLearnedCpu(probe,{recommendations:true,proofBudget:0,budget:10,maxRounds:1}).every(x=>x.kind==='move'));pc.evasionStage=0;
// Condition 5: a faster status-free foe whose biggest hit still leaves HP
// for Substitute; the exact 1/4 HP boundary is insufficient.
const tank=position('hanna');const tc=tank.teams[1][0],th=tank.teams[0][0];
Object.assign(tc,{lastMove:0,clairvoyanceTurn:1,protectStreak:1});tank.turn=2;tc.stages[2]=2;th.stages[1]=-2;observe(tank,0);
const maxHit=Math.max(...learnableMoves(roster.find(x=>x.id==='hanna')).filter(m=>m.category!=='status'&&!m.sucker&&!m.snore).map(m=>damage(th,tc,m,100,false,false,tank)*hitLimit(tank,m)));
tc.hp=maxHit+Math.floor(tc.maxHp/4)+1;assert(tc.hp<=tc.maxHp);assert.equal(plan(tank).detail.reason,'tankSub');assert(allowed(tank).every(x=>x.kind==='move'));
assert.equal(fastLearnedCpu(tank,{recommendations:true,proofBudget:0})[0].detail.reason,'tankSub');
tc.hp--;assert(allowed(tank).every(x=>x.kind==='switch'));
// Even if Meruru has not revealed a freeze move, the species can learn one.
const hiddenStatus=position('meruru');const hc=hiddenStatus.teams[1][0],hm=hiddenStatus.teams[0][0];
Object.assign(hc,{lastMove:0,clairvoyanceTurn:1,protectStreak:1});hiddenStatus.turn=2;hm.stages[1]=-6;hm.stages[3]=-6;hm.moves=[hm.moves.find(m=>m.name==='こおりのつぶて')];hm.pp=[16];observe(hiddenStatus,0);
assert(allowed(hiddenStatus).every(x=>x.kind==='switch'));
pc.subHp=30;assert(allowed(probe).every(x=>x.kind==='move'));pc.subHp=0;
for(const back of probe.teams[1].slice(1))back.hp=1;
assert.equal(plan(probe).detail.reason,'lastResortSub');assert(allowed(probe).every(x=>x.kind==='move'));
assert.equal(fastLearnedCpu(probe,{recommendations:true,proofBudget:0})[0].detail.reason,'lastResortSub');
pc.lastMove=1;probe.turn=3;assert.equal(plan(probe).detail.reason,'speedProbe');
// First substitute is deterministic; subsequent replacement attempts mix in
// Clairvoyance with increasing probability, including actual sampled play.
const cycle=position('margo'),cc=cycle.teams[1][0];cycle.teams[0].forEach(x=>x.seen=true);
const rec=s=>fastLearnedCpu(s,{recommendations:true,proofBudget:0,budget:5,maxRounds:1});
// Lead Coco mixes the first Clairvoyance against Sherry 50/50, but makes
// sure it has applied the mark by the second turn whenever possible.
const sherryLead=startSequence(['sherry','hiro','ema'],chooseCoreTeam(['sherry','hiro','ema']),null,{cpuBuilds:currentBuilds}).at(-1).state;
sherryLead.teams[0].forEach(c=>c.seen=true);assert.equal(rec(sherryLead)[0].detail.reason,'sherryBack');assert.equal(rec(sherryLead)[0].index,1);sherryLead.teams[1][1].hp=0;assert.equal(rec(sherryLead).find(x=>x.index===0).detail.probability,.5);assert.equal(fastLearnedCpu(sherryLead,{rng:()=>0,proofBudget:0}).index,0);assert.equal(fastLearnedCpu(sherryLead,{rng:()=>.99,proofBudget:0}).index,1);
const afterSherryGuard=transition(sherryLead,{kind:'move',index:0},{kind:'move',index:0},()=>.5);assert.equal(rec(afterSherryGuard)[0].index,1);
const afterSherrySub=transition(sherryLead,{kind:'move',index:0},{kind:'move',index:1},()=>.5);assert.equal(rec(afterSherrySub)[0].index,0);
const sherryPP=structuredClone(sherryLead),sa=sherryPP.teams[1][0],sd=sherryPP.teams[0][0];Object.assign(sa,{subHp:42,evasionStage:6,stages:[0,3,3,3,3,3]});sd.clairvoyant=true;
assert(damage(sa,sd,sa.moves[2],85,false,false,sherryPP)<sd.maxHp*.7);assert.equal(rec(sherryPP)[0].detail.reason,'sherryReplace');
const noMach=structuredClone(sherryPP);noMach.teams[0][0].pp[3]=0;assert.equal(rec(noMach)[0].detail.reason,'sherryReplace');assert(!allowed(noMach).some(x=>x.index===3));
const lowHpSherry=structuredClone(sherryPP);lowHpSherry.teams[1][0].hp=30;assert.notEqual(rec(lowHpSherry)[0].index,3);assert(!allowed(lowHpSherry).some(x=>x.index===3));
const outOfSub=structuredClone(sherryPP);outOfSub.teams[1][0].pp[1]=0;assert.notEqual(rec(outOfSub)[0].index,3);assert(!allowed(outOfSub).some(x=>x.index===3));
sa.stages=[0,4,4,4,4,4];assert(damage(sa,sd,sa.moves[2],85,false,false,sherryPP)<sd.maxHp*.7);assert((damage(sa,sd,sa.moves[2],92,false,false,sherryPP)+damage(sa,sd,sa.moves[2],93,false,false,sherryPP))/2>=sd.maxHp*.7);assert.equal(rec(sherryPP)[0].detail.reason,'sherryAttack');
sa.stages=[0,0,0,0,0,0];sd.hp=1;assert.equal(rec(sherryPP)[0].index,2);
// Coco mirror: alternate Clairvoyance and Power Trip, retry immediately
// if Clairvoyance blocked Power Trip rather than spending a turn on Taunt.
const mirror=startSequence(['coco','anan','ema'],cpuCoreIds,null,{cpuBuilds:cpuCoreBuilds}).at(-1).state;
mirror.teams[0].forEach(x=>x.seen=true);mirror.teams[1][0].stages[5]=2;
assert.equal(rec(mirror)[0].detail.reason,'mirrorMark');
const marked=transition(mirror,{kind:'move',index:0},{kind:'move',index:0},()=>.5);const ma=marked.teams[1][0],md=marked.teams[0][0];
assert(ma.clairvoyant&&md.clairvoyant);ma.stages=[0,0,0,0,0,2];md.subHp=42;
assert(damage(ma,md,ma.moves[2],85,false,false,marked)<Math.ceil(md.maxHp*.7));assert(!allowed(marked).some(x=>x.kind==='move'&&[1,3].includes(x.index)));assert.equal(rec(marked)[0].detail.reason,'mirrorPress');
ma.stages=[0,1,1,0,0,2];assert(damage(ma,md,ma.moves[2],85,false,false,marked)>=Math.ceil(md.maxHp*.7));
assert.equal(rec(marked)[0].detail.reason,'mirrorPress');
const killable=structuredClone(marked);killable.teams[0][0].hp=100;assert.equal(rec(killable)[0].detail.reason,'mirrorPress');
const blocked=transition(marked,{kind:'move',index:0},{kind:'move',index:2},()=>.1);assert.equal(blocked.teams[1][0].lastClairvoyanceBlockedTurn,marked.turn);assert.equal(rec(blocked)[0].detail.reason,'mirrorRetry');
const normalHit=structuredClone(marked);normalHit.teams[1][0].stages=[0,0,0,0,0,2];const pressed=transition(normalHit,{kind:'move',index:1},{kind:'move',index:2},()=>.1);assert(pressed.teams[0][0].hp<md.hp);assert.equal(pressed.teams[0][0].subHp,42);assert.equal(rec(pressed)[0].detail.reason,'mirrorGuard');
if(pressed.teams[0][0].hp>0)assert([0,2].includes(rec(pressed)[0].index));
const cappedMirror=position('coco');cappedMirror.teams[1][0].evasionStage=6;assert.equal(rec(cappedMirror)[0].detail.reason,'mirrorMark');
// Direct Nanoka counter when available; otherwise direct Coco mirror.
for(const receiver of ['noa','nanoka']){
 const entry=startSequence(['coco','hiro','ema'],['anan',receiver,'coco'],null,{cpuBuilds:currentBuilds}).at(-1).state;
 entry.active[1]=0;const target=receiver==='nanoka'?1:2;assert.deepEqual([rec(entry)[0].kind,rec(entry)[0].index,rec(entry)[0].detail.reason],['switch',target,receiver==='nanoka'?'nanokaCocoBack':'mirrorSwitch']);
 entry.active[1]=1;if(receiver==='noa')assert.equal(rec(entry)[0].index,2);else assert.equal(rec(entry)[0].detail.reason,'nanokaDanceGuard');
 entry.teams[1][0].hp=0;assert.equal(chooseReserve(entry,1,[1,2],{freeEntry:true}),target);
 entry.active[1]=2;assert.equal(rec(entry)[0].kind,'move');assert.equal(rec(entry)[0].index,0);
}
const slowMirror=structuredClone(mirror);slowMirror.teams[1][0].stages[5]=-2;slowMirror.teams[1][0].taunted=2;assert.equal(rec(slowMirror)[0].index,2);
// Dice Nanoka: exploit a possible guard turn, and count bullets spent on
// the Substitute before deciding whether an attack can take out Coco.
const nanoCoco=startSequence(['coco','hiro','ema'],chooseCoreTeam(['coco','hiro','ema']),null,{cpuBuilds:currentBuilds}).at(-1).state;nanoCoco.active[1]=2;
const nc=nanoCoco.teams[1][2],oc=nanoCoco.teams[0][0];assert.equal(nc.item,'dice');assert.deepEqual(nc.moves.map(m=>m.name),['シルバーバレット','かげぬい','つるぎのまい','しんそく']);assert.equal(nc.stats[5],177);oc.subHp=42;
assert.equal(rec(nanoCoco)[0].detail.reason,'nanokaDanceGuard');const danced=transition(nanoCoco,{kind:'move',index:0},{kind:'move',index:2},()=>.1);assert.equal(danced.teams[1][2].stages[1],2);assert.equal(rec(danced)[0].detail.reason,'nanokaSilver');
const fired=transition(danced,{kind:'move',index:2},{kind:'move',index:0},()=>.1);assert.equal(fired.teams[0][0].hp,0);
oc.clairvoyanceTurn=1;oc.protectStreak=1;nanoCoco.turn=2;assert.equal(rec(nanoCoco)[0].detail.reason,'nanokaDance');
nc.stages[1]=2;oc.stages[2]=6;assert.equal(rec(nanoCoco)[0].detail.reason,'nanokaDance');
nc.stages[1]=6;oc.clairvoyanceTurn=0;assert.equal(rec(nanoCoco)[0].detail.reason,'nanokaSilver');
// A speed boost covering every possible reserve permits Clairvoyance even
// before the first substitute. A revealed faster Scarf reserve still calls
// for the doll, and the existing +6 PP conservation remains intact.
const boosted=position('margo'),bc=boosted.teams[1][0];bc.stages[5]=1;
assert.equal(rec(boosted)[0].detail.reason,'boostedGuard');
Object.assign(bc,{lastMove:0,clairvoyanceTurn:1,protectStreak:1});boosted.turn=2;assert.equal(rec(boosted)[0].detail.reason,'fastSub');
bc.protectStreak=0;bc.evasionStage=6;assert.equal(rec(boosted)[0].detail.reason,'fastSub');
const scarfThreat=startSequence(['margo','hanna','ema'],cpuCoreIds,null,{cpuBuilds:cpuCoreBuilds}).at(-1).state;
scarfThreat.teams[0].forEach(x=>x.seen=true);scarfThreat.teams[0][1].revealedItem='scarf';scarfThreat.teams[1][0].stages[5]=1;
assert.equal(rec(scarfThreat)[0].detail.reason,'fastSub');scarfThreat.teams[1][0].stages[5]=2;assert.equal(rec(scarfThreat)[0].detail.reason,'boostedGuard');
// Existing doll can be replaced after a faster hit breaks it. The real
// battle engine records the equal-priority turn and keeps the new doll.
const replace=position('hanna'),rc=replace.teams[1][0];Object.assign(rc,{subHp:42,lastMove:0,clairvoyanceTurn:1,protectStreak:1});replace.turn=2;
assert.equal(publicSpeedOrder(replace,1),'unknown');assert.equal(rec(replace)[0].detail.reason,'scoutSub');
assert.equal(damageRange(replace,rc,replace.teams[0][0],rc.moves[1]).label,'変化');
const renewed=transition(replace,{kind:'move',index:0},{kind:'move',index:1},()=>.5);assert.equal(renewed.teams[1][0].subHp,42);assert.equal(publicSpeedOrder(renewed,1),'slower');assert.equal(rec(renewed)[0].detail.reason,'subGuard');
const guarded=transition(renewed,{kind:'move',index:0},{kind:'move',index:0},()=>.5);assert.equal(rec(guarded)[0].detail.reason,'replaceSub');
// An observed faster Coco does not waste another Substitute on a surviving doll.
const quicker=position('hanna');quicker.teams[0][0].stats[5]=140;quicker.teams[1][0].subHp=42;
const observed=transition(quicker,{kind:'move',index:3},{kind:'move',index:1},()=>.5);assert.equal(publicSpeedOrder(observed,1),'faster');assert(!allowed(observed).some(x=>x.kind==='move'&&x.index===1));
// Speed-rank changes invalidate the observation rather than reading hidden S.
observed.teams[1][0].stages[5]--;assert.equal(publicSpeedOrder(observed,1),'slower');
const otherOrder=transition(observed,{kind:'move',index:3},{kind:'move',index:1},()=>.5);assert.equal(publicSpeedOrder(otherOrder,1),'slower');
otherOrder.teams[1][0].stages[5]++;assert.equal(publicSpeedOrder(otherOrder,1),'faster');assert(!allowed(otherOrder).some(x=>x.kind==='move'&&x.index===1));
// Sherry is the specific exception to the normal no-redundant-doll rule:
// even a slower Sherry can break it before Coco via Mach Punch.
const sherryDoll=position('sherry'),doll=sherryDoll.teams[1][0];Object.assign(doll,{subHp:20,evasionStage:6});
assert.equal(publicSpeedOrder(sherryDoll,1),'faster');assert(damage(sherryDoll.teams[0][0],doll,sherryDoll.teams[0][0].moves[3],100,false,false,sherryDoll)>=doll.subHp);assert(allowed(sherryDoll).some(x=>x.kind==='move'&&x.index===1));assert.equal(rec(sherryDoll)[0].index,1);
const renewedSherry=transition(sherryDoll,{kind:'move',index:3},rec(sherryDoll)[0],()=>.1);assert.equal(renewedSherry.teams[1][0].subHp,42);
// A previously observed lead remains valid when only Coco gains another
// speed rank, even if its current speed does not exceed the foe's max.
const priorRank=position('hanna'),prc=priorRank.teams[1][0],prh=priorRank.teams[0][0];prc.stages[5]=3;prh.stages[5]=3;prh.stats[5]=140;prc.subHp=42;observe(priorRank,1);prc.stages[5]=4;
assert.equal(publicSpeedOrder(priorRank,1),'faster');assert(!allowed(priorRank).some(x=>x.kind==='move'&&x.index===1));assert.notEqual(rec(priorRank)[0].index,1);
// Protection and other priority actions do not establish normal speed order.
const priorityObservation=position('coco');const guardedOrder=transition(priorityObservation,{kind:'move',index:0},{kind:'move',index:0},()=>.5);assert(!guardedOrder.speedObservation);assert.equal(Object.keys(guardedOrder.speedObservations??{}).length,0);
// A confirmed slower order remains true when only the foe's speed rises.
const monotonic=position('hiro');monotonic.teams[0][0].stats[5]=160;monotonic.teams[0][0].stages[1]=-6;monotonic.teams[1][0].subHp=42;
const slowSeen=transition(monotonic,{kind:'move',index:0},{kind:'move',index:1},()=>.5);assert.equal(publicSpeedOrder(slowSeen,1),'slower');
slowSeen.teams[0][0].stages[5]++;assert.equal(publicSpeedOrder(slowSeen,1),'slower');
// Reversed order under exactly the same ranks identifies a speed tie, not
// an unobserved matchup that needs another scouting Substitute.
const tied=position('hanna');tied.teams[0][0].stats[5]=tied.teams[1][0].stats[5];tied.teams[1][0].subHp=42;
const forceOrder=r=>{let first=true;return ()=>{if(first){first=false;return r;}return .5;}};
const tieA=transition(tied,{kind:'move',index:3},{kind:'move',index:1},forceOrder(.1));
const tieB=transition(tieA,{kind:'move',index:3},{kind:'move',index:1},forceOrder(.9));assert.equal(publicSpeedOrder(tieB,1),'tie');
assert.equal(rec(cycle)[0].index,1);
for(const [attempts,p] of [[1,.4],[2,.6],[3,.75],[4,.85]]){
 cc.substituteAttempts=attempts;const rows=rec(cycle);assert.equal(rows.length,2);assert.equal(rows.find(x=>x.index===0).detail.probability,p);
 assert.equal(fastLearnedCpu(cycle,{rng:()=>0,proofBudget:0}).index,0);assert.equal(fastLearnedCpu(cycle,{rng:()=>.999,proofBudget:0}).index,1);
}
cc.subHp=35;assert.equal(rec(cycle)[0].detail.reason,'subGuard');cc.evasionStage=6;assert.equal(rec(cycle)[0].detail.reason,'sweep');assert(!allowed(cycle).some(x=>x.kind==='move'&&x.index===0));
cc.subHp=0;cc.hp=30;assert.equal(rec(cycle)[0].detail.reason,'healGuard');
// Engine records use of Substitute even when it is broken, and resets the
// attempt counter when Coco leaves the field.
const counter=position('sherry');const played=transition(counter,{kind:'move',index:1},{kind:'move',index:1},()=>.5);assert.equal(played.teams[1][0].substituteAttempts,1);
const switched=transition(played,{kind:'move',index:3},{kind:'switch',index:1},()=>.5);assert.equal(switched.teams[1][0].substituteAttempts,0);
// The attacker must break a fresh HB Anan AFTER the incoming -1 rank drop.
const stall=startSequence(['sherry','anan','ema'],cpuCoreIds,[['sherry','anan','ema','hiro','hanna','reia'],cpuCoreIds],{cpuBuilds:cpuCoreBuilds}).at(-1).state;
const sc=stall.teams[1][0];stall.teams[0].forEach(x=>x.seen=true);stall.teams[0][0].pp[3]=0;Object.assign(sc,{evasionStage:6,subHp:30,stages:[0,0,0,0,0,0]});
assert(!allowed(stall).some(x=>x.kind==='move'&&[0,2,3].includes(x.index)));assert.equal(rec(stall)[0].detail.reason,'sherryReplace');
sc.stages=[0,4,0,0,0,0];assert(damage(sc,stall.teams[0][1],sc.moves[2],85,false,false,stall)>=stall.teams[0][1].maxHp);assert.equal(rec(stall)[0].detail.reason,'sherryReplace');
sc.stages=[0,6,6,6,6,6];assert.equal(rec(stall)[0].detail.reason,'ananBreak');
sc.stages=[0,0,0,0,0,0];stall.teams[0][1].hp=0;assert.equal(rec(stall)[0].detail.reason,'sherryReplace');
// Never use hidden selection information: an unseen Anan in the six-member
// preview counts even if the actual three selected by the player omit it.
const unknown=position('sherry');unknown.preview=[['sherry','anan','ema','hiro','hanna','reia'],cpuCoreIds];unknown.teams[0][0].pp[3]=0;Object.assign(unknown.teams[1][0],{evasionStage:6,subHp:30});assert.equal(rec(unknown)[0].detail.reason,'sherryReplace');
const normalWait=startSequence(['hiro','anan','ema'],['coco','anan','noa'],null,{cpuBuilds:currentBuilds}).at(-1).state;normalWait.teams[0].forEach(c=>c.seen=true);Object.assign(normalWait.teams[1][0],{subHp:42,evasionStage:6,stages:[0,0,0,0,0,2]});assert.equal(rec(normalWait)[0].detail.reason,'ananWait');assert.equal(rec(normalWait)[0].index,3);
// A certain current KO no longer waits for all six evasion boosts.
const nowKO=position('ema');nowKO.teams[0].forEach(c=>c.seen=true);nowKO.teams[0][0].hp=1;nowKO.teams[1][0].stages[5]=2;
assert.equal(rec(nowKO)[0].detail.reason,'cocoKO');assert.equal(rec(nowKO)[0].index,2);
nowKO.teams[0][0].subHp=30;assert.notEqual(rec(nowKO)[0].detail.reason,'cocoKO');
// A full-health foe may conceal a Focus Sash. Do not take the early KO
// shortcut even when the minimum damage exceeds its entire HP bar.
const full=position('ema'),fullC=full.teams[1][0],fullD=full.teams[0][0];full.teams[0].forEach(c=>c.seen=true);
fullC.stages=[0,6,2,2,2,2];assert(damage(fullC,fullD,fullC.moves[2],85,false,false,full)>=fullD.maxHp);
assert.notEqual(rec(full)[0].detail.reason,'cocoKO');assert(allowed(full).some(x=>x.index===0));
const fullLast=structuredClone(full);fullLast.teams[0].slice(1).forEach(c=>{c.hp=0;c.fainted=true;});assert.notEqual(rec(fullLast)[0].detail.method,'finish');
fullD.hp--;assert.equal(rec(full)[0].detail.reason,'cocoKO');
// With a doll already in place and Clairvoyance unavailable this turn,
// prefer damage over Taunt against attackers, but stop defensive foes.
const pressure=id=>{const p=position(id),a=p.teams[1][0];p.teams[0].forEach(c=>c.seen=true);Object.assign(a,{subHp:40,stages:[0,1,1,0,0,2],lastMove:0,clairvoyanceTurn:1,protectStreak:1});p.turn=2;return p;};
const offense=pressure('hiro'),oa=offense.teams[1][0],od=offense.teams[0][0];oa.stages[1]=4;assert(damage(oa,od,oa.moves[2],85,false,false,offense)>=od.maxHp*.3);
assert(!allowed(offense).some(x=>x.index===3));assert.equal(rec(offense)[0].index,2);
// A possible Anan reserve must not override a guaranteed KO against Reia.
// Use the live core and a six-member preview, including hidden Anan.
const reiaKO=startSequence(['reia','anan','ema'],liveIds,[['reia','anan','ema','hiro','hanna','noa'],liveIds],{cpuBuilds:liveBuilds}).at(-1).state;
reiaKO.active[1]=2;const ra=reiaKO.teams[1][2],rd=reiaKO.teams[0][0];rd.hp=1;ra.stages[5]=2;ra.evasionStage=3;
for(const subHp of [0,40]){ra.subHp=subHp;assert.equal(rec(reiaKO)[0].detail.reason,'cocoKO');assert.equal(rec(reiaKO)[0].index,2);assert.equal(fastLearnedCpu(reiaKO,{proofBudget:0}).index,2);}
reiaKO.teams[0][1].seen=true;assert.equal(rec(reiaKO)[0].detail.reason,'cocoKO');
const reiaDefeated=transition(reiaKO,{kind:'move',index:0},fastLearnedCpu(reiaKO,{proofBudget:0}),()=>.5);assert.equal(reiaDefeated.teams[0][0].hp,0);
// At capped evasion, even nonlethal damage against Reia is more useful
// than wasting Taunt; this also covers imperfect accuracy from Moody.
ra.evasionStage=6;ra.accuracyStage=-1;assert.equal(rec(reiaKO)[0].index,2);
rd.hp=rd.maxHp;assert(!allowed(reiaKO).some(x=>x.index===3));assert.equal(rec(reiaKO)[0].index,2);assert.notEqual(rec(reiaKO)[0].detail.reason,'cocoKO');
for(const id of ['noa','anan']){
 const wall=pressure(id),own=wall.teams[1][0];assert.equal(rec(wall)[0].detail.reason,'cocoTaunt');assert.equal(rec(wall)[0].index,3);
 own.subHp=0;assert(!allowed(wall).some(x=>x.index===3));assert.equal(rec(wall)[0].index,1);assert.equal(fastLearnedCpu(wall,{proofBudget:0}).index,1);
 own.subHp=40;wall.teams[0][0].taunted=2;assert(!allowed(wall).some(x=>x.index===3));
 // Fresh entry, before any boosts or protection: a known slower wall is
 // a chance to establish the doll, not an unprotected Taunt turn.
 const opening=position(id);assert.equal(rec(opening)[0].index,1);
}
// Actual engine Yawn -> Yawn -> Yawn: pressure each switch until the opposing
// three are public. Then use a seeded 1/3 Flip Turn lure if a slow reserve exists.
const loop=position('sherry');loop.active[1]=1;
const yawn={kind:'move',index:2},pivot={kind:'move',index:1};
let y=transition(loop,{kind:'move',index:3},yawn,()=>.5);
assert.equal(rec(y)[0].detail.reason,'yawnSwitch');assert.equal(rec(y)[0].detail.probability,1);
y=transition(y,{kind:'switch',index:1},yawn,()=>.5);assert.equal(y.teams[0][1].drowsy,1);assert.equal(rec(y)[0].detail.reason,'yawnSwitch');assert.equal(rec(y)[0].detail.probability,1);
y=transition(y,{kind:'switch',index:2},yawn,()=>.5);assert(y.teams[0].every(c=>c.seen));assert.equal(y.teams[0][2].drowsy,1);
const mixed=rec(y);assert.equal(mixed.length,2);assert.equal(mixed.find(x=>x.index===1).detail.probability,1/3);assert.equal(mixed.find(x=>x.index===2).detail.probability,1-1/3);
assert.equal(fastLearnedCpu(y,{rng:()=>0,proofBudget:0}).index,1);assert.equal(fastLearnedCpu(y,{rng:()=>.99,proofBudget:0}).index,2);
const slowLure=transition(y,{kind:'switch',index:0},pivot,()=>.5);assert.equal(slowLure.teams[1][slowLure.active[1]].id,'coco');
const fastLure=transition(y,{kind:'switch',index:1},pivot,()=>.5);assert.equal(fastLure.teams[1][fastLure.active[1]].id,'nanoka');
const stays=transition(y,{kind:'move',index:1},yawn,()=>.5);assert.equal(stays.teams[0][2].status,'sleep');assert.equal(rec(stays)[0].detail.reason,'sleepPivot');
// The opponent stays with Drowsy: after its action, even a faster foe can
// be pivoted on and Coco can make a free Substitute during its sleep turn.
const sleepy=position('hanna');sleepy.active[1]=1;sleepy.teams[0][0].drowsy=1;
const entered=transition(sleepy,{kind:'move',index:3},pivot,()=>.5);assert.equal(entered.teams[1][entered.active[1]].id,'coco');assert.equal(entered.teams[0][0].status,'sleep');
entered.teams[1][0].stages[5]=-2;assert.equal(publicSpeedOrder(entered,1),'slower');assert.equal(rec(entered)[0].detail.reason,'sleepSub');
const fastOnly=startSequence(['sherry','hanna','nanoka'],cpuCoreIds,null,{cpuBuilds:cpuCoreBuilds}).at(-1).state;
fastOnly.active[1]=1;fastOnly.teams[0].forEach(c=>c.seen=true);fastOnly.teams[0][0].drowsy=1;
assert.equal(rec(fastOnly)[0].detail.reason,'yawnSwitch');assert.equal(rec(fastOnly)[0].detail.probability,1);
// Actual engine Yawn -> Protect -> Sleep -> slow pivot into Coco when the
// opponent has no living reserves.
s=position('sherry');s.active[1]=1;for(const x of s.teams[0].slice(1)){x.hp=0;x.seen=true;x.fainted=true;}
assert.equal(plan(s).detail.reason,'yawn');let next=transition(s,{kind:'move',index:3},{kind:'move',index:2},()=>.5);assert.equal(next.teams[0][0].drowsy,1);assert.equal(plan(next).detail.reason,'waitSleep');
next=transition(next,{kind:'move',index:3},{kind:'move',index:3},()=>.5);assert.equal(next.teams[0][0].status,'sleep');assert.equal(plan(next).detail.reason,'sleepPivot');next=transition(next,{kind:'move',index:3},{kind:'move',index:1},()=>.5);assert.equal(next.teams[1][next.active[1]].id,'coco');
const sub=position('sherry');sub.active[1]=1;sub.teams[0][0].subHp=35;assert.equal(plan(sub).detail.reason,'breakSub');
const iced=position('meruru');iced.active[1]=1;assert.equal(plan(iced).detail.reason,'meruruBack');assert.equal(plan(iced).index,2);assert(damage(iced.teams[1][2],iced.teams[0][0],iced.teams[1][2].moves[0],85,false,false,iced)>=iced.teams[0][0].hp);
const dead=position('hanna');dead.active[1]=1;dead.teams[1][1].hp=0;Object.assign(dead.teams[0][0],{status:'sleep',sleepTurns:2});assert.equal(chooseReserve(dead,1,[0,2],{freeEntry:true}),0);
const sacrifice=position('hanna');sacrifice.active[1]=1;sacrifice.teams[1][1].hp=1;sacrifice.teams[0][0].drowsy=1;
const after=transition(sacrifice,{kind:'move',index:0},{kind:'move',index:0},()=>.5);assert.equal(after.teams[1][1].hp,0);assert.equal(after.teams[0][0].status,'sleep');assert.equal(after.teams[1][after.active[1]].id,'coco');
// When the win condition is gone, the ordinary search and its rollout both
// stop the Yawn/Protect loop, but retain damaging pivots and valid switches.
const noCoco=position('sherry');noCoco.active[1]=1;noCoco.teams[1][0].hp=0;
for(const drowsy of [0,1]){noCoco.teams[0][0].drowsy=drowsy;
 const candidates=policyActions(noCoco,1);assert(candidates.some(x=>x.kind==='switch'&&x.index===2));assert(candidates.every(x=>x.kind==='switch'||x.index===0||x.index===1));
 assert(rec(noCoco).every(x=>x.kind==='switch'||x.index===0||x.index===1));
 const q=quickAction(noCoco,1);assert(q.kind==='switch'||q.index===0||q.index===1);
}
noCoco.teams[1][2].hp=0;assert(rec(noCoco).every(x=>x.kind==='move'&&[0,1].includes(x.index)));
noCoco.teams[1][1].pp[1]=0;assert.equal(rec(noCoco)[0].index,0);
// Live core: Anan leads, AV Nanoka takes special attacks, Coco is the win condition.
const live=id=>startSequence([id,'hiro','ema'].map((x,i)=>i&&x===id?'hanna':x),liveIds,null,{cpuBuilds:liveBuilds}).at(-1).state;
const liveHanna=live('hanna');assert.deepEqual(liveIds,['anan','nanoka','coco']);assert.equal(liveHanna.teams[1][liveHanna.active[1]].id,'anan');
const [la,ln,lc]=liveHanna.teams[1];assert.deepEqual(la.moves.map(m=>m.name),['どくどく','あくび','なまける','あやつりにんぎょう']);assert.equal(la.item,'helmet');assert.equal(la.stats[2],148);assert.equal(ln.item,'vest');assert.equal(rankedStat(ln,4),222);assert.deepEqual(ln.moves.map(m=>m.name),['アイアンヘッド','かげぬい','インファイト','しんそく']);
assert.equal(rec(liveHanna)[0].detail.reason,'ananToxic');liveHanna.active[1]=1;assert.equal(rec(liveHanna)[0].detail.reason,'nanokaSave');assert.equal(rec(liveHanna)[0].index,0);
liveHanna.active[1]=2;const ifNoSpeed=transition(liveHanna,{kind:'move',index:0},{kind:'move',index:0},()=>.5);assert.equal(rec(ifNoSpeed)[0].kind,'switch');assert.equal(rec(ifNoSpeed)[0].index,0);
for(const immune of ['anan','nanoka','reia'])assert.equal(rec(live(immune))[0].detail.reason,'ananYawn');
const sleepAnan=live('nanoka');Object.assign(sleepAnan.teams[0][0],{status:'sleep',sleepTurns:2});assert.equal(rec(sleepAnan)[0].detail.reason,'ananSleep');assert.equal(rec(sleepAnan)[0].index,2);
const catchSwitch=live('nanoka');catchSwitch.teams[0].forEach(c=>c.seen=true);catchSwitch.teams[0][0].drowsy=1;assert(rec(catchSwitch).some(x=>x.detail.reason==='ananPoisonSwitch'&&x.detail.probability===1/3));
const endAnan=live('hanna');endAnan.teams[1][2].hp=0;assert.equal(rec(endAnan)[0].detail.reason,'ananToxic');endAnan.teams[0][0].status='toxic';endAnan.teams[1][0].hp=130;assert.equal(rec(endAnan)[0].detail.reason,'ananHeal');
// Save recovery PP when poison is ticking and a fast foe only deals ~30%.
const conserve=live('hanna'),ca=conserve.teams[1][0],cd=conserve.teams[0][0];conserve.teams[1][1].hp=0;cd.moves=[{...cd.moves.find(m=>m.category==='physical'),power:60}];cd.pp=[16];cd.status='toxic';
while(damage(cd,ca,cd.moves[0],100,false,false,conserve)<ca.maxHp*.28)cd.stats[1]++;
assert(damage(cd,ca,cd.moves[0],100,false,false,conserve)<ca.maxHp*.35);assert.notEqual(rec(conserve)[0].detail.reason,'ananHeal');ca.hp=Math.floor(ca.maxHp*.65);assert.equal(rec(conserve)[0].detail.reason,'ananHeal');
ca.hp=ca.maxHp;cd.status=null;while(damage(cd,ca,cd.moves[0],100,false,false,conserve)<ca.maxHp*.55)cd.stats[1]++;
assert.equal(rec(conserve)[0].detail.reason,'ananYawn');conserve.teams[1][2].hp=0;assert(!policyActions(conserve,1).some(x=>x.kind==='move'&&x.index===1));assert.notEqual(rec(conserve)[0].detail.reason,'ananYawn');
for(const immune of ['nanoka','reia']){const end=live(immune);end.teams[1][2].hp=0;assert(!policyActions(end,1).some(x=>x.kind==='move'&&x.index===1));assert(!(rec(end)[0].kind==='move'&&rec(end)[0].index===1));}
const ananMirror=live('anan');ananMirror.teams[0].forEach(c=>c.seen=true);assert.equal(rec(ananMirror)[0].detail.reason,'ananYawn');ananMirror.teams[0][0].drowsy=1;assert.equal(rec(ananMirror)[0].detail.reason,'ananPoisonSwitch');assert.equal(rec(ananMirror)[0].index,0);
Object.assign(ananMirror.teams[0][0],{status:'sleep',sleepTurns:2,drowsy:0});assert.deepEqual([rec(ananMirror)[0].kind,rec(ananMirror)[0].index],['switch',2]);
const sleepingSherry=live('sherry');Object.assign(sleepingSherry.teams[0][0],{status:'sleep',sleepTurns:2});assert.equal(rec(sleepingSherry)[0].index,2);assert.equal(rec(sleepingSherry)[0].detail.reason,'ananSleep');
const sleepingCoco=startSequence(['coco','hiro','ema'],['anan','nanoka','coco'],null,{cpuBuilds:currentBuilds}).at(-1).state;Object.assign(sleepingCoco.teams[0][0],{status:'sleep',sleepTurns:2});assert.equal(rec(sleepingCoco)[0].detail.reason,'ananSleep');assert.equal(rec(sleepingCoco)[0].index,2);
const sleepBreak=startSequence(['anan','hiro','ema'],['anan','noa','coco'],null,{cpuBuilds:currentBuilds}).at(-1).state;sleepBreak.teams[1][2].hp=0;Object.assign(sleepBreak.teams[0][0],{status:'sleep',sleepTurns:3});assert.deepEqual([rec(sleepBreak)[0].kind,rec(sleepBreak)[0].index],['switch',1]);
const iceLive=live('meruru');assert.equal(rec(iceLive)[0].detail.reason,'meruruBack');assert.equal(rec(iceLive)[0].index,1);const iceEntry=transition(iceLive,{kind:'move',index:0},{kind:'switch',index:1},()=>.5);assert.equal(iceEntry.teams[1][iceEntry.active[1]].id,'nanoka');assert.equal(rec(iceEntry)[0].detail.reason,'nanokaIce');assert.equal(rec(iceEntry)[0].index,0);
assert(damage(iceEntry.teams[1][1],iceEntry.teams[0][0],iceEntry.teams[1][1].moves[0],85,false,false,iceEntry)>=iceEntry.teams[0][0].hp);
const priorityLive=live('sherry');priorityLive.active[1]=1;priorityLive.teams[0][0].hp=1;assert.equal(rec(priorityLive)[0].index,3);
const normalLive=live('margo');normalLive.active[1]=1;normalLive.teams[0][0].hp=1;assert.equal(rec(normalLive)[0].kind,'move');assert.notEqual(rec(normalLive)[0].index,3);
const pivotLive=live('sherry');pivotLive.active[1]=1;Object.assign(pivotLive.teams[0][0],{status:'sleep',sleepTurns:2});assert.equal(rec(pivotLive)[0].detail.reason,'ananSleep');assert.equal(rec(pivotLive)[0].index,2);
console.log('Fixed core builds, random preview, speed plan, Yawn loop, safe pivot and Meruru counter passed.');
