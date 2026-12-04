// O bairro vivo: cresce com o seu sucesso, propõe parcerias, tem um rival esperto,
// jornal diário, prêmio de fim de ano e o resumo de quando você esteve fora
import * as THREE from 'three';
import { LOTS, LOT_BY_ID, LEVELS, MIN_PER_SEC, SIDEWALK_S } from '../config.js';
import { rand, randInt, pick, clamp, fmtMoney } from '../utils.js';
import { box, cyl, ico, mk, mat, canvasTex, makeShop, makeCar, makeFlowerBed, NIGHT, labelTex } from '../world/Builders.js';
import { lotLayout, plazaLayout } from '../world/TerrainSystem.js';

const TIERS = [
  { min: 0, text: '' },
  { min: 25, text: 'uma linha de ônibus passou a atender a rua dos campos' },
  { min: 45, text: 'novos comércios abriram perto dos campos' },
  { min: 65, text: 'a prefeitura reformou a praça com parquinho e chafariz' },
  { min: 85, text: 'prédios novos estão subindo no bairro' },
];
const YEAR = 28;

export class CityLife {
  constructor(game) {
    this.game = game;
    this.growth = new THREE.Group();
    game.world.scene.add(this.growth);
    this.builtTier = -1;
    this.anim = [];
    this.trophy = null; this.trophyKey = '';
    game.on('day', (d) => this.onDay(d));
    game.on('hour', (h) => this.onHour(h));
    game.on('bookingEnd', (b) => { if (b.kind !== 'rival') { this.fact('matches', 1); if (b.sat !== undefined) { this.fact('satsum', b.sat); this.fact('satn', 1); } } });
    game.on('specialEnd', (b) => {
      if (b.kind === 'torneio' && b.stage === 'Final') {
        const tor = (game.state.tournaments || []).find((t) => t.id === b.tor);
        if (tor && tor.champion !== null) this.state.cityFacts.champion = { team: tor.entrants[tor.champion].name, cup: tor.name, lot: LOT_BY_ID[b.lot].name };
      }
    });
  }
  get state() { return this.game.state; }
  ensure() {
    const s = this.state;
    s.cityFacts ||= {};
    s.news ||= [];
    s.partners ||= {};
    s.partnerOffers ||= {};
    s.awards ||= [];
    s.year ||= { satsum: 0, satn: 0, revenue: 0, matches: 0 };
  }
  fact(key, v) {
    this.ensure();
    const f = this.state.cityFacts;
    f[key] = (f[key] || 0) + v;
    if (key === 'revenue') this.state.year.revenue += v;
    if (key === 'matches') this.state.year.matches += v;
    if (key === 'satsum') this.state.year.satsum += v;
    if (key === 'satn') this.state.year.satn += v;
  }

