// Missões diárias/semanais, conquistas, pedidos de clientes, acontecimentos com escolha, inspeção e concorrente
import { LOTS, LOT_BY_ID, LEVELS, ITEMS, GROUPS, WEEKDAYS } from '../config.js';
import { rand, randInt, pick, clamp, fmtMoney, pad2 } from '../utils.js';

// ---------- Missões ----------
const DAILY = [
  { id: 'jogos', t: (n) => `Receba ${n} partidas hoje`, key: 'matches', n: (k) => 3 + 2 * k },
  { id: 'lanche', t: (n) => `Fature ${fmtMoney(n)} em lanches e bebidas`, key: 'food', n: (k) => 60 + 90 * k, money: true },
  { id: 'gols', t: (n) => `Saiam ${n} gols nos seus campos hoje`, key: 'goals', n: (k) => 5 + 4 * k },
  { id: 'torcida', t: (n) => `Receba ${n} torcedores hoje`, key: 'fans', n: (k) => 10 + 12 * k },
  { id: 'receita', t: (n) => `Fature ${fmtMoney(n)} hoje`, key: 'revenue', n: (k) => 300 + 450 * k, money: true },
  { id: 'feliz', t: (n) => `${n} jogos com satisfação acima de 80%`, key: 'highsat', n: (k) => 2 + k },
];
const WEEKLY = [
  { id: 'wlucro', t: (n) => `Fature ${fmtMoney(n)} na semana`, key: 'revenue', n: (k) => 2500 + 3500 * k, money: true },
  { id: 'wsat', t: () => 'Termine a semana com satisfação média de 75%', key: 'satavg', n: () => 75 },
  { id: 'wlotar', t: () => 'Lote uma arquibancada', key: 'fullstand', n: () => 1 },
  { id: 'wevento', t: () => 'Organize um evento ou campeonato', key: 'events', n: () => 1 },
  { id: 'wjogos', t: (n) => `Receba ${n} partidas na semana`, key: 'matches', n: (k) => 18 + 12 * k },
];

// ---------- Conquistas ----------
export const ACHIEVEMENTS = [
  { id: 'primeiro', icon: '⚽', name: 'Primeiro apito', desc: 'Receba a primeira partida', ok: (s) => s.stats.matches >= 1 },
  { id: 'j50', icon: '🥉', name: 'Campo movimentado', desc: '50 partidas', ok: (s) => s.stats.matches >= 50 },
  { id: 'j500', icon: '🥇', name: 'Templo da pelada', desc: '500 partidas', ok: (s) => s.stats.matches >= 500 },
  { id: 'g100', icon: '🎯', name: 'Chuva de gols', desc: '100 gols nos seus campos', ok: (s) => s.stats.goals >= 100 },
  { id: 'g1000', icon: '💥', name: 'Fábrica de gols', desc: '1.000 gols', ok: (s) => s.stats.goals >= 1000 },
  { id: 'rep50', icon: '⭐', name: 'Nome no bairro', desc: 'Reputação 50', ok: (s) => s.rep >= 50 },
  { id: 'rep90', icon: '🌟', name: 'Referência', desc: 'Reputação 90', ok: (s) => s.rep >= 90 },
  { id: 'dia10k', icon: '💰', name: 'Dia de ouro', desc: 'Fature R$ 10.000 em um dia', ok: (s) => (s.history || []).some((h) => h.inc >= 10000) },
  { id: 'titulo1', icon: '🏆', name: 'Organizador', desc: 'Conclua um campeonato', ok: (s) => (s.stats.titles || 0) >= 1 },
  { id: 'titulo10', icon: '👑', name: 'Rei dos torneios', desc: '10 campeonatos concluídos', ok: (s) => (s.stats.titles || 0) >= 10 },
  { id: 'fans1000', icon: '📣', name: 'Mil vozes', desc: '1.000 torcedores recebidos', ok: (s) => (s.stats.fansTotal || 0) >= 1000 },
  { id: 'equipe', icon: '🧑‍🤝‍🧑', name: 'Equipe completa', desc: '5 funcionários em um campo', ok: (s) => LOTS.some((l) => (s.lots[l.id].staff || []).length >= 5) },
  { id: 'arena', icon: '🏟️', name: 'Estádio próprio', desc: 'Inaugure a Arena Profissional', ok: (s) => LOTS.some((l) => s.lots[l.id].level >= 5) },
  { id: 'filial', icon: '🗺️', name: 'Rede de campos', desc: 'Abra uma filial', ok: (s) => (s.unlockedCities || []).length > 1 },
  { id: 'time', icon: '🛡️', name: 'Clube fundado', desc: 'Funde o seu time', ok: (s) => !!s.team },
  { id: 'acesso', icon: '📈', name: 'Subiu!', desc: 'Conquiste um acesso na liga', ok: (s) => (s.team?.promotions || 0) >= 1 },
  { id: 'elite', icon: '🏅', name: 'Campeão da Elite', desc: 'Vença a divisão Elite', ok: (s) => (s.team?.eliteTitles || 0) >= 1 },
  { id: 'craque', icon: '💎', name: 'Joia rara', desc: 'Venda um craque para um time grande', ok: (s) => (s.stats.talentsSold || 0) >= 1 },
  { id: 'rival', icon: '🤝', name: 'Fim da concorrência', desc: 'Compre o campo do rival', ok: (s) => !!s.rivalBought },
  { id: 'missoes', icon: '✅', name: 'Dedicado', desc: 'Complete 30 missões', ok: (s) => (s.stats.missions || 0) >= 30 },
];

