// ============================================================================
// 16 MORE — hit feedback (floating damage, NPC health bars), Dardanian artifact
// collectibles, street furniture & special buildings, the "Pista e Prishtinës"
// circuit with a 5-racer race (cars or on foot), and race guidance arrow.
// ============================================================================

// ---------------- floating damage numbers & NPC health bars ----------------
class HitFX {
  constructor(scene) {
    this.scene = scene; this.texts = []; this.bars = []; this.cache = new Map();
    for (let i = 0; i < 24; i++) { const s = new THREE.Sprite(new THREE.SpriteMaterial({ transparent: true, depthTest: false })); s.visible = false; s.renderOrder = 20; scene.add(s); this.texts.push({ s, t: 0, vy: 0 }); }
    for (let i = 0; i < 10; i++) { const c = document.createElement('canvas'); c.width = 128; c.height = 18; const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
      const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false })); s.scale.set(1.0, 0.14, 1); s.visible = false; s.renderOrder = 19; scene.add(s); this.bars.push({ s, c, tex, ref: null, t: 0, last: -1 }); }
  }
  texFor(str, col) { const k = str + col; let t = this.cache.get(k); if (!t) { t = canvasTex(128, 64, (g, w, h) => { g.font = 'bold 44px system-ui'; g.textAlign = 'center'; g.lineWidth = 6; g.strokeStyle = 'rgba(0,0,0,.8)'; g.strokeText(str, w / 2, 46); g.fillStyle = col; g.fillText(str, w / 2, 46); }); this.cache.set(k, t); } return t; }
  number(x, y, z, dmg, kill = false) {
    const it = this.texts.find((q) => q.t <= 0) || this.texts[0]; it.s.material.map = this.texFor(kill ? '☠ ' + Math.round(dmg) : '-' + Math.round(dmg), kill ? '#ff4d4d' : dmg >= 40 ? '#ffb703' : '#ffffff'); it.s.material.needsUpdate = true;
    it.s.position.set(x + (Math.random() - .5) * 0.4, y, z + (Math.random() - .5) * 0.4); it.s.scale.set(1.1, 0.55, 1); it.s.visible = true; it.t = 1.1; it.vy = 1.6;
  }
  bar(ref, hp) {
    let b = this.bars.find((q) => q.ref === ref) || this.bars.find((q) => q.t <= 0) || this.bars[0]; b.ref = ref; b.t = 3.5;
    if (b.last !== Math.round(hp)) { const g = b.c.getContext('2d'); g.clearRect(0, 0, 128, 18); g.fillStyle = 'rgba(0,0,0,.7)'; g.fillRect(0, 0, 128, 18); g.fillStyle = hp > 50 ? '#2ecc71' : hp > 25 ? '#f1c40f' : '#e74c3c'; g.fillRect(3, 3, Math.max(0, hp) / 100 * 122, 12); b.tex.needsUpdate = true; b.last = Math.round(hp); }
  }
  update(dt) {
    for (const it of this.texts) { if (it.t <= 0) continue; it.t -= dt; it.s.position.y += it.vy * dt; it.vy *= 0.96; it.s.material.opacity = Math.min(1, it.t * 2); if (it.t <= 0) it.s.visible = false; }
    for (const b of this.bars) { if (b.t <= 0 || !b.ref) { b.s.visible = false; continue; } b.t -= dt; const r = b.ref;
      if (r.active === false || r.dead) { b.t = 0; b.s.visible = false; continue; }
      b.s.visible = true; b.s.position.set(r.x ?? r.pos.x, (r.y ?? r.pos.y) + (r.state === 3 ? 0.7 : 2.15), r.z ?? r.pos.z); }
  }
}

// ---------------- artifacts: 30 Dardanian / Illyrian finds hidden around the city ----------------
const ARTIFACT_NAMES = ['Hyjnesha në Fron', 'Monedhë dardane', 'Amforë romake', 'Mozaik i Ulpianës', 'Shpatë ilire', 'Fibulë bronzi', 'Tegulë romake', 'Kupë ceramike', 'Maskë ari', 'Unazë argjendi',
  'Llambë vaji', 'Kokë shtatoreje', 'Mbishkrim latin', 'Byzylyk ilir', 'Ikonë bizantine', 'Shtizë bronzi', 'Vazo pikture', 'Helmetë ilire', 'Medalion ari', 'Statujë e Dardanisë',
  'Plis i bardhë', 'Çifteli e vjetër', 'Lahutë', 'Qilim i Rugovës', 'Xhubletë', 'Kamë e argjendtë', 'Filxhan osman', 'Ibrik bakri', 'Kandil xhamie', 'Dorëshkrim i vjetër',
  'Monedhë e Gentit', 'Vulë Kastriotësh', 'Shqiponjë bronzi', 'Gur varri ilir', 'Kryq bizantin', 'Kambanë bronzi', 'Mozaik i Hyjneshës', 'Shufër ari', 'Kurorë mbretërore', 'Libri i Buzukut (kopje)',
  'Radio e vjetër', 'Kamerë filmi', 'Biletë treni 1936', 'Pllakë Ulpiane', 'Enë neolitike', 'Rrokë guri', 'Fishek i vjetër', 'Gramafon', 'Orë xhepi', 'Telefon me disk'];
