// ============================================================================
// 06 CONTROLLERS — Character entity + per-archetype controllers.
// Simulation runs on plain numbers; rigs are posed from state afterwards.
// Facing vector for yaw ψ is (sin ψ, cos ψ); camera-relative right = (-fz, fx).
// ============================================================================
const HUMAN_M = { walk: 1.7, run: 4.2, sprint: 7.0, accel: 11, decel: 15, turn: 13, airAccel: 4, jumpV: 5.6, grav: 22, doubleJump: false, climbV: 1.9, maxClimb: 12, radius: 0.32, height: 1.8 };
const HUMAN_F = { ...HUMAN_M, run: 4.5, sprint: 7.6, accel: 13, decel: 17, turn: 15, jumpV: 6.1, doubleJump: true, climbV: 2.5 };
const PENGUIN_P = { walk: 0.9, run: 2.0, sprint: 2.8, crouch: 0.9, accel: 7, decel: 9, turn: 9, airAccel: 3, jumpV: 4.2, grav: 22, radius: 0.22, height: 0.7, ledge: 0 };
const CAT_P = { walk: 1.2, run: 4.8, sprint: 9.5, crouch: 1.3, accel: 16, decel: 20, turn: 18, airAccel: 9, jumpV: 7.2, chargeV: 11.5, grav: 24, radius: 0.18, height: 0.45, ledge: 2.3 };

class Character {
  constructor(id, name, type, rig, x, z, yaw = 0) {
    this.id = id; this.name = name; this.type = type; this.rig = rig; rig.root.rotation.order = 'YXZ';
    this.pos = { x, y: terrainH(x, z) + 0.2, z }; this.vel = { x: 0, y: 0, z: 0 }; this.yaw = yaw;
    this.state = 'ground'; this.grounded = true; this.coyote = 0; this.t = 0; this.jumpsLeft = 1; this.anim = { mode: 'idle', speed: 0 };
    this.vehicle = null; this.bike = null; this.charge = 0; this.stateT = 0; this.hint = ''; this.fallStartY = this.pos.y;
    this.col = {}; // collision scratch
  }
  get speedH() { return Math.hypot(this.vel.x, this.vel.z); }
  facing() { return [Math.sin(this.yaw), Math.cos(this.yaw)]; }
  syncRig() { if (!this.rig) return; this.rig.root.position.set(this.pos.x, this.pos.y, this.pos.z); this.rig.root.rotation.y = this.yaw; }
}

function camWish(mv, camYaw) { // camera-relative wish direction
  const fx = Math.sin(camYaw), fz = Math.cos(camYaw), rx = -fz, rz = fx;
  return [fx * mv[1] + rx * mv[0], fz * mv[1] + rz * mv[0]];
}

