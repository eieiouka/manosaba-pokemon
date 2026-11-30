import {roster} from './data.js';

const base=id=>roster.find(c=>c.id===id);
const move=(name,type,category,power,pp,extra={})=>({name,type,category,power,accuracy:100,pp:Math.floor(pp*8/5),contact:category==='physical',...extra});
const existing=name=>roster.flatMap(c=>c.moves).find(m=>m.name===name);
export const cpuCoreIds=['sherry','hiro','noa'];
const cpuCoreRosterIds=cpuCoreIds;
// Use only the six publicly displayed species, never the player's actual
// three selections. Meruru is the priority matchup when both are present.
export function chooseCoreTeam(){return [...cpuCoreIds];}
// Alternate sets for this CPU core, leaving the standard builds available.
export const coreMoveOptions={
 anan:[move('あくび','normal','status',0,10,{yawn:true,description:'相手をねむけ状態にし、次のターン終了時に眠らせる。'})],
 noa:[move('クイックターン','water','physical',60,20,{pivot:true,description:'攻撃した後、控えの魔法少女と交代する。'}),move('あくび','normal','status',0,10,{yawn:true,description:'相手をねむけ状態にし、次のターン終了時に眠らせる。'}),existing('まもる'),move('マジカルシャイン','fairy','special',80,10,{description:'フェアリータイプの特殊攻撃。'})],
 nanoka:[move('アイアンヘッド','steel','physical',80,15,{flinchChance:30,description:'30%の確率で相手をひるませる。'}),existing('インファイト'),move('バレットパンチ','steel','physical',40,30,{priority:1,description:'優先度+1で先に攻撃する。'}),move('ステルスロック','rock','status',0,20,{stealthRock:true,description:'相手の場に岩を設置する。交代で出た相手にいわタイプ相性に応じたダメージを与える。'}),move('はたきおとす','dark','physical',65,20,{knockOff:true,description:'相手の持ち物を落とす。持ち物があれば威力が1.5倍になる。'}),existing('とんぼがえり')]
};
export const cpuCoreBuilds={
 coco:{points:[32,0,2,0,0,32],nature:[100,100,100,90,100,110],item:'leftovers'},
 anan:{points:[32,0,32,0,2,0],nature:[100,90,110,100,100,100],item:'helmet',moves:[base('anan').moves.find(m=>m.toxic),base('anan').moves.find(m=>m.yawn),base('anan').moves.find(m=>m.recover),base('anan').moves.find(m=>m.name==='ヘドロばくだん')]},
 sherry:{points:[32,32,0,0,2,0],nature:[100,110,100,100,100,90],ivs:[31,31,31,31,31,0],item:'vest',moves:base('sherry').moves},
 hiro:{points:[32,32,0,0,2,0],nature:[100,110,100,90,100,100],item:'band',moves:base('hiro').moves},
 noa:{points:[32,0,0,32,2,0],nature:[100,90,100,110,100,100],item:'specs',moves:[base('noa').moves.find(m=>m.liquidControl),base('noa').moves.find(m=>m.burnChance),move('ムーンフォース','fairy','special',95,15,{lowerSpAChance:30,description:'30%の確率で相手の特攻を下げる。'}),coreMoveOptions.noa[0]]},
 nanoka:{points:[32,0,12,0,2,20],nature:[100,100,100,90,100,110],item:'dice',moves:[base('nanoka').moves.find(m=>m.multiHit==='silver'),existing('ちょうはつ'),coreMoveOptions.nanoka[3],coreMoveOptions.nanoka[5]]}
};
export const isWallCoreTeam=team=>['anan','nanoka','noa'].every(id=>team.some(c=>c.id===id))&&team.some(c=>c.id==='nanoka'&&c.moves.some(m=>m.stealthRock));
export const isAntiCocoNanoka=c=>c?.id==='nanoka'&&c.item==='dice'&&c.moves.some(m=>m.multiHit==='silver')&&c.moves.some(m=>m.swordsDance);
function shuffle(list,rng){for(let i=list.length-1;i>0;i--){const j=Math.floor(rng()*(i+1));[list[i],list[j]]=[list[j],list[i]]}return list;}
export function cpuCoreParty(rng=Math.random){
 const extras=shuffle(roster.filter(c=>!cpuCoreRosterIds.includes(c.id)),rng).slice(0,3);
 return shuffle([...cpuCoreRosterIds.map(id=>({...base(id),...cpuCoreBuilds[id]})),...extras],rng);
}
export function isCocoCoreTeam(team){
 const anan=team.some(c=>c.id==='anan'&&c.moves.some(m=>m.yawn)&&c.moves.some(m=>m.toxic)),noa=team.some(c=>c.id==='noa'&&c.moves.some(m=>m.yawn||m.liquidControl)&&c.moves.some(m=>m.pivot)),nanoka=team.some(c=>c.id==='nanoka'&&c.moves.some(m=>['しんそく','バレットパンチ'].includes(m.name)));
 return team.some(c=>c.id==='coco')&&(anan&&nanoka||noa&&(anan||nanoka));
}

