import { soundFX } from './audio';
import { BOARD_MAP, BoardId, OUTFIT_MAP, OutfitId, TRAIL_MAP, TrailId } from './catalog';
import { GeneratedLevel, TrackObstacle } from './levelGenerator';
import { drawSkaterCharacter } from './skaterRenderer';

export type GamePhase = 'ready' | 'playing' | 'won' | 'failed';

export interface RunResult {
  score: number;
  gems: number;
  timeMs: number;
  isDaily: boolean;
  levelNumber: number;
  dailyDateKey: string;
}

export interface EngineCallbacks {
  onPhaseChange: (phase: GamePhase) => void;
  onHudTick: (progress: number, gems: number, score: number, combo: number) => void;
  onWin: (result: RunResult) => void;
  onFail: () => void;
  onFirstInteract?: () => void;
}

interface TrailParticle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  maxLife: number;
  size: number;
  color: string;
  rotation: number;
  vr: number;
  shape: 'dot' | 'spark' | 'ribbon' | 'crystal' | 'star' | 'aurora';
}

interface ShatterShard {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  color: string;
  rotation: number;
  vr: number;
  life: number;
  maxLife: number;
}

interface ConfettiPiece {
  x: number;
  y: number;
  vx: number;
  vy: number;
  w: number;
  h: number;
  color: string;
  angle: number;
  spin: number;
  life: number;
}

interface PopText {
  x: number;
  y: number;
  text: string;
  color: string;
  life: number;
  maxLife: number;
}

const CONFETTI_COLORS = ['#F43F5E', '#FBBF24', '#34D399', '#38BDF8', '#A78BFA', '#FB923C', '#FFFFFF'];

export class StrideSkyEngine {
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private callbacks: EngineCallbacks;

  private level: GeneratedLevel;
  private outfitId: OutfitId = 'breeze';
  private boardId: BoardId = 'cloud';
  private trailId: TrailId = 'mist';
  private hasDailyAura = false;

  private phase: GamePhase = 'ready';
  private rafId: number | null = null;
  private lastTs = 0;
  private time = 0;
  private runElapsedMs = 0;

  private width = 1;
  private height = 1;
  private dpr = 1;

  // Player state
  private z = 0;
  /** Target stance 0 (narrow together) to 1 (wide split) */
  private targetStance = 0.25;
  private stance = 0.25;
  private prevStance = 0.25;
  private boostTimer = 0;
  private hitstopTimer = 0;
  private shakeTimer = 0;
  private shakeIntensity = 0;

  private gemsCollected = 0;
  private combo = 0;
  private comboDecay = 0;
  private score = 0;
  private lastHudPush = 0;

  // Particle systems
  private trailParticles: TrailParticle[] = [];
  private trailAccum = 0;
  private shards: ShatterShard[] = [];
  private confetti: ConfettiPiece[] = [];
  private popTexts: PopText[] = [];
  private speedLines: { x: number; y: number; len: number; speed: number; alpha: number }[] = [];

  // Input tracking
  private activePointerId: number | null = null;
  private pointerLastX = 0;
  private pointerDownX = 0;
  private keysDown = new Set<string>();
  private inputLocked = false;

  constructor(canvas: HTMLCanvasElement, initialLevel: GeneratedLevel, callbacks: EngineCallbacks) {
    this.canvas = canvas;
    const context = canvas.getContext('2d');
    if (!context) throw new Error('Could not initialize 2D canvas context');
    this.ctx = context;
    this.callbacks = callbacks;
    this.level = initialLevel;

    for (let i = 0; i < 28; i++) {
      this.speedLines.push({
        x: Math.random(),
        y: Math.random(),
        len: 40 + Math.random() * 90,
        speed: 0.7 + Math.random() * 0.9,
        alpha: 0.08 + Math.random() * 0.16,
      });
    }

    this.resize();
    this.bindEvents();
    this.startLoop();
  }

  public setCosmetics(outfitId: OutfitId, boardId: BoardId, trailId: TrailId, hasDailyAura = false) {
    this.outfitId = outfitId;
    this.boardId = boardId;
    this.trailId = trailId;
    this.hasDailyAura = hasDailyAura;
  }

  public setInputLocked(locked: boolean) {
    this.inputLocked = locked;
    if (locked) {
      this.activePointerId = null;
      this.keysDown.clear();
    }
  }

  public loadLevel(level: GeneratedLevel, autoStart = false) {
    this.level = {
      ...level,
      obstacles: level.obstacles.map((o) => ({ ...o, passed: false, hit: false })),
      gems: level.gems.map((g) => ({ ...g, collected: false })),
    };
    this.z = 0;
    this.targetStance = 0.25;
    this.stance = 0.25;
    this.prevStance = 0.25;
    this.boostTimer = 0;
    this.hitstopTimer = 0;
    this.shakeTimer = 0;
    this.runElapsedMs = 0;
    this.gemsCollected = 0;
    this.combo = 0;
    this.comboDecay = 0;
    this.score = 0;
    this.trailParticles = [];
    this.shards = [];
    this.confetti = [];
    this.popTexts = [];

    this.phase = autoStart ? 'playing' : 'ready';
    this.callbacks.onPhaseChange(this.phase);
    this.callbacks.onHudTick(0, 0, 0, 0);
    if (autoStart) {
      soundFX.playStart();
    }
  }

  public startRun() {
    if (this.phase === 'ready') {
      this.phase = 'playing';
      this.callbacks.onPhaseChange('playing');
      this.callbacks.onFirstInteract?.();
      soundFX.playStart();
    }
  }

  public setStance(value: number) {
    this.targetStance = Math.max(0, Math.min(1, value));
  }

  public getStance(): number {
    return this.stance;
  }

  public getPhase(): GamePhase {
    return this.phase;
  }

  private getCurrentObstacleOffset(obs: TrackObstacle): number {
    if (obs.kind !== 'moving_gate') return 0;
    return Math.sin(this.time * obs.moveSpeed + obs.movePhase) * obs.moveAmp;
  }

