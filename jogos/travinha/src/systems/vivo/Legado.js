// Fim de jogo: marcos de legado (com prêmio e monumento na Alameda do Legado) e o megaprojeto Estádio do Clube
import * as THREE from 'three';
import { LOTS, LOT_BY_ID } from '../../config.js';
import { rand, pick, clamp, fmtMoney } from '../../utils.js';
import { box, cyl, mk, mat, canvasTex } from '../../world/Builders.js';
import { lotLayout } from '../../world/TerrainSystem.js';
import { news } from './util.js';
import { crestTex } from './Crest.js';

const MARCOS = [
  { id: 'titulo', name: 'Primeiro título', desc: 'Ganhe um campeonato ou uma copa.', prize: 5000, rep: 2, ok: (g) => (g.state.stats.titles || 0) >= 1, mon: 'placa' },
  { id: 'clube', name: 'Fundar o clube', desc: 'Crie o seu time.', prize: 3000, rep: 1, ok: (g) => !!g.state.team, mon: 'escudo' },
  { id: 'arena', name: 'Arena no bairro', desc: 'Tenha um campo nível 5.', prize: 20000, rep: 3, ok: (g) => LOTS.some((l) => g.state.lots[l.id].level >= 5), mon: 'coluna' },
  { id: 'cria', name: 'Revelar uma cria', desc: 'Venda um aluno da escolinha para um clube grande.', prize: 8000, rep: 2, ok: (g) => (g.state.vivo?.esc?.crias || []).length >= 1, mon: 'bola' },
  { id: 'ct', name: 'CT de elite', desc: 'Leve o CT ao nível máximo.', prize: 15000, rep: 3, ok: (g) => (g.state.team?.ct || 0) >= 3, mon: 'coluna' },
  { id: 'copa', name: 'Campeão estadual', desc: 'Ganhe a Copa Estadual com o clube.', prize: 30000, rep: 4, ok: (g) => (g.state.vivo?.clube?.titles || 0) >= 1, mon: 'taca' },
  { id: 'elite', name: 'Clube na Elite', desc: 'Suba o clube até a primeira divisão.', prize: 60000, rep: 6, ok: (g) => g.state.team?.division === 1, mon: 'estatua' },
  { id: 'imperio', name: 'Império dos campos', desc: 'Tenha os 5 terrenos funcionando.', prize: 40000, rep: 4, ok: (g) => LOTS.every((l) => g.state.lots[l.id].opened), mon: 'coluna' },
  { id: 'nacional', name: 'Marca nacional', desc: 'Feche um patrocínio com empresa nacional.', prize: 25000, rep: 3, ok: (g) => ['camisa', 'naming', 'bar'].some((k) => g.state.vivo?.spons?.[k]?.tier === 'nacional'), mon: 'placa' },
  { id: 'milhao', name: 'Primeiro milhão', desc: 'Junte R$ 1.000.000 em caixa.', prize: 0, rep: 5, ok: (g) => g.state.money >= 1000000, mon: 'estatua' },
];
const FASES = [
  { name: 'Cobertura total', cost: 150000, desc: 'Teto em todas as arquibancadas: chuva não espanta o público.' },
  { name: 'Anel superior', cost: 300000, desc: 'Mais um andar de arquibancada em volta do campo.' },
  { name: 'Telão gigante e fachada de LED', cost: 200000, desc: 'Fachada iluminada à noite e telão maior.' },
  { name: 'Calçada da fama', cost: 120000, desc: 'Estrelas na calçada com os ídolos do clube e museu na entrada.' },
];

