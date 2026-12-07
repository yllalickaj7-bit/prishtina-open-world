// ============================================================================
// 05 RIGS — primitive-built character models with procedural animation.
// All rigs face +Z at yaw 0, feet at y = 0. (Greybox art per prototype-fast;
// swap for skinned glTF later via threejs-gltf-loading + AnimationMixer.)
// ============================================================================
const _matCache = new Map();
function mat(color, o = {}) {
  const k = color + JSON.stringify(o); let m = _matCache.get(k);
  if (!m) { m = new THREE.MeshStandardMaterial({ color, roughness: 0.75, ...o }); _matCache.set(k, m); } return m;
}
function bx(w, h, d, m, x = 0, y = 0, z = 0, pivotTop = false) {
  const g = new THREE.BoxGeometry(w, h, d); if (pivotTop) g.translate(0, -h / 2, 0);
  const mesh = new THREE.Mesh(g, m); mesh.position.set(x, y, z); mesh.castShadow = true; return mesh;
}
function sph(r, m, x = 0, y = 0, z = 0, sx = 1, sy = 1, sz = 1) {
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(r, 14, 10), m); mesh.position.set(x, y, z); mesh.scale.set(sx, sy, sz); mesh.castShadow = true; return mesh;
}
function grp(x = 0, y = 0, z = 0, parent = null) { const g = new THREE.Group(); g.position.set(x, y, z); if (parent) parent.add(g); return g; }
const _ta = new THREE.Vector3(), _tb = new THREE.Vector3(), _up = new THREE.Vector3(0, 1, 0);
function tube(r, m) { const mesh = new THREE.Mesh(new THREE.CylinderGeometry(r, r, 1, 8), m); mesh.castShadow = true; return mesh; }
function orientTube(mesh, ax, ay, az, bx_, by, bz) {
  _ta.set(bx_ - ax, by - ay, bz - az); const len = _ta.length() || 1e-4;
  mesh.position.set((ax + bx_) / 2, (ay + by) / 2, (az + bz) / 2); mesh.scale.set(1, len, 1);
  mesh.quaternion.setFromUnitVectors(_up, _ta.multiplyScalar(1 / len));
}

