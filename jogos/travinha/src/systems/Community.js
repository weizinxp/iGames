// Comunidade: craques do bairro (com mural), indicações entre grupos e a fila de quem ficou sem horário
import * as THREE from 'three';
import { LOTS, LOT_BY_ID, GROUPS, GROUP_NAMES, WEEKDAYS, SKINS, HAIRS, CASUAL, SIDEWALK_N } from '../config.js';
import { rand, randInt, pick, clamp, fmtMoney, pad2 } from '../utils.js';
import { box, mk, mat, canvasTex } from '../world/Builders.js';
import { Character, casualLook } from '../world/Character.js';
import { lotLayout, plazaLayout } from '../world/TerrainSystem.js';

const FIRST = ['Zé', 'Tonhão', 'Juninho', 'Biel', 'Paulinho', 'Léo', 'Neném', 'Rafa', 'Dudu', 'Marquinhos', 'Cacau', 'Tiagão', 'Pelezinho', 'Fumaça', 'Baixinho'];
// nomes de peladeiro para todo mundo que joga no campo
const NAMES = ['Zé', 'Tonhão', 'Juninho', 'Biel', 'Paulinho', 'Léo', 'Neném', 'Rafa', 'Dudu', 'Marquinhos', 'Cacau', 'Tiagão', 'Fumaça', 'Baixinho',
  'Careca', 'Alemão', 'Magrão', 'Gordinho', 'Beto', 'Jorginho', 'Serginho', 'Vavá', 'Toninho', 'Nando', 'Digão', 'Kaká', 'Pedrinho', 'Tuca', 'Bira', 'Lelo',
  'Cebola', 'Pirulito', 'Xuxa', 'Nego', 'Bolacha', 'Neguinho', 'Robinho', 'Fabinho', 'Guga', 'Dida', 'Mineiro', 'Paraíba', 'Baiano', 'Cabeção', 'Pelé da Vila',
  'Tico', 'Teco', 'Russo', 'Bruninho', 'Lucão', 'Thiaguinho', 'Vitinho', 'Caio', 'Murilo', 'Gabi', 'Duda', 'Japa', 'Cabelo', 'Pezão', 'Galego'];
const SUF = ['da Padaria', 'do Lava-Rápido', 'da Oficina', 'do Bar', 'da Rua 5', 'Mão de Alface', 'Perna Torta', 'Canhoto', 'do Gás', 'da Feira'];
const NICK = ['Foguete', 'Canhota de Ouro', 'Pé de Anjo', 'Matador', 'Bicicleta', 'Trator', 'Mágico', 'Chapéu', 'Paredão', 'Furacão'];

export class Community {
  constructor(game) {
    this.game = game;
    this.murals = new Map(); // lote -> { g, face, tex, key, level }
    this.muralKey = '';
    this.queues = {};
    this.labels = new Map();
    game.on('bookingEnd', (b) => this.onEnd(b));
    game.on('goal', ({ lot, scorer }) => this.onGoal(lot, scorer));
    game.on('bookingEnd', (b) => this.recordMatch(b));
    game.on('day', (d) => this.onDay(d));
  }
  get state() { return this.game.state; }
  ensure() { const s = this.state; s.stars ||= []; s.referrals ||= 0; s.art ||= { p: {}, last: null, rec: {}, wk: this.week(), champs: [] }; }
  week(day = this.game.time.day) { return Math.floor((day - 1) / 7); }

  // ---------- Nomes dos jogadores ----------
  randomNames(n, taken = new Set()) {
    const out = [];
    for (let i = 0; i < n; i++) {
      let nm, k = 0;
      do { nm = pick(NAMES); if (taken.has(nm) || Math.random() < 0.15) nm += ' ' + pick(SUF); } while (taken.has(nm) && ++k < 30);
      taken.add(nm); out.push(nm);
    }
    return out;
  }
  // grupo fixo volta sempre com a mesma turma; o craque é o primeiro da lista
  namesFor(b) {
    this.ensure();
    // aula da escolinha: quem joga são os alunos de verdade
    const kids = b.kind === 'clube' && this.game.vivo?.esc?.names(b.size);
    if (kids && kids.length) return kids;
    const rec = b.recurring && this.state.recurring.find((r) => r.name === b.name && r.lot === b.lot);
    if (!rec) return this.randomNames(b.size);
    rec.roster ||= [];
    const st = this.starOf(b.name, b.lot);
    if (st) rec.roster[0] = st.name;
    if (rec.roster.length < b.size) rec.roster.push(...this.randomNames(b.size - rec.roster.length, new Set(rec.roster)));
    return rec.roster.slice(0, b.size);
  }

