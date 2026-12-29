import {
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import {
  ALLOWED_BOARD_IDS,
  ALLOWED_OUTFIT_IDS,
  ALLOWED_TRAIL_IDS,
  BoardId,
  OutfitId,
  TrailId,
} from '../game/catalog';
import { clampLevel } from '../game/levelGenerator';
import { auth, db, handleFirestoreError, OperationType } from './config';

export interface PlayerProgress {
  currentLevel: number;
  highestLevel: number;
  points: number;
  totalLevelsBeaten: number;
  dailyStreak: number;
  lastDailyDate: string;
  unlockedOutfits: OutfitId[];
  unlockedBoards: BoardId[];
  unlockedTrails: TrailId[];
  equippedOutfit: OutfitId;
  equippedBoard: BoardId;
  equippedTrail: TrailId;
  localDailyBest: Record<string, { score: number; timeMs: number; gems: number }>;
}

export interface DailyLeaderboardEntry {
  uid: string;
  dateKey: string;
  displayName: string;
  score: number;
  timeMs: number;
  gems: number;
  outfitId: OutfitId;
}

const STORAGE_KEY = 'stride-sky-progress-v1';
const MUTE_KEY = 'stride-sky-muted-v1';

export const DEFAULT_PROGRESS: PlayerProgress = {
  currentLevel: 1,
  highestLevel: 1,
  points: 0,
  totalLevelsBeaten: 0,
  dailyStreak: 0,
  lastDailyDate: '',
  unlockedOutfits: ['breeze'],
  unlockedBoards: ['cloud'],
  unlockedTrails: ['mist'],
  equippedOutfit: 'breeze',
  equippedBoard: 'cloud',
  equippedTrail: 'mist',
  localDailyBest: {},
};

function sanitizeList<T extends string>(input: unknown, allowed: readonly T[], fallback: T): T[] {
  const arr = Array.isArray(input) ? input : [];
  const unique = new Set<T>();
  unique.add(fallback);
  for (const item of arr) {
    if (typeof item === 'string' && (allowed as readonly string[]).includes(item)) {
      unique.add(item as T);
    }
  }
  return Array.from(unique).slice(0, 6);
}

function sanitizeDisplayName(name: string | null | undefined): string {
  const trimmed = (name || 'Skater').trim().replace(/\s+/g, ' ');
  return (trimmed.length > 0 ? trimmed : 'Skater').slice(0, 60);
}

function sanitizeDateKey(d: unknown): string {
  if (typeof d === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(d)) return d;
  return '';
}

export function sanitizeProgress(raw: Partial<PlayerProgress> | null | undefined): PlayerProgress {
  const unlockedOutfits = sanitizeList(raw?.unlockedOutfits, ALLOWED_OUTFIT_IDS, 'breeze');
  const unlockedBoards = sanitizeList(raw?.unlockedBoards, ALLOWED_BOARD_IDS, 'cloud');
  const unlockedTrails = sanitizeList(raw?.unlockedTrails, ALLOWED_TRAIL_IDS, 'mist');

  const equippedOutfit: OutfitId =
    raw?.equippedOutfit && unlockedOutfits.includes(raw.equippedOutfit) ? raw.equippedOutfit : 'breeze';
  const equippedBoard: BoardId =
    raw?.equippedBoard && unlockedBoards.includes(raw.equippedBoard) ? raw.equippedBoard : 'cloud';
  const equippedTrail: TrailId =
    raw?.equippedTrail && unlockedTrails.includes(raw.equippedTrail) ? raw.equippedTrail : 'mist';

  const currentLevel = clampLevel(Number(raw?.currentLevel ?? 1));
  const highestLevel = clampLevel(Math.max(1, Number(raw?.highestLevel ?? 1)));

  const points = Math.max(0, Math.min(100000000, Math.floor(Number(raw?.points ?? 0) || 0)));
  const totalLevelsBeaten = Math.max(0, Math.min(100000, Math.floor(Number(raw?.totalLevelsBeaten ?? 0) || 0)));
  const dailyStreak = Math.max(0, Math.min(10000, Math.floor(Number(raw?.dailyStreak ?? 0) || 0)));
  const lastDailyDate = sanitizeDateKey(raw?.lastDailyDate);

  const localDailyBest: Record<string, { score: number; timeMs: number; gems: number }> = {};
  if (raw?.localDailyBest && typeof raw.localDailyBest === 'object') {
    for (const [k, v] of Object.entries(raw.localDailyBest).slice(0, 30)) {
      if (/^\d{4}-\d{2}-\d{2}$/.test(k) && v && typeof v === 'object') {
        localDailyBest[k] = {
          score: Math.max(0, Math.min(1000000, Math.floor(Number(v.score) || 0))),
          timeMs: Math.max(1000, Math.min(3600000, Math.floor(Number(v.timeMs) || 1000))),
          gems: Math.max(0, Math.min(500, Math.floor(Number(v.gems) || 0))),
        };
      }
    }
  }

  return {
    currentLevel,
    highestLevel,
    points,
    totalLevelsBeaten,
    dailyStreak,
    lastDailyDate,
    unlockedOutfits,
    unlockedBoards,
    unlockedTrails,
    equippedOutfit,
    equippedBoard,
    equippedTrail,
    localDailyBest,
  };
}

export function loadLocalProgress(): PlayerProgress {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return { ...DEFAULT_PROGRESS };
    return sanitizeProgress(JSON.parse(raw) as Partial<PlayerProgress>);
  } catch {
    return { ...DEFAULT_PROGRESS };
  }
}

