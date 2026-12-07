// ============================================================================
// 08 NPCs — pooled pedestrians (instanced, AI LOD tiers, sidewalk path-following,
// reactions), ground animals (dogs/cats), and pigeon flocks (boids).
// All agents live in fixed pools and are recycled in a ring around the player.
// ============================================================================
const PED_SHIRTS = ['#1d1f24', '#2b2f36', '#3b3f45', '#5a5f66', '#8a8d91', '#d8d6d0', '#efece6', '#24324a', '#3a4b63', '#5b4636', '#7a5c44', '#a08a6d', '#3f4a36', '#5e6b4c', '#6b2f2f', '#8c3b3b', '#2f3d5c', '#c9b89a', '#4a4040', '#7d7f86']; // real-world clothing: dark neutrals, denim, earth tones
const PED_PANTS = ['#1f2633', '#2b3445', '#3a4458', '#1c1c1e', '#2e2e30', '#4a4136', '#5d5446', '#7a6e5c', '#3a3f33', '#46464a', '#26354f'];
const PED_SKIN = ['#f1c27d', '#e0ac69', '#c68642', '#ffdbac', '#d4a373', '#8d5524', '#eac086', '#c58c85'];
const PED_HAIR = ['#1b1b1b', '#2c1e14', '#4a2f1b', '#7a4a24', '#b7884a', '#d9c08a', '#8d8d8d', '#e6e6e6', '#6b2d1a'];

// fast matrix write: T(px,py,pz) · Ry(yaw) · Rx(pitch) · S(sx,sy,sz)
function writeMat(a, o, px, py, pz, yaw, pitch, sx, sy, sz) {
  const cy = Math.cos(yaw), sy_ = Math.sin(yaw), cp = Math.cos(pitch), sp = Math.sin(pitch);
  a[o] = cy * sx; a[o + 1] = 0; a[o + 2] = -sy_ * sx; a[o + 3] = 0;
  a[o + 4] = sy_ * sp * sy; a[o + 5] = cp * sy; a[o + 6] = cy * sp * sy; a[o + 7] = 0;
  a[o + 8] = sy_ * cp * sz; a[o + 9] = -sp * sz; a[o + 10] = cy * cp * sz; a[o + 11] = 0;
  a[o + 12] = px; a[o + 13] = py; a[o + 14] = pz; a[o + 15] = 1;
}
// local point (lx,ly,lz) rotated by Rx(pitch) then Ry(yaw)
function rotYX(lx, ly, lz, yaw, pitch, out) {
  const cp = Math.cos(pitch), sp = Math.sin(pitch), y1 = ly * cp - lz * sp, z1 = ly * sp + lz * cp;
  const cy = Math.cos(yaw), sy = Math.sin(yaw); out[0] = lx * cy + z1 * sy; out[1] = y1; out[2] = -lx * sy + z1 * cy; return out;
}

