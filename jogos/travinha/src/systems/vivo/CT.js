// CT do clube à mostra: portal com escudo e nome, prédio, campo de treino com o elenco treinando,
// academia e piscina (nível 2), alojamento da base, mini campo e hall da fama (nível 3), ônibus do clube
import * as THREE from 'three';
import { CT_ZONE, SIDEWALK_N, LOT_FRONT, CITIES } from '../../config.js';
import { rand, randInt, pick, clamp } from '../../utils.js';
import { box, cyl, mk, mat, canvasTex, makeLampPost } from '../../world/Builders.js';
import { fenceSegment } from '../../world/Builders.js';
import { person, walk } from './util.js';
import { crestTex, nameplateTex } from './Crest.js';

const Z = CT_ZONE;
const GATE_Z = -36.4;
const FIELD = { x0: 16.6, x1: 29.4, z0: -40.6, z1: -32.0 };
const LANE_X = 40.2;

export class CT {
  constructor(game) {
    this.game = game; this.key = 'ct';
    this.view = null; this.people = [];
    game.on('teamChanged', () => { this.dirty = true; });
  }
  // CT só aparece na cidade onde foi construído (nas outras, o terreno fica com uma placa)
  ctCity() { return this.game.state.vivo?.ctCity || 'palmeiras'; }
  here() { return this.game.state.city === this.ctCity(); }
  level() { const t = this.game.state.team; if (!t) return -1; if ((t.ct || 0) > 0 && !this.here()) return -2; return t.ct || 0; }
  keyNow() { const s = this.game.state; return `${s.city}:${!!s.vivo?.nucleos?.[s.city]}:${this.ctCity()}:${this.level()}:${s.club.name}:${s.club.colors.join()}:${JSON.stringify(s.club.crest || {})}:${JSON.stringify(s.club.kit || {})}:${s.vivo?.spons?.camisa?.name || ''}`; }
  build() {
    const G = this.game, lv = this.level(), st = G.state;
    if (this.view) { this.view.removeFromParent(); this.disposePeople(); }
    const g = new THREE.Group(); this.view = g; G.world.scene.add(g);
    const [c1, c2] = st.club.colors;
    const cx = (Z.x0 + Z.x1) / 2, cz = (Z.z0 + Z.z1) / 2, w = Z.x1 - Z.x0, d = Z.z1 - Z.z0;
    // chão do terreno
    const ground = mk(new THREE.PlaneGeometry(w, d), mat(lv >= 1 ? '#8cbd61' : '#86b85c'), false, true); ground.rotation.x = -Math.PI / 2; ground.position.set(cx, 0.013, cz); g.add(ground);
    if ((lv === -2 || lv === 0) && st.vivo?.nucleos?.[st.city]) { this.buildNucleo(g, c1, c2); return; } // núcleo de base (sem o CT nesta cidade)
    if (lv < 1) {
      // terreno reservado: placa
      const sign = new THREE.Group();
      for (const sx of [-0.9, 0.9]) sign.add(box(0.08, 1.5, 0.08, '#8a5a32', sx, 0.75, 0));
      const other = lv === -2 ? (CITIES[this.ctCity()]?.name || '') : '';
      const tex = canvasTex(512, 200, (x, W, H) => { x.fillStyle = '#f5f0e1'; x.fillRect(0, 0, W, H); x.fillStyle = '#2c3e50'; x.font = 'bold 44px system-ui'; x.textAlign = 'center'; x.fillText(lv === -2 ? 'TERRENO RESERVADO' : lv < 0 ? 'TERRENO RESERVADO' : 'FUTURO CT DO CLUBE', W / 2, 80); x.font = '28px system-ui'; x.fillText(lv === -2 ? `CT em ${other} · faça um Núcleo de base` : lv < 0 ? 'Funde um clube para construir o CT' : 'Construa o CT no painel do time', W / 2, 140); });
      const b = mk(new THREE.BoxGeometry(2.2, 0.9, 0.05), [mat('#ddd'), mat('#ddd'), mat('#ddd'), mat('#ddd'), new THREE.MeshBasicMaterial({ map: tex }), mat('#ddd')], false, false);
      b.position.y = 1.5; sign.add(b); sign.position.set(Z.x1 - 2.5, 0, Z.z1 - 1.5); g.add(sign);
      return;
    }
    // muro baixo com a cor do clube e portão na rua lateral
    const fence = new THREE.Group();
    fenceSegment(fence, Z.x0, Z.z1, Z.x1, Z.z1, 'chain'); fenceSegment(fence, Z.x0, Z.z0, Z.x1, Z.z0, 'chain'); fenceSegment(fence, Z.x0, Z.z0, Z.x0, Z.z1, 'chain');
    fenceSegment(fence, Z.x1, Z.z1, Z.x1, GATE_Z + 1.6, 'chain'); fenceSegment(fence, Z.x1, GATE_Z - 1.6, Z.x1, Z.z0, 'chain');
    g.add(fence);
    for (const z of [Z.z1, Z.z0]) g.add(box(w, 0.35, 0.12, c1, cx, 0.17, z));
    g.add(box(0.12, 0.35, d, c1, Z.x0, 0.17, cz));
    // portal: dois pilares e a faixa com escudo e nome, virada para a rua
    const plate = new THREE.MeshBasicMaterial({ map: nameplateTex(st, `CT ${st.club.name.toUpperCase()}`, '#1c1c1c') });
    for (const dz of [-1.7, 1.7]) g.add(box(0.45, 3.2, 0.45, c1, Z.x1 + 0.1, 1.6, GATE_Z + dz));
    const arch = mk(new THREE.BoxGeometry(0.2, 0.75, 3.9), [plate, plate, mat('#1c1c1c'), mat('#1c1c1c'), mat('#1c1c1c'), mat('#1c1c1c')], true, false);
    arch.position.set(Z.x1 + 0.1, 3.0, GATE_Z); g.add(arch);
    // caminho de cimento: do portão até a avenida pela beira da rua lateral
    const pave = (x0, x1, z0, z1) => { const p = mk(new THREE.BoxGeometry(Math.abs(x1 - x0), 0.06, Math.abs(z1 - z0)), mat('#cfc6b4'), false, true); p.position.set((x0 + x1) / 2, 0.05, (z0 + z1) / 2); g.add(p); };
    pave(LANE_X - 0.7, LANE_X + 0.7, GATE_Z - 0.8, LOT_FRONT);
    pave(Z.x1 - 3, LANE_X, GATE_Z - 0.8, GATE_Z + 0.8);
    pave(28, Z.x1 - 3, GATE_Z - 0.6, GATE_Z + 0.6);
    for (const z of [-10, -17, -24, -31]) { const lp = makeLampPost(); lp.position.set(LANE_X + 0.9, 0, z); lp.rotation.y = Math.PI; g.add(lp); }
    // prédio principal com o escudo e o nome na fachada
    const bx = 34.6, bz = -44.2;
    g.add(box(7, 3.2, 5, '#efe9dc', bx, 1.6, bz));
    g.add(box(7.05, 0.5, 5.05, c1, bx, 0.25, bz)); g.add(box(7.1, 0.25, 5.1, c2, bx, 3.25, bz));
    for (let i = 0; i < 4; i++) g.add(box(1.0, 0.8, 0.05, '#a8cde0', bx - 2.6 + i * 1.7, 2.1, bz + 2.53));
    const fac = new THREE.MeshBasicMaterial({ map: nameplateTex(st, st.club.name.toUpperCase(), c1 === '#ffffff' ? '#2c3e50' : '#1c1c1c') });
    const sign = mk(new THREE.PlaneGeometry(5.6, 1.05), fac, false, false); sign.position.set(bx, 3.95, bz + 2.4); g.add(sign);
    g.add(box(5.8, 1.15, 0.08, '#1c1c1c', bx, 3.95, bz + 2.34, false));
    const crest = mk(new THREE.PlaneGeometry(1.6, 1.6), new THREE.MeshBasicMaterial({ map: crestTex(st), transparent: true }), false, false);
    crest.position.set(bx + 3.55, 1.9, bz); crest.rotation.y = Math.PI / 2; g.add(crest);
    g.add(box(1.2, 2.0, 0.08, '#5d4632', bx - 2.4, 1.0, bz + 2.53)); // porta
    // campo de treino
    const fw = FIELD.x1 - FIELD.x0, fd = FIELD.z1 - FIELD.z0, fx = (FIELD.x0 + FIELD.x1) / 2, fz = (FIELD.z0 + FIELD.z1) / 2;
    const turf = canvasTex(512, 340, (x, W, H) => {
      for (let i = 0; i < 10; i++) { x.fillStyle = i % 2 ? '#3d9a48' : '#46a852'; x.fillRect((i * W) / 10, 0, W / 10 + 1, H); }
      x.strokeStyle = '#ffffff'; x.lineWidth = 5; x.strokeRect(10, 10, W - 20, H - 20); x.beginPath(); x.moveTo(W / 2, 10); x.lineTo(W / 2, H - 10); x.stroke();
      x.beginPath(); x.arc(W / 2, H / 2, 40, 0, Math.PI * 2); x.stroke(); x.strokeRect(10, H / 2 - 70, 60, 140); x.strokeRect(W - 70, H / 2 - 70, 60, 140);
    });
    const f = mk(new THREE.PlaneGeometry(fw, fd), new THREE.MeshLambertMaterial({ map: turf }), false, true); f.rotation.x = -Math.PI / 2; f.position.set(fx, 0.02, fz); g.add(f);
    for (const s of [-1, 1]) { const gl = new THREE.Group(); gl.add(box(0.06, 1.0, 0.06, '#fff', 0, 0.5, -1.1)); gl.add(box(0.06, 1.0, 0.06, '#fff', 0, 0.5, 1.1)); gl.add(box(0.06, 0.06, 2.26, '#fff', 0, 1.0, 0)); gl.position.set(fx + s * (fw / 2 - 0.2), 0.02, fz); g.add(gl); }
    this.cones = []; for (let i = 0; i < 6; i++) { const c = mk(new THREE.ConeGeometry(0.12, 0.28, 8), mat('#ff7a1a')); c.position.set(fx - 3 + i * 1.1, 0.16, fz + 2.6 + (i % 2) * 0.5); g.add(c); }
    // nível 2: academia de vidro e piscina
    if (lv >= 2) {
      const gym = mk(new THREE.BoxGeometry(6.5, 2.4, 3.2), new THREE.MeshLambertMaterial({ color: '#9fd0ea', transparent: true, opacity: 0.55 }), false, false); gym.position.set(34.6, 1.2, -38.9); g.add(gym);
      g.add(box(6.6, 0.15, 3.3, '#5d6d7e', 34.6, 2.45, -38.9));
      for (let i = 0; i < 3; i++) g.add(box(0.9, 0.5, 0.5, '#333', 32.5 + i * 2, 0.3, -38.9));
      const tex = canvasTex(256, 64, (x, W, H) => { x.fillStyle = '#2c3e50'; x.fillRect(0, 0, W, H); x.fillStyle = '#fff'; x.font = 'bold 30px system-ui'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText('ACADEMIA · FISIO', W / 2, H / 2); });
      const s2 = mk(new THREE.PlaneGeometry(3, 0.6), new THREE.MeshBasicMaterial({ map: tex }), false, false); s2.position.set(34.6, 2.9, -37.25); g.add(s2);
      g.add(box(6.4, 0.12, 3.8, '#ecf0f1', 34.4, 0.06, -33.6));
      const water = mk(new THREE.BoxGeometry(5.8, 0.06, 3.2), new THREE.MeshLambertMaterial({ color: '#3fa7d6', transparent: true, opacity: 0.85 }), false, false); water.position.set(34.4, 0.1, -33.6); g.add(water); this.water = water;
      for (let i = 1; i < 4; i++) g.add(box(5.8, 0.012, 0.04, '#ffffff', 34.4, 0.135, -35.2 + i * 0.8, false));
      for (let i = 0; i < 2; i++) { const ch = g.add(box(0.5, 0.15, 1.4, '#f5f5f5', 31.4 + i * 0.01, 0.2, -31.6 + 0)) ; }
    }
    // nível 3: alojamento da base, mini campo e hall da fama
    if (lv >= 3) {
      g.add(box(6.2, 4.4, 4.4, '#f5e6ca', 19.8, 2.2, -45.3)); g.add(box(6.3, 0.25, 4.5, c1, 19.8, 4.45, -45.3));
      for (let r = 0; r < 2; r++) for (let i = 0; i < 4; i++) g.add(box(0.8, 0.7, 0.05, '#a8cde0', 17.6 + i * 1.5, 1.4 + r * 1.8, -43.07));
      const t3 = canvasTex(256, 64, (x, W, H) => { x.fillStyle = c1; x.fillRect(0, 0, W, H); x.fillStyle = '#fff'; x.font = 'bold 28px system-ui'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText('ALOJAMENTO DA BASE', W / 2, H / 2); });
      const s3 = mk(new THREE.PlaneGeometry(3.6, 0.55), new THREE.MeshBasicMaterial({ map: t3 }), false, false); s3.position.set(19.8, 4.0, -43.04); g.add(s3);
      const mini = mk(new THREE.PlaneGeometry(6.4, 3.8), mat('#4caf50'), false, true); mini.rotation.x = -Math.PI / 2; mini.position.set(26.4, 0.021, -45.2); g.add(mini);
      for (const s of [-1, 1]) g.add(box(0.05, 0.6, 1.2, '#ffffff', 26.4 + s * 3.0, 0.32, -45.2));
      // hall da fama: pedestal com a taça e placa
      g.add(box(1.0, 1.0, 1.0, '#7f8c8d', 36.6, 0.5, -31.9));
      const tc = cyl(0.25, 0.1, 0.5, 10, '#f2c230', 36.6, 1.3, -31.9); g.add(tc);
      const th = canvasTex(256, 96, (x, W, H) => { x.fillStyle = '#2b1d12'; x.fillRect(0, 0, W, H); x.fillStyle = '#f4d03f'; x.font = 'bold 30px system-ui'; x.textAlign = 'center'; x.fillText('HALL DA FAMA', W / 2, 40); x.font = '22px system-ui'; x.fillStyle = '#fff'; x.fillText((st.vivo?.esc?.crias || []).slice(-2).map((c) => c.name.split(' ')[0]).join(' · ') || 'Ídolos do clube', W / 2, 76); });
      const pl = mk(new THREE.PlaneGeometry(0.95, 0.36), new THREE.MeshBasicMaterial({ map: th }), false, false); pl.position.set(36.6, 0.55, -31.39); g.add(pl);
    }
    // ônibus do clube estacionado
    const bus = new THREE.Group();
    bus.add(box(4.2, 1.6, 1.25, c1, 0, 1.05, 0)); bus.add(box(4.22, 0.5, 1.27, c2, 0, 0.55, 0));
    bus.add(box(3.6, 0.45, 1.27, '#a8cde0', -0.1, 1.45, 0));
    const bt = new THREE.MeshBasicMaterial({ map: nameplateTex(st, st.club.name.toUpperCase(), c1) });
    const bs = mk(new THREE.PlaneGeometry(3.4, 0.55), bt, false, false); bs.position.set(0, 0.7, 0.64); bus.add(bs);
    for (const sx of [-1.4, 1.4]) for (const sz of [-0.62, 0.62]) { const wl = cyl(0.3, 0.3, 0.16, 10, '#222', sx, 0.3, sz); wl.rotation.x = Math.PI / 2; bus.add(wl); }
    bus.position.set(20.4, 0.02, -41.9); g.add(bus); this.bus = bus; // entre o campo de treino e o alojamento
    this.spawnPeople(lv);
  }
  // núcleo de base do clube nesta cidade: mini campo, salinha, portal e a molecada treinando no fim da tarde
  buildNucleo(g, c1, c2) {
    const G = this.game, st = G.state;
    const plate = new THREE.MeshBasicMaterial({ map: nameplateTex(st, `BASE ${st.club.name.toUpperCase()}`, '#1c1c1c') });
    for (const dz of [-1.6, 1.6]) g.add(box(0.35, 2.8, 0.35, c1, Z.x1 + 0.1, 1.4, GATE_Z + dz));
    const arch = mk(new THREE.BoxGeometry(0.2, 0.7, 3.6), [plate, plate, mat('#1c1c1c'), mat('#1c1c1c'), mat('#1c1c1c'), mat('#1c1c1c')], true, false); arch.position.set(Z.x1 + 0.1, 2.6, GATE_Z); g.add(arch);
    const fence = new THREE.Group(); fenceSegment(fence, 18, -32, 33, -32, 'chain'); fenceSegment(fence, 18, -41, 33, -41, 'chain'); fenceSegment(fence, 18, -32, 18, -41, 'chain'); fenceSegment(fence, 33, -32, 33, -41, 'chain'); g.add(fence);
    const f = mk(new THREE.PlaneGeometry(14.6, 8.6), mat('#4caf50'), false, true); f.rotation.x = -Math.PI / 2; f.position.set(25.5, 0.02, -36.5); g.add(f);
    for (const s of [-1, 1]) g.add(box(0.05, 0.8, 1.6, '#ffffff', 25.5 + s * 7, 0.42, -36.5));
    g.add(box(5, 2.6, 3.4, '#efe9dc', 35.2, 1.3, -44.5)); g.add(box(5.05, 0.4, 3.45, c1, 35.2, 0.2, -44.5));
    const crest = mk(new THREE.PlaneGeometry(1.4, 1.4), new THREE.MeshBasicMaterial({ map: crestTex(st), transparent: true }), false, false); crest.position.set(35.2, 1.7, -42.74); g.add(crest);
    const pave = mk(new THREE.BoxGeometry(LANE_X - 33, 0.06, 1.4), mat('#cfc6b4'), false, true); pave.position.set((33 + LANE_X) / 2, 0.05, GATE_Z); g.add(pave);
    const kit = { shirt: c1, shorts: c2, pants: null, regata: false, saia: false, chinelo: null, pattern: null };
    for (let i = 0; i < 8; i++) { const c = person(G, { ...kit, scale: rand(0.68, 0.82) }, 25.5 + rand(-5, 5), -36.5 + rand(-3, 3), g); c.root.position.y = 0.02; this.people.push({ c, role: 'base', box: { x: 25.5, z: -36.5, w: 6, d: 3.5 }, path: [], wait: rand(0, 2) }); }
  }
  // elenco treinando (manhã e tarde), gente na piscina e a base no mini campo
  spawnPeople(lv) {
    const G = this.game, st = G.state, t = st.team;
    if (!t) return;
    const [c1, c2] = st.club.colors;
    const ck = G.vivo?.club?.kit() || { shirt: c1, shorts: c2, socks: c1, pattern: 'liso', shirt2: c2 };
    const kit = { shirt: ck.shirt, shorts: ck.shorts, socks: ck.socks, shirt2: ck.shirt2, pattern: ck.pattern === 'liso' ? null : ck.pattern, shoes: '#111111', pants: null, regata: false, saia: false, chinelo: null };
    const fx = (FIELD.x0 + FIELD.x1) / 2, fz = (FIELD.z0 + FIELD.z1) / 2;
    const n = Math.min(12, t.players.length);
    for (let i = 0; i < n; i++) {
      const c = person(G, { ...kit, number: i + 1 }, fx + rand(-5, 5), fz + rand(-3, 3), this.view);
      const sp = st.vivo?.spons?.camisa; if (sp) c.body.add(box(0.22, 0.1, 0.02, sp.color, 0, 0.6, 0.115, false)); // marca do patrocinador no peito
      c.root.position.y = 0.02;
      this.people.push({ c, role: i < 5 ? 'lap' : 'drill', k: i, path: [], wait: rand(0, 2), lapA: (i / 5) * Math.PI * 2 });
    }
    const coach = person(G, { shirt: '#2c3e50', pants: '#2c3e50', regata: false, saia: false, chinelo: null }, fx, FIELD.z1 + 0.5, this.view);
    coach.arms[1].add(box(0.18, 0.24, 0.03, '#f5f5f5', 0, -0.34, 0.08)); coach.root.position.y = 0.02;
    this.people.push({ c: coach, role: 'coach', path: [], wait: 0 });
    if (lv >= 2) for (let i = 0; i < 2; i++) {
      const c = person(G, { ...kit, shirt: '#f1c9a5' }, 32.2 + i * 2, -33.2 - i * 0.8, this.view);
      c.root.rotation.x = Math.PI / 2; c.root.position.y = 0.12;
      this.people.push({ c, role: 'swim', x0: 32.0, x1: 36.8, z: -34.4 + i * 1.2, dir: i ? -1 : 1 });
    }
    if (lv >= 3) for (let i = 0; i < 6; i++) {
      const c = person(G, { ...kit, scale: rand(0.68, 0.8) }, 26.4 + rand(-2.5, 2.5), -45.2 + rand(-1.4, 1.4), this.view);
      c.root.position.y = 0.02;
      this.people.push({ c, role: 'base', path: [], wait: rand(0, 2) });
    }
  }
  disposePeople() { for (const p of this.people) p.c.dispose(); this.people = []; }
  update(dt) {
    const G = this.game, sp = G.time.speed, ws = dt * sp, h = G.time.hour;
    this._t = (this._t || 0) - dt;
    if (this._t <= 0) { this._t = 1; const k = this.keyNow(); if (k !== this.key2 || this.dirty) { this.key2 = k; this.dirty = false; this.build(); } }
    if (!this.view) return;
    if (this.water) this.water.position.y = 0.1 + Math.sin(performance.now() / 600) * 0.01;
    const training = (h >= 8 && h < 11) || (h >= 14 && h < 17);
    const fx = (FIELD.x0 + FIELD.x1) / 2, fz = (FIELD.z0 + FIELD.z1) / 2;
    for (const p of this.people) {
      const c = p.c;
      if (p.role === 'swim') {
        const sw = h >= 7 && h < 20; if (!sw) { c.pose = 'hidden'; c.update(0); continue; } c.pose = 'idle'; c.root.visible = true;
        c.pos.x += p.dir * ws * 0.9; if (c.pos.x > p.x1 || c.pos.x < p.x0) p.dir = -p.dir;
        c.root.position.set(c.pos.x, 0.14, p.z); c.root.rotation.set(Math.PI / 2, 0, p.dir > 0 ? Math.PI / 2 : -Math.PI / 2, 'YXZ');
        continue;
      }
      const on = p.role === 'base' ? h >= 15 && h < 18 : training;
      if (!on) { if (c.pose !== 'hidden') { c.pose = 'hidden'; c.update(0); } continue; }
      if (c.pose === 'hidden') c.pose = 'idle';
      if (p.role === 'lap') {
        // corrida em volta do campo
        p.lapA += ws * 0.18;
        const tx = fx + Math.cos(p.lapA) * ((FIELD.x1 - FIELD.x0) / 2 + 0.4), tz = fz + Math.sin(p.lapA) * ((FIELD.z1 - FIELD.z0) / 2 + 0.4);
        c.moveTo(tx, tz, 2.4, ws, 0.05);
      } else if (p.role === 'coach') {
        if (p.wait > 0) { p.wait -= ws; c.stop(ws); c.faceTo(fx, fz, dt); if (Math.random() < dt * 0.3) c.play('point', 0.8); }
        else if (walk(p, ws, 1.0)) { p.wait = rand(3, 7); p.path = [{ x: fx + rand(-5, 5), z: FIELD.z1 + 0.6 }]; }
      } else {
        // trabalho de bola: anda até um ponto, chuta, troca de lugar
        const box2 = p.box || (p.role === 'base' ? { x: 26.4, z: -45.2, w: 2.6, d: 1.4 } : { x: fx, z: fz, w: 5.5, d: 3.2 });
        if (p.wait > 0) { p.wait -= ws; c.stop(ws); if (Math.random() < dt * 0.6) c.play(pick(['kick', 'kick', 'jump']), 0.5); }
        else if (walk(p, ws, 2.0)) { p.wait = rand(1, 3); p.path = [{ x: box2.x + rand(-box2.w, box2.w), z: box2.z + rand(-box2.d, box2.d) }]; }
      }
      c.root.position.y = 0.02;
      c.update(sp ? dt : 0);
    }
  }
}
