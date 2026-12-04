// Construção: compra/venda de terrenos, etapas da obra, melhorias de nível e decoração por grade
import * as THREE from 'three';
import { LOTS, LOT_BY_ID, LEVELS, STEPS, ITEMS, ANNEX_D } from '../config.js';
import { fmtMoney, rand, pick, clamp } from '../utils.js';
import { lotLayout, itemFootprint, buildItemMesh, plazaLayout } from '../world/TerrainSystem.js';
import { Character } from '../world/Character.js';
import { SKINS } from '../config.js';

const ghostOK = new THREE.MeshBasicMaterial({ color: '#5ee07a', transparent: true, opacity: 0.55, depthWrite: false });
const ghostBad = new THREE.MeshBasicMaterial({ color: '#ff5a5a', transparent: true, opacity: 0.55, depthWrite: false });

export class ConstructionSystem {
  constructor(game) {
    this.game = game;
    this.mode = null;       // { kind:'place', type, rot, moveId? } | { kind:'demolish' } | { kind:'pickmove' }
    this.ghost = null;
    this.ghostPlane = null;
    this.ghostInfo = null;
    this.workers = {};
  }
  get state() { return this.game.state; }
  lot(id) { return this.state.lots[id]; }
  nextStep(id) {
    const s = this.lot(id);
    return STEPS.find((st) => !s[st.key]) || null;
  }
  itemsOf(id) { return this.state.items.filter((it) => it.lot === id); }
  lotLit(id) {
    const s = this.lot(id);
    return s.level >= 3 || this.itemsOf(id).filter((it) => it.type === 'flood').length >= 2;
  }
  decorScore(id) {
    let sc = 0;
    for (const it of this.itemsOf(id)) sc += ITEMS[it.type].beauty || 0;
    return Math.min(20, sc);
  }
  hasItem(id, type) { return this.itemsOf(id).some((it) => it.type === type); }

  // ---------- Terrenos ----------
  buyLot(id) {
    const def = LOT_BY_ID[id], s = this.lot(id);
    if (s.owned) return;
    if (this.state.rep < def.rep) { this.game.ui.toast(`Precisa de ★ ${def.rep} de reputação`, 'warn'); return; }
    if (!this.game.economy.spend(def.price, 'land')) return;
    s.owned = true; s.invested = 0;
    this.game.ui.toast(`Você comprou o ${def.name}! 🎉`, 'good');
    this.game.terrain.rebuild(id);
    this.game.emit('lotChanged', id);
  }
  lotValue(id) {
    const def = LOT_BY_ID[id], s = this.lot(id);
    const items = this.itemsOf(id).reduce((a, it) => a + ITEMS[it.type].cost, 0);
    return Math.round(def.price * (1 + this.state.rep / 200) + s.invested * 0.65 + items * 0.5);
  }
  sellLot(id) {
    const s = this.lot(id);
    if (!s.owned) return;
    const value = this.lotValue(id);
    this.game.customers.clearLot(id);
    this.state.bookings = this.state.bookings.filter((b) => b.lot !== id || b.status === 'done');
    this.state.recurring = this.state.recurring.filter((r) => r.lot !== id);
    for (const it of this.itemsOf(id)) this.game.terrain.removeItemMesh(it.id);
    this.state.items = this.state.items.filter((it) => it.lot !== id);
    this.removeWorkers(id);
    Object.assign(s, this.game.defaultLotState());
    this.game.economy.earn(value, 'sale');
    this.game.ui.toast(`Terreno vendido por ${fmtMoney(value)}`, 'good');
    this.game.terrain.rebuild(id);
    this.game.emit('lotChanged', id);
    this.game.emit('bookingsChanged');
  }

