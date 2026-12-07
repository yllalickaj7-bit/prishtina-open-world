// ============================================================================
// 18 VISUAL — the "GTA, not Roblox" pass:
//   * procedural PBR surface sets (albedo + normal + roughness) for asphalt with worn paint,
//     cracks, tyre tracks and patches; concrete pavers; granite plaza stone; urban ground
//   * post-processing: GTAO ambient occlusion, HDR bloom, ACES output, filmic colour grade
//     (split-toning, contrast, saturation, vignette, grain) and MSAA / FXAA
//   * material upgrades: clear-coat car paint, desaturated clothing, anisotropic filtering
// Everything is generated at load (no downloads) and scaled down on phones.
// Repo skills: threejs-materials / shader-programming / performance-optimization.
// ============================================================================

// ---------- tileable value noise ----------
function texNoise(w, h, cell, R) {
  const gw = Math.max(1, Math.round(w / cell)), gh = Math.max(1, Math.round(h / cell)), g = new Float32Array(gw * gh);
  for (let i = 0; i < g.length; i++) g[i] = R();
  const out = new Float32Array(w * h);
  for (let y = 0; y < h; y++) {
    const fy = (y / h) * gh, y0 = Math.floor(fy) % gh, y1 = (y0 + 1) % gh, ty = fy - Math.floor(fy), sy = ty * ty * (3 - 2 * ty);
    for (let x = 0; x < w; x++) {
      const fx = (x / w) * gw, x0 = Math.floor(fx) % gw, x1 = (x0 + 1) % gw, tx = fx - Math.floor(fx), sx = tx * tx * (3 - 2 * tx);
      const a = g[y0 * gw + x0], b = g[y0 * gw + x1], c = g[y1 * gw + x0], d = g[y1 * gw + x1];
      out[y * w + x] = a + (b - a) * sx + (c - a) * sy + (a - b - c + d) * sx * sy;
    }
  }
  return out;
}
function fbmTex(w, h, cells, R) { // cells: [[size, weight], ...]
  const out = new Float32Array(w * h); let tot = 0;
  for (const [c, wt] of cells) { const n = texNoise(w, h, c, R); for (let i = 0; i < out.length; i++) out[i] += n[i] * wt; tot += wt; }
  for (let i = 0; i < out.length; i++) out[i] /= tot;
  return out;
}

// Surface buffers -> three textures (albedo sRGB, normal + roughness linear)
class Surface {
  constructor(w, h) { this.w = w; this.h = h; this.col = new Float32Array(w * h * 3); this.hgt = new Float32Array(w * h); this.rough = new Float32Array(w * h).fill(0.9); }
  idx(x, y) { const w = this.w, h = this.h; return (((y % h) + h) % h) * w + (((x % w) + w) % w); }
  textures(normalStrength = 2.0, aniso = 8) {
    const { w, h } = this, n = w * h;
    const mk = (fill, srgb) => {
      const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d'), img = g.createImageData(w, h), d = img.data;
      fill(d); g.putImageData(img, 0, 0);
      const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = aniso;
      t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace; return t;
    };
    const map = mk((d) => { for (let i = 0; i < n; i++) { d[i * 4] = 255 * Math.min(1, Math.max(0, this.col[i * 3])); d[i * 4 + 1] = 255 * Math.min(1, Math.max(0, this.col[i * 3 + 1])); d[i * 4 + 2] = 255 * Math.min(1, Math.max(0, this.col[i * 3 + 2])); d[i * 4 + 3] = 255; } }, true);
    const normalMap = mk((d) => {
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
        const i = y * w + x, dx = (this.hgt[this.idx(x + 1, y)] - this.hgt[this.idx(x - 1, y)]) * normalStrength, dy = (this.hgt[this.idx(x, y - 1)] - this.hgt[this.idx(x, y + 1)]) * normalStrength;
        const l = Math.hypot(dx, dy, 1); d[i * 4] = 127.5 * (-dx / l + 1); d[i * 4 + 1] = 127.5 * (-dy / l + 1); d[i * 4 + 2] = 127.5 * (1 / l + 1); d[i * 4 + 3] = 255;
      }
    }, false);
    const roughnessMap = mk((d) => { for (let i = 0; i < n; i++) { const r = 255 * Math.min(1, Math.max(0.04, this.rough[i])); d[i * 4] = r; d[i * 4 + 1] = r; d[i * 4 + 2] = r; d[i * 4 + 3] = 255; } }, false);
    return { map, normalMap, roughnessMap };
  }
}

