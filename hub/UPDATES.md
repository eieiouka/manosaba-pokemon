# 進行中の対戦を維持する更新方法

## 人狼の公開画面

`https://manosaba-online.onrender.com/onenight/` の変更は `feature/online-pvp` で行う。
人狼の `hub/onenight/index.html`、`hub/onenight/sounds/`、`hub/onenight/publish.mjs` だけを変更すると、Render の静的サイトだけが更新される。
共通サーバーのビルド除外設定には、この3項目とテストファイル（`.test.js` と `.test.mjs`）、Markdown が入っている。
旧URLの画面は次の共通サーバー更新まで以前のバージョンを配信する。
`hub/onenight/strategy.js` はオンライン対戦でも読み込むため、変更時に共通サーバーの更新が必要。
サーバーと画面を同時に変更する場合は新旧バージョンの混在を考慮し、通信の互換性を保つ。

## 共通サーバー上の画面

まのポケ・将棋などの表示テキストや CSS だけを変える場合は GitHub の `live-ui` ブランチの
`hub/display.json` のみを編集する。Render の自動デプロイ対象は
`feature/online-pvp` なので、この操作で対戦サーバーは再起動しない。

```json
{"version":1,"games":{"onenight":[{"file":"html","from":"対戦相手を探しています…","to":"対戦相手を探しています"}]}}
```

- `hub`、`onenight`、`pokemon`、`shogi` を指定できる。人狼の CSS と画面文言は `html` に入っている。Vite の出力は `script` または `style` でメインのビルド済みファイルを指定する。
- 置換元は配信中のビルドに対して順番に適用し、各文字列がちょうど一度現れる必要がある。全変更が一致した場合だけ一括反映する。JSON には維持したい変更をすべて含める。空の `games` で元に戻る。
- 公開リポジトリで配信するため秘密情報を含めない。表示変更用のファイルも本番コードとしてレビューする。
- サーバー起動時と閲覧時に最短60秒間隔で確認する。GitHub 側のキャッシュもあるため数分かかる場合がある。取得エラー時は直近の有効な表示を使う。反映後に画面を再読み込みして確認する。
- 機能変更で次に本番ブランチを更新するときは、表示変更もソースに取り込み、反映済みの置換を整理する。

## 再起動時の復帰

既存の単一インスタンスで /var/data/live-matches を非公開で使う。まのポケ・人狼・将棋の対戦状態を保持する。将棋は復帰時に盤面・残り時間と棋譜を照合し、両者が再接続するまで時計を止める。
チェックポイントは保存から120秒以内で、互換性のあるバージョンに限り復元する。
保存ファイルには一時的なセッション情報が含まれる。公開やリポジトリへの追加は禁止。
永続的な戦績は従来のプロフィール保存先を使用する。再起動を伴う変更は対戦が少ない時間を選ぶ。

動作確認はリポジトリのルートで以下を実行する。

```sh
node hub/test.mjs
node hub/onenight-match.test.mjs
node hub/display.test.mjs
node hub/resume.test.mjs
# hub/build.mjs で将棋ランタイムを用意した後に実行
node hub/shogi-recovery.test.mjs
```
