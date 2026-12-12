// Procedural track: spawns obstacles, trains, ramps and pickups ahead of the player,
// always leaving a way through, and recycles them once they are behind.
import { RACKS } from './incident';
import * as THREE from 'three';
import { LANES, TUNING, type ObstacleKind, type PowerKind } from './data';
import {
  CAR_LEN,
  RAMP_LEN,
  TRAIN_H,
  makeCoffee,
  makeDeploy,
  makeGhost,
  makeHalluc,
  makePower,
  makePush,
  makeRamp,
  makeRm,
  makeTrain,
} from './models';

export interface Obstacle {
  kind: ObstacleKind;
  lane: number;
  d0: number; // distance of the face nearest the player
  d1: number; // distance of the far end
  yMin: number;
  yMax: number;
  vel: number; // units per second toward the player (moving trains)
  mesh: THREE.Object3D;
  poolKey: string;
  passed: boolean;
  smashed: boolean;
  smashT: number;
  ridden: boolean;
  hint?: string;
  hinted?: boolean;
  appearAt?: number; // hallucinated imports rise out of the floor
  clear?: number; // smallest vertical clearance while overlapping, for near misses
}

export interface Ramp {
  lane: number;
  d0: number;
  d1: number;
  mesh: THREE.Object3D;
}

export interface Pickup {
  kind: 'coffee' | PowerKind;
  x: number;
  y: number;
  d: number;
  mesh: THREE.Object3D;
  poolKey: string;
  taken: boolean;
  flyT: number;
}

class Pool {
  private free = new Map<string, THREE.Object3D[]>();
  constructor(private factory: (key: string) => THREE.Object3D) {}
  get(key: string) {
    const list = this.free.get(key);
    const obj = list && list.length ? list.pop()! : this.factory(key);
    obj.visible = true;
    return obj;
  }
  put(key: string, obj: THREE.Object3D) {
    obj.visible = false;
    let list = this.free.get(key);
    if (!list) this.free.set(key, (list = []));
    list.push(obj);
  }
}

function factory(key: string): THREE.Object3D {
  const [kind, a, b] = key.split(':');
  switch (kind) {
    case 'rm':
      return makeRm();
    case 'push':
      return makePush();
    case 'deploy':
      return makeDeploy();
    case 'ghost':
      return makeGhost();
    case 'halluc':
      return makeHalluc();
    case 'train':
      return makeTrain(Number(a), b === 'm');
    case 'ramp':
      return makeRamp();
    case 'coffee':
      return makeCoffee();
    default:
      return makePower(kind);
  }
}

const OBST_SHAPE: Record<Exclude<ObstacleKind, 'train'>, { len: number; yMin: number; yMax: number }> = {
  rm: { len: 0.4, yMin: 0, yMax: 1.12 },
  push: { len: 0.4, yMin: 1.35, yMax: 2.5 },
  deploy: { len: 1.0, yMin: 0, yMax: 3.4 },
  ghost: { len: 1.0, yMin: 1.0, yMax: 2.1 },
  halluc: { len: 1.2, yMin: 0, yMax: 1.2 },
};

const HINTS: Partial<Record<ObstacleKind, string>> = {
  rm: '↑ Jump',
  push: '↓ Slide',
  deploy: '← → Change lane',
  train: 'Run up the ramp to surf on the deploy pipeline',
  ghost: 'Ghosts float: jump over or slide under',
  halluc: 'Hallucinated imports pop out of the floor. Jump!',
};

type Interval = { lane: number; a: number; b: number };

export class Track {
  obstacles: Obstacle[] = [];
  ramps: Ramp[] = [];
  pickups: Pickup[] = [];
  private pool: Pool;
  private nextRow = 0;
  private blocked: Interval[] = []; // lanes fully blocked (trains, deploy walls) in player-distance space
  private rowCount = 0;
  private lastPowerAt = 0;
  tutorial = false;
  private tutorialStep = 0;

  constructor(private scene: THREE.Scene) {
    this.pool = new Pool(factory);
  }

