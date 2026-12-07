// ============================================================================
// 13 NET — online multiplayer over Supabase Realtime "broadcast" channels
// (Phoenix-channel protocol over a plain WebSocket; no database involved).
// Every client simulates its own character and streams ~7 snapshots/s; others
// interpolate. Shots, hits and deaths are events. The shooter decides hits;
// the victim applies damage — fine for a casual game, not cheat-proof.
// ============================================================================
const NET_CFG = { url: 'wss://jekxbdrzduyeifybafye.supabase.co/realtime/v1/websocket',
  key: 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Impla3hiZHJ6ZHV5ZWlmeWJhZnllIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTQ0Mzk3MDEsImV4cCI6MjExMDAxNTcwMX0.835mAbYA7nn18xNaI6rKFZ1OLK8VvEZhTyReyMRPcqo' };

function nameTag(text, color = '#ffcf4a') {
  const t = canvasTex(256, 64, (c, w, h) => { c.fillStyle = 'rgba(10,12,16,.7)'; c.beginPath(); c.roundRect(4, 8, w - 8, h - 16, 14); c.fill(); c.fillStyle = color; c.font = 'bold 30px system-ui'; c.textAlign = 'center'; c.fillText(text.slice(0, 16), w / 2, 43); });
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: t, depthTest: false, transparent: true })); s.scale.set(1.6, 0.4, 1); s.renderOrder = 10; return s;
}

