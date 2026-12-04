// Clube completo: Copa Estadual (mata-mata), técnico contratável, lesões, mascote nos jogos em casa e editor de escudo
import * as THREE from 'three';
import { LOTS, LOT_BY_ID, BIG_TEAMS, SIDEWALK_N } from '../../config.js';
import { rand, randInt, pick, clamp, fmtMoney } from '../../utils.js';
import { box, cyl, mk, mat, canvasTex } from '../../world/Builders.js';
import { lotLayout } from '../../world/TerrainSystem.js';
import { person, walk, news } from './util.js';
import { SHAPES, SYMBOLS, SYMBOL_ICON, PATTERNS, BORDERS, crestOf, crestDataURL, initials } from './Crest.js';
import { CLUB_COLORS } from '../../config.js';

const FASES = ['Oitavas de final', 'Quartas de final', 'Semifinal', 'Final'];
const TECNICOS = ['Professor Tite-zinho', 'Seu Valdir', 'Mister Jorge', 'Abel da Vila', 'Professor Muricy', 'Dona Cida Técnica', 'Felipão do Bairro', 'Renatinho Gaúcho'];
const OPP_A = ['Atlético', 'Esporte Clube', 'União', 'Operário', 'Ferroviário', 'Independente', 'Juventude', 'Estrela'];
const OPP_B = ['da Serra', 'do Vale', 'Paulistano', 'do Interior', 'da Capital', 'do Porto', 'Mineiro', 'Real'];

