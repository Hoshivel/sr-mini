import assert from "node:assert/strict";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { createRequire } from "node:module";
import {
  buildSwSource,
  extractBuildVersion,
  extractHtmlAssetRefs,
  stampBuildVersion,
} from "../../scripts/generate-sw.mjs";

const require = createRequire(import.meta.url);

async function loadChromium() {
  const candidates = [process.env.PLAYWRIGHT_CORE_PATH, "playwright-core", "playwright"].filter(Boolean);
  for (const mod of candidates) {
    try {
      const pw = mod.startsWith(".") || path.isAbsolute(mod) ? require(mod) : await import(mod);
      if (pw?.chromium) return pw.chromium;
    } catch {
      // Try next candidate.
    }
  }
  throw new Error("playwright-core/playwright not found. Set PLAYWRIGHT_CORE_PATH or install playwright-core.");
}

function findChromeExecutable() {
  if (process.env.CHROME_PATH) return process.env.CHROME_PATH;
  return undefined;
}

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".svg": "image/svg+xml",
  ".webmanifest": "application/manifest+json; charset=utf-8",
  ".json": "application/json; charset=utf-8",
};

function createVariantBuild(distDir, targetDir, tag) {
  fs.rmSync(targetDir, { recursive: true, force: true });
  fs.mkdirSync(path.join(targetDir, "assets"), { recursive: true });

  const assets = fs.readdirSync(path.join(distDir, "assets"));
  const jsFile = assets.find((f) => f.endsWith(".js"));
  const cssFile = assets.find((f) => f.endsWith(".css"));
  assert.ok(jsFile && cssFile, "dist/assets must contain built .js and .css files");

  const nextJs = `index-${tag}.js`;
  const nextCss = `index-${tag}.css`;
  const buildId = `e2e-${tag.toLowerCase()}-001`;

  const jsContent = `window.__SR_MINI_BUILD__=${JSON.stringify(tag)};\n` + fs.readFileSync(path.join(distDir, "assets", jsFile), "utf8");
  const cssContent = `/* ${tag} */\n` + fs.readFileSync(path.join(distDir, "assets", cssFile), "utf8");
  fs.writeFileSync(path.join(targetDir, "assets", nextJs), jsContent, "utf8");
  fs.writeFileSync(path.join(targetDir, "assets", nextCss), cssContent, "utf8");

  const files = new Map();
  files.set(`/assets/${nextJs}`, { body: jsContent, ext: ".js", cacheControl: "public, max-age=31536000, immutable" });
  files.set(`/assets/${nextCss}`, { body: cssContent, ext: ".css", cacheControl: "public, max-age=31536000, immutable" });

  for (const name of ["favicon.svg", "manifest.webmanifest", "404.html"]) {
    const content = fs.readFileSync(path.join(distDir, name));
    fs.writeFileSync(path.join(targetDir, name), content);
    files.set(`/${name}`, { body: content, ext: path.extname(name), cacheControl: "public, max-age=31536000, immutable" });
  }

  let html = fs.readFileSync(path.join(distDir, "index.html"), "utf8");
  html = html.replace(`/assets/${jsFile}`, `/assets/${nextJs}`).replace(`/assets/${cssFile}`, `/assets/${nextCss}`);
  html = stampBuildVersion(html, buildId);
  fs.writeFileSync(path.join(targetDir, "index.html"), html, "utf8");
  files.set("/", { body: html, ext: ".html", cacheControl: "no-cache" });
  files.set("/index.html", { body: html, ext: ".html", cacheControl: "no-cache" });

  const requiredRefs = extractHtmlAssetRefs(html);
  const buildVer = extractBuildVersion(html);
  assert.equal(buildVer, buildId, "variant HTML must carry stamped sr-mini-build version");
  const precacheUrls = ["/", `/assets/${nextCss}`, `/assets/${nextJs}`, "/favicon.svg", "/manifest.webmanifest"];
  const swSrc = buildSwSource(`ver${tag.toLowerCase()}000`, precacheUrls, requiredRefs, buildVer);
  fs.writeFileSync(path.join(targetDir, "sw.js"), swSrc, "utf8");
  files.set("/sw.js", { body: swSrc, ext: ".js", cacheControl: "no-cache" });

  return {
    cacheName: `sr-mini-ver${tag.toLowerCase()}000`,
    buildId,
    jsPath: `/assets/${nextJs}`,
    cssPath: `/assets/${nextCss}`,
    files,
  };
}

