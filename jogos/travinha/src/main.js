// Travinha — ponto de entrada
import * as THREE from 'three';
import { CharacterBatch } from './world/Character.js';
import { EventSystem } from './core/EventSystem.js';
import { LOTS, LOT_BY_ID, START_MONEY, START_TIME, CITIES, CITY_KEYS, LEVELS } from './config.js';
import { TimeSystem } from './systems/TimeSystem.js';
import { EconomySystem } from './systems/EconomySystem.js';
import { SaveSystem } from './systems/SaveSystem.js';
import { WorldManager } from './world/WorldManager.js';
import { CameraController } from './world/CameraController.js';
import { TerrainSystem } from './world/TerrainSystem.js';
import { ConstructionSystem } from './systems/ConstructionSystem.js';
import { BookingSystem } from './systems/BookingSystem.js';
import { StaffSystem } from './systems/StaffSystem.js';
import { WeatherSystem } from './systems/WeatherSystem.js';
import { EventsManager } from './systems/EventsManager.js';
import { CrowdSystem } from './systems/CrowdSystem.js';
import { ProgressSystem } from './systems/ProgressSystem.js';
import { ClubTeam } from './systems/ClubTeam.js';
import { Fanfare } from './systems/Fanfare.js';
import { InvestSystem } from './systems/InvestSystem.js';
import { VisualExtras } from './systems/VisualExtras.js';
import { CityLife } from './systems/CityLife.js';
import { SociosSystem } from './systems/SociosSystem.js';
import { CityHall } from './systems/CityHall.js';
import { Community } from './systems/Community.js';
import { CustomerAI } from './systems/CustomerAI.js';
import { PressSystem } from './systems/PressSystem.js';
import { Vivo } from './systems/vivo/Vivo.js';
import { UI } from './ui/UI.js';

const SAVE_VERSION = 1;

class Game {
  constructor() {
    this.bus = new EventSystem();
    this.selectedLot = null;
    this.raycaster = new THREE.Raycaster();
    this.groundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  }
  on(e, f) { return this.bus.on(e, f); }
  emit(e, d) { this.bus.emit(e, d); }

  defaultLotState() {
    return { owned: false, cleared: false, soil: false, goals: false, nets: false, lines: false, opened: false,
      level: 1, job: null, price: 60, openHour: 8, closeHour: 22, days: [true, true, true, true, true, true, true],
      discount: 10, active: true, invested: 0, cond: 100, staff: [], arenaTicket: 40 };
  }
  newState() {
    return {
      version: SAVE_VERSION, money: START_MONEY, time: START_TIME, rep: 0,
      lots: Object.fromEntries(LOTS.map((l) => [l.id, this.defaultLotState()])),
      items: [], bookings: [], recurring: [], sponsors: [], nextId: 1, history: [], weather: {}, tournaments: [], houses: [], campaigns: [],
      club: { name: 'Bairro FC', colors: ['#2f7a4b', '#ffffff'] },
      city: 'palmeiras', cities: {}, unlockedCities: ['palmeiras'], settings: { sound: true }, team: null, youth: [],
      ledger: { today: { income: {}, expense: {} }, yesterday: null },
      stats: { matches: 0, goals: 0, customers: 0, revenue: 0 },
      generatedDay: 0,
    };
  }
  migrate(s) {
    const base = this.newState();
    const out = { ...base, ...s };
    for (const l of LOTS) out.lots[l.id] = { ...this.defaultLotState(), ...(s.lots?.[l.id] || {}) };
    out.stats = { ...base.stats, ...(s.stats || {}) };
    out.ledger = s.ledger || base.ledger;
    for (const b of out.bookings) b.spawned = false;
    return out;
  }

