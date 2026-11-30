// Interface minimalista: dinheiro, relógio, 3 botões e um painel contextual
import { crestDataURL } from '../systems/vivo/Crest.js';
import * as THREE from 'three';
import { LOTS, LOT_BY_ID, LEVELS, STEPS, ITEMS, GROUPS, WEEKDAYS, LEDGER_LABELS, NIGHT_START, SPONSORS, STAFF_ROLES, WEATHER, CLUB_COLORS, CITIES } from '../config.js';
import { fmtMoney, pad2, clamp } from '../utils.js';
import { ACHIEVEMENTS } from '../systems/ProgressSystem.js';

const $ = (s, r = document) => r.querySelector(s);
const stars = (rep) => {
  const n = rep / 20;
  let s = '';
  for (let i = 0; i < 5; i++) s += n >= i + 0.5 || (i === 0 && n > 0.05) ? '★' : '☆';
  return s;
};

export class UI {
  constructor(game) {
    this.g = game;
    this.panel = null; // { kind, id }
    this.floats = [];
    this.tick = 0;
    this.build();
    game.on('lotChanged', (id) => { if (this.panel?.kind === 'lot' && this.panel.id === id) this.render(); this.renderGoals(); });
    game.on('itemsChanged', () => { if (this.panel && this.panel.kind !== 'lot') this.render(); this.renderGoals(); });
    game.on('bookingsChanged', () => { if (this.panel?.kind === 'lot') this.renderDynamic(); if (this.panel?.kind === 'agenda') this.render(); });
    game.on('speed', () => this.renderSpeed());
    game.on('eventsChanged', () => { if (this.panel?.kind === 'events') this.render(); });
    game.on('teamChanged', () => { if (this.panel?.kind === 'team' || this.panel?.kind === 'camp') this.render(); });
    game.on('rep', () => { this.renderGoals(); if (this.panel?.kind === 'land') this.render(); });
  }

  build() {
    const hud = $('#hud');
    hud.innerHTML = `
      <div id="hud-money" class="card">
        <div class="brand">Travinha</div>
        <div class="money-main"><span id="money">R$ 0</span></div>
        <div class="money-sub"><span class="inc" id="inc">▲ R$ 0</span><span class="exp" id="exp">▼ R$ 0</span><span class="lbl">hoje</span></div>
        <div class="rep" title="Reputação"><span id="stars">☆☆☆☆☆</span><span id="repnum">0</span></div>
      </div>
      <div id="hud-clock" class="card">
        <div class="clock"><span id="sun">☀️</span><span id="wx" title="Clima"></span><span id="clock-day">Dia 1</span><span id="clock-wd">Seg</span><b id="clock-time">07:00</b><button id="snd" title="Som">🔊</button><button id="newsbtn" title="Jornal do bairro">🗞️</button><button id="photobtn" title="Modo foto">📷</button></div>
        <div class="speeds">
          <button data-speed="0" title="Pausar (espaço)">❚❚</button>
          <button data-speed="1" title="Normal (1)">▶</button>
          <button data-speed="2" title="Rápido (2)">▶▶</button>
          <button data-speed="4" title="Muito rápido (3)">▶▶▶</button>
          <button id="skip-btn" title="Avançar até...">⏭</button>
        </div>
        <div id="skip-menu" class="hidden">
          <button data-skip="7">Até 07:00 (manhã)</button>
          <button data-skip="12">Até 12:00 (meio-dia)</button>
          <button data-skip="18">Até 18:00 (fim de tarde)</button>
          <button data-skip="next">Até a próxima reserva</button>
        </div>
      </div>
      <div id="hud-goals" class="card"></div>
      <div id="photo-bar" class="card hidden"><b>📷 Modo foto</b><span class="muted small">Arraste, gire (Q/E) e dê zoom para enquadrar</span><button class="btn primary" id="shot">📸 Tirar foto</button><button class="btn ghost" id="photo-exit">Sair</button></div>
      <div id="flash"></div>
      <div id="modal" class="hidden"><div class="mcard card"></div></div>
      <div id="hud-next" class="card hidden"></div>
      <div id="toasts"></div>
      <div id="floats"></div>
      <div id="panel" class="card hidden"></div>
      <div id="place-hint" class="card hidden"></div>
      <div id="camctl"><button data-cam="zin" title="Aproximar">＋</button><button data-cam="zout" title="Afastar">－</button><button data-cam="rl" title="Girar">↺</button><button data-cam="rr" title="Girar">↻</button></div>
      <div id="dock">
        <button data-open="build"><span>🏗️</span>Construir</button>
        <button data-open="agenda"><span>📅</span>Agenda</button>
        <button data-open="events"><span>🏆</span>Eventos</button>
        <button data-open="team"><span>🛡️</span>Time</button>
        <button data-open="camp"><span>🏟️</span>Campeonato</button>
        <button data-open="land"><span>🗺️</span>Terrenos</button>
        <button data-open="manage"><span>📋</span>Gestão</button>
      </div>`;
    hud.querySelectorAll('[data-speed]').forEach((b) => b.addEventListener('click', () => this.g.time.setSpeed(+b.dataset.speed)));
    $('#skip-btn').addEventListener('click', () => $('#skip-menu').classList.toggle('hidden'));
    $('#snd').addEventListener('click', () => { const s = (this.g.state.settings ||= {}); s.sound = s.sound === false; $('#snd').textContent = s.sound ? '🔊' : '🔇'; if (s.sound) this.g.fanfare.sound.whistle(); });
    $('#newsbtn').addEventListener('click', () => (this.panel?.kind === 'news' ? this.close() : this.open('news')));
    $('#photobtn').addEventListener('click', () => this.photoMode(true));
    $('#photo-exit').addEventListener('click', () => this.photoMode(false));
    $('#shot').addEventListener('click', () => this.takePhoto());
    $('#modal').addEventListener('click', (e) => { const b = e.target.closest('[data-opt]'); if (b) this.closeModal(+b.dataset.opt); });
    hud.querySelectorAll('[data-skip]').forEach((b) => b.addEventListener('click', () => {
      $('#skip-menu').classList.add('hidden');
      const v = b.dataset.skip;
      if (v === 'next') {
        const now = this.g.time.now;
        const next = this.g.state.bookings.filter((x) => x.status === 'booked' && x.start - 20 > now).sort((a, c) => a.start - c.start)[0];
        if (next) this.g.time.skipTo(next.start - 20); else this.toast('Nenhuma reserva marcada', 'warn');
      } else this.g.time.skipToHour(+v);
    }));
    hud.querySelectorAll('[data-open]').forEach((b) => b.addEventListener('click', () => {
      const k = b.dataset.open;
      if (this.panel?.kind === k) this.close(); else this.open(k);
    }));
    hud.querySelectorAll('[data-cam]').forEach((b) => b.addEventListener('click', () => {
      const c = this.g.camera, k = b.dataset.cam;
      if (k === 'zin') c.zoom(0.8); else if (k === 'zout') c.zoom(1.25); else c.rotateStep(k === 'rl' ? -1 : 1);
    }));
    if (innerWidth <= 760) $('#hud-goals').classList.add('collapsed');
    this.panelEl = $('#panel');
    this.panelEl.addEventListener('click', (e) => this.onPanelClick(e));
    this.panelEl.addEventListener('change', (e) => {
      if (e.target.id === 'club-name') { const v = e.target.value.trim(); if (v) { this.g.state.club.name = v; this.clubChanged(); } }
      if (e.target.id === 'crest-ini') { this.g.vivo?.club?.setCrest('ini', e.target.value.replace(/[^A-Za-zÀ-ú0-9]/g, '').slice(0, 3).toUpperCase() || undefined); this.render(); }
    });
    $('#hud-goals').addEventListener('click', (e) => {
      const el = e.target.closest('[data-focus]');
      if (el) this.g.select(el.dataset.focus, true);
      if (e.target.closest('.goals-toggle')) $('#hud-goals').classList.toggle('collapsed');
      const tab = e.target.closest('[data-gtab]'); if (tab) { this.goalTab = tab.dataset.gtab; this.renderGoals(); }
    });
    $('#place-hint').addEventListener('click', (e) => {
      const a = e.target.closest('[data-act]');
      if (!a) return;
      if (a.dataset.act === 'rotate') this.g.construction.rotate();
      if (a.dataset.act === 'cancel') this.g.construction.cancel();
      if (a.dataset.act === 'list') this.open('build');
      if (a.dataset.act === 'confirm') {
        const C = this.g.construction;
        if (!C.lastHover) { const c = this.g.centerPoint(); if (c) C.hover(c); }
        if (C.ghostInfo && !C.ghostInfo.ok) { this.toast(C.ghostInfo.reason, 'warn'); return; }
        C.click(C.lastHover); C.hover(C.lastHover); this.showPlaceHint();
      }
    });
    window.addEventListener('keydown', (e) => {
      if (e.target.tagName === 'INPUT') return;
      if (e.key === 'Escape' && document.body.classList.contains('photo')) { this.photoMode(false); return; }
      if (e.key === 'Escape') { if (this.g.construction.mode) this.g.construction.cancel(); else this.close(); }
      else if (e.key === 'r' || e.key === 'R') this.g.construction.rotate();
      else if (e.key === ' ') { e.preventDefault(); this.g.time.setSpeed(this.g.time.speed ? 0 : 1); }
      else if (e.key === '1') this.g.time.setSpeed(1);
      else if (e.key === '2') this.g.time.setSpeed(2);
      else if (e.key === '3') this.g.time.setSpeed(4);
    });
    this.renderSpeed();
    this.renderGoals();
  }