export class ProgressSystem {
  constructor(game) {
    this.game = game;
    game.on('day', (d) => this.onDay(d));
    game.on('hour', (h) => this.onHour(h));
    game.on('bookingEnd', (b) => {
      if (b.kind === 'rival') return;
      this.count('matches', 1);
      if (b.sat !== undefined) { this.count('satsum', b.sat); this.count('satn', 1); if (b.sat >= 80) this.count('highsat', 1); }
    });
    game.on('goal', ({ lot }) => { if (!this.isRival(lot)) this.count('goals', 1); });
    game.on('specialEnd', (b) => { if (b.kind === 'evento' || (b.kind === 'torneio' && b.stage === 'Final')) this.count('events', 1); });
  }
  get state() { return this.game.state; }
  ensure() {
    const s = this.state;
    s.counters ||= { day: {}, week: {} };
    s.missions ||= { day: [], week: [] };
    s.achievements ||= [];
    s.requests ||= [];
    if (!s.missions.day.length) s.missions.day = this.roll(DAILY, 3);
    if (!s.missions.week.length) s.missions.week = this.roll(WEEKLY, 2);
  }
  scale() { return Math.max(1, LOTS.reduce((a, l) => a + (this.state.lots[l.id].opened ? this.state.lots[l.id].level : 0), 0)); }
  roll(list, n) {
    const k = this.scale();
    return [...list].sort(() => Math.random() - 0.5).slice(0, n).map((m) => ({ id: m.id, n: Math.round(m.n(k)), done: false }));
  }
  count(key, v) {
    this.ensure();
    const c = this.state.counters;
    c.day[key] = (c.day[key] || 0) + v;
    c.week[key] = (c.week[key] || 0) + v;
    if (key === 'fans') this.state.stats.fansTotal = (this.state.stats.fansTotal || 0) + v;
    if (key === 'fullstand' || key === 'revenue' || key === 'goals') this.game.city?.fact(key, v);
  }
  value(def, scope) {
    const c = this.state.counters[scope];
    if (def.key === 'satavg') return c.satn ? Math.round(c.satsum / c.satn) : 0;
    return Math.floor(c[def.key] || 0);
  }
  missionView(scope) {
    this.ensure();
    const list = scope === 'day' ? DAILY : WEEKLY;
    return this.state.missions[scope].map((m) => {
      const def = list.find((d) => d.id === m.id);
      const v = this.value(def, scope);
      return { ...m, text: def.t(m.n), v, pct: clamp(v / m.n, 0, 1), money: def.money };
    });
  }
  checkMissions() {
    for (const scope of ['day', 'week']) {
      for (const m of this.missionView(scope)) {
        if (m.done || m.id === 'wsat' || m.v < m.n) continue;
        this.complete(scope, m);
      }
    }
  }
  complete(scope, m) {
    const st = this.state.missions[scope].find((x) => x.id === m.id);
    st.done = true;
    const k = this.scale();
    const money = scope === 'day' ? 120 * k : 900 * k;
    const rep = scope === 'day' ? 0.5 : 2;
    this.game.economy.earn(money, 'missions');
    this.state.rep = clamp(this.state.rep + rep, 0, 100);
    this.state.stats.missions = (this.state.stats.missions || 0) + 1;
    this.game.ui.toast(`✅ Missão cumprida: ${m.text} (+${fmtMoney(money)})`, 'good');
    this.game.emit('rep');
  }
  checkAchievements() {
    this.ensure();
    for (const a of ACHIEVEMENTS) {
      if (this.state.achievements.includes(a.id) || !a.ok(this.state)) continue;
      this.state.achievements.push(a.id);
      this.game.ui.toast(`${a.icon} Conquista: ${a.name}!`, 'good');
    }
  }
  onDay(day) {
    this.ensure();
    const s = this.state;
    // semana: avalia satisfação no fim do domingo
    const wd = (day - 1) % 7;
    if (wd === 0) {
      const m = this.missionView('week').find((x) => x.id === 'wsat');
      if (m && !m.done && m.v >= m.n) this.complete('week', m);
      s.counters.week = {}; s.missions.week = this.roll(WEEKLY, 2);
    }
    s.counters.day = {}; s.missions.day = this.roll(DAILY, 3);
    // pedidos vencidos
    for (const r of s.requests) if (!r.done && day > r.until) { r.done = true; r.failed = true; s.rep = clamp(s.rep - 1, 0, 100); this.game.ui.toast(`😕 Não atendeu o pedido de ${r.who}`, 'warn'); }
    s.requests = s.requests.filter((r) => !r.done || day - r.until < 2);
    // concorrente
    if (!s.rival && !s.rivalBought && s.rep >= 20 && day >= 6) this.spawnRival();
    if (s.rival) this.rivalBookings(day + 1);
  }
  onHour(h) {
    this.ensure();
    this.checkMissions();
    this.checkAchievements();
    this.checkRequests();
    const t = this.game.time;
    if (h === 10 && Math.random() < 0.45) this.newRequest();
    if (h === 14 && t.weekday === 3) this.inspection();
    if (h >= 9 && h <= 21 && !this.game.ui.modalOpen && t.day >= (this.state.nextIncident || 3) && Math.random() < 0.07) this.incident(h);
  }