  async init() {
    this.save = new SaveSystem();
    await this.save.init();
    const loaded = await this.save.load();
    this.state = loaded && loaded.version === SAVE_VERSION ? this.migrate(loaded) : this.newState();
    const isNew = !loaded;

    this.cityTheme = CITIES[this.state.city]?.theme || 'bairro';
    const canvas = document.getElementById('scene');
    this.time = new TimeSystem(this);
    this.economy = new EconomySystem(this);
    this.world = new WorldManager(this, canvas);
    this.camera = new CameraController(this, canvas);
    this.construction = new ConstructionSystem(this);
    this.terrain = new TerrainSystem(this);
    this.staff = new StaffSystem(this);
    this.weather = new WeatherSystem(this);
    this.booking = new BookingSystem(this);
    this.events = new EventsManager(this);
    this.crowd = new CrowdSystem(this);
    this.progress = new ProgressSystem(this);
    this.club = new ClubTeam(this);
    this.fanfare = new Fanfare(this);
    this.invest = new InvestSystem(this);
    this.visuals = new VisualExtras(this);
    this.city = new CityLife(this);
    this.socios = new SociosSystem(this);
    this.cityhall = new CityHall(this);
    this.community = new Community(this);
    this.customers = new CustomerAI(this);
    this.press = new PressSystem(this);
    this.vivo = new Vivo(this);
    this.ui = new UI(this);
    this.terrain.rebuildAll();
    this.invest.refreshMarkers();

    // reservas que ficaram para trás enquanto o jogo estava fechado
    const now = this.time.now;
    for (const b of this.state.bookings) {
      if (b.status === 'playing' && b.start + 60 <= now) b.status = 'done';
      if (b.status === 'booked' && b.start + 60 <= now) b.status = 'done';
    }
    this.booking.ensureGenerated(this.time.day + 2);

    window.addEventListener('resize', () => { this.resize(); this.ui.fitPanel(); });
    window.visualViewport?.addEventListener('resize', () => this.ui.fitPanel());
    window.addEventListener('pointerdown', (e) => { this.lastPointer = e.pointerType || 'mouse'; }, true);
    this.resize();
    this.world.setTime(this.time.minuteOfDay);

    if (isNew) {
      this.camera.focus(0, -14, 30);
      setTimeout(() => {
        this.select('A');
        this.ui.toast('Bem-vindo! Comece comprando o terreno do bairro 👋', 'good');
      }, 700);
    } else {
      const first = LOTS.find((l) => this.state.lots[l.id].opened) || LOTS[0];
      this.camera.focus(first.cx, first.cz, 34);
      this.ui.toast('Jogo carregado ✔', 'info');
      setTimeout(() => this.city.offlineSummary(loaded.savedAt), 1500);
    }

    setInterval(() => this.saveNow(), 20000);
    this.on('day', () => this.saveNow());
    this.on('lotChanged', () => this.saveNow());
    document.addEventListener('visibilitychange', () => { if (document.hidden) this.saveNow(); });
    window.addEventListener('beforeunload', () => this.saveNow());

    const loading = document.getElementById('loading');
    if (loading) { loading.classList.add('done'); setTimeout(() => loading.remove(), 700); }
    this.clock = new THREE.Clock();
    this.loop();
  }
  async saveNow(notify = false) {
    if (this._resetting) return;
    const ok = await this.save.save(this.state);
    if (notify) this.ui.toast(ok ? 'Jogo salvo 💾' : 'Não foi possível salvar', ok ? 'good' : 'warn');
  }
  cityState() {
    return { lots: Object.fromEntries(LOTS.map((l) => [l.id, this.defaultLotState()])), items: [], bookings: [], recurring: [], sponsors: [], tournaments: [], generatedDay: 0, weather: {} };
  }
  async goToCity(id) {
    const c = CITIES[id], st = this.state;
    if (!c || id === st.city) return;
    if (!st.unlockedCities.includes(id)) {
      if (st.rep < c.rep) { this.ui.toast(`Precisa de ★ ${c.rep}`, 'warn'); return; }
      if (!this.economy.spend(c.cost, 'city')) return;
      st.unlockedCities.push(id);
    }
    const cur = {}; for (const k of CITY_KEYS) cur[k] = st[k];
    st.cities[st.city] = cur;
    const next = st.cities[id] || this.cityState();
    for (const k of CITY_KEYS) st[k] = next[k];
    delete st.cities[id];
    st.city = id;
    for (const b of st.bookings) b.spawned = false;
    await this.save.save(st);
    this._resetting = true;
    location.reload();
  }
  // Lucro estimado das cidades que o administrador cuida
  otherCitiesIncome() {
    let v = 0;
    for (const [id, cs] of Object.entries(this.state.cities || {})) {
      for (const s of Object.values(cs.lots || {})) if (s.opened) v += (LEVELS[s.level].suggested * 5 + s.level * 80 - LEVELS[s.level].maint) * 0.7;
    }
    return Math.max(0, Math.round(v));
  }
  async newGame() {
    this._resetting = true;
    await this.save.clear();
    location.reload();
  }
  resize() {
    const w = window.innerWidth, h = window.innerHeight;
    this.world.renderer.setSize(w, h, false);
    this.camera.resize(w, h);
  }

