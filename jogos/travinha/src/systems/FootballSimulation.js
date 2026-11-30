// Partida simplificada: perseguir a bola, passes, chutes, gols, defesas do goleiro e comemorações
import * as THREE from 'three';
import { mk, mat } from '../world/Builders.js';
import { rand, clamp, gauss, pick } from '../utils.js';

const R = 0.11;
const ballGeo = new THREE.IcosahedronGeometry(R, 1);
const ballMat = new THREE.MeshLambertMaterial({ color: '#ffffff', flatShading: true });
const GK_SHIRTS = ['#1f1f1f', '#ff8a00', '#7bd23a', '#00b7c2'];

const FORMATIONS = {
  1: [[-0.2, 0]],
  2: [[-0.45, -0.3], [0.05, 0.3]],
  3: [[-0.5, 0], [-0.05, -0.45], [0.15, 0.45]],
  4: [[-0.55, -0.35], [-0.55, 0.35], [0.0, -0.4], [0.15, 0.4]],
  5: [[-0.6, -0.4], [-0.6, 0.4], [-0.2, 0], [0.15, -0.45], [0.2, 0.45]],
  6: [[-0.6, -0.45], [-0.6, 0.45], [-0.3, 0], [0.05, -0.5], [0.1, 0.5], [0.3, 0]],
  7: [[-0.62, -0.5], [-0.62, 0], [-0.62, 0.5], [-0.25, -0.3], [-0.25, 0.3], [0.15, -0.4], [0.2, 0.4]],
};

export class Match {
  constructor(game, def, entries, type, booking) {
    this.game = game; this.def = def; this.type = type; this.b = booking;
    this.cx = def.cx; this.cz = def.cz;
    this.hl = def.fw / 2; this.hw = def.fd / 2;
    this.goalHalf = 1.38; this.goalH = 1.05;
    this.ball = mk(ballGeo, ballMat, true, false);
    game.world.scene.add(this.ball);
    this.bp = new THREE.Vector3(0, R, 0);
    this.bv = new THREE.Vector3();
    this.score = booking.score || [0, 0];
    this.owner = null; this.lastTouch = null; this.pending = null;
    this.players = entries.map((e) => ({
      char: e.char, team: e.team, gk: false, star: !!e.star,
      skill: clamp((booking.teamSkill ? booking.teamSkill[e.team] : type.skill) + rand(-0.12, 0.12) + (e.star ? 0.25 : 0), 0.1, 0.97),
      max: type.speed * rand(0.88, 1.08),
      home: { x: 0, z: 0 }, cool: 0, decide: rand(0.2, 0.6), stun: 0, diving: 0, diveDir: 0, hold: 0, save: false, dz: 0,
    }));
    for (const t of [0, 1]) {
      const team = this.players.filter((p) => p.team === t);
      if (team.length >= 3) { if (team[0].star) team.push(team.shift()); team[0].gk = true; team[0].char.setShirt(pick(GK_SHIRTS), { keeper: true, pattern: 'liso', number: 1 }); }
      const field = team.filter((p) => !p.gk);
      const f = FORMATIONS[Math.min(7, Math.max(1, field.length))];
      const dir = this.dir(t);
      field.forEach((p, i) => { const s = f[i % f.length]; p.home = { x: s[0] * this.hl * dir, z: s[1] * this.hw }; });
      if (team[0]?.gk) team[0].home = { x: -dir * (this.hl - 0.45), z: 0 };
    }
    this.phase = 'setup'; this.timer = 4.5;
    this.kickoffTeam = Math.random() < 0.5 ? 0 : 1;
    this.setupKickoff();
  }
  dir(team) { return team === 0 ? 1 : -1; }
  lx(p) { return p.char.pos.x - this.cx; }
  lz(p) { return p.char.pos.z - this.cz; }
  moveP(p, x, z, speed, dt, stop = 0.15) {
    x = clamp(x, -this.hl - (p.gk ? 0.2 : -0.2), this.hl + (p.gk ? 0.2 : -0.2));
    z = clamp(z, -this.hw + 0.25, this.hw - 0.25);
    const arrived = p.char.moveTo(this.cx + x, this.cz + z, speed, dt, stop);
    if (arrived) p.char.faceTo(this.cx + this.bp.x, this.cz + this.bp.z, dt);
    return arrived;
  }
  setupKickoff() {
    this.bp.set(0, R, 0); this.bv.set(0, 0, 0); this.owner = null; this.pending = null;
    this.kicker = null;
    const team = this.players.filter((p) => p.team === this.kickoffTeam && !p.gk);
    if (team.length) {
      team.sort((a, b) => Math.abs(a.home.x) - Math.abs(b.home.x));
      this.kicker = team[0];
    }
  }
  kickoffSpot(p) {
    const d = this.dir(p.team);
    if (p === this.kicker) return { x: -d * 0.3, z: 0 };
    let x = p.home.x;
    if (x * d > -0.8) x = -0.8 * d;
    let z = p.home.z;
    if (p.team !== this.kickoffTeam && Math.hypot(x, z) < 2.2) x = -d * 2.4;
    return { x, z };
  }

