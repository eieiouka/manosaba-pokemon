import http from 'node:http';
import {randomUUID,randomInt} from 'node:crypto';
import {pathToFileURL} from 'node:url';
import {roster} from '../src/data.js';
import {normalizeTraining} from '../src/training.js';
import {normalizeTeamLoadouts,configuredMoves} from '../src/build-loadout.js';
import {startSequence,resolveSequence,canUseMove,isTrapped} from '../src/battle.js';

export function normalizeParty(raw){
 const ids=raw?.ids;
 if(!Array.isArray(ids)||ids.length!==6||new Set(ids).size!==6||ids.some(id=>!roster.some(c=>c.id===id)))throw Error('6人の構築を保存してください');
 for(const id of ids){
  const item=raw.loadouts?.[id]?.item;
  if(item!=null&&typeof item!=='string')throw Error('持ち物を確認してください');
 }
 const loadouts=normalizeTeamLoadouts(ids,raw.loadouts??{});
 const builds=Object.fromEntries(ids.map(id=>{
  const c=roster.find(x=>x.id===id),l=loadouts[id];
  return [id,{...normalizeTraining(c,raw.training?.[id]),ability:l.ability,item:l.item,moves:configuredMoves(c,l)}];
 }));
 return {ids:[...ids],builds};
}
const random=()=>randomInt(0,4294967296)/4294967296;
const active=(s,i)=>s.teams[i][s.active[i]];
const reserves=(s,i)=>s.teams[i].map((c,j)=>c.hp>0&&j!==s.active[i]?j:-1).filter(j=>j>=0);
const requiredSides=p=>!p?[0,1]:p.reason==='replacement'?p.sides:[p.side??0];