export class Clube {
  constructor(game) {
    this.game = game; this.key = 'club';
    this.mascot = null;
    game.on('day', (d) => this.onDay(d));
    game.on('hour', (h) => this.onHour(h));
    game.on('specialEnd', (b) => this.onEnd(b));
    game.on('bookingStart', (b) => { this.onStart(b); if (b.kind !== 'clube' && this.myTeamIndex(b) >= 0 && !b.noMatch) setTimeout(() => this.markTeam(b), 1200); });
    game.on('bookingEnd', (b) => { if (this.marks?.b === b) this.unmark(); });
  }
  get team() { return this.game.state.team; }
  get st() { const v = this.game.state.vivo; return (v.clube ||= { copa: null, coach: null, titles: 0, injuries: [] }); }
  // ---------- técnico ----------
  coachMult() { const c = this.st.coach; return c ? 1 + c.nivel * 0.12 : 1; }
  strengthBonus() {
    const S = this.st, t = this.team;
    const coach = S.coach ? S.coach.nivel : 0;
    const tac = { equilibrado: 1, ofensivo: 2, defensivo: 1, contra: 1.5 }[S.tactic || 'equilibrado'];
    const tr = S.treino === 'tatico' ? 2 : 0;
    const xi = t ? this.lineup(t.players.filter((p) => !p.injured)) : [];
    const mood = xi.length ? xi.reduce((a, p) => a + (p.moral ?? 70), 0) / xi.length : 70;
    return Math.round((coach + tac + tr + (mood - 70) / 8) * 10) / 10;
  }
  // ---------- escalação, moral e treino ----------
  lineup(fit) {
    const ids = this.st.lineup || [];
    const chosen = ids.map((id) => fit.find((p) => p.id === id)).filter(Boolean);
    const rest = fit.filter((p) => !chosen.includes(p)).sort((a, b) => b.ovr - a.ovr);
    return [...chosen, ...rest].slice(0, 8);
  }
  isStarter(p) { const t = this.team; return !!t && this.lineup(t.players.filter((x) => !x.injured)).includes(p); }
  moodIcon(p) { const m = p.moral ?? 70; return m >= 85 ? '😄 moral alta' : m >= 65 ? '🙂 moral boa' : m >= 45 ? '😐 moral baixa' : '😞 desmotivado'; }
  moodAfter(won, lost) {
    const t = this.team; if (!t) return;
    const xi = this.lineup(t.players.filter((p) => !p.injured));
    for (const p of t.players) { const st = xi.includes(p); p.moral = clamp((p.moral ?? 70) + (st ? (won ? 8 : lost ? -6 : 1) : -2) + (this.st.captain === p.id && won ? 2 : 0), 10, 100); }
  }
  onTrain() {
    const t = this.team, S = this.st; if (!t) return;
    if (S.treino === 'tecnico') for (const p of t.players.filter((x) => x.ovr < x.pot).sort(() => Math.random() - 0.5).slice(0, 3)) p.ovr = Math.min(p.pot, p.ovr + 1);
    if (S.treino === 'descanso') for (const p of t.players) p.moral = clamp((p.moral ?? 70) + 10, 10, 100);
    // reserva por muito tempo desanima
    const xi = this.lineup(t.players.filter((p) => !p.injured));
    for (const p of t.players) if (!xi.includes(p)) p.moral = clamp((p.moral ?? 70) - 3, 10, 100);
  }
  candidates() {
    const day = this.game.time.day, S = this.st;
    if (!S.cands || S.candsDay !== Math.floor(day / 7)) {
      S.candsDay = Math.floor(day / 7);
      S.cands = [1, 3, 5].map((n) => ({ name: pick(TECNICOS), nivel: clamp(n + randInt(-1, 0), 1, 5), wage: 0 })).map((c) => ({ ...c, wage: 40 + c.nivel * c.nivel * 30 }));
    }
    return S.cands;
  }
  // ---------- copa ----------
  startCopa() {
    const t = this.team;
    const base = [0, 82, 66, 54, 44][t.division] || 44;
    const rounds = FASES.map((f, i) => {
      const big = i >= 2 && Math.random() < 0.5 && t.division <= 2;
      const b = big ? pick(BIG_TEAMS) : null;
      return { fase: f, opp: b ? b.name : `${pick(OPP_A)} ${pick(OPP_B)}`, colors: b ? b.colors : [pick(['#c0392b', '#2f7de1', '#111111', '#27ae60', '#8e44ad']), '#ffffff'], str: clamp(base + i * 4 + randInt(-6, 6), 30, 92), home: i % 2 === 0, day: this.game.time.day + 3 + i * 5 };
    });
    this.st.copa = { season: t.season, round: 0, alive: true, rounds, name: `Copa Estadual ${t.season}` };
    news(this.game, `🏆 Sorteio da ${this.st.copa.name}`, `O ${this.game.state.club.name} estreia nas oitavas contra o ${rounds[0].opp}${rounds[0].home ? ', em casa' : ', fora'}.`);
  }
  onDay(day) {
    const t = this.team;
    if (!t) return;
    // núcleos de base: mensalidade todo dia e, toda semana, chance de revelar um talento
    for (const [city, n] of Object.entries(this.nucleos())) {
      this.game.economy.earn(60, 'escola');
      if ((day - 1) % 7 === 0 && Math.random() < 0.25) this.game.club.revealTalent(`o núcleo de base de ${({ palmeiras: 'Palmeiras', litoral: 'Litoral', serra: 'Serra Azul' })[city] || city}`);
    }
    const S = this.st;
    if (!S.copa || (S.copa.season !== t.season && !S.copa.alive) || (S.copa.season !== t.season && S.copa.round >= 4)) this.startCopa();
    // técnico recebe por dia
    if (S.coach) this.game.economy.charge(S.coach.wage, 'team');
    // lesões curam (mais rápido com CT bom)
    const ct = t.ct || 0;
    for (const p of t.players) if (p.injured && day >= p.injured) { delete p.injured; this.game.ui.toast(`🩹 ${p.name} voltou de lesão`, 'info'); }
    // reserva o jogo em casa da copa (2 dias antes)
    const C = S.copa;
    if (C?.alive && C.round < 4) {
      const r = C.rounds[C.round];
      const lot = this.game.club.homeLot();
      if (r.home && !r.booking && lot && r.day <= day + 2) {
        const hour = this.game.club.matchHour();
        const crowd = this.game.events.crowd(lot, 25 + this.game.state.rep / 3 + C.round * 15 + (r.fase === 'Final' ? 40 : 0), t.ticket, 1.4);
        const b = this.game.events.reserve(lot, r.day, hour, 1, {
          type: 'grande', kind: 'liga', name: `${this.game.state.club.name} x ${r.opp}`, colors: [this.game.state.club.colors[0], r.colors[0]],
          teamSkill: [(this.game.club.strength()) / 100, r.str / 100], ticket: t.ticket, fanCount: crowd, bus: true, copa: true,
        });
        if (b) r.booking = b.id;
      }
    }
  }
  onHour(h) {
    const t = this.team, C = this.st.copa;
    if (!t || !C?.alive || C.round >= 4) return;
    const r = C.rounds[C.round];
    // jogo fora de casa: simulado no horário
    if (!r.home && this.game.time.day === r.day && h === this.game.club.matchHour() + 1) this.result(this.game.club.simulate(this.game.club.strength(), r.str), null);
    if (r.home && !r.booking && this.game.time.day > r.day) this.result(this.game.club.simulate(this.game.club.strength(), r.str), null);
  }
  onEnd(b) {
    if (!b.copa) return;
    let score = [...b.score];
    if (!b.spawned && score[0] + score[1] === 0) score = this.game.club.simulate(this.game.club.strength(), this.st.copa.rounds[this.st.copa.round].str);
    this.result(score, b);
    // jogo do clube pode machucar alguém
    this.maybeInjury();
  }
  maybeInjury() {
    const t = this.team;
    if (!t || Math.random() > (this.st.treino === 'fisico' ? 0.08 : 0.18)) return;
    const p = pick(t.players.filter((x) => !x.injured));
    if (!p) return;
    const days = Math.max(2, randInt(4, 12) - (t.ct || 0) * 2);
    p.injured = this.game.time.day + days;
    this.game.ui.toast(`🤕 ${p.name} se machucou e fica ${days} dias fora${t.ct ? ' (o CT ajuda na recuperação)' : ''}`, 'warn');
  }
  result(score, b) {
    const C = this.st.copa, r = C.rounds[C.round], G = this.game, club = G.state.club.name;
    let [a, c] = score;
    let pen = '';
    if (a === c) { const win = Math.random() < 0.5 + (G.club.strength() - r.str) / 100; pen = win ? ' (nos pênaltis)' : ' (perdeu nos pênaltis)'; if (win) a += 0.1; else c += 0.1; }
    const won = a > c;
    r.score = score; r.won = won;
    this.moodAfter(won, !won);
    G.ui.toast(`🏆 ${r.fase}: ${club} ${score[0]} x ${score[1]} ${r.opp}${pen}`, won ? 'good' : 'warn');
    if (!won) { C.alive = false; news(G, `🏆 ${club} é eliminado da copa (${r.fase.toLowerCase()})`, `Derrota para o ${r.opp} por ${score[0]} x ${score[1]}${pen}.`); return; }
    C.round++;
    G.economy.earn([3000, 6000, 12000, 25000][C.round - 1] * (G.state.team.division <= 2 ? 2 : 1), 'prize');
    if (C.round >= 4) {
      this.st.titles++;
      G.state.stats.titles = (G.state.stats.titles || 0) + 1;
      G.state.rep = clamp(G.state.rep + 5, 0, 100);
      G.city && (G.city.trophyKey = '');
      G.press?.publish({ title: `🏆 ${club} é campeão da ${C.name}!`, text: `Vitória sobre o ${r.opp} por ${score[0]} x ${score[1]}${pen}. A taça vai para a vitrine do clube.`, quote: '"Esse título é do bairro inteiro!" — capitão' });
      G.ui.showModal({ icon: '🏆', title: `Campeão da ${C.name}!`, text: `O ${club} venceu o ${r.opp} na final${pen}. Prêmio de ${fmtMoney(25000 * (G.state.team.division <= 2 ? 2 : 1))}, +5 de reputação e a taça na vitrine.`, options: [{ label: 'É campeão! 🎉' }] });
    } else news(G, `🏆 ${club} avança na ${C.name}`, `${score[0]} x ${score[1]} no ${r.opp}${pen}. Próxima fase: ${C.rounds[C.round].fase} contra o ${C.rounds[C.round].opp}.`);
  }
  // ---------- mascote nos jogos em casa ----------
  onStart(b) {
    if (b.kind !== 'liga') return;
    const G = this.game, def = LOT_BY_ID[b.lot], L = lotLayout(def);
    if (this.mascot) { this.mascot.c.dispose(); this.mascot = null; }
    const [c1, c2] = G.state.club.colors;
    const c = person(G, { shirt: c1, shorts: c2, pants: null, regata: false, saia: false, chinelo: null, scale: 1.25, hair: c2, helmet: c2 }, def.cx + 3, def.cz + L.hf + 0.9);
    c.body.add(box(0.5, 0.5, 0.5, c1, 0, 1.25, 0)); // cabeção de mascote
    c.body.add(box(0.52, 0.12, 0.52, c2, 0, 1.12, 0));
    this.mascot = { c, b, def, L, t: 0, path: [] };
  }
  update(dt) {
    if (this.marks) { const t = performance.now() / 1000; for (const k of this.marks.marks) k.sp.position.y = 2.05 + Math.abs(Math.sin(t * 3 + k.ph)) * 0.18; if (this.marks.b.status === 'done') this.unmark(); }
    const M = this.mascot, G = this.game;
    if (!M) return;
    if (M.b.status === 'done') { M.c.dispose(); this.mascot = null; return; }
    const sp = G.time.speed, ws = dt * sp;
    if (walk(M, ws, 1.6)) {
      M.c.stop(ws);
      M.t -= ws;
      M.c.pose = Math.sin(performance.now() / 180) > 0 ? 'cheer' : 'clap';
      if (M.t <= 0) { M.t = rand(3, 6); M.path = [{ x: M.def.cx + rand(-M.L.hl + 1, M.L.hl - 1), z: M.def.cz + M.L.hf + rand(0.6, 1.1) }]; M.c.pose = 'idle'; }
    }
    M.c.root.position.y = 0.02;
    M.c.update(sp ? dt : 0);
  }
  // ---------- craques das peladas viram jogadores do clube ----------
  starGoals(st) { const p = this.game.state.art?.p?.[`${st.name}|${st.group}`]; return Math.max(st.goals || 0, p?.t || 0); }
  varzeaFee(st) { return Math.round(2500 + this.starGoals(st) * 450); }
  signVarzea(i) {
    const G = this.game, t = this.team, st = G.state.stars?.[i];
    if (!t || !st) return;
    if (t.players.length >= 16) { G.ui.toast('Elenco cheio (16)', 'warn'); return; }
    if (!G.economy.spend(this.varzeaFee(st), 'signing')) return;
    const gols = this.starGoals(st);
    const ovr = clamp(Math.round(42 + gols * 1.1 + rand(-3, 5)), 40, 78);
    t.players.push({ id: G.state.nextId++, name: `${st.name} ${st.nick}`, pos: pick(['ATA', 'ATA', 'MEI']), age: randInt(19, 29), ovr, pot: clamp(ovr + randInt(2, 12), ovr, 90), wage: Math.round(10 + ovr * 1.2), varzea: true, moral: 90 });
    G.state.stars.splice(i, 1);
    G.ui.toast(`🏅 ${st.name} "${st.nick}", craque do ${st.group}, assinou com o ${G.state.club.name}!`, 'good');
    news(G, `🏅 Craque da pelada vira profissional`, `${st.name} "${st.nick}", artilheiro do ${st.group} com ${gols} gols, agora joga no ${G.state.club.name}. A pelada perdeu seu craque.`);
    G.emit('teamChanged');
  }
  // ---------- núcleos de base (CT nas outras cidades) ----------
  nucleos() { const v = this.game.state.vivo; return (v.nucleos ||= {}); }
  buildNucleo() {
    const G = this.game, city = G.state.city;
    if (this.nucleos()[city] || !G.economy.spend(15000, 'build')) return;
    this.nucleos()[city] = { since: G.time.day };
    G.ui.toast('🏫 Núcleo de base construído! A molecada desta cidade agora treina com o clube.', 'good');
    G.emit('teamChanged');
  }

