import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import React,{act,useState,useLayoutEffect,useEffect,useCallback,useRef} from 'react';
import {create} from 'react-test-renderer';
import {transformWithOxc} from 'vite';
import {items,struggle} from '../src/data.js';
import {startSequence as startEngine,makeTeam,canUseMove} from '../src/battle.js';
import {canPrepareCpu} from '../src/cpu-request.js';
import {presenceText} from '../src/presence-count.js';

globalThis.IS_REACT_ACT_ENVIRONMENT=true;
const source=await readFile(new URL('../src/main.jsx',import.meta.url),'utf8');
const component=source.slice(source.indexOf('function BattleApp('),source.indexOf('\nfunction TitleScreen('));
const {code}=await transformWithOxc(component,'battle-app-test.jsx',{jsx:{runtime:'classic'},lang:'jsx'});
const element=React.createElement;

function harness(){
 const tasks=new Map(),sounds=[],requests=[],starts=[],resolved=[];
 let nextId=0;
 const clock={
  set(fn){const id=++nextId;tasks.set(id,fn);return id},
  clear(id){tasks.delete(id)},
  runAll(){let limit=100;while(tasks.size){assert(limit-->0,'playback did not finish');const [id,fn]=tasks.entries().next().value;tasks.delete(id);fn()}},
  get size(){return tasks.size},
  get first(){return tasks.values().next().value}
 };
 const player=makeTeam(['hiro','sherry','nanoka','noa','ema','coco']);
 const opponent=makeTeam(['noa','ema','coco','hiro','sherry','nanoka']);
 const empty=()=>null;
 const bindings={
  React,useState,useLayoutEffect,useEffect,useCallback,useRef,AbortController,presenceText,
  window:{innerWidth:920,innerHeight:640,addEventListener(){},removeEventListener(){}},
  playerParty:()=>player,strongParty:()=>opponent,canPrepareCpu,
  chooseForBattle(state,{signal}){
   let resolve;
   const promise=new Promise(done=>{resolve=done});
   requests.push({state,signal,resolve});
   // Deliberately allow a late resolution after abort to exercise the
   // component's own guard as well as worker cancellation.
   return promise;
  },
  setTimeout:fn=>clock.set(fn),clearTimeout:id=>clock.clear(id),
  unlockAttackAudio(){},playAttackSound:sound=>sounds.push(sound),
  startSequence(ids,enemy,preview){
   const state=startEngine(ids,enemy,preview).at(-1).state;
   starts.push(state);
   return [{state:{...state,logs:[...state.logs,'準備中']},sound:'entry',delay:20},{state,delay:20}];
  },
  resolveSequence(state,action){
   resolved.push({state,action});
   return [{state:{...state,logs:[...state.logs,'攻撃中']},sound:'hit',delay:20},{state:{...state,winner:0},sound:'victory',delay:20}];
  },
  expertReserve:empty,draftTeam:(_ids,party)=>party.slice(0,3).map(c=>c.id),partyBuilds:()=>({}),isTrapped:()=>false,
  SelectionTimer:empty,BattleTimer:empty,
  SelectionCard:({c,onSelect})=>element('button',{'data-character':c.id,onClick:()=>onSelect(c.id)},c.short),
  MoveButton:({m,onUse,disabled})=>element('button',{'data-move':m.name,onClick:onUse,disabled},m.name),
  Portrait:empty,Type:empty,AilmentEffect:empty,StealthRockEffect:empty,StageMarks:empty,
  SurrenderModal:empty,OpponentPartyModal:empty,InfoModal:empty,
  items,struggle,canUseMove,damageRange:()=>[1,1]
 };
 const BattleApp=new Function(...Object.keys(bindings),code+'\nreturn BattleApp;')(...Object.values(bindings));
 return {BattleApp,clock,sounds,requests,starts,resolved};
}