  // ---------- Obras ----------
  doStep(id) {
    const s = this.lot(id);
    const step = this.nextStep(id);
    if (!step || s.job || !s.owned) return;
    if (step.key === 'opened') {
      s.opened = true;
      s.price = LEVELS[s.level].suggested;
      this.game.ui.toast('Campo aberto! Os primeiros clientes já estão reservando ⚽', 'good');
      this.game.terrain.rebuild(id);
      this.game.booking.onLotOpened(id);
      this.game.emit('lotChanged', id);
      return;
    }
    if (!this.game.economy.spend(step.cost, 'build')) return;
    s.invested += step.cost;
    if (step.duration) {
      s.job = { key: step.key, start: this.game.time.now, end: this.game.time.now + step.duration };
      this.game.ui.toast(`${step.icon} ${step.label}: obra iniciada`, 'info');
    } else {
      s[step.key] = true;
      if (step.key === 'goals') this.game.terrain.views[id].pop();
      this.game.ui.toast(`${step.icon} ${step.label}: pronto!`, 'good');
    }
    this.game.terrain.rebuild(id);
    this.game.emit('lotChanged', id);
  }
  upgradeInfo(id) {
    const s = this.lot(id);
    const next = LEVELS[s.level + 1];
    if (!next) return null;
    let reason = null;
    if (next.locked) reason = 'Em breve';
    else if (next.bigOnly && !LOT_BY_ID[id].big) reason = 'Só em terrenos grandes';
    else if (s.level + 1 === 5 && !this.game.staff.has(id, 'seguranca')) reason = 'Contrate um segurança';
    else if (!s.opened) reason = 'Abra o campo primeiro';
    else if (this.state.rep < next.rep) reason = `Precisa de ★ ${next.rep}`;
    else if (this.state.money < next.cost) reason = 'Dinheiro insuficiente';
    return { level: s.level + 1, def: next, reason };
  }
  upgrade(id) {
    const info = this.upgradeInfo(id);
    if (!info || info.reason) { if (info) this.game.ui.toast(info.reason, 'warn'); return; }
    if (!this.game.economy.spend(info.def.cost, 'build')) return;
    const s = this.lot(id);
    s.level = info.level; s.invested += info.def.cost;
    // remove decorações que ficam no caminho das novas estruturas
    let refund = 0;
    for (const it of this.itemsOf(id)) {
      const [w, d] = itemFootprint(it.type, it.rot);
      if (!this.areaFree(LOT_BY_ID[id], it.x, it.z, w, d, s.level, it.id)) {
        refund += ITEMS[it.type].cost;
        this.game.terrain.removeItemMesh(it.id);
        this.state.items = this.state.items.filter((x) => x.id !== it.id);
      }
    }
    if (refund) this.game.economy.earn(refund, 'sale');
    if (s.price < info.def.suggested * 0.8) this.game.ui.toast(`Dica: o preço sugerido agora é ${fmtMoney(info.def.suggested)}/h`, 'info');
    this.game.terrain.views[id].pop();
    this.game.terrain.rebuild(id);
    this.game.ui.toast(`✨ ${LOT_BY_ID[id].name} agora é ${info.def.name}!`, 'good');
    this.game.emit('lotChanged', id);
  }

