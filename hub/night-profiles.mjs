import {DatabaseSync} from 'node:sqlite'
import {createHash,randomBytes,randomInt} from 'node:crypto'
import {join} from 'node:path'
import {createNightAudit} from './night-audit.mjs'
export function rank(points){
 const level=Math.max(0,Math.floor(points/100))
 if(level<10)return (10-level)+'級'
 const n=level-9
 return ['','初段','二段','三段','四段','五段','六段','七段','八段','九段','十段'][n]??n+'段'
}
const canonical=s=>s.normalize('NFKC').toLowerCase().replace(/\s+/gu,' ')
export function identity(key){
 if(typeof key!=='string'||!/^[a-f0-9]{64}$/.test(key))return null
 return createHash('sha256').update(key).digest('hex')
}
function profile(p){
 if(!p)return null
 const {nickname,points,wins,losses,streak}=p
 return {nickname,points,wins,losses,streak,revealName:p.reveal_name===1,rank:rank(points),next:Math.max(100,(1+Math.floor(points/100))*100),rate:wins+losses?Math.round(wins*1000/(wins+losses))/10:null}
}
export function openNightProfiles(dir){
 const db=new DatabaseSync(dir?join(dir,'night-stats.sqlite'):':memory:')
 db.exec(`PRAGMA journal_mode=WAL;
 CREATE TABLE IF NOT EXISTS users(id TEXT PRIMARY KEY,nickname TEXT NOT NULL,normalized TEXT UNIQUE NOT NULL,
 points INTEGER NOT NULL,wins INTEGER DEFAULT 0,losses INTEGER DEFAULT 0,streak INTEGER DEFAULT 0,
 reveal_name INTEGER NOT NULL DEFAULT 0 CHECK(reveal_name IN(0,1)));
 CREATE TABLE IF NOT EXISTS devices(digest TEXT PRIMARY KEY,player TEXT NOT NULL REFERENCES users(id));
 CREATE INDEX IF NOT EXISTS linked ON devices(player);
 CREATE TABLE IF NOT EXISTS games(match TEXT,player TEXT,ended INTEGER,seat INTEGER,initial INTEGER,final INTEGER,
 won INTEGER,reason TEXT,before INTEGER,after INTEGER,humans INTEGER,votes TEXT,streak INTEGER,bonus INTEGER,PRIMARY KEY(match,player));
 CREATE INDEX IF NOT EXISTS recent ON games(ended DESC);
 CREATE INDEX IF NOT EXISTS history ON games(player,ended DESC)`)
 if(!db.prepare('PRAGMA table_info(users)').all().some(column=>column.name==='reveal_name')){
  db.exec('ALTER TABLE users ADD COLUMN reveal_name INTEGER NOT NULL DEFAULT 0 CHECK(reveal_name IN(0,1))')
 }
 // Normalize every existing negative balance once the persistent DB opens.
 // Keep past result rows and win/loss statistics intact.
 db.exec('UPDATE users SET points=0 WHERE points<0')
 db.exec('CREATE INDEX IF NOT EXISTS scores ON users(points DESC,normalized)')
 const audit=createNightAudit(db)
 const find=db.prepare('SELECT * FROM users WHERE id=?')
 const linked=db.prepare('SELECT player FROM devices WHERE digest=?')
 const linkDevice=db.prepare('INSERT INTO devices(digest,player) VALUES(?,?)')
 const pending=new Map()
 const alphabet='23456789ABCDEFGHJKLMNPQRSTUVWXYZ'
 function resolve(digest){
  return digest?(linked.get(digest)?.player??digest):null
 }
 function pairing(op,digest,input){
  const now=Date.now(),id=resolve(digest)
  if(!id)return {error:'プロフィールを確認できません。'}
  for(const [key,v] of pending)if(v.expires<=now)pending.delete(key)
  const error='コードが違うか、有効期限が切れています。'
  if(op==='unlinkDevice'){
   if(digest!==id)db.prepare('DELETE FROM devices WHERE digest=?').run(digest)
   return {ok:true}
  }
  if(op==='issueCode'||op==='cancelCode'||op==='unlinkAll'){
   if(!find.get(id))return {error:'先に名前を保存してください。'}
   if(id!==digest)return {error:'登録した端末から操作してください。'}
   for(const [key,v] of pending)if(v.id===id)pending.delete(key)
   if(op==='cancelCode')return {ok:true}
   if(op==='unlinkAll'){
    db.prepare('DELETE FROM devices WHERE player=?').run(id)
    return {ok:true}
   }
   if(pending.size>=1000)return {error:'しばらくしてからお試しください。'}
   let code
   do{code=Array.from({length:12},()=>alphabet[randomInt(alphabet.length)]).join('')}while(pending.has(code))
   pending.set(code,{id,expires:now+600000})
   return {code}
  }
  if(typeof input!=='string')return {error}
  const code=input.normalize('NFKC').replace(/[\s-]/g,'').toUpperCase()
  const entry=pending.get(code)
  if(!entry)return {error}
  if(entry.id===id)return {error:'すでに同じプロフィールです。'}
  const owner=find.get(entry.id)
  if(op==='checkCode')return {nickname:owner.nickname,rank:rank(owner.points),points:owner.points}
  if(op!=='useCode')return {error}
  const deviceKey=randomBytes(32).toString('hex')
  linkDevice.run(identity(deviceKey),entry.id)
  pending.delete(code)
  return {deviceKey}
 }
 const recent=db.prepare("SELECT count(*) AS n,sum(won) AS w FROM (SELECT won FROM games WHERE player=? AND reason NOT LIKE '集計対象外%' ORDER BY ended DESC,rowid DESC LIMIT 20)")
 function summary(p){
  if(!p)return null
  const {n,w}=recent.get(p.id)
  return {...profile(p),recent:n?Math.round(1000*w/n)/10:null,sample:n}
 }
 function ranking(offset){
  const total=db.prepare('SELECT count(*) AS n FROM users WHERE wins+losses>0').get().n
  const players=db.prepare('SELECT *,rank() OVER(ORDER BY points DESC) AS position FROM users WHERE wins+losses>0 ORDER BY points DESC,normalized LIMIT 30 OFFSET ?').all(offset)
  return {total,offset,players:players.map(p=>{
   const {nickname,points,rate,recent,sample}=summary(p)
   return {position:p.position,nickname,points,rate,recent,sample}
  })}
 }
 const result=db.prepare('SELECT * FROM games WHERE match=? AND player=?')
 const add=db.prepare('INSERT INTO games VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?)')
 const update=db.prepare('UPDATE users SET points=?,wins=wins+?,losses=losses+?,streak=? WHERE id=?')
 function register(id,value,revealName){
  if(revealName!==undefined&&typeof revealName!=='boolean')return {error:'公開設定を確認してください。'}
  if(typeof value!=='string'||/[\p{Cc}\p{Cf}\p{Cs}\p{Zl}\p{Zp}]/u.test(value))return {error:'名前に使用できない文字があります。'}
  const name=value.normalize('NFC').trim()
  if(!name||Array.from(name).length>12||!/[\p{L}\p{N}\p{P}\p{S}]/u.test(name))return {error:'名前を1〜12文字で入力してください。'}
  const key=canonical(name)
  if(db.prepare('SELECT 1 FROM users WHERE normalized=? AND id<>?').get(key,id))return {error:'この名前はすでに使われています。'}
  db.prepare('INSERT INTO users(id,nickname,normalized,points,reveal_name) VALUES(?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET nickname=excluded.nickname,normalized=excluded.normalized,reveal_name=COALESCE(?,users.reveal_name)').run(id,name,key,0,+(revealName===true),revealName===undefined?null:+revealName)
  return {profile:summary(find.get(id))}
 }
 function setRevealName(id,value){
  if(typeof value!=='boolean')return {error:'公開設定を確認してください。'}
  if(!db.prepare('UPDATE users SET reveal_name=? WHERE id=?').run(+value,id).changes)return {error:'先に名前を保存してください。'}
  return {profile:summary(find.get(id))}
 }
 function markTestPlayers(members){
  const names=new Set(members.filter(Boolean).map(p=>find.get(p.id)?.normalized))
  const staff=['ナノちゃんテスト','計画性のないナノカちゃん']
  if(!staff.every(name=>names.has(name)))return false
  for(const p of members)if(p&&staff.includes(find.get(p.id)?.normalized))p.excluded=true
  return true
 }
 function settle(g,quit=null){
  if(!g.members||!g.matchId)return
  if(g.testTable)markTestPlayers(g.members)
  const final=g.final??g.first
  const voters=[0,1,2,3],wolves=voters.filter(i=>final[i]>=4)
  const votes=g.history[7]?.map((j,i)=>(j+i)%4)??[]
  const counts=voters.map(i=>votes.filter(j=>j===i).length)
  const leaders=voters.filter(i=>counts[i]===Math.max(...counts))
  const village=!wolves.length||(leaders.length===1||leaders.length===2&&wolves.length===2)&&leaders.some(i=>wolves.includes(i))
  const reason=quit!==null?'途中退出':!wolves.length?'平和村':leaders.length===4?'処刑なし':leaders.length===2?'両吊り':'処刑'
  db.exec('BEGIN IMMEDIATE')
  try{
   for(const i of voters){
    const p=g.members[i]
    if(!p||quit!==null&&quit!==i||result.get(g.matchId,p.id))continue
    const won=quit===null&&(!wolves.length||village!==wolves.includes(i))
    const user=find.get(p.id),before=user.points,streak=won?user.streak+1:0
    if(p.excluded){
     add.run(g.matchId,p.id,Date.now(),i,g.first[i],g.final?.[i]??null,+won,'集計対象外・'+reason,before,before,g.members.filter(Boolean).length,JSON.stringify(votes),user.streak,0)
     continue
    }
    const bonus=streak>=11?10:streak>=6?5:streak>=2?2:0
    const floor=Math.max(0,Math.floor(before/100)*100)
    const after=won?before+10+bonus:Math.max(floor,before-10)
    add.run(g.matchId,p.id,Date.now(),i,g.first[i],g.final?.[i]??null,+won,reason,before,after,g.members.filter(Boolean).length,JSON.stringify(votes),streak,bonus)
    update.run(after,+won,+!won,streak,p.id)
   }
   db.exec('COMMIT')
  }catch(e){db.exec('ROLLBACK');throw e}
 }
 function statistics(now=Date.now()){
  if(!Number.isSafeInteger(now)||now<0)throw Error('Invalid statistics timestamp')
  // Aggregate every row of a table before applying a lower time bound. A quit
  // or a test-exclusion row may have been recorded before the other players.
  const tableStats=`table_stats AS (
   SELECT match,MAX(ended) AS ended,
    CASE WHEN count(humans)=count(*) AND min(humans)=max(humans)
     AND min(humans) BETWEEN 1 AND 4 AND count(*)<=max(humans)
     THEN max(humans) END AS humans,
    max(CASE WHEN reason LIKE '集計対象外%' THEN 1 ELSE 0 END) AS excluded,
    max(CASE WHEN reason IS NOT NULL AND instr(reason,'途中退出')=0 THEN 1 ELSE 0 END) AS completed
   FROM games GROUP BY match)`
  const durations={'1h':3600000,'6h':21600000,'24h':86400000,'7d':604800000}
  const bounds=Object.values(durations).map(ms=>Math.max(0,now-ms))
  const limits=`limits(label,since) AS (VALUES ('all',0),('1h',?2),('6h',?3),('24h',?4),('7d',?5))`
  const totals=db.prepare(`WITH ${tableStats}
   SELECT (SELECT count(*) FROM users) AS registeredProfiles,count(DISTINCT g.player) AS playedProfiles,
    min(g.ended) AS firstRecordedAt,max(g.ended) AS lastRecordedAt
   FROM games g JOIN table_stats t ON g.match=t.match
   WHERE t.excluded=0 AND t.ended<=? AND g.ended>=0`).get(now)
  const counts=db.prepare(`WITH ${tableStats},${limits}
   SELECT l.label,t.excluded,t.completed,t.humans,count(*) AS n
   FROM limits l JOIN table_stats t ON t.ended>=l.since AND t.ended<=?1
   GROUP BY l.label,t.excluded,t.completed,t.humans`).all(now,...bounds)
  const active=db.prepare(`WITH ${tableStats},${limits}
   SELECT l.label,count(DISTINCT g.player) AS n
   FROM limits l JOIN games g ON g.ended>=l.since AND g.ended<=?1
   JOIN table_stats t ON g.match=t.match
   WHERE t.excluded=0 AND t.ended<=?1 GROUP BY l.label`).all(now,...bounds)
  const emptyTables=()=>({tables:0,validHumanCountTables:0,unknownHumanCountTables:0,
   humansPerTable:{1:0,2:0,3:0,4:0},humanSeats:0,multiplayerTables:0,humanSeatsWithOthers:0,
   tableHitRate:null,playerHitRate:null,meanOtherHumans:null})
  const period=from=>({from,to:now,activeProfiles:0,allRecorded:emptyTables(),completed:emptyTables(),quitOnly:emptyTables(),excludedTestTables:0})
  const lifetime=period(null),windows=Object.fromEntries(Object.entries(durations).map(([label,ms])=>[label,period(Math.max(0,now-ms))]))
  const periods={all:lifetime,...windows}
  const addTables=(bucket,{humans,n})=>{
   bucket.tables+=n
   if(!Number.isInteger(humans)||humans<1||humans>4){bucket.unknownHumanCountTables+=n;return}
   bucket.validHumanCountTables+=n
   bucket.humansPerTable[humans]+=n
   bucket.humanSeats+=humans*n
   if(humans>=2){bucket.multiplayerTables+=n;bucket.humanSeatsWithOthers+=humans*n}
  }
  for(const row of counts){
   const p=periods[row.label]
   if(row.excluded){p.excludedTestTables+=row.n;continue}
   addTables(p.allRecorded,row)
   addTables(row.completed?p.completed:p.quitOnly,row)
  }
  for(const row of active)periods[row.label].activeProfiles=row.n
  for(const p of Object.values(periods))for(const bucket of [p.allRecorded,p.completed,p.quitOnly]){
   bucket.tableHitRate=bucket.validHumanCountTables?bucket.multiplayerTables/bucket.validHumanCountTables:null
   bucket.playerHitRate=bucket.humanSeats?bucket.humanSeatsWithOthers/bucket.humanSeats:null
   bucket.meanOtherHumans=bucket.humanSeats?Object.entries(bucket.humansPerTable).reduce((sum,[h,n])=>sum+Number(h)*(Number(h)-1)*n,0)/bucket.humanSeats:null
  }
  // Counts are profiles, not identified real-world people. quitOnly can include
  // a table still in progress; its last quit record is not a completion time.
  return {asOf:now,timeBasis:'inclusive; tables=max(record ended), activeProfiles=individual record ended',
   ...totals,lifetime,windows}
 }
 function admin(query,offset){
  const q=canonical(query)
  const users=db.prepare('SELECT * FROM users WHERE instr(normalized,?) ORDER BY points DESC,nickname LIMIT 50 OFFSET ?').all(q,offset).map(summary)
  const records=db.prepare(`SELECT games.match AS matchId,games.player AS playerId,nickname,ended,seat,initial,final,won,reason,before,after,humans,votes,games.streak AS streak,bonus FROM games JOIN users ON users.id=games.player
    WHERE instr(normalized,?) ORDER BY ended DESC,games.rowid DESC LIMIT 50 OFFSET ?`).all(q,offset)
  const total=db.prepare('SELECT count(*) AS n FROM users WHERE instr(normalized,?)').get(q).n
  const rows=db.prepare('SELECT count(*) AS n FROM games JOIN users ON users.id=games.player WHERE instr(normalized,?)').get(q).n
  return {users,records,offset,total,rows}
 }
 return {resolve,pairing,register,setRevealName,ranking,markTestPlayers,get:id=>summary(find.get(id)),settle,statistics,admin,audit,close:()=>db.close(),
  publicResult:(id,match)=>{
   const p=id?find.get(id):null
   if(p?.reveal_name!==1)return null
   return {nickname:p.nickname,points:(match?result.get(match,id)?.after:null)??p.points}
  },
  score:(match,id)=>{const row=result.get(match,id);if(row?.reason.startsWith('集計対象外'))return {excluded:true}
   return row?{...summary(find.get(id)),before:row.before,after:row.after,delta:row.after-row.before,bonus:row.bonus,streak:row.streak,promoted:rank(row.after)!==rank(row.before)}:null}}
}
export let nightProfiles=openNightProfiles()
export function useNightDisk(dir){
 const next=openNightProfiles(dir)
 nightProfiles.close()
 nightProfiles=next
}


