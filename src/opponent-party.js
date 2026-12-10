// Keep the six public preview slots in their original order. Only entries
// that actually appeared may expose a selection/faint marker.
export function opponentPartyEntries(battle,party){
 const seen=new Map((battle?.teams[1]??[]).filter((c,i)=>c.seen||i===battle.active[1]).map(c=>[c.id,c]));
 return party.map(character=>{
  const member=seen.get(character.id);
  return {character,seen:!!member,fainted:!!member&&member.hp<=0,hpRatio:member?Math.max(0,Math.min(1,member.hp/member.maxHp)):null};
 });
}

// Online views expose only the six preview species and already revealed HP.
export function onlineOpponentPartyEntries(preview,seen,roster){
 const revealed=new Map((seen??[]).map(c=>[c.id,c]));
 return (preview??[]).map(id=>{
  const character=roster.find(c=>c.id===id),member=revealed.get(id);
  if(!character)return null;
  const hpRatio=member&&Number.isFinite(member.hpPercent)?Math.max(0,Math.min(100,member.hpPercent))/100:null;
  return {character,seen:!!member,fainted:!!member&&(!!member.fainted||hpRatio===0),hpRatio};
 }).filter(Boolean);
}