function startServer(filesA, filesB) {
  let mode = "A";
  const server = http.createServer((req, res) => {
    const url = new URL(req.url || "/", "http://127.0.0.1");
    const pathname = url.pathname;

    if (mode === "B-js-503" && pathname.endsWith(".js") && pathname.startsWith("/assets/")) {
      res.writeHead(503, { "Content-Type": "text/plain" }).end("Service Unavailable");
      return;
    }

    let fileMap = filesA;
    if (mode === "B" || mode === "B-js-503") {
      fileMap = filesB;
    } else if (mode === "B-split-brain") {
      // Stale A HTML served with 200 while new B SW and B assets all return 200.
      fileMap = pathname === "/" || pathname === "/index.html" ? filesA : filesB;
    } else if (mode === "B-html-first") {
      // New B HTML served while SW and assets still serve A (HTML-first partial rollout).
      fileMap = pathname === "/" || pathname === "/index.html" ? filesB : filesA;
    } else if (mode === "A-rollback-split-brain") {
      // Rollback SW A served while "/" still returns B HTML.
      fileMap = pathname === "/" || pathname === "/index.html" ? filesB : filesA;
    }

    const entry = fileMap.get(pathname);
    if (!entry) {
      res.writeHead(404, { "Content-Type": "text/plain" }).end("Not Found");
      return;
    }
    res.writeHead(200, {
      "Content-Type": MIME[entry.ext] || "application/octet-stream",
      "Cache-Control": entry.cacheControl,
    });
    res.end(entry.body);
  });

  return new Promise((resolve) => {
    server.listen(0, "127.0.0.1", () => {
      const addr = server.address();
      resolve({
        url: `http://127.0.0.1:${addr.port}`,
        setMode(next) {
          mode = next;
        },
        close: () => new Promise((r) => server.close(r)),
      });
    });
  });
}

// Mirrors BoardRenderer.computeMetrics for Stage 1 (7x5 plains board).
function tileScreenPos(width, height, x, y, cols = 7, rows = 5) {
  const isNarrow = width < 640;
  const padX = isNarrow ? 20 : 64;
  const padTop = isNarrow ? 104 : 96;
  const padBottom = isNarrow ? 148 : 132;
  const availW = Math.max(220, width - padX * 2);
  const availH = Math.max(180, height - padTop - padBottom);
  const tileAspect = 0.84;
  const maxTileWByWidth = availW / cols;
  const maxTileWByHeight = availH / (rows * tileAspect + 0.55);
  const tileW = Math.max(38, Math.min(108, Math.floor(Math.min(maxTileWByWidth, maxTileWByHeight))));
  const tileH = Math.round(tileW * tileAspect);
  const originX = Math.round((width - tileW * cols) / 2);
  const originY = Math.round(padTop + (availH - tileH * rows) / 2);
  return { x: Math.round(originX + (x + 0.5) * tileW), y: Math.round(originY + (y + 0.5) * tileH) };
}

async function waitForSwController(page, url) {
  await page.goto(url, { waitUntil: "networkidle" });
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready;
  });
  if (!(await page.evaluate(() => Boolean(navigator.serviceWorker.controller)))) {
    await page.reload({ waitUntil: "networkidle" });
  }
  await page.waitForFunction(() => Boolean(navigator.serviceWorker.controller));
}

async function assertShellAndCanvas(page, expectedBuild) {
  await page.waitForSelector(".sr-shell");
  await page.waitForSelector(".sr-canvas");
  const info = await page.evaluate(() => {
    const canvas = document.querySelector(".sr-canvas");
    const rect = canvas ? canvas.getBoundingClientRect() : { width: 0, height: 0 };
    return {
      build: window.__SR_MINI_BUILD__ ?? null,
      width: rect.width,
      height: rect.height,
    };
  });
  assert.equal(info.build, expectedBuild, `Expected build ${expectedBuild}, got ${info.build}`);
  assert.ok(info.width > 100 && info.height > 100, `Expected visible canvas, got ${info.width}x${info.height}`);
}

