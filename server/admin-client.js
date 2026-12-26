'use strict';
const $=id=>document.getElementById(id);
let password='',generation=0,interval=null,userOffset=0,historyOffset=0,nickname='',query='',userSeq=0,historySeq=0,archiveCursor=null,archiveSeq=0,archivePageIds=[];
function status(message,error=false){$('status').textContent=message;$('status').className=error?'error':'muted'}
function el(tag,value){const node=document.createElement(tag);if(value!==undefined)node.textContent=String(value);return node}
async function api(path,params={}){
 const current=generation,token=password;
 const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),30000);
 let response,data;
 try{response=await fetch('/admin/'+path+'?'+new URLSearchParams(params),{headers:{Authorization:'Bearer '+token},cache:'no-store',signal:controller.signal});data=await response.json()}
 finally{clearTimeout(timer)}
 if(current!==generation)throw new Error('stale');
 if(!response.ok){if(response.status===401)logout();throw Error(data.error||'取得に失敗しました')}
 return data;
}
function fail(e){if(e.message!=='stale')status(e.message,true)}
const metrics=[['recent','滞在人数（10分）'],['connected','同時接続（概算）'],['cpuActive','CPU対戦中'],['cpuScreen','CPU戦画面'],['waiting','待機人数'],['rankedWaiting','ランク待機'],['privateWaiting','合言葉待機'],['guestWaiting','ゲスト待機'],['activeMatches','対人対戦組数'],['selectingMatches','選出中の組数'],['battlingMatches','対戦中の組数'],['onlinePlayers','対戦接続人数'],['building','構築中'],['title','タイトル画面']];
const nightMetrics=[['total','同時接続（人間）'],['title','タイトル画面'],['waiting','マッチング待機中'],['playing','対戦中'],['viewingResult','結果画面'],['tables','対戦中の卓数']];
async function loadLive(){
 const data=await api('live');characters=data.characters??{};
 $('metrics').replaceChildren(...metrics.map(([key,label])=>{const node=el('div',label);node.className='metric';node.append(el('b',data[key]??'—'));return node}));
 $('nightMetrics').replaceChildren(...nightMetrics.map(([key,label])=>{const node=el('div',label);node.className='metric';node.append(el('b',data.onenight?.[key]??'—'));return node}));
 $('updated').textContent='更新 '+new Date(data.now).toLocaleTimeString('ja-JP',{timeZone:'Asia/Tokyo'});
}
function pager(prefix,offset,total){$(prefix+'Prev').disabled=offset===0;$(prefix+'Next').disabled=offset+50>=total;$(prefix+'Page').textContent=total?String(offset+1)+'〜'+Math.min(offset+50,total)+' / '+total:'0件'}
async function loadUsers(){
 const seq=++userSeq;const data=await api('users',{q:query,offset:userOffset});if(seq!==userSeq)return;
 $('users').replaceChildren(...data.users.map(p=>{
  const tr=el('tr');for(const v of [p.nickname,p.rank,p.rating,p.wins,p.losses,p.draws])tr.append(el('td',v));
  const td=el('td'),button=el('button',p.historyCount+'件を見る');button.type='button';button.onclick=()=>{nickname=p.nickname;historyOffset=0;loadHistory().catch(fail);$('historySection').scrollIntoView({block:'start'})};td.append(button);tr.append(td);return tr;
 }));pager('users',data.offset,data.total);
}
const dateFormat=new Intl.DateTimeFormat('ja-JP',{timeZone:'Asia/Tokyo',dateStyle:'medium',timeStyle:'short'});
const outcome={win:'勝利',loss:'敗北',draw:'引き分け'},mode={ranked:'ランダム',private:'合言葉',guest:'ゲスト',cpu:'CPUレート戦'};
let characters={};
const team=ids=>(ids??[]).map(id=>characters[id]||id).join('、')||'—';
const statLabels=['HP','攻撃','防御','特攻','特防','素早さ'];
function archivedStats(values){return Array.isArray(values)?values.map((value,i)=>statLabels[i]+' '+value).join(' / '):'未記録'}
function archivedNature(values){
 if(!Array.isArray(values))return '未記録';
 return values.map((value,i)=>value===110?statLabels[i]+'▲':value===90?statLabels[i]+'▼':null).filter(Boolean).join(' / ')||'補正なし';
}
function appendBuilds(details,r){
 const section=el('div');section.className='archived-builds';
 section.append(el('strong',r.player+' の対戦時の登録構築・育成'));
 if(!r.ownBuilds?.length){section.append(el('p','この対戦は構築・育成の記録がありません。'));details.append(section);return}
 for(const b of r.ownBuilds){
  section.append(el('p',(characters[b.id]||b.id)+(r.ownSelection.includes(b.id)?'（選出）':'')+' ｜ '+b.itemName+' ｜ '+(b.moves.join(' / ')||'技なし')));
  section.append(el('p','育成ポイント：'+archivedStats(b.points)+' ｜ 性格補正：'+archivedNature(b.nature)));
  section.append(el('p','特性：'+(b.ability===undefined?'未記録':b.ability??'なし')+' ｜ 個体値：'+archivedStats(b.ivs)));
 }
 details.append(section);
}
async function loadHistory(){
 const seq=++historySeq;const data=await api('history',{nickname,offset:historyOffset});if(seq!==historySeq)return;
 $('historyTitle').textContent=nickname?nickname+' の対戦記録':'最近の対戦記録';
 $('records').replaceChildren(...(data.records.length?data.records.map(r=>{
  const details=el('details'),summary=el('summary');summary.append(el('strong',outcome[r.outcome]||r.outcome),document.createTextNode(' '+r.player+' vs '+r.opponent.nickname+' ｜ '+dateFormat.format(r.finishedAt)+' ｜ '+(mode[r.mode]||r.mode)+' ｜ '+r.reason));details.append(summary);
  for(const value of ['ターン：'+r.turns,'レート：'+r.ratingBefore+' → '+r.ratingAfter,'使用構築：'+team(r.ownTeam),'自分の選出：'+team(r.ownSelection),'相手の構築：'+team(r.opponentTeam),'相手の確認できた選出：'+team(r.opponentSelection)])details.append(el('p',value));for(const side of r.participants??[r])appendBuilds(details,side);return details;
 }):[el('p','対戦記録はありません。')]));pager('history',data.offset,data.total);
}