  reset(startAt: number, tutorial: boolean) {
    for (const o of this.obstacles) this.release(o.poolKey, o.mesh);
    for (const r of this.ramps) this.release('ramp', r.mesh);
    for (const p of this.pickups) this.release(p.poolKey, p.mesh);
    this.obstacles = [];
    this.ramps = [];
    this.pickups = [];
    this.blocked = [];
    this.nextRow = startAt;
    this.rowCount = 0;
    this.lastPowerAt = startAt;
    this.tutorial = tutorial;
    this.tutorialStep = 0;
  }

  incidentLayout() {
    this.reset(Infinity, false);
    this.addObstacle('rm',1,42);
    this.coffeeArc(1,42);
    this.addObstacle('push',1,86);
    this.coffeeLine(1,81,5,.55);
    this.addObstacle('deploy',1,126);
    this.coffeeLine(0,119,6);
    for (let d = 226, row = 0; d < RACKS[2].distance; d += 48, row++) {
      if (RACKS.some(r => Math.abs(d - r.distance) < 52)) continue;
      this.addObstacle(row % 2 ? 'rm' : 'deploy', row % 3, d);
      if (row % 2) this.coffeeArc(row % 3,d);
      else this.coffeeLine((row + 1) % 3, d - 8, 4);
    }
    this.addObstacle('push', RACKS[1].lane, RACKS[1].distance);
    this.coffeeLine(RACKS[1].lane,RACKS[1].distance-4,4,.55);
    this.addTrain(RACKS[2].lane, RACKS[2].distance - 4, 2, 0, 24, true);
    for (const r of RACKS) this.coffeeLine(r.lane, r.distance - 40, 5);
  }

  private release(key: string, obj: THREE.Object3D) {
    this.scene.remove(obj);
    this.pool.put(key, obj);
  }

  private take(key: string) {
    const obj = this.pool.get(key);
    obj.rotation.set(0, 0, 0);
    obj.scale.set(1, 1, 1);
    obj.position.set(0, 0, 0);
    this.scene.add(obj);
    return obj;
  }

  /** Lanes that are free of full blockers across [a, b]. */
  private freeLanes(a: number, b: number) {
    const out: number[] = [];
    for (let l = 0; l < 3; l++) {
      if (!this.blocked.some((iv) => iv.lane === l && iv.b > a && iv.a < b)) out.push(l);
    }
    return out;
  }

  private addObstacle(kind: Exclude<ObstacleKind, 'train'>, lane: number, d: number) {
    const s = OBST_SHAPE[kind];
    const mesh = this.take(kind);
    mesh.position.set(LANES[lane], 0, -d);
    const o: Obstacle = {
      kind,
      lane,
      d0: d - s.len / 2,
      d1: d + s.len / 2,
      yMin: s.yMin,
      yMax: s.yMax,
      vel: 0,
      mesh,
      poolKey: kind,
      passed: false,
      smashed: false,
      smashT: 0,
      ridden: false,
    };
    if (kind === 'halluc') o.appearAt = d - 26;
    if (kind === 'deploy') this.blocked.push({ lane, a: o.d0 - 3, b: o.d1 + 3 });
    this.obstacles.push(o);
    return o;
  }

  private addTrain(lane: number, d: number, cars: number, moving: number, speed: number, ramp: boolean) {
    const key = `train:${cars}:${moving ? 'm' : 's'}`;
    const mesh = this.take(key);
    const len = cars * CAR_LEN;
    mesh.position.set(LANES[lane], 0, -d);
    const o: Obstacle = {
      kind: 'train',
      lane,
      d0: d,
      d1: d + len,
      yMin: 0,
      yMax: TRAIN_H,
      vel: moving,
      mesh,
      poolKey: key,
      passed: false,
      smashed: false,
      smashT: 0,
      ridden: false,
    };
    this.obstacles.push(o);
    // A moving train meets the player sooner: map its span into player-distance space
    const now = this.lastPlayerD;
    const k = moving ? speed / (speed + moving) : 1;
    const a = now + (d - now) * k;
    const b = a + len * k;
    this.blocked.push({ lane, a: a - 6, b: b + 4 });
    if (ramp) {
      const rm = this.take('ramp');
      rm.position.set(LANES[lane], 0, -(d - RAMP_LEN));
      this.ramps.push({ lane, d0: d - RAMP_LEN, d1: d, mesh: rm });
      this.blocked.push({ lane, a: d - RAMP_LEN - 2, b: d });
    }
    return o;
  }