class Net {
  constructor(game, name, room, url = NET_CFG.url) {
    this.g = game; this.name = name || 'Lojtar'; this.room = 'realtime:pow-' + (room || 'prishtina'); this.url = url;
    this.id = Math.random().toString(36).slice(2, 10); this.remotes = new Map(); this.ref = 1; this.joined = false; this.sendT = 0; this.status = 'connecting';
    this.connect();
  }
  connect() {
    try { this.ws = new WebSocket(`${this.url}?apikey=${NET_CFG.key}&vsn=1.0.0`); } catch (e) { this.status = 'offline'; return; }
    this.ws.onopen = () => {
      this.raw({ topic: this.room, event: 'phx_join', payload: { config: { broadcast: { self: false, ack: false }, presence: { key: '' }, postgres_changes: [], private: false }, access_token: NET_CFG.key }, ref: '1', join_ref: '1' });
      clearInterval(this.hb); this.hb = setInterval(() => this.raw({ topic: 'phoenix', event: 'heartbeat', payload: {}, ref: String(++this.ref) }), 25000);
    };
    this.ws.onmessage = (ev) => { let m; try { m = JSON.parse(ev.data); } catch (e) { return; }
      if (m.event === 'phx_reply' && m.ref === '1') { this.joined = m.payload && m.payload.status === 'ok'; this.status = this.joined ? 'online' : 'refused'; if (this.joined) this.send('hello', {}); }
      else if (m.event === 'broadcast' && m.payload) this.onEvent(m.payload.event, m.payload.payload || {});
      else if (m.event === 'phx_error' || m.event === 'phx_close') this.joined = false; };
    this.ws.onclose = () => { this.joined = false; this.status = 'reconnecting'; clearInterval(this.hb); setTimeout(() => this.connect(), 3000); };
    this.ws.onerror = () => { this.status = 'offline'; };
  }
  raw(o) { if (this.ws && this.ws.readyState === 1) this.ws.send(JSON.stringify(o)); }
  send(event, payload) { if (!this.joined) return; payload.id = this.id; this.raw({ topic: this.room, event: 'broadcast', payload: { type: 'broadcast', event, payload }, ref: String(++this.ref), join_ref: '1' }); }
  // ---- outgoing ----
  snapshot() {
    const g = this.g, ch = g.active, T = g.camRig.targetInfo(ch), slot = g.combat.current(ch);
    const veh = ch.state === 'vehicle' ? ch.vehicle : null, bike = ch.state === 'bike' || (ch.type === 'dogbike' && ch.dogMode === 'bike') ? ch.bike : ch.type === 'dogbike' && ch.dogMode === 'skate' ? ch.skate : null;
    return { n: this.name, t: ch.type, cn: ch.name, p: [+T.x.toFixed(2), +T.y.toFixed(2), +T.z.toFixed(2)], y: +(veh ? veh.yaw : bike ? bike.yaw : ch.yaw).toFixed(3),
      dm: ch.dogMode || '', a: (ch.anim && ch.anim.mode) || 'idle', s: +(T.speed || 0).toFixed(2), st: ch.state, w: slot ? slot.id : '', hp: Math.round(ch.hp), m: bike && bike.motor ? 1 : 0,
      pi: ch.type === 'pelican' && ch.fly ? +ch.fly.pitch.toFixed(2) : 0, bk: ch.type === 'pelican' && ch.fly ? +ch.fly.bank.toFixed(2) : 0, ln: bike ? +bike.lean.toFixed(2) : 0 };
  }
  sendShot(from, dir) { this.send('shot', { f: [from.x, from.y, from.z].map((v) => +v.toFixed(2)), d: [dir.x, dir.y, dir.z].map((v) => +v.toFixed(3)) }); }
  sendHit(to, dmg) { this.send('hit', { to, dmg, by: this.name }); }
  sendDeath(by) { this.send('death', { by, who: this.name }); }
  // ---- incoming ----
  onEvent(ev, d) {
    if (!d.id || d.id === this.id) return; const g = this.g;
    if (ev === 'state') this.applyState(d);
    else if (ev === 'hello') { this.sendT = 0; g.combat.feedMsg(`🌐 a player joined`); }
    else if (ev === 'shot') { const f = new THREE.Vector3(...d.f), dir = new THREE.Vector3(...d.d); g.combat.addTracer(f, f.clone().addScaledVector(dir, 80));
      const dist = f.distanceTo(g.camera.position); if (dist < 300) g.audio.gun(Math.max(0.15, 1 - dist / 300)); g.peds.scare(f.x, f.z, 30); }
    else if (ev === 'hit' && d.to === this.id) g.combat.damageChar(g.active, d.dmg, d.by || 'player');
    else if (ev === 'death') g.combat.feedMsg(`${d.by || '?'} ☠ ${d.who || '?'}`);
    else if (ev === 'bye') this.drop(d.id);
  }
  applyState(d) {
    let r = this.remotes.get(d.id);
    if (!r || r.type !== d.t) { if (r) this.drop(d.id); r = this.makeRemote(d); this.remotes.set(d.id, r); }
    r.target.set(d.p[0], d.p[1], d.p[2]); r.yaw = d.y; r.anim = d.a; r.speed = d.s; r.state = d.st; r.hp = d.hp; r.seen = performance.now(); r.w = d.w; r.pi = d.pi; r.bk = d.bk; r.ln = d.ln; r.m = d.m; r.dm = d.dm;
    if (r.name !== d.n) { r.name = d.n; r.root.remove(r.tag); r.tag = nameTag(`${d.n} · ${d.cn}`); r.tag.position.y = 2.3; r.root.add(r.tag); }
  }
  makeRemote(d) {
    const g = this.g, root = new THREE.Group(); root.rotation.order = 'YXZ';
    const rig = d.t === 'male' || d.t === 'female' ? (makeSkinnedHuman(d.t, new THREE.Color(d.t === 'male' ? '#d8e6ff' : '#ffe0ec')) || makeHuman({ skin: '#e0ac69', shirt: '#355', pants: '#222', hair: '#222', female: d.t === 'female' }))
      : d.t === 'cat' ? makeCat() : d.t === 'pelican' ? (makeSkinnedBird() || makePelican()) : d.t === 'dogbike' ? makeDogOnBike() : makePenguin();
    rig.root.rotation.order = 'YXZ'; root.add(rig.root); g.scene.add(root);
    const tag = nameTag(`${d.n} · ${d.cn}`); tag.position.y = 2.3; root.add(tag);
    return { id: d.id, type: d.t, root, rig, tag, name: d.n, pos: new THREE.Vector3(...d.p), target: new THREE.Vector3(...d.p), yaw: d.y, curYaw: d.y, seen: performance.now(), car: null, bikeM: null, w: '' };
  }
  drop(id) { const r = this.remotes.get(id); if (!r) return; this.g.scene.remove(r.root); if (r.car) this.g.scene.remove(r.car.root); if (r.bikeM) this.g.scene.remove(r.bikeM.root); if (r.wm) this.g.scene.remove(r.wm); this.remotes.delete(id); }
  update(dt) {
    this.sendT -= dt; if (this.sendT <= 0 && this.joined) { this.sendT = 0.14; this.send('state', this.snapshot()); }
    const now = performance.now();
    for (const r of this.remotes.values()) {
      if (now - r.seen > 7000) { this.drop(r.id); continue; }
      r.pos.lerp(r.target, 1 - Math.exp(-10 * dt)); r.curYaw = dampAngle(r.curYaw, r.yaw, 10, dt);
      const inCar = r.state === 'vehicle', onBike = r.state === 'bike' || r.type === 'dogbike';
      r.root.position.copy(r.pos); r.root.rotation.set(0, inCar ? 0 : r.curYaw, 0);
      r.rig.root.visible = !inCar && r.hp > 0 || (!inCar && r.hp <= 0);
      if (inCar) { if (!r.car) { r.car = makeHeroCarVisual() || { root: new THREE.Mesh(new THREE.BoxGeometry(1.8, 1.4, 4.4), mat('#888')), wheels: [] }; this.g.scene.add(r.car.root); }
        r.car.root.visible = true; r.car.root.position.copy(r.pos); r.car.root.rotation.set(0, r.curYaw, 0); }
      else if (r.car) r.car.root.visible = false;
      if (r.state === 'bike' && r.type !== 'dogbike') { if (!r.bikeM || r.bikeM.motor !== !!r.m) { if (r.bikeM) this.g.scene.remove(r.bikeM.root); r.bikeM = r.m ? makeMoto('#444') : makeBike('#3a86ff'); r.bikeM.motor = !!r.m; this.g.scene.add(r.bikeM.root); }
        r.bikeM.root.visible = true; r.bikeM.root.position.copy(r.pos); r.bikeM.root.rotation.set(0, r.curYaw, 0); r.bikeM.lean.rotation.z = -(r.ln || 0); r.rig.root.rotation.z = -(r.ln || 0); }
      else if (r.bikeM) r.bikeM.root.visible = false;
      const st = r.hp <= 0 ? { mode: 'down' } : r.type === 'dogbike' ? { speed: r.speed, steer: 0, lean: r.ln } : { mode: onBike ? 'ride' : r.anim, speed: r.speed, motor: !!r.m, crank: now * 0.005 * r.speed };
      if (r.type === 'pelican') { r.rig.root.rotation.x = -(r.pi || 0); r.rig.root.rotation.z = -(r.bk || 0); }
      if (r.type === 'dogbike') { const foot = r.dm && r.dm !== 'bike'; if (foot && !r.dog) { r.dog = makeDog(); r.root.add(r.dog.root); r.skateM = makeSkate(); r.root.add(r.skateM.root); }
        r.rig.root.visible = !foot; if (r.dog) { r.dog.root.visible = foot; r.skateM.root.visible = r.dm === 'skate'; r.dog.root.position.y = r.dm === 'skate' ? 0.13 : 0; if (foot) r.dog.animate({ mode: r.dm === 'skate' ? 'skate' : r.anim, speed: r.speed }, dt); } }
      if (r.rig.animate) r.rig.animate(st, dt);
      if (r.w) { if (!r.wm || r.wm.userData.id !== r.w) { if (r.wm) this.g.scene.remove(r.wm); r.wm = makeWeaponMesh(r.w); r.wm.userData.id = r.w; this.g.scene.add(r.wm); }
        r.wm.visible = !inCar; const p = r.rig.handPos ? r.rig.handPos(new THREE.Vector3()) : r.pos.clone().add(new THREE.Vector3(0, 1.1, 0)); r.wm.position.copy(p); r.wm.rotation.set(0, r.curYaw, 0); }
      else if (r.wm) r.wm.visible = false;
    }
  }
  leave() { this.send('bye', {}); }
}
