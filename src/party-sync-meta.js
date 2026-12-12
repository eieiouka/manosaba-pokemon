import {normalizePartyBundle} from './build-storage.js';
import {decidePartySync} from './party-sync-policy.js';

export const PARTY_SYNC_META_KEY='manosaba-party-sync-meta-v1';
export const PARTY_SYNC_PENDING_LIMIT=16;
const validRevision=n=>Number.isSafeInteger(n)&&n>=0;
const text=bundle=>JSON.stringify(normalizePartyBundle(bundle));
const storedText=value=>{
 try{return typeof value==='string'?text(JSON.parse(value)):null}catch{return null}
};
const empty=key=>({key,base:null,revision:0,pending:[]});

// Normalize saved bases as well as live bundles: balance updates can rename or
// retire moves without either device having edited the shared construction.
export function readPartySyncMeta(key,storage=globalThis.localStorage){
 try{
  const raw=JSON.parse(storage.getItem(PARTY_SYNC_META_KEY));
  if(raw?.key!==key)return empty(key);
  const base=storedText(raw.base),seen=new Set();
  const pending=(Array.isArray(raw.pending)?raw.pending.slice(-PARTY_SYNC_PENDING_LIMIT):[]).flatMap(entry=>{
   if(!entry||typeof entry.id!=='string'||!entry.id||seen.has(entry.id)||!validRevision(entry.revision))return [];
   const bundle=storedText(entry.bundle);
   if(bundle===null)return [];
   seen.add(entry.id);return [{id:entry.id,revision:entry.revision,bundle}];
  });
  return {key,base,revision:base!==null&&validRevision(raw.revision)?raw.revision:0,pending};
 }catch{return empty(key)}
}

function writeMeta(meta,storage){
 const serialized=JSON.stringify(meta);
 if(storage.getItem(PARTY_SYNC_META_KEY)!==serialized)storage.setItem(PARTY_SYNC_META_KEY,serialized);
 return meta;
}

const staleReply=(meta,base,revision)=>revision<meta.revision||revision===meta.revision&&meta.base!==null&&base!==meta.base;

// A read-only guard immediately before applying a pulled bundle. Do not record
// its ACK yet: a failed/rolled-back import must leave the old baseline intact.
export function isPartySyncReplyStale({key,bundle,revision,storage=globalThis.localStorage}){
 if(!validRevision(revision)||revision<1)throw Error('共通構築を確認できませんでした');
 const base=text(bundle),meta=readPartySyncMeta(key,storage);
 return staleReply(meta,base,revision);
}

// Record the attempt before POST. A timeout/503 can occur after the server has
// committed it; several tabs or retries may have different unacknowledged edits.
export function beginPartySyncUpload({key,bundle,revision,storage=globalThis.localStorage,id=globalThis.crypto.randomUUID()}){
 if(!validRevision(revision))throw Error('構築の更新番号が不正です');
 const meta=readPartySyncMeta(key,storage);
 if(revision<meta.revision)return {stale:true,meta};
 const attempt={id,revision,bundle:text(bundle)};
 // Keep storage bounded during an outage. An older lost proof may require a
 // manual choice, but never justifies overwriting an unrecognized remote edit.
 writeMeta({...meta,pending:[...meta.pending,attempt].slice(-PARTY_SYNC_PENDING_LIMIT)},storage);
 return {stale:false,attempt};
}

// Only a definitive rejection of this POST removes its attempt. An uncertain
// network/server failure must keep the evidence for the next load or reload.
export function rejectPartySyncUpload({key,id,storage=globalThis.localStorage}){
 const meta=readPartySyncMeta(key,storage);
 if(!meta.pending.some(entry=>entry.id===id))return meta;
 return writeMeta({...meta,pending:meta.pending.filter(entry=>entry.id!==id)},storage);
}

// Always reread shared storage. A delayed ACK from another tab must not lower
// the baseline revision or erase attempts based on a newer acknowledged state.
export function rememberPartySync({key,bundle,revision,id=null,storage=globalThis.localStorage}){
 if(!validRevision(revision)||revision<1)throw Error('共通構築を確認できませんでした');
 const base=text(bundle),meta=readPartySyncMeta(key,storage);
 if(staleReply(meta,base,revision))return {stale:true,meta};
 const pending=meta.pending.filter(entry=>entry.id!==id&&entry.revision>=revision);
 return {stale:false,meta:writeMeta({key,base,revision,pending},storage)};
}

// Call only after the load completes and the local snapshot is still current.
// A pending snapshot is an ACK only at its expected next revision: matching an
// old upload's contents at an unrelated later revision could be a remote edit.
export function preparePartySync({key,local,remote,hasLocal=true,choice=null,storage=globalThis.localStorage}){
 if(!validRevision(remote?.revision)||(remote.revision>0&&!remote.bundle)||remote.revision===0&&remote.bundle)throw Error('共通構築を確認できませんでした');
 const cloud=remote.bundle?normalizePartyBundle(remote.bundle):null,cloudText=cloud?JSON.stringify(cloud):null;
 let meta=readPartySyncMeta(key,storage);
 if(remote.revision<meta.revision)return {action:'retry',cloud,meta};
 const pendingMatch=cloudText!==null&&meta.pending.some(entry=>entry.bundle===cloudText&&entry.revision+1===remote.revision);
 if(cloudText!==null&&(pendingMatch||cloudText===meta.base)){
  const remembered=rememberPartySync({key,bundle:cloud,revision:remote.revision,storage});
  if(remembered.stale)return {action:'retry',cloud,meta:remembered.meta};
  meta=remembered.meta;
 }
 return {action:decidePartySync({local:text(local),remote:cloudText,base:meta.base,hasLocal,choice}),cloud,meta};
}
