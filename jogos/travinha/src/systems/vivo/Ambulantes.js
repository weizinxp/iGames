// Comércio de rua em dia de jogo grande (ambulantes, quiosques) + carros parados na rua e o flanelinha
import * as THREE from 'three';
import { LOTS, LOT_BY_ID, SIDEWALK_N, CASUAL } from '../../config.js';
import { rand, randInt, pick, clamp, fmtMoney } from '../../utils.js';
import { box, cyl, mk, mat, makeCar } from '../../world/Builders.js';
import { plazaLayout } from '../../world/TerrainSystem.js';
import { person, walk, smoke, isBigGame, news } from './util.js';

const KINDS = {
  churrasco: { name: 'Churrasquinho', who: ['Seu Zé do Espetinho', 'Tia do Churrasquinho', 'Baiano do Espeto'] },
  pipoca: { name: 'Pipoca', who: ['Pipoqueiro Mané', 'Dona Cida da Pipoca', 'Pipoca do Tião'] },
  bandeira: { name: 'Bandeiras', who: ['Vendedor de Bandeira', 'Neguinho das Faixas', 'Loja Ambulante do Torcedor'] },
  agua: { name: 'Água e refri', who: ['Isopor do Careca', 'Garoto da Água', 'Seu Bené do Isopor'] },
};
const STALL_Z = SIDEWALK_N + 0.75; // lado da rua da calçada (o povo passa por trás)
const CAR_Z = -2.45;               // encostado no meio-fio, na rua

function buildStall(kind, colors) {
  const g = new THREE.Group();
  let fx = null;
  if (kind === 'churrasco') {
    for (const sx of [-0.35, 0.35]) g.add(cyl(0.03, 0.03, 0.75, 5, '#333', sx, 0.37, 0));
    g.add(box(0.9, 0.16, 0.38, '#2b2b2b', 0, 0.8, 0));
    g.add(box(0.82, 0.03, 0.3, '#ff5a1f', 0, 0.89, 0));
    for (let i = 0; i < 5; i++) g.add(box(0.03, 0.03, 0.42, '#8a5a32', -0.3 + i * 0.15, 0.93, 0));
    fx = { kind: 'smoke', y: 1.0 };
  } else if (kind === 'pipoca') {
    g.add(box(0.7, 0.55, 0.45, '#e64b3c', 0, 0.55, 0));
    for (let i = 0; i < 4; i++) g.add(box(0.08, 0.56, 0.46, '#ffffff', -0.27 + i * 0.18, 0.55, 0));
    const glass = mk(new THREE.BoxGeometry(0.6, 0.4, 0.4), new THREE.MeshLambertMaterial({ color: '#fff3b0', transparent: true, opacity: 0.75 }), false, false);
    glass.position.y = 1.03; g.add(glass);
    for (const sx of [-0.3, 0.3]) { const w = cyl(0.12, 0.12, 0.05, 10, '#222', sx, 0.12, 0.25); w.rotation.x = Math.PI / 2; g.add(w); }
  } else if (kind === 'bandeira') {
    g.add(cyl(0.03, 0.03, 1.9, 5, '#777', 0, 0.95, 0));
    g.add(box(0.9, 0.03, 0.03, '#777', 0, 1.85, 0));
    const cols = colors && colors.length ? [...colors, '#f4d03f'] : ['#e64b3c', '#2f7de1', '#27ae60'];
    for (let i = 0; i < 3; i++) g.add(box(0.26, 0.4, 0.02, cols[i % cols.length], -0.32 + i * 0.32, 1.6, 0));
  } else {
    g.add(box(0.6, 0.42, 0.4, '#f5f5f5', 0, 0.21, 0)); g.add(box(0.62, 0.06, 0.42, '#2f7de1', 0, 0.45, 0));
    g.add(cyl(0.02, 0.02, 1.7, 5, '#ddd', 0.35, 0.85, 0));
    const u = mk(new THREE.ConeGeometry(0.75, 0.3, 8), mat(pick(['#f4d03f', '#e64b3c', '#27ae60']))); u.position.set(0.35, 1.7, 0); g.add(u);
  }
  return { g, fx };
}

