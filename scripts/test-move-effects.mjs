import {test} from 'node:test';
import assert from 'node:assert/strict';
import {roster} from '../src/data.js';
import {learnableMoves} from '../src/build-loadout.js';
import {startSequence,resolveSequence,damage,rankedStat,minimumHits,expectedHits,canUseMove,isTrapped,accuracyChance} from '../src/battle.js';

const move=index=>({kind:'move',index});
const swap=index=>({kind:'switch',index});
const get=(id,name)=>learnableMoves(roster.find(c=>c.id===id)).find(m=>m.name===name);
const wait=get('ema','めいそう');
function position(id,skill){
 const m=skill==='せんりがん'?{name:skill,type:'psychic',category:'status',power:0,accuracy:100,pp:8,visionTransfer:true}:get(id,skill); // retained generic legacy handler
 assert(m&&wait);
 const builds={playerBuilds:{[id]:{item:null,moves:[m,wait]}},cpuBuilds:{ema:{item:null,moves:[wait]}}};
 return startSequence([id,'hanna'],['ema','reia'],null,builds).at(-1).state;
}
const turn=(s,action=move(0),opponentAction=move(0))=>resolveSequence(s,action,()=>.5,{pvp:true,opponentAction}).at(-1).state;
for(const [name,key,kind] of [['リフレクター','reflect','physical'],['ひかりのかべ','lightScreen','special']]){
 test(name+' protects the entire side for five turns and critical hits bypass it',()=>{
  let s=turn(position('margo',name));
  const a=s.teams[1][0],d=s.teams[0][0];
  assert.equal(d[key],4);
  assert.equal(s.teams[0][1][key],4);
  assert(!a[key]);
  for(const category of ['physical','special']){
   const attack={category,power:90,type:'normal'};
   const clear={...d,[key]:0};
   const full=damage(a,clear,attack);
   assert.equal(damage(a,d,attack),category===kind?Math.floor(full/2):full);
   assert.equal(damage(a,d,attack,100,true),damage(a,clear,attack,100,true));
  }
  for(let i=0;i<4;i++)s=turn(s,move(1));
  assert(s.teams[0].every(c=>c[key]===0));
 });
}
test('perish song counts three full turns, switch clears only the outgoing side',()=>{
 let s=turn(position('margo','ほろびのうた'));
 assert.equal(s.teams[0][0].perishCount,3);
 s=turn(s,move(1),swap(1));
 assert.equal(s.teams[1][0].perishCount,0);
 s=turn(s,move(1),swap(0));assert.equal(s.teams[0][0].perishCount,1);
 s=turn(s,move(1));assert.equal(s.teams[0][0].hp,0);
 assert.deepEqual(s.pendingSwitch.sides,[0]);
});
test('strength sap heals, lowers attack and is blocked by a substitute',()=>{
 const s=position('miria','ちからをすいとる');s.teams[0][0].hp=1;
 const after=turn(s);
 assert.equal(after.teams[1][0].stages[1],-1);
 assert.equal(after.teams[0][0].hp,Math.min(s.teams[0][0].maxHp,1+s.teams[1][0].stats[1]));
 s.teams[1][0].subHp=10;
 const blocked=turn(s);
 assert.equal(blocked.teams[0][0].hp,1);
 assert.equal(blocked.teams[1][0].stages[1],0);
});
test('recoil is based on actual damage including substitutes',()=>{
 for(const sub of [0,30]){
  const s=position('arisa','フレアドライブ');
  s.teams[1][0].subHp=sub;
  const after=turn(s),loss=s.teams[1][0].hp-after.teams[1][0].hp+sub-after.teams[1][0].subHp;
  assert(loss>0);
  assert.equal(s.teams[0][0].hp-after.teams[0][0].hp,Math.round(loss/3));
 }
});

