// Fábricas de malhas low poly e texturas procedurais
import * as THREE from 'three';
import { mulberry32 } from '../utils.js';

const matCache = new Map();
const geoCache = new Map();

export function mat(color, opts) {
  const key = opts ? color + JSON.stringify(opts) : color;
  let m = matCache.get(key);
  if (!m) { m = new THREE.MeshLambertMaterial({ color, flatShading: true, ...(opts || {}) }); matCache.set(key, m); }
  return m;
}
export function geo(key, make) {
  let g = geoCache.get(key);
  if (!g) { g = make(); geoCache.set(key, g); }
  return g;
}
export const boxGeo = (w, h, d) => geo(`b${w},${h},${d}`, () => new THREE.BoxGeometry(w, h, d));
const M = (c) => (typeof c === 'string' ? mat(c) : c);
export function mk(g, m, cast = true, receive = true) {
  const o = new THREE.Mesh(g, m); o.castShadow = cast; o.receiveShadow = receive; return o;
}
export function box(w, h, d, c, x = 0, y = 0, z = 0, cast = true) {
  const o = mk(boxGeo(w, h, d), M(c), cast); o.position.set(x, y, z); return o;
}
export function cyl(rt, rb, h, seg, c, x = 0, y = 0, z = 0) {
  const o = mk(geo(`c${rt},${rb},${h},${seg}`, () => new THREE.CylinderGeometry(rt, rb, h, seg)), M(c));
  o.position.set(x, y, z); return o;
}
export function ico(r, c, detail = 0) {
  return mk(geo(`i${r.toFixed(2)},${detail}`, () => new THREE.IcosahedronGeometry(r, detail)), M(c));
}
const pickR = (rng, a) => a[Math.floor(rng() * a.length)];

// Materiais que acendem à noite
export const NIGHT = {
  window: new THREE.MeshLambertMaterial({ color: '#bcd3df', emissive: '#ffcf73', emissiveIntensity: 0, flatShading: true }),
  bulb: new THREE.MeshLambertMaterial({ color: '#fff6d8', emissive: '#ffe1a0', emissiveIntensity: 0 }),
  headlight: new THREE.MeshLambertMaterial({ color: '#fffbe8', emissive: '#fff1b8', emissiveIntensity: 0 }),
  flood: new THREE.MeshLambertMaterial({ color: '#eef3fa', emissive: '#f2f7ff', emissiveIntensity: 0 }),
};

export function canvasTex(w, h, draw, repeat = false) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}
export function scaleUV(g, sx, sy) {
  const uv = g.attributes.uv;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * sx, uv.getY(i) * sy);
  uv.needsUpdate = true; return g;
}
export function labelTex(text, { bg = '#fff8e6', fg = '#2d3a2e', border = null, w = 256, h = 64, font = 'bold 34px system-ui' } = {}) {
  return canvasTex(w, h, (ctx) => {
    ctx.fillStyle = bg; ctx.fillRect(0, 0, w, h);
    if (border) { ctx.strokeStyle = border; ctx.lineWidth = 8; ctx.strokeRect(4, 4, w - 8, h - 8); }
    ctx.fillStyle = fg; ctx.font = font; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(text, w / 2, h / 2 + 2);
  });
}
function plate(w, h, tex) {
  const mats = [mat('#e9e2d0'), mat('#e9e2d0'), mat('#e9e2d0'), mat('#e9e2d0'),
    new THREE.MeshLambertMaterial({ map: tex }), mat('#e9e2d0')];
  return mk(new THREE.BoxGeometry(w, h, 0.05), mats, true, true);
}

