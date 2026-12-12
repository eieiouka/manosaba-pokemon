import test from 'node:test';
import assert from 'node:assert/strict';
import {createProfiles} from './profiles.js';
import {scoutResults,scoutQualification,validScoutResults} from './scout-results.js';
import {isTop3Match} from './top3-archive.js';
const K=['a'.repeat(64),'b'.repeat(64)];
test('public 20-result ranking and private 50-result scouting windows remain distinct',()=>{
 const p=createProfiles(),a=p.register(K[0],'候補A'),b=p.register(K[1],'対戦相手');
 const settle=(winner,id)=>p.settle({id:'scout-'+id,rated:true,players:[{profile:a,party:{ids:[]}},{profile:b,party:{ids:[]}}],profileCards:[{nickname:a.nickname},{nickname:b.nickname}]},winner);
 for(let i=0;i<50;i++)settle(i<41?0:1,i);
 assert.equal(a.recentRankedResults.length,20);
 assert.equal(a.analysisRecent50.length,50);
 assert.deepEqual(scoutQualification(a),{matches:50,wins:41,qualified:true});
 assert.deepEqual(p.scoutCandidates(),['候補A']);
 assert.equal(scoutQualification(b).qualified,false);
 const match={top3AtStart:false,profileCards:[{nickname:'候補A'},{nickname:'対戦相手'}]};
 assert(isTop3Match([{nickname:'一位'},{nickname:'二位'},{nickname:'三位'}],match,p.scoutCandidates()));
 // Reverse chronological wins: another loss removes a win from the 50-match
 // sample only if it pushes out one of those original 41 wins.
 for(let i=0;i<3;i++)settle(1,50+i);
 assert.equal(scoutQualification(a).qualified,false);
 assert.equal(p.scoutCandidates().length,0);
});
test('50 matches exactly 80 percent does NOT qualify',()=>{
 const sample=[...Array(40).fill('win'),...Array(10).fill('loss')];
 assert(validScoutResults(sample));
 assert.deepEqual(scoutQualification({analysisRecent50:sample}),{matches:50,wins:40,qualified:false});
 assert.equal(scoutQualification({analysisRecent50:[...Array(41).fill('win'),...Array(9).fill('loss')]}).qualified,true);
 assert.equal(scoutQualification({analysisRecent50:Array(49).fill('win')}).qualified,false);
});
test('recovery never manufactures outcomes for deleted history; can recover 50 when verified',()=>{
 const now=['win','loss',...Array(18).fill('win')],history=[...now,...Array(30).fill('loss')].map(outcome=>({mode:'ranked',outcome}));
 assert.equal(scoutResults({recentRankedResults:now,history}).length,50);
 assert.deepEqual(scoutResults({recentRankedResults:now,history:[]}),now);
 assert.deepEqual(scoutResults({recentRankedResults:now,history:[{mode:'ranked',outcome:'draw'},...history]}),now);
});
test('saved scout data survives restart, private games and displayed history changes',()=>{
 const snapshots=[];const p=createProfiles(null,db=>snapshots.push(structuredClone(db)));
 p.register(K[0],'一位');p.register(K[1],'二位');
 const a=p.get(K[0]),b=p.get(K[1]);
 p.settle({id:'ranked-match',rated:true,players:[{profile:a,party:{ids:[]}},{profile:b,party:{ids:[]}}],profileCards:[{nickname:a.nickname},{nickname:b.nickname}]},0);
 const old=[...a.analysisRecent50];
 p.settle({id:'private-match',rated:false,players:[{profile:a,party:{ids:[]}},{profile:b,party:{ids:[]}}]},0);
 assert.deepEqual(a.analysisRecent50,old);
 a.history=[];const restored=createProfiles(snapshots.at(-1));
 assert.deepEqual(restored.get(K[0]).analysisRecent50,old);
});
