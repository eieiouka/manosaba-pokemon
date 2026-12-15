import test from 'node:test';
import assert from 'node:assert/strict';
import {recordUsage,restoreRecentUsageWindow,usageWindowView,publicUsageWindowView,adminAbilityUsageView,validateUsage} from './usage.js';
const left=['coco','margo','noa','ema','hiro','sherry'],right=['anan','arisa','hanna','miria','reia','nanoka'];
const teams=[left,right],selection=teams.map(t=>t.slice(0,3));
const makeMatch=(id,ability,other='いたずらごころ')=>{
 const builds=teams.map(ids=>Object.fromEntries(ids.map(id=>[id,{ability:id==='coco'?ability:id==='margo'?other:'てんねん',item:'sash',moves:[{name:'たいあたり'}]}])));
 return {id,rated:true,players:teams.map((ids,i)=>({party:{ids,builds:builds[i]}})),selections:selection,state:{teams:selection.map((ids,i)=>ids.map(id=>({id,ability:'changed-in-battle',item:null,moves:builds[i][id].moves})))}};
};
const view=(db,id)=>usageWindowView(db).characters.find(c=>c.id===id);
const history=(match,side,time)=>({id:match.id,finishedAt:time,mode:'ranked',reason:'対戦終了',turns:3,
 ownTeam:teams[side],opponentTeam:teams[1-side],ownSelection:selection[side],
 ownBuilds:teams[side].map(id=>({id,moves:['たいあたり'],item:'sash',ability:match.players[side].party.builds[id].ability}))});
test('selected loadout abilities are kept even if never activated or changed later',()=>{
 const one=recordUsage(undefined,makeMatch('first','せんりがん'),10);
 const two=recordUsage(one,makeMatch('second','やつあたり'),20);
 validateUsage(two);const coco=view(two,'coco');
 assert.equal(coco.abilitySamples,2);
 assert.deepEqual(coco.abilities.map(a=>[a.name,a.count,a.rate]).sort(),[['せんりがん',1,50],['やつあたり',1,50]]);
 assert.equal(two.characters.coco.abilitySamples,2);
 assert.equal(view(two,'ema').abilitySamples,0);
 assert.equal(recordUsage(two,{...makeMatch('private','やつあたり'),rated:false},30),two);
});
test('restore original ability from matching past history without altering item/selection counts',()=>{
 const match=makeMatch('past','せんりがん','サイコメイカー');
 const old=recordUsage(undefined,match,10);
 for(const team of old.recent100[0].teams)for(const c of team.selected)delete c.ability;
 for(const row of Object.values(old.characters)){delete row.abilities;delete row.abilitySamples}
 const histories={one:{history:[history(match,0,10)]},two:{history:[history(match,1,10)]}};
 const restored=restoreRecentUsageWindow(old,histories);
 validateUsage(restored);
 assert.deepEqual(view(restored,'coco').abilities,[{name:'せんりがん',count:1,rate:100}]);
 assert.equal(view(restored,'margo').abilities[0].name,'サイコメイカー');
 assert.deepEqual(view(restored,'coco').items,view(old,'coco').items);
 assert.equal(restored.matches,old.matches);
 assert.equal(restoreRecentUsageWindow(restored,histories),restored);
 assert.equal(old.recent100[0].teams[0].selected[0].ability,undefined);
});
test('unknown legacy ability stays unknown; one-sided record and explicit no ability are supported',()=>{
 const match=makeMatch('legacy',null);
 const old=recordUsage(undefined,match,10);
 for(const team of old.recent100[0].teams)for(const c of team.selected)delete c.ability;
 const h=history(match,0,10);
 delete h.ownBuilds.find(b=>b.id==='margo').ability;
 const restored=restoreRecentUsageWindow(old,{one:{history:[h]}});
 assert.deepEqual(view(restored,'coco').abilities,[{name:'特性なし',count:1,rate:100}]);
 assert.equal(view(restored,'margo').abilitySamples,0);
 assert.equal(view(restored,'anan').abilitySamples,0);
 const other=history(match,1,10);delete other.ownBuilds[0].ability;
 const paired=restoreRecentUsageWindow(old,{one:{history:[h]},two:{history:[other]}});
 assert.equal(view(paired,'anan').abilitySamples,0);
 assert.equal(view(paired,'margo').abilitySamples,0);
});
test('reconstructed ranked matches retain historical abilities and expired/excluded rows do not enter rates',()=>{
 const match=makeMatch('past','せんりがん');
 const players={left:{history:[history(match,0,10)]},right:{history:[history(match,1,10)]}};
 const db=restoreRecentUsageWindow(undefined,players);
 assert.equal(view(db,'coco').abilities[0].name,'せんりがん');
 assert.equal(usageWindowView(restoreRecentUsageWindow(db,players,['past'])).matches,0);
 let rolled=db;
 for(let i=0;i<100;i++)rolled=recordUsage(rolled,makeMatch('new-'+i,'やつあたり'),20+i);
 assert.equal(usageWindowView(rolled).matches,100);
 assert.deepEqual(view(rolled,'coco').abilities,[{name:'やつあたり',count:100,rate:100}]);
});

test('retired ability names and counts stay in admin statistics, not public statistics',()=>{
 const old=recordUsage(undefined,makeMatch('old','せんりがん','サイコメイカー'),10);
 const data=recordUsage(old,makeMatch('new','やつあたり'),20);
 const publicCoco=publicUsageWindowView(data).characters.find(c=>c.id==='coco');
 assert.equal(publicCoco.selected,2);
 assert.equal(publicCoco.abilitySamples,1);
 assert.deepEqual(publicCoco.abilities,[{name:'やつあたり',count:1,rate:100}]);
 const privateCoco=adminAbilityUsageView(data).characters.find(c=>c.id==='coco');
 assert.equal(privateCoco.abilitySamples,2);
 assert.deepEqual(privateCoco.abilities.map(a=>[a.name,a.count,a.rate,a.current]).sort(),[['せんりがん',1,50,false],['やつあたり',1,50,true]]);
 assert.equal(data.recent100[0].teams[0].selected[0].ability,'せんりがん');
});
