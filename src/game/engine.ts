// The game engine: Three.js scene, player physics, collisions, camera, effects and the main loop.
import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import {
  BADGES,
  LANES,
  LEVELS,
  OBSTACLES,
  POWERS,
  STATUS,
  TUNING,
  emptyStats,
  levelAt,
  type PowerKind,
  type RunStats,
} from './data';
import { CHUNK_LEN, RAMP_LEN, TRAIN_H, applyBend, bend, glow, makeChunk, makePlayer, makeRackMaterials, plane, radialTex, type PlayerRig } from './models';
import { RACKS } from './incident';
import { box, labelTex, std, texMat } from './models';
import { Track, type Obstacle } from './track';
import { hudStore, pushToast, saveStore, settingsStore } from './store';
import { sfx, setMusicLevel, startMusic, stopMusic, unlockAudio } from './audio';
import { SKINS } from './skins';
import { applyRun } from './goals';

const PLAYER_HALF_W = 0.32;
const PLAYER_HALF_D = 0.35;
const STAND_H = 1.95;
const SLIDE_H = 0.9;
const OBST_HALF_W = 0.95;

type Mode = 'menu' | 'countdown' | 'playing' | 'paused' | 'crashing' | 'over';

interface Particle {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  life: number;
  max: number;
  r: number;
  g: number;
  b: number;
}

export class Engine {
  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera: THREE.PerspectiveCamera;
  private composer: EffectComposer | null = null;
  private bloom: UnrealBloomPass | null = null;
  private timer = new THREE.Timer();
  private raf = 0;
  private disposed = false;

  private hemi: THREE.HemisphereLight;
  private sun: THREE.DirectionalLight;
  private alarm: THREE.PointLight;
  private fireLight: THREE.PointLight;
  private chunks: THREE.Group[] = [];
  private chunkNext = 0;
  private rackMats: THREE.MeshBasicMaterial[];
  private accents: [string, THREE.MeshBasicMaterial][] = ['#1f6b45', '#173f2c'].map((h) => [h, glow(h) as THREE.MeshBasicMaterial]);
  private ledT = 0;

  private rig: PlayerRig;
  private blob: THREE.Mesh;
  private track: Track;
  private incident = true;
  private recovered = 0;
  private pagerUntil = 0;
  private pagerFace = '• •';
  private alarmBeat = -1;
  private offlineSigns = RACKS.map((_,i) => texMat(labelTex('0' + (i+1) + '  OFFLINE', {fg:'#ffbe66'}), {emissive:true}));
  private onlineSign = texMat(labelTex('ONLINE', {fg:'#77ffa9'}), {emissive:true});
  private restoredSign = texMat(labelTex('ALL SYSTEMS GREEN', {fg:'#77ffa9', size:46}), {emissive:true});
  private terminals = RACKS.map((rack, index) => {
    const group = new THREE.Group();
    const shell = new THREE.Mesh(box(.65, 2.1, .65), std('#263340'));
    shell.position.y = 1.05;
    group.add(shell);
    const lamps = new THREE.InstancedMesh(box(.46, .09, .04), glow('#ff9955'), 5);
    for (let row = 0; row < 5; row++) {
      lamps.setMatrixAt(row, new THREE.Matrix4().makeTranslation(0, .65 + row * .23, .34));
    }
    group.add(lamps);
    const beacon = new THREE.Mesh(box(.11,.1,.04),glow('#ffc369'));
    beacon.position.set(.19,1.92,.34);
    group.add(beacon);
    const fan = new THREE.Group();
    fan.position.set(0,.33,.35);
    for(let blade=0;blade<3;blade++) {
      const vane = new THREE.Mesh(box(.35,.05,.02),std('#a0b1ba'));
      vane.rotation.z = blade*Math.PI/3;
      fan.add(vane);
    }
    group.add(fan);
    group.position.set(LANES[rack.lane] + (index === 0 ? -1 : 1), index === 2 ? TRAIN_H : 0, -rack.distance);
    group.visible = false;
    this.scene.add(group);
    return {group, lamps, beacon, fan, bootAt:-1};
  });
  private rackSigns = RACKS.map((rack, index) => {
    const sign = new THREE.Mesh(plane(4, 1), this.offlineSigns[index]);
    sign.position.set(LANES[rack.lane], rack.action === 'surf' ? 6 : 3.9, -rack.distance);
    this.scene.add(sign);
    sign.visible = false;
    return sign;
  });

  // Fire that chases the player
  private fire: THREE.Points;
  private fireData: { x: number; y: number; z: number; v: number; life: number; max: number }[] = [];
  private fireGap = 3;

  // Sparks and dust
  private sparks: THREE.Points;
  private sparkList: Particle[] = [];

  // Player state
  private d = 0; // distance travelled (world z = -d)
  private x = 0;
  private y = 0;
  private vy = 0;
  private lane = 1;
  private prevLane = 1;
  private laneT = -10;
  private grounded = true;
  private slideT = 0;
  private slideQueued = false;
  private airDown = false;
  private runPhase = 0;
  private jumpBuffer = 0;
  private coyote = 0;
  private stumbleAt = -100;
  private crashT = 0;
  private hitKind = '';

  private mode: Mode = 'menu';
  private time = 0;
  private speed = TUNING.speedStart;
  private stats: RunStats = emptyStats();
  private levelIndex = 0;
  private powers: Partial<Record<PowerKind, number>> = {};
  private combo = 1;
  private comboChain = 0;
  private lastCoffeeT = -10;
  private countdown = 0;
  private hudT = 0;
  private statusT = 0;
  private shake = 0;
  private timeScale = 1;
  private revives = 0;
  private menuT = 0;
  private camPos = new THREE.Vector3(0, 2.6, -6.5);
  private camLook = new THREE.Vector3(0, 2, -10);
  private fpsAcc = 0;
  private fpsFrames = 0;
  private lowFpsFor = 0;
  private quality: 'high' | 'low' = 'high';
  private hintObstacle: Obstacle | null = null;
  private unlockedThisRun: string[] = [];
  private unsubSettings: () => void = () => {};
  private goalBase: RunStats = emptyStats();

  // Input
  private touchStart: { x: number; y: number; id: number; used: boolean } | null = null;

  constructor(private canvas: HTMLCanvasElement) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.05;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;

    this.camera = new THREE.PerspectiveCamera(62, 1, 0.1, 400);
    this.scene.background = new THREE.Color('#05080b');
    this.scene.fog = new THREE.Fog('#05080b', 60, 210);

