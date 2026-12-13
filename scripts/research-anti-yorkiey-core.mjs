// One-off, non-production tactical counter-study against yorkiey's logged core.
// Run in GitHub Actions on the research branch. No game state changes.
import {roster} from '../src/data.js';
import {expandLearnset} from '../src/expanded-moves.js';
import {startSequence} from '../src/battle.js';
import {seededRandom,quickAction,transition} from '../src/ai.js';

const specs={
 hiro:{p:[1,32,1,0,0,32],n:[100,110,100,90,100,100],item:'sash',moves:['ひかきぼう','ステルスロック','ドリルライナー','ドラゴンクロー']},
 sherry:{p:[31,32,0,0,0,3],n:[100,110,100,90,100,100],item:'helmet',moves:['ゴリラパンチ','マッハパンチ','じしん','じゃれつく']},
 nanoka:{p:[2,32,0,0,0,32],n:[100,100,100,90,100,110],item:'dice',moves:['シルバーバレット','かげぬい','はたきおとす','かげうち']},
 noav:{p:[32,0,20,0,0,14],n:[100,90,110,100,100,100],item:'leftovers',moves:['ムーンフォース','ねっとう','あくび','クイックターン']},
 noaB:{p:[32,0,32,2,0,0],n:[100,90,110,100,100,100],item:'leftovers',moves:['ムーンフォース','ねっとう','あくび','ドレインキッス']},
 noaC:{p:[32,0,20,0,0,14],n:[100,90,110,100,100,100],item:'sitrus',moves:['ムーンフォース','ねっとう','あくび','ドレインキッス']},
 anan:{p:[32,0,32,0,2,0],n:[100,90,110,100,100,100],item:'blackSludge',moves:['ヘドロウェーブ','イカサマ','なまける','まもる']},
 ananT:{p:[32,0,32,0,2,0],n:[100,90,110,100,100,100],item:'blackSludge',moves:['ヘドロウェーブ','イカサマ','なまける','どくどく']},
 arisa:{p:[2,32,0,0,0,32],n:[100,100,100,90,100,110],item:'toxicOrb',moves:['インファイト','すばやいはっか','はたきおとす','ちょうはつ']},
 arisaB:{p:[2,32,0,0,0,32],n:[100,100,100,90,100,110],item:'band',moves:['インファイト','すばやいはっか','はたきおとす','ちょうはつ']},
 hanna:{p:[2,32,0,0,0,32],n:[100,100,100,90,100,110],item:'band',moves:['はたきおとす','ブレイブバード','かげうち','とんぼがえり']},
 hannaS:{p:[2,32,0,0,0,32],n:[100,100,100,90,100,110],item:'sash',moves:['はたきおとす','ブレイブバード','かげうち','とんぼがえり']},
 reia:{p:[2,32,0,0,0,32],n:[100,100,100,90,100,110],item:'sash',moves:['じしん','きりさくレイピア','はたきおとす','ふいうち']},
 margo:{p:[32,0,32,2,0,0],n:[100,90,110,100,100,100],item:'terrain',moves:['イカサマ','ムーンフォース','すてゼリフ','トリックルーム']},
 meruru:{p:[2,0,0,32,0,32],n:[100,90,100,100,100,110],item:'leftovers',moves:['シャドーボール','ひょうけつ','なみのり','ドレインキッス']},
 sherryA:{p:[32,32,0,0,2,0],n:[100,110,100,90,100,100],item:'vest',moves:['ゴリラパンチ','マッハパンチ','じしん','じゃれつく']},
 nanokaA:{p:[2,32,0,0,0,32],n:[100,100,100,90,100,110],item:'helmet',moves:['シルバーバレット','かげぬい','はたきおとす','かげうち']},
};
specs.cocoS={p:[0,32,2,0,0,32],n:[100,110,100,100,90,100],item:'sash',moves:['がむしゃら','かげうち','イカサマ','みがわり']};
specs.nanoBand={p:[2,32,0,0,0,32],n:[100,100,100,90,100,110],item:'band',moves:['かげぬい','かげうち','はたきおとす','シルバーバレット']};
const real={cocoS:'coco',nanoBand:'nanoka',noav:'noa',noaB:'noa',noaC:'noa',ananT:'anan',arisaB:'arisa',hannaS:'hanna',sherryA:'sherry',nanokaA:'nanoka'};
function makeSpec(key){
 const id=real[key]??key,c=roster.find(x=>x.id===id),s=specs[key];
 if(!c||!s)throw Error('Unknown '+key);
 const pool=expandLearnset(c,c.moves);
 const moves=s.moves.map(name=>{const m=pool.find(x=>x.name===name);if(!m)throw Error('Illegal move: '+key+' '+name);return m});
 return {...c,id,points:s.p,nature:s.n,item:s.item,moves};
}
function buildMatch(keys,oppIds,flip=false){
 const own={},foe={};
 for(const k of keys){const c=makeSpec(k);own[c.id]=c;}
 for(const k of ['hiro','sherry','nanoka']){const c=makeSpec(k);foe[c.id]=c;}
 const team=keys.map(k=>real[k]??k);
 const s=startSequence(flip?oppIds:team,flip?team:oppIds,null,{playerBuilds:flip?foe:own,cpuBuilds:flip?own:foe}).at(-1).state;
 return s;
}
function run(keys,oppIds,seed,maxTurns=45,flip=false){
 let s=buildMatch(keys,oppIds,flip),turns=0;const rng=seededRandom(seed);
 while(turns<maxTurns&&s.winner===null){
  const a=quickAction(s,0),b=quickAction(s,1);
  if(!a||!b)break;
  const next=transition(s,a,b,rng);if(next===s)break;
  s=next;turns++;
 }
 return {w:s.winner,turns,ending:s.teams.map(t=>t.map(c=>[c.id,c.hp,c.maxHp]))};
}
const teams={
 standard:['hiro','sherry','nanoka'],
 swap_anan:['noaB','anan','arisa'],
 noa_speed:['noav','anan','arisa'],
 noa_berry:['noaC','anan','arisa'],
 noas_anan_hanna:['noav','anan','hanna'],
 noas_anan_hanna_sash:['noav','anan','hannaS'],
 noas_anan_reia:['noav','anan','reia'],
 noas_anan_meruru:['noav','anan','meruru'],
 noas_anan_nanoka:['noav','anan','nanoka'],
 noas_anan_sherry:['noav','anan','sherryA'],
 noas_anan_margo:['noav','anan','margo'],
 noas_anan_arisa_band:['noav','anan','arisaB'],
 arisa_hanna_anan:['arisa','hanna','anan'],
 hiro_noa_anan:['hiro','noav','anan'],
 arisa_noa_hanna:['arisa','noav','hanna'],
 anan_lead:['anan','noav','arisa'],
 arisa_lead:['arisa','noav','anan'],
 hanna_lead:['hanna','noav','anan'],
};
const scanSets=[
 ['noav','hanna','arisa'],['noav','anan','hanna'],['noav','anan','arisa'],
 ['noav','hiro','hanna'],['noav','hiro','arisa'],['noav','sherryA','hanna'],
 ['noav','sherryA','arisa'],['hanna','arisa','sherryA'],['hanna','anan','sherryA'],
 ['hanna','hiro','arisa'],['noav','meruru','arisa'],['margo','noav','arisa'],
 ['noav','anan','nanokaA'],['noav','hanna','nanokaA'],
 ['hanna','anan','nanokaA'],['hanna','hiro','nanokaA'],
 ['noaB','hanna','arisa'],['noaB','hiro','hanna'],
 ['noav','anan','reia'],['anan','sherryA','arisa'],
 ['noav','meruru','hanna'],['hanna','reia','anan'],
 ['noav','reia','arisa'],['hanna','margo','noav']
];
for(const a of scanSets)for(const x of a)for(const y of a)for(const z of a)if(x!==y&&y!==z&&x!==z){
 const keys=[x,y,z],ids=keys.map(k=>real[k]??k);
 if(new Set(ids).size!==3||new Set(keys.map(k=>specs[k].item)).size!==3)continue;
 teams['scan_'+keys.join('_')]=keys;
}
const opps=[['hiro','sherry','nanoka'],['nanoka','sherry','hiro']];
const results=[];
for(const [name,keys] of Object.entries(teams)){
 const row={name,keys,w:0,l:0,d:0,byLead:[],totalTurns:0,examples:[]};
 for(const opp of opps){
  let w=0,l=0,d=0;
  for(let seed=1;seed<=12;seed++)for(const flip of [false,true]){
   const r=run(keys,opp,seed+12345,45,flip),candidateWon=r.w===(flip?1:0),candidateLost=r.w===(flip?0:1);
   if(candidateWon){w++;if(row.examples.length<1)row.examples.push({opp:opp[0],seed,flip,turns:r.turns,ending:r.ending});}
   else if(candidateLost)l++;
   else d++;
   row.totalTurns+=r.turns;
  }
  row.w+=w;row.l+=l;row.d+=d;row.byLead.push({oppLead:opp[0],w,l,d});
 }
 results.push(row);
 console.log('ROW '+JSON.stringify({name:row.name,keys:row.keys,w:row.w,l:row.l,d:row.d,byLead:row.byLead,avgTurns:row.totalTurns/48,examples:row.examples}));
}
console.log('RANK '+JSON.stringify(results.sort((a,b)=>(b.w+b.d*.5)-(a.w+a.d*.5)).map(r=>({name:r.name,w:r.w,l:r.l,d:r.d}))));


