// ============================================================================
// 09 CAMERA, HUD, MAPS, AUDIO
// Camera: orbit pivot + exponential damping + spring-arm occlusion (camera-systems
// skill); switch transitions do a GTA-style lift-and-drop across the city.
// ============================================================================
const CAM_CFG = {
  male: { dist: 4.3, pivot: 1.55, lag: 14, auto: false, fov: 62 },
  female: { dist: 4.3, pivot: 1.5, lag: 14, auto: false, fov: 62 },
  cat: { dist: 2.0, pivot: 0.42, lag: 16, auto: false, fov: 66 },
  pelicanGround: { dist: 3.0, pivot: 0.8, lag: 12, auto: false, fov: 62 },
  pelicanAir: { dist: 7.5, pivot: 0.7, lag: 5, auto: true, fov: 68 },
  dogbike: { dist: 4.0, pivot: 1.25, lag: 8, auto: true, fov: 64 },
  penguin: { dist: 2.8, pivot: 0.6, lag: 14, auto: false, fov: 64 },
  dog: { dist: 3.0, pivot: 0.75, lag: 15, auto: false, fov: 64 },
  skate: { dist: 3.4, pivot: 0.9, lag: 10, auto: true, fov: 64 },
  bike: { dist: 4.6, pivot: 1.55, lag: 8, auto: true, fov: 64 },
  car: { dist: 7.6, pivot: 1.7, lag: 6, auto: true, fov: 64 },
};
class CameraRig {
  constructor(cam, world) {
    this.cam = cam; this.world = world; this.yaw = Math.PI * 0.75; this.pitch = 0.32; this.manualT = 99; this.zoom = 1;
    this.pivot = new THREE.Vector3(); this.pos = new THREE.Vector3(); this.armFrac = 1; this.shakeA = 0; this.trans = null; this.inited = false;
    this._v = new THREE.Vector3(); this._w = new THREE.Vector3();
  }
  cfgFor(ch) {
    if (ch.state === 'vehicle') return CAM_CFG.car; if (ch.state === 'bike') return CAM_CFG.bike;
    if (ch.type === 'dogbike' && ch.dogMode && ch.dogMode !== 'bike') return ch.dogMode === 'skate' ? CAM_CFG.skate : CAM_CFG.dog;
    if (ch.type === 'pelican') return ch.state === 'air' ? CAM_CFG.pelicanAir : CAM_CFG.pelicanGround;
    return CAM_CFG[ch.type];
  }
  targetInfo(ch) {
    let x = ch.pos.x, y = ch.pos.y, z = ch.pos.z, heading = ch.yaw, speed = ch.speedH;
    if (ch.state === 'vehicle') { const c = ch.vehicle; x = c.x; y = c.y; z = c.z; heading = c.yaw; speed = Math.hypot(c.vx, c.vz); }
    else if (ch.state === 'bike') { const b = ch.bike; x = b.pos.x; y = b.pos.y; z = b.pos.z; heading = b.yaw; speed = Math.abs(b.v); }
    else if (ch.type === 'dogbike' && (!ch.dogMode || ch.dogMode === 'bike')) { heading = ch.bike.yaw; speed = Math.abs(ch.bike.v); }
    else if (ch.type === 'dogbike' && ch.dogMode === 'skate') { heading = ch.skate.yaw; speed = Math.abs(ch.skate.v); }
    else if (ch.type === 'pelican' && ch.state === 'air') speed = ch.fly.speed;
    return { x, y, z, heading, speed };
  }
  transitionTo(fromPos) { this.trans = { t: 0, from: fromPos.clone(), dur: 0 }; }
  shake(a) { this.shakeA = Math.max(this.shakeA, a); }
  update(dt, ch, input) {
    const cfg = this.cfgFor(ch), T = this.targetInfo(ch);
    // input
    const [lx, ly] = input.look(); const mdx = input.mdx + lx * 900 * dt, mdy = input.mdy + ly * 600 * dt;
    if (Math.abs(mdx) + Math.abs(mdy) > 0.5) this.manualT = 0; else this.manualT += dt;
    this.yaw -= mdx * 0.0026; this.pitch = clamp(this.pitch + mdy * 0.0022, -0.4, 1.3);
    if (input.wheel) this.zoom = clamp(this.zoom * (input.wheel > 0 ? 1.12 : 0.89), 0.45, 3.2);
    // vehicles: rigid chase camera — sits behind the car and turns with it; only the player's own look input offsets it
    const vk = ch.state === 'vehicle' ? ch.vehicle : ch.state === 'bike' ? ch.bike : (ch.type === 'dogbike' && ch.dogMode !== 'foot') ? (ch.dogMode === 'skate' ? ch.skate : ch.bike) : null;
    if (vk) {
      const vyaw = vk.yaw;
      if (this.vehKey !== vk) { this.vehKey = vk; this.vOff = 0; this.vSnap = 0; this.pitch = 0.2; }
      this.vOff = wrapAngle(this.vOff - mdx * 0.0026); // look around with mouse / arrows / touch; it stays where you leave it
      this.vSnap = Math.min(1, (this.vSnap || 0) + dt * 2.5);
      this.yaw = dampAngle(this.yaw, vyaw + this.vOff, 4 + this.vSnap * 14, dt);
    } else { this.vehKey = null; }
    if (!vk && cfg.auto && this.manualT > 1.2 && T.speed > 1.5) {
      this.yaw = dampAngle(this.yaw, T.heading, 2.2, dt);
      const pt = ch.type === 'pelican' && ch.state === 'air' ? clamp(0.18 - ch.fly.pitch * 0.6, -0.2, 0.9) : 0.22;
      this.pitch = damp(this.pitch, pt, 1.5, dt);
    }
    // pivot
    const px = T.x, py = T.y + cfg.pivot, pz = T.z;
    if (!this.inited) { this.pivot.set(px, py, pz); this.inited = true; }
    this.pivot.x = damp(this.pivot.x, px, cfg.lag, dt); this.pivot.y = damp(this.pivot.y, py, cfg.lag * 0.8, dt); this.pivot.z = damp(this.pivot.z, pz, cfg.lag, dt);
    const dist = (cfg.dist + (ch.state === 'vehicle' ? T.speed * 0.05 : 0)) * this.zoom;
    const fx = Math.sin(this.yaw), fz = Math.cos(this.yaw), cp = Math.cos(this.pitch), sp = Math.sin(this.pitch);
    const dx = this.pivot.x - fx * dist * cp, dy = this.pivot.y + dist * sp, dz = this.pivot.z - fz * dist * cp;
    // spring arm
    const frac = this.world.rayFraction(this.pivot.x, this.pivot.y, this.pivot.z, dx, dy, dz, 0.5);
    this.armFrac = frac < this.armFrac ? frac : damp(this.armFrac, frac, 3, dt);
    const af = Math.max(0.12, this.armFrac - 0.05);
    let cx = this.pivot.x + (dx - this.pivot.x) * af, cy = this.pivot.y + (dy - this.pivot.y) * af, cz = this.pivot.z + (dz - this.pivot.z) * af;
    cy = Math.max(cy, terrainH(cx, cz) + 0.25);
    this.pos.set(cx, cy, cz);
    // switch transition: lift across the skyline then drop in
    if (this.trans) {
      const tr = this.trans; if (!tr.dur) { const d = tr.from.distanceTo(this.pos); tr.dur = d > 80 ? clamp(0.8 + d / 900, 1.0, 2.4) : 0.45; tr.lift = d > 80 ? Math.min(320, 40 + d * 0.35) : 0; }
      tr.t += dt / tr.dur; const e = tr.t >= 1 ? 1 : tr.t < 0.5 ? 4 * tr.t ** 3 : 1 - Math.pow(-2 * tr.t + 2, 3) / 2;
      this.pos.lerpVectors(tr.from, this.pos, e); this.pos.y += Math.sin(Math.PI * e) * tr.lift;
      if (tr.t >= 1) this.trans = null;
    }
    // shake
    this.shakeA = Math.max(0, this.shakeA - dt * 2.5);
    const s = this.shakeA * this.shakeA * 0.35;
    this.cam.position.set(this.pos.x + (Math.random() - .5) * s, this.pos.y + (Math.random() - .5) * s, this.pos.z + (Math.random() - .5) * s);
    this._v.set(this.pivot.x, this.pivot.y, this.pivot.z);
    if (this.trans) { this._w.copy(this._v); this.cam.lookAt(this._w); } else this.cam.lookAt(this._v);
    const fov = cfg.fov + clamp((T.speed - 6) * 0.45, 0, 16);
    if (Math.abs(this.cam.fov - fov) > 0.05) { this.cam.fov = damp(this.cam.fov, fov, 3, dt); this.cam.updateProjectionMatrix(); }
  }
}

