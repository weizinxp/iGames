// Prefeitura: alvarás com vistoria (e o fiscal visitando o campo) e obras de acesso (ônibus e ciclovia)
import * as THREE from 'three';
import { LOTS, LOT_BY_ID, SKINS, HAIRS } from '../config.js';
import { rand, pick, clamp, fmtMoney } from '../utils.js';
import { box, cyl, mk, mat, labelTex } from '../world/Builders.js';
import { Character, casualLook } from '../world/Character.js';
import { lotLayout } from '../world/TerrainSystem.js';

export const LICENSES = {
  noturno: { name: 'Alvará noturno', icon: '🌙', cost: 1500, days: 2, desc: 'Permite funcionar depois das 22h.' },
  eventos: { name: 'Alvará de eventos', icon: '🎪', cost: 2500, days: 3, desc: 'Necessário para campeonatos e eventos especiais.' },
  bombeiros: { name: 'Laudo dos bombeiros', icon: '🚒', cost: 6000, days: 3, minLevel: 5, desc: 'Necessário para os jogos grandes na arena.' },
};
export const WORKS = {
  onibus: { name: 'Linha de ônibus até os campos', icon: '🚌', cost: 6000, demand: 1.12, desc: 'Um ponto na porta do seu campo: +12% de clientes.' },
  ciclovia: { name: 'Ciclovia na rua dos campos', icon: '🚲', cost: 4000, demand: 1.06, rep: 2, desc: 'Ciclovia e bicicletário: +6% de clientes e +2 de reputação.' },
};

export class CityHall {
  constructor(game) {
    this.game = game;
    this.vis = new THREE.Group();
    game.world.scene.add(this.vis);
    this.visKey = '';
    this.anim = [];
    this.inspector = null;
    game.on('day', (d) => this.onDay(d));
  }
  get state() { return this.game.state; }
  ensure() {
    const s = this.state;
    if (s.licenses) return;
    // jogos antigos: quem já usava algo continua com o alvará
    s.licenses = {};
    if (LOTS.some((l) => s.lots[l.id].closeHour > 22)) s.licenses.noturno = { status: 'ok' };
    if ((s.tournaments || []).length || (s.stats.events || 0) > 0) s.licenses.eventos = { status: 'ok' };
    if (LOTS.some((l) => s.lots[l.id].level >= 5)) s.licenses.bombeiros = { status: 'ok' };
    s.works ||= {};
  }
  has(key) { this.ensure(); return this.state.licenses[key]?.status === 'ok'; }
  demandFactor() { this.ensure(); const w = this.state.works || {}; return (w.onibus ? WORKS.onibus.demand : 1) * (w.ciclovia ? WORKS.ciclovia.demand : 1); }
  mainLot() { const s = this.state; return LOTS.filter((l) => s.lots[l.id].opened).sort((a, b) => s.lots[b.id].level - s.lots[a.id].level)[0] || null; }
  request(key) {
    this.ensure();
    const L = LICENSES[key], cur = this.state.licenses[key];
    if (cur?.status === 'ok' || cur?.status === 'pending') return;
    if (L.minLevel && !LOTS.some((l) => this.state.lots[l.id].level >= L.minLevel)) { this.game.ui.toast(`Precisa de um campo nível ${L.minLevel}`, 'warn'); return; }
    const cost = cur?.status === 'failed' ? Math.round(L.cost / 2) : L.cost;
    if (!this.game.economy.spend(cost, 'licenses')) return;
    this.state.licenses[key] = { status: 'pending', until: this.game.time.day + L.days };
    this.game.ui.toast(`🏛️ Pedido de ${L.name} enviado. Vistoria no dia ${this.state.licenses[key].until}.`, 'info');
  }
  // nota da vistoria: estrutura limpa, segura e bem cuidada passa
  inspectionChance() {
    const s = this.state, C = this.game.construction;
    const lots = LOTS.filter((l) => s.lots[l.id].opened);
    if (!lots.length) return 0.5;
    let p = 0.45;
    if (lots.every((l) => C.hasItem(l.id, 'bin'))) p += 0.15;
    if (lots.some((l) => this.game.staff.has(l.id, 'seguranca'))) p += 0.15;
    const cond = lots.reduce((a, l) => a + (s.lots[l.id].cond ?? 100), 0) / lots.length;
    if (cond >= 60) p += 0.1;
    if (lots.some((l) => s.lots[l.id].upg?.cameras)) p += 0.1;
    if (lots.some((l) => C.hasItem(l.id, 'water') || s.lots[l.id].level >= 3)) p += 0.05;
    return clamp(p, 0.2, 0.97);
  }
  onDay(day) {
    this.ensure();
    for (const [key, lic] of Object.entries(this.state.licenses)) {
      if (lic.status !== 'pending' || day < lic.until) continue;
      const L = LICENSES[key];
      if (Math.random() < this.inspectionChance()) {
        lic.status = 'ok';
        this.game.ui.showModal({ icon: '✅', title: `${L.name} aprovado!`, text: `O fiscal da prefeitura vistoriou os campos e aprovou. ${L.desc}`, options: [{ label: 'Ótimo!' }] });
      } else {
        lic.status = 'failed';
        this.game.ui.showModal({ icon: '❌', title: `${L.name} negado`, text: 'O fiscal reprovou a vistoria. Dicas: lixeira em todos os campos, segurança contratado, gramado cuidado e câmeras ajudam. Um novo pedido custa metade do preço.', options: [{ label: 'Vou arrumar' }] });
      }
      this.state.cityFacts && (this.state.cityFacts.partner = `Prefeitura ${lic.status === 'ok' ? 'aprova' : 'nega'} ${L.name.toLowerCase()} dos campos`);
    }
  }
  buyWork(key) {
    this.ensure();
    const w = WORKS[key];
    if (this.state.works[key]) return;
    if (!this.game.economy.spend(w.cost, 'licenses')) return;
    this.state.works[key] = { since: this.game.time.day };
    if (w.rep) this.state.rep = clamp(this.state.rep + w.rep, 0, 100);
    for (const l of LOTS) if (this.state.lots[l.id].opened) this.game.booking.refill(l.id);
    this.game.ui.toast(`${w.icon} ${w.name}: obra entregue! ${w.desc}`, 'good');
    this.visKey = '';
  }