// ---------- Natureza ----------
const GREENS = ['#5fa34a', '#4e9440', '#6cb352', '#3f8a3e', '#78b85a', '#88c060'];
const BLOSSOM = ['#e98fb0', '#f2c14e', '#e8774b', '#b07fd6'];
export function makePalm(rng = Math.random, s = 1) {
  const g = new THREE.Group();
  const h = 2.2 + rng() * 1.2, lean = (rng() - 0.5) * 0.4;
  for (let i = 0; i < 6; i++) { const seg = cyl(0.09 - i * 0.006, 0.1 - i * 0.006, h / 6 + 0.02, 6, i % 2 ? '#9a7650' : '#8a6a45', lean * i * 0.18, h / 12 + i * h / 6, 0); g.add(seg); }
  for (let i = 0; i < 7; i++) {
    const leaf = box(1.3, 0.04, 0.32, i % 2 ? '#4f9a3c' : '#5fae48', 0, 0, 0);
    const p = new THREE.Group(); p.position.set(lean * 1.1, h, 0); p.rotation.y = (i / 7) * Math.PI * 2; leaf.position.x = 0.6; leaf.rotation.z = -0.45; p.add(leaf); g.add(p);
  }
  for (let i = 0; i < 3; i++) { const c = ico(0.09, '#6b4b2a'); c.position.set(lean * 1.1 + (rng() - 0.5) * 0.2, h - 0.12, (rng() - 0.5) * 0.2); g.add(c); }
  g.scale.setScalar(s); g.userData.sway = rng() * Math.PI * 2;
  return g;
}
export function makeTree(rng = Math.random, s = 1, force = null) {
  if (force === 'palm') return makePalm(rng, s);
  const g = new THREE.Group();
  const kind = force === 'pine' ? 0 : rng();
  const trunkH = 0.6 + rng() * 0.4;
  g.add(cyl(0.08, 0.12, trunkH, 5, '#7a5233', 0, trunkH / 2, 0));
  if (kind < 0.3) {
    for (let i = 0; i < 3; i++) {
      const r = 0.7 - i * 0.18;
      const c = mk(geo(`cone${r.toFixed(2)}`, () => new THREE.ConeGeometry(r, 0.85, 7)), mat(i % 2 ? '#3c7f43' : '#2f7340'));
      c.position.y = trunkH + 0.25 + i * 0.42; g.add(c);
    }
  } else {
    const blossom = kind > 0.92;
    const n = 2 + Math.floor(rng() * 3);
    for (let i = 0; i < n; i++) {
      const r = 0.42 + rng() * 0.28;
      const b = ico(r, blossom ? pickR(rng, BLOSSOM) : pickR(rng, GREENS));
      b.position.set((rng() - 0.5) * 0.55, trunkH + 0.3 + i * 0.26 + rng() * 0.2, (rng() - 0.5) * 0.55);
      b.rotation.set(rng() * 3, rng() * 3, 0); g.add(b);
    }
  }
  g.scale.setScalar(s);
  g.userData.sway = rng() * Math.PI * 2;
  return g;
}
export function makeBush(rng = Math.random, colors = ['#5c8f3a', '#6e9e45', '#4f7f33', '#78a94c']) {
  const g = new THREE.Group();
  const n = 2 + Math.floor(rng() * 3);
  for (let i = 0; i < n; i++) {
    const r = 0.2 + rng() * 0.16;
    const b = ico(r, pickR(rng, colors));
    b.position.set((rng() - 0.5) * 0.5, r * 0.8, (rng() - 0.5) * 0.5); b.scale.y = 0.8; g.add(b);
  }
  return g;
}
export function makeRock(rng = Math.random) {
  const r = 0.15 + rng() * 0.25;
  const m = mk(geo(`dd${r.toFixed(2)}`, () => new THREE.DodecahedronGeometry(r, 0)), mat(rng() < 0.5 ? '#8c8a83' : '#a3a097'));
  m.position.y = r * 0.35; m.rotation.set(rng() * 3, rng() * 3, rng() * 3); m.scale.y = 0.6;
  return m;
}
export function makeTrash(rng = Math.random) {
  const g = new THREE.Group();
  const bag = ico(0.18, '#2d2f33'); bag.position.y = 0.14; bag.scale.y = 0.8; g.add(bag);
  if (rng() < 0.6) { const c = box(0.35, 0.25, 0.3, '#9b7a4f', 0.3, 0.12, 0.1); c.rotation.y = rng() * 2; g.add(c); }
  if (rng() < 0.5) { const t = box(0.5, 0.05, 0.12, '#7d6a55', -0.2, 0.03, 0.25); t.rotation.y = rng() * 3; g.add(t); }
  return g;
}
export function makeTuft(rng = Math.random) {
  const g = new THREE.Group();
  for (let i = 0; i < 4; i++) {
    const h = 0.3 + rng() * 0.3;
    const c = mk(geo(`tuft${h.toFixed(2)}`, () => new THREE.ConeGeometry(0.06, h, 4)), mat(pickR(rng, ['#6f9a3e', '#7fa848', '#5d8a35', '#a3a85a'])), true, true);
    c.position.set((rng() - 0.5) * 0.3, h / 2, (rng() - 0.5) * 0.3); c.rotation.set((rng() - 0.5) * 0.5, 0, (rng() - 0.5) * 0.5); g.add(c);
  }
  return g;
}
export function makeFlowerBed(rng = Math.random, w = 0.9, d = 0.9) {
  const g = new THREE.Group();
  g.add(box(w, 0.22, d, '#8a6a4a', 0, 0.11, 0));
  g.add(box(w - 0.12, 0.05, d - 0.12, '#5b4632', 0, 0.23, 0, false));
  const n = Math.round(w * d * 10);
  for (let i = 0; i < n; i++) {
    const f = ico(0.07 + rng() * 0.04, pickR(rng, ['#e84a6f', '#f6c945', '#ffffff', '#b77be0', '#ff8b4c']));
    f.position.set((rng() - 0.5) * (w - 0.25), 0.3, (rng() - 0.5) * (d - 0.25)); g.add(f);
    const l = ico(0.08, '#4f9a45'); l.position.set(f.position.x + 0.05, 0.25, f.position.z - 0.04); g.add(l);
  }
  return g;
}
// Nuvem invisível: só projeta sombra suave que passeia pelo bairro
const cloudMat = new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false });
export function makeCloud(rng = Math.random) {
  const g = new THREE.Group();
  const n = 4 + Math.floor(rng() * 4);
  for (let i = 0; i < n; i++) {
    const r = 1.6 + rng() * 1.8;
    const p = mk(geo(`cl${r.toFixed(1)}`, () => new THREE.IcosahedronGeometry(r, 1)), cloudMat, true, false);
    p.position.set(i * 1.5 - n * 0.75, rng() * 0.8, (rng() - 0.5) * 2); p.scale.y = 0.6; g.add(p);
  }
  return g;
}

