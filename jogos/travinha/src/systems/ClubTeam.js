// Time do clube: elenco, mercado, liga regional com acesso, base e craques revelados
import { LOTS, LOT_BY_ID, BIG_TEAMS, WEEKDAYS } from '../config.js';
import { rand, randInt, pick, clamp, fmtMoney, pad2 } from '../utils.js';

const FIRST = ['Bruno', 'Caio', 'Diego', 'Edu', 'Fábio', 'Gabriel', 'Hugo', 'Igor', 'João', 'Kauã', 'Léo', 'Matheus', 'Nando', 'Otávio', 'Pedro', 'Rafa', 'Samuel', 'Thiago', 'Vini', 'Wesley', 'Yuri', 'Davi', 'Enzo', 'Luan', 'Murilo', 'Renan', 'Alisson', 'Juninho', 'Paulinho', 'Biel'];
const NICK = ['', '', '', ' Paulista', ' Baiano', ' Mineiro', ' do Morro', ' Gaúcho', ' Carioca', 'zinho', ' Pé de Anjo', ' Foguete', ' Paredão', ' Maestro', ' Canhota'];
const POS = ['GOL', 'DEF', 'DEF', 'DEF', 'MEI', 'MEI', 'MEI', 'ATA', 'ATA', 'ATA'];
export const DIVISIONS = [null, 'Elite', 'Série Regional', 'Série Amadora', 'Várzea'];
const DIV_STR = [null, [74, 90], [56, 70], [46, 60], [36, 50]];
const TEAM_A = ['Unidos', 'Atlético', 'Esporte Clube', 'Juventude', 'Estrela', 'União', 'Operário', 'Independente', 'Ferroviário', 'Industrial'];
const TEAM_B = ['da Vila', 'do Morro', 'Jardim', 'Bela Vista', 'Santa Rita', 'do Porto', 'Nova Era', 'São Jorge', 'Primavera', 'do Lago', 'da Serra', 'Esperança'];
const COLORS = [['#e64b3c', '#ffffff'], ['#2f7de1', '#ffffff'], ['#111111', '#ffffff'], ['#27ae60', '#ffffff'], ['#f4d03f', '#2f7de1'], ['#8e44ad', '#f4d03f'], ['#f39c12', '#111111'], ['#1abc9c', '#ffffff'], ['#c0392b', '#111111']];

