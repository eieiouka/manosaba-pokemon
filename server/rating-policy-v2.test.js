import test from 'node:test';
import assert from 'node:assert/strict';
import {LEGACY_RATING_POLICY_VERSION,RATING_POLICY_VERSION,MIN_RATING_WIN,MAX_RATING_LOSS,limitRatingLoss,legacyIntegerWinReward,legacyRatingFloor,
 winReward,applyWinRewardReview,applyWinRewardReview20} from './rating-policy.js';

const minimumId='rating-minimum-900-20261212-v1';
const row=(before,after,outcome='win',mode='ranked',extra={})=>({
 mode,outcome,ratingBefore:before,ratingAfter:after,ratingChange:mode==='ranked'?after-before:null,...extra
});
function profile(history,rating=history[0]?.ratingAfter??1000,extra={}){
 return {rating,wins:history.filter(r=>r.mode==='ranked'&&r.outcome==='win').length,
  losses:history.filter(r=>r.mode==='ranked'&&r.outcome==='loss').length,
  draws:history.filter(r=>r.mode==='ranked'&&r.outcome==='draw').length,history,...extra};
}
const database=players=>({version:1,players});
const receipt=db=>db.ratingPolicyUpdates[RATING_POLICY_VERSION];
function freeze(value){
 if(value&&typeof value==='object'){
  Object.freeze(value);Object.values(value).forEach(freeze);
 }
 return value;
}
const minimum=db=>({...db,ratingMinimumUpdates:{[minimumId]:{minimum:900,appliedAt:1,affectedPlayers:1}}});

test('v2 multiplies the legacy integer award, including equal ratings 18 to 22',()=>{
 assert.equal(MIN_RATING_WIN,12);
 assert.equal(legacyIntegerWinReward(1000,1000),18);
 assert.equal(winReward(1000,1000),22);
 assert.notEqual(winReward(1000,1000),Math.round(42.24*.5));
 for(let a=900;a<=3000;a+=31)for(let b=900;b<=3000;b+=47)
  assert.equal(winReward(a,b),Math.max(12,Math.round(legacyIntegerWinReward(a,b)*6/5)));
 assert.equal(winReward(10000,900),12,'a highly favored winner still receives 12');
});

test('loss cap limits deductions to 20 without limiting larger win rewards',()=>{
 assert.equal(MAX_RATING_LOSS,20);
 assert.equal(limitRatingLoss(-27),-20);assert.equal(limitRatingLoss(-21),-20);
 assert.equal(limitRatingLoss(-20),-20);assert.equal(limitRatingLoss(-16),-16);
 assert.equal(limitRatingLoss(0),0);assert.equal(limitRatingLoss(42),42);
 assert.equal(winReward(900,10000),42,'beating a much stronger opponent retains the full win reward');
});

test('legacy floors stay frozen independently of the wider current rank table',()=>{
 const thresholds=[900,1050,1100,1150,1200,1300,1400,1500,1600,1750,1900,2050,2200,2400,2600,2800,3000];
 for(let i=0;i<thresholds.length;i++){
  assert.equal(legacyRatingFloor(thresholds[i]),thresholds[i]);
  if(i)assert.equal(legacyRatingFloor(thresholds[i]-1),thresholds[i-1]);
 }
 assert.equal(legacyRatingFloor(1000),900);assert.equal(legacyRatingFloor(9000),3000);
});

test('v2 reviews legacy-tagged and untagged wins, carries private rows, and skips only v2 rows',()=>{
 const db=database({x:profile([
  row(1056,1056,'win','private'),
  row(1034,1056,'win','ranked',{ratingPolicyVersion:RATING_POLICY_VERSION}),
  row(1018,1034),row(1000,1018,'win','ranked',{ratingPolicyVersion:LEGACY_RATING_POLICY_VERSION})
 ])});
 db.ratingPolicyUpdates={[LEGACY_RATING_POLICY_VERSION]:{appliedAt:0,affectedPlayers:1}};
 const next=applyWinRewardReview20(db,2),p=next.players.x;
 assert.equal(p.rating,1063);
 assert.deepEqual(p.history.map(r=>r.ratingChange),[null,22,19,22]);
 assert.deepEqual(p.history.map(r=>[r.ratingBefore,r.ratingAfter]),[[1063,1063],[1041,1063],[1022,1041],[1000,1022]]);
 assert.equal(p.history[0].ratingPolicyVersion,undefined);
 assert.equal(p.history[2].ratingPolicyVersion,RATING_POLICY_VERSION);
 assert.equal(p.history[3].ratingPolicyVersion,RATING_POLICY_VERSION);
 assert.equal(receipt(next).affectedPlayers,1);assert.equal(receipt(next).affectedRows,2);
 assert.equal(receipt(next).totalIncrease,7);assert.equal(receipt(next).alreadyVersionedRows,1);
 assert.deepEqual(next.ratingPolicyUpdates[LEGACY_RATING_POLICY_VERSION],db.ratingPolicyUpdates[LEGACY_RATING_POLICY_VERSION]);
 assert.equal(p.history[0].ratingAfter,p.rating);
});

