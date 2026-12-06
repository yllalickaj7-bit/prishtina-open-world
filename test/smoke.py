"""Headless smoke test: runs the game's simulation with a proxy-stubbed three.js.
Catches JS errors in our own code paths and NaNs in the simulation."""
import json, sys, pathlib
from playwright.sync_api import sync_playwright

root = pathlib.Path(__file__).resolve().parent.parent
html = (root / 'dist' / 'index.html').as_uri()
three = (root / 'test' / 'three_stub.js').read_text()
addon = (root / 'test' / 'addon_stub.js').read_text()
quality = sys.argv[1] if len(sys.argv) > 1 else 'med'
osm = sys.argv[2] if len(sys.argv) > 2 else None

SCRIPT = r"""
async (q) => {
  const g = window.__game; const out = { errors: [] };
  const step = (n, keys = []) => { for (let i = 0; i < n; i++) { for (const k of keys) Input.down.add(k); g.last = performance.now() - 1000 / 60; g.frame(); } for (const k of keys) Input.down.delete(k); };
  const press = (code) => { Input.edge.add(code); if (code === 'Space') Input.jumpBufferT = g.time; };
  const finite = (c) => [c.pos.x, c.pos.y, c.pos.z].every(Number.isFinite);
  const snap = (label) => { console.log('PHASE ' + label + ' t=' + g.time.toFixed(1) + ' mem=' + (performance.memory ? (performance.memory.usedJSHeapSize/1e6).toFixed(0) : '?')); out[label] = g.chars.map((c) => ({ n: c.name, st: c.state, x: +c.pos.x.toFixed(1), y: +c.pos.y.toFixed(2), z: +c.pos.z.toFixed(1), ok: finite(c) })); };
  window.Input = window.Input || null;
  try {
    snap('spawn');
    step(60);
    press('KeyW'); step(120, ['KeyW', 'ShiftLeft']); snap('arbenRun');
    press('Space'); step(40, ['KeyW']); snap('arbenJump');
    press('Digit2'); step(30); press('Space'); step(10); press('Space'); step(60, ['KeyW']); snap('drita');
    press('Digit3'); step(30); step(20, ['Space']); step(60, ['KeyW']); snap('cat');
    press('Digit4'); step(30); step(150, ['Space']); step(120, ['KeyW']); step(200, ['KeyD']); snap('pelicanFly');
    out.pelAlt = g.chars[3].pos.y - terrainH(g.chars[3].pos.x, g.chars[3].pos.z); out.pelSpeed = g.chars[3].fly.speed;
    press('Digit5'); step(30); step(240, ['KeyW']); step(60, ['KeyW', 'KeyA']); snap('rex'); out.rexV = g.chars[4].bike.v;
    // drive: put Arben next to the nearest car and press E
    press('Digit1'); step(20);
    const a = g.chars[0]; const car = g.cars.cars.find((c) => c.mode !== 'off');
    out.carModes = g.cars.cars.reduce((m, c) => (m[c.mode] = (m[c.mode] || 0) + 1, m), {});
    if (car) { a.pos.x = car.x + 1.5; a.pos.z = car.z; a.pos.y = terrainH(a.pos.x, a.pos.z); a.state = 'ground'; step(2); press('KeyE'); step(2);
      out.inCar = a.state; step(180, ['KeyW']); out.carSpeed = a.vehicle ? a.vehicle.speed : null; step(60, ['KeyW', 'KeyA', 'Space']); step(45, ['KeyS']); out.exitSpeed = a.vehicle && a.vehicle.speed; press('KeyE'); step(5); out.afterExit = a.state; }
    // bicycle
    const slot = g.racks.slots.find((s) => !s.taken); if (slot) { a.pos.x = slot.x + 0.5; a.pos.z = slot.z; a.pos.y = terrainH(a.pos.x, a.pos.z); step(2); press('KeyE'); step(2); out.onBike = a.state; step(180, ['KeyW']); out.bikeV = a.bike ? a.bike.v : null; press('KeyE'); step(100, ['KeyS']); press('KeyE'); step(3); out.bikeExit = a.state; }
    // weather / time / map teleport
    press('KeyR'); press('KeyR'); press('KeyR'); step(30); g.env.hour = 22; step(30); out.weather = g.env.weatherName; out.night = g.env.night;
    g.teleport(2400, -1000); step(200); snap('teleportGermia');
    g.teleport(-500, 600); step(300); snap('final'); const t0 = performance.now(); step(300); out.msPerFrame = (performance.now() - t0) / 300;
    out.stats = { edges: g.world.edges.length, nodes: g.world.nodes.length, buildings: g.world.buildingCount, colliders: g.world.colliders.length, trees: g.world.treeCount, lamps: g.world.lampCount,
      peds: g.peds.activeCount(), pedStates: g.peds.p.reduce((m, p) => (p.active && (m[p.state] = (m[p.state] || 0) + 1), m), {}), animals: g.animals.counts(),
      cars: g.cars.active().length, traffic: g.cars.active().filter((c) => c.mode === 'traffic').length, avgTrafficSpeed: (() => { const t = g.cars.active().filter((c) => c.mode === 'traffic'); return t.reduce((s, c) => s + c.speed, 0) / Math.max(1, t.length); })(),
      pedNaN: g.peds.p.filter((p) => p.active && !(Number.isFinite(p.x) && Number.isFinite(p.z) && Number.isFinite(p.y))).length,
      carNaN: g.cars.cars.filter((c) => c.mode !== 'off' && !(Number.isFinite(c.x) && Number.isFinite(c.z))).length, time: g.time };
  } catch (e) { out.errors.push(String(e && e.stack || e)); }
  return out;
}
"""

with sync_playwright() as p:
    b = p.chromium.launch(args=['--allow-file-access-from-files'])
    page = b.new_page()
    errs = []
    page.on('pageerror', lambda e: errs.append('pageerror: ' + str(e)))
    page.on('console', lambda m: errs.append(f'console.{m.type}: {m.text}') if m.type in ('error', 'warning', 'log') else None)
    page.route('**/three.module.js', lambda r: r.fulfill(status=200, content_type='application/javascript', body=three))
    page.route('**/examples/jsm/**', lambda r: r.fulfill(status=200, content_type='application/javascript', body=addon))
    page.goto(html)
    page.wait_for_function("document.getElementById('btn-play') && !document.getElementById('btn-play').disabled", timeout=20000)
    page.select_option('#sel-quality', quality)
    if osm:
        page.set_input_files('#osm-file', osm)
        page.wait_for_timeout(1500)
        print('STATUS after OSM:', page.inner_text('#status'))
    page.click('#btn-play')
    page.wait_for_function("document.getElementById('start').style.display === 'none' || /failed/i.test(document.getElementById('status').textContent)", timeout=120000)
    print('STATUS:', page.inner_text('#status'))
    # expose module-scoped Input/terrainH for the script via the game object
    page.evaluate("() => { window.Input = window.__game && window.__game.__input; }")
    res = page.evaluate("() => { const g = window.__game; return !!g; }")
    if not res:
        print('NO GAME', errs); sys.exit(1)
    import threading
    out = None
    try:
      out = page.evaluate(SCRIPT.replace('Input.', 'window.__I.').replace('terrainH(', 'window.__T('), quality)
    except Exception as ex: print('EXC', str(ex)[:200])
    print(json.dumps(out, indent=1)[:6000])
    print('ERRORS:', json.dumps(errs[:20], indent=1))
    b.close()