// ---------- asphalt with markings ----------
// lines: [{u, w, dash: [on, period] | null, col}] in texture-relative units (u 0..1 across the road)
function asphaltSurface(w, h, opt, R) {
  const S = new Surface(w, h);
  const big = fbmTex(w, h, [[w / 2, 1], [w / 4, 0.6], [w / 8, 0.35]], R), fine = fbmTex(w, h, [[6, 1], [3, 0.7]], R), wear = fbmTex(w, h, [[w / 6, 1], [24, 0.6]], R);
  const base = opt.base || 0.165, warm = opt.warm ?? 0.012;
  for (let i = 0; i < w * h; i++) {
    let v = base + (big[i] - 0.5) * 0.07 + (fine[i] - 0.5) * 0.05;
    const r = R(); if (r > 0.986) v += 0.09 + R() * 0.12; else if (r < 0.01) v -= 0.05; // aggregate stones
    S.col[i * 3] = v + warm; S.col[i * 3 + 1] = v + warm * 0.5; S.col[i * 3 + 2] = v - warm * 0.3;
    S.hgt[i] = (fine[i] - 0.5) * 0.6 + (r > 0.986 ? 0.5 : 0);
    S.rough[i] = 0.88 + (fine[i] - 0.5) * 0.12;
  }
  const at = (x, y) => S.idx(Math.round(x), Math.round(y));
  // tyre tracks: darker, smoother, polished bands in each lane
  for (const u of opt.tracks || []) for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const d = Math.abs(x / w - u) / 0.035; if (d > 1) continue; const k = (1 - d * d) * (0.6 + 0.4 * wear[y * w + x]);
    const i = y * w + x; for (let c = 0; c < 3; c++) S.col[i * 3 + c] -= 0.022 * k; S.rough[i] -= 0.16 * k; S.hgt[i] *= 1 - 0.5 * k;
  }
  // repair patches (darker, smoother, raised seams)
  for (let p = 0; p < (opt.patches ?? 3); p++) {
    const px = R() * w, py = R() * h, pw = w * (0.12 + R() * 0.3), ph = h * (0.03 + R() * 0.08), tone = R() < 0.5 ? -0.03 : 0.025;
    for (let y = py; y < py + ph; y++) for (let x = px; x < px + pw; x++) {
      const i = at(x, y), edge = Math.min(x - px, px + pw - x, y - py, py + ph - y) < 2;
      for (let c = 0; c < 3; c++) S.col[i * 3 + c] += edge ? -0.04 : tone; S.rough[i] = edge ? 0.95 : S.rough[i] - 0.06; if (edge) S.hgt[i] += 0.35;
    }
  }
  // cracks: wandering lines (dark, sunken); alligator cracking in old roads
  for (let k = 0; k < (opt.cracks ?? 10); k++) {
    let x = R() * w, y = R() * h, a = R() * TAU; const len = 30 + R() * (opt.old ? 260 : 140);
    for (let s = 0; s < len; s++) {
      a += (R() - 0.5) * 0.7; x += Math.cos(a); y += Math.sin(a);
      const i = at(x, y); for (let c = 0; c < 3; c++) S.col[i * 3 + c] *= 0.45; S.hgt[i] -= 1.1; S.rough[i] = 1;
      if (R() < 0.03) { const b = a + (R() < 0.5 ? 1 : -1) * (0.8 + R()); let bx = x, by = y; for (let t = 0; t < 12 + R() * 25; t++) { bx += Math.cos(b + (R() - 0.5)); by += Math.sin(b + (R() - 0.5)); const j = at(bx, by); for (let c = 0; c < 3; c++) S.col[j * 3 + c] *= 0.55; S.hgt[j] -= 0.8; } }
    }
  }
  // oil drips down the lane centres
  for (const u of opt.lanes || []) for (let k = 0; k < 5; k++) {
    const cx = (u + (R() - 0.5) * 0.04) * w, cy = R() * h, r = 4 + R() * 9;
    for (let y = -r; y <= r; y++) for (let x = -r; x <= r; x++) { const d = Math.hypot(x, y * 0.6) / r; if (d > 1) continue; const i = at(cx + x, cy + y), kk = (1 - d) * 0.5;
      for (let c = 0; c < 3; c++) S.col[i * 3 + c] *= 1 - kk * 0.5; S.rough[i] -= kk * 0.35; }
  }
  // road paint: worn (noise-eaten), slightly raised and smoother
  for (const L of opt.lines || []) {
    const x0 = (L.u - L.w / 2) * w, x1 = (L.u + L.w / 2) * w, col = L.col || [0.82, 0.8, 0.74];
    for (let y = 0; y < h; y++) {
      if (L.dash && (y % L.dash[1]) > L.dash[0]) continue;
      for (let x = Math.floor(x0); x <= Math.ceil(x1); x++) {
        const cover = Math.min(1, x + 1 - x0, x1 - x) ; if (cover <= 0) continue;
        const i = at(x, y), worn = Math.min(1, Math.max(0, (wear[i] - (opt.paintWear ?? 0.28)) * 3.2)) * (0.75 + 0.25 * fine[i]) * cover;
        for (let c = 0; c < 3; c++) S.col[i * 3 + c] += (col[c] - S.col[i * 3 + c]) * worn;
        S.rough[i] += (0.62 - S.rough[i]) * worn; S.hgt[i] += 0.25 * worn;
      }
    }
  }
  return S;
}