export function allowedActions(m,i){
 if(!m.state||m.result||m.actions[i])return [];
 const s=m.state,p=s.pendingSwitch;
 if(!requiredSides(p).includes(i))return [];
 const swaps=p||!isTrapped(s,i)?reserves(s,i).map(index=>({kind:'switch',index})):[];
 if(p)return swaps;
 const c=active(s,i);
 return [...swaps,...[-1,...c.moves.map((_,j)=>j)].filter(j=>canUseMove(c,j)).map(index=>({kind:'move',index}))];
}
// Keep this an allowlist. In particular, pendingSwitch.actions can contain an
// opponent's still-unplayed move during a pivot and must never be serialized.
const publicCharacter=c=>({
 id:c.id,name:c.name,short:c.short,types:c.types,color:c.color,hpPercent:Math.ceil(100*c.hp/c.maxHp),
 status:c.status,stages:c.stages,substitute:!!c.subHp,drowsy:!!c.drowsy,taunted:!!c.taunted,
 ability:c.revealedAbility?c.ability:null,item:c.revealedItem??null,
 moves:c.revealedMoves.map(j=>c.moves[j]?.name).filter(Boolean),fainted:!!c.fainted,
 reflect:c.reflect??0,lightScreen:c.lightScreen??0,perishCount:c.perishCount??0,critRank:c.critRank,accuracyStage:c.accuracyStage,evasionStage:c.evasionStage
});
const localize=(log,i)=>log.replaceAll('A：',i===0?'自分の':'相手の').replaceAll('B：',i===1?'自分の':'相手の');
export function view(m,i,serverNow=Date.now()){
 const s=m.state;
 return {
  phase:m.result?'finished':s?'battle':'selection',matchId:m.id,side:i,revision:m.revision,
  preview:m.players.map(p=>p.party.ids),selected:!!m.selections[i],selection:m.selections[i]??[],
  code:m.players[i].code,waiting:!!m.actions[i],serverNow,deadline:m.deadline,result:m.result,allowed:allowedActions(m,i),
  battle:s?{
   turn:s.turn,own:s.teams[i],ownActive:s.active[i],enemy:publicCharacter(active(s,1-i)),
   enemySeen:s.teams[1-i].filter(c=>c.seen).map(publicCharacter),logs:s.logs.slice(-50).map(log=>localize(log,i)),
   psychicTerrain:s.psychicTerrain,gravity:s.gravity,trickRoom:s.trickRoom,stealthRock:s.stealthRock,
   reflect:[0,1].map(j=>active(s,j).reflect??0),lightScreen:[0,1].map(j=>active(s,j).lightScreen??0),pending:!!s.pendingSwitch
  }:null
 };
}
const defaultOrigins=['http://localhost:5173','http://127.0.0.1:5173','https://manosaba-pokemon.vercel.app'];
export function createServer({origins=defaultOrigins,selectionMs=120000,turnMs=90000,disconnectMs=45000,clock=Date.now}={}){
 const sessions=new Map(),matches=new Map();
 // One waiting player per code. The empty key is exclusively the random queue.
 const queue=new Map();
 const remove=p=>{
  if(queue.get(p.code)===p)queue.delete(p.code);
  sessions.delete(p.token);
 };
 const finish=(m,winner,reason)=>{
  if(m.result)return;
  m.result={winner,reason};m.revision++;m.deadline=null;m.finished=clock();
 };
 const match=p=>{
  const waiting=queue.get(p.code);
  if(waiting&&clock()-waiting.last>=disconnectMs)remove(waiting);
  if(!queue.has(p.code)){queue.set(p.code,p);return}
  queue.delete(p.code);
  const m={id:randomUUID(),players:[waiting,p],selections:[null,null],actions:[null,null],
   state:null,result:null,revision:0,deadline:clock()+selectionMs};
  matches.set(m.id,m);waiting.match=m;p.match=m;
 };
 const settle=m=>{
  if(m.result)return;
  const now=clock(),gone=m.players.map(p=>now-p.last>=disconnectMs);
  if(gone.some(Boolean)){finish(m,gone.every(Boolean)?2:gone[0]?1:0,'切断');return}
  if(now<m.deadline)return;
  const missing=m.state?requiredSides(m.state.pendingSwitch).filter(i=>!m.actions[i]):[0,1].filter(i=>!m.selections[i]);
  finish(m,missing.length===1?1-missing[0]:2,'時間切れ');
 };
 const tick=setInterval(()=>{
  const now=clock();
  for(const p of queue.values())if(now-p.last>=disconnectMs)remove(p);
  for(const m of matches.values()){
   settle(m);
   if(m.result&&now-m.finished>600000){matches.delete(m.id);m.players.forEach(remove)}
  }
 },1000);tick.unref();
 const server=http.createServer(async(req,res)=>{
  const origin=req.headers.origin;
  if(origin&&origins.includes(origin))res.setHeader('Access-Control-Allow-Origin',origin);
  res.setHeader('Vary','Origin');res.setHeader('Cache-Control','no-store');
  res.setHeader('Access-Control-Allow-Headers','Content-Type, Authorization');
  res.setHeader('Access-Control-Allow-Methods','GET, POST, OPTIONS');
  const json=(code,data)=>{res.writeHead(code,{'Content-Type':'application/json; charset=utf-8'});res.end(JSON.stringify(data))};
  if(origin&&!origins.includes(origin))return json(403,{error:'許可されていない接続元'});
  if(req.method==='OPTIONS'){res.writeHead(204);return res.end()}
  const path=req.url.split('?')[0];
  if(path==='/health'&&req.method==='GET')return json(200,{ok:true,codes:true,version:2,features:['room-code','expanded-moves']});
  try{
   let body={};
   if(req.method==='POST'){
    const chunks=[];let length=0;
    for await(const chunk of req){
     length+=chunk.length;
     if(length>20000)return json(413,{error:'データが大きすぎます'});
     chunks.push(chunk);
    }
    body=JSON.parse(Buffer.concat(chunks).toString('utf8')||'{}');
    if(!body||typeof body!=='object'||Array.isArray(body))return json(400,{error:'不正なデータです'});
   }
   if(path==='/queue'&&req.method==='POST'){
    if(sessions.size>=1000)return json(503,{error:'混雑しています'});
    const rawCode=body.code??'';
    if(typeof rawCode!=='string'||(rawCode!==''&&!/^[a-zA-Z0-9]{4,8}$/.test(rawCode)))return json(400,{error:'合言葉は半角英数字4〜8文字で入力してください'});
    let party;
    try{party=normalizeParty(body.party)}catch{return json(400,{error:'6人の構築と持ち物を確認してください'})}
    const p={token:randomUUID(),party,code:rawCode.toUpperCase(),last:clock(),match:null};
    sessions.set(p.token,p);match(p);return json(200,{token:p.token,code:p.code,serverNow:clock()});
   }
   const token=req.headers.authorization?.replace(/^Bearer /,'');
   const p=sessions.get(token);
   if(p&&!p.match&&clock()-p.last>=disconnectMs)remove(p);
   if(!sessions.has(token))return json(401,{error:'接続が切れました'});
   const m=p.match,i=m?.players.indexOf(p);
   // Decide expiry before accepting a late heartbeat, move or resignation.
   if(m)settle(m);
   p.last=clock();
   if(path==='/leave'&&req.method==='POST'){
    if(m)finish(m,1-i,'降参');
    remove(p);return json(200,{ok:true});
   }
   if(path==='/state'&&req.method==='GET'){
    if(!m)return json(200,{phase:'queue',waiting:1,code:p.code,serverNow:clock()});
    return json(200,view(m,i,clock()));
   }
   if(!m)return json(409,{error:'まだマッチしていません'});
   if(m.result||body.revision!==m.revision)return json(409,{error:'対戦状態が更新されました'});
   if(path==='/select'&&req.method==='POST'&&!m.state&&!m.selections[i]){
    const ids=body.ids;
    if(!Array.isArray(ids)||ids.length!==3||new Set(ids).size!==3||ids.some(id=>!p.party.ids.includes(id)))return json(400,{error:'3人を選択してください'});
    m.selections[i]=[...ids];
    if(m.selections.every(Boolean)){
     m.state=startSequence(m.selections[0],m.selections[1],m.players.map(p=>p.party.ids),{playerBuilds:m.players[0].party.builds,cpuBuilds:m.players[1].party.builds,pvp:true}).at(-1).state;
     m.revision++;m.deadline=clock()+turnMs;
    }
    return json(200,view(m,i,clock()));
   }
   if(path==='/action'&&req.method==='POST'&&m.state){
    const action=allowedActions(m,i).find(a=>a.kind===body.action?.kind&&a.index===body.action?.index);
    if(!action)return json(400,{error:'選択できない行動です'});
    m.actions[i]=action;
    const sides=requiredSides(m.state.pendingSwitch);
    if(sides.every(j=>m.actions[j])){
     const options={pvp:true,opponentAction:m.actions[1],replacements:Object.fromEntries(sides.map(j=>[j,m.actions[j].index]))};
     const steps=resolveSequence(m.state,m.actions[sides[0]],random,options);
     if(!steps.length){m.actions=[null,null];m.revision++;return json(409,{error:'行動を処理できませんでした'})}
     m.state=steps.at(-1).state;m.actions=[null,null];m.revision++;m.deadline=clock()+turnMs;
     m.state.logs=m.state.logs.slice(-50);
     if(m.state.winner!==null)finish(m,m.state.winner,'対戦終了');
    }
    return json(200,view(m,i,clock()));
   }
   return json(400,{error:'現在は操作できません'});
  }catch(e){
   if(e instanceof SyntaxError)return json(400,{error:'不正なデータです'});
   if(!res.destroyed)return json(500,{error:'処理に失敗しました'});
  }
 });
 server.on('close',()=>clearInterval(tick));return server;
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 const origins=process.env.ORIGINS?.split(',').map(s=>s.trim()).filter(Boolean);
 createServer(origins?{origins}:{}).listen(Number(process.env.PORT)||8788,'0.0.0.0',()=>console.log('PvP server ready'));
}
