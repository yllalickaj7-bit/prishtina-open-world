// ============================================================================
// 04 ENVIRONMENT — sky, sun/moon, time of day, weather, rain, particles
// ============================================================================
const WEATHERS = [
  { name: 'Clear', sun: 1.0, turb: 3.4, fogNear: 500, fogFar: 4200, wet: 0, rain: 0 },
  { name: 'Hazy', sun: 0.75, turb: 7, fogNear: 250, fogFar: 2200, wet: 0, rain: 0 },
  { name: 'Overcast', sun: 0.35, turb: 14, fogNear: 180, fogFar: 1600, wet: 0.2, rain: 0 },
  { name: 'Rain', sun: 0.18, turb: 18, fogNear: 90, fogFar: 900, wet: 1, rain: 1 },
  { name: 'Fog', sun: 0.3, turb: 12, fogNear: 25, fogFar: 380, wet: 0.35, rain: 0 },
];

class Environment {
  constructor(scene, renderer, quality) {
    this.scene = scene; this.renderer = renderer; this.quality = quality;
    this.hour = 17.3; this.timeScale = 60; this.timeLapse = false; this.weatherIdx = 0;
    this.w = { ...WEATHERS[0] }; this.flash = 0;
    this.sky = new Sky(); this.sky.scale.setScalar(9000); scene.add(this.sky);
    this.envSky = new Sky(); this.envSky.scale.setScalar(50); this.envScene = new THREE.Scene(); this.envScene.add(this.envSky);
    this.pmrem = new THREE.PMREMGenerator(renderer); this.envRT = null; this.lastEnvKey = '';
    this.hemi = new THREE.HemisphereLight('#cfe3ff', '#5d5a48', 0.9); scene.add(this.hemi);
    this.sun = new THREE.DirectionalLight('#fff4e0', 2.6); this.sun.castShadow = quality !== 'low';
    const ss = quality === 'high' ? 4096 : 2048; this.sun.shadow.mapSize.set(ss, ss);
    const sc = this.sun.shadow.camera; sc.left = -105; sc.right = 105; sc.top = 105; sc.bottom = -105; sc.near = 10; sc.far = 900;
    this.sun.shadow.bias = -0.0004; this.sun.shadow.normalBias = 0.6;
    scene.add(this.sun); scene.add(this.sun.target);
    scene.fog = new THREE.FogExp2('#c4cdd3', 0.0005); // exponential haze = aerial perspective
    this.sunDir = new THREE.Vector3(); this.fogDay = new THREE.Color('#b8c7d3'); this.fogDusk = new THREE.Color('#d39a7a'); this.fogNight = new THREE.Color('#0b111a');
    this.fogRain = new THREE.Color('#7c868e'); this._c = new THREE.Color();
    this.buildStars(); this.buildRain(); this.particles = new Particles(scene, quality);
  }
  buildStars() {
    const n = 1800, p = new Float32Array(n * 3), R = mulberry32(3);
    for (let i = 0; i < n; i++) { const u = R() * TAU, v = Math.acos(R() * 0.95); p[i * 3] = Math.sin(v) * Math.cos(u) * 7000; p[i * 3 + 1] = Math.cos(v) * 7000; p[i * 3 + 2] = Math.sin(v) * Math.sin(u) * 7000; }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(p, 3));
    this.starMat = new THREE.PointsMaterial({ color: '#ffffff', size: 2.2, sizeAttenuation: false, transparent: true, opacity: 0, fog: false, depthWrite: false });
    this.stars = new THREE.Points(g, this.starMat); this.stars.frustumCulled = false; this.scene.add(this.stars);
  }
  buildRain() {
    const n = this.quality === 'low' ? 2500 : 6000, pos = new Float32Array(n * 6), end = new Float32Array(n * 2), R = mulberry32(11);
    for (let i = 0; i < n; i++) { const x = R() * 70 - 35, y = R() * 40, z = R() * 70 - 35;
      pos.set([x, y, z, x, y, z], i * 6); end[i * 2] = 0; end[i * 2 + 1] = 1; }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('aEnd', new THREE.BufferAttribute(end, 1));
    this.rainMat = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, fog: false,
      uniforms: { uTime: { value: 0 }, uCam: { value: new THREE.Vector3() }, uOpacity: { value: 0 } },
      vertexShader: `attribute float aEnd; uniform float uTime; uniform vec3 uCam; varying float vA;
        void main(){ vec3 p = position; p.y = mod(p.y - uTime * 19.0, 40.0) - 18.0 + uCam.y;
          p.xz = mod(p.xz - uCam.xz + 35.0, 70.0) - 35.0 + uCam.xz; p.y += aEnd * 0.55; p.x += aEnd * 0.06; vA = aEnd;
          gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0); }`,
      fragmentShader: `uniform float uOpacity; varying float vA; void main(){ gl_FragColor = vec4(0.75,0.8,0.88, uOpacity * (0.25 + 0.35 * vA)); }`,
    });
    this.rain = new THREE.LineSegments(g, this.rainMat); this.rain.frustumCulled = false; this.scene.add(this.rain);
  }
  cycleWeather() { this.weatherIdx = (this.weatherIdx + 1) % WEATHERS.length; return WEATHERS[this.weatherIdx].name; }
  get weatherName() { return WEATHERS[this.weatherIdx].name; }
  update(dt, focus, cam, world, t) {
    // day 06:00–20:00 lasts 20 real minutes, night 20:00–06:00 lasts 3 real minutes
    const isDay = this.hour >= 6 && this.hour < 20; this.hour += dt * (this.timeLapse ? 0.5 : isDay ? 14 / 1200 : 10 / 180);
    this.hour = ((this.hour % 24) + 24) % 24;
    const tw = WEATHERS[this.weatherIdx];
    for (const k of ['sun', 'turb', 'fogNear', 'fogFar', 'rain']) this.w[k] = damp(this.w[k], tw[k], 0.6, dt);
    this.w.wet = damp(this.w.wet, tw.wet, tw.wet > this.w.wet ? 0.25 : 0.05, dt);
    // sun path for ~42.7°N (simplified)
    const hh = this.hour, ang = hh >= 6 && hh < 20 ? (hh - 6) / 14 * Math.PI : Math.PI + (((hh - 20) % 24 + 24) % 24) / 10 * Math.PI;
    const e = Math.asin(clamp(Math.sin(ang) * 0.86, -1, 1)), phi = ang - Math.PI / 2;
    this.sunDir.set(-Math.sin(phi) * Math.cos(e), Math.sin(e), Math.cos(phi) * Math.cos(e) * 0.85 + 0.15).normalize();
    const night = smooth(0.06, -0.14, this.sunDir.y), dusk = smooth(0.35, 0.02, this.sunDir.y) * (1 - night);
    this.night = night;
    for (const s of [this.sky, this.envSky]) {
      const u = s.material.uniforms; u.sunPosition.value.copy(this.sunDir); u.turbidity.value = this.w.turb; u.rayleigh.value = 0.75 + dusk * 1.7 + this.w.rain; // paler, hazier Balkan sky (less cartoon blue)
      u.mieCoefficient.value = 0.006 + this.w.turb * 0.0007; u.mieDirectionalG.value = 0.8;
    }
    this.sky.position.copy(cam.position);
    // lights
    const day = 1 - night; this.flash = Math.max(0, this.flash - dt * 4);
    if (this.w.rain > 0.6 && Math.random() < dt * 0.05) this.flash = 1;
    this.sun.intensity = (3.9 * day * this.w.sun) + night * 0.22;
    this.sun.color.setHSL(0.075 + 0.04 * (1 - dusk), 0.75 * dusk + 0.22, 0.6 + 0.24 * (1 - dusk));
    if (night > 0.5) this.sun.color.set('#9fb6ff');
    const dir = night > 0.5 ? (this._moon ||= new THREE.Vector3()).set(-this.sunDir.x, Math.max(0.35, -this.sunDir.y), -this.sunDir.z).normalize() : this.sunDir;
    this.sun.position.set(focus.x + dir.x * 400, focus.y + dir.y * 400, focus.z + dir.z * 400);
    this.sun.target.position.set(focus.x, focus.y, focus.z); this.sun.target.updateMatrixWorld();
    this.hemi.intensity = (0.12 + 0.36 * day) * (0.7 + 0.3 * this.w.sun) + this.flash * 2.5 + night * 0.3;
    this.hemi.color.setHSL(0.58, 0.5, 0.55 + 0.25 * day);
    // fog & exposure
    const fc = this._c.copy(this.fogDay).lerp(this.fogDusk, dusk * 0.7).lerp(this.fogRain, this.w.rain * 0.7 + (1 - this.w.sun) * 0.2).lerp(this.fogNight, night * 0.92);
    this.scene.fog.color.copy(fc); this.scene.fog.density = 2.1 / (this.w.fogFar * (1 - night * 0.35));
    this.renderer.toneMappingExposure = lerp(0.56, 0.4, night) * (0.88 + 0.12 * this.w.sun) + this.flash * 0.6;
    this.starMat.opacity = night * (1 - this.w.rain) * (this.w.turb < 10 ? 1 : 0.2); this.stars.position.copy(cam.position);
    // world material hooks
    WorldUniforms.uNight.value = smooth(0.1, -0.05, this.sunDir.y);
    WorldUniforms.uWet.value = this.w.wet;
    for (const m of world.lampMats) m.emissiveIntensity = WorldUniforms.uNight.value * 2.2;
    if (world.roadMats) for (const k of ['primary', 'secondary', 'residential', 'plain', 'paving']) { const m = world.roadMats[k]; if (m) { m.roughness = lerp(0.88, 0.32, this.w.wet); m.metalness = this.w.wet * 0.15; } }
    // rain
    this.rainMat.uniforms.uTime.value = t; this.rainMat.uniforms.uCam.value.copy(cam.position); this.rainMat.uniforms.uOpacity.value = this.w.rain;
    this.rain.visible = this.w.rain > 0.02;
    // environment map (re-bake when sun moves noticeably)
    const key = Math.round(this.hour * 4) + ':' + this.weatherIdx;
    if (key !== this.lastEnvKey) {
      this.lastEnvKey = key; const old = this.envRT;
      this.envRT = this.pmrem.fromScene(this.envScene, 0, 0.1, 200);
      this.scene.environment = this.envRT.texture; this.scene.environmentIntensity = 0.25 + 0.4 * day;
      if (old) old.dispose();
    }
    this.particles.update(dt, cam);
  }
  clockText() { const h = Math.floor(this.hour), m = Math.floor((this.hour - h) * 60); return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`; }
}

// Pooled CPU particle system (smoke, dust, sparks) — single draw call.
class Particles {
  constructor(scene, quality) {
    const n = this.n = quality === 'low' ? 400 : 900;
    this.pos = new Float32Array(n * 3); this.vel = new Float32Array(n * 3); this.life = new Float32Array(n); this.max = new Float32Array(n);
    this.size = new Float32Array(n); this.col = new Float32Array(n * 3); this.alpha = new Float32Array(n); this.grow = new Float32Array(n); this.a0 = new Float32Array(n); this.next = 0;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('aSize', new THREE.BufferAttribute(this.size, 1).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('aCol', new THREE.BufferAttribute(this.col, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('aAlpha', new THREE.BufferAttribute(this.alpha, 1).setUsage(THREE.DynamicDrawUsage));
    this.mat = new THREE.ShaderMaterial({ transparent: true, depthWrite: false,
      uniforms: { uScale: { value: 600 } },
      vertexShader: `attribute float aSize; attribute vec3 aCol; attribute float aAlpha; uniform float uScale; varying vec3 vC; varying float vA;
        void main(){ vC = aCol; vA = aAlpha; vec4 mv = modelViewMatrix * vec4(position,1.0); gl_PointSize = aSize * uScale / max(1.0, -mv.z); gl_Position = projectionMatrix * mv; }`,
      fragmentShader: `varying vec3 vC; varying float vA; void main(){ vec2 d = gl_PointCoord - 0.5; float r = dot(d,d); if (r > 0.25) discard; gl_FragColor = vec4(vC, vA * (1.0 - r * 4.0)); }` });
    this.points = new THREE.Points(g, this.mat); this.points.frustumCulled = false; scene.add(this.points);
  }
  emit(x, y, z, vx, vy, vz, life, size, r, g, b, a = 0.6, grow = 1.5) {
    const i = this.next; this.next = (this.next + 1) % this.n;
    this.pos[i * 3] = x; this.pos[i * 3 + 1] = y; this.pos[i * 3 + 2] = z; this.vel[i * 3] = vx; this.vel[i * 3 + 1] = vy; this.vel[i * 3 + 2] = vz;
    this.life[i] = life; this.max[i] = life; this.size[i] = size; this.grow[i] = grow; this.col[i * 3] = r; this.col[i * 3 + 1] = g; this.col[i * 3 + 2] = b; this.alpha[i] = a; this.a0[i] = a;
  }
  update(dt, cam) {
    for (let i = 0; i < this.n; i++) {
      if (this.life[i] <= 0) { this.alpha[i] = 0; continue; }
      this.life[i] -= dt; const k = this.life[i] / this.max[i];
      this.pos[i * 3] += this.vel[i * 3] * dt; this.pos[i * 3 + 1] += this.vel[i * 3 + 1] * dt; this.pos[i * 3 + 2] += this.vel[i * 3 + 2] * dt;
      this.vel[i * 3] *= 0.98; this.vel[i * 3 + 2] *= 0.98; this.size[i] += this.grow[i] * dt;
      this.alpha[i] = Math.max(0, k) * this.a0[i];
    }
    const a = this.points.geometry.attributes; a.position.needsUpdate = a.aSize.needsUpdate = a.aCol.needsUpdate = a.aAlpha.needsUpdate = true;
    this.mat.uniforms.uScale.value = innerHeight / (2 * Math.tan((cam.fov * Math.PI / 180) / 2));
  }
}