async function loadTop3Archives(cursor=null){
 const seq=++archiveSeq;
 const list=await api('top3-archives',cursor?{cursor}:{});
 if(seq!==archiveSeq)return;
 archiveCursor=list.cursor??null;
 archivePageIds=list.archives.map(x=>x.id);
 $('archiveBulk').disabled=archivePageIds.length===0;
 $('archiveNext').disabled=!list.hasMore;
 $('archiveSummary').textContent='保存済み対戦 '+(list.total??list.archives.length)+'件 ・ 新しい順（このページ '+list.archives.length+'件）';
 $('archives').replaceChildren(...(list.archives.length?list.archives.map(item=>{
  const article=el('details'),summary=el('summary','対戦記録 ｜ '+dateFormat.format(new Date(item.finishedAt??item.uploadedAt)));
  article.append(summary);
  const p=el('p','記録容量 '+Math.ceil(item.size/1024)+' KB');article.append(p);
  const detail=el('div');
  const button=el('button','内容を確認');button.type='button';
  const download=el('button','AI解析用JSONを保存');download.type='button';
  const contents=el('div');contents.className='archived-builds';
  let loaded=null;
  const ensure=async()=>{
   if(!loaded){const response=await api('top3-archives',{id:item.id});loaded=response.archive;
    if(!loaded)throw Error('対戦アーカイブを取得できません')}
   return loaded;
  };
  button.onclick=async()=>{
   button.disabled=true;try{
    const a=await ensure();
    summary.textContent=(a.mode==='cpu'?'CPUレート戦 ｜ ':'')+(a.players?.map(p=>p.nickname).join(' vs ')||'対戦')+' ｜ '+dateFormat.format(new Date(a.finishedAt));
    contents.replaceChildren(
     el('p',dateFormat.format(new Date(a.finishedAt))+' ｜ '+(a.players?.map(p=>p.nickname).join(' vs ')||'対戦')+' ｜ '+a.rounds.length+'アクション組'),
     el('p','選出：'+a.players.map(p=>p.nickname+'：'+team(p.selection)).join(' ／ ')),
     el('p','全登録構築：'+a.players.map(p=>p.nickname+'：'+team(p.team)).join(' ／ '))
    );
   }catch(e){fail(e)}finally{button.disabled=false}
  };
  download.onclick=async()=>{
   download.disabled=true;try{
    const a=await ensure();
    const url=URL.createObjectURL(new Blob([JSON.stringify(a,null,2)],{type:'application/json'}));
    const anchor=document.createElement('a');anchor.href=url;anchor.download='manosaba-'+a.players.map(p=>p.nickname.replace(/[^\p{L}\p{N}_-]/gu,'_')).join('-vs-')+'-'+item.id+'.json';
    document.body.append(anchor);anchor.click();anchor.remove();
    setTimeout(()=>URL.revokeObjectURL(url),3000);
   }catch(e){fail(e)}finally{download.disabled=false}
  };
  detail.append(button,document.createTextNode(' '),download,contents);
  article.append(detail);return article;
 }):[el('p','まだ保存済み対戦はありません。')]));
}