test('retroactive deltas already within the loss cap do not gain a new rank floor',()=>{
 const db=database({x:profile([row(1096,1080,'loss'),row(1078,1096)]),
  draw:profile([row(1018,1021,'draw'),row(1000,1018)])});
 const next=applyWinRewardReview20(db,2);
 assert.equal(next.players.x.rating,1084,'1100 floor must not replace the recorded -16 loss');
 assert.deepEqual(next.players.x.history.map(r=>[r.ratingBefore,r.ratingAfter,r.ratingChange]),[[1100,1084,-16],[1078,1100,22]]);
 assert.equal(next.players.draw.rating,1025);assert.equal(next.players.draw.history[0].ratingChange,3);
 assert.equal(next.players.draw.history[0].ratingBefore,1022);
 assert.deepEqual([next.players.x.wins,next.players.x.losses,next.players.x.draws],[1,1,0]);
});

test('a recorded -27 loss is capped at -20 and refunds exactly 7 to the current rating',()=>{
 const db=database({x:profile([row(1200,1173,'loss','ranked',{ratingPolicyVersion:LEGACY_RATING_POLICY_VERSION})])});
 const original=structuredClone(db),next=applyWinRewardReview20(db,2),p=next.players.x,r=receipt(next);
 assert.equal(p.rating,1180);assert.equal(p.history[0].ratingBefore,1200);
 assert.equal(p.history[0].ratingAfter,1180);assert.equal(p.history[0].ratingChange,-20);
 assert.equal(p.history[0].ratingPolicyVersion,RATING_POLICY_VERSION);
 assert.equal(r.maxRatingLoss,20);assert.equal(r.cappedLossRows,1);assert.equal(r.lossRefundTotal,7);
 assert.equal(r.winIncreaseTotal,0);assert.equal(r.totalIncrease,7);
 assert.equal(r.affectedRows,1);assert.equal(r.affectedPlayers,1);
 assert.deepEqual([p.wins,p.losses,p.draws],[0,1,0]);assert.deepEqual(db,original);
 assert.equal(applyWinRewardReview20(next,3),next);
 delete next.ratingPolicyUpdates[RATING_POLICY_VERSION];
 const reapplied=applyWinRewardReview20(next,4);
 assert.equal(reapplied.players.x.rating,1180);assert.equal(receipt(reapplied).alreadyVersionedRows,1);
 assert.equal(receipt(reapplied).cappedLossRows,0);assert.equal(receipt(reapplied).totalIncrease,0);
});

test('simultaneous win bonus and loss refund share an independently calculated chronological offset',()=>{
 const db=database({x:profile([
  row(993,993,'win','private'),row(991,993,'draw'),row(1018,991,'loss'),
  row(1018,1018,'loss','private'),row(1000,1018)
 ])});
 const next=applyWinRewardReview20(db,2),p=next.players.x,r=receipt(next);
 // Win +18 becomes +22 (+4), then -27 becomes -20 (+7): total credit +11.
 assert.equal(p.rating,1004);
 assert.deepEqual(p.history.map(r=>[r.ratingBefore,r.ratingAfter,r.ratingChange]),[
  [1004,1004,null],[1002,1004,2],[1022,1002,-20],[1022,1022,null],[1000,1022,22]
 ]);
 assert.equal(r.winIncreaseTotal,4);assert.equal(r.lossRefundTotal,7);assert.equal(r.totalIncrease,11);
 assert.equal(r.affectedRows,2);assert.equal(r.cappedLossRows,1);assert.equal(r.taggedRows,2);
 assert.deepEqual([p.wins,p.losses,p.draws],[1,1,1]);
 assert.equal(p.history[0].ratingAfter,p.rating);
});

