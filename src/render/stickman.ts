import type { ElementAction, Unit } from "../engine/index.ts";

export interface StickmanDrawOpts {
  ctx: CanvasRenderingContext2D;
  unit: Unit;
  cx: number;
  footY: number;
  scale: number;
  time: number;
  selectedElement: ElementAction | null;
  lungeX?: number;
  lungeY?: number;
  hitFlash?: number;
  alpha?: number;
}

const ELEMENT_COLORS: Record<ElementAction, string> = {
  flame: "#fb923c",
  frost: "#38bdf8",
  wall: "#cbd5e1",
  vine: "#4ade80",
};

function strokeInkLine(
  ctx: CanvasRenderingContext2D,
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  width: number,
  color: string,
): void {
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  ctx.strokeStyle = "#050811";
  ctx.lineWidth = width + 3.2;
  ctx.beginPath();
  ctx.moveTo(x1, y1);
  ctx.lineTo(x2, y2);
  ctx.stroke();

  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.beginPath();
  ctx.moveTo(x1, y1);
  ctx.lineTo(x2, y2);
  ctx.stroke();
}

export function drawStickman(opts: StickmanDrawOpts): void {
  const { ctx, unit, cx, footY, scale, time, selectedElement, lungeX = 0, lungeY = 0, hitFlash = 0, alpha = 1 } = opts;

  const isPlayer = unit.kind === "player";
  const isHeavy = unit.kind === "heavy";
  const isArcher = unit.kind === "archer";
  const facing = unit.facing >= 0 ? 1 : -1;

  const phase = unit.id.charCodeAt(0) * 1.37;
  const shiver = unit.frost > 0 && !unit.frozen ? Math.sin(time * 42 + phase) * 1.6 * scale : 0;
  const bob = unit.frozen ? 0 : Math.sin(time * (isHeavy ? 2.4 : 3.6) + phase) * (isHeavy ? 1.5 : 2.4) * scale;

  const x = cx + lungeX + shiver;
  const groundY = footY + lungeY;

  ctx.save();
  ctx.globalAlpha = alpha;

  // Ground contact shadow.
  ctx.fillStyle = "rgba(2, 6, 23, 0.52)";
  ctx.beginPath();
  ctx.ellipse(x, footY + 2 * scale, (isHeavy ? 19 : 14) * scale, 5.5 * scale, 0, 0, Math.PI * 2);
  ctx.fill();

  // Player selection ground ring.
  if (isPlayer) {
    const ringColor = selectedElement ? ELEMENT_COLORS[selectedElement] : "#38bdf8";
    ctx.strokeStyle = ringColor;
    ctx.lineWidth = 2.2 * scale;
    ctx.globalAlpha = alpha * (0.55 + Math.sin(time * 4) * 0.18);
    ctx.beginPath();
    ctx.ellipse(x, footY + 1 * scale, 18 * scale, 7 * scale, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.globalAlpha = alpha;
  }

  // Chill aura underneath feet.
  if (unit.frost > 0 && !unit.frozen) {
    ctx.strokeStyle = "#7dd3fc";
    ctx.lineWidth = 2 * scale;
    ctx.beginPath();
    ctx.ellipse(x, footY + 1 * scale, 15 * scale, 5.5 * scale, 0, 0, Math.PI * 2);
    ctx.stroke();
  }

  const bodyColor =
    hitFlash > 0
      ? "#ffffff"
      : isPlayer
        ? "#f8fafc"
        : isHeavy
          ? "#e2e8f0"
          : isArcher
            ? "#d8b4fe"
            : "#fda4af";

  const accentColor = isPlayer
    ? selectedElement
      ? ELEMENT_COLORS[selectedElement]
      : "#38bdf8"
    : isHeavy
      ? "#f97316"
      : isArcher
        ? "#c084fc"
        : "#fb7185";

  const limbW = (isHeavy ? 5.2 : 3.8) * scale;
  const hipY = groundY - (isHeavy ? 16 : 18) * scale + bob * 0.35;
  const shoulderY = hipY - (isHeavy ? 17 : 15) * scale + bob * 0.65;
  const headY = shoulderY - (isHeavy ? 10 : 9.5) * scale;
  const headR = (isHeavy ? 7.8 : 6.6) * scale;
  const stride = unit.frozen ? 0 : Math.sin(time * 3.2 + phase) * 1.4 * scale;

  // Flowing elemental hero scarf behind body.
  if (isPlayer) {
    const wave1 = Math.sin(time * 6.5) * 4.5 * scale;
    const wave2 = Math.cos(time * 5.2 + 0.8) * 6 * scale;
    const sx = x - facing * 2 * scale;
    const sy = shoulderY + 1 * scale;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.strokeStyle = "#050811";
    ctx.lineWidth = 8.4 * scale;
    ctx.beginPath();
    ctx.moveTo(sx, sy);
    ctx.quadraticCurveTo(sx - facing * 13 * scale, sy + 2 * scale + wave1, sx - facing * 24 * scale, sy + 8 * scale + wave2);
    ctx.stroke();

    ctx.strokeStyle = accentColor;
    ctx.lineWidth = 5 * scale;
    ctx.beginPath();
    ctx.moveTo(sx, sy);
    ctx.quadraticCurveTo(sx - facing * 13 * scale, sy + 2 * scale + wave1, sx - facing * 24 * scale, sy + 8 * scale + wave2);
    ctx.stroke();
  }

  // Legs.
  const legSpread = (isHeavy ? 8.5 : 7) * scale;
  strokeInkLine(ctx, x, hipY, x - legSpread - stride * 0.5, groundY, limbW, bodyColor);
  strokeInkLine(ctx, x, hipY, x + legSpread + stride * 0.5, groundY, limbW, bodyColor);

  // Back arm.
  const backHandX = x - facing * (isHeavy ? 11 : 10) * scale;
  const backHandY = shoulderY + (isArcher ? 0 : 9) * scale;
  strokeInkLine(ctx, x, shoulderY, backHandX, backHandY, limbW * 0.9, bodyColor);

  // Torso (broadened for heavy brute).
  if (isHeavy) {
    ctx.fillStyle = hitFlash > 0 ? "#ffffff" : "#475569";
    ctx.strokeStyle = "#050811";
    ctx.lineWidth = 3 * scale;
    ctx.beginPath();
    ctx.roundRect(x - 8.5 * scale, shoulderY - 1 * scale, 17 * scale, hipY - shoulderY + 4 * scale, 4 * scale);
    ctx.fill();
    ctx.stroke();
    // Shoulder stripe.
    ctx.fillStyle = accentColor;
    ctx.fillRect(x - 6 * scale, shoulderY + 2 * scale, 12 * scale, 3 * scale);
  } else {
    strokeInkLine(ctx, x, shoulderY, x, hipY, limbW * 1.15, bodyColor);
  }

  // Head.
  ctx.fillStyle = bodyColor;
  ctx.strokeStyle = "#050811";
  ctx.lineWidth = 2.8 * scale;
  ctx.beginPath();
  ctx.arc(x, headY, headR, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  // Archer hood / crest or Heavy horn visor or Player eye glint.
  if (isArcher) {
    ctx.fillStyle = accentColor;
    ctx.strokeStyle = "#050811";
    ctx.lineWidth = 2.2 * scale;
    ctx.beginPath();
    ctx.moveTo(x - facing * 8 * scale, headY + 1 * scale);
    ctx.quadraticCurveTo(x, headY - 13 * scale, x + facing * 6.5 * scale, headY - 1 * scale);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  } else if (isHeavy) {
    ctx.fillStyle = accentColor;
    ctx.strokeStyle = "#050811";
    ctx.lineWidth = 1.8 * scale;
    ctx.fillRect(x - 5 * scale, headY - 2 * scale, 10 * scale, 3.2 * scale);
    ctx.strokeRect(x - 5 * scale, headY - 2 * scale, 10 * scale, 3.2 * scale);
  } else {
    // Expressive eye dots.
    ctx.fillStyle = isPlayer ? "#0f172a" : "#4c0519";
    ctx.beginPath();
    ctx.arc(x + facing * 2.6 * scale, headY - 0.8 * scale, 1.5 * scale, 0, Math.PI * 2);
    ctx.fill();
  }

  // Front arm & weapon silhouette.
  const frontHandX = x + facing * (isArcher ? 13 : isHeavy ? 12 : 12) * scale;
  const frontHandY = shoulderY + (isArcher ? 1 : isPlayer ? -1 : 4) * scale;
  strokeInkLine(ctx, x, shoulderY, frontHandX, frontHandY, limbW * 0.92, bodyColor);

  if (isPlayer) {
    // Glowing elemental cast orb.
    const pulse = 4.6 + Math.sin(time * 8) * 1.1;
    ctx.fillStyle = accentColor;
    ctx.globalAlpha = alpha * 0.35;
    ctx.beginPath();
    ctx.arc(frontHandX + facing * 2 * scale, frontHandY - 2 * scale, (pulse + 3.5) * scale, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = alpha;
    ctx.strokeStyle = "#050811";
    ctx.lineWidth = 2 * scale;
    ctx.beginPath();
    ctx.arc(frontHandX + facing * 2 * scale, frontHandY - 2 * scale, pulse * scale, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  } else if (unit.kind === "grunt") {
    // Spear.
    strokeInkLine(
      ctx,
      frontHandX - facing * 8 * scale,
      frontHandY + 9 * scale,
      frontHandX + facing * 13 * scale,
      frontHandY - 12 * scale,
      2.6 * scale,
      "#f43f5e",
    );
    ctx.fillStyle = "#ffe4e6";
    ctx.strokeStyle = "#050811";
    ctx.lineWidth = 1.6 * scale;
    ctx.beginPath();
    ctx.moveTo(frontHandX + facing * 13 * scale, frontHandY - 12 * scale);
    ctx.lineTo(frontHandX + facing * 16 * scale, frontHandY - 15 * scale);
    ctx.lineTo(frontHandX + facing * 9.5 * scale, frontHandY - 11.5 * scale);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  } else if (isArcher) {
    // Curved bow.
    ctx.strokeStyle = "#050811";
    ctx.lineWidth = 5.4 * scale;
    ctx.beginPath();
    ctx.arc(frontHandX - facing * 2 * scale, frontHandY, 12 * scale, facing > 0 ? -1.1 : Math.PI - 1.1, facing > 0 ? 1.1 : Math.PI + 1.1);
    ctx.stroke();
    ctx.strokeStyle = "#c084fc";
    ctx.lineWidth = 2.6 * scale;
    ctx.stroke();
    // Bowstring.
    ctx.strokeStyle = "#f5d0fe";
    ctx.lineWidth = 1.3 * scale;
    ctx.beginPath();
    ctx.moveTo(frontHandX + facing * 3 * scale, frontHandY - 10.5 * scale);
    ctx.lineTo(frontHandX - facing * 3 * scale, frontHandY);
    ctx.lineTo(frontHandX + facing * 3 * scale, frontHandY + 10.5 * scale);
    ctx.stroke();
  } else if (isHeavy) {
    // Iron tower shield.
    const shX = frontHandX - (facing > 0 ? 2 : 9) * scale;
    const shY = shoulderY - 5 * scale;
    ctx.fillStyle = "#334155";
    ctx.strokeStyle = "#050811";
    ctx.lineWidth = 2.8 * scale;
    ctx.beginPath();
    ctx.roundRect(shX, shY, 11 * scale, 23 * scale, 3 * scale);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = "#fb923c";
    ctx.fillRect(shX + 2.5 * scale, shY + 5 * scale, 6 * scale, 12 * scale);
  }

  // Coiled vines when rooted.
  if (unit.rootedTurns > 0) {
    ctx.strokeStyle = "#050811";
    ctx.lineWidth = 5.2 * scale;
    ctx.beginPath();
    ctx.ellipse(x, footY - 5 * scale, 12 * scale, 4.5 * scale, -0.2, 0, Math.PI * 2);
    ctx.stroke();
    ctx.strokeStyle = "#4ade80";
    ctx.lineWidth = 2.6 * scale;
    ctx.stroke();

    ctx.strokeStyle = "#050811";
    ctx.lineWidth = 4.6 * scale;
    ctx.beginPath();
    ctx.ellipse(x, footY - 11 * scale, 10 * scale, 3.8 * scale, 0.25, 0, Math.PI * 2);
    ctx.stroke();
    ctx.strokeStyle = "#22c55e";
    ctx.lineWidth = 2.2 * scale;
    ctx.stroke();
  }

  // Translucent faceted ice crystal prison when frozen.
  if (unit.frozen) {
    ctx.fillStyle = "rgba(56, 189, 248, 0.34)";
    ctx.strokeStyle = "#bae6fd";
    ctx.lineWidth = 2.4 * scale;
    ctx.beginPath();
    ctx.moveTo(x - 16 * scale, footY + 2 * scale);
    ctx.lineTo(x - 19 * scale, shoulderY + 3 * scale);
    ctx.lineTo(x - 5 * scale, headY - 14 * scale);
    ctx.lineTo(x + 9 * scale, headY - 12 * scale);
    ctx.lineTo(x + 19 * scale, shoulderY + 2 * scale);
    ctx.lineTo(x + 15 * scale, footY + 2 * scale);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Specular facet line.
    ctx.strokeStyle = "rgba(255, 255, 255, 0.72)";
    ctx.lineWidth = 1.6 * scale;
    ctx.beginPath();
    ctx.moveTo(x - 8 * scale, headY - 8 * scale);
    ctx.lineTo(x - 12 * scale, shoulderY + 6 * scale);
    ctx.lineTo(x - 4 * scale, footY - 5 * scale);
    ctx.stroke();
  }

  // HP pips directly below feet.
  const pipCount = unit.maxHp;
  const pipW = 6.5 * scale;
  const pipGap = 3.2 * scale;
  const totalW = pipCount * pipW + (pipCount - 1) * pipGap;
  const startX = x - totalW / 2;
  const pipY = footY + 8.5 * scale;
  for (let i = 0; i < pipCount; i += 1) {
    const filled = i < unit.hp;
    ctx.fillStyle = filled ? (isPlayer ? "#38bdf8" : "#fb7185") : "rgba(15, 23, 42, 0.75)";
    ctx.strokeStyle = "#050811";
    ctx.lineWidth = 1.6 * scale;
    ctx.beginPath();
    ctx.roundRect(startX + i * (pipW + pipGap), pipY, pipW, 4.4 * scale, 2 * scale);
    ctx.fill();
    ctx.stroke();
  }

  // Telegraphed status / intent badge above head.
  const badgeY = headY - 19 * scale + (unit.frozen ? -3 * scale : 0);
  if (!isPlayer) {
    if (unit.intent.kind === "frozen") {
      drawTinyBadge(ctx, x, badgeY, "❄", "#38bdf8", "#082f49", scale);
    } else if (unit.intent.kind === "melee") {
      const pulse = 1 + Math.sin(time * 9) * 0.08;
      drawTinyBadge(ctx, x, badgeY, unit.intent.damage > 1 ? `⚔${unit.intent.damage}` : "!", "#fb7185", "#4c0519", scale * pulse);
    } else if (unit.intent.kind === "ranged") {
      drawTinyBadge(ctx, x, badgeY, "◎", "#e879f9", "#4a044e", scale);
    } else if (unit.intent.kind === "blocked") {
      drawTinyBadge(ctx, x, badgeY, "✕", "#cbd5e1", "#1e293b", scale);
    } else if (unit.intent.kind === "rooted") {
      drawTinyBadge(ctx, x, badgeY, "🌿", "#4ade80", "#052e16", scale);
    } else if (unit.frost === 1) {
      drawTinyBadge(ctx, x, badgeY, "❄", "#7dd3fc", "#0c4a6e", scale * 0.9);
    }
  }

  ctx.restore();
}

function drawTinyBadge(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  text: string,
  fg: string,
  bg: string,
  scale: number,
): void {
  ctx.save();
  ctx.font = `900 ${Math.max(10, Math.round(11.5 * scale))}px system-ui, -apple-system, sans-serif`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  const w = Math.max(18 * scale, ctx.measureText(text).width + 10 * scale);
  const h = 16 * scale;
  ctx.fillStyle = bg;
  ctx.strokeStyle = fg;
  ctx.lineWidth = 1.8 * scale;
  ctx.beginPath();
  ctx.roundRect(x - w / 2, y - h / 2, w, h, 8 * scale);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = fg;
  ctx.fillText(text, x, y + 0.5 * scale);
  ctx.restore();
}
