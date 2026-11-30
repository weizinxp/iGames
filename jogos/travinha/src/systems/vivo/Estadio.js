// Estádio Oficial da cidade (área nova ao norte): oval com cobertura branca, esplanada com lazer, lojas,
// sala de troféus e museu. Só recebe jogos oficiais das divisões; o seu time joga lá na Série Regional e na Elite.
// Também monta a aba "Campeonato" (divisões, tabela, copa e o estádio).
import * as THREE from 'three';
import { BIG_TEAMS, SKINS, HAIRS, CASUAL } from '../../config.js';
import { rand, randInt, pick, clamp, fmtMoney, pad2 } from '../../utils.js';
import { box, cyl, ico, mk, mat, canvasTex, makeLightTower, makeLampPost, makeTree, makePalm, makeBench, makeBin, makeFlowerBed, NIGHT } from '../../world/Builders.js';
import { Character, casualLook } from '../../world/Character.js';
import { person, walk, news } from './util.js';
import { DIVISIONS } from '../ClubTeam.js';

const CX = 6, CZ = -84, RX = 15, RZ = 9.5; // campo (meio) e raios do gramado
const TIER = 2.0, TIERS = 4;
const ESP = { x0: -26, x1: 38, z0: -108, z1: -56 };
const FASES = [
  { name: 'Estrutura e arquibancadas', cost: 250000, desc: 'O estádio oval com gramado, arquibancadas e cobertura branca.' },
  { name: 'Esplanada e lojas', cost: 180000, desc: 'Área de lazer, food trucks, loja de camisas, loja de bolas e bilheterias.' },
  { name: 'Museu e sala de troféus', cost: 220000, desc: 'Museu do futebol, sala de troféus, telão e anel de LED.' },
];

function ringShape(ax, az, bx, bz) {
  const s = new THREE.Shape(); s.absellipse(0, 0, bx, bz, 0, Math.PI * 2, false, 0);
  const h = new THREE.Path(); h.absellipse(0, 0, ax, az, 0, Math.PI * 2, true, 0); s.holes.push(h);
  return s;
}

export class Estadio {
  constructor(game) {
    this.game = game; this.key = 'estadio';
    this.g = null; this.match = null; this.fans = []; this.walkers = [];
    game.on('hour', (h) => this.onHour(h));
  }
  get st() { const v = this.game.state.vivo; return ((v.estadios ||= {})[this.game.state.city] ||= { fase: 0 }); }
  hostsOurs() { const t = this.game.state.team; return this.st.fase >= 1 && t && t.division <= 2; }

