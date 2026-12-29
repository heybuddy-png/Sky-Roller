import { onAuthStateChanged, signInWithPopup, signOut, User } from 'firebase/auth';
import {
  Calendar,
  ChevronRight,
  LogOut,
  RotateCcw,
  ShoppingBag,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { DailyModal } from './components/DailyModal';
import { ErrorBoundary } from './components/ErrorBoundary';
import { LevelSelectorModal } from './components/LevelSelectorModal';
import { ShopModal } from './components/ShopModal';
import { auth, googleProvider } from './firebase/config';
import {
  loadLocalProgress,
  loadMutedPreference,
  PlayerProgress,
  saveCloudProgress,
  saveLocalProgress,
  saveMutedPreference,
  submitDailyScore,
  syncProgressOnSignIn,
} from './firebase/persistence';
import { soundFX } from './game/audio';
import { BoardId, OutfitId, TrailId } from './game/catalog';
import { GamePhase, RunResult, StrideSkyEngine } from './game/engine';
import {
  clampLevel,
  generateDailyChallenge,
  generateLevel,
  getTodayUtcDateKey,
  getYesterdayUtcDateKey,
} from './game/levelGenerator';

type ActiveModal = 'none' | 'shop' | 'levels' | 'daily';

function StrideSkyApp() {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const engineRef = useRef<StrideSkyEngine | null>(null);

  const [progress, setProgress] = useState<PlayerProgress>(() => loadLocalProgress());
  const progressRef = useRef(progress);
  progressRef.current = progress;

  const [muted, setMuted] = useState<boolean>(() => {
    const m = loadMutedPreference();
    soundFX.setMuted(m);
    return m;
  });

  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [authBusy, setAuthBusy] = useState(false);

  const [activeModal, setActiveModal] = useState<ActiveModal>('none');
  const [isDailyMode, setIsDailyMode] = useState(false);
  const [todayKey] = useState<string>(() => getTodayUtcDateKey());
  const [phase, setPhase] = useState<GamePhase>('ready');

  const [trackPct, setTrackPct] = useState(0);
  const [runGems, setRunGems] = useState(0);
  const [runScore, setRunScore] = useState(0);
  const [runCombo, setRunCombo] = useState(0);
  const [lastWin, setLastWin] = useState<{
    result: RunResult;
    pointsEarned: number;
    dailyBonus: number;
    newRecord: boolean;
  } | null>(null);
  const [leaderboardRefresh, setLeaderboardRefresh] = useState(0);

  const hasDailyAura = progress.lastDailyDate === todayKey;

  const commitProgress = useCallback((next: PlayerProgress, pushCloud = true) => {
    progressRef.current = next;
    setProgress(next);
    saveLocalProgress(next);
    if (pushCloud && auth.currentUser?.emailVerified) {
      void saveCloudProgress(next).catch((err) => {
        console.error('Cloud save skipped:', err);
      });
    }
  }, []);

  const handleRunWin = useCallback(
    (result: RunResult) => {
      const prev = progressRef.current;

      if (result.isDaily) {
        const alreadyCompleted = prev.lastDailyDate === result.dailyDateKey;
        const streakContinues = prev.lastDailyDate === getYesterdayUtcDateKey();
        const nextStreak = alreadyCompleted
          ? prev.dailyStreak
          : streakContinues
            ? prev.dailyStreak + 1
            : 1;
        const dailyBonus = alreadyCompleted ? 40 : 250 + Math.min(150, (nextStreak - 1) * 25);
        const pointsEarned = dailyBonus + result.gems * 10;

        const prevBest = prev.localDailyBest[result.dailyDateKey];
        const newRecord =
          !prevBest ||
          result.score > prevBest.score ||
          (result.score === prevBest.score && result.timeMs < prevBest.timeMs);

        const nextLocalBest = { ...prev.localDailyBest };
        if (newRecord) {
          nextLocalBest[result.dailyDateKey] = {
            score: result.score,
            timeMs: result.timeMs,
            gems: result.gems,
          };
        }

        const next: PlayerProgress = {
          ...prev,
          points: prev.points + pointsEarned,
          dailyStreak: nextStreak,
          lastDailyDate: result.dailyDateKey,
          localDailyBest: nextLocalBest,
        };
        commitProgress(next);
        setLastWin({ result, pointsEarned, dailyBonus, newRecord });

        if (auth.currentUser?.emailVerified) {
          void submitDailyScore(
            result.dailyDateKey,
            result.score,
            result.timeMs,
            result.gems,
            prev.equippedOutfit
          )
            .then(() => setLeaderboardRefresh((n) => n + 1))
            .catch((err) => console.error('Leaderboard submit failed:', err));
        }
        return;
      }

      const levelReward = 50 + Math.min(200, Math.floor(result.levelNumber * 0.35));
      const pointsEarned = levelReward + result.gems * 8;
      const nextLevel = clampLevel(result.levelNumber + 1);
      const next: PlayerProgress = {
        ...prev,
        currentLevel: nextLevel,
        highestLevel: Math.max(prev.highestLevel, nextLevel),
        points: prev.points + pointsEarned,
        totalLevelsBeaten: prev.totalLevelsBeaten + 1,
      };
      commitProgress(next);
      setLastWin({ result, pointsEarned, dailyBonus: 0, newRecord: false });
    },
    [commitProgress]
  );

  // Boot 60 FPS canvas engine immediately (zero loading screen!)
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const startLvl = generateLevel(progressRef.current.currentLevel);

    const engine = new StrideSkyEngine(canvas, startLvl, {
      onPhaseChange: (p) => {
        setPhase(p);
        if (p === 'playing' || p === 'ready') {
          setLastWin(null);
        }
      },
      onHudTick: (pct, gems, score, combo) => {
        setTrackPct(pct);
        setRunGems(gems);
        setRunScore(score);
        setRunCombo(combo);
      },
      onWin: handleRunWin,
      onFail: () => {
        setLastWin(null);
      },
    });

    engine.setCosmetics(
      progressRef.current.equippedOutfit,
      progressRef.current.equippedBoard,
      progressRef.current.equippedTrail,
      progressRef.current.lastDailyDate === todayKey
    );
    engineRef.current = engine;

    return () => {
      engine.destroy();
      engineRef.current = null;
    };
  }, [handleRunWin, todayKey]);

  // Keep engine cosmetics in sync with equipped shop selections
  useEffect(() => {
    engineRef.current?.setCosmetics(
      progress.equippedOutfit,
      progress.equippedBoard,
      progress.equippedTrail,
      hasDailyAura
    );
  }, [progress.equippedOutfit, progress.equippedBoard, progress.equippedTrail, hasDailyAura]);

  // Lock gameplay pointer/key input whenever a modal is open
  useEffect(() => {
    engineRef.current?.setInputLocked(activeModal !== 'none');
  }, [activeModal]);

  // Firebase Auth listener & automatic cloud progress merge
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (u) => {
      setUser(u);
      setAuthReady(true);
      if (u && u.emailVerified) {
        void syncProgressOnSignIn(u.uid, u.displayName || 'Skater', progressRef.current)
          .then((merged) => {
            progressRef.current = merged;
            setProgress(merged);
            engineRef.current?.setCosmetics(
              merged.equippedOutfit,
              merged.equippedBoard,
              merged.equippedTrail,
              merged.lastDailyDate === todayKey
            );
          })
          .catch((err) => {
            console.error('Sync on sign-in failed:', err);
          });
      }
    });
    return () => unsub();
  }, [todayKey]);

  const loadStandardLevel = useCallback(
    (levelNum: number, autoStart = false) => {
      const clamped = clampLevel(levelNum);
      setIsDailyMode(false);
      setLastWin(null);
      const next = { ...progressRef.current, currentLevel: clamped };
      commitProgress(next, false);
      engineRef.current?.loadLevel(generateLevel(clamped), autoStart);
    },
    [commitProgress]
  );

  const loadDaily = useCallback((autoStart = false) => {
    setIsDailyMode(true);
    setLastWin(null);
    engineRef.current?.loadLevel(generateDailyChallenge(todayKey), autoStart);
  }, [todayKey]);

  const handleNextLevel = useCallback(() => {
    soundFX.playClick();
    if (isDailyMode) {
      loadStandardLevel(progressRef.current.currentLevel, true);
    } else {
      const nextLvl = progressRef.current.currentLevel;
      setLastWin(null);
      engineRef.current?.loadLevel(generateLevel(nextLvl), true);
    }
  }, [isDailyMode, loadStandardLevel]);

  const handleRetry = useCallback(() => {
    soundFX.playClick();
    if (isDailyMode) {
      setLastWin(null);
      engineRef.current?.loadLevel(generateDailyChallenge(todayKey), true);
      return;
    }
    const targetLevel = lastWin ? lastWin.result.levelNumber : progressRef.current.currentLevel;
    setLastWin(null);
    const next = { ...progressRef.current, currentLevel: targetLevel };
    commitProgress(next, false);
    engineRef.current?.loadLevel(generateLevel(targetLevel), true);
  }, [isDailyMode, todayKey, lastWin, commitProgress]);

  // Allow Space/Enter to advance on win overlay
  useEffect(() => {
    if (phase !== 'won' || activeModal !== 'none') return;
    const onKey = (e: KeyboardEvent) => {
      if (e.code === 'Space' || e.code === 'Enter') {
        e.preventDefault();
        handleNextLevel();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [phase, activeModal, handleNextLevel]);

  const handleSignIn = async () => {
    if (authBusy) return;
    setAuthBusy(true);
    soundFX.playClick();
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err) {
      console.error('Google Sign-In failed:', err);
    } finally {
      setAuthBusy(false);
    }
  };

  const handleSignOut = async () => {
    soundFX.playClick();
    try {
      await signOut(auth);
    } catch (err) {
      console.error('Sign out failed:', err);
    }
  };

  const toggleMute = () => {
    const next = !muted;
    setMuted(next);
    soundFX.setMuted(next);
    saveMutedPreference(next);
    if (!next) soundFX.playClick();
  };

  // Shop handlers
  const handleBuyOutfit = (id: OutfitId, price: number) => {
    const prev = progressRef.current;
    if (prev.unlockedOutfits.includes(id) || prev.points < price) return;
    soundFX.playPurchase();
    commitProgress({
      ...prev,
      points: prev.points - price,
      unlockedOutfits: [...prev.unlockedOutfits, id],
      equippedOutfit: id,
    });
  };
  const handleEquipOutfit = (id: OutfitId) => {
    const prev = progressRef.current;
    if (!prev.unlockedOutfits.includes(id)) return;
    soundFX.playClick();
    commitProgress({ ...prev, equippedOutfit: id });
  };

  const handleBuyBoard = (id: BoardId, price: number) => {
    const prev = progressRef.current;
    if (prev.unlockedBoards.includes(id) || prev.points < price) return;
    soundFX.playPurchase();
    commitProgress({
      ...prev,
      points: prev.points - price,
      unlockedBoards: [...prev.unlockedBoards, id],
      equippedBoard: id,
    });
  };
  const handleEquipBoard = (id: BoardId) => {
    const prev = progressRef.current;
    if (!prev.unlockedBoards.includes(id)) return;
    soundFX.playClick();
    commitProgress({ ...prev, equippedBoard: id });
  };

  const handleBuyTrail = (id: TrailId, price: number) => {
    const prev = progressRef.current;
    if (prev.unlockedTrails.includes(id) || prev.points < price) return;
    soundFX.playPurchase();
    commitProgress({
      ...prev,
      points: prev.points - price,
      unlockedTrails: [...prev.unlockedTrails, id],
      equippedTrail: id,
    });
  };
  const handleEquipTrail = (id: TrailId) => {
    const prev = progressRef.current;
    if (!prev.unlockedTrails.includes(id)) return;
    soundFX.playClick();
    commitProgress({ ...prev, equippedTrail: id });
  };

  return (
    <div className="relative h-dvh w-screen overflow-hidden bg-slate-950 select-none">
      {/* Live 60 FPS procedural 3D-perspective canvas */}
      <canvas
        ref={canvasRef}
        className="block h-full w-full cursor-ew-resize touch-none"
      />

      {/* Minimal top HUD bar */}
      <header className="pointer-events-none fixed inset-x-0 top-0 z-20 flex flex-col gap-2 p-3 sm:p-4">
        <div className="flex items-center justify-between gap-2">
          {/* Left: Level selector / Daily indicator */}
          <div className="pointer-events-auto flex items-center gap-2 min-w-0">
            <button
              type="button"
              onClick={() => {
                soundFX.playClick();
                setActiveModal('levels');
              }}
              className="flex h-10 items-center gap-2 rounded-lg border border-white/20 bg-slate-950/45 px-3 text-sm font-semibold text-white backdrop-blur-md transition-colors hover:bg-slate-950/65 whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400"
            >
              <span className="tabular-nums">
                {isDailyMode ? `Daily · ${todayKey.slice(5)}` : `Level ${progress.currentLevel}`}
              </span>
            </button>

            <button
              type="button"
              onClick={() => {
                soundFX.playClick();
                setActiveModal('daily');
              }}
              aria-label="Daily Challenge"
              className={`flex h-10 items-center gap-1.5 rounded-lg border px-3 text-xs font-semibold backdrop-blur-md transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400 ${
                isDailyMode
                  ? 'border-amber-300/70 bg-amber-400 text-slate-950'
                  : 'border-white/20 bg-slate-950/45 text-amber-200 hover:bg-slate-950/65'
              }`}
            >
              <Calendar className="h-4 w-4" />
              <span className="hidden sm:inline">Daily</span>
            </button>
          </div>

          {/* Right: Points, Shop, Audio, Google Sign-In */}
          <div className="pointer-events-auto flex items-center gap-1.5 sm:gap-2 shrink-0">
            <button
              type="button"
              onClick={() => {
                soundFX.playClick();
                setActiveModal('shop');
              }}
              className="flex h-10 items-center gap-2 rounded-lg border border-white/20 bg-slate-950/45 px-3 text-xs font-semibold text-white backdrop-blur-md transition-colors hover:bg-slate-950/65 whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400"
            >
              <ShoppingBag className="h-4 w-4 text-amber-300" />
              <span className="tabular-nums text-amber-200">{progress.points.toLocaleString()}</span>
            </button>

            <button
              type="button"
              onClick={toggleMute}
              aria-label={muted ? 'Unmute audio' : 'Mute audio'}
              className="flex h-10 w-10 items-center justify-center rounded-lg border border-white/20 bg-slate-950/45 text-white backdrop-blur-md transition-colors hover:bg-slate-950/65 shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400"
            >
              {muted ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
            </button>

            {authReady && user ? (
              <button
                type="button"
                onClick={handleSignOut}
                title={`Signed in as ${user.displayName || 'Player'} — click to sign out`}
                className="flex h-10 items-center gap-2 rounded-lg border border-white/20 bg-slate-950/45 px-2.5 text-xs font-semibold text-white backdrop-blur-md transition-colors hover:bg-slate-950/65 whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400"
              >
                {user.photoURL ? (
                  <img
                    src={user.photoURL}
                    alt=""
                    referrerPolicy="no-referrer"
                    className="h-6 w-6 rounded-full object-cover"
                  />
                ) : (
                  <span className="flex h-6 w-6 items-center justify-center rounded-full bg-amber-400 text-[11px] font-bold text-slate-950">
                    {(user.displayName || 'S').charAt(0).toUpperCase()}
                  </span>
                )}
                <LogOut className="h-3.5 w-3.5 text-slate-300" />
              </button>
            ) : (
              <button
                type="button"
                disabled={authBusy}
                onClick={handleSignIn}
                className="flex h-10 items-center rounded-lg bg-white px-3 text-xs font-semibold text-slate-950 transition-colors hover:bg-slate-200 whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400"
              >
                {authBusy ? '...' : 'Sign in'}
              </button>
            )}
          </div>
        </div>

        {/* Clean slim track progress line */}
        <div className="mx-auto flex w-full max-w-sm items-center gap-2.5">
          <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-slate-950/40 backdrop-blur-sm">
            <div
              className={`h-full rounded-full transition-[width] duration-75 ${
                isDailyMode ? 'bg-amber-300' : 'bg-white'
              }`}
              style={{ width: `${Math.round(trackPct * 100)}%` }}
            />
          </div>
          {phase === 'playing' && (
            <span className="text-xs font-semibold text-white drop-shadow tabular-nums">
              {runScore.toLocaleString()}
              {runCombo > 1 ? ` · ×${runCombo}` : ''}
            </span>
          )}
        </div>
      </header>

      {/* Immediate Start prompt (never blocks the skater!) */}
      {phase === 'ready' && activeModal === 'none' && (
        <div className="pointer-events-none fixed inset-x-0 bottom-12 z-10 flex flex-col items-center gap-2 px-4 text-center">
          <p className="animate-soft-pulse text-xl font-bold tracking-tight text-white drop-shadow-[0_2px_10px_rgba(0,0,0,0.5)]">
            Tap or Press Any Key to Skate
          </p>
          <p className="text-xs font-medium text-white/85 drop-shadow-[0_1px_6px_rgba(0,0,0,0.6)]">
            Drag left/right or hold A / D to spread &amp; close legs
          </p>
        </div>
      )}

      {/* Subtle bottom stance hint bar while actively playing */}
      {phase === 'playing' && activeModal === 'none' && (
        <div className="pointer-events-none fixed inset-x-0 bottom-5 z-10 flex justify-center px-6">
          <div className="text-[11px] font-medium text-white/65 drop-shadow tabular-nums">
            Gems: {runGems} · {Math.round(trackPct * 100)}%
          </div>
        </div>
      )}

      {/* Instant Fail / Tap to Retry overlay */}
      {phase === 'failed' && activeModal === 'none' && (
        <div
          className="fixed inset-0 z-20 flex flex-col items-center justify-center bg-slate-950/35 p-6 backdrop-blur-[2px]"
          onClick={handleRetry}
        >
          <div className="animate-pop-in flex flex-col items-center text-center">
            <p className="text-3xl font-bold tracking-tight text-white drop-shadow">Shattered</p>
            <p className="mt-1 text-sm font-medium text-white/85 drop-shadow tabular-nums">
              {Math.round(trackPct * 100)}% of {isDailyMode ? 'Daily Challenge' : `Level ${progress.currentLevel}`}
            </p>
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                handleRetry();
              }}
              className="mt-6 flex h-12 items-center gap-2 rounded-xl bg-white px-7 text-sm font-bold text-slate-950 shadow-xl transition-transform hover:scale-105 active:scale-95"
            >
              <RotateCcw className="h-4 w-4" />
              Tap to Retry
            </button>
          </div>
        </div>
      )}

      {/* Victory / Next Level overlay */}
      {phase === 'won' && activeModal === 'none' && lastWin && (
        <div className="fixed inset-0 z-20 flex flex-col items-center justify-center bg-slate-950/40 p-6 backdrop-blur-[2px]">
          <div className="animate-pop-in w-full max-w-xs rounded-2xl border border-white/20 bg-slate-900/92 p-6 text-center text-white shadow-2xl">
            <h2 className="text-2xl font-bold tracking-tight">
              {lastWin.result.isDaily ? 'Daily Complete!' : `Level ${lastWin.result.levelNumber} Cleared`}
            </h2>

            <div className="mt-4 flex items-center justify-center gap-4 text-sm tabular-nums">
              <div>
                <p className="text-xs text-slate-400">Score</p>
                <p className="font-bold text-white">{lastWin.result.score.toLocaleString()}</p>
              </div>
              <span className="h-6 w-px bg-white/15" />
              <div>
                <p className="text-xs text-slate-400">Earned</p>
                <p className="font-bold text-amber-300">+{lastWin.pointsEarned}</p>
              </div>
              <span className="h-6 w-px bg-white/15" />
              <div>
                <p className="text-xs text-slate-400">Gems</p>
                <p className="font-bold text-white">{lastWin.result.gems}</p>
              </div>
            </div>

            {lastWin.result.isDaily && (
              <p className="mt-3 text-xs font-medium text-amber-200">
                {lastWin.newRecord ? 'New personal best recorded · ' : ''}
                Streak: {progress.dailyStreak} {progress.dailyStreak === 1 ? 'day' : 'days'}
              </p>
            )}

            <button
              type="button"
              onClick={handleNextLevel}
              className="mt-5 flex h-12 w-full items-center justify-center gap-1.5 rounded-xl bg-amber-400 text-sm font-bold text-slate-950 transition-colors hover:bg-amber-300"
            >
              {lastWin.result.isDaily ? 'Back to Levels' : 'Next Level'}
              <ChevronRight className="h-4 w-4" />
            </button>

            <div className="mt-2.5 flex gap-2">
              <button
                type="button"
                onClick={handleRetry}
                className="flex h-10 flex-1 items-center justify-center rounded-lg border border-white/15 bg-white/5 text-xs font-semibold text-white hover:bg-white/10"
              >
                Replay
              </button>
              <button
                type="button"
                onClick={() => setActiveModal(lastWin.result.isDaily ? 'daily' : 'shop')}
                className="flex h-10 flex-1 items-center justify-center rounded-lg border border-white/15 bg-white/5 text-xs font-semibold text-white hover:bg-white/10"
              >
                {lastWin.result.isDaily ? 'Leaderboard' : 'Shop'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modals */}
      <ShopModal
        open={activeModal === 'shop'}
        onClose={() => setActiveModal('none')}
        points={progress.points}
        unlockedOutfits={progress.unlockedOutfits}
        unlockedBoards={progress.unlockedBoards}
        unlockedTrails={progress.unlockedTrails}
        equippedOutfit={progress.equippedOutfit}
        equippedBoard={progress.equippedBoard}
        equippedTrail={progress.equippedTrail}
        hasDailyAura={hasDailyAura}
        onBuyOutfit={handleBuyOutfit}
        onEquipOutfit={handleEquipOutfit}
        onBuyBoard={handleBuyBoard}
        onEquipBoard={handleEquipBoard}
        onBuyTrail={handleBuyTrail}
        onEquipTrail={handleEquipTrail}
      />

      <LevelSelectorModal
        open={activeModal === 'levels'}
        onClose={() => setActiveModal('none')}
        currentLevel={progress.currentLevel}
        highestLevel={progress.highestLevel}
        onSelectLevel={(lvl) => loadStandardLevel(lvl, false)}
      />

      <DailyModal
        open={activeModal === 'daily'}
        onClose={() => setActiveModal('none')}
        dateKey={todayKey}
        dailyStreak={progress.dailyStreak}
        completedToday={progress.lastDailyDate === todayKey}
        localBestScore={progress.localDailyBest[todayKey]?.score ?? null}
        signedInUid={user?.uid ?? null}
        authReady={authReady}
        onPlayDaily={() => loadDaily(false)}
        onSignIn={handleSignIn}
        refreshToken={leaderboardRefresh}
      />
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <StrideSkyApp />
    </ErrorBoundary>
  );
}