// Export older saved selections through the existing authenticated admin API.
async function exportYOrkieyHistory(){
 const button=$('yorkieyHistoryExport'),player='yorkiey';
 button.disabled=true;
 try{
  const records=[];
  let total=null,offset=0;
  do{
   status(player+' の過去選出を取得中… '+records.length+(total===null?'':' / '+total));
   const result=await api('history',{nickname:player,offset});
   if(!result?.player||!Array.isArray(result.records)||!Number.isSafeInteger(result.total))throw Error('選出履歴の形式が不正です');
   if(result.player.nickname.normalize('NFKC').trim().toLowerCase()!==player)throw Error('指定したユーザーの履歴ではありません');
   total=result.total;
   records.push(...result.records);
   if(records.length>=total)break;
   if(!result.records.length)throw Error('過去の選出データを最後まで取得できませんでした');
   offset+=result.records.length;
  }while(offset<total);
  if(!records.length){status('yorkiey の保存済み対戦履歴は0件です');return}
  const payload={format:'manosaba-player-selection-history',version:1,
   exportedAt:new Date().toISOString(),player,count:records.length,
   note:'opponentSelectionObserved は対戦で実際に確認できた相手の選出のみ。相手の全選出3人とは限りません。',
   records:records.map(r=>({
    id:r.id,finishedAt:r.finishedAt,mode:r.mode,outcome:r.outcome,
    reason:r.reason,opponent:r.opponent?.nickname??null,turns:r.turns,
    ratingBefore:r.ratingBefore,ratingAfter:r.ratingAfter,ratingChange:r.ratingChange,
    ownTeam:r.ownTeam,ownSelection:r.ownSelection,
    opponentTeam:r.opponentTeam,opponentSelectionObserved:r.opponentSelection,
    ownBuilds:r.ownBuilds??null
   }))};
  const url=URL.createObjectURL(new Blob([JSON.stringify(payload,null,2)],{type:'application/json'}));
  const a=document.createElement('a');a.href=url;
  a.download='manosaba-yorkiey-selection-history-'+new Date().toISOString().slice(0,10)+'.json';
  document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),5000);
  status('yorkiey の過去選出 '+records.length+'試合をJSON保存しました');
 }catch(e){fail(e)}finally{button.disabled=false}
}
$('yorkieyHistoryExport').onclick=exportYOrkieyHistory;

