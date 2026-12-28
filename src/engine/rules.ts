import type {
  ActionPreview,
  ElementAction,
  GameEvent,
  GameMode,
  GameState,
  Pos,
  PreviewKnockback,
  PreviewUnitImpact,
  StageDef,
  Terrain,
  Tile,
  Unit,
  UnitKind,
} from "./types.ts";

export const CAST_RANGE = 4;
export const MAX_ACTIONS_PER_TURN = 2;

const ORTHO_DIRS: readonly Pos[] = [
  { x: 1, y: 0 },
  { x: -1, y: 0 },
  { x: 0, y: 1 },
  { x: 0, y: -1 },
];

export function defaultHpFor(kind: UnitKind): number {
  switch (kind) {
    case "player":
      return 4;
    case "heavy":
      return 3;
    case "grunt":
    case "archer":
      return 2;
  }
}

export function inBounds(state: Pick<GameState, "cols" | "rows">, x: number, y: number): boolean {
  return x >= 0 && y >= 0 && x < state.cols && y < state.rows;
}

export function tileIndex(state: Pick<GameState, "cols">, x: number, y: number): number {
  return y * state.cols + x;
}

export function tileAt(state: Pick<GameState, "cols" | "rows" | "tiles">, x: number, y: number): Tile | undefined {
  if (!inBounds(state, x, y)) return undefined;
  return state.tiles[tileIndex(state, x, y)];
}

export function unitAt(state: Pick<GameState, "units">, x: number, y: number): Unit | undefined {
  return state.units.find((u) => u.hp > 0 && u.x === x && u.y === y);
}

export function getPlayer(state: Pick<GameState, "units">): Unit | undefined {
  return state.units.find((u) => u.kind === "player" && u.hp > 0);
}

export function getEnemies(state: Pick<GameState, "units">): Unit[] {
  return state.units.filter((u) => u.kind !== "player" && u.hp > 0);
}

export function manhattan(ax: number, ay: number, bx: number, by: number): number {
  return Math.abs(ax - bx) + Math.abs(ay - by);
}

export function isWalkableTerrain(terrain: Terrain): boolean {
  return terrain !== "wall" && terrain !== "void" && terrain !== "river";
}

export function blocksLosTerrain(terrain: Terrain): boolean {
  return terrain === "wall" || terrain === "steam";
}

export function cloneState(state: GameState): GameState {
  return {
    ...state,
    tiles: state.tiles.map((t) => ({ ...t })),
    units: state.units.map((u) => ({ ...u, intent: { ...u.intent } })),
    lastEvents: [],
  };
}

// Compute exact integer grid cells along the line from (x0, y0) to (x1, y1), excluding endpoints.
export function checkLineOfSight(
  state: Pick<GameState, "cols" | "rows" | "tiles">,
  from: Pos,
  to: Pos,
): { clear: boolean; blocker?: Pos; blockerTerrain?: Terrain } {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const steps = Math.max(Math.abs(dx), Math.abs(dy)) * 4;
  if (steps === 0) return { clear: true };

  let lastX = from.x;
  let lastY = from.y;

  for (let i = 1; i < steps; i += 1) {
    const t = i / steps;
    const fx = from.x + dx * t;
    const fy = from.y + dy * t;
    const cx = Math.round(fx);
    const cy = Math.round(fy);
    if ((cx === from.x && cy === from.y) || (cx === to.x && cy === to.y)) {
      continue;
    }
    if (cx === lastX && cy === lastY) continue;
    lastX = cx;
    lastY = cy;
    const tile = tileAt(state, cx, cy);
    if (tile && blocksLosTerrain(tile.terrain)) {
      return { clear: false, blocker: { x: cx, y: cy }, blockerTerrain: tile.terrain };
    }
  }
  return { clear: true };
}

function dominantCardinalDir(from: Pos, to: Pos): Pos {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  if (dx === 0 && dy === 0) return { x: 1, y: 0 };
  if (Math.abs(dx) >= Math.abs(dy)) {
    return { x: dx > 0 ? 1 : -1, y: 0 };
  }
  return { x: 0, y: dy > 0 ? 1 : -1 };
}