export class Ambulantes {
  constructor(game) {
    this.game = game; this.key = 'amb';
    this.scenes = {};   // dia de jogo grande por lote
    this.kiosks = {};   // quiosques fixos já desenhados
    game.on('day', () => this.payKiosks());
  }
  get st() { const v = this.game.state.vivo; return (v.amb ||= { policy: null, flan: 'livre', vendors: [], kiosks: [] }); }

  // ---------- cena de dia de jogo grande ----------
  refFor(id) {
    const B = this.game.booking;
    const cur = B.current(id);
    if (isBigGame(cur)) return cur;
    const nx = B.nextFor(id);
    if (isBigGame(nx) && nx.start - this.game.time.now < 60) return nx;
    return null;
  }
  slots(def) {
    const s = this.game.state.lots[def.id], hw = def.w / 2;
    const bar = s.upg?.bar ? plazaLayout(def, s.level).area : null;
    const taken = this.st.kiosks.filter((k) => k.lot === def.id).map((k) => k.x);
    return [-hw + 1.8, -hw + 4.6, -hw + 7.4, hw - 2.2, hw - 5]
      .filter((x) => Math.abs(x) > 3.4 && !(bar && x > bar.x0 - 1) && !taken.some((t) => Math.abs(t - x) < 2));
  }
  open(def, ref) {
    const A = this.st, s = this.game.state.lots[def.id];
    const sc = { def, ref, group: new THREE.Group(), stalls: [], fx: [], folks: [], cars: [], flan: null, t: 0, tCar: 0, done: false };
    this.game.world.scene.add(sc.group);
    this.scenes[def.id] = sc;
    // primeira vez: o dono decide o que fazer com os ambulantes
    if (!A.policy && !this.game.ui.modalOpen) this.ask();
    if (A.policy !== 'fiscal') {
      const n = Math.min(this.slots(def).length, BIG(ref) ? randInt(3, 4) : randInt(2, 3));
      const xs = this.slots(def).sort(() => Math.random() - 0.5).slice(0, n);
      // quem já vendeu bem volta primeiro
      const pool = [...A.vendors].sort((a, b) => b.sales - a.sales);
      for (const x of xs) {
        let v = pool.shift();
        if (!v || Math.random() < 0.3) { const kind = pick(Object.keys(KINDS)); v = { id: Date.now() + Math.random(), kind, name: pick(KINDS[kind].who), visits: 0, sales: 0 }; A.vendors.push(v); }
        if (A.vendors.length > 10) A.vendors.splice(A.vendors.indexOf([...A.vendors].sort((a, b) => a.sales - b.sales)[0]), 1);
        this.addStall(sc, v, def.cx + x, ref.colors);
      }
      if (A.policy === 'taxa') { this.game.economy.earn(30 * xs.length, 'street', new THREE.Vector3(def.cx - 6, 1.5, SIDEWALK_N)); if (Math.random() < 0.15) { this.game.state.rep = clamp(this.game.state.rep - 0.3, 0, 100); this.game.ui.toast('🧺 Os ambulantes reclamaram da taxa de ponto', 'warn'); } }
      if (A.policy === 'livre') this.game.state.rep = clamp(this.game.state.rep + 0.25, 0, 100);
    } else {
      // fiscal da prefeitura rondando a calçada
      const f = person(this.game, { shirt: '#2c3e50', pants: '#2c3e50', helmet: '#2c3e50' }, def.cx - 8, SIDEWALK_N, sc.group);
      sc.fiscal = { c: f, path: [], dir: 1 };
    }
    // flanelinha contratado usa colete com a cor do clube
    const hired = A.flan === 'contratado';
    const fl = person(this.game, { shirt: hired ? this.game.state.club.colors[0] : '#ff8c1a', helmet: hired ? this.game.state.club.colors[0] : null }, def.cx + def.w / 2 + 4, CAR_Z - 0.9, sc.group);
    sc.flan = { c: fl, path: [], wait: 0 };
    if (hired) this.game.economy.charge(60, 'flanelinha');
  }
  addStall(sc, v, x, colors) {
    const { g, fx } = buildStall(v.kind, colors);
    g.position.set(x, 0.16, STALL_Z); sc.group.add(g);
    if (fx) sc.fx.push(smoke(sc.group, x, 0.16 + fx.y, STALL_Z, 6));
    const c = person(this.game, { shirt: v.kind === 'churrasco' ? '#f5f5f5' : pick(CASUAL) }, x, STALL_Z + 0.55, sc.group);
    c.heading = Math.PI; c.faceTo(x, STALL_Z - 2, 1);
    sc.stalls.push({ v, x, c, q: 0 });
  }
  close(sc) {
    const A = this.st;
    for (const s of sc.stalls) { s.v.visits++; s.c.dispose(); }
    for (const f of sc.folks) f.c.dispose();
    for (const car of sc.cars) car.g.removeFromParent();
    sc.flan?.c.dispose(); sc.fiscal?.c.dispose();
    for (const f of sc.fx) f.dispose();
    sc.group.removeFromParent();
    delete this.scenes[sc.def.id];
    // flanelinha informal: às vezes some um retrovisor
    if (A.flan !== 'contratado' && sc.cars.length > 5 && Math.random() < 0.25) {
      this.game.state.rep = clamp(this.game.state.rep - 0.4, 0, 100);
      this.game.ui.toast('🚗 Riscaram um carro na rua do campo. Contrate o flanelinha para cuidar dos carros.', 'warn');
    }
    // quem vende muito vira candidato a quiosque fixo
    const star = sc.stalls.map((s) => s.v).find((v) => v.visits >= 3 && v.sales >= 12 && !v.offered);
    if (star && A.policy !== 'fiscal') { star.offered = true; this.offerKiosk(star, sc.def); }
  }
  ask() {
    const A = this.st;
    this.game.ui.showModal({
      icon: '🌭', title: 'Os ambulantes chegaram!',
      text: 'Dia de jogo grande: vendedores de churrasquinho, pipoca, água e bandeira montaram as barracas na calçada do campo. O que você faz?<br><br>Você pode mudar isso depois em <b>Gestão → Bairro e negócios</b>.',
      options: [
        { label: '💰 Cobrar taxa de ponto (R$ 30 por barraca)', act: () => { A.policy = 'taxa'; } },
        { label: '🤝 Deixar livre (o bairro gosta: +reputação)', act: () => { A.policy = 'livre'; } },
        { label: '🚓 Chamar o fiscal (calçada limpa, menos movimento)', act: () => { A.policy = 'fiscal'; this.game.state.rep = clamp(this.game.state.rep - 1, 0, 100); for (const id in this.scenes) { this.close(this.scenes[id]); } } },
      ],
    });
  }
  offerKiosk(v, def) {
    const cost = 2000;
    this.game.ui.showModal({
      icon: '🏪', title: `${v.name} quer um ponto fixo`,
      text: `${v.name} (${KINDS[v.kind].name}) já veio ${v.visits} vezes e vende muito bem na porta do ${def.name}. Ele topa virar um <b>quiosque fixo seu</b>: você compra o ponto e fica com parte das vendas todo dia (cerca de ${fmtMoney(70 + Math.round(this.game.state.rep))}/dia).`,
      options: [
        { label: `Comprar o ponto (${fmtMoney(cost)})`, act: () => {
          if (!this.game.economy.spend(cost, 'kiosk')) return;
          const xs = this.slots(def);
          this.st.kiosks.push({ lot: def.id, kind: v.kind, name: v.name, x: xs[0] ?? -def.w / 2 + 2 });
          this.st.vendors = this.st.vendors.filter((x) => x !== v);
          this.game.ui.toast(`🏪 Quiosque de ${KINDS[v.kind].name.toLowerCase()} aberto no ${def.name}!`, 'good');
          news(this.game, `🏪 ${v.name} ganha ponto fixo`, `O ambulante que fazia sucesso nos dias de jogo agora tem quiosque na calçada do ${def.name}.`);
        } },
        { label: 'Agora não' },
      ],
    });
  }
  payKiosks() {
    for (const k of this.st.kiosks) if (this.game.state.lots[k.lot]?.opened) this.game.economy.earn(Math.round(70 + this.game.state.rep * rand(0.6, 1.2)), 'kiosk');
  }

