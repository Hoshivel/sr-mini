import { createRng, hashSeed } from "./rng.ts";
import type { StageDef, StageTileOverride, StageUnitSpawn, Terrain, UnitKind } from "./types.ts";

const COLS = 7;
const ROWS = 5;

const MOTIFS: readonly ("wildfire" | "frozen" | "abyss" | "citadel")[] = [
  "wildfire",
  "frozen",
  "abyss",
  "citadel",
];

function makeTileMap(cols: number, rows: number): Map<string, StageTileOverride> {
  const map = new Map<string, StageTileOverride>();
  const set = (x: number, y: number, terrain: Terrain, elevation: 0 | 1 = 0) => {
    if (x < 0 || y < 0 || x >= cols || y >= rows) return;
    map.set(`${x},${y}`, { x, y, terrain, elevation });
  };
  void set;
  return map;
}

export function createEndlessStage(wave: number, seed: number): StageDef {
  const safeWave = Math.max(1, Math.floor(wave));
  const mixedSeed = hashSeed(`sr-mini-wave-${seed}-${safeWave}`);
  const rng = createRng(mixedSeed);
  const motif = MOTIFS[(safeWave - 1) % MOTIFS.length];

  const tileMap = makeTileMap(COLS, ROWS);
  const put = (x: number, y: number, terrain: Terrain, elevation: 0 | 1 = 0) => {
    if (x < 0 || y < 0 || x >= COLS || y >= ROWS) return;
    tileMap.set(`${x},${y}`, { x, y, terrain, elevation });
  };

  if (motif === "wildfire") {
    for (let x = 2; x <= 5; x += 1) {
      for (let y = 1; y <= 3; y += 1) {
        if (rng.next() < 0.72) put(x, y, "grass");
      }
    }
    put(3, 2, "grass");
    put(4, 2, "grass");
    put(5, rng.int(0, 4), "wall");
  } else if (motif === "frozen") {
    for (let y = 0; y < ROWS; y += 1) {
      put(2, y, y === 2 ? "ice" : "river");
    }
    for (let x = 3; x <= 4; x += 1) {
      put(x, 1, "ice");
      put(x, 2, "ice");
      put(x, 3, rng.next() < 0.5 ? "ice" : "grass");
    }
    put(5, 2, "wall");
    put(5, rng.next() < 0.5 ? 1 : 3, "void");
  } else if (motif === "abyss") {
    for (let y = 0; y < ROWS; y += 1) {
      if (y === 0 || y === 4 || y === 2) put(6, y, "void");
    }
    put(5, 1, "void");
    put(5, 3, "void");
    for (let x = 2; x <= 4; x += 1) {
      put(x, 2, "ice");
      if (rng.next() < 0.65) put(x, 1, "grass");
      if (rng.next() < 0.65) put(x, 3, "ice");
    }
  } else {
    put(2, 1, "river");
    put(2, 2, "river");
    put(2, 3, "river");
    put(4, 0, "wall");
    put(4, 4, "wall");
    put(5, 2, "plains", 1);
    put(3, 1, "ice");
    put(4, 1, "ice");
    put(5, 1, "void");
    put(3, 3, "grass");
    put(4, 3, "grass");
  }

  // Ensure player spawn is always safe and walkable.
  const playerPos = { x: 1, y: 2 };
  put(playerPos.x, playerPos.y, "plains", 0);

  const occupied = new Set<string>([`${playerPos.x},${playerPos.y}`]);
  const units: StageUnitSpawn[] = [{ id: "p", kind: "player", x: playerPos.x, y: playerPos.y }];

  const enemyCount = Math.min(5, 2 + Math.floor((safeWave + 1) / 2));
  const pool: UnitKind[] = safeWave === 1 ? ["grunt", "grunt"] : ["grunt", "archer", "heavy"];

  const walkableCandidates: { x: number; y: number }[] = [];
  for (let x = 2; x < COLS; x += 1) {
    for (let y = 0; y < ROWS; y += 1) {
      const ov = tileMap.get(`${x},${y}`);
      const terrain = ov?.terrain ?? "plains";
      if (terrain === "wall" || terrain === "void" || terrain === "river") continue;
      walkableCandidates.push({ x, y });
    }
  }

  // Shuffle deterministically.
  for (let i = walkableCandidates.length - 1; i > 0; i -= 1) {
    const j = rng.int(0, i);
    const tmp = walkableCandidates[i];
    walkableCandidates[i] = walkableCandidates[j];
    walkableCandidates[j] = tmp;
  }

  for (let i = 0; i < enemyCount && i < walkableCandidates.length; i += 1) {
    const spot = walkableCandidates[i];
    const key = `${spot.x},${spot.y}`;
    if (occupied.has(key)) continue;
    occupied.add(key);
    const kind = safeWave === 1 ? "grunt" : i === 0 && safeWave >= 2 ? "archer" : rng.pick(pool);
    units.push({
      id: `w${safeWave}-e${i + 1}`,
      kind,
      x: spot.x,
      y: spot.y,
    });
  }

  const turnBudget = Math.max(3, 2 + Math.ceil(enemyCount / 1.5));
  return {
    id: `endless-${safeWave}`,
    index: safeWave - 1,
    cols: COLS,
    rows: ROWS,
    turnBudget,
    parTurns: Math.max(2, turnBudget - 1),
    tiles: [...tileMap.values()],
    units,
  };
}
