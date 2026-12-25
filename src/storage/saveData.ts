import { LEVELS } from '../data/levels';
import { SaveData } from '../types/game';

const STORAGE_KEY = 'steal_an_egg_save_v1';

export function getDefaultSaveData(): SaveData {
  const levels: SaveData['levels'] = {};
  for (const lvl of LEVELS) {
    levels[lvl.id] = {
      unlocked: lvl.id === 1,
      stars: 0,
      bestScore: 0,
      bestTime: null,
    };
  }
  return {
    levels,
    totalEggsStolen: 0,
    muted: false,
    chainDashMode: true,
  };
}

export function loadSaveData(): SaveData {
  if (typeof window === 'undefined') return getDefaultSaveData();
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return getDefaultSaveData();
    const parsed = JSON.parse(raw) as Partial<SaveData>;
    const defaults = getDefaultSaveData();
    const mergedLevels = { ...defaults.levels };
    if (parsed.levels) {
      for (const lvl of LEVELS) {
        if (parsed.levels[lvl.id]) {
          mergedLevels[lvl.id] = {
            ...defaults.levels[lvl.id],
            ...parsed.levels[lvl.id],
          };
        }
      }
    }
    return {
      levels: mergedLevels,
      totalEggsStolen: typeof parsed.totalEggsStolen === 'number' ? parsed.totalEggsStolen : 0,
      muted: Boolean(parsed.muted),
      chainDashMode: typeof parsed.chainDashMode === 'boolean' ? parsed.chainDashMode : true,
    };
  } catch {
    return getDefaultSaveData();
  }
}

export function persistSaveData(data: SaveData): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
  } catch {
    // Ignore storage quota errors
  }
}