  // ---------- Pedidos de clientes ----------
  newRequest() {
    const s = this.state;
    const lots = LOTS.filter((l) => s.lots[l.id].opened);
    if (!lots.length || s.requests.filter((r) => !r.done).length >= 2) return;
    const def = pick(lots), ls = s.lots[def.id];
    const who = pick(['Turma do Seu Zé', 'Pais da escolinha', 'Galera do colégio', 'Veteranos do bairro', 'Amigos da esquina', 'Time da firma']);
    const opts = [];
    for (const [type, txt] of [['water', 'um bebedouro'], ['bench', 'bancos para descansar'], ['bin', 'uma lixeira'], ['snack', 'uma barraquinha de lanche'], ['icecream', 'um carrinho de sorvete'], ['drinks', 'uma máquina de bebidas']]) {
      if (!this.game.construction.hasItem(def.id, type) && (!ITEMS[type].rep || s.rep >= ITEMS[type].rep)) opts.push({ kind: 'item', type, text: `Queremos ${txt} no ${def.name}` });
    }
    if (ls.openHour > 7) opts.push({ kind: 'cedo', text: `Dá para abrir o ${def.name} às 7h?` });
    if (ls.closeHour < 23) opts.push({ kind: 'tarde', text: `Dá para o ${def.name} funcionar até as 23h?` });
    if (ls.price > LEVELS[ls.level].suggested * 0.8) opts.push({ kind: 'preco', max: Math.round(ls.price * 0.85 / 5) * 5, text: `Baixa o preço do ${def.name} para ${fmtMoney(Math.round(ls.price * 0.85 / 5) * 5)}/h?` });
    if (!opts.length) return;
    const r = { id: s.nextId++, lot: def.id, who, ...pick(opts), until: this.game.time.day + 2, done: false };
    s.requests.push(r);
    this.game.ui.toast(`💬 Pedido de ${who}: ${r.text}`, 'info');
  }
  requestOk(r) {
    const ls = this.state.lots[r.lot];
    if (r.kind === 'item') return this.game.construction.hasItem(r.lot, r.type);
    if (r.kind === 'cedo') return ls.openHour <= 7;
    if (r.kind === 'tarde') return ls.closeHour >= 23 && this.game.construction.lotLit(r.lot);
    if (r.kind === 'preco') return ls.price <= r.max;
    return false;
  }
  checkRequests() {
    for (const r of this.state.requests) {
      if (r.done || !this.requestOk(r)) continue;
      r.done = true;
      this.state.rep = clamp(this.state.rep + 2, 0, 100);
      // vira cliente fixo como agradecimento
      const wd = randInt(0, 6), hour = clamp(randInt(17, 21), this.state.lots[r.lot].openHour, this.state.lots[r.lot].closeHour - 1);
      if (!this.state.recurring.some((x) => x.lot === r.lot && x.weekday === wd && x.hour === hour)) {
        this.state.recurring.push({ lot: r.lot, weekday: wd, hour, type: 'amigos', name: r.who, budget: 200 });
      }
      this.game.ui.toast(`🤝 ${r.who} adorou! Agora joga toda ${WEEKDAYS[wd]} às ${pad2(hour)}h (+2 de reputação)`, 'good');
      this.game.emit('rep');
    }
  }

