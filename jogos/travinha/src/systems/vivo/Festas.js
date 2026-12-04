// Dia de jogo da Seleção (o bairro para, telão, bar lotado, rojão no gol) e churrasco de fim de pelada
import * as THREE from 'three';
import { LOTS, LOT_BY_ID, WEEKDAYS, SIDEWALK_N, annexRoute, ANNEX_D } from '../../config.js';
import { rand, randInt, pick, clamp, fmtMoney, pad2 } from '../../utils.js';
import { box, cyl, mk, mat, canvasTex } from '../../world/Builders.js';
import { lotLayout, plazaLayout } from '../../world/TerrainSystem.js';
import { person, walk, smoke, news } from './util.js';

const RIVAIS = ['Argentina', 'Uruguai', 'França', 'Alemanha', 'Inglaterra', 'Portugal', 'Colômbia', 'Espanha', 'Holanda', 'Croácia'];
const BRA = { shirt: '#f4d03f', shorts: '#2f7de1' };

export class Festas {
  constructor(game) {
    this.game = game; this.key = 'festa';
    this.sel = null;       // jogo do Brasil acontecendo
    this.churras = {};     // churrasco por lote
    this.fireworks = [];
    game.on('hour', (h) => this.onHour(h));
    game.on('bookingEnd', (b) => this.maybeChurras(b));
  }
  get st() {
    const v = this.game.state.vivo;
    return (v.sel ||= { next: this.game.time.day + randInt(4, 8), opp: pick(RIVAIS), ann: false, telao: false });
  }
  mainLot() { const s = this.game.state; return LOTS.filter((l) => s.lots[l.id].opened).sort((a, b) => s.lots[b.id].level - s.lots[a.id].level)[0] || null; }

