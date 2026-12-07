// ============================================================================
// 03b PHOTOREAL — Google Photorealistic 3D Tiles (the Google Earth mesh) at 1:1,
// streamed live with the player's own Map Tiles API key via 3DTilesRendererJS.
// The tiles become the visual world AND the collision world:
//   • player characters / the driven car / camera / pelican: BVH raycasts against tiles
//   • NPCs and traffic: a lazily-sampled ground height cache (cheap per-agent lookups)
// Google's terms don't allow pre-downloading or caching tiles, so they always stream.
// ============================================================================
class PhotorealTiles {
  constructor(game, apiKey) {
    this.g = game; this.key = apiKey; this.ready = false; this.failed = null; this.cell = 5;
    this.hc = new Map(); this.queue = []; this.queued = new Set(); this.mats = new Set();
    this.ray = new THREE.Raycaster(); this.ray.firstHitOnly = true; this.rayAll = new THREE.Raycaster();
    this._o = new THREE.Vector3(); this._d = new THREE.Vector3(); this._hits = []; this.calT = 0; this.sampleBudget = IS_TOUCH ? 30 : 70;
  }
  async init(report) {
    report('Loading the Google Earth 3D engine…');
    const [core, p3, pc, bvh] = await Promise.all([import('3d-tiles-renderer/three'), import('3d-tiles-renderer/three/plugins'), import('3d-tiles-renderer/core/plugins'), import('three-mesh-bvh')]);
    THREE.BufferGeometry.prototype.computeBoundsTree = bvh.computeBoundsTree;
    THREE.BufferGeometry.prototype.disposeBoundsTree = bvh.disposeBoundsTree;
    THREE.Mesh.prototype.raycast = bvh.acceleratedRaycast;
    const { camera, renderer, scene } = this.g;
    // "local:<url>" streams any other 3D Tiles tileset placed on the globe (own photogrammetry bakes, tests)
    const local = this.key.startsWith('local:');
    const tiles = this.tiles = new core.TilesRenderer(local ? this.key.slice(6) : undefined);
    if (!local) tiles.registerPlugin(new pc.GoogleCloudAuthPlugin({ apiToken: this.key, autoRefreshToken: true }));
    const draco = new DRACOLoader().setDecoderPath('./lib/three/examples/jsm/libs/draco/gltf/');
    tiles.registerPlugin(new p3.GLTFExtensionsPlugin({ dracoLoader: draco }));
    tiles.registerPlugin(new p3.TileCompressionPlugin());
    tiles.registerPlugin(new p3.TilesFadePlugin());
    // place Skanderbeg Square at the origin; ReorientationPlugin uses X = west, Z = north
    tiles.registerPlugin(new p3.ReorientationPlugin({ lat: GEO.lat0 * Math.PI / 180, lon: GEO.lon0 * Math.PI / 180, height: GEO.alt0 + 45 }));
    tiles.errorTarget = IS_TOUCH ? 26 : (this.g.quality === 'high' ? 10 : 16);
    tiles.setCamera(camera); tiles.setResolutionFromRenderer(camera, renderer);
    addEventListener('resize', () => tiles.setResolutionFromRenderer(camera, renderer));
    this.holder = new THREE.Group(); this.holder.rotation.y = Math.PI; // → +X east, -Z north (our convention)
    this.holder.add(tiles.group); scene.add(this.holder);
    tiles.addEventListener('load-model', ({ scene: s }) => s.traverse((o) => {
      if (!o.isMesh) return; o.geometry.computeBoundsTree(); o.castShadow = false; o.receiveShadow = false;
      const m = o.material; if (m) { m.toneMapped = false; this.mats.add(m); }
    }));
    tiles.addEventListener('dispose-model', ({ scene: s }) => s.traverse((o) => { if (o.isMesh) { if (o.geometry.disposeBoundsTree) o.geometry.disposeBoundsTree(); this.mats.delete(o.material); } }));
    tiles.addEventListener('load-error', (e) => { if (!e.tile) this.failed = (e.error && e.error.message) || 'root tileset failed'; });
    // wait for the ground under Skanderbeg Square, then calibrate heights so the square sits at y = 0
    report('Streaming Google Earth tiles for Prishtina…');
    camera.position.set(0, 60, 80); camera.lookAt(0, 0, 0); camera.updateMatrixWorld();
    const t0 = performance.now();
    while (performance.now() - t0 < 45000) {
      if (this.failed) throw new Error('Google tiles refused the key: ' + this.failed);
      camera.updateMatrixWorld(); tiles.update(); renderer.render(scene, camera);
      const y = this.rawDown(0, 0, 3000);
      if (y !== null && performance.now() - t0 > 2500) { this.holder.position.y -= y; this.holder.updateMatrixWorld(true); break; }
      await new Promise((r) => setTimeout(r, 120));
    }
    if (this.rawDown(0, 0, 3000) === null) throw new Error('No Google Earth tiles arrived (check the key, billing and that the Map Tiles API is enabled).');
    this.ready = true;
    setTerrainFn((x, z) => this.surfH(x, z));
  }
  // --- raycasts against loaded tiles ---
  rawDown(x, z, fromY, all = false) {
    const r = all ? this.rayAll : this.ray; this._o.set(x, fromY, z); this._d.set(0, -1, 0); r.set(this._o, this._d); r.far = fromY + 2000;
    this._hits.length = 0; r.intersectObject(this.tiles.group, true, this._hits);
    if (!this._hits.length) return null;
    if (!all) return this._hits[0].point.y;
    let lo = Infinity; for (const h of this._hits) lo = Math.min(lo, h.point.y); return lo;
  }
  cast(ox, oy, oz, dx, dy, dz, far) {
    this._o.set(ox, oy, oz); this._d.set(dx, dy, dz).normalize(); this.ray.set(this._o, this._d); this.ray.far = far;
    this._hits.length = 0; this.ray.intersectObject(this.tiles.group, true, this._hits); return this._hits.length ? this._hits[0] : null;
  }
  // --- cheap height cache for NPCs/traffic (lowest hit = street level under trees/awnings) ---
  ck(ix, iz) { return ix * 100003 + iz; }
  surfH(x, z) {
    const c = this.cell, fx = x / c, fz = z / c, ix = Math.floor(fx), iz = Math.floor(fz), tx = fx - ix, tz = fz - iz;
    const a = this.cellH(ix, iz), b = this.cellH(ix + 1, iz), d = this.cellH(ix, iz + 1), e = this.cellH(ix + 1, iz + 1);
    if (a === null || b === null || d === null || e === null) { const k = a ?? b ?? d ?? e; return k ?? this.nearestKnown(x, z); }
    return (a * (1 - tx) + b * tx) * (1 - tz) + (d * (1 - tx) + e * tx) * tz;
  }
  cellH(ix, iz) {
    const k = this.ck(ix, iz), v = this.hc.get(k);
    if (v === undefined) { if (!this.queued.has(k)) { this.queued.add(k); this.queue.push(ix, iz); } return null; }
    return v.h;
  }
  nearestKnown(x, z) { const f = this.g.active ? this.g.active.pos : null; return f && Math.hypot(f.x - x, f.z - z) < 30 ? f.y : this.lastAvg || 0; }
  update(dt) {
    if (!this.ready) return;
    const { camera } = this.g; camera.updateMatrixWorld(); this.tiles.update();
    // process sampling queue (nearest-first is approximated by FIFO from agents near the player)
    let n = 0; const now = performance.now();
    while (this.queue.length && n < this.sampleBudget) {
      const ix = this.queue.shift(), iz = this.queue.shift(), k = this.ck(ix, iz); this.queued.delete(k);
      const y = this.rawDown(ix * this.cell, iz * this.cell, 1500, true); n++;
      if (y !== null) { this.hc.set(k, { h: y, t: now }); this.lastAvg = this.lastAvg === undefined ? y : this.lastAvg * 0.98 + y * 0.02; }
    }
    if (this.queue.length > 6000) { for (let i = 0; i < 2000; i++) this.queued.delete(this.ck(this.queue[i * 2], this.queue[i * 2 + 1])); this.queue.splice(0, 4000); }
    // refresh old samples near the player as finer tiles stream in
    this.calT -= dt; if (this.calT <= 0) { this.calT = 0.5; const f = this.g.camRig.pivot; let k = 0;
      for (const [key, v] of this.hc) { if (now - v.t > 8000 && k < 120) { const ix = Math.round(key / 100003), iz = key - ix * 100003; if (Math.abs(ix * this.cell - f.x) + Math.abs(iz * this.cell - f.z) < 260) { this.hc.delete(key); k++; } } }
      if (this.hc.size > 60000) for (const [key] of this.hc) { const ix = Math.round(key / 100003), iz = key - ix * 100003; if (Math.abs(ix * this.cell - f.x) + Math.abs(iz * this.cell - f.z) > 900) this.hc.delete(key); } }
    // photographed textures carry daylight: dim them at night / in bad weather
    const env = this.g.env, k2 = clamp(1 - env.night * 0.78, 0.22, 1) * (0.8 + 0.2 * env.w.sun);
    if (Math.abs((this.lastK || 0) - k2) > 0.01) { this.lastK = k2; for (const m of this.mats) if (m.color) m.color.setScalar(k2); }
  }
  attribution() {
    const out = []; try { this.tiles.getAttributions(out); } catch (e) { /* older API */ }
    return out.filter((a) => a.type === 'string').map((a) => a.value).join(' · ');
  }
  // --- precise queries for the player ---
  ground(x, z, y, stepUp) { const h = this.cast(x, y + stepUp, z, 0, -1, 0, stepUp + 80); return h ? h.point.y : this.surfH(x, z); }
  collide(p, r, height, stepUp, out) {
    out.hit = false; out.nx = 0; out.nz = 0; out.top = 0; out.col = null;
    const heights = [stepUp + 0.12, Math.max(stepUp + 0.2, height * 0.85)];
    for (const hy of heights) for (let i = 0; i < 8; i++) {
      const a = i / 8 * TAU, dx = Math.sin(a), dz = Math.cos(a);
      const h = this.cast(p.x, p.y + hy, p.z, dx, 0, dz, r);
      if (h) { const push = r - h.distance; p.x -= dx * push; p.z -= dz * push; out.hit = true; out.nx = -dx; out.nz = -dz;
        const top = this.cast(p.x + dx * (h.distance + 0.25), p.y + 40, p.z + dz * (h.distance + 0.25), 0, -1, 0, 60); out.top = top ? top.point.y : p.y + 99; }
    }
    return out;
  }
  rayFraction(ax, ay, az, bx, by, bz) { const len = Math.hypot(bx - ax, by - ay, bz - az) || 1e-3; const h = this.cast(ax, ay, az, bx - ax, by - ay, bz - az, len); return h ? h.distance / len : 1; }
}