  // ---------- uniforme do clube (fixo em todos os jogos) ----------
  kit() {
    const c = this.game.state.club;
    return { shirt: c.colors[0], shirt2: c.colors[1], pattern: 'liso', shorts: c.colors[1], socks: c.colors[0], ...(c.kit || {}) };
  }
  kitPreview(k, size = 96) {
    const cv = document.createElement('canvas'); cv.width = size; cv.height = size * 1.15; const x = cv.getContext('2d'), s = size;
    const shirt = () => { x.beginPath(); x.moveTo(s * 0.3, s * 0.08); x.lineTo(s * 0.7, s * 0.08); x.lineTo(s * 0.95, s * 0.25); x.lineTo(s * 0.84, s * 0.4); x.lineTo(s * 0.74, s * 0.33); x.lineTo(s * 0.74, s * 0.72); x.lineTo(s * 0.26, s * 0.72); x.lineTo(s * 0.26, s * 0.33); x.lineTo(s * 0.16, s * 0.4); x.lineTo(s * 0.05, s * 0.25); x.closePath(); };
    shirt(); x.fillStyle = k.shirt; x.fill();
    x.save(); shirt(); x.clip(); x.fillStyle = k.shirt2;
    if (k.pattern === 'listrado') for (let i = 0; i < 6; i++) x.fillRect(s * (0.2 + i * 0.12), 0, s * 0.06, s);
    else if (k.pattern === 'horizontal') for (let i = 0; i < 6; i++) x.fillRect(0, s * (0.1 + i * 0.11), s, s * 0.055);
    else if (k.pattern === 'metade') x.fillRect(s / 2, 0, s / 2, s);
    else if (k.pattern === 'faixa') { x.beginPath(); x.moveTo(s * 0.2, s * 0.08); x.lineTo(s * 0.36, s * 0.08); x.lineTo(s * 0.8, s * 0.72); x.lineTo(s * 0.64, s * 0.72); x.fill(); }
    x.restore(); shirt(); x.lineWidth = 2; x.strokeStyle = 'rgba(0,0,0,.35)'; x.stroke();
    x.fillStyle = k.shorts; x.fillRect(s * 0.28, s * 0.74, s * 0.44, s * 0.2);
    x.fillStyle = k.socks; x.fillRect(s * 0.3, s * 0.96, s * 0.12, s * 0.16); x.fillRect(s * 0.58, s * 0.96, s * 0.12, s * 0.16);
    return cv.toDataURL();
  }
  kitHtml() {
    const k = this.kit(), C = ['#ffffff', '#111111', '#c0392b', '#e64b3c', '#2f6fb5', '#0d3b66', '#2f7a4b', '#27ae60', '#f4d03f', '#f39c12', '#8e44ad', '#7f1d1d', '#1abc9c', '#e84393', '#7f8c8d'];
    const sw = (f) => C.map((c) => `<button class="sw ${k[f] === c ? 'on' : ''}" style="background:${c}" data-act="kitset" data-f="${f}" data-v="${c}"></button>`).join('');
    const pats = [['liso', 'Lisa'], ['listrado', 'Listras verticais'], ['horizontal', 'Listras horizontais'], ['faixa', 'Faixa'], ['metade', 'Meio a meio']].map(([p, l]) => `<button class="seg ${k.pattern === p ? 'on' : ''}" data-act="kitset" data-f="pattern" data-v="${p}">${l}</button>`).join('');
    return `<div class="sec"><h3>👕 Uniforme do clube</h3>
      <div class="row gap"><img src="${this.kitPreview(k)}" width="80" alt="Uniforme"><div class="muted small">O time usa este uniforme em todos os jogos, no CT e na escolinha.<br><button class="btn small ghost" data-act="kitreset">Usar as cores do clube</button></div></div>
      <div class="muted small">Desenho</div><div class="segs">${pats}</div>
      <div class="muted small">Camisa</div><div class="sws">${sw('shirt')}</div>
      <div class="muted small">Detalhe (listras, faixa)</div><div class="sws">${sw('shirt2')}</div>
      <div class="muted small">Calção</div><div class="sws">${sw('shorts')}</div>
      <div class="muted small">Meião</div><div class="sws">${sw('socks')}</div></div>`;
  }
  // ---------- jogos do meu time: setinha em cima dos jogadores, círculo nas cores do clube e aviso para assistir ----------
  myTeamIndex(b) {
    const club = this.game.state.club.name;
    // jogos do clube em casa (liga e copa) e escolinha: o seu time é sempre o primeiro
    if (b.kind === 'clube' || b.kind === 'liga') return 0;
    if (!b.name || !b.name.includes(' x ')) return -1;
    // campeonatos: pelo nome (atual ou o da tabela da temporada) ou pela cor do clube
    const names = b.name.split(' x ').map((x) => x.trim());
    const tableName = this.game.state.team?.table?.find((x) => x.me)?.name;
    let i = names.indexOf(club); if (i < 0 && tableName) i = names.indexOf(tableName);
    if (i < 0 && b.colors && b.tor) { const k = b.colors.indexOf(this.game.state.club.colors[0]); if (k >= 0) i = k; }
    return i;
  }
  markTeam(b) {
    const G = this.game, idx = this.myTeamIndex(b);
    if (idx < 0) return;
    const grp = G.customers.groups.get(b.id);
    if (!grp) { setTimeout(() => this.markTeam(b), 800); return; }
    const [c1, c2] = G.state.club.colors;
    const tex = canvasTex(64, 64, (x, w, h) => { x.fillStyle = c1; x.strokeStyle = '#ffffff'; x.lineWidth = 6; x.beginPath(); x.moveTo(8, 10); x.lineTo(56, 10); x.lineTo(32, 54); x.closePath(); x.stroke(); x.fill(); });
    const mat = new THREE.SpriteMaterial({ map: tex, depthTest: false, transparent: true });
    const ring = new THREE.MeshBasicMaterial({ color: c1, transparent: true, opacity: 0.55, depthWrite: false });
    const marks = [];
    for (const m of grp.members) {
      if (m.coach || m.team !== idx) continue;
      const sp = new THREE.Sprite(mat); sp.scale.set(0.42, 0.42, 1); sp.position.y = 2.05; sp.renderOrder = 6; m.c.root.add(sp);
      const r = mk(new THREE.RingGeometry(0.28, 0.4, 20), ring, false, false); r.rotation.x = -Math.PI / 2; r.position.y = 0.03; m.c.root.add(r);
      marks.push({ sp, r, ph: Math.random() * 6 });
    }
    this.marks = { b, marks, tex, mat, ring };
    const def = LOT_BY_ID[b.lot];
    G.ui.toast(`⚽ O ${G.state.club.name} está em campo no ${def.name}! Toque para assistir`, 'good', () => G.select(def.id, true));
  }
  unmark() {
    const M = this.marks; if (!M) return;
    for (const k of M.marks) { k.sp.removeFromParent(); k.r.removeFromParent(); k.r.geometry.dispose(); }
    M.tex.dispose(); M.mat.dispose(); M.ring.dispose(); this.marks = null;
  }