// ---------- concrete pavers (sidewalks) ----------
function paverSurface(w, h, tilesX, tilesY, R, opt = {}) {
  const S = new Surface(w, h), fine = fbmTex(w, h, [[5, 1], [2.5, 0.8]], R), big = fbmTex(w, h, [[w / 3, 1], [w / 7, 0.6]], R);
  const tw = w / tilesX, th = h / tilesY, tone = []; for (let i = 0; i < tilesX * tilesY * 2; i++) tone.push((R() - 0.5) * 0.06);
  const baseC = opt.col || [0.58, 0.57, 0.54];
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = y * w + x, row = Math.floor(y / th), off = opt.bond ? (row % 2) * tw * 0.5 : 0, tx = Math.floor((x + off) / tw) % tilesX, lx = ((x + off) % tw), ly = y % th;
    const joint = Math.min(lx, tw - lx, ly, th - ly), j = joint < 1.6 ? 1 - joint / 1.6 : 0, t = tone[(row * tilesX + tx) % tone.length];
    const v = (fine[i] - 0.5) * 0.08 + (big[i] - 0.5) * 0.06 + t;
    for (let c = 0; c < 3; c++) S.col[i * 3 + c] = (baseC[c] + v) * (1 - j * 0.45) + (opt.sparkle && R() > 0.993 ? 0.12 : 0);
    S.hgt[i] = (fine[i] - 0.5) * 0.35 - j * 1.4 + (joint > 3 ? 0.15 : 0);
    S.rough[i] = 0.82 + (fine[i] - 0.5) * 0.1 + j * 0.1;
  }
  // stains, chewing gum, hairline cracks
  for (let k = 0; k < (opt.stains ?? 10); k++) { const cx = R() * w, cy = R() * h, r = 3 + R() * 18, dark = 0.06 + R() * 0.1;
    for (let y = -r; y <= r; y++) for (let x = -r; x <= r; x++) { const d = Math.hypot(x, y) / r; if (d > 1) continue; const i = S.idx(Math.round(cx + x), Math.round(cy + y)); for (let c = 0; c < 3; c++) S.col[i * 3 + c] *= 1 - dark * (1 - d); } }
  for (let k = 0; k < (opt.gum ?? 25); k++) { const i = S.idx((R() * w) | 0, (R() * h) | 0); for (let c = 0; c < 3; c++) S.col[i * 3 + c] *= 0.7; S.hgt[i] += 0.3; }
  for (let k = 0; k < 4; k++) { let x = R() * w, y = R() * h, a = R() * TAU; for (let s = 0; s < 40 + R() * 60; s++) { a += (R() - 0.5) * 0.6; x += Math.cos(a); y += Math.sin(a); const i = S.idx(Math.round(x), Math.round(y)); for (let c = 0; c < 3; c++) S.col[i * 3 + c] *= 0.7; S.hgt[i] -= 0.7; } }
  return S;
}