// ---------------- bipeds & cat (shared ground locomotion) ----------------
function updateFooted(ch, dt, input, ctx, P) {
  const w = ctx.world, isCat = ch.type === 'cat', isPeng = ch.type === 'penguin', canWeapon = isCat || isPeng || ch.type === 'dogbike';
  ch.t += dt; ch.stateT += dt; ch.hint = '';
  let wish = [0, 0], mag = 0, sprint = false, crouch = false, has = false;
  if (input) {
    const mv = input.move(); wish = camWish(mv, ctx.camYaw); mag = Math.min(1, Math.hypot(mv[0], mv[1]));
    sprint = input.held('sprint'); crouch = (isCat || isPeng) && input.held('crouch');
  }
  ch.stealth = crouch;
  // special states
  if (ch.state === 'roll') {
    const [fx, fz] = ch.facing(), sp = Math.max(6.2, ch.speedH); ch.vel.x = fx * sp; ch.vel.z = fz * sp;
    if (ch.stateT > 0.55) ch.state = 'ground';
  } else if (ch.state === 'vault') {
    const k = clamp(ch.stateT / 0.42, 0, 1), v = ch.vaultData;
    ch.pos.x = lerp(v.x0, v.x1, k); ch.pos.z = lerp(v.z0, v.z1, k); ch.pos.y = lerp(v.y0, v.y1, Math.sin(k * Math.PI / 2)) + Math.sin(k * Math.PI) * 0.35;
    if (k >= 1) { ch.state = 'air'; ch.vel.y = 0; }
    ch.anim = { mode: 'vault', speed: 3 }; ch.syncRig(); return;
  } else if (ch.state === 'climb') {
    const holding = input && (input.held('jump') || input.held('fwd'));
    ch.vel.x = ch.vel.z = 0; ch.vel.y = holding ? P.climbV : -1.5;
    ch.pos.y += ch.vel.y * dt;
    ch.pos.x -= ch.climbN[0] * 0.02; ch.pos.z -= ch.climbN[1] * 0.02; // hug the wall
    w.collide(ch.pos, P.radius, P.height, 0.5, ch.col, true);
    if (ch.pos.y >= ch.climbTop - 0.65) { // mantle onto the roof
      ch.state = 'vault'; ch.stateT = 0;
      ch.vaultData = { x0: ch.pos.x, z0: ch.pos.z, y0: ch.pos.y, x1: ch.pos.x - ch.climbN[0] * 0.8, z1: ch.pos.z - ch.climbN[1] * 0.8, y1: ch.climbTop };
    }
    const g = w.groundAt(ch.pos.x, ch.pos.z, ch.pos.y, 0.55, true);
    if (ch.state === 'climb' && (ch.pos.y <= g - 0.01 || (input && input.pressed('crouch')))) { ch.state = 'air'; ch.vel.x = ch.climbN[0] * 2; ch.vel.z = ch.climbN[1] * 2; }
    if (!ch.col.hit && ch.state === 'climb') ch.state = 'air';
    ch.anim = { mode: 'climb', speed: 0, climbV: ch.vel.y / P.climbV }; ch.syncRig(); return;
  } else if (ch.state === 'down') {
    ch.vel.x *= Math.exp(-6 * dt); ch.vel.z *= Math.exp(-6 * dt);
    if (ch.stateT > 1.3) ch.state = 'ground';
  } else if (isPeng && crouch && ch.grounded && (ch.speedH > 0.6 || ch.state === 'slide')) {
    ch.state = 'slide'; let sp = Math.max(ch.speedH, 6.5); sp *= Math.exp(-0.25 * dt);
    const [fx0, fz0] = ch.facing(); const slope = terrainH(ch.pos.x + fx0, ch.pos.z + fz0) - terrainH(ch.pos.x, ch.pos.z); sp = clamp(sp - slope * 9.8 * dt * 3, 2, 16);
    if (mag > 0.05) ch.yaw = dampAngle(ch.yaw, Math.atan2(wish[0], wish[1]), 2.2, dt);
    const [fx, fz] = ch.facing(); ch.vel.x = fx * sp; ch.vel.z = fz * sp;
    if (ctx.particles && Math.random() < dt * 20) ctx.particles.emit(ch.pos.x, ch.pos.y + 0.05, ch.pos.z, 0, 0.3, 0, 0.6, 0.25, 0.9, 0.92, 0.95, 0.35, 1);
  } else {
    if (ch.state === 'slide') ch.state = 'ground';
    // locomotion
    let target = isCat ? (crouch ? P.crouch : sprint ? P.sprint : P.run) : (sprint ? P.sprint : P.run);
    if (mag < 0.55) target = P.walk * (mag / 0.55) + (mag > 0 ? 0.3 : 0);
    // responsive ground control: quick start, firm stop, limited air control (GTA-like feel)
    const air = ch.state === 'air', has = mag > 0.05;
    const rate = air ? P.airAccel * 0.6 : has ? (P.accel || 11) : (P.decel || 15);
    const tx = has ? wish[0] / mag * target : 0, tz = has ? wish[1] / mag * target : 0;
    const k = 1 - Math.exp(-rate * dt);
    if (!(air && !has)) { // sharp reversals at speed: pivot instead of sliding through
      const dot = (ch.vel.x * tx + ch.vel.z * tz) / ((Math.hypot(ch.vel.x, ch.vel.z) * Math.hypot(tx, tz)) || 1);
      const kk = !air && dot < -0.3 ? Math.min(1, k * 2.5) : k;
      ch.vel.x += (tx - ch.vel.x) * kk; ch.vel.z += (tz - ch.vel.z) * kk; }
    const prevYaw = ch.yaw;
    if (ch.armedGun && input) ch.yaw = dampAngle(ch.yaw, ctx.camYaw, 16, dt);
    else if (has) { const sp0 = Math.hypot(ch.vel.x, ch.vel.z); const turn = (P.turn || 12) * (sp0 > 6 ? 0.7 : 1);
      ch.yaw = dampAngle(ch.yaw, Math.atan2(ch.vel.x * 0.6 + wish[0] * 0.4, ch.vel.z * 0.6 + wish[1] * 0.4), turn, dt); }
    ch.turnRate = damp(ch.turnRate || 0, wrapAngle(ch.yaw - prevYaw) / Math.max(dt, 1e-3), 10, dt);
    // jump / roll / interact / punch
    if (input) {
      if (isCat && input.held('jump') && ch.grounded) { ch.charge = Math.min(0.6, ch.charge + dt); }
      const jetting = ch.jet && ch.jet.on && !canWeapon;
      const jumpNow = isCat ? (ch.charge > 0 && !input.held('jump')) : jetting && !ch.grounded ? false : input.consumeJump();
      if (jumpNow && (ch.grounded || ch.coyote < 0.12)) {
        ch.vel.y = isCat ? lerp(P.jumpV, P.chargeV, ch.charge / 0.6) : P.jumpV; ch.state = 'air'; ch.grounded = false; ch.coyote = 1; ch.jumpsLeft = P.doubleJump ? 1 : 0; ch.charge = 0; input.clearBuffers();
        ctx.audio && ctx.audio.blip(isCat ? 900 : 300, 0.05);
      } else if (!isCat && !isPeng && jumpNow && !ch.grounded && ch.jumpsLeft > 0) {
        ch.vel.y = P.jumpV * 0.9; ch.jumpsLeft--; ctx.particles.emit(ch.pos.x, ch.pos.y, ch.pos.z, 0, -1, 0, 0.5, 0.5, 0.9, 0.9, 0.9, 0.4, 2);
      }
      if (isCat && !input.held('jump') && ch.grounded) ch.charge = 0;
      if (!canWeapon && input.pressed('crouch') && ch.grounded && ch.state === 'ground') { ch.state = 'roll'; ch.stateT = 0; }
      if (!canWeapon && input.pressed('interact')) ctx.game.tryEnterVehicle(ch);
      if (input.pressed('horn')) ctx.game.onShout(ch);
    }
  }
  // jetpack thrust
  ch.jetting = false;
  if (ch.jet && ch.jet.on && input && input.held('jump') && ch.jet.fuel > 0 && ch.state !== 'climb') {
    ch.vel.y = Math.min(ch.vel.y + 36 * dt, 10); ch.jet.fuel = Math.max(0, ch.jet.fuel - dt * 0.09); ch.jetting = true; if (ch.state === 'ground') { ch.state = 'air'; ch.grounded = false; }
    if (mag > 0.05) { ch.vel.x += wish[0] * 14 * dt; ch.vel.z += wish[1] * 14 * dt; const hs = Math.hypot(ch.vel.x, ch.vel.z); if (hs > 16) { ch.vel.x *= 16 / hs; ch.vel.z *= 16 / hs; } }
    if (ctx.particles) for (let i = 0; i < 2; i++) ctx.particles.emit(ch.pos.x - Math.sin(ch.yaw) * 0.3, ch.pos.y + 0.9, ch.pos.z - Math.cos(ch.yaw) * 0.3, (Math.random() - .5) * .6, -7, (Math.random() - .5) * .6, 0.35, 0.18, 1, 0.55 + Math.random() * 0.3, 0.15, 0.9, 1.4);
  } else if (ch.jet && ch.grounded) ch.jet.fuel = Math.min(1, ch.jet.fuel + dt * 0.25);
  // integrate
  ch.vel.y -= P.grav * dt; ch.vel.y = Math.max(ch.vel.y, -45);
  ch.pos.x += ch.vel.x * dt; ch.pos.z += ch.vel.z * dt; ch.pos.y += ch.vel.y * dt;
  const hit = w.collide(ch.pos, P.radius, P.height, 0.5, ch.col, true);
  if (hit.hit) {
    const into = -(ch.vel.x * hit.nx + ch.vel.z * hit.nz);
    if (into > 0) { ch.vel.x += hit.nx * into; ch.vel.z += hit.nz * into; }
    const rel = hit.top - ch.pos.y, pushing = input && mag > 0.3 && (wish[0] * -hit.nx + wish[1] * -hit.nz) / (mag || 1) > 0.55;
    if (!isCat && pushing && ch.state === 'ground' && ch.speedH + into > 2.2 && rel > 0.5 && rel < 1.75) {
      ch.state = 'vault'; ch.stateT = 0; const thin = rel < 1.2;
      ch.vaultData = { x0: ch.pos.x, z0: ch.pos.z, y0: ch.pos.y, x1: ch.pos.x - hit.nx * (thin ? 2.4 : 0.9), z1: ch.pos.z - hit.nz * (thin ? 2.4 : 0.9), y1: thin ? ch.pos.y : hit.top };
      if (thin) { // land past props like benches only if clear
        const gEnd = w.groundAt(ch.vaultData.x1, ch.vaultData.z1, hit.top + 0.1, 0.55, true); ch.vaultData.y1 = gEnd;
      }
    } else if (!isCat && pushing && input.held('jump') && rel > 0.5 && ch.state !== 'climb') {
      if (rel <= P.maxClimb + 0.5) { ch.state = 'climb'; ch.stateT = 0; ch.climbTop = hit.top; ch.climbN = [hit.nx, hit.nz]; ch.vel.y = 0; }
      else ch.hint = 'Too tall to climb — try Peli the pelican';
    } else if (isCat && pushing && !ch.grounded && rel > 0 && rel < P.ledge) { // ledge mount
      ch.pos.y = hit.top + 0.02; ch.pos.x -= hit.nx * 0.3; ch.pos.z -= hit.nz * 0.3; ch.vel.y = 0;
    }
  }
  const g = w.groundAt(ch.pos.x, ch.pos.z, ch.pos.y, 0.55, true);
  if (ch.pos.y <= g) {
    if (!ch.grounded && ch.state === 'air') {
      const impact = -ch.vel.y;
      if (!isCat && !ch.jetting && impact > (ch.jet && ch.jet.on ? 22 : 15)) { ch.state = input && input.held('crouch') ? 'roll' : 'down'; ch.stateT = 0; ctx.audio && ctx.audio.thud(); }
      else ch.state = 'ground';
    }
    ch.pos.y = g; ch.vel.y = 0; ch.grounded = true; ch.coyote = 0; if (ch.state === 'air') ch.state = 'ground';
  } else if (ch.grounded && ch.pos.y - g < 0.45 && ch.vel.y <= 0 && ch.state !== 'roll') { ch.pos.y = g; ch.vel.y = 0; } // stick to steps/curbs
  else { ch.grounded = false; ch.coyote += dt; if (ch.state === 'ground') ch.state = 'air'; }
  // anim state
  const sp = ch.speedH;
  if (ch.state === 'roll') ch.anim = { mode: 'roll', speed: sp, t: ch.stateT / 0.55 };
  else if (ch.state === 'down') ch.anim = { mode: 'down', speed: 0 };
  else if (ch.state === 'slide') ch.anim = { mode: 'slide', speed: sp };
  else if (ch.state === 'air') ch.anim = { mode: 'air', speed: sp, vy: ch.vel.y };
  else if (isCat && ch.charge > 0.05) ch.anim = { mode: 'charge', speed: 0 };
  else ch.anim = { mode: crouch && !isPeng ? 'crouch' : sp < 0.15 ? 'idle' : 'walk', speed: sp, lean: clamp((ch.turnRate || 0) * sp * 0.012, -0.22, 0.22), accel: has ? 1 : 0 };
  ch.anim.aim = !!ch.armedGun && (ch.aimT > 0 || !(ch.type === 'male' || ch.type === 'female')); ch.anim.armed = !!ch.armed; ch.anim.aimPitch = ch.armedGun ? clamp(-(ctx.camPitch - 0.3), -0.8, 0.8) : 0;
  ch.syncRig();
}

