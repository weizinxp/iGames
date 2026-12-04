// Campeonatos com ingressos e eventos especiais (festa junina, peneira, veteranos, aniversário)
import * as THREE from 'three';
import { LOTS, LOT_BY_ID, LEVELS, GROUPS, WEEKDAYS } from '../config.js';
import { rand, randInt, pick, clamp, fmtMoney, pad2 } from '../utils.js';
import { box, cyl, ico, mat, mk, NIGHT } from '../world/Builders.js';
import { lotLayout } from '../world/TerrainSystem.js';

const TEAM_A = ['Unidos', 'Atlético', 'Esporte Clube', 'Juventude', 'Estrela', 'União', 'Real', 'Grêmio Recreativo', 'Independente', 'Operário'];
const TEAM_B = ['da Vila', 'do Morro', 'Jardim', 'Bela Vista', 'Santa Rita', 'do Porto', 'Nova Era', 'São Jorge', 'Primavera', 'do Lago'];
const COLORS = [['#e64b3c', '#ffffff'], ['#2f7de1', '#ffffff'], ['#111111', '#ffffff'], ['#27ae60', '#ffffff'], ['#f4d03f', '#2f7de1'], ['#8e44ad', '#f4d03f'], ['#f39c12', '#111111'], ['#1abc9c', '#ffffff'], ['#c0392b', '#111111'], ['#34495e', '#f39c12']];

export const SPECIAL_EVENTS = {
  festa: { name: 'Festa Junina', icon: '🎉', cost: 800, hours: 4, from: 18, fromUnlit: 15, rep: 3, ticket: 10, crowd: 70, party: true, sales: 2, desc: 'Bandeirinhas, fogueira e quentão. Muita gente e muita venda nas barracas.' },
  aniversario: { name: 'Aniversário do bairro', icon: '🎂', cost: 1000, hours: 4, from: 14, fromUnlit: 14, rep: 6, ticket: 0, crowd: 90, party: true, sales: 2, desc: 'Entrada grátis, balões e festa. Dá muita reputação e vende muito.' },
  peneira: { name: 'Peneira de olheiros', icon: '🔎', cost: 1500, hours: 3, from: 9, fromUnlit: 9, rep: 5, ticket: 0, crowd: 25, fee: 30, players: 30, minLevel: 2, desc: 'Olheiros avaliam jovens. Cada jovem paga inscrição.' },
  veteranos: { name: 'Jogo de veteranos', icon: '👴', cost: 600, hours: 1, from: 19, fromUnlit: 16, rep: 2, ticket: 12, crowd: 45, desc: 'Ídolos do bairro de cabelo branco. A torcida adora.' },
};

export class EventsManager {
  constructor(game) {
    this.game = game;
    this.decor = {};
    this.form = { teams: 8, fee: 150, prize: 1500, ticket: 8, lot: null, myTeam: true };
    game.on('hour', () => this.onHour());
    game.on('day', (d) => this.onDay(d));
    game.on('specialEnd', (b) => this.onSpecialEnd(b));
    game.on('bookingStart', (b) => this.onStart(b));
  }
  get state() { return this.game.state; }
  eligibleLots(minLevel = 2) { return LOTS.filter((l) => this.state.lots[l.id].opened && this.state.lots[l.id].level >= minLevel); }
  capacity(lotId) {
    const s = this.state.lots[lotId];
    return this.game.terrain.seatsFor(lotId).length + 20 + (s.level >= 5 ? 600 : s.level >= 4 ? 150 : 0);
  }
  crowd(lotId, base, ticket, mult = 1) {
    const s = this.state.lots[lotId];
    const lvl = [0, 0.6, 1, 1.6, 2.2, 3][s.level];
    const priceF = Math.exp(-ticket / (8 + this.state.rep / 4));
    return Math.max(0, Math.min(this.capacity(lotId), Math.round(base * lvl * priceF * mult * rand(0.85, 1.15))));
  }
  // Marca uma reserva especial, tirando quem estiver no horário
  reserve(lotId, day, hour, dur, data) {
    const now = this.game.time.now;
    let bumped = 0;
    this.state.bookings = this.state.bookings.filter((b) => {
      if (b.lot !== lotId || b.day !== day || b.status !== 'booked') return true;
      const overlap = b.hour < hour + dur && hour < b.hour + (b.dur || 1);
      if (overlap) bumped++;
      return !overlap;
    });
    if (bumped) this.game.ui.toast(`${bumped} reserva(s) remarcada(s) para abrir espaço`, 'info');
    const b = this.game.booking.create(lotId, day, hour, data.type || 'torneio', data.price || 0, 0, false, data.name);
    Object.assign(b, data, { dur });
    if (b.start < now) b.start = (day - 1) * 1440 + hour * 60;
    this.game.emit('bookingsChanged');
    return b;
  }