// ---------- urban ground: worn grass, dirt, gravel ----------
function groundSurface(w, h, R) {
  const S = new Surface(w, h), mask = fbmTex(w, h, [[w / 2, 1], [w / 5, 0.7], [w / 12, 0.4]], R), fine = fbmTex(w, h, [[4, 1], [2, 1]], R);
  for (let i = 0; i < w * h; i++) {
    const g = Math.min(1, Math.max(0, (mask[i] - 0.52) * 3.0)) * 0.85; // 1 = grass, 0 = dirt/gravel (Balkan vacant lots are mostly packed earth)
    const f = fine[i] - 0.5, pebble = R() > 0.97 ? 0.08 : 0;
    const dirt = [0.42 + f * 0.1 + pebble, 0.38 + f * 0.09 + pebble, 0.31 + f * 0.08 + pebble];
    const grass = [0.25 + f * 0.12, 0.31 + f * 0.14, 0.13 + f * 0.06];
    for (let c = 0; c < 3; c++) S.col[i * 3 + c] = dirt[c] + (grass[c] - dirt[c]) * g;
    S.hgt[i] = f * (0.8 - 0.3 * g) + pebble * 4; S.rough[i] = 0.95;
  }
  // grass blade strokes (gives the ground a fibrous look up close)
  for (let k = 0; k < w * h * 0.05; k++) {
    const x = R() * w, y = R() * h, i0 = S.idx(x | 0, y | 0); if (mask[i0] < 0.55) continue;
    const a = -Math.PI / 2 + (R() - 0.5) * 0.9, L = 2 + R() * 4, lt = (R() - 0.3) * 0.08;
    for (let s = 0; s < L; s++) { const i = S.idx(Math.round(x + Math.cos(a) * s), Math.round(y + Math.sin(a) * s)); S.col[i * 3] += lt * 0.8; S.col[i * 3 + 1] += lt; S.col[i * 3 + 2] += lt * 0.4; S.hgt[i] += 0.2; }
  }
  return S;
}

