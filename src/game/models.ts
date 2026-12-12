// Procedural low-poly models, shared materials, label textures and the curved-world shader.
import { LANES } from './data';
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

/* ---------- Curved world: bends geometry down and sideways with view distance ---------- */
export const bend = {
  uBend: { value: 0.0016 },
  uCurve: { value: 0 },
};

export function applyBend<T extends THREE.Material>(m: T): T {
  m.onBeforeCompile = (shader) => {
    shader.uniforms.uBend = bend.uBend;
    shader.uniforms.uCurve = bend.uCurve;
    shader.vertexShader =
      'uniform float uBend;\nuniform float uCurve;\n' +
      shader.vertexShader.replace(
        '#include <project_vertex>',
        `#include <project_vertex>
        {
          float bz = min(0.0, mvPosition.z);
          mvPosition.y -= bz * bz * uBend;
          mvPosition.x += bz * bz * uCurve;
          gl_Position = projectionMatrix * mvPosition;
        }`,
      );
  };
  m.customProgramCacheKey = () => 'bend';
  return m;
}


/**
 * Merge every static mesh in a group into one mesh per material to cut draw calls.
 * Meshes with multi-materials, names or non-indexed-compatible attributes are kept as they are.
 */
export function mergeStatic<T extends THREE.Object3D>(group: T): T {
  group.updateMatrixWorld(true);
  const inv = new THREE.Matrix4().copy(group.matrixWorld).invert();
  const buckets = new Map<THREE.Material, THREE.BufferGeometry[]>();
  const remove: THREE.Mesh[] = [];
  group.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh || Array.isArray(m.material) || m.name) return;
    const g = m.geometry.index ? m.geometry.toNonIndexed() : m.geometry.clone();
    g.applyMatrix4(new THREE.Matrix4().multiplyMatrices(inv, m.matrixWorld));
    for (const key of Object.keys(g.attributes)) if (!['position', 'normal', 'uv'].includes(key)) g.deleteAttribute(key);
    const list = buckets.get(m.material) ?? [];
    list.push(g);
    buckets.set(m.material, list);
    remove.push(m);
  });
  for (const m of remove) m.parent?.remove(m);
  // Drop groups that are now empty
  const empty: THREE.Object3D[] = [];
  group.traverse((o) => {
    if (o !== group && o.type === 'Group' && o.children.length === 0) empty.push(o);
  });
  for (const e of empty) e.parent?.remove(e);
  for (const [mat, geos] of buckets) {
    const merged = mergeGeometries(geos, false);
    if (merged) group.add(new THREE.Mesh(merged, mat));
    geos.forEach((g) => g.dispose());
  }
  return group;
}

/* ---------- Materials ---------- */
const matCache = new Map<string, THREE.Material>();

export function std(color: string, opts: { emissive?: string; ei?: number; rough?: number; metal?: number; flat?: boolean } = {}) {
  const key = `s|${color}|${opts.emissive ?? ''}|${opts.ei ?? 0}|${opts.rough ?? 0.7}|${opts.metal ?? 0}|${opts.flat ?? false}`;
  let m = matCache.get(key);
  if (!m) {
    m = applyBend(
      new THREE.MeshStandardMaterial({
        color,
        emissive: opts.emissive ?? '#000000',
        emissiveIntensity: opts.ei ?? 0,
        roughness: opts.rough ?? 0.7,
        metalness: opts.metal ?? 0,
        flatShading: opts.flat ?? false,
      }),
    );
    matCache.set(key, m);
  }
  return m;
}

export function glow(color: string, opacity = 1) {
  const key = `g|${color}|${opacity}`;
  let m = matCache.get(key);
  if (!m) {
    m = applyBend(
      new THREE.MeshBasicMaterial({ color, transparent: opacity < 1, opacity, toneMapped: false, depthWrite: opacity >= 1 }),
    );
    matCache.set(key, m);
  }
  return m;
}

export function texMat(tex: THREE.Texture, opts: { transparent?: boolean; emissive?: boolean } = {}) {
  const m = opts.emissive
    ? new THREE.MeshBasicMaterial({ map: tex, transparent: opts.transparent ?? false, toneMapped: false })
    : new THREE.MeshStandardMaterial({ map: tex, transparent: opts.transparent ?? false, roughness: 0.6 });
  return applyBend(m);
}