  private getLegHalfSpread(stance: number): number {
    // Track normalized coordinates: edge is ±1.0
    return 0.14 + stance * 0.72;
  }

  private resize = () => {
    const rect = this.canvas.parentElement?.getBoundingClientRect();
    const w = Math.max(1, Math.floor(rect?.width ?? window.innerWidth));
    const h = Math.max(1, Math.floor(rect?.height ?? window.innerHeight));
    this.dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.width = w;
    this.height = h;
    this.canvas.width = Math.floor(w * this.dpr);
    this.canvas.height = Math.floor(h * this.dpr);
    this.ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
  };

  private handlePointerDown = (e: PointerEvent) => {
    if (this.inputLocked) return;
    if (this.phase === 'failed') {
      this.loadLevel(this.level, true);
      return;
    }
    if (this.phase === 'won') {
      return;
    }
    this.activePointerId = e.pointerId;
    this.pointerLastX = e.clientX;
    this.pointerDownX = e.clientX;
    try {
      this.canvas.setPointerCapture(e.pointerId);
    } catch {
      // Ignore synthetic events
    }
    if (this.phase === 'ready') {
      this.startRun();
    }
  };

  private handlePointerMove = (e: PointerEvent) => {
    if (this.inputLocked) return;
    if (this.activePointerId !== e.pointerId) return;
    const dx = e.clientX - this.pointerLastX;
    this.pointerLastX = e.clientX;
    const sensitivity = Math.max(190, Math.min(340, this.width * 0.42));
    this.targetStance = Math.max(0, Math.min(1, this.targetStance + dx / sensitivity));
    if (Math.abs(e.clientX - this.pointerDownX) > 4 && this.phase === 'ready') {
      this.startRun();
    }
  };

  private handlePointerUp = (e: PointerEvent) => {
    if (this.activePointerId === e.pointerId) {
      this.activePointerId = null;
    }
  };

  private handleKeyDown = (e: KeyboardEvent) => {
    if (this.inputLocked) return;
    const target = e.target as HTMLElement | null;
    if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA')) return;

    const code = e.code;
    if (['ArrowLeft', 'ArrowRight', 'KeyA', 'KeyD', 'Space', 'Enter'].includes(code)) {
      e.preventDefault();
    }
    this.keysDown.add(code);

    if (this.phase === 'ready' && ['ArrowLeft', 'ArrowRight', 'KeyA', 'KeyD', 'Space', 'Enter', 'ArrowUp', 'KeyW'].includes(code)) {
      this.startRun();
    } else if (this.phase === 'failed' && (code === 'Space' || code === 'Enter' || code === 'KeyR')) {
      this.loadLevel(this.level, true);
    }
  };

  private handleKeyUp = (e: KeyboardEvent) => {
    this.keysDown.delete(e.code);
  };

  private bindEvents() {
    window.addEventListener('resize', this.resize);
    window.addEventListener('keydown', this.handleKeyDown, { passive: false });
    window.addEventListener('keyup', this.handleKeyUp);
    this.canvas.addEventListener('pointerdown', this.handlePointerDown);
    window.addEventListener('pointermove', this.handlePointerMove);
    window.addEventListener('pointerup', this.handlePointerUp);
    window.addEventListener('pointercancel', this.handlePointerUp);
  }

  public destroy() {
    if (this.rafId !== null) cancelAnimationFrame(this.rafId);
    window.removeEventListener('resize', this.resize);
    window.removeEventListener('keydown', this.handleKeyDown);
    window.removeEventListener('keyup', this.handleKeyUp);
    this.canvas.removeEventListener('pointerdown', this.handlePointerDown);
    window.removeEventListener('pointermove', this.handlePointerMove);
    window.removeEventListener('pointerup', this.handlePointerUp);
    window.removeEventListener('pointercancel', this.handlePointerUp);
  }

  private startLoop() {
    this.lastTs = performance.now();
    const tick = (now: number) => {
      const dt = Math.min(0.05, Math.max(0.001, (now - this.lastTs) / 1000));
      this.lastTs = now;
      this.update(dt, now);
      this.render();
      this.rafId = requestAnimationFrame(tick);
    };
    this.rafId = requestAnimationFrame(tick);
  }

  // Projection helper: maps normalized track coords (x in [-1.5..1.5], y >= 0, relZ > 0) to screen
  private project(x: number, y: number, relZ: number, fovBoost = 0) {
    const horizonY = this.height * 0.34;
    const camZ = -9.5;
    const depth = relZ - camZ;
    const clampedDepth = Math.max(1.2, depth);
    const focal = Math.min(this.width * 0.88, this.height * 1.12) * (1 - fovBoost * 0.08);
    const trackHalfWorld = 2.75;
    const camHeight = 4.9;
    const perspective = focal / clampedDepth;
    const px = this.width * 0.5 + x * trackHalfWorld * perspective;
    const py = horizonY + (camHeight - y) * perspective * 0.62;
    return { x: px, y: py, scale: perspective / 28, depth: clampedDepth };
  }

  private spawnTrail(groundX: number, groundY: number, scale: number, spreadPx: number) {
    const trail = TRAIL_MAP[this.trailId];
    for (const dir of [-1, 1]) {
      const color = trail.colors[Math.floor(Math.random() * trail.colors.length)];
      this.trailParticles.push({
        x: groundX + dir * spreadPx + (Math.random() - 0.5) * 6,
        y: groundY - 2,
        vx: dir * (12 + Math.random() * 24) + (Math.random() - 0.5) * 14,
        vy: 55 + Math.random() * 85,
        life: 0,
        maxLife: trail.shape === 'ribbon' ? 0.42 : trail.shape === 'aurora' ? 0.58 : 0.46,
        size: (trail.shape === 'ribbon' ? 14 : 6 + Math.random() * 5) * Math.max(0.7, scale),
        color,
        rotation: Math.random() * Math.PI * 2,
        vr: (Math.random() - 0.5) * 6,
        shape: trail.shape,
      });
    }
    if (this.trailParticles.length > 180) {
      this.trailParticles.splice(0, this.trailParticles.length - 180);
    }
  }