  // ---------- HUD ----------
  updateNext() {
    const el = $('#hud-next');
    const n = this.g.state.team || this.g.state.bookings.some((b) => b.myTeam) ? this.g.club.nextMatch() : null;
    if (!n) { el.classList.add('hidden'); return; }
    const t = this.g.time, mins = Math.round(n.start - t.now);
    const when = n.live ? `<b class="live">● AO VIVO ${n.score[0]} x ${n.score[1]}</b>` : mins < 60 && mins > 0 ? `em ${mins} min` : n.day === t.day ? `hoje às ${pad2(n.hour)}h` : n.day === t.day + 1 ? `amanhã às ${pad2(n.hour)}h` : `dia ${n.day} às ${pad2(n.hour)}h`;
    el.innerHTML = `🛡️ <span>${n.name}</span> · ${n.away ? '🚌 fora de casa' : '🏠 ' + LOT_BY_ID[n.lot].name} · ${when}`;
    el.classList.toggle('clickable', !!n.lot);
    el.onclick = n.lot ? () => this.g.select(n.lot, true) : () => this.open('team');
    el.classList.remove('hidden');
  }
  updateHud() {
    this.updateNext();
    const st = this.g.state, t = this.g.time;
    $('#money').textContent = fmtMoney(st.money);
    $('#money').classList.toggle('neg', st.money < 0);
    const tot = this.g.economy.totals(st.ledger.today);
    $('#inc').textContent = '▲ ' + fmtMoney(tot.inc);
    $('#exp').textContent = '▼ ' + fmtMoney(tot.exp);
    $('#stars').textContent = stars(st.rep);
    $('#repnum').textContent = '★ ' + Math.floor(st.rep);
    $('#clock-day').textContent = 'Dia ' + t.day;
    $('#clock-wd').textContent = t.weekdayLabel();
    $('#clock-time').textContent = t.clockLabel();
    const h = t.minuteOfDay / 60;
    const wx = this.g.weather.today();
    $('#wx').textContent = wx.icon; $('#wx').title = wx.name;
    $('#sun').textContent = h >= 6 && h < 18 ? '☀️' : h >= 18 && h < 19.5 ? '🌇' : h >= 5 && h < 6 ? '🌅' : '🌙';
  }
  renderSpeed() {
    const s = this.g.time.speed, sk = this.g.time.skipping;
    document.querySelectorAll('[data-speed]').forEach((b) => b.classList.toggle('on', !sk && +b.dataset.speed === s));
    $('#skip-btn').classList.toggle('on', sk);
  }
  goalsList() {
    const st = this.g.state;
    const building = LOTS.find((l) => st.lots[l.id].owned && !st.lots[l.id].opened) || (LOTS.some((l) => st.lots[l.id].opened) ? null : LOTS[0]);
    if (building) {
      const s = st.lots[building.id];
      const list = [{ t: 'Comprar o primeiro terreno', done: s.owned }];
      for (const step of STEPS) list.push({ t: step.label, done: !!s[step.key], active: s.job?.key === step.key });
      return { title: building === LOTS[0] && !s.opened ? 'Primeiros passos' : `Obra: ${building.name}`, list, focus: building.id };
    }
    const opened = LOTS.filter((l) => st.lots[l.id].opened);
    const owned = LOTS.filter((l) => st.lots[l.id].owned);
    const maxLevel = Math.max(...LOTS.map((l) => (st.lots[l.id].opened ? st.lots[l.id].level : 0)));
    const list = [
      { t: 'Receber 3 partidas', done: st.stats.matches >= 3 },
      { t: 'Colocar um banco e uma árvore', done: st.items.some((i) => i.type === 'bench') && st.items.some((i) => i.type === 'tree') },
      { t: `Alcançar ★ ${LEVELS[2].rep} de reputação`, done: st.rep >= LEVELS[2].rep },
      { t: 'Melhorar para Campo de Bairro', done: maxLevel >= 2 },
      { t: 'Ter uma barraquinha de lanche', done: st.items.some((i) => i.type === 'snack') },
      { t: 'Comprar um segundo terreno', done: owned.length >= 2 },
      { t: 'Ter 2 campos funcionando', done: opened.length >= 2 },
      { t: 'Iluminar um campo para jogos à noite', done: LOTS.some((l) => this.g.construction.lotLit(l.id)) },
      { t: `Chegar ao nível Society (★ ${LEVELS[3].rep})`, done: maxLevel >= 3 },
      { t: 'Comprar o Terreno Grande', done: st.lots.D.owned },
      { t: 'Ter 3 campos funcionando', done: opened.length >= 3 },
      { t: 'Contratar um zelador', done: LOTS.some((l) => this.g.staff.has(l.id, 'zelador')) },
      { t: 'Fechar um contrato de patrocínio', done: (st.sponsors || []).length > 0 },
      { t: 'Organizar um campeonato', done: (st.tournaments || []).some((t) => t.status === 'fim') },
      { t: 'Fazer um evento especial', done: (st.stats.events || 0) > 0 },
      { t: 'Abrir uma Loja do clube', done: st.items.some((i) => i.type === 'store') },
      { t: 'Ter R$ 50.000 em caixa', done: st.money >= 50000 },
      { t: 'Construir o Complexo Esportivo', done: LOTS.some((l) => st.lots[l.id].level >= 4) },
      { t: 'Inaugurar a Arena Profissional', done: LOTS.some((l) => st.lots[l.id].level >= 5) },
      { t: 'Abrir uma filial em outra cidade', done: (st.unlockedCities || []).length > 1 },
    ];
    const pending = list.filter((x) => !x.done).slice(0, 3);
    const doneCount = list.length - list.filter((x) => !x.done).length;
    return { title: `Objetivos · ${doneCount}/${list.length}`, list: pending.length ? pending : [{ t: 'Todos os objetivos concluídos! 🏆', done: true }], focus: null };
  }
  missionsHtml() {
    const P = this.g.progress;
    if (!P) return '';
    const row = (m) => `<div class="mis ${m.done ? 'done' : ''}"><div class="row between"><span>${m.done ? '✅' : '🎯'} ${m.text}</span><b>${m.money ? fmtMoney(Math.min(m.v, m.n)) : Math.min(m.v, m.n)}${m.money ? '' : '/' + m.n}</b></div><div class="mbar"><div style="width:${m.pct * 100}%"></div></div></div>`;
    const reqs = (this.g.state.requests || []).filter((r) => !r.done);
    return `<div class="mhead">Hoje</div>${P.missionView('day').map(row).join('')}
      <div class="mhead">Semana</div>${P.missionView('week').map(row).join('')}
      ${reqs.length ? `<div class="mhead">Pedidos de clientes</div>${reqs.map((r) => `<div class="mis req"><span>💬 <b>${r.who}:</b> ${r.text}</span><span class="muted small">até o dia ${r.until}</span></div>`).join('')}` : ''}`;
  }
  renderGoals() {
    const { title, list, focus } = this.goalsList();
    const firstOpen = list.findIndex((x) => !x.done);
    const opened = LOTS.some((l) => this.g.state.lots[l.id].opened);
    const tab = opened ? (this.goalTab || 'mis') : 'obj';
    const tabs = opened ? `<div class="gtabs"><button data-gtab="mis" class="${tab === 'mis' ? 'on' : ''}">Missões</button><button data-gtab="obj" class="${tab === 'obj' ? 'on' : ''}">${title}</button></div>` : '';
    if (tab === 'mis') {
      $('#hud-goals').innerHTML = `<div class="goals-head">${tabs}<button class="goals-toggle" title="Mostrar/ocultar">▾</button></div><ul><li style="display:block">${this.missionsHtml()}</li></ul>`;
      return;
    }
    $('#hud-goals').innerHTML = `<div class="goals-head">${tabs || `<b>${title}</b>`}<button class="goals-toggle" title="Mostrar/ocultar">▾</button></div>
      <ul>${list.map((x, i) => `<li class="${x.done ? 'done' : ''} ${i === firstOpen ? 'cur' : ''}" ${focus && i === firstOpen ? `data-focus="${focus}"` : ''}>
        <span class="chk">${x.done ? '✓' : x.active ? '⏳' : i === firstOpen ? '●' : '○'}</span>${x.t}</li>`).join('')}</ul>`;
  }

