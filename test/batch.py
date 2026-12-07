import time, json
from playwright.sync_api import sync_playwright
URL='http://127.0.0.1:8765/index.html'
with sync_playwright() as p:
    b=p.chromium.launch(args=['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist'])
    page=b.new_page(viewport={'width':960,'height':540}); page.set_default_timeout(300000)
    errs=[]
    page.on('pageerror',lambda e: errs.append('pageerror: '+str(e)))
    page.on('console',lambda m: errs.append(f'{m.type}: {m.text}') if m.type in('error','warning') else None)
    page.route('**/overpass**',lambda r:r.abort()); page.route('**/api/interpreter',lambda r:r.abort()); page.route('**/realtime/**',lambda r:r.abort())
    page.goto(URL); page.wait_for_function("!document.getElementById('btn-play').disabled",timeout=60000)
    page.evaluate("document.getElementById('osm-live').checked=false;document.getElementById('mp').checked=false")
    page.select_option('#sel-quality','low'); t0=time.time(); page.click('#btn-play')
    page.wait_for_function("document.getElementById('start').style.display==='none'||/failed/i.test(document.getElementById('status').textContent)",timeout=300000)
    print('build',round(time.time()-t0,1),page.inner_text('#status'))
    page.evaluate('()=>{const g=window.__game;g.timer=null;g.renderer.setAnimationLoop(null);g.__render=g.renderer.render.bind(g.renderer);g.renderer.render=()=>{};}')
    def frames(n,keys='[]'):
        page.evaluate(f"()=>{{const g=window.__game;const ks={keys};for(let i=0;i<{n};i++){{for(const k of ks)window.__I.down.add(k);g.last=performance.now()-33;g.frame();}}for(const k of ks)window.__I.down.delete(k);}}")
    def shot(path): page.evaluate('()=>{const g=window.__game;g.__render(g.scene,g.camera)}'); page.wait_for_timeout(300); page.screenshot(path=path)
    print(page.evaluate("()=>{const g=window.__game,w=g.world;return {bld:w.buildingCount,rounds:(w.rounds||[]).length,specials:JSON.stringify((w.data.specials||[]).reduce((m,s)=>(m[s.kind]=(m[s.kind]||0)+1,m),{})),cars:g.cars.active().length,variants:[...new Set(g.cars.active().map(c=>c.variant))].length,arts:g.artifacts&&Object.keys(g.artifacts).join(" ")}}"))
    frames(30); shot('/tmp/b_spawn.png')
    # running feel: speed after 1s sprint
    frames(30,"['KeyW','ShiftLeft']"); print('run',page.evaluate("()=>{const c=window.__game.active;return Math.hypot(c.vel.x,c.vel.z).toFixed(2)}"))
    # foot race
    page.evaluate("()=>window.__game.circuit.start('foot')"); frames(160); frames(300,"['KeyW']")
    print('foot race',page.evaluate("()=>{const c=window.__game.circuit;return {mode:c.mode,t:c.t.toFixed(1),p:c.player.prog,r:c.racers.map(r=>r.prog)}}")); shot('/tmp/b_race.png')
    page.evaluate("()=>window.__game.circuit.end()")
    page.evaluate("()=>window.__game.circuit.start('car')"); frames(160); frames(200,"['KeyW']")
    print('car race',page.evaluate("()=>{const g=window.__game,c=g.circuit;return {mode:c.mode,st:g.active.state,p:c.player.prog,r:c.racers.map(r=>r.prog)}}")); shot('/tmp/b_carrace.png')
    page.evaluate("()=>{const g=window.__game;g.circuit.end();if(g.active.state==='vehicle')g.tryExitVehicle?g.tryExitVehicle(g.active):0}")
    # shooting a ped -> hitfx + cower
    r=page.evaluate("""()=>{const g=window.__game,ch=g.active;const p=g.peds.p.find(p=>p.active);if(!p)return 'noped';g.moveActiveTo(p.x+4,p.z,window.__T(p.x+4,p.z)+0.2);
      const ks=Object.keys(g.combat);return ks.join(',')}"""); print('combat keys',r)
    print('errors',errs[:15])
    b.close()
