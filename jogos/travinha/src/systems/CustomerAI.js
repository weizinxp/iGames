// Clientes: chegam pela calçada, esperam, jogam, descansam, lancham, usam o vestiário e vão embora
import * as THREE from 'three';
import { LOT_BY_ID, LEVELS, GROUPS, SHIRTS, SKINS, HAIRS, CASUAL, SIDEWALK_N, MIN_PER_SEC, ITEMS, annexAccess, annexRoute, planWalk } from '../config.js';
import { rand, randInt, pick, clamp } from '../utils.js';
import { Character, casualLook } from '../world/Character.js';
import { Match } from './FootballSimulation.js';
import { makeTrophy } from './PressSystem.js';
import { lotLayout, itemFootprint, plazaLayout } from '../world/TerrainSystem.js';

const FAN_BASE = { criancas: 4, adolescentes: 3, adultos: 2, amigos: 3, escolinha: 7, amador: 9 };

const big2 = (b) => ['torneio', 'liga', 'grande', 'clube'].includes(b.kind);

class Group {
  constructor(game, b) {
    this.game = game; this.b = b;
    this.def = LOT_BY_ID[b.lot];
    this.type = GROUPS[b.type];
    this.L = lotLayout(this.def);
    this.match = null; this.done = false;
    this.state = 'arriving';
    let [shirtA, shirtB] = (() => { const a = pick(SHIRTS); let c = pick(SHIRTS); while (c === a) c = pick(SHIRTS); return [a, c]; })();
    if (b.colors) [shirtA, shirtB] = b.colors;
    else if (b.kind === 'clube') { const cl = game.state.club; shirtA = cl.colors[0]; shirtB = cl.colors[1]; }
    const shortsA = pick(['#ffffff', '#1d2b3a', '#2c3e50', '#111111']);
    const shortsB = pick(['#ffffff', '#1d2b3a', '#3d3d3d', '#7f1d1d']);
    const side = Math.random() < 0.5 ? -1 : 1;
    // uniforme de cada time: desenho, segunda cor e números
    const kitFor = (shirt, shorts) => {
      const r = Math.random();
      const pattern = r < 0.4 ? 'liso' : r < 0.6 ? 'listrado' : r < 0.72 ? 'metade' : r < 0.86 ? 'faixa' : 'horizontal';
      const light = new THREE.Color(shirt).getHSL({}).l > 0.6;
      return { pattern, shirt2: pattern === 'metade' ? pick(SHIRTS.filter((c) => c !== shirt)) : light ? shorts === '#ffffff' ? '#1d2b3a' : shorts : '#ffffff', nums: [...Array(20).keys()].map((n) => n + 2).sort(() => Math.random() - 0.5) };
    };
    const kits = [kitFor(shirtA, shortsA), kitFor(shirtB, shortsB)];
    const socks = [shirtA, shirtB];
    // o time do clube joga sempre com o uniforme escolhido na aba Time
    const myIdx = game.vivo?.club?.myTeamIndex(b) ?? -1;
    if (myIdx >= 0) {
      const ck = game.vivo.club.kit();
      if (myIdx === 0) { shirtA = ck.shirt; } else { shirtB = ck.shirt; }
      kits[myIdx] = { ...kits[myIdx], pattern: ck.pattern, shirt2: ck.shirt2 };
      socks[myIdx] = ck.socks; this.myShorts = [myIdx, ck.shorts];
    }
    const numbered = b.kind || b.size >= 10 || Math.random() < 0.5;
    this.members = [];
    // times de campeonato, liga e jogos grandes chegam de ônibus
    this.bus = game.fanfare?.isBig(b) && game.fanfare.busFor(b) ? game.fanfare.door(b) : null;
    const def = this.def;
    const frontZ = def.cz + def.d / 2;
    const fieldFront = def.cz + this.L.hf;
    const names = game.community?.namesFor(b) || [];
    for (let i = 0; i < b.size; i++) {
      const coach = (this.type.coach && i === b.size - 1) || (b.scouts && i >= b.size - 2) || (b.teacher && i === b.size - 1);
      const team = i % 2;
      const c = coach
        ? new Character({ shirt: '#2e5aac', shorts: '#2e5aac', skin: pick(SKINS), hair: pick(HAIRS), scale: 1, socks: '#2e5aac' })
        : new Character({ shirt: team ? shirtB : shirtA, shorts: this.myShorts?.[0] === team ? this.myShorts[1] : team ? shortsB : shortsA, skin: pick(SKINS), hair: b.veterans ? pick(['#d9d9d9', '#bfbfbf', '#eeeeee']) : pick(HAIRS), scale: this.type.scale * rand(0.94, 1.06), socks: socks[team], shoes: i === 0 && game.community?.starFor(b) ? '#f2c230' : i % 5 === 3 ? pick(['#39d353', '#ff4fa3', '#ffd400', '#00c2ff', '#ffffff']) : undefined,
            pattern: kits[team].pattern, shirt2: kits[team].shirt2, number: numbered ? (i < 2 ? 0 : kits[team].nums.pop()) : 0, capitao: i === 2 || i === 3 });
      const bus = this.bus;
      const sx = bus ? bus.x + rand(-0.3, 0.3) : def.cx + side * rand(7, 13), sz = bus ? bus.z + rand(-0.2, 0.2) : SIDEWALK_N + rand(-0.8, 0.8);
      c.setPos(sx, sz);
      c.root.position.y = 0.16;
      game.world.scene.add(c.root);
      const gather = { x: def.cx + rand(-3.5, 3.5), z: fieldFront + rand(0.7, Math.max(0.9, this.L.m - 0.8)) };
      this.members.push({
        c, team, coach, name: coach ? null : names[i], delay: bus ? 2.6 + i * 0.3 : rand(0, 2.2), arrived: false,
        path: [{ x: def.cx + rand(-1, 1), z: SIDEWALK_N + rand(-0.4, 0.4) }, { x: def.cx + rand(-0.8, 0.8), z: frontZ - 1 }, gather],
        state: 'walk', timer: 0,
      });
    }
    this.shirts = [shirtA, shirtB];
    this.fans = [];
    this.spawnFans(side);
  }

