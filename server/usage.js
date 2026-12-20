import {roster,items} from '../src/data.js';
import {currentAbilityUsage,currentAbilityNames} from '../src/ability-usage.js';

const ids=new Set(roster.map(c=>c.id));
export const USAGE_WINDOW_MATCHES=100;
// These anonymous match samples begin at the changeover. Old cumulative
// statistics cannot be subtracted precisely, so never mix them into this window.
const usageSample=match=>({id:match.id,finishedAt:match.finishedAt,teams:match.teams});
const empty=()=>({version:1,matches:0,since:null,updatedAt:null,characters:{}});
const validTeam=(team,length)=>Array.isArray(team)&&team.length===length&&new Set(team).size===length&&team.every(id=>ids.has(id));
const count=n=>Number.isSafeInteger(n)&&n>=0;
const noItem='__none__';
const noAbility='__none__';
// Historical names are intentionally not checked against today's ability list.
const validAbility=value=>value===null||typeof value==='string'&&value.length>0&&value.length<=80&&
 ![noAbility,'__proto__','constructor','prototype'].includes(value);
const validAbilityKey=key=>key===noAbility||validAbility(key);
function countAbility(row,ability){
 if(!validAbility(ability))return;
 const key=ability??noAbility;
 row.abilitySamples=(row.abilitySamples??0)+1;
 row.abilities??={};
 row.abilities[key]=(Object.hasOwn(row.abilities,key)?row.abilities[key]:0)+1;
}
const startingAbility=(build,character)=>Object.hasOwn(build??{},'ability')?build.ability:character.ability;
const itemIdValid=id=>id===noItem||(typeof id==='string'&&id.length>0&&id.length<=80&&/^[a-zA-Z0-9_-]+$/.test(id));
export function validateUsage(value){
 if(value===undefined)return;
 if(value?.version!==1||!count(value.matches)||!value.characters||typeof value.characters!=='object'||Array.isArray(value.characters))throw Error('Invalid usage database');
 if(value.recent100!==undefined){
  const rows=value.recent100;
  if(!Array.isArray(rows)||rows.length>USAGE_WINDOW_MATCHES||rows.some(entry=>
   !entry||(entry.id!==undefined&&(typeof entry.id!=='string'||entry.id.length<1||entry.id.length>80))||!count(entry.finishedAt)||!Array.isArray(entry.teams)||entry.teams.length!==2||
   entry.teams.some(team=>!validTeam(team.preview,6)||!Array.isArray(team.selected)||team.selected.length!==3||
    new Set(team.selected.map(c=>c.id)).size!==3||team.selected.some(c=>
     !c||!ids.has(c.id)||!team.preview.includes(c.id)||
     !(c.item===null||c.item===undefined||itemIdValid(c.item))||
     !(c.ability===undefined||validAbility(c.ability))||
     !Array.isArray(c.moves)||c.moves.length>4||new Set(c.moves).size!==c.moves.length||
     c.moves.some(n=>typeof n!=='string'||!n||n.length>80)))))throw Error('Invalid recent usage window');
 }
 for(const [id,row] of Object.entries(value.characters)){
  if(!ids.has(id)||!count(row?.included)||!count(row.selected)||row.selected>row.included||row.included>2*value.matches||!row.moves||typeof row.moves!=='object'||Array.isArray(row.moves))throw Error('Invalid usage character');
  if(Object.entries(row.moves).some(([name,n])=>!name||name.length>80||!count(n)||n>row.selected))throw Error('Invalid move usage');
  if(row.moveSamples!==undefined||row.adoptedMoves!==undefined){
   if(!count(row.moveSamples)||row.moveSamples>row.selected||!row.adoptedMoves||typeof row.adoptedMoves!=='object'||Array.isArray(row.adoptedMoves)||Object.entries(row.adoptedMoves).some(([name,n])=>!name||name.length>80||!count(n)||n>row.moveSamples))throw Error('Invalid move adoption');
  }
  if(row.abilitySamples!==undefined||row.abilities!==undefined){
   if(!count(row.abilitySamples)||row.abilitySamples>row.selected||!row.abilities||typeof row.abilities!=='object'||Array.isArray(row.abilities)||Object.entries(row.abilities).some(([key,n])=>!validAbilityKey(key)||!count(n))||Object.values(row.abilities).reduce((a,b)=>a+b,0)!==row.abilitySamples)throw Error('Invalid ability usage');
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
 if(!match.id||!match.rated||match.ratedCpu||match.recordExcluded||match.maintenanceDraw||!match.state||!Array.isArray(match.selections)||!Array.isArray(match.state.teams))return previous;
 const preview=match.players.map(p=>p.party?.ids);
 if(preview.length!==2||!preview.every(t=>validTeam(t,6))||match.selections.length!==2||!match.selections.every((t,i)=>validTeam(t,3)&&t.every(id=>preview[i].includes(id))))return previous;
 if(!match.state.teams.every((team,i)=>validTeam(team.map(c=>c.id),3)&&team.every(c=>match.selections[i].includes(c.id))))return previous;
 const next=structuredClone(previous??empty());
 next.matches++;next.since=next.since==null?finishedAt:Math.min(next.since,finishedAt);next.updatedAt=next.updatedAt==null?finishedAt:Math.max(next.updatedAt,finishedAt);
 const entry={id:match.id,finishedAt,teams:preview.map((ids,side)=>({preview:[...ids],selected:match.state.teams[side].map(c=>{
  const build=match.players[side].party?.builds?.[c.id];
  const item=Object.hasOwn(c,'initialItem')?c.initialItem:build?.item;
  const equipped=build?.moves??c.moves;
  const ability=startingAbility(build,c);
  return {id:c.id,...(validAbility(ability)?{ability}:{}),item:item===null||typeof item==='string'&&Object.hasOwn(items,item)?item:undefined,
   moves:Array.isArray(equipped)?[...new Set(equipped.map(m=>m?.name).filter(n=>typeof n==='string'&&n.length>0&&n.length<=80))].slice(0,4):[]};
 })}))};
 next.recent100=[...(previous?.recent100??[]),usageSample(entry)].slice(-USAGE_WINDOW_MATCHES);
 const row=id=>next.characters[id]??(next.characters[id]={included:0,selected:0,moves:{}});
 for(let side=0;side<2;side++){
  for(const id of preview[side])row(id).included++;
  for(const c of match.state.teams[side]){
   const entry=row(c.id);entry.selected++;
   // Count the starting held item even when consumed, knocked off, or never revealed.
   const build=match.players[side].party?.builds?.[c.id];
   countAbility(entry,startingAbility(build,c));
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
   abilitySamples:row.abilitySamples??0,
   abilities:Object.entries(row.abilities??{}).map(([key,n])=>({name:key===noAbility?'特性なし':key,count:n,rate:percent(n,row.abilitySamples??0)})).sort((a,b)=>b.count-a.count||a.name.localeCompare(b.name,'ja')),
   itemSamples:row.itemSamples??0,
   items:Object.entries(row.items??{}).map(([id,n])=>({id:id===noItem?null:id,name:id===noItem?'持ち物なし':items[id]?.name??id,count:n,rate:percent(n,row.itemSamples??0)})).sort((a,b)=>b.count-a.count||a.name.localeCompare(b.name,'ja')),
   legacyMoveSamples:data.unreconciledUsage?null:Math.max(0,row.selected-(row.moveSamples??0)),
   legacyMoves:Object.entries(data.unreconciledUsage?.characters?.[c.id]?.moves??row.moves).map(([name,n])=>({name,count:n,rate:data.unreconciledUsage?null:percent(n,Math.max(n,row.selected-(row.moveSamples??0)))})).sort((a,b)=>b.count-a.count||a.name.localeCompare(b.name,'ja')),
   moveSamples:row.moveSamples??0,
   moves:Object.entries(row.adoptedMoves??{}).map(([name,n])=>({name,count:n,rate:percent(n,row.moveSamples??0)})).sort((a,b)=>b.count-a.count||a.name.localeCompare(b.name,'ja'))};
 }).sort((a,b)=>b.selected-a.selected||b.included-a.included||a.id.localeCompare(b.id))};
}

