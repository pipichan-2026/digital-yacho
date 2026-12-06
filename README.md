# デジタル野帳

野外調査で生物を1個体ずつ計測・記録する、スマートフォン向けのWebアプリ（PWA）。
第一弾はイシガイ目二枚貝の計測（殻長・殻高・殻幅・重さ）に対応している。

- 二人一組（測定者が測り、入力者がスマホを操作する）で使うのが基本
- 数値はキーボードを使わず、画面を指で左右になぞる「こすり入力」で入れる
- 記録は端末に保存され、圏外でも使える。電波が戻るとGoogleスプレッドシートへ自動で送られる
- 表示は「ふだん（フィールドノート風）」と「くっきり（屋外・直射日光向け）」を切り替えられる

## フォルダの構成

| フォルダ | 中身 |
|---|---|
| `docs/` | **アプリ本体**（GitHub Pages でこのフォルダを公開する）。`index.html`・`manifest.webmanifest`・`sw.js`・`icons/` |
| `apps-script/` | 受け取り側（Google Apps Script）の `Code.gs` |
| `data/` | 種名リスト（イシガイ目35行：CSVとJSON）。まだアプリには組み込んでいない |
| `design/` | アイコンの原画（SVG・PNG） |
| `notes/` | 設計メモ・今後の予定・試運転チェックリスト |
| `tests/` | 自動テスト（ブラウザでの動作確認、Apps Script の模擬テスト） |

> `docs/` という名前は GitHub Pages の決まり（公開できるのはリポジトリの一番上か `docs/` フォルダだけ）に合わせたもの。説明書きは `notes/` に入っている。

## 動かすまでの手順

### 1. 受け口（Apps Script）
1. Googleスプレッドシートを新しく作り、［拡張機能］→［Apps Script］を開く
2. `apps-script/Code.gs` の中身を貼り付け、`PASSPHRASE` を自分の合言葉に書き換えて保存
   - **本物の合言葉はこのリポジトリには書かない**（Apps Script の画面の中だけで書き換える）
3. ［デプロイ］→［新しいデプロイ］→ 種類「ウェブアプリ」
   - 次のユーザーとして実行：自分／アクセスできるユーザー：全員
4. 表示された `…/exec` のURLを控える
5. コードを直したときは［デプロイを管理］→ 編集 →「新バージョン」（URLは変わらない）

### 2. アプリの公開（GitHub Pages）
1. このフォルダを GitHub のリポジトリにする（無料で Pages を使うには Public）
2. ［Settings］→［Pages］→ Source「Deploy from a branch」、Branch「main」「/docs」→［Save］
3. `https://（ユーザー名）.github.io/（リポジトリ名）/` で開けるようになる

### 3. iPhone での準備
1. Safari で上のURLを開き、右上の設定ボタン（つまみのアイコン）で送信先URLと合言葉を入れて［接続テスト］
2. 共有ボタン →［ホーム画面に追加］。以後は必ずホーム画面のアイコンから開く
   （iPhone では Safari とホーム画面のアプリで保存場所が別になるため）

## 更新するとき

- `docs/` のファイルを変えたら、**`docs/sw.js` の `CACHE` の番号を1つ上げる**（上げないと古い版が端末に残る）
- 画面に出るバージョンは `docs/index.html` の `APP_VERSION`

## テスト

```bash
# ブラウザでの動作確認（Python の playwright が必要）
python3 tests/e2e_test.py

# Apps Script の模擬テスト（Node.js が必要）
node tests/gas_mock_test.js
```

## 関連ドキュメント

- `notes/roadmap.md`：今後の予定とアイデア
- `notes/spreadsheet.md`：スプレッドシートの列と送受信の形
- `notes/design.md`：配色・表示のルール
- `notes/test-checklist.md`：実機での試運転チェックリスト
- `CLAUDE.md`：Claude Code で作業するときの前提