function bfsTerrain(
  state: Pick<GameState, "cols" | "rows" | "tiles">,
  start: Pos,
  terrain: Terrain,
  maxDepth: number,
): Pos[] {
  const origin = tileAt(state, start.x, start.y);
  if (!origin || origin.terrain !== terrain) return [];
  const visited = new Set<string>([`${start.x},${start.y}`]);
  const queue: { x: number; y: number; depth: number }[] = [{ x: start.x, y: start.y, depth: 0 }];
  const out: Pos[] = [];

  while (queue.length > 0) {
    const cur = queue.shift()!;
    out.push({ x: cur.x, y: cur.y });
    if (cur.depth >= maxDepth) continue;
    for (const d of ORTHO_DIRS) {
      const nx = cur.x + d.x;
      const ny = cur.y + d.y;
      const key = `${nx},${ny}`;
      if (visited.has(key)) continue;
      const tile = tileAt(state, nx, ny);
      if (!tile || tile.terrain !== terrain) continue;
      visited.add(key);
      queue.push({ x: nx, y: ny, depth: cur.depth + 1 });
    }
  }
  return out;
}

export function createStateFromStage(
  stage: StageDef,
  options: { mode?: GameMode; wave?: number; seed?: number } = {},
): GameState {
  const tiles: Tile[] = [];
  for (let y = 0; y < stage.rows; y += 1) {
    for (let x = 0; x < stage.cols; x += 1) {
      tiles.push({ x, y, terrain: "plains", elevation: 0, steamTurns: 0 });
    }
  }
  for (const ov of stage.tiles) {
    if (ov.x < 0 || ov.y < 0 || ov.x >= stage.cols || ov.y >= stage.rows) continue;
    const t = tiles[ov.y * stage.cols + ov.x];
    t.terrain = ov.terrain;
    t.elevation = ov.elevation ?? 0;
  }

  const units: Unit[] = stage.units.map((u) => {
    const hp = u.hp ?? defaultHpFor(u.kind);
    return {
      id: u.id,
      kind: u.kind,
      x: u.x,
      y: u.y,
      hp,
      maxHp: hp,
      frost: 0,
      frozen: false,
      rootedTurns: 0,
      facing: u.kind === "player" ? 1 : -1,
      intent: { kind: "none", damage: 0 },
    };
  });

  const state: GameState = {
    mode: options.mode ?? "puzzle",
    stageId: stage.id,
    stageIndex: stage.index,
    wave: options.wave ?? 1,
    seed: options.seed ?? 0,
    cols: stage.cols,
    rows: stage.rows,
    turn: 1,
    turnBudget: stage.turnBudget,
    parTurns: stage.parTurns,
    actionsLeft: MAX_ACTIONS_PER_TURN,
    maxActions: MAX_ACTIONS_PER_TURN,
    phase: "player",
    tiles,
    units,
    lastEvents: [],
    killsThisTurn: 0,
    totalKills: 0,
    combosTriggered: 0,
  };

  recomputeIntents(state);
  return state;
}

export function canStepTo(state: GameState, x: number, y: number): boolean {
  if (state.phase !== "player" || state.actionsLeft <= 0) return false;
  const player = getPlayer(state);
  if (!player) return false;
  if (manhattan(player.x, player.y, x, y) !== 1) return false;
  const tile = tileAt(state, x, y);
  if (!tile || !isWalkableTerrain(tile.terrain)) return false;
  return !unitAt(state, x, y);
}

export function canCastAt(state: GameState, element: ElementAction, x: number, y: number): boolean {
  if (state.phase !== "player" || state.actionsLeft <= 0) return false;
  const player = getPlayer(state);
  if (!player) return false;
  if (!inBounds(state, x, y)) return false;
  if (manhattan(player.x, player.y, x, y) > CAST_RANGE) return false;
  const tile = tileAt(state, x, y);
  if (!tile) return false;
  if (tile.terrain === "void") return false;

  switch (element) {
    case "flame":
      return tile.terrain !== "wall" && !(player.x === x && player.y === y);
    case "frost":
      return tile.terrain !== "wall" && !(player.x === x && player.y === y);
    case "wall":
      return tile.terrain !== "wall" && !unitAt(state, x, y);
    case "vine":
      return tile.terrain !== "wall" && tile.terrain !== "river";
  }
}