// ---------- Cidade ----------
function prismGeo(w, d, h) {
  return geo(`pr${w.toFixed(2)},${d.toFixed(2)},${h.toFixed(2)}`, () => {
    const s = new THREE.Shape(); s.moveTo(-d / 2, 0); s.lineTo(d / 2, 0); s.lineTo(0, h); s.closePath();
    const g = new THREE.ExtrudeGeometry(s, { depth: w, bevelEnabled: false });
    g.translate(0, 0, -w / 2); g.rotateY(Math.PI / 2); return g;
  });
}
const WALLS = ['#f3e6cf', '#e9c9a1', '#d8e4ea', '#f2d5d5', '#e5e1b8', '#cfe0c3', '#f6efe6', '#e8d3b9'];
const ROOFS = ['#c45a3c', '#a8452f', '#7b5a49', '#4f6d7a', '#b85c38', '#8a4a3a'];
// Casa com a fachada voltada para +z
export function makeHouse(rng = Math.random) {
  const g = new THREE.Group();
  const w = +(3 + rng() * 2.4).toFixed(1), d = +(3 + rng() * 1.4).toFixed(1), h = +(1.6 + rng() * 1.2).toFixed(1);
  g.add(box(w, h, d, pickR(rng, WALLS), 0, h / 2, 0));
  g.add(box(w + 0.1, 0.18, d + 0.1, '#cfc6b5', 0, 0.09, 0));
  const roof = mk(prismGeo(w + 0.4, d + 0.5, 1.1 + rng() * 0.4), mat(pickR(rng, ROOFS)));
  roof.position.y = h; g.add(roof);
  g.add(box(0.55, 0.95, 0.06, '#7a4e2d', w * 0.18, 0.48, d / 2 + 0.02));
  for (const sx of [-1, 1]) {
    const wx = sx < 0 ? -w * 0.28 : w * 0.38;
    if (sx > 0 && w < 3.6) continue;
    const win = mk(boxGeo(0.55, 0.45, 0.06), NIGHT.window, false); win.position.set(wx, h * 0.58, d / 2 + 0.02); g.add(win);
    g.add(box(0.65, 0.07, 0.1, '#ffffff', wx, h * 0.58 - 0.26, d / 2 + 0.04, false));
  }
  if (rng() < 0.5) g.add(box(0.35, 0.8, 0.35, '#8b6f5c', -w * 0.3, h + 0.7, -d * 0.15));
  return g;
}
export function makeShop(rng, label, color = '#e85d4a') {
  const g = new THREE.Group();
  const w = 5, d = 3.6, h = 2.6;
  g.add(box(w, h, d, pickR(rng, WALLS), 0, h / 2, 0));
  g.add(box(w + 0.2, 0.25, d + 0.2, '#c9bfae', 0, h + 0.12, 0));
  const glass = mk(boxGeo(w * 0.7, 1.2, 0.06), NIGHT.window, false); glass.position.set(0, 0.95, d / 2 + 0.02); g.add(glass);
  for (let i = 0; i < 7; i++) {
    const s = box(w / 7, 0.06, 1.0, i % 2 ? '#ffffff' : color, -w / 2 + w / 14 + i * w / 7, 1.9, d / 2 + 0.45);
    s.rotation.x = 0.35; g.add(s);
  }
  const p = plate(3, 0.6, labelTex(label, { bg: color, fg: '#ffffff', w: 300, h: 60, font: 'bold 34px system-ui' }));
  p.position.set(0, 2.35, d / 2 + 0.06); g.add(p);
  return g;
}
export function makeSchool() {
  const g = new THREE.Group();
  g.add(box(11, 4, 5, '#f1dfc0', 0, 2, 0));
  g.add(box(11.4, 0.3, 5.4, '#b55a3c', 0, 4.15, 0));
  g.add(box(2, 2.2, 0.1, '#6f8fae', 0, 1.1, 2.52));
  for (let fl = 0; fl < 2; fl++) for (let i = -2; i <= 2; i++) {
    if (i === 0 && fl === 0) continue;
    const win = mk(boxGeo(1.1, 0.8, 0.06), NIGHT.window, false); win.position.set(i * 2, 1.2 + fl * 1.7, 2.52); g.add(win);
  }
  const p = plate(3.4, 0.7, labelTex('ESCOLA', { bg: '#2f6b4f', fg: '#fff8e6', w: 300, h: 62 }));
  p.position.set(0, 3.55, 2.56); g.add(p);
  g.add(cyl(0.05, 0.05, 5, 6, '#c9c9c9', 6.5, 2.5, 2.5));
  const flag = box(1.1, 0.7, 0.03, '#2fa35a', 7.1, 4.6, 2.5); g.add(flag); g.userData.flag = flag;
  return g;
}
export function makeLampPost() {
  const g = new THREE.Group();
  g.add(cyl(0.05, 0.07, 2.7, 6, '#46505a', 0, 1.35, 0));
  g.add(box(0.6, 0.06, 0.08, '#46505a', 0.28, 2.66, 0));
  const b = mk(boxGeo(0.24, 0.1, 0.2), NIGHT.bulb, false); b.position.set(0.52, 2.6, 0); g.add(b);
  return g;
}
export function makeCar(color) {
  const g = new THREE.Group();
  g.add(box(1.9, 0.42, 0.92, color, 0, 0.38, 0));
  g.add(box(1.0, 0.36, 0.82, '#a8cde0', -0.12, 0.76, 0));
  g.add(box(1.02, 0.06, 0.84, color, -0.12, 0.96, 0));
  for (const sx of [-0.6, 0.6]) for (const sz of [-0.44, 0.44]) {
    const w = cyl(0.17, 0.17, 0.12, 8, '#222222', sx, 0.17, sz); w.rotation.x = Math.PI / 2; g.add(w);
  }
  for (const sz of [-0.3, 0.3]) { const h = mk(boxGeo(0.05, 0.1, 0.18), NIGHT.headlight, false); h.position.set(0.96, 0.42, sz); g.add(h); }
  for (const sz of [-0.3, 0.3]) g.add(box(0.05, 0.1, 0.16, '#c0392b', -0.96, 0.42, sz, false));
  return g;
}
export function makeSaleSign(price) {
  const g = new THREE.Group();
  g.add(box(0.08, 1.3, 0.08, '#7a5233', -0.55, 0.65, 0));
  g.add(box(0.08, 1.3, 0.08, '#7a5233', 0.55, 0.65, 0));
  const tex = canvasTex(256, 128, (ctx, w, h) => {
    ctx.fillStyle = '#fff8e6'; ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = '#c0392b'; ctx.lineWidth = 10; ctx.strokeRect(5, 5, w - 10, h - 10);
    ctx.fillStyle = '#c0392b'; ctx.font = 'bold 44px system-ui'; ctx.textAlign = 'center'; ctx.fillText('VENDE-SE', w / 2, 56);
    ctx.fillStyle = '#2d3a2e'; ctx.font = 'bold 32px system-ui'; ctx.fillText(price, w / 2, 102);
  });
  const p = plate(1.5, 0.75, tex); p.position.set(0, 1.15, 0.05); g.add(p);
  return g;
}