  // ---------- visual ----------
  buildVisuals() {
    const s = this.state, main = this.mainLot();
    const key = `${!!s.works?.onibus}${!!s.works?.ciclovia}:${main?.id}`;
    if (key === this.visKey) return;
    this.visKey = key;
    this.vis.clear(); this.anim = [];
    if (s.works?.ciclovia) this.buildBikeLane();
    if (s.works?.onibus && main) this.buildBusLine(main);
  }
  buildBikeLane() {
    const g = this.vis;
    g.add(box(200, 0.065, 0.8, '#b8483d', 0, 0.035, -2.45, false));
    for (let x = -98; x < 98; x += 3) g.add(box(1.4, 0.07, 0.06, '#ffffff', x, 0.036, -2.05, false));
    for (const def of LOTS) {
      if (!this.state.lots[def.id].opened) continue;
      for (let i = 0; i < 3; i++) { const r = mk(new THREE.TorusGeometry(0.28, 0.03, 4, 10, Math.PI), mat('#7d8790')); r.position.set(def.cx + 3.2 + i * 0.5, 0.18, -4.9); g.add(r); }
    }
    // ciclistas
    for (let i = 0; i < 3; i++) {
      const rider = new THREE.Group();
      const bike = new THREE.Group();
      for (const sx of [-0.35, 0.35]) { const w = mk(new THREE.TorusGeometry(0.2, 0.03, 4, 10), mat('#222')); w.position.set(sx, 0.22, 0); bike.add(w); }
      const frame = box(0.75, 0.05, 0.05, pick(['#e64b3c', '#2f7de1', '#27ae60']), 0, 0.4, 0); frame.rotation.z = 0.15; bike.add(frame);
      bike.rotation.y = Math.PI / 2; rider.add(bike);
      const c = new Character({ shirt: pick(['#f39c12', '#1abc9c', '#e84393', '#ffffff']), shorts: '#2c3e50', skin: pick(SKINS), hair: pick(HAIRS), helmet: '#f5c518' });
      c.pose = 'sit'; c.root.position.y = 0.25; rider.add(c.root);
      const dir = i % 2 ? 1 : -1;
      rider.position.set(rand(-90, 90), 0, -2.45); rider.rotation.y = dir > 0 ? Math.PI / 2 : -Math.PI / 2;
      g.add(rider);
      this.anim.push((dt) => { rider.position.x += dir * 3 * dt; if (rider.position.x > 98) rider.position.x = -98; if (rider.position.x < -98) rider.position.x = 98; c.update(dt); for (const ch of bike.children) if (ch.geometry?.type === 'TorusGeometry') ch.rotation.z -= dir * dt * 8; });
    }
  }
  buildBusLine(main) {
    const g = this.vis;
    const sx = main.cx + 8.5;
    const stop = new THREE.Group();
    stop.add(box(2.2, 0.08, 0.9, '#2f6fb5', 0, 2.2, 0)); stop.add(box(2.2, 1.5, 0.05, '#bcdcef', 0, 1.25, 0.4));
    for (const x of [-1, 1]) stop.add(box(0.08, 2.2, 0.08, '#2f6fb5', x, 1.1, 0.35));
    stop.add(box(1.8, 0.1, 0.35, '#8a5a32', 0, 0.5, 0.15));
    const sign = mk(new THREE.PlaneGeometry(1.2, 0.35), new THREE.MeshBasicMaterial({ map: labelTex('🚌 LINHA DOS CAMPOS', { bg: '#2f6fb5', fg: '#fff', w: 320, h: 64, font: 'bold 26px system-ui' }) }), false, false);
    sign.position.set(0, 2.55, 0.1); stop.add(sign);
    stop.position.set(sx, 0.16, -4.6); g.add(stop);
    const bus = new THREE.Group();
    bus.add(box(5, 1.5, 1.2, '#2f6fb5', 0, 1.0, 0)); bus.add(box(4.2, 0.5, 1.22, '#cfe3ee', 0.2, 1.35, 0));
    for (const x of [-1.7, 1.7]) for (const z of [-0.55, 0.55]) { const w = cyl(0.28, 0.28, 0.16, 10, '#222', x, 0.28, z); w.rotation.x = Math.PI / 2; bus.add(w); }
    bus.rotation.y = Math.PI; bus.position.set(100, 0.06, -1.5); g.add(bus);
    let wait = 0;
    const riders = [];
    this.anim.push((dt) => {
      for (let i = riders.length - 1; i >= 0; i--) {
        const r = riders[i];
        if (r.c.moveTo(r.tx, r.tz, 1.3, dt, 0.1)) { r.c.dispose(); riders.splice(i, 1); } else r.c.update(dt);
        r.c.root.position.y = 0.16;
      }
      if (wait > 0) { wait -= dt; return; }
      const before = bus.position.x;
      bus.position.x -= 5 * dt;
      if (before > sx && bus.position.x <= sx) {
        wait = 3.5;
        // desce gente do ônibus quando o campo está aberto
        if (riders.length < 4) for (let i = 0; i < 2; i++) {
          const c = new Character(casualLook({ shirt: pick(['#e64b3c', '#2f7de1', '#f4d03f', '#ffffff']), shorts: '#2c3e50', skin: pick(SKINS), hair: pick(HAIRS) }));
          c.setPos(sx + rand(-1, 1), -3.7); c.root.position.y = 0.16; g.add(c.root);
          riders.push({ c, tx: main.cx + rand(-1, 1), tz: -5.2 });
        }
      }
      if (bus.position.x < -100) bus.position.x = 100;
    });
  }
  // fiscal andando pelo campo principal no dia da vistoria
  updateInspector(dt) {
    const s = this.state, t = this.game.time, h = t.hour;
    const pending = Object.values(s.licenses || {}).some((l) => l.status === 'pending' && l.until === t.day + 1 || (l.status === 'pending' && l.until === t.day));
    const main = this.mainLot();
    const want = pending && main && h >= 9 && h < 13 && this.game.time.speed <= 4;
    if (want && !this.inspector) {
      const c = new Character({ shirt: '#ecf0f1', shorts: '#34495e', skin: pick(SKINS), hair: pick(HAIRS) });
      const clip = box(0.18, 0.24, 0.03, '#8a5a32', 0, -0.25, 0.08); c.arms[1].add(clip);
      const L = lotLayout(main);
      c.setPos(main.cx, main.cz + L.hd - 0.5);
      this.game.world.scene.add(c.root);
      this.inspector = { c, main, L, tx: main.cx, tz: main.cz, wait: 0 };
    } else if (!want && this.inspector) { this.inspector.c.dispose(); this.inspector = null; }
    const i = this.inspector;
    if (!i) return;
    const ws = Math.min(this.game.time.speed, 4) * dt;
    if (i.wait > 0) { i.wait -= ws; i.c.stop(ws); i.c.pose = 'idle'; if (Math.random() < dt) i.c.play('point', 0.8); }
    else if (i.c.moveTo(i.tx, i.tz, 1.0, ws, 0.1)) { i.wait = rand(2, 4); i.tx = i.main.cx + rand(-i.L.hw + 1, i.L.hw - 1); i.tz = i.main.cz + (Math.random() < 0.5 ? 1 : -1) * rand(i.L.hf + 0.6, i.L.hd - 0.6); }
    i.c.update(this.game.time.speed ? dt : 0);
  }
  update(dt) {
    this.ensure();
    this._t = (this._t || 0) - dt;
    if (this._t <= 0) { this._t = 2; this.buildVisuals(); }
    for (const a of this.anim) a(dt);
    this.updateInspector(dt);
  }