  repairCost(id) { const s = this.lot(id); return Math.round(120 * s.level * (LOT_BY_ID[id].big ? 1.5 : 1) * (this.state.partners?.loja ? 0.7 : 1)); }
  repair(id) {
    const s = this.lot(id);
    if (!this.game.economy.spend(this.repairCost(id), 'repair')) return;
    s.cond = 100; s.warnedWear = false;
    this.game.ui.toast('🌱 Gramado reformado, novinho!', 'good');
    this.game.emit('lotChanged', id);
  }
  update(dt) {
    const now = this.game.time.now;
    const speed = this.game.time.speed;
    const ws = Math.min(speed, 4) * dt;
    for (const def of LOTS) {
      const s = this.lot(def.id);
      if (!s.job) { if (this.workers[def.id]) this.removeWorkers(def.id); continue; }
      if (now >= s.job.end) {
        const key = s.job.key;
        s[key] = true; s.job = null;
        this.removeWorkers(def.id);
        const step = STEPS.find((x) => x.key === key);
        this.game.ui.toast(`${step.icon} ${step.label}: concluído!`, 'good');
        this.game.terrain.rebuild(def.id);
        this.game.emit('lotChanged', def.id);
        continue;
      }
      if (!this.workers[def.id] && speed <= 4) this.spawnWorkers(def);
      if (this.workers[def.id]) for (const w of this.workers[def.id]) this.updateWorker(def, w, ws, dt * (speed ? 1 : 0));
    }
  }
  spawnWorkers(def) {
    const list = [];
    for (let i = 0; i < 3; i++) {
      const c = new Character({ shirt: '#ff8c1a', shorts: '#34495e', skin: pick(SKINS), helmet: '#f5c518', socks: '#34495e' });
      c.setPos(def.cx + rand(-2, 2), def.cz + def.d / 2 - 0.5);
      this.game.world.scene.add(c.root);
      list.push({ c, tx: c.pos.x, tz: c.pos.z, wait: 0 });
    }
    this.workers[def.id] = list;
  }
  updateWorker(def, w, ws, animDt) {
    if (w.wait > 0) {
      w.wait -= ws; w.c.pose = 'work'; w.c.stop(animDt);
    } else {
      w.c.pose = 'idle';
      if (w.c.moveTo(w.tx, w.tz, 1.6, ws, 0.1)) {
        w.wait = rand(1.5, 3.5);
        w.tx = def.cx + rand(-def.w / 2 + 1.5, def.w / 2 - 1.5);
        w.tz = def.cz + rand(-def.d / 2 + 1.5, def.d / 2 - 1.5);
      }
    }
    w.c.update(animDt);
  }
  removeWorkers(id) {
    for (const w of this.workers[id] || []) w.c.dispose();
    delete this.workers[id];
  }