  // ---------- 13. O bairro cresce ----------
  score() {
    const s = this.state;
    let sc = s.rep * 0.6;
    for (const l of LOTS) { const ls = s.lots[l.id]; if (ls.opened) sc += 6 + ls.level * 4; }
    sc += (s.houses || []).length * 2;
    return sc;
  }
  tier() { const sc = this.score(); let t = 0; TIERS.forEach((x, i) => { if (sc >= x.min) t = i; }); return t; }
  buildGrowth() {
    const t = this.tier();
    if (t === this.builtTier) return;
    const prev = this.builtTier;
    this.builtTier = t;
    this.growth.clear(); this.anim = [];
    const theme = this.game.cityTheme || 'bairro';
    const s = this.state;
    const rng = Math.random;
    if (prev >= 0 && t > prev && t > (s.cityTier || 0)) {
      this.state.cityFacts.growth = TIERS[t].text;
      this.game.ui.toast(`🏘️ O bairro está crescendo: ${TIERS[t].text}!`, 'good');
    }
    s.cityTier = Math.max(s.cityTier || 0, t);
    if (t >= 1) {
      // ponto de ônibus e ônibus urbano
      const stop = new THREE.Group();
      stop.add(box(2.4, 0.08, 1, '#5d6770', 0, 2.2, 0)); stop.add(box(2.4, 1.6, 0.05, '#a9cfe3', 0, 1.25, -0.45));
      for (const sx of [-1.1, 1.1]) stop.add(box(0.08, 2.2, 0.08, '#5d6770', sx, 1.1, -0.4));
      stop.add(box(2, 0.1, 0.4, '#8a5a32', 0, 0.5, -0.2));
      const sign = mk(new THREE.PlaneGeometry(0.6, 0.6), new THREE.MeshBasicMaterial({ map: labelTex('🚌', { bg: '#2f6fb5', fg: '#fff', w: 64, h: 64, font: '40px system-ui' }) }), false, false);
      sign.position.set(1.4, 2.4, 0); stop.add(sign);
      stop.position.set(36, 0.16, SIDEWALK_S + 0.6); stop.rotation.y = Math.PI; this.growth.add(stop);
      const bus = new THREE.Group();
      bus.add(box(5, 1.5, 1.2, '#f1c40f', 0, 1.0, 0)); bus.add(box(4.2, 0.5, 1.22, '#3b4a5a', -0.2, 1.35, 0));
      for (const sx of [-1.7, 1.7]) for (const sz of [-0.55, 0.55]) { const w = cyl(0.28, 0.28, 0.16, 10, '#222', sx, 0.28, sz); w.rotation.x = Math.PI / 2; bus.add(w); }
      bus.add(box(0.06, 0.3, 1.1, '#fff8c0', 2.52, 0.7, 0));
      bus.position.set(-95, 0.06, 1.6); this.growth.add(bus);
      let wait = 0;
      this.anim.push((dt) => {
        if (wait > 0) { wait -= dt; return; }
        const before = bus.position.x;
        bus.position.x += 5 * dt;
        if (before < 36 && bus.position.x >= 36) wait = 3;
        if (bus.position.x > 100) bus.position.x = -100;
      });
    }
    if (t >= 2 && theme === 'bairro') {
      for (const [x, label, color] of [[-10.5, 'FOOD TRUCK', '#e67e22'], [10.5, 'BANCA', '#2f8f5b']]) {
        const k = makeShop(rng, label, color); k.scale.setScalar(0.6); k.position.set(x, 0, 7.6); k.rotation.y = Math.PI; this.growth.add(k);
      }
    }
    if (t >= 3 && theme === 'bairro') {
      // praça reformada: parquinho, canteiros e chafariz com água
      const pg = new THREE.Group();
      pg.add(box(3, 0.05, 2.4, '#e9c46a', 0, 0.12, 0, false));
      for (const sx of [-0.9, 0.9]) pg.add(box(0.08, 1.6, 0.08, '#e64b3c', sx, 0.9, 0));
      pg.add(box(1.9, 0.08, 0.08, '#e64b3c', 0, 1.7, 0));
      for (const sx of [-0.4, 0.4]) { pg.add(box(0.02, 1.0, 0.02, '#999', sx, 1.2, 0)); pg.add(box(0.35, 0.05, 0.18, '#2f7de1', sx, 0.7, 0)); }
      const slide = box(0.5, 0.06, 1.8, '#27ae60', 1.1, 0.6, 0.6); slide.rotation.x = 0.5; pg.add(slide);
      pg.position.set(5.2, 0, 15); this.growth.add(pg);
      for (const x of [-6.5, 6.5]) { const f = makeFlowerBed(rng, 1.4, 1.0); f.position.set(x, 0.1, 12); this.growth.add(f); }
      const jet = mk(new THREE.ConeGeometry(0.35, 1.6, 10, 1, true), new THREE.MeshBasicMaterial({ color: '#cfe9ff', transparent: true, opacity: 0.6, depthWrite: false }), false, false);
      jet.position.set(0, 1.9, 12); this.growth.add(jet);
      this.anim.push((dt, now) => { jet.scale.set(1, 0.85 + Math.sin(now * 5) * 0.15, 1); });
    }
    if (t >= 4 && theme === 'bairro') {
      const win = canvasTex(64, 128, (x, w, h) => { x.fillStyle = '#d8d2c4'; x.fillRect(0, 0, w, h); for (let yy = 6; yy < h; yy += 14) for (let xx = 6; xx < w; xx += 14) { x.fillStyle = Math.random() < 0.6 ? '#8fb3c7' : '#5f7f92'; x.fillRect(xx, yy, 8, 8); } }, true);
      const emis = canvasTex(64, 128, (x, w, h) => { x.fillStyle = '#000'; x.fillRect(0, 0, w, h); for (let yy = 6; yy < h; yy += 14) for (let xx = 6; xx < w; xx += 14) if (Math.random() < 0.5) { x.fillStyle = '#ffcf73'; x.fillRect(xx, yy, 8, 8); } }, true);
      const bm = new THREE.MeshLambertMaterial({ map: win, emissive: '#ffffff', emissiveMap: emis, emissiveIntensity: 0 });
      this.buildingMat = bm;
      for (let i = 0; i < 7; i++) {
        const h = 8 + (i % 3) * 3, x = -78 + i * 26;
        const b = mk(new THREE.BoxGeometry(5, h, 5), bm); b.position.set(x, h / 2, 29); this.growth.add(b);
        this.growth.add(box(5.3, 0.3, 5.3, '#8a8f94', x, h + 0.15, 29));
      }
    }
  }

