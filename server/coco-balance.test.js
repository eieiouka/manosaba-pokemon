import test from 'node:test';
import assert from 'node:assert/strict';
import {roster,struggle} from '../src/data.js';
import {learnableMoves,normalizeLoadout,removeRetiredMoves} from '../src/build-loadout.js';
import {calculateTrainingStats} from '../src/training.js';
import {makeTeam,startSequence,resolveSequence,damage,canUseMove,damageRange,rankedStat} from '../src/battle.js';
import {cpuVariants} from '../src/cpu-core.js';
import {onlineDamageRange} from '../src/online-damage.js';
const coco=roster.find(c=>c.id==='coco');
const get=(id,name)=>{const m=learnableMoves(roster.find(c=>c.id===id)).find(m=>m.name===name);assert(m,id+' '+name);return m};
const action=index=>({kind:'move',index});
const play=(s,a=0,b=0)=>resolveSequence(s,action(a),()=>.5,{pvp:true,exactActions:true,opponentAction:action(b)}).at(-1).state;
const team=(id,options={})=>makeTeam([id],{[id]:options})[0];
function fixture(id='noa',own=['がむしゃら','かげうち','みがわり','かなしばり'],foe=['ムーンフォース','まもる'],item=null,enemyItem=null){
 return startSequence(['coco'],[id],null,{pvp:true,playerBuilds:{coco:{item,moves:own.map(n=>get('coco',n))}},cpuBuilds:{[id]:{item:enemyItem,moves:foe.map(n=>get(id,n))}}}).at(-1).state;
}
test('normal HP restored and HP training matters',()=>{
 assert.deepEqual(coco.base,[70,150,10,10,10,150]);assert.equal(coco.fixedHp,undefined);assert.equal(coco.ability,'やつあたり');
 for(let h=0;h<=32;h++){const points=[h,0,0,0,0,32],nature=[100,100,100,90,100,110];const hp=145+h;assert.equal(calculateTrainingStats(coco,{points,nature})[0],hp);const c=team('coco',{points,nature});assert.equal(c.hp,hp);assert.equal(c.maxHp,hp);assert.equal(c.stats[0],hp);assert.equal(c.stats[5],222);}

});
test('S150 Coco has a 1.5x status Speed multiplier',()=>{
 const cocoFast=team('coco',{points:[0,0,2,0,32,32],nature:[100,100,100,90,100,110]});
 assert.equal(cocoFast.stats[5],222);
 assert.equal(rankedStat(cocoFast,5),222);
 cocoFast.status='burn';assert.equal(rankedStat(cocoFast,5),333);
 cocoFast.status='poison';assert.equal(rankedStat(cocoFast,5),333);
 cocoFast.status='paralysis';assert.equal(rankedStat(cocoFast,5),166);
});
test('Coco attack doubles and speed increases by 1.5x during status, without burn damage reduction',()=>{
 const c=team('coco',{item:null}),d=team('noa',{item:null}),move=get('coco','つじぎり');
 const base=damage(c,d,move,100,false,false);
 const baseAtk=rankedStat(c,1),baseSpeed=rankedStat(c,5);
 c.status='burn';
 assert.equal(rankedStat(c,1),baseAtk*2);
 assert.equal(rankedStat(c,5),Math.floor(baseSpeed*1.5));
 assert(damage(c,d,move,100,false,false)>=base*1.9);
 c.status='poison';assert.equal(rankedStat(c,1),baseAtk*2);
 c.status=null;assert.equal(rankedStat(c,5),baseSpeed);
});
test('Coco no longer halves neutral damage and Clairvoyance is a protection move',()=>{
 const d=team('coco',{item:null}),a=team('ema',{ability:null,item:null});
 const move={name:'normal',type:'normal',category:'physical',power:80,accuracy:100};
 assert.equal(damage(a,d,move),damage(a,{...d,ability:null},move));
 const vision=get('coco','せんりがん');
 assert.equal(vision.type,'psychic');assert.equal(vision.category,'status');
 assert.equal(vision.power,0);assert.equal(vision.accuracy,100);assert.equal(vision.pp,16);assert.equal(vision.priority,4);assert(vision.protect);
 assert.equal(vision.lowerDefChance,undefined);assert.equal(vision.lowerSpDChance,undefined);
 assert(vision.revealItem);
 assert(damage(a,d,struggle)>0);
});
test('Clairvoyance protects, reveals held item and activates Flame Orb without damage or stat drops',()=>{
 const s=fixture('noa',['せんりがん','まもる'],['ムーンフォース'],'flameOrb','leftovers');
 const n=play(s),a=n.teams[0][0],d=n.teams[1][0];
 assert.equal(a.hp,s.teams[0][0].hp);assert.equal(a.status,'burn');
 assert.equal(d.hp,s.teams[1][0].hp);assert.equal(d.revealedItem,'leftovers');
 assert(n.logs.some(l=>l.includes('持ち物はたべのこし')));
 assert.equal(d.stages[2],0);assert.equal(d.stages[4],0);
 const again=play(n,1,0);assert(again.teams[0][0].hp<a.hp);assert.equal(again.teams[0][0].protectStreak,0);
 const reverse=play(s,1,0);assert.equal(reverse.teams[1][0].revealedItem,null);
 const failed=play(reverse,0,0);assert.equal(failed.teams[1][0].revealedItem,null);assert(failed.teams[0][0].hp<reverse.teams[0][0].hp);
 const empty=play(fixture('noa',['せんりがん'],['ムーンフォース']));
 assert(empty.logs.some(l=>l.includes('持ち物を持っていなかった')));
});
test('Endeavor HP difference, ghost immunity, Protect, substitute',()=>{
 for(const hp of [1,2,50]){let s=fixture('noa',['がむしゃら'],['めいそう']);s.teams[0][0].hp=hp;let n=play(s);assert.equal(n.teams[1][0].hp,hp);assert.equal(n.teams[0][0].hp,hp);}
 let s=fixture('nanoka',['がむしゃら'],['まもる','つるぎのまい']);s.teams[1][0].stats[5]=1;let n=play(s,0,1);assert.equal(n.teams[1][0].hp,n.teams[1][0].maxHp);
 s=fixture();n=play(s,0,1);assert.equal(n.teams[1][0].hp,n.teams[1][0].maxHp);
 s=fixture();s.teams[1][0].subHp=20;n=play(s);assert.equal(n.teams[1][0].hp,n.teams[1][0].maxHp);assert.equal(n.teams[1][0].subHp,0);
 s=fixture();s.teams[1][0].hp=1;n=play(s);assert.equal(n.teams[1][0].hp,1);

});
test('Focus Sash survives one otherwise lethal hit',()=>{
 const s=fixture('nanoka',['かげうち'],['かげぬい'],'sash');
 const target=s.teams[0][0],attacker=s.teams[1][0];attacker.stats[1]*=2;
 assert(damage(attacker,target,attacker.moves[0],85)>=target.maxHp);
 const n=play(s);assert.equal(n.teams[0][0].hp,1);assert.equal(n.teams[0][0].item,null);
 const end=play(n);assert.equal(end.teams[0][0].hp,0);
});
test('Leftovers heals normally but does not perpetually fund substitute',()=>{
 let s=fixture('hiro',['みがわり'],['ドリルライナー'],'leftovers');s.teams[1][0].stats[5]=1;
 const hp=s.teams[0][0].hp;const cost=Math.floor(hp/4),recovery=Math.max(1,Math.floor(hp/16));
 s=play(s);assert.equal(s.teams[0][0].subHp,0);assert.equal(s.teams[0][0].hp,hp-cost+recovery);
 const before=s.teams[0][0].hp;s=play(s);assert(s.teams[0][0].hp<before);
});
test('Stealth Rock, poison and sound have ordinary effects',()=>{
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
 const party={ids:['coco'],loadouts:{coco:{ability:'せんりがん',item:'leftovers',moves:['サンダーキック','つけあがる','みがわり','まもる']}}};
 const repaired=removeRetiredMoves(party);assert.deepEqual(repaired.party.loadouts.coco.moves,[null,'つけあがる','みがわり','まもる']);assert.equal(repaired.removed.length,1);assert.equal(normalizeLoadout(coco,repaired.party.loadouts.coco).ability,'やつあたり');
 for(const name of ['がむしゃら','かなしばり','かげうち','まもる','みがわり','なまける','つけあがる'])get('coco',name);
 assert(learnableMoves(coco).some(m=>m.name==='せんりがん'));
  for(const name of ['つじぎり','アクロバット'])get('coco',name);
 assert(cpuVariants('coco').every(c=>c.moves.length===4&&c.moves.every(Boolean)));
});
test('Coco loses U-turn and X-Scissor while existing saved slots are repaired',()=>{
 for(const name of ['とんぼがえり','シザークロス'])assert(!learnableMoves(coco).some(m=>m.name===name),name);
 const saved={ids:['coco'],loadouts:{coco:{item:'flameOrb',ability:'やつあたり',moves:['とんぼがえり','つじぎり','シザークロス','せんりがん']}}};
 const {party,removed}=removeRetiredMoves(saved);
 assert.deepEqual(removed.map(x=>x.move),['とんぼがえり','シザークロス']);
 assert.deepEqual(party.loadouts.coco.moves,[null,'つじぎり',null,'せんりがん']);
 assert.equal(party.loadouts.coco.item,'flameOrb');
 assert.equal(party.loadouts.coco.ability,'やつあたり');
 assert.deepEqual(party.updateRemovedSlots.coco,[0,2]);
 assert(learnableMoves(roster.find(c=>c.id==='hiro')).some(m=>m.name==='とんぼがえり'));
});
test('damage preview uses normal effectiveness',()=>{
 let s=fixture();const a=s.teams[1][0],d=s.teams[0][0];const preview=damageRange(s,a,d,a.moves[0]);
 assert.notEqual(preview.label,'せんりがん半減');assert(preview.min>0);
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

test('Acrobatics doubles base power only when actually holding no item',()=>{
 const c=team('coco',{item:null}),d=team('noa',{item:null});
 const move=get('coco','アクロバット');
 const free=damage(c,d,move,100,false,false);
 const held=damage({...c,item:'leftovers'},d,move,100,false,false);
 assert(free>held*1.8);
});
test('Magic Room suppresses held item effects and can be canceled',()=>{
 const move=get('margo','マジックルーム');
 const rock=get('margo','ステルスロック');
 assert(move.magicRoom&&rock.stealthRock);
 const s=startSequence(['margo'],['hiro'],null,{pvp:true,playerBuilds:{margo:{item:'leftovers',moves:[move]}},cpuBuilds:{hiro:{item:'scarf',moves:[get('hiro','まもる')]}}}).at(-1).state;
 const m=s.teams[0][0],h=s.teams[1][0];m.hp-=20;
 assert(rankedStat(h,5)>h.stats[5]);
 let n=play(s);
 assert.equal(n.magicRoom,4);
 assert.equal(n.teams[0][0].hp,m.hp);
 assert.equal(n.teams[1][0].item,'scarf');
 assert.equal(rankedStat(n.teams[1][0],5),h.stats[5]);
 assert(n.teams.flat().every(c=>c.itemsSuppressed));
 n=play(n);
 assert.equal(n.magicRoom,0);
 assert.equal(n.teams[1][0].itemsSuppressed,false);
 assert(rankedStat(n.teams[1][0],5)>h.stats[5]);
});

test('Margo learns both priority moves, with Psychic Terrain blocking grounded targets',()=>{
 const shadow=get('margo','かげうち'),sucker=get('margo','ふいうち');
 assert.equal(shadow.type,'ghost');assert.equal(shadow.power,40);assert.equal(shadow.priority,1);
 assert.equal(sucker.type,'dark');assert.equal(sucker.power,70);assert.equal(sucker.priority,1);assert.equal(sucker.sucker,true);
 const s=startSequence(['margo'],['hiro'],null,{pvp:true,playerBuilds:{margo:{item:null,moves:[shadow,sucker]}},cpuBuilds:{hiro:{item:null,moves:[get('hiro','ひかきぼう')]}}}).at(-1).state;
 // Margo now has Prankster rather than automatic Psychic Surge; set the field for this priority-specific test.
 s.psychicTerrain=5;
 const hp=s.teams[1][0].hp;
 const shielded=play(s,0,0);
 assert.equal(shielded.teams[1][0].hp,hp);
 assert(shielded.logs.some(t=>t.includes('サイコフィールドに守られた')));
 const cleared=structuredClone(s);cleared.psychicTerrain=0;
 const hit=play(cleared,1,0);
 assert(hit.teams[1][0].hp<hp);
});

test('Coco burn uses its own status for Foul Play, not the target status',()=>{
 const a=team('coco',{item:null}),d=team('noa',{item:null}),m=get('coco','イカサマ');
 const base=damage(a,d,m);
 d.status='burn';assert.equal(damage(a,d,m),base);
 d.status=null;a.status='burn';
 assert(damage(a,d,m)>base*1.8);
 d.status='burn';assert(damage(a,d,m)>base*1.8);
});
test('Flame Orb updates both damage previews and actual physical hits on the following turn',()=>{
 for(const name of ['つじぎり','イカサマ','じゃれつく']){
  const s=fixture('noa',['まもる',name],['めいそう'],'flameOrb');
  const n=play(s,0,0),a=n.teams[0][0],d=n.teams[1][0],m=a.moves[1];
  assert.equal(a.status,'burn');
  const dry=structuredClone(n);dry.teams[0][0].status=null;
  const dryA=dry.teams[0][0],dryD=dry.teams[1][0];
  const online=s=>({side:0,battle:{own:s.teams[0],ownActive:0,enemy:{id:s.teams[1][0].id,types:s.teams[1][0].types,stages:s.teams[1][0].stages,status:s.teams[1][0].status,hpPercent:100,ability:'てんねん'},psychicTerrain:s.psychicTerrain}});
  for(const [before,after] of [[damageRange(dry,dryA,dryD,m),damageRange(n,a,d,m)],[onlineDamageRange(online(dry),m),onlineDamageRange(online(n),m)]]){
   assert(after.min>before.min,name+' minimum preview');
   assert(after.max>before.max,name+' maximum preview');
  }
  const hit=play(n,1,0),normal=play(dry,1,0);
  assert(d.hp-hit.teams[1][0].hp>d.hp-normal.teams[1][0].hp,name+' actual damage');
  const special={name:'special test',type:'psychic',category:'special',power:120,accuracy:100};
  assert.equal(damage(a,d,special),damage(dryA,dryD,special));
 }
});

test('Volt Tackle is exclusive to Coco and guarantees a KO against H32 B2 Sherry after burn',()=>{
 const m=get('coco','ボルテッカー');
 assert.equal(m.type,'electric');assert.equal(m.category,'physical');assert.equal(m.power,120);assert.equal(m.accuracy,100);assert.equal(m.pp,24);assert.equal(m.recoil,1/3);assert.equal(m.paralysisChance,10);assert.equal(m.contact,true);
 assert(roster.filter(c=>c.id!=='coco').every(c=>!learnableMoves(c).some(x=>x.name===m.name)));
 const a=team('coco',{item:'flameOrb',points:[2,32,0,0,0,32],nature:[100,110,100,90,100,100]}),d=team('sherry',{item:null,points:[32,32,2,0,0,0],nature:[100,110,100,90,100,100]});
 a.status='burn';assert.equal(Array.from({length:16},(_,i)=>damage(a,d,m,85+i)).filter(v=>v>=d.maxHp).length,16);
 const s=fixture('sherry',['ボルテッカー'],['つるぎのまい']);const before=s.teams[0][0].hp;const targetBefore=s.teams[1][0].hp;const n=play(s);const dealt=targetBefore-n.teams[1][0].hp;
 assert(dealt>0);assert.equal(n.teams[0][0].hp,before-Math.max(1,Math.round(dealt/3)));
});