  // ---------- Decoração por grade ----------
  // Verifica se a área [x0,x0+w) x [z0,z0+d) está livre dentro do lote
  areaFree(def, x0, z0, w, d, level, ignoreId = null) {
    const L = lotLayout(def);
    const rel = (x, z) => [x - def.cx, z - def.cz];
    const [ax, az] = rel(x0, z0);
    const bx = ax + w, bz = az + d;
    const annex = !!this.state.lots[def.id].upg?.anexo;
    const back = L.hd + (annex ? ANNEX_D : 0);
    if (ax < -L.hw + 0.2 || bx > L.hw - 0.2 || az < -back + 0.2 || bz > L.hd - 0.2) return false;
    const inAnnex = annex && bz <= -L.hd + 0.05;
    const hit = (cx, cz, hw, hd) => ax < cx + hw && bx > cx - hw && az < cz + hd && bz > cz - hd;
    if (hit(0, 0, L.hl + 1.5, L.hf + (level >= 3 ? 1.4 : 0.9))) return false;           // campo
    if (hit(0, L.hd, 2, L.m + 0.5)) return false;                                         // entrada
    if (level >= 2) for (const [x, z] of L.benches) if (hit(x, z + (level >= 3 ? 0.2 : 0), level >= 3 ? 1.8 : 1.2, 0.7)) return false;
    if (level >= 5 && !inAnnex) return false;
    if (this.state.lots[def.id].upg?.bar) { const P = plazaLayout(def, level).area; if (hit((P.x0 + P.x1) / 2, (P.z0 + P.z1) / 2, (P.x1 - P.x0) / 2, (P.z1 - P.z0) / 2)) return false; } // praça do bar
    if (level >= 4) { if (hit(-(L.hw - 2.6), 0, 3, L.hd)) return false; if (hit(L.hw - 2.6, 0, 3, L.hd)) return false; }
    if (level >= 3) {
      if (hit(L.locker.x, L.locker.z, L.locker.w / 2 + 0.3, L.locker.d / 2 + 0.6)) return false;
      for (const [x, z] of L.towers) if (hit(x, z, 0.6, 0.6)) return false;
      if (hit(L.stand.x, L.stand.z, L.stand.w / 2 + 0.2, L.stand.d / 2 + 0.2)) return false;
    }
    for (const it of this.state.items) {
      if (it.id === ignoreId || it.lot !== def.id) continue;
      const [iw, id] = itemFootprint(it.type, it.rot);
      if (x0 < it.x + iw && x0 + w > it.x && z0 < it.z + id && z0 + d > it.z) return false;
    }
    return true;
  }
  startPlace(type) {
    this.cancel();
    const it = ITEMS[type];
    if (it.rep && this.state.rep < it.rep) { this.game.ui.toast(`Precisa de ★ ${it.rep} de reputação`, 'warn'); return; }
    this.mode = { kind: 'place', type, rot: 0 };
    this.makeGhost();
    if (this.game.ui.touchUI()) { const c = this.game.centerPoint(); if (c) this.hover(c); }
    this.game.ui.showPlaceHint();
  }
  // escolher no mapa qual objeto mover
  startPickMove() {
    this.cancel();
    this.mode = { kind: 'pickmove' };
    this.game.ui.showPlaceHint();
  }
  // mover um objeto já colocado: ele some do lugar e vira a prévia; mover é de graça
  startMove(id) {
    const it = this.state.items.find((x) => x.id === id);
    if (!it) return;
    this.cancel();
    this.mode = { kind: 'place', type: it.type, rot: it.rot, moveId: id };
    this.game.terrain.removeItemMesh(id);
    this.makeGhost();
    const [w, d] = itemFootprint(it.type, it.rot);
    this.hover(new THREE.Vector3(it.x + w / 2, 0, it.z + d / 2));
    this.game.ui.showPlaceHint();
  }
  startDemolish() {
    this.cancel();
    this.mode = { kind: 'demolish' };
    this.game.ui.showPlaceHint();
  }
  makeGhost() {
    if (this.ghost) this.ghost.removeFromParent();
    const { type, rot } = this.mode;
    const g = new THREE.Group();
    const m = buildItemMesh(type);
    m.traverse((o) => { if (o.isMesh) { o.material = ghostOK; o.castShadow = false; } });
    m.rotation.y = -rot * Math.PI / 2;
    g.add(m);
    const [w, d] = itemFootprint(type, rot);
    const plane = new THREE.Mesh(new THREE.PlaneGeometry(w, d), ghostOK);
    plane.rotation.x = -Math.PI / 2; plane.position.y = 0.06; g.add(plane);
    g.visible = false;
    this.ghost = g; this.ghostMesh = m; this.ghostPlane = plane;
    this.game.world.scene.add(g);
  }
  rotate() {
    if (this.mode?.kind !== 'place') return;
    this.mode.rot = (this.mode.rot + 1) % 4;
    this.makeGhost();
    if (this.lastHover) this.hover(this.lastHover);
    this.game.ui.showPlaceHint();
  }
  cancel() {
    if (this.ghost) { this.ghost.removeFromParent(); this.ghost = null; }
    // desistiu de mover: o objeto volta para onde estava
    if (this.mode?.moveId) { const it = this.state.items.find((x) => x.id === this.mode.moveId); if (it) this.game.terrain.addItemMesh(it); }
    this.mode = null;
    this.game.ui.hidePlaceHint();
  }
  evaluate(p) {
    const { type, rot } = this.mode;
    const [w, d] = itemFootprint(type, rot);
    const x0 = Math.round(p.x - w / 2), z0 = Math.round(p.z - d / 2);
    const def = this.game.terrain.lotAt(x0 + w / 2, z0 + d / 2);
    let ok = false, reason = 'Fora dos seus terrenos';
    if (def && this.lot(def.id).owned) {
      const s = this.lot(def.id);
      if (!s.cleared) reason = 'Limpe o terreno primeiro';
      else if (this.areaFree(def, x0, z0, w, d, s.level, this.mode.moveId ?? null)) { ok = true; reason = null; }
      else reason = 'Espaço ocupado';
    }
    return { x0, z0, w, d, def, ok, reason };
  }
  hover(p) {
    this.lastHover = p;
    if (!this.mode || this.mode.kind !== 'place' || !this.ghost || !p) return;
    const info = this.evaluate(p);
    this.ghostInfo = info;
    this.ghost.visible = true;
    this.ghost.position.set(info.x0 + info.w / 2, 0, info.z0 + info.d / 2);
    const m = info.ok ? ghostOK : ghostBad;
    this.ghostMesh.traverse((o) => { if (o.isMesh) o.material = m; });
    this.ghostPlane.material = m;
  }
  click(p) {
    if (!this.mode || !p) return;
    if (this.mode.kind === 'demolish') {
      const it = this.itemAtPoint(p);
      if (it) this.removeItem(it.id);
      return;
    }
    if (this.mode.kind === 'pickmove') {
      const it = this.itemAtPoint(p);
      if (it) this.startMove(it.id); else this.game.ui.toast('Clique em um objeto que você colocou', 'info');
      return;
    }
    const info = this.evaluate(p);
    if (!info.ok) { this.game.ui.toast(info.reason, 'warn'); return; }
    if (this.mode.moveId) { this.finishMove(info); return; }
    const def = ITEMS[this.mode.type];
    if (!this.game.economy.spend(def.cost, 'build')) return;
    const it = { id: this.state.nextId++, type: this.mode.type, x: info.x0, z: info.z0, rot: this.mode.rot, lot: info.def.id };
    this.state.items.push(it);
    this.game.terrain.addItemMesh(it);
    this.game.ui.floatText(new THREE.Vector3(info.x0 + info.w / 2, 1.5, info.z0 + info.d / 2), '−' + fmtMoney(def.cost), 'expense');
    const lit = this.lotLit(info.def.id);
    if (it.type === 'flood') {
      this.game.terrain.rebuild(info.def.id);
      if (lit) this.game.ui.toast('🔦 Campo iluminado! Agora dá para jogar à noite', 'good');
      else this.game.ui.toast('Coloque mais 1 refletor para liberar jogos à noite', 'info');
    }
    this.game.emit('itemsChanged', info.def.id);
  }
  finishMove(info) {
    const it = this.state.items.find((x) => x.id === this.mode.moveId);
    if (!it) { this.cancel(); return; }
    const oldLot = it.lot;
    it.x = info.x0; it.z = info.z0; it.rot = this.mode.rot; it.lot = info.def.id;
    this.mode.moveId = null; // já está no lugar novo: cancel() não deve devolver
    this.cancel();
    this.game.terrain.addItemMesh(it);
    if (it.type === 'flood') { this.game.terrain.rebuild(oldLot); if (oldLot !== it.lot) this.game.terrain.rebuild(it.lot); }
    this.game.ui.toast(`${ITEMS[it.type].icon} ${ITEMS[it.type].name} mudou de lugar`, 'good');
    this.game.emit('itemsChanged', it.lot);
    if (oldLot !== it.lot) this.game.emit('itemsChanged', oldLot);
  }
  itemAtPoint(p) {
    return this.state.items.find((it) => {
      const [w, d] = itemFootprint(it.type, it.rot);
      return p.x >= it.x && p.x <= it.x + w && p.z >= it.z && p.z <= it.z + d;
    }) || null;
  }
  removeItem(id) {
    const it = this.state.items.find((x) => x.id === id);
    if (!it) return;
    const refund = Math.round(ITEMS[it.type].cost * 0.5);
    this.state.items = this.state.items.filter((x) => x.id !== id);
    this.game.terrain.removeItemMesh(id);
    this.game.economy.earn(refund, 'sale');
    if (it.type === 'flood') this.game.terrain.rebuild(it.lot);
    this.game.emit('itemsChanged', it.lot);
  }
}
