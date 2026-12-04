// Bonequinho low poly com animação procedural (andar, correr, chutar, comemorar, defender...)
import * as THREE from 'three';
import { boxGeo } from './Builders.js';
import { clamp, angleLerp, lerp } from '../utils.js';

const headGeo = new THREE.IcosahedronGeometry(0.135, 1);
const hairGeo = new THREE.SphereGeometry(0.142, 8, 5, 0, Math.PI * 2, 0, Math.PI * 0.5);
const capGeo = new THREE.SphereGeometry(0.15, 8, 5, 0, Math.PI * 2, 0, Math.PI * 0.5);
const skirtGeo = new THREE.CylinderGeometry(0.16, 0.235, 0.2, 7);
const _m = new THREE.Matrix4();

// ===== Bonecos instanciados =====
// Todos os bonecos usam as mesmas 4 peças (tronco com cabelo, tronco com boné, perna, braço).
// Cada peça é desenhada uma vez só para todo mundo (InstancedMesh); cores, desenho da camisa,
// número e detalhes de roupa vão em atributos por instância e são resolvidos na placa de vídeo.
// slots: 0 camisa · 1 pele · 2 cabelo/boné · 3 calção · 4 meião · 5 chuteira · 6 olhos
//        7 manga · 8 antebraço · 9 mão · 10 saia · 11 braçadeira
const F = { regata: 1, mangaLonga: 2, luvas: 4, capitao: 8, saia: 16 };
export const PATTERNS = { liso: 0, listrado: 1, metade: 2, faixa: 3, horizontal: 4 };

function buildGeo(pieces) {
  const pos = [], slot = [];
  const v = new THREE.Vector3();
  for (const [g0, sl, x = 0, y = 0, z = 0, rx = 0] of pieces) {
    const g = g0.index ? g0.toNonIndexed() : g0;
    _m.makeRotationX(rx).setPosition(x, y, z);
    const p = g.attributes.position;
    for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i).applyMatrix4(_m); pos.push(v.x, v.y, v.z); slot.push(sl); }
    if (g !== g0) g.dispose();
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('slot', new THREE.Float32BufferAttribute(slot, 1));
  geo.computeVertexNormals();
  geo.computeBoundingSphere();
  return geo;
}
const torsoPieces = (head) => [
  [boxGeo(0.3, 0.36, 0.19), 0, 0, 0.62, 0],
  [headGeo, 1, 0, 0.93, 0],
  [head, 2, 0, 0.95, 0, -0.2],
  [boxGeo(0.14, 0.03, 0.02), 6, 0, 0.95, 0.125],
  [skirtGeo, 10, 0, 0.38, 0],
];
const PARTS = {
  torsoHair: { geo: () => buildGeo(torsoPieces(hairGeo)), per: 1 },
  torsoCap: { geo: () => buildGeo(torsoPieces(capGeo)), per: 1 },
  leg: { geo: () => buildGeo([[boxGeo(0.125, 0.17, 0.14), 3, 0, -0.07, 0], [boxGeo(0.085, 0.2, 0.09), 4, 0, -0.25, 0], [boxGeo(0.1, 0.07, 0.17), 5, 0, -0.4, 0.025]]), per: 2 },
  arm: { geo: () => buildGeo([[boxGeo(0.09, 0.14, 0.1), 7, 0, -0.06, 0], [boxGeo(0.07, 0.2, 0.075), 8, 0, -0.22, 0], [boxGeo(0.072, 0.065, 0.08), 9, 0, -0.345, 0], [boxGeo(0.1, 0.04, 0.11), 11, 0, -0.08, 0]]), per: 2 },
};
// cores e opções de cada boneco empacotadas em 6 vec4 por instância (limite de atributos da placa)
const KATTR = ['k0', 'k1', 'k2', 'k3', 'k4', 'k5'];

// números 0–9 para as costas das camisas
function digitAtlas() {
  const c = document.createElement('canvas'); c.width = 640; c.height = 96;
  const x = c.getContext('2d');
  x.fillStyle = '#fff'; x.font = 'bold 84px system-ui, sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle';
  for (let i = 0; i < 10; i++) x.fillText(String(i), i * 64 + 32, 52);
  const t = new THREE.CanvasTexture(c);
  t.generateMipmaps = true; t.anisotropy = 4;
  return t;
}

