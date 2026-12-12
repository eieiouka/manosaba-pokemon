import test from 'node:test';
import assert from 'node:assert/strict';
import {roster} from '../src/data.js';
import {learnableMoves} from '../src/build-loadout.js';
import {startSequence,resolveSequence,accuracyChance,damage} from '../src/battle.js';

const labels=['攻撃','防御','特攻','特防','素早さ','回避率'];
const get=(id,name)=>learnableMoves(roster.find(character=>character.id===id)).find(move=>move.name===name);
const action={kind:'move',index:0};
function fixture(side=0){
 const ids=side===0?['coco','ema']:['ema','coco'];
 const builds={coco:{item:null,moves:[get('coco','みがわり')]},ema:{item:null,ability:null,moves:[get('ema','みがわり')]}};
 const state=startSequence([ids[0]],[ids[1]],null,{playerBuilds:builds,cpuBuilds:builds}).at(-1).state;
 const old=state.teams[side][0];old.ability='きまぐれ';old.hp=old.maxHp=180;old.stats[0]=180; // explicit legacy ability fixture
 state.teams[side][0].stats[5]=200;state.teams[1-side][0].stats[5]=20;
 return state;
}
const stages=c=>[...c.stages.slice(1),c.evasionStage??0];
function finish(state,choices,{side=0,pvp=true}={}){
 const calls=[],queued=[...choices];
 const chanceOracle={
  integer(size){
   calls.push(size);assert(queued.length>0,'unexpected extra random draw');
   const chosen=queued.shift();assert(chosen>=0&&chosen<size,'invalid random choice');return chosen;
  },
  coin(){throw Error('these self-targeted actions need no chance coin')}
 };
 const steps=resolveSequence(state,action,()=>{throw Error('chance oracle must own randomness')},
  {pvp,exactActions:true,opponentAction:action,chanceOracle});
 assert.equal(queued.length,0,'every expected random draw is used');
 return {steps,calls,state:steps.at(-1).state,own:steps.at(-1).state.teams[side][0]};
}

test('Moody chooses among five stats plus evasion, excludes accuracy, and never raises and lowers the same stat',()=>{
 for(const pvp of [false,true])for(const side of [0,1])for(let up=0;up<6;up++)for(let down=0;down<5;down++){
  const state=fixture(side);state.teams[side][0].accuracyStage=-3;
  const result=finish(state,[up,down],{side,pvp});
  const other=[0,1,2,3,4,5].filter(index=>index!==up)[down];
  const expected=Array(6).fill(0);expected[up]=2;expected[other]=-1;
  assert.deepEqual(stages(result.own),expected,`${pvp?'PvP':'CPU'} side ${side}, up ${up}, down ${other}`);
  assert.deepEqual(result.calls,[6,5],'one draw for each nonempty candidate pool');
  assert.equal(result.own.accuracyStage,-3);assert.equal(result.own.stages[0],0);
  const notices=result.steps.filter(step=>step.ability?.ability==='きまぐれ'&&step.statNotice).map(step=>step.statNotice);
  assert.deepEqual(notices,[{side,stat:labels[up],delta:2},{side,stat:labels[other],delta:-1}]);
 }
});

test('evasion changes emit the existing up/down visual notices and named battle logs',()=>{
 const raised=finish(fixture(),[5,0]);
 assert(raised.state.logs.includes('A：沢渡ココの回避率がぐーんと上がった！'));
 const up=raised.steps.find(step=>step.statNotice?.stat==='回避率');
 assert.equal(up.sound,'up');assert.deepEqual(up.statNotice,{side:0,stat:'回避率',delta:2});
 assert.equal(up.state.teams[0][0].evasionStage,2);
 const lowered=finish(fixture(1),[0,4],{side:1});
 assert(lowered.state.logs.includes('B：沢渡ココの回避率が下がった！'));
 const down=lowered.steps.find(step=>step.statNotice?.stat==='回避率');
 assert.equal(down.sound,'down');assert.deepEqual(down.statNotice,{side:1,stat:'回避率',delta:-1});
 assert.equal(down.state.teams[1][0].evasionStage,-1);
});