  // ---------- Troféus na recepção ----------
  buildTrophies() {
    const s = this.state;
    const aw = (s.awards || []).filter((a) => a.place);
    const n = Math.min(12, aw.length + (s.stats.titles || 0));
    const main = LOTS.filter((l) => s.lots[l.id].opened).sort((a, b) => s.lots[b.id].level - s.lots[a.id].level)[0];
    const key = `${n}:${main?.id}:${main ? s.lots[main.id].level : 0}`;
    if (key === this.trophyKey) return;
    this.trophyKey = key;
    if (this.trophy) this.trophy.removeFromParent();
    this.trophy = null;
    if (!main || !n) return;
    // nos campos fica à esquerda da entrada (o mural fica à direita); no estádio, embutida na fachada
    const P = plazaLayout(main, s.lots[main.id].level).trophy;
    const g = new THREE.Group();
    const wood = '#8a5a32';
    g.add(box(1.9, 0.6, 0.62, wood, 0, 0.3, 0));
    g.add(box(1.9, 0.1, 0.62, wood, 0, 2.05, 0)); // tampo
    for (const sx of [-0.93, 0.93]) g.add(box(0.06, 1.45, 0.62, wood, sx, 1.32, 0));
    g.add(box(1.8, 0.04, 0.5, '#d9c7a8', 0, 1.22, 0)); // prateleira de cima
    g.add(box(1.8, 1.4, 0.04, '#3b2a1c', 0, 1.32, -0.28)); // fundo escuro para as taças aparecerem
    const glass = mk(new THREE.BoxGeometry(1.8, 1.42, 0.02), new THREE.MeshLambertMaterial({ color: '#cfe9ff', transparent: true, opacity: 0.18, depthWrite: false }), false, false);
    glass.position.set(0, 1.32, 0.3); g.add(glass);
    const gold = mat('#f2c230'), silver = mat('#cfd6dc');
    for (let i = 0; i < n; i++) {
      const c = new THREE.Group();
      const m = aw[i]?.place === 2 ? silver : gold;
      c.add(mk(new THREE.CylinderGeometry(0.06, 0.09, 0.08, 8), m)); const cup = mk(new THREE.CylinderGeometry(0.13, 0.05, 0.22, 10), m); cup.position.y = 0.17; c.add(cup);
      for (const hx of [-0.14, 0.14]) { const h = mk(new THREE.TorusGeometry(0.05, 0.015, 5, 8, Math.PI), m); h.position.set(hx, 0.2, 0); h.rotation.z = hx < 0 ? Math.PI / 2 : -Math.PI / 2; c.add(h); }
      c.position.set(-0.7 + (i % 6) * 0.28, i < 6 ? 0.64 : 1.25, 0.02); g.add(c);
    }
    // plaquinha
    const tex = canvasTex(256, 48, (x, w, h) => { x.fillStyle = '#2b1d12'; x.fillRect(0, 0, w, h); x.fillStyle = '#f4d03f'; x.font = 'bold 26px system-ui'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText('🏆 TÍTULOS', w / 2, h / 2 + 1); });
    const plate = mk(new THREE.PlaneGeometry(1.1, 0.2), new THREE.MeshBasicMaterial({ map: tex }), false, false); plate.position.set(0, 0.36, 0.315); g.add(plate);
    // os postes da calçada ficam a cada 13 m (WorldManager): escolhe a posição mais longe da faixa que eles tapam
    const bands = []; for (let x = -94; x < 98; x += 13) bands.push(x - main.cx - 0.9);
    let bx = P.x, best = -1;
    for (let c = P.lo; c <= P.hi + 0.001; c += 0.1) { const d = Math.min(...bands.map((b) => Math.abs(b - c))); if (d > best + 0.05) { best = d; bx = c; } }
    g.position.set(main.cx + bx, P.wall ? 0.2 : 0, main.cz + P.z);
    this.game.world.scene.add(g);
    this.trophy = g;
  }