// ---------------- pelican ----------------
const PEL = { walk: 1.5, flapThrust: 8.5, flapLift: 3.4, maxSpeed: 36, radius: 0.45 };
function updatePelican(ch, dt, input, ctx) {
  const w = ctx.world; ch.t += dt; ch.stateT += dt; ch.hint = '';
  if (ch.fly === undefined) { ch.fly = { speed: 0, pitch: 0, bank: 0, flapT: 0 }; }
  const F = ch.fly;
  if (ch.state !== 'air') {
    // waddle on ground / roofs
    let wish = [0, 0], mag = 0;
    if (input) { const mv = input.move(); wish = camWish(mv, ctx.camYaw); mag = Math.min(1, Math.hypot(...mv)); }
    const tx = wish[0] * PEL.walk, tz = wish[1] * PEL.walk; const k = 1 - Math.exp(-10 * dt);
    ch.vel.x += (tx - ch.vel.x) * k; ch.vel.z += (tz - ch.vel.z) * k;
    if (mag > 0.05) ch.yaw = dampAngle(ch.yaw, Math.atan2(wish[0], wish[1]), 8, dt);
    ch.pos.x += ch.vel.x * dt; ch.pos.z += ch.vel.z * dt; ch.vel.y -= 20 * dt; ch.pos.y += ch.vel.y * dt;
    w.collide(ch.pos, 0.3, 0.9, 0.4, ch.col, true);
    const g = w.groundAt(ch.pos.x, ch.pos.z, ch.pos.y, 0.55, true); if (ch.pos.y <= g || ch.pos.y - g < 0.35) { ch.pos.y = g; ch.vel.y = 0; }
    if (input && (input.consumeJump() || input.held('jump'))) {
      ch.state = 'air'; F.speed = 7; F.pitch = 0.35; ch.vel.y = 5.5; F.flapT = 0.5; ctx.audio && ctx.audio.flap();
    }
    ch.anim = { mode: 'walk', speed: Math.hypot(ch.vel.x, ch.vel.z) };
    ch.rig.root.rotation.x = 0; ch.rig.root.rotation.z = 0; ch.syncRig(); return;
  }
  // ---- flight ----
  // Arcade flight: Space = flap & climb, W = flap forward, S = glide down, Shift = steep dive, C = flare & land, A/D = bank.
  // With no input the pelican glides and slowly loses height, so it always comes back down.
  let mx = 0, climb = false, fwd = false, flap = false, dive = false, flare = false, down = false;
  if (input) { const mv = input.move(); mx = mv[0]; climb = input.held('jump'); fwd = mv[1] > 0.3; down = mv[1] < -0.3; flare = input.held('crouch'); dive = input.held('sprint'); flap = climb || fwd; }
  else { // inactive: lazy circling at constant height
    mx = -0.35; flap = F.speed < 10 || ch.vel.y < -0.5;
  }
  const g = w.groundAt(ch.pos.x, ch.pos.z, ch.pos.y, 0.6, true), agl = ch.pos.y - g;
  let pitchT = (climb ? 0.38 : 0) + (down ? -0.38 : 0) + (dive ? -0.95 : 0) + (flare ? 0.5 : 0) + (!input && ch.vel.y < -0.5 ? 0.2 : 0);
  // avoidance assist: look ahead along the flight path
  const [fx, fz] = ch.facing(), look = 8 + F.speed * 0.6;
  const frac = w.rayFraction(ch.pos.x, ch.pos.y + 0.3, ch.pos.z, ch.pos.x + fx * look, ch.pos.y + 0.3 + Math.sin(F.pitch) * look, ch.pos.z + fz * look, 1.5);
  if (frac < 1 && !flare) { pitchT = Math.max(pitchT, 0.55); ch.hint = 'Pull up!'; }
  if (agl < 6 && F.speed > 14 && !flare && !dive && ch.vel.y < -3) pitchT = Math.max(pitchT, 0.25);
  const landing = agl < 3.5 && !flap && !dive; if (landing) { pitchT = Math.max(pitchT, 0.15); ch.hint = ch.hint || 'Landing…'; } // auto-flare near the ground
  if (agl > 420) pitchT = Math.min(pitchT, -0.2);
  F.pitch = damp(F.pitch, clamp(pitchT, -1.1, 0.7), 3, dt);
  F.bank = damp(F.bank, clamp(mx * 0.9, -0.95, 0.95), 3.5, dt);
  const yawRate = 9.8 * Math.tan(F.bank) / Math.max(6, F.speed);
  ch.yaw -= yawRate * dt;
  const drag = dive ? 0.0045 : flare ? 0.06 : 0.011;
  if (flap) { F.flapT += dt; }
  const acc = -9.8 * Math.sin(F.pitch) - drag * F.speed * F.speed + (flap ? PEL.flapThrust : 0);
  F.speed = clamp(F.speed + acc * dt, 0, PEL.maxSpeed);
  const sink = flap ? 0 : 1.3 + clamp((10 - F.speed) * 0.5, 0, 5) + (down ? 2.5 : 0);
  const vyT = F.speed * Math.sin(F.pitch) - sink + (flap ? (climb || !input ? PEL.flapLift : 0.9) : 0);
  ch.vel.y = damp(ch.vel.y, landing ? Math.min(vyT, -1.6) : vyT, 4, dt);
  if (landing) F.speed = damp(F.speed, Math.min(F.speed, 7), 1.5, dt);
  const [hx, hz] = ch.facing(); const hs = F.speed * Math.cos(F.pitch);
  ch.vel.x = hx * hs; ch.vel.z = hz * hs;
  ch.pos.x += ch.vel.x * dt; ch.pos.y += ch.vel.y * dt; ch.pos.z += ch.vel.z * dt;
  const hit = w.collide(ch.pos, PEL.radius, 0.6, 0.3, ch.col, true);
  if (hit.hit && F.speed > 4) { // bonk
    const d = ch.vel.x * hit.nx + ch.vel.z * hit.nz; const rx = ch.vel.x - 2 * d * hit.nx, rz = ch.vel.z - 2 * d * hit.nz;
    ch.yaw = Math.atan2(rx, rz); F.speed *= 0.35; ch.hint = 'Bonk!';
    for (let i = 0; i < 8; i++) ctx.particles.emit(ch.pos.x, ch.pos.y + 0.5, ch.pos.z, (Math.random() - .5) * 3, Math.random() * 2, (Math.random() - .5) * 3, 1.6, 0.18, 0.95, 0.95, 0.95, 0.9, 0.05);
    ctx.audio && ctx.audio.thud();
  }
  const g2 = w.groundAt(ch.pos.x, ch.pos.z, ch.pos.y, 0.6, true);
  if (ch.pos.y <= g2) {
    ch.pos.y = g2;
    if ((F.speed < 17 && F.pitch > -0.7) || flare || ch.vel.y > -7) { ch.state = 'ground'; ch.vel.x *= 0.3; ch.vel.z *= 0.3; ch.vel.y = 0; F.speed = 0; }
    else { F.speed *= 0.5; ch.vel.y = 3; F.pitch = 0.3; ch.hint = 'Rough landing — hold C to flare'; ctx.audio && ctx.audio.thud(); }
  }
  if (flap && Math.random() < dt * 2) ctx.audio && ctx.audio.flap();
  ch.anim = { mode: flare ? 'flare' : dive ? 'dive' : flap ? 'fly' : 'glide', speed: F.speed };
  ch.syncRig(); ch.rig.root.rotation.x = -F.pitch; ch.rig.root.rotation.z = -F.bank;
}