  private spawnShatter(cx: number, cy: number) {
    const outfit = OUTFIT_MAP[this.outfitId];
    const palette = this.level.palette;
    const colors = [outfit.jacket, outfit.scarf, outfit.accent, palette.obstacleMain, '#FFFFFF'];
    for (let i = 0; i < 34; i++) {
      const angle = Math.random() * Math.PI * 2;
      const spd = 140 + Math.random() * 360;
      this.shards.push({
        x: cx + (Math.random() - 0.5) * 32,
        y: cy - 30 + (Math.random() - 0.5) * 40,
        vx: Math.cos(angle) * spd,
        vy: Math.sin(angle) * spd - 140,
        size: 6 + Math.random() * 14,
        color: colors[i % colors.length],
        rotation: Math.random() * Math.PI * 2,
        vr: (Math.random() - 0.5) * 16,
        life: 0,
        maxLife: 0.75 + Math.random() * 0.55,
      });
    }
  }

  private spawnConfetti() {
    for (let i = 0; i < 120; i++) {
      const angle = -Math.PI / 2 + (Math.random() - 0.5) * 1.45;
      const spd = 240 + Math.random() * 520;
      this.confetti.push({
        x: this.width * (0.3 + Math.random() * 0.4),
        y: this.height * 0.52,
        vx: Math.cos(angle) * spd,
        vy: Math.sin(angle) * spd - 90,
        w: 7 + Math.random() * 7,
        h: 11 + Math.random() * 9,
        color: CONFETTI_COLORS[i % CONFETTI_COLORS.length],
        angle: Math.random() * Math.PI * 2,
        spin: (Math.random() - 0.5) * 12,
        life: 0,
      });
    }
  }

  private spawnPopText(x: number, y: number, text: string, color: string) {
    this.popTexts.push({ x, y, text, color, life: 0, maxLife: 0.72 });
  }

  private update(dt: number, now: number) {
    this.time += dt;

    if (this.hitstopTimer > 0) {
      this.hitstopTimer = Math.max(0, this.hitstopTimer - dt);
      return;
    }

    if (this.shakeTimer > 0) {
      this.shakeTimer = Math.max(0, this.shakeTimer - dt);
    }

    // Keyboard stance control
    const widen = this.keysDown.has('ArrowRight') || this.keysDown.has('KeyD');
    const narrow = this.keysDown.has('ArrowLeft') || this.keysDown.has('KeyA');
    if (widen && !narrow) {
      this.targetStance = Math.min(1, this.targetStance + dt * 2.15);
    } else if (narrow && !widen) {
      this.targetStance = Math.max(0, this.targetStance - dt * 2.15);
    }

    // Responsive smooth interpolation
    this.prevStance = this.stance;
    const lerp = 1 - Math.exp(-dt * 16);
    this.stance += (this.targetStance - this.stance) * lerp;

    // Trail & particles update
    const skaterProj = this.project(0, 0, 0, this.boostTimer > 0 ? 1 : 0);
    const scale = Math.max(0.75, Math.min(1.4, this.height / 760));

    if (this.phase === 'playing') {
      this.runElapsedMs += dt * 1000;
      if (this.boostTimer > 0) this.boostTimer = Math.max(0, this.boostTimer - dt);
      if (this.comboDecay > 0) {
        this.comboDecay -= dt;
        if (this.comboDecay <= 0) this.combo = 0;
      }

      const speedMult = this.boostTimer > 0 ? 1.52 : 1;
      const dz = this.level.speed * speedMult * dt;
      this.z += dz;

      // Continuous score accrual for gliding distance
      this.score += dz * (this.boostTimer > 0 ? 1.8 : 1.0);

      // Trail emission
      this.trailAccum += dt * (this.boostTimer > 0 ? 55 : 32);
      const legSpreadPx = (16 + this.stance * 62) * scale;
      while (this.trailAccum >= 1) {
        this.trailAccum -= 1;
        this.spawnTrail(skaterProj.x, skaterProj.y, scale, legSpreadPx);
      }

      // Check gem collection
      const legPos = this.getLegHalfSpread(this.stance);
      for (const gem of this.level.gems) {
        if (gem.collected) continue;
        const relZ = gem.z - this.z;
        if (Math.abs(relZ) < 2.2) {
          const distLeft = Math.abs(gem.x - -legPos);
          const distRight = Math.abs(gem.x - legPos);
          const distBody = Math.abs(gem.x);
          if (Math.min(distLeft, distRight, distBody) < 0.28) {
            gem.collected = true;
            this.gemsCollected += 1;
            this.combo += 1;
            this.comboDecay = 2.6;
            const bonus = 10 + Math.min(25, this.combo * 2);
            this.score += bonus;
            soundFX.playGem(this.combo);
            const gProj = this.project(gem.x, 0.85, Math.max(0.5, relZ));
            this.spawnPopText(gProj.x, gProj.y - 16, `+${bonus}`, this.level.palette.gemHighlight);
          }
        }
      }

      // Check obstacle collisions & boosts
      for (const obs of this.level.obstacles) {
        const relZ = obs.z - this.z;
        const halfDepth = obs.depth * 0.5;

        if (obs.kind === 'boost_pad') {
          if (!obs.passed && relZ < halfDepth && relZ > -halfDepth) {
            obs.passed = true;
            this.boostTimer = 1.65;
            this.score += 35;
            soundFX.playBoost();
            this.spawnPopText(skaterProj.x, skaterProj.y - 115 * scale, 'BOOST!', this.level.palette.boostColor);
          }
          continue;
        }

        // Fair forgiving collision slice
        if (!obs.hit && relZ < halfDepth * 0.7 && relZ > -halfDepth * 0.6) {
          const legX = this.getLegHalfSpread(this.stance);
          const legRadius = 0.08;
          let collided = false;

          if (obs.kind === 'center_block' || obs.kind === 'split_beam') {
            // Hits if either inner leg touches [-halfWidth, +halfWidth]
            if (legX - legRadius < obs.halfWidth) {
              collided = true;
            }
          } else if (obs.kind === 'side_gates' || obs.kind === 'moving_gate') {
            const offset = this.getCurrentObstacleOffset(obs);
            const leftWall = -obs.gapHalf + offset;
            const rightWall = obs.gapHalf + offset;
            // Hits if left skate crosses left wall OR right skate crosses right wall
            if (-legX - legRadius < leftWall || legX + legRadius > rightWall) {
              collided = true;
            }
          }

          if (collided) {
            obs.hit = true;
            this.phase = 'failed';
            this.hitstopTimer = 0.045;
            this.shakeTimer = 0.36;
            this.shakeIntensity = 13;
            soundFX.playShatter();
            this.spawnShatter(skaterProj.x, skaterProj.y - 36 * scale);
            this.callbacks.onPhaseChange('failed');
            this.callbacks.onFail();
            return;
          }
        }

        if (!obs.passed && relZ < -halfDepth) {
          obs.passed = true;
          this.score += 18;
          soundFX.playPass();
        }
      }

      // Check finish line!
      if (this.z >= this.level.length) {
        this.z = this.level.length;
        this.phase = 'won';
        this.spawnConfetti();
        soundFX.playWin(this.level.isDaily);

        const finalScore = Math.round(this.score + this.level.baseReward + this.gemsCollected * 12);
        this.callbacks.onHudTick(1, this.gemsCollected, finalScore, this.combo);
        this.callbacks.onPhaseChange('won');
        this.callbacks.onWin({
          score: finalScore,
          gems: this.gemsCollected,
          timeMs: Math.max(1000, Math.round(this.runElapsedMs)),
          isDaily: this.level.isDaily,
          levelNumber: this.level.levelNumber,
          dailyDateKey: this.level.dailyDateKey,
        });
        return;
      }

      if (now - this.lastHudPush > 60) {
        this.lastHudPush = now;
        this.callbacks.onHudTick(
          Math.max(0, Math.min(1, this.z / this.level.length)),
          this.gemsCollected,
          Math.round(this.score),
          this.combo
        );
      }
    }

    // Update trail particles
    for (let i = this.trailParticles.length - 1; i >= 0; i--) {
      const p = this.trailParticles[i];
      p.life += dt;
      if (p.life >= p.maxLife) {
        this.trailParticles.splice(i, 1);
        continue;
      }
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.rotation += p.vr * dt;
    }

    // Update shatter shards
    for (let i = this.shards.length - 1; i >= 0; i--) {
      const s = this.shards[i];
      s.life += dt;
      if (s.life >= s.maxLife) {
        this.shards.splice(i, 1);
        continue;
      }
      s.x += s.vx * dt;
      s.y += s.vy * dt;
      s.vy += 680 * dt;
      s.rotation += s.vr * dt;
    }

    // Update confetti
    for (let i = this.confetti.length - 1; i >= 0; i--) {
      const c = this.confetti[i];
      c.life += dt;
      if (c.life > 4.2 || c.y > this.height + 60) {
        this.confetti.splice(i, 1);
        continue;
      }
      c.x += c.vx * dt;
      c.y += c.vy * dt;
      c.vy += 420 * dt;
      c.vx *= 0.99;
      c.angle += c.spin * dt;
    }

    // Update floating pop text
    for (let i = this.popTexts.length - 1; i >= 0; i--) {
      const t = this.popTexts[i];
      t.life += dt;
      if (t.life >= t.maxLife) {
        this.popTexts.splice(i, 1);
        continue;
      }
      t.y -= 58 * dt;
    }
  }

