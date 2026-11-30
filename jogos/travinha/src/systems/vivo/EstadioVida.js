// Vida em volta do Estádio Oficial: ruas de acesso, dois estacionamentos, carros e ônibus chegando em dia de jogo,
// gente indo dos carros aos portões (e voltando), passeio na esplanada, fila nos food trucks e renda das lojas.
import * as THREE from 'three';
import { CASUAL } from '../../config.js';
import { rand, randInt, pick, clamp, fmtMoney } from '../../utils.js';
import { box, mk, mat, canvasTex, makeCar, makeLampPost, makeTree } from '../../world/Builders.js';
import { person, walk } from './util.js';

const CX = 6, CZ = -84, OA = 15 + 0.6 + 4 * 2.0, OB = 9.5 + 0.6 + 4 * 2.0;
const GATES = [{ x: CX, z: CZ + OB + 1.2 }, { x: CX - OA - 1.2, z: CZ }, { x: CX + OA + 1.2, z: CZ }, { x: CX, z: CZ - OB - 1.2 }];
const AV = 42;                         // avenida que sobe da rua lateral
const ROAD_S = -57.5, ROAD_N = -106.5; // ruas ao sul e ao norte da esplanada
const PARK = [{ x0: -50, x1: -30, z0: -102, z1: -62, name: 'Estacionamento Oeste' }, { x0: 44, x1: 64, z0: -102, z1: -62, name: 'Estacionamento Leste' }];
const SHOPS = [
  { id: 'camisas', name: 'Loja de camisas', x: -18, z: -62, w: 4.2, d: 3, fase: 2, base: 380 },
  { id: 'bolas', name: 'Loja de bolas', x: -11, z: -62, w: 4.2, d: 3, fase: 2, base: 240 },
  { id: 'food', name: 'Food trucks', x: -20, z: -76, w: 2, d: 14, fase: 2, base: 300 },
  { id: 'museu', name: 'Museu do futebol', x: -22.8, z: -101.5, w: 5.6, d: 3.6, fase: 3, base: 420 },
  { id: 'trofeus', name: 'Sala de troféus', x: 26, z: -102, w: 5, d: 3.4, fase: 3, base: 260 },
];