class Pedestrians {
  constructor(scene, world, quality) {
    this.world = world; this.n = { low: 260, med: 560, high: 1100 }[quality]; this.R = mulberry32(99);
    this.p = []; this.grid = new DynamicGrid(8, this.n + 4); this.frame = 0; this.radius = quality === 'low' ? 170 : 220;
    const box = (w, h, d, pivotTop) => { const g = new THREE.BoxGeometry(w, h, d); if (pivotTop) g.translate(0, -h / 2, 0); return g; };
    const headG = mergeGeometries([new THREE.SphereGeometry(0.115, 10, 8).toNonIndexed(), new THREE.SphereGeometry(0.12, 10, 6, 0, TAU, 0, 1.4).translate(0, 0.03, -0.01).toNonIndexed()].map((g, i) => {
      const n = g.attributes.position.count, c = new Float32Array(n * 3).fill(i ? 0.25 : 1); g.setAttribute('color', new THREE.BufferAttribute(c, 3)); g.deleteAttribute('uv'); return g; }));
    const M = (vc = false) => new THREE.MeshStandardMaterial({ roughness: 0.92, vertexColors: vc }); // fabric/skin: matte, no plastic sheen
    const cap = (r, l, pivotTop) => { const g = new THREE.CapsuleGeometry(r, l, 4, 10); if (pivotTop) g.translate(0, -(l / 2 + r), 0); return g; };
    this.torso = new THREE.InstancedMesh(cap(0.19, 0.3).scale(1.12, 1, 0.68), M(), this.n);
    this.head = new THREE.InstancedMesh(headG, M(true), this.n);
    this.legs = new THREE.InstancedMesh(cap(0.075, 0.72, true), M(), this.n * 2);
    this.arms = new THREE.InstancedMesh(cap(0.05, 0.52, true), M(), this.n * 2);
    this.hair = new THREE.InstancedMesh(new THREE.SphereGeometry(0.128, 10, 8, 0, TAU, 0, 1.75).translate(0, 0.02, -0.012), M(), this.n);
    this.skirt = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.17, 0.3, 0.48, 14, 1, true), new THREE.MeshStandardMaterial({ roughness: 0.85, side: THREE.DoubleSide }), this.n);
    this.meshes = [this.torso, this.head, this.legs, this.arms, this.hair, this.skirt];
    for (const m of this.meshes) { m.castShadow = true; m.frustumCulled = false; m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); scene.add(m); }
    const c = new THREE.Color();
    for (let i = 0; i < this.n; i++) {
      const shirt = PED_SHIRTS[(this.R() * PED_SHIRTS.length) | 0], pants = PED_PANTS[(this.R() * PED_PANTS.length) | 0], skin = PED_SKIN[(this.R() * PED_SKIN.length) | 0];
      this.torso.setColorAt(i, c.set(shirt)); this.head.setColorAt(i, c.set(skin)); this.hair.setColorAt(i, c.set(PED_HAIR[(this.R() * PED_HAIR.length) | 0]));
      this.skirt.setColorAt(i, c.set(this.R() < 0.5 ? pants : PED_SHIRTS[(this.R() * PED_SHIRTS.length) | 0]));
      for (let k = 0; k < 2; k++) { this.legs.setColorAt(i * 2 + k, c.set(pants)); this.arms.setColorAt(i * 2 + k, c.set(shirt)); }
      this.p.push({ id: i, active: false, x: 0, y: 0, z: 0, yaw: 0, sp: 0, state: 0, e: null, from: 0, to: 0, s: 0, off: 0, base: 1.1 + this.R() * 0.5,
        h: this.R() < 0.08 ? 0.62 + this.R() * 0.12 : 0.9 + this.R() * 0.18, wd: 0.88 + this.R() * 0.3, fem: this.R() < 0.5, longHair: this.R() < 0.6, ph: this.R() * TAU, t: 0, vx: 0, vy: 0, vz: 0, fx: 0, fz: 0, lodAcc: 0, idleT: 0, pitch: 0 });
    }
    for (const m of this.meshes) if (m.instanceColor) m.instanceColor.needsUpdate = true;
    this.spawnT = 0; this._o = [0, 0, 0]; this._tmp = []; this._ri = {};
  }
  reset() { for (const p of this.p) p.active = false; this.initial = undefined; }
  walkOffset(e) { return e.sw > 0 ? e.halfW + e.sw * 0.5 : e.cls === 'pedestrian' ? (this.R() * 2 - 1) * (e.halfW - 1.6) : e.cls === 'footway' ? (this.R() - 0.5) * 1.2 : e.halfW + 0.7; }
  pickEdge(fx, fz, minD, maxD) {
    const w = this.world, list = w.roadGrid.query(fx - maxD, fz - maxD, fx + maxD, fz + maxD, this._tmp);
    for (let tries = 0; tries < 12 && list.length; tries++) {
      const e = list[(this.R() * list.length) | 0]; const A = w.nodes[e.a];
      if (e.cls === 'raceway') continue;
      const weight = (e.cls === 'pedestrian' ? 1 : e.cls === 'footway' ? 0.5 : e.cls === 'primary' || e.cls === 'secondary' ? 0.45 : 0.2) * (Math.hypot(A.x + 150, A.z - 300) < 900 ? 1 : 0.45);
      if (this.R() > weight) continue;
      const s = this.R() * e.len, x = A.x + e.ux * s, z = A.z + e.uz * s, d = Math.hypot(x - fx, z - fz);
      if (d < minD || d > maxD) continue; return [e, s];
    }
    return null;
  }
  place(p, e, s) {
    const fwd = this.R() < 0.5; p.e = e; p.from = fwd ? e.a : e.b; p.to = fwd ? e.b : e.a; p.s = fwd ? s : e.len - s;
    p.off = this.walkOffset(e) * (e.sw > 0 || e.cls === 'service' ? (this.R() < 0.5 ? 1 : -1) : 1); p.state = 0; p.active = true;
    p.sp = p.base; const [tx, tz] = this.pathPoint(p); p.x = tx; p.z = tz; p.y = terrainH(tx, tz) + (e.sw > 0 ? 0.2 : 0.09);
    p.pitch = 0; p.idleT = 0; p.hp = 100; p.dead = false;
  }
  pathPoint(p) { const A = this.world.nodes[p.from], B = this.world.nodes[p.to], L = p.e.len, ux = (B.x - A.x) / L, uz = (B.z - A.z) / L;
    return [A.x + ux * p.s - uz * p.off, A.z + uz * p.s + ux * p.off, ux, uz]; }
  reattach(p) { // after fleeing / falling: snap path cursor to nearest walkable edge
    const r = this.world.roadAt(p.x, p.z, this._ri); if (!r.edge) { p.active = false; return; }
    const e = r.edge, A = this.world.nodes[e.a]; const s = clamp(r.t, 0, 1) * e.len; p.e = e;
    const fwd = this.R() < 0.5; p.from = fwd ? e.a : e.b; p.to = fwd ? e.b : e.a; p.s = fwd ? s : e.len - s;
    const B = this.world.nodes[p.to], Af = this.world.nodes[p.from]; const lat = (p.x - Af.x) * -((B.z - Af.z) / e.len) + (p.z - Af.z) * ((B.x - Af.x) / e.len);
    p.off = e.sw > 0 ? Math.sign(lat || 1) * (e.halfW + e.sw * 0.5) : clamp(lat, -e.halfW + 1, e.halfW - 1); void A; p.state = 0;
  }
  threat(p, x, z, dur = 3) { if (p.state === 3 || p.dead) return; p.state = 2; p.t = dur; const dx = p.x - x, dz = p.z - z, d = Math.hypot(dx, dz) || 1; p.fx = dx / d; p.fz = dz / d; }
  knock(p, vx, vz, power) { p.state = 3; p.t = 3 + this.R() * 2; p.vx = vx; p.vz = vz; p.vy = 2 + power * 0.25; p.pitch = 0; }
  // broadcast: punches, horns, bells, shouts
  scare(x, z, r, dirX = 0, dirZ = 0, cone = -2, gunfire = false) {
    this.grid.each(x, z, r, (id) => { const p = this.p[id]; const dx = p.x - x, dz = p.z - z, d = Math.hypot(dx, dz);
      if (d < r && (cone < -1 || (dx * dirX + dz * dirZ) / (d || 1) > cone)) { if (gunfire && p.state !== 3 && !p.dead && this.R() < 0.35) { p.state = 5; p.t = 2 + this.R() * 3; p.fx = dx / (d || 1); p.fz = dz / (d || 1); } else this.threat(p, x, z, 2.5 + this.R() * 3); } });
  }
  punch(ch) {
    const [fx, fz] = ch.facing(); let hit = 0;
    this.grid.each(ch.pos.x + fx, ch.pos.z + fz, 2, (id) => { const p = this.p[id]; const dx = p.x - ch.pos.x, dz = p.z - ch.pos.z, d = Math.hypot(dx, dz);
      if (d < 1.7 && (dx * fx + dz * fz) / (d || 1) > 0.3) { this.knock(p, fx * 3, fz * 3, 4); hit++; } });
    if (hit) this.scare(ch.pos.x, ch.pos.z, 14); return hit;
  }
  carSweep(c, ctx) {
    const sp = Math.hypot(c.vx, c.vz); if (sp < 2) return;
    const fx = Math.sin(c.yaw), fz = Math.cos(c.yaw);
    this.grid.each(c.x + fx * 4, c.z + fz * 4, 9, (id) => {
      const p = this.p[id]; if (p.state === 3) return; const dx = p.x - c.x, dz = p.z - c.z, f = dx * fx + dz * fz, l = dx * -fz + dz * fx;
      if (f > -2.4 && f < 2.6 && Math.abs(l) < 1.25) { this.knock(p, c.vx * 0.7 + (-fz) * Math.sign(l) * 2, c.vz * 0.7 + fx * Math.sign(l) * 2, sp); ctx.audio && ctx.audio.thud(); ctx.game.shake(0.2); }
      else if (f > 0 && f < 6 + sp * 0.6 && Math.abs(l) < 2.5 && p.state !== 2) { p.state = 2; p.t = 1.2; p.fx = -fz * Math.sign(l || 1); p.fz = fx * Math.sign(l || 1); } // dive aside
    });
  }
  update(dt, ctx, focus) {
    const w = this.world; this.frame++;
    // pooling ring
    if (this.initial === undefined) { this.initial = true; for (const p of this.p) { const pk = this.pickEdge(focus.x, focus.z, 4, this.radius); if (pk) this.place(p, pk[0], pk[1]); } }
    this.spawnT -= dt;
    if (this.spawnT <= 0) { this.spawnT = 0.1; let k = 0;
      for (const p of this.p) { if (k > 25) break;
        if (!p.active || Math.abs(p.x - focus.x) + Math.abs(p.z - focus.z) > this.radius * 1.35) { const pk = this.pickEdge(focus.x, focus.z, this.radius * 0.55, this.radius); if (pk) { this.place(p, pk[0], pk[1]); k++; } } } }
    this.grid.reset(); for (const p of this.p) if (p.active) this.grid.add(p.id, p.x, p.z);
    const chars = ctx.chars, active = ctx.active;
    const o = this._o;
    for (const p of this.p) {
      if (!p.active) continue;
      const dist = Math.abs(p.x - focus.x) + Math.abs(p.z - focus.z);
      const every = dist < 70 ? 1 : dist < 150 ? 2 : 4; p.lodAcc += dt; if ((this.frame + p.id) % every) continue;
      const d = Math.min(p.lodAcc, 0.25); p.lodAcc = 0;
      if (p.state === 3) { // knocked: ballistic, then lie down
        p.x += p.vx * d; p.z += p.vz * d; p.vy -= 20 * d; p.y += p.vy * d; p.vx *= Math.exp(-2.5 * d); p.vz *= Math.exp(-2.5 * d);
        p.pitch = Math.min(Math.PI / 2, p.pitch + d * 6);
        const g = w.groundAt(p.x, p.z, p.y); if (p.y < g) { p.y = g; p.vy = 0; }
        w.collide(p, 0.3, 1.7, 0.4, this._col || (this._col = {}));
        p.t -= d; if (p.t <= 0) { if (p.dead) { p.active = false; p.dead = false; } else { p.state = 4; p.t = 0.8; } }
      } else if (p.state === 5) { p.t -= d; p.cur = 0; if (p.t <= 0) { p.state = 2; p.t = 2 + this.R() * 2; } }
      else if (p.state === 4) { p.pitch = Math.max(0, p.pitch - d * 2.5); p.t -= d; if (p.t <= 0) { p.pitch = 0; this.reattach(p); } }
      else if (p.state === 2) { // flee
        const sp = 4.6; p.x += p.fx * sp * d; p.z += p.fz * sp * d; p.yaw = dampAngle(p.yaw, Math.atan2(p.fx, p.fz), 10, d);
        const hit = w.collide(p, 0.3, 1.7, 0.4, this._col || (this._col = {})); if (hit.hit) { p.fx += hit.nx * 0.6; p.fz += hit.nz * 0.6; const l = Math.hypot(p.fx, p.fz) || 1; p.fx /= l; p.fz /= l; }
        p.y = w.groundAt(p.x, p.z, p.y + 0.3); p.ph += d * 13; p.t -= d; p.cur = sp; if (p.t <= 0) this.reattach(p);
      } else { // walk / idle along the network
        if (p.state === 1) { p.idleT -= d; p.cur = 0; if (p.idleT <= 0) p.state = 0; }
        else {
          p.s += p.sp * d;
          if (p.s >= p.e.len) {
            const node = w.nodes[p.to]; let opts = node.edges.map((id) => w.edges[id]).filter((x) => x.cls !== 'raceway' && (x !== p.e && x.cls !== 'primary' || (x !== p.e && x.sw > 0)));
            const next = opts.length ? opts[(this.R() * opts.length) | 0] : p.e;
            p.from = p.to; p.to = w.other(next, p.from); p.s = 0;
            if (next !== p.e || !(p.e.sw > 0)) p.off = this.walkOffset(next) * (next.sw > 0 ? Math.sign(p.off || 1) : 1); p.e = next;
            if (this.R() < 0.08) { p.state = 1; p.idleT = 2 + this.R() * 6; }
          }
          const [tx, tz] = this.pathPoint(p); const dx = tx - p.x, dz = tz - p.z, dd = Math.hypot(dx, dz);
          if (dd > 0.01) { const k = Math.min(1, (p.sp * 1.6 * d) / dd); p.x += dx * Math.min(1, dd > 3 ? k : 1); p.z += dz * Math.min(1, dd > 3 ? k : 1); p.yaw = dampAngle(p.yaw, Math.atan2(dx, dz), 8, d); }
          if (dd > 3) p.s -= p.sp * d; // wait for the body to catch up with the path cursor
          p.cur = p.sp; p.ph += d * (2.4 + p.sp * 2.2);
        }
        p.y = damp(p.y, terrainH(p.x, p.z) + (p.e && p.e.sw > 0 && Math.abs(p.off) > p.e.halfW ? 0.2 : 0.09), 12, d);
        // reactions (near tier only)
        if (every === 1) {
          for (const ch of chars) {
            if (ch.state === 'vehicle') continue; const dx = p.x - ch.pos.x, dz = p.z - ch.pos.z, dd = dx * dx + dz * dz;
            if (dd < 0.55 * 0.55 && dd > 1e-4) { const l = Math.sqrt(dd); p.x += dx / l * (0.55 - l); p.z += dz / l * (0.55 - l); }
            if (ch !== active) continue;
            if (ch.type === 'cat' && !ch.stealth && dd < 6 && p.state === 0 && this.R() < d * 0.6) { p.state = 1; p.idleT = 2.5; p.yaw = Math.atan2(-dx, -dz); }
            if (ch.type === 'pelican' && dd < 16 && ch.state === 'ground' && this.R() < d * 2) this.threat(p, ch.pos.x, ch.pos.z, 1.2);
            if ((ch.type === 'male' || ch.type === 'female') && ch.speedH > 6.5 && dd < 4) this.threat(p, ch.pos.x, ch.pos.z, 0.8);
          }
          // light separation
          this.grid.each(p.x, p.z, 0.7, (id) => { if (id === p.id) return; const q = this.p[id]; const dx = p.x - q.x, dz = p.z - q.z, dd = dx * dx + dz * dz;
            if (dd < 0.36 && dd > 1e-5) { const l = Math.sqrt(dd); p.x += dx / l * (0.6 - l) * 0.5; p.z += dz / l * (0.6 - l) * 0.5; } });
        }
      }
    }
    this.render(focus, dt);
  }
  // nearest pedestrians are drawn as full skinned characters; the rest stay instanced (AI/visual LOD)
  initSkinned(scene, count) {
    this.sk = []; const tints = ['#ffffff', '#cfd8ff', '#ffd9c2', '#d8ffd2', '#e9d4ff', '#fff3b0', '#c9f1ff', '#ffc9d6'];
    for (let i = 0; i < count; i++) { const tint = new THREE.Color(tints[i % tints.length]).offsetHSL((i * 0.137) % 1 - 0.5, 0.15, 0); const rig = makeSkinnedHuman(i % 2 ? 'female' : 'male', tint); if (!rig) break;
      rig.root.visible = false; rig.root.rotation.order = 'YXZ'; scene.add(rig.root); this.sk.push({ rig, ped: -1 }); }
  }
  assignSkinned(focus, dt) {
    if (!this.sk || !this.sk.length) return; const R2 = 42 * 42;
    for (const s of this.sk) if (s.ped >= 0) { const p = this.p[s.ped]; if (!p.active || (p.x - focus.x) ** 2 + (p.z - focus.z) ** 2 > R2 * 1.3) { p.sk = null; s.ped = -1; s.rig.root.visible = false; } }
    const free = this.sk.filter((s) => s.ped < 0);
    if (free.length) { const c = []; for (const p of this.p) { if (!p.active || p.sk) continue; const d = (p.x - focus.x) ** 2 + (p.z - focus.z) ** 2; if (d < R2) c.push([d, p]); }
      c.sort((a, b) => a[0] - b[0]); for (let i = 0; i < c.length && i < free.length; i++) { const p = c[i][1]; free[i].ped = p.id; p.sk = free[i]; free[i].rig.root.visible = true; } }
    for (const s of this.sk) { if (s.ped < 0) continue; const p = this.p[s.ped], r = s.rig;
      r.root.position.set(p.x, p.y, p.z); r.root.rotation.set(0, p.yaw, 0); r.root.scale.setScalar(clamp(p.h, 0.86, 1.08));
      r.animate(p.state === 3 ? { mode: 'down' } : p.state === 5 ? { mode: 'cower' } : p.state === 4 ? { mode: 'idle', speed: 0 } : { mode: 'walk', speed: p.cur || 0 }, dt); }
  }
  render(focus, dt = 0.016) {
    this.assignSkinned(focus, dt);
    const tA = this.torso.instanceMatrix.array, hA = this.head.instanceMatrix.array, lA = this.legs.instanceMatrix.array, aA = this.arms.instanceMatrix.array, hrA = this.hair.instanceMatrix.array, skA = this.skirt.instanceMatrix.array, o = this._o;
    for (const p of this.p) {
      const i = p.id;
      if (!p.active || p.sk) { writeMat(tA, i * 16, 0, -999, 0, 0, 0, 0, 0, 0); writeMat(hA, i * 16, 0, -999, 0, 0, 0, 0, 0, 0); writeMat(hrA, i * 16, 0, -999, 0, 0, 0, 0, 0, 0); writeMat(skA, i * 16, 0, -999, 0, 0, 0, 0, 0, 0);
        for (let k = 0; k < 2; k++) { writeMat(lA, (i * 2 + k) * 16, 0, -999, 0, 0, 0, 0, 0, 0); writeMat(aA, (i * 2 + k) * 16, 0, -999, 0, 0, 0, 0, 0, 0); } continue; }
      const cower = p.state === 5, h = p.h * (cower ? 0.72 : 1), pit = -p.pitch + (cower ? 0.5 : 0), y0 = p.y + Math.sin(p.pitch) * 0.16, moving = (p.cur || 0) > 0.1 && p.state !== 3;
      const sw = moving ? Math.sin(p.ph) * clamp(0.3 + (p.cur || 0) / 8, 0.3, 1) : 0, bob = moving ? Math.abs(Math.cos(p.ph)) * 0.04 : 0;
      const wd = p.wd || 1;
      rotYX(0, (1.2 + bob) * h, 0, p.yaw, pit, o); writeMat(tA, i * 16, p.x + o[0], y0 + o[1], p.z + o[2], p.yaw, pit, h * wd, h, h * wd);
      rotYX(0, (1.62 + bob) * h, 0, p.yaw, pit, o); writeMat(hA, i * 16, p.x + o[0], y0 + o[1], p.z + o[2], p.yaw, pit, h, h, h);
      writeMat(hrA, i * 16, p.x + o[0], y0 + o[1], p.z + o[2], p.yaw, pit, h, h * (p.longHair && p.fem ? 1.5 : 1), h * (p.longHair && p.fem ? 1.12 : 1));
      if (p.fem && p.h > 0.8) { rotYX(0, (0.88 + bob) * h, 0, p.yaw, pit, o); writeMat(skA, i * 16, p.x + o[0], y0 + o[1], p.z + o[2], p.yaw, pit, h * wd, h, h * wd); } else writeMat(skA, i * 16, 0, -999, 0, 0, 0, 0, 0, 0);
      for (let k = 0; k < 2; k++) {
        const side = k ? 1 : -1, s = side * sw;
        rotYX(side * 0.1 * h, (0.9 + bob) * h, 0, p.yaw, pit, o); writeMat(lA, (i * 2 + k) * 16, p.x + o[0], y0 + o[1], p.z + o[2], p.yaw, pit - s * 0.7 + (p.state === 2 ? -0.2 : 0), h, h, h);
        rotYX(side * 0.27 * h, (1.48 + bob) * h, 0, p.yaw, pit, o); writeMat(aA, (i * 2 + k) * 16, p.x + o[0], y0 + o[1], p.z + o[2], p.yaw, pit + s * 0.6 + (p.state === 2 ? -0.6 : 0), h, h, h);
      }
    }
    for (const m of this.meshes) m.instanceMatrix.needsUpdate = true;
  }
  activeCount() { let n = 0; for (const p of this.p) if (p.active) n++; return n; }
}