test('evasion respects plus/minus six caps and a plus-five raise reports only one actual stage',()=>{
 let state=fixture();state.teams[0][0].evasionStage=5;
 const atFive=finish(state,[5,0]);
 assert.equal(atFive.own.evasionStage,6);
 assert(atFive.state.logs.includes('A：沢渡ココの回避率が上がった！'));
 assert.deepEqual(atFive.steps.find(step=>step.statNotice?.stat==='回避率').statNotice,{side:0,stat:'回避率',delta:1});
 state=fixture();state.teams[0][0].evasionStage=6;
 const atSix=finish(state,[0,4]);
 assert.deepEqual(atSix.calls,[5,5]);assert.equal(atSix.own.evasionStage,5);
 state=fixture();state.teams[0][0].evasionStage=-6;
 const atMinusSix=finish(state,[0,0]);
 assert.deepEqual(atMinusSix.calls,[6,4]);assert.equal(atMinusSix.own.evasionStage,-6);
 assert(!atMinusSix.steps.some(step=>step.statNotice?.stat==='回避率'));
 const raisedFromMinimum=finish(state,[5,0]);
 assert.equal(raisedFromMinimum.own.evasionStage,-4);
});

test('all-max and all-min stages only draw from available pools and preserve distinct changes',()=>{
 let state=fixture();state.teams[0][0].stages=[0,6,6,6,6,6];state.teams[0][0].evasionStage=6;
 const allMax=finish(state,[5]);
 assert.deepEqual(allMax.calls,[6]);assert.deepEqual(stages(allMax.own),[6,6,6,6,6,5]);
 assert.equal(allMax.steps.filter(step=>step.statNotice).length,1);
 state=fixture();state.teams[0][0].stages=[0,-6,-6,-6,-6,-6];state.teams[0][0].evasionStage=-6;
 const allMin=finish(state,[5]);
 assert.deepEqual(allMin.calls,[6]);assert.deepEqual(stages(allMin.own),[-6,-6,-6,-6,-6,-4]);
 assert.equal(allMin.steps.filter(step=>step.statNotice).length,1);
 state=fixture();state.teams[0][0].stages=[0,6,6,6,6,6];state.teams[0][0].evasionStage=5;
 const onlyRaise=finish(state,[0,0]);
 assert.deepEqual(onlyRaise.calls,[1,5]);assert.deepEqual(stages(onlyRaise.own),[5,6,6,6,6,6]);
});

test('normal RNG still makes exactly two candidate selections in an uncapped Moody turn',()=>{
 const state=fixture(),draws=[.99,0];let used=0;
 const steps=resolveSequence(state,action,()=>{assert(used<draws.length);return draws[used++]},
  {pvp:true,exactActions:true,opponentAction:action});
 assert.equal(used,2);
 assert.deepEqual(stages(steps.at(-1).state.teams[0][0]),[-1,0,0,0,0,2]);
});

test('Moody evasion affects accuracy while Unaware and always-hit moves retain their exceptions',()=>{
 const raised=finish(fixture(),[5,0]);
 const defender=raised.own,attacker=raised.state.teams[1][0],move={accuracy:100,type:'normal',category:'physical',power:80};
 assert.equal(accuracyChance(move,attacker,defender,raised.state),60);
 assert.equal(accuracyChance(move,{...attacker,ability:'てんねん'},defender,raised.state),100);
 assert.equal(accuracyChance({...move,alwaysHit:true},attacker,defender,raised.state),100);
 assert.equal(accuracyChance(move,{...attacker,accuracyStage:-2},{...defender,ability:'てんねん'},raised.state),60);
 const lowered=finish(fixture(),[0,4]);
 assert.equal(accuracyChance({...move,accuracy:60},lowered.state.teams[1][0],lowered.own,lowered.state),80);
});

test('positive evasion boosts Power Trip and Stored Power while negative evasion does not subtract power',()=>{
 for(const choices of [[5,0],[0,4]]){
  const result=finish(fixture(),choices),attacker=result.own,defender=result.state.teams[1][0];
  // Either evasion +2 / Attack -1 or Attack +2 / evasion -1 has two positive
  // stages, so both stored-power moves have base power 60, not 40 or 20.
  for(const name of ['つけあがる','アシストパワー']){
   const move=get('coco',name);
   const actual=damage(attacker,defender,move,100,false,false,result.state);
   assert.equal(actual,damage(attacker,defender,{...move,storedPower:false,power:60},100,false,false,result.state),name);
   assert(actual>damage(attacker,defender,{...move,storedPower:false,power:20},100,false,false,result.state),name);
  }
 }
});
