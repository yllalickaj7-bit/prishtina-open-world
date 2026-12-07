// ============================================================================
// 09b TOUCH — mobile controls: virtual stick (move/steer/throttle), drag-to-look,
// context-sensitive action buttons that relabel per character / vehicle.
// All of it feeds the same named actions as keyboard & gamepad (input-systems skill).
// ============================================================================
class TouchControls {
  constructor(game) {
    this.g = game; this.joyId = null; this.lookIds = new Map(); this.t = 0;
    const joy = $('joy'), knob = $('joy-k'), layer = $('touch');
    $('tswitch').innerHTML = game.chars.map((c, i) => `<div class="tb" data-char="${i}">${CHAR_ICONS[c.type]}</div>`).join('');
    const R = 60;
    const setJoy = (t) => { const r = joy.getBoundingClientRect(), cx = r.left + r.width / 2, cy = r.top + r.height / 2;
      let dx = t.clientX - cx, dy = t.clientY - cy; const m = Math.hypot(dx, dy); if (m > R) { dx *= R / m; dy *= R / m; }
      knob.style.transform = `translate(${dx}px, ${dy}px)`; const [x, y] = Input.stick(dx / R, dy / R, 0.12); Input.touch.x = x; Input.touch.y = -y; };
    const resetJoy = () => { this.joyId = null; knob.style.transform = ''; Input.touch.x = 0; Input.touch.y = 0; };
    layer.addEventListener('touchstart', (e) => {
      for (const t of e.changedTouches) {
        const el = document.elementFromPoint(t.clientX, t.clientY), btn = el && el.closest('.tb');
        if (btn) { e.preventDefault(); this.press(btn, true); btn.dataset.tid = t.identifier; continue; }
        { const mr = $('minimap-wrap').getBoundingClientRect(); if (t.clientX >= mr.left && t.clientX <= mr.right && t.clientY >= mr.top && t.clientY <= mr.bottom) { e.preventDefault(); game.hud.openBig(true); continue; } }
        if (el && el.closest('#joy') && this.joyId === null) { e.preventDefault(); this.joyId = t.identifier; setJoy(t); continue; }
        this.lookIds.set(t.identifier, [t.clientX, t.clientY]); e.preventDefault();
      }
      if (game.audio.ctx && game.audio.ctx.state !== 'running') game.audio.ctx.resume();
    }, { passive: false });
    layer.addEventListener('touchmove', (e) => {
      e.preventDefault();
      for (const t of e.changedTouches) {
        if (t.identifier === this.joyId) { setJoy(t); continue; }
        const l = this.lookIds.get(t.identifier); if (l) { Input.mdx += (t.clientX - l[0]) * 1.5; Input.mdy += (t.clientY - l[1]) * 1.5; l[0] = t.clientX; l[1] = t.clientY; }
      }
    }, { passive: false });
    const end = (e) => {
      for (const t of e.changedTouches) {
        if (t.identifier === this.joyId) resetJoy();
        this.lookIds.delete(t.identifier);
        for (const b of layer.querySelectorAll('.tb')) if (b.dataset.tid == t.identifier) { this.press(b, false); delete b.dataset.tid; }
      }
    };
    layer.addEventListener('touchend', end); layer.addEventListener('touchcancel', end);
  }
  press(btn, down) {
    btn.classList.toggle('on', down);
    if (btn.dataset.char !== undefined) { if (down) this.g.switchTo(+btn.dataset.char); return; }
    const a = btn.dataset.act; if (!a) return;
    if (a === 'fs') { if (down) { const d = document.documentElement; (d.requestFullscreen || d.webkitRequestFullscreen || (() => {})).call(d); try { screen.orientation.lock('landscape'); } catch (e) { /* not supported */ } } return; }
    if (down) Input.touchPress(a); else Input.touchRelease(a);
  }
  update(dt) {
    this.t -= dt; if (this.t > 0) return; this.t = 0.25;
    const ch = this.g.active, human = ch.type === 'male' || ch.type === 'female', armed = this.g.combat.current(ch), L = (id, txt, show = true) => { const b = $(id); if (!b) return; b.innerHTML = txt; b.style.visibility = show ? 'visible' : 'hidden'; };
    document.querySelectorAll('#tswitch .tb').forEach((b, i) => b.classList.toggle('on', i === this.g.activeIdx));
    L('tb-jet', ch.jet && ch.jet.on ? 'JET<br>OFF' : 'JET', human && ch.state !== 'vehicle'); L('tb-weapon', 'WEAPON', ch.inv.length > 0); L('tb-mini', 'HUNT', ch.type === 'cat');
    L('tb-attack', armed ? WEAPONS[armed.id].icon + '<br>FIRE' : 'PUNCH', !!armed || human);
    if (ch.state === 'vehicle') { L('tb-jump', 'DRIFT'); L('tb-crouch', '', false); L('tb-sprint', '', false); L('tb-horn', 'HORN'); L('tb-interact', 'EXIT'); }
    else if (ch.type === 'dogbike' && ch.dogMode !== 'bike') { L('tb-jump', ch.dogMode === 'skate' ? 'OLLIE' : 'JUMP'); L('tb-crouch', '', false); L('tb-sprint', 'FAST'); L('tb-horn', 'WOOF'); L('tb-interact', ch.dogMode === 'skate' ? 'E<br>ZBRIT' : 'E<br>HIP'); }
    else if (ch.state === 'bike' || ch.type === 'dogbike') { L('tb-jump', 'HOP'); L('tb-crouch', '', false); L('tb-sprint', 'FAST'); L('tb-horn', 'BELL'); L('tb-interact', ch.type === 'dogbike' ? 'E<br>ZBRIT' : 'EXIT'); }
    else if (ch.type === 'pelican') { const air = ch.state === 'air'; L('tb-jump', air ? 'FLAP<br>UP' : 'TAKE<br>OFF'); L('tb-crouch', 'LAND', air); L('tb-sprint', 'DIVE', air); L('tb-horn', '', false); L('tb-interact', '', false); }
    else if (ch.type === 'cat') { L('tb-jump', 'LEAP'); L('tb-crouch', 'SNEAK'); L('tb-sprint', 'RUN'); L('tb-horn', 'MEOW'); L('tb-interact', '', false); }
    else if (ch.type === 'penguin') { L('tb-jump', 'HOP'); L('tb-crouch', 'SLIDE'); L('tb-sprint', 'RUN'); L('tb-horn', '', false); L('tb-interact', '', false); }
    else { L('tb-jump', 'JUMP'); L('tb-crouch', 'ROLL'); L('tb-sprint', 'RUN'); L('tb-horn', 'SHOUT'); L('tb-interact', 'E<br>ENTER'); }
  }
}