test('official attack effects resolve correctly and are blocked by substitute',()=>{
 const cases=[['10まんボルト',c=>c.status,'paralysis'],['のしかかり',c=>c.status,'paralysis'],['ねんりき',c=>c.confusion>0,true],['サイケこうせん',c=>c.confusion>0,true],['みずのはどう',c=>c.confusion>0,true],['サイコキネシス',c=>c.stages[4],0],['エナジーボール',c=>c.stages[4],0]];
 for(const [skill,read,expected] of cases){
  const s=position('ema',skill),a=s.teams[0][0],d=s.teams[1][0];
  a.stats[5]=50;d.stats[5]=200;d.hp=d.maxHp=500;
  const run=state=>resolveSequence(state,move(0),()=>.05,{pvp:true,opponentAction:move(0)}).at(-1).state.teams[1][0];
  assert.equal(read(run(s)),expected,skill);
  d.subHp=500;
  const blocked=run(s);
  assert.notEqual(read(blocked),expected,skill+' substitute');
 }
});
test('paralysis halves speed and prevents action on a 25% roll',()=>{
 const s=position('ema','10まんボルト'),a=s.teams[0][0];
 const speed=rankedStat(a,5);
 a.status='paralysis';
 assert.equal(rankedStat(a,5),Math.max(1,Math.floor(speed/2)));
 const pp=a.pp[0];
 const next=resolveSequence(s,move(0),()=>.1,{pvp:true,opponentAction:move(0)}).at(-1).state;
 assert.equal(next.teams[0][0].pp[0],pp);
});

test('Facade doubles power for burn, poison and paralysis, bypassing burn penalty',()=>{
 const s=position('ema','からげんき'),a=s.teams[0][0],d=s.teams[1][0],m=a.moves[0];
 const ordinary=damage(a,d,m);
 for(const status of ['burn','poison','toxic','paralysis']){
  assert.equal(damage({...a,status},d,m),damage(a,d,{...m,power:140}),status);
 }
 for(const status of ['sleep','freeze'])assert.equal(damage({...a,status},d,m),ordinary,status);
});
test('Rock Shot is noncontact, hits 2–5 times or exactly 5 with Loaded Dice',()=>{
 const s=position('sherry','ロックショット'),a=s.teams[0][0],d=s.teams[1][0],m=a.moves[0];
 assert.equal(m.power,25);assert.equal(m.contact,false);
 assert.equal(minimumHits(s,a,m),2);assert.equal(expectedHits(s,a,m),3);
 d.hp=d.maxHp=1000;
 for(const [item,rng,hits] of [[null,.1,2],[null,.88,5],['dice',.1,5],['dice',.88,5]]){
  a.item=item;
  assert.equal(minimumHits(s,a,m),item==='dice'?5:2);assert.equal(expectedHits(s,a,m),item==='dice'?5:3);
  const end=resolveSequence(s,move(0),()=>rng,{pvp:true,opponentAction:move(0)}).at(-1).state;
  assert(end.logs.some(log=>log.includes(hits+'回当たった')),item+' '+rng);
 }
});

test('Anan is Poison/Bug and Earthquake is neutral even with Huge Power',()=>{
 const sherry=roster.find(c=>c.id==='sherry'),anan=roster.find(c=>c.id==='anan'),m=get('sherry','じしん');
 const s=startSequence(['sherry'],['anan'],null,{playerBuilds:{sherry:{item:null,moves:[m]}},cpuBuilds:{anan:{item:null,moves:[wait]}}}).at(-1).state;
 const a=s.teams[0][0],d=s.teams[1][0];
 assert.deepEqual(d.types,['poison','bug']);assert.equal(a.stages[1],-1);
 assert(a.stats[1]>0);assert.equal(d.stats[2],148);assert.equal(d.maxHp,184);
 const low=damage(a,d,m,85),high=damage(a,d,m,100);
 assert(low>0&&high>=low);
 assert(damage({...a,stages:[0,0,0,0,0,0]},d,m,85)>low);
 assert(damage({...a,stages:[0,0,0,0,0,0]},d,m,100)>high);
});

test('Sherry Rock Tomb is super effective against Poison/Bug Anan and lowers speed',()=>{
 const m=get('sherry','がんせきふうじ');
 const s=startSequence(['sherry'],['anan'],null,{playerBuilds:{sherry:{item:null,moves:[m]}},cpuBuilds:{anan:{item:null,moves:[wait]}}}).at(-1).state;
 const a=s.teams[0][0],d=s.teams[1][0];
 assert.equal(m.power,60);assert.equal(m.lowerSpeedChance,100);
 const low=damage(a,d,m,85),high=damage(a,d,m,100);
 assert(low>0&&high>low);
 assert(damage({...a,item:'band'},d,m,85)>low);
 assert(damage({...a,item:'band'},d,m,100)>high);
 assert(damage({...a,stages:[0,0,0,0,0,0]},d,m,85)>low);
 assert(damage({...a,stages:[0,0,0,0,0,0]},d,m,100)>high);
 const end=resolveSequence(s,move(0),()=>.5,{pvp:true,opponentAction:move(0)}).at(-1).state;
 assert.equal(end.teams[1][0].stages[5],-1);
});