async function loadAbilityUsage(){
 const data=await api('ability-usage');
 $('abilityUsageSummary').textContent=data.matches+'戦の集計';
 const rows=data.characters.flatMap(c=>c.abilities.map(a=>{
  const tr=el('tr');
  for(const value of [characters[c.id]||c.id,a.name+(a.current?'':'（旧）'),a.count+' / '+c.abilitySamples,a.rate.toFixed(1)+'%'])tr.append(el('td',value));
  return tr;
 }));
 $('abilityUsageRows').replaceChildren(...rows);
}
let ownerPageIds=[],ownerCursors=[null],ownerNextCursor=null,ownerPage=0,ownerSeq=0;
function saveOwnerJson(payload,filename){
 const url=URL.createObjectURL(new Blob([JSON.stringify(payload)],{type:'application/json'}));
 const anchor=el('a');anchor.href=url;anchor.download=filename;document.body.append(anchor);anchor.click();anchor.remove();
 setTimeout(()=>URL.revokeObjectURL(url),5000);
}
async function loadOwnerArchives(page=0){
 const seq=++ownerSeq,cursor=ownerCursors[page];
 const result=await api('owner-archives',cursor?{cursor}:{});
 if(seq!==ownerSeq)return;
 ownerPage=page;ownerNextCursor=result.hasMore?result.cursor:null;ownerPageIds=result.archives.map(x=>x.id);
 $('ownerArchivePrev').disabled=page===0;
 $('ownerArchiveNext').disabled=!ownerNextCursor;
 $('ownerArchiveBulk').disabled=!ownerPageIds.length;
 $('ownerArchiveSummary').textContent=(page+1)+'ページ目 ｜ '+ownerPageIds.length+'戦 / 全'+(result.total??ownerPageIds.length)+'戦';
 $('ownerArchives').replaceChildren(...(result.archives.length?result.archives.map(item=>{
  const detail=el('details'),summary=el('summary','対戦記録 ｜ '+dateFormat.format(new Date(item.finishedAt??item.uploadedAt)));
  const info=el('div'),button=el('button','詳細を見る'),download=el('button','JSON保存');
  let pending;
  const fetchMatch=()=>pending??=(api('owner-archives',{id:item.id}).then(r=>{if(!r.archive)throw Error('対戦記録がありません');return r.archive}).catch(e=>{pending=null;throw e}));
  button.onclick=async()=>{button.disabled=true;try{
   const a=await fetchMatch();
   summary.textContent=(outcome[a.ownerOutcome]??a.ownerOutcome)+' ｜ '+a.players.map(p=>p.nickname).join(' vs ')+' ｜ '+dateFormat.format(a.finishedAt);
   info.replaceChildren(el('p','結果：'+(outcome[a.ownerOutcome]??a.ownerOutcome)+' ｜ '+a.reason+' ｜ '+a.rounds.length+' アクション組 ｜ 更新版 '+(a.releaseId??'未記録')));
   for(const p of a.players){
    info.append(el('p','選出：'+p.nickname+' '+team(p.selection)));
    appendBuilds(info,{player:p.nickname,ownSelection:p.selection,ownBuilds:p.builds.map(b=>({...b,itemName:b.itemName??b.item??'なし'}))});
   }
   const turns=el('details');turns.append(el('summary','ターンごとの行動・ログ'));
   for(const round of a.rounds){
    const row=el('div');row.append(el('strong','ターン '+round.turn+' ｜ '+round.phase));
    row.append(el('p',round.choices.map((c,i)=>a.players[i].nickname+'：'+(c?.move??c?.target??'—')).join(' ／ ')));
    for(const log of round.logs??[])row.append(el('p',log));
    turns.append(row);
   }
   info.append(turns);
  }catch(e){fail(e)}finally{button.disabled=false}};
  download.onclick=async()=>{download.disabled=true;try{const a=await fetchMatch();saveOwnerJson(a,'manosaba-owner-'+a.id+'.json')}catch(e){fail(e)}finally{download.disabled=false}};
  detail.append(summary,button,document.createTextNode(' '),download,info);return detail;
 }):[el('p','まだ保存済みの対戦はありません。')]));
}
let nightOffset=0,nightQuery='',nightSeq=0;
async function loadNight(){
 const seq=++nightSeq;
 const data=await api('onenight',{q:nightQuery,offset:nightOffset});
 if(seq!==nightSeq)return;
 const pct=v=>v===null?'―':v.toFixed(1)+'%';
 const row=values=>{const tr=el('tr');for(const v of values)tr.append(el('td',v));return tr};
 const cards=['エマ','ココ','ミリア','シェリー','ナノカ','ヒロ'];
 $('nightCount').textContent=data.total+'人 ／ 延べ'+data.rows+'件の記録';
 $('nightPlayers').replaceChildren(...data.users.map(p=>row([p.nickname,p.rank,p.points,p.wins,p.losses,pct(p.rate),pct(p.recent),p.streak])));
 $('nightRows').replaceChildren(...data.records.map(r=>{
  const v=JSON.parse(r.votes)[r.seat];
  return row([dateFormat.format(new Date(r.ended)),r.nickname,r.won?'勝利':'敗北',r.reason,r.humans,cards[r.initial]+' → '+(cards[r.final]||'―'),v==null?'―':['You','A','B','C'][(v-r.seat+4)%4],r.before+' → '+r.after,'+'+r.bonus]);
 }));
 pager('night',nightOffset,Math.max(data.total,data.rows));
}
$('nightSearch').onsubmit=e=>{e.preventDefault();nightQuery=$('nightName').value;nightOffset=0;loadNight().catch(fail)};
$('nightPrev').onclick=()=>{nightOffset=Math.max(0,nightOffset-50);loadNight().catch(fail)};
$('nightNext').onclick=()=>{nightOffset+=50;loadNight().catch(fail)};
function logout(){if(typeof clearNightAuditPanel==='function')clearNightAuditPanel();nightSeq++;nightOffset=0;nightQuery='';$('nightName').value='';$('nightPlayers').replaceChildren();$('nightRows').replaceChildren();$('nightCount').textContent='';$('nightPage').textContent='';generation++;clearInterval(interval);interval=null;password='';$('dashboard').hidden=true;$('login').hidden=false;$('password').value='';$('users').replaceChildren();$('records').replaceChildren();$('metrics').replaceChildren();$('nightMetrics').replaceChildren();$('abilityUsageRows').replaceChildren();$('abilityUsageSummary').textContent='';$('archives').replaceChildren();ownerSeq++;ownerCursors=[null];ownerPageIds=[];ownerNextCursor=null;$('ownerArchives').replaceChildren();$('ownerArchiveSummary').textContent='';$('ownerArchiveBulk').disabled=true;status('ログアウトしました')}
async function refresh(){const jobs=await Promise.allSettled([loadNight(),loadLive(),loadUsers(),loadHistory(),loadAbilityUsage(),loadTop3Archives(),loadOwnerArchives(),...(typeof loadNightAuditPanel==='function'?[loadNightAuditPanel()]:[])]);const rejected=jobs.find(j=>j.status==='rejected');if(rejected)fail(rejected.reason);else status('')}
$('loginForm').onsubmit=async e=>{e.preventDefault();password=$('password').value;$('password').value='';generation++;status('認証中…');try{await loadLive();$('login').hidden=true;$('dashboard').hidden=false;status('');await refresh();if(password){clearInterval(interval);interval=setInterval(()=>loadLive().catch(fail),10000)}}catch(e){password='';fail(e)}};
$('logout').onclick=logout;$('refresh').onclick=refresh;
$('searchForm').onsubmit=e=>{e.preventDefault();query=$('query').value;userOffset=0;loadUsers().catch(fail)};
$('usersPrev').onclick=()=>{userOffset=Math.max(0,userOffset-50);loadUsers().catch(fail)};
$('usersNext').onclick=()=>{userOffset+=50;loadUsers().catch(fail)};
$('allHistory').onclick=()=>{nickname='';historyOffset=0;loadHistory().catch(fail)};
$('historyPrev').onclick=()=>{historyOffset=Math.max(0,historyOffset-50);loadHistory().catch(fail)};
$('historyNext').onclick=()=>{historyOffset+=50;loadHistory().catch(fail)};

