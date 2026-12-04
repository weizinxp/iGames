// Desgaste visível: refletor queimado, rede rasgada, arquibancada descascando; consertos e reforma geral
import * as THREE from 'three';
import { LOTS, LOT_BY_ID } from '../../config.js';
import { rand, randInt, pick, clamp, fmtMoney } from '../../utils.js';
import { box, cyl, mk, mat } from '../../world/Builders.js';
import { lotLayout } from '../../world/TerrainSystem.js';
import { person, walk, news } from './util.js';

export class Manutencao {
  constructor(game) {
    this.game = game; this.key = 'man';
    this.over = {};   // desenhos do desgaste por lote
    this.works = {};  // obra da reforma geral
    game.on('bookingEnd', (b) => this.wear(b));
    game.on('day', () => this.onDay());
  }
  m(id) { const s = this.game.state.lots[id]; return (s.manut ||= { luz: 0, rede: 0, tinta: 100 }); }
  towers(def, level) {
    const L = lotLayout(def);
    if (level >= 5) return [[-1, -1], [1, -1], [-1, 1], [1, 1]].map(([x, z]) => ({ x: x * (L.hw - 0.6), z: z * (L.hd - 0.6), s: 1.7 }));
    if (level >= 3) return L.towers.map(([x, z]) => ({ x, z, s: 1 }));
    return [];
  }
  wear(b) {
    if (b.noMatch || b.kind === 'rival') return;
    const s = this.game.state.lots[b.lot];
    if (!s?.opened || s.level < 2 || s.reforma) return;
    const M = this.m(b.lot), def = LOT_BY_ID[b.lot];
    const night = b.hour >= 18 || b.hour < 6;
    const nt = this.towers(def, s.level).length;
    if (night && nt && M.luz < nt - 1 && Math.random() < 0.07) { M.luz++; this.game.ui.toast(`💡 Queimou um refletor no ${def.name}`, 'warn'); }
    if (!M.rede && Math.random() < 0.035) { M.rede = 1; this.game.ui.toast(`🥅 A rede de um gol rasgou no ${def.name}`, 'warn'); }
    if (s.level >= 3) M.tinta = Math.max(0, M.tinta - (['torneio', 'liga', 'grande'].includes(b.kind) ? 1.6 : 0.55));
  }
  onDay() {
    for (const def of LOTS) {
      const s = this.game.state.lots[def.id];
      if (!s.opened) continue;
      const M = this.m(def.id);
      // o zelador costura a rede
      if (M.rede && this.game.staff.has(def.id, 'zelador')) { M.rede = 0; this.game.ui.toast(`🧵 O zelador costurou a rede do ${def.name}`, 'info'); }
    }
  }
  satPenalty(b) {
    const s = this.game.state.lots[b.lot];
    if (!s) return 0;
    const M = this.m(b.lot);
    const night = b.hour >= 18 || b.hour < 6;
    return (night ? M.luz * 5 : 0) + (M.rede ? 2 : 0) + Math.max(0, 50 - M.tinta) * 0.12;
  }
  costs(id) {
    const s = this.game.state.lots[id], M = this.m(id), big = LOT_BY_ID[id].big ? 1.5 : 1;
    return { luz: M.luz * 90, rede: 45, tinta: Math.round((100 - M.tinta) * s.level * 3 * big), geral: Math.round(450 * s.level * big) };
  }
  fix(id, what) {
    const M = this.m(id), c = this.costs(id)[what];
    if (!this.game.economy.spend(c, 'upkeep')) return;
    if (what === 'luz') M.luz = 0; if (what === 'rede') M.rede = 0; if (what === 'tinta') M.tinta = 100;
    this.game.ui.toast({ luz: '💡 Lâmpadas trocadas!', rede: '🥅 Rede nova!', tinta: '🎨 Arquibancada pintada!' }[what], 'good');
  }
  // reforma geral: fecha o campo 2 dias, pedreiros trabalhando, volta tudo novinho
  reforma(id) {
    const G = this.game, s = G.state.lots[id], def = LOT_BY_ID[id];
    if (s.reforma) return;
    if (!G.economy.spend(this.costs(id).geral, 'renovation')) return;
    s.reforma = { until: G.time.now + 2 * 1440 };
    let n = 0;
    for (const b of G.booking.list) if (b.lot === id && b.status === 'booked' && b.start < s.reforma.until) { b.status = 'cancelled'; n++; }
    G.ui.toast(`🏗️ ${def.name} fechado para reforma por 2 dias${n ? ` (${n} reservas remarcadas)` : ''}`, 'info');
    G.emit('lotChanged', id);
  }
  finish(id) {
    const G = this.game, s = G.state.lots[id], def = LOT_BY_ID[id];
    delete s.reforma;
    s.cond = 100; s.warnedWear = false;
    Object.assign(this.m(id), { luz: 0, rede: 0, tinta: 100 });
    G.state.rep = clamp(G.state.rep + 2, 0, 100);
    G.ui.toast(`✨ Reforma concluída: o ${def.name} está novinho! +2 de reputação`, 'good');
    news(G, `🏗️ ${def.name} reabre reformado`, 'Gramado novo, arquibancada pintada, refletores e redes trocados. A galera já marcou horário.');
    G.emit('lotChanged', id);
  }

