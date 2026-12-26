import assert from 'node:assert/strict'
import {mkdtempSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {DatabaseSync} from 'node:sqlite'
import {openNightProfiles} from './night-profiles.mjs'
import {auditOutcome} from './night-audit.mjs'

// Decide which seats would be executed before applying the wolf-count rule.
function oracle(final,votes){
 const wolves=[0,1,2,3].filter(i=>final[i]===4||final[i]===5),counts=[0,0,0,0]
 for(const target of votes)counts[target]++
 if(!wolves.length)return 'village'
 const ordered=[0,1,2,3].sort((a,b)=>counts[b]-counts[a])
 if(counts[ordered[0]]===1)return 'wolves'
 if(counts[ordered[0]]===counts[ordered[1]]){
  if(wolves.length===1)return 'wolves'
  return ordered.slice(0,2).some(i=>wolves.includes(i))?'village':'wolves'
 }
 return wolves.includes(ordered[0])?'village':'wolves'
}
let oracleCases=0
for(let mask=0;mask<16;mask++){
 const wolves=[0,1,2,3].filter(i=>mask&(1<<i))
 if(wolves.length>2)continue
 const white=[0,1,2,3],black=[4,5]
 const final=[0,1,2,3].map(i=>wolves.includes(i)?black.shift():white.shift()).concat(white,black)
 for(let a=0;a<4;a++)for(let b=0;b<4;b++)for(let c=0;c<4;c++)for(let d=0;d<4;d++){
  const votes=[a,b,c,d]
  if(votes.some((v,i)=>v===i))continue
  const result=auditOutcome(final,votes)
  assert.equal(result.winner,oracle(final,votes),JSON.stringify({final,votes}))
  assert.equal(result.wolves,wolves.length)
  oracleCases++
 }
}
assert.equal(oracleCases,891)
assert.equal(auditOutcome([4,5,0,1,2,3],[0,2,3,1]),null)

const dir=mkdtempSync(join(tmpdir(),'night-audit-independent-'))
const profiles=openNightProfiles(dir),db=new DatabaseSync(join(dir,'night-stats.sqlite'))
const now=Date.now(),DAY=86400000,ids=['review-a','review-b','review-c','review-d']
for(const [i,id] of ids.entries())profiles.register(id,'Review'+i)
const add=db.prepare('INSERT INTO games VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?)')
function legacy(id,final,village,{at=now-1000,humans=4,seats=[0,1,2,3],reason='処刑',patch=()=>({})}={}){
 for(const [index,seat] of seats.entries()){
  const r={player:ids[index],ended:at,seat,initial:final[index],final:final[index],
   won:Number(final[index]<4?village:!village),reason,humans,...patch(index)}
  add.run(id,r.player,r.ended,r.seat,r.initial,r.final,r.won,r.reason,0,10,r.humans,'[2,2,0,0]',1,0)
 }
}
const cell=(s,source,humans,wolves,period='all')=>s.periods[period].cells.find(x=>x.source===source&&x.humans===humans&&x.wolves===wolves)
function game(id,{humans=4,at=now-5000}={}){
 const people=Array.from({length:4},(_,i)=>i<humans?{pid:ids[i],token:'secret-session-token',profileKey:'secret-profile-key'}:null)
 return {matchId:id,phase:0,startedAt:at,end:at+10000,auditVersion:1,auditCoverage:'full',people,
  members:people.map((p,i)=>p?{id:ids[i],credentials:'secret-member-credentials'}:null),
  first:[4,0,1,2,3,5],final:[4,5,0,1,2,3],history:[],auditQuitSeats:[],authentication:'secret-root-authentication'}
}
function finish(g,at=now-100){
 g.phase=8;g.end=at-500
 g.history=[[],[],[],[],[],[],[],[2,1,2,1]]
 g.rawVotes=[2,1,2,1];g.delegates=[null,null,null,null]
 profiles.audit.snapshot(g,at)
}
try{
 legacy('two-village',[4,5,0,1],true)
 legacy('two-wolves',[4,5,0,1],false)
 legacy('one-wolves',[4,0,1,2],false)
 legacy('zero-village',[0,1,2,3],true,{reason:'平和村'})
 legacy('at-boundary',[4,5,0,1],true,{at:now-DAY})
 legacy('before-boundary',[4,5,0,1],false,{at:now-DAY-1})
 legacy('future',[4,5,0,1],false,{at:now+1})
 legacy('missing-seat',[4,5,0,1],true,{seats:[0,1,2]})
 legacy('duplicate-seat',[4,5,0,1],true,{seats:[0,1,2,2]})
 legacy('inconsistent-winner',[4,5,0,1],true,{patch:i=>i===3?{won:0}:{}})
 legacy('unknown-final',[4,5,0,1],true,{patch:i=>i===3?{final:null}:{}})
 legacy('mixed-humans',[4,5,0,1],true,{patch:i=>i===3?{humans:3}:{}})
 legacy('two-visible-human-wolves',[4,5],false,{humans:2,seats:[0,1]})
 legacy('one-quit',[4,5,0,1],true,{patch:i=>i===0?{won:0,reason:'途中退出'}:{}})
 legacy('all-quit',[4,5,0,1],false,{reason:'途中退出'})
 legacy('test-before-window',[4,5,0,1],true,{patch:i=>i===0?{ended:now-2*DAY,reason:'集計対象外・途中退出',won:0}:{}})
 const before=profiles.audit.statistics(now)
 assert.equal(before.periods.all.totalTables,15)
 assert.equal(before.periods.all.knownTables,6)
 assert.equal(before.periods.all.unknownWolfTables,6)
 assert.equal(before.periods.all.quitTables,2)
 assert.equal(before.periods.all.excludedTestTables,1)
 assert.deepEqual([cell(before,'legacy',4,2).tables,cell(before,'legacy',4,2).wolfWins,cell(before,'legacy',4,2).villageWins],[4,2,2])
 assert.equal(cell(before,'legacy',4,2).wolfWinRate,.5)
 assert.deepEqual([cell(before,'legacy',4,2,'24h').tables,cell(before,'legacy',4,2,'24h').wolfWins],[3,1])
 assert.equal(before.periods['24h'].excludedTestTables,1)
 assert.equal(cell(before,'legacy',2,2).tables,0,'Do not select only CPU-mixed tables whose wolves happened to be human')
 assert.equal(profiles.audit.detail('all-quit'),null)

 const captured=game('recorded-and-legacy')
 profiles.audit.start(captured,now-5000,{queuedPlayers:[{playerId:ids[0],queueId:'queue-review',queuedAt:now-8000,token:'secret-context-token'}],token:'secret-context-token'})
 finish(captured);legacy(captured.matchId,[4,5,0,1],true)
 profiles.audit.snapshot(captured,now)
 const after=profiles.audit.statistics(now)
 assert.equal(after.periods.all.knownTables,7)
 assert.equal(cell(after,'recorded',4,2).tables,1)
 assert.equal(cell(after,'legacy',4,2).tables,4,'Archive and player rows for the same match count once')
 const completed=profiles.audit.detail(captured.matchId)
 assert.equal(completed.endedAt,now-100,'Use observed completion time, not an expired deadline')
 assert.equal(completed.wolves,2,'Count the final cards, not the initial single wolf')
 assert.equal(completed.winner,'village')
 captured.final=[0,1,2,3,4,5]
 profiles.audit.snapshot(captured,now)
 assert.equal(profiles.audit.detail(captured.matchId).wolves,2)
 const mixed=game('recorded-mixed',{humans:2})
 profiles.audit.start(mixed,now-5000);finish(mixed)
 assert.equal(cell(profiles.audit.statistics(now),'recorded',2,2).tables,1)

 // Older persisted exclusions override missing in-memory flags after recovery.
 const exited=game('recorded-with-legacy-quit')
 profiles.audit.start(exited,now-5000);finish(exited)
 legacy(exited.matchId,[4,5,0,1],true,{patch:i=>i===0?{reason:'途中退出',won:0}:{}})
 const tested=game('recorded-with-legacy-test')
 profiles.audit.start(tested,now-5000);finish(tested)
 legacy(tested.matchId,[4,5,0,1],true,{patch:i=>i===0?{reason:'集計対象外・処刑'}:{}})
 assert.equal(cell(profiles.audit.statistics(now),'recorded',4,2).tables,1)

 const live=game('still-playing')
 profiles.audit.start(live,now-5000)
 live.phase=4;live.auditCoverage='partial'
 profiles.audit.snapshot(live,now-3000)
 profiles.audit.event({id:'review-answer',type:'answer',at:now-2000,matchId:live.matchId,playerId:ids[0],seat:0,phase:4,source:'human',payload:{value:'Aはヒロ',token:'secret-event-token'}})
 profiles.audit.event({id:'review-resume',type:'resume',at:now-1900,matchId:live.matchId,playerId:ids[0],seat:0,phase:4,source:'server',payload:{value:'must-not-leak',restored:true}})
 const liveList=profiles.audit.list({q:live.matchId}).matches[0]
 assert.equal(liveList.coverage,'partial')
 assert.equal(liveList.wolves,null)
 assert.equal(liveList.winner,null)
 assert.equal(profiles.audit.detail(live.matchId),null)
 const visible=profiles.audit.events({matchId:live.matchId}).events
 assert.equal(visible.some(e=>e.type==='answer'),false)
 assert.equal(visible.some(e=>e.payload.value!==undefined),false)
 assert.equal(visible.length,1)
 const encoded=db.prepare('SELECT detail FROM night_audit_matches').all().map(x=>x.detail).join('')+
  db.prepare('SELECT payload FROM night_audit_events').all().map(x=>x.payload).join('')
 assert.doesNotMatch(encoded,/secret-(session-token|profile-key|member-credentials|root-authentication|context-token|event-token)/)
 const baseline=profiles.audit.statistics(now+100),retained=profiles.audit.statistics(now+91*DAY)
 assert.deepEqual(retained.periods.all.cells,baseline.periods.all.cells)
 assert.equal(profiles.audit.detail('recorded-and-legacy').detailExpired,true)
 assert.deepEqual(profiles.audit.detail('recorded-and-legacy').final,[4,5,0,1,2,3])
 assert.equal(profiles.audit.detail('recorded-and-legacy').wolves,2)
 for(const p of Object.values(retained.periods))assert.equal(p.knownTables+p.unknownWolfTables+p.quitTables+p.excludedTestTables+p.unfinishedTables,p.totalTables)
 assert.equal(db.prepare('SELECT count(*) AS n FROM games').get().n,73,'Retention leaves historical game rows intact')
 console.log('Night audit independent review: 891 rule cases; legacy bias/exclusions, deduplication, time bounds, privacy, recovery coverage and retention passed')
}finally{db.close();profiles.close();rmSync(dir,{recursive:true,force:true})}
