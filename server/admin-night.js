'use strict';
// All audit data uses the existing admin authentication and stays off public APIs.
const nightAuditCards=['エマ','ココ','ミリア','シェリー','ナノカ','ヒロ'];
const nightAuditGuesses=[...nightAuditCards,'人狼（ナノカ／ヒロ）','不明','元人狼→怪盗','怪盗→人狼','PP'];
const nightAuditPhases={0:'役職確認',1:'夜の行動',2:'夜の結果',3:'CO',4:'報告',5:'役職予想',5.5:'PPの絞り込み',6:'投票方針',7:'投票',8:'終了'};
const nightAuditSources={human:'本人の操作',cpu:'CPU',timeout:'時間切れ',fallback:'時間切れ',automatic:'自動',auto:'自動',skip:'自動スキップ',server:'サーバー'};
const nightAuditTypes={queue_join:'待機参加',queue_leave:'待機取消',queue_cancel:'待機取消',queue_timeout:'待機切断',queue_expire:'待機切断',queue_match:'卓へ参加',resume:'復帰',match_start:'対局開始',match_end:'対局終了',match_finish:'対局終了',phase:'段階開始',phase_start:'段階開始',answer:'回答',night_resolved:'夜の解決',leave:'退出',quit:'途中退出',disconnect:'切断',abandoned:'全員退出',restore:'サーバー再開',restored:'サーバー再開'};
const nightAuditDate=new Intl.DateTimeFormat('ja-JP',{timeZone:'Asia/Tokyo',dateStyle:'medium',timeStyle:'medium'});
let nightAuditStats=null,nightAuditOffset=0,nightAuditFilters={},nightAuditPageMatches=[],nightAuditSequence=0;
let nightAuditBulkBusy=false;
let nightEventOffset=0,nightEventFilter='',nightEventPage=[],nightEventSequence=0;
const nightAuditPercent=value=>Number.isFinite(value)?(value*100).toFixed(1)+'％':'—';
const nightAuditWhen=value=>Number.isFinite(value)?nightAuditDate.format(value)+'.'+String(value%1000).padStart(3,'0'):'未記録';
const nightAuditCard=value=>Number.isInteger(value)?nightAuditCards[value]??'不明':'未記録';
const nightAuditSource=value=>value==='recorded'?'詳細記録（新規）':'旧記録（人間席の成績）';
const nightAuditResult=value=>({village:'村側勝利',wolves:'人狼側勝利'})[value]??'未確定';
const nightAuditState=value=>({completed:'終了',in_progress:'進行中',abandoned:'全員退出',incomplete:'記録不十分'})[value]??value;
function nightAuditRow(values){const row=el('tr');for(const value of values)row.append(el('td',value));return row}
function nightAuditTable(headers,rows){
 const wrap=el('div');wrap.className='scroll';const table=el('table'),head=el('thead'),body=el('tbody');
 const labels=el('tr');for(const label of headers)labels.append(el('th',label));head.append(labels);body.append(...rows);table.append(head,body);wrap.append(table);return wrap;
}
function downloadNightJson(value,prefix){
 const url=URL.createObjectURL(new Blob([JSON.stringify(value,null,2)],{type:'application/json'}));
 const anchor=el('a');anchor.href=url;anchor.download=prefix+'-'+new Date().toISOString().slice(0,10)+'.json';
 document.body.append(anchor);anchor.click();anchor.remove();setTimeout(()=>URL.revokeObjectURL(url),5000);
}
const nightRankCount=value=>Number.isSafeInteger(value)&&value>=0?value:'—';
function nightRankPoints(row,mean=false){
 if(row.minPoints===null&&Number.isFinite(row.maxPoints))return (row.maxPoints+1)+' pt未満（旧負ptを含む）';
 return Number.isFinite(row.minPoints)&&Number.isFinite(row.maxPoints)?row.minPoints+'〜'+(mean?row.maxPoints+1:row.maxPoints)+(mean?' pt未満':' pt'):'未記録';
}
const nightRankMean=value=>Number.isFinite(value)?value.toFixed(1):'—';
const nightRankRate=(wins,games)=>Number.isSafeInteger(games)&&games>0&&Number.isSafeInteger(wins)&&wins>=0&&wins<=games?nightAuditPercent(wins/games):'—';
function renderNightTwoWolfRanks(ranks){
 const available=ranks?.basis==='pre_result_points'&&ranks.humans===4&&ranks.wolves===2;
 const empty='この期間の対局時段位データはまだありません。';
 $('nightRankSummary').textContent=available?'対象 '+nightRankCount(ranks.eligibleTables)+'卓 ／ 対局時段位を確認できた '+nightRankCount(ranks.rankKnownTables)+'卓 ／ 段位不明 '+nightRankCount(ranks.unknownRankTables)+'卓。':'対局時段位の集計データはまだありません。';
 const rows=available&&Array.isArray(ranks.byPlayerRank)?ranks.byPlayerRank.filter(row=>row&&typeof row==='object').slice().sort((a,b)=>a.level-b.level):[];
 $('nightRankRows').replaceChildren(...(rows.length?rows.map(row=>nightAuditRow([
  row.rank??'未記録',nightRankPoints(row),nightRankCount(row.wolfWins),nightRankCount(row.wolfGames),nightRankRate(row.wolfWins,row.wolfGames),nightRankCount(row.wolfTables),nightRankCount(row.wolfPlayers),
  nightRankCount(row.villageWins),nightRankCount(row.villageGames),nightRankRate(row.villageWins,row.villageGames),nightRankCount(row.villageTables),nightRankCount(row.villagePlayers)
 ])):[nightAuditRow([empty])]));
 for(const [key,id] of [['byTableMean','nightRankTableMeanRows'],['byWolfTeamMean','nightRankWolfMeanRows']]){
  const means=available&&Array.isArray(ranks[key])?ranks[key].filter(row=>row&&typeof row==='object').slice().sort((a,b)=>a.level-b.level):[];
  $(id).replaceChildren(...(means.length?means.map(row=>nightAuditRow([row.rank??'未記録',nightRankPoints(row,true),nightRankCount(row.tables),nightRankCount(row.wolfWins),nightRankCount(row.villageWins),nightRankRate(row.wolfWins,row.tables),nightRankRate(row.villageWins,row.tables),nightRankMean(row.wolfMeanPoints),nightRankMean(row.villageMeanPoints)])):[nightAuditRow([empty])]));
 }
}
function renderNightRankComparison(period){
 const all=$('nightRankScope').value!=='human4';
 const groups=(all?[period?.oneWolfRanksAll??period?.oneWolfRanks,period?.twoWolfRanksAll??period?.twoWolfRanks]:[period?.oneWolfRanks,period?.twoWolfRanks]).map((r,i)=>r?.basis==='pre_result_points'&&r.wolves===i+1?r:null);
 const levels=new Map();
 groups.forEach((r,i)=>{for(const row of r?.byPlayerRank??[]){
  if(!levels.has(row.level))levels.set(row.level,{row,sides:[null,null]});
  levels.get(row.level).sides[i]=row;
 }});
 $('nightRankComparisonSummary').textContent=groups.map((r,i)=>'狼'+(i+1)+'人：'+(r?nightRankCount(r.rankKnownTables)+'／'+nightRankCount(r.eligibleTables)+'卓で段位確認（不明 '+nightRankCount(r.unknownRankTables)+'卓）':'未集計')).join(' ／ ');
 $('nightRankComparisonRows').replaceChildren(...(levels.size?[...levels.values()].sort((a,b)=>a.row.level-b.row.level).map(({row,sides})=>nightAuditRow([row.rank,nightRankPoints(row),...sides.flatMap(r=>r?[nightRankCount(r.wolfWins)+'／'+nightRankCount(r.wolfGames),nightRankRate(r.wolfWins,r.wolfGames)]:['—','—'])])):[nightAuditRow(['この期間の段位データはありません。'])]));
}
function renderNightFactionStatistics(){
 const period=nightAuditStats?.periods?.[$('nightAuditPeriod').value];
 renderNightRankComparison(period);renderNightTwoWolfRanks(period?.twoWolfRanks);
 if(!period){
  $('nightFactionMetrics').replaceChildren();$('nightFactionRows').replaceChildren();
  $('nightFactionSummary').textContent='この期間の集計データはまだありません。';return;
 }
 const cells=period.cells??[];
 const all=$('nightRankScope').value!=='human4';
 const metrics=[2,1].map(wolves=>{
  const chosen=cells.filter(c=>(all||c.humans===4)&&c.wolves===wolves),n=chosen.reduce((sum,c)=>sum+c.tables,0),wins=chosen.reduce((sum,c)=>sum+c.wolfWins,0);
  const box=el('div',(all?'AI入り含む':'人間4人')+'・最終人狼'+wolves+'人');box.className='metric';box.append(el('b',nightAuditPercent(n?wins/n:null)),el('span','人狼 '+wins+'勝 ／ '+n+'卓'));return box;
 });
 $('nightFactionMetrics').replaceChildren(...metrics);
 $('nightFactionSummary').textContent='確定配役・退出なし '+period.knownTables+'卓 ／ 配役不明 '+period.unknownWolfTables+'卓 ／ 途中退出 '+period.quitTables+'卓 ／ テスト除外 '+period.excludedTestTables+'卓 ／ 未完了 '+period.unfinishedTables+'卓。集計時刻 '+nightAuditWhen(nightAuditStats.asOf)+'（JST）。';
 const rows=cells.filter(c=>c.tables>0).sort((a,b)=>a.source.localeCompare(b.source)||b.humans-a.humans||b.wolves-a.wolves).map(c=>{
  const row=nightAuditRow([nightAuditSource(c.source),c.humans+'人',c.wolves+'人',c.tables,c.wolfWins,c.villageWins,nightAuditPercent(c.wolfWinRate),nightAuditPercent(c.villageWinRate)]);
  if(c.wolves===2)row.className='audit-wolf2';return row;
 });
 $('nightFactionRows').replaceChildren(...(rows.length?rows:[nightAuditRow(['対象の記録はまだありません。'])]));
 $('nightStatsExport').disabled=false;
 $('nightAuditRetention').textContent='役職・夜の行動・CO・報告・推理・投票方針・投票・勝敗は期限を設けず保存（記録済み '+nightRankCount(nightAuditStats.gameplayArchive?.matches)+'卓）。その他の詳細操作履歴は最大'+nightAuditStats.retentionDays+'日・容量上限まで。旧対局の未収集項目は復元できません。';
}
function nightAuditSeat(match,seat){
 const p=match.participants?.find(p=>p.seat===seat);return '席'+(seat+1)+'（'+(p?.cpu?'CPU':p?.nicknameAtStart||p?.nickname||'名前未記録')+'）';
}
function nightAuditLocal(match,seat,target){return Number.isInteger(target)&&target>=0&&target<4?nightAuditSeat(match,(seat+target)%4):'未記録'}
function nightAuditChoice(match,phase,seat,value){
 if(value===null||value===undefined)return '未記録';
 if(phase===1){if(value===-1)return '行動なし';if(value===4&&match.initial?.[seat]===1)return '中央2枚';return value>=4?'中央'+(value-3):nightAuditLocal(match,seat,value)}
 if(phase===3)return nightAuditCard(value);
 if(phase===4)return String(value).replace(/^[ABC]/,letter=>nightAuditLocal(match,seat,'ABC'.indexOf(letter)+1));
 if(phase===5&&Array.isArray(value))return value.slice(0,3).map((v,j)=>nightAuditLocal(match,seat,j+1)+'：'+(nightAuditGuesses[v]??'不明')).join(' ／ ')+(value[3]?' ／ 最有力 '+nightAuditLocal(match,seat,value[3]):'');
 if(phase===5.5)return value?nightAuditLocal(match,seat,value):'自動確定';
 if(phase===6&&Array.isArray(value))return (value[0]===0?'PPを宣言':nightAuditLocal(match,seat,value[0])+'を白と予想')+' ／ '+nightAuditLocal(match,seat,value[1])+'への投票方針';
 if(phase===7)return value>3?nightAuditLocal(match,seat,value-3)+'に委任':nightAuditLocal(match,seat,value)+'に投票';
 return value===true?'確認':JSON.stringify(value);
}
function renderNightEvents(events,match=null){
 if(!events?.length)return el('p','該当する操作記録はありません。');
 return nightAuditTable(['日時（JST）','操作','参加者','段階','入力元','内容'],events.map(event=>{
  const who=match&&Number.isInteger(event.seat)?nightAuditSeat(match,event.seat):event.nickname??event.playerId??'—';
  const content=el('td');
  if(event.type==='answer'&&match)content.append(el('div',nightAuditChoice(match,event.phase,event.seat,event.payload?.value)));
  if(event.matchId)content.append(el('div','対戦ID：'+event.matchId));
  if(event.queueId)content.append(el('div','待機ID：'+event.queueId));
  if(event.payload&&Object.keys(event.payload).length){const details=el('details');details.append(el('summary','記録された値'));const pre=el('pre',JSON.stringify(event.payload,null,2));pre.className='audit-code';details.append(pre);content.append(details)}
  const row=nightAuditRow([nightAuditWhen(event.at),nightAuditTypes[event.type]??event.type,who,nightAuditPhases[event.phase]??'—',nightAuditSources[event.source]??event.source??'—']);row.append(content);return row;
 }));
}
function renderNightMatchDetail(match,target){
 target.replaceChildren();
 const rows=(match.participants??[]).map(p=>{
  const vote=match.votes?.[p.seat],delegate=match.delegates?.[p.seat],result=match.seatResults?.find(r=>r.seat===p.seat);
  return nightAuditRow(['席'+(p.seat+1),p.cpu?'CPU':p.nicknameAtStart??p.nickname??'未記録',p.playerId??'—',nightAuditCard(match.initial?.[p.seat]),nightAuditCard(match.final?.[p.seat]),Number.isInteger(delegate)?nightAuditSeat(match,delegate):'なし／未記録',Number.isInteger(vote)?nightAuditSeat(match,vote):'未記録',result?(result.quit?'途中退出':result.won?'勝利':'敗北'):'未記録']);
 });
 target.append(nightAuditTable(['席','参加者','運営ID','初期役職','最終役職','委任先','解決後の票','個人勝敗'],rows));
 target.append(el('p','中央の初期配役：'+(match.initial?.length===6?match.initial.slice(4).map(nightAuditCard).join('・'):'未記録')+' ／ 中央の最終配役：'+(match.final?.length===6?match.final.slice(4).map(nightAuditCard).join('・'):'未記録')));
 if(match.coverage!=='full')target.append(el('p',match.source==='legacy'?'旧記録から復元した対局です。発言・提出時刻・CPUの夜情報など、保存されていない項目は未記録です。':'収集開始前の段階や再開前の操作に欠損があります。記録された範囲だけを表示します。'));
 for(const phase of [1,3,4,5,6,7]){
  const values=phase===7?match.rawVotes:match.history?.[phase];if(!Array.isArray(values))continue;
  const details=el('details');details.append(el('summary',nightAuditPhases[phase]+(phase===7?'（委任前の指定）':'')));
  for(let seat=0;seat<4;seat++)details.append(el('p',nightAuditSeat(match,seat)+'：'+nightAuditChoice(match,phase,seat,values[seat])));target.append(details);
 }
 for(const [phase,values,label] of [[5,match.predictionsBeforeNarrowing,'PP絞り込み前の役職予想'],[5.5,match.ppMainChoices,'PP絞り込みの選択']])if(Array.isArray(values)){
  const details=el('details');details.append(el('summary',label));for(let seat=0;seat<4;seat++)details.append(el('p',nightAuditSeat(match,seat)+'：'+nightAuditChoice(match,phase,seat,values[seat])));target.append(details);
 }
 if(Array.isArray(match.notes)){
  const notes=el('details');notes.append(el('summary','各席が夜に得た情報'));
  match.notes.forEach((note,i)=>notes.append(el('p',nightAuditSeat(match,i)+'：'+String(note?.info??'未記録').replace(/^[ABC]/,letter=>nightAuditLocal(match,i,'ABC'.indexOf(letter)+1)))));target.append(notes);
 }
 const events=el('details');events.append(el('summary','提出時刻・退出・段階の履歴（'+(match.events?.length??0)+'件）'),renderNightEvents(match.events,match));target.append(events);
 if(Array.isArray(match.answerActions)){const actions=el('details');actions.append(el('summary','長期保存の回答履歴（'+match.answerActions.length+'件）'),renderNightEvents(match.answerActions,match));target.append(actions);}
}
function renderNightMatch(match){
 const details=el('details');details.className='audit-detail';
 const exclusions=[match.excluded?'テスト除外':'',match.hadQuit?'途中退出あり':''].filter(Boolean).join('・');
 details.append(el('summary',nightAuditWhen(match.endedAt??match.startedAt)+' ｜ '+nightAuditState(match.status)+' ｜ 人間'+match.humans+'人 ｜ 最終人狼'+(match.wolves??'不明')+'人 ｜ '+nightAuditResult(match.winner)+(exclusions?' ｜ '+exclusions:'')));
 const id=el('p','対戦ID：'+match.id+' ／ '+nightAuditSource(match.source));id.className='audit-id';details.append(id);
 for(const p of match.participants??[]){const line=el('p','席'+(p.seat+1)+'：'+(p.cpu?'CPU':p.nicknameAtStart??p.nickname??'未記録')+(p.playerId?' ／ 運営ID '+p.playerId:''));line.className='audit-id';details.append(line)}
 if(!match.detailAvailable){details.append(el('p',match.status==='in_progress'?'進行中の配役・回答は表示しません。':'追加の詳細は未収集、または保存期間・容量上限を過ぎています。'));return details}
 const open=el('button','対局の詳細を確認'),download=el('button','この対局をJSON保存'),target=el('div');open.type=download.type='button';let loaded=null;
 const fetchDetail=async()=>loaded??=(await api('onenight-match',{id:match.id})).match;
 open.onclick=async()=>{open.disabled=true;try{renderNightMatchDetail(await fetchDetail(),target)}catch(e){fail(e)}finally{open.disabled=false}};
 download.onclick=async()=>{download.disabled=true;try{downloadNightJson({format:'manosaba-werewolf-match',schemaVersion:1,exportedAt:new Date().toISOString(),match:await fetchDetail()},'manosaba-werewolf-'+match.id)}catch(e){fail(e)}finally{download.disabled=false}};
 details.append(open,document.createTextNode(' '),download,target);return details;
}
async function loadNightAuditMatches(){
 const seq=++nightAuditSequence,data=await api('onenight-matches',{...nightAuditFilters,offset:nightAuditOffset,limit:50});if(seq!==nightAuditSequence)return;
 nightAuditPageMatches=data.matches??[];$('nightAuditCount').textContent='検索対象 '+data.total+'卓。対戦中の詳細は非表示です。';
 $('nightAuditMatches').replaceChildren(...(nightAuditPageMatches.length?nightAuditPageMatches.map(renderNightMatch):[el('p','該当する対局はありません。')]));
 pager('nightAudit',data.offset,data.total);$('nightAuditExport').disabled=!nightAuditPageMatches.some(m=>m.detailAvailable&&m.status!=='in_progress');$('nightAuditBulkExport').disabled=nightAuditBulkBusy;
}
async function loadNightAuditEvents(){
 const seq=++nightEventSequence,data=await api('onenight-events',{q:nightEventFilter,offset:nightEventOffset,limit:50});if(seq!==nightEventSequence)return;
 nightEventPage=data.events??[];$('nightAuditEvents').replaceChildren(renderNightEvents(nightEventPage));pager('nightEvents',data.offset,data.total);$('nightEventsExport').disabled=!nightEventPage.length;
}
async function loadNightAuditPanel(){
 const jobs=await Promise.allSettled([(async()=>{nightAuditStats=await api('onenight-statistics');renderNightFactionStatistics()})(),loadNightAuditMatches(),loadNightAuditEvents()]);const rejected=jobs.find(job=>job.status==='rejected');if(rejected)throw rejected.reason;
}
function clearNightAuditPanel(){
 nightAuditSequence++;nightEventSequence++;nightAuditBulkBusy=false;nightAuditStats=null;nightAuditPageMatches=[];nightEventPage=[];nightAuditOffset=nightEventOffset=0;nightAuditFilters={};nightEventFilter='';
 for(const id of ['nightFactionMetrics','nightFactionRows','nightRankRows','nightRankComparisonRows','nightRankTableMeanRows','nightRankWolfMeanRows','nightAuditMatches','nightAuditEvents'])$(id).replaceChildren();
 for(const id of ['nightFactionSummary','nightRankSummary','nightRankComparisonSummary','nightAuditCount','nightAuditRetention','nightAuditPage','nightEventsPage'])$(id).textContent='';
 $('nightRankMeans').open=false;
 for(const id of ['nightStatsExport','nightAuditExport','nightAuditBulkExport','nightEventsExport','nightAuditPrev','nightAuditNext','nightEventsPrev','nightEventsNext'])$(id).disabled=true;
 for(const id of ['nightAuditQuery','nightEventQuery','nightAuditHumans','nightAuditWolves'])$(id).value='';
}
$('nightAuditPeriod').onchange=renderNightFactionStatistics;
$('nightRankScope').onchange=renderNightFactionStatistics;
$('nightAuditRefresh').onclick=()=>loadNightAuditPanel().catch(fail);
$('nightStatsExport').onclick=()=>{if(nightAuditStats)downloadNightJson({format:'manosaba-werewolf-faction-statistics',exportedAt:new Date().toISOString(),...nightAuditStats},'manosaba-werewolf-faction-statistics')};
$('nightAuditSearch').onsubmit=event=>{event.preventDefault();nightAuditFilters={q:$('nightAuditQuery').value,humans:$('nightAuditHumans').value,wolves:$('nightAuditWolves').value};nightAuditOffset=0;loadNightAuditMatches().catch(fail)};
$('nightAuditPrev').onclick=()=>{nightAuditOffset=Math.max(0,nightAuditOffset-50);loadNightAuditMatches().catch(fail)};
$('nightAuditNext').onclick=()=>{nightAuditOffset+=50;loadNightAuditMatches().catch(fail)};
$('nightEventSearch').onsubmit=event=>{event.preventDefault();nightEventFilter=$('nightEventQuery').value;nightEventOffset=0;loadNightAuditEvents().catch(fail)};
$('nightEventsPrev').onclick=()=>{nightEventOffset=Math.max(0,nightEventOffset-50);loadNightAuditEvents().catch(fail)};
$('nightEventsNext').onclick=()=>{nightEventOffset+=50;loadNightAuditEvents().catch(fail)};
$('nightEventsExport').onclick=()=>{if(nightEventPage.length)downloadNightJson({format:'manosaba-werewolf-events',schemaVersion:1,exportedAt:new Date().toISOString(),query:nightEventFilter,offset:nightEventOffset,events:nightEventPage},'manosaba-werewolf-events')};
$('nightAuditExport').onclick=async()=>{
 const button=$('nightAuditExport'),candidates=nightAuditPageMatches.filter(m=>m.detailAvailable&&m.status!=='in_progress'),filters={...nightAuditFilters},current=generation;
 if(!candidates.length)return;button.disabled=true;
 try{
  const matches=[];
  for(let index=0;index<candidates.length;index++){
   if(current!==generation)throw Error('stale');status('人狼の対局記録を取得中 '+(index+1)+'／'+candidates.length);
   matches.push((await api('onenight-match',{id:candidates[index].id})).match);
  }
  if(current!==generation)throw Error('stale');downloadNightJson({format:'manosaba-werewolf-investigation',schemaVersion:1,exportedAt:new Date().toISOString(),filters,count:matches.length,matches},'manosaba-werewolf-investigation');status(matches.length+'卓の調査用JSONを保存しました。');
 }catch(e){fail(e)}finally{button.disabled=!nightAuditPageMatches.some(m=>m.detailAvailable&&m.status!=='in_progress')}
};

$('nightAuditBulkExport').onclick=async()=>{
 if(nightAuditBulkBusy)return;
 const button=$('nightAuditBulkExport'),current=generation;
 nightAuditBulkBusy=true;button.disabled=true;status('全対局の分析用記録を取得中…');
 try{
  const data=await api('onenight-analysis-export');
  if(current!==generation)return;
  if(data.format!=='manosaba-werewolf-investigation'||data.scope!=='all-completed-gameplay'||!Array.isArray(data.matches)||data.count!==data.matches.length)throw Error('一括保存用データの形式を確認できませんでした。');
  if(!data.count){status('一括保存できる終了済み対局がありません。');return}
  downloadNightJson(data,'manosaba-werewolf-investigation-all');
  status(data.count+'卓の分析用JSONを一括保存しました。'+(data.skipped?' 読み取れない記録 '+data.skipped+'卓は除外しました。':''));
 }catch(e){fail(e)}finally{if(current===generation){nightAuditBulkBusy=false;button.disabled=false}}
};