// ---------------- human ----------------
function makeHuman(o) {
  const root = new THREE.Group(), body = grp(0, 0, 0, root), hips = grp(0, 0.95, 0, body);
  const skin = mat(o.skin), shirt = mat(o.shirt), pants = mat(o.pants), shoe = mat('#222'), hairM = mat(o.hair);
  const sw = o.female ? 0.2 : 0.25;
  const torso = grp(0, 0, 0, hips);
  torso.add(bx(o.female ? 0.36 : 0.44, 0.58, 0.24, shirt, 0, 0.3, 0));
  if (o.female) torso.add(bx(0.4, 0.2, 0.26, pants, 0, 0.02, 0));
  const head = grp(0, 0.66, 0, torso); head.add(sph(0.12, skin, 0, 0.1, 0, 1, 1.12, 1));
  head.add(bx(0.03, 0.03, 0.02, mat('#111'), -0.045, 0.12, 0.11)); head.add(bx(0.03, 0.03, 0.02, mat('#111'), 0.045, 0.12, 0.11));
  if (o.female) { head.add(sph(0.13, hairM, 0, 0.14, -0.02, 1.02, 1.0, 1.05)); const pony = grp(0, 0.15, -0.12, head); pony.add(bx(0.08, 0.28, 0.08, hairM, 0, 0, 0, true)); head.userData.pony = pony; }
  else head.add(sph(0.125, hairM, 0, 0.16, -0.01, 1.02, 0.6, 1.05));
  const mkArm = (side) => {
    const sh = grp(side * sw, 0.55, 0, torso); sh.add(bx(0.1, 0.3, 0.1, shirt, 0, 0, 0, true));
    const el = grp(0, -0.3, 0, sh); el.add(bx(0.085, 0.27, 0.085, skin, 0, 0, 0, true)); el.add(sph(0.05, skin, 0, -0.29, 0)); return [sh, el];
  };
  const mkLeg = (side) => {
    const hp = grp(side * 0.1, 0, 0, hips); hp.add(bx(0.14, 0.45, 0.15, pants, 0, 0, 0, true));
    const kn = grp(0, -0.45, 0, hp); kn.add(bx(0.12, 0.44, 0.13, pants, 0, 0, 0, true)); kn.add(bx(0.12, 0.07, 0.25, shoe, 0, -0.47, 0.05)); return [hp, kn];
  };
  const [shL, elL] = mkArm(-1), [shR, elR] = mkArm(1), [hpL, knL] = mkLeg(-1), [hpR, knR] = mkLeg(1);
  root.traverse((m) => { if (m.isMesh) m.castShadow = true; });
  const rig = { kind: 'human', root, body, hips, torso, head, shL, elL, shR, elR, hpL, knL, hpR, knR, ph: 0, punchT: 0 };
  rig.animate = (s, dt) => animateHuman(rig, s, dt); return rig;
}
function animateHuman(r, s, dt) {
  const sp = s.speed || 0; let mode = s.mode;
  r.body.rotation.set(0, 0, 0); r.body.position.set(0, 0, 0); r.hips.rotation.set(0, 0, 0); r.torso.rotation.set(0, 0, 0); r.head.rotation.set(0, 0, 0);
  const set = (hl, kl, hr, kr, sl, el, sr, er) => { r.hpL.rotation.set(hl, 0, 0); r.knL.rotation.set(kl, 0, 0); r.hpR.rotation.set(hr, 0, 0); r.knR.rotation.set(kr, 0, 0);
    r.shL.rotation.set(sl, 0, -0.08); r.elL.rotation.set(el, 0, 0); r.shR.rotation.set(sr, 0, 0.08); r.elR.rotation.set(er, 0, 0); };
  r.hips.position.y = 0.95;
  if (mode === 'walk' || mode === 'run' || mode === 'sprint' || mode === 'idle' || mode === 'crouch') {
    if (sp < 0.15) { r.ph = 0; const b = Math.sin(performance.now() * 0.002) * 0.02; set(0, 0.02, 0, 0.02, 0.03 + b, -0.15, 0.03 - b, -0.15); r.torso.rotation.x = b * 0.5; }
    else {
      r.ph += dt * (2.2 + sp * 1.25); const a = clamp(0.35 + sp / 8, 0.35, 1.05), p = r.ph, sn = Math.sin(p);
      set(-sn * a, Math.max(0, Math.sin(p + 1.3)) * a * 1.5 + 0.05, sn * a, Math.max(0, Math.sin(p + 1.3 + Math.PI)) * a * 1.5 + 0.05,
        sn * a * 0.85, -0.25 - a * 0.7, -sn * a * 0.85, -0.25 - a * 0.7);
      r.hips.position.y = 0.95 + Math.abs(Math.cos(p)) * 0.05 * a - (sp > 5 ? 0.04 : 0);
      r.torso.rotation.x = sp > 5 ? 0.22 : 0.06; r.torso.rotation.y = Math.sin(p) * 0.12 * a;
    }
  } else if (mode === 'air') {
    const up = clamp(s.vy || 0, -8, 8) / 8;
    set(-0.7 - up * 0.2, 0.9, -0.15 + up * 0.3, 0.5, -0.4 - up * 1.4, -0.4, -0.4 - up * 1.4, -0.4); r.torso.rotation.x = 0.1;
  } else if (mode === 'roll') {
    set(-1.6, 2.2, -1.6, 2.2, -1.2, -1.2, -1.2, -1.2); r.body.rotation.x = (s.t || 0) * TAU; r.body.position.y = 0.45; r.hips.position.y = 0.0;
  } else if (mode === 'vault') {
    set(-1.2, 1.2, -0.3, 0.4, -1.6, -0.1, -1.6, -0.1); r.torso.rotation.x = 0.5;
  } else if (mode === 'climb') {
    r.ph += dt * 6 * (s.climbV || 0); const c = Math.sin(r.ph);
    set(-0.9 - c * 0.4, 1.2, -0.9 + c * 0.4, 1.2, -2.6 + c * 0.35, -0.2, -2.6 - c * 0.35, -0.2); r.torso.rotation.x = -0.1;
  } else if (mode === 'sit') {
    set(-1.45, 1.45, -1.45, 1.45, -1.05, -0.35, -1.05, -0.35); r.hips.position.y = 0.55;
  } else if (mode === 'ride') {
    const cr = s.crank || 0;
    set(-1.0 - Math.sin(cr) * 0.45, 1.35 + Math.sin(cr) * 0.35, -1.0 + Math.sin(cr) * 0.45, 1.35 - Math.sin(cr) * 0.35, -1.0, -0.4, -1.0, -0.4);
    r.hips.position.y = 0.92; r.torso.rotation.x = 0.4;
  } else if (mode === 'down') {
    set(-0.2, 0.3, 0.1, 0.2, -2.8, 0, -0.3, -0.5); r.body.rotation.x = -Math.PI / 2; r.body.position.y = 0.18;
  } else set(0, 0, 0, 0, 0, 0, 0, 0);
  if (r.punchT > 0) { r.punchT -= dt; const k = Math.sin((1 - r.punchT / 0.35) * Math.PI); r.shR.rotation.set(-1.55 * k, 0, 0.1); r.elR.rotation.x = -0.15; r.torso.rotation.y = -0.35 * k; }
  if (r.head.userData.pony) r.head.userData.pony.rotation.x = 0.3 + Math.sin(r.ph * 2) * 0.15 * Math.min(1, sp / 4);
}