// ---------- Campo ----------
let netTexCache = {};
function netTexture(strong) {
  const key = strong ? 's' : 'w';
  if (!netTexCache[key]) {
    netTexCache[key] = canvasTex(120, 120, (ctx, w) => {
      ctx.clearRect(0, 0, w, w);
      ctx.strokeStyle = strong ? 'rgba(255,255,255,1)' : 'rgba(245,240,225,1)';
      ctx.lineWidth = strong ? 4 : 3;
      const step = strong ? 24 : 40;
      for (let i = 0; i <= w; i += step) {
        ctx.beginPath(); ctx.moveTo(i, 0); ctx.lineTo(i, w); ctx.stroke();
        ctx.beginPath(); ctx.moveTo(0, i); ctx.lineTo(w, i); ctx.stroke();
      }
    }, true);
  }
  return netTexCache[key];
}
const netMats = {};
export function netMaterial(strong) {
  const k = strong ? 's' : 'w';
  if (!netMats[k]) netMats[k] = new THREE.MeshLambertMaterial({ map: netTexture(strong), alphaTest: 0.4, side: THREE.DoubleSide });
  return netMats[k];
}
let chainMatCache = null;
export function chainMaterial() {
  if (!chainMatCache) {
    const t = canvasTex(64, 64, (ctx, w) => {
      ctx.clearRect(0, 0, w, w);
      ctx.strokeStyle = 'rgba(205,214,220,1)'; ctx.lineWidth = 3;
      ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(w, w); ctx.moveTo(w, 0); ctx.lineTo(0, w); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(-w / 2, w / 2); ctx.lineTo(w / 2, w * 1.5); ctx.moveTo(w / 2, -w / 2); ctx.lineTo(w * 1.5, w / 2); ctx.stroke();
    }, true);
    chainMatCache = new THREE.MeshLambertMaterial({ map: t, alphaTest: 0.4, side: THREE.DoubleSide });
  }
  return chainMatCache;
}

// Trave com a boca voltada para +x; a rede fica em -x
export function makeGoal(level, withNet) {
  const g = new THREE.Group();
  const W = 3.0, H = 1.1, D = 0.9;
  const wood = level <= 1;
  const color = wood ? '#8a5a32' : '#f5f5f5';
  const r = wood ? 0.065 : 0.045;
  const seg = wood ? 5 : 8;
  for (const sz of [-1, 1]) {
    const p = cyl(r, r * (wood ? 1.2 : 1), H, seg, color, 0, H / 2, sz * W / 2);
    if (wood) p.rotation.z = sz * 0.03;
    g.add(p);
  }
  const bar = cyl(r, r, W + r * 2, seg, color, 0, H, 0); bar.rotation.x = Math.PI / 2; g.add(bar);
  if (withNet) {
    const nm = netMaterial(level >= 2);
    const top = 0.35;
    // laterais
    for (const sz of [-1, 1]) {
      const s = new THREE.Shape(); s.moveTo(0, 0); s.lineTo(0, H); s.lineTo(-top, H); s.lineTo(-D, 0); s.closePath();
      const side = mk(new THREE.ShapeGeometry(s), nm, false, false); side.position.z = sz * W / 2; g.add(side);
    }
    const tp = mk(scaleUV(new THREE.PlaneGeometry(top, W), top, W), nm, false, false);
    tp.rotation.x = -Math.PI / 2; tp.position.set(-top / 2, H, 0); g.add(tp);
    const bl = Math.hypot(D - top, H);
    const bg = scaleUV(new THREE.PlaneGeometry(W, bl), W, bl);
    bg.rotateY(Math.PI / 2); bg.rotateZ(-Math.atan2(D - top, H));
    const back = mk(bg, nm, false, false);
    back.position.set(-(top + D) / 2, H / 2, 0); g.add(back);
    const frameC = wood ? '#7a5233' : '#d0d0d0';
    for (const sz of [-1, 1]) {
      const b = box(0.04, 0.04, 0.04, frameC, -D, 0.02, sz * W / 2, false); g.add(b);
    }
    g.add(box(0.04, 0.04, W, frameC, -D, 0.02, 0, false));
  }
  return g;
}

export function fenceSegment(group, x1, z1, x2, z2, style) {
  const dx = x2 - x1, dz = z2 - z1, L = Math.hypot(dx, dz);
  if (L < 0.05) return;
  const rotY = -Math.atan2(dz, dx);
  const mx = (x1 + x2) / 2, mz = (z1 + z2) / 2;
  if (style === 'wood') {
    const n = Math.max(1, Math.round(L / 1.6));
    for (let i = 0; i <= n; i++) group.add(box(0.1, 0.65, 0.1, '#9a6b3f', x1 + dx * i / n, 0.32, z1 + dz * i / n));
    for (const y of [0.25, 0.52]) { const r = box(L, 0.07, 0.05, '#b5824f', mx, y, mz); r.rotation.y = rotY; group.add(r); }
  } else {
    const n = Math.max(1, Math.round(L / 2.5));
    for (let i = 0; i <= n; i++) group.add(cyl(0.045, 0.045, 2.3, 6, '#7d8790', x1 + dx * i / n, 1.15, z1 + dz * i / n));
    const panel = mk(scaleUV(new THREE.PlaneGeometry(L, 2.1), L * 2.5, 2.1 * 2.5), chainMaterial(), false, false);
    panel.position.set(mx, 1.1, mz); panel.rotation.y = rotY; group.add(panel);
    const top = cyl(0.035, 0.035, L, 6, '#7d8790', mx, 2.2, mz); top.rotation.z = Math.PI / 2; top.rotation.y = rotY;
    top.rotation.order = 'YXZ'; group.add(top);
    const base = box(L, 0.18, 0.08, '#6a8a5a', mx, 0.09, mz); base.rotation.y = rotY; group.add(base);
  }
}
// Cerca retangular centrada na origem, com abertura na frente (+z)
export function makeFenceRect(hw, hd, gap, style, extraGaps = [], backGap = 0) {
  const g = new THREE.Group();
  // frente: entrada no meio e outros vãos opcionais ([x0, x1], ex.: o balcão do bar)
  const gaps = [[-gap / 2, gap / 2], ...extraGaps].sort((a, b) => a[0] - b[0]);
  let x = -hw;
  for (const [a, b] of gaps) { if (a > x + 0.05) fenceSegment(g, x, hd, Math.min(a, hw), hd, style); x = Math.max(x, b); }
  if (x < hw - 0.05) fenceSegment(g, x, hd, hw, hd, style);
  if (backGap) { fenceSegment(g, -hw, -hd, -backGap / 2, -hd, style); fenceSegment(g, backGap / 2, -hd, hw, -hd, style); } // portão para a ampliação
  else fenceSegment(g, -hw, -hd, hw, -hd, style);
  fenceSegment(g, -hw, -hd, -hw, hd, style);
  fenceSegment(g, hw, -hd, hw, hd, style);
  return g;
}

