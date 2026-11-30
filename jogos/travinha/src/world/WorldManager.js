// Cena, luzes, ciclo dia/noite e o "bairro vivo" em volta (ruas, casas, carros, pedestres, nuvens)
import * as THREE from 'three';
import { LOTS, SIDEWALK_N, SIDEWALK_S, SKINS, HAIRS, CASUAL, LOT_FRONT, ANNEX_D, annexAccess, CT_ZONE } from '../config.js';
const inCT = (x, z, m = 0) => x > CT_ZONE.x0 - m && x < CT_ZONE.x1 + m && z > CT_ZONE.z0 - m && z < CT_ZONE.z1 + m;
import { mulberry32, clamp, lerp, smoothstep, rand, pick } from '../utils.js';
import { box, cyl, mat, mk, makeTree, makePalm, makeBush, makeHouse, makeShop, makeSchool, makeLampPost, makeCar, makeCloud, makeBench, makeFlowerBed, canvasTex, NIGHT, ico } from './Builders.js';
import { Character, CharacterBatch, casualLook } from './Character.js';
import { mergeStatic } from './Perf.js';
import { makeCasaBR, makePosteConcreto, makeFio, makeOrelhao, makeLombada, makeBueiro, makePipoca, makeViraLata, makeMoto, makePipa, makeBananeira, makeIpe } from './Bairro.js';

export const WORLD = { x0: -100, x1: 100, z0: -112, z1: 32 }; // ao norte (z < -50) fica a área do Estádio Oficial

const C = (h) => new THREE.Color(h);
const BUMPS = [-22, 28, 66]; // lombadas na rua principal
const _rot = new THREE.Matrix4(), _inv = new THREE.Matrix4(), _v = new THREE.Vector3(), _zero = new THREE.Vector3(), _up = new THREE.Vector3(0, 1, 0);
const _dir = new THREE.Vector3(), _p = new THREE.Vector3(), CORNERS = [[-1, -1], [1, -1], [1, 1], [-1, 1]];
const SKY = {
  night: [C('#0b1430'), C('#1d2b4f')],
  dusk: [C('#5f7fb8'), C('#f3b07a')],
  day: [C('#79b9e6'), C('#d9eef7')],
};

