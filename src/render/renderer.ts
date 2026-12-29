import {
  getPlayer,
  listValidCastTargets,
  listValidStepTargets,
  previewAction,
  tileAt,
} from "../engine/index.ts";
import type {
  ActionPreview,
  ElementAction,
  GameEvent,
  GameState,
  Pos,
  Terrain,
  Tile,
} from "../engine/index.ts";
import type { Messages } from "../i18n/messages.ts";
import { drawStickman } from "./stickman.ts";

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  life: number;
  maxLife: number;
  color: string;
  gravity: number;
  shape: "circle" | "shard" | "ring";
}

interface FloatingPopup {
  x: number;
  y: number;
  vy: number;
  text: string;
  color: string;
  life: number;
  maxLife: number;
  scale: number;
}

interface ProjectileArc {
  fromX: number;
  fromY: number;
  toX: number;
  toY: number;
  color: string;
  progress: number;
  duration: number;
}

interface UnitAnim {
  offsetX: number;
  offsetY: number;
  hitFlash: number;
}

export interface BoardMetrics {
  tileW: number;
  tileH: number;
  originX: number;
  originY: number;
  scale: number;
}

const ELEMENT_COLORS: Record<ElementAction, string> = {
  flame: "#fb923c",
  frost: "#38bdf8",
  wall: "#cbd5e1",
  vine: "#4ade80",
};

const TERRAIN_PALETTE: Record<Terrain, { top: string; topHi: string; skirt: string; stroke: string }> = {
  plains: { top: "#334155", topHi: "#475569", skirt: "#1e293b", stroke: "#0f172a" },
  grass: { top: "#15803d", topHi: "#22c55e", skirt: "#14532d", stroke: "#052e16" },
  river: { top: "#0369a1", topHi: "#0ea5e9", skirt: "#0c4a6e", stroke: "#082f49" },
  ice: { top: "#7dd3fc", topHi: "#e0f2fe", skirt: "#0284c7", stroke: "#0c4a6e" },
  scorched: { top: "#431407", topHi: "#7c2d12", skirt: "#1c1917", stroke: "#0c0a09" },
  steam: { top: "#475569", topHi: "#94a3b8", skirt: "#1e293b", stroke: "#0f172a" },
  wall: { top: "#64748b", topHi: "#94a3b8", skirt: "#334155", stroke: "#0f172a" },
  vines: { top: "#166534", topHi: "#4ade80", skirt: "#052e16", stroke: "#022c22" },
  void: { top: "#05070e", topHi: "#0f172a", skirt: "#020617", stroke: "#1e1b4b" },
};

// Lightweight visual-only PRNG for decorative particles.
class FxRng {
  private s = 0x51a7c3;
  next(): number {
    this.s = (Math.imul(this.s, 1664525) + 1013904223) >>> 0;
    return this.s / 4294967296;
  }
  range(min: number, max: number): number {
    return min + this.next() * (max - min);
  }
}

export class BoardRenderer {
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private width = 800;
  private height = 600;
  private dpr = 1;
  private time = 0;
  private shakeMag = 0;
  private hitStop = 0;
  private metrics: BoardMetrics = { tileW: 80, tileH: 64, originX: 0, originY: 0, scale: 1 };

  private particles: Particle[] = [];
  private popups: FloatingPopup[] = [];
  private arcs: ProjectileArc[] = [];
  private unitAnims = new Map<string, UnitAnim>();
  private fxRng = new FxRng();

  // Cached board background stars / motes.
  private motes: { x: number; y: number; r: number; speed: number; alpha: number }[] = [];

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("Could not initialize 2D canvas context");
    this.ctx = ctx;