    this.hemi = new THREE.HemisphereLight('#bfe9ff', '#1a1208', 1.1);
    this.scene.add(this.hemi);
    this.sun = new THREE.DirectionalLight('#ffffff', 1.6);
    this.sun.position.set(-6, 14, 8);
    this.scene.add(this.sun);
    this.scene.add(this.sun.target);
    this.alarm = new THREE.PointLight('#ff2a2a', 0, 40, 1.5);
    this.scene.add(this.alarm);
    this.fireLight = new THREE.PointLight('#ff7a2a', 0, 30, 1.6);
    this.scene.add(this.fireLight);

    this.rackMats = makeRackMaterials();
    for (let i = 0; i < 7; i++) this.addChunk();

    const save = saveStore.get();
    const skin = SKINS.find((s) => s.id === save.skin) ?? SKINS[0];
    this.rig = makePlayer(skin.color);
    this.scene.add(this.rig.root);

    this.blob = new THREE.Mesh(
      plane(1.6, 1.6),
      applyBend(new THREE.MeshBasicMaterial({ map: radialTex('rgba(0,0,0,0.65)'), transparent: true, depthWrite: false })),
    );
    this.blob.rotation.x = -Math.PI / 2;
    this.scene.add(this.blob);

    this.track = new Track(this.scene);

    this.fire = this.makeFire();
    this.scene.add(this.fire);
    this.sparks = this.makeSparks();
    this.scene.add(this.sparks);

    this.applyQuality();
    this.unsubSettings = settingsStore.subscribe(() => this.applyQuality());

    this.resize();
    window.addEventListener('resize', this.resize);
    window.addEventListener('keydown', this.onKey);
    document.addEventListener('visibilitychange', this.onVisibility);
    canvas.parentElement?.addEventListener('pointerdown', this.onPointerDown);
    window.addEventListener('pointermove', this.onPointerMove);
    window.addEventListener('pointerup', this.onPointerUp);
    window.addEventListener('pointercancel', this.onPointerUp);