test('Hanna Poison Jab, Crunch and Hurricane use canonical secondary effects',()=>{
 for(const [skill,key,prob] of [['どくづき','poisonChance',30],['かみくだく','lowerDefChance',20],['ぼうふう','confuseChance',30]]){
  const s=position('hanna',skill),a=s.teams[0][0],d=s.teams[1][0];
  assert.equal(a.moves[0][key],prob);
  a.stats[5]=50;d.stats[5]=200;d.hp=d.maxHp=1000;
  const run=()=>resolveSequence(s,move(0),()=>.05,{pvp:true,opponentAction:move(0)}).at(-1).state.teams[1][0];
  const applied=run();
  if(key==='poisonChance')assert.equal(applied.status,'poison');
  else if(key==='lowerDefChance')assert.equal(applied.stages[2],-1);
  else assert(applied.confusion>0);
  d.subHp=1000;
  const blocked=run();assert.equal(blocked.status,null);assert.equal(blocked.stages[2],0);assert.equal(blocked.confusion,0);
  if(key==='poisonChance'){d.subHp=0;d.types=['poison'];assert.equal(run().status,null);}
 }
});

test('Hiro learns Dragon Dance and Flame Charge with their original effects',()=>{
 const dance=position('hiro','りゅうのまい');
 const after=turn(dance).teams[0][0];
 assert.deepEqual(after.types,['fire','dragon']);
 assert.equal(after.stages[1],1);assert.equal(after.stages[5],1);
 const charge=position('hiro','ニトロチャージ');
 assert.equal(turn(charge).teams[0][0].stages[5],1);
 const swipe=position('hiro','ワイドブレイカー');
 swipe.teams[1][0].types=['normal'];
 assert.equal(turn(swipe).teams[1][0].stages[1],-1);
});

test('Nanoka Leg Sweep lowers target Speed by one stage',()=>{
 const s=position('nanoka','あしばらい');
 s.teams[1][0].types=['normal'];
 s.teams[1][0].hp=s.teams[1][0].maxHp=1000;
 assert.equal(s.teams[0][0].moves[0].lowerSpeedChance,100);
 const end=turn(s);
 assert.equal(end.teams[1][0].stages[5],-1);
});

test('Anan Night Shade deals exactly 50 HP unless type immune, and never crits',()=>{
 const s=position('anan','ナイトヘッド'),a=s.teams[0][0],d=s.teams[1][0],m=a.moves[0];
 assert.equal(m.fixedDamage,50);
 assert.equal(damage(a,d,m),0);
 for(const type of ['ghost','psychic','dark','steel','fairy']){
  d.types=[type];
  assert.equal(damage(a,d,m,85),50,type);
  assert.equal(damage({...a,item:'specs',stages:[0,0,0,6,0,0]}, {...d,lightScreen:5,item:'vest'},m,100,true),50,type);
 }
 d.types=['psychic'];d.hp=d.maxHp=200;d.subHp=0;
 const end=turn(s);
 assert.equal(end.teams[1][0].hp,150);
 d.subHp=60;
 const sub=turn(s);
 assert.equal(sub.teams[1][0].hp,200);assert.equal(sub.teams[1][0].subHp,10);
});

test('Bounce charges, avoids ordinary attacks, forces landing and consumes PP only once',()=>{
 const s=position('arisa','とびはねる'),a=s.teams[0][0],d=s.teams[1][0];
 d.moves=[get('ema','ハイパーボイス')];d.pp=[16];d.hp=d.maxHp=1000;
 a.stats[5]=200;d.stats[5]=50;a.pp[0]=1;
 const first=turn(s),up=first.teams[0][0];
 assert.equal(up.airborneMove,0);assert.equal(up.hp,a.hp);assert.equal(first.teams[1][0].hp,d.hp);
 assert.equal(up.pp[0],0);assert(canUseMove(up,0));assert(!canUseMove(up,1));assert(!canUseMove(up,-1));assert(isTrapped(first,0));
 const next=turn(first);
 assert.equal(next.teams[0][0].airborneMove,null);assert.equal(next.teams[0][0].pp[0],0);
 assert(next.teams[1][0].hp<d.hp);assert(next.teams[0][0].hp<up.hp);
 const gravity=structuredClone(s);gravity.gravity=2;assert.equal(turn(gravity).teams[0][0].airborneMove,null);
});

