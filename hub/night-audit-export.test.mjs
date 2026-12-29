import test from 'node:test'
import assert from 'node:assert/strict'
import {DatabaseSync} from 'node:sqlite'
import {createNightAudit} from './night-audit.mjs'

test('bulk strategy export reads every completed archive and excludes player identifiers and diagnostic events',()=>{
 const db=new DatabaseSync(':memory:')
 try{
  db.exec(`CREATE TABLE users(id TEXT PRIMARY KEY,nickname TEXT,normalized TEXT);
   CREATE TABLE games(match TEXT,player TEXT,ended INTEGER,seat INTEGER,initial INTEGER,final INTEGER,won INTEGER,reason TEXT,before INTEGER,after INTEGER,humans INTEGER,votes TEXT,streak INTEGER,bonus INTEGER,PRIMARY KEY(match,player));`)
  for(let i=0;i<2;i++)db.prepare('INSERT INTO users VALUES(?,?,?)').run('private-player-'+i,'名前非公開'+i,'名前非公開'+i)
  const audit=createNightAudit(db),now=Date.now(),deck=[4,0,5,1,2,3]
  const game=(id,phase=8)=>({matchId:id,startedAt:now-1000,auditCoverage:'full',phase,first:deck.slice(),final:deck.slice(),
   members:[{id:'private-player-0'},{id:'private-player-1'},null,null],end:now-1,
   rawVotes:[4,3,2,2],delegates:[1,null,null,null],notes:[0,1,2,3].map(i=>({card:deck[i],info:'private-diagnostic-note',observations:[]})),
   history:[[true,true,true,true],[-1,-1,-1,4],[true,true,true,true],[1,0,1,1],
    ['Aはエマ','行動なし','墓地はミリアとシェリー','墓地はミリアとシェリー'],
    [[6,7,1,1],[6,7,1,1],[6,7,1,1],[6,7,1,1]],[[2,1],[2,1],[2,1],[2,1]],[1,3,2,2]],
   predictionsBeforeNarrowing:[[6,7,10,1],[6,7,1,1],[6,7,1,1],[6,7,1,1]],ppMainChoices:[1,2,3,0]})
  for(let i=0;i<65;i++)audit.snapshot(game('archive-'+i),now+i)
  const corrupt=game('redact-report');corrupt.history[4][0]='private-player-0';audit.snapshot(corrupt,now+100)
  audit.snapshot(game('still-playing',3),now+101)
  const abandoned=game('abandoned',3);abandoned.auditAbandonedAt=now+102;audit.snapshot(abandoned,now+102)
  db.prepare('INSERT INTO games VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?)').run('archive-0','private-player-0',now,0,4,4,0,'集計対象外・処刑',0,1,2,'[]',0,0)
  db.prepare('INSERT INTO games VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?)').run('archive-1','private-player-0',now,0,4,4,0,'途中退出',0,1,2,'[]',0,0)
  db.prepare('INSERT INTO games VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?)').run('legacy-only','private-player-0',now,0,4,4,0,'処刑',0,1,2,'[]',0,0)
  const out=audit.analysisExport(now+200)
  assert.equal(out.format,'manosaba-werewolf-investigation')
  assert.equal(out.scope,'all-completed-gameplay');assert.equal(out.anonymized,true)
  assert.equal(out.count,66);assert.equal(out.matches.length,66);assert.equal(out.skipped,0)
  assert(!out.matches.some(x=>['still-playing','abandoned','legacy-only'].includes(x.id)))
  const first=out.matches.find(x=>x.id==='archive-0')
  assert.equal(first.excluded,true);assert.equal(out.matches.find(x=>x.id==='archive-1').hadQuit,true)
  assert.equal(first.gameplayArchived,true);assert.equal(first.status,'completed')
  assert.deepEqual(first.initial,deck);assert.deepEqual(first.final,deck)
  assert.deepEqual(first.history,game('expected').history);assert.deepEqual(first.rawVotes,[4,3,2,2])
  assert.deepEqual(first.votes,[1,0,0,1]);assert.deepEqual(first.delegates,[1,null,null,null])
  assert.deepEqual(first.predictionsBeforeNarrowing,game('expected').predictionsBeforeNarrowing)
  assert.deepEqual(first.ppMainChoices,[1,2,3,0])
  assert.deepEqual(first.participants,[{seat:0,cpu:false,excluded:false},{seat:1,cpu:false,excluded:false},{seat:2,cpu:true,excluded:false},{seat:3,cpu:true,excluded:false}])
  assert.equal(out.matches.find(x=>x.id==='redact-report').history[4][0],null)
  assert.doesNotMatch(JSON.stringify(out),/private-player|名前非公開|private-diagnostic|playerId|nicknameAtStart|answerActions|"events"|startContext/)
 }finally{db.close()}
})