    this.toMenu();
    this.loop();
  }

  dispose() {
    this.disposed = true;
    this.unsubSettings();
    cancelAnimationFrame(this.raf);
    stopMusic();
    window.removeEventListener('resize', this.resize);
    window.removeEventListener('keydown', this.onKey);
    document.removeEventListener('visibilitychange', this.onVisibility);
    this.canvas.parentElement?.removeEventListener('pointerdown', this.onPointerDown);
    window.removeEventListener('pointermove', this.onPointerMove);
    window.removeEventListener('pointerup', this.onPointerUp);
    window.removeEventListener('pointercancel', this.onPointerUp);
    this.composer?.dispose();
    this.renderer.dispose();
  }

  /* ================= Setup helpers ================= */

  private addChunk() {
    const seed = this.chunks.length + Math.floor(this.chunkNext / CHUNK_LEN);
    const c = makeChunk(seed, this.rackMats);
    c.position.z = -this.chunkNext;
    this.chunkNext += CHUNK_LEN;
    this.chunks.push(c);
    this.scene.add(c);
  }

  private recycleChunks() {
    for (const c of this.chunks) {
      const end = -c.position.z + CHUNK_LEN;
      if (end < this.d - 20) {
        c.position.z = -this.chunkNext;
        this.chunkNext += CHUNK_LEN;
      }
    }
  }

  private resetChunks() {
    this.chunkNext = -CHUNK_LEN;
    for (const c of this.chunks) {
      c.position.z = -this.chunkNext;
      this.chunkNext += CHUNK_LEN;
    }
  }

  private makeFire() {
    const N = 260;
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(N * 3), 3));
    geo.setAttribute('color', new THREE.BufferAttribute(new Float32Array(N * 3), 3));
    for (let i = 0; i < N; i++) {
      this.fireData.push({ x: (Math.random() - 0.5) * 12, y: Math.random() * 4, z: Math.random() * 3, v: 2 + Math.random() * 4, life: Math.random(), max: 0.6 + Math.random() * 0.8 });
    }
    const mat = applyBend(
      new THREE.PointsMaterial({
        size: 1.9,
        map: radialTex('rgba(255,255,255,1)', 'rgba(255,255,255,0)', 64),
        vertexColors: true,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        toneMapped: false,
      }),
    );
    const p = new THREE.Points(geo, mat);
    p.frustumCulled = false;
    return p;
  }

  private makeSparks() {
    const N = 300;
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(N * 3), 3));
    geo.setAttribute('color', new THREE.BufferAttribute(new Float32Array(N * 3), 3));
    geo.setDrawRange(0, 0);
    const mat = applyBend(
      new THREE.PointsMaterial({
        size: 0.35,
        map: radialTex('rgba(255,255,255,1)', 'rgba(255,255,255,0)', 32),
        vertexColors: true,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        toneMapped: false,
      }),
    );
    const p = new THREE.Points(geo, mat);
    p.frustumCulled = false;
    return p;
  }

  private burst(x: number, y: number, z: number, color: string, n = 14, power = 5) {
    const c = new THREE.Color(color);
    for (let i = 0; i < n && this.sparkList.length < 300; i++) {
      const a = Math.random() * Math.PI * 2;
      const e = Math.random() * Math.PI - Math.PI / 2;
      const s = power * (0.4 + Math.random() * 0.8);
      this.sparkList.push({
        x,
        y,
        z,
        vx: Math.cos(a) * Math.cos(e) * s,
        vy: Math.sin(e) * s + power * 0.4,
        vz: Math.sin(a) * Math.cos(e) * s,
        life: 0,
        max: 0.35 + Math.random() * 0.4,
        r: c.r,
        g: c.g,
        b: c.b,
      });
    }
  }

  private applyQuality() {
    const s = settingsStore.get();
    const touch = window.matchMedia('(pointer: coarse)').matches;
    this.quality = s.quality === 'auto' ? (touch ? 'low' : this.quality) : s.quality;
    const ratio = Math.min(window.devicePixelRatio || 1, this.quality === 'high' ? 2 : 1.25);
    this.renderer.setPixelRatio(ratio);
    if (this.quality === 'high' && !this.composer) {
      this.composer = new EffectComposer(this.renderer);
      this.composer.addPass(new RenderPass(this.scene, this.camera));
      this.bloom = new UnrealBloomPass(new THREE.Vector2(256, 256), 0.55, 0.5, 0.82);
      this.composer.addPass(this.bloom);
      this.composer.addPass(new OutputPass());
    } else if (this.quality === 'low' && this.composer) {
      this.composer.dispose();
      this.composer = null;
      this.bloom = null;
    }
    this.resize();
  }

  private resize = () => {
    const parent = this.canvas.parentElement;
    const w = parent?.clientWidth ?? window.innerWidth;
    const h = parent?.clientHeight ?? window.innerHeight;
    this.renderer.setSize(w, h, false);
    this.composer?.setSize(w, h);
    this.camera.aspect = w / h;
    // Portrait screens need a wider view so all three lanes fit
    this.camera.fov = w / h < 0.8 ? 74 : w / h < 1.2 ? 66 : 60;
    this.camera.updateProjectionMatrix();
  };

  setSkin(color: string) {
    this.rig.hoodie.color.set(color);
  }

  /* ================= Flow ================= */

  toMenu() {
    this.incident = true;
    this.recovered = 0;
    this.rackSigns.forEach(s => s.visible = false);
    this.terminals.forEach(t => t.group.visible = false);
    this.mode = 'menu';
    stopMusic();
    this.resetRun();
    this.track.reset(80, false);
    hudStore.set({ phase: 'menu', hint: '', powers: {}, toasts: [] });
  }

  start(incident = this.incident) {
    this.incident = incident;
    this.recovered = 0;
    this.alarmBeat = -1;
    this.pagerUntil = 0;
    this.terminals.forEach(t => { t.group.visible = incident; t.bootAt = -1; t.lamps.count = 0; t.beacon.material = glow('#ffc369'); });
    this.rackSigns.forEach((s,i) => { s.position.set(LANES[RACKS[i].lane], i === 2 ? 6 : 3.9, -RACKS[i].distance); s.visible = incident; s.material = this.offlineSigns[i]; });
    unlockAudio();
    this.resetRun();
    const save = saveStore.get();
    if (incident) this.track.incidentLayout();
    else this.track.reset(55, !save.tutorialDone);
    hudStore.set({incident, recovered: 0, distance: 0, pagerFace: '• •'});
    this.mode = 'countdown';
    this.countdown = 3;
    sfx.count(false);
    hudStore.set({ phase: 'countdown', countdown: 3, hint: '', newBadges: [], newGoals: [], newBest: false, lastRun: null, toasts: [] });
  }

  pause() {
    if (this.mode !== 'playing' && this.mode !== 'countdown') return;
    this.mode = 'paused';
    stopMusic();
    hudStore.set({ phase: 'paused' });
  }

  resume() {
    if (this.mode !== 'paused') return;
    unlockAudio();
    this.mode = 'countdown';
    this.countdown = 3;
    sfx.count(false);
    hudStore.set({ phase: 'countdown', countdown: 3 });
  }

  reviveCost() {
    return 100 * Math.pow(2, this.revives);
  }

  /** Spend coffee to roll back the crash and keep running. */
  revive() {
    const cost = this.reviveCost();
    const save = saveStore.get();
    if (this.mode !== 'over' || save.bank < cost) return false;
    saveStore.set({ bank: save.bank - cost });
    this.revives++;
    // Clear the way ahead and give a short grace shield
    for (const o of this.track.obstacles) {
      if (o.d1 > this.d - 2 && o.d0 < this.d + 60) {
        o.smashed = true;
        o.smashT = 0.6;
      }
    }
    this.track.ramps = this.track.ramps.filter((r) => {
      if (r.d1 > this.d - 2 && r.d0 < this.d + 60) {
        r.mesh.visible = false;
        r.d0 = r.d1 = -1e9;
      }
      return true;
    });
    this.powers.shield = 3;
    this.y = 0;
    this.vy = 0;
    this.grounded = true;
    this.jumpBuffer = 0;
    this.fireGap = 18;
    this.stumbleAt = -100;
    this.rig.body.rotation.set(0, 0, 0);
    this.rig.root.rotation.set(0, 0, 0);
    this.mode = 'countdown';
    this.countdown = 3;
    pushToast('Rolled back. Production is still down.', 'ai');
    hudStore.set({ phase: 'countdown', countdown: 3, lastRun: null });
    return true;
  }

  private resetRun() {
    this.d = 0;
    this.x = 0;
    this.y = 0;
    this.vy = 0;
    this.lane = 1;
    this.prevLane = 1;
    this.grounded = true;
    this.jumpBuffer = 0;
    this.slideT = 0;
    this.slideQueued = false;
    this.time = 0;
    this.speed = TUNING.speedStart;
    this.stats = emptyStats();
    this.levelIndex = 0;
    this.powers = {};
    this.combo = 1;
    this.comboChain = 0;
    this.fireGap = 3;
    this.stumbleAt = -100;
    this.shake = 0;
    this.revives = 0;
    this.timeScale = 1;
    this.hintObstacle = null;
    this.unlockedThisRun = [];
    this.goalBase = emptyStats();
    this.rig.body.rotation.set(0, 0, 0);
    this.rig.root.rotation.set(0, 0, 0);
    this.rig.body.position.set(0, 0, 0);
    this.resetChunks();
    setMusicLevel(LEVELS[0].tempo, 0);
  }

  /* ================= Input ================= */

  private onKey = (e: KeyboardEvent) => {
    if (e.repeat) return;
    const k = e.key.toLowerCase();
    if (k === 'm' && !(e.target instanceof HTMLInputElement)) {
      settingsStore.set({ muted: !settingsStore.get().muted });
      return;
    }
    if ((k === 'p' || k === 'escape') && (this.mode === 'playing' || this.mode === 'countdown')) {
      this.pause();
      e.preventDefault();
      return;
    }
    // Keys typed inside an open panel (settings, badges, wardrobe) belong to that panel
    if (document.querySelector('[role="dialog"]')) return;
    if (this.mode === 'menu' || this.mode === 'over') {
      if ((k === 'enter' || k === ' ') && !(e.target instanceof HTMLButtonElement)) {
        e.preventDefault();
        this.start();
      }
      return;
    }
    if (this.mode === 'paused' && (k === 'p' || k === 'escape' || k === 'enter')) {
      this.resume();
      return;
    }
    if (this.mode !== 'playing') return;
    if (k === 'arrowleft' || k === 'a') this.move(-1);
    else if (k === 'arrowright' || k === 'd') this.move(1);
    else if (k === 'arrowup' || k === 'w' || k === ' ') this.jump();
    else if (k === 'arrowdown' || k === 's') this.slide();
    else return;
    e.preventDefault();
  };

  private onPointerDown = (e: PointerEvent) => {
    if (this.mode !== 'playing') return;
    if ((e.target as HTMLElement).closest('button')) return;
    this.touchStart = { x: e.clientX, y: e.clientY, id: e.pointerId, used: false };
  };

  private onPointerMove = (e: PointerEvent) => {
    const t = this.touchStart;
    if (!t || t.used || t.id !== e.pointerId || this.mode !== 'playing') return;
    const dx = e.clientX - t.x;
    const dy = e.clientY - t.y;
    const th = Math.max(24, Math.min(window.innerWidth, window.innerHeight) * 0.045);
    if (Math.abs(dx) < th && Math.abs(dy) < th) return;
    t.used = true;
    if (Math.abs(dx) > Math.abs(dy)) this.move(dx > 0 ? 1 : -1);
    else if (dy < 0) this.jump();
    else this.slide();
  };

  private onPointerUp = (e: PointerEvent) => {
    if (this.touchStart && this.touchStart.id === e.pointerId) this.touchStart = null;
  };

  private onVisibility = () => {
    if (document.hidden) this.pause();
  };

  move(dir: -1 | 1) {
    if (this.mode !== 'playing') return;
    const next = THREE.MathUtils.clamp(this.lane + dir, 0, 2);
    if (next === this.lane) {
      // Bumping the wall counts as a stumble only when something is in the way; here it is just a nudge
      this.shake = Math.max(this.shake, 0.15);
      return;
    }
    this.prevLane = this.lane;
    this.lane = next;
    this.laneT = this.time;
    sfx.lane();
  }

  jump() {
    if (this.mode !== 'playing') return;
    if (this.grounded || this.coyote > 0) {
      this.vy = TUNING.jumpVel;
      this.grounded = false;
      this.coyote = 0;
      this.slideT = 0;
      this.airDown = false;
      this.jumpBuffer = 0;
      this.slideQueued = false;
      sfx.jump();
    } else {
      this.jumpBuffer = 0.14;
    }
  }

  slide() {
    if (this.mode !== 'playing') return;
    if (!this.grounded) {
      this.jumpBuffer = 0;
      // Slam down and slide on landing
      this.vy = Math.min(this.vy, -32);
      this.airDown = true;
      this.slideQueued = true;
      return;
    }
    if (this.slideT <= 0) {
      this.stats.slides++;
      sfx.slide();
    }
    this.slideT = TUNING.slideTime;
  }

  /* ================= Main loop ================= */

  private loop = () => {
    if (this.disposed) return;
    this.raf = requestAnimationFrame(this.loop);
    this.timer.update();
    const raw = Math.min(this.timer.getDelta(), 1 / 20);
    this.trackFps(raw);
    const dt = raw * this.timeScale;

    switch (this.mode) {
      case 'menu':
        this.updateMenu(raw);
        break;
      case 'countdown':
        this.updateCountdown(raw);
        break;
      case 'playing':
        this.updatePlaying(dt);
        break;
      case 'crashing':
        this.updateCrashing(raw);
        break;
      case 'paused':
      case 'over':
        this.animateIdle(raw);
        break;
    }
    this.updateFire(raw);
    this.updateSparks(raw);
    this.updateLeds(raw);
    this.updateCamera(raw);
    if (this.composer) this.composer.render();
    else this.renderer.render(this.scene, this.camera);
  };

  private trackFps(dt: number) {
    this.fpsAcc += dt;
    this.fpsFrames++;
    if (this.fpsAcc >= 1) {
      const fps = this.fpsFrames / this.fpsAcc;
      this.fpsAcc = 0;
      this.fpsFrames = 0;
      if (settingsStore.get().quality === 'auto' && this.quality === 'high' && this.mode === 'playing') {
        this.lowFpsFor = fps < 45 ? this.lowFpsFor + 1 : 0;
        if (this.lowFpsFor >= 3) {
          this.quality = 'low';
          this.applyQuality();
        }
      }
      hudStore.set({ fps: Math.round(fps) });
    }
  }

  private updateMenu(dt: number) {
    this.menuT += dt;
    this.fireGap += (9 - this.fireGap) * Math.min(1, dt * 2);
    this.animateRun(dt, 0.35);
    this.placePlayer();
  }

  private updateCountdown(dt: number) {
    const before = Math.ceil(this.countdown);
    this.countdown -= dt;
    const after = Math.ceil(this.countdown);
    if (after !== before && after > 0) sfx.count(false);
    if (this.countdown <= 0) {
      this.mode = 'playing';
      sfx.count(true);
      startMusic();
      setMusicLevel(LEVELS[this.levelIndex].tempo, this.levelIndex);
      hudStore.set({ phase: 'playing', countdown: 0 });
    } else {
      hudStore.set({ countdown: after });
    }
    this.animateRun(dt, 0.3);
    this.placePlayer();
  }

  private animateIdle(dt: number) {
    if (this.mode === 'paused') return;
    this.animateRun(dt, 0);
  }

  private updatePlaying(dt: number) {
    this.time += dt;
    this.stats.time = this.time;

    // Speed and level
    const boost = (this.powers.boost ?? 0) > 0;
    const base = Math.min(TUNING.speedMax, TUNING.speedStart + TUNING.speedRamp * this.time);
    const target = boost ? base * 1.55 : base;
    this.speed += (target - this.speed) * Math.min(1, dt * 3);
    const { index } = levelAt(this.time);
    if (index !== this.levelIndex) {
      this.levelIndex = index;
      const lv = LEVELS[index];
      sfx.level();
      pushToast(`${lv.name}: ${lv.line}`, 'level', 3200);
      setMusicLevel(lv.tempo, index);
    }

    // Advance
    const dd = this.speed * dt;
    this.d += dd;
    this.stats.distance = this.d;
    const mult = this.multiplier();
    this.stats.score += dd * 0.6 * mult;

    // Powers tick down
    for (const k of Object.keys(this.powers) as PowerKind[]) {
      this.powers[k] = (this.powers[k] ?? 0) - dt;
      if ((this.powers[k] ?? 0) <= 0) delete this.powers[k];
    }

    // Moving trains
    for (const o of this.track.obstacles) {
      if (o.vel) {
        const m = o.vel * dt;
        o.d0 -= m;
        o.d1 -= m;
        o.mesh.position.z = -o.d0;
      }
    }

    this.track.update(this.d, this.speed, this.levelIndex);
    this.recycleChunks();

    this.updatePlayerPhysics(dt);
    this.checkCollisions(dt);
    if (this.incident && this.mode === 'playing' && this.updateIncident()) return;
    this.updatePickups(dt);
    this.updateObstacleAnims(dt);
    this.updateTutorialHint();

    // The fire falls back after a stumble
    const stumbled = this.time - this.stumbleAt < TUNING.stumbleWindow;
    const gapTarget = stumbled ? 3.2 : 16;
    this.fireGap += (gapTarget - this.fireGap) * Math.min(1, dt * (stumbled ? 4 : 0.5));

    this.animateRun(dt, this.speed / 18);
    this.placePlayer();

    // HUD at ~12 Hz
    this.hudT -= dt;
    this.statusT -= dt;
    if (this.hudT <= 0) {
      this.hudT = 0.08;
      if (this.statusT <= 0) this.statusT = 4;
      this.pushHud();
      this.checkBadges(false);
    }
  }

  private updateIncident() {
    const rack = RACKS[this.recovered];
    const beat = Math.floor(this.time / 4);
    if (beat !== this.alarmBeat) {
      this.alarmBeat = beat;
      sfx.incidentAlarm(RACKS.length - this.recovered);
    }
    const direction = Math.sign(LANES[rack.lane] - this.x);
    this.rig.pagerEyes.position.x = direction * .026;
    this.rig.pagerEyes.scale.y = this.pagerUntil > this.time ? 1.6 : 1;
    if (this.d < rack.distance) return false;
    const aligned = Math.abs(this.x - LANES[rack.lane]) < .9;
    const actionOK = rack.action === 'switch' || (rack.action === 'slide' ? this.slideT > 0 : this.y >= TRAIN_H - .25);
    if (aligned && actionOK) {
      this.terminals[this.recovered].bootAt = this.ledT;
      this.terminals[this.recovered].beacon.material = glow('#77ffa9');
      this.terminals[this.recovered].lamps.material = glow('#77ffa9');
      this.rackSigns[this.recovered].material = this.onlineSign;
      if (this.recovered === 2) {
        const board = this.rackSigns[2];
        board.material = this.restoredSign;
        board.position.set(0, 6, -rack.distance - 12);
      }
      this.recovered++;
      this.pagerFace = '^ ^';
      this.pagerUntil = this.time + 2;
      sfx.power();
      pushToast('Rack 0' + this.recovered + ' online', 'level', 1800);
      hudStore.set({recovered:this.recovered, pagerFace:this.pagerFace});
      if (this.recovered < RACKS.length) return false;
    }
    this.hitKind = aligned && actionOK ? 'recovered' : 'missed';
    this.pushHud();
    stopMusic();
    this.finishRun();
    return true;
  }

  private multiplier() {
    return (1 + this.levelIndex) * ((this.powers.double ?? 0) > 0 ? 2 : 1);
  }

  private pushHud() {
    hudStore.set({
      score: Math.floor(this.stats.score),
      coffees: this.stats.coffees,
      combo: this.combo,
      distance: Math.floor(this.d),
      pagerFace: this.time < this.pagerUntil ? this.pagerFace : '• •',
      multiplier: this.multiplier(),
      levelIndex: this.levelIndex,
      powers: { ...this.powers },
      stumbled: this.time - this.stumbleAt < TUNING.stumbleWindow,
      status: this.statusT >= 3.9 ? STATUS[(Math.random() * STATUS.length) | 0] : hudStore.get().status,
    });
  }

  /* ================= Player ================= */

  private groundAt(x: number, d: number) {
    let g = 0;
    for (const o of this.track.obstacles) {
      if (o.kind !== 'train' || o.smashed) continue;
      if (Math.abs(x - LANES[o.lane]) > 1.2) continue;
      if (d + PLAYER_HALF_D > o.d0 && d - PLAYER_HALF_D < o.d1) g = Math.max(g, TRAIN_H);
    }
    for (const r of this.track.ramps) {
      if (Math.abs(x - LANES[r.lane]) > 1.2) continue;
      if (d >= r.d0 && d <= r.d1) g = Math.max(g, ((d - r.d0) / RAMP_LEN) * TRAIN_H);
    }
    return g;
  }

  private updatePlayerPhysics(dt: number) {
    this.jumpBuffer = Math.max(0, this.jumpBuffer - dt);
    // Lane movement
    const tx = LANES[this.lane];
    this.x += (tx - this.x) * Math.min(1, dt * 16);
    if (Math.abs(tx - this.x) < 0.01) this.x = tx;

    // Vertical
    const g = this.airDown ? TUNING.gravity * 1.6 : TUNING.gravity;
    this.vy -= g * dt;
    this.y += this.vy * dt;
    const ground = this.groundAt(this.x, this.d);
    if (this.y <= ground) {
      if (ground - this.y < 1.1) {
        if (!this.grounded && this.vy < -8) {
          sfx.land();
          this.dust();
        }
        this.y = ground;
        this.vy = 0;
        this.grounded = true;
        this.coyote = 0.1;
        this.airDown = false;
        if (this.jumpBuffer > 0) this.jump();
        if (this.slideQueued) {
          this.slideQueued = false;
          this.slide();
        }
      }
    } else if (this.y > ground + 0.05) {
      if (this.grounded) this.coyote = 0.1;
      this.grounded = false;
    }
    if (!this.grounded) this.coyote = Math.max(0, this.coyote - dt);
    if (this.slideT > 0) this.slideT -= dt;

    // Riding a pipeline
    if (this.grounded && this.y >= TRAIN_H - 0.01) {
      for (const o of this.track.obstacles) {
        if (o.kind === 'train' && !o.ridden && o.lane === this.lane && this.d > o.d0 && this.d < o.d1) {
          o.ridden = true;
          this.stats.trainsRidden++;
        }
      }
    }
  }

  private dust() {
    this.burst(this.x, this.y + 0.1, -this.d, '#8aa0aa', 8, 3);
  }

  private playerHeight() {
    return this.slideT > 0 ? SLIDE_H : STAND_H;
  }

  private checkCollisions(dt: number) {
    // Switching into a lane where a ramp is already high: bump off its side
    for (const r of this.track.ramps) {
      if (r.lane !== this.lane || this.lane === this.prevLane) continue;
      if (Math.abs(this.x - LANES[r.lane]) > 1.25 || this.d < r.d0 || this.d > r.d1) continue;
      const h = ((this.d - r.d0) / RAMP_LEN) * TRAIN_H;
      if (h - this.y > 1.1) {
        this.stumble();
        if (this.mode !== 'playing') return;
        const back = this.prevLane;
        this.prevLane = this.lane;
        this.lane = back;
        return;
      }
    }
    const ph = this.playerHeight();
    const boost = (this.powers.boost ?? 0) > 0;
    for (const o of this.track.obstacles) {
      if (o.smashed) continue;
      if (o.appearAt !== undefined && this.d < o.appearAt) continue;
      const ox = LANES[o.lane];
      const xOverlap = Math.abs(this.x - ox) < PLAYER_HALF_W + OBST_HALF_W;
      const dOverlap = this.d + PLAYER_HALF_D > o.d0 && this.d - PLAYER_HALF_D < o.d1;

      if (!o.passed && o.d1 < this.d - PLAYER_HALF_D) {
        o.passed = true;
        this.stats.dodged[o.kind]++;
        const nearLane = o.lane === this.prevLane && this.lane !== o.lane && this.time - this.laneT < 0.35;
        const nearVertical = Math.abs(ox - this.x) < 1 && (o.clear ?? 9) < 0.35;
        if (nearLane || nearVertical) this.nearMiss();
      }

      if (!xOverlap || !dOverlap) continue;
      const clear = Math.max(o.yMin - (this.y + ph), this.y - o.yMax);
      o.clear = Math.min(o.clear ?? 9, clear);
      if (clear >= -0.02) continue;

      // A hit. Front or side?
      const closing = (this.speed + o.vel) * dt * 1.6 + 0.12;
      const front = this.d + PLAYER_HALF_D - o.d0 < closing;
      if (front || Math.abs(this.x - ox) < 0.5) {
        if (boost) {
          this.smash(o);
          continue;
        }
        if ((this.powers.shield ?? 0) > 0) {
          delete this.powers.shield;
          this.stats.blocks++;
          sfx.shieldBreak();
          this.smash(o);
          pushToast('Tests passed. Somehow.', 'power');
          continue;
        }
        this.crash(o.kind === 'train' && o.vel ? 'train' : o.kind);
        return;
      }
      // Side bump: bounce back to the previous lane
      this.stumble();
      const back = this.prevLane;
      this.prevLane = this.lane;
      this.lane = back;
      return;
    }
  }

  private smash(o: Obstacle) {
    o.smashed = true;
    o.smashT = 0;
    this.shake = Math.max(this.shake, 0.4);
    this.burst(LANES[o.lane], 1.2, -o.d0, '#ffb547', 22, 7);
  }

  private nearMiss() {
    this.pagerFace = 'O O';
    this.pagerUntil = this.time + 1;
    this.stats.nearMisses++;
    this.stats.score += 25 * this.multiplier();
    sfx.near();
  }

  private stumble() {
    const again = this.time - this.stumbleAt < TUNING.stumbleWindow;
    this.shake = 0.5;
    if (again) {
      this.crash('fire');
      return;
    }
    this.stumbleAt = this.time;
    sfx.stumble();
    pushToast('Stumbled! The fire is right behind you.', 'ai', 1800);
  }

  private crash(kind: string) {
    this.mode = 'crashing';
    this.hitKind = kind;
    this.crashT = 0;
    this.shake = 1;
    this.timeScale = 1;
    sfx.crash();
    stopMusic();
    this.burst(this.x, this.y + 1, -this.d, '#ff5a4f', 40, 8);
    if (settingsStore.get().shake && navigator.vibrate) navigator.vibrate(160);
  }

  private updateCrashing(dt: number) {
    this.crashT += dt;
    // Fall backward and let the fire catch up
    this.rig.body.rotation.x = Math.min(1.45, this.crashT * 5);
    this.rig.body.position.y = Math.max(-0.3, -this.crashT);
    this.fireGap += (1.5 - this.fireGap) * Math.min(1, dt * 2);
    if (this.crashT > 1.25) this.finishRun();
  }

  private finishRun() {
    this.mode = 'over';
    this.checkBadges(true);
    const save = saveStore.get();
    const score = Math.floor(this.stats.score);
    const newBest = score > save.best;
    saveStore.set({
      best: Math.max(save.best, score),
      bestDistance: Math.max(save.bestDistance, Math.floor(this.d)),
      bank: save.bank + this.stats.coffees,
      totalCoffees: save.totalCoffees + this.stats.coffees,
      runs: save.runs + 1,
      tutorialDone: true,
    });
    // Count only what happened since the last finish, so a rollback does not count twice
    const b = this.goalBase;
    const s = this.stats;
    const delta: RunStats = {
      ...s,
      distance: s.distance - b.distance,
      trainsRidden: s.trainsRidden - b.trainsRidden,
      slides: s.slides - b.slides,
      powers: s.powers - b.powers,
      nearMisses: s.nearMisses - b.nearMisses,
      dodged: { ...s.dodged, deploy: s.dodged.deploy - b.dodged.deploy },
    };
    const goalsDone = applyRun(delta).map((g) => `${g.text} (+${g.reward} coffee)`);
    this.goalBase = { ...s, dodged: { ...s.dodged } };
    const cause =
      this.hitKind === 'fire'
        ? 'Root cause: stumbled twice and the fire caught up.'
        : OBSTACLES[this.hitKind as keyof typeof OBSTACLES]?.cause ?? 'Root cause: unknown. Probably DNS.';
    hudStore.set({
      phase: 'over',
      lastRun: { ...this.stats, dodged: { ...this.stats.dodged } },
      lastCause: this.hitKind === 'recovered' ? 'ALL SYSTEMS GREEN' : this.hitKind === 'missed' ? 'Rack missed. ' + RACKS[this.recovered].cue + '.' : cause,
      newBadges: [...this.unlockedThisRun],
      newGoals: goalsDone,
      newBest,
      score,
      hint: '',
      powers: {},
    });
    // Coffee is banked now: zero it so a revive does not bank it twice
    this.stats.coffees = 0;
  }

  private checkBadges(final: boolean) {
    const save = saveStore.get();
    const have = new Set(save.badges);
    const statsForBadges = { ...this.stats, coffees: this.stats.coffees };
    let changed = false;
    for (const b of BADGES) {
      if (have.has(b.id) || !b.test(statsForBadges)) continue;
      have.add(b.id);
      changed = true;
      this.unlockedThisRun.push(b.id);
      if (!final) {
        pushToast(`Badge unlocked: ${b.name}`, 'badge', 3000);
        sfx.badge();
      }
    }
    if (changed) saveStore.set({ badges: [...have] });
  }

  private updatePickups(dt: number) {
    const magnet = (this.powers.magnet ?? 0) > 0;
    const py = this.y + 1;
    for (const p of this.track.pickups) {
      if (p.taken) {
        p.flyT += dt;
        p.mesh.scale.setScalar(Math.max(0.01, 1.4 - p.flyT * 4));
        p.mesh.position.y = p.y + p.flyT * 6;
        continue;
      }
      const spin = p.mesh.getObjectByName('spin');
      if (spin) spin.rotation.y += dt * 3;
      const ahead = p.d - this.d;
      if (magnet && p.kind === 'coffee' && ahead < 18 && ahead > -2) {
        const k = Math.min(1, dt * 10);
        p.x += (this.x - p.x) * k;
        p.y += (py - p.y) * k;
        p.d += (this.d - p.d) * k * 0.6;
        p.mesh.position.set(p.x, p.y, -p.d);
      }
      if (Math.abs(p.x - this.x) < 1.0 && Math.abs(ahead) < 1.0 && Math.abs(p.y - py) < 1.4) this.collect(p);
    }
  }

  private collect(p: (typeof this.track.pickups)[number]) {
    p.taken = true;
    p.flyT = 0;
    if (p.kind === 'coffee') {
      const chained = this.time - this.lastCoffeeT < 0.6;
      this.lastCoffeeT = this.time;
      this.comboChain = chained ? this.comboChain + 1 : 1;
      this.combo = Math.min(5, 1 + Math.floor(this.comboChain / 6));
      this.stats.maxCombo = Math.max(this.stats.maxCombo, this.combo);
      this.stats.coffees++;
      this.stats.score += 10 * this.combo * this.multiplier();
      sfx.coffee(this.comboChain);
      this.burst(p.x, p.y, -p.d, '#ffcf7a', 5, 3);
      return;
    }
    const info = POWERS[p.kind];
    this.powers[p.kind] = info.duration;
    this.stats.powers++;
    sfx.power();
    pushToast(info.toast, 'power', 2600);
    this.burst(p.x, p.y, -p.d, info.color, 26, 6);
  }

  private updateObstacleAnims(dt: number) {
    const t = this.time;
    for (const o of this.track.obstacles) {
      if (o.smashed) {
        o.smashT += dt;
        o.mesh.position.y += dt * 9;
        o.mesh.rotation.x -= dt * 6;
        o.mesh.rotation.z += dt * 3 * (o.lane - 1 || 1);
        o.mesh.scale.setScalar(Math.max(0.01, 1 - o.smashT));
        continue;
      }
      if (o.kind === 'ghost') {
        const bob = o.mesh.getObjectByName('bob');
        if (bob) bob.position.y = Math.sin(t * 3 + o.d0) * 0.12;
      } else if (o.kind === 'halluc' && o.appearAt !== undefined) {
        const inner = o.mesh.getObjectByName('glitch');
        if (inner) {
          const k = THREE.MathUtils.clamp((this.d - o.appearAt) / 8, 0, 1);
          inner.position.y = -1.3 * (1 - k);
          inner.position.x = k < 1 ? (Math.random() - 0.5) * 0.15 : Math.sin(t * 30) * 0.03;
        }
      }
    }
  }

  private updateTutorialHint() {
    if (!this.track.tutorial) return;
    const cur = this.hintObstacle;
    if (cur && (cur.passed || cur.smashed)) {
      this.hintObstacle = null;
      this.timeScale = 1;
      hudStore.set({ hint: '' });
    }
    if (this.hintObstacle) {
      // Slow motion right before the obstacle so first-timers can react
      const ahead = this.hintObstacle.d0 - this.d;
      this.timeScale = ahead < 14 && ahead > 0 ? 0.45 : 1;
      return;
    }
    for (const o of this.track.obstacles) {
      if (o.hint && !o.hinted && o.d0 - this.d < 34) {
        o.hinted = true;
        this.hintObstacle = o;
        hudStore.set({ hint: o.hint });
        break;
      }
    }
  }

  private animateRun(dt: number, rate: number) {
    const r = this.rig;
    const sliding = this.slideT > 0 && this.mode === 'playing';
    const air = !this.grounded && this.mode === 'playing';
    this.runPhase += dt * (6 + rate * 7) * (rate > 0 ? 1 : 0.4);
    const s = Math.sin(this.runPhase);
    if (sliding) {
      r.body.rotation.x = THREE.MathUtils.lerp(r.body.rotation.x, 1.15, Math.min(1, dt * 20));
      r.body.position.y = THREE.MathUtils.lerp(r.body.position.y, -0.55, Math.min(1, dt * 20));
      r.legL.rotation.x = -1.2;
      r.legR.rotation.x = -0.9;
      r.armL.rotation.x = r.armR.rotation.x = -2.4;
    } else if (air) {
      r.body.rotation.x = THREE.MathUtils.lerp(r.body.rotation.x, -0.15, Math.min(1, dt * 12));
      r.body.position.y = THREE.MathUtils.lerp(r.body.position.y, 0, Math.min(1, dt * 12));
      r.legL.rotation.x = 0.9;
      r.legR.rotation.x = -0.4;
      r.armL.rotation.x = -2.6;
      r.armR.rotation.x = -2.2;
    } else if (rate > 0) {
      r.body.rotation.x = THREE.MathUtils.lerp(r.body.rotation.x, 0.18, Math.min(1, dt * 12));
      r.body.position.y = Math.abs(s) * 0.12;
      r.legL.rotation.x = s * 0.95;
      r.legR.rotation.x = -s * 0.95;
      r.armL.rotation.x = -s * 0.9;
      r.armR.rotation.x = s * 0.9;
    } else {
      // Idle breathing
      r.body.rotation.x = THREE.MathUtils.lerp(r.body.rotation.x, 0, Math.min(1, dt * 6));
      r.body.position.y = Math.sin(this.runPhase * 0.6) * 0.03;
      r.legL.rotation.x = r.legR.rotation.x = 0;
      r.armL.rotation.x = r.armR.rotation.x = Math.sin(this.runPhase * 0.6) * 0.05;
    }
    r.head.rotation.x = sliding ? -0.8 : 0;
    // Lean into lane changes
    const lean = (LANES[this.lane] - this.x) * -0.12;
    r.root.rotation.z = THREE.MathUtils.lerp(r.root.rotation.z, lean, Math.min(1, dt * 10));
  }

  private placePlayer() {
    const r = this.rig;
    r.root.position.set(this.x, this.y, -this.d);
    const shieldOn = (this.powers.shield ?? 0) > 0 || (this.powers.boost ?? 0) > 0;
    r.shield.visible = shieldOn;
    if (shieldOn) {
      const m = r.shield.material as THREE.MeshBasicMaterial;
      m.color.set((this.powers.boost ?? 0) > 0 ? '#ff7a3a' : '#39ff88');
      const left = Math.min(this.powers.shield ?? 99, this.powers.boost ?? 99);
      m.opacity = left < 2 ? (Math.sin(this.time * 20) > 0 ? 0.45 : 0.08) : 0.45;
      r.shield.rotation.y += 0.02;
    }
    const ground = this.groundAt(this.x, this.d);
    this.blob.position.set(this.x, ground + 0.03, -this.d);
    const h = Math.max(0, this.y - ground);
    this.blob.scale.setScalar(Math.max(0.35, 1 - h * 0.12));
  }

  /* ================= Effects ================= */

  private updateFire(dt: number) {
    const pos = this.fire.geometry.getAttribute('position') as THREE.BufferAttribute;
    const col = this.fire.geometry.getAttribute('color') as THREE.BufferAttribute;
    const baseZ = -this.d + this.fireGap;
    const intensity = this.mode === 'menu' ? 0.9 : 1;
    for (let i = 0; i < this.fireData.length; i++) {
      const f = this.fireData[i];
      f.life += dt / f.max;
      if (f.life >= 1) {
        f.life = 0;
        f.x = (Math.random() - 0.5) * 12;
        f.y = Math.random() * 0.5;
        f.z = Math.random() * 3.5;
        f.v = 2 + Math.random() * 5;
      }
      const y = f.y + f.life * f.v * 1.4;
      pos.setXYZ(i, f.x + Math.sin(f.life * 6 + i) * 0.3, y, baseZ + f.z);
      const l = f.life;
      // yellow -> orange -> deep red, fading out
      const fade = (1 - l) * (1 - l) * intensity * 0.55;
      col.setXYZ(i, 1 * fade, (0.62 - l * 0.55) * fade, (0.18 - l * 0.18) * fade);
    }
    pos.needsUpdate = true;
    col.needsUpdate = true;
    this.fireLight.position.set(this.x, 3, baseZ + 1);
    const near = THREE.MathUtils.clamp(1 - (this.fireGap - 3) / 13, 0, 1);
    this.fireLight.intensity = (20 + Math.random() * 8) * near + 4;
  }

  private updateSparks(dt: number) {
    const pos = this.sparks.geometry.getAttribute('position') as THREE.BufferAttribute;
    const col = this.sparks.geometry.getAttribute('color') as THREE.BufferAttribute;
    let n = 0;
    this.sparkList = this.sparkList.filter((p) => (p.life += dt) < p.max);
    for (const p of this.sparkList) {
      p.vy -= 18 * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.z += p.vz * dt;
      const k = 1 - p.life / p.max;
      pos.setXYZ(n, p.x, p.y, p.z);
      col.setXYZ(n, p.r * k, p.g * k, p.b * k);
      n++;
    }
    this.sparks.geometry.setDrawRange(0, n);
    pos.needsUpdate = true;
    col.needsUpdate = true;
  }

  private updateLeds(dt: number) {
    this.ledT += dt;
    const repaired = this.incident && this.mode !== 'menu' ? this.recovered : 0;
    this.hemi.intensity = 1.1 + repaired * .55;
    const activity = this.rackMats[this.rackMats.length-1];
    activity.color.set(Math.sin(this.ledT*3) > .8 ? '#a0efb0' : '#375442');
    for (const mat of this.rackMats) {
      if (mat !== activity) mat.color.set(['#9ab0bb','#a5d7be','#acedd0','#baffce'][repaired]);
    }
    for (const terminal of this.terminals) {
      if (!terminal.group.visible) continue;
      const online = terminal.bootAt >= 0;
      terminal.beacon.scale.setScalar(online ? .65 : 1 + .35*Math.sin(this.ledT*3));
      if (online) {
        terminal.lamps.count = Math.min(5,1+Math.floor((this.ledT-terminal.bootAt)*12));
        terminal.fan.rotation.z += dt*14;
      }
    }
    // Incident lighting
    const lv = LEVELS[this.levelIndex];
    const severe = this.mode === 'playing' && this.levelIndex >= 2;
    this.alarm.position.set(Math.sin(this.ledT * 3) * 5, 6.5, -this.d - 12);
    this.alarm.intensity = severe ? (Math.sin(this.ledT * 6) > 0.2 ? 45 : 5) : 0;
    // Hall accents drift from green to the incident colour as severity rises
    const k = this.mode === 'playing' || this.mode === 'crashing' ? this.levelIndex / 3 : 0;
    const sev = new THREE.Color(lv.color);
    for (const [hex, mat] of this.accents) {
      const target = new THREE.Color(hex).lerp(sev.clone().multiplyScalar(0.55), k * 0.85);
      mat.color.lerp(target, Math.min(1, dt * 1.5));
    }
    const bgTarget = new THREE.Color('#05080b').lerp(new THREE.Color('#1a0505'), k * 0.7);
    (this.scene.background as THREE.Color).lerp(bgTarget, Math.min(1, dt));
    (this.scene.fog as THREE.Fog).color.copy(this.scene.background as THREE.Color);
    const hemiTarget = new THREE.Color('#bfe9ff').lerp(new THREE.Color(lv.color), this.mode === 'playing' ? this.levelIndex * 0.18 : 0);
    this.hemi.color.lerp(hemiTarget, Math.min(1, dt * 2));
    this.sun.position.set(-6, 14, -this.d + 8);
    this.sun.target.position.set(0, 0, -this.d - 10);
    bend.uCurve.value = (this.track.tutorial || this.incident) && this.d < 220 ? 0 : Math.sin(this.d / 260) * 0.0011;
  }

  private updateCamera(dt: number) {
    const s = settingsStore.get();
    let pos: THREE.Vector3;
    let look: THREE.Vector3;
    if (this.mode === 'menu') {
      // Slow orbit in front of the runner
      const a = Math.sin(this.menuT * 0.25) * 0.5;
      const wide = this.camera.aspect > 1.1;
      pos = new THREE.Vector3(Math.sin(a) * 6.5 + (wide ? 1.2 : 0), 2.4, -this.d - Math.cos(a) * 6.5);
      look = new THREE.Vector3(wide ? 2.6 : 0, wide ? 1.5 : -2.4, -this.d + 2);
    } else {
      const riding = Math.max(0, this.y);
      const tall = this.camera.aspect < 0.8;
      pos = new THREE.Vector3(this.x * 0.7, (tall ? 5.8 : 5.0) + riding * 0.75, -this.d + (tall ? 9.4 : 8.2));
      look = new THREE.Vector3(this.x * 0.85, (tall ? 2.0 : 1.2) + riding * 0.6, -this.d - 14);
    }
    const k = Math.min(1, dt * (this.mode === 'menu' ? 2 : this.mode === 'countdown' ? 3.5 : 9));
    this.camPos.lerp(pos, k);
    this.camLook.lerp(look, k);
    this.camera.position.copy(this.camPos);
    if (this.shake > 0 && s.shake) {
      const a = this.shake * 0.35;
      this.camera.position.x += (Math.random() - 0.5) * a;
      this.camera.position.y += (Math.random() - 0.5) * a;
    }
    this.shake = Math.max(0, this.shake - dt * 2.5);
    this.camera.lookAt(this.camLook);
    const fovKick = (this.powers.boost ?? 0) > 0 ? 10 : 0;
    const baseFov = this.camera.aspect < 0.8 ? 74 : this.camera.aspect < 1.2 ? 66 : 60;
    const targetFov = baseFov + fovKick + (this.mode === 'playing' ? (this.speed - TUNING.speedStart) * 0.18 : 0);
    if (Math.abs(this.camera.fov - targetFov) > 0.05) {
      this.camera.fov += (targetFov - this.camera.fov) * Math.min(1, dt * 4);
      this.camera.updateProjectionMatrix();
    }
  }

  /** Exposed for the UI glow effect. */
  getMode() {
    return this.mode;
  }
}