  // ---------- painel ----------
  html() {
    this.ensure();
    const s = this.state, day = this.game.time.day;
    const lic = Object.entries(LICENSES).map(([k, L]) => {
      const cur = s.licenses[k];
      const st = cur?.status;
      const right = st === 'ok' ? '<span class="pill green">Aprovado</span>' : st === 'pending' ? `<span class="pill amber">Vistoria dia ${cur.until}</span>`
        : `<button class="btn small primary" data-act="lic" data-k="${k}">${st === 'failed' ? 'Pedir de novo' : 'Pedir'} — ${fmtMoney(st === 'failed' ? Math.round(L.cost / 2) : L.cost)}</button>`;
      return `<div class="staff ${st === 'ok' ? 'on' : ''}"><span class="ic">${L.icon}</span><div><b>${L.name}</b><div class="muted small">${L.desc}${st === 'failed' ? ' <b class="neg">Reprovado na última vistoria.</b>' : ''}</div></div>${right}</div>`;
    }).join('');
    const works = Object.entries(WORKS).map(([k, w]) => `<div class="staff ${s.works[k] ? 'on' : ''}"><span class="ic">${w.icon}</span><div><b>${w.name}</b><div class="muted small">${w.desc}</div></div>
      ${s.works[k] ? '<span class="pill green">Pronta</span>' : `<button class="btn small primary" data-act="work" data-k="${k}" ${s.money < w.cost ? 'disabled' : ''}>${fmtMoney(w.cost)}</button>`}</div>`).join('');
    return `${lic}<div class="muted small">Chance de aprovação na vistoria hoje: <b>${Math.round(this.inspectionChance() * 100)}%</b></div>
      <div class="mhead" style="margin-top:10px">Obras de acesso</div>${works}`;
  }
  onAction(act, a) {
    if (act === 'lic') this.request(a.dataset.k);
    else if (act === 'work') this.buyWork(a.dataset.k);
    else return false;
    return true;
  }
}
