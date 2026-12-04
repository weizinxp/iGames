// Reservas por horário, clientes recorrentes, pagamento e satisfação
import * as THREE from 'three';
import { pickBigMatch } from './CrowdSystem.js';
import { LOTS, LOT_BY_ID, LEVELS, GROUPS, GROUP_NAMES, NIGHT_START, hourDemand, WEEKDAYS, WEATHER, WEAR } from '../config.js';
import { rand, randInt, pick, clamp, pad2 } from '../utils.js';

export class BookingSystem {
  constructor(game) {
    this.game = game;
    game.on('day', (d) => this.onDay(d));
    game.on('hour', (h) => this.onHour(h));
  }
  get state() { return this.game.state; }
  get list() { return this.state.bookings; }

  canHost(lotId, hour, weekday) {
    const s = this.state.lots[lotId];
    if (!s.opened || !s.active || s.reforma) return false;
    if (!s.days[weekday]) return false;
    if (hour < s.openHour || hour >= s.closeHour) return false;
    if ((hour >= NIGHT_START || hour < 6) && !this.game.construction.lotLit(lotId)) return false;
    if (hour >= 22 && this.game.cityhall && !this.game.cityhall.has('noturno')) return false;
    return true;
  }
  bookingAt(lotId, day, hour) {
    return this.list.find((b) => b.lot === lotId && b.day === day && hour >= b.hour && hour < b.hour + (b.dur || 1)) || null;
  }
  current(lotId) { return this.list.find((b) => b.lot === lotId && b.status === 'playing') || null; }
  nextFor(lotId) {
    const now = this.game.time.now;
    return this.list.filter((b) => b.lot === lotId && b.status === 'booked' && b.start >= now).sort((a, b) => a.start - b.start)[0] || null;
  }
  pickGroup(h, wd, level) {
    const rep = this.state.rep;
    const opts = Object.entries(GROUPS).filter(([, g]) => rep >= g.rep && level >= (g.minLevel || 1));
    let total = 0;
    const w = opts.map(([k, g]) => { const v = g.hours(h, wd); total += v; return [k, v]; });
    let r = Math.random() * total;
    for (const [k, v] of w) { r -= v; if (r <= 0) return k; }
    return w[0][0];
  }
  priceFor(lotId, recurring) {
    const s = this.state.lots[lotId];
    return Math.round(s.price * (recurring ? 1 - s.discount / 100 : 1));
  }
  budgetFor(lotId, type) {
    const def = LOT_BY_ID[lotId], s = this.state.lots[lotId];
    const g = GROUPS[type];
    return rand(g.budget[0], g.budget[1]) * LEVELS[s.level].budget * (def.big ? 1.5 : 1) * (s.upg?.vestiario ? 1.1 : 1);
  }
  create(lotId, day, hour, type, price, budget, recurring = false, name = null) {
    const g = GROUPS[type];
    const b = {
      id: this.state.nextId++, lot: lotId, day, hour, start: (day - 1) * 1440 + hour * 60,
      type, price, budget: Math.round(budget), recurring, name: name || pick(GROUP_NAMES[type]),
      size: randInt(g.size[0], g.size[1]), status: 'booked', score: [0, 0],
    };
    this.list.push(b);
    return b;
  }
  generate(lotId, day, fromHour = 0, guarantee = false) {
    const s = this.state.lots[lotId], def = LOT_BY_ID[lotId];
    const wd = (day - 1) % 7;
    let made = 0, refused = 0;
    for (let h = fromHour; h < 24; h++) {
      if (!this.canHost(lotId, h, wd)) continue;
      if (this.bookingAt(lotId, day, h)) {
        // horário ocupado: parte de quem queria jogar fica sem horário (vira fila de espera)
        if (Math.random() < hourDemand(h, wd) * 0.45 * (0.9 + this.state.rep / 80) * def.demand) this.game.community?.countTurned(lotId, day);
        continue;
      }
      const rec = this.state.recurring.find((r) => r.lot === lotId && r.weekday === wd && r.hour === h);
      if (rec) {
        this.create(lotId, day, h, rec.type, this.priceFor(lotId, true), rec.budget, true, rec.name); made++; continue;
      }
      // escola parceira: educação física de segunda a sexta, 8h e 9h, no campo principal
      if (this.state.partners?.escola && wd < 5 && (h === 8 || h === 9) && lotId === LOTS.filter((l) => this.state.lots[l.id].opened).sort((a, b) => this.state.lots[b.id].level - this.state.lots[a.id].level)[0]?.id) {
        const b = this.create(lotId, day, h, 'criancas', 50, 50, false, 'Escola do bairro');
        b.kind = 'escola'; b.teacher = true; made++; continue;
      }
      // arena: jogos de times grandes (quarta 21h e domingo 16h)
      if (s.level >= 5 && ((wd === 2 && h === 21) || (wd === 6 && h === 16)) && this.game.staff.has(lotId, 'seguranca') && this.game.cityhall?.has('bombeiros')) {
        const [A, B] = pickBigMatch();
        const seats = this.game.terrain.views[lotId].arenaSeats?.length || 300;
        const ticket = s.arenaTicket ?? 40;
        const fill = clamp(0.3 + this.state.rep / 220 + (A.pop + B.pop) * 0.15 - (ticket - 40) / 110 + (this.game.socios?.fanBonus(true) || 0) / seats, 0.08, 1);
        const b = this.create(lotId, day, h, 'grande', 4000, 4000, false, `${A.name} x ${B.name}`);
        Object.assign(b, { kind: 'grande', colors: [A.colors[0], B.colors[0]], ticket, fanCount: Math.round(seats * fill * rand(0.9, 1.05)) });
        made++; continue;
      }
      // escolinha do clube (treinador contratado): seg a sex, 9h e 16h
      if (wd < 5 && (h === 9 || h === 16) && this.game.staff.has(lotId, 'treinador')) {
        const kids = randInt(10, 12);
        const b = this.create(lotId, day, h, 'clube', kids * 14, kids * 14, false, 'Escolinha do clube');
        b.kind = 'clube'; b.size = kids; made++; continue;
      }
      let p = hourDemand(h, wd) * (0.9 + this.state.rep / 80) * def.demand * (1 + (s.level - 1) * 0.2);
      p *= this.game.staff.demandBoost(lotId) * WEATHER[this.game.weather.forDay(day)].demand;
      p *= (this.game.progress?.rivalFactor(lotId) ?? 1) * ((this.state.inspectionBonus || 0) >= day ? 1.1 : 1);
      p *= (this.game.community?.demandFactor() ?? 1) * (this.game.cityhall?.demandFactor() ?? 1);
      p *= (this.game.invest?.demandFactor(day) ?? 1) * (s.upg?.led && (h >= 18 || h < 6) ? 1.1 : 1);
      if ((s.cond ?? 100) < 35) p *= 0.7;
      const force = guarantee && made === 0;
      if (!force && Math.random() > p) continue;
      const type = this.pickGroup(h, wd, s.level);
      let budget = this.budgetFor(lotId, type);
      const price = this.priceFor(lotId, false);
      if (price > budget) {
        refused++;
        if (!force) continue;
        budget = price * 1.05;
      }
      this.create(lotId, day, h, type, price, budget); made++;
    }
    return { made, refused };
  }
  // Reservas são marcadas com até 2 dias de antecedência
  static AHEAD = 2;
  ensureGenerated(upTo) {
    const t = this.game.time;
    let made = 0, refused = 0;
    for (let d = (this.state.generatedDay || 0) + 1; d <= upTo; d++) {
      if (d < t.day) continue;
      for (const def of LOTS) {
        const r = this.generate(def.id, d, d === t.day ? t.hour + 1 : 0);
        made += r.made; refused += r.refused;
      }
    }
    this.state.generatedDay = Math.max(this.state.generatedDay || 0, upTo);
    return { made, refused };
  }
  // Preenche horários livres de um campo (após abrir ou ampliar o funcionamento)
  refill(id, guarantee = false) {
    const t = this.game.time;
    let made = 0;
    for (let d = t.day; d <= Math.max(t.day, this.state.generatedDay); d++) {
      made += this.generate(id, d, d === t.day ? t.hour + 1 : 0, guarantee && d === t.day).made;
    }
    this.game.emit('bookingsChanged');
    return made;
  }
  // Remove reservas futuras que deixaram de caber no funcionamento do campo
  prune(id) {
    const now = this.game.time.now;
    const before = this.list.length;
    this.state.bookings = this.list.filter((b) => {
      if (b.lot !== id || b.status !== 'booked' || b.start < now + 30 || b.kind) return true;
      return this.canHost(id, b.hour, (b.day - 1) % 7);
    });
    const removed = before - this.list.length;
    if (removed) this.game.ui.toast(`${removed} reserva(s) desmarcada(s) por causa do novo horário`, 'warn');
    this.game.emit('bookingsChanged');
  }
  cancel(bookingId) {
    const b = this.list.find((x) => x.id === bookingId);
    if (!b || b.status !== 'booked') return;
    this.state.bookings = this.list.filter((x) => x !== b);
    this.state.rep = clamp(this.state.rep - 1, 0, 100);
    this.game.emit('rep');
    this.game.ui.toast(`Reserva de ${b.name} cancelada (−1 de reputação)`, 'warn');
    this.game.emit('bookingsChanged');
  }
  onLotOpened(id) {
    this.refill(id, true);
  }
  onDay(day) {
    this.state.bookings = this.list.filter((b) => b.day >= day - 1 || b.status !== 'done');
    const { made, refused } = this.ensureGenerated(day + BookingSystem.AHEAD);
    const today = this.list.filter((b) => b.day === day && b.status === 'booked').length;
    if (refused >= 3 && refused > made) this.game.ui.toast(`💬 ${refused} grupos acharam o preço alto`, 'warn');
    else if (today > 0) this.game.ui.toast(`📅 ${today} reservas para hoje (${WEEKDAYS[(day - 1) % 7]})`, 'info');
    this.game.emit('bookingsChanged');
  }
  onHour(h) {
    const now = this.game.time.now;
    for (const b of this.list) if (b.status === 'playing' && b.start + 60 * (b.dur || 1) <= now) this.end(b);
    for (const b of this.list) {
      if (b.status !== 'booked') continue;
      const end = b.start + 60 * (b.dur || 1);
      if (b.start <= now && end > now) this.start(b);
      else if (end <= now) { this.start(b, true); this.end(b); }
    }
    // reservas de última hora
    const t = this.game.time;
    if (h + 1 < 24) {
      for (const def of LOTS) {
        if (!this.canHost(def.id, h + 1, t.weekday)) continue;
        if (this.bookingAt(def.id, t.day, h + 1)) {
          // gente chegando para jogar e encontrando o campo cheio
          if (Math.random() < hourDemand(h + 1, t.weekday) * 0.6 * (0.8 + this.state.rep / 80) * def.demand) this.game.community?.countTurned(def.id, t.day);
          continue;
        }
        if (Math.random() < 0.12 * (0.6 + this.state.rep / 80) * def.demand * (this.game.staff.has(def.id, 'recepcionista') ? 2 : 1) * WEATHER[this.game.weather.todayKey()].demand) {
          const s = this.state.lots[def.id];
          const type = this.pickGroup(h + 1, t.weekday, s.level);
          const budget = this.budgetFor(def.id, type);
          const price = this.priceFor(def.id, false);
          if (price <= budget) {
            const b = this.create(def.id, t.day, h + 1, type, price, budget);
            this.game.ui.toast(`📞 ${GROUPS[type].icon} ${b.name} reservou às ${pad2(h + 1)}h`, 'info');
          }
        }
      }
    }
    this.game.emit('bookingsChanged');
  }
  fieldPos(lotId) { const d = LOT_BY_ID[lotId]; return new THREE.Vector3(d.cx, 2.2, d.cz); }
  start(b, silent = false) {
    if (b.kind === 'rival') { b.status = 'playing'; this.game.emit('bookingStart', b); return; }
    b.status = 'playing';
    this.game.economy.earn(b.price, b.kind === 'clube' ? 'school' : b.kind === 'grande' ? 'bigrent' : 'rent', silent ? null : this.fieldPos(b.lot));
    if (this.state.lots[b.lot].level >= 4) {
      const cars = Math.ceil(((b.fanCount ?? 0) + b.size) / 3);
      this.game.economy.earn(cars * 8, 'parking');
    }
    this.state.stats.customers += b.size;
    const s = this.state.lots[b.lot];
    if (b.hour >= 18 || b.hour < 6) this.game.economy.charge((s.level >= 3 ? 15 : 8) * (s.upg?.led ? 0.4 : 1), 'energy');
    this.game.economy.charge(3, 'water');
    this.game.emit('bookingStart', b);
  }
  end(b) {
    b.status = 'done';
    this.state.stats.matches++;
    const s = this.state.lots[b.lot];
    s.cond = Math.max(0, (s.cond ?? 100) - WEAR[s.level] * this.game.weather.wearFactor() * (this.game.vivo?.cidade?.wearFactor() ?? 1) * (b.kind === 'grande' ? 2.5 : 1) * (s.upg?.irrigacao ? 0.75 : 1));
    if (s.cond < 30 && !s.warnedWear) { s.warnedWear = true; this.game.ui.toast(`🟫 O gramado do ${LOT_BY_ID[b.lot].name} está muito gasto. Reforme ou contrate um zelador.`, 'warn'); }
    if (b.kind) { this.game.emit('specialEnd', b); this.game.emit('bookingEnd', b); return; }
    const goals = b.score[0] + b.score[1];
    const pricePenalty = Math.max(0, b.price / Math.max(1, b.budget) - 0.9) * 70;
    let sat = 58 + LEVELS[s.level].sat + this.game.construction.decorScore(b.lot) - pricePenalty + (goals >= 3 ? 5 : 0);
    if (this.game.construction.hasItem(b.lot, 'snack')) sat += 4;
    sat += Math.min(6, this.game.customers.fansAt(b.lot) * 0.5);
    sat += this.game.staff.satBonus(b.lot, b.hour);
    if (this.state.partners?.padaria) sat += 2;
    const u = s.upg || {};
    sat += (u.wifi ? 3 : 0) + (u.placar ? 3 : 0) + (u.cameras ? 2 : 0) + (u.vestiario ? 4 : 0);
    sat -= (100 - (s.cond ?? 100)) * 0.3;
    sat -= this.game.vivo?.satPenalty(b) || 0;
    sat = clamp(sat, 0, 100);
    b.sat = Math.round(sat);
    let dr = clamp((sat - 45) / 15, -2.5, 2.5);
    if (dr > 0) dr *= Math.max(0.15, 1 - this.state.rep / 130);
    const before = Math.floor(this.state.rep);
    this.state.rep = clamp(this.state.rep + dr, 0, 100);
    if (Math.floor(this.state.rep) !== before) this.game.emit('rep');
    // virar cliente fixo
    if (!b.recurring && sat >= 60 && Math.random() < 0.15 + s.discount / 150) {
      const wd = (b.day - 1) % 7;
      if (!this.state.recurring.some((r) => r.lot === b.lot && r.weekday === wd && r.hour === b.hour)) {
        this.state.recurring.push({ lot: b.lot, weekday: wd, hour: b.hour, type: b.type, name: b.name, budget: b.budget });
        this.game.ui.toast(`⭐ ${b.name} agora joga toda ${WEEKDAYS[wd]} às ${pad2(b.hour)}h!`, 'good');
      }
    }
    // cliente fixo insatisfeito pode desistir
    if (b.recurring && sat < 40 && Math.random() < 0.5) {
      this.state.recurring = this.state.recurring.filter((r) => !(r.lot === b.lot && r.name === b.name && r.hour === b.hour));
      this.game.ui.toast(`😕 ${b.name} cancelou o horário fixo`, 'warn');
    }
    this.game.emit('bookingEnd', b);
  }
  update() {
    const now = this.game.time.now;
    for (const b of this.list) {
      if (b.spawned || b.status === 'done') continue;
      if (now >= b.start - 30 && now < b.start + 60 * (b.dur || 1) - 15) this.game.emit('bookingArrive', b);
    }
  }
  todayFor(lotId) {
    const d = this.game.time.day;
    return this.list.filter((b) => b.lot === lotId && b.day === d);
  }
}
