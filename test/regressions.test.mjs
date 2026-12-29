import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { STAGES, canCastAt, castElement, createStateFromStage, getPlayer, previewAction } from "../src/engine/index.ts";
import { ECOSYSTEM_LINKS, buildDemoUrl, buildOfficialPlayUrl } from "../src/ui/links.ts";

test("createSvgIcon appends path elements to svg root", () => {
  const mainSrc = fs.readFileSync(path.resolve("src/main.ts"), "utf8");
  const fnMatch = mainSrc.match(/function createSvgIcon\([\s\S]*?\n\}/);
  assert.ok(fnMatch, "createSvgIcon not found in src/main.ts");
  assert.match(fnMatch[0], /svg\.appendChild\(p\);/, "createSvgIcon must append each path element to svg");
});

test("R hotkey only restarts active or finished games, and Endless restart keeps seed", () => {
  const mainSrc = fs.readFileSync(path.resolve("src/main.ts"), "utf8");
  assert.match(
    mainSrc,
    /key === "r"[\s\S]{0,120}overlayMode === "none" \|\| this\.overlayMode === "victory" \|\| this\.overlayMode === "defeat"/,
    "R hotkey must be guarded against title/stages overlays",
  );
  assert.match(
    mainSrc,
    /private startEndless\(wave = 1, reseed = true\)/,
    "startEndless must accept explicit reseed flag",
  );
  assert.match(
    mainSrc,
    /this\.startEndless\(this\.state\.wave,\s*false\)/,
    "restartCurrent must preserve the Endless seed",
  );
  const startPuzzleCalls = mainSrc.match(/this\.renderer\.reset\(\);/g) ?? [];
  assert.ok(startPuzzleCalls.length >= 2, "startPuzzleStage and startEndless must call renderer.reset()");
});