// ---------------- cat ----------------
function makeCat() {
  const root = new THREE.Group(), body = grp(0, 0, 0, root), fur = mat('#d98a3a'), white = mat('#f3ede3'), dark = mat('#8a4f1c');
  const torso = grp(0, 0.24, 0, body); torso.add(sph(0.15, fur, 0, 0, 0, 1, 0.95, 2.2)); torso.add(sph(0.1, white, 0, -0.06, 0.18, 1, 0.8, 1.1));
  for (let i = -1; i <= 1; i++) torso.add(bx(0.24, 0.02, 0.04, dark, 0, 0.13, i * 0.1));
  const head = grp(0, 0.13, 0.33, torso); head.add(sph(0.1, fur, 0, 0, 0, 1.1, 0.95, 1)); head.add(sph(0.045, white, 0, -0.03, 0.08, 1.2, 0.8, 1));
  for (const s of [-1, 1]) { const ear = new THREE.Mesh(new THREE.ConeGeometry(0.035, 0.08, 4), fur); ear.position.set(s * 0.055, 0.1, -0.01); ear.rotation.z = -s * 0.25; head.add(ear);
    head.add(sph(0.016, mat('#2f6b2a', { emissive: '#4cff6a', emissiveIntensity: 0.0 }), s * 0.04, 0.025, 0.088)); }
  const legs = []; for (const [x, z] of [[-0.07, 0.2], [0.07, 0.2], [-0.07, -0.2], [0.07, -0.2]]) { const l = grp(x, 0.2, z, body); l.add(bx(0.045, 0.2, 0.05, fur, 0, 0, 0, true)); l.add(bx(0.05, 0.025, 0.07, white, 0, -0.2, 0.01)); legs.push(l); }
  const tail = []; let parent = grp(0, 0.06, -0.32, torso);
  for (let i = 0; i < 4; i++) { const seg = grp(0, 0, 0, parent); seg.add(bx(0.035, 0.035, 0.12, i === 3 ? dark : fur, 0, 0, -0.06)); tail.push(seg); parent = grp(0, 0, -0.12, seg); }
  root.traverse((m) => { if (m.isMesh) m.castShadow = true; });
  const rig = { kind: 'cat', root, body, torso, head, legs, tail, ph: 0 };
  rig.animate = (s, dt) => {
    const sp = s.speed || 0; rig.body.rotation.set(0, 0, 0); rig.torso.position.y = 0.24; rig.torso.rotation.set(0, 0, 0);
    const crouch = s.mode === 'crouch' ? 1 : 0;
    if (s.mode === 'air' || s.mode === 'charge') {
      const up = clamp((s.vy || 0) / 8, -1, 1);
      rig.legs[0].rotation.x = rig.legs[1].rotation.x = -1.0 * (0.5 + up * 0.5); rig.legs[2].rotation.x = rig.legs[3].rotation.x = 0.9;
      rig.torso.rotation.x = -up * 0.35; if (s.mode === 'charge') { rig.torso.position.y = 0.15; rig.legs.forEach((l) => (l.rotation.x = 0.6)); }
    } else if (sp > 0.1) {
      rig.ph += dt * (4 + sp * 2.2); const a = clamp(0.3 + sp / 10, 0.3, 1.0), p = rig.ph;
      if (sp > 6) { const g = Math.sin(p); rig.legs[0].rotation.x = rig.legs[1].rotation.x = -g * a; rig.legs[2].rotation.x = rig.legs[3].rotation.x = g * a; rig.torso.rotation.x = g * 0.12; }
      else { const g = Math.sin(p); rig.legs[0].rotation.x = rig.legs[3].rotation.x = -g * a; rig.legs[1].rotation.x = rig.legs[2].rotation.x = g * a; }
      rig.torso.position.y = 0.24 + Math.abs(Math.sin(p)) * 0.02 - crouch * 0.08;
    } else { rig.legs.forEach((l) => (l.rotation.x = 0)); rig.torso.position.y = 0.24 - crouch * 0.08; }
    const tnow = performance.now() * 0.003;
    rig.tail.forEach((t, i) => { t.rotation.x = (i === 0 ? 0.9 : 0.25) - crouch * 0.6 + (s.mode === 'air' ? -0.4 : 0); t.rotation.y = Math.sin(tnow + i * 0.7) * (0.25 + 0.15 * i); });
    rig.head.rotation.x = crouch * 0.2;
    if (s.armed) { rig.torso.rotation.x = -1.15; rig.torso.position.y = 0.36; rig.legs[0].rotation.x = rig.legs[1].rotation.x = -1.1; rig.legs[2].rotation.x = rig.legs[3].rotation.x = 0.2; rig.head.rotation.x = 1.0; }
  };
  return rig;
}

