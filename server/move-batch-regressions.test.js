import test from 'node:test';
import assert from 'node:assert/strict';
import {roster,effectiveness} from '../src/data.js';
import {learnableMoves} from '../src/build-loadout.js';
import {startSequence,resolveSequence,damage,canUseMove} from '../src/battle.js';

const get=(id,name)=>{
 const m=learnableMoves(roster.find(c=>c.id===id)).find(m=>m.name===name);
 assert(m,id+' '+name);return m;
};
const wait={name:'テスト待機',type:'normal',category:'status',power:0,accuracy:100,pp:160,agility:true};
const build=(id,moves,other={})=>({id,ability:null,item:null,moves:moves.map(m=>typeof m==='string'?get(id,m):m),...other});
const start=(a,b)=>startSequence(a.map(c=>c.id),b.map(c=>c.id),null,{pvp:true,playerBuilds:Object.fromEntries(a.map(c=>[c.id,c])),cpuBuilds:Object.fromEntries(b.map(c=>[c.id,c]))}).at(-1).state;
const move=(index=0)=>({kind:'move',index});
const swap=index=>({kind:'switch',index});
const own=(s,side=0)=>s.teams[side][s.active[side]];
function play(s,a=move(),b=move(),extra={}){
 const steps=resolveSequence(s,a,()=>.5,{pvp:true,exactActions:true,opponentAction:b,...extra});
 assert(steps.length,'actions must resolve');return steps.at(-1).state;
}

test('Roar cancels a slower queued move and applies entry hazards to the forced replacement',()=>{
 for(const fast of [false,true]){
  const s=start([build('anan',['ほえる'])],[build('margo',['トリックルーム']),build('hiro',[wait])]);
  s.stealthRock[1]=true;s.spikes[1]=1;s.stickyWeb[1]=true;
  const incoming=s.teams[1][1],hp=incoming.hp;
  const next=play(s,move(),move(),{fast});
  assert.equal(next.active[1],1);
  assert.equal(next.trickRoom,0,'outgoing Trick Room must be cancelled');
  assert.equal(next.teams[1][0].pp[0],s.teams[1][0].pp[0]);
  assert.equal(next.teams[1][1].pp[0],incoming.pp[0],'replacement must not execute the old move slot');
  assert.equal(next.teams[1][1].hp,hp-Math.floor(hp*effectiveness('rock',incoming.types)/8)-Math.floor(hp/8));
  assert.equal(next.teams[1][1].stages[5],-1);
  assert.equal(s.active[1],0,'simulation must not mutate its input');
 }
});

test('Roar reaches a Ghost target through Protect and Substitute',()=>{
 const s=start([build('anan',['ほえる'])],[build('nanoka',['まもる']),build('noa',[wait])]);
 s.teams[1][0].subHp=40;
 const next=play(s);
 assert.equal(next.active[1],1);
 assert.equal(next.teams[1][0].pp[0],s.teams[1][0].pp[0]-1,'Protect was used first');
 assert.equal(next.teams[1][0].subHp,0,'switching clears the outgoing substitute');
});

test('Skill Swap can exchange identical acquired abilities and preserves the original ability across repeated swaps',()=>{
 let s=start([build('miria',['スキルスワップ',wait],{ability:'むこせい'}),build('noa',[wait])],[build('anan',[wait],{ability:'せんのう'}),build('hiro',[wait])]);
 const originalDescription=own(s).abilityDescription;
 s=play(s);
 assert.equal(own(s).ability,'せんのう');assert.equal(own(s,1).ability,'むこせい');
 s=play(s,move(1),swap(1));
 assert.equal(s.teams[1][0].ability,'せんのう');
 s=play(s,move(1),swap(0));
 own(s).stages[1]=0;own(s,1).stages[1]=0;
 s=play(s);
 assert.equal(own(s).ability,'せんのう');assert.equal(own(s,1).ability,'せんのう');
 assert.equal(own(s).stages[1],-1);assert.equal(own(s,1).stages[1],-1,'both acquired entry abilities trigger');
 assert.equal(own(s).previousMoveFailed,false);
 s=play(s,swap(1));
 assert.equal(s.teams[0][0].ability,'むこせい');
 assert.equal(s.teams[0][0].abilityDescription,originalDescription);
 assert(!Object.hasOwn(s.teams[0][0],'originalAbility'));
});