  update(dt) {
    if (dt > 0) {
      const steps = Math.ceil(dt / 0.034);
      const h = dt / steps;
      for (let i = 0; i < steps; i++) this.step(h);
    }
    for (const p of this.players) p.char.update(dt);
  }
  step(dt) {
    if (this.phase === 'setup') {
      let all = true;
      for (const p of this.players) {
        const s = this.kickoffSpot(p);
        if (!this.moveP(p, s.x, s.z, p.max * 0.75, dt)) all = false;
      }
      this.timer -= dt;
      this.bp.set(0, R, 0); this.bv.set(0, 0, 0);
      this.syncBall(dt);
      if ((all && this.timer < 3) || this.timer <= 0) {
        this.phase = 'play';
        if (this.kicker) { this.owner = this.kicker; this.kicker.decide = 0.25; }
      }
      return;
    }
    if (this.phase === 'goal') {
      this.timer -= dt;
      this.physics(dt);
      for (const p of this.players) {
        if (p.team === this.scoringTeam) {
          if (p === this.scorer) this.moveP(p, this.cornerX, this.cornerZ, p.max * 0.8, dt, 0.3);
          else this.moveP(p, this.lx(this.scorer) - this.dir(p.team) * 0.5, this.lz(this.scorer) + (p.char === this.scorer.char ? 0 : rand(-0.4, 0.4)), p.max * 0.8, dt, 0.7);
        } else {
          this.moveP(p, p.home.x * 0.6, p.home.z, p.max * 0.3, dt, 0.4);
        }
      }
      if (this.timer <= 0) {
        this.phase = 'setup'; this.timer = 3.5;
        this.kickoffTeam = 1 - this.scoringTeam;
        this.setupKickoff();
      }
      return;
    }
    this.play(dt);
  }