$('archiveRefresh').onclick=()=>loadTop3Archives().catch(fail);
$('archiveNext').onclick=()=>loadTop3Archives(archiveCursor).catch(fail);

$('archiveBulk').onclick=async()=>{
 const button=$('archiveBulk'),ids=[...archivePageIds],filter=$('archiveFilter').value;
 if(!ids.length)return;
 button.disabled=true;
 try{
  const archives=[];
  for(let i=0;i<ids.length;i++){
   status('AI解析用データを収集中 '+(i+1)+' / '+ids.length);
   const response=await api('top3-archives',{id:ids[i]});
   if(!response.archive)throw Error('取得できない対戦記録があります');
   const watched=['yorkiey','のあもち','アルラ'].some(name=>response.archive.players?.some(p=>p.nickname.normalize('NFKC').toLowerCase()===name.toLowerCase()));
   const scouted=(response.archive.elitePlayers?.length??0)>0||response.archive.captureReason==='winrate-50';
   if(filter==='all'||filter==='watched'&&watched||filter==='scouted'&&scouted||filter==='research'&&(watched||scouted))archives.push(response.archive);
  }
  if(!archives.length){status('このページに選択した対象者の対戦はありません。次の100件を確認してください。');return}
  archives.sort((a,b)=>b.finishedAt-a.finishedAt||a.id.localeCompare(b.id));
  const manifest={format:'manosaba-top3-analysis',version:1,exportedAt:new Date().toISOString(),trackedPlayers:['yorkiey','のあもち','アルラ'],filter,count:archives.length,archives};
  const url=URL.createObjectURL(new Blob([JSON.stringify(manifest)],{type:'application/json'}));
  const anchor=document.createElement('a');anchor.href=url;
  anchor.download=(filter==='all'?'manosaba-top3-analysis-':'manosaba-research-'+filter+'-')+new Date().toISOString().slice(0,10)+'.json';
  document.body.append(anchor);anchor.click();anchor.remove();setTimeout(()=>URL.revokeObjectURL(url),5000);
  status('解析用JSON '+archives.length+'試合を保存しました');
 }catch(e){fail(e)}
 finally{button.disabled=false}
};
$('archivePrompt').onclick=async()=>{
 const prompt='添付したまのさばポケモンの対戦JSONを分析してください。双方の登録6人、選出3人、全員の育成ポイント・性格補正・特性・持ち物・技、各ターンの選択と発動ログ、HPと状態変化を根拠に、上位プレイヤーの勝ち筋・選出傾向・負け筋・対策・理想6人構築とその育成、標準選出3人と代替選出を提案してください。対戦の母数とバイアスを明示し、記録されていない試合や勝因を推測で断定しないでください。';
 try{await navigator.clipboard.writeText(prompt);status('AI解析用の依頼文をコピーしました')}catch(e){fail(e)}
};



