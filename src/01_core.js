// ============================================================================
// 01 CORE — imports, math, geo projection, terrain function, input, grids
// Engine-independent where possible (plain numbers / {x,y,z}); three.js is
// used only by render-side modules. Follows repo skills: threejs-scene-setup,
// input-systems, performance-optimization, physics-tuning.
// ============================================================================
import * as THREE from 'three';
import { Sky } from 'three/addons/objects/Sky.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js';
import * as SkeletonUtils from 'three/addons/utils/SkeletonUtils.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { GTAOPass } from 'three/addons/postprocessing/GTAOPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { FXAAShader } from 'three/addons/shaders/FXAAShader.js';
const IS_TOUCH = (matchMedia && matchMedia('(pointer: coarse)').matches) || 'ontouchstart' in window;

const $ = (id) => document.getElementById(id);
const statusEl = $('status');
const setStatus = (t) => { if (statusEl) statusEl.textContent = t; };

// ---------- math -------------------------------------------------------------
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const lerp = (a, b, t) => a + (b - a) * t;
// frame-rate independent exponential smoothing (camera-systems skill)
const damp = (a, b, rate, dt) => a + (b - a) * (1 - Math.exp(-rate * dt));
const smooth = (e0, e1, x) => { const t = clamp((x - e0) / (e1 - e0), 0, 1); return t * t * (3 - 2 * t); };
const wrapAngle = (a) => { while (a > Math.PI) a -= 2 * Math.PI; while (a < -Math.PI) a += 2 * Math.PI; return a; };
const dampAngle = (a, b, rate, dt) => a + wrapAngle(b - a) * (1 - Math.exp(-rate * dt));
const TAU = Math.PI * 2;

function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const hash2 = (x, z) => {
  let h = Math.imul(x | 0, 374761393) + Math.imul(z | 0, 668265263);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
};

// ---------- geo: local tangent plane, 1 unit = 1 metre ------------------------
// Origin: Skanderbeg Square, Prishtina. +X = east, -Z = north, +Y = up.
const GEO = {
  lat0: 42.6636, lon0: 21.1638, alt0: 652,
  mLat: 0, mLon: 0,
  init() {
    const p = this.lat0 * Math.PI / 180;
    this.mLat = 111132.954 - 559.822 * Math.cos(2 * p) + 1.175 * Math.cos(4 * p);
    this.mLon = 111412.84 * Math.cos(p) - 93.5 * Math.cos(3 * p);
  },
  project(lat, lon) { return { x: (lon - this.lon0) * this.mLon, z: -(lat - this.lat0) * this.mLat }; },
  unproject(x, z) { return { lat: this.lat0 - z / this.mLat, lon: this.lon0 + x / this.mLon }; },
};
GEO.init();
const WORLD_HALF = 4800;           // playable square: 9.6 km × 9.6 km at 1:1 (reaches Kolegji AAB in the west)

// ---------- terrain (analytic so physics and mesh agree) ---------------------
function vnoise(x, z) {
  const xi = Math.floor(x), zi = Math.floor(z), xf = x - xi, zf = z - zi;
  const u = xf * xf * (3 - 2 * xf), v = zf * zf * (3 - 2 * zf);
  const a = hash2(xi, zi), b = hash2(xi + 1, zi), c = hash2(xi, zi + 1), d = hash2(xi + 1, zi + 1);
  return (a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v) * 2 - 1;
}
function fbm(x, z) { return vnoise(x, z) * 0.55 + vnoise(x * 2.1 + 17, z * 2.1 - 9) * 0.28 + vnoise(x * 4.3 - 5, z * 4.3 + 31) * 0.17; }
// Elevation relative to Skanderbeg Square (~652 m ASL). Shapes: Sunny Hill/Mati to the
// east, Gërmia hills rising NE toward ~850–900 m, Dragodan/Arbëria to the west.
// flattened building pads (Kolegji AAB campus): [x, z] from GEO, flat inside r1, blended out to r2
const FLAT_PADS = [{ x: -4243.8, z: 2643.7, r1: 130, r2: 210 }];
function terrainAnalytic(x, z) {
  let h = 0;
  h += 55 * smooth(300, 1800, x);
  h += 160 * smooth(1700, 3300, x) * (0.55 + 0.45 * smooth(1500, -1500, z));
  h += 48 * smooth(-500, -2300, x) * (0.7 + 0.3 * smooth(-800, 800, z));
  h -= 14 * smooth(700, 2800, z);
  const r = Math.hypot(x, z);
  h -= 72 * smooth(-2700, -4300, x); // down to the Fushë Kosovë plain
  h += (1.5 + 16 * smooth(700, 2600, r)) * fbm(x * 0.0021, z * 0.0021) * (1 - 0.8 * smooth(-3000, -4200, x));
  for (const p of FLAT_PADS) { const d = Math.hypot(x - p.x, z - p.z); if (d < p.r2) { if (p.h === undefined) { p.h = 0; const hh = terrainAnalyticRaw(p.x, p.z); p.h = hh; } h += (p.h - h) * (1 - smooth(p.r1, p.r2, d)); } }
  return h;
}
function terrainAnalyticRaw(x, z) { const save = FLAT_PADS.length; const pads = FLAT_PADS.splice(0, save); const h = terrainAnalytic(x, z); FLAT_PADS.push(...pads); return h; }

