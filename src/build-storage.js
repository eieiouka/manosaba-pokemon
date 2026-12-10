import {roster} from './data.js';
import {learnableMoves,normalizeLoadout,normalizeTeamLoadouts} from './build-loadout.js';
import {normalizeTraining} from './training.js';

export const BUILD_STORAGE_KEY='manosaba-pokemon-party-v1';

export function createEmptyParty(){
 return {
  ids:[],
  training:Object.fromEntries(roster.map(c=>[c.id,{points:Array(6).fill(0),nature:Array(6).fill(100)}])),
  loadouts:Object.fromEntries(roster.map(c=>[c.id,{ability:c.ability,moves:Array(4).fill(null),item:null}]))
 };
}

export function readSavedParty(storage){
 const empty=createEmptyParty();
 try{
  const saved=JSON.parse((storage??globalThis.localStorage).getItem(BUILD_STORAGE_KEY)??'null');
  const raw=Array.isArray(saved)?saved:saved?.ids;
  const ids=Array.isArray(raw)?[...new Set(raw)].filter(id=>roster.some(c=>c.id===id)).slice(0,6):[];
  const selected=new Set(ids);
  // Keep legacy saved teams playable, while new characters start with blank builds.
  const training=Object.fromEntries(roster.map(c=>[c.id,normalizeTraining(c,saved?.training?.[c.id]??(selected.has(c.id)?undefined:empty.training[c.id]))]));
  const loadouts=Object.fromEntries(roster.map(c=>[c.id,normalizeLoadout(c,saved?.loadouts?.[c.id]??(selected.has(c.id)?undefined:empty.loadouts[c.id]))]));
  return {ids,training,loadouts:{...loadouts,...normalizeTeamLoadouts(ids,loadouts)}};
 }catch{return empty;}
}

export function resetSavedParty(storage){
 (storage??globalThis.localStorage).removeItem(BUILD_STORAGE_KEY);
 return createEmptyParty();
}

export function isPartyReady(party){
 const ids=party?.ids;
 return Array.isArray(ids)&&ids.length===6&&new Set(ids).size===6&&ids.every(id=>{
  const character=roster.find(c=>c.id===id);
  const moves=party.loadouts?.[id]?.moves;
  if(!character||!Array.isArray(moves)||moves.length!==4||new Set(moves).size!==4)return false;
  const pool=learnableMoves(character);
  return moves.every(name=>typeof name==='string'&&pool.some(move=>move.name===name));
 });
}
