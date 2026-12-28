import type { Elevation, StageDef, StageTileOverride, Terrain } from "./types.ts";

function parseTerrainGrid(lines: readonly string[]): StageTileOverride[] {
  const out: StageTileOverride[] = [];
  for (let y = 0; y < lines.length; y += 1) {
    const row = lines[y];
    for (let x = 0; x < row.length; x += 1) {
      const ch = row[x];
      let terrain: Terrain = "plains";
      let elevation: Elevation = 0;
      switch (ch) {
        case ".":
          continue;
        case "^":
          terrain = "plains";
          elevation = 1;
          break;
        case "g":
          terrain = "grass";
          break;
        case "r":
          terrain = "river";
          break;
        case "i":
          terrain = "ice";
          break;
        case "s":
          terrain = "scorched";
          break;
        case "w":
          terrain = "wall";
          break;
        case "v":
          terrain = "vines";
          break;
        case "x":
          terrain = "void";
          break;
        default:
          throw new Error(`Unknown terrain glyph '${ch}' at (${x},${y})`);
      }
      out.push({ x, y, terrain, elevation });
    }
  }
  return out;
}

export const STAGES: readonly StageDef[] = [
  // Stage 1: Wildfire chain burns both grunts in 1 click.
  {
    id: "stage-1",
    index: 0,
    cols: 7,
    rows: 5,
    turnBudget: 2,
    parTurns: 1,
    tiles: parseTerrainGrid([
      ".......",
      "...gg..",
      "..ggg..",
      "...gg..",
      ".......",
    ]),
    units: [
      { id: "p", kind: "player", x: 1, y: 2 },
      { id: "e1", kind: "grunt", x: 4, y: 1 },
      { id: "e2", kind: "grunt", x: 4, y: 3 },
    ],
  },

  // Stage 2: Freeze & shatter heavy into wall, then melt ice under grunt.
  {
    id: "stage-2",
    index: 1,
    cols: 7,
    rows: 5,
    turnBudget: 3,
    parTurns: 2,
    tiles: parseTerrainGrid([
      "..rrr..",
      "..rir..",
      "..riiw.",
      "..rrr..",
      ".......",
    ]),
    units: [
      { id: "p", kind: "player", x: 1, y: 2 },
      { id: "h1", kind: "heavy", x: 3, y: 2 },
      { id: "g1", kind: "grunt", x: 3, y: 1 },
    ],
  },

  // Stage 3: Vine root + Flame Vine Burst wipes two heavies in 1 turn.
  {
    id: "stage-3",
    index: 2,
    cols: 7,
    rows: 5,
    turnBudget: 2,
    parTurns: 1,
    tiles: parseTerrainGrid([
      "..w.w..",
      ".......",
      ".......",
      ".......",
      "..w.w..",
    ]),
    units: [
      { id: "p", kind: "player", x: 1, y: 2 },
      { id: "h1", kind: "heavy", x: 3, y: 2 },
      { id: "h2", kind: "heavy", x: 4, y: 2 },
    ],
  },

  // Stage 4: Steam cloud blocks archer LOS while vine burst finishes the squad.
  {
    id: "stage-4",
    index: 3,
    cols: 7,
    rows: 5,
    turnBudget: 3,
    parTurns: 2,
    tiles: parseTerrainGrid([
      "..x.w..",
      "..r....",
      "..r.^..",
      "..r....",
      "..x.w..",
    ]),
    units: [
      { id: "p", kind: "player", x: 1, y: 2 },
      { id: "a1", kind: "archer", x: 4, y: 2 },
      { id: "g1", kind: "grunt", x: 4, y: 1 },
    ],
  },

  // Stage 5: Raise wall to block archer & slam frozen grunt, then burn grass.
  {
    id: "stage-5",
    index: 4,
    cols: 7,
    rows: 5,
    turnBudget: 3,
    parTurns: 2,
    tiles: parseTerrainGrid([
      "...x...",
      "....g..",
      "..i.g..",
      "....w..",
      "...x...",
    ]),
    units: [
      { id: "p", kind: "player", x: 1, y: 2 },
      { id: "g1", kind: "grunt", x: 2, y: 2 },
      { id: "a1", kind: "archer", x: 4, y: 2 },
    ],
  },

  // Stage 6: Void shatter heavy, melt grunt into river, wildfire archer.
  {
    id: "stage-6",
    index: 5,
    cols: 7,
    rows: 5,
    turnBudget: 3,
    parTurns: 2,
    tiles: parseTerrainGrid([
      "..rrr..",
      "..rir..",
      "..riix.",
      "...gg..",
      "..rrr..",
    ]),
    units: [
      { id: "p", kind: "player", x: 1, y: 2 },
      { id: "h1", kind: "heavy", x: 3, y: 2 },
      { id: "g1", kind: "grunt", x: 3, y: 1 },
      { id: "a1", kind: "archer", x: 4, y: 3 },
    ],
  },

  // Stage 7: Twin ice lanes leading straight into the abyss.
  {
    id: "stage-7",
    index: 6,
    cols: 7,
    rows: 5,
    turnBudget: 3,
    parTurns: 2,
    tiles: parseTerrainGrid([
      ".....xx",
      "..w..xx",
      "..iiix.",
      "..iiix.",
      ".....xx",
    ]),
    units: [
      { id: "p", kind: "player", x: 1, y: 2 },
      { id: "h1", kind: "heavy", x: 2, y: 2 },
      { id: "h2", kind: "heavy", x: 3, y: 3 },
    ],
  },

  // Stage 8: Elemental Finale using all 4 elements.
  {
    id: "stage-8",
    index: 7,
    cols: 7,
    rows: 5,
    turnBudget: 4,
    parTurns: 3,
    tiles: parseTerrainGrid([
      "..x..xx",
      "..riix.",
      "..r..^.",
      "...gg..",
      "..x.g..",
    ]),
    units: [
      { id: "p", kind: "player", x: 1, y: 2 },
      { id: "h1", kind: "heavy", x: 3, y: 1 },
      { id: "g1", kind: "grunt", x: 3, y: 3 },
      { id: "g2", kind: "grunt", x: 4, y: 3 },
      { id: "a1", kind: "archer", x: 5, y: 2 },
    ],
  },
];