class Artifacts {
  constructor(game) {
    this.g = game; this.list = []; this.found = new Set(); try { this.found = new Set(JSON.parse(localStorage.getItem('pow-artifacts') || '[]')); } catch (e) { /* ignore */ }
    const w = game.world, R = mulberry32(1389), gold = new THREE.MeshStandardMaterial({ color: '#d4a017', metalness: 0.85, roughness: 0.25, emissive: '#7a5200', emissiveIntensity: 0.7 });
    const stone = new THREE.MeshStandardMaterial({ color: '#b9b2a4', roughness: 0.9 }), clay = new THREE.MeshStandardMaterial({ color: '#b5653a', roughness: 0.8 });
    const shapes = [() => { const g = new THREE.Group(); const b = new THREE.Mesh(new THREE.ConeGeometry(0.16, 0.42, 14), clay); b.position.y = 0.21; g.add(b); const h = new THREE.Mesh(new THREE.SphereGeometry(0.07, 12, 8), clay); h.position.y = 0.46; g.add(h); return g; }, // Goddess on the Throne silhouette
      () => { const g = new THREE.Group(); const v = new THREE.Mesh(new THREE.LatheGeometry([[0, 0], [0.12, 0.02], [0.18, 0.2], [0.1, 0.42], [0.06, 0.5], [0.09, 0.54]].map(([x, y]) => new THREE.Vector2(x, y)), 16), clay); g.add(v); return g; },
      () => { const g = new THREE.Group(); const c = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.16, 0.03, 24), gold); c.rotation.x = Math.PI / 2; c.position.y = 0.25; g.add(c); return g; },
      () => { const g = new THREE.Group(); const s = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.6, 0.02), gold); s.position.y = 0.35; g.add(s); const gd = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.04, 0.04), gold); gd.position.y = 0.12; g.add(gd); return g; },
      () => { const g = new THREE.Group(); const p = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.14, 0.14, 20), new THREE.MeshStandardMaterial({ color: '#f4f1ea', roughness: 1 })); p.position.y = 0.1; g.add(p); return g; }, // plis
      () => { const g = new THREE.Group(), wd = new THREE.MeshStandardMaterial({ color: '#7b4a22', roughness: 0.5 }); const b = new THREE.Mesh(new THREE.SphereGeometry(0.12, 14, 10), wd); b.scale.set(1, 1.4, 0.5); b.position.y = 0.15; g.add(b);
        const n = new THREE.Mesh(new THREE.BoxGeometry(0.035, 0.5, 0.025), wd); n.position.y = 0.5; g.add(n); return g; }, // çifteli
      () => { const g = new THREE.Group(); const h = new THREE.Mesh(new THREE.SphereGeometry(0.15, 16, 10, 0, TAU, 0, Math.PI / 2), new THREE.MeshStandardMaterial({ color: '#a06a2c', metalness: 0.8, roughness: 0.35 })); h.position.y = 0.05; g.add(h); return g; }, // helmet
      () => { const g = new THREE.Group(); const t = new THREE.Mesh(new THREE.TorusKnotGeometry(0.1, 0.03, 48, 8), gold); t.position.y = 0.2; g.add(t); return g; }];
    const edges = w.edges.filter((e) => e.cls !== 'raceway');
    const spots = []; // a few hidden inside buildings you can enter
    const inRoom = (o, lx, lz) => { const c = Math.cos(o.yaw), s = Math.sin(o.yaw); return [o.x + lx * c + lz * s, o.z - lx * s + lz * c]; };
    for (const it of game.interiors || []) spots.push(inRoom({ x: it.x, z: it.z, yaw: it.group.rotation.y }, 5, -3));
    if (game.aab) for (const [lx, lz] of [[-28, 14], [28, -16], [28, 15], [0, -15]]) spots.push(inRoom(game.aab, lx, lz));
    let i = 0; const mk = (x, z, y0 = null) => {
      const grp = new THREE.Group(); const ped = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.38, 0.8, 16), stone); ped.position.y = 0.4; grp.add(ped);
      const art = shapes[i % shapes.length](); art.position.y = 0.8; grp.add(art);
      const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 30, 6), new THREE.MeshBasicMaterial({ color: '#ffd36b', transparent: true, opacity: 0.25, toneMapped: false })); beam.position.y = 15; beam.visible = y0 === null; grp.add(beam);
      grp.traverse((o) => { if (o.isMesh) o.castShadow = true; }); game.scene.add(grp);
      const id = 'a' + i; this.list.push({ id, name: ARTIFACT_NAMES[i % ARTIFACT_NAMES.length] + (i >= ARTIFACT_NAMES.length ? ' II' : ''), x, z, y0, grp, art, found: this.found.has(id) }); i++; };
    const T0 = 160 - spots.length;
    for (let t = 0; i < T0 && t < 12000 && edges.length; t++) {
      const e = edges[(R() * edges.length) | 0], A = w.nodes[e.a]; const r = Math.hypot(A.x, A.z); if (r > 4400) continue;
      const s = R() * e.len, side = R() < 0.5 ? 1 : -1, off = e.halfW + (e.sw || 0) + 1.5 + R() * 6, x = A.x + e.ux * s - e.uz * side * off, z = A.z + e.uz * s + e.ux * side * off;
      if (w.pointInBuilding(x, z) || Math.abs(w.groundAt(x, z, 1e4, 0) - terrainH(x, z)) > 0.4) continue;
      if (this.list.some((o) => Math.abs(o.x - x) + Math.abs(o.z - z) < 60)) continue;
      mk(x, z);
    }
    for (const [x, z] of spots) mk(x, z, game.aab && Math.hypot(x - game.aab.x, z - game.aab.z) < 60 ? game.aab.base : terrainH(x, z));
    for (const a of this.list) a.grp.visible = !a.found;
  }
  update(dt) {
    const g = this.g, T = g.camRig.targetInfo(g.active), t = g.time;
    for (const a of this.list) {
      if (a.found) continue; const near = Math.abs(a.x - T.x) + Math.abs(a.z - T.z) < 350; a.grp.visible = near; if (!near) continue;
      const gy = a.y0 ?? terrainH(a.x, a.z); a.grp.position.set(a.x, gy, a.z); a.art.rotation.y = t * 1.2; a.art.position.y = 0.85 + Math.sin(t * 2 + a.x) * 0.06;
      if (Math.hypot(a.x - T.x, a.z - T.z) < 1.6 && Math.abs(T.y - gy) < 3) {
        a.found = true; a.grp.visible = false; this.found.add(a.id); try { localStorage.setItem('pow-artifacts', JSON.stringify([...this.found])); } catch (e) { /* ignore */ }
        g.combat.toast(`🏺 ${a.name} — ${this.found.size}/${this.list.length} artefakte`); g.audio.blip(1320, 0.2); setTimeout(() => g.audio.blip(1760, 0.25), 140);
      }
    }
  }
  count() { return [this.list.filter((a) => a.found).length, this.list.length]; }
}

