// ============================================================================
// 10 MAIN — game state, character switching, vehicle entry/exit, loop, boot.
// ============================================================================
class Game {
  constructor(quality, data) {
    this.quality = quality; this.data = data; this.paused = false; this.fps = 60; this.time = 0;
    const canvas = $('game');
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' }); // AA happens in the post chain (MSAA target / FXAA)
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, quality === 'high' ? 2 : quality === 'med' ? 1.5 : 1));
    this.renderer.setSize(innerWidth, innerHeight);
    this.renderer.outputColorSpace = THREE.SRGBColorSpace; this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.shadowMap.enabled = quality !== 'low'; this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(62, innerWidth / innerHeight, 0.2, 12000);
    addEventListener('resize', () => { this.camera.aspect = innerWidth / innerHeight; this.camera.updateProjectionMatrix(); this.renderer.setSize(innerWidth, innerHeight); });
    this.audio = new AudioFX();
  }
  async build(gkey) {
    await Models.load((t) => setStatus(t));
    this.world = new World(this.scene); this.world.game = this; this.staticRigs = []; this.pendingPickups = [];
    this.spawnAt = (s, o) => [-0.67 * s + 0.74 * o, 0.74 * s + 0.67 * o];
    await this.world.build(this.data, this.quality, (t) => setStatus(t), !!gkey, () => { this.interiors = buildInteriors(this.world, this); try { this.aab = buildAAB(this.world, this); } catch (e) { console.warn('AAB', e); } });
    if (gkey) {
      const pt = new PhotorealTiles(this, gkey);
      try { this.photo = pt; await pt.init((t) => setStatus(t)); this.world.setPhotoreal(pt);
        this.camera.far = 20000; this.camera.updateProjectionMatrix(); }
      catch (err) {
        console.error(err); this.photo = null; setTerrainFn(terrainAnalytic);
        if (pt.holder) this.scene.remove(pt.holder); try { pt.tiles && pt.tiles.dispose(); } catch (e) { /* ignore */ }
        setStatus('Google Earth 3D unavailable: ' + err.message + ' — building the offline city instead…');
        this.photoError = err.message; this.world.dispose(); this.world = new World(this.scene); this.world.game = this;
        this.staticRigs = []; this.pendingPickups = []; await this.world.build(this.data, this.quality, () => {}, false, () => { this.interiors = buildInteriors(this.world, this); try { this.aab = buildAAB(this.world, this); } catch (e) { console.warn('AAB', e); } });
      }
    }
    if (!this.world.photo) { setStatus('Surfacing streets (PBR asphalt, pavers, ground)…'); await new Promise((r) => setTimeout(r, 0)); try { upgradeWorldSurfaces(this.world, this.renderer, this.quality); } catch (e) { console.warn('surfaces', e); } }
    setStatus('Spawning city life…'); await new Promise((r) => setTimeout(r, 0));
    try { this.junctions = new Intersections(this.world, this.quality); } catch (e) { console.warn('junctions', e); }
    this.env = new Environment(this.scene, this.renderer, this.quality);
    try { this.post = new PostFX(this.renderer, this.scene, this.camera, this.quality); } catch (e) { console.warn('postfx off', e); this.post = null; }
    this.cars = new CarSystem(this.scene, this.world, this.quality);
    this.racks = new BikeRacks(this.scene, this.world);
    this.peds = new Pedestrians(this.scene, this.world, this.quality);
    this.animals = new Animals(this.scene, this.world, this.quality);
    // five playable characters around Skanderbeg Square (boulevard axis ≈ (-0.67, 0.74))
    const ax = -0.67, az = 0.74, px = 0.74, pz = 0.67, at = (s, o) => [ax * s + px * o, az * s + pz * o];
    const yaw0 = Math.atan2(-ax, -az);
    const mk = (id, name, type, rig, s, o) => { const [x, z] = at(s, o); const c = new Character(id, name, type, rig, x, z, yaw0); this.scene.add(rig.root); return c; };
    this.chars = [
      mk(0, 'Yll', 'male', makeSkinnedHuman('male') || makeHuman({ skin: '#e0ac69', shirt: '#1f4e8c', pants: '#2d2d2d', hair: '#2b1d14' }), 12, 3),
      mk(1, 'Kodak', 'female', makeSkinnedHuman('female') || makeHuman({ skin: '#f1c27d', shirt: '#c0392b', pants: '#1f2a44', hair: '#5a3825', female: true }), 12, -3),
      mk(2, 'Stitch', 'cat', makeCat(), 15, 0.5),
      mk(3, 'Blerjon', 'pelican', makeSkinnedBird() || makePelican(), 18, 4.5),
      mk(4, 'Maxi', 'dogbike', makeDogOnBike(), 20, -4),
      mk(5, 'Pingo', 'penguin', makePenguin(), 16, -2.5),
    ];
    for (const c of this.chars) c.pos.y = this.world.groundAt(c.pos.x, c.pos.z, c.pos.y + 1, 0.55, true);
    { const [hx, hz] = at(26, 6); this.heroCar = this.cars.addHero(makeHeroCarVisual(), hx, hz, yaw0 + 0.5); }
    this.peds.initSkinned(this.scene, IS_TOUCH ? 6 : this.quality === 'high' ? 24 : 16);
    this.combat = new Combat(this); for (const [id, x, z] of this.pendingPickups) this.combat.addPickup(id, x, z);
    this.motos = new MotoFleet(this); this.minigames = new Minigames(this);
    this.grass = this.photo ? null : new Grass(this); this.clouds = new Clouds(this.scene);
    this.hitfx = new HitFX(this.scene); this.artifacts = new Artifacts(this); this.circuit = new Circuit(this); this.guide = new GuideArrow(this.scene); this.sky2 = new SkyExtras(this);
    const rex = this.chars[4]; rex.bike = new Bike(rex.rig.bike, rex.pos.x, rex.pos.z, yaw0); rex.bike.rider = rex; rex.bike.pos.y = rex.pos.y; DogModes.init(this, rex);
    this.racks.slots[0].x = at(8, -5)[0]; this.racks.slots[0].z = at(8, -5)[1]; this.racks.slots[0].yaw = yaw0 + 0.3; this.racks.refresh();
    this.activeIdx = 0; this.active = this.chars[0];
    this.camRig = new CameraRig(this.camera, this.world); this.camRig.yaw = yaw0;
    this.hud = new HUD(this); this.hud.setActive(0); this.help = new HelpUI(); this.locker = new LockerUI(this);
    this.ctx = { world: this.world, game: this, particles: this.env.particles, audio: this.audio, peds: this.peds, chars: this.chars, active: this.active, camYaw: 0, camPitch: 0, time: 0, playerCar: null };
    this.carInput = { thr: 0, brk: 0, steer: 0, hand: false };
    this.timer = THREE.Timer ? new THREE.Timer() : null; if (this.timer && this.timer.connect) this.timer.connect(document);
    this.last = performance.now();
  }
  // ---------- gameplay hooks ----------
  switchTo(i) {
    if (i === this.activeIdx || !this.chars[i]) return;
    this.camRig.transitionTo(this.camera.position);
    this.activeIdx = i; this.active = this.chars[i]; this.ctx.active = this.active; this.hud.setActive(i); Input.clearBuffers();
    const T = this.camRig.targetInfo(this.active); this.camRig.yaw = T.heading; this.camRig.pivot.set(T.x, T.y + 1, T.z);
    this.audio.blip(660, 0.08);
  }
  onPunch(ch) { const n = this.peds.punch(ch); if (n) { this.audio.thud(); this.shake(0.25); } }
  onShout(ent) {
    const isCar = ent && ent.vx !== undefined && ent.mode !== undefined;
    const x = isCar ? ent.x : ent.pos.x, z = isCar ? ent.z : ent.pos.z, yaw = isCar ? ent.yaw : ent.yaw;
    if (!isCar && ent.type !== 'dogbike' && ent.state !== 'bike') this.audio.blip(220, 0.2);
    this.peds.scare(x + Math.sin(yaw) * 5, z + Math.cos(yaw) * 5, 12, Math.sin(yaw), Math.cos(yaw), -0.2);
  }
  shake(a) { this.camRig.shake(a); }
  tryEnterVehicle(ch) {
    if (ch.state === 'vehicle') return this.exitCar(ch);
    if (ch.state === 'bike') return this.exitBike(ch);
    const moto = this.motos.nearest(ch.pos.x, ch.pos.z, 2.6);
    if (moto && (!this.cars.nearest(ch.pos.x, ch.pos.z, 2.0))) { moto.rider = ch; ch.bike = moto; ch.state = 'bike'; ch.yaw = moto.yaw; this.audio.blip(160, 0.2); return; }
    const car = this.cars.nearest(ch.pos.x, ch.pos.z, 3.5), slot = this.racks.nearest(ch.pos.x, ch.pos.z, 2.5);
    const dc = car ? Math.hypot(car.x - ch.pos.x, car.z - ch.pos.z) - 1.2 : 99, ds = slot ? Math.hypot(slot.x - ch.pos.x, slot.z - ch.pos.z) : 99;
    if (car && dc <= ds) {
      if (car.mode === 'traffic') { // carjack: the driver bails out and runs
        const p = this.peds.p.find((q) => !q.active) || this.peds.p[(Math.random() * this.peds.n) | 0];
        const lx = -Math.cos(car.yaw), lz = Math.sin(car.yaw); p.active = true; p.x = car.x + lx * 1.6; p.z = car.z + lz * 1.6; p.y = terrainH(p.x, p.z);
        this.peds.threat(p, car.x, car.z, 5); this.audio.horn(0.15);
      }
      car.mode = 'player'; car.loseT = 0; ch.vehicle = car; ch.state = 'vehicle'; ch.rig.root.visible = false; this.audio.blip(300, 0.1);
    } else if (slot) {
      const b = this.racks.mount(slot, this.scene); b.rider = ch; ch.bike = b; ch.state = 'bike'; ch.yaw = b.yaw;
    }
  }
  exitCar(ch) {
    const c = ch.vehicle; if (Math.abs(c.speed) > 7) { ch.hint = 'Slow down to get out'; ch.hintT = 1.5; return; }
    const v = CAR_VARIANTS[c.variant], rx = -Math.cos(c.yaw), rz = Math.sin(c.yaw);
    let placed = false;
    for (const side of [-1, 1]) { // left (driver) side first, then passenger side
      const x = c.x - rx * side * (v.W / 2 + 0.7), z = c.z - rz * side * (v.W / 2 + 0.7);
      if (!this.world.pointInBuilding(x, z)) { ch.pos.x = x; ch.pos.z = z; placed = true; break; }
    }
    if (!placed) { ch.pos.x = c.x - Math.sin(c.yaw) * (v.L / 2 + 1); ch.pos.z = c.z - Math.cos(c.yaw) * (v.L / 2 + 1); }
    ch.pos.y = this.world.groundAt(ch.pos.x, ch.pos.z, c.y + 1); ch.vel.x = ch.vel.y = ch.vel.z = 0; ch.yaw = c.yaw;
    c.mode = Math.hypot(c.vx, c.vz) > 0.5 ? 'loose' : 'parked'; c.inp = null; ch.vehicle = null; ch.state = 'ground'; ch.rig.root.visible = true;
  }
  exitBike(ch, thrown = false) {
    const b = ch.bike; if (b.motor) { b.rider = null; b.v = thrown ? b.v * 0.3 : 0; } else this.racks.dismount(b, this.scene);
    ch.pos.x = b.pos.x - Math.cos(b.yaw) * 0.6; ch.pos.z = b.pos.z + Math.sin(b.yaw) * 0.6; ch.pos.y = b.pos.y + 0.1; ch.yaw = b.yaw;
    ch.vel.x = thrown ? Math.sin(b.yaw) * 4 : 0; ch.vel.z = thrown ? Math.cos(b.yaw) * 4 : 0; ch.vel.y = thrown ? 3 : 0;
    ch.bike = null; ch.state = thrown ? 'down' : 'ground'; ch.stateT = 0; ch.rig.root.rotation.z = 0; ch.rig.root.rotation.x = 0;
  }
  teleport(x, z) {
    if (this.photo) { // tiles at the destination must stream in first
      this.pendingTP = { x, z, t: 0 }; const ch = this.active; this.camRig.transitionTo(this.camera.position);
      const T = this.camRig.targetInfo(ch); this.tpY = T.y; this.moveActiveTo(x, z, T.y + 80); return;
    }
    if (this.world.solidAt(x, z)) { const r = this.world.roadAt(x, z, {}); if (r.edge) { const A = this.world.nodes[r.edge.a], B = this.world.nodes[r.edge.b], t = clamp(r.t, 0, 1); x = A.x + (B.x - A.x) * t; z = A.z + (B.z - A.z) * t; } }
    const ch = this.active, w = this.world, gy = w.groundAt(x, z, 1e4, 0);
    this.camRig.transitionTo(this.camera.position);
    if (ch.state === 'vehicle') { const c = ch.vehicle; c.x = x; c.z = z; c.y = terrainH(x, z) + 0.06; c.vx = c.vz = 0; if (w.pointInBuilding(x, z)) { const r = w.roadAt(x, z, {}); if (r.edge) { const A = w.nodes[r.edge.a]; c.x = A.x; c.z = A.z; c.y = terrainH(A.x, A.z); } } }
    else if (ch.state === 'bike' || ch.type === 'dogbike') { const b = ch.bike; b.pos.x = x; b.pos.z = z; b.pos.y = terrainH(x, z); b.v = 0;
      if (w.pointInBuilding(x, z)) { const r = w.roadAt(x, z, {}); if (r.edge) { const A = w.nodes[r.edge.a]; b.pos.x = A.x; b.pos.z = A.z; b.pos.y = terrainH(A.x, A.z); } } }
    else if (ch.type === 'pelican') { ch.pos.x = x; ch.pos.z = z; ch.pos.y = gy + 60; ch.state = 'air'; ch.fly.speed = 12; ch.fly.pitch = 0; }
    else { ch.pos.x = x; ch.pos.z = z; ch.pos.y = gy; ch.vel.x = ch.vel.y = ch.vel.z = 0; ch.state = 'ground'; }
  }
  moveActiveTo(x, z, y) {
    const ch = this.active;
    if (ch.state === 'vehicle') { const c = ch.vehicle; c.x = x; c.z = z; c.y = y; c.vx = c.vz = 0; }
    else if (ch.state === 'bike' || ch.type === 'dogbike') { const b = ch.bike; b.pos.x = x; b.pos.z = z; b.pos.y = y; b.v = 0; b.vy = 0; }
    ch.pos.x = x; ch.pos.z = z; ch.pos.y = y; ch.vel.x = ch.vel.y = ch.vel.z = 0;
  }
  // ---------- per-character update ----------
  updateChar(ch, dt, input) {
    const ctx = this.ctx; const slot = this.combat ? this.combat.current(ch) : null;
    ch.armed = !!slot && (ch.type !== 'cat' || ch.aimT > 0); ch.armedGun = !!slot && WEAPONS[slot.id].kind === 'gun' && ch === this.active && (ch.type !== 'cat' || ch.aimT > 0);
    if (ch.hp <= 0) { if (ch.state !== 'vehicle' && ch.rig.animate) { ch.anim = { mode: 'down', speed: 0 }; ch.syncRig && ch.syncRig(); } return; }
    if (ch.state === 'vehicle' || ch.state === 'bike') { if (ch.hintT > 0) ch.hintT -= dt; else ch.hint = ''; }
    if (ch.state === 'vehicle') {
      const c = ch.vehicle;
      if (input) { this.carInput.thr = Input.throttle(); this.carInput.brk = Input.brake(); this.carInput.steer = Input.move()[0]; this.carInput.hand = Input.held('jump');
        c.inp = this.carInput; if (input.pressed('interact')) this.exitCar(ch); else if (input.pressed('horn')) { this.audio.horn(0.4); this.onShout(c); } }
      else c.inp = null;
      if (ch.vehicle) { ch.pos.x = c.x; ch.pos.y = c.y; ch.pos.z = c.z; ch.yaw = c.yaw; ch.vel.x = c.vx; ch.vel.z = c.vz; }
      return;
    }
    if (ch.state === 'bike') {
      const b = ch.bike;
      updateBike(b, dt, input, ctx, b.motor ? { vmax: 36, hardVmax: 48, onCrash: () => { this.exitBike(ch, true); this.shake(0.6); } } : { vmax: 8.5, hardVmax: 12, onCrash: () => { this.exitBike(ch, true); this.shake(0.4); } });
      if (!ch.bike) return;
      poseBike(b); ch.pos.x = b.pos.x; ch.pos.y = b.pos.y; ch.pos.z = b.pos.z; ch.yaw = b.yaw; ch.vel.x = Math.sin(b.yaw) * b.v; ch.vel.z = Math.cos(b.yaw) * b.v;
      ch.rig.root.position.set(b.pos.x, b.pos.y, b.pos.z); ch.rig.root.rotation.set(0, b.yaw, -b.lean);
      ch.anim = { mode: 'ride', speed: b.v, crank: b.crankA, motor: !!b.motor, aim: !!ch.armedGun };
      if (input && input.pressed('interact')) { if (Math.abs(b.v) < 5) this.exitBike(ch); else { ch.hint = 'Slow down to hop off'; ch.hintT = 1.5; } }
      return;
    }
    if (ch.type === 'pelican') return updatePelican(ch, dt, input, ctx);
    if (ch.type === 'dogbike') {
      if (DogModes.update(this, ch, dt, input)) return;
      const b = ch.bike; updateBike(b, dt, input, ctx, { vmax: 9.5, hardVmax: 13.5, onCrash: () => this.shake(0.5) });
      poseBike(b); ch.pos.x = b.pos.x; ch.pos.y = b.pos.y; ch.pos.z = b.pos.z; ch.yaw = b.yaw; ch.vel.x = Math.sin(b.yaw) * b.v; ch.vel.z = Math.cos(b.yaw) * b.v;
      ch.rig.crankA = b.crankA; ch.rig.wheelA = b.wheelA; ch.anim = { speed: Math.abs(b.v), steer: b.steer, lean: b.lean };
      if (Math.abs(b.v) > 3) this.peds.carSweep({ x: b.pos.x, z: b.pos.z, vx: ch.vel.x * 0.4, vz: ch.vel.z * 0.4, yaw: b.yaw }, ctx);
      return;
    }
    updateFooted(ch, dt, input, ctx, ch.type === 'cat' ? CAT_P : ch.type === 'penguin' ? PENGUIN_P : ch.type === 'female' ? HUMAN_F : HUMAN_M);
  }
  frame() {
    const now = performance.now(); let dt;
    if (this.timer) { this.timer.update(now); dt = this.timer.getDelta(); } else { dt = (now - this.last) / 1000; this.last = now; }
    dt = Math.min(dt, 0.05); this.fps = damp(this.fps, 1 / Math.max(dt, 1e-3), 3, dt);
    Input.poll(this.time);
    // global actions
    if (Input.pressed('help')) this.help.toggle();
    this.locker.update();
    if (Input.pressed('map')) this.hud.openBig(!this.hud.bigOpen);
    if (Input.pressed('esc')) { this.hud.openBig(false); this.help.toggle(false); }
    if (Input.pressed('pause')) this.paused = !this.paused;
    if (Input.pressed('debug')) document.body.classList.toggle('dbg');
    if (Input.pressed('time')) this.env.timeLapse = !this.env.timeLapse;
    if (Input.pressed('hourUp')) this.env.hour += 1; if (Input.pressed('hourDown')) this.env.hour -= 1;
    if (Input.pressed('weather')) this.env.cycleWeather();
    const NC = this.chars.length; for (let i = 0; i < NC; i++) if (Input.pressed('c' + (i + 1))) this.switchTo(i);
    if (Input.pressed('next')) this.switchTo((this.activeIdx + 1) % NC);
    if (Input.pressed('prev')) this.switchTo((this.activeIdx + NC - 1) % NC);
    if (!this.paused && !this.hud.bigOpen) {
      this.time += dt; this.ctx.time = this.time; this.ctx.camYaw = this.camRig.yaw; this.ctx.camPitch = this.camRig.pitch;
      // fixed-step character physics (physics-tuning: stable integration at 60 Hz)
      const steps = Math.max(1, Math.ceil(dt / (1 / 60))), sdt = dt / steps;
      if (this.pendingTP) { const P = this.pendingTP; P.t += dt; const y = this.photo.rawDown(P.x, P.z, 3000);
        if (y !== null && P.t > 1.2) { const ch = this.active; this.moveActiveTo(P.x, P.z, ch.type === 'pelican' ? y + 60 : y + 0.5); if (ch.type === 'pelican') { ch.state = 'air'; ch.fly.speed = 12; } this.pendingTP = null; }
        else { this.active.hint = 'Loading Google Earth here…'; if (P.t > 25) this.pendingTP = null; } }
      if (this.photo) { this.rackT = (this.rackT || 0) - dt; if (this.rackT <= 0) { this.rackT = 2; this.racks.refresh(); } }
      for (let s = 0; s < steps; s++) {
        const uiOpen = this.locker.open || this.help.open;
        for (const ch of this.chars) if (!(this.pendingTP && ch === this.active)) this.updateChar(ch, sdt, ch === this.active && !uiOpen ? Input : null);
        if (s === 0) { if (this.locker.open || this.help.open) { Input.edge.clear(); Input.touch.edge.clear(); } this.combat.update(dt); this.minigames.update(dt); this.circuit.update(dt); this.sky2.update(dt); this.artifacts.update(dt); this.hitfx.update(dt); Input.edge.clear(); Input.gpEdge.clear(); Input.touch.edge.clear(); }
      }
      for (const ch of this.chars) if (ch.anim) { const sl = this.combat.current(ch), gun = ch.armedGun; ch.anim.wpn = ch.armed && sl ? sl.id : null;
        ch.anim.aimYaw = gun && ch === this.active ? this.camRig.yaw : ch.yaw; ch.anim.aimPitchW = gun && ch === this.active ? -(this.camRig.pitch - 0.25) : 0; }
      for (const ch of this.chars) if (ch.state !== 'vehicle' && ch.state !== 'bike' && ch.rig.animate) ch.rig.animate(ch.anim, dt);
      for (const ch of this.chars) this.combat.showHeld(ch); // after the pose, so items stay in the hand
      for (const ch of this.chars) if (ch.state === 'bike' && ch.rig.animate) ch.rig.animate(ch.anim, dt);
      for (const r of this.staticRigs) r.animate({ mode: 'idle', speed: 0 }, dt);
      this.motos.update(dt);
      const T = this.camRig.targetInfo(this.active), focus = { x: T.x, y: T.y, z: T.z };
      this.ctx.playerCar = this.active.state === 'vehicle' ? this.active.vehicle : null;
      this.cars.update(dt, this.time, this.ctx, focus); if (this.junctions) this.junctions.update(dt, this.time);
      this.peds.update(dt, this.ctx, focus);
      this.animals.update(dt, this.ctx, focus);
      this.env.update(dt, focus, this.camera, this.world, this.time);
      this.camRig.update(dt, this.active, Input);
      if (this.photo) { this.photo.update(dt); this.attrT = (this.attrT || 0) - dt; if (this.attrT <= 0) { this.attrT = 1; const el = $('gattr'); el.style.display = 'flex'; el.innerHTML = '<b style="font:700 12px system-ui">Google</b> ' + this.photo.attribution().replace(/[<>&]/g, ''); } }
      if (this.touch) this.touch.update(dt);
      { const T = this.camRig.targetInfo(this.active), mg = this.minigames; this.guide.point({ x: T.x, y: T.y, z: T.z }, mg.mode === 'race' && mg.t >= 0 ? mg.route[mg.idx] : (this.circuit.mode === 'race' && this.circuit.kind === 'foot' && !this.circuit.player.done) ? this.circuit.samples[Math.min(this.circuit.N - 1, this.circuit.player.idx + 25) % this.circuit.N] : null); }
      if (this.grass) this.grass.update(dt); this.clouds.update(dt, this.env, this.camera);
      if (this.net) this.net.update(dt);
      this.audio.update(this);
    }
    this.hud.update(dt);
    if (this.post && this.post.enabled) { this.post.update(this.env); this.post.render(dt); } else this.renderer.render(this.scene, this.camera);
    Input.endFrame();
  }
  start() { this.renderer.setAnimationLoop(() => this.frame()); }
}

