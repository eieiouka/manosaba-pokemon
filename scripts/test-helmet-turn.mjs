import assert from 'node:assert/strict';
import {startSequence,resolveSequence} from '../src/battle.js';
import {cpuCoreBuilds} from '../src/cpu-core.js';

const recoilCase=()=>{
 const s=startSequence(['hiro','hanna','ema'],['anan','nanoka','coco'],null,{cpuBuilds:cpuCoreBuilds}).at(-1).state;
 s.teams[0][0].hp=1;s.teams[1][0].hp=150;return s;
};
const s=recoilCase(),oldPP=s.teams[1][0].pp[2];
const steps=resolveSequence(s,{kind:'move',index:0},()=>.5,{opponentAction:{kind:'move',index:2}}),end=steps.at(-1).state;
const faint=steps.findIndex(x=>x.state.logs.at(-1)?.includes('二階堂ヒロは倒れた'));
const heal=steps.findIndex(x=>x.state.logs.at(-1)?.includes('夏目アンアンはHPを回復した'));
const revive=steps.findIndex(x=>x.state.logs.at(-1)?.includes('二階堂ヒロのしにもどり'));
assert(faint>=0&&heal>faint&&revive>heal);assert.equal(end.teams[1][0].pp[2],oldPP-1);assert.equal(end.pendingSwitch.reason,'revive');
const noTarget=recoilCase();const last=resolveSequence(noTarget,{kind:'move',index:0},()=>.5,{opponentAction:{kind:'move',index:0}}).at(-1).state;
assert(last.logs.some(x=>x.includes('相手がいないため')));assert.equal(last.teams[1][0].pp[0],noTarget.teams[1][0].pp[0]);assert(!last.teams[0][1].status);
// The same behavior applies to the player's recovery against CPU recoil.
const mirrored=startSequence(['anan','hanna','ema'],['hiro','coco','noa']).at(-1).state;
mirrored.teams[0][0].item='helmet';mirrored.teams[0][0].hp=150;mirrored.teams[1][0].hp=1;
const m=resolveSequence(mirrored,{kind:'move',index:2},()=>.5,{opponentAction:{kind:'move',index:0}}).at(-1).state;
assert.equal(m.teams[0][0].pp[2],mirrored.teams[0][0].pp[2]-1);assert(m.logs.some(x=>x.includes('夏目アンアンはHPを回復した')));
console.log('Rocky Helmet self-KO preserves the later recovery turn and waits for Hiro revival.');