// Banco com assento ao longo de x, voltado para +z
export function makeBench(len = 1.8) {
  const g = new THREE.Group();
  g.add(box(len, 0.07, 0.42, '#b98551', 0, 0.3, 0));
  g.add(box(len, 0.28, 0.06, '#a8743f', 0, 0.52, -0.2));
  for (const sx of [-1, 1]) { g.add(box(0.07, 0.3, 0.38, '#4f565c', sx * (len / 2 - 0.15), 0.15, 0)); g.add(box(0.06, 0.3, 0.05, '#4f565c', sx * (len / 2 - 0.15), 0.45, -0.21)); }
  return g;
}
export function makeCoveredBench(len = 3) {
  const g = makeBench(len);
  for (const sx of [-1, 1]) g.add(box(0.06, 1.3, 0.06, '#6f7b85', sx * len / 2, 0.65, -0.35));
  const roof = mk(boxGeo(len + 0.3, 0.06, 0.9), new THREE.MeshLambertMaterial({ color: '#9fd0ea', transparent: true, opacity: 0.6 }), false, false);
  roof.position.set(0, 1.32, -0.05); roof.rotation.x = -0.15; g.add(roof);
  g.add(box(len + 0.3, 1.0, 0.05, '#7fb5d1', 0, 0.85, -0.42));
  return g;
}
export function makeBin() {
  const g = new THREE.Group();
  g.add(cyl(0.17, 0.15, 0.55, 8, '#2e7d4f', 0, 0.28, 0));
  g.add(cyl(0.19, 0.19, 0.05, 8, '#256641', 0, 0.57, 0));
  return g;
}
export function makeWater() {
  const g = new THREE.Group();
  g.add(box(0.32, 0.8, 0.32, '#b8c2ca', 0, 0.4, 0));
  g.add(box(0.42, 0.08, 0.42, '#d9e1e7', 0, 0.84, 0));
  g.add(box(0.05, 0.12, 0.05, '#8a949c', 0, 0.94, 0.08));
  return g;
}
export function makeFloodlight() {
  const g = new THREE.Group();
  g.add(cyl(0.06, 0.09, 3.6, 6, '#5d6770', 0, 1.8, 0));
  const head = new THREE.Group(); head.position.set(0, 3.6, 0); head.rotation.x = 0.5;
  head.add(box(0.7, 0.45, 0.18, '#3f474f', 0, 0, 0));
  const lamp = mk(boxGeo(0.6, 0.36, 0.04), NIGHT.flood, false); lamp.position.z = 0.1; head.add(lamp);
  g.add(head);
  g.userData.lightPos = new THREE.Vector3(0, 3.5, 0.6);
  return g;
}
export function makeLightTower() {
  const g = new THREE.Group();
  g.add(cyl(0.07, 0.11, 5.4, 6, '#5d6770', 0, 2.7, 0));
  const head = new THREE.Group(); head.position.set(0, 5.4, 0); head.rotation.x = 0.55;
  head.add(box(1.3, 0.75, 0.15, '#3f474f', 0, 0, 0));
  for (let i = 0; i < 3; i++) for (let j = 0; j < 2; j++) {
    const l = mk(boxGeo(0.34, 0.28, 0.04), NIGHT.flood, false); l.position.set(-0.42 + i * 0.42, -0.17 + j * 0.34, 0.09); head.add(l);
  }
  g.add(head);
  return g;
}
export function makeSnackBar() {
  const g = new THREE.Group();
  g.add(box(1.7, 1.05, 1.3, '#f6e2b3', 0, 0.52, -0.1));
  g.add(box(1.8, 0.1, 0.35, '#c98b4f', 0, 0.85, 0.65));
  g.add(box(1.6, 0.8, 0.25, '#e9cf98', 0, 0.4, 0.65));
  for (const sx of [-1, 1]) g.add(box(0.07, 1.0, 0.07, '#8a5a32', sx * 0.85, 1.55, 0.7));
  for (let i = 0; i < 6; i++) {
    const s = box(0.32, 0.05, 1.7, i % 2 ? '#ffffff' : '#e64b3c', -0.8 + i * 0.32, 2.05, 0.05);
    s.rotation.x = 0.18; g.add(s);
  }
  const p = plate(1.4, 0.35, labelTex('LANCHES', { bg: '#e64b3c', fg: '#fff', w: 256, h: 64 }));
  p.position.set(0, 1.25, 0.56); g.add(p);
  for (const sx of [-0.5, 0.5]) { g.add(cyl(0.12, 0.1, 0.05, 8, '#c0392b', sx, 0.5, 1.2)); g.add(cyl(0.03, 0.03, 0.48, 5, '#555', sx, 0.24, 1.2)); }
  const umb = cyl(0.03, 0.03, 0.1, 4, '#000'); umb.visible = false; g.add(umb);
  return g;
}
export function makeDrinkMachine() {
  const g = new THREE.Group();
  g.add(box(0.7, 1.5, 0.55, '#d6352b', 0, 0.75, 0));
  const glass = mk(boxGeo(0.42, 0.9, 0.04), NIGHT.window, false); glass.position.set(-0.08, 0.95, 0.28); g.add(glass);
  for (let i = 0; i < 4; i++) for (let j = 0; j < 3; j++) g.add(box(0.07, 0.14, 0.04, ['#f4d03f', '#2f7de1', '#ffffff', '#27ae60'][i], -0.22 + j * 0.13, 0.62 + i * 0.2, 0.3, false));
  g.add(box(0.14, 0.4, 0.04, '#333333', 0.24, 1.0, 0.29, false));
  g.add(box(0.36, 0.12, 0.05, '#222222', -0.05, 0.25, 0.29, false));
  g.add(box(0.72, 0.1, 0.57, '#b02a22', 0, 1.53, 0));
  return g;
}
export function makeIceCreamCart() {
  const g = new THREE.Group();
  g.add(box(0.9, 0.55, 0.55, '#f7f1e3', 0, 0.55, 0));
  g.add(box(0.92, 0.12, 0.57, '#f28fb1', 0, 0.86, 0));
  for (const sx of [-0.32, 0.32]) { const w = cyl(0.16, 0.16, 0.08, 10, '#444444', sx, 0.16, 0.3); w.rotation.x = Math.PI / 2; g.add(w); }
  g.add(cyl(0.025, 0.025, 1.2, 5, '#dddddd', 0, 1.4, 0));
  const umb = mk(geo('umb', () => new THREE.ConeGeometry(0.7, 0.35, 8)), mat('#6fc3e8')); umb.position.y = 2.05; g.add(umb);
  for (const [c, x] of [['#f6d6a8', -0.2], ['#a8e0c0', 0], ['#f2b2c8', 0.2]]) { const s = ico(0.07, c); s.position.set(x, 1.0, 0); g.add(s); }
  return g;
}
export function makeBanner(text, color) {
  const g = new THREE.Group();
  const tex = labelTex(text, { bg: color, fg: '#ffffff', w: 512, h: 96, font: 'bold 44px system-ui' });
  const board = mk(new THREE.BoxGeometry(2.6, 0.55, 0.06), [mat('#ddd'), mat('#ddd'), mat('#ddd'), mat('#ddd'), new THREE.MeshLambertMaterial({ map: tex }), new THREE.MeshLambertMaterial({ map: tex })], true, true);
  board.position.y = 0.42; g.add(board);
  for (const sx of [-1.15, 1.15]) g.add(box(0.06, 0.4, 0.06, '#7d8790', sx, 0.2, 0));
  return g;
}
export function makeLockerRoom(w = 4, d = 2.4) {
  const g = new THREE.Group();
  g.add(box(w, 1.8, d, '#ece6d6', 0, 0.9, 0));
  g.add(box(w + 0.02, 0.32, d + 0.02, '#3f7fbf', 0, 0.16, 0));
  g.add(box(w + 0.35, 0.15, d + 0.35, '#8a8f94', 0, 1.87, 0));
  g.add(box(0.65, 1.15, 0.06, '#5d7fa3', w * 0.25, 0.6, d / 2 + 0.02));
  for (const x of [-w * 0.3, -w * 0.05]) { const win = mk(boxGeo(0.6, 0.3, 0.06), NIGHT.window, false); win.position.set(x, 1.45, d / 2 + 0.02); g.add(win); }
  const p = plate(1.7, 0.36, labelTex('VESTIÁRIO', { bg: '#3f7fbf', fg: '#fff', w: 256, h: 56, font: 'bold 30px system-ui' }));
  p.position.set(-w * 0.17, 1.0, d / 2 + 0.06); g.add(p);
  g.userData.door = new THREE.Vector3(w * 0.25, 0, d / 2 + 0.5);
  return g;
}
export function makeStand(len, depth) {
  const g = new THREE.Group();
  const steps = 3;
  const seatColors = ['#2f7de1', '#e9ecef', '#2f7de1'];
  const seats = [];
  for (let i = 0; i < steps; i++) {
    const h = 0.32 * (i + 1);
    const z = depth / 2 - depth / (steps * 2) - i * depth / steps;
    g.add(box(len, h, depth / steps, '#c9c3b6', 0, h / 2, z));
    g.add(box(len - 0.2, 0.08, 0.25, seatColors[i], 0, h + 0.04, z + 0.05));
    for (let x = -len / 2 + 0.6; x < len / 2 - 0.3; x += 0.7) seats.push(new THREE.Vector3(x, h, z + 0.05));
  }
  g.userData.seats = seats;
  return g;
}