  // ---------- Campeonatos ----------
  active() { return (this.state.tournaments || []).find((t) => t.status === 'inscricoes' || t.status === 'andamento') || null; }
  newTeam(used) {
    let name;
    do name = `${pick(TEAM_A)} ${pick(TEAM_B)}`; while (used.has(name));
    used.add(name);
    return { name, colors: pick(COLORS) };
  }
  attractiveness(f) {
    const rep = this.state.rep;
    return clamp((0.5 + rep / 70) * (1.4 - f.fee / (60 + rep * 4) + f.prize / (f.teams * 350)), 0.05, 2.5);
  }
  createTournament() {
    const f = this.form;
    const lotId = f.lot || this.eligibleLots()[0]?.id;
    if (!lotId) { this.game.ui.toast('Precisa de um campo nível 2 ou mais', 'warn'); return; }
    if (!this.game.staff.has(lotId, 'seguranca')) { this.game.ui.toast('Contrate um segurança neste campo antes', 'warn'); return; }
    if (!this.game.cityhall.has('eventos')) { this.game.ui.toast('Precisa do Alvará de eventos (Gestão → Prefeitura)', 'warn'); return; }
    if (this.active()) return;
    if (!this.game.economy.canAfford(f.prize)) { this.game.ui.toast('Você precisa ter o valor do prêmio em caixa', 'warn'); return; }
    const t = this.game.time;
    const tor = {
      id: this.state.nextId++, lot: lotId, teams: f.teams, fee: f.fee, prize: f.prize, ticket: f.ticket,
      day: t.day + 2, status: 'inscricoes', entrants: [], rounds: [], champion: null, revenue: 0,
      name: `Copa ${pick(['do Bairro', 'Palmeiras', 'da Amizade', 'Primavera', 'de Ouro', 'Raiz'])} ${t.day}`,
    };
    if (f.myTeam && this.state.team) {
      tor.entrants.push({ name: this.state.club.name, colors: [...this.state.club.colors], me: true });
      tor.withMe = true;
    }
    this.game.vivo?.spons?.onTournament(tor);
    (this.state.tournaments ||= []).push(tor);
    this.game.ui.toast(`🏆 ${tor.name} criada!${tor.withMe ? ' O seu time já está inscrito.' : ''} Os jogos começam no dia ${tor.day}.`, 'good');
    this.game.emit('eventsChanged');
  }
  // aviso 1 hora antes dos jogos especiais, com clique para ir até o campo
  warnUpcoming() {
    const G = this.game, next = G.time.now + 60;
    for (const b of this.state.bookings) {
      if (b.status !== 'booked' || !b.kind || b.kind === 'clube' || b.kind === 'rival' || b.warned) continue;
      if (b.start > next || b.start < G.time.now) continue;
      b.warned = true;
      const where = LOT_BY_ID[b.lot].name;
      const mine = b.myTeam || b.kind === 'liga';
      G.ui.toast(`${mine ? '🛡️ Seu time joga' : '⚽ Daqui a 1h'}: ${b.name} às ${pad2(b.hour)}h no ${where} · clique para ver`, 'good', () => G.select(b.lot, true));
    }
  }
  onHour() {
    this.warnUpcoming();
    const tor = this.active();
    if (tor && tor.status === 'inscricoes' && tor.entrants.length < tor.teams) {
      const p = 0.18 * this.attractiveness(tor);
      const used = new Set(tor.entrants.map((e) => e.name));
      if (Math.random() < p) {
        const team = this.newTeam(used);
        tor.entrants.push(team);
        this.game.economy.earn(tor.fee, 'tournament');
        tor.revenue += tor.fee;
        this.game.ui.toast(`📝 ${team.name} se inscreveu na ${tor.name} (${tor.entrants.length}/${tor.teams})`, 'info');
        this.game.emit('eventsChanged');
      }
    }
  }
  onDay(day) {
    const tor = this.active();
    if (tor && tor.status === 'inscricoes' && day >= tor.day) {
      if (tor.entrants.length < tor.teams) {
        tor.status = 'cancelado';
        const refund = tor.entrants.length * tor.fee;
        this.game.economy.charge(refund, 'tournament');
        this.game.ui.toast(`😕 ${tor.name} cancelada: só ${tor.entrants.length} de ${tor.teams} times. Inscrições devolvidas.`, 'warn');
      } else {
        tor.status = 'andamento';
        this.scheduleRound(tor, tor.entrants.map((_, i) => i), day);
        this.game.ui.toast(`🏆 Começa hoje a ${tor.name}!`, 'good');
      }
      this.game.emit('eventsChanged');
    }
  }
  stageName(n) { return n === 2 ? 'Final' : n === 4 ? 'Semifinal' : 'Quartas de final'; }
  scheduleRound(tor, idx, day) {
    const lit = this.game.construction.lotLit(tor.lot);
    const n = idx.length;
    const games = n / 2;
    let h0 = n === 2 ? (lit ? 20 : 17) : (lit ? 22 - games : 18 - games);
    const round = [];
    for (let i = 0; i < games; i++) {
      const a = tor.entrants[idx[i * 2]], c = tor.entrants[idx[i * 2 + 1]];
      const mult = n === 2 ? 2.2 : n === 4 ? 1.4 : 1;
      const b = this.reserve(tor.lot, day, h0 + i, 1, {
        type: 'torneio', kind: 'torneio', tor: tor.id, name: `${a.name} x ${c.name}`, colors: [a.colors[0], c.colors[0]],
        myTeam: !!(a.me || c.me), teamSkill: (a.me || c.me) ? [a.me ? this.game.club.strength() / 100 : rand(0.45, 0.7), c.me ? this.game.club.strength() / 100 : rand(0.45, 0.7)] : undefined,
        teamIdx: [idx[i * 2], idx[i * 2 + 1]], stage: this.stageName(n), ticket: tor.ticket,
        fanCount: this.crowd(tor.lot, 14 + this.state.rep / 3 + tor.prize / 120, tor.ticket, mult),
      });
      round.push({ booking: b.id, a: idx[i * 2], b: idx[i * 2 + 1], winner: null, score: null });
    }
    tor.rounds.push(round);
  }
  onStart(b) {
    if (!b.kind || b.kind === 'clube' || b.kind === 'rival') return;
    const pos = this.game.booking.fieldPos(b.lot);
    if (['torneio', 'liga', 'grande', 'evento'].includes(b.kind)) this.game.ui.toast(`📣 Começou: ${b.name} no ${LOT_BY_ID[b.lot].name} · clique para assistir`, 'good', () => this.game.select(b.lot, true));
    if (b.ticket && b.fanCount) {
      const v = b.ticket * b.fanCount;
      this.game.economy.earn(v, 'tickets', pos);
      this.game.ui.toast(`🎟️ ${b.fanCount} ingressos vendidos (${fmtMoney(v)})`, 'good');
      const tor = this.tournament(b.tor); if (tor) tor.revenue += v;
    }
    if (b.kind === 'evento') {
      const ev = SPECIAL_EVENTS[b.event];
      if (ev.fee) this.game.economy.earn(ev.fee * ev.players, 'tournament', pos);
      this.addDecor(b);
    }
    if (b.kind === 'grande') this.game.ui.toast(`🏟️ Jogão na arena: ${b.name}!`, 'good');
  }
  tournament(id) { return (this.state.tournaments || []).find((t) => t.id === id); }
  onSpecialEnd(b) {
    if (b.kind === 'escola') { this.state.rep = clamp(this.state.rep + 0.2, 0, 100); return; }
    if (b.kind === 'evento') {
      const ev = SPECIAL_EVENTS[b.event];
      this.removeDecor(b);
      this.state.rep = clamp(this.state.rep + ev.rep, 0, 100);
      this.state.stats.events = (this.state.stats.events || 0) + 1;
      this.game.emit('rep');
      this.game.ui.toast(`${ev.icon} ${ev.name} foi um sucesso! +${ev.rep} de reputação`, 'good');
      return;
    }
    if (b.kind === 'grande') {
      this.state.rep = clamp(this.state.rep + 1, 0, 100);
      this.game.emit('rep');
      return;
    }
    if (b.kind !== 'torneio') return;
    const tor = this.tournament(b.tor);
    if (!tor) return;
    if (!b.spawned && b.score[0] + b.score[1] === 0) b.score = [randInt(0, 4), randInt(0, 4)];
    let w = b.score[0] > b.score[1] ? 0 : b.score[1] > b.score[0] ? 1 : (Math.random() < 0.5 ? 0 : 1);
    const pens = b.score[0] === b.score[1];
    const round = tor.rounds[tor.rounds.length - 1];
    const game = round.find((g) => g.booking === b.id);
    if (!game) return;
    game.score = [...b.score]; game.pens = pens;
    game.winner = w ? game.b : game.a;
    const wn = tor.entrants[game.winner].name;
    this.game.ui.toast(`⚽ ${b.stage}: ${b.name} ${b.score[0]} x ${b.score[1]}${pens ? ' (pênaltis)' : ''} → ${wn}`, 'info');
    if (round.every((g) => g.winner !== null)) {
      const winners = round.map((g) => g.winner);
      if (winners.length === 1) {
        tor.status = 'fim'; tor.champion = winners[0];
        if (tor.entrants[winners[0]].me) { this.state.rep = clamp(this.state.rep + 5, 0, 100); this.game.ui.showModal({ icon: '🏆', title: 'O SEU TIME É CAMPEÃO!', text: `${tor.entrants[winners[0]].name} venceu a ${tor.name}! O prêmio fica em casa e a torcida está em festa (+5 de reputação).`, options: [{ label: 'Que alegria!' }] }); }
        this.game.economy.charge(tor.prize, 'prize');
        const gain = clamp(3 + tor.prize / 800 + tor.teams / 4, 3, 12);
        this.state.rep = clamp(this.state.rep + gain, 0, 100);
        this.state.stats.titles = (this.state.stats.titles || 0) + 1;
        this.game.emit('rep');
        this.game.ui.toast(`🏆 ${wn} é campeão da ${tor.name}! Prêmio de ${fmtMoney(tor.prize)} pago. +${gain.toFixed(0)} de reputação`, 'good');
        this.game.press?.champion(b, tor, w, wn);
      } else this.scheduleRound(tor, winners, b.day + 1);
    }
    this.game.emit('eventsChanged');
  }