  // ---------- desenho ----------
  build() {
    const G = this.game, S = this.st;
    if (this.g) this.g.removeFromParent();
    for (const f of this.fans) f.c.dispose(); this.fans = [];
    const g = new THREE.Group(); this.g = g; G.world.scene.add(g);
    // avenida que sobe da rua lateral até o estádio
    g.add(box(5, 0.06, 60, '#5b6169', 42, 0.031, -78, false));
    for (let z = -50; z > -106; z -= 4) g.add(box(0.14, 0.07, 1.6, '#f1e6b8', 42, 0.04, z, false));
    for (let z = -54; z > -106; z -= 12) { const lp = makeLampPost(); lp.position.set(39.2, 0, z); g.add(lp); }
    if (S.fase < 1) {
      const sign = new THREE.Group();
      for (const sx of [-1.3, 1.3]) sign.add(box(0.1, 2, 0.1, '#8a5a32', sx, 1, 0));
      const t = canvasTex(512, 220, (x, w, h) => { x.fillStyle = '#f5f0e1'; x.fillRect(0, 0, w, h); x.fillStyle = '#2c3e50'; x.textAlign = 'center'; x.font = 'bold 42px system-ui'; x.fillText('TERRENO DO', w / 2, 70); x.fillText('ESTÁDIO OFICIAL', w / 2, 122); x.font = '28px system-ui'; x.fillText('Clique no terreno para construir', w / 2, 180); });
      const b = mk(new THREE.BoxGeometry(3, 1.3, 0.06), [mat('#ddd'), mat('#ddd'), mat('#ddd'), mat('#ddd'), new THREE.MeshBasicMaterial({ map: t }), mat('#ddd')], false, false);
      b.position.y = 2; sign.add(b); sign.position.set(36, 0, -60); sign.rotation.y = Math.PI / 2; g.add(sign);
      const piso = mk(new THREE.PlaneGeometry(ESP.x1 - ESP.x0, ESP.z1 - ESP.z0), mat('#9ccc65'), false, true); piso.rotation.x = -Math.PI / 2; piso.position.set((ESP.x0 + ESP.x1) / 2, 0.012, (ESP.z0 + ESP.z1) / 2); g.add(piso);
      return;
    }
    // esplanada (piso claro) e gramado
    const pave = canvasTex(256, 256, (x, w, h) => {
      x.fillStyle = '#d6cfbf'; x.fillRect(0, 0, w, h);
      for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) { x.fillStyle = (i + j) % 2 ? '#dcd5c6' : '#cfc7b6'; x.fillRect(i * 64 + 2, j * 64 + 2, 60, 60); }
      x.fillStyle = '#c4bba8'; for (let k = 0; k < 40; k++) x.fillRect(Math.random() * w, Math.random() * h, 3, 3);
    }, true);
    pave.repeat.set((ESP.x1 - ESP.x0) / 4, (ESP.z1 - ESP.z0) / 4);
    const piso = mk(new THREE.PlaneGeometry(ESP.x1 - ESP.x0, ESP.z1 - ESP.z0), new THREE.MeshLambertMaterial({ map: pave }), false, true); piso.rotation.x = -Math.PI / 2; piso.position.set((ESP.x0 + ESP.x1) / 2, 0.014, (ESP.z0 + ESP.z1) / 2); g.add(piso);
    // meio-fio em volta da esplanada
    for (const [w, d, x, z] of [[ESP.x1 - ESP.x0, 0.3, (ESP.x0 + ESP.x1) / 2, ESP.z0], [ESP.x1 - ESP.x0, 0.3, (ESP.x0 + ESP.x1) / 2, ESP.z1], [0.3, ESP.z1 - ESP.z0, ESP.x0, (ESP.z0 + ESP.z1) / 2], [0.3, ESP.z1 - ESP.z0, ESP.x1, (ESP.z0 + ESP.z1) / 2]]) g.add(box(w, 0.12, d, '#b8b2a5', x, 0.06, z, false));
    const turf = canvasTex(512, 330, (x, w, h) => {
      for (let i = 0; i < 12; i++) { x.fillStyle = i % 2 ? '#3f9b49' : '#47a852'; x.fillRect((i * w) / 12, 0, w / 12 + 1, h); }
      x.strokeStyle = '#fff'; x.lineWidth = 4; x.strokeRect(20, 16, w - 40, h - 32); x.beginPath(); x.moveTo(w / 2, 16); x.lineTo(w / 2, h - 16); x.stroke();
      x.beginPath(); x.arc(w / 2, h / 2, 42, 0, Math.PI * 2); x.stroke(); x.strokeRect(20, h / 2 - 80, 70, 160); x.strokeRect(w - 90, h / 2 - 80, 70, 160);
    });
    const field = mk(new THREE.PlaneGeometry(RX * 2 - 2, RZ * 2 - 2), new THREE.MeshLambertMaterial({ map: turf }), false, true); field.rotation.x = -Math.PI / 2; field.position.set(CX, 0.03, CZ); g.add(field);
    const pista = mk(new THREE.ShapeGeometry(ringShape(RX - 1, RZ - 1, RX + 0.6, RZ + 0.6), 48), mat('#2e7d32'), false, true); pista.rotation.x = -Math.PI / 2; pista.position.set(CX, 0.025, CZ); g.add(pista);
    for (const s of [-1, 1]) { const gl = new THREE.Group(); gl.add(box(0.08, 1.2, 0.08, '#fff', 0, 0.6, -1.3)); gl.add(box(0.08, 1.2, 0.08, '#fff', 0, 0.6, 1.3)); gl.add(box(0.08, 0.08, 2.66, '#fff', 0, 1.2, 0)); gl.position.set(CX + s * (RX - 1.4), 0.03, CZ); g.add(gl); }
    // arquibancada oval em degraus (anéis)
    const cols = ['#2f6fb5', '#f4d03f', '#2f6fb5', '#e9ecef'];
    this.seats = [];
    for (let k = 0; k < TIERS; k++) {
      const a = RX + 0.6 + k * TIER, b = RZ + 0.6 + k * TIER, h = 0.7 * (k + 1);
      const geo = new THREE.ExtrudeGeometry(ringShape(a, b, a + TIER, b + TIER), { depth: h, bevelEnabled: false, curveSegments: 48 });
      const m = mk(geo, mat(cols[k]), true, true); m.rotation.x = -Math.PI / 2; m.position.set(CX, 0, CZ); g.add(m);
      const n = Math.round((Math.PI * (a + b + TIER)) / 0.75);
      for (const r of [0.28, 0.72]) for (let i = 0; i < n; i++) { const t = ((i + r) / n) * Math.PI * 2; this.seats.push({ x: CX + Math.cos(t) * (a + TIER * r), z: CZ + Math.sin(t) * (b + TIER * r), y: h, h: Math.atan2(-Math.cos(t), -Math.sin(t)) + Math.PI, side: Math.cos(t) < 0 ? 0 : 1 }); }
    }
    // muro externo com pilares e a cobertura branca em anel
    const OA = RX + 0.6 + TIERS * TIER, OB = RZ + 0.6 + TIERS * TIER;
    const wall = new THREE.ExtrudeGeometry(ringShape(OA, OB, OA + 0.5, OB + 0.5), { depth: 4.2, bevelEnabled: false, curveSegments: 48 });
    const wm = mk(wall, mat('#cfd3d6'), true, true); wm.rotation.x = -Math.PI / 2; wm.position.set(CX, 0, CZ); g.add(wm);
    const roofMat = new THREE.MeshLambertMaterial({ color: '#f7f7f7', side: THREE.DoubleSide });
    const roof = new THREE.ExtrudeGeometry(ringShape(RX + 4.2, RZ + 4.2, OA + 1.6, OB + 1.6), { depth: 0.25, bevelEnabled: false, curveSegments: 64 });
    const rm = mk(roof, roofMat, true, false); rm.rotation.x = -Math.PI / 2; rm.position.set(CX, 4.6, CZ); g.add(rm);
    for (let i = 0; i < 56; i++) { const t = (i / 56) * Math.PI * 2; const p = box(0.12, 0.35, 0.12, '#bfc5c9', CX + Math.cos(t) * (OA + 0.9), 4.75, CZ + Math.sin(t) * (OB + 0.9), false); g.add(p); }
    for (let i = 0; i < 28; i++) { const t = (i / 28) * Math.PI * 2; g.add(box(0.35, 4.6, 0.35, '#e1e4e6', CX + Math.cos(t) * (OA + 0.7), 2.3, CZ + Math.sin(t) * (OB + 0.7))); }
    const cc = G.state.club.colors;
    for (const [y, c] of [[3.2, cc[0]], [3.62, cc[1] || '#fff']]) {
      const band = new THREE.ExtrudeGeometry(ringShape(OA + 0.48, OB + 0.48, OA + 0.58, OB + 0.58), { depth: 0.34, bevelEnabled: false, curveSegments: 48 });
      const bm = mk(band, mat(c), false, false); bm.rotation.x = -Math.PI / 2; bm.position.set(CX, y, CZ); g.add(bm);
    }
    // janelinhas escuras da fachada (acendem à noite)
    for (let i = 0; i < 56; i++) { if (i % 2) continue; const t = ((i + 0.5) / 56) * Math.PI * 2; const w = mk(new THREE.BoxGeometry(0.9, 0.5, 0.06), NIGHT.window, false); w.position.set(CX + Math.cos(t) * (OA + 0.56), 2.2, CZ + Math.sin(t) * (OB + 0.56)); w.rotation.y = Math.atan2(Math.cos(t) * OB, Math.sin(t) * OA); g.add(w); }
    // portões A-D com placa
    ['A', 'B', 'C', 'D'].forEach((L, i) => {
      const t = [Math.PI / 2, Math.PI, 0, -Math.PI / 2][i];
      const pg = new THREE.Group();
      for (const sx of [-1.6, 1.6]) pg.add(box(0.55, 3.6, 0.55, cc[0], sx, 1.8, 0));
      pg.add(box(3.9, 0.7, 0.6, '#2c3e50', 0, 3.75, 0));
      const tx = canvasTex(256, 64, (x, w, h) => { x.fillStyle = '#2c3e50'; x.fillRect(0, 0, w, h); x.fillStyle = '#f4d03f'; x.font = 'bold 40px system-ui'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText('PORTÃO ' + L, w / 2, h / 2 + 2); });
      const pl = mk(new THREE.PlaneGeometry(3.6, 0.6), new THREE.MeshBasicMaterial({ map: tx }), false, false); pl.position.set(0, 3.75, 0.31); pg.add(pl);
      pg.add(box(2.6, 2.4, 0.08, '#3d4650', 0, 1.2, -0.1)); // grade
      for (let k = -5; k <= 5; k++) pg.add(box(0.05, 2.4, 0.05, '#8a949c', k * 0.24, 1.2, 0, false));
      for (const sx of [-2.6, 2.6]) { const fb = makeFlowerBed(Math.random, 1.1, 0.8); fb.position.set(sx, 0, 0.6); pg.add(fb); }
      pg.position.set(CX + Math.cos(t) * (OA + 0.75), 0, CZ + Math.sin(t) * (OB + 0.75)); pg.rotation.y = Math.atan2(Math.cos(t), Math.sin(t)); g.add(pg);
    });
    // bandeiras na cobertura
    for (let i = 0; i < 16; i++) {
      const t = (i / 16) * Math.PI * 2 + 0.1, fx = CX + Math.cos(t) * (OA + 1.4), fz = CZ + Math.sin(t) * (OB + 1.4);
      g.add(box(0.06, 1.6, 0.06, '#d0d4d8', fx, 5.6, fz, false));
      const fl = box(0.9, 0.55, 0.03, cc[i % 2] || '#fff', fx + 0.47, 6.1, fz, false); g.add(fl);
    }
    // postes de luz, bancos e lixeiras em volta do estádio
    for (let i = 0; i < 12; i++) {
      const t = (i / 12) * Math.PI * 2 + Math.PI / 12, r = 3.6;
      const lx = CX + Math.cos(t) * (OA + r), lz = CZ + Math.sin(t) * (OB + r);
      if (lz > ESP.z1 - 1 || lz < ESP.z0 + 1) continue;
      const lp = makeLampPost(); lp.position.set(lx, 0, lz); lp.rotation.y = -t; g.add(lp);
      const bn = makeBench(1.8); bn.position.set(CX + Math.cos(t + 0.09) * (OA + r), 0, CZ + Math.sin(t + 0.09) * (OB + r)); bn.rotation.y = Math.atan2(-Math.cos(t), -Math.sin(t)) + Math.PI; g.add(bn);
      const bi = makeBin(); bi.position.set(CX + Math.cos(t - 0.06) * (OA + r), 0, CZ + Math.sin(t - 0.06) * (OB + r)); g.add(bi);
    }
    // árvores grandes nas bordas da esplanada, com canteiro redondo
    const arv = (x, z, palm = false) => {
      g.add(cyl(1.1, 1.15, 0.22, 12, '#9c968a', x, 0.11, z)); g.add(cyl(0.95, 0.95, 0.06, 12, '#5b4632', x, 0.23, z));
      const tr = palm ? makePalm(Math.random, rand(1.9, 2.3)) : makeTree(Math.random, rand(2.1, 2.7)); tr.position.set(x, 0.2, z); g.add(tr);
      G.world.swayers?.push(tr);
    };
    for (let z = -66; z >= -100; z -= 8.5) { if (z > -95) arv(-24, z); arv(36, z); }
    for (const x of [-12, 18]) { arv(x, -105); }
    // os cantos do oval ficam para as torres de refletores e o telão
    // refletores oficiais: 4 torres altas nos cantos + luz forte sobre o gramado à noite
    this.lights = [];
    for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
      const t = Math.atan2(sz * 0.62, sx * 0.79), tx = CX + Math.cos(t) * (OA + 2.4), tz = CZ + Math.sin(t) * (OB + 2.4);
      const tw = makeLightTower(); tw.scale.setScalar(2.6); tw.position.set(tx, 0, tz); tw.rotation.y = Math.atan2(CX - tx, CZ - tz); g.add(tw);
    }
    for (const [x, z] of [[-RX * 0.5, -RZ * 0.4], [RX * 0.5, -RZ * 0.4], [-RX * 0.5, RZ * 0.4], [RX * 0.5, RZ * 0.4]]) { const P = new THREE.PointLight('#f2f7ff', 0, 34, 1.0); P.position.set(CX + x, 13, CZ + z); g.add(P); this.lights.push(P); }
    // telão do placar
    const sbTex = { c: null };
    this.board = canvasTex(512, 200, (x, w, h) => { x.fillStyle = '#0d1117'; x.fillRect(0, 0, w, h); });
    const sb = mk(new THREE.BoxGeometry(6, 2.3, 0.2), [mat('#111'), mat('#111'), mat('#111'), mat('#111'), new THREE.MeshBasicMaterial({ map: this.board }), mat('#111')], true, false);
    sb.position.set(CX - OA + 2, 8.0, CZ - OB + 2); sb.rotation.y = Math.PI / 4; g.add(sb); this.sb = sb;
    for (const sx of [-2, 2]) g.add(box(0.2, 6.9, 0.2, '#555', CX - OA + 2 + sx * 0.7, 3.45, CZ - OB + 2 - sx * 0.7));
    // fase 2: esplanada com lojas, bilheterias e food trucks; fase 3: museu e sala de troféus
    const loja = (label, color, x, z, w = 4.2, d = 3, icon = '', kind = '') => {
      const b = new THREE.Group();
      b.add(box(w, 2.6, d, '#f4efe6', 0, 1.3, 0)); b.add(box(w + 0.05, 0.4, d + 0.05, color, 0, 0.2, 0));
      b.add(box(w + 0.2, 0.28, d + 0.2, '#e3ddd0', 0, 2.74, 0)); // platibanda
      // vitrines (acendem à noite) e porta de vidro
      for (const sx of [-1, 1]) { const v = mk(new THREE.BoxGeometry(w * 0.28, 1.15, 0.06), NIGHT.window, false); v.position.set(sx * w * 0.32, 1.25, d / 2 + 0.03); b.add(v); b.add(box(w * 0.3, 0.08, 0.1, '#6b5a48', sx * w * 0.32, 0.64, d / 2 + 0.05, false)); }
      b.add(box(0.95, 1.75, 0.06, '#5d4632', 0, 0.88, d / 2 + 0.03)); const pv = mk(new THREE.BoxGeometry(0.6, 1.2, 0.04), NIGHT.window, false); pv.position.set(0, 1.0, d / 2 + 0.07); b.add(pv);
      // toldo listrado
      const aw = canvasTex(128, 32, (x, W, H) => { for (let i = 0; i < 8; i++) { x.fillStyle = i % 2 ? '#ffffff' : color; x.fillRect((i * W) / 8, 0, W / 8 + 1, H); } });
      const tm = mk(new THREE.BoxGeometry(w * 0.96, 0.06, 0.95), new THREE.MeshLambertMaterial({ map: aw }), true, false); tm.position.set(0, 2.05, d / 2 + 0.42); tm.rotation.x = 0.32; b.add(tm);
      // placa luminosa em cima do telhado (frente e verso)
      const st = canvasTex(512, 128, (x, W, H) => {
        x.fillStyle = '#1f2a33'; x.fillRect(0, 0, W, H);
        const gr = x.createLinearGradient(0, 8, 0, H - 8); gr.addColorStop(0, color); gr.addColorStop(1, '#00000055'); x.fillStyle = color; x.fillRect(8, 8, W - 16, H - 16); x.fillStyle = gr; x.fillRect(8, 8, W - 16, H - 16);
        x.strokeStyle = '#ffffffaa'; x.lineWidth = 4; x.strokeRect(16, 16, W - 32, H - 32);
        x.textBaseline = 'middle'; x.textAlign = 'center'; x.fillStyle = '#fff'; x.shadowColor = '#000a'; x.shadowBlur = 6; x.shadowOffsetY = 3;
        const L = label.length > 13 ? 38 : 46; x.font = `bold ${L}px system-ui`;
        if (icon) { x.font = '54px system-ui'; x.fillText(icon, 62, H / 2 + 3); x.font = `bold ${L}px system-ui`; x.fillText(label, W / 2 + 36, H / 2 + 2); } else x.fillText(label, W / 2, H / 2 + 2);
      });
      const sm = new THREE.MeshBasicMaterial({ map: st }), ed = mat('#1f2a33');
      const sg = mk(new THREE.BoxGeometry(Math.min(w * 0.98, 4.6), 1.05, 0.14), [ed, ed, ed, ed, sm, sm], false, false); sg.position.set(0, 3.55, d * 0.1); b.add(sg);
      for (const sx of [-1, 1]) b.add(box(0.08, 0.7, 0.08, '#3b434b', sx * Math.min(w, 4.6) * 0.36, 3.0, d * 0.1, false));
      // vasos na entrada
      for (const sx of [-1, 1]) { b.add(box(0.45, 0.42, 0.45, '#7d6a58', sx * (w / 2 + 0.05), 0.21, d / 2 + 0.45)); const pl = ico(0.3, '#4f9a45'); pl.position.set(sx * (w / 2 + 0.05), 0.62, d / 2 + 0.45); b.add(pl); }
      // produtos do lado de fora
      if (kind === 'camisas') for (let i = 0; i < 4; i++) { b.add(box(0.05, 1.3, 0.05, '#555', -w / 2 - 0.55, 0.65, d / 2 - 0.2 - i * 0.7, false)); b.add(box(0.06, 0.55, 0.5, i % 2 ? (G.state.club.colors[1] || '#fff') : G.state.club.colors[0], -w / 2 - 0.55, 1.05, d / 2 - 0.2 - i * 0.7)); }
      if (kind === 'bolas') { b.add(box(1.0, 0.5, 0.7, '#8a6a4a', w / 2 + 0.7, 0.25, d / 2 - 0.2)); for (let i = 0; i < 6; i++) { const bl = ico(0.15, i % 2 ? '#ffffff' : '#222'); bl.position.set(w / 2 + 0.4 + (i % 3) * 0.3, 0.62, d / 2 - 0.35 + Math.floor(i / 3) * 0.3); b.add(bl); } }
      if (kind === 'trofeu') { b.add(box(0.8, 0.9, 0.8, '#e8e2d4', 0, 0.45, d / 2 + 1.6)); b.add(cyl(0.12, 0.25, 0.45, 8, '#d4af37', 0, 1.12, d / 2 + 1.6)); b.add(cyl(0.32, 0.12, 0.4, 8, '#d4af37', 0, 1.55, d / 2 + 1.6)); }
      b.position.set(x, 0, z); g.add(b);
    };
    if (S.fase >= 2) {
      loja('CAMISAS', this.game.state.club.colors[0], -18, -62, 4.2, 3, '👕', 'camisas'); loja('BOLAS', '#e67e22', -11, -62, 4.2, 3, '⚽', 'bolas'); loja('INGRESSOS', '#2f6fb5', 24, -62, 3, 2.4, '🎟️'); loja('INGRESSOS', '#2f6fb5', 30, -62, 3, 2.4, '🎟️');
      for (const [x, z, c] of [[-20, -70, '#e64b3c'], [-20, -76, '#27ae60'], [-20, -82, '#f39c12']]) { const ft = new THREE.Group(); ft.add(box(2.6, 1.6, 1.4, c, 0, 1.0, 0)); ft.add(box(2.7, 0.08, 1.8, '#fff', 0, 1.9, 0.3)); for (const sx of [-0.9, 0.9]) { const w = cyl(0.25, 0.25, 0.14, 8, '#222', sx, 0.25, 0.62); w.rotation.x = Math.PI / 2; ft.add(w); } ft.position.set(x, 0, z); ft.rotation.y = Math.PI / 2; g.add(ft); }
    }
    if (S.fase >= 3) {
      loja('MUSEU DO FUTEBOL', '#8e44ad', -22.8, -101.5, 5.6, 3.6, '🏛️'); loja('TROFÉUS', '#c9a14a', 26, -102, 5, 3.4, '🏆', 'trofeu');
      // anel de LED na cobertura
      const led = canvasTex(1024, 16, (x, w, h) => { for (let i = 0; i < 32; i++) { x.fillStyle = i % 2 ? '#2f6fb5' : '#f4d03f'; x.fillRect(i * 32, 0, 32, h); } }, true);
      led.repeat.set(4, 1); this.led = led; this.ledMat = new THREE.MeshBasicMaterial({ map: led, side: THREE.DoubleSide });
      const lr = new THREE.Mesh(new THREE.CylinderGeometry(1, 1, 0.3, 64, 1, true), this.ledMat); lr.scale.set(OA + 1.6, 1, OB + 1.6); lr.position.set(CX, 4.72, CZ); g.add(lr);
    }
    this.idleKey = ''; this.drawBoard('ESTÁDIO OFICIAL', '', '', 'SEM JOGOS', true);
  }
  idleBoard() {
    const G = this.game, t = G.state.team;
    if (this.last && G.time.now < this.last.until) { const k = 'fim' + this.last.s; if (k !== this.idleKey) { this.idleKey = k; this.drawBoard('FIM DE JOGO', this.last.a, this.last.b, this.last.s); } return; }
    let next = null;
    const pn = this.st.fase >= 1 ? this.plan().find((x) => !x.done && x.h > G.time.hour) : null;
    if (pn) next = { a: pn.a, b: pn.b, when: `HOJE · ${pad2(pn.h)}h` };
    else if (t) {
      const mh = G.club.matchHour(), day = G.time.day, h = G.time.hour;
      const fs = t.fixtures.filter((f) => !f.score && (f.day > day || (f.day === day && h < mh))).sort((a, b) => a.day - b.day);
      const f = fs.find((x) => t.table[x.home].me && this.hostsOurs()) || fs.find((x) => !t.table[x.home].me && !t.table[x.away].me);
      if (f) next = { a: t.table[f.home].name, b: t.table[f.away].name, when: `${f.day === day ? 'HOJE' : 'DIA ' + f.day} · ${pad2(mh)}h` };
    }
    const k = next ? 'prox' + next.a + next.b + next.when : 'nada';
    if (k === this.idleKey) return;
    this.idleKey = k;
    if (next) this.drawBoard('PRÓXIMO JOGO', next.a, next.b, next.when, true);
    else this.drawBoard('ESTÁDIO OFICIAL', '', '', 'SEM JOGOS', true);
  }
  drawBoard(top, a, b, score, small = false) {
    const c = this.board?.image; if (!c) return;
    const x = c.getContext('2d'), w = c.width, h = c.height;
    x.fillStyle = '#0d1117'; x.fillRect(0, 0, w, h);
    x.fillStyle = '#f4d03f'; x.font = 'bold 30px system-ui'; x.textAlign = 'center'; x.fillText(top, w / 2, 40);
    x.fillStyle = '#fff'; x.font = 'bold 26px system-ui'; x.fillText(a.slice(0, 18), w * 0.25, 95); x.fillText(b.slice(0, 18), w * 0.75, 95);
    x.fillStyle = small ? '#9fe2b0' : '#ff5a3c'; x.font = `bold ${small ? 40 : 64}px system-ui`; x.fillText(score, w / 2, small ? 160 : 170);
    this.board.needsUpdate = true;
  }

  // ---------- jogos oficiais ----------
  // jogo da rodada: o do seu time em casa (Série Regional ou Elite) ou o principal entre os outros times da divisão
  // agenda do dia no Estádio Oficial: os jogos da rodada entre os outros times em horários separados,
  // o do seu time em casa no horário do clube; sem rodada, jogos dos times grandes à noite (e à tarde no fim de semana)
  plan() {
    const G = this.game, t = G.state.team, day = G.time.day;
    if (this.today?.day === day) return this.today.list;
    const list = [];
    const mh = G.club.matchHour(), wd = (day - 1) % 7;
    const todays = t ? t.fixtures.filter((f) => f.day === day && !f.score) : [];
    if (todays.length) {
      const ours = todays.find((f) => t.table[f.home].me && this.hostsOurs());
      const others = todays.filter((f) => !t.table[f.home].me && !t.table[f.away].me);
      const slots = ours ? [mh - 7, mh - 5, mh - 3] : [mh - 6, mh - 4, mh - 2, mh];
      others.slice(0, slots.length).forEach((f, i) => list.push({ h: slots[slots.length - Math.min(others.length, slots.length) + i], f, a: t.table[f.home].name, b: t.table[f.away].name }));
      if (ours) list.push({ h: mh, f: ours, a: t.table[ours.home].name, b: t.table[ours.away].name, mine: true });
    } else {
      const hs = wd === 5 || wd === 6 ? [16, 20] : [20];
      for (const h of hs) { const A = pick(BIG_TEAMS); let B = pick(BIG_TEAMS); while (B === A) B = pick(BIG_TEAMS); list.push({ h, A: { name: A.name, colors: A.colors, str: 80 }, B: { name: B.name, colors: B.colors, str: 80 }, a: A.name, b: B.name }); }
    }
    list.sort((x, y) => x.h - y.h);
    this.today = { day, list };
    return list;
  }
  // jogo que começa na próxima hora (para avisar e encher o estacionamento)
  upcoming() { const h = this.game.time.hour; return this.st.fase >= 1 ? this.plan().find((p) => p.h === h + 1 && !p.done) || null : null; }
  onHour(h) {
    const G = this.game, t = G.state.team, S = this.st;
    if (S.fase < 1) return;
    const day = G.time.day;
    const mh = G.club.matchHour();
    // aviso uma hora antes
    const up = this.upcoming();
    if (up && G.time.speed <= 8) G.ui.toast(`🏟️ Às ${pad2(up.h)}h: ${up.a} x ${up.b} no Estádio Oficial. Toque para ver`, up.mine ? 'good' : 'info', () => G.camera.focus(CX, CZ, 40));
    if (t && !this.match) for (const f of t.fixtures) if (f.booking === 'estadio' && !f.score && (f.day < day || h > mh + 1)) { G.club.applyResult(f, G.club.simulate(t.table[f.home].me ? G.club.strength() : t.table[f.home].str, t.table[f.away].me ? G.club.strength() : t.table[f.away].str)); G.club.checkSeasonEnd(); }
    const p = this.plan().find((x) => x.h === h && !x.done);
    if (p && this.match) this.endMatch();
    if (p) {
      p.done = true;
      if (p.f) { if (!p.f.score && !p.f.booking) { p.f.booking = 'estadio'; this.startMatch(t.table[p.f.home], t.table[p.f.away], p.f); } }
      else this.startMatch(p.A, p.B, null);
    }
  }
  startMatch(A, B, f) {
    const G = this.game, me = (x) => x.me;
    const sa = me(A) ? G.club.strength() : A.str, sb = me(B) ? G.club.strength() : B.str;
    const score = G.club.simulate(sa, sb);
    const goals = []; for (let i = 0; i < score[0]; i++) goals.push({ at: rand(0.05, 0.95), t: 0 }); for (let i = 0; i < score[1]; i++) goals.push({ at: rand(0.05, 0.95), t: 1 });
    goals.sort((x, y) => x.at - y.at);
    const ck = G.vivo?.club?.kit?.();
    const kitOf = (T) => T.me && ck ? { shirt: ck.shirt, shorts: ck.shorts, socks: ck.socks, shirt2: ck.shirt2, pattern: ck.pattern === 'liso' ? null : ck.pattern } : { shirt: T.colors[0], shorts: T.colors[1] === '#ffffff' ? '#ffffff' : '#1c1c1c', socks: T.colors[0], shirt2: T.colors[1], pattern: null };
    const players = [];
    for (let team = 0; team < 2; team++) for (let i = 0; i < 8; i++) {
      const k = kitOf(team ? B : A);
      const c = new Character({ ...k, skin: pick(SKINS), hair: pick(HAIRS), number: i + 2 });
      c.setPos(CX + (team ? 1 : -1) * rand(2, RX - 3), CZ + rand(-RZ + 2, RZ - 2)); c.root.position.y = 0.03; this.g.add(c.root);
      players.push({ c, team, gk: i === 0, tx: 0, tz: 0 });
    }
    const ball = mk(new THREE.SphereGeometry(0.16, 10, 8), mat('#ffffff'), true, false); ball.position.set(CX, 0.19, CZ); this.g.add(ball);
    this.match = { A, B, f, score: [0, 0], final: score, goals, t0: G.time.now, players, ball, bx: CX, bz: CZ, carrier: null, kick: 0, mine: me(A) ? 0 : me(B) ? 1 : -1 };
    // torcida: bonecos de verdade nas arquibancadas (mais gente quando o seu time joga)
    const fill = this.match.mine >= 0 ? 0.97 : 0.9, n = Math.min(760, Math.round(this.seats.length * fill));
    const pickSeats = [...this.seats].sort(() => Math.random() - 0.5).slice(0, n);
    for (const s of pickSeats) {
      const T = s.side ? B : A, shirt = Math.random() < 0.7 ? (T.me && ck ? ck.shirt : T.colors[0]) : pick(CASUAL);
      const c = new Character(casualLook({ shirt, skin: pick(SKINS), hair: pick(HAIRS) }));
      c.setPos(s.x, s.z); c.heading = s.h; c.pose = 'sit'; c.root.position.y = s.y + 0.08 - 0.31; this.g.add(c.root);
      this.fans.push({ c, s, side: s.side, cheer: 0 });
    }
    this.drawBoard(`AO VIVO · ${f ? DIVISIONS[G.state.team.division] : 'AMISTOSO'}`, A.name, B.name, '0 x 0');
    if (this.match.mine >= 0) G.ui.toast(`🏟️ O ${G.state.club.name} está em campo no Estádio Oficial! Toque para assistir`, 'good', () => G.camera.focus(CX, CZ, 34));
  }
  endMatch() {
    const G = this.game, M = this.match;
    if (M.f) { G.club.applyResult(M.f, [...M.final]); G.club.checkSeasonEnd?.(); G.emit('teamChanged'); }
    // renda do estádio: ingressos, lojas, museu
    const S = this.st, gente = this.fans.length * 15;
    // jogo do seu time rende mais (bilheteria cheia de sócios); dos outros, o aluguel do estádio
    const renda = Math.round(gente * (M.mine >= 0 ? 1.5 + 0.5 * S.fase : 0.5 + 0.2 * S.fase));
    G.economy.earn(renda, 'tickets', new THREE.Vector3(CX, 4, CZ));
    news(G, `🏟️ ${M.A.name} ${M.final[0]} x ${M.final[1]} ${M.B.name}`, `Jogo oficial no Estádio Oficial, com ${gente.toLocaleString('pt-BR')} torcedores. Renda de ${fmtMoney(renda)}.`);
    for (const p of M.players) p.c.dispose(); M.ball.removeFromParent();
    for (const f of this.fans) f.c.dispose(); this.fans = [];
    this.last = { a: M.A.name, b: M.B.name, s: `${M.final[0]} x ${M.final[1]}`, until: G.time.now + 120 };
    this.idleKey = '';
    this.match = null;
  }
  update(dt) {
    const G = this.game, sp = G.time.speed, ws = dt * sp;
    const key = `${G.state.city}:${this.st.fase}:${G.state.club.colors.join()}`;
    if (key !== this.key2) { this.key2 = key; if (this.match) this.endMatch(); this.build(); }
    if (this.lights) { const night = 1 - (G.world.dayFactor ?? 1), on = night > 0.05 && (this.match || this.upcoming?.()); for (const P of this.lights) P.intensity += ((on ? night * 9 : 0) - P.intensity) * Math.min(1, dt * 2); }
    if (this.led) { this.led.offset.x = (this.led.offset.x + dt * 0.1) % 1; this.ledMat.color.setScalar(0.45 + 0.55 * (G.world.dayFactor ?? 1)); }
    const M = this.match;
    if (!M) { this._ib = (this._ib || 0) - dt; if (this._ib <= 0 && this.board) { this._ib = 2; this.idleBoard(); } return; }
    const prog = (G.time.now - M.t0) / 60;
    while (M.goals.length && M.goals[0].at <= prog) {
      const gl = M.goals.shift(); M.score[gl.t]++;
      this.drawBoard('AO VIVO', M.A.name, M.B.name, `${M.score[0]} x ${M.score[1]}`);
      for (const f of this.fans) if (f.side === gl.t || Math.random() < 0.1) f.cheer = rand(1.5, 3);
      G.fanfare?.sound?.roar(0.12);
      if (M.mine >= 0) G.ui.toast(gl.t === M.mine ? `⚽ GOL do ${G.state.club.name}! ${M.score[0]} x ${M.score[1]}` : `Gol do adversário... ${M.score[0]} x ${M.score[1]}`, gl.t === M.mine ? 'good' : 'info');
    }
    if (prog >= 1) { this.endMatch(); return; }
    // jogadores perseguem a bola; quem chega chuta para um companheiro
    M.kick -= ws;
    if (M.kick <= 0) { M.kick = rand(0.6, 1.6); M.bx = clamp(M.bx + rand(-6, 6), CX - RX + 2, CX + RX - 2); M.bz = clamp(M.bz + rand(-4, 4), CZ - RZ + 2, CZ + RZ - 2); }
    M.ball.position.x += (M.bx - M.ball.position.x) * Math.min(1, ws * 2.2); M.ball.position.z += (M.bz - M.ball.position.z) * Math.min(1, ws * 2.2);
    for (const p of M.players) {
      const c = p.c;
      if (p.gk) { const gx = CX + (p.team ? RX - 2 : -RX + 2); c.moveTo(gx, clamp(M.ball.position.z, CZ - 2, CZ + 2), 2.2, ws, 0.1); }
      else { const dx = M.ball.position.x + (p.team ? 1 : -1) * rand(0, 4), dz = M.ball.position.z + rand(-4, 4); if (Math.random() < dt * 0.8) { p.tx = dx; p.tz = dz; } c.moveTo(p.tx || dx, p.tz || dz, 3.2, ws, 0.3); if (Math.hypot(c.pos.x - M.ball.position.x, c.pos.z - M.ball.position.z) < 0.6 && Math.random() < dt * 2) c.play('kick', 0.4); }
      c.root.position.y = 0.03; c.update(sp ? dt : 0);
    }
    // torcida sentada quase não se mexe: atualiza 1/4 por quadro; quem está comemorando atualiza sempre
    const fr = (this._fr = ((this._fr || 0) + 1) % 4);
    for (let i = 0; i < this.fans.length; i++) {
      const f = this.fans[i]; f.cheer -= dt;
      const pose = f.cheer > 0 ? 'cheer' : 'sit', mudou = f.c.pose !== pose;
      if (mudou) { f.c.pose = pose; f.c.root.position.y = pose === 'sit' ? f.s.y + 0.08 - 0.31 : f.s.y; }
      if (mudou || pose === 'cheer') f.c.update(sp ? dt : 0);
      else if (i % 4 === fr) f.c.update(sp ? dt * 4 : 0);
    }
  }
  buyFase() {
    const S = this.st, f = FASES[S.fase];
    if (!f || !this.game.economy.spend(f.cost, 'build')) return;
    S.fase++;
    this.game.ui.toast(`🏟️ Estádio Oficial: ${f.name} pronta!`, 'good');
    news(this.game, `🏟️ Estádio Oficial: ${f.name}`, f.desc);
  }

  hit(x, z) { return x > ESP.x0 && x < ESP.x1 && z > ESP.z0 && z < ESP.z1; }
  openPanel() { this.game.ui.open('camp'); setTimeout(() => this.game.ui.panelEl.querySelector('#est-sec')?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 60); }
  // ---------- aba Campeonato ----------
  campHtml() {
    const G = this.game, t = G.state.team, S = this.st;
    const f = FASES[S.fase];
    const est = `<div class="sec" id="est-sec"><h3>🏟️ Estádio Oficial · fase ${S.fase}/${FASES.length}</h3>
      <div class="muted small">Dia de rodada: os jogos dos outros times da divisão acontecem aqui, um atrás do outro, com o estádio lotado. Sem rodada, os times grandes jogam às 20h (e às 16h no fim de semana). Você recebe um aviso 1 hora antes de cada jogo.${(() => { const l = this.st.fase >= 1 ? this.plan().filter((x) => !x.done) : []; return l.length ? `<br>📅 <b>Hoje:</b> ${l.map((x) => `${pad2(x.h)}h ${x.a} x ${x.b}`).join(' · ')}` : ''; })()} ${t ? (t.division <= 2 ? '<b>O seu time joga as partidas em casa aqui.</b>' : 'O seu time joga aqui ao chegar na <b>Série Regional</b>.') : ''} Cada jogo rende ingressos, lojas e museu.</div>
      ${f ? `<div style="margin-top:6px"><b>Próxima obra: ${f.name}</b><div class="muted small">${f.desc}</div><button class="btn primary wide" data-act="estfase" ${G.state.money < f.cost ? 'disabled' : ''}>🏗️ Construir — ${fmtMoney(f.cost)}</button>${G.state.money < f.cost ? `<div class="muted small">Faltam ${fmtMoney(f.cost - G.state.money)}.</div>` : ''}</div>` : '<div class="muted small">✅ Estádio completo.</div>'}
      ${G.vivo?.estvida?.shopsHtml() || ''}
      ${S.fase >= 1 ? '<button class="btn small" data-act="estver">👀 Ver o estádio</button>' : ''}</div>`;
    if (!t) return `<div class="ph"><div class="kicker">Futebol oficial</div><h2>🏟️ Campeonato</h2></div><div class="muted small">Funde o seu clube na aba Time para disputar as divisões.</div>${est}`;
    const order = G.club.sorted();
    const pos = order.findIndex((x) => x.me) + 1;
    const divs = [1, 2, 3, 4].map((d) => `<div class="fr ${d === t.division ? 'me' : ''}"><span>${d === t.division ? '👉 ' : ''}<b>${DIVISIONS[d]}</b></span><span class="muted small">${d === t.division ? `${pos}º de ${order.length} · líder: ${order[0].name}` : d < t.division ? 'acima' : 'abaixo'}</span></div>`).join('');
    const open = this.openTable ?? true;
    const table = order.map((x, i) => `<div class="tr ${x.me ? 'me' : ''}"><span>${i + 1}</span><i style="background:${x.colors[0]};border-color:${x.colors[1]}"></i><b>${x.name}</b><span>${x.j}</span><span>${x.gp - x.gc}</span><span><b>${x.pts}</b></span></div>`).join('');
    const C = G.state.vivo?.clube?.copa;
    const copa = C ? `<div class="sec"><h3>🏆 ${C.name}</h3>${C.rounds.map((r, i) => `<div class="fr"><span>${r.fase} · ${r.home ? '🏟️ casa' : '🚌 fora'} x <b>${r.opp}</b></span><b>${r.score ? `${r.score[0]} x ${r.score[1]} ${r.won ? '✅' : '❌'}` : i === C.round && C.alive ? `dia ${r.day}` : '—'}</b></div>`).join('')}${!C.alive ? '<div class="muted small">Eliminado. Nova copa na próxima temporada.</div>' : ''}</div>` : '';
    return `<div class="ph"><div class="kicker">Temporada ${t.season}</div><h2>🏟️ Campeonato</h2></div>
      <div class="sec"><h3>Divisões</h3>${divs}<div class="muted small">Os 2 primeiros sobem, o último cai.</div></div>
      <div class="sec"><h3>${DIVISIONS[t.division]} <button class="btn small ghost" data-act="esttab">${open ? 'Esconder tabela' : 'Ver tabela'}</button></h3>
      ${open ? `<div class="tr head"><span>#</span><i></i><b>Time</b><span>J</span><span>SG</span><span>P</span></div>${table}` : ''}</div>
      ${copa}${est}`;
  }
  onAction(act) {
    if (act === 'estfase') { this.buyFase(); return true; }
    if (act === 'esttab') { this.openTable = !(this.openTable ?? true); return true; }
    if (act === 'estver') { this.game.ui.close?.(); this.game.camera.focus(CX, CZ, 40); return true; }
    return false;
  }
}
