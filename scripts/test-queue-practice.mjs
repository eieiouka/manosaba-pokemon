import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import React,{act,useCallback,useEffect,useLayoutEffect,useRef,useState} from 'react';
import {create} from 'react-test-renderer';
import {transformWithOxc} from 'vite';
import {roster,types,colors,items,struggle} from '../src/data.js';
import {isPartyReady} from '../src/build-storage.js';
import {learnableMoves} from '../src/build-loadout.js';
import {RELEASES} from '../src/release-notes.js';
import {presenceText} from '../src/presence-count.js';
import {makeTeam} from '../src/battle.js';

// Render the production component with real React hooks. Only its imports at
// UI/network boundaries are injected, so no browser or live PvP service is used.
const filename=new URL('../src/online.jsx',import.meta.url);
const source=(await readFile(filename,'utf8'))
 .replace(/^import .*;\r?\n/gm,'')
 .replace('export function OnlineBattle','function OnlineBattle');
const {code}=await transformWithOxc(source,filename.pathname,{lang:'jsx',jsx:{runtime:'classic'}});
globalThis.IS_REACT_ACT_ENVIRONMENT=true;

const profile={nickname:'Queue test',rating:1000,rank:'モンスターボール4',wins:0,losses:0,draws:0};
const ids=roster.slice(0,6).map(c=>c.id);
const saved={ids,training:{},loadouts:Object.fromEntries(ids.map(id=>{
 const c=roster.find(c=>c.id===id);
 return [id,{ability:c.ability,item:null,moves:learnableMoves(c).slice(0,4).map(m=>m.name)}];
}))};
assert(isPartyReady(saved));

