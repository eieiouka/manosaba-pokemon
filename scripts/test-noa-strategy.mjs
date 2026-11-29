import assert from 'node:assert/strict';
import {initialState,seededRandom,chooseReserve} from '../src/ai.js';
import {fastLearnedCpu} from '../src/league-cpu.js';
import {resolveSequence,startSequence,damage,rankedStat} from '../src/battle.js';
import {chooseCoreTeam,cpuCoreBuilds, isCocoCoreTeam} from '../src/cpu-core.js';
import {roster} from '../src/data.js';
import {learnableMoves} from '../src/build-loadout.js';

function duel(id){
 const s=initialState([id,'margo','miria'],['noa','nanoka','hiro']);
 // Preserve the historical water-only fixture for the original search test.
 s.teams[1][0].types=['water'];
 for(const c of [...s.teams[0].slice(1),...s.teams[1].slice(1)])Object.assign(c,{hp:0,seen:true,fainted:true});
 return s;
}
const recommend=s=>fastLearnedCpu(s,{budget:1000,maxRounds:8,proofBudget:0,rng:seededRandom(42),recommendations:true});
for(const id of ['sherry','nanoka']){
 const s=duel(id);assert.equal(recommend(s)[0].index,1,id+' unburned: Scald');
 s.teams[0][0].status='burn';assert.equal(recommend(s)[0].index,0,id+' burned: Liquid Control');
}
const scald={kind:'move',index:1},attack={kind:'move',index:0};
function simulate(s,result){return resolveSequence(s,attack,seededRandom(42),{opponentAction:scald,chooseSwitch:chooseReserve,fast:true,burnOverride:{side:1,result}}).at(-1).state;}
const s=duel('sherry');assert.equal(simulate(s,true).teams[0][0].status,'burn');assert.equal(simulate(s,false).teams[0][0].status,null);
const h=duel('hiro');assert.notEqual(simulate(h,true).teams[0][0].status,'burn');
const d=duel('nanoka');d.teams[0][0].status='poison';assert.equal(simulate(d,true).teams[0][0].status,'poison');
// Current public core: Water/Fairy AV Noa, with Nano as the Meruru answer.
const live=(id,meruru=false)=>{const party=[id,meruru&&id!=='meruru'?'meruru':'sherry',id==='ema'?'hiro':'ema'];return startSequence(party,meruru?chooseCoreTeam(party):['noa','anan','coco'],null,{cpuBuilds:cpuCoreBuilds}).at(-1).state;};
const rec=s=>fastLearnedCpu(s,{budget:5,maxRounds:1,proofBudget:0,rng:seededRandom(42),recommendations:true})[0];
const n=live('hiro'),noa=n.teams[1][0];assert.deepEqual(noa.types,['water','fairy']);assert.equal(noa.item,'vest');assert.deepEqual(noa.moves.map(m=>m.name),['ねっとう','えきたいそうさ','クイックターン','マジカルシャイン']);assert(isCocoCoreTeam(n.teams[1]));
assert(learnableMoves(roster.find(c=>c.id==='noa')).some(m=>m.name==='マジカルシャイン'&&m.power===80&&m.pp===16));
assert.equal(rec(n).index,0);n.teams[0][0].status='poison';assert.equal(rec(n).index,1);
const water=live('noa');assert.equal(rec(water).index,1);
const fairy=live('margo');assert.equal(rec(fairy).index,3);
const grass=live('hanna');grass.teams[1][1].hp=0;assert.equal(rec(grass).index,3);grass.teams[0][0].status='burn';assert.equal(rec(grass).index,1);
const escape=live('reia');escape.teams[1][0].hp=130;assert.equal(rec(escape).detail.reason,'noaEscape');assert.equal(rec(escape).index,2);
const escaped=resolveSequence(escape,{kind:'move',index:0},()=>.5,{opponentAction:{kind:'move',index:2},chooseSwitch:chooseReserve,fast:true}).at(-1).state;assert.notEqual(escaped.active[1],0);
escape.teams[0][0].hp=1;escape.teams[1][0].hp=200;assert.notEqual(rec(escape).index,2);
const winningReia=live('reia');winningReia.teams[0][0].status='burn';assert(damage(winningReia.teams[1][0],winningReia.teams[0][0],winningReia.teams[1][0].moves[1],85,false,false,winningReia)<winningReia.teams[0][0].hp);assert.equal(rec(winningReia).index,1);
const asleep=live('ema');asleep.teams[0][0].status='sleep';asleep.teams[0][0].sleepTurns=2;assert.equal(rec(asleep).index,1);
const ice=live('meruru',true),nano=ice.teams[1][2],meruru=ice.teams[0][0];assert.deepEqual(ice.teams[1].map(c=>c.id),['coco','anan','nanoka']);assert(isCocoCoreTeam(ice.teams[1]));assert.equal(nano.item,'sitrus');assert.equal(rankedStat(nano,5),Math.floor((meruru.base[5]+52)*1.1)+1);assert.equal(nano.points.reduce((a,b)=>a+b),66);
ice.active[1]=1;assert.equal(rec(ice).detail.reason,'meruruBack');ice.active[1]=2;assert.equal(rec(ice).detail.reason,'nanokaIce');assert(damage(nano,meruru,nano.moves[0],85,false,false,ice)>=meruru.hp);
const back=live('hiro',true);back.active[1]=2;assert.deepEqual([rec(back).kind,rec(back).index],['switch',1]);
console.log('Noa Scald → Liquid Control, burn branching and immunity checks passed.');
