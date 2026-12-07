// ============================================================================
// 11 COMBAT — weapons (pistol, AK, shotgun, knife, hammer, bat, ball), pickups,
// inventory, aiming along the camera, hit-scan & melee, NPC deaths/respawns,
// player health/respawn, jetpack, throwable balls. Every character can pick up
// and use weapons (Stitch stands up on her hind legs to shoot).
// ============================================================================
const WEAPONS = {
  pistol: { name: 'Pistol', icon: '🔫', kind: 'gun', dmg: 34, rate: 0.28, range: 140, mag: 12, reload: 1.3, spread: 0.008, pellets: 1, auto: false },
  rifle: { name: 'Kallash AK', icon: '🪖', kind: 'gun', dmg: 22, rate: 0.1, range: 220, mag: 30, reload: 2.0, spread: 0.018, pellets: 1, auto: true },
  shotgun: { name: 'Pushkë gjahu', icon: '💥', kind: 'gun', dmg: 13, rate: 0.85, range: 45, mag: 6, reload: 2.2, spread: 0.07, pellets: 8, auto: false },
  knife: { name: 'Thikë', icon: '🔪', kind: 'melee', dmg: 45, rate: 0.4, range: 1.7 },
  hammer: { name: 'Çekan', icon: '🔨', kind: 'melee', dmg: 65, rate: 0.75, range: 1.9 },
  bat: { name: 'Shkop bejsbolli', icon: '🏏', kind: 'melee', dmg: 52, rate: 0.6, range: 2.1 },
  ball: { name: 'Top futbolli', icon: '⚽', kind: 'throw', rate: 0.5 },
};
const ITEMS = { medkit: { name: 'Kuti e ndihmës së parë', icon: '❤️', hp: 50 }, armor: { name: 'Jelek antiplumb', icon: '🛡️', armor: 50 } };
function makeWeaponMesh(id) {
  const g = new THREE.Group(), metal = mat('#2b2d31', { metalness: 0.75, roughness: 0.35 }), wood = mat('#7a4a25', { roughness: 0.7 }), steel = mat('#c9ced6', { metalness: 0.9, roughness: 0.2 });
  const B = (w, h, d, m, x, y, z) => { const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); b.position.set(x, y, z); b.castShadow = true; g.add(b); return b; };
  const C = (r1, r2, h, m, x, y, z, rx = 0) => { const c = new THREE.Mesh(new THREE.CylinderGeometry(r1, r2, h, 12), m); c.position.set(x, y, z); c.rotation.x = rx; c.castShadow = true; g.add(c); return c; };
  switch (id) { // all models point down +Z (muzzle / tip forward)
    case 'pistol': B(0.035, 0.035, 0.2, metal, 0, 0.03, 0.06); B(0.03, 0.11, 0.045, metal, 0, -0.035, -0.01).rotation.x = -0.25; break;
    case 'rifle': B(0.045, 0.06, 0.45, metal, 0, 0, 0.12); C(0.012, 0.012, 0.35, metal, 0, 0.01, 0.5, Math.PI / 2); B(0.04, 0.07, 0.22, wood, 0, -0.01, -0.2);
      B(0.035, 0.14, 0.05, metal, 0, -0.08, 0.14).rotation.x = 0.35; B(0.035, 0.03, 0.18, wood, 0, -0.03, 0.32); break;
    case 'shotgun': C(0.018, 0.018, 0.7, metal, 0, 0.01, 0.25, Math.PI / 2); B(0.045, 0.07, 0.25, wood, 0, -0.01, -0.12); B(0.04, 0.04, 0.16, wood, 0, -0.025, 0.25); break;
    case 'knife': B(0.025, 0.03, 0.11, mat('#222'), 0, 0, -0.04); B(0.006, 0.035, 0.17, steel, 0, 0.005, 0.1); break;
    case 'hammer': C(0.015, 0.018, 0.36, wood, 0, 0, 0.1, Math.PI / 2); B(0.05, 0.05, 0.14, metal, 0, 0, 0.27).rotation.y = Math.PI / 2; break;
    case 'bat': C(0.035, 0.014, 0.82, mat('#b98a52', { roughness: 0.55 }), 0, 0, 0.33, Math.PI / 2); C(0.019, 0.019, 0.02, mat('#222'), 0, 0, -0.085, Math.PI / 2); break;
    case 'medkit': { B(0.34, 0.22, 0.26, mat('#f4f4f2'), 0, 0, 0); B(0.06, 0.16, 0.27, mat('#d62828'), 0, 0, 0); B(0.2, 0.06, 0.27, mat('#d62828'), 0, 0, 0); break; }
    case 'armor': { B(0.36, 0.42, 0.14, mat('#2b3a55', { roughness: 0.8 }), 0, 0, 0); B(0.1, 0.12, 0.15, mat('#1d2840'), -0.12, 0.24, 0); B(0.1, 0.12, 0.15, mat('#1d2840'), 0.12, 0.24, 0); break; }
    case 'ball': { const t = canvasTex(128, 64, (c, w, h) => { c.fillStyle = '#fff'; c.fillRect(0, 0, w, h); c.fillStyle = '#111'; for (let i = 0; i < 10; i++) { c.beginPath(); c.arc((i * 37) % w, (i * 23) % h, 7, 0, TAU); c.fill(); } });
      const s = new THREE.Mesh(new THREE.SphereGeometry(0.11, 18, 12), new THREE.MeshStandardMaterial({ map: t, roughness: 0.5 })); s.castShadow = true; g.add(s); break; }
  }
  // put the point the hand closes around at the origin, so the item sits in the palm
  const GRIP = { pistol: [0, -0.06, -0.018], rifle: [0, -0.1, 0.12], shotgun: [0, -0.03, 0.02], knife: [0, 0, -0.05], hammer: [0, 0, -0.02], bat: [0, 0, -0.03], medkit: [0, 0.1, 0], armor: [0, 0.2, 0], ball: [0, 0, 0.12] }[id];
  if (GRIP) for (const o of g.children) o.position.sub(new THREE.Vector3(...GRIP));
  return g;
}

