export type Terrain =
  | "plains"
  | "grass"
  | "river"
  | "ice"
  | "scorched"
  | "steam"
  | "wall"
  | "vines"
  | "void";

export type Elevation = 0 | 1;

export type ElementAction = "flame" | "frost" | "wall" | "vine";

export type UnitKind = "player" | "grunt" | "archer" | "heavy";

export type GamePhase = "player" | "enemy" | "victory" | "defeat";

export type GameMode = "puzzle" | "endless";

export interface Pos {
  x: number;
  y: number;
}

export interface Tile {
  x: number;
  y: number;
  terrain: Terrain;
  elevation: Elevation;
  steamTurns: number;
}

export type IntentKind = "none" | "melee" | "ranged" | "blocked" | "move" | "frozen" | "rooted";

export interface EnemyIntent {
  kind: IntentKind;
  damage: number;
  targetX?: number;
  targetY?: number;
  blockerX?: number;
  blockerY?: number;
  moveToX?: number;
  moveToY?: number;
}

export interface Unit {
  id: string;
  kind: UnitKind;
  x: number;
  y: number;
  hp: number;
  maxHp: number;
  frost: number;
  frozen: boolean;
  rootedTurns: number;
  facing: number; // -1 left, 1 right
  intent: EnemyIntent;
}

export type GameEvent =
  | { type: "move"; unitId: string; from: Pos; to: Pos }
  | { type: "cast"; element: ElementAction; from: Pos; to: Pos }
  | { type: "terrain"; pos: Pos; from: Terrain; to: Terrain; reason: "burn" | "burst" | "steam" | "melt" | "freeze" | "cool" | "wall" | "vine" | "fade" }
  | { type: "damage"; unitId: string; pos: Pos; amount: number; source: "fire" | "burst" | "shatter" | "slam" | "fall" | "splash" | "void" | "steam" | "enemy" }
  | { type: "status"; unitId: string; pos: Pos; status: "chill" | "freeze" | "unfreeze" | "root" }
  | { type: "push"; unitId: string; from: Pos; to: Pos; reason: "shatter" | "burst"; slammed?: boolean; fell?: boolean; voidKo?: boolean; splashed?: boolean }
  | { type: "ko"; unitId: string; pos: Pos; kind: UnitKind; cause: "void" | "fire" | "burst" | "shatter" | "slam" | "splash" | "fall" | "steam" | "enemy" }
  | { type: "attack"; unitId: string; from: Pos; to: Pos; ranged: boolean; damage: number }
  | { type: "blocked"; unitId: string; from: Pos; blocker: Pos; terrain: Terrain }
  | { type: "turn"; phase: GamePhase; turn: number };

export interface PreviewKnockback {
  unitId: string;
  from: Pos;
  to: Pos;
  slammed: boolean;
  voidKo: boolean;
  splashed: boolean;
  fell: boolean;
}

export interface PreviewUnitImpact {
  unitId: string;
  pos: Pos;
  damage: number;
  ko: boolean;
  freeze: boolean;
  chill: boolean;
  root: boolean;
  shatter: boolean;
}

export interface ActionPreview {
  valid: boolean;
  element: ElementAction;
  target: Pos;
  affectedTiles: { pos: Pos; terrain: Terrain; role: "primary" | "chain" | "wall" | "vine" | "steam" | "ice" | "melt" }[];
  unitImpacts: PreviewUnitImpact[];
  knockbacks: PreviewKnockback[];
  blockedArchers: { unitId: string; from: Pos; blocker: Pos }[];
  selfDamage: number;
}

export interface StageUnitSpawn {
  id: string;
  kind: UnitKind;
  x: number;
  y: number;
  hp?: number;
}

export interface StageTileOverride {
  x: number;
  y: number;
  terrain: Terrain;
  elevation?: Elevation;
}

export interface StageDef {
  id: string;
  index: number;
  cols: number;
  rows: number;
  turnBudget: number;
  parTurns: number;
  tiles: StageTileOverride[];
  units: StageUnitSpawn[];
}

export type PlayerCommand =
  | { type: "cast"; element: ElementAction; x: number; y: number }
  | { type: "step"; x: number; y: number }
  | { type: "endTurn" };

export interface GameState {
  mode: GameMode;
  stageId: string;
  stageIndex: number;
  wave: number;
  seed: number;
  cols: number;
  rows: number;
  turn: number;
  turnBudget: number;
  parTurns: number;
  actionsLeft: number;
  maxActions: number;
  phase: GamePhase;
  tiles: Tile[];
  units: Unit[];
  lastEvents: GameEvent[];
  killsThisTurn: number;
  totalKills: number;
  combosTriggered: number;
}
