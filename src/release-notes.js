// Add a new entry at the top for every player-facing release. IDs must
// strictly increase; deploys without gameplay changes need no new entry.
// Use the full character names from data.js in all release titles and changes.
export const RELEASES=[
 {id:15,date:'2026-12-12',title:'ランク降格の廃止',changes:[
  '今後は到達したランクから降格しません。敗北や引き分けでレートが下がる場合も、現在のランクの最低ラインで止まります。',
  '各ボール級の4〜1それぞれで保護します。チャンピオン級1の下限は1800です。プロフィールに現在のレート下限を表示します。',
  'すでに1000未満のレートはそのまま引き継ぎ、以後はさらに下がらず、勝利などによる加点で上がります。'
 ]},
 {id:14,date:'2026-12-12',title:'対人戦のステルスロック演出',changes:[
  '対人戦でもCPU戦と同じ岩を、ステルスロックが設置された側のキャラクターの足元に表示するようにしました。交代後も岩はその場に残ります。'
 ]},
 {id:13,date:'2026-12-12',title:'反動による勝敗判定と対戦記録2件の訂正',changes:[
  '二階堂ヒロのフレアドライブの反動で倒れた場合の勝敗判定を修正しました。',
  '最後の1体同士で、フレアドライブで相手を倒した後に使用者も反動で倒れた場合は、技を使った側の勝利です。',
  '引き分けと記録された以下の2試合を正しい勝敗へ訂正し、双方の戦績とレートに反映しました。',
  '12月11日20:06「馬力強いシェリー vs ヤルル」：馬力強いシェリーの勝利、ヤルルの敗北に訂正。',
  '12月12日3:17「計画性のないナノカ vs トドロクツキ」：計画性のないナノカの勝利、トドロクツキの敗北に訂正。',
  'いずれも勝者のレート増減を＋1から＋17、敗者を−1から−17に訂正し、現在のレートに差額の＋16／−16を反映しました。日時は日本時間です。'
 ]},
 {id:12,date:'2026-12-12',title:'反動技で相打ちになった場合の勝敗修正',changes:[
  '最後の1体同士で、フレアドライブの攻撃と反動で両方が倒れた場合は、技を使った側の勝利になるよう修正。オンライン戦・CPU戦に適用。'
 ]},
 {id:11,date:'2026-12-11',title:'端末間の構築自動同期',changes:[
  '同じプロフィールのPC・スマホで全9構築枠、構築名、選択中の枠を共有。変更を自動保存して同期します。',
  '両端末で構築が異なる場合は、共通化する構築を選択できます。'
 ]},
 {id:10,date:'2026-12-11',title:'過去の技集計の表示修正',changes:[
  '技採用率と従来の技使用率を分けて表示。復元できない過去の試合は集計試合数と母数から除外。'
 ]},
 {id:9,date:'2026-12-11',title:'技の採用率と過去の戦績集計',changes:[
  '技の集計を、実際に使った技から選出時に覚えていた技の採用率へ変更。',
  '運営の保存済み戦績から復元可能な過去の選出・構築採用データも集計。'
 ]},
 {id:8,date:'2026-12-11',title:'持ち物の採用率ランキング',changes:[
  '「強いポケモンを見る」で全13人の持ち物採用率も確認可能。選出時の持ち物を集計します。'
 ]},
 {id:7,date:'2026-12-11',title:'対人戦の使用率ランキング・引き継ぎ改善',changes:[
  '対戦モードに「強いポケモンを見る」を追加。ランダム対戦の選出率・構築採用率・技使用率を表示。',
  'データ引き継ぎで全9構築枠・構築名・使用中の枠も引き継ぎ。旧コードは再発行してください。'
 ]},
 {id:6,date:'2026-12-11',title:'廃止技の自動整理',changes:[
  'アップデートで使えなくなった技だけを構築から削除し、削除した技とキャラクター名を通知。空いた技枠を埋めなくても対戦可能。'
 ]},
 {id:5,date:'2026-12-11',title:'アップデート時の案内改善',changes:[
  '旧バージョンや廃止された技・持ち物・キャラクターを使おうとしたとき、リログを案内するポップアップを表示。'
 ]},
 {id:4,date:'2026-12-11',title:'沢渡ココの技調整・対人戦の表示改善',changes:[
  '沢渡ココが「ねこだまし」を習得。',
  'せんりがん：自分のマイナスの能力ランクをランダムに1種類選んで相手に移す技に変更。',
  '対人戦の能力変化をCPU戦と同じ色付きの▲▼で表示。'
 ]},
 {id:3,date:'2026-12-11',title:'紫藤アリサの習得技追加',changes:[
  '紫藤アリサが「ねこだまし」を習得。場に出た最初のターンだけ成功する優先度+3の物理技。'
 ]},
 {id:2,date:'2026-12-11',title:'沢渡ココのバランス調整',changes:[
  'せんりがんの回避率上昇を廃止。素早さ1段階上昇は維持。',
  '種族値・なまける・きまぐれは変更なし。'
 ]},
 {id:1,date:'2026-12-11',title:'バランス調整・新しい技と持ち物',changes:[
  '二階堂ヒロ：ひかきぼうで自己解凍できるようになり、げきりんを習得。',
  '紫藤アリサ：特性を「こんじょう」に変更。保存済み構築にも適用。',
  '沢渡ココ：種族値を強化。せんりがんは回避率・素早さを1段階ずつ上げる技に変更し、旧千里眼状態を廃止。なまけるを習得。',
  '黒部ナノカ：シルバーバレットは1発ごとに命中判定し、外れた時点で終了。',
  '持ち物：ひかりのこな・かえんだま・どくどくだまを追加。',
  '氷上メルル：専用技ひょうけつを追加。こおり・ねむりの表示と処理を改善。'
 ]}
];
export const UPDATE_SEEN_KEY='manosaba-pokemon-update-seen-v1';

function storedVersion(storage){
 try{
  const n=Number(storage.getItem(UPDATE_SEEN_KEY));
  return Number.isSafeInteger(n)&&n>=0?n:0;
 }catch{return 0}
}
export function pendingReleases(storage,releases=RELEASES){
 const seen=storedVersion(storage);
 // On a first visit, show the current release, not the entire archive.
 return seen===0?releases.slice(0,1):releases.filter(r=>r.id>seen);
}
export function markReleaseSeen(storage,id){
 if(!Number.isSafeInteger(id)||id<=0)return false;
 try{
  storage.setItem(UPDATE_SEEN_KEY,String(Math.max(id,storedVersion(storage))));
  return true;
 }catch{return false}
}
