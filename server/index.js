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
 const loadouts=normalizeTeamLoadouts(ids,raw.loadouts??{});
 const builds=Object.fromEntries(ids.map(id=>{const c=roster.find(x=>x.id===id),l=loadouts[id];return [id,{...normalizeTraining(c,raw.training?.[id]),ability:l.ability,item:l.item,moves:configuredMoves(c,l)}]}));
 return {ids:[...ids],builds};
}
const random=()=>randomInt(0,4294967296)/4294967296;
const active=(s,i)=>s.teams[i][s.active[i]];
const reserves=(s,i)=>s.teams[i].map((c,j)=>c.hp>0&&j!==s.active[i]?j:-1).filter(j=>j>=0);
export function allowedActions(m,i){
 if(!m.state||m.result||m.actions[i])return [];
 const s=m.state,p=s.pendingSwitch;
 if(p){const sides=p.reason==='replacement'?p.sides:[p.side??0];return sides.includes(i)?reserves(s,i).map(index=>({kind:'switch',index})):[]}
 const c=active(s,i);
 return [...(!isTrapped(s,i)?reserves(s,i).map(index=>({kind:'switch',index})):[]),...[-1,...c.moves.map((_,j)=>j)].filter(j=>canUseMove(c,j)).map(index=>({kind:'move',index}))];
}
const publicCharacter=c=>({id:c.id,name:c.name,short:c.short,types:c.types,color:c.color,hpPercent:Math.ceil(100*c.hp/c.maxHp),status:c.status,stages:c.stages,substitute:!!c.subHp,drowsy:!!c.drowsy,taunted:!!c.taunted,ability:c.revealedAbility?c.ability:null,item:c.revealedItem??null,moves:c.revealedMoves.map(j=>c.moves[j]?.name).filter(Boolean),fainted:!!c.fainted});
export function view(m,i){
 const s=m.state;
 return {phase:m.result?'finished':s?'battle':'selection',matchId:m.id,side:i,revision:m.revision,preview:m.players.map(p=>p.party.ids),selected:!!m.selections[i],waiting:!!m.actions[i],deadline:m.deadline,result:m.result,allowed:allowedActions(m,i),battle:s?{turn:s.turn,own:s.teams[i],ownActive:s.active[i],enemy:publicCharacter(active(s,1-i)),enemySeen:s.teams[1-i].filter(c=>c.seen).map(publicCharacter),logs:s.logs.slice(-50),psychicTerrain:s.psychicTerrain,gravity:s.gravity,trickRoom:s.trickRoom,stealthRock:s.stealthRock,pending:!!s.pendingSwitch}:null};
}
export function createServer({origins=['http://localhost:5173','http://127.0.0.1:5173','https://manosaba-pokemon.vercel.app'],selectionMs=120000,turnMs=90000,disconnectMs=45000}={}){
 const sessions=new Map(),matches=new Map(),queue=[];
 const remove=p=>{const j=queue.indexOf(p);if(j>=0)queue.splice(j,1)};
 const finish=(m,winner,reason)=>{if(!m.result){m.result={winner,reason};m.revision++;m.deadline=null;m.finished=Date.now()}};
 const match=()=>{while(queue.length>=2){const players=queue.splice(0,2);const m={id:randomUUID(),players,selections:[null,null],actions:[null,null],state:null,result:null,revision:0,deadline:Date.now()+selectionMs};matches.set(m.id,m);players.forEach(p=>p.match=m)}};
 const settle=m=>{if(m.result)return;const now=Date.now(),gone=m.players.map(p=>now-p.last>disconnectMs);if(gone.some(Boolean)){finish(m,gone.every(Boolean)?2:gone[0]?1:0,'切断');return}if(now<m.deadline)return;const missing=m.state?(m.state.pendingSwitch?(m.state.pendingSwitch.reason==='replacement'?m.state.pendingSwitch.sides:[m.state.pendingSwitch.side??0]):[0,1]).filter(i=>!m.actions[i]):[0,1].filter(i=>!m.selections[i]);finish(m,missing.length===1?1-missing[0]:2,'時間切れ')};
 const tick=setInterval(()=>{const now=Date.now();for(const p of queue.slice())if(now-p.last>disconnectMs){remove(p);sessions.delete(p.token)}for(const m of matches.values()){settle(m);if(m.finished&&now-m.finished>600000){matches.delete(m.id);for(const p of m.players)sessions.delete(p.token)}}},1000);tick.unref();
 const server=http.createServer(async(req,res)=>{
  const origin=req.headers.origin;if(origin&&origins.includes(origin))res.setHeader('Access-Control-Allow-Origin',origin);
  res.setHeader('Vary','Origin');res.setHeader('Cache-Control','no-store');res.setHeader('Access-Control-Allow-Headers','Content-Type, Authorization');res.setHeader('Access-Control-Allow-Methods','GET, POST, OPTIONS');
  const json=(code,data)=>{res.writeHead(code,{'Content-Type':'application/json; charset=utf-8'});res.end(JSON.stringify(data))};
  if(origin&&!origins.includes(origin))return json(403,{error:'許可されていない接続元'});
  if(req.method==='OPTIONS'){res.writeHead(204);return res.end()}
  const path=new URL(req.url,'http://localhost').pathname;
  if(path==='/health'&&req.method==='GET')return json(200,{ok:true});
  try{
   let body={};if(req.method==='POST'){let raw='';for await(const chunk of req){raw+=chunk;if(raw.length>20000)return json(413,{error:'データが大きすぎます'})}body=JSON.parse(raw||'{}')}
   if(path==='/queue'&&req.method==='POST'){
    if(sessions.size>=1000)return json(503,{error:'混雑しています'});
    const party=normalizeParty(body.party),p={token:randomUUID(),party,last:Date.now(),match:null};sessions.set(p.token,p);queue.push(p);match();return json(200,{token:p.token});
   }
   const token=req.headers.authorization?.replace(/^Bearer /,'');const p=sessions.get(token);if(!p)return json(401,{error:'接続が切れました'});
   p.last=Date.now();const m=p.match,i=m?.players.indexOf(p);
   if(path==='/leave'&&req.method==='POST'){remove(p);if(m&&!m.result)finish(m,1-i,'降参');sessions.delete(token);return json(200,{ok:true})}
   if(path==='/state'&&req.method==='GET'){if(!m)return json(200,{phase:'queue',waiting:queue.length});settle(m);return json(200,view(m,i))}
   if(!m)return json(409,{error:'まだマッチしていません'});settle(m);
   if(m.result||body.revision!==m.revision)return json(409,{error:'対戦状態が更新されました'});
   if(path==='/select'&&req.method==='POST'&&!m.state&&!m.selections[i]){
    const ids=body.ids;if(!Array.isArray(ids)||ids.length!==3||new Set(ids).size!==3||ids.some(id=>!p.party.ids.includes(id)))return json(400,{error:'3人を選択してください'});
    m.selections[i]=[...ids];
    if(m.selections.every(Boolean)){m.state=startSequence(m.selections[0],m.selections[1],m.players.map(p=>p.party.ids),{playerBuilds:m.players[0].party.builds,cpuBuilds:m.players[1].party.builds,pvp:true}).at(-1).state;m.revision++;m.deadline=Date.now()+turnMs}
    return json(200,view(m,i));
   }
   if(path==='/action'&&req.method==='POST'&&m.state){
    const action=allowedActions(m,i).find(a=>a.kind===body.action?.kind&&a.index===body.action?.index);if(!action)return json(400,{error:'選択できない行動です'});
    m.actions[i]=action;const pending=m.state.pendingSwitch;const sides=pending?(pending.reason==='replacement'?pending.sides:[pending.side??0]):[0,1];
    if(sides.every(j=>m.actions[j])){
     const options={pvp:true,opponentAction:m.actions[1],replacements:Object.fromEntries(sides.map(j=>[j,m.actions[j].index]))};
     const steps=resolveSequence(m.state,m.actions[sides[0]],random,options);
     if(!steps.length){m.actions=[null,null];return json(409,{error:'行動を処理できませんでした'})}
     m.state=steps.at(-1).state;m.actions=[null,null];m.revision++;m.deadline=Date.now()+turnMs;
     if(m.state.winner!==null)finish(m,m.state.winner,'対戦終了');
    }
    return json(200,view(m,i));
   }
   return json(400,{error:'現在は操作できません'});
  }catch(e){return json(400,{error:e instanceof SyntaxError?'不正なデータです':e.message})}
 });
 server.on('close',()=>clearInterval(tick));return server;
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){const origins=process.env.ORIGINS?.split(',').map(s=>s.trim()).filter(Boolean);createServer(origins?{origins}:{}).listen(Number(process.env.PORT)||8788,'0.0.0.0',()=>console.log('PvP server ready'))}