// Manchas de desgaste (fundo transparente)
export function makeWearTexture(fw, fd, margin) {
  const ppu = 20;
  const W = Math.round((fw + margin * 2) * ppu), H = Math.round((fd + margin * 2) * ppu);
  return canvasTex(W, H, (ctx) => {
    const rng = mulberry32(fw * 13 + fd);
    ctx.clearRect(0, 0, W, H);
    const blob = (x, y, rx, ry, a) => { ctx.fillStyle = `rgba(122,92,58,${a})`; ctx.beginPath(); ctx.ellipse(x, y, rx, ry, rng() * 3, 0, Math.PI * 2); ctx.fill(); };
    const cy = H / 2, gx0 = margin * ppu, gx1 = W - margin * ppu;
    for (let i = 0; i < 26; i++) { blob(gx0 + rng() * ppu * 3, cy + (rng() - 0.5) * ppu * 4, ppu * (0.4 + rng() * 0.9), ppu * (0.3 + rng() * 0.7), 0.5 + rng() * 0.4); blob(gx1 - rng() * ppu * 3, cy + (rng() - 0.5) * ppu * 4, ppu * (0.4 + rng() * 0.9), ppu * (0.3 + rng() * 0.7), 0.5 + rng() * 0.4); }
    for (let i = 0; i < 22; i++) blob(W / 2 + (rng() - 0.5) * ppu * 6, cy + (rng() - 0.5) * ppu * 4, ppu * (0.3 + rng() * 0.8), ppu * (0.3 + rng() * 0.6), 0.35 + rng() * 0.4);
    for (let i = 0; i < 40; i++) blob(rng() * W, rng() * H, ppu * (0.15 + rng() * 0.4), ppu * (0.15 + rng() * 0.3), 0.25 + rng() * 0.35);
  });
}