  // ---------- 14. Parcerias ----------
  offerPartners(h) {
    const s = this.state, G = this.game;
    if (h !== 11 || G.ui.modalOpen) return;
    const opened = LOTS.filter((l) => s.lots[l.id].opened);
    if (!opened.length) return;
    const day = G.time.day;
    const offer = (key, data) => {
      s.partnerOffers[key] = day;
      G.ui.showModal({
        icon: data.icon, title: data.title, text: data.text,
        options: [{ label: 'Fechar parceria', act: () => { s.partners[key] = { since: day }; s.cityFacts.partner = data.news; G.ui.toast(`🤝 Parceria fechada: ${data.short}`, 'good'); if (key === 'escola') for (const l of opened) G.booking.refill(l.id); } }, { label: 'Agora não' }],
      });
    };
    if (!s.partnerOffers.padaria && day >= 4) return offer('padaria', { icon: '🥖', title: 'A padaria quer ser sua parceira', short: 'Padaria Pão Quente', news: 'Padaria da esquina passa a entregar lanche nos campos', text: 'A padaria da esquina quer entregar lanches durante os jogos. Você ganha uma comissão por dia e os clientes ficam mais felizes (+20% nas vendas e +2 de satisfação).' });
    if (!s.partnerOffers.escola && s.rep >= 15) return offer('escola', { icon: '🏫', title: 'A escola quer usar o seu campo', short: 'Escola do bairro', news: 'Escola do bairro leva as aulas de educação física para os campos', text: 'A escola quer dar aulas de educação física no seu campo de segunda a sexta, às 8h e 9h. Paga R$ 50 por aula (menos que o aluguel), mas dá reputação e enche os horários vazios da manhã.' });
    if (!s.partnerOffers.loja && s.rep >= 30) return offer('loja', { icon: '🏪', title: 'Loja de esportes oferece desconto', short: 'Bola de Ouro Esportes', news: 'Loja de esportes fecha parceria com os campos do bairro', text: 'A loja de esportes do bairro oferece 30% de desconto em material: reformas de gramado ficam mais baratas, e eles ainda divulgam o seu campo (+5% de clientes).' });
  }
  partnerDaily() {
    const s = this.state;
    if (s.partners.padaria) this.game.economy.earn(Math.round(40 + s.rep), 'partners');
  }