  // ---------- painel do time ----------
  teamHtml() {
    const t = this.team, S = this.st, G = this.game;
    if (!t) return '';
    const C = S.copa;
    const copa = C ? `<div class="mhead">🏆 ${C.name}</div>${C.rounds.map((r, i) => `<div class="fr"><span>${r.fase} · ${r.home ? '🏟️ casa' : '🚌 fora'} x <b>${r.opp}</b></span><b>${r.score ? `${r.score[0]} x ${r.score[1]} ${r.won ? '✅' : '❌'}` : i === C.round && C.alive ? `dia ${r.day}` : '—'}</b></div>`).join('')}${!C.alive ? '<div class="muted small">Eliminado. Nova copa na próxima temporada.</div>' : ''}` : '';
    const coach = S.coach ? `<div class="fr"><span>📋 <b>${S.coach.name}</b> ${'⭐'.repeat(S.coach.nivel)}</span><span>${fmtMoney(S.coach.wage)}/dia <button class="btn small ghost" data-act="coachfire">Demitir</button></span></div>`
      : this.candidates().map((c, i) => `<div class="fr"><span>📋 ${c.name} ${'⭐'.repeat(c.nivel)}</span><button class="btn small" data-act="coachhire" data-i="${i}">${fmtMoney(c.wage)}/dia</button></div>`).join('');
    const inj = t.players.filter((p) => p.injured);
    return `<div class="sec"><h3>🛡️ Escudo do clube</h3>
      <div class="row gap"><img src="${crestDataURL(G.state.club, 96)}" width="72" height="72" alt="Escudo"><div><b>${G.state.club.name}</b><div class="muted small">O mesmo escudo aparece no painel, na carteirinha de sócio, no CT, no ônibus e nos monumentos.</div>
      <button class="btn small primary" data-act="crestedit">✏️ Personalizar escudo</button></div></div></div>
      ${this.kitHtml()}
      <div class="sec"><h3>⚽ Gerenciar o time</h3>
        <div class="muted small">Tática</div><div class="segs">${[['equilibrado', '⚖️ Equilibrado'], ['ofensivo', '⚔️ Ofensivo'], ['defensivo', '🛡️ Retranca'], ['contra', '⚡ Contra-ataque']].map(([k, l]) => `<button class="seg ${(S.tactic || 'equilibrado') === k ? 'on' : ''}" data-act="ttac" data-k="${k}">${l}</button>`).join('')}</div>
        <div class="muted small">Treino da semana</div><div class="segs">${[['tecnico', '🎯 Técnico'], ['fisico', '💪 Físico'], ['tatico', '📐 Tático'], ['descanso', '😴 Descanso']].map(([k, l]) => `<button class="seg ${(S.treino || 'tecnico') === k ? 'on' : ''}" data-act="ttreino" data-k="${k}">${l}</button>`).join('')}</div>
        <div class="muted small">Técnico: jogadores evoluem. Físico: menos lesões. Tático: mais força nos jogos. Descanso: moral sobe.</div>
        <div class="muted small" style="margin-top:6px">Capitão</div><div class="segs">${this.lineup(t.players.filter((p) => !p.injured)).map((p) => `<button class="seg ${S.captain === p.id ? 'on' : ''}" data-act="tcap" data-id="${p.id}">${p.name.split(' ')[0]}</button>`).join('')}</div>
        <div class="fr"><span>Bônus de força (técnico, tática, treino e moral)</span><b>+${this.strengthBonus()}</b></div>
        <div class="muted small">Escale os titulares no elenco (⭐). Quem fica muito no banco perde moral; vitória anima o time.</div></div>
      ${(G.state.stars || []).length ? `<div class="sec"><h3>🏅 Craques das peladas</h3><div class="${G.state.stars.length > 4 ? 'scrollbox' : ''}">${G.state.stars.map((st, i) => [st, i]).sort((a, b) => this.starGoals(b[0]) - this.starGoals(a[0])).map(([st, i]) => `<div class="fr"><span>⭐ <b>${st.name} "${st.nick}"</b> <span class="pill gray">${st.group}</span> ${this.starGoals(st)} gols</span><button class="btn small" data-act="tvarzea" data-i="${i}" ${t.players.length >= 16 ? 'disabled' : ''}>Contratar ${fmtMoney(this.varzeaFee(st))}</button></div>`).join('')}</div><div class="muted small">O craque deixa a pelada e vira jogador do clube (o grupo dele perde o artilheiro).</div></div>` : ''}
      <div class="sec"><h3>📋 Técnico</h3>${coach}<div class="muted small">Técnico melhor faz o elenco evoluir mais rápido e dá força nos jogos.</div></div>
      ${inj.length ? `<div class="sec"><h3>🤕 Departamento médico</h3>${inj.map((p) => `<div class="fr"><span>${p.name}</span><b>volta no dia ${p.injured}</b></div>`).join('')}<div class="muted small">CT melhor = recuperação mais rápida.</div></div>` : ''}`;
  }
  // ---------- editor do escudo (abre pelo lápis) ----------
  crestEditorHtml() {
    const G = this.game, club = G.state.club, cr = crestOf(G.state);
    const segs = (field, map, cur, label = (k, v) => v) => Object.entries(map).map(([k, v]) => `<button class="seg ${String(cur) === String(k) ? 'on' : ''}" data-act="crset" data-f="${field}" data-v="${k}">${label(k, v)}</button>`).join('');
    const sw = (i) => CLUB_COLORS.map((c) => `<button class="sw ${club.colors[i] === c ? 'on' : ''}" style="background:${c}" data-act="clubcolor" data-i="${i}" data-c="${c}"></button>`).join('');
    const syms = SYMBOLS.map((k) => `<button class="seg ${cr.symbol === k ? 'on' : ''}" data-act="crset" data-f="symbol" data-v="${k}" title="${k}" style="font-size:18px">${SYMBOL_ICON[k]}</button>`).join('');
    const borders = Object.keys(BORDERS).map((k) => `<button class="seg ${cr.border === k ? 'on' : ''}" data-act="crset" data-f="border" data-v="${k}">${{ ouro: '🟨 Ouro', prata: '⬜ Prata', branco: '◻️ Branco', preto: '⬛ Preto', cor: '🎨 Cor 2' }[k]}</button>`).join('');
    const stars = [0, 1, 2, 3, 4, 5].map((n) => `<button class="seg ${cr.stars === n ? 'on' : ''}" data-act="crset" data-f="stars" data-v="${n}">${n ? '⭐'.repeat(n) : 'Nenhuma'}</button>`).join('');
    return `<div class="ph"><div class="kicker">${club.name}</div><h2>✏️ Personalizar escudo</h2></div>
      <div style="display:flex;justify-content:center;margin:6px 0 10px"><img src="${crestDataURL(club, 192)}" width="150" height="150" alt="Prévia do escudo"></div>
      <div class="row gap" style="justify-content:center"><button class="btn small" data-act="crrandom">🎲 Sortear</button><button class="btn small ghost" data-act="crreset">↺ Padrão</button><button class="btn small primary" data-act="crdone">✔ Pronto</button></div>
      <div class="sec"><h3>Formato</h3><div class="segs">${segs('shape', SHAPES, cr.shape)}</div></div>
      <div class="sec"><h3>Fundo</h3><div class="segs">${segs('pattern', PATTERNS, cr.pattern)}</div></div>
      <div class="sec"><h3>Cores</h3><div class="muted small">Principal</div><div class="sws">${sw(0)}</div><div class="muted small">Secundária</div><div class="sws">${sw(1)}</div></div>
      <div class="sec"><h3>Símbolo</h3><div class="segs">${syms}</div></div>
      <div class="sec"><h3>Letras</h3><div class="row gap"><input id="crest-ini" maxlength="3" value="${cr.ini}" style="width:80px;text-transform:uppercase">
        <button class="seg ${cr.showIni !== false ? 'on' : ''}" data-act="crset" data-f="showIni" data-v="${cr.showIni === false}">${cr.showIni !== false ? 'Mostrando' : 'Escondidas'}</button></div>
        <div class="muted small">Até 3 letras. Deixe vazio para usar as iniciais do nome.</div></div>
      <div class="sec"><h3>Borda</h3><div class="segs">${borders}</div></div>
      <div class="sec"><h3>Estrelas em cima</h3><div class="segs">${stars}</div><div class="muted small">Tradição: uma estrela para cada grande título.</div></div>
      <div class="sec"><h3>Faixa com o ano</h3><div class="row gap"><button class="seg ${cr.ribbon ? 'on' : ''}" data-act="crset" data-f="ribbon" data-v="${!cr.ribbon}">${cr.ribbon ? 'Com faixa' : 'Sem faixa'}</button>
        <div class="stepper sm"><button data-act="cryear" data-v="-1">−</button><b>${cr.year}</b><button data-act="cryear" data-v="1">+</button></div></div></div>`;
  }
  setCrest(f, v) {
    const club = this.game.state.club;
    club.crest = { ...(club.crest || {}), [f]: v };
    this.game.emit('teamChanged');
  }
  onAction(act, a) {
    const S = this.st, club = this.game.state.club, ui = this.game.ui;
    if (act === 'crestedit') { this.backTo = ui.panel?.kind || 'team'; ui.open('crest'); return true; }
    if (act === 'crdone') { ui.open(this.backTo || 'team'); return true; }
    if (act === 'crset') {
      const f = a.dataset.f, raw = a.dataset.v;
      const v = f === 'stars' ? +raw : (raw === 'true' ? true : raw === 'false' ? false : raw);
      this.setCrest(f, v); ui.render(); return true;
    }
    if (act === 'cryear') { this.setCrest('year', clamp(crestOf(this.game.state).year + +a.dataset.v, 1900, 2100)); ui.render(); return true; }
    if (act === 'crreset') { club.crest = {}; this.game.emit('teamChanged'); ui.render(); return true; }
    if (act === 'crrandom') {
      club.crest = { shape: pick(Object.keys(SHAPES)), pattern: pick(Object.keys(PATTERNS)), symbol: pick(SYMBOLS.filter((x) => x !== 'nenhum')), border: pick(Object.keys(BORDERS)), stars: pick([0, 0, 1, 2, 3]), ribbon: Math.random() < 0.4, year: (club.crest || {}).year || 2024, ini: (club.crest || {}).ini };
      this.game.emit('teamChanged'); ui.render(); return true;
    }
    if (act === 'coachhire') { const c = this.candidates()[+a.dataset.i]; if (c) { S.coach = { ...c }; this.game.ui.toast(`📋 ${c.name} é o novo técnico do ${club.name}!`, 'good'); news(this.game, `📋 ${c.name} assume o ${club.name}`, 'Novo técnico promete treino puxado no CT.'); } return true; }
    if (act === 'coachfire') { S.coach = null; return true; }
    if (act === 'kitset') { club.kit = { ...this.kit(), [a.dataset.f]: a.dataset.v }; this.game.emit('teamChanged'); return true; }
    if (act === 'kitreset') { delete club.kit; this.game.emit('teamChanged'); return true; }
    if (act === 'ttac') { S.tactic = a.dataset.k; this.game.emit('teamChanged'); return true; }
    if (act === 'ttreino') { S.treino = a.dataset.k; this.game.emit('teamChanged'); return true; }
    if (act === 'tcap') { S.captain = +a.dataset.id; this.game.emit('teamChanged'); return true; }
    if (act === 'tvarzea') { this.signVarzea(+a.dataset.i); return true; }
    if (act === 'nucleo') { this.buildNucleo(); return true; }
    if (act === 'tstart') {
      const t = this.team, id = +a.dataset.id;
      const cur = this.lineup(t.players.filter((p) => !p.injured)).map((p) => p.id);
      S.lineup = cur.includes(id) ? cur.filter((x) => x !== id) : [id, ...cur].slice(0, 8);
      this.game.emit('teamChanged'); return true;
    }
    return false;
  }
}
