// ============================================================================
// 02 DATA — geospatial pipeline: one normalized WorldData schema fed by
//   (a) the BAKED Prishtina dataset (offline fallback, below), or
//   (b) an OpenStreetMap Overpass JSON export (real streets + footprints).
// Landmark coordinates are real (Wikipedia/OSM-sourced). Baked street polylines
// are hand-approximated around those anchors; the procedural pass fills the rest.
// WorldData = { source, roads:[{name,cls,width,oneway,pts:[x,z..]}],
//   buildings:[{pts,h,name}], parks:[{name,pts,forest}], landmarks:[...], districts:[...] }
// ============================================================================
const ROAD_CLASS = {
  primary:     { width: 18, speed: 14, lanes: 2, sidewalk: 4.5, cars: true },
  secondary:   { width: 14, speed: 12, lanes: 1, sidewalk: 4,   cars: true },
  tertiary:    { width: 11, speed: 11, lanes: 1, sidewalk: 3.5, cars: true },
  residential: { width: 8,  speed: 8,  lanes: 1, sidewalk: 3,   cars: true },
  service:     { width: 6,  speed: 6,  lanes: 1, sidewalk: 0,   cars: true },
  pedestrian:  { width: 16, speed: 0,  lanes: 0, sidewalk: 0,   cars: false },
  footway:     { width: 3,  speed: 0,  lanes: 0, sidewalk: 0,   cars: false },
  raceway:     { width: 16, speed: 0,  lanes: 0, sidewalk: 0,   cars: false },
};

// Real landmark anchors (lat/lon). approx:true = position estimated, not sourced.
const LANDMARKS = [
  { id: 'skanderbeg', name: 'Skanderbeg Square', lat: 42.6636, lon: 21.1638, kind: 'statue' },
  { id: 'clock', name: 'Clock Tower (Sahatkulla)', lat: 42.66674, lon: 21.16726, kind: 'clocktower', building: true },
  { id: 'stadium', name: 'Fadil Vokrri Stadium', lat: 42.6630, lon: 21.1569, kind: 'stadium', building: true },
  { id: 'palace', name: 'Palace of Youth and Sports', lat: 42.6611, lon: 21.1572, kind: 'palace', building: true },
  { id: 'newborn', name: 'NEWBORN Monument', lat: 42.660539, lon: 21.158209, kind: 'newborn' },
  { id: 'grandhotel', name: 'Grand Hotel Prishtina', lat: 42.66005, lon: 21.1594889, kind: 'hotel', building: true },
  { id: 'library', name: 'National Library of Kosovo', lat: 42.65722, lon: 21.16222, kind: 'library', building: true },
  { id: 'cathedral', name: 'Cathedral of St Mother Teresa', lat: 42.65639, lon: 21.15944, kind: 'cathedral', building: true },
  { id: 'government', name: 'Government Building', lat: 42.6630, lon: 21.1656, kind: 'tower', building: true, approx: true },
  { id: 'clinton', name: 'Bill Clinton Statue', lat: 42.6575, lon: 21.1533, kind: 'smallstatue', approx: true },
  { id: 'mosque', name: 'Çarshia Mosque', lat: 42.6665, lon: 21.1666, kind: 'mosque', building: true, approx: true },
  { id: 'germia', name: 'Gërmia Park', lat: 42.6730, lon: 21.1950, kind: 'park' },
];
const DISTRICTS_LL = [
  ['Qendra', 42.6630, 21.1630], ['Çarshia (Old Town)', 42.6670, 21.1675], ['Pejton', 42.6575, 21.1615],
  ['Dardania', 42.6525, 21.1555], ['Ulpiana', 42.6545, 21.1475], ['Arbëria (Dragodan)', 42.6595, 21.1440],
  ['Kodra e Diellit', 42.6590, 21.1800], ['Mati 1', 42.6640, 21.1760], ['Velania', 42.6560, 21.1720],
  ['Lakrishte', 42.6500, 21.1650], ['Kalabria', 42.6450, 21.1560], ['Tophane', 42.6705, 21.1630],
  ['Kodra e Trimave', 42.6730, 21.1720], ['Bregu i Diellit', 42.6520, 21.1760], ['Gërmia', 42.6730, 21.1950],
  ['Emshir', 42.6400, 21.1650], ['Lagjja e Muhaxherëve', 42.6690, 21.1520], ['Zona Industriale', 42.6430, 21.1180],
];

