// Expanded learnsets. Only effects implemented by battle.js are used.
const rows = [
['normal','physical','たいあたり:40','でんこうせっか:40:100:30:p','しんそく:80:100:5:P','のしかかり:85','メガトンパンチ:80:85','メガトンキック:120:75','ひっかく:40','きりさく:70:100:20:c','からげんき:70:100:20','たたきつける:80:75'],
['normal','special','スピードスター:60:100:20:h','ハイパーボイス:90:100:10:s','スターキャノン:90:90:5','りんしょう:60:100:15:s','おとあらし:90:100:10:s','エコーショット:40:100:15:s'],
['fire','physical','フレアドライブ:120:100:15:rb','ニトロチャージ:50:100:20','ほのおのパンチ:75:100:15:b','ほのおのキバ:65:95:15:b','かえんぐるま:60:100:20:b','ほのおのとっしん:50','ほのおのムチ:80','ひのこぎり:85:95:15:b'],
['fire','special','ひのこ:40:100:25:b','かえんほうしゃ:90:100:15:b','だいもんじ:110:85:5:b','ねっぷう:95:90:10:b','マジカルフレイム:75:100:10:l','かえんバースト:100:90:5'],
['water','physical','アクアジェット:40:100:20:p','アクアテール:90:90','たきのぼり:80:100:15:f','クイックターン:60:100:20:u','シェルブレード:75:95','クラブハンマー:100:90:10:c'],
['water','special','みずでっぽう:40','みずのはどう:60','なみのり:90','ハイドロポンプ:110:80:5','ねっとう:80:100:15:B','バブルこうせん:65'],
['grass','physical','リーフブレード:90:100:15:c','タネばくだん:80','ウッドホーン:75:100:10:d','つるのムチ:45','はっぱカッター:55:95:25:c','パワーウィップ:120:85:10'],
['grass','special','エナジーボール:90','ギガドレイン:75:100:10:d','メガドレイン:40:100:15:d','マジカルリーフ:60:100:20:h','リーフバースト:100:90:5','くさのちかい:80'],
['electric','physical','かみなりパンチ:75','スパーク:65','かみなりのキバ:65:95','ワイルドボルト:90:100:15:r','サンダーキック:100:90'],
['electric','special','10まんボルト:90','かみなり:110:70:10','ほうでん:80','ボルトチェンジ:70:100:20:u','でんげきは:60:100:20:h','エレキショット:70'],
['ice','physical','こおりのつぶて:40:100:30:p','アイスパンチ:75:100:15:i','つららおとし:85:90:10:f','こおりのキバ:65:95:15:i','アイススピナー:80'],
['ice','special','れいとうビーム:90:100:10:i','ふぶき:110:70:5:i','こごえるかぜ:55:95','オーロラビーム:65','こなゆき:40:100:25:i','フリーズドライ:70:100:20:I'],
['fighting','physical','マッハパンチ:40:100:30:p','ドレインパンチ:75:100:10:d','インファイト:120:100:5:x','かわらわり:75','ローキック:65','あしばらい:70','ばくれつパンチ:100:50','きあいストレート:100:85','ごうりきなげ:60','クロスチョップ:100:80:5:c'],
['fighting','special','はどうだん:80:100:20:h','きあいだま:120:70:5','しんくうは:40:100:30:p'],
['poison','physical','どくづき:80','クロスポイズン:70:100:20:c','ポイズンテール:50:100:25:c','ダストシュート:120:80:5'],
['poison','special','ヘドロばくだん:90','ヘドロウェーブ:95','アシッドショット:40','ポイズンスモッグ:50','ようかいえき:40'],
['ground','physical','じしん:100:100:10:n','じならし:60:100:20:n','ドリルライナー:80:95:10:c','10まんばりき:95:95','すなショット:50:85'],
['ground','special','だいちのちから:90','マッドショット:55:95','どろかけ:20','ねっさのだいち:70:100:10:B'],
['flying','physical','つばめがえし:60:100:20:h','ドリルくちばし:80','スカイアタック:90:95','エアステップ:80','ブレイブバード:120:100:15:r'],
['flying','special','エアスラッシュ:75:95:15:f','ぼうふう:110:70','かぜおこし:40','エアカッター:60:95:25:c'],
['psychic','physical','サイコカッター:70:100:20:c','しねんのずつき:80:90:15:f','サイコファング:85','サイコブレイド:80'],
['psychic','special','サイコキネシス:90','サイコブラスト:80','サイケこうせん:65','ねんりき:50','アシストパワー:20:100:10:t','みらいのひかり:85'],
['bug','physical','とんぼがえり:70:100:20:u','シザークロス:80','きゅうけつ:80:100:10:d','むしのやいば:40','とびかかる:80'],
['bug','special','むしのさざめき:90:100:10:s','シグナルビーム:75','むしのはどう:50'],
['rock','physical','いわなだれ:75:90:10:f','ストーンエッジ:100:80:5:c','ロックショット:75:90','がんせきふうじ:60:95','うちおとす:50'],
['rock','special','パワージェム:80','げんしのちから:60'],
['ghost','physical','シャドークロー:70:100:15:c','かげうち:40:100:30:p','ゴーストラッシュ:90','シャドーパンチ:60:100:20:h','ゴーストインパクト:110:90:5'],
['ghost','special','シャドーボール:80','のろいのひかり:65','ナイトショット:60','あやしいかぜ:60'],
['dragon','physical','ドラゴンクロー:80','ドラゴンスイング:60:90','ドラゴンダイブ:100:75:10:f','ワイドブレイカー:60:100:15'],
['dragon','special','りゅうのはどう:85','りゅうのいぶき:60','ドラゴンバースト:100:90:5'],
['dark','physical','つじぎり:70:100:15:c','かみくだく:80','かみつく:60:100:25:f','ふいうち:70:100:5:k','イカサマ:95:100:15:q','はたきおとす:65:100:20:o','じごくづき:80:100:15:z'],
['dark','special','あくのはどう:80:100:15:f','バークアウト:55:95:15:ls','ダークバースト:75'],
['steel','physical','アイアンヘッド:80:100:15:F','バレットパンチ:40:100:30:p','メタルクロー:50:95','アイアンテール:100:75','スマートホーン:70:100:10:h','コメットパンチ:90:90','ヘビープレス:85'],
['steel','special','ラスターカノン:80','ミラーショット:65:85','メタルキャノン:100:90:5'],
['fairy','physical','じゃれつく:90:90:10:a','フェアリーブレード:80','ようせいのつばさ:60'],
['fairy','special','ムーンフォース:95:100:15:L','マジカルシャイン:80','ドレインキッス:50:100:10:D','チャームボイス:40:100:15:hs','ようせいのひかり:70']
];
const flags={p:{priority:1},P:{priority:2},c:{critStage:1},s:{soundMove:true},h:{alwaysHit:true},b:{burnChance:10},B:{burnChance:30},i:{freezeChance:10},I:{freezeChance:10,freezeDry:true},l:{lowerSpA:true},L:{lowerSpAChance:30},a:{lowerAtkChance:10},f:{flinchChance:20},F:{flinchChance:30},d:{drain:.5},D:{drain:.75},u:{pivot:true},x:{selfDefenseDown:true},r:{recoil:1/3},t:{storedPower:true},k:{sucker:true,priority:1},q:{foulPlay:true},o:{knockOff:true},z:{silence:true},n:{contact:false}};
const descriptions={p:'優先度+1。',P:'優先度+2。',c:'急所に当たりやすい。',s:'音技。身代わりを貫通する。',h:'必中。',b:'10%でやけど。',B:'30%でやけど。',i:'10%でこおり。',I:'みずにも抜群、10%でこおり。',l:'相手の特攻を1段階下げる。',L:'30%で相手の特攻を1段階下げる。',a:'10%で相手の攻撃を1段階下げる。',f:'20%でひるみ。',F:'30%でひるみ。',d:'与えたダメージの半分を回復。',D:'与えたダメージの3/4を回復。',u:'攻撃後に交代。',x:'自分の防御・特防が1段階下がる。',r:'与えたダメージの1/3の反動。',t:'能力上昇に応じ威力が上がる。',k:'相手が攻撃する場合のみ先制。',q:'相手の攻撃を参照。',o:'持ち物を落とし、所持時は威力1.5倍。',z:'2ターン音技を封じる。',n:'非接触。'};
export const expandedCatalog=rows.flatMap(([type,category,...entries])=>entries.map(entry=>{const [name,power,accuracy=100,pp=15,code='']=entry.split(':');return {name,type,category,power:+power,accuracy:+accuracy,pp:Math.floor(+pp*1.6),contact:category==='physical',...Object.assign({},...[...code].map(k=>flags[k])),description:[...code].map(k=>descriptions[k]).join('')||'追加効果なし。'};}));
const status=(name,type,pp,description,extra,accuracy=100)=>({name,type,category:'status',power:0,accuracy,pp:Math.floor(pp*1.6),contact:false,description,...extra});
expandedCatalog.push(
status('まもる','normal',10,'先制して相手の技を防ぐ。連続成功率は低下。',{protect:true,priority:4}),
status('みがわり','normal',10,'最大HPの1/4で身代わりを作る。',{substitute:true}),
status('ねむる','psychic',5,'全回復して2ターン眠る。',{rest:true}),
status('りゅうのまい','dragon',20,'自分の攻撃と素早さを1段階ずつ上げる。',{dragonDance:true}),
status('つるぎのまい','normal',20,'攻撃を2段階上げる。',{swordsDance:true}),
status('めいそう','psychic',20,'特攻・特防を1段階上げる。',{calmMind:true}),
status('こうそくいどう','psychic',30,'素早さを2段階上げる。',{agility:true}),
status('ドわすれ','psychic',20,'特防を2段階上げる。',{amnesia:true}),
status('ちょうはつ','dark',20,'3ターン変化技を封じる。',{taunt:true}),
status('アンコール','normal',5,'直前の技を3ターン固定。',{encore:true}),
status('どくどく','poison',10,'相手を猛毒にする。',{toxic:true},90),
status('あくび','normal',10,'次のターン終了時に眠らせる。',{yawn:true}),
status('あやしいひかり','ghost',10,'相手を混乱させる。',{confuse:true}),
status('さいみんじゅつ','psychic',10,'相手を眠らせる。',{sleep:true},60),
status('ねむりごな','grass',15,'相手を眠らせる。',{sleep:true},75),
status('じこさいせい','normal',5,'最大HPの半分回復。',{recover:true}),
status('つきのひかり','fairy',5,'最大HPの半分回復。',{recover:true}),
status('こうごうせい','grass',5,'最大HPの半分回復。',{recover:true}),
status('はねやすめ','flying',5,'最大HPの半分回復。',{recover:true}),
status('ステルスロック','rock',20,'交代時ダメージを与える岩を設置。',{stealthRock:true}),
status('トリックルーム','psychic',5,'5ターン素早さ順を逆転。',{trickRoom:true,priority:-7}),
status('じゅうりょく','psychic',5,'5ターン重力を強くする。',{gravity:true}),
status('すてゼリフ','dark',20,'攻撃・特攻を下げて交代。',{parting:true,pivot:true,soundMove:true}),
status('バトンタッチ','normal',40,'能力変化を引き継いで交代。',{baton:true})
);
// Character-specific secondary types, in thematic order. No new signature moves.
const themes={ema:['fire','psychic','dark','ghost','water'],sherry:['normal','ground','rock','steel','fire'],hanna:['flying','bug','normal','ghost','poison'],hiro:['normal','steel','dark','ground','bug'],margo:['ghost','fairy','normal','poison','electric'],nanoka:['dark','normal','fighting','rock','electric'],anan:['psychic','dark','ghost','grass','normal'],miria:['psychic','fairy','ghost','water','grass'],noa:['ice','psychic','grass','normal','electric'],reia:['normal','dark','flying','rock','ground'],arisa:['normal','electric','dark','ground','flying'],coco:['ghost','normal','fairy','electric','poison'],meruru:['water','fairy','psychic','normal','ghost']};
const utility={ema:'めいそう ちょうはつ あくび アンコール',sherry:'つるぎのまい ちょうはつ ステルスロック こうそくいどう',hanna:'つるぎのまい こうそくいどう ちょうはつ こうごうせい',hiro:'つるぎのまい こうそくいどう ちょうはつ ステルスロック',margo:'トリックルーム すてゼリフ ちょうはつ さいみんじゅつ じゅうりょく めいそう あくび',nanoka:'つるぎのまい こうそくいどう ちょうはつ ステルスロック あやしいひかり',anan:'どくどく あくび ちょうはつ あやしいひかり ドわすれ さいみんじゅつ',miria:'めいそう ドわすれ こうそくいどう じこさいせい あくび',noa:'ドわすれ あくび めいそう ちょうはつ',reia:'つるぎのまい こうそくいどう ちょうはつ ステルスロック',arisa:'つるぎのまい こうそくいどう バトンタッチ ちょうはつ',coco:'ちょうはつ あやしいひかり めいそう ドわすれ こうそくいどう',meruru:'めいそう ドわすれ こうそくいどう あやしいひかり'};
// Ema's curated learnset; intentionally not padded to 50. Other characters keep their own move data.
export const emaRemovedMoves=new Set(["こんじょうアタック","おとあらし","エコーショット","かえんバースト","ねっとう","シャドーボール","イカサマ","かみくだく","バークアウト","メガトンキック","メガトンパンチ","フェアリーブレード","ようせいのつばさ","チャームボイス"]);
export const cocoRemovedMoves=new Set(['サンダーキック','ワイルドボルト','とんぼがえり','シザークロス']);
export const noaRemovedMoves=new Set(['リーフバースト','クラブハンマー','アクアテール']);
export const arisaRemovedMoves=new Set(['ブレイブバード']);
export const ananRemovedMoves=new Set(['イカサマ']);
export const nanokaRemovedMoves=new Set(['かみなりパンチ','ゴーストインパクト','ゴーストラッシュ']);
export const sherryRemovedMoves=new Set(['ストーンエッジ','いわなだれ','きあいストレート','あしばらい','フェアリーブレード','かみなりパンチ']);
// Hanna retains only Stun Spore among powder moves; positive-priority moves remain retired.
// Match the effect as well as the name, so expanding the catalog cannot re-add them.
export const hannaForbiddenMove=m=>!!m&&(Number(m.priority)>0||!!m.sucker||['かげうち','ふいうち'].includes(m.name)||(m.name!=='しびれごな'&&/(?:こな|ごな|粉|ほうし|胞子)/u.test(m.name)));
const sherryCoverage=['アイスパンチ'];
export const retiredMoves=new Set(["ようせいのつばさ","チャームボイス","ゴーストインパクト","ゴーストラッシュ","おとあらし"]);
const emaMoveNames=["まじょごろし","マジカルフレイム","ハイパーボイス","あくのはどう","まもる","みがわり","ねむる","ムーンフォース","めいそう","ちょうはつ","あくび","アンコール","たいあたり","でんこうせっか","のしかかり","ひっかく","きりさく","たたきつける","スピードスター","スターキャノン","りんしょう","じゃれつく","マジカルシャイン","ドレインキッス","ようせいのひかり","だいもんじ","かえんほうしゃ","ねっぷう","ひのこ","サイコキネシス","みらいのひかり","サイコブラスト","サイケこうせん","ねんりき","アシストパワー","ダークバースト","おんがえし","はどうだん","きあいだま","エナジーボール","ギガドレイン","10まんボルト","でんげきは","みずのはどう","なみのり","れいとうビーム","からげんき"];
// Only original moves may have invented effects; official moves use their
// canonical single-battle effects (not doubles-only interactions).
const originalEffects={
 "ドラゴンスイング":{"lowerSpeedChance":50,"description":"50%の確率で相手の素早さを1段階下げる。"},
 "ほのおのムチ":{"lowerDefChance":20,"description":"20%の確率で相手の防御を1段階下げる。"},
 "スカイアタック":{"flinchChance":10,"description":"10%の確率で相手をひるませる。"},
 "リーフバースト":{"description":"追加効果なし。"},
 "ようせいのひかり": {
  "lowerAtkChance": 30,
  "description": "30%の確率で相手の攻撃を1段階下げる。"
 },
 "みらいのひかり": {
  "lowerSpAChance": 20,
  "description": "20%の確率で相手の特攻を1段階下げる。"
 },
 "サイコブラスト": {
  "lowerSpAChance": 20,
  "description": "20%の確率で相手の特攻を1段階下げる。"
 },
 "ダークバースト": {
  "lowerAtkChance": 30,
  "description": "30%の確率で相手の攻撃を1段階下げる。"
 },
 "エコーショット": {
  "lowerSpAChance": 60,
  "description": "音技。身代わりを貫通し、60%の確率で相手の特攻を1段階下げる。"
 },
 "ほのおのとっしん": {
  "burnChance": 30,
  "description": "30%の確率で相手をやけどにする。"
 },
 "むしのやいば": {
  "lowerAtkChance": 50,
  "description": "50%の確率で相手の攻撃を1段階下げる。"
 },
 "むしのはどう": {
  "lowerSpAChance": 50,
  "description": "50%の確率で相手の特攻を1段階下げる。"
 },
 "ナイトショット": {
  "confuseChance": 30,
  "description": "30%の確率で相手を混乱させる。"
 },
 "のろいのひかり": {
  "lowerSpAChance": 30,
  "description": "30%の確率で相手の特攻を1段階下げる。"
 },
 "ごうりきなげ": {
  "lowerAtkChance": 50,
  "description": "50%の確率で相手の攻撃を1段階下げる。"
 },
 "すなショット": {
  "lowerAtkChance": 50,
  "description": "50%の確率で相手の攻撃を1段階下げる。"
 },
 "アシッドショット": {
  "lowerSpDChance": 60,
  "description": "60%の確率で相手の特防を1段階下げる。"
 },
 "ポイズンスモッグ": {
  "lowerSpAChance": 50,
  "description": "50%の確率で相手の特攻を1段階下げる。"
 },
 "ようかいえき": {
  "lowerSpDChance": 60,
  "description": "60%の確率で相手の特防を1段階下げる。"
 },
 "エレキショット": {
  "paralysisChance": 20,
  "description": "20%の確率で相手をまひ状態にする。"
 },
 "フェアリーブレード": {
  "lowerAtkChance": 20,
  "description": "20%の確率で相手の攻撃を1段階下げる。"
 },
 "エアステップ": {
  "flinchChance": 20,
  "description": "20%の確率で相手をひるませる。"
 }
};
const officialEffects={
 "ヘドロばくだん":{"poisonChance":30,"description":"30%の確率で相手をどく状態にする。"},
 "あしばらい":{"lowerSpeedChance":100,"description":"相手の素早さを必ず1段階下げる。"},
 "ドラゴンダイブ":{"flinchChance":20,"description":"20%の確率で相手をひるませる。"},
 "りゅうのいぶき":{"paralysisChance":30,"description":"30%の確率で相手をまひ状態にする。"},
 "ワイドブレイカー":{"lowerAtkChance":100,"description":"相手の攻撃を必ず1段階下げる。"},
 "ニトロチャージ":{"selfSpeedUp":true,"description":"自分の素早さを1段階上げる。"},
 "どくづき":{"poisonChance":30,"description":"30%の確率で相手をどく状態にする。"},
 "かみくだく":{"lowerDefChance":20,"description":"20%の確率で相手の防御を1段階下げる。"},
 "かみつく":{"flinchChance":30,"description":"30%の確率で相手をひるませる。"},
 "ぼうふう":{"confuseChance":30,"description":"30%の確率で相手を混乱させる。"},
 "がんせきふうじ":{"lowerSpeedChance":100,"description":"相手の素早さを必ず1段階下げる。"},
 "かみなりパンチ":{"paralysisChance":10,"description":"10%の確率で相手をまひ状態にする。"},
 "むしのさざめき":{"lowerSpDChance":10,"description":"音技。身代わりを貫通し、10%の確率で相手の特防を1段階下げる。"},
 "シグナルビーム":{"confuseChance":10,"description":"10%の確率で相手を混乱させる。"},
 "とびかかる":{"lowerAtkChance":100,"description":"相手の攻撃を必ず1段階下げる。"},
 "のしかかり": {
  "paralysisChance": 30,
  "description": "30%の確率で相手をまひ状態にする。"
 },
 "10まんボルト": {
  "paralysisChance": 10,
  "description": "10%の確率で相手をまひ状態にする。"
 },
 "サイコキネシス": {
  "lowerSpDChance": 10,
  "description": "10%の確率で相手の特防を1段階下げる。"
 },
 "エナジーボール": {
  "lowerSpDChance": 10,
  "description": "10%の確率で相手の特防を1段階下げる。"
 },
 "ねんりき": {
  "confuseChance": 10,
  "description": "10%の確率で相手を混乱させる。"
 },
 "サイケこうせん": {
  "confuseChance": 10,
  "description": "10%の確率で相手を混乱させる。"
 },
 "みずのはどう": {
  "confuseChance": 20,
  "description": "20%の確率で相手を混乱させる。"
 },
 "ひのこ": {
  "burnChance": 10,
  "description": "10%の確率で相手をやけどにする。"
 },
 "スピードスター": {
  "alwaysHit": true,
  "description": "必中。"
 },
 "でんげきは": {
  "alwaysHit": true,
  "description": "必中。"
 },
 "はどうだん": {
  "alwaysHit": true,
  "description": "必中。"
 },
 "チャームボイス": {
  "alwaysHit": true,
  "soundMove": true,
  "description": "必中の音技。身代わりを貫通する。"
 },
 "りんしょう": {
  "soundMove": true,
  "description": "音技。身代わりを貫通する。"
 },
 "たいあたり": {
  "description": "追加効果なし。"
 },
 "ひっかく": {
  "description": "追加効果なし。"
 },
 "メガトンパンチ": {
  "description": "追加効果なし。"
 },
 "たたきつける": {
  "description": "追加効果なし。"
 },
 "マジカルシャイン": {
  "description": "追加効果なし。"
 },
 "なみのり": {
  "description": "追加効果なし。"
 }
};
function officialMove(m){
 if(m.name==='からげんき')return {...m,facade:true,description:'自分がどく・もうどく・まひ・やけど状態なら威力が2倍。やけどによる物理火力低下を受けない。'};
 if(m.name==='ロックショット')return {...m,power:25,pp:16,contact:false,multiHit:'rock',description:'2～5回連続で攻撃する。いかさまダイスを持つと5回に固定される。'};
 return {...m,...(officialEffects[m.name]??{}),...(originalEffects[m.name]??{})};
}
const returnMove={name:'おんがえし',type:'normal',category:'physical',power:100,accuracy:100,pp:32,contact:true,description:'追加効果なし。'};
function emaLearnset(original){
 const pool=new Map(expandedCatalog.map(m=>[m.name,m]));
 for(const m of original)pool.set(m.name,m);
 pool.set(returnMove.name,returnMove);
 return emaMoveNames.map(name=>{
  const move=pool.get(name);
  if(!move)throw Error('Missing Ema move: '+name);
  return officialMove(move);
 });
}
export function expandLearnset(c,original){
 if(c.id==='ema')return emaLearnset(original);
 const map=new Map(original.filter(m=>c.id!=='hanna'||!hannaForbiddenMove(m)).map(m=>[m.name,m]));
 // Retired names are save-data aliases. Keep Extreme Speed exclusive
 // to its original user rather than granting it to every normal pool.
 const add=m=>{
  if(!m||map.size>=50||map.has(m.name)||m.name==='しんそく')return;
  if(c.id==='hanna'&&hannaForbiddenMove(m))return;
  if(c.id!=='hiro'&&['フレアドライブ','ニトロチャージ','ワイドブレイカー','りゅうのまい'].includes(m.name))return;
  if(c.id==='nanoka'&&m.name==='シャドークロー')return;
  map.set(m.name,m);
 };
 const lookup=name=>expandedCatalog.find(m=>m.name===name);
 for(const n of ('まもる みがわり ねむる '+utility[c.id]).split(' '))add(lookup(n));
 // Reserve thematic utility and coverage before allocating generic slots.
 const featured={
  sherry:'じしん ストーンエッジ コメットパンチ',
  hanna:'どくづき シザークロス ブレイブバード',
  hiro:'アイアンヘッド かみくだく ドリルライナー インファイト りゅうのまい',
  margo:'ムーンフォース シャドーボール ボルトチェンジ',
  nanoka:'ドレインパンチ ストーンエッジ かみなりパンチ',
  anan:'ギガドレイン バークアウト シャドーボール',
  miria:'ねっとう ギガドレイン ドレインキッス',
  noa:'フリーズドライ れいとうビーム ギガドレイン',
  reia:'はたきおとす ふいうち つばめがえし じしん',
  arisa:'ワイルドボルト はたきおとす ブレイブバード',
  coco:'かげうち じゃれつく どくづき ワイルドボルト',
  meruru:'シャドーボール ドレインキッス なみのり'
 };
 for(const name of featured[c.id].split(' '))add(lookup(name));
 // Huge Power makes Sherry a physical attacker even after her base Attack reduction.
 const attackType=c.id==='sherry'||c.base[1]>=c.base[3]?'physical':'special';
 // Preserve Coco's existing move pool when its battle typing changes.
 // Its Electric attacks are added below without displacing saved moves.
 // Preserve Sherry's existing learnset through her battle-type change.
 const primaryTypes=c.id==='coco'?['psychic','dark']:c.id==='sherry'?['fairy','fighting']:c.types;
 const types=[...new Set([...primaryTypes,...themes[c.id]])];
 for(const t of primaryTypes)for(const m of expandedCatalog.filter(m=>m.type===t&&m.category!=='status'))add(m);
 // Coverage is bounded per secondary type, with the stronger attacking stat first.
 for(const t of types.filter(t=>!primaryTypes.includes(t))) {
  const group=expandedCatalog.filter(m=>m.type===t&&m.category!=='status').sort((a,b)=>Number(b.category===attackType)-Number(a.category===attackType)||b.power*b.accuracy-a.power*a.accuracy);
  for(const m of group.slice(0,6))add(m);
 }
 for(const t of types)for(const m of expandedCatalog.filter(m=>m.type===t&&m.category!=='status'))add(m);
 if(c.id==='hanna')map.set('フェアリーブレード',lookup('フェアリーブレード'));
 if(c.id==='meruru')map.set('ひょうけつ',{name:'ひょうけつ',type:'ice',category:'status',power:0,accuracy:100,pp:8,contact:false,freezeStatus:true,description:'相手をこおり状態にする。こおりタイプには無効。こおりは行動時に25%で解け、2回行動不能になった後は次の行動時に必ず解ける。フレアドライブやねっとうなどの自己解凍技でも解除できる。'});
 if(c.id==='meruru')map.set('ぜったいれいど',{name:'ぜったいれいど',type:'ice',category:'special',power:0,accuracy:30,pp:8,contact:false,ohko:true,description:'一撃必殺技。命中すると相手をひんしにする。こおりタイプには無効。'});
 if(c.id==='coco'){
  for(const move of expandedCatalog.filter(m=>m.type==='electric'&&m.category!=='status'))map.set(move.name,move);
  map.set('ボルテッカー',{name:'ボルテッカー',type:'electric',category:'physical',power:120,accuracy:100,pp:24,contact:true,recoil:1/3,paralysisChance:10,description:'与えたダメージの1/3の反動を受ける。10%の確率で相手をまひ状態にする。'});
  for(const name of cocoRemovedMoves)map.delete(name);
  map.set('かなしばり',status('かなしばり','normal',20,'相手が最後に使った技を4ターン封じる。交代で解除される。',{disable:true}));
  map.set('でんじは',status('でんじは','electric',20,'相手をまひ状態にする。じめん・でんきタイプには無効。',{paralyze:true},90));
 }
 if(c.id==='noa')for(const name of noaRemovedMoves)map.delete(name);
 if(c.id==='arisa'){
  for(const name of arisaRemovedMoves)map.delete(name);
  map.set('とびはねる',{name:'とびはねる',type:'flying',category:'physical',power:85,accuracy:85,pp:8,contact:true,bounce:true,paralysisChance:30,description:'1ターン目に空中へ飛び上がり、2ターン目に攻撃する。空中ではほとんどの技を受けない。30%の確率で相手をまひさせる。じゅうりょく中は使えない。'});
 }
 if(c.id==='anan'){
  for(const name of ananRemovedMoves)map.delete(name);
  map.set('ナイトヘッド',{name:'ナイトヘッド',type:'ghost',category:'special',power:0,accuracy:100,pp:24,contact:false,fixedDamage:50,description:'相手に自分のレベルと同じ50の固定ダメージを与える。ノーマルタイプには無効。'});
 }
 if(c.id==='nanoka'){
  for(const name of nanokaRemovedMoves)map.delete(name);
  const sweep=lookup('あしばらい');if(!map.has(sweep.name))map.set(sweep.name,sweep);
 }
 if(c.id==='sherry'){
  for(const name of sherryRemovedMoves)map.delete(name);
  for(const name of sherryCoverage){const m=lookup(name);if(m&&!map.has(name))map.set(name,m);}
 }
 return [...map.values()].filter(m=>!retiredMoves.has(m.name)&&(c.id!=='hanna'||!hannaForbiddenMove(m))).map(officialMove);
}


