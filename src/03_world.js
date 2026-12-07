// ============================================================================
// 03 WORLD — builds Prishtina from WorldData: terrain, planarized road graph,
// road/sidewalk meshes, buildings (procedural or OSM footprints), landmarks,
// vegetation, street furniture, colliders, spatial queries, minimap base.
// ============================================================================
const WorldUniforms = { uNight: { value: 0 }, uWet: { value: 0 } };

function canvasTex(w, h, draw, rx = 1, ry = 1, srgb = true) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const g = c.getContext('2d'); draw(g, w, h);
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(rx, ry);
  t.anisotropy = 8; if (srgb) t.colorSpace = THREE.SRGBColorSpace; return t;
}
function speckle(g, w, h, base, n, amp, rnd) {
  g.fillStyle = base; g.fillRect(0, 0, w, h);
  for (let i = 0; i < n; i++) { const v = (rnd() * 2 - 1) * amp; g.fillStyle = v > 0 ? `rgba(255,255,255,${v})` : `rgba(0,0,0,${-v})`; g.fillRect(rnd() * w, rnd() * h, 1 + rnd() * 2, 1 + rnd() * 2); }
}
function makeRoadTextures() {
  const R = mulberry32(7);
  const asphalt = (g, w, h) => speckle(g, w, h, '#3b3e43', 2600, 0.09, R);
  const line = (g, x, w, y0, y1, col = '#e9e6dc') => { g.fillStyle = col; g.fillRect(x - w / 2, y0, w, y1 - y0); };
  return {
    primary: canvasTex(128, 512, (g, w, h) => { asphalt(g, w, h); line(g, w * 0.03, 2, 0, h); line(g, w * 0.97, 2, 0, h);
      line(g, w * 0.49, 2, 0, h); line(g, w * 0.51, 2, 0, h); for (let y = 0; y < h; y += 128) { line(g, w * 0.25, 2, y, y + 48); line(g, w * 0.75, 2, y, y + 48); } }),
    secondary: canvasTex(128, 512, (g, w, h) => { asphalt(g, w, h); line(g, w * 0.04, 2, 0, h); line(g, w * 0.96, 2, 0, h);
      for (let y = 0; y < h; y += 256) line(g, w * 0.5, 2.5, y, y + 128); }),
    residential: canvasTex(128, 512, (g, w, h) => { speckle(g, w, h, '#45474b', 3000, 0.1, R);
      for (let i = 0; i < 6; i++) { g.fillStyle = 'rgba(0,0,0,.10)'; g.fillRect(R() * w, R() * h, 20 + R() * 40, 10 + R() * 50); } }),
    plain: canvasTex(128, 128, (g, w, h) => asphalt(g, w, h), 1, 1),
    paving: canvasTex(256, 256, (g, w, h) => { speckle(g, w, h, '#b7ada0', 1500, 0.06, R);
      g.strokeStyle = 'rgba(70,60,50,.35)'; g.lineWidth = 1.5;
      for (let i = 0; i <= 8; i++) { g.beginPath(); g.moveTo(0, i * 32); g.lineTo(w, i * 32); g.stroke(); }
      for (let j = 0; j < 8; j++) for (let i = 0; i <= 4; i++) { const x = i * 64 + (j % 2) * 32; g.beginPath(); g.moveTo(x, j * 32); g.lineTo(x, j * 32 + 32); g.stroke(); } }),
    sidewalk: canvasTex(128, 128, (g, w, h) => { speckle(g, w, h, '#a9a9a4', 900, 0.07, R);
      g.strokeStyle = 'rgba(40,40,40,.35)'; g.lineWidth = 2; g.strokeRect(1, 1, w - 2, h - 2); }),
    grass: canvasTex(256, 256, (g, w, h) => { speckle(g, w, h, '#808080', 9000, 0.22, R); }, 1, 1, false),
    net: canvasTex(128, 128, (g, w, h) => { g.fillStyle = '#d9d4c7'; g.fillRect(0, 0, w, h);
      g.strokeStyle = '#6d6a63'; g.lineWidth = 3; for (let i = -w; i < w * 2; i += 22) { g.beginPath(); g.moveTo(i, 0); g.lineTo(i + h, h); g.stroke(); g.beginPath(); g.moveTo(i, h); g.lineTo(i + h, 0); g.stroke(); } }),
  };
}


// Facade atlas: 24 window variants in 6 families + 8 shopfronts, drawn once on a canvas.
let FACADE_TEX = null;
function facadeTexture() {
  if (FACADE_TEX) return FACADE_TEX;
  const R = mulberry32(2024), S = 128;
  const shopNames = ['MARKET', 'KAFE', 'FARMACI', 'BUKË', 'TELEFONA', 'ARGJENDARI', 'PICERI', 'BANKA', 'LIBRARI', 'MODA', 'SALLON', 'QEBAPTORE'];
  FACADE_TEX = canvasTex(S * 8, S * 4, (g) => {
    g.clearRect(0, 0, S * 8, S * 4);
    const fams = [{ fr: '#f2f2ef', w: 5 }, { fr: '#5a3a24', w: 6 }, { fr: '#9aa1a8', w: 4, balc: true }, { fr: '#7b5b3a', w: 6, shut: true }, { fr: '#1d1f22', w: 3, tall: true }, { fr: '#e8e6e0', w: 5, ac: true }];
    for (let t = 0; t < 24; t++) {
      const f = fams[(t / 4) | 0], col = t % 8, row = (t / 8) | 0, x0 = col * S, y0 = row * S;
      const L = x0 + S * 0.2, Rr = x0 + S * 0.8, T = y0 + S * (f.tall ? 0.1 : 0.15), B = y0 + S * 0.7, W = Rr - L, H = B - T;
      // glass with a sky reflection
      const gr = g.createLinearGradient(L, T, Rr, B); gr.addColorStop(0, '#5f7385'); gr.addColorStop(0.45, '#26323c'); gr.addColorStop(1, '#141a20'); g.fillStyle = gr; g.fillRect(L, T, W, H);
      g.fillStyle = 'rgba(255,255,255,.10)'; g.beginPath(); g.moveTo(L + W * 0.15, T); g.lineTo(L + W * 0.45, T); g.lineTo(L + W * 0.1, B); g.lineTo(L, B); g.closePath(); g.fill();
      // interior: curtains / blinds / lamp / plant
      const v = t % 4, hue = (R() * 360) | 0;
      if (v === 0) { g.fillStyle = `hsla(${hue},10%,${48 + ((R() * 20) | 0)}%,.75)`; g.fillRect(L, T, W * 0.28, H); g.fillRect(Rr - W * 0.28, T, W * 0.28, H); }
      else if (v === 1) { g.fillStyle = 'rgba(200,196,186,.6)'; for (let y = T; y < T + H * (0.35 + R() * 0.5); y += 5) g.fillRect(L, y, W, 3); }
      else if (v === 2) { g.fillStyle = 'rgba(230,224,210,.4)'; g.fillRect(L, T, W, H * 0.4); g.fillStyle = '#2f6b2a'; g.beginPath(); g.arc(L + W * 0.75, B - 10, 9, 0, 6.3); g.fill(); }
      else { g.fillStyle = `hsla(${hue},12%,26%,.6)`; g.fillRect(L + W * 0.55, T + H * 0.3, W * 0.3, H * 0.7); }
      // frame & mullions
      g.strokeStyle = f.fr; g.lineWidth = f.w; g.strokeRect(L, T, W, H); g.lineWidth = f.w * 0.7; g.beginPath(); g.moveTo(L + W / 2, T); g.lineTo(L + W / 2, B); if (!f.tall) { g.moveTo(L, T + H * 0.3); g.lineTo(Rr, T + H * 0.3); } g.stroke();
      g.fillStyle = 'rgba(235,232,225,.95)'; g.fillRect(L - 5, B, W + 10, 6); // sill
      if (f.shut) { g.fillStyle = `hsl(${[100, 20, 200, 35][v]},30%,35%)`; for (const sx of [L - W * 0.34, Rr + 2]) { g.fillRect(sx, T, W * 0.32, H); g.fillStyle = 'rgba(0,0,0,.25)'; for (let y = T + 4; y < B; y += 6) g.fillRect(sx, y, W * 0.32, 2); g.fillStyle = `hsl(${[100, 20, 200, 35][v]},30%,35%)`; } }
      if (f.balc) { g.fillStyle = 'rgba(205,205,200,1)'; g.fillRect(x0 + 6, y0 + S * 0.86, S - 12, 6); g.fillStyle = 'rgba(40,42,46,.9)'; for (let x = x0 + 8; x < x0 + S - 8; x += 7) g.fillRect(x, y0 + S * 0.72, 2, S * 0.14); g.fillRect(x0 + 6, y0 + S * 0.71, S - 12, 3);
        if (v % 2) { g.fillStyle = '#3d7a33'; g.beginPath(); g.arc(x0 + 22, y0 + S * 0.7, 8, 0, 6.3); g.fill(); } if (v === 3) { g.fillStyle = '#c94'; g.fillRect(x0 + 70, y0 + S * 0.62, 26, 14); } }
      if (f.ac && v % 2 === 0) { g.fillStyle = '#e9e9e6'; g.fillRect(L + W * 0.15, B + 10, W * 0.7, 22); g.strokeStyle = '#9a9a96'; g.lineWidth = 2; g.strokeRect(L + W * 0.15, B + 10, W * 0.7, 22); g.beginPath(); g.arc(L + W * 0.5, B + 21, 8, 0, 6.3); g.stroke(); }
    }
    for (let k = 0; k < 8; k++) { // shopfronts (ground floor)
      const x0 = k * S, y0 = 3 * S, hue = (R() * 360) | 0, name = shopNames[(R() * shopNames.length) | 0];
      g.fillStyle = `hsl(${hue},55%,28%)`; g.fillRect(x0, y0, S, S * 0.2);
      g.fillStyle = '#fff'; g.font = `bold ${name.length > 8 ? 13 : 17}px system-ui`; g.textAlign = 'center'; g.fillText(name, x0 + S / 2, y0 + S * 0.15);
      const gr = g.createLinearGradient(x0, y0 + S * 0.25, x0, y0 + S); gr.addColorStop(0, '#2c3a44'); gr.addColorStop(1, '#151c22'); g.fillStyle = gr; g.fillRect(x0 + 6, y0 + S * 0.24, S - 12, S * 0.76 - 6);
      g.fillStyle = `hsla(${(hue + 40) % 360},40%,60%,.55)`; for (let i = 0; i < 6; i++) g.fillRect(x0 + 12 + R() * (S - 40), y0 + S * 0.55 + R() * 30, 8 + R() * 14, 10 + R() * 20); // goods
      g.fillStyle = `hsl(${hue},45%,45%)`; for (let i = 0; i < 8; i++) { g.beginPath(); g.moveTo(x0 + i * 16, y0 + S * 0.2); g.lineTo(x0 + i * 16 + 16, y0 + S * 0.2); g.lineTo(x0 + i * 16 + 8, y0 + S * 0.27); g.fill(); } // awning scallops
      g.strokeStyle = '#30343a'; g.lineWidth = 4; g.strokeRect(x0 + 6, y0 + S * 0.24, S - 12, S * 0.76 - 6); g.beginPath(); g.moveTo(x0 + S * 0.62, y0 + S * 0.24); g.lineTo(x0 + S * 0.62, y0 + S); g.stroke();
    }
  });
  FACADE_TEX.wrapS = FACADE_TEX.wrapT = THREE.ClampToEdgeWrapping; FACADE_TEX.repeat.set(1, 1); FACADE_TEX.anisotropy = 4;
  return FACADE_TEX;
}