export class ClubTeam {
  constructor(game) {
    this.game = game;
    game.on('day', (d) => this.onDay(d));
    game.on('hour', (h) => this.onHour(h));
    game.on('specialEnd', (b) => this.onSpecialEnd(b));
  }
  get state() { return this.game.state; }
  get team() { return this.state.team; }
  player(ovrRange, ageRange = [18, 31], pos = null) {
    const age = randInt(ageRange[0], ageRange[1]);
    const ovr = randInt(ovrRange[0], ovrRange[1]);
    const pot = clamp(ovr + (age < 21 ? randInt(5, 25) : age < 25 ? randInt(0, 10) : 0), ovr, 95);
    return { id: this.state.nextId++, name: pick(FIRST) + pick(NICK), pos: pos || pick(POS), age, ovr, pot, wage: Math.round(10 + ovr * 1.2) };
  }
  strength() {
    const fit = [...(this.team?.players || [])].filter((x) => !x.injured);
    const p = this.game.vivo?.club?.lineup(fit) || fit.sort((a, b) => b.ovr - a.ovr).slice(0, 8);
    if (!p.length) return 30;
    return Math.round(p.reduce((a, x) => a + x.ovr, 0) / p.length + (this.game.vivo?.club?.strengthBonus() ?? 0));
  }
  canFound() {
    const s = this.state;
    return s.rep >= 25 && LOTS.some((l) => s.lots[l.id].opened && s.lots[l.id].level >= 2);
  }
  homeLot() {
    const s = this.state;
    return LOTS.filter((l) => s.lots[l.id].opened).sort((a, b) => s.lots[b.id].level - s.lots[a.id].level)[0]?.id;
  }
  found() {
    if (this.team) return;
    if (!this.canFound()) { this.game.ui.toast('Precisa de ★ 25 e um campo nível 2', 'warn'); return; }
    if (!this.game.economy.spend(5000, 'signing')) return;
    const players = POS.map((pos) => this.player([40, 54], [18, 30], pos));
    this.state.team = { players, division: 4, season: 0, table: [], fixtures: [], ticket: 10, promotions: 0, eliteTitles: 0, market: [], youth: this.state.team?.youth || [] };
    this.newSeason(this.game.time.day + 1);
    this.refreshMarket();
    this.game.ui.toast(`🛡️ ${this.state.club.name} foi fundado! Primeira temporada na ${DIVISIONS[4]}.`, 'good');
    this.game.emit('teamChanged');
  }
  // ---------- Temporada ----------
  newSeason(startDay) {
    const t = this.team, div = t.division;
    t.season++;
    const used = new Set([this.state.club.name]);
    const opp = [];
    if (div === 1) {
      for (const b of [...BIG_TEAMS].sort(() => Math.random() - 0.5).slice(0, 5)) opp.push({ name: b.name, colors: b.colors, str: randInt(76, 90), big: true });
    }
    while (opp.length < 7) {
      let name; do name = `${pick(TEAM_A)} ${pick(TEAM_B)}`; while (used.has(name)); used.add(name);
      opp.push({ name, colors: pick(COLORS), str: randInt(DIV_STR[div][0], DIV_STR[div][1]) });
    }
    const teams = [{ name: this.state.club.name, colors: [...this.state.club.colors], me: true }, ...opp];
    t.table = teams.map((x, i) => ({ i, name: x.name, colors: x.colors, me: !!x.me, str: x.str || 0, big: !!x.big, j: 0, v: 0, e: 0, d: 0, gp: 0, gc: 0, pts: 0 }));
    // turno único pelo método do círculo, uma rodada a cada 2 dias
    const n = teams.length, idx = teams.map((_, i) => i);
    t.fixtures = [];
    for (let r = 0; r < n - 1; r++) {
      const day = startDay + r * 2;
      for (let k = 0; k < n / 2; k++) {
        let a = idx[k], b = idx[n - 1 - k];
        if ((r + k) % 2) [a, b] = [b, a];
        t.fixtures.push({ round: r + 1, day, home: a, away: b, score: null });
      }
      idx.splice(1, 0, idx.pop());
    }
    t.round = 1;
    this.scheduleHome();
  }
  // Próximo jogo do seu time (liga ou campeonato que você organiza)
  nextMatch() {
    const st = this.state, now = this.game.time.now;
    const own = st.bookings.filter((b) => (b.kind === 'liga' || b.myTeam) && b.status !== 'done' && b.start + 60 > now).sort((a, b) => a.start - b.start)[0];
    const t = this.team;
    let away = null;
    if (t) {
      const f = t.fixtures.filter((x) => !x.score && (t.table[x.home].me || t.table[x.away].me) && !t.table[x.home].me).sort((a, b) => a.day - b.day)[0];
      if (f) away = { name: `${t.table[f.home].name} x ${t.table[f.away].name}`, start: (f.day - 1) * 1440 + this.matchHour() * 60, day: f.day, hour: this.matchHour(), away: true };
    }
    if (own && (!away || own.start <= away.start)) return { name: own.name, start: own.start, day: own.day, hour: own.hour, lot: own.lot, live: own.status === 'playing', score: own.score };
    return away;
  }
  matchHour() { const lot = this.homeLot(); return lot && this.game.construction.lotLit(lot) ? 20 : 16; }
  scheduleHome() {
    const t = this.team;
    const lot = this.homeLot();
    if (!lot) return;
    for (const f of t.fixtures) {
      if (f.score || f.booking || (!t.table[f.home].me && !t.table[f.away].me)) continue;
      if (f.day > this.game.time.day + 2) continue;
      const meHome = t.table[f.home].me;
      if (!meHome) continue;
      if (this.game.vivo?.estadio?.hostsOurs()) continue; // joga no Estádio Oficial
      const o = t.table[f.away];
      const crowd = this.game.events.crowd(lot, 18 + this.state.rep / 3 + (5 - t.division) * 12 + (o.big ? 40 : 0), t.ticket, 1.3);
      const b = this.game.events.reserve(lot, f.day, this.matchHour(), 1, {
        type: 'grande', kind: 'liga', name: `${t.table[f.home].name} x ${o.name}`, colors: [this.state.club.colors[0], o.colors[0]],
        teamSkill: [this.strength() / 100, o.str / 100], ticket: t.ticket, fanCount: crowd, bus: true, fixture: t.fixtures.indexOf(f),
      });
      f.booking = b.id;
    }
  }
  simulate(a, b) {
    const ga = Math.max(0, Math.round(rand(0, 2.2) + (a - b) / 18 + 0.3));
    const gb = Math.max(0, Math.round(rand(0, 2.2) + (b - a) / 18));
    return [ga, gb];
  }
  applyResult(f, score) {
    const t = this.team;
    f.score = score;
    const A = t.table[f.home], B = t.table[f.away];
    A.j++; B.j++; A.gp += score[0]; A.gc += score[1]; B.gp += score[1]; B.gc += score[0];
    if (score[0] > score[1]) { A.v++; A.pts += 3; B.d++; } else if (score[0] < score[1]) { B.v++; B.pts += 3; A.d++; } else { A.e++; B.e++; A.pts++; B.pts++; }
    if (A.me || B.me) {
      const me = A.me ? 0 : 1;
      const res = score[me] > score[1 - me] ? 'Vitória' : score[me] < score[1 - me] ? 'Derrota' : 'Empate';
      this.game.ui.toast(`🛡️ ${res}! ${A.name} ${score[0]} x ${score[1]} ${B.name}`, res === 'Derrota' ? 'warn' : 'good');
      if (res === 'Vitória') { this.state.rep = clamp(this.state.rep + 0.5, 0, 100); }
      this.game.vivo?.club?.moodAfter(res === 'Vitória', res === 'Derrota');
    }
  }
  sorted() {
    return [...this.team.table].sort((a, b) => b.pts - a.pts || (b.gp - b.gc) - (a.gp - a.gc) || b.gp - a.gp);
  }
  onHour(h) {
    const t = this.team;
    if (!t || !t.fixtures.length) return;
    const day = this.game.time.day;
    if (h === this.matchHour() - 1 && this.game.time.speed <= 4) {
      const f = t.fixtures.find((x) => x.day === day && !x.score && t.table[x.away].me);
      const lot = this.homeLot();
      if (f && lot) {
        const fake = { id: 'away' + f.round + ':' + t.season, lot, kind: 'liga', colors: [...this.state.club.colors], status: 'done' };
        this.game.fanfare.busFor(fake);
        const bus = this.game.fanfare.buses.get(fake.id); if (bus) bus.leaveAt = performance.now() / 1000 + 8;
        this.game.ui.toast(`🚌 O ${this.state.club.name} saiu de ônibus para jogar fora: ${t.table[f.home].name} x ${t.table[f.away].name}`, 'info', () => this.game.select(lot, true));
      }
    }
    // jogos fora de casa e entre os outros times acontecem no horário da rodada
    if (h === this.matchHour() + 1) {
      for (const f of t.fixtures) {
        if (f.day !== day || f.score || f.booking) continue;
        const A = t.table[f.home], B = t.table[f.away];
        const sa = A.me ? this.strength() : A.str, sb = B.me ? this.strength() : B.str;
        this.applyResult(f, this.simulate(sa, sb));
      }
      this.checkSeasonEnd();
      this.game.emit('teamChanged');
    }
  }
  onSpecialEnd(b) {
    if (b.kind === 'clube' && Math.random() < 0.03) this.revealTalent('a escolinha do clube');
    if (b.kind === 'evento' && b.event === 'peneira' && Math.random() < 0.6) this.revealTalent('a peneira');
    if (b.kind !== 'liga' || !this.team) return;
    const f = this.team.fixtures[b.fixture];
    if (!f || f.score) return;
    let score = b.score;
    if (!b.spawned && score[0] + score[1] === 0) score = this.simulate(this.strength(), this.team.table[f.away].str);
    this.applyResult(f, [...score]);
    this.checkSeasonEnd();
    this.game.emit('teamChanged');
  }
  checkSeasonEnd() {
    const t = this.team;
    if (t.fixtures.some((f) => !f.score) || t.ended === t.season) return;
    t.ended = t.season;
    const order = this.sorted();
    const pos = order.findIndex((x) => x.me) + 1;
    let msg = `Fim da temporada: ${this.state.club.name} terminou em ${pos}º na ${DIVISIONS[t.division]}.`;
    const prize = [0, 30000, 12000, 6000, 3000][t.division] * (pos === 1 ? 1 : pos <= 3 ? 0.5 : 0.15);
    if (prize) this.game.economy.earn(Math.round(prize), 'league');
    if (t.division === 1 && pos === 1) { t.eliteTitles++; msg += ' 🏅 CAMPEÃO DA ELITE!'; this.state.rep = clamp(this.state.rep + 8, 0, 100); }
    if (pos <= 2 && t.division > 1) { t.division--; t.promotions++; msg += ` 📈 Subiu para a ${DIVISIONS[t.division]}!`; this.state.rep = clamp(this.state.rep + 4, 0, 100); }
    else if (pos === order.length && t.division < 4) { t.division++; msg += ` 📉 Caiu para a ${DIVISIONS[t.division]}.`; }
    for (const p of t.players) p.age++;
    this.game.ui.showModal({ icon: '🛡️', title: `Temporada ${t.season} encerrada`, text: `${msg}<br>Premiação: <b>${fmtMoney(prize)}</b>.<br><br>A próxima temporada começa em 2 dias.`, options: [{ label: 'Bora!' }] });
    this.newSeason(this.game.time.day + 2);
    this.refreshMarket();
  }
  onDay(day) {
    const t = this.team;
    if (t) {
      const wages = t.players.reduce((a, p) => a + p.wage, 0);
      this.game.economy.charge(wages, 'team');
      this.scheduleHome();
      if ((day - 1) % 7 === 0) this.train();
    }
    // base: jovens evoluem toda semana
    if ((day - 1) % 7 === 0) for (const p of this.youth()) p.ovr = Math.min(p.pot, p.ovr + randInt(1, 4));
  }
  youth() { return (this.state.youth ||= []); }
  train() {
    this.game.vivo?.club?.onTrain();
    const ct = this.team.ct || 0;
    const coach = (LOTS.some((l) => this.game.staff.has(l.id, 'treinador')) ? 1.5 : 1) * [1, 1.4, 1.8, 2.4][ct] * (this.game.vivo?.club?.coachMult() ?? 1);
    for (const p of this.team.players) {
      if (p.age < 24 && p.ovr < p.pot) p.ovr = Math.min(p.pot, p.ovr + Math.round(rand(0, 3) * coach));
      else if (p.age > 31 && !(ct >= 3 && Math.random() < 0.6)) p.ovr = Math.max(30, p.ovr - randInt(0, 2));
      p.wage = Math.round(10 + p.ovr * 1.2);
    }
  }
  // ---------- Mercado ----------
  refreshMarket() {
    const t = this.team;
    if (!t) return;
    const [lo, hi] = DIV_STR[t.division];
    t.market = Array.from({ length: 6 }, () => { const p = this.player([lo - 4, hi + 2]); p.fee = Math.round(p.ovr * p.ovr * 2.2 + (p.pot - p.ovr) * 120); return p; });
  }
  sign(id) {
    const t = this.team, p = t.market.find((x) => x.id === id);
    if (!p) return;
    if (t.players.length >= 16) { this.game.ui.toast('Elenco cheio (16)', 'warn'); return; }
    if (!this.game.economy.spend(p.fee, 'signing')) return;
    t.market = t.market.filter((x) => x !== p);
    delete p.fee; t.players.push(p);
    this.game.ui.toast(`✍️ ${p.name} (${p.ovr}) assinou com o ${this.state.club.name}!`, 'good');
    this.game.emit('teamChanged');
  }
  saleValue(p) { return Math.round(Math.max(0, p.ovr - 50) ** 2 * 90 + Math.max(0, p.pot - p.ovr) * (p.age < 21 ? 900 : 300)); }
  sell(id, fromYouth = false) {
    const list = fromYouth ? this.youth() : this.team.players;
    const p = list.find((x) => x.id === id);
    if (!p) return;
    const v = this.saleValue(p);
    const buyer = pick(BIG_TEAMS).name;
    list.splice(list.indexOf(p), 1);
    this.game.economy.earn(v, 'transfer');
    if (p.talent) this.state.stats.talentsSold = (this.state.stats.talentsSold || 0) + 1;
    this.game.ui.toast(`💸 ${p.name} foi vendido para o ${buyer} por ${fmtMoney(v)}!`, 'good');
    this.game.emit('teamChanged');
  }
  release(id) { const t = this.team; t.players = t.players.filter((x) => x.id !== id); this.game.emit('teamChanged'); }
  promote(id) {
    const y = this.youth(), p = y.find((x) => x.id === id);
    if (!p || !this.team) return;
    if (this.team.players.length >= 16) { this.game.ui.toast('Elenco cheio (16)', 'warn'); return; }
    y.splice(y.indexOf(p), 1); this.team.players.push(p);
    this.game.ui.toast(`⬆️ ${p.name} subiu para o time principal`, 'good');
    this.game.emit('teamChanged');
  }
  // ---------- Craques revelados ----------
  revealTalent(source) {
    const p = this.player([44, 60], [15, 17]);
    p.pot = randInt(80, 95); p.talent = true; p.wage = 15;
    this.youth().push(p);
    this.game.ui.showModal({ icon: '💎', title: 'Talento revelado!', text: `${source[0].toUpperCase() + source.slice(1)} encontrou <b>${p.name}</b>, ${p.age} anos, ${p.pos}.<br>Nível ${p.ovr}, potencial ${p.pot}.<br><br>Ele foi para a sua base. Treine e suba para o time, ou venda para um time grande no futuro.`, options: [{ label: 'Que joia!' }] });
    this.game.emit('teamChanged');
  }

