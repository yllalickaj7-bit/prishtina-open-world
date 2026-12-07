// ============================================================================
// 05b MODELS — realistic skinned characters & hero car from glTF (threejs-gltf-loading
// skill: DRACO-ready loader, SkeletonUtils.clone for instances, AnimationMixer
// cross-fades). Mixamo walk/run/idle clips are retargeted between skeletons.
// Falls back to the primitive rigs if a model fails to load.
// ============================================================================
const MODEL_FILES = { male: 'assets/models/Soldier.glb', yll: 'assets/models/readyplayer.me.glb', female: 'assets/models/Michelle.glb', bird: 'assets/models/Stork.glb', car: 'assets/models/ferrari.glb' };
const Models = {
  gltf: {}, clips: {},
  async load(report) {
    const loader = new GLTFLoader(); const draco = new DRACOLoader().setDecoderPath('./lib/three/examples/jsm/libs/draco/gltf/'); loader.setDRACOLoader(draco);
    let done = 0; const keys = Object.keys(MODEL_FILES);
    await Promise.all(keys.map((k) => loader.loadAsync(MODEL_FILES[k]).then((g) => { this.gltf[k] = g; report(`Loading characters… ${++done}/${keys.length}`); })
      .catch((e) => console.warn('model failed', k, e))));
    // base clips from the Soldier rig
    const sold = this.gltf.male;
    if (sold) { for (const c of sold.animations) this.clips[c.name] = c; }
    // retarget Soldier idle/walk/run onto Michelle (both Mixamo, different bind axes): world-space deltas from T-pose
    if (sold) { const names = new Set(); sold.scene.traverse((o) => names.add(o.name));
      for (const c of sold.animations) c.tracks = c.tracks.filter((t) => names.has(t.name.split('.')[0])); }
    const fem = this.gltf.female;
    if (sold && fem) {
      try { fem.retargeted = {}; for (const name of ['Idle', 'Walk', 'Run']) if (this.clips[name]) fem.retargeted[name] = retargetMixamo(sold, fem, this.clips[name]); }
      catch (e) { console.warn('retarget failed', e); fem.retargeted = null; }
    }
    const yll = this.gltf.yll; // Ready Player Me avatar: Mixamo bone names without the prefix
    if (sold && yll) {
      try { yll.retargeted = {}; for (const name of ['Idle', 'Walk', 'Run']) if (this.clips[name]) yll.retargeted[name] = retargetMixamo(sold, yll, this.clips[name], 30, (n) => 'mixamorig' + n); }
      catch (e) { console.warn('retarget yll failed', e); yll.retargeted = null; }
    }
    return this;
  },
  findSkinned(root) { let s = null; root.traverse((o) => { if (!s && o.isSkinnedMesh) s = o; }); return s; },
  has(k) { return !!this.gltf[k]; },
};

let REST_MODE = 'clip';
// Soldier faces -Z, Michelle faces +Z: conjugate world-space deltas by a 180° turn about Y
const FLIP = new THREE.Quaternion(0, 1, 0, 0), FLIP_INV = FLIP.clone().invert();
function retargetMixamo(src, dst, clip, fps = 30, mapName = (n) => n) {
  const sRoot = src.scene, dRoot = dst.scene, tpose = (g) => g.animations.find((a) => a.name === 'TPose');
  const bonesOf = (root) => { const m = {}; root.traverse((o) => { if (o.isBone) m[o.name] = o; }); return m; };
  const sB = bonesOf(sRoot), dB = bonesOf(dRoot), q = new THREE.Quaternion(), inv = new THREE.Quaternion();
  const worldQ = (map) => { const out = {}; for (const k in map) out[k] = map[k].getWorldQuaternion(new THREE.Quaternion()); return out; };
  const sm = new THREE.AnimationMixer(sRoot), dm = new THREE.AnimationMixer(dRoot);
  const bindPose = (root) => root.traverse((o) => { if (o.isSkinnedMesh) o.skeleton.pose(); });
  if (REST_MODE === 'clip' && tpose(src)) { sm.clipAction(tpose(src)).play(); sm.setTime(0); } else bindPose(sRoot); sRoot.updateMatrixWorld(true); const sRest = worldQ(sB); sm.stopAllAction();
  if (REST_MODE === 'clip' && tpose(dst)) { dm.clipAction(tpose(dst)).play(); dm.setTime(0); } else bindPose(dRoot); dRoot.updateMatrixWorld(true); const dRest = worldQ(dB);
  const dRestLocal = {}; for (const k in dB) dRestLocal[k] = dB[k].quaternion.clone(); dm.stopAllAction();
  const order = []; dRoot.traverse((o) => { if (o.isBone) order.push(o); });
  const n = Math.max(2, Math.round(clip.duration * fps)), times = new Float32Array(n), vals = {}; for (const b of order) vals[b.name] = new Float32Array(n * 4);
  const act = sm.clipAction(clip); act.play();
  for (let f = 0; f < n; f++) {
    const t = f / (n - 1) * clip.duration; times[f] = t; sm.setTime(t); sRoot.updateMatrixWorld(true);
    const W = {};
    for (const b of order) {
      const pW = b.parent && W[b.parent.name] ? W[b.parent.name] : b.parent.getWorldQuaternion(new THREE.Quaternion());
      const sn = mapName(b.name), s = sB[sn]; let w;
      if (s && sRest[sn]) { s.getWorldQuaternion(q); inv.copy(sRest[sn]).invert(); const d = q.clone().multiply(inv); d.premultiply(FLIP).multiply(FLIP_INV); w = d.multiply(dRest[b.name]); }
      else w = pW.clone().multiply(dRestLocal[b.name]);
      W[b.name] = w; const local = pW.clone().invert().multiply(w); local.toArray(vals[b.name], f * 4);
    }
  }
  sm.stopAllAction();
  const tracks = order.map((b) => new THREE.QuaternionKeyframeTrack(b.name + '.quaternion', times, vals[b.name]));
  const out = new THREE.AnimationClip(clip.name, clip.duration, tracks); return out;
}

