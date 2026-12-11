'use strict';
const $=id=>document.getElementById(id);
let password='',generation=0,interval=null,userOffset=0,historyOffset=0,nickname='',query='',userSeq=0,historySeq=0,trainingSeq=0,trainingData=null;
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
const metrics=[['connected','同時接続（概算）'],['cpuActive','CPU対戦中'],['cpuScreen','CPU戦画面'],['waiting','待機人数'],['rankedWaiting','ランク待機'],['privateWaiting','合言葉待機'],['guestWaiting','ゲスト待機'],['activeMatches','対人対戦組数'],['selectingMatches','選出中の組数'],['battlingMatches','対戦中の組数'],['onlinePlayers','対戦接続人数'],['building','構築中'],['title','タイトル画面']];
async function loadLive(){
 const data=await api('live');characters=data.characters??{};
 $('metrics').replaceChildren(...metrics.map(([key,label])=>{const node=el('div',label);node.className='metric';node.append(el('b',data[key]??'—'));return node}));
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
const outcome={win:'勝利',loss:'敗北',draw:'引き分け'},mode={ranked:'ランダム',private:'合言葉',guest:'ゲスト'};
let characters={};
const team=ids=>(ids??[]).map(id=>characters[id]||id).join('、')||'—';
const statLabels=['H','A','B','C','D','S'];
const pointText=points=>statLabels.map((label,i)=>label+' '+points[i]).join(' / ');
function natureText(nature){
 if(!Array.isArray(nature)||nature.length!==6)return '補正の記録なし';
 return statLabels.map((label,i)=>nature[i]===110?label+'▲':nature[i]===90?label+'▼':'').filter(Boolean).join(' / ')||'補正なし';
}
function renderTraining(){
 const row=trainingData?.characters?.find(c=>c.id===$('trainingCharacter').value);
 const samples=row?.trainingSamples??0,spreads=row?.trainingSpreads??[];
 $('trainingCount').textContent=samples?'育成値を記録できた選出 '+samples+' 件':'育成値の集計はまだありません。';
 $('trainingAverage').textContent=Array.isArray(row?.averagePoints)?'平均配分：'+statLabels.map((label,i)=>label+' '+row.averagePoints[i].toFixed(1)).join(' / '):'';
 $('trainingTable').hidden=!spreads.length;
 $('trainingLimit').textContent=spreads.length>20?'採用数の多い上位20配分を表示しています。全配分は統計JSONで確認できます。':'';
 $('trainingRows').replaceChildren(...spreads.slice(0,20).map((entry,i)=>{
  const tr=el('tr');
  for(const value of [i+1,...entry.points,natureText(entry.nature),entry.rate==null?'—':entry.rate.toFixed(1)+'%',entry.count])tr.append(el('td',value));
  return tr;
 }));
}
async function loadTraining(){
 const seq=++trainingSeq,data=await api('usage');if(seq!==trainingSeq)return;
 const selected=$('trainingCharacter').value;
 trainingData=data;
 $('trainingCharacter').replaceChildren(...data.characters.map(row=>{
  const option=el('option',(row.name||characters[row.id]||row.id)+'（'+(row.trainingSamples??0)+'件）');option.value=row.id;return option;
 }));
 if(data.characters.some(row=>row.id===selected))$('trainingCharacter').value=selected;
 $('trainingDownload').disabled=false;
 renderTraining();
}
function downloadTraining(){
 if(!password||!trainingData)return;
 const url=URL.createObjectURL(new Blob([JSON.stringify(trainingData,null,2)],{type:'application/json;charset=utf-8'}));
 const link=el('a');link.href=url;link.download='manosaba-training-stats.json';document.body.append(link);link.click();link.remove();
 setTimeout(()=>URL.revokeObjectURL(url),1000);
}
function appendBuilds(details,r){
 const section=el('div');section.className='archived-builds';
 section.append(el('strong',r.player+' の登録構築・技・持ち物・育成値'));
 if(!r.ownBuilds?.length){section.append(el('p','この対戦は技・持ち物・育成値の記録がありません。'));details.append(section);return}
 for(const b of r.ownBuilds){
  section.append(el('p',(characters[b.id]||b.id)+(r.ownSelection.includes(b.id)?'（選出）':'')+' ｜ '+b.itemName+' ｜ '+(b.moves.join(' / ')||'技なし')));
  const training=el('p',Array.isArray(b.points)&&b.points.length===6?'育成値：'+pointText(b.points)+' ｜ '+natureText(b.nature):'育成値の記録なし');training.className='muted';section.append(training);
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
function logout(){generation++;trainingSeq++;clearInterval(interval);interval=null;password='';trainingData=null;$('dashboard').hidden=true;$('login').hidden=false;$('password').value='';$('users').replaceChildren();$('records').replaceChildren();$('metrics').replaceChildren();$('trainingCharacter').replaceChildren();$('trainingRows').replaceChildren();$('trainingCount').textContent='';$('trainingAverage').textContent='';$('trainingLimit').textContent='';$('trainingDownload').disabled=true;$('trainingTable').hidden=true;status('ログアウトしました')}
async function refresh(){const jobs=await Promise.allSettled([loadLive(),loadUsers(),loadHistory(),loadTraining()]);const rejected=jobs.find(j=>j.status==='rejected');if(rejected)fail(rejected.reason);else status('')}
$('loginForm').onsubmit=async e=>{e.preventDefault();password=$('password').value;$('password').value='';generation++;status('認証中…');try{await loadLive();$('login').hidden=true;$('dashboard').hidden=false;status('');await refresh();if(password){clearInterval(interval);interval=setInterval(()=>loadLive().catch(fail),10000)}}catch(e){password='';fail(e)}};
$('logout').onclick=logout;$('refresh').onclick=refresh;
$('searchForm').onsubmit=e=>{e.preventDefault();query=$('query').value;userOffset=0;loadUsers().catch(fail)};
$('usersPrev').onclick=()=>{userOffset=Math.max(0,userOffset-50);loadUsers().catch(fail)};
$('usersNext').onclick=()=>{userOffset+=50;loadUsers().catch(fail)};
$('allHistory').onclick=()=>{nickname='';historyOffset=0;loadHistory().catch(fail)};
$('historyPrev').onclick=()=>{historyOffset=Math.max(0,historyOffset-50);loadHistory().catch(fail)};
$('historyNext').onclick=()=>{historyOffset+=50;loadHistory().catch(fail)};
$('trainingCharacter').onchange=renderTraining;
$('trainingDownload').onclick=downloadTraining;