test('Thunder Wave respects type immunity, substitute, status and accuracy',()=>{
 const s=position('coco','でんじは'),d=s.teams[1][0];
 assert.equal(turn(s).teams[1][0].status,'paralysis');
 for(const types of [['ground'],['electric']]){
  const t=structuredClone(s);t.teams[1][0].types=types;
  assert.equal(turn(t).teams[1][0].status,null);
 }
 const sub=structuredClone(s);sub.teams[1][0].subHp=100;
 assert.equal(turn(sub).teams[1][0].status,null);
 const miss=resolveSequence(s,move(0),()=>.99,{pvp:true,opponentAction:move(0)}).at(-1).state;
 assert.equal(miss.teams[1][0].status,null);
});
test('Meruru Sheer Cold is a 30 percent one-hit KO and fails against Ice',()=>{
 const s=position('meruru','ぜったいれいど'),a=s.teams[0][0],d=s.teams[1][0],m=a.moves[0];
 assert.equal(m.ohko,true);assert.equal(m.accuracy,30);
 assert.equal(damage(a,d,m),d.hp);
 const hit=resolveSequence(s,move(0),()=>.1,{pvp:true,opponentAction:move(0)}).at(-1).state;
 assert.equal(hit.teams[1][0].hp,0);
 assert.equal(turn(s).teams[1][0].hp,d.hp);
 const ice=structuredClone(s);ice.teams[1][0].types=['ice'];
 assert.equal(damage(a,ice.teams[1][0],m),0);
 const immune=resolveSequence(ice,move(0),()=>.1,{pvp:true,opponentAction:move(0)}).at(-1).state;
 assert.equal(immune.teams[1][0].hp,d.hp);
});

test('Silver Bullet shows HP at or below half before Sitrus activation and healing',()=>{
 const s=position('nanoka','シルバーバレット'),a=s.teams[0][0],d=s.teams[1][0];
 a.item='dice';a.stats[5]=200;d.stats[5]=50;d.item='sitrus';d.types=['normal'];d.stats[2]=100;
 d.hp=d.maxHp=100;
 const steps=resolveSequence(s,move(0),()=>.5,{pvp:true,opponentAction:move(0)});
 const at=steps.findIndex(x=>x.sound==='activate'&&x.itemNotice?.item==='オボンのみ');
 assert(at>0,'berry triggered');
 const threshold=steps[at].state.teams[1][0].hp;
 assert(threshold>0&&threshold<=50);
 assert(steps.slice(0,at).some(x=>x.state.teams[1][0].hp===threshold&&x.delay>=750&&!x.itemNotice));
 const healed=steps.slice(at+1).find(x=>x.sound==='heal'&&x.itemNotice?.item==='オボンのみ');
 assert(healed);assert.equal(healed.state.teams[1][0].hp,Math.min(100,threshold+25));
 assert.equal(healed.state.teams[1][0].item,null);
 assert.equal(steps.filter(x=>x.sound==='activate'&&x.itemNotice?.item==='オボンのみ').length,1);
});

// Life Orb recoil after a final KO awards the attacking side the win.
test('Life Orb final double KO credits the attacker in CPU and PvP battles',()=>{
 const earthquake=get('sherry','じしん');
 for(const pvp of [false,true])for(const side of [0,1]){
  const ids=side===0?['sherry','nanoka']:['nanoka','sherry'];
  const builds={sherry:{item:'orb',moves:[earthquake]},nanoka:{item:null,moves:[wait]}};
  const s=startSequence([ids[0]],[ids[1]],null,{playerBuilds:builds,cpuBuilds:builds,pvp}).at(-1).state;
  s.teams[side][0].hp=1;s.teams[1-side][0].hp=1;
  const end=resolveSequence(s,move(0),()=>.5,{pvp,opponentAction:move(0),exactActions:true}).at(-1).state;
  assert.equal(end.teams[side][0].hp,0);
  assert.equal(end.teams[1-side][0].hp,0);
  assert.equal(end.winner,side);
 }
});
test('Life Orb recoil does not award a win if the opponent has a reserve',()=>{
 const s=startSequence(['sherry'],['nanoka','ema'],null,{playerBuilds:{sherry:{item:'orb',moves:[get('sherry','じしん')]}},cpuBuilds:{nanoka:{item:null,moves:[wait]}}}).at(-1).state;
 s.teams[0][0].hp=1;s.teams[1][0].hp=1;
 const end=resolveSequence(s,move(0),()=>.5,{pvp:true,opponentAction:move(0),exactActions:true}).at(-1).state;
 assert.equal(end.winner,1);
});

