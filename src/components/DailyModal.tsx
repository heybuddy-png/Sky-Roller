import { Calendar, Play, Trophy, X } from 'lucide-react';
import React, { useEffect, useState } from 'react';
import { DailyLeaderboardEntry, fetchDailyLeaderboard } from '../firebase/persistence';
import { OUTFIT_MAP } from '../game/catalog';

interface DailyModalProps {
  open: boolean;
  onClose: () => void;
  dateKey: string;
  dailyStreak: number;
  completedToday: boolean;
  localBestScore: number | null;
  signedInUid: string | null;
  authReady: boolean;
  onPlayDaily: () => void;
  onSignIn: () => void;
  refreshToken: number;
}

function formatTime(ms: number): string {
  const s = ms / 1000;
  return `${s.toFixed(1)}s`;
}

export const DailyModal: React.FC<DailyModalProps> = ({
  open,
  onClose,
  dateKey,
  dailyStreak,
  completedToday,
  localBestScore,
  signedInUid,
  authReady,
  onPlayDaily,
  onSignIn,
  refreshToken,
}) => {
  const [entries, setEntries] = useState<DailyLeaderboardEntry[]>([]);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!open || !signedInUid) {
      setEntries([]);
      return;
    }
    let active = true;
    setLoading(true);
    fetchDailyLeaderboard(dateKey)
      .then((list) => {
        if (active) setEntries(list);
      })
      .catch(() => {
        if (active) setEntries([]);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [open, signedInUid, dateKey, refreshToken]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-40 flex items-center justify-center bg-slate-950/65 p-4 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        className="animate-pop-in flex max-h-[88dvh] w-full max-w-lg flex-col overflow-hidden rounded-2xl border border-amber-400/25 bg-slate-900/95 text-slate-100 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-white/10 px-5 py-4">
          <div className="flex items-center gap-2.5">
            <Calendar className="h-5 w-5 text-amber-300" />
            <div>
              <h2 className="text-lg font-semibold tracking-tight text-white">Daily Challenge</h2>
              <p className="text-xs text-slate-400 tabular-nums">
                {dateKey} · Streak: {dailyStreak} {dailyStreak === 1 ? 'day' : 'days'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close daily challenge"
            className="flex h-10 w-10 items-center justify-center rounded-lg text-slate-300 transition-colors hover:bg-white/10 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="overflow-y-auto p-5">
          <div className="rounded-xl border border-amber-400/25 bg-gradient-to-br from-amber-500/15 via-slate-800/40 to-indigo-950/60 p-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <p className="text-sm font-semibold text-white">
                  {completedToday ? 'Today completed — Gold Aura active' : 'Complete today for +250 pts bonus'}
                </p>
                <p className="mt-0.5 text-xs text-slate-300 tabular-nums">
                  {localBestScore !== null ? `Your best today: ${localBestScore.toLocaleString()} pts` : 'One shared track for every player today'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  onPlayDaily();
                  onClose();
                }}
                className="flex h-10 shrink-0 items-center gap-2 rounded-lg bg-amber-400 px-4 text-sm font-semibold text-slate-950 transition-colors hover:bg-amber-300 whitespace-nowrap"
              >
                <Play className="h-4 w-4 fill-current" />
                {completedToday ? 'Replay' : 'Play Daily'}
              </button>
            </div>
          </div>

          <div className="mt-5">
            <div className="mb-3 flex items-center justify-between">
              <h3 className="flex items-center gap-2 text-sm font-semibold text-white">
                <Trophy className="h-4 w-4 text-amber-300" /> Global High Scores
              </h3>
              <span className="text-xs text-slate-400 tabular-nums">{dateKey}</span>
            </div>

            {!authReady ? (
              <p className="py-6 text-center text-sm text-slate-400">Checking account...</p>
            ) : !signedInUid ? (
              <div className="rounded-xl border border-white/10 bg-slate-800/50 p-5 text-center">
                <p className="text-sm text-slate-200">Sign in with Google to view and climb today’s global leaderboard.</p>
                <button
                  type="button"
                  onClick={onSignIn}
                  className="mt-3 h-10 rounded-lg bg-white px-5 text-sm font-semibold text-slate-950 transition-colors hover:bg-slate-200"
                >
                  Sign in with Google
                </button>
              </div>
            ) : loading ? (
              <p className="py-6 text-center text-sm text-slate-400">Loading leaderboard...</p>
            ) : entries.length === 0 ? (
              <div className="rounded-xl border border-white/10 bg-slate-800/40 p-5 text-center text-sm text-slate-300">
                No scores posted yet today. Finish the Daily Challenge to claim #1.
              </div>
            ) : (
              <div className="divide-y divide-white/10 overflow-hidden rounded-xl border border-white/10 bg-slate-800/40">
                {entries.map((entry, idx) => {
                  const isMe = entry.uid === signedInUid;
                  return (
                    <div
                      key={entry.uid}
                      className={`flex items-center justify-between gap-3 px-3.5 py-2.5 text-sm ${
                        isMe ? 'bg-amber-400/12' : ''
                      }`}
                    >
                      <div className="flex min-w-0 items-center gap-3">
                        <span className={`w-6 shrink-0 font-semibold tabular-nums ${idx < 3 ? 'text-amber-300' : 'text-slate-400'}`}>
                          {idx + 1}
                        </span>
                        <span
                          className="h-3 w-3 shrink-0 rounded-full border border-white/25"
                          style={{ backgroundColor: OUTFIT_MAP[entry.outfitId].jacket }}
                        />
                        <span className="truncate font-medium text-white">
                          {entry.displayName}
                          {isMe ? ' (You)' : ''}
                        </span>
                      </div>
                      <div className="flex shrink-0 items-center gap-3 tabular-nums">
                        <span className="text-xs text-slate-400">{formatTime(entry.timeMs)}</span>
                        <span className="min-w-[54px] text-right font-semibold text-amber-300">
                          {entry.score.toLocaleString()}
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