  // ---------- Seleção ----------
  onHour(h) {
    const S = this.st, G = this.game, day = G.time.day;
    if (!S.ann && day >= S.next - 2 && h >= 9) this.announce();
    if (day === S.next && h === 15) this.clearFields();
    if (day === S.next && h === 16 && !this.sel) this.startSelecao();
    if (day === S.next && h === 18 && this.sel) this.endSelecao();
    if (day > S.next && !this.sel) { S.next = day + randInt(9, 14); S.opp = pick(RIVAIS); S.ann = false; S.telao = false; }
    if (h >= 22) for (const id in this.churras) this.lateChurras(id);
  }
  announce() {
    const S = this.st, G = this.game;
    S.ann = true;
    const wd = WEEKDAYS[(S.next - 1) % 7];
    news(G, `🇧🇷 Brasil x ${S.opp} ${S.next === G.time.day ? 'é hoje' : `na ${wd.toLowerCase()}`}, às 16h`, 'O bairro já está pendurando bandeirinha. Na hora do jogo ninguém marca pelada: todo mundo vai estar de olho na TV.');
    this.clearFields();
    const main = this.mainLot();
    if (!main) return;
    G.ui.showModal({
      icon: '🇧🇷', title: `Brasil x ${S.opp}: dia ${S.next}, 16h`,
      text: `Dia de jogo da Seleção o bairro para: as peladas das 16h e 17h são canceladas, o bar enche e a rua fica vazia.<br><br>Quer montar um <b>telão no ${main.name}</b>? Você vende ingresso (R$ 10 por pessoa) e o bar vende muito mais.`,
      options: [
        { label: '📺 Montar telão (R$ 800)', act: () => { if (G.economy.spend(800, 'telao')) { S.telao = true; G.ui.toast('📺 Telão contratado para o jogo do Brasil!', 'good'); } } },
        { label: 'Só assistir no bar' },
      ],
    });
  }
  clearFields() {
    const S = this.st, G = this.game;
    let n = 0;
    for (const b of G.booking.list) if (b.status === 'booked' && b.day === S.next && (b.hour === 16 || b.hour === 17)) { b.status = 'cancelled'; n++; }
    if (n) G.ui.toast(`🇧🇷 ${n} pelada(s) desmarcada(s) para o jogo do Brasil`, 'info');
  }
  startSelecao() {
    const S = this.st, G = this.game, main = this.mainLot();
    const sel = { group: new THREE.Group(), crowd: [], bars: [], score: [0, 0], goals: [], t: 0, screen: null };
    G.world.scene.add(sel.group);
    // quando saem os gols (minutos de jogo, 0..120)
    const gb = randInt(0, 3), go = randInt(0, 2);
    for (let i = 0; i < gb; i++) sel.goals.push({ at: rand(5, 115), bra: true });
    for (let i = 0; i < go; i++) sel.goals.push({ at: rand(5, 115), bra: false });
    sel.goals.sort((a, b) => a.at - b.at);
    sel.start = G.time.now;
    // telão no meio do campo principal, com a galera de verde e amarelo
    if (S.telao && main) {
      const tex = { c: null };
      const draw = () => canvasTex(512, 300, (x, w, h) => {
        x.fillStyle = '#0b3d1f'; x.fillRect(0, 0, w, h);
        x.fillStyle = '#27ae60'; x.fillRect(0, h * 0.55, w, h * 0.45);
        x.fillStyle = '#f4d03f'; x.font = 'bold 40px system-ui'; x.textAlign = 'center'; x.fillText(`BRASIL ${sel.score[0]} x ${sel.score[1]} ${S.opp.toUpperCase()}`, w / 2, 70);
        x.fillStyle = '#fff'; x.font = '26px system-ui'; x.fillText(`AO VIVO · ${Math.min(90, Math.round(((G.time.now - sel.start) / 120) * 90))}'`, w / 2, 115);
      });
      const face = new THREE.MeshBasicMaterial({ map: draw() });
      const scr = mk(new THREE.BoxGeometry(4.2, 2.5, 0.12), [mat('#222'), mat('#222'), mat('#222'), mat('#222'), face, mat('#222')], true, false);
      scr.position.set(main.cx, 2.6, main.cz - 1.4); sel.group.add(scr);
      for (const sx of [-1.9, 1.9]) sel.group.add(box(0.12, 1.4, 0.12, '#333', main.cx + sx, 0.7, main.cz - 1.4));
      sel.screen = { face, draw };
      const n = randInt(26, 40);
      for (let i = 0; i < n; i++) {
        const c = person(G, { ...BRA, regata: Math.random() < 0.3 }, main.cx + (Math.random() < 0.5 ? -1 : 1) * rand(8, 20), SIDEWALK_N + rand(-0.6, 0.6), sel.group);
        const spot = { x: main.cx + rand(-3.5, 3.5), z: main.cz + rand(0.4, 3.6) };
        sel.crowd.push({ c, path: [{ x: main.cx + rand(-0.8, 0.8), z: main.cz + main.d / 2 - 0.8 }, spot], cheer: 0 });
      }
      G.economy.earn(n * 10, 'telao', new THREE.Vector3(main.cx, 2, main.cz));
    }
    // bares lotados de verde e amarelo
    for (const def of LOTS) {
      const s = G.state.lots[def.id];
      if (!s.opened || !s.upg?.bar) continue;
      const P = plazaLayout(def, s.level);
      for (let i = 0; i < randInt(4, 7); i++) {
        const c = person(G, { ...BRA }, def.cx + P.bar.x + rand(-3, 3), SIDEWALK_N + rand(-0.6, 0.6), sel.group);
        sel.bars.push({ c, path: [{ x: def.cx + P.bar.x + rand(-1.6, 1.6), z: def.cz + P.bar.z + 1.9 + rand(0, 0.8) }], cheer: 0, bar: def.id });
      }
    }
    this.sel = sel;
    G.ui.toast(`🇧🇷 Começou Brasil x ${S.opp}! O bairro parou.`, 'good');
  }
  goal(bra) {
    const sel = this.sel, G = this.game;
    sel.score[bra ? 0 : 1]++;
    if (bra) {
      for (const p of [...sel.crowd, ...sel.bars]) p.cheer = rand(2.5, 4);
      G.fanfare?.sound?.roar(0.25);
      const main = this.mainLot();
      for (let i = 0; i < 4; i++) this.rojao((main?.cx || 0) + rand(-25, 25), rand(-25, -8));
      G.ui.toast(`🇧🇷 GOOOL DO BRASIL! ${sel.score[0]} x ${sel.score[1]}`, 'good');
    } else G.ui.toast(`😩 Gol da ${this.st.opp}... ${sel.score[0]} x ${sel.score[1]}`, 'info');
    if (sel.screen) { sel.screen.face.map.dispose(); sel.screen.face.map = sel.screen.draw(); sel.screen.face.needsUpdate = true; }
  }
  rojao(x, z) {
    const pts = [];
    const g = new THREE.Group(); g.position.set(x, 0, z);
    const cols = ['#f4d03f', '#27ae60', '#ffffff', '#2f7de1'];
    for (let i = 0; i < 18; i++) { const m = new THREE.Mesh(new THREE.SphereGeometry(0.12, 5, 4), new THREE.MeshBasicMaterial({ color: pick(cols), transparent: true })); g.add(m); pts.push({ m, v: new THREE.Vector3(rand(-1, 1), rand(-0.4, 1), rand(-1, 1)).normalize().multiplyScalar(rand(3, 5)) }); }
    this.game.world.scene.add(g);
    this.fireworks.push({ g, pts, t: 0, delay: rand(0, 0.8) });
  }
  endSelecao() {
    const sel = this.sel, S = this.st, G = this.game;
    while (sel.goals.length) this.goal(sel.goals.shift().bra);
    const [a, b] = sel.score;
    const res = a > b ? 'vence' : a < b ? 'perde para' : 'empata com';
    news(G, `🇧🇷 Brasil ${res} ${a < b ? 'a ' : ''}${S.opp}: ${a} x ${b}`, a > b ? 'O bairro saiu para a rua comemorando, buzinaço e rojão até tarde.' : a < b ? 'Silêncio no bairro. Mas no fim de semana tem pelada para esquecer.' : 'Empate sofrido. O bar ficou cheio até o apito final.');
    if (a > b) G.state.rep = clamp(G.state.rep + (S.telao ? 2 : 1), 0, 100);
    // a galera vai embora pela calçada
    for (const p of [...sel.crowd, ...sel.bars]) { p.cheer = a > b ? rand(1, 3) : 0; p.leave = true; p.path = [{ x: p.c.pos.x, z: SIDEWALK_N + rand(-0.5, 0.5) }, { x: p.c.pos.x + (Math.random() < 0.5 ? -1 : 1) * rand(15, 25), z: SIDEWALK_N + rand(-0.6, 0.6) }]; }
    sel.ending = true;
    S.next = G.time.day + randInt(9, 14); S.opp = pick(RIVAIS); S.ann = false; S.telao = false;
  }