test('loss refunds include negative draws but preserve -20, smaller losses and floor-zero results',()=>{
 const db=database({negativeDraw:profile([row(1200,1176,'draw')]),
  atCap:profile([row(1200,1180,'loss')]),small:profile([row(1000,984,'loss')]),
  floorZero:profile([row(1100,1100,'loss')])});
 const next=applyWinRewardReview20(db,2),r=receipt(next);
 assert.equal(next.players.negativeDraw.rating,1180);assert.equal(next.players.negativeDraw.history[0].ratingChange,-20);
 assert.deepEqual([next.players.negativeDraw.wins,next.players.negativeDraw.losses,next.players.negativeDraw.draws],[0,0,1]);
 for(const key of ['atCap','small','floorZero'])assert.deepEqual(next.players[key],db.players[key]);
 assert.equal(r.cappedLossRows,1);assert.equal(r.lossRefundTotal,4);assert.equal(r.totalIncrease,4);
});

test('only the latest ten ranked losses are refunded and newer private rows carry their offset',()=>{
 const rows=Array.from({length:12},(_,i)=>row(1400-(11-i)*27,1400-(12-i)*27,'loss'));
 rows.splice(1,0,row(1103,1103,'win','private'));
 rows.unshift(row(1076,1076,'win','private'));
 const db=database({x:profile(rows)}),next=applyWinRewardReview20(db,2),p=next.players.x,r=receipt(next);
 assert.equal(p.rating,1146);assert.equal(r.cappedLossRows,10);assert.equal(r.lossRefundTotal,70);
 assert.equal(r.totalIncrease,70);assert.equal(r.winIncreaseTotal,0);assert.equal(r.shortHistoryPlayers,0);
 assert.deepEqual(p.history.at(-1),rows.at(-1));assert.deepEqual(p.history.at(-2),rows.at(-2));
 assert.deepEqual([p.history[0].ratingBefore,p.history[0].ratingAfter,p.history[0].ratingChange],[1146,1146,null]);
 assert.deepEqual([p.history[2].ratingBefore,p.history[2].ratingAfter,p.history[2].ratingChange],[1166,1166,null]);
});

test('the loss cap cannot conceal a mismatched original delta or a nonpositive recorded win',()=>{
 const db=database({badDelta:profile([row(1200,1173,'loss','ranked',{ratingChange:-25})]),
  badWin:profile([row(1200,1173,'win')]),good:profile([row(1200,1173,'loss')])});
 const next=applyWinRewardReview20(db,2),r=receipt(next);
 assert.deepEqual(next.players.badDelta,db.players.badDelta);assert.deepEqual(next.players.badWin,db.players.badWin);
 assert.equal(next.players.good.rating,1180);assert.equal(r.skippedProfiles,2);
 assert.equal(r.cappedLossRows,1);assert.equal(r.lossRefundTotal,7);assert.equal(r.totalIncrease,7);
});

test('only the latest ten ranked rows are rewarded; private/guest rows and timestamp ties preserve array order',()=>{
 const rows=Array.from({length:12},(_,i)=>row(1000+(11-i)*10,1000+(12-i)*10,'win','ranked',{finishedAt:1}));
 rows.splice(1,0,row(1110,1110,'loss','private',{finishedAt:1}));
 rows.unshift(row(1120,1120,'draw','guest',{finishedAt:1}));
 const db=database({x:profile(rows)}),next=applyWinRewardReview20(db,2);
 assert.equal(next.players.x.rating,1140);assert.equal(receipt(next).affectedRows,10);
 assert.deepEqual(next.players.x.history.at(-1),rows.at(-1));
 assert.deepEqual(next.players.x.history.at(-2),rows.at(-2));
 assert.equal(next.players.x.history[0].ratingAfter,1140);
 assert.equal(next.players.x.history[0].ratingChange,null);
 assert.equal(next.players.x.history[2].ratingBefore,1128);
 assert.equal(next.players.x.history[2].ratingChange,null);
 assert.equal(receipt(next).shortHistoryPlayers,0);
});

