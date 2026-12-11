import {useEffect} from 'react';
import {request} from './profile.jsx';
let id,seq=0;
export function usePresence(mode){
 useEffect(()=>{
  if(!globalThis.crypto?.randomUUID)return;
  id??=crypto.randomUUID();
  const ping=()=>{
   const state=document.visibilityState==='hidden'?'hidden':mode;
   void request('/presence',null,{id,mode:state,seq:++seq},12000).catch(()=>{});
  };
  ping();const timer=setInterval(()=>{if(document.visibilityState!=='hidden')ping()},15000);
  document.addEventListener('visibilitychange',ping);
  return()=>{clearInterval(timer);document.removeEventListener('visibilitychange',ping)};
 },[mode]);
}
