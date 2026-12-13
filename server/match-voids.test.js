import test from 'node:test';
import assert from 'node:assert/strict';
import {applyRecordedMatchVoids,COCO_VOID_BATCH} from './match-voids.js';

const left=['coco','hiro','sherry','noa','nanoka','anan'];
const right=['ema','hanna','margo','meruru','miria','reia'];
const hash=i=>i.repeat(64);
function match(id,finishedAt,{
  names=['参加者A','参加者B'],selection=[['coco','hiro','noa'],['ema','hanna','reia']],
  teams=[left,right],outcome=['win','loss'],before=[1000,1000],delta=[15,-12],mode='ranked'
}={}){
 return [0,1].map(i=>({
  id,finishedAt,mode,outcome:outcome[i],reason:'対戦終了',
  ownTeam:[...teams[i]],opponentTeam:[...teams[1-i]],
  ownSelection:[...selection[i]],opponentSelection:[...selection[1-i]],
  turns:5,opponent:{nickname:names[1-i],rank:'モンスターボール級4'},
  ratingBefore:before[i],ratingAfter:before[i]+delta[i],
  ratingChange:mode==='ranked'?delta[i]:null
 }));
}
function dbWith(records,recordsB=records.map(x=>x[1])){
 const a=records.map(x=>x[0]),b=recordsB;
 const recentA=a.filter(r=>r.mode==='ranked').map(r=>r.outcome);
 const recentB=b.filter(r=>r.mode==='ranked').map(r=>r.outcome);
 const mk=(name,rows,recent)=>({nickname:name,rating:rows[0]?.ratingAfter??1000,
  wins:rows.filter(r=>r.mode==='ranked'&&r.outcome==='win').length,
  losses:rows.filter(r=>r.mode==='ranked'&&r.outcome==='loss').length,
  draws:rows.filter(r=>r.mode==='ranked'&&r.outcome==='draw').length,
  recentRankedResults:recent,analysisRecent50:[...recent],history:rows
 });
 return {version:1,players:{[hash('a')]:mk('参加者A',a,recentA),[hash('b')]:mk('参加者B',b,recentB)}};
}
test('selected Coco voids both authoritative outcomes, replays later ratings, and updates two windows',()=>{
 const older=match('coco-selected',10);
 const newer=match('no-coco-selected',20,{selection:[['hiro','sherry','noa'],['ema','hanna','reia']],before:[1015,988],delta:[15,-12]});
 const db=dbWith([newer,older]),old=structuredClone(db);
 const changed=applyRecordedMatchVoids(db,30);
 assert.deepEqual(db,old,'immutable migration input');
 assert.equal(changed.matchVoidUpdates[COCO_VOID_BATCH].voidedMatches.length,1);
 const a=changed.players[hash('a')],b=changed.players[hash('b')];
 assert.equal(a.rating,1015);assert.equal(b.rating,988);
 assert.deepEqual([a.wins,b.losses],[1,1]);
 assert.deepEqual(a.recentRankedResults,['win']);
 assert.deepEqual(b.analysisRecent50,['loss']);
 assert.deepEqual(a.history.map(r=>r.id),['no-coco-selected']);
 assert.equal(a.history[0].ratingBefore,1000);
 assert.equal(a.history[0].ratingAfter,1015);
 assert.equal(b.history[0].ratingBefore,1000);
 assert.equal(b.history[0].ratingAfter,988);
 assert.equal(applyRecordedMatchVoids(changed,31),changed,'idempotent receipt');
});
test('Coco in only six-player preview is not voided',()=>{
 const row=match('coco-preview-only',10,{selection:[['hiro','noa','nanoka'],['ema','hanna','reia']]});
 const db=dbWith([row]);const result=applyRecordedMatchVoids(db,30);
 assert.equal(result.matchVoidUpdates[COCO_VOID_BATCH].voidedMatches.length,0);
 assert.deepEqual(result.players[hash('a')],db.players[hash('a')]);
});
test('unpaired retained history is skipped, rather than changing just one player',()=>{
 const row=match('unpaired',10);
 const db=dbWith([row],[]);
 const result=applyRecordedMatchVoids(db,30);
 assert.equal(result.matchVoidUpdates[COCO_VOID_BATCH].skippedIncomplete,1);
 assert.equal(result.matchVoidUpdates[COCO_VOID_BATCH].voidedMatches.length,0);
 assert.deepEqual(result.players[hash('a')],db.players[hash('a')]);
});
test('mismatched recent window safely skips a paired match',()=>{
 const row=match('coco-selected',10),db=dbWith([row]);
 db.players[hash('b')].recentRankedResults=['win'];
 const result=applyRecordedMatchVoids(db,30);
 assert.equal(result.matchVoidUpdates[COCO_VOID_BATCH].skippedUnaligned,1);
 assert.equal(result.matchVoidUpdates[COCO_VOID_BATCH].voidedMatches.length,0);
 assert.deepEqual(result.players[hash('a')],db.players[hash('a')]);
});
test('named match is voided without a selected Coco, and only verified paired records',()=>{
 const names=['計画性のないナノカ','みあ@橘シェリー'];
 const row=match('named-duel',10,{names,selection:[['hiro','noa','nanoka'],['ema','hanna','reia']]});
 const db=dbWith([row]),result=applyRecordedMatchVoids(db,30);
 assert.equal(result.matchVoidUpdates[COCO_VOID_BATCH].voidedMatches.length,1);
 assert.equal(result.matchVoidUpdates[COCO_VOID_BATCH].voidedMatches[0].namedDuel,true);
});
test('a private Coco-selected game is excluded without decrementing ranked counters',()=>{
 const row=match('private-coco',10,{mode:'private',before:[1050,1110],delta:[0,0]});
 const db=dbWith([row]);
 db.players[hash('a')].wins=3;db.players[hash('b')].losses=4;
 const result=applyRecordedMatchVoids(db,30);
 assert.equal(result.matchVoidUpdates[COCO_VOID_BATCH].voidedMatches.length,1);
 assert.equal(result.players[hash('a')].wins,3);
 assert.equal(result.players[hash('b')].losses,4);
 assert.equal(result.players[hash('a')].rating,1050);
 assert.deepEqual(result.players[hash('a')].history,[]);
});
