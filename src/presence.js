import {useEffect,useState} from 'react';
import {request} from './profile.jsx';
let id,seq=0;
const tabKey='manosaba-presence-tab-v1';
function initTab(){
 if(id)return;
 // New tabs can inherit a copy of sessionStorage. Only resume on reload.
 try{
  if(globalThis.performance?.getEntriesByType?.('navigation')[0]?.type==='reload'){
   const last=JSON.parse(globalThis.sessionStorage.getItem(tabKey));
   if(/^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(last?.id)&&Number.isSafeInteger(last.seq)&&last.seq>0&&last.seq<Number.MAX_SAFE_INTEGER){
    id=last.id;seq=last.seq;return;
   }
  }
 }catch{/* Storage may be disabled. */}
 id=crypto.randomUUID();
}
export function usePresence(mode){
 const [total,setTotal]=useState(null);
 useEffect(()=>{
  if(!globalThis.crypto?.randomUUID)return;
  initTab();
  let cancelled=false;
  const ping=async()=>{
   if(cancelled)return;
   const state=document.visibilityState==='hidden'?'hidden':mode;
   const current=++seq;
   try{globalThis.sessionStorage.setItem(tabKey,JSON.stringify({id,seq}))}catch{/* Keep counting in memory. */}
   try{
    const data=await request('/presence',null,{id,mode:state,seq:current},12000);
    if(!cancelled&&current===seq)setTotal(data.ok===true&&Number.isSafeInteger(data.total)&&data.total>=0?data.total:null);
   }catch{if(!cancelled&&current===seq)setTotal(null)}
  };
  ping();const timer=setInterval(()=>{if(document.visibilityState!=='hidden')ping()},15000);
  document.addEventListener('visibilitychange',ping);
  return()=>{cancelled=true;clearInterval(timer);document.removeEventListener('visibilitychange',ping)};
 },[mode]);
 return total;
}

