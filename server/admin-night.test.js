import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import {createAdmin} from './admin.js';
import {nightProfiles} from '../hub/night-profiles.mjs';

test('audit endpoints authenticate, hide live answers, and count tables rather than seats',async t=>{
 const password='test-only-night-audit-password';
 const admin=createAdmin({password,live:()=>({now:Date.now()})});
 const server=createServer(async(req,res)=>{if(!await admin(req,res))res.writeHead(404).end()});
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 t.after(()=>new Promise(resolve=>server.close(resolve)));
 const root='http://127.0.0.1:'+server.address().port,headers={Authorization:'Bearer '+password};
 for(const route of ['onenight-statistics','onenight-matches','onenight-match?id=test-audit-http','onenight-events'])assert.equal((await fetch(root+'/admin/'+route)).status,401);
 assert.equal((await fetch(root+'/admin/onenight-statistics',{headers,method:'POST'})).status,405);
 for(const path of ['onenight-matches?wolves=3','onenight-matches?offset=-1','onenight-match?id=%3Cbad%3E','onenight-match'])assert.equal((await fetch(root+'/admin/'+path,{headers})).status,400);
 const script=await fetch(root+'/admin/night-audit.js');assert.equal(script.status,200);assert.match(await script.text(),/loadNightAuditPanel/);
 const actors=[0,1,2,3].map(i=>({id:'audit-http-player-'+i}));actors.forEach((p,i)=>nightProfiles.register(p.id,'記録HTTP'+i));
 const now=Date.now(),game={matchId:'test-audit-http',members:actors,people:actors,first:[4,5,0,1,2,3],history:[],phase:0,end:now,
  startedAt:now-1000,auditCoverage:'full',auditVersion:'test',token:'never-save-this-token',profileKey:'never-save-this-profile-key'};
 nightProfiles.audit.start(game,now-1000,{queueLength:4});
 nightProfiles.audit.event({id:'test-audit-http-answer',matchId:game.matchId,type:'answer',at:now-500,seat:0,playerId:actors[0].id,phase:3,source:'human',payload:{value:1,token:game.token}});
 assert.equal((await fetch(root+'/admin/onenight-match?id='+game.matchId,{headers})).status,404);
 const events=await (await fetch(root+'/admin/onenight-events?matchId='+game.matchId,{headers})).json();assert(!events.events.some(e=>e.type==='answer'));
 const live=await (await fetch(root+'/admin/onenight-matches?q='+game.matchId,{headers})).json();
 assert.equal(live.matches[0].wolves,null);assert(!Object.hasOwn(live.matches[0],'initial'));assert(!Object.hasOwn(live.matches[0],'final'));
 game.phase=8;game.final=game.first.slice();game.history=Array.from({length:8},()=>[true,true,true,true]);game.history[7]=[1,3,2,2];game.rawVotes=[1,3,2,2];game.delegates=[null,null,null,null];
 nightProfiles.audit.snapshot(game,Date.now());nightProfiles.settle(game);
 const response=await fetch(root+'/admin/onenight-match?id='+game.matchId,{headers});assert.equal(response.status,200);assert.match(response.headers.get('cache-control'),/no-store/);
 const detail=await response.json();assert.equal(detail.match.wolves,2);assert.equal(detail.match.winner,'village');assert.equal(detail.match.events.find(e=>e.type==='answer').payload.value,1);
 assert(!JSON.stringify(detail).includes(game.token));assert(!JSON.stringify(detail).includes(game.profileKey));
 const stats=await (await fetch(root+'/admin/onenight-statistics',{headers})).json();const cell=stats.periods.all.cells.find(c=>c.source==='recorded'&&c.humans===4&&c.wolves===2);
 assert.equal(cell.tables,1);assert.equal(cell.villageWins,1);assert.equal(cell.wolfWins,0);assert.equal(stats.periods.all.knownTables,1);
 const list=await (await fetch(root+'/admin/onenight-matches?q='+encodeURIComponent('記録HTTP0')+'&wolves=2&humans=4',{headers})).json();assert.equal(list.total,1);assert.equal(list.matches[0].id,game.matchId);
});

