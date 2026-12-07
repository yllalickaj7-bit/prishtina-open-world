// ============================================================================
// 15 MAXI — the dog can leave his bicycle and ride a skateboard, then leave
// the skateboard and walk. E cycles: bike → skateboard → on foot; on foot, E
// next to the parked bike or board climbs back on.
// ============================================================================
const DOG_P = { walk: 1.5, run: 5.2, sprint: 8.8, crouch: 1.2, accel: 14, decel: 16, turn: 15, airAccel: 5, jumpV: 5.8, grav: 22, radius: 0.24, height: 0.7, ledge: 0 };

function makeDog() {
  const root = new THREE.Group(), body = grp(0, 0, 0, root), fur = mat('#a8692e'), light = mat('#e7c9a0'), dark = mat('#6b3f17'), black = mat('#1a1a1a');
  const torso = grp(0, 0.42, 0, body); torso.add(sph(0.17, fur, 0, 0, 0, 1, 0.95, 1.9)); torso.add(sph(0.12, light, 0, -0.07, 0.12, 1, 0.75, 1.2));
  const head = grp(0, 0.16, 0.36, torso); head.add(sph(0.13, fur, 0, 0, 0)); head.add(sph(0.075, light, 0, -0.04, 0.12, 1, 0.8, 1.3)); head.add(sph(0.026, black, 0, -0.01, 0.21));
  head.add(sph(0.018, black, -0.05, 0.04, 0.11)); head.add(sph(0.018, black, 0.05, 0.04, 0.11));
  head.add(sph(0.135, mat('#e63946', { roughness: 0.4 }), 0, 0.05, -0.01, 1, 0.75, 1.05)); // helmet
  const ears = []; for (const s of [-1, 1]) { const e = grp(s * 0.1, 0.06, 0, head); e.add(bx(0.05, 0.16, 0.09, dark, 0, 0, 0, true)); e.rotation.z = s * 0.3; ears.push(e); }
  const tongue = bx(0.04, 0.012, 0.07, mat('#e0607e'), 0, -0.09, 0.16); head.add(tongue);
  const legs = []; for (const [x, z] of [[-0.09, 0.2], [0.09, 0.2], [-0.09, -0.22], [0.09, -0.22]]) { const l = grp(x, 0.36, z, body); l.add(bx(0.07, 0.34, 0.08, fur, 0, 0, 0, true)); l.add(bx(0.08, 0.03, 0.1, light, 0, -0.35, 0.02)); legs.push(l); }
  const tail = grp(0, 0.06, -0.32, torso); tail.add(bx(0.04, 0.04, 0.22, fur, 0, 0, -0.11)); tail.rotation.x = -0.7;
  root.traverse((m) => { if (m.isMesh) m.castShadow = true; });
  const rig = { kind: 'dog', root, body, torso, head, legs, ears, tail, tongue, ph: 0 };
  rig.animate = (s, dt) => {
    const sp = s.speed || 0, t = performance.now(); body.rotation.set(0, 0, 0); torso.position.y = 0.42; torso.rotation.set(0, 0, 0);
    if (s.mode === 'skate') { legs.forEach((l, i) => (l.rotation.x = i < 2 ? -0.15 : 0.15)); torso.position.y = 0.4 + Math.sin(t * 0.004) * 0.01; body.rotation.z = -(s.lean || 0) * 0.6; }
    else if (s.mode === 'air') { legs[0].rotation.x = legs[1].rotation.x = -0.8; legs[2].rotation.x = legs[3].rotation.x = 0.7; }
    else if (sp > 0.1) { rig.ph += dt * (4 + sp * 2.2); const g = Math.sin(rig.ph), a = clamp(0.35 + sp / 9, 0.35, 1);
      if (sp > 5.5) { legs[0].rotation.x = legs[1].rotation.x = -g * a; legs[2].rotation.x = legs[3].rotation.x = g * a; torso.rotation.x = g * 0.1; }
      else { legs[0].rotation.x = legs[3].rotation.x = -g * a; legs[1].rotation.x = legs[2].rotation.x = g * a; } torso.position.y = 0.42 + Math.abs(Math.sin(rig.ph)) * 0.025; }
    else legs.forEach((l) => (l.rotation.x = 0));
    if (s.armed) { torso.rotation.x = -1.0; torso.position.y = 0.55; legs[0].rotation.x = legs[1].rotation.x = -1.1; head.rotation.x = 0.9; } else head.rotation.x = 0;
    tail.rotation.y = Math.sin(t * 0.018) * 0.7; ears.forEach((e, i) => (e.rotation.x = -0.2 - Math.min(1, sp * 0.1) + Math.sin(t * 0.02 + i) * 0.05)); tongue.position.y = -0.09 + Math.sin(t * 0.03) * 0.01;
  };
  return rig;
}
function makeSkate() {
  const root = new THREE.Group(), lean = grp(0, 0, 0, root), deckM = mat('#2b2d42', { roughness: 0.6 }), grip = mat('#151515', { roughness: 0.95 }), wheelM = mat('#f2e8cf', { roughness: 0.5 }), metal = mat('#9aa0a6', { metalness: 0.8, roughness: 0.3 });
  const deck = new THREE.Mesh(new RoundedBoxGeometry(0.22, 0.025, 0.8, 2, 0.01), deckM); deck.position.y = 0.11; lean.add(deck);
  const gt = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.004, 0.72), grip); gt.position.y = 0.125; lean.add(gt);
  const graphic = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.003, 0.5), mat('#ef476f')); graphic.position.y = 0.097; lean.add(graphic);
  const mkTruck = (z) => { const t = grp(0, 0.065, z, lean); const ax = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.2, 8), metal); ax.rotation.z = Math.PI / 2; t.add(ax);
    for (const s of [-1, 1]) { const w = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.03, 12), wheelM); w.rotation.z = Math.PI / 2; w.position.x = s * 0.1; t.add(w); } return t; };
  const rear = mkTruck(-0.27), steer = grp(0, 0, 0, lean), front = mkTruck(0.27); steer.add(front); lean.remove(front); steer.add(front);
  const crank = grp(0, 0, 0, lean); root.traverse((o) => { if (o.isMesh) o.castShadow = true; });
  return { root, lean, rear, front, steer, crank };
}

