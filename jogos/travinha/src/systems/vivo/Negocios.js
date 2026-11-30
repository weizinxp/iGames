// Concorrência viva (o rival faz promoção e reforma, você responde) e estoque de bebida com caminhão de entrega
import * as THREE from 'three';
import { LOTS, LOT_BY_ID, SIDEWALK_N } from '../../config.js';
import { rand, randInt, pick, clamp, fmtMoney } from '../../utils.js';
import { box, cyl, mk, mat, canvasTex } from '../../world/Builders.js';
import { person, walk, news } from './util.js';

const CAIXA = 9;          // custo de uma caixa de bebida
const VENDA_POR_CAIXA = 35; // quanto se vende com uma caixa

export class Negocios {
  constructor(game) {
    this.game = game; this.key = 'neg';
    this.rivalFx = null;
    this.truck = null;
    game.on('day', (d) => this.onDay(d));
    game.on('hour', (h) => this.onHour(h));
    game.on('bookingStart', (b) => this.coverCost(b));
    // toda venda de comida e bebida gasta estoque; sem estoque, não vende
    const E = game.economy, earn = E.earn.bind(E);
    E.earn = (v, cat, pos) => {
      if ((cat === 'food' || cat === 'bar') && v > 0) {
        const S = this.st;
        const need = v / VENDA_POR_CAIXA;
        if (S.caixas < need) {
          S.lost = (S.lost || 0) + v;
          if (!S.warnedOut) { S.warnedOut = true; game.ui.toast('🍺 Acabou a bebida! Você está perdendo vendas. Compre mais em Gestão.', 'warn'); }
          return;
        }
        S.caixas -= need;
        if (S.caixas < S.cap * 0.2 && !S.warnedLow) { S.warnedLow = true; game.ui.toast('📦 O estoque de bebida está acabando', 'warn'); }
      }
      return earn(v, cat, pos);
    };
  }
  get st() { const v = this.game.state.vivo; return (v.est ||= { caixas: 160, cap: 200, auto: true, lost: 0 }); }
  get rv() { const v = this.game.state.vivo; return (v.rival ||= { next: this.game.time.day + randInt(4, 7), cover: 0 }); }
  demandFactor() { return (this.rv.cover >= this.game.time.day ? 1.15 : 1) * (this.game.vivo?.cidade?.demandFactor() ?? 1); }
  coverCost(b) {
    // cobrindo a promoção do rival: 15% de desconto em cada jogo
    if (this.rv.cover >= this.game.time.day && !b.kind && b.price > 0) this.game.economy.charge(b.price * 0.15, 'marketing');
  }

  // ---------- rival ----------
  onDay(day) {
    const G = this.game, r = G.state.rival, R = this.rv;
    if (!r || day < R.next) return;
    R.next = day + randInt(6, 10);
    const def = LOT_BY_ID[r.lot];
    if (Math.random() < 0.6 || (r.upg || 0) >= 3) {
      r.promoUntil = day + 3;
      news(G, `📣 ${r.name} faz promoção`, `O concorrente baixou o preço da hora por 3 dias e espalhou panfleto pelo bairro.`);
      G.ui.showModal({ icon: '📣', title: `${r.name} está em promoção!`,
        text: `O concorrente do ${def.name} baixou o preço por 3 dias e colocou gente distribuindo panfleto na calçada. Você vai perder clientes. O que fazer?`,
        options: [
          { label: '🏷️ Cobrir: 15% de desconto nos seus jogos por 3 dias', act: () => { R.cover = day + 3; G.ui.toast('🏷️ Promoção coberta: +15% de procura por 3 dias', 'good'); } },
          { label: '📄 Panfletagem no bairro (R$ 300)', act: () => G.invest.launch('panfleto') },
          { label: 'Deixar quieto' },
        ] });
    } else {
      r.upg = (r.upg || 0) + 1;
      news(G, `🔨 ${r.name} reforma o campo`, 'O concorrente instalou gramado novo e arquibancada. A disputa por clientes ficou mais dura.');
      G.ui.showModal({ icon: '🔨', title: `${r.name} reformou o campo`,
        text: `O concorrente investiu e agora tira um pouco mais de clientes de você. Dá para responder melhorando seus campos, fazendo eventos ou, com ★ 40, comprando o campo dele.`,
        options: [{ label: 'Vamos ver quem é melhor' }] });
    }
  }
  drawRival() {
    const G = this.game, r = G.state.rival, day = G.time.day;
    const promo = r && (r.promoUntil || 0) >= day;
    const key = r ? `${r.lot}:${promo}:${r.upg || 0}` : '';
    if (this.rivalFx?.key === key) return;
    if (this.rivalFx) { this.rivalFx.g.removeFromParent(); this.rivalFx.men.forEach((m) => m.c.dispose()); }
    this.rivalFx = null;
    if (!r) return;
    const def = LOT_BY_ID[r.lot], g = new THREE.Group(), men = [];
    if (promo) {
      const tex = canvasTex(512, 128, (x, w, h) => { x.fillStyle = '#f4d03f'; x.fillRect(0, 0, w, h); x.fillStyle = '#c0392b'; x.font = 'bold 54px system-ui'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(`PROMOÇÃO ${fmtMoney(Math.round(r.price * 0.8))}/h`, w / 2, h / 2); });
      const b = mk(new THREE.BoxGeometry(4.6, 1.15, 0.06), [mat('#ddd'), mat('#ddd'), mat('#ddd'), mat('#ddd'), new THREE.MeshBasicMaterial({ map: tex }), mat('#ddd')], true, false);
      b.position.set(def.cx + 3, 2.2, def.cz + def.d / 2 - 0.2); g.add(b);
      for (const sx of [-2.2, 2.2]) g.add(box(0.1, 2.8, 0.1, '#777', def.cx + 3 + sx, 1.4, def.cz + def.d / 2 - 0.2));
      for (let i = 0; i < 2; i++) {
        const c = person(G, { shirt: '#f4d03f', helmet: '#c0392b' }, def.cx + rand(-8, 8), SIDEWALK_N + rand(-0.5, 0.5), g);
        c.arms[1].add(box(0.2, 0.12, 0.15, '#ffffff', 0, -0.34, 0.08));
        men.push({ c, path: [], wait: 0, def });
      }
    }
    // reforma do rival aparece: arquibancadinha e placa nova
    for (let i = 0; i < Math.min(3, r.upg || 0); i++) g.add(box(3.2, 0.4 + i * 0.4, 0.8, '#c9c3b6', def.cx - 4 + i * 0.01, (0.4 + i * 0.4) / 2, def.cz - def.d / 2 + 1.4 + i * 0.8));
    G.world.scene.add(g);
    this.rivalFx = { g, men, key };
  }