  // ---------- 15. Rival mais esperto ----------
  rivalMove(day) {
    const s = this.state, G = this.game, r = s.rival;
    if (!r || G.ui.modalOpen || Math.random() > 0.3 || (r.lastMove || 0) > day - 3) return;
    r.lastMove = day;
    const opened = LOTS.filter((l) => s.lots[l.id].opened);
    const roll = Math.random();
    if (roll < 0.4) {
      r.promoUntil = day + 3;
      s.cityFacts.rival = `${r.name} faz promoção e baixa o preço da hora`;
      G.ui.showModal({ icon: '🥊', title: `${r.name} fez promoção!`, text: `O rival baixou o preço por 3 dias e vai puxar clientes. Como você responde?`, options: [
        { label: 'Panfletar o bairro (R$ 300)', act: () => G.invest.launch('panfleto') },
        { label: 'Baixar o meu preço em 10%', act: () => { for (const l of opened) s.lots[l.id].price = Math.max(10, Math.round(s.lots[l.id].price * 0.9 / 5) * 5); G.ui.toast('Preços reduzidos em 10%', 'info'); } },
        { label: 'Ignorar' }] });
    } else if (roll < 0.75 && s.recurring.length) {
      const lost = pick(s.recurring);
      s.recurring = s.recurring.filter((x) => x !== lost);
      s.cityFacts.rival = `${lost.name} troca de campo e vai jogar no ${r.name}`;
      G.ui.showModal({ icon: '😠', title: 'O rival levou um cliente fixo', text: `<b>${lost.name}</b> trocou o seu campo pelo ${r.name}. Para não perder mais ninguém:`, options: [
        { label: 'Aumentar o desconto dos fixos (+10%)', act: () => { for (const l of opened) s.lots[l.id].discount = Math.min(50, s.lots[l.id].discount + 10); } },
        { label: 'Tudo bem' }] });
    } else {
      r.upg = Math.min(4, (r.upg || 0) + 1);
      const what = pick(['um placar eletrônico', 'iluminação nova', 'um bar com mesas', 'Wi-Fi grátis']);
      s.cityFacts.rival = `${r.name} copia os concorrentes e instala ${what}`;
      G.ui.showModal({ icon: '👀', title: 'O rival está copiando você', text: `O ${r.name} instalou ${what} e ficou mais atraente. Melhorar o seu campo ou fazer eventos mantém você na frente.`, options: [{ label: 'Vamos na frente!' }] });
    }
  }