  pick(e) {
    const r = this.world.renderer.domElement.getBoundingClientRect();
    const ndc = new THREE.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
    this.raycaster.setFromCamera(ndc, this.camera.cam);
    const p = new THREE.Vector3();
    return this.raycaster.ray.intersectPlane(this.groundPlane, p) ? p : null;
  }
  onHover(e) {
    const p = this.pick(e);
    if (!p) return;
    if (this.construction.mode) { this.construction.hover(p); this.terrain.setHover(null); return; }
    const lot = this.terrain.lotAt(p.x, p.z);
    this.terrain.setHover(lot ? lot.id : null);
    const it = this.construction.itemAtPoint(p);
    this.world.renderer.domElement.style.cursor = lot || it || this.community.hitMural(this.raycaster) || this.vivo?.estadio?.hit(p.x, p.z) ? 'pointer' : 'grab';
  }
  onClick(e) {
    const p = this.pick(e);
    if (!p) return;
    if (this.construction.mode) {
      // no celular/tablet o toque só move a prévia; o botão Colocar confirma
      if (this.ui.touchUI() && this.construction.mode.kind === 'place') { this.construction.hover(p); this.ui.showPlaceHint(); return; }
      this.construction.click(p); this.construction.hover(p); return;
    }
    const muralLot = this.community.hitMural(this.raycaster);
    if (muralLot) { this.select(null); this.ui.muralLot = muralLot; this.ui.open('mural'); return; }
    const it = this.construction.itemAtPoint(p);
    if (it) { this.select(null); this.ui.open('item', it.id); return; }
    const lot = this.terrain.lotAt(p.x, p.z);
    // terreno / Estádio Oficial: abre a aba Campeonato direto na parte do estádio
    if (!lot && this.vivo?.estadio?.hit(p.x, p.z)) { const sh = this.vivo.estvida?.hitShop(p.x, p.z); if (sh) this.vivo.estvida.showShop(sh); this.select(null); this.vivo.estadio.openPanel(); return; }
    this.select(lot ? lot.id : null);
  }
  // ponto do chão no centro da tela (onde a prévia aparece no celular)
  centerPoint() {
    const r = this.world.renderer.domElement.getBoundingClientRect();
    return this.pick({ clientX: r.left + r.width / 2, clientY: r.top + r.height * 0.45 });
  }
  onRightClick() { if (this.construction.mode) this.construction.cancel(); }
  select(id, focus = false) {
    this.selectedLot = id;
    this.terrain.refreshHighlights();
    if (id) {
      this.ui.open('lot', id);
      if (focus) { const d = LOT_BY_ID[id]; this.camera.focus(d.cx, d.cz, Math.max(this.camera.viewGoal, d.big ? 40 : 30)); }
    } else if (this.ui.panel?.kind === 'lot') this.ui.close();
  }

  // Qualidade automática: se o aparelho não aguenta, baixa a resolução; se sobra, sobe de novo
  adaptQuality(dt) {
    const pr = this.world.renderer.getPixelRatio();
    // nunca abaixo da resolução nativa da tela (abaixo disso o jogo fica borrado)
    // no PC com folga, desenha acima da resolução da tela (bordas mais lisas); volta se pesar
    const q = (this._q ||= { t: 0, frames: 0, ratio: pr, max: this.world.mobile ? pr : Math.min(2, Math.max(pr, window.devicePixelRatio * 1.5)), native: pr, min: Math.min(pr, Math.max(1, window.devicePixelRatio * 0.75)), low: 0 });
    q.t += dt; q.frames++;
    if (q.t < 2) return;
    if (document.hidden) { q.t = 0; q.frames = 0; return; }
    const fps = q.frames / q.t;
    q.t = 0; q.frames = 0;
    let r = q.ratio;
    q.low = fps < 32 ? q.low + 1 : 0;
    if (r > q.native && fps < 50) r = Math.max(q.native, r - 0.25); // a qualidade extra nunca custa fluidez
    else if (q.low >= 2 && r > q.min) { r = Math.max(q.min, r - 0.25); q.low = 0; }
    else if (fps > 57 && r < q.max && !q.capped) r = Math.min(q.max, r + 0.25);
    if (r < q.ratio && q.ratio > q.native) q.capped = true; // já sabe o limite deste aparelho
    if (r !== q.ratio) { q.ratio = r; this.world.renderer.setPixelRatio(r); this.resize(); }
    this.fps = Math.round(fps);
  }
  loop() {
    requestAnimationFrame(() => this.loop());
    const dt = Math.min(this.clock.getDelta(), 0.1);
    this.adaptQuality(dt);
    // no celular, as sombras são recalculadas a cada 2 quadros
    if (this.world.mobile) { const sm = this.world.renderer.shadowMap; sm.autoUpdate = false; this._sf = ((this._sf || 0) + 1) % 2; if (!this._sf) sm.needsUpdate = true; }
    this.time.update(dt);
    const gameDt = this.time.speed ? dt : 0;
    this.booking.update();
    this.construction.update(dt);
    this.customers.update(dt);
    this.staff.update(dt);
    this.weather.update(dt);
    this.events.update(dt);
    this.crowd.update(dt);
    this.fanfare.update(dt);
    this.visuals.update(dt);
    this.city.update(dt);
    this.cityhall.update(dt);
    this.community.update(dt);
    this.press.update(dt);
    this.terrain.update(dt);
    this.vivo.update(dt);
    this.world.setTime(this.time.minuteOfDay);
    this.world.update(gameDt, dt, this.camera.target, this.camera.view, this.camera.cam);
    this.camera.update(dt);
    this.ui.update(dt);
    // atualiza as posições uma vez, passa para os bonecos instanciados e desenha
    const sc = this.world.scene;
    sc.matrixWorldAutoUpdate = false;
    sc.updateMatrixWorld();
    CharacterBatch.sync();
    this.world.renderer.render(sc, this.camera.cam);
  }
}

const game = new Game();
window.game = game;
game.init().catch((e) => {
  console.error(e);
  const el = document.getElementById('loading');
  if (el) el.innerHTML = `<div class="err">Erro ao iniciar o jogo:<br><code>${e.message}</code></div>`;
});
