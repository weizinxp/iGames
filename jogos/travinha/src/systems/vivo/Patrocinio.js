// Patrocínios especiais: camisa (master), naming rights do estádio, guarda-sóis do bar, nome da copa
// e placas de LED animadas em volta do campo. Empresas do bairro, regionais e nacionais.
import * as THREE from 'three';
import { LOTS, LOT_BY_ID } from '../../config.js';
import { rand, randInt, pick, clamp, fmtMoney } from '../../utils.js';
import { box, mk, mat, canvasTex } from '../../world/Builders.js';
import { lotLayout } from '../../world/TerrainSystem.js';
import { news } from './util.js';

const BRANDS = {
  local: [['Padaria Pão Quente', '#d9822b'], ['Mercadinho do Zé', '#2f8f5b'], ['Auto Peças Turbo', '#c0392b'], ['Açaí da Vila', '#6c3483'], ['Farmácia Saúde', '#2f6fb5'], ['Lava-Rápido Brilho', '#16a085']],
  regional: [['Supermercado Bom Preço', '#e67e22'], ['Construtora Alicerce', '#7f8c8d'], ['Rede Posto Rota', '#f1c40f'], ['Ótica Visão', '#2980b9'], ['Faculdade Saber', '#8e44ad']],
  nacional: [['Banco Futuro', '#1f618d'], ['Refri Gelado', '#c0392b'], ['Operadora Conecta', '#7d3c98'], ['Cerveja Várzea', '#f4d03f'], ['Esporte Total', '#111111']],
};
const TYPES = {
  camisa: { name: 'Patrocínio master na camisa', icon: '👕', days: 30 },
  naming: { name: 'Naming rights do estádio', icon: '🏟️', days: 60 },
  bar: { name: 'Guarda-sóis e toldo do bar', icon: '⛱️', days: 30 },
  copa: { name: 'Nome do próximo campeonato', icon: '🏆', days: 0 },
};

export class Patrocinio {
  constructor(game) {
    this.game = game; this.key = 'spons';
    this.vis = {};
    game.on('day', (d) => this.onDay(d));
  }
  get st() { const v = this.game.state.vivo; return (v.spons ||= { offers: [], next: this.game.time.day + 1 }); }
  tier() {
    const s = this.game.state, div = s.team?.division ?? 5;
    if (s.rep >= 70 || div <= 2) return 'nacional';
    if (s.rep >= 40 || div <= 3) return 'regional';
    return 'local';
  }
  stadium() { const s = this.game.state; return LOTS.filter((l) => s.lots[l.id].opened && s.lots[l.id].level >= 4).sort((a, b) => s.lots[b.id].level - s.lots[a.id].level)[0] || null; }
  value(type, tier) {
    const s = this.game.state, m = { local: 1, regional: 2.2, nacional: 5 }[tier], div = s.team?.division ?? 4;
    if (type === 'camisa') return Math.round((120 + (5 - div) * 120 + s.rep * 2) * m);
    if (type === 'naming') { const st = this.stadium(); return Math.round((250 + s.rep * 6) * m * (st && s.lots[st.id].level >= 5 ? 2 : 1)); }
    if (type === 'bar') return Math.round((50 + s.rep) * m);
    return Math.round((1500 + s.rep * 40) * m); // copa: valor único
  }
  available() {
    const S = this.st, s = this.game.state;
    const t = [];
    if (s.team && !S.camisa) t.push('camisa');
    if (this.stadium() && !S.naming) t.push('naming');
    if (LOTS.some((l) => s.lots[l.id].opened && s.lots[l.id].upg?.bar) && !S.bar) t.push('bar');
    if (!S.copa) t.push('copa');
    return t.filter((x) => !S.offers.some((o) => o.type === x));
  }
  onDay(day) {
    const S = this.st;
    // contratos ativos pagam todo dia
    for (const k of ['camisa', 'naming', 'bar']) {
      const c = S[k];
      if (!c) continue;
      this.game.economy.earn(c.daily, 'sponsor');
      if (--c.days <= 0) { S[k] = null; this.game.ui.toast(`📄 Acabou o contrato de ${TYPES[k].name.toLowerCase()} com ${c.name}`, 'info'); }
    }
    // placas de LED valorizam as placas de patrocínio do campo
    for (const sp of this.game.state.sponsors || []) if (this.game.state.lots[sp.lot]?.upg?.painel) this.game.economy.earn(Math.round(sp.daily * 0.35), 'sponsor');
    S.offers = S.offers.filter((o) => o.until >= day);
    if (day >= S.next) {
      S.next = day + randInt(2, 4);
      const av = this.available();
      if (av.length) {
        const type = pick(av), tier = this.tier(), [name, color] = pick(BRANDS[tier]);
        S.offers.push({ id: day * 10 + randInt(0, 9), type, tier, name, color, value: this.value(type, tier), until: day + 5 });
        this.game.ui.toast(`💼 ${name} quer fazer ${TYPES[type].name.toLowerCase()}. Veja em Gestão.`, 'good');
      }
    }
  }
  accept(id, long) {
    const S = this.st, o = S.offers.find((x) => x.id === id);
    if (!o) return;
    S.offers = S.offers.filter((x) => x !== o);
    const T = TYPES[o.type];
    if (o.type === 'copa') {
      S.copa = { name: o.name, color: o.color, value: o.value };
      this.game.ui.toast(`🏆 O próximo campeonato vai se chamar Copa ${o.name}. ${fmtMoney(o.value)} ao criar.`, 'good');
      return;
    }
    const days = long ? T.days * 1.5 : T.days * 0.5, daily = Math.round(o.value * (long ? 1 : 1.25));
    S[o.type] = { name: o.name, color: o.color, daily, days: Math.round(days), tier: o.tier };
    this.game.ui.toast(`${T.icon} Contrato fechado com ${o.name}: ${fmtMoney(daily)}/dia por ${Math.round(days)} dias`, 'good');
    news(this.game, `${T.icon} ${o.name} é o novo patrocinador`, o.type === 'naming' ? `O estádio passa a se chamar Arena ${o.name}.` : o.type === 'camisa' ? `A marca vai estampar a camisa do ${this.game.state.club.name}.` : 'Guarda-sóis e toldo novos no bar do clube.');
    this.game.emit('teamChanged');
  }
  // a copa criada ganha o nome do patrocinador
  onTournament(tor) {
    const S = this.st;
    if (!S.copa) return;
    tor.name = `Copa ${S.copa.name}`;
    this.game.economy.earn(S.copa.value, 'sponsor');
    S.copa = null;
  }
  barColor() { return this.st.bar?.color || null; }