function memoryStorage(){
 const values=new Map();
 return {getItem:key=>values.get(key)??null,setItem:(key,value)=>values.set(key,String(value)),removeItem:key=>values.delete(key)};
}
function fakeClock(){
 let now=100000,id=0;
 const timers=new Map();
 const schedule=(fn,delay,interval=false)=>{
  const key=++id;timers.set(key,{fn,due:now+delay,delay,interval});return key;
 };
 return {
  get now(){return now},
  setTimeout:(fn,delay=0)=>schedule(fn,delay),clearTimeout:key=>timers.delete(key),
  setInterval:(fn,delay)=>schedule(fn,delay,true),clearInterval:key=>timers.delete(key),
  async advance(ms){
   const target=now+ms;
   while(true){
    const next=[...timers].filter(([,timer])=>timer.due<=target).sort((a,b)=>a[1].due-b[1].due||a[0]-b[0])[0];
    if(!next)break;
    const [key,timer]=next;now=timer.due;
    if(timer.interval)timer.due+=timer.delay;else timers.delete(key);
    await act(async()=>{timer.fn();await Promise.resolve()});
   }
   now=target;
  },
  get count(){return timers.size}
 };
}
function text(node){
 if(node==null||typeof node==='boolean')return '';
 if(typeof node==='string'||typeof node==='number')return String(node);
 if(Array.isArray(node))return node.map(text).join('');
 return text(node.children);
}
function deferred(){
 let resolve,reject;
 const promise=new Promise((yes,no)=>{resolve=yes;reject=no});
 return {promise,resolve,reject};
}
async function mount(t,{lowerOnly=false,allowRatedCpu=false,queuedLower=false,restoredToken=null}={}){
 const clock=fakeClock(),storage=memoryStorage(),requests=[];
 if(restoredToken)storage.setItem('manosaba-pvp-token',restoredToken);
 let state={phase:'queue',lowerOnly:queuedLower,waiting:1,code:'',profile},stateError=null,healthPromise=null,titleCount=0;
 const lifecycle={mounts:0,unmounts:0};
 function CpuBattle(props){
  useEffect(()=>{lifecycle.mounts++;return()=>{lifecycle.unmounts++}},[]);
  return React.createElement('section',{'data-cpu-practice':true},
   React.createElement('p',null,props.waitingForMatch?'CPU practice while queued':'CPU only'),
   props.queueError&&React.createElement('p',{role:'alert'},props.queueError),
   React.createElement('button',{onClick:props.onTitle},'待機画面に戻る'));
 }
 const Empty=()=>null;
 const bindings={
  React,useCallback,useEffect,useRef,useState,roster,types,colors,items,struggle,isPartyReady,RELEASES,presenceText,
  sessionStorage:storage,Date:{now:()=>clock.now},
  setTimeout:clock.setTimeout,clearTimeout:clock.clearTimeout,setInterval:clock.setInterval,clearInterval:clock.clearInterval,
  document:{body:{}},createPortal:children=>children,
  MoveButton:Empty,OpponentPartyModal:Empty,AilmentEffect:Empty,StealthRockEffect:Empty,StageMarks:Empty,
  UpdateRequiredModal:()=>React.createElement('p',null,'Update required'),RemovedMovesModal:Empty,
  onlineOpponentPartyEntries:()=>[],onlineDamageRange:()=>null,unlockAttackAudio:()=>{},playAttackSound:()=>{},
  PlayerProfile:Empty,profileKey:()=> 'a'.repeat(64),readProfile:()=>profile,cacheProfile:()=>{},
  request:async(path,token,body)=>{
   requests.push({path,token,body,at:clock.now});
   if(path==='/health')return healthPromise??{ok:true,codes:true,profiles:true,features:['lower-only','queue-rated-cpu','rated-cpu'],version:3,releaseId:RELEASES[0].id};
   if(path==='/queue'){
    if(body.allowRatedCpu){
     state={phase:'selection',matchId:'queue-cpu',side:0,revision:0,selected:false,waiting:false,rated:true,ratedCpu:true,queueRatedCpu:true,
      preview:[ids,[...ids].reverse()],players:[profile,{...profile,nickname:'CPU（レート1000）'}],deadline:clock.now+120000,profile};
     return {token:'queue-token',state,serverNow:clock.now};
    }
    return {token:'queue-token',code:body.code??'',serverNow:clock.now};
   }
   if(path==='/queue-setting'){state={...state,lowerOnly:body.lowerOnly};return {ok:true}}
   if(path==='/state'){
    if(stateError)throw stateError;
    return {...state,serverNow:clock.now};
   }
   if(path==='/leave')return {ok:true,profile};
   if(path==='/select')return {...state,selected:true,selection:body.ids,serverNow:clock.now};
   throw Error('Unexpected request: '+path);
  }
 };
 const OnlineBattle=new Function(...Object.keys(bindings),code+'\nreturn OnlineBattle;')(...Object.values(bindings));
 let renderer;
 await act(async()=>{
  renderer=create(React.createElement(OnlineBattle,{lowerOnly,allowRatedCpu,saved,CpuBattle,onTitle:()=>titleCount++,onBuild:()=>{}}),{
   createNodeMock:()=>({scrollTop:0})
  });
 });
 t.after(async()=>{await act(async()=>renderer.unmount())});
 const button=label=>{
  const match=renderer.root.findAllByType('button').find(node=>text(node)===label);
  assert(match,'Button not found: '+label+'; rendered: '+text(renderer.toJSON()));
  return match;
 };
 return {
  clock,storage,requests,lifecycle,renderer,CpuBattle,button,
  get text(){return text(renderer.toJSON())},
  get cpu(){return renderer.root.findAllByType(CpuBattle)},
  getState:()=>state,
  get titleCount(){return titleCount},
  count:path=>requests.filter(request=>request.path===path).length,
  setState:next=>{state=next;stateError=null},setStateError:error=>{stateError=error},
  holdHealth:promise=>{healthPromise=promise},
  async click(label){await act(async()=>{await button(label).props.onClick()})},
  async join(){await act(async()=>{await button('相手を探す').props.onClick()})},
  selection:()=>({phase:'selection',matchId:'practice-match',side:0,revision:0,selected:false,waiting:false,
   preview:[ids,[...ids].reverse()],players:[profile,{...profile,nickname:'Opponent'}],deadline:clock.now+120000,profile}),
 };
}