// Main arteries (approximate geometry, real names). [lat,lon] pairs.
const J1 = [42.6594, 21.1588];  // Grand Hotel / Bill Clinton junction
const E1 = [42.6588, 21.1600];  // south end of pedestrian boulevard
const BAKED_ROADS = [
  ['Bulevardi Nëna Terezë', 'pedestrian', [[42.6655, 21.1658], [42.6636, 21.1638], [42.6622, 21.1621], [42.6611, 21.1609], [42.6600, 21.1603], E1]],
  ['Bulevardi Nëna Terezë', 'secondary', [E1, [42.6572, 21.1599], [42.6556, 21.1600], [42.6535, 21.1604], [42.6510, 21.1610], [42.6490, 21.1580], [42.6470, 21.1540]]],
  ['Bulevardi Bill Klinton', 'primary', [J1, [42.6586, 21.1565], [42.6576, 21.1540], [42.6564, 21.1510], [42.6549, 21.1470], [42.6532, 21.1420], [42.6514, 21.1370], [42.6494, 21.1310], [42.6474, 21.1250]]],
  ['Bulevardi Dëshmorët e Kombit', 'primary', [[42.6705, 21.1585], [42.6680, 21.1586], [42.6655, 21.1588], [42.6630, 21.1589], [42.6610, 21.1588], J1]],
  ['Rruga Luan Haradinaj', 'tertiary', [[42.6600, 21.1500], [42.6598, 21.1545], J1]],
  ['Rruga Luan Haradinaj', 'tertiary', [J1, E1]],
  ['Rruga Agim Ramadani', 'secondary', [[42.6705, 21.1700], [42.6670, 21.1695], [42.6645, 21.1683], [42.6620, 21.1668], [42.6598, 21.1655], [42.6575, 21.1645], [42.6550, 21.1640], [42.6520, 21.1636], [42.6480, 21.1640]]],
  ['Rruga UÇK', 'secondary', [[42.6650, 21.1520], [42.6648, 21.1560], [42.6646, 21.1588], [42.6646, 21.1612], [42.6644, 21.1632], [42.6644, 21.1660], [42.6645, 21.1683]]],
  ['Rruga Garibaldi', 'tertiary', [[42.6625, 21.1648], [42.6612, 21.1632], [42.6600, 21.1618], [42.6585, 21.1612]]],
  ['Unaza e Veriut', 'primary', [[42.6720, 21.1450], [42.6715, 21.1520], [42.6705, 21.1585], [42.6705, 21.1640], [42.6705, 21.1700], [42.6700, 21.1760], [42.6690, 21.1820]]],
  ['Rruga e Gërmisë', 'secondary', [[42.6690, 21.1820], [42.6700, 21.1870], [42.6712, 21.1910], [42.6725, 21.1945], [42.6732, 21.1985], [42.6745, 21.2030]]],
  ['Rruga e Kodrës së Diellit', 'secondary', [[42.6620, 21.1668], [42.6612, 21.1720], [42.6602, 21.1780], [42.6592, 21.1840], [42.6585, 21.1900]]],
  ['Rruga Prishtinë–Pejë (M9)', 'primary', [[42.6600, 21.1500], [42.6610, 21.1440], [42.6620, 21.1370], [42.6630, 21.1300], [42.6640, 21.1230], [42.6650, 21.1150]]],
  ['Rruga Prishtinë–Graçanicë', 'primary', [[42.6480, 21.1640], [42.6440, 21.1655], [42.6400, 21.1675], [42.6370, 21.1690], [42.6340, 21.1705]]],
  ['Rruga Lidhja e Pejës', 'tertiary', [[42.6510, 21.1610], [42.6495, 21.1625], [42.6480, 21.1640]]],
  ['Rruga Elez Berisha', 'primary', [[42.6474, 21.1250], [42.6455, 21.1212], [42.6436, 21.1176], [42.6418, 21.1143], [42.6402, 21.1100], [42.6390, 21.1060]]],
  ['Rruga Ilaz Agushi', 'footway', [[42.6655, 21.1658], [42.6662, 21.1665], [42.6664, 21.1680], [42.6670, 21.1695]]],
];
const BAKED_PARKS = [
  { name: 'Parku i Gërmisë', forest: true, ll: [[42.6800, 21.1850], [42.6820, 21.2050], [42.6740, 21.2150], [42.6650, 21.2120], [42.6660, 21.1980], [42.6735, 21.1880]] },
  { name: 'Kampusi Universitar', ll: [[42.6585, 21.1608], [42.6585, 21.1638], [42.6560, 21.1638], [42.6560, 21.1608]] },
  { name: 'Parku i Qytetit', ll: [[42.6690, 21.1600], [42.6690, 21.1640], [42.6675, 21.1650], [42.6670, 21.1605]], approx: true },
  { name: 'Sheshi Skënderbeu', plaza: true, ll: [[42.6641, 21.1630], [42.6641, 21.1646], [42.6631, 21.1646], [42.6631, 21.1630]] },
  { name: 'Sheshi i Newborn', plaza: true, ll: [[42.6609, 21.1576], [42.6609, 21.1590], [42.6601, 21.1590], [42.6601, 21.1576]] },
];