let BEND_SIGN = 1; // +1: positive angle about +X swings a limb backwards (calibrated by render test)

// ---- skinned human rig with the same animate(state, dt) contract as the primitive rigs ----
function makeSkinnedHuman(kind, tint = null) {
  const useYll = kind === 'male' && Models.gltf.yll && Models.gltf.yll.retargeted;
  const g = useYll ? Models.gltf.yll : Models.gltf[kind]; if (!g) return null;
  const clips = kind === 'female' || useYll ? g.retargeted : { Idle: Models.clips.Idle, Walk: Models.clips.Walk, Run: Models.clips.Run };
  if (!clips || !clips.Walk) return null;
  const model = SkeletonUtils.clone(g.scene);
  const root = new THREE.Group(), body = new THREE.Group(); root.add(body); body.add(model);
  model.rotation.y = kind === 'male' && !useYll ? Math.PI : 0; // Soldier faces -Z, Michelle +Z; our rigs face +Z
  model.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; o.frustumCulled = false;
    if (tint && (!useYll || /Outfit/.test(o.name))) { o.material = o.material.clone(); o.material.color.multiply(useYll ? tint.clone().multiplyScalar(1.15) : tint); } } });
  if (useYll) { // modern look: no cowboy hat, short dark hair, dark suit
    let head = null; model.traverse((o) => { if (o.isBone && o.name === 'Head') head = o; });
    model.traverse((o) => { if (!o.isMesh) return; if (o.name === 'Mesh' || /Headwear/.test(o.material.name)) o.visible = false;
      if (!tint && /Outfit_Top/.test(o.name)) { o.material = o.material.clone(); o.material.color.set('#4b5672'); }
      if (!tint && /Outfit_Bottom/.test(o.name)) { o.material = o.material.clone(); o.material.color.set('#3c414c'); } });
    if (head) { model.updateMatrixWorld(true); const ws = head.getWorldScale(new THREE.Vector3()).x || 1;
      const hair = new THREE.Mesh(new THREE.SphereGeometry(0.106, 20, 12, 0, TAU, 0, Math.PI * 0.6), new THREE.MeshStandardMaterial({ color: tint ? '#2b1d14' : '#1c140f', roughness: 0.9 }));
      hair.scale.set(1 / ws * 0.93, 1 / ws * 0.95, 1 / ws * 1.07); hair.position.set(0, 0.098 / ws, -0.016 / ws); hair.castShadow = true; head.add(hair); }
  }
  const mixer = new THREE.AnimationMixer(model);
  const act = {}; for (const k of ['Idle', 'Walk', 'Run']) { act[k] = mixer.clipAction(clips[k]); act[k].play(); act[k].setEffectiveWeight(k === 'Idle' ? 1 : 0); }
  const bones = {}; model.traverse((o) => { if (o.isBone) bones[o.name.replace('mixamorig', '').replace(':', '')] = o; });
  const rig = { kind: 'human', skinned: true, root, body, model, mixer, act, bones, ph: 0, punchT: 0, w: { Idle: 1, Walk: 0, Run: 0 } };
  const q = new THREE.Quaternion(), qW = new THREE.Quaternion(), qP = new THREE.Quaternion(), qR = new THREE.Quaternion(), aW = new THREE.Vector3();
  const AX = { x: new THREE.Vector3(1, 0, 0), y: new THREE.Vector3(0, 1, 0), z: new THREE.Vector3(0, 0, 1) };
  // rotate a bone about an axis given in the character's own frame (+X = character's left, +Y up, +Z forward)
  const bend = (name, ang, axis = AX.x) => { const b = bones[name]; if (!b || !b.parent) return;
    root.getWorldQuaternion(qR); aW.copy(axis).applyQuaternion(qR); q.setFromAxisAngle(aW, ang);
    b.getWorldQuaternion(qW); b.parent.getWorldQuaternion(qP); qW.premultiply(q); b.quaternion.copy(qP.invert().multiply(qW)); b.updateMatrixWorld(true); };
  // two-bone IK in world space: elbow bends toward `pole`, the hand ends at `T`
  const vA = new THREE.Vector3(), vB = new THREE.Vector3(), vC = new THREE.Vector3(), vD = new THREE.Vector3(), vP = new THREE.Vector3(), vE = new THREE.Vector3(), qU = new THREE.Quaternion();
  const rotWorld = (b, from, to) => { qU.setFromUnitVectors(from, to); b.getWorldQuaternion(qW); b.parent.getWorldQuaternion(qP); qW.premultiply(qU); b.quaternion.copy(qP.invert().multiply(qW)); b.updateMatrixWorld(true); };
  const ik = (side, T, pole) => { const U = bones[side + 'Arm'], L = bones[side + 'ForeArm'], H = bones[side + 'Hand']; if (!U || !L || !H) return;
    U.getWorldPosition(vA); L.getWorldPosition(vB); H.getWorldPosition(vC); const la = vA.distanceTo(vB), lb = vB.distanceTo(vC);
    vD.subVectors(T, vA); const d = clamp(vD.length(), 0.05, (la + lb) * 0.999); vD.normalize();
    const cosA = clamp((la * la + d * d - lb * lb) / (2 * la * d), -1, 1), sinA = Math.sqrt(1 - cosA * cosA);
    vP.copy(pole).addScaledVector(vD, -pole.dot(vD)).normalize(); vE.copy(vA).addScaledVector(vD, la * cosA).addScaledVector(vP, la * sinA);
    rotWorld(U, vB.clone().sub(vA).normalize(), vE.clone().sub(vA).normalize());
    L.getWorldPosition(vB); H.getWorldPosition(vC); vE.copy(vA).addScaledVector(vD, d); rotWorld(L, vC.clone().sub(vB).normalize(), vE.sub(vB).normalize()); };
  const F = new THREE.Vector3(), Rt = new THREE.Vector3(), Up = new THREE.Vector3(0, 1, 0), S = new THREE.Vector3(), Tg = new THREE.Vector3(), Pl = new THREE.Vector3();
  const frame = (yaw) => { F.set(Math.sin(yaw), 0, Math.cos(yaw)); Rt.set(-Math.cos(yaw), 0, Math.sin(yaw)); };
  rig.handPos = (out) => { const b = bones.RightHand; return b ? b.getWorldPosition(out) : out.set(root.position.x, root.position.y + 1.2, root.position.z); };
  rig.animate = (s, dt) => {
    const sp = s.speed || 0, mode = s.mode || 'idle';
    body.rotation.set(0, 0, 0); body.position.set(0, 0, 0);
    let tw = { Idle: 1, Walk: 0, Run: 0 }, rate = 1;
    if (mode === 'walk' || mode === 'crouch' || mode === 'climb') {
      // clip playback is driven by real ground speed so feet don't slide (walk ≈ 1.5 m/s, run ≈ 4.0 m/s natural)
      if (sp < 0.15 && mode !== 'climb') tw = { Idle: 1, Walk: 0, Run: 0 };
      else if (mode === 'climb') { tw = { Idle: 0, Walk: 1, Run: 0 }; rate = 1; }
      else { const k = smooth(2.2, 3.4, sp), wIdle = sp < 0.6 ? 1 - sp / 0.6 : 0; tw = { Idle: wIdle, Walk: (1 - k) * (1 - wIdle), Run: k * (1 - wIdle) };
        rate = k > 0.5 ? clamp(sp / 4.0, 0.8, 1.75) : clamp(sp / 1.5, 0.6, 1.6); }
    } else if (mode === 'air' || mode === 'vault') { tw = { Idle: 0, Walk: 0, Run: 1 }; rate = 0.25; }
    else if (mode === 'roll') { tw = { Idle: 0, Walk: 0, Run: 1 }; rate = 0.6; }
    else if (mode === 'ride') { tw = { Idle: 1, Walk: 0, Run: 0 }; }
    for (const k in tw) { rig.w[k] = damp(rig.w[k], tw[k], 10, dt); act[k].setEffectiveWeight(rig.w[k]); act[k].timeScale = rate; }
    mixer.update(dt); root.updateMatrixWorld(true);
    // procedural overlays on top of the clips (world-space, so they work on every skeleton)
    if (mode === 'walk' && sp > 2) { body.rotation.z = -(s.lean || 0); body.rotation.x = smooth(4, 7.5, sp) * 0.12; }
    if (mode === 'roll') { body.rotation.x = (s.t || 0) * TAU; body.position.y = 0.5 * Math.sin((s.t || 0) * Math.PI); }
    else if (mode === 'down') { body.rotation.x = -Math.PI / 2; body.position.y = 0.15; }
    else if (mode === 'cower') { body.position.y = -0.35; bend('Spine', BEND_SIGN * 0.9); bend('LeftUpLeg', -BEND_SIGN * 1.4); bend('LeftLeg', BEND_SIGN * 2.0); bend('RightUpLeg', -BEND_SIGN * 1.4); bend('RightLeg', BEND_SIGN * 2.0); bend('LeftArm', -BEND_SIGN * 2.2); bend('RightArm', -BEND_SIGN * 2.2); }
    else if (mode === 'air') { bend('LeftUpLeg', -BEND_SIGN * 0.6); bend('LeftLeg', BEND_SIGN * 0.9); bend('RightUpLeg', -BEND_SIGN * 0.25); bend('RightLeg', BEND_SIGN * 0.5); }
    else if (mode === 'climb') { bend('LeftArm', 1.2, AX.z); bend('RightArm', -1.2, AX.z); }
    else if (mode === 'ride' || mode === 'sit') {
      const cr = s.crank || 0, a = s.motor ? 0 : Math.sin(cr) * 0.35;
      bend('Hips', 0, AX.x); bend('Spine', BEND_SIGN * 0.35);
      bend('LeftUpLeg', -BEND_SIGN * (1.35 + a)); bend('LeftLeg', BEND_SIGN * (1.45 + a * 0.6)); bend('RightUpLeg', -BEND_SIGN * (1.35 - a)); bend('RightLeg', BEND_SIGN * (1.45 - a * 0.6));
      bend('LeftArm', -BEND_SIGN * 0.9); bend('RightArm', -BEND_SIGN * 0.9); bend('LeftArm', -0.9, AX.z); bend('RightArm', 0.9, AX.z); body.position.y = s.motor ? -0.16 : -0.06;
    }
    const ridden = mode === 'ride' || mode === 'sit' || mode === 'down' || mode === 'cower' || mode === 'roll';
    if (!ridden && (s.aim || rig.punchT > 0) && bones.RightArm && bones.Spine2) {
      const yaw = s.aimYaw ?? root.rotation.y, pitch = s.aimPitchW || 0; frame(yaw);
      bones.Spine2.getWorldPosition(S); S.y += 0.12; // chest
      const dir = new THREE.Vector3(Math.sin(yaw) * Math.cos(pitch), -Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch));
      if (s.aim) { // body turns toward the aim, arms reach for the grip
        const twist = wrapAngle(yaw - root.rotation.y); bend('Spine1', clamp(twist, -1, 1) * 0.5, AX.y); bend('Spine2', clamp(twist, -1, 1) * 0.3, AX.y); frame(yaw);
        const two = s.wpn === 'rifle' || s.wpn === 'shotgun';
        Tg.copy(S).addScaledVector(Rt, two ? 0.15 : 0.04).addScaledVector(dir, two ? 0.14 : 0.5); Tg.y -= two ? 0.08 : 0.02;
        Pl.set(0, -1, 0).addScaledVector(Rt, 0.6).addScaledVector(F, -0.3); ik('Right', Tg, Pl); rig.gripR = Tg.clone();
        const Tl = Tg.clone().addScaledVector(dir, two ? 0.36 : 0.0).addScaledVector(Rt, two ? -0.08 : -0.07); if (!two) Tl.y -= 0.03;
        Pl.set(0, -1, 0).addScaledVector(Rt, -0.7).addScaledVector(F, -0.2); ik('Left', Tl, Pl);
      }
      if (rig.punchT > 0) { rig.punchT -= dt; const k = clamp(1 - rig.punchT / 0.35, 0, 1), e = k < 0.35 ? k / 0.35 : 1 - (k - 0.35) / 0.65, armed = !!s.wpn; frame(root.rotation.y);
        // wind-up behind the right shoulder → strike across the front
        const sw = armed ? smooth(0.2, 0.55, k) : e; rig.swing = armed ? sw : 0;
        if (armed) { Tg.copy(S).addScaledVector(Rt, 0.35 - sw * 0.55).addScaledVector(F, -0.15 + sw * 0.6); Tg.y += 0.3 - sw * 0.55; bend('Spine1', (0.5 - sw) * 0.9, AX.y); }
        else { Tg.copy(S).addScaledVector(Rt, 0.14 - e * 0.1).addScaledVector(F, 0.15 + e * 0.5); Tg.y -= 0.02; bend('Spine1', -0.3 * e, AX.y); }
        Pl.set(0, -1, 0).addScaledVector(Rt, 0.8); ik('Right', Tg, Pl);
      } else rig.swing = -1;
    } else rig.swing = -1;
  };
  return rig;
}