  // ---------- 19. Jornal do bairro ----------
  headline(day) {
    const s = this.state, f = s.cityFacts, h = s.history?.[s.history.length - 1];
    const prevMax = Math.max(0, ...(s.history || []).slice(0, -1).map((x) => x.inc));
    const lots = LOTS.filter((l) => s.lots[l.id].opened);
    const main = lots[0] ? LOT_BY_ID[lots[0].id].name : 'campo';
    const avg = f.satn ? f.satsum / f.satn : 0;
    const c = [];
    const add = (t, x) => c.push([t, x]);
    if (f.growth) add('🏘️ Bairro cresce com o sucesso dos campos', `Moradores comemoram: ${f.growth}.`);
    if (f.award) add(f.award, 'A premiação anual reconheceu o trabalho dos campos do bairro.');
    if (h && h.inc > 500 && h.inc > prevMax) add(`💰 Recorde: campos faturam ${fmtMoney(h.inc)} em um dia`, 'Movimento nunca visto no bairro.');
    if (f.rival) add(`🥊 ${f.rival}`, 'A disputa pelos clientes do bairro esquentou.');
    if (f.partner) add(`🤝 ${f.partner}`, 'Parceria promete movimentar ainda mais os campos.');
    if (f.fullstand) add(`📣 Arquibancada lotada no ${main}!`, 'Torcida fez a festa e não sobrou lugar.');
    if (f.satn >= 2 && avg < 55) {
      const ls = lots.map((l) => s.lots[l.id]);
      const why = ls.some((x) => (x.cond ?? 100) < 45) ? 'o gramado está todo careca' : ls.some((x) => x.price > LEVELS[x.level].suggested * 1.3) ? 'a hora está cara demais' : 'falta estrutura e conforto';
      add(`😕 Clientes reclamam: "${why}"`, `Nota média de ${Math.round(avg)}% nos jogos de ontem.`);
    }
    if (f.satn >= 2 && avg >= 80) add(`⭐ Clientes aprovam: nota ${Math.round(avg)}% para os campos`, 'Atendimento e estrutura elogiados pelos jogadores.');
    if (this.game.weather.forDay(day - 1) === 'chuva') add('🌧️ Chuva atrapalha as peladas do bairro', 'Muitos grupos cancelaram, mas os mais animados jogaram na lama.');
    if (f.matches) add(`⚽ Movimento nos campos: ${f.matches} jogos ontem`, 'A bola não parou de rolar no bairro.');
    if (f.goals) add(`🥅 Chuva de gols: ${f.goals} gols nos campos ontem`, 'Os goleiros do bairro tiveram um dia difícil.');
    add(pick(['☕ Moradores elogiam o movimento na rua dos campos', '🚶 Pelada de fim de tarde vira tradição no bairro', '👟 Lojas do bairro vendem mais chuteiras com o sucesso dos campos']), 'O futebol movimenta a economia do bairro.');
    // não repete as manchetes dos últimos dias
    const recent = s.news.slice(0, 3).map((x) => x.title);
    const pickC = c.find(([t]) => !recent.includes(t)) || c[0];
    const [title, text] = pickC;
    if (!title) return;
    s.news.unshift({ day, title, text });
    s.news = s.news.slice(0, 12);
    this.game.ui.toast(`🗞️ Jornal do bairro: ${title}`, 'info', () => this.game.ui.open('news'));
  }

  // ---------- 20. Prêmio de fim de ano ----------
  yearAward(day) {
    const s = this.state, y = s.year;
    const avg = y.satn ? y.satsum / y.satn : 50;
    const score = avg * 0.5 + s.rep * 0.3 + Math.min(40, y.revenue / 2500);
    const yearN = Math.floor((day - 1) / YEAR);
    let place = 0;
    if (score >= 75) place = 1; else if (score >= 60) place = 2; else if (score >= 48) place = 3;
    const prize = [0, 10000, 5000, 2000][place], rep = [0, 5, 3, 1][place];
    s.awards.push({ year: yearN, place });
    if (prize) this.game.economy.earn(prize, 'awards');
    s.rep = clamp(s.rep + rep, 0, 100);
    const names = ['', '🥇 Melhor campo da cidade', '🥈 2º melhor campo da cidade', '🥉 3º melhor campo da cidade'];
    if (place) s.cityFacts.award = `${names[place]}: os campos do ${s.club.name} são premiados`;
    this.game.ui.showModal({
      icon: place ? ['', '🏆', '🥈', '🥉'][place] : '🎗️', title: `Prêmio do ano ${yearN}`,
      text: place ? `<b>${names[place]}!</b><br>Satisfação média de ${Math.round(avg)}%, ${y.matches} jogos e ${fmtMoney(y.revenue)} faturados no ano.<br><br>Prêmio de ${fmtMoney(prize)} e +${rep} de reputação. O troféu ficou exposto na recepção do seu campo principal.`
        : `Desta vez não deu pódio (satisfação média de ${Math.round(avg)}%). Capriche na estrutura e no atendimento para o ano que vem!`,
      options: [{ label: place ? 'Que orgulho!' : 'Ano que vem é nosso' }],
    });
    s.year = { satsum: 0, satn: 0, revenue: 0, matches: 0 };
    this.trophyKey = '';
  }