/* ---------- Geometry cache ---------- */
const geoCache = new Map<string, THREE.BufferGeometry>();
export function box(w: number, h: number, d: number) {
  const key = `b|${w}|${h}|${d}`;
  let g = geoCache.get(key);
  if (!g) {
    g = new THREE.BoxGeometry(w, h, d);
    geoCache.set(key, g);
  }
  return g;
}
export function cyl(rt: number, rb: number, h: number, seg = 12) {
  const key = `c|${rt}|${rb}|${h}|${seg}`;
  let g = geoCache.get(key);
  if (!g) {
    g = new THREE.CylinderGeometry(rt, rb, h, seg);
    geoCache.set(key, g);
  }
  return g;
}
export function sphere(r: number, seg = 12) {
  const key = `s|${r}|${seg}`;
  let g = geoCache.get(key);
  if (!g) {
    g = new THREE.SphereGeometry(r, seg, Math.max(6, seg * 0.75));
    geoCache.set(key, g);
  }
  return g;
}
export function plane(w: number, h: number) {
  const key = `p|${w}|${h}`;
  let g = geoCache.get(key);
  if (!g) {
    g = new THREE.PlaneGeometry(w, h);
    geoCache.set(key, g);
  }
  return g;
}

function mesh(geo: THREE.BufferGeometry, mat: THREE.Material, x = 0, y = 0, z = 0) {
  const m = new THREE.Mesh(geo, mat);
  m.position.set(x, y, z);
  return m;
}

/* ---------- Canvas label textures ---------- */
const texCache = new Map<string, THREE.CanvasTexture>();
const FONT = '"JetBrains Mono", ui-monospace, SFMono-Regular, Menlo, Consolas, monospace';

export function labelTex(
  text: string,
  o: { bg?: string; fg?: string; w?: number; h?: number; size?: number; border?: string; stripes?: string } = {},
) {
  const key = JSON.stringify([text, o]);
  const hit = texCache.get(key);
  if (hit) return hit;
  const w = o.w ?? 512;
  const h = o.h ?? 128;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const g = c.getContext('2d')!;
  if (o.bg) {
    g.fillStyle = o.bg;
    g.fillRect(0, 0, w, h);
  }
  if (o.stripes) {
    g.save();
    g.fillStyle = o.stripes;
    for (let x = -h; x < w + h; x += 56) {
      g.beginPath();
      g.moveTo(x, h);
      g.lineTo(x + 28, h);
      g.lineTo(x + 28 + h, 0);
      g.lineTo(x + h, 0);
      g.fill();
    }
    g.restore();
  }
  if (o.border) {
    g.strokeStyle = o.border;
    g.lineWidth = Math.max(6, h * 0.06);
    g.strokeRect(g.lineWidth / 2, g.lineWidth / 2, w - g.lineWidth, h - g.lineWidth);
  }
  g.fillStyle = o.fg ?? '#fff';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  let size = o.size ?? h * 0.5;
  g.font = `800 ${size}px ${FONT}`;
  while (g.measureText(text).width > w * 0.9 && size > 10) {
    size -= 2;
    g.font = `800 ${size}px ${FONT}`;
  }
  const lines = text.split('\n');
  lines.forEach((line, i) => g.fillText(line, w / 2, h / 2 + (i - (lines.length - 1) / 2) * size * 1.1));
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  texCache.set(key, t);
  return t;
}

export function radialTex(inner: string, outer = 'rgba(0,0,0,0)', size = 128) {
  const key = `r|${inner}|${outer}|${size}`;
  const hit = texCache.get(key);
  if (hit) return hit;
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const g = c.getContext('2d')!;
  const gr = g.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  gr.addColorStop(0, inner);
  gr.addColorStop(1, outer);
  g.fillStyle = gr;
  g.fillRect(0, 0, size, size);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  texCache.set(key, t);
  return t;
}