// ---------- apply the surface sets to the world ----------
function upgradeWorldSurfaces(world, renderer, quality) {
  const R = mulberry32(777), low = quality === 'low' || IS_TOUCH, aniso = Math.min(low ? 4 : 16, renderer.capabilities.getMaxAnisotropy());
  const RW = low ? 256 : 512, RH = low ? 1024 : 2048;
  const white = [0.82, 0.81, 0.76], yellow = [0.78, 0.62, 0.18];
  const sets = {};
  sets.primary = asphaltSurface(RW, RH, { tracks: [0.13, 0.36, 0.64, 0.87], lanes: [0.25, 0.75], cracks: 8, patches: 3,
    lines: [{ u: 0.035, w: 0.012 }, { u: 0.965, w: 0.012 }, { u: 0.49, w: 0.009, col: yellow }, { u: 0.51, w: 0.009, col: yellow }, { u: 0.25, w: 0.01, dash: [RH / 16, RH / 4] }, { u: 0.75, w: 0.01, dash: [RH / 16, RH / 4] }].map((l) => ({ ...l, col: l.col || white })) }, R);
  sets.secondary = asphaltSurface(RW, RH, { tracks: [0.2, 0.36, 0.64, 0.8], lanes: [0.28, 0.72], cracks: 12, patches: 4, paintWear: 0.34,
    lines: [{ u: 0.04, w: 0.014, col: white }, { u: 0.96, w: 0.014, col: white }, { u: 0.5, w: 0.014, dash: [RH / 8, RH / 4], col: white }] }, R);
  sets.residential = asphaltSurface(RW / 2, RH / 2, { base: 0.19, tracks: [0.3, 0.7], lanes: [0.5], cracks: 18, patches: 6, old: true }, R);
  sets.plain = asphaltSurface(RW / 2, RW / 2, { cracks: 4, patches: 1 }, R);
  sets.sidewalk = paverSurface(low ? 256 : 512, low ? 256 : 512, 4, 4, R, { col: [0.6, 0.59, 0.56] });
  sets.paving = paverSurface(low ? 256 : 512, low ? 256 : 512, 4, 8, R, { col: [0.66, 0.61, 0.55], bond: true, sparkle: true, stains: 6, gum: 40 });
  const tex = {};
  for (const [k, S] of Object.entries(sets)) tex[k] = S.textures(k === 'sidewalk' || k === 'paving' ? 1.6 : 2.4, aniso);
  const mats = world.roadMats;
  if (mats) for (const [k, t] of Object.entries(tex)) {
    const m = mats[k]; if (!m) continue;
    const rep = m.map ? m.map.repeat.clone() : new THREE.Vector2(1, 1);
    for (const key of ['map', 'normalMap', 'roughnessMap']) { t[key].repeat.copy(rep); m[key] = t[key]; }
    m.normalScale = new THREE.Vector2(0.9, 0.9); m.roughness = 1; m.metalness = 0; m.color.set('#ffffff'); m.needsUpdate = true;
  }
  if (mats && mats.curb) { mats.curb.map = tex.sidewalk.map; mats.curb.normalMap = tex.sidewalk.normalMap; mats.curb.roughnessMap = tex.sidewalk.roughnessMap; mats.curb.color.set('#bdbab3'); mats.curb.needsUpdate = true; }
  // urban ground
  if (world.terrain) {
    const g = groundSurface(low ? 256 : 512, low ? 256 : 512, R).textures(1.2, aniso), m = world.terrain.material, rep = m.map ? m.map.repeat.clone() : new THREE.Vector2(400, 400);
    for (const key of ['map', 'normalMap', 'roughnessMap']) { g[key].repeat.copy(rep); m[key] = g[key]; }
    m.normalScale = new THREE.Vector2(0.45, 0.45); m.roughness = 1; m.color.set('#ffffff').multiplyScalar(1.35); m.needsUpdate = true;
  }
  return tex;
}

// ---------- post-processing ----------
const GradeShader = {
  uniforms: { tDiffuse: { value: null }, uTime: { value: 0 }, uContrast: { value: 1.08 }, uSaturation: { value: 0.9 }, uVignette: { value: 0.32 }, uGrain: { value: 0.028 },
    uShadowTint: { value: new THREE.Vector3(0.94, 1.0, 1.06) }, uHighTint: { value: new THREE.Vector3(1.06, 1.0, 0.92) }, uCA: { value: 0.0012 }, uNight: { value: 0 } },
  vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
  fragmentShader: `uniform sampler2D tDiffuse; uniform float uTime, uContrast, uSaturation, uVignette, uGrain, uCA, uNight; uniform vec3 uShadowTint, uHighTint; varying vec2 vUv;
    float h(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
    void main(){
      vec2 dc = vUv - 0.5; float r2 = dot(dc, dc);
      vec3 c; c.r = texture2D(tDiffuse, vUv + dc * uCA * r2 * 4.0).r; c.g = texture2D(tDiffuse, vUv).g; c.b = texture2D(tDiffuse, vUv - dc * uCA * r2 * 4.0).b;
      float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
      c = mix(vec3(l), c, uSaturation);                                   // filmic desaturation
      c *= mix(uShadowTint, uHighTint, smoothstep(0.05, 0.75, l));        // split toning: cool shadows, warm highlights
      c = mix(c, mix(c, vec3(0.55, 0.62, 0.85) * l * 1.2, 0.35), uNight); // moonlit blue at night
      c = (c - 0.5) * uContrast + 0.5;
      c *= 1.0 - uVignette * smoothstep(0.08, 0.62, r2 * 1.6);
      c += (h(vUv * 913.0 + uTime) - 0.5) * uGrain;
      gl_FragColor = vec4(clamp(c, 0.0, 1.0), 1.0);
    }`,
};