// ---------------- pelican ----------------
function makePelican() {
  const root = new THREE.Group(), body = grp(0, 0.55, 0, root), w = mat('#f2f1ec'), grey = mat('#2a2b2d'), black = mat('#151515'), orange = mat('#e8742f'), pouch = mat('#e9a25a');
  body.add(sph(0.26, w, 0, 0, 0, 1, 0.95, 2.0)); body.add(sph(0.2, grey, 0, 0.12, -0.25, 1.1, 0.6, 1.4));
  const neck = grp(0, 0.12, 0.42, body); neck.add(bx(0.1, 0.3, 0.1, w, 0, 0.12, 0)); neck.rotation.x = -0.4;
  const head = grp(0, 0.3, 0.02, neck); head.add(sph(0.1, w, 0, 0, 0)); head.add(sph(0.02, black, -0.06, 0.03, 0.05)); head.add(sph(0.02, black, 0.06, 0.03, 0.05));
  const beak = grp(0, -0.02, 0.06, head); beak.add(bx(0.07, 0.04, 0.5, orange, 0, 0, 0.25)); beak.add(sph(0.06, pouch, 0, -0.06, 0.24, 0.8, 0.9, 3.2));
  head.rotation.x = 0.55;
  const wings = [];
  for (const s of [-1, 1]) {
    const sh = grp(s * 0.2, 0.12, 0.08, body); sh.add(bx(0.7, 0.04, 0.4, w, s * 0.35, 0, 0));
    const tip = grp(s * 0.7, 0, 0, sh); tip.add(bx(0.62, 0.03, 0.32, grey, s * 0.31, 0, -0.02)); tip.add(bx(0.3, 0.02, 0.26, black, s * 0.62, 0, -0.04));
    wings.push({ sh, tip, s });
  }
  const tail = bx(0.3, 0.04, 0.22, grey, 0, 0.02, -0.55); body.add(tail);
  const legs = []; for (const s of [-1, 1]) { const l = grp(s * 0.1, -0.2, 0.0, body); l.add(bx(0.04, 0.33, 0.04, orange, 0, 0, 0, true)); l.add(bx(0.12, 0.02, 0.14, orange, 0, -0.33, 0.04)); legs.push(l); }
  root.traverse((m) => { if (m.isMesh) m.castShadow = true; });
  const rig = { kind: 'pelican', root, body, neck, head, wings, legs, ph: 0 };
  rig.animate = (s, dt) => {
    const flying = s.mode === 'fly' || s.mode === 'glide' || s.mode === 'dive' || s.mode === 'flare';
    rig.body.rotation.set(0, 0, 0); rig.body.position.y = 0.55;
    if (flying) {
      rig.legs.forEach((l) => (l.rotation.x = 1.3));
      if (s.mode === 'fly' || s.mode === 'flare') {
        rig.ph += dt * (s.mode === 'flare' ? 11 : 9); const f = Math.sin(rig.ph);
        for (const w of rig.wings) { w.sh.rotation.set(0, 0, w.s * f * 0.75); w.tip.rotation.set(0, 0, w.s * Math.sin(rig.ph - 0.8) * 0.45); }
      } else if (s.mode === 'dive') {
        for (const w of rig.wings) { w.sh.rotation.set(0, -w.s * 0.9, w.s * 0.15); w.tip.rotation.set(0, -w.s * 0.6, 0); }
      } else { for (const w of rig.wings) { w.sh.rotation.set(0, 0, w.s * 0.08 + Math.sin(performance.now() * 0.002) * 0.03); w.tip.rotation.set(0, 0, -w.s * 0.06); } }
      if (s.mode === 'flare') rig.legs.forEach((l) => (l.rotation.x = 0.2));
      rig.neck.rotation.x = -1.1;
    } else {
      for (const w of rig.wings) { w.sh.rotation.set(0, -w.s * 1.35, -w.s * 0.15); w.tip.rotation.set(0, w.s * 2.6, 0); }
      const sp = s.speed || 0; rig.ph += dt * (3 + sp * 5); const g = Math.sin(rig.ph);
      rig.legs[0].rotation.x = g * 0.5 * Math.min(1, sp); rig.legs[1].rotation.x = -g * 0.5 * Math.min(1, sp);
      rig.body.rotation.z = g * 0.12 * Math.min(1, sp); rig.neck.rotation.x = -0.4 + Math.sin(performance.now() * 0.0015) * 0.05;
    }
  };
  return rig;
}