export class EstadioVida {
  constructor(game) {
    this.game = game; this.key = 'estvida';
    this.g = null; this.cars = []; this.peds = []; this.slots = [];
    game.on('day', () => this.payShops());
  }
  get E() { return this.game.vivo.estadio; }
  fase() { return this.E?.st.fase || 0; }
  // ruas e estacionamentos
  build() {
    const G = this.game;
    if (this.g) this.g.removeFromParent();
    for (const c of this.cars) c.g.removeFromParent(); for (const p of this.peds) p.c.dispose();
    this.cars = []; this.peds = []; this.slots = [];
    const g = new THREE.Group(); this.g = g; G.world.scene.add(g);
    if (this.fase() < 1) return;
    const asphalt = '#5b6169';
    g.add(box(AV - (-52) + 4, 0.06, 4, asphalt, (AV - 52) / 2, 0.032, ROAD_S, false));
    g.add(box(AV - (-52) + 4, 0.06, 4, asphalt, (AV - 52) / 2, 0.032, ROAD_N, false));
    g.add(box(4, 0.06, ROAD_S - ROAD_N, asphalt, -52, 0.032, (ROAD_S + ROAD_N) / 2, false));
    for (let x = -48; x < AV - 3; x += 4) { g.add(box(1.6, 0.07, 0.14, '#f1e6b8', x, 0.04, ROAD_S, false)); g.add(box(1.6, 0.07, 0.14, '#f1e6b8', x, 0.04, ROAD_N, false)); }
    for (const P of PARK) {
      const w = P.x1 - P.x0, d = P.z1 - P.z0;
      g.add(box(w, 0.05, d, '#4a4f56', (P.x0 + P.x1) / 2, 0.03, (P.z0 + P.z1) / 2, false));
      // vagas em fileiras
      for (let z = P.z0 + 3; z < P.z1 - 2; z += 6) for (let x = P.x0 + 1.5; x < P.x1 - 1; x += 2.6) {
        g.add(box(0.08, 0.06, 2.4, '#e9e4d6', x - 1.3, 0.06, z, false));
        this.slots.push({ x, z, P, taken: false });
      }
      for (const [lx, lz] of [[P.x0 + 0.5, P.z0 + 1], [P.x1 - 0.5, P.z0 + 1], [P.x0 + 0.5, P.z1 - 1], [P.x1 - 0.5, P.z1 - 1]]) { const lp = makeLampPost(); lp.position.set(lx, 0, lz); g.add(lp); }
      // placa alta "P" com o nome
      const tx = canvasTex(256, 256, (x, w, h) => { x.fillStyle = '#1e5aa8'; x.fillRect(0, 0, w, h); x.strokeStyle = '#fff'; x.lineWidth = 10; x.strokeRect(14, 14, w - 28, h - 28); x.fillStyle = '#fff'; x.textAlign = 'center'; x.font = 'bold 150px system-ui'; x.fillText('P', w / 2, 160); x.font = 'bold 30px system-ui'; x.fillText(P.x0 < 0 ? 'OESTE' : 'LESTE', w / 2, 215); });
      const sm = new THREE.MeshBasicMaterial({ map: tx }), ed = mat('#1e5aa8');
      const sx = P.x0 < 0 ? P.x1 - 1 : P.x0 + 1, sz = P.z1 + 0.6;
      const pl = mk(new THREE.BoxGeometry(1.6, 1.6, 0.1), [ed, ed, ed, ed, sm, sm], false, false); pl.position.set(sx, 3.4, sz); g.add(pl);
      g.add(box(0.12, 2.6, 0.12, '#3b434b', sx, 1.3, sz, false));
      // árvores na beira do estacionamento
      const tx2 = P.x0 < 0 ? P.x0 - 1.6 : P.x1 + 1.6;
      for (let z = P.z0 + 2; z < P.z1; z += 7) { const t = makeTree(Math.random, rand(1.9, 2.5)); t.position.set(tx2, 0, z); g.add(t); this.game.world.swayers?.push(t); }
    }
    // ponto de ônibus perto do portão sul
    g.add(box(4, 0.1, 1.2, '#cfd3d6', CX + 9, 0.05, ROAD_S - 2.4)); g.add(box(4, 0.1, 1.2, '#2c3e50', CX + 9, 2.2, ROAD_S - 2.4)); for (const sx of [-1.8, 1.8]) g.add(box(0.08, 2.2, 0.08, '#555', CX + 9 + sx, 1.1, ROAD_S - 2.4));
  }
  // dia de jogo: estádio jogando ou faltando menos de 1 hora
  matchDay() {
    const E = this.E, G = this.game;
    if (E.match) return 'live';
    if (E.upcoming()) return 'arriving';
    if (E.last && G.time.now < E.last.until - 60) return 'leaving';
    return null;
  }
  spawnCar() {
    const free = this.slots.filter((s) => !s.taken);
    if (!free.length) return;
    const s = pick(free); s.taken = true;
    const g = makeCar(pick(['#c0392b', '#2f7de1', '#ecf0f1', '#2c3e50', '#f4d03f', '#27ae60', '#7f8c8d', '#8e44ad']));
    g.position.set(AV + 1, 0.02, -50); this.g.add(g);
    const west = s.P.x0 < 0;
    const ai = s.z + 3; // corredor entre as fileiras
    const path = west ? [{ x: AV + 1, z: ROAD_S + 1 }, { x: -52 + 1, z: ROAD_S + 1 }, { x: -52 + 1, z: ai }, { x: s.x, z: ai }, { x: s.x, z: s.z }] : [{ x: AV + 1, z: ai }, { x: s.x, z: ai }, { x: s.x, z: s.z }];
    this.cars.push({ g, s, path, state: 'in', v: rand(7, 9) });
  }
  moveCar(c, ws) {
    const t = c.path[0];
    if (!t) return true;
    const p = c.g.position, dx = t.x - p.x, dz = t.z - p.z, d = Math.hypot(dx, dz);
    if (d < 0.2) { c.path.shift(); return !c.path.length; }
    const step = Math.min(d, c.v * ws);
    p.x += (dx / d) * step; p.z += (dz / d) * step;
    c.g.rotation.y = -Math.atan2(dz, dx);
    return false;
  }
  inOval(x, z, m = 1.8) { const u = (x - CX) / (OA + m), v = (z - CZ) / (OB + m); return u * u + v * v < 1; }
  freeSpot() { for (let i = 0; i < 20; i++) { const x = rand(-22, 34), z = rand(-104, -60); if (!this.inOval(x, z, 2.5)) return { x, z, wait: rand(1, 3) }; } return { x: -22, z: -60, wait: 1 }; }
  // o caminho reto atravessa o estádio? (em coordenadas normalizadas do oval)
  blocked(x, z, tx, tz) {
    const A = OA + 1.8, B = OB + 1.8, ax = (x - CX) / A, az = (z - CZ) / B, bx = (tx - CX) / A, bz = (tz - CZ) / B;
    const dx = bx - ax, dz = bz - az, L = dx * dx + dz * dz || 1e-6;
    const t = clamp(-(ax * dx + az * dz) / L, 0, 1), px = ax + dx * t, pz = az + dz * t;
    return px * px + pz * pz < 1;
  }
  gateNear(x, z) { return GATES.reduce((a, g2) => (Math.hypot(g2.x - x, g2.z - z) < Math.hypot(a.x - x, a.z - z) ? g2 : a)); }
  payShops() {
    const f = this.fase(); if (f < 2) return;
    const t = this.game.state.team;
    let total = 0;
    for (const s of SHOPS) if (f >= s.fase) total += Math.round(s.base * rand(0.8, 1.2) * (1 + this.game.state.rep / 100) * (t && t.division <= 2 ? 1.4 : 1));
    this.lastDay = total;
    this.game.economy.earn(total, 'store');
  }
  showShop(s) {
    const t = this.game.state.team, v = Math.round(s.base * (1 + this.game.state.rep / 100) * (t && t.division <= 2 ? 1.4 : 1));
    this.game.ui.toast(`🛍️ ${s.name}: rende ~${fmtMoney(v)} por dia`);
  }
  hitShop(x, z) { return SHOPS.find((s) => this.fase() >= s.fase && Math.abs(x - s.x) < s.w / 2 + 0.5 && Math.abs(z - s.z) < s.d / 2 + 0.5) || null; }
  shopsHtml() {
    const f = this.fase();
    if (f < 2) return '';
    const t = this.game.state.team, mult = (1 + this.game.state.rep / 100) * (t && t.division <= 2 ? 1.4 : 1);
    return `<div class="mhead" style="margin-top:6px">🛍️ Lojas e atrações</div>${SHOPS.map((s) => `<div class="fr"><span>${f >= s.fase ? '✅' : '🔒'} ${s.name}</span><b>${f >= s.fase ? `~${fmtMoney(Math.round(s.base * mult))}/dia` : `fase ${s.fase}`}</b></div>`).join('')}
      ${this.lastDay ? `<div class="muted small">Ontem as lojas renderam ${fmtMoney(this.lastDay)}. Com o seu time na Série Regional ou na Elite, vendem 40% a mais.</div>` : ''}`;
  }
  update(dt) {
    const G = this.game, sp = G.time.speed, ws = dt * sp, f = this.fase();
    const key = `${G.state.city}:${f}`;
    if (key !== this.k) { this.k = key; this.build(); }
    if (f < 1 || !sp) { for (const p of this.peds) p.c.update(0); return; }
    const md = this.matchDay();
    // carros: muitos em dia de jogo, alguns sempre (funcionários e visitantes do museu)
    const want = md === 'arriving' || md === 'live' ? (this.E.match?.mine >= 0 ? 44 : 36) : md === 'leaving' ? 0 : (f >= 2 ? 5 : 2);
    this._tc = (this._tc || 0) - ws;
    const parked = this.cars.filter((c) => c.state !== 'out');
    if (this._tc <= 0 && parked.length < want) { this._tc = rand(0.4, 1.2); this.spawnCar(); }
    if (this._tc <= 0 && parked.length > want) { this._tc = rand(0.3, 0.8); const c = parked.find((x) => x.state === 'parked'); if (c) { c.state = 'out'; c.s.taken = false; const ai = c.s.z + 3; c.path = c.s.P.x0 < 0 ? [{ x: c.s.x, z: ai }, { x: -52 + 1, z: ai }, { x: -52 + 1, z: ROAD_S - 1 }, { x: AV - 1, z: ROAD_S - 1 }, { x: AV - 1, z: -48 }] : [{ x: c.s.x, z: ai }, { x: AV - 1, z: ai }, { x: AV - 1, z: -48 }]; } }
    for (const c of this.cars) {
      if (this.moveCar(c, ws)) {
        if (c.state === 'in') {
          c.state = 'parked'; c.g.rotation.y = Math.PI / 2;
          // desce o pessoal e vai para o portão
          if (md === 'arriving' || md === 'live') for (let k = 0; k < randInt(1, 3); k++) { const gt = this.gateNear(c.s.x, c.s.z); const p = person(G, {}, c.s.x + rand(-0.6, 0.6), c.s.z + 1.2, this.g); p.root.position.y = 0.05; this.peds.push({ c: p, path: [{ x: c.s.x, z: c.s.P.z1 + 1.5 }, { x: gt.x + rand(-1, 1), z: gt.z + rand(-0.5, 0.5) }], kind: 'fan', v: rand(1.3, 1.7) }); }
        } else if (c.state === 'out') { c.gone = true; c.g.removeFromParent(); }
      }
    }
    this.cars = this.cars.filter((c) => !c.gone);
    // depois do jogo: gente saindo pelos portões até os carros
    if (md === 'leaving' && !this.leftWave) { this.leftWave = true; for (let k = 0; k < 24; k++) { const gt = pick(GATES), s = pick(this.slots); const p = person(G, {}, gt.x + rand(-1, 1), gt.z + rand(-0.5, 0.5), this.g); p.root.position.y = 0.05; this.peds.push({ c: p, path: [{ x: s.x, z: s.P.z1 + 1.5 }, { x: s.x, z: s.z + 1.2 }], kind: 'fan', v: rand(1.2, 1.6), delay: rand(0, 6) }); } }
    if (md !== 'leaving') this.leftWave = false;
    // passeio na esplanada e fila nos food trucks (o dia todo)
    const h = G.time.hour, strollers = this.peds.filter((p) => p.kind === 'stroll').length;
    const wantStroll = h >= 8 && h < 23 ? (f >= 2 ? 12 : 4) + (md ? 8 : 0) : 1;
    this._ts = (this._ts || 0) - ws;
    if (this._ts <= 0 && strollers < wantStroll) {
      this._ts = rand(0.6, 1.8);
      const from = pick([{ x: AV - 3, z: ROAD_S - 2 }, { x: -24, z: ROAD_S - 2 }, { x: CX + 9, z: ROAD_S - 3.2 }]);
      const p = person(G, { shirt: pick(CASUAL) }, from.x, from.z, this.g); p.root.position.y = 0.05;
      const stops = [];
      for (let k = 0; k < randInt(2, 4); k++) {
        const sh = f >= 2 ? pick(SHOPS.filter((s) => f >= s.fase)) : null;
        stops.push(sh ? { x: sh.x + rand(-1, 1), z: sh.z + sh.d / 2 + rand(0.6, 1.4), wait: rand(2, 6) } : this.freeSpot());
      }
      // não atravessa o estádio: contorna pelo lado de fora do oval
      this.peds.push({ c: p, path: stops, kind: 'stroll', v: rand(0.9, 1.3), wait: 0, out: from });
    }
    for (const p of this.peds) {
      if (p.delay > 0) { p.delay -= ws; p.c.update(dt); continue; }
      if (p.wait > 0) { p.wait -= ws; p.c.stop(ws); if (Math.random() < dt * 0.3) p.c.play('point', 0.5); p.c.update(dt); continue; }
      const t = p.path[0];
      if (t) {
        // contorna o oval do estádio pela calçada em vez de bater na parede
        const x = p.c.pos.x, z = p.c.pos.z, A = OA + 2.2, B = OB + 2.2;
        const a = Math.atan2((z - CZ) / B, (x - CX) / A), b = Math.atan2((t.z - CZ) / B, (t.x - CX) / A);
        let da = b - a; while (da > Math.PI) da -= Math.PI * 2; while (da < -Math.PI) da += Math.PI * 2;
        if (Math.abs(da) > 0.2 && this.blocked(x, z, t.x, t.z)) {
          const na = a + Math.sign(da) * 0.3;
          p.c.moveTo(CX + Math.cos(na) * A, CZ + Math.sin(na) * B, p.v, ws, 0.05);
        } else if (p.c.moveTo(t.x, t.z, p.v, ws, 0.15)) { p.path.shift(); if (t.wait) p.wait = t.wait; }
      } else if (p.kind === 'stroll' && !p.back) { p.back = true; p.path = [p.out]; }
      else p.gone = true;
      p.c.root.position.y = 0.05;
      p.c.update(dt);
    }
    for (let i = this.peds.length - 1; i >= 0; i--) if (this.peds[i].gone) { this.peds[i].c.dispose(); this.peds.splice(i, 1); }
  }
}
