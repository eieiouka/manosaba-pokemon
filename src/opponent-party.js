// Keep the six public preview slots in their original order. Only entries
// that actually appeared may expose a selection/faint marker.
export function opponentPartyEntries(battle,party){
 const seen=new Map((battle?.teams[1]??[]).filter((c,i)=>c.seen||i===battle.active[1]).map(c=>[c.id,c]));
 return party.map(character=>({character,seen:seen.has(character.id),fainted:seen.has(character.id)&&seen.get(character.id).hp<=0}));
}
