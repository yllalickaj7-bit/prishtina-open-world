// ============================================================================
// 12 EXTRAS — motorbikes, enterable buildings (café & armoury), minigames
// (street race, Stitch's pigeon hunt), wind-blown grass and a moving cloud layer.
// ============================================================================

// ---------------- motorbikes ----------------
function makeMoto(color = '#c1121f') {
  const root = new THREE.Group(), lean = grp(0, 0, 0, root), paint = mat(color, { metalness: 0.6, roughness: 0.25 }), dark = mat('#141517', { roughness: 0.6 }),
    chrome = mat('#d7dbe0', { metalness: 0.95, roughness: 0.15 }), tire = mat('#111', { roughness: 0.9 }), seatM = mat('#1e1e1e', { roughness: 0.8 });
  const wheel = (z) => { const w = grp(0, 0.34, z, lean); const t = new THREE.Mesh(new THREE.TorusGeometry(0.28, 0.075, 12, 28), tire); t.rotation.y = Math.PI / 2; w.add(t);
    const rim = new THREE.Mesh(new THREE.CylinderGeometry(0.19, 0.19, 0.06, 18), chrome); rim.rotation.z = Math.PI / 2; w.add(rim); return w; };
  const rear = wheel(-0.72);
  const B = (w, h, d, m, x, y, z, rx = 0) => { const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); b.position.set(x, y, z); b.rotation.x = rx; b.castShadow = true; lean.add(b); return b; };
  B(0.3, 0.26, 0.5, paint, 0, 0.82, 0.18, -0.12); // tank
  B(0.26, 0.1, 0.62, seatM, 0, 0.86, -0.32, 0.05); // seat
  B(0.22, 0.34, 0.5, dark, 0, 0.55, -0.05);        // engine block
  B(0.3, 0.12, 0.42, paint, 0, 0.78, -0.72, 0.25); // tail
  const ex = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.06, 0.7, 12), chrome); ex.rotation.x = Math.PI / 2 - 0.2; ex.position.set(0.17, 0.42, -0.5); lean.add(ex);
  const steer = grp(0, 0, 0.55, lean);
  const fork = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.75, 8), chrome); fork.position.set(0, 0.68, 0.12); fork.rotation.x = 0.4; steer.add(fork);
  const front = grp(0, 0.34, 0.27, steer); { const t = new THREE.Mesh(new THREE.TorusGeometry(0.28, 0.07, 12, 28), tire); t.rotation.y = Math.PI / 2; front.add(t);
    const rim = new THREE.Mesh(new THREE.CylinderGeometry(0.19, 0.19, 0.06, 18), chrome); rim.rotation.z = Math.PI / 2; front.add(rim); }
  const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.7, 8), chrome); bar.rotation.z = Math.PI / 2; bar.position.set(0, 1.05, -0.05); steer.add(bar);
  const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.09, 12, 8), new THREE.MeshStandardMaterial({ color: '#fff', emissive: '#fff4d6', emissiveIntensity: 0.6 })); lamp.position.set(0, 0.95, 0.12); steer.add(lamp);
  const fair = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.25, 0.08), paint); fair.position.set(0, 1.0, 0.08); fair.rotation.x = -0.4; steer.add(fair);
  const crank = grp(0, 0, 0, lean);
  root.traverse((o) => { if (o.isMesh) o.castShadow = true; });
  return { root, lean, rear, front, steer, crank };
}
class MotoFleet {
  constructor(game) {
    this.g = game; this.list = []; const w = game.world, R = mulberry32(808);
    const cols = ['#c1121f', '#1d3557', '#111111', '#f4a261', '#2a9d8f', '#e9c46a', '#6a4c93', '#ffffff'];
    const spots = [game.spawnAt(14, 6), game.spawnAt(15, 7.5), game.spawnAt(30, -6)];
    const edges = w.edges.filter((e) => e.car && e.sw > 0);
    for (let k = 0, t = 0; k < 14 && t < 400 && edges.length; t++) { const e = edges[(R() * edges.length) | 0], A = w.nodes[e.a]; if (Math.hypot(A.x, A.z) > 1300) continue;
      const s = e.len * (0.2 + R() * 0.6), side = R() < 0.5 ? 1 : -1, off = e.halfW - 0.8; spots.push([A.x + e.ux * s - e.uz * side * off, A.z + e.uz * s + e.ux * side * off, Math.atan2(e.ux, e.uz)]); k++; }
    spots.forEach(([x, z, yaw], i) => { const model = makeMoto(cols[i % cols.length]); game.scene.add(model.root); const b = new Bike(model, x, z, yaw ?? 0.6); b.motor = true; b.pos.y = terrainH(x, z); this.list.push(b); });
  }
  nearest(x, z, maxD) { let best = null, bd = maxD; for (const b of this.list) { if (b.rider) continue; const d = Math.hypot(b.pos.x - x, b.pos.z - z); if (d < bd) { bd = d; best = b; } } return best; }
  update(dt) { const f = this.g.camRig.pivot; for (const b of this.list) { const vis = !!b.rider || Math.abs(b.pos.x - f.x) + Math.abs(b.pos.z - f.z) < 170; b.model.root.visible = vis; if (!vis) continue; if (!b.rider) { b.v *= Math.exp(-2 * dt); b.lean = damp(b.lean, 0.28, 4, dt); b.pos.y = damp(b.pos.y, this.g.world.groundAt(b.pos.x, b.pos.z, b.pos.y + 0.5, 0.5), 10, dt); } poseBike(b); } }
}

