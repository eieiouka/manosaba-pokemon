import assert from 'node:assert/strict';
import {roster} from '../src/data.js';
import {learnableMoves} from '../src/build-loadout.js';
import {cpuVariants,cpuCoreParty,partyBuilds} from '../src/cpu-core.js';
import {startSequence,makeTeam} from '../src/battle.js';
import {quickAction,transition,seededRandom} from '../src/ai.js';
for(const c of roster){const pool=learnableMoves(c);assert.equal(pool.length,50,c.id);assert.equal(new Set(pool.map(m=>m.name)).size,50);assert(c.moves.every(m=>pool.some(n=>n.name===m.name)));for(const v of cpuVariants(c.id)){assert.equal(v.moves.length,4);assert.equal(new Set(v.moves.map(m=>m.name)).size,4);assert(v.moves.every(m=>pool.some(n=>n.name===m.name)));assert(!['band','scarf','specs','vest'].includes(v.item)||v.moves.every(m=>m.category!=='status'));}console.log(c.id,pool.length,cpuVariants(c.id).length);}
const results={games:0,draws:0,timeouts:0,sideWins:[0,0],variants:{}};
for(let seed=1;seed<=60;seed++){
 const rng=seededRandom(seed),a=cpuCoreParty(rng),b=cpuCoreParty(rng),ids=b.slice(0,3).map(c=>c.id);
 let s=startSequence(a.slice(0,3).map(c=>c.id),ids,null,{cpuBuilds:partyBuilds(b)}).at(-1).state;
 // Build both teams using the same engine; entry abilities are initialized by startSequence.
 // Re-run mirrored scenario with explicit player builds (default supported below).
 s=startSequence(a.slice(0,3).map(c=>c.id),ids,null,{playerBuilds:partyBuilds(a),cpuBuilds:partyBuilds(b)}).at(-1).state;
 for(let turn=0;turn<100&&s.winner===null;turn++){const x=quickAction(s,0),y=quickAction(s,1);assert(x&&y);s=transition(s,x,y,rng);for(const c of s.teams.flat()){assert(Number.isFinite(c.hp)&&c.hp>=0&&c.hp<=c.maxHp);assert(c.pp.every(p=>p===null||Number.isFinite(p)&&p>=0));}}
 results.games++;if(s.winner===0||s.winner===1)results.sideWins[s.winner]++;else if(s.winner===null)results.timeouts++;else results.draws++;
 for(let side=0;side<2;side++)for(const c of s.teams[side]){const key=c.id+'/'+c.variant;const v=results.variants[key]??={games:0,wins:0};v.games++;v.wins+=Number(s.winner===side);}
}
console.log(JSON.stringify(results,null,2));
