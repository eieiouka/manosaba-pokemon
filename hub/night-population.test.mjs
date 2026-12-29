import assert from 'node:assert/strict'
import {mkdtempSync,readFileSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {DatabaseSync} from 'node:sqlite'
import {runInNewContext} from 'node:vm'
import {identity,nightProfiles,openNightProfiles} from './night-profiles.mjs'
import {nightPopulation,oneNight} from './onenight-match.mjs'

const now=Date.UTC(2026,11,26),hour=3600000
const empty=openNightProfiles()
try{
 empty.register('unused','Unused')
 const s=empty.statistics(now)
 assert.equal(s.registeredProfiles,1)
 assert.equal(s.playedProfiles,0)
 assert.equal(s.firstRecordedAt,null)
 assert.equal(s.lastRecordedAt,null)
 assert.equal(s.windows['1h'].activeProfiles,0)
 assert.equal(s.windows['1h'].allRecorded.tableHitRate,null)
 assert.equal(s.windows['1h'].allRecorded.playerHitRate,null)
 assert.equal(s.windows['1h'].allRecorded.meanOtherHumans,null)
 assert.throws(()=>empty.statistics(NaN))
}finally{empty.close()}

const dir=mkdtempSync(join(tmpdir(),'night-population-'))
const profiles=openNightProfiles(dir)
let raw
try{
 for(let i=0;i<12;i++)profiles.register('profile-'+i,'User'+i)
 raw=new DatabaseSync(join(dir,'night-stats.sqlite'))
 const insert=raw.prepare('INSERT INTO games VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?)')
 const row=(match,player,ended,humans,reason='処刑')=>insert.run(match,'profile-'+player,ended,0,0,0,1,reason,0,10,humans,'[1,2,3,0]',1,0)
 row('solo',0,now-hour/3,1)
 row('pair',0,now-hour/6,2)
 row('pair',1,now-hour/6,2)
 row('triple',0,now-4*hour,3,'途中退出')
 row('triple',2,now-2*hour,3)
 row('triple',3,now-2*hour,3)
 for(let i=4;i<8;i++)row('quad-at-boundary',i,now-24*hour,4)
 // Only one participant has a row so far. Weight by the two starting human
 // seats, not by the number of saved player rows.
 row('quit-only',8,now-hour/2,2,'途中退出')
 row('one-hour-boundary',2,now-hour,1)
 row('old',11,now-8*24*hour,1)
 // A test marker before the 1/6 h windows excludes the entire table, including
 // ordinary participants whose later rows would otherwise enter those windows.
 row('mixed-test',9,now-10*hour,3,'集計対象外・途中退出')
 row('mixed-test',10,now-hour/12,3)
 row('mixed-test',0,now-hour/12,3)
 row('unknown-humans',10,now-hour/4,null)
 row('inconsistent-humans',5,now-7*hour,2)
 row('inconsistent-humans',6,now-7*hour,3)
 row('future',9,now+1,1)
 const before=raw.prepare('SELECT * FROM games ORDER BY match,player').all()
 const s=profiles.statistics(now)
 assert.equal(s.asOf,now)
 assert.equal(s.registeredProfiles,12)
 assert.equal(s.playedProfiles,11)
 assert.equal(s.firstRecordedAt,now-8*24*hour)
 assert.equal(s.lastRecordedAt,now-hour/6)
 assert.equal(s.lifetime.activeProfiles,11)
 assert.equal(s.lifetime.excludedTestTables,1)
 assert.deepEqual(s.lifetime.allRecorded.humansPerTable,{1:3,2:2,3:1,4:1})
 assert.equal(s.lifetime.allRecorded.tables,9)
 assert.equal(s.lifetime.allRecorded.validHumanCountTables,7)
 assert.equal(s.lifetime.allRecorded.unknownHumanCountTables,2)
 assert.equal(s.lifetime.allRecorded.humanSeats,14)
 assert.equal(s.lifetime.allRecorded.tableHitRate,4/7)
 assert.equal(s.lifetime.allRecorded.playerHitRate,11/14)
 assert.equal(s.lifetime.allRecorded.meanOtherHumans,22/14)
 assert.equal(s.lifetime.completed.tables,8)
 assert.equal(s.lifetime.completed.validHumanCountTables,6)
 assert.equal(s.lifetime.completed.playerHitRate,9/12)
 assert.deepEqual(s.lifetime.quitOnly.humansPerTable,{1:0,2:1,3:0,4:0})
 assert.equal(s.lifetime.quitOnly.humanSeats,2)
 assert.equal(s.lifetime.quitOnly.playerHitRate,1)
 const h=s.windows['1h']
 assert.equal(h.from,now-hour)
 assert.equal(h.to,now)
 assert.equal(h.activeProfiles,5)
 assert.equal(h.excludedTestTables,1)
 assert.deepEqual(h.allRecorded.humansPerTable,{1:2,2:2,3:0,4:0})
 assert.equal(h.allRecorded.tables,5)
 assert.equal(h.allRecorded.validHumanCountTables,4)
 assert.equal(h.allRecorded.unknownHumanCountTables,1)
 assert.equal(h.allRecorded.tableHitRate,1/2)
 assert.equal(h.allRecorded.playerHitRate,2/3)
 assert.equal(h.completed.tableHitRate,1/3)
 assert.equal(h.completed.playerHitRate,1/2)
 assert.equal(h.quitOnly.tables,1)
 assert.equal(s.windows['6h'].activeProfiles,6)
 assert.equal(s.windows['6h'].allRecorded.validHumanCountTables,5)
 assert.equal(s.windows['6h'].allRecorded.playerHitRate,7/9)
 assert.equal(s.windows['24h'].activeProfiles,10)
 assert.deepEqual(s.windows['24h'].allRecorded.humansPerTable,{1:2,2:2,3:1,4:1})
 assert.equal(s.windows['24h'].allRecorded.tables,8)
 assert.equal(s.windows['24h'].allRecorded.playerHitRate,11/13)
 assert.equal(s.windows['7d'].activeProfiles,10)
 assert.equal(s.windows['7d'].allRecorded.tables,8)
 assert.deepEqual(raw.prepare('SELECT * FROM games ORDER BY match,player').all(),before)
 for(let i=0;i<12;i++)assert.equal(profiles.get('profile-'+i).points,0)
 const encoded=JSON.stringify(s)
 assert.doesNotMatch(encoded,/profile-\d|User\d|"player"|"match"|"nickname"|"token"/)
 console.log('Night population: table deduplication, human-seat weights, exits, time boundaries, test exclusion and anonymous read-only output passed')
}finally{raw?.close();profiles.close();rmSync(dir,{recursive:true,force:true})}

// Exercise the actual collector with overlapping restored/device sessions that
// the normal join API prevents creating. Keep its private maps out of the API.
const source=readFileSync(new URL('./onenight-match.mjs',import.meta.url),'utf8')
const collector=source.slice(source.indexOf('export function nightPopulation('),source.indexOf('export function enableNightResume(')).replace('export ','')
const activity=source.match(/function activeSession\(s,now\)\{[\s\S]*?\n\}/)[0]
function populationFixture(players,titles,aliases=new Map()){
 const sessions=new Map(players.map((p,i)=>['session-'+i,p]))
 const titlePresence=new Map(titles.map((p,i)=>['device-'+i,p]))
 const read=runInNewContext(collector+'\n'+activity+'\nnightPopulation',{
  sessions,titlePresence,titlePresenceMs:25000,
  nightProfiles:{resolve:pid=>aliases.get(pid)??pid}
 })
 const before=structuredClone({sessions,titlePresence})
 return at=>{
  const result=JSON.parse(JSON.stringify(read(at)))
  assert.deepEqual({sessions,titlePresence},before,'Population reads must not prune or mutate state')
  assert.equal(result.total,result.waiting+result.playing+result.viewingResult+result.title)
  assert.doesNotMatch(JSON.stringify(result),/pid|nickname|token|device-/)
  return result
 }
}
const tick=100000,playing={phase:4,people:[{},null,null,null]},finished={phase:8},aiOnly={phase:3,people:[null,null,null,null]}
const aliases=new Map([['a-device','a'],['d-device','d']])
const players=[
 {pid:'a',last:tick,game:finished},
 {pid:'a',last:tick},
 {pid:'a-device',last:tick,game:playing},
 {pid:'a',last:tick,game:playing},
 {pid:'b',last:tick,game:finished},
 {pid:'b',last:tick},
 {pid:'c',last:tick,game:finished},
 {pid:null,last:tick,game:aiOnly},
 {last:tick,game:aiOnly}
]
const titles=['a','a-device','b','c','d','d-device'].map(pid=>({pid,last:tick}))
const combined={waiting:1,playing:1,viewingResult:1,title:1,total:4,tables:1}
assert.deepEqual(populationFixture(players,titles,aliases)(tick),combined)
assert.deepEqual(populationFixture(players.toReversed(),titles.toReversed(),aliases)(tick),combined)

// All TTL boundaries are inclusive. Neither expired humans nor invalid/AI
// entries count, and an expired playing session cannot mask a live title visit.
const boundaries=populationFixture([
 {pid:'queue-boundary',last:tick-30000},
 {pid:'playing-boundary',last:tick-90000,game:playing},
 {pid:'result-boundary',last:tick-90000,game:finished},
 {pid:'old-queue',last:tick-30001},
 {pid:'old-playing',last:tick-90001,game:playing},
 {pid:'old-result',last:tick-90001,game:finished},
 {pid:'invalid',last:NaN,game:playing}
],[
 {pid:'title-boundary',last:tick-25000},
 {pid:'old-title',last:tick-25001},
 {pid:'invalid-title',last:NaN},
 {pid:null,last:tick}
])
assert.deepEqual(boundaries(tick),combined)
assert.deepEqual(boundaries(tick+1),{waiting:0,playing:0,viewingResult:0,title:0,total:0,tables:0})
assert.deepEqual(populationFixture([{pid:'returning',last:tick-90001,game:playing}],[{pid:'returning',last:tick}])(tick),
 {waiting:0,playing:0,viewingResult:0,title:1,total:1,tables:0})

// Use the real endpoint and profile linking to verify that title visits reach
// the collector, a lone human stays queued while a pair can start, and
// a linked title device is not counted again beside its owner's match.
const realNow=Date.now,profileKey='d'.repeat(64),pid=identity(profileKey),token='d'.repeat(48)
let liveNow=realNow(),deviceKey
async function liveRequest(op,key=profileKey,extra={}){
 const req={method:'POST',headers:{'content-type':'application/json'},async *[Symbol.asyncIterator](){
  yield JSON.stringify({op,profileKey:key,token,...extra})
 }}
 let data
 await oneNight(req,{writeHead(status){assert.equal(status,200,op);return this},end(body){data=JSON.parse(body)}})
 return data
}
try{
 Date.now=()=>liveNow
 assert.ok(!nightProfiles.register(pid,'pop-owner').error)
 const {code}=nightProfiles.pairing('issueCode',pid)
 ;({deviceKey}=nightProfiles.pairing('useCode',identity('e'.repeat(64)),code))
 assert.equal(typeof deviceKey,'string')
 await liveRequest('presence',profileKey,{atTitle:true})
 await liveRequest('presence',deviceKey,{atTitle:true})
 assert.deepEqual(nightPopulation(liveNow),{waiting:0,playing:0,viewingResult:0,title:1,total:1,tables:0})
 assert.equal((await liveRequest('join')).phase,-1)
 assert.deepEqual(nightPopulation(liveNow),{waiting:1,playing:0,viewingResult:0,title:0,total:1,tables:0})
 const began=liveNow
 while(liveNow-began<80000){
  liveNow+=1000
  const waiting=await liveRequest('poll')
  assert.equal(waiting.phase,-1)
  assert.ok([1,2,3].includes(waiting.waiting))
  // Display-only CPU reservations must never inflate the real population.
  assert.deepEqual(nightPopulation(liveNow),{waiting:1,playing:0,viewingResult:0,title:0,total:1,tables:0})
 }
 assert.equal((await liveRequest('poll')).phase,-1)
 const secondKey='f'.repeat(64),secondToken='f'.repeat(48)
 assert.ok(!nightProfiles.register(identity(secondKey),'pop-second').error)
 assert.equal((await liveRequest('join',secondKey,{token:secondToken})).phase,-1)
 liveNow+=20000
 assert.equal((await liveRequest('poll')).phase,0)
 assert.equal((await liveRequest('poll',secondKey,{token:secondToken})).phase,0)
 await liveRequest('presence',deviceKey,{atTitle:true})
 assert.deepEqual(nightPopulation(liveNow),{waiting:0,playing:2,viewingResult:0,title:0,total:2,tables:1})
 await liveRequest('leave')
 await liveRequest('leave',secondKey,{token:secondToken})
 assert.deepEqual(nightPopulation(liveNow),{waiting:0,playing:0,viewingResult:0,title:1,total:1,tables:0})
 liveNow+=25001
 assert.deepEqual(nightPopulation(liveNow),{waiting:0,playing:0,viewingResult:0,title:0,total:0,tables:0})
 await liveRequest('presence',deviceKey,{atTitle:false})
}finally{Date.now=realNow}
console.log('Night live population: title/session TTLs, canonical device deduplication, state priority, human-only CPU tables and read-only counts passed')
