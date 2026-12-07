// ============================================================================
// 14 UI — on-screen "Komandat" help (PC / phone tabs) and the rotating weapon
// locker (wheel of slots: rotate with A/D, arrows, mouse wheel or swipe; pick
// with Enter / F / click / tap).
// ============================================================================
const HELP_PC = [
  ['Të përgjithshme', [['1–6 / Tab', 'Zgjidh personazhin: Yll, Teuta Selimi, Stitch, Blerjon, Maxi, Pingo'], ['Shigjetat / miu', 'Kthe kamerën (klik në lojë e kap miun) · rrota: zoom'],
    ['M / klik në minimap', 'Udhëtim i shpejtë: harta me emrat e vendeve (Stadiumi Fadil Vokrri, Çarshia, Kolegji AAB…) — kliko për t\'u teleportuar'], ['H', 'Kjo listë'], ['P', 'Pauzë'], ['T · [ ]', 'Shpejto kohën · ora −1 / +1'], ['R', 'Ndërro motin'], ['Esc', 'Mbyll dritaret']]],
  ['Në këmbë', [['W A S D', 'Lëviz'], ['Shift', 'Vrapo'], ['Space', 'Kërce (Teuta: dyfish) · mbaje te muri për t\'u ngjitur'], ['C / Ctrl', 'Rrokullisje'], ['E', 'Hyr / dil nga makina, motorri, biçikleta']]],
  ['Armët', [['F / klik i majtë', 'Gjuaj ose godit (pa armë = grusht)'], ['Klik i djathtë (mbaje)', 'Shenjo me armë'], ['L', 'Dollapi i armëve (rrotullo me A/D ose rrotën, zgjidh me Enter)'], ['X', 'Arma tjetër me shpejtësi'], ['G', 'Lësho armën'], ['—', 'Merr armë, ❤ kuti ndihme dhe 🛡 jelekë duke kaluar sipër tyre']]],
  ['Makina', [['W / S', 'Gaz / frena dhe mbrapa'], ['A / D', 'Majtas / djathtas'], ['Space', 'Frena e dorës (drift)'], ['Q', 'Bori'], ['E', 'Dil']]],
  ['Motorr / biçikletë', [['W', 'Gaz / pedalo (Shift = më shpejt)'], ['S', 'Frena'], ['A / D', 'Kthehu'], ['Space', 'Kërce mbi trotuar'], ['Q', 'Zile']]],
  ['Jetpack (Yll, Teuta)', [['J', 'Ndize / fike'], ['Space (mbaje)', 'Fluturo lart'], ['W A S D', 'Drejtimi në ajër']]],
  ['Stitch 🐈', [['Space (mbaje)', 'Kërcim i fuqishëm'], ['C', 'Ec fshehurazi'], ['F', 'Ngrihet në dy këmbë dhe gjuan'], ['B', 'Gjueti pëllumbash']]],
  ['Blerjon 🐦', [['Space', 'Rrah krahët / ngrihu'], ['W', 'Përpara'], ['S', 'Ulu poshtë'], ['A / D', 'Kthehu'], ['Shift', 'Zhytje'], ['C', 'Ulu në tokë']]],
  ['Maxi 🐕', [['E', 'Biçikletë → skateboard → në këmbë (E pranë tyre për t\'i hipur sërish)'], ['W / S', 'Pedalo ose shtyj skateboard-in / frena'], ['Space', 'Kërce (ollie)']]],
  ['Pingo 🐧', [['Space', 'Kërce'], ['C (mbaje duke lëvizur)', 'Rrëshqit mbi bark']]],
  ['Minilojëra & vende', [['Rrezja e verdhë', 'Gara e Qytetit (hyr me çfarëdo)'], ['Unaza e kuqe 🏁', 'Pista: gara me 5 lojtarë (me këmbë ose me makinë)'], ['B (me Stitch)', 'Gjuetia e pëllumbave'], ['🏺', '160 artefakte nëpër qytet (disa brenda ndërtesave)'], ['Kolegji AAB', 'Hyr brenda: auditori, klasa, biblioteka, kafeteria']]],
];
const HELP_PHONE = [
  ['Lëvizja & kamera', [['Rrethi majtas', 'Lëviz (shtyje larg për vrap / gaz)'], ['Prek kudo tjetër', 'Kthe kamerën'], ['Ikonat lart', 'Zgjidh personazhin'], ['Prek minimapin / 🗺️', 'Udhëtim i shpejtë — prek emrin e vendit'], ['☁️ ⛶', 'Moti, ekran i plotë']]],
  ['Butonat djathtas', [['JUMP / FLAP / HOP', 'Kërce, fluturo, ollie'], ['FIRE / PUNCH', 'Gjuaj ose godit'], ['WEAPON', 'Arma tjetër'], ['🔒 Dollapi', 'Rrota e armëve (rrëshqit gishtin, prek armën)'],
    ['E · ENTER / EXIT', 'Hyr ose dil nga mjetet'], ['ROLL / SNEAK / SLIDE / LAND', 'Sipas personazhit'], ['RUN / FAST / DIVE', 'Shpejtësi'], ['JET', 'Jetpack (Yll, Teuta)'], ['HORN / BELL', 'Bori, zile'], ['HUNT', 'Gjuetia e pëllumbave (Stitch)']]],
  ['Në makinë', [['Rrethi lart / poshtë', 'Gaz / frena'], ['Rrethi majtas / djathtas', 'Drejtimi'], ['DRIFT', 'Frena e dorës']]],
  ['Këshilla', [['Telefoni', 'Mbaje horizontalisht'], ['Cilësia', 'Zgjidh "Low" në fillim nëse ngec']]],
];
class HelpUI {
  constructor() {
    this.el = $('help'); this.tab = IS_TOUCH ? 'phone' : 'pc'; this.render();
    for (const id of ['btn-cmds', 'btn-help']) { const b = $(id); if (b) b.onclick = (e) => { e.stopPropagation(); this.toggle(); }; }
  }
  render() {
    const data = this.tab === 'pc' ? HELP_PC : HELP_PHONE, esc = (s) => s.replace(/[<>&]/g, (c) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;' }[c]));
    this.el.innerHTML = `<button class="x" id="help-x">✕</button><h2 style="margin:0">Komandat</h2>
      <div class="tabs"><button id="ht-pc" class="${this.tab === 'pc' ? 'on' : ''}">💻 Kompjuter</button><button id="ht-ph" class="${this.tab === 'phone' ? 'on' : ''}">📱 Telefon</button></div>
      ${data.map(([t, rows]) => `<h3>${esc(t)}</h3><table>${rows.map(([k, v]) => `<tr><td>${esc(k)}</td><td>${esc(v)}</td></tr>`).join('')}</table>`).join('')}`;
    $('help-x').onclick = () => this.toggle(false); $('ht-pc').onclick = () => { this.tab = 'pc'; this.render(); }; $('ht-ph').onclick = () => { this.tab = 'phone'; this.render(); };
  }
  toggle(force) { const open = force ?? this.el.style.display !== 'block'; this.el.style.display = open ? 'block' : 'none'; if (open && document.exitPointerLock) document.exitPointerLock(); }
  get open() { return this.el.style.display === 'block'; }
}

class LockerUI {
  constructor(game) {
    this.g = game; this.el = $('locker'); this.ring = $('lk-ring'); this.open = false; this.sel = 0; this.rot = 0;
    $('btn-locker').onclick = (e) => { e.stopPropagation(); this.toggle(); };
    this.el.addEventListener('wheel', (e) => { e.preventDefault(); this.step(Math.sign(e.deltaY)); }, { passive: false });
    this.el.addEventListener('click', (e) => { const s = e.target.closest('.lk-slot'); if (s) this.pick(+s.dataset.i); else if (e.target === this.el) this.toggle(false); });
    let sx = null; this.el.addEventListener('touchstart', (e) => { sx = e.touches[0].clientX; }, { passive: true });
    this.el.addEventListener('touchend', (e) => { const s = e.target.closest('.lk-slot'); const dx = e.changedTouches[0].clientX - (sx ?? 0);
      if (Math.abs(dx) > 30) this.step(dx < 0 ? 1 : -1); else if (s) this.pick(+s.dataset.i); sx = null; });
  }
  slots() { const ch = this.g.active; return [{ id: null }, ...ch.inv.map((s, i) => ({ id: s.id, ammo: s.ammo, i }))]; }
  toggle(force) {
    this.open = force ?? !this.open; this.el.style.display = this.open ? 'block' : 'none';
    if (this.open) { if (document.exitPointerLock) document.exitPointerLock(); const ch = this.g.active; this.sel = ch.cur + 1; this.rot = this.sel; this.build(); }
  }
  build() {
    const ch = this.g.active, sl = this.slots(), n = Math.max(sl.length, 4), R = IS_TOUCH ? 120 : 170;
    $('lk-title').textContent = ch.type === 'cat' ? '🔒 Dollapi i Stitch-it' : `🔒 Dollapi i armëve — ${ch.name}`;
    $('lk-hint').textContent = sl.length <= 1 ? 'Dollapi është bosh — merr armë duke kaluar sipër tyre nëpër qytet ose në Armëtari.' : IS_TOUCH ? 'Rrëshqit gishtin për ta rrotulluar · prek armën për ta marrë' : 'A/D, shigjetat ose rrota e miut: rrotullo · Enter/F/klik: merr · L/Esc: mbyll';
    this.ring.innerHTML = sl.map((s, i) => { const d = s.id ? WEAPONS[s.id] : null, a = i / n * TAU;
      return `<div class="lk-slot ${i === this.sel ? 'sel' : ''}" data-i="${i}" style="left:${Math.sin(a) * R}px;top:${-Math.cos(a) * R}px">
        <div class="ic">${d ? d.icon : ch.type === 'cat' ? '🐾' : '👊'}</div>${d ? d.name : ch.type === 'cat' ? 'Pa armë' : 'Grusht'}${d && d.kind === 'gun' ? `<br><span style="color:#9aa6b2">${s.ammo}/${d.mag}</span>` : ''}</div>`; }).join('');
    this.ring.style.transform = `rotate(${-this.rot / n * 360}deg)`;
    for (const el of this.ring.children) el.style.transform = `rotate(${this.rot / n * 360}deg)`;
  }
  step(d) { const sl = this.slots(); if (!sl.length) return; this.sel = (this.sel + d + sl.length) % sl.length; this.rot += d; this.build(); this.g.audio.blip(520 + this.sel * 40, 0.04); }
  pick(i) { const ch = this.g.active, sl = this.slots(); this.sel = i; ch.cur = sl[i] && sl[i].id ? sl[i].i : -1; ch.reloadT = 0;
    this.g.combat.toast(ch.cur < 0 ? (ch.type === 'cat' ? '🔒 Armët në dollap' : '👊 Pa armë') : `${WEAPONS[ch.inv[ch.cur].id].icon} ${WEAPONS[ch.inv[ch.cur].id].name}`); this.toggle(false); }
  update() { // keyboard while open
    if (Input.pressed('locker')) { this.toggle(); return; }
    if (!this.open) return;
    if (Input.pressed('left') || Input.pressed('camL')) this.step(-1);
    if (Input.pressed('right') || Input.pressed('camR')) this.step(1);
    if (Input.wheel) this.step(Math.sign(Input.wheel));
    if (Input.pressed('confirm') || Input.pressed('attack')) this.pick(this.sel);
    if (Input.pressed('esc')) this.toggle(false);
  }
}
