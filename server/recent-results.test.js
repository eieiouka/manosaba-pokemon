import test from 'node:test';
import assert from 'node:assert/strict';
import {WIN_RATE_WINDOW,validRecentRankedResults,recentRankedResults,recentWinRate} from './recent-results.js';
import {applyRecentResultsWindow20} from './recent-results-window20.js';
test('recent results window is 20 ranked matches',()=>{
 assert.equal(WIN_RATE_WINDOW,20);
 assert(validRecentRankedResults(Array(20).fill('win')));
 assert(!validRecentRankedResults(Array(21).fill('win')));
 assert(!validRecentRankedResults([null]));
});
test('legacy 50-result window is trimmed newest-first and migrates only once',()=>{
 const db={version:1,players:{x:{recentRankedResults:[...Array(20).fill('win'),...Array(30).fill('loss')]} }};
 const snapshot=structuredClone(db),next=applyRecentResultsWindow20(db,1);
 assert.deepEqual(db,snapshot);
 assert.deepEqual(next.players.x.recentRankedResults,Array(20).fill('win'));
 assert.equal(next.winRateUpdates['recent-ranked-20-20261213-v2'].trimmedResults,30);
 assert.equal(applyRecentResultsWindow20(next,2),next);
});
test('private matches do not count and draws are part of denominator',()=>{
 const history=Array.from({length:25},(_,i)=>[{mode:'private',outcome:'loss'},{mode:'ranked',outcome:i<20?'win':'loss'}]).flat();
 assert.deepEqual(recentRankedResults({history}),Array(20).fill('win'));
 assert.deepEqual(recentWinRate({recentRankedResults:[...Array(19).fill('win'),'draw']}),{wins:19,losses:0,draws:1,matches:20,winRate:95});
});
test('dedicated result window survives history pruning without fabricating losses',()=>{
 const p={recentRankedResults:['win','loss'],history:[]};
 assert.equal(recentWinRate(p).matches,2);
 assert.deepEqual(recentRankedResults({wins:200,history:[]}),[]);
});
