// Static game content: incident levels, AI lines, obstacles, power-ups, badges.

export const LANES = [-2.6, 0, 2.6] as const;
export const LANE_W = 2.6;

export const TUNING = {
  speedStart: 16,
  speedMax: 42,
  speedRamp: 0.22, // units per second gained each second
  gravity: 62,
  jumpVel: 19,
  slideTime: 0.72,
  laneSwitchTime: 0.12,
  stumbleWindow: 6, // seconds: a second stumble inside this window ends the run
  spawnAhead: 230,
  despawnBehind: 22,
};

export interface Level {
  name: string;
  at: number;
  color: string;
  tempo: number;
  line: string;
}

export const LEVELS: Level[] = [
  { name: 'SEV-3', at: 0, color: '#ffb547', tempo: 118, line: 'Minor incident. Probably fine.' },
  { name: 'SEV-2', at: 30, color: '#ff8a3d', tempo: 126, line: 'Customers have noticed.' },
  { name: 'SEV-1', at: 70, color: '#ff5a4f', tempo: 134, line: 'Everything is on fire.' },
  { name: 'SEV-0', at: 130, color: '#ff3b5c', tempo: 142, line: 'The status page is down too.' },
];

export type ObstacleKind = 'rm' | 'push' | 'deploy' | 'ghost' | 'halluc' | 'train';

export interface ObstacleInfo {
  label: string;
  how: string;
  cause: string;
}

export const OBSTACLES: Record<ObstacleKind, ObstacleInfo> = {
  rm: { label: 'rm -rf /', how: 'Jump', cause: 'Root cause: ran rm -rf / without a dry run.' },
  push: { label: 'git push --force', how: 'Slide', cause: 'Root cause: flattened by git push --force.' },
  deploy: { label: 'Friday 5PM Deploy', how: 'Change lane', cause: 'Root cause: deployed on Friday at 5PM.' },
  ghost: { label: 'works on my machine', how: 'Jump or slide', cause: 'Root cause: haunted by "works on my machine".' },
  halluc: { label: 'Hallucinated import', how: 'Jump', cause: 'Root cause: imported a package that does not exist.' },
  train: { label: 'Deploy pipeline', how: 'Change lane or climb the ramp', cause: 'Root cause: stood in front of the deploy pipeline.' },
};

export type PowerKind = 'shield' | 'magnet' | 'double' | 'boost';

export interface PowerInfo {
  name: string;
  short: string;
  duration: number;
  color: string;
  toast: string;
}

export const POWERS: Record<PowerKind, PowerInfo> = {
  shield: { name: 'Tests passed', short: 'TESTS', duration: 10, color: '#39ff88', toast: 'AI: I wrote the tests. They all assert true.' },
  magnet: { name: 'Autocomplete', short: 'AUTO', duration: 10, color: '#5ee7ff', toast: 'AI: Autocomplete will fetch the coffee for you.' },
  double: { name: 'Double points', short: '2X', duration: 12, color: '#ffb547', toast: 'AI: Double points while I think about it.' },
  boost: { name: 'Hotfix rush', short: 'HOTFIX', duration: 5, color: '#ff5a4f', toast: 'AI: Shipping a hotfix straight to prod. What could go wrong?' },
};

export const STATUS = [
  'Deploying...',
  'Hotfix in progress...',
  'On-call mode',
  'Rollback considered...',
  'It works locally...',
  'AI is reviewing the incident...',
  'AI: "You are absolutely right!"',
  'Production is still down...',
];

export const AI_REPLIES = [
  'You’re absolutely right, production is down. Sorry!',
  'Great catch! Production is indeed down. I apologize for the confusion.',
  'You’re absolutely right to be concerned. Production is down. Sorry!',
  'Excellent point. Production is down. Would you like me to agree again?',
  'You’re absolutely right. I have run out of ways to agree.',
];

export const AI_CHATTER = [
  'AI: Have you tried restarting production?',
  'AI: Great question! Let me summarise the outage for you.',
  'AI: I added more logging. To the fire.',
  'AI: You’re absolutely right, you need coffee.',
  'AI: I rolled back the wrong service. Sorry!',
  'AI: This is a known issue. I just made it known.',
];

export interface RunStats {
  time: number;
  distance: number;
  score: number;
  coffees: number;
  maxCombo: number;
  nearMisses: number;
  blocks: number;
  trainsRidden: number;
  powers: number;
  slides: number;
  dodged: Record<ObstacleKind, number>;
}

export interface Badge {
  id: string;
  name: string;
  desc: string;
  test: (s: RunStats) => boolean;
}

export const BADGES: Badge[] = [
  { id: 'responder', name: 'First Responder', desc: 'Survive 30 seconds', test: (s) => s.time >= 30 },
  { id: 'sev1', name: 'SEV-1 Veteran', desc: 'Reach SEV-1', test: (s) => s.time >= 70 },
  { id: 'meltdown', name: 'Meltdown Survivor', desc: 'Reach SEV-0', test: (s) => s.time >= 130 },
  { id: 'caffeinated', name: 'Caffeinated', desc: 'Collect 100 coffees in one run', test: (s) => s.coffees >= 100 },
  { id: 'barista', name: 'Barista Mode', desc: 'Reach a x5 coffee streak', test: (s) => s.maxCombo >= 5 },
  { id: 'closecall', name: 'Close Call', desc: 'Five near misses in one run', test: (s) => s.nearMisses >= 5 },
  { id: 'greenbuild', name: 'Green Build', desc: 'Block a hit with tests', test: (s) => s.blocks >= 1 },
  { id: 'friday', name: 'Friday Survivor', desc: 'Dodge ten Friday deploys', test: (s) => s.dodged.deploy >= 10 },
  { id: 'pipeline', name: 'Pipeline Surfer', desc: 'Ride on top of 5 deploy pipelines', test: (s) => s.trainsRidden >= 5 },
  { id: 'limbo', name: 'Force Push Limbo', desc: 'Slide under 10 force pushes', test: (s) => s.dodged.push >= 10 },
  { id: 'ghost', name: 'Ghost Debugger', desc: 'Dodge ten ghosts', test: (s) => s.dodged.ghost >= 10 },
  { id: 'kilometer', name: 'Long Incident', desc: 'Run 2,000 m in one run', test: (s) => s.distance >= 2000 },
];

export function emptyStats(): RunStats {
  return {
    time: 0,
    distance: 0,
    score: 0,
    coffees: 0,
    maxCombo: 1,
    nearMisses: 0,
    blocks: 0,
    trainsRidden: 0,
    powers: 0,
    slides: 0,
    dodged: { rm: 0, push: 0, deploy: 0, ghost: 0, halluc: 0, train: 0 },
  };
}

export function levelAt(time: number): { level: Level; index: number } {
  let index = 0;
  for (let i = 0; i < LEVELS.length; i++) if (time >= LEVELS[i].at) index = i;
  return { level: LEVELS[index], index };
}
