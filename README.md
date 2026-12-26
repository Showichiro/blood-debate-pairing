# ディベート対戦表作成ツール（Blood Wasm Web App）

Google スプレッドシート「ディベート対戦表作成ツール」の 5 シート（`対戦表` / `集計` / `マスタ` / `設定` / `使い方`）を、**[Blood](https://github.com/anomalyco/blood) v0.0.23（WebAssembly / `pkg/ui/web` + WebGPU・Canvas 2D）** で実装した Web アプリです。

- **ライブ公開（GitHub Pages）:** https://showichiro.github.io/blood-debate-pairing/
- **Cloudflare Workers 対応:** `wrangler.jsonc`（Static Assets `./docs`）を同梱（`npx wrangler login` → `npx wrangler deploy` で即デプロイ可能）
- **要件定義 & フェーズ計画:** [REQUIREMENTS.md](REQUIREMENTS.md)

## スクリーンショット

| 対戦表（自動最適化後・違反 0 件） | 集計（チーム別・ジャッジ別） |
| --- | --- |
| ![対戦表](screenshots/schedule.png) | ![集計](screenshots/stats.png) |

| マスタ（チーム・ジャッジ・稼働R） | 設定（審判人数・8種の制約ルール） |
| --- | --- |
| ![マスタ](screenshots/master.png) | ![設定](screenshots/settings.png) |

## 実装済み機能（Phase 1 + Phase 2）

- **5タブ構成:** `対戦表` / `集計` / `マスタ` / `設定` / `使い方`
- **対戦表の自動最適化（Wasm 上で即時実行）:** 固定（ロック）行を維持したまま、探索ループ回数（1000 / 2500 / 5000）でペナルティ最小化
- **リアルタイム制約チェック:** `OK` / 違反理由バッジ（`同門` / `重複` / `再戦` / `NG` / `R外` など）と合計ペナルティを即時再計算
- **手動微調整:** 各試合の Aff / Neg / ジャッジをクリックで個別切替、Aff/Neg 反転、行ごとの固定（ロック）
- **マスタ & 設定:** 審判人数（既定 `1` 人、1〜3 人切替）、1チームあたり試合数（2〜4）、チーム参加 ON/OFF、ジャッジ稼働 ON/OFF & 参加可能ラウンド（`全R` / `〜R1` / `〜R2` / `〜R3`）、固有 NG ルール ON/OFF、8 種の制約モード切替（`ハード` / `ソフト` / `無視`）

## ビルド & ローカル確認

```powershell
# Blood Wasm ビルド（docs/ に出力）
pwsh -NoProfile -ExecutionPolicy Bypass -File .\build-web.ps1

# ローカルサーバー起動
node .\serve-web.mjs
# ブラウザで http://127.0.0.1:4174/ を開く
```

## Cloudflare Workers へのデプロイ

```powershell
npx wrangler login
npx wrangler deploy
```