function patchBuildingMaterial(mat) {
  mat.customProgramCacheKey = () => 'pow-building-' + (mat.vertexColors ? 'vc' : 'ic');
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.uNight = WorldUniforms.uNight; sh.uniforms.uWet = WorldUniforms.uWet; sh.uniforms.uFacade = { value: facadeTexture() };
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec2 aInfo;\nvarying vec3 vWPos;\nvarying vec3 vWN;\nvarying vec2 vInfo;\nvarying float vTop;')
      .replace('#include <project_vertex>', `#include <project_vertex>
        vec4 bw = vec4(transformed, 1.0);
        vec3 bn = objectNormal;
        #ifdef USE_INSTANCING
          bw = instanceMatrix * bw; bn = mat3(instanceMatrix) * bn;
        #endif
        bw = modelMatrix * bw; vWPos = bw.xyz; vWN = normalize(mat3(modelMatrix) * bn); vInfo = aInfo;
        #ifdef USE_INSTANCING
          vTop = (modelMatrix * instanceMatrix * vec4(0.0, 1.0, 0.0, 1.0)).y;
        #else
          vTop = 1e5;
        #endif`);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>
        uniform float uNight; uniform float uWet; uniform sampler2D uFacade; varying vec3 vWPos; varying vec3 vWN; varying vec2 vInfo; varying float vTop;
        float bhash(vec3 p){ return fract(sin(dot(p, vec3(12.9898,78.233,37.719)))*43758.5453); }
        float bvn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(bhash(vec3(i, 0.0)), bhash(vec3(i + vec2(1.0, 0.0), 0.0)), f.x), mix(bhash(vec3(i + vec2(0.0, 1.0), 0.0)), bhash(vec3(i + vec2(1.0, 1.0), 0.0)), f.x), f.y); }
        float gGlass; float gRoof; vec3 gFac = vec3(0.0);`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        {
          float isWall = 1.0 - step(0.5, abs(vWN.y));
          vec2 td = normalize(vec2(vWN.z, -vWN.x) + 1e-5);
          float fu = dot(vWPos.xz, td);
          float fy = vWPos.y - vInfo.y;
          float colW = 3.0 + floor(fract(vInfo.x * 7.31) * 3.0) * 0.7;
          vec2 cell = vec2(fract(fu / colW), fract(fy / 3.2));
          float win = step(0.2, cell.x) * step(cell.x, 0.8) * step(0.3, cell.y) * step(cell.y, 0.85) * isWall * step(3.2, fy);
          float shop = isWall * (1.0 - step(3.2, fy)) * step(0.5, fy) * step(0.06, cell.x) * step(cell.x, 0.94) * step(0.35, fract(vInfo.x * 3.7));
          float st = floor(fract(vInfo.x * 13.7) * 5.0);
          if (st == 2.0) { win = isWall * step(3.2, fy) * (1.0 - step(0.94, cell.x)) * step(0.06, cell.y); } // glass curtain wall
          gGlass = max(win, shop * 0.9);
          // wall surface by facade style
          if (st == 1.0) { float ln = max(1.0 - step(0.015, fract(fu / colW)), 1.0 - step(0.03, fract(fy / 1.6))); diffuseColor.rgb *= 1.0 - 0.22 * ln * isWall; }
          if (st == 3.0) { vec2 bc = vec2(fu / 0.24 + mod(floor(fy / 0.075), 2.0) * 0.5, fy / 0.075); float mortar = max(1.0 - step(0.08, fract(bc.x)), 1.0 - step(0.12, fract(bc.y)));
            vec3 brick = vec3(0.5, 0.24, 0.16) * (0.8 + 0.4 * bhash(floor(vec3(bc, 3.0)))); diffuseColor.rgb = mix(diffuseColor.rgb, mix(brick, vec3(0.7, 0.68, 0.64), mortar), 0.85 * isWall); }
          if (st == 4.0) { float slab = isWall * step(3.2, fy) * (1.0 - step(0.12, cell.y)); float rail = isWall * step(3.2, fy) * step(0.12, cell.y) * (1.0 - step(0.42, cell.y)) * step(0.1, cell.x) * (1.0 - step(0.9, cell.x));
            diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.86, 0.85, 0.82), slab); diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * 0.45, rail * 0.8); win *= 1.0 - rail; gGlass = max(win, shop * 0.9); }
          // window frames & sills
          float frame = isWall * step(3.2, fy) * step(0.16, cell.x) * (1.0 - step(0.84, cell.x)) * step(0.26, cell.y) * (1.0 - step(0.89, cell.y)) * (1.0 - win) * step(st, 1.5 + step(2.5, st) * 2.0);
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.92, 0.92, 0.9), frame * 0.85);
          vec3 glassCol = vec3(0.035, 0.045, 0.055) + 0.04 * vec3(bhash(floor(vec3(fu / colW, fy / 3.2, vInfo.x)))) + (st == 2.0 ? vec3(0.02, 0.04, 0.05) : vec3(0.0));
          diffuseColor.rgb = mix(diffuseColor.rgb, glassCol, gGlass);
          // detailed window / shopfront artwork from the facade atlas
          if (st != 2.0 && isWall > 0.5) {
            vec2 gcell = vec2(fu / colW, fy / 3.2); vec2 cid = floor(gcell); vec2 cuv = clamp(fract(gcell), 0.02, 0.98);
            float ground = 1.0 - step(3.2, fy); float hasShop = step(0.35, fract(vInfo.x * 3.7));
            float fam = floor(fract(vInfo.x * 7.77) * 6.0), vr = floor(bhash(vec3(cid, vInfo.x * 5.0)) * 4.0);
            float tile = ground > 0.5 ? 24.0 + floor(bhash(vec3(cid.x, 7.0, vInfo.x)) * 8.0) : fam * 4.0 + vr;
            vec2 auv = vec2((mod(tile, 8.0) + cuv.x) / 8.0, (3.0 - floor(tile / 8.0) + cuv.y) / 4.0);
            vec2 gd = gcell / vec2(8.0, 4.0);
            vec4 fac = textureGrad(uFacade, auv, dFdx(gd), dFdy(gd));
            float use = (ground > 0.5 ? hasShop * step(0.5, fy) : 1.0);
            diffuseColor.rgb = mix(diffuseColor.rgb, fac.rgb, fac.a * use); gFac = fac.rgb * fac.a * use;
          }
          float band = isWall * (1.0 - step(0.05, fract(fy / 3.2))) * 0.18;
          diffuseColor.rgb *= 1.0 - band;
          // parapet & weathering
          diffuseColor.rgb *= 1.0 - 0.3 * isWall * step(vTop - 0.6, vWPos.y);
          diffuseColor.rgb *= 0.88 + 0.12 * smoothstep(0.0, 6.0, fy) + 0.05 * (bhash(floor(vec3(vWPos.xz * 0.5, 1.0))) - 0.5);
          // weathering: blotchy plaster, rain streaks under sills, splash grime at street level (kills the 'clean toy box' look)
          if (isWall > 0.5) {
            float grime = bvn(vec2(fu * 0.35, fy * 0.09)) * 0.6 + bvn(vec2(fu * 1.9, fy * 0.6)) * 0.4;
            float streak = (1.0 - gGlass) * smoothstep(0.6, 0.95, bvn(vec2(fu * 2.6, fy * 0.13 + vInfo.x * 40.0))) * smoothstep(0.15, 0.6, cell.y);
            float splash = (1.0 - smoothstep(0.0, 1.4, fy)) * (1.0 - gGlass);
            diffuseColor.rgb *= (0.84 + 0.24 * grime) * (1.0 - 0.2 * streak) * (1.0 - 0.3 * splash);
            diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(1.03, 0.99, 0.94), 0.5 * bvn(vec2(fu * 0.05, vInfo.x * 9.0))); // sun-faded paint
          }
          gRoof = step(0.5, vWN.y);
          diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * 0.5 + vec3(0.05), gRoof);
        }`)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
        roughnessFactor = mix(roughnessFactor, 0.08, gGlass);
        roughnessFactor = mix(roughnessFactor, roughnessFactor * 0.45, uWet * (gRoof + 0.5));`)
      .replace('#include <metalnessmap_fragment>', `#include <metalnessmap_fragment>
        metalnessFactor = mix(metalnessFactor, 0.0, gGlass); // dielectric glass: dark body, Fresnel reflections (no cyan mirror walls)`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        {
          vec2 td2 = normalize(vec2(vWN.z, -vWN.x) + 1e-5);
          float fu2 = dot(vWPos.xz, td2); float fy2 = vWPos.y - vInfo.y;
          float colW2 = 3.0 + floor(fract(vInfo.x * 7.31) * 3.0) * 0.7;
          float lit2 = step(0.55, bhash(floor(vec3(fu2 / colW2, fy2 / 3.2, vInfo.x * 91.0))));
          vec3 warm = mix(vec3(1.0, 0.72, 0.4), vec3(0.75, 0.85, 1.0), step(0.85, bhash(floor(vec3(fu2 / colW2, fy2 / 3.2, vInfo.x * 13.0)))));
          totalEmissiveRadiance += gGlass * lit2 * uNight * warm * (0.35 + 1.6 * clamp(gFac + 0.15, 0.0, 1.0));
        }`);
  };
  return mat;
}

class World {
  constructor(scene) {
    this.scene = scene; this.root = new THREE.Group(); scene.add(this.root);
    this.tex = makeRoadTextures();
    this.colGrid = new StaticGrid(32); this.roadGrid = new StaticGrid(32); this.treeGrid = new StaticGrid(16);
    this.nodes = []; this.edges = []; this.colliders = []; this.landmarkObjs = []; this.lampMats = [];
    this._tmp = []; this._tmp2 = [];
  }
  dispose() {
    this.root.traverse((o) => { if (o.geometry) o.geometry.dispose(); });
    this.scene.remove(this.root); this.root = new THREE.Group(); this.scene.add(this.root);
    this.colGrid.clear(); this.roadGrid.clear(); this.treeGrid.clear();
    this.nodes = []; this.edges = []; this.colliders = []; this.landmarkObjs = []; this.lampMats = [];
  }
  async build(data, quality, report, photoreal = false, beforeBlocks = null) {
    const yieldUI = () => new Promise((r) => setTimeout(r, 0));
    this.data = data; this.quality = quality; this.rng = mulberry32(1912); this.photorealPlanned = photoreal;
    report('Terrain…'); await yieldUI(); this.buildTerrain(data);
    if (!photoreal && !data.roads.some((r) => r.cls === 'raceway')) data.roads.push(trackRoad());
    report('Road graph (planarizing ' + data.roads.length + ' ways)…'); await yieldUI(); this.buildGraph(data.roads);
    if (!photoreal) {
      report('Road surfaces & sidewalks…'); await yieldUI(); this.buildRoadMeshes();
      report('Landmarks…'); await yieldUI(); this.buildLandmarks(data.landmarks);
      report(data.buildings.length ? `Extruding ${data.buildings.length} real OSM buildings…` : 'City blocks…'); await yieldUI();
      if (data.buildings.length) this.buildFootprints(data.buildings);
      if (beforeBlocks) beforeBlocks();
      if (data.procedural) { report('City blocks…'); await yieldUI(); this.buildProcedural(data); }
      report('Trees, lamps, benches…'); await yieldUI(); this.buildVegetation(data); this.buildFurniture(); buildStreetProps(this, this.game || { spawnAt: (s, o) => [-0.67 * s + 0.74 * o, 0.74 * s + 0.67 * o] });
    }
    report('Map…'); await yieldUI(); this.buildMinimap(data);
  }
  // Google Earth mode: tiles are both the visuals and the collision world
  setPhotoreal(pt) { this.photo = pt; if (this.terrain) this.terrain.visible = false; }

  // ---------------- terrain ----------------
  buildTerrain(data) {
    const SEG = this.quality === 'low' ? 280 : 440, S = WORLD_HALF * 2;
    const geo = new THREE.PlaneGeometry(S, S, SEG, SEG); geo.rotateX(-Math.PI / 2);
    const pos = geo.attributes.position, col = new Float32Array(pos.count * 3);
    const c = new THREE.Color(), urbanC = new THREE.Color('#8a8476'), grassC = new THREE.Color('#4d6a31'),
      forestC = new THREE.Color('#34502a'), dirtC = new THREE.Color('#8b7a5b');
    const forests = data.parks.filter((p) => p.forest), greens = data.parks.filter((p) => !p.forest && !p.plaza);
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i), z = pos.getZ(i), h = terrainH(x, z); pos.setY(i, h);
      const urb = data.urban(x, z) ? 1 : 0, n = fbm(x * 0.01, z * 0.01);
      c.copy(grassC).lerp(dirtC, clamp(0.25 + n * 0.5, 0, 1) * 0.5);
      if (urb) c.lerp(urbanC, 0.65);
      if (x > 1400 && !urb) c.lerp(forestC, smooth(1400, 2400, x) * (0.6 + 0.4 * n));
      for (const f of forests) if (pointInPoly(f.pts, x, z)) c.lerp(forestC, 0.8);
      for (const p of greens) if (pointInPoly(p.pts, x, z)) c.copy(grassC).offsetHSL(0, 0, 0.03 * n);
      col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b;
    }
    geo.setAttribute('color', new THREE.BufferAttribute(col, 3)); geo.computeVertexNormals();
    const t = this.tex.grass; t.repeat.set(S / 9, S / 9);
    const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.97, map: t });
    const m = new THREE.Mesh(geo, mat); m.receiveShadow = true; this.root.add(m); this.terrain = m;
  }

  // ---------------- road graph: planarize + snap ----------------
  buildGraph(roads) {
    const segs = []; const roadSegStart = [];
    roads.forEach((r, ri) => { roadSegStart.push(segs.length); for (let i = 0; i + 3 < r.pts.length; i += 2)
      segs.push({ id: segs.length, ri, i: i / 2, ax: r.pts[i], az: r.pts[i + 1], bx: r.pts[i + 2], bz: r.pts[i + 3], splits: [] }); });
    const g = new StaticGrid(64), tmp = [];
    for (const s of segs) g.insert(s, Math.min(s.ax, s.bx), Math.min(s.az, s.bz), Math.max(s.ax, s.bx), Math.max(s.az, s.bz));
    for (const s of segs) {
      g.query(Math.min(s.ax, s.bx), Math.min(s.az, s.bz), Math.max(s.ax, s.bx), Math.max(s.az, s.bz), tmp);
      for (const o of tmp) {
        if (o.id <= s.id || (o.ri === s.ri && Math.abs(o.i - s.i) <= 1)) continue;
        const hit = segIntersect(s.ax, s.az, s.bx, s.bz, o.ax, o.az, o.bx, o.bz);
        if (hit) { s.splits.push(hit.t); o.splits.push(hit.u); }
      }
    }
    // node snapping
    const nodeMap = new Map(), SN = 2.0, nodes = this.nodes;
    const nodeAt = (x, z) => {
      const kx = Math.floor(x / SN), kz = Math.floor(z / SN);
      for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) {
        const arr = nodeMap.get((kx + dx) + ',' + (kz + dz)); if (!arr) continue;
        for (const id of arr) { const n = nodes[id]; if ((n.x - x) ** 2 + (n.z - z) ** 2 < SN * SN) return id; }
      }
      const id = nodes.length; nodes.push({ id, x, z, edges: [], deg: 0, light: 0, phase: Math.random() * 30 });
      const k = kx + ',' + kz; let a = nodeMap.get(k); if (!a) { a = []; nodeMap.set(k, a); } a.push(id); return id;
    };
    const edgeKey = new Set();
    roads.forEach((r, ri) => {
      const cls = ROAD_CLASS[r.cls] ? r.cls : 'residential', rc = ROAD_CLASS[cls];
      const first = roadSegStart[ri], last = ri + 1 < roadSegStart.length ? roadSegStart[ri + 1] : segs.length;
      const chain = [];
      for (let k = first; k < last; k++) {
        const s = segs[k]; if (!chain.length) chain.push(nodeAt(s.ax, s.az));
        s.splits.sort((a, b) => a - b);
        for (const t of s.splits) chain.push(nodeAt(s.ax + (s.bx - s.ax) * t, s.az + (s.bz - s.az) * t));
        chain.push(nodeAt(s.bx, s.bz));
      }
      for (let k = 0; k + 1 < chain.length; k++) {
        const a = chain[k], b = chain[k + 1]; if (a === b) continue;
        const key = a < b ? a + ':' + b : b + ':' + a; if (edgeKey.has(key)) continue; edgeKey.add(key);
        const A = nodes[a], B = nodes[b], len = Math.hypot(B.x - A.x, B.z - A.z); if (len < 0.5) continue;
        const e = { id: this.edges.length, a, b, cls, name: r.name, width: r.width || rc.width, halfW: (r.width || rc.width) / 2,
          sw: rc.sidewalk, car: rc.cars, speed: rc.speed, lanes: rc.lanes, len, ux: (B.x - A.x) / len, uz: (B.z - A.z) / len, trimA: 0, trimB: 0 };
        this.edges.push(e); A.edges.push(e.id); B.edges.push(e.id);
      }
    });
    for (const n of nodes) { n.deg = n.edges.length; n.carDeg = n.edges.filter((id) => this.edges[id].car).length;
      n.maxHalfW = 0; for (const id of n.edges) n.maxHalfW = Math.max(n.maxHalfW, this.edges[id].halfW);
      n.light = n.carDeg >= 3 && n.edges.some((id) => { const c = this.edges[id].cls; return c === 'primary' || c === 'secondary'; }) ? 1 : 0; }
    for (const e of this.edges) {
      const A = nodes[e.a], B = nodes[e.b];
      e.trimA = A.carDeg >= 3 || A.deg >= 3 ? A.maxHalfW + 1.5 : 0; e.trimB = B.carDeg >= 3 || B.deg >= 3 ? B.maxHalfW + 1.5 : 0;
      const pad = e.halfW + e.sw + 1;
      this.roadGrid.insert(e, Math.min(A.x, B.x) - pad, Math.min(A.z, B.z) - pad, Math.max(A.x, B.x) + pad, Math.max(A.z, B.z) + pad);
    }
    this.carEdges = this.edges.filter((e) => e.car);
  }
  other(e, nodeId) { return e.a === nodeId ? e.b : e.a; }

  // ---------------- road meshes ----------------
  buildRoadMeshes() {
    const buckets = {}; const B = (k) => (buckets[k] ||= { pos: [], uv: [], idx: [] });
    const quadStrip = (bk, ax, az, bx, bz, off0, off1, y0, along0, uvScaleV, u0 = 0, u1 = 1) => {
      // ribbon between lateral offsets off0..off1 along segment, subdivided ≤ 10 m, following terrain
      const len = Math.hypot(bx - ax, bz - az), ux = (bx - ax) / len, uz = (bz - az) / len, nx = -uz, nz = ux;
      const n = Math.max(1, Math.ceil(len / 10)), base = bk.pos.length / 3;
      for (let i = 0; i <= n; i++) {
        const t = i / n, px = ax + (bx - ax) * t, pz = az + (bz - az) * t;
        for (const [o, u] of [[off0, u0], [off1, u1]]) {
          const x = px + nx * o, z = pz + nz * o; bk.pos.push(x, terrainH(x, z) + y0, z); bk.uv.push(u, (along0 + t * len) / uvScaleV);
        }
      }
      for (let i = 0; i < n; i++) { const a = base + i * 2; bk.idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
    };
    const curbFace = (bk, ax, az, bx, bz, off, yLow, yHigh) => {
      const len = Math.hypot(bx - ax, bz - az), ux = (bx - ax) / len, uz = (bz - az) / len, nx = -uz, nz = ux;
      const n = Math.max(1, Math.ceil(len / 10)), base = bk.pos.length / 3;
      for (let i = 0; i <= n; i++) { const t = i / n, x = ax + (bx - ax) * t + nx * off, z = az + (bz - az) * t + nz * off, h = terrainH(x, z);
        bk.pos.push(x, h + yLow, z, x, h + yHigh, z); bk.uv.push(0, t * len / 4, 0.1, t * len / 4); }
      for (let i = 0; i < n; i++) { const a = base + i * 2; if (off > 0) bk.idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3); else bk.idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
    };
    for (const e of this.edges) {
      const A = this.nodes[e.a], Bn = this.nodes[e.b];
      const key = e.cls === 'raceway' ? 'plain' : e.cls === 'primary' ? 'primary' : (e.cls === 'secondary' || e.cls === 'tertiary') ? 'secondary'
        : e.cls === 'pedestrian' ? 'paving' : e.cls === 'footway' ? 'paving' : e.cls === 'service' ? 'plain' : 'residential';
      quadStrip(B(key), A.x, A.z, Bn.x, Bn.z, -e.halfW, e.halfW, e.car ? 0.06 : 0.09, 0, key === 'paving' ? 4 : 12, 0, key === 'paving' ? e.width / 4 : 1);
      if (e.sw > 0) {
        const ta = e.trimA, tb = e.trimB, usable = e.len - ta - tb;
        if (usable > 1.5) {
          const ax = A.x + e.ux * ta, az = A.z + e.uz * ta, bx = Bn.x - e.ux * tb, bz = Bn.z - e.uz * tb;
          quadStrip(B('sidewalk'), ax, az, bx, bz, e.halfW, e.halfW + e.sw, 0.2, 0, 2, 0, e.sw / 2);
          quadStrip(B('sidewalk'), ax, az, bx, bz, -e.halfW - e.sw, -e.halfW, 0.2, 0, 2, 0, e.sw / 2);
          curbFace(B('curb'), ax, az, bx, bz, e.halfW, 0.0, 0.2); curbFace(B('curb'), ax, az, bx, bz, -e.halfW, 0.0, 0.2);
        }
      }
    }
    // junction / bend discs hide overlapping markings
    for (const n of this.nodes) {
      if (n.deg === 0) continue;
      let need = n.deg !== 2;
      if (!need) { const e0 = this.edges[n.edges[0]], e1 = this.edges[n.edges[1]]; const d = Math.abs(e0.ux * e1.ux + e0.uz * e1.uz); need = d < 0.985; }
      if (!need) continue;
      const anyCar = n.carDeg > 0 || n.edges.some((id) => this.edges[id].cls === 'raceway'), bk = B(anyCar ? 'plain' : 'paving'), r = n.maxHalfW + (n.deg >= 3 ? 0.6 : 0.05), seg = 18, base = bk.pos.length / 3;
      bk.pos.push(n.x, terrainH(n.x, n.z) + (anyCar ? 0.075 : 0.1), n.z); bk.uv.push(0.5, 0.5);
      for (let i = 0; i <= seg; i++) { const a = (i / seg) * TAU, x = n.x + Math.cos(a) * r, z = n.z + Math.sin(a) * r;
        bk.pos.push(x, terrainH(x, z) + (anyCar ? 0.075 : 0.1), z); bk.uv.push(0.5 + Math.cos(a) * r / 8, 0.5 + Math.sin(a) * r / 8); }
      for (let i = 0; i < seg; i++) bk.idx.push(base, base + 2 + i, base + 1 + i);
    }
    const mats = {
      primary: new THREE.MeshStandardMaterial({ map: this.tex.primary, roughness: 0.85 }),
      secondary: new THREE.MeshStandardMaterial({ map: this.tex.secondary, roughness: 0.85 }),
      residential: new THREE.MeshStandardMaterial({ map: this.tex.residential, roughness: 0.9 }),
      plain: new THREE.MeshStandardMaterial({ map: this.tex.plain, roughness: 0.88 }),
      paving: new THREE.MeshStandardMaterial({ map: this.tex.paving, roughness: 0.8 }),
      sidewalk: new THREE.MeshStandardMaterial({ map: this.tex.sidewalk, roughness: 0.85 }),
      curb: new THREE.MeshStandardMaterial({ color: '#8d8c88', roughness: 0.8 }),
    };
    const order = { residential: 1, secondary: 2, primary: 3, paving: 4, plain: 5, sidewalk: 6, curb: 6 };
    this.roadMats = mats;
    for (const [k, bk] of Object.entries(buckets)) {
      if (!bk.idx.length) continue;
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(bk.pos, 3));
      geo.setAttribute('uv', new THREE.Float32BufferAttribute(bk.uv, 2)); geo.setIndex(bk.idx); geo.computeVertexNormals();
      const m = mats[k]; m.polygonOffset = true; m.polygonOffsetFactor = -1 - order[k]; m.polygonOffsetUnits = -2 - order[k];
      const mesh = new THREE.Mesh(geo, m); mesh.receiveShadow = true; mesh.renderOrder = order[k]; this.root.add(mesh);
    }
  }

  // ---------------- colliders ----------------
  addCollider(pts, y0, y1, kind = 'building', extra = null) {
    let minx = Infinity, minz = Infinity, maxx = -Infinity, maxz = -Infinity;
    for (let i = 0; i < pts.length; i += 2) { minx = Math.min(minx, pts[i]); maxx = Math.max(maxx, pts[i]); minz = Math.min(minz, pts[i + 1]); maxz = Math.max(maxz, pts[i + 1]); }
    const c = { pts, y0, y1, kind, minx, minz, maxx, maxz, ...extra };
    this.colliders.push(c); this.colGrid.insert(c, minx, minz, maxx, maxz); return c;
  }
  rectPts(cx, cz, ux, uz, w, d) { // w along (ux,uz), d across
    const hx = ux * w / 2, hz = uz * w / 2, nx = -uz * d / 2, nz = ux * d / 2;
    return [cx - hx - nx, cz - hz - nz, cx + hx - nx, cz + hz - nz, cx + hx + nx, cz + hz + nz, cx - hx + nx, cz - hz + nz];
  }
  minGround(pts) { let m = Infinity; for (let i = 0; i < pts.length; i += 2) m = Math.min(m, terrainH(pts[i], pts[i + 1])); return m; }
  overlapsAny(pts, pad = 1) {
    let minx = Infinity, minz = Infinity, maxx = -Infinity, maxz = -Infinity;
    for (let i = 0; i < pts.length; i += 2) { minx = Math.min(minx, pts[i]); maxx = Math.max(maxx, pts[i]); minz = Math.min(minz, pts[i + 1]); maxz = Math.max(maxz, pts[i + 1]); }
    const list = this.colGrid.query(minx - pad, minz - pad, maxx + pad, maxz + pad, this._tmp);
    for (const c of list) {
      if (c.maxx < minx - pad || c.minx > maxx + pad || c.maxz < minz - pad || c.minz > maxz + pad) continue;
      for (let i = 0; i < pts.length; i += 2) if (pointInPoly(c.pts, pts[i], pts[i + 1])) return true;
      for (let i = 0; i < c.pts.length; i += 2) if (pointInPoly(pts, c.pts[i], c.pts[i + 1])) return true;
      if (pointInPoly(c.pts, (minx + maxx) / 2, (minz + maxz) / 2)) return true;
    }
    return false;
  }
  roadClear(x, z, extra = 0.8) {
    const list = this.roadGrid.query(x - 1, z - 1, x + 1, z + 1, this._tmp2);
    for (const e of list) { const A = this.nodes[e.a], B = this.nodes[e.b];
      if (distPointSeg(x, z, A.x, A.z, B.x, B.z).d < e.halfW + e.sw + extra) return false; }
    return true;
  }

  // ---------------- buildings ----------------
  makeBuildingMaterial(vertexColors) {
    return patchBuildingMaterial(new THREE.MeshStandardMaterial({ color: vertexColors ? 0xffffff : 0xffffff, vertexColors, roughness: 0.82, metalness: 0.0 }));
  }
  buildProcedural(data) {
    const R = this.rng, cap = { low: 8000, med: 14000, high: 20000 }[this.quality];
    const palette = ['#e8e1d3', '#d9cdb5', '#c9b79a', '#e3d6a8', '#cfd3d6', '#b8bcc0', '#d7a982', '#c98f6b', '#efe9df', '#a9b4bd', '#d4c4a8', '#9fb0b8', '#e9c9a0', '#cdb6a0', '#b9c4b0', '#e4d1c0', '#c7a78a', '#f0e2c8'];
    const roofPal = ['#9a4b32', '#a65a3a', '#8a4430', '#7d3b2b', '#b06a48'];
    const boxes = [], roofs = [];
    const parks = data.parks; const lms = data.landmarks;
    const blocked = (x, z) => {
      for (const p of parks) if (pointInPoly(p.pts, x, z)) return true;
      for (const l of lms) { const rr = l.kind === 'stadium' ? 120 : l.kind === 'palace' ? 100 : l.kind === 'park' ? 0 : 45; if (rr && Math.hypot(x - l.x, z - l.z) < rr) return true; }
      return false;
    };
    const edges = this.edges.filter((e) => e.cls !== 'footway' && e.cls !== 'service' && e.cls !== 'raceway');
    // shuffle for spatially even fill when capped; center first
    edges.sort((a, b) => { const A = this.nodes[a.a], B = this.nodes[b.a]; return Math.hypot(A.x + 150, A.z - 300) - Math.hypot(B.x + 150, B.z - 300); });
    for (const e of edges) {
      if (boxes.length >= cap) break;
      const A = this.nodes[e.a];
      if (!data.urban(A.x, A.z)) continue;
      if (data.procMask && !data.procMask(A.x, A.z)) continue;
      for (const side of [-1, 1]) {
        let s = e.trimA + 3;
        while (s < e.len - e.trimB - 6 && boxes.length < cap) {
          const px = A.x + e.ux * s, pz = A.z + e.uz * s, r = Math.hypot(px + 150, pz - 300);
          const zone = r < 650 ? 0 : r < 1450 ? 1 : 2;
          const arch = R(), lamella = zone === 1 && arch < 0.14, round = zone === 0 && arch > 0.95, lshape = zone < 2 && arch > 0.82 && arch <= 0.95;
          const w = lamella ? 45 + R() * 30 : round ? 18 + R() * 6 : zone === 0 ? 22 + R() * 26 : zone === 1 ? 16 + R() * 20 : 10 + R() * 8;
          const d = lamella ? 12 + R() * 2.5 : round ? w : zone === 0 ? 16 + R() * 18 : zone === 1 ? 12 + R() * 14 : 9 + R() * 5;
          const setback = zone === 2 ? 3 + R() * 4 : 1 + R() * 1.5;
          if (s + w > e.len - e.trimB) break;
          const nx = -e.uz * side, nz = e.ux * side, off = e.halfW + e.sw + setback + d / 2;
          const cx = px + e.ux * w / 2 + nx * off, cz = pz + e.uz * w / 2 + nz * off;
          const pts = this.rectPts(cx, cz, e.ux, e.uz, w, d);
          let ok = !blocked(cx, cz) && Math.abs(cx) < WORLD_HALF - 60 && Math.abs(cz) < WORLD_HALF - 60;
          if (ok) for (let i = 0; i < 8 && ok; i += 2) ok = this.roadClear(pts[i], pts[i + 1]);
          if (ok) ok = this.roadClear(cx, cz) && !this.overlapsAny(pts, 0.8);
          if (ok) {
            let floors = zone === 0 ? 4 + Math.floor(R() * 9) : zone === 1 ? 3 + Math.floor(R() * 7) : 1 + Math.floor(R() * 3);
            if (lamella) floors = 5 + Math.floor(R() * 6); if (round) floors = 12 + Math.floor(R() * 10);
            if (zone < 2 && R() < 0.07) floors = 12 + Math.floor(R() * 12);
            if (e.cls === 'primary' && zone === 2) floors += 1 + Math.floor(R() * 3);
            const base = this.minGround(pts) - 0.6, top = terrainH(cx, cz) + floors * 3.2 + 0.4;
            const color = zone === 2 && R() < 0.5 ? palette[(R() * 4) | 0] : palette[(R() * palette.length) | 0];
            this.addCollider(pts, base, top);
            if (round) { (this.rounds ||= []).push({ cx, cz, r: w / 2, base, top, color: palette[(R() * 4) | 0], seed: 0.4 + R() * 0.02 }); s += w + 2; continue; }
            boxes.push({ cx, cz, yaw: Math.atan2(-e.uz, e.ux), w, d, base, top, color, seed: lamella ? 0.074 + R() * 0.0005 : R() });
            if (lshape) { // a wing running back from one end of the block
              const wl = d * 0.9, dl = 10 + R() * 12, ex = cx + e.ux * (w / 2 - wl / 2) * (R() < 0.5 ? 1 : -1) + nx * (d / 2 + dl / 2), ez = cz + e.uz * (w / 2 - wl / 2) * (R() < 0.5 ? 1 : -1) + nz * (d / 2 + dl / 2);
              const p2 = this.rectPts(ex, ez, e.ux, e.uz, wl, dl);
              if (!this.overlapsAny(p2, 0.5) && this.roadClear(ex, ez)) { const t2 = top - Math.floor(R() * 3) * 3.2; this.addCollider(p2, base, t2); boxes.push({ cx: ex, cz: ez, yaw: Math.atan2(-e.uz, e.ux), w: wl, d: dl, base, top: t2, color, seed: R() }); }
            }
            if (zone < 2 && floors >= 6 && R() < 0.38) { // setback tower / penthouse on the podium
              const w2 = w * (0.5 + R() * 0.3), d2 = d * (0.5 + R() * 0.3), up = (2 + Math.floor(R() * 6)) * 3.2, top2 = top + up;
              const pts2 = this.rectPts(cx, cz, e.ux, e.uz, w2, d2); this.addCollider(pts2, top - 0.3, top2);
              boxes.push({ cx, cz, yaw: Math.atan2(-e.uz, e.ux), w: w2, d: d2, base: top - 0.2, top: top2, color: R() < 0.5 ? color : palette[(R() * palette.length) | 0], seed: R(), ground: terrainH(cx, cz) - (top - terrainH(cx, cz)) * 0 });
            }
            if (zone === 2 && floors <= 3 && R() < 0.75) roofs.push({ cx, cz, yaw: Math.atan2(-e.uz, e.ux), w: w + 0.6, d: d + 0.6, y: top, h: 1.6 + R() * 1.6, color: roofPal[(R() * roofPal.length) | 0] });
          }
          s += w + (zone === 2 ? 3 + R() * 7 : 0.5 + R() * 4);
        }
      }
    }
    this.instancedBuildings(boxes, roofs);
    if (this.rounds && this.rounds.length) { // cylindrical towers share the facade shader
      const geo = new THREE.CylinderGeometry(0.5, 0.5, 1, 28, 1); geo.translate(0, 0.5, 0); const info = new Float32Array(this.rounds.length * 2); geo.setAttribute('aInfo', new THREE.InstancedBufferAttribute(info, 2));
      const im = new THREE.InstancedMesh(geo, this.makeBuildingMaterial(false), this.rounds.length), M = new THREE.Matrix4(), P = new THREE.Vector3(), Q = new THREE.Quaternion(), S = new THREE.Vector3(), C = new THREE.Color();
      this.rounds.forEach((b, i) => { im.setMatrixAt(i, M.compose(P.set(b.cx, b.base, b.cz), Q, S.set(b.r * 2, b.top - b.base, b.r * 2))); im.setColorAt(i, C.set(b.color)); info[i * 2] = b.seed; info[i * 2 + 1] = terrainH(b.cx, b.cz); });
      im.castShadow = im.receiveShadow = true; im.computeBoundingSphere(); this.root.add(im); }
    this.buildSpecials(data);
    this.buildingCount = (this.buildingCount || 0) + boxes.length + (this.rounds ? this.rounds.length : 0);
  }
  buildSpecials(data) {
    const R = mulberry32(606), M = (c, o = {}) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.7, ...o }), white = M('#f1eee6'), dome = M('#6f8796', { metalness: 0.5, roughness: 0.35 }), red = M('#c1121f'), dark = M('#2b2d31');
    const edges = this.edges.filter((e) => e.car && e.sw > 0 && e.len > 40), want = [['mosque', 9], ['petrol', 6], ['church', 2], ['crane', 12], ['mall', 4]];
    for (const [kind, n] of want) for (let k = 0, t = 0; k < n && t < 400; t++) {
      const e = edges[(R() * edges.length) | 0]; if (!e) break; const A = this.nodes[e.a], r = Math.hypot(A.x + 150, A.z - 300); if (r < (kind === 'mall' ? 1200 : kind === 'crane' ? 350 : 500) || r > (kind === 'mall' ? 4200 : kind === 'crane' ? 2600 : 2000)) continue;
      const side = R() < 0.5 ? 1 : -1, W = kind === 'petrol' ? 26 : kind === 'church' ? 18 : kind === 'mall' ? 70 : kind === 'crane' ? 22 : 16, D = kind === 'petrol' ? 20 : kind === 'church' ? 28 : kind === 'mall' ? 64 : kind === 'crane' ? 18 : 16;
      const s = e.len * (0.3 + R() * 0.4), off = e.halfW + e.sw + 2 + D / 2, cx = A.x + e.ux * s - e.uz * side * off, cz = A.z + e.uz * s + e.ux * side * off;
      const pts = this.rectPts(cx, cz, e.ux, e.uz, W, D); if (this.overlapsAny(pts, 1) || !this.roadClear(cx, cz, 1)) continue; let ok = true; for (let i = 0; i < 8 && ok; i += 2) ok = this.roadClear(pts[i], pts[i + 1], 0.3); if (!ok) continue;
      const g = new THREE.Group(), gy = terrainH(cx, cz); g.position.set(cx, gy, cz); g.rotation.y = Math.atan2(-e.uz, e.ux) + (side > 0 ? Math.PI : 0); const B = (w, h, d, m, x, y, z) => { const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); b.position.set(x, y + h / 2, z); g.add(b); return b; };
      if (kind === 'mosque') { B(14, 8, 14, white, 0, -0.5, 0); const dm = new THREE.Mesh(new THREE.SphereGeometry(5.6, 24, 12, 0, TAU, 0, Math.PI / 2), dome); dm.position.y = 7.5; g.add(dm);
        const mn = new THREE.Mesh(new THREE.CylinderGeometry(0.9, 1.1, 26, 12), white); mn.position.set(6.2, 13, 6.2); g.add(mn); const cp = new THREE.Mesh(new THREE.ConeGeometry(1.1, 4, 12), dome); cp.position.set(6.2, 28, 6.2); g.add(cp);
        const bal = new THREE.Mesh(new THREE.CylinderGeometry(1.4, 1.4, 0.4, 12), white); bal.position.set(6.2, 20, 6.2); g.add(bal);
        this.addCollider(this.rectPts(cx, cz, e.ux, e.uz, 14, 14), gy - 1, gy + 8); }
      else if (kind === 'church') { const brick = M('#a8553a'); B(12, 11, 24, brick, 0, -0.5, 0); const rf = new THREE.Mesh(new THREE.CylinderGeometry(1, 1, 24, 3), M('#5b2a1e')); rf.scale.set(7.5, 1, 4.5); rf.rotation.x = -Math.PI / 2; rf.position.y = 12.6; g.add(rf);
        B(5, 26, 5, brick, 0, -0.5, 13); const sp = new THREE.Mesh(new THREE.ConeGeometry(3.6, 8, 4), M('#4b2a1e')); sp.rotation.y = Math.PI / 4; sp.position.set(0, 29.5, 13); g.add(sp); B(0.3, 3, 0.3, M('#d4af37', { metalness: 0.8 }), 0, 33.3, 13);
        this.addCollider(pts, gy - 1, gy + 11); }
      else if (kind === 'crane') { // unfinished concrete frame + tower crane
        const conc = M('#a7a49d', { roughness: 0.95 }), yel = M('#f2b705', { roughness: 0.5, metalness: 0.3 }), fl = 6 + ((R() * 7) | 0), done = fl - 2 - ((R() * 2) | 0);
        for (let f = 0; f <= fl; f++) { B(20, 0.3, 16, conc, 0, f * 3.2 - 0.3, 0); if (f < fl) for (const x of [-9.6, -3.2, 3.2, 9.6]) for (const z of [-7.6, 0, 7.6]) B(0.45, 2.9, 0.45, conc, x, f * 3.2, z);
          if (f < done && f > 0) { B(20, 2.9, 0.25, M(f % 2 ? '#b5523b' : '#a94b36'), 0, f * 3.2, -7.9); B(0.25, 2.9, 16, M('#ad4f38'), -9.9, f * 3.2, 0); } }
        const scaf = M('#6f7378', { metalness: 0.6 }); for (let f = 0; f < fl; f++) B(20.6, 0.08, 0.9, scaf, 0, f * 3.2 + 1.5, 8.6);
        const top = fl * 3.2 + 14, mx = 13; B(1.6, top, 1.6, yel, mx, -0.5, -4); B(3, 3.2, 3, M('#3b3f44'), mx, top - 0.5, -4);
        const jib = new THREE.Group(); jib.position.set(mx, top + 2.7, -4); g.add(jib); const jb = (w2, h2, d2, m2, x, y, z) => { const b = new THREE.Mesh(new THREE.BoxGeometry(w2, h2, d2), m2); b.position.set(x, y, z); b.castShadow = true; jib.add(b); return b; };
        jb(42, 1.2, 1.2, yel, -16, 0.6, 0); jb(12, 1.2, 1.2, yel, 9, 0.6, 0); jb(3, 2.4, 2.6, M('#7d8186'), 13.5, -0.4, 0); jb(0.3, 5, 0.3, yel, 0, 3.4, 0);
        const cab = jb(0.06, 18, 0.06, M('#222'), -24, -8.4, 0); void cab; jb(1.4, 0.6, 1.4, M('#333'), -24, -17.6, 0); jb(3, 0.4, 2, M('#8a5a34'), -24, -18.4, 0);
        jib.rotation.y = R() * TAU; (this.cranes ||= []).push(jib);
        this.addCollider(pts, gy - 1, gy + fl * 3.2); const cs0 = Math.cos(g.rotation.y), sn0 = Math.sin(g.rotation.y); this.addCollider(this.rectPts(cx + mx * cs0 - 4 * sn0, cz - mx * sn0 - 4 * cs0, cs0, -sn0, 1.6, 1.6), gy - 1, gy + top, 'prop'); }
      else if (kind === 'mall') { // shopping centre with a parking lot in front
        const cl = M('#e4e1da'), gl = M('#8fb0c4', { metalness: 0.6, roughness: 0.12 }); B(56, 13, 36, cl, 0, -0.5, -12); B(54, 7, 0.3, gl, 0, 0.3, 6.1); B(20, 15, 4, M('#20242a'), 0, -0.5, 7.5);
        const names = ['QENDRA TREGTARE', 'PRISHTINA MALL', 'GRAND STORE', 'ALBI CENTER']; const st = canvasTex(1024, 160, (c2, w2, h2) => { c2.fillStyle = '#20242a'; c2.fillRect(0, 0, w2, h2); c2.fillStyle = '#ff5a5f'; c2.font = 'bold 110px system-ui'; c2.textAlign = 'center'; c2.fillText(names[k % 4], w2 / 2, 120); });
        const sgn = new THREE.Mesh(new THREE.PlaneGeometry(19, 3), new THREE.MeshStandardMaterial({ map: st, emissive: '#ffffff', emissiveMap: st, emissiveIntensity: 0.45 })); sgn.position.set(0, 12, 9.55); g.add(sgn); this.lampMats.push(sgn.material);
        const lot = canvasTex(512, 256, (c2, w2, h2) => { c2.fillStyle = '#3a3d42'; c2.fillRect(0, 0, w2, h2); c2.strokeStyle = '#f2f2f2'; c2.lineWidth = 3; for (let i = 0; i <= 16; i++) { const x = 16 + i * 30; c2.beginPath(); c2.moveTo(x, 10); c2.lineTo(x, 100); c2.moveTo(x, 156); c2.lineTo(x, 246); c2.stroke(); } });
        const lp = new THREE.Mesh(new THREE.PlaneGeometry(68, 24), new THREE.MeshStandardMaterial({ map: lot, roughness: 0.9, polygonOffset: true, polygonOffsetFactor: -2 })); lp.rotation.x = -Math.PI / 2; lp.position.set(0, 0.06, 20); g.add(lp);
        for (let i = 0; i < 6; i++) { B(0.2, 7, 0.2, M('#555'), -30 + i * 12, 0, 20); B(1.2, 0.2, 0.4, M('#ddd', { emissive: '#ffe6b0', emissiveIntensity: 0.6 }), -30 + i * 12, 7, 20); }
        const cs1 = Math.cos(g.rotation.y), sn1 = Math.sin(g.rotation.y); this.addCollider(this.rectPts(cx - 12 * sn1, cz - 12 * cs1, cs1, -sn1, 56, 36), gy - 1, gy + 12.5); }
      else { B(26, 0.6, 14, M('#f4f4f2'), 0, 5.4, 0); for (const x of [-9, 0, 9]) B(0.5, 5.4, 0.5, dark, x, 0, 0); B(26, 1.1, 14.2, red, 0, 5.2, 0);
        for (const x of [-7, 7]) { B(1, 1.6, 0.6, M('#e9ecef'), x, 0, 0); B(1.1, 0.4, 0.7, red, x, 1.6, 0); }
        B(14, 4, 6, M('#e9ecef'), 0, -0.3, -9); const sg = canvasTex(256, 128, (c, w2, h) => { c.fillStyle = '#c1121f'; c.fillRect(0, 0, w2, h); c.fillStyle = '#fff'; c.font = 'bold 54px system-ui'; c.textAlign = 'center'; c.fillText('PETROL', w2 / 2, 84); });
        const pole = B(0.4, 7, 0.4, dark, 14, 0, 7); void pole; const sgn = new THREE.Mesh(new THREE.PlaneGeometry(3, 1.5), new THREE.MeshStandardMaterial({ map: sg, emissive: '#ffffff', emissiveMap: sg, emissiveIntensity: 0.2 })); sgn.position.set(14, 7.6, 7.25); g.add(sgn); this.lampMats.push(sgn.material);
        const cs = Math.cos(g.rotation.y), sn = Math.sin(g.rotation.y), shx = cx + 0 * cs + -9 * sn, shz = cz - 0 * sn + -9 * cs; this.addCollider(this.rectPts(shx, shz, cs, -sn, 14, 6), gy - 1, gy + 3.7);
        for (const x of [-7, 7]) this.addCollider(this.rectPts(cx + x * cs, cz - x * sn, cs, -sn, 1.1, 0.7), gy - 0.5, gy + 2, 'prop'); }
      g.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } }); this.root.add(g); k++;
      (this.data.specials ||= []).push({ kind, x: cx, z: cz });
    }
  }
  instancedBuildings(boxes, roofs) {
    if (!boxes.length) return;
    const geo = new THREE.BoxGeometry(1, 1, 1); geo.translate(0, 0.5, 0);
    const info = new Float32Array(boxes.length * 2);
    geo.setAttribute('aInfo', new THREE.InstancedBufferAttribute(info, 2));
    const mesh = new THREE.InstancedMesh(geo, this.makeBuildingMaterial(false), boxes.length);
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), p = new THREE.Vector3(), s = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0), c = new THREE.Color();
    boxes.forEach((b, i) => {
      q.setFromAxisAngle(up, b.yaw); p.set(b.cx, b.base, b.cz); s.set(b.w, b.top - b.base, b.d);
      mesh.setMatrixAt(i, m.compose(p, q, s)); mesh.setColorAt(i, c.set(b.color)); info[i * 2] = b.seed; info[i * 2 + 1] = terrainH(b.cx, b.cz);
    });
    mesh.castShadow = mesh.receiveShadow = true; mesh.computeBoundingSphere(); this.root.add(mesh);
    { const R = mulberry32(77), flat = boxes.filter((b) => b.top - b.base > 7), n = Math.min(flat.length * 3, 12000);
      const rp = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0), new THREE.MeshStandardMaterial({ roughness: 0.6, metalness: 0.3 }), Math.max(1, n)); let k = 0;
      for (const b of flat) for (let j = 0; j < 3 && k < n; j++) { const cs = Math.cos(b.yaw), sn = Math.sin(b.yaw), lx = (R() - 0.5) * (b.w - 3), lz = (R() - 0.5) * (b.d - 3);
        const kind = R(), sz = kind < 0.6 ? [1.2, 0.9, 0.9] : kind < 0.85 ? [2.5, 2.6, 2.5] : [0.5, 3 + R() * 3, 0.5];
        q.setFromAxisAngle(up, b.yaw); p.set(b.cx + lx * cs + lz * sn, b.top, b.cz - lx * sn + lz * cs); s.set(...sz); rp.setMatrixAt(k, m.compose(p, q, s)); rp.setColorAt(k++, c.setScalar(kind < 0.6 ? 0.75 : kind < 0.85 ? 0.45 : 0.3)); }
      rp.count = k; rp.castShadow = true; rp.computeBoundingSphere(); this.root.add(rp); }
    if (roofs.length) {
      const rg = new THREE.BufferGeometry();
      const v = [-.5, 0, -.5, .5, 0, -.5, .5, 1, 0, -.5, 1, 0, -.5, 0, .5, .5, 0, .5];
      rg.setAttribute('position', new THREE.Float32BufferAttribute(v, 3));
      rg.setIndex([0, 3, 2, 0, 2, 1, 4, 5, 2, 4, 2, 3, 0, 4, 3, 1, 2, 5, 0, 1, 5, 0, 5, 4]); rg.computeVertexNormals();
      const rm = new THREE.InstancedMesh(rg.toNonIndexed(), new THREE.MeshStandardMaterial({ roughness: 0.75, flatShading: true }), roofs.length);
      rm.geometry.computeVertexNormals();
      roofs.forEach((r, i) => { q.setFromAxisAngle(up, r.yaw); p.set(r.cx, r.y, r.cz); s.set(r.w, r.h, r.d); rm.setMatrixAt(i, m.compose(p, q, s)); rm.setColorAt(i, c.set(r.color)); });
      rm.castShadow = rm.receiveShadow = true; rm.computeBoundingSphere(); this.root.add(rm);
    }
  }
  buildFootprints(list) {
    const geos = [], c = new THREE.Color(), R = this.rng;
    const palette = ['#e6dfd2', '#d6c9b0', '#cdbda0', '#d0d4d7', '#bdc1c4', '#d9b08c', '#efe8dc', '#c8b8a0'];
    for (const b of list) {
      const pts = b.pts; if (pts.length < 6) continue;
      const base = this.minGround(pts) - 0.6; let cx = 0, cz = 0; for (let i = 0; i < pts.length; i += 2) { cx += pts[i]; cz += pts[i + 1]; } cx /= pts.length / 2; cz /= pts.length / 2;
      const top = terrainH(cx, cz) + b.h;
      try {
        const shape = new THREE.Shape(); shape.moveTo(pts[0], -pts[1]); for (let i = 2; i < pts.length; i += 2) shape.lineTo(pts[i], -pts[i + 1]);
        const g = new THREE.ExtrudeGeometry(shape, { depth: top - base, bevelEnabled: false, steps: 1 });
        g.rotateX(-Math.PI / 2); g.translate(0, base, 0);
        const n = g.attributes.position.count, col = new Float32Array(n * 3), info = new Float32Array(n * 2);
        c.set(palette[(R() * palette.length) | 0]); const seed = R(), gy = terrainH(cx, cz);
        for (let i = 0; i < n; i++) { col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b; info[i * 2] = seed; info[i * 2 + 1] = gy; }
        g.setAttribute('color', new THREE.BufferAttribute(col, 3)); g.setAttribute('aInfo', new THREE.BufferAttribute(info, 2));
        g.deleteAttribute('uv'); geos.push(g);
        this.addCollider(pts, base, top);
      } catch (err) { /* skip malformed footprint */ }
      if (geos.length >= 3000) this.flushFootprints(geos);
    }
    this.flushFootprints(geos); this.buildingCount = (this.buildingCount || 0) + list.length;
  }
  flushFootprints(geos) {
    if (!geos.length) return;
    const merged = mergeGeometries(geos, false); geos.forEach((g) => g.dispose()); geos.length = 0;
    if (!merged) return;
    const mesh = new THREE.Mesh(merged, this.makeBuildingMaterial(true)); mesh.castShadow = mesh.receiveShadow = true; this.root.add(mesh);
  }

  // ---------------- landmarks (hand-modelled stand-ins at real coordinates) ----------------
  buildLandmarks(lms) {
    const M = (color, o = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.7, ...o });
    const bronze = M('#5b4a2e', { metalness: 0.6, roughness: 0.45 }), stone = M('#cfc6b4'), white = M('#f1efe9'), glass = M('#4f6a7f', { metalness: 0.5, roughness: 0.2 });
    const add = (lm, obj, yaw = 0) => { obj.position.set(lm.x, terrainH(lm.x, lm.z), lm.z); obj.rotation.y = yaw;
      obj.traverse((o) => { if (o.isMesh) { o.castShadow = o.receiveShadow = true; } }); this.root.add(obj); this.landmarkObjs.push(obj); return obj; };
    const box = (w, h, d, mat, x = 0, y = 0, z = 0) => { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat); m.position.set(x, y + h / 2, z); return m; };
    const rectCol = (lm, w, d, h, yaw = 0, ox = 0, oz = 0, kind = 'landmark') => {
      const c = Math.cos(yaw), s = Math.sin(yaw); const cx = lm.x + ox * c + oz * s, cz = lm.z - ox * s + oz * c;
      const pts = this.rectPts(cx, cz, c, -s, w, d); const g = this.minGround(pts) - 0.5; return this.addCollider(pts, g, terrainH(lm.x, lm.z) + h, kind);
    };
    for (const lm of lms) {
      if (lm.skipModel) continue;
      const G = new THREE.Group();
      switch (lm.kind) {
        case 'statue': { // Skanderbeg on horseback
          G.add(box(4, 3, 7, stone)); const horse = new THREE.Group(); horse.position.y = 3;
          horse.add(box(1.3, 1.3, 3.2, bronze, 0, 1.6, 0)); horse.add(box(0.6, 1.6, 0.7, bronze, 0, 2.3, 1.7)); horse.add(box(0.5, 0.6, 1.1, bronze, 0, 3.6, 2.1));
          for (const [x, z] of [[-.45, 1.2], [.45, 1.2], [-.45, -1.2], [.45, -1.2]]) horse.add(box(0.28, 1.7, 0.3, bronze, x, 0, z));
          horse.add(box(0.8, 1.4, 0.6, bronze, 0, 2.9, 0)); horse.add(box(0.4, 0.45, 0.4, bronze, 0, 4.3, 0.05)); horse.add(box(0.15, 0.15, 2.4, bronze, 0.5, 3.8, 0.9));
          G.add(horse); add(lm, G, -0.75); rectCol(lm, 4, 7, 7.5, -0.75); break;
        }
        case 'clocktower': {
          const t = new THREE.Mesh(new THREE.CylinderGeometry(2.4, 2.7, 22, 6), stone); t.position.y = 11; G.add(t);
          const top = new THREE.Mesh(new THREE.CylinderGeometry(2.9, 2.9, 2.2, 6), M('#e9e2d3')); top.position.y = 23; G.add(top);
          const roof = new THREE.Mesh(new THREE.ConeGeometry(3.1, 3.5, 6), M('#4c3a2a')); roof.position.y = 25.8; G.add(roof);
          for (let i = 0; i < 6; i += 2) { const f = new THREE.Mesh(new THREE.CircleGeometry(0.8, 20), white); const a = i / 6 * TAU + Math.PI / 6;
            f.position.set(Math.sin(a) * 2.55, 23, Math.cos(a) * 2.55); f.rotation.y = a; G.add(f); }
          add(lm, G); this.addCollider(this.rectPts(lm.x, lm.z, 1, 0, 5.4, 5.4), terrainH(lm.x, lm.z) - 1, terrainH(lm.x, lm.z) + 26, 'landmark'); break;
        }
        case 'stadium': {
          const a = 88, b = 64, N = 40; G.add(new THREE.Mesh(new THREE.PlaneGeometry(105, 68).rotateX(-Math.PI / 2).translate(0, 0.12, 0), M('#3f8a3a')));
          for (let i = 0; i < N; i++) {
            if (i % 10 === 0) continue; // four gates
            const t0 = i / N * TAU, t1 = (i + 1) / N * TAU, x0 = Math.cos(t0) * a, z0 = Math.sin(t0) * b, x1 = Math.cos(t1) * a, z1 = Math.sin(t1) * b;
            const len = Math.hypot(x1 - x0, z1 - z0), mx = (x0 + x1) / 2, mz = (z0 + z1) / 2, yaw = Math.atan2(-(z1 - z0), x1 - x0);
            const s = new THREE.Mesh(new THREE.BoxGeometry(len + 0.4, 12, 14), M(i % 2 ? '#b7bcc2' : '#a8adb3')); s.position.set(mx, 6, mz); s.rotation.y = yaw; G.add(s);
            const ux = (x1 - x0) / len, uz = (z1 - z0) / len;
            this.addCollider(this.rectPts(lm.x + mx, lm.z + mz, ux, uz, len + 0.4, 14), terrainH(lm.x, lm.z) - 1, terrainH(lm.x, lm.z) + 12, 'landmark');
          }
          for (const [x, z] of [[-70, -52], [70, -52], [-70, 52], [70, 52]]) { G.add(box(1.2, 34, 1.2, M('#777')), ); G.children[G.children.length - 1].position.set(x, 17, z);
            const l = box(6, 2.5, 1, M('#eee', { emissive: '#fff', emissiveIntensity: 0.0 }), x, 34, z); G.add(l); this.lampMats.push(l.material); }
          add(lm, G); break;
        }
        case 'palace': { // Palace of Youth and Sports: long hall with angular roof
          G.add(box(150, 12, 90, M('#c9c4b9'))); const rm = M('#8f969c', { metalness: 0.3 });
          const r1 = box(152, 1.2, 50, rm, 0, 11.5, -21); r1.rotation.x = -0.3; G.add(r1); const r2 = box(152, 1.2, 50, rm, 0, 11.5, 21); r2.rotation.x = 0.3; G.add(r2);
          G.add(box(60, 8, 6, glass, 0, 0, 47)); add(lm, G, 0.55); rectCol(lm, 150, 90, 24, 0.55); break;
        }
        case 'newborn': { // NEWBORN letters from a 5×7 bitmap font, each letter painted differently
          const font = { N: ['10001', '11001', '10101', '10011', '10001', '10001', '10001'], E: ['11111', '10000', '11110', '10000', '10000', '10000', '11111'],
            W: ['10001', '10001', '10001', '10101', '10101', '11011', '10001'], B: ['11110', '10001', '11110', '10001', '10001', '10001', '11110'],
            O: ['01110', '10001', '10001', '10001', '10001', '10001', '01110'], R: ['11110', '10001', '11110', '10100', '10010', '10001', '10001'] };
          const cols = ['#e63946', '#f4a261', '#2a9d8f', '#457b9d', '#e9c46a', '#8338ec', '#ff006e'], px = 0.6;
          'NEWBORN'.split('').forEach((ch, li) => {
            const geos = []; font[ch].forEach((row, ry) => row.split('').forEach((v, rx) => { if (v === '1') geos.push(new THREE.BoxGeometry(px * 1.01, px * 1.01, 1.3).translate(rx * px, (6 - ry) * px + px / 2 + 0.3, 0)); }));
            const lg = mergeGeometries(geos); const mesh = new THREE.Mesh(lg, M(cols[li], { roughness: 0.45 })); mesh.position.x = li * 3.9 - 13.2; G.add(mesh);
          });
          G.add(box(30, 0.3, 5, M('#9a958c'), 0, 0, 0)); add(lm, G, 0.35); rectCol(lm, 28, 1.6, 4.6, 0.35); break;
        }
        case 'hotel': { // Grand Hotel: 13-floor slab on a podium + rooftop sign
          G.add(box(56, 9, 26, M('#d8d2c4'))); G.add(box(48, 36, 16, M('#e7e2d6'), 0, 9, 0));
          const sign = canvasTex(512, 96, (g, w, h) => { g.fillStyle = '#111'; g.fillRect(0, 0, w, h); g.fillStyle = '#ffd36b'; g.font = 'bold 64px system-ui'; g.textAlign = 'center'; g.fillText('GRAND HOTEL', w / 2, 72); });
          const sm = new THREE.Mesh(new THREE.PlaneGeometry(26, 4.8), new THREE.MeshStandardMaterial({ map: sign, emissive: '#ffd36b', emissiveMap: sign, emissiveIntensity: 0.4 }));
          sm.position.set(0, 47.6, 8.1); G.add(sm); this.lampMats.push(sm.material);
          add(lm, G, 0.75); rectCol(lm, 56, 26, 45, 0.75); break;
        }
        case 'library': { // cube cluster wrapped in a metal net, crowned by domes
          const net = new THREE.MeshStandardMaterial({ map: this.tex.net, roughness: 0.6, metalness: 0.2 }); this.tex.net.repeat.set(4, 2);
          const R = mulberry32(99);
          const cubes = [[0, 0, 26, 16], [-24, -18, 18, 12], [24, -18, 18, 13], [-24, 18, 18, 11], [24, 18, 18, 12], [0, -26, 16, 10], [0, 26, 16, 10], [-28, 0, 14, 9], [28, 0, 14, 9]];
          for (const [x, z, s, h] of cubes) { G.add(box(s, h, s, net, x, 0, z));
            const nd = 2 + ((R() * 4) | 0); for (let k = 0; k < nd; k++) { const r = 1.5 + R() * (s / 6); const d = new THREE.Mesh(new THREE.SphereGeometry(r, 16, 8, 0, TAU, 0, Math.PI / 2), white);
              d.position.set(x + (R() - .5) * (s - 2 * r), h, z + (R() - .5) * (s - 2 * r)); G.add(d); } }
          const big = new THREE.Mesh(new THREE.SphereGeometry(8, 24, 12, 0, TAU, 0, Math.PI / 2), white); big.position.y = 16; G.add(big);
          add(lm, G, 0.1); rectCol(lm, 72, 72, 18, 0.1); break;
        }
        case 'cathedral': {
          const brick = M('#b4583e'), lite = M('#ebe3d4');
          G.add(box(20, 22, 50, lite)); const roof = new THREE.Mesh(new THREE.CylinderGeometry(1, 1, 50, 3), brick); roof.scale.set(12, 1, 7); roof.rotation.x = -Math.PI / 2; roof.position.y = 25.5; G.add(roof);
          for (const x of [-7.5, 7.5]) { G.add(box(7, 62, 7, lite, x, 0, 26)); const sp = new THREE.Mesh(new THREE.ConeGeometry(4.2, 12, 4), brick); sp.position.set(x, 68, 26); sp.rotation.y = Math.PI / 4; G.add(sp); }
          const cross = box(0.6, 6, 0.6, M('#d4af37', { metalness: 0.8 }), 0, 22, -24); G.add(cross);
          add(lm, G, 0.1); rectCol(lm, 22, 58, 30, 0.1, 0, 3); break;
        }
        case 'tower': {
          const geo = new THREE.BoxGeometry(46, 58, 18); geo.translate(0, 29, 0);
          geo.setAttribute('aInfo', new THREE.BufferAttribute(new Float32Array(geo.attributes.position.count * 2).map((v, i) => (i % 2 ? terrainH(lm.x, lm.z) : 0.77)), 2));
          G.add(new THREE.Mesh(geo, patchBuildingMaterial(new THREE.MeshStandardMaterial({ color: '#eef0f2', roughness: 0.6 }))));
          add(lm, G, 0.75); rectCol(lm, 46, 18, 58, 0.75); break;
        }
        case 'smallstatue': {
          G.add(box(2.2, 1.6, 2.2, stone)); G.add(box(0.8, 1.7, 0.5, bronze, 0, 1.6, 0)); G.add(box(0.55, 0.6, 0.45, bronze, 0, 3.3, 0));
          const arm = box(0.22, 1.1, 0.22, bronze, 0.6, 3.0, 0); arm.rotation.z = -0.5; G.add(arm); G.add(box(0.25, 0.25, 0.25, bronze, 0, 3.95, 0));
          add(lm, G, 0.4); rectCol(lm, 2.4, 2.4, 4.2, 0.4); break;
        }
        case 'mosque': {
          G.add(box(15, 9, 15, stone)); const d = new THREE.Mesh(new THREE.SphereGeometry(6.4, 24, 12, 0, TAU, 0, Math.PI / 2), M('#7f8a92', { metalness: 0.4 })); d.position.y = 9; G.add(d);
          const mn = new THREE.Mesh(new THREE.CylinderGeometry(1, 1.2, 30, 10), white); mn.position.set(9.5, 15, 6); G.add(mn);
          const cone = new THREE.Mesh(new THREE.ConeGeometry(1.25, 5, 10), M('#7f8a92')); cone.position.set(9.5, 32.5, 6); G.add(cone);
          add(lm, G, 0.2); rectCol(lm, 15, 15, 15, 0.2); this.addCollider(this.rectPts(lm.x + 9.5, lm.z + 6, 1, 0, 2.6, 2.6), terrainH(lm.x, lm.z) - 1, terrainH(lm.x, lm.z) + 35, 'landmark'); break;
        }
      }
    }
  }

  // ---------------- vegetation & furniture ----------------
  buildVegetation(data) {
    const R = mulberry32(42), cap = { low: 3000, med: 5000, high: 9000 }[this.quality];
    const trees = []; // x,z,s,type(0 broadleaf,1 pine)
    const okSpot = (x, z) => this.roadClear(x, z, -0.2) && !this.pointInBuilding(x, z) && Math.abs(x) < WORLD_HALF - 20 && Math.abs(z) < WORLD_HALF - 20;
    // street trees on big roads and the boulevard
    for (const e of this.edges) {
      if (trees.length > cap * 0.35) break;
      if (!(e.cls === 'primary' || e.cls === 'secondary' || e.cls === 'pedestrian')) continue;
      const A = this.nodes[e.a];
      for (let s = e.trimA + 6; s < e.len - e.trimB - 4; s += 13 + R() * 6) {
        for (const side of [-1, 1]) {
          const off = e.cls === 'pedestrian' ? e.halfW - 2.2 : e.halfW + e.sw - 0.9;
          const x = A.x + e.ux * s - e.uz * side * off, z = A.z + e.uz * s + e.ux * side * off;
          if (e.cls === 'pedestrian' ? !this.pointInBuilding(x, z) : okSpot(x, z)) trees.push([x, z, 0.8 + R() * 0.5, 0]);
        }
      }
    }
    // parks & forests
    for (const p of data.parks) {
      if (p.plaza) continue;
      let minx = Infinity, minz = Infinity, maxx = -Infinity, maxz = -Infinity;
      for (let i = 0; i < p.pts.length; i += 2) { minx = Math.min(minx, p.pts[i]); maxx = Math.max(maxx, p.pts[i]); minz = Math.min(minz, p.pts[i + 1]); maxz = Math.max(maxz, p.pts[i + 1]); }
      const area = (maxx - minx) * (maxz - minz), want = Math.min(cap * (p.forest ? 0.4 : 0.1), area / (p.forest ? 160 : 300));
      for (let k = 0, tries = 0; k < want && tries < want * 4; tries++) {
        const x = minx + R() * (maxx - minx), z = minz + R() * (maxz - minz);
        if (pointInPoly(p.pts, x, z) && okSpot(x, z)) { trees.push([x, z, 0.8 + R() * 0.7, p.forest && R() < 0.6 ? 1 : 0]); k++; }
      }
    }
    // rural hillsides (east & west)
    for (let tries = 0; trees.length < cap && tries < cap * 3; tries++) {
      const x = (R() * 2 - 1) * WORLD_HALF, z = (R() * 2 - 1) * WORLD_HALF;
      if (data.urban(x, z)) continue; if (R() > 0.25 + 0.6 * smooth(1300, 2600, x)) continue;
      if (okSpot(x, z)) trees.push([x, z, 0.8 + R() * 0.8, x > 1700 && R() < 0.55 ? 1 : 0]);
    }
    const n = trees.length, nb = trees.filter((t) => !t[3]).length, np = n - nb;
    const trunk = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.16, 0.26, 3.2, 6).translate(0, 1.6, 0), new THREE.MeshStandardMaterial({ color: '#5a4330', roughness: 1 }), n);
    // broadleaf crown = dark inner core + ~46 crossed leaf cards (alpha-tested foliage texture), normals pushed outward for soft canopy shading
    const RL = mulberry32(44), cards = [], core = [new THREE.IcosahedronGeometry(1.55, 1).translate(0, 4.8, 0), new THREE.IcosahedronGeometry(1.1, 1).translate(0.7, 5.6, 0.3)].map((g) => g.toNonIndexed());
    for (const g of core) { const uv = new Float32Array(g.attributes.position.count * 2); for (let k = 0; k < uv.length; k += 2) { uv[k] = 0.02; uv[k + 1] = 0.98; } g.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); }
    for (let i = 0; i < 46; i++) { const u = RL() * 2 - 1, th = RL() * TAU, rr = Math.cbrt(RL()), x = Math.sqrt(1 - u * u) * Math.cos(th) * 2.3 * rr, y = 4.9 + u * 1.9 * rr, z = Math.sqrt(1 - u * u) * Math.sin(th) * 2.3 * rr;
      const s = 1.5 + RL() * 1.1, p = new THREE.PlaneGeometry(s, s); p.rotateX((RL() - 0.5) * 1.6); p.rotateY(RL() * Math.PI); p.translate(x, y, z);
      const n = p.attributes.normal; for (let k = 0; k < n.count; k++) { const v = new THREE.Vector3(x, y - 4.9, z).normalize(); n.setXYZ(k, v.x, v.y + 0.3, v.z); } cards.push(p.toNonIndexed()); }
    const crownGeo = mergeGeometries([...core, ...cards]);
    const leafTex = canvasTex(256, 256, (c, W2, H2) => { c.clearRect(0, 0, W2, H2); c.fillStyle = '#0c0c0c'; c.fillRect(0, 0, 12, 12); // corner = opaque core
      for (let i = 0; i < 420; i++) { const x = 20 + Math.random() * (W2 - 40), y = 20 + Math.random() * (H2 - 40), d = Math.hypot(x - W2 / 2, y - H2 / 2); if (d > W2 * 0.46) continue;
        const l = 40 + Math.random() * 45 | 0; c.fillStyle = `rgb(${l},${l + 25},${l - 10})`; c.save(); c.translate(x, y); c.rotate(Math.random() * TAU); c.beginPath(); c.ellipse(0, 0, 9, 4.5, 0, 0, TAU); c.fill(); c.restore(); } });
    leafTex.colorSpace = THREE.SRGBColorSpace;
    const leafMat = new THREE.MeshStandardMaterial({ map: leafTex, alphaTest: 0.45, side: THREE.DoubleSide, roughness: 0.85, color: '#ffffff' });
    const crown = new THREE.InstancedMesh(crownGeo, leafMat, Math.max(1, nb));
    const pine = new THREE.InstancedMesh(mergeGeometries([new THREE.ConeGeometry(2.1, 4, 12).translate(0, 4.5, 0), new THREE.ConeGeometry(1.6, 3.5, 12).translate(0, 6.6, 0), new THREE.ConeGeometry(1.0, 3, 12).translate(0, 8.4, 0)]), new THREE.MeshStandardMaterial({ roughness: 0.95 }), Math.max(1, np));
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), p = new THREE.Vector3(), s = new THREE.Vector3(), c = new THREE.Color(), up = new THREE.Vector3(0, 1, 0);
    let ib = 0, ip = 0;
    trees.forEach(([x, z, sc, type], i) => {
      q.setFromAxisAngle(up, R() * TAU); p.set(x, terrainH(x, z) + (this.roadClear(x, z, 0) ? 0 : 0.2), z); s.set(sc, sc * (0.9 + R() * 0.3), sc);
      m.compose(p, q, s); trunk.setMatrixAt(i, m);
      if (type) { c.setHSL(0.30 + R() * 0.04, 0.45, 0.17 + R() * 0.06); pine.setMatrixAt(ip, m); pine.setColorAt(ip++, c); }
      else { c.setHSL(0.2 + R() * 0.08, 0.35 + R() * 0.2, 0.55 + R() * 0.25); crown.setMatrixAt(ib, m); crown.setColorAt(ib++, c); }
      const t = { x, z, r: 0.32 * sc, top: p.y + 3 * sc }; this.treeGrid.insert(t, x, z, x, z);
    });
    for (const im of [trunk, crown, pine]) { im.castShadow = true; im.receiveShadow = true; im.computeBoundingSphere(); this.root.add(im); }
    this.treeCount = n;
  }
  buildFurniture() {
    const R = mulberry32(5), lamps = [], benches = [], cap = { low: 1500, med: 2600, high: 4000 }[this.quality];
    for (const e of this.edges) {
      const A = this.nodes[e.a];
      if (e.car && e.sw > 0 && lamps.length < cap) {
        for (let s = e.trimA + 8, k = 0; s < e.len - e.trimB - 4; s += 34, k++) {
          const side = k % 2 ? 1 : -1, off = e.halfW + 0.55;
          lamps.push([A.x + e.ux * s - e.uz * side * off, A.z + e.uz * s + e.ux * side * off, Math.atan2(-e.uz, e.ux) + (side > 0 ? Math.PI : 0)]);
        }
      }
      if (e.cls === 'pedestrian') {
        for (let s = 10; s < e.len - 6; s += 18) for (const side of [-1, 1]) {
          const off = e.halfW - 3.6, x = A.x + e.ux * s - e.uz * side * off, z = A.z + e.uz * s + e.ux * side * off;
          if (!this.pointInBuilding(x, z)) benches.push([x, z, Math.atan2(-e.uz, e.ux)]);
          if (R() < 0.5) lamps.push([A.x + e.ux * (s + 9) - e.uz * side * (off + 1.2), A.z + e.uz * (s + 9) + e.ux * side * (off + 1.2), 0]);
        }
      }
    }
    const pole = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.07, 0.1, 7, 6).translate(0, 3.5, 0), new THREE.MeshStandardMaterial({ color: '#3c4147', metalness: 0.6, roughness: 0.4 }), Math.max(1, lamps.length));
    const headMat = new THREE.MeshStandardMaterial({ color: '#ddd', emissive: '#ffd59a', emissiveIntensity: 0 });
    const head = new THREE.InstancedMesh(new THREE.BoxGeometry(0.9, 0.18, 0.35).translate(0.5, 7, 0), headMat, Math.max(1, lamps.length));
    this.lampMats.push(headMat);
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), p = new THREE.Vector3(), s = new THREE.Vector3(1, 1, 1), up = new THREE.Vector3(0, 1, 0);
    lamps.forEach(([x, z, yaw], i) => { q.setFromAxisAngle(up, yaw + Math.PI / 2); p.set(x, terrainH(x, z) + 0.2, z); m.compose(p, q, s); pole.setMatrixAt(i, m); head.setMatrixAt(i, m); });
    const bench = new THREE.InstancedMesh(mergeGeometries([new THREE.BoxGeometry(1.9, 0.1, 0.55).translate(0, 0.48, 0), new THREE.BoxGeometry(1.9, 0.5, 0.08).translate(0, 0.78, -0.25),
      new THREE.BoxGeometry(0.1, 0.45, 0.5).translate(-0.85, 0.22, 0), new THREE.BoxGeometry(0.1, 0.45, 0.5).translate(0.85, 0.22, 0)]),
      new THREE.MeshStandardMaterial({ color: '#7b5a3c', roughness: 0.8 }), Math.max(1, benches.length));
    benches.forEach(([x, z, yaw], i) => { q.setFromAxisAngle(up, yaw); p.set(x, terrainH(x, z) + 0.09, z); m.compose(p, q, s); bench.setMatrixAt(i, m);
      const g = terrainH(x, z); this.addCollider(this.rectPts(x, z, Math.cos(yaw), -Math.sin(yaw), 1.9, 0.6), g - 0.3, g + 0.9, 'prop'); });
    for (const im of [pole, head, bench]) { im.castShadow = true; im.receiveShadow = true; im.computeBoundingSphere(); this.root.add(im); }
    this.lampCount = lamps.length;
  }

  // ---------------- queries used by gameplay ----------------
  solidAt(x, z) { // a collider tall enough to block a person standing on the ground here
    if (this.photo) return null; const list = this.colGrid.query(x, z, x, z, this._tmp), h = terrainH(x, z);
    for (const c of list) if (x >= c.minx && x <= c.maxx && z >= c.minz && z <= c.maxz && c.y1 > h + 1.2 && c.y0 < h + 2 && pointInPoly(c.pts, x, z)) return c;
    return null;
  }
  pointInBuilding(x, z) {
    if (this.photo) return null;
    const list = this.colGrid.query(x, z, x, z, this._tmp);
    for (const c of list) if (x >= c.minx && x <= c.maxx && z >= c.minz && z <= c.maxz && pointInPoly(c.pts, x, z)) return c;
    return null;
  }
  roadAt(x, z, out) {
    const list = this.roadGrid.query(x, z, x, z, this._tmp2); let best = null, bd = Infinity, bt = 0;
    for (const e of list) { const A = this.nodes[e.a], B = this.nodes[e.b]; const r = distPointSeg(x, z, A.x, A.z, B.x, B.z);
      const rel = r.d - e.halfW; if (rel < bd) { bd = rel; best = e; bt = r.t; } }
    out.edge = best; out.rel = bd; out.t = bt;
    out.sidewalk = !!best && best.sw > 0 && bd > 0 && bd < best.sw && bt * best.len > best.trimA && bt * best.len < best.len - best.trimB;
    out.onRoad = !!best && bd <= 0; return out;
  }
  // ground height under a point for an agent currently at height y (stands on roofs / props)
  groundAt(x, z, y, stepUp = 0.55, precise = false) {
    if (this.photo) return precise ? this.photo.ground(x, z, y, stepUp) : terrainH(x, z);
    let g = terrainH(x, z);
    const ri = this.roadAt(x, z, this._ri || (this._ri = {}));
    if (ri.sidewalk) g += 0.2; else if (ri.onRoad) g += ri.edge.car ? 0.06 : 0.09;
    const list = this.colGrid.query(x, z, x, z, this._tmp);
    for (const c of list) {
      if (x < c.minx || x > c.maxx || z < c.minz || z > c.maxz) continue;
      if (y >= c.y1 - stepUp && c.y1 > g && pointInPoly(c.pts, x, z)) g = c.y1;
    }
    return g;
  }
  // push a circle out of walls; returns info about the last wall hit (or null)
  collide(p, r, height, stepUp = 0.55, out = {}, precise = false) {
    out.hit = false; out.nx = 0; out.nz = 0; out.top = 0; out.col = null;
    if (this.photo) { if (precise) this.photo.collide(p, r, height, stepUp, out); const L = WORLD_HALF - 5; p.x = clamp(p.x, -L, L); p.z = clamp(p.z, -L, L); return out; }
    for (let pass = 0; pass < 2; pass++) {
      const list = this.colGrid.query(p.x - r, p.z - r, p.x + r, p.z + r, this._tmp);
      for (const c of list) {
        if (p.y >= c.y1 - stepUp || p.y + height <= c.y0) continue;
        if (p.x + r < c.minx || p.x - r > c.maxx || p.z + r < c.minz || p.z - r > c.maxz) continue;
        const h = circlePoly(c.pts, p.x, p.z, r);
        if (h) { p.x += h.nx * h.push; p.z += h.nz * h.push; out.hit = true; out.nx = h.nx; out.nz = h.nz; out.top = c.y1; out.col = c; }
      }
      const tl = this.treeGrid.query(p.x - r - 1, p.z - r - 1, p.x + r + 1, p.z + r + 1, this._tmp2);
      for (const t of tl) {
        if (p.y > t.top) continue; const dx = p.x - t.x, dz = p.z - t.z, d = Math.hypot(dx, dz), m = r + t.r;
        if (d < m && d > 1e-4) { p.x += dx / d * (m - d); p.z += dz / d * (m - d); out.hit = true; out.nx = dx / d; out.nz = dz / d; out.top = t.top; out.col = null; }
      }
    }
    const L = WORLD_HALF - 5; p.x = clamp(p.x, -L, L); p.z = clamp(p.z, -L, L);
    return out;
  }
  solidAt(x, y, z) {
    if (y < terrainH(x, z) + 0.2) return true;
    const list = this.colGrid.query(x, z, x, z, this._tmp);
    for (const c of list) if (y > c.y0 && y < c.y1 && x >= c.minx && x <= c.maxx && z >= c.minz && z <= c.maxz && pointInPoly(c.pts, x, z)) return true;
    return false;
  }
  // first blocked fraction along a segment (camera spring arm / pelican avoidance)
  rayFraction(ax, ay, az, bx, by, bz, step = 0.6) {
    if (this.photo) return this.photo.rayFraction(ax, ay, az, bx, by, bz);
    const len = Math.hypot(bx - ax, by - ay, bz - az), n = Math.max(1, Math.ceil(len / step));
    for (let i = 1; i <= n; i++) { const t = i / n; if (this.solidAt(ax + (bx - ax) * t, ay + (by - ay) * t, az + (bz - az) * t)) return (i - 1) / n; }
    return 1;
  }
  districtAt(x, z) { let best = null, bd = Infinity; for (const d of this.data.districts) { const dd = (d.x - x) ** 2 + (d.z - z) ** 2; if (dd < bd) { bd = dd; best = d; } } return best ? best.name : ''; }
  streetAt(x, z) {
    const list = this.roadGrid.query(x - 30, z - 30, x + 30, z + 30, this._tmp2); let best = '', bd = 35;
    for (const e of list) { if (!e.name) continue; const A = this.nodes[e.a], B = this.nodes[e.b]; const d = distPointSeg(x, z, A.x, A.z, B.x, B.z).d - e.halfW; if (d < bd) { bd = d; best = e.name; } }
    return best;
  }
  nearestLandmark(x, z, maxD = 120) { let best = null, bd = maxD; for (const l of this.data.landmarks) { const d = Math.hypot(l.x - x, l.z - z); if (d < bd) { bd = d; best = l; } } return best; }

  // ---------------- minimap base (4 m / px) ----------------
  buildMinimap(data) {
    const S = 1600, k = S / (WORLD_HALF * 2), cv = document.createElement('canvas'); cv.width = cv.height = S; const g = cv.getContext('2d');
    const X = (x) => (x + WORLD_HALF) * k, Z = (z) => (z + WORLD_HALF) * k;
    g.fillStyle = '#1d2621'; g.fillRect(0, 0, S, S);
    const poly = (pts, fill) => { g.beginPath(); g.moveTo(X(pts[0]), Z(pts[1])); for (let i = 2; i < pts.length; i += 2) g.lineTo(X(pts[i]), Z(pts[i + 1])); g.closePath(); g.fillStyle = fill; g.fill(); };
    for (const p of data.parks) poly(p.pts, p.plaza ? '#5a5a52' : p.forest ? '#1f3a22' : '#2d4f2c');
    g.lineCap = 'round';
    const draw = (filter, color, wmul) => { g.strokeStyle = color; for (const e of this.edges) { if (!filter(e)) continue; const A = this.nodes[e.a], B = this.nodes[e.b];
      g.lineWidth = Math.max(1, e.width * k * wmul); g.beginPath(); g.moveTo(X(A.x), Z(A.z)); g.lineTo(X(B.x), Z(B.z)); g.stroke(); } };
    for (const c of this.colliders) if (c.kind !== 'prop') poly(c.pts, '#3b4048');
    draw((e) => !e.car, '#8d8577', 1); draw((e) => e.car && e.cls === 'residential', '#7c8188', 1.1);
    draw((e) => e.car && e.cls !== 'residential' && e.cls !== 'primary', '#c9c9c3', 1.1); draw((e) => e.cls === 'primary', '#f0c75e', 1.1);
    this.mapCanvas = cv; this.mapScale = k;
  }
}
