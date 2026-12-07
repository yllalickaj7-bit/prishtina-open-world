// ============================================================================
// 07 VEHICLES — pooled cars (instanced rendering), arcade car physics with
// drift/damage/suspension, lane-following traffic AI with signals, parked cars,
// and parked bicycles that become rideable Bike entities.
// ============================================================================
const CAR_VARIANTS = [
  { name: 'sedan', L: 4.6, W: 1.82, H: 1.45, cabin: [0.5, -0.05], cabinH: 0.52, wb: 2.7, w: 0.33 },
  { name: 'hatch', L: 4.0, W: 1.76, H: 1.5, cabin: [0.58, -0.12], cabinH: 0.58, wb: 2.5, w: 0.2 },
  { name: 'suv', L: 4.7, W: 1.92, H: 1.78, cabin: [0.62, -0.08], cabinH: 0.66, wb: 2.8, w: 0.15 },
  { name: 'taxi', L: 4.6, W: 1.82, H: 1.45, cabin: [0.5, -0.05], cabinH: 0.52, wb: 2.7, w: 0.08, color: '#f2c21b', sign: true },
  { name: 'van', L: 5.0, W: 1.95, H: 2.1, cabin: [0.82, -0.04], cabinH: 1.05, wb: 3.1, w: 0.07, color: '#e8e8e6' },
  { name: 'pickup', L: 5.2, W: 1.9, H: 1.8, cabin: [0.34, 0.1], cabinH: 0.62, wb: 3.1, w: 0.06, bed: true },
  { name: 'bus', L: 11.5, W: 2.5, H: 3.1, cabin: [0.94, 0], cabinH: 1.5, wb: 6.2, w: 0.04, color: '#c8102e', bus: true },
  { name: 'police', L: 4.7, W: 1.85, H: 1.5, cabin: [0.5, -0.05], cabinH: 0.55, wb: 2.75, w: 0.04, color: '#f4f6f8', police: true },
  { name: 'yugo', L: 3.5, W: 1.55, H: 1.4, cabin: [0.6, -0.08], cabinH: 0.56, wb: 2.15, w: 0.08, boxy: true },
  { name: 'coupe', L: 4.5, W: 1.9, H: 1.25, cabin: [0.42, -0.1], cabinH: 0.42, wb: 2.6, w: 0.07, low: true },
  { name: 'kombi', L: 5.2, W: 2.0, H: 2.35, cabin: [0.9, 0], cabinH: 1.25, wb: 3.3, w: 0.06, color: '#f2f2f0' },
  { name: 'boxtruck', L: 7.2, W: 2.3, H: 3.1, cabin: [0.28, 0.33], cabinH: 0.9, wb: 4.3, w: 0.04, truck: true },
];
const CAR_COLORS = ['#e9e9e6', '#f4f4f1', '#e2e3e0', '#b9bcc0', '#a7abb0', '#c9ccd1', '#6b6f75', '#4b4f55', '#3a3e44', '#1b1d20', '#111214', '#232528', '#7d1a1a', '#1d3557', '#2c3e50', '#5c5446', '#8a8070', '#0f2a44']; // real fleet mix: whites, silvers, greys, blacks