// ---------------- enterable buildings (offline city) ----------------
function buildInteriors(world, game) {
  if (world.photo) return [];
  const made = [], ax = -0.67, az = 0.74, px = 0.74, pz = 0.67;
  const defs = [{ name: 'KAFE SHESHI', kind: 'cafe', s: 70, o: 24 }, { name: 'ARMËTARIA', kind: 'armory', s: 120, o: -25 }, { name: 'GALERIA', kind: 'gallery', s: 175, o: 25 }];
  for (const d of defs) {
    let placed = false;
    for (let k = 0; k < 8 && !placed; k++) {
      const s = d.s + k * 9, cx = ax * s + px * d.o, cz = az * s + pz * d.o, W = 16, D = 12, H = 4.6, yaw = Math.atan2(ax, az) + (d.o > 0 ? -Math.PI / 2 : Math.PI / 2);
      const ux = Math.cos(yaw), uz = -Math.sin(yaw); const pts = world.rectPts(cx, cz, ux, uz, W + 1, D + 1);
      let ok = world.roadClear(cx, cz, 0.5); for (let i = 0; i < 8 && ok; i += 2) ok = world.roadClear(pts[i], pts[i + 1], 0.2);
      if (!ok || world.overlapsAny(pts, 0.5)) continue;
      made.push(makeInterior(world, game, d, cx, cz, yaw, W, D, H)); placed = true;
    }
  }
  return made;
}
function makeInterior(world, game, def, cx, cz, yaw, W, D, H) {
  const g = new THREE.Group(), base = terrainH(cx, cz); g.position.set(cx, base, cz); g.rotation.y = yaw; world.root.add(g);
  const wall = new THREE.MeshStandardMaterial({ color: def.kind === 'armory' ? '#5d5f56' : def.kind === 'gallery' ? '#ecebe6' : '#e9dcc7', roughness: 0.85 });
  const inner = new THREE.MeshStandardMaterial({ color: def.kind === 'armory' ? '#3b3d38' : '#f3efe6', roughness: 0.9 });
  const floorM = new THREE.MeshStandardMaterial({ color: def.kind === 'cafe' ? '#7a5332' : '#8d9096', roughness: 0.6 });
  const c = Math.cos(yaw), s = Math.sin(yaw), toW = (lx, lz) => [cx + lx * c + lz * s, cz - lx * s + lz * c];
  const T = 0.35, door = 2.4;
  const slab = (lx, lz, w, d, y0, y1, m, collide = true) => { const b = new THREE.Mesh(new THREE.BoxGeometry(w, y1 - y0, d), m); b.position.set(lx, y0 + (y1 - y0) / 2, lz); b.castShadow = b.receiveShadow = true; g.add(b);
    if (collide) { const [wx, wz] = toW(lx, lz); world.addCollider(world.rectPts(wx, wz, c, -s, w, d), base + y0 - 0.5, base + y1, 'interior'); } return b; };
  // walls: back, sides, front with a door gap (front faces +Z local)
  slab(0, -D / 2, W, T, 0, H, wall); slab(-W / 2, 0, T, D, 0, H, wall); slab(W / 2, 0, T, D, 0, H, wall);
  const seg = (W - door) / 2; slab(-W / 2 + seg / 2, D / 2, seg, T, 0, H, wall); slab(W / 2 - seg / 2, D / 2, seg, T, 0, H, wall); slab(0, D / 2, door, T, 2.7, H, wall, false);
  slab(0, 0, W + 0.6, D + 0.6, H, H + 0.35, new THREE.MeshStandardMaterial({ color: '#55585c', roughness: 0.9 })); // roof (walkable)
  const fl = new THREE.Mesh(new THREE.PlaneGeometry(W - 0.4, D - 0.4), floorM); fl.rotation.x = -Math.PI / 2; fl.position.y = 0.04; fl.receiveShadow = true; g.add(fl);
  for (const m of [[0, -D / 2 + T / 2 + 0.01, 0], [-W / 2 + T / 2 + 0.01, 0, Math.PI / 2], [W / 2 - T / 2 - 0.01, 0, -Math.PI / 2]]) { const p = new THREE.Mesh(new THREE.PlaneGeometry(m[2] ? D : W, H), inner); p.position.set(m[0], H / 2, m[1]); p.rotation.y = m[2]; g.add(p); }
  // windows & sign
  const glass = new THREE.MeshStandardMaterial({ color: '#9fb7c9', metalness: 0.6, roughness: 0.1, transparent: true, opacity: 0.45 });
  for (const x of [-W / 2 + seg / 2, W / 2 - seg / 2]) { const wpane = new THREE.Mesh(new THREE.PlaneGeometry(seg - 1.2, 1.8), glass); wpane.position.set(x, 1.6, D / 2 + T / 2 + 0.01); g.add(wpane); }
  const sign = canvasTex(512, 96, (cx2, w, h) => { cx2.fillStyle = def.kind === 'armory' ? '#1d2b1f' : def.kind === 'gallery' ? '#111' : '#3b2416'; cx2.fillRect(0, 0, w, h); cx2.fillStyle = '#ffd36b'; cx2.font = 'bold 60px system-ui'; cx2.textAlign = 'center'; cx2.fillText(def.name, w / 2, 70); });
  const sm = new THREE.Mesh(new THREE.PlaneGeometry(7, 1.3), new THREE.MeshStandardMaterial({ map: sign, emissive: '#ffd36b', emissiveMap: sign, emissiveIntensity: 0.35 })); sm.position.set(0, 3.55, D / 2 + T / 2 + 0.02); g.add(sm); world.lampMats.push(sm.material);
  const light = new THREE.PointLight('#ffe2b0', 25, 16, 1.6); light.position.set(0, H - 0.5, 0); g.add(light);
  const prop = (lx, lz, w, d, h, m) => { const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); b.position.set(lx, h / 2, lz); b.castShadow = b.receiveShadow = true; g.add(b); const [wx, wz] = toW(lx, lz);
    world.addCollider(world.rectPts(wx, wz, c, -s, w, d), base - 0.3, base + h, 'prop'); return b; };
  const wood = new THREE.MeshStandardMaterial({ color: '#6b4426', roughness: 0.6 }), dark = new THREE.MeshStandardMaterial({ color: '#2a2b2e', roughness: 0.7 });
  if (def.kind === 'cafe') {
    prop(-W / 2 + 2.2, -2, 1.0, 6, 1.1, wood); // bar counter
    for (const [x, z] of [[1, -2], [4.5, -2], [1, 2], [4.5, 2], [-2.5, 2.5]]) { prop(x, z, 0.9, 0.9, 0.76, wood); for (const dx of [-0.75, 0.75]) prop(x + dx, z, 0.45, 0.45, 0.48, dark); }
    const tint = new THREE.Color('#ffe6d2'); const barista = makeSkinnedHuman('female', tint); if (barista) { barista.root.position.set(-W / 2 + 1.2, 0.04, -2); barista.root.rotation.y = Math.PI / 2; g.add(barista.root); game.staticRigs.push(barista); }
  } else if (def.kind === 'armory') {
    for (const z of [-3, 0, 3]) prop(-W / 2 + 0.7, z, 0.6, 2.4, 2.2, dark);
    prop(2, -D / 2 + 1, 6, 0.8, 1.0, dark);
    const [ix, iz] = toW(2, -D / 2 + 2.4), [jx, jz] = toW(-1, 0), [kx, kz] = toW(3.5, 1.5);
    game.pendingPickups.push(['rifle', ix, iz], ['shotgun', jx, jz], ['pistol', kx, kz], ['hammer', ...toW(-3, 3)], ['knife', ...toW(5, -1)], ['bat', ...toW(0, 3.5)]);
  } else {
    const R = mulberry32(5); for (let i = 0; i < 6; i++) { const lx = -W / 2 + 2 + i * 2.4; const art = canvasTex(64, 64, (cc, w, h) => { for (let k = 0; k < 14; k++) { cc.fillStyle = `hsl(${R() * 360},60%,${40 + R() * 30}%)`; cc.fillRect(R() * w, R() * h, R() * 40, R() * 40); } });
      const f = new THREE.Mesh(new THREE.PlaneGeometry(1.6, 1.2), new THREE.MeshStandardMaterial({ map: art })); f.position.set(lx, 2, -D / 2 + T + 0.02); g.add(f); }
    prop(0, 0, 3, 1.2, 0.45, dark);
  }
  return { def, x: cx, z: cz, group: g };
}