  // ---------- desenhos ----------
  drawOver(def) {
    const s = this.game.state.lots[def.id], M = this.m(def.id), view = this.game.terrain.views[def.id];
    const key = `${s.level}:${M.luz}:${M.rede}:${Math.round(M.tinta / 8)}:${view.goalGroup?.uuid}:${view.stand?.uuid}`;
    const o = this.over[def.id];
    if (o && o.key === key) return;
    if (o) o.g.removeFromParent();
    const g = new THREE.Group();
    // refletores queimados: tampa escura na cabeça da torre
    this.towers(def, s.level).slice(0, M.luz).forEach((t) => {
      const tw = new THREE.Group(); tw.position.set(def.cx + t.x, 0, def.cz + t.z); tw.rotation.y = Math.atan2(-t.x, -t.z); tw.scale.setScalar(t.s);
      const head = new THREE.Group(); head.position.y = 5.4; head.rotation.x = 0.55; tw.add(head);
      head.add(box(1.34, 0.8, 0.05, '#1c1f22', 0, 0, 0.12, false));
      g.add(tw);
    });
    // rede rasgada: um pedaço caído no fundo do gol
    if (M.rede && view.goalGroup?.children[0]) {
      const goal = view.goalGroup.children[0], p = new THREE.Vector3(); goal.getWorldPosition(p);
      const flap = mk(new THREE.PlaneGeometry(0.7, 0.55), new THREE.MeshLambertMaterial({ color: '#9aa3a8', side: THREE.DoubleSide, transparent: true, opacity: 0.85 }), false, false);
      flap.position.set(p.x + (goal.rotation.y === 0 ? -0.55 : 0.55), 0.45, p.z + 0.5); flap.rotation.set(0.3, Math.PI / 2, 0.5);
      g.add(flap);
      g.add(box(0.05, 0.4, 0.5, '#2a2a2a', p.x + (goal.rotation.y === 0 ? -0.86 : 0.86), 0.7, p.z + 0.4, false)); // buraco
    }
    // arquibancada descascando: manchas na frente
    if (view.stand && M.tinta < 92 && s.level < 5) {
      const bb = new THREE.Box3().setFromObject(view.stand);
      const n = Math.round((100 - M.tinta) / 7);
      const rng = (k) => (Math.sin(k * 91.7 + def.cx) * 43758.5) % 1;
      for (let i = 0; i < n; i++) {
        const r1 = Math.abs(rng(i)), r2 = Math.abs(rng(i + 50));
        g.add(box(rand(0.25, 0.6), rand(0.12, 0.3), 0.02, pick(['#a39b8a', '#8c8576', '#b8b0a0']), bb.min.x + 0.3 + r1 * (bb.max.x - bb.min.x - 0.6), bb.min.y + 0.15 + r2 * (bb.max.y - bb.min.y) * 0.5, bb.max.z + 0.012, false));
      }
    }
    this.game.world.scene.add(g);
    this.over[def.id] = { g, key };
  }
  drawWorks(def) {
    const G = this.game, L = lotLayout(def), w = { group: new THREE.Group(), men: [], mixer: null };
    G.world.scene.add(w.group);
    // betoneira, tijolos, sacos de cimento e andaime
    const mix = new THREE.Group();
    const drum = cyl(0.35, 0.5, 0.8, 10, '#e67e22', 0, 0.9, 0); drum.rotation.z = 0.9; mix.add(drum);
    mix.add(box(0.9, 0.3, 0.5, '#555', 0, 0.3, 0));
    mix.position.set(def.cx - L.hl * 0.5, 0.02, def.cz + L.hf + 1.2); w.group.add(mix); w.mixer = drum;
    for (let i = 0; i < 6; i++) w.group.add(box(0.5, 0.25, 0.25, '#b5533c', def.cx - L.hl * 0.5 + 1.2 + (i % 3) * 0.52, 0.14 + Math.floor(i / 3) * 0.26, def.cz + L.hf + 1.3));
    for (let i = 0; i < 3; i++) w.group.add(box(0.45, 0.15, 0.3, '#d8d2c4', def.cx + L.hl * 0.4 + i * 0.5, 0.1, def.cz + L.hf + 1.3));
    for (const sx of [-1, 1]) for (const k of [0, 1, 2]) w.group.add(box(0.05, 2.4, 0.05, '#7f8c8d', def.cx + sx * 1.5, 1.2, def.cz - L.hf - 0.6 - k * 0.45));
    for (const y of [0.8, 1.6, 2.3]) w.group.add(box(3.1, 0.05, 1.0, '#a0743f', def.cx, y, def.cz - L.hf - 1.05));
    // pedreiros
    const spots = [[-L.hl * 0.4, L.hf + 1.1], [L.hl * 0.3, -L.hf * 0.3], [-L.hl * 0.2, L.hf * 0.2], [0.8, -L.hf - 1.0], [L.hl * 0.6, L.hf * 0.5]];
    for (const [x, z] of spots) {
      const c = person(G, { shirt: pick(['#2c3e50', '#7f8c8d', '#e67e22']), helmet: '#f4d03f', pants: '#34495e', regata: false, saia: false, chinelo: null }, def.cx + x, def.cz + z, w.group);
      c.root.position.y = 0.02;
      w.men.push({ c, home: { x: def.cx + x, z: def.cz + z }, path: [], wait: rand(1, 4) });
    }
    this.works[def.id] = w;
  }
  update(dt) {
    const G = this.game, sp = G.time.speed, ws = dt * sp;
    this._t = (this._t || 0) - dt;
    if (this._t <= 0) {
      this._t = 0.5;
      for (const def of LOTS) {
        const s = G.state.lots[def.id];
        if (!s.opened) { if (this.over[def.id]) { this.over[def.id].g.removeFromParent(); delete this.over[def.id]; } continue; }
        this.drawOver(def);
        if (s.reforma && !this.works[def.id]) this.drawWorks(def);
        if (!s.reforma && this.works[def.id]) { const w = this.works[def.id]; for (const m of w.men) m.c.dispose(); w.group.removeFromParent(); delete this.works[def.id]; }
        if (s.reforma && G.time.now >= s.reforma.until) this.finish(def.id);
      }
    }
    // refletor queimado ilumina menos de verdade
    for (const def of LOTS) {
      const s = G.state.lots[def.id], M = s.manut;
      if (!M?.luz) continue;
      const nt = this.towers(def, s.level).length || 1, k = 1 - M.luz / nt;
      for (const P of G.terrain.views[def.id].fieldLights || []) P.intensity *= k;
    }
    for (const id in this.works) {
      const w = this.works[id];
      w.mixer.rotation.y += dt * 2 * (sp ? 1 : 0);
      for (const m of w.men) {
        if (m.wait > 0) { m.wait -= ws; m.c.pose = 'work'; m.c.stop(ws); }
        else if (walk(m, ws, 0.9)) { m.wait = rand(3, 8); m.path = [{ x: m.home.x + rand(-2, 2), z: m.home.z + rand(-1, 1) }]; m.c.pose = 'idle'; }
        m.c.root.position.y = 0.02;
        m.c.update(sp ? dt : 0);
      }
    }
  }
  lotHtml(id) {
    const s = this.game.state.lots[id];
    if (!s.opened || s.level < 2) return '';
    const M = this.m(id), c = this.costs(id), def = LOT_BY_ID[id];
    const nt = this.towers(def, s.level).length;
    if (s.reforma) {
      const left = Math.max(0, Math.ceil((s.reforma.until - this.game.time.now) / 60));
      return `<div class="sec"><h3>🏗️ Em reforma</h3><div class="muted small">Fechado para reforma geral. Reabre em ${left} h, com tudo novo.</div></div>`;
    }
    const row = (label, val, act, cost, ok) => `<div class="row between"><span>${label}</span><span>${val} ${ok ? '' : `<button class="btn small" data-act="${act}">${fmtMoney(cost)}</button>`}</span></div>`;
    return `<div class="sec"><h3>🔧 Manutenção</h3>
      ${nt ? row('💡 Refletores', `${nt - M.luz}/${nt} acesos`, 'manluz', c.luz, !M.luz) : ''}
      ${row('🥅 Redes', M.rede ? 'uma rasgada' : 'inteiras', 'manrede', c.rede, !M.rede)}
      ${s.level >= 3 && s.level < 5 || s.level >= 5 ? row('🎨 Pintura da arquibancada', `${Math.round(M.tinta)}%`, 'mantinta', c.tinta, M.tinta >= 95) : ''}
      <div class="row gap" style="margin-top:6px"><button class="btn small" data-act="manreforma">🏗️ Reforma geral — ${fmtMoney(c.geral)}</button>
      <span class="muted small">Fecha 2 dias e volta tudo novo (+2 de reputação).</span></div>
      <div class="muted small">Refletor queimado e arquibancada feia derrubam a satisfação. O zelador costura a rede.</div></div>`;
  }
  onAction(act, a, id) {
    if (!id || !LOT_BY_ID[id]) return false;
    if (act === 'manluz') { this.fix(id, 'luz'); return true; }
    if (act === 'manrede') { this.fix(id, 'rede'); return true; }
    if (act === 'mantinta') { this.fix(id, 'tinta'); return true; }
    if (act === 'manreforma') {
      const cost = this.costs(id).geral;
      this.game.ui.showModal({ icon: '🏗️', title: 'Reforma geral?', text: `O ${LOT_BY_ID[id].name} fica fechado por 2 dias (as reservas desse período são canceladas). Volta com gramado, pintura, redes e refletores novos.<br><br>Custo: <b>${fmtMoney(cost)}</b>`,
        options: [{ label: 'Reformar', act: () => { this.reforma(id); this.game.ui.render?.(); } }, { label: 'Agora não' }] });
      return true;
    }
    return false;
  }
}
