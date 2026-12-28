import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";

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

test("BoardRenderer applies elevation in tileCenter and defines reset()", () => {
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
});

test("check-dist.mjs parses ZIP central directory instead of raw substring scan", () => {
  const scriptSrc = fs.readFileSync(path.resolve("scripts/check-dist.mjs"), "utf8");
  assert.match(scriptSrc, /function listZipEntries\(/, "check-dist.mjs must parse ZIP central directory");
  assert.doesNotMatch(scriptSrc, /zipAscii\.includes\("sw\.js"\)/, "check-dist.mjs must not use raw substring scan");
});
