# Shattered Realms Mini（碎界微縮版）

[✦ 碎界官網](https://sr.hoshivel.com/?utm_source=sr_mini&utm_medium=readme) · [▶ 網頁免登入試玩](https://demo.sr.hoshivel.com/?utm_source=sr_mini&utm_medium=readme) · [Minecraft (sr-mc)](https://github.com/Hoshivel/sr-mc) · [2D 微縮版 (sr-mini)](https://github.com/Hoshivel/sr-mini) · [互動桌布 (sr-wallpaper)](https://github.com/Hoshivel/sr-wallpaper)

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

**安全換版、回退順序與離線快取保護**：建置時 `scripts/generate-sw.mjs` 會同時在 `dist/index.html` 寫入決定性 `<meta name="sr-mini-build" content="...">`，並於 `dist/sw.js` 鎖定 `REQUIRED_HTML_REFS`（所有帶雜湊的 `/assets/*` `<script>`／`<link>`）與非空的 `REQUIRED_BUILD_VERSION`。安裝時先抓取 `/` 核對資源清單與建置版本，不符即中止安裝並刪除殘留新快取，確保舊版可持續離線啟動。外部代管或 CDN 分段發佈與回退時，應依序：

1. **正向發佈**：先上傳新版雜湊 `/assets/*`，過渡期間**保留舊版雜湊 `/assets/*`**（至少覆蓋用戶端一次完整重載週期，避免仍在啟動中的舊版用戶端抓取舊腳本失敗），再同步切換 `index.html` 與 `sw.js`（兩者皆為 `Cache-Control: no-cache`）。
2. **安全回退（Rollback）**：在 `sw-v4+` 之間雙向切換時皆會驗證 `REQUIRED_HTML_REFS`，自 `sw-v5+` 起進一步強制鎖定非空 `REQUIRED_BUILD_VERSION`；建議同步切回目標版的 `index.html` 與 `sw.js`，且**回退期間保留新舊兩版 `/assets/*`**。若需跨回更早（未含 HTML 清單驗證）的舊版 `sw.js`，必須**先切回舊版 `index.html`，確認邊緣快取生效後再切回舊版 `sw.js`**，避免舊版 SW 誤快取仍指向新版腳本的首頁。
3. **清理過期資產**：確認目標版本穩定且過渡期結束後，再清理不再被任何線上首頁引用的過期 `/assets/*`。

### itch.io HTML5 上傳

執行 `npm run build` 後會於 `dist-itch/sr-mini-itch.zip` 產出**相對路徑、不含 Service Worker** 的獨立 HTML5 壓縮包。上傳至 itch.io 時勾選「This file will be played in the browser」，建議啟用 Mobile friendly 與 Fullscreen button。

## English Summary

**Shattered Realms Mini** is a zero-backend, zero-runtime-dependency 2D stickman elemental terrain tactics micro-game built with TypeScript, HTML5 Canvas 2D, and procedural Web Audio SFX.

- Chain **Fire**, **Ice**, **Wall**, and **Vine** reactions on compact `7×5` tactical boards.
- Includes **8 handcrafted puzzles** (deterministically verified solvable within par) and a seeded **Endless** wave mode.
- Available in `zh-TW`, `zh-CN`, `en`, and `ja`.
- Builds both a Cloudflare Workers offline PWA (`dist/`) and a standalone relative-path itch.io HTML5 bundle (`dist-itch/sr-mini-itch.zip`).

## 碎界衍生生態導航

| 專案 | 遊戲／平台 | 衍生玩法簡介 |
| :--- | :--- | :--- |
| [sr-demo](https://demo.sr.hoshivel.com/?utm_source=sr_mini&utm_medium=readme) | Web / Cloudflare Workers | 純本地離線 2.5D 六角格元素戰術對戰（免登入試玩） |
| [sr-mini](https://github.com/Hoshivel/sr-mini) | Web / itch.io | 極簡 2D 火柴人 7×5 元素連鎖謎題與無盡波次 |
| [sr-wallpaper](https://github.com/Hoshivel/sr-wallpaper) | Wallpaper Engine / Web | 低負載 37 格浮島元素沙盒與靜謐微殘局 |
| [sr-mc](https://github.com/Hoshivel/sr-mc) | Minecraft（Data Pack / Fabric / Forge / NeoForge / Quilt） | 零設定元素地形戰術資料包與多載入器模組 |
| [sr-dst](https://github.com/Hoshivel/sr-dst) | Don't Starve Together（Lua 5.1） | 營火星盤與元素符文模組 |
| [sr-balatro](https://github.com/Hoshivel/sr-balatro) | Balatro（Steamodded / Lua） | 元素連鎖牌組與小丑牌模組 |
| [sr-mindustry](https://github.com/Hoshivel/sr-mindustry) | Mindustry v7/v8（PC / Android） | 元素迷宮塔防模組 |
| [sr-terraria](https://github.com/Hoshivel/sr-terraria) | Terraria（tModLoader 1.4.4 / C#） | 元素法杖與星盤介面模組 |
| [sr-stardew](https://github.com/Hoshivel/sr-stardew) | Stardew Valley 1.6（SMAPI / C#） | 星之果實沙龍第三台元素街機模組 |
| [sr-sts](https://github.com/Hoshivel/sr-sts) | Slay the Spire（BaseMod / Java 8） | 地形編織者元素戰場模組 |

## 授權

本專案採 [Apache-2.0](./LICENSE) 授權。
