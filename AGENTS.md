<!-- hoshivel:agent-rules v1 -> https://github.com/Hoshivel/workspace -->

# AGENTS.md — sr-mini

> 共通流程以 [workspace](https://github.com/Hoshivel/workspace) 的 `AGENTS.md`
> 為準；本檔只列本倉庫規則。

## 0. 開工前

1. 讀 `../workspace/focus.md` 與 `../workspace/AGENTS.md`；缺少時先
   `git clone https://github.com/Hoshivel/workspace.git ../workspace`，
   取不到就停止並說明。
2. 待辦與日誌在 `workspace/todo/sr-mini/`、`workspace/logs/sr-mini/`；
   不得在本倉庫另建副本。

## 1. 入場閱讀順序

1. `README.md` —— 本倉庫的定位、操作方式、部署與 itch.io 打包說明。
2. `src/engine/` —— 純前端確定性元素地形戰術核心（`7×5` 棋盤、火冰牆藤連鎖、敵人意圖、8 關手作謎題與無盡波次）。
3. `src/render/` —— 2D Ink-Cel Canvas 渲染器、火柴人骨架動畫與 Web Audio 合成音效。
4. `src/i18n/messages.ts` —— 四語字典（`zh-TW`、`zh-CN`、`en`、`ja`）。

## 2. 驗證

改動後執行；綠燈再更新該事項的 `Status:`（`Editing` → `待驗證`）：

```sh
npm run typecheck
npm test
npm run build
hoshi test
```

`npm run build` 會依序執行型別檢查、確定性單元測試（含 8/8 謎題通關重播、無盡波次、四語對齊、SW 安全性測試）、`vite build`、離線 Service Worker 產生、itch.io HTML5 壓縮包建置與 `scripts/check-dist.mjs` 靜態產物稽核。

## 3. 這個倉庫的特殊規則

- **本倉庫是公開倉庫**，採 Apache-2.0 授權。不得提交私有倉庫 Git 歷史、內部協定、內部服務或拓撲描述、內網位址、金鑰或任何非公開素材。
- **純本地零後端離線架構**：執行期不得連線任何遊戲後端、分析服務或外部 CDN；所有樣式、程式碼與音效皆為同源靜態資源或即時合成，首次載入完成後切斷網路仍必須可完整遊玩與重開。
- **雙平台產物**：同時產出 Cloudflare Workers 網站產物（`dist/`，含加固版 `sw.js`）與 itch.io HTML5 獨立壓縮包（`dist-itch/sr-mini-itch.zip`，相對路徑且不註冊 Service Worker）。
- **確定性核心引擎**：`src/engine/` 不得呼叫 `Math.random`、`Date` 或 DOM／網路 API；隨機一律透過 `src/engine/rng.ts` 的種子 PRNG。
- **四語對齊與極簡文案**：`zh-TW` 為型別正本，`zh-CN`、`en`、`ja` 必須缺一不可。每關提示壓在極短一行內，以視覺意圖與連鎖預覽取代長篇教學文字。
- 文件與註解沿用倉庫既有風格：**正體中文為主**（程式碼註解英文），
  狀態關鍵字（`Status:` 的那幾個值）保持原樣以利機器辨識。
