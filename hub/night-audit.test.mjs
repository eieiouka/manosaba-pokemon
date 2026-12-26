import assert from 'node:assert/strict'
import {DatabaseSync} from 'node:sqlite'
import {createNightAudit,auditOutcome,NIGHT_AUDIT_RETENTION_DAYS} from './night-audit.mjs'
import {openNightProfiles} from './night-profiles.mjs'
const NOW=Date.now(),DAY=86400000
const wolf2=[4,0,5,1,2,3],wolf1=[4,0,2,1,5,3],peace=[0,1,2,3,4,5],tied=[1,0,0,1],cycle=[1,2,3,0]
function fixture(limits){
 const db=new DatabaseSync(':memory:')
 db.exec(`CREATE TABLE users(id TEXT PRIMARY KEY,nickname TEXT,normalized TEXT);
 CREATE TABLE games(match TEXT,player TEXT,ended INTEGER,seat INTEGER,initial INTEGER,final INTEGER,won INTEGER,reason TEXT,before INTEGER,after INTEGER,humans INTEGER,votes TEXT,streak INTEGER,bonus INTEGER,PRIMARY KEY(match,player));`)
 for(let i=0;i<4;i++)db.prepare('INSERT INTO users VALUES(?,?,?)').run('p'+i,'プレイヤー'+i,'プレイヤー'+i)
 return {db,audit:createNightAudit(db,limits)}
}
function game(id,{humans=4,final=wolf2,votes=tied,at=NOW}={}){
 return {matchId:id,startedAt:at,auditCoverage:'full',auditVersion:'test-v1',phase:0,first:final.slice(),members:[0,1,2,3].map(i=>i<humans?{id:'p'+i}:null),history:[],
  final:final.slice(),rawVotes:[4,3,2,2],delegates:[1,null,null,null],notes:[0,1,2,3].map(i=>({card:final[i],info:'行動なし',observations:[]})),
  complete(time=at+100){this.phase=8;this.end=time-10;this.history[7]=votes.map((j,i)=>(j-i+4)%4);return this}}
}
function addLegacy(db,id,{final=wolf2,village=true,humans=4,reason='両吊り',at=NOW,quit=-1,excluded=-1,rows=humans,badSeat=false,inconsistent=false}={}){
 for(let i=0;i<rows;i++)db.prepare('INSERT INTO games VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?)').run(id,'p'+i,at+i,badSeat&&i===1?0:i,final[i],final[i],i===quit?0:+((inconsistent&&i===3?!village:village)!==!!(final[i]>=4)),i===quit?'途中退出':i===excluded?'集計対象外・'+reason:reason,0,10,humans,JSON.stringify(tied),0,0)
}
const cells=(audit,now=NOW+1000)=>audit.statistics(now).periods.all.cells.filter(c=>c.tables)
assert.equal(auditOutcome(wolf2,tied).winner,'village')
assert.equal(auditOutcome(wolf1,tied).winner,'wolves')
assert.equal(auditOutcome(wolf2,cycle).winner,'wolves')
assert.equal(auditOutcome(peace,cycle).winner,'village')
assert.equal(auditOutcome(wolf2,[0,0,0,0]),null)
assert.equal(auditOutcome([4,4,5,1,2,3],tied),null)
{
 const {db,audit}=fixture(),g=game('new-two',{humans:2})
 g.token='must-not-save-session';g.profileKey='must-not-save-key';g.people=[{token:'must-not-save-person'}]
 g.members[0].profileKey='must-not-save-member-key';g.notes[0].secret='must-not-save-note-secret'
 g.gameRevision='A'.repeat(40)
 assert.equal(audit.start(g,NOW,{queueLength:2,authorization:'must-not-save-auth'}),true)
 g.gameRevision='must-not-save-invalid-revision'
 assert.equal(audit.detail(g.matchId),null)
 const hidden={id:'answer-1',type:'answer',at:NOW+10,matchId:g.matchId,playerId:'p0',seat:0,phase:3,source:'human',payload:{value:0,token:'must-not-save-payload'}}
 assert.equal(audit.event(hidden),true);assert.equal(audit.event(hidden),false)
 assert.equal(audit.events().events.length,0)
 audit.event({id:'join-1',type:'queue_join',at:NOW+11,playerId:'p0',payload:{value:'hidden',queuedPlayers:[{playerId:'p0',queueId:'q0',queuedAt:NOW,token:'must-not-save-queue'}]}})
 assert.equal(audit.events().events[0].payload.value,undefined)
 assert.equal(audit.event({...hidden,id:'orphan',matchId:null}),false)
 g.complete();audit.snapshot(g,NOW+100)
 const d=audit.detail(g.matchId)
 assert.equal(d.gameRevision,'a'.repeat(40))
 assert.equal(d.wolves,2);assert.equal(d.winner,'village');assert.equal(d.humans,2)
 assert.deepEqual(d.final,wolf2);assert.deepEqual(d.rawVotes,[4,3,2,2]);assert.deepEqual(d.votes,tied)
 assert.equal(d.endedAt,NOW+100);assert.equal(d.effectiveEndAt,NOW+90)
 assert.equal(d.events.length,1);assert.equal(d.events[0].payload.value,0)
 assert.equal(cells(audit)[0].tables,1);assert.equal(cells(audit)[0].wolfWins,0);assert.equal(cells(audit)[0].source,'recorded')
 g.final=wolf1.slice();g.phase=0;assert.equal(audit.snapshot(g,NOW+200),false)
 g.complete(NOW+200);assert.equal(audit.snapshot(g,NOW+200),false)
 assert.deepEqual(audit.detail(g.matchId).final,wolf2)
 const raw=JSON.stringify([...db.prepare('SELECT * FROM night_audit_matches').all(),...db.prepare('SELECT * FROM night_audit_events').all()])
 assert.doesNotMatch(raw,/must-not-save/)
 assert.equal(audit.list({q:'プレイヤー0'}).total,1);assert.equal(audit.list({wolves:1}).total,0);assert.equal(audit.list({limit:1,offset:1}).matches.length,0)
 db.close()
}
{
 const {db,audit}=fixture()
 const g=game('retained-summary');audit.snapshot(g.complete(),NOW+100)
 audit.event({id:'old-event',type:'queue_join',at:NOW,playerId:'p0'})
 addLegacy(db,'old-game')
 assert.equal(NIGHT_AUDIT_RETENTION_DAYS,30)
 const s=audit.statistics(NOW+31*DAY)
 assert.equal(s.periods.all.knownTables,2)
 assert.equal(s.periods['24h'].knownTables,0)
 assert.equal(audit.detail(g.matchId).detailExpired,true)
 assert.equal(audit.detail(g.matchId).final,null)
 assert.equal(audit.events().total,0)
 assert.equal(db.prepare('SELECT count(*) AS n FROM games').get().n,4)
 db.close()
}
{
 const {db,audit}=fixture({detailBytes:1500,eventBytes:1800})
 for(let i=0;i<4;i++){
  audit.snapshot(game('bounded-'+i).complete(),NOW+i)
  audit.event({id:'bounded-event-'+i,type:'queue_join',at:NOW+i,playerId:'p0',payload:{reason:'test'}})
 }
 const s=audit.statistics(NOW+2*3600000)
 assert.equal(s.periods.all.knownTables,4)
 const bytes=db.prepare('SELECT coalesce(sum(length(CAST(detail AS BLOB))),0) AS n FROM night_audit_matches').get().n
 const eventBytes=db.prepare('SELECT coalesce(sum(length(CAST(payload AS BLOB))+700),0) AS n FROM night_audit_events').get().n
 assert.ok(bytes<=1500);assert.ok(eventBytes<=1800)
 assert.equal(db.prepare('SELECT count(*) AS n FROM night_audit_matches').get().n,4)
 assert.ok(audit.list().matches.some(x=>!x.detailAvailable))
 db.close()
}
{
 const p=openNightProfiles()
 for(let i=0;i<4;i++)p.register('p'+i,'integration'+i)
 const g=game('integration').complete()
 p.audit.snapshot(g,NOW+100);p.settle(g)
 const s=p.audit.statistics(NOW+1000).periods.all
 assert.equal(s.totalTables,1);assert.equal(s.knownTables,1)
 assert.equal(p.admin('',0).records[0].matchId,'integration')
 assert.ok(p.admin('',0).records[0].playerId)
 p.close()
}
{
 const {db,audit}=fixture()
 addLegacy(db,'legacy-two-win');addLegacy(db,'legacy-two-loss',{village:false});addLegacy(db,'legacy-one-loss',{final:wolf1,village:false})
 addLegacy(db,'legacy-cpu-unknown',{humans:2});addLegacy(db,'legacy-missing',{rows:3});addLegacy(db,'legacy-quitter',{quit:1})
 addLegacy(db,'legacy-test',{excluded:0});addLegacy(db,'legacy-bad-seat',{badSeat:true});addLegacy(db,'legacy-disagrees',{inconsistent:true})
 const s=audit.statistics(NOW+1000).periods.all
 assert.equal(s.totalTables,9);assert.equal(s.knownTables,3);assert.equal(s.unknownWolfTables,4)
 assert.equal(s.quitTables,1);assert.equal(s.excludedTestTables,1)
 const two=s.cells.find(c=>c.source==='legacy'&&c.humans===4&&c.wolves===2)
 assert.equal(two.tables,2);assert.equal(two.wolfWins,1);assert.equal(two.wolfWinRate,.5)
 assert.equal(audit.detail('legacy-two-win').history,null)
 assert.deepEqual(audit.detail('legacy-two-win').final,[4,0,5,1,null,null])
 assert.equal(audit.detail('legacy-two-win').participants[0].playerId,'p0')
 assert.equal(s.knownTables+s.unknownWolfTables+s.quitTables+s.excludedTestTables+s.unfinishedTables,s.totalTables)
 db.close()
}
{
 const {db,audit}=fixture()
 const g=game('downgrade');audit.start(g,NOW);g.auditCoverage='partial';audit.snapshot(g,NOW+1)
 g.auditCoverage='full';g.complete();audit.snapshot(g,NOW+100)
 assert.equal(audit.detail(g.matchId).coverage,'partial')
 const quit=game('quit');audit.start(quit,NOW);quit.auditQuitSeats=[0];quit.complete();audit.snapshot(quit,NOW+100)
 assert.equal(audit.statistics(NOW+200).periods.all.quitTables,1)
 addLegacy(db,'restored-quit',{quit:0});audit.snapshot(game('restored-quit').complete(),NOW+100)
 addLegacy(db,'restored-test',{excluded:0});audit.snapshot(game('restored-test').complete(),NOW+100)
 const s=audit.statistics(NOW+200).periods.all
 assert.equal(s.totalTables,4);assert.equal(s.knownTables,1);assert.equal(s.quitTables,2);assert.equal(s.excludedTestTables,1)
 assert.equal(s.legacyTables,0);assert.equal(s.recordedTables,4)
 const abandoned=game('abandoned');audit.start(abandoned,NOW)
 audit.event({id:'abandon-answer',type:'answer',at:NOW+1,matchId:abandoned.matchId,phase:1,payload:{value:2}})
 audit.event({id:'abandon-disconnect',type:'disconnect',at:NOW+2,matchId:abandoned.matchId,playerId:'p0',phase:1,payload:{reason:'leave'}})
 abandoned.auditAbandonedAt=NOW+2;abandoned.auditQuitSeats=[0,1,2,3];audit.snapshot(abandoned,NOW+2)
 const d=audit.detail(abandoned.matchId)
 assert.equal(d.status,'abandoned');assert.equal(d.initial,null);assert.equal(d.final,null)
 assert.deepEqual(d.events.map(e=>e.type),['disconnect'])
 assert.equal(audit.events({matchId:abandoned.matchId}).events.some(e=>e.type==='answer'),false)
 assert.equal(audit.events({q:'プレイヤー0'}).total,1)
 db.close()
}
{
 const {db,audit}=fixture()
 const duplicate=game('duplicate-humans').complete()
 duplicate.members[1].id='p0';audit.snapshot(duplicate,NOW+100)
 assert.equal(audit.statistics(NOW+200).periods.all.unknownWolfTables,1)
 addLegacy(db,'window-test',{excluded:0})
 db.prepare('UPDATE games SET ended=? WHERE match=? AND player=?').run(NOW-8*DAY,'window-test','p0')
 assert.equal(audit.statistics(NOW+1000).periods['24h'].excludedTestTables,1)
 const invalid=game('invalid-revision').complete();invalid.gameRevision={secret:'must-not-save-env'}
 audit.snapshot(invalid,NOW+100)
 assert.equal(audit.detail(invalid.matchId).gameRevision,null)
 assert.doesNotMatch(JSON.stringify(db.prepare('SELECT detail FROM night_audit_matches WHERE id=?').get(invalid.matchId)),/must-not-save-env/)
 db.close()
}
console.log('One Night audit checks passed')