export function listValidStepTargets(state: GameState): Pos[] {
  const player = getPlayer(state);
  if (!player || state.phase !== "player" || state.actionsLeft <= 0) return [];
  const out: Pos[] = [];
  for (const d of ORTHO_DIRS) {
    const nx = player.x + d.x;
    const ny = player.y + d.y;
    if (canStepTo(state, nx, ny)) out.push({ x: nx, y: ny });
  }
  return out;
}

export function listValidCastTargets(state: GameState, element: ElementAction): Pos[] {
  const out: Pos[] = [];
  for (let y = 0; y < state.rows; y += 1) {
    for (let x = 0; x < state.cols; x += 1) {
      if (canCastAt(state, element, x, y)) out.push({ x, y });
    }
  }
  return out;
}

function applyDamage(
  state: GameState,
  unit: Unit,
  amount: number,
  source: "fire" | "burst" | "shatter" | "slam" | "fall" | "splash" | "void" | "steam" | "enemy",
  events: GameEvent[],
): boolean {
  if (unit.hp <= 0 || amount <= 0) return false;
  unit.hp = Math.max(0, unit.hp - amount);
  events.push({
    type: "damage",
    unitId: unit.id,
    pos: { x: unit.x, y: unit.y },
    amount,
    source,
  });
  if (unit.hp === 0) {
    events.push({
      type: "ko",
      unitId: unit.id,
      pos: { x: unit.x, y: unit.y },
      kind: unit.kind,
      cause: source,
    });
    if (unit.kind !== "player") {
      state.killsThisTurn += 1;
      state.totalKills += 1;
    }
    return true;
  }
  return false;
}

function setTerrain(
  tile: Tile,
  next: Terrain,
  reason: "burn" | "burst" | "steam" | "melt" | "freeze" | "cool" | "wall" | "vine" | "fade",
  events: GameEvent[],
  steamTurns = 0,
): void {
  if (tile.terrain === next && tile.steamTurns === steamTurns) return;
  const from = tile.terrain;
  tile.terrain = next;
  tile.steamTurns = next === "steam" ? steamTurns : 0;
  events.push({
    type: "terrain",
    pos: { x: tile.x, y: tile.y },
    from,
    to: next,
    reason,
  });
}

function applyKnockback(
  state: GameState,
  unit: Unit,
  dir: Pos,
  reason: "shatter" | "burst",
  events: GameEvent[],
): void {
  if (unit.hp <= 0) return;
  const origin: Pos = { x: unit.x, y: unit.y };
  let curX = unit.x;
  let curY = unit.y;
  let slammed = false;
  let fell = false;
  let voidKo = false;
  let splashed = false;
  let hitUnit: Unit | undefined;

  for (let step = 0; step < Math.max(state.cols, state.rows); step += 1) {
    const nx = curX + dir.x;
    const ny = curY + dir.y;
    const curTile = tileAt(state, curX, curY);
    const nextTile = tileAt(state, nx, ny);

    if (!nextTile || nextTile.terrain === "wall") {
      slammed = true;
      break;
    }

    const blocker = unitAt(state, nx, ny);
    if (blocker && blocker.id !== unit.id) {
      slammed = true;
      hitUnit = blocker;
      break;
    }

    if (curTile && nextTile.elevation < curTile.elevation) {
      fell = true;
    }

    curX = nx;
    curY = ny;

    if (nextTile.terrain === "void") {
      voidKo = true;
      break;
    }
    if (nextTile.terrain === "river") {
      splashed = true;
      break;
    }
    // Slide across ice; stop on any other ground.
    if (nextTile.terrain !== "ice") {
      break;
    }
  }

  unit.x = curX;
  unit.y = curY;

  events.push({
    type: "push",
    unitId: unit.id,
    from: origin,
    to: { x: curX, y: curY },
    reason,
    slammed,
    fell,
    voidKo,
    splashed,
  });

  if (voidKo) {
    state.combosTriggered += 1;
    applyDamage(state, unit, Math.max(unit.hp, 99), "void", events);
    return;
  }

  if (fell) {
    applyDamage(state, unit, 1, "fall", events);
  }
  if (splashed && unit.hp > 0) {
    state.combosTriggered += 1;
    unit.rootedTurns = Math.max(unit.rootedTurns, 1);
    applyDamage(state, unit, 2, "splash", events);
  }
  if (slammed && unit.hp > 0) {
    state.combosTriggered += 1;
    applyDamage(state, unit, 2, "slam", events);
    if (hitUnit && hitUnit.hp > 0) {
      applyDamage(state, hitUnit, 1, "slam", events);
    }
  }
}

