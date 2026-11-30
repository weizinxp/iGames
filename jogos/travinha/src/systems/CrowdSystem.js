// Torcida do estádio (nível 5): cada torcedor é um boneco de verdade. Chega a pé pela calçada,
// entra pela bilheteria, contorna o campo pela pista, sobe até o lugar e senta; no fim do jogo faz o caminho de volta.
import * as THREE from 'three';
import { LOTS, BIG_TEAMS, CASUAL, SIDEWALK_N, SKINS, HAIRS, MIN_PER_SEC } from '../config.js';
import { rand, clamp, pad2, pick } from '../utils.js';
import { Character, casualLook } from '../world/Character.js';
import { lotLayout } from '../world/TerrainSystem.js';

const BIG = ['torneio', 'liga', 'grande', 'clube'];

export class CrowdSystem {
  constructor(game) {
    this.game = game;
    this.crowds = {};
    game.on('goal', ({ lot, team }) => {
      const c = this.crowds[lot];
      if (!c) return;
      c.excite = 1; c.goalTeam = team;
      for (const p of c.people) if (p.state === 'sit' && (team < 0 || p.side === team || Math.random() < 0.15)) p.cheer = rand(1.5, 3.2);
    });
  }
  build(def, seats) {
    const L = lotLayout(def);
    // pista em volta do campo (entre o gramado e as arquibancadas), coordenadas do mundo
    const X = L.hl + 0.45, Z = L.hf + 0.45;
    const info = seats.map((s, i) => {
      const lx = s.x - def.cx, lz = s.z - def.cz;
      let px, pz;
      if (lz > L.hf + 0.8) { px = clamp(lx, -X, X); pz = Z; }
      else if (lz < -(L.hf + 0.8)) { px = clamp(lx, -X, X); pz = -Z; }
      else if (lx < 0) { px = -X; pz = clamp(lz, -Z, Z); }
      else { px = X; pz = clamp(lz, -Z, Z); }
      const a = (Math.atan2(lz, lx) / (Math.PI * 2) + 1) % 1;
      return { s, i, side: lx < 0 ? 0 : 1, a, track: { x: def.cx + px, z: def.cz + pz }, back: lz < -(L.hf + 0.8) };
    });
    const c = { def, L, X, Z, info, free: info.map((_, i) => i), people: [], walkers: [], acc: 0, accOut: 0, tAmb: rand(0, 2), excite: 0, goalTeam: -1 };
    this.crowds[def.id] = c;
    return c;
  }
  dispose(lotId) {
    const c = this.crowds[lotId];
    if (!c) return;
    for (const p of c.people) p.c.dispose();
    for (const w of c.walkers) w.c.dispose();
    delete this.crowds[lotId];
  }
  // caminho pela pista da frente do campo até o ponto da pista mais perto do lugar
  trackPath(c, inf) {
    const { def, X, Z } = c, cx = def.cx, cz = def.cz;
    const t = inf.track, lx = t.x - cx, lz = t.z - cz;
    const pts = [{ x: cx + rand(-0.4, 0.4), z: cz + Z }];
    const onFront = Math.abs(lz - Z) < 0.01, onBack = Math.abs(lz + Z) < 0.01;
    if (!onFront) {
      const s = onBack ? (lx < 0 ? -1 : 1) : (lx < 0 ? -1 : 1);
      pts.push({ x: cx + s * X, z: cz + Z });
      if (onBack) pts.push({ x: cx + s * X, z: cz - Z });
    }
    pts.push({ x: t.x, z: t.z });
    return pts;
  }
  update(dt) {
    const G = this.game;
    for (const def of LOTS) {
      const view = G.terrain.views[def.id];
      const seats = view.arenaSeats;
      if (!seats) { this.dispose(def.id); continue; }
      let c = this.crowds[def.id];
      if (!c || c.seatsRef !== seats) { this.dispose(def.id); c = this.build(def, seats); c.seatsRef = seats; }
      const b = G.booking.current(def.id);
      // o público começa a chegar uma hora antes do jogo
      const nx = b ? null : G.booking.nextFor(def.id);
      const ref = b || (nx && nx.start - G.time.now < 60 ? nx : null);
      let target = 0, colors = null;
      if (ref && !ref.noMatch) {
        // estádio é estádio: mesmo pelada enche bastante; jogo grande lota
        if (ref.arenaFill === undefined) {
          const raw = (ref.fanCount ?? ref.size * 2) / seats.length;
          const base = BIG.includes(ref.kind) ? 0.8 + G.state.rep / 400 : 0.4 + G.state.rep / 250;
          ref.arenaFill = +clamp(Math.max(raw, base + rand(-0.07, 0.07)), 0.2, 0.97).toFixed(3);
        }
        target = ref.arenaFill;
        colors = ref.colors || null;
      }
      // no celular, menos bonecos para não pesar
      const cap = G.world.mobile ? 160 : 900;
      const want = Math.min(cap, Math.round(target * seats.length));
      this.flow(c, want, colors, dt, b ? (G.time.now - b.start) : -(ref ? ref.start - G.time.now : 0), !!b);
      this.animate(c, dt);
      // telão
      if (view.scoreboard) {
        const sk = b ? `${b.id}:${b.score?.join()}:${G.time.hour}` : 'none';
        if (sk !== c.sbKey) {
          c.sbKey = sk;
          const names = b && b.name.includes(' x ') ? b.name.split(' x ') : [G.state.club.name, 'Visitante'];
          view.scoreboard.userData.draw(names[0], names[1], b?.score?.[0] ?? 0, b?.score?.[1] ?? 0, b ? `AO VIVO · ${pad2(G.time.hour)}h` : G.state.club.name.toUpperCase());
        }
      }
    }
  }
  // chegada e saída do público + quem passa na calçada
  // t = minutos desde o início do jogo (negativo = falta tanto para começar)
  flow(c, want, colors, dt, t, live) {
    const G = this.game, sp = G.time.speed, def = c.def;
    if (!sp) return;
    const frontZ = def.cz + def.d / 2;
    const gm = dt * sp * MIN_PER_SEC; // minutos de jogo que passaram
    const staying = c.people.filter((p) => p.state !== 'leave' && p.state !== 'down').length;
    const mkChar = (shirt) => new Character(casualLook({ shirt, skin: pick(SKINS), hair: pick(HAIRS), scale: Math.random() < 0.12 ? rand(0.72, 0.8) : rand(0.93, 1.06) }));
    // chegada: espalhada até uns 35 min antes do apito (o caminho até o lugar leva um tempo)
    if (staying < want && c.free.length) {
      const missing = want - staying;
      const window = live ? 6 : Math.max(6, -t - 35);
      c.acc += missing / window * gm;
      // carregou o jogo com a bola rolando: quem faltar já aparece sentado
      const instant = live && t > 12 && staying < want * 0.6;
      let n = Math.min(Math.floor(c.acc), 14);
      c.acc -= n;
      if (instant) n = Math.min(missing, 40);
      for (let k = 0; k < n && c.free.length; k++) {
        const fi = Math.floor(Math.random() * c.free.length);
        const inf = c.info[c.free[fi]]; c.free.splice(fi, 1);
        const shirt = colors && Math.random() < 0.75 ? colors[inf.side] : pick(CASUAL);
        const ch = mkChar(shirt);
        const p = { c: ch, inf, side: inf.side, cheer: 0, clap: 0, ph: Math.random() * 6, v: rand(1.6, 2.0) };
        if (instant) { this.seat(p); }
        else {
          const side = Math.random() < 0.5 ? -1 : 1;
          ch.setPos(def.cx + side * rand(5, 13), SIDEWALK_N + rand(-0.8, 0.8));
          p.path = [{ x: def.cx + rand(-1.1, 1.1), z: frontZ + 0.6 }, { x: def.cx + rand(-0.5, 0.5), z: frontZ - 1.4 }, ...this.trackPath(c, inf)];
          p.state = 'walk';
        }
        G.world.scene.add(ch.root);
        c.people.push(p);
      }
    } else c.acc = 0;
    // saída: depois do jogo vão descendo aos poucos
    if (staying > want) {
      c.accOut += (staying - want) / 10 * gm + gm * 0.5;
      let n = Math.min(Math.floor(c.accOut), 12);
      c.accOut -= n;
      const seated = c.people.filter((p) => p.state === 'sit');
      for (let k = 0; k < n && seated.length; k++) {
        const p = seated.splice(Math.floor(Math.random() * seated.length), 1)[0];
        const side = Math.random() < 0.5 ? -1 : 1;
        p.state = 'down'; p.c.pose = 'idle'; p.cheer = 0;
        p.path = [...this.trackPath(c, p.inf).reverse(), { x: def.cx + rand(-0.5, 0.5), z: frontZ - 1.4 }, { x: def.cx + rand(-1.4, 1.4), z: SIDEWALK_N + rand(-0.6, 0.6) }, { x: def.cx + side * rand(16, 30), z: SIDEWALK_N + rand(-0.8, 0.8) }];
        c.free.push(p.inf.i);
      }
    } else c.accOut = 0;
    // movimento na frente do estádio o dia todo (mais em dia de jogo)
    c.tAmb -= dt;
    const h = G.time.hour;
    const amb = c.walkers.length;
    const wantAmb = h >= 7 && h < 23 ? (want > 0 ? 9 : 5) : 1;
    if (c.tAmb <= 0 && amb < wantAmb) {
      c.tAmb = rand(0.8, 2.2) / sp;
      const dir = Math.random() < 0.5 ? -1 : 1, z = SIDEWALK_N + rand(-0.9, 0.9);
      const ch = mkChar(pick(CASUAL));
      ch.setPos(def.cx - dir * (def.w / 2 + rand(4, 10)), z); ch.root.position.y = 0.16;
      G.world.scene.add(ch.root);
      c.walkers.push({ c: ch, to: { x: def.cx + dir * (def.w / 2 + rand(4, 10)), z: z + rand(-0.3, 0.3) }, v: rand(1.0, 1.4) });
    }
  }
  seat(p) {
    const s = p.inf.s;
    p.state = 'sit';
    p.c.setPos(s.x, s.z); p.c.heading = s.heading; p.c.moveSpeed = 0; p.c.pose = 'sit';
    p.c.root.position.y = s.y + 0.08 - 0.31 * p.c.scale;
  }
  animate(c, dt) {
    const G = this.game, sp = G.time.speed, ws = dt * sp, def = c.def;
    const frontZ = def.cz + def.d / 2;
    c.excite = Math.max(0, c.excite - dt * 0.35);
    if (c.ola >= 0) { c.ola += dt * 0.45; if (c.ola > 1.6) c.ola = -1; }
    const olaPos = c.ola >= 0 ? c.ola % 1 : -1;
    const playing = !!G.booking.current(def.id);
    const groundY = (z) => (z > frontZ ? 0.16 : 0.02);
    for (const p of c.people) {
      const ch = p.c, s = p.inf.s;
      if (p.state === 'walk' || p.state === 'leave') {
        const t = p.path[0];
        if (!t) {
          if (p.state === 'walk') { p.state = 'climb'; p.from = { x: ch.pos.x, z: ch.pos.z, d: Math.hypot(s.x - ch.pos.x, s.z - ch.pos.z) || 1 }; }
          else { p.gone = true; continue; }
        } else {
          if (ch.moveTo(t.x, t.z, p.v, ws, 0.15)) p.path.shift();
          ch.root.position.y = groundY(ch.pos.z);
        }
      } else if (p.state === 'climb') {
        // sobe a arquibancada até o lugar
        const arrived = ch.moveTo(s.x, s.z, 1.1, ws, 0.06);
        const k = 1 - clamp(Math.hypot(s.x - ch.pos.x, s.z - ch.pos.z) / p.from.d, 0, 1);
        ch.root.position.y = 0.02 + (s.y - 0.02) * k;
        if (arrived) this.seat(p);
      } else if (p.state === 'down') {
        const t = p.path[0];
        const d0 = p.d0 ?? (p.d0 = Math.hypot(t.x - ch.pos.x, t.z - ch.pos.z) || 1);
        const arrived = ch.moveTo(t.x, t.z, 1.1, ws, 0.1);
        const k = clamp(Math.hypot(t.x - ch.pos.x, t.z - ch.pos.z) / d0, 0, 1);
        ch.root.position.y = 0.02 + (s.y - 0.02) * k;
        if (arrived) { p.path.shift(); p.state = 'leave'; }
      } else if (p.state === 'sit') {
        // torcida: comemora o gol, aplaude, levanta quando a ola passa
        p.cheer -= dt; p.clap -= dt;
        const da = Math.abs(p.inf.a - olaPos), near = Math.min(da, 1 - da);
        const ola = olaPos >= 0 && near < 0.035;
        if (playing && p.cheer <= 0 && p.clap <= 0 && Math.random() < dt * 0.02) p.clap = rand(1, 2.2);
        const pose = ola || p.cheer > 0 ? 'cheer' : p.clap > 0 ? 'clap' : 'sit';
        if (pose !== ch.pose) { ch.pose = pose; ch.root.position.y = pose === 'sit' ? s.y + 0.08 - 0.31 * ch.scale : s.y; }
      }
      ch.update(sp ? dt : 0);
    }
    for (let i = c.people.length - 1; i >= 0; i--) if (c.people[i].gone) { c.people[i].c.dispose(); c.people.splice(i, 1); }
    for (const w of c.walkers) {
      if (w.c.moveTo(w.to.x, w.to.z, w.v, ws, 0.15)) w.gone = true;
      w.c.root.position.y = 0.16;
      w.c.update(sp ? dt : 0);
    }
    for (let i = c.walkers.length - 1; i >= 0; i--) if (c.walkers[i].gone) { c.walkers[i].c.dispose(); c.walkers.splice(i, 1); }
  }
}

// Escolhe um confronto de times grandes
export function pickBigMatch() {
  const a = BIG_TEAMS[Math.floor(Math.random() * BIG_TEAMS.length)];
  let b = a;
  while (b === a) b = BIG_TEAMS[Math.floor(Math.random() * BIG_TEAMS.length)];
  return [a, b];
}
