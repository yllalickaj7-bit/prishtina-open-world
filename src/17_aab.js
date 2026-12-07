// ============================================================================
// 17 KOLEGJI AAB — the AAB College campus at its real spot (42.6398 N, 21.1120 E,
// Rr. "Elez Berisha", Zona Industriale Prishtinë–Fushë Kosovë). Walk-in ground
// floor: lobby with reception, auditorium, classroom + library, cafeteria.
// ============================================================================
function buildAAB(world, game) {
  if (world.photo) return null;
  const P = GEO.project(42.6398, 21.1120);
  // face the nearest car road, sitting just behind its sidewalk
  let best = null, bd = Infinity;
  for (const e of world.edges) { if (!e.car) continue; const A = world.nodes[e.a]; const t = clamp(((P.x - A.x) * e.ux + (P.z - A.z) * e.uz), 0, e.len);
    const qx = A.x + e.ux * t, qz = A.z + e.uz * t, d = Math.hypot(P.x - qx, P.z - qz); if (d < bd) { bd = d; best = { qx, qz, e }; } }
  const W = 64, D = 36, H = 5.2, TOP = 19;
  let cx = P.x, cz = P.z, yaw = 0;
  if (best && bd < 400) { const e = best.e; let nx = -e.uz, nz = e.ux; if ((P.x - best.qx) * nx + (P.z - best.qz) * nz < 0) { nx = -nx; nz = -nz; }
    const off = e.halfW + (e.sw || 3) + 26 + D / 2; cx = best.qx + nx * off; cz = best.qz + nz * off; yaw = Math.atan2(-nx, -nz); }
  const c = Math.cos(yaw), s = Math.sin(yaw), toW = (lx, lz) => [cx + lx * c + lz * s, cz - lx * s + lz * c];
  let base = -Infinity; for (const [lx, lz] of [[-W / 2, -D / 2], [W / 2, -D / 2], [-W / 2, D / 2 + 24], [W / 2, D / 2 + 24], [0, 0]]) { const [x, z] = toW(lx, lz); base = Math.max(base, terrainH(x, z)); }
  base += 0.05;
  const g = new THREE.Group(); g.position.set(cx, base, cz); g.rotation.y = yaw; world.root.add(g);
  const M = (col, o = {}) => new THREE.MeshStandardMaterial({ color: col, roughness: 0.75, ...o });
  const white = M('#eef0f2', { roughness: 0.55 }), grey = M('#c9ccd1'), dark = M('#2a2d33', { roughness: 0.5 }), wood = M('#8a5a34', { roughness: 0.6 }), blue = M('#0b4f8a', { roughness: 0.4 }), red = M('#c8102e', { roughness: 0.45 });
  const glass = new THREE.MeshStandardMaterial({ color: '#8fb3cc', metalness: 0.7, roughness: 0.08, transparent: true, opacity: 0.38, side: THREE.DoubleSide });
  const col = (lx, lz, w, d, y0, y1, kind = 'interior') => { const [wx, wz] = toW(lx, lz); world.addCollider(world.rectPts(wx, wz, c, -s, w, d), base + y0, base + y1, kind); };
  const box = (lx, lz, w, d, y0, y1, m, kind = 'interior') => { const b = new THREE.Mesh(new THREE.BoxGeometry(w, y1 - y0, d), m); b.position.set(lx, y0 + (y1 - y0) / 2, lz); b.castShadow = b.receiveShadow = true; g.add(b); if (kind) col(lx, lz, w, d, y0, y1, kind); return b; };
  const sign = (txt, w, h, bg, fg, font = 'bold 72px system-ui', glow = 0.35) => { const t = canvasTex(1024, Math.round(1024 * h / w), (cx2, cw, ch) => { cx2.fillStyle = bg; cx2.fillRect(0, 0, cw, ch); cx2.fillStyle = fg; cx2.font = font; cx2.textAlign = 'center'; cx2.textBaseline = 'middle';
    const lines = txt.split('\n'); lines.forEach((l, i) => cx2.fillText(l, cw / 2, ch * (i + 0.5) / lines.length)); });
    const m = new THREE.MeshStandardMaterial({ map: t, emissive: '#ffffff', emissiveMap: t, emissiveIntensity: glow }); world.lampMats.push(m); return new THREE.Mesh(new THREE.PlaneGeometry(w, h), m); };
  // ---- foundation, floors, plaza ----
  box(0, 0, W + 1, D + 1, -4, 0, grey, 'prop');
  const fl = new THREE.Mesh(new THREE.PlaneGeometry(W - 0.6, D - 0.6), M('#9c958a', { roughness: 0.3, metalness: 0.05 })); fl.rotation.x = -Math.PI / 2; fl.position.y = 0.02; fl.receiveShadow = true; g.add(fl);
  const plaza = box(0, D / 2 + 12, W + 8, 24, -4, -0.02, M('#b8b4ac', { roughness: 0.85 }), 'prop'); void plaza;
  for (let i = 0; i < 3; i++) box(0, D / 2 + 24.3 + i * 0.6, W + 8, 0.6, -4, -0.02 - (i + 1) * 0.16, grey, 'prop'); // steps down to the street
  // ---- exterior shell (ground floor) ----
  const T = 0.4, door = 6;
  box(0, -D / 2, W, T, 0, H, white); box(-W / 2, 0, T, D, 0, H, white); box(W / 2, 0, T, D, 0, H, white);
  const seg = (W - door) / 2;
  for (const sx of [-1, 1]) { const lx = sx * (door / 2 + seg / 2); const gp = new THREE.Mesh(new THREE.PlaneGeometry(seg, H - 0.6), glass); gp.position.set(lx, (H - 0.6) / 2 + 0.05, D / 2); g.add(gp); col(lx, D / 2, seg, 0.3, 0, H);
    for (let k = 0; k <= 8; k++) box(lx - seg / 2 + k * seg / 8, D / 2, 0.14, 0.2, 0, H, dark, null); }
  box(0, D / 2, door, T, 3.2, H, white); // lintel over the doors
  // ---- upper floors (solid mass with a glass/white facade) ----
  const fac = canvasTex(512, 512, (x, w, h) => { x.fillStyle = '#f2f3f5'; x.fillRect(0, 0, w, h); for (let r = 0; r < 4; r++) { x.fillStyle = '#1f4f7a'; x.fillRect(0, r * 128 + 22, w, 84); x.fillStyle = 'rgba(255,255,255,.25)'; for (let k = 0; k < 8; k++) x.fillRect(k * 64 + 30, r * 128 + 22, 4, 84); } });
  fac.wrapS = fac.wrapT = THREE.RepeatWrapping; const facM = new THREE.MeshStandardMaterial({ map: fac, roughness: 0.35, metalness: 0.25 });
  const facS = fac.clone(); facS.needsUpdate = true; facS.repeat.set(D / 16, 1); fac.repeat.set(W / 16, 1);
  const up = new THREE.Mesh(new THREE.BoxGeometry(W + 0.6, TOP - H, D + 0.6), [new THREE.MeshStandardMaterial({ map: facS, roughness: 0.35, metalness: 0.25 }), new THREE.MeshStandardMaterial({ map: facS, roughness: 0.35, metalness: 0.25 }), M('#6b6f75'), white, facM, facM]);
  up.position.y = H + (TOP - H) / 2; up.castShadow = up.receiveShadow = true; g.add(up); col(0, 0, W + 0.6, D + 0.6, H, TOP);
  const ceil = new THREE.Mesh(new THREE.PlaneGeometry(W - 0.6, D - 0.6), M('#cfcfcc', { roughness: 0.95 })); ceil.rotation.x = Math.PI / 2; ceil.position.y = H - 0.02; g.add(ceil);
  for (let i = -2; i <= 2; i++) for (let j = -1; j <= 1; j++) { const l = new THREE.Mesh(new THREE.PlaneGeometry(3.2, 0.5), new THREE.MeshBasicMaterial({ color: '#fffbe8' })); l.rotation.x = Math.PI / 2; l.position.set(i * 12, H - 0.05, j * 10); g.add(l); }
  // canopy & signs
  box(0, D / 2 + 3, 16, 6, 4.4, 4.75, white, null); for (const x of [-7.5, 7.5]) box(x, D / 2 + 5.6, 0.35, 0.35, 0, 4.4, dark, 'prop');
  const s1 = sign('KOLEGJI AAB', 14, 1.6, '#0b2f57', '#ffffff', 'bold 110px system-ui', 0.5); s1.position.set(0, 5.6, D / 2 + 0.35); g.add(s1);
  const s1b = sign('KOLEGJI AAB', 14, 1.6, '#0b2f57', '#ffffff', 'bold 110px system-ui', 0.5); s1b.position.set(0, 4.58, D / 2 + 6.02); g.add(s1b);
  for (const [lz, ry] of [[D / 2 + 0.36, 0], [-D / 2 - 0.36, Math.PI]]) { const big = sign('AAB', 18, 5, 'rgba(0,0,0,0)', '#c8102e', 'bold 300px system-ui', 0.6); big.material.transparent = true; big.position.set(0, TOP - 3.5, lz); big.rotation.y = ry; g.add(big); }
  { const sd = sign('AAB', 12, 3.4, 'rgba(0,0,0,0)', '#c8102e', 'bold 300px system-ui', 0.6); sd.material.transparent = true; sd.position.set(W / 2 + 0.36, TOP - 3.5, 0); sd.rotation.y = Math.PI / 2; g.add(sd); }
  // flags, trees, benches on the plaza
  const flagTex = [canvasTex(192, 128, (x, w, h) => { x.fillStyle = '#244aa5'; x.fillRect(0, 0, w, h); x.fillStyle = '#d0a650'; x.beginPath(); x.moveTo(70, 50); x.lineTo(120, 48); x.lineTo(128, 80); x.lineTo(80, 86); x.fill(); x.fillStyle = '#fff'; for (let i = 0; i < 6; i++) { x.beginPath(); x.arc(52 + i * 18, 32 - Math.sin(i / 5 * Math.PI) * 8, 4, 0, TAU); x.fill(); } }),
    canvasTex(192, 128, (x, w, h) => { x.fillStyle = '#0b2f57'; x.fillRect(0, 0, w, h); x.fillStyle = '#fff'; x.font = 'bold 64px system-ui'; x.textAlign = 'center'; x.fillText('AAB', w / 2, 86); }),
    canvasTex(192, 128, (x, w, h) => { x.fillStyle = '#003399'; x.fillRect(0, 0, w, h); x.fillStyle = '#ffcc00'; for (let i = 0; i < 12; i++) { const a = i / 12 * TAU; x.beginPath(); x.arc(w / 2 + Math.cos(a) * 36, h / 2 + Math.sin(a) * 36, 5, 0, TAU); x.fill(); } })];
  flagTex.forEach((t, i) => { const x = 16 + i * 4.5, z = D / 2 + 20.5; box(x, z, 0.14, 0.14, 0, 10, M('#d0d3d8', { metalness: 0.8 }), 'prop');
    const f = new THREE.Mesh(new THREE.PlaneGeometry(2.4, 1.6, 8, 1), new THREE.MeshStandardMaterial({ map: t, side: THREE.DoubleSide, roughness: 0.8 })); f.position.set(x + 1.25, 9.1, z); g.add(f); (game.flags ||= []).push(f); });
  const leaf = M('#4f7d36', { roughness: 0.9 });
  for (const sx of [-1, 1]) for (let k = 0; k < 3; k++) { const x = sx * (14 + k * 8), z = D / 2 + 14; box(x, z, 0.3, 0.3, 0, 2.6, wood, 'prop'); const cr = new THREE.Mesh(new THREE.IcosahedronGeometry(1.9, 1), leaf); cr.position.set(x, 3.9, z); cr.castShadow = true; g.add(cr);
    box(x, z + 4, 3, 0.7, 0, 0.45, wood, 'prop'); }
  // ---- interior partitions ----
  const inner = M('#d8d4cc', { roughness: 0.9 });
  const wallZ = (x, z0, z1, gaps) => { let z = z0; for (const [a, b] of [...gaps, [z1, z1]]) { if (a > z) box(x, (z + a) / 2, 0.25, a - z, 0, H, inner); z = b; } };
  const wallX = (z, x0, x1, gaps) => { let x = x0; for (const [a, b] of [...gaps, [x1, x1]]) { if (a > x) box((x + a) / 2, z, a - x, 0.25, 0, H, inner); x = b; } };
  wallZ(-10, -D / 2, D / 2, [[1, 5]]); wallZ(10, -D / 2, D / 2, [[-8, -4.5], [4, 7.5]]); wallX(0, 10, W / 2, [[19, 22.5]]);
  // door labels
  const lab = (t, x, z, ry) => { const m = sign(t, 3.2, 0.6, '#0b2f57', '#fff', 'bold 120px system-ui', 0.4); m.position.set(x, 4.2, z); m.rotation.y = ry; g.add(m); };
  lab('AUDITORI', -9.85, 3, Math.PI / 2); lab('KLASA 101', 9.85, -6.2, -Math.PI / 2); lab('KAFETERIA', 9.85, 5.7, -Math.PI / 2);
  // ---- lobby ----
  box(0, -9, 8, 1.2, 0, 1.1, wood); box(0, -9, 8.4, 1.5, 1.1, 1.16, white, null); // reception desk
  const motto = sign('KOLEGJI AAB\nCilësi. Lidership. Sukses!', 14, 3.6, '#0b2f57', '#ffffff', 'bold 82px system-ui', 0.45); motto.position.set(0, 2.9, -D / 2 + 0.25); g.add(motto);
  for (const x of [-7, 7]) { box(x, 6, 4, 1.2, 0, 0.45, dark); box(x, 6, 4, 0.2, 0.45, 1.0, dark, null); }
  for (const [x, z] of [[-8.5, -15.5], [8.5, -15.5], [-8.5, 15.5], [8.5, 15.5]]) { box(x, z, 0.8, 0.8, 0, 0.7, M('#ddd'), 'prop'); const p = new THREE.Mesh(new THREE.IcosahedronGeometry(0.75, 1), leaf); p.position.set(x, 1.5, z); g.add(p); }
  { const scr = sign('📅 Orari i provimeve\nAfati i Janarit · Salla 101', 3.6, 2, '#111', '#4cc9f0', 'bold 64px system-ui', 0.7); scr.position.set(-9.85, 2.2, -10); scr.rotation.y = Math.PI / 2; g.add(scr); }
  // stairs (decorative, walkable) up the back-right corner of the lobby
  for (let i = 0; i < 10; i++) box(7.5, -10 - i * 0.6 - 0.6, 3, 0.6, 0, 0.25 + i * 0.25, grey);
  // ---- auditorium (x -32..-10) ----
  { const scr = new THREE.Mesh(new THREE.PlaneGeometry(10, 4.2), new THREE.MeshBasicMaterial({ map: canvasTex(800, 336, (x, w, h) => { x.fillStyle = '#f4f6fb'; x.fillRect(0, 0, w, h); x.fillStyle = '#0b2f57'; x.font = 'bold 56px system-ui'; x.fillText('Hyrje në Shkencat Kompjuterike', 40, 90);
      x.font = '36px system-ui'; x.fillStyle = '#333'; ['• Algoritmet dhe strukturat e të dhënave', '• Rrjetet kompjuterike', '• Inteligjenca artificiale'].forEach((l, i) => x.fillText(l, 60, 170 + i * 52)); x.fillStyle = '#c8102e'; x.fillRect(0, h - 18, w, 18); }) }));
    scr.position.set(-W / 2 + 0.3, 2.8, 0); scr.rotation.y = Math.PI / 2; g.add(scr);
    box(-W / 2 + 3.5, 0, 0.9, 0.9, 0, 1.15, wood); // lectern
    const seatGeo = mergeGeometries([new THREE.BoxGeometry(0.5, 0.1, 0.48).translate(0, 0.02, 0), new THREE.BoxGeometry(0.08, 0.55, 0.5).translate(0.24, 0.3, 0), new THREE.BoxGeometry(0.06, 0.42, 0.06).translate(0, -0.22, 0)]); const seats = []; for (let r = 0; r < 8; r++) for (const side of [-1, 1]) for (let k = 0; k < 9; k++) seats.push([-24 + r * 1.65, side * (2.2 + k * 0.62)]);
    const im = new THREE.InstancedMesh(seatGeo, M('#7a1020', { roughness: 0.8 }), seats.length), MM = new THREE.Matrix4();
    seats.forEach(([x, z], i) => { const lift = (x + 24) * 0.06; im.setMatrixAt(i, MM.makeTranslation(x, 0.45 + lift, z)); }); im.castShadow = true; g.add(im);
    for (let r = 0; r < 8; r++) { const x = -24 + r * 1.65, lift = (x + 24) * 0.06; box(x + 0.15, 0, 1.4, 34.4, 0, lift + 0.02, grey, null); for (const side of [-1, 1]) col(x, side * (2.2 + 4 * 0.62), 0.6, 9 * 0.62, 0, 0.85 + lift, 'prop'); }
  }
  // ---- classroom + library (x 10..32, z -18..0) ----
  { const wb = new THREE.Mesh(new THREE.PlaneGeometry(7, 2.2), new THREE.MeshStandardMaterial({ map: canvasTex(512, 160, (x, w, h) => { x.fillStyle = '#fafafa'; x.fillRect(0, 0, w, h); x.strokeStyle = '#1f4f7a'; x.lineWidth = 4; x.font = '30px system-ui'; x.fillStyle = '#1f4f7a'; x.fillText('E = mc²   ∫ f(x) dx   while (true) {}', 20, 60); x.fillText('Provimi: e Hënë 09:00', 20, 120); }) }));
    wb.position.set(19, 2.3, -D / 2 + 0.25); g.add(wb);
    box(19, -14.5, 2.4, 1, 0, 0.8, wood); // teacher's desk
    for (let r = 0; r < 3; r++) for (let k = 0; k < 4; k++) { const x = 13 + k * 3.4, z = -11 + r * 3.2; box(x, z, 1.4, 0.7, 0, 0.76, M('#d9c7a5')); box(x, z + 0.75, 0.5, 0.5, 0, 0.48, dark); }
    const books = ['#8b1e1e', '#1e4d8b', '#2f6b2f', '#b58b2a', '#5a3d7a', '#333'];
    for (let k = 0; k < 6; k++) { const z = -16.5 + k * 2.6; box(31.2, z, 0.9, 2.3, 0, 2.6, wood); for (let sh = 0; sh < 4; sh++) box(30.85, z, 0.1, 2.1, 0.25 + sh * 0.62, 0.7 + sh * 0.62, M(books[(k + sh) % 6]), null); }
  }
  // ---- cafeteria (x 10..32, z 0..18) ----
  { box(31, 9, 1.2, 14, 0, 1.05, M('#3b2416')); box(31, 9, 1.4, 14.2, 1.05, 1.12, white, null);
    const menu = sign('☕ Espresso 0.80€  ·  Makiato 1.00€\n🥐 Kroasan 0.70€  ·  Burek 1.20€', 9, 2, '#1d1d1d', '#ffd36b', 'bold 56px system-ui', 0.6); menu.position.set(W / 2 - 0.25, 3.4, 9); menu.rotation.y = -Math.PI / 2; g.add(menu);
    for (let k = 0; k < 6; k++) { const x = 14 + (k % 3) * 5, z = 5 + Math.floor(k / 3) * 7; const t = new THREE.Mesh(new THREE.CylinderGeometry(0.75, 0.75, 0.05, 20), white); t.position.set(x, 0.75, z); g.add(t); box(x, z, 0.12, 0.12, 0, 0.75, dark, null); col(x, z, 1.4, 1.4, 0, 0.78, 'prop');
      for (const a of [0, Math.PI / 2, Math.PI, -Math.PI / 2]) box(x + Math.cos(a) * 1.15, z + Math.sin(a) * 1.15, 0.45, 0.45, 0, 0.46, red, null); }
  }
  // lights
  for (const [x, z] of [[0, 0], [-21, 0], [21, -9], [21, 9]]) { const l = new THREE.PointLight('#fff2dc', 9, 24, 1.6); l.position.set(x, H - 0.6, z); g.add(l); }
  // students hanging around inside
  const tints = ['#ffd7c2', '#c2d8ff', '#e6ffd0', '#ffe9a8', '#e0d0ff', '#ffc8d8'];
  [[-3, 4, Math.PI], [3.5, 3, -2.5], [0, -7.2, 0], [15, 6, 0.8], [20, 12, -2], [-20, 6, -Math.PI / 2], [-18, -5, -Math.PI / 2], [16, -8, Math.PI]].forEach(([x, z, ry], i) => {
    const r = makeSkinnedHuman(i % 2 ? 'female' : 'male', new THREE.Color(tints[i % tints.length])); if (!r) return; r.root.position.set(x, 0.03 + (x < -10 ? (x + 24) * 0.06 : 0), z); r.root.rotation.y = ry; g.add(r.root); game.staticRigs.push(r); });
  g.traverse((o) => { if (o.isMesh && o.material !== glass) { o.castShadow = o.castShadow || false; o.receiveShadow = true; } });
  const entrance = toW(0, D / 2 + 9), inside = toW(0, 8);
  const info = { name: 'Kolegji AAB', x: cx, z: cz, yaw, entrance: { x: entrance[0], z: entrance[1] }, inside: { x: inside[0], z: inside[1] }, base };
  (world.data.landmarks ||= []).push({ id: 'aab', name: 'Kolegji AAB', x: cx, z: cz, kind: 'aab', skipModel: true });
  return info;
}