/* Rack front: dark panel with rows of LEDs */
function rackTex(seed: number) {
  const key = `rack|${seed}`;
  const hit = texCache.get(key);
  if (hit) return hit;
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 256;
  const g = c.getContext('2d')!;
  g.fillStyle = '#0d1419';
  g.fillRect(0, 0, 128, 256);
  let r = seed * 9301 + 49297;
  const rnd = () => ((r = (r * 9301 + 49297) % 233280) / 233280);
  for (let y = 6; y < 250; y += 16) {
    g.fillStyle = '#16212a';
    g.fillRect(6, y, 116, 12);
    g.fillStyle = '#1f2e39';
    g.fillRect(6, y, 116, 2);
    for (let x = 12; x < 60; x += 9) {
      const p = rnd();
      g.fillStyle = p > 0.85 ? '#ff5a4f' : p > 0.6 ? '#ffb547' : p > 0.25 ? '#39ff88' : '#0b2a18';
      g.fillRect(x, y + 4, 4, 4);
    }
    g.fillStyle = '#0a0f13';
    for (let x = 70; x < 116; x += 6) g.fillRect(x, y + 3, 3, 7);
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.magFilter = THREE.NearestFilter;
  texCache.set(key, t);
  return t;
}

/* Floor: dark tiles with grid lines */
export function floorTex() {
  const key = 'floor';
  const hit = texCache.get(key);
  if (hit) return hit;
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const g = c.getContext('2d')!;
  g.fillStyle = '#18222a';
  g.fillRect(0, 0, 256, 256);
  g.fillStyle = '#1e2a33';
  g.fillRect(4, 4, 120, 120);
  g.fillRect(132, 132, 120, 120);
  g.fillStyle = '#0b1115';
  g.fillRect(0, 126, 256, 4);
  g.fillRect(126, 0, 4, 256);
  g.fillStyle = '#2a3a45';
  for (let i = 0; i < 8; i++) for (let j = 0; j < 8; j++) g.fillRect(20 + i * 30, 20 + j * 30, 3, 3);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 8;
  texCache.set(key, t);
  return t;
}

/* ---------- Player: an on-call developer in a hoodie ---------- */
export interface PlayerRig {
  root: THREE.Group;
  body: THREE.Group;
  legL: THREE.Group;
  legR: THREE.Group;
  armL: THREE.Group;
  armR: THREE.Group;
  head: THREE.Group;
  shield: THREE.Mesh;
  pagerEyes: THREE.Group;
  hoodie: THREE.MeshStandardMaterial;
}

export function makePlayer(hoodieColor: string): PlayerRig {
  const root = new THREE.Group();
  const body = new THREE.Group();
  root.add(body);
  const hoodie = applyBend(new THREE.MeshStandardMaterial({ color: hoodieColor, roughness: 0.8 }));
  const pants = std('#1d2a3a');
  const skin = std('#e0a47a');
  const hair = std('#1c1410');
  const shoe = std('#f2f2f2');
  const sole = std('#ff5a4f');
  const dark = std('#14181c', { rough: 0.4, metal: 0.3 });

  const leg = (x: number) => {
    const g = new THREE.Group();
    g.position.set(x, 0.95, 0);
    g.add(mesh(box(0.3, 0.8, 0.32), pants, 0, -0.4, 0));
    g.add(mesh(box(0.34, 0.18, 0.5), shoe, 0, -0.84, -0.08));
    g.add(mesh(box(0.35, 0.05, 0.52), sole, 0, -0.94, -0.08));
    body.add(g);
    return g;
  };
  const legL = leg(-0.2);
  const legR = leg(0.2);

  const torso = mesh(box(0.8, 0.75, 0.45), hoodie, 0, 1.32, 0);
  body.add(torso);
  body.add(mesh(box(0.5, 0.18, 0.05), std('#0a1a10', { emissive: '#39ff88', ei: 0.55 }), 0, 1.35, -0.24)); // chest logo
  body.add(mesh(box(0.86, 0.12, 0.5), hoodie, 0, 0.98, 0)); // hem
  // Backpack with a glowing laptop edge
  body.add(mesh(box(0.62, 0.66, 0.24), dark, 0, 1.32, 0.33));
  body.add(mesh(box(0.5, 0.04, 0.02), glow('#5ee7ff'), 0, 1.55, 0.46));

  const arm = (x: number) => {
    const g = new THREE.Group();
    g.position.set(x, 1.62, 0);
    g.add(mesh(box(0.22, 0.62, 0.24), hoodie, 0, -0.3, 0));
    g.add(mesh(box(0.18, 0.16, 0.2), skin, 0, -0.66, 0));
    body.add(g);
    return g;
  };
  const armL = arm(-0.52);
  const armR = arm(0.52);

  const head = new THREE.Group();
  head.position.set(0, 1.72, 0);
  head.add(mesh(box(0.5, 0.5, 0.48), skin, 0, 0.25, 0));
  // Face (front is -z): tired eyes, eye bags, a flat mouth
  const ink = std('#101214');
  head.add(mesh(box(0.08, 0.08, 0.02), ink, -0.11, 0.3, -0.245));
  head.add(mesh(box(0.08, 0.08, 0.02), ink, 0.11, 0.3, -0.245));
  head.add(mesh(box(0.1, 0.03, 0.02), std('#b77a58'), -0.11, 0.24, -0.245));
  head.add(mesh(box(0.1, 0.03, 0.02), std('#b77a58'), 0.11, 0.24, -0.245));
  head.add(mesh(box(0.14, 0.03, 0.02), ink, 0, 0.13, -0.245));
  head.add(mesh(box(0.54, 0.18, 0.52), hair, 0, 0.53, 0.02));
  head.add(mesh(box(0.54, 0.3, 0.12), hair, 0, 0.38, 0.22));
  head.add(mesh(box(0.56, 0.32, 0.5), hoodie, 0, 0.12, 0.08)); // hood around the neck
  // Headphones
  head.add(mesh(box(0.62, 0.06, 0.12), dark, 0, 0.62, 0));
  head.add(mesh(box(0.1, 0.24, 0.24), dark, -0.3, 0.3, 0));
  head.add(mesh(box(0.1, 0.24, 0.24), dark, 0.3, 0.3, 0));
  head.add(mesh(box(0.02, 0.1, 0.1), glow('#39ff88'), -0.36, 0.3, 0));
  head.add(mesh(box(0.02, 0.1, 0.1), glow('#39ff88'), 0.36, 0.3, 0));
  body.add(head);

  const shieldMat = applyBend(
    new THREE.MeshBasicMaterial({
      color: '#39ff88',
      wireframe: true,
      transparent: true,
      opacity: 0.45,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    }),
  );
  const shield = mesh(new THREE.IcosahedronGeometry(1.3, 1), shieldMat, 0, 1.1, 0);
  shield.visible = false;
  root.add(shield);

  const pager = new THREE.Group();
  pager.position.set(0.29, 1.04, 0.27);
  pager.add(mesh(box(.32,.23,.12), std('#233139'),0,0,0));
  pager.add(mesh(box(.25,.16,.02), glow('#a6f7af'),0,0,.07));
  const pagerEyes = new THREE.Group();
  for (const x of [-.055,.055]) pagerEyes.add(mesh(box(.033,.052,.012), std('#13252a'),x,0,.09));
  pager.add(pagerEyes);
  body.add(pager);
  return { pagerEyes, root, body, legL, legR, armL, armR, head, shield, hoodie: hoodie as THREE.MeshStandardMaterial };
}

/* ---------- Obstacles ---------- */
const LANE_HALF = 1.05;

export function makeRm() {
  // Low barrier: jump over it
  const g = new THREE.Group();
  const face = texMat(labelTex('rm -rf /', { bg: '#2a0b0a', fg: '#ff6b5f', w: 512, h: 128, border: '#ff5a4f' }), { emissive: true });
  const legM = std('#3a4650', { metal: 0.5, rough: 0.4 });
  g.add(mesh(box(LANE_HALF * 2, 0.55, 0.22), std('#c8322a', { emissive: '#ff3b30', ei: 0.25 }), 0, 0.82, 0));
  const plate = mesh(plane(LANE_HALF * 2 - 0.08, 0.5), face, 0, 0.82, -0.115);
  plate.rotation.y = Math.PI;
  g.add(plate);
  const front = mesh(plane(LANE_HALF * 2 - 0.08, 0.5), face, 0, 0.82, 0.115);
  g.add(front);
  g.add(mesh(box(0.14, 0.6, 0.14), legM, -0.85, 0.3, 0));
  g.add(mesh(box(0.14, 0.6, 0.14), legM, 0.85, 0.3, 0));
  g.add(mesh(box(0.6, 0.06, 0.5), legM, -0.85, 0.03, 0));
  g.add(mesh(box(0.6, 0.06, 0.5), legM, 0.85, 0.03, 0));
  for (const x of [-0.7, 0.7]) g.add(mesh(sphere(0.08, 8), glow('#ff5a4f'), x, 1.14, 0));
  // Face the player (player looks toward -z, sees the +z side)
  front.rotation.y = 0;
  return mergeStatic(g);
}

export function makePush() {
  // Overhead beam: slide under it
  const g = new THREE.Group();
  const post = std('#2b3640', { metal: 0.6, rough: 0.35 });
  g.add(mesh(box(0.16, 2.9, 0.16), post, -1.05, 1.45, 0));
  g.add(mesh(box(0.16, 2.9, 0.16), post, 1.05, 1.45, 0));
  g.add(mesh(box(2.3, 1.05, 0.28), std('#b0244a', { emissive: '#ff3b6b', ei: 0.3 }), 0, 1.95, 0));
  const face = texMat(labelTex('git push\n--force', { bg: '#2a0716', fg: '#ff7a92', w: 512, h: 220, border: '#ff4f79', size: 84 }), { emissive: true });
  g.add(mesh(plane(2.18, 0.95), face, 0, 1.95, 0.145));
  g.add(mesh(box(2.3, 0.06, 0.3), glow('#ff4f79'), 0, 1.4, 0));
  return mergeStatic(g);
}

export function makeDeploy() {
  // Tall wall: change lanes
  const g = new THREE.Group();
  g.add(mesh(box(2.2, 3.4, 0.9), std('#2c2412', { rough: 0.6 }), 0, 1.7, 0));
  g.add(mesh(box(2.3, 0.3, 1.0), std('#ffb547', { emissive: '#ffb547', ei: 0.35 }), 0, 3.3, 0));
  const face = texMat(
    labelTex('FRIDAY\n5PM\nDEPLOY', { bg: '#1d1406', fg: '#ffb547', w: 256, h: 384, border: '#ffb547', size: 66, stripes: '#2a1e08' }),
    { emissive: true },
  );
  g.add(mesh(plane(2.0, 3.0), face, 0, 1.65, 0.46));
  for (const x of [-0.8, 0.8]) g.add(mesh(sphere(0.12, 8), glow('#ff5a4f'), x, 3.55, 0));
  return mergeStatic(g);
}

export function makeGhost() {
  // Floating ghost at chest height: jump over or slide under
  const g = new THREE.Group();
  const bodyM = applyBend(
    new THREE.MeshStandardMaterial({ color: '#e4edff', emissive: '#9fb4ff', emissiveIntensity: 0.5, transparent: true, opacity: 0.88, roughness: 0.3 }),
  );
  const inner = new THREE.Group();
  inner.name = 'bob';
  inner.add(mesh(sphere(0.62, 16), bodyM, 0, 1.75, 0));
  inner.add(mesh(cyl(0.62, 0.7, 0.6, 16), bodyM, 0, 1.4, 0));
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2;
    inner.add(mesh(sphere(0.18, 8), bodyM, Math.cos(a) * 0.52, 1.1, Math.sin(a) * 0.52));
  }
  const eye = std('#0b0f1a');
  inner.add(mesh(box(0.14, 0.2, 0.05), eye, -0.2, 1.8, 0.58));
  inner.add(mesh(box(0.14, 0.2, 0.05), eye, 0.2, 1.8, 0.58));
  const tag = texMat(labelTex('works on my machine', { bg: '#0b1222', fg: '#e4edff', w: 512, h: 80, border: '#9fb4ff' }), { emissive: true });
  inner.add(mesh(plane(1.9, 0.3), tag, 0, 2.6, 0));
  g.add(inner);
  return g;
}