  // ---------- estoque ----------
  onHour(h) {
    const S = this.st;
    if (h === 7 && S.auto && S.caixas < S.cap - 20) this.order(Math.round(S.cap - S.caixas), false);
  }
  order(n, express) {
    const S = this.st, G = this.game;
    const price = express ? 13 : CAIXA;
    if (!G.economy.spend(n * price, 'stock')) return;
    if (express || this.truck) { S.caixas = Math.min(S.cap, S.caixas + n); S.warnedLow = S.warnedOut = false; G.ui.toast(`📦 ${n} caixas de bebida entregues`, 'good'); return; }
    this.sendTruck(n);
  }
  sendTruck(n) {
    const G = this.game;
    const main = LOTS.filter((l) => G.state.lots[l.id].opened).sort((a, b) => G.state.lots[b.id].level - G.state.lots[a.id].level)[0];
    if (!main) { this.st.caixas += n; return; }
    const g = new THREE.Group();
    g.add(box(1.6, 1.0, 1.05, '#ecf0f1', 0.85, 0.75, 0)); g.add(box(0.12, 0.5, 0.9, '#a8cde0', 1.66, 0.95, 0));
    g.add(box(2.6, 1.4, 1.1, '#c0392b', -1.3, 0.95, 0));
    const tex = canvasTex(256, 96, (x, w, h) => { x.fillStyle = '#c0392b'; x.fillRect(0, 0, w, h); x.fillStyle = '#fff'; x.font = 'bold 34px system-ui'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText('BEBIDAS', w / 2, h / 2); });
    const side = mk(new THREE.PlaneGeometry(2.4, 0.9), new THREE.MeshBasicMaterial({ map: tex }), false, false); side.position.set(-1.3, 1.0, 0.56); g.add(side);
    for (const sx of [-2.1, -0.6, 1.0]) for (const sz of [-0.5, 0.5]) { const w = cyl(0.22, 0.22, 0.14, 8, '#222', sx, 0.22, sz); w.rotation.x = Math.PI / 2; g.add(w); }
    const stopX = main.cx - 4;
    g.position.set(stopX - 45, 0.02, -1.6); G.world.scene.add(g);
    this.truck = { g, n, stopX, def: main, state: 'come', trips: 3, man: null, t: 0 };
  }
  updateTruck(dt, ws) {
    const T = this.truck, G = this.game;
    if (!T) return;
    if (T.state === 'come') { T.g.position.x = Math.min(T.stopX, T.g.position.x + ws * 7); if (T.g.position.x >= T.stopX) { T.state = 'unload'; T.man = person(G, { shirt: '#c0392b', helmet: '#c0392b' }, T.stopX - 2.6, -2.6); T.man.root.position.y = 0.02; T.man.carry = box(0.4, 0.3, 0.3, '#e2b23a', 0, -0.3, 0.2); this.trip(); } }
    else if (T.state === 'unload') {
      const m = T.man, done = walk(T.mw, ws, 1.4);
      m.root.position.y = m.pos.z > -5.6 && m.pos.z < -3 ? 0.16 : 0.02;
      if (done) {
        if (T.mw.dir === 'in') { T.mw.dir = 'out'; T.mw.path = [{ x: T.stopX - 2.6, z: -2.4 }]; if (m.carry.parent) m.carry.removeFromParent(); }
        else { T.trips--; if (T.trips > 0) this.trip(); else { m.dispose(); T.state = 'go'; this.st.caixas = Math.min(this.st.cap, this.st.caixas + T.n); this.st.warnedLow = this.st.warnedOut = false; G.ui.toast(`📦 Chegaram ${T.n} caixas de bebida`, 'info'); } }
      }
      m.update(G.time.speed ? dt : 0);
    } else if (T.state === 'go') { T.g.position.x += ws * 7; if (T.g.position.x > T.stopX + 60) { T.g.removeFromParent(); this.truck = null; } }
  }
  trip() {
    const T = this.truck, def = T.def;
    T.man.arms[0].add(T.man.carry);
    T.mw = { c: T.man, dir: 'in', path: [{ x: T.stopX - 2.6, z: SIDEWALK_N }, { x: def.cx + rand(-1, 1), z: def.cz + def.d / 2 - 1 }] };
  }