test('Electric Terrain cancels pending Yawn sleep and blocks Rest without curing an existing sleeper',()=>{
 let s=start([build('coco',[wait,'エレキフィールド','ねむる'])],[build('noa',['あくび',wait])]);
 s=play(s);
 assert.equal(own(s).drowsy,1);
 s=play(s,move(1),move(1));
 assert.equal(own(s).drowsy,0);assert.equal(own(s).status,null);
 own(s).hp-=30;const hurt=own(s).hp;
 s=play(s,move(2),move(1));
 assert.equal(own(s).hp,hurt);assert.equal(own(s).status,null);assert.equal(own(s).previousMoveFailed,true);
 own(s).status='sleep';own(s).sleepTurns=2;
 s=play(s,move(),move(1));
 assert.equal(own(s).status,'sleep','terrain prevents new sleep without waking an already sleeping character');
});

test('sound stat debuffs ignore attack type matchups and bypass substitutes',()=>{
 for(const [name,target,index] of [['いやなおと','nanoka',2],['きんぞくおん','hiro',4]]){
  const s=start([build('margo',[name])],[build(target,[wait])]);
  own(s,1).subHp=40;
  const next=play(s);
  assert.equal(own(next,1).stages[index],-2,name);
  assert.equal(own(next,1).subHp,40,name);
  assert.equal(own(next,1).hp,own(s,1).hp,name);
  own(s).silenced=2;
  assert.equal(own(play(s),1).stages[index],0,name+' is blocked by sound suppression');
 }
});

test('failure power survives an opponent pivot pause and clears after the successful follow-up',()=>{
 let s=start([build('arisa',['ねこだまし','やけっぱち'])],[build('hiro',[wait,'とんぼがえり']),build('noa',[wait])]);
 own(s).firstTurn=false;
 s=play(s);
 assert.equal(own(s).previousMoveFailed,true,'late Fake Out fails');
 own(s).stats[5]=10;own(s,1).stats[5]=400;
 s=play(s,move(1),move(1));
 assert.equal(s.pendingSwitch?.reason,'pivot');assert.equal(s.pendingSwitch?.side,1);
 assert.equal(own(s).previousMoveFailed,true);
 const defender=s.teams[1][1],hp=defender.hp,attack=own(s).moves[1];
 const expected=damage(own(s),defender,{...attack,failurePower:false,power:150},93,false,true,s);
 const next=play(s,swap(1));
 assert.equal(next.active[1],1);assert.equal(next.teams[1][1].hp,hp-expected);
 assert.equal(own(next).previousMoveFailed,false);
});

test('Torment does not cancel a repeated move already chosen on its application turn',()=>{
 const s=start([build('coco',['いちゃもん'])],[build('arisa',['ビルドアップ',wait])]);
 own(s).stats[5]=400;own(s,1).lastMove=0;own(s,1).subHp=40;
 const next=play(s);
 assert.equal(own(next,1).pp[0],own(s,1).pp[0]-1);
 assert.equal(own(next,1).stages[1],1);assert.equal(own(next,1).stages[2],1);
 assert.equal(own(next,1).torment,true);assert.equal(own(next,1).tormentPending,false);
 assert.equal(canUseMove(own(next,1),0),false);
 assert.equal(canUseMove(own(next,1),1),true);
});

test('Brick Break leaves walls on Protect or immunity and breaks them before hitting a substitute',()=>{
 for(const scenario of ['protect','ghost','substitute']){
  const target=scenario==='ghost'?'nanoka':'noa';
  const s=start([build('sherry',['からてわり'],{ability:'ちからもち'})],[build(target,[scenario==='protect'?'まもる':wait]),build('hiro',[wait])]);
  for(const c of s.teams[1]){c.reflect=3;c.lightScreen=3;}
  if(scenario==='substitute')own(s,1).subHp=20;
  const next=play(s);
  for(const c of next.teams[1]){
   assert.equal(c.reflect,scenario==='substitute'?0:2,scenario);
   assert.equal(c.lightScreen,scenario==='substitute'?0:2,scenario);
  }
  assert.equal(own(next,1).hp,own(s,1).hp,scenario);
  if(scenario==='substitute')assert(own(next,1).subHp<20);
 }
});

test('Bitter Blade drains the actual HP removed from a substitute',()=>{
 const s=start([build('reia',['むねんのつるぎ'])],[build('noa',[wait])]);
 own(s).hp=1;own(s,1).subHp=20;
 const next=play(s);
 assert.equal(own(next,1).subHp,0);
 assert.equal(own(next).hp,11,'twenty substitute HP yields ten healing');
 assert.equal(own(next,1).hp,own(s,1).hp,'the real target was protected by its substitute');
});