const button=(tree,label)=>tree.root.findAllByType('button').find(node=>node.children.join('')===label);
async function click(node){assert(node);await act(async()=>{node.props.onClick()})}
async function begin(tree){
 for(const id of ['hiro','sherry','nanoka'])await click(tree.root.findByProps({'data-character':id}));
 await click(button(tree,'対戦開始'));
}

test('returning from waiting CPU play cancels thinking and discards an action that resolves after unmount',async()=>{
 const h=harness();let tree;
 function Host(){const [show,setShow]=useState(true);return show?element(h.BattleApp,{saved:{},waitingForMatch:true,onTitle:()=>setShow(false)}):element('p',null,'待機画面')}
 await act(async()=>{tree=create(element(Host))});
 try{
  await begin(tree);
  await act(async()=>h.clock.runAll());
  assert.equal(h.requests.length,1,'the prefetched action should be reused');
  await click(tree.root.findAllByType('button').find(node=>node.props['data-move']));
  assert.equal(h.resolved.length,0,'the action must wait for the CPU');
  await click(button(tree,'待機画面に戻る'));
  assert.equal(h.requests[0].signal.aborted,true);
  assert.equal(h.clock.size,0);
  const sounds=h.sounds.length;
  await act(async()=>{h.requests[0].resolve({kind:'move',index:0});await Promise.resolve()});
  assert.equal(h.resolved.length,0,'the abandoned battle must not resume');
  assert.equal(h.sounds.length,sounds);
  assert.equal(h.clock.size,0);
  assert.equal(tree.root.findByType('p').children.join(''),'待機画面');
 }finally{await act(async()=>tree.unmount())}
});

test('a matched opponent can unmount CPU playback immediately without late sounds or timers',async()=>{
 const h=harness();let tree;
 await act(async()=>{tree=create(element(h.BattleApp,{saved:{},waitingForMatch:true,onTitle(){}}))});
 try{
  await begin(tree);
  assert(h.clock.size>0);
  const lateFrame=h.clock.first,sounds=h.sounds.length;
  await act(async()=>tree.update(element('p',null,'対人戦の選出')));
  assert.equal(h.clock.size,0);
  assert.equal(h.requests[0].signal.aborted,true);
  await act(async()=>{lateFrame();h.requests[0].resolve({kind:'move',index:0});await Promise.resolve()});
  assert.equal(h.sounds.length,sounds);
  assert.equal(h.clock.size,0);
  assert.equal(h.resolved.length,0);
  assert.equal(tree.root.findByType('p').children.join(''),'対人戦の選出');
 }finally{await act(async()=>tree.unmount())}
});

test('completed waiting CPU battles can restart with a fresh selection and request',async()=>{
 const h=harness();let tree;
 await act(async()=>{tree=create(element(h.BattleApp,{saved:{},waitingForMatch:true,onTitle(){}}))});
 try{
  await begin(tree);
  await act(async()=>h.clock.runAll());
  await click(tree.root.findAllByType('button').find(node=>node.props['data-move']));
  await act(async()=>{h.requests[0].resolve({kind:'move',index:0});await Promise.resolve()});
  await act(async()=>h.clock.runAll());
  assert.equal(h.resolved.length,1);
  assert(button(tree,'再戦'));
  await click(button(tree,'再戦'));
  assert.equal(h.clock.size,0);
  assert.equal(h.requests[0].signal.aborted,true);
  assert.equal(button(tree,'対戦開始').props.disabled,true,'a rematch needs a fresh selection');
  await begin(tree);
  await act(async()=>h.clock.runAll());
  assert.equal(h.starts.length,2);
  assert.equal(h.requests.length,2);
  assert.notEqual(h.requests[1].state,h.requests[0].state);
  assert.equal(h.requests[1].signal.aborted,false);
 }finally{await act(async()=>tree.unmount())}
 assert.equal(h.requests[1].signal.aborted,true);
 assert.equal(h.clock.size,0);
});
