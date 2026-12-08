// 18 VISUAL — intersections: zebra crossings, stop lines, working traffic signals
// ---------------- intersections: zebra crossings, stop lines and working traffic signals ----------------
class Intersections {
  constructor(world, quality) {
    this.world = world; this.heads = []; this.acc = 1;
    if (world.photo) return;
    const N = world.nodes, E = world.edges, up = new THREE.Vector3(0, 1, 0);
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), p = new THREE.Vector3(), s = new THREE.Vector3(1, 1, 1);
    const stripes = [], stops = [], poles = [], cap = { low: 220, med: 420, high: 700 }[quality] || 420;
    const nodes = N.filter((n) => n.carDeg >= 3).sort((a, b) => Math.hypot(a.x + 150, a.z - 300) - Math.hypot(b.x + 150, b.z - 300));
    for (const n of nodes) {
      for (const id of n.edges) {
        const e = E[id]; if (!e.car || e.len < 14) continue;
        const sgn = e.a === n.id ? 1 : -1, ox = e.ux * sgn, oz = e.uz * sgn, rx = oz, rz = -ox; // o: away from node; r: right of a driver approaching the node
        const trim = (e.a === n.id ? e.trimA : e.trimB) || (n.maxHalfW + 1.5), d = trim + 1.6, yaw = Math.atan2(ox, oz);
        if (e.cls !== 'residential' || n.light) for (let w = -e.halfW + 0.6; w <= e.halfW - 0.5; w += 1.1) stripes.push([n.x + ox * d + rx * w, n.z + oz * d + rz * w, yaw]);
        if (n.light) {
          const ds = d + 2.2; // stop line on the approach half
          stops.push([n.x + ox * ds + rx * e.halfW * 0.5, n.z + oz * ds + rz * e.halfW * 0.5, yaw, e.halfW]);
          if (poles.length < cap) poles.push({ x: n.x + ox * (trim + 0.4) + rx * (e.halfW + 0.7), z: n.z + oz * (trim + 0.4) + rz * (e.halfW + 0.7), yaw, arm: e.cls === 'primary' ? Math.min(6, e.halfW * 0.8) : 0, node: n, axisA: Math.abs(ox) > Math.abs(oz) });
        }
      }
    }
    const paint = new THREE.MeshStandardMaterial({ color: '#d9d6cc', roughness: 0.75, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 });
    const flat = (w, l, arr, y) => { if (!arr.length) return; const im = new THREE.InstancedMesh(new THREE.PlaneGeometry(w, l).rotateX(-Math.PI / 2), paint, arr.length);
      arr.forEach(([x, z, yaw, hw], i) => { q.setFromAxisAngle(up, yaw); p.set(x, terrainH(x, z) + y, z); s.set(hw ? hw : 1, 1, 1); im.setMatrixAt(i, m.compose(p, q, s)); });
      s.set(1, 1, 1); im.receiveShadow = true; im.computeBoundingSphere(); world.root.add(im); };
    flat(0.55, 3.0, stripes.slice(0, quality === 'low' ? 5000 : 12000), 0.09);
    flat(1, 0.4, stops, 0.09);
    if (!poles.length) return;
    // poles, mast arms and signal heads
    const metal = new THREE.MeshStandardMaterial({ color: '#2b2e31', metalness: 0.7, roughness: 0.45 });
    const B = (w, h, dd, x, y, z) => new THREE.BoxGeometry(w, h, dd).translate(x, y, z);
    const poleG = mergeGeometries([new THREE.CylinderGeometry(0.09, 0.12, 4.2, 8).translate(0, 2.1, 0), B(0.32, 0.95, 0.22, 0, 3.1, 0.14), B(0.42, 1.05, 0.03, 0, 3.1, 0.02)]);
    const armG = mergeGeometries([new THREE.CylinderGeometry(0.11, 0.15, 6.2, 8).translate(0, 3.1, 0), B(0.32, 0.95, 0.22, 0, 3.1, 0.14)]), boomG = new THREE.BoxGeometry(1, 0.12, 0.12).translate(-0.5, 6.0, 0);
    const plain = poles.filter((o) => !o.arm), arms = poles.filter((o) => o.arm);
    const put = (geo, arr, fn) => { if (!arr.length) return; const im = new THREE.InstancedMesh(geo, metal, arr.length); arr.forEach((o, i) => { q.setFromAxisAngle(up, o.yaw); p.set(o.x, terrainH(o.x, o.z), o.z); fn && fn(o); im.setMatrixAt(i, m.compose(p, q, s)); s.set(1, 1, 1); });
      im.castShadow = true; im.receiveShadow = true; im.computeBoundingSphere(); world.root.add(im); };
    put(poleG, plain); put(armG, arms); put(boomG, arms, (o) => s.set(o.arm, 1, 1));
    // arm heads hang over the lane
    const armHeads = arms.map((o) => { const rx = Math.cos(o.yaw), rz = -Math.sin(o.yaw); return { ...o, x: o.x - rx * o.arm * 0.92, z: o.z - rz * o.arm * 0.92, hy: 5.55, box: true }; });
    put(mergeGeometries([B(0.34, 1.0, 0.24, 0, 5.55, 0.14), B(0.46, 1.1, 0.03, 0, 5.55, 0.02), B(0.05, 0.5, 0.05, 0, 6.0, 0.1)]), armHeads);
    for (const o of plain) world.addCollider(world.rectPts(o.x, o.z, 1, 0, 0.3, 0.3), terrainH(o.x, o.z) - 0.3, terrainH(o.x, o.z) + 4, 'prop');
    for (const o of arms) world.addCollider(world.rectPts(o.x, o.z, 1, 0, 0.35, 0.35), terrainH(o.x, o.z) - 0.3, terrainH(o.x, o.z) + 6, 'prop');
    // lenses: 3 per head, colours driven by the same cycle traffic AI obeys
    const heads = [...plain.map((o) => ({ ...o, hy: 3.1 })), ...armHeads];
    this.heads = heads;
    const lens = new THREE.InstancedMesh(new THREE.CircleGeometry(0.1, 12), new THREE.MeshBasicMaterial({ color: '#ffffff', toneMapped: true }), heads.length * 3);
    heads.forEach((o, i) => { q.setFromAxisAngle(up, o.yaw); const fx = Math.sin(o.yaw), fz = Math.cos(o.yaw);
      for (let k = 0; k < 3; k++) { p.set(o.x + fx * 0.27, terrainH(o.x, o.z) + o.hy + 0.3 - k * 0.3, o.z + fz * 0.27); lens.setMatrixAt(i * 3 + k, m.compose(p, q, s)); lens.setColorAt(i * 3 + k, new THREE.Color(0.05, 0.05, 0.05)); } });
    lens.computeBoundingSphere(); lens.frustumCulled = false; world.root.add(lens); this.lens = lens;
    this.cols = [[new THREE.Color(6, 0.25, 0.15), new THREE.Color(0.12, 0.02, 0.02)], [new THREE.Color(6, 2.6, 0.2), new THREE.Color(0.12, 0.07, 0.02)], [new THREE.Color(0.3, 6, 1.8), new THREE.Color(0.02, 0.1, 0.05)]];
  }
  state(n, axisA, t) { const cyc = (t + n.phase) % 26; if (cyc < 10) return axisA ? 0 : 2; if (cyc < 12) return axisA ? 1 : 2; if (cyc < 13) return 2; if (cyc < 23) return axisA ? 2 : 0; if (cyc < 25) return axisA ? 2 : 1; return 2; }
  update(dt, t) {
    if (!this.lens) return; this.acc += dt; if (this.acc < 0.2) return; this.acc = 0;
    const L = this.lens, C = this.cols;
    this.heads.forEach((o, i) => { const st = this.state(o.node, o.axisA, t); // st 0 green,1 amber,2 red -> lens rows red, amber, green
      L.setColorAt(i * 3, st === 2 ? C[0][0] : C[0][1]); L.setColorAt(i * 3 + 1, st === 1 ? C[1][0] : C[1][1]); L.setColorAt(i * 3 + 2, st === 0 ? C[2][0] : C[2][1]); });
    L.instanceColor.needsUpdate = true;
  }
}

