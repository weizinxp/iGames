// Área de lazer com movimento: gente do bairro vem pelo caminho, compra na máquina de refri e nos carrinhos,
// senta nos bancos, dá uma volta e vai embora. Quanto mais coisa na área, mais gente (uns gatos pingados).
import { LOTS, ITEMS, SIDEWALK_N, annexRoute } from '../../config.js';
import { rand, randInt, pick } from '../../utils.js';
import { itemFootprint } from '../../world/TerrainSystem.js';
import { person, walk } from './util.js';

const SITS = ['bench', 'bleacher'];

export class Lazer {
  constructor(game) { this.game = game; this.key = 'lazer'; this.v = {}; }
  annexItems(def) {
    const back = def.cz - def.d / 2;
    return this.game.state.items.filter((it) => it.lot === def.id && it.z < back);
  }
  spot(it) {
    // frente do item (onde a pessoa fica para comprar ou sentar)
    const [w, d] = itemFootprint(it.type, it.rot);
    const a = -it.rot * Math.PI / 2, fx = Math.sin(a), fz = Math.cos(a);
    const cx = it.x + w / 2, cz = it.z + d / 2;
    if (SITS.includes(it.type)) { const off = rand(-0.5, 0.5), ax = Math.cos(a), az = -Math.sin(a); return { x: cx + ax * off + fx * 0.05, z: cz + az * off + fz * 0.05, h: Math.atan2(fx, fz), sit: true, near: { x: cx + ax * off + fx * 0.5, z: cz + az * off + fz * 0.5 } }; }
    const k = d / 2 + 0.6 + rand(0, 0.5);
    return { x: cx + fx * k + rand(-0.3, 0.3), z: cz + fz * k, face: { x: cx, z: cz }, buy: ITEMS[it.type].vendor };
  }
  plan(def, items) {
    // 1 a 3 paradas na área de lazer, depois volta pelo caminho
    const steps = [];
    const n = randInt(1, 3);
    for (let i = 0; i < n; i++) {
      const it = pick(items);
      if (ITEMS[it.type].vendor || SITS.includes(it.type)) steps.push({ it, s: this.spot(it) });
      else steps.push({ wander: { x: it.x + rand(-1.5, 2.5), z: it.z + rand(-1.5, 2.5) } });
    }
    return steps;
  }
  next(p, def) {
    const step = p.steps.shift();
    p.st = 'walk';
    if (!step) { p.leaving = true; p.path = [...p.route].reverse().concat([{ x: def.cx + (Math.random() < 0.5 ? -1 : 1) * rand(14, 24), z: SIDEWALK_N + rand(-0.6, 0.6) }]); return; }
    if (step.wander) { p.doing = 'look'; p.cur = null; p.path = [step.wander]; }
    else if (step.s.sit) { p.doing = 'sit'; p.cur = step.s; p.path = [step.s.near]; }
    else { p.doing = 'buy'; p.cur = step.s; p.path = [{ x: step.s.x, z: step.s.z }]; }
  }
  update(dt) {
    const G = this.game, sp = G.time.speed, ws = dt * sp, h = G.time.hour;
    this._t = (this._t || 0) - dt;
    for (const def of LOTS) {
      const V = (this.v[def.id] ||= { people: [], t: rand(1, 4) });
      const s = G.state.lots[def.id];
      const items = s.opened && s.upg?.anexo ? this.annexItems(def) : [];
      const useful = items.filter((it) => ITEMS[it.type].vendor || SITS.includes(it.type));
      // de dia e começo da noite; com jogo no campo vem mais gente
      const open = h >= 8 && h < 22;
      const busy = G.booking.current(def.id) ? 1.5 : 1;
      const want = open && useful.length ? Math.min(9, Math.round((1 + items.length * 0.7) * busy)) : 0;
      V.t -= dt;
      if (sp && V.t <= 0 && V.people.length < want) {
        V.t = rand(2.5, 6) / sp;
        const side = Math.random() < 0.5 ? -1 : 1;
        const c = person(G, { scale: Math.random() < 0.2 ? rand(0.7, 0.8) : rand(0.93, 1.06) }, def.cx + side * rand(6, 14), SIDEWALK_N + rand(-0.7, 0.7));
        const route = annexRoute(def);
        V.people.push({ c, path: [...route], st: 'walk', doing: null, steps: this.plan(def, items), route, wait: 0 });
      }
      for (const p of V.people) {
        const c = p.c;
        if (p.st === 'walk') {
          if (walk(p, ws, 1.25)) {
            if (p.leaving) { p.gone = true; continue; }
            if (p.doing) {
              // chegou: compra, senta ou só olha
              p.st = 'act';
              p.wait = p.doing === 'sit' ? rand(12, 30) : p.doing === 'buy' ? rand(3, 6) : rand(2, 5);
              if (p.doing === 'sit') { c.setPos(p.cur.x, p.cur.z); c.heading = p.cur.h; c.moveSpeed = 0; c.pose = 'sit'; }
            } else this.next(p, def);
          }
        } else if (p.st === 'act') {
          p.wait -= ws;
          if (p.doing !== 'sit') { c.stop(ws); if (p.cur?.face) c.faceTo(p.cur.face.x, p.cur.face.z, dt); if (Math.random() < dt * 0.3) c.play('point', 0.6); }
          if (p.wait <= 0) {
            if (p.doing === 'buy' && p.cur?.buy) G.economy.earn(randInt(p.cur.buy[0], p.cur.buy[1]), 'food');
            c.pose = 'idle'; p.doing = null; this.next(p, def);
          }
        }
        c.root.position.y = p.st === 'act' && p.doing === 'sit' ? 0.08 : c.pos.z > -5.6 ? 0.16 : 0.02;
        c.update(sp ? dt : 0);
      }
      for (let i = V.people.length - 1; i >= 0; i--) if (V.people[i].gone) { V.people[i].c.dispose(); V.people.splice(i, 1); }
    }
  }
}