  // ---------- Inspeção da prefeitura ----------
  inspection() {
    const s = this.state;
    const lots = LOTS.filter((l) => s.lots[l.id].opened);
    if (!lots.length) return;
    let fines = 0, good = 0;
    const notes = [];
    for (const def of lots) {
      const ls = s.lots[def.id];
      const C = this.game.construction;
      const bad = (ls.cond ?? 100) < 40 || !C.hasItem(def.id, 'bin');
      const great = (ls.cond ?? 100) >= 75 && C.hasItem(def.id, 'bin') && (C.hasItem(def.id, 'water') || ls.level >= 3) && (this.game.staff.has(def.id, 'zelador') || ls.level >= 4);
      if (bad) { const f = 250 * ls.level; fines += f; notes.push(`${def.name}: multa de ${fmtMoney(f)} (${(ls.cond ?? 100) < 40 ? 'gramado ruim' : 'sem lixeira'})`); }
      else if (great) { good++; notes.push(`${def.name}: selo de qualidade ✔`); }
      else notes.push(`${def.name}: aprovado`);
    }
    if (fines) this.game.economy.charge(fines, 'fines');
    if (good) { s.inspectionBonus = this.game.time.day + 7; s.rep = clamp(s.rep + 1, 0, 100); }
    this.game.ui.showModal({
      icon: '📋', title: 'Inspeção da prefeitura',
      text: notes.join('<br>') + (good ? '<br><br>Com o selo, você recebe <b>+10% de clientes</b> por 7 dias.' : '') + (fines ? '<br><br>Dica: lixeira em todo campo e gramado cuidado evitam multa.' : ''),
      options: [{ label: 'Entendi' }],
    });
  }