// ---------------- minigames ----------------
class Minigames {
  constructor(game) {
    this.g = game; this.mode = null; this.best = {}; try { this.best = JSON.parse(localStorage.getItem('pow-best') || '{}'); } catch (e) { /* ignore */ }
    const [sx, sz] = game.spawnAt(40, -10); this.raceStart = { x: sx, z: sz };
    this.marker = new THREE.Mesh(new THREE.CylinderGeometry(2.2, 2.2, 0.25, 40, 1, true), new THREE.MeshBasicMaterial({ color: '#ffcf4a', transparent: true, opacity: 0.6, side: THREE.DoubleSide, toneMapped: false }));
    this.beam = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.15, 60, 8), new THREE.MeshBasicMaterial({ color: '#ffcf4a', transparent: true, opacity: 0.35, toneMapped: false }));
    game.scene.add(this.marker); game.scene.add(this.beam);
    this.ring = new THREE.Mesh(new THREE.TorusGeometry(5, 0.35, 10, 48), new THREE.MeshBasicMaterial({ color: '#4cc9f0', toneMapped: false })); this.ring.visible = false; game.scene.add(this.ring);
    this.el = document.createElement('div'); this.el.className = 'panel'; this.el.style.cssText = 'top:12px;left:50%;transform:translateX(-50%);text-align:center;display:none;font-weight:700;z-index:4'; document.body.appendChild(this.el);
  }
  buildRoute() {
    const w = this.g.world, R = Math.random; let node = null, bd = Infinity;
    for (const n of w.nodes) { if (n.carDeg < 1) continue; const d = Math.hypot(n.x - this.raceStart.x, n.z - this.raceStart.z); if (d < bd) { bd = d; node = n; } }
    const pts = []; let prev = null, dist = 0;
    while (pts.length < 12 && node) {
      const opts = node.edges.map((id) => w.edges[id]).filter((e) => e.car && e !== prev); if (!opts.length) break;
      const e = opts[(R() * opts.length) | 0]; const nxt = w.nodes[w.other(e, node.id)]; dist += e.len; prev = e; node = nxt;
      if (dist > 160) { pts.push({ x: nxt.x, z: nxt.z }); dist = 0; }
    }
    return pts;
  }
  start(kind) {
    const g = this.g;
    if (kind === 'race') { this.route = this.buildRoute(); if (this.route.length < 3) return; this.mode = 'race'; this.idx = 0; this.t = -3; g.audio.blip(440, 0.2); }
    else if (kind === 'hunt') { this.mode = 'hunt'; this.t = 60; this.score = 0; g.combat.toast('🐦 Catch pigeons with Stitch! Sneak (C) and pounce.'); }
  }
  finish(msg) { this.mode = null; this.ring.visible = false; this.el.innerHTML = msg; this.doneT = 5; try { localStorage.setItem('pow-best', JSON.stringify(this.best)); } catch (e) { /* ignore */ } }
  update(dt) {
    const g = this.g, ch = g.active, T = g.camRig.targetInfo(ch), t = g.time;
    const my = terrainH(this.raceStart.x, this.raceStart.z); this.marker.position.set(this.raceStart.x, my + 0.15, this.raceStart.z); this.beam.position.set(this.raceStart.x, my + 30, this.raceStart.z);
    this.marker.visible = this.beam.visible = !this.mode; this.marker.rotation.y = t;
    this.marker.material.opacity = 0.45 + Math.sin(t * 4) * 0.2;
    if (!this.mode && Math.hypot(T.x - this.raceStart.x, T.z - this.raceStart.z) < 2.6 && !(this.cool > 0)) { this.start('race'); }
    this.cool = (this.cool || 0) - dt;
    if (!this.mode && Input.pressed('minigame') && ch.type === 'cat') this.start('hunt');
    if (this.doneT > 0) { this.doneT -= dt; this.el.style.display = 'block'; if (this.doneT <= 0) this.el.style.display = 'none'; }
    if (this.mode === 'race') {
      this.t += dt; const p = this.route[this.idx];
      if (this.t < 0) { this.el.style.display = 'block'; this.el.innerHTML = `🏁 Gara e Qytetit fillon në ${Math.ceil(-this.t)}…`; return; }
      this.ring.visible = true; const gy = terrainH(p.x, p.z); this.ring.position.set(p.x, gy + 5.5, p.z); this.ring.lookAt(T.x, gy + 5.5, T.z); this.ring.scale.setScalar(1.4);
      this.beam.visible = true; this.beam.position.set(p.x, gy + 30, p.z);
      if (Math.hypot(T.x - p.x, T.z - p.z) < 11) { this.idx++; g.audio.blip(990, 0.1); if (this.idx >= this.route.length) {
        const best = this.best.race; if (!best || this.t < best) this.best.race = this.t; this.cool = 8;
        this.finish(`🏆 Gara përfundoi: ${this.t.toFixed(1)} s${best ? ` · rekordi ${Math.min(best, this.t).toFixed(1)} s` : ' · rekord i ri!'}`); return; } }
      this.el.style.display = 'block'; this.el.innerHTML = `🏁 Checkpoint ${this.idx + 1}/${this.route.length} · ${this.t.toFixed(1)} s · ${Math.round(Math.hypot(T.x - p.x, T.z - p.z))} m`;
    } else if (this.mode === 'hunt') {
      this.t -= dt; if (ch.type !== 'cat') { this.finish('Pigeon hunt cancelled'); return; }
      for (const f of g.animals.flocks) { if (!f.active) continue; for (const b of f.birds) { if (b.caught) continue; const d = Math.hypot(b.x - ch.pos.x, b.z - ch.pos.z);
        if (d < 0.7 && Math.abs(b.y - ch.pos.y) < 1.2) { b.caught = 12; this.score++; g.audio.blip(1200, 0.06); } } }
      this.el.style.display = 'block'; this.el.innerHTML = `🐈 Stitch hunt · ${this.score} pigeons · ${Math.ceil(this.t)} s`;
      if (this.t <= 0) { if (!this.best.hunt || this.score > this.best.hunt) this.best.hunt = this.score; this.finish(`🐈 Stitch caught ${this.score} pigeons! Best: ${this.best.hunt}`); }
    }
  }
}

