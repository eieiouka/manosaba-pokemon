import assert from 'node:assert/strict';
import {initialState} from '../src/ai.js';
import {resolveSequence} from '../src/battle.js';
import {items} from '../src/data.js';

const move=index=>({kind:'move',index});
const make=(id,item)=>{const s=initialState(['noa','sherry','anan'],[id,'hiro','coco'].map((x,i)=>i&&x===id?'nanoka':x));const a=s.teams[1][0],d=s.teams[0][0];a.item=item;a.initialItem=item;a.revealedItem=null;d.hp=d.maxHp=1000;return s;};
const attack=(s,index,fast=false)=>resolveSequence(s,move(2),()=>.5,{opponentAction:move(index),fast});
function check(s,index,item){const steps=attack(s,index),notices=steps.filter(x=>x.itemNotice?.side===1&&x.itemNotice?.item===items[item].name&&x.sound==='activate');assert.equal(notices.length,1);assert.equal(notices[0].state.logs.at(-1),`${items[item].name}の効果で威力が増した！`);assert.equal(notices[0].state.teams[0][0].hp,s.teams[0][0].hp,'reveal before damage');assert.equal(steps.at(-1).state.teams[1][0].revealedItem,item);assert.equal(attack(s,index,true).at(-1).state.teams[1][0].revealedItem,item);return steps.at(-1).state;}
const h=make('hiro','band');const h2=check(h,1,'band');const repeat=attack(h2,1);assert(!repeat.some(x=>x.itemNotice?.item===items.band.name));assert.equal(repeat.at(-1).state.teams[1][0].revealedItem,'band');assert(repeat.at(-1).state.teams[0][0].hp<h2.teams[0][0].hp);
check(make('ema','specs'),1,'specs');check(make('meruru','neverMeltIce'),0,'neverMeltIce');
const dice=attack(make('nanoka','dice'),0);assert(!dice.some(x=>x.itemNotice?.item===items.dice.name));assert.equal(dice.at(-1).state.teams[1][0].revealedItem,null);assert(dice.at(-1).state.logs.includes('6回当たった！'));
const mismatched=attack(make('hiro','specs'),1);assert.equal(mismatched.at(-1).state.teams[1][0].revealedItem,null);
const noBoost=attack(make('ema','scarf'),1);assert.equal(noBoost.at(-1).state.teams[1][0].revealedItem,null);
const immune=initialState(['nanoka','sherry','anan'],['hiro','ema','coco']);const hit=resolveSequence(immune,move(3),()=>.5,{opponentAction:move(1)});assert.equal(hit.at(-1).state.teams[1][0].revealedItem,null);
const vest=make('ema','scarf');vest.teams[0][0].item='vest';vest.teams[0][0].revealedItem=null;
const takeSpecial=s=>resolveSequence(s,move(0),()=>.5,{opponentAction:move(1)});
const v=takeSpecial(vest),notice=v.find(x=>x.itemNotice?.item===items.vest.name);
assert(notice);assert.equal(notice.itemNotice.side,0);assert.equal(notice.state.teams[0][0].hp,vest.teams[0][0].hp);assert.equal(notice.state.logs.at(-1),'とつげきチョッキの効果でダメージが抑えられた！');
const v2=takeSpecial(v.at(-1).state);assert(!v2.some(x=>x.itemNotice?.item===items.vest.name));assert.equal(v2.at(-1).state.teams[0][0].revealedItem,'vest');
const physical=make('hiro','band');physical.teams[0][0].item='vest';assert.equal(resolveSequence(physical,move(0),()=>.5,{opponentAction:move(1)}).at(-1).state.teams[0][0].revealedItem,null);
console.log('Repeated offensive item notices, multi-hit, timing and hidden item checks passed.');
