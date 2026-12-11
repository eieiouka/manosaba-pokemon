import {roster} from './data.js';
import {learnableMoves,normalizeLoadout,normalizeTeamLoadouts,hasUnavailableSelection,removeRetiredMoves,isUpdateRemovedSlot} from './build-loadout.js';
import {normalizeTraining} from './training.js';

export const BUILD_STORAGE_KEY='manosaba-pokemon-party-v1';
export const PARTY_SLOT_COUNT=9;
export const ACTIVE_PARTY_SLOT_KEY='manosaba-pokemon-active-party-slot-v1';

function notifyPartyChange(storage){
 if(storage===undefined&&typeof window!=='undefined')window.dispatchEvent(new Event('manosaba-party-change'));
}
function validSlot(slot){return Number.isInteger(slot)&&slot>=1&&slot<=PARTY_SLOT_COUNT}
function partyStorageKey(slot){
 if(!validSlot(slot))throw Error('Invalid party slot');
 return slot===1?BUILD_STORAGE_KEY:BUILD_STORAGE_KEY+'-slot-'+slot;
}
export const PARTY_NAME_MAX_LENGTH=20;
function partyNameKey(slot){return partyStorageKey(slot)+'-name'}
function normalizePartyName(name,slot){
 const clean=typeof name==='string'?name.trim().replace(/[\r\n\t]+/g,' '):'';
 return Array.from(clean).slice(0,PARTY_NAME_MAX_LENGTH).join('')||`構築${slot}`;
}
export function readPartyName(slot,storage){
 if(!validSlot(slot))throw Error('Invalid party slot');
 try{return normalizePartyName((storage??globalThis.localStorage).getItem(partyNameKey(slot)),slot)}
 catch{return `構築${slot}`}
}
export function savePartyName(slot,name,storage){
 if(!validSlot(slot))throw Error('Invalid party slot');
 const normalized=normalizePartyName(name,slot);
 (storage??globalThis.localStorage).setItem(partyNameKey(slot),normalized);
 notifyPartyChange(storage);
 return normalized;
}
export function readActivePartySlot(storage){
 try{
  const slot=Number((storage??globalThis.localStorage).getItem(ACTIVE_PARTY_SLOT_KEY));
  return validSlot(slot)?slot:1;
 }catch{return 1}
}
export function setActivePartySlot(slot,storage){
 if(!validSlot(slot))throw Error('Invalid party slot');
 (storage??globalThis.localStorage).setItem(ACTIVE_PARTY_SLOT_KEY,String(slot));
 notifyPartyChange(storage);
 return slot;
}

export function createEmptyParty(){
 return {
  ids:[],
  training:Object.fromEntries(roster.map(c=>[c.id,{points:Array(6).fill(0),nature:Array(6).fill(100)}])),
  loadouts:Object.fromEntries(roster.map(c=>[c.id,{ability:c.ability,moves:Array(4).fill(null),item:null}]))
 };
}

export function repairSavedParty(storage,slot=readActivePartySlot(storage)){
 const store=storage??globalThis.localStorage;
 const key=partyStorageKey(slot);
 try{
  const raw=JSON.parse(store.getItem(key)??'null');
  const {party,removed}=removeRetiredMoves(raw);
  if(removed.length)store.setItem(key,JSON.stringify(party));
  return {party:readSavedParty(store,slot),removed};
 }catch{return {party:readSavedParty(store,slot),removed:[],failed:true}}
}
export function savedPartyNeedsUpdate(storage,slot=readActivePartySlot(storage)){
 try{return hasUnavailableSelection(JSON.parse((storage??globalThis.localStorage).getItem(partyStorageKey(slot))??'null'))}
 catch{return false}
}
export function readSavedParty(storage,slot=readActivePartySlot(storage)){
 const empty=createEmptyParty();
 try{
  const saved=JSON.parse((storage??globalThis.localStorage).getItem(partyStorageKey(slot))??'null');
  const raw=Array.isArray(saved)?saved:saved?.ids;
  const ids=Array.isArray(raw)?[...new Set(raw)].filter(id=>roster.some(c=>c.id===id)).slice(0,6):[];
  const selected=new Set(ids);
  // Keep legacy saved teams playable, while new characters start with blank builds.
  const training=Object.fromEntries(roster.map(c=>[c.id,normalizeTraining(c,saved?.training?.[c.id]??(selected.has(c.id)?undefined:empty.training[c.id]))]));
  const loadouts=Object.fromEntries(roster.map(c=>[c.id,normalizeLoadout(c,saved?.loadouts?.[c.id]??(selected.has(c.id)?undefined:empty.loadouts[c.id]))]));
  return {ids,training,loadouts:{...loadouts,...normalizeTeamLoadouts(ids,loadouts)},...(saved?.updateRemovedSlots?{updateRemovedSlots:saved.updateRemovedSlots}:{})};
 }catch{return empty;}
}

