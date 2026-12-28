export { createRng, hashSeed } from "./rng.ts";
export type { Rng } from "./rng.ts";

export {
  CAST_RANGE,
  MAX_ACTIONS_PER_TURN,
  applyCommand,
  blocksLosTerrain,
  canCastAt,
  canStepTo,
  castElement,
  checkLineOfSight,
  cloneState,
  createStateFromStage,
  defaultHpFor,
  endPlayerTurn,
  getEnemies,
  getPlayer,
  inBounds,
  isWalkableTerrain,
  listValidCastTargets,
  listValidStepTargets,
  manhattan,
  previewAction,
  recomputeIntents,
  stepPlayer,
  tileAt,
  tileIndex,
  unitAt,
} from "./rules.ts";

export { STAGES, STAGE_SOLUTIONS } from "./stages.ts";
export { createEndlessStage } from "./endless.ts";

export type {
  ActionPreview,
  ElementAction,
  Elevation,
  EnemyIntent,
  GameEvent,
  GameMode,
  GamePhase,
  GameState,
  IntentKind,
  PlayerCommand,
  Pos,
  PreviewKnockback,
  PreviewUnitImpact,
  StageDef,
  StageTileOverride,
  StageUnitSpawn,
  Terrain,
  Tile,
  Unit,
  UnitKind,
} from "./types.ts";