// Arquibancada em degraus (frente para +z), com assentos coloridos
export function makeTiers(len, depth, rows, colors = ['#2f7de1', '#e9ecef']) {
  const g = new THREE.Group();
  const seats = [];
  const rd = depth / rows;
  for (let i = 0; i < rows; i++) {
    const h = 0.4 * (i + 1);
    const z = depth / 2 - rd / 2 - i * rd;
    g.add(box(len, h, rd, '#c9c3b6', 0, h / 2, z));
    g.add(box(len - 0.1, 0.09, 0.3, colors[i % colors.length], 0, h + 0.045, z + 0.05, false));
    for (let x = -len / 2 + 0.4; x < len / 2 - 0.2; x += 0.62) seats.push(new THREE.Vector3(x, h, z + 0.05));
  }
  g.add(box(len, 0.4 * rows + 0.6, 0.2, '#b5ae9f', 0, (0.4 * rows + 0.6) / 2, -depth / 2 - 0.1));
  g.userData.seats = seats;
  return g;
}
export function makeBuilding(label, color, w, d, h = 2.2) {
  const g = new THREE.Group();
  g.add(box(w, h, d, '#efe9dc', 0, h / 2, 0));
  g.add(box(w + 0.02, 0.35, d + 0.02, color, 0, 0.17, 0));
  g.add(box(w + 0.3, 0.16, d + 0.3, '#8a8f94', 0, h + 0.08, 0));
  const glass = mk(boxGeo(w * 0.6, h * 0.45, 0.05), NIGHT.window, false); glass.position.set(0, h * 0.5, d / 2 + 0.02); g.add(glass);
  const p = plate(Math.min(w - 0.3, 2.6), 0.42, labelTex(label, { bg: color, fg: '#fff', w: 320, h: 60, font: 'bold 30px system-ui' }));
  p.position.set(0, h - 0.35, d / 2 + 0.06); g.add(p);
  return g;
}
export function makeParking(w, d, cars) {
  const g = new THREE.Group();
  g.add(box(w, 0.05, d, '#5b6169', 0, 0.025, 0, false));
  const n = Math.floor(d / 2.2);
  for (let i = 0; i <= n; i++) g.add(box(1.6, 0.06, 0.08, '#f1efe6', -w / 2 + 0.9, 0.03, -d / 2 + i * 2.2, false));
  const colors = ['#e74c3c', '#3498db', '#f1c40f', '#ecf0f1', '#2ecc71', '#9b59b6', '#e67e22'];
  for (let i = 0; i < Math.min(cars, n); i++) { const c = makeCar(colors[i % colors.length]); c.position.set(-w / 2 + 1.1, 0.05, -d / 2 + 1.1 + i * 2.2); c.scale.setScalar(0.95); g.add(c); }
  const p = plate(1.6, 0.4, labelTex('ESTACIONAMENTO', { bg: '#2f6fb5', fg: '#fff', w: 320, h: 64, font: 'bold 28px system-ui' }));
  p.position.set(w / 2 - 0.4, 1.4, d / 2 - 0.3); p.rotation.y = Math.PI / 2; g.add(p);
  g.add(box(0.06, 1.2, 0.06, '#666', w / 2 - 0.4, 0.6, d / 2 - 0.3));
  return g;
}
export function makeScoreboard() {
  const g = new THREE.Group();
  for (const sx of [-1.4, 1.4]) g.add(box(0.15, 4, 0.15, '#3f474f', sx, 2, 0));
  const c = document.createElement('canvas'); c.width = 384; c.height = 160;
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
  const board = mk(new THREE.BoxGeometry(3.4, 1.5, 0.15), [mat('#222'), mat('#222'), mat('#222'), mat('#222'), new THREE.MeshBasicMaterial({ map: tex }), mat('#222')], true, false);
  board.position.y = 4.6; g.add(board);
  g.userData.draw = (a, b, sa, sb, clock) => {
    const x = c.getContext('2d');
    x.fillStyle = '#0d1117'; x.fillRect(0, 0, 384, 160);
    x.fillStyle = '#f4d03f'; x.font = 'bold 22px system-ui'; x.textAlign = 'center'; x.fillText(clock || 'ARENA', 192, 30);
    x.fillStyle = '#fff'; x.font = 'bold 20px system-ui';
    x.fillText((a || 'CASA').slice(0, 16), 96, 70); x.fillText((b || 'VISITANTE').slice(0, 16), 288, 70);
    x.font = 'bold 56px system-ui'; x.fillStyle = '#ff5a3c'; x.fillText(`${sa ?? 0}  x  ${sb ?? 0}`, 192, 135);
    tex.needsUpdate = true;
  };
  g.userData.draw();
  return g;
}