// ---------------- street furniture: bus stops, kiosks, billboards, bins, hydrants, flags, fountain ----------------
function buildStreetProps(world, game) {
  if (world.photo) return;
  const R = mulberry32(4242), m = new THREE.Matrix4(), q = new THREE.Quaternion(), p = new THREE.Vector3(), s = new THREE.Vector3(1, 1, 1), up = new THREE.Vector3(0, 1, 0), root = world.root;
  const bins = [], hyd = [], stops = [], kiosks = [], boards = [];
  for (const e of world.edges) {
    if (!e.car || !(e.sw > 0)) continue; const A = world.nodes[e.a], yaw = Math.atan2(e.ux, e.uz);
    for (let t = e.trimA + 12; t < e.len - e.trimB - 6; t += 22 + R() * 30) {
      const side = R() < 0.5 ? 1 : -1, off = e.halfW + e.sw - 0.5, x = A.x + e.ux * t - e.uz * side * off, z = A.z + e.uz * t + e.ux * side * off; const k = R();
      if (k < 0.35) bins.push([x, z, yaw]); else if (k < 0.5) hyd.push([x, z, yaw]);
      else if (k < 0.56 && (e.cls === 'primary' || e.cls === 'secondary')) stops.push([x - e.uz * side * -0.6, z + e.ux * side * -0.6, yaw + (side > 0 ? Math.PI : 0)]);
      else if (k < 0.6) kiosks.push([A.x + e.ux * t - e.uz * side * (off + 2.5), A.z + e.uz * t + e.ux * side * (off + 2.5), yaw + (side > 0 ? -Math.PI / 2 : Math.PI / 2)]);
      else if (k < 0.63 && e.cls === 'primary') boards.push([A.x + e.ux * t - e.uz * side * (off + 4), A.z + e.uz * t + e.ux * side * (off + 4), yaw + (side > 0 ? -Math.PI / 2 : Math.PI / 2)]);
    }
  }
  const filt = (arr, r) => arr.filter(([x, z]) => !world.pointInBuilding(x, z) && Math.hypot(x, z) < 3000).slice(0, r);
  const inst = (geo, matl, arr, cb) => { const im = new THREE.InstancedMesh(geo, matl, Math.max(1, arr.length)); arr.forEach(([x, z, yaw], i) => { q.setFromAxisAngle(up, yaw); p.set(x, terrainH(x, z) + 0.2, z); im.setMatrixAt(i, m.compose(p, q, s)); if (cb) cb(im, i); });
    im.count = arr.length; im.castShadow = true; im.receiveShadow = true; im.computeBoundingSphere(); root.add(im); return im; };
  const B = (w, h, d, x, y, z) => new THREE.BoxGeometry(w, h, d).translate(x, y, z);
  inst(mergeGeometries([new THREE.CylinderGeometry(0.28, 0.24, 0.9, 12).translate(0, 0.45, 0), new THREE.CylinderGeometry(0.3, 0.3, 0.06, 12).translate(0, 0.92, 0)]), new THREE.MeshStandardMaterial({ color: '#2f5d3a', roughness: 0.6, metalness: 0.3 }), filt(bins, 1500));
  inst(mergeGeometries([new THREE.CylinderGeometry(0.11, 0.13, 0.7, 10).translate(0, 0.35, 0), new THREE.SphereGeometry(0.12, 10, 6, 0, TAU, 0, Math.PI / 2).translate(0, 0.7, 0), new THREE.CylinderGeometry(0.05, 0.05, 0.36, 8).rotateZ(Math.PI / 2).translate(0, 0.5, 0)]), new THREE.MeshStandardMaterial({ color: '#c1121f', roughness: 0.5, metalness: 0.4 }), filt(hyd, 700));
  const glass = new THREE.MeshStandardMaterial({ color: '#a9c6d6', transparent: true, opacity: 0.35, roughness: 0.1, metalness: 0.3 }), frame = new THREE.MeshStandardMaterial({ color: '#3a3f45', metalness: 0.6, roughness: 0.4 });
  const st = filt(stops, 260);
  inst(mergeGeometries([B(3.6, 0.08, 1.6, 0, 2.5, 0), B(0.08, 2.5, 0.08, -1.75, 1.25, -0.7), B(0.08, 2.5, 0.08, 1.75, 1.25, -0.7), B(0.08, 2.5, 0.08, -1.75, 1.25, 0.7), B(0.08, 2.5, 0.08, 1.75, 1.25, 0.7), B(3.0, 0.08, 0.45, 0, 0.5, -0.5)]), frame, st);
  inst(mergeGeometries([B(3.5, 2.3, 0.03, 0, 1.3, -0.78), B(0.03, 2.3, 1.4, -1.74, 1.3, 0)]), glass, st);
  for (const [x, z, yaw] of st) { const gx = terrainH(x, z); world.addCollider(world.rectPts(x - Math.sin(yaw) * 0.78, z - Math.cos(yaw) * 0.78, Math.cos(yaw), -Math.sin(yaw), 3.5, 0.2), gx - 0.3, gx + 2.5, 'prop'); }
  const ks = filt(kiosks, 140); const kcols = ['#e63946', '#f4a261', '#2a9d8f', '#457b9d', '#e9c46a'];
  inst(mergeGeometries([B(2.4, 2.4, 1.8, 0, 1.2, 0)]), new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.6 }), ks, (im, i) => im.setColorAt(i, new THREE.Color(kcols[i % kcols.length])));
  inst(mergeGeometries([B(2.7, 0.12, 2.4, 0, 2.5, 0.25), B(2.0, 0.9, 0.05, 0, 1.4, 0.92)]), new THREE.MeshStandardMaterial({ color: '#f1f1ef', roughness: 0.5 }), ks);
  for (const [x, z, yaw] of ks) { const gx = terrainH(x, z); world.addCollider(world.rectPts(x, z, Math.cos(yaw), -Math.sin(yaw), 2.4, 1.8), gx - 0.3, gx + 2.5, 'prop'); }
  // billboards with Albanian ads
  const ads = ['KOSOVA — BLUE IS THE NEW BLACK', 'PEJA · Uji natyral', 'BIRRA PEJA', 'FLIQ & PITE — ÇDO DITË', 'IPKO 5G', 'VALA · Interneti i shpejtë', 'PRISHTINA FILM FESTIVAL', 'SUNNY HILL FESTIVAL', 'MAKIATO 1€'];
  const bb = filt(boards, 60); bb.forEach(([x, z, yaw], i) => {
    const tex = canvasTex(512, 256, (g, w, h) => { const hue = (i * 47) % 360; const gr = g.createLinearGradient(0, 0, w, h); gr.addColorStop(0, `hsl(${hue},70%,45%)`); gr.addColorStop(1, `hsl(${(hue + 60) % 360},70%,25%)`);
      g.fillStyle = gr; g.fillRect(0, 0, w, h); g.fillStyle = '#fff'; g.font = 'bold 46px system-ui'; g.textAlign = 'center'; const t = ads[i % ads.length]; const parts = t.split(' — ');
      g.fillText(parts[0], w / 2, parts[1] ? 110 : 145); if (parts[1]) { g.font = '600 32px system-ui'; g.fillText(parts[1], w / 2, 170); } });
    const gp = new THREE.Group(), gy = terrainH(x, z); gp.position.set(x, gy, z); gp.rotation.y = yaw;
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.22, 6, 10), frame); pole.position.y = 3; gp.add(pole);
    const board = new THREE.Mesh(new THREE.PlaneGeometry(8, 4), new THREE.MeshStandardMaterial({ map: tex, roughness: 0.6, emissive: '#ffffff', emissiveMap: tex, emissiveIntensity: 0.0 })); board.position.set(0, 7.5, 0.25); gp.add(board); world.lampMats.push(board.material);
    const back = new THREE.Mesh(new THREE.BoxGeometry(8.2, 4.2, 0.3), frame); back.position.set(0, 7.5, 0.05); gp.add(back);
    gp.traverse((o) => { if (o.isMesh) o.castShadow = true; }); root.add(gp);
  });
  // flags of Kosovo & Albania + a fountain at Skanderbeg Square
  const [fx, fz] = game.spawnAt(-6, 7), flagTex = (k) => canvasTex(192, 128, (g, w, h) => { if (k) { g.fillStyle = '#e41e20'; g.fillRect(0, 0, w, h); g.fillStyle = '#111'; g.beginPath(); g.ellipse(w / 2, h / 2, 34, 40, 0, 0, TAU); g.fill(); }
    else { g.fillStyle = '#244aa5'; g.fillRect(0, 0, w, h); g.fillStyle = '#d0a650'; g.beginPath(); g.moveTo(70, 50); g.lineTo(125, 48); g.lineTo(130, 80); g.lineTo(80, 92); g.closePath(); g.fill(); g.fillStyle = '#fff'; for (let i = 0; i < 6; i++) { g.beginPath(); g.arc(58 + i * 15, 36 - Math.sin(i / 5 * Math.PI) * 6, 4, 0, TAU); g.fill(); } } });
  [0, 1].forEach((k) => { const gx = fx + k * 4, gz = fz, gy = terrainH(gx, gz); const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.08, 12, 8), frame); pole.position.set(gx, gy + 6, gz); root.add(pole);
    const fl = new THREE.Mesh(new THREE.PlaneGeometry(2.4, 1.6, 12, 1), new THREE.MeshStandardMaterial({ map: flagTex(k), side: THREE.DoubleSide, roughness: 0.8 })); fl.position.set(gx + 1.25, gy + 11, gz); root.add(fl); game.flags = (game.flags || []).concat(fl); });
  const [ox, oz] = game.spawnAt(-28, 0), oy = terrainH(ox, oz);
  const basin = new THREE.Mesh(new THREE.CylinderGeometry(4, 4.3, 0.7, 40, 1, true), new THREE.MeshStandardMaterial({ color: '#cfc8b8', roughness: 0.8, side: THREE.DoubleSide })); basin.position.set(ox, oy + 0.35, oz); root.add(basin);
  const water = new THREE.Mesh(new THREE.CircleGeometry(3.9, 40), new THREE.MeshStandardMaterial({ color: '#3f7f9f', roughness: 0.05, metalness: 0.3, transparent: true, opacity: 0.85 })); water.rotation.x = -Math.PI / 2; water.position.set(ox, oy + 0.55, oz); root.add(water);
  const jet = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.3, 2.5, 10, 1, true), new THREE.MeshStandardMaterial({ color: '#dff3ff', transparent: true, opacity: 0.55, roughness: 0.1 })); jet.position.set(ox, oy + 1.8, oz); root.add(jet); game.fountain = jet;
  world.addCollider(world.rectPts(ox, oz, 1, 0, 8.4, 8.4), oy - 0.3, oy + 0.7, 'prop');
}

