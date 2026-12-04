// Terrenos (lotes): visual de cada lote conforme a etapa de construção e o nível do campo
import * as THREE from 'three';
import { LOTS, LOT_BY_ID, ITEMS, ANNEX_D, annexAccess } from '../config.js';
import { mulberry32, hashStr, fmtMoney } from '../utils.js';
import { mergeStatic } from './Perf.js';
import {
  box, boxGeo, mk, mat, makeRock, makeBush, makeTuft, makeTrash, makeTree, makeSaleSign, makeGoal, makeFieldTexture,
  makeFenceRect, fenceSegment, canvasTex, makeBench, makeCoveredBench, makeLightTower, makeLockerRoom, makeStand, makeBin, makeWater,
  makeFlowerBed, makeWearTexture, makeTiers, makeBuilding, makeParking, makeScoreboard, makeLampPost, makeFloodlight, makeSnackBar, makeDrinkMachine, makeIceCreamCart, makeBanner, NIGHT,
} from './Builders.js';

// Geometria de referência de um lote (coordenadas relativas ao centro do lote)
export function lotLayout(def) {
  const hw = def.w / 2, hd = def.d / 2, hl = def.fw / 2, hf = def.fd / 2;
  const m = hd - hf; // faixa entre campo e borda do lote
  return {
    hw, hd, hl, hf, m,
    benches: [[-hl * 0.5, hf + m * 0.5], [hl * 0.5, hf + m * 0.5]],
    locker: { x: -hw + 2.6, z: hf + m * 0.5, w: 4, d: Math.min(2.2, m - 0.6) },
    towers: [[-hl - 0.9, -hf - 0.9], [hl + 0.9, -hf - 0.9], [-hl - 0.9, hf + 0.9], [hl + 0.9, hf + 0.9]],
    stand: { x: 0, z: -(hf + m * 0.5), w: Math.min(hl * 1.2, 14), d: Math.min(m - 0.6, 2.4) },
  };
}

// praça de entrada (coordenadas locais do lote): bar do clube no canto da frente, perto da câmera,
// virado para a rua, com mesinhas do lado; o mural fica ao lado da entrada (o arco do campeonato usa a entrada)
export function plazaLayout(def, level) {
  const L = lotLayout(def);
  if (level >= 5) {
    // no estádio: no canto livre entre a arquibancada da frente e a lateral
    const x = L.hl + 1 + (L.hw - L.hl - 1) / 2 - 0.35, z = L.hf + 1 + (L.hd - L.hf - 1) / 2 - 0.1;
    // mural pendurado na fachada da arquibancada da frente, virado para a rua
    const fl = L.hl + 1 - 2;
    return { bar: { x, z, s: 0.78 }, tables: [], area: { x0: L.hl + 0.9, x1: L.hw, z0: L.hf + 1, z1: L.hd }, mural: { x: 2 + fl / 2, z: L.hd + 0.26, wall: true }, trophy: { x: -(2 + fl / 2), z: L.hd + 0.12, wall: true, lo: -(L.hl + 1) + 1.2, hi: -3.2 } };
  }
  const bx = L.hw - 1.9, bz = L.hd - 1.2;
  return {
    bar: { x: bx, z: bz, s: 1 },
    tables: [[bx - 2.4, L.hd - 1.0], [bx - 3.6, L.hd - 1.0]],
    area: { x0: bx - 4.5, x1: L.hw, z0: L.hd - 2.3, z1: L.hd },
    mural: { x: 4.2, z: L.hd - 0.35, wall: false },
    trophy: { x: -4.2, z: L.hd - 0.6, wall: false, lo: -6.3, hi: -3.2 }, // vitrine de troféus, espelhando o mural
  };
}

export function itemFootprint(type, rot) {
  const it = ITEMS[type];
  return rot % 2 ? [it.d, it.w] : [it.w, it.d];
}