function llPts(ll) { const out = []; for (const [la, lo] of ll) { const p = GEO.project(la, lo); out.push(p.x, p.z); } return out; }
function makeLandmarks() { return LANDMARKS.map((l) => ({ ...l, ...GEO.project(l.lat, l.lon) })); }
function makeDistricts() { return DISTRICTS_LL.map(([name, la, lo]) => ({ name, ...GEO.project(la, lo) })); }

function bakedWorldData() {
  const roads = BAKED_ROADS.map(([name, cls, ll]) => ({ name, cls, width: ROAD_CLASS[cls].width, oneway: false, pts: llPts(ll) }));
  // ---- procedural neighbourhood streets: rotated grid patches (Voronoi-assigned) ----
  const patches = [
    { x: -150, z: 250, rot: 0.70, sp: 105 },  // centre / Pejton
    { x: -1050, z: 950, rot: 0.32, sp: 120 }, // Dardania / Ulpiana
    { x: -1750, z: 200, rot: 0.10, sp: 135 }, // Arbëria / Dragodan
    { x: 900, z: 300, rot: -0.22, sp: 125 },  // Kodra e Diellit / Velania
    { x: 300, z: -800, rot: 0.15, sp: 120 },  // Tophane / Kodra e Trimave
    { x: -700, z: -650, rot: 0.45, sp: 125 }, // Muhaxherët
    { x: 200, z: 1650, rot: 0.05, sp: 140 },  // Lakrishte / Emshir
    { x: -900, z: 2000, rot: 0.25, sp: 140 }, // Kalabria
  ];
  const urban = (x, z) => Math.hypot((x + 150) / 1.15, z - 300) < 2150 && x < 1850 && !(x > 1300 && z < -500);
  const nearestPatch = (x, z) => { let b = 0, bd = Infinity; patches.forEach((p, i) => { const d = (x - p.x) ** 2 + (z - p.z) ** 2; if (d < bd) { bd = d; b = i; } }); return b; };
  const arterySegs = [];
  for (const r of roads) for (let i = 0; i + 3 < r.pts.length; i += 2) arterySegs.push([r.pts[i], r.pts[i + 1], r.pts[i + 2], r.pts[i + 3], r.width]);
  const keepOut = makeLandmarks().filter((l) => l.building || l.kind === 'newborn' || l.kind === 'statue');
  const tooClose = (ax, az, bx, bz) => {
    const mx = (ax + bx) / 2, mz = (az + bz) / 2;
    for (const l of keepOut) { const rr = l.kind === 'stadium' ? 130 : l.kind === 'palace' ? 110 : 55; if (Math.hypot(mx - l.x, mz - l.z) < rr) return true; }
    for (const [x1, z1, x2, z2, w] of arterySegs) {
      const d1 = distPointSeg(mx, mz, x1, z1, x2, z2).d;
      if (d1 < w * 0.5 + 22) {
        const dot = Math.abs(((bx - ax) * (x2 - x1) + (bz - az) * (z2 - z1)) / (Math.hypot(bx - ax, bz - az) * Math.hypot(x2 - x1, z2 - z1) + 1e-6));
        if (dot > 0.8) return true;   // near-duplicate of an artery
      }
    }
    return false;
  };
  patches.forEach((p, pi) => {
    const c = Math.cos(p.rot), s = Math.sin(p.rot), R = 1500, n = Math.ceil(R / p.sp);
    const L = (i, j) => ({ x: p.x + (i * c - j * s) * p.sp, z: p.z + (i * s + j * c) * p.sp });
    const ok = (q) => urban(q.x, q.z) && nearestPatch(q.x, q.z) === pi;
    for (let dir = 0; dir < 2; dir++) {
      for (let a = -n; a <= n; a++) {
        let run = [];
        const flush = () => { if (run.length >= 4) roads.push({ name: '', cls: 'residential', width: 8, oneway: false, pts: run }); run = []; };
        for (let b = -n; b <= n; b++) {
          const q0 = dir ? L(a, b) : L(b, a), q1 = dir ? L(a, b + 1) : L(b + 1, a);
          if (ok(q0) && ok(q1) && !tooClose(q0.x, q0.z, q1.x, q1.z)) { if (!run.length) run.push(q0.x, q0.z); run.push(q1.x, q1.z); }
          else flush();
        }
        flush();
      }
    }
  });
  const parks = BAKED_PARKS.map((p) => ({ name: p.name, forest: !!p.forest, plaza: !!p.plaza, pts: llPts(p.ll) }));
  return { source: 'baked', procedural: true, urban, roads, buildings: [], parks, landmarks: makeLandmarks(), districts: makeDistricts() };
}