  // ---------- quiosques fixos ----------
  syncKiosks() {
    const want = new Set();
    for (const k of this.st.kiosks) {
      const def = LOT_BY_ID[k.lot];
      if (!this.game.state.lots[k.lot]?.opened) continue;
      const key = `${k.lot}:${k.x}`; want.add(key);
      if (this.kiosks[key]) continue;
      const g = new THREE.Group();
      const { g: stall, fx } = buildStall(k.kind, null);
      g.add(stall);
      g.add(box(1.5, 0.08, 1.1, '#5d6d7e', 0, 1.95, 0.1)); for (const sx of [-0.7, 0.7]) g.add(box(0.06, 1.9, 0.06, '#5d6d7e', sx, 0.95, 0.5));
      g.position.set(def.cx + k.x, 0.16, STALL_Z); this.game.world.scene.add(g);
      const sm = fx ? smoke(this.game.world.scene, def.cx + k.x, 0.16 + fx.y, STALL_Z, 5) : null;
      const c = person(this.game, { shirt: '#f5f5f5' }, def.cx + k.x, STALL_Z + 0.55);
      c.faceTo(def.cx + k.x, STALL_Z - 2, 1);
      this.kiosks[key] = { g, sm, c };
    }
    for (const key in this.kiosks) if (!want.has(key)) { const k = this.kiosks[key]; k.g.removeFromParent(); k.sm?.dispose(); k.c.dispose(); delete this.kiosks[key]; }
  }

