import type { Locale } from "../i18n/messages.ts";

const STORAGE_KEY = "sr-mini:save:v1";

export interface SaveData {
  clearedStages: Record<string, boolean>;
  parStages: Record<string, boolean>;
  bestWave: number;
  muted: boolean;
  locale?: Locale;
}

const DEFAULT_SAVE: SaveData = {
  clearedStages: {},
  parStages: {},
  bestWave: 0,
  muted: false,
};

export function loadSave(): SaveData {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return { ...DEFAULT_SAVE, clearedStages: {}, parStages: {} };
    const parsed = JSON.parse(raw) as Partial<SaveData>;
    return {
      clearedStages: parsed.clearedStages && typeof parsed.clearedStages === "object" ? { ...parsed.clearedStages } : {},
      parStages: parsed.parStages && typeof parsed.parStages === "object" ? { ...parsed.parStages } : {},
      bestWave: typeof parsed.bestWave === "number" && Number.isFinite(parsed.bestWave) ? Math.max(0, Math.floor(parsed.bestWave)) : 0,
      muted: Boolean(parsed.muted),
      locale: parsed.locale,
    };
  } catch {
    return { ...DEFAULT_SAVE, clearedStages: {}, parStages: {} };
  }
}

export function persistSave(data: SaveData): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
  } catch {
    // Ignore storage quota or sandbox restrictions.
  }
}