test('CPU practice stays optional and queue polling continues without opting in',async t=>{
 const h=await mount(t);
 assert.equal(h.cpu.length,0);
 assert(!h.text.includes('待ちながらCPU戦'));
 await h.join();
 assert(h.text.includes('待ちながらCPU戦'));
 assert.equal(h.cpu.length,0);
 await h.clock.advance(3100);
 assert.equal(h.count('/state'),3);
 assert.equal(h.count('/queue'),1);
 assert.equal(h.count('/leave'),0);
 assert.equal(h.lifecycle.mounts,0);
});

test('CPU practice cannot start before the matchmaking request has joined the queue',async t=>{
 const h=await mount(t),health=deferred();
 h.holdHealth(health.promise);
 let joining;
 await act(async()=>{joining=h.button('相手を探す').props.onClick()});
 assert(h.text.includes('サーバーに接続中'));
 assert(!h.text.includes('待ちながらCPU戦'));
 assert.equal(h.cpu.length,0);
 await act(async()=>{health.resolve({ok:true,codes:true,profiles:true,version:3});await joining});
 assert(h.text.includes('待ちながらCPU戦'));
 assert.equal(h.count('/queue'),1);
});

test('CPU play and return preserve the same queue token and keep heartbeats running',async t=>{
 const h=await mount(t);
 await h.join();
 await h.click('待ちながらCPU戦');
 assert.equal(h.cpu.length,1);
 assert.equal(h.cpu[0].props.saved,saved);
 assert.equal(h.cpu[0].props.waitingForMatch,true);
 await h.clock.advance(3100);
 assert.equal(h.count('/state'),3);
 assert(h.requests.filter(request=>request.path==='/state').every(request=>request.token==='queue-token'));
 await h.click('待機画面に戻る');
 assert.equal(h.cpu.length,0);
 assert(h.text.includes('対戦相手を探しています'));
 assert.equal(h.titleCount,0);
 assert.equal(h.count('/leave'),0);
 assert.equal(h.storage.getItem('manosaba-pvp-token'),'queue-token');
 await h.click('待ちながらCPU戦');
 await h.clock.advance(1000);
 assert.equal(h.lifecycle.mounts,2);
 assert.equal(h.lifecycle.unmounts,1);
 assert.equal(h.count('/queue'),1);
 assert.equal(h.count('/state'),4);
});

test('a match unmounts CPU practice immediately and starts online selection with no automatic picks',async t=>{
 const h=await mount(t);
 await h.join();await h.click('待ちながらCPU戦');
 h.setState(h.selection());
 await h.clock.advance(1000);
 assert.equal(h.cpu.length,0);
 assert.equal(h.lifecycle.unmounts,1);
 assert(h.text.includes('対戦相手が見つかりました'));
 assert(h.text.includes('自分のパーティ　0 / 3'));
 assert.equal(h.button('選出確定').props.disabled,true);
 assert.equal(h.count('/select'),0);
 assert.equal(h.count('/leave'),0);
 assert.equal(h.count('/queue'),1);
 assert.equal(h.storage.getItem('manosaba-pvp-token'),'queue-token');
});

test('temporary polling failure remains visible in practice and recovers without leaving the queue',async t=>{
 const h=await mount(t);
 await h.join();await h.click('待ちながらCPU戦');
 h.setStateError(Object.assign(Error('Temporary connection failure'),{status:503}));
 await h.clock.advance(1000);
 assert.equal(h.cpu.length,1);
 assert.equal(h.cpu[0].props.queueError,'Temporary connection failure');
 h.setState({phase:'queue',waiting:1,code:''});
 await h.clock.advance(1000);
 assert.equal(h.cpu.length,1);
 assert.equal(h.cpu[0].props.queueError,'');
 assert.equal(h.lifecycle.mounts,1);
 assert.equal(h.count('/leave'),0);
});