function checkWinOrLoss(state: GameState): void {
  const player = getPlayer(state);
  if (!player) {
    state.phase = "defeat";
    return;
  }
  if (getEnemies(state).length === 0) {
    state.phase = "victory";
  }
}

function chooseStepToward(state: GameState, enemy: Unit, target: Pos): Pos | undefined {
  const candidates: { pos: Pos; dist: number; hazardPenalty: number }[] = [];
  for (const d of ORTHO_DIRS) {
    const nx = enemy.x + d.x;
    const ny = enemy.y + d.y;
    const tile = tileAt(state, nx, ny);
    if (!tile || !isWalkableTerrain(tile.terrain)) continue;
    const occupant = unitAt(state, nx, ny);
    if (occupant) continue;
    const dist = manhattan(nx, ny, target.x, target.y);
    const hazardPenalty = tile.terrain === "scorched" ? 0.6 : tile.terrain === "steam" ? 0.4 : 0;
    candidates.push({ pos: { x: nx, y: ny }, dist, hazardPenalty });
  }
  if (candidates.length === 0) return undefined;
  const curDist = manhattan(enemy.x, enemy.y, target.x, target.y);
  candidates.sort((a, b) => a.dist + a.hazardPenalty - (b.dist + b.hazardPenalty));
  if (candidates[0].dist < curDist) {
    return candidates[0].pos;
  }
  return undefined;
}

export function recomputeIntents(state: GameState): void {
  const player = getPlayer(state);
  for (const u of state.units) {
    if (u.kind === "player" || u.hp <= 0) {
      u.intent = { kind: "none", damage: 0 };
      continue;
    }
    if (!player) {
      u.intent = { kind: "none", damage: 0 };
      continue;
    }

    u.facing = player.x >= u.x ? 1 : -1;

    if (u.frozen) {
      u.intent = { kind: "frozen", damage: 0 };
      continue;
    }

    if (u.kind === "archer") {
      const los = checkLineOfSight(state, { x: u.x, y: u.y }, { x: player.x, y: player.y });
      if (los.clear) {
        u.intent = {
          kind: "ranged",
          damage: 1,
          targetX: player.x,
          targetY: player.y,
        };
      } else {
        u.intent = {
          kind: "blocked",
          damage: 0,
          targetX: player.x,
          targetY: player.y,
          blockerX: los.blocker?.x,
          blockerY: los.blocker?.y,
        };
      }
      continue;
    }

    const dmg = u.kind === "heavy" ? 2 : 1;
    if (manhattan(u.x, u.y, player.x, player.y) === 1) {
      u.intent = {
        kind: "melee",
        damage: dmg,
        targetX: player.x,
        targetY: player.y,
      };
      continue;
    }

    if (u.rootedTurns > 0) {
      u.intent = { kind: "rooted", damage: 0 };
      continue;
    }

    const nextStep = chooseStepToward(state, u, { x: player.x, y: player.y });
    if (nextStep) {
      const willAttack = manhattan(nextStep.x, nextStep.y, player.x, player.y) === 1;
      u.intent = {
        kind: willAttack ? "melee" : "move",
        damage: willAttack ? dmg : 0,
        moveToX: nextStep.x,
        moveToY: nextStep.y,
        targetX: willAttack ? player.x : undefined,
        targetY: willAttack ? player.y : undefined,
      };
    } else {
      u.intent = { kind: "none", damage: 0 };
    }
  }
}

