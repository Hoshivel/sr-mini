import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import {
  STAGES,
  STAGE_SOLUTIONS,
  applyCommand,
  castElement,
  createEndlessStage,
  createStateFromStage,
  getEnemies,
  getPlayer,
  previewAction,
  tileAt,
  unitAt,
} from "../src/engine/index.ts";

test("src/engine contains zero Math.random, Date, DOM, or network calls", () => {
  const dir = path.resolve("src/engine");
  for (const file of fs.readdirSync(dir)) {
    if (!file.endsWith(".ts")) continue;
    const content = fs.readFileSync(path.join(dir, file), "utf8");
    assert.doesNotMatch(content, /\bMath\.random\b/, `${file} must not call Math.random`);
    assert.doesNotMatch(content, /\bDate\.now\b|\bnew Date\b/, `${file} must not use Date`);
    assert.doesNotMatch(content, /\bwindow\b|\bdocument\b|\bfetch\s*\(|\bWebSocket\b/, `${file} must stay pure`);
  }
});

for (const stage of STAGES) {
  test(`Puzzle ${stage.id} is deterministically solvable within par (${stage.parTurns})`, () => {
    const solution = STAGE_SOLUTIONS[stage.id];
    assert.ok(solution && solution.length > 0, `Missing solution for ${stage.id}`);

    let state = createStateFromStage(stage, { mode: "puzzle" });
    for (const cmd of solution) {
      assert.equal(state.phase, "player", `${stage.id}: unexpected phase ${state.phase} before ${JSON.stringify(cmd)}`);
      const next = applyCommand(state, cmd);
      assert.notEqual(next, state, `${stage.id}: invalid command ${JSON.stringify(cmd)}`);
      state = next;
    }

    assert.equal(state.phase, "victory", `${stage.id}: expected victory, got ${state.phase} (remaining enemies: ${getEnemies(state).length})`);
    assert.equal(getEnemies(state).length, 0);
    assert.ok(state.turn <= stage.parTurns, `${stage.id}: solved on turn ${state.turn}, expected <= par ${stage.parTurns}`);
    assert.ok(state.turn <= stage.turnBudget);
  });
}

test("Flame wildfire BFS spreads across grass and preview matches execution", () => {
  const stage = STAGES[0];
  const state = createStateFromStage(stage);
  const preview = previewAction(state, "flame", 3, 2);
  assert.equal(preview.valid, true);
  assert.equal(preview.unitImpacts.filter((i) => i.ko).length, 2);

  const next = castElement(state, "flame", 3, 2);
  assert.equal(next.phase, "victory");
  assert.equal(tileAt(next, 3, 2).terrain, "scorched");
  assert.equal(tileAt(next, 4, 1).terrain, "scorched");
  assert.equal(tileAt(next, 4, 3).terrain, "scorched");
});

test("Frost freezes on ice and shatter launches across ice into wall or void", () => {
  const state = createStateFromStage(STAGES[1]);
  const frozen = castElement(state, "frost", 3, 2);
  const heavy = unitAt(frozen, 3, 2);
  assert.ok(heavy);
  assert.equal(heavy.frozen, true);
  assert.equal(heavy.intent.kind, "frozen");

  const preview = previewAction(frozen, "frost", 3, 2);
  assert.equal(preview.knockbacks.length, 1);
  assert.equal(preview.knockbacks[0].slammed, true);
  assert.equal(preview.unitImpacts.find((u) => u.unitId === "h1")?.ko, true);

  const shattered = castElement(frozen, "frost", 3, 2);
  assert.equal(shattered.units.find((u) => u.id === "h1")?.hp, 0);
});

test("Flame vaporizes river into steam and blocks archer line of sight", () => {
  const state = createStateFromStage(STAGES[3]);
  const archerBefore = state.units.find((u) => u.id === "a1");
  assert.equal(archerBefore.intent.kind, "ranged");

  const preview = previewAction(state, "flame", 2, 2);
  assert.equal(preview.blockedArchers.length, 1);

  const next = castElement(state, "flame", 2, 2);
  assert.equal(tileAt(next, 2, 2).terrain, "steam");
  const archerAfter = next.units.find((u) => u.id === "a1");
  assert.equal(archerAfter.intent.kind, "blocked");
});

test("Endless wave generator is deterministic, safe, and escalates cleanly", () => {
  for (let wave = 1; wave <= 12; wave += 1) {
    const a = createEndlessStage(wave, 1337);
    const b = createEndlessStage(wave, 1337);
    assert.deepEqual(a, b, `Wave ${wave} must be deterministic`);

    const state = createStateFromStage(a, { mode: "endless", wave, seed: 1337 });
    const player = getPlayer(state);
    assert.ok(player, `Wave ${wave} missing player`);
    const enemies = getEnemies(state);
    assert.ok(enemies.length >= 2, `Wave ${wave} should spawn at least 2 enemies`);

    // Ensure no overlapping spawns and every spawn sits on a walkable tile.
    const seen = new Set();
    for (const u of state.units) {
      const k = `${u.x},${u.y}`;
      assert.equal(seen.has(k), false, `Wave ${wave} overlapping spawn at ${k}`);
      seen.add(k);
      const t = tileAt(state, u.x, u.y);
      assert.ok(t && t.terrain !== "wall" && t.terrain !== "void" && t.terrain !== "river", `Wave ${wave} invalid spawn tile ${t?.terrain}`);
    }
  }
});
