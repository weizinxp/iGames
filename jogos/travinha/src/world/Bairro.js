// Peças com cara de bairro brasileiro: casas de laje, poste de concreto com fiação, orelhão,
// meio-fio pintado, lombada, bueiro, vira-lata, moto de entrega, pipas, carrinho de pipoca,
// bananeira e ipê amarelo. Tudo low poly; as peças paradas são juntadas pelo mergeStatic.
import * as THREE from 'three';
import { box, cyl, ico, mat, mk, boxGeo, canvasTex, scaleUV, NIGHT } from './Builders.js';

// materiais com textura compartilhados (flatShading para poderem ser juntados)
let TEX = null;
function tex() {
  if (TEX) return TEX;
  const tm = (t) => new THREE.MeshLambertMaterial({ map: t, flatShading: true });
  const brick = canvasTex(128, 128, (x, w, h) => {
    x.fillStyle = '#d9cfc0'; x.fillRect(0, 0, w, h);
    const cols = ['#b5552f', '#a84b28', '#c0603a', '#9e4524', '#b85a33'];
    for (let r = 0; r < 12; r++) for (let c = -1; c < 7; c++) { x.fillStyle = cols[(r * 3 + c * 7 + 20) % 5]; x.fillRect(c * 21 + (r % 2) * 10 + 1, r * 10.67 + 1, 19, 8.6); }
  }, true);
  const gate = canvasTex(64, 64, (x, w, h) => { x.fillStyle = '#8a9298'; x.fillRect(0, 0, w, h); x.fillStyle = '#6c757d'; for (let i = 0; i < 8; i++) x.fillRect(0, i * 8, w, 3); });
  const grafites = ['VÁRZEA', 'TRAVINHA', 'TRAVINHA', 'QUEBRADA'].map((word, k) => canvasTex(256, 64, (x, w, h) => {
    x.fillStyle = '#ece6da'; x.fillRect(0, 0, w, h);
    const cs = ['#e74c3c', '#8e44ad', '#16a085', '#f39c12', '#2980b9', '#e84393'];
    for (let i = 0; i < 10; i++) { x.fillStyle = cs[(i + k) % 6]; x.beginPath(); x.ellipse(14 + i * 26, 32 + Math.sin(i * 1.7 + k) * 12, 20, 15, i, 0, Math.PI * 2); x.fill(); }
    x.font = 'bold 34px system-ui, sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle';
    x.lineWidth = 6; x.strokeStyle = '#fff'; x.strokeText(word, w / 2, h / 2 + 2); x.fillStyle = '#111'; x.fillText(word, w / 2, h / 2 + 2);
  }));
  const bump = canvasTex(128, 32, (x, w, h) => { for (let i = 0; i < 8; i++) { x.fillStyle = i % 2 ? '#1b1b1b' : '#f4c430'; x.fillRect(i * w / 8, 0, w / 8, h); } });
  const grate = canvasTex(64, 32, (x, w, h) => { x.fillStyle = '#2a2a2a'; x.fillRect(0, 0, w, h); x.fillStyle = '#5a5a5a'; for (let i = 0; i < 8; i++) x.fillRect(4 + i * 7.5, 4, 4, h - 8); });
  const pop = canvasTex(64, 64, (x, w, h) => { for (let i = 0; i < 8; i++) { x.fillStyle = i % 2 ? '#ffffff' : '#e74c3c'; x.fillRect(i * 8, 0, 8, h); } });
  TEX = { brick: tm(brick), gate: tm(gate), grafite: grafites.map(tm), bump: tm(bump), grate: tm(grate), pop: tm(pop) };
  return TEX;
}
function texBox(w, h, d, material, x, y, z, uvx = 1, uvy = 1, cast = true) {
  const g = new THREE.BoxGeometry(w, h, d);
  if (uvx !== 1 || uvy !== 1) scaleUV(g, uvx, uvy);
  const m = mk(g, material, cast, true); m.position.set(x, y, z); return m;
}
// caixa só com uma face texturizada: monta a face como plano fino colado na frente
function face(w, h, material, x, y, z) {
  const m = mk(new THREE.PlaneGeometry(w, h), material, false, true); m.position.set(x, y, z); return m;
}

const PASTEL = ['#f6d7a7', '#a9d6e5', '#f5b7b1', '#d5e8c6', '#f9e79f', '#e8daef', '#fadbd8', '#d6eaf8', '#fdebd0', '#e5e8e8'];
const pickR = (rng, a) => a[Math.floor(rng() * a.length)];