let terrainH = terrainAnalytic;
const setTerrainFn = (fn) => { terrainH = fn; };

// ---------- input: named actions, keyboard + gamepad (input-systems skill) ----
const BINDINGS = {
  fwd: ['KeyW'], back: ['KeyS'], left: ['KeyA'], right: ['KeyD'],
  camL: ['ArrowLeft'], camR: ['ArrowRight'], camU: ['ArrowUp'], camD: ['ArrowDown'],
  attack: ['KeyF'], aim: ['Mouse2'], nextWeapon: ['KeyX'], drop: ['KeyG'], jetpack: ['KeyJ'], minigame: ['KeyB'], locker: ['KeyL'], confirm: ['Enter', 'NumpadEnter'],
  jump: ['Space'], sprint: ['ShiftLeft', 'ShiftRight'], crouch: ['KeyC', 'ControlLeft'], interact: ['KeyE'],
  punch: ['KeyF'], horn: ['KeyQ'], map: ['KeyM'], help: ['KeyH'], next: ['Tab'], pause: ['KeyP'], debug: ['F3'],
  c1: ['Digit1'], c2: ['Digit2'], c3: ['Digit3'], c4: ['Digit4'], c5: ['Digit5'], c6: ['Digit6'],
  time: ['KeyT'], hourUp: ['BracketRight'], hourDown: ['BracketLeft'], weather: ['KeyR'], esc: ['Escape'],
};
const GP = { jump: 0, crouch: 1, attack: 2, interact: 3, prev: 4, next: 5, map: 8, pause: 9, sprint: 10, nextWeapon: 13, jetpack: 12 };