  // ---------- Eventos especiais ----------
  createEvent(key, lotId) {
    const ev = SPECIAL_EVENTS[key];
    if (!this.game.cityhall.has('eventos')) { this.game.ui.toast('Precisa do Alvará de eventos (Gestão → Prefeitura)', 'warn'); return; }
    lotId = lotId || this.eligibleLots(ev.minLevel || 1)[0]?.id;
    if (!lotId) { this.game.ui.toast('Abra um campo primeiro', 'warn'); return; }
    if ((this.state.lots[lotId].level || 1) < (ev.minLevel || 1)) { this.game.ui.toast(`Precisa de um campo nível ${ev.minLevel}`, 'warn'); return; }
    if ((this.state.bookings || []).some((b) => b.kind === 'evento' && b.status !== 'done')) { this.game.ui.toast('Já existe um evento marcado', 'warn'); return; }
    if (!this.game.economy.spend(ev.cost, 'events')) return;
    const lit = this.game.construction.lotLit(lotId);
    const day = this.game.time.day + 1;
    const from = lit ? ev.from : ev.fromUnlit;
    const crowd = this.crowd(lotId, ev.crowd + this.state.rep / 2, ev.ticket);
    const b = this.reserve(lotId, day, from, ev.hours, {
      type: key === 'veteranos' ? 'adultos' : key === 'peneira' ? 'adolescentes' : 'amigos', kind: 'evento', event: key, name: ev.name,
      ticket: ev.ticket, fanCount: crowd, noMatch: !!ev.party, salesBoost: ev.sales || 1, veterans: key === 'veteranos', scouts: key === 'peneira',
    });
    if (ev.party) b.size = 0;
    this.game.ui.toast(`${ev.icon} ${ev.name} marcada para amanhã às ${pad2(from)}h no ${LOT_BY_ID[lotId].name}`, 'good');
    this.game.emit('eventsChanged');
  }
  addDecor(b) {
    const def = LOT_BY_ID[b.lot], L = lotLayout(def);
    const g = new THREE.Group();
    if (b.event === 'festa') {
      const cols = ['#e64b3c', '#f4d03f', '#2f7de1', '#27ae60', '#ff7eb6', '#ffffff'];
      for (let k = -2; k <= 2; k++) {
        const z = def.cz + k * (L.hf / 2.2);
        for (let x = -L.hl; x < L.hl; x += 0.45) {
          const sag = Math.sin(((x + L.hl) / (2 * L.hl)) * Math.PI) * 0.6;
          const f = mk(new THREE.ConeGeometry(0.13, 0.26, 3), mat(cols[Math.floor((x + 20) / 0.45) % cols.length]), false, false);
          f.rotation.z = Math.PI; f.position.set(def.cx + x, 3.4 - sag, z); g.add(f);
        }
        for (const sx of [-1, 1]) g.add(cyl(0.05, 0.05, 3.6, 5, '#8a5a32', def.cx + sx * (L.hl + 0.4), 1.8, z));
      }
      const fire = new THREE.Group(); fire.position.set(def.cx, 0, def.cz);
      for (let i = 0; i < 5; i++) { const l = cyl(0.08, 0.08, 1.2, 5, '#6b4423', 0, 0.15, 0); l.rotation.z = Math.PI / 2; l.rotation.y = i * 0.63; fire.add(l); }
      const fl = mk(new THREE.ConeGeometry(0.45, 1.2, 6), new THREE.MeshLambertMaterial({ color: '#ff9a2e', emissive: '#ff6a00', emissiveIntensity: 1.2 }), false, false);
      fl.position.y = 0.75; fire.add(fl); g.userData.flame = fl;
      g.add(fire);
      const light = new THREE.PointLight('#ff9a4a', 8, 14, 1.2); light.position.set(def.cx, 1.5, def.cz); g.add(light); g.userData.light = light;
    } else if (b.event === 'aniversario') {
      const cols = ['#e64b3c', '#f4d03f', '#2f7de1', '#ff7eb6', '#8e44ad', '#27ae60'];
      for (const [x, z] of [[-L.hl, -L.hf], [L.hl, -L.hf], [-L.hl, L.hf], [L.hl, L.hf], [0, L.hf + 1]]) {
        for (let i = 0; i < 6; i++) {
          const bl = ico(0.28, cols[i % cols.length], 1); bl.scale.y = 1.2;
          bl.position.set(def.cx + x + rand(-0.5, 0.5), 2.2 + rand(0, 1), def.cz + z + rand(-0.5, 0.5)); g.add(bl);
        }
        g.add(cyl(0.02, 0.02, 2.2, 4, '#dddddd', def.cx + x, 1.1, def.cz + z));
      }
    } else if (b.event === 'peneira') {
      for (let i = 0; i < 12; i++) { const c = mk(new THREE.ConeGeometry(0.12, 0.3, 8), mat('#ff7a1a')); c.position.set(def.cx + rand(-L.hl + 1, L.hl - 1), 0.18, def.cz + (i % 2 ? 1 : -1) * (L.hf - 0.4)); g.add(c); }
    }
    this.game.world.scene.add(g);
    this.decor[b.id] = g;
  }
  removeDecor(b) { const g = this.decor[b.id]; if (g) { g.removeFromParent(); delete this.decor[b.id]; } }
  update(dt) {
    const t = performance.now() / 1000;
    for (const id in this.decor) {
      const g = this.decor[id];
      if (g.userData.flame) { g.userData.flame.scale.set(1 + Math.sin(t * 13) * 0.08, 1 + Math.sin(t * 9) * 0.15, 1); g.userData.light.intensity = 7 + Math.sin(t * 17) * 1.5; }
    }
    // reconstrói decoração ao carregar o jogo no meio de um evento
    for (const b of this.state.bookings) if (b.kind === 'evento' && b.status === 'playing' && !this.decor[b.id]) this.addDecor(b);
  }