// ---------------- grass: GPU-swayed instanced blades around the player ----------------
class Grass {
  constructor(game) {
    this.g = game; this.n = IS_TOUCH ? 20000 : game.quality === 'high' ? 90000 : 60000; this.R = mulberry32(9); this.cx = 1e9; this.cz = 1e9; this.radius = IS_TOUCH ? 22 : 34;
    const blade = new THREE.BufferGeometry(); const v = [-0.018, 0, 0, 0.018, 0, 0, -0.011, 0.16, 0.006, 0.011, 0.16, 0.006, 0, 0.3, 0.02];
    blade.setAttribute('position', new THREE.Float32BufferAttribute(v, 3)); blade.setIndex([0, 1, 2, 1, 3, 2, 2, 3, 4]); blade.computeVertexNormals();
    this.uni = { uTime: { value: 0 }, uWind: { value: 1 } };
    const m = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.9, side: THREE.DoubleSide });
    m.onBeforeCompile = (sh) => { sh.uniforms.uTime = this.uni.uTime; sh.uniforms.uWind = this.uni.uWind;
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nuniform float uTime; uniform float uWind; varying float vH;')
        .replace('#include <begin_vertex>', `#include <begin_vertex>
          vH = position.y / 0.3;
          #ifdef USE_INSTANCING
          vec3 ip = vec3(instanceMatrix[3][0], 0.0, instanceMatrix[3][2]);
          #else
          vec3 ip = vec3(0.0);
          #endif
          float w = sin(uTime * 1.7 + ip.x * 0.35 + ip.z * 0.21) * 0.6 + sin(uTime * 3.1 + ip.x * 1.3) * 0.25;
          transformed.x += w * uWind * 0.06 * vH * vH; transformed.z += w * uWind * 0.03 * vH * vH;`);
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vH;')
        .replace('#include <color_fragment>', '#include <color_fragment>\n diffuseColor.rgb *= mix(vec3(0.10,0.14,0.05), vec3(0.42,0.52,0.22), vH);'); };
    m.customProgramCacheKey = () => 'pow-grass';
    this.mesh = new THREE.InstancedMesh(blade, m, this.n); this.mesh.frustumCulled = false; this.mesh.receiveShadow = true; game.scene.add(this.mesh);
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage); this.ri = {};
  }
  rebuild(x, z) {
    const w = this.g.world, M = new THREE.Matrix4(), q = new THREE.Quaternion(), p = new THREE.Vector3(), s = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0), c = new THREE.Color();
    let k = 0; const R = this.radius;
    for (let tries = 0; k < this.n && tries < this.n * 1.6; tries++) {
      const a = this.R() * TAU, r = Math.sqrt(this.R()) * R, bx = x + Math.cos(a) * r, bz = z + Math.sin(a) * r;
      const ri = w.roadAt(bx, bz, this.ri); if (ri.edge && ri.rel < (ri.edge.sw || 0) + 0.8) continue;
      if (w.pointInBuilding(bx, bz)) continue;
      // in town grass only grows in clumps (verges, yards); parks/outskirts stay fully green
      if (w.data && w.data.urban && w.data.urban(bx, bz) && !w.inPark?.(bx, bz) && fbm(bx * 0.06, bz * 0.06) < 0.58) continue;
      q.setFromAxisAngle(up, this.R() * TAU); const hs = 0.55 + this.R() * 0.7; p.set(bx, terrainH(bx, bz), bz); s.set(1, hs, 1);
      this.mesh.setMatrixAt(k, M.compose(p, q, s)); this.mesh.setColorAt(k, c.setHSL(0.17 + this.R() * 0.1, 0.35 + this.R() * 0.2, 0.5 + this.R() * 0.3)); k++;
    }
    this.mesh.count = k; this.mesh.instanceMatrix.needsUpdate = true; if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true; this.cx = x; this.cz = z;
  }
  update(dt) {
    const g = this.g; if (g.world.photo) { this.mesh.visible = false; return; }
    const T = g.camRig.pivot; if (Math.hypot(T.x - this.cx, T.z - this.cz) > this.radius * 0.35) this.rebuild(T.x, T.z);
    this.uni.uTime.value = g.time; this.uni.uWind.value = 0.6 + g.env.w.rain * 1.4 + (1 - g.env.w.sun) * 0.4;
  }
}

