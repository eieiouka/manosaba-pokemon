import assert from 'node:assert/strict'
import {mkdtempSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {openNightProfiles,identity,rank} from './night-profiles.mjs'
assert.deepEqual([-20,0,99,100,900,999,1000,1100,1900,2000].map(rank),
 ['10級','10級','10級','9級','1級','1級','初段','二段','十段','11段'])
const dir=mkdtempSync(tmpdir()+'/night-test-')
let db=openNightProfiles(dir)
try{
 const id=identity('a'.repeat(64)),other=identity('b'.repeat(64))
 assert.equal(identity('invalid'),null)
 assert.ok(db.register(id,'  ').error)
 assert.equal(db.register(id,'Test').profile.points,0)
 assert.ok(db.register(other,'ＴＥＳＴ').error)
 db.register(other,'Another')
 const first=[0,1,4,2,3,5]
 function game(n,win,p=id){
  return {matchId:String(n),members:[{id:p},null,null,null],first,final:first,history:{7:win?[2,1,1,3]:[1,3,3,2]}}
 }
 assert.equal(db.ranking(0).total,0)
 for(const [i,value] of [10,22,34,46,58,73,88,103,118,133,153,173].entries()){
  const g=game(i,true)
  db.settle(g)
  db.settle(g)
  const s=db.score(g.matchId,id)
  assert.equal(s.after,value)
  assert.equal(s.promoted,i===7)
  assert.equal(s.bonus,i===0?0:i<5?2:i<10?5:10)
 }
 for(let n=12;n<24;n++)db.settle(game(n,false))
 db.close()
 db=openNightProfiles(dir)
 const p=db.register(id,'Renamed').profile
 assert.deepEqual([p.points,p.rank,p.rate,p.recent,p.sample,p.streak],[100,'9級',50,40,20,0])
 const quit=game(24,true,other)
 db.settle({...quit,final:null,history:[]},0)
 db.settle(quit)
 assert.equal(db.get(other).points,-10)
 assert.equal(db.admin('another',0).records[0].reason,'途中退出')
 assert.equal(db.admin('renamed',0).rows,24)
 assert.deepEqual(db.ranking(0).players[0],{position:1,nickname:'Renamed',points:100,recent:40,sample:20})
 db.settle(game(25,true))
 assert.equal(db.get(id).points,110)
 const a=identity('c'.repeat(64)),b=identity('d'.repeat(64))
 db.register(a,'ナノちゃんテスト')
 db.register(b,'計画性のないナノカちゃん')
 assert.equal(db.markTestPlayers([{id:a},{id},null,null]),false)
 assert.equal(db.markTestPlayers([{id},{id:b},null,null]),false)
 const table=game('test-table',true,a)
 table.members=[{id:a},{id:b},{id},null]
 assert.equal(db.markTestPlayers(table.members),true)
 db.register(a,'ナノちゃんテスト2')
 assert.equal(db.markTestPlayers([{id:a},{id:b}]),false)
 const beforeTest=db.admin('',0)
 db.settle({...table,history:[],final:null},1)
 db.settle(table)
 db.settle(table)
 assert.equal(db.admin('',0).rows,beforeTest.rows+3)
 for(const player of [a,b]){
  assert.deepEqual(db.score(table.matchId,player),{excluded:true})
  assert.equal(db.get(player).sample,0)
  assert.equal(db.get(player).points,0)
 }
 assert.equal(db.score(table.matchId,id).delta,-10)
 assert.equal(db.get(id).losses,13)
 db.settle(game('regular',true,b))
 assert.equal(db.get(b).points,10)
 assert.equal(db.get(b).recent,100)
 assert.equal(db.get(b).sample,1)
 const issue=()=>db.pairing('issueCode',id).code
 const expired=issue()
 assert.ok(db.pairing('issueCode',null).error)
 assert.ok(db.pairing('issueCode',identity('9'.repeat(64))).error)
 const now=Date.now
 try{
  const t=now()
  Date.now=()=>t+600001
  assert.ok(db.pairing('useCode',other,expired).error)
 }finally{Date.now=now}
 const oldCode=issue(),code=issue()
 assert.ok(db.pairing('checkCode',other,oldCode).error)
 assert.ok(db.pairing('useCode',id,code).error)
 const preview=db.pairing('checkCode',other,code.toLowerCase())
 assert.deepEqual(Object.keys(preview).sort(),['nickname','points','rank'])
 assert.equal(preview.nickname,db.get(id).nickname)
 const phone=identity(db.pairing('useCode',other,code.match(/.{4}/g).join('-')).deviceKey)
 assert.ok(phone&&phone!==id)
 assert.ok(db.pairing('useCode',other,code).error)
 assert.equal(db.resolve(phone),id)
 assert.equal(db.resolve(other),other)
 assert.ok(db.pairing('issueCode',phone).error)
 assert.ok(db.pairing('unlinkAll',phone).error)
 const cancelled=issue()
 db.pairing('cancelCode',id)
 assert.ok(db.pairing('useCode',other,cancelled).error)
 db.close()
 db=openNightProfiles(dir)
 assert.equal(db.resolve(phone),id)
 const prior=db.get(id).wins
 db.settle(game('mobile',true,db.resolve(phone)))
 assert.equal(db.get(id).wins,prior+1)
 db.register(db.resolve(phone),'Phone')
 assert.equal(db.get(id).nickname,'Phone')
 const second=identity(db.pairing('useCode',other,issue()).deviceKey)
 db.pairing('unlinkDevice',second)
 assert.equal(db.resolve(second),second)
 assert.equal(db.resolve(phone),id)
 db.pairing('unlinkAll',id)
 assert.equal(db.resolve(phone),phone)
 assert.equal(db.get(id).wins,prior+1)
 console.log('Night profile checks passed')
}finally{db.close();rmSync(dir,{recursive:true,force:true})}