export function saveLocalProgress(progress: PlayerProgress): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(sanitizeProgress(progress)));
  } catch {
    // Ignore storage quota errors in restricted browsers
  }
}

export function loadMutedPreference(): boolean {
  try {
    return localStorage.getItem(MUTE_KEY) === 'true';
  } catch {
    return false;
  }
}

export function saveMutedPreference(muted: boolean): void {
  try {
    localStorage.setItem(MUTE_KEY, muted ? 'true' : 'false');
  } catch {
    // Ignore
  }
}

function mergeProgress(local: PlayerProgress, cloud: PlayerProgress): PlayerProgress {
  const outfits = sanitizeList([...local.unlockedOutfits, ...cloud.unlockedOutfits], ALLOWED_OUTFIT_IDS, 'breeze');
  const boards = sanitizeList([...local.unlockedBoards, ...cloud.unlockedBoards], ALLOWED_BOARD_IDS, 'cloud');
  const trails = sanitizeList([...local.unlockedTrails, ...cloud.unlockedTrails], ALLOWED_TRAIL_IDS, 'mist');

  const cloudPreferred = cloud.totalLevelsBeaten >= local.totalLevelsBeaten;
  const lastDailyDate =
    cloud.lastDailyDate > local.lastDailyDate ? cloud.lastDailyDate : local.lastDailyDate;

  return sanitizeProgress({
    currentLevel: cloudPreferred ? cloud.currentLevel : local.currentLevel,
    highestLevel: Math.max(local.highestLevel, cloud.highestLevel),
    points: Math.max(local.points, cloud.points),
    totalLevelsBeaten: Math.max(local.totalLevelsBeaten, cloud.totalLevelsBeaten),
    dailyStreak: Math.max(local.dailyStreak, cloud.dailyStreak),
    lastDailyDate,
    unlockedOutfits: outfits,
    unlockedBoards: boards,
    unlockedTrails: trails,
    equippedOutfit: outfits.includes(cloud.equippedOutfit) ? cloud.equippedOutfit : local.equippedOutfit,
    equippedBoard: boards.includes(cloud.equippedBoard) ? cloud.equippedBoard : local.equippedBoard,
    equippedTrail: trails.includes(cloud.equippedTrail) ? cloud.equippedTrail : local.equippedTrail,
    localDailyBest: { ...cloud.localDailyBest, ...local.localDailyBest },
  });
}

function buildCloudPayload(uid: string, displayName: string, p: PlayerProgress) {
  const clean = sanitizeProgress(p);
  return {
    uid,
    displayName: sanitizeDisplayName(displayName),
    currentLevel: clean.currentLevel,
    highestLevel: clean.highestLevel,
    points: clean.points,
    totalLevelsBeaten: clean.totalLevelsBeaten,
    dailyStreak: clean.dailyStreak,
    lastDailyDate: clean.lastDailyDate,
    unlockedOutfits: clean.unlockedOutfits,
    unlockedBoards: clean.unlockedBoards,
    unlockedTrails: clean.unlockedTrails,
    equippedOutfit: clean.equippedOutfit,
    equippedBoard: clean.equippedBoard,
    equippedTrail: clean.equippedTrail,
    updatedAt: serverTimestamp(),
  };
}

export async function syncProgressOnSignIn(
  uid: string,
  displayName: string,
  localProgress: PlayerProgress
): Promise<PlayerProgress> {
  const path = `users/${uid}`;
  const ref = doc(db, 'users', uid);

  let snap;
  try {
    snap = await getDoc(ref);
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }

  if (!snap.exists()) {
    const clean = sanitizeProgress(localProgress);
    try {
      await setDoc(ref, {
        ...buildCloudPayload(uid, displayName, clean),
        createdAt: serverTimestamp(),
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, path);
    }
    saveLocalProgress(clean);
    return clean;
  }

  const cloudRaw = snap.data() as Partial<PlayerProgress>;
  const cloud = sanitizeProgress(cloudRaw);
  const merged = mergeProgress(localProgress, cloud);
  saveLocalProgress(merged);

  // Only push back if merged actually differs meaningfully from cloud
  const changed =
    merged.highestLevel !== cloud.highestLevel ||
    merged.points !== cloud.points ||
    merged.totalLevelsBeaten !== cloud.totalLevelsBeaten ||
    merged.dailyStreak !== cloud.dailyStreak ||
    merged.lastDailyDate !== cloud.lastDailyDate ||
    merged.unlockedOutfits.length !== cloud.unlockedOutfits.length ||
    merged.unlockedBoards.length !== cloud.unlockedBoards.length ||
    merged.unlockedTrails.length !== cloud.unlockedTrails.length;

  if (changed) {
    try {
      await updateDoc(ref, buildCloudPayload(uid, displayName, merged));
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, path);
    }
  }

  return merged;
}