// ---------------- bicycle (shared by Rex and human riders) ----------------
function makeBike(frameColor = '#d23b2f') {
  const root = new THREE.Group(), frame = mat(frameColor, { metalness: 0.4, roughness: 0.4 }), tire = mat('#1b1b1b'), steel = mat('#b8bcc2', { metalness: 0.8, roughness: 0.3 });
  const lean = grp(0, 0, 0, root);
  const mkWheel = (z) => { const w = grp(0, 0.34, z, lean); const t = new THREE.Mesh(new THREE.TorusGeometry(0.31, 0.03, 8, 24), tire); t.rotation.y = Math.PI / 2; w.add(t);
    for (let i = 0; i < 4; i++) { const sp = bx(0.01, 0.6, 0.01, steel); sp.rotation.x = i * Math.PI / 4; w.add(sp); } return w; };
  const rear = mkWheel(-0.52);
  const P = { rh: [0, 0.34, -0.52], bb: [0, 0.3, 0.02], seat: [0, 0.86, -0.14], ht: [0, 0.9, 0.4], hb: [0, 0.6, 0.46] };
  const t = (a, b, r = 0.022) => { const m = tube(r, frame); orientTube(m, ...a, ...b); lean.add(m); };
  t(P.rh, P.bb); t(P.rh, P.seat); t(P.bb, P.seat); t(P.bb, P.hb); t(P.seat, P.ht);
  lean.add(bx(0.12, 0.04, 0.26, mat('#222'), 0, 0.89, -0.16));
  const steer = grp(0, 0, 0.44, lean); // steering assembly pivots here
  const fork = tube(0.02, frame); orientTube(fork, 0, 0.95, 0, 0, 0.34, 0.08); steer.add(fork);
  const front = grp(0, 0.34, 0.08, steer); { const tt = new THREE.Mesh(new THREE.TorusGeometry(0.31, 0.03, 8, 24), tire); tt.rotation.y = Math.PI / 2; front.add(tt);
    for (let i = 0; i < 4; i++) { const sp = bx(0.01, 0.6, 0.01, steel); sp.rotation.x = i * Math.PI / 4; front.add(sp); } }
  const bar = bx(0.56, 0.03, 0.03, steel, 0, 1.0, -0.02); steer.add(bar); steer.add(bx(0.03, 0.12, 0.03, steel, 0, 0.94, 0));
  const crank = grp(0, 0.3, 0.02, lean); crank.add(bx(0.02, 0.34, 0.03, steel)); crank.add(bx(0.1, 0.025, 0.06, mat('#333'), 0.06, 0.17, 0)); crank.add(bx(0.1, 0.025, 0.06, mat('#333'), -0.06, -0.17, 0));
  root.traverse((m) => { if (m.isMesh) m.castShadow = true; });
  return { root, lean, rear, front, steer, crank };
}
function makeDogOnBike() {
  const bike = makeBike('#2d7dd2'), root = bike.root, fur = mat('#a8692e'), light = mat('#e7c9a0'), black = mat('#1a1a1a');
  const dog = grp(0, 0.9, -0.12, bike.lean);
  const torso = grp(0, 0, 0, dog); torso.add(sph(0.17, fur, 0, 0.2, 0.05, 1, 1.5, 1.1)); torso.add(sph(0.1, light, 0, 0.22, 0.16, 1, 1.4, 0.6)); torso.rotation.x = 0.45;
  const head = grp(0, 0.48, 0.24, dog); head.add(sph(0.13, fur, 0, 0, 0)); head.add(sph(0.07, light, 0, -0.04, 0.12, 1, 0.8, 1.3)); head.add(sph(0.025, black, 0, -0.01, 0.21));
  head.add(sph(0.018, black, -0.05, 0.04, 0.11)); head.add(sph(0.018, black, 0.05, 0.04, 0.11));
  const ears = []; for (const s of [-1, 1]) { const e = grp(s * 0.1, 0.06, 0, head); e.add(bx(0.05, 0.16, 0.09, mat('#6b3f17'), 0, 0, 0, true)); e.rotation.z = s * 0.3; ears.push(e); }
  const tongue = bx(0.04, 0.012, 0.07, mat('#e0607e'), 0, -0.09, 0.16); head.add(tongue);
  head.add(sph(0.135, mat('#e63946', { roughness: 0.4 }), 0, 0.05, -0.01, 1, 0.75, 1.05)); // helmet
  const tail = grp(0, 0.05, -0.16, dog); tail.add(bx(0.04, 0.04, 0.2, fur, 0, 0, -0.1)); tail.rotation.x = -0.6;
  const arms = [tube(0.035, fur), tube(0.035, fur)], legs = [tube(0.04, fur), tube(0.04, fur)];
  for (const m of [...arms, ...legs]) bike.lean.add(m);
  root.traverse((m) => { if (m.isMesh) m.castShadow = true; });
  const rig = { kind: 'dogbike', root, bike, dog, head, ears, tail, tongue, arms, legs, crankA: 0, wheelA: 0 };
  rig.animate = (s, dt) => {
    const cr = rig.crankA, steer = s.steer || 0;
    bike.crank.rotation.x = cr; bike.rear.rotation.x = rig.wheelA; bike.front.rotation.x = rig.wheelA; bike.steer.rotation.y = steer;
    bike.lean.rotation.z = -(s.lean || 0);
    // legs to pedals (pedal positions in lean space)
    for (let i = 0; i < 2; i++) {
      const a = cr + i * Math.PI, side = i ? -1 : 1, px = side * 0.12, py = 0.3 + Math.cos(a) * 0.17, pz = 0.02 + Math.sin(a) * 0.17;
      orientTube(legs[i], side * 0.08, 0.95, -0.12, px, py + 0.03, pz);
    }
    const sx = Math.sin(steer), cx = Math.cos(steer);
    for (let i = 0; i < 2; i++) { const side = i ? -1 : 1; const hx = side * 0.24 * cx, hz = 0.42 + side * 0.24 * -sx;
      orientTube(arms[i], side * 0.09, 1.25, 0.02, hx, 1.0, hz); }
    rig.ears.forEach((e, i) => (e.rotation.x = -0.3 - Math.min(1.2, (s.speed || 0) * 0.12) + Math.sin(performance.now() * 0.02 + i) * 0.05));
    rig.tail.rotation.y = Math.sin(performance.now() * 0.015) * 0.6; rig.tongue.position.y = -0.09 + Math.sin(performance.now() * 0.03) * 0.01;
    rig.head.rotation.y = steer * 0.6;
  };
  return rig;
}