test('expired matchmaking stops CPU practice, clears the token, and stops further state requests',async t=>{
 const h=await mount(t);
 await h.join();await h.click('待ちながらCPU戦');
 h.setStateError(Object.assign(Error('接続が切れました'),{status:401}));
 await h.clock.advance(1000);
 assert.equal(h.cpu.length,0);
 assert.equal(h.lifecycle.unmounts,1);
 assert(h.text.includes('接続の有効期限が切れました'));
 assert.equal(h.storage.getItem('manosaba-pvp-token'),null);
 await h.clock.advance(3000);
 assert.equal(h.count('/state'),1);
 assert.equal(h.count('/leave'),0);
});

test('online rematch requires a new CPU opt-in even if the previous queue used practice',async t=>{
 const h=await mount(t,{lowerOnly:true});
 await h.join();await h.click('待ちながらCPU戦');
 const selection=h.selection();h.setState(selection);
 await h.clock.advance(1000);
 h.setState({...selection,phase:'finished',revision:1,deadline:null,rated:false,result:{winner:0,reason:'対戦終了'}});
 await h.clock.advance(1000);
 await h.click('再戦');
 assert.equal(h.cpu.length,0);
 assert(h.text.includes('待ちながらCPU戦'));
 assert.equal(h.count('/queue'),2);
 assert(h.requests.filter(r=>r.path==='/queue').every(r=>r.body.lowerOnly===true));
 assert.equal(h.count('/leave'),1);
});

test('a restored queue can opt into practice without creating another queue session',async t=>{
 const h=await mount(t,{restoredToken:'restored-queue-token'});
 assert(h.text.includes('待ちながらCPU戦'));
 assert.equal(h.cpu.length,0);
 await h.click('待ちながらCPU戦');
 await h.clock.advance(2100);
 assert.equal(h.cpu.length,1);
 assert.equal(h.count('/queue'),0);
 assert.equal(h.count('/state'),3);
 assert(h.requests.filter(request=>request.path==='/state').every(request=>request.token==='restored-queue-token'));
});

test('lower setting is included only when requested and fails closed on old servers',async t=>{
 const h=await mount(t,{lowerOnly:true});await h.join();
 assert.equal(h.requests.find(r=>r.path==='/queue').body.lowerOnly,true);
 const old=await mount(t,{lowerOnly:true});
 old.holdHealth(Promise.resolve({ok:true,codes:true,profiles:true,version:3}));
 await old.join();assert.equal(old.count('/queue'),0);
});

test('fresh page resets a restored lower-only queue in place',async t=>{
 const h=await mount(t,{restoredToken:'restored-queue-token',queuedLower:true});
 assert.equal(h.count('/queue-setting'),1);
 assert.equal(h.requests.find(r=>r.path==='/queue-setting').body.lowerOnly,false);
 assert.equal(h.count('/leave'),0);
 assert(h.text.includes('ふつう'));
});

