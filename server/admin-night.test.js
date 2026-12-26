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