// Public view deliberately excludes pre-change cumulative records. Never
// pretend that aggregate historical counts represent the most recent 100 games.
export function usageWindowView(value){
 const matches=value?.recent100??[];
 const fresh=empty();
 fresh.matches=matches.length;
 fresh.since=matches[0]?.finishedAt??null;
 fresh.updatedAt=matches.at(-1)?.finishedAt??null;
 const row=id=>fresh.characters[id]??(fresh.characters[id]={included:0,selected:0,moves:{}});
 for(const match of matches)for(const team of match.teams){
  for(const id of team.preview)row(id).included++;
  for(const c of team.selected){
   const r=row(c.id);
   r.selected++;
   countAbility(r,c.ability);
   if(c.item===null||typeof c.item==='string'){
    const key=c.item??noItem;
    r.itemSamples=(r.itemSamples??0)+1;
    r.items??={};
    r.items[key]=(r.items[key]??0)+1;
   }
   if(c.moves.length){
    r.moveSamples=(r.moveSamples??0)+1;
    r.adoptedMoves??={};
    for(const name of c.moves)r.adoptedMoves[name]=(r.adoptedMoves[name]??0)+1;
   }
  }
 }
 return {...usageView(fresh),windowSize:USAGE_WINDOW_MATCHES,windowCollected:matches.length,
  windowStartedAt:matches[0]?.finishedAt??null};
}


