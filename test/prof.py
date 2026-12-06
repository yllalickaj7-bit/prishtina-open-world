import json, pathlib, sys
from playwright.sync_api import sync_playwright
root = pathlib.Path(__file__).resolve().parent.parent
three = (root/'test'/'three_stub.js').read_text(); addon=(root/'test'/'addon_stub.js').read_text()
with sync_playwright() as p:
    b = p.chromium.launch(args=['--allow-file-access-from-files']); page = b.new_page()
    page.route('**/three.module.js', lambda r: r.fulfill(status=200, content_type='application/javascript', body=three))
    page.route('**/examples/jsm/**', lambda r: r.fulfill(status=200, content_type='application/javascript', body=addon))
    page.goto((root/'dist'/'index.html').as_uri())
    page.wait_for_function("!document.getElementById('btn-play').disabled")
    page.select_option('#sel-quality', sys.argv[1] if len(sys.argv)>1 else 'med')
    t0 = page.evaluate("performance.now()")
    page.click('#btn-play')
    page.wait_for_function("document.getElementById('start').style.display === 'none' || /failed/i.test(document.getElementById('status').textContent)", timeout=120000)
    print('build ms', page.evaluate("performance.now()") - t0)
    out = page.evaluate("""() => { const g = window.__game; const T = {};
      const wrap = (obj, name, key) => { const f = obj[name].bind(obj); obj[name] = (...a) => { const t = performance.now(); const r = f(...a); T[key] = (T[key]||0) + performance.now() - t; return r; }; };
      wrap(g.cars, 'update', 'cars'); wrap(g.peds, 'update', 'peds'); wrap(g.peds, 'render', 'pedsRender'); wrap(g.animals, 'update', 'animals'); wrap(g.env, 'update', 'env'); wrap(g.camRig, 'update', 'cam'); wrap(g.hud, 'update', 'hud'); wrap(g, 'updateChar', 'chars'); wrap(g.cars, 'render', 'carsRender'); wrap(g.animals, 'render', 'animRender');
      for (let i = 0; i < 200; i++) { g.last = performance.now() - 16.7; g.frame(); }
      for (const k in T) T[k] = +(T[k] / 200).toFixed(3); return T; }""")
    print(json.dumps(out))
    b.close()
