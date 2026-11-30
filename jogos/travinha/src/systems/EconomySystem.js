import { LOTS, LEVELS, ITEMS, SPONSORS, MAX_BANNERS } from '../config.js';
import { fmtMoney } from '../utils.js';

const add = (obj, k, v) => { obj[k] = (obj[k] || 0) + v; };

// Dinheiro, receitas e despesas
export class EconomySystem {
  constructor(game) {
    this.game = game;
    game.on('day', () => this.closeDay());
  }
  get state() { return this.game.state; }
  canAfford(v) { return this.state.money >= v; }

  earn(v, cat, worldPos) {
    v = Math.round(v);
    if (v <= 0) return;
    if (cat !== 'sale' && cat !== 'transfer') this.game.progress?.count('revenue', v);
    if (cat === 'food') this.game.progress?.count('food', v);
    this.state.money += v;
    add(this.state.ledger.today.income, cat, v);
    this.state.stats.revenue += v;
    this.game.emit('money');
    if (worldPos) this.game.ui.floatText(worldPos, '+' + fmtMoney(v), 'income');
  }
  spend(v, cat) {
    if (!this.canAfford(v)) { this.game.ui.toast('Dinheiro insuficiente 💸', 'warn'); return false; }
    this.charge(v, cat);
    return true;
  }
  charge(v, cat) {
    v = Math.round(v);
    if (v <= 0) return;
    this.state.money -= v;
    add(this.state.ledger.today.expense, cat, v);
    this.game.emit('money');
  }
  dailyCosts() {
    const out = { maint: 0, clean: 0 };
    for (const def of LOTS) {
      const s = this.state.lots[def.id];
      if (!s.owned) continue;
      if (s.opened) out.maint += LEVELS[s.level].maint * (def.big ? 1.5 : 1);
    }
    for (const it of this.state.items) out.clean += ITEMS[it.type].maint;
    return out;
  }
  // ---------- Patrocínios ----------
  sponsorOffers() {
    const st = this.state;
    return SPONSORS.filter((sp) => !st.sponsors.some((x) => x.id === sp.id));
  }
  sponsorSlotLot() {
    const st = this.state;
    const lots = LOTS.filter((l) => st.lots[l.id].opened).sort((a, b) => st.lots[b.id].level - st.lots[a.id].level);
    return lots.find((l) => st.sponsors.filter((x) => x.lot === l.id).length < MAX_BANNERS) || null;
  }
  acceptSponsor(id) {
    const sp = SPONSORS.find((x) => x.id === id);
    const st = this.state;
    if (!sp || st.sponsors.some((x) => x.id === id)) return;
    if (st.rep < sp.rep) { this.game.ui.toast(`Precisa de ★ ${sp.rep}`, 'warn'); return; }
    const lot = this.sponsorSlotLot();
    if (!lot) { this.game.ui.toast('Sem espaço para placas. Abra outro campo.', 'warn'); return; }
    st.sponsors.push({ id: sp.id, name: sp.name, color: sp.color, daily: sp.daily, daysLeft: sp.days, lot: lot.id });
    this.game.terrain.rebuild(lot.id);
    this.game.ui.toast(`🤝 ${sp.name} agora patrocina o ${lot.name}! +${fmtMoney(sp.daily)}/dia`, 'good');
    this.game.emit('lotChanged', lot.id);
  }
  paySponsors() {
    const st = this.state;
    const ended = [];
    for (const x of st.sponsors) {
      this.earn(x.daily, 'sponsor');
      x.daysLeft--;
      if (x.daysLeft <= 0) ended.push(x);
    }
    if (ended.length) {
      st.sponsors = st.sponsors.filter((x) => x.daysLeft > 0);
      for (const x of ended) { this.game.terrain.rebuild(x.lot); this.game.ui.toast(`📄 Contrato com ${x.name} terminou. Renove em Gestão.`, 'info'); }
    }
  }
  closeDay() {
    this.paySponsors();
    const c = this.dailyCosts();
    this.charge(c.maint, 'maint');
    this.charge(c.clean, 'clean');
    this.charge(this.game.staff.wages(), 'staff');
    const other = this.game.otherCitiesIncome();
    if (other > 0) this.earn(other, 'othercity');
    const stores = this.state.items.filter((it) => it.type === 'store').length;
    if (stores) this.earn(Math.round((this.state.rep * 2 + (this.state.stats.fansToday || 0) * 2.5) * (1 + (stores - 1) * 0.4)), 'store');
    this.state.stats.fansToday = 0;
    for (const def of LOTS) {
      const s = this.state.lots[def.id];
      if (!s.opened || s.level < 4) continue;
      this.earn(Math.round(150 + this.state.rep * 1.5), 'gym');
      this.earn(Math.round(this.state.rep * 3 + 80), 'store');
    }
    // gramado natural se recupera um pouco sozinho
    for (const def of LOTS) { const s = this.state.lots[def.id]; if (s.opened && s.level === 2) s.cond = Math.min(100, (s.cond ?? 100) + 2); }
    const t = this.totals(this.state.ledger.today);
    (this.state.history ||= []).push({ day: this.game.time.day - 1, inc: t.inc, exp: t.exp });
    if (this.state.history.length > 14) this.state.history.shift();
    this.state.ledger.yesterday = this.state.ledger.today;
    this.state.ledger.today = { income: {}, expense: {} };
    this.game.emit('money');
  }
  totals(l) {
    if (!l) return { inc: 0, exp: 0 };
    const sum = (o) => Object.values(o).reduce((a, b) => a + b, 0);
    return { inc: sum(l.income), exp: sum(l.expense) };
  }
}
