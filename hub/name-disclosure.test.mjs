import assert from 'node:assert/strict'
import {mkdtempSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {DatabaseSync} from 'node:sqlite'
import {openNightProfiles,nightProfiles,identity} from './night-profiles.mjs'
import {createGame,advance,view,oneNight} from './onenight-match.mjs'

// Existing accounts must remain private when the column is first introduced.
const dir=mkdtempSync(join(tmpdir(),'night-disclosure-'))
let profiles
try{
 const old=new DatabaseSync(join(dir,'night-stats.sqlite'))
 old.exec(`CREATE TABLE users(id TEXT PRIMARY KEY,nickname TEXT NOT NULL,normalized TEXT UNIQUE NOT NULL,
 points INTEGER NOT NULL,wins INTEGER DEFAULT 0,losses INTEGER DEFAULT 0,streak INTEGER DEFAULT 0);
 INSERT INTO users VALUES('legacy','Legacy','legacy',123,7,3,2)`)
 old.close()
 profiles=openNightProfiles(dir)
 assert.equal(profiles.get('legacy').revealName,false)
 assert.equal(profiles.publicResult('legacy'),null)
 assert.deepEqual([profiles.get('legacy').points,profiles.get('legacy').wins],[123,7])
 assert.equal(profiles.register('legacy','Legacy',true).profile.revealName,true)
 profiles.close()
 profiles=openNightProfiles(dir)
 assert.deepEqual(profiles.publicResult('legacy'),{nickname:'Legacy',points:123})
 // An old client that only renames the account does not silently alter consent.
 profiles.register('legacy','Renamed')
 assert.deepEqual(profiles.publicResult('legacy'),{nickname:'Renamed',points:123})
 const beforeSetting=profiles.get('legacy')
 assert.deepEqual(profiles.setRevealName('legacy',false).profile,{...beforeSetting,revealName:false})
 assert.deepEqual(profiles.setRevealName('legacy',true).profile,beforeSetting)
 assert.ok(profiles.setRevealName('missing',true).error)
 assert.equal(profiles.get('missing'),null)
 for(const invalid of [undefined,'true','false',1,0,null,{}]){
  assert.ok(profiles.setRevealName('legacy',invalid).error)
  assert.deepEqual(profiles.get('legacy'),beforeSetting)
 }
 for(const invalid of ['true','false',1,0,null,{}]){
  assert.ok(profiles.register('legacy','Wrong',invalid).error)
  assert.deepEqual(profiles.publicResult('legacy'),{nickname:'Renamed',points:123})
 }
 profiles.setRevealName('legacy',false)
 profiles.register('new','New')
 assert.equal(profiles.get('new').revealName,false)
 profiles.close()
 profiles=openNightProfiles(dir)
 assert.equal(profiles.publicResult('legacy'),null)
 assert.equal(profiles.publicResult('new'),null)
 assert.equal(profiles.publicResult(null),null)
 assert.equal(profiles.publicResult('missing'),null)
}finally{profiles?.close();rmSync(dir,{recursive:true,force:true})}

// Exercise the real profile endpoint, including a linked second device.
async function request(profileKey,op,extra={},expected=200){
 const req={method:'POST',headers:{'content-type':'application/json'},
  async *[Symbol.asyncIterator](){yield JSON.stringify({profileKey,op,...extra})}}
 let data
 await oneNight(req,{writeHead(status){assert.equal(status,expected);return this},end(body){data=JSON.parse(body)}})
 return data
}
const key='e'.repeat(64),hiddenKey='f'.repeat(64),thirdKey='c'.repeat(64)
const id=identity(key),hidden=identity(hiddenKey),third=identity(thirdKey)
await request('invalid','revealName',{revealName:true},400)
await request(key,'revealName',{revealName:true},400)
assert.equal((await request(key,'profile')).profile,null)
assert.equal((await request(key,'register',{nickname:'<Ema&>',revealName:true})).profile.revealName,true)
assert.equal((await request(hiddenKey,'register',{nickname:'Hidden'})).profile.revealName,false)
await request(thirdKey,'register',{nickname:'Coco',revealName:true})
await request(key,'register',{nickname:'Invalid',revealName:'false'},400)
assert.equal((await request(key,'profile')).profile.nickname,'<Ema&>')
const code=(await request(key,'issueCode')).code
const device=(await request(hiddenKey,'useCode',{code})).deviceKey
assert.equal((await request(device,'profile')).profile.revealName,true)
const profileBeforeSetting=(await request(key,'profile')).profile
for(const invalid of [undefined,'false',1,null,{}])await request(device,'revealName',{revealName:invalid},400)
assert.deepEqual((await request(key,'profile')).profile,profileBeforeSetting)
assert.deepEqual((await request(device,'revealName',{nickname:'Must not rename',revealName:false})).profile,{...profileBeforeSetting,revealName:false})
assert.equal((await request(key,'profile')).profile.revealName,false)
await request(device,'register',{nickname:'<Ema&>'})
assert.equal((await request(key,'profile')).profile.revealName,false)
assert.deepEqual((await request(device,'revealName',{revealName:true})).profile,profileBeforeSetting)

// Result names follow each viewer's local seat order. Anonymous users and
// unoccupied/backfilled seats have exactly the same public representation.
const game=createGame([{}, {}, null, {}],0)
game.members=[{id},{id:hidden},null,{id:third}]
game.matchId='disclosure-result'
while(game.phase<8)advance(game,game.end)
nightProfiles.settle(game)
const names=['<Ema&>',null,null,'Coco']
const points=[nightProfiles.score(game.matchId,id).after,null,null,nightProfiles.score(game.matchId,third).after]
for(let viewer=0;viewer<4;viewer++){
 for(const phase of [0,1,2,3,4,5,5.5,6,7]){
  const state=view({...game,phase},viewer,game.end)
  assert.equal(Object.hasOwn(state,'resultNames'),false)
  assert.equal(Object.hasOwn(state,'resultPoints'),false)
  const json=JSON.stringify(state)
  for(const name of ['<Ema&>','Hidden','Coco'])assert.equal(json.includes(name),false)
  assert.equal(Object.hasOwn(state,'members'),false)
  assert.equal(Object.hasOwn(state,'people'),false)
 }
 const state=view(game,viewer,game.end)
 assert.deepEqual(state.resultNames,names.slice(viewer).concat(names.slice(0,viewer)))
 assert.deepEqual(state.resultPoints,points.slice(viewer).concat(points.slice(0,viewer)))
 assert.equal(JSON.stringify(state).includes('Hidden'),false)
 assert.equal(Object.hasOwn(state,'revealName'),false)
 assert.equal(Object.hasOwn(state,'members'),false)
}
// Leaving does not turn the recorded participant into an unrelated identity.
game.people[0]=null
assert.equal(view(game,0,game.end).resultNames[0],'<Ema&>')
// A later game must not change the points shown for this finished game.
const next={matchId:'disclosure-later',members:[{id},null,null,null],first:[0,1,4,2,3,5],final:[0,1,4,2,3,5],history:{7:[2,1,1,3]}}
nightProfiles.settle(next)
assert.ok(nightProfiles.get(id).points>points[0])
assert.equal(view(game,0,game.end).resultPoints[0],points[0])
nightProfiles.register(id,'<Ema&>',false)
assert.deepEqual(view(game,0,game.end).resultNames,[null,null,null,'Coco'])
assert.deepEqual(view(game,0,game.end).resultPoints,[null,null,null,points[3]])
assert.deepEqual(view({...game,members:undefined},0,game.end).resultNames,[null,null,null,null])
assert.deepEqual(view({...game,members:undefined},0,game.end).resultPoints,[null,null,null,null])
console.log('Name disclosure: migration, isolated autosave, validation, linked devices, phase boundary and four-seat rotation passed')