test('a frozen original and unrelated counters, builds, usage, party sync and receipts stay unchanged',()=>{
 const db=database({x:profile([row(1000,1018,'win','ranked',{ownBuilds:[{id:'hiro',points:[2,32,0,0,0,32]}]})],1018,
  {nickname:'fixture',partySync:{revision:3,packed:'fixture'},custom:{nested:[1,2]}})});
 db.usage={matches:7,characters:{hiro:{included:4}}};db.resultCorrections={old:{appliedAt:1}};
 db.ratingPolicyUpdates={[LEGACY_RATING_POLICY_VERSION]:{appliedAt:1}};
 const original=structuredClone(db);freeze(db);
 const next=applyWinRewardReview20(db,2);
 assert.deepEqual(db,original);assert.notEqual(next,db);assert.notEqual(next.players.x,db.players.x);
 for(const key of ['nickname','wins','losses','draws','partySync','custom'])assert.deepEqual(next.players.x[key],db.players.x[key]);
 assert.deepEqual(next.players.x.history[0].ownBuilds,db.players.x.history[0].ownBuilds);
 assert.deepEqual(next.usage,db.usage);assert.deepEqual(next.resultCorrections,db.resultCorrections);
 assert.equal(next.players.x.rating,1022);
});

test('global receipt makes restart and all-loss or empty reviews idempotent',()=>{
 for(const db of [database({}),database({x:profile([row(1000,984,'loss')])}),database({x:profile([])})]){
  const next=applyWinRewardReview20(db,2);
  assert.notEqual(next,db);assert.equal(receipt(next).affectedPlayers,0);
  assert.equal(receipt(next).window,10);assert.equal(receipt(next).winMultiplier,1.2);
  assert.equal(applyWinRewardReview20(next,3),next);
  const restored=JSON.parse(JSON.stringify(next));assert.equal(applyWinRewardReview20(restored,4),restored);
 }
 assert.equal(applyWinRewardReview20(null),null);assert.equal(applyWinRewardReview20(undefined),undefined);
});

test('small saved wins are raised to the minimum 12 and remain idempotent without the global receipt',()=>{
 const db=database({x:profile([row(1001,1003),row(1000,1001)])});
 const next=applyWinRewardReview20(db,2);
 assert.equal(next.players.x.rating,1024);assert.equal(receipt(next).affectedRows,2);
 assert.deepEqual(next.players.x.history.map(r=>[r.ratingBefore,r.ratingAfter,r.ratingChange]),[[1012,1024,12],[1000,1012,12]]);
 assert.equal(receipt(next).minRatingWin,12);assert.equal(receipt(next).minimumWinRows,2);
 assert.equal(receipt(next).minimumWinIncreaseTotal,21);assert.equal(receipt(next).winIncreaseTotal,21);
 assert.equal(receipt(next).totalIncrease,21);
 assert.equal(receipt(next).taggedRows,2);
 assert(next.players.x.history.every(r=>r.ratingPolicyVersion===RATING_POLICY_VERSION));
 delete next.ratingPolicyUpdates[RATING_POLICY_VERSION];
 const replayed=applyWinRewardReview20(next,3);
 assert.equal(replayed.players.x.rating,1024);assert.equal(receipt(replayed).alreadyVersionedRows,2);
});

test('saved +5 wins become +12 while +18 becomes +22 and the minimum component is audited separately',()=>{
 const db=database({small:profile([row(1000,1005,'win','ranked',{ratingPolicyVersion:LEGACY_RATING_POLICY_VERSION})]),
  equal:profile([row(1000,1018)])});
 const next=applyWinRewardReview20(db,2),r=receipt(next);
 assert.equal(next.players.small.rating,1012);assert.equal(next.players.small.history[0].ratingChange,12);
 assert.equal(next.players.equal.rating,1022);assert.equal(next.players.equal.history[0].ratingChange,22);
 assert.equal(r.minimumWinRows,1);assert.equal(r.minimumWinIncreaseTotal,6);
 assert.equal(r.winIncreaseTotal,11);assert.equal(r.lossRefundTotal,0);assert.equal(r.totalIncrease,11);
});

test('the v2 row tag protects adjusted wins if the global receipt is absent',()=>{
 const first=applyWinRewardReview20(database({x:profile([row(1000,1018)])}),2);
 delete first.ratingPolicyUpdates[RATING_POLICY_VERSION];
 const second=applyWinRewardReview20(first,3);
 assert.equal(second.players.x.rating,1022);assert.equal(receipt(second).affectedRows,0);
 assert.equal(receipt(second).alreadyVersionedRows,1);
});