  update(dt) {
    const G = this.game, sp = G.time.speed, ws = dt * sp;
    this._t = (this._t || 0) - dt;
    if (this._t <= 0) {
      this._t = 1;
      this.syncKiosks();
      for (const def of LOTS) {
        const s = G.state.lots[def.id];
        if (!s.opened || s.level < 2) { if (this.scenes[def.id]) this.close(this.scenes[def.id]); continue; }
        const ref = this.refFor(def.id), sc = this.scenes[def.id];
        if (ref && !sc) this.open(def, ref);
        else if (!ref && sc) sc.ending = (sc.ending || 0) + 1;
        if (sc && ref) sc.ending = 0;
        if (sc && sc.ending > 25) this.close(sc); // ainda ficam uns minutos depois do jogo
      }
    }
    const h = G.time.hour;
    for (const key in this.kiosks) { const k = this.kiosks[key]; k.sm?.tick(dt); k.c.root.visible = h >= 8 && h < 23; k.c.update(sp ? dt : 0); }
    for (const id in this.scenes) {
      const sc = this.scenes[id], def = sc.def;
      for (const f of sc.fx) f.tick(dt);
      // fregueses param nas barracas
      sc.t -= ws;
      if (sp && sc.t <= 0 && sc.stalls.length && sc.folks.length < 8) {
        sc.t = rand(1.2, 3);
        const st = pick(sc.stalls), side = Math.random() < 0.5 ? -1 : 1;
        const c = person(G, {}, st.x + side * rand(6, 12), SIDEWALK_N + rand(-0.6, 0.4), sc.group);
        sc.folks.push({ c, st, path: [{ x: st.x + rand(-0.4, 0.4) + st.q * 0.0, z: STALL_Z - 0.75 - st.q * 0.45 }], wait: rand(3, 7), out: { x: st.x - side * rand(8, 14), z: SIDEWALK_N + rand(-0.6, 0.4) } });
        st.q++;
      }
      for (const f of sc.folks) {
        if (f.state === 'leave') { if (walk(f, ws, 1.3)) f.gone = true; }
        else if (walk(f, ws, 1.3)) {
          f.c.stop(ws); f.c.faceTo(f.st.x, STALL_Z, dt);
          if (Math.random() < dt * 0.4) f.c.play('point', 0.6);
          f.wait -= ws;
          if (f.wait <= 0) { f.state = 'leave'; f.path = [f.out]; f.st.q = Math.max(0, f.st.q - 1); f.st.v.sales++; }
        }
        f.c.update(sp ? dt : 0);
      }
      for (let i = sc.folks.length - 1; i >= 0; i--) if (sc.folks[i].gone) { sc.folks[i].c.dispose(); sc.folks.splice(i, 1); }
      for (const s of sc.stalls) { s.c.update(sp ? dt : 0); if (Math.random() < dt * 0.15) s.c.play('point', 0.7); }
      // carros chegando e parando no meio-fio (saem depois do jogo)
      const maxCars = sc.ending ? 0 : Math.min(14, isBigGame(sc.ref) ? 12 : 8);
      sc.tCar -= ws;
      if (sp && sc.tCar <= 0) {
        sc.tCar = rand(1.5, 3.5);
        if (sc.cars.length < maxCars) {
          const used = new Set(sc.cars.map((c) => c.slot));
          const slots = []; for (let x = -def.w / 2 - 8; x <= def.w / 2 + 8; x += 2.6) if (Math.abs(x) > 2.6) slots.push(Math.round(x * 10) / 10);
          const free = slots.filter((x) => !used.has(x));
          if (free.length) {
            const slot = pick(free), g = makeCar(pick(['#c0392b', '#2f7de1', '#ecf0f1', '#2c3e50', '#f4d03f', '#27ae60', '#7f8c8d']));
            g.position.set(def.cx + slot + 14, 0.02, CAR_Z); sc.group.add(g);
            sc.cars.push({ g, slot, x: def.cx + slot });
            if (G.state.vivo.amb.flan === 'contratado') G.economy.earn(6, 'parking');
          }
        } else if (sc.cars.length > maxCars) { const car = sc.cars.shift(); car.leaving = true; car.g.userData.leave = true; sc.leavers = sc.leavers || []; sc.leavers.push(car); }
      }
      for (const car of sc.cars) car.g.position.x += (car.x - car.g.position.x) * Math.min(1, ws * 1.5);
      if (sc.leavers) for (const car of sc.leavers) { car.g.position.x -= ws * 6; if (car.g.position.x < def.cx - 40) { car.g.removeFromParent(); car.gone = true; } }
      if (sc.leavers) sc.leavers = sc.leavers.filter((c) => !c.gone);
      // flanelinha anda entre os carros acenando
      const fl = sc.flan;
      if (fl) {
        if (fl.wait > 0) { fl.wait -= ws; fl.c.stop(ws); if (Math.random() < dt * 0.6) fl.c.play('point', 0.8); }
        else if (walk(fl, ws, 1.1)) { fl.wait = rand(2, 5); const car = pick(sc.cars); fl.path = [{ x: car ? car.x + rand(-1, 1) : def.cx + rand(-10, 10), z: CAR_Z - 0.75 }]; }
        fl.c.root.position.y = 0.02; fl.c.update(sp ? dt : 0);
      }
      const fi = sc.fiscal;
      if (fi) { if (walk(fi, ws, 0.9)) { fi.dir = -fi.dir; fi.path = [{ x: def.cx + fi.dir * (def.w / 2), z: SIDEWALK_N + 0.3 }]; } fi.c.update(sp ? dt : 0); }
    }
  }

