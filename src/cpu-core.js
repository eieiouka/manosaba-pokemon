import {roster} from './data.js';
import {learnableMoves,coreMoveOptions} from './build-loadout.js';

const base=id=>roster.find(c=>c.id===id);
export {coreMoveOptions};
export const cpuCoreIds=['sherry','hiro','noa'];
export function chooseCoreTeam(){return [...cpuCoreIds];}
export const cpuCoreBuilds={
 coco:{points:[0,32,2,0,0,32],nature:[100,100,100,90,100,110],item:'leftovers',moves:['みがわり','かなしばり','がむしゃら','かげうち'].map(name=>learnableMoves(base('coco')).find(m=>m.name===name))},
 anan:{points:[32,0,32,0,2,0],nature:[100,90,110,100,100,100],item:'helmet',moves:[base('anan').moves.find(m=>m.toxic),base('anan').moves.find(m=>m.yawn),base('anan').moves.find(m=>m.recover),base('anan').moves.find(m=>m.puppet)]},
 sherry:{points:[32,32,0,0,2,0],nature:[100,110,100,100,100,90],ivs:[31,31,31,31,31,0],item:'vest',moves:base('sherry').moves},
 hiro:{points:[32,32,0,0,2,0],nature:[100,110,100,90,100,100],item:'band',moves:base('hiro').moves},
 noa:{points:[32,0,0,32,2,0],nature:[100,90,100,110,100,100],item:'specs',moves:[base('noa').moves.find(m=>m.liquidControl),base('noa').moves.find(m=>m.burnChance),coreMoveOptions.noa[3],coreMoveOptions.noa[0]]},
 nanoka:{points:[32,32,0,0,2,0],nature:[100,110,100,90,100,100],item:'dice',moves:[base('nanoka').moves.find(m=>m.multiHit==='silver'),coreMoveOptions.nanoka[1],base('nanoka').moves.find(m=>m.name==='しんそく'),coreMoveOptions.nanoka[5]]}
};
export const isWallCoreTeam=team=>['anan','nanoka','noa'].every(id=>team.some(c=>c.id===id))&&team.some(c=>c.id==='nanoka'&&c.moves.some(m=>m.stealthRock));
export const isAntiCocoNanoka=c=>c?.id==='nanoka'&&c.item==='dice'&&c.moves.some(m=>m.multiHit==='silver')&&c.moves.some(m=>m.swordsDance);
function shuffle(list,rng){for(let i=list.length-1;i>0;i--){const j=Math.floor(rng()*(i+1));[list[i],list[j]]=[list[j],list[i]]}return list;}
export function cpuCoreParty(rng=Math.random){
 const used=new Set();
 // A fresh random preview removes the old 40% bias towards one lineup.
 // Six distinct item options per character guarantee a legal sixth pick.
 return shuffle(roster.map(c=>c.id),rng).slice(0,6).map(id=>{
  const options=cpuVariants(id).filter(c=>!used.has(c.item));
  const choice=options[Math.floor(rng()*options.length)];
  used.add(choice.item);
  return choice;
 });
}
export function isCocoCoreTeam(team){
 const anan=team.some(c=>c.id==='anan'&&c.moves.some(m=>m.yawn)&&c.moves.some(m=>m.toxic)),noa=team.some(c=>c.id==='noa'&&c.moves.some(m=>m.yawn||m.liquidControl)&&c.moves.some(m=>m.pivot)),nanoka=team.some(c=>c.id==='nanoka'&&c.moves.some(m=>['しんそく','バレットパンチ'].includes(m.name)));
 return team.some(c=>c.id==='coco'&&c.ability==='きまぐれ')&&(anan&&nanoka||noa&&(anan||nanoka));
}


