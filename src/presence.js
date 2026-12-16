import {useEffect,useState} from 'react';
import {request} from './profile.jsx';
let id,seq=0;
export function usePresence(mode){
 const [total,setTotal]=useState(null);
 useEffect(()=>{
  if(!globalThis.crypto?.randomUUID)return;
  id??=crypto.randomUUID();
  let cancelled=false;
  const ping=async()=>{
   if(cancelled)return;
   const state=document.visibilityState==='hidden'?'hidden':mode;
   const current=++seq;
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