// Casa de bairro: térreo pintado, laje, às vezes um andar de tijolo, caixa d'água azul,
// portão de garagem, muro (às vezes grafitado), antena e varal
export function makeCasaBR(rng = Math.random) {
  const T = tex();
  const g = new THREE.Group();
  const w = +(3.8 + rng() * 1.4).toFixed(1), d = +(3.2 + rng() * 0.9).toFixed(1), h = 2.1 + rng() * 0.3;
  const cor = pickR(rng, PASTEL);
  g.add(box(w, h, d, cor, 0, h / 2, 0));
  g.add(box(w + 0.1, 0.16, d + 0.1, '#cfc6b5', 0, 0.08, 0));
  g.add(box(w + 0.16, 0.2, d + 0.16, '#9b9a96', 0, h + 0.1, 0)); // laje
  const topY = h + 0.2;
  const andar2 = rng() < 0.5;
  let tankX = w * 0.22, tankY = topY, tankZ = -d * 0.15;
  if (andar2) {
    const uw = w * 0.58, ud = d * 0.72, uh = 1.7, ux = -w * 0.18, uz = -d * 0.12;
    g.add(texBox(uw, uh, ud, T.brick, ux, topY + uh / 2, uz, uw / 2.2, uh / 1.5));
    const win = mk(boxGeo(0.6, 0.5, 0.06), NIGHT.window, false); win.position.set(ux, topY + 0.95, uz + ud / 2 + 0.02); g.add(win);
    g.add(box(uw + 0.12, 0.12, ud + 0.12, '#9b9a96', ux, topY + uh + 0.06, uz));
    tankX = ux; tankY = topY + uh + 0.12; tankZ = uz;
    // escada do lado de fora
    for (let i = 0; i < 6; i++) g.add(box(0.5, 0.06, 0.28, '#9b9a96', w / 2 - 0.3, 0.3 + i * 0.32, -d / 2 + 0.3 + i * 0.25, false));
  }
  // caixa d'água azul
  g.add(cyl(0.5, 0.42, 0.7, 10, '#2f6fd6', tankX, tankY + 0.35, tankZ));
  g.add(cyl(0.53, 0.53, 0.08, 10, '#2a5fb8', tankX, tankY + 0.73, tankZ));
  if (rng() < 0.6) { g.add(cyl(0.02, 0.02, 1.2, 4, '#9a9a9a', w * 0.38, topY + 0.6, -d * 0.35)); g.add(box(0.6, 0.03, 0.03, '#9a9a9a', w * 0.38, topY + 1.0, -d * 0.35, false)); }
  // varal na laje
  if (!andar2 || rng() < 0.4) if (rng() < 0.45) {
    const vx = andar2 ? w * 0.28 : -w * 0.15, vz = d * 0.25;
    g.add(cyl(0.025, 0.025, 0.85, 4, '#8a8a8a', vx - 0.6, topY + 0.42, vz)); g.add(cyl(0.025, 0.025, 0.85, 4, '#8a8a8a', vx + 0.6, topY + 0.42, vz));
    g.add(box(1.2, 0.015, 0.015, '#dddddd', vx, topY + 0.83, vz, false));
    const roupa = ['#e74c3c', '#f1c40f', '#3498db', '#ffffff', '#2ecc71', '#e84393'];
    for (let i = 0; i < 4; i++) g.add(box(0.2, 0.26, 0.02, pickR(rng, roupa), vx - 0.42 + i * 0.28, topY + 0.68, vz));
  }
  // frente: porta, janela, portão
  const fz = d / 2 + 0.02;
  g.add(box(0.6, 1.2, 0.06, pickR(rng, ['#7a4e2d', '#5d3a1f', '#2e4053', '#7b241c']), -w * 0.32, 0.6, fz));
  const win = mk(boxGeo(0.8, 0.6, 0.06), NIGHT.window, false); win.position.set(-w * 0.06, 1.3, fz); g.add(win);
  g.add(box(0.9, 0.07, 0.1, '#ffffff', -w * 0.06, 0.97, fz + 0.03, false));
  const garagem = rng() < 0.65;
  if (garagem) {
    g.add(box(1.5, 1.5, 0.06, '#7d858b', w * 0.26, 0.75, fz));
    g.add(face(1.46, 1.46, T.gate, w * 0.26, 0.75, fz + 0.035));
  } else {
    const w2 = mk(boxGeo(0.8, 0.6, 0.06), NIGHT.window, false); w2.position.set(w * 0.26, 1.3, fz); g.add(w2);
  }
  // fundos e lateral também têm janela, porta e quintal (a câmera costuma ver esse lado)
  const bz = -d / 2 - 0.02;
  for (const wx of [-w * 0.25, w * 0.22]) { const bw = mk(boxGeo(0.7, 0.55, 0.06), NIGHT.window, false); bw.position.set(wx, 1.3, bz); g.add(bw); g.add(box(0.8, 0.06, 0.1, '#ffffff', wx, 0.99, bz - 0.03, false)); }
  g.add(box(0.55, 1.1, 0.06, '#6e4a2e', 0, 0.55, bz));
  const sw = mk(boxGeo(0.06, 0.55, 0.7), NIGHT.window, false); sw.position.set(-w / 2 - 0.02, 1.3, 0); g.add(sw);
  if (rng() < 0.55) {
    // varal no quintal
    const vz = -d / 2 - 1.3;
    g.add(cyl(0.025, 0.025, 1.3, 4, '#8a8a8a', -0.8, 0.65, vz)); g.add(cyl(0.025, 0.025, 1.3, 4, '#8a8a8a', 0.8, 0.65, vz));
    g.add(box(1.6, 0.015, 0.015, '#dddddd', 0, 1.28, vz, false));
    const roupa = ['#e74c3c', '#f1c40f', '#3498db', '#ffffff', '#2ecc71', '#e84393', '#2c3e50'];
    for (let i = 0; i < 5; i++) g.add(box(0.22, 0.3 + (i % 2) * 0.1, 0.02, pickR(rng, roupa), -0.6 + i * 0.3, 1.1 - (i % 2) * 0.05, vz));
  }
  if (rng() < 0.3) g.add(box(0.5, 0.6, 0.5, '#2f6fd6', w / 2 - 0.4, 0.3, -d / 2 - 0.4)); // tambor/caixa no quintal
  if (rng() < 0.4) {
    // muro do quintal, às vezes grafitado do lado de fora
    const mz = -d / 2 - 2.3;
    g.add(box(w, 0.9, 0.14, '#e8e1d3', 0, 0.45, mz));
    if (rng() < 0.6) { const f = face(w - 0.2, 0.75, T.grafite[Math.floor(rng() * T.grafite.length)], 0, 0.45, mz - 0.075); f.rotation.y = Math.PI; g.add(f); }
  }
  // muro baixo na frente (com portãozinho), às vezes grafitado
  if (rng() < 0.7) {
    const mz = d / 2 + 0.9, mw = garagem ? w * 0.5 : w * 0.85, mx = garagem ? -w * 0.25 : 0;
    g.add(box(mw, 0.85, 0.14, '#e8e1d3', mx, 0.43, mz));
    g.add(box(mw + 0.04, 0.06, 0.18, '#cfc6b5', mx, 0.88, mz, false));
    if (rng() < 0.35) g.add(face(mw - 0.1, 0.7, T.grafite[Math.floor(rng() * T.grafite.length)], mx, 0.43, mz + 0.075));
  }
  return g;
}