function carGeometry(v) {
  const parts = [], white = [1, 1, 1], glass = [0.08, 0.1, 0.12], trim = [0.13, 0.13, 0.14], grille = [0.06, 0.06, 0.06], chrome = [0.7, 0.72, 0.75];
  const push = (g, c) => { g = g.index ? g.toNonIndexed() : g; const n = g.attributes.position.count, col = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) col.set(c, i * 3); g.setAttribute('color', new THREE.BufferAttribute(col, 3)); if (g.attributes.uv) g.deleteAttribute('uv'); parts.push(g); };
  const rb = (w, h, d, x, y, z, c, r = 0.12) => push(new RoundedBoxGeometry(w, h, d, 3, Math.min(r, h / 2 - 0.01, w / 2 - 0.01)).translate(x, y, z), c);
  const add = (w, h, d, x, y, z, c) => push(new THREE.BoxGeometry(w, h, d).translate(x, y, z), c);
  const bodyH = v.H - v.cabinH - 0.32;
  rb(v.W, bodyH, v.L, 0, 0.32 + bodyH / 2, 0, white, v.boxy ? 0.05 : v.low ? 0.22 : 0.16);                         // lower body
  const cl = v.L * v.cabin[0], cz = v.L * v.cabin[1], cy = 0.32 + bodyH;
  rb(v.W * 0.88, v.cabinH, cl, 0, cy + v.cabinH / 2 - 0.02, cz, glass, 0.14);       // glasshouse
  rb(v.W * 0.9, 0.07, cl * 0.9, 0, cy + v.cabinH, cz, white, 0.03);                  // roof
  for (const s of [-1, 1]) { add(0.05, v.cabinH, 0.1, s * v.W * 0.44, cy + v.cabinH / 2, cz + cl / 2 - 0.08, white); add(0.05, v.cabinH, 0.1, s * v.W * 0.44, cy + v.cabinH / 2, cz - cl / 2 + 0.08, white);
    add(0.04, 0.06, v.L * 0.82, s * (v.W / 2 + 0.003), 0.6, 0, chrome); add(0.06, 0.08, 0.16, s * (v.W / 2 + 0.05), cy + 0.05, cz + cl / 2 - 0.1, trim); } // pillars, trim, mirrors
  rb(v.W + 0.02, 0.2, 0.24, 0, 0.42, v.L / 2 - 0.08, trim, 0.08); rb(v.W + 0.02, 0.2, 0.24, 0, 0.42, -v.L / 2 + 0.08, trim, 0.08);
  add(v.W * 0.46, 0.15, 0.04, 0, 0.64, v.L / 2 + 0.01, grille);
  for (const zz of [v.wb / 2, -v.wb / 2]) for (const s of [-1, 1]) push(new THREE.TorusGeometry(0.37, 0.06, 6, 14, Math.PI).rotateY(Math.PI / 2).translate(s * (v.W / 2 - 0.02), 0.34, zz), trim); // wheel arches
  if (v.truck) { add(v.W, v.H - 0.5, v.L * 0.66, 0, 0.45 + (v.H - 0.5) / 2, -v.L * 0.16, [0.95, 0.95, 0.93]); }
  if (v.bed) { add(v.W * 0.96, 0.08, v.L * 0.38, 0, cy - 0.02, -v.L * 0.27, trim); for (const s of [-1, 1]) add(0.06, 0.35, v.L * 0.38, s * v.W * 0.47, cy + 0.15, -v.L * 0.27, white); }
  if (v.bus) { for (let i = 0; i < 6; i++) add(0.02, v.cabinH * 0.7, 1.3, v.W / 2 + 0.005, cy + v.cabinH * 0.5, -v.L / 2 + 1.2 + i * 1.75, glass); add(v.W * 0.8, 0.35, 0.03, 0, cy + v.cabinH - 0.25, v.L / 2 + 0.01, [0.05, 0.05, 0.05]); }
  return mergeGeometries(parts);
}
function carLightsGeometry(v) {
  const parts = []; const add = (w, h, d, x, y, z, c) => { const g = new THREE.BoxGeometry(w, h, d).translate(x, y, z).toNonIndexed(); const n = g.attributes.position.count, col = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) col.set(c, i * 3); g.setAttribute('color', new THREE.BufferAttribute(col, 3)); g.deleteAttribute('uv'); g.deleteAttribute('normal'); parts.push(g); };
  for (const s of [-1, 1]) { add(0.34, 0.1, 0.05, s * v.W * 0.33, 0.72, v.L / 2 + 0.01, [1, 0.97, 0.85]); add(0.34, 0.12, 0.05, s * v.W * 0.36, 0.8, -v.L / 2 - 0.01, [0.9, 0.05, 0.03]); }
  const top = v.H + 0.02;
  if (v.sign) add(0.55, 0.16, 0.22, 0, top + 0.08, v.L * v.cabin[1], [1, 0.95, 0.6]);
  if (v.police) { add(0.5, 0.12, 0.25, -0.28, top + 0.06, v.L * v.cabin[1], [0.05, 0.25, 1]); add(0.5, 0.12, 0.25, 0.28, top + 0.06, v.L * v.cabin[1], [1, 0.05, 0.05]); }
  if (v.bus) add(v.W * 0.7, 0.25, 0.03, 0, v.H - 0.3, v.L / 2 + 0.02, [1, 0.6, 0.1]);
  return mergeGeometries(parts);
}