  // ---------- 11. Craques do bairro ----------
  starOf(name, lot) { this.ensure(); return this.state.stars.find((x) => x.group === name && x.lot === lot) || null; }
  starFor(b) { return b && b.recurring ? this.starOf(b.name, b.lot) : null; }
  assignStars() {
    this.ensure();
    for (const r of this.state.recurring) {
      if (this.starOf(r.name, r.lot) || GROUPS[r.type]?.scale < 0.8) continue;
      this.state.stars.push({ group: r.name, lot: r.lot, name: pick(FIRST), nick: pick(NICK), goals: 0, since: this.game.time.day });
    }
    // craque cujo grupo saiu vai junto
    this.state.stars = this.state.stars.filter((x) => this.state.recurring.some((r) => r.name === x.group && r.lot === x.lot));
  }
  // conta só os gols que o craque marcou de verdade em campo
  onGoal(lot, scorer) {
    const b = this.game.booking.current(lot);
    const m = b && scorer && this.game.customers.groups.get(b.id)?.members.find((x) => x.c === scorer);
    if (m?.name) this.credit(b, m.name);
    const st = this.starFor(b);
    if (st && scorer && scorer === this.game.customers.groups.get(b.id)?.members[0]?.c) {
      st.goals++;
      if (st.goals % 10 === 0) this.game.ui.toast(`⭐ ${st.name} ${st.nick} chegou a ${st.goals} gols no seu campo!`, 'good');
    }
  }
  // ---------- Artilharia ----------
  newWeek() {
    const a = this.state.art, wk = this.week();
    if (a.wk === wk) return;
    const best = Object.values(a.p).filter((x) => x.w > 0).sort((x, y) => y.w - x.w)[0];
    if (best) {
      a.champs.unshift({ n: best.n, g: best.g, w: best.w, wk: a.wk });
      a.champs.length = Math.min(a.champs.length, 8);
      this.game.ui.toast(`🏆 Artilheiro da semana: ${best.n} (${best.g}) com ${best.w} gols!`, 'good');
      this.game.press?.weekScorer(best);
    }
    for (const x of Object.values(a.p)) x.w = 0;
    a.wk = wk;
    this.muralKey = '';
  }
  credit(b, name) {
    this.ensure(); this.newWeek();
    const a = this.state.art, key = `${name}|${b.name}`;
    const x = a.p[key] ||= { n: name, g: b.name, lot: b.lot, t: 0, w: 0 };
    x.t++; x.w++; x.day = this.game.time.day;
    b.goalsBy ||= {};
    b.goalsBy[name] = (b.goalsBy[name] || 0) + 1;
    if (b.goalsBy[name] === 3) { this.game.ui.toast(`🎩 Hat-trick! ${name} fez 3 gols pela ${b.name}`, 'good'); this.game.press?.hatTrickNoPhoto(b, name); }
    this.game.press?.onGoal(b, name, key, b.goalsBy[name]);
    // não deixa a lista crescer para sempre: some quem marcou pouco e não joga há tempo
    const keys = Object.keys(a.p);
    if (keys.length > 150) keys.sort((k1, k2) => a.p[k1].t - a.p[k2].t || (a.p[k1].day || 0) - (a.p[k2].day || 0)).slice(0, 30).forEach((k) => { if (!a.p[k].w) delete a.p[k]; });
  }
  recordMatch(b) {
    if (!b.goalsBy && !(b.score && b.score[0] + b.score[1] > 0)) return;
    if (b.noMatch || !b.score) return;
    this.ensure();
    const a = this.state.art;
    const scorers = Object.entries(b.goalsBy || {}).sort((x, y) => y[1] - x[1]);
    a.last = { g: b.name, lot: b.lot, s: [...b.score], sc: scorers.slice(0, 4), day: b.day, h: b.hour };
    a.lastBy ||= {}; a.lastBy[b.lot] = a.last;
    const diff = Math.abs(b.score[0] - b.score[1]);
    if (diff >= 3 && diff > (a.rec.win?.d || 0)) a.rec.win = { d: diff, s: [...b.score], g: b.name, day: b.day, lot: b.lot };
    const total = b.score[0] + b.score[1];
    if (total > (a.rec.tot?.t || 0)) a.rec.tot = { t: total, s: [...b.score], g: b.name, day: b.day };
    if (scorers[0] && scorers[0][1] >= 2 && scorers[0][1] > (a.rec.one?.n || 0)) a.rec.one = { n: scorers[0][1], who: scorers[0][0], g: b.name, day: b.day, lot: b.lot };
    this.muralKey = '';
  }
  topWeek(n, lot = null) { return Object.values(this.state.art.p).filter((x) => x.w > 0 && (!lot || x.lot === lot)).sort((x, y) => y.w - x.w || y.t - x.t).slice(0, n); }
  topAll(n, lot = null) { return Object.values(this.state.art.p).filter((x) => !lot || x.lot === lot).sort((x, y) => y.t - x.t || y.w - x.w).slice(0, n); }
  // campo principal (maior nível): o mural dele mostra o bairro todo; os outros mostram só o próprio campo
  mainLot() { const s = this.state; return LOTS.filter((l) => s.lots[l.id].opened).sort((a, b) => s.lots[b.id].level - s.lots[a.id].level)[0] || null; }

