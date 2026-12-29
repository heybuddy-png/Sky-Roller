import { DAILY_PALETTE, getPaletteForLevel, TrackPalette } from './palettes';

export type ObstacleKind = 'center_block' | 'side_gates' | 'split_beam' | 'moving_gate' | 'boost_pad';

export interface TrackObstacle {
  id: number;
  kind: ObstacleKind;
  z: number;
  depth: number;
  /** Half-width in track units (-1..1). Center block blocks [-halfWidth, +halfWidth]. */
  halfWidth: number;
  /** Safe gap half-width for side_gates / moving_gate: blocks |x| >= gapHalf. */
  gapHalf: number;
  height: number;
  moveAmp: number;
  moveSpeed: number;
  movePhase: number;
  passed: boolean;
  hit: boolean;
}

export interface TrackGem {
  id: number;
  x: number;
  z: number;
  collected: boolean;
}

export interface GeneratedLevel {
  levelNumber: number;
  isDaily: boolean;
  dailyDateKey: string;
  seed: number;
  length: number;
  speed: number;
  palette: TrackPalette;
  obstacles: TrackObstacle[];
  gems: TrackGem[];
  baseReward: number;
}

// Deterministic Mulberry32 PRNG
function createRng(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s += 0x6d2b79f5;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t ^= t + Math.imul(t ^ (t >>> 7), 61 | t);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function getTodayUtcDateKey(): string {
  const now = new Date();
  const y = now.getUTCFullYear();
  const m = String(now.getUTCMonth() + 1).padStart(2, '0');
  const d = String(now.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function getYesterdayUtcDateKey(): string {
  const d = new Date(Date.now() - 86400000);
  const y = d.getUTCFullYear();
  const m = String(d.getUTCMonth() + 1).padStart(2, '0');
  const day = String(d.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function hashString(str: string): number {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

export function clampLevel(lvl: number): number {
  if (!Number.isFinite(lvl)) return 1;
  return Math.max(1, Math.min(1000, Math.floor(lvl)));
}

export function generateLevel(levelNumber: number): GeneratedLevel {
  const level = clampLevel(levelNumber);
  const seed = hashString(`stride-sky-level-${level}`) ^ Math.imul(level, 2654435761);
  const rng = createRng(seed);

  // Smooth progressive difficulty curve from Level 1 to Level 1,000
  const t = Math.min(1, (level - 1) / 999);
  const tEasy = Math.pow(t, 0.58);

  const length = Math.round(320 + tEasy * 520 + (level > 1 ? rng() * 35 : 0));
  const speed = 17.5 + tEasy * 18.5;
  const obstacleCount = Math.round(6 + tEasy * 20);
  const minGap = Math.max(20, 38 - tEasy * 15);
  const startBuffer = 44;
  const finishBuffer = 34;

  const obstacles: TrackObstacle[] = [];
  const gems: TrackGem[] = [];
  let gemId = 1;
  let obsId = 1;

  const available = length - startBuffer - finishBuffer;
  const rawSpacing = available / Math.max(1, obstacleCount);

  // Keep alternating rhythm fair and readable
  let prevKind: ObstacleKind = 'side_gates';

  for (let i = 0; i < obstacleCount; i++) {
    const baseZ = startBuffer + i * rawSpacing + (i === 0 ? 0 : (rng() - 0.5) * Math.min(8, rawSpacing * 0.2));
    const z = Math.max(startBuffer, Math.min(length - finishBuffer, baseZ));

    if (obstacles.length > 0 && z - obstacles[obstacles.length - 1].z < minGap * 0.8) {
      continue;
    }

    // Choose obstacle kind with progressive introduction
    let kind: ObstacleKind;
    const roll = rng();

    if (level === 1 && i === 0) {
      kind = 'center_block';
    } else if (level === 1 && i === 1) {
      kind = 'side_gates';
    } else if (i > 1 && i % 5 === 3 && roll < 0.55) {
      kind = 'boost_pad';
    } else {
      const canMoving = level >= 6;
      const canSplitBeam = level >= 3;
      if (canMoving && roll < 0.14 + tEasy * 0.22) {
        kind = 'moving_gate';
      } else if (canSplitBeam && roll < 0.38) {
        kind = 'split_beam';
      } else if (prevKind === 'center_block' || prevKind === 'split_beam') {
        kind = roll < 0.72 ? 'side_gates' : 'center_block';
      } else {
        kind = roll < 0.72 ? 'center_block' : 'side_gates';
      }
    }

    prevKind = kind;

    if (kind === 'center_block') {
      const halfWidth = 0.22 + rng() * (0.1 + tEasy * 0.12);
      obstacles.push({
        id: obsId++,
        kind,
        z,
        depth: 2.2,
        halfWidth: Math.min(0.46, halfWidth),
        gapHalf: 1,
        height: 1.45 + rng() * 0.55,
        moveAmp: 0,
        moveSpeed: 0,
        movePhase: 0,
        passed: false,
        hit: false,
      });

      // Dual outer gem guide showing player to spread wide
      const gemX = Math.min(0.86, halfWidth + 0.28);
      for (const side of [-1, 1]) {
        gems.push({ id: gemId++, x: side * gemX, z: z - 4.5, collected: false });
        gems.push({ id: gemId++, x: side * gemX, z, collected: false });
      }
    } else if (kind === 'split_beam') {
      const halfWidth = 0.28 + rng() * (0.1 + tEasy * 0.1);
      obstacles.push({
        id: obsId++,
        kind,
        z,
        depth: 3.4,
        halfWidth: Math.min(0.48, halfWidth),
        gapHalf: 1,
        height: 1.05,
        moveAmp: 0,
        moveSpeed: 0,
        movePhase: 0,
        passed: false,
        hit: false,
      });

      const gemX = Math.min(0.86, halfWidth + 0.27);
      for (const side of [-1, 1]) {
        gems.push({ id: gemId++, x: side * gemX, z, collected: false });
      }
    } else if (kind === 'side_gates') {
      const gapHalf = Math.max(0.38, 0.58 - tEasy * 0.16 - rng() * 0.05);
      obstacles.push({
        id: obsId++,
        kind,
        z,
        depth: 2.1,
        halfWidth: 0,
        gapHalf,
        height: 2.0 + rng() * 0.5,
        moveAmp: 0,
        moveSpeed: 0,
        movePhase: 0,
        passed: false,
        hit: false,
      });

      // Center gem trail showing player to close stance
      gems.push({ id: gemId++, x: -0.18, z: z - 4, collected: false });
      gems.push({ id: gemId++, x: 0.18, z: z - 4, collected: false });
      gems.push({ id: gemId++, x: 0, z, collected: false });
    } else if (kind === 'moving_gate') {
      const gapHalf = Math.max(0.44, 0.62 - tEasy * 0.12);
      obstacles.push({
        id: obsId++,
        kind,
        z,
        depth: 1.9,
        halfWidth: 0,
        gapHalf,
        height: 2.15,
        moveAmp: 0.13 + rng() * 0.08,
        moveSpeed: 1.4 + tEasy * 1.6,
        movePhase: rng() * Math.PI * 2,
        passed: false,
        hit: false,
      });
      gems.push({ id: gemId++, x: 0, z, collected: false });
    } else {
      // boost_pad
      obstacles.push({
        id: obsId++,
        kind,
        z,
        depth: 8.5,
        halfWidth: 0.65,
        gapHalf: 1,
        height: 0.05,
        moveAmp: 0,
        moveSpeed: 0,
        movePhase: 0,
        passed: false,
        hit: false,
      });
      gems.push({ id: gemId++, x: -0.35, z: z + 2, collected: false });
      gems.push({ id: gemId++, x: 0.35, z: z + 2, collected: false });
    }
  }

  return {
    levelNumber: level,
    isDaily: false,
    dailyDateKey: '',
    seed,
    length,
    speed,
    palette: getPaletteForLevel(level),
    obstacles,
    gems,
    baseReward: 50 + Math.min(200, Math.floor(level * 0.35)),
  };
}

export function generateDailyChallenge(dateKey: string = getTodayUtcDateKey()): GeneratedLevel {
  const seed = hashString(`stride-sky-daily-${dateKey}`);
  const rng = createRng(seed);

  const length = 540 + Math.round(rng() * 140);
  const speed = 23.5 + rng() * 4.5;
  const obstacleCount = 16 + Math.floor(rng() * 6);
  const startBuffer = 44;
  const finishBuffer = 34;
  const available = length - startBuffer - finishBuffer;
  const spacing = available / obstacleCount;

  const obstacles: TrackObstacle[] = [];
  const gems: TrackGem[] = [];
  let obsId = 1;
  let gemId = 1;

  for (let i = 0; i < obstacleCount; i++) {
    const z = startBuffer + i * spacing + (rng() - 0.5) * 6;
    const roll = rng();

    if (i % 5 === 3) {
      obstacles.push({
        id: obsId++,
        kind: 'boost_pad',
        z,
        depth: 9.5,
        halfWidth: 0.68,
        gapHalf: 1,
        height: 0.05,
        moveAmp: 0,
        moveSpeed: 0,
        movePhase: 0,
        passed: false,
        hit: false,
      });
      gems.push({ id: gemId++, x: -0.5, z: z + 2, collected: false });
      gems.push({ id: gemId++, x: 0.5, z: z + 2, collected: false });
      gems.push({ id: gemId++, x: 0, z: z + 5, collected: false });
    } else if (roll < 0.34) {
      const halfWidth = 0.28 + rng() * 0.14;
      obstacles.push({
        id: obsId++,
        kind: 'center_block',
        z,
        depth: 2.2,
        halfWidth,
        gapHalf: 1,
        height: 1.75,
        moveAmp: 0,
        moveSpeed: 0,
        movePhase: 0,
        passed: false,
        hit: false,
      });
      const gemX = Math.min(0.86, halfWidth + 0.28);
      for (const side of [-1, 1]) {
        gems.push({ id: gemId++, x: side * gemX, z: z - 4, collected: false });
        gems.push({ id: gemId++, x: side * gemX, z, collected: false });
      }
    } else if (roll < 0.58) {
      const halfWidth = 0.32 + rng() * 0.1;
      obstacles.push({
        id: obsId++,
        kind: 'split_beam',
        z,
        depth: 3.6,
        halfWidth,
        gapHalf: 1,
        height: 1.15,
        moveAmp: 0,
        moveSpeed: 0,
        movePhase: 0,
        passed: false,
        hit: false,
      });
      const gemX = Math.min(0.86, halfWidth + 0.26);
      gems.push({ id: gemId++, x: -gemX, z, collected: false });
      gems.push({ id: gemId++, x: gemX, z, collected: false });
    } else if (roll < 0.82) {
      const gapHalf = 0.44 + rng() * 0.1;
      obstacles.push({
        id: obsId++,
        kind: 'side_gates',
        z,
        depth: 2.1,
        halfWidth: 0,
        gapHalf,
        height: 2.25,
        moveAmp: 0,
        moveSpeed: 0,
        movePhase: 0,
        passed: false,
        hit: false,
      });
      gems.push({ id: gemId++, x: 0, z: z - 4, collected: false });
      gems.push({ id: gemId++, x: 0, z, collected: false });
    } else {
      const gapHalf = 0.48 + rng() * 0.08;
      obstacles.push({
        id: obsId++,
        kind: 'moving_gate',
        z,
        depth: 2.0,
        halfWidth: 0,
        gapHalf,
        height: 2.2,
        moveAmp: 0.16,
        moveSpeed: 2.1 + rng() * 0.9,
        movePhase: rng() * Math.PI * 2,
        passed: false,
        hit: false,
      });
      gems.push({ id: gemId++, x: 0, z, collected: false });
    }
  }

  return {
    levelNumber: 0,
    isDaily: true,
    dailyDateKey: dateKey,
    seed,
    length,
    speed,
    palette: DAILY_PALETTE,
    obstacles,
    gems,
    baseReward: 250,
  };
}