// ---------------- performance: lighter shadow pass, throttled shadows, adaptive resolution ----------------
function applyPerf(game) {
  const q = game.quality, r = game.renderer, high = q === 'high';
  if (!game.photo) { // shorter view distance (hidden by haze) = far fewer buildings/trees drawn
    const far = high ? 4200 : q === 'med' ? 2200 : 1600;
    for (const W of WEATHERS) W.fogFar = Math.min(W.fogFar, far * 0.92), W.fogNear = Math.min(W.fogNear, far * 0.3);
    Object.assign(game.env.w, { fogFar: Math.min(game.env.w.fogFar, far * 0.92), fogNear: Math.min(game.env.w.fogNear, far * 0.3) });
    game.camera.far = far; game.camera.updateProjectionMatrix();
    game.env.sky.scale.setScalar(far * 0.8); if (game.env.stars) game.env.stars.scale.setScalar(far * 0.75 / 7000); }
  // shadow pass: drop the thousands of tiny instanced props (they're barely visible in shadow but each instanced mesh draws ALL instances)
  const keepShadow = (o) => { const g = o.geometry, tris = g ? (g.index ? g.index.count : g.attributes.position.count) / 3 : 0;
    if (o.isSkinnedMesh) return true;
    if (o.isInstancedMesh) return tris > 150 && o.count <= (high ? 3500 : 400);
    return tris > 60; };
  let off = 0; game.scene.traverse((o) => { if (o.isMesh && o.castShadow && !keepShadow(o)) { o.castShadow = false; off++; } });
  game.peds.meshes && game.peds.meshes.forEach((m) => { m.castShadow = false; });
  if (r.shadowMap.enabled && !high) { r.shadowMap.type = THREE.PCFShadowMap; const sh = game.env.sun.shadow; sh.mapSize.set(1024, 1024); if (sh.map) { sh.map.dispose(); sh.map = null; } }
  // shadows only need refreshing every other frame on med (sun moves slowly, camera-follow covers the rest)
  r.shadowMap.autoUpdate = false; game._shadowTick = 0;
  // adaptive resolution: keep frame rate up on weaker GPUs
  game._dpr = r.getPixelRatio(); game._dprMax = game._dpr; game._dprMin = Math.max(0.45, game._dpr * 0.5); game._perfT = 0; game._fpsAcc = 0; game._fpsN = 0;
  console.info('perf: shadow casters disabled', off);
}
function perfTick(game, dt) {
  const r = game.renderer;
  if (r.shadowMap.enabled) { game._shadowTick++; if (game.quality === 'high' || game._shadowTick % 2 === 0) r.shadowMap.needsUpdate = true; }
  game._fpsAcc += dt; game._fpsN++; game._perfT += dt;
  if (game._perfT < 1.5) return;
  const fps = game._fpsN / game._fpsAcc; game._perfT = 0; game._fpsAcc = 0; game._fpsN = 0;
  let d = game._dpr;
  if (fps < 45) d = Math.max(game._dprMin, d * (fps < 30 ? 0.8 : 0.9));
  else if (fps > 58) d = Math.min(game._dprMax, d * 1.08);
  // still struggling at minimum resolution: drop shadows entirely; bring them back when there's headroom
  if (fps < 34 && d <= game._dprMin + 0.01 && r.shadowMap.enabled && !game._noShadow) { game._noShadow = true; game.env.sun.castShadow = false; }
  else if (fps > 58 && game._noShadow && d >= game._dprMax - 0.01) { game._noShadow = false; game.env.sun.castShadow = true; }
  if (Math.abs(d - game._dpr) > 0.02) { game._dpr = d; r.setPixelRatio(d); r.setSize(innerWidth, innerHeight); }
}