// Poste de concreto com braço de luz; devolve também o ponto onde passam os fios
export function makePosteConcreto() {
  const g = new THREE.Group();
  g.add(box(0.2, 5, 0.2, '#b3b0a8', 0, 2.5, 0));
  g.add(box(1.2, 0.1, 0.1, '#8f8c85', 0, 4.75, 0)); // cruzeta (atravessada em relação aos fios)
  g.add(box(0.8, 0.07, 0.07, '#8f8c85', 0, 4.4, 0));
  if (Math.random() < 0.35) g.add(box(0.45, 0.42, 0.38, '#7b8288', 0.22, 3.8, 0)); // transformador
  g.add(box(0.9, 0.06, 0.08, '#46505a', 0.45, 3.2, 0));
  const b = mk(boxGeo(0.26, 0.1, 0.2), NIGHT.bulb, false); b.position.set(0.85, 3.14, 0); g.add(b);
  return g;
}
// fio caído entre dois pontos (em coordenadas do mundo)
export function makeFio(a, b, sag = 0.5) {
  const mid = a.clone().lerp(b, 0.5); mid.y -= sag;
  const curve = new THREE.QuadraticBezierCurve3(a, mid, b);
  return mk(new THREE.TubeGeometry(curve, 10, 0.02, 3, false), mat('#1c1c1c'), false, false);
}
// Orelhão: poste azul com duas conchas verde-água abertas para lados opostos,
// telefone preto dentro e o detalhe amarelo na lateral
export function makeOrelhao() {
  const g = new THREE.Group();
  g.add(cyl(0.045, 0.05, 2.15, 6, '#1f3a93', 0, 1.07, 0));
  // concha com abertura centrada em +x (casca dos dois lados visível)
  const shellGeo = new THREE.SphereGeometry(0.42, 14, 10, Math.PI * 1.3, Math.PI * 1.4, 0, Math.PI * 0.82);
  const shellMat = mat('#45c8ad', { side: THREE.DoubleSide });
  const concha = (y, ang, dx) => {
    const c = new THREE.Group(); c.position.set(dx, y, 0); c.rotation.y = ang;
    const s = mk(shellGeo, shellMat); s.scale.set(0.95, 1.18, 1); c.add(s);
    // telefone no fundo da concha
    c.add(box(0.05, 0.3, 0.2, '#151515', -0.34, -0.02, 0));
    c.add(box(0.012, 0.09, 0.12, '#9fb4c4', -0.31, 0.06, 0, false)); // visor e teclado
    c.add(box(0.012, 0.08, 0.12, '#d9d9d9', -0.31, -0.06, 0, false));
    c.add(box(0.06, 0.2, 0.05, '#222222', -0.3, 0.0, 0.13)); // fone
    // detalhe amarelo na lateral
    const y1 = ico(0.11, '#f2c230', 1); y1.scale.set(0.35, 1.25, 0.9); y1.position.set(-0.05, 0.12, -0.41); c.add(y1);
    g.add(c);
  };
  // cada concha presa ao poste pelas costas, abrindo para fora (levemente virada para a frente)
  concha(1.62, Math.PI + 0.75, -0.36);
  concha(1.28, -0.75, 0.36);
  return g;
}
export function makeLombada(len) {
  const T = tex();
  const g = new THREE.Group();
  const m = mk(new THREE.CylinderGeometry(0.5, 0.5, len, 12, 1), T.bump, false, true);
  m.rotation.x = Math.PI / 2; m.scale.set(1, 1, 0.24); g.add(m);
  return g;
}
export function makeBueiro() {
  const T = tex();
  const g = new THREE.Group();
  g.add(box(1.0, 0.04, 0.45, '#4a4a4a', 0, 0.02, 0, false));
  const f = face(0.94, 0.4, T.grate, 0, 0.045, 0); f.rotation.x = -Math.PI / 2; g.add(f);
  return g;
}
export function makePipoca() {
  const T = tex();
  const g = new THREE.Group();
  g.add(texBox(1.1, 0.7, 0.6, T.pop, 0, 0.6, 0));
  g.add(box(0.9, 0.6, 0.5, '#fdf5d0', 0, 1.25, 0));
  g.add(box(1.2, 0.1, 0.7, '#e74c3c', 0, 1.6, 0));
  for (const s of [-1, 1]) { const wl = cyl(0.22, 0.22, 0.06, 10, '#333333', s * 0.45, 0.22, 0.33); wl.rotation.x = Math.PI / 2; g.add(wl); }
  for (let i = 0; i < 12; i++) g.add(box(0.06, 0.06, 0.06, '#fff8dc', -0.33 + (i % 4) * 0.22, 1.05 + Math.floor(i / 4) * 0.1, -0.1 + (i % 3) * 0.1, false));
  g.add(cyl(0.03, 0.03, 1.3, 5, '#cccccc', -0.5, 1.6, -0.25));
  const guarda = mk(new THREE.ConeGeometry(0.75, 0.35, 8), mat('#f1c40f')); guarda.position.set(-0.5, 2.3, -0.25); g.add(guarda);
  return g;
}
// vira-lata: corpo, patas, cabeça e rabo (as patas e o rabo mexem)
export function makeViraLata(rng = Math.random) {
  const cores = [['#c68642', '#8a5525'], ['#3b2a1e', '#1f1510'], ['#e6d3b3', '#b89b72'], ['#7a5a3a', '#4e3824'], ['#f2f2f2', '#c9c9c9']];
  const [c, c2] = cores[Math.floor(rng() * cores.length)];
  const g = new THREE.Group();
  const body = new THREE.Group(); g.add(body);
  body.add(box(0.5, 0.22, 0.2, c, 0, 0.34, 0));
  body.add(box(0.2, 0.19, 0.19, c, 0.31, 0.47, 0));
  body.add(box(0.11, 0.08, 0.12, c2, 0.45, 0.43, 0));
  body.add(box(0.05, 0.09, 0.05, c2, 0.28, 0.6, 0.06)); body.add(box(0.05, 0.09, 0.05, c2, 0.28, 0.6, -0.06));
  if (rng() < 0.5) body.add(box(0.16, 0.11, 0.21, c2, -0.05, 0.4, 0, false)); // mancha
  const legs = [];
  for (const [x, z] of [[-0.18, -0.07], [-0.18, 0.07], [0.18, -0.07], [0.18, 0.07]]) {
    const l = new THREE.Group(); l.position.set(x, 0.25, z); l.add(box(0.06, 0.25, 0.06, c, 0, -0.12, 0)); body.add(l); legs.push(l);
  }
  const tail = new THREE.Group(); tail.position.set(-0.25, 0.42, 0); tail.add(box(0.2, 0.045, 0.045, c, -0.09, 0, 0)); tail.rotation.z = 0.7; body.add(tail);
  g.userData = { legs, tail, body };
  return g;
}
// moto de entrega (frente para +x), com baú
export function makeMoto() {
  const g = new THREE.Group();
  for (const s of [-1, 1]) { const wl = cyl(0.24, 0.24, 0.08, 10, '#222222', s * 0.52, 0.24, 0); wl.rotation.x = Math.PI / 2; g.add(wl); }
  g.add(box(0.95, 0.22, 0.2, '#c0392b', 0, 0.48, 0));
  g.add(box(0.42, 0.1, 0.24, '#222222', -0.1, 0.64, 0));
  g.add(box(0.06, 0.38, 0.46, '#555555', 0.47, 0.8, 0));
  const farol = mk(boxGeo(0.06, 0.1, 0.14), NIGHT.headlight, false); farol.position.set(0.52, 0.66, 0); g.add(farol);
  g.add(box(0.48, 0.42, 0.46, pickR(Math.random, ['#e74c3c', '#f39c12', '#27ae60', '#c0392b']), -0.44, 0.92, 0)); // baú
  return g;
}
export function makePipa(c1, c2) {
  const g = new THREE.Group();
  const s1 = new THREE.Shape(); s1.moveTo(0, 0.55); s1.lineTo(0.4, 0); s1.lineTo(0, -0.65); s1.lineTo(-0.4, 0); s1.closePath();
  g.add(mk(new THREE.ShapeGeometry(s1), new THREE.MeshLambertMaterial({ color: c1, side: THREE.DoubleSide, flatShading: true }), true, false));
  const s2 = new THREE.Shape(); s2.moveTo(0, 0.55); s2.lineTo(0.4, 0); s2.lineTo(0, 0); s2.closePath();
  const t = mk(new THREE.ShapeGeometry(s2), new THREE.MeshLambertMaterial({ color: c2, side: THREE.DoubleSide, flatShading: true }), false, false); t.position.z = 0.005; g.add(t);
  for (let i = 0; i < 6; i++) g.add(box(0.07, 0.07, 0.01, i % 2 ? c1 : c2, Math.sin(i * 0.8) * 0.06, -0.78 - i * 0.17, 0, false));
  return g;
}
export function makeBananeira(rng = Math.random, s = 1) {
  const g = new THREE.Group();
  g.add(cyl(0.11, 0.17, 2.0, 7, '#7d8f3c', 0, 1.0, 0));
  const n = 6 + Math.floor(rng() * 3);
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2 + rng() * 0.4;
    const leaf = new THREE.Group(); leaf.position.y = 1.95; leaf.rotation.y = a;
    const l = box(0.42, 0.04, 1.4, i % 2 ? '#5fa83a' : '#4f9a32', 0, 0.18, 0.7); l.rotation.x = -0.35 - rng() * 0.25; leaf.add(l); g.add(leaf);
  }
  if (rng() < 0.6) g.add(box(0.18, 0.28, 0.18, '#d4c13a', 0.18, 1.6, 0.08));
  g.scale.setScalar(s);
  return g;
}
export function makeIpe(rng = Math.random, s = 1) {
  const g = new THREE.Group();
  g.add(cyl(0.11, 0.18, 2.1, 6, '#6b4a2f', 0, 1.05, 0));
  const flor = rng() < 0.75 ? '#f4c430' : '#e78fb3'; // ipê amarelo (às vezes rosa)
  for (const [x, y, z, r] of [[0, 2.8, 0, 1.0], [0.65, 2.5, 0.2, 0.7], [-0.55, 2.6, -0.2, 0.75], [0.1, 3.35, -0.25, 0.65]]) { const c = ico(r, flor, 0); c.position.set(x, y, z); g.add(c); }
  for (let i = 0; i < 10; i++) g.add(box(0.12, 0.02, 0.12, flor, Math.cos(i * 2.1) * (0.6 + rng()), 0.02, Math.sin(i * 1.3) * (0.6 + rng()), false));
  g.scale.setScalar(s);
  return g;
}
