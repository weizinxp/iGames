// Investimentos: melhorias permanentes do campo, marketing, imóveis para alugar e centro de treinamento
import * as THREE from 'three';
import { LOTS, LOT_BY_ID, CITIES } from '../config.js';
import { clamp, fmtMoney } from '../utils.js';
import { box, cyl } from '../world/Builders.js';

export const UPGRADES = {
  irrigacao: { name: 'Irrigação automática', icon: '💧', cost: 3000, minLevel: 2, desc: 'Gramado desgasta 25% menos e se recupera todo dia.' },
  led: { name: 'Iluminação LED', icon: '💡', cost: 4000, lit: true, desc: 'Energia 60% mais barata e +10% de procura à noite.' },
  wifi: { name: 'Wi-Fi para clientes', icon: '📶', cost: 1500, desc: '+3 de satisfação em todos os jogos.' },
  placar: { name: 'Placar eletrônico', icon: '🖥️', cost: 2500, minLevel: 2, desc: '+3 de satisfação e +15% de torcida.' },
  cameras: { name: 'Câmeras de segurança', icon: '📹', cost: 2000, desc: '+2 de satisfação e nada de multa por barulho.' },
  vestiario: { name: 'Vestiário premium', icon: '🚿', cost: 6000, minLevel: 3, desc: 'Clientes aceitam pagar 10% a mais e +4 de satisfação.' },
  bar: { name: 'Bar do clube', icon: '🍻', cost: 8000, minLevel: 2, desc: 'Rende todo dia com o movimento e aumenta as vendas em 30% durante os jogos.' },
  painel: { name: 'Placas de LED', icon: '📺', cost: 7000, minLevel: 3, desc: 'Fita de LED em volta do campo passando os anúncios: as placas de patrocínio rendem 35% a mais.' },
  anexo: { name: 'Ampliação do terreno', icon: '📐', cost: 5000, desc: 'Compra o terreno dos fundos: +7 m cercados para construir (até no estádio).' },
};

export const CAMPAIGNS = {
  panfleto: { name: 'Panfletos no bairro', icon: '📄', cost: 300, days: 3, demand: 1.15, rep: 0, desc: '+15% de clientes por 3 dias.' },
  radio: { name: 'Anúncio na rádio', icon: '📻', cost: 1500, days: 5, demand: 1.3, rep: 1, desc: '+30% de clientes por 5 dias.' },
  outdoor: { name: 'Outdoor na avenida', icon: '🪧', cost: 5000, days: 10, demand: 1.25, rep: 3, desc: '+25% de clientes por 10 dias e +3 de reputação.' },
  tv: { name: 'Comercial na TV', icon: '📺', cost: 20000, days: 14, demand: 1.5, rep: 6, minRep: 40, desc: '+50% de clientes por 14 dias e +6 de reputação.' },
};

export const HOUSES = [
  { name: 'Casa amarela da esquina', price: 12000 },
  { name: 'Sobrado da padaria', price: 16000 },
  { name: 'Casa com quintal', price: 20000 },
  { name: 'Casa da praça', price: 26000 },
  { name: 'Sobrado azul', price: 32000 },
  { name: 'Casarão antigo', price: 40000 },
  { name: 'Prédio de 3 andares', price: 60000 },
  { name: 'Galeria comercial', price: 90000 },
];
export const CT_LEVELS = [
  { name: 'Sem CT', mult: 1 },
  { name: 'CT básico', cost: 10000, mult: 1.4, desc: 'Campo de treino e academia simples.' },
  { name: 'CT moderno', cost: 25000, mult: 1.8, desc: 'Fisioterapia e análise de jogos.' },
  { name: 'CT de elite', cost: 60000, mult: 2.4, desc: 'Estrutura de clube grande. Jogadores também perdem menos com a idade.' },
];

