# Shattered Realms Mini（碎界微縮版）

極簡 2D 火柴人元素地形戰術微遊戲 — **3 秒看懂、10 秒爽、一局 30 秒**。

- 純前端、零後端、零執行期相依、支援完全離線遊玩
- 四種元素連鎖：**火**（引草燎原／藤爆擊飛／蒸水擋箭／融冰落水）、**冰**（結冰成橋／凍結敵人／碎擊推牆落淵）、**牆**（遮蔽射線／撞壁增傷）、**藤**（定身／引火引爆）
- 內建 **8 關手作戰術謎題**（全數經確定性腳本驗證可達標準回合）與 **無盡種子波次模式**
- 完整支援四種語言：`zh-TW`、`zh-CN`、`en`、`ja`
- 雙平台輸出：Cloudflare Workers 網站產物（`dist/`）與 itch.io HTML5 獨立壓縮包（`dist-itch/sr-mini-itch.zip`）

## 操作方式

| 按鍵 | 功能 |
| :--- | :--- |
| `1` / `2` / `3` / `4` | 切換 火 / 冰 / 牆 / 藤 |
| 點擊相鄰格（未選元素） | 移動 1 格（消耗 1 行動） |
| `E` | 提前結束回合 |
| `R` | 重開當前關卡／波次 |
| `M` | 切換 Web Audio 合成音效 |
| `Esc` | 取消選取元素／關閉關卡選單 |

## 本機開發與驗證

需要 Node.js `>=22.23.4`。

```sh
npm install
npm run dev       # http://localhost:5174
npm run typecheck
npm test
npm run build     # 型別檢查、單元測試、Web build、SW、itch.io ZIP、產物稽核
```

## 部署

### Cloudflare Workers

倉庫已包含 `wrangler.jsonc`（含 `assets.not_found_handling: "404-page"` 與 `previews: {}`）及 `public/_headers`（允許 itch.io iframe 嵌入的嚴格 CSP）。執行 `npm run build` 後直接以 Wrangler 部署 `dist/`。

### itch.io HTML5 上傳

執行 `npm run build` 後會於 `dist-itch/sr-mini-itch.zip` 產出**相對路徑、不含 Service Worker** 的獨立 HTML5 壓縮包。上傳至 itch.io 時勾選「This file will be played in the browser」，建議啟用 Mobile friendly 與 Fullscreen button。

## English Summary

**Shattered Realms Mini** is a zero-backend, zero-runtime-dependency 2D stickman elemental terrain tactics micro-game built with TypeScript, HTML5 Canvas 2D, and procedural Web Audio SFX.

- Chain **Fire**, **Ice**, **Wall**, and **Vine** reactions on compact `7×5` tactical boards.
- Includes **8 handcrafted puzzles** (deterministically verified solvable within par) and a seeded **Endless** wave mode.
- Available in `zh-TW`, `zh-CN`, `en`, and `ja`.
- Builds both a Cloudflare Workers offline PWA (`dist/`) and a standalone relative-path itch.io HTML5 bundle (`dist-itch/sr-mini-itch.zip`).

## 授權

本專案採 [Apache-2.0](./LICENSE) 授權。
