// 仮設定。種族値は HP / A / B / C / D / S の順。
const ppTable={'まじょごろし':10,'マジカルフレイム':10,'ハイパーボイス':10,'あくのはどう':15,'ゴリラパンチ':10,'じゃれつく':10,'じごくづき':15,'マッハパンチ':30,'リーフブレード':15,'つじぎり':15,'かぜのやいば':5,'ふいうち':5,'しっとのまい':20,'サイコカッター':20,'インファイト':5,'ひかきぼう':10,'とんぼがえり':20,'アイアンヘッド':15,'シャドーボール':15,'かげうち':30,'かみくだく':15,'どくづき':20,'ラスターカノン':10,'10まんボルト':15,'だいちのちから':10,'げんわくのこえ':10,'トリックルーム':5,'すてゼリフ':20,'イカサマ':15,'じゅうりょく':5,'ちょうはつ':20,'シルバーバレット':5,'かげぬい':10,'シャドークロー':15,'どくどく':10,'あくび':10,'まもる':10,'ねっとう':15,'ドわすれ':20,'ねむる':5,'アンコール':5,'きりさくレイピア':5,'れいとうビーム':10,'フリーズドライ':20,'ふぶき':5,'こおりのつぶて':30,'がむしゃら':5,'かなしばり':20,'つけあがる':10,'こうそくいどう':30,'すばやいはっか':10,'みがわり':10,'バトンタッチ':40,'いれかわり':5,'めいそう':20,'アシストパワー':10,'ムーンフォース':15,'つきのひかり':5,'なまける':5,'あさのひかり':5,'しんそく':5,'つるぎのまい':20};
const nonContactMoves=new Set(['かぜのやいば','シルバーバレット','かげぬい']);
const move=(name,type,category,power,accuracy=100,extra={})=>({name,type,category,power,accuracy,pp:Math.floor((ppTable[name]??10)*8/5),contact:category==='physical'&&!nonContactMoves.has(name),...extra});
export const selfThawMoves=new Set(['ひかきぼう','フレアドライブ','かえんぐるま','せいなるほのお','かえんボール','クロスフレイム','もえつきる','ねっとう','スチームバースト','ねっさのだいち','シャカシャカほう']);
export const freezeDescription='相手をこおり状態にする。こおりタイプには無効。こおりは行動時に25%で解け、2回行動不能になった後は次の行動時に必ず解ける。フレアドライブやねっとうなどの自己解凍技でも解除できる。';
export const struggle=move('わるあがき','normal','physical',50,100,{pp:null,struggle:true,description:'使える技がないときだけ使う。最大HPの1/4の反動を受ける。'});
export const types={normal:'ノーマル',fire:'ほのお',water:'みず',electric:'でんき',grass:'くさ',ice:'こおり',fighting:'かくとう',poison:'どく',ground:'じめん',flying:'ひこう',psychic:'エスパー',bug:'むし',rock:'いわ',ghost:'ゴースト',dragon:'ドラゴン',dark:'あく',steel:'はがね',fairy:'フェアリー'};
export const colors={normal:'#92999e',fire:'#dd693b',water:'#4189da',electric:'#c6a52c',grass:'#5d9c49',ice:'#60a5b9',fighting:'#b44f42',poison:'#9655ac',ground:'#b99153',flying:'#7d8ac9',psychic:'#cf548c',bug:'#82943c',rock:'#998b52',ghost:'#7462a2',dragon:'#6551c9',dark:'#54475e',steel:'#708897',fairy:'#cb79b0'};
export const items={
 scarf:{name:'こだわりスカーフ',description:'素早さが1.5倍になるが、最初に選んだ技しか使えなくなる。交代すると技の固定が解除される。',stat:5,choice:true},
 specs:{name:'こだわりメガネ',description:'特攻が1.5倍になるが、最初に選んだ技しか使えなくなる。交代すると技の固定が解除される。',stat:3,choice:true},
 band:{name:'こだわりハチマキ',description:'攻撃が1.5倍になるが、最初に選んだ技しか使えなくなる。交代すると技の固定が解除される。',stat:1,choice:true},
 sash:{name:'きあいのタスキ',description:'HPが満タンのとき、倒れるダメージを受けてもHPが1残る。一度使うとなくなる。'},
 neverMeltIce:{name:'とけないこおり',description:'こおりタイプの攻撃技の威力が1.2倍になる。'},
 orb:{name:'いのちのたま',description:'攻撃技のダメージが1.3倍になる。攻撃が命中すると、技の終了後に最大HPの1/10を失う。'},
 blackSludge:{name:'くろいヘドロ',description:'毎ターン終了時、どくタイプなら最大HPの1/16を回復し、それ以外は最大HPの1/8のダメージを受ける。'},
 leftovers:{name:'たべのこし',description:'毎ターン終了時に最大HPの1/16を回復する。'},
 flameOrb:{name:'かえんだま',description:'ターン終了時、状態異常でなければ自分をやけどにする。ほのおタイプには無効。',ailment:'burn'},
 toxicOrb:{name:'どくどくだま',description:'ターン終了時、状態異常でなければ自分をもうどくにする。どく・はがねタイプには無効。',ailment:'toxic'},
 brightPowder:{name:'ひかりのこな',description:'相手から受ける技の命中率を0.9倍にする。必中技と一撃必殺技には効果がない。'},
 dice:{name:'いかさまダイス',description:'シルバーバレットは6回を試みる（外すと終了）。ロックショットは5回の連続攻撃になる。'},
 psychicSeed:{name:'サイコシード',description:'サイコフィールド中に特防が1段階上がる。一度使うとなくなる。'},
 terrain:{name:'グランドコート',description:'自分が展開するフィールドの持続時間を5ターンから8ターンに延ばす。'},
 helmet:{name:'ゴツゴツメット',description:'相手の接触技を受けるたび、相手の最大HPの1/6のダメージを与える。'},
 vest:{name:'とつげきチョッキ',description:'特防が1.5倍になるが、変化技を選べなくなる。',stat:4},
 chesto:{name:'カゴのみ',description:'ねむり状態になると、すぐに目を覚ます。一度使うとなくなる。'},
 sitrus:{name:'オボンのみ',description:'HPが最大HPの半分以下になると、最大HPの1/4を回復する。一度使うとなくなる。',berryHeal:0.25},
 balloon:{name:'ふうせん',description:'地面にいない扱いになり、じめん技を無効にする。攻撃技が本体に命中すると割れる。'},
 wideLens:{name:'こうかくレンズ',description:'技の命中率が1.1倍になる。必中技と一撃必殺技には影響しない。'},
 expertBelt:{name:'たつじんのおび',description:'効果抜群の攻撃技のダメージを1.2倍にする。'},
 redCard:{name:'レッドカード',description:'攻撃技を受けて生き残ると、相手をランダムな控えに強制交代させる。一度使うとなくなる。'},
 lum:{name:'ラムのみ',cure:'all',description:'状態異常や混乱になったとき、すぐに治す。'},
 cheri:{name:'クラボのみ',cure:'paralysis',description:'まひを治す。'},
 pecha:{name:'モモンのみ',cure:'poison',description:'どく・もうどくを治す。'},
 rawst:{name:'チーゴのみ',cure:'burn',description:'やけどを治す。'},
 aspear:{name:'ナナシのみ',cure:'freeze',description:'こおりを治す。'},
 persim:{name:'キーのみ',cure:'confusion',description:'混乱を治す。'},
 oran:{name:'オレンのみ',berryHeal:10,description:'HPが半分以下のとき、HPを10回復する。'},
 leppa:{name:'ヒメリのみ',ppRestore:10,description:'技のPPが0になると、その技のPPを10回復する。'},
 liechi:{name:'チイラのみ',pinchStat:1,description:'HPが1/4以下で攻撃を1段階上げる。'},
 ganlon:{name:'リュガのみ',pinchStat:2,description:'HPが1/4以下で防御を1段階上げる。'},
 petaya:{name:'ヤタピのみ',pinchStat:3,description:'HPが1/4以下で特攻を1段階上げる。'},
 apicot:{name:'ズアのみ',pinchStat:4,description:'HPが1/4以下で特防を1段階上げる。'},
 salac:{name:'カムラのみ',pinchStat:5,description:'HPが1/4以下で素早さを1段階上げる。'},
 lansat:{name:'サンのみ',pinchCrit:true,description:'HPが1/4以下で急所ランクを2段階上げる。'},
 starf:{name:'スターのみ',pinchRandom:true,description:'HPが1/4以下でランダムな能力を2段階上げる。'},
 ...Object.fromEntries([
  ['chilan','ホズ','normal'],['occa','オッカ','fire'],['passho','イトケ','water'],
  ['wacan','ソクノ','electric'],['rindo','リンド','grass'],['yache','ヤチェ','ice'],
  ['chople','ヨプ','fighting'],['kebia','ビアー','poison'],['shuca','シュカ','ground'],
  ['coba','バコウ','flying'],['payapa','ウタン','psychic'],['tanga','タンガ','bug'],
  ['charti','ヨロギ','rock'],['kasib','カシブ','ghost'],['haban','ハバン','dragon'],
  ['colbur','ナモ','dark'],['babiri','リリバ','steel'],['roseli','ロゼル','fairy']
 ].map(([id,name,type])=>[id,{name:name+'のみ',resistType:type,description:type==='normal'?'ノーマルタイプの攻撃技のダメージを一度だけ半減する。':types[type]+'タイプの効果抜群の攻撃技のダメージを一度だけ半減する。'}]))
};
export const originalRoster=[
{id:'ema',item:'scarf',name:'桜羽エマ',short:'エマ',mark:'桜',color:'#e89aaa',types:['normal','fairy'],ability:'まじょのあかし',abilityDescription:'自分が最後の1人として場に出たとき、素早さが2段階上がる。',points:[1,0,1,32,0,32],nature:[100,90,100,100,100,110],base:[93,72,88,98,100,75],moves:[move('まじょごろし','fairy','special',40,95,{multiHit:'fainted',sound:'gun_shot',description:'敵味方で現在ひんしになっている人数だけ連続攻撃する。復活して生存している者は数えない。1発ごとに命中95で判定を行い、外すと攻撃が終了する。誰もひんしになっていない場合は失敗する。'}),move('マジカルフレイム','fire','special',75,100,{sound:'explosion',lowerSpA:true,description:'相手の特攻を1段階下げる。'}),move('ハイパーボイス','normal','special',90,100,{sound:'explosion',soundMove:true,description:'音の波で相手を攻撃する。身代わりを貫通する。'}),move('あくのはどう','dark','special',80,100,{flinchChance:20,description:'20%の確率で相手をひるませる。'})]},
{id:'sherry',item:'vest',name:'橘シェリー',short:'シェリー',mark:'橘',color:'#edb77a',types:['fighting','ground'],ability:'ちからもち',abilityDescription:'攻撃の実数値が2倍になる。',points:[0,32,32,0,2,0],nature:[100,110,100,100,100,90],base:[85,55,100,63,75,48],moves:[move('ゴリラパンチ','fighting','physical',80,100,{latePower:true,drain:0.75,description:'後攻で攻撃すると威力が2倍になる。与えたダメージの3/4だけHPを回復する。'}),move('じゃれつく','fairy','physical',90,90,{lowerAtkChance:10,description:'10%の確率で相手の攻撃を1段階下げる。'}),move('じごくづき','dark','physical',80,100,{silence:true,description:'相手は2ターンの間、音を使う技を出せなくなる。'}),move('マッハパンチ','fighting','physical',40,100,{priority:1,description:'優先度+1で先に攻撃する。'})]},
{id:'hanna',item:'sash',name:'遠野ハンナ',short:'ハンナ',mark:'羽',color:'#8db5df',types:['grass','dark'],ability:'ふゆう',abilityDescription:'じめんタイプの技を無効にする。',base:[45,126,63,65,61,130],points:[2,32,0,0,0,32],nature:[100,100,100,90,100,110],moves:[move('リーフブレード','grass','physical',90,100,{critStage:1,sound:'cut',description:'急所に当たりやすい。'}),move('つじぎり','dark','physical',70,100,{critStage:1,sound:'cut',description:'急所に当たりやすい。'}),move('かぜのやいば','flying','physical',90,90,{critStage:1,raiseCrit:1,sound:'cut',description:'急所に当たりやすい。命中すると自分の急所ランクが1段階上がる。'}),move('しっとのまい','dark','status',0,100,{dance:true,description:'自分の攻撃と急所ランクを1段階ずつ上げる。'})]},
{id:'hiro',item:'band',name:'二階堂ヒロ',short:'ヒロ',mark:'衡',color:'#baa8df',types:['fire','dragon'],ability:'しにもどり',abilityDescription:'1バトルに1回、ひんしになるとHP1で復活し、控えと交代する。能力変化と状態異常を解除する。控えがいない場合は発動しない。',base:[91,113,87,62,82,95],points:[2,32,0,0,0,32],nature:[100,110,100,90,100,100],moves:[move('ひかきぼう','fire','physical',90,100,{burnChance:30,sound:'hit',description:'30%の確率で相手をやけどにする。'}),move('ドラゴンクロー','dragon','physical',80,100,{pp:24,description:'追加効果なし。'}),move('とんぼがえり','bug','physical',70,100,{pivot:true,description:'攻撃した後、控えの魔法少女と交代する。'}),move('でんこうせっか','normal','physical',40,100,{priority:1,pp:48,description:'優先度+1で先に攻撃する。'})]},
{id:'margo',item:'terrain',name:'宝生マーゴ',short:'マーゴ',mark:'影',color:'#b58bb7',types:['psychic','dark'],ability:'サイコメイカー',abilityDescription:'場に出るとサイコフィールドを5ターン展開する。',base:[95,58,90,67,85,44],ivs:[31,31,31,31,31,0],points:[32,0,32,0,2,0],nature:[100,100,110,100,100,90],moves:[move('げんわくのこえ','fairy','status',0,100,{yawn:true,soundMove:true,alwaysHit:true,description:'必中の音技。相手をねむけ状態にし、次のターン終了時に眠らせる。身代わりを貫通する。'}),move('イカサマ','dark','physical',95,100,{foulPlay:true,description:'相手の攻撃実数値を使ってダメージを計算する。'}),move('トリックルーム','psychic','status',0,100,{trickRoom:true,priority:-7,description:'5ターンの間、同じ優先度では素早さが低い方から行動する。再使用すると解除する。'}),move('すてゼリフ','dark','status',0,100,{parting:true,soundMove:true,pivot:true,description:'相手の攻撃・特攻を1段階ずつ下げ、控えと交代する。音技なので身代わりを貫通する。'})]},
{id:'nanoka',item:'dice',name:'黒部ナノカ',short:'ナノカ',mark:'黒',color:'#a7c9bf',types:['steel','ghost'],ability:'げんし',abilityDescription:'相手の接触技を20%の確率で回避する。',base:[78,118,93,66,83,122],points:[32,2,0,0,0,32],nature:[100,100,100,90,100,110],moves:[move('シルバーバレット','steel','physical',20,95,{multiHit:'silver',contact:false,sound:'gun_shot',description:'1～6回連続攻撃する。いかさまダイスを持つと6回を試みる。1発ごとに命中95で判定を行い、外すと攻撃が終了する。'}),move('かげぬい','ghost','physical',80,100,{trap:true,sound:'gun_shot',description:'相手の影を縫い付け、交代できなくする。ゴーストタイプには交代封じが効かない。'}),move('しんそく','normal','physical',80,100,{priority:2,description:'優先度+2で先に攻撃する。'}),move('つるぎのまい','normal','status',0,100,{swordsDance:true,description:'自分の攻撃を2段階上げる。'})]}
];
// 第2期の調整用。技・タイプ・特性・育成は今後個別に決める。
const trialCharacter=(id,name,short,color)=>({
 id,name,short,color,mark:short[0],types:['normal'],ability:null,
 abilityDescription:'仮設定（特性未定）',item:null,
 base:[80,80,80,80,80,80],points:[2,32,0,32,0,0],nature:[100,100,100,100,100,100],
 moves:[
  move('のしかかり','normal','physical',85,100,{description:'調整用の仮技。'}),
  move('ハイパーボイス','normal','special',90,100,{soundMove:true,description:'音技。身代わりを貫通する。'}),
  move('マジカルフレイム','fire','special',75,100,{lowerSpA:true,description:'相手の特攻を1段階下げる。'}),
  move('あくのはどう','dark','special',80,100,{flinchChance:20,description:'20%の確率で相手をひるませる。'})
 ]
});
export const nextRoster=[
 {...trialCharacter('anan','夏目アンアン','アンアン','#a6a4df'),types:['poison','bug'],item:'blackSludge',ability:'せんのう',abilityDescription:'場に出るたび、相手の攻撃を1段階下げる。',base:[77,52,83,70,72,58],points:[32,0,32,0,2,0],nature:[100,90,110,100,100,100],moves:[move('どくどく','poison','status',0,90,{toxic:true,description:'相手をもうどくにする。どくタイプが使うと必中。'}),move('あくび','normal','status',0,100,{yawn:true,description:'次のターンの終了時に相手を眠らせる。'}),move('なまける','normal','status',0,100,{recover:true,description:'自分の最大HPの1/2を回復する。'}),move('あやつりにんぎょう','psychic','physical',80,100,{puppet:true,contact:false,description:'相手の攻撃と特攻の高い方を参照する非接触技。'})]},
 {...trialCharacter('miria','佐伯ミリア','ミリア','#a1c8d7'),types:['normal'],item:'psychicSeed',ability:'むこせい',abilityDescription:'自分が与える・受ける攻撃技のタイプ相性をすべて等倍にする。タイプ無効も無視する。',base:[82,74,84,81,77,76],points:[32,0,32,0,2,0],nature:[100,90,110,100,100,100],moves:[move('いれかわり','normal','physical',20,100,{contact:true,swapStages:true,description:'攻撃が命中した後、相手と能力ランク・状態異常・状態変化のうち、自分に有利なものだけを入れ替える。ちょうはつ・音技封じ・混乱・ねむけも対象。双方が状態異常の場合、もうどくをどくと交換する場合のみ対象。'}),move('めいそう','psychic','status',0,100,{calmMind:true,description:'自分の特攻と特防を1段階ずつ上げる。'}),move('アシストパワー','psychic','special',20,100,{storedPower:true,description:'自分の能力ランクの上昇1段階につき威力が20上がる。急所ランクは含まない。'}),move('あさのひかり','normal','status',0,100,{recover:true,description:'自分の最大HPの1/2を回復する。'})]},
 {...trialCharacter('noa','城ケ崎ノア','ノア','#e3b6c8'),types:['water','fairy'],ability:'てんねん',abilityDescription:'攻撃・防御時に相手の能力ランク変化を無視する。',base:[75,61,75,95,80,42],item:'chesto',points:[32,0,32,0,2,0],nature:[100,100,110,100,100,90],moves:[move('えきたいそうさ','water','special',70,100,{liquidControl:true,description:'相手が状態異常なら威力が2倍になる。みず・くさタイプにも効果抜群。'}),move('ねっとう','water','special',80,100,{burnChance:30,description:'30%の確率で相手をやけどにする。'}),move('ドわすれ','psychic','status',0,100,{amnesia:true,description:'自分の特防を2段階上げる。'}),move('ねむる','psychic','status',0,100,{rest:true,description:'HPを全回復し、状態異常を治す。その後2ターン眠る。'})]},
 {...trialCharacter('reia','蓮見レイア','レイア','#e0b683'),types:['steel','fighting'],item:'orb',base:[84,106,87,59,84,121],points:[2,32,0,0,0,32],nature:[100,100,100,90,100,110],moves:[move('きりさくレイピア','steel','physical',120,100,{selfDefenseDown:true,sound:'cut',description:'攻撃が成功すると自分の防御と特防が1段階ずつ下がる。'}),move('インファイト','fighting','physical',120,100,{selfDefenseDown:true,description:'自分の防御と特防が1段階下がる。'}),move('つるぎのまい','normal','status',0,100,{swordsDance:true,description:'自分の攻撃を2段階上げる。'}),move('たいあたり','normal','physical',40,100,{pp:56,description:'相手に体当たりして攻撃する。'})],ability:'しせんゆうどう',abilityDescription:'先発以外で場に出た時、その時点の相手の通常交代を封じる。双方が交代する場合は交代後の相手が対象。どちらかが場を離れるまで有効。ゴーストタイプは対象外。交代技や瀕死による交代は可能。'},
 {...trialCharacter('arisa','紫藤アリサ','アリサ','#ba9dd3'),types:['fire','fighting'],base:[79,145,66,57,63,112],item:'sitrus',points:[32,0,0,0,32,2],nature:[100,100,100,90,110,100],ability:'ぎゃくじょう',abilityDescription:'ダメージを受けるたびに攻撃と素早さが1段階ずつ上がり、防御と特防が1段階ずつ下がる。連続技は1発ごとに発動し、毒や反動、持ち物、設置技などのダメージでも発動する。',moves:[move('すばやいはっか','fire','special',20,100,{ignite:true,priority:1,description:'優先度+1。命中すると相手をやけどにし、自分の攻撃を1段階上げる。'}),move('まもる','normal','status',0,100,{protect:true,priority:4,description:'先制して相手の技から身を守る。連続で成功すると次の成功率が1/3ずつ下がる。'}),move('みがわり','normal','status',0,100,{substitute:true,description:'最大HPの1/4を消費して身代わりを作る。'}),move('バトンタッチ','normal','status',0,100,{baton:true,description:'能力ランクと身代わりを引き継いで控えと交代する。'})]},
 {...trialCharacter('coco','沢渡ココ','ココ','#d9b5e0'),types:['electric','psychic'],item:'leftovers',base:[70,70,70,70,70,70],points:[0,32,2,0,0,32],nature:[100,100,100,90,100,110],ability:'やつあたり',abilityDescription:'状態異常の間、攻撃が2倍、素早さが1.5倍になる。やけどによる物理攻撃の威力低下を無視する。',moves:[move('がむしゃら','normal','physical',0,100,{endeavor:true,description:'相手のHPが自分より多いとき、自分と同じHPになるまで減らす。タイプ無効は有効。'}),move('みがわり','normal','status',0,100,{substitute:true,description:'最大HPの1/4を消費して身代わりを作る。'}),move('つけあがる','dark','physical',20,100,{storedPower:true,description:'自分の能力ランクの上昇1段階につき威力が20上がる。急所ランクは含まない。'}),move('ちょうはつ','dark','status',0,100,{taunt:true,description:'3ターンの間、相手は変化技を使えなくなる。'})]}
];
export const meruru={...trialCharacter('meruru','氷上メルル','メルル','#a6d6e8'),types:['ice'],item:'neverMeltIce',base:[72,76,64,126,72,123],points:[2,0,0,32,0,32],nature:[100,90,100,100,100,110],ability:'ちゆのまほう',abilityDescription:'毎ターン終了時に自分の状態異常を解除し、最大HPの1/8を回復する。',moves:[move('れいとうビーム','ice','special',90,100,{freezeChance:10,description:'10%の確率で相手をこおり状態にする。'}),move('フリーズドライ','ice','special',70,100,{freezeDry:true,freezeChance:10,description:'みずタイプにも効果抜群。10%の確率で相手をこおり状態にする。'}),move('ふぶき','ice','special',110,70,{freezeChance:10,description:'10%の確率で相手をこおり状態にする。'}),move('こおりのつぶて','ice','physical',40,100,{priority:1,contact:false,description:'優先度+1で先制攻撃する。'})]};
// レイア調整用。メルルのデータは別途保持する。
export const roster=[...originalRoster,...nextRoster,meruru];
// 攻撃側のタイプ相性。記載なしは等倍。
const chart={
normal:[[],['rock','steel'],['ghost']],fire:[['grass','ice','bug','steel'],['fire','water','rock','dragon'],[]],water:[['fire','ground','rock'],['water','grass','dragon'],[]],electric:[['water','flying'],['electric','grass','dragon'],['ground']],grass:[['water','ground','rock'],['fire','grass','poison','flying','bug','dragon','steel'],[]],ice:[['grass','ground','flying','dragon'],['fire','water','ice','steel'],[]],fighting:[['normal','ice','rock','dark','steel'],['poison','flying','psychic','bug','fairy'],['ghost']],poison:[['grass','fairy'],['poison','ground','rock','ghost'],['steel']],ground:[['fire','electric','poison','rock','steel'],['grass','bug'],['flying']],flying:[['grass','fighting','bug'],['electric','rock','steel'],[]],psychic:[['fighting','poison'],['psychic','steel'],['dark']],bug:[['grass','psychic','dark'],['fire','fighting','poison','flying','ghost','steel','fairy'],[]],rock:[['fire','ice','flying','bug'],['fighting','ground','steel'],[]],ghost:[['psychic','ghost'],['dark'],['normal']],dragon:[['dragon'],['steel'],['fairy']],dark:[['psychic','ghost'],['fighting','dark','fairy'],[]],steel:[['ice','rock','fairy'],['fire','water','electric','steel'],[]],fairy:[['fighting','dragon','dark'],['fire','poison','steel'],[]]};
export function effectiveness(type,defTypes){const [weak,resist,immune]=chart[type];return defTypes.reduce((n,t)=>n*(immune.includes(t)?0:weak.includes(t)?2:resist.includes(t)?.5:1),1)}