function resolveCastInternal(state: GameState, element: ElementAction, tx: number, ty: number, events: GameEvent[]): void {
  const player = getPlayer(state);
  if (!player) return;
  const tile = tileAt(state, tx, ty);
  if (!tile) return;

  player.facing = tx >= player.x ? 1 : -1;
  events.push({ type: "cast", element, from: { x: player.x, y: player.y }, to: { x: tx, y: ty } });

  if (element === "flame") {
    if (tile.terrain === "grass") {
      const burned = bfsTerrain(state, { x: tx, y: ty }, "grass", 3);
      if (burned.length > 1) state.combosTriggered += 1;
      for (const pos of burned) {
        const t = tileAt(state, pos.x, pos.y)!;
        setTerrain(t, "scorched", "burn", events);
        const u = unitAt(state, pos.x, pos.y);
        if (u) {
          if (u.frozen) {
            u.frozen = false;
            u.frost = 0;
            events.push({ type: "status", unitId: u.id, pos: { x: u.x, y: u.y }, status: "unfreeze" });
          }
          applyDamage(state, u, 2, "fire", events);
        }
      }
    } else if (tile.terrain === "vines") {
      const burstTiles = bfsTerrain(state, { x: tx, y: ty }, "vines", 2);
      const burstKeys = new Set(burstTiles.map((p) => `${p.x},${p.y}`));
      state.combosTriggered += 1;
      for (const pos of burstTiles) {
        const t = tileAt(state, pos.x, pos.y)!;
        setTerrain(t, "scorched", "burst", events);
      }
      // First apply 3 burst damage to units standing on detonated vines.
      const unitsOnBurst = state.units.filter((u) => u.hp > 0 && burstKeys.has(`${u.x},${u.y}`));
      for (const u of unitsOnBurst) {
        if (u.frozen) {
          u.frozen = false;
          u.frost = 0;
          events.push({ type: "status", unitId: u.id, pos: { x: u.x, y: u.y }, status: "unfreeze" });
        }
        applyDamage(state, u, 3, "burst", events);
      }
      // Then push surviving neighbors orthogonally adjacent to any detonated vine away from burst center.
      const toPush = state.units.filter((u) => {
        if (u.hp <= 0 || u.kind === "player") return false;
        if (burstKeys.has(`${u.x},${u.y}`)) return false;
        return ORTHO_DIRS.some((d) => burstKeys.has(`${u.x + d.x},${u.y + d.y}`));
      });
      for (const u of toPush) {
        const dir = dominantCardinalDir({ x: tx, y: ty }, { x: u.x, y: u.y });
        applyKnockback(state, u, dir, "burst", events);
      }
    } else if (tile.terrain === "river") {
      const steamTiles = bfsTerrain(state, { x: tx, y: ty }, "river", 1);
      state.combosTriggered += 1;
      for (const pos of steamTiles) {
        const t = tileAt(state, pos.x, pos.y)!;
        setTerrain(t, "steam", "steam", events, 2);
        const u = unitAt(state, pos.x, pos.y);
        if (u && u.kind !== "player") {
          applyDamage(state, u, 1, "steam", events);
        }
      }
    } else if (tile.terrain === "ice") {
      setTerrain(tile, "river", "melt", events);
      const u = unitAt(state, tx, ty);
      if (u && u.kind !== "player") {
        state.combosTriggered += 1;
        u.frozen = false;
        u.frost = 0;
        u.rootedTurns = Math.max(u.rootedTurns, 1);
        applyDamage(state, u, 2, "splash", events);
      }
    } else {
      const u = unitAt(state, tx, ty);
      if (tile.terrain === "plains") {
        setTerrain(tile, "scorched", "burn", events);
      }
      if (u) {
        if (u.frozen) {
          // Thermal shatter bonus when striking a frozen foe with flame.
          state.combosTriggered += 1;
          u.frozen = false;
          u.frost = 0;
          events.push({ type: "status", unitId: u.id, pos: { x: u.x, y: u.y }, status: "unfreeze" });
          applyDamage(state, u, 2, "shatter", events);
          if (u.hp > 0) {
            const dir = dominantCardinalDir({ x: player.x, y: player.y }, { x: u.x, y: u.y });
            applyKnockback(state, u, dir, "shatter", events);
          }
        } else {
          applyDamage(state, u, 1, "fire", events);
        }
      }
    }
    return;
  }

  if (element === "frost") {
    if (tile.terrain === "river") {
      const freezeTiles = bfsTerrain(state, { x: tx, y: ty }, "river", 1);
      for (const pos of freezeTiles) {
        const t = tileAt(state, pos.x, pos.y)!;
        setTerrain(t, "ice", "freeze", events);
        const u = unitAt(state, pos.x, pos.y);
        if (u && u.kind !== "player") {
          u.frost = 2;
          u.frozen = true;
          events.push({ type: "status", unitId: u.id, pos: { x: u.x, y: u.y }, status: "freeze" });
        }
      }
      return;
    }

    if (tile.terrain === "steam") {
      setTerrain(tile, "ice", "freeze", events);
      const u = unitAt(state, tx, ty);
      if (u && u.kind !== "player") {
        u.frost = 2;
        u.frozen = true;
        events.push({ type: "status", unitId: u.id, pos: { x: u.x, y: u.y }, status: "freeze" });
      }
      return;
    }

    if (tile.terrain === "scorched") {
      setTerrain(tile, "plains", "cool", events);
    }

    const u = unitAt(state, tx, ty);
    if (!u || u.kind === "player") return;

    if (u.frozen) {
      // Shatter frozen enemy and launch them away from the caster.
      state.combosTriggered += 1;
      u.frozen = false;
      u.frost = 0;
      events.push({ type: "status", unitId: u.id, pos: { x: u.x, y: u.y }, status: "unfreeze" });
      applyDamage(state, u, 2, "shatter", events);
      if (u.hp > 0) {
        const dir = dominantCardinalDir({ x: player.x, y: player.y }, { x: u.x, y: u.y });
        applyKnockback(state, u, dir, "shatter", events);
      }
    } else if (tile.terrain === "ice" || u.frost >= 1) {
      u.frost = 2;
      u.frozen = true;
      events.push({ type: "status", unitId: u.id, pos: { x: u.x, y: u.y }, status: "freeze" });
    } else {
      u.frost = 1;
      events.push({ type: "status", unitId: u.id, pos: { x: u.x, y: u.y }, status: "chill" });
    }
    return;
  }

  if (element === "wall") {
    setTerrain(tile, "wall", "wall", events);
    return;
  }

  if (element === "vine") {
    const spots: Pos[] = [{ x: tx, y: ty }, ...ORTHO_DIRS.map((d) => ({ x: tx + d.x, y: ty + d.y }))];
    for (const pos of spots) {
      const t = tileAt(state, pos.x, pos.y);
      if (!t || t.terrain === "wall" || t.terrain === "void" || t.terrain === "river") continue;
      setTerrain(t, "vines", "vine", events);
      const u = unitAt(state, pos.x, pos.y);
      if (u && u.kind !== "player") {
        u.rootedTurns = Math.max(u.rootedTurns, 2);
        events.push({ type: "status", unitId: u.id, pos: { x: u.x, y: u.y }, status: "root" });
      }
    }
  }
}

