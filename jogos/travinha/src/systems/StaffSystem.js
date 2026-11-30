// Funcionários: aparecem no terreno trabalhando e melhoram o negócio
import * as THREE from 'three';
import { LOTS, LOT_BY_ID, STAFF_ROLES, SKINS, HAIRS, ITEMS, annexRoute, SIDEWALK_N } from '../config.js';
import { rand, pick, clamp } from '../utils.js';
import { Character } from '../world/Character.js';
import { lotLayout, itemFootprint } from '../world/TerrainSystem.js';
import { box } from '../world/Builders.js';

const NAMES = ['Seu Zé', 'Dona Cida', 'Toninho', 'Marcão', 'Rita', 'Juninho', 'Dona Lurdes', 'Beto', 'Carla', 'Paulão', 'Neide', 'Fabinho', 'Sandra', 'Tião'];

export class StaffSystem {
  constructor(game) {
    this.game = game;
    this.actors = {};   // chave lot:role -> { c, ... }
    game.on('hour', () => this.onHour());
  }
  get state() { return this.game.state; }
  has(lotId, role) { return (this.state.lots[lotId].staff || []).some((x) => x.role === role); }
  list(lotId) { return this.state.lots[lotId].staff || []; }
  hire(lotId, role) {
    const s = this.state.lots[lotId], r = STAFF_ROLES[role];
    if (this.has(lotId, role)) return;
    if (r.rep && this.state.rep < r.rep) { this.game.ui.toast(`Precisa de ★ ${r.rep}`, 'warn'); return; }
    (s.staff ||= []).push({ role, name: pick(NAMES), since: this.game.time.day });
    this.game.ui.toast(`${r.icon} ${r.name} contratado(a) para o ${LOT_BY_ID[lotId].name}`, 'good');
    if (role === 'treinador') this.game.booking.refill(lotId);
    this.game.emit('lotChanged', lotId);
  }
  fire(lotId, role) {
    const s = this.state.lots[lotId];
    s.staff = (s.staff || []).filter((x) => x.role !== role);
    const a = this.actors[lotId + ':' + role];
    if (a) { a.c.dispose(); a.extra?.removeFromParent(); delete this.actors[lotId + ':' + role]; }
    if (role === 'treinador') this.state.bookings = this.state.bookings.filter((b) => !(b.lot === lotId && b.kind === 'clube' && b.status === 'booked'));
    this.game.emit('lotChanged', lotId);
    this.game.emit('bookingsChanged');
  }
  wages() {
    let w = 0;
    for (const def of LOTS) for (const x of this.list(def.id)) w += STAFF_ROLES[x.role].wage;
    return w;
  }
  // Zelador recupera o gramado a cada hora de funcionamento
  onHour() {
    const h = this.game.time.hour;
    for (const def of LOTS) {
      const s = this.state.lots[def.id];
      if (!s.opened) continue;
      if (this.has(def.id, 'zelador') && h >= 7 && h <= 21) s.cond = clamp((s.cond ?? 100) + 1.6, 0, 100);
    }
  }
  salesBoost(lotId) { return this.has(lotId, 'atendente') ? 1.6 : 1; }
  demandBoost(lotId) { return this.has(lotId, 'recepcionista') || this.state.lots[lotId].level >= 4 ? 1.2 : 1; }
  satBonus(lotId, hour) {
    let b = 0;
    if (this.has(lotId, 'zelador')) b += 2;
    if (this.has(lotId, 'seguranca') && (hour >= 18 || hour < 6)) b += 3;
    if (this.has(lotId, 'recepcionista')) b += 1;
    return b;
  }