  update(dt) {
    const G = this.game, sp = G.time.speed, ws = dt * sp;
    this._t = (this._t || 0) - dt;
    if (this._t <= 0) { this._t = 1; this.drawRival(); }
    if (this.rivalFx) for (const m of this.rivalFx.men) {
      if (m.wait > 0) { m.wait -= ws; m.c.stop(ws); if (Math.random() < dt * 0.8) m.c.play('point', 0.6); }
      else if (walk(m, ws, 1.0)) { m.wait = rand(2, 5); m.path = [{ x: m.def.cx + rand(-m.def.w / 2, m.def.w / 2 + 6), z: SIDEWALK_N + rand(-0.7, 0.7) }]; }
      m.c.update(sp ? dt : 0);
    }
    this.updateTruck(dt, ws);
  }
  manageHtml() {
    const S = this.st, r = this.game.state.rival, R = this.rv;
    const pct = Math.round((S.caixas / S.cap) * 100);
    const col = pct > 40 ? 'var(--green-2)' : pct > 20 ? 'var(--gold)' : 'var(--red)';
    const riv = r ? `<div class="mhead" style="margin-top:8px">🥊 Concorrência</div><div class="muted small"><b>${r.name}</b>${(r.promoUntil || 0) >= this.game.time.day ? ' está em <b>promoção</b>' : ''}${r.upg ? `, já reformou ${r.upg}x` : ''}.${R.cover >= this.game.time.day ? ' Você está cobrindo a promoção (+15% de procura).' : ''} Com ★ 40 dá para comprar o campo dele.</div>` : '';
    return `<div class="mhead" style="margin-top:8px">📦 Estoque de bebida</div>
      <div class="row between"><span>${Math.floor(S.caixas)} de ${S.cap} caixas</span><b>${pct}%</b></div>
      <div class="bar"><div style="height:100%;width:${pct}%;background:${col};border-radius:6px"></div></div>
      ${S.lost ? `<div class="muted small">⚠️ Vendas perdidas por falta de bebida: ${fmtMoney(S.lost)}</div>` : ''}
      <label class="switch"><input type="checkbox" data-act="estauto" ${S.auto ? 'checked' : ''}><span>Pedido automático (o caminhão vem às 7h, ${fmtMoney(CAIXA)} a caixa)</span></label>
      <div class="row gap"><button class="btn small" data-act="estcompra" ${S.caixas > S.cap - 10 ? 'disabled' : ''}>🚚 Entrega expressa: ${Math.max(0, Math.round(S.cap - S.caixas))} caixas</button>
      <button class="btn small" data-act="estamplia">🏬 Ampliar depósito +100 (R$ 2.000)</button></div>
      <div class="muted small">Lanchonete, barracas e bar gastam estoque. Em jogo grande acaba rápido; sem bebida, não vende.</div>${riv}`;
  }
  onAction(act, a) {
    const S = this.st;
    if (act === 'estauto') { S.auto = a.checked ?? !S.auto; return true; }
    if (act === 'estcompra') { this.order(Math.max(1, Math.round(S.cap - S.caixas)), true); return true; }
    if (act === 'estamplia') { if (this.game.economy.spend(2000, 'stock')) { S.cap += 100; this.game.ui.toast('🏬 Depósito ampliado: +100 caixas', 'good'); } return true; }
    return false;
  }
}