// ---------------- animals ----------------
function animalGeometry(kind) {
  const parts = []; const add = (g, c) => { g = g.toNonIndexed(); g.deleteAttribute('uv'); const n = g.attributes.position.count, col = new Float32Array(n * 3); for (let i = 0; i < n; i++) col.set(c, i * 3); g.setAttribute('color', new THREE.BufferAttribute(col, 3)); parts.push(g); };
  const W = [1, 1, 1], D = [0.25, 0.25, 0.25], L = [0.9, 0.85, 0.8];
  if (kind === 'dog') {
    add(new THREE.SphereGeometry(0.2, 10, 8).scale(0.9, 0.85, 1.7).translate(0, 0.45, 0), W);
    add(new THREE.SphereGeometry(0.14, 10, 8).translate(0, 0.62, 0.36), W); add(new THREE.BoxGeometry(0.1, 0.09, 0.14).translate(0, 0.58, 0.5), L);
    add(new THREE.BoxGeometry(0.05, 0.14, 0.08).translate(-0.1, 0.62, 0.33), D); add(new THREE.BoxGeometry(0.05, 0.14, 0.08).translate(0.1, 0.62, 0.33), D);
    for (const [x, z] of [[-0.1, 0.22], [0.1, 0.22], [-0.1, -0.22], [0.1, -0.22]]) add(new THREE.BoxGeometry(0.07, 0.34, 0.07).translate(x, 0.17, z), W);
    add(new THREE.BoxGeometry(0.04, 0.04, 0.26).rotateX(-0.7).translate(0, 0.58, -0.42), W);
  } else if (kind === 'cat') {
    add(new THREE.SphereGeometry(0.13, 10, 8).scale(1, 0.95, 2.1).translate(0, 0.25, 0), W);
    add(new THREE.SphereGeometry(0.09, 10, 8).translate(0, 0.37, 0.28), W);
    add(new THREE.ConeGeometry(0.03, 0.07, 4).translate(-0.05, 0.46, 0.27), W); add(new THREE.ConeGeometry(0.03, 0.07, 4).translate(0.05, 0.46, 0.27), W);
    for (const [x, z] of [[-0.06, 0.17], [0.06, 0.17], [-0.06, -0.17], [0.06, -0.17]]) add(new THREE.BoxGeometry(0.04, 0.2, 0.04).translate(x, 0.1, z), W);
    add(new THREE.BoxGeometry(0.03, 0.03, 0.34).rotateX(-0.9).translate(0, 0.38, -0.36), D);
  } else { // pigeon body
    add(new THREE.SphereGeometry(0.09, 8, 6).scale(1, 0.9, 1.6).translate(0, 0.1, 0), W);
    add(new THREE.SphereGeometry(0.05, 8, 6).translate(0, 0.19, 0.12), [0.7, 0.75, 0.8]); add(new THREE.BoxGeometry(0.02, 0.02, 0.04).translate(0, 0.18, 0.18), [0.9, 0.6, 0.3]);
    add(new THREE.BoxGeometry(0.12, 0.02, 0.12).translate(0, 0.1, -0.17), D);
  }
  return mergeGeometries(parts);
}