    for (let i = 0; i < 36; i += 1) {
      this.motes.push({
        x: this.fxRng.next(),
        y: this.fxRng.next(),
        r: this.fxRng.range(1.1, 2.8),
        speed: this.fxRng.range(0.008, 0.024),
        alpha: this.fxRng.range(0.14, 0.42),
      });
    }
    this.resize();
  }

  public resize(): void {
    const rect = this.canvas.parentElement?.getBoundingClientRect();
    const w = Math.max(300, Math.round(rect?.width ?? window.innerWidth));
    const h = Math.max(300, Math.round(rect?.height ?? window.innerHeight));
    this.dpr = Math.min(2.5, window.devicePixelRatio || 1);
    this.width = w;
    this.height = h;
    this.canvas.width = Math.round(w * this.dpr);
    this.canvas.height = Math.round(h * this.dpr);
  }

  private computeMetrics(state: GameState): BoardMetrics {
    const isNarrow = this.width < 640;
    const padX = isNarrow ? 20 : 64;
    const padTop = isNarrow ? 104 : 96;
    const padBottom = isNarrow ? 148 : 132;
    const availW = Math.max(220, this.width - padX * 2);
    const availH = Math.max(180, this.height - padTop - padBottom);

    const tileAspect = 0.84;
    const maxTileWByWidth = availW / state.cols;
    const maxTileWByHeight = availH / (state.rows * tileAspect + 0.55);
    const tileW = Math.max(38, Math.min(108, Math.floor(Math.min(maxTileWByWidth, maxTileWByHeight))));
    const tileH = Math.round(tileW * tileAspect);
    const boardW = tileW * state.cols;
    const boardH = tileH * state.rows;
    const originX = Math.round((this.width - boardW) / 2);
    const originY = Math.round(padTop + (availH - boardH) / 2);
    const scale = tileW / 86;

    this.metrics = { tileW, tileH, originX, originY, scale };
    return this.metrics;
  }

  public reset(): void {
    this.particles = [];
    this.popups = [];
    this.arcs = [];
    this.unitAnims.clear();
    this.shakeMag = 0;
    this.hitStop = 0;
  }

  public screenToTile(clientX: number, clientY: number, state: GameState): Pos | null {
    const rect = this.canvas.getBoundingClientRect();
    const x = clientX - rect.left;
    const y = clientY - rect.top;
    const { originX, originY, tileW, tileH, scale } = this.metrics;
    const gx = Math.floor((x - originX) / tileW);
    if (gx < 0 || gx >= state.cols) return null;

    // Check tiles front-to-back accounting for elevation lift.
    for (let gy = state.rows - 1; gy >= 0; gy -= 1) {
      const t = tileAt(state, gx, gy);
      const lift = (t?.elevation ?? 0) * 10 * scale;
      const top = originY + gy * tileH - lift;
      const bottom = originY + (gy + 1) * tileH - lift;
      if (y >= top && y < bottom) {
        return { x: gx, y: gy };
      }
    }

    const fallbackY = Math.floor((y - originY) / tileH);
    if (fallbackY < 0 || fallbackY >= state.rows) return null;
    return { x: gx, y: fallbackY };
  }

  private tileCenter(state: GameState, pos: Pos): { cx: number; cy: number } {
    const { originX, originY, tileW, tileH, scale } = this.metrics;
    const elev = tileAt(state, pos.x, pos.y)?.elevation ?? 0;
    return {
      cx: originX + (pos.x + 0.5) * tileW,
      cy: originY + (pos.y + 0.5) * tileH - elev * 10 * scale,
    };
  }

  public ingestEvents(events: readonly GameEvent[], state: GameState, msgs: Messages): void {
    const { scale } = this.metrics;
    for (const ev of events) {
      if (ev.type === "cast") {
        const from = this.tileCenter(state, ev.from);
        const to = this.tileCenter(state, ev.to);
        this.arcs.push({
          fromX: from.cx,
          fromY: from.cy - 24 * scale,
          toX: to.cx,
          toY: to.cy - 10 * scale,
          color: ELEMENT_COLORS[ev.element],
          progress: 0,
          duration: 0.22,
        });
        this.spawnBurst(to.cx, to.cy, ELEMENT_COLORS[ev.element], 8, 95 * scale);
      } else if (ev.type === "terrain") {
        const c = this.tileCenter(state, ev.pos);
        if (ev.reason === "burn") {
          this.spawnBurst(c.cx, c.cy, "#fb923c", 11, 120 * scale);
          this.spawnBurst(c.cx, c.cy, "#fde047", 5, 85 * scale);
          this.shakeMag = Math.max(this.shakeMag, 4.5);
        } else if (ev.reason === "burst") {
          this.spawnBurst(c.cx, c.cy, "#fb923c", 16, 175 * scale);
          this.spawnBurst(c.cx, c.cy, "#4ade80", 12, 150 * scale);
          this.spawnRing(c.cx, c.cy, "#fb923c", 42 * scale);
          this.shakeMag = Math.max(this.shakeMag, 9.5);
          this.hitStop = Math.max(this.hitStop, 0.055);
          this.pushPopup(c.cx, c.cy - 34 * scale, msgs.popups.burst, "#fde047", 1.15);
        } else if (ev.reason === "steam") {
          this.spawnBurst(c.cx, c.cy, "#e2e8f0", 10, 65 * scale);
          this.pushPopup(c.cx, c.cy - 22 * scale, msgs.popups.steam, "#e2e8f0", 0.9);
        } else if (ev.reason === "melt") {
          this.spawnBurst(c.cx, c.cy, "#38bdf8", 12, 125 * scale);
          this.pushPopup(c.cx, c.cy - 24 * scale, msgs.popups.melt, "#7dd3fc", 0.95);
        } else if (ev.reason === "freeze") {
          this.spawnBurst(c.cx, c.cy, "#bae6fd", 10, 95 * scale, "shard");
        } else if (ev.reason === "wall") {
          this.spawnBurst(c.cx, c.cy, "#94a3b8", 12, 100 * scale, "shard");
          this.shakeMag = Math.max(this.shakeMag, 4);
        } else if (ev.reason === "vine") {
          this.spawnBurst(c.cx, c.cy, "#4ade80", 7, 70 * scale);
        }
      } else if (ev.type === "status") {
        const c = this.tileCenter(state, ev.pos);
        if (ev.status === "freeze") {
          this.spawnRing(c.cx, c.cy, "#7dd3fc", 34 * scale);
          this.pushPopup(c.cx, c.cy - 44 * scale, msgs.popups.freeze, "#bae6fd", 1.05);
        } else if (ev.status === "chill") {
          this.pushPopup(c.cx, c.cy - 36 * scale, msgs.popups.chill, "#7dd3fc", 0.85);
        } else if (ev.status === "root") {
          this.pushPopup(c.cx, c.cy - 36 * scale, msgs.popups.root, "#4ade80", 0.85);
        }
      } else if (ev.type === "damage") {
        const c = this.tileCenter(state, ev.pos);
        const color =
          ev.source === "fire" || ev.source === "burst"
            ? "#fb923c"
            : ev.source === "shatter"
              ? "#7dd3fc"
              : ev.source === "slam"
                ? "#facc15"
                : ev.source === "void"
                  ? "#c084fc"
                  : "#fb7185";
        this.pushPopup(c.cx, c.cy - 28 * scale, `-${ev.amount}`, color, ev.amount >= 3 ? 1.2 : 1);
        const anim = this.ensureUnitAnim(ev.unitId);
        anim.hitFlash = 0.22;
        this.spawnBurst(c.cx, c.cy - 10 * scale, color, 8, 120 * scale);
        if (ev.source === "slam") {
          this.shakeMag = Math.max(this.shakeMag, 8.5);
          this.hitStop = Math.max(this.hitStop, 0.045);
          this.pushPopup(c.cx, c.cy - 48 * scale, msgs.popups.slam, "#fde047", 1.05);
        }
        if (ev.source === "shatter") {
          this.spawnBurst(c.cx, c.cy - 14 * scale, "#bae6fd", 14, 170 * scale, "shard");
          this.shakeMag = Math.max(this.shakeMag, 7);
          this.hitStop = Math.max(this.hitStop, 0.04);
          this.pushPopup(c.cx, c.cy - 48 * scale, msgs.popups.shatter, "#bae6fd", 1.05);
        }
      } else if (ev.type === "push") {
        const from = this.tileCenter(state, ev.from);
        const to = this.tileCenter(state, ev.to);
        const anim = this.ensureUnitAnim(ev.unitId);
        anim.offsetX += from.cx - to.cx;
        anim.offsetY += from.cy - to.cy;
        if (ev.voidKo) {
          this.spawnRing(to.cx, to.cy, "#c084fc", 46 * scale);
          this.spawnBurst(to.cx, to.cy, "#a855f7", 18, 165 * scale);
          this.shakeMag = Math.max(this.shakeMag, 10);
          this.hitStop = Math.max(this.hitStop, 0.06);
        }
      } else if (ev.type === "move") {
        const from = this.tileCenter(state, ev.from);
        const to = this.tileCenter(state, ev.to);
        const anim = this.ensureUnitAnim(ev.unitId);
        anim.offsetX += from.cx - to.cx;
        anim.offsetY += from.cy - to.cy;
      } else if (ev.type === "ko") {
        const c = this.tileCenter(state, ev.pos);
        this.pushPopup(c.cx, c.cy - 54 * scale, msgs.popups.ko, "#fef08a", 1.25);
        this.spawnBurst(c.cx, c.cy - 10 * scale, ev.cause === "void" ? "#c084fc" : "#fef08a", 16, 170 * scale);
        this.shakeMag = Math.max(this.shakeMag, 7.5);
      } else if (ev.type === "attack") {
        const from = this.tileCenter(state, ev.from);
        const to = this.tileCenter(state, ev.to);
        if (ev.ranged) {
          this.arcs.push({
            fromX: from.cx,
            fromY: from.cy - 22 * scale,
            toX: to.cx,
            toY: to.cy - 18 * scale,
            color: "#e879f9",
            progress: 0,
            duration: 0.2,
          });
        } else {
          const anim = this.ensureUnitAnim(ev.unitId);
          anim.offsetX += (to.cx - from.cx) * 0.45;
          anim.offsetY += (to.cy - from.cy) * 0.45;
        }
        this.shakeMag = Math.max(this.shakeMag, 6);
      } else if (ev.type === "blocked") {
        const c = this.tileCenter(state, ev.blocker);
        this.spawnBurst(c.cx, c.cy - 16 * scale, "#e2e8f0", 8, 95 * scale);
        this.pushPopup(c.cx, c.cy - 40 * scale, msgs.popups.blocked, "#e2e8f0", 0.92);
      }
    }
  }

  private ensureUnitAnim(id: string): UnitAnim {
    let a = this.unitAnims.get(id);
    if (!a) {
      a = { offsetX: 0, offsetY: 0, hitFlash: 0 };
      this.unitAnims.set(id, a);
    }
    return a;
  }

  private spawnBurst(
    x: number,
    y: number,
    color: string,
    count: number,
    speed: number,
    shape: "circle" | "shard" = "circle",
  ): void {
    for (let i = 0; i < count; i += 1) {
      const ang = this.fxRng.range(0, Math.PI * 2);
      const spd = this.fxRng.range(speed * 0.35, speed);
      this.particles.push({
        x,
        y,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd - 30,
        size: this.fxRng.range(2.8, 6.2),
        life: 0,
        maxLife: this.fxRng.range(0.28, 0.58),
        color,
        gravity: shape === "shard" ? 360 : 190,
        shape,
      });
    }
  }

  private spawnRing(x: number, y: number, color: string, radius: number): void {
    this.particles.push({
      x,
      y,
      vx: 0,
      vy: 0,
      size: radius,
      life: 0,
      maxLife: 0.34,
      color,
      gravity: 0,
      shape: "ring",
    });
  }

  private pushPopup(x: number, y: number, text: string, color: string, scale = 1): void {
    this.popups.push({
      x,
      y,
      vy: -48,
      text,
      color,
      life: 0,
      maxLife: 0.88,
      scale,
    });
  }

  public tick(dt: number): void {
    const clamped = Math.min(0.05, Math.max(0, dt));
    if (this.hitStop > 0) {
      this.hitStop = Math.max(0, this.hitStop - clamped);
      this.shakeMag = Math.max(0, this.shakeMag - clamped * 24);
      return;
    }

    this.time += clamped;
    this.shakeMag = Math.max(0, this.shakeMag - clamped * 34);

    for (let i = this.particles.length - 1; i >= 0; i -= 1) {
      const p = this.particles[i];
      p.life += clamped;
      if (p.life >= p.maxLife) {
        this.particles.splice(i, 1);
        continue;
      }
      p.x += p.vx * clamped;
      p.y += p.vy * clamped;
      p.vy += p.gravity * clamped;
    }

    for (let i = this.popups.length - 1; i >= 0; i -= 1) {
      const pop = this.popups[i];
      pop.life += clamped;
      if (pop.life >= pop.maxLife) {
        this.popups.splice(i, 1);
        continue;
      }
      pop.y += pop.vy * clamped;
      pop.vy *= Math.pow(0.25, clamped);
    }

    for (let i = this.arcs.length - 1; i >= 0; i -= 1) {
      const arc = this.arcs[i];
      arc.progress += clamped / arc.duration;
      if (arc.progress >= 1) {
        this.arcs.splice(i, 1);
      }
    }

    for (const anim of this.unitAnims.values()) {
      const decay = Math.pow(0.001, clamped);
      anim.offsetX *= decay;
      anim.offsetY *= decay;
      if (Math.abs(anim.offsetX) < 0.2) anim.offsetX = 0;
      if (Math.abs(anim.offsetY) < 0.2) anim.offsetY = 0;
      anim.hitFlash = Math.max(0, anim.hitFlash - clamped);
    }
  }

  public render(
    state: GameState,
    selectedElement: ElementAction | null,
    hoverTile: Pos | null,
    msgs: Messages,
  ): void {
    const ctx = this.ctx;
    const m = this.computeMetrics(state);

    ctx.save();
    ctx.scale(this.dpr, this.dpr);

    // Rich dark slate backdrop with radial tactical spotlight.
    const bgGrad = ctx.createRadialGradient(
      this.width * 0.5,
      this.height * 0.44,
      m.tileW * 0.8,
      this.width * 0.5,
      this.height * 0.5,
      Math.max(this.width, this.height) * 0.72,
    );
    bgGrad.addColorStop(0, "#172542");
    bgGrad.addColorStop(0.55, "#0d1528");
    bgGrad.addColorStop(1, "#070b14");
    ctx.fillStyle = bgGrad;
    ctx.fillRect(0, 0, this.width, this.height);

    // Ambient floating dust motes.
    for (const mote of this.motes) {
      const my = ((mote.y - this.time * mote.speed) % 1 + 1) % 1;
      ctx.fillStyle = `rgba(148, 163, 184, ${mote.alpha})`;
      ctx.beginPath();
      ctx.arc(mote.x * this.width, my * this.height, mote.r, 0, Math.PI * 2);
      ctx.fill();
    }

    // Apply micro screen shake.
    if (this.shakeMag > 0.2) {
      const sx = Math.sin(this.time * 95) * this.shakeMag;
      const sy = Math.cos(this.time * 112) * this.shakeMag * 0.8;
      ctx.translate(sx, sy);
    }

    // Floating board drop shadow.
    const boardW = m.tileW * state.cols;
    const boardH = m.tileH * state.rows;
    ctx.fillStyle = "rgba(2, 6, 23, 0.62)";
    ctx.beginPath();
    ctx.roundRect(m.originX - 8, m.originY + 14 * m.scale, boardW + 16, boardH + 22 * m.scale, 18 * m.scale);
    ctx.fill();

    // Valid target & hover preview calculation.
    const validSet = new Set<string>();
    const stepSet = new Set<string>();
    if (state.phase === "player") {
      if (selectedElement) {
        for (const p of listValidCastTargets(state, selectedElement)) validSet.add(`${p.x},${p.y}`);
      }
      for (const p of listValidStepTargets(state)) stepSet.add(`${p.x},${p.y}`);
    }

    let preview: ActionPreview | null = null;
    if (selectedElement && hoverTile && state.phase === "player") {
      const candidate = previewAction(state, selectedElement, hoverTile.x, hoverTile.y);
      if (candidate.valid) preview = candidate;
    }

    const previewTileMap = new Map<string, ActionPreview["affectedTiles"][number]>();
    if (preview) {
      for (const item of preview.affectedTiles) {
        previewTileMap.set(`${item.pos.x},${item.pos.y}`, item);
      }
    }

    const hoverKey = hoverTile ? `${hoverTile.x},${hoverTile.y}` : null;
    const showHoverStep = Boolean(
      state.phase === "player" &&
        hoverTile &&
        hoverKey &&
        !preview &&
        !validSet.has(hoverKey) &&
        stepSet.has(hoverKey),
    );

    // Draw board tiles row by row (painter's order).
    for (let y = 0; y < state.rows; y += 1) {
      for (let x = 0; x < state.cols; x += 1) {
        const tile = tileAt(state, x, y)!;
        const key = `${x},${y}`;
        const isHovered = Boolean(hoverTile && hoverTile.x === x && hoverTile.y === y);
        const isValidCast = validSet.has(key);
        const isValidStep = (!selectedElement && stepSet.has(key)) || (isHovered && showHoverStep);
        const prevInfo = previewTileMap.get(key);
        this.drawTile(ctx, tile, m, isHovered, isValidCast, isValidStep, selectedElement, prevInfo);
      }
    }

    // Draw enemy LOS laser lines behind units for clarity.
    this.drawIntents(ctx, state, m, preview);

    // Draw knockback trajectory arrows from live preview.
    if (preview) {
      this.drawPreviewArrows(ctx, state, preview, m, msgs);
    }

    // Draw units sorted by vertical Y (then player on tie) + foreground wall caps.
    const aliveUnits = state.units
      .filter((u) => u.hp > 0)
      .sort((a, b) => (a.y !== b.y ? a.y - b.y : a.kind === "player" ? 1 : -1));

    for (const unit of aliveUnits) {
      const c = this.tileCenter(state, { x: unit.x, y: unit.y });
      const anim = this.unitAnims.get(unit.id);
      drawStickman({
        ctx,
        unit,
        cx: c.cx + (anim?.offsetX ?? 0),
        footY: c.cy + m.tileH * 0.24 + (anim?.offsetY ?? 0),
        scale: m.scale * 0.96,
        time: this.time,
        selectedElement,
        hitFlash: anim?.hitFlash ?? 0,
      });
    }

    // Draw preview damage/status badges directly over affected units.
    if (preview) {
      this.drawPreviewUnitBadges(ctx, state, preview, m, msgs);
    }

    // Draw subtle tile coordinate guide on hover when moving (either no element selected or step fallback).
    if (showHoverStep && hoverTile) {
      const player = getPlayer(state);
      if (player) {
        const from = this.tileCenter(state, { x: player.x, y: player.y });
        const to = this.tileCenter(state, hoverTile);
        ctx.save();
        ctx.strokeStyle = "#38bdf8";
        ctx.lineWidth = 3 * m.scale;
        ctx.setLineDash([6 * m.scale, 5 * m.scale]);
        ctx.beginPath();
        ctx.moveTo(from.cx, from.cy);
        ctx.lineTo(to.cx, to.cy);
        ctx.stroke();
        ctx.restore();
      }
    }

    // Draw projectile cast arcs.
    for (const arc of this.arcs) {
      const t = Math.min(1, arc.progress);
      const mx = (arc.fromX + arc.toX) / 2;
      const my = Math.min(arc.fromY, arc.toY) - 48 * m.scale;
      const px = (1 - t) * (1 - t) * arc.fromX + 2 * (1 - t) * t * mx + t * t * arc.toX;
      const py = (1 - t) * (1 - t) * arc.fromY + 2 * (1 - t) * t * my + t * t * arc.toY;
      ctx.save();
      ctx.fillStyle = arc.color;
      ctx.shadowColor = arc.color;
      ctx.shadowBlur = 12;
      ctx.beginPath();
      ctx.arc(px, py, 7 * m.scale, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // Draw particles.
    for (const p of this.particles) {
      const frac = p.life / p.maxLife;
      const alpha = Math.max(0, 1 - frac);
      ctx.save();
      ctx.globalAlpha = alpha;
      if (p.shape === "ring") {
        ctx.strokeStyle = p.color;
        ctx.lineWidth = Math.max(1, (1 - frac) * 5 * m.scale);
        ctx.beginPath();
        ctx.ellipse(p.x, p.y, p.size * (0.4 + frac * 1.1), p.size * 0.6 * (0.4 + frac * 1.1), 0, 0, Math.PI * 2);
        ctx.stroke();
      } else if (p.shape === "shard") {
        ctx.fillStyle = p.color;
        ctx.translate(p.x, p.y);
        ctx.rotate(frac * 5);
        ctx.beginPath();
        ctx.moveTo(0, -p.size);
        ctx.lineTo(p.size * 0.65, 0);
        ctx.lineTo(0, p.size);
        ctx.lineTo(-p.size * 0.65, 0);
        ctx.closePath();
        ctx.fill();
      } else {
        ctx.fillStyle = p.color;
        ctx.beginPath();
        ctx.arc(p.x, p.y, Math.max(1, p.size * (1 - frac * 0.45)), 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }

    // Draw floating combo & damage popups.
    for (const pop of this.popups) {
      const frac = pop.life / pop.maxLife;
      const alpha = frac < 0.7 ? 1 : (1 - frac) / 0.3;
      const popScale = (frac < 0.14 ? 0.6 + (frac / 0.14) * 0.55 : 1.0) * pop.scale * m.scale;
      ctx.save();
      ctx.globalAlpha = Math.max(0, alpha);
      ctx.font = `900 ${Math.max(14, Math.round(19 * popScale))}px system-ui, -apple-system, sans-serif`;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.strokeStyle = "#050811";
      ctx.lineWidth = 5 * m.scale;
      ctx.lineJoin = "round";
      ctx.strokeText(pop.text, pop.x, pop.y);
      ctx.fillStyle = pop.color;
      ctx.fillText(pop.text, pop.x, pop.y);
      ctx.restore();
    }

    ctx.restore();
  }

  private drawTile(
    ctx: CanvasRenderingContext2D,
    tile: Tile,
    m: BoardMetrics,
    isHovered: boolean,
    isValidCast: boolean,
    isValidStep: boolean,
    selectedElement: ElementAction | null,
    prevInfo: ActionPreview["affectedTiles"][number] | undefined,
  ): void {
    const gap = Math.max(2, Math.round(3 * m.scale));
    const lift = tile.elevation * 10 * m.scale;
    const x = m.originX + tile.x * m.tileW + gap;
    const y = m.originY + tile.y * m.tileH + gap - lift;
    const w = m.tileW - gap * 2;
    const h = m.tileH - gap * 2;
    const skirtH = Math.round((tile.terrain === "void" ? 10 : 12 + tile.elevation * 10) * m.scale);
    const radius = Math.max(5, Math.round(9 * m.scale));
    const pal = TERRAIN_PALETTE[tile.terrain];

    // Void chasm base.
    if (tile.terrain === "void") {
      ctx.fillStyle = "#03050a";
      ctx.strokeStyle = "#312e81";
      ctx.lineWidth = 2 * m.scale;
      ctx.beginPath();
      ctx.roundRect(x, y + 6 * m.scale, w, h, radius);
      ctx.fill();
      ctx.stroke();

      // Glowing dimensional rift cracks.
      ctx.save();
      ctx.strokeStyle = `rgba(192, 132, 252, ${0.42 + Math.sin(this.time * 3 + tile.x + tile.y) * 0.2})`;
      ctx.lineWidth = 1.8 * m.scale;
      ctx.beginPath();
      ctx.moveTo(x + w * 0.22, y + h * 0.34);
      ctx.lineTo(x + w * 0.48, y + h * 0.56);
      ctx.lineTo(x + w * 0.78, y + h * 0.42);
      ctx.moveTo(x + w * 0.48, y + h * 0.56);
      ctx.lineTo(x + w * 0.58, y + h * 0.8);
      ctx.stroke();
      ctx.restore();
      return;
    }

    // Tile beveled skirt.
    ctx.fillStyle = pal.skirt;
    ctx.strokeStyle = "#050811";
    ctx.lineWidth = 2.4 * m.scale;
    ctx.beginPath();
    ctx.roundRect(x, y + skirtH * 0.65, w, h, radius);
    ctx.fill();
    ctx.stroke();

    // Tile top face gradient.
    const grad = ctx.createLinearGradient(x, y, x, y + h);
    grad.addColorStop(0, pal.topHi);
    grad.addColorStop(1, pal.top);
    ctx.fillStyle = grad;
    ctx.strokeStyle = "#050811";
    ctx.lineWidth = 2.4 * m.scale;
    ctx.beginPath();
    ctx.roundRect(x, y, w, h, radius);
    ctx.fill();
    ctx.stroke();

    // Inner bevel glint.
    ctx.strokeStyle = "rgba(255, 255, 255, 0.14)";
    ctx.lineWidth = 1.4 * m.scale;
    ctx.beginPath();
    ctx.roundRect(x + 2, y + 2, w - 4, h - 4, Math.max(3, radius - 2));
    ctx.stroke();

    // Terrain-specific crisp animated details.
    const cx = x + w / 2;
    const cy = y + h / 2;
    if (tile.terrain === "grass") {
      const sway = Math.sin(this.time * 3.4 + tile.x * 1.1 + tile.y * 0.7) * 3 * m.scale;
      ctx.strokeStyle = "#86efac";
      ctx.lineWidth = 2.2 * m.scale;
      ctx.lineCap = "round";
      for (let i = -1; i <= 1; i += 1) {
        const bx = cx + i * w * 0.22;
        const by = cy + (i === 0 ? -h * 0.08 : h * 0.12);
        ctx.beginPath();
        ctx.moveTo(bx, by + 6 * m.scale);
        ctx.quadraticCurveTo(bx + sway, by, bx + sway * 1.3 + i * 2 * m.scale, by - 7 * m.scale);
        ctx.stroke();
      }
    } else if (tile.terrain === "river") {
      ctx.save();
      ctx.beginPath();
      ctx.roundRect(x + 2, y + 2, w - 4, h - 4, Math.max(3, radius - 2));
      ctx.clip();
      ctx.strokeStyle = "rgba(186, 230, 253, 0.48)";
      ctx.lineWidth = 2 * m.scale;
      const shift = (this.time * 18) % 24;
      for (let i = -1; i <= 2; i += 1) {
        const ry = y + (i * h * 0.34 + shift * m.scale) % (h + 10);
        ctx.beginPath();
        ctx.moveTo(x + w * 0.16, ry);
        ctx.quadraticCurveTo(cx, ry - 4 * m.scale, x + w * 0.84, ry + 1 * m.scale);
        ctx.stroke();
      }
      ctx.restore();
    } else if (tile.terrain === "ice") {
      ctx.fillStyle = "rgba(255, 255, 255, 0.36)";
      ctx.beginPath();
      ctx.moveTo(x + w * 0.18, y + h * 0.28);
      ctx.lineTo(x + w * 0.44, y + h * 0.14);
      ctx.lineTo(x + w * 0.62, y + h * 0.46);
      ctx.lineTo(x + w * 0.32, y + h * 0.62);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = "rgba(224, 242, 254, 0.85)";
      ctx.lineWidth = 1.6 * m.scale;
      ctx.beginPath();
      ctx.moveTo(x + w * 0.66, y + h * 0.22);
      ctx.lineTo(x + w * 0.82, y + h * 0.56);
      ctx.stroke();
    } else if (tile.terrain === "scorched") {
      const ember = 0.55 + Math.sin(this.time * 6 + tile.x * 2.1) * 0.3;
      ctx.strokeStyle = `rgba(251, 146, 60, ${ember})`;
      ctx.lineWidth = 2.1 * m.scale;
      ctx.beginPath();
      ctx.moveTo(x + w * 0.24, y + h * 0.32);
      ctx.lineTo(cx, cy);
      ctx.lineTo(x + w * 0.78, y + h * 0.64);
      ctx.moveTo(cx, cy);
      ctx.lineTo(x + w * 0.65, y + h * 0.22);
      ctx.stroke();
    } else if (tile.terrain === "steam") {
      for (let i = 0; i < 3; i += 1) {
        const ox = Math.sin(this.time * 2.1 + i * 2 + tile.y) * 6 * m.scale;
        const oy = Math.cos(this.time * 1.8 + i * 1.7 + tile.x) * 4 * m.scale;
        ctx.fillStyle = "rgba(226, 232, 240, 0.42)";
        ctx.beginPath();
        ctx.arc(cx + (i - 1) * 14 * m.scale + ox, cy + oy - 8 * m.scale, 15 * m.scale, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.strokeStyle = "#cbd5e1";
      ctx.lineWidth = 1.6 * m.scale;
      ctx.setLineDash([4 * m.scale, 4 * m.scale]);
      ctx.beginPath();
      ctx.roundRect(x + 6, y + 6, w - 12, h - 12, 6 * m.scale);
      ctx.stroke();
      ctx.setLineDash([]);
    } else if (tile.terrain === "vines") {
      const pulse = 0.72 + Math.sin(this.time * 4.5 + tile.x) * 0.22;
      ctx.strokeStyle = "#4ade80";
      ctx.lineWidth = 2.8 * m.scale;
      ctx.beginPath();
      ctx.moveTo(x + w * 0.14, y + h * 0.72);
      ctx.bezierCurveTo(x + w * 0.35, y + h * 0.14, x + w * 0.65, y + h * 0.88, x + w * 0.86, y + h * 0.28);
      ctx.stroke();
      ctx.fillStyle = `rgba(190, 242, 100, ${pulse})`;
      ctx.beginPath();
      ctx.arc(x + w * 0.34, y + h * 0.42, 3.6 * m.scale, 0, Math.PI * 2);
      ctx.arc(x + w * 0.68, y + h * 0.56, 3.6 * m.scale, 0, Math.PI * 2);
      ctx.fill();
    } else if (tile.terrain === "wall") {
      const wallH = 22 * m.scale;
      const wy = y - wallH;
      // Front face.
      ctx.fillStyle = "#475569";
      ctx.strokeStyle = "#050811";
      ctx.lineWidth = 2.4 * m.scale;
      ctx.beginPath();
      ctx.roundRect(x + 3 * m.scale, wy + wallH * 0.42, w - 6 * m.scale, h * 0.72, 6 * m.scale);
      ctx.fill();
      ctx.stroke();
      // Top cap.
      ctx.fillStyle = "#94a3b8";
      ctx.beginPath();
      ctx.roundRect(x + 3 * m.scale, wy, w - 6 * m.scale, h * 0.68, 7 * m.scale);
      ctx.fill();
      ctx.stroke();
      // Chisel brick highlight.
      ctx.strokeStyle = "#cbd5e1";
      ctx.lineWidth = 1.6 * m.scale;
      ctx.beginPath();
      ctx.moveTo(x + 12 * m.scale, wy + 8 * m.scale);
      ctx.lineTo(x + w - 16 * m.scale, wy + 8 * m.scale);
      ctx.stroke();
    }

    // Subtle elevation ridge badge.
    if (tile.elevation > 0) {
      ctx.fillStyle = "rgba(250, 204, 21, 0.25)";
      ctx.strokeStyle = "rgba(250, 204, 21, 0.75)";
      ctx.lineWidth = 1.5 * m.scale;
      ctx.beginPath();
      ctx.moveTo(x + w - 16 * m.scale, y + 11 * m.scale);
      ctx.lineTo(x + w - 11 * m.scale, y + 5 * m.scale);
      ctx.lineTo(x + w - 6 * m.scale, y + 11 * m.scale);
      ctx.stroke();
    }

    // Valid target highlight overlay.
    if (isValidStep) {
      ctx.fillStyle = "rgba(56, 189, 248, 0.16)";
      ctx.strokeStyle = "rgba(56, 189, 248, 0.75)";
      ctx.lineWidth = 2.2 * m.scale;
      ctx.beginPath();
      ctx.roundRect(x + 2, y + 2, w - 4, h - 4, Math.max(4, radius - 1));
      ctx.fill();
      ctx.stroke();
    } else if (isValidCast && selectedElement && !prevInfo) {
      ctx.strokeStyle = `${ELEMENT_COLORS[selectedElement]}48`;
      ctx.lineWidth = 1.8 * m.scale;
      ctx.beginPath();
      ctx.roundRect(x + 2, y + 2, w - 4, h - 4, Math.max(4, radius - 1));
      ctx.stroke();
    }

    // Live action preview glow!
    if (prevInfo) {
      const pColor =
        prevInfo.role === "wall"
          ? "#e2e8f0"
          : prevInfo.role === "vine"
            ? "#4ade80"
            : prevInfo.role === "steam"
              ? "#cbd5e1"
              : prevInfo.role === "ice" || prevInfo.role === "melt"
                ? "#38bdf8"
                : "#fb923c";
      const pulse = 0.24 + Math.sin(this.time * 9) * 0.08;
      ctx.fillStyle = hexWithAlpha(pColor, prevInfo.role === "primary" ? pulse + 0.12 : pulse);
      ctx.strokeStyle = pColor;
      ctx.lineWidth = (prevInfo.role === "primary" ? 3.5 : 2.6) * m.scale;
      ctx.beginPath();
      ctx.roundRect(x + 2, y + 2, w - 4, h - 4, Math.max(4, radius - 1));
      ctx.fill();
      ctx.stroke();

      if (prevInfo.role === "wall") {
        // Translucent ghost wall silhouette.
        ctx.fillStyle = "rgba(148, 163, 184, 0.45)";
        ctx.strokeStyle = "#f8fafc";
        ctx.lineWidth = 2 * m.scale;
        ctx.setLineDash([5 * m.scale, 4 * m.scale]);
        ctx.beginPath();
        ctx.roundRect(x + 8 * m.scale, y - 14 * m.scale, w - 16 * m.scale, h * 0.72, 6 * m.scale);
        ctx.fill();
        ctx.stroke();
        ctx.setLineDash([]);
      }
    }

    // Hover outline.
    if (isHovered && !prevInfo && !isValidStep) {
      ctx.strokeStyle = selectedElement ? ELEMENT_COLORS[selectedElement] : "#f8fafc";
      ctx.lineWidth = 2.6 * m.scale;
      ctx.beginPath();
      ctx.roundRect(x + 1, y + 1, w - 2, h - 2, radius);
      ctx.stroke();
    }
  }

  private drawIntents(
    ctx: CanvasRenderingContext2D,
    state: GameState,
    m: BoardMetrics,
    preview: ActionPreview | null,
  ): void {
    const newlyBlocked = new Set(preview?.blockedArchers.map((b) => b.unitId) ?? []);

    for (const u of state.units) {
      if (u.hp <= 0 || u.kind === "player") continue;
      if (u.intent.kind === "ranged" && u.intent.targetX !== undefined && u.intent.targetY !== undefined) {
        const from = this.tileCenter(state, { x: u.x, y: u.y });
        const previewBlock = preview?.blockedArchers.find((b) => b.unitId === u.id);
        const to = previewBlock
          ? this.tileCenter(state, previewBlock.blocker)
          : this.tileCenter(state, { x: u.intent.targetX, y: u.intent.targetY });

        ctx.save();
        ctx.strokeStyle = newlyBlocked.has(u.id) ? "rgba(226, 232, 240, 0.85)" : "rgba(232, 121, 249, 0.85)";
        ctx.lineWidth = 2.8 * m.scale;
        ctx.setLineDash([8 * m.scale, 6 * m.scale]);
        ctx.lineDashOffset = -this.time * 28;
        ctx.beginPath();
        ctx.moveTo(from.cx, from.cy - 18 * m.scale);
        ctx.lineTo(to.cx, to.cy - 18 * m.scale);
        ctx.stroke();
        ctx.setLineDash([]);
        if (previewBlock) {
          this.drawCrossMark(ctx, to.cx, to.cy - 18 * m.scale, 9 * m.scale, "#f8fafc");
        }
        ctx.restore();
      } else if (u.intent.kind === "blocked" && u.intent.blockerX !== undefined && u.intent.blockerY !== undefined) {
        const from = this.tileCenter(state, { x: u.x, y: u.y });
        const block = this.tileCenter(state, { x: u.intent.blockerX, y: u.intent.blockerY });
        ctx.save();
        ctx.strokeStyle = "rgba(148, 163, 184, 0.55)";
        ctx.lineWidth = 2.2 * m.scale;
        ctx.setLineDash([5 * m.scale, 6 * m.scale]);
        ctx.beginPath();
        ctx.moveTo(from.cx, from.cy - 18 * m.scale);
        ctx.lineTo(block.cx, block.cy - 18 * m.scale);
        ctx.stroke();
        ctx.setLineDash([]);
        this.drawCrossMark(ctx, block.cx, block.cy - 18 * m.scale, 8 * m.scale, "#cbd5e1");
        ctx.restore();
      }
    }
  }

  private drawCrossMark(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, color: string): void {
    ctx.strokeStyle = "#050811";
    ctx.lineWidth = 5;
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(x - r, y - r);
    ctx.lineTo(x + r, y + r);
    ctx.moveTo(x + r, y - r);
    ctx.lineTo(x - r, y + r);
    ctx.stroke();

    ctx.strokeStyle = color;
    ctx.lineWidth = 2.4;
    ctx.stroke();
  }

  private drawPreviewArrows(
    ctx: CanvasRenderingContext2D,
    state: GameState,
    preview: ActionPreview,
    m: BoardMetrics,
    msgs: Messages,
  ): void {
    for (const kb of preview.knockbacks) {
      const from = this.tileCenter(state, kb.from);
      const to = this.tileCenter(state, kb.to);
      const color = kb.voidKo ? "#c084fc" : kb.slammed ? "#fde047" : "#38bdf8";

      ctx.save();
      ctx.strokeStyle = "#050811";
      ctx.lineWidth = 7 * m.scale;
      ctx.lineCap = "round";
      ctx.beginPath();
      ctx.moveTo(from.cx, from.cy - 10 * m.scale);
      ctx.lineTo(to.cx, to.cy - 10 * m.scale);
      ctx.stroke();

      ctx.strokeStyle = color;
      ctx.lineWidth = 4 * m.scale;
      ctx.stroke();

      // Arrowhead.
      const ang = Math.atan2(to.cy - from.cy, to.cx - from.cx);
      const head = 12 * m.scale;
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.moveTo(to.cx, to.cy - 10 * m.scale);
      ctx.lineTo(to.cx - Math.cos(ang - 0.5) * head, to.cy - 10 * m.scale - Math.sin(ang - 0.5) * head);
      ctx.lineTo(to.cx - Math.cos(ang + 0.5) * head, to.cy - 10 * m.scale - Math.sin(ang + 0.5) * head);
      ctx.closePath();
      ctx.fill();

      if (kb.slammed) {
        this.drawPreviewPill(ctx, to.cx, to.cy - 28 * m.scale, msgs.popups.slam, "#fde047", "#422006", m.scale);
      } else if (kb.voidKo) {
        this.drawPreviewPill(ctx, to.cx, to.cy - 28 * m.scale, "VOID KO!", "#e9d5ff", "#3b0764", m.scale);
      }
      ctx.restore();
    }
  }

  private drawPreviewUnitBadges(
    ctx: CanvasRenderingContext2D,
    state: GameState,
    preview: ActionPreview,
    m: BoardMetrics,
    msgs: Messages,
  ): void {
    for (const impact of preview.unitImpacts) {
      const unit = state.units.find((u) => u.id === impact.unitId);
      if (!unit) continue;
      const c = this.tileCenter(state, { x: unit.x, y: unit.y });
      const label = impact.ko
        ? msgs.popups.ko
        : impact.damage > 0
          ? `-${impact.damage}`
          : impact.freeze
            ? msgs.popups.freeze
            : impact.chill
              ? msgs.popups.chill
              : impact.root
                ? msgs.popups.root
                : "";
      if (!label) continue;
      const fg = impact.ko ? "#fef08a" : impact.damage > 0 ? "#fed7aa" : impact.freeze || impact.chill ? "#bae6fd" : "#bbf7d0";
      const bg = impact.ko ? "#7f1d1d" : impact.damage > 0 ? "#7c2d12" : impact.freeze || impact.chill ? "#0c4a6e" : "#14532d";
      this.drawPreviewPill(ctx, c.cx, c.cy - 56 * m.scale, label, fg, bg, m.scale);
    }
  }

  private drawPreviewPill(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    text: string,
    fg: string,
    bg: string,
    scale: number,
  ): void {
    ctx.save();
    ctx.font = `900 ${Math.max(11, Math.round(12.5 * scale))}px system-ui, -apple-system, sans-serif`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    const w = ctx.measureText(text).width + 14 * scale;
    const h = 20 * scale;
    ctx.fillStyle = bg;
    ctx.strokeStyle = fg;
    ctx.lineWidth = 2.2 * scale;
    ctx.beginPath();
    ctx.roundRect(x - w / 2, y - h / 2, w, h, 10 * scale);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = fg;
    ctx.fillText(text, x, y + 0.5 * scale);
    ctx.restore();
  }
}

function hexWithAlpha(hex: string, alpha: number): string {
  const clean = hex.replace("#", "");
  if (clean.length !== 6) return hex;
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  return `rgba(${r}, ${g}, ${b}, ${alpha.toFixed(3)})`;
}