class Combat {
  constructor(game) {
    this.g = game; this.scene = game.scene; this.pickups = []; this.balls = []; this.tracers = []; this.feed = []; this.R = mulberry32(31);
    this.ray = new THREE.Ray(); this._v = new THREE.Vector3(); this._w = new THREE.Vector3(); this._h = new THREE.Vector3();
    const tg = new THREE.BufferGeometry(); tg.setAttribute('position', new THREE.BufferAttribute(new Float32Array(6 * 24), 3));
    this.tracerLines = new THREE.LineSegments(tg, new THREE.LineBasicMaterial({ color: '#ffe9a8', transparent: true, opacity: 0.9, toneMapped: false })); this.tracerLines.frustumCulled = false; this.scene.add(this.tracerLines);
    this.flash = new THREE.PointLight('#ffb24a', 0, 9, 2); this.scene.add(this.flash);
    this.held = new Map(); // character -> displayed weapon mesh
    for (const ch of game.chars) { ch.hp = 100; ch.armor = 0; ch.hurtT = 99; ch.aimT = 0; ch.inv = []; ch.cur = -1; ch.fireT = 0; ch.reloadT = 0; ch.jet = { on: false, fuel: 1 }; }
    this.placePickups();
  }
  // ---- pickups ----
  addPickup(id, x, z, respawn = true) {
    const mesh = makeWeaponMesh(id); mesh.scale.setScalar(id === 'ball' ? 1.6 : ITEMS[id] ? 1.5 : 2.2);
    const ring = new THREE.Mesh(new THREE.RingGeometry(0.45, 0.6, 32), new THREE.MeshBasicMaterial({ color: id === 'ball' ? '#7cf' : id === 'medkit' ? '#ff5d6c' : id === 'armor' ? '#6aa8ff' : '#ffcf4a', transparent: true, opacity: 0.7, side: THREE.DoubleSide, toneMapped: false }));
    ring.rotation.x = -Math.PI / 2; const grp = new THREE.Group(); grp.add(mesh); grp.add(ring); this.scene.add(grp);
    const p = { id, x, z, y: 0, mesh, ring, grp, active: true, t: 0, respawn }; this.pickups.push(p); return p;
  }
  placePickups() {
    const w = this.g.world, ids = Object.keys(WEAPONS), sp = this.g.spawnAt;
    ids.forEach((id, i) => { const a = i / ids.length * TAU; this.addPickup(id, sp(9, 0)[0] + Math.cos(a) * 3.2, sp(9, 0)[1] + Math.sin(a) * 3.2); });
    this.addPickup('medkit', ...sp(13, -4)); this.addPickup('armor', ...sp(13, 4));
    const edges = w.edges.filter((e) => e.cls === 'pedestrian' || e.cls === 'secondary' || e.cls === 'tertiary' || e.cls === 'residential');
    for (let k = 0, tries = 0; k < 46 && tries < 800 && edges.length; tries++) {
      const e = edges[(this.R() * edges.length) | 0], A = w.nodes[e.a]; if (Math.hypot(A.x, A.z) > 1600) continue;
      const s = this.R() * e.len, side = this.R() < 0.5 ? 1 : -1, off = e.cls === 'pedestrian' ? e.halfW * 0.6 : e.halfW + e.sw * 0.5;
      const x = A.x + e.ux * s - e.uz * side * off, z = A.z + e.uz * s + e.ux * side * off;
      if (w.pointInBuilding(x, z)) continue; const roll = this.R(); this.addPickup(roll < 0.16 ? 'medkit' : roll < 0.26 ? 'armor' : ids[(this.R() * ids.length) | 0], x, z); k++;
    }
  }
  give(ch, id) {
    const def = WEAPONS[id]; let slot = ch.inv.findIndex((s) => s.id === id);
    if (slot < 0) { ch.inv.push({ id, ammo: def.mag || 0 }); slot = ch.inv.length - 1; } else ch.inv[slot].ammo = def.mag || 0;
    ch.cur = slot; this.g.audio.blip(880, 0.08); this.toast(`${def.icon} ${def.name}`);
  }
  // ---- per frame ----
  update(dt) {
    const g = this.g, t = g.time;
    for (const p of this.pickups) {
      if (!p.active) { p.t -= dt; if (p.t <= 0 && p.respawn) { p.active = true; p.grp.visible = true; } else continue; }
      const far = Math.abs(p.x - g.camRig.pivot.x) + Math.abs(p.z - g.camRig.pivot.z) > 140; p.grp.visible = !far; if (far) continue;
      p.y = terrainH(p.x, p.z) + (this.g.world.photo ? 0.05 : 0.2); p.grp.position.set(p.x, p.y, p.z); p.mesh.position.y = 0.75 + Math.sin(t * 2 + p.x) * 0.12; p.mesh.rotation.y = t * 1.6;
      for (const ch of g.chars) {
        if (ch.state === 'vehicle' || ch.hp <= 0) continue; const d = Math.hypot(ch.pos.x - p.x, ch.pos.z - p.z);
        if (d < 1.4 && Math.abs(ch.pos.y - p.y) < 2.5) { const it = ITEMS[p.id];
          if (it) { if ((it.hp && ch.hp >= 100) || (it.armor && ch.armor >= 100)) continue; if (it.hp) ch.hp = Math.min(100, ch.hp + it.hp); if (it.armor) ch.armor = Math.min(100, ch.armor + it.armor); this.toast(`${it.icon} ${it.name}`); this.g.audio.blip(660, 0.12); }
          else this.give(ch, p.id); p.active = false; p.grp.visible = false; p.t = it ? 45 : 30; break; }
      }
    }
    for (const ch of g.chars) this.updateChar(ch, dt, ch === g.active ? Input : null);
    this.updateBalls(dt); this.updateTracers(dt);
    this.flash.intensity = Math.max(0, this.flash.intensity - dt * 220);
  }
  current(ch) { return ch.cur >= 0 ? ch.inv[ch.cur] : null; }
  aimDir(out) { const cam = this.g.camera; cam.getWorldDirection(out); return out; }
  updateChar(ch, dt, input) {
    ch.fireT -= dt; ch.aimT = Math.max(0, ch.aimT - dt); ch.hurtT += dt;
    if (ch.hp > 0 && ch.hp < 100 && ch.hurtT > 6) ch.hp = Math.min(100, ch.hp + dt * 4); // slow regeneration out of combat
    if (ch.reloadT > 0) { ch.reloadT -= dt; if (ch.reloadT <= 0) { const s = this.current(ch); if (s) s.ammo = WEAPONS[s.id].mag; } }
    // respawn
    if (ch.hp <= 0) { ch.deadT -= dt; if (ch.deadT <= 0) this.respawn(ch); return; }
    // jetpack (humans): J toggles
    if (input && input.pressed('jetpack') && (ch.type === 'male' || ch.type === 'female')) { ch.jet.on = !ch.jet.on; this.toast(ch.jet.on ? '🚀 Jetpack ON — hold Space to fly' : 'Jetpack off'); }
    if (!input) return;
    if (input.pressed('nextWeapon') && ch.inv.length) { ch.cur = ch.cur + 1 >= ch.inv.length ? -1 : ch.cur + 1; ch.reloadT = 0; this.toast(ch.cur < 0 ? (ch.type === 'cat' ? '🔒 Weapons stored in Stitch\'s locker' : 'Unarmed') : `${WEAPONS[ch.inv[ch.cur].id].icon} ${WEAPONS[ch.inv[ch.cur].id].name}`); }
    if (input.pressed('drop') && ch.cur >= 0) { const s = ch.inv.splice(ch.cur, 1)[0]; ch.cur = -1; const p = this.addPickup(s.id, ch.pos.x + Math.sin(ch.yaw) * 1.6, ch.pos.z + Math.cos(ch.yaw) * 1.6, false); void p; }
    if (ch.state === 'vehicle' && ch.type !== 'male' && ch.type !== 'female') return;
    const slot = this.current(ch), def = slot ? WEAPONS[slot.id] : null;
    const want = def && def.auto ? input.held('attack') : input.pressed('attack');
    if (def && (want || input.held('attack'))) ch.aimT = Math.max(ch.aimT, def.kind === 'gun' && ch.type !== 'cat' ? 1.8 : 0.9);
    if (def && def.kind === 'gun' && input.held('aim')) ch.aimT = Math.max(ch.aimT, 0.3); // Stitch stands up only while shooting
    if (!want || ch.fireT > 0) return;
    if (!def) { if (ch.state !== 'vehicle' && (ch.type === 'male' || ch.type === 'female')) { ch.rig.punchT = 0.35; this.melee(ch, 18, 1.5); ch.fireT = 0.4; } return; }
    ch.fireT = def.rate;
    if (def.kind === 'gun') {
      if (ch.reloadT > 0) return; if (slot.ammo <= 0) { ch.reloadT = def.reload; this.toast('Reloading…'); return; }
      slot.ammo--; this.fire(ch, def); if (slot.ammo <= 0) ch.reloadT = def.reload;
    } else if (def.kind === 'melee') { if (ch.rig) ch.rig.punchT = 0.35; this.melee(ch, def.dmg, def.range); this.g.audio.burst(0.08, 900, 0.25); }
    else if (def.kind === 'throw') { this.throwBall(ch); }
  }
  muzzle(ch, out) {
    const h = this.held.get(ch); if (h && h.visible) { h.updateMatrixWorld(); return out.set(0, 0, 0.35).applyMatrix4(h.matrixWorld); }
    return out.set(ch.pos.x, ch.pos.y + 1.3, ch.pos.z);
  }
  fire(ch, def) {
    const g = this.g, cam = g.camera, dir = this.aimDir(this._v).clone(), from = this.muzzle(ch, this._w).clone();
    const camPos = cam.position.clone(), skip = camPos.distanceTo(from) + 0.5;
    for (let k = 0; k < def.pellets; k++) {
      const d = dir.clone(); d.x += (this.R() - .5) * def.spread * 2; d.y += (this.R() - .5) * def.spread * 2; d.z += (this.R() - .5) * def.spread * 2; d.normalize();
      const hit = this.raycastTargets(camPos, d, def.range, skip, ch);
      const end = camPos.clone().addScaledVector(d, hit.t);
      this.addTracer(from, end);
      if (hit.kind) this.applyHit(hit, def.dmg, ch, d);
      else if (hit.t < def.range) for (let i = 0; i < 3; i++) g.env.particles.emit(end.x, end.y, end.z, (this.R() - .5) * 2, this.R() * 2, (this.R() - .5) * 2, 0.4, 0.15, 0.8, 0.75, 0.6, 0.8, 0.5);
    }
    this.flash.position.copy(from); this.flash.intensity = 60; g.audio.gun(def === WEAPONS.shotgun ? 1.4 : def === WEAPONS.rifle ? 0.9 : 1); g.shake(def === WEAPONS.shotgun ? 0.35 : 0.12);
    g.peds.scare(ch.pos.x, ch.pos.z, 45, 0, 0, -2, true); if (g.net) g.net.sendShot(from, dir);
    ch.yaw = g.camRig.yaw;
  }
  raycastTargets(o, d, range, skip, shooter) {
    const g = this.g, best = { t: range, kind: null, ref: null };
    best.t = Math.min(range, g.world.rayFraction(o.x, o.y, o.z, o.x + d.x * range, o.y + d.y * range, o.z + d.z * range) * range);
    const sphere = (cx, cy, cz, r, kind, ref) => { // ray-sphere, nearest t beyond the shooter
      const ox = o.x - cx, oy = o.y - cy, oz = o.z - cz, b = ox * d.x + oy * d.y + oz * d.z, c = ox * ox + oy * oy + oz * oz - r * r, disc = b * b - c;
      if (disc < 0) return; const t = -b - Math.sqrt(disc); if (t > skip && t < best.t) { best.t = t; best.kind = kind; best.ref = ref; } };
    for (const p of g.peds.p) { if (!p.active || p.dead) continue; const dx = p.x - o.x, dz = p.z - o.z; if (dx * dx + dz * dz > range * range) continue;
      if (p.state === 3) sphere(p.x, p.y + 0.3, p.z, 0.5, 'ped', p); else { sphere(p.x, p.y + 1.25, p.z, 0.42, 'ped', p); sphere(p.x, p.y + 0.6, p.z, 0.35, 'ped', p); } }
    for (const c of g.cars.cars) { if (c.mode === 'off' || (shooter.vehicle === c)) continue; sphere(c.x, c.y + 0.8, c.z, 1.5, 'car', c); }
    for (const a of g.animals.ground) { if (!a.active) continue; sphere(a.x, a.y + 0.35, a.z, 0.4, 'animal', a); }
    if (g.net) for (const r of g.net.remotes.values()) sphere(r.pos.x, r.pos.y + 0.9, r.pos.z, 0.6, 'remote', r);
    return best;
  }
  applyHit(hit, dmg, from, dir) {
    const g = this.g, ref = hit.ref;
    if (hit.kind === 'ped') this.damagePed(ref, dmg, dir.x * 4, dir.z * 4);
    else if (hit.kind === 'car') { ref.health = Math.max(0, ref.health - dmg * 0.6); if (ref.mode === 'traffic') { ref.mode = 'loose'; ref.loseT = 0; } g.env.particles.emit(ref.x, ref.y + 1, ref.z, 0, 1, 0, 0.3, 0.2, 1, 0.8, 0.4, 1, 0); }
    else if (hit.kind === 'animal') { ref.state = 'flee'; ref.t = 3; ref.tx = ref.x + dir.x * 20; ref.tz = ref.z + dir.z * 20; }
    else if (hit.kind === 'char') this.damageChar(ref, dmg, from.name);
    else if (hit.kind === 'remote' && g.net) { g.net.sendHit(ref.id, dmg); if (g.hitfx) { ref.hpLocal = Math.max(0, (ref.hp ?? 100) - dmg); g.hitfx.number(ref.pos.x, ref.pos.y + 2.2, ref.pos.z, dmg, ref.hpLocal <= 0); g.hitfx.bar(ref, ref.hpLocal); } }
  }
  damagePed(p, dmg, vx, vz) {
    p.hp = (p.hp ?? 100) - dmg; const g = this.g; const killed = p.hp <= 0 && !p.dead;
    if (g.hitfx) { g.hitfx.number(p.x, p.y + (p.state === 3 ? 0.8 : 2.0), p.z, dmg, killed); if (!killed) g.hitfx.bar(p, p.hp); }
    for (let i = 0; i < 4; i++) g.env.particles.emit(p.x, p.y + 1.1, p.z, (this.R() - .5) * 1.5, this.R() * 1.5, (this.R() - .5) * 1.5, 0.35, 0.12, 0.55, 0.05, 0.05, 0.9, 0.1);
    if (p.hp <= 0 && !p.dead) { p.dead = true; g.peds.knock(p, vx, vz, 3); p.t = 10; this.kills = (this.kills || 0) + 1; this.toast('☠ NPC down'); }
    else if (!p.dead) { g.peds.threat(p, p.x - vx, p.z - vz, 4); if (dmg >= 30 && Math.random() < 0.5) g.peds.knock(p, vx * 0.4, vz * 0.4, 2); }
  }
  damageChar(ch, dmg, byName = '') {
    if (ch.hp <= 0) return; ch.hurtT = 0; if (ch.armor > 0) { const a = Math.min(ch.armor, dmg * 0.6); ch.armor -= a; dmg -= a; } ch.hp -= dmg; if (ch === this.g.active) { this.g.shake(0.3); this.hurtFlash = 0.4; }
    if (ch.hp <= 0) { ch.hp = 0; ch.deadT = 4; ch.state = ch.state === 'vehicle' ? ch.state : 'down'; ch.stateT = -3; this.feedMsg(`${byName || '?'} ☠ ${ch.name}`); if (this.g.net && ch === this.g.active) this.g.net.sendDeath(byName); }
  }
  respawn(ch) {
    const g = this.g; if (ch.state === 'vehicle') g.exitCar(ch); if (ch.state === 'bike') g.exitBike(ch);
    ch.hp = 100; ch.armor = 0; const [x, z] = g.spawnAt(10 + this.R() * 10, (this.R() - .5) * 10); ch.pos.x = x; ch.pos.z = z; ch.pos.y = g.world.groundAt(x, z, 50, 0.5, true) || terrainH(x, z);
    ch.state = ch.type === 'pelican' ? 'ground' : 'ground'; ch.vel.x = ch.vel.y = ch.vel.z = 0; if (ch.bike && ch.type === 'dogbike') { ch.bike.pos.x = x; ch.bike.pos.z = z; ch.bike.pos.y = ch.pos.y; ch.bike.v = 0; }
    if (ch === g.active) { this.toast('Respawned at Skanderbeg Square'); g.camRig.transitionTo(g.camera.position); }
  }
  melee(ch, dmg, range) {
    const g = this.g, [fx, fz] = ch.facing(); let n = 0;
    for (const p of g.peds.p) { if (!p.active || p.dead) continue; const dx = p.x - ch.pos.x, dz = p.z - ch.pos.z, d = Math.hypot(dx, dz);
      if (d < range && (dx * fx + dz * fz) / (d || 1) > 0.3) { this.damagePed(p, dmg, fx * 3, fz * 3); if (!p.dead && dmg < 30) g.peds.knock(p, fx * 3, fz * 3, 4); n++; } }
    if (g.net) for (const r of g.net.remotes.values()) { const dx = r.pos.x - ch.pos.x, dz = r.pos.z - ch.pos.z, d = Math.hypot(dx, dz); if (d < range + 0.3 && (dx * fx + dz * fz) / (d || 1) > 0.3) { g.net.sendHit(r.id, dmg); if (g.hitfx) { r.hpLocal = Math.max(0, (r.hp ?? 100) - dmg); g.hitfx.number(r.pos.x, r.pos.y + 2.2, r.pos.z, dmg, r.hpLocal <= 0); g.hitfx.bar(r, r.hpLocal); } n++; } }
    if (n) { g.audio.thud(); g.shake(0.2); } g.peds.scare(ch.pos.x, ch.pos.z, 10); return n;
  }
  // ---- held weapon visuals ----
  showHeld(ch) {
    const slot = this.current(ch); let m = this.held.get(ch);
    if (!slot || ch.state === 'vehicle' || ch.hp <= 0 || (ch.type === 'cat' && !(ch.aimT > 0))) { if (m) m.visible = false; return; }
    if (!m || m.userData.id !== slot.id) { if (m) this.scene.remove(m); m = makeWeaponMesh(slot.id); m.userData.id = slot.id; this.scene.add(m); this.held.set(ch, m); }
    m.visible = true; const r = ch.rig, aimYaw = ch === this.g.active && WEAPONS[slot.id].kind === 'gun' ? this.g.camRig.yaw : ch.yaw;
    if (r.handPos) { r.handPos(m.position); } else {
      const off = ch.type === 'dogbike' && ch.dogMode && ch.dogMode !== 'bike' ? [0.1, ch.dogMode === 'skate' ? 0.85 : 0.72, 0.32] : ({ cat: [0.08, 0.62, 0.22], pelican: [0, 0.75, 0.55], dogbike: [0.12, 1.15, 0.35], penguin: [0.2, 0.55, 0.2] }[ch.type] || [0.2, 1.2, 0.3]);
      const s = Math.sin(ch.yaw), c = Math.cos(ch.yaw); m.position.set(ch.pos.x + off[0] * c + off[2] * s, ch.pos.y + off[1], ch.pos.z - off[0] * s + off[2] * c);
    }
    const kind = WEAPONS[slot.id] ? WEAPONS[slot.id].kind : 'item';
    let pitch = ch === this.g.active && kind === 'gun' ? -(this.g.camRig.pitch - 0.25) : 0, yw = aimYaw;
    if (kind === 'melee' && r.skinned) { const sw = r.swing ?? -1; // hang by the side, swing from over the shoulder
      if (sw < 0) pitch = slot.id === 'knife' ? 1.0 : 1.35; else { pitch = -1.9 + sw * 3.0; yw = ch.yaw + 0.6 - sw * 1.3; } }
    else if (kind === 'gun' && !(ch.armedGun && ch.aimT > 0) && r.skinned) { pitch = 1.3; yw = ch.yaw; } // not aiming: muzzle down
    const aiming = kind === 'gun' && ch.armedGun && ch.aimT > 0;
    if (r.skinned && r.handFrame && !aiming && r.handFrame(this._hf ||= { p: new THREE.Vector3(), f: new THREE.Vector3(), s: new THREE.Vector3() })) {
      // follow the actual hand: tip toward the pinky side (melee, items) or along the fingers (lowered gun)
      const H = this._hf, z = this._v, y = this._w, x = this._h; m.position.copy(H.p);
      if (kind === 'gun') { z.copy(H.f).addScaledVector(H.s, -0.35).normalize(); y.copy(H.s); } else { z.copy(H.s).multiplyScalar(-1); y.copy(H.f); }
      y.addScaledVector(z, -y.dot(z)).normalize(); x.crossVectors(y, z); this._m4 ||= new THREE.Matrix4();
      m.quaternion.setFromRotationMatrix(this._m4.makeBasis(x, y, z)); m.scale.setScalar(1); return; }
    if (r.skinned && r.gripPos) r.gripPos(m.position);
    m.rotation.set(pitch, yw, 0, 'YXZ'); m.scale.setScalar(ch.type === 'cat' || ch.type === 'penguin' ? 0.7 : 1);
  }
  // ---- tracers ----
  addTracer(a, b) { this.tracers.push({ a: a.clone(), b: b.clone(), t: 0.06 }); if (this.tracers.length > 24) this.tracers.shift(); }
  updateTracers(dt) {
    const arr = this.tracerLines.geometry.attributes.position.array; arr.fill(0); let i = 0;
    this.tracers = this.tracers.filter((tr) => (tr.t -= dt) > 0);
    for (const tr of this.tracers) { arr.set([tr.a.x, tr.a.y, tr.a.z, tr.b.x, tr.b.y, tr.b.z], i * 6); i++; }
    this.tracerLines.geometry.attributes.position.needsUpdate = true; this.tracerLines.geometry.setDrawRange(0, i * 2);
  }
  // ---- balls ----
  throwBall(ch) {
    const mesh = makeWeaponMesh('ball'); this.scene.add(mesh); const d = this.aimDir(this._v);
    const b = { mesh, x: ch.pos.x + Math.sin(ch.yaw) * 0.6, y: ch.pos.y + 1.3, z: ch.pos.z + Math.cos(ch.yaw) * 0.6, vx: d.x * 16, vy: d.y * 16 + 3, vz: d.z * 16, life: 40 };
    this.balls.push(b); if (this.balls.length > 12) { const o = this.balls.shift(); this.scene.remove(o.mesh); }
  }
  updateBalls(dt) {
    const w = this.g.world;
    for (const b of this.balls) {
      b.life -= dt; b.vy -= 9.8 * dt; b.x += b.vx * dt; b.y += b.vy * dt; b.z += b.vz * dt;
      const p = { x: b.x, y: b.y, z: b.z }, h = w.collide(p, 0.11, 0.22, 0.05, {}, true); if (h.hit) { const vn = b.vx * h.nx + b.vz * h.nz; b.vx -= 1.7 * vn * h.nx; b.vz -= 1.7 * vn * h.nz; b.x = p.x; b.z = p.z; }
      const g = w.groundAt(b.x, b.z, b.y, 0.3, true) + 0.11; if (b.y < g) { b.y = g; if (b.vy < -1) b.vy = -b.vy * 0.6; else b.vy = 0; b.vx *= 0.985; b.vz *= 0.985; }
      for (const ch of this.g.chars) { const dx = b.x - ch.pos.x, dz = b.z - ch.pos.z, d = Math.hypot(dx, dz); if (d < 0.5 && Math.abs(b.y - ch.pos.y) < 1 && ch.speedH > 0.5) { // kick
        b.vx = ch.vel.x * 1.8 + dx / (d || 1) * 2; b.vz = ch.vel.z * 1.8 + dz / (d || 1) * 2; b.vy = 2.5; } }
      b.mesh.position.set(b.x, b.y, b.z); b.mesh.rotation.x += Math.hypot(b.vx, b.vz) * dt * 5;
    }
  }
  // ---- HUD messages ----
  toast(t) { this.lastToast = t; this.toastT = 2.2; }
  feedMsg(t) { this.feed.push({ t, life: 6 }); if (this.feed.length > 5) this.feed.shift(); }
}