  addCoffee(lane: number, d: number, y = 0.9) {
    const mesh = this.take('coffee');
    const x = LANES[lane];
    mesh.position.set(x, y, -d);
    this.pickups.push({ kind: 'coffee', x, y, d, mesh, poolKey: 'coffee', taken: false, flyT: 0 });
  }

  private addPower(kind: PowerKind, lane: number, d: number, y = 1.2) {
    const mesh = this.take(kind);
    const x = LANES[lane];
    mesh.position.set(x, y, -d);
    this.pickups.push({ kind, x, y, d, mesh, poolKey: kind, taken: false, flyT: 0 });
  }

  private coffeeLine(lane: number, from: number, count: number, y = 0.9) {
    for (let i = 0; i < count; i++) this.addCoffee(lane, from + i * 2.4, y);
  }

  private coffeeArc(lane: number, center: number, baseY = 0) {
    // Follows the jump arc so a jump collects every cup
    for (let i = -3; i <= 3; i++) {
      const t = i / 3.6;
      this.addCoffee(lane, center + i * 2.2, baseY + 0.9 + 1.9 * (1 - t * t));
    }
  }

  private lastPlayerD = 0;

  /** Spawn rows until the horizon is filled. */
  update(playerD: number, speed: number, levelIndex: number) {
    this.lastPlayerD = playerD;
    const horizon = playerD + TUNING.spawnAhead;
    while (this.nextRow < horizon) {
      const gap = this.tutorial && this.tutorialStep < 7 ? 46 : THREE.MathUtils.clamp(speed * 1.25, 22, 44) - levelIndex * 1.5;
      this.spawnRow(this.nextRow, speed, levelIndex);
      this.nextRow += gap + Math.random() * 8;
      this.rowCount++;
    }
    // Recycle what is behind
    const cut = playerD - TUNING.despawnBehind;
    this.obstacles = this.obstacles.filter((o) => {
      if (o.d1 < cut || (o.smashed && o.smashT > 1.2)) {
        this.release(o.poolKey, o.mesh);
        return false;
      }
      return true;
    });
    this.ramps = this.ramps.filter((r) => {
      if (r.d1 < cut) {
        this.release('ramp', r.mesh);
        return false;
      }
      return true;
    });
    this.pickups = this.pickups.filter((p) => {
      if (p.d < cut || (p.taken && p.flyT > 0.35)) {
        this.release(p.poolKey, p.mesh);
        return false;
      }
      return true;
    });
    this.blocked = this.blocked.filter((iv) => iv.b > cut);
  }

  private spawnRow(d: number, speed: number, lvl: number) {
    if (this.tutorial && this.tutorialStep < 7) {
      this.spawnTutorial(d, speed);
      this.tutorialStep++;
      return;
    }
    const r = Math.random();
    const trainChance = 0.3 + lvl * 0.05;
    if (r < trainChance) this.spawnTrains(d, speed, lvl);
    else if (r < trainChance + 0.5) this.spawnBarriers(d, lvl);
    else this.spawnCoffeeRow(d);

    // Occasional power-up in a free lane
    if (d - this.lastPowerAt > 260 && Math.random() < 0.35) {
      const free = this.freeLanes(d + 10, d + 14);
      if (free.length) {
        const kinds: PowerKind[] = ['shield', 'magnet', 'double', 'boost'];
        this.addPower(kinds[(Math.random() * kinds.length) | 0], free[(Math.random() * free.length) | 0], d + 12);
        this.lastPowerAt = d;
      }
    }
  }

  private spawnTutorial(d: number, speed: number) {
    const step = this.tutorialStep;
    const hint = (o: Obstacle) => {
      o.hint = HINTS[o.kind];
    };
    switch (step) {
      case 0:
        this.coffeeLine(1, d - 14, 6);
        break;
      case 1:
        hint(this.addObstacle('rm', 1, d));
        this.coffeeArc(1, d);
        break;
      case 2:
        hint(this.addObstacle('push', 1, d));
        this.coffeeLine(1, d - 4, 4, 0.6);
        break;
      case 3:
        hint(this.addObstacle('deploy', 1, d));
        this.coffeeLine(0, d - 6, 5);
        this.coffeeLine(2, d - 6, 5);
        break;
      case 4: {
        const t = this.addTrain(1, d, 3, 0, speed, true);
        hint(t);
        this.coffeeLine(1, d - RAMP_LEN + 1, 3, 1.4);
        this.coffeeLine(1, d + 2, 10, TRAIN_H + 0.9);
        break;
      }
      case 5:
        hint(this.addObstacle('ghost', 1, d));
        break;
      case 6:
        hint(this.addObstacle('halluc', 1, d));
        this.coffeeArc(1, d);
        break;
    }
  }