// ---- OpenStreetMap (Overpass JSON) importer -> same schema --------------------
function osmToWorldData(json) {
  const els = json.elements || [];
  const nodes = new Map();
  for (const e of els) if (e.type === 'node') nodes.set(e.id, e);
  const wayPts = (w) => {
    const out = [];
    if (w.geometry) for (const g of w.geometry) { if (!g) continue; const p = GEO.project(g.lat, g.lon); out.push(p.x, p.z); }
    else if (w.nodes) for (const id of w.nodes) { const n = nodes.get(id); if (!n) continue; const p = GEO.project(n.lat, n.lon); out.push(p.x, p.z); }
    return out;
  };
  const inWorld = (pts) => { for (let i = 0; i < pts.length; i += 2) if (Math.abs(pts[i]) < WORLD_HALF - 50 && Math.abs(pts[i + 1]) < WORLD_HALF - 50) return true; return false; };
  const HW = { motorway: 'primary', trunk: 'primary', primary: 'primary', secondary: 'secondary', tertiary: 'tertiary',
    motorway_link: 'secondary', trunk_link: 'secondary', primary_link: 'secondary', secondary_link: 'tertiary', tertiary_link: 'tertiary',
    residential: 'residential', unclassified: 'residential', living_street: 'residential', service: 'service',
    pedestrian: 'pedestrian', footway: 'footway', path: 'footway', steps: 'footway', cycleway: 'footway' };
  const roads = [], buildings = [], parks = [];
  for (const e of els) {
    if (e.type !== 'way' || !e.tags) continue;
    const t = e.tags, pts = wayPts(e);
    if (pts.length < 4 || !inWorld(pts)) continue;
    if (t.highway && HW[t.highway]) {
      const cls = HW[t.highway]; let width = ROAD_CLASS[cls].width;
      if (t.lanes) width = Math.max(width * 0.6, Math.min(28, parseFloat(t.lanes) * 3.4 + 1));
      if (t.highway === 'pedestrian') width = 10;
      roads.push({ name: t.name || '', cls, width, oneway: t.oneway === 'yes', pts, osmNodes: e.nodes || null });
    } else if (t.building && pts.length >= 8) {
      if (pts[0] === pts[pts.length - 2] && pts[1] === pts[pts.length - 1]) pts.length -= 2;
      let h = parseFloat(t.height);
      if (!(h > 0)) { const lv = parseFloat(t['building:levels']); h = lv > 0 ? lv * 3.2 + 1 : ({ house: 7, apartments: 18, commercial: 12, retail: 6, garage: 3, shed: 3, school: 10 }[t.building] || 9); }
      buildings.push({ pts, h: clamp(h, 2.5, 160), name: t.name || '' });
    } else if ((t.leisure === 'park' || t.landuse === 'grass' || t.landuse === 'forest' || t.natural === 'wood') && pts.length >= 8) {
      parks.push({ name: t.name || '', forest: t.landuse === 'forest' || t.natural === 'wood', pts });
    }
  }
  if (!roads.length) throw new Error('No highway ways found in this file.');
  // keep every landmark for labels/map; skip our stand-in model where OSM already has the real footprint
  const landmarks = makeLandmarks().map((l) => ({ ...l, skipModel: !!l.building && buildings.some((b) => pointInPoly(b.pts, l.x, l.z)) }));
  return { source: 'osm', procedural: !json.__photoreal, procMask: buildings.length < 50 ? null : (() => { const a = GEO.project(42.672, 21.148), b = GEO.project(42.652, 21.178); return (x, z) => !(x > a.x && x < b.x && z > a.z && z < b.z); })(), urban: (x, z) => Math.hypot(x + 150, z - 300) < 2300, roads, buildings: buildings.slice(0, 30000), parks, landmarks, districts: makeDistricts() };
}

