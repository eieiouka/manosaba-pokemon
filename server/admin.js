import {nightProfiles} from '../hub/night-profiles.mjs';
import {nightPopulation} from '../hub/onenight-match.mjs';
import {createHash,timingSafeEqual} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {roster} from '../src/data.js';
const html=readFileSync(new URL('./admin.html',import.meta.url));
const script=readFileSync(new URL('./admin-client.js',import.meta.url));
const nightAuditScript=readFileSync(new URL('./admin-night.js',import.meta.url));
const hash=s=>createHash('sha256').update(s).digest();
const modes=new Set(['title','builder','cpu-screen','cpu','online','hidden']);
export function createPresence(clock=Date.now,{ttl=45000,recentMs=600000,max=10000}={}){
 const entries=new Map();
 const prune=()=>{const now=clock();for(const [id,p] of entries)if(now-p.at>=Math.max(ttl,recentMs))entries.delete(id)};
 return {
  update(body){
   const {id,mode,seq}=body??{};
   if(typeof id!=='string'||!/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(id)||!modes.has(mode)||!Number.isSafeInteger(seq)||seq<1)return false;
   prune();const old=entries.get(id);
   if(old&&seq<=old.seq)return true;
   if(!old&&entries.size>=max)return false;
   entries.set(id,{mode,seq,at:clock()});return true;
  },
  counts(){
   prune();
   // Keep the dashboard's foreground counters independent of the public grace period.
   const now=clock(),all=[...entries.values()];
   const values=all.filter(p=>p.mode!=='hidden'&&now-p.at<ttl);
   const recent=all.filter(p=>now-p.at<recentMs).length;
   const n=mode=>values.filter(p=>p.mode===mode).length;
   return {recent,connected:values.length,cpuActive:n('cpu'),cpuScreen:n('cpu')+n('cpu-screen'),building:n('builder'),title:n('title'),onlineScreen:n('online'),ttl};
  }
 };
}
export function createAdmin({password='',profiles,handlePersistence,flush,live,readMatchArchive,listMatchArchives,readOwnerArchive,listOwnerArchives}){
 const enabled=typeof password==='string'&&password.length>=16;
 const expected=hash(enabled?password:'');
 const failures=new Map();
 return async(req,res)=>{
  const url=new URL(req.url,'http://localhost');
  if(url.pathname!=='/admin'&&!url.pathname.startsWith('/admin/'))return false;
  res.setHeader('Cache-Control','private, no-store');
  res.setHeader('X-Frame-Options','DENY');
  res.setHeader('X-Content-Type-Options','nosniff');
  res.setHeader('Referrer-Policy','no-referrer');
  res.setHeader('X-Robots-Tag','noindex, nofollow');
  res.setHeader('Content-Security-Policy',"default-src 'none'; script-src 'self'; style-src 'unsafe-inline'; connect-src 'self'; form-action 'none'; frame-ancestors 'none'; base-uri 'none'");
  const json=(status,data)=>{res.writeHead(status,{'Content-Type':'application/json; charset=utf-8'});res.end(JSON.stringify(data));return true};
  if(req.method!=='GET')return json(405,{error:'GET only'});
  if(url.pathname==='/admin'){res.writeHead(200,{'Content-Type':'text/html; charset=utf-8'});res.end(html);return true}
  if(url.pathname==='/admin/app.js'){res.writeHead(200,{'Content-Type':'text/javascript; charset=utf-8'});res.end(script);return true}
  if(url.pathname==='/admin/night-audit.js'){res.writeHead(200,{'Content-Type':'text/javascript; charset=utf-8'});res.end(nightAuditScript);return true}
  if(!enabled)return json(503,{error:'管理者パスワードが未設定です（ADMIN_PASSWORD、16文字以上）'});
  const now=Date.now(),ip=req.socket.remoteAddress||'unknown';
  for(const [key,entry] of failures)if(now-entry.at>=60000)failures.delete(key);
  const failed=failures.get(ip);
  if(failed?.count>=10)return json(429,{error:'1分後に再試行してください'});
  const auth=req.headers.authorization;
  if(typeof auth!=='string'||!auth.startsWith('Bearer ')||!timingSafeEqual(expected,hash(auth.slice(7)))){
   if(failures.size<1000||failures.has(ip))failures.set(ip,{at:failed?.at??now,count:(failed?.count??0)+1});
   return json(401,{error:'パスワードが違います'});
  }
  failures.delete(ip);
  if(['/admin/onenight-statistics','/admin/onenight-matches','/admin/onenight-match','/admin/onenight-events','/admin/onenight-analysis-export'].includes(url.pathname)){
   const q=(url.searchParams.get('q')||'').slice(0,100);
   const pageNumber=(key,fallback,max)=>{
    const raw=url.searchParams.get(key);if(raw===null||raw==='')return fallback;
    const value=Number(raw);return Number.isSafeInteger(value)&&value>=0&&value<=max?value:NaN;
   };
   const offset=pageNumber('offset',0,1000000),limit=pageNumber('limit',50,100);
   const selection=(key,min,max)=>{
    const raw=url.searchParams.get(key);if(raw===null||raw==='')return undefined;
    const value=Number(raw);return Number.isInteger(value)&&value>=min&&value<=max?value:NaN;
   };
   const humans=selection('humans',1,4),wolves=selection('wolves',0,2);
   const identifier=key=>{
    const value=url.searchParams.get(key);return value===null||value===''?undefined:/^[A-Za-z0-9_.:-]{1,160}$/.test(value)?value:null;
   };
   const id=identifier('id'),matchId=identifier('matchId'),playerId=identifier('playerId');
   if(!Number.isFinite(offset)||!Number.isFinite(limit)||limit<1||Number.isNaN(humans)||Number.isNaN(wolves)||id===null||matchId===null||playerId===null)return json(400,{error:'検索条件を確認してください。'});
   try{
    const audit=nightProfiles.audit;
    if(url.pathname==='/admin/onenight-statistics')return json(200,audit.statistics(now));
    if(url.pathname==='/admin/onenight-analysis-export')return json(200,audit.analysisExport(now));
    if(url.pathname==='/admin/onenight-matches')return json(200,audit.list({q,offset,limit,humans,wolves}));
    if(url.pathname==='/admin/onenight-events')return json(200,audit.events({q,offset,limit,matchId,playerId}));
    if(!id)return json(400,{error:'対戦IDを指定してください。'});
    const match=audit.detail(id);
    return match?json(200,{match}):json(404,{error:'終了済みの詳細記録がありません。進行中の配役は表示しません。'});
   }catch(e){console.error('One Night audit read failed',e.code??e.name);return json(503,{error:'人狼の調査記録を読み込めませんでした。'})}
  }
  if(url.pathname==='/admin/onenight'){
   const offset=Math.max(0,Math.trunc(Number(url.searchParams.get('offset'))||0));
   try{return json(200,nightProfiles.admin((url.searchParams.get('q')||'').slice(0,100),offset))}
   catch{return json(503,{error:'人狼の記録を読み込めませんでした'})}
  }
  if(url.pathname==='/admin/live')return json(200,{...live(),onenight:nightPopulation(),characters:Object.fromEntries(roster.map(c=>[c.id,c.short]))});
  if(!['/admin/users','/admin/history','/admin/parties','/admin/ability-usage','/admin/top3-archives','/admin/owner-archives'].includes(url.pathname))return json(404,{error:'not found'});
  try{
   if(url.pathname==='/admin/top3-archives'||url.pathname==='/admin/owner-archives'){
    const own=url.pathname==='/admin/owner-archives';
    const listArchives=own?listOwnerArchives:listMatchArchives,readArchive=own?readOwnerArchive:readMatchArchive;
    if(!listArchives||!readArchive)return json(503,{error:'対戦アーカイブが利用できません'});
    const id=url.searchParams.get('id');
    if(id){if(!(own?/^\d{13}-[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i:/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i).test(id))return json(400,{error:'Invalid match ID'});
     const archive=await readArchive(id);return archive?json(200,{archive}):json(404,{error:'アーカイブが見つかりません'});
    }
    const cursor=url.searchParams.get('cursor')??undefined;
    if(cursor&&cursor.length>1024)return json(400,{error:'Invalid cursor'});
    return json(200,await listArchives(cursor));
   }
   if(handlePersistence&&await handlePersistence(req,res))return true;
   if(flush&&!await flush())return json(503,{error:'戦績保存先に接続できません'});
   const offset=Math.max(0,Math.min(500000,Math.trunc(Number(url.searchParams.get('offset'))||0)));
   const q=(url.searchParams.get('q')||'').slice(0,100);
   const nickname=(url.searchParams.get('nickname')||'').slice(0,100);
   if(url.pathname==='/admin/ability-usage')return json(200,profiles.adminAbilityUsage());
   return json(200,url.pathname==='/admin/users'?profiles.adminUsers({q,offset}):
    url.pathname==='/admin/parties'?profiles.adminParties({nickname,offset}):profiles.adminHistory({nickname,offset}));
  }catch(e){return json(e?.status===404?404:503,{error:e?.status===404?'ユーザーが見つかりません':'戦績を読み込めませんでした'})}
 };
}