  // ---------- desenhos: naming rights e LED ----------
  draw(def) {
    const G = this.game, s = G.state.lots[def.id], S = this.st, L = lotLayout(def);
    const naming = S.naming && this.stadium()?.id === def.id ? S.naming : null;
    const led = s.opened && s.level >= 3 && s.upg?.painel;
    const key = `${s.level}:${naming?.name}:${led}:${(G.state.sponsors || []).filter((x) => x.lot === def.id).map((x) => x.name).join()}`;
    const v = this.vis[def.id];
    if (v && v.key === key) return v;
    if (v) { v.g.removeFromParent(); v.tex?.dispose(); }
    const g = new THREE.Group(); G.world.scene.add(g);
    const out = { g, key, tex: null };
    if (naming) {
      const tex = canvasTex(1024, 192, (x, w, h) => { x.fillStyle = naming.color; x.fillRect(0, 0, w, h); x.fillStyle = '#ffffff'; x.font = 'bold 96px system-ui'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(`ARENA ${naming.name.toUpperCase()}`.slice(0, 26), w / 2, h / 2 + 4); });
      const face = new THREE.MeshBasicMaterial({ map: tex }); out.nameMat = face;
      const b = mk(new THREE.BoxGeometry(9, 1.7, 0.2), [mat('#222'), mat('#222'), mat('#222'), mat('#222'), face, mat('#222')], true, false);
      const y = s.level >= 5 ? 5.2 : 3.9, z = s.level >= 5 ? -(L.hf + L.m - 0.9) + 0.2 : -(L.hd - 0.6);
      const x = s.level >= 5 ? 0 : -L.hl * 0.45;
      b.position.set(def.cx + x, y, def.cz + z); g.add(b);
      for (const sx of [-3.8, 3.8]) g.add(box(0.2, y, 0.2, '#555', def.cx + x + sx, y / 2, def.cz + z - 0.05));
    }
    if (led) {
      // fita de LED rolando os patrocinadores dos dois lados do campo
      const names = (G.state.sponsors || []).filter((x) => x.lot === def.id).map((x) => x);
      const list = names.length ? names : [{ name: G.state.club.name, color: G.state.club.colors[0] }];
      const tex = canvasTex(2048, 64, (x, w, h) => {
        x.fillStyle = '#050505'; x.fillRect(0, 0, w, h);
        const seg = w / Math.max(4, list.length * 2);
        for (let i = 0; i * seg < w; i++) { const sp = list[i % list.length]; x.fillStyle = sp.color; x.fillRect(i * seg + 4, 4, seg - 8, h - 8); x.fillStyle = '#ffffff'; x.font = 'bold 34px system-ui'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(sp.name.toUpperCase().slice(0, 18), i * seg + seg / 2, h / 2 + 2); }
      }, true);
      tex.repeat.set(1, 1);
      const m = new THREE.MeshBasicMaterial({ map: tex });
      for (const sz of [-1, 1]) {
        const strip = mk(new THREE.BoxGeometry(L.hl * 2 - 0.4, 0.42, 0.06), [mat('#111'), mat('#111'), mat('#111'), mat('#111'), m, m], false, false);
        strip.position.set(def.cx, 0.38, def.cz + sz * (L.hf + 0.55)); g.add(strip);
        g.add(box(L.hl * 2 - 0.4, 0.2, 0.12, '#222', def.cx, 0.12, def.cz + sz * (L.hf + 0.55), false));
      }
      out.tex = tex; out.mat = m;
    }
    this.vis[def.id] = out;
    return out;
  }
  update(dt) {
    this._t = (this._t || 0) - dt;
    if (this._t <= 0) { this._t = 1; for (const def of LOTS) this.draw(def); }
    // à noite o LED fica bem mais fraco (antes brilhava demais no escuro)
    const day = this.game.world.dayFactor ?? 1, k = 0.45 + 0.55 * day;
    for (const id in this.vis) { const v = this.vis[id]; if (v.tex) v.tex.offset.x = (v.tex.offset.x + dt * 0.04) % 1; if (v.mat) v.mat.color.setScalar(k); if (v.nameMat) v.nameMat.color.setScalar(0.45 + 0.55 * day); }
  }
  manageHtml() {
    const S = this.st;
    const act = ['camisa', 'naming', 'bar'].filter((k) => S[k]).map((k) => `<div class="fr"><span>${TYPES[k].icon} <b>${S[k].name}</b> <span class="pill gray">${TYPES[k].name}</span></span><b>${fmtMoney(S[k].daily)}/dia · ${S[k].days}d</b></div>`).join('');
    const copa = S.copa ? `<div class="fr"><span>🏆 Próxima copa: <b>Copa ${S.copa.name}</b></span><b>${fmtMoney(S.copa.value)}</b></div>` : '';
    const offs = S.offers.map((o) => `<div class="staff"><span class="ic">${TYPES[o.type].icon}</span><div><b>${o.name}</b> <span class="pill gray">${o.tier}</span><div class="muted small">${TYPES[o.type].name}${o.type === 'copa' ? `: ${fmtMoney(o.value)} quando você criar o próximo campeonato` : `: cerca de ${fmtMoney(o.value)}/dia`}</div></div>
      <div class="col">${o.type === 'copa' ? `<button class="btn small primary" data-act="spacc" data-id="${o.id}" data-long="1">Aceitar</button>` : `<button class="btn small primary" data-act="spacc" data-id="${o.id}" data-long="1">Longo (${TYPES[o.type].days * 1.5}d)</button><button class="btn small" data-act="spacc" data-id="${o.id}" data-long="0">Curto +25% (${TYPES[o.type].days * 0.5}d)</button>`}</div></div>`).join('');
    return `<div class="mhead" style="margin-top:8px">💼 Patrocínios especiais · nível ${this.tier()}</div>${act}${copa}${offs || '<div class="muted small">Novas propostas chegam a cada poucos dias. Com mais reputação e o clube subindo de divisão, aparecem marcas regionais e nacionais pagando muito mais.</div>'}
      <div class="muted small">Camisa precisa de clube; naming rights precisa de campo nível 4+; guarda-sóis precisa do bar. As <b>placas de LED</b> (Investimentos no campo) fazem as placas de patrocínio renderem 35% a mais.</div>`;
  }
  onAction(act, a) {
    if (act === 'spacc') { this.accept(+a.dataset.id, a.dataset.long === '1'); return true; }
    return false;
  }
}
