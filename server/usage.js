import {roster,items} from '../src/data.js';

const ids=new Set(roster.map(c=>c.id));
const empty=()=>({version:1,matches:0,since:null,updatedAt:null,characters:{}});
const validTeam=(team,length)=>Array.isArray(team)&&team.length===length&&new Set(team).size===length&&team.every(id=>ids.has(id));
const count=n=>Number.isSafeInteger(n)&&n>=0;
const noItem='__none__';
const itemIdValid=id=>id===noItem||(typeof id==='string'&&id.length>0&&id.length<=80&&/^[a-zA-Z0-9_-]+$/.test(id));
export function validateUsage(value){
 if(value===undefined)return;
 if(value?.version!==1||!count(value.matches)||!value.characters||typeof value.characters!=='object'||Array.isArray(value.characters))throw Error('Invalid usage database');
 for(const [id,row] of Object.entries(value.characters)){
  if(!ids.has(id)||!count(row?.included)||!count(row.selected)||row.selected>row.included||row.included>2*value.matches||!row.moves||typeof row.moves!=='object'||Array.isArray(row.moves))throw Error('Invalid usage character');
  if(Object.entries(row.moves).some(([name,n])=>!name||name.length>80||!count(n)||n>row.selected))throw Error('Invalid move usage');
  if(row.moveSamples!==undefined||row.adoptedMoves!==undefined){
   if(!count(row.moveSamples)||row.moveSamples>row.selected||!row.adoptedMoves||typeof row.adoptedMoves!=='object'||Array.isArray(row.adoptedMoves)||Object.entries(row.adoptedMoves).some(([name,n])=>!name||name.length>80||!count(n)||n>row.moveSamples))throw Error('Invalid move adoption');
  }
  // Old snapshots have no item counts. Their selections must not dilute the new rates.
  if(row.itemSamples!==undefined||row.items!==undefined){
   if(!count(row.itemSamples)||row.itemSamples>row.selected||!row.items||typeof row.items!=='object'||Array.isArray(row.items)||Object.entries(row.items).some(([id,n])=>!itemIdValid(id)||!count(n))||Object.values(row.items).reduce((a,b)=>a+b,0)!==row.itemSamples)throw Error('Invalid item usage');
  }
 }
}
export function recordUsage(previous,match,finishedAt){
 // Only completed ranked games with both real selections. No test matches,
 // CPU games, room-code games or aborted pre-selection sessions.
 if(!match.id||!match.rated||match.recordExcluded||!match.state||!Array.isArray(match.selections)||!Array.isArray(match.state.teams))return previous;
 const preview=match.players.map(p=>p.party?.ids);
 if(preview.length!==2||!preview.every(t=>validTeam(t,6))||match.selections.length!==2||!match.selections.every((t,i)=>validTeam(t,3)&&t.every(id=>preview[i].includes(id))))return previous;
 if(!match.state.teams.every((team,i)=>validTeam(team.map(c=>c.id),3)&&team.every(c=>match.selections[i].includes(c.id))))return previous;
 const next=structuredClone(previous??empty());
 next.matches++;next.since??=finishedAt;next.updatedAt=finishedAt;
 const row=id=>next.characters[id]??(next.characters[id]={included:0,selected:0,moves:{}});
 for(let side=0;side<2;side++){
  for(const id of preview[side])row(id).included++;
  for(const c of match.state.teams[side]){
   const entry=row(c.id);entry.selected++;
   // Count the starting held item even when consumed, knocked off, or never revealed.
   const build=match.players[side].party?.builds?.[c.id];
   const initial=Object.hasOwn(c,'initialItem')?c.initialItem:build?.item;
   if(initial===null||(typeof initial==='string'&&Object.hasOwn(items,initial))){
    const id=initial??noItem;
    entry.itemSamples=(entry.itemSamples??0)+1;entry.items??={};
    entry.items[id]=(Object.hasOwn(entry.items,id)?entry.items[id]:0)+1;
   }
   // Count the submitted loadout, not moves revealed by actions. The selected
   // reserves count even if they never entered the field.
   const equipped=build?.moves??c.moves;
   if(Array.isArray(equipped)){
    const names=new Set(equipped.map(m=>m?.name).filter(name=>typeof name==='string'&&name.length>0&&name.length<=80));
    entry.moveSamples=(entry.moveSamples??0)+1;entry.adoptedMoves??={};
    for(const name of names)entry.adoptedMoves[name]=(Object.hasOwn(entry.adoptedMoves,name)?entry.adoptedMoves[name]:0)+1;
   }
  }
 }
 return next;
}
const percent=(numerator,denominator)=>denominator?Math.round(numerator/denominator*1000)/10:null;
export function usageView(value){
 const data=value??empty(),samples=data.matches*2;
 return {matches:data.matches,samples,since:data.since,updatedAt:data.updatedAt,historicalMatches:data.historicalMatches??0,characters:roster.map(c=>{
  const row=data.characters[c.id]??{included:0,selected:0,moves:{}};
  return {id:c.id,included:row.included,selected:row.selected,inclusionRate:percent(row.included,samples),selectionRate:percent(row.selected,samples),
   itemSamples:row.itemSamples??0,
   items:Object.entries(row.items??{}).map(([id,n])=>({id:id===noItem?null:id,name:id===noItem?'持ち物なし':items[id]?.name??id,count:n,rate:percent(n,row.itemSamples??0)})).sort((a,b)=>b.count-a.count||a.name.localeCompare(b.name,'ja')),
   moveSamples:row.moveSamples??0,
   moves:Object.entries(row.adoptedMoves??{}).map(([name,n])=>({name,count:n,rate:percent(n,row.moveSamples??0)})).sort((a,b)=>b.count-a.count||a.name.localeCompare(b.name,'ja'))};
 }).sort((a,b)=>b.selected-a.selected||b.included-a.included||a.id.localeCompare(b.id))};
}

// The administrative history stores both players' own six and selected three,
// but not historical move loadouts or items. Backfill only complete pairs
// before the original aggregate cutoff, once, without double counting.
export function backfillUsage(previous,players){
 if(previous?.historyBackfilled)return previous;
 const next=structuredClone(previous??empty()),cutoff=next.since??Infinity;
 const pairs=new Map();
 for(const player of Object.values(players))for(const row of player.history??[]){
  if(row.mode!=='ranked'||row.finishedAt>=cutoff||row.turns<1||!validTeam(row.ownTeam,6)||!validTeam(row.ownSelection,3)||!row.ownSelection.every(id=>row.ownTeam.includes(id)))continue;
  const pair=pairs.get(row.id)??[];pair.push(row);pairs.set(row.id,pair);
 }
 let historical=0;
 const row=id=>next.characters[id]??(next.characters[id]={included:0,selected:0,moves:{}});
 for(const pair of pairs.values()){
  if(pair.length!==2)continue;
  const [a,b]=pair;
  if(a.finishedAt!==b.finishedAt||a.ownTeam.join(',')!==b.opponentTeam.join(',')||b.ownTeam.join(',')!==a.opponentTeam.join(','))continue;
  historical++;next.matches++;
  next.since=next.since===null?a.finishedAt:Math.min(next.since,a.finishedAt);
  next.updatedAt=next.updatedAt===null?a.finishedAt:Math.max(next.updatedAt,a.finishedAt);
  for(const entry of pair){for(const id of entry.ownTeam)row(id).included++;for(const id of entry.ownSelection)row(id).selected++}
 }
 next.historicalMatches=(next.historicalMatches??0)+historical;
 next.historyBackfilled=true;
 return next;
}