async function readHudTurnAndAp(page) {
  return page.evaluate(() => {
    const turnText = document.querySelector(".sr-stats-line > span:first-child")?.textContent ?? "";
    const apOn = document.querySelectorAll(".sr-ap-dot.on").length;
    const overlayHidden = document.querySelector(".sr-overlay")?.classList.contains("hidden") ?? false;
    return { turnText, apOn, overlayHidden };
  });
}

async function assertOfflinePlayableTurn2(page, expectedBuild, expectedEndlessWave) {
  await assertShellAndCanvas(page, expectedBuild);
  await page.click(".sr-primary-btn");
  await page.waitForSelector(".sr-overlay.hidden", { state: "attached" });
  assert.match((await readHudTurnAndAp(page)).turnText, /1\/2/);
  await page.click(".sr-end-btn");
  await page.waitForTimeout(80);
  const after = await readHudTurnAndAp(page);
  assert.match(after.turnText, /2\/2/, `Expected Turn 2/2 on ${expectedBuild}, got ${after.turnText}`);
  const saved = await page.evaluate(() => JSON.parse(localStorage.getItem("sr-mini:save:v1") || "{}"));
  assert.equal(saved.bestWave, expectedEndlessWave, `Expected saved progress wave ${expectedEndlessWave}`);
}

async function triggerFailedSwUpdate(page) {
  return page.evaluate(async () => {
    const reg = await navigator.serviceWorker.getRegistration();
    await reg.update();
    const sw = reg.installing || reg.waiting;
    if (!sw) return { sawInstalling: false, finalState: null, keys: await caches.keys() };
    const finalState = await new Promise((resolve) => {
      const done = () => resolve(sw.state);
      if (sw.state === "redundant" || sw.state === "activated") return done();
      sw.addEventListener("statechange", () => {
        if (sw.state === "redundant" || sw.state === "activated") done();
      });
    });
    return { sawInstalling: true, finalState, keys: await caches.keys() };
  });
}

async function triggerCleanSwSwitch(page, expectedCache) {
  return page.evaluate(async (targetCache) => {
    const reg = await navigator.serviceWorker.getRegistration();
    await reg.update();
    const deadline = Date.now() + 8000;
    while (Date.now() < deadline) {
      const keys = await caches.keys();
      if (keys.length === 1 && keys[0] === targetCache) return keys;
      await new Promise((r) => setTimeout(r, 80));
    }
    return caches.keys();
  }, expectedCache);
}