  // ---------- 18. Resumo de quando você estava fora ----------
  offlineSummary(savedAt) {
    const s = this.state;
    if (!savedAt || !LOTS.some((l) => s.lots[l.id].opened)) return;
    const ms = Date.now() - savedAt;
    if (ms < 3 * 60 * 1000) return;
    const realDay = 1440 / MIN_PER_SEC; // segundos reais por dia de jogo em 1x
    const days = Math.min(2, ms / 1000 / realDay) * 0.5;
    const hist = (s.history || []).slice(-3);
    let perDay = hist.length ? hist.reduce((a, h) => a + (h.inc - h.exp), 0) / hist.length : 0;
    if (perDay <= 0) perDay = LOTS.reduce((a, l) => a + (s.lots[l.id].opened ? s.lots[l.id].price * 4 : 0), 0);
    const money = Math.max(0, Math.round(perDay * days));
    const games = Math.max(1, Math.round(LOTS.filter((l) => s.lots[l.id].opened).length * 6 * days));
    if (money <= 0) return;
    this.game.economy.earn(money, 'offline');
    s.stats.matches += games;
    const hrs = Math.floor(ms / 3600000), mins = Math.floor((ms % 3600000) / 60000);
    this.game.ui.showModal({ icon: '👋', title: 'Bem-vindo de volta!', text: `Enquanto você esteve fora (${hrs ? hrs + 'h ' : ''}${mins}min), o administrador cuidou de tudo:<br><br>⚽ cerca de <b>${games} jogos</b><br>💰 <b>+${fmtMoney(money)}</b> de lucro`, options: [{ label: 'Bora trabalhar!' }] });
  }

  // ---------- ciclo ----------
  onDay(day) {
    this.ensure();
    this.headline(day);
    this.state.cityFacts = {};
    this.partnerDaily();
    this.rivalMove(day);
    if (day > 1 && (day - 1) % YEAR === 0) this.yearAward(day);
  }
  onHour(h) { this.ensure(); this.offerPartners(h); }
  update(dt) {
    this.ensure();
    this._t = (this._t || 0) - dt;
    if (this._t <= 0) { this._t = 2; this.buildGrowth(); this.buildTrophies(); }
    const now = performance.now() / 1000;
    for (const a of this.anim) a(dt, now);
    if (this.buildingMat) this.buildingMat.emissiveIntensity = NIGHT.window.emissiveIntensity;
  }
  newsHtml() {
    this.ensure();
    const n = this.state.news;
    const partners = Object.keys(this.state.partners);
    const pn = { padaria: '🥖 Padaria Pão Quente: lanche nos jogos e comissão diária', escola: '🏫 Escola do bairro: aulas às 8h e 9h (seg a sex)', loja: '🏪 Bola de Ouro Esportes: 30% de desconto nas reformas' };
    return `<div class="ph"><div class="kicker">Notícias</div><h2>🗞️ Jornal do bairro</h2></div>
      ${n.length ? n.map((x, i) => `<div class="news ${i === 0 ? 'top' : ''}"><div class="muted small">Dia ${x.day}${x.extra ? ' · <b class="extra">EDIÇÃO EXTRA</b>' : ''}</div><b>${x.title}</b>${x.photo ? `<img class="nphoto" src="${x.photo}" alt="">` : ''}<div class="small">${x.text}</div>${x.quote ? `<div class="quote">${x.quote}</div>` : ''}</div>`).join('') : '<div class="muted small">A primeira edição sai amanhã de manhã.</div>'}
      <div class="sec"><h3>Parcerias</h3>${partners.length ? partners.map((k) => `<div class="fr"><span>${pn[k]}</span></div>`).join('') : '<div class="muted small">O comércio do bairro vai procurar você conforme o negócio cresce.</div>'}</div>
      <div class="sec"><h3>Bairro</h3><div class="muted small">Nível de desenvolvimento: <b>${this.tier()}/4</b>${this.tier() < 4 ? ` · próximo: ${TIERS[this.tier() + 1].text}` : ' · bairro no auge!'}</div></div>`;
  }
}