export function stepPlayer(state: GameState, x: number, y: number): GameState {
  if (!canStepTo(state, x, y)) return state;
  const next = cloneState(state);
  const player = getPlayer(next)!;
  const from: Pos = { x: player.x, y: player.y };
  player.facing = x >= player.x ? 1 : -1;
  player.x = x;
  player.y = y;
  next.actionsLeft -= 1;
  next.lastEvents.push({ type: "move", unitId: player.id, from, to: { x, y } });

  checkWinOrLoss(next);
  if (next.phase === "player" && next.actionsLeft <= 0) {
    runEnemyTurnInPlace(next);
  } else {
    recomputeIntents(next);
  }
  return next;
}

export function castElement(state: GameState, element: ElementAction, x: number, y: number): GameState {
  if (!canCastAt(state, element, x, y)) return state;
  const next = cloneState(state);
  resolveCastInternal(next, element, x, y, next.lastEvents);
  next.actionsLeft -= 1;

  checkWinOrLoss(next);
  if (next.phase === "player" && next.actionsLeft <= 0) {
    runEnemyTurnInPlace(next);
  } else {
    recomputeIntents(next);
  }
  return next;
}

export function endPlayerTurn(state: GameState): GameState {
  if (state.phase !== "player") return state;
  const next = cloneState(state);
  runEnemyTurnInPlace(next);
  return next;
}