  // ---------- Avisos ----------
  toast(msg, kind = 'info', onClick = null) {
    const box = $('#toasts');
    if (!box) return;
    const el = document.createElement('div');
    el.className = 'toast ' + kind + (onClick ? ' click' : ''); el.textContent = msg;
    if (onClick) el.addEventListener('click', () => { onClick(); el.remove(); });
    box.appendChild(el);
    while (box.children.length > 4) box.firstChild.remove();
    setTimeout(() => el.classList.add('out'), 3600);
    setTimeout(() => el.remove(), 4200);
  }
  floatText(pos, text, cls = '') {
    const el = document.createElement('div');
    el.className = 'float ' + cls; el.textContent = text;
    $('#floats').appendChild(el);
    this.floats.push({ el, pos: pos.clone(), t: 0, life: cls === 'goal' ? 2.2 : 1.6 });
  }
  updateFloats(dt) {
    const cam = this.g.camera.cam, w = innerWidth, h = innerHeight;
    const v = new THREE.Vector3();
    this.floats = this.floats.filter((f) => {
      f.t += dt;
      if (f.t > f.life) { f.el.remove(); return false; }
      v.copy(f.pos); v.y += f.t * 1.2;
      v.project(cam);
      f.el.style.transform = `translate(${(v.x * 0.5 + 0.5) * w}px, ${(-v.y * 0.5 + 0.5) * h}px) translate(-50%, -50%)`;
      f.el.style.opacity = String(clamp(1.6 - (f.t / f.life) * 1.6, 0, 1));
      return true;
    });
  }