test('unknown current/history and intermediate chain gaps are preserved while saved wins are reviewed',()=>{
 const db=database({good:profile([row(1000,1018)]),tail:profile([row(1000,1018)],1200),
  chain:profile([row(1118,1136),row(1000,1018)])});
 const next=applyWinRewardReview20(db,2),r=receipt(next);
 assert.equal(next.players.good.rating,1022);
 assert.equal(next.players.tail.rating,1204);assert.equal(next.players.tail.history[0].ratingAfter,1022);
 assert.equal(next.players.tail.rating-next.players.tail.history[0].ratingAfter,182);
 assert.equal(next.players.chain.rating,1144);
 assert.deepEqual(next.players.chain.history.map(r=>[r.ratingBefore,r.ratingAfter]),[[1122,1144],[1000,1022]]);
 assert.equal(next.players.chain.history[0].ratingBefore-next.players.chain.history[1].ratingAfter,100);
 assert.equal(r.skippedProfiles,0);assert.equal(r.skippedRows,0);assert.equal(r.totalIncrease,16);
 assert.equal(r.tailGapPlayers,1);assert.equal(r.unknownTailGapPlayers,1);
 assert.equal(r.historyGapPlayers,1);assert.equal(r.unknownHistoryGapPlayers,1);
 assert.deepEqual(r.skippedProfileReasons,{});
});

test('a known minimum-900 tail gap is preserved and audited instead of erasing current credit',()=>{
 const db=minimum(database({x:profile([row(850,868)],900)}));
 const next=applyWinRewardReview20(db,2),p=next.players.x;
 assert.equal(p.rating,904);assert.equal(p.history[0].ratingAfter,872);
 assert.equal(p.rating-p.history[0].ratingAfter,32);
 assert.equal(receipt(next).knownMinimumTailGapPlayers,1);assert.equal(receipt(next).skippedProfiles,0);
 assert.deepEqual(next.ratingMinimumUpdates,db.ratingMinimumUpdates);
 const noReceipt=database({x:profile([row(850,868)],900)});
 const reviewed=applyWinRewardReview20(noReceipt,2);
 assert.equal(reviewed.players.x.rating,904);assert.equal(reviewed.players.x.history[0].ratingAfter,872);
 assert.equal(receipt(reviewed).skippedProfiles,0);assert.equal(receipt(reviewed).unknownTailGapPlayers,1);
});

test('a known minimum-900 gap between history rows is carried forward unchanged',()=>{
 const db=minimum(database({x:profile([row(900,918),row(850,868)])}));
 const next=applyWinRewardReview20(db,2),p=next.players.x;
 assert.equal(p.rating,926);
 assert.deepEqual(p.history.map(r=>[r.ratingBefore,r.ratingAfter]),[[904,926],[850,872]]);
 assert.equal(p.history[0].ratingBefore-p.history[1].ratingAfter,32);
 assert.equal(receipt(next).knownMinimumHistoryGapPlayers,1);assert.equal(receipt(next).skippedProfiles,0);
});

test('unprovable and negative tail gaps are preserved without claiming a minimum adjustment',()=>{
 const db=minimum(database({higher:profile([row(850,868)],902),negative:profile([row(900,918)],900)}));
 const next=applyWinRewardReview20(db,2);
 assert.equal(next.players.higher.rating,906);assert.equal(next.players.higher.history[0].ratingAfter,872);
 assert.equal(next.players.higher.rating-next.players.higher.history[0].ratingAfter,34);
 assert.equal(next.players.negative.rating,904);assert.equal(next.players.negative.history[0].ratingAfter,922);
 assert.equal(next.players.negative.rating-next.players.negative.history[0].ratingAfter,-18);
 assert.equal(receipt(next).skippedProfiles,0);
 assert.equal(receipt(next).knownMinimumTailGapPlayers,0);assert.equal(receipt(next).unknownTailGapPlayers,2);
});