const stressTeams={
 arisa_margo_noa:['arisa','margo','noav'],
 arisa_noa_margo:['arisa','noav','margo'],
 noa_margo_arisa:['noav','margo','arisa'],
 arisa_sherry_noa:['arisa','sherryA','noav'],
 coco_nano_noa:['cocoS','nanoBand','noav'],
 coco_noa_nano:['cocoS','noav','nanoBand'],
 coco_margo_noa:['cocoS','margo','noav'],
 coco_nano_margo:['cocoS','nanoBand','margo'],
 hiro_margo_noa:['hiro','margo','noav'],
 hanna_margo_noa:['hanna','margo','noav'],
 noa_margo_hanna:['noav','margo','hanna'],
};
for(const [name,keys] of Object.entries(stressTeams)){
 const data={name,w:0,l:0,d:0,perLead:[]};
 for(const opp of [['hiro','sherry','nanoka'],['nanoka','sherry','hiro'],['sherry','hiro','nanoka']]){
  let w=0,l=0,d=0;
  for(let seed=1;seed<=30;seed++)for(const flip of [false,true]){
   const r=run(keys,opp,Math.imul(seed,7777)+42,45,flip);
   if(r.w===(flip?1:0))w++;
   else if(r.w===(flip?0:1))l++;
   else d++;
  }
  data.w+=w;data.l+=l;data.d+=d;data.perLead.push({enemy:opp[0],w,l,d});
 }
 console.log('STRESS '+JSON.stringify(data));
}