class Animals {
  constructor(scene, world, quality) {
    this.world = world; this.R = mulberry32(5150);
    const nDog = { low: 24, med: 45, high: 80 }[quality], nCat = { low: 24, med: 45, high: 80 }[quality], nFlock = { low: 6, med: 11, high: 18 }[quality];
    this.flockSize = 14;
    const M = () => new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85 });
    this.dogMesh = new THREE.InstancedMesh(animalGeometry('dog'), M(), nDog); this.catMesh = new THREE.InstancedMesh(animalGeometry('cat'), M(), nCat);
    this.birdMesh = new THREE.InstancedMesh(animalGeometry('bird'), M(), nFlock * this.flockSize);
    this.wingMesh = new THREE.InstancedMesh(new THREE.BoxGeometry(0.26, 0.012, 0.1).translate(0.13, 0, 0), new THREE.MeshStandardMaterial({ color: '#8b939c', roughness: 0.8 }), nFlock * this.flockSize * 2);
    this.meshes = [this.dogMesh, this.catMesh, this.birdMesh, this.wingMesh];
    for (const m of this.meshes) { m.castShadow = true; m.frustumCulled = false; scene.add(m); }
    const c = new THREE.Color(), dogCols = ['#c69c6d', '#3b2f2f', '#f2e6d0', '#8b5a2b', '#d9d0c1', '#5c4033', '#e8c07d'], catCols = ['#e39b4b', '#2b2b2b', '#f5f5f5', '#9e9e9e', '#c47a3a', '#6d5b4b'];
    this.ground = [];
    for (let i = 0; i < nDog; i++) { this.dogMesh.setColorAt(i, c.set(dogCols[i % dogCols.length])); this.ground.push(this.mk('dog', i)); }
    for (let i = 0; i < nCat; i++) { this.catMesh.setColorAt(i, c.set(catCols[i % catCols.length])); this.ground.push(this.mk('cat', i)); }
    for (let i = 0; i < nFlock * this.flockSize; i++) this.birdMesh.setColorAt(i, c.setHSL(0.6, 0.08, 0.6 + this.R() * 0.25));
    for (const m of this.meshes) if (m.instanceColor) m.instanceColor.needsUpdate = true;
    this.flocks = []; for (let f = 0; f < nFlock; f++) { const birds = []; for (let k = 0; k < this.flockSize; k++) birds.push({ x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, yaw: 0, ph: this.R() * TAU, hopT: 0, ox: 0, oz: 0 });
      this.flocks.push({ active: false, x: 0, z: 0, state: 'ground', t: 0, birds, ang: 0 }); }
    this._m = new THREE.Matrix4(); this._ri = {}; this.spawnT = 0; this.barkT = 0;
  }
  mk(kind, idx) { return { kind, idx, active: false, x: 0, y: 0, z: 0, yaw: 0, sp: 0, state: 'idle', t: 0, hx: 0, hz: 0, tx: 0, tz: 0, ph: 0, lod: 0 }; }
  reset() { for (const a of this.ground) a.active = false; for (const f of this.flocks) f.active = false; }
  walkablePoint(cx, cz, minD, maxD) {
    const w = this.world;
    for (let k = 0; k < 10; k++) { const a = this.R() * TAU, d = minD + this.R() * (maxD - minD), x = cx + Math.cos(a) * d, z = cz + Math.sin(a) * d;
      if (w.pointInBuilding(x, z)) continue; const r = w.roadAt(x, z, this._ri); if (r.onRoad && r.edge.car) continue; return [x, z]; }
    return null;
  }
  update(dt, ctx, focus) {
    const w = this.world, active = ctx.active, chars = ctx.chars;
    this.spawnT -= dt;
    if (this.spawnT <= 0) { this.spawnT = 0.3;
      for (const a of this.ground) if (!a.active || Math.abs(a.x - focus.x) + Math.abs(a.z - focus.z) > 300) { const pt = this.walkablePoint(focus.x, focus.z, a.active ? 90 : 8, 200); if (pt) { a.active = true; a.x = a.hx = a.tx = pt[0]; a.z = a.hz = a.tz = pt[1]; a.y = terrainH(a.x, a.z) + 0.2; a.state = 'idle'; a.t = this.R() * 3; } }
      for (const f of this.flocks) if (!f.active || Math.abs(f.x - focus.x) + Math.abs(f.z - focus.z) > 320) { const pt = this.walkablePoint(focus.x, focus.z, f.active ? 100 : 15, 220); if (pt) this.landFlock(f, pt[0], pt[1]); }
    }
    // ground animals
    this.barkT -= dt;
    for (const a of this.ground) {
      if (!a.active) continue; a.t -= dt;
      const isDog = a.kind === 'dog', walk = isDog ? 1.4 : 0.9, run = isDog ? 6.5 : 7.5;
      // perception (only for the active player character + cars)
      if (active && active.state !== 'vehicle') {
        const dx = active.pos.x - a.x, dz = active.pos.z - a.z, d = Math.hypot(dx, dz);
        if (isDog && ((active.type === 'cat' && !active.stealth && d < 14) || (active.type === 'pelican' && active.state === 'ground' && d < 9)) && a.state !== 'chase' && a.state !== 'tired') { a.state = 'chase'; a.t = 6; }
        if (isDog && (active.type === 'male' || active.type === 'female') && d < 4 && a.state === 'idle') { a.state = 'follow'; a.t = 5; }
        if (!isDog && d < (active.type === 'dogbike' ? 10 : active.type === 'cat' ? 0 : active.speedH > 4 ? 5 : 2) && a.state !== 'flee') { a.state = 'flee'; a.t = 2.5; a.tx = a.x - dx / (d || 1) * 15; a.tz = a.z - dz / (d || 1) * 15; }
        if (a.state === 'chase' || a.state === 'follow') { a.tx = active.pos.x; a.tz = active.pos.z; if (isDog && a.state === 'chase' && this.barkT <= 0 && d < 25) { this.barkT = 0.7; ctx.audio && ctx.audio.bark(); } }
      }
      if (ctx.playerCar && Math.hypot(ctx.playerCar.x - a.x, ctx.playerCar.z - a.z) < 7 && Math.hypot(ctx.playerCar.vx, ctx.playerCar.vz) > 3 && a.state !== 'flee') {
        a.state = 'flee'; a.t = 1.5; const pc = ctx.playerCar, f = [Math.cos(pc.yaw), -Math.sin(pc.yaw)]; const s = (a.x - pc.x) * f[0] + (a.z - pc.z) * f[1] > 0 ? 1 : -1; a.tx = a.x + f[0] * s * 8; a.tz = a.z + f[1] * s * 8; }
      if (a.t <= 0) {
        if (a.state === 'chase') { a.state = 'tired'; a.t = 8; }
        else if (a.state === 'idle' || a.state === 'tired' || a.state === 'flee' || a.state === 'follow') { const pt = this.walkablePoint(a.hx, a.hz, 2, 22); if (pt) { a.tx = pt[0]; a.tz = pt[1]; } a.state = 'walk'; a.t = 8; }
        else { a.state = 'idle'; a.t = 2 + this.R() * 5; }
      }
      const dx = a.tx - a.x, dz = a.tz - a.z, d = Math.hypot(dx, dz);
      const want = a.state === 'chase' || a.state === 'flee' ? run : a.state === 'follow' ? (d > 2 ? 4 : 0) : a.state === 'walk' ? walk : 0;
      a.sp = damp(a.sp, d > 0.4 ? want : 0, 6, dt);
      if (d > 0.05 && a.sp > 0.05) { a.x += dx / d * a.sp * dt; a.z += dz / d * a.sp * dt; a.yaw = dampAngle(a.yaw, Math.atan2(dx, dz), 9, dt); }
      if (a.state === 'walk' && d < 0.5) { a.state = 'idle'; a.t = 1 + this.R() * 6; }
      if (a.state === 'chase' && d < 0.9) { a.sp *= 0.5; }
      w.collide(a, 0.2, 0.6, 0.3, this._col || (this._col = {}));
      a.y = damp(a.y, w.groundAt(a.x, a.z, a.y + 0.3, 0.35), 15, dt); a.ph += dt * (3 + a.sp * 3);
    }
    // pigeons
    for (const f of this.flocks) {
      if (!f.active) continue; f.t -= dt;
      let threat = false;
      for (const ch of chars) { const d = Math.hypot(ch.pos.x - f.x, ch.pos.z - f.z); const sp = ch.state === 'vehicle' ? 0 : (ch.type === 'pelican' && ch.state === 'air' ? 20 : ch.speedH);
        if (ch.type === 'cat' && ch.stealth) continue;
        if ((d < 7 && sp > 1.2) || (d < 3.5) || (ch.type === 'pelican' && ch.state === 'air' && d < 25)) threat = true; }
      if (ctx.playerCar && Math.hypot(ctx.playerCar.x - f.x, ctx.playerCar.z - f.z) < 12) threat = true;
      if (threat && f.state === 'ground') { f.state = 'air'; f.t = 9 + this.R() * 6; for (const b of f.birds) { b.vy = 4 + this.R() * 3; b.vx = (this.R() - .5) * 4; b.vz = (this.R() - .5) * 4; } ctx.audio && ctx.audio.flutter(); }
      if (f.state === 'air') {
        f.ang += dt * 0.6; const cx = f.x + Math.cos(f.ang) * 14, cz = f.z + Math.sin(f.ang) * 14, cy = terrainH(f.x, f.z) + 16 + Math.sin(f.ang * 1.7) * 4;
        const mx = f.birds.reduce((s, b) => s + b.vx, 0) / f.birds.length, mz = f.birds.reduce((s, b) => s + b.vz, 0) / f.birds.length;
        for (const b of f.birds) {
          let ax = (cx - b.x) * 0.9 + (mx - b.vx) * 0.6, ay = (cy - b.y) * 1.2 - b.vy * 0.8, az = (cz - b.z) * 0.9 + (mz - b.vz) * 0.6;
          for (const o of f.birds) { if (o === b) continue; const dx = b.x - o.x, dy = b.y - o.y, dz = b.z - o.z, dd = dx * dx + dy * dy + dz * dz; if (dd < 0.8) { ax += dx * 6; ay += dy * 6; az += dz * 6; } }
          b.vx += ax * dt; b.vy += ay * dt; b.vz += az * dt; const sp = Math.hypot(b.vx, b.vz); if (sp > 9) { b.vx *= 9 / sp; b.vz *= 9 / sp; }
          b.x += b.vx * dt; b.y += b.vy * dt; b.z += b.vz * dt; b.yaw = Math.atan2(b.vx, b.vz); b.ph += dt * 22;
        }
        if (f.t <= 0 && !threat) { f.state = 'landing'; f.t = 4; }
      } else if (f.state === 'landing') {
        let done = true;
        for (const b of f.birds) { const tx = f.x + b.ox, tz = f.z + b.oz, ty = terrainH(tx, tz) + 0.15; const dx = tx - b.x, dy = ty - b.y, dz = tz - b.z;
          b.x += dx * Math.min(1, dt * 1.5); b.y += dy * Math.min(1, dt * 1.8); b.z += dz * Math.min(1, dt * 1.5); if (Math.abs(dy) > 0.15) done = false; b.yaw = Math.atan2(dx, dz) || b.yaw; b.ph += dt * 18; }
        if (done || f.t <= 0) f.state = 'ground';
      } else { // pecking
        for (const b of f.birds) { b.hopT -= dt; if (b.hopT <= 0) { b.hopT = 0.5 + this.R() * 2; b.ox = clamp(b.ox + (this.R() - .5) * 0.6, -3, 3); b.oz = clamp(b.oz + (this.R() - .5) * 0.6, -3, 3); b.yaw = this.R() * TAU; }
          const tx = f.x + b.ox, tz = f.z + b.oz; b.x = damp(b.x, tx, 6, dt); b.z = damp(b.z, tz, 6, dt); b.y = terrainH(b.x, b.z) + 0.12 + Math.max(0, Math.sin(b.hopT * 12)) * 0.03; b.ph = 0; }
      }
    }
    this.render();
  }
  landFlock(f, x, z) {
    const w = this.world; f.active = true; f.x = x; f.z = z; f.state = 'ground'; f.t = 0;
    for (const b of f.birds) { b.ox = (this.R() - .5) * 5; b.oz = (this.R() - .5) * 5; b.x = x + b.ox; b.z = z + b.oz; b.y = terrainH(b.x, b.z) + 0.12; b.vx = b.vy = b.vz = 0; }
    void w;
  }
  render() {
    const m = this._m, dA = this.dogMesh.instanceMatrix.array, cA = this.catMesh.instanceMatrix.array, bA = this.birdMesh.instanceMatrix.array, wA = this.wingMesh.instanceMatrix.array;
    for (const a of this.ground) {
      const arr = a.kind === 'dog' ? dA : cA, o = a.idx * 16;
      if (!a.active) { writeMat(arr, o, 0, -999, 0, 0, 0, 0, 0, 0); continue; }
      const bob = a.sp > 0.2 ? Math.abs(Math.sin(a.ph)) * 0.05 : 0, s = a.kind === 'dog' ? 1 : 0.85;
      writeMat(arr, o, a.x, a.y + bob, a.z, a.yaw, a.sp > 0.2 ? Math.sin(a.ph * 2) * 0.06 : 0, s, s, s);
    }
    let bi = 0;
    for (const f of this.flocks) for (const b of f.birds) {
      if (b.caught > 0) { b.caught -= 1 / 60; writeMat(bA, bi * 16, 0, -999, 0, 0, 0, 0, 0, 0); writeMat(wA, bi * 32, 0, -999, 0, 0, 0, 0, 0, 0); writeMat(wA, bi * 32 + 16, 0, -999, 0, 0, 0, 0, 0, 0); bi++; continue; }
      if (!f.active) { writeMat(bA, bi * 16, 0, -999, 0, 0, 0, 0, 0, 0); writeMat(wA, bi * 32, 0, -999, 0, 0, 0, 0, 0, 0); writeMat(wA, bi * 32 + 16, 0, -999, 0, 0, 0, 0, 0, 0); bi++; continue; }
      writeMat(bA, bi * 16, b.x, b.y, b.z, b.yaw, f.state === 'ground' ? 0 : -0.15, 1, 1, 1);
      const flap = f.state === 'ground' ? -1.35 : Math.sin(b.ph) * 0.9;
      for (let k = 0; k < 2; k++) {
        const side = k ? 1 : -1; m.makeRotationZ(side < 0 ? Math.PI - flap : flap);
        const rot = this._r || (this._r = new THREE.Matrix4()); rot.makeRotationY(b.yaw); m.premultiply(rot); m.setPosition(b.x, b.y + 0.14, b.z);
        m.toArray(wA, bi * 32 + k * 16);
      }
      bi++;
    }
    for (const mm of this.meshes) mm.instanceMatrix.needsUpdate = true;
  }
  counts() { let g = 0; for (const a of this.ground) if (a.active) g++; let b = 0; for (const f of this.flocks) if (f.active) b += f.birds.length; return [g, b]; }
}
