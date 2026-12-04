// Clima: sol, nublado, chuva e calor. Afeta clientes, vendas, desgaste e o visual.
import * as THREE from 'three';
import { LOTS, WEATHER } from '../config.js';
import { rand, clamp, lerp } from '../utils.js';
import { lotLayout } from '../world/TerrainSystem.js';

const DROPS = 2600;

export class WeatherSystem {
  constructor(game) {
    this.game = game;
    this.rainK = 0;
    this.puddles = {};
    game.on('day', (d) => this.onDay(d));
    // chuva: partículas que acompanham a câmera
    const g = new THREE.BufferGeometry();
    const pos = new Float32Array(DROPS * 6);
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    this.drops = new Float32Array(DROPS * 3);
    for (let i = 0; i < DROPS; i++) { this.drops[i * 3] = rand(-45, 45); this.drops[i * 3 + 1] = rand(0, 26); this.drops[i * 3 + 2] = rand(-45, 45); }
    this.rain = new THREE.LineSegments(g, new THREE.LineBasicMaterial({ color: '#c9dcef', transparent: true, opacity: 0.55 }));
    this.rain.frustumCulled = false;
    this.rain.visible = false;
    game.world.scene.add(this.rain);
    this.puddleMat = new THREE.MeshLambertMaterial({ color: '#5d7a92', transparent: true, opacity: 0, depthWrite: false });
  }
  get state() { return this.game.state; }
  forDay(day) {
    const w = (this.state.weather ||= {});
    if (!w[day]) {
      const prev = w[day - 1];
      const r = Math.random();
      const rainP = prev === 'chuva' ? 0.4 : 0.16;
      w[day] = r < rainP ? 'chuva' : r < rainP + 0.14 ? 'calor' : r < rainP + 0.38 ? 'nublado' : 'sol';
    }
    return w[day];
  }
  todayKey() { return this.forDay(this.game.time.day); }
  today() { return WEATHER[this.todayKey()]; }
  onDay(day) {
    const w = this.state.weather || {};
    for (const k of Object.keys(w)) if (+k < day - 1) delete w[k];
    const key = this.forDay(day);
    if (key === 'chuva') {
      let n = 0;
      for (const b of this.state.bookings) {
        if (b.day === day && b.status === 'booked' && !b.recurring && !b.kind && Math.random() < 0.3) { b.status = 'canceled'; n++; }
      }
      this.state.bookings = this.state.bookings.filter((b) => b.status !== 'canceled');
      this.game.ui.toast(`🌧️ Dia de chuva${n ? `: ${n} reserva(s) cancelada(s)` : ''}. O gramado desgasta mais.`, 'warn');
    } else if (key === 'calor') this.game.ui.toast('🔥 Dia de calor: sorvete e bebida vão vender muito!', 'good');
  }
  update(dt) {
    const key = this.todayKey();
    const h = this.game.time.minuteOfDay / 60;
    // chuva vem e vai ao longo do dia
    let target = 0;
    if (key === 'chuva') target = clamp(0.55 + Math.sin(h * 1.3) * 0.45, 0.15, 1);
    this.rainK = lerp(this.rainK, target, Math.min(1, dt * 0.8));
    const over = key === 'chuva' ? 0.35 + this.rainK * 0.5 : key === 'nublado' ? 0.3 : 0;
    this.game.world.overcast = lerp(this.game.world.overcast || 0, over, Math.min(1, dt));
    this.game.world.heat = key === 'calor' ? 1 : 0;

    this.rain.visible = this.rainK > 0.05;
    if (this.rain.visible) {
      const t = this.game.camera.target;
      const arr = this.rain.geometry.attributes.position.array;
      const fall = 22 * dt;
      const n = Math.floor(DROPS * this.rainK);
      for (let i = 0; i < DROPS; i++) {
        const k = i * 3;
        this.drops[k + 1] -= fall;
        if (this.drops[k + 1] < 0) { this.drops[k + 1] += 26; this.drops[k] = rand(-45, 45); this.drops[k + 2] = rand(-45, 45); }
        const o = i * 6;
        if (i >= n) { arr[o] = arr[o + 3] = 0; arr[o + 1] = arr[o + 4] = -50; arr[o + 2] = arr[o + 5] = 0; continue; }
        const x = t.x + this.drops[k], y = this.drops[k + 1], z = t.z + this.drops[k + 2];
        arr[o] = x; arr[o + 1] = y; arr[o + 2] = z;
        arr[o + 3] = x + 0.08; arr[o + 4] = y + 0.55; arr[o + 5] = z + 0.05;
      }
      this.rain.geometry.attributes.position.needsUpdate = true;
    }
    // poças nos campos abertos
    const wet = key === 'chuva' ? Math.min(1, this.rainK * 1.3) : Math.max(0, this.puddleMat.opacity - dt * 0.05);
    this.puddleMat.opacity = lerp(this.puddleMat.opacity, key === 'chuva' ? wet * 0.55 : 0, Math.min(1, dt * 0.5));
    if (key === 'chuva') {
      for (const def of LOTS) {
        const s = this.state.lots[def.id];
        if (s.soil && !this.puddles[def.id]) this.makePuddles(def);
      }
    }
    for (const id in this.puddles) this.puddles[id].visible = this.puddleMat.opacity > 0.02 && this.state.lots[id].soil;
  }
  makePuddles(def) {
    const g = new THREE.Group();
    const L = lotLayout(def);
    for (let i = 0; i < 7; i++) {
      const m = new THREE.Mesh(new THREE.CircleGeometry(rand(0.4, 1.0), 12), this.puddleMat);
      m.rotation.x = -Math.PI / 2;
      m.scale.set(1, rand(0.5, 0.9), 1);
      const side = i < 2 ? (i ? 1 : -1) : 0;
      m.position.set(def.cx + (side ? side * (L.hl - 1.2) : rand(-L.hl + 1, L.hl - 1)), 0.045, def.cz + rand(-L.hf + 0.6, L.hf - 0.6));
      g.add(m);
    }
    this.game.world.scene.add(g);
    this.puddles[def.id] = g;
  }
  salesFactor(type) {
    const k = this.todayKey();
    if (k === 'calor') return type === 'icecream' || type === 'drinks' ? 1.9 : 1.1;
    if (k === 'chuva') return type === 'icecream' ? 0.3 : 0.8;
    return 1;
  }
  wearFactor() { return this.todayKey() === 'chuva' ? 1.7 : 1; }
}
