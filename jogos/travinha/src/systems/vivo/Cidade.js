// Identidade de cada cidade: Bairro (morro e metrô), Litoral (calçadão, futevôlei, beach soccer, turistas)
// e Serra (paralelepípedo, neblina, chaminés, igreja com quermesse e frio que gasta o gramado)
import * as THREE from 'three';
import { SIDEWALK_S } from '../../config.js';
import { rand, randInt, pick, clamp } from '../../utils.js';
import { box, cyl, mk, mat, canvasTex } from '../../world/Builders.js';
import { person, walk, smoke } from './util.js';

const PASTEL = ['#e8a87c', '#f6d55c', '#85cdca', '#e27d60', '#c38d9e', '#f2f2f2', '#a3c4bc', '#d9b38c', '#b5838d', '#9bc1bc'];

export class Cidade {
  constructor(game) {
    this.game = game; this.key = 'cidade';
    this.theme = game.cityTheme || 'bairro';
    this.g = null; this.anim = []; this.people = [];
    game.on('hour', (h) => this.onHour(h));
  }
  wday() { return (this.game.time.day - 1) % 7; }
  demandFactor() { return this.theme === 'praia' && this.wday() >= 5 ? 1.2 : 1; }
  wearFactor() { return this.theme === 'serra' ? 1.2 : 1; }
  onHour(h) {
    if (this.theme === 'praia' && this.wday() === 5 && h === 8) this.game.ui.toast('☀️ Fim de semana de sol: a cidade encheu de turistas (+20% de clientes)', 'good');
    if (this.theme === 'serra' && this.wday() >= 4 && h === 18) this.game.ui.toast('⛪ Tem quermesse na igreja hoje à noite', 'info');
  }
  build() {
    const G = this.game;
    this.g = new THREE.Group(); G.world.scene.add(this.g);
    if (this.theme === 'praia') this.praia();
    else if (this.theme === 'serra') this.serra();
    else this.bairro();
  }
  // ---------- Bairro: morro com casinhas e metrô elevado ----------
  bairro() {
    const g = this.g;
    for (const [hx, hz, R, H] of [[-62, -132, 30, 17], [4, -136, 34, 20], [68, -130, 28, 15]]) { // morro atrás da área do estádio
      const hill = mk(new THREE.ConeGeometry(R, H, 10, 1), mat('#6f8f4e'), false, true); hill.position.set(hx, H / 2 - 0.5, hz); g.add(hill);
      for (let i = 0; i < 46; i++) {
        const a = Math.PI / 2 + rand(-1.05, 1.05), r = rand(4, R - 3), y = H * (1 - r / R) - 0.5;
        const x = hx + Math.cos(a) * r, z = hz + Math.sin(a) * r;
        const w = rand(1.2, 2.2), h = rand(1.0, 1.8);
        const casa = box(w, h, w * 0.9, pick(PASTEL), x, y + h / 2, z, false); g.add(casa);
        if (Math.random() < 0.35) g.add(cyl(0.3, 0.3, 0.45, 8, '#2f6fd6', x, y + h + 0.22, z, false));
        if (Math.random() < 0.2) g.add(box(w * 0.6, 0.6, w * 0.6, '#b5533c', x, y + h + 0.3, z, false)); // puxadinho de tijolo
      }
    }
    // metrô elevado na borda norte
    const zt = -49.2;
    for (let x = -96; x <= 96; x += 12) g.add(box(0.7, 5.4, 0.7, '#9aa0a6', x, 2.7, zt, false));
    g.add(box(200, 0.5, 2.4, '#b8bcc0', 0, 5.6, zt, false));
    const train = new THREE.Group();
    for (let i = 0; i < 4; i++) { const car = new THREE.Group(); car.add(box(6, 1.7, 1.9, '#e5e7ea', 0, 0.85, 0)); car.add(box(6.02, 0.3, 1.92, '#2f6fb5', 0, 0.5, 0)); for (let k = 0; k < 4; k++) car.add(box(0.9, 0.55, 1.94, '#4a6b88', -2.1 + k * 1.4, 1.25, 0)); car.position.x = i * 6.3; train.add(car); }
    train.position.set(-140, 5.85, zt); g.add(train);
    // túneis nas pontas: o trem só aparece em cima do viaduto (dentro do mapa)
    for (const sx of [-1, 1]) { g.add(box(3, 7.4, 3.6, '#8d9399', sx * 100.5, 3.7, zt, false)); g.add(box(3.2, 0.5, 3.8, '#6f757b', sx * 100.5, 7.6, zt, false)); g.add(box(0.1, 2.2, 2.2, '#1d2124', sx * 98.95, 6.8, zt, false)); }
    const showCars = () => { for (const c of train.children) { const x = train.position.x + c.position.x; c.visible = x > -96 && x < 96; } };
    showCars();
    this.anim.push((dt) => { train.position.x += dt * 14 * (this.game.time.speed ? 1 : 0); if (train.position.x > 100) train.position.x = -100 - 25 - rand(0, 60); showCars(); });
  }
  // ---------- Litoral: calçadão de ondas, futevôlei, beach soccer ----------
  praia() {
    const g = this.g, G = this.game;
    const tex = canvasTex(256, 64, (x, w, h) => { x.fillStyle = '#f5f1e6'; x.fillRect(0, 0, w, h); x.strokeStyle = '#222'; x.lineWidth = 5; for (const y0 of [h * 0.2, h * 0.5, h * 0.8]) { x.beginPath(); for (let i = 0; i <= w; i += 4) x.lineTo(i, y0 + Math.sin((i / w) * Math.PI * 4) * 7); x.stroke(); } }, true);
    tex.repeat.set(60, 1);
    const cal = mk(new THREE.PlaneGeometry(200, 2.4), new THREE.MeshLambertMaterial({ map: tex }), false, true); cal.rotation.x = -Math.PI / 2; cal.position.set(0, 0.105, SIDEWALK_S + 2.2); g.add(cal);
    // quadras de futevôlei com rede e quatro jogadores
    for (const cx of [-36, 32]) {
      const cz = 16.4; // areia seca: o mar começa em z = 20
      for (const s of [-1, 1]) g.add(box(0.08, 2.4, 0.08, '#ddd', cx, 1.2, cz + s * 3));
      const net = mk(new THREE.PlaneGeometry(6, 0.9), new THREE.MeshLambertMaterial({ color: '#f5f5f5', transparent: true, opacity: 0.55, side: THREE.DoubleSide }), false, false); net.position.set(cx, 1.95, cz); net.rotation.y = Math.PI / 2; g.add(net);
      const ball = mk(new THREE.SphereGeometry(0.14, 8, 6), mat('#f4d03f'), false, false); g.add(ball);
      const pl = [];
      for (const [dx, dz] of [[-2.5, -1.4], [-2.5, 1.4], [2.5, -1.4], [2.5, 1.4]]) { const c = person(G, { shirt: Math.random() < 0.5 ? '#f5f5f5' : '#2f7de1', regata: true, chinelo: null, shoes: '#f1c9a5', socks: null, pants: null, saia: false }, cx + dx, cz + dz, g); c.root.position.y = 0.1; c.faceTo(cx, cz + dz, 1); pl.push(c); }
      let t = 0, from = 0;
      this.anim.push((dt) => {
        if (!this.game.time.speed) return;
        const day = this.game.time.hour >= 7 && this.game.time.hour < 19;
        ball.visible = day; for (const c of pl) { c.pose = day ? 'idle' : 'hidden'; c.update(dt); }
        if (!day) return;
        t += dt * 0.8; if (t >= 1) { t = 0; from = pick([0, 1, 2, 3].filter((i) => (i < 2) !== (from < 2))); pl[from].play('kick', 0.4); }
        const a = pl[from], b = pl[(from + 2) % 4];
        ball.position.set(a.pos.x + (b.pos.x - a.pos.x) * t, 0.6 + Math.sin(t * Math.PI) * 3.2, a.pos.z + (b.pos.z - a.pos.z) * t);
        if (t > 0.9 && Math.random() < 0.1) b.play('jump', 0.4);
      });
    }
    // beach soccer da criançada
    const bx = 72, bz = 16.2;
    for (const s of [-1, 1]) { const gl = new THREE.Group(); gl.add(box(0.08, 1.0, 0.08, '#fff', 0, 0.5, -1)); gl.add(box(0.08, 1.0, 0.08, '#fff', 0, 0.5, 1)); gl.add(box(0.08, 0.08, 2.08, '#fff', 0, 1, 0)); gl.position.set(bx + s * 6, 0.1, bz); g.add(gl); }
    for (let i = 0; i < 6; i++) { const c = person(G, { scale: rand(0.68, 0.82), regata: true, chinelo: null, shoes: '#f1c9a5', socks: null, pants: null, saia: false }, bx + rand(-5, 5), bz + rand(-2, 2), g); c.root.position.y = 0.1; this.people.push({ c, area: { x: bx, z: bz, w: 5, d: 2 }, path: [], wait: 0, y: 0.1 }); }
  }
  // ---------- Serra: paralelepípedo, neblina, chaminés, igreja e quermesse ----------
  serra() {
    const g = this.g, G = this.game;
    const tex = canvasTex(128, 128, (x, w, h) => { x.fillStyle = '#6d6a64'; x.fillRect(0, 0, w, h); for (let r = 0; r < 8; r++) for (let c = 0; c < 8; c++) { x.fillStyle = pick(['#8a857c', '#7d786f', '#938d83', '#85807a']); x.fillRect(c * 16 + (r % 2) * 8 + 1, r * 16 + 1, 14, 14); } }, true);
    tex.repeat.set(70, 2);
    const road = mk(new THREE.PlaneGeometry(200, 6), new THREE.MeshLambertMaterial({ map: tex }), false, true); road.rotation.x = -Math.PI / 2; road.position.set(0, 0.062, 0); g.add(road);
    // neblina: bolsões macios (degradê redondo, sem borda) só de madrugada e de manhã, sumindo ao longo do dia
    const puff = canvasTex(128, 128, (x, w, h) => { const gr = x.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2); gr.addColorStop(0, 'rgba(255,255,255,0.9)'); gr.addColorStop(0.5, 'rgba(255,255,255,0.45)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); x.fillStyle = gr; x.fillRect(0, 0, w, h); });
    const fogMat = new THREE.MeshBasicMaterial({ map: puff, color: '#eef2f5', transparent: true, opacity: 0.0, depthWrite: false, fog: false });
    const fogs = [];
    for (let i = 0; i < 26; i++) {
      const f = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), fogMat);
      const sx = rand(9, 15); f.scale.set(sx, sx * rand(0.45, 0.7), 1);
      f.rotation.x = -Math.PI / 2; f.position.set(rand(-100, 100), rand(1.2, 2.6), rand(-47, -27)); g.add(f); fogs.push(f);
    }
    this.anim.push((dt) => {
      const h = this.game.time.minuteOfDay / 60;
      // forte às 6h, some até as 11h; à noite não aparece (no escuro vira mancha cinza)
      const k = h >= 4.5 && h < 11 ? Math.min(1, (h - 4.5) / 1.5) * Math.min(1, (11 - h) / 3) : 0;
      fogMat.opacity = 0.42 * k;
      for (const f of fogs) { f.visible = k > 0.02; f.position.x += dt * 0.5 * (this.game.time.speed ? 1 : 0); if (f.position.x > 110) f.position.x = -110; }
    });
    // chaminés fumegando em algumas casas
    for (const h of (G.world.houses || []).filter((_, i) => i % 4 === 0).slice(0, 8)) { const p = h.position; g.add(box(0.35, 0.9, 0.35, '#8c4b3a', p.x + 0.8, 3.1, p.z)); this.anim.push(smoke(g, p.x + 0.8, 3.6, p.z, 4).tick); }
    // igreja com quermesse na ponta leste
    const ix = 89, iz = -16;
    g.add(box(6, 4.2, 8, '#f5f2ea', ix, 2.1, iz)); g.add(box(6.3, 0.3, 8.3, '#8c4b3a', ix, 4.35, iz));
    const roof = mk(new THREE.ConeGeometry(4.6, 2.4, 4), mat('#8c4b3a')); roof.position.set(ix, 5.7, iz); roof.rotation.y = Math.PI / 4; roof.scale.z = 1.35; g.add(roof);
    g.add(box(2.2, 8, 2.2, '#f5f2ea', ix - 1.9, 4, iz + 3.4)); const tip = mk(new THREE.ConeGeometry(1.6, 2.2, 4), mat('#8c4b3a')); tip.position.set(ix - 1.9, 9.1, iz + 3.4); tip.rotation.y = Math.PI / 4; g.add(tip);
    g.add(box(0.12, 1.2, 0.12, '#d4af37', ix - 1.9, 10.7, iz + 3.4)); g.add(box(0.7, 0.12, 0.12, '#d4af37', ix - 1.9, 10.9, iz + 3.4));
    g.add(box(1.3, 2.2, 0.1, '#6b3a1e', ix, 1.1, iz + 4.02));
    // bandeirinhas e barracas da quermesse
    const cols = ['#e64b3c', '#f4d03f', '#2f7de1', '#27ae60', '#ffffff'];
    for (let k = 0; k < 3; k++) for (let x = -7; x <= 7; x += 0.5) { const f = mk(new THREE.ConeGeometry(0.12, 0.24, 3), mat(cols[(k + Math.floor((x + 7) * 2)) % 5]), false, false); f.rotation.z = Math.PI; f.position.set(ix + x, 3 - Math.sin(((x + 7) / 14) * Math.PI) * 0.6, iz + 6 + k * 2); g.add(f); }
    const barr = [];
    for (const [k, label, col] of [[0, 'PESCARIA', '#2f7de1'], [1, 'QUENTÃO', '#c0392b'], [2, 'PINHÃO', '#8a5a32']]) {
      const b = new THREE.Group(); b.add(box(2.2, 1.0, 1.0, '#e9dcc3', 0, 0.5, 0)); b.add(box(2.4, 0.08, 1.4, col, 0, 2.1, 0.15)); for (const sx of [-1.1, 1.1]) b.add(box(0.06, 2.1, 0.06, '#8a5a32', sx, 1.05, 0.75));
      const t = canvasTex(256, 64, (x, w, h) => { x.fillStyle = col; x.fillRect(0, 0, w, h); x.fillStyle = '#fff'; x.font = 'bold 34px system-ui'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(label, w / 2, h / 2); });
      const s = mk(new THREE.PlaneGeometry(2, 0.5), new THREE.MeshBasicMaterial({ map: t }), false, false); s.position.set(0, 1.6, 0.76); b.add(s);
      b.position.set(ix - 5 + k * 5, 0.02, iz + 9.5); g.add(b); barr.push(b);
      if (k === 1) this.anim.push(smoke(g, ix, 1.2, iz + 9.5, 4).tick);
    }
    this.quermesse = { x: ix, z: iz + 7.5 };
  }
  update(dt) {
    if (!this.g) this.build();
    for (const a of this.anim) a(dt);
    const G = this.game, sp = G.time.speed, ws = dt * sp, h = G.time.hour;
    // povo da quermesse nas noites de sexta e sábado (serra)
    if (this.theme === 'serra' && this.quermesse) {
      const on = this.wday() >= 4 && this.wday() <= 5 && h >= 18 && h < 23;
      const q = this.quermesse;
      if (on && this.people.length < 14 && Math.random() < dt * 2) { const c = person(G, { mangaLonga: true }, q.x + rand(-12, 12), q.z + 10, this.g); c.root.position.y = 0.02; this.people.push({ c, area: { x: q.x, z: q.z, w: 6, d: 2.5 }, path: [{ x: q.x + rand(-5, 5), z: q.z + rand(-1, 2) }], wait: 0, y: 0.02 }); }
      if (!on && this.people.length) { for (const p of this.people) p.c.dispose(); this.people = []; }
    }
    for (const p of this.people) {
      if (p.wait > 0) { p.wait -= ws; p.c.stop(ws); if (Math.random() < dt * 0.3) p.c.play(pick(['point', 'kick', 'jump']), 0.5); }
      else if (walk(p, ws, 1.6)) { p.wait = rand(1, 4); p.path = [{ x: p.area.x + rand(-p.area.w, p.area.w), z: p.area.z + rand(-p.area.d, p.area.d) }]; }
      p.c.root.position.y = p.y; p.c.update(sp ? dt : 0);
    }
  }
}
