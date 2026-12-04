// Tudo que deixa o investimento visível: marketing, melhorias do campo, campeonato e confete
import * as THREE from 'three';
import { LOTS, LOT_BY_ID, SIDEWALK_N, SIDEWALK_S, SKINS, HAIRS } from '../config.js';
import { rand, pick, clamp } from '../utils.js';
import { box, cyl, ico, mk, mat, boxGeo, canvasTex, labelTex, makeCar, makeScoreboard, makeBuilding, NIGHT } from '../world/Builders.js';
import { Character, casualLook } from '../world/Character.js';
import { lotLayout, plazaLayout } from '../world/TerrainSystem.js';

function board(w, h, tex) {
  const m = new THREE.MeshLambertMaterial({ map: tex });
  return mk(new THREE.BoxGeometry(w, h, 0.12), [mat('#ddd'), mat('#ddd'), mat('#ddd'), mat('#ddd'), m, m], true, true);
}
function adTexture(club, line2) {
  return canvasTex(640, 240, (x, w, h) => {
    x.fillStyle = club.colors[0]; x.fillRect(0, 0, w, h);
    x.fillStyle = club.colors[1]; x.fillRect(0, h * 0.72, w, h * 0.28);
    x.fillStyle = club.colors[0] === '#ffffff' ? '#111' : '#fff';
    x.font = 'bold 62px system-ui'; x.textAlign = 'center'; x.fillText(club.name.toUpperCase().slice(0, 18), w / 2, 95);
    x.font = 'bold 34px system-ui'; x.fillText(line2, w / 2, 150);
    x.fillStyle = club.colors[1] === '#ffffff' ? '#111' : '#fff'; x.font = 'bold 30px system-ui'; x.fillText('⚽  Reserve já: (11) 4002-8922', w / 2, h * 0.88);
  });
}

export class VisualExtras {
  constructor(game) {
    this.game = game;
    this.props = new Map();
    this.confetti = [];
    this.notes = [];
    this.t = 0;
    game.on('goal', ({ lot }) => {
      const b = game.booking.current(lot);
      if (b && ['torneio', 'liga', 'grande'].includes(b.kind)) { const d = LOT_BY_ID[lot]; this.burst(d.cx, d.cz, 260); }
    });
    game.on('specialEnd', (b) => { if (b.kind === 'torneio' && b.stage === 'Final') { const d = LOT_BY_ID[b.lot]; this.burst(d.cx, d.cz, 700); this.burst(d.cx - 4, d.cz, 300); this.burst(d.cx + 4, d.cz, 300); } });
  }
  get state() { return this.game.state; }

  // ---------- ciclo ----------
  update(dt) {
    this.t -= dt;
    if (this.t <= 0) { this.t = 1; this.sync(); }
    const now = performance.now() / 1000;
    for (const [key, p] of this.props) p.tick?.(dt, now);
    this.updateConfetti(dt);
  }
  want() {
    const st = this.state, day = this.game.time.day, w = new Map();
    const active = (st.campaigns || []).filter((c) => c.until >= day).map((c) => c.key);
    const opened = LOTS.filter((l) => st.lots[l.id].opened);
    const main = opened.sort((a, b) => st.lots[b.id].level - st.lots[a.id].level)[0];
    if (active.includes('panfleto') && opened.length) w.set('promo', () => this.makePromo(opened));
    if (active.includes('radio')) w.set('radio', () => this.makeRadioCar());
    if (active.includes('outdoor')) w.set('outdoor:' + st.club.name + st.club.colors.join(), () => this.makeBillboards());
    if (active.includes('tv') && main) w.set('tv:' + main.id, () => this.makeTV(main));
    for (const def of LOTS) {
      const s = st.lots[def.id];
      if (!s.opened) continue;
      const u = s.upg || {};
      const lv = s.level;
      if (u.placar && lv < 5) w.set(`placar:${def.id}:${lv}`, () => this.makePlacar(def));
      if (u.bar) w.set(`bar:${def.id}:${lv}:${this.game.vivo?.spons?.barColor() || ''}`, () => this.makeBar(def));
      if (u.irrigacao) w.set(`irr:${def.id}:${lv}`, () => this.makeSprinklers(def));
      if (u.cameras) w.set(`cam:${def.id}:${lv}`, () => this.makeCameras(def));
      if (u.wifi) w.set(`wifi:${def.id}`, () => this.makeWifi(def));
    }
    const tor = this.game.events.active();
    if (tor) w.set(`arco:${tor.id}:${tor.lot}`, () => this.makeArch(LOT_BY_ID[tor.lot], tor.name));
    return w;
  }
  sync() {
    const w = this.want();
    for (const [key, p] of this.props) if (!w.has(key)) { p.dispose?.(); p.group.removeFromParent(); this.props.delete(key); }
    for (const [key, make] of w) if (!this.props.has(key)) { const p = make(); if (p) { this.game.world.scene.add(p.group); this.props.set(key, p); } }
  }