  // ---------- Painel ----------
  open(kind, id = null) {
    if (kind !== 'build' && this.g.construction.mode) this.g.construction.cancel();
    this.panel = { kind, id };
    this.panelEl.classList.remove('hidden');
    document.querySelectorAll('#dock [data-open]').forEach((b) => b.classList.toggle('on', b.dataset.open === kind));
    this.render();
    if (kind === 'agenda') $('.agrow.now', this.panelEl)?.scrollIntoView({ block: 'center' });
  }
  close() {
    this.panel = null;
    this.panelEl.classList.add('hidden');
    document.querySelectorAll('#dock [data-open]').forEach((b) => b.classList.remove('on'));
    if (this.g.selectedLot) this.g.select(null);
  }
  render() {
    if (!this.panel) return;
    const k = this.panel.kind;
    let html = '';
    if (k === 'lot') html = this.lotHtml(this.panel.id);
    else if (k === 'build') html = this.buildHtml();
    else if (k === 'land') html = this.landHtml();
    else if (k === 'agenda') html = this.agendaHtml();
    else if (k === 'events') html = this.g.events.panelHtml();
    else if (k === 'news') html = this.g.city.newsHtml();
    else if (k === 'team') html = this.g.club.panelHtml() + (this.g.state.team ? this.g.invest.teamHtml() + (this.g.vivo?.teamHtml() || '') : '') + `<div class="sec"><h3>Sócio-torcedor</h3>${this.g.socios.html()}</div>`;
    else if (k === 'manage') html = this.manageHtml();
    else if (k === 'item') html = this.itemHtml(this.panel.id);
    else if (k === 'camp') html = this.g.vivo.estadio.campHtml();
    else if (k === 'crest') html = this.g.vivo.club.crestEditorHtml();
    else if (k === 'mural') html = this.g.community.muralHtml(this.muralTab, this.muralLot);
    this.panelEl.innerHTML = `<button class="x" data-act="close" title="Fechar">✕</button>` + html;
    this.renderDynamic();
    this.fitPanel();
  }
  renderDynamic() {
    if (this.panel?.kind !== 'lot') return;
    const id = this.panel.id, st = this.g.state, s = st.lots[id];
    const el = $('#lp-dyn', this.panelEl);
    if (el) el.innerHTML = this.lotDynamicHtml(id);
    const pr = $('#lp-progress', this.panelEl);
    if (pr && s.job) {
      const p = clamp((this.g.time.now - s.job.start) / (s.job.end - s.job.start), 0, 1);
      pr.style.width = (p * 100).toFixed(1) + '%';
      const left = Math.max(0, Math.ceil(s.job.end - this.g.time.now));
      const lbl = $('#lp-progress-lbl', this.panelEl);
      if (lbl) lbl.textContent = `${Math.round(p * 100)}% · faltam ${left >= 60 ? Math.floor(left / 60) + 'h' + pad2(left % 60) : left + ' min'} de jogo`;
    }
  }
  lotHtml(id) {
    const def = LOT_BY_ID[id], st = this.g.state, s = st.lots[id], C = this.g.construction;
    const head = `<div class="ph"><div class="kicker">${def.where}</div><h2>${def.name}</h2>`;
    if (st.rival?.lot === id) {
      const P = this.g.progress;
      return `<div class="ph"><div class="kicker">Concorrente</div><h2>🥊 ${st.rival.name}</h2><div class="tag">Desde o dia ${st.rival.since}</div></div>
        <p class="muted">O rival cobra <b>${fmtMoney(st.rival.price)}/h</b> e tira clientes de você (cerca de 12% a menos, e mais se o seu preço for bem mais alto que o dele).</p>
        <div class="price-big">${fmtMoney(P.rivalCost())}</div>
        <button class="btn primary wide" data-act="buyrival" ${st.rep < 40 || st.money < P.rivalCost() ? 'disabled' : ''}>${st.rep < 40 ? '🔒 Precisa de ★ 40' : st.money < P.rivalCost() ? 'Dinheiro insuficiente' : 'Comprar o campo do rival'}</button>
        <div class="muted small" style="margin-top:6px">Você fica com o campo pronto, nível Campo de Bairro.</div>`;
    }
    if (!s.owned) {
      const locked = st.rep < def.rep;
      return `${head}<div class="tag">À venda · ${def.w} × ${def.d} m${def.big ? ' · campo grande' : ''}</div></div>
        <p class="muted">Terreno ${def.big ? 'grande, com espaço para um campo maior e mais jogadores' : 'vazio, cheio de mato e entulho'}. Depois de comprar, é só preparar o espaço e montar o campo.</p>
        <div class="price-big">${fmtMoney(def.price)}</div>
        <button class="btn primary wide" data-act="buy" ${locked || st.money < def.price ? 'disabled' : ''}>
          ${locked ? `🔒 Precisa de ★ ${def.rep}` : st.money < def.price ? 'Dinheiro insuficiente' : 'Comprar terreno'}</button>`;
    }
    if (!s.opened) {
      const next = C.nextStep(id);
      const steps = STEPS.map((step) => {
        const done = !!s[step.key];
        const cur = next && next.key === step.key;
        return `<li class="${done ? 'done' : ''} ${cur ? 'cur' : ''}"><span class="ic">${done ? '✓' : step.icon}</span><span class="t">${step.label}</span><span class="c">${step.cost ? fmtMoney(step.cost) : ''}</span></li>`;
      }).join('');
      let action = '';
      if (s.job) {
        const step = STEPS.find((x) => x.key === s.job.key);
        action = `<div class="job"><div class="job-t">${step.icon} ${step.label}…</div><div class="bar"><div id="lp-progress"></div></div><div class="muted small" id="lp-progress-lbl"></div>
          <div class="row gap"><button class="btn small" data-act="skipjob">⏭ Avançar até terminar</button></div></div>`;
      } else if (next) {
        const can = st.money >= next.cost;
        action = `<p class="muted">${next.desc}${next.duration ? ` Leva ${Math.round(next.duration / 60 * 10) / 10}h de jogo.` : ''}</p>
          <button class="btn primary wide" data-act="step" ${can ? '' : 'disabled'}>${next.icon} ${next.label}${next.cost ? ' — ' + fmtMoney(next.cost) : ''}</button>`;
      }
      return `${head}<div class="tag">Em obras</div></div><ol class="steps">${steps}</ol>${action}`;
    }
    const L = LEVELS[s.level];
    const up = C.upgradeInfo(id);
    const lit = C.lotLit(id);
    const days = WEEKDAYS.map((d, i) => `<button class="day ${s.days[i] ? 'on' : ''}" data-act="day" data-i="${i}">${d[0]}</button>`).join('');
    const upgrade = up ? `<div class="sec"><h3>Melhoria</h3>
        <div class="upcard ${up.def.locked ? 'locked' : ''}"><div class="uptitle">Nível ${up.level} · ${up.def.name}</div>
        <div class="feats">${up.def.features.map((f) => `<span>${f}</span>`).join('')}</div>
        ${up.def.locked ? '<div class="muted small">Disponível em uma próxima versão.</div>' : `<button class="btn primary wide" data-act="upgrade" ${up.reason ? 'disabled' : ''}>${up.reason ? up.reason + ' · ' : ''}Melhorar — ${fmtMoney(up.def.cost)}</button>`}</div></div>` : '';
    return `${head}<div class="tag lvl">Nível ${s.level} · ${L.name}</div></div>
      <div id="lp-dyn"></div>
      ${this.g.community.lotNote(id)}
      <div class="sec"><h3>Preço por hora</h3>
        <div class="stepper"><button data-act="price" data-v="-10">−</button><b>${fmtMoney(s.price)}</b><button data-act="price" data-v="10">+</button></div>
        <div class="muted small">Sugerido para este nível: ${fmtMoney(L.suggested * (def.big ? 1.5 : 1))}. Preço alto afasta clientes e reduz a satisfação.</div></div>
      <div class="sec"><h3>Funcionamento</h3>
        <div class="row between"><span>Abre</span><div class="stepper sm"><button data-act="open" data-v="-1">−</button><b>${pad2(s.openHour)}h</b><button data-act="open" data-v="1">+</button></div></div>
        <div class="row between"><span>Fecha</span><div class="stepper sm"><button data-act="closeh" data-v="-1">−</button><b>${pad2(s.closeHour)}h</b><button data-act="closeh" data-v="1">+</button></div></div>
        <div class="days">${days}</div>
        ${lit ? '<div class="muted small">💡 Campo iluminado: pode funcionar à noite.</div>' : `<div class="muted small">🌙 Sem iluminação: jogos só até ${NIGHT_START}h. Coloque 2 refletores ou melhore para Society.</div>`}
        <div class="row between"><span>Desconto para fixos</span><div class="stepper sm"><button data-act="disc" data-v="-5">−</button><b>${s.discount}%</b><button data-act="disc" data-v="5">+</button></div></div>
        <label class="switch"><input type="checkbox" data-act="active" ${s.active ? 'checked' : ''}><span>Aceitando novas reservas</span></label>
      </div>
      ${s.level >= 5 ? `<div class="sec"><h3>Arena</h3><div class="row between"><span>Ingresso dos jogos grandes</span><div class="stepper sm"><button data-act="aticket" data-v="-5">−</button><b>${fmtMoney(s.arenaTicket ?? 40)}</b><button data-act="aticket" data-v="5">+</button></div></div>
        <div class="muted small">Times grandes jogam aqui quarta 21h e domingo 16h (precisa de segurança). Aluguel de R$ 4.000 por jogo, mais ingressos, estacionamento e lanchonete.</div></div>` : ''}
      ${this.condHtml(id)}
      ${this.g.vivo?.lotHtml(id) || ''}
      ${this.g.invest.lotHtml(id)}
      ${this.staffHtml(id)}
      ${upgrade}
      <div class="sec foot"><span class="muted small">Valor do terreno: <b>${fmtMoney(C.lotValue(id))}</b></span><button class="btn small ghost" data-act="sell">Vender terreno</button></div>`;
  }
  condHtml(id) {
    const s = this.g.state.lots[id], c = Math.round(s.cond ?? 100);
    const col = c > 70 ? 'var(--green-2)' : c > 40 ? 'var(--gold)' : 'var(--red)';
    const label = c > 85 ? 'Impecável' : c > 70 ? 'Bom' : c > 40 ? 'Gasto' : 'Careca';
    return `<div class="sec"><h3>Gramado</h3><div class="row between"><span>${label}</span><b>${c}%</b></div>
      <div class="bar"><div style="height:100%;width:${c}%;background:${col};border-radius:6px"></div></div>
      <div class="row gap"><button class="btn small" data-act="repair" ${c >= 98 ? 'disabled' : ''}>🌱 Reformar — ${fmtMoney(this.g.construction.repairCost(id))}</button>
      <span class="muted small">${this.g.staff.has(id, 'zelador') ? '🧹 O zelador está cuidando.' : 'Cada jogo desgasta. Chuva desgasta mais.'}</span></div></div>`;
  }
  staffHtml(id) {
    const S = this.g.staff, st = this.g.state;
    const rows = Object.entries(STAFF_ROLES).map(([k, r]) => {
      const has = S.has(id, k);
      const who = has ? S.list(id).find((x) => x.role === k).name : '';
      const locked = !has && r.rep && st.rep < r.rep;
      return `<div class="staff ${has ? 'on' : ''}"><span class="ic">${r.icon}</span><div><b>${r.name}</b>${has ? ` · ${who}` : ''}<div class="muted small">${r.desc}</div></div>
        <button class="btn small ${has ? 'ghost' : 'primary'}" data-act="${has ? 'fire' : 'hire'}" data-role="${k}" ${locked ? 'disabled' : ''}>${has ? 'Dispensar' : locked ? `🔒 ★ ${r.rep}` : `${fmtMoney(r.wage)}/dia`}</button></div>`;
    }).join('');
    return `<div class="sec"><h3>Equipe deste campo</h3>${rows}</div>`;
  }
  chartHtml() {
    const hist = (this.g.state.history || []).slice(-7);
    if (!hist.length) return '<div class="muted small">O gráfico aparece depois do primeiro dia completo.</div>';
    const max = Math.max(1, ...hist.map((x) => Math.max(x.inc, x.exp)));
    const W = 300, H = 110, bw = W / 7;
    const bars = hist.map((x, i) => {
      const hi = Math.sqrt(x.inc / max) * (H - 20), he = Math.sqrt(x.exp / max) * (H - 20);
      const xx = i * bw + 6;
      return `<rect x="${xx}" y="${H - 14 - hi}" width="${bw / 2 - 5}" height="${hi}" rx="3" fill="#4caf6e"><title>Dia ${x.day}: +${fmtMoney(x.inc)}</title></rect>
        <rect x="${xx + bw / 2 - 4}" y="${H - 14 - he}" width="${bw / 2 - 5}" height="${he}" rx="3" fill="#d0705e"><title>Dia ${x.day}: −${fmtMoney(x.exp)}</title></rect>
        <text x="${xx + bw / 2 - 5}" y="${H - 2}" font-size="9" text-anchor="middle" fill="#6d7a6f">${x.day}</text>`;
    }).join('');
    const sum = hist.reduce((a, x) => a + x.inc - x.exp, 0);
    return `<svg viewBox="0 0 ${W} ${H}" class="chart">${bars}</svg>
      <div class="legend"><span class="lg" style="background:#4caf6e"></span>Receitas <span class="lg" style="background:#d0705e"></span>Despesas <span style="margin-left:auto">Semana: <b class="${sum >= 0 ? 'pos' : 'neg'}">${fmtMoney(sum)}</b></span></div>`;
  }
  lotDynamicHtml(id) {
    const st = this.g.state, s = st.lots[id], B = this.g.booking, t = this.g.time;
    const cur = B.current(id);
    const next = B.nextFor(id);
    let status;
    if (!s.active) status = `<div class="status off">🔴 Fechado para novas reservas</div>`;
    else if (cur) { const fans = this.g.customers.fansAt(id); status = `<div class="status live"><span class="pulse"></span>Em jogo: <b>${GROUPS[cur.type].icon} ${cur.name}</b> · ${cur.score[0]} x ${cur.score[1]}${fans ? ` · 📣 ${fans} na torcida` : ''}</div>`; }
    else status = `<div class="status">⚪ Livre agora${next ? ` · próxima: <b>${pad2(next.hour)}h</b> ${GROUPS[next.type].icon} ${next.name}` : ''}</div>`;
    const wd = t.weekday;
    const cells = [];
    for (let h = s.openHour; h < s.closeHour; h++) {
      const b = B.bookingAt(id, t.day, h);
      let cls = 'free', icon = '', title = `${pad2(h)}h — livre`;
      if (b) {
        cls = b.status === 'playing' ? 'playing' : b.status === 'done' ? 'done' : 'booked';
        icon = GROUPS[b.type].icon;
        title = `${pad2(h)}h — ${b.name} (${GROUPS[b.type].name})${b.recurring ? ' · fixo' : ''} · ${fmtMoney(b.price)}`;
        if (b.recurring) cls += ' rec';
      } else if (!B.canHost(id, h, wd)) { cls = 'dark'; title = `${pad2(h)}h — indisponível`; }
      if (h === t.hour) cls += ' now';
      cells.push(`<div class="cell ${cls}" title="${title}"><span class="h">${h}</span><span class="i">${icon}</span></div>`);
    }
    const todays = B.todayFor(id);
    const earned = todays.filter((b) => b.status !== 'booked').reduce((a, b) => a + b.price, 0);
    return `${status}<div class="sec"><h3>Agenda de hoje <span class="muted small">· ${todays.length} reservas · ${fmtMoney(earned)} recebidos</span></h3><div class="agenda">${cells.join('')}</div>
      <div class="legend"><span class="lg booked"></span>Reservado <span class="lg playing"></span>Jogando <span class="lg done"></span>Concluído <span class="lg rec"></span>Fixo</div></div>`;
  }
  buildHtml() {
    const st = this.g.state;
    const cards = Object.entries(ITEMS).map(([k, it]) => {
      const locked = it.rep && st.rep < it.rep;
      return `<button class="item-card ${locked ? 'locked' : ''}" data-act="place" data-type="${k}" ${locked ? 'disabled' : ''} title="${it.desc || ''}">
        <span class="ic">${it.icon}</span><span class="nm">${it.name}</span><span class="pr">${locked ? `🔒 ★ ${it.rep}` : fmtMoney(it.cost)}</span></button>`;
    }).join('');
    const anyOwned = LOTS.some((l) => st.lots[l.id].owned && st.lots[l.id].cleared);
    return `<div class="ph"><div class="kicker">Modo construção</div><h2>Construir</h2></div>
      <p class="muted small">${anyOwned ? 'Escolha um item e clique no seu terreno. A prévia fica verde quando o lugar é válido.' : 'Compre e limpe um terreno para começar a decorar. As obras do campo ficam no painel do terreno (clique nele).'}</p>
      <div class="items">${cards}</div>
      <div class="row gap"><button class="btn small ghost" data-act="pickmove">✥ Mover itens</button><button class="btn small ghost" data-act="demolish">🧨 Remover itens (devolve 50%)</button></div>`;
  }
  landHtml() {
    const st = this.g.state;
    const rows = LOTS.map((def) => {
      const s = st.lots[def.id];
      const status = s.owned ? (s.opened ? `<span class="pill green">Seu · Nível ${s.level}</span>` : '<span class="pill amber">Seu · em obras</span>')
        : st.rep < def.rep ? `<span class="pill gray">🔒 ★ ${def.rep}</span>` : `<span class="pill">À venda</span>`;
      return `<div class="land" data-act="focus" data-id="${def.id}">
        <div class="land-top"><b>${def.name}</b>${status}</div>
        <div class="muted small">${def.where}</div>
        <div class="land-bot"><span>${def.w} × ${def.d} m</span><span>${s.owned ? 'Vale ' + fmtMoney(this.g.construction.lotValue(def.id)) : fmtMoney(def.price)}</span></div></div>`;
    }).join('');
    const cities = Object.entries(CITIES).map(([k, c]) => {
      const here = st.city === k, owned = st.unlockedCities.includes(k), locked = !owned && st.rep < c.rep;
      return `<div class="land ${here ? 'here' : ''}"><div class="land-top"><b>${c.icon} ${c.name}</b>${here ? '<span class="pill green">Você está aqui</span>' : owned ? '<span class="pill">Filial</span>' : locked ? `<span class="pill gray">🔒 ★ ${c.rep}</span>` : `<span class="pill amber">${fmtMoney(c.cost)}</span>`}</div>
        <div class="muted small">${c.desc}</div>${here ? '' : `<button class="btn small ${owned ? '' : 'primary'}" data-act="city" data-id="${k}" ${locked ? 'disabled' : ''} style="margin-top:6px">${owned ? 'Viajar para cá' : 'Abrir filial'}</button>`}</div>`;
    }).join('');
    const other = this.g.otherCitiesIncome();
    return `<div class="ph"><div class="kicker">Mercado imobiliário · ${CITIES[st.city].name}</div><h2>Terrenos</h2></div>
      <div class="sec" style="border:0;margin-top:0;padding-top:0"><h3>Cidades</h3>${cities}
      <div class="muted small" style="margin-top:6px">Só a cidade onde você está funciona ao vivo. As outras são tocadas por um administrador${other ? ` e rendem cerca de <b>${fmtMoney(other)}</b> por dia` : ''}.</div></div>
      <div class="sec"><h3>Terrenos desta cidade</h3></div>
      <p class="muted small">Terrenos valorizam com a sua reputação e com o que você constrói neles. Clique para ver no mapa.</p>${rows}`;
  }
  manageHtml() {
    const st = this.g.state, E = this.g.economy;
    const table = (l, title) => {
      if (!l) return `<div class="fin"><h4>${title}</h4><div class="muted small">Sem dados ainda.</div></div>`;
      const inc = Object.entries(l.income).map(([k, v]) => `<div class="fr"><span>${LEDGER_LABELS[k] || k}</span><span class="pos">+${fmtMoney(v)}</span></div>`).join('');
      const exp = Object.entries(l.expense).map(([k, v]) => `<div class="fr"><span>${LEDGER_LABELS[k] || k}</span><span class="neg">−${fmtMoney(v)}</span></div>`).join('');
      const t = E.totals(l);
      return `<div class="fin"><h4>${title}</h4>${inc}${exp}${!inc && !exp ? '<div class="muted small">Nada ainda.</div>' : ''}
        <div class="fr total"><span>Saldo</span><span class="${t.inc - t.exp >= 0 ? 'pos' : 'neg'}">${fmtMoney(t.inc - t.exp)}</span></div></div>`;
    };
    const daily = E.dailyCosts();
    const rec = st.recurring.map((r) => `<div class="fr"><span>${GROUPS[r.type].icon} ${r.name}</span><span class="muted">${WEEKDAYS[r.weekday]} ${pad2(r.hour)}h · ${LOT_BY_ID[r.lot].name}</span></div>`).join('');
    const saved = this.g.save.lastSave ? this.g.save.lastSave.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' }) : '—';
    const tab = this.manageTab || 'resumo';
    const tabs = [['resumo', '📊 Resumo'], ['patroc', '🤝 Patrocínios'], ['mkt', '📣 Marketing'], ['bairro', '🏘️ Bairro'], ['clube', '🛡️ Clube']]
      .map(([k, l]) => `<button class="seg ${tab === k ? 'on' : ''}" data-act="mtabg" data-tab="${k}">${l}</button>`).join('');
    const V = this.g.vivo;
    let body = '';
    if (tab === 'resumo') body = `
      <div class="sec"><h3>Reputação</h3><div class="rep-big"><span>${stars(st.rep)}</span><b>${Math.floor(st.rep)}</b><span class="muted small">/ 100</span></div>
        <div class="muted small">Sobe com clientes satisfeitos: campo melhor, decoração e preço justo.</div></div>
      <div class="sec"><h3>Últimos 7 dias</h3>${this.chartHtml()}</div>
      <div class="sec"><h3>Finanças</h3><div class="fin-grid">${table(st.ledger.today, 'Hoje')}${table(st.ledger.yesterday, 'Ontem')}</div>
        <div class="muted small">Custos fixos à meia-noite: manutenção ${fmtMoney(daily.maint)} · limpeza e decoração ${fmtMoney(daily.clean)} · funcionários ${fmtMoney(this.g.staff.wages())}</div></div>
      <div class="sec"><h3>Números</h3><div class="stats">
        <div><b>${st.stats.matches}</b><span>partidas</span></div><div><b>${st.stats.goals}</b><span>gols</span></div>
        <div><b>${st.stats.customers}</b><span>clientes</span></div><div><b>${fmtMoney(st.stats.revenue)}</b><span>faturado</span></div></div></div>
      <div class="sec"><h3>Conquistas (${(st.achievements || []).length}/${ACHIEVEMENTS.length})</h3><div class="medals">${ACHIEVEMENTS.map((a) => `<div class="medal ${(st.achievements || []).includes(a.id) ? 'on' : ''}" title="${a.name}: ${a.desc}"><span>${a.icon}</span><small>${a.name}</small></div>`).join('')}</div></div>`;
    else if (tab === 'patroc') body = `<div class="sec"><h3>Placas de patrocínio</h3>${this.sponsorHtml()}</div>${V?.manageHtml(['spons'], '💼 Patrocínios especiais') || ''}`;
    else if (tab === 'mkt') body = `${this.g.invest.manageHtml()}<div class="sec"><h3>Sócio-torcedor</h3>${this.g.socios.html()}</div>`;
    else if (tab === 'bairro') body = `${V?.manageHtml(['amb', 'esc', 'festa', 'torc', 'neg'], '🏘️ Bairro e negócios') || ''}
      <div class="sec"><h3>🏛️ Prefeitura</h3>${this.g.cityhall.html()}</div>
      <div class="sec"><h3>⭐ Comunidade</h3>${this.g.community.html()}</div>
      <div class="sec"><h3>Clientes fixos (${st.recurring.length})</h3>${rec ? `<div class="scrollbox">${rec}</div>` : '<div class="muted small">Grupos satisfeitos podem virar clientes fixos semanais. Um desconto para fixos ajuda.</div>'}</div>`;
    else body = `<div class="sec"><h3>Seu clube</h3>${this.clubHtml()}</div>${V?.manageHtml(['legado'], '🏅 Legado') || ''}`;
    return `<div class="ph"><div class="kicker">Seu negócio</div><h2>Gestão</h2></div>
      <div class="segs" style="position:sticky;top:0;z-index:2;background:inherit;padding:4px 0">${tabs}</div>
      ${body}
      <div class="sec foot"><span class="muted small">💾 Salvo automaticamente · ${saved}</span>
        <div class="row gap"><button class="btn small" data-act="save">Salvar agora</button><button class="btn small ghost" data-act="newgame">Novo jogo</button></div></div>`;
  }
  // um escudo só para o jogo inteiro (o mesmo do CT, ônibus e monumentos)
  crest(club, size = 64) { return crestDataURL(club, size); }
  clubHtml() {
    const cl = this.g.state.club;
    const sw = (i) => CLUB_COLORS.map((c) => `<button class="sw ${cl.colors[i] === c ? 'on' : ''}" style="background:${c}" data-act="clubcolor" data-i="${i}" data-c="${c}"></button>`).join('');
    const stores = this.g.state.items.filter((it) => it.type === 'store').length;
    return `<div class="club"><button class="crestbtn" data-act="crestedit" title="Personalizar escudo"><img src="${this.crest(cl)}" alt="Escudo"><span class="pen">✏️</span></button><div style="flex:1"><input id="club-name" maxlength="22" value="${cl.name.replace(/"/g, '')}"><div class="muted small">${stores ? `👕 ${stores} loja(s) vendendo produtos do clube` : 'Construa uma Loja do clube (★ 20) para vender camisas com a sua marca.'}</div></div></div>
      <div class="muted small">Cor principal</div><div class="sws">${sw(0)}</div><div class="muted small">Cor secundária</div><div class="sws">${sw(1)}</div>`;
  }
  sponsorHtml() {
    const st = this.g.state, E = this.g.economy;
    const active = st.sponsors.map((x) => `<div class="sp on"><span class="dot" style="background:${x.color}"></span><b>${x.name}</b><span class="muted small">${LOT_BY_ID[x.lot].name} · ${x.daysLeft} dias</span><span class="pos">+${fmtMoney(x.daily)}/dia</span></div>`).join('');
    const anyOpen = LOTS.some((l) => st.lots[l.id].opened);
    const offers = E.sponsorOffers().map((sp) => {
      const locked = st.rep < sp.rep;
      return `<div class="sp"><span class="dot" style="background:${sp.color}"></span><b>${sp.name}</b><span class="muted small">${sp.days} dias</span>
        <button class="btn small ${locked ? 'ghost' : 'primary'}" data-act="sponsor" data-id="${sp.id}" ${locked || !anyOpen ? 'disabled' : ''}>${locked ? `🔒 ★ ${sp.rep}` : `+${fmtMoney(sp.daily)}/dia`}</button></div>`;
    }).join('');
    return `${active || '<div class="muted small">Nenhum patrocinador ainda. Empresas do bairro pagam por dia para ter uma placa no seu campo.</div>'}
      ${offers ? `<div class="muted small" style="margin:8px 0 4px">Propostas</div>${offers}` : ''}`;
  }
  itemHtml(id) {
    const it = this.g.state.items.find((x) => x.id === id);
    if (!it) return '<p class="muted">Item removido.</p>';
    const d = ITEMS[it.type];
    return `<div class="ph"><div class="kicker">${LOT_BY_ID[it.lot].name}</div><h2>${d.icon} ${d.name}</h2></div>
      <p class="muted small">${d.desc || 'Deixa o lugar mais agradável e aumenta a satisfação dos clientes.'}</p>
      <div class="fr"><span>Manutenção diária</span><span>${fmtMoney(d.maint)}</span></div>
      <div class="row gap"><button class="btn small primary" data-act="moveitem">✥ Mover</button><button class="btn small" data-act="rotateitem">↻ Girar</button><button class="btn small ghost" data-act="removeitem">Remover (+${fmtMoney(d.cost * 0.5)})</button></div>`;
  }