function makeMaterial() {
  const m = new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true });
  const digits = digitAtlas();
  m.onBeforeCompile = (sh) => {
    sh.uniforms.digits = { value: digits };
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', `#include <common>
attribute float slot;
attribute vec4 k0; attribute vec4 k1; attribute vec4 k2; attribute vec4 k3; attribute vec4 k4; attribute vec4 k5;
vec3 cShirt, cShirt2, cSkin, cHair, cShorts, cSocks, cShoes; vec4 cOpt;
void unpackKit() {
  cShirt = k0.xyz; cShirt2 = vec3(k0.w, k1.xy); cSkin = vec3(k1.zw, k2.x); cHair = k2.yzw;
  cShorts = k3.xyz; cSocks = vec3(k3.w, k4.xy); cShoes = vec3(k4.zw, k5.x); cOpt = vec4(k5.yzw, 0.0);
}
varying float vSlot; varying vec3 vLocal; varying vec3 vShirt2; varying vec4 vOpt;`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
  unpackKit();
  int fl = int(cOpt.z + 0.5);
  // peças opcionais (saia, braçadeira) somem quando não usadas
  if ((slot > 9.5 && slot < 10.5 && (fl & 16) == 0) || (slot > 10.5 && (fl & 8) == 0)) transformed *= 0.0;
  vSlot = slot; vLocal = position; vShirt2 = cShirt2; vOpt = cOpt;`)
      .replace('#include <color_vertex>', `
  unpackKit();
  int flc = int(cOpt.z + 0.5);
  if (slot < 0.5) vColor = cShirt;
  else if (slot < 1.5) vColor = cSkin;
  else if (slot < 2.5) vColor = cHair;
  else if (slot < 3.5) vColor = cShorts;
  else if (slot < 4.5) vColor = cSocks;
  else if (slot < 5.5) vColor = cShoes;
  else if (slot < 6.5) vColor = vec3(0.023);
  else if (slot < 7.5) vColor = (flc & 1) != 0 ? cSkin : cShirt;
  else if (slot < 8.5) vColor = (flc & 2) != 0 ? cShirt : cSkin;
  else if (slot < 9.5) vColor = (flc & 4) != 0 ? vec3(0.88) : cSkin;
  else if (slot < 10.5) vColor = cShorts;
  else vColor = vec3(0.95, 0.72, 0.08);`);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>
uniform sampler2D digits;
varying float vSlot; varying vec3 vLocal; varying vec3 vShirt2; varying vec4 vOpt;`)
      .replace('#include <color_fragment>', `#include <color_fragment>
  if (vSlot < 0.5) {
    vec3 col = vColor;
    float pat = vOpt.x;
    float x = vLocal.x, y = vLocal.y;
    bool two = false;
    if (pat > 0.5 && pat < 1.5) two = mod(floor((x + 0.15) / 0.06), 2.0) > 0.5;
    else if (pat > 1.5 && pat < 2.5) two = x > 0.0;
    else if (pat > 2.5 && pat < 3.5) two = abs(x * 0.9 + (y - 0.62)) < 0.045 && vLocal.z > -0.09;
    else if (pat > 3.5) two = mod(floor((y - 0.44) / 0.06), 2.0) > 0.5 && y < 0.78;
    if (two) col = vShirt2;
    // número nas costas
    float num = vOpt.y;
    if (num > 0.5 && vLocal.z < -0.09) {
      float u = (0.135 - x) / 0.27, v = (y - 0.51) / 0.22;
      if (u > 0.0 && u < 1.0 && v > 0.0 && v < 1.0) {
        float d1 = floor(num / 10.0), d0 = mod(num, 10.0);
        float a = 0.0;
        if (d1 > 0.5) {
          float uu = 0.12 + (u < 0.5 ? u * 2.0 : (u - 0.5) * 2.0) * 0.76;
          float dg = u < 0.5 ? d1 : d0;
          a = texture2D(digits, vec2((dg + uu) / 10.0, v)).a;
        } else if (u > 0.22 && u < 0.78) {
          a = texture2D(digits, vec2((d0 + 0.05 + (u - 0.22) / 0.56 * 0.9) / 10.0, v)).a;
        }
        float lum = dot(col, vec3(0.299, 0.587, 0.114));
        col = mix(col, lum > 0.45 ? vec3(0.02) : vec3(1.0), a);
      }
    }
    diffuseColor.rgb = diffuse * col;
  }`);
  };
  m.customProgramCacheKey = () => 'travinha-char-2';
  return m;
}

function makeDepthMaterial() {
  const m = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking });
  m.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', `#include <common>