  // ---------- Acontecimentos com escolha ----------
  incident(h) {
    const s = this.state, G = this.game;
    const night = h >= 19;
    const playingLit = s.bookings.find((b) => b.status === 'playing' && G.construction.lotLit(b.lot) && night && !this.isRival(b.lot));
    const tor = G.events.active();
    const finalB = tor && s.bookings.find((b) => b.kind === 'torneio' && b.tor === tor.id && b.stage === 'Final' && b.status === 'booked');
    const anyOpen = LOTS.filter((l) => s.lots[l.id].opened);
    if (!anyOpen.length) return;
    const pool = [];
    pool.push(() => ({
      icon: '🔎', title: 'Um olheiro famoso apareceu',
      text: 'Ele quer passar o dia vendo os jogos no seu campo. Hospedar custa R$ 500, mas pode revelar um talento.',
      options: [
        { label: 'Receber o olheiro (R$ 500)', act: () => { if (!G.economy.spend(500, 'events')) return; s.rep = clamp(s.rep + 2, 0, 100); if (Math.random() < 0.45) G.club.revealTalent('o olheiro'); else G.ui.toast('O olheiro gostou do lugar, mas não achou ninguém desta vez (+2 de reputação)', 'info'); } },
        { label: 'Agora não' },
      ],
    }));
    if (playingLit) pool.push(() => ({
      icon: '⚡', title: 'Faltou luz!',
      text: `A energia caiu no meio do jogo de ${playingLit.name}.`,
      options: [
        { label: 'Ligar gerador de emergência (R$ 600)', act: () => { if (G.economy.spend(600, 'energy')) G.ui.toast('Gerador ligado, o jogo continua!', 'good'); } },
        { label: 'Encerrar o jogo e devolver o dinheiro', act: () => { G.economy.charge(playingLit.price, 'rent'); s.rep = clamp(s.rep - 2, 0, 100); playingLit.start = G.time.now - 60 * (playingLit.dur || 1); G.booking.onHour(G.time.hour); } },
      ],
    }));
    if (finalB) pool.push(() => ({
      icon: '📺', title: 'A TV quer transmitir a sua final',
      text: `Uma TV local quer passar a final da ${tor.name} ao vivo. Pagam R$ 2.500 e o campo aparece para a cidade toda.`,
      options: [
        { label: 'Aceitar a transmissão', act: () => { G.economy.earn(2500, 'tv'); s.rep = clamp(s.rep + 4, 0, 100); finalB.fanCount = Math.round((finalB.fanCount || 20) * 1.2); finalB.tv = true; G.ui.toast('📺 A final vai passar na TV! +4 de reputação', 'good'); } },
        { label: 'Recusar' },
      ],
    }));
    if (night && anyOpen.some((l) => G.construction.lotLit(l.id))) pool.push(() => ({
      icon: '😠', title: 'Vizinho reclamando do barulho',
      text: 'Um vizinho ligou bravo com o barulho e a luz dos jogos à noite.',
      options: [
        { label: 'Isolamento acústico (R$ 1.200)', act: () => { if (G.economy.spend(1200, 'build')) { s.rep = clamp(s.rep + 1, 0, 100); G.ui.toast('Vizinhança tranquila de novo', 'good'); } } },
        { label: 'Fechar os campos às 22h', act: () => { for (const l of anyOpen) { s.lots[l.id].closeHour = Math.min(22, s.lots[l.id].closeHour); G.booking.prune(l.id); } } },
        { label: 'Ignorar', act: () => { if (!anyOpen.some((l) => s.lots[l.id].upg?.cameras) && Math.random() < 0.5) { G.economy.charge(800, 'fines'); G.ui.toast('🚔 A prefeitura multou o barulho em R$ 800', 'warn'); } } },
      ],
    }));
    pool.push(() => ({
      icon: '📱', title: 'Um influenciador quer gravar aqui',
      text: 'Um influenciador de futebol quer gravar um desafio no seu campo amanhã.',
      options: [
        { label: 'Liberar de graça', act: () => { s.rep = clamp(s.rep + 4, 0, 100); G.ui.toast('O vídeo bombou! +4 de reputação', 'good'); } },
        { label: 'Cobrar R$ 300', act: () => { G.economy.earn(300, 'events'); s.rep = clamp(s.rep + 1, 0, 100); } },
      ],
    }));
    if (anyOpen.some((l) => s.lots[l.id].level >= 3)) pool.push(() => ({
      icon: '🚿', title: 'Cano estourado no vestiário',
      text: 'Um cano estourou e o vestiário alagou.',
      options: [
        { label: 'Consertar já (R$ 700)', act: () => { G.economy.spend(700, 'build'); } },
        { label: 'Deixar para depois', act: () => { s.rep = clamp(s.rep - 3, 0, 100); G.ui.toast('Os clientes reclamaram do vestiário (−3 de reputação)', 'warn'); } },
      ],
    }));
    s.nextIncident = G.time.day + 1.5;
    G.ui.showModal(pick(pool)());
    G.emit('rep');
  }