export function makeHalluc() {
  // Glitchy crate: jump
  const g = new THREE.Group();
  const inner = new THREE.Group();
  inner.name = 'glitch';
  const face = texMat(labelTex('import\nmagic', { bg: '#04161c', fg: '#5ee7ff', w: 256, h: 256, border: '#5ee7ff', size: 64 }), { emissive: true });
  const crate = new THREE.Mesh(box(1.5, 1.2, 1.2), [
    std('#0b2a33', { emissive: '#5ee7ff', ei: 0.2 }),
    std('#0b2a33', { emissive: '#5ee7ff', ei: 0.2 }),
    std('#0b2a33', { emissive: '#5ee7ff', ei: 0.2 }),
    std('#0b2a33', { emissive: '#5ee7ff', ei: 0.2 }),
    face,
    face,
  ]);
  crate.position.y = 0.6;
  inner.add(crate);
  inner.add(mesh(box(1.6, 0.05, 1.3), glow('#5ee7ff'), 0, 1.22, 0));
  g.add(inner);
  return g;
}

const TRAIN_COLORS = [
  { body: '#1b3b5a', stripe: '#5ee7ff', label: 'BUILD' },
  { body: '#2b2f5a', stripe: '#a7b4ff', label: 'TEST' },
  { body: '#4a2a14', stripe: '#ffb547', label: 'STAGING' },
  { body: '#4a1414', stripe: '#ff5a4f', label: 'PROD' },
];