  onPanelClick(e) {
    const a = e.target.closest('[data-act]');
    if (!a) return;
    const act = a.dataset.act, G = this.g, C = G.construction;
    if (G.cityhall.onAction(act, a)) { this.render(); return; }
    if (G.socios.onAction(act, a)) { this.render(); return; }
    if (G.invest.onAction(act, a, this.panel?.id)) { this.render(); return; }
    if (G.vivo?.onAction(act, a, this.panel?.id)) { this.render(); return; }
    if (this.panel?.kind === 'events' && G.events.onAction(act, a)) { this.render(); return; }
    if (this.panel?.kind === 'team' && G.club.onAction(act, a)) { this.render(); return; }
    if (act === 'buyrival') { G.progress.buyRival(); this.render(); return; }
    const id = this.panel?.id;
    const s = id && G.state.lots[id];
    switch (act) {
      case 'close': this.close(); break;
      case 'mtab': this.muralTab = a.dataset.tab; this.render(); break;
      case 'mtabg': this.manageTab = a.dataset.tab; this.render(); this.panelEl.scrollTop = 0; break;
      case 'openmural': this.muralLot = null; this.open('mural'); break;
      case 'buy': C.buyLot(id); break;
      case 'step': C.doStep(id); break;
      case 'skipjob': if (s?.job) G.time.skipTo(s.job.end + 1); break;
      case 'upgrade': C.upgrade(id); break;
      case 'repair': C.repair(id); break;
      case 'aticket': s.arenaTicket = clamp((s.arenaTicket ?? 40) + +a.dataset.v, 10, 200); this.render(); break;
      case 'hire': G.staff.hire(id, a.dataset.role); break;
      case 'fire': if (confirm('Dispensar este funcionário?')) G.staff.fire(id, a.dataset.role); break;
      case 'sell': {
        if (confirm(`Vender ${LOT_BY_ID[id].name} por ${fmtMoney(C.lotValue(id))}? Tudo que foi construído nele será perdido.`)) { C.sellLot(id); this.render(); }
        break;
      }
      case 'price': s.price = clamp(s.price + +a.dataset.v, 10, 2000); this.render(); break;
      case 'open': s.openHour = clamp(s.openHour + +a.dataset.v, 6, s.closeHour - 1); this.afterHours(id, +a.dataset.v < 0); break;
      case 'closeh': if (+a.dataset.v > 0 && s.closeHour >= 22 && !G.cityhall.has('noturno')) { this.toast('Para abrir depois das 22h, peça o Alvará noturno (Gestão → Prefeitura)', 'warn'); break; }
        s.closeHour = clamp(s.closeHour + +a.dataset.v, s.openHour + 1, 24); this.afterHours(id, +a.dataset.v > 0); break;
      case 'disc': s.discount = clamp(s.discount + +a.dataset.v, 0, 50); this.render(); break;
      case 'day': s.days[+a.dataset.i] = !s.days[+a.dataset.i]; this.afterHours(id, s.days[+a.dataset.i]); break;
      case 'active': s.active = a.checked; if (s.active) G.booking.refill(id); this.renderDynamic(); break;
      case 'agday': this.agendaDay = +a.dataset.d; this.agendaSel = null; this.render(); break;
      case 'agsel': this.agendaSel = +a.dataset.b; this.render(); break;
      case 'agcancel': if (confirm('Cancelar esta reserva? Os clientes não vão gostar (−1 de reputação).')) { G.booking.cancel(+a.dataset.b); this.agendaSel = null; this.render(); } break;
      case 'agfocus': { const lot = a.dataset.id; this.close(); G.select(lot, true); break; }
      case 'place': C.startPlace(a.dataset.type); if (this.touchUI() && C.mode) { this.panel = null; this.panelEl.classList.add('hidden'); document.querySelectorAll('#dock [data-open]').forEach((b) => b.classList.remove('on')); } break;
      case 'demolish': C.startDemolish(); break;
      case 'pickmove': C.startPickMove(); break;
      case 'moveitem': this.panel = null; this.panelEl.classList.add('hidden'); C.startMove(id); break;
      case 'focus': G.select(a.dataset.id, true); break;
      case 'save': G.saveNow(true); break;
      case 'clubcolor': G.state.club.colors[+a.dataset.i] = a.dataset.c; this.clubChanged(); break;
      case 'city': if (confirm(G.state.unlockedCities.includes(a.dataset.id) ? 'Viajar para esta cidade?' : 'Abrir uma filial nesta cidade?')) G.goToCity(a.dataset.id); break;
      case 'sponsor': G.economy.acceptSponsor(a.dataset.id); this.render(); break;
      case 'newgame': if (confirm('Começar um novo jogo? O progresso atual será apagado.')) G.newGame(); break;
      case 'removeitem': C.removeItem(id); this.close(); break;
      case 'rotateitem': {
        const it = G.state.items.find((x) => x.id === id);
        if (!it) break;
        const old = it.rot;
        it.rot = (it.rot + 1) % 4;
        const [w, d] = [ITEMS[it.type].w, ITEMS[it.type].d];
        if (w !== d && !C.areaFree(LOT_BY_ID[it.lot], it.x, it.z, ...(it.rot % 2 ? [d, w] : [w, d]), G.state.lots[it.lot].level, it.id)) { it.rot = old; this.toast('Sem espaço para girar', 'warn'); break; }
        G.terrain.removeItemMesh(it.id); G.terrain.addItemMesh(it);
        break;
      }
    }
  }
  afterHours(id, expanded) {
    if (expanded) this.g.booking.refill(id); else this.g.booking.prune(id);
    this.render();
  }
  agendaHtml() {
    const G = this.g, st = G.state, t = G.time, B = G.booking;
    const lots = LOTS.filter((l) => st.lots[l.id].opened);
    if (!lots.length) return `<div class="ph"><div class="kicker">Reservas</div><h2>Agenda</h2></div><p class="muted">Abra seu primeiro campo para começar a receber reservas.</p>`;
    const off = this.agendaDay || 0;
    const day = t.day + off;
    const wd = (day - 1) % 7;
    const tabs = [0, 1, 2].map((o) => {
      const d = t.day + o, w = WEEKDAYS[(d - 1) % 7];
      const n = st.bookings.filter((b) => b.day === d).length;
      const wx = WEATHER[G.weather.forDay(d)];
      return `<button class="agtab ${o === off ? 'on' : ''}" data-act="agday" data-d="${o}" title="${wx.name}"><b>${wx.icon} ${o === 0 ? 'Hoje' : o === 1 ? 'Amanhã' : w}</b><span>${w} · dia ${d}</span><i>${n}</i></button>`;
    }).join('');
    const minH = Math.min(...lots.map((l) => st.lots[l.id].openHour));
    const maxH = Math.max(...lots.map((l) => st.lots[l.id].closeHour));
    let rows = '';
    for (let h = minH; h < maxH; h++) {
      const past = off === 0 && h < t.hour;
      rows += `<div class="agrow ${off === 0 && h === t.hour ? 'now' : ''} ${past ? 'past' : ''}"><span class="agh">${pad2(h)}h</span>`;
      for (const l of lots) {
        const b = B.bookingAt(l.id, day, h);
        if (b) {
          const g = GROUPS[b.type];
          rows += `<button class="agcell ${b.status} ${b.recurring ? 'rec' : ''} ${this.agendaSel === b.id ? 'sel' : ''}" data-act="agsel" data-b="${b.id}" title="${b.name} · ${g.name} · ${fmtMoney(b.price)}"><span>${g.icon}</span><em>${b.name}</em><u>${b.status === 'playing' ? b.score[0] + 'x' + b.score[1] : fmtMoney(b.price)}</u></button>`;
        } else {
          const ok = B.canHost(l.id, h, wd);
          rows += `<div class="agcell ${ok ? 'free' : 'dark'}">${ok ? '' : '—'}</div>`;
        }
      }
      rows += '</div>';
    }
    const dayB = st.bookings.filter((b) => b.day === day && lots.some((l) => l.id === b.lot));
    const total = dayB.reduce((a, b) => a + b.price, 0);
    let detail = '';
    const sel = this.agendaSel && st.bookings.find((b) => b.id === this.agendaSel && b.day === day);
    if (sel) {
      const g = GROUPS[sel.type];
      const stt = { booked: 'Reservado', playing: 'Jogando agora', done: 'Concluído' }[sel.status];
      detail = `<div class="agdetail"><div class="row between"><b>${g.icon} ${sel.name}</b><span class="pill ${sel.status === 'playing' ? 'green' : ''}">${stt}</span></div>
        <div class="fr"><span>${g.name} · ${sel.size} jogadores</span><span>${LOT_BY_ID[sel.lot].name}</span></div>
        <div class="fr"><span>${WEEKDAYS[(sel.day - 1) % 7]} às ${pad2(sel.hour)}h${sel.recurring ? ' · cliente fixo ⭐' : ''}</span><span><b>${fmtMoney(sel.price)}</b></span></div>
        ${sel.status === 'done' ? `<div class="fr"><span>Placar ${sel.score[0]} x ${sel.score[1]}</span><span>Satisfação ${sel.sat ?? '—'}%</span></div>` : ''}
        <div class="row gap">${sel.status === 'booked' ? `<button class="btn small ghost" data-act="agcancel" data-b="${sel.id}">Cancelar reserva</button>` : ''}<button class="btn small" data-act="agfocus" data-id="${sel.lot}">Ver o campo</button></div></div>`;
    }
    const recDay = st.recurring.filter((r) => r.weekday === wd).length;
    return `<div class="ph"><div class="kicker">Reservas por horário</div><h2>Agenda</h2></div>
      <div class="agtabs">${tabs}</div>
      <div class="agsum"><span><b>${dayB.length}</b> reservas</span><span><b>${fmtMoney(total)}</b> ${off === 0 ? 'no dia' : 'previstos'}</span><span><b>${recDay}</b> fixos</span></div>
      ${detail}
      <div class="aggrid" style="--cols:${lots.length}"><div class="agrow head"><span class="agh"></span>${lots.map((l) => `<span class="agcol">${l.name}<small>Nível ${st.lots[l.id].level}</small></span>`).join('')}</div>${rows}</div>
      <div class="legend"><span class="lg booked"></span>Reservado <span class="lg playing"></span>Jogando <span class="lg done"></span>Concluído <span class="lg rec"></span>Fixo <span class="lg dk"></span>Fechado ou sem luz</div>`;
  }
  // Assinatura do que está liberado no painel do campo (dinheiro, reputação, obra)
  lotSig(id) {
    const C = this.g.construction, st = this.g.state, s = st.lots[id], def = LOT_BY_ID[id];
    const up = C.upgradeInfo(id);
    const next = C.nextStep(id);
    return [s.owned, s.opened, s.level, !!s.job, up && up.reason, next && st.money >= next.cost, st.money >= def.price, st.rep >= def.rep,
      st.money >= C.repairCost(id), Math.floor(st.rep / 5)].join('|');
  }
  // Faixas de dinheiro para os outros painéis (evita redesenhar a cada centavo)
  affordSig() {
    const m = this.g.state.money;
    const marks = [45, 50, 80, 120, 160, 220, 450, 550, 650, 900, 1200, 4000, 5200, 3800, 16000, 24000, 60000, 90000];
    return marks.map((v) => (m >= v ? 1 : 0)).join('');
  }
  clubChanged() {
    for (const def of LOTS) if (this.g.state.lots[def.id].opened) this.g.terrain.rebuild(def.id);
    for (const it of this.g.state.items) if (it.type === 'store') { this.g.terrain.removeItemMesh(it.id); this.g.terrain.addItemMesh(it); }
    this.render();
  }
  photoMode(on) {
    document.body.classList.toggle('photo', on);
    $('#photo-bar').classList.toggle('hidden', !on);
    if (on) { this.close(); this.g.construction.cancel(); }
  }
  takePhoto() {
    const r = this.g.world.renderer;
    r.render(this.g.world.scene, this.g.camera.cam);
    const url = r.domElement.toDataURL('image/png');
    const a = document.createElement('a');
    a.href = url; a.download = `${this.g.state.club.name.replace(/\s+/g, '-')}-dia-${this.g.time.day}.png`;
    document.body.appendChild(a); a.click(); a.remove();
    const f = $('#flash'); f.classList.remove('go'); void f.offsetWidth; f.classList.add('go');
    const tip = $('#photo-bar .muted'); const old = tip.textContent; tip.textContent = '✔ Foto salva na pasta de downloads'; setTimeout(() => { tip.textContent = old; }, 2500);
  }
  showModal(m) {
    // uma janela por vez: as outras esperam na fila
    if (this.modalOpen) { (this.modalQueue ||= []).push(m); return; }
    this.modalOpen = m;
    if (!this.modalPaused) { this.modalSpeed = this.g.time.speed; this.modalPaused = true; }
    if (this.g.time.speed) this.g.time.setSpeed(0);
    $('#modal .mcard').innerHTML = `<div class="micon">${m.icon || '📣'}</div><h2>${m.title}</h2><p>${m.text}</p><div class="mopts">${m.options.map((o, i) => `<button class="btn ${i === 0 ? 'primary' : ''}" data-opt="${i}">${o.label}</button>`).join('')}</div>`;
    $('#modal').classList.remove('hidden');
  }
  closeModal(i) {
    const m = this.modalOpen;
    $('#modal').classList.add('hidden');
    this.modalOpen = null;
    try { m?.options[i]?.act?.(); } catch (e) { console.error(e); }
    const next = this.modalQueue?.shift();
    if (next) { this.showModal(next); return; }
    this.modalPaused = false;
    if (this.modalSpeed) this.g.time.setSpeed(this.modalSpeed);
    this.g.emit('rep');
    if (this.panel) this.render();
  }
  // modo de toque só quando a pessoa está usando o dedo (no PC com mouse, clique direto coloca)
  touchUI() {
    const lp = this.g.lastPointer;
    if (lp) return lp !== 'mouse';
    return matchMedia('(pointer: coarse)').matches && !matchMedia('(any-pointer: fine)').matches;
  }
  // o painel termina acima da barra de baixo, para tudo ficar rolável e clicável
  fitPanel() {
    const p = this.panelEl;
    if (!p || p.classList.contains('hidden')) return;
    const z = parseFloat(getComputedStyle(p).zoom) || 1;
    const vh = window.visualViewport?.height || innerHeight;
    const pr = p.getBoundingClientRect(), top = pr.top;
    let bottom = vh - 12;
    for (const sel of ['#dock', '#place-hint']) {
      const el = $(sel);
      if (!el || el.classList.contains('hidden')) continue;
      const r = el.getBoundingClientRect();
      // só conta o que fica embaixo do painel
      if (r.height && r.top > top + 60 && r.left < pr.right && r.right > pr.left) bottom = Math.min(bottom, r.top - 8);
    }
    const css = Math.max(140, (bottom - top)) / z;
    // navegadores que já escalam o tamanho junto com o zoom
    p.style.maxHeight = `${Math.round(css)}px`;
    const real = p.getBoundingClientRect();
    if (real.bottom > bottom + 4) p.style.maxHeight = `${Math.round(css * (bottom - top) / Math.max(1, real.height))}px`;
  }
  showPlaceHint() {
    const m = this.g.construction.mode;
    const el = $('#place-hint');
    if (!m) return;
    if (m.kind === 'pickmove') {
      el.innerHTML = `<span>✥ ${this.touchUI() ? 'Toque' : 'Clique'} no objeto que quer mudar de lugar</span><button class="btn small" data-act="cancel">Concluir</button>`;
      el.classList.remove('hidden'); this.fitPanel(); return;
    }
    const price = m.moveId ? 'mudando de lugar' : fmtMoney(ITEMS[m.type]?.cost || 0);
    if (this.touchUI() && m.kind === 'place') {
      const it = ITEMS[m.type], info = this.g.construction.ghostInfo;
      const ok = info ? info.ok : true;
      el.innerHTML = `<span>${it.icon} <b>${it.name}</b> · ${price}</span>
        <span class="muted small">${ok ? 'Toque no mapa para escolher o lugar' : '⚠️ ' + (info?.reason || '')}</span>
        ${m.moveId ? '' : '<button class="btn small" data-act="list">📋 Lista</button>'}<button class="btn small" data-act="rotate">↻ Girar</button>
        <button class="btn small primary" data-act="confirm" ${ok ? '' : 'disabled'}>✔ ${m.moveId ? 'Mover para cá' : 'Colocar'}</button><button class="btn small ghost" data-act="cancel">✕</button>`;
      el.classList.remove('hidden');
      return;
    }
    if (m.kind === 'demolish') el.innerHTML = `<span>🧨 Clique em um item para remover</span><button class="btn small" data-act="cancel">Concluir</button>`;
    else {
      const it = ITEMS[m.type];
      el.innerHTML = `<span>${it.icon} <b>${it.name}</b> · ${price}</span><span class="muted small">${m.moveId ? 'Clique no novo lugar · R gira · Esc desiste' : 'Clique para posicionar · R gira · Esc sai'}</span>
        <button class="btn small" data-act="rotate">↻ Girar</button><button class="btn small ghost" data-act="cancel">${m.moveId ? 'Desistir' : 'Concluir'}</button>`;
    }
    el.classList.remove('hidden');
    this.fitPanel();
  }
  hidePlaceHint() { $('#place-hint')?.classList.add('hidden'); this.fitPanel(); }

