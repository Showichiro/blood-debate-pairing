# Tabula — ディベート対戦表

**「大会も練習会も、もっと気軽に。」**  
ディベート大会運営のノウハウをアルゴリズム化し、対戦表の作成から配布までワンストップで完結する **[Blood](https://github.com/anomalyco/blood) v0.0.29（WebAssembly / `pkg/ui/web` + WebGPU・Canvas 2D）** 製 Web アプリです。

- **ライブ公開（Cloudflare Workers）:** https://tabula.showichiro.dev/
- **Cloudflare Workers 設定:** `cloudflare.config.ts`（`cf` 1.4 ネイティブ設定・Static Assets `./docs` / カスタムドメイン `tabula.showichiro.dev`）を同梱（`npm run deploy` / `npx cf deploy docs` でデプロイ可能）
- **要件定義 & フェーズ計画:** [REQUIREMENTS.md](REQUIREMENTS.md)

## 30秒紹介動画

[![Tabula 30秒紹介動画プレビュー](promo/contact-sheet.png)](https://github.com/Showichiro/blood-debate-pairing/blob/main/promo/tabula-promo-vertical.mp4)

- **再生（GitHub）:** [promo/tabula-promo-vertical.mp4](https://github.com/Showichiro/blood-debate-pairing/blob/main/promo/tabula-promo-vertical.mp4)（`1080×1920` / 30fps / H.264 + AAC / 30.0s）
- **直接ダウンロード:** [raw MP4](https://github.com/Showichiro/blood-debate-pairing/raw/main/promo/tabula-promo-vertical.mp4)

## モバイル画面（実データでの作成〜配布フロー）

| メンバー入力 | 自動生成・制約OK | 共有・出力 | 閲覧専用ビューアー |
| --- | --- | --- | --- |
| ![メンバー入力](promo/captures/v3_01_start_modal.png) | ![自動生成・制約OK](promo/captures/v3_02_schedule_own.png) | ![共有・出力](promo/captures/v3_03_share_own.png) | ![閲覧専用ビューアー](promo/captures/v3_04_viewer_own.png) |

## 主な機能

- **4タブ構成（ワークフロー順）:** `マスタ` / `設定` / `対戦表` / `集計`（閲覧専用モードは `対戦表` / `集計` の2タブ）
- **サンプル & 自分の大会オンボーディング:** 初回はサンプル対戦表を即表示し、「自分の大会を始める」からチーム名・ジャッジ名を入力して開始可能（未生成時は `マスタ`、生成後は `対戦表` を自動で初期表示）
- **対戦表の自動最適化（Wasm 上で即時実行・ゼロ Wasm imports）:** 固定（ロック）行を維持したまま、探索ループ回数（1000 / 2500 / 5000）でペナルティ最小化
- **リアルタイム制約チェック:** `OK` / 理由バッジ（`同門` / `重複` / `再戦` / `NG` / `R外` / `同側J` / `履歴`）とヘッダー判定を即時再計算
- **手動微調整:** 各枠のプルダウン切替、Aff/Neg 反転、行ごとの固定（ロック）、別ラウンド・枠への単一試合 `移動`
- **練習履歴（大会スコープ）:** 直近5回までのチーム対戦履歴を保存し、リセンシー重み付きソフト制約として次回編成に加味（テキスト貼付・1タップ記録に対応）
- **サーバーレス共有:** ラウンド別テキストコピー、圧縮 URL によるロック付き閲覧専用リンク（`#view=`）と運営引き継ぎリンク（`#edit=`）、掲示用 SVG ポスター書き出し / A4 印刷・PDF 保存、CSV・JSON バックアップ保存/復元
- **オフライン PWA 対応:** バージョン付き Service Worker（`web/sw.js` → `docs/sw.js`）により、一度読み込めば電波の届かない会場でも対戦表の作成・閲覧・`#view=` 共有リンク起動に対応

## 構成

- **`blood/`（18モジュール・`namespace preview`）:**
  - 純粋コア: `constants.blood`, `model.blood`, `history.blood`, `constraints.blood`（`IssueCode` / `RuleMeta`）, `optimizer.blood`, `codec.blood`, `export_svg.blood`（`pkg/xml` のバリデート付き `xml.Writer` で厳密な XML 1.0 ポスター SVG を出力）
  - 抽象ホスト効果 & Web アダプタ: `host_effect.blood`（`service TabulaHost`）, `host_web.blood`（`layer TabulaHost.Web`）, `frame.blood`
  - テーマ & UI: `theme.blood`（`Palette` / `UiCtx`）, `ui_components.blood`, `view_{help,viewer,schedule,stats,master,settings}.blood`, `app.blood`（`on_with_host`）
  - 単体・検証テスト: `core_tests.blood`（`TabulaHost.Mock` モックハンドラ・`pkg/xml` `xml.Scanner` による SVG 厳密検証含む）, `verify_tests.blood`（`pkg/verify` による PBT・有限状態モデル検査 `Proved`・ライフサイクル3件+ドメイン5件のミューテーション検査 `verify.breaks`・時相活性 `Spec.liveness`・`Statechart` Mermaid 生成・`blood test --fuzz` ファジング・Wasm ビルドからは除外）

<details>
<summary>形式検証済みライフサイクル状態遷移図（<code>pkg/verify</code> <code>Statechart</code> · <code>PROVED</code>）</summary>

```mermaid
stateDiagram-v2
    %% verdict: PROVED tabula_phases (5 states, 12 edges, depth 2)
    [*] --> SamplePreview
    SamplePreview --> OwnSetup : start_fresh
    SamplePreview --> ViewerUnlocked : toggle_viewer
    SamplePreview --> ViewerLocked : lock_viewer
    OwnSetup --> OwnGenerated : generate
    OwnSetup --> SamplePreview : reset_sample
    OwnGenerated --> OwnSetup : start_fresh
    OwnGenerated --> ViewerUnlocked : toggle_viewer
    OwnGenerated --> ViewerLocked : lock_viewer
    OwnGenerated --> SamplePreview : reset_sample
    ViewerUnlocked --> OwnGenerated : toggle_viewer
    ViewerUnlocked --> ViewerLocked : lock_viewer
    ViewerLocked --> ViewerLocked : lock_viewer
```

</details>
- **`desktop/`（Windows ネイティブ GUI ターゲット）:** `package.blood`, `host_desktop.blood`（`layer TabulaHost.Desktop`）, `main.blood`（`ui.app.run`）
- **`mcp/`（純 Blood stdio MCP サーバー・`pkg/mcp`）:** `package.blood`, `main.blood`（`generate_pairing` / `export_poster_svg` / `validate_pairing`）
- **`web/`（7モジュール + `public/` 静的アセット）:** `index.html`, `styles.css`, `codec.js`, `theme.js`, `modals.js`, `tabula.js`, `sw.js`, `public/`（favicon / PWA / OGP / `_headers`） + 単体テスト（`codec.test.mjs`, `wasm.test.mjs`）
- **ビルド・CI/CD & テスト:** `package.blood`, `build-web.ps1`, `build-desktop.ps1`, `test.ps1`, `serve-web.mjs`, `.github/workflows/ci-deploy.yml`

## CI/CD（GitHub Actions → Cloudflare Workers）

- `main` ブランチへの push / PR で GitHub Actions（`.github/workflows/ci-deploy.yml`）が Blood Wasm ビルド（`build-web.ps1`）と自動テスト（`test.ps1`: Node + Blood ネイティブ単体テスト）を実行します。
- `main` への push 時、`CLOUDFLARE_API_TOKEN` シークレットが設定されていれば生成された `docs/` を Cloudflare Workers（`https://tabula.showichiro.dev/`）へ `npx cf deploy docs` で自動デプロイします（未設定時は案内を出してスキップします）。
- `docs/` はビルド生成物のため `.gitignore` 対象です。静的ブランドアセットは `web/public/` に配置してください。

## ビルド・テスト & ローカル確認

```powershell
# Blood Wasm ビルド（docs/ に出力・ゼロ Wasm imports）
pwsh -NoProfile -ExecutionPolicy Bypass -File .\build-web.ps1

# Windows ネイティブデスクトップビルド（dist/tabula.exe に出力）
pwsh -NoProfile -ExecutionPolicy Bypass -File .\build-desktop.ps1

# 純 Blood stdio MCP サーバービルド（dist/tabula-mcp.exe に出力）
pwsh -NoProfile -ExecutionPolicy Bypass -File .\build-mcp.ps1

# 自動テスト一括実行（Node テスト + Blood ネイティブ単体テスト）
pwsh -NoProfile -ExecutionPolicy Bypass -File .\test.ps1

# ローカルサーバー起動
node .\serve-web.mjs
# ブラウザで http://127.0.0.1:4174/ を開く
```

## Cloudflare Workers へのデプロイ

```powershell
npm ci
npx cf login
npm run deploy
```