  // ---------- Torcida ----------
  spawnFans(side) {
    const game = this.game, def = this.def, b = this.b;
    const level = game.state.lots[def.id].level;
    const base = FAN_BASE[b.type] || 2;
    let n = b.fanCount !== undefined ? b.fanCount : Math.round(base * (0.6 + game.state.rep / 60) * [0, 1, 1.3, 1.8, 2.2, 2.6][level] * rand(0.7, 1.3) * (game.state.lots[def.id].upg?.placar ? 1.15 : 1));
    const party = !!b.noMatch;
    if (!party && b.kind !== 'rival') n += game.socios?.fanBonus(['torneio', 'liga', 'grande'].includes(b.kind)) || 0;
    const seats = game.customers.freeSeats(def.id);
    game.state.stats.fansToday = (game.state.stats.fansToday || 0) + (b.fanCount ?? n);
    if (b.kind !== 'rival') game.progress?.count('fans', b.fanCount ?? n);
    const arena = game.terrain.views[def.id].arenaSeats;
    if ((seats.length && n >= seats.length) || (arena && (b.fanCount || 0) >= arena.length * 0.95)) game.progress?.count('fullstand', 1);
    if (level >= 5 && !party) return; // na arena a torcida é desenhada pelo CrowdSystem
    const hasStore = game.state.items.some((it) => it.type === 'store');
    // quem paga e consome continua sendo n; o resto é público "de graça" para a arquibancada não ficar vazia
    const real = n;
    if (!party) {
      const big = ['torneio', 'liga', 'grande', 'clube'].includes(b.kind);
      const fill = big ? 0.55 + game.state.rep / 250 : 0.18 + game.state.rep / 300;
      const look = seats.length ? Math.round(seats.length * Math.min(0.95, fill) * rand(0.85, 1.15)) : (big ? 12 : 5);
      n = Math.max(n, look);
    }
    const standing = party ? 45 : seats.length ? (big2(b) ? 12 : 0) : (big2(b) ? 14 : 9);
    n = Math.min(n, (party ? 0 : seats.length) + standing, party ? 45 : 40);
    if (!party && level < 5) this.spawnCuriosos(side, big2(b) ? randInt(3, 5) : randInt(1, 3));
    if (n <= 0) return;
    // embaralha assentos, preferindo os do meio
    seats.sort((a, c) => Math.abs(a.x - def.cx) - Math.abs(c.x - def.cx) + rand(-2.5, 2.5));
    const fieldFront = def.cz + this.L.hf;
    const frontZ = def.cz + def.d / 2;
    const aroundSide = level >= 3 ? 1 : (Math.random() < 0.5 ? -1 : 1);
    for (let i = 0; i < n; i++) {
      const team = Math.random() < 0.7 ? i % 2 : -1;
      const kid = Math.random() < (b.type === 'escolinha' ? 0.15 : 0.3);
      const clubFan = team < 0 && hasStore && Math.random() < 0.4;
      const c = new Character(casualLook({
        shirt: team >= 0 && Math.random() < 0.75 ? this.shirts[team] : clubFan ? game.state.club.colors[0] : pick(CASUAL),
        shorts: pick(['#3b4a5a', '#6b5b4b', '#2c3e50', '#8e7f6f', '#c9b79c']),
        skin: pick(SKINS), hair: pick(HAIRS), scale: kid ? rand(0.68, 0.78) : rand(0.92, 1.06),
        ...(clubFan ? { pattern: 'listrado', shirt2: game.state.club.colors[1] } : {}),
      }));
      c.setPos(def.cx + side * rand(4, 9), SIDEWALK_N + rand(-0.8, 0.8));
      c.root.position.y = 0.16;
      game.world.scene.add(c.root);
      let seat = null, spot;
      if (party) {
        spot = { x: def.cx + rand(-this.L.hl + 0.5, this.L.hl - 0.5), z: def.cz + rand(-this.L.hf + 0.5, this.L.hf - 0.5) };
      } else if (i < seats.length) {
        seat = seats[i];
        game.customers.takeSeat(def.id, seat.key);
        spot = { x: seat.x + Math.sin(seat.heading) * 0.55, z: seat.z + Math.cos(seat.heading) * 0.55 };
      } else {
        spot = { x: def.cx + rand(-this.L.hl + 1, this.L.hl - 1), z: def.cz - this.L.hf - rand(0.9, 1.7) };
      }
      if (spot.z < def.cz - def.d / 2) {
        // assento na área de lazer: vai pela calçada e pelo caminho, nunca pelo campo
        const path = [...annexRoute(def), { x: spot.x, z: spot.z }];
        this.fans.push({ c, team, seat, path, back: [], state: 'walk', delay: rand(0, 1.5), cheer: 0, clap: 0, extra: i >= real, annex: true });
        continue;
      }
      const path = [{ x: def.cx + rand(-1, 1), z: SIDEWALK_N + rand(-0.4, 0.4) }, { x: def.cx + rand(-0.8, 0.8), z: frontZ - 1 }];
      if (spot.z < def.cz) {
        const sx = def.cx + aroundSide * (this.L.hl + 2.1);
        path.push({ x: sx, z: fieldFront + 1 }, { x: sx, z: def.cz - this.L.hf - 1.6 });
      }
      path.push({ x: spot.x, z: spot.z });
      this.fans.push({ c, team, seat, path, back: path.slice(1, -1).reverse(), state: 'walk', delay: rand(0, 1.5), cheer: 0, clap: 0, extra: i >= real });
    }
  }
  // curiosos: quem passa na calçada para na cerca, assiste um pouco e vai embora
  spawnCuriosos(side, k) {
    const game = this.game, def = this.def, L = this.L;
    const lv = game.state.lots[def.id].level;
    const bar = game.state.lots[def.id].upg?.bar ? plazaLayout(def, lv).area : null;
    const frontZ = def.cz + def.d / 2;
    for (let i = 0; i < k; i++) {
      let x = 0;
      for (let t = 0; t < 12; t++) {
        x = rand(-L.hw + 1, L.hw - 1);
        if (Math.abs(x) < 2.6) continue; // entrada
        if (bar && x > bar.x0 - 0.3) continue; // balcão do bar
        break;
      }
      const c = new Character(casualLook({ shirt: pick(CASUAL), shorts: pick(['#3b4a5a', '#6b5b4b', '#2c3e50']), skin: pick(SKINS), hair: pick(HAIRS), scale: Math.random() < 0.2 ? rand(0.7, 0.8) : rand(0.92, 1.06) }));
      const sx = def.cx + side * rand(9, 15);
      c.setPos(sx, SIDEWALK_N + rand(-0.6, 0.6)); c.root.position.y = 0.16;
      game.world.scene.add(c.root);
      const spot = { x: def.cx + x, z: frontZ + 0.42 };
      const away = { x: def.cx + (Math.random() < 0.5 ? -1 : 1) * rand(18, 26), z: SIDEWALK_N + rand(-0.6, 0.6) };
      this.fans.push({ c, team: -1, seat: null, path: [spot], back: [], state: 'walk', delay: rand(2, 25), cheer: 0, clap: 0, extra: true, curioso: true, stay: rand(18, 60), away });
    }
  }
  sitY(f) { return f.seat.y + 0.08 - 0.31 * f.c.scale; }
  updateFans(dt, ws, gm) {
    const def = this.def;
    const ball = this.match ? { x: this.match.cx + this.match.bp.x, z: this.match.cz + this.match.bp.z } : { x: def.cx, z: def.cz };
    for (const f of this.fans) {
      if (f.gone) continue;
      const c = f.c;
      if (f.delay > 0) { f.delay -= ws; c.update(dt); continue; }
      if (f.state === 'walk') {
        const t = f.path[0];
        if (!t) {
          f.state = 'watch';
          if (f.seat) { c.setPos(f.seat.x, f.seat.z); c.heading = f.seat.heading; c.moveSpeed = 0; }
        } else {
          if (c.moveTo(t.x, t.z, 2.1, ws, 0.12)) f.path.shift();
          c.root.position.y = c.pos.z > def.cz + def.d / 2 ? 0.16 : 0;
        }
      } else if (f.state === 'watch') {
        f.cheer -= dt; f.clap -= dt;
        if (f.curioso && (f.stay -= ws) <= 0) { c.pose = 'idle'; f.plan = [{ go: f.away, despawn: true }]; f.state = 'leave'; c.update(dt); continue; }
        if (this.b.noMatch) {
          // festa: o povo circula, conversa e dança
          f.wander = (f.wander ?? rand(1, 4)) - ws;
          if (f.wander <= 0) { f.wander = rand(3, 8); f.tx = def.cx + rand(-this.L.hl + 0.5, this.L.hl - 0.5); f.tz = def.cz + rand(-this.L.hf + 0.5, this.L.hf - 0.5); if (Math.random() < 0.35) f.cheer = rand(1.5, 3); }
          if (f.tx !== undefined && !c.moveTo(f.tx, f.tz, 1.1, ws, 0.15)) { c.pose = 'idle'; c.update(dt); continue; }
        }
        if (!f.seat) c.faceTo(ball.x, ball.z, dt * 0.6);
        if (f.cheer <= 0 && f.clap <= 0 && this.state === 'playing' && Math.random() < dt * 0.04) f.clap = rand(1, 2.5);
        if (f.cheer > 0) c.pose = 'cheer';
        else if (f.clap > 0) c.pose = 'clap';
        else c.pose = f.seat ? 'sit' : 'idle';
        if (f.seat) c.root.position.y = c.pose === 'sit' ? this.sitY(f) : f.seat.y;
      } else if (f.state === 'leave') {
        const step = f.plan[0];
        if (!step) { this.despawnFan(f); continue; }
        if (step.go) {
          if (c.moveTo(step.go.x, step.go.z, 1.35, ws, 0.12)) { f.plan.shift(); if (step.despawn) { this.despawnFan(f); continue; } }
          c.root.position.y = c.pos.z > def.cz + def.d / 2 ? 0.16 : 0;
        } else if (step.buy !== undefined) {
          c.stop(ws); step.buy -= gm;
          if (step.buy <= 0) { f.plan.shift(); const pr = ITEMS[step.vendor].vendor; this.game.economy.earn(randInt(pr[0], pr[1]), 'food', new THREE.Vector3(c.pos.x, 1.6, c.pos.z)); }
        }
      }
      c.update(dt);
    }
  }
  fansLeave() {
    const def = this.def;
    const vendors = this.game.state.items.filter((it) => it.lot === def.id && ITEMS[it.type].vendor);
    const frontZ = def.cz + def.d / 2;
    this.queues = this.queues || {};
    for (const f of this.fans) {
      if (f.gone) continue;
      if (f.seat) this.game.customers.freeSeat(def.id, f.seat.key);
      f.c.pose = 'idle'; f.c.root.position.y = 0;
      if (f.curioso) { f.c.pose = 'idle'; f.plan = [{ go: f.away, despawn: true }]; f.state = 'leave'; f.delay = rand(0, 1.5); continue; }
      const plan = [];
      const st = { inA: !!f.annex && f.state === 'watch', out: false };
      if (f.state === 'watch') for (const p of f.back) plan.push({ go: p });
      else if (f.annex) { st.out = true; } // ainda vinha pela calçada
      else plan.push({ go: { x: def.cx, z: frontZ - 1 } });
      if (vendors.length && Math.random() < (f.extra ? 0.15 : 0.4)) {
        const v = pick(vendors);
        const [w, d] = itemFootprint(v.type, v.rot);
        const a = -v.rot * Math.PI / 2;
        const q = (this.queues[v.id] = (this.queues[v.id] || 0) + 1) - 1;
        const k = d / 2 + 0.6 + q * 0.5;
        const spot = { x: v.x + w / 2 + Math.sin(a) * k, z: v.z + d / 2 + Math.cos(a) * k };
        planWalk(def, st, plan, spot);
        plan.push({ buy: rand(2, 4), vendor: v.type });
      }
      const side = Math.random() < 0.5 ? -1 : 1;
      planWalk(def, st, plan, { x: def.cx + rand(-1, 1), z: SIDEWALK_N + rand(-0.5, 0.5) });
      plan.push({ go: { x: def.cx + side * rand(20, 28), z: SIDEWALK_N + rand(-0.6, 0.6) }, despawn: true });
      f.plan = plan; f.state = 'leave'; f.delay = rand(0, 1.5);
    }
  }
  despawnFan(f) {
    f.gone = true; f.c.dispose();
    if (f.seat) this.game.customers.freeSeat(this.def.id, f.seat.key);
  }
  fanCount() { return this.fans.filter((f) => !f.gone && !f.extra && f.state === 'watch').length; }
  crowdCount() { return this.fans.filter((f) => !f.gone && f.state === 'watch').length; }
  walkSpeed(m) { return (m.c.scale < 0.8 ? 1.45 : 1.3); }
  follow(m, dt) {
    if (!m.path.length) { m.c.stop(dt); return true; }
    const t = m.path[0];
    if (m.c.moveTo(t.x, t.z, this.walkSpeed(m), dt, 0.12)) m.path.shift();
    m.c.root.position.y = m.c.pos.z > this.def.cz + this.def.d / 2 ? 0.16 : 0;
    return m.path.length === 0;
  }
  startMatch() {
    const cap = LEVELS[this.game.state.lots[this.def.id].level].cap + (this.def.big ? 4 : 0);
    const players = this.members.filter((m) => !m.coach);
    const n = Math.min(players.length - (players.length % 2), cap);
    const playing = players.slice(0, n);
    const reserves = players.slice(n);
    playing.forEach((m, i) => { m.state = 'playing'; m.team = i % 2; m.c.pose = 'idle'; });
    const fieldFront = this.def.cz + this.L.hf;
    reserves.forEach((m, i) => {
      m.state = 'reserve'; m.spot = { x: this.def.cx - 4 + i * 0.8, z: fieldFront + 0.9 };
    });
    for (const m of this.members) if (m.coach) { m.state = 'coach'; m.spot = { x: this.def.cx + 3.5, z: fieldFront + 0.7 }; }
    // o craque do bairro (primeiro do grupo fixo) joga na linha e é melhor que os outros
    const star = this.game.community?.starFor(this.b) ? this.members[0] : null;
    this.match = new Match(this.game, this.def, playing.map((m) => ({ char: m.c, team: m.team, star: m === star })), this.type, this.b);
    this.state = 'playing';
  }
  // Atividades depois do jogo
  leave() {
    if (this.match) { this.match.end(); this.match = null; }
    this.b.fans = this.fanCount();
    this.fansLeave();
    this.state = 'post';
    const def = this.def, game = this.game;
    const items = game.state.items.filter((it) => it.lot === def.id);
    const benches = items.filter((it) => it.type === 'bench');
    const vendors = items.filter((it) => ITEMS[it.type].vendor);
    const level = game.state.lots[def.id].level;
    const fieldFront = def.cz + this.L.hf;
    const gate = { x: def.cx, z: fieldFront + 0.8 };
    const frontZ = def.cz + def.d / 2;
    const exit = (m) => {
      const side = Math.random() < 0.5 ? -1 : 1;
      if (this.bus && !m.coach) return [{ x: def.cx + rand(-0.8, 0.8), z: frontZ - 0.8 }, { x: this.bus.x - 0.5, z: SIDEWALK_N + 0.2 }, { x: this.bus.x, z: this.bus.z, despawn: true }];
      return [{ x: def.cx + rand(-0.8, 0.8), z: frontZ - 0.8 }, { x: def.cx + rand(-1, 1), z: SIDEWALK_N + rand(-0.5, 0.5) }, { x: def.cx + side * rand(22, 30), z: SIDEWALK_N + rand(-0.6, 0.6), despawn: true }];
    };
    this.queues = this.queues || {};
    for (const m of this.members) {
      m.c.action = null; m.c.pose = 'idle';
      const plan = [];
      const st = { inA: false, out: false };
      if (m.state === 'playing' || m.state === 'reserve') plan.push({ go: gate });
      if (level >= 3 && Math.random() < 0.5) {
        const L = this.L;
        const door = { x: def.cx + L.locker.x + L.locker.w * 0.25, z: def.cz + L.locker.z + L.locker.d / 2 + 0.45 };
        plan.push({ go: door }, { hide: rand(4, 8) });
      }
      if (benches.length && Math.random() < 0.45) {
        const bnc = pick(benches);
        const [w, d] = itemFootprint('bench', bnc.rot);
        const cx = bnc.x + w / 2, cz = bnc.z + d / 2;
        const a = -bnc.rot * Math.PI / 2;
        const along = { x: Math.cos(a), z: -Math.sin(a) }, fwd = { x: Math.sin(a), z: Math.cos(a) };
        const off = rand(-0.5, 0.5);
        planWalk(def, st, plan, { x: cx + along.x * off + fwd.x * 0.45, z: cz + along.z * off + fwd.z * 0.45 });
        plan.push(
          { sit: rand(5, 12), at: { x: cx + along.x * off + fwd.x * 0.05, z: cz + along.z * off + fwd.z * 0.05 }, heading: Math.atan2(fwd.x, fwd.z) });
      }
      if (vendors.length && Math.random() < 0.6) {
        const v = pick(vendors);
        const [w, d] = itemFootprint(v.type, v.rot);
        const a = -v.rot * Math.PI / 2;
        const fwd = { x: Math.sin(a), z: Math.cos(a) };
        const q = (this.queues[v.id] = (this.queues[v.id] || 0) + 1) - 1;
        const k = d / 2 + 0.6 + q * 0.5;
        planWalk(def, st, plan, { x: v.x + w / 2 + fwd.x * k, z: v.z + d / 2 + fwd.z * k });
        plan.push({ buy: rand(2, 4), face: { x: v.x + w / 2, z: v.z + d / 2 }, vendor: v.type });
      }
      const ex = exit(m);
      if (st.inA) ex.shift(); // volta da área de lazer já pela calçada
      for (const p of ex) planWalk(def, st, plan, { x: p.x, z: p.z }, p.despawn ? { despawn: true } : {});
      m.plan = plan; m.state = 'post'; m.timer = 0;
    }
  }
  // ---------- Festa do campeão ----------
  ceremony(team, onPhoto) {
    if (this.match) { this.match.end(); this.match = null; }
    const def = this.def, L = this.L;
    const capIdx = team ? 3 : 2;
    const winners = this.members.filter((m) => !m.coach && m.team === team);
    const captain = winners.find((m) => this.members.indexOf(m) === capIdx) || winners[0];
    const others = winners.filter((m) => m !== captain);
    // capitão na frente, o time em duas fileiras atrás; quem perdeu vai para o canto
    captain.spot = { x: def.cx, z: def.cz + 1.1 };
    others.forEach((m, k) => { const row = k < 6 ? 0 : 1, col = row ? k - 6 : k, n = row ? others.length - 6 : Math.min(6, others.length); m.spot = { x: def.cx + (col - (n - 1) / 2) * 0.72, z: def.cz + 0.25 - row * 0.75 }; });
    this.members.filter((m) => !winners.includes(m)).forEach((m, i) => { m.spot = { x: def.cx - L.hl + 1.2 + (i % 6) * 0.6, z: def.cz - L.hf + 0.8 + Math.floor(i / 6) * 0.6 }; m.loser = true; });
    for (const m of this.members) { m.c.action = null; m.c.pose = 'idle'; m.state = 'trophy'; }
    const trophy = makeTrophy(); trophy.scale.setScalar(1.25);
    trophy.position.set(0, 0.55, 0.24);
    captain.c.body.add(trophy);
    for (const f of this.fans) f.cheer = 12;
    this.cer = { t: 0, team, captain, trophy, onPhoto, shot: false, confetti: false };
    this.state = 'trophy';
  }
  updateCeremony(dt, ws) {
    const C = this.cer, def = this.def;
    C.t += ws;
    for (const m of this.members) {
      const c = m.c;
      if (c.moveTo(m.spot.x, m.spot.z, 1.7, ws, 0.1)) {
        c.faceTo(m.loser ? def.cx : def.cx, m.loser ? def.cz : def.cz + 20, dt);
        if (m === C.captain) c.pose = C.t > 3 ? 'lift' : 'idle';
        else if (m.loser) { c.pose = 'idle'; if (!c.action && Math.random() < dt * 0.3) c.play('sad', 2); }
        else if (!c.action && C.t > 2.5 && Math.random() < dt * 2) c.play(pick(['celebrate', 'jump', 'celebrate']), rand(0.8, 1.6));
      }
      c.update(dt);
    }
    // taça no peito, depois lá em cima
    const up = C.captain.c.pose === 'lift';
    C.trophy.position.lerp(up ? new THREE.Vector3(0, 1.1, 0.02) : new THREE.Vector3(0, 0.55, 0.24), Math.min(1, dt * 4));
    if (up && !C.confetti) { C.confetti = true; this.game.press.confettiAt(def.cx, def.cz + 0.5, [this.shirts[C.team], '#f2c230', '#ffffff', '#e74c3c']); }
    if (C.t > 4.6 && !C.shot) {
      C.shot = true;
      let photo = null;
      if (this.game.press.hasPhotographer(def.id)) {
        const ph = this.game.press.photographer(def.id);
        if (ph) this.game.press.flash(ph.c.pos);
        photo = this.game.press.snap({ x: def.cx, z: def.cz + 0.55 }, { from: ph ? { x: ph.c.pos.x, z: ph.c.pos.z - 0.4 } : null, yaw: 0, dist: 5.2, height: 1.6, look: 1.1 });
      }
      C.onPhoto?.(photo);
    }
    if (C.t > 11) {
      C.trophy.removeFromParent();
      C.trophy.traverse((o) => { if (o.isMesh) o.geometry.dispose(); });
      this.cer = null;
      for (const m of this.members) { m.state = 'playing'; m.loser = false; m.c.pose = 'idle'; }
      this.leave();
    }
  }
  update(dt, ws, ss, gm) {
    this.updateFans(dt, ws, gm);
    if (this.state === 'trophy') { this.updateCeremony(dt, ws); return; }
    this.updateGroup(dt, ws, ss, gm);
    if (this.state === 'post' && this.membersGone && this.fans.every((f) => f.gone)) this.done = true;
  }
  updateGroup(dt, ws, ss, gm) {
    const b = this.b;
    if (this.state === 'arriving' || this.state === 'waiting') {
      let all = true;
      for (const m of this.members) {
        if (m.delay > 0) { m.delay -= ws; all = false; m.c.update(dt); continue; }
        if (!m.arrived) {
          if (this.follow(m, ws)) { m.arrived = true; }
          else all = false;
        } else {
          m.c.stop(ws);
          m.c.faceTo(this.def.cx, this.def.cz, ws * 0.5);
          if (Math.random() < dt * 0.15) m.c.play('jump', 0.5);
        }
        m.c.update(dt);
      }
      if (all) this.state = 'waiting';
      const busy = this.game.customers.matchOn(this.def.id, this);
      if (this.state === 'waiting' && b.status === 'playing' && !busy) {
        if (b.noMatch) this.state = 'playing'; else this.startMatch();
      }
      return;
    }
    if (this.state === 'playing') {
      this.match?.update(ss);
      this.sellDuringMatch(gm);
      for (const m of this.members) {
        if (m.state === 'reserve' || m.state === 'coach') {
          if (m.c.moveTo(m.spot.x, m.spot.z, 1.3, ws, 0.1) && this.match) m.c.faceTo(this.match.cx + this.match.bp.x, this.match.cz + this.match.bp.z, dt);
          if (m.cheer > 0) { m.cheer -= dt; m.c.pose = 'cheer'; }
          else if (m.coach) { if (Math.random() < dt * 0.3) m.c.pose = m.c.pose === 'clap' ? 'idle' : 'clap'; }
          else m.c.pose = 'idle';
          m.c.update(dt);
        }
      }
      return;
    }
    if (this.state === 'post') {
      let alive = 0;
      for (const m of this.members) {
        if (m.gone) continue;
        alive++;
        const step = m.plan[0];
        if (!step) { this.despawn(m); continue; }
        if (step.go) {
          if (m.c.moveTo(step.go.x, step.go.z, this.walkSpeed(m), ws, 0.12)) {
            m.plan.shift();
            if (step.despawn) { this.despawn(m); continue; }
          }
          m.c.root.position.y = m.c.pos.z > this.def.cz + this.def.d / 2 ? 0.16 : 0;
        } else if (step.sit !== undefined) {
          if (!m.sitting) { m.sitting = true; m.c.setPos(step.at.x, step.at.z); m.c.heading = step.heading; m.c.pose = 'sit'; m.c.moveSpeed = 0; }
          step.sit -= gm;
          if (step.sit <= 0) { m.sitting = false; m.c.pose = 'idle'; m.plan.shift(); }
        } else if (step.hide !== undefined) {
          m.c.pose = 'hidden'; step.hide -= gm;
          if (step.hide <= 0) { m.c.pose = 'idle'; m.c.setShirt(pick(CASUAL), { pattern: 'liso', number: 0, keeper: false }); m.plan.shift(); }
        } else if (step.buy !== undefined) {
          m.c.stop(ws); m.c.faceTo(step.face.x, step.face.z, ws);
          step.buy -= gm;
          if (step.buy <= 0) {
            m.plan.shift();
            const pr = ITEMS[step.vendor || 'snack'].vendor;
            this.game.economy.earn(randInt(pr[0], pr[1]), 'food', new THREE.Vector3(m.c.pos.x, 1.6, m.c.pos.z));
          }
        }
        m.c.update(dt);
      }
      if (alive === 0) this.membersGone = true;
    }
  }
  despawn(m) { m.gone = true; m.c.dispose(); }
  // Torcida e reservas compram enquanto a bola rola
  sellDuringMatch(gm) {
    if (gm <= 0) return;
    const people = (this.game.state.partners?.padaria ? 1.2 : 1) * (this.game.state.lots[this.def.id].upg?.bar ? 1.3 : 1) * (this.b.salesBoost || 1) * this.fanCount() + this.members.filter((m) => m.state === 'reserve' || m.coach).length + 2;
    const day = this.game.world.dayFactor || 0;
    const cx = this.game.terrain.views[this.def.id].complex;
    if (cx && Math.random() < gm * people * 0.0012 * 1.2) this.game.economy.earn(randInt(8, 20), 'food', cx.LANCHONETE.clone().setY(2.6));
    if (this.game.state.lots[this.def.id].level >= 5 && Math.random() < gm * (this.b.fanCount || 20) * 0.0006) this.game.economy.earn(randInt(8, 20), 'food', this.game.booking.fieldPos(this.def.id).setY(4));
    for (const it of this.game.state.items) {
      if (it.lot !== this.def.id) continue;
      const v = ITEMS[it.type].vendor;
      if (!v) continue;
      const heat = (it.type === 'icecream' ? 0.4 + day : it.type === 'drinks' ? 1.1 : 0.7) * this.game.weather.salesFactor(it.type) * this.game.staff.salesBoost(this.def.id);
      if (Math.random() < gm * people * 0.0012 * heat) {
        const [w, d] = itemFootprint(it.type, it.rot);
        this.game.economy.earn(randInt(v[0], v[1]), 'food', new THREE.Vector3(it.x + w / 2, 2.0, it.z + d / 2));
      }
    }
  }
  cheer(team) {
    for (const m of this.members) if (m.state === 'reserve' || m.state === 'coach') m.cheer = rand(1.2, 2.2);
    for (const f of this.fans) {
      if (f.gone || f.state !== 'watch') continue;
      if (f.team === team) f.cheer = rand(2, 3.2);
      else if (f.team === -1) f.clap = rand(1.2, 2.2);
      else { f.cheer = 0; f.clap = 0; f.c.play('sad', 1.8); }
    }
  }
  dispose() {
    if (this.match) { this.match.end(); this.match = null; }
    for (const m of this.members) if (!m.gone) m.c.dispose();
    for (const f of this.fans) if (!f.gone) this.despawnFan(f);
    this.done = true;
  }
}

