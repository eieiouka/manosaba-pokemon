import test from 'node:test';
import assert from 'node:assert/strict';
import {WIN_RATE_WINDOW,validRecentRankedResults,recentRankedResults,recentWinRate} from './recent-results.js';

test('the stored window accepts only at most fifty explicit ranked outcomes',()=>{
 assert.equal(WIN_RATE_WINDOW,50);
 for(const value of [[],['win','loss','draw'],Array(50).fill('win')])assert(validRecentRankedResults(value));
 for(const value of [undefined,null,'win',{},Array(51).fill('win'),['WIN'],['private'],[null],[{}],Array(1)])
  assert.equal(validRecentRankedResults(value),false);
});

test('an explicit window including an empty one takes precedence over history and is returned as a copy',()=>{
 for(const results of [[],['loss','draw','win']]){
  const profile={recentRankedResults:[...results],history:[{mode:'ranked',outcome:'win'}]};
  const before=structuredClone(profile),found=recentRankedResults(profile);
  assert.deepEqual(found,results);assert.notEqual(found,profile.recentRankedResults);
  found.push('loss');assert.deepEqual(profile,before);
 }
});

test('legacy recovery keeps the newest fifty ranked results and excludes private and guest matches',()=>{
 const history=Array.from({length:51},(_,i)=>[
  {mode:'private',outcome:'loss'},{mode:'guest',outcome:'loss'},
  {mode:'ranked',outcome:i<50?'win':'loss'}
 ]).flat();
 const profile={wins:50,losses:1000,draws:0,history},before=structuredClone(profile);
 assert.deepEqual(recentRankedResults(profile),Array(50).fill('win'));
 assert.deepEqual(recentWinRate(profile),{wins:50,losses:0,draws:0,matches:50,winRate:100});
 assert.deepEqual(profile,before,'recovering the window does not mutate archived history or counters');
});

test('an invalid explicit field is rejected instead of silently using historical results',()=>{
 for(const value of [null,{},['invalid'],Array(51).fill('win')]){
  const profile={recentRankedResults:value,history:[{mode:'ranked',outcome:'win'}]};
  assert.throws(()=>recentRankedResults(profile),/Invalid recent ranked results/);
 }
 assert.throws(()=>recentRankedResults({history:[{mode:'ranked',outcome:'invalid'}]}),/Invalid recent ranked results/);
});

test('missing historical results are not inferred from lifetime totals',()=>{
 for(const profile of [undefined,{}, {wins:300,losses:20,draws:5},
  {wins:300,losses:20,draws:5,history:[{mode:'private',outcome:'win'}]}])
  assert.deepEqual(recentWinRate(profile),{wins:0,losses:0,draws:0,matches:0,winRate:null});
});

test('draws count in the denominator and the calculation is rounded to one decimal place',()=>{
 const profile={recentRankedResults:[...Array(20).fill('win'),'draw']};
 assert.deepEqual(recentWinRate(profile),{wins:20,losses:0,draws:1,matches:21,winRate:95.2});
 assert.deepEqual(recentWinRate({recentRankedResults:['loss','draw']}),{wins:0,losses:1,draws:1,matches:2,winRate:0});
});

test('a persisted window survives removal or replacement of the display history',()=>{
 const profile={recentRankedResults:['win','loss','draw'],history:[{mode:'ranked',outcome:'loss'}]};
 const expected=recentWinRate(profile);
 profile.history=Array.from({length:50},()=>({mode:'private',outcome:'win'}));
 assert.deepEqual(recentWinRate(profile),expected);
 profile.history=[];
 assert.deepEqual(recentWinRate(JSON.parse(JSON.stringify(profile))),expected);
});