export function buildItemMesh(type) {
  const rng = mulberry32(Math.floor(Math.random() * 1e9));
  switch (type) {
    case 'tree': return makeTree(rng, 1.0);
    case 'flowers': return makeFlowerBed(rng, 0.9, 0.9);
    case 'bench': return makeBench(1.8);
    case 'bin': return makeBin();
    case 'water': return makeWater();
    case 'lamp': return makeLampPost();
    case 'flood': return makeFloodlight();
    case 'snack': return makeSnackBar();
    case 'bleacher': return makeStand(4, 1.8);
    case 'drinks': return makeDrinkMachine();
    case 'icecream': return makeIceCreamCart();
    case 'store': { const cl = window.game?.state?.club; return makeBuilding('LOJA ' + (cl ? cl.name.toUpperCase() : 'DO CLUBE'), cl ? cl.colors[0] : '#2f7a4b', 2.8, 1.8, 2.2); }
    default: return box(1, 1, 1, '#ff00ff');
  }
}

class LotView {
  constructor(game, def) {
    this.game = game;
    this.def = def;
    this.L = lotLayout(def);
    this.root = new THREE.Group();
    this.root.position.set(def.cx, 0, def.cz);
    game.world.scene.add(this.root);
    this.dyn = new THREE.Group();
    this.root.add(this.dyn);
    this.fieldLights = [];
    this.popGoals = 0;
    this.buildBorder();
  }
  get st() { return this.game.state.lots[this.def.id]; }