  private spawnBarriers(d: number, lvl: number) {
    // Extra room behind: a lane that a pipeline just left is not really free yet
    const free = this.freeLanes(d - 14, d + 6);
    if (!free.length) return this.spawnCoffeeRow(d);
    const pick = (): Exclude<ObstacleKind, 'train'> => {
      const r = Math.random();
      if (lvl >= 1 && r < 0.12) return 'halluc';
      if (r < 0.34) return 'rm';
      if (r < 0.62) return 'push';
      if (r < 0.82) return 'deploy';
      return 'ghost';
    };
    const count = Math.random() < 0.25 + lvl * 0.12 ? 3 : Math.random() < 0.6 ? 2 : 1;
    const lanes = [...free].sort(() => Math.random() - 0.5).slice(0, count);
    let deploys = 0;
    const kinds = lanes.map(() => pick());
    // Never let deploy walls cover every free lane
    for (let i = 0; i < kinds.length; i++) {
      if (kinds[i] === 'deploy') {
        deploys++;
        if (deploys >= free.length) kinds[i] = 'rm';
      }
    }
    // Two walls in one row only when the way through is the middle lane: one switch from anywhere
    const walls = lanes.filter((_, i) => kinds[i] === 'deploy');
    if (walls.length >= 2 && walls.includes(1)) kinds[lanes.indexOf(1)] = 'rm';
    lanes.forEach((lane, i) => {
      const kind = kinds[i];
      this.addObstacle(kind, lane, d);
      if (kind === 'push') this.coffeeLine(lane,d-4,4,.55);
      if (kind === 'rm') this.coffeeArc(lane, d);
    });
    const open = [0, 1, 2].filter((l) => !lanes.includes(l) && free.includes(l));
    if (open.length && Math.random() < 0.7) this.coffeeLine(open[(Math.random() * open.length) | 0], d - 8, 6);
  }

  private spawnTrains(d: number, speed: number, lvl: number) {
    const len = 30 + 4 * CAR_LEN;
    const free = this.freeLanes(d - 12, d + len);
    if (free.length < 2) return this.spawnBarriers(d, lvl);
    // Keep one lane open for the whole span
    const keep = free[(Math.random() * free.length) | 0];
    const candidates = free.filter((l) => l !== keep);
    const n = Math.min(candidates.length, Math.random() < 0.5 ? 2 : 1);
    const lanes = candidates.sort(() => Math.random() - 0.5).slice(0, n);
    let rampDone = false;
    for (const lane of lanes) {
      const cars = 2 + ((Math.random() * 3) | 0);
      const canMove = lvl >= 1 && Math.random() < 0.2 + lvl * 0.08;
      const ramp = !canMove && !rampDone && Math.random() < 0.65;
      const offset = Math.random() * 10;
      const moving = canMove ? 8 + lvl * 2 : 0;
      this.addTrain(lane, d + offset + (ramp ? RAMP_LEN : 0), cars, moving, speed, ramp);
      if (ramp) {
        rampDone = true;
        this.coffeeLine(lane, d + offset + 2, Math.floor((cars * CAR_LEN) / 2.4), TRAIN_H + 0.9);
      }
    }
    if (Math.random() < 0.6) this.coffeeLine(keep, d, 8);
  }

  private spawnCoffeeRow(d: number) {
    const free = this.freeLanes(d - 4, d + 30);
    if (!free.length) return;
    const lane = free[(Math.random() * free.length) | 0];
    if (Math.random() < 0.3) {
      // Zig-zag between two lanes
      const other = lane === 1 ? (Math.random() < 0.5 ? 0 : 2) : 1;
      if (free.includes(other)) {
        for (let i = 0; i < 10; i++) this.addCoffee(i < 5 ? lane : other, d + i * 2.4);
        return;
      }
    }
    this.coffeeLine(lane, d, 10);
  }
}