const DogModes = {
  init(game, ch) {
    ch.dogMode = 'bike'; ch.bikeRig = ch.rig; ch.dogRig = makeDog(); ch.dogRig.root.rotation.order = 'YXZ'; ch.dogRig.root.visible = false; game.scene.add(ch.dogRig.root);
    const sm = makeSkate(); game.scene.add(sm.root); ch.skate = new Bike(sm, ch.pos.x, ch.pos.z, ch.yaw); ch.skate.skate = true; sm.root.visible = false;
  },
  setDogParts(ch, on) { const r = ch.bikeRig; r.dog.visible = on; for (const m of [...r.arms, ...r.legs]) m.visible = on; },
  cycle(game, ch) {
    const near = (o, d) => Math.hypot(o.pos.x - ch.pos.x, o.pos.z - ch.pos.z) < d;
    if (ch.dogMode === 'bike') { // hop off, kick the board down, keep rolling
      if (Math.abs(ch.bike.v) > 6) { ch.hint = 'Ngadalëso për të zbritur'; return; }
      this.setDogParts(ch, false); const b = ch.bike, s = ch.skate; s.pos.x = b.pos.x + Math.cos(b.yaw) * 0.9; s.pos.z = b.pos.z - Math.sin(b.yaw) * 0.9; s.pos.y = b.pos.y; s.yaw = b.yaw; s.v = Math.max(0, b.v * 0.6);
      b.v = 0; s.model.root.visible = true; ch.dogMode = 'skate'; this.useDogRig(ch); game.combat.toast('🛹 Maxi në skateboard'); }
    else if (ch.dogMode === 'skate') { ch.pos.x = ch.skate.pos.x - Math.cos(ch.skate.yaw) * 0.5; ch.pos.z = ch.skate.pos.z + Math.sin(ch.skate.yaw) * 0.5; ch.pos.y = ch.skate.pos.y; ch.yaw = ch.skate.yaw; ch.skate.v = 0;
      ch.vel.x = ch.vel.y = ch.vel.z = 0; ch.state = 'ground'; ch.dogMode = 'foot'; game.combat.toast('🐕 Maxi në këmbë (E pranë biçikletës / skateboard-it)'); }
    else { if (near(ch.bike, 2.2)) { ch.dogMode = 'bike'; ch.bike.yaw = ch.yaw; ch.bike.v = 0; this.setDogParts(ch, true); ch.dogRig.root.visible = false; ch.rig = ch.bikeRig; ch.rig.root.visible = true; game.combat.toast('🚲 Maxi në biçikletë'); }
      else if (near(ch.skate, 1.8)) { ch.dogMode = 'skate'; ch.skate.yaw = ch.yaw; this.useDogRig(ch); game.combat.toast('🛹 Maxi në skateboard'); }
      else game.combat.toast('Shko pranë biçikletës ose skateboard-it'); }
  },
  useDogRig(ch) { ch.rig = ch.dogRig; ch.rig.root.visible = true; ch.bikeRig.root.visible = true; },
  update(game, ch, dt, input) {
    const ctx = game.ctx;
    if (input && input.pressed('interact')) this.cycle(game, ch);
    poseBike(ch.bike); // the bicycle stays where Maxi left it
    if (ch.dogMode === 'bike') return false; // regular bicycle path in Game.updateChar
    const s = ch.skate;
    if (ch.dogMode === 'skate') {
      updateBike(s, dt, input, ctx, { vmax: 6.5, hardVmax: 9.5, onCrash: () => { this.cycle(game, ch); ch.state = 'down'; ch.stateT = 0; game.shake(0.3); } });
      if (ch.dogMode !== 'skate') return true;
      poseBike(s); s.model.lean.rotation.z = -s.lean * 0.5; s.model.root.rotation.z = 0;
      ch.pos.x = s.pos.x; ch.pos.y = s.pos.y; ch.pos.z = s.pos.z; ch.yaw = s.yaw; ch.vel.x = Math.sin(s.yaw) * s.v; ch.vel.z = Math.cos(s.yaw) * s.v;
      ch.rig.root.position.set(s.pos.x, s.pos.y + 0.13, s.pos.z); ch.rig.root.rotation.set(0, s.yaw, 0);
      ch.anim = { mode: s.grounded ? 'skate' : 'air', speed: Math.abs(s.v), lean: s.lean, armed: ch.armed };
      if (Math.abs(s.v) > 3) game.peds.carSweep({ x: s.pos.x, z: s.pos.z, vx: ch.vel.x * 0.3, vz: ch.vel.z * 0.3, yaw: s.yaw }, ctx);
      return true;
    }
    poseBike(s);
    updateFooted(ch, dt, input, ctx, DOG_P);
    return true;
  },
};
