import test from 'node:test';
import assert from 'node:assert/strict';
import {roster} from '../src/data.js';
import {learnableMoves,configuredMoves} from '../src/build-loadout.js';
import {startSequence,resolveSequence,damage,damageRange,deathCount,hitLimit} from '../src/battle.js';
import {publicPosition} from '../src/public-position.js';
import {onlineDamageRange} from '../src/online-damage.js';
import {view} from './index.js';

const ema=roster.find(c=>c.id==='ema');
const witch=learnableMoves(ema).find(m=>m.name==='まじょごろし');
const wait={name:'待機',type:'normal',category:'status',power:0,accuracy:100,pp:100,swordsDance:true};
const move=(index=0)=>({kind:'move',index});
const swap=index=>({kind:'switch',index});
const build=(id,moves,extra={})=>({id,moves,item:null,...extra});
const start=(a,b)=>startSequence(a.map(c=>c.id),b.map(c=>c.id),null,{
 pvp:true,playerBuilds:Object.fromEntries(a.map(c=>[c.id,c])),cpuBuilds:Object.fromEntries(b.map(c=>[c.id,c]))
}).at(-1).state;
function play(s,a=move(),b=move()){
 const steps=resolveSequence(s,a,()=>.5,{pvp:true,exactActions:true,opponentAction:b,
  replacements:s.pendingSwitch?.reason==='replacement'?Object.fromEntries(s.pendingSwitch.sides.map(side=>[side,side===0?a.index:b.index])):undefined});
 assert(steps.length);return steps.at(-1).state;
}
function fainted(c,count=1){Object.assign(c,{hp:0,fainted:true,faintCount:count,seen:true});}
function mirror(){return start(
 [build('ema',[witch]),build('hiro',[wait]),build('sherry',[wait])],
 [build('ema',[wait]),build('hiro',[wait]),build('noa',[wait])]
);}
function match(state){return {id:'witch-kill-balance',state,result:null,rated:false,revision:1,selections:[[],[]],actions:[null,null],
 players:state.teams.map((team,i)=>({profile:{nickname:'test-'+i,rating:1000,wins:0,losses:0,draws:0},party:{ids:team.map(c=>c.id)},code:''}))};}

test('saved Ema move selections receive power 40 with the existing per-hit accuracy',()=>{
 const selected=configuredMoves(ema,{moves:['まじょごろし']})[0];
 assert.equal(selected.power,40);assert.equal(selected.accuracy,95);assert.equal(selected.multiHit,'fainted');
 assert.match(selected.description,/現在ひんし/);assert.match(selected.description,/復活して生存/);
});

for(const explicitCount of [false,true])test('actual Hiro revival and second KO count zero then one'+(explicitCount?' in a partial position':''),()=>{
 const lethal={name:'テスト攻撃',type:'normal',category:'physical',power:1000,accuracy:100,pp:100};
 let s=start([build('hiro',[wait]),build('ema',[witch])],[build('coco',[lethal])]);
 if(explicitCount)s.deathCount=0;
 s.teams[0][0].hp=1;s=play(s);
 assert.equal(s.teams[0][0].hp,1);assert.equal(s.teams[0][0].faintCount,1);
 assert.equal(deathCount(s),0);assert.equal(hitLimit(s,witch),0);
 assert.equal(s.pendingSwitch.reason,'replacement');
 if(explicitCount)assert.equal(s.deathCount,0);
 s=play(s,swap(1));s=play(s,swap(0));
 assert.equal(s.teams[0][0].hp,0);assert.equal(s.teams[0][0].faintCount,2);
 assert.equal(deathCount(s),1);assert.equal(hitLimit(s,witch),1);
 if(explicitCount)assert.equal(s.deathCount,1);
});

test('both Hiro individuals count separately but neither revival adds a fifth or sixth hit',()=>{
 const s=mirror();
 for(const team of s.teams){fainted(team[1],2);fainted(team[2]);}
 assert.equal(deathCount(s),4);assert.equal(hitLimit(s,witch),4);
 const [a,d]=s.teams.map(t=>t[0]),dealt=damage(a,d,witch,93,false,false,s);
 assert(d.hp>4*dealt,'fixture survives all four ordinary hits');
 const n=play(s);
 assert.equal(n.teams[1][0].hp,d.hp-4*dealt);
 assert(n.logs.some(log=>log.includes('4回当たった')));
 assert.equal(n.teams[0][0].pp[0],witch.pp-1);
});

test('a revived living Hiro alone does not enable Witch Kill',()=>{
 const s=mirror(),hiro=s.teams[0][1];
 Object.assign(hiro,{hp:1,fainted:false,faintCount:1,revivalUsed:true,seen:true});
 assert.equal(deathCount(s),0);assert.equal(hitLimit(s,witch),0);
 const hp=s.teams[1][0].hp,n=play(s);
 assert.equal(n.teams[1][0].hp,hp);
 assert(n.logs.some(log=>log.includes('しかし上手く決まらなかった')));
});

test('PvP, playback, online damage and public CPU views share current fainted count',()=>{
 const s=mirror(),hiro=s.teams[0][1];
 Object.assign(hiro,{hp:1,fainted:false,faintCount:1,revivalUsed:true,seen:true});
 fainted(s.teams[0][2]);fainted(s.teams[1][1],2);fainted(s.teams[1][2]);
 for(const count of [3,4]){
  if(count===4)fainted(hiro,2);
  const m=match(s);m.animation={id:1,steps:[{state:s,delay:0}]};
  for(const side of [0,1]){
   const v=view(m,side),p=publicPosition(s,side);
   assert.equal(v.battle.deathCount,count);assert.equal(v.animation.frames[0].battle.deathCount,count);
   assert.equal(deathCount(p),count);assert.equal(hitLimit(p,witch),count);
  }
  const a=s.teams[0][0],d=s.teams[1][0];
  assert.deepEqual(onlineDamageRange(view(m,0),witch),damageRange(s,a,d,witch));
 }
});
