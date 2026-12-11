// Add a new entry at the top for every player-facing release. IDs must
// strictly increase; deploys without gameplay changes need no new entry.
export const RELEASES=[
 {id:4,date:'2026-12-11',title:'ココの技調整・対人戦の表示改善',changes:[
  'ココが「ねこだまし」を習得。',
  'せんりがん：自分のマイナスの能力ランクをランダムに1種類選んで相手に移す技に変更。',
  '対人戦の能力変化をCPU戦と同じ色付きの▲▼で表示。'
 ]},
 {id:3,date:'2026-12-11',title:'アリサの習得技追加',changes:[
  'アリサが「ねこだまし」を習得。場に出た最初のターンだけ成功する優先度+3の物理技。'
 ]},
 {id:2,date:'2026-12-11',title:'ココのバランス調整',changes:[
  'せんりがんの回避率上昇を廃止。素早さ1段階上昇は維持。',
  '種族値・なまける・きまぐれは変更なし。'
 ]},
 {id:1,date:'2026-12-11',title:'バランス調整・新しい技と持ち物',changes:[
  'ヒロ：ひかきぼうで自己解凍できるようになり、げきりんを習得。',
  'アリサ：特性を「こんじょう」に変更。保存済み構築にも適用。',
  'ココ：種族値を強化。せんりがんは回避率・素早さを1段階ずつ上げる技に変更し、旧千里眼状態を廃止。なまけるを習得。',
  'ナノカ：シルバーバレットは1発ごとに命中判定し、外れた時点で終了。',
  '持ち物：ひかりのこな・かえんだま・どくどくだまを追加。',
  'メルル：専用技ひょうけつを追加。こおり・ねむりの表示と処理を改善。'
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