const CAR_IDLE_INPUT = { thr: 0, brk: 1, steer: 0, hand: false };
class CarSystem {
  constructor(scene, world, quality) {
    this.scene = scene; this.world = world; this.max = { low: 90, med: 190, high: 300 }[quality];
    this.cars = []; this.grid = new DynamicGrid(16, this.max + 8); this.R = mulberry32(77);
    this.meshes = CAR_VARIANTS.map((v) => {
      const m = new THREE.InstancedMesh(carGeometry(v), this.paintMat ||= (quality === 'low' || IS_TOUCH
        ? new THREE.MeshStandardMaterial({ vertexColors: true, metalness: 0.55, roughness: 0.3, envMapIntensity: 1.2 })
        : new THREE.MeshPhysicalMaterial({ vertexColors: true, metalness: 0.6, roughness: 0.38, clearcoat: 1, clearcoatRoughness: 0.06, envMapIntensity: 1.3 })), this.max); // metallic flake base + lacquer clear coat
      m.castShadow = true; m.receiveShadow = true; m.frustumCulled = false; m.count = 0; scene.add(m);
      this.lightMat = this.lightMat || new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false });
      const l = new THREE.InstancedMesh(carLightsGeometry(v), this.lightMat, this.max); l.frustumCulled = false; l.count = 0; scene.add(l);
      return { body: m, lights: l };
    });
    const wg = new THREE.CylinderGeometry(0.34, 0.34, 0.24, 20, 1); wg.rotateZ(Math.PI / 2);
    const wc = new Float32Array(wg.attributes.position.count * 3); for (let i = 0; i < wc.length / 3; i++) { const x = Math.abs(wg.attributes.position.getX(i)), r = Math.hypot(wg.attributes.position.getY(i), wg.attributes.position.getZ(i)); const p = x > 0.11 && r < 0.3 ? 0.72 : 0.05; wc.set([p, p, p], i * 3); }
    wg.setAttribute('color', new THREE.BufferAttribute(wc, 3));
    this.wheels = new THREE.InstancedMesh(wg, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.62, metalness: 0.35 }), this.max * 4); // rubber + alloy rims
    this.wheels.frustumCulled = false; this.wheels.castShadow = true; scene.add(this.wheels);
    for (let i = 0; i < this.max; i++) this.cars.push({ id: i, mode: 'off', variant: 0, color: new THREE.Color(), x: 0, y: 0, z: 0, yaw: 0, vx: 0, vz: 0, yawRate: 0, steer: 0,
      speed: 0, health: 100, pitch: 0, roll: 0, pitchV: 0, rollV: 0, wheelA: 0, edge: null, from: 0, to: 0, s: 0, lane: 1.5, turn: null, tgt: 0, factor: 1, waitT: 0, idleT: 0, smokeT: 0, col: {}, driven: false, lodAcc: 0 });
    this._m = new THREE.Matrix4(); this._m2 = new THREE.Matrix4(); this._q = new THREE.Quaternion(); this._e = new THREE.Euler(0, 0, 0, 'YXZ'); this._p = new THREE.Vector3(); this._s = new THREE.Vector3(1, 1, 1);
    this.spawnT = 0; this.headlight = new THREE.SpotLight('#fff3d8', 0, 60, 0.5, 0.5, 1.2); scene.add(this.headlight); scene.add(this.headlight.target);
    this.parkedTarget = 0.32;
  }
  reset() { for (const c of this.cars) if (c.mode !== 'player') c.mode = 'off'; this.initial = undefined; }
  active() { return this.cars.filter((c) => c.mode !== 'off'); }
  laneOffset(e) { return e.lanes >= 2 ? e.halfW * (this.R() < 0.5 ? 0.25 : 0.72) : e.halfW * 0.5; }
  dims(c) { return CAR_VARIANTS[c.variant]; }
  alloc() { for (const c of this.cars) if (c.mode === 'off') return c; return null; }
  setupCar(c, mode) {
    c.mode = mode; let r = this.R() * CAR_VARIANTS.reduce((s, x) => s + x.w, 0); c.variant = 0;
    for (let i = 0; i < CAR_VARIANTS.length; i++) { r -= CAR_VARIANTS[i].w; if (r <= 0) { c.variant = i; break; } }
    if (mode === 'parked' && (CAR_VARIANTS[c.variant].bus || CAR_VARIANTS[c.variant].truck)) c.variant = 0;
    const V = CAR_VARIANTS[c.variant]; c.color.set(V.color || CAR_COLORS[(this.R() * CAR_COLORS.length) | 0]);
    c.health = 100; c.vx = c.vz = c.yawRate = c.steer = c.speed = 0; c.pitch = c.roll = c.pitchV = c.rollV = 0; c.turn = null; c.waitT = c.idleT = 0; c.factor = 0.8 + this.R() * 0.35; c.driven = false; c.loseT = 0;
  }
  // ---------- spawning ----------
  spawnAround(fx, fz, dt, tries = 9) {
    this.spawnT -= dt; if (this.spawnT > 0) return; this.spawnT = 0.35;
    const w = this.world; let nAct = 0, nPark = 0;
    for (const c of this.cars) {
      if (c.mode === 'off') continue;
      const d = Math.hypot(c.x - fx, c.z - fz);
      if (c.mode !== 'player' && !c.hero && d > 420 && !(c.mode === 'loose' && d < 200)) { c.mode = 'off'; continue; }
      nAct++; if (c.mode === 'parked') nPark++;
    }
    const list = w.roadGrid.query(fx - 340, fz - 340, fx + 340, fz + 340, this._near || (this._near = []));
    const cands = list.filter((e) => e.car && e.len > 12); if (!cands.length) return;
    for (let k = 0; k < tries && nAct < this.max; k++) {
      const e = cands[(this.R() * cands.length) | 0], A = w.nodes[e.a], B = w.nodes[e.b];
      const s = e.trimA + this.R() * Math.max(1, e.len - e.trimA - e.trimB), px = A.x + e.ux * s, pz = A.z + e.uz * s, d = Math.hypot(px - fx, pz - fz);
      const initial = this.initial; if (d > 340 || (!initial && d < 110)) continue;
      const c = this.alloc(); if (!c) break;
      const parked = nPark < this.max * this.parkedTarget && e.cls !== 'primary' && e.sw > 0;
      this.setupCar(c, parked ? 'parked' : 'traffic');
      if (parked) {
        const side = this.R() < 0.5 ? 1 : -1, off = e.halfW - 1.1;
        c.x = px - e.uz * side * off; c.z = pz + e.ux * side * off; c.yaw = Math.atan2(e.ux, e.uz) + (side < 0 ? Math.PI : 0); nPark++;
        if (this.tooClose(c.x, c.z, 6, c)) { c.mode = 'off'; continue; }
      } else {
        const fwd = this.R() < 0.5; c.edge = e; c.from = fwd ? e.a : e.b; c.to = fwd ? e.b : e.a; c.s = fwd ? s : e.len - s; c.lane = this.laneOffset(e);
        this.placeOnEdge(c); c.speed = e.speed * 0.7 * c.factor;
        if (this.tooClose(c.x, c.z, 9, c)) { c.mode = 'off'; continue; }
      }
      c.y = terrainH(c.x, c.z) + 0.06; nAct++;
    }
  }
  tooClose(x, z, r, self) { for (const c of this.cars) if (c !== self && c.mode !== 'off' && (c.x - x) ** 2 + (c.z - z) ** 2 < r * r) return true; return false; }
  edgeDir(c) { const e = c.edge, A = this.world.nodes[c.from], B = this.world.nodes[c.to]; return [(B.x - A.x) / e.len, (B.z - A.z) / e.len, A]; }
  placeOnEdge(c) { const [ux, uz, A] = this.edgeDir(c); c.x = A.x + ux * c.s - uz * c.lane; c.z = A.z + uz * c.s + ux * c.lane; c.yaw = Math.atan2(ux, uz); }
  trimAt(nodeId, e) { const n = this.world.nodes[nodeId]; return n.carDeg >= 3 ? n.maxHalfW + 2.5 : Math.min(4, e.len * 0.3); }
  lightState(node, ux, uz, t) { // 0 green, 1 amber, 2 red
    const cyc = (t + node.phase) % 26, axisA = Math.abs(ux) > Math.abs(uz);
    if (cyc < 10) return axisA ? 0 : 2; if (cyc < 12) return axisA ? 1 : 2; if (cyc < 13) return 2; if (cyc < 23) return axisA ? 2 : 0; if (cyc < 25) return axisA ? 2 : 1; return 2;
  }
  // ---------- traffic AI ----------
  updateTraffic(c, dt, t, ctx) {
    const w = this.world;
    if (c.turn) {
      const T = c.turn; T.t += c.speed * dt / T.len;
      const k = Math.min(1, T.t), a = 1 - k;
      const x = a * a * T.p0[0] + 2 * a * k * T.p1[0] + k * k * T.p2[0], z = a * a * T.p0[1] + 2 * a * k * T.p1[1] + k * k * T.p2[1];
      const dx = 2 * a * (T.p1[0] - T.p0[0]) + 2 * k * (T.p2[0] - T.p1[0]), dz = 2 * a * (T.p1[1] - T.p0[1]) + 2 * k * (T.p2[1] - T.p1[1]);
      c.x = x; c.z = z; if (dx * dx + dz * dz > 1e-6) c.yaw = Math.atan2(dx, dz);
      if (T.t >= 1) { c.edge = T.next; c.from = T.nFrom; c.to = T.nTo; c.s = T.sStart; c.turn = null; }
    } else {
      c.s += c.speed * dt; const e = c.edge, trimEnd = this.trimAt(c.to, e);
      if (c.s >= e.len - trimEnd) {
        const node = w.nodes[c.to]; const [ux, uz] = this.edgeDir(c);
        let opts = node.edges.map((id) => w.edges[id]).filter((x) => x.car && x !== e);
        let next = null;
        if (opts.length) { // prefer straight-ish
          let tot = 0; const wts = opts.map((o) => { const out = o.a === c.to ? [o.ux, o.uz] : [-o.ux, -o.uz]; const d = ux * out[0] + uz * out[1]; const wgt = 0.3 + Math.max(0, d) * 2; tot += wgt; return wgt; });
          let r = this.R() * tot; for (let i = 0; i < opts.length; i++) { r -= wts[i]; if (r <= 0) { next = opts[i]; break; } } next ||= opts[0];
        } else next = e; // dead end: U-turn
        const nFrom = c.to, nTo = w.other(next, c.to), nA = w.nodes[nFrom], nB = w.nodes[nTo];
        const nux = (nB.x - nA.x) / next.len, nuz = (nB.z - nA.z) / next.len, lane = next === e ? c.lane : this.laneOffset(next);
        const sStart = Math.min(next.len * 0.5, this.trimAt(nFrom, next));
        const p0 = [c.x, c.z], p2 = [nA.x + nux * sStart - nuz * lane, nA.z + nuz * sStart + nux * lane];
        let p1 = [nA.x + (-uz * c.lane - nuz * lane) * 0.5, nA.z + (ux * c.lane + nux * lane) * 0.5];
        if (next === e) p1 = [nA.x + ux * 6, nA.z + uz * 6];
        const len = Math.hypot(p1[0] - p0[0], p1[1] - p0[1]) + Math.hypot(p2[0] - p1[0], p2[1] - p1[1]) + 0.1;
        c.turn = { t: 0, p0, p1, p2, len, next, nFrom, nTo, sStart, sharp: ux * nux + uz * nuz < 0.7 }; c.lane = lane;
      } else this.placeOnEdge(c);
    }
    // speed planning
    const e = c.edge; let tgt = (e.speed || 8) * c.factor; if (c.turn && c.turn.sharp) tgt = Math.min(tgt, 5.5);
    const [ux, uz] = c.turn ? [Math.sin(c.yaw), Math.cos(c.yaw)] : this.edgeDir(c);
    if (!c.turn) {
      const node = w.nodes[c.to], dStop = e.len - this.trimAt(c.to, e) - c.s;
      if (node.light && dStop < 40) { const ls = this.lightState(node, ux, uz, t); if (ls === 2 || (ls === 1 && dStop > 8)) tgt = Math.min(tgt, Math.sqrt(Math.max(0, 2 * 3.5 * (dStop - 0.5)))); }
    }
    const fx = Math.sin(c.yaw), fz = Math.cos(c.yaw), rx = -fz, rz = fx; let gap = 99;
    this.grid.each(c.x + fx * 7, c.z + fz * 7, 9, (id) => { const o = this.cars[id]; if (o === c) return; const dx = o.x - c.x, dz = o.z - c.z, f = dx * fx + dz * fz, l = dx * rx + dz * rz;
      if (f > 0 && f < 16 && Math.abs(l) < 1.7) gap = Math.min(gap, f - 4.8); });
    ctx.peds.grid.each(c.x + fx * 5, c.z + fz * 5, 6, (id) => { const p = ctx.peds.p[id]; const dx = p.x - c.x, dz = p.z - c.z, f = dx * fx + dz * fz, l = dx * rx + dz * rz;
      if (f > 0 && f < 10 && Math.abs(l) < 1.6) gap = Math.min(gap, f - 3.2); });
    for (const pc of ctx.chars) { if (pc.state === 'vehicle') continue; const dx = pc.pos.x - c.x, dz = pc.pos.z - c.z, f = dx * fx + dz * fz, l = dx * rx + dz * rz;
      if (f > 0 && f < 14 && Math.abs(l) < 1.8) { gap = Math.min(gap, f - 3.5); if (f < 8 && c.speed < 1 && this.R() < dt * 0.6) ctx.audio && ctx.audio.horn(0.25); } }
    if (gap < 99) tgt = Math.min(tgt, Math.max(0, gap) * 0.9);
    c.speed += clamp(tgt - c.speed, -8 * dt, 3.2 * dt); if (c.speed < 0) c.speed = 0;
    c.idleT = c.speed < 0.2 ? c.idleT + dt : 0;
    c.y = terrainH(c.x, c.z) + 0.06; c.wheelA += c.speed / 0.34 * dt; c.steer = 0;
    c.vx = fx * c.speed; c.vz = fz * c.speed;
  }
  // ---------- arcade physics for driven / loose cars ----------
  stepPhysics(c, dt, inp, ctx) {
    const w = this.world, v = this.dims(c), dead = c.health <= 0;
    let fx = Math.sin(c.yaw), fz = Math.cos(c.yaw);
    let vF = c.vx * fx + c.vz * fz;
    const maxSteer = lerp(0.62, 0.13, clamp(Math.abs(vF) / 38, 0, 1));
    c.steer = damp(c.steer, -inp.steer * maxSteer, 9, dt);
    const yr = vF * Math.tan(c.steer) / v.wb * (inp.hand ? 1.4 : 1);
    c.yawRate = damp(c.yawRate, yr, inp.hand ? 2.6 : 8, dt); c.yaw += c.yawRate * dt;
    fx = Math.sin(c.yaw); fz = Math.cos(c.yaw); const rx = -fz, rz = fx;
    vF = c.vx * fx + c.vz * fz; let vR = c.vx * rx + c.vz * rz; const prevVF = vF;
    if (inp.thr > 0 && !dead) { if (vF < -0.5) vF += 16 * inp.thr * dt; else vF += inp.thr * (vF < 10 ? 10 : 8) * Math.max(0, 1 - vF / 52) * dt; }
    if (inp.brk > 0) { if (vF > 0.5) vF -= 24 * inp.brk * dt; else if (!dead) vF = Math.max(-11, vF - 7 * inp.brk * dt); }
    vF -= Math.sign(vF) * Math.min(Math.abs(vF), (0.35 + 0.0011 * vF * vF) * dt * 3);
    const grip = inp.hand ? 1.4 : 10; vR *= Math.exp(-grip * dt);
    if (inp.hand) vF *= Math.exp(-0.5 * dt);
    c.vx = fx * vF + rx * vR; c.vz = fz * vF + rz * vR; c.speed = vF;
    c.x += c.vx * dt; c.z += c.vz * dt;
    // tyre smoke when sliding
    if (Math.abs(vR) > 3.5 && Math.abs(vF) > 4) for (const s of [-1, 1]) ctx.particles.emit(c.x - fx * v.L * 0.35 + rx * s * 0.8, c.y + 0.2, c.z - fz * v.L * 0.35 + rz * s * 0.8, 0, 0.6, 0, 1.4, 0.6, 0.82, 0.82, 0.82, 0.32, 2.4);
    // collisions vs world: three circles along the body
    let impact = 0, nX = 0, nZ = 0;
    for (const off of [v.L * 0.32, 0, -v.L * 0.32]) {
      const p = { x: c.x + fx * off, y: c.y, z: c.z + fz * off }; const ox = p.x, oz = p.z;
      const h = w.collide(p, v.W * 0.5 + 0.05, v.H, 0.3, c.col, c.mode === 'player');
      if (h.hit) { c.x += p.x - ox; c.z += p.z - oz; const vn = c.vx * h.nx + c.vz * h.nz; if (vn < 0) { impact = Math.max(impact, -vn); nX = h.nx; nZ = h.nz;
        c.vx -= 1.25 * vn * h.nx; c.vz -= 1.25 * vn * h.nz; } }
    }
    if (impact > 2) this.onImpact(c, impact, nX, nZ, ctx);
    // ground following + suspension
    const g = w.groundAt(c.x, c.z, c.y + 0.4, 0.5, c.mode === 'player'); c.y = damp(c.y, g, 18, dt);
    const gF = terrainH(c.x + fx * v.wb / 2, c.z + fz * v.wb / 2), gB = terrainH(c.x - fx * v.wb / 2, c.z - fz * v.wb / 2);
    const gL = terrainH(c.x - rx * 0.8, c.z - rz * 0.8), gRr = terrainH(c.x + rx * 0.8, c.z + rz * 0.8);
    const accel = (vF - prevVF) / Math.max(dt, 1e-4);
    const pitchT = -Math.atan2(gF - gB, v.wb) - clamp(accel * 0.006, -0.06, 0.06), rollT = Math.atan2(gL - gRr, 1.6) + clamp(c.yawRate * vF * 0.004, -0.09, 0.09);
    c.pitchV += ((pitchT - c.pitch) * 90 - c.pitchV * 11) * dt; c.pitch += c.pitchV * dt;
    c.rollV += ((rollT - c.roll) * 80 - c.rollV * 10) * dt; c.roll += c.rollV * dt;
    c.wheelA += vF / 0.34 * dt;
    // damage effects
    if (c.health < 55) { c.smokeT -= dt; if (c.smokeT <= 0) { c.smokeT = c.health < 20 ? 0.04 : 0.12; const fire = c.health < 20;
      ctx.particles.emit(c.x + fx * v.L * 0.4, c.y + v.H * 0.7, c.z + fz * v.L * 0.4, (Math.random() - .5) * .5, 1.6, (Math.random() - .5) * .5, 2.2, 0.5, fire ? 0.35 : 0.3, fire ? 0.3 : 0.3, fire ? 0.3 : 0.32, 0.5, 2.2);
      if (fire) ctx.particles.emit(c.x + fx * v.L * 0.4, c.y + v.H * 0.6, c.z + fz * v.L * 0.4, 0, 2.2, 0, 0.4, 0.5, 1.0, 0.55, 0.1, 0.9, 0.6); } }
  }
  onImpact(c, impact, nx, nz, ctx) {
    if (impact > 4) { c.health = Math.max(0, c.health - (impact - 4) * 3.2); ctx.audio && ctx.audio.crash(Math.min(1, impact / 20)); ctx.game.shake(Math.min(1, impact / 18)); }
    for (let i = 0; i < Math.min(14, impact); i++) ctx.particles.emit(c.x - nx * 2, c.y + 0.7, c.z - nz * 2, (Math.random() - .5) * 6 + nx * 3, Math.random() * 3, (Math.random() - .5) * 6 + nz * 3, 0.35, 0.12, 1, 0.8, 0.4, 1, 0);
  }
  // car vs car (player/loose cars push traffic and wake it into physics mode)
  carContacts(c, ctx) {
    const v = this.dims(c);
    this.grid.each(c.x, c.z, 6, (id) => {
      const o = this.cars[id]; if (o === c || o.mode === 'off') return;
      const dx = o.x - c.x, dz = o.z - c.z, d = Math.hypot(dx, dz), minD = (v.L + this.dims(o).L) * 0.32; if (d >= minD || d < 1e-3) return;
      const nx = dx / d, nz = dz / d, push = minD - d; c.x -= nx * push * 0.5; c.z -= nz * push * 0.5; o.x += nx * push * 0.5; o.z += nz * push * 0.5;
      const rel = (c.vx - o.vx) * nx + (c.vz - o.vz) * nz;
      if (rel > 0) { const j = rel * 0.6; c.vx -= nx * j; c.vz -= nz * j;
        if (o.mode === 'traffic' || o.mode === 'parked') { o.mode = 'loose'; o.vx = o.vx + nx * j; o.vz = o.vz + nz * j; o.loseT = 0; } else { o.vx += nx * j; o.vz += nz * j; }
        if (rel > 3) { this.onImpact(c, rel, -nx, -nz, ctx); o.health = Math.max(0, o.health - rel * 2.5); } }
    });
  }
  update(dt, t, ctx, focus) {
    if (this.initial === undefined) { this.initial = true; for (let i = 0; i < 40; i++) { this.spawnT = 0; this.spawnAround(focus.x, focus.z, 0, 12); } }
    this.initial = false; this.spawnAround(focus.x, focus.z, dt);
    this.grid.reset(); for (const c of this.cars) if (c.mode !== 'off') this.grid.add(c.id, c.x, c.z);
    for (const c of this.cars) {
      if (c.mode === 'off') continue;
      const d = Math.abs(c.x - focus.x) + Math.abs(c.z - focus.z);
      if (c.mode === 'traffic') {
        c.lodAcc += dt; const every = d < 160 ? 0 : d < 300 ? 0.05 : 0.12; if (c.lodAcc < every) continue;
        const sdt = Math.min(c.lodAcc, 0.15); c.lodAcc = 0; this.updateTraffic(c, sdt, t, ctx);
        if (c.idleT > 25 && d > 120) c.mode = 'off';
      } else if (c.mode === 'player') {
        this.stepPhysics(c, dt, c.inp || CAR_IDLE_INPUT, ctx); this.carContacts(c, ctx); ctx.peds.carSweep(c, ctx);
      } else if (c.mode === 'loose') {
        this.stepPhysics(c, dt, { thr: 0, brk: 0.3, steer: 0, hand: false }, ctx); this.carContacts(c, ctx); c.loseT += dt;
        if (Math.hypot(c.vx, c.vz) < 0.2 && c.loseT > 3) c.mode = 'parked';
      }
    }
    this.render(ctx);
  }
  render(ctx) {
    const counts = CAR_VARIANTS.map(() => 0), m = this._m, q = this._q, e = this._e, p = this._p, s = this._s, w2 = this._m2;
    const night = WorldUniforms.uNight.value; this.lightMat.color.setScalar(0.55 + night * 1.6);
    let wi = 0; const tmpC = this._tc || (this._tc = new THREE.Color());
    for (const c of this.cars) {
      if (c.mode === 'off') continue;
      if (c.hero) { this.poseHero(c); continue; }
      const v = CAR_VARIANTS[c.variant], mi = this.meshes[c.variant], i = counts[c.variant]++;
      e.set(c.pitch, c.yaw, c.roll); q.setFromEuler(e); p.set(c.x, c.y, c.z); s.set(1, 1, 1); m.compose(p, q, s);
      mi.body.setMatrixAt(i, m); mi.lights.setMatrixAt(i, m);
      tmpC.copy(c.color).multiplyScalar(0.35 + 0.65 * (c.health / 100)); mi.body.setColorAt(i, tmpC);
      for (let k = 0; k < 4; k++) {
        const front = k < 2, side = k % 2 ? 1 : -1;
        e.set(c.wheelA, front ? c.steer : 0, 0); q.setFromEuler(e); p.set(side * (v.W / 2 - 0.12), 0.34, (front ? 1 : -1) * v.wb / 2); s.setScalar(v.bus ? 1.45 : 1); w2.compose(p, q, s); s.setScalar(1);
        this.wheels.setMatrixAt(wi++, w2.premultiply(m));
      }
    }
    this.meshes.forEach((mi, k) => { mi.body.count = counts[k]; mi.lights.count = counts[k]; mi.body.instanceMatrix.needsUpdate = true; mi.lights.instanceMatrix.needsUpdate = true;
      if (mi.body.instanceColor) mi.body.instanceColor.needsUpdate = true; });
    this.wheels.count = wi; this.wheels.instanceMatrix.needsUpdate = true;
    // player headlights at night
    const pc = ctx.playerCar; this.headlight.intensity = 0;
    if (pc && night > 0.3) { const fx = Math.sin(pc.yaw), fz = Math.cos(pc.yaw); this.headlight.position.set(pc.x + fx * 2.3, pc.y + 0.8, pc.z + fz * 2.3);
      this.headlight.target.position.set(pc.x + fx * 25, pc.y - 1, pc.z + fz * 25); this.headlight.target.updateMatrixWorld(); this.headlight.intensity = 180 * night; }
  }
  addHero(visual, x, z, yaw) {
    const c = this.alloc(); if (!c || !visual) return null; this.setupCar(c, 'parked'); c.variant = 0; c.hero = visual; c.x = x; c.z = z; c.yaw = yaw; c.y = terrainH(x, z);
    this.scene.add(visual.root); visual.wheels.forEach((w) => (w.rotation.order = 'YXZ')); return c;
  }
  poseHero(c) {
    const v = c.hero; v.root.position.set(c.x, c.y, c.z); v.root.rotation.set(c.pitch, c.yaw, c.roll);
    for (const w of v.wheels) { const front = /f[lr]$/.test(w.name); w.rotation.set(c.wheelA, front ? c.steer : 0, 0); }
    v.paint.color.setRGB(0.70, 0.07, 0.1).multiplyScalar(0.35 + 0.65 * c.health / 100);
  }
  nearest(x, z, maxD) { let best = null, bd = maxD; for (const c of this.cars) { if (c.mode === 'off') continue; const d = Math.hypot(c.x - x, c.z - z) - 1.2; if (d < bd) { bd = d; best = c; } } return best; }
}