export async function saveCloudProgress(progress: PlayerProgress): Promise<void> {
  const user = auth.currentUser;
  if (!user || !user.emailVerified) return;
  const path = `users/${user.uid}`;
  const ref = doc(db, 'users', user.uid);
  const displayName = sanitizeDisplayName(user.displayName);

  try {
    await updateDoc(ref, buildCloudPayload(user.uid, displayName, progress));
  } catch (err) {
    // If document doesn't exist yet (rare edge case), create it
    const msg = err instanceof Error ? err.message : String(err);
    if (msg.toLowerCase().includes('no document') || msg.toLowerCase().includes('not-found')) {
      try {
        await setDoc(ref, {
          ...buildCloudPayload(user.uid, displayName, progress),
          createdAt: serverTimestamp(),
        });
      } catch (createErr) {
        handleFirestoreError(createErr, OperationType.CREATE, path);
      }
      return;
    }
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function fetchDailyLeaderboard(dateKey: string): Promise<DailyLeaderboardEntry[]> {
  const user = auth.currentUser;
  if (!user || !/^\d{4}-\d{2}-\d{2}$/.test(dateKey)) return [];
  const path = `dailyLeaderboards/${dateKey}/entries`;

  try {
    const q = query(
      collection(db, 'dailyLeaderboards', dateKey, 'entries'),
      where('dateKey', '==', dateKey),
      limit(50)
    );
    const snap = await getDocs(q);
    const entries: DailyLeaderboardEntry[] = snap.docs.map((d) => {
      const data = d.data();
      const outfit =
        typeof data.outfitId === 'string' && ALLOWED_OUTFIT_IDS.includes(data.outfitId as OutfitId)
          ? (data.outfitId as OutfitId)
          : 'breeze';
      return {
        uid: String(data.uid || d.id),
        dateKey: String(data.dateKey || dateKey),
        displayName: sanitizeDisplayName(typeof data.displayName === 'string' ? data.displayName : 'Skater'),
        score: Math.max(0, Math.floor(Number(data.score) || 0)),
        timeMs: Math.max(1000, Math.floor(Number(data.timeMs) || 1000)),
        gems: Math.max(0, Math.floor(Number(data.gems) || 0)),
        outfitId: outfit,
      };
    });

    entries.sort((a, b) => (b.score !== a.score ? b.score - a.score : a.timeMs - b.timeMs));
    return entries.slice(0, 20);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function submitDailyScore(
  dateKey: string,
  score: number,
  timeMs: number,
  gems: number,
  outfitId: OutfitId
): Promise<boolean> {
  const user = auth.currentUser;
  if (!user || !user.emailVerified || !/^\d{4}-\d{2}-\d{2}$/.test(dateKey)) return false;

  const safeScore = Math.max(1, Math.min(1000000, Math.floor(score)));
  const safeTimeMs = Math.max(1000, Math.min(3600000, Math.floor(timeMs)));
  const safeGems = Math.max(0, Math.min(500, Math.floor(gems)));
  const safeOutfit: OutfitId = ALLOWED_OUTFIT_IDS.includes(outfitId) ? outfitId : 'breeze';
  const displayName = sanitizeDisplayName(user.displayName);

  const path = `dailyLeaderboards/${dateKey}/entries/${user.uid}`;
  const ref = doc(db, 'dailyLeaderboards', dateKey, 'entries', user.uid);

  let existingSnap;
  try {
    existingSnap = await getDoc(ref);
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }

  if (!existingSnap.exists()) {
    try {
      await setDoc(ref, {
        uid: user.uid,
        dateKey,
        displayName,
        score: safeScore,
        timeMs: safeTimeMs,
        gems: safeGems,
        outfitId: safeOutfit,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      return true;
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, path);
    }
  }

  const prev = existingSnap.data();
  const prevScore = Math.floor(Number(prev.score) || 0);
  const prevTime = Math.floor(Number(prev.timeMs) || 3600000);
  const isBetter = safeScore > prevScore || (safeScore === prevScore && safeTimeMs < prevTime);
  if (!isBetter) return false;

  try {
    await updateDoc(ref, {
      displayName,
      score: safeScore,
      timeMs: safeTimeMs,
      gems: safeGems,
      outfitId: safeOutfit,
      updatedAt: serverTimestamp(),
    });
    return true;
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}