  update(dt) {
    this.updateFloats(dt);
    this.tick -= dt;
    if (this.tick <= 0) {
      this.tick = 0.25;
      this.updateHud();
      this._gT = (this._gT || 0) + 1;
      if (this._gT % 4 === 0 && (this.goalTab || 'mis') === 'mis') this.renderGoals();
      this.renderDynamic();
      if (this.panel?.kind === 'lot') {
        const s = this.g.state.lots[this.panel.id];
        const btn = $('[data-act="step"]', this.panelEl);
        if (btn) { const n = this.g.construction.nextStep(this.panel.id); btn.disabled = !n || this.g.state.money < n.cost; }
        // redesenha quando muda o que o jogador pode pagar ou desbloquear
        const sig = this.lotSig(this.panel.id);
        if (sig !== this._lotSig) { this._lotSig = sig; this.render(); }
      } else if (this.panel && this.panel.kind !== 'agenda' && document.activeElement?.id !== 'club-name') {
        const sig = this.panel.kind + ':' + Math.floor(this.g.state.rep) + ':' + this.affordSig();
        if (sig !== this._panelSig) { const first = this._panelSig === undefined || !this._panelSig.startsWith(this.panel.kind + ':'); this._panelSig = sig; if (!first) this.render(); }
      }
    }
  }
}