// ---------------- bicycle physics (Rex, or a human rider) ----------------
class Bike {
  constructor(model, x, z, yaw) {
    this.model = model; this.pos = { x, y: terrainH(x, z), z }; this.yaw = yaw; this.v = 0; this.vy = 0; this.steer = 0; this.lean = 0;
    this.crankA = 0; this.wheelA = 0; this.grounded = true; this.wobbleT = 0; this.crashT = 0; this.col = {}; this.rider = null; this.airT = 0;
    if (model) model.root.rotation.order = 'YXZ';
  }
}
function updateBike(b, dt, input, ctx, opts = {}) {
  const w = ctx.world, vmax = opts.vmax || 9.5, hardVmax = opts.hardVmax || 13, motor = !!b.motor;
  let thr = 0, brk = 0, mx = 0, hard = false;
  if (input && b.crashT <= 0) { thr = input.throttle(); brk = input.brake(); mx = input.move()[0]; hard = input.held('sprint'); }
  if (b.crashT > 0) { b.crashT -= dt; b.v *= Math.exp(-4 * dt); }
  const vm = hard ? hardVmax : vmax;
  if (thr > 0 && b.v >= -0.1) b.v += thr * (motor ? (b.v < 12 ? 11 : 7) : hard ? 4.4 : 3.0) * Math.max(0, 1 - b.v / vm) * dt;
  if (brk > 0) { if (b.v > 0.3) b.v = Math.max(0, b.v - (motor ? 14 : 8) * brk * dt); else b.v = Math.max(-1.4, b.v - 2 * brk * dt); }
  b.v -= Math.sign(b.v) * (0.06 + (motor ? 0.0009 : 0.005) * b.v * b.v) * dt;
  // slope
  const [fx, fz] = [Math.sin(b.yaw), Math.cos(b.yaw)];
  const slope = terrainH(b.pos.x + fx, b.pos.z + fz) - terrainH(b.pos.x, b.pos.z);
  if (b.grounded) b.v -= 9.8 * clamp(slope, -0.3, 0.3) * 0.7 * dt;
  const maxSteer = motor ? lerp(0.6, 0.07, clamp(Math.abs(b.v) / 35, 0, 1)) : lerp(0.65, 0.16, clamp(Math.abs(b.v) / 12, 0, 1));
  b.steer = damp(b.steer, -mx * maxSteer, 8, dt);
  const yawRate = b.v * Math.tan(b.steer) / (motor ? 1.45 : 1.05);
  if (b.grounded) b.yaw += yawRate * dt;
  let leanT = Math.atan(b.v * yawRate / 9.8);
  if (Math.abs(b.v) < 1.5) leanT += Math.sin(ctx.time * 7) * 0.05 * (1 - Math.abs(b.v) / 1.5);
  if (Math.abs(b.v) < 0.15 && !input) leanT = 0.14;
  if (b.wobbleT > 0) { b.wobbleT -= dt; leanT += Math.sin(ctx.time * 30) * 0.12; }
  b.lean = damp(b.lean, clamp(leanT, motor ? -0.9 : -0.75, motor ? 0.9 : 0.75), 6, dt);
  // hop
  if (input && b.grounded && b.crashT <= 0 && input.consumeJump()) { b.vy = 3.6; b.grounded = false; b.airT = 0; ctx.audio && ctx.audio.blip(500, 0.04); }
  if (input && input.pressed('horn')) { ctx.audio && ctx.audio.bell(); ctx.game.onShout(b.rider || b); }
  // integrate
  const prevY = b.pos.y;
  b.pos.x += fx * b.v * dt; b.pos.z += fz * b.v * dt; b.vy -= 22 * dt; b.pos.y += b.vy * dt;
  const hit = w.collide(b.pos, 0.38, 1.3, 0.3, b.col, true);
  if (hit.hit) {
    const into = fx * -hit.nx + fz * -hit.nz;
    if (into > 0.35 && b.v > (motor ? 13 : 6.5)) { b.crashT = 1.4; b.v = -1; ctx.audio && ctx.audio.thud(); if (opts.onCrash) opts.onCrash(); }
    else { b.v *= 1 - 0.85 * clamp(into, 0, 1); const tang = Math.atan2(fx + hit.nx * into, fz + hit.nz * into); if (into > 0.1) b.yaw = dampAngle(b.yaw, tang, 6, dt); }
  }
  const g = w.groundAt(b.pos.x, b.pos.z, b.pos.y, 0.3, true);
  if (b.pos.y <= g) {
    if (b.grounded && g - prevY > 0.1 && b.v > 2.5) { b.wobbleT = 0.4; b.v *= 0.72; ctx.audio && ctx.audio.blip(160, 0.05); } // curb bump without hop
    if (!b.grounded && b.airT > 0.6) b.wobbleT = 0.25;
    b.pos.y = g; b.vy = 0; b.grounded = true;
  } else if (b.grounded && b.pos.y - g < 0.3 && b.vy <= 0) { b.pos.y = g; b.vy = 0; }
  else { b.grounded = false; b.airT += dt; }
  b.wheelA += b.v / 0.34 * dt; if (!motor && thr > 0 && b.v < vm) b.crankA += (1.5 + b.v * 0.9) * dt * (hard ? 1.3 : 1);
  if (motor && thr > 0 && Math.random() < dt * 8 && ctx.particles) ctx.particles.emit(b.pos.x - Math.sin(b.yaw) * 1.0, b.pos.y + 0.35, b.pos.z - Math.cos(b.yaw) * 1.0, 0, 0.4, 0, 0.8, 0.2, 0.6, 0.6, 0.62, 0.25, 0.8);
}
function poseBike(b) {
  const m = b.model; if (!m) return;
  m.root.position.set(b.pos.x, b.pos.y, b.pos.z); m.root.rotation.set(0, b.yaw, 0);
  if (b.crashT > 0) { m.root.rotation.z = Math.sin(b.crashT * 9) * 0.6; }
  m.lean.rotation.z = -b.lean; m.crank.rotation.x = b.crankA; m.rear.rotation.x = b.wheelA; m.front.rotation.x = b.wheelA; m.steer.rotation.y = b.steer;
}