  // ---------- Marketing ----------
  makePromo(lots) {
    const group = new THREE.Group();
    const people = [];
    for (let i = 0; i < Math.min(4, lots.length * 2); i++) {
      const def = lots[i % lots.length];
      const c = new Character({ shirt: '#ff8c1a', shorts: '#34495e', skin: pick(SKINS), hair: pick(HAIRS), helmet: this.state.club.colors[0] });
      const z = i % 2 ? SIDEWALK_N : SIDEWALK_S;
      c.setPos(def.cx + rand(-8, 8), z); c.root.position.y = 0.16;
      const stack = box(0.22, 0.12, 0.16, '#ffffff', 0.22, 0.55, 0.12); c.arms[1].add(stack); stack.position.set(0, -0.3, 0.1);
      group.add(c.root);
      people.push({ c, x0: def.cx - 9, x1: def.cx + 9, z, dir: 1, wait: rand(0, 3) });
    }
    // panfletos caídos e colados nos postes
    for (const def of lots) for (let i = 0; i < 10; i++) {
      const f = box(0.28, 0.01, 0.2, pick(['#ffffff', '#fff3b0', this.state.club.colors[0]]), def.cx + rand(-11, 11), 0.175, (i % 2 ? SIDEWALK_N : SIDEWALK_S) + rand(-1, 1), false);
      f.rotation.y = rand(0, 3); group.add(f);
    }
    return {
      group,
      tick: (dt) => {
        const spd = this.game.time.speed ? dt : 0;
        for (const p of people) {
          if (p.wait > 0) { p.wait -= spd; p.c.stop(spd); if (Math.random() < spd * 0.8) p.c.play('point', 0.8); }
          else if (p.c.moveTo(p.dir > 0 ? p.x1 : p.x0, p.z, 1.1, spd, 0.1)) { p.dir *= -1; p.wait = rand(1.5, 4); }
          else if (Math.random() < spd * 0.25) p.wait = rand(1, 2.5);
          p.c.root.position.y = 0.16;
          p.c.update(spd);
        }
      },
    };
  }
  makeRadioCar() {
    const group = new THREE.Group();
    const car = makeCar(this.state.club.colors[0]);
    for (const sz of [-0.25, 0.25]) { const sp = mk(new THREE.ConeGeometry(0.16, 0.38, 8, 1, true), mat('#dddddd')); sp.rotation.z = -Math.PI / 2; sp.position.set(0.1, 1.15, sz); car.add(sp); }
    car.add(box(1.2, 0.3, 0.03, '#ffffff', -0.1, 0.8, 0.43, false));
    const lbl = mk(new THREE.PlaneGeometry(1.1, 0.26), new THREE.MeshBasicMaterial({ map: labelTex('CARRO DE SOM', { bg: '#ffffff', fg: '#c0392b', w: 256, h: 60, font: 'bold 30px system-ui' }) }), false, false);
    lbl.position.set(-0.1, 0.8, 0.46); car.add(lbl);
    car.position.set(-90, 0.06, 1.5);
    group.add(car);
    const notes = [];
    return {
      group,
      tick: (dt, now) => {
        car.position.x += 4.5 * dt;
        if (car.position.x > 95) car.position.x = -95;
        if (Math.random() < dt * 3) {
          const n = mk(new THREE.PlaneGeometry(0.35, 0.35), new THREE.MeshBasicMaterial({ map: labelTex(pick(['♪', '♫', '♬']), { bg: 'rgba(0,0,0,0)', fg: pick(['#e64b3c', '#2f7de1', '#f4d03f', '#27ae60']), w: 64, h: 64, font: 'bold 54px system-ui' }), transparent: true, depthWrite: false }), false, false);
          n.position.set(car.position.x, 1.5, car.position.z); n.userData.life = 2; group.add(n); notes.push(n);
        }
        for (let i = notes.length - 1; i >= 0; i--) {
          const n = notes[i]; n.userData.life -= dt; n.position.y += dt * 0.9; n.position.x += Math.sin(now * 4 + i) * dt * 0.4;
          n.quaternion.copy(this.game.camera.cam.quaternion);
          if (n.userData.life <= 0) { n.removeFromParent(); notes.splice(i, 1); }
        }
      },
    };
  }
  makeBillboards() {
    const group = new THREE.Group();
    const tex = adTexture(this.state.club, 'Os melhores campos do bairro!');
    for (const x of [13.5, -13.5, 44.5]) {
      const g = new THREE.Group();
      for (const sx of [-1.6, 1.6]) g.add(box(0.15, 3.2, 0.15, '#5d6770', sx, 1.6, 0));
      const b = board(5.2, 2.0, tex); b.position.y = 3.6; g.add(b);
      g.add(box(5.4, 0.12, 0.4, '#5d6770', 0, 2.55, 0.1));
      for (const sx of [-1.8, 0, 1.8]) { const l = mk(boxGeo(0.25, 0.1, 0.18), NIGHT.bulb, false); l.position.set(sx, 4.75, 0.35); g.add(l); }
      g.position.set(x, 0, -5.6); group.add(g);
    }
    return { group };
  }
  makeTV(def) {
    const group = new THREE.Group();
    const van = new THREE.Group();
    van.add(box(2.6, 1.3, 1.1, '#f4f4f0', 0, 0.85, 0));
    van.add(box(2.62, 0.25, 1.12, '#2f6fb5', 0, 0.5, 0));
    const lbl = mk(new THREE.PlaneGeometry(1.4, 0.32), new THREE.MeshBasicMaterial({ map: labelTex('TV BAIRRO', { bg: '#2f6fb5', fg: '#fff', w: 256, h: 60 }) }), false, false);
    lbl.position.set(0, 1.0, 0.56); van.add(lbl);
    for (const sx of [-0.85, 0.85]) for (const sz of [-0.5, 0.5]) { const w = cyl(0.22, 0.22, 0.14, 10, '#222', sx, 0.22, sz); w.rotation.x = Math.PI / 2; van.add(w); }
    const dish = mk(new THREE.SphereGeometry(0.55, 12, 6, 0, Math.PI * 2, 0, Math.PI / 2.4), mat('#e9ecef')); dish.position.set(-0.5, 1.75, 0); dish.rotation.z = 0.8; van.add(dish);
    van.add(cyl(0.04, 0.04, 0.4, 5, '#999', -0.5, 1.6, 0));
    van.position.set(def.cx - 7, 0.06, -2.2); group.add(van);
    // cinegrafista com câmera no tripé
    const L = lotLayout(def);
    const cam = new THREE.Group();
    for (let i = 0; i < 3; i++) { const leg = cyl(0.02, 0.02, 1.1, 4, '#333', Math.sin(i * 2.1) * 0.2, 0.5, Math.cos(i * 2.1) * 0.2); leg.rotation.x = Math.cos(i * 2.1) * 0.2; leg.rotation.z = -Math.sin(i * 2.1) * 0.2; cam.add(leg); }
    cam.add(box(0.25, 0.25, 0.45, '#222', 0, 1.15, 0)); cam.add(cyl(0.08, 0.08, 0.2, 8, '#111', 0, 1.15, 0.3)).rotation.x = Math.PI / 2;
    const red = mk(boxGeo(0.05, 0.05, 0.05), new THREE.MeshBasicMaterial({ color: '#ff2a2a' }), false, false); red.position.set(0.1, 1.3, 0.2); cam.add(red);
    const cx = def.cx + L.hl * 0.6, cz = def.cz + L.hf + 1.2;
    cam.position.set(cx, 0, cz); cam.rotation.y = Math.PI + 0.3; group.add(cam);
    const man = new Character({ shirt: '#222831', shorts: '#3b4a5a', skin: pick(SKINS), hair: pick(HAIRS) });
    man.setPos(cx + 0.35, cz + 0.45); man.heading = Math.PI + 0.3; group.add(man.root);
    return { group, tick: (dt, now) => { red.visible = Math.sin(now * 5) > 0; man.update(dt); } };
  }