  private render() {
    const ctx = this.ctx;
    const w = this.width;
    const h = this.height;
    const pal = this.level.palette;
    const fovBoost = this.boostTimer > 0 ? Math.min(1, this.boostTimer * 2.2) : 0;

    ctx.save();
    if (this.shakeTimer > 0) {
      const amt = this.shakeIntensity * (this.shakeTimer / 0.36);
      ctx.translate((Math.random() - 0.5) * amt * 2, (Math.random() - 0.5) * amt * 2);
    }

    // 1. Sky gradient
    const horizonY = h * 0.34;
    const skyGrad = ctx.createLinearGradient(0, 0, 0, h);
    skyGrad.addColorStop(0, pal.skyTop);
    skyGrad.addColorStop(0.32, pal.skyMid);
    skyGrad.addColorStop(0.54, pal.skyBottom);
    skyGrad.addColorStop(1, pal.skyTop);
    ctx.fillStyle = skyGrad;
    ctx.fillRect(0, 0, w, h);

    // 2. Subtle sun / moon glow
    const sunX = w * 0.5;
    const sunY = horizonY - Math.min(w, h) * 0.06;
    const sunR = Math.min(w, h) * 0.13;
    const glow = ctx.createRadialGradient(sunX, sunY, sunR * 0.15, sunX, sunY, sunR * 3.1);
    glow.addColorStop(0, pal.sunGlow);
    glow.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(sunX, sunY, sunR * 3.1, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = pal.sunColor;
    ctx.beginPath();
    ctx.arc(sunX, sunY, sunR * 0.65, 0, Math.PI * 2);
    ctx.fill();

    // 3. Drifting cloud ribbons (parallax)
    ctx.fillStyle = pal.cloudColor;
    for (let i = 0; i < 6; i++) {
      const cx = ((i * 290 + this.time * (8 + (i % 3) * 4)) % (w + 360)) - 180;
      const cy = h * (0.09 + (i % 3) * 0.065);
      const cw = 130 + (i % 3) * 55;
      const ch = 16 + (i % 2) * 8;
      ctx.beginPath();
      ctx.roundRect(cx, cy, cw, ch, ch / 2);
      ctx.fill();
    }

    // 4. Layered geometric mountains along horizon
    this.drawMountainRange(ctx, w, horizonY + 8, 68, pal.mountainFar, 0.0022, 0.6);
    this.drawMountainRange(ctx, w, horizonY + 20, 44, pal.mountainNear, 0.0038, 2.2);

    // 5. Elevated sky track surface (perspective strip segments)
    const drawFar = 165;
    const drawNear = -8;
    const segLen = 10;
    const firstSeg = Math.floor((this.z + drawNear) / segLen);
    const lastSeg = Math.ceil((this.z + Math.min(drawFar, this.level.length - this.z + 24)) / segLen);

    for (let s = lastSeg; s >= firstSeg; s--) {
      const z0 = Math.max(drawNear, s * segLen - this.z);
      const z1 = Math.min(drawFar, (s + 1) * segLen - this.z);
      if (z1 <= z0) continue;

      const worldZ0 = s * segLen;
      const isFinishBand = worldZ0 >= this.level.length && worldZ0 < this.level.length + segLen * 2;
      const pL0 = this.project(-1.05, 0, z0, fovBoost);
      const pR0 = this.project(1.05, 0, z0, fovBoost);
      const pR1 = this.project(1.05, 0, z1, fovBoost);
      const pL1 = this.project(-1.05, 0, z1, fovBoost);

      // Under-track drop side skirt for floating sky feel
      const skirtDrop = 0.72;
      const sL0 = this.project(-1.08, -skirtDrop, z0, fovBoost);
      const sR0 = this.project(1.08, -skirtDrop, z0, fovBoost);
      const sR1 = this.project(1.08, -skirtDrop, z1, fovBoost);
      const sL1 = this.project(-1.08, -skirtDrop, z1, fovBoost);

      ctx.fillStyle = pal.trackEdge;
      ctx.beginPath();
      ctx.moveTo(pL0.x, pL0.y);
      ctx.lineTo(pL1.x, pL1.y);
      ctx.lineTo(sL1.x, sL1.y);
      ctx.lineTo(sL0.x, sL0.y);
      ctx.closePath();
      ctx.fill();

      ctx.beginPath();
      ctx.moveTo(pR0.x, pR0.y);
      ctx.lineTo(pR1.x, pR1.y);
      ctx.lineTo(sR1.x, sR1.y);
      ctx.lineTo(sR0.x, sR0.y);
      ctx.closePath();
      ctx.fill();

      // Main deck surface
      ctx.fillStyle = isFinishBand ? '#111827' : s % 2 === 0 ? pal.trackTop : pal.trackAlt;
      ctx.beginPath();
      ctx.moveTo(pL0.x, pL0.y);
      ctx.lineTo(pR0.x, pR0.y);
      ctx.lineTo(pR1.x, pR1.y);
      ctx.lineTo(pL1.x, pL1.y);
      ctx.closePath();
      ctx.fill();

      // Checkered finish tiles
      if (isFinishBand) {
        const cols = 8;
        for (let c = 0; c < cols; c++) {
          if ((c + s) % 2 !== 0) continue;
          const xA = -1 + (c * 2) / cols;
          const xB = -1 + ((c + 1) * 2) / cols;
          const c0 = this.project(xA, 0.01, z0, fovBoost);
          const c1 = this.project(xB, 0.01, z0, fovBoost);
          const c2 = this.project(xB, 0.01, z1, fovBoost);
          const c3 = this.project(xA, 0.01, z1, fovBoost);
          ctx.fillStyle = '#FFFFFF';
          ctx.beginPath();
          ctx.moveTo(c0.x, c0.y);
          ctx.lineTo(c1.x, c1.y);
          ctx.lineTo(c2.x, c2.y);
          ctx.lineTo(c3.x, c3.y);
          ctx.closePath();
          ctx.fill();
        }
      } else {
        // Center dashed guide stripe
        const m0 = this.project(-0.025, 0.005, z0 + 0.6, fovBoost);
        const m1 = this.project(0.025, 0.005, z0 + 0.6, fovBoost);
        const m2 = this.project(0.025, 0.005, Math.min(z1 - 0.6, z0 + segLen * 0.62), fovBoost);
        const m3 = this.project(-0.025, 0.005, Math.min(z1 - 0.6, z0 + segLen * 0.62), fovBoost);
        ctx.fillStyle = pal.centerLine;
        ctx.beginPath();
        ctx.moveTo(m0.x, m0.y);
        ctx.lineTo(m1.x, m1.y);
        ctx.lineTo(m2.x, m2.y);
        ctx.lineTo(m3.x, m3.y);
        ctx.closePath();
        ctx.fill();
      }

      // Crisp edge guard rails
      ctx.strokeStyle = pal.trackRail;
      ctx.lineWidth = Math.max(1.2, 3.2 * Math.min(1, 20 / Math.max(6, z0 + 10)));
      ctx.beginPath();
      ctx.moveTo(pL0.x, pL0.y);
      ctx.lineTo(pL1.x, pL1.y);
      ctx.moveTo(pR0.x, pR0.y);
      ctx.lineTo(pR1.x, pR1.y);
      ctx.stroke();
    }

    // Horizon mist blend so distant track melts into the sky
    const fogGrad = ctx.createLinearGradient(0, horizonY - 8, 0, horizonY + 80);
    fogGrad.addColorStop(0, pal.fogColor);
    fogGrad.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = fogGrad;
    ctx.fillRect(0, horizonY - 8, w, 88);

    // 6. Subtle ground stance rail preview directly under skater
    if (this.phase !== 'failed') {
      const legPos = this.getLegHalfSpread(this.stance);
      for (const dir of [-1, 1]) {
        const gNear = this.project(dir * legPos, 0.015, 0, fovBoost);
        const gFar = this.project(dir * legPos, 0.015, 18, fovBoost);
        ctx.strokeStyle = OUTFIT_MAP[this.outfitId].accent;
        ctx.globalAlpha = 0.28;
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.moveTo(gNear.x, gNear.y);
        ctx.lineTo(gFar.x, gFar.y);
        ctx.stroke();
      }
      ctx.globalAlpha = 1;
    }

    // 7. Collect drawable 3D entities (obstacles, gems, finish arch) sorted back-to-front
    type DrawItem = { relZ: number; draw: () => void };
    const queue: DrawItem[] = [];

    // Finish line arch
    const finishRelZ = this.level.length - this.z;
    if (finishRelZ > -6 && finishRelZ < drawFar) {
      queue.push({
        relZ: finishRelZ,
        draw: () => this.drawFinishArch(ctx, finishRelZ, fovBoost),
      });
    }

    // Obstacles
    for (const obs of this.level.obstacles) {
      const relZ = obs.z - this.z;
      if (relZ < -5 || relZ > drawFar) continue;
      queue.push({
        relZ,
        draw: () => this.drawObstacle(ctx, obs, relZ, fovBoost),
      });
    }

    // Gems
    for (const gem of this.level.gems) {
      if (gem.collected) continue;
      const relZ = gem.z - this.z;
      if (relZ < -2 || relZ > drawFar) continue;
      queue.push({
        relZ,
        draw: () => this.drawGem(ctx, gem.x, relZ, fovBoost),
      });
    }

    queue.sort((a, b) => b.relZ - a.relZ);
    for (const item of queue) item.draw();

    // 8. Skate trail particles behind skater
    this.drawTrailParticles(ctx);

    // 9. Skater character (drawn unless shattered)
    if (this.phase !== 'failed') {
      const skaterProj = this.project(0, 0, 0, fovBoost);
      const skaterScale = Math.max(0.72, Math.min(1.38, h / 720));
      const tilt = (this.stance - this.prevStance) * 8;
      drawSkaterCharacter({
        ctx,
        centerX: skaterProj.x,
        groundY: skaterProj.y,
        scale: skaterScale,
        stance: this.stance,
        time: this.time,
        speedRatio: this.phase === 'playing' ? (this.boostTimer > 0 ? 1 : 0.65) : 0.15,
        outfit: OUTFIT_MAP[this.outfitId],
        board: BOARD_MAP[this.boardId],
        trail: TRAIL_MAP[this.trailId],
        showAura: this.hasDailyAura || this.level.isDaily,
        tilt: Math.max(-1, Math.min(1, tilt)),
      });
    }

    // 10. Speed lines during play / boost
    if (this.phase === 'playing' && (this.boostTimer > 0 || this.level.speed > 26)) {
      const strength = this.boostTimer > 0 ? 1 : 0.35;
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.5)';
      ctx.lineWidth = 2;
      for (const line of this.speedLines) {
        const yPos = ((line.y + this.time * line.speed * (1.2 + strength)) % 1) * h;
        const xPos = line.x < 0.5 ? line.x * w * 0.42 : w - (1 - line.x) * w * 0.42;
        ctx.globalAlpha = line.alpha * strength;
        ctx.beginPath();
        ctx.moveTo(xPos, yPos);
        ctx.lineTo(xPos, yPos + line.len);
        ctx.stroke();
      }
      ctx.globalAlpha = 1;
    }

    // 11. Shatter shards
    for (const s of this.shards) {
      const alpha = Math.max(0, 1 - s.life / s.maxLife);
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.translate(s.x, s.y);
      ctx.rotate(s.rotation);
      ctx.fillStyle = s.color;
      ctx.beginPath();
      ctx.moveTo(0, -s.size);
      ctx.lineTo(s.size * 0.72, s.size * 0.35);
      ctx.lineTo(-s.size * 0.55, s.size * 0.78);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }

    // 12. Victory confetti
    for (const c of this.confetti) {
      ctx.save();
      ctx.translate(c.x, c.y);
      ctx.rotate(c.angle);
      ctx.fillStyle = c.color;
      ctx.fillRect(-c.w / 2, -c.h / 2, c.w, c.h);
      ctx.restore();
    }

    // 13. Floating score pop texts
    ctx.textAlign = 'center';
    ctx.font = '800 18px "Avenir Next", system-ui, sans-serif';
    for (const t of this.popTexts) {
      const alpha = Math.max(0, 1 - t.life / t.maxLife);
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.fillStyle = 'rgba(15, 23, 42, 0.5)';
      ctx.fillText(t.text, t.x, t.y + 1.5);
      ctx.fillStyle = t.color;
      ctx.fillText(t.text, t.x, t.y);
      ctx.restore();
    }

    ctx.restore();
  }