  // ---------- Painel ----------
  panelHtml() {
    const st = this.state, f = this.form;
    const lots = this.eligibleLots();
    if (!f.lot && lots[0]) f.lot = lots[0].id;
    const tor = this.active();
    let torHtml;
    if (tor) {
      const ent = tor.entrants.map((e) => `<span class="chip"><i style="background:${e.colors[0]};border-color:${e.colors[1]}"></i>${e.name}</span>`).join('');
      const rounds = tor.rounds.map((r) => `<div class="round"><div class="muted small">${this.stageName(r.length * 2)}</div>${r.map((g) => {
        const A = tor.entrants[g.a], B = tor.entrants[g.b];
        const bk = st.bookings.find((x) => x.id === g.booking);
        const sc = g.score ? `${g.score[0]} x ${g.score[1]}${g.pens ? ' (p)' : ''}` : bk ? `${WEEKDAYS[(bk.day - 1) % 7]} ${pad2(bk.hour)}h` : '';
        return `<div class="match ${g.winner !== null ? 'done' : ''}"><span class="${g.winner === g.a ? 'win' : ''}">${A.name}</span><b>${sc}</b><span class="${g.winner === g.b ? 'win' : ''}">${B.name}</span></div>`;
      }).join('')}</div>`).join('');
      torHtml = `<div class="torbox"><div class="row between"><b>🏆 ${tor.name}</b><span class="pill ${tor.status === 'andamento' ? 'green' : 'amber'}">${tor.status === 'andamento' ? 'Em andamento' : 'Inscrições'}</span></div>
        <div class="fr"><span>${LOT_BY_ID[tor.lot].name} · ${tor.teams} times</span><span>Prêmio ${fmtMoney(tor.prize)}</span></div>
        <div class="fr"><span>Inscrição ${fmtMoney(tor.fee)} · Ingresso ${fmtMoney(tor.ticket)}</span><span>Arrecadado <b class="pos">${fmtMoney(tor.revenue)}</b></span></div>
        ${tor.status === 'inscricoes' ? `<div class="muted small">Inscritos ${tor.entrants.length}/${tor.teams} · começa no dia ${tor.day}. Se não completar, é cancelado.</div>` : ''}
        <div class="chips">${ent}</div>${rounds}
        ${(() => { const live = st.bookings.find((x) => x.kind === 'torneio' && x.tor === tor.id && x.status === 'playing'); const nx = st.bookings.filter((x) => x.kind === 'torneio' && x.tor === tor.id && x.status === 'booked').sort((p, q) => p.start - q.start)[0];
          return live ? `<button class="btn primary wide" data-act="evwatch" data-id="${live.lot}">📺 Assistir: ${live.name} (${live.score[0]} x ${live.score[1]})</button>`
            : nx ? `<div class="muted small" style="margin-top:6px">Próximo jogo: <b>${nx.name}</b> · ${WEEKDAYS[(nx.day - 1) % 7]} às ${pad2(nx.hour)}h no ${LOT_BY_ID[nx.lot].name}</div><button class="btn small wide" data-act="evwatch" data-id="${nx.lot}">Ver o campo</button>` : ''; })()}</div>`;
    } else {
      const att = this.attractiveness(f);
      const lotOpts = lots.map((l) => `<button class="seg ${f.lot === l.id ? 'on' : ''}" data-act="evlot" data-id="${l.id}">${l.name}</button>`).join('');
      const sec = f.lot && this.game.staff.has(f.lot, 'seguranca');
      const step = (k, v, lbl, val) => `<div class="row between"><span>${lbl}</span><div class="stepper sm"><button data-act="evf" data-k="${k}" data-v="${-v}">−</button><b>${val}</b><button data-act="evf" data-k="${k}" data-v="${v}">+</button></div></div>`;
      torHtml = lots.length ? `<div class="segs">${lotOpts}</div>
        ${st.team ? `<label class="switch"><input type="checkbox" data-act="evme" ${f.myTeam ? 'checked' : ''}><span>Inscrever o meu time (${st.club.name})</span></label>` : '<div class="muted small">Dica: funde o seu time (botão 🛡️ Time) para ele jogar os campeonatos que você organiza.</div>'}
        ${step('teams', 4, 'Times', f.teams)}${step('fee', 25, 'Inscrição por time', fmtMoney(f.fee))}${step('prize', 250, 'Prêmio do campeão', fmtMoney(f.prize))}${step('ticket', 2, 'Ingresso', fmtMoney(f.ticket))}
        <div class="muted small">Interesse dos times: <b>${att > 1.2 ? 'alto' : att > 0.6 ? 'médio' : 'baixo'}</b>. Público estimado na final: ~${this.crowd(f.lot, 14 + st.rep / 3 + f.prize / 120, f.ticket, 2.2)} pessoas.</div>
        ${sec ? '' : '<div class="muted small">⚠️ Contrate um segurança neste campo para organizar campeonatos.</div>'}
        <button class="btn primary wide" data-act="tornew" ${sec ? '' : 'disabled'}>Criar campeonato</button>`
        : '<div class="muted small">Melhore um campo para o nível 2 (Campo de Bairro) para organizar campeonatos.</div>';
    }
    const hist = (st.tournaments || []).filter((t) => t.status === 'fim').slice(-3).reverse().map((t) => `<div class="fr"><span>🏆 ${t.name}</span><span>${t.entrants[t.champion].name}</span></div>`).join('');
    const pend = st.bookings.find((b) => b.kind === 'evento' && b.status !== 'done');
    const evs = Object.entries(SPECIAL_EVENTS).map(([k, ev]) => `<div class="evcard"><div class="row between"><b>${ev.icon} ${ev.name}</b><span class="muted small">${ev.hours}h · ${ev.ticket ? 'ingresso ' + fmtMoney(ev.ticket) : 'grátis'}</span></div>
      <div class="muted small">${ev.desc}</div><button class="btn small ${pend ? 'ghost' : 'primary'}" data-act="evnew" data-k="${k}" ${pend || !LOTS.some((l) => st.lots[l.id].opened) ? 'disabled' : ''}>Organizar amanhã — ${fmtMoney(ev.cost)}</button></div>`).join('');
    const noLic = !this.game.cityhall.has('eventos') ? `<div class="status off">🎪 Para organizar campeonatos e eventos você precisa do <b>Alvará de eventos</b>. <button class="btn small" data-act="lic" data-k="eventos">Pedir à prefeitura</button></div>` : '';
    return `<div class="ph"><div class="kicker">Campeonatos e eventos</div><h2>Eventos</h2></div>${noLic}
      <div class="sec" style="border:0;margin-top:0;padding-top:0"><h3>Campeonato</h3>${torHtml}${hist ? `<div class="muted small" style="margin-top:8px">Últimos campeões</div>${hist}` : ''}</div>
      <div class="sec"><h3>Eventos especiais</h3>${pend ? `<div class="status live">📅 ${SPECIAL_EVENTS[pend.event].icon} ${pend.name}: ${WEEKDAYS[(pend.day - 1) % 7]} às ${pad2(pend.hour)}h · ~${pend.fanCount} pessoas</div>` : ''}${evs}</div>`;
  }
  onAction(act, a) {
    const f = this.form;
    if (act === 'evlot') f.lot = a.dataset.id;
    else if (act === 'evf') {
      const k = a.dataset.k, v = +a.dataset.v;
      if (k === 'teams') f.teams = f.teams === 4 ? 8 : 4;
      else f[k] = clamp(f[k] + v, k === 'prize' ? 250 : 0, k === 'prize' ? 50000 : k === 'fee' ? 2000 : 200);
    } else if (act === 'tornew') this.createTournament();
    else if (act === 'evnew') this.createEvent(a.dataset.k, f.lot);
    else if (act === 'evme') f.myTeam = a.checked;
    else if (act === 'evwatch') { this.game.ui.close(); this.game.select(a.dataset.id, true); return false; }
    else return false;
    return true;
  }
}