export const TRAIN_H = 3.2;
export const CAR_LEN = 9.6;

export function makeTrain(cars: number, moving: boolean) {
  const g = new THREE.Group();
  const len = cars * CAR_LEN;
  for (let i = 0; i < cars; i++) {
    const c = TRAIN_COLORS[(i + (moving ? 3 : 0)) % TRAIN_COLORS.length];
    const z = -i * CAR_LEN - CAR_LEN / 2; // front of train at z=0, extends toward -z
    const car = new THREE.Group();
    car.position.z = z;
    car.add(mesh(box(2.3, 2.7, CAR_LEN - 0.4), std(c.body, { rough: 0.5, metal: 0.3 }), 0, 1.75, 0));
    car.add(mesh(box(2.34, 0.18, CAR_LEN - 0.3), glow(c.stripe), 0, 1.2, 0));
    car.add(mesh(box(2.2, 0.15, CAR_LEN - 0.6), std('#0e1419', { metal: 0.6, rough: 0.3 }), 0, TRAIN_H - 0.05, 0));
    car.add(mesh(box(2.0, 0.4, CAR_LEN - 1), std('#11181e'), 0, 0.2, 0));
    const side = texMat(labelTex(c.label, { bg: c.body, fg: c.stripe, w: 512, h: 128, size: 72 }), { emissive: true });
    const sL = mesh(plane(4, 1), side, -1.16, 2.2, 0);
    sL.rotation.y = -Math.PI / 2;
    const sR = mesh(plane(4, 1), side, 1.16, 2.2, 0);
    sR.rotation.y = Math.PI / 2;
    car.add(sL, sR);
    for (const zz of [-CAR_LEN / 2 + 1.5, CAR_LEN / 2 - 1.5]) {
      car.add(mesh(cyl(0.32, 0.32, 2.1, 10), std('#222', { metal: 0.5 }), 0, 0.32, zz));
    }
    car.children[car.children.length - 1].rotation.z = Math.PI / 2;
    car.children[car.children.length - 2].rotation.z = Math.PI / 2;
    g.add(car);
  }
  // Front face
  const front = texMat(
    labelTex(moving ? 'INCOMING\nDEPLOY' : 'CI/CD', {
      bg: moving ? '#2a0806' : '#0d1a26',
      fg: moving ? '#ff5a4f' : '#5ee7ff',
      w: 256,
      h: 256,
      size: 52,
      border: moving ? '#ff5a4f' : '#5ee7ff',
    }),
    { emissive: true },
  );
  g.add(mesh(plane(1.6, 1.3), front, 0, 2.25, 0.01));
  const lamp = glow(moving ? '#fff3c4' : '#9fe8ff');
  g.add(mesh(sphere(0.16, 10), lamp, -0.75, 0.95, 0.05));
  g.add(mesh(sphere(0.16, 10), lamp, 0.75, 0.95, 0.05));
  if (moving) {
    const beam = mesh(
      plane(2.2, 14),
      applyBend(new THREE.MeshBasicMaterial({ map: radialTex('rgba(255,240,200,0.35)'), transparent: true, depthWrite: false, toneMapped: false })),
      0,
      0.03,
      7,
    );
    beam.rotation.x = -Math.PI / 2;
    g.add(beam);
  }
  g.userData.len = len;
  return mergeStatic(g);
}