export class CustomerAI {
  constructor(game) {
    this.game = game;
    this.groups = new Map();
    this.taken = {};
    game.on('bookingArrive', (b) => this.spawn(b));
    game.on('bookingEnd', (b) => { const g = this.groups.get(b.id); if (g && g.state !== 'trophy') g.leave(); });
    game.on('goal', ({ lot, team }) => { for (const g of this.groups.values()) if (g.def.id === lot) g.cheer(team); });
  }
  spawn(b) {
    if (this.game.time.speed > 4 || this.groups.has(b.id)) return;
    b.spawned = true;
    this.groups.set(b.id, new Group(this.game, b));
  }
  freeSeats(lotId) {
    const t = this.taken[lotId] || new Set();
    return this.game.terrain.seatsFor(lotId).filter((s) => !t.has(s.key));
  }
  takeSeat(lotId, key) { (this.taken[lotId] ||= new Set()).add(key); }
  freeSeat(lotId, key) { this.taken[lotId]?.delete(key); }
  fansAt(lotId) {
    let n = 0;
    for (const g of this.groups.values()) if (g.def.id === lotId) n += g.fanCount();
    return n;
  }
  matchOn(lotId, except) {
    for (const g of this.groups.values()) if (g !== except && g.def.id === lotId && (g.state === 'playing' || g.state === 'trophy')) return true;
    return false;
  }
  current(lotId) {
    for (const g of this.groups.values()) if (g.def.id === lotId && g.state === 'playing') return g;
    return null;
  }
  update(dt) {
    const speed = this.game.time.speed;
    const animDt = speed ? dt : 0;
    const ws = Math.min(speed, 4) * dt;
    const ss = Math.min(speed, 2) * dt;
    const gm = dt * MIN_PER_SEC * speed;
    for (const [id, g] of this.groups) {
      g.update(animDt, ws, ss, gm);
      if (g.done) this.groups.delete(id);
    }
  }
  clearLot(lotId) {
    for (const [id, g] of this.groups) if (g.def.id === lotId) { g.dispose(); this.groups.delete(id); }
  }
  clearAll() {
    for (const g of this.groups.values()) g.dispose();
    this.groups.clear();
  }
}