  play(dt) {
    // chute pendente (sincronizado com a animação)
    if (this.pending) {
      const k = this.pending; k.t -= dt;
      const p = k.p;
      const fx = Math.sin(p.char.heading), fz = Math.cos(p.char.heading);
      this.bp.set(this.lx(p) + fx * 0.28 * p.char.scale, k.throw ? 0.55 * p.char.scale : R, this.lz(p) + fz * 0.28 * p.char.scale);
      if (k.t <= 0) { this.bv.set(k.vx, k.vy, k.vz); this.pending = null; }
    } else this.physics(dt);

    // posse
    if (this.owner) {
      const o = this.owner;
      if (o.stun > 0) this.owner = null;
      else if (o.gk && o.hold > 0) {
        const fx = Math.sin(o.char.heading), fz = Math.cos(o.char.heading);
        this.bp.set(this.lx(o) + fx * 0.22 * o.char.scale, 0.5 * o.char.scale, this.lz(o) + fz * 0.22 * o.char.scale);
        this.bv.set(0, 0, 0);
      } else if (!this.pending) {
        const fx = Math.sin(o.char.heading), fz = Math.cos(o.char.heading);
        const tx = this.lx(o) + fx * 0.3 * o.char.scale, tz = this.lz(o) + fz * 0.3 * o.char.scale;
        this.bv.x = (tx - this.bp.x) * 12; this.bv.z = (tz - this.bp.z) * 12;
        if (this.bp.y > R + 0.05) this.bv.y = Math.min(this.bv.y, 0);
      }
    } else if (!this.pending) this.tryControl();

    // quem persegue a bola
    const pred = { x: this.bp.x + this.bv.x * 0.3, z: this.bp.z + this.bv.z * 0.3 };
    this.chaser = [null, null]; this.second = [null, null];
    for (const t of [0, 1]) {
      const list = this.players.filter((p) => p.team === t && !p.gk && p.stun <= 0)
        .map((p) => ({ p, d: Math.hypot(this.lx(p) - pred.x, this.lz(p) - pred.z) })).sort((a, b) => a.d - b.d);
      this.chaser[t] = list[0]?.p || null; this.second[t] = list[1]?.p || null;
    }
    for (const p of this.players) {
      p.cool -= dt; p.stun -= dt;
      if (p.diving > 0) {
        p.diving -= dt;
        p.char.pos.z = clamp(p.char.pos.z + p.diveDir * 3.2 * dt * (p.diving > 0.25 ? 1 : 0.1), this.cz - this.goalHalf - 0.6, this.cz + this.goalHalf + 0.6);
        p.char.moveSpeed = 0;
        continue;
      }
      if (p.stun > 0) { p.char.stop(dt); continue; }
      if (p === this.owner) this.ownerAI(p, dt);
      else if (p.gk) this.keeperAI(p, dt);
      else this.offBallAI(p, dt);
    }
    this.tackles(dt);
    this.separate();
    this.syncBall(dt);
  }

  tryControl() {
    const speed = Math.hypot(this.bv.x, this.bv.z);
    let best = null, bestD = 1e9;
    for (const p of this.players) {
      if (p.cool > 0 || p.stun > 0) continue;
      const reach = (p.gk ? (p.diving > 0 ? 0.85 : 0.55) : 0.4) * p.char.scale + 0.1;
      const d = Math.hypot(this.lx(p) - this.bp.x, this.lz(p) - this.bp.z);
      const hMax = p.gk ? 1.3 * p.char.scale : 0.45 * p.char.scale;
      if (d < reach && this.bp.y < hMax && d < bestD) { best = p; bestD = d; }
    }
    if (!best) return;
    const p = best;
    if (speed > 6) {
      const chance = p.gk ? (p.diving > 0 ? (p.save ? 1 : 0) : 0.38 + p.skill * 0.3) : 0.35 + p.skill * 0.45;
      if (Math.random() > chance) {
        p.cool = 0.5;
        if (Math.random() < 0.5) { this.bv.multiplyScalar(0.55); this.bv.z += rand(-2, 2); }
        return;
      }
      if (p.gk && Math.random() < 0.35) {
        // espalma
        this.bv.x *= -0.35; this.bv.z = rand(-4, 4); this.bv.y = rand(1, 3); p.cool = 0.6; this.lastTouch = p;
        return;
      }
    }
    this.owner = p; this.lastTouch = p;
    p.decide = rand(0.2, 0.55) * (1.15 - p.skill * 0.5);
    p.dz = rand(-this.hw * 0.5, this.hw * 0.5);
    if (p.gk) { p.hold = rand(0.8, 1.5); this.bv.set(0, 0, 0); }
  }