function runEnemyTurnInPlace(state: GameState): void {
  const events = state.lastEvents;
  state.phase = "enemy";
  events.push({ type: "turn", phase: "enemy", turn: state.turn });

  const enemies = getEnemies(state);
  for (const enemy of enemies) {
    if (enemy.hp <= 0) continue;
    const player = getPlayer(state);
    if (!player) break;

    enemy.facing = player.x >= enemy.x ? 1 : -1;

    if (enemy.frozen) {
      // Thaw after skipping one turn.
      enemy.frozen = false;
      enemy.frost = 0;
      events.push({ type: "status", unitId: enemy.id, pos: { x: enemy.x, y: enemy.y }, status: "unfreeze" });
      continue;
    }

    if (enemy.kind === "archer") {
      const los = checkLineOfSight(state, { x: enemy.x, y: enemy.y }, { x: player.x, y: player.y });
      if (los.clear) {
        events.push({
          type: "attack",
          unitId: enemy.id,
          from: { x: enemy.x, y: enemy.y },
          to: { x: player.x, y: player.y },
          ranged: true,
          damage: 1,
        });
        applyDamage(state, player, 1, "enemy", events);
      } else if (los.blocker && los.blockerTerrain) {
        events.push({
          type: "blocked",
          unitId: enemy.id,
          from: { x: enemy.x, y: enemy.y },
          blocker: los.blocker,
          terrain: los.blockerTerrain,
        });
      }
      if (enemy.rootedTurns > 0) enemy.rootedTurns -= 1;
      continue;
    }

    const dmg = enemy.kind === "heavy" ? 2 : 1;
    if (manhattan(enemy.x, enemy.y, player.x, player.y) === 1) {
      events.push({
        type: "attack",
        unitId: enemy.id,
        from: { x: enemy.x, y: enemy.y },
        to: { x: player.x, y: player.y },
        ranged: false,
        damage: dmg,
      });
      applyDamage(state, player, dmg, "enemy", events);
      if (enemy.rootedTurns > 0) enemy.rootedTurns -= 1;
      continue;
    }

    if (enemy.rootedTurns > 0) {
      enemy.rootedTurns -= 1;
      continue;
    }

    const nextStep = chooseStepToward(state, enemy, { x: player.x, y: player.y });
    if (nextStep) {
      const from: Pos = { x: enemy.x, y: enemy.y };
      enemy.x = nextStep.x;
      enemy.y = nextStep.y;
      events.push({ type: "move", unitId: enemy.id, from, to: nextStep });
      if (manhattan(enemy.x, enemy.y, player.x, player.y) === 1) {
        events.push({
          type: "attack",
          unitId: enemy.id,
          from: { x: enemy.x, y: enemy.y },
          to: { x: player.x, y: player.y },
          ranged: false,
          damage: dmg,
        });
        applyDamage(state, player, dmg, "enemy", events);
      }
    }
  }

  // Decay steam clouds back into river after enemy phase.
  for (const tile of state.tiles) {
    if (tile.terrain === "steam") {
      tile.steamTurns -= 1;
      if (tile.steamTurns <= 0) {
        setTerrain(tile, "river", "fade", events);
      }
    }
  }

  checkWinOrLoss(state);
  if (!getPlayer(state) || getEnemies(state).length === 0) {
    return;
  }

  if (state.turn >= state.turnBudget) {
    state.phase = "defeat";
    return;
  }

  state.turn += 1;
  state.actionsLeft = state.maxActions;
  state.killsThisTurn = 0;
  state.phase = "player";
  events.push({ type: "turn", phase: "player", turn: state.turn });
  recomputeIntents(state);
}