attribute float slot; attribute vec4 k5;`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
  int fl = int(k5.w + 0.5);
  if ((slot > 9.5 && slot < 10.5 && (fl & 16) == 0) || (slot > 10.5 && (fl & 8) == 0)) transformed *= 0.0;`);
  };
  m.customProgramCacheKey = () => 'travinha-char-depth';
  return m;
}

const ZERO = new THREE.Matrix4().makeScale(0, 0, 0);

export const CharacterBatch = {
  scene: null, cap: 0, list: [], free: [], meshes: {}, mat: null, geos: {}, pending: [],
  init(scene) {
    this.scene = scene;
    this.mat = makeMaterial();
    this.depthMat = makeDepthMaterial();
    for (const k of Object.keys(PARTS)) this.geos[k] = PARTS[k].geo();
    this.grow(256);
    for (const c of this.pending.splice(0)) if (!c.disposed) this.add(c);
  },
  grow(n) {
    const old = this.meshes;
    this.meshes = {};
    this.cap = n;
    for (const [k, def] of Object.entries(PARTS)) {
      const count = n * def.per;
      const geo = this.geos[k].clone();
      for (const a of KATTR) geo.setAttribute(a, new THREE.InstancedBufferAttribute(new Float32Array(count * 4), 4));
      const im = new THREE.InstancedMesh(geo, this.mat, count);
      im.castShadow = true; im.receiveShadow = false; im.frustumCulled = false;
      im.customDepthMaterial = this.depthMat;
      im.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      for (let i = 0; i < count; i++) im.setMatrixAt(i, ZERO);
      im.userData.noMerge = true;
      if (old[k]) {
        im.instanceMatrix.array.set(old[k].instanceMatrix.array);
        for (const a of KATTR) geo.attributes[a].array.set(old[k].geometry.attributes[a].array);
        old[k].removeFromParent(); old[k].geometry.dispose(); old[k].dispose();
      }
      im.count = this.list.length * def.per;
      this.meshes[k] = im;
      this.scene.add(im);
    }
  },
  add(c) {
    if (!this.scene) { this.pending.push(c); return; }
    let i = this.free.pop();
    if (i === undefined) { i = this.list.length; if (i >= this.cap) this.grow(this.cap * 2); this.list.push(null); }
    this.list[i] = c; c.slot = i;
    this.paint(c);
  },
  remove(c) {
    if (c.slot < 0) return;
    const i = c.slot;
    for (const [k, def] of Object.entries(PARTS)) for (let j = 0; j < def.per; j++) this.meshes[k].setMatrixAt(i * def.per + j, ZERO);
    this.list[i] = null; this.free.push(i); c.slot = -1;
  },
  paint(c) {
    const i = c.slot, k0 = c.kit, C = c.cols;
    const f = [C.shirt.r, C.shirt.g, C.shirt.b, C.shirt2.r, C.shirt2.g, C.shirt2.b, C.skin.r, C.skin.g, C.skin.b, C.hair.r, C.hair.g, C.hair.b,
      C.shorts.r, C.shorts.g, C.shorts.b, C.socks.r, C.socks.g, C.socks.b, C.shoes.r, C.shoes.g, C.shoes.b, k0.pattern, k0.number, k0.flags];
    for (const [k, def] of Object.entries(PARTS)) {
      const g = this.meshes[k].geometry;
      for (let j = 0; j < def.per; j++) {
        const idx = i * def.per + j;
        // braçadeira só no braço esquerdo
        const fl = k === 'arm' && j === 1 ? k0.flags & ~F.capitao : k0.flags;
        for (let a = 0; a < 6; a++) {
          const arr = g.attributes[KATTR[a]];
          const b = a * 4;
          arr.setXYZW(idx, f[b], f[b + 1], f[b + 2], a === 5 ? fl : f[b + 3]);
          arr.needsUpdate = true;
        }
      }
    }
  },
  // chamado antes de desenhar: copia a posição de cada parte dos bonecos para as instâncias
  sync() {
    if (!this.scene) return;
    const M = this.meshes, sc = this.scene, n = this.list.length;
    const hair = M.torsoHair, cap = M.torsoCap, leg = M.leg, arm = M.arm;
    for (let i = 0; i < n; i++) {
      const c = this.list[i];
      if (!c) continue;
      let vis = true, o = c.root;
      for (; o; o = o.parent) { if (!o.visible) { vis = false; break; } if (o === sc) break; }
      if (!o) vis = false;
      if (!vis) {
        hair.setMatrixAt(i, ZERO); cap.setMatrixAt(i, ZERO);
        for (let j = 0; j < 2; j++) { leg.setMatrixAt(i * 2 + j, ZERO); arm.setMatrixAt(i * 2 + j, ZERO); }
        continue;
      }
      (c.cap ? cap : hair).setMatrixAt(i, c.body.matrixWorld);
      (c.cap ? hair : cap).setMatrixAt(i, ZERO);
      for (let j = 0; j < 2; j++) { leg.setMatrixAt(i * 2 + j, c.legs[j].matrixWorld); arm.setMatrixAt(i * 2 + j, c.arms[j].matrixWorld); }
    }
    // a lista só encolhe pelo fim
    let last = n; while (last > 0 && !this.list[last - 1]) last--;
    if (last < n) { this.list.length = last; this.free = this.free.filter((f) => f < last); }
    for (const [k, def] of Object.entries(PARTS)) { const m = M[k]; m.count = this.list.length * def.per; m.instanceMatrix.needsUpdate = true; }
  },
};

