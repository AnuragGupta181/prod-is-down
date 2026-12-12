// Daily on-call goals: three tasks picked by date, progress adds up across runs, coffee rewards.
import type { RunStats } from './data';
import { saveStore } from './store';

export interface Goal {
  id: string;
  text: string;
  target: number;
  reward: number;
  /** 'sum' adds every run together; 'best' keeps the best single run. */
  mode: 'sum' | 'best';
  read: (s: RunStats) => number;
}

const POOL: Goal[] = [
  { id: 'coffee', text: 'Collect 150 coffee', target: 150, reward: 60, mode: 'sum', read: (s) => s.coffees },
  { id: 'distance', text: 'Run 3,000 m in total', target: 3000, reward: 60, mode: 'sum', read: (s) => s.distance },
  { id: 'deploys', text: 'Dodge 15 Friday deploys', target: 15, reward: 50, mode: 'sum', read: (s) => s.dodged.deploy },
  { id: 'pipes', text: 'Ride on top of 4 pipelines', target: 4, reward: 70, mode: 'sum', read: (s) => s.trainsRidden },
  { id: 'slides', text: 'Slide 25 times', target: 25, reward: 40, mode: 'sum', read: (s) => s.slides },
  { id: 'powers', text: 'Grab 4 power-ups', target: 4, reward: 50, mode: 'sum', read: (s) => s.powers },
  { id: 'near', text: 'Get 8 near misses', target: 8, reward: 60, mode: 'sum', read: (s) => s.nearMisses },
  { id: 'survive', text: 'Survive 60 s in one run', target: 60, reward: 80, mode: 'best', read: (s) => s.time },
  { id: 'score', text: 'Score 5,000 in one run', target: 5000, reward: 80, mode: 'best', read: (s) => s.score },
  { id: 'streak', text: 'Reach a x4 coffee streak', target: 4, reward: 50, mode: 'best', read: (s) => s.maxCombo },
];

export function today() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function seeded(str: string) {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) h = Math.imul(h ^ str.charCodeAt(i), 16777619);
  return () => {
    h = Math.imul(h ^ (h >>> 15), 2246822507);
    h = Math.imul(h ^ (h >>> 13), 3266489909);
    return ((h ^= h >>> 16) >>> 0) / 4294967296;
  };
}

/** The three goals for a given day, stable for everyone on that date. */
export function goalsFor(date = today()): Goal[] {
  const rnd = seeded(date);
  const pool = [...POOL];
  const out: Goal[] = [];
  while (out.length < 3) out.push(pool.splice(Math.floor(rnd() * pool.length), 1)[0]);
  return out;
}

/** Current day's goal progress, resetting when the date changes. */
export function goalState() {
  const save = saveStore.get();
  const date = today();
  if (save.goals.date !== date) return { date, progress: {} as Record<string, number>, done: [] as string[] };
  return save.goals;
}

/** Add a finished run to today's goals. Returns goals completed by this run. */
export function applyRun(stats: RunStats): Goal[] {
  const state = goalState();
  const progress = { ...state.progress };
  const done = [...state.done];
  const completed: Goal[] = [];
  let reward = 0;
  for (const g of goalsFor(state.date)) {
    if (done.includes(g.id)) continue;
    const v = g.read(stats);
    progress[g.id] = g.mode === 'sum' ? (progress[g.id] ?? 0) + v : Math.max(progress[g.id] ?? 0, v);
    if (progress[g.id] >= g.target) {
      done.push(g.id);
      completed.push(g);
      reward += g.reward;
    }
  }
  const save = saveStore.get();
  saveStore.set({ goals: { date: state.date, progress, done }, bank: save.bank + reward });
  return completed;
}