// ---------------- clouds: procedural fbm layer that drifts and takes the sun's colour ----------------
class Clouds {
  constructor(scene) {
    this.uni = { uTime: { value: 0 }, uCover: { value: 0.45 }, uSun: { value: new THREE.Vector3(0, 1, 0) }, uLight: { value: new THREE.Color('#ffffff') }, uDark: { value: 0 } };
    const m = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, uniforms: this.uni,
      vertexShader: 'varying vec2 vUv; varying vec3 vW; void main(){ vUv = uv; vec4 w = modelMatrix * vec4(position,1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }',
      fragmentShader: `uniform float uTime, uCover, uDark; uniform vec3 uSun; uniform vec3 uLight; varying vec2 vUv; varying vec3 vW;
        float h(vec2 p){ return fract(sin(dot(p, vec2(127.1,311.7)))*43758.5453); }
        float n(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.0-2.0*f); return mix(mix(h(i),h(i+vec2(1,0)),f.x), mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x), f.y); }
        float fbm(vec2 p){ float v=0.0, a=0.5; for(int i=0;i<6;i++){ v+=a*n(p); p*=2.03; a*=0.5; } return v; }
        void main(){ vec2 p = vW.xz * 0.00035 + vec2(uTime*0.004, uTime*0.0016);
          float d = fbm(p) - (1.0 - uCover); float a = smoothstep(0.0, 0.32, d);
          float shade = fbm(p + uSun.xz * 0.04); vec3 col = mix(uLight, uLight * 0.55, smoothstep(0.2, 0.8, shade)) * (1.0 - uDark * 0.85);
          float edge = 1.0 - smoothstep(0.35, 0.5, length(vUv - 0.5)); gl_FragColor = vec4(col, a * edge * 0.92); }` });
    this.mesh = new THREE.Mesh(new THREE.PlaneGeometry(26000, 26000), m); this.mesh.rotation.x = -Math.PI / 2; this.mesh.renderOrder = -1; this.mesh.frustumCulled = false; scene.add(this.mesh);
  }
  update(dt, env, cam) {
    this.uni.uTime.value += dt * (1 + env.w.rain * 2); this.mesh.position.set(cam.position.x, 1700, cam.position.z);
    this.uni.uCover.value = clamp(0.38 + (1 - env.w.sun) * 0.55, 0, 0.95); this.uni.uSun.value.copy(env.sunDir);
    this.uni.uLight.value.copy(env.sun.color).lerp(new THREE.Color('#ffffff'), 0.5); this.uni.uDark.value = env.night;
  }
}
