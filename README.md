<div align="center">

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="assets/readme/hero-dark.svg" />
  <source media="(prefers-color-scheme: light)" srcset="assets/readme/hero-light.svg" />
  <img src="assets/readme/hero-light.svg" alt="Tabula — ディベート対戦表" width="100%" />
</picture>

<p>
  <a href="https://tabula.showichiro.dev/"><strong>アプリを開く</strong></a> ·
  <a href="#30秒でわかる-tabula">30秒紹介動画</a> ·
  <a href="#主な機能">特徴・機能</a> ·
  <a href="#技術アーキテクチャfor-engineers">技術構成</a> ·
  <a href="#ローカル開発ビルドデプロイ">開発者向け</a>
</p>

<p>
  <a href="https://tabula.showichiro.dev/"><img src="https://img.shields.io/badge/Live-tabula.showichiro.dev-111113?style=flat-square" alt="Live Demo" /></a>
  <a href="https://github.com/anomalyco/blood"><img src="https://img.shields.io/badge/Built%20with-Blood%20v0.0.29-1D4ED8?style=flat-square" alt="Blood v0.0.29" /></a>
  <img src="https://img.shields.io/badge/Wasm%20Imports-0-047857?style=flat-square" alt="Zero Wasm Imports" />
  <img src="https://img.shields.io/badge/Formal%20Proof-PROVED-047857?style=flat-square" alt="Formally Proved" />
  <img src="https://img.shields.io/badge/Deploy-Cloudflare%20Workers-C2410C?style=flat-square" alt="Cloudflare Workers" />
</p>

</div>

---

## こんな課題を解決します

ディベートの大会や練習会の対戦表づくりは、毎回スプレッドシートと睨めっこになりがちです。Tabula はその負担を **ブラウザ1つ・端末内完結** でなくします。

- **準備の手間を減らす** — チーム名・ジャッジ名を入れてボタンを押すだけ。初回はサンプル対戦表をすぐ試せ、「自分の大会を始める」からそのまま本番データへ切り替えられます。
- **運営の暗黙知をアルゴリズム化する** — 再戦回避・同門回避・Aff/Neg 均等・ジャッジ NG や参加可能ラウンド・過去の練習試合履歴といった熟練者の配慮を自動で最適化します。
- **当日の配布と急な変更に強くなる** — 急な欠席や審判変更は固定（ロック）枠を守ったまま即座に再計算。テキストコピー、改変防止の閲覧専用リンク（`#view=`）、A4 掲示用ポスターまでワンストップで出力できます。

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="assets/readme/algorithm-dark.svg" />
  <source media="(prefers-color-scheme: light)" srcset="assets/readme/algorithm-light.svg" />
  <img src="assets/readme/algorithm-light.svg" alt="運営の暗黙知をアルゴリズム化し、ワンストップで配布" width="100%" />
</picture>

---

## 30秒でわかる Tabula