// ---------- Textura do piso do campo ----------
export function makeFieldTexture(kind, lines, fw, fd, margin) {
  const ppu = 28;
  const W = Math.round((fw + margin * 2) * ppu), H = Math.round((fd + margin * 2) * ppu);
  return canvasTex(W, H, (ctx) => {
    const rng = mulberry32(fw * 31 + fd * 7 + kind.length);
    const speck = (colors, n, size) => {
      for (let i = 0; i < n; i++) { ctx.fillStyle = colors[i % colors.length]; const s = size * (0.5 + rng()); ctx.fillRect(rng() * W, rng() * H, s, s); }
    };
    const blob = (x, y, rx, ry, color) => { ctx.fillStyle = color; ctx.beginPath(); ctx.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2); ctx.fill(); };
    const gx0 = margin * ppu, gx1 = W - margin * ppu, cy = H / 2;
    if (kind === 'soil') {
      ctx.fillStyle = '#a5764a'; ctx.fillRect(0, 0, W, H);
      ctx.strokeStyle = 'rgba(80,50,25,0.2)'; ctx.lineWidth = 3;
      for (let y = 6; y < H; y += 11) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(W, y + rng() * 3); ctx.stroke(); }
      speck(['#93673e', '#b8875a', '#8a5e37'], W * H / 50, 3);
    } else if (kind === 'dirt') {
      ctx.fillStyle = '#c29464'; ctx.fillRect(0, 0, W, H);
      for (let i = 0; i < 60; i++) blob(rng() * W, rng() < 0.5 ? rng() * ppu * 1.2 : H - rng() * ppu * 1.2, ppu * (0.4 + rng()), ppu * (0.3 + rng() * 0.5), 'rgba(110,150,70,0.55)');
      blob(gx0 + ppu, cy, ppu * 2.2, ppu * 1.6, 'rgba(150,110,70,0.35)');
      blob(gx1 - ppu, cy, ppu * 2.2, ppu * 1.6, 'rgba(150,110,70,0.35)');
      blob(W / 2, cy, ppu * 3, ppu * 2, 'rgba(160,120,80,0.25)');
      speck(['#a8804f', '#d4ab7c', '#b48659', '#9c7046'], W * H / 35, 3);
    } else if (kind === 'grass') {
      const sw = 2 * ppu;
      for (let x = 0, i = 0; x < W; x += sw, i++) { ctx.fillStyle = i % 2 ? '#62a548' : '#58993f'; ctx.fillRect(x, 0, sw, H); }
      speck(['rgba(40,90,30,0.25)', 'rgba(150,200,100,0.25)'], W * H / 25, 3);
      blob(gx0 + ppu * 0.8, cy, ppu * 1.4, ppu * 1.1, 'rgba(160,150,90,0.4)');
      blob(gx1 - ppu * 0.8, cy, ppu * 1.4, ppu * 1.1, 'rgba(160,150,90,0.4)');
    } else if (kind === 'sand') {
      ctx.fillStyle = '#e8d29a'; ctx.fillRect(0, 0, W, H);
      speck(['#d9c085', '#f2e0b0', '#cfb57a', '#f7e9c2'], W * H / 30, 3);
      blob(gx0 + ppu, cy, ppu * 2.2, ppu * 1.6, 'rgba(200,170,110,0.35)'); blob(gx1 - ppu, cy, ppu * 2.2, ppu * 1.6, 'rgba(200,170,110,0.35)');
    } else if (kind === 'pro') {
      const s = 1.5 * ppu;
      for (let x = 0, i = 0; x < W; x += s, i++) for (let y = 0, j = 0; y < H; y += s, j++) { ctx.fillStyle = (i + j) % 2 ? '#3f9a3c' : '#4caa45'; ctx.fillRect(x, y, s, s); }
      speck(['rgba(255,255,255,0.04)', 'rgba(0,50,0,0.06)'], W * H / 50, 2);
    } else {
      const sw = 1.5 * ppu;
      for (let x = 0, i = 0; x < W; x += sw, i++) { ctx.fillStyle = i % 2 ? '#3db04a' : '#35a442'; ctx.fillRect(x, 0, sw, H); }
      const sh = 1.5 * ppu;
      for (let y = 0, i = 0; y < H; y += sh, i++) if (i % 2) { ctx.fillStyle = 'rgba(255,255,255,0.05)'; ctx.fillRect(0, y, W, sh); }
      speck(['rgba(255,255,255,0.05)', 'rgba(0,60,0,0.08)'], W * H / 40, 2);
    }
    if (lines) {
      ctx.strokeStyle = kind === 'dirt' ? 'rgba(252,250,238,0.85)' : 'rgba(255,255,255,0.95)';
      ctx.fillStyle = ctx.strokeStyle;
      ctx.lineWidth = 3.5;
      const x0 = margin * ppu, y0 = margin * ppu, fwp = fw * ppu, fdp = fd * ppu;
      ctx.strokeRect(x0, y0, fwp, fdp);
      ctx.beginPath(); ctx.moveTo(W / 2, y0); ctx.lineTo(W / 2, y0 + fdp); ctx.stroke();
      ctx.beginPath(); ctx.arc(W / 2, cy, Math.min(fd * 0.17, 2.2) * ppu, 0, Math.PI * 2); ctx.stroke();
      ctx.beginPath(); ctx.arc(W / 2, cy, 4, 0, Math.PI * 2); ctx.fill();
      const pd = fw * 0.15 * ppu, pw = fd * 0.56 * ppu, gd = fw * 0.06 * ppu, gw = fd * 0.3 * ppu;
      for (const side of [0, 1]) {
        const ex = side ? x0 + fwp : x0, dir = side ? -1 : 1;
        ctx.strokeRect(side ? ex - pd : ex, cy - pw / 2, pd, pw);
        ctx.strokeRect(side ? ex - gd : ex, cy - gw / 2, gd, gw);
        ctx.beginPath(); ctx.arc(ex + dir * fw * 0.115 * ppu, cy, 3.5, 0, Math.PI * 2); ctx.fill();
      }
      ctx.save(); ctx.beginPath(); ctx.rect(x0, y0, fwp, fdp); ctx.clip();
      for (const ex of [x0, x0 + fwp]) for (const sy of [y0, y0 + fdp]) { ctx.beginPath(); ctx.arc(ex, sy, 0.45 * ppu, 0, Math.PI * 2); ctx.stroke(); }
      ctx.restore();
    }
  });
}