// ---------------- HUD ----------------
const CHAR_ICONS = { male: '🧔', female: '👩', cat: '🐈', pelican: '🐦', dogbike: '🐕', penguin: '🐧' };
class HUD {
  constructor(game) {
    this.g = game; this.t = 0; this.el = {}; for (const id of ['h-district', 'h-street', 'h-clock', 'h-geo', 'h-speed', 'h-mode', 'h-extra', 'hint', 'perf', 'chars']) this.el[id] = $(id);
    this.mm = $('minimap').getContext('2d'); this.big = $('bigmap-c'); this.bigOpen = false;
    this.el.chars.innerHTML = game.chars.map((c, i) => `<div class="slot" id="slot${i}"><div class="ico">${CHAR_ICONS[c.type]}</div><div class="nm">${c.name}</div><div class="k">${i + 1}</div></div>`).join('');
    this.big.addEventListener('click', (e) => this.onBigClick(e));
    $('bm-close').addEventListener('click', () => this.openBig(false));
    $('minimap-wrap').addEventListener('click', (e) => { e.stopPropagation(); this.openBig(true); });
    $('minimap-wrap').addEventListener('touchend', (e) => { e.preventDefault(); e.stopPropagation(); this.openBig(true); }, { passive: false });
    $('minimap-wrap').addEventListener('touchstart', (e) => e.stopPropagation(), { passive: true });
    $('bm-list').addEventListener('click', (e) => { const it = e.target.closest('.bm-item'); if (it) this.travelTo(+it.dataset.i); });
  }
  setActive(i) { this.g.chars.forEach((c, k) => $('slot' + k).classList.toggle('on', k === i)); const el = this.el.chars; el.classList.add('show'); clearTimeout(this._chT); this._chT = setTimeout(() => el.classList.remove('show'), 2600); }
  update(dt) {
    if (this.g.combat.hurtFlash > 0) this.g.combat.hurtFlash -= dt; $('hurt').style.opacity = Math.max(0, this.g.combat.hurtFlash || 0) * 2 + (this.g.active.hp < 30 && this.g.active.hp > 0 ? 0.35 : 0);
    this.t -= dt; this.drawMinimap(); if (this.bigOpen) this.drawBig(); if (this.g.combat.toastT > 0) this.g.combat.toastT -= dt;
    if (this.t > 0) return; this.t = 0.12;
    const g = this.g, ch = g.active, T = g.camRig.targetInfo(ch), w = g.world;
    this.el['h-district'].textContent = w.districtAt(T.x, T.z);
    const lm = w.nearestLandmark(T.x, T.z, 140);
    this.el['h-street'].textContent = (w.streetAt(T.x, T.z) || 'Rrugë pa emër') + (lm ? ` · near ${lm.name}` : '');
    this.el['h-clock'].textContent = `${g.env.clockText()} · ${g.env.weatherName}${g.env.timeLapse ? ' · ⏩' : ''}${g.paused ? ' · PAUSED' : ''}`;
    const ll = GEO.unproject(T.x, T.z);
    this.el['h-geo'].textContent = `${ll.lat.toFixed(5)}°N ${ll.lon.toFixed(5)}°E · ${Math.round(GEO.alt0 + T.y)} m`;
    this.el['h-speed'].textContent = Math.round(T.speed * 3.6);
    let mode = 'on foot', extra = '';
    if (ch.state === 'vehicle') { mode = 'driving'; extra = `Car ${Math.round(ch.vehicle.health)}%` + (ch.vehicle.health <= 0 ? ' · WRECKED (E to exit)' : ''); }
    else if (ch.state === 'bike') mode = 'cycling';
    else if (ch.type === 'dogbike') { mode = ch.dogMode === 'skate' ? 'skateboard 🛹' : ch.dogMode === 'foot' ? 'në këmbë' : 'pedalon 🚲'; if (ch.bike.crashT > 0) extra = 'Woof! Wipe-out'; }
    else if (ch.type === 'pelican') { mode = ch.state === 'air' ? 'flying' : 'waddling'; extra = ch.state === 'air' ? `Alt ${Math.round(ch.pos.y - w.groundAt(ch.pos.x, ch.pos.z, ch.pos.y, 0.6, true))} m AGL` : (IS_TOUCH ? 'Tap TAKE OFF' : 'Space to take off'); }
    else if (ch.type === 'cat') { mode = ch.stealth ? 'stealth' : 'prowling'; if (ch.charge > 0) extra = `Leap ${Math.round(ch.charge / 0.6 * 100)}%`; }
    else if (ch.state === 'climb') mode = 'climbing';
    if (ch.type === 'penguin') mode = ch.state === 'slide' ? 'belly-sliding' : 'waddling';
    if (ch.jet && ch.jet.on) extra = `🚀 Jetpack ${Math.round(ch.jet.fuel * 100)}%`;
    if (g.artifacts) { const [af, at] = g.artifacts.count(); extra += (extra ? ' · ' : '') + `🏺 ${af}/${at}`; }
    if (g.net) extra += (extra ? ' · ' : '') + `🌐 ${g.net.status === 'online' ? g.net.remotes.size + 1 + ' online' : g.net.status}`;
    this.el['h-mode'].textContent = 'km/h · ' + mode; this.el['h-extra'].textContent = extra;
    const cb = g.combat, slot = cb.current(ch), def = slot ? WEAPONS[slot.id] : null;
    document.body.classList.toggle('veh', ch.state === 'vehicle' || ch.state === 'bike' || (ch.type === 'dogbike' && ch.dogMode !== 'foot') || (ch.type === 'pelican' && ch.state === 'air'));
    document.body.classList.toggle('armor', (ch.armor || 0) > 0);
    $('w-hp').firstChild.style.width = Math.max(0, ch.hp) + '%'; $('w-hpn').textContent = Math.ceil(Math.max(0, ch.hp)); $('w-ar').firstChild.style.width = (ch.armor || 0) + '%'; $('w-arn').textContent = Math.round(ch.armor || 0);
    $('w-slots').innerHTML = ch.inv.map((s, i) => `<span class="${i === ch.cur ? 'on' : ''}">${WEAPONS[s.id].icon}</span>`).join('');
    $('w-name').textContent = ch.hp <= 0 ? '☠ Respawning…' : def ? `${def.icon} ${def.name}` : (ch.type === 'cat' && ch.inv.length ? '🔒 In the locker (X)' : '👊 Unarmed');
    $('w-sub').textContent = def && def.kind === 'gun' ? (ch.reloadT > 0 ? 'Reloading…' : `${slot.ammo} / ${def.mag}`) : ch.inv.length ? `${ch.inv.length} armë · L dollapi · X tjetra · G lësho` : 'Kalo sipër armëve që shkëlqejnë për t\'i marrë';
    $('crosshair').style.display = def && def.kind === 'gun' && !IS_TOUCH ? 'block' : 'none';
    if (cb.toastT > 0) { $('toast').style.display = 'block'; $('toast').textContent = cb.lastToast; } else $('toast').style.display = 'none';
    cb.feed = cb.feed.filter((f) => (f.life -= 0.12) > 0); $('feed').innerHTML = cb.feed.map((f) => `<div>${f.t.replace(/[<>&]/g, '')}</div>`).join('');
    // context hint
    let hint = ch.hint || '';
    if (!hint && (ch.type === 'male' || ch.type === 'female') && ch.state !== 'vehicle' && ch.state !== 'bike') {
      const car = g.cars.nearest(ch.pos.x, ch.pos.z, 3.5), bk = g.racks.nearest(ch.pos.x, ch.pos.z, 2.5), mo = g.motos.nearest(ch.pos.x, ch.pos.z, 2.6);
      if (mo) hint = 'E — ride motorbike'; else if (car) hint = `E — ${car.mode === 'traffic' ? 'carjack' : 'get in'} car`; else if (bk) hint = 'E — ride bicycle';
    } else if (!hint && ch.state === 'vehicle' && Math.abs(ch.vehicle.speed) > 4) hint = '';
    this.el.hint.style.display = hint ? 'block' : 'none'; this.el.hint.textContent = hint;
    const r = g.renderer.info.render, [ga, gb] = g.animals.counts(), act = g.cars.active();
    if (document.body.classList.contains('dbg')) this.el.perf.innerHTML = `${g.fps.toFixed(0)} fps · ${r.calls} draws · ${(r.triangles / 1e6).toFixed(2)}M tris<br>peds ${g.peds.activeCount()} · cars ${act.length} (${act.filter((c) => c.mode === 'traffic').length} moving) · animals ${ga} · birds ${gb}<br>world ${w.data.source} · ${w.buildingCount || 0} bldgs · ${w.edges.length} road edges`;
  }
  drawMinimap() {
    const g = this.g, w = g.world, c = this.mm, T = g.camRig.targetInfo(g.active), k = w.mapScale;
    const zoom = (g.active.state === 'vehicle' || (g.active.type === 'pelican' && g.active.state === 'air')) ? 2.0 : 3.2;
    c.save(); c.clearRect(0, 0, 200, 200); c.beginPath(); c.arc(100, 100, 100, 0, TAU); c.clip(); c.fillStyle = '#10161a'; c.fillRect(0, 0, 200, 200);
    c.translate(100, 100); c.rotate(Math.PI + g.camRig.yaw); c.scale(zoom, zoom);
    const X = (T.x + WORLD_HALF) * k, Z = (T.z + WORLD_HALF) * k;
    c.drawImage(w.mapCanvas, -X, -Z);
    // other characters & landmarks
    const dot = (x, z, col, r) => { c.fillStyle = col; c.beginPath(); c.arc((x + WORLD_HALF) * k - X, (z + WORLD_HALF) * k - Z, r / zoom, 0, TAU); c.fill(); };
    for (const l of w.data.landmarks) dot(l.x, l.z, '#ff7a59', 3.2);
    if (g.artifacts) for (const a of g.artifacts.list) if (!a.found && Math.abs(a.x - T.x) + Math.abs(a.z - T.z) < 260) dot(a.x, a.z, '#ffd36b', 3);
    if (g.minigames.mode === 'race' && g.minigames.route[g.minigames.idx]) { const p = g.minigames.route[g.minigames.idx]; dot(p.x, p.z, '#4cc9f0', 6); }
    if (g.circuit) { dot(g.circuit.portal.x, g.circuit.portal.z, '#e63946', 4.5); }
    g.chars.forEach((ch) => { if (ch !== g.active) { const t = g.camRig.targetInfo(ch); dot(t.x, t.z, '#4cc9f0', 4); } });
    c.save(); c.rotate(Math.atan2(Math.cos(T.heading), Math.sin(T.heading))); c.fillStyle = '#ffcf4a'; c.beginPath(); c.moveTo(7 / zoom, 0); c.lineTo(-5 / zoom, 4.5 / zoom); c.lineTo(-5 / zoom, -4.5 / zoom); c.closePath(); c.fill(); c.restore();
    c.restore();
    // north marker
    const a = Math.PI + g.camRig.yaw, nx = 100 + (0 * Math.cos(a) - -88 * Math.sin(a)), ny = 100 + (0 * Math.sin(a) + -88 * Math.cos(a));
    c.fillStyle = '#fff'; c.font = 'bold 12px system-ui'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText('N', nx, ny);
  }
  // ---- fast travel: named destinations, numbered pins, safe arrival spots ----
  destinations() {
    if (this._dest) return this._dest;
    const g = this.g, w = g.world, L = {}; for (const l of w.data.landmarks || []) L[l.id] = l;
    const AL = { skanderbeg: ['Sheshi Skënderbeu', 'Qendra'], stadium: ['Stadiumi Fadil Vokrri', 'Futboll · Pallati i Rinisë afër'], palace: ['Pallati i Rinisë dhe Sporteve', 'Qendra'], newborn: ['Monumenti NEWBORN', 'Qendra'],
      grandhotel: ['Grand Hotel Prishtina', 'Bulevardi Nëna Terezë'], library: ['Biblioteka Kombëtare', 'Kampusi Universitar'], cathedral: ['Katedralja Nënë Tereza', 'Kampusi Universitar'], government: ['Ndërtesa e Qeverisë', 'Qendra'],
      clinton: ['Statuja Bill Clinton', 'Bulevardi Bill Klinton'], mosque: ['Çarshia · Xhamia e Çarshisë', 'Qyteti i vjetër'], clock: ['Sahatkulla', 'Çarshia'], germia: ['Parku i Gërmisë', 'Natyrë · kodra'] };
    const out = [];
    const add = (name, sub, x, z, exact) => out.push({ name, sub, x, z, exact });
    for (const id of ['skanderbeg', 'stadium', 'mosque', 'newborn', 'palace', 'grandhotel', 'library', 'cathedral', 'clock', 'clinton', 'government', 'germia']) if (L[id]) add(AL[id][0], AL[id][1], L[id].x, L[id].z);
    if (g.aab) add('Kolegji AAB', 'Kampusi · hyr brenda!', g.aab.entrance.x, g.aab.entrance.z, true);
    if (g.circuit && g.circuit.portal) add('Pista Grand Prix 🏁', 'Gara me 5 lojtarë', g.circuit.portal.x + 4, g.circuit.portal.z + 4, true);
    for (const it of g.interiors || []) { const n = { cafe: ['Kafe Sheshi ☕', 'Brendësi'], armory: ['Armëtaria 🔫', 'Armë falas'], gallery: ['Galeria 🖼️', 'Ekspozitë'] }[it.def.kind]; if (n) { const c = Math.cos(it.group.rotation.y), s = Math.sin(it.group.rotation.y); add(n[0], n[1], it.x + s * 9, it.z + c * 9, true); } }
    const sp = (w.data.specials || []); const pet = sp.find((s) => s.kind === 'petrol'), ch = sp.find((s) => s.kind === 'church');
    if (pet) add('Pompë benzine ⛽', 'Rruga kryesore', pet.x, pet.z); if (ch) add('Kisha', 'Lagje', ch.x, ch.z);
    // arrival spot: nearest open ground (not inside / on top of a building)
    for (const d of out) { if (d.exact) continue; let found = false;
      for (let r = 6; r < 160 && !found; r += 5) for (let k = 0; k < 16 && !found; k++) { const a = k / 16 * TAU, x = d.x + Math.cos(a) * r, z = d.z + Math.sin(a) * r;
        if (Math.abs(w.groundAt(x, z, 1e4, 0) - terrainH(x, z)) < 0.4 && !w.solidAt(x, z)) { d.x = x; d.z = z; found = true; } } }
    this._dest = out; return out;
  }
  openBig(open) {
    this.bigOpen = open; $('bigmap').style.display = open ? 'flex' : 'none';
    if (open) { if (document.exitPointerLock) document.exitPointerLock(); const D = this.destinations();
      $('bm-list').innerHTML = D.map((d, i) => `<div class="bm-item" data-i="${i}"><span class="n">${i + 1}</span><span>${d.name}<small>${d.sub}</small></span></div>`).join('');
      requestAnimationFrame(() => this.drawBig()); }
  }
  bigView() { // square region covering every destination (plus the player) with a margin
    const D = this.destinations(), T = this.g.camRig.targetInfo(this.g.active); let x0 = T.x, x1 = T.x, z0 = T.z, z1 = T.z;
    for (const d of D) { x0 = Math.min(x0, d.x); x1 = Math.max(x1, d.x); z0 = Math.min(z0, d.z); z1 = Math.max(z1, d.z); }
    const size = Math.max(x1 - x0, z1 - z0) + 500, cx = (x0 + x1) / 2, cz = (z0 + z1) / 2; return { x0: cx - size / 2, z0: cz - size / 2, size };
  }
  drawBig() {
    const w = this.g.world, box = $('bm-mapbox'), S = Math.max(200, Math.floor(Math.min(box.clientWidth, box.clientHeight)));
    const dpr = Math.min(2, devicePixelRatio || 1); if (this.big.width !== S * dpr) { this.big.width = this.big.height = S * dpr; this.big.style.width = this.big.style.height = S + 'px'; }
    const c = this.big.getContext('2d'); c.setTransform(dpr, 0, 0, dpr, 0, 0); const V = this.view = this.bigView(), k = w.mapScale;
    c.fillStyle = '#10161a'; c.fillRect(0, 0, S, S);
    c.drawImage(w.mapCanvas, (V.x0 + WORLD_HALF) * k, (V.z0 + WORLD_HALF) * k, V.size * k, V.size * k, 0, 0, S, S);
    const P = (x, z) => [(x - V.x0) / V.size * S, (z - V.z0) / V.size * S];
    c.textAlign = 'center'; c.font = '600 10px system-ui';
    for (const d of w.data.districts) { const [x, y] = P(d.x, d.z); c.fillStyle = 'rgba(255,255,255,.35)'; c.fillText(d.name.toUpperCase(), x, y); }
    const boxes = [], D = this.destinations();
    D.forEach((d, i) => { const [x, y] = P(d.x, d.z); c.fillStyle = '#ffcf4a'; c.strokeStyle = '#111'; c.lineWidth = 2; c.beginPath(); c.arc(x, y, 10, 0, TAU); c.fill(); c.stroke();
      c.fillStyle = '#111'; c.font = 'bold 11px system-ui'; c.textAlign = 'center'; c.fillText(String(i + 1), x, y + 4); d.px = x; d.py = y; });
    c.font = '600 12px system-ui'; c.textAlign = 'left';
    D.forEach((d) => { const tw = c.measureText(d.name).width, bx = d.px + 13, by = d.py - 8, r = [bx, by, tw + 8, 17];
      if (boxes.some((b) => r[0] < b[0] + b[2] && r[0] + r[2] > b[0] && r[1] < b[1] + b[3] && r[1] + r[3] > b[1]) || bx + tw > S) return; boxes.push(r);
      c.fillStyle = 'rgba(0,0,0,.6)'; c.fillRect(r[0], r[1], r[2], r[3]); c.fillStyle = '#fff'; c.fillText(d.name, bx + 4, d.py + 5); });
    this.g.chars.forEach((ch) => { const t = this.g.camRig.targetInfo(ch); const [x, y] = P(t.x, t.z); c.fillStyle = ch === this.g.active ? '#4cff8a' : '#4cc9f0'; c.beginPath(); c.arc(x, y, ch === this.g.active ? 7 : 5, 0, TAU); c.fill();
      if (ch === this.g.active) { c.fillStyle = '#fff'; c.font = 'bold 12px system-ui'; c.textAlign = 'center'; c.fillText('TI', x, y - 11); } });
  }
  travelTo(i) { const d = this.destinations()[i]; if (!d) return; this.g.teleport(d.x, d.z); this.openBig(false); this.g.combat && this.g.combat.toast('📍 ' + d.name); }
  onBigClick(e) {
    const r = this.big.getBoundingClientRect(), V = this.view; if (!V) return; const mx = e.clientX - r.left, my = e.clientY - r.top, S = r.width;
    const D = this.destinations(); let best = -1, bd = 18; D.forEach((d, i) => { const dd = Math.hypot(d.px - mx, d.py - my); if (dd < bd) { bd = dd; best = i; } });
    if (best >= 0) { this.travelTo(best); return; }
    this.g.teleport(V.x0 + mx / S * V.size, V.z0 + my / S * V.size); this.openBig(false);
  }
}