[![Tabula 30秒紹介動画プレビュー](promo/contact-sheet.png)](https://github.com/Showichiro/blood-debate-pairing/blob/main/promo/tabula-promo-vertical.mp4)

- **再生（GitHub）:** [promo/tabula-promo-vertical.mp4](https://github.com/Showichiro/blood-debate-pairing/blob/main/promo/tabula-promo-vertical.mp4)（`1080×1920` / 30fps / H.264 + AAC / 30.0s）
- **直接ダウンロード:** [raw MP4](https://github.com/Showichiro/blood-debate-pairing/raw/main/promo/tabula-promo-vertical.mp4)

### 実データでの作成〜配布フロー

| ① メンバー入力 | ② 自動生成・制約 OK | ③ 共有・出力 | ④ 閲覧専用ビューアー |
| :---: | :---: | :---: | :---: |
| ![メンバー入力](promo/captures/v3_01_start_modal.png) | ![自動生成・制約OK](promo/captures/v3_02_schedule_own.png) | ![共有・出力](promo/captures/v3_03_share_own.png) | ![閲覧専用ビューアー](promo/captures/v3_04_viewer_own.png) |

---

## 主な機能

### 運営者向け（作成・最適化・微調整）

- **4タブのワークフロー設計:** `マスタ` / `設定` / `対戦表` / `集計`（未生成時は `マスタ`、生成後は `対戦表` を自動で初期表示）
- **端末内 0ms の自動最適化:** 固定（ロック）行を維持したまま、探索ループ回数（1000 / 2500 / 5000）でペナルティ最小化。奇数審判パネル（1 / 3 / 5 人）に標準対応
- **リアルタイム制約チェック:** `OK` / 理由バッジ（`同門` / `重複` / `再戦` / `NG` / `R外` / `同側J` / `履歴`）とヘッダー判定を即時再計算
- **手作業の微調整:** 各枠のプルダウン切替、Aff/Neg 反転、行ごとの固定（ロック）、誤操作時の Undo トースト
- **練習履歴（大会スコープ）:** 直近5回までのチーム対戦履歴を保存し、リセンシー重み付きソフト制約として次回編成に加味（テキスト貼付・1タップ記録）

### 参加者向け（配布・閲覧・オフライン）

- **サーバーレス共有:** ラウンド別テキストコピー、圧縮 URL によるロック付き閲覧専用リンク（`#view=`）と運営引き継ぎリンク（`#edit=`）
- **掲示用出力 & バックアップ:** A4 印刷・PDF 保存、厳密な XML 1.0 の掲示用 SVG ポスター書き出し、CSV・JSON バックアップ保存/復元
- **閲覧専用モード:** 選手・審判は `対戦表` / `集計` の2タブだけに絞り込んだ誤操作ゼロのビューで閲覧可能
- **オフライン PWA 対応:** バージョン付き Service Worker により、電波の届かない会場でも作成・閲覧・`#view=` 共有リンク起動に対応

---

## 技術アーキテクチャ（For Engineers）

Tabula は **[Blood](https://github.com/anomalyco/blood) v0.0.29**（WebAssembly / `pkg/ui/web` + WebGPU・Canvas 2D）で構築されています。純粋なコアロジックを代数エフェクト境界 `service TabulaHost` の裏に分離することで、1つのコードベースから **Web PWA / Windows ネイティブ / stdio MCP サーバー / 検証ハーネス** の4ターゲットを駆動しています。

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="assets/readme/arch-dark.svg" />
  <source media="(prefers-color-scheme: light)" srcset="assets/readme/arch-light.svg" />
  <img src="assets/readme/arch-light.svg" alt="Blood v0.0.29 マルチターゲットアーキテクチャ" width="100%" />
</picture>

- **ゼロインポート Wasm:** `docs/surface.wasm` は外部ランタイムインポート **0件**（サーバー送信ゼロ、完全ローカル実行）。
- **厳密な XML 1.0 SVG 出力:** `blood/export_svg.blood` は Blood `v0.0.29` の `pkg/xml` バリデート付き `xml.Writer`（`caps: []`）で生成し、エスケープ漏れ・不正 XML を構造的に排除しています。
- **ネイティブ `cf` 1.4 運用:** `cloudflare.config.ts` で Cloudflare Workers Static Assets（`./docs`）を管理し、`https://tabula.showichiro.dev/` へ自動デプロイしています。

<details>
<summary>ディレクトリ・モジュール詳細（<code>blood/</code> · <code>desktop/</code> · <code>mcp/</code> · <code>web/</code>）</summary>

- **`blood/`（18モジュール・`namespace preview`）**
  - 純粋コア: `constants.blood`, `model.blood`, `history.blood`, `constraints.blood`（`IssueCode` / `RuleMeta`）, `optimizer.blood`, `codec.blood`, `export_svg.blood`（`pkg/xml` `xml.Writer`）
  - 抽象ホスト効果 & Web アダプタ: `host_effect.blood`（`service TabulaHost`）, `host_web.blood`（`layer TabulaHost.Web`）, `frame.blood`
  - テーマ & UI: `theme.blood`（`Palette` / `UiCtx`）, `ui_components.blood`, `view_{help,viewer,schedule,stats,master,settings}.blood`, `app.blood`（`on_with_host`）
  - テスト・検証（Wasm ビルド除外）: `core_tests.blood`（`TabulaHost.Mock` + `pkg/xml` `xml.Scanner` 厳密検証）, `verify_tests.blood`（`pkg/verify` 形式検証 + `--fuzz`）
- **`desktop/`（Windows ネイティブ GUI）:** `package.blood`, `host_desktop.blood`（`layer TabulaHost.Desktop`）, `main.blood`（`ui.app.run`）
- **`mcp/`（純 Blood stdio MCP サーバー・`pkg/mcp`）:** `package.blood`, `main.blood`（`generate_pairing` / `export_poster_svg` / `validate_pairing`）
- **`web/`（7モジュール + `public/`）:** `index.html`, `styles.css`, `codec.js`, `theme.js`, `modals.js`, `tabula.js`, `sw.js`, `public/`（favicon / PWA / OGP / `_headers`） + Node 単体テスト（`codec.test.mjs`, `wasm.test.mjs`）
- **`assets/readme/`:** GitHub Light/Dark 対応 `<picture>` SVG アセット（`hero-*`, `algorithm-*`, `arch-*`）
- **要件定義 & 設計背景:** [REQUIREMENTS.md](REQUIREMENTS.md)

</details>

---

## 品質・形式検証

ローカルの `.\test.ps1` および GitHub Actions CI の双方で、以下の多層検証を毎回自動実行しています。

| 検証レイヤー | ツール / モジュール | 内容・結果 |
| --- | --- | --- |
| **OKLCH パレット / コントラスト** | `scripts/palette.mjs --check` (`chroma-js`) | **38/38 WCAG 2.1 AA/AAA pass**（Dark `aff.tag` / `neg.tag` 改善・`theme.blood` ドリフト 0） |
| **単体テスト (Node + Wasm)** | `web/codec.test.mjs`, `web/wasm.test.mjs` | 13/13 pass（ゼロ Wasm imports、SW precache 整合、URL 圧縮往復） |
| **単体テスト (Blood Native)** | `blood/core_tests.blood` | `TabulaHost.Mock` による副作用検証、`xml.Scanner` による SVG 厳密検証 |
| **プロパティテスト (PBT)** | `pkg/verify` (`verify.property`) | 420 trials（奇数審判正規化・PersistV2 往復・`optimize()` 不変条件） |
| **形式モデル検査** | `pkg/verify` (`Spec.try_explore`) | **`PROVED`**（全到達状態の安全性・デッドロック不在を網羅証明） |
| **ミューテーション検査** | `pkg/verify` (`verify.assert_all_break`) | **8/8 検出**（ライフサイクル3件 + ドメイン制約5件・生存ミュータント 0） |
| **時相活性検証** | `pkg/verify` (`Spec.try_liveness`) | **`PROVED`**（弱公平性のもとでトースト/Undo が必ず解消されることを証明） |
| **VM ファジング** | `blood test -k "fuzz:" --fuzz 30` | 2ターゲット × 30候補（計 **3,965 CFG edges**・クラッシュ/トラップ 0） |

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

---

## ローカル開発・ビルド・デプロイ

```powershell
# Blood Wasm ビルド（docs/ に出力・ゼロ Wasm imports）
pwsh -NoProfile -ExecutionPolicy Bypass -File .\build-web.ps1

# Windows ネイティブデスクトップビルド（dist/tabula.exe に出力）
pwsh -NoProfile -ExecutionPolicy Bypass -File .\build-desktop.ps1

# 純 Blood stdio MCP サーバービルド（dist/tabula-mcp.exe に出力）
pwsh -NoProfile -ExecutionPolicy Bypass -File .\build-mcp.ps1

# 自動テスト一括実行（OKLCH WCAG 検証 + Node + Blood 単体 / 形式検証 / ミューテーション / VM ファジング）
pwsh -NoProfile -ExecutionPolicy Bypass -File .\test.ps1

# OKLCH パレット単体チェック（chroma-js / WCAG 2.1 AA・AAA + blood/theme.blood ドリフト検出）
node .\scripts\palette.mjs --check

# ローカルサーバー起動（http://127.0.0.1:4174/）
node .\serve-web.mjs
```

### Cloudflare Workers デプロイ & CI/CD

- **CI/CD（GitHub Actions → Cloudflare Workers）:** `main` への push / PR で [.github/workflows/ci-deploy.yml](.github/workflows/ci-deploy.yml) が `build-web.ps1` と `test.ps1` を実行し、`main` への push 時に `npx cf deploy docs` で `https://tabula.showichiro.dev/` へ自動デプロイします（アクションは `.github/workflows/actions.lock` でピン留め）。
- **`docs/`** はビルド生成物のため `.gitignore` 対象です。静的ブランドアセットは `web/public/` に配置してください。

```powershell
npm ci
npx cf login
npm run deploy
```