// Canonical verified solution scripts (used in test/engine.test.mjs to prove 8/8 solvability).
export const STAGE_SOLUTIONS: Record<
  string,
  readonly ({ type: "cast"; element: "flame" | "frost" | "wall" | "vine"; x: number; y: number } | { type: "step"; x: number; y: number } | { type: "endTurn" })[]
> = {
  "stage-1": [{ type: "cast", element: "flame", x: 3, y: 2 }],
  "stage-2": [
    { type: "cast", element: "frost", x: 3, y: 2 },
    { type: "cast", element: "frost", x: 3, y: 2 },
    { type: "cast", element: "flame", x: 3, y: 2 },
  ],
  "stage-3": [
    { type: "cast", element: "vine", x: 3, y: 2 },
    { type: "cast", element: "flame", x: 3, y: 2 },
  ],
  "stage-4": [
    { type: "cast", element: "flame", x: 2, y: 2 },
    { type: "cast", element: "vine", x: 4, y: 2 },
    { type: "cast", element: "flame", x: 4, y: 2 },
  ],
  "stage-5": [
    { type: "cast", element: "wall", x: 3, y: 2 },
    { type: "cast", element: "flame", x: 4, y: 2 },
    { type: "cast", element: "frost", x: 2, y: 2 },
    { type: "cast", element: "frost", x: 2, y: 2 },
  ],
  "stage-6": [
    { type: "cast", element: "frost", x: 3, y: 2 },
    { type: "cast", element: "frost", x: 3, y: 2 },
    { type: "cast", element: "flame", x: 3, y: 2 },
    { type: "cast", element: "flame", x: 3, y: 3 },
  ],
  "stage-7": [
    { type: "cast", element: "frost", x: 2, y: 2 },
    { type: "cast", element: "frost", x: 2, y: 2 },
    { type: "cast", element: "frost", x: 2, y: 3 },
    { type: "cast", element: "frost", x: 2, y: 3 },
  ],
  "stage-8": [
    { type: "cast", element: "flame", x: 3, y: 3 },
    { type: "cast", element: "wall", x: 3, y: 2 },
    { type: "cast", element: "frost", x: 3, y: 1 },
    { type: "cast", element: "frost", x: 3, y: 1 },
    { type: "cast", element: "vine", x: 5, y: 2 },
    { type: "cast", element: "flame", x: 5, y: 2 },
  ],
};
