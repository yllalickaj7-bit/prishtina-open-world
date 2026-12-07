"""Real-GPU-path render test (SwiftShader WebGL) of the deployed site served locally."""
import sys, json, time
from playwright.sync_api import sync_playwright
URL = 'http://127.0.0.1:8765/index.html'
shots = sys.argv[1] if len(sys.argv) > 1 else 'basic'
with sync_playwright() as p:
    b = p.chromium.launch(args=['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'])
    page = b.new_page(viewport={'width': 960, 'height': 540}); page.set_default_timeout(240000)
    errs = []
    page.on('pageerror', lambda e: errs.append('pageerror: ' + str(e)))
    page.on('console', lambda m: errs.append(f'{m.type}: {m.text}') if m.type in ('error', 'warning') else None)
    page.route('**/overpass**', lambda r: r.abort()); page.route('**/api/interpreter', lambda r: r.abort())
    page.goto(URL)
    page.wait_for_function("!document.getElementById('btn-play').disabled", timeout=60000)
    page.evaluate("document.getElementById('osm-live').checked = false; document.getElementById('mp').checked = false")
    page.select_option('#sel-quality', 'low')
    t0 = time.time(); page.click('#btn-play')
    page.wait_for_function("document.getElementById('start').style.display === 'none' || /failed/i.test(document.getElementById('status').textContent)", timeout=240000)
    print('build s', round(time.time() - t0, 1), page.inner_text('#status'))
    page.evaluate('() => { const g = window.__game; g.timer = null; g.renderer.setAnimationLoop(null); g.__render = g.renderer.render.bind(g.renderer); g.renderer.render = () => {}; }')
    _shot = page.screenshot
    def shot(path):
        page.evaluate('() => { const g = window.__game; g.__render(g.scene, g.camera); }'); page.wait_for_timeout(300); _shot(path=path)
    def frames(n, keys='[]'):
        page.evaluate(f"""() => {{ const g = window.__game; const ks = {keys}; for (let i = 0; i < {n}; i++) {{ for (const k of ks) window.__I.down.add(k); g.last = performance.now() - 33; g.frame(); }} for (const k of ks) window.__I.down.delete(k); }}""")
    frames(20); shot('/tmp/r_spawn.png')
    # close-up of characters: put camera in front of Arben
    page.evaluate("""() => { const g = window.__game; g.camRig.yaw += Math.PI; g.camRig.zoom = 0.6; g.camRig.pitch = 0.1; }""")
    frames(30); shot('/tmp/r_arben.png')
    frames(40, "['KeyW','ShiftLeft']"); shot('/tmp/r_run.png')
    page.evaluate("() => { const g = window.__game; g.switchTo(1); }"); frames(40); page.evaluate("() => { const g = window.__game; g.camRig.yaw += Math.PI; g.camRig.zoom=0.6 }"); frames(25, "['KeyW']"); shot('/tmp/r_drita.png')
    page.evaluate("() => { const g = window.__game; g.switchTo(3); }"); frames(40); frames(60, "['Space']"); frames(40, "['KeyW']"); shot('/tmp/r_peli.png')
    frames(150, "['KeyS']"); out = page.evaluate("() => { const c = window.__game.chars[3]; return [c.state, c.pos.y - window.__T(c.pos.x, c.pos.z)]; }"); print('pelican after S:', out)
    frames(200); out = page.evaluate("() => { const c = window.__game.chars[3]; return [c.state, c.pos.y - window.__T(c.pos.x, c.pos.z)]; }"); print('pelican after glide:', out)
    # newborn
    page.evaluate("() => { const g = window.__game; g.switchTo(0); const l = g.world.data.landmarks.find(l => l.id === 'newborn'); g.teleport(l.x + 10, l.z + 16); }"); frames(90)
    page.evaluate("() => { const g = window.__game; const l = g.world.data.landmarks.find(l => l.id === 'newborn'); const c = g.active; g.camRig.yaw = Math.atan2(l.x - c.pos.x, l.z - c.pos.z); g.camRig.zoom = 1.6; g.camRig.pitch = 0.15; }"); frames(40); shot('/tmp/r_newborn.png')
    # hero car
    page.evaluate("() => { const g = window.__game; const h = g.heroCar; g.teleport(h.x + 2.4, h.z + 1.5); }"); frames(80)
    page.evaluate("() => { const g = window.__game; const h = g.heroCar, c = g.active; g.camRig.yaw = Math.atan2(h.x - c.pos.x, h.z - c.pos.z); g.camRig.zoom = 1.2; }"); frames(30); shot('/tmp/r_car.png')
    page.evaluate("() => { window.__I.edge.add('KeyE'); }"); frames(2); frames(90, "['KeyW']"); shot('/tmp/r_drive.png')
    print('state', page.evaluate("() => [window.__game.active.state, window.__game.active.vehicle && window.__game.active.vehicle.hero ? 'hero' : 'other', window.__game.renderer.info.render.calls, window.__game.fps.toFixed(1)]"))
    print('ERRORS', json.dumps(errs[:15], indent=1))
    b.close()