  buildBorder() {
    const { hw, hd } = this.L;
    const g = new THREE.Group();
    this.borderMat = new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.3, depthWrite: false });
    const t = 0.16;
    for (const [w, d, x, z] of [[hw * 2, t, 0, hd], [hw * 2, t, 0, -hd], [t, hd * 2, hw, 0], [t, hd * 2, -hw, 0]]) {
      const p = new THREE.Mesh(new THREE.PlaneGeometry(w, d), this.borderMat);
      p.rotation.x = -Math.PI / 2; p.position.set(x, 0.07, z); g.add(p);
    }
    this.root.add(g);
    this.border = g;
  }
  setHighlight(kind) {
    const m = this.borderMat;
    if (kind === 'selected') { m.color.set('#ffd34d'); m.opacity = 0.95; }
    else if (kind === 'hover') { m.color.set('#ffffff'); m.opacity = 0.75; }
    else { m.color.set('#ffffff'); m.opacity = this.st.owned ? 0.12 : 0.35; }
  }

  clear() {
    this.dyn.traverse((o) => {
      if (o.isMesh && o.userData.ownsTex) { o.material.map?.dispose(); o.material.dispose(); }
    });
    this.dyn.clear();
    for (const l of this.fieldLights) l.removeFromParent();
    this.fieldLights = [];
    this.debris = [];
    this.surface = null;
    this.goalGroup = null;
    this.wear = null;
    this.arenaSeats = null;
    this.scoreboard = null;
    this.complex = null;
    this.locker = null;
    this.stand = null;
  }

  rebuild() {
    this.clear();
    const rival = this.game.state.rival?.lot === this.def.id;
    const s = rival ? { ...this.st, owned: true, cleared: true, soil: true, goals: true, nets: true, lines: true, opened: false, level: 2, job: null } : this.st;
    const def = this.def, L = this.L, D = this.dyn;
    if (rival) {
      const sign = makeSaleSign(this.game.state.rival.name.toUpperCase());
      sign.position.set(-L.hw + 2.5, 0, L.hd - 0.6); D.add(sign);
    }
    const rng = mulberry32(hashStr(def.id));
    // chão do lote
    const groundColor = !s.owned || !s.cleared ? '#7aa653' : '#8cbd61';
    const g = mk(new THREE.PlaneGeometry(def.w, def.d), mat(groundColor), false, true);
    g.rotation.x = -Math.PI / 2; g.position.y = 0.012; D.add(g);
    // ampliação nos fundos: chão, cerca em volta e marcos nos cantos
    const annex = s.upg?.anexo && !rival;
    if (annex) {
      const ag = mk(new THREE.PlaneGeometry(def.w, ANNEX_D), mat('#86b85c'), false, true);
      ag.rotation.x = -Math.PI / 2; ag.position.set(0, 0.012, -(L.hd + ANNEX_D / 2)); D.add(ag);
      const af = new THREE.Group(), hw = L.hw - 0.25, z0 = -L.hd, z1 = -(L.hd + ANNEX_D - 0.25);
      const A = annexAccess(def), gz = A.gateZ, gx = A.side * hw;
      // lado do portão: cerca com abertura no meio
      fenceSegment(af, -gx, z0, -gx, z1, 'wood');
      fenceSegment(af, gx, z0, gx, gz + 0.95, 'wood'); fenceSegment(af, gx, gz - 0.95, gx, z1, 'wood');
      fenceSegment(af, -hw, z1, hw, z1, 'wood');
      D.add(af);
      // caminho de cimento da calçada até o portão
      const pave = (x0, x1, za, zb) => { const w = Math.abs(x1 - x0), d = Math.abs(zb - za); const p = mk(boxGeo(w, 0.06, d), mat('#cfc6b4'), false, true); p.position.set((x0 + x1) / 2, 0.045, (za + zb) / 2); D.add(p); };
      const lx = A.laneX;
      pave(lx - 0.65, lx + 0.65, L.hd, gz - 0.65);
      pave(Math.min(lx, gx), Math.max(lx, gx) + 0 * A.side, gz - 0.65, gz + 0.65);
      for (let z = L.hd - 0.6; z > gz + 0.7; z -= 0.6) D.add(box(1.3, 0.005, 0.03, '#a99f8b', lx, 0.078, z, false));
      // placa no portão e postes de luz no caminho
      const sign = new THREE.Group();
      for (const dz of [-0.95, 0.95]) sign.add(box(0.1, 2.3, 0.1, '#5d4632', 0, 1.15, dz));
      const st = canvasTex(256, 64, (x, w, h) => { x.fillStyle = '#2f7a4b'; x.fillRect(0, 0, w, h); x.fillStyle = '#fff'; x.font = 'bold 30px system-ui'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText('🌳 ÁREA DE LAZER', w / 2, h / 2 + 1); });
      const sb = mk(new THREE.BoxGeometry(0.06, 0.48, 2.1), [new THREE.MeshBasicMaterial({ map: st }), new THREE.MeshBasicMaterial({ map: st }), mat('#5d4632'), mat('#5d4632'), mat('#5d4632'), mat('#5d4632')], false, false);
      sb.position.y = 2.15; sign.add(sb);
      sign.position.set(gx + A.side * 0.15, 0, gz); D.add(sign);
      if (A.mode === 'path') for (const z of [L.hd - 3, (L.hd + gz) / 2, gz + 3]) { const lp = makeLampPost(); lp.position.set(lx + A.side * 0.95, 0, z); lp.rotation.y = A.side > 0 ? Math.PI : 0; D.add(lp); }
    }

    // entulho e mato
    if (!s.cleared) {
      const n = Math.round(def.w * def.d / 5);
      for (let i = 0; i < n; i++) {
        const r = rng();
        const o = r < 0.4 ? makeTuft(rng) : r < 0.62 ? makeBush(rng) : r < 0.85 ? makeRock(rng) : makeTrash(rng);
        o.position.set((rng() - 0.5) * (def.w - 1.5), 0, (rng() - 0.5) * (def.d - 1.5));
        o.rotation.y = rng() * 6;
        o.userData.th = rng();
        D.add(o); this.debris.push(o);
      }
      for (let i = 0; i < 4; i++) {
        const t = makeTree(rng, 0.8 + rng() * 0.3);
        t.position.set((rng() - 0.5) * (def.w - 3), 0, (rng() - 0.5) * (def.d - 3));
        t.userData.th = 0.3 + rng() * 0.6; D.add(t); this.debris.push(t);
      }
    }
    if (!s.owned && !rival) {
      const sign = makeSaleSign(fmtMoney(def.price));
      sign.position.set(-L.hw + 2.5, 0, L.hd - 0.6); D.add(sign);
      for (const [x, z] of [[-L.hw, -L.hd], [L.hw, -L.hd], [-L.hw, L.hd], [L.hw, L.hd]]) {
        D.add(box(0.12, 0.5, 0.12, '#c49a6c', x, 0.25, z));
        D.add(box(0.14, 0.06, 0.14, '#e74c3c', x, 0.5, z));
      }
    }

    // estacas marcando onde o campo vai ficar
    if (s.cleared && !s.soil) {
      const hx = L.hl + 1, hz = L.hf + 1;
      for (const [x, z] of [[-hx, -hz], [hx, -hz], [-hx, hz], [hx, hz]]) {
        D.add(box(0.1, 0.55, 0.1, '#c49a6c', x, 0.27, z));
        D.add(box(0.13, 0.08, 0.13, '#ff8c1a', x, 0.5, z));
      }
      for (const [w, d, x, z] of [[hx * 2, 0.04, 0, -hz], [hx * 2, 0.04, 0, hz], [0.04, hz * 2, -hx, 0], [0.04, hz * 2, hx, 0]]) D.add(box(w, 0.03, d, '#ffb347', x, 0.42, z, false));
    }
    // piso do campo
    const job = s.job;
    const showSurface = s.soil || (job && job.key === 'soil');
    if (showSurface) {
      const beach = this.game.cityTheme === 'praia';
      const kind = !s.soil ? 'soil' : beach && s.level <= 2 ? 'sand' : s.level >= 4 ? 'pro' : s.level >= 3 ? 'synthetic' : s.level === 2 ? 'grass' : (s.goals || s.lines ? 'dirt' : 'soil');
      const margin = 1.0;
      const tex = makeFieldTexture(kind, s.lines, def.fw, def.fd, margin);
      const surf = mk(new THREE.PlaneGeometry(def.fw + margin * 2, def.fd + margin * 2), new THREE.MeshLambertMaterial({ map: tex }), false, true);
      surf.userData.ownsTex = true;
      surf.rotation.x = -Math.PI / 2; surf.position.y = 0.03;
      D.add(surf); this.surface = surf;
      if (s.soil) {
        const wear = mk(new THREE.PlaneGeometry(def.fw + margin * 2, def.fd + margin * 2), new THREE.MeshLambertMaterial({ map: makeWearTexture(def.fw, def.fd, margin), transparent: true, opacity: 0, depthWrite: false }), false, true);
        wear.userData.ownsTex = true;
        wear.rotation.x = -Math.PI / 2; wear.position.y = 0.036;
        D.add(wear); this.wear = wear;
      }
      if (s.level >= 2) {
        // borda de concreto
        const bw = def.fw + margin * 2 + 0.3, bd = def.fd + margin * 2 + 0.3;
        for (const [w, d, x, z] of [[bw, 0.15, 0, bd / 2], [bw, 0.15, 0, -bd / 2], [0.15, bd, bw / 2, 0], [0.15, bd, -bw / 2, 0]]) D.add(box(w, 0.06, d, '#d9d3c4', x, 0.03, z, false));
      }
    }
    // traves
    if (s.goals) {
      const gg = new THREE.Group();
      for (const side of [-1, 1]) {
        const goal = makeGoal(s.level, s.nets);
        goal.position.set(side * L.hl, 0.03, 0);
        goal.rotation.y = side < 0 ? 0 : Math.PI;
        gg.add(goal);
      }
      D.add(gg); this.goalGroup = gg;
      if (this.popGoals > 0) gg.scale.setScalar(0.01);
    }
    // nível 2+: cerca de madeira e bancos
    if (s.level >= 2 && s.level < 5) {
      const bar = s.upg?.bar && !rival ? plazaLayout(this.def, s.level).bar : null; // o balcão do bar abre para a calçada
      D.add(makeFenceRect(L.hw - 0.25, L.hd - 0.25, 3.2, 'wood', bar ? [[bar.x - 1.7, bar.x + 1.7]] : [], annex ? 2.6 : 0));
      if (s.level === 2) for (const [x, z] of L.benches) { const b = makeBench(1.8); b.position.set(x, 0, z); b.rotation.y = Math.PI; D.add(b); }
    }
    // caminho calçado da rua até o portão do campo
    if (s.opened && s.level < 5) {
      const len = L.m - (s.level >= 3 ? 1.2 : 0.6);
      const path = mk(boxGeo(2.0, 0.04, len), mat('#cfc6b4'), false, true); path.position.set(0, 0.18, L.hd - len / 2); D.add(path);
      for (let i = 0; i < Math.floor(len / 0.5); i++) { const j = box(2.0, 0.005, 0.03, '#a99f8b', 0, 0.205, L.hd - 0.25 - i * 0.5, false); D.add(j); }
    }
    // nível 3: society completo
    if (s.level >= 5) this.buildArena(D, L);
    if (s.level === 4) this.buildComplex(D, L);
    if (s.level >= 3 && s.level < 5) {
      const af = makeFenceRect(L.hl + 1.3, L.hf + 1.2, 2.2, 'chain'); D.add(af);
      for (const [x, z] of L.benches) { const b = makeCoveredBench(3); b.position.set(x, 0, z + 0.2); b.rotation.y = Math.PI; D.add(b); }
      for (const [x, z] of L.towers) {
        const t = makeLightTower(); t.position.set(x, 0, z); t.rotation.y = Math.atan2(-x, -z); D.add(t);
      }
      const lk = makeLockerRoom(L.locker.w, L.locker.d);
      lk.position.set(L.locker.x, 0, L.locker.z); D.add(lk); this.locker = lk;
      const st = s.level >= 4 ? makeTiers(L.hl * 1.7, L.m - 0.6, 4) : makeStand(L.stand.w, L.stand.d);
      st.position.set(L.stand.x, 0, L.stand.z); D.add(st); this.stand = st;
    }
    // placas dos patrocinadores, atrás do campo
    // com o painel de LED, os patrocinadores passam na fita de LED (as placas fixas ficavam encavaladas nela)
    if (s.opened && !(s.level >= 3 && s.upg?.painel)) {
      const sp = (this.game.state.sponsors || []).filter((x) => x.lot === def.id).slice(0, 4);
      if (this.game.state.items.some((it) => it.type === 'store') && sp.length < 5) sp.push({ name: this.game.state.club.name, color: this.game.state.club.colors[0] });
      sp.forEach((x, i) => {
        const b = makeBanner(x.name, x.color);
        b.position.set((i - (Math.min(sp.length, 4) - 1) / 2) * 3.0, 0.03, -(L.hf + (s.level >= 4 ? 0.15 : 0.75))); // na arena a arquibancada começa colada no campo
        D.add(b);
      });
    }
    // luzes do campo
    const lit = this.game.construction ? this.game.construction.lotLit(def.id) : false;
    if (lit) {
      const n = s.level >= 3 ? 2 : 1;
      if (s.level >= 5) for (const [x, z] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) { const P = new THREE.PointLight('#f4f8ff', 0, 30, 1.0); P.position.set(def.cx + x * L.hl * 0.6, 9, def.cz + z * L.hf * 0.6); this.game.world.scene.add(P); this.fieldLights.push(P); }
      for (let i = 0; i < n; i++) {
        const P = new THREE.PointLight('#f4f8ff', 0, def.fw * 1.4, 1.0);
        P.position.set(def.cx + (n === 2 ? (i ? 1 : -1) * L.hl * 0.5 : 0), 6.5, def.cz);
        this.game.world.scene.add(P); this.fieldLights.push(P);
      }
    }
    this.setHighlight(this.game.selectedLot === def.id ? 'selected' : null);
    // junta o que fica parado no lote (entulho só quando não está sendo limpo)
    if (this.goalGroup) this.goalGroup.userData.noMerge = true;
    if (s.job?.key === 'cleared') for (const o of this.debris) o.userData.noMerge = true;
    mergeStatic(this.dyn);
    this.applyProgress();
  }
  // Nível 4: complexo esportivo (terrenos grandes)
  buildComplex(D, L) {
    const sx = L.hl + 1.6 + (L.hw - L.hl - 1.6) / 2;
    const bw = L.hw - L.hl - 2.2;
    const items = [['ACADEMIA', '#8e44ad', -L.hf + 1], ['LOJA', '#e2b23a', -L.hf + 4.6], ['LANCHONETE', '#e64b3c', -L.hf + 8.2]];
    this.complex = {};
    for (const [label, color, z] of items) {
      const b = makeBuilding(label, color, bw, 3, 2.4);
      b.position.set(-sx, 0, z); b.rotation.y = Math.PI / 2; D.add(b);
      this.complex[label] = new THREE.Vector3(this.def.cx - sx + bw / 2 + 0.6, 0, this.def.cz + z);
    }
    const p = makeParking(bw, L.hf * 2 + 2, 6); p.position.set(sx, 0, 0); D.add(p);
    const rec = makeBuilding('RECEPÇÃO', '#2f7a4b', 3.2, 2, 2.2); rec.position.set(L.hw - 2.2, 0, -(L.hd - 1.4)); D.add(rec); // no fundo: a frente é da praça
  }
  // Nível 5: arena profissional com arquibancadas em volta
  buildArena(D, L) {
    const seats = [];
    const addStand = (g, x, z, ry) => {
      g.position.set(x, 0, z); g.rotation.y = ry; D.add(g);
      g.updateMatrixWorld(true);
      for (const s of g.userData.seats) {
        const w = s.clone().applyMatrix4(g.matrix).add(this.root.position);
        seats.push({ x: w.x, y: s.y, z: w.z, heading: ry });
      }
    };
    const side = L.hw - L.hl - 1.4, back = L.m - 0.9;
    addStand(makeTiers((L.hl + 1) * 2, back, 5, ['#c0392b', '#ecf0f1']), 0, -(L.hf + 0.9 + back / 2), 0);
    const fl = L.hl + 1 - 2;
    addStand(makeTiers(fl, back, 5, ['#c0392b', '#ecf0f1']), -(2 + fl / 2), L.hf + 0.9 + back / 2, Math.PI);
    addStand(makeTiers(fl, back, 5, ['#c0392b', '#ecf0f1']), (2 + fl / 2), L.hf + 0.9 + back / 2, Math.PI);
    addStand(makeTiers((L.hf + 1) * 2, side, 6, ['#2f7de1', '#ecf0f1']), -(L.hl + 0.9 + side / 2), 0, Math.PI / 2);
    addStand(makeTiers((L.hf + 1) * 2, side, 6, ['#2f7de1', '#ecf0f1']), (L.hl + 0.9 + side / 2), 0, -Math.PI / 2);
    this.arenaSeats = seats;
    // coberturas
    const roofMat = new THREE.MeshLambertMaterial({ color: '#f4f6f8', transparent: true, opacity: 0.32, depthWrite: false });
    const r1 = mk(new THREE.BoxGeometry((L.hl + 1) * 2, 0.12, back + 0.8), roofMat, true, false); r1.position.set(0, 3.6, -(L.hf + 0.9 + back / 2) - 0.3); r1.rotation.x = 0.12; D.add(r1);
    for (const sx of [-1, 1]) { const r = mk(new THREE.BoxGeometry(side + 0.8, 0.12, (L.hf + 1) * 2), roofMat, true, false); r.position.set(sx * (L.hl + 0.9 + side / 2 + 0.3), 3.9, 0); r.rotation.z = sx * 0.12; D.add(r); }
    // placas de publicidade em volta do campo
    const adColors = ['#2f6fb5', '#e64b3c', '#27ae60', '#f39c12'];
    for (let i = 0; i < 8; i++) { D.add(box((L.hl * 2) / 8 - 0.1, 0.45, 0.08, adColors[i % 4], -L.hl + (i + 0.5) * (L.hl * 2) / 8, 0.25, -(L.hf + 0.6))); }
    // cabines de imprensa
    const cab = new THREE.Group();
    cab.add(box(7, 1.3, 1.4, '#3d4650', 0, 0.65, 0));
    const gl = mk(boxGeo(6.6, 0.6, 0.05), NIGHT.window, false); gl.position.set(0, 0.75, 0.72); cab.add(gl);
    cab.position.set(0, 0.4 * 5 + 0.6, -(L.hf + 0.9 + back) + 0.2); D.add(cab);
    // torres de estádio
    for (const [x, z] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
      const t = makeLightTower(); t.scale.setScalar(1.7); t.position.set(x * (L.hw - 0.6), 0, z * (L.hd - 0.6)); t.rotation.y = Math.atan2(-x, -z); D.add(t);
    }
    // bilheterias e telão
    for (const sx of [-1, 1]) { const b = makeBuilding('BILHETERIA', '#2f6fb5', 1.6, 1.2, 1.8); b.position.set(sx * 1.4, 0, L.hd - 1.7); b.scale.setScalar(0.7); D.add(b); } // recuadas: o arco do campeonato fica na entrada
    // telão no canto do fundo, entre as arquibancadas, virado para a câmera (a torre fica atrás dele)
    const sb = makeScoreboard(); sb.position.set(-(L.hl + 1.4), 0, -(L.hf + 1.4)); sb.rotation.y = Math.PI / 4; sb.scale.setScalar(1.3); D.add(sb); this.scoreboard = sb;
  }
  // Mostra o andamento das obras
  applyProgress() {
    const s = this.st, job = s.job;
    if (!job) return;
    const p = Math.min(1, (this.game.time.now - job.start) / (job.end - job.start));
    if (job.key === 'cleared') for (const o of this.debris) o.visible = o.userData.th > p;
    if (job.key === 'soil' && this.surface) {
      const k = Math.max(0.02, p);
      this.surface.scale.set(k, k, 1);
    }
  }
  pop() { this.popGoals = 1; }
  update(dt, night) {
    if (this.st.job) this.applyProgress();
    if (this.popGoals > 0 && this.goalGroup) {
      this.popGoals = Math.max(0, this.popGoals - dt * 2.5);
      const t = 1 - this.popGoals;
      const s = t < 0.7 ? (t / 0.7) * 1.15 : 1.15 - ((t - 0.7) / 0.3) * 0.15;
      this.goalGroup.scale.setScalar(Math.max(0.01, s));
    }
    const s = this.st;
    if (this.wear) this.wear.material.opacity = Math.max(0, Math.min(0.95, (92 - (s.cond ?? 100)) / 62));
    const on = night > 0.05 && s.opened && s.active;
    const led = s.upg?.led;
    // refletores: luz de jogo noturno, sem estourar o campo (a arena soma 6 refletores, então cada um é mais fraco)
    // o LED deixa a luz mais branca e fria, não mais forte
    const base = s.level >= 5 ? 6.2 : 10;
    for (const P of this.fieldLights) { P.intensity = on ? night * base * (led ? 1.08 : 1) : 0; P.color.set(led ? '#eef6ff' : '#fff4e0'); }
  }
}