test('opt-in opens a rated CPU game on the same queue, and immediately clears its selection and animation on PvP matching',async t=>{
 const h=await mount(t,{lowerOnly:true,allowRatedCpu:true});
 await h.join();
 assert.equal(h.requests.find(r=>r.path==='/queue').body.allowRatedCpu,true);
 assert.equal(h.requests.find(r=>r.path==='/queue').body.lowerOnly,true);
 assert(h.text.includes('CPUとのレート戦'));
 const cpu=h.getState(),own=makeTeam(ids.slice(0,3)),enemy={...own[0],hpPercent:100};
 const battle={turn:2,own,ownActive:0,enemy,logs:['CPU戦の演出'],pending:false};
 const playing={...cpu,phase:'battle',revision:5,selected:true,selection:ids.slice(0,3),battle,allowed:[{kind:'move',index:0}],
  animation:{id:2,frames:[{battle,delay:5000,sound:null}]},deadline:h.clock.now+90000};
 h.setState(playing);await h.clock.advance(1000);
 assert(h.text.includes('演出中'));
 assert(h.text.includes('CPU戦の演出'));
 h.setState({...h.selection(),rated:true,ratedCpu:false,queueRatedCpu:false,revision:0});
 await h.clock.advance(1000);
 assert(h.text.includes('対戦相手が見つかりました'));
 assert(h.text.includes('自分のパーティ　0 / 3'));
 assert(!h.text.includes('CPU戦の演出'));
 assert(!h.text.includes('演出中'));
 assert.equal(h.button('選出確定').props.disabled,true);
 assert.equal(h.count('/queue'),1);assert.equal(h.count('/leave'),0);
 // A stale response from the discarded CPU game cannot overwrite PvP.
 h.setState(playing);await h.clock.advance(1000);
 assert(h.text.includes('対戦相手が見つかりました'));
 assert(!h.text.includes('CPU戦の演出'));
 h.setState({...h.selection(),queueRatedCpu:false,ratedCpu:false});await h.clock.advance(6000);
 assert(!h.text.includes('CPU戦の演出'));
});
test('rated CPU queue rematch keeps the opt-in and does not start standalone CPU',async t=>{
 const h=await mount(t,{allowRatedCpu:true});
 await h.join();const s=h.getState();
 h.setState({...s,phase:'finished',revision:2,deadline:null,result:{winner:0,reason:'対戦終了'}});
 await h.clock.advance(1000);await h.click('再戦');
 const requests=h.requests.filter(r=>r.path==='/queue');
 assert.equal(requests.length,2);assert.equal(requests[1].body.allowRatedCpu,true);assert.equal(requests[1].body.ratedCpu,undefined);
});
test('checkbox opens the existing rated CPU dialog; only OK opts in and direct mode stays independent',async t=>{
 const main=await readFile(new URL('../src/main.jsx',import.meta.url),'utf8');
 const component=main.slice(main.indexOf('function TitleScreen('),main.indexOf('function BuilderPressButton('));
 const {code}=await transformWithOxc(component,'title-test.jsx',{lang:'jsx',jsx:{runtime:'classic'}});
 const open=new Set();let direct=0;
 const bindings={React,useState,useLayoutEffect,useRef,presenceText,PlayerProfile:()=>null,PatchNotes:()=>null,
  window:{innerWidth:920,innerHeight:640,addEventListener(){},removeEventListener(){}},document:{body:{}},createPortal:x=>x};
 const TitleScreen=new Function(...Object.keys(bindings),code+'\nreturn TitleScreen;')(...Object.values(bindings));
 function Host(){
  const [enabled,setEnabled]=useState(false);
  return React.createElement(TitleScreen,{lowerOnly:false,setLowerOnly(){},allowRatedCpu:enabled,setAllowRatedCpu:setEnabled,onRatedCpu:()=>direct++});
 }
 let tree;
 await act(async()=>{tree=create(React.createElement(Host),{createNodeMock:element=>{
  const id=element.props['aria-labelledby'];
  return {showModal:()=>open.add(id),close:()=>open.delete(id),querySelector:()=>null};
 }})});
 t.after(async()=>{await act(async()=>tree.unmount())});
 const checkbox=()=>tree.root.findByType('input');
 const dialog=()=>tree.root.findAllByType('dialog').find(d=>d.props['aria-labelledby']==='rated-cpu-title');
 const dialogButton=label=>dialog().findAllByType('button').find(b=>text(b)===label);
 assert.equal(checkbox().props.checked,false);
 await act(async()=>checkbox().props.onChange({target:{checked:true}}));
 assert(open.has('rated-cpu-title'));assert.equal(checkbox().props.checked,false);
 assert(text(dialog()).includes('レート1000'));assert(text(dialog()).includes('中断したCPU戦'));
 await act(async()=>dialogButton('戻る').props.onClick());
 assert.equal(checkbox().props.checked,false);assert.equal(direct,0);
 await act(async()=>checkbox().props.onChange({target:{checked:true}}));
 await act(async()=>dialogButton('OK').props.onClick());assert.equal(checkbox().props.checked,true);assert.equal(direct,0);
 await act(async()=>checkbox().props.onChange({target:{checked:false}}));assert.equal(checkbox().props.checked,false);
 const dedicated=tree.root.findAllByType('button').find(b=>text(b).startsWith('レートCPU戦'));
 await act(async()=>dedicated.props.onClick());await act(async()=>dialogButton('OK').props.onClick());
 assert.equal(direct,1);assert.equal(checkbox().props.checked,false);
});
