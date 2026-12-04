// Torcidas organizadas: bandeirão, ola, vuvuzelas e o ônibus que traz e leva os times
import * as THREE from 'three';
import { LOT_BY_ID, LOTS } from '../config.js';
import { rand, clamp } from '../utils.js';
import { box, cyl, mk, mat, boxGeo, NIGHT, canvasTex } from '../world/Builders.js';
import { lotLayout } from '../world/TerrainSystem.js';

const BIG_KINDS = new Set(['grande', 'liga', 'torneio']);

// ---------- Sons sintetizados (sem arquivos) ----------
class Sound {
  constructor(game) { this.game = game; this.ctx = null; }
  get on() { return this.game.state.settings?.sound !== false; }
  ensure() {
    if (this.ctx || !this.on) return this.ctx;
    try { this.ctx = new (window.AudioContext || window.webkitAudioContext)(); } catch (e) { this.ctx = null; }
    return this.ctx;
  }
  noise(dur, vol, freq) {
    const c = this.ensure(); if (!c || !this.on) return;
    const n = c.createBuffer(1, c.sampleRate * dur, c.sampleRate), d = n.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1);
    const src = c.createBufferSource(); src.buffer = n;
    const f = c.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = freq; f.Q.value = 0.7;
    const g = c.createGain(); const t = c.currentTime;
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + 0.25); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(f).connect(g).connect(c.destination); src.start();
  }
  roar(vol = 0.25) { this.noise(2.4, vol, 900); }
  vuvuzela(vol = 0.05) {
    const c = this.ensure(); if (!c || !this.on) return;
    const t = c.currentTime, dur = rand(1.2, 2.2);
    const g = c.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + 0.15); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    const f = c.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 1400;
    for (const det of [0, 7, -5]) {
      const o = c.createOscillator(); o.type = 'sawtooth'; o.frequency.value = 233 + det + rand(-3, 3);
      o.connect(f); o.start(t); o.stop(t + dur);
    }
    f.connect(g).connect(c.destination);
  }
  whistle() {
    const c = this.ensure(); if (!c || !this.on) return;
    const t = c.currentTime, o = c.createOscillator(), g = c.createGain();
    o.type = 'sine'; o.frequency.setValueAtTime(2800, t);
    for (let i = 0; i < 6; i++) o.frequency.setValueAtTime(i % 2 ? 2600 : 3000, t + i * 0.04);
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.06, t + 0.03); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.45);
    o.connect(g).connect(c.destination); o.start(t); o.stop(t + 0.5);
  }
}

function makeBus(color) {
  const g = new THREE.Group();
  g.add(box(4.6, 1.25, 1.15, '#f4f4f0', 0, 0.85, 0));
  g.add(box(4.62, 0.3, 1.17, color, 0, 0.55, 0));
  const win = mk(boxGeo(3.8, 0.42, 1.18), NIGHT.window, false); win.position.set(-0.2, 1.15, 0); g.add(win);
  g.add(box(0.05, 0.75, 0.5, '#3b4a5a', 2.31, 1.05, 0));
  g.add(box(0.55, 0.9, 0.05, '#2d3a44', 1.4, 0.75, 0.59));
  for (const sx of [-1.5, 1.5]) for (const sz of [-0.52, 0.52]) { const w = cyl(0.26, 0.26, 0.16, 10, '#222', sx, 0.26, sz); w.rotation.x = Math.PI / 2; g.add(w); }
  g.add(box(4.5, 0.08, 1.1, '#d9d9d4', 0, 1.5, 0));
  return g;
}

function flagTexture(colors, text) {
  return canvasTex(512, 220, (x, w, h) => {
    const n = 6;
    for (let i = 0; i < n; i++) { x.fillStyle = colors[i % 2]; x.fillRect((i * w) / n, 0, w / n + 1, h); }
    x.fillStyle = 'rgba(0,0,0,0.25)'; x.fillRect(0, h * 0.34, w, h * 0.32);
    x.fillStyle = '#ffffff'; x.font = 'bold 52px system-ui'; x.textAlign = 'center'; x.textBaseline = 'middle';
    x.fillText(text.toUpperCase().slice(0, 18), w / 2, h / 2 + 2);
  });
}