export function publicUsageWindowView(value){
 const view=usageWindowView(value);
 return {...view,characters:view.characters.map(currentAbilityUsage)};
}
export function adminAbilityUsageView(value){
 const view=usageWindowView(value);
 return {matches:view.matches,characters:view.characters.map(row=>{
  const allowed=currentAbilityNames(row.id);
  return {id:row.id,selected:row.selected,abilitySamples:row.abilitySamples,
   abilities:row.abilities.map(a=>({...a,current:allowed.has(a.name)}))};
 })};
}

/**
 * Restore real historical ranked selections, items, and moves without
 * disturbing cumulative usage counts or player ratings.
 */
export function restoreRecentUsageWindow(previous,players,excludedMatchIds=[]){
 const existing=previous??empty(),excluded=new Set(excludedMatchIds);
 const candidates=[...(existing.recent100??[]).filter(e=>!e.id||!excluded.has(e.id))];
 for(const pair of historicalPairs(players)){
  if(pair.some(r=>r.reason==='アップデート')||excluded.has(pair[0].id))continue;
  const match=archiveMatch(pair);
  if(!match)continue;
  const sample=recordUsage(empty(),match,pair[0].finishedAt).recent100?.[0];
  if(sample)candidates.push(sample);
 }
 const signature=e=>e.finishedAt+'|'+e.teams.map(t=>JSON.stringify([
  t.preview,t.selected.map(c=>c.id)])).sort().join('|');
 const unique=new Map();
 for(const entry of candidates){
  const key=signature(entry),prior=unique.get(key);
  if(!prior||(!prior.id&&entry.id))unique.set(key,entry);
 }
 const recent=[...unique.values()].sort((a,b)=>a.finishedAt-b.finishedAt||
  String(a.id??'').localeCompare(String(b.id??''))).slice(-USAGE_WINDOW_MATCHES);
 const enriched=restoreRecordedAbilities(recent,players,excluded);
 return JSON.stringify(enriched)===JSON.stringify(existing.recent100??[])?previous:{...existing,recent100:enriched};
}

// Enrich only matching, real match-time records. A single retained player
// history is sufficient for that side; an ambiguous mirror must agree on
// the ability. Never overwrite an already-recorded ability with today's default.
function restoreRecordedAbilities(samples,players,excluded){
 const byTime=new Map();
 for(const player of Object.values(players))for(const row of player.history??[]){
  if(row.mode!=='ranked'||row.reason==='アップデート'||excluded.has(row.id)||row.turns<1||
    !validTeam(row.ownTeam,6)||!validTeam(row.ownSelection,3)||!Array.isArray(row.ownBuilds))continue;
  const list=byTime.get(row.finishedAt)??[];list.push(row);byTime.set(row.finishedAt,list);
 }
 return samples.map(sample=>({...sample,teams:sample.teams.map(team=>{
  const selected=team.selected.map(c=>c.id);
  const matching=(byTime.get(sample.finishedAt)??[]).filter(row=>
   (!sample.id||row.id===sample.id)&&row.ownTeam.join(',')===team.preview.join(',')&&
   row.ownSelection.every(id=>selected.includes(id)));
  if(!sample.id&&new Set(matching.map(row=>row.id)).size!==1)return team;
  return {...team,selected:team.selected.map(c=>{
   if(validAbility(c.ability))return c;
   const values=matching.map(row=>row.ownBuilds.find(b=>b.id===c.id)?.ability);
   return values.length&&values.every(v=>validAbility(v)&&v===values[0])?{...c,ability:values[0]}:c;
  })};
 })}));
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
 return {id:pair[0].id,rated:true,players:pair.map(r=>({party:{ids:r.ownTeam,builds:Object.fromEntries(r.ownBuilds.map(b=>[b.id,{moves:b.moves.map(name=>({name})),item:b.item,...(validAbility(b.ability)?{ability:b.ability}:{})}]))}})),selections:pair.map(r=>r.ownSelection),state:{teams:pair.map(r=>r.ownSelection.map(id=>({id,initialItem:r.ownBuilds.find(b=>b.id===id).item,moves:r.ownBuilds.find(b=>b.id===id).moves.map(name=>({name}))})))}};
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