function flareRecoilPosition(side,{pvp=false,item=null,attackerReserve=false,defenderReserve=false}={}){
 const attacker=['arisa',...(attackerReserve?['hanna']:[])];
 const defender=['ema',...(defenderReserve?['sherry']:[])];
 const teams=side===0?[attacker,defender]:[defender,attacker];
 const builds={arisa:{item,moves:[get('arisa','フレアドライブ')]},ema:{item:null,moves:[wait]}};
 const s=startSequence(...teams,null,{playerBuilds:builds,cpuBuilds:builds,pvp}).at(-1).state;
 s.teams[side][0].hp=1;s.teams[side][0].stats[5]=200;
 s.teams[1-side][0].hp=1;s.teams[1-side][0].stats[5]=50;
 return s;
}
test('Flare Blitz final double KO credits either attacker in CPU and PvP battles, including Life Orb',()=>{
 for(const pvp of [false,true])for(const side of [0,1])for(const item of [null,'orb']){
  const s=flareRecoilPosition(side,{pvp,item});
  const steps=resolveSequence(s,move(0),()=>.5,{pvp,opponentAction:move(0),exactActions:true}),end=steps.at(-1).state;
  assert.equal(end.teams[side][0].hp,0);
  assert.equal(end.teams[1-side][0].hp,0);
  assert.equal(end.winner,side,`pvp=${pvp}, side=${side}, item=${item}`);
  assert.equal(end.turn,s.turn+1);
  assert(!end.pendingSwitch);
  assert(end.logs.some(log=>log.includes('反動でHPが減った')));
  if(!pvp)assert.equal(steps.at(-1).sound,side===0?'victory':'defeat');
 }
});
test('Flare Blitz recoil followed by fatal Life Orb recoil still credits the final KO',()=>{
 for(const pvp of [false,true])for(const side of [0,1]){
  const s=flareRecoilPosition(side,{pvp,item:'orb'});s.teams[side][0].hp=2;
  const end=resolveSequence(s,move(0),()=>.5,{pvp,opponentAction:move(0),exactActions:true}).at(-1).state;
  assert.equal(end.teams[side][0].hp,0);assert.equal(end.teams[1-side][0].hp,0);
  assert(end.logs.some(log=>log.includes('反動でHPが減った')));
  assert(end.logs.some(log=>log.includes('いのちのたまでHPが減った')));
  assert.equal(end.winner,side);
 }
});
test('Flare Blitz self-only recoil KO loses when the opposing character survives',()=>{
 for(const pvp of [false,true])for(const side of [0,1]){
  const s=flareRecoilPosition(side,{pvp});s.teams[1-side][0].hp=s.teams[1-side][0].maxHp=1000;
  const end=resolveSequence(s,move(0),()=>.5,{pvp,opponentAction:move(0),exactActions:true}).at(-1).state;
  assert.equal(end.teams[side][0].hp,0);assert(end.teams[1-side][0].hp>0);
  assert.equal(end.winner,1-side);
 }
});
test('Flare Blitz double KO respects surviving reserves on either side',()=>{
 for(const pvp of [false,true])for(const side of [0,1])for(const attackerReserve of [false,true]){
  const s=flareRecoilPosition(side,{pvp,attackerReserve,defenderReserve:!attackerReserve});
  const end=resolveSequence(s,move(0),()=>.5,{pvp,opponentAction:move(0),exactActions:true}).at(-1).state;
  assert.equal(end.teams[side][0].hp,0);assert.equal(end.teams[1-side][0].hp,0);
  assert.equal(end.winner,attackerReserve?side:1-side);
 }
});
test('Flare Blitz double KO continues with replacements when both players have reserves',()=>{
 for(const side of [0,1]){
  const s=flareRecoilPosition(side,{pvp:true,attackerReserve:true,defenderReserve:true});
  const end=resolveSequence(s,move(0),()=>.5,{pvp:true,opponentAction:move(0),exactActions:true}).at(-1).state;
  assert.equal(end.winner,null);
  assert.deepEqual(end.pendingSwitch,{reason:'replacement',sides:[0,1]});
  const next=resolveSequence(end,swap(1),()=>.5,{pvp:true,replacements:{0:1,1:1}}).at(-1).state;
  assert.equal(next.winner,null);assert.equal(next.pendingSwitch,null);assert.deepEqual(next.active,[1,1]);
 }
});
test('Flare Blitz final KO caused by Rocky Helmet before move recoil is not treated as a recoil win',()=>{
 for(const side of [0,1]){
  const s=flareRecoilPosition(side,{pvp:true});s.teams[1-side][0].item='helmet';
  const end=resolveSequence(s,move(0),()=>.5,{pvp:true,opponentAction:move(0),exactActions:true}).at(-1).state;
  assert.equal(end.teams[side][0].hp,0);assert.equal(end.teams[1-side][0].hp,0);
  assert(!end.logs.some(log=>log.includes('反動でHPが減った')));
  assert.equal(end.winner,2);
 }
});