  // ---------- Melhorias do campo ----------
  makePlacar(def) {
    const L = lotLayout(def);
    const group = new THREE.Group();
    // no meio, atrás da arquibancada e de frente para o campo (longe das torres de luz dos cantos)
    const sb = makeScoreboard(); sb.scale.setScalar(0.8);
    sb.position.set(def.cx, 0, def.cz - (L.hd - 0.55)); sb.rotation.y = 0;
    group.add(sb);
    let key = '';
    return {
      group,
      tick: () => {
        const b = this.game.booking.current(def.id);
        const k = b ? `${b.id}:${b.score.join()}` : 'x';
        if (k === key) return;
        key = k;
        const names = b ? (b.name.includes(' x ') ? b.name.split(' x ') : [b.name, 'Desafiantes']) : [this.state.club.name, 'Bem-vindos'];
        sb.userData.draw(names[0], names[1], b?.score[0] ?? 0, b?.score[1] ?? 0, b ? 'AO VIVO' : 'PLACAR');
      },
    };
  }
  makeBar(def) {
    const lv = this.state.lots[def.id].level;
    const P = plazaLayout(def, lv);
    const group = new THREE.Group();
    const bx = def.cx + P.bar.x, bz = def.cz + P.bar.z;
    // boteco virado para a rua, com toldo listrado e balcão na frente
    const bar = makeBuilding('BAR DO CLUBE', '#8e5a2b', 3.2, 1.8, 2.1);
    bar.scale.setScalar(P.bar.s); bar.position.set(bx, 0, bz); group.add(bar);
    const k = P.bar.s, front = bz + 1.05 * k;
    const spc = this.game.vivo?.spons?.barColor();
    const cols = [spc || this.state.club.colors[0], '#f5f5f5'];
    for (let i = 0; i < 6; i++) { const st = box(0.53 * k, 0.05, 0.75 * k, cols[i % 2], bx - 1.33 * k + i * 0.53 * k, 2.0 * k, front + 0.3 * k); st.rotation.x = 0.28; group.add(st); }
    group.add(box(2.4 * k, 0.75 * k, 0.4 * k, '#5d3a1e', bx, 0.2 + 0.37 * k, front + 0.12 * k)); // balcão
    group.add(box(2.5 * k, 0.06, 0.48 * k, '#c79a62', bx, 0.2 + 0.77 * k, front + 0.12 * k));
    for (let i = 0; i < 3; i++) group.add(cyl(0.11, 0.11, 0.05, 8, '#c0392b', bx - 0.7 * k + i * 0.7 * k, 0.62, front + 0.6 * k), cyl(0.03, 0.03, 0.45, 5, '#777', bx - 0.7 * k + i * 0.7 * k, 0.4, front + 0.6 * k));
    // piso de lajota embaixo das mesas e na frente do balcão
    if (P.tables.length) {
      const x0 = def.cx + P.area.x0 + 0.2, x1 = bx + 1.6, z0 = def.cz + P.area.z0 + 0.35, z1 = def.cz + P.area.z1 - 0.1;
      group.add(box(x1 - x0, 0.04, z1 - z0, '#c98f6b', (x0 + x1) / 2, 0.18, (z0 + z1) / 2, false));
      for (let x = x0 + 0.5; x < x1; x += 0.5) group.add(box(0.025, 0.005, z1 - z0, '#a8714f', x, 0.203, (z0 + z1) / 2, false));
    }
    // mesinhas de plástico com guarda-sol
    const ucols = spc ? [spc, spc, spc] : ['#e64b3c', '#f4d03f', '#2f7de1'];
    const seats = [];
    P.tables.forEach(([x, z], i) => {
      const t = new THREE.Group();
      t.add(cyl(0.34, 0.34, 0.04, 10, '#f5f5f5', 0, 0.62, 0)); t.add(cyl(0.04, 0.04, 0.6, 5, '#ddd', 0, 0.32, 0));
      t.add(cyl(0.02, 0.02, 1.7, 5, '#ddd', 0, 1.05, 0));
      const u = mk(new THREE.ConeGeometry(0.8, 0.32, 8), mat(ucols[i % 3])); u.position.y = 1.9; t.add(u);
      t.add(box(0.12, 0.2, 0.12, '#f4d03f', 0.12, 0.74, 0.05)); // a cerveja
      for (const a of [-1, 1]) { t.add(box(0.36, 0.05, 0.36, '#f5f5f5', a * 0.62, 0.42, 0)); t.add(box(0.05, 0.4, 0.36, '#f5f5f5', a * 0.8, 0.62, 0)); seats.push({ x: def.cx + x + a * 0.62, z: def.cz + z, h: a > 0 ? -Math.PI / 2 : Math.PI / 2 }); }
      t.position.set(def.cx + x, 0.16, def.cz + z); group.add(t);
    });
    // freguesia: alguns sentados nas mesas e um no balcão
    const people = [];
    const sit = (x, z, h) => {
      const c = new Character(casualLook({ skin: pick(SKINS), hair: pick(HAIRS) }));
      c.setPos(x, z); c.heading = h; c.pose = 'sit'; c.root.position.y = 0.2;
      group.add(c.root); people.push(c);
    };
    seats.forEach((st, i) => { if (i !== 1 && Math.random() < 0.8) sit(st.x, st.z, st.h); });
    sit(bx - 0.7 * k, front + 0.7 * k, Math.PI);
    // fregueses de passagem: chegam pela calçada, param no balcão, tomam alguma coisa e seguem
    const walkers = [];
    let next = rand(2, 6);
    const spots = [bx + 0.05 * k, bx + 0.75 * k, bx - 1.35 * k];
    const newWalker = () => {
      const free = spots.filter((x) => !walkers.some((w) => w.spot === x));
      if (!free.length) return;
      const spot = pick(free), side = Math.random() < 0.5 ? -1 : 1;
      const c = new Character(casualLook({ skin: pick(SKINS), hair: pick(HAIRS), scale: rand(0.93, 1.05) }));
      c.setPos(bx + side * rand(9, 14), SIDEWALK_N + rand(-0.5, 0.5)); c.root.position.y = 0.16;
      group.add(c.root);
      walkers.push({ c, spot, st: 'go', t: rand(8, 20), out: bx - side * rand(10, 15), oz: SIDEWALK_N + rand(-0.5, 0.5) });
    };
    return {
      group,
      tick: (dt) => {
        const spd = this.game.time.speed ? dt : 0;
        for (const c of people) { c.update(spd); if (Math.random() < spd * 0.08) c.play('point', 0.6); }
        // mais movimento com jogo rolando no campo e no fim da tarde; de madrugada fecha
        const h = this.game.time.hour;
        const open = h >= 8 && h < 24;
        const busy = this.game.booking.current(def.id) ? 2.2 : 1;
        const rush = h >= 17 && h < 23 ? 1.6 : 1;
        next -= spd * busy * rush;
        if (open && next <= 0 && walkers.length < 3) { newWalker(); next = rand(6, 14); }
        const ws = spd * this.game.time.speed;
        for (const w of walkers) {
          const c = w.c;
          if (w.st === 'go') { if (c.moveTo(w.spot, front + 0.75 * k, 1.3, ws, 0.1)) { w.st = 'drink'; c.heading = Math.PI; } }
          else if (w.st === 'drink') {
            c.stop(ws); c.pose = 'idle'; c.faceTo(w.spot, bz, spd);
            if (Math.random() < spd * 0.15) c.play('point', 0.6);
            if ((w.t -= ws) <= 0) w.st = 'leave';
          } else if (c.moveTo(w.out, w.oz, 1.3, ws, 0.15)) { w.gone = true; c.dispose(); }
          if (!w.gone) c.update(spd);
        }
        for (let i = walkers.length - 1; i >= 0; i--) if (walkers[i].gone) walkers.splice(i, 1);
      },
      dispose: () => { for (const c of people) c.dispose(); for (const w of walkers) w.c.dispose(); },
    };
  }
  makeSprinklers(def) {
    const L = lotLayout(def);
    const group = new THREE.Group();
    const sprays = [];
    const sprayMat = new THREE.MeshBasicMaterial({ color: '#cfe9ff', transparent: true, opacity: 0.45, depthWrite: false, side: THREE.DoubleSide });
    for (const [x, z] of [[-L.hl * 0.5, -L.hf * 0.5], [L.hl * 0.5, -L.hf * 0.5], [-L.hl * 0.5, L.hf * 0.5], [L.hl * 0.5, L.hf * 0.5], [0, 0]]) {
      const head = cyl(0.06, 0.08, 0.12, 6, '#555', def.cx + x, 0.08, def.cz + z); group.add(head);
      const s = mk(new THREE.ConeGeometry(1.6, 0.9, 16, 1, true), sprayMat, false, false);
      s.position.set(def.cx + x, 0.5, def.cz + z); s.rotation.x = Math.PI; group.add(s); sprays.push(s);
    }
    return {
      group,
      tick: (dt, now) => {
        const h = this.game.time.minuteOfDay / 60;
        const on = (h >= 6 && h < 7.5) && !this.game.booking.current(def.id);
        for (const s of sprays) { s.visible = on; s.rotation.y = now * 2; s.scale.setScalar(0.9 + Math.sin(now * 6) * 0.08); }
      },
    };
  }
  makeCameras(def) {
    const L = lotLayout(def);
    const group = new THREE.Group();
    const leds = [];
    for (const [x, z] of [[-L.hw + 0.5, L.hd - 0.5], [L.hw - 0.5, L.hd - 0.5], [L.hw - 0.5, -L.hd + 0.5]]) {
      const g = new THREE.Group();
      g.add(cyl(0.05, 0.06, 2.6, 6, '#5d6770', 0, 1.3, 0));
      const c = box(0.4, 0.18, 0.18, '#f4f4f4', 0, 2.6, 0.15); c.rotation.x = 0.4; g.add(c);
      const led = mk(boxGeo(0.04, 0.04, 0.04), new THREE.MeshBasicMaterial({ color: '#ff3030' }), false, false); led.position.set(0.12, 2.67, 0.25); g.add(led); leds.push(led);
      g.position.set(def.cx + x, 0, def.cz + z); g.lookAt(def.cx, 0, def.cz); group.add(g);
    }
    return { group, tick: (dt, now) => { for (const l of leds) l.visible = Math.sin(now * 3) > 0.3; } };
  }
  makeWifi(def) {
    const L = lotLayout(def);
    const group = new THREE.Group();
    group.add(box(0.06, 1.4, 0.06, '#5d6770', def.cx - 3.2, 0.7, def.cz + L.hd - 0.3));
    const p = mk(new THREE.BoxGeometry(1.2, 0.5, 0.05), [mat('#ddd'), mat('#ddd'), mat('#ddd'), mat('#ddd'), new THREE.MeshLambertMaterial({ map: labelTex('📶 WI-FI GRÁTIS', { bg: '#2f6fb5', fg: '#fff', w: 256, h: 96, font: 'bold 32px system-ui' }) }), mat('#ddd')]);
    p.position.set(def.cx - 3.2, 1.45, def.cz + L.hd - 0.3); group.add(p);
    return { group };
  }