export const RAMP_LEN = 7;
export function makeRamp() {
  const g = new THREE.Group();
  const shape = new THREE.Shape();
  shape.moveTo(0, 0);
  shape.lineTo(RAMP_LEN, 0);
  shape.lineTo(RAMP_LEN, TRAIN_H);
  shape.lineTo(0, 0);
  const geo = new THREE.ExtrudeGeometry(shape, { depth: 2.2, bevelEnabled: false });
  geo.translate(0, 0, -1.1);
  const m = new THREE.Mesh(geo, std('#3a4650', { metal: 0.6, rough: 0.35 }));
  // Shape X runs along the track: rotate so +X maps to -Z (toward the train)
  m.rotation.y = Math.PI / 2;
  g.add(m);
  const stripeMat = glow('#ffb547');
  for (let i = 0; i < 5; i++) {
    const t = (i + 0.5) / 5;
    const s = mesh(box(2.0, 0.04, 0.18), stripeMat, 0, t * TRAIN_H + 0.04, -t * RAMP_LEN);
    s.rotation.x = Math.atan2(TRAIN_H, RAMP_LEN);
    g.add(s);
  }
  return mergeStatic(g);
}

/* ---------- Pickups ---------- */
let coffeeGeo: THREE.BufferGeometry | null = null;
let coffeeMat: THREE.Material | null = null;

