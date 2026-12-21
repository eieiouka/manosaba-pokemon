import {roster,effectiveness,items,struggle,selfThawMoves} from './data.js';
import {abilityOptions} from './build-loadout.js';
const terrainAbilities={'サイコメイカー':'psychicTerrain','ミストメーカー':'mistyTerrain','グラスメーカー':'grassyTerrain','エレキメーカー':'electricTerrain'};
const terrainNames={psychicTerrain:'サイコフィールド',mistyTerrain:'ミストフィールド',grassyTerrain:'グラスフィールド',electricTerrain:'エレキフィールド'};
const setTerrain=(s,key,c)=>{for(const k of Object.keys(terrainNames))s[k]=k===key?(activeItem(c)==='terrain'?8:5):0};
export const makeTeam=(ids,builds={})=>ids.map(id=>{const c={...roster.find(x=>x.id===id),...builds[id]};if(id==='arisa'&&c.ability==='ぎゃくじょう')c.ability='さかうらみ';const stats=c.base.map((v,i)=>i===0&&c.fixedHp!=null?c.fixedHp:Math.floor((Math.floor((2*v+(c.ivs?.[i]??31))*.5)+(i===0?60:5)+(c.points?.[i]??0))*(c.nature?.[i]??100)/100));return {...c,abilityDescription:abilityOptions(roster.find(x=>x.id===id)).find(x=>x.name===c.ability)?.description??c.abilityDescription,faintCount:0,uncleGuardUsed:false,stats,stages:[0,0,0,0,0,0],hp:stats[0],maxHp:stats[0],firstTurn:true,lockedMove:null,airborneMove:null,rampageMove:null,rampageTurns:0,lastMove:null,previousMoveFailed:false,moveFailedThisTurn:null,torment:false,tormentPending:false,aquaRing:false,encoreTurns:0,encoreMove:null,disableTurns:0,disabledMove:null,pp:c.moves.map(m=>m.pp),critRank:0,accuracyStage:0,evasionStage:0,initialItem:c.item??null,revealedItem:null,revealedAbility:false,revealedMoves:[],revivalUsed:false,status:null,sleepTurns:0,freezeBlocks:0,toxicCounter:0,drowsy:0,protectStreak:0,protectTurn:0,subHp:0,substituteAttempts:0,confusion:0,taunted:0,trappedBy:null,gazePending:false,itemsSuppressed:false}});
// Level 50 damage calculation, with integer rounding at each stage.
const activeItem=c=>c.itemsSuppressed?null:c.item;
// One direct opposing attack per battle can be stopped at half HP. Never heal
// a character already below half, and never consume the guard on indirect damage.
const uncleGuardFloor=c=>c.ability==='おじさんのかご'&&!c.uncleGuardUsed&&c.hp>=Math.ceil(c.maxHp/2)?Math.ceil(c.maxHp/2):null;
export function rankedStat(c,index,ignore=false){
 const stage=ignore?0:Math.max(-6,Math.min(6,Math.trunc(c.stages?.[index]??0)));
 const value=Math.max(1,Math.floor(c.stats[index]*(stage>=0?2+stage:2)/(stage>=0?2:2-stage)))*(index===1&&c.ability==='ちからもち'?2:1);
 const statusBoost=c.ability==='やつあたり'&&c.status?(index===1?value*2:index===5?Math.floor(value*1.5):value):value;
 const modified=items[activeItem(c)]?.stat===index?Math.floor(statusBoost*1.5):statusBoost;
 return index===5&&c.status==='paralysis'?Math.max(1,Math.floor(modified/2)):modified;
}
// Compare to the fastest (or slowest in Trick Room) possible opposing
// training without reading its hidden speed spread. Respect revealed Scarf.
export function guaranteedFaster(s,a,d){
 const extreme=s.trickRoom?Math.floor((d.base[5]+5)*.9):Math.floor((d.base[5]+52)*1.1);
 const stats=[...d.stats];stats[5]=extreme;
 const other={...d,stats,item:d.revealedItem==='scarf'?'scarf':null};
 return (rankedStat(a,5)-rankedStat(other,5))*(s.trickRoom?-1:1)>0;
}
const speedSignature=s=>JSON.stringify([!!s.trickRoom,...s.teams.map((t,i)=>{const c=t[s.active[i]];return [c.id,c.stages[5],c.revealedItem==='scarf'&&!s.magicRoom,c.status,c.revealedAbility?c.ability:null];}),!!s.magicRoom]);
// Learn only from observed equal-priority action order, never the opponent's
// hidden speed stat. Changes to ranks, field, or participants invalidate it.
export function publicSpeedOrder(s,side){
 const signature=speedSignature(s),obs=s.speedObservation,history={...(s.speedObservations??{}),...(obs?.signature?{[obs.signature]:obs.first}:{})};
 const a=s.teams[side][s.active[side]],d=s.teams[1-side][s.active[1-side]];
 if(guaranteedFaster(s,a,d))return 'faster';
 const known=first=>first==null?'tie':first===side?'faster':'slower';
 if(Object.hasOwn(history,signature))return known(history[signature]);
 if(obs?.signature===signature)return known(obs.first);
 // An earlier order still holds if our relative speed can only improve
 // (or only worsen). It also survives returning to an old pair of ranks.
 const current=JSON.parse(signature),direction=current[0]?-1:1,implied=new Set();
 for(const [key,first] of Object.entries(history)){
  const previous=JSON.parse(key);
  if(previous[0]!==current[0]||previous[3]!==current[3]||[1,2].some(i=>previous[i][0]!==current[i][0]||previous[i][2]!==current[i][2]||previous[i][3]!==current[i][3]||previous[i][4]!==current[i][4]))continue;
  const own=(current[side+1][1]-previous[side+1][1])*direction,foe=(current[2-side][1]-previous[2-side][1])*direction;
  if(first===side&&own>=0&&foe<=0)implied.add('faster');
  if(first===1-side&&own<=0&&foe>=0)implied.add('slower');
 }
 if(implied.size===1)return [...implied][0];
 const stats=[...d.stats];stats[5]=s.trickRoom?Math.floor((d.base[5]+52)*1.1):Math.floor((d.base[5]+5)*.9);
 const other={...d,stats,item:d.revealedItem==='scarf'?'scarf':null};
 return (rankedStat(a,5)-rankedStat(other,5))*(s.trickRoom?-1:1)<0?'slower':'unknown';
}
const roundHalfDown=(value,numerator,denominator)=>Math.floor((value*numerator+Math.floor((denominator-1)/2))/denominator);
const grounded=(c,s)=>!!s?.gravity||(c.airborneMove==null&&!c.types.includes('flying')&&c.ability!=='ふゆう'&&activeItem(c)!=='balloon');
const hitsAirborne=m=>['かみなり','ぼうふう','かぜおこし','うちおとす','たつまき','スカイアッパー'].includes(m.name);
const typeMatchup=(m,d,s)=>m.struggle?1:m.liquidControl?d.types.reduce((v,t)=>v*(t==='water'||t==='grass'?2:effectiveness(m.type,[t])),1):m.freezeDry?d.types.reduce((v,t)=>v*(t==='water'?2:effectiveness(m.type,[t])),1):m.type==='ground'&&s?.gravity?effectiveness(m.type,d.types.filter(t=>t!=='flying')):effectiveness(m.type,d.types);
const effectiveType=(m,d,s,a)=>a?.ability==='むこせい'||d.ability==='むこせい'?1:typeMatchup(m,d,s);
const matchup=(m,d,s,a=null)=>{
 if(m.struggle)return 1;
 if(m.ohko)return d.types.includes('ice')?0:1;
 if(m.type==='ground'&&(d.ability==='ふゆう'||activeItem(d)==='balloon')&&!s?.gravity)return 0;
 const e=effectiveType(m,d,s,a);
 return m.fixedDamage||m.endeavor?(e?1:0):e;
};
const resistBerry=(m,d,e)=>!m.struggle&&!m.ohko&&!m.endeavor&&!m.fixedDamage&&(!d.subHp||m.soundMove)&&items[activeItem(d)]?.resistType===m.type&&(m.type==='normal'||e>1);
const terrainBlocked=(s,m,d,a)=>!!s?.psychicTerrain&&!noTargetNeeded(m)&&movePriority(m,a)>0&&grounded(d,s);
const mistProtected=(s,c)=>!!s?.mistyTerrain&&grounded(c,s);
const electricProtected=(s,c)=>!!s?.electricTerrain&&grounded(c,s);
const sleepProtected=(s,c)=>mistProtected(s,c)||electricProtected(s,c);
const statusProtected=(s,c,status)=>mistProtected(s,c)||status==='sleep'&&electricProtected(s,c);
const flailPower=c=>{const ratio=Math.floor(c.hp*48/c.maxHp);return ratio<2?200:ratio<5?150:ratio<10?100:ratio<17?80:ratio<33?40:20};
export function damage(a,d,m,roll=100,critical=false,second=false,s=null){
 if(d.airborneMove!=null&&!s?.gravity&&!hitsAirborne(m))return 0;
 const e=matchup(m,d,s,a);
 if(!e)return 0;
 if(m.ohko)return Math.max(d.hp,d.subHp??0);
 if(m.endeavor)return Math.floor(Math.max(0,d.hp-a.hp));
 if(m.fixedDamage)return m.fixedDamage;
 const i=m.category==='physical'?1:3;
 // Borrow the target's offensive stats, but offensive modifiers belong to the move user.
 const borrowed={...d,item:a.item,itemsSuppressed:a.itemsSuppressed,ability:a.ability,status:a.status};
 const attacker=m.foulPlay?borrowed:a;
 let attack=m.puppet?Math.max(...[1,3].map(k=>rankedStat(borrowed,k,critical&&(d.stages?.[k]??0)<0))):rankedStat(attacker,i,(d.ability==='てんねん'&&!m.foulPlay)||(a.ability==='てんねん'&&m.foulPlay)||critical&&(attacker.stages?.[i]??0)<0);
 if(i===1&&a.ability==='こんじょう'&&a.status)attack=Math.floor(attack*1.5);
 const defense=rankedStat(d,i+1,a.ability==='てんねん'||critical&&(d.stages?.[i+1]??0)>0);
 const basePower=m.flail?flailPower(a):m.storedPower?20+20*(a.stages.slice(1).reduce((sum,v)=>sum+Math.max(0,v),0)+Math.max(0,a.accuracyStage??0)+Math.max(0,a.evasionStage??0)):m.power;
 const boostedPower=m.failurePower&&a.previousMoveFailed?basePower*2:m.facade&&['burn','poison','toxic','paralysis'].includes(a.status)?basePower*2:m.liquidControl&&d.status?basePower*2:m.knockOff&&d.item?Math.floor(basePower*1.5):m.acrobatics&&!a.item?basePower*2:basePower;
 const expandingPower=m.expandingForce&&s?.psychicTerrain&&grounded(a,s)?Math.floor(boostedPower*1.5):boostedPower;
 const fieldPower=(s?.psychicTerrain&&m.type==='psychic'||s?.grassyTerrain&&m.type==='grass'||s?.electricTerrain&&m.type==='electric')&&grounded(a,s)?roundHalfDown(expandingPower,5325,4096):expandingPower;
 const mistPower=m.type==='dragon'&&mistProtected(s,d)?roundHalfDown(fieldPower,1,2):fieldPower;
 const terrainPower=s?.grassyTerrain&&grounded(d,s)&&['じしん','じならし','マグニチュード'].includes(m.name)?roundHalfDown(mistPower,1,2):mistPower;
 const airbornePower=d.airborneMove!=null&&!s?.gravity&&['かぜおこし','たつまき'].includes(m.name)?terrainPower*2:terrainPower;
 const power=activeItem(a)==='neverMeltIce'&&m.type==='ice'?roundHalfDown(airbornePower,4915,4096):airbornePower;
 let value=Math.floor(Math.floor(22*power*(m.latePower&&second?2:1)*attack/defense)/50)+2;
 if(critical)value=roundHalfDown(value,3,2);
 value=Math.floor(value*roll/100);
 if(!m.struggle&&a.types.includes(m.type))value=roundHalfDown(value,3,2);
 value=Math.floor(value*e);
 if(a.status==='burn'&&m.category==='physical'&&!m.facade&&!['こんじょう','やつあたり'].includes(a.ability))value=roundHalfDown(value,1,2);
 if(!critical&&!m.brickBreak&&(i===1?d.reflect:d.lightScreen)>0)value=roundHalfDown(value,1,2);
 if(activeItem(a)==='orb')value=roundHalfDown(value,5324,4096);
 if(activeItem(a)==='expertBelt'&&e>1)value=roundHalfDown(value,4915,4096);
 if(resistBerry(m,d,e))value=roundHalfDown(value,1,2);
  return Math.max(1,value);
}
export const accuracyChance=(m,a,d,s)=>{if(m.alwaysHit||m.struggle)return 100;if(m.ohko)return a.types.includes('ice')?30:20;const stage=Math.max(-6,Math.min(6,(d.ability==='てんねん'?0:a.accuracyStage??0)-(a.ability==='てんねん'?0:d.evasionStage??0)));return Math.min(100,m.accuracy*(stage>=0?3+stage:3)/(stage>=0?3:3-stage)*(s?.gravity?5/3:1)*(activeItem(d)==='brightPowder'?.9:1)*(activeItem(a)==='wideLens'?1.1:1))};
const criticalChance=(m,a)=>[1/24,1/8,1/2,1][Math.max(0,Math.min(3,(a.critRank??0)+(m.critStage??(m.name==='サイコカッター'?1:0))))];
export function startSequence(ids,enemy=roster.map(c=>c.id).sort(()=>Math.random()-.5).slice(0,3),preview=null,{cpuBuilds={},playerBuilds={},pvp=false}={}){
 const label=side=>pvp?(side===0?'A：':'B：'):side===1?'相手の':'';
 const s={preview,teams:[makeTeam(ids,playerBuilds),makeTeam(enemy,cpuBuilds)],active:[0,0],switchStreak:[0,0],turn:1,logs:['バトル開始！'],winner:null,psychicTerrain:0,mistyTerrain:0,grassyTerrain:0,electricTerrain:0,stickyWeb:[false,false],spikes:[0,0],toxicSpikes:[0,0],gravity:0,trickRoom:0,magicRoom:0,stealthRock:[false,false]};
 // Both leads have already been revealed, even if neither triggers an
 // entry ability that would otherwise produce a new battle snapshot.
 for(const team of s.teams)team[0].seen=true;
 const steps=[{state:structuredClone(s),delay:950}];
 for(const side of [0,1].sort((x,y)=>rankedStat(s.teams[y][0],5)-rankedStat(s.teams[x][0],5))){
  const c=s.teams[side][0];c.seen=true;if(activeItem(c)==='balloon'){c.revealedItem='balloon';s.logs.push(`${label(side)}${c.name}はふうせんで浮いている！`);steps.push({state:structuredClone(s),delay:850,itemNotice:{side,name:c.name,item:items.balloon.name}})}
  if(c.ability==='まじょのあかし'&&s.teams[side].length===1){c.revealedAbility=true;c.stages[5]=2;s.logs.push(`${label(side)}${c.name}のまじょのあかし！ 素早さがぐーんと上がった！`);steps.push({state:structuredClone(s),delay:950,sound:'up',ability:{side,name:c.name,ability:c.ability},statNotice:{side,stat:'素早さ',delta:2}});continue}
  // Gaze is an entry effect only after the opening leads are sent out.
  if(c.ability==='しせんゆうどう')continue;
  if(c.ability==='せんのう'){
   c.revealedAbility=true;const ability={side,name:c.name,ability:c.ability},target=s.teams[1-side][0],prefix=label(1-side);
   s.logs.push(`${label(side)}${c.name}のせんのう！`);
   steps.push({state:structuredClone(s),delay:950,sound:'activate',ability});
   for(const [index,stat] of [[1,'攻撃']]){
    if(target.stages[index]<=-6)continue;
    target.stages[index]--;s.logs.push(`${prefix}${target.name}の${stat}が下がった！`);
    steps.push({state:structuredClone(s),delay:850,sound:'down',ability,statNotice:{side:1-side,stat,delta:-1}});
   }
   continue;
  }if(c.ability==='ふゆう'){c.revealedAbility=true;const ability={side,name:c.name,ability:c.ability};s.logs.push(`${label(side)}${c.name}は宙に浮いている！`);steps.push({state:structuredClone(s),delay:950,sound:'activate',ability});continue}if(!terrainAbilities[c.ability]||s[terrainAbilities[c.ability]])continue;
  c.revealedAbility=true;const ability={side,name:c.name,ability:c.ability};s.logs.push(`${label(side)}${c.name}の${c.ability}！`);
  steps.push({state:structuredClone(s),delay:950,sound:'activate',ability});
  setTerrain(s,terrainAbilities[c.ability],c);s.logs.push(terrainNames[terrainAbilities[c.ability]]+'が広がった！');
  steps.push({state:structuredClone(s),delay:850,ability});
 }
 if(s.psychicTerrain)for(const side of [0,1]){
  const c=s.teams[side][0];if(activeItem(c)!=='psychicSeed'||c.stages[4]>=6)continue;
  c.revealedItem='psychicSeed';const itemNotice={side,name:c.name,item:items.psychicSeed.name};
  s.logs.push(`${label(side)}${c.name}のサイコシード！`);steps.push({state:structuredClone(s),delay:950,sound:'activate',itemNotice});
  c.item=null;c.stages[4]++;s.logs.push(`${label(side)}${c.name}の特防が上がった！`);steps.push({state:structuredClone(s),delay:850,sound:'up',itemNotice,statNotice:{side,stat:'特防',delta:1}});
 }
 return steps;
}
export function start(ids){return startSequence(ids).at(-1).state}
// Public/partial positions can supply the current number of fainted characters.
// A revived character is alive again; historical faintCount is not hit count.
export const deathCount=s=>s.deathCount??s.teams.flat().filter(c=>c.hp<=0).length;
export const hitLimit=(s,m)=>m.multiHit==='fainted'?deathCount(s):m.multiHit==='silver'?6:m.multiHit==='rock'?5:m.multiHit==='double'?2:1;
export const minimumHits=(s,a,m)=>m.multiHit==='silver'&&activeItem(a)!=='dice'?1:m.multiHit==='rock'?(activeItem(a)==='dice'?5:2):hitLimit(s,m);
// Expected successful hits conditional on the first hit connecting.
export const expectedHits=(s,a,m,d=null)=>m.multiHit==='silver'?Array.from({length:6},(_,i)=>(activeItem(a)==='dice'?1:(6-i)/6)*Math.pow((d?accuracyChance(m,a,d,s):m.accuracy)/100,i)).reduce((x,y)=>x+y,0):m.multiHit==='rock'?(activeItem(a)==='dice'?5:3):hitLimit(s,m);
export const isTrapped=(s,side)=>{const c=s.teams[side][s.active[side]],other=s.teams[1-side][s.active[1-side]];return c.hp>0&&(c.airborneMove!=null||c.rampageMove!=null||other.hp>0&&!!c.trappedBy&&!c.types.includes('ghost')&&c.trappedBy===other.id)};
// Estimate damage against the possible level-50 HP and relevant defense spreads.
export const canSwapStatus=(a,d)=>!!a.status&&(!d.status||a.status==='toxic'&&d.status==='poison');
const canBeneficialSwap=(a,d)=>a.stages.some((v,i)=>i>0&&v<d.stages[i])||['accuracyStage','evasionStage','critRank'].some(key=>(a[key]??0)<(d[key]??0))||canSwapStatus(a,d)||['confusion','drowsy','taunted','silenced'].some(key=>(a[key]??0)>(d[key]??0));
export function negativeStages(a){
 return [...a.stages.slice(1).map((value,i)=>({key:'stages',index:i+1,value,label:['攻撃','防御','特攻','特防','素早さ'][i]})),...['accuracyStage','evasionStage'].map((key,i)=>({key,index:null,value:a[key]??0,label:['命中率','回避率'][i]}))].filter(x=>x.value<0);
}
export function damageRange(s,a,d,m){
 const visible=d.revealedAbility?d:{...d,ability:null};
 const e=terrainBlocked(s,m,visible,a)?0:matchup(m,visible,s,a);
 const hits=hitLimit(s,m);
 if(m.ignite&&terrainBlocked(s,m,visible,a))return {label:'無効',min:0,max:0};
 if(m.category==='status'){
  const ownSide=s.teams.findIndex(t=>t.includes(a)),foeSide=s.teams.findIndex(t=>t.includes(d));
  const lowered=m.lowerAttack?1:m.lowerDefense?2:m.lowerSpDefense?4:0;
  if(m.electricTerrain&&s.electricTerrain>0||m.rest&&electricProtected(s,a)||(m.sleep||m.yawn)&&electricProtected(s,d)||m.bulkUp&&a.stages[1]>=6&&a.stages[2]>=6||m.aquaRing&&a.aquaRing||m.torment&&d.torment||m.stickyWeb&&s.stickyWeb?.[1-ownSide]||lowered&&(d.stages[lowered]<=-6||d.subHp>0&&!m.soundMove)||m.forceSwitch&&foeSide>=0&&!s.teams[foeSide].some(c=>c!==d&&c.hp>0))return {label:'失敗',min:0,max:0};
 }
 if(m.category==='status')return ((m.psychicTerrain&&s.psychicTerrain>0||m.mistyTerrain&&s.mistyTerrain>0||m.rest&&mistProtected(s,a)||(m.sleep||m.confuse||m.toxic||m.paralyze||m.yawn||m.freezeStatus)&&mistProtected(s,d))||m.soundMove&&a.silenced>0||a.taunted>0||m.sleep&&!!d.status||m.freezeStatus&&(!!d.status||d.types.includes('ice')||d.subHp>0)||m.paralyze&&(!!d.status||d.types.includes('electric')||!e)||m.toxic&&(!!d.status||d.types.includes('poison')||d.types.includes('steel'))||m.yawn&&(!!d.status||d.drowsy>0)||(m.recover||m.rest)&&a.hp>=a.maxHp||m.amnesia&&a.stages[4]>=6||m.swapStages&&!canBeneficialSwap(a,d)||m.substitute&&(a.subHp||a.hp<=Math.max(1,Math.floor(a.maxHp/4)))||m.disable&&(d.lastMove==null||d.lastMove<0||d.disableTurns>0||!d.moves[d.lastMove]||!(d.pp[d.lastMove]>0))||m.baton&&!s.teams.some(t=>t.includes(a)&&t.some(c=>c!==a&&c.hp>0))||m.visionTransfer&&(!negativeStages(a).length||d.subHp>0)||m.agility&&a.stages[5]>=6||m.evasionBoost&&(a.evasionStage??0)>=6||m.charm&&(d.stages[1]<=-6||d.subHp>0)||m.calmMind&&a.stages[3]>=6&&a.stages[4]>=6||m.encore&&(d.lastMove==null||d.lastMove<0||d.encoreTurns>0||!d.moves[d.lastMove]||d.moves[d.lastMove].encore||!(d.pp[d.lastMove]>0))||m.parting&&(!s.teams.some(t=>t.includes(a)&&t.some(c=>c!==a&&c.hp>0))||d.stages[1]<=-6&&d.stages[3]<=-6)||m.stealthRock&&s.stealthRock?.[1-s.teams.findIndex(t=>t.includes(a))]||m.gravity&&s.gravity>0||m.swordsDance&&a.stages[1]>=6||m.dragonDance&&a.stages[1]>=6&&a.stages[5]>=6||m.dance&&a.stages[1]>=6&&a.critRank>=3)?{label:'失敗',min:0,max:0}:{label:'変化',min:null,max:null};
 const label=e===0?'無効':e>=4?'かなり抜群':e>1?'抜群':e<=.25?'かなり半減':e<1?'半減':'';
 if(m.fakeOut&&a.firstTurn===false)return {label:'失敗',min:0,max:0};
 if(!hits||(m.soundMove&&a.silenced>0))return {label:'失敗',min:0,max:0};
 if(!e)return {label:'無効',min:0,max:0};
 if(m.ohko)return {label:'一撃必殺',min:100,max:100};
 if(m.endeavor)return {label:d.hp<=a.hp?'失敗':'HP差',min:null,max:null};
 const i=m.category==='physical'?2:4;
 const target=invested=>({...d,ability:visible.ability,item:d.revealedItem===d.item?d.item:null,stats:d.base.map((v,k)=>k===0?(d.fixedHp??v+75+(invested?32:0)):k===i?(invested?Math.floor((v+52)*1.1):v+20):(m.foulPlay&&k===1||m.puppet&&(k===1||k===3))&&!invested?Math.floor((v+52)*1.1):v+20)});
 const low=target(true),high=target(false);
 return {label,min:Math.floor(damage(a,low,m,85,criticalChance(m,a)===1,false,s)*(['rock','double'].includes(m.multiHit)?minimumHits(s,a,m):1)*100/low.stats[0]),max:Math.floor(damage(a,high,m,100,criticalChance(m,a)===1,false,s)*(['rock','double'].includes(m.multiHit)?hits:1)*100/high.stats[0])};
}
const isDisabled=(c,i)=>i>=0&&c.disableTurns>0&&c.disabledMove===i;
// Torment affects the next selection, not a move chosen before it was applied.
// Charging and locked multi-turn moves complete without making a new selection.
const isTormented=(c,i)=>i>=0&&c.torment&&!c.tormentPending&&c.lastMove===i&&c.rampageMove==null&&c.airborneMove==null;
export const canUseMove=(c,i)=>!isDisabled(c,i)&&!isTormented(c,i)&&(c.rampageMove!=null?i===c.rampageMove&&!!c.moves[i]:c.airborneMove!=null?i===c.airborneMove&&!!c.moves[i]:i===-1?!c.moves.some((m,k)=>canUseMove(c,k)):!!c.moves[i]&&(c.pp?.[i]??c.moves[i].pp)>0&&!((activeItem(c)==='vest'||c.taunted>0)&&c.moves[i].category==='status')&&(!items[activeItem(c)]?.choice||c.lockedMove==null||c.lockedMove===i)&&(!(c.encoreTurns>0)||c.encoreMove===i));
const moveScore=(s,a,d,m)=>{
 if(m.fakeOut&&a.firstTurn===false||m.bounce&&s.gravity||terrainBlocked(s,m,d,a)||m.category==='status'||m.soundMove&&a.silenced>0||!accuracyChance(m,a,d,s))return 0;
 if(m.sucker&&!d.moves.some((other,i)=>other.category!=='status'&&canUseMove(d,i))&&!canUseMove(d,-1))return 0;
 return damage(a,d,m,100,criticalChance(m,a)===1,rankedStat(a,5)<rankedStat(d,5),s)*(['rock','silver'].includes(m.multiHit)?expectedHits(s,a,m,d):hitLimit(s,m))*((m.ohko||m.multiHit==='silver'||activeItem(d)==='brightPowder')?accuracyChance(m,a,d,s)/100:1)*(m.bounce&&a.airborneMove==null?.5:1);
};
const movePriority=(m,a)=>((m?.priority??(m?.name==='かげうち'?1:0))+(a?.ability==='いたずらごころ'&&m?.category==='status'?1:0));
// A move which affects the user or field can still resolve if the opposing
// active character fainted earlier in this turn (e.g. Rocky Helmet recoil).
const noTargetNeeded=m=>m.category==='status'&&!!(m.recover||m.rest||m.substitute||m.swordsDance||m.dragonDance||m.dance||m.calmMind||m.bulkUp||m.aquaRing||m.amnesia||m.agility||m.evasionBoost||m.protect||m.gravity||m.trickRoom||m.magicRoom||m.psychicTerrain||m.mistyTerrain||m.electricTerrain||m.baton||m.stealthRock||m.stickyWeb||m.spikes||m.toxicSpikes||m.shellSmash||m.reflect||m.lightScreen||m.perishSong);
// Priority is insurance against a faster foe or its own priority attack.
// Check the public roster rather than the hidden opponent loadout.
export function needsPriority(s,a,d){
 const species=roster.find(c=>c.id===d.id);
 return !!(!guaranteedFaster(s,a,d)||(species?.moves??d.moves).some(m=>m.category!=='status'&&movePriority(m)>0)||d.revealedMoves?.some(i=>d.moves[i]?.category!=='status'&&movePriority(d.moves[i])>0));
}
// Prefer a priority move when both attacks can finish the current opponent reliably.
export function guaranteedKO(s,a,d,m){
 if(m.fakeOut&&a.firstTurn===false||m.bounce&&a.airborneMove==null||m.bounce&&s.gravity||d.airborneMove!=null&&!s.gravity&&!hitsAirborne(m)||m.category==='status'||m.contact&&d.ability==='げんし'||!hitLimit(s,m)||terrainBlocked(s,m,d,a)||!matchup(m,d,s,a)||m.soundMove&&a.silenced>0||accuracyChance(m,a,d,s)<100)return false;
 if(m.sucker&&!d.moves.some((other,i)=>other.category!=='status'&&canUseMove(d,i))&&!canUseMove(d,-1))return false;
 if(uncleGuardFloor(d)!==null)return false;
 const dealt=damage(a,d,m,85,criticalChance(m,a)===1,false,s);
 let hp=d.hp,item=activeItem(d);
 for(let i=0;i<minimumHits(s,a,m);i++){
  if(item==='sash'&&hp===d.maxHp&&dealt>=hp){hp=1;item=null}
  else hp=Math.max(0,hp-dealt);
  if(hp===0)return true;
  if(item==='sitrus'&&hp*2<=d.maxHp){hp=Math.min(d.maxHp,hp+Math.max(1,Math.floor(d.maxHp/4)));item=null}
 }
 return false;
}
export function priorityFinisher(s,side){
 const a=s.teams[side][s.active[side]],d=s.teams[1-side][s.active[1-side]];
 if(!a.hp||!d.hp||a.status==='sleep'||a.status==='freeze'||a.status==='paralysis'||a.confusion||!needsPriority(s,a,d))return null;
 const candidates=a.moves.map((m,i)=>({m,i})).filter(({m,i})=>movePriority(m)>0&&!m.sucker&&canUseMove(a,i)&&(!d.subHp||m.soundMove)&&guaranteedKO(s,a,d,m)).sort((x,y)=>movePriority(y.m)-movePriority(x.m));
 return candidates.length?{kind:'move',index:candidates[0].i}:null;
}
// A finish that is independent of the opponent's reply and damage RNG.
// This is intentionally conservative: a merely likely knockout is left to search.
export function guaranteedFinish(s,side){
 if(s.winner!==null||s.pendingSwitch||s.teams[1-side].filter(c=>c.hp>0).length!==1)return null;
 const a=s.teams[side][s.active[side]],d=s.teams[1-side][s.active[1-side]];
 if(a.hp<=0||d.hp<=0||a.status==='sleep'||a.status==='freeze'||a.status==='paralysis'||a.confusion>0||d.protectTurn===s.turn)return null;
 const replies=d.moves.filter((m,i)=>canUseMove(d,i));
 if(!replies.length)replies.push(struggle);
 const speed=(rankedStat(a,5)-rankedStat(d,5))*(s.trickRoom?-1:1);
 const order=a.moves.map((_,i)=>i).sort((i,j)=>needsPriority(s,a,d)?movePriority(a.moves[j])-movePriority(a.moves[i]):0);
 for(const i of order){
  const m=a.moves[i];
  if(!canUseMove(a,i)||m.category==='status'||m.sucker&&replies.some(n=>n.category==='status'))continue;
  if(!replies.every(n=>movePriority(m)>movePriority(n)||movePriority(m)===movePriority(n)&&speed>0))continue;
  if(d.subHp&&!m.soundMove||m.contact&&activeItem(d)==='helmet')continue;
  // A recoil or residual KO of our own last character is not a proven win.
  if(s.teams[side].filter(c=>c.hp>0).length===1&&(a.status==='burn'||a.status==='poison'||a.status==='toxic'||activeItem(a)==='orb'&&a.hp<=Math.max(1,Math.floor(a.maxHp/10))||m.recoil))continue;
  if(guaranteedKO(s,a,d,m))return {kind:'move',index:i};
 }
 return null;
}
// A fragile Coco should be sent in without taking a hit, not used as a
// defensive pivot. This is an AI policy, not a restriction on legal switches.
export function cocoEntrySafe(s,side,index,{freeEntry=false}={}){
 const c=s.teams[side][index],a=s.teams[side][s.active[side]],d=s.teams[1-side][s.active[1-side]];
 if(c?.id!=='coco')return true;
 if(freeEntry||!a.hp||!d.hp||side===0&&(s.pendingSwitch?.reason==='revive'||s.pendingSwitch?.next>=2))return true;
 if(d.status==='sleep'&&d.sleepTurns>0)return true;
 const moves=d.moves.filter((m,i)=>canUseMove(d,i));if(canUseMove(d,-1))moves.push(struggle);
 return moves.every(m=>m.category==='status'||m.sucker||terrainBlocked(s,m,c,d)||!damage(d,c,m,100,false,false,s));
}
export function chooseCpu(s){
 const a=s.teams[1][s.active[1]],d=s.teams[0][s.active[0]];
 if(a.rampageMove!=null)return {kind:'move',index:a.rampageMove};
 if(a.airborneMove!=null)return {kind:'move',index:a.airborneMove};
 const preferPriority=needsPriority(s,a,d);
 const best=a.moves.map((m,i)=>({i,score:moveScore(s,a,d,m),ko:guaranteedKO(s,a,d,m),priority:movePriority(m)})).filter(({i})=>canUseMove(a,i)).sort((x,y)=>(preferPriority?(y.ko?y.priority:0)-(x.ko?x.priority:0):0)||y.score-x.score||y.priority-x.priority)[0];
 if(!best||(best.score===0&&a.lockedMove!=null)){
  const next=s.teams[1].map((c,i)=>({i,score:Math.max(...c.moves.map(m=>moveScore(s,c,d,m)))})).filter(({i,score})=>i!==s.active[1]&&s.teams[1][i].hp>0&&score>0&&cocoEntrySafe(s,1,i)).sort((a,b)=>b.score-a.score)[0];
  if(next&&!isTrapped(s,1))return {kind:'switch',index:next.i};
 }
 return {kind:'move',index:best?.i??-1};
}
// Attack sound mapping. Individual moves can override the default with sound.
const attackSounds={
 'のしかかり':'hit','シャドーボール':'explosion','かえんほうしゃ':'explosion','ムーンフォース':'explosion',
 'サイコキネシス':'explosion','マジカルシャイン':'explosion','10まんボルト':'electrical_shot','れいとうビーム':'gun_shot',
 'エアスラッシュ':'cut','ぼうふう':'cut','ねっぷう':'explosion','エナジーボール':'explosion',
 'サイコカッター':'cut','インファイト':'hit','アイアンヘッド':'hit',
 'かげうち':'cut','かみくだく':'hit','じゃれつく':'hit','どくづき':'cut',
 'ラスターカノン':'gun_shot','あくのはどう':'explosion','だいちのちから':'explosion'
};
const attackSound=m=>m.sound??attackSounds[m.name]??(m.type==='electric'?'electrical_shot':m.category==='physical'?'hit':'explosion');
// Each step contains a complete battle snapshot and a display duration.
export function resolveSequence(s,action,rng=Math.random,options={}){
  if(s.winner!==null)return [];
  // Optional finite chance oracle for proof search. Live RNG semantics are unchanged.
  const coin=p=>options.chanceOracle?options.chanceOracle.coin(p):rng()<p;
  const pct=p=>options.chanceOracle?options.chanceOracle.coin(p/100):rng()*100<p;
  // Search can integrate Scald's burn/no-burn branches at their exact
  // probabilities. Live play never sets this option and still rolls normally.
  const burnRoll=(side,p)=>{const rolled=pct(p);return options.burnOverride?.side===side?options.burnOverride.result:rolled};
  const integer=n=>options.chanceOracle?options.chanceOracle.integer(n):Math.min(n-1,Math.floor(rng()*n));
  // Fast simulation shares immutable roster data; copy every mutable array/record.
  const n=options.fast?{...s,active:[...s.active],logs:[...s.logs],...(s.pendingSwitch?{pendingSwitch:structuredClone(s.pendingSwitch)}:{}),teams:s.teams.map(t=>t.map(c=>({...c,stages:[...c.stages],pp:[...c.pp],revealedMoves:[...c.revealedMoves]})))}:structuredClone(s),steps=[];
  const alive=side=>n.teams[side].some(c=>c.hp>0);
  const current=side=>n.teams[side][n.active[side]];
  const emit=(message,delay=850,sound=null,ability=null,itemNotice=null,statNotice=null)=>{if(message&&!options.fast)n.logs.push(message);if(options.fast)steps[0]={state:n,delay:0};else steps.push({state:structuredClone(n),delay,sound,ability,itemNotice,statNotice})};
  const itemNotice=(c,side,item)=>({side,name:c.name,item:items[item].name});
  const name=(c,side)=>`${options.pvp?(side===0?'A：':'B：'):side===1?'相手の':''}${c.name}`;
  // All damage sources go through this helper, including indirect and
  // self-inflicted damage. A substitute absorbs damage without hurting its owner;
  // HP paid as the cost of creating a substitute is not a damage event.
  const takeDamage=(c,side,amount,report)=>{
    const before=c.hp;
    c.hp=Math.max(0,before-Math.max(0,amount));
    report();
    if(c.hp<=0||c.hp>=before||c.ability!=='さかうらみ')return;
    const changes=[[1,'攻撃',1],[5,'素早さ',1],[2,'防御',-1],[4,'特防',-1]]
      .filter(([index,,delta])=>delta>0?c.stages[index]<6:c.stages[index]>-6);
    if(!changes.length)return;
    c.revealedAbility=true;
    const ability={side,name:c.name,ability:c.ability};
    emit(`${name(c,side)}のさかうらみ！`,950,'activate',ability);
    for(const [index,stat,delta] of changes){
      c.stages[index]+=delta;
      emit(`${name(c,side)}の${stat}が${delta>0?'上がった':'下がった'}！`,850,delta>0?'up':'down',ability,null,{side,stat,delta});
    }
  };
  // Queue Gaze only on an actual post-lead entry. Wait for both switch-ins
  // (including simultaneous replacements) before selecting the opposing target.
  const flushGaze=()=>{
    for(const side of [0,1].sort((x,y)=>rankedStat(current(y),5)-rankedStat(current(x),5))){
      const c=current(side),d=current(1-side);
      if(!c.gazePending)continue;
      if(c.hp<=0||c.ability!=='しせんゆうどう'){c.gazePending=false;continue}
      if(d.hp<=0)continue;
      c.gazePending=false;c.revealedAbility=true;
      const ability={side,name:c.name,ability:c.ability};
      emit(null,650);emit(`${name(c,side)}のしせんゆうどう！`,950,'activate',ability);
      if(!d.types.includes('ghost')){d.trappedBy=c.id;emit(`${name(d,1-side)}は交代できなくなった！`,850,null,ability)}
    }
  };
  const entryAbility=(side,announceItem=true)=>{
    const c=current(side);c.seen=true;
    if(announceItem&&activeItem(c)==='balloon')activateItem(c,side,'balloon',`${name(c,side)}はふうせんで浮いている！`);
    if(c.ability==='しせんゆうどう')return; // Skill Swap is not a field entry.
    if(c.ability==='せんのう'){
      const d=current(1-side);if(d.hp<=0)return;
      c.revealedAbility=true;const ability={side,name:c.name,ability:c.ability};
      emit(null,650);emit(`${name(c,side)}のせんのう！`,950,'activate',ability);
      for(const [index,stat] of [[1,'攻撃']]){
       if(d.stages[index]<=-6){emit(`${name(d,1-side)}の${stat}はこれ以上下がらない！`,850,null,ability);continue}
       d.stages[index]--;emit(`${name(d,1-side)}の${stat}が下がった！`,850,'down',ability,null,{side:1-side,stat,delta:-1});
      }
      return;
    }
    if(c.ability==='ふゆう'){emit(null,650);c.revealedAbility=true;emit(`${name(c,side)}は宙に浮いている！`,950,'activate',{side,name:c.name,ability:c.ability});if(n.gravity>0)emit(`${name(c,side)}は重力の効果で地面に落とされた！`,850);return}
    if(terrainAbilities[c.ability]){const key=terrainAbilities[c.ability];if(n[key]>0)return;emit(null,650);c.revealedAbility=true;const ability={side,name:c.name,ability:c.ability};emit(`${name(c,side)}の${c.ability}！`,950,'activate',ability);setTerrain(n,key,c);emit(terrainNames[key]+'が広がった！',850,null,ability);return}
    if(c.ability!=='まじょのあかし'||n.teams[side].filter(x=>x.hp>0).length!==1||c.hp<=0)return;
    c.revealedAbility=true;
    const ability={side,name:c.name,ability:c.ability};
    emit(`${name(c,side)}のまじょのあかし！`,950,'activate',ability);
    const old=c.stages[5];c.stages[5]=Math.min(6,old+2);
    if(c.stages[5]>old)emit(`${name(c,side)}の素早さがぐーんと上がった！`,850,'up',ability,null,{side,stat:'素早さ',delta:c.stages[5]-old});
    else emit(`${name(c,side)}の素早さはこれ以上上がらない！`,850,null,ability);
  };
  const faint=(c,side)=>{if(!c.hp&&!c.fainted){c.gazePending=false;c.fainted=true;c.faintCount=(c.faintCount??0)+1;if(n.deathCount!=null)n.deathCount++;if(current(1-side).trappedBy===c.id)current(1-side).trappedBy=null;emit(`${name(c,side)}は倒れた！`,side===1?2300:1100,'faint')}};
  const activateItem=(c,side,item,message)=>{emit(null,item==='sitrus'?750:350);c.revealedItem=item;const notice=itemNotice(c,side,item);emit(message??`${name(c,side)}の${items[item].name}！`,950,'activate',null,notice);return notice};
  const psychicSeeds=()=>{
    if(!n.psychicTerrain)return;
    for(const side of [0,1]){const c=current(side);if(c.hp<=0||activeItem(c)!=='psychicSeed'||c.stages[4]>=6)continue;
      const notice=activateItem(c,side,'psychicSeed');c.item=null;c.stages[4]++;
      emit(`${name(c,side)}の特防が上がった！`,850,'up',null,notice,{side,stat:'特防',delta:1});
    }
  };
  n.stealthRock=[...(s.stealthRock??[false,false])];n.spikes=[...(s.spikes??[0,0])];n.toxicSpikes=[...(s.toxicSpikes??[0,0])];n.stickyWeb=[...(s.stickyWeb??[false,false])];
  const onEntry=(side,deferGaze=false)=>{const c=current(side);c.firstTurn=true;c.seen=true;
    const hazard=(amount,message)=>{takeDamage(c,side,Math.max(1,Math.floor(amount)),()=>emit(message,850,'hit'));berry(c,side);faint(c,side)};
    if(n.stealthRock[side]&&c.hp>0)hazard(c.maxHp*effectiveness('rock',c.types)/8,`${name(c,side)}にとがった岩が突き刺さった！`);
    if(c.hp>0&&grounded(c,n)&&n.spikes[side])hazard(c.maxHp*[0,1/8,1/6,1/4][n.spikes[side]],`${name(c,side)}はまきびしのダメージを受けた！`);
    if(c.hp>0&&grounded(c,n)&&n.toxicSpikes[side]){
      if(c.types.includes('poison')){n.toxicSpikes[side]=0;emit(`${name(c,side)}はどくびしを回収した！`)}
      else if(!c.types.includes('steel')&&!c.status&&!mistProtected(n,c)){c.status=n.toxicSpikes[side]===2?'toxic':'poison';c.toxicCounter=0;emit(`${name(c,side)}は${c.status==='toxic'?'もうどく':'どく'}になった！`,850,'poison');wakeBerry(c,side)}
    }
    if(c.hp>0&&grounded(c,n)&&n.stickyWeb[side]&&c.stages[5]>-6){c.stages[5]--;emit(`${name(c,side)}はねばねばネットに引っかかり、素早さが下がった！`,850,'down',null,null,{side,stat:'素早さ',delta:-1})}
    if(c.hp>0){entryAbility(side);psychicSeeds();if(c.ability==='しせんゆうどう')c.gazePending=true;if(!deferGaze)flushGaze()}
  };
  const wakeBerry=(c,side)=>{
    const item=activeItem(c),cure=item==='chesto'?'sleep':items[item]?.cure;if(c.hp<=0||!cure)return;
    const status=!!c.status&&(cure==='all'||cure===c.status||cure==='poison'&&c.status==='toxic'),confusion=c.confusion>0&&['all','confusion'].includes(cure);
    if(!status&&!confusion)return;
    const wasSleep=c.status==='sleep',notice=activateItem(c,side,item);c.item=null;
    if(status){c.status=null;c.sleepTurns=0;c.freezeBlocks=0;c.toxicCounter=0}
    if(confusion)c.confusion=0;
    emit(wasSleep&&status?`${name(c,side)}は目を覚ました！`:`${name(c,side)}の状態異常・混乱が治った！`,850,null,null,notice);
  };
  const heal=(c,side,amount,item)=>{if(c.hp<=0||c.hp>=c.maxHp)return;const notice=activateItem(c,side,item);if(items[item]?.berryHeal)c.item=null;c.hp=Math.min(c.maxHp,c.hp+Math.max(1,amount));emit(`${name(c,side)}は${items[item].name}でHPを回復した！`,850,'heal',null,notice)};
  const berry=(c,side)=>{if(c.hp<=0)return;const item=activeItem(c),info=items[item];if(!info)return;
    if(info.berryHeal&&c.hp*2<=c.maxHp){heal(c,side,info.berryHeal<1?Math.floor(c.maxHp*info.berryHeal):info.berryHeal,item);return}
    if(c.hp*4>c.maxHp)return;
    const choices=info.pinchRandom?[1,2,3,4,5].filter(i=>c.stages[i]<6):info.pinchStat&&c.stages[info.pinchStat]<6?[info.pinchStat]:[];
    if(choices.length){const i=choices[integer(choices.length)],delta=Math.min(6-c.stages[i],info.pinchRandom?2:1),stat=['HP','攻撃','防御','特攻','特防','素早さ'][i];const notice=activateItem(c,side,item);c.item=null;c.stages[i]+=delta;emit(`${name(c,side)}の${stat}が上がった！`,850,'up',null,notice,{side,stat,delta})}
    else if(info.pinchCrit&&c.critRank<3){const notice=activateItem(c,side,item);c.item=null;const delta=Math.min(2,3-c.critRank);c.critRank+=delta;emit(`${name(c,side)}の急所ランクが上がった！`,850,'up',null,notice,{side,stat:'急所',delta})}
  };
  const resetStages=c=>{if(Object.hasOwn(c,'originalAbility')){c.ability=c.originalAbility;c.abilityDescription=c.originalAbilityDescription;delete c.originalAbility;delete c.originalAbilityDescription}c.torment=false;c.tormentPending=false;c.aquaRing=false;c.previousMoveFailed=false;c.moveFailedThisTurn=null;c.stages=[0,0,0,0,0,0];c.lockedMove=null;c.airborneMove=null;c.rampageMove=null;c.rampageTurns=0;c.lastMove=null;c.encoreTurns=0;c.encoreMove=null;c.disableTurns=0;c.disabledMove=null;c.silenced=0;c.critRank=0;c.accuracyStage=0;c.evasionStage=0;c.confusion=0;c.drowsy=0;c.protectStreak=0;c.protectTurn=0;c.subHp=0;c.substituteAttempts=0;c.toxicCounter=0;c.taunted=0;c.perishCount=0;c.trappedBy=null;c.gazePending=false};
  const reserves=side=>n.teams[side].map((c,i)=>i).filter(i=>i!==n.active[side]&&n.teams[side][i].hp>0);
  const pickReserve=(side,freeEntry=false)=>{const list=reserves(side);if(!options.exactActions&&!options.pvp&&side===1&&freeEntry&&current(side).id==='nanoka'&&current(0).id==='hanna'&&current(0).hp>0){const foe=current(0);const j=list.find(i=>{const q=n.teams[side][i];return q.id==='noa'&&q.moves.some((m,k)=>m.name==='アクアジェット'&&canUseMove(q,k)&&guaranteedKO(n,q,foe,m));});if(j!==undefined)return j;}const chosen=(side===1?options.cpuChooseSwitch??options.chooseSwitch:options.chooseSwitch)?.(n,side,list,{freeEntry});return list.includes(chosen)?chosen:list[0]};
  const clearSpeedObservation=()=>{n.speedObservation=null};
  const switchTo=(side,index,baton=false,deferGaze=false)=>{const old=current(side);emit(null,300);clearSpeedObservation();const pass=baton?{stages:[...old.stages],accuracyStage:old.accuracyStage,evasionStage:old.evasionStage,critRank:old.critRank,subHp:old.subHp,aquaRing:!!old.aquaRing}:null;if(current(1-side).trappedBy===old.id)current(1-side).trappedBy=null;resetStages(old);n.active[side]=index;if(pass)Object.assign(current(side),pass);emit(`${name(old,side)}を戻した！ ${name(current(side),side)}を繰り出した！`,1150,'switch');onEntry(side,deferGaze)};
  const revive=side=>{const c=current(side);if(c.hp!==0||c.ability!=='しにもどり'||c.revivalUsed||!reserves(side).length)return false;c.revivalUsed=true;c.revealedAbility=true;const ability={side,name:c.name,ability:c.ability};emit(`${name(c,side)}のしにもどり！`,950,'activate',ability);c.hp=1;c.fainted=false;if(n.deathCount!=null)n.deathCount=Math.max(0,n.deathCount-1);c.status=null;c.sleepTurns=0;c.freezeBlocks=0;resetStages(c);emit(`${name(c,side)}はHP1で復活した！`,850,'heal',ability);return true};
  const stopRampage=c=>{c.rampageMove=null;c.rampageTurns=0};
  const pending=n.pendingSwitch;
  if(options.pvp&&pending?.reason==='replacement'){
    const replacements=options.replacements??{};
    if(!pending.sides.every(side=>reserves(side).includes(replacements[side])))return [];
    n.pendingSwitch=null;
    for(const side of pending.sides)switchTo(side,replacements[side],false,pending.sides.length>1);
    flushGaze();
    if(!alive(0)||!alive(1)){n.winner=alive(0)?0:alive(1)?1:2;emit(null,0);}
    else {const sides=[0,1].filter(side=>!current(side).hp);if(sides.length)n.pendingSwitch={reason:'replacement',sides};emit(null,0);}
    return steps;
  }
  if(pending){
    const side=options.pvp?(pending.side??0):0;
    if(action.kind!=='switch'||!reserves(side).includes(action.index))return [];
    n.pendingSwitch=null;switchTo(side,action.index,pending.reason==='baton');
    if(pending.reason==='revive')return steps;
  }
  if(!pending&&current(0).hp===0){
    if(action.kind!=='switch'||!n.teams[0][action.index]?.hp)return [];
    clearSpeedObservation();n.active[0]=action.index;
    emit(`いけ！ ${current(0).name}！`,1150,'switch');
    onEntry(0);
    if(!alive(0)){n.winner=1;emit(null,0,'defeat')}
    return steps;
  }
  if(!pending&&action.kind==='switch'&&(isTrapped(n,0)||!n.teams[0][action.index]?.hp||action.index===n.active[0]))return [];
  if(!pending&&action.kind==='move'&&(!canUseMove(current(0),action.index)))return [];
  const actions=pending?.actions??[action,options.opponentAction??chooseCpu(n)];
  if(!options.exactActions&&!options.pvp&&!pending&&current(1).id==='sherry'){const a=current(1),d=current(0),choices=a.moves.map((m,i)=>({m,i})).filter(({m,i})=>canUseMove(a,i)&&m.category!=='status');const late=guaranteedFaster(n,d,a),incoming=Math.max(0,...d.moves.map((m,i)=>canUseMove(d,i)&&m.category!=='status'?damage(d,a,m,100,false,true,n)*hitLimit(n,m):0));const drain=choices.find(({m})=>m.latePower&&!d.subHp&&damage(a,d,m,85,false,late,n)>=d.hp&&(guaranteedFaster(n,a,d)||incoming<a.hp));const finisher=choices.find(({m})=>movePriority(m)>0&&guaranteedKO(n,a,d,m));const normal=choices.filter(({m})=>movePriority(m)===0&&m.accuracy===100&&!d.subHp&&incoming<a.hp&&damage(a,d,m,85,false,late,n)*hitLimit(n,m)>=d.hp).sort((x,y)=>damage(a,d,y.m,93,false,late,n)-damage(a,d,x.m,93,false,late,n))[0];const best=finisher??drain??normal??(actions[1].kind==='move'?drain:null)??(d.id==='sherry'&&actions[1].kind==='move'?choices.sort((x,y)=>damage(a,d,y.m,93,false,late,n)*y.m.accuracy-damage(a,d,x.m,93,false,late,n)*x.m.accuracy)[0]:null);if(best)actions[1]={kind:'move',index:best.i};}
  if(!options.exactActions&&!options.pvp&&!pending&&current(0).id==='hanna'){const a=current(1),d=current(0);const find=f=>a.moves.findIndex((m,i)=>f(m)&&canUseMove(a,i));let i=-1;if(a.id==='nanoka'){i=find(m=>m.pivot);if(i<0)i=find(m=>m.multiHit==='silver');}else if(a.id==='anan'){i=find(m=>m.name==='ヘドロばくだん');}else if(a.id==='noa'){const jet=find(m=>m.name==='アクアジェット');if(jet>=0&&guaranteedKO(n,a,d,a.moves[jet]))i=jet;else i=find(m=>m.liquidControl);if(i<0)i=jet;}if(i>=0)actions[1]={kind:'move',index:i};}
  if(!pending)for(const side of [0,1]){const c=current(side);if(c.rampageMove!=null)actions[side]={kind:'move',index:c.rampageMove}}
  if(!pending&&options.opponentAction){const x=actions[1];if(x.kind==='switch'&&(isTrapped(n,1)||!reserves(1).includes(x.index))||x.kind==='move'&&!canUseMove(current(1),x.index))return []}
  // Keep the current result across a mid-turn pivot prompt. The previous result
  // remains unchanged until the full turn ends, including for damage previews.
  if(!pending)for(const side of [0,1])current(side).moveFailedThisTurn=null;
  if(!pending)n.switchStreak=actions.map((act,side)=>act.kind==='switch'?(s.switchStreak?.[side]??0)+1:0);
  const priority=side=>actions[side].kind==='switch'?6:movePriority(current(side).moves[actions[side].index],current(side));
  const difference=priority(0)-priority(1)||(rankedStat(current(0),5)-rankedStat(current(1),5))*(n.trickRoom&&actions.every(x=>x.kind==='move')?-1:1);
  const order=pending?.order??(difference>0?[0,1]:difference<0?[1,0]:coin(.5)?[0,1]:[1,0]);
  if(!pending&&actions.every(x=>x.kind==='move')&&priority(0)===0&&priority(1)===0){
    const signature=speedSignature(n),old=n.speedObservation,history=n.speedObservations??{};
    const previous=Object.hasOwn(history,signature)?history[signature]:old?.signature===signature?old.first:undefined;
    const first=previous!==undefined&&previous!==order[0]?null:order[0];
    n.speedObservation={signature,first};n.speedObservations={...history,[signature]:first};
  }
  const flinched=new Set(pending?.flinched??[]);
  const plannedLanding=actions.map((act,side)=>current(side).airborneMove!=null?current(side).airborneMove:null);
  const simultaneousSwitches=!pending&&actions.every(act=>act.kind==='switch');
  for(let pos=pending?.next??0;pos<order.length;pos++){
    const side=order[pos];
    const a=current(side),d=current(1-side);let act=actions[side];
    if(act.kind==='skip'||a.hp<=0||d.hp<=0&&!alive(1-side))continue;
    if(act.kind==='switch'){
      switchTo(side,act.index,false,simultaneousSwitches);
      continue;
    }
    const firstTurn=a.firstTurn!==false;a.firstTurn=false;a.moveFailedThisTurn=true;
    if(plannedLanding[side]!=null&&a.airborneMove==null){emit('しかし上手く決まらなかった！');continue;}
    const rampaging=a.rampageMove!=null;
    let rampageCompleted=false;
    try{
    const landing=a.airborneMove!=null;
    if(landing){act={kind:'move',index:a.airborneMove};actions[side]=act;a.airborneMove=null;}
    if(flinched.has(side)){emit(`${name(a,side)}はひるんで動けなかった！`);continue}
    if(a.status==='paralysis'&&coin(.25)){emit(`${name(a,side)}は体がしびれて動けなかった！`,850);continue}
    if(a.status==='freeze'&&!selfThawMoves.has(a.moves[act.index]?.name)){
      if((a.freezeBlocks??0)>=2||coin(.25)){a.status=null;a.freezeBlocks=0;emit(`${name(a,side)}の氷が解けた！`,850)}
      else{a.freezeBlocks=(a.freezeBlocks??0)+1;emit(`${name(a,side)}は凍ってしまって動かない！`,850,'freeze');continue}
    }
    if(a.status==='sleep'){if(a.sleepTurns>0){a.sleepTurns--;emit(`${name(a,side)}は眠っていて動かない！`,850,'sleep');continue}a.status=null;emit(`${name(a,side)}は目を覚ました！`)}
    if(a.confusion>0){a.confusion--;if(a.confusion===0)emit(`${name(a,side)}の混乱が解けた！`);else{emit(`${name(a,side)}は混乱している！`);if(coin(1/3)){const selfDamage=damage({...a,item:null},a,{type:'normal',category:'physical',power:40,struggle:true,indirect:true},100);takeDamage(a,side,selfDamage,()=>emit(`${name(a,side)}はわけもわからず自分を攻撃した！`,850,'hit'));faint(a,side);continue}}}
    if(isDisabled(a,act.index)){emit(`${name(a,side)}はかなしばりで${a.moves[act.index]?.name??'技'}が出せない！`);continue;}
    if(!landing&&!rampaging&&a.encoreTurns>0&&act.kind==='move'&&(act.index!==a.encoreMove||!canUseMove(a,act.index))){act={kind:'move',index:canUseMove(a,a.encoreMove)?a.encoreMove:-1};actions[side]=act}
    if(!landing&&!rampaging&&isTormented(a,act.index)){emit(`${name(a,side)}はいちゃもんで同じ技を続けて出せない！`);continue}
    const m=act.index===-1?struggle:a.moves[act.index];if(m?.category==='status'&&a.taunted>0){emit(`${name(a,side)}はちょうはつされて、${m.name}が出せない！`);continue}if(!m||!landing&&!canUseMove(a,act.index))continue;
    if(d.hp<=0&&!noTargetNeeded(m)){emit('相手がいないため技を出せなかった！',850);continue}
    if(act.index!==-1&&!landing&&!rampaging){a.pp[act.index]--;if(items[activeItem(a)]?.choice)a.lockedMove=act.index; if(activeItem(a)==='leppa'&&a.pp[act.index]===0){const notice=activateItem(a,side,'leppa');a.item=null;a.pp[act.index]=Math.min(10,m.pp);emit(`${name(a,side)}の${m.name}のPPが回復した！`,850,null,null,notice)}}
    a.lastMove=act.index;
    if(m.substitute)a.substituteAttempts=(a.substituteAttempts??0)+1;
    if(act.index!==-1&&!a.revealedMoves.includes(act.index))a.revealedMoves.push(act.index);
    emit(`${name(a,side)}の${m.name}！`,850);
    if(a.ability==='いたずらごころ'&&m.category==='status'&&d.types.includes('dark')&&!noTargetNeeded(m)&&!m.perishSong&&!m.reflect&&!m.lightScreen){emit(`${name(d,1-side)}にはいたずらごころの技が効かなかった！`);continue;}
    if(m.powder&&d.types.includes('grass')){emit(`${name(d,1-side)}には効果がないようだ…`);continue}
    if(m.fakeOut&&!firstTurn){emit('しかし上手く決まらなかった！');continue}
    if(a.status==='freeze'&&selfThawMoves.has(m.name)){a.status=null;a.freezeBlocks=0;emit(`${m.name}の効果で、氷が解けた！`,850);}
    if(terrainBlocked(n,m,d,a)){emit('サイコフィールドに守られた！');continue}
    if(m.soundMove&&a.silenced>0){emit(`${name(a,side)}は音の技が出せない！`);continue}
    if(m.bounce){
      if(n.gravity>0){emit('重力が強くて飛び上がれなかった！');continue}
      if(!landing){a.moveFailedThisTurn=false;a.airborneMove=act.index;emit(`${name(a,side)}は空中へ飛び上がった！`,850);continue;}
    }
    if(d.airborneMove!=null&&!n.gravity&&!hitsAirborne(m)&&(m.forceSwitch||m.category!=='status'||m.toxic||m.yawn||m.sleep||m.freezeStatus||m.paralyze||m.confuse||m.taunt||m.swapStages||m.visionTransfer||m.ignite||m.parting||m.memento||m.encore||m.disable||m.strengthSap||m.swapItems||m.charm||m.lowerAttack||m.lowerDefense||m.lowerSpDefense||m.skillSwap||m.torment)){
      emit(`${name(d,1-side)}は空中にいる！`,850);continue;
    }
    if(m.psychicTerrain||m.mistyTerrain||m.electricTerrain){const key=m.psychicTerrain?'psychicTerrain':m.mistyTerrain?'mistyTerrain':'electricTerrain';if(n[key]>0){emit('しかし上手く決まらなかった！');continue}a.moveFailedThisTurn=false;setTerrain(n,key,a);emit(terrainNames[key]+'が広がった！');if(m.psychicTerrain)psychicSeeds();continue}
    if(m.stickyWeb){
      if(n.stickyWeb[1-side]){emit('しかし上手く決まらなかった！');continue}
      a.moveFailedThisTurn=false;n.stickyWeb[1-side]=true;emit(`${name(d,1-side)}の場にねばねばネットが広がった！`);continue;
    }
    if(m.stealthRock){if(n.stealthRock[1-side])emit('しかし上手く決まらなかった！');else{a.moveFailedThisTurn=false;n.stealthRock[1-side]=true;emit(`${name(d,1-side)}の場にとがった岩が浮かんだ！`,850,'hit')}continue}
    if(m.spikes||m.toxicSpikes){const key=m.spikes?'spikes':'toxicSpikes',cap=m.spikes?3:2;if(n[key][1-side]>=cap)emit('しかし上手く決まらなかった！');else{a.moveFailedThisTurn=false;n[key][1-side]++;emit(`${name(d,1-side)}の場に${m.name}がまかれた！`,850)}continue}
    if(m.shellSmash){for(const [i,stat,amount] of [[2,'防御',-1],[4,'特防',-1],[1,'攻撃',2],[3,'特攻',2],[5,'素早さ',2]]){const old=a.stages[i];a.stages[i]=Math.max(-6,Math.min(6,old+amount));const delta=a.stages[i]-old;if(delta){a.moveFailedThisTurn=false;emit(`${name(a,side)}の${stat}が${delta>0?'ぐーんと上がった':'下がった'}！`,850,delta>0?'up':'down',null,null,{side,stat,delta})}}if(a.moveFailedThisTurn)emit('しかし上手く決まらなかった！');continue}
    if(m.dragonDance){
      if(a.stages[1]>=6&&a.stages[5]>=6){emit('しかし上手く決まらなかった！');continue}
      a.moveFailedThisTurn=false;for(const [index,stat] of [[1,'攻撃'],[5,'素早さ']])if(a.stages[index]<6){a.stages[index]++;emit(`${name(a,side)}の${stat}が上がった！`,850,'up',null,null,{side,stat,delta:1})}
      continue;
    }
    if(m.evasionBoost){
      const delta=Math.min(m.evasionBoost,6-(a.evasionStage??0));
      if(!delta){emit('しかし上手く決まらなかった！');continue}
      a.moveFailedThisTurn=false;a.evasionStage=(a.evasionStage??0)+delta;
      emit(`${name(a,side)}の回避率が${delta===2?'ぐーんと':''}上がった！`,850,'up',null,null,{side,stat:'回避率',delta});continue;
    }
    if(m.agility){
      const delta=Math.min(2,6-a.stages[5]);if(!delta){emit('しかし上手く決まらなかった！');continue}
      a.moveFailedThisTurn=false;a.stages[5]+=delta;emit(`${name(a,side)}の素早さが${delta===2?'ぐーんと':''}上がった！`,850,'up',null,null,{side,stat:'素早さ',delta});continue;
    }
    if(m.protect){
      if(actions[1-side].kind==='switch'||pos>0){a.protectStreak=0;a.protectTurn=0;emit('しかし上手く決まらなかった！');continue}
      const streak=(a.protectTurn??0)===n.turn-1?a.protectStreak??0:0;
      if(streak&&!coin(Math.pow(1/3,streak))){a.protectStreak=0;emit('しかし上手く決まらなかった！');continue}
      a.moveFailedThisTurn=false;a.protectStreak=streak+1;a.protectTurn=n.turn;
      emit(`${name(a,side)}は守りの体勢に入った！`,850,'protect');
      if(m.revealItem&&d.hp>0){if(d.item){d.revealedItem=d.item;emit(`${name(d,1-side)}の持ち物は${items[d.item]?.name??'不明な持ち物'}だった！`)}else emit(`${name(d,1-side)}は持ち物を持っていなかった！`)}
      continue;
    }
    if(d.protectTurn===n.turn&&(m.category!=='status'||m.toxic||m.yawn||m.sleep||m.freezeStatus||m.paralyze||m.confuse||m.taunt||m.swapStages||m.visionTransfer||m.ignite||m.parting||m.memento||m.encore||m.disable||m.strengthSap||m.swapItems||m.charm||m.lowerAttack||m.lowerDefense||m.lowerSpDefense||m.skillSwap||m.torment)){
      emit(`${name(d,1-side)}は攻撃から身を守った！`,850);continue;
    }
    if(m.forceSwitch){
      const list=reserves(1-side);
      if(!list.length){emit('しかし上手く決まらなかった！');continue}
      if(!pct(accuracyChance(m,a,d,n))){emit('しかし外れてしまった！');continue}
      a.moveFailedThisTurn=false;
      // The incoming character must not execute the outgoing one's queued move.
      actions[1-side]={kind:'skip'};
      emit(`${name(d,1-side)}は控えに追い返された！`);switchTo(1-side,list[integer(list.length)]);continue;
    }
    if(m.skillSwap){
      if(!a.ability||!d.ability){emit('しかし上手く決まらなかった！');continue}
      if(!pct(accuracyChance(m,a,d,n))){emit('しかし外れてしまった！');continue}
      for(const c of [a,d])if(!Object.hasOwn(c,'originalAbility')){c.originalAbility=c.ability;c.originalAbilityDescription=c.abilityDescription}
      const own=a.ability,other=d.ability;
      [a.ability,d.ability]=[d.ability,a.ability];[a.abilityDescription,d.abilityDescription]=[d.abilityDescription,a.abilityDescription];
      a.revealedAbility=true;d.revealedAbility=true;a.moveFailedThisTurn=false;clearSpeedObservation();
      emit(`${name(a,side)}の${own}と${name(d,1-side)}の${other}が入れ替わった！`);
      entryAbility(1-side,false);entryAbility(side,false);psychicSeeds();continue;
    }
    if(m.torment){
      if(d.torment){emit('しかし上手く決まらなかった！');continue}
      if(!pct(accuracyChance(m,a,d,n))){emit('しかし外れてしまった！');continue}
      a.moveFailedThisTurn=false;d.torment=true;d.tormentPending=true;
      emit(`${name(d,1-side)}はいちゃもんをつけられた！ 同じ技を続けて出せなくなった！`);continue;
    }
    if(m.swapItems){if(d.subHp||!a.item&&!d.item||!pct(accuracyChance(m,a,d,n))){emit('しかし上手く決まらなかった！');continue}a.moveFailedThisTurn=false;const ai=a.item,di=d.item;[a.item,d.item]=[di,ai];a.revealedItem=a.item??ai;d.revealedItem=d.item??di;a.lockedMove=items[activeItem(a)]?.choice?act.index:null;d.lockedMove=null;emit(`${name(a,side)}と${name(d,1-side)}の持ち物が入れ替わった！`);if(a.item)emit(`${name(a,side)}は${items[a.item].name}を手に入れた！`);if(d.item)emit(`${name(d,1-side)}は${items[d.item].name}を手に入れた！`);continue}
    if(m.visionTransfer){
      const choices=negativeStages(a);
      if(!choices.length||d.subHp>0){emit('しかし上手く決まらなかった！');continue}
      if(!pct(accuracyChance(m,a,d,n))){emit('しかし外れてしまった！');continue}
      const {key,index,value,label}=choices[integer(choices.length)];
      const old=index===null?(d[key]??0):d[key][index];
      const next=Math.max(-6,old+value);
      if(next===old){emit('しかし上手く決まらなかった！');continue}
      a.moveFailedThisTurn=false;if(index===null){a[key]=0;d[key]=next}else{a[key][index]=0;d[key][index]=next}
      emit(`${name(a,side)}は${label}の低下を${name(d,1-side)}に押し付けた！`,950,'up',null,null,{side,stat:label,delta:-value});
      emit(null,450,'down',null,null,{side:1-side,stat:label,delta:next-old});
      continue;
    }
    if(m.substitute){
      const cost=Math.max(1,Math.floor(a.maxHp/4));
      if(a.subHp||a.hp<=cost){emit('しかし上手く決まらなかった！');continue}
      a.moveFailedThisTurn=false;a.hp-=cost;a.subHp=cost;emit(`${name(a,side)}は身代わりを出した！`,850,'substitute');berry(a,side);continue;
    }
    if(m.baton){
      if(!reserves(side).length){emit('しかし上手く決まらなかった！');continue}
      a.moveFailedThisTurn=false;
      if(!options.pvp&&(side===1||options.chooseSwitch))switchTo(side,pickReserve(side,pos>0||!d.hp),true);
      else{n.pendingSwitch={reason:'baton',side,actions,order,next:pos+1,flinched:[...flinched]};emit('交代する魔法少女を選択！',0);return steps}
      continue;
    }
    if(d.subHp&&!m.soundMove&&(m.toxic||m.yawn||m.sleep||m.freezeStatus||m.paralyze||m.confuse||m.parting||m.memento||m.strengthSap||m.swapItems||m.charm||m.lowerAttack||m.lowerDefense||m.lowerSpDefense)){emit('身代わりに防がれた！');continue}
    if(m.reflect||m.lightScreen){
      const key=m.reflect?'reflect':'lightScreen';
      if(a[key]>0){emit('しかし上手く決まらなかった！');continue}
      a.moveFailedThisTurn=false;for(const ally of n.teams[side])ally[key]=5;
      emit(`${name(a,side)}の味方は${m.reflect?'物理':'特殊'}攻撃に強くなった！`);continue;
    }
    if(m.perishSong){
      let applied=false;
      for(const c of [a,d])if(c.hp>0&&!c.perishCount){c.perishCount=4;applied=true}
      a.moveFailedThisTurn=!applied;emit(applied?'歌を聞いた魔法少女は3ターン後に倒れる！':'しかし上手く決まらなかった！');continue;
    }
    if(m.charm||m.lowerAttack||m.lowerDefense||m.lowerSpDefense){
      const index=m.lowerDefense?2:m.lowerSpDefense?4:1,stat=['HP','攻撃','防御','特攻','特防'][index];
      const delta=Math.min(m.charm?2:m.lowerAttack??m.lowerDefense??m.lowerSpDefense,d.stages[index]+6);
      if(!delta){emit('しかし上手く決まらなかった！');continue}
      if(!pct(accuracyChance(m,a,d,n))){emit('しかし外れてしまった！');continue}
      a.moveFailedThisTurn=false;d.stages[index]-=delta;emit(`${name(d,1-side)}の${stat}が${delta===2?'がくっと':''}下がった！`,850,'down',null,null,{side:1-side,stat,delta:-delta});continue;
    }
    if(m.strengthSap){
      if(d.stages[1]<=-6){emit('しかし上手く決まらなかった！');continue}
      if(!pct(accuracyChance(m,a,d,n))){emit('しかし外れてしまった！');continue}
      a.moveFailedThisTurn=false;const amount=rankedStat(d,1);
      d.stages[1]--;emit(`${name(d,1-side)}の攻撃が下がった！`,850,'down',null,null,{side:1-side,stat:'攻撃',delta:-1});
      if(a.hp<a.maxHp){a.hp=Math.min(a.maxHp,a.hp+amount);emit(`${name(a,side)}はHPを回復した！`,850,'heal')}
      continue;
    }
    if(m.calmMind||m.bulkUp){
      const stats=m.bulkUp?[[1,'攻撃'],[2,'防御']]:[[3,'特攻'],[4,'特防']];
      if(stats.every(([index])=>a.stages[index]>=6)){emit('しかし上手く決まらなかった！');continue}
      a.moveFailedThisTurn=false;
      for(const [index,stat] of stats)if(a.stages[index]<6){a.stages[index]++;emit(`${name(a,side)}の${stat}が上がった！`,850,'up',null,null,{side,stat,delta:1})}
      continue;
    }
    if(m.aquaRing){
      if(a.aquaRing){emit('しかし上手く決まらなかった！');continue}
      a.moveFailedThisTurn=false;a.aquaRing=true;emit(`${name(a,side)}は水のベールに包まれた！`);continue;
    }
    if(m.amnesia){
      const delta=Math.min(2,6-a.stages[4]);if(!delta){emit('しかし上手く決まらなかった！');continue}
      a.moveFailedThisTurn=false;a.stages[4]+=delta;emit(`${name(a,side)}の特防が${delta===2?'ぐーんと':''}上がった！`,850,'up',null,null,{side,stat:'特防',delta});continue;
    }
    if(m.rest){
      if(sleepProtected(n,a)){emit(electricProtected(n,a)?'エレキフィールドに守られた！':'ミストフィールドに守られた！');continue}
      if(a.hp>=a.maxHp){emit('しかし上手く決まらなかった！');continue}
      a.moveFailedThisTurn=false;a.hp=a.maxHp;a.status='sleep';a.sleepTurns=2;a.toxicCounter=0;a.drowsy=0;
      emit(`${name(a,side)}は眠ってHPを全回復した！`,850,'heal');wakeBerry(a,side);continue;
    }
    if(m.recover){
      if(a.hp>=a.maxHp){emit('しかし上手く決まらなかった！');continue}
      a.moveFailedThisTurn=false;a.hp=Math.min(a.maxHp,a.hp+Math.max(1,Math.floor(a.maxHp/2)));emit(`${name(a,side)}はHPを回復した！`,850,'heal');continue;
    }
    if(m.paralyze){
      if(mistProtected(n,d)){emit('ミストフィールドに守られた！');continue}
      if(d.types.includes('electric')||!matchup(m,d,n,a)){emit(`${name(d,1-side)}には効果がないようだ…`);continue}
      if(d.status){emit('しかし上手く決まらなかった！');continue}
      if(!pct(accuracyChance(m,a,d,n))){emit('しかし外れてしまった！');continue}
      a.moveFailedThisTurn=false;d.status='paralysis';d.drowsy=0;emit(`${name(d,1-side)}はまひした！`,850);continue;
    }
    if(m.toxic){
      if(mistProtected(n,d)){emit('ミストフィールドに守られた！');continue}
      if(d.types.includes('poison')||d.types.includes('steel')){emit(`${name(d,1-side)}には効果がないようだ…`);continue}
      if(d.status){emit('しかし上手く決まらなかった！');continue}
      if(!a.types.includes('poison')&&!pct(accuracyChance(m,a,d,n))){emit('しかし外れてしまった！');continue}
      a.moveFailedThisTurn=false;d.status='toxic';d.toxicCounter=0;d.drowsy=0;emit(`${name(d,1-side)}は猛毒を浴びた！`,850,'poison');continue;
    }
    if(m.yawn){
      if(sleepProtected(n,d)){emit(electricProtected(n,d)?'エレキフィールドに守られた！':'ミストフィールドに守られた！');continue}
      if(d.status||d.drowsy>0){emit('しかし上手く決まらなかった！');continue}
      a.moveFailedThisTurn=false;d.drowsy=2;emit(`${name(d,1-side)}は眠気をもよおした！`,850);continue;
    }
    if(m.trickRoom){a.moveFailedThisTurn=false;if(n.trickRoom){n.trickRoom=0;emit('時空のゆがみが元に戻った！')}else{n.trickRoom=5;emit('時空がゆがみ始めた！')}continue}
     if(m.magicRoom){a.moveFailedThisTurn=false;n.magicRoom=n.magicRoom?0:5;for(const c of n.teams.flat())c.itemsSuppressed=!!n.magicRoom;emit(n.magicRoom?'不思議な空間が広がり、持ち物の効果がなくなった！':'マジックルームが解除され、持ち物の効果が戻った！');continue}
    if(m.disable){
      const i=d.lastMove;
      if(i==null||i<0||d.disableTurns>0||!d.moves[i]||!(d.pp[i]>0)){emit('しかし上手く決まらなかった！');continue}
      if(!pct(accuracyChance(m,a,d,n))){emit('しかし外れてしまった！');continue}
      a.moveFailedThisTurn=false;d.disabledMove=i;d.disableTurns=4;
      if(d.rampageMove===i)stopRampage(d);
      emit(`${name(d,1-side)}の${d.moves[i].name}はかなしばりにされた！`,850);continue;
    }
    if(m.encore){
      const i=d.lastMove;
      if(i==null||i<0||d.encoreTurns>0||!d.moves[i]||d.moves[i].encore||!(d.pp[i]>0)){emit('しかし上手く決まらなかった！');continue}
      if(!pct(accuracyChance(m,a,d,n))){emit('しかし外れてしまった！');continue}
      a.moveFailedThisTurn=false;d.encoreMove=i;d.encoreTurns=3;emit(`${name(d,1-side)}はアンコールを受けた！`,850);continue;
    }
    if(m.memento){
      if(d.subHp>0||d.stages[1]<=-6&&d.stages[3]<=-6){emit('しかし上手く決まらなかった！');continue}
      if(!pct(accuracyChance(m,a,d,n))){emit('しかし外れてしまった！');continue}
      a.moveFailedThisTurn=false;for(const [index,stat] of [[1,'攻撃'],[3,'特攻']]){
        const delta=Math.min(2,d.stages[index]+6);
        if(delta>0){d.stages[index]-=delta;emit(`${name(d,1-side)}の${stat}が${delta===2?'がくっと':'1段階'}下がった！`,850,'down',null,null,{side:1-side,stat,delta:-delta})}
      }
      a.hp=0;faint(a,side);continue;
    }
    if(m.parting){
      if(!reserves(side).length||d.stages[1]<=-6&&d.stages[3]<=-6){emit('しかし上手く決まらなかった！');continue}
      if(!pct(accuracyChance(m,a,d,n))){emit('しかし外れてしまった！');continue}
      a.moveFailedThisTurn=false;for(const [index,stat] of [[1,'攻撃'],[3,'特攻']])if(d.stages[index]>-6){d.stages[index]--;emit(`${name(d,1-side)}の${stat}が下がった！`,850,'down',null,null,{side:1-side,stat,delta:-1})}
      if(!options.pvp&&(side===1||options.chooseSwitch))switchTo(side,pickReserve(side,pos>0||!d.hp));
      else{n.pendingSwitch={reason:'pivot',side,actions,order,next:pos+1,flinched:[...flinched]};emit('交代する魔法少女を選択！',0);return steps}
      continue;
    }
    if(m.gravity){if(n.gravity>0){emit('しかし上手く決まらなかった！');continue}a.moveFailedThisTurn=false;n.gravity=5;emit('重力が強くなった！');for(const side of [0,1]){const c=current(side);if(c.airborneMove!=null){c.airborneMove=null;emit(`${name(c,side)}は地面に降ろされた！`,850)}}continue}
    if(m.freezeStatus){
      if(mistProtected(n,d)){emit('ミストフィールドに守られた！');continue}
      if(d.types.includes('ice')){emit(`${name(d,1-side)}には効果がないようだ…`);continue}
      if(d.status){emit('しかし上手く決まらなかった！');continue}
      if(!pct(accuracyChance(m,a,d,n))){emit('しかし外れてしまった！');continue}
      a.moveFailedThisTurn=false;d.status='freeze';d.freezeBlocks=0;d.drowsy=0;emit(`${name(d,1-side)}は凍ってしまった！`,850,'freeze');continue;
    }
    if(m.sleep||m.confuse||m.taunt){
      if((m.sleep||m.confuse)&&mistProtected(n,d)||m.sleep&&electricProtected(n,d)){emit(electricProtected(n,d)?'エレキフィールドに守られた！':'ミストフィールドに守られた！');continue}
      if(!pct(accuracyChance(m,a,d,n))){emit('しかし外れてしまった！');continue}
      if(m.sleep||m.confuse){if(m.sleep?!!d.status:d.confusion>0){emit('しかし上手く決まらなかった！');continue}a.moveFailedThisTurn=false;if(m.sleep){d.status='sleep';d.sleepTurns=1+integer(3);emit(`${name(d,1-side)}は眠ってしまった！`,850,'sleep');wakeBerry(d,1-side)}else{d.confusion=2+integer(4);emit(`${name(d,1-side)}は混乱した！`,850)}if(m.pivot&&reserves(side).length){if(!options.pvp&&(side===1||options.chooseSwitch))switchTo(side,pickReserve(side,pos>0||!d.hp));else{n.pendingSwitch={reason:'pivot',side,actions,order,next:pos+1,flinched:[...flinched]};emit('交代する魔法少女を選択！',0);return steps}}}
      else{if(d.taunted>0){emit('しかし上手く決まらなかった！');continue}a.moveFailedThisTurn=false;d.taunted=3;emit(`${name(d,1-side)}はちょうはつに乗った！`)}continue;
    }
    if(m.swordsDance){if(a.stages[1]>=6){emit('しかし上手く決まらなかった！');continue}a.moveFailedThisTurn=false;const delta=Math.min(2,6-a.stages[1]);a.stages[1]+=delta;emit(`${name(a,side)}の攻撃が${delta===2?'ぐーんと':''}上がった！`,850,'up',null,null,{side,stat:'攻撃',delta});continue}
    if(m.dance){
      if(a.stages[1]>=6&&a.critRank>=3){emit('しかし上手く決まらなかった！');continue}
      a.moveFailedThisTurn=false;
      if(a.stages[1]<6){const boost=Math.min(1,6-a.stages[1]);a.stages[1]+=boost;emit(`${name(a,side)}の攻撃が${boost===2?'ぐーんと':''}上がった！`,850,'up',null,null,{side,stat:'攻撃',delta:boost})}
      const delta=Math.min(1,3-a.critRank);if(delta>0){a.critRank+=delta;emit(`${name(a,side)}の急所ランクが上がった！`,850,'up',null,null,{side,stat:'急所',delta})}continue;
    }
    if(m.sucker&&(side!==order[0]||actions[1-side].kind!=='move'||current(1-side).moves[actions[1-side].index]?.category==='status')){emit('しかし上手く決まらなかった！');continue}
    const limit=m.multiHit==='silver'?(activeItem(a)==='dice'?6:1+integer(6)):m.multiHit==='rock'?(activeItem(a)==='dice'?5:[2,2,2,3,3,3,4,5][integer(8)]):hitLimit(n,m);
    if(m.soundMove&&a.silenced>0){emit(`${name(a,side)}は音の技が出せない！`);continue}
    if(!limit){emit('しかし上手く決まらなかった！');continue}
    const e=matchup(m,d,n,a);
    const atkIndex=m.category==='physical'?1:3;
    for(const [holder,holderSide,affected] of [[a,side,d.stages[atkIndex+1]||(d.evasionStage??0)],[d,1-side,a.stages[atkIndex]||(a.accuracyStage??0)]])if(holder.ability==='てんねん'&&affected&&!holder.revealedAbility){holder.revealedAbility=true;const ability={side:holderSide,name:holder.name,ability:holder.ability};emit(null,650);emit(`${name(holder,holderSide)}のてんねん！`,950,'activate',ability)}
    if(typeMatchup(m,d,n)!==1&&e===1){
      for(const [holder,holderSide] of [[a,side],[d,1-side]])if(holder.ability==='むこせい'&&!holder.revealedAbility){
        holder.revealedAbility=true;const ability={side:holderSide,name:holder.name,ability:holder.ability};
        emit(null,650);emit(`${name(holder,holderSide)}のむこせい！`,950,'activate',ability);
      }
    }
    if(m.type==='ground'&&d.ability==='ふゆう'&&!n.gravity){d.revealedAbility=true;emit(`${name(d,1-side)}のふゆう！`,950,'activate',{side:1-side,name:d.name,ability:d.ability})}
    if(e===0){emit(`${name(d,1-side)}には効果がないようだ…`);continue}

    if(m.endeavor&&d.hp<=a.hp){emit('しかし上手く決まらなかった！');continue;}
    // Reveal offensive held items when their effect contributes to a hit.
    // Only announce the first successful hit that reveals the held item.
    const powerItem=!m.struggle&&!m.ohko&&!m.fixedDamage&&!m.endeavor&&(activeItem(a)==='band'&&atkIndex===1||activeItem(a)==='specs'&&atkIndex===3||activeItem(a)==='neverMeltIce'&&m.type==='ice'||activeItem(a)==='expertBelt'&&e>1)?a.item:null;
    let hits=0,totalDamage=0,subDamage=0,bodyHits=0;
    for(let i=0;i<limit&&d.hp>0&&a.hp>0;i++){
      if((!['double','rock'].includes(m.multiHit)||i===0)&&!pct(accuracyChance(m,a,d,n))){if(!hits||m.multiHit==='silver')emit('しかし外れてしまった！');break}
      if(i===0&&m.contact&&d.ability==='げんし'&&coin(.2)){d.revealedAbility=true;emit(`${name(d,1-side)}のげんし！`,950,'activate',{side:1-side,name:d.name,ability:d.ability});emit(`${name(d,1-side)}は攻撃をかわした！`);break}
      a.moveFailedThisTurn=false;
      if(i===0&&m.brickBreak)for(const [key,title] of [['reflect','リフレクター'],['lightScreen','ひかりのかべ']])if(d[key]){for(const ally of n.teams[1-side])ally[key]=0;emit(`${name(d,1-side)}の側の${title}が壊された！`)}
      if(i===0&&['こんじょう','やつあたり'].includes(a.ability)&&a.status&&m.category==='physical'&&!a.revealedAbility){a.revealedAbility=true;emit(`${name(a,side)}の${a.ability}！`,950,'activate',{side,name:a.name,ability:a.ability})}
      if(i===0&&powerItem&&a.revealedItem!==powerItem)activateItem(a,side,powerItem,`${items[powerItem].name}の効果で威力が増した！`);
      if(i===0&&!m.ohko&&!m.fixedDamage&&!m.endeavor&&m.category==='special'&&activeItem(d)==='vest'&&d.revealedItem!=='vest')activateItem(d,1-side,'vest','とつげきチョッキの効果でダメージが抑えられた！');
      const critical=!m.ohko&&!m.fixedDamage&&!m.endeavor&&coin(criticalChance(m,a));
      const roll=85+integer(16);
      const dealt=damage(a,d,m,roll,critical,side===order[1]&&actions[1-side].kind==='move',n);
      if(d.subHp&&!m.soundMove){hits++;subDamage+=Math.min(dealt,d.subHp);d.subHp=Math.max(0,d.subHp-dealt);emit(d.subHp?'身代わりが攻撃を受けた！':'身代わりが消えた！',850,attackSound(m));continue}
      if(d.subHp&&bodyHits===0&&m.soundMove)emit('音技は身代わりをすり抜けた！',850)
      bodyHits++;
      if(resistBerry(m,d,e)){const item=d.item;activateItem(d,1-side,item,`${items[item].name}でダメージを半減した！`);d.item=null}
      if(activeItem(d)==='balloon'){activateItem(d,1-side,'balloon',`${name(d,1-side)}のふうせんが割れた！`);d.item=null}
      const floor=uncleGuardFloor(d);
      const guarded=floor!==null&&d.hp-dealt<floor;
      const sash=!guarded&&activeItem(d)==='sash'&&d.hp===d.maxHp&&dealt>=d.hp;
      const amount=guarded?d.hp-floor:sash?d.hp-1:Math.min(d.hp,dealt);
      totalDamage+=amount;
      hits++;
      takeDamage(d,1-side,amount,()=>{
        if(guarded){
          d.uncleGuardUsed=true;d.revealedAbility=true;
          emit(null,400,attackSound(m));
          const ability={side:1-side,name:d.name,ability:d.ability};
          emit(`${name(d,1-side)}は、おじさんのかごで攻撃を耐えた！`,950,'activate',ability);
          emit('おじさんは死んでしまった！',850);
        }else if(sash){
          emit(null,400,attackSound(m));
          const notice=activateItem(d,1-side,'sash');
          d.item=null;
          emit(`${name(d,1-side)}はきあいのタスキで持ちこたえた！`,850,null,null,notice);
        }else{
          // Finish the HP-bar drop before showing a threshold-triggered berry.
          const berryReady=activeItem(d)==='sitrus'&&d.hp>0&&d.hp*2<=d.maxHp;
          emit(null,berryReady?750:400,attackSound(m));
        }
        if(critical)emit('急所に当たった！');
      });
      berry(d,1-side);
      if(m.contact&&activeItem(d)==='helmet'&&a.hp>0){
       const notice=activateItem(d,1-side,'helmet');
       takeDamage(a,side,Math.max(1,Math.floor(a.maxHp/6)),()=>emit(`${name(a,side)}はゴツゴツメットでダメージを受けた！`,850,'hit',null,notice));
      }
      // Stop this entire multi-hit attack; effects after the hit still resolve.
      if(guarded)break;
    }
    if(!hits)continue;
     if(bodyHits&&m.revealItem){if(d.item){d.revealedItem=d.item;emit(`${name(d,1-side)}の持ち物は${items[d.item]?.name??'不明な持ち物'}だった！`)}else emit(`${name(d,1-side)}は持ち物を持っていなかった！`)}
    if(e>=4)emit('効果はかなり抜群だ！');
    else if(e>1)emit('効果は抜群だ！');
    else if(e<=.25)emit('効果はかなりいまひとつだ！');
    else if(e<1)emit('効果はいまひとつだ！');
    if(bodyHits&&d.hp>0&&d.airborneMove!=null&&m.name==='うちおとす'){d.airborneMove=null;emit(`${name(d,1-side)}は地面に落とされた！`,850)}
    if(m.ohko&&bodyHits&&d.hp<=0)emit('一撃必殺！');
    if(m.multiHit)emit(`${hits}回当たった！`);
    if(m.rampage&&a.hp>0){
      if(!rampaging){a.rampageMove=act.index;a.rampageTurns=1+integer(2)}
      else if(--a.rampageTurns<=0){stopRampage(a);if(!a.confusion&&!mistProtected(n,a)){a.confusion=2+integer(4);emit(`${name(a,side)}は疲れ果てて混乱した！`,850)}}
      rampageCompleted=true;
    }
    if(m.ignite&&a.hp>0){
      if(bodyHits&&d.hp>0&&!d.status&&!mistProtected(n,d)&&!d.types.includes('fire')){emit(null,650);d.status='burn';d.drowsy=0;emit(`${name(d,1-side)}はやけどを負った！`,850,'burn')}
      if(a.stages[1]<6){emit(null,650);a.stages[1]++;emit(`${name(a,side)}の攻撃が上がった！`,850,'up',null,null,{side,stat:'攻撃',delta:1})}
    }
    if(bodyHits&&m.swapStages&&a.hp>0&&d.hp>0){
      const labels=['HP','攻撃','防御','特攻','特防','素早さ'];
      const changes=[];const swap=(key,label,index=null)=>{
        const av=index===null?(a[key]??0):a[key][index],dv=index===null?(d[key]??0):d[key][index];
        if(av>=dv)return;
        if(index===null){a[key]=dv;d[key]=av}else{a[key][index]=dv;d[key][index]=av}
        changes.push({side,stat:label,delta:dv-av},{side:1-side,stat:label,delta:av-dv});
      };
      for(let i=1;i<=5;i++)swap('stages',labels[i],i);
      swap('accuracyStage','命中率');swap('evasionStage','回避率');swap('critRank','急所');
      if(canSwapStatus(a,d)&&!statusProtected(n,d,a.status)&&(!d.status||!statusProtected(n,a,d.status))){
        for(const key of ['status','sleepTurns','toxicCounter','freezeBlocks']){[a[key],d[key]]=[d[key],a[key]]}
        emit(`${name(a,side)}と${name(d,1-side)}の状態異常が入れ替わった！`,950);wakeBerry(a,side);wakeBerry(d,1-side);
      }
      for(const [key,label] of [['confusion','混乱'],['drowsy','ねむけ'],['taunted','ちょうはつ'],['silenced','音技封じ']]){
        if((a[key]??0)>(d[key]??0)&&(!['confusion','drowsy'].includes(key)||(key==='drowsy'?!sleepProtected(n,d)&&(!(d[key]>0)||!sleepProtected(n,a)):!mistProtected(n,d)&&(!(d[key]>0)||!mistProtected(n,a))))){[a[key],d[key]]=[d[key]??0,a[key]??0];emit(`${name(a,side)}と${name(d,1-side)}の${label}が入れ替わった！`,850)}
      }
      if(changes.length)emit(`${name(a,side)}と${name(d,1-side)}の能力変化が入れ替わった！`,950);
      for(const change of changes)emit(null,450,change.delta>0?'up':'down',null,null,{...change,delta:Math.sign(change.delta)*Math.min(6,Math.abs(change.delta))});
    }

    if(bodyHits&&m.stealItem&&a.hp>0&&!a.item&&d.item){const item=d.item;a.item=item;a.revealedItem=item;d.item=null;d.revealedItem=item;d.lockedMove=null;a.lockedMove=items[activeItem(a)]?.choice?act.index:null;emit(`${name(a,side)}は${items[item].name}を盗んだ！`)}
    if(bodyHits&&d.hp>0&&m.knockOff&&d.item){const item=d.item;d.revealedItem=item;d.item=null;d.lockedMove=null;emit(`${name(d,1-side)}の${items[item]?.name??'持ち物'}をはたき落とした！`,850)}
    if(bodyHits&&d.hp>0&&m.trap&&!d.types.includes('ghost')&&d.trappedBy!==a.id){d.trappedBy=a.id;emit(`${name(d,1-side)}は逃げられなくなった！`)}
    if(bodyHits&&d.hp>0&&d.status==='freeze'&&m.type==='fire'){d.status=null;d.freezeBlocks=0;emit(`${m.name}の効果で、${name(d,1-side)}の氷が解けた！`,850)}
    if(bodyHits&&d.hp>0&&m.freezeChance&&!mistProtected(n,d)&&!d.status&&!d.types.includes('ice')&&pct(m.freezeChance)){emit(null,650);d.status='freeze';d.freezeBlocks=0;d.drowsy=0;emit(`${name(d,1-side)}は凍ってしまった！`,850,'freeze')}
    if(bodyHits&&d.hp>0&&m.burnChance&&!mistProtected(n,d)&&!d.status&&!d.types.includes('fire')&&burnRoll(side,m.burnChance)){emit(null,650);d.status='burn';emit(`${name(d,1-side)}はやけどを負った！`,850,'burn')}
    if(bodyHits&&d.hp>0&&m.poisonChance&&!mistProtected(n,d)&&!d.status&&!d.types.some(t=>t==='poison'||t==='steel')&&pct(m.poisonChance)){emit(null,650);d.status='poison';d.drowsy=0;emit(`${name(d,1-side)}はどくを浴びた！`,850,'poison')}
    if(bodyHits&&d.hp>0&&m.paralysisChance&&!mistProtected(n,d)&&!d.status&&!d.types.includes('electric')&&pct(m.paralysisChance)){emit(null,650);d.status='paralysis';d.drowsy=0;emit(`${name(d,1-side)}はまひした！`,850)}
    if(bodyHits&&d.hp>0&&m.confuseChance&&!mistProtected(n,d)&&!d.confusion&&pct(m.confuseChance)){emit(null,650);d.confusion=2+integer(4);emit(`${name(d,1-side)}は混乱した！`,850)}
    if(bodyHits&&d.hp>0&&m.lowerSpeedChance&&d.stages[5]>-6&&pct(m.lowerSpeedChance)){emit(null,650);d.stages[5]--;emit(`${name(d,1-side)}の素早さが下がった！`,850,'down',null,null,{side:1-side,stat:'素早さ',delta:-1})}
    if(bodyHits&&d.hp>0&&m.lowerDefChance&&d.stages[2]>-6&&pct(m.lowerDefChance)){emit(null,650);d.stages[2]--;emit(`${name(d,1-side)}の防御が下がった！`,850,'down',null,null,{side:1-side,stat:'防御',delta:-1})}
    if(bodyHits&&d.hp>0&&m.lowerSpDChance&&d.stages[4]>-6&&pct(m.lowerSpDChance)){emit(null,650);d.stages[4]--;emit(`${name(d,1-side)}の特防が下がった！`,850,'down',null,null,{side:1-side,stat:'特防',delta:-1})}
    if(m.selfSpeedUp&&a.hp>0&&a.stages[5]<6){emit(null,650);a.stages[5]++;emit(`${name(a,side)}の素早さが上がった！`,850,'up',null,null,{side,stat:'素早さ',delta:1})}
    if(m.raiseCrit&&a.critRank<3){emit(null,650);const delta=Math.min(m.raiseCrit,3-a.critRank);a.critRank+=delta;emit(`${name(a,side)}の急所ランクが上がった！`,850,'up',null,null,{side,stat:'急所',delta})}
    if(m.selfDefenseDown){emit(null,650);for(const [index,stat] of [[2,'防御'],[4,'特防']])if(a.stages[index]>-6){a.stages[index]--;emit(`${name(a,side)}の${stat}が下がった！`,850,'down',null,null,{side,stat,delta:-1})}}
    if(bodyHits&&d.hp>0&&m.silence){emit(null,650);d.silenced=2;emit(`${name(d,1-side)}は音の技が出せなくなった！`)}
    if(bodyHits&&d.hp>0&&d.stages[3]>-6&&(m.lowerSpA||m.lowerSpAChance&&pct(m.lowerSpAChance))){emit(null,650);d.stages[3]--;emit(`${name(d,1-side)}の特攻が下がった！`,850,'down',null,null,{side:1-side,stat:'特攻',delta:-1})}
    if(bodyHits&&d.hp>0&&m.lowerAtkChance&&d.stages[1]>-6&&pct(m.lowerAtkChance)){emit(null,650);d.stages[1]--;emit(`${name(d,1-side)}の攻撃が下がった！`,850,'down',null,null,{side:1-side,stat:'攻撃',delta:-1})}
    if(bodyHits&&d.hp>0&&m.flinchChance&&side===order[0]&&actions[1-side].kind==='move'&&pct(m.flinchChance)){emit(null,650);flinched.add(1-side);}
    if(m.drain&&totalDamage+subDamage>0&&a.hp>0&&a.hp<a.maxHp){emit(null,650);a.hp=Math.min(a.maxHp,a.hp+Math.max(1,Math.floor((totalDamage+subDamage)*m.drain)));emit(`${name(a,side)}はHPを回復した！`,850,'heal')}
    faint(d,1-side);faint(a,side);
    let recoilKO=false;
    if(m.recoil&&a.hp>0&&totalDamage+subDamage>0){
      takeDamage(a,side,Math.max(1,Math.round((totalDamage+subDamage)*m.recoil)),()=>emit(`${name(a,side)}は反動でHPが減った！`,850,'hit'));faint(a,side);berry(a,side);
      recoilKO=a.hp===0;
    }
    if(m.struggle&&a.hp>0){takeDamage(a,side,Math.max(1,Math.floor(a.maxHp/4)),()=>emit(`${name(a,side)}は反動でHPが減った！`,850));faint(a,side)}
    if(activeItem(a)==='orb'&&!m.struggle&&a.hp>0){
      const notice=activateItem(a,side,'orb');
      takeDamage(a,side,Math.max(1,Math.floor(a.maxHp/10)),()=>emit(`${name(a,side)}はいのちのたまでHPが減った！`,850,null,null,notice));
      faint(a,side);
      recoilKO=a.hp===0;
    }
    // A final direct KO takes precedence over move recoil or Life Orb recoil.
    // Struggle and Rocky Helmet KOs do not use this exception.
    if(recoilKO&&!alive(1-side)&&!alive(side)){
      n.winner=side;n.turn++;
      emit(null,0,options.pvp?undefined:side===0?'victory':'defeat');return steps;
    }
    if(a.ability==='じしんかじょう'&&a.hp>0&&d.hp===0&&bodyHits>0&&totalDamage>0&&a.stages[1]<6){
      a.revealedAbility=true;const ability={side,name:a.name,ability:a.ability};emit(`${name(a,side)}のじしんかじょう！`,950,'activate',ability);a.stages[1]++;emit(`${name(a,side)}の攻撃が上がった！`,850,'up',ability,null,{side,stat:'攻撃',delta:1});
    }
    wakeBerry(a,side);wakeBerry(d,1-side);berry(a,side);
    if(bodyHits&&d.hp>0&&a.hp>0&&activeItem(d)==='redCard'&&reserves(side).length){activateItem(d,1-side,'redCard');d.item=null;const list=reserves(side);switchTo(side,list[integer(list.length)]);continue}
    if(m.pivot&&a.hp>0&&reserves(side).length&&alive(1-side)){
      if(!options.pvp&&(side===1||options.chooseSwitch))switchTo(side,pickReserve(side,pos>0||!d.hp));
      else{n.pendingSwitch={reason:'pivot',side,actions,order,next:pos+1,flinched:[...flinched]};emit('交代する魔法少女を選択！',0);return steps}
    }
    }finally{if(rampaging&&!rampageCompleted)stopRampage(a);wakeBerry(a,side);wakeBerry(d,1-side);berry(a,side);berry(d,1-side)}
  }
  if(simultaneousSwitches)flushGaze();
  // End-of-turn effects use current Speed, never move priority.
  const endSpeed=rankedStat(current(0),5)-rankedStat(current(1),5);
  const endOrder=endSpeed>0?[0,1]:endSpeed<0?[1,0]:coin(.5)?[0,1]:[1,0];
  for(const side of endOrder){const c=current(side);if(c.aquaRing&&c.hp>0&&c.hp<c.maxHp){c.hp=Math.min(c.maxHp,c.hp+Math.max(1,Math.floor(c.maxHp/16)));emit(`${name(c,side)}はアクアリングでHPを回復した！`,850,'heal')}}
  if(alive(0)&&alive(1)){
    for(const side of endOrder){const c=current(side);if(activeItem(c)==='leftovers'||activeItem(c)==='blackSludge'&&c.types.includes('poison'))heal(c,side,Math.floor(c.maxHp/16),c.item);else if(activeItem(c)==='blackSludge'&&c.hp>0){const notice=activateItem(c,side,'blackSludge');takeDamage(c,side,Math.max(1,Math.floor(c.maxHp/8)),()=>emit(`${name(c,side)}はくろいヘドロでダメージを受けた！`,850,'poison',null,notice));faint(c,side)}}
  }
  for(const side of endOrder){const c=current(side);if(c.hp>0&&c.status==='burn'){takeDamage(c,side,Math.max(1,Math.floor(c.maxHp/16)),()=>emit(`${name(c,side)}はやけどのダメージを受けた！`,850,'burn'));faint(c,side)}}
  for(const side of endOrder){
    const c=current(side);
    if(c.hp>0&&c.status==='poison'){emit(null,650);takeDamage(c,side,Math.max(1,Math.floor(c.maxHp/8)),()=>emit(`${name(c,side)}は毒のダメージを受けた！`,850,'poison'));berry(c,side);faint(c,side)}
    if(c.hp>0&&c.status==='toxic'){emit(null,650);c.toxicCounter=Math.min(15,(c.toxicCounter??0)+1);takeDamage(c,side,Math.max(1,Math.floor(c.maxHp*c.toxicCounter/16)),()=>emit(`${name(c,side)}は毒のダメージを受けた！`,850,'poison'));berry(c,side);faint(c,side)}
    if(c.hp>0&&c.drowsy>0&&!--c.drowsy&&!c.status&&!sleepProtected(n,c)){c.status='sleep';c.sleepTurns=1+integer(3);emit(`${name(c,side)}は眠ってしまった！`,850,'sleep');wakeBerry(c,side)}
  }
  for(const side of endOrder){const c=current(side);if(c.encoreTurns>0&&(!(--c.encoreTurns)||!(c.pp[c.encoreMove]>0))){c.encoreTurns=0;c.encoreMove=null;emit(`${name(c,side)}のアンコールが解けた！`)}if(c.disableTurns>0&&!--c.disableTurns){c.disabledMove=null;emit(`${name(c,side)}のかなしばりが解けた！`)}if(c.silenced>0)c.silenced--;if(c.taunted>0&&!--c.taunted)emit(`${name(c,side)}のちょうはつが解けた！`)}
  for(const side of endOrder){
    const c=current(side);
    for(const [key,title] of [['reflect','リフレクター'],['lightScreen','ひかりのかべ']]){
      if(!c[key])continue;
      for(const ally of n.teams[side])ally[key]--;
      if(!c[key])emit(`${name(c,side)}の側の${title}が消えた！`);
    }
    if(c.hp>0&&c.perishCount>0){
      c.perishCount--;emit(`${name(c,side)}のほろびのカウントは${c.perishCount}！`);
      if(!c.perishCount){c.hp=0;faint(c,side)}
    }
  }
  if(n.grassyTerrain>0){for(const side of endOrder){const c=current(side);if(c.hp>0&&c.hp<c.maxHp&&grounded(c,n)){c.hp=Math.min(c.maxHp,c.hp+Math.max(1,Math.floor(c.maxHp/16)));emit(`${name(c,side)}はグラスフィールドでHPを回復した！`,850,'heal')}}if(!--n.grassyTerrain)emit('グラスフィールドが消えた！')}
  if(n.psychicTerrain>0&&!--n.psychicTerrain)emit('サイコフィールドが消えた！');
  if(n.mistyTerrain>0&&!--n.mistyTerrain)emit('ミストフィールドが消えた！');
  if(n.electricTerrain>0&&!--n.electricTerrain)emit('エレキフィールドが消えた！');
  if(n.trickRoom>0&&!--n.trickRoom)emit('時空のゆがみが元に戻った！');
   if(n.magicRoom>0&&!--n.magicRoom){for(const c of n.teams.flat())c.itemsSuppressed=false;emit('マジックルームが消え、持ち物の効果が戻った！')}
  if(n.gravity>0&&!--n.gravity)emit('重力が元に戻った！');
  for(const side of endOrder){
    const c=current(side);if(c.hp<=0)continue;
    if(c.ability==='かそく'&&c.stages[5]<6){c.revealedAbility=true;const ability={side,name:c.name,ability:c.ability};emit(null,650);emit(`${name(c,side)}のかそく！`,950,'activate',ability);c.stages[5]++;emit(`${name(c,side)}の素早さが上がった！`,850,'up',ability,null,{side,stat:'素早さ',delta:1});continue}
    if(c.ability==='ちゆのまほう'&&(c.status||c.hp<c.maxHp)){
      c.revealedAbility=true;const ability={side,name:c.name,ability:c.ability};emit(null,650);emit(`${name(c,side)}のちゆのまほう！`,950,'activate',ability);
      if(c.status){c.status=null;c.sleepTurns=0;c.freezeBlocks=0;c.toxicCounter=0;emit(`${name(c,side)}の状態異常が治った！`,850,null,ability)}
      if(c.hp<c.maxHp){c.hp=Math.min(c.maxHp,c.hp+Math.max(1,Math.floor(c.maxHp/8)));emit(`${name(c,side)}はHPを回復した！`,850,'heal',ability)}
      continue;
    }
    if(c.ability!=='きまぐれ')continue;
    const indices=[1,2,3,4,5,'evasionStage'],labels={1:'攻撃',2:'防御',3:'特攻',4:'特防',5:'素早さ',evasionStage:'回避率'};
    const stage=i=>i==='evasionStage'?(c.evasionStage??0):c.stages[i];
    const setStage=(i,value)=>{if(i==='evasionStage')c.evasionStage=value;else c.stages[i]=value};
    const up=indices.filter(i=>stage(i)<6);const u=up.length?up[integer(up.length)]:null;
    const down=indices.filter(i=>i!==u&&stage(i)>-6);const v=down.length?down[integer(down.length)]:null;
    if(u===null&&v===null)continue;
    c.revealedAbility=true;const ability={side,name:c.name,ability:c.ability};emit(null,650);emit(`${name(c,side)}のきまぐれ！`,950,'activate',ability);
    if(u!==null){const delta=Math.min(2,6-stage(u));setStage(u,stage(u)+delta);emit(`${name(c,side)}の${labels[u]}が${delta===2?'ぐーんと':''}上がった！`,850,'up',ability,null,{side,stat:labels[u],delta})}
    if(v!==null){setStage(v,stage(v)-1);emit(`${name(c,side)}の${labels[v]}が下がった！`,850,'down',ability,null,{side,stat:labels[v],delta:-1})}
  }
  for(const side of endOrder){
    const c=current(side),ailment=items[activeItem(c)]?.ailment;
    if(c.hp<=0||c.status||!ailment||!alive(1-side)||mistProtected(n,c))continue;
    if(ailment==='burn'&&c.types.includes('fire')||ailment==='toxic'&&(c.types.includes('poison')||c.types.includes('steel')))continue;
    const notice=activateItem(c,side,c.item);c.status=ailment;c.drowsy=0;c.toxicCounter=0;
    emit(`${name(c,side)}は${ailment==='burn'?'やけどを負った':'もうどくになった'}！`,850,ailment==='burn'?'burn':'poison',null,notice);
  }
  for(const side of endOrder){wakeBerry(current(side),side);berry(current(side),side)}
  for(const side of [0,1]){const c=current(side);c.previousMoveFailed=c.moveFailedThisTurn===true;c.moveFailedThisTurn=null;c.tormentPending=false}
  const playerRevived=revive(0),cpuRevived=revive(1);
  n.turn++;
  if(options.pvp){
    if(!alive(0)||!alive(1))n.winner=alive(0)?0:alive(1)?1:2;
    else {const sides=[0,1].filter(side=>!current(side).hp||(side===0?playerRevived:cpuRevived));if(sides.length)n.pendingSwitch={reason:'replacement',sides};}
    emit(null,0);return steps;
  }
  if(!alive(0)||!alive(1)){n.winner=alive(0)?0:1;emit(null,0,n.winner===0?'victory':'defeat')}
  else{
    if(cpuRevived)switchTo(1,pickReserve(1,true),false,playerRevived||!current(0).hp);
    while(!current(1).hp&&alive(1)){clearSpeedObservation();n.active[1]=pickReserve(1,true);emit(`CPUは ${current(1).name}を繰り出した！`,1150,'switch');onEntry(1,playerRevived||!current(0).hp)}
    if(playerRevived){if(options.chooseSwitch)switchTo(0,pickReserve(0,true));else{n.pendingSwitch={reason:'revive'};emit('交代する魔法少女を選択！',0)}}
    if(options.chooseSwitch)while(!current(0).hp&&alive(0)){clearSpeedObservation();n.active[0]=pickReserve(0,true);emit(`いけ！ ${current(0).name}！`,1150,'switch');onEntry(0)}
    if(!alive(0)||!alive(1)){n.winner=alive(0)?0:1;emit(null,0,n.winner===0?'victory':'defeat')}else emit(null,0);
  }
  return steps;
}
export function resolve(s,action,rng=Math.random){return resolveSequence(s,action,rng).at(-1)?.state??s}



