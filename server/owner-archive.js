import {roster,items} from '../src/data.js';
import {abilityOptions} from '../src/build-loadout.js';
import {calculateTrainingStats} from '../src/training.js';
import {RELEASES} from '../src/release-notes.js';
import {matchArchive} from './top3-archive.js';

export const OWNER_NICKNAME='計画性のないナノカちゃん';
export const isOwnerMatch=match=>match.profileCards.some(p=>p?.nickname===OWNER_NICKNAME);

// Record only server-normalized gameplay data, never authentication or room keys.
export function ownerMatchArchive(match,completion,historyBuilds){
 const archive=matchArchive(match,completion,historyBuilds);
 const ownerSide=archive.players.findIndex(p=>p.nickname===OWNER_NICKNAME);
 if(ownerSide<0)throw Error('Not an owner match');
 return {...archive,owner:OWNER_NICKNAME,ownerSide,
  ownerOutcome:archive.winner===2?'draw':archive.winner===ownerSide?'win':'loss',
  releaseId:RELEASES[0].id,serverCommit:process.env.RENDER_GIT_COMMIT??null,
  mode:match.ratedCpu?'cpu':match.players.some(p=>p.code)?'private':archive.rated?'ranked':'guest',
  players:archive.players.map((p,side)=>({...p,
   ratingAtFinish:match.players[side].profile?.rating??null,
   builds:p.builds.map(b=>{
    const character=roster.find(c=>c.id===b.id);
    const normalized=match.players[side].party.builds[b.id];
    const effective={...character,...normalized};
    return {...b,types:[...character.types],base:[...character.base],
     stats:calculateTrainingStats(effective,b),
     abilityDescription:abilityOptions(character).find(a=>a.name===b.ability)?.description??null,
     itemName:b.item===null?null:items[b.item]?.name??b.item,
     itemDescription:items[b.item]?.description??null,
     moveDetails:structuredClone(normalized.moves)};
   })}))
 };
}