test("BoardRenderer applies elevation in tileCenter, defines reset(), and aligns hover preview precedence", () => {
  const rendererSrc = fs.readFileSync(path.resolve("src/render/renderer.ts"), "utf8");
  assert.match(rendererSrc, /public reset\(\): void \{/, "BoardRenderer must implement reset()");
  assert.match(
    rendererSrc,
    /private tileCenter\(state: GameState, pos: Pos\)/,
    "tileCenter must take GameState and resolve tile elevation automatically",
  );
  assert.doesNotMatch(
    rendererSrc,
    /this\.tileCenter\(\{/,
    "All tileCenter call sites must pass state as first argument",
  );
  assert.match(
    rendererSrc,
    /!preview &&\s*!validSet\.has\(hoverKey\) &&\s*stepSet\.has\(hoverKey\)/,
    "Hover preview must prefer cast preview over step fallback",
  );
});

test("check-dist.mjs parses ZIP central directory instead of raw substring scan", () => {
  const scriptSrc = fs.readFileSync(path.resolve("scripts/check-dist.mjs"), "utf8");
  assert.match(scriptSrc, /function listZipEntries\(/, "check-dist.mjs must parse ZIP central directory");
  assert.doesNotMatch(scriptSrc, /zipAscii\.includes\("sw\.js"\)/, "check-dist.mjs must not use raw substring scan");
});

test("generate-sw.mjs avoids existsSync TOCTOU check", () => {
  const swScript = fs.readFileSync(path.resolve("scripts/generate-sw.mjs"), "utf8");
  assert.doesNotMatch(swScript, /\bfs\.existsSync\b/, "generate-sw.mjs must not use fs.existsSync before reading/walking");
  assert.doesNotMatch(swScript, /\bfs\.statSync\b/, "generate-sw.mjs must not use fs.statSync before reading/walking");
});

test("Stage 3 vine self-tile cast is legal, safe for player, and matches previewAction", () => {
  const state = createStateFromStage(STAGES[2], { mode: "puzzle" });
  const playerBefore = getPlayer(state);
  assert.ok(playerBefore, "player must exist in stage 3");
  assert.equal(state.actionsLeft, 2);

  assert.equal(canCastAt(state, "vine", playerBefore.x, playerBefore.y), true);
  const preview = previewAction(state, "vine", playerBefore.x, playerBefore.y);
  assert.equal(preview.valid, true);
  assert.equal(preview.selfDamage, 0);
  assert.equal(
    preview.unitImpacts.some((u) => u.unitId === playerBefore.id),
    false,
    "vine self-tile cast preview must not harm or root the player",
  );

  const next = castElement(state, "vine", playerBefore.x, playerBefore.y);
  const playerAfter = getPlayer(next);
  assert.ok(playerAfter, "player must survive self-tile vine cast");
  assert.equal(next.actionsLeft, 1);
  assert.equal(playerAfter.hp, playerBefore.hp);
  assert.equal(playerAfter.rootedTurns, 0);
});

test("main.ts guards non-primary mouse buttons, e.repeat, overlay hotkeys, self-tile precedence, and modal inert", () => {
  const mainSrc = fs.readFileSync(path.resolve("src/main.ts"), "utf8");
  assert.match(mainSrc, /contextmenu", \(e\) => e\.preventDefault\(\)/, "canvas must suppress contextmenu");
  assert.match(
    mainSrc,
    /if \(e\.pointerType === "mouse" && e\.button !== 0\)[\s\S]{0,200}e\.button === 2 && this\.selectedElement[\s\S]{0,160}return;/,
    "pointerdown must ignore non-primary mouse buttons and only deselect on right-click",
  );
  const castIdx = mainSrc.indexOf("if (canCastAt(this.state, this.selectedElement, tile.x, tile.y))");
  const selfIdx = mainSrc.indexOf("if (player && player.x === tile.x && player.y === tile.y)");
  assert.ok(castIdx > -1 && selfIdx > -1 && castIdx < selfIdx, "canCastAt must be checked before self-tile deselect");
  assert.match(mainSrc, /if \(e\.repeat\) return;/, "keydown must ignore key repeat events");
  assert.match(mainSrc, /if \(this\.overlayMode === "none"\) this\.selectElementHotkey\("flame"\)/, "1 hotkey must be gated on overlayMode === none");
  assert.match(mainSrc, /if \(this\.overlayMode === "none"\) this\.selectElementHotkey\("vine"\)/, "4 hotkey must be gated on overlayMode === none");
  assert.match(mainSrc, /this\.stageLayerEl\.inert = true;/, "renderOverlay must mark stageLayerEl inert when modal is open");
  assert.match(mainSrc, /this\.stageLayerEl\.inert = false;/, "renderOverlay must clear inert when modal closes");
  assert.match(mainSrc, /this\.overlayEl\.setAttribute\("role", "dialog"\);/, "overlay must expose role=dialog");
  assert.match(mainSrc, /this\.overlayEl\.setAttribute\("aria-modal", "true"\);/, "overlay must expose aria-modal=true");
  assert.match(mainSrc, /if \(e\.key === "Tab" && this\.overlayMode !== "none"\)/, "Tab focus must be trapped inside open overlay");
});

test("buildOfficialPlayUrl and buildDemoUrl generate valid localized URLs for all 4 locales", () => {
  const expectedOfficialPaths = {
    "zh-TW": "/",
    "zh-CN": "/zh-cn/",
    en: "/en/",
    ja: "/ja/",
  };

  for (const [locale, expectedPath] of Object.entries(expectedOfficialPaths)) {
    const official = new URL(buildOfficialPlayUrl(locale));
    assert.equal(official.origin, "https://sr.hoshivel.com");
    assert.equal(official.pathname, expectedPath);
    assert.equal(official.searchParams.get("utm_source"), "sr_mini");
    assert.equal(official.searchParams.get("utm_medium"), "in_game");
    assert.equal(official.hash, "#play");

    const demo = new URL(buildDemoUrl(locale));
    assert.equal(demo.origin, "https://demo.sr.hoshivel.com");
    assert.equal(demo.pathname, "/");
    assert.equal(demo.searchParams.get("lang"), locale);
    assert.equal(demo.searchParams.get("utm_source"), "sr_mini");
    assert.equal(demo.searchParams.get("utm_medium"), "in_game");
  }

  const customOfficial = new URL(buildOfficialPlayUrl("en", "custom_src", "readme"));
  assert.equal(customOfficial.searchParams.get("utm_source"), "custom_src");
  assert.equal(customOfficial.searchParams.get("utm_medium"), "readme");
  const customDemo = new URL(buildDemoUrl("ja", "custom_src", "readme"));
  assert.equal(customDemo.searchParams.get("lang"), "ja");
  assert.equal(customDemo.searchParams.get("utm_source"), "custom_src");
  assert.equal(customDemo.searchParams.get("utm_medium"), "readme");

  assert.deepEqual(
    ECOSYSTEM_LINKS.map((l) => l.href),
    [
      "https://github.com/Hoshivel/sr-mc",
      "https://github.com/Hoshivel/sr-wallpaper",
      "https://github.com/Hoshivel/sr-demo",
    ],
  );
});