async function main() {
  const distDir = path.resolve("dist");

  const chromium = await loadChromium();
  const executablePath = findChromeExecutable();

  const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), "sr-mini-e2e-"));
  const dirA = path.join(tmpRoot, "buildA");
  const dirB = path.join(tmpRoot, "buildB");
  const metaA = createVariantBuild(distDir, dirA, "BuildA");
  const metaB = createVariantBuild(distDir, dirB, "BuildB");
  const server = await startServer(metaA.files, metaB.files);
  const browser = await chromium.launch({ headless: true, executablePath });

  try {
    // 1..6: SW split-brain upgrade, interrupted JS (503), HTML-first partial rollout,
    // normal A->B, split-brain B->A rollback, synchronized B->A rollback, and 4-locale links.
    for (const vp of [
      { width: 1280, height: 800 },
      { width: 390, height: 844 },
    ]) {
      const ctx = await browser.newContext({ viewport: vp });
      const page = await ctx.newPage();
      const pageErrors = [];
      page.on("pageerror", (err) => pageErrors.push(err.message));

      server.setMode("A");
      await waitForSwController(page, server.url);
      await page.evaluate(() => {
        localStorage.setItem(
          "sr-mini:save:v1",
          JSON.stringify({ clearedStages: { "stage-1": true }, parStages: { "stage-1": true }, bestWave: 7, locale: "zh-TW", muted: false }),
        );
      });
      await assertShellAndCanvas(page, "BuildA");
      assert.deepEqual(await page.evaluate(() => caches.keys()), [metaA.cacheName]);

      // Baseline offline boot for A.
      await ctx.setOffline(true);
      await page.reload({ waitUntil: "domcontentloaded" });
      await assertOfflinePlayableTurn2(page, "BuildA", 7);

      // (1) Split-brain upgrade: new SW B + new assets B 200, stale HTML A 200 -> SW B aborts.
      await ctx.setOffline(false);
      server.setMode("B-split-brain");
      const splitResult = await triggerFailedSwUpdate(page);
      assert.equal(splitResult.sawInstalling, true, `SW B should have started installing at ${vp.width}px`);
      assert.equal(splitResult.finalState, "redundant", `SW B should abort to redundant at ${vp.width}px`);
      assert.deepEqual(splitResult.keys, [metaA.cacheName], `Partial B cache must be deleted at ${vp.width}px`);
      await ctx.setOffline(true);
      await page.reload({ waitUntil: "domcontentloaded" });
      await assertOfflinePlayableTurn2(page, "BuildA", 7);
      console.log(`PASS [SW split-brain ${vp.width}x${vp.height}]: B aborted, A remained playable offline`);

      // (2) Interrupted JS download (503) -> SW B aborts, A stays playable offline.
      await ctx.setOffline(false);
      server.setMode("B-js-503");
      const interrupted = await triggerFailedSwUpdate(page);
      assert.equal(interrupted.sawInstalling, true, `SW B should attempt install on 503 at ${vp.width}px`);
      assert.equal(interrupted.finalState, "redundant", `SW B must abort on JS 503 at ${vp.width}px`);
      assert.deepEqual(interrupted.keys, [metaA.cacheName], `Interrupted B cache must be deleted at ${vp.width}px`);
      await ctx.setOffline(true);
      await page.reload({ waitUntil: "domcontentloaded" });
      await assertOfflinePlayableTurn2(page, "BuildA", 7);
      console.log(`PASS [SW interrupted JS 503 ${vp.width}x${vp.height}]: A remained playable offline`);

      // (3) HTML-first partial rollout (server serves B HTML while SW remains A) -> A cache untouched.
      await ctx.setOffline(false);
      server.setMode("B-html-first");
      await page.reload({ waitUntil: "domcontentloaded" });
      await assertShellAndCanvas(page, "BuildA");
      assert.deepEqual(await page.evaluate(() => caches.keys()), [metaA.cacheName]);
      await ctx.setOffline(true);
      await page.reload({ waitUntil: "domcontentloaded" });
      await assertOfflinePlayableTurn2(page, "BuildA", 7);
      console.log(`PASS [SW HTML-first partial rollout ${vp.width}x${vp.height}]: A cache stayed coherent`);

      // (4) Normal A->B upgrade transitions cleanly and boots B offline.
      await ctx.setOffline(false);
      server.setMode("B");
      const upgradeKeys = await triggerCleanSwSwitch(page, metaB.cacheName);
      assert.deepEqual(upgradeKeys, [metaB.cacheName], `Expected only B cache after normal upgrade at ${vp.width}px`);
      await ctx.setOffline(true);
      await page.reload({ waitUntil: "domcontentloaded" });
      await assertOfflinePlayableTurn2(page, "BuildB", 7);
      console.log(`PASS [SW normal A->B ${vp.width}x${vp.height}]: B activated and booted offline`);

      // (5) Split-brain rollback (SW A rolled back before HTML B) -> SW A aborts, B stays playable offline.
      await ctx.setOffline(false);
      server.setMode("A-rollback-split-brain");
      const rollbackSplit = await triggerFailedSwUpdate(page);
      assert.equal(rollbackSplit.sawInstalling, true, `Rollback SW A should attempt install at ${vp.width}px`);
      assert.equal(rollbackSplit.finalState, "redundant", `Rollback SW A must abort against B HTML at ${vp.width}px`);
      assert.deepEqual(rollbackSplit.keys, [metaB.cacheName], `Split-brain rollback must preserve B cache at ${vp.width}px`);
      await ctx.setOffline(true);
      await page.reload({ waitUntil: "domcontentloaded" });
      await assertOfflinePlayableTurn2(page, "BuildB", 7);
      console.log(`PASS [SW split-brain rollback B->A ${vp.width}x${vp.height}]: A aborted, B remained playable offline`);

      // (6) Synchronized rollback (HTML A + SW A + assets A) -> A activates and boots offline.
      await ctx.setOffline(false);
      server.setMode("A");
      const rollbackKeys = await triggerCleanSwSwitch(page, metaA.cacheName);
      assert.deepEqual(rollbackKeys, [metaA.cacheName], `Expected only A cache after synchronized rollback at ${vp.width}px`);
      await ctx.setOffline(true);
      await page.reload({ waitUntil: "domcontentloaded" });
      await assertOfflinePlayableTurn2(page, "BuildA", 7);

      // (7) Verify rendered official/demo links across all 4 locales in title overlay DOM.
      const expectedPaths = { "zh-TW": "/", "zh-CN": "/zh-cn/", en: "/en/", ja: "/ja/" };
      for (const [locale, expectedPath] of Object.entries(expectedPaths)) {
        await page.evaluate((loc) => {
          localStorage.setItem(
            "sr-mini:save:v1",
            JSON.stringify({ clearedStages: { "stage-1": true }, parStages: { "stage-1": true }, bestWave: 7, locale: loc, muted: false }),
          );
        }, locale);
        await page.reload({ waitUntil: "domcontentloaded" });
        await page.waitForSelector(".sr-cta-links a");
        const hrefs = await page.evaluate(() => [...document.querySelectorAll(".sr-cta-links a")].map((a) => a.href));
        const parsedHrefs = hrefs.map((h) => new URL(h));
        const uOff = parsedHrefs.find((u) => u.origin === "https://sr.hoshivel.com");
        const uDemo = parsedHrefs.find((u) => u.origin === "https://demo.sr.hoshivel.com");
        assert.ok(uOff, `Missing official link for ${locale}`);
        assert.ok(uDemo, `Missing demo link for ${locale}`);
        assert.equal(uOff.pathname, expectedPath);
        assert.equal(uOff.searchParams.get("utm_source"), "sr_mini");
        assert.equal(uOff.searchParams.get("utm_medium"), "in_game");
        assert.equal(uOff.hash, "#play");
        assert.equal(uDemo.searchParams.get("lang"), locale);
        assert.equal(uDemo.searchParams.get("utm_source"), "sr_mini");
      }

      assert.deepEqual(pageErrors, [], `Unexpected page errors at ${vp.width}px`);
      console.log(`PASS [SW rollback + 4-locale links ${vp.width}x${vp.height}]: verified`);
      await ctx.close();
    }

    // 3: Holding Enter (autoRepeat: true) on focused End Turn advances only 1 turn at 1280/390/320.
    server.setMode("A");
    for (const vp of [
      { width: 1280, height: 800 },
      { width: 390, height: 844 },
      { width: 320, height: 640 },
    ]) {
      const ctx = await browser.newContext({ viewport: vp });
      const page = await ctx.newPage();
      const cdp = await ctx.newCDPSession(page);
      await page.goto(server.url, { waitUntil: "networkidle" });
      await page.click(".sr-primary-btn");
      await page.waitForSelector(".sr-overlay.hidden", { state: "attached" });
      assert.match((await readHudTurnAndAp(page)).turnText, /1\/2/);

      // A pen's barrel button is a secondary click even for a primary pointer.
      const tile = tileScreenPos(vp.width, vp.height, 1, 0);
      const presses = await page.evaluateHandle(() => {
        const seen = [];
        document.querySelector("canvas").addEventListener("pointerdown", (e) => {
          seen.push([e.pointerType, e.button]);
        });
        return seen;
      });
      await page.mouse.click(tile.x, tile.y, { button: "right" });
      assert.equal((await readHudTurnAndAp(page)).apOn, 2, "right-click must not cast");
      assert.equal(await page.locator(".sr-elem-btn.active").count(), 0, "right-click must deselect");
      await page.keyboard.press("1");
      const pen = async (button, buttons) => {
        const event = { ...tile, pointerType: "pen", button, clickCount: 1 };
        await cdp.send("Input.dispatchMouseEvent", { ...event, type: "mousePressed", buttons, force: 0.5 });
        await cdp.send("Input.dispatchMouseEvent", { ...event, type: "mouseReleased", buttons: 0 });
      };
      await pen("right", 2);
      assert.equal((await readHudTurnAndAp(page)).apOn, 2, "barrel button must not cast");
      assert.equal(await page.locator(".sr-elem-btn.active").count(), 0, "barrel button must deselect");
      await page.keyboard.press("1");
      await pen("left", 1);
      assert.deepEqual(await presses.jsonValue(), [["mouse", 2], ["pen", 2], ["pen", 0]]);
      await presses.dispose();
      assert.equal((await readHudTurnAndAp(page)).apOn, 1, "pen tip must still cast after barrel click");
      console.log(`PASS [Pen ${vp.width}x${vp.height}]: barrel cancels, tip casts once`);
      await page.click(".sr-top-actions button:nth-child(2)");

      // Hold Enter with trusted CDP autoRepeat events.
      await page.focus(".sr-end-btn");
      await cdp.send("Input.dispatchKeyEvent", {
        type: "keyDown",
        key: "Enter",
        code: "Enter",
        windowsVirtualKeyCode: 13,
        nativeVirtualKeyCode: 13,
        text: "\r",
        unmodifiedText: "\r",
        autoRepeat: false,
      });
      await cdp.send("Input.dispatchKeyEvent", {
        type: "keyDown",
        key: "Enter",
        code: "Enter",
        windowsVirtualKeyCode: 13,
        nativeVirtualKeyCode: 13,
        text: "\r",
        unmodifiedText: "\r",
        autoRepeat: true,
      });
      await cdp.send("Input.dispatchKeyEvent", {
        type: "keyDown",
        key: "Enter",
        code: "Enter",
        windowsVirtualKeyCode: 13,
        nativeVirtualKeyCode: 13,
        text: "\r",
        unmodifiedText: "\r",
        autoRepeat: true,
      });
      await cdp.send("Input.dispatchKeyEvent", {
        type: "keyUp",
        key: "Enter",
        code: "Enter",
        windowsVirtualKeyCode: 13,
        nativeVirtualKeyCode: 13,
      });
      await page.waitForTimeout(80);
      const afterEnter = await readHudTurnAndAp(page);
      assert.match(afterEnter.turnText, /2\/2/, `Enter repeat must advance only 1 turn at ${vp.width}px, got ${afterEnter.turnText}`);
      assert.equal(afterEnter.overlayHidden, true, `Enter repeat must not open defeat overlay at ${vp.width}px`);

      // Verify Space still advances 1 turn after restart.
      await page.click(".sr-top-actions button:nth-child(2)");
      await page.focus(".sr-end-btn");
      await cdp.send("Input.dispatchKeyEvent", {
        type: "keyDown",
        key: " ",
        code: "Space",
        windowsVirtualKeyCode: 32,
        nativeVirtualKeyCode: 32,
        text: " ",
        unmodifiedText: " ",
        autoRepeat: false,
      });
      await cdp.send("Input.dispatchKeyEvent", {
        type: "keyDown",
        key: " ",
        code: "Space",
        windowsVirtualKeyCode: 32,
        nativeVirtualKeyCode: 32,
        text: " ",
        unmodifiedText: " ",
        autoRepeat: true,
      });
      await cdp.send("Input.dispatchKeyEvent", {
        type: "keyUp",
        key: " ",
        code: "Space",
        windowsVirtualKeyCode: 32,
        nativeVirtualKeyCode: 32,
      });
      await page.waitForTimeout(80);
      const afterSpace = await readHudTurnAndAp(page);
      assert.match(afterSpace.turnText, /2\/2/, `Space must advance 1 turn at ${vp.width}px, got ${afterSpace.turnText}`);
      assert.equal(afterSpace.overlayHidden, true);

      // Verify E hotkey still advances 1 turn after restart.
      await page.click(".sr-top-actions button:nth-child(2)");
      await cdp.send("Input.dispatchKeyEvent", {
        type: "keyDown",
        key: "e",
        code: "KeyE",
        windowsVirtualKeyCode: 69,
        nativeVirtualKeyCode: 69,
        text: "e",
        unmodifiedText: "e",
        autoRepeat: false,
      });
      await cdp.send("Input.dispatchKeyEvent", {
        type: "keyDown",
        key: "e",
        code: "KeyE",
        windowsVirtualKeyCode: 69,
        nativeVirtualKeyCode: 69,
        text: "e",
        unmodifiedText: "e",
        autoRepeat: true,
      });
      await cdp.send("Input.dispatchKeyEvent", {
        type: "keyUp",
        key: "e",
        code: "KeyE",
        windowsVirtualKeyCode: 69,
        nativeVirtualKeyCode: 69,
      });
      await page.waitForTimeout(80);
      const afterE = await readHudTurnAndAp(page);
      assert.match(afterE.turnText, /2\/2/, `E hotkey must advance 1 turn at ${vp.width}px, got ${afterE.turnText}`);
      assert.equal(afterE.overlayHidden, true);

      console.log(`PASS [Keyboard guards ${vp.width}x${vp.height}]: Enter repeat, Space, and E each advance 1 turn`);
      await ctx.close();
    }

    // 4: Dual-touch pointerdown casts at most once at 390 and 320, then subsequent single tap works.
    for (const vp of [
      { width: 390, height: 844 },
      { width: 320, height: 640 },
    ]) {
      const ctx = await browser.newContext({ viewport: vp, hasTouch: true, isMobile: true });
      const page = await ctx.newPage();
      const cdp = await ctx.newCDPSession(page);
      await page.goto(server.url, { waitUntil: "networkidle" });
      await page.click(".sr-primary-btn");
      await page.waitForSelector(".sr-overlay.hidden", { state: "attached" });

      const before = await readHudTurnAndAp(page);
      assert.match(before.turnText, /1\/2/);
      assert.equal(before.apOn, 2);

      // Non-lethal castable plains tiles in Stage 1: (1, 0) and (1, 4).
      const p1 = tileScreenPos(vp.width, vp.height, 1, 0);
      const p2 = tileScreenPos(vp.width, vp.height, 1, 4);

      await cdp.send("Input.dispatchTouchEvent", {
        type: "touchStart",
        touchPoints: [{ x: p1.x, y: p1.y, id: 1, radiusX: 4, radiusY: 4, force: 1 }],
      });
      await page.waitForTimeout(60);
      await cdp.send("Input.dispatchTouchEvent", {
        type: "touchStart",
        touchPoints: [
          { x: p1.x, y: p1.y, id: 1, radiusX: 4, radiusY: 4, force: 1 },
          { x: p2.x, y: p2.y, id: 2, radiusX: 4, radiusY: 4, force: 1 },
        ],
      });
      await page.waitForTimeout(80);
      const duringDual = await readHudTurnAndAp(page);
      assert.match(duringDual.turnText, /1\/2/, `Dual-touch must not advance turn at ${vp.width}px, got ${duringDual.turnText}`);
      assert.equal(duringDual.apOn, 1, `Dual-touch must cast at most once at ${vp.width}px, got AP=${duringDual.apOn}`);

      // Release both fingers, then confirm normal single tap casts again (AP 1 -> 0, turn 2/2).
      await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
      await page.waitForTimeout(80);
      await cdp.send("Input.dispatchTouchEvent", {
        type: "touchStart",
        touchPoints: [{ x: p2.x, y: p2.y, id: 3, radiusX: 4, radiusY: 4, force: 1 }],
      });
      await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
      await page.waitForTimeout(80);
      const afterSingle = await readHudTurnAndAp(page);
      assert.match(afterSingle.turnText, /2\/2/, `Single tap after release must advance to turn 2 at ${vp.width}px, got ${afterSingle.turnText}`);

      console.log(`PASS [Dual-touch guard ${vp.width}x${vp.height}]: second finger blocked, release restored single tap`);
      await ctx.close();
    }

    console.log("ALL PLAYWRIGHT REGRESSION CHECKS PASSED");
  } finally {
    await browser.close();
    await server.close();
    fs.rmSync(tmpRoot, { recursive: true, force: true });
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