export class InvestSystem {
  constructor(game) {
    this.game = game;
    this.markers = [];
    game.on('day', (d) => this.onDay(d));
  }
  get state() { return this.game.state; }
  has(lotId, key) { return !!this.state.lots[lotId]?.upg?.[key]; }
  buyUpgrade(lotId, key) {
    const u = UPGRADES[key], s = this.state.lots[lotId];
    if (this.has(lotId, key)) return;
    if (u.minLevel && s.level < u.minLevel) { this.game.ui.toast(`Precisa de campo nível ${u.minLevel}`, 'warn'); return; }
    if (u.lit && !this.game.construction.lotLit(lotId)) { this.game.ui.toast('O campo precisa ter iluminação', 'warn'); return; }
    if (!this.game.economy.spend(u.cost, 'invest')) return;
    (s.upg ||= {})[key] = true;
    s.invested += u.cost;
    this.game.ui.toast(`${u.icon} ${u.name} instalado no ${LOT_BY_ID[lotId].name}!`, 'good');
    if (key === 'anexo' || key === 'bar' || key === 'painel') this.game.terrain.rebuild(lotId); // cerca da ampliação / vão do balcão
    this.game.emit('lotChanged', lotId);
  }
  // ---------- Marketing ----------
  demandFactor(day) {
    let f = 1;
    for (const c of this.state.campaigns || []) if (c.until >= day) f = Math.max(f, CAMPAIGNS[c.key].demand);
    return f;
  }
  launch(key) {
    const c = CAMPAIGNS[key];
    if (c.minRep && this.state.rep < c.minRep) { this.game.ui.toast(`Precisa de ★ ${c.minRep}`, 'warn'); return; }
    if (!this.game.economy.spend(c.cost, 'marketing')) return;
    const day = this.game.time.day;
    (this.state.campaigns ||= []).push({ key, until: day + c.days });
    this.state.rep = clamp(this.state.rep + c.rep, 0, 100);
    // a procura dos próximos dias já sente o efeito
    for (const def of LOTS) if (this.state.lots[def.id].opened) this.game.booking.refill(def.id);
    this.game.ui.toast(`${c.icon} ${c.name} no ar! +${Math.round((c.demand - 1) * 100)}% de clientes por ${c.days} dias`, 'good');
    this.game.emit('rep');
  }
  // ---------- Imóveis ----------
  houseValue(i) { return Math.round(HOUSES[i].price * (1 + this.state.rep / 250)); }
  houseRent(i) { return Math.round(HOUSES[i].price / 75 * (1 + this.state.rep / 300)); }
  buyHouse(i) {
    const own = (this.state.houses ||= []);
    if (own.includes(i)) return;
    if (!this.game.economy.spend(this.houseValue(i), 'realty')) return;
    own.push(i);
    this.game.ui.toast(`🏠 Você comprou: ${HOUSES[i].name}. Aluguel de ${fmtMoney(this.houseRent(i))}/dia`, 'good');
    this.refreshMarkers();
  }
  sellHouse(i) {
    const own = this.state.houses || [];
    if (!own.includes(i)) return;
    this.state.houses = own.filter((x) => x !== i);
    this.game.economy.earn(this.houseValue(i), 'sale');
    this.refreshMarkers();
  }
  // bandeirinha com as cores do clube nas casas compradas
  refreshMarkers() {
    for (const m of this.markers) m.removeFromParent();
    this.markers = [];
    const houses = this.game.world.houses || [];
    const cl = this.state.club;
    for (const i of this.state.houses || []) {
      const h = houses[i];
      if (!h) continue;
      const g = new THREE.Group();
      g.add(cyl(0.04, 0.04, 2.4, 5, '#dddddd', 0, 1.2, 0));
      g.add(box(0.7, 0.42, 0.03, cl.colors[0], 0.36, 2.15, 0));
      g.add(box(0.7, 0.12, 0.035, cl.colors[1], 0.36, 2.15, 0));
      g.position.set(h.position.x + 1.8, 0, h.position.z - 2.3);
      this.game.world.scene.add(g);
      this.markers.push(g);
    }
  }
  // ---------- Centro de treinamento ----------
  ctLevel() { return this.state.team?.ct || 0; }
  buyCT() {
    const t = this.state.team;
    if (!t) return;
    const next = CT_LEVELS[(t.ct || 0) + 1];
    if (!next) return;
    if (!this.game.economy.spend(next.cost, 'invest')) return;
    t.ct = (t.ct || 0) + 1;
    (this.state.vivo ||= {}).ctCity ||= this.state.city; // o CT fica na cidade onde foi construído
    this.game.ui.toast(`🏋️ ${next.name} inaugurado! Jogadores evoluem mais rápido.`, 'good');
    this.game.emit('teamChanged');
  }
  // ---------- Rendimentos diários ----------
  onDay() {
    const st = this.state;
    let rent = 0;
    for (const i of st.houses || []) rent += this.houseRent(i);
    if (rent) this.game.economy.earn(rent, 'realty');
    let bar = 0;
    for (const def of LOTS) {
      const s = st.lots[def.id];
      if (!s.opened) continue;
      if (s.upg?.irrigacao) s.cond = Math.min(100, (s.cond ?? 100) + 4);
      if (s.upg?.bar) bar += Math.round(120 + st.rep * 2.5 + s.level * 40);
    }
    if (bar) this.game.economy.earn(bar, 'bar');
    st.campaigns = (st.campaigns || []).filter((c) => c.until >= this.game.time.day);
  }
  // ---------- Painéis ----------
  lotHtml(id) {
    const s = this.state.lots[id];
    const rows = Object.entries(UPGRADES).map(([k, u]) => {
      const has = this.has(id, k);
      const blocked = (u.minLevel && s.level < u.minLevel) ? `Nível ${u.minLevel}` : (u.lit && !this.game.construction.lotLit(id)) ? 'Precisa de luz' : null;
      return `<div class="staff ${has ? 'on' : ''}"><span class="ic">${u.icon}</span><div><b>${u.name}</b><div class="muted small">${u.desc}</div></div>
        ${has ? '<span class="pill green">Instalado</span>' : `<button class="btn small primary" data-act="upg" data-k="${k}" ${blocked || this.state.money < u.cost ? 'disabled' : ''}>${blocked ? '🔒 ' + blocked : fmtMoney(u.cost)}</button>`}</div>`;
    }).join('');
    return `<div class="sec"><h3>Investimentos no campo</h3>${rows}</div>`;
  }
  manageHtml() {
    const st = this.state, day = this.game.time.day;
    const active = (st.campaigns || []).filter((c) => c.until >= day);
    const camp = Object.entries(CAMPAIGNS).map(([k, c]) => {
      const run = active.find((a) => a.key === k);
      const locked = c.minRep && st.rep < c.minRep;
      return `<div class="staff ${run ? 'on' : ''}"><span class="ic">${c.icon}</span><div><b>${c.name}</b><div class="muted small">${c.desc}</div></div>
        ${run ? `<span class="pill green">Até dia ${run.until}</span>` : `<button class="btn small primary" data-act="camp" data-k="${k}" ${locked || st.money < c.cost ? 'disabled' : ''}>${locked ? `🔒 ★ ${c.minRep}` : fmtMoney(c.cost)}</button>`}</div>`;
    }).join('');
    const own = st.houses || [];
    const canHouses = (this.game.world.houses || []).length;
    const houses = HOUSES.slice(0, canHouses || HOUSES.length).map((h, i) => {
      const mine = own.includes(i);
      return `<div class="staff ${mine ? 'on' : ''}"><span class="ic">🏠</span><div><b>${h.name}</b><div class="muted small">Aluguel ${fmtMoney(this.houseRent(i))}/dia · vale ${fmtMoney(this.houseValue(i))}</div></div>
        ${mine ? `<button class="btn small ghost" data-act="hsell" data-i="${i}">Vender</button>` : `<button class="btn small primary" data-act="hbuy" data-i="${i}" ${st.money < this.houseValue(i) ? 'disabled' : ''}>Comprar</button>`}</div>`;
    }).join('');
    const rent = own.reduce((a, i) => a + this.houseRent(i), 0);
    return `<div class="sec"><h3>Marketing</h3>${camp}<div class="muted small">Campanhas não se somam: vale a mais forte ativa.</div></div>
      <div class="sec"><h3>Imóveis do bairro ${rent ? `· ${fmtMoney(rent)}/dia` : ''}</h3>${houses}<div class="muted small">Casas compradas ganham uma bandeira do seu clube e valorizam com a sua reputação.</div></div>`;
  }
  teamHtml() {
    const lv = this.ctLevel(), next = CT_LEVELS[lv + 1];
    const ctCity = this.state.vivo?.ctCity || 'palmeiras', here = this.state.city === ctCity;
    const where = lv ? `<div class="row between"><span>📍 Fica em <b>${CITIES[ctCity]?.name || ctCity}</b></span>${here ? '' : `<button class="btn small" data-act="ctmove" ${this.state.money < 20000 ? 'disabled' : ''}>Trazer o CT para cá — R$ 20.000</button>`}</div>${here ? '' : (this.state.vivo?.nucleos?.[this.state.city] ? '<div class="muted small">🏫 Esta cidade tem um <b>Núcleo de base</b> do clube: mensalidade todo dia e chance de revelar talento toda semana.</div>' : `<div class="row between"><span class="muted small">🏫 Aqui dá para ter um <b>Núcleo de base</b>: escolinha do clube que revela talentos e rende mensalidade.</span><button class="btn small primary" data-act="nucleo" ${this.state.money < 15000 ? 'disabled' : ''}>Construir — R$ 15.000</button></div>`)}` : '';
    return `<div class="sec"><h3>Centro de treinamento</h3>${where}<div class="row between"><span>${CT_LEVELS[lv].name}</span><b>evolução ×${CT_LEVELS[lv].mult}</b></div>
      ${next ? `<div class="muted small">${next.name}: ${next.desc} Evolução ×${next.mult}.</div><button class="btn primary wide" data-act="ctbuy" ${this.state.money < next.cost ? 'disabled' : ''}>Construir ${next.name} — ${fmtMoney(next.cost)}</button>` : '<div class="muted small">Seu CT está no nível máximo.</div>'}</div>`;
  }
  onAction(act, a, lotId) {
    switch (act) {
      case 'upg': this.buyUpgrade(lotId, a.dataset.k); return true;
      case 'camp': this.launch(a.dataset.k); return true;
      case 'hbuy': this.buyHouse(+a.dataset.i); return true;
      case 'hsell': if (confirm('Vender este imóvel?')) this.sellHouse(+a.dataset.i); return true;
      case 'ctbuy': this.buyCT(); return true;
      case 'ctmove': if (this.game.economy.spend(20000, 'build')) { this.state.vivo.ctCity = this.state.city; this.game.ui.toast('🏗️ O CT do clube agora fica nesta cidade', 'good'); this.game.emit('teamChanged'); } return true;
    }
    return false;
  }
}