  // ---------- churrasco de fim de pelada ----------
  maybeChurras(b) {
    if (b.kind || b.noMatch) return;
    const G = this.game, s = G.state.lots[b.lot];
    if (!s?.upg?.anexo || this.churras[b.lot] || b.hour < 16 || b.hour >= 22) return;
    const wd = (b.day - 1) % 7;
    if (Math.random() > (wd >= 4 ? 0.4 : 0.22)) return;
    const def = LOT_BY_ID[b.lot], L = lotLayout(def);
    // lugar livre na área de lazer
    const back = -(L.hd + ANNEX_D / 2);
    let spot = null;
    for (let t = 0; t < 12 && !spot; t++) {
      const x = rand(-L.hw + 3, L.hw - 3), z = back + rand(-1.6, 1.6);
      if (!G.state.items.some((it) => it.lot === b.lot && Math.hypot(it.x - (def.cx + x), it.z - (def.cz + z)) < 2.6)) spot = { x: def.cx + x, z: def.cz + z };
    }
    if (!spot) return;
    const ch = { def, spot, group: new THREE.Group(), people: [], until: G.time.now + rand(120, 180), name: b.name, fx: null, t: 0, asked: false };
    G.world.scene.add(ch.group);
    // churrasqueira, mesa de dominó e caixa de som
    const grill = new THREE.Group();
    grill.add(box(0.9, 0.8, 0.6, '#b5533c', 0, 0.4, 0)); grill.add(box(0.8, 0.04, 0.5, '#333', 0, 0.82, 0));
    grill.add(box(0.3, 0.9, 0.3, '#9c4532', 0.3, 1.2, -0.15));
    grill.position.set(spot.x - 1.4, 0.02, spot.z - 0.6); ch.group.add(grill);
    ch.fx = smoke(ch.group, spot.x - 1.4, 0.95, spot.z - 0.6, 6);
    const table = new THREE.Group();
    table.add(box(1.0, 0.05, 0.7, '#f5f5f5', 0, 0.62, 0)); for (const [x, z] of [[-0.42, -0.28], [0.42, -0.28], [-0.42, 0.28], [0.42, 0.28]]) table.add(box(0.04, 0.6, 0.04, '#ddd', x, 0.3, z));
    for (let i = 0; i < 6; i++) table.add(box(0.06, 0.012, 0.12, '#fafafa', -0.25 + i * 0.1, 0.65, rand(-0.1, 0.1)));
    table.position.set(spot.x + 0.9, 0.02, spot.z); ch.group.add(table);
    const speaker = box(0.35, 0.55, 0.3, '#1c1c1c', spot.x + 2.1, 0.3, spot.z - 0.8); ch.group.add(speaker); ch.speaker = speaker;
    const route = annexRoute(def);
    const n = randInt(5, 7);
    for (let i = 0; i < n; i++) {
      const c = person(G, {}, def.cx + rand(-2, 2), SIDEWALK_N + rand(-0.5, 0.5), ch.group);
      const sit = i < 2;
      const at = sit ? { x: spot.x + 0.9 + (i ? 0.62 : -0.62), z: spot.z } : { x: spot.x + rand(-1.8, 1.8), z: spot.z + rand(-1.3, 1.3) };
      ch.people.push({ c, sit, at, path: [...route, at], cheer: 0, heading: i ? -Math.PI / 2 : Math.PI / 2 });
    }
    this.churras[b.lot] = ch;
    G.ui.toast(`🍖 A galera do ${b.name} ficou para um churrasco na área de lazer do ${def.name}`, 'info');
  }
  lateChurras(id) {
    const ch = this.churras[id], G = this.game;
    if (!ch || ch.asked || ch.leaving || G.ui.modalOpen) return;
    ch.asked = true;
    G.ui.showModal({ icon: '🔊', title: 'Vizinho reclamando do som', text: `Já passou das 22h e o churrasco do ${ch.name} no ${ch.def.name} está com o som alto. Os vizinhos estão reclamando.`,
      options: [
        { label: '🙏 Pedir para a galera encerrar', act: () => this.endChurras(id) },
        { label: '🎶 Deixar rolar mais um pouco (o bar vende mais)', act: () => { ch.until = G.time.now + 60; if (Math.random() < 0.5) { G.economy.charge(150, 'fines'); G.state.rep = clamp(G.state.rep - 1, 0, 100); G.ui.toast('📄 A prefeitura multou o barulho: R$ 150', 'warn'); } } },
      ] });
  }
  endChurras(id) {
    const ch = this.churras[id];
    if (!ch || ch.leaving) return;
    ch.leaving = true;
    const back = [...annexRoute(ch.def)].reverse();
    for (const p of ch.people) { p.c.pose = 'idle'; p.c.root.position.y = 0.02; p.path = [...back, { x: ch.def.cx + (Math.random() < 0.5 ? -1 : 1) * rand(16, 26), z: SIDEWALK_N + rand(-0.6, 0.6) }]; }
  }