  // ---------- Campeonato ----------
  makeArch(def, name) {
    const L = lotLayout(def);
    const group = new THREE.Group();
    const z = def.cz + L.hd + 0.2;
    for (const sx of [-1.9, 1.9]) group.add(box(0.3, 3.2, 0.3, '#f4d03f', def.cx + sx, 1.6, z));
    const tex = canvasTex(512, 96, (x, w, h) => { x.fillStyle = '#c0392b'; x.fillRect(0, 0, w, h); x.fillStyle = '#f4d03f'; x.fillRect(0, h - 10, w, 10); x.fillStyle = '#fff'; x.font = 'bold 46px system-ui'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText('🏆 ' + name.toUpperCase(), w / 2, h / 2); });
    const b = board(4.4, 0.85, tex); b.position.set(def.cx, 3.05, z); group.add(b);
    // bandeirinhas na frente do lote
    const cols = ['#e64b3c', '#f4d03f', '#2f7de1', '#27ae60', '#ffffff'];
    for (let x = -L.hw; x < L.hw; x += 0.5) {
      const f = mk(new THREE.ConeGeometry(0.12, 0.24, 3), mat(cols[Math.floor((x + 40) * 2) % cols.length]), false, false);
      f.rotation.z = Math.PI; f.position.set(def.cx + x, 1.4 - Math.sin(((x + L.hw) / (2 * L.hw)) * Math.PI * 3) ** 2 * 0.25, z - 0.1); group.add(f);
    }
    return { group, tick: (dt, now) => { b.position.y = 3.05 + Math.sin(now * 2) * 0.03; } };
  }