// Parked bicycles: static instanced racks; a mounted bike becomes a Bike entity.
class BikeRacks {
  constructor(scene, world) {
    this.world = world; this.slots = []; const R = mulberry32(21);
    const ped = world.edges.filter((e) => e.cls === 'pedestrian' || e.cls === 'secondary' || e.cls === 'tertiary');
    for (const e of ped) {
      const A = world.nodes[e.a]; if (Math.hypot(A.x, A.z) > 1400 || R() > 0.35) continue;
      const s = e.len * (0.3 + R() * 0.4), off = e.cls === 'pedestrian' ? e.halfW - 2 : e.halfW + e.sw - 0.6, side = R() < 0.5 ? 1 : -1;
      const x = A.x + e.ux * s - e.uz * side * off, z = A.z + e.uz * s + e.ux * side * off;
      if (!world.pointInBuilding(x, z)) this.slots.push({ x, z, yaw: Math.atan2(e.ux, e.uz) + Math.PI / 2, taken: false });
      if (this.slots.length > 60) break;
    }
    // a guaranteed bike next to the spawn square
    this.slots.unshift({ x: 14, z: 6, yaw: 2.4, taken: false });
    const model = makeBike('#888'); const geos = [];
    model.root.updateMatrixWorld(true); model.root.traverse((o) => { if (o.isMesh) { const g = o.geometry.clone().applyMatrix4(o.matrixWorld); g.deleteAttribute('uv'); for (const k of Object.keys(g.attributes)) if (k !== 'position' && k !== 'normal') g.deleteAttribute(k); geos.push(g.index ? g.toNonIndexed() : g); } });
    this.mesh = new THREE.InstancedMesh(mergeGeometries(geos), mat('#3d6fb6', { metalness: 0.4, roughness: 0.4 }), Math.max(1, this.slots.length));
    this.mesh.castShadow = true; scene.add(this.mesh); this.refresh(); this.pool = [];
  }
  refresh() {
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), p = new THREE.Vector3(), s = new THREE.Vector3();
    this.slots.forEach((sl, i) => { e.set(0, sl.yaw, 0.12); q.setFromEuler(e); p.set(sl.x, terrainH(sl.x, sl.z) + 0.2, sl.z); s.setScalar(sl.taken ? 0 : 1); this.mesh.setMatrixAt(i, m.compose(p, q, s)); });
    this.mesh.instanceMatrix.needsUpdate = true; this.mesh.computeBoundingSphere();
  }
  addHero(visual, x, z, yaw) {
    const c = this.alloc(); if (!c || !visual) return null; this.setupCar(c, 'parked'); c.variant = 0; c.hero = visual; c.x = x; c.z = z; c.yaw = yaw; c.y = terrainH(x, z);
    this.scene.add(visual.root); visual.wheels.forEach((w) => (w.rotation.order = 'YXZ')); return c;
  }
  poseHero(c) {
    const v = c.hero; v.root.position.set(c.x, c.y, c.z); v.root.rotation.set(c.pitch, c.yaw, c.roll);
    for (const w of v.wheels) { const front = /f[lr]$/.test(w.name); w.rotation.set(c.wheelA, front ? c.steer : 0, 0); }
    v.paint.color.setRGB(0.70, 0.07, 0.1).multiplyScalar(0.35 + 0.65 * c.health / 100);
  }
  nearest(x, z, maxD) { let best = null, bd = maxD; for (const s of this.slots) { if (s.taken) continue; const d = Math.hypot(s.x - x, s.z - z); if (d < bd) { bd = d; best = s; } } return best; }
  mount(slot, scene) {
    slot.taken = true; this.refresh();
    const model = this.pool.pop() || makeBike(['#d23b2f', '#2d7dd2', '#1f9d55', '#f2b134', '#222'][(Math.random() * 5) | 0]);
    scene.add(model.root); const b = new Bike(model, slot.x, slot.z, slot.yaw); b.slot = slot; return b;
  }
  dismount(b, scene) {
    const slot = b.slot; slot.x = b.pos.x; slot.z = b.pos.z; slot.yaw = b.yaw; slot.taken = false; this.refresh();
    scene.remove(b.model.root); this.pool.push(b.model);
  }
}