class PostFX {
  constructor(renderer, scene, camera, quality) {
    this.renderer = renderer; this.scene = scene; this.camera = camera; this.quality = quality; this.enabled = true; this.t = 0;
    const mobile = IS_TOUCH || quality === 'low';
    const size = renderer.getDrawingBufferSize(new THREE.Vector2());
    const rt = new THREE.WebGLRenderTarget(size.x, size.y, { type: THREE.HalfFloatType, samples: mobile || window.__noMSAA ? 0 : 4 });
    this.composer = new EffectComposer(renderer, rt);
    this.composer.addPass(new RenderPass(scene, camera));
    if (quality === 'high' && !mobile && !window.__noAO) { // GTAO re-renders the scene for normals: worth it on strong GPUs only
      this.ao = new GTAOPass(scene, camera, size.x, size.y);
      this.ao.output = GTAOPass.OUTPUT.Default;
      this.ao.blendIntensity = 0.85;
      this.ao.updateGtaoMaterial({ radius: 1.6, distanceExponent: 1.6, thickness: 2.0, scale: 1.0, samples: quality === 'high' ? 16 : 8, distanceFallOff: 1.0, screenSpaceRadius: false });
      this.ao.updatePdMaterial({ lumaPhi: 10, depthPhi: 2, normalPhi: 3, radius: 6, rings: 2, samples: quality === 'high' ? 16 : 8 });
      this.composer.addPass(this.ao);
    }
    this.bloom = new UnrealBloomPass(new THREE.Vector2(size.x / 2, size.y / 2), 0.25, 0.5, 6.0); // threshold is in HDR scene radiance (pre-exposure): only lamps, sun glints, sky
    this.composer.addPass(this.bloom);
    this.composer.addPass(new OutputPass());
    this.grade = new ShaderPass(GradeShader);
    if (mobile) { this.grade.uniforms.uCA.value = 0; this.grade.uniforms.uGrain.value = 0.018; }
    this.composer.addPass(this.grade);
    if (mobile) {
      this.fxaa = new ShaderPass(FXAAShader);
      this.fxaa.material.uniforms.resolution.value.set(1 / size.x, 1 / size.y);
      this.composer.addPass(this.fxaa);
    }
    addEventListener('resize', () => this.resize());
  }
  resize() {
    const s = this.renderer.getDrawingBufferSize(new THREE.Vector2());
    this.composer.setSize(s.x / this.renderer.getPixelRatio(), s.y / this.renderer.getPixelRatio());
    if (this.fxaa) this.fxaa.material.uniforms.resolution.value.set(1 / s.x, 1 / s.y);
  }
  update(env) {
    // grade follows the time of day: warmer & punchier at golden hour, blue-ish and soft at night
    const n = env ? env.night || 0 : 0, dusk = env ? clamp(1 - Math.abs(env.sunDir.y - 0.18) / 0.25, 0, 1) * (1 - n) : 0, u = this.grade.uniforms;
    u.uNight.value = n * 0.8;
    u.uHighTint.value.set(1.05 + dusk * 0.05, 1.0, 0.93 - dusk * 0.06);
    u.uSaturation.value = 0.9 + dusk * 0.08 - n * 0.2;
    this.bloom.strength = 0.22 + n * 0.5;    // street lamps & windows glow at night
    this.bloom.threshold = lerp(6.0, 1.4, n);
  }
  render(dt) { this.t += dt; this.grade.uniforms.uTime.value = this.t % 100; this.composer.render(dt); }
}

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