const pickA = (a) => a[Math.floor(Math.random() * a.length)];
// Roupa do dia a dia sorteada (pedestres, torcida, fila...)
export function casualLook(base = {}) {
  const r = Math.random();
  const o = { ...base };
  if (r < 0.22) { o.pants = pickA(['#2c3e50', '#34495e', '#3b4a5a', '#5d4e3c', '#1f2d3d']); }
  else if (r < 0.36) { o.regata = true; o.chinelo = pickA(['#2980b9', '#f1c40f', '#ecf0f1', '#27ae60', '#e74c3c']); }
  else if (r < 0.5) { o.saia = true; o.shorts = pickA(['#8e44ad', '#2c3e50', '#c0392b', '#5d6d7e', '#d35400']); o.socks = null; o.shoes = pickA(['#ecf0f1', '#6e2c00', '#222222']); }
  else if (r < 0.66) { o.chinelo = pickA(['#2980b9', '#f1c40f', '#ecf0f1', '#27ae60']); }
  if (Math.random() < 0.12) o.pattern = pickA(['listrado', 'horizontal']), o.shirt2 = '#ffffff';
  return o;
}

export class Character {
  constructor(o = {}) {
    const { shirt = '#e74c3c', skin = '#e0ac7e', hair = '#2b1d14', scale = 1, helmet = null } = o;
    let { shorts = '#2c3e50', shoes = '#222222', socks = null } = o;
    if (o.pants) { shorts = o.pants; socks = o.pants; }
    if (o.chinelo) { shoes = o.chinelo; socks = skin; }
    this.scale = scale;
    this.root = new THREE.Group();
    this.body = new THREE.Group();
    this.root.add(this.body);
    this.root.scale.setScalar(scale);
    this.cap = !!helmet;
    this.cols = {
      shirt: new THREE.Color(shirt), skin: new THREE.Color(skin), hair: new THREE.Color(helmet || hair),
      shorts: new THREE.Color(shorts), socks: new THREE.Color(socks || skin), shoes: new THREE.Color(shoes),
      shirt2: new THREE.Color(o.shirt2 || '#ffffff'),
    };
    this.kit = { pattern: PATTERNS[o.pattern] || 0, number: o.number || 0, flags: (o.regata ? F.regata : 0) | (o.mangaLonga ? F.mangaLonga : 0) | (o.luvas ? F.luvas : 0) | (o.capitao ? F.capitao : 0) | (o.saia ? F.saia : 0) };
    this.legs = []; this.arms = [];
    for (const side of [-1, 1]) {
      const leg = new THREE.Group(); leg.position.set(0.075 * side, 0.44, 0);
      this.body.add(leg); this.legs.push(leg);
      const arm = new THREE.Group(); arm.position.set(0.19 * side, 0.77, 0);
      this.body.add(arm); this.arms.push(arm);
    }
    this.slot = -1;
    this.disposed = false;
    CharacterBatch.add(this);
    // se o boneco sair e voltar para a cena, volta a ser desenhado
    this.root.addEventListener('added', () => { if (this.slot < 0 && !this.disposed) CharacterBatch.add(this); });
    this.heading = 0;
    this.moveSpeed = 0;
    this.phase = Math.random() * 6;
    this.action = null;
    this.pose = 'idle';
    this.t = Math.random() * 10;
    this.vel = new THREE.Vector2();
  }
  get pos() { return this.root.position; }
  setPos(x, z) { this.root.position.set(x, 0, z); }
  setShirt(color, kit) {
    this.cols.shirt.set(color);
    if (kit) {
      if (kit.shirt2) this.cols.shirt2.set(kit.shirt2);
      if (kit.pattern !== undefined) this.kit.pattern = PATTERNS[kit.pattern] || 0;
      if (kit.number !== undefined) this.kit.number = kit.number;
      if (kit.keeper !== undefined) this.kit.flags = kit.keeper ? (this.kit.flags | F.mangaLonga | F.luvas) : (this.kit.flags & ~(F.mangaLonga | F.luvas));
      if (kit.regata !== undefined) this.kit.flags = kit.regata ? this.kit.flags | F.regata : this.kit.flags & ~F.regata;
    }
    if (this.slot >= 0) CharacterBatch.paint(this);
  }
  // Move em direção ao alvo; retorna true ao chegar
  moveTo(x, z, speed, dt, stop = 0.08) {
    const p = this.root.position;
    const dx = x - p.x, dz = z - p.z;
    const d = Math.hypot(dx, dz);
    if (d <= stop || dt <= 0) {
      this.moveSpeed = lerp(this.moveSpeed, 0, Math.min(1, dt * 10));
      this.vel.set(0, 0);
      return d <= stop;
    }
    const step = Math.min(d, speed * dt);
    p.x += (dx / d) * step; p.z += (dz / d) * step;
    this.moveSpeed = step / dt;
    this.vel.set((dx / d) * this.moveSpeed, (dz / d) * this.moveSpeed);
    if (d > 0.02) this.heading = angleLerp(this.heading, Math.atan2(dx, dz), Math.min(1, dt * 12));
    return d - step <= stop;
  }
  faceTo(x, z, dt) {
    const p = this.root.position;
    this.heading = angleLerp(this.heading, Math.atan2(x - p.x, z - p.z), Math.min(1, dt * 8));
  }
  stop(dt) { this.moveSpeed = lerp(this.moveSpeed, 0, Math.min(1, dt * 8)); this.vel.set(0, 0); }
  play(name, dur = 0.4, dir = 0) { this.action = { name, t: 0, dur, dir }; }