test('bad recorded deltas, unrated changes and nonpositive wins skip a profile without partial edits',()=>{
 const db=database({good:profile([row(1000,1018)]),
  mismatch:profile([row(1018,1036,'win','ranked',{ratingChange:17}),row(1000,1018)]),
  privateChange:profile([row(1018,1020,'win','private'),row(1000,1018)]),
  zeroWin:profile([row(1000,1000)]),
  unsafe:profile([row(1000,1018,'win','ranked',{ratingChange:18.5})])});
 const next=applyWinRewardReview20(db,2);
 assert.equal(next.players.good.rating,1022);
 for(const key of ['mismatch','privateChange','zeroWin','unsafe'])assert.deepEqual(next.players[key],db.players[key]);
 assert.equal(receipt(next).skippedProfiles,4);assert.equal(receipt(next).invalidRows,4);
 assert.equal(receipt(next).affectedPlayers,1);assert.equal(receipt(next).totalIncrease,4);
});

test('an overflow anywhere in the plan leaves that entire profile unchanged',()=>{
 const max=Number.MAX_SAFE_INTEGER;
 const db=database({x:profile([row(max-18,max)],max),good:profile([row(1000,1018)])});
 const next=applyWinRewardReview20(db,2);
 assert.deepEqual(next.players.x,db.players.x);assert.equal(next.players.good.rating,1022);
 assert.equal(receipt(next).skippedProfileReasons['rating-adjustment-overflow'],1);
 assert.equal(receipt(next).totalIncrease,4);
});

test('short retained histories report missing ranked rows without manufacturing matches',()=>{
 const db=database({trimmed:profile([row(1000,1018)],1018,{wins:12}),
  new:profile([row(1000,1018)]),none:profile([],1000,{wins:8})});
 const next=applyWinRewardReview20(db,2),r=receipt(next);
 assert.equal(r.shortHistoryPlayers,3);assert.equal(r.noRankedHistoryPlayers,1);
 assert.equal(r.incompleteStoredHistoryPlayers,2);assert.equal(r.missingRankedRows,17);
 assert.equal(next.players.trimmed.history.length,1);assert.equal(next.players.none.history.length,0);
 assert.equal(next.players.trimmed.wins,12);assert.equal(next.players.none.wins,8);
});

test('a chain problem older than the reviewed window does not rewrite or block the latest ten',()=>{
 const rows=Array.from({length:10},(_,i)=>row(1000+(9-i)*18,1000+(10-i)*18));
 rows.push(row(800,818,'win','ranked',{ratingChange:99}));
 const db=database({x:profile(rows)}),next=applyWinRewardReview20(db,2);
 assert.equal(next.players.x.rating,1220);assert.equal(receipt(next).skippedProfiles,0);
 assert.deepEqual(next.players.x.history.at(-1),rows.at(-1));
});

test('legacy v1 runs once with legacy floors before v2 adds its separate recorded-award review',()=>{
 const db=database({x:profile([row(1000,1016)])});
 const legacy=applyWinRewardReview(db,legacyRatingFloor,1);
 assert.equal(legacy.players.x.rating,1018);assert.equal(legacy.players.x.history[0].ratingChange,18);
 const next=applyWinRewardReview20(legacy,2);
 assert.equal(next.players.x.rating,1022);assert.equal(next.players.x.history[0].ratingChange,22);
 assert.deepEqual(next.ratingPolicyUpdates[LEGACY_RATING_POLICY_VERSION],legacy.ratingPolicyUpdates[LEGACY_RATING_POLICY_VERSION]);
 assert.equal(applyWinRewardReview(next,legacyRatingFloor,3),next);
 assert.equal(applyWinRewardReview20(next,3),next);
});

test('invalid container shapes and clocks fail without changing their input',()=>{
 for(const db of [false,[],{}, {version:2,players:{}},{version:1,players:[]},
  {version:1,players:{x:null}}, {version:1,players:{x:{rating:'1000'}}},
  {version:1,players:{x:{rating:1000,history:{}}}},
  {version:1,players:{},ratingPolicyUpdates:[]},
  {version:1,players:{},ratingPolicyUpdates:{[RATING_POLICY_VERSION]:true}}]){
  const before=structuredClone(db);assert.throws(()=>applyWinRewardReview20(db,2));assert.deepEqual(db,before);
 }
 for(const now of [-1,NaN,Infinity,1.2,'2']){
  const db=database({x:profile([row(1000,1018)])}),before=structuredClone(db);
  assert.throws(()=>applyWinRewardReview20(db,now));assert.deepEqual(db,before);
 }
});