// ---------------- sky extras: night fireworks over the square, hot-air balloons by day ----------------
class SkyExtras {
  constructor(game) {
    this.g = game; const sc = game.scene; this.R = mulberry32(77); this.t = 0;
    this.bursts = []; for (let i = 0; i < 6; i++) { const n = 160, geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 3), 3));
      const m = new THREE.PointsMaterial({ size: 4.5, color: '#ffffff', transparent: true, opacity: 1, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false, sizeAttenuation: true });
      const p = new THREE.Points(geo, m); p.frustumCulled = false; p.visible = false; sc.add(p); this.bursts.push({ p, v: new Float32Array(n * 3), life: 0, n }); }
    this.balloons = []; const cols = [['#c1121f', '#111111'], ['#f4a261', '#2a9d8f'], ['#244aa5', '#ffd166'], ['#e63946', '#f1faee']];
    for (let i = 0; i < 4; i++) { const g = new THREE.Group(); const pts = []; for (let k = 0; k <= 16; k++) { const a = k / 16 * Math.PI; pts.push(new THREE.Vector2(Math.sin(a) * 9 * (k < 13 ? 1 : 1 - (k - 13) / 6), -Math.cos(a) * 11)); }
      const geo = new THREE.LatheGeometry(pts, 24), c = new Float32Array(geo.attributes.position.count * 3), A = new THREE.Color(cols[i][0]), B = new THREE.Color(cols[i][1]);
      for (let v = 0; v < geo.attributes.position.count; v++) { const x = geo.attributes.position.getX(v), z = geo.attributes.position.getZ(v), seg = Math.floor(((Math.atan2(z, x) + Math.PI) / TAU) * 12) % 2; (seg ? A : B).toArray(c, v * 3); }
      geo.setAttribute('color', new THREE.BufferAttribute(c, 3)); const env = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.7, side: THREE.DoubleSide })); env.castShadow = true; g.add(env);
      const bk = new THREE.Mesh(new THREE.BoxGeometry(2.2, 1.4, 2.2), new THREE.MeshStandardMaterial({ color: '#7a4a25' })); bk.position.y = -14.5; g.add(bk);
      for (const [x, z] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) { const r = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 3.6), new THREE.MeshStandardMaterial({ color: '#333' })); r.position.set(x, -12.2, z); g.add(r); }
      const flame = new THREE.Mesh(new THREE.ConeGeometry(0.5, 2.2, 10), new THREE.MeshBasicMaterial({ color: '#ffb24a', toneMapped: false })); flame.position.y = -12.6; g.add(flame);
      sc.add(g); this.balloons.push({ g, flame, a: i / 4 * TAU, r: 500 + i * 260, h: 170 + i * 35, w: 0.004 + i * 0.0015 }); }
  }
  boom(x, y, z) {
    const b = this.bursts.find((o) => o.life <= 0); if (!b) return; const R = this.R, pa = b.p.geometry.attributes.position.array, sp = 14 + R() * 10;
    for (let i = 0; i < b.n; i++) { const u = R() * 2 - 1, th = R() * TAU, s = Math.sqrt(1 - u * u); b.v[i * 3] = s * Math.cos(th) * sp; b.v[i * 3 + 1] = u * sp; b.v[i * 3 + 2] = s * Math.sin(th) * sp; pa[i * 3] = x; pa[i * 3 + 1] = y; pa[i * 3 + 2] = z; }
    b.p.material.color.setHSL(R(), 0.9, 0.6); b.life = 2.4; b.p.visible = true; b.p.geometry.attributes.position.needsUpdate = true;
    const d = this.g.camera.position.distanceTo(new THREE.Vector3(x, y, z)); if (d < 900 && this.g.audio.thud) setTimeout(() => this.g.audio.thud(), d / 343 * 1000);
  }
  update(dt) {
    const g = this.g, env = g.env, night = env.hour < 5.5 || env.hour > 20.2; this.t += dt;
    if (night && !g.world.photo) { this.next = (this.next ?? 0) - dt; if (this.next <= 0) { this.next = 0.6 + this.R() * 1.6; const gy = terrainH(0, 0); this.boom((this.R() - 0.5) * 120, gy + 90 + this.R() * 50, (this.R() - 0.5) * 120); } }
    for (const b of this.bursts) { if (b.life <= 0) continue; b.life -= dt; const pa = b.p.geometry.attributes.position.array;
      for (let i = 0; i < b.n; i++) { b.v[i * 3 + 1] -= 6 * dt; b.v[i * 3] *= 0.985; b.v[i * 3 + 1] *= 0.985; b.v[i * 3 + 2] *= 0.985; pa[i * 3] += b.v[i * 3] * dt; pa[i * 3 + 1] += b.v[i * 3 + 1] * dt; pa[i * 3 + 2] += b.v[i * 3 + 2] * dt; }
      b.p.geometry.attributes.position.needsUpdate = true; b.p.material.opacity = clamp(b.life / 1.2, 0, 1); if (b.life <= 0) b.p.visible = false; }
    for (const bl of this.balloons) { bl.a += bl.w * dt; const x = Math.cos(bl.a) * bl.r - 200, z = Math.sin(bl.a) * bl.r + 300; bl.g.position.set(x, terrainH(x, z) * 0.3 + bl.h + Math.sin(this.t * 0.2 + bl.r) * 6, z);
      bl.g.visible = !night; bl.flame.visible = Math.sin(this.t * 0.7 + bl.r) > 0.6; }
  }
}