/** One mesh per cup: the parts are merged into a single vertex-coloured geometry. */
export function makeCoffee() {
  if (!coffeeGeo) {
    const part = (geo: THREE.BufferGeometry, color: string, m: THREE.Matrix4) => {
      const g = (geo.index ? geo.toNonIndexed() : geo.clone()).applyMatrix4(m);
      const c = new THREE.Color(color);
      const n = g.attributes.position.count;
      const arr = new Float32Array(n * 3);
      for (let i = 0; i < n; i++) arr.set([c.r, c.g, c.b], i * 3);
      g.setAttribute('color', new THREE.BufferAttribute(arr, 3));
      g.deleteAttribute('uv');
      return g;
    };
    const at = (x: number, y: number, z = 0) => new THREE.Matrix4().makeTranslation(x, y, z);
    const handle = new THREE.TorusGeometry(0.13, 0.04, 6, 12);
    coffeeGeo = mergeGeometries([
      part(new THREE.CylinderGeometry(0.3, 0.24, 0.55, 14), '#f5efe6', at(0, 0)),
      part(new THREE.CylinderGeometry(0.31, 0.27, 0.22, 14), '#9a6431', at(0, -0.02)),
      part(new THREE.CylinderGeometry(0.33, 0.33, 0.08, 14), '#3b2a20', at(0, 0.31)),
      part(handle, '#f5efe6', at(0.32, 0.02)),
    ])!;
    coffeeGeo.scale(0.8, 0.8, 0.8);
    coffeeMat = applyBend(
      new THREE.MeshStandardMaterial({ vertexColors: true, emissive: '#ffcf8a', emissiveIntensity: 0.28, roughness: 0.4 }),
    );
  }
  const g = new THREE.Group();
  const spin = new THREE.Mesh(coffeeGeo, coffeeMat!);
  spin.name = 'spin';
  g.add(spin);
  return g;
}

const POWER_LOOK: Record<string, { color: string; icon: string }> = {
  shield: { color: '#39ff88', icon: '✓' },
  magnet: { color: '#5ee7ff', icon: '{ }' },
  double: { color: '#ffb547', icon: '2X' },
  boost: { color: '#ff5a4f', icon: '⚡' },
};

export function makePower(kind: string) {
  const look = POWER_LOOK[kind];
  const g = new THREE.Group();
  const spin = new THREE.Group();
  spin.name = 'spin';
  const face = texMat(labelTex(look.icon, { bg: '#071015', fg: look.color, w: 256, h: 256, border: look.color, size: 120 }), { emissive: true });
  spin.add(mesh(box(0.85, 0.85, 0.85), face));
  spin.add(new THREE.LineSegments(new THREE.EdgesGeometry(box(0.92, 0.92, 0.92)), applyBend(new THREE.LineBasicMaterial({ color: look.color, toneMapped: false }))));
  g.add(spin);
  const halo = mesh(
    plane(2, 2),
    applyBend(new THREE.MeshBasicMaterial({ map: radialTex(hexA(look.color, 0.5)), transparent: true, depthWrite: false, toneMapped: false })),
  );
  g.add(halo);
  return g;
}