  // ---------- Concorrente ----------
  isRival(lotId) { return this.state.rival?.lot === lotId; }
  spawnRival() {
    const s = this.state;
    const free = LOTS.filter((l) => !s.lots[l.id].owned && !l.big);
    const def = free.find((l) => l.id === 'C') || free[0];
    if (!def) return;
    s.rival = { lot: def.id, since: this.game.time.day, price: Math.round(LEVELS[2].suggested * 0.85 / 5) * 5, name: pick(['Arena do Rival', 'Campo do Tonhão', 'Society Concorrente']) };
    this.game.terrain.rebuild(def.id);
    this.game.ui.showModal({
      icon: '🥊', title: 'Apareceu um concorrente!',
      text: `O <b>${s.rival.name}</b> abriu no ${def.name}, cobrando ${fmtMoney(s.rival.price)}/h. Ele vai disputar seus clientes, principalmente se o seu preço for mais alto.<br><br>Com ★ 40 você pode comprar o campo dele.`,
      options: [{ label: 'Vamos ver quem é melhor' }],
    });
  }
  rivalFactor(lotId) {
    const s = this.state;
    if (!s.rival) return 1;
    const day = this.game.time.day;
    let f = 0.88 - 0.02 * (s.rival.upg || 0) - ((s.rival.promoUntil || 0) >= day ? 0.08 : 0);
    if (s.lots[lotId].price > s.rival.price * 1.2) f *= 0.85;
    if (s.partners?.loja) f *= 1.05;
    return f;
  }
  rivalCost() { const def = LOT_BY_ID[this.state.rival.lot]; return def.price * 2 + 15000; }
  buyRival() {
    const s = this.state, r = s.rival;
    if (!r) return;
    if (s.rep < 40) { this.game.ui.toast('Precisa de ★ 40', 'warn'); return; }
    if (!this.game.economy.spend(this.rivalCost(), 'land')) return;
    const ls = s.lots[r.lot];
    Object.assign(ls, { owned: true, cleared: true, soil: true, goals: true, nets: true, lines: true, opened: true, level: 2, price: LEVELS[2].suggested, cond: 80 });
    s.bookings = s.bookings.filter((b) => !(b.lot === r.lot && b.kind === 'rival' && b.status === 'booked'));
    s.rival = null; s.rivalBought = true;
    this.game.terrain.rebuild(r.lot);
    this.game.booking.refill(r.lot);
    this.game.ui.toast('🤝 Você comprou o campo do rival! Agora ele é seu.', 'good');
    this.game.emit('lotChanged', r.lot);
  }
  rivalBookings(day) {
    const r = this.state.rival;
    for (let i = 0; i < 3; i++) {
      const h = randInt(9, 19);
      if (this.game.booking.bookingAt(r.lot, day, h)) continue;
      const type = pick(['amigos', 'adolescentes', 'adultos', 'criancas']);
      const b = this.game.booking.create(r.lot, day, h, type, 0, 0, false);
      b.kind = 'rival';
    }
  }
}
