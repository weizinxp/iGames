// Escolinha como negócio: alunos com nome que evoluem, mensalidade, pais na grade, cones no campo,
// olheiro de clube grande, venda com porcentagem ("cria do Travinha") e a visita do ex-aluno famoso
import * as THREE from 'three';
import { LOTS, LOT_BY_ID, BIG_TEAMS, SIDEWALK_N } from '../../config.js';
import { rand, randInt, pick, clamp, fmtMoney } from '../../utils.js';
import { box, mk, mat } from '../../world/Builders.js';
import { plazaLayout } from '../../world/TerrainSystem.js';
import { person, walk, news, frontOf } from './util.js';

const NOMES = ['Pedrinho', 'Joãozinho', 'Davi', 'Enzo', 'Kauã', 'Miguel', 'Arthur', 'Gabriel', 'Heitor', 'Théo', 'Bernardo', 'Lucas', 'Matheus', 'Rafinha', 'Vitinho', 'Caio', 'Biel', 'Nicolas', 'Samuel', 'Benício', 'Murilo', 'Ravi', 'Lorenzo', 'Isaque', 'Juninho', 'Duda', 'Sofia', 'Alice', 'Laura', 'Manu'];
const SOBRE = ['', '', ' da Vila', ' do Morro', ' Canhotinho', ' Pé de Anjo', ' Driblador', ' Foguetinho', ' Paredãozinho'];