// ---- pelican: animated bird mesh (morph-target flap) + primitive pouch on the beak ----
function makeSkinnedBird() {
  const g = Models.gltf.bird; if (!g) return null;
  const root = new THREE.Group(), body = new THREE.Group(); root.add(body);
  const mesh = g.scene.clone(true); let morph = null;
  mesh.traverse((o) => { if (o.isMesh) { o.castShadow = true; morph = o; o.material = o.material.clone(); o.material.vertexColors = true; } });
  mesh.scale.setScalar(0.0135); mesh.rotation.y = 0; mesh.position.y = 0.55; body.add(mesh); // Stork.glb already faces +Z
  const mixer = new THREE.AnimationMixer(mesh); const action = mixer.clipAction(g.animations[0]); action.play();
  const legs = new THREE.Group(); for (const s of [-1, 1]) { const l = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.5), mat('#e58b3a')); l.position.set(s * 0.08, 0.27, 0); legs.add(l); } body.add(legs);
  // on the ground a folded-wing body is shown (a flying-bird mesh can't fold its wings)
  const perched = makePelican(); perched.root.scale.setScalar(1.15); body.add(perched.root);
  const rig = { kind: 'pelican', skinned: true, root, body, mesh, mixer, action, legs, morph, perched };
  rig.animate = (s, dt) => {
    const flying = s.mode === 'fly' || s.mode === 'glide' || s.mode === 'dive' || s.mode === 'flare';
    legs.visible = false; mesh.visible = flying; perched.root.visible = !flying; if (!flying) { perched.animate(s, dt); return; }
    if (flying) { action.timeScale = s.mode === 'fly' ? 1.4 : s.mode === 'flare' ? 2 : s.mode === 'dive' ? 0 : 0.15; mesh.position.y = 0.55; }
    else { action.timeScale = 0; action.time = action.getClip().duration * 0.62; mesh.position.y = 0.62 + Math.abs(Math.sin(performance.now() * 0.006)) * 0.03 * Math.min(1, s.speed || 0); }
    mixer.update(dt);
  };
  return rig;
}

// ---- hero car (photographic-quality supercar model) used for the player's car ----
function makeHeroCarVisual() {
  const g = Models.gltf.car; if (!g) return null;
  const root = g.scene.clone(true); const wheels = [];
  root.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } if (/^wheel_(fl|fr|rl|rr)$/.test(o.name)) wheels.push(o); });
  const paint = new THREE.MeshPhysicalMaterial({ color: '#b3121b', metalness: 0.9, roughness: 0.35, clearcoat: 1, clearcoatRoughness: 0.05 });
  root.traverse((o) => { if (o.isMesh && o.name === 'body') o.material = paint; });
  const holder = new THREE.Group(); holder.add(root); holder.rotation.order = 'YXZ';
  return { root: holder, model: root, wheels, paint };
}