// ---------------- boot ----------------
(function boot() {
  const params = new URLSearchParams(location.search);
  if (IS_TOUCH) document.body.classList.add('touch');
  const sel = $('sel-quality'); sel.value = params.get('q') || (IS_TOUCH ? 'low' : 'med');
  try { $('nick').value = localStorage.getItem('pow-nick') || ''; } catch (e) { /* ignore */ }
  const keyEl = $('gkey'); try { keyEl.value = params.get('gkey') || localStorage.getItem('pow-gkey') || ''; } catch (e) { /* storage blocked */ }
  let fileData = null;
  const btn = $('btn-play');
  btn.disabled = false; btn.textContent = 'Play'; setStatus(IS_TOUCH ? 'Ready. Mobile controls enabled — play in landscape.' : 'Ready.');
  const preHelp = new HelpUI();
  $('osm-file').onchange = async (e) => {
    const f = e.target.files[0]; if (!f) return; setStatus(`Reading ${f.name} (${(f.size / 1e6).toFixed(1)} MB)…`);
    try { fileData = JSON.parse(await f.text()); setStatus(`OSM file loaded (${fileData.elements.length} elements). Press Play.`); } catch (err) { fileData = null; setStatus('Could not use that file: ' + err.message); }
  };
  Input.init($('game'));
  window.__I = Input; window.__T = (x, z) => terrainH(x, z); // debug hooks (console / automated tests)
  btn.onclick = async () => {
    btn.disabled = true; btn.textContent = 'Building city…';
    const gkey = keyEl.value.trim(); try { if (gkey) localStorage.setItem('pow-gkey', gkey); else localStorage.removeItem('pow-gkey'); } catch (e) { /* ignore */ }
    try {
      let data = null;
      if (fileData) { fileData.__photoreal = !!gkey; data = osmToWorldData(fileData); }
      else if ($('osm-live').checked) {
        const json = await fetchOSMLive(!gkey, setStatus);
        if (json) { json.__photoreal = !!gkey; try { data = osmToWorldData(json); } catch (e) { console.warn(e); } }
        if (!data) setStatus('OpenStreetMap unreachable — using the built-in street map.');
      }
      if (!data) data = bakedWorldData();
      const game = new Game(sel.value, data);
      window.__game = game; game.audio.init(); await game.build(gkey);
      const nick = ($('nick').value || '').trim() || 'Lojtar' + ((Math.random() * 900 + 100) | 0); try { localStorage.setItem('pow-nick', nick); } catch (e) { /* ignore */ }
      if ($('mp').checked) { game.net = new Net(game, nick, params.get('room') || 'prishtina', params.get('netUrl') || undefined); addEventListener('beforeunload', () => game.net.leave()); }
      $('start').style.display = 'none'; document.body.classList.add('playing'); game.start();
      if (IS_TOUCH) game.touch = new TouchControls(game);
      else try { $('game').requestPointerLock(); } catch (e) { /* user can click */ }
      if (game.photoError) { const h = $('hint'); h.style.display = 'block'; h.textContent = 'Google Earth 3D failed: ' + game.photoError; setTimeout(() => (h.style.display = 'none'), 9000); }
      $('game').addEventListener('click', () => game.audio.ctx && game.audio.ctx.resume && game.audio.ctx.resume());
    } catch (err) { console.error(err); setStatus('Startup failed: ' + err.message); btn.disabled = false; btn.textContent = 'Retry'; }
  };
})();