test('Hiro Hika Kibou thaws the user before attacking, even on a failed natural thaw roll',()=>{
 const s=position('hiro','ひかきぼう'),a=s.teams[0][0],d=s.teams[1][0];
 a.status='freeze';a.freezeBlocks=0;a.stats[5]=200;d.stats[5]=50;
 d.hp=d.maxHp=1000;
 const pp=a.pp[0];
 assert(a.moves[0].description.includes('氷を解かす'));
 const end=turn(s);
 assert.equal(end.teams[0][0].status,null);
 assert.equal(end.teams[0][0].freezeBlocks,0);
 assert.equal(end.teams[0][0].pp[0],pp-1);
 assert(end.teams[1][0].hp<d.hp);
 assert(end.logs.some(log=>log.includes('ひかきぼうの効果で、氷が解けた！')));
});

test('Coco Clairvoyance transfers exactly one randomly selected negative stage',()=>{
 for(const roll of [0,.99]){
  const s=position('coco','せんりがん'),a=s.teams[0][0],d=s.teams[1][0];
  a.ability=null;a.stats[5]=200;d.stats[5]=50;d.ability=null;
  a.stages[1]=-2;a.stages[2]=-1;a.stages[5]=2;d.stages[1]=1;
  const rolls=[0,roll];const end=resolveSequence(s,move(0),()=>rolls.shift()??.5,{pvp:true,opponentAction:move(0)}).at(-1).state;
  const own=end.teams[0][0],foe=end.teams[1][0];
  assert.equal(own.stages[1],roll===0?0:-2);
  assert.equal(own.stages[2],roll===0?-1:0);
  assert.equal(foe.stages[1],roll===0?-1:1);
  assert.equal(foe.stages[2],roll===0?0:-1);
  assert.equal(own.stages[5],2);assert.equal(own.evasionStage,0);
 }
});
test('Clairvoyance fails without negative stages, against a substitute or protect, or at the target lower cap',()=>{
 for(const mode of ['none','substitute','protect','cap']){
  const s=position('coco','せんりがん'),a=s.teams[0][0],d=s.teams[1][0];
  a.ability=null;d.ability=null;a.stats[5]=200;d.stats[5]=50;
  if(mode!=='none')a.stages[1]=-2;
  if(mode==='substitute')d.subHp=50;
  if(mode==='protect'){d.moves=[get('ema','まもる')];d.pp=[16];}
  if(mode==='cap')d.stages[1]=-6;
  const end=turn(s);assert.equal(end.teams[0][0].stages[1],a.stages[1]);assert.equal(end.teams[1][0].stages[1],d.stages[1]);
 }
});
test('Coco Fake Out shares Arisa mechanics without the retired Moody boost',()=>{
 const s=position('coco','ねこだまし'),a=s.teams[0][0],d=s.teams[1][0];d.ability=null;
 assert.deepEqual(a.moves[0],get('arisa','ねこだまし'));
 const end=turn(s);assert(end.teams[1][0].hp<d.hp);assert.equal(end.teams[1][0].stages[3],0);
 assert.equal(end.teams[0][0].ability,'やつあたり');assert(end.teams[0][0].stages.every(x=>x===0));
});
test('Former Clairvoyance cannot bypass an opposing substitute',()=>{
 const s=position('coco','つけあがる'),a=s.teams[0][0],d=s.teams[1][0];
 a.ability=null;d.clairvoyant=true;d.subHp=1000;d.hp=d.maxHp=1000;
 const end=turn(s);assert.equal(end.teams[1][0].hp,1000);assert(end.teams[1][0].subHp<1000);
});