  update(dt) {
    const G = this.game, sp = G.time.speed, ws = dt * sp;
    const sel = this.sel;
    if (sel) {
      const min = ((G.time.now - sel.start) / 120) * 120;
      while (!sel.ending && sel.goals.length && sel.goals[0].at <= min) this.goal(sel.goals.shift().bra);
      if (sel.screen && !sel.ending) { sel.t -= dt; if (sel.t <= 0) { sel.t = 4; sel.screen.face.map.dispose(); sel.screen.face.map = sel.screen.draw(); sel.screen.face.needsUpdate = true; } }
      let alive = 0;
      for (const p of [...sel.crowd, ...sel.bars]) {
        const done = walk(p, ws, 1.5);
        if (p.leave && done) { p.gone = true; continue; }
        alive++;
        p.cheer -= dt;
        if (done) { p.c.stop(ws); if (!p.bar && G.time.now) p.c.faceTo(p.c.pos.x, p.c.pos.z - 6, dt); p.c.pose = p.cheer > 0 ? 'cheer' : (Math.random() < dt * 0.05 ? 'clap' : p.c.pose === 'clap' && Math.random() < dt ? 'idle' : p.c.pose); }
        p.c.update(sp ? dt : 0);
      }
      for (const p of [...sel.crowd, ...sel.bars]) if (p.gone && !p.disposed) { p.disposed = true; p.c.dispose(); }
      if (!sel.ending) { sel.tb = (sel.tb || 0) - ws; if (sel.tb <= 0) { sel.tb = 6; for (const id of new Set(sel.bars.map((p) => p.bar))) { const d = LOT_BY_ID[id]; G.economy.earn(randInt(15, 35), 'bar', new THREE.Vector3(d.cx + 8, 1.6, d.cz + d.d / 2)); } } }
      if (sel.ending && !alive) { sel.group.removeFromParent(); this.sel = null; }
    }
    for (const f of this.fireworks) {
      if (f.delay > 0) { f.delay -= dt; continue; }
      f.t += dt;
      for (const p of f.pts) {
        const k = f.t;
        p.m.position.set(p.v.x * k, 9 + p.v.y * k - 2.5 * k * k, p.v.z * k);
        p.m.material.opacity = Math.max(0, 1 - k / 1.6);
      }
      if (f.t > 1.6) { f.g.removeFromParent(); for (const p of f.pts) { p.m.geometry.dispose(); p.m.material.dispose(); } f.done = true; }
    }
    this.fireworks = this.fireworks.filter((f) => !f.done);
    for (const id in this.churras) {
      const ch = this.churras[id];
      ch.fx.tick(dt);
      ch.speaker.scale.y = 1 + Math.abs(Math.sin(G.time.now * 9)) * 0.06;
      if (!ch.leaving && G.time.now > ch.until) this.endChurras(id);
      ch.t -= ws;
      if (!ch.leaving && ch.t <= 0) { ch.t = rand(8, 14); G.economy.earn(randInt(12, 28), G.state.lots[id].upg?.bar ? 'bar' : 'churras', new THREE.Vector3(ch.spot.x, 1.6, ch.spot.z)); }
      let alive = 0;
      for (const p of ch.people) {
        if (p.gone) continue;
        const done = walk(p, ws, 1.3);
        if (ch.leaving) { if (done) { p.gone = true; p.c.dispose(); continue; } alive++; p.c.update(sp ? dt : 0); continue; }
        alive++;
        if (done) {
          if (p.sit) { p.c.setPos(p.at.x, p.at.z); p.c.heading = p.heading; p.c.pose = 'sit'; p.c.root.position.y = 0.02 + 0.08; if (Math.random() < dt * 0.3) p.c.play('point', 0.5); }
          else { p.c.stop(ws); p.c.faceTo(ch.spot.x, ch.spot.z, dt); p.c.pose = Math.sin(G.time.now * 3 + p.c.phase) > 0.6 ? 'cheer' : 'idle'; }
        }
        p.c.update(sp ? dt : 0);
      }
      if (ch.leaving && !alive) { ch.fx.dispose(); ch.group.removeFromParent(); delete this.churras[id]; }
    }
  }
  manageHtml() {
    const S = this.st, G = this.game;
    const wd = WEEKDAYS[(S.next - 1) % 7];
    return `<div class="mhead" style="margin-top:8px">🇧🇷 Próximo jogo do Brasil</div><div class="muted small">Brasil x ${S.opp} — dia ${S.next} (${wd}), 16h.${S.telao ? ' 📺 Telão contratado.' : ''} O bairro para: as peladas dessa hora são canceladas e o bar enche.</div>
      <div class="mhead" style="margin-top:8px">🍖 Churrasco de fim de pelada</div><div class="muted small">Com a <b>ampliação do terreno</b>, algumas turmas ficam para um churrasco depois do jogo (rende para o bar). Depois das 22h, os vizinhos reclamam do som.</div>`;
  }
}
