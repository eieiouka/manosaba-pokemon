import {roster,items} from '../src/data.js';
import {copyTraining,trainingKey,trainingFromKey} from './training-usage.js';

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
  if(row.trainingSamples!==undefined||row.trainingSpreads!==undefined){
   if(!count(row.trainingSamples)||row.trainingSamples>row.selected||!row.trainingSpreads||typeof row.trainingSpreads!=='object'||Array.isArray(row.trainingSpreads)||
      Object.entries(row.trainingSpreads).some(([key,n])=>!trainingFromKey(key)||!count(n)||n===0||n>row.trainingSamples)||
      Object.values(row.trainingSpreads).reduce((sum,n)=>sum+n,0)!==row.trainingSamples)throw Error('Invalid training usage');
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
 next.matches++;next.since=next.since==null?finishedAt:Math.min(next.since,finishedAt);next.updatedAt=next.updatedAt==null?finishedAt:Math.max(next.updatedAt,finishedAt);
 const row=id=>next.characters[id]??(next.characters[id]={included:0,selected:0,moves:{}});
 for(let side=0;side<2;side++){
  for(const id of preview[side])row(id).included++;
  for(const c of match.state.teams[side]){
   const entry=row(c.id);entry.selected++;
   // Count the starting held item even when consumed, knocked off, or never revealed.
   const build=match.players[side].party?.builds?.[c.id];
   // Prefer the submitted, normalized training. Battle stages and calculated
   // stats are deliberately ignored. Only a missing submitted value may use
   // the original points/nature retained in a live battle character.
   const training=build?.points!==undefined||build?.nature!==undefined?copyTraining(build):copyTraining(c);
   if(training){
    const key=trainingKey(training);
    entry.trainingSamples=(entry.trainingSamples??0)+1;entry.trainingSpreads??={};
    entry.trainingSpreads[key]=(Object.hasOwn(entry.trainingSpreads,key)?entry.trainingSpreads[key]:0)+1;
   }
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
 return {matches:data.matches,samples,since:data.since,updatedAt:data.updatedAt,historicalMatches:data.historicalMatches??0,excludedHistoricalMatches:data.excludedHistoricalMatches??0,characters:roster.map(c=>{
  const row=data.characters[c.id]??{included:0,selected:0,moves:{}};
  return {id:c.id,included:row.included,selected:row.selected,inclusionRate:percent(row.included,samples),selectionRate:percent(row.selected,samples),
   itemSamples:row.itemSamples??0,
   items:Object.entries(row.items??{}).map(([id,n])=>({id:id===noItem?null:id,name:id===noItem?'持ち物なし':items[id]?.name??id,count:n,rate:percent(n,row.itemSamples??0)})).sort((a,b)=>b.count-a.count||a.name.localeCompare(b.name,'ja')),
   legacyMoveSamples:data.unreconciledUsage?null:Math.max(0,row.selected-(row.moveSamples??0)),
   legacyMoves:Object.entries(data.unreconciledUsage?.characters?.[c.id]?.moves??row.moves).map(([name,n])=>({name,count:n,rate:data.unreconciledUsage?null:percent(n,Math.max(n,row.selected-(row.moveSamples??0)))})).sort((a,b)=>b.count-a.count||a.name.localeCompare(b.name,'ja')),
   moveSamples:row.moveSamples??0,
   moves:Object.entries(row.adoptedMoves??{}).map(([name,n])=>({name,count:n,rate:percent(n,row.moveSamples??0)})).sort((a,b)=>b.count-a.count||a.name.localeCompare(b.name,'ja'))};
 }).sort((a,b)=>b.selected-a.selected||b.included-a.included||a.id.localeCompare(b.id))};
}

// Administrative statistics stay out of the public /usage response entirely.
export function adminUsageView(value){
 const view=usageView(value);
 view.characters=view.characters.map(character=>{
  const row=value?.characters?.[character.id],trainingSamples=row?.trainingSamples??0;
  const spreadEntries=Object.entries(row?.trainingSpreads??{}).sort(([a,n],[b,m])=>m-n||(a<b?-1:a>b?1:0));
  const trainingSpreads=spreadEntries.map(([key,n])=>({...trainingFromKey(key),count:n,rate:percent(n,trainingSamples)}));
  const totals=Array(6).fill(0),natures=new Map();
  for(const spread of trainingSpreads){
   spread.points.forEach((n,i)=>{totals[i]+=n*spread.count});
   const key=spread.nature.join(',');
   natures.set(key,(natures.get(key)??0)+spread.count);
  }
  const natureCounts=[...natures].sort(([a,n],[b,m])=>m-n||(a<b?-1:a>b?1:0)).map(([key,n])=>({nature:key.split(',').map(Number),count:n,rate:percent(n,trainingSamples)}));
  return {...character,trainingSamples,trainingSpreads,averagePoints:trainingSamples?totals.map(n=>Math.round(n/trainingSamples*100)/100):null,natureCounts};
 });
 return view;
}

// Reconstruct only records with both sides' genuine submitted loadouts.
function historicalPairs(players){
 const pairs=new Map();
 for(const player of Object.values(players))for(const row of player.history??[]){
  if(row.mode!=='ranked'||row.turns<1||!validTeam(row.ownTeam,6)||!validTeam(row.ownSelection,3)||!row.ownSelection.every(id=>row.ownTeam.includes(id)))continue;
  const pair=pairs.get(row.id)??[];pair.push(row);pairs.set(row.id,pair);
 }
 return [...pairs.values()].filter(pair=>pair.length===2&&pair[0].finishedAt===pair[1].finishedAt&&pair[0].ownTeam.join(',')===pair[1].opponentTeam.join(',')&&pair[1].ownTeam.join(',')===pair[0].opponentTeam.join(',')).sort((a,b)=>a[0].finishedAt-b[0].finishedAt||a[0].id.localeCompare(b[0].id));
}
function archiveMatch(pair){
 if(!pair.every(r=>Array.isArray(r.ownBuilds)&&r.ownBuilds.length===6&&r.ownBuilds.every((b,i)=>b.id===r.ownTeam[i]&&Array.isArray(b.moves)&&b.moves.length<=4&&b.moves.every(n=>typeof n==='string')&&(b.item===null||Object.hasOwn(items,b.item)))))return null;
 return {id:pair[0].id,rated:true,players:pair.map(r=>({party:{ids:r.ownTeam,builds:Object.fromEntries(r.ownBuilds.map(b=>[b.id,{moves:b.moves.map(name=>({name})),item:b.item,...copyTraining(b)}]))}})),selections:pair.map(r=>r.ownSelection),state:{teams:pair.map(r=>r.ownSelection.map(id=>({id,initialItem:r.ownBuilds.find(b=>b.id===id).item,moves:r.ownBuilds.find(b=>b.id===id).moves.map(name=>({name}))})))}};
}
function sameTotals(data,pairs){
 if(pairs.length!==data.matches)return false;
 const included={},selected={};
 for(const pair of pairs)for(const side of pair){
  for(const id of side.ownTeam)included[id]=(included[id]??0)+1;
  for(const id of side.ownSelection)selected[id]=(selected[id]??0)+1;
 }
 return roster.every(c=>(included[c.id]??0)===(data.characters[c.id]?.included??0)&&(selected[c.id]??0)===(data.characters[c.id]?.selected??0));
}
export function backfillUsage(previous,players){
 if(previous?.recoveryFiltered)return previous;
 let next=structuredClone(previous??empty());
 const pairs=historicalPairs(players);
 const historical=next.historicalMatches??0;
 let excluded=0,recovered=0;
 if(historical>0){
  // An older release mixed selection-only history into its total. Undo that
  // contribution only when the entire original cohort can be reconciled.
  const cohort=pairs.filter(pair=>pair[0].finishedAt>=next.since&&pair[0].finishedAt<=next.updatedAt);
  if(sameTotals(next,cohort)&&(historical===cohort.length||cohort[historical-1][0].finishedAt<cohort[historical][0].finishedAt)){
   const old=cohort.slice(0,historical);
   for(const pair of old)for(const side of pair){
    for(const id of side.ownTeam)next.characters[id].included--;
    for(const id of side.ownSelection)next.characters[id].selected--;
   }
   next.matches-=historical;
   next.since=cohort[historical]?.[0].finishedAt??null;
   next.updatedAt=next.matches?cohort.at(-1)[0].finishedAt:null;
   for(const pair of old){const match=archiveMatch(pair);if(match){next=recordUsage(next,match,pair[0].finishedAt);recovered++}else excluded++}
  }else{
   // History retention can make exact subtraction impossible. Retain the
   // original aggregate privately; don't invent percentages or mix cohorts.
   const archived=next;next=empty();next.unreconciledUsage=archived;
   for(const pair of pairs){const match=archiveMatch(pair);if(match){next=recordUsage(next,match,pair[0].finishedAt);recovered++}}
   excluded=Math.max(0,archived.matches-recovered);
  }
 }else if(!next.historyBackfilled){
  const cutoff=next.since??Infinity;
  for(const pair of pairs){
   if(pair[0].finishedAt>=cutoff)continue;
   const match=archiveMatch(pair);
   if(match){next=recordUsage(next,match,pair[0].finishedAt);recovered++}else excluded++;
  }
 }
 next.historicalMatches=recovered;
 next.excludedHistoricalMatches=(next.excludedHistoricalMatches??0)+excluded;
 next.historyBackfilled=true;next.recoveryFiltered=true;
 return next;
}