export class WorldManager {
  constructor(game, canvas) {
    this.game = game;
    const r = this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'high-performance' });
    // só aparelho de toque de verdade (notebook com janela pequena continua com qualidade de PC)
    const mobile = matchMedia('(pointer: coarse)').matches && !matchMedia('(any-pointer: fine)').matches;
    this.mobile = mobile;
    r.setPixelRatio(Math.min(window.devicePixelRatio, mobile ? 1.5 : 2));
    r.shadowMap.enabled = true;
    r.shadowMap.type = THREE.PCFSoftShadowMap;
    // cores de cinema: mais contraste e cor viva, sem custo de desempenho
    r.toneMapping = THREE.ACESFilmicToneMapping;
    r.toneMappingExposure = 1.15;
    r.setClearColor(0x000000, 0);
    this.scene = new THREE.Scene();
    CharacterBatch.init(this.scene);

    this.hemi = new THREE.HemisphereLight('#d6ecff', '#7a9a55', 1.0);
    this.scene.add(this.hemi);
    this.sun = new THREE.DirectionalLight('#fff1d6', 2.0);
    this.sun.castShadow = true;
    // sombra mais nítida no PC (o tamanho do mapa não muda o número de desenhos)
    const sm = this.mobile ? 1024 : Math.min(4096, r.capabilities.maxTextureSize);
    this.sun.shadow.mapSize.set(sm, sm);
    this.sun.shadow.bias = -0.0004;
    this.sun.shadow.normalBias = 0.03;
    this.sun.shadow.radius = 3;
    const sc = this.sun.shadow.camera; sc.near = 1; sc.far = 260;
    this.scene.add(this.sun, this.sun.target);
    this.sunDir = new THREE.Vector3(0.5, 1, 0.4).normalize();

    this.houses = [];
    this.clouds = []; this.cars = []; this.peds = []; this.swayers = []; this.streetLights = []; this.dogs = []; this.motos = []; this.kites = [];
    this.plantRng = mulberry32(4242);
    this.night = 0;
    this.skyTimer = 0;
    this.theme = game.cityTheme || 'bairro';
    this.waves = null;
    this.buildEnvironment();
    // tudo que não se mexe vira poucas malhas grandes
    this.static = new THREE.Group();
    const dyn = new Set([this.hemi, this.sun, this.sun.target, ...this.clouds, ...this.cars, ...this.peds.map((p) => p.root), ...this.streetLights, ...this.dogs, ...this.motos, ...this.kites]);
    for (const o of [...this.scene.children]) if (!dyn.has(o)) this.static.add(o);
    if (this.flag) this.flag.userData.noMerge = true;
    this.scene.add(this.static);
    this.mergedCount = mergeStatic(this.static);
    this.swayers = [];
    if (this.theme === 'serra') this.overcastBase = 0.15;
  }

  buildEnvironment() {
    const S = this.scene;
    const rng = mulberry32(20261119);
    const { x0, x1, z0, z1 } = WORLD;
    const W = x1 - x0, D = z1 - z0, cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;

    // Base da maquete: gramado no topo e camadas de terra nas laterais
    const grassTex = canvasTex(256, 256, (ctx, w, h) => {
      const pal = this.theme === 'praia' ? ['#9cbf62', '#a8c96c', '#b9c97a', '#93b85a', '#a3c46a'] : this.theme === 'serra' ? ['#5f8f4a', '#567f42', '#6a9a52', '#4f7a3f', '#62924c'] : ['#86b85c', '#7aae52', '#91c266', '#80b358', '#9ac96d'];
      ctx.fillStyle = pal[0]; ctx.fillRect(0, 0, w, h);
      for (let i = 0; i < 2600; i++) {
        ctx.fillStyle = pal[1 + (i % 4)];
        const s = 2 + Math.random() * 4; ctx.fillRect(Math.random() * w, Math.random() * h, s, s);
      }
    }, true);
    grassTex.repeat.set(W / 8, D / 8);
    const top = new THREE.MeshLambertMaterial({ map: grassTex });
    const side = mat('#8b5e3c');
    const ground = mk(new THREE.BoxGeometry(W, 0.8, D), [side, side, top, side, side, side], false, true);
    ground.position.set(cx, -0.4, cz); S.add(ground);
    this.ground = ground;
    const layers = [['#7a4f31', 2.2, 0.6], ['#684129', 2.0, 1.6], ['#563521', 1.8, 3.0], ['#46301f', 1.4, 5.0]];
    let y = -0.8;
    for (const [c, h, inset] of layers) {
      S.add(box(W - inset * 2, h, D - inset * 2, c, cx, y - h / 2, cz, false));
      y -= h;
    }
    // estratos claros na borda
    for (let i = 0; i < 40; i++) {
      const onX = rng() < 0.5;
      const len = 3 + rng() * 8;
      const yy = -1 - rng() * 2.6;
      if (onX) S.add(box(len, 0.25, 0.1, '#a07049', x0 + 5 + rng() * (W - 10), yy, z1 + 0.02 - 0.6 * (yy < -3 ? 1 : 0), false));
      else S.add(box(0.1, 0.25, len, '#a07049', x1 + 0.02, yy, z0 + 5 + rng() * (D - 10), false));
    }
    // pedras penduradas embaixo
    for (let i = 0; i < 26; i++) {
      const r = 1 + rng() * 2.4;
      const rock = ico(r, rng() < 0.5 ? '#4a3322' : '#5a3c27');
      rock.position.set(x0 + 10 + rng() * (W - 20), y - r * 0.4, z0 + 8 + rng() * (D - 16));
      rock.scale.y = 1.4; rock.castShadow = false; S.add(rock);
    }
    // gramado pendendo na borda
    for (let x = x0; x < x1; x += 1.2 + rng()) {
      const b = ico(0.35 + rng() * 0.3, rng() < 0.5 ? '#6ea84b' : '#5d9a41');
      b.position.set(x, -0.15, z1 + 0.05); b.scale.set(1, 0.55, 0.5); S.add(b);
    }

    // Rua principal
    S.add(box(W, 0.06, 6, '#5b6169', cx, 0.03, 0, false));
    for (let x = x0 + 2; x < x1; x += 4) S.add(box(1.6, 0.07, 0.14, '#f1e6b8', x, 0.04, 0, false));
    for (const zz of [SIDEWALK_N, SIDEWALK_S]) {
      S.add(box(W, 0.16, 2.6, '#ddd6c8', cx, 0.08, zz, false));
      for (let x = x0; x < x1; x += 1.3) S.add(box(0.04, 0.165, 2.6, '#cbc3b4', x, 0.08, zz, false));
      // meio-fio pintado de amarelo e branco
      const cz2 = zz + (zz < 0 ? 1.3 : -1.3);
      for (let x = x0, k = 0; x < x1; x += 1, k++) S.add(box(1, 0.2, 0.2, k % 2 ? '#f2f0ea' : '#f2c94c', x + 0.5, 0.1, cz2, false));
    }
    // Ruas laterais
    for (const sx of [-42, 42]) {
      S.add(box(5, 0.06, 44, '#5b6169', sx, 0.031, -26, false));
      for (let z = -6; z > -48; z -= 4) S.add(box(0.14, 0.07, 1.6, '#f1e6b8', sx, 0.04, z, false));
      for (let i = 0; i < 6; i++) S.add(box(0.5, 0.075, 4.6, '#f4f4f0', sx - 2 + i * 0.8, 0.04, 0, false));
    }

    if (this.theme === 'praia') this.buildBeach(rng);
    else {
    // Lado sul: praça, escola, lojas e casas
    const plazaX = 0;
    S.add(box(16, 0.1, 10, '#e6dece', plazaX, 0.05, 12, false));
    for (let i = -7; i <= 7; i += 1) S.add(box(0.03, 0.105, 10, '#d6cdb9', plazaX + i, 0.05, 12, false));
    const fountain = new THREE.Group();
    fountain.add(cyl(1.6, 1.7, 0.45, 12, '#cfc8b8', 0, 0.22, 0));
    fountain.add(cyl(1.35, 1.35, 0.1, 12, '#6fb6d6', 0, 0.42, 0));
    fountain.add(cyl(0.2, 0.25, 0.9, 8, '#cfc8b8', 0, 0.8, 0));
    fountain.position.set(plazaX, 0, 12); S.add(fountain);
    for (const [bx, bz, ry] of [[-4.5, 12, Math.PI / 2], [4.5, 12, -Math.PI / 2], [0, 15.5, Math.PI]]) {
      const b = makeBench(1.8); b.position.set(plazaX + bx, 0.1, bz); b.rotation.y = ry; S.add(b);
    }
    for (const [tx, tz] of [[-6.5, 8.5], [6.5, 8.5], [-6.5, 15.5], [6.5, 15.5]]) this.addTree(rng, plazaX + tx, tz, 1.1);
    for (const [fx, fz] of [[-3, 8.6], [3, 8.6]]) { const f = makeFlowerBed(rng, 2, 0.8); f.position.set(plazaX + fx, 0.1, fz); S.add(f); }
    const pip = makePipoca(); pip.position.set(plazaX + 5.2, 0.1, 9.6); pip.rotation.y = 0.4; S.add(pip);
    // orelhões na calçada sul
    for (const ox of [-26, 16.5, 61]) { const o = makeOrelhao(); o.position.set(ox, 0.16, SIDEWALK_S + 0.75); S.add(o); }

    const school = makeSchool(); school.position.set(24, 0, 12); school.rotation.y = Math.PI; S.add(school);
    this.flag = school.userData.flag;
    const shops = [[-17, 'PADARIA', '#d9822b'], [-31, 'MERCADO', '#2f8f5b'], [52, 'FARMÁCIA', '#2f6fb5'], [-56, 'SORVETES', '#e2557a']];
    for (const [sx, label, color] of shops) {
      const s = makeShop(rng, label, color); s.position.set(sx, 0, 8.6); s.rotation.y = Math.PI; S.add(s);
    }
    const busy = [[-9, 9], [9, 35], [-35, -13], [48, 56], [-60, -52], [17, 31]];
    const free = (x) => !busy.some(([a, b]) => x > a - 2.5 && x < b + 2.5) && Math.abs(Math.abs(x) - 42) > 4;
    for (let x = x0 + 4; x < x1 - 3; x += 6 + rng() * 2.5) {
      if (!free(x)) continue;
      const h = makeCasaBR(rng); h.position.set(x, 0, 9.6 + rng() * 1.2); h.rotation.y = Math.PI; S.add(h); this.houses.push(h);
      if (rng() < 0.6) this.addTree(rng, x + 2.6, 13 + rng() * 2, 0.9);
    }
    for (let x = x0 + 5; x < x1 - 4; x += 7 + rng() * 3) {
      if (Math.abs(x - 24) < 7) continue;
      const h = makeCasaBR(rng); h.position.set(x, 0, 19 + rng() * 2); h.rotation.y = Math.PI; S.add(h);
    }
    // vegetação densa no fundo sul
    for (let i = 0; i < 90; i++) this.addTree(rng, x0 + 2 + rng() * (W - 4), 24 + rng() * 7, 0.8 + rng() * 0.6);
    for (let i = 0; i < 60; i++) { const b = makeBush(rng); b.position.set(x0 + 2 + rng() * (W - 4), 0, 16.5 + rng() * 14); S.add(b); }

    }
    if (this.theme === 'serra') {
      for (let i = 0; i < 9; i++) {
        const h = 10 + rng() * 10, r = 12 + rng() * 8;
        if (i === 5 || i === 6) continue; // montanha não cai em cima do CT
        const m = mk(new THREE.ConeGeometry(r, h, 7), mat(i % 2 ? '#5d7a5a' : '#6b8466'), true, true);
        m.position.set(x0 + 10 + i * (W - 20) / 8, h / 2 - 1, z0 + 4); S.add(m);
        const cap = mk(new THREE.ConeGeometry(r * 0.32, h * 0.3, 7), mat('#f4f6f8'), false, true); cap.position.set(m.position.x, h - 1 - h * 0.15, m.position.z); S.add(cap);
      }
    }
    // Lado norte, atrás dos lotes: bosque
    // faixa reservada atrás de cada lote para a ampliação do terreno
    const inAnnex = (x, z, m) => LOTS.some((l) => Math.abs(x - l.cx) < l.w / 2 + m && z > LOT_FRONT - l.d - ANNEX_D - m && z < LOT_FRONT - l.d + 0.5);
    for (let i = 0; i < 230; i++) {
      const x = x0 + 2 + rng() * (W - 4), z = -31 - rng() * 18;
      if (Math.abs(Math.abs(x) - 42) < 3.5) continue;
      if (inAnnex(x, z, 1.4) || inCT(x, z, 1.6)) continue;
      this.addTree(rng, x, z, 0.85 + rng() * 0.7);
    }
    for (let i = 0; i < 80; i++) {
      const x = x0 + 2 + rng() * (W - 4), z = -29.5 - rng() * 19;
      if (Math.abs(Math.abs(x) - 42) < 3.5) continue;
      if (inAnnex(x, z, 0.8) || inCT(x, z, 0.8)) continue;
      const b = makeBush(rng); b.position.set(x, 0, z); S.add(b);
    }
    // pequenos arbustos entre os lotes e nas pontas
    for (let i = 0; i < 50; i++) {
      const x = pick([-14, 14.5, -40, 40, -80, 80, -95, 95]) + (rng() - 0.5) * 2.5, z = -7 - rng() * 21;
      if (LOTS.some((l) => Math.abs(x - l.cx) < l.w / 2 + 0.5 && z < -5.4 && z > -5.6 - l.d - ANNEX_D - 0.5)) continue; // lote + ampliação
      if (LOTS.some((l) => { const A = annexAccess(l); return Math.abs(x - (l.cx + A.laneX)) < 1.6 && z > LOT_FRONT - l.d - ANNEX_D - 0.5; })) continue; // caminho da área de lazer
      if (x > -15.4 && x < -11.6 && z > -26) continue; // alameda do legado
      if (Math.abs(Math.abs(x) - 42) < 3.2) continue;
      if (rng() < 0.5) this.addTree(rng, x, z, 0.8 + rng() * 0.4); else { const b = makeBush(rng); b.position.set(x, 0, z); S.add(b); }
    }

    // Postes de luz
    const entrances = LOTS.map((l) => l.cx);
    let li = 0;
    const polesN = [], polesS = [];
    for (let x = x0 + 6; x < x1 - 2; x += 13) {
      for (const [zz, ry] of [[SIDEWALK_N - 1.0, -Math.PI / 2], [SIDEWALK_S + 1.0, Math.PI / 2]]) {
        if (zz < 0 && entrances.some((e) => Math.abs(e - x) < 2.5)) continue;
        if (Math.abs(Math.abs(x) - 42) < 3.5) continue;
        const p = makePosteConcreto(); p.position.set(x, 0.16, zz); p.rotation.y = ry; S.add(p);
        (zz < 0 ? polesN : polesS).push(x);
        if (li++ % 2 === 0) {
          const L = new THREE.PointLight('#ffd89a', 0, 14, 1.2);
          L.position.set(x, 3.0, zz + (zz < 0 ? 0.85 : -0.85)); S.add(L); this.streetLights.push(L);
        }
      }
    }

    // fiação entre os postes (3 fios por vão)
    for (const [list, zz] of [[polesN, SIDEWALK_N - 1.0], [polesS, SIDEWALK_S + 1.0]]) {
      for (let i = 0; i < list.length - 1; i++) {
        const a = list[i], b = list[i + 1];
        if (b - a > 30) continue;
        for (const [dy, dz] of [[4.86, -0.5], [4.86, 0.5], [4.5, 0]]) S.add(makeFio(new THREE.Vector3(a, dy + 0.16, zz + dz), new THREE.Vector3(b, dy + 0.16, zz + dz), 0.45 + Math.abs(dz) * 0.1));
      }
    }
    // lombadas e bueiros na rua principal
    for (const lx of BUMPS) { const l = makeLombada(6); l.position.set(lx, 0, 0); S.add(l); }
    for (let x = x0 + 9; x < x1 - 5; x += 17) for (const bz of [-2.7, 2.7]) { if (Math.abs(Math.abs(x) - 42) < 4) continue; const b = makeBueiro(); b.position.set(x + (bz > 0 ? 6 : 0), 0.06, bz); S.add(b); }

    // Nuvens
    for (let i = 0; i < 9; i++) {
      const c = makeCloud(rng); c.position.set(x0 + rng() * W, 20 + rng() * 6, z0 + rng() * D); c.userData.v = 0.6 + rng() * 0.6;
      S.add(c); this.clouds.push(c);
    }
    // Carros
    const carColors = ['#e74c3c', '#3498db', '#f1c40f', '#ecf0f1', '#2ecc71', '#9b59b6', '#e67e22', '#34495e'];
    for (let i = 0; i < 7; i++) {
      const car = makeCar(carColors[i % carColors.length]);
      const dir = i % 2 ? 1 : -1;
      car.position.set(x0 + rng() * W, 0.06, dir * 1.5);
      car.rotation.y = dir > 0 ? Math.PI : 0;
      car.userData = { dir: -dir, v: 4 + rng() * 3 };
      S.add(car); this.cars.push(car);
    }
    // Entregadores de moto
    for (let i = 0; i < 4; i++) {
      const m = makeMoto();
      const dir = i % 2 ? 1 : -1;
      m.position.set(x0 + rng() * W, 0.06, dir * 1.2);
      m.rotation.y = dir > 0 ? Math.PI : 0;
      // só metade dos entregadores é "do grau": de vez em quando empinam a moto
      m.userData = { dir: -dir, v: 6 + rng() * 2.5, bx: m.position.x, grau: i >= 2, wait: 2 + rng() * 6, t: 0, dur: 0, tilt: 0 };
      const r = new Character({ shirt: pick(['#f39c12', '#e74c3c', '#27ae60', '#2980b9']), pants: '#2c3e50', skin: pick(SKINS), helmet: pick(['#ffffff', '#111111', '#e74c3c', '#f1c40f']) });
      r.pose = 'sit'; r.heading = Math.PI / 2; r.root.position.set(-0.12, 0.38, 0);
      m.add(r.root); m.userData.rider = r;
      S.add(m); this.motos.push(m);
    }
    // Vira-latas passeando pelas calçadas
    if (this.theme !== 'praia') for (let i = 0; i < 3; i++) {
      const d = makeViraLata(rng);
      const z = (i % 2 ? SIDEWALK_N : SIDEWALK_S) + (rng() - 0.5) * 1.2;
      d.position.set(x0 + 10 + rng() * (W - 20), 0.16, z);
      const u = d.userData; u.z = z; u.dir = rng() < 0.5 ? 1 : -1; u.v = 0.9 + rng() * 0.5; u.pause = 0; u.ph = rng() * 6;
      d.rotation.y = u.dir > 0 ? 0 : Math.PI;
      d.traverse((o) => { if (o.isMesh) o.castShadow = o.geometry.parameters?.width > 0.3; });
      S.add(d); this.dogs.push(d);
    }
    // Pipas no céu
    const pc = [['#e74c3c', '#f1c40f'], ['#3498db', '#ffffff'], ['#27ae60', '#f39c12'], ['#8e44ad', '#ecf0f1'], ['#e84393', '#2c3e50']];
    for (let i = 0; i < 5; i++) {
      const k = makePipa(...pc[i]);
      const n = i < 3;
      k.position.set(x0 + 20 + rng() * (W - 40), 9 + rng() * 3, n ? -34 - rng() * 8 : 18 + rng() * 8);
      k.userData = { base: k.position.clone(), ph: rng() * 6 };
      mergeStatic(k);
      S.add(k); this.kites.push(k);
    }
    // Pedestres
    for (let i = 0; i < 12; i++) {
      const ch = new Character(casualLook({ shirt: pick(CASUAL), shorts: pick(['#3b4a5a', '#6b5b4b', '#2c3e50', '#8e7f6f']), skin: pick(SKINS), hair: pick(HAIRS), scale: 0.85 + Math.random() * 0.2 }));
      const z = (i % 2 ? SIDEWALK_N : SIDEWALK_S) + rand(-0.6, 0.6);
      ch.setPos(rand(x0 + 4, x1 - 4), z);
      ch.root.position.y = 0.16;
      ch.userData = { z, dir: Math.random() < 0.5 ? 1 : -1, v: rand(0.9, 1.4), pause: 0 };
      S.add(ch.root); this.peds.push(ch);
    }
  }
  addTree(rng, x, z, s) {
    if (this.theme === 'bairro') {
      const r = this.plantRng();
      if (r < 0.1) { const b = makeBananeira(this.plantRng, s * 1.05); b.position.set(x, 0, z); b.rotation.y = this.plantRng() * 6; this.scene.add(b); return b; }
      if (r < 0.17) { const t = makeIpe(this.plantRng, s); t.position.set(x, 0, z); t.rotation.y = this.plantRng() * 6; this.scene.add(t); return t; }
    }
    const force = this.theme === 'serra' ? 'pine' : this.theme === 'praia' && rng() < 0.6 ? 'palm' : null;
    const t = makeTree(rng, s, force); t.position.set(x, 0, z); this.scene.add(t); this.swayers.push(t); return t;
  }

  // Praia no lado sul: areia, mar, coqueiros, quiosques e guarda-sóis
  buildBeach(rng) {
    const S = this.scene;
    const { x0, x1, z1 } = WORLD;
    const W = x1 - x0, cx = (x0 + x1) / 2;
    S.add(box(W, 0.1, 26, '#efd9a0', cx, 0.04, 6 + 13, false));
    const sea = mk(new THREE.PlaneGeometry(W, 12, 40, 6), new THREE.MeshLambertMaterial({ color: '#3fa7d6', transparent: true, opacity: 0.88, flatShading: true }), false, true);
    sea.rotation.x = -Math.PI / 2; sea.position.set(cx, 0.17, z1 - 6); S.add(sea); this.waves = sea;
    S.add(box(W, 0.06, 1.2, '#ffffff', cx, 0.11, z1 - 12.4, false));
    const kiosks = [[-60, 'QUIOSQUE', '#1abc9c'], [-20, 'ÁGUA DE COCO', '#27ae60'], [24, 'PASTEL', '#e67e22'], [60, 'SORVETES', '#e2557a']];
    for (const [x, label, color] of kiosks) { const k = makeShop(rng, label, color); k.position.set(x, 0, 9); k.rotation.y = Math.PI; k.scale.setScalar(0.8); S.add(k); }
    const umb = ['#e74c3c', '#f1c40f', '#3498db', '#2ecc71', '#ff7eb6'];
    for (let i = 0; i < 40; i++) {
      const x = x0 + 4 + rng() * (W - 8), z = 13 + rng() * 5;
      if ([-36, 32, 72].some((c) => Math.abs(x - c) < (c === 72 ? 7.5 : 5))) continue; // quadras da areia
      const g = new THREE.Group();
      g.add(cyl(0.03, 0.03, 1.6, 5, '#dddddd', 0, 0.8, 0));
      const top = mk(new THREE.ConeGeometry(0.9, 0.4, 8), mat(umb[i % umb.length])); top.position.y = 1.7; g.add(top);
      g.add(box(0.5, 0.05, 1.2, '#ffffff', 0.6, 0.12, 0.2));
      g.position.set(x, 0, z); S.add(g);
    }
    for (let i = 0; i < 45; i++) { const t = makePalm(rng, 0.9 + rng() * 0.4); t.position.set(x0 + 2 + rng() * (W - 4), 0, 8 + rng() * 4); t.rotation.y = rng() * 6; S.add(t); this.swayers.push(t); }
  }
  // Ciclo dia/noite
  setTime(minuteOfDay) {
    const h = minuteOfDay / 60;
    const ang = ((h - 6) / 12) * Math.PI;
    const elev = Math.sin(ang);
    const day = smoothstep(-0.15, 0.3, elev);
    const dusk = clamp(1 - Math.abs(elev) / 0.4, 0, 1) * (h > 4 && h < 21 ? 1 : 0);
    this.dayFactor = day;
    // sol um pouco mais baixo: sombras mais compridas dão volume à cena
    if (elev > -0.05) this.sunDir.set(-Math.cos(ang) * 0.75, Math.max(0.25, elev) * 0.82, 0.55).normalize();
    else this.sunDir.set(0.35, 1, 0.45).normalize();
    const ov = Math.max(this.overcast || 0, this.overcastBase || 0);
    this.sun.intensity = lerp(0.45, 2.9, day) * (1 - ov * 0.6);
    this.sun.color.set('#9fb3ff').lerp(C('#fff1d6'), day).lerp(C('#ffb36b'), dusk * 0.55);
    this.hemi.intensity = lerp(0.5, 0.8, day);
    this.hemi.color.set('#3d4f7d').lerp(C('#d6ecff'), day);
    this.hemi.groundColor.set('#26341f').lerp(C('#7a9a55'), day);
    const n = 1 - smoothstep(0.25, 0.6, day);
    this.night = n;
    NIGHT.window.emissiveIntensity = n * 0.9;
    NIGHT.bulb.emissiveIntensity = n * 1.4;
    NIGHT.headlight.emissiveIntensity = n * 1.5;
    for (const L of this.streetLights) L.intensity = n * 6;
    // céu
    this.skyTimer -= 1;
    if (this.skyTimer <= 0) {
      this.skyTimer = 10;
      const topC = SKY.night[0].clone().lerp(SKY.day[0], day).lerp(SKY.dusk[0], dusk * 0.5);
      const botC = SKY.night[1].clone().lerp(SKY.day[1], day).lerp(SKY.dusk[1], dusk * 0.7);
      if (ov > 0) { const gray = C('#7f8b96').lerp(SKY.night[0], 1 - day); topC.lerp(gray, ov * 0.8); botC.lerp(C('#b3bcc4').lerp(SKY.night[1], 1 - day), ov * 0.8); }
      this.skyColors = ['#' + topC.getHexString(), '#' + botC.getHexString()];
      document.body.style.background = `linear-gradient(180deg, #${topC.getHexString()} 0%, #${botC.getHexString()} 100%)`;
    }
  }

  update(dt, realDt, target, viewSize, cam) {
    const t = performance.now() / 1000;
    for (const c of this.clouds) {
      c.position.x += c.userData.v * realDt;
      if (c.position.x > WORLD.x1 + 30) c.position.x = WORLD.x0 - 30;
    }
    for (const car of this.cars) {
      car.position.x += car.userData.dir * car.userData.v * realDt;
      if (car.position.x > WORLD.x1 + 4) car.position.x = WORLD.x0 - 4;
      if (car.position.x < WORLD.x0 - 4) car.position.x = WORLD.x1 + 4;
    }
    for (const m of this.motos) {
      const u = m.userData;
      u.bx += u.dir * u.v * realDt;
      if (u.bx > WORLD.x1 + 4) u.bx = WORLD.x0 - 4;
      if (u.bx < WORLD.x0 - 4) u.bx = WORLD.x1 + 4;
      // lombada: a moto dá uma subidinha
      let bump = 0;
      for (const lx of BUMPS) { const d = Math.abs(u.bx - lx); if (d < 0.6) bump = Math.max(bump, Math.cos((d / 0.6) * Math.PI / 2) * 0.12); }
      // grau: sobe a frente, segura um tempo balançando e desce
      let target = 0;
      if (u.grau) {
        if (u.dur > 0) {
          u.dur -= realDt; u.t += realDt;
          target = 0.62 + Math.sin(u.t * 3.1) * 0.07;
          if (bump > 0) u.dur = 0; // na lombada ele desce
        } else if ((u.wait -= realDt) <= 0) { u.dur = 1.8 + Math.random() * 2.2; u.t = 0; u.wait = 6 + Math.random() * 10; }
      }
      u.tilt += (target - u.tilt) * Math.min(1, realDt * (target > u.tilt ? 5 : 7));
      // gira em volta da roda de trás (x local -0.52)
      const a = u.tilt, R = 0.52;
      m.rotation.z = a;
      m.position.x = u.bx + u.dir * (R * Math.cos(a) - R);
      m.position.y = 0.06 + bump + R * Math.sin(a);
      const r = u.rider; r.update(realDt); r.arms[0].rotation.x = r.arms[1].rotation.x = -1.25 - a * 0.6;
    }
    for (const d of this.dogs) {
      const u = d.userData;
      u.ph += realDt * 9;
      if (u.pause > 0) {
        u.pause -= realDt;
        u.tail.rotation.y = Math.sin(u.ph * 1.6) * 0.6; // abanando o rabo
        for (const l of u.legs) l.rotation.z = 0;
      } else {
        d.position.x += u.dir * u.v * realDt;
        for (let i = 0; i < 4; i++) u.legs[i].rotation.z = Math.sin(u.ph + (i % 2 ? Math.PI : 0) + (i > 1 ? Math.PI / 2 : 0)) * 0.5;
        u.body.position.y = Math.abs(Math.sin(u.ph)) * 0.02;
        u.tail.rotation.y = Math.sin(u.ph * 0.5) * 0.3;
        if (d.position.x > WORLD.x1 - 6) u.dir = -1;
        if (d.position.x < WORLD.x0 + 6) u.dir = 1;
        if (Math.random() < realDt * 0.06) u.pause = rand(1.5, 5);
        if (Math.random() < realDt * 0.015) u.dir *= -1;
      }
      d.rotation.y = u.dir > 0 ? 0 : Math.PI;
    }
    for (const k of this.kites) {
      const u = k.userData;
      k.position.set(u.base.x + Math.sin(t * 0.5 + u.ph) * 1.2, u.base.y + Math.sin(t * 0.9 + u.ph) * 0.5, u.base.z);
      k.rotation.set(Math.sin(t * 1.3 + u.ph) * 0.15, Math.PI / 4, Math.sin(t * 0.8 + u.ph) * 0.35);
    }
    for (const p of this.peds) {
      const u = p.userData;
      if (u.pause > 0) { u.pause -= realDt; p.stop(realDt); }
      else {
        p.moveTo(p.pos.x + u.dir * 2, u.z, u.v, realDt, 0);
        p.root.position.y = 0.16;
        if (p.pos.x > WORLD.x1 - 3) u.dir = -1;
        if (p.pos.x < WORLD.x0 + 3) u.dir = 1;
        if (Math.random() < realDt * 0.03) u.pause = rand(1, 4);
        if (Math.random() < realDt * 0.01) u.dir *= -1;
      }
      p.update(realDt);
    }
    for (const s of this.swayers) s.rotation.z = Math.sin(t * 1.3 + s.userData.sway) * 0.025;
    if (this.waves) this.waves.position.y = 0.17 + Math.sin(t * 0.8) * 0.03; // sempre acima da areia (topo em 0.09)
    if (this.flag) this.flag.rotation.y = Math.sin(t * 3) * 0.25;

    // sombra acompanha a câmera: o quadrado da sombra precisa cobrir os 4 cantos da tela
    _rot.lookAt(this.sunDir, _zero, _up); // mesma orientação da câmera de sombra
    _inv.copy(_rot).transpose();
    _v.copy(target).applyMatrix4(_inv);
    let ext = viewSize * 0.85;
    if (cam) {
      _dir.set(0, 0, -1).transformDirection(cam.matrixWorld);
      if (Math.abs(_dir.y) > 0.05) for (const [nx, ny] of CORNERS) {
        _p.set(nx, ny, 0).unproject(cam);
        _p.addScaledVector(_dir, -_p.y / _dir.y).applyMatrix4(_inv); // ponto do chão no canto, visto pelo sol
        ext = Math.max(ext, Math.abs(_p.x - _v.x), Math.abs(_p.y - _v.y));
      }
    }
    ext = clamp(Math.ceil((ext + 4) / 4) * 4, 22, 130); // de 4 em 4: não muda a cada quadro
    const sc = this.sun.shadow.camera;
    if (sc.right !== ext) { sc.left = -ext; sc.right = ext; sc.top = ext; sc.bottom = -ext; sc.updateProjectionMatrix(); }
    // prende a sombra à grade de pixels do mapa: a sombra não tremula quando a câmera anda
    const snap = (2 * ext) / this.sun.shadow.mapSize.x;
    _v.x = Math.round(_v.x / snap) * snap; _v.y = Math.round(_v.y / snap) * snap;
    _v.applyMatrix4(_rot);
    this.sun.target.position.copy(_v);
    this.sun.position.copy(_v).addScaledVector(this.sunDir, 120);
  }
}