// ---------------- penguin (Pingo) ----------------
function makePenguin() {
  const root = new THREE.Group(), body = grp(0, 0, 0, root), black = mat('#1d2228', { roughness: 0.55 }), white = mat('#f4f2ee', { roughness: 0.6 }), orange = mat('#f29a1d'), yellow = mat('#f5cf3a');
  const torso = grp(0, 0.38, 0, body);
  torso.add(sph(0.24, black, 0, 0, -0.02, 1, 1.45, 1)); torso.add(sph(0.2, white, 0, -0.03, 0.06, 0.92, 1.3, 0.75));
  const head = grp(0, 0.42, 0.02, torso); head.add(sph(0.15, black, 0, 0, 0)); head.add(sph(0.1, white, 0, -0.01, 0.08, 1.1, 0.9, 0.8));
  for (const s of [-1, 1]) { head.add(sph(0.028, white, s * 0.06, 0.04, 0.12)); head.add(sph(0.016, mat('#111'), s * 0.062, 0.042, 0.142)); head.add(sph(0.035, yellow, s * 0.11, 0.05, 0.05, 1, 0.6, 1.2)); }
  const beak = new THREE.Mesh(new THREE.ConeGeometry(0.035, 0.13, 8), orange); beak.rotation.x = Math.PI / 2; beak.position.set(0, -0.01, 0.17); head.add(beak);
  const flippers = []; for (const s of [-1, 1]) { const f = grp(s * 0.22, 0.12, 0, torso); f.add(bx(0.04, 0.32, 0.14, black, 0, 0, 0, true)); f.rotation.z = s * 0.25; flippers.push(f); }
  const feet = []; for (const s of [-1, 1]) { const f = grp(s * 0.09, 0.04, 0.06, body); f.add(bx(0.11, 0.035, 0.16, orange, 0, 0, 0.03)); feet.push(f); }
  root.traverse((m) => { if (m.isMesh) m.castShadow = true; });
  const rig = { kind: 'penguin', root, body, torso, head, flippers, feet, ph: 0 };
  rig.animate = (s, dt) => {
    const sp = s.speed || 0; body.rotation.set(0, 0, 0); body.position.set(0, 0, 0); torso.rotation.set(0, 0, 0);
    if (s.mode === 'slide') { body.rotation.x = Math.PI / 2 - 0.15; body.position.y = 0.2; flippers.forEach((f, i) => (f.rotation.z = (i ? 1 : -1) * 1.2)); head.rotation.x = -1.1; return; }
    head.rotation.x = 0; rig.ph += dt * (4 + sp * 6); const g = Math.sin(rig.ph), a = Math.min(1, sp / 1.5);
    body.rotation.z = g * 0.18 * a; feet[0].position.z = 0.06 + g * 0.08 * a; feet[1].position.z = 0.06 - g * 0.08 * a;
    flippers.forEach((f, i) => (f.rotation.z = (i ? 1 : -1) * (0.25 + (s.mode === 'air' ? 1.1 : Math.abs(g) * 0.3 * a))));
    if (s.mode === 'air') body.position.y = 0.02;
  };
  return rig;
}