  // ---------- Confete ----------
  burst(x, z, n) {
    const g = new THREE.BufferGeometry();
    const pos = new Float32Array(n * 3), col = new Float32Array(n * 3), vel = new Float32Array(n * 3);
    const c = new THREE.Color();
    const pal = ['#e64b3c', '#f4d03f', '#2f7de1', '#27ae60', '#ffffff', '#ff7eb6', ...this.state.club.colors];
    for (let i = 0; i < n; i++) {
      pos[i * 3] = x + rand(-1, 1); pos[i * 3 + 1] = rand(0.5, 1.5); pos[i * 3 + 2] = z + rand(-1, 1);
      vel[i * 3] = rand(-4, 4); vel[i * 3 + 1] = rand(6, 11); vel[i * 3 + 2] = rand(-4, 4);
      c.set(pick(pal)); col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b;
    }
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    const p = new THREE.Points(g, new THREE.PointsMaterial({ size: 0.22, vertexColors: true, transparent: true, depthWrite: false }));
    p.frustumCulled = false;
    this.game.world.scene.add(p);
    this.confetti.push({ p, vel, life: 5 });
  }
  updateConfetti(dt) {
    for (let k = this.confetti.length - 1; k >= 0; k--) {
      const c = this.confetti[k];
      c.life -= dt;
      const a = c.p.geometry.attributes.position.array;
      for (let i = 0; i < a.length; i += 3) {
        c.vel[i + 1] -= 9 * dt; c.vel[i] *= 0.985; c.vel[i + 2] *= 0.985;
        if (c.vel[i + 1] < -1.2) c.vel[i + 1] = -1.2 + Math.sin(i + c.life * 5) * 0.3;
        a[i] += c.vel[i] * dt; a[i + 1] = Math.max(0.05, a[i + 1] + c.vel[i + 1] * dt); a[i + 2] += c.vel[i + 2] * dt;
      }
      c.p.geometry.attributes.position.needsUpdate = true;
      c.p.material.opacity = clamp(c.life / 1.5, 0, 1);
      if (c.life <= 0) { c.p.removeFromParent(); c.p.geometry.dispose(); this.confetti.splice(k, 1); }
    }
  }
}