export function resetSavedParty(storage,slot=readActivePartySlot(storage)){
 (storage??globalThis.localStorage).removeItem(partyStorageKey(slot));
 notifyPartyChange(storage);
 return createEmptyParty();
}

export function isPartyReady(party){
 const ids=party?.ids;
 return Array.isArray(ids)&&ids.length===6&&new Set(ids).size===6&&ids.every(id=>{
  const character=roster.find(c=>c.id===id);
  const moves=party.loadouts?.[id]?.moves;
  if(!character||!Array.isArray(moves)||moves.length!==4)return false;
  const nonempty=moves.filter(m=>m!==null);if(new Set(nonempty).size!==nonempty.length)return false;
  const pool=learnableMoves(character);
  return moves.every((name,i)=>name===null?isUpdateRemovedSlot(party,id,i):typeof name==='string'&&pool.some(move=>move.name===name));
 });
}

 // Explicit saves retain training and loadouts for every character, not only
 // the current six. Keep the existing key/schema across balance updates.
export function saveParty(party,storage,slot=readActivePartySlot(storage)){
 const ids=party?.ids;
 // Saving a draft and entering a battle have different requirements.
 if(!Array.isArray(ids)||ids.length>6||new Set(ids).size!==ids.length||ids.some(id=>!roster.some(c=>c.id===id)))throw Error('Invalid party');
 const training=Object.fromEntries(roster.map(c=>[c.id,normalizeTraining(c,party.training?.[c.id]??{points:Array(6).fill(0),nature:Array(6).fill(100)})]));
 const loadouts=Object.fromEntries(roster.map(c=>[c.id,normalizeLoadout(c,party.loadouts?.[c.id]??{moves:Array(4).fill(null),item:null})]));
 Object.assign(loadouts,normalizeTeamLoadouts(ids,loadouts));
 const saved={ids:[...ids],training,loadouts};
 // Keep only still-empty slots explicitly created by a balance update.
 const updateRemovedSlots=Object.fromEntries(ids.map(id=>[id,[0,1,2,3].filter(i=>loadouts[id].moves[i]===null&&isUpdateRemovedSlot(party,id,i))]).filter(([,slots])=>slots.length));
 if(Object.keys(updateRemovedSlots).length)saved.updateRemovedSlots=updateRemovedSlots;
 (storage??globalThis.localStorage).setItem(partyStorageKey(slot),JSON.stringify(saved));
 notifyPartyChange(storage);
 return saved;
}

// Transfer every saved slot, including empty slots, drafts and custom names.
// Explicit slot arguments prevent restoring into whichever slot was active
// on the receiving device.
export function exportPartyBundle(storage){
 const store=storage??globalThis.localStorage;
 return {version:1,activeSlot:readActivePartySlot(store),slots:Array.from({length:PARTY_SLOT_COUNT},(_,i)=>{
  const slot=i+1;
  return {slot,name:readPartyName(slot,store),party:readSavedParty(store,slot)};
 })};
}
export function normalizePartyBundle(bundle){
 if(bundle?.version!==1||!validSlot(bundle.activeSlot)||!Array.isArray(bundle.slots)||bundle.slots.length!==PARTY_SLOT_COUNT)throw Error('Invalid party bundle');
 const slots=Array.from({length:PARTY_SLOT_COUNT},(_,i)=>{
  const slot=i+1,entries=bundle.slots.filter(entry=>entry?.slot===slot);
  if(entries.length!==1)throw Error('Invalid party slot');
  const entry=entries[0];
  return {slot,name:normalizePartyName(entry.name,slot),party:saveParty(entry.party,{setItem(){}},slot)};
 });
 return {version:1,activeSlot:bundle.activeSlot,slots};
}
export function partyBundleKeys(){
 return [ACTIVE_PARTY_SLOT_KEY,...Array.from({length:PARTY_SLOT_COUNT},(_,i)=>[partyStorageKey(i+1),partyNameKey(i+1)]).flat()];
}
export function importPartyBundle(bundle,storage){
 const normalized=normalizePartyBundle(bundle),store=storage??globalThis.localStorage;
 const keys=partyBundleKeys(),previous=keys.map(key=>store.getItem(key));
 try{
  for(const {slot,name,party} of normalized.slots){saveParty(party,store,slot);savePartyName(slot,name,store)}
  setActivePartySlot(normalized.activeSlot,store);
 }catch(e){
  for(let i=0;i<keys.length;i++)try{if(previous[i]===null)store.removeItem(keys[i]);else store.setItem(keys[i],previous[i])}catch{}
  throw e;
 }
 return normalized;
}