// ---------------- circuit + 5-racer race ----------------
const TRACK_CTRL = [[-2380, -880], [-2150, -820], [-1980, -700], [-2010, -520], [-2200, -470], [-2310, -560], [-2480, -460], [-2700, -540], [-2760, -730], [-2620, -900]];
function trackRoad() { const pts = []; const c = new THREE.CatmullRomCurve3(TRACK_CTRL.map(([x, z]) => new THREE.Vector3(x, 0, z)), true, 'centripetal'); for (const v of c.getSpacedPoints(90)) pts.push(v.x, v.z); return { name: 'Pista e Prishtinës', cls: 'raceway', width: 16, oneway: false, pts }; }
class Circuit {
  constructor(game) {
    this.g = game; const curve = this.curve = new THREE.CatmullRomCurve3(TRACK_CTRL.map(([x, z]) => new THREE.Vector3(x, 0, z)), true, 'centripetal'); this.len = curve.getLength();
    this.samples = curve.getSpacedPoints(600).slice(0, 600); this.N = this.samples.length; this.mode = null; this.racers = [];
    const s0 = this.samples[0], s1 = this.samples[3]; this.startYaw = Math.atan2(s1.x - s0.x, s1.z - s0.z);
    this.pad = { x: s0.x - Math.cos(this.startYaw) * 14, z: s0.z + Math.sin(this.startYaw) * 14 };
    const [px, pz] = game.spawnAt(-16, 10); this.portal = { x: px, z: pz };
    this.decor(); this.el = document.createElement('div'); this.el.className = 'panel'; this.el.style.cssText = 'top:110px;left:50%;transform:translateX(-50%);display:none;z-index:4;min-width:230px;font-weight:600'; document.body.appendChild(this.el);
  }
  decor() {
    const g = this.g, sc = g.scene; if (g.world.photo) return;
    // start/finish gantry, grandstand, tyre walls
    const s0 = this.samples[0], y0 = terrainH(s0.x, s0.z), gant = new THREE.Group(); gant.position.set(s0.x, y0, s0.z); gant.rotation.y = this.startYaw + Math.PI / 2;
    const steel = mat('#2b2d31', { metalness: 0.7, roughness: 0.4 }); for (const x of [-9.5, 9.5]) { const p = new THREE.Mesh(new THREE.BoxGeometry(0.6, 7, 0.6), steel); p.position.set(x, 3.5, 0); gant.add(p); }
    const ban = canvasTex(1024, 128, (c, w, h) => { c.fillStyle = '#111'; c.fillRect(0, 0, w, h); c.fillStyle = '#ffcf4a'; c.font = 'bold 84px system-ui'; c.textAlign = 'center'; c.fillText('PRISHTINA GRAND PRIX', w / 2, 96); });
    const bm = new THREE.Mesh(new THREE.BoxGeometry(19.6, 1.6, 0.4), new THREE.MeshStandardMaterial({ map: ban, emissive: '#ffffff', emissiveMap: ban, emissiveIntensity: 0.25 })); bm.position.y = 7.2; gant.add(bm);
    const chk = canvasTex(256, 32, (c, w, h) => { for (let i = 0; i < 16; i++) for (let j = 0; j < 2; j++) { c.fillStyle = (i + j) % 2 ? '#fff' : '#111'; c.fillRect(i * 16, j * 16, 16, 16); } });
    const line = new THREE.Mesh(new THREE.PlaneGeometry(16, 2), new THREE.MeshStandardMaterial({ map: chk, polygonOffset: true, polygonOffsetFactor: -8 })); line.rotation.x = -Math.PI / 2; line.position.y = 0.12; gant.add(line);
    sc.add(gant);
    { // half-way finish arch for the foot sprint
      const h = this.samples[this.N >> 1], h2 = this.samples[(this.N >> 1) + 3], hy = terrainH(h.x, h.z), fa = new THREE.Group(); fa.position.set(h.x, hy, h.z); fa.rotation.y = Math.atan2(h2.x - h.x, h2.z - h.z) + Math.PI / 2;
      const ib = canvasTex(1024, 128, (c, w2, h3) => { c.fillStyle = '#1d3557'; c.fillRect(0, 0, w2, h3); c.fillStyle = '#fff'; c.font = 'bold 80px system-ui'; c.textAlign = 'center'; c.fillText('🏃 FINISH — SPRINT', w2 / 2, 94); });
      for (const x of [-9.5, 9.5]) { const p = new THREE.Mesh(new THREE.CylinderGeometry(0.35, 0.35, 6, 10), mat('#e63946')); p.position.set(x, 3, 0); fa.add(p); }
      const fb = new THREE.Mesh(new THREE.BoxGeometry(19.4, 1.4, 0.3), new THREE.MeshStandardMaterial({ map: ib, emissive: '#ffffff', emissiveMap: ib, emissiveIntensity: 0.25 })); fb.position.y = 6.2; fa.add(fb);
      const l2 = new THREE.Mesh(new THREE.PlaneGeometry(16, 2), new THREE.MeshStandardMaterial({ map: chk, polygonOffset: true, polygonOffsetFactor: -8 })); l2.rotation.x = -Math.PI / 2; l2.position.y = 0.12; fa.add(l2); sc.add(fa);
    }
    const stand = new THREE.Group(); const sx = s0.x + Math.cos(this.startYaw) * 22, sz = s0.z - Math.sin(this.startYaw) * 22; stand.position.set(sx, terrainH(sx, sz), sz); stand.rotation.y = this.startYaw;
    for (let r = 0; r < 6; r++) { const st = new THREE.Mesh(new THREE.BoxGeometry(40, 0.6, 1.6), mat(r % 2 ? '#c1121f' : '#1d3557')); st.position.set(0, 0.6 + r * 0.6, -r * 1.4); stand.add(st); }
    const roof = new THREE.Mesh(new THREE.BoxGeometry(42, 0.3, 10), steel); roof.position.set(0, 6, -3.5); stand.add(roof); stand.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } }); sc.add(stand);
    g.world.addCollider(g.world.rectPts(sx, sz, Math.cos(this.startYaw), -Math.sin(this.startYaw), 40, 9), terrainH(sx, sz) - 0.5, terrainH(sx, sz) + 4, 'prop');
    const tyres = [], curbs = []; for (let i = 0; i < this.N; i += 2) { const a = this.samples[i], b = this.samples[(i + 1) % this.N], dx = b.x - a.x, dz = b.z - a.z, l = Math.hypot(dx, dz) || 1, nx = -dz / l, nz = dx / l;
      for (const s of [-1, 1]) { tyres.push([a.x + nx * s * 11, a.z + nz * s * 11]); curbs.push([a.x + nx * s * 8.4, a.z + nz * s * 8.4, Math.atan2(dx, dz), (i / 2) % 2]); } }
    const tm = new THREE.InstancedMesh(new THREE.TorusGeometry(0.35, 0.16, 8, 14).rotateX(Math.PI / 2).translate(0, 0.16, 0), mat('#151515'), tyres.length * 2), M = new THREE.Matrix4(); let k = 0;
    for (const [x, z] of tyres) for (let h = 0; h < 2; h++) { M.makeTranslation(x, terrainH(x, z) + h * 0.33, z); tm.setMatrixAt(k++, M); }
    tm.castShadow = true; tm.computeBoundingSphere(); sc.add(tm);
    const cm = new THREE.InstancedMesh(new THREE.BoxGeometry(1.2, 0.1, 2.8), new THREE.MeshStandardMaterial({ roughness: 0.6 }), curbs.length), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), p = new THREE.Vector3(), s = new THREE.Vector3(1, 1, 1), c = new THREE.Color();
    curbs.forEach(([x, z, yaw, odd], i) => { q.setFromAxisAngle(up, yaw); p.set(x, terrainH(x, z) + 0.1, z); cm.setMatrixAt(i, M.compose(p, q, s)); cm.setColorAt(i, c.set(odd ? '#ffffff' : '#d62828')); }); cm.computeBoundingSphere(); sc.add(cm);
    for (const [x, z] of tyres) { const t = { x, z, r: 0.55, top: terrainH(x, z) + 0.7 }; g.world.treeGrid.insert(t, x, z, x, z); }
    // portal near the spawn square
    this.portalMesh = new THREE.Mesh(new THREE.TorusGeometry(1.8, 0.18, 12, 36), new THREE.MeshBasicMaterial({ color: '#e63946', toneMapped: false })); sc.add(this.portalMesh);
    this.portalSign = nameTag('🏁 PISTA — gara me 5 lojtarë', '#ffffff'); this.portalSign.scale.set(4, 1, 1); sc.add(this.portalSign);
  }
  param(x, z, hint = -1) { // nearest sample index (searched around the hint when given)
    let best = 0, bd = Infinity; const from = hint < 0 ? 0 : hint - 40, to = hint < 0 ? this.N : hint + 60;
    for (let k = from; k < to; k++) { const i = ((k % this.N) + this.N) % this.N, s = this.samples[i], d = (s.x - x) ** 2 + (s.z - z) ** 2; if (d < bd) { bd = d; best = i; } } return best;
  }
  start(kind) {
    const g = this.g, ch = g.active; if (g.world.photo) { g.combat.toast('Pista nuk është e disponueshme në modin Google Earth'); return; }
    this.end(); this.kind = kind; this.mode = 'count'; this.t = -4; this.laps = kind === 'car' ? 2 : 1; this.goal = kind === 'car' ? this.laps * this.N + 2 : (this.N >> 1); this.results = [];
    // place the player on the grid
    const grid = (slot) => { const s = this.samples[(this.N - 2 - Math.floor(slot / 2) * 3 + this.N) % this.N], lat = (slot % 2 ? 1 : -1) * 3.5; return [s.x + Math.cos(this.startYaw) * lat, s.z - Math.sin(this.startYaw) * lat]; };
    const [px, pz] = grid(0);
    if (kind === 'car') { if (ch.state !== 'vehicle') { const c = g.cars.alloc(); if (c) { g.cars.setupCar(c, 'parked'); c.variant = 0; c.color.set('#ffcf4a'); c.x = px; c.z = pz; c.y = terrainH(px, pz); c.yaw = this.startYaw; c.vx = c.vz = 0; c.raceCar = true; ch.pos.x = px + 2; ch.pos.z = pz; g.tryEnterVehicle(ch); } }
      else { const c = ch.vehicle; c.x = px; c.z = pz; c.y = terrainH(px, pz); c.yaw = this.startYaw; c.vx = c.vz = 0; } }
    else { g.moveActiveTo(px, pz, terrainH(px, pz) + 0.3); ch.yaw = this.startYaw; if (ch.type === 'pelican') ch.state = 'ground'; }
    g.camRig.transitionTo(g.camera.position); g.camRig.yaw = this.startYaw;
    // AI racers: the four other characters (on foot) or four rival cars
    const others = g.chars.filter((c) => c !== ch && c.type !== 'pelican').slice(0, 4);
    const names = kind === 'car' ? ['Arta (Golf)', 'Driton (Audi)', 'Blendi (BMW)', 'Vesa (Yugo)'] : others.map((c) => c.name);
    for (let i = 0; i < 4; i++) {
      const [x, z] = grid(i + 1); let vis;
      if (kind === 'car') { const v = CAR_VARIANTS[[1, 0, 2, 1][i]]; vis = new THREE.Mesh(carGeometry(v), new THREE.MeshStandardMaterial({ vertexColors: true, metalness: 0.45, roughness: 0.32, color: ['#e63946', '#1d3557', '#2a9d8f', '#f4a261'][i] })); vis.castShadow = true; }
      else { const o = others[i]; vis = (o.type === 'male' || o.type === 'female') ? makeSkinnedHuman(o.type) : o.type === 'cat' ? makeCat() : o.type === 'dogbike' ? makeDog() : makePenguin(); }
      const root = vis.root || vis; root.rotation.order = 'YXZ'; g.scene.add(root);
      const top = kind === 'car' ? 30 + i * 1.5 : ({ male: 7.6, female: 7.9, cat: 8.6, dogbike: 8.2, penguin: 6.8 }[others[i].type] || 7.5);
      this.racers.push({ name: names[i], vis, root, x, z, yaw: this.startYaw, idx: this.param(x, z), lap: this.param(x, z) > this.N / 2 ? -1 : 0, prog: 0, v: 0, top, lat: (i % 2 ? 1 : -1) * (2 + i * 0.6), done: false, kind: others[i] ? others[i].type : 'car' });
    }
    { const pi = this.param(px, pz); this.player = { idx: pi, lap: pi > this.N / 2 ? -1 : 0, prog: 0, done: false }; }
    for (const r of this.racers) r.prog = r.lap * this.N + r.idx;
    g.combat.toast(kind === 'car' ? '🏎️ Gara me makina — 2 xhiro' : '🏃 Sprint me këmbë — vrapo deri te harku blu FINISH');
  }
  end() { for (const r of this.racers) this.g.scene.remove(r.root); this.racers = []; this.mode = null; this.el.style.display = 'none'; }
  update(dt) {
    const g = this.g, ch = g.active, T = g.camRig.targetInfo(ch), t = g.time;
    if (this.portalMesh) { const py = terrainH(this.portal.x, this.portal.z) + 2; this.portalMesh.position.set(this.portal.x, py, this.portal.z); this.portalMesh.rotation.y = t; this.portalSign.position.set(this.portal.x, py + 2.6, this.portal.z);
      if (!this.mode && Math.hypot(T.x - this.portal.x, T.z - this.portal.z) < 2.2 && !(this.cool > 0)) { this.cool = 6; this.start(ch.state === 'vehicle' || ch.state === 'bike' ? 'car' : 'foot'); } }
    this.cool = (this.cool || 0) - dt;
    if (g.world.cranes) for (const [i, c] of g.world.cranes.entries()) c.rotation.y += dt * 0.04 * (i % 2 ? 1 : -1) * (0.6 + Math.sin(t * 0.05 + i) * 0.5);
    if (g.fountain) g.fountain.scale.y = 1 + Math.sin(t * 6) * 0.08;
    if (g.flags) for (const f of g.flags) { const pa = f.geometry.attributes.position; for (let i = 0; i < pa.count; i++) { const x = pa.getX(i) + 1.2; pa.setZ(i, Math.sin(t * 5 + x * 2.2) * 0.12 * x); } pa.needsUpdate = true; }
    if (!this.mode) return;
    if (this.mode === 'count') { this.t += dt; this.el.style.display = 'block'; this.el.innerHTML = `🏁 Gara fillon në <b style="font-size:22px">${Math.ceil(-this.t)}</b>`;
      if (ch.state === 'vehicle') { const c = ch.vehicle; c.vx = c.vz = 0; } else { ch.vel.x = ch.vel.z = 0; }
      if (this.t >= 0) { this.mode = 'race'; this.t = 0; g.audio.blip(880, 0.3); } return; }
    this.t += dt;
    // player progress
    const P = this.player; if (!P.done) { const ni = this.param(T.x, T.z, P.idx); const d = ni - P.idx; if (d < -this.N / 2) P.lap++; else if (d > this.N / 2) P.lap--; P.idx = ni; P.prog = P.lap * this.N + P.idx;
      if (P.prog >= this.goal) { P.done = true; this.results.push({ name: ch.name + ' (ti)', t: this.t, me: true }); g.audio.blip(1200, 0.3); } }
    // AI: follow the racing line with curvature-based speed and mild rubber-banding
    for (const r of this.racers) {
      if (r.done) { r.v = damp(r.v, 0, 1.5, dt); }
      else { const look = this.samples[(r.idx + 12) % this.N], cur = this.samples[r.idx], ahead = this.samples[(r.idx + 30) % this.N];
        const a1 = Math.atan2(look.x - cur.x, look.z - cur.z), a2 = Math.atan2(ahead.x - look.x, ahead.z - look.z), bend = Math.abs(wrapAngle(a2 - a1));
        const gap = (P.prog - r.prog) / this.N; const rb = clamp(1 + gap * 0.18, 0.85, 1.15);
        const target = r.top * rb * (this.kind === 'car' ? clamp(1 - bend * 0.9, 0.45, 1) : clamp(1 - bend * 0.3, 0.8, 1)) * (0.97 + 0.06 * Math.sin(t * 0.7 + r.lat));
        r.v = damp(r.v, target, this.kind === 'car' ? 0.9 : 2.5, dt); }
      const tgt = this.samples[(r.idx + 6) % this.N], nxt = this.samples[(r.idx + 7) % this.N], dx = nxt.x - tgt.x, dz = nxt.z - tgt.z, l = Math.hypot(dx, dz) || 1;
      const tx = tgt.x - dz / l * r.lat, tz = tgt.z + dx / l * r.lat, hd = Math.atan2(tx - r.x, tz - r.z);
      r.yaw = dampAngle(r.yaw, hd, 5, dt); r.x += Math.sin(r.yaw) * r.v * dt; r.z += Math.cos(r.yaw) * r.v * dt;
      const ni = this.param(r.x, r.z, r.idx), d = ni - r.idx; if (d < -this.N / 2) r.lap++; else if (d > this.N / 2) r.lap--; r.idx = ni; r.prog = r.lap * this.N + r.idx;
      if (!r.done && r.prog >= this.goal) { r.done = true; this.results.push({ name: r.name, t: this.t }); }
      const y = terrainH(r.x, r.z); r.root.position.set(r.x, y + (this.kind === 'car' ? 0.06 : 0), r.z); r.root.rotation.set(0, r.yaw, 0);
      if (r.vis.animate) r.vis.animate({ mode: 'walk', speed: r.v }, dt);
    }
    // standings
    const all = [{ name: ch.name + ' (ti)', prog: P.prog, me: true, done: P.done }, ...this.racers.map((r) => ({ name: r.name, prog: r.prog, done: r.done }))];
    const order = all.sort((a, b) => { const ra = this.results.findIndex((x) => x.name === a.name), rb2 = this.results.findIndex((x) => x.name === b.name);
      if (ra >= 0 || rb2 >= 0) return (ra < 0 ? 99 : ra) - (rb2 < 0 ? 99 : rb2); return b.prog - a.prog; });
    const lap = clamp(Math.floor(P.prog / this.N) + 1, 1, this.laps);
    this.el.style.display = 'block';
    this.el.innerHTML = (this.kind === 'car' ? `🏁 Xhiro ${lap}/${this.laps}` : `🏃 Sprint · ${Math.max(0, Math.round((this.goal - P.prog) * this.len / this.N))} m deri në finish`) + ` · ${this.t.toFixed(1)} s<br>` + order.map((o, i) => `<div style="${o.me ? 'color:#ffcf4a' : ''}">${i + 1}. ${o.name.replace(/[<>&]/g, '')}${o.done ? ' ✓' : ''}</div>`).join('');
    if (P.done && (this.racers.every((r) => r.done) || this.t - this.results.find((x) => x.me).t > 12)) {
      const pos = order.findIndex((o) => o.me) + 1; g.combat.toast(pos === 1 ? `🏆 Fitove garën! ${this.results.find((x) => x.me).t.toFixed(1)} s` : `Përfundove i ${pos}-i`);
      this.mode = 'done'; setTimeout(() => this.end(), 6000);
    }
  }
}

// ---------------- guidance arrow toward the active objective ----------------
class GuideArrow {
  constructor(scene) { const g = new THREE.Group(); const m = new THREE.MeshBasicMaterial({ color: '#4cc9f0', toneMapped: false, transparent: true, opacity: 0.9 });
    const cone = new THREE.Mesh(new THREE.ConeGeometry(0.35, 0.8, 16), m); cone.rotation.x = Math.PI / 2; cone.position.z = 0.4; g.add(cone); const sh = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.12, 0.7, 10), m); sh.rotation.x = Math.PI / 2; sh.position.z = -0.25; g.add(sh);
    g.visible = false; scene.add(g); this.g = g; }
  point(from, to) { if (!to) { this.g.visible = false; return; } this.g.visible = true; this.g.position.set(from.x, from.y + 3.2, from.z); this.g.rotation.set(0, Math.atan2(to.x - from.x, to.z - from.z), 0); }
}
