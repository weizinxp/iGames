// Sócio-torcedor: planos semanais que dão renda fixa e enchem a torcida
import { LOTS, LEVELS } from '../config.js';
import { rand, clamp, fmtMoney } from '../utils.js';

export const PLANS = {
  bronze: { name: 'Bronze', icon: '🥉', ref: 15, share: 0.62, color: '#c98b4f', perks: 'Carteirinha e desconto na lanchonete' },
  prata: { name: 'Prata', icon: '🥈', ref: 35, share: 0.28, color: '#9aa5ad', perks: 'Prioridade nos ingressos e camisa no aniversário' },
  ouro: { name: 'Ouro', icon: '🥇', ref: 70, share: 0.1, color: '#e2b23a', perks: 'Lugar cativo, encontro com o time e nome no mural' },
};

export class SociosSystem {
  constructor(game) {
    this.game = game;
    game.on('day', (d) => this.onDay(d));
  }
  get state() { return this.game.state; }
  data() {
    return (this.state.socios ||= { active: false, plans: { bronze: { price: 15, members: 0 }, prata: { price: 35, members: 0 }, ouro: { price: 70, members: 0 } }, history: [], campaignUntil: 0, best: 0 });
  }
  unlocked() { const s = this.state; return s.rep >= 15 && LOTS.some((l) => s.lots[l.id].opened && s.lots[l.id].level >= 2); }
  total() { const d = this.data(); return Object.values(d.plans).reduce((a, p) => a + p.members, 0); }
  weekly() { const d = this.data(); return Object.values(d.plans).reduce((a, p) => a + p.members * p.price, 0); }
  // quantos torcedores a mais aparecem nos jogos
  fanBonus(special) { const t = this.data().active ? this.total() : 0; return special ? Math.round(t / 10) : Math.min(15, Math.round(t / 40)); }
  base() {
    const s = this.state;
    const maxLevel = Math.max(1, ...LOTS.map((l) => (s.lots[l.id].opened ? s.lots[l.id].level : 0)));
    const seats = LOTS.reduce((a, l) => a + (this.game.terrain.seatsFor(l.id).length + (this.game.terrain.views[l.id].arenaSeats?.length || 0)), 0);
    let b = 8 + s.rep * 1.5 + maxLevel * 15 + seats / 4 + (s.stats.titles || 0) * 10;
    const t = s.team;
    if (t) b += (5 - t.division) * 40 + (t.eliteTitles || 0) * 120 + (t.promotions || 0) * 30;
    if (this.state.items.some((i) => i.type === 'store')) b *= 1.15;
    const y = s.year;
    const sat = y?.satn ? y.satsum / y.satn : 65;
    b *= 0.7 + sat / 170;
    if (this.data().campaignUntil >= this.game.time.day) b *= 1.3;
    return b;
  }
  target(key) {
    const p = PLANS[key], d = this.data().plans[key];
    return this.base() * p.share * Math.exp(-(d.price / p.ref - 1) * 1.8);
  }
  launch() {
    const d = this.data();
    if (!this.unlocked()) { this.game.ui.toast('Precisa de ★ 15 e um campo nível 2', 'warn'); return; }
    d.active = true;
    for (const k of Object.keys(PLANS)) d.plans[k].members = Math.max(d.plans[k].members, Math.round(this.target(k) * 0.25));
    this.game.ui.toast(`💳 Programa de sócio-torcedor lançado! ${this.total()} pessoas já se associaram`, 'good');
  }
  campaign() {
    const d = this.data();
    if (!this.game.economy.spend(2000, 'marketing')) return;
    d.campaignUntil = this.game.time.day + 7;
    this.game.ui.toast('📣 Campanha de sócios no ar por 7 dias: +30% de interesse', 'good');
  }
  onDay(day) {
    const d = this.data();
    if (!d.active) return;
    for (const k of Object.keys(PLANS)) {
      const p = d.plans[k];
      const tgt = this.target(k);
      p.prev = p.members;
      p.members = Math.max(0, Math.round(p.members + (tgt - p.members) * 0.25 + rand(-1, 1) * Math.sqrt(p.members + 1) * 0.3));
    }
    const total = this.total();
    d.history.push(total);
    if (d.history.length > 14) d.history.shift();
    for (const m of [50, 100, 250, 500, 1000, 2500]) if (total >= m && d.best < m) { d.best = m; this.game.ui.toast(`🎉 ${m} sócios-torcedores! A torcida está crescendo`, 'good'); }
    // pagamento toda segunda-feira
    if ((day - 1) % 7 === 0) {
      const v = this.weekly();
      if (v > 0) { this.game.economy.earn(v, 'socios'); this.game.ui.toast(`💳 Pagamento dos sócios: ${fmtMoney(v)} (${total} sócios)`, 'good'); }
    }
    this.state.rep = clamp(this.state.rep + Math.min(0.5, total / 1500), 0, 100);
  }
  html() {
    const d = this.data(), cl = this.state.club;
    if (!this.unlocked() && !d.active) return '<div class="muted small">🔒 Com ★ 15 e um campo nível 2, você pode lançar o programa de sócio-torcedor: renda toda semana e mais torcida nos jogos.</div>';
    if (!d.active) return `<div class="muted small">Torcedores pagam toda semana para apoiar o ${cl.name}. Quanto melhor a estrutura, o time e a satisfação, mais gente se associa.</div><button class="btn primary wide" data-act="soclaunch">💳 Lançar o sócio-torcedor</button>`;
    const total = this.total();
    const h = d.history;
    const max = Math.max(1, ...h);
    const spark = h.length > 1 ? `<svg viewBox="0 0 140 30" class="spark"><polyline fill="none" stroke="#3f9b5f" stroke-width="2" points="${h.map((v, i) => `${(i / (h.length - 1)) * 140},${28 - (v / max) * 26}`).join(' ')}"/></svg>` : '';
    const rows = Object.entries(PLANS).map(([k, p]) => {
      const pl = d.plans[k];
      const trend = pl.prev === undefined ? '' : pl.members > pl.prev ? '<span class="pos">▲</span>' : pl.members < pl.prev ? '<span class="neg">▼</span>' : '';
      return `<div class="plan" style="border-left-color:${p.color}"><div><b>${p.icon} ${p.name}</b> · ${pl.members} sócios ${trend}<div class="muted small">${p.perks}</div></div>
        <div class="stepper sm"><button data-act="socprice" data-k="${k}" data-v="-5">−</button><b>${fmtMoney(pl.price)}</b><button data-act="socprice" data-k="${k}" data-v="5">+</button></div></div>`;
    }).join('');
    const camp = d.campaignUntil >= this.game.time.day;
    return `<div class="carteira" style="background:linear-gradient(135deg, ${cl.colors[0]}, ${cl.colors[0]}cc)"><img src="${this.game.ui.crest(cl, 48)}"><div><div class="small">SÓCIO-TORCEDOR</div><b>${cl.name}</b><div class="big">${total.toLocaleString('pt-BR')} sócios</div></div>${spark}</div>
      <div class="fr"><span>Renda por semana (paga às segundas)</span><b class="pos">${fmtMoney(this.weekly())}</b></div>
      <div class="fr"><span>Torcida extra nos jogos grandes</span><b>+${this.fanBonus(true)}</b></div>
      ${rows}
      <div class="muted small">Preço por semana. Preço alto afasta; estrutura, time e satisfação atraem.</div>
      <button class="btn small ${camp ? 'ghost' : ''}" data-act="soccamp" ${camp ? 'disabled' : ''}>${camp ? `📣 Campanha até o dia ${d.campaignUntil}` : '📣 Campanha de sócios — R$ 2.000'}</button>`;
  }
  onAction(act, a) {
    const d = this.data();
    if (act === 'soclaunch') this.launch();
    else if (act === 'soccamp') this.campaign();
    else if (act === 'socprice') { const p = d.plans[a.dataset.k]; p.price = clamp(p.price + +a.dataset.v, 5, 500); }
    else return false;
    return true;
  }
}