  onDay(day) {
    this.ensure(); this.newWeek();
    this.assignStars();
    const s = this.state;
    // de vez em quando um craque recebe proposta para jogar em outro lugar
    if ((day - 1) % 7 === 4 && !this.game.ui.modalOpen) {
      const cands = s.stars.filter((x) => x.goals >= 6);
      if (cands.length && Math.random() < 0.45) {
        const st = pick(cands);
        const cost = 300 + st.goals * 15;
        this.game.ui.showModal({
          icon: '⭐', title: `${st.name} ${st.nick} quer ir embora`,
          text: `O artilheiro da <b>${st.group}</b> (${st.goals} gols) recebeu convite para jogar em outro campo. Se ele for, o grupo dele vai junto.`,
          options: [
            { label: `Fazer uma homenagem e um mês de lanche grátis (${fmtMoney(cost)})`, act: () => { if (this.game.economy.spend(cost, 'events')) { s.rep = clamp(s.rep + 1, 0, 100); this.game.ui.toast(`${st.name} ficou emocionado e vai continuar jogando aqui!`, 'good'); } else this.lose(st); } },
            { label: 'Deixar ele ir', act: () => this.lose(st) },
          ],
        });
      }
    }
    this.muralKey = '';
  }
  lose(st) {
    const s = this.state;
    s.recurring = s.recurring.filter((r) => !(r.name === st.group && r.lot === st.lot));
    s.stars = s.stars.filter((x) => x !== st);
    s.rep = clamp(s.rep - 1, 0, 100);
    this.game.ui.toast(`😢 ${st.name} ${st.nick} e a ${st.group} foram embora`, 'warn');
  }
  // nome flutuando sobre o craque durante o jogo
  updateLabels() {
    const alive = new Set();
    for (const g of this.game.customers.groups.values()) {
      const st = this.starFor(g.b);
      const m = g.members[0];
      if (!st || !m || m.gone || m.coach) continue;
      alive.add(g);
      if (!this.labels.has(g)) {
        const tex = canvasTex(256, 64, (x, w, h) => { x.fillStyle = 'rgba(30,30,30,.75)'; x.beginPath(); x.roundRect(4, 8, w - 8, h - 16, 18); x.fill(); x.fillStyle = '#f4d03f'; x.font = 'bold 28px system-ui'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(`⭐ ${st.name}`, w / 2, h / 2 + 1); });
        const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, depthTest: false, transparent: true }));
        sp.scale.set(1.5, 0.38, 1); sp.position.y = 1.55; sp.renderOrder = 5;
        m.c.root.add(sp);
        this.labels.set(g, sp);
      }
    }
    for (const [g, sp] of this.labels) if (!alive.has(g) || g.done) { sp.removeFromParent(); sp.material.map.dispose(); sp.material.dispose(); this.labels.delete(g); }
  }
  // um mural em cada campo aberto, ao lado da entrada (no estádio, pendurado na fachada)
  buildMural() {
    this.ensure();
    const s = this.state;
    const main = this.mainLot();
    const opened = LOTS.filter((l) => s.lots[l.id].opened);
    for (const [id, m] of this.murals) if (!opened.some((l) => l.id === id)) { m.g.removeFromParent(); m.tex?.dispose(); this.murals.delete(id); }
    for (const def of opened) this.buildMuralFor(def, def === main);
  }
  buildMuralFor(def, isMain) {
    const s = this.state, A = s.art, lot = isMain ? null : def.id;
    const week = this.topWeek(5, lot);
    const list = week.length ? week : this.topAll(5, lot);
    const stars = [...s.stars].filter((x) => !lot || x.lot === lot).sort((a, b) => b.goals - a.goals).slice(0, 3);
    const last = isMain ? A.last : A.lastBy?.[def.id];
    const champ = A.champs[0] && (!lot || A.champs[0].lot === lot) ? A.champs[0] : null;
    const one = A.rec.one && (!lot || A.rec.one.lot === lot) ? A.rec.one : null;
    const win = A.rec.win && (!lot || A.rec.win.lot === lot) ? A.rec.win : null;
    const level = s.lots[def.id].level;
    const key = JSON.stringify([isMain, level, list.map((x) => [x.n, x.g, x.w, x.t]), last, stars.map((x) => [x.name, x.goals]), champ, one, win]);
    let m = this.murals.get(def.id);
    if (m && m.key === key) return;
    const fit = (x, t, maxW) => { if (x.measureText(t).width <= maxW) return t; while (t.length > 1 && x.measureText(t + '…').width > maxW) t = t.slice(0, -1); return t + '…'; };
    const title = isMain ? '⭐ MURAL DO BAIRRO ⭐' : `⭐ ${def.name.toUpperCase()} ⭐`;
    const tex = canvasTex(1024, 640, (x, w, h) => {
      x.fillStyle = '#26312b'; x.fillRect(0, 0, w, h);
      x.fillStyle = '#2f3d35'; x.fillRect(16, 84, 520, 540); x.fillRect(552, 84, 456, 540);
      x.textAlign = 'center'; x.fillStyle = '#f4d03f'; x.font = 'bold 46px system-ui'; x.fillText(fit(x, title, 980), w / 2, 58);
      // artilharia
      x.font = 'bold 24px system-ui'; x.fillStyle = '#9fe2b0';
      x.fillText(week.length ? 'ARTILHARIA DA SEMANA' : 'ARTILHARIA GERAL', 276, 122);
      if (!list.length) { x.fillStyle = '#b9c4bc'; x.font = '26px system-ui'; x.fillText(isMain ? 'Ninguém marcou ainda.' : 'Ninguém marcou aqui ainda.', 276, 300); x.fillText('O primeiro gol já entra aqui!', 276, 340); }
      list.forEach((p, i) => {
        const y = 150 + i * 92;
        x.fillStyle = ['#e2b23a', '#c0c7cd', '#c98b4f', '#55665c', '#55665c'][i];
        x.beginPath(); x.arc(64, y + 34, 26, 0, Math.PI * 2); x.fill();
        x.fillStyle = i < 3 ? '#26312b' : '#fff'; x.font = 'bold 28px system-ui'; x.textAlign = 'center'; x.fillText(String(i + 1), 64, y + 44);
        x.textAlign = 'left'; x.fillStyle = '#fff'; x.font = 'bold 30px system-ui'; x.fillText(fit(x, p.n, 300), 104, y + 30);
        x.fillStyle = '#b9c4bc'; x.font = '21px system-ui'; x.fillText(fit(x, p.g, 300), 104, y + 60);
        x.textAlign = 'right'; x.fillStyle = '#f4d03f'; x.font = 'bold 36px system-ui'; x.fillText(`${week.length ? p.w : p.t} ⚽`, 516, y + 48);
      });
      // último jogo
      x.textAlign = 'center'; x.font = 'bold 24px system-ui'; x.fillStyle = '#9fe2b0'; x.fillText('ÚLTIMO JOGO', 780, 122);
      if (last) {
        x.fillStyle = '#fff'; x.font = 'bold 27px system-ui'; x.fillText(fit(x, last.g, 420), 780, 160);
        x.fillStyle = '#f4d03f'; x.font = 'bold 54px system-ui'; x.fillText(`${last.s[0]} x ${last.s[1]}`, 780, 218);
        x.fillStyle = '#d7e0da'; x.font = '22px system-ui';
        x.fillText(fit(x, last.sc.length ? '⚽ ' + last.sc.map(([n, g]) => g > 1 ? `${n} (${g})` : n).join(', ') : 'Sem gols', 420), 780, 254);
      } else { x.fillStyle = '#b9c4bc'; x.font = '24px system-ui'; x.fillText('Ainda não teve jogo', 780, 190); }
      // destaques
      x.font = 'bold 24px system-ui'; x.fillStyle = '#9fe2b0'; x.fillText('DESTAQUES', 780, 312);
      const lines = [];
      if (champ) lines.push(['🏆', `Artilheiro da semana passada: ${champ.n} (${champ.w})`]);
      for (const st of stars) lines.push(['⭐', `${st.name} "${st.nick}" · ${st.goals} gols`]);
      if (one) lines.push(['🎩', `${one.who} fez ${one.n} num jogo só`]);
      if (win) lines.push(['💥', `Maior goleada: ${Math.max(...win.s)} x ${Math.min(...win.s)}`]);
      if (!lines.length) lines.push(['💬', 'Grupos fixos têm craque.'], ['💬', 'Faça gols e apareça aqui!']);
      x.textAlign = 'left'; x.font = '22px system-ui';
      lines.slice(0, 6).forEach(([ic, t], i) => { const y = 352 + i * 44; x.fillStyle = '#fff'; x.fillText(ic, 572, y); x.fillStyle = '#e6ece8'; x.fillText(fit(x, t, 380), 612, y); });
      x.textAlign = 'center'; x.fillStyle = '#7f9488'; x.font = '18px system-ui'; x.fillText('clique no mural para ver tudo', w / 2, h - 10);
    });
    if (!m || m.level !== level) {
      if (m) { m.g.removeFromParent(); m.tex?.dispose(); }
      const P = plazaLayout(def, level).mural;
      const g = new THREE.Group();
      const face = new THREE.MeshBasicMaterial({ map: tex });
      const board = mk(new THREE.BoxGeometry(2.9, 1.82, 0.08), [mat('#5d4632'), mat('#5d4632'), mat('#5d4632'), mat('#5d4632'), face, mat('#5d4632')], true, false);
      if (P.wall) { board.position.y = 1.45; g.add(board); g.add(box(3.1, 0.1, 0.16, '#5d4632', 0, 2.42, 0)); } // pendurado na fachada
      else {
        for (const sx of [-1.45, 1.45]) g.add(box(0.12, 2.7, 0.12, '#5d4632', sx, 1.35, 0));
        g.add(box(3.2, 0.12, 0.2, '#5d4632', 0, 2.78, 0));
        board.position.y = 1.78; g.add(board);
      }
      g.position.set(def.cx + P.x, 0, def.cz + P.z);
      this.game.world.scene.add(g);
      m = { g, face, level };
      this.murals.set(def.id, m);
    } else { m.tex?.dispose(); m.face.map = tex; m.face.needsUpdate = true; }
    m.tex = tex; m.key = key;
  }
  // devolve o id do campo do mural clicado (ou null)
  hitMural(raycaster) {
    for (const [id, m] of this.murals) if (raycaster.intersectObject(m.g, true).length) return id;
    return null;
  }

  // painel completo do mural
  muralHtml(tab = 'semana', lotId = null) {
    this.ensure(); this.newWeek();
    const s = this.state, A = s.art;
    const main = this.mainLot();
    const lot = lotId && main && lotId !== main.id ? lotId : null; // mural de um campo: só o que aconteceu nele
    const tabs = [['semana', '📅 Semana'], ['geral', '⚽ Geral'], ['craques', '⭐ Craques'], ['recordes', '🏆 Recordes']]
      .map(([k, l]) => `<button class="seg ${tab === k ? 'on' : ''}" data-act="mtab" data-tab="${k}">${l}</button>`).join('');
    const row = (i, n, g, v) => `<div class="fr"><span>${['🥇', '🥈', '🥉'][i] || `<b>${i + 1}º</b>`} <b>${n}</b> <span class="pill gray">${g}</span></span><b>${v}</b></div>`;
    let body = '';
    if (tab === 'semana') {
      const l = this.topWeek(30, lot);
      body = l.map((p, i) => row(i, p.n, p.g, `${p.w} ⚽`)).join('') || '<div class="muted small">Ninguém marcou nesta semana ainda.</div>';
      body += `<div class="muted small" style="margin-top:6px">A semana vira na segunda-feira. O artilheiro ganha destaque no mural.</div>`;
    } else if (tab === 'geral') {
      body = this.topAll(30, lot).map((p, i) => row(i, p.n, p.g, `${p.t} ⚽`)).join('') || '<div class="muted small">Ninguém marcou ainda.</div>';
    } else if (tab === 'craques') {
      body = [...s.stars].filter((x) => !lot || x.lot === lot).sort((a, b) => b.goals - a.goals).map((st, i) => row(i, `${st.name} "${st.nick}"`, st.group, `${st.goals} ⚽`)).join('')
        || '<div class="muted small">Cada grupo fixo tem um craque, de chuteira dourada e nome em cima da cabeça. Ele ganha fama e pode receber propostas de outros campos.</div>';
    } else {
      const r = A.rec, it = [];
      const last = lot ? A.lastBy?.[lot] : A.last;
      if (last) it.push(['⏱️ Último jogo', `${last.g}: ${last.s[0]} x ${last.s[1]}`]);
      if (r.win) it.push(['💥 Maior goleada', `${Math.max(...r.win.s)} x ${Math.min(...r.win.s)} · ${r.win.g} (dia ${r.win.day})`]);
      if (r.tot) it.push(['🔥 Jogo com mais gols', `${r.tot.s[0]} x ${r.tot.s[1]} · ${r.tot.g} (dia ${r.tot.day})`]);
      if (r.one) it.push(['🎩 Mais gols num jogo', `${r.one.who} fez ${r.one.n} · ${r.one.g}`]);
      body = it.map(([k, v]) => `<div class="fr"><span>${k}</span><b>${v}</b></div>`).join('') || '<div class="muted small">Ainda sem recordes.</div>';
      if (A.champs.length) body += `<div class="mhead" style="margin-top:8px">Artilheiros das últimas semanas</div>` + A.champs.map((c) => `<div class="fr"><span>🏆 Semana ${c.wk + 1}: <b>${c.n}</b> <span class="pill gray">${c.g}</span></span><b>${c.w} ⚽</b></div>`).join('');
    }
    return `<div class="sec"><h3>⭐ ${lot ? 'Mural · ' + LOT_BY_ID[lot].name : 'Mural do bairro'}</h3><div class="segs">${tabs}</div>${body}</div>`;
  }

  // ---------- 12. Indicações ----------
  demandFactor() { this.ensure(); return (1 + Math.min(0.3, this.state.referrals / 60)) * (this.game.press?.demandFactor() ?? 1) * (this.game.vivo?.neg?.demandFactor() ?? 1); }
  onEnd(b) {
    if (b.kind || b.sat === undefined || b.sat < 75 || Math.random() > 0.22) return;
    const B = this.game.booking, t = this.game.time;
    for (let tries = 0; tries < 8; tries++) {
      const day = t.day + randInt(1, 2), h = randInt(17, 21), wd = (day - 1) % 7;
      if (!B.canHost(b.lot, h, wd) || B.bookingAt(b.lot, day, h)) continue;
      const type = B.pickGroup(h, wd, this.state.lots[b.lot].level);
      const nb = B.create(b.lot, day, h, type, B.priceFor(b.lot, false), B.budgetFor(b.lot, type) * 1.2, false, pick(GROUP_NAMES[type]));
      nb.referredBy = b.name;
      this.ensure();
      this.state.referrals++;
      this.game.ui.toast(`🤝 ${b.name} indicou vocês: ${nb.name} marcou ${WEEKDAYS[wd]} às ${pad2(h)}h`, 'good');
      this.game.emit('bookingsChanged');
      return;
    }
  }

  // ---------- 14. Fila de espera ----------
  turned(lotId, day = this.game.time.day) { return this.state.lots[lotId].turned?.[day] || 0; }
  countTurned(lotId, day) { const s = this.state.lots[lotId]; s.turned ||= {}; s.turned[day] = (s.turned[day] || 0) + 1; for (const d of Object.keys(s.turned)) if (+d < day - 2) delete s.turned[d]; }
  updateQueues(dt) {
    const t = this.game.time, h = t.hour;
    const ws = Math.min(t.speed, 4) * dt;
    for (const def of LOTS) {
      const s = this.state.lots[def.id];
      const busy = !!this.game.booking.current(def.id) && !!this.game.booking.bookingAt(def.id, t.day, h + 1);
      const n = s.opened && busy && h >= 16 && h < 23 && t.speed <= 4 ? Math.min(6, this.turned(def.id)) : 0;
      let q = this.queues[def.id] ||= [];
      while (q.length > n) { const p = q.pop(); p.c.dispose(); }
      while (q.length < n) {
        const i = q.length;
        const c = new Character(casualLook({ shirt: pick(CASUAL), shorts: pick(['#3b4a5a', '#6b5b4b', '#2c3e50']), skin: pick(SKINS), hair: pick(HAIRS), scale: rand(0.85, 1.02) }));
        c.setPos(def.cx + 1.8 + i * 0.55, SIDEWALK_N + 0.9); c.root.position.y = 0.16; c.heading = Math.PI;
        if (i === 0) {
          const tex = canvasTex(128, 64, (x, w, hh) => { x.fillStyle = '#fff'; x.beginPath(); x.roundRect(4, 4, w - 8, hh - 18, 14); x.fill(); x.beginPath(); x.moveTo(50, hh - 14); x.lineTo(64, hh - 2); x.lineTo(70, hh - 14); x.fill(); x.font = '30px system-ui'; x.textAlign = 'center'; x.fillText('😩⏳', w / 2, 34); });
          const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false })); sp.scale.set(0.9, 0.45, 1); sp.position.y = 1.5; c.root.add(sp);
        }
        this.game.world.scene.add(c.root);
        q.push({ c, t: rand(0, 5) });
      }
      for (const p of q) {
        p.t += dt;
        p.c.faceTo(def.cx, def.cz, dt);
        if (Math.random() < dt * 0.15) p.c.play(pick(['jump', 'sad']), 0.8);
        p.c.update(t.speed ? dt : 0);
        p.c.root.position.y = 0.16;
      }
    }
  }
  update(dt) {
    this._t = (this._t || 0) - dt;
    if (this._t <= 0) { this._t = 1; this.updateLabels(); this.buildMural(); }
    this.updateQueues(dt);
  }

  // ---------- painel ----------
  lotNote(id) {
    const n = this.turned(id);
    if (!n) return '';
    return `<div class="status off">😩 ${n} grupo(s) ficaram sem horário hoje. Dá para subir o preço, abrir mais cedo ou construir outro campo.</div>`;
  }
  html() {
    this.ensure();
    const s = this.state;
    const stars = [...s.stars].sort((a, b) => b.goals - a.goals).map((st) => `<div class="fr"><span>⭐ <b>${st.name} "${st.nick}"</b> · ${st.group}</span><span>${st.goals} gols</span></div>`).join('');
    const turnedToday = LOTS.reduce((a, l) => a + this.turned(l.id), 0);
    return `<div class="fr"><span>🤝 Indicações recebidas</span><b>${s.referrals} (+${Math.round((this.demandFactor() - 1) * 100)}% de procura)</b></div>
      <div class="fr"><span>😩 Grupos sem horário hoje</span><b>${turnedToday}</b></div>
      <div class="row gap" style="margin-top:6px"><button class="btn small" data-act="openmural">⭐ Ver mural completo</button></div>
      <div class="mhead" style="margin-top:8px">Craques do bairro</div>
      ${stars ? `<div class="scrollbox">${stars}</div>` : '<div class="muted small">Cada grupo fixo tem um craque. Ele ganha fama, aparece no mural e pode receber propostas de outros campos.</div>'}`;
  }
}