$('ownerArchiveRefresh').onclick=()=>{ownerCursors=[null];loadOwnerArchives().catch(fail)};
$('ownerArchivePrev').onclick=()=>loadOwnerArchives(Math.max(0,ownerPage-1)).catch(fail);
$('ownerArchiveNext').onclick=()=>{if(ownerNextCursor){ownerCursors[ownerPage+1]=ownerNextCursor;loadOwnerArchives(ownerPage+1).catch(fail)}};
$('ownerArchiveBulk').onclick=async()=>{
 const button=$('ownerArchiveBulk'),ids=[...ownerPageIds];if(!ids.length)return;
 const gen=generation;button.disabled=true;
 try{
  const archives=[];
  for(let i=0;i<ids.length;i++){
   status('自分のAI解析用データを収集中 '+(i+1)+' / '+ids.length);
   const r=await api('owner-archives',{id:ids[i]});if(!r.archive)throw Error('取得できない記録があります');archives.push(r.archive);
  }
  if(gen!==generation)return;
  archives.sort((a,b)=>b.finishedAt-a.finishedAt);
  saveOwnerJson({format:'manosaba-owner-analysis',version:1,owner:'計画性のないナノカちゃん',exportedAt:new Date().toISOString(),count:archives.length,archives},'manosaba-owner-analysis-'+new Date().toISOString().slice(0,10)+'.json');
  status('自分の対戦JSON '+archives.length+'戦を保存しました');
 }catch(e){fail(e)}finally{if(gen===generation)button.disabled=!ownerPageIds.length}
};
$('ownerArchivePrompt').onclick=async()=>{
 const prompt='添付JSONの計画性のないナノカちゃんの対戦を分析してください。対戦時点の更新版、双方の全6人の技・特性・持ち物・育成・実数値、選出、ターンログを根拠に、勝率と相手別の選出傾向、苦手対面、敗因、改善すべき立ち回り、構築・育成の改善案を提示してください。更新前後を混合せず、標本数を明示し、未記録のことは断定しないでください。';
 try{await navigator.clipboard.writeText(prompt);status('AI解析用の依頼文をコピーしました')}catch(e){fail(e)}
};