const Input = {
  down: new Set(), edge: new Set(), mdx: 0, mdy: 0, touch: { x: 0, y: 0, held: new Set(), edge: new Set(), ldx: 0, ldy: 0 }, wheel: 0, locked: false, dragging: false,
  gp: null, gpPrev: [], gpEdge: new Set(), lastDevice: 'kbm', jumpBufferT: -1, gameTime: 0,
  init(canvas) {
    addEventListener('keydown', (e) => {
      if (e.code === 'Tab' || e.code === 'Space' || e.code.startsWith('Arrow')) e.preventDefault();
      if (e.target && (e.target.tagName === 'INPUT' || e.target.tagName === 'SELECT')) return;
      if (!e.repeat) { this.edge.add(e.code); if (e.code === 'Space') this.jumpBufferT = this.gameTime; }
      this.down.add(e.code); this.lastDevice = 'kbm';
    });
    addEventListener('keyup', (e) => this.down.delete(e.code));
    addEventListener('blur', () => this.down.clear());
    canvas.addEventListener('click', () => { if (!this.locked && canvas.requestPointerLock) canvas.requestPointerLock(); });
    document.addEventListener('pointerlockchange', () => { this.locked = document.pointerLockElement === canvas; });
    canvas.addEventListener('mousedown', () => { this.dragging = true; });
    addEventListener('mouseup', () => { this.dragging = false; });
    addEventListener('mousemove', (e) => {
      if (this.locked || this.dragging) { this.mdx += e.movementX || 0; this.mdy += e.movementY || 0; }
      else if (e.target === canvas && this.hoverLook) { this.mdx += (e.movementX || 0) * 0.6; this.mdy += (e.movementY || 0) * 0.6; }
    });
    canvas.addEventListener('mousedown', (e) => { if (e.button === 0 && this.locked) { this.edge.add('Mouse0'); this.down.add('Mouse0'); } if (e.button === 2) this.down.add('Mouse2'); });
    canvas.addEventListener('contextmenu', (e) => e.preventDefault());
    addEventListener('mouseup', (e) => { if (e.button === 0) this.down.delete('Mouse0'); if (e.button === 2) this.down.delete('Mouse2'); });
    canvas.addEventListener('wheel', (e) => { this.wheel += Math.sign(e.deltaY); }, { passive: true });
  },
  hoverLook: true,
  held(a) { if (a === 'attack' && this.down.has('Mouse0')) return true; if (this.touch.held.has(a)) return true; const b = BINDINGS[a]; if (b) for (const c of b) if (this.down.has(c)) return true;
    const g = GP[a]; return g !== undefined && !!(this.gp && this.gp.buttons[g] && this.gp.buttons[g].pressed); },
  pressed(a) { if (a === 'attack' && this.edge.has('Mouse0')) return true; if (this.touch.edge.has(a)) return true; const b = BINDINGS[a]; if (b) for (const c of b) if (this.edge.has(c)) return true; return this.gpEdge.has(a); },
  touchPress(a) { this.touch.held.add(a); this.touch.edge.add(a); if (a === 'jump') this.jumpBufferT = this.gameTime; this.lastDevice = 'touch'; },
  touchRelease(a) { this.touch.held.delete(a); },
  // buffered discrete press measured in game time (skill: 0.1–0.2 s window)
  consumeJump(win = 0.15) { if (this.jumpBufferT >= 0 && this.gameTime - this.jumpBufferT <= win) { this.jumpBufferT = -1; return true; } return false; },
  clearBuffers() { this.jumpBufferT = -1; },
  // radial deadzone with rescale
  stick(x, y, dz = 0.18) { const m = Math.hypot(x, y); if (m < dz) return [0, 0]; const s = Math.min(1, (m - dz) / (1 - dz)) / m; return [x * s, y * s]; },
  poll(gameTime) {
    this.gameTime = gameTime; this.gpEdge.clear(); this.gp = null;
    const pads = navigator.getGamepads ? navigator.getGamepads() : [];
    for (const p of pads) if (p && p.connected) { this.gp = p; break; }
    if (this.gp) {
      const btn = this.gp.buttons;
      for (const [name, idx] of Object.entries(GP)) {
        const now = !!(btn[idx] && btn[idx].pressed);
        if (now && !this.gpPrev[idx]) { this.gpEdge.add(name); this.lastDevice = 'pad'; if (name === 'jump') this.jumpBufferT = gameTime; }
        this.gpPrev[idx] = now;
      }
    }
  },
  move() { // x: right, y: forward, length ≤ 1
    let x = (this.held('right') ? 1 : 0) - (this.held('left') ? 1 : 0);
    let y = (this.held('fwd') ? 1 : 0) - (this.held('back') ? 1 : 0);
    if (this.gp) { const [sx, sy] = this.stick(this.gp.axes[0] || 0, this.gp.axes[1] || 0); x += sx; y -= sy; }
    x += this.touch.x; y += this.touch.y;
    const m = Math.hypot(x, y); if (m > 1) { x /= m; y /= m; }
    return [x, y];
  },
  look() { let x = (this.held('camR') ? 1 : 0) - (this.held('camL') ? 1 : 0), y = (this.held('camD') ? 1 : 0) - (this.held('camU') ? 1 : 0); if (this.gp) { const [sx, sy] = this.stick(this.gp.axes[2] || 0, this.gp.axes[3] || 0, 0.15); x += sx; y += sy; } return [x, y]; },
  throttle() { return Math.max(this.held('fwd') ? 1 : 0, this.gp && this.gp.buttons[7] ? this.gp.buttons[7].value : 0, Math.max(0, this.touch.y)); },
  brake() { return Math.max(this.held('back') ? 1 : 0, this.gp && this.gp.buttons[6] ? this.gp.buttons[6].value : 0, Math.max(0, -this.touch.y)); },
  endFrame() { this.edge.clear(); this.touch.edge.clear(); this.mdx = 0; this.mdy = 0; this.wheel = 0; },
};