  private drawMountainRange(
    ctx: CanvasRenderingContext2D,
    w: number,
    baseY: number,
    amp: number,
    color: string,
    freq: number,
    phase: number
  ) {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(0, baseY + 120);
    const step = 36;
    for (let x = 0; x <= w + step; x += step) {
      const peak =
        Math.abs(Math.sin(x * freq + phase)) * amp +
        Math.abs(Math.cos(x * freq * 1.9 + phase * 1.4)) * (amp * 0.45);
      ctx.lineTo(x, baseY - peak);
    }
    ctx.lineTo(w, baseY + 120);
    ctx.closePath();
    ctx.fill();
  }

  private drawBox(
    ctx: CanvasRenderingContext2D,
    x0: number,
    x1: number,
    z0: number,
    z1: number,
    height: number,
    mainColor: string,
    topColor: string,
    sideColor: string,
    stripeColor: string | null,
    fovBoost: number
  ) {
    const fBL = this.project(x0, 0, z0, fovBoost);
    const fBR = this.project(x1, 0, z0, fovBoost);
    const fTR = this.project(x1, height, z0, fovBoost);
    const fTL = this.project(x0, height, z0, fovBoost);

    const bTR = this.project(x1, height, z1, fovBoost);
    const bTL = this.project(x0, height, z1, fovBoost);
    const bBL = this.project(x0, 0, z1, fovBoost);
    const bBR = this.project(x1, 0, z1, fovBoost);

    // Inner side face facing camera center
    if (x0 > 0) {
      ctx.fillStyle = sideColor;
      ctx.beginPath();
      ctx.moveTo(fBL.x, fBL.y);
      ctx.lineTo(bBL.x, bBL.y);
      ctx.lineTo(bTL.x, bTL.y);
      ctx.lineTo(fTL.x, fTL.y);
      ctx.closePath();
      ctx.fill();
    } else if (x1 < 0) {
      ctx.fillStyle = sideColor;
      ctx.beginPath();
      ctx.moveTo(fBR.x, fBR.y);
      ctx.lineTo(bBR.x, bBR.y);
      ctx.lineTo(bTR.x, bTR.y);
      ctx.lineTo(fTR.x, fTR.y);
      ctx.closePath();
      ctx.fill();
    }

    // Top face
    ctx.fillStyle = topColor;
    ctx.beginPath();
    ctx.moveTo(fTL.x, fTL.y);
    ctx.lineTo(fTR.x, fTR.y);
    ctx.lineTo(bTR.x, bTR.y);
    ctx.lineTo(bTL.x, bTL.y);
    ctx.closePath();
    ctx.fill();

    // Front face
    ctx.fillStyle = mainColor;
    ctx.beginPath();
    ctx.moveTo(fBL.x, fBL.y);
    ctx.lineTo(fBR.x, fBR.y);
    ctx.lineTo(fTR.x, fTR.y);
    ctx.lineTo(fTL.x, fTL.y);
    ctx.closePath();
    ctx.fill();

    // High-contrast warning stripe on front face
    if (stripeColor && Math.abs(fBR.x - fBL.x) > 10) {
      const midY0 = fBL.y + (fTL.y - fBL.y) * 0.42;
      const midY1 = fBL.y + (fTL.y - fBL.y) * 0.6;
      ctx.fillStyle = stripeColor;
      ctx.globalAlpha = 0.85;
      ctx.beginPath();
      ctx.moveTo(fBL.x + 2, midY0);
      ctx.lineTo(fBR.x - 2, midY0);
      ctx.lineTo(fBR.x - 2, midY1);
      ctx.lineTo(fBL.x + 2, midY1);
      ctx.closePath();
      ctx.fill();
      ctx.globalAlpha = 1;
    }
  }

