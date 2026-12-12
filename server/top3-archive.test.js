import test from 'node:test';
import assert from 'node:assert/strict';
import {battleSnapshot,resolvedRound,selectedAction,matchArchive,isTop3Match,TRACKED_PLAYERS,trackedPlayersInMatch} from './top3-archive.js';
const combatant=(id,move)=>({id,hp:150,maxHp:200,status:null,item:'sitrus',ability:'dummy',stages:[0,0,0,0,0,0],pp:[10],moves:[{name:move}],fainted:false});
const state=()=>({turn:3,winner:null,active:[0,0],logs:['バトル開始！'],
 teams:[[combatant('hiro','フレアドライブ'),combatant('coco','かげうち')],[combatant('anan','どくどく'),combatant('noa','ねっとう')]],
 psychicTerrain:0,gravity:0,trickRoom:0,stealthRock:[false,true]});
test('captures both players move and switch choices plus complete round state and exact logs',()=>{
 const before=state(),after=structuredClone(before);after.teams[1][0].hp=35;
 after.logs.push('A：二階堂ヒロのフレアドライブ！','B：アンアンはダメージを受けた！');
 const steps=[{state:{...after,logs:after.logs.slice(0,2)},delay:500},{state:after,delay:500,statNotice:{side:1,stat:'攻撃',delta:-1}}];
 const round=resolvedRound(before,[{kind:'move',index:0},{kind:'switch',index:1}],steps,[123,124]);
 assert.deepEqual(round.choices,[{kind:'move',index:0,actor:'hiro',move:'フレアドライブ',submittedAt:123},
  {kind:'switch',index:1,actor:'anan',target:'noa',submittedAt:124}]);
 assert.deepEqual(round.logs,after.logs.slice(1));assert.equal(round.after.teams[1][0].hp,35);
 assert.deepEqual(round.notices,[{statNotice:{side:1,stat:'攻撃',delta:-1}}]);
 assert.deepEqual(before.logs,['バトル開始！']);
});
test('forced substitution omits the unrequired player and records switch target',()=>{
 const original=state();original.pendingSwitch={reason:'replacement',sides:[0]};
 const step=structuredClone(original);step.active[0]=1;step.logs.push('A：交代！');
 const found=resolvedRound(original,[{kind:'switch',index:1},null],[{state:step}],[]);
 assert.equal(found.phase,'forced-switch');
 assert.deepEqual(found.choices[0],{kind:'switch',index:1,actor:'hiro',target:'coco'});
 assert.equal(found.choices[1],null);
});
test('archive contains both 6-person team builds, actual selection, every action and final field',()=>{
 const ids=['ema','sherry','hanna','hiro','margo','nanoka'];
 const party=({ids,builds:Object.fromEntries(ids.map(id=>[id,{moves:[{name:'たいあたり'}],item:'sitrus'}]))});
 const match={id:'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',rated:true,startedAt:1,
  players:[{party:party},{party:party}],profileCards:[{nickname:'上位',rating:2500},{nickname:'相手',rating:2200}],
  selections:[ids.slice(0,3),ids.slice(3,6)],selectionTimes:[2,3],opening:{logs:['開始']},
  playLog:[{turn:1,choices:[{kind:'move'},{kind:'move'}]}],state:state()};
 const exportable=matchArchive(match,{winner:0,reason:'対戦終了',finishedAt:30},p=>p.ids.map(id=>({id,points:[2,32,0,0,0,32],nature:[100,110,100,90,100,100],item:'sitrus',moves:['たいあたり']})));
 assert.equal(exportable.players.length,2);assert(exportable.players.every(p=>p.builds.length===6));
 assert.equal(exportable.players[0].builds[0].nature[1],110);
 assert.deepEqual(exportable.players[1].selection,ids.slice(3,6));
 assert.equal(exportable.rounds.length,1);assert.equal(exportable.final.teams.length,2);
 assert(!JSON.stringify(exportable).includes('secret-profile-key'));
});
test('match involving top-three at queue time or finish is included, others omitted',()=>{
 const ranks=[{nickname:'一位'},{nickname:'二位'},{nickname:'三位'}];
 assert(isTop3Match(ranks,{top3AtStart:true,profileCards:[{nickname:'元三位'},{nickname:'相手'}]}));
 assert(isTop3Match(ranks,{top3AtStart:false,profileCards:[{nickname:'三位'},{nickname:'相手'}]}));
 assert(!isTop3Match(ranks,{top3AtStart:false,profileCards:[{nickname:'四位'},{nickname:'相手'}]}));
});

test('three permanently watched players are recorded even below the rating top three',()=>{
 assert.deepEqual(TRACKED_PLAYERS,['yorkiey','のあもち','アルラ']);
 const ranks=[{nickname:'一位'},{nickname:'二位'},{nickname:'三位'}];
 for(const name of ['yorkiey','のあもち','アルラ','ＹＯＲＫＩＥＹ']){
  const match={top3AtStart:false,profileCards:[{nickname:name},{nickname:'四位'}]};
  assert(isTop3Match(ranks,match),name);
  assert.equal(trackedPlayersInMatch(match).length,1);
 }
 const other={top3AtStart:false,profileCards:[{nickname:'五位'},{nickname:'四位'}]};
 assert(!isTop3Match(ranks,other));
});
test('archive lists tracked names for cohort filtering',()=>{
 const ids=['ema','sherry','hanna','hiro','margo','nanoka'];
 const m={id:'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',rated:true,players:[{party:{ids}},{party:{ids}}],
  profileCards:[{nickname:'のあもち',rating:1100},{nickname:'アルラ',rating:1100}],
  selections:[ids.slice(0,3),ids.slice(0,3)],playLog:[],state:state()};
 const a=matchArchive(m,{winner:1,reason:'対戦終了',finishedAt:10},()=>[]);
 assert.deepEqual(a.trackedPlayers,['のあもち','アルラ']);
 assert.equal(a.captureReason,'tracked-player');
});

test('ranked top three and elite participants are archived by exact match-time names',()=>{
 const ids=['ema','sherry','hanna','hiro','margo','nanoka'];
 const match={id:'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',rated:true,rankTop3Names:['上位の旧名'],
  eliteNames:['新星候補'],players:[{party:{ids}},{party:{ids}}],
  profileCards:[{nickname:'上位の旧名',rating:2500},{nickname:'新星候補',rating:2350}],
  selections:[ids.slice(0,3),ids.slice(3,6)],playLog:[],state:state()};
 const entry=matchArchive(match,{winner:0,reason:'対戦終了',finishedAt:30},()=>[]);
 assert.deepEqual(entry.rankTop3Players,['上位の旧名']);
 assert.deepEqual(entry.elitePlayers,['新星候補']);
 assert.deepEqual(entry.recordedFor,['上位の旧名','新星候補']);
 assert.deepEqual(entry.players.map(x=>x.nickname),['上位の旧名','新星候補']);
});
