// Torcida organizada dos grupos fixos (bandeirão, bumbo, uniforme) e clássicos entre duas torcidas
import * as THREE from 'three';
import { LOTS, LOT_BY_ID, SIDEWALK_N } from '../../config.js';
import { rand, randInt, pick, clamp, fmtMoney } from '../../utils.js';
import { box, cyl, mk, mat, canvasTex } from '../../world/Builders.js';
import { lotLayout } from '../../world/TerrainSystem.js';
import { person, walk, news } from './util.js';

const NOMES = ['Fúria', 'Garra', 'Força Jovem', 'Mancha', 'Raça', 'Torcida Jovem', 'Gaviões', 'Dragões', 'Leões', 'Independente'];
const CORES = [['#e64b3c', '#111111'], ['#2f7de1', '#ffffff'], ['#27ae60', '#ffffff'], ['#111111', '#ffffff'], ['#8e44ad', '#f4d03f'], ['#f39c12', '#111111'], ['#c0392b', '#ffffff'], ['#16a085', '#f4d03f']];

export class Torcida {
  constructor(game) {
    this.game = game; this.key = 'torc';
    this.live = {};
    game.on('bookingStart', (b) => this.start(b));
    game.on('bookingEnd', (b) => this.end(b));
    game.on('goal', ({ lot, team }) => this.goal(lot, team));
    game.on('day', (d) => this.onDay(d));
  }
  get st() { const v = this.game.state.vivo; return (v.org ||= { list: {}, lastClassico: -99 }); }
  keyOf(name, lot) { return `${name}|${lot}`; }
  orgFor(b) { return b && !b.kind ? this.st.list[this.keyOf(b.name, b.lot)] : null; }
  onDay(day) {
    const O = this.st, G = this.game;
    // grupos fixos que já têm história ganham torcida organizada
    for (const r of G.state.recurring || []) {
      const k = this.keyOf(r.name, r.lot);
      if (O.list[k] || G.state.rep < 12 || Math.random() > 0.08) continue;
      // nome curto do grupo sem artigos e preposições ("União da Vila FC" -> "União Vila")
      const short = r.name.split(' ').filter((w) => !/^(os|as|o|a|do|da|dos|das|de|e|fc|ec|time|turma|racha|pelada|galera)$/i.test(w)).slice(0, 2).join(' ') || r.name;
      const org = { name: `${pick(NOMES)} ${short}`, colors: pick(CORES), group: r.name, lot: r.lot, since: day };
      O.list[k] = org;
      G.ui.toast(`🥁 O ${r.name} agora tem torcida organizada: ${org.name}!`, 'good');
      news(G, `🥁 Nasce a ${org.name}`, `A torcida organizada do ${r.name} estreia com bandeirão, bumbo e camisa própria nos jogos do ${LOT_BY_ID[r.lot].name}.`);
    }
    // clássico entre duas torcidas, de vez em quando
    const orgs = Object.values(O.list);
    if (orgs.length >= 2 && day - O.lastClassico >= 6 && Math.random() < 0.5) this.scheduleClassico(orgs);
  }
  scheduleClassico(orgs) {
    const G = this.game, B = G.booking, O = this.st;
    const [a, b] = [...orgs].sort(() => Math.random() - 0.5);
    const def = LOT_BY_ID[a.lot], s = G.state.lots[def.id];
    if (!s.opened || s.level >= 5) return;
    const day = G.time.day + 1, wd = (day - 1) % 7;
    for (const hour of [20, 19, 21, 18]) {
      if (!B.canHost(def.id, hour, wd) || B.bookingAt(def.id, day, hour)) continue;
      const bk = B.create(def.id, day, hour, 'amador', Math.round(s.price * 1.5), s.price * 2, false, `${a.group} x ${b.group}`);
      Object.assign(bk, { classico: true, colors: [a.colors[0], b.colors[0]], fanCount: 30, orgs: [this.keyOf(a.group, a.lot), this.keyOf(b.group, b.lot)] });
      O.lastClassico = G.time.day;
      G.ui.toast(`🔥 Clássico marcado: ${a.group} x ${b.group}, amanhã às ${hour}h no ${def.name}!`, 'good');
      news(G, `🔥 Clássico amanhã: ${a.group} x ${b.group}`, `As torcidas ${a.name} e ${b.name} prometem encher o ${def.name}. ${G.staff.has(def.id, 'seguranca') ? 'O segurança vai estar de olho.' : 'Sem segurança, o clima pode esquentar.'}`);
      return;
    }
  }
  flag(org) {
    const tex = canvasTex(512, 160, (x, w, h) => {
      x.fillStyle = org.colors[0]; x.fillRect(0, 0, w, h);
      x.fillStyle = org.colors[1]; x.fillRect(0, h * 0.42, w, h * 0.16);
      x.fillStyle = org.colors[1] === '#111111' ? '#ffffff' : org.colors[1]; x.strokeStyle = '#000'; x.lineWidth = 6;
      x.font = 'bold 56px system-ui'; x.textAlign = 'center'; x.textBaseline = 'middle';
      x.strokeText(org.name.toUpperCase(), w / 2, h / 2); x.fillText(org.name.toUpperCase(), w / 2, h / 2);
    });
    const m = mk(new THREE.PlaneGeometry(3.2, 1.0, 8, 1), new THREE.MeshLambertMaterial({ map: tex, side: THREE.DoubleSide }), false, false);
    m.userData.base = m.geometry.attributes.position.array.slice();
    return m;
  }
  // a organizada fica atrás de um gol, do lado de fora do alambrado
  spawn(lv, def, org, side) {
    const G = this.game, L = lotLayout(def);
    const x0 = def.cx + side * (L.hl + 1.75), z0 = def.cz;
    const fans = [];
    const n = randInt(7, 10);
    for (let i = 0; i < n; i++) {
      const c = person(G, { shirt: org.colors[0], pattern: 'listrado', shirt2: org.colors[1], saia: false, regata: Math.random() < 0.3 }, def.cx + rand(-3, 3), SIDEWALK_N + rand(-0.6, 0.6), lv.group);
      const spot = { x: x0 + rand(-0.6, 0.6) * side, z: z0 + (i - n / 2) * 0.55 };
      fans.push({ c, org, path: [{ x: def.cx + rand(-0.8, 0.8), z: def.cz + def.d / 2 - 0.8 }, { x: x0, z: def.cz + L.hf + 1.6 }, spot], cheer: 0, drum: i === 0 });
    }
    // bumbo no peito do primeiro
    fans[0].c.body.add(cyl(0.2, 0.2, 0.22, 12, org.colors[1], 0, 0.62, 0.2)).children.at(-1).rotation.set(Math.PI / 2, 0, 0);
    const fl = this.flag(org);
    fl.position.set(x0 - side * 0.3, 2.1, z0); fl.rotation.y = Math.PI / 2; fl.visible = false; // sempre de frente para a câmera (texto legível)
    lv.group.add(fl);
    lv.flags.push({ m: fl, side, n });
    lv.fans.push(...fans);
  }
  start(b) {
    const G = this.game;
    if (b.noMatch || b.kind) return;
    const s = G.state.lots[b.lot];
    if (!s || s.level >= 5) return;
    const O = this.st, def = LOT_BY_ID[b.lot];
    const orgs = b.classico ? (b.orgs || []).map((k) => O.list[k]).filter(Boolean) : [this.orgFor(b)].filter(Boolean);
    if (!orgs.length) return;
    const lv = { b, def, group: new THREE.Group(), fans: [], flags: [], t: 0, fight: null };
    G.world.scene.add(lv.group);
    orgs.forEach((org, i) => this.spawn(lv, def, org, i === 0 ? -1 : 1));
    this.live[b.id] = lv;
  }
  goal(lot, team) {
    for (const id in this.live) {
      const lv = this.live[id];
      if (lv.def.id !== lot) continue;
      for (const f of lv.fans) if (!lv.b.classico || (team === 0) === (f.c.pos.x < lv.def.cx)) f.cheer = rand(2, 3.5);
      for (const fl of lv.flags) fl.wave = 3;
    }
  }
  end(b) {
    const lv = this.live[b.id];
    if (!lv) return;
    delete this.live[b.id];
    lv.leaving = true;
    for (const f of lv.fans) { f.cheer = 0; f.path = [{ x: lv.def.cx + rand(-0.8, 0.8), z: lv.def.cz + lv.def.d / 2 - 0.8 }, { x: lv.def.cx + rand(-1, 1), z: SIDEWALK_N }, { x: lv.def.cx + (Math.random() < 0.5 ? -1 : 1) * rand(16, 26), z: SIDEWALK_N + rand(-0.6, 0.6) }]; }
    for (const fl of lv.flags) fl.m.visible = false;
    (this.leavers ||= []).push(lv);
    if (b.classico) news(this.game, `🔥 Clássico: ${b.name.replace(' x ', ` ${b.score[0]} x ${b.score[1]} `)}`, lv.fightDone ? 'Teve confusão entre as torcidas no meio do jogo.' : 'Festa bonita das duas organizadas, com bandeirão e bumbo o jogo inteiro.');
  }
  // clássico sem segurança: o clima esquenta
  maybeFight(lv) {
    const G = this.game, b = lv.b;
    if (!b.classico || lv.fightDone) return;
    const prog = (G.time.now - b.start) / 60;
    if (prog < 0.55) return;
    lv.fightDone = true;
    const seg = G.staff.has(lv.def.id, 'seguranca');
    if (seg) { if (Math.random() < 0.4) G.ui.toast('👮 O segurança separou uma confusão entre as torcidas', 'info'); return; }
    if (Math.random() > 0.4) return;
    b.briga = true;
    G.state.rep = clamp(G.state.rep - 2, 0, 100);
    G.ui.toast(`🥊 Briga entre as torcidas no ${lv.def.name}! Contrate um segurança para os clássicos.`, 'warn');
    const mid = { x: lv.def.cx, z: lv.def.cz + lotLayout(lv.def).hf + 1.3 };
    lv.fight = 8;
    for (const f of lv.fans.slice(0, 12)) f.path = [{ x: mid.x + rand(-1.5, 1.5), z: mid.z + rand(-0.4, 0.4) }];
  }
  satPenalty(b) { return b.briga ? 10 : 0; }
  update(dt) {
    const G = this.game, sp = G.time.speed, ws = dt * sp, t = performance.now() / 1000;
    for (const id in this.live) {
      const lv = this.live[id];
      this.maybeFight(lv);
      if (lv.fight > 0) { lv.fight -= ws; if (lv.fight <= 0) { const L = lotLayout(lv.def); for (const f of lv.fans) { const side = f.c.pos.x < lv.def.cx ? -1 : 1; f.path = [{ x: lv.def.cx + side * (L.hl + 1.75), z: lv.def.cz + rand(-2, 2) }]; } } }
      let settled = 0;
      for (const f of lv.fans) {
        const done = walk(f, ws, lv.fight > 0 ? 2.4 : 1.4);
        f.cheer -= dt;
        if (done) {
          settled++;
          f.c.stop(ws);
          if (lv.fight > 0) { f.c.pose = 'cheer'; if (Math.random() < dt * 2) f.c.play('point', 0.3); }
          else { f.c.faceTo(lv.def.cx, f.c.pos.z, dt); f.c.pose = f.cheer > 0 ? 'cheer' : f.drum ? 'idle' : 'clap'; if (f.drum && Math.random() < dt * 3) f.c.play('point', 0.25); }
        }
        f.c.root.position.y = f.c.pos.z > lv.def.cz + lv.def.d / 2 ? 0.16 : 0.02;
        f.c.update(sp ? dt : 0);
      }
      // bandeirão aberto em cima da organizada, balançando (mais no gol)
      for (const fl of lv.flags) {
        fl.m.visible = settled >= lv.fans.length * 0.6 && !(lv.fight > 0);
        fl.wave = Math.max(0, (fl.wave || 0) - dt);
        const pos = fl.m.geometry.attributes.position, base = fl.m.userData.base, amp = 0.08 + fl.wave * 0.08;
        for (let i = 0; i < pos.count; i++) pos.array[i * 3 + 2] = base[i * 3 + 2] + Math.sin(t * 3 + base[i * 3] * 2) * amp;
        pos.needsUpdate = true;
        fl.m.position.y = 2.1 + (fl.wave > 0 ? Math.abs(Math.sin(t * 6)) * 0.25 : 0);
      }
    }
    if (this.leavers) {
      for (const lv of this.leavers) {
        let alive = 0;
        for (const f of lv.fans) { if (f.gone) continue; if (walk(f, ws, 1.4)) { f.gone = true; f.c.dispose(); continue; } alive++; f.c.pose = 'idle'; f.c.update(sp ? dt : 0); }
        if (!alive) { lv.group.removeFromParent(); lv.done = true; }
      }
      this.leavers = this.leavers.filter((l) => !l.done);
    }
  }
  manageHtml() {
    const orgs = Object.values(this.st.list);
    return `<div class="mhead" style="margin-top:8px">🥁 Torcidas organizadas</div><div class="muted small">${orgs.length ? orgs.map((o) => `<b>${o.name}</b> (${o.group})`).join(', ') + '. Clássicos entre duas organizadas lotam o campo; sem segurança pode ter briga.' : 'Os grupos fixos ganham torcida organizada com o tempo (precisa de ★ 12).'}</div>`;
  }
}