  private drawObstacle(ctx: CanvasRenderingContext2D, obs: TrackObstacle, relZ: number, fovBoost: number) {
    const pal = this.level.palette;
    const z0 = Math.max(-2, relZ - obs.depth * 0.5);
    const z1 = relZ + obs.depth * 0.5;
    if (z1 <= 0.2) return;

    if (obs.kind === 'boost_pad') {
      const pL0 = this.project(-obs.halfWidth, 0.02, z0, fovBoost);
      const pR0 = this.project(obs.halfWidth, 0.02, z0, fovBoost);
      const pR1 = this.project(obs.halfWidth, 0.02, z1, fovBoost);
      const pL1 = this.project(-obs.halfWidth, 0.02, z1, fovBoost);

      ctx.fillStyle = pal.boostColor;
      ctx.globalAlpha = 0.28 + Math.sin(this.time * 10) * 0.08;
      ctx.beginPath();
      ctx.moveTo(pL0.x, pL0.y);
      ctx.lineTo(pR0.x, pR0.y);
      ctx.lineTo(pR1.x, pR1.y);
      ctx.lineTo(pL1.x, pL1.y);
      ctx.closePath();
      ctx.fill();
      ctx.globalAlpha = 1;

      // Glowing forward chevrons
      for (let i = 0; i < 3; i++) {
        const cz = z0 + ((i + 0.5) / 3) * (z1 - z0);
        const cL = this.project(-obs.halfWidth * 0.65, 0.03, cz, fovBoost);
        const cR = this.project(obs.halfWidth * 0.65, 0.03, cz, fovBoost);
        const cTip = this.project(0, 0.03, cz + 1.5, fovBoost);
        ctx.strokeStyle = '#FFFFFF';
        ctx.lineWidth = Math.max(2, (cR.x - cL.x) * 0.055);
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(cL.x, cL.y);
        ctx.lineTo(cTip.x, cTip.y);
        ctx.lineTo(cR.x, cR.y);
        ctx.stroke();
      }
      return;
    }

    if (obs.kind === 'center_block' || obs.kind === 'split_beam') {
      this.drawBox(
        ctx,
        -obs.halfWidth,
        obs.halfWidth,
        z0,
        z1,
        obs.height,
        pal.obstacleMain,
        pal.obstacleTop,
        pal.obstacleSide,
        pal.obstacleStripe,
        fovBoost
      );
      // Clear outward chevron cue on ground right before obstacle
      if (relZ > 0 && relZ < 65) {
        const cZ = Math.max(0.5, z0 - 1.8);
        const arrowL = this.project(-obs.halfWidth - 0.16, 0.03, cZ, fovBoost);
        const arrowR = this.project(obs.halfWidth + 0.16, 0.03, cZ, fovBoost);
        ctx.strokeStyle = pal.obstacleTop;
        ctx.globalAlpha = 0.65;
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.moveTo(arrowL.x + 8, arrowL.y - 4);
        ctx.lineTo(arrowL.x, arrowL.y);
        ctx.lineTo(arrowL.x + 8, arrowL.y + 4);
        ctx.moveTo(arrowR.x - 8, arrowR.y - 4);
        ctx.lineTo(arrowR.x, arrowR.y);
        ctx.lineTo(arrowR.x - 8, arrowR.y + 4);
        ctx.stroke();
        ctx.globalAlpha = 1;
      }
      return;
    }

    // side_gates or moving_gate
    const offset = this.getCurrentObstacleOffset(obs);
    const leftEdge = Math.min(-0.14, -obs.gapHalf + offset);
    const rightEdge = Math.max(0.14, obs.gapHalf + offset);

    if (leftEdge > -1.04) {
      this.drawBox(
        ctx,
        -1.04,
        leftEdge,
        z0,
        z1,
        obs.height,
        pal.obstacleMain,
        pal.obstacleTop,
        pal.obstacleSide,
        pal.obstacleStripe,
        fovBoost
      );
    }
    if (rightEdge < 1.04) {
      this.drawBox(
        ctx,
        rightEdge,
        1.04,
        z0,
        z1,
        obs.height,
        pal.obstacleMain,
        pal.obstacleTop,
        pal.obstacleSide,
        pal.obstacleStripe,
        fovBoost
      );
    }
  }