// Max two stats, put the remaining two points in a third. The two
// trailing numbers select the nature's boosted and reduced stats.
const spreads={
 swift:[1,5,0,5,3], force:[1,5,0,1,3], heavy:[0,1,4,1,3],
 quick:[3,5,0,5,1], cast:[3,5,0,3,1], tank:[0,3,2,3,1],
 guard:[0,2,4,2,1], shield:[0,4,2,4,1], lead:[0,5,2,5,3],
 brace:[0,2,4,2,3], slow:[0,3,2,3,5]
};
// Five deliberate alternatives to each default. Each row describes a
// distinct plan with its own moves, stat spread and held item.
const alternatives={
 ema:[
  ['終盤の切り札','specs','cast','まじょごろし ムーンフォース ハイパーボイス かえんほうしゃ'],
  ['高速特殊','sash','quick','こうそくいどう ムーンフォース マジカルフレイム はどうだん'],
  ['物理妨害','sitrus','guard','あまえる ハイパーボイス みずのはどう ムーンフォース'],
  ['瞑想吸収','leftovers','tank','めいそう ドレインキッス マジカルフレイム ハイパーボイス'],
  ['特殊受け','vest','tank','ムーンフォース マジカルフレイム サイコキネシス ギガドレイン']
 ],
 sherry:[
  ['先制制圧','band','heavy','マッハパンチ インファイト じゃれつく じごくづき'],
  ['岩設置','helmet','brace','ステルスロック ドレインパンチ じゃれつく がんせきふうじ'],
  ['剣舞','sitrus','heavy','つるぎのまい ドレインパンチ じゃれつく マッハパンチ'],
  ['ねむカゴ','chesto','heavy','ねむる じゃれつく マッハパンチ じしん'],
  ['密着戦','leftovers','brace','ゴリラパンチ ちょうはつ じゃれつく アイスパンチ']
 ],
 hanna:[
  ['先発離脱','band','swift','リーフブレード はたきおとす とんぼがえり かぜのやいば'],
  ['急所狙い','orb','swift','しっとのまい リーフブレード かぜのやいば エアステップ'],
  ['吸収耐久','leftovers','swift','こうごうせい ウッドホーン はたきおとす みがわり'],
  ['高速追撃','scarf','force','パワーウィップ かみくだく とんぼがえり どくづき'],
  ['広域制圧','sitrus','force','シザークロス どくづき リーフブレード ブレイブバード']
 ],
 hiro:[
  ['高速離脱','scarf','force','ひかきぼう とんぼがえり ドラゴンダイブ アイアンヘッド'],
  ['復活と先制','sitrus','heavy','ひかきぼう ワイドブレイカー でんこうせっか とんぼがえり'],
  ['設置と挑発','helmet','lead','ステルスロック ちょうはつ ほのおのパンチ ワイドブレイカー'],
  ['剣舞','orb','swift','りゅうのまい ひかきぼう ドラゴンクロー かみくだく'],
  ['特殊受け','vest','heavy','フレアドライブ ドラゴンクロー ドリルライナー でんこうせっか']
 ],
 margo:[
  ['低速砲台','specs','slow','サイコキネシス あくのはどう ムーンフォース ボルトチェンジ'],
  ['眠り誘導','helmet','guard','げんわくのこえ サイコキネシス イカサマ すてゼリフ'],
  ['瞑想吸収','leftovers','guard','めいそう ワイドフォース サイコキネシス あくのはどう'],
  ['時空反転','sitrus','slow','トリックルーム サイコキネシス イカサマ ムーンフォース'],
  ['特殊受け','vest','tank','サイコキネシス バークアウト イカサマ ボルトチェンジ']
 ],
 nanoka:[
  ['封じと剣舞','sash','swift','つるぎのまい かげぬい アイアンヘッド かげうち'],
  ['岩設置','helmet','lead','ステルスロック はたきおとす バレットパンチ とんぼがえり'],
  ['追撃','band','swift','アイアンヘッド かげぬい バレットパンチ ストーンエッジ'],
  ['封じと挑発','leftovers','lead','かげぬい ちょうはつ ドレインパンチ みがわり'],
  ['交代と妨害','sitrus','lead','とんぼがえり あやしいひかり アイアンヘッド かげうち']
 ],
 anan:[
  ['猛毒耐久','blackSludge','shield','どくどく まもる なまける あやつりにんぎょう'],
  ['対特殊','vest','tank','ヘドロウェーブ バークアウト ギガドレイン あやつりにんぎょう'],
  ['催眠と回復','sitrus','tank','あくび ヘドロばくだん なまける シャドーボール'],
  ['毒の砲台','specs','tank','ヘドロウェーブ あくのはどう あやつりにんぎょう ギガドレイン'],
  ['挑発と妨害','leftovers','guard','ちょうはつ どくどく ヘドロばくだん むしのていこう']
 ],
 miria:[
  ['等倍突破','specs','cast','ハイパーボイス ねっとう ギガドレイン ムーンフォース'],
  ['瞑想回復','leftovers','guard','めいそう ハイパーボイス ねっとう あさのひかり'],
  ['状態反転','helmet','tank','いれかわり あくび ハイパーボイス あさのひかり'],
  ['先制と吸収','sash','cast','でんこうせっか ハイパーボイス ドレインキッス めいそう'],
  ['特殊受け','vest','tank','ハイパーボイス いれかわり ねっとう ギガドレイン']
 ],
 noa:[
  ['ねむカゴ','chesto','guard','えきたいそうさ ねっとう ドわすれ ねむる'],
  ['あくび交代','sitrus','guard','あくび クイックターン えきたいそうさ まもる'],
  ['瞑想吸収','leftovers','guard','めいそう ドレインキッス ねっとう えきたいそうさ'],
  ['特殊受け','vest','tank','えきたいそうさ れいとうビーム ムーンフォース クイックターン'],
  ['対物理','helmet','guard','ねっとう あくび ムーンフォース アクアジェット']
 ],
 reia:[
  ['拘束速攻','scarf','force','きりさくレイピア インファイト はたきおとす じしん'],
  ['剣舞先制','sash','swift','つるぎのまい きりさくレイピア マッハパンチ ふいうち'],
  ['岩設置','sitrus','lead','ステルスロック はたきおとす アイアンヘッド ドレインパンチ'],
  ['先制二択','band','heavy','インファイト きりさくレイピア マッハパンチ バレットパンチ'],
  ['特殊受け','vest','heavy','アイアンヘッド ドレインパンチ ブレイブバード はたきおとす']
 ],
 arisa:[
  ['根性突破','toxicOrb','force','からげんき フレアドライブ インファイト まもる'],
  ['剣舞継承','sash','force','つるぎのまい バトンタッチ ほのおのパンチ マッハパンチ'],
  ['対物理','helmet','brace','すばやいはっか ドレインパンチ はたきおとす まもる'],
  ['反動速攻','band','force','フレアドライブ インファイト ワイルドボルト とびはねる'],
  ['吸収継戦','leftovers','heavy','すばやいはっか ドレインパンチ みがわり ほのおのパンチ']
 ],
 coco:[
  ['タスキ崩し','sash','swift','がむしゃら かげうち まもる かなしばり'],
  ['高速妨害','scarf','swift','はたきおとす サイコファング じゃれつく じごくづき'],
  ['先制追撃','band','force','かげうち ふいうち サイコファング はたきおとす'],
  ['回復妨害','sitrus','swift','なまける かなしばり かげうち かみなりパンチ'],
  ['接触対策','helmet','swift','かげうち がむしゃら なまける かなしばり']
 ],
 meruru:[
  ['氷と水','specs','quick','れいとうビーム フリーズドライ なみのり シャドーボール'],
  ['瞑想回復','leftovers','quick','めいそう フリーズドライ ドレインキッス みがわり'],
  ['追撃','sash','cast','フリーズドライ こおりのつぶて なみのり ムーンフォース'],
  ['高速制圧','scarf','cast','れいとうビーム ねっとう サイコキネシス フリーズドライ'],
  ['自然回復','orb','quick','フリーズドライ れいとうビーム ハイドロポンプ ドレインキッス']
 ]
};
export function cpuVariants(id){
 const c=base(id),pool=new Map(learnableMoves(c).map(m=>[m.name,m]));
 const basic={...c,...cpuCoreBuilds[id],variant:'基本型'};
 basic.moves=basic.moves.map(m=>pool.get(m.name));
 return [basic,...alternatives[id].map(([variant,item,style,skills])=>{
  const [a,b,d,plus,minus]=spreads[style],points=Array(6).fill(0),nature=Array(6).fill(100);
  points[a]=points[b]=32;points[d]=2;
  nature[plus]=110;nature[minus]=90;
  return {...c,variant,item,points,nature,moves:skills.split(' ').map(n=>pool.get(n))};
 })];
}
export function partyBuilds(party){return Object.fromEntries(party.map(c=>[c.id,c]));}


