import test from 'node:test';
import assert from 'node:assert/strict';
import {roster,struggle} from '../src/data.js';
import {learnableMoves,normalizeLoadout,removeRetiredMoves} from '../src/build-loadout.js';
import {calculateTrainingStats} from '../src/training.js';
import {makeTeam,startSequence,resolveSequence,damage,canUseMove,damageRange} from '../src/battle.js';
import {cpuVariants} from '../src/cpu-core.js';
const coco=roster.find(c=>c.id==='coco');
const get=(id,name)=>{const m=learnableMoves(roster.find(c=>c.id===id)).find(m=>m.name===name);assert(m,id+' '+name);return m};
const action=index=>({kind:'move',index});
const play=(s,a=0,b=0)=>resolveSequence(s,action(a),()=>.5,{pvp:true,exactActions:true,opponentAction:action(b)}).at(-1).state;
const team=(id,options={})=>makeTeam([id],{[id]:options})[0];
function fixture(id='noa',own=['がむしゃら','かげうち','みがわり','かなしばり'],foe=['ムーンフォース','まもる'],item=null,enemyItem=null){
 return startSequence(['coco'],[id],null,{pvp:true,playerBuilds:{coco:{item,moves:own.map(n=>get('coco',n))}},cpuBuilds:{[id]:{item:enemyItem,moves:foe.map(n=>get(id,n))}}}).at(-1).state;
}
test('normal HP restored and HP training matters',()=>{
 assert.deepEqual(coco.base,[65,75,60,48,60,80]);assert.equal(coco.fixedHp,undefined);assert.equal(coco.ability,'せんりがん');
 for(let h=0;h<=32;h++){const points=[h,0,0,0,0,32],nature=[100,100,100,90,100,110];const hp=140+h;assert.equal(calculateTrainingStats(coco,{points,nature})[0],hp);const c=team('coco',{points,nature});assert.equal(c.hp,hp);assert.equal(c.maxHp,hp);assert.equal(c.stats[0],hp);assert.equal(c.stats[5],145);}

});
test('S80 Coco no longer outspeeds max-speed Hiro even with Speed-boost nature',()=>{
 const cocoFast=team('coco',{points:[0,0,2,0,32,32],nature:[100,100,100,90,100,110]});
 const hiroFast=team('hiro',{points:[2,32,0,0,0,32],nature:[100,110,100,90,100,100]});
 assert.equal(cocoFast.stats[5],145);
 assert.equal(hiroFast.stats[5],147);
 assert(cocoFast.stats[5]<hiroFast.stats[5]);
});
test('all 18 attacking types: neutral and resisted damage halved, weakness unchanged',()=>{
 const d=team('coco'),a=team('ema',{ability:null});
 for(const type of ['normal','fire','water','electric','grass','ice','fighting','poison','ground','flying','psychic','bug','rock','ghost','dragon','dark','steel','fairy']){
  const m={name:type,type,category:'physical',power:80,accuracy:100};
  const raw=damage(a,{...d,ability:null},m),actual=damage(a,d,m);
  const weak=['ground','bug','ghost','dark'].includes(type);
  assert.equal(actual,weak?raw:Math.max(1,Math.floor(raw/2)),type);
 }
 const neutral={name:'neutral',type:'normal',category:'physical',power:80};
 assert.equal(damage({...a,ability:'むこせい'},d,neutral),Math.floor(damage({...a,ability:'むこせい'},{...d,ability:null},neutral)/2));
 assert(damage(a,d,struggle)>0);
 assert.equal(damage(a,d,{type:'ghost',category:'special',fixedDamage:50}),50);
 assert.equal(damage(a,d,{type:'normal',category:'physical',fixedDamage:50}),25);
 assert.equal(damage(a,d,{type:'ice',category:'special',ohko:true}),Math.floor(d.hp/2));
 const indirect={...neutral,indirect:true};
 assert.equal(damage(a,d,indirect),damage(a,{...d,ability:null},indirect));

});
test('Noa attack is halved, Nanoka ghost coverage remains effective',()=>{
 const s=fixture('noa',['がむしゃら'],['ムーンフォース']),before=s.teams[0][0].hp;
 const n=play(s);assert(n.teams[0][0].hp>0&&n.teams[0][0].hp<before);
 assert.equal(n.teams[0][0].revealedAbility,true);
 assert(n.logs.some(l=>l.includes('せんりがん！')));
 const c=team('coco'),nanoka=team('nanoka'),ghost=get('nanoka','かげぬい');
 assert.equal(damage(nanoka,c,ghost),damage(nanoka,{...c,ability:null},ghost));

});
test('Endeavor HP difference, ghost immunity, Protect, substitute',()=>{
 for(const hp of [1,2,50]){let s=fixture('noa',['がむしゃら'],['めいそう']);s.teams[0][0].hp=hp;let n=play(s);assert.equal(n.teams[1][0].hp,hp);assert.equal(n.teams[0][0].hp,hp);}
 let s=fixture('nanoka',['がむしゃら'],['まもる','つるぎのまい']);s.teams[1][0].stats[5]=1;let n=play(s,0,1);assert.equal(n.teams[1][0].hp,n.teams[1][0].maxHp);
 s=fixture();n=play(s,0,1);assert.equal(n.teams[1][0].hp,n.teams[1][0].maxHp);
 s=fixture();s.teams[1][0].subHp=20;n=play(s);assert.equal(n.teams[1][0].hp,n.teams[1][0].maxHp);assert.equal(n.teams[1][0].subHp,0);
 s=fixture();s.teams[1][0].hp=1;n=play(s);assert.equal(n.teams[1][0].hp,1);

});
test('Focus Sash survives one weak hit',()=>{
 const n=play(fixture('nanoka',['かげうち'],['かげぬい'],'sash'));assert.equal(n.teams[0][0].hp,1);assert.equal(n.teams[0][0].item,null);
 const end=play(n);assert.equal(end.teams[0][0].hp,0);
});
test('Leftovers heals normally but does not perpetually fund substitute',()=>{
 let s=fixture('hiro',['みがわり'],['ドリルライナー'],'leftovers');s.teams[1][0].stats[5]=1;
 const hp=s.teams[0][0].hp;const cost=Math.floor(hp/4),recovery=Math.max(1,Math.floor(hp/16));
 s=play(s);assert.equal(s.teams[0][0].subHp,0);assert.equal(s.teams[0][0].hp,hp-cost+recovery);
 const before=s.teams[0][0].hp;s=play(s);assert(s.teams[0][0].hp<before);
});
test('Stealth Rock, poison and sound bypass defensive ability',()=>{
 let s=startSequence(['ema','coco'],['noa'],null,{playerBuilds:{coco:{item:null}},cpuBuilds:{noa:{moves:[get('noa','まもる')],item:null}}}).at(-1).state;
 s.stealthRock[0]=true;const hp=s.teams[0][1].maxHp;
 let n=resolveSequence(s,{kind:'switch',index:1},()=>.5,{pvp:true,opponentAction:action(0)}).at(-1).state;
 assert.equal(n.teams[0][1].hp,hp-Math.floor(hp/8));
 n=play(fixture('anan',['まもる'],['どくどく']));assert.equal(n.teams[0][0].status,null);
 s=fixture('anan',['がむしゃら'],['どくどく']);n=play(s);assert.equal(n.teams[0][0].status,'toxic');assert(n.teams[0][0].hp<s.teams[0][0].hp);
 s=fixture('anan',['みがわり'],['むしのさざめき'],'leftovers');n=play(s);assert(n.teams[0][0].hp<s.teams[0][0].hp);

});
test('Disable same-turn block, expiry and other moves',()=>{
 let s=fixture('hiro',['かなしばり','まもる'],['ドリルライナー','まもる']);s.teams[1][0].stats[5]=1;s.teams[1][0].lastMove=0;
 const pp=s.teams[1][0].pp[0];let n=play(s);let d=n.teams[1][0];assert.equal(d.disableTurns,3);assert.equal(d.disabledMove,0);assert.equal(d.pp[0],pp);assert.equal(n.teams[0][0].hp,s.teams[0][0].maxHp);
 assert(!canUseMove(d,0));assert(canUseMove(d,1));
 for(let i=0;i<3;i++)n=play(n,0,1);
 assert.equal(n.teams[1][0].disableTurns,0);assert(canUseMove(n.teams[1][0],0));
});
test('Disable respects Protect, excludes Struggle, handles choice lock',()=>{
 let s=fixture('hiro',['かなしばり'],['ドリルライナー','まもる']);s.teams[1][0].lastMove=0;
 let n=play(s,0,1);assert.equal(n.teams[1][0].disableTurns,0);
 s.teams[1][0].lastMove=-1;s.teams[1][0].moves=[get('hiro','まもる')];s.teams[1][0].pp=[16];n=play(s,0,0);assert.equal(n.teams[1][0].disableTurns,0);
 const d=team('hiro',{item:'band',moves:[get('hiro','ドリルライナー'),get('hiro','まもる')]});d.lockedMove=0;d.disabledMove=0;d.disableTurns=3;assert(canUseMove(d,-1));
});
test('only retired move slot removed, CPU sets legal',()=>{
 const party={ids:['coco'],loadouts:{coco:{ability:'きまぐれ',item:'leftovers',moves:['せんりがん','つけあがる','みがわり','まもる']}}};
 const repaired=removeRetiredMoves(party);assert.deepEqual(repaired.party.loadouts.coco.moves,[null,'つけあがる','みがわり','まもる']);assert.equal(repaired.removed.length,1);assert.equal(normalizeLoadout(coco,repaired.party.loadouts.coco).ability,'せんりがん');
 for(const name of ['がむしゃら','かなしばり','かげうち','まもる','みがわり','なまける','つけあがる'])get('coco',name);
 assert(!learnableMoves(coco).some(m=>m.name==='せんりがん'));
 assert(cpuVariants('coco').every(c=>c.moves.length===4&&c.moves.every(Boolean)));
});
test('damage preview reflects Clairvoyance reduction',()=>{
 let s=fixture();const a=s.teams[1][0],d=s.teams[0][0];const preview=damageRange(s,a,d,a.moves[0]);
 assert.equal(preview.label,'せんりがん半減');assert(preview.min>0);
 assert(damageRange(s,team('sherry'),d,get('sherry','じしん')).min>0);
});

test('six CPU variants have unique held items and no HP investment in main set',()=>{
 const sets=cpuVariants('coco');assert.equal(new Set(sets.map(c=>c.item)).size,6);assert.equal(sets[0].points[0],0);
});
test('Struggle now deals reduced damage and still causes recoil; switching clears Disable',()=>{
 let s=fixture('noa',['ちょうはつ'],['ムーンフォース']);s.teams[1][0].pp[0]=0;
 let n=play(s,0,-1);assert(n.teams[0][0].hp<s.teams[0][0].hp);assert(n.teams[1][0].hp<s.teams[1][0].hp);
 s=startSequence(['coco'],['hiro','noa'],null,{playerBuilds:{coco:{moves:[get('coco','みがわり')]}},cpuBuilds:{hiro:{moves:[get('hiro','ドリルライナー')]}}}).at(-1).state;
 s.teams[1][0].disableTurns=3;s.teams[1][0].disabledMove=0;
 n=resolveSequence(s,action(0),()=>.5,{pvp:true,opponentAction:{kind:'switch',index:1}}).at(-1).state;
 assert.equal(n.teams[1][0].disableTurns,0);assert.equal(n.teams[1][0].disabledMove,null);

});