  update(dt) {
    this.t += dt;
    const sp = this.moveSpeed / this.scale;
    const L = this.legs, A = this.arms;
    let legA = 0, bodyY = 0, lean = 0, roll = 0;
    if (sp > 0.05) {
      this.phase += dt * sp / 0.28;
      const amp = clamp(sp * 0.3, 0.2, 1.0);
      legA = Math.sin(this.phase) * amp;
      bodyY = Math.abs(Math.cos(this.phase)) * 0.04 * amp;
      lean = clamp(sp * 0.05, 0, 0.2);
    }
    L[0].rotation.x = legA; L[1].rotation.x = -legA;
    A[0].rotation.x = -legA * 0.9; A[1].rotation.x = legA * 0.9;
    A[0].rotation.z = 0; A[1].rotation.z = 0;
    const still = sp <= 0.05;
    switch (this.pose) {
      case 'sit':
        L[0].rotation.x = L[1].rotation.x = -1.35; bodyY = -0.13;
        A[0].rotation.x = A[1].rotation.x = -0.35; break;
      case 'work':
        if (still) { A[0].rotation.x = A[1].rotation.x = -0.8 + Math.sin(this.t * 6) * 0.55; lean = 0.35 + Math.sin(this.t * 6) * 0.1; }
        break;
      case 'cheer':
        if (still) {
          const k = Math.sin(this.t * 6);
          A[0].rotation.x = A[1].rotation.x = -2.6 + k * 0.25;
          A[0].rotation.z = -0.25; A[1].rotation.z = 0.25;
          bodyY = Math.max(0, k) * 0.1;
        }
        break;
      case 'clap':
        if (still) { A[0].rotation.x = A[1].rotation.x = -1.2; A[0].rotation.z = -0.5 + Math.abs(Math.sin(this.t * 9)) * 0.45; A[1].rotation.z = -A[0].rotation.z; }
        break;
      case 'photo':
        if (still) { A[0].rotation.x = A[1].rotation.x = -1.45; A[0].rotation.z = 0.32; A[1].rotation.z = -0.32; }
        break;
      case 'lift':
        if (still) {
          const k = Math.sin(this.t * 3.2);
          A[0].rotation.x = A[1].rotation.x = -2.95 + k * 0.1;
          A[0].rotation.z = -0.14; A[1].rotation.z = 0.14;
          bodyY = Math.max(0, k) * 0.07;
        }
        break;
      case 'hidden':
        break;
      default:
        if (still) { A[0].rotation.z = -0.06 - Math.sin(this.t * 1.7) * 0.03; A[1].rotation.z = -A[0].rotation.z; bodyY = Math.sin(this.t * 1.7) * 0.004; }
    }
    if (this.action) {
      const a = this.action; a.t += dt;
      const k = clamp(a.t / a.dur, 0, 1);
      if (a.name === 'kick') {
        L[1].rotation.x = k < 0.4 ? lerp(0, 0.95, k / 0.4) : lerp(0.95, -1.35, Math.min(1, (k - 0.4) / 0.3));
        L[0].rotation.x = 0.1;
        A[0].rotation.x = -0.7 * Math.sin(k * Math.PI); A[0].rotation.z = -0.5 * Math.sin(k * Math.PI);
        A[1].rotation.x = 0.5 * Math.sin(k * Math.PI);
        lean = -0.12;
      } else if (a.name === 'celebrate') {
        bodyY = Math.abs(Math.sin(a.t * 7)) * 0.3;
        A[0].rotation.x = A[1].rotation.x = -2.8;
        A[0].rotation.z = -0.3 + Math.sin(a.t * 12) * 0.25; A[1].rotation.z = 0.3 - Math.sin(a.t * 12) * 0.25;
        L[0].rotation.x = Math.sin(a.t * 14) * 0.3; L[1].rotation.x = -L[0].rotation.x;
      } else if (a.name === 'dive') {
        const fall = k < 0.7 ? Math.min(1, k * 4) : 1 - (k - 0.7) / 0.3;
        roll = -a.dir * 1.4 * fall;
        bodyY = Math.sin(Math.min(1, k * 2.5) * Math.PI) * 0.18 * (k < 0.7 ? 1 : 0);
        A[0].rotation.x = A[1].rotation.x = -2.9 * fall;
        L[0].rotation.x = 0.2; L[1].rotation.x = -0.2;
      } else if (a.name === 'throw') {
        A[0].rotation.x = A[1].rotation.x = k < 0.5 ? lerp(0, -2.9, k * 2) : lerp(-2.9, -1.1, (k - 0.5) * 2);
        lean = k < 0.5 ? -0.15 : 0.15;
      } else if (a.name === 'sad') {
        lean = 0.35; A[0].rotation.x = A[1].rotation.x = 0.2;
      } else if (a.name === 'jump') {
        bodyY = Math.sin(k * Math.PI) * 0.35; A[0].rotation.x = A[1].rotation.x = -1.5 * Math.sin(k * Math.PI);
      } else if (a.name === 'point') {
        A[1].rotation.x = -1.6; A[1].rotation.z = 0.2;
      }
      if (a.t >= a.dur) this.action = null;
    }
    this.body.position.y = bodyY;
    this.body.rotation.x = lean;
    this.body.rotation.z = roll;
    this.root.rotation.y = this.heading;
    this.root.visible = this.pose !== 'hidden';
  }
  dispose() {
    this.disposed = true;
    CharacterBatch.remove(this);
    this.root.removeFromParent();
    this.root.traverse((o) => { if (o.isMesh) o.geometry.dispose(); });
  }
}