function hexA(hex: string, a: number) {
  const n = parseInt(hex.slice(1), 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;
}

/* ---------- Environment chunk: floor, rails, server racks, ceiling lights ---------- */
export const CHUNK_LEN = 48;

export function makeChunk(seed: number, ledMats: THREE.Material[]) {
  const g = new THREE.Group();
  const floor = new THREE.Mesh(plane(13, CHUNK_LEN), applyBend(new THREE.MeshStandardMaterial({ map: floorTex(), roughness: 0.85 })));
  const ft = (floor.material as THREE.MeshStandardMaterial).map!;
  ft.repeat.set(4, CHUNK_LEN / 3.25);
  floor.rotation.x = -Math.PI / 2;
  floor.position.z = -CHUNK_LEN / 2;
  g.add(floor);

  // Twin rails and shared sleepers make each running lane readable at speed.
  const steel = std('#80949f', { metal: 0.55, rough: 0.38 });
  for (const center of LANES) {
    for (const offset of [-0.74, 0.74]) {
      g.add(mesh(box(0.1, 0.1, CHUNK_LEN), steel, center + offset, 0.07, -CHUNK_LEN / 2));
    }
  }
  for (let z = 1; z < CHUNK_LEN; z += 2) {
    g.add(mesh(box(7.4, 0.04, 0.22), std('#413d41'), 0, 0.022, -z));
  }
  const routes = [
    { name: '01   CACHE CENTRAL', color: '#51e8ba' },
    { name: '02   DEPLOY YARD', color: '#ffc25b' },
    { name: '03   EDGE TERMINAL', color: '#82baff' },
  ];
  const route = routes[Math.floor(seed / 2) % routes.length];
  for (const side of [-1, 1]) {
    g.add(mesh(box(0.65, 0.5, CHUNK_LEN), std('#364552'), side * 5.65, 0.25, -CHUNK_LEN / 2));
    g.add(mesh(box(0.12, 0.03, CHUNK_LEN), glow(route.color), side * 5.36, 0.52, -CHUNK_LEN / 2));
  }

  // Server racks on both sides
  for (const side of [-1, 1]) {
    for (let i = 0; i < 6; i++) {
      const z = -i * 8 - 4;
      const rack = new THREE.Group();
      rack.position.set(side * 7.4, 0, z);
      rack.add(mesh(box(2, 5.6, 7.6), std('#151c22', { rough: 0.6, metal: 0.3 }), 0, 2.8, 0));
      const front = new THREE.Mesh(plane(7.2, 5.2), ledMats[(seed + i + (side > 0 ? 3 : 0)) % ledMats.length]);
      front.position.set(-side * 1.01, 2.8, 0);
      front.rotation.y = side > 0 ? -Math.PI / 2 : Math.PI / 2;
      rack.add(front);
      rack.add(mesh(box(2.1, 0.12, 7.7), glow(i % 2 ? '#1f6b45' : '#173f2c'), 0, 5.66, 0));
      g.add(rack);
    }
    // Cable tray along the top
    g.add(mesh(box(0.8, 0.12, CHUNK_LEN), std('#2a333b', { metal: 0.6 }), side * 5.6, 6.6, -CHUNK_LEN / 2));
  }

  // Ceiling light bars
  for (let i = 0; i < 4; i++) {
    const z = -i * 12 - 6;
    g.add(mesh(box(9, 0.1, 0.35), glow('#6fae98'), 0, 7.6, z));
    g.add(mesh(box(0.08, 1.2, 0.08), std('#2a333b'), -4, 8.2, z));
    g.add(mesh(box(0.08, 1.2, 0.08), std('#2a333b'), 4, 8.2, z));
  }

  // A status screen hanging over the track every other chunk
  if (seed % 2 === 0) {
    const t = labelTex(route.name, { bg: '#101d2b', fg: route.color, w: 1024, h: 160, border: route.color, size: 88 });
    const screen = mesh(plane(7, 1.1), texMat(t, { emissive: true }), 0, 6.4, -CHUNK_LEN / 2);
    g.add(screen);
    g.add(mesh(box(7.3, 1.3, 0.12), std('#0d1216'), 0, 6.4, -CHUNK_LEN / 2 - 0.08));
  }
  return mergeStatic(g);
}

export function makeRackMaterials() {
  const mats: THREE.MeshBasicMaterial[] = [];
  for (let i = 0; i < 6; i++) {
    const t = rackTex(i + 1).clone();
    t.wrapS = THREE.RepeatWrapping;
    t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(4, 1.4);
    t.needsUpdate = true;
    mats.push(applyBend(new THREE.MeshBasicMaterial({ map: t, color: '#9ab0bb' })));
  }
  return mats;
}