test('Silver Bullet rolls each shot and stops immediately at the first miss, even with Loaded Dice',()=>{
 for(const item of ['dice',null]){
  for(const count of [0,1,3,6]){
   const s=position('nanoka','シルバーバレット'),a=s.teams[0][0],d=s.teams[1][0];
   a.item=item;a.stats[5]=200;d.stats[5]=50;d.hp=d.maxHp=1000;
   const rolls=item==='dice'?[]:[.99]; // select six attempted shots without dice
   for(let i=0;i<count;i++)rolls.push(.5,.5,.5); // accuracy, critical, damage roll
   if(count<6)rolls.push(.99);
   const perHit=damage(a,d,a.moves[0],93,false,false,s);
   const end=resolveSequence(s,move(0),()=>rolls.shift()??.5,{pvp:true,opponentAction:move(0)}).at(-1).state;
   assert.equal(end.teams[1][0].hp,1000-count*perHit,item+' '+count);
   assert.equal(end.teams[0][0].pp[0],a.pp[0]-1);
   if(count>0)assert(end.logs.some(log=>log.includes(count+'回当たった')));
   if(count<6)assert(end.logs.some(log=>log.includes('しかし外れてしまった')));
  }
 }
});

test('Bright Powder multiplies incoming accuracy by 0.9, including individual Silver Bullet shots',()=>{
 const s=position('nanoka','シルバーバレット'),a=s.teams[0][0],d=s.teams[1][0],m=a.moves[0];
 a.item='dice';d.item='brightPowder';a.stats[5]=200;d.stats[5]=50;d.hp=d.maxHp=1000;
 assert.equal(m.accuracy,95);
 assert.equal(accuracyChance(m,a,d,s),85.5);
 assert.equal(accuracyChance({...m,accuracy:100},a,d,s),90);
 d.evasionStage=1;assert.equal(accuracyChance({...m,accuracy:100},a,d,s),67.5);
 assert.equal(accuracyChance({...m,alwaysHit:true},a,d,s),100);
 assert.equal(accuracyChance({...m,ohko:true},a,d,s),20);
 assert.equal(accuracyChance({...m,accuracy:100},{...a,ability:'てんねん'},d,s),90);
 d.evasionStage=0;
 const rolls=[.5,.5,.5,.90]; // first shot hits; second misses only because of Bright Powder
 const end=resolveSequence(s,move(0),()=>rolls.shift()??.5,{pvp:true,opponentAction:move(0)}).at(-1).state;
 assert.equal(end.teams[1][0].hp,1000-damage(a,d,m,93,false,false,s));
 assert(end.logs.some(log=>log.includes('1回当たった')));
 assert.equal(end.teams[1][0].item,'brightPowder');
});
test('Bright Powder affects ordinary status moves but not guaranteed-hit moves',()=>{
 const s=position('coco','でんじは'),a=s.teams[0][0],d=s.teams[1][0];
 a.ability=null;a.stats[5]=200;d.stats[5]=50;
 d.item='brightPowder';assert.equal(accuracyChance(a.moves[0],a,d,s),81);
 const miss=resolveSequence(s,move(0),()=>.85,{pvp:true,opponentAction:move(0)}).at(-1).state;
 assert.equal(miss.teams[1][0].status,null);
 d.item=null;
 const hit=resolveSequence(s,move(0),()=>.85,{pvp:true,opponentAction:move(0)}).at(-1).state;
 assert.equal(hit.teams[1][0].status,'paralysis');
});

test('Coco can learn Slack Off and restore half of maximum HP',()=>{
 const s=position('coco','なまける'),a=s.teams[0][0];
 a.ability=null;a.hp=1;
 assert.equal(a.moves[0].recover,true);
 assert.equal(a.moves[0].pp,8);
 const end=turn(s);
 assert.equal(end.teams[0][0].hp,1+Math.floor(a.maxHp/2));
});