  ownerAI(p, dt) {
    const d = this.dir(p.team);
    const px = this.lx(p), pz = this.lz(p);
    if (p.gk && p.hold > 0) {
      p.hold -= dt; p.char.stop(dt);
      p.char.faceTo(this.cx + d * 5, this.cz, dt);
      if (p.hold <= 0) {
        const mate = this.passTarget(p, true);
        if (mate) this.kickTo(p, this.lx(mate.p), this.lz(mate.p), 0, true);
        else this.kickTo(p, px + d * 8, rand(-2, 2), 2.5, false);
      }
      return;
    }
    const goalX = d * this.hl;
    const distGoal = Math.hypot(goalX - px, pz);
    // drible: avança evitando o adversário mais próximo
    let tz = pz + (p.dz - pz) * 0.3;
    const opp = this.nearestOpp(p);
    if (opp && opp.d < 1.4 && (this.lx(opp.p) - px) * d > -0.2) tz += Math.sign(pz - this.lz(opp.p) || 1) * 1.2;
    this.moveP(p, px + d * 2, tz, p.max * 0.78, dt, 0);
    p.decide -= dt;
    if (p.decide <= 0) {
      if (distGoal < this.hl * 0.6 || (distGoal < this.hl * 1.15 && Math.random() < 0.4 + p.skill * 0.4)) this.shoot(p);
      else {
        const mate = this.passTarget(p, false);
        if (mate && (Math.random() < 0.62 || (opp && opp.d < 1.2))) this.kickTo(p, this.lx(mate.p) + mate.p.char.vel.x * 0.4, this.lz(mate.p) + mate.p.char.vel.y * 0.4, 0, false);
        else { p.decide = rand(0.25, 0.6); p.dz = rand(-this.hw * 0.6, this.hw * 0.6); }
      }
    }
  }
  nearestOpp(p) {
    let best = null;
    for (const o of this.players) {
      if (o.team === p.team) continue;
      const d = Math.hypot(this.lx(o) - this.lx(p), this.lz(o) - this.lz(p));
      if (!best || d < best.d) best = { p: o, d };
    }
    return best;
  }
  passTarget(p, any) {
    const d = this.dir(p.team);
    const px = this.lx(p), pz = this.lz(p);
    let best = null;
    for (const m of this.players) {
      if (m === p || m.team !== p.team || m.gk) continue;
      const mx = this.lx(m), mz = this.lz(m);
      const dist = Math.hypot(mx - px, mz - pz);
      if (dist < 1.8) continue;
      let score = (mx - px) * d * 0.5 + rand(-1, 1);
      for (const o of this.players) {
        if (o.team === p.team) continue;
        const ox = this.lx(o), oz = this.lz(o);
        const near = Math.hypot(ox - mx, oz - mz);
        if (near < 1.2) score -= 2;
        // oponente na linha do passe
        const t = clamp(((ox - px) * (mx - px) + (oz - pz) * (mz - pz)) / (dist * dist), 0, 1);
        if (Math.hypot(px + (mx - px) * t - ox, pz + (mz - pz) * t - oz) < 0.6) score -= 3;
      }
      if (!best || score > best.score) best = { p: m, score };
    }
    if (best && (any || best.score > -4)) return best;
    return null;
  }
  kickTo(p, tx, tz, loft, isThrow) {
    const dx = tx - this.bp.x, dz = tz - this.bp.z, dist = Math.hypot(dx, dz) || 1;
    const sp = clamp(2.4 + dist * 1.25, 4, 10.5) * (0.85 + p.char.scale * 0.15);
    const vy = loft || (dist > 7 ? rand(1.2, 2.8) : rand(0, 0.5));
    p.char.faceTo(this.cx + tx, this.cz + tz, 1);
    p.char.play(isThrow ? 'throw' : 'kick', isThrow ? 0.5 : 0.32);
    this.pending = { p, t: isThrow ? 0.22 : 0.12, vx: dx / dist * sp, vz: dz / dist * sp, vy, throw: isThrow };
    this.owner = null; p.cool = 0.45; p.hold = 0; this.lastTouch = p;
  }
  shoot(p) {
    const d = this.dir(p.team);
    const tz = rand(-this.goalHalf * 0.85, this.goalHalf * 0.85) + gauss() * (1 - p.skill) * 1.6;
    const tx = d * (this.hl + 1);
    const dx = tx - this.bp.x, dz = tz - this.bp.z, dist = Math.hypot(dx, dz);
    const sp = (8 + p.skill * 6) * (0.75 + p.char.scale * 0.25);
    p.char.faceTo(this.cx + tx, this.cz + tz, 1);
    p.char.play('kick', 0.32);
    this.pending = { p, t: 0.12, vx: dx / dist * sp, vz: dz / dist * sp, vy: rand(0.3, 2.6) };
    this.owner = null; p.cool = 0.6; this.lastTouch = p;
  }
  offBallAI(p, dt) {
    const d = this.dir(p.team);
    const ownerTeam = this.owner ? this.owner.team : null;
    const bx = this.bp.x, bz = this.bp.z;
    let tx, tz, sp;
    if (ownerTeam === p.team) {
      tx = p.home.x * 0.5 + bx * 0.5 + d * this.hl * 0.28;
      tz = p.home.z * 1.1 + bz * 0.15;
      const dist = Math.hypot(tx - this.lx(p), tz - this.lz(p));
      sp = p.max * (dist > 1.5 ? 0.85 : 0.4);
    } else if (this.chaser[p.team] === p) {
      if (this.owner) { tx = this.lx(this.owner); tz = this.lz(this.owner); }
      else { tx = bx + this.bv.x * 0.3; tz = bz + this.bv.z * 0.3; }
      sp = p.max;
    } else if (ownerTeam !== null && this.second[p.team] === p) {
      const gx = -d * this.hl;
      tx = bx + (gx - bx) * 0.35; tz = bz * 0.65;
      sp = p.max * 0.75;
    } else {
      tx = p.home.x * 0.7 + bx * 0.35 - d * 1.0;
      tz = p.home.z * 0.8 + bz * 0.25;
      sp = p.max * 0.55;
    }
    this.moveP(p, tx, tz, sp, dt, 0.2);
  }
  keeperAI(p, dt) {
    const inside = this.dir(p.team);
    const ownX = -inside * this.hl;
    const px = this.lx(p), pz = this.lz(p);
    const speed = Math.hypot(this.bv.x, this.bv.z);
    // detectar chute
    if (!this.owner && this.bv.x * inside < -3.5 && Math.abs(this.bp.x - ownX) < 7) {
      const t = (ownX - this.bp.x) / this.bv.x;
      const zp = this.bp.z + this.bv.z * t;
      if (t > 0 && t < 0.6 && Math.abs(zp) < this.goalHalf + 0.5 && Math.abs(zp - pz) > 0.4) {
        p.diving = 0.75; p.diveDir = Math.sign(zp - pz);
        // lado local (+x do boneco) = (cos h, -sin h) no mundo
        p.char.play('dive', 1.0, Math.sign(-Math.sin(p.char.heading) * p.diveDir) || 1);
        p.save = Math.random() < 0.22 + p.skill * 0.35;
        return;
      }
    }
    const inBox = Math.abs(this.bp.x - ownX) < 2.6 && Math.abs(this.bp.z) < this.hw * 0.55;
    if (!this.owner && inBox && speed < 5) {
      this.moveP(p, this.bp.x, this.bp.z, p.max, dt, 0.1);
      return;
    }
    const tz = clamp(this.bp.z * 0.55, -this.goalHalf + 0.25, this.goalHalf - 0.25);
    this.moveP(p, ownX + inside * 0.5, tz, 2.6 * p.char.scale + 0.6, dt, 0.08);
    p.char.faceTo(this.cx + this.bp.x, this.cz + this.bp.z, dt);
  }
  tackles(dt) {
    const o = this.owner;
    if (!o || this.pending || (o.gk && o.hold > 0)) return;
    for (const p of this.players) {
      if (p.team === o.team || p.cool > 0 || p.stun > 0 || p.gk) continue;
      const d = Math.hypot(this.lx(p) - this.bp.x, this.lz(p) - this.bp.z);
      if (d > 0.42 * p.char.scale + 0.12) continue;
      if (Math.random() < dt * 2.2 * p.skill * (1.25 - o.skill)) {
        const a = p.char.heading + rand(-0.8, 0.8);
        this.bv.set(Math.sin(a) * rand(2.5, 4.5), rand(0, 0.8), Math.cos(a) * rand(2.5, 4.5));
        o.stun = 0.55; o.cool = 0.7; p.cool = 0.25;
        this.owner = null; this.lastTouch = p;
        return;
      }
      p.cool = 0.35;
    }
  }
  separate() {
    const P = this.players;
    for (let i = 0; i < P.length; i++) for (let j = i + 1; j < P.length; j++) {
      const a = P[i].char.pos, b = P[j].char.pos;
      const dx = b.x - a.x, dz = b.z - a.z, d = Math.hypot(dx, dz);
      const min = 0.38 * (P[i].char.scale + P[j].char.scale) / 2;
      if (d > 0.0001 && d < min) {
        const push = (min - d) / 2;
        a.x -= dx / d * push; a.z -= dz / d * push; b.x += dx / d * push; b.z += dz / d * push;
      }
    }
  }
  physics(dt) {
    const p = this.bp, v = this.bv;
    v.y -= 9.8 * dt;
    p.addScaledVector(v, dt);
    if (p.y < R) { p.y = R; if (v.y < 0) { v.y = -v.y * 0.45; if (v.y < 0.6) v.y = 0; } }
    if (p.y <= R + 0.01) { const f = Math.max(0, 1 - 1.3 * dt); v.x *= f; v.z *= f; }
    const wallZ = this.hw + 0.7;
    if (Math.abs(p.z) > wallZ) { p.z = Math.sign(p.z) * wallZ; v.z *= -0.5; v.x *= 0.8; }
    if (this.phase === 'play' && Math.abs(p.x) > this.hl) {
      if (Math.abs(p.z) < this.goalHalf && p.y < this.goalH) this.goal(p.x > 0 ? 0 : 1);
      else if (Math.abs(p.x) > this.hl + 0.3) this.goalKick(p.x > 0 ? 1 : 0);
    }
    if (this.phase === 'goal') {
      const lim = this.hl + 0.75;
      if (Math.abs(p.x) > lim) { p.x = Math.sign(p.x) * lim; v.x *= -0.15; v.z *= 0.5; }
      if (Math.abs(p.x) > this.hl) {
        if (Math.abs(p.z) > this.goalHalf - 0.1) { p.z = Math.sign(p.z) * (this.goalHalf - 0.1); v.z *= -0.3; }
        if (p.y > this.goalH - 0.12) { p.y = this.goalH - 0.12; v.y = -Math.abs(v.y) * 0.3; }
      }
    }
  }
  goalKick(defTeam) {
    const team = this.players.filter((x) => x.team === defTeam);
    const gk = team.find((x) => x.gk) || team[0];
    if (!gk) return;
    const inside = this.dir(defTeam);
    this.bv.set(0, 0, 0);
    this.bp.set(-inside * (this.hl - 0.6), R, 0);
    gk.char.setPos(this.cx + this.bp.x - inside * 0.25, this.cz);
    this.owner = gk; gk.hold = 1.2; this.lastTouch = gk;
  }
  goal(team) {
    this.score[team]++;
    this.b.score = this.score;
    this.phase = 'goal'; this.timer = 3.4;
    this.scoringTeam = team;
    this.owner = null; this.pending = null;
    let scorer = this.lastTouch && this.lastTouch.team === team ? this.lastTouch : null;
    if (!scorer) scorer = this.players.filter((x) => x.team === team && !x.gk)[0] || this.players.find((x) => x.team === team);
    this.scorer = scorer;
    const d = this.dir(team);
    this.cornerX = d * (this.hl - 1.5); this.cornerZ = this.lz(scorer) > 0 ? this.hw - 0.8 : -this.hw + 0.8;
    for (const p of this.players) {
      if (p.team === team) p.char.play('celebrate', p === scorer ? 3.2 : rand(1.5, 2.6));
      else if (!p.gk) p.char.play('sad', 1.6);
    }
    this.game.state.stats.goals++;
    this.game.ui.floatText(new THREE.Vector3(this.cx + this.bp.x, 2.2, this.cz + this.bp.z), `GOL! ${this.score[0]} x ${this.score[1]}`, 'goal');
    this.game.emit('goal', { lot: this.def.id, team, scorer: scorer?.char || null });
  }
  syncBall(dt) {
    const b = this.ball;
    b.position.set(this.cx + this.bp.x, this.bp.y, this.cz + this.bp.z);
    b.rotation.x += this.bv.z * dt / R;
    b.rotation.z -= this.bv.x * dt / R;
  }
  end() {
    this.ball.removeFromParent();
    for (const p of this.players) p.char.action = null;
    return this.score;
  }
}
