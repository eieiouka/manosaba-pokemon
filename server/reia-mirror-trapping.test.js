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
function assertMirror(s){
  assert.equal(s.teams[0][s.active[0]].id,'reia');
  assert.equal(s.teams[1][s.active[1]].id,'reia');
  assert.equal(isTrapped(s,0),true);
  assert.equal(isTrapped(s,1),true);
  assert.equal(resolve(s,swap(s.active[0]===0?1:0),move).length,0);
  assert.equal(resolve(s,move,swap(s.active[1]===0?1:0)).length,0);
}
test('gaze mirrors trap both leads',()=>{
  const s=start([reia(),build('noa')],[reia(),build('hiro')]);
  assertMirror(s);
});
test('gaze applies immediately when Reia enters after a ghost, on either side',()=>{
  for(const side of [0,1]){
    const first=[reia(),build('noa')];
    const later=[build('nanoka'),reia(),build('hiro')];
    let s=side===0?start(later,first):start(first,later);
    assert.equal(isTrapped(s,side),false);
    assert.equal(isTrapped(s,1-side),false);
    s=side===0?play(s,swap(1),move):play(s,move,swap(1));
    assertMirror(s);
    assert(s.logs.some(log=>log.includes('交代できなくなった')));
  }
});
test('gaze mirrors still allow pivot moves and release the lock when the opponent leaves',()=>{
  let s=start([reia(pivot),build('noa')],[reia(),build('hiro')]);
  assertMirror(s);
  s=play(s);
  assert.equal(s.pendingSwitch?.reason,'pivot');
  assert.equal(s.pendingSwitch?.side,0);
  s=play(s,swap(1));
  assert.equal(s.active[0],1);
  assert.equal(isTrapped(s,1),false);
});
test('gaze mirrors still allow a forced replacement after fainting',()=>{
  let s=start([reia({...hit,power:1000}),build('noa')],[reia(),build('hiro')]);
  s.teams[1][0].hp=1;s.teams[0][0].stats[5]=999;
  s=play(s);
  assert.equal(s.pendingSwitch?.reason,'replacement');
  s=play(s,move,swap(1),{replacements:{1:1}});
  assert.equal(s.active[1],1);
  assert.equal(isTrapped(s,0),false);
  assert.equal(isTrapped(s,1),true);
});
test('a Reia with Moxie cannot trap the gaze user',()=>{
  const s=start([reia(),build('noa')],[reia(wait,{ability:'じしんかじょう'}),build('hiro')]);
  assert.equal(isTrapped(s,0),false);
  assert.equal(isTrapped(s,1),true);
});