test('audit display renders faction totals and user-controlled names as text',async()=>{
 class Element{
  constructor(tag='div'){this.tagName=tag;this.children=[];this.textContent='';this.value='';this.disabled=false}
  append(...nodes){this.children.push(...nodes)}replaceChildren(...nodes){this.children=[...nodes]}
  set innerHTML(value){throw Error('HTML injection is not permitted: '+value)}
 }
 const html=readFileSync(new URL('./admin.html',import.meta.url),'utf8'),nodes=new Map([...html.matchAll(/id="([^"]+)"/g)].map(m=>[m[1],new Element()]));nodes.get('nightAuditPeriod').value='all';
 const $=id=>{assert(nodes.has(id),'missing element '+id);return nodes.get(id)},el=(tag,value)=>{const n=new Element(tag);if(value!==undefined)n.textContent=String(value);return n};
 const stats={asOf:Date.now(),retentionDays:30,periods:{all:{knownTables:4,unknownWolfTables:1,quitTables:1,excludedTestTables:0,unfinishedTables:0,cells:[
  {source:'recorded',humans:4,wolves:2,tables:2,wolfWins:1,villageWins:1,wolfWinRate:.5,villageWinRate:.5},
  {source:'legacy',humans:4,wolves:2,tables:2,wolfWins:0,villageWins:2,wolfWinRate:0,villageWinRate:1}]}}};
 const match={id:'display-test',source:'recorded',status:'completed',endedAt:Date.now(),humans:4,wolves:2,winner:'village',detailAvailable:true,coverage:'full',participants:[0,1,2,3].map(seat=>({seat,cpu:false,playerId:'id'+seat,nicknameAtStart:seat===0?'<img onerror=alert(1)>':'表示名'+seat})),initial:[4,5,0,1,2,3],final:[4,5,0,1,2,3],history:[],events:[]};
 const context={$,el,Intl,console,generation:1,document:{createTextNode:s=>({textContent:s}),body:new Element('body')},status:()=>{},fail:e=>{throw e},pager:()=>{},
  api:async path=>path==='onenight-statistics'?stats:path==='onenight-matches'?{matches:[match],total:1,offset:0}:path==='onenight-match'?{match}:{events:[],total:0,offset:0}};
 runInNewContext(readFileSync(new URL('./admin-night.js',import.meta.url),'utf8'),context);await context.loadNightAuditPanel();
 const text=node=>[node.textContent??'',...(node.children??[]).map(text)].join(' ');
 assert.match(text($('nightFactionMetrics')),/25\.0％/);assert.match(text($('nightAuditMatches')),/<img onerror=alert\(1\)>/);
 const details=$('nightAuditMatches').children[0],open=details.children.find(n=>n.tagName==='button');await open.onclick();assert.match(text(details),/ナノカ/);assert.match(text(details),/ヒロ/);
 context.clearNightAuditPanel();assert.equal($('nightAuditMatches').children.length,0);assert.equal($('nightStatsExport').disabled,true);
});

test('two-wolf rank display uses pre-result player counts, table means, periods, and clears old data',async()=>{
 class Element{
  constructor(tag='div'){this.tagName=tag;this.children=[];this.textContent='';this.value='';this.disabled=false;this.open=false}
  append(...nodes){this.children.push(...nodes)}replaceChildren(...nodes){this.children=[...nodes]}
  set innerHTML(value){throw Error('HTML injection is not permitted: '+value)}
 }
 const html=readFileSync(new URL('./admin.html',import.meta.url),'utf8');
 const nodes=new Map([...html.matchAll(/id="([^"]+)"/g)].map(m=>[m[1],new Element()]));
 const $=id=>{assert(nodes.has(id),'missing element '+id);return nodes.get(id)};
 const el=(tag,value)=>{const n=new Element(tag);if(value!==undefined)n.textContent=String(value);return n};
 const text=node=>[node.textContent??'',...(node.children??[]).map(text)].join(' ');
 const values=row=>row.children.map(cell=>cell.textContent);
 const base={knownTables:6,unknownWolfTables:0,quitTables:0,excludedTestTables:0,unfinishedTables:0,cells:[
  {source:'recorded',humans:4,wolves:2,tables:6,wolfWins:2,villageWins:4,wolfWinRate:1/3,villageWinRate:2/3}]};
 const ranks={basis:'pre_result_points',humans:4,wolves:2,eligibleTables:6,rankKnownTables:5,unknownRankTables:1,
  byPlayerRank:[
   {level:10,rank:'初段',minPoints:1000,maxPoints:1099,wolfGames:2,wolfWins:2,wolfTables:2,wolfPlayers:2,villageGames:5,villageWins:3,villageTables:4,villagePlayers:4},
   {level:0,rank:'10級',minPoints:null,maxPoints:99,wolfGames:8,wolfWins:2,wolfTables:5,wolfPlayers:3,villageGames:5,villageWins:3,villageTables:4,villagePlayers:2}],
  byTableMean:[{level:0,rank:'10級',minPoints:null,maxPoints:99,tables:3,wolfWins:1,villageWins:2,wolfMeanPoints:12.25,villageMeanPoints:77.75},{level:10,rank:'初段',minPoints:1000,maxPoints:1099,tables:2,wolfWins:1,villageWins:1,wolfMeanPoints:0,villageMeanPoints:null}],
  byWolfTeamMean:[{level:0,rank:'10級',minPoints:null,maxPoints:99,tables:4,wolfWins:1,villageWins:3,wolfMeanPoints:-5.25,villageMeanPoints:70.5},{level:10,rank:'初段',minPoints:1000,maxPoints:1099,tables:1,wolfWins:1,villageWins:0}]};
 const recent={...ranks,eligibleTables:1,rankKnownTables:1,unknownRankTables:0,
  byPlayerRank:[{level:10,rank:'初段',minPoints:1000,maxPoints:1099,wolfGames:2,wolfWins:2,wolfTables:1,wolfPlayers:2,villageGames:2,villageWins:0,villageTables:1,villagePlayers:2}],
  byTableMean:[{level:10,rank:'初段',minPoints:1000,maxPoints:1099,tables:1,wolfWins:1,villageWins:0}],
  byWolfTeamMean:[{level:10,rank:'初段',minPoints:1000,maxPoints:1099,tables:1,wolfWins:1,villageWins:0}]};
 let stats={asOf:Date.now(),retentionDays:30,periods:{all:{...base,twoWolfRanks:ranks},'24h':{...base,twoWolfRanks:recent},'7d':{...base,twoWolfRanks:{...ranks,eligibleTables:0,rankKnownTables:0,unknownRankTables:0,byPlayerRank:[],byTableMean:[],byWolfTeamMean:[]}}}};
 $('nightAuditPeriod').value='all';
 const context={$,el,Intl,console,generation:1,document:{createTextNode:s=>({textContent:s}),body:new Element('body')},status:()=>{},fail:e=>{throw e},pager:()=>{},
  api:async path=>path==='onenight-statistics'?stats:path==='onenight-matches'?{matches:[],total:0,offset:0}:{events:[],total:0,offset:0}};
 runInNewContext(readFileSync(new URL('./admin-night.js',import.meta.url),'utf8'),context);
 await context.loadNightAuditPanel();
 assert.match(text($('nightRankSummary')),/対象 6卓.*確認できた 5卓.*段位不明 1卓/);
 assert.deepEqual(values($('nightRankRows').children[0]),['10級','100 pt未満（旧負ptを含む）','2','8','25.0％','5','3','3','5','60.0％','4','2']);
 assert.deepEqual(values($('nightRankTableMeanRows').children[0]),['10級','100 pt未満（旧負ptを含む）','3','1','2','33.3％','66.7％','12.3','77.8']);
 assert.deepEqual(values($('nightRankWolfMeanRows').children[0]),['10級','100 pt未満（旧負ptを含む）','4','1','3','25.0％','75.0％','-5.3','70.5']);
 assert.deepEqual(values($('nightRankTableMeanRows').children[1]).slice(-2),['0.0','—']);
 assert.match(html,/勝敗反映前.*現在の段位は使いません/);
 assert.match(html,/延べ件数は独立した卓数ではありません/);
 assert.match(html,/相方・相手の段位差は未調整/);
 assert.match(html,/100ptごとに降級を防ぐ下限があるため、段位は実力だけでなくプレイ量も反映します/);
 assert.equal([...html.matchAll(/<th>狼側平均pt<\/th><th>村側平均pt<\/th>/g)].length,2);

 $('nightAuditPeriod').value='24h';$('nightAuditPeriod').onchange();
 assert.equal($('nightRankRows').children.length,1);
 assert.deepEqual(values($('nightRankRows').children[0]),['初段','1000〜1099 pt','2','2','100.0％','1','2','0','2','0.0％','1','2']);
 assert.deepEqual(values($('nightRankTableMeanRows').children[0]).slice(2),['1','1','0','100.0％','0.0％','—','—']);
 assert.equal(text($('nightRankRows')).includes('10級'),false);
 $('nightAuditPeriod').value='7d';$('nightAuditPeriod').onchange();
 assert.match(text($('nightRankRows')),/データはまだありません/);
 assert.match(text($('nightRankTableMeanRows')),/データはまだありません/);

 // An older API can still render faction totals without a rank payload.
 stats={asOf:Date.now(),retentionDays:30,periods:{all:base}};
 $('nightAuditPeriod').value='all';await context.loadNightAuditPanel();
 assert.match(text($('nightFactionMetrics')),/33\.3％/);
 assert.match(text($('nightRankSummary')),/データはまだありません/);
 assert.equal(text($('nightRankRows')).includes('100.0％'),false);
 assert.match(text($('nightRankWolfMeanRows')),/データはまだありません/);
 $('nightAuditPeriod').value='24h';$('nightAuditPeriod').onchange();
 assert.equal($('nightFactionMetrics').children.length,0);
 assert.match(text($('nightRankRows')),/データはまだありません/);
 $('nightRankMeans').open=true;
 context.clearNightAuditPanel();
 for(const id of ['nightRankRows','nightRankTableMeanRows','nightRankWolfMeanRows'])assert.equal($(id).children.length,0);
 assert.equal($('nightRankSummary').textContent,'');assert.equal($('nightRankMeans').open,false);
});