// ---------- spatial partitioning ---------------------------------------------
// Static grid for world colliders / road segments (items inserted by AABB).
class StaticGrid {
  constructor(cell = 32) { this.cell = cell; this.n = Math.ceil((WORLD_HALF * 2) / cell); this.cells = new Map(); this.stamp = 1; }
  key(ix, iz) { return iz * this.n + ix; }
  ix(v) { return clamp(Math.floor((v + WORLD_HALF) / this.cell), 0, this.n - 1); }
  insert(item, minx, minz, maxx, maxz) {
    const x0 = this.ix(minx), x1 = this.ix(maxx), z0 = this.ix(minz), z1 = this.ix(maxz);
    for (let iz = z0; iz <= z1; iz++) for (let ix = x0; ix <= x1; ix++) {
      const k = this.key(ix, iz); let c = this.cells.get(k); if (!c) { c = []; this.cells.set(k, c); } c.push(item);
    }
  }
  query(minx, minz, maxx, maxz, out) {
    out.length = 0; const s = ++this.stamp;
    const x0 = this.ix(minx), x1 = this.ix(maxx), z0 = this.ix(minz), z1 = this.ix(maxz);
    for (let iz = z0; iz <= z1; iz++) for (let ix = x0; ix <= x1; ix++) {
      const c = this.cells.get(this.key(ix, iz)); if (!c) continue;
      for (let i = 0; i < c.length; i++) { const it = c[i]; if (it._q !== s) { it._q = s; out.push(it); } }
    }
    return out;
  }
  clear() { this.cells.clear(); }
}
// Dynamic grid for agents: allocation-free linked lists rebuilt each frame.
class DynamicGrid {
  constructor(cell, maxItems) {
    this.cell = cell; this.n = Math.ceil((WORLD_HALF * 2) / cell);
    this.head = new Int32Array(this.n * this.n).fill(-1); this.next = new Int32Array(maxItems).fill(-1);
    this.used = new Int32Array(maxItems); this.usedN = 0;
  }
  ix(v) { return clamp(Math.floor((v + WORLD_HALF) / this.cell), 0, this.n - 1); }
  reset() { for (let i = 0; i < this.usedN; i++) this.head[this.used[i]] = -1; this.usedN = 0; }
  add(id, x, z) {
    const k = this.ix(z) * this.n + this.ix(x);
    if (this.head[k] === -1) this.used[this.usedN++] = k;
    this.next[id] = this.head[k]; this.head[k] = id;
  }
  // calls fn(id) for ids in cells overlapping the radius box
  each(x, z, r, fn) {
    const x0 = this.ix(x - r), x1 = this.ix(x + r), z0 = this.ix(z - r), z1 = this.ix(z + r);
    for (let iz = z0; iz <= z1; iz++) for (let ix = x0; ix <= x1; ix++) {
      for (let id = this.head[iz * this.n + ix]; id !== -1; id = this.next[id]) fn(id);
    }
  }
}

// ---------- 2D geometry helpers ----------------------------------------------
function pointInPoly(pts, x, z) {
  let inside = false;
  for (let i = 0, j = pts.length - 2; i < pts.length; j = i, i += 2) {
    const xi = pts[i], zi = pts[i + 1], xj = pts[j], zj = pts[j + 1];
    if ((zi > z) !== (zj > z) && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) inside = !inside;
  }
  return inside;
}
const _cp = { d: 0, nx: 0, nz: 0, push: 0 };
// circle vs polygon: returns _cp with outward normal and push distance, or null
function circlePoly(pts, x, z, r) {
  let best = Infinity, bx = 0, bz = 0;
  for (let i = 0, j = pts.length - 2; i < pts.length; j = i, i += 2) {
    const ax = pts[j], az = pts[j + 1], ex = pts[i] - ax, ez = pts[i + 1] - az;
    const l2 = ex * ex + ez * ez || 1e-9; const t = clamp(((x - ax) * ex + (z - az) * ez) / l2, 0, 1);
    const qx = ax + ex * t, qz = az + ez * t, d2 = (x - qx) ** 2 + (z - qz) ** 2;
    if (d2 < best) { best = d2; bx = qx; bz = qz; }
  }
  const d = Math.sqrt(best), inside = pointInPoly(pts, x, z);
  if (!inside && d >= r) return null;
  let nx = x - bx, nz = z - bz; const l = Math.hypot(nx, nz) || 1e-6; nx /= l; nz /= l;
  if (inside) { nx = -nx; nz = -nz; _cp.push = d + r; } else _cp.push = r - d;
  _cp.d = d; _cp.nx = nx; _cp.nz = nz; return _cp;
}
function distPointSeg(px, pz, ax, az, bx, bz) {
  const ex = bx - ax, ez = bz - az, l2 = ex * ex + ez * ez || 1e-9;
  const t = clamp(((px - ax) * ex + (pz - az) * ez) / l2, 0, 1);
  return { d: Math.hypot(px - ax - ex * t, pz - az - ez * t), t };
}
function segIntersect(ax, az, bx, bz, cx, cz, dx, dz) {
  const rX = bx - ax, rZ = bz - az, sX = dx - cx, sZ = dz - cz, den = rX * sZ - rZ * sX;
  if (Math.abs(den) < 1e-9) return null;
  const t = ((cx - ax) * sZ - (cz - az) * sX) / den, u = ((cx - ax) * rZ - (cz - az) * rX) / den;
  if (t < 1e-6 || t > 1 - 1e-6 || u < 1e-6 || u > 1 - 1e-6) return null;
  return { t, u, x: ax + rX * t, z: az + rZ * t };
}
