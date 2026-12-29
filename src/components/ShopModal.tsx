import { Check, Lock, X } from 'lucide-react';
import React, { useEffect, useRef, useState } from 'react';
import {
  BOARD_MAP,
  BoardId,
  BOARDS,
  OUTFIT_MAP,
  OutfitId,
  OUTFITS,
  TRAIL_MAP,
  TrailId,
  TRAILS,
} from '../game/catalog';
import { drawSkaterCharacter } from '../game/skaterRenderer';

type ShopTab = 'outfits' | 'boards' | 'trails';

interface ShopModalProps {
  open: boolean;
  onClose: () => void;
  points: number;
  unlockedOutfits: OutfitId[];
  unlockedBoards: BoardId[];
  unlockedTrails: TrailId[];
  equippedOutfit: OutfitId;
  equippedBoard: BoardId;
  equippedTrail: TrailId;
  hasDailyAura: boolean;
  onBuyOutfit: (id: OutfitId, price: number) => void;
  onEquipOutfit: (id: OutfitId) => void;
  onBuyBoard: (id: BoardId, price: number) => void;
  onEquipBoard: (id: BoardId) => void;
  onBuyTrail: (id: TrailId, price: number) => void;
  onEquipTrail: (id: TrailId) => void;
}

export const ShopModal: React.FC<ShopModalProps> = ({
  open,
  onClose,
  points,
  unlockedOutfits,
  unlockedBoards,
  unlockedTrails,
  equippedOutfit,
  equippedBoard,
  equippedTrail,
  hasDailyAura,
  onBuyOutfit,
  onEquipOutfit,
  onBuyBoard,
  onEquipBoard,
  onBuyTrail,
  onEquipTrail,
}) => {
  const [tab, setTab] = useState<ShopTab>('outfits');
  const [previewOutfit, setPreviewOutfit] = useState<OutfitId>(equippedOutfit);
  const [previewBoard, setPreviewBoard] = useState<BoardId>(equippedBoard);
  const [previewTrail, setPreviewTrail] = useState<TrailId>(equippedTrail);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    if (open) {
      setPreviewOutfit(equippedOutfit);
      setPreviewBoard(equippedBoard);
      setPreviewTrail(equippedTrail);
    }
  }, [open, equippedOutfit, equippedBoard, equippedTrail]);

  useEffect(() => {
    if (!open || !canvasRef.current) return;
    const canvas = canvasRef.current;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = 220;
    const h = 156;
    canvas.width = w * dpr;
    canvas.height = h * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    let raf = 0;
    let t = 0;
    let last = performance.now();
    const particles: { x: number; y: number; vx: number; vy: number; life: number; max: number; color: string; size: number }[] = [];

    const draw = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      t += dt;

      const trail = TRAIL_MAP[previewTrail];
      const stance = 0.25 + (Math.sin(t * 1.9) * 0.5 + 0.5) * 0.55;
      const spread = (16 + stance * 62) * 0.85;

      // Clean studio sky gradient
      const bg = ctx.createLinearGradient(0, 0, 0, h);
      bg.addColorStop(0, '#1E293B');
      bg.addColorStop(0.65, '#334155');
      bg.addColorStop(1, '#475569');
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, w, h);

      // Subtle floor strip
      ctx.fillStyle = 'rgba(255,255,255,0.12)';
      ctx.beginPath();
      ctx.moveTo(w * 0.25, h * 0.54);
      ctx.lineTo(w * 0.75, h * 0.54);
      ctx.lineTo(w * 0.96, h);
      ctx.lineTo(w * 0.04, h);
      ctx.closePath();
      ctx.fill();

      // Emit preview trail particles
      if (Math.random() < 0.75) {
        for (const dir of [-1, 1]) {
          particles.push({
            x: w / 2 + dir * spread + (Math.random() - 0.5) * 6,
            y: h - 18,
            vx: dir * (6 + Math.random() * 14),
            vy: 28 + Math.random() * 34,
            life: 0,
            max: 0.6,
            color: trail.colors[Math.floor(Math.random() * trail.colors.length)],
            size: trail.shape === 'ribbon' ? 8 : 4 + Math.random() * 3,
          });
        }
      }

      for (let i = particles.length - 1; i >= 0; i--) {
        const p = particles[i];
        p.life += dt;
        if (p.life >= p.max) {
          particles.splice(i, 1);
          continue;
        }
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        const a = 1 - p.life / p.max;
        ctx.save();
        ctx.globalAlpha = a * 0.9;
        ctx.fillStyle = p.color;
        if (trail.shape === 'ribbon' || trail.shape === 'spark') {
          ctx.fillRect(p.x - p.size * 0.25, p.y - p.size * 0.8, p.size * 0.5, p.size * 1.6);
        } else if (trail.shape === 'crystal') {
          ctx.beginPath();
          ctx.moveTo(p.x, p.y - p.size);
          ctx.lineTo(p.x + p.size * 0.7, p.y);
          ctx.lineTo(p.x, p.y + p.size);
          ctx.lineTo(p.x - p.size * 0.7, p.y);
          ctx.closePath();
          ctx.fill();
        } else {
          ctx.beginPath();
          ctx.arc(p.x, p.y, p.size * 0.7, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();
      }

      drawSkaterCharacter({
        ctx,
        centerX: w / 2,
        groundY: h - 18,
        scale: 0.85,
        stance,
        time: t,
        speedRatio: 0.55,
        outfit: OUTFIT_MAP[previewOutfit],
        board: BOARD_MAP[previewBoard],
        showAura: hasDailyAura,
      });

      raf = requestAnimationFrame(draw);
    };

    raf = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(raf);
  }, [open, previewOutfit, previewBoard, previewTrail, hasDailyAura]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-40 flex items-center justify-center bg-slate-950/65 p-4 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        className="animate-pop-in flex max-h-[88dvh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-white/15 bg-slate-900/95 text-slate-100 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-white/10 px-5 py-4">
          <div className="flex items-baseline gap-3">
            <h2 className="text-lg font-semibold tracking-tight text-white">Skater Shop</h2>
            <span className="text-sm font-semibold text-amber-300 tabular-nums">
              {points.toLocaleString()} pts
            </span>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close shop"
            className="flex h-10 w-10 items-center justify-center rounded-lg text-slate-300 transition-colors hover:bg-white/10 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="grid grid-cols-1 gap-4 p-5 sm:grid-cols-[220px_1fr] overflow-y-auto">
          <div className="flex flex-col items-center">
            <canvas
              ref={canvasRef}
              className="h-[156px] w-[220px] rounded-xl border border-white/10 bg-slate-800"
            />
            <div className="mt-3 flex w-full flex-col gap-1 text-center text-xs text-slate-400">
              <span>{OUTFIT_MAP[previewOutfit].name}</span>
              <span>
                {BOARD_MAP[previewBoard].name} · {TRAIL_MAP[previewTrail].name}
              </span>
            </div>
          </div>

          <div className="flex flex-col min-w-0">
            <div className="mb-3 flex items-center gap-1 rounded-lg bg-slate-800/80 p-1">
              {(['outfits', 'boards', 'trails'] as ShopTab[]).map((t) => (
                <button
                  key={t}
                  type="button"
                  onClick={() => setTab(t)}
                  className={`flex-1 whitespace-nowrap rounded-md px-3 py-2 text-xs font-semibold capitalize transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400 ${
                    tab === t ? 'bg-white text-slate-950' : 'text-slate-300 hover:text-white'
                  }`}
                >
                  {t}
                </button>
              ))}
            </div>

            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
              {tab === 'outfits' &&
                OUTFITS.map((item) => {
                  const unlocked = unlockedOutfits.includes(item.id);
                  const equipped = equippedOutfit === item.id;
                  const canAfford = points >= item.price;
                  return (
                    <div
                      key={item.id}
                      onMouseEnter={() => setPreviewOutfit(item.id)}
                      onClick={() => {
                        setPreviewOutfit(item.id);
                        if (unlocked && !equipped) onEquipOutfit(item.id);
                      }}
                      className={`flex cursor-pointer flex-col justify-between rounded-xl border p-3 transition-colors ${
                        equipped
                          ? 'border-amber-400 bg-amber-400/10'
                          : 'border-white/10 bg-slate-800/50 hover:border-white/25'
                      }`}
                    >
                      <div>
                        <div className="flex items-center justify-between gap-2">
                          <span className="truncate text-sm font-semibold text-white">{item.name}</span>
                          <div className="flex shrink-0 gap-1">
                            <span className="h-3.5 w-3.5 rounded-full border border-white/20" style={{ backgroundColor: item.jacket }} />
                            <span className="h-3.5 w-3.5 rounded-full border border-white/20" style={{ backgroundColor: item.scarf }} />
                          </div>
                        </div>
                        <p className="mt-0.5 text-xs text-slate-400">{item.summary}</p>
                      </div>
                      <button
                        type="button"
                        disabled={!unlocked && !canAfford}
                        onClick={(e) => {
                          e.stopPropagation();
                          setPreviewOutfit(item.id);
                          if (unlocked) onEquipOutfit(item.id);
                          else if (canAfford) onBuyOutfit(item.id, item.price);
                        }}
                        className={`mt-3 flex h-9 w-full items-center justify-center gap-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap ${
                          equipped
                            ? 'bg-amber-400 text-slate-950'
                            : unlocked
                              ? 'bg-white/10 text-white hover:bg-white/20'
                              : canAfford
                                ? 'bg-emerald-500 text-slate-950 hover:bg-emerald-400'
                                : 'cursor-not-allowed bg-slate-800 text-slate-500'
                        }`}
                      >
                        {equipped ? (
                          <>
                            <Check className="h-3.5 w-3.5" /> Equipped
                          </>
                        ) : unlocked ? (
                          'Equip'
                        ) : (
                          <>
                            {!canAfford && <Lock className="h-3 w-3" />}
                            <span className="tabular-nums">Buy · {item.price} pts</span>
                          </>
                        )}
                      </button>
                    </div>
                  );
                })}

              {tab === 'boards' &&
                BOARDS.map((item) => {
                  const unlocked = unlockedBoards.includes(item.id);
                  const equipped = equippedBoard === item.id;
                  const canAfford = points >= item.price;
                  return (
                    <div
                      key={item.id}
                      onMouseEnter={() => setPreviewBoard(item.id)}
                      onClick={() => {
                        setPreviewBoard(item.id);
                        if (unlocked && !equipped) onEquipBoard(item.id);
                      }}
                      className={`flex cursor-pointer flex-col justify-between rounded-xl border p-3 transition-colors ${
                        equipped
                          ? 'border-amber-400 bg-amber-400/10'
                          : 'border-white/10 bg-slate-800/50 hover:border-white/25'
                      }`}
                    >
                      <div>
                        <div className="flex items-center justify-between gap-2">
                          <span className="truncate text-sm font-semibold text-white">{item.name}</span>
                          <span
                            className="h-3 w-7 shrink-0 rounded-full border border-white/20"
                            style={{ background: `linear-gradient(90deg, ${item.deckTop}, ${item.trim})` }}
                          />
                        </div>
                        <p className="mt-0.5 text-xs text-slate-400">{item.summary}</p>
                      </div>
                      <button
                        type="button"
                        disabled={!unlocked && !canAfford}
                        onClick={(e) => {
                          e.stopPropagation();
                          setPreviewBoard(item.id);
                          if (unlocked) onEquipBoard(item.id);
                          else if (canAfford) onBuyBoard(item.id, item.price);
                        }}
                        className={`mt-3 flex h-9 w-full items-center justify-center gap-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap ${
                          equipped
                            ? 'bg-amber-400 text-slate-950'
                            : unlocked
                              ? 'bg-white/10 text-white hover:bg-white/20'
                              : canAfford
                                ? 'bg-emerald-500 text-slate-950 hover:bg-emerald-400'
                                : 'cursor-not-allowed bg-slate-800 text-slate-500'
                        }`}
                      >
                        {equipped ? (
                          <>
                            <Check className="h-3.5 w-3.5" /> Equipped
                          </>
                        ) : unlocked ? (
                          'Equip'
                        ) : (
                          <>
                            {!canAfford && <Lock className="h-3 w-3" />}
                            <span className="tabular-nums">Buy · {item.price} pts</span>
                          </>
                        )}
                      </button>
                    </div>
                  );
                })}

              {tab === 'trails' &&
                TRAILS.map((item) => {
                  const unlocked = unlockedTrails.includes(item.id);
                  const equipped = equippedTrail === item.id;
                  const canAfford = points >= item.price;
                  return (
                    <div
                      key={item.id}
                      onMouseEnter={() => setPreviewTrail(item.id)}
                      onClick={() => {
                        setPreviewTrail(item.id);
                        if (unlocked && !equipped) onEquipTrail(item.id);
                      }}
                      className={`flex cursor-pointer flex-col justify-between rounded-xl border p-3 transition-colors ${
                        equipped
                          ? 'border-amber-400 bg-amber-400/10'
                          : 'border-white/10 bg-slate-800/50 hover:border-white/25'
                      }`}
                    >
                      <div>
                        <div className="flex items-center justify-between gap-2">
                          <span className="truncate text-sm font-semibold text-white">{item.name}</span>
                          <span
                            className="h-2.5 w-8 shrink-0 rounded-full"
                            style={{ background: item.previewSwatch }}
                          />
                        </div>
                        <p className="mt-0.5 text-xs text-slate-400">{item.summary}</p>
                      </div>
                      <button
                        type="button"
                        disabled={!unlocked && !canAfford}
                        onClick={(e) => {
                          e.stopPropagation();
                          setPreviewTrail(item.id);
                          if (unlocked) onEquipTrail(item.id);
                          else if (canAfford) onBuyTrail(item.id, item.price);
                        }}
                        className={`mt-3 flex h-9 w-full items-center justify-center gap-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap ${
                          equipped
                            ? 'bg-amber-400 text-slate-950'
                            : unlocked
                              ? 'bg-white/10 text-white hover:bg-white/20'
                              : canAfford
                                ? 'bg-emerald-500 text-slate-950 hover:bg-emerald-400'
                                : 'cursor-not-allowed bg-slate-800 text-slate-500'
                        }`}
                      >
                        {equipped ? (
                          <>
                            <Check className="h-3.5 w-3.5" /> Equipped
                          </>
                        ) : unlocked ? (
                          'Equip'
                        ) : (
                          <>
                            {!canAfford && <Lock className="h-3 w-3" />}
                            <span className="tabular-nums">Buy · {item.price} pts</span>
                          </>
                        )}
                      </button>
                    </div>
                  );
                })}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