  // ---------- Bonequinhos ----------
  spawn(def, role) {
    const r = STAFF_ROLES[role];
    const c = new Character({ shirt: r.shirt, shorts: r.shorts, skin: pick(SKINS), hair: pick(HAIRS), helmet: r.cap || null });
    const L = lotLayout(def);
    c.setPos(def.cx + rand(-2, 2), def.cz + L.hd - 1);
    this.game.world.scene.add(c.root);
    const a = { c, role, def, L, tx: c.pos.x, tz: c.pos.z, wait: 0, extra: null };
    if (role === 'fotografo') {
      // câmera na mão
      const cam = new THREE.Group();
      cam.add(box(0.16, 0.11, 0.1, '#1c1c1c', 0, 0, 0, false));
      cam.add(box(0.07, 0.07, 0.09, '#3a3a3a', 0, 0, 0.08, false));
      cam.position.set(0, 0.95, 0.2);
      c.body.add(cam);
    }
    if (role === 'recepcionista') {
      const g = new THREE.Group();
      g.add(box(1.2, 0.75, 0.5, '#e9dcc4', 0, 0.37, 0));
      g.add(box(1.3, 0.06, 0.6, '#9a6b3f', 0, 0.77, 0));
      g.add(box(0.35, 0.25, 0.05, '#2d3a44', -0.25, 0.92, 0));
      g.position.set(def.cx + 2.6, 0, def.cz + L.hd - 1.0);
      this.game.world.scene.add(g); a.extra = g;
    }
    return a;
  }
  update(dt) {
    const speed = this.game.time.speed;
    const ws = Math.min(speed, 4) * dt, ad = speed ? dt : 0;
    const want = new Set();
    for (const def of LOTS) {
      const s = this.state.lots[def.id];
      if (!s.opened) continue;
      for (const x of s.staff || []) {
        const key = def.id + ':' + x.role;
        want.add(key);
        if (!this.actors[key]) this.actors[key] = this.spawn(def, x.role);
        this.behave(this.actors[key], ws, ad);
      }
    }
    for (const key of Object.keys(this.actors)) if (!want.has(key)) { const a = this.actors[key]; a.c.dispose(); a.extra?.removeFromParent(); delete this.actors[key]; }
  }
  behave(a, ws, dt) {
    const { c, def, L } = a;
    const playing = this.game.customers.matchOn(def.id, null);
    const front = def.cz + L.hd;
    const goTo = (x, z, sp = 1.3) => c.moveTo(x, z, sp, ws, 0.1);
    switch (a.role) {
      case 'recepcionista':
        if (goTo(def.cx + 2.6, front - 1.6)) { c.faceTo(def.cx + 2.6, front + 5, dt); c.pose = 'idle'; if (Math.random() < dt * 0.05) c.play('point', 1.2); }
        break;
      case 'seguranca': {
        const night = this.game.world.night > 0.4;
        if (night) {
          if (a.wait > 0) { a.wait -= ws; c.stop(ws); }
          else if (goTo(a.tx, a.tz, 0.9)) { a.wait = rand(2, 5); a.tx = def.cx + rand(-L.hw + 1.5, L.hw - 1.5); a.tz = front - rand(0.6, 1.4); }
        } else if (goTo(def.cx - 2.0, front - 0.8)) c.faceTo(def.cx - 2.0, front + 5, dt);
        break;
      }
      case 'zelador':
        if (a.wait > 0) { a.wait -= ws; c.pose = 'work'; c.stop(ws); }
        else {
          c.pose = 'idle';
          if (goTo(a.tx, a.tz, 1.1)) {
            a.wait = rand(2, 4);
            if (playing) { const side = Math.random() < 0.5 ? -1 : 1; a.tx = def.cx + rand(-L.hw + 1, L.hw - 1); a.tz = def.cz + side * (L.hf + rand(1.2, L.m - 0.4)); }
            else { a.tx = def.cx + rand(-L.hl + 0.5, L.hl - 0.5); a.tz = def.cz + rand(-L.hf + 0.5, L.hf - 0.5); }
          }
        }
        if (playing && Math.abs(c.pos.z - def.cz) < L.hf && a.wait > 0) a.wait = 0;
        break;
      case 'atendente': {
        // prefere barraca dentro do lote; se só tiver na área de lazer, vai pelo caminho
        const back = def.cz - def.d / 2;
        const vs = this.state.items.filter((it) => it.lot === def.id && ITEMS[it.type].vendor);
        const v = vs.find((it) => it.z >= back) || vs[0];
        if (v) {
          const [w, d] = itemFootprint(v.type, v.rot);
          const ang = -v.rot * Math.PI / 2;
          const sx = v.x + w / 2 + Math.cos(ang) * (w / 2 + 0.4), sz = v.z + d / 2 - Math.sin(ang) * (w / 2 + 0.4);
          const there = c.pos.z < back, want = sz < back;
          if (want !== there && !a.route) {
            const r = annexRoute(def, 0.1);
            a.route = want ? [{ x: def.cx, z: front - 0.8 }, { x: def.cx, z: SIDEWALK_N }, ...r] : [...r.reverse(), { x: def.cx, z: SIDEWALK_N }, { x: def.cx, z: front - 0.8 }];
          }
          if (a.route) { if (goTo(a.route[0].x, a.route[0].z)) a.route.shift(); if (!a.route.length) a.route = null; }
          else if (goTo(sx, sz)) c.faceTo(v.x + w / 2 + Math.sin(ang) * 3, v.z + d / 2 + Math.cos(ang) * 3, dt);
        } else goTo(def.cx + 4, front - 1.2);
        break;
      }
      case 'fotografo': {
        const grp = [...this.game.customers.groups.values()].find((g) => g.def.id === def.id && (g.state === 'trophy' || g.state === 'playing'));
        if (grp?.state === 'trophy') {
          // na frente do time campeão para a foto
          if (goTo(def.cx + 0.3, def.cz + Math.min(5.4, L.hf + 0.6), 1.8)) { c.faceTo(def.cx, def.cz + 0.6, dt); c.pose = 'photo'; }
        } else if (grp?.match) {
          // acompanha a bola pela lateral, de vez em quando dispara o flash
          const m = grp.match, bx = clamp(m.cx + m.bp.x, def.cx - L.hl + 1, def.cx + L.hl - 1);
          if (goTo(bx, def.cz + L.hf + 0.7, 1.6)) { c.faceTo(m.cx + m.bp.x, m.cz + m.bp.z, dt); c.pose = 'photo'; if (Math.random() < dt * 0.12) this.game.press.flash(c.pos); }
        } else if (goTo(def.cx + 3.2, front - 1.0)) { c.faceTo(def.cx, def.cz, dt); c.pose = 'idle'; }
        break;
      }
      case 'treinador':
        if (goTo(def.cx - 3.5, def.cz + L.hf + 0.8)) { c.faceTo(def.cx, def.cz, dt); c.pose = playing ? 'clap' : 'idle'; }
        break;
    }
    c.root.position.y = 0;
    c.update(dt);
  }
}
