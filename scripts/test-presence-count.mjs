import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import React,{act,useEffect,useState} from 'react';
import {create} from 'react-test-renderer';
import {presenceText} from '../src/presence-count.js';

// Use the production hook and real React effects; inject only its browser and
// network boundaries so the tests never register a visitor on a live server.
const source=(await readFile(new URL('../src/presence.js',import.meta.url),'utf8'))
 .replace(/^import .*;\r?\n/gm,'').replace(/^export\s+/gm,'');
globalThis.IS_REACT_ACT_ENVIRONMENT=true;

async function mount(t,mode='title',env={}){
 const requests=[],intervals=new Map(),listeners=new Set(),renders=[];
 let timerId=0;
 const document={
  visibilityState:'visible',
  addEventListener(type,fn){assert.equal(type,'visibilitychange');listeners.add(fn)},
  removeEventListener(type,fn){assert.equal(type,'visibilitychange');listeners.delete(fn)}
 };
 const crypto={randomUUID:()=> '00000000-0000-4000-8000-000000000001'};
 const bindings={
  useEffect,useState,crypto,globalThis:{crypto,...env},document,
  setInterval(fn,delay){const id=++timerId;intervals.set(id,{fn,delay});return id},
  clearInterval:id=>intervals.delete(id),
  request(path,token,body,timeout){
   let resolve,reject;
   const promise=new Promise((yes,no)=>{resolve=yes;reject=no});
   requests.push({path,token,body,timeout,resolve,reject});
   return promise;
  }
 };
 const usePresence=new Function(...Object.keys(bindings),source+'\nreturn usePresence;')(...Object.values(bindings));
 function Probe({mode}){
  const total=usePresence(mode);renders.push(total);
  return React.createElement('output',{'data-total':total},presenceText(total));
 }
 let renderer,mounted=true;
 await act(async()=>{renderer=create(React.createElement(Probe,{mode}))});
 const unmount=async()=>{if(mounted){mounted=false;await act(async()=>renderer.unmount())}};
 t.after(unmount);
 return {
  requests,intervals,listeners,renders,document,renderer,unmount,
  get total(){return renderer.root.findByType('output').props['data-total']},
  get text(){return renderer.root.findByType('output').children.join('')},
  async mode(next){await act(async()=>renderer.update(React.createElement(Probe,{mode:next})))},
  async tick(){await act(async()=>{for(const {fn} of [...intervals.values()])fn()})},
  async answer(index,data){await act(async()=>{requests[index].resolve(data);await Promise.resolve()})},
  async fail(index){await act(async()=>{requests[index].reject(Error('network unavailable'));await Promise.resolve()})}
 };
}

test('presence displays confirmed zero and nonzero totals while keeping one heartbeat',async t=>{
 const h=await mount(t);
 assert.equal(h.total,null);
 assert.equal(h.text,'滞在人数 —');
 assert.equal(h.requests.length,1);
 assert.equal(h.requests[0].path,'/presence');
 assert.equal(h.requests[0].token,null);
 assert.equal(h.requests[0].body.mode,'title');
 assert.equal(h.intervals.size,1);
 assert.equal(h.listeners.size,1);
 assert.equal([...h.intervals.values()][0].delay,15000);
 await h.answer(0,{ok:true,total:0});
 assert.equal(h.total,0);
 assert.equal(h.text,'滞在人数 0人');
 await h.tick();
 await h.answer(1,{ok:true,total:7});
 assert.equal(h.total,7);
 assert.equal(h.text,'滞在人数 7人');
 assert.equal(h.requests[1].body.id,h.requests[0].body.id);
 assert(h.requests[1].body.seq>h.requests[0].body.seq);
});

test('old mode responses and older overlapping failures cannot replace the latest total',async t=>{
 const h=await mount(t);
 await h.mode('online');
 assert.equal(h.requests.length,2);
 assert.equal(h.requests[1].body.mode,'online');
 assert.equal(h.requests[1].body.id,h.requests[0].body.id);
 assert.equal(h.intervals.size,1);
 assert.equal(h.listeners.size,1);
 await h.answer(1,{ok:true,total:9});
 await h.answer(0,{ok:true,total:1});
 assert.equal(h.total,9);
 await h.tick();await h.tick();
 await h.answer(3,{ok:true,total:5});
 await h.fail(2);
 assert.equal(h.total,5);
});

test('missing, invalid, unsuccessful, or failed responses never fabricate a zero count',async t=>{
 const h=await mount(t);
 await h.answer(0,{ok:true,total:8});
 assert.equal(h.total,8);
 const invalid=[{ok:true},{ok:false,total:0},{ok:true,total:-1},{ok:true,total:1.5},{ok:true,total:'0'},null];
 for(const data of invalid){
  await h.tick();await h.answer(h.requests.length-1,data);
  assert.equal(h.total,null);
  assert.equal(h.text,'滞在人数 —');
 }
 await h.tick();await h.answer(h.requests.length-1,{ok:true,total:4});
 assert.equal(h.total,4);
 await h.tick();await h.fail(h.requests.length-1);
 assert.equal(h.total,null);
 assert.equal(h.text,'滞在人数 —');
});

test('unmount removes heartbeat listeners and rejects late callbacks and responses',async t=>{
 const h=await mount(t);
 const lateInterval=[...h.intervals.values()][0].fn,lateVisibility=[...h.listeners][0];
 const renders=h.renders.length;
 await h.unmount();
 assert.equal(h.intervals.size,0);
 assert.equal(h.listeners.size,0);
 await act(async()=>{lateInterval();lateVisibility();h.requests[0].resolve({ok:true,total:12});await Promise.resolve()});
 assert.equal(h.requests.length,1);
 assert.equal(h.renders.length,renders);
 assert.equal(h.renderer.toJSON(),null);
});

test('reload resumes the same tab and sequence, ordinary navigation ignores inherited storage',async t=>{
 let saved;
 const env={sessionStorage:{getItem:()=>saved,setItem:(_,v)=>{saved=v}},
  performance:{getEntriesByType:()=>[{type:'reload'}]}};
 const a=await mount(t,'builder',env);
 a.document.visibilityState='hidden';
 await act(async()=>{for(const ping of a.listeners)await Promise.resolve(void ping())});
 assert.equal(a.requests[1].body.mode,'hidden');
 await a.tick();assert.equal(a.requests.length,2);
 await a.unmount();
 const b=await mount(t,'title',env);
 assert.equal(b.requests[0].body.id,a.requests[0].body.id);
 assert.equal(b.requests[0].body.seq,3);
 await b.unmount();
 const c=await mount(t,'title',{...env,performance:{getEntriesByType:()=>[{type:'navigate'}]}});
 assert.equal(c.requests[0].body.seq,1);
});