  private drawGem(ctx: CanvasRenderingContext2D, x: number, relZ: number, fovBoost: number) {
    if (relZ < 0.3) return;
    const pal = this.level.palette;
    const bob = Math.sin(this.time * 5 + x * 4 + relZ * 0.25) * 0.16;
    const p = this.project(x, 0.92 + bob, relZ, fovBoost);
    const size = Math.max(3, 12.5 * p.scale * 1.15);

    ctx.save();
    ctx.translate(p.x, p.y);
    ctx.fillStyle = pal.gemColor;
    ctx.beginPath();
    ctx.moveTo(0, -size * 1.2);
    ctx.lineTo(size * 0.78, 0);
    ctx.lineTo(0, size * 1.2);
    ctx.lineTo(-size * 0.78, 0);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = pal.gemHighlight;
    ctx.beginPath();
    ctx.moveTo(0, -size * 1.05);
    ctx.lineTo(size * 0.38, -size * 0.1);
    ctx.lineTo(0, size * 0.15);
    ctx.lineTo(-size * 0.32, -size * 0.2);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  private drawFinishArch(ctx: CanvasRenderingContext2D, relZ: number, fovBoost: number) {
    if (relZ < 0.4) return;
    const pal = this.level.palette;
    const pillarH = 5.4;
    const pColor = this.level.isDaily ? '#FBBF24' : pal.trackRail;
    const accent = this.level.isDaily ? '#FEF08A' : pal.obstacleTop;

    this.drawBox(ctx, -1.16, -0.94, relZ - 0.5, relZ + 0.5, pillarH, pColor, accent, pal.trackEdge, null, fovBoost);
    this.drawBox(ctx, 0.94, 1.16, relZ - 0.5, relZ + 0.5, pillarH, pColor, accent, pal.trackEdge, null, fovBoost);

    // Overhead finish banner beam
    const tl = this.project(-1.18, pillarH + 0.7, relZ - 0.5, fovBoost);
    const tr = this.project(1.18, pillarH + 0.7, relZ - 0.5, fovBoost);
    const br = this.project(1.18, pillarH - 0.6, relZ - 0.5, fovBoost);
    const bl = this.project(-1.18, pillarH - 0.6, relZ - 0.5, fovBoost);

    ctx.fillStyle = this.level.isDaily ? '#111827' : '#0F172A';
    ctx.beginPath();
    ctx.moveTo(tl.x, tl.y);
    ctx.lineTo(tr.x, tr.y);
    ctx.lineTo(br.x, br.y);
    ctx.lineTo(bl.x, bl.y);
    ctx.closePath();
    ctx.fill();

    ctx.strokeStyle = this.level.isDaily ? '#FBBF24' : '#FFFFFF';
    ctx.lineWidth = Math.max(1.5, (tr.x - tl.x) * 0.012);
    ctx.stroke();

    const bannerW = tr.x - tl.x;
    if (bannerW > 60) {
      ctx.fillStyle = this.level.isDaily ? '#FDE047' : '#FFFFFF';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.font = `800 ${Math.max(10, Math.min(28, bannerW * 0.095))}px "Avenir Next", system-ui, sans-serif`;
      ctx.fillText(this.level.isDaily ? 'DAILY FINISH' : 'FINISH', (tl.x + tr.x) / 2, (tl.y + bl.y) / 2);
    }
  }

  private drawTrailParticles(ctx: CanvasRenderingContext2D) {
    for (const p of this.trailParticles) {
      const alpha = Math.max(0, 1 - p.life / p.maxLife);
      ctx.save();
      ctx.globalAlpha = alpha * (p.shape === 'dot' ? 0.55 : 0.88);
      ctx.translate(p.x, p.y);
      ctx.rotate(p.rotation);
      ctx.fillStyle = p.color;

      if (p.shape === 'dot') {
        ctx.beginPath();
        ctx.arc(0, 0, p.size * (0.5 + alpha * 0.5), 0, Math.PI * 2);
        ctx.fill();
      } else if (p.shape === 'spark') {
        ctx.fillRect(-p.size * 0.25, -p.size, p.size * 0.5, p.size * 1.9);
      } else if (p.shape === 'ribbon') {
        ctx.fillRect(-p.size * 0.35, -p.size * 1.2, p.size * 0.7, p.size * 2.4);
      } else if (p.shape === 'crystal') {
        const s = p.size * 0.9;
        ctx.beginPath();
        ctx.moveTo(0, -s);
        ctx.lineTo(s * 0.65, 0);
        ctx.lineTo(0, s);
        ctx.lineTo(-s * 0.65, 0);
        ctx.closePath();
        ctx.fill();
      } else if (p.shape === 'star') {
        const s = p.size;
        ctx.beginPath();
        for (let i = 0; i < 8; i++) {
          const r = i % 2 === 0 ? s : s * 0.36;
          const a = (i * Math.PI) / 4;
          if (i === 0) ctx.moveTo(Math.cos(a) * r, Math.sin(a) * r);
          else ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r);
        }
        ctx.closePath();
        ctx.fill();
      } else {
        // aurora soft glowing orb
        ctx.beginPath();
        ctx.ellipse(0, 0, p.size * 1.15, p.size * 0.65, 0, 0, Math.PI * 2);
        ctx.fill();
      }

      ctx.restore();
    }
  }
}