export class TerrainSystem {
  constructor(game) {
    this.game = game;
    this.views = {};
    for (const def of LOTS) this.views[def.id] = new LotView(game, def);
    this.itemMeshes = new Map();
    this.itemLights = new Map();
    this.hover = null;
  }
  lotAt(x, z) {
    return LOTS.find((l) => Math.abs(x - l.cx) <= l.w / 2 && z <= l.cz + l.d / 2 && z >= l.cz - l.d / 2 - (this.game.state.lots[l.id]?.upg?.anexo ? ANNEX_D : 0)) || null;
  }
  rebuild(id) { this.views[id].rebuild(); }
  rebuildAll() {
    for (const id in this.views) this.views[id].rebuild();
    for (const m of this.itemMeshes.values()) m.removeFromParent();
    this.itemMeshes.clear();
    for (const it of this.game.state.items) this.addItemMesh(it);
    this.refreshHighlights();
  }
  addItemMesh(it) {
    const m = buildItemMesh(it.type);
    const [w, d] = itemFootprint(it.type, it.rot);
    m.position.set(it.x + w / 2, 0, it.z + d / 2);
    m.rotation.y = -it.rot * Math.PI / 2;
    this.game.world.scene.add(m);
    this.itemMeshes.set(it.id, m);
    if (it.type === 'tree') this.game.world.swayers.push(m);
    if (it.type === 'flood') {
      const L = new THREE.PointLight('#f4f8ff', 0, 16, 1.0);
      const lp = m.userData.lightPos.clone().applyAxisAngle(new THREE.Vector3(0, 1, 0), m.rotation.y);
      L.position.copy(m.position).add(lp);
      this.game.world.scene.add(L);
      this.itemLights.set(it.id, { light: L, lot: it.lot });
    }
    m.scale.setScalar(0.01);
    m.userData.pop = 1;
    return m;
  }
  removeItemMesh(id) {
    const m = this.itemMeshes.get(id);
    if (m) {
      m.removeFromParent(); this.itemMeshes.delete(id);
      const i = this.game.world.swayers.indexOf(m); if (i >= 0) this.game.world.swayers.splice(i, 1);
    }
    const l = this.itemLights.get(id);
    if (l) { l.light.removeFromParent(); this.itemLights.delete(id); }
  }
  // Assentos disponíveis no lote (arquibancada do Society + arquibancadas construídas)
  seatsFor(lotId) {
    const out = [];
    const q = new THREE.Quaternion(), e = new THREE.Euler();
    const add = (obj, prefix) => {
      if (!obj || !obj.userData.seats) return;
      obj.updateMatrixWorld(true);
      obj.getWorldQuaternion(q); e.setFromQuaternion(q, 'YXZ');
      obj.userData.seats.forEach((s, i) => {
        const w = obj.localToWorld(s.clone());
        out.push({ x: w.x, y: s.y, z: w.z, heading: e.y, key: prefix + i });
      });
    };
    add(this.views[lotId].stand, 'st');
    for (const it of this.game.state.items) if (it.lot === lotId && it.type === 'bleacher') add(this.itemMeshes.get(it.id), 'it' + it.id + '-');
    return out;
  }
  setHover(id) { if (this.hover !== id) { this.hover = id; this.refreshHighlights(); } }
  refreshHighlights() {
    for (const id in this.views) {
      const v = this.views[id];
      v.setHighlight(this.game.selectedLot === id ? 'selected' : this.hover === id ? 'hover' : null);
    }
  }
  update(dt) {
    const night = this.game.world.night;
    for (const id in this.views) this.views[id].update(dt, night);
    for (const m of this.itemMeshes.values()) {
      if (m.userData.pop > 0) {
        m.userData.pop = Math.max(0, m.userData.pop - dt * 3);
        const t = 1 - m.userData.pop;
        m.scale.setScalar(Math.max(0.01, t < 0.7 ? (t / 0.7) * 1.15 : 1.15 - ((t - 0.7) / 0.3) * 0.15));
      }
    }
    for (const { light, lot } of this.itemLights.values()) {
      const s = this.game.state.lots[lot];
      light.intensity = night > 0.05 && s.opened && s.active ? night * 10 : 0;
    }
    NIGHT.flood.emissiveIntensity = night * 1.6;
  }
}
export { LOT_BY_ID };
