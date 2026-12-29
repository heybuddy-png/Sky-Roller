import { ChevronLeft, ChevronRight, X } from 'lucide-react';
import React, { useEffect, useState } from 'react';
import { clampLevel } from '../game/levelGenerator';
import { getPaletteForLevel } from '../game/palettes';

interface LevelSelectorModalProps {
  open: boolean;
  onClose: () => void;
  currentLevel: number;
  highestLevel: number;
  onSelectLevel: (level: number) => void;
}

const PRESET_LEVELS = [1, 10, 25, 50, 100, 250, 500, 750, 1000];

export const LevelSelectorModal: React.FC<LevelSelectorModalProps> = ({
  open,
  onClose,
  currentLevel,
  highestLevel,
  onSelectLevel,
}) => {
  const [inputValue, setInputValue] = useState(String(currentLevel));

  useEffect(() => {
    if (open) setInputValue(String(currentLevel));
  }, [open, currentLevel]);

  if (!open) return null;

  const parsed = clampLevel(Number(inputValue) || currentLevel);
  const previewPalette = getPaletteForLevel(parsed);

  const handleJump = (e: React.FormEvent) => {
    e.preventDefault();
    onSelectLevel(parsed);
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-40 flex items-center justify-center bg-slate-950/65 p-4 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        className="animate-pop-in w-full max-w-md overflow-hidden rounded-2xl border border-white/15 bg-slate-900/95 text-slate-100 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-white/10 px-5 py-4">
          <div>
            <h2 className="text-lg font-semibold tracking-tight text-white">Select Level</h2>
            <p className="text-xs text-slate-400 tabular-nums">
              1 – 1,000 · Best reached: Level {highestLevel}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close level selector"
            className="flex h-10 w-10 items-center justify-center rounded-lg text-slate-300 transition-colors hover:bg-white/10 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <form onSubmit={handleJump} className="p-5">
          <div
            className="mb-4 flex h-16 items-end justify-between rounded-xl border border-white/10 p-3"
            style={{
              background: `linear-gradient(135deg, ${previewPalette.skyTop}, ${previewPalette.skyMid}, ${previewPalette.skyBottom})`,
            }}
          >
            <span className="text-sm font-semibold text-white drop-shadow tabular-nums">
              Level {parsed}
            </span>
            <span className="text-xs font-medium text-white/90 drop-shadow">
              {previewPalette.name}
            </span>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setInputValue(String(clampLevel(parsed - 1)))}
              aria-label="Previous level"
              className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg border border-white/10 bg-slate-800 text-white hover:bg-slate-700"
            >
              <ChevronLeft className="h-5 w-5" />
            </button>
            <input
              type="number"
              min={1}
              max={1000}
              value={inputValue}
              onChange={(e) => setInputValue(e.target.value)}
              aria-label="Level number"
              className="h-11 w-full rounded-lg border border-white/15 bg-slate-950 px-3 text-center text-base font-semibold text-white tabular-nums focus:border-amber-400 focus:outline-none"
            />
            <button
              type="button"
              onClick={() => setInputValue(String(clampLevel(parsed + 1)))}
              aria-label="Next level"
              className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg border border-white/10 bg-slate-800 text-white hover:bg-slate-700"
            >
              <ChevronRight className="h-5 w-5" />
            </button>
          </div>

          <button
            type="submit"
            className="mt-3 h-11 w-full rounded-lg bg-amber-400 text-sm font-semibold text-slate-950 transition-colors hover:bg-amber-300"
          >
            Play Level {parsed}
          </button>

          <div className="mt-5">
            <p className="mb-2 text-xs font-medium text-slate-400">Quick jump</p>
            <div className="grid grid-cols-3 gap-2">
              {PRESET_LEVELS.map((lvl) => (
                <button
                  key={lvl}
                  type="button"
                  onClick={() => {
                    onSelectLevel(lvl);
                    onClose();
                  }}
                  className={`h-9 rounded-lg border text-xs font-semibold tabular-nums transition-colors ${
                    lvl === currentLevel
                      ? 'border-amber-400 bg-amber-400/15 text-amber-300'
                      : 'border-white/10 bg-slate-800/60 text-slate-200 hover:bg-slate-700'
                  }`}
                >
                  {lvl}
                </button>
              ))}
            </div>
          </div>
        </form>
      </div>
    </div>
  );
};