test('Hiro Outrage locks the move for two or three turns and spends PP once',()=>{
 for(const [rng,length] of [[.1,2],[.5,3]]){
  let s=position('hiro','げきりん'),a=s.teams[0][0],d=s.teams[1][0];
  a.stats[5]=200;d.stats[5]=50;d.types=['normal'];d.hp=d.maxHp=2000;
  const pp=a.pp[0];
  assert.equal(a.moves[0].power,120);
  for(let i=0;i<length;i++){
   s=resolveSequence(s,move(0),()=>rng,{pvp:true,opponentAction:move(0)}).at(-1).state;
   const c=s.teams[0][0];assert.equal(c.pp[0],pp-1);
   if(i<length-1){assert(isTrapped(s,0));assert(!canUseMove(c,1));assert.equal(c.confusion,0);}
   else{assert(!isTrapped(s,0));assert(canUseMove(c,1));assert(c.confusion>0);}
  }
 }
});
test('Outrage interrupted by immunity ends without confusion',()=>{
 let s=position('hiro','げきりん');s.teams[1][0].types=['normal'];s.teams[1][0].hp=s.teams[1][0].maxHp=2000;
 s=turn(s);assert(isTrapped(s,0));
 s.teams[1][0].types=['fairy'];s=turn(s);
 assert(!isTrapped(s,0));assert.equal(s.teams[0][0].confusion,0);
});
test('Guts boosts physical attacks with status and ignores the burn penalty',()=>{
 const s=position('arisa','インファイト'),a=s.teams[0][0],d=s.teams[1][0],m=a.moves[0];
 // A legacy ability still uses the generic Guts handler, regardless of the roster.
 a.ability='こんじょう';
 const boosted={...a,ability:null,stats:a.stats.map((x,i)=>i===1?Math.floor(x*1.5):x)};
 for(const status of ['burn','poison','toxic','paralysis','sleep','freeze'])
  assert.equal(damage({...a,status},d,m),damage(boosted,d,m),status);
 assert.equal(damage({...a,status:'burn'},d,{...m,category:'special'}),damage(a,d,{...m,category:'special'}));
});
test('Status orbs activate at end of turn, respect immunities and do not replace existing ailments',()=>{
 for(const [item,status,immune] of [['flameOrb','burn','fire'],['toxicOrb','toxic','steel']]){
  const s=position('hiro','まもる'),a=s.teams[0][0];
  a.item=item;a.types=['normal'];
  const hp=a.hp;
  const end=turn(s),c=end.teams[0][0];
  assert.equal(c.status,status);assert.equal(c.hp,hp);assert.equal(c.item,item);assert.equal(c.revealedItem,item);
  a.types=[immune];assert.equal(turn(s).teams[0][0].status,null);
  a.types=['normal'];a.status='paralysis';assert.equal(turn(s).teams[0][0].status,'paralysis');
 }
 const s=position('arisa','まもる');s.teams[0][0].item='flameOrb';assert.equal(turn(s).teams[0][0].status,null);
});

test('Arisa Fake Out flinches on entry, fails on later turns and resets after switching',()=>{
 let s=position('arisa','ねこだまし');
 const m=s.teams[0][0].moves[0];
 assert.equal(m.priority,3);assert.equal(m.power,40);assert.equal(m.flinchChance,100);
 const hp=s.teams[1][0].hp;
 s=turn(s);
 assert(s.teams[1][0].hp<hp);
 assert.equal(s.teams[1][0].stages[3],0);
 assert(s.logs.some(l=>l.includes('ひるんで動けなかった')));
 const after=s.teams[1][0].hp,pp=s.teams[0][0].pp[0];
 s=turn(s);
 assert.equal(s.teams[1][0].hp,after);
 assert.equal(s.teams[0][0].pp[0],pp-1);
 assert.equal(s.teams[1][0].stages[3],1);
 s=turn(s,swap(1));s=turn(s,swap(0));
 const before=s.teams[1][0].hp,stage=s.teams[1][0].stages[3];
 s=turn(s);assert(s.teams[1][0].hp<before);assert.equal(s.teams[1][0].stages[3],stage);
});
test('Fake Out fails after a first turn spent unable to act',()=>{
 let s=position('arisa','ねこだまし');
 s.teams[0][0].status='sleep';s.teams[0][0].sleepTurns=1;
 s=turn(s);assert.equal(s.teams[0][0].firstTurn,false);
 const hp=s.teams[1][0].hp;s=turn(s);assert.equal(s.teams[1][0].hp,hp);
});


