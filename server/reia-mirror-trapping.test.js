import test from 'node:test';
import assert from 'node:assert/strict';
import {startSequence,resolveSequence,isTrapped} from '../src/battle.js';

const wait={name:'待機',type:'normal',category:'status',power:0,accuracy:100,pp:100,swordsDance:true};
const hit={name:'テスト攻撃',type:'normal',category:'physical',power:40,accuracy:100,pp:100};
const pivot={...hit,name:'とんぼがえり',type:'bug',pivot:true};
const gaze='しせんゆうどう';
const move={kind:'move',index:0};
const swap=index=>({kind:'switch',index});
const build=(id,m=wait,extra={})=>({id,moves:[m],item:null,...extra});
const reia=(m=wait,extra={})=>build('reia',m,{ability:gaze,...extra});
const start=(a,b)=>startSequence(a.map(c=>c.id),b.map(c=>c.id),null,{pvp:true,playerBuilds:Object.fromEntries(a.map(c=>[c.id,c])),cpuBuilds:Object.fromEntries(b.map(c=>[c.id,c]))}).at(-1).state;
const resolve=(s,a=move,b=move,extra={})=>resolveSequence(s,a,()=>.5,{pvp:true,exactActions:true,opponentAction:b,...extra});
function play(s,a=move,b=move,extra={}){const steps=resolve(s,a,b,extra);assert(steps.length);return steps.at(-1).state}
const own=(s,side)=>s.teams[side][s.active[side]];
const notified=(s,side)=>s.logs.some(log=>log.includes((side===0?'A：':'B：')+own(s,side).name+'は交代できなくなった！'));
test('Gaze does not activate for either opening lead',()=>{
  let s=start([reia(),build('noa')],[reia(),build('hiro')]);
  assert(!isTrapped(s,0));assert(!isTrapped(s,1));
  assert(!s.logs.some(log=>log.includes('しせんゆうどう')));
  assert(!s.teams[0][0].revealedAbility);assert(!s.teams[1][0].revealedAbility);
  s=play(s,swap(1),swap(1));assert.deepEqual(s.active,[1,1]);
});
test('a later gaze Reia traps the lead only, on either side, and can leave',()=>{
  for(const side of [0,1]){
    const first=[reia(),build('noa')];
    const later=[build('hiro'),reia(),build('sherry')];
    let s=side===0?start(later,first):start(first,later);
    assert(!isTrapped(s,side));assert(!isTrapped(s,1-side));
    s=side===0?play(s,swap(1),move):play(s,move,swap(1));
    assert.equal(own(s,side).id,'reia');assert.equal(own(s,1-side).id,'reia');
    assert(!isTrapped(s,side));assert(isTrapped(s,1-side));
    assert(notified(s,1-side));
    assert.equal(side===0?resolve(s,move,swap(1)).length:resolve(s,swap(1),move).length,0);
    s=side===0?play(s,swap(0),move):play(s,move,swap(0));
    assert(!isTrapped(s,1-side));
  }
});
test('simultaneous voluntary switches trap and name the incoming target in either speed order',()=>{
  for(const speed of [1,999])for(const side of [0,1]){
    const a=[build('hiro'),reia(),build('noa')],b=[build('hanna'),build('sherry'),build('noa')];
    let s=side===0?start(a,b):start(b,a);
    s.teams[side][0].stats[5]=speed;
    s=play(s,swap(1),swap(1));
    assert.deepEqual(s.active,[1,1]);
    assert(isTrapped(s,1-side));assert(!isTrapped(s,side));
    const logs=s.logs;
    const incoming=logs.findIndex(log=>log.includes('を繰り出した！')&&log.includes(own(s,1-side).name));
    const activate=logs.findIndex(log=>log.includes('しせんゆうどう！'));
    assert(incoming>=0&&activate>incoming);
    assert(notified(s,1-side));
    assert(!logs.some(log=>log.includes('ハンナは交代できなくなった')));
    assert.equal(s.teams[1-side][0].trappedBy,null);
  }
});
test('simultaneous mirror entries mutually trap, but neither gets stuck during the original switch',()=>{
  let s=start([build('noa'),reia()],[build('hiro'),reia()]);
  s=play(s,swap(1),swap(1));
  assert.deepEqual(s.active,[1,1]);assert(isTrapped(s,0));assert(isTrapped(s,1));
  assert(notified(s,0));assert(notified(s,1));
  assert.equal(resolve(s,swap(0),move).length,0);assert.equal(resolve(s,move,swap(0)).length,0);
});
test('a ghost entering simultaneously is immune and does not get a lock message',()=>{
  let s=start([build('hiro'),reia()],[build('noa'),build('nanoka')]);
  s=play(s,swap(1),swap(1));assert(!isTrapped(s,1));assert(!notified(s,1));
});
test('pivot escapes gaze and the replacement is not re-trapped',()=>{
  let s=start([build('hiro'),reia()],[build('noa',pivot),build('sherry')]);
  s=play(s,swap(1),move);
  assert.equal(s.pendingSwitch?.reason,'pivot');assert.equal(s.pendingSwitch?.side,1);
  s=play(s,swap(1));assert.equal(s.active[1],1);
  assert(!isTrapped(s,1));assert.equal(own(s,1).trappedBy,null);
});
test('faint replacement escapes existing Gaze and is not automatically re-trapped',()=>{
  let s=start([build('hiro'),reia({...hit,power:1000})],[build('noa'),build('sherry')]);
  s=play(s,swap(1),move);assert(isTrapped(s,1));
  own(s,1).hp=1;own(s,0).stats[5]=999;
  s=play(s);assert.equal(s.pendingSwitch?.reason,'replacement');
  s=play(s,move,swap(1),{replacements:{1:1}});
  assert.equal(s.active[1],1);assert(!isTrapped(s,1));
});
test('a post-KO entry activates on the live opponent; simultaneous replacements target each new active',()=>{
  let s=start([build('hiro'),reia()],[build('noa'),build('sherry')]);
  s.teams[0][0].hp=0;s.teams[0][0].fainted=true;s.pendingSwitch={reason:'replacement',sides:[0]};
  s=play(s,swap(1),move,{replacements:{0:1}});assert(isTrapped(s,1));assert(notified(s,1));
  s=start([build('hiro'),reia()],[build('noa'),build('sherry')]);
  for(const team of s.teams){team[0].hp=0;team[0].fainted=true}
  s.pendingSwitch={reason:'replacement',sides:[0,1]};
  s=play(s,swap(1),swap(1),{replacements:{0:1,1:1}});
  assert.deepEqual(s.active,[1,1]);assert(isTrapped(s,1));assert(notified(s,1));
});
test('Moxie never triggers Gaze; Skill Swap is not a field entry',()=>{
  let s=start([build('hiro'),reia(wait,{ability:'じしんかじょう'})],[build('noa'),build('sherry')]);
  s=play(s,swap(1),move);assert(!isTrapped(s,1));
  const skill={...wait,name:'スキルスワップ',swordsDance:false,skillSwap:true};
  s=start([reia()],[build('miria',skill),build('noa')]);
  s=play(s);assert(!isTrapped(s,0));assert(!isTrapped(s,1));
  assert(!s.logs.some(log=>log.includes('のしせんゆうどう！')));
});
test('CPU simultaneous switches use the same delayed entry logic',()=>{
  let s=start([build('hiro'),reia()],[build('noa'),build('sherry')]);
  s=resolveSequence(s,swap(1),()=>.5,{exactActions:true,opponentAction:swap(1)}).at(-1).state;
  assert.deepEqual(s.active,[1,1]);assert(isTrapped(s,1));
  assert(s.logs.some(log=>log.includes('相手の橘シェリーは交代できなくなった')));
});