export class Escolinha {
  constructor(game) {
    this.game = game; this.key = 'esc';
    this.live = {}; // aula acontecendo: pais, cones, olheiro
    game.on('bookingStart', (b) => { if (b.kind === 'clube') this.startClass(b); });
    game.on('bookingEnd', (b) => { if (b.kind === 'clube') this.endClass(b); });
    game.on('day', (d) => this.onDay(d));
    this.visit = null;
  }
  get st() { const v = this.game.state.vivo; return (v.esc ||= { alunos: [], crias: [], lastScout: -99 }); }
  open() { return LOTS.some((l) => this.game.staff.has(l.id, 'treinador')); }
  maxAlunos() { return Math.min(18, 8 + Math.floor(this.game.state.rep / 10)); }
  novo() {
    const nivel = randInt(28, 46);
    return { id: this.game.state.nextId++, name: pick(NOMES) + pick(SOBRE), age: randInt(8, 14), nivel, pot: clamp(nivel + randInt(10, 45), 40, 94), since: this.game.time.day };
  }
  names(n) {
    const a = this.st.alunos;
    if (!a.length) return null;
    return [...a].sort(() => Math.random() - 0.5).slice(0, n).map((x) => x.name.split(' ')[0]);
  }
  onDay(day) {
    const E = this.st;
    if (!this.open()) return;
    // matrículas novas toda semana, mensalidade todo dia
    if (!E.alunos.length) for (let i = 0; i < 6; i++) E.alunos.push(this.novo());
    if ((day - 1) % 7 === 0) {
      const n = randInt(0, 2);
      for (let i = 0; i < n && E.alunos.length < this.maxAlunos(); i++) E.alunos.push(this.novo());
      for (const a of E.alunos) { a.nivel = Math.min(a.pot, a.nivel + randInt(1, 3)); if (Math.random() < 0.2) a.age++; }
      // quem fez 17 se forma e sai
      const out = E.alunos.filter((a) => a.age >= 17);
      if (out.length) { E.alunos = E.alunos.filter((a) => a.age < 17); this.game.ui.toast(`🎓 ${out.map((a) => a.name.split(' ')[0]).join(', ')} se formou na escolinha`, 'info'); }
    }
    if (E.alunos.length) this.game.economy.earn(E.alunos.length * 4, 'escola');
    // ex-aluno famoso volta para visitar o bairro
    const cria = E.crias.find((c) => !c.visited && day - c.day >= 20);
    if (cria && !this.visit && Math.random() < 0.15) this.startVisit(cria);
  }
  // ---------- aula ----------
  startClass(b) {
    const def = LOT_BY_ID[b.lot], G = this.game, L = { hl: def.fw / 2, hf: def.fd / 2 };
    const s = G.state.lots[def.id];
    const lv = { group: new THREE.Group(), parents: [], scout: null };
    G.world.scene.add(lv.group);
    // cones em zigue-zague numa metade do campo
    const coneMat = mat('#ff7a1a');
    for (let i = 0; i < 8; i++) { const c = mk(new THREE.ConeGeometry(0.13, 0.3, 8), coneMat); c.position.set(def.cx - L.hl * 0.75 + i * 0.75, 0.17, def.cz + (i % 2 ? 0.7 : -0.7)); lv.group.add(c); }
    // pais assistindo da grade (do lado de fora, na calçada)
    if (s.level < 5) {
      const bar = s.upg?.bar ? plazaLayout(def, s.level).area : null;
      const n = randInt(3, 6);
      for (let i = 0; i < n; i++) {
        let x = 0; for (let t = 0; t < 10; t++) { x = rand(-def.w / 2 + 1, def.w / 2 - 1); if (Math.abs(x) > 2.6 && !(bar && x > bar.x0 - 0.3)) break; }
        const c = person(G, {}, def.cx + rand(-14, 14), SIDEWALK_N + rand(-0.6, 0.6), lv.group);
        lv.parents.push({ c, path: [{ x: def.cx + x, z: frontOf(def) + 0.42 }], clap: 0 });
      }
    }
    // olheiro de clube grande, de vez em quando
    const E = this.st;
    const best = [...E.alunos].sort((a, b2) => b2.nivel + b2.pot - a.nivel - a.pot)[0];
    if (best && best.nivel >= 44 && G.time.day - E.lastScout >= 5 && Math.random() < 0.35) {
      E.lastScout = G.time.day;
      const team = pick(BIG_TEAMS);
      const c = person(G, { shirt: '#1f2d3d', pants: '#1f2d3d', regata: false, saia: false, chinelo: null, pattern: null }, def.cx - 14, SIDEWALK_N, lv.group);
      c.arms[1].add(box(0.18, 0.24, 0.03, '#f5f5f5', 0, -0.34, 0.08)); // prancheta
      lv.scout = { c, team, aluno: best, path: [{ x: def.cx - 3.4, z: frontOf(def) + 0.42 }] };
      G.ui.toast(`🕵️ Tem um olheiro do ${team.name} assistindo a aula da escolinha!`, 'info');
    }
    this.live[b.id] = lv;
  }
  endClass(b) {
    const lv = this.live[b.id];
    if (!lv) return;
    delete this.live[b.id];
    lv.leaving = true;
    for (const p of [...lv.parents, ...(lv.scout ? [lv.scout] : [])]) p.path = [{ x: p.c.pos.x + (Math.random() < 0.5 ? -1 : 1) * rand(14, 22), z: SIDEWALK_N + rand(-0.6, 0.6) }];
    this.leavers = [...(this.leavers || []), lv];
    if (lv.scout) setTimeout(() => this.offer(lv.scout), 1500);
  }
  offer(sc) {
    const E = this.st, a = E.alunos.find((x) => x.id === sc.aluno.id);
    if (!a) return;
    const total = Math.round(((a.pot - 38) ** 2) * 12 + a.nivel * 60);
    const cut = Math.round(total * 0.2);
    const opts = [
      { label: `🤝 Aceitar: você recebe 20% (${fmtMoney(cut)})`, act: () => {
        E.alunos = E.alunos.filter((x) => x !== a);
        this.game.economy.earn(cut, 'transfer');
        E.crias.push({ name: a.name, team: sc.team.name, colors: sc.team.colors, day: this.game.time.day });
        this.game.state.rep = clamp(this.game.state.rep + 1, 0, 100);
        this.game.press?.publish({ title: `🌟 Cria do Travinha vai para o ${sc.team.name}`, text: `${a.name}, ${a.age} anos, aluno da escolinha, foi levado pelo olheiro do ${sc.team.name}. O clube recebe ${fmtMoney(cut)}.`, quote: `"Aprendi tudo aqui no campinho do bairro." — ${a.name.split(' ')[0]}` });
      } },
      { label: '🙅 Recusar: ele fica e ganha confiança', act: () => { a.pot = Math.min(95, a.pot + 2); this.game.ui.toast(`${a.name.split(' ')[0]} ficou feliz de continuar na escolinha`, 'info'); } },
    ];
    if (this.game.state.team) opts.splice(1, 0, { label: '🛡️ Levar para a base do seu clube', act: () => {
      E.alunos = E.alunos.filter((x) => x !== a);
      this.game.club.youth().push({ id: this.game.state.nextId++, name: a.name, pos: pick(['DEF', 'MEI', 'ATA']), age: Math.max(15, a.age), ovr: a.nivel, pot: a.pot, wage: 15, talent: true });
      this.game.ui.toast(`🛡️ ${a.name} agora é da base do ${this.game.state.club.name}`, 'good');
      this.game.emit('teamChanged');
    } });
    this.game.ui.showModal({ icon: '🕵️', title: `O ${sc.team.name} quer o ${a.name.split(' ')[0]}`,
      text: `O olheiro gostou de <b>${a.name}</b> (${a.age} anos, nível ${a.nivel}, potencial ${a.pot}).<br>Proposta: ele vai para a base do ${sc.team.name} por ${fmtMoney(total)}, e a escolinha fica com 20%.`, options: opts });
  }
  // ---------- visita do ex-aluno famoso ----------
  startVisit(cria) {
    const G = this.game;
    const def = LOTS.filter((l) => G.state.lots[l.id].opened).sort((a, b) => G.state.lots[b.id].level - G.state.lots[a.id].level)[0];
    if (!def) return;
    cria.visited = true;
    const group = new THREE.Group(); G.world.scene.add(group);
    const x = def.cx - 5, z = SIDEWALK_N - 0.2;
    const star = person(G, { shirt: cria.colors?.[0] || '#f4d03f', pattern: null }, def.cx - 20, z, group);
    const kids = [];
    for (let i = 0; i < 9; i++) {
      const c = person(G, { scale: rand(0.66, 0.8) }, def.cx + (Math.random() < 0.5 ? -1 : 1) * rand(8, 18), SIDEWALK_N + rand(-0.6, 0.6), group);
      const a = (i / 9) * Math.PI * 2;
      kids.push({ c, path: [{ x: x + Math.cos(a) * 1.3, z: z + Math.sin(a) * 0.9 }] });
    }
    this.visit = { group, star: { c: star, path: [{ x, z }] }, kids, until: G.time.now + 150, x, z };
    G.state.rep = clamp(G.state.rep + 2, 0, 100);
    G.ui.toast(`⭐ ${cria.name}, cria da escolinha que joga no ${cria.team}, voltou para visitar o bairro!`, 'good');
    news(G, `⭐ ${cria.name} visita o campinho onde começou`, `Hoje no ${cria.team}, o ex-aluno da escolinha voltou ao bairro, distribuiu autógrafos e tirou foto com a criançada.`, `"Nunca esqueço de onde eu vim." — ${cria.name.split(' ')[0]}`);
  }
  update(dt) {
    const G = this.game, sp = G.time.speed, ws = dt * sp;
    for (const id in this.live) {
      const lv = this.live[id];
      for (const p of lv.parents) {
        if (walk(p, ws, 1.2)) { p.c.stop(ws); p.c.faceTo(p.c.pos.x, p.c.pos.z - 5, dt); p.c.pose = (p.clap -= dt) > 0 ? 'clap' : 'idle'; if (p.clap < -4 && Math.random() < dt * 0.15) p.clap = rand(1, 2); }
        p.c.update(sp ? dt : 0);
      }
      const sc = lv.scout;
      if (sc) { if (walk(sc, ws, 1.1)) { sc.c.stop(ws); sc.c.faceTo(sc.c.pos.x, sc.c.pos.z - 5, dt); } sc.c.update(sp ? dt : 0); }
    }
    if (this.leavers) {
      for (const lv of this.leavers) {
        let alive = 0;
        for (const p of [...lv.parents, ...(lv.scout ? [lv.scout] : [])]) { if (!walk(p, ws, 1.3)) alive++; p.c.pose = 'idle'; p.c.update(sp ? dt : 0); }
        if (!alive) { for (const p of [...lv.parents, ...(lv.scout ? [lv.scout] : [])]) p.c.dispose(); lv.group.removeFromParent(); lv.done = true; }
      }
      this.leavers = this.leavers.filter((l) => !l.done);
    }
    const v = this.visit;
    if (v) {
      if (walk(v.star, ws, 1.2)) { v.star.c.stop(ws); v.star.c.faceTo(v.x, v.z + 3, dt); if (Math.random() < dt * 0.5) v.star.c.play('point', 0.7); }
      v.star.c.update(sp ? dt : 0);
      for (const k of v.kids) { if (walk(k, ws, 1.6)) { k.c.stop(ws); k.c.faceTo(v.x, v.z, dt); k.c.pose = Math.sin(G.time.now * 2 + k.c.phase) > 0.3 ? 'cheer' : 'idle'; } k.c.update(sp ? dt : 0); }
      if (G.time.now > v.until) { v.star.c.dispose(); for (const k of v.kids) k.c.dispose(); v.group.removeFromParent(); this.visit = null; }
    }
  }
  manageHtml() {
    const E = this.st;
    if (!this.open()) return `<div class="mhead">🎓 Escolinha</div><div class="muted small">Contrate um <b>treinador</b> em algum campo para abrir a escolinha: alunos com nome, mensalidade, pais assistindo e olheiros de clube grande.</div>`;
    const top = [...E.alunos].sort((a, b) => b.pot - a.pot).slice(0, 4).map((a) => `<div class="fr"><span>⚽ <b>${a.name}</b> <span class="pill gray">${a.age} anos</span></span><b>${a.nivel} → ${a.pot}</b></div>`).join('');
    const crias = E.crias.length ? `<div class="muted small">🌟 Crias do Travinha: ${E.crias.map((c) => `${c.name} (${c.team})`).join(', ')}</div>` : '';
    return `<div class="mhead">🎓 Escolinha · ${E.alunos.length}/${this.maxAlunos()} alunos · ${fmtMoney(E.alunos.length * 4)}/dia</div>${top}
      <div class="muted small">Nível → potencial. Os alunos evoluem toda semana. Quando um olheiro aparecer, a escolinha pode ganhar 20% da venda.</div>${crias}`;
  }
}