export class Fanfare {
  constructor(game) {
    this.game = game;
    this.sound = new Sound(game);
    this.buses = new Map();
    this.flags = new Map();
    this.vuvT = 3;
    game.on('goal', ({ lot }) => this.onGoal(lot));
    game.on('bookingEnd', (b) => { const bus = this.buses.get(b.id); if (bus) bus.leaveAt = performance.now() / 1000 + 6; });
    window.addEventListener('pointerdown', () => this.sound.ensure(), { once: true });
  }
  isBig(b) { return b && (BIG_KINDS.has(b.kind) || (b.kind === 'evento' && !b.noMatch)); }
  // Ônibus chega quando o grupo aparece
  busFor(b) {
    if (this.buses.has(b.id) || this.game.time.speed > 4) return this.buses.get(b.id);
    const def = LOT_BY_ID[b.lot];
    const bus = makeBus((b.colors && b.colors[1 % b.colors.length]) || '#2f6fb5');
    const stopX = def.cx + 6.5;
    bus.position.set(stopX + 45, 0.06, -2.1);
    bus.rotation.y = Math.PI;
    this.game.world.scene.add(bus);
    const o = { mesh: bus, stopX, state: 'arrive', leaveAt: Infinity, b };
    this.buses.set(b.id, o);
    return o;
  }
  door(b) { const def = LOT_BY_ID[b.lot]; return { x: def.cx + 6.5 + 1.4, z: -3.3 }; }
  onGoal(lotId) {
    const b = this.game.booking.current(lotId);
    const big = this.isBig(b) || this.game.state.lots[lotId].level >= 4;
    this.sound.roar(big ? 0.3 : 0.12);
    if (big) setTimeout(() => this.sound.vuvuzela(0.06), 400);
    const f = this.flags.get(lotId); if (f) f.raise = 7;
    const c = this.game.crowd.crowds[lotId]; if (c) c.ola = 0;
  }
  update(dt) {
    const G = this.game, now = performance.now() / 1000;
    // ônibus
    for (const [id, o] of this.buses) {
      const p = o.mesh.position;
      if (o.state === 'arrive') { p.x = Math.max(o.stopX, p.x - 12 * dt * (1 + (p.x - o.stopX) / 20)); if (p.x <= o.stopX + 0.01) o.state = 'park'; }
      else if (o.state === 'park') {
        const grp = G.customers.groups.get(id);
        if ((!grp || grp.membersGone) && now > o.leaveAt) o.state = 'go';
        if (!grp && o.b.status === 'done' && (o.leaveAt === Infinity || now > o.leaveAt)) o.state = 'go';
      } else { p.x -= 10 * dt; if (p.x < o.stopX - 70) { o.mesh.removeFromParent(); this.buses.delete(id); } }
    }
    // bandeirão e vuvuzelas nos jogos grandes
    for (const def of LOTS) {
      const b = G.booking.current(def.id);
      const view = G.terrain.views[def.id];
      const has = this.isBig(b) && G.customers.current(def.id);
      let f = this.flags.get(def.id);
      if (has && (!f || f.key !== b.id)) { if (f) f.mesh.removeFromParent(); f = this.makeFlag(def, b); this.flags.set(def.id, f); f.raise = 10; }
      if (!has && f) { f.mesh.removeFromParent(); this.flags.delete(def.id); f = null; }
      if (f) {
        f.raise -= dt;
        const up = f.raise > 0 ? 1 : 0;
        f.lift += (up - f.lift) * Math.min(1, dt * 2);
        f.mesh.visible = f.lift > 0.03;
        f.mesh.scale.y = Math.max(0.01, f.lift);
        const pos = f.mesh.geometry.attributes.position, base = f.base;
        for (let i = 0; i < pos.count; i++) pos.setZ(i, base[i * 3 + 2] + Math.sin(now * 3 + base[i * 3] * 0.9 + base[i * 3 + 1] * 0.6) * 0.18);
        pos.needsUpdate = true;
        if (Math.random() < dt * 0.02) f.raise = 6;
      }
      if (this.isBig(b) && G.time.speed && G.time.speed <= 4) {
        this.vuvT -= dt;
        if (this.vuvT <= 0) { this.vuvT = rand(4, 9); this.sound.vuvuzela(0.035); }
        const c = G.crowd.crowds[def.id];
        if (c && c.ola === undefined) c.ola = -1;
        if (c && c.ola < 0 && Math.random() < dt * 0.04) c.ola = 0;
      }
    }
  }
  makeFlag(def, b) {
    const L = lotLayout(def);
    const name = b.kind === 'liga' ? G_name(this.game) : (b.name.split(' x ')[0] || 'TORCIDA');
    const colors = b.kind === 'liga' ? this.game.state.club.colors : [b.colors?.[0] || '#c0392b', '#ffffff'];
    const w = def.big ? 9 : 6, h = def.big ? 3.4 : 2.4;
    const geo = new THREE.PlaneGeometry(w, h, 24, 8);
    const m = new THREE.Mesh(geo, new THREE.MeshLambertMaterial({ map: flagTexture(colors, name), side: THREE.DoubleSide }));
    m.castShadow = true;
    const view = this.game.terrain.views[def.id];
    if (view.stand || view.arenaSeats) {
      m.position.set(def.cx - (def.big ? 3 : 0), def.big ? 2.6 : 1.6, def.cz - L.hf - (def.big ? 3.2 : 2.0));
      m.rotation.x = -1.0;
    } else {
      // sem arquibancada: a torcida segura o bandeirão em pé atrás do campo
      m.position.set(def.cx, 1.75, def.cz - L.hf - 1.5);
      m.rotation.x = -0.15;
      for (const sx of [-w / 2, w / 2]) { const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 2.4, 5), new THREE.MeshLambertMaterial({ color: '#dddddd' })); pole.position.set(sx, -0.4, -0.05); m.add(pole); }
    }
    this.game.world.scene.add(m);
    return { mesh: m, key: b.id, raise: 0, lift: 0, base: Float32Array.from(geo.attributes.position.array) };
  }
}
function G_name(game) { return game.state.club.name; }
