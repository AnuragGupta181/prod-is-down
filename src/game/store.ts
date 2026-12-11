// Persistent save data and settings, plus a tiny observable store for the React UI.
import { useSyncExternalStore } from 'react';
import type { PowerKind, RunStats } from './data';

const KEYS = {
  save: 'pidr3d.save',
  settings: 'pidr3d.settings',
};

function readJSON<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    return raw ? { ...fallback, ...JSON.parse(raw) } : fallback;
  } catch {
    return fallback;
  }
}

function writeJSON(key: string, value: unknown) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    /* storage may be blocked; the game still works */
  }
}

export interface Settings {
  music: number; // 0..1
  sfx: number; // 0..1
  shake: boolean;
  quality: 'auto' | 'high' | 'low';
  touchHints: boolean;
}

export interface SaveData {
  best: number;
  bestDistance: number;
  totalCoffees: number;
  bank: number; // coffee available to spend
  skin: string;
  ownedSkins: string[];
  runs: number;
  badges: string[];
  tutorialDone: boolean;
}

const defaultSettings: Settings = { music: 0.5, sfx: 0.8, shake: true, quality: 'auto', touchHints: true };
const defaultSave: SaveData = {
  best: 0,
  bestDistance: 0,
  totalCoffees: 0,
  bank: 0,
  skin: 'oncall',
  ownedSkins: ['oncall'],
  runs: 0,
  badges: [],
  tutorialDone: false,
};

export type Phase = 'menu' | 'countdown' | 'playing' | 'paused' | 'over';

export interface Toast {
  id: number;
  text: string;
  kind: 'ai' | 'badge' | 'power' | 'level';
}

export interface HudState {
  phase: Phase;
  countdown: number;
  score: number;
  coffees: number;
  combo: number;
  distance: number;
  multiplier: number;
  levelIndex: number;
  status: string;
  powers: Partial<Record<PowerKind, number>>; // seconds left
  stumbled: boolean;
  toasts: Toast[];
  lastRun: RunStats | null;
  lastCause: string;
  newBadges: string[];
  newBest: boolean;
  hint: string;
  fps: number;
}

function createStore<T extends object>(initial: T) {
  let state = initial;
  const listeners = new Set<() => void>();
  return {
    get: () => state,
    set(patch: Partial<T>) {
      state = { ...state, ...patch };
      listeners.forEach((l) => l());
    },
    subscribe(l: () => void) {
      listeners.add(l);
      return () => listeners.delete(l);
    },
  };
}

export const settingsStore = createStore<Settings>(readJSON(KEYS.settings, defaultSettings));
settingsStore.subscribe(() => writeJSON(KEYS.settings, settingsStore.get()));

export const saveStore = createStore<SaveData>(readJSON(KEYS.save, defaultSave));
saveStore.subscribe(() => writeJSON(KEYS.save, saveStore.get()));

export function resetSave() {
  const { bank, ownedSkins, skin } = saveStore.get();
  saveStore.set({ ...defaultSave, bank, ownedSkins, skin, tutorialDone: true });
}

export const hudStore = createStore<HudState>({
  phase: 'menu',
  countdown: 0,
  score: 0,
  coffees: 0,
  combo: 1,
  distance: 0,
  multiplier: 1,
  levelIndex: 0,
  status: 'On-call mode',
  powers: {},
  stumbled: false,
  toasts: [],
  lastRun: null,
  lastCause: '',
  newBadges: [],
  newBest: false,
  hint: '',
  fps: 60,
});

let toastId = 0;
export function pushToast(text: string, kind: Toast['kind'] = 'ai', ms = 2600) {
  const id = Date.now() * 100 + (++toastId % 100);
  const toasts = [...hudStore.get().toasts, { id, text, kind }].slice(-3);
  hudStore.set({ toasts });
  window.setTimeout(() => {
    hudStore.set({ toasts: hudStore.get().toasts.filter((t) => t.id !== id) });
  }, ms);
}

export function useStore<T extends object>(store: { get: () => T; subscribe: (l: () => void) => () => boolean }): T {
  return useSyncExternalStore(store.subscribe, store.get, store.get);
}