  // ---------- Painel ----------
  panelHtml() {
    const st = this.state, t = this.team, cl = st.club;
    const crest = this.game.ui.crest(cl, 64);
    if (!t) {
      const ok = this.canFound();
      const y = this.youth();
      return `<div class="ph"><div class="kicker">Futebol de verdade</div><h2>Time do clube</h2></div>
        <div class="club"><button class="crestbtn" data-act="crestedit" title="Personalizar escudo"><img src="${crest}"><span class="pen">✏️</span></button><div><b>${cl.name}</b><div class="muted small">Funde o time para disputar a liga regional, contratar jogadores e subir de divisão até enfrentar os times grandes na sua arena.</div></div></div>
        <button class="btn primary wide" data-act="tfound" ${ok ? '' : 'disabled'}>${ok ? 'Fundar o time — R$ 5.000' : '🔒 Precisa de ★ 25 e um campo nível 2'}</button>
        ${y.length ? `<div class="sec"><h3>Base (${y.length})</h3>${y.map((p) => this.rowHtml(p, 'youth')).join('')}</div>` : ''}`;
    }
    const order = this.sorted();
    const pos = order.findIndex((x) => x.me) + 1;
    const next = t.fixtures.filter((f) => !f.score && (t.table[f.home].me || t.table[f.away].me)).sort((a, b) => a.day - b.day)[0];
    const nextTxt = next ? `${t.table[next.home].me ? '🏠' : '🚌'} ${t.table[next.home].name} x ${t.table[next.away].name} · ${WEEKDAYS[(next.day - 1) % 7]} dia ${next.day} às ${pad2(this.matchHour())}h` : 'Temporada encerrada';
    const table = order.map((x, i) => `<div class="tr ${x.me ? 'me' : ''}"><span>${i + 1}</span><i style="background:${x.colors[0]};border-color:${x.colors[1]}"></i><b>${x.name}</b><span>${x.j}</span><span>${x.gp - x.gc}</span><span><b>${x.pts}</b></span></div>`).join('');
    const squad = [...t.players].sort((a, b) => b.ovr - a.ovr).map((p) => this.rowHtml(p, 'team')).join('');
    const market = t.market.map((p) => this.rowHtml(p, 'market')).join('');
    const y = this.youth();
    return `<div class="ph"><div class="kicker">${DIVISIONS[t.division]} · Temporada ${t.season}</div><h2>${cl.name}</h2></div>
      <div class="club"><button class="crestbtn" data-act="crestedit" title="Personalizar escudo"><img src="${crest}"><span class="pen">✏️</span></button><div style="flex:1"><div class="row between"><span>Força do time</span><b>${this.strength()}</b></div><div class="row between"><span>Posição</span><b>${pos}º de ${order.length}</b></div><div class="muted small">${nextTxt}</div></div></div>
      <div class="row between"><span>Ingresso dos jogos em casa</span><div class="stepper sm"><button data-act="tticket" data-v="-2">−</button><b>${fmtMoney(t.ticket)}</b><button data-act="tticket" data-v="2">+</button></div></div>
      <div class="muted small">📊 Tabela, divisões, copa e o Estádio Oficial ficam na aba <b>🏟️ Campeonato</b>.</div>
      <div class="sec"><h3>Elenco (${t.players.length}/16)</h3>${squad}</div>
      ${y.length ? `<div class="sec"><h3>Base (${y.length})</h3>${y.map((p) => this.rowHtml(p, 'youth')).join('')}</div>` : ''}
      <div class="sec"><h3>Mercado</h3>${market || '<div class="muted small">Sem jogadores disponíveis agora.</div>'}</div>`;
  }
  rowHtml(p, where) {
    const bar = `<div class="ovr"><div style="width:${p.ovr}%"></div><div class="pot" style="left:${p.ovr}%;width:${Math.max(0, p.pot - p.ovr)}%"></div></div>`;
    let btns = '';
    const V = this.game.vivo?.club;
    if (where === 'team') btns = `${V ? `<button class="btn small ${V.isStarter(p) ? 'primary' : 'ghost'}" data-act="tstart" data-id="${p.id}">${V.isStarter(p) ? '⭐ Titular' : 'Reserva'}</button>` : ''}${p.ovr >= 60 ? `<button class="btn small primary" data-act="tsell" data-id="${p.id}">Vender ${fmtMoney(this.saleValue(p))}</button>` : ''}<button class="btn small ghost" data-act="trelease" data-id="${p.id}">Dispensar</button>`;
    if (where === 'market') btns = `<button class="btn small primary" data-act="tsign" data-id="${p.id}">Contratar ${fmtMoney(p.fee)}</button>`;
    if (where === 'youth') btns = `${this.team ? `<button class="btn small" data-act="tpromote" data-id="${p.id}">Subir</button>` : ''}<button class="btn small primary" data-act="tsellyouth" data-id="${p.id}">Vender ${fmtMoney(this.saleValue(p))}</button>`;
    return `<div class="pl"><span class="pos">${p.pos}</span><div class="pn"><b>${p.talent ? '💎 ' : ''}${p.name}</b><span class="muted small">${p.age} anos · ${p.ovr}/${p.pot}${where !== 'market' ? ` · ${fmtMoney(p.wage)}/dia` : ''}${where === 'team' && V ? ` · ${V.moodIcon(p)}${V.st.captain === p.id ? ' · 🅲 capitão' : ''}${p.injured ? ' · 🤕' : ''}${p.varzea ? ' · 🏅 da pelada' : ''}` : ''}</span>${bar}</div><div class="pb">${btns}</div></div>`;
  }
  onAction(act, a) {
    const id = +a.dataset.id;
    switch (act) {
      case 'tfound': this.found(); break;
      case 'tticket': this.team.ticket = clamp(this.team.ticket + +a.dataset.v, 0, 200); break;
      case 'tsign': this.sign(id); break;
      case 'tsell': if (confirm('Vender este jogador?')) this.sell(id); break;
      case 'tsellyouth': if (confirm('Vender este jovem?')) this.sell(id, true); break;
      case 'trelease': if (confirm('Dispensar este jogador?')) this.release(id); break;
      case 'tpromote': this.promote(id); break;
      default: return false;
    }
    return true;
  }
}