// ---------------- procedural WebAudio ----------------
class AudioFX {
  constructor() { this.ctx = null; }
  init() {
    if (this.ctx) return; const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return;
    const a = this.ctx = new AC(); this.master = a.createGain(); this.master.gain.value = 0.5; this.master.connect(a.destination);
    const nb = a.createBuffer(1, a.sampleRate * 2, a.sampleRate), d = nb.getChannelData(0); let last = 0;
    for (let i = 0; i < d.length; i++) { const wn = Math.random() * 2 - 1; last = (last + 0.02 * wn) / 1.02; d[i] = last * 3.5; }
    this.noise = nb;
    const loop = (filterType, freq, q) => { const s = a.createBufferSource(); s.buffer = nb; s.loop = true; const f = a.createBiquadFilter(); f.type = filterType; f.frequency.value = freq; f.Q.value = q;
      const g = a.createGain(); g.gain.value = 0; s.connect(f); f.connect(g); g.connect(this.master); s.start(); return { g, f }; };
    this.wind = loop('bandpass', 600, 0.6); this.city = loop('lowpass', 400, 0.3); this.rain = loop('highpass', 2500, 0.2);
    const o = a.createOscillator(); o.type = 'sawtooth'; const f = a.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 500; const g = a.createGain(); g.gain.value = 0;
    o.connect(f); f.connect(g); g.connect(this.master); o.start(); this.engine = { o, g, f };
  }
  tone(freq, dur, type = 'square', vol = 0.15, slide = 0) {
    if (!this.ctx) return; const a = this.ctx, o = a.createOscillator(), g = a.createGain(); o.type = type; o.frequency.value = freq;
    if (slide) o.frequency.linearRampToValueAtTime(freq + slide, a.currentTime + dur);
    g.gain.setValueAtTime(vol, a.currentTime); g.gain.exponentialRampToValueAtTime(0.001, a.currentTime + dur); o.connect(g); g.connect(this.master); o.start(); o.stop(a.currentTime + dur + 0.02);
  }
  burst(dur, freq, vol = 0.4) { if (!this.ctx) return; const a = this.ctx, s = a.createBufferSource(); s.buffer = this.noise; const f = a.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = freq;
    const g = a.createGain(); g.gain.setValueAtTime(vol, a.currentTime); g.gain.exponentialRampToValueAtTime(0.001, a.currentTime + dur); s.connect(f); f.connect(g); g.connect(this.master); s.start(); s.stop(a.currentTime + dur); }
  blip(f, d) { this.tone(f, d, 'triangle', 0.08); }
  thud() { this.burst(0.25, 300, 0.5); }
  crash(s) { this.burst(0.5, 1200, 0.4 + s * 0.5); }
  horn(d = 0.5) { this.tone(392, d, 'square', 0.12); this.tone(494, d, 'square', 0.08); }
  bell() { this.tone(1800, 0.25, 'sine', 0.15); setTimeout(() => this.tone(1800, 0.3, 'sine', 0.12), 120); }
  gun(v = 1) { if (!this.ctx) return; this.burst(0.18, 2600, 0.55 * v); this.tone(110, 0.12, 'square', 0.2 * v, -60); }
  bark() { this.tone(480, 0.09, 'sawtooth', 0.14, -200); }
  flap() { this.burst(0.12, 700, 0.18); }
  flutter() { for (let i = 0; i < 4; i++) setTimeout(() => this.burst(0.08, 1400, 0.12), i * 60); }
  update(game) {
    if (!this.ctx) return; const a = this.ctx.currentTime, ch = game.active, T = game.camRig.targetInfo(ch);
    const moto = ch.state === 'bike' && ch.bike && ch.bike.motor, inCar = ch.state === 'vehicle' || moto, sp = T.speed, vs = ch.state === 'vehicle' ? Math.abs(ch.vehicle.speed) : moto ? Math.abs(ch.bike.v) : 0;
    this.engine.g.gain.setTargetAtTime(inCar ? 0.06 + Math.min(0.06, sp * 0.002) : 0, a, 0.1);
    this.engine.o.frequency.setTargetAtTime(38 + (inCar ? vs % 14 * (moto ? 9 : 6) + vs * (moto ? 2.2 : 1.5) : 0), a, 0.08);
    this.wind.g.gain.setTargetAtTime(Math.min(0.5, sp * sp * 0.0006) * (ch.type === 'pelican' || inCar ? 1 : 0.5), a, 0.2);
    this.city.g.gain.setTargetAtTime(0.06 + (1 - game.env.night) * 0.05, a, 0.5);
    this.rain.g.gain.setTargetAtTime(game.env.w.rain * 0.12, a, 0.5);
  }
}