  // ---------- painel ----------
  manageHtml() {
    const A = this.st;
    const pol = [['taxa', '💰 Cobrar taxa'], ['livre', '🤝 Livre'], ['fiscal', '🚓 Fiscal']].map(([k, l]) => `<button class="seg ${A.policy === k ? 'on' : ''}" data-act="ambpol" data-k="${k}">${l}</button>`).join('');
    const fl = [['livre', '🧢 Informal'], ['contratado', '🦺 Contratado']].map(([k, l]) => `<button class="seg ${A.flan === k ? 'on' : ''}" data-act="flan" data-k="${k}">${l}</button>`).join('');
    const ks = A.kiosks.length ? `<div class="muted small">🏪 Quiosques fixos: ${A.kiosks.map((k) => `${KINDS[k.kind].name} (${LOT_BY_ID[k.lot].name})`).join(', ')}</div>` : '';
    return `<div class="mhead">🌭 Ambulantes em dia de jogo grande</div><div class="segs">${pol}</div>
      <div class="muted small">Taxa: R$ 30 por barraca (às vezes reclamam). Livre: o bairro gosta. Fiscal: calçada limpa, mas pega mal. Quem vende bem volta e pode virar quiosque fixo seu.</div>${ks}
      <div class="mhead" style="margin-top:8px">🚗 Carros na rua e flanelinha</div><div class="segs">${fl}</div>
      <div class="muted small">Contratado: R$ 60 por dia de jogo grande, rende R$ 6 por carro e ninguém risca os carros. Informal: de graça, mas às vezes dá problema.</div>`;
  }
  onAction(act, a) {
    const A = this.st;
    if (act === 'ambpol') { A.policy = a.dataset.k; if (A.policy === 'fiscal') for (const id in this.scenes) this.close(this.scenes[id]); return true; }
    if (act === 'flan') { A.flan = a.dataset.k; return true; }
    return false;
  }
}
function BIG(b) { return ['torneio', 'liga', 'grande'].includes(b?.kind) || b?.classico; }