export class Legado {
  constructor(game) {
    this.game = game; this.key = 'legado';
    this.mon = null; this.stad = null;
    game.on('day', () => this.check());
    game.on('bookingStart', (b) => this.bonus(b));
  }
  get st() { const v = this.game.state.vivo; return (v.legado ||= { done: [], fases: 0 }); }
  home() { const s = this.game.state; return LOTS.filter((l) => s.lots[l.id].opened && s.lots[l.id].level >= 5).sort((a, b) => s.lots[b.id].invested - s.lots[a.id].invested)[0] || null; }
  check() {
    const S = this.st, G = this.game;
    for (const m of MARCOS) {
      if (S.done.includes(m.id) || !m.ok(G)) continue;
      S.done.push(m.id);
      if (m.prize) G.economy.earn(m.prize, 'awards');
      G.state.rep = clamp(G.state.rep + m.rep, 0, 100);
      G.ui.toast(`🏅 Legado: ${m.name}! ${m.prize ? `+${fmtMoney(m.prize)} ` : ''}+${m.rep} de reputação. Um monumento foi erguido na Alameda do Legado.`, 'good');
      news(G, `🏅 ${m.name}`, `${m.desc} O bairro inaugurou um monumento na Alameda do Legado.`);
      this.mkey = '';
      break; // um por dia, para cada conquista ter o seu momento
    }
  }
  // fases do estádio rendem mais nos jogos grandes da arena
  bonus(b) {
    const S = this.st, h = this.home();
    if (b.kind === 'grande' && h && b.lot === h.id && S.fases) this.game.economy.earn(Math.round(b.price * 0.15 * S.fases), 'bigrent');
  }
  buyFase() {
    const S = this.st, f = FASES[S.fases], h = this.home();
    if (!f || !h) return;
    if (!this.game.economy.spend(f.cost, 'build')) return;
    S.fases++;
    this.game.state.rep = clamp(this.game.state.rep + 3, 0, 100);
    this.game.ui.toast(`🏟️ Estádio do clube: ${f.name} concluída!`, 'good');
    news(this.game, `🏟️ Obra no estádio: ${f.name}`, f.desc);
    this.skey = '';
  }
  // ---------- monumentos na Alameda do Legado (entre o Lote da Esquina e o Lote do Bairro) ----------
  drawMon() {
    const S = this.st, G = this.game;
    const key = S.done.join() + G.state.club.name + G.state.club.colors.join();
    if (key === this.mkey) return;
    this.mkey = key;
    if (this.mon) this.mon.removeFromParent();
    const g = new THREE.Group(); this.mon = g; G.world.scene.add(g);
    if (!S.done.length) return;
    const x = -13.5;
    const path = mk(new THREE.BoxGeometry(1.6, 0.06, 18), mat('#d8cfbd'), false, true); path.position.set(x, 0.05, -15.5); g.add(path);
    S.done.forEach((id, i) => {
      const m = MARCOS.find((k) => k.id === id); if (!m) return;
      const z = -7.2 - i * 2.1, p = new THREE.Group(); p.position.set(x, 0.05, z); g.add(p);
      p.add(box(0.9, 0.5, 0.9, '#9aa0a6', 0, 0.25, 0));
      const gold = mat('#f2c230');
      if (m.mon === 'taca') { p.add(cyl(0.12, 0.2, 0.3, 8, '#f2c230', 0, 0.65, 0)); p.add(cyl(0.38, 0.15, 0.7, 10, '#f2c230', 0, 1.15, 0)); }
      else if (m.mon === 'estatua') { p.add(box(0.36, 0.7, 0.24, '#c9a14a', 0, 0.95, 0)); p.add(box(0.26, 0.26, 0.26, '#c9a14a', 0, 1.45, 0)); p.add(box(0.12, 0.5, 0.12, '#c9a14a', 0.22, 1.5, 0)).children.at(-1).rotation.z = -0.5; }
      else if (m.mon === 'bola') { const b = mk(new THREE.IcosahedronGeometry(0.4, 1), mat('#f5f5f5')); b.position.y = 0.95; p.add(b); }
      else if (m.mon === 'escudo') { const c = mk(new THREE.PlaneGeometry(0.9, 0.9), new THREE.MeshBasicMaterial({ map: crestTex(G.state, 128), transparent: true, side: THREE.DoubleSide }), false, false); c.position.y = 1.05; c.rotation.y = Math.PI / 2; p.add(c); }
      else if (m.mon === 'coluna') { p.add(cyl(0.18, 0.22, 1.4, 8, '#ecf0f1', 0, 1.2, 0)); p.add(box(0.5, 0.12, 0.5, '#ecf0f1', 0, 1.95, 0)); }
      else p.add(box(0.7, 0.5, 0.08, '#d4af37', 0, 0.8, 0));
      const t = canvasTex(256, 64, (c, w, h) => { c.fillStyle = '#2b1d12'; c.fillRect(0, 0, w, h); c.fillStyle = '#f4d03f'; c.font = 'bold 26px system-ui'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(m.name.toUpperCase(), w / 2, h / 2); });
      const pl = mk(new THREE.PlaneGeometry(0.85, 0.22), new THREE.MeshBasicMaterial({ map: t }), false, false); pl.position.set(0.46, 0.27, 0); pl.rotation.y = Math.PI / 2; p.add(pl);
    });
  }
  // ---------- fases do estádio do clube ----------
  drawStadium() {
    const S = this.st, h = this.home(), G = this.game;
    const key = `${h?.id}:${S.fases}:${G.state.club.colors.join()}`;
    if (key === this.skey) return;
    this.skey = key;
    if (this.stad) this.stad.removeFromParent();
    this.ledTex = null;
    if (!h || !S.fases) return;
    const g = new THREE.Group(); this.stad = g; G.world.scene.add(g);
    const L = lotLayout(h), [c1, c2] = G.state.club.colors;
    const back = L.m - 0.9, side = L.hw - L.hl - 1.4;
    if (S.fases >= 1) {
      const roof = new THREE.MeshLambertMaterial({ color: c1, transparent: true, opacity: 0.55 });
      for (const s of [-1, 1]) { const r = mk(new THREE.BoxGeometry((L.hl + 1) * 2, 0.12, back + 0.8), roof, true, false); r.position.set(h.cx, 3.7, h.cz + s * (L.hf + 0.9 + back / 2)); g.add(r); }
      for (const s of [-1, 1]) { const r = mk(new THREE.BoxGeometry(side + 0.8, 0.12, (L.hf + 1) * 2), roof, true, false); r.position.set(h.cx + s * (L.hl + 0.9 + side / 2 + 0.3), 4.0, h.cz); g.add(r); }
    }
    if (S.fases >= 2) {
      // anel superior: mais degraus por cima do muro de trás das arquibancadas
      for (const s of [-1, 1]) {
        const z = h.cz + s * (L.hf + 0.9 + back + 0.2);
        for (let k = 0; k < 3; k++) { g.add(box((L.hl + 1) * 2, 0.35, 0.6, k % 2 ? '#ecf0f1' : c1, h.cx, 2.75 + k * 0.38, z + s * k * 0.45)); }
        const x = h.cx + s * (L.hl + 0.9 + side + 0.2);
        for (let k = 0; k < 3; k++) { g.add(box(0.6, 0.35, (L.hf + 1) * 2, k % 2 ? '#ecf0f1' : c2, x + s * k * 0.45, 2.75 + k * 0.38, h.cz)); }
      }
    }
    if (S.fases >= 3) {
      // fachada de LED com as cores do clube rolando
      const tex = canvasTex(1024, 32, (x, w, hh) => { for (let i = 0; i < 32; i++) { x.fillStyle = i % 2 ? c1 : c2; x.fillRect(i * 32, 0, 32, hh); } }, true);
      tex.repeat.set(3, 1); this.ledTex = tex;
      const m = new THREE.MeshBasicMaterial({ map: tex }); this.ledMat = m;
      for (const s of [-1, 1]) { const st = mk(new THREE.BoxGeometry((L.hl + 1) * 2 + 2, 0.3, 0.05), m, false, false); st.position.set(h.cx, 2.5, h.cz + s * (L.hd + 0.25)); g.add(st); }
      const scr = mk(new THREE.BoxGeometry(5, 2.8, 0.2), [mat('#111'), mat('#111'), mat('#111'), mat('#111'), new THREE.MeshBasicMaterial({ map: crestTex(G.state, 256) }), mat('#111')], true, false);
      scr.position.set(h.cx + L.hl + 1.4, 4.6, h.cz - L.hf - 1.4); scr.rotation.y = Math.PI / 4; g.add(scr); // no canto, abaixo do letreiro do patrocinador
    }
    if (S.fases >= 4) {
      // calçada da fama: estrelas na calçada em frente ao estádio
      for (let i = 0; i < 10; i++) { const st = mk(new THREE.CircleGeometry(0.3, 5), mat('#f2c230'), false, false); st.rotation.x = -Math.PI / 2; st.position.set(h.cx - 9 + i * 2, 0.175, -4.6); g.add(st); }
      g.add(box(3.2, 2.4, 2.2, '#2c3e50', h.cx - L.hw + 2.2, 1.2, h.cz + L.hd + 0.0));
    }
  }
  update(dt) {
    this._t = (this._t || 0) - dt;
    if (this._t <= 0) { this._t = 2; this.drawMon(); this.drawStadium(); }
    if (this.ledTex) { this.ledTex.offset.x = (this.ledTex.offset.x + dt * 0.15) % 1; this.ledMat?.color.setScalar(0.3 + 0.7 * (this.game.world.dayFactor ?? 1)); }
  }
  manageHtml() {
    const S = this.st, G = this.game, h = this.home();
    const rows = MARCOS.map((m) => `<div class="fr"><span>${S.done.includes(m.id) ? '✅' : '⬜'} <b>${m.name}</b> <span class="muted small">${m.desc}</span></span><b>${m.prize ? fmtMoney(m.prize) : ''}</b></div>`).join('');
    const f = FASES[S.fases];
    const stad = h ? (f ? `<div class="fr"><span>🏟️ Próxima fase: <b>${f.name}</b> <span class="muted small">${f.desc}</span></span><button class="btn small primary" data-act="legfase" ${G.state.money < f.cost ? 'disabled' : ''}>${fmtMoney(f.cost)}</button></div>` : '<div class="muted small">🏟️ O estádio do clube está completo!</div>')
      : '<div class="muted small">🏟️ Tenha uma arena (nível 5) para começar o Estádio do Clube.</div>';
    return `<div class="mhead" style="margin-top:8px">🏅 Legado · ${S.done.length}/${MARCOS.length}</div>${rows}
      <div class="mhead" style="margin-top:8px">🏟️ Estádio do clube · fase ${S.fases}/${FASES.length}</div>${stad}
      <div class="muted small">Cada fase do estádio rende +15% nos jogos grandes da arena e dá reputação. Os monumentos ficam na Alameda do Legado, entre o Lote da Esquina e o Lote do Bairro.</div>`;
  }
  onAction(act) { if (act === 'legfase') { this.buyFase(); return true; } return false; }
}