// Dry-run exact engine logic so UI previews always match execution 100%.
export function previewAction(state: GameState, element: ElementAction, tx: number, ty: number): ActionPreview {
  const empty: ActionPreview = {
    valid: false,
    element,
    target: { x: tx, y: ty },
    affectedTiles: [],
    unitImpacts: [],
    knockbacks: [],
    blockedArchers: [],
    selfDamage: 0,
  };
  if (!canCastAt(state, element, tx, ty)) return empty;

  const sim = cloneState(state);
  const events: GameEvent[] = [];
  resolveCastInternal(sim, element, tx, ty, events);
  recomputeIntents(sim);

  const affectedTiles: ActionPreview["affectedTiles"] = [];
  const seenTiles = new Set<string>();
  const addAffected = (
    pos: Pos,
    terrain: Terrain,
    role: ActionPreview["affectedTiles"][number]["role"],
  ) => {
    const key = `${pos.x},${pos.y}`;
    if (seenTiles.has(key)) return;
    seenTiles.add(key);
    affectedTiles.push({ pos, terrain, role });
  };

  for (const ev of events) {
    if (ev.type === "terrain") {
      const role =
        ev.reason === "wall"
          ? "wall"
          : ev.reason === "vine"
            ? "vine"
            : ev.reason === "steam"
              ? "steam"
              : ev.reason === "freeze"
                ? "ice"
                : ev.reason === "melt"
                  ? "melt"
                  : ev.pos.x === tx && ev.pos.y === ty
                    ? "primary"
                    : "chain";
      addAffected(ev.pos, ev.to, role);
    }
  }
  const primaryTile = tileAt(sim, tx, ty);
  if (primaryTile) addAffected({ x: tx, y: ty }, primaryTile.terrain, "primary");

  const impactByUnit = new Map<string, PreviewUnitImpact>();
  const ensureImpact = (unitId: string, pos: Pos): PreviewUnitImpact => {
    let entry = impactByUnit.get(unitId);
    if (!entry) {
      entry = {
        unitId,
        pos,
        damage: 0,
        ko: false,
        freeze: false,
        chill: false,
        root: false,
        shatter: false,
      };
      impactByUnit.set(unitId, entry);
    }
    return entry;
  };

  const knockbacks: PreviewKnockback[] = [];
  let selfDamage = 0;

  for (const ev of events) {
    if (ev.type === "damage") {
      const orig = state.units.find((u) => u.id === ev.unitId);
      const pos = orig ? { x: orig.x, y: orig.y } : ev.pos;
      const entry = ensureImpact(ev.unitId, pos);
      entry.damage += ev.amount;
      if (ev.source === "shatter") entry.shatter = true;
      if (orig?.kind === "player") selfDamage += ev.amount;
    } else if (ev.type === "ko") {
      const orig = state.units.find((u) => u.id === ev.unitId);
      const pos = orig ? { x: orig.x, y: orig.y } : ev.pos;
      const entry = ensureImpact(ev.unitId, pos);
      entry.ko = true;
    } else if (ev.type === "status") {
      const orig = state.units.find((u) => u.id === ev.unitId);
      const pos = orig ? { x: orig.x, y: orig.y } : ev.pos;
      const entry = ensureImpact(ev.unitId, pos);
      if (ev.status === "freeze") entry.freeze = true;
      if (ev.status === "chill") entry.chill = true;
      if (ev.status === "root") entry.root = true;
    } else if (ev.type === "push") {
      knockbacks.push({
        unitId: ev.unitId,
        from: ev.from,
        to: ev.to,
        slammed: Boolean(ev.slammed),
        voidKo: Boolean(ev.voidKo),
        splashed: Boolean(ev.splashed),
        fell: Boolean(ev.fell),
      });
    }
  }

  const blockedArchers: ActionPreview["blockedArchers"] = [];
  for (const simUnit of sim.units) {
    if (simUnit.kind !== "archer" || simUnit.hp <= 0) continue;
    const orig = state.units.find((u) => u.id === simUnit.id);
    if (orig && orig.intent.kind === "ranged" && simUnit.intent.kind === "blocked" && simUnit.intent.blockerX !== undefined && simUnit.intent.blockerY !== undefined) {
      blockedArchers.push({
        unitId: simUnit.id,
        from: { x: simUnit.x, y: simUnit.y },
        blocker: { x: simUnit.intent.blockerX, y: simUnit.intent.blockerY },
      });
    }
  }

  return {
    valid: true,
    element,
    target: { x: tx, y: ty },
    affectedTiles,
    unitImpacts: [...impactByUnit.values()],
    knockbacks,
    blockedArchers,
    selfDamage,
  };
}

export function applyCommand(state: GameState, cmd: { type: "cast"; element: ElementAction; x: number; y: number } | { type: "step"; x: number; y: number } | { type: "endTurn" }): GameState {
  if (cmd.type === "cast") return castElement(state, cmd.element, cmd.x, cmd.y);
  if (cmd.type === "step") return stepPlayer(state, cmd.x, cmd.y);
  return endPlayerTurn(state);
}