// ---- live OpenStreetMap download (Overpass API) with Cache-API persistence ----
const OVERPASS_ENDPOINTS = ['https://overpass-api.de/api/interpreter', 'https://overpass.private.coffee/api/interpreter', 'https://maps.mail.ru/osm/tools/overpass/api/interpreter'];
function overpassQuery(withBuildings) {
  const bb = '42.632,21.104,42.690,21.205', bbB = '42.652,21.148,42.672,21.178';
  return `[out:json][timeout:90];(way["highway"~"^(motorway|trunk|primary|secondary|tertiary|motorway_link|trunk_link|primary_link|secondary_link|tertiary_link|residential|unclassified|living_street|pedestrian)$"](${bb});`
    + (withBuildings ? `way["building"](${bbB});` : '') + `way["leisure"="park"](${bb});way["landuse"="forest"](${bb}););out geom;`;
}
async function fetchOSMLive(withBuildings, report) {
  const q = overpassQuery(withBuildings), key = 'https://pow.cache/osm-v1-' + (withBuildings ? 'b' : 'r');
  let cache = null; try { cache = await caches.open('prishtina-osm'); const hit = await cache.match(key); if (hit) { report('Real streets loaded from cache'); return await hit.json(); } } catch (e) { /* no Cache API */ }
  for (const ep of OVERPASS_ENDPOINTS) {
    try {
      report(`Downloading real streets from OpenStreetMap (${new URL(ep).host})…`);
      const ctl = new AbortController(), to = setTimeout(() => ctl.abort(), 45000);
      const res = await fetch(ep, { method: 'POST', body: 'data=' + encodeURIComponent(q), headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, signal: ctl.signal });
      clearTimeout(to); if (!res.ok) throw new Error('HTTP ' + res.status);
      const txt = await res.text(); const json = JSON.parse(txt);
      if (!json.elements || json.elements.length < 50) throw new Error('empty result');
      try { if (cache) await cache.put(key, new Response(txt, { headers: { 'Content-Type': 'application/json' } })); } catch (e) { /* quota */ }
      return json;
    } catch (err) { console.warn('Overpass failed', ep, err); }
  }
  return null;
}
