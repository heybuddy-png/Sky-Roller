import { BoardItem, OutfitItem, TrailItem } from './catalog';

export interface SkaterDrawOptions {
  ctx: CanvasRenderingContext2D;
  centerX: number;
  groundY: number;
  scale: number;
  /** 0 = skates together, 1 = wide split */
  stance: number;
  time: number;
  speedRatio: number;
  outfit: OutfitItem;
  board: BoardItem;
  trail?: TrailItem;
  showAura?: boolean;
  tilt?: number;
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  const rad = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.arcTo(x + w, y, x + w, y + h, rad);
  ctx.arcTo(x + w, y + h, x, y + h, rad);
  ctx.arcTo(x, y + h, x, y, rad);
  ctx.arcTo(x, y, x + w, y, rad);
  ctx.closePath();
}

export function drawSkaterCharacter({
  ctx,
  centerX,
  groundY,
  scale,
  stance,
  time,
  speedRatio,
  outfit,
  board,
  showAura = false,
  tilt = 0,
}: SkaterDrawOptions) {
  ctx.save();
  ctx.translate(centerX, groundY);
  ctx.scale(scale, scale);

  const clampedStance = Math.max(0, Math.min(1, stance));
  const legSpread = 16 + clampedStance * 62;
  const hipDrop = clampedStance * 22 + Math.sin(time * (6 + speedRatio * 6)) * (1.8 + speedRatio * 1.4);

  const pelvisY = -66 + hipDrop;
  const shoulderY = pelvisY - 40;
  const headY = shoulderY - 22;
  const leanX = tilt * 14;

  // Soft ground shadows under both boards & torso
  ctx.save();
  ctx.fillStyle = 'rgba(15, 23, 42, 0.28)';
  for (const dir of [-1, 1]) {
    ctx.beginPath();
    ctx.ellipse(dir * legSpread, 4, 22, 6, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.fillStyle = 'rgba(15, 23, 42, 0.14)';
  ctx.beginPath();
  ctx.ellipse(0, 6, 18 + clampedStance * 20, 5, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  // Optional Daily Champion subtle glow ring
  if (showAura) {
    ctx.save();
    ctx.strokeStyle = 'rgba(253, 224, 71, 0.55)';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.ellipse(0, 2, legSpread + 24, 9, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  // Twin skate boards / roller blades
  for (const dir of [-1, 1]) {
    const bx = dir * legSpread;
    const angle = dir * (0.04 + clampedStance * 0.08);
    ctx.save();
    ctx.translate(bx, -4);
    ctx.rotate(angle);

    // Subtle deck glow
    ctx.fillStyle = board.glow;
    ctx.beginPath();
    ctx.ellipse(0, 3, 20, 6, 0, 0, Math.PI * 2);
    ctx.fill();

    // Rear wheels
    ctx.fillStyle = board.wheel;
    drawRoundedRect(ctx, -15, -3, 7, 10, 3);
    ctx.fill();
    drawRoundedRect(ctx, 8, -3, 7, 10, 3);
    ctx.fill();

    // Deck body (extruded side)
    ctx.fillStyle = board.deck;
    drawRoundedRect(ctx, -17, -14, 34, 15, 6);
    ctx.fill();

    // Deck top highlight & stripe
    ctx.fillStyle = board.deckTop;
    drawRoundedRect(ctx, -15, -18, 30, 11, 5);
    ctx.fill();

    // Trim band
    ctx.fillStyle = board.trim;
    drawRoundedRect(ctx, -13, -10, 26, 3.5, 2);
    ctx.fill();

    // Boot / shoe sitting on board
    ctx.fillStyle = outfit.pants;
    drawRoundedRect(ctx, -9, -25, 18, 13, 5);
    ctx.fill();
    ctx.fillStyle = outfit.accent;
    drawRoundedRect(ctx, -9, -15, 18, 3.5, 1.5);
    ctx.fill();

    ctx.restore();
  }

  // Articulated legs (smooth 2-segment inverse bend look)
  for (const dir of [-1, 1]) {
    const hipX = dir * 10 + leanX * 0.3;
    const footX = dir * legSpread;
    const kneeX = hipX + (footX - hipX) * 0.56 + dir * (4 - clampedStance * 6);
    const kneeY = pelvisY + (-20 - pelvisY) * 0.5;

    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    // Outer leg outline / shadow
    ctx.strokeStyle = 'rgba(15, 23, 42, 0.25)';
    ctx.lineWidth = 15;
    ctx.beginPath();
    ctx.moveTo(hipX, pelvisY);
    ctx.quadraticCurveTo(kneeX, kneeY, footX, -18);
    ctx.stroke();

    // Pants stroke
    ctx.strokeStyle = outfit.pants;
    ctx.lineWidth = 12.5;
    ctx.beginPath();
    ctx.moveTo(hipX, pelvisY);
    ctx.quadraticCurveTo(kneeX, kneeY, footX, -18);
    ctx.stroke();

    // Subtle knee stripe accent
    ctx.fillStyle = outfit.accent;
    ctx.beginPath();
    ctx.arc(kneeX, kneeY, 2.8, 0, Math.PI * 2);
    ctx.fill();
  }

  // Billowing scarf tails behind torso
  const wave1 = Math.sin(time * 9 + 0.4) * (5 + speedRatio * 9);
  const wave2 = Math.cos(time * 11.5) * (4 + speedRatio * 7);
  ctx.save();
  ctx.fillStyle = outfit.scarf;
  ctx.beginPath();
  ctx.moveTo(-6 + leanX, shoulderY + 2);
  ctx.quadraticCurveTo(-18 + leanX, shoulderY - 12 + wave1 * 0.5, -24 + leanX + wave1 * 0.4, shoulderY - 24 - speedRatio * 12 + wave2);
  ctx.quadraticCurveTo(-12 + leanX, shoulderY - 16 + wave2 * 0.4, 2 + leanX, shoulderY + 2);
  ctx.closePath();
  ctx.fill();

  ctx.beginPath();
  ctx.moveTo(3 + leanX, shoulderY + 2);
  ctx.quadraticCurveTo(18 + leanX, shoulderY - 10 + wave2 * 0.5, 22 + leanX + wave2 * 0.35, shoulderY - 28 - speedRatio * 10 + wave1);
  ctx.quadraticCurveTo(8 + leanX, shoulderY - 15 + wave1 * 0.4, -3 + leanX, shoulderY + 2);
  ctx.closePath();
  ctx.fill();
  ctx.restore();

  // Arms balancing out wider as stance increases
  const armReach = 24 + clampedStance * 14;
  const armY = shoulderY + 18 - clampedStance * 10 + Math.sin(time * 7) * 2;
  for (const dir of [-1, 1]) {
    ctx.strokeStyle = outfit.jacketShade;
    ctx.lineWidth = 10;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(dir * 14 + leanX, shoulderY + 6);
    ctx.quadraticCurveTo(dir * (armReach * 0.72) + leanX, shoulderY + 8, dir * armReach + leanX, armY);
    ctx.stroke();

    ctx.strokeStyle = outfit.jacket;
    ctx.lineWidth = 7.5;
    ctx.beginPath();
    ctx.moveTo(dir * 14 + leanX, shoulderY + 6);
    ctx.quadraticCurveTo(dir * (armReach * 0.72) + leanX, shoulderY + 8, dir * armReach + leanX, armY);
    ctx.stroke();

    // Glove / hand
    ctx.fillStyle = outfit.accent;
    ctx.beginPath();
    ctx.arc(dir * armReach + leanX, armY, 4.5, 0, Math.PI * 2);
    ctx.fill();
  }

  // Torso / Jacket (viewed from behind-above chase camera)
  ctx.save();
  ctx.translate(leanX, 0);
  ctx.fillStyle = outfit.jacketShade;
  drawRoundedRect(ctx, -18, shoulderY, 36, 44, 12);
  ctx.fill();

  ctx.fillStyle = outfit.jacket;
  drawRoundedRect(ctx, -16, shoulderY, 32, 41, 11);
  ctx.fill();

  // Sporty back chevron stripe
  ctx.strokeStyle = outfit.accent;
  ctx.lineWidth = 3.5;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.beginPath();
  ctx.moveTo(-8, shoulderY + 16);
  ctx.lineTo(0, shoulderY + 24);
  ctx.lineTo(8, shoulderY + 16);
  ctx.stroke();

  // Scarf collar wrap
  ctx.fillStyle = outfit.scarf;
  drawRoundedRect(ctx, -14, shoulderY - 4, 28, 10, 5);
  ctx.fill();

  // Head & aerodynamic helmet
  ctx.fillStyle = outfit.skin;
  ctx.beginPath();
  ctx.arc(0, headY, 13.5, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = outfit.helmet;
  ctx.beginPath();
  ctx.arc(0, headY - 2, 15.2, Math.PI * 0.88, Math.PI * 2.12, false);
  ctx.quadraticCurveTo(0, headY + 9, -14, headY + 3);
  ctx.closePath();
  ctx.fill();

  // Helmet racing band / visor rim
  ctx.strokeStyle = outfit.visor;
  ctx.lineWidth = 3.2;
  ctx.beginPath();
  ctx.arc(0, headY - 1, 12.6, Math.PI * 1.15, Math.PI * 1.85);
  ctx.stroke();

  ctx.fillStyle = 'rgba(255,255,255,0.28)';
  ctx.beginPath();
  ctx.ellipse(-5, headY - 9, 4.5, 2.2, -0.45, 0, Math.PI * 2);
  ctx.fill();

  ctx.restore();
  ctx.restore();
}
