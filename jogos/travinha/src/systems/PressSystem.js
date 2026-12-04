// Imprensa: fotos do fotógrafo, edições extras do jornal, entrevistas e a festa da taça
import * as THREE from 'three';
import { LOT_BY_ID } from '../config.js';
import { rand, pick, clamp } from '../utils.js';
import { CharacterBatch } from '../world/Character.js';

const QUOTES = {
  campeao: ['Esse título é do bairro inteiro!', 'Treinamos a semana toda pra isso. Merecido!', 'Agora é festa até segunda-feira!', 'Dedico pra minha mãe, que lavou o uniforme!', 'Ninguém acreditava na gente. Taça na mão!'],
  hattrick: ['Hoje a bola só queria entrar!', 'Três gols e ainda quero mais.', 'Vou levar a bola pra casa de lembrança.', 'Foi pra minha vó, que tava na arquibancada!', 'Treino é treino, jogo é jogo.'],
  artilheiro: ['O segredo é o pão com mortadela antes do jogo.', 'Faço gol desde criança na rua de casa.', 'Semana que vem tem mais!', 'Mérito dos parceiros que me deixam na cara do gol.'],
};

// taça dourada feita de peças simples
export function makeTrophy() {
  const g = new THREE.Group();
  const gold = new THREE.MeshStandardMaterial({ color: '#f2c230', metalness: 0.75, roughness: 0.28, emissive: '#5a4100', emissiveIntensity: 0.35, flatShading: true });
  const add = (geo, y) => { const m = new THREE.Mesh(geo, gold); m.position.y = y; m.castShadow = true; g.add(m); return m; };
  add(new THREE.BoxGeometry(0.2, 0.06, 0.2), 0.03);
  add(new THREE.CylinderGeometry(0.035, 0.05, 0.14, 8), 0.13);
  add(new THREE.LatheGeometry([new THREE.Vector2(0.02, 0), new THREE.Vector2(0.1, 0.03), new THREE.Vector2(0.14, 0.12), new THREE.Vector2(0.15, 0.2)], 12), 0.2);
  for (const s of [-1, 1]) { const h = add(new THREE.TorusGeometry(0.055, 0.016, 6, 12, Math.PI), 0.3); h.position.x = s * 0.15; h.rotation.z = s > 0 ? -Math.PI / 2 : Math.PI / 2; }
  return g;
}

export class PressSystem {
  constructor(game) {
    this.game = game;
    this.cam = new THREE.PerspectiveCamera(36, 1.6, 0.1, 250);
    // uma luz de flash fixa na cena (intensidade 0 quando apagada): criar/remover luzes
    // muda a contagem de luzes e obriga o Three.js a recompilar todos os shaders (travada)
    this.flashLight = new THREE.PointLight('#ffffff', 0, 7, 2);
    this.flashLight.position.set(0, -50, 0);
    game.world.scene.add(this.flashLight);
    this.flashT = 0;
    this.confetti = [];
  }
  get state() { return this.game.state; }
  hasPhotographer(lotId) { return this.game.staff.has(lotId, 'fotografo'); }

  // ---------- Foto ----------
  // tira uma foto de verdade da cena com uma câmera de perto e devolve um JPEG pequeno
  snap(target, { yaw = 0, dist = 5.2, height = 1.5, look = 1.0, w = 400, h = 250, from = null } = {}) {
    try {
      const W = this.game.world, R = W.renderer, canvas = R.domElement;
      const cam = this.cam;
      cam.aspect = canvas.width / canvas.height; cam.updateProjectionMatrix();
      if (from) cam.position.set(from.x, height, from.z); // dos olhos do fotógrafo
      else cam.position.set(target.x + Math.sin(yaw) * dist, height, target.z + Math.cos(yaw) * dist);
      cam.lookAt(target.x, look, target.z);
      cam.updateMatrixWorld();
      W.scene.updateMatrixWorld();
      CharacterBatch.sync();
      R.render(W.scene, cam);
      const out = document.createElement('canvas'); out.width = w; out.height = h;
      // recorta o meio da imagem na proporção da foto
      const ar = w / h; let sw = canvas.width, sh = canvas.width / ar;
      if (sh > canvas.height) { sh = canvas.height; sw = sh * ar; }
      const ctx = out.getContext('2d');
      // o céu do jogo é o fundo da página: pinta ele atrás da foto
      const sky = W.skyColors || ['#79b9e6', '#d9eef7'];
      const grd = ctx.createLinearGradient(0, 0, 0, h); grd.addColorStop(0, sky[0]); grd.addColorStop(1, sky[1]);
      ctx.fillStyle = grd; ctx.fillRect(0, 0, w, h);
      ctx.drawImage(canvas, (canvas.width - sw) / 2, (canvas.height - sh) / 2, sw, sh, 0, 0, w, h);
      // moldura e carimbo do jornal
      ctx.strokeStyle = 'rgba(255,255,255,.85)'; ctx.lineWidth = 6; ctx.strokeRect(3, 3, w - 6, h - 6);
      ctx.fillStyle = 'rgba(0,0,0,.45)'; ctx.fillRect(w - 128, h - 30, 120, 22);
      ctx.fillStyle = '#fff'; ctx.font = 'bold 13px system-ui'; ctx.textAlign = 'center'; ctx.fillText('📸 Jornal do Bairro', w - 68, h - 14);
      return out.toDataURL('image/jpeg', 0.74);
    } catch (e) { console.warn('foto falhou', e); return null; }
  }
  // clarão do flash onde o fotógrafo está
  flash(pos) {
    this.flashLight.position.set(pos.x, 1.4, pos.z);
    this.flashLight.intensity = 25;
    this.flashT = 0.14;
  }
  photographer(lotId) { return this.game.staff.actors[lotId + ':fotografo'] || null; }

  // ---------- Jornal ----------
  publish(item) {
    const city = this.game.city; city.ensure();
    const s = this.state;
    s.news.unshift({ day: this.game.time.day, extra: true, ...item });
    s.news = s.news.slice(0, 12);
    // só as 6 fotos mais novas ficam guardadas (o save não cresce demais)
    let n = 0;
    for (const x of s.news) if (x.photo && ++n > 6) delete x.photo;
    if (item.photo) s.rep = clamp(s.rep + 0.3, 0, 100);
    this.game.ui.toast(`🗞️ Edição extra: ${item.title}`, 'good', () => this.game.ui.open('news'));
    if (this.game.ui.panel?.kind === 'news') this.game.ui.render();
  }

  // ---------- Gols ----------
  // fotógrafo registra os gols de quem está brigando pela artilharia e todo hat-trick
  onGoal(b, name, key, nGame) {
    if (!this.hasPhotographer(b.lot)) return;
    const top = this.game.community.topWeek(3).some((x) => `${x.n}|${x.g}` === key);
    if (!top && nGame < 3) return;
    const grp = this.game.customers.groups.get(b.id);
    const m = grp?.members.find((x) => x.name === name);
    if (!m) return;
    setTimeout(() => {
      if (m.c.disposed) return;
      const ph = this.photographer(b.lot);
      if (ph) this.flash(ph.c.pos);
      // já tem foto dele guardada: só o flash (cada foto custa um quadro extra de renderização)
      if (nGame < 3 && this.state.art.pics?.[key]) return;
      // foto de frente para o artilheiro comemorando
      const photo = this.snap({ x: m.c.pos.x, z: m.c.pos.z }, { yaw: m.c.heading, dist: 2.6, height: 1.45, look: 0.8 });
      if (!photo) return;
      const A = this.state.art; A.pics ||= {};
      A.pics[key] = photo;
      const ks = Object.keys(A.pics); if (ks.length > 5) delete A.pics[ks[0]];
      if (nGame === 3) this.publish({ title: `🎩 Hat-trick! ${name} faz três pela ${b.name}`, text: `Noite inspirada no ${LOT_BY_ID[b.lot].name}: ${name} balançou a rede três vezes.`, photo, quote: `"${pick(QUOTES.hattrick)}" — ${name}` });
    }, 900);
  }
  hatTrickNoPhoto(b, name) {
    if (this.hasPhotographer(b.lot)) return;
    this.publish({ title: `🎩 Hat-trick! ${name} faz três pela ${b.name}`, text: `Noite inspirada no ${LOT_BY_ID[b.lot].name}. Contrate um fotógrafo para a foto sair no jornal!`, quote: `"${pick(QUOTES.hattrick)}" — ${name}` });
  }
  weekScorer(best) {
    const photo = this.state.art.pics?.[`${best.n}|${best.g}`] || null;
    this.publish({ title: `⚽ ${best.n} é o artilheiro da semana`, text: `Foram ${best.w} gols pela ${best.g}.${photo ? '' : ' Com um fotógrafo no campo, a foto dele sairia aqui.'}`, photo, quote: `"${pick(QUOTES.artilheiro)}" — ${best.n}` });
    this.maybeInterview('semana');
  }

  // ---------- Campeão ----------
  champion(b, tor, team, wn) {
    const text = `${b.name.replace(' x ', ` ${b.score[0]} x ${b.score[1]} `)} na final do ${LOT_BY_ID[b.lot].name}. Prêmio entregue e festa na arquibancada.`;
    const grp = this.game.customers.groups.get(b.id);
    if (grp && grp.match) {
      // a festa acontece em campo; a foto sai quando o capitão levanta a taça
      grp.ceremony(team, (photo) => this.publish({ title: `🏆 ${wn} é campeão da ${tor.name}!`, text, photo, quote: `"${pick(QUOTES.campeao)}" — capitão do ${wn}` }));
    } else this.publish({ title: `🏆 ${wn} é campeão da ${tor.name}!`, text, quote: `"${pick(QUOTES.campeao)}" — capitão do ${wn}` });
    setTimeout(() => this.maybeInterview('titulo', tor.name), 12000);
  }

  // ---------- Entrevista com o dono ----------
  maybeInterview(kind, cup) {
    const s = this.state, d = this.game.time.day;
    if (this.game.ui.modalOpen || (s.lastInterview && d - s.lastInterview < 3)) return;
    if (kind === 'semana' && (s.rep < 10 || Math.random() > 0.5)) return;
    s.lastInterview = d;
    const reporter = pick(['Dona Marta', 'Seu Valdir', 'a Jéssica', 'o Renan']);
    const done = (title, quote, fx) => { fx(); this.publish({ title, text: `O dono dos campos conversou com ${reporter}, do Jornal do Bairro.`, quote: `"${quote}"` }); };
    this.game.ui.showModal({
      icon: '🎤', title: 'O jornal quer te entrevistar',
      text: kind === 'titulo' ? `${reporter} quer saber o que você achou da ${cup}. O que você responde?` : `${reporter} está fazendo uma matéria sobre o futebol do bairro. O que você responde?`,
      options: [
        { label: '🙏 Agradecer a torcida e os clientes (+reputação)', act: () => done('🎤 Dono dos campos agradece o bairro', 'Sem a torcida e os jogadores, nada disso existiria. Obrigado, bairro!', () => { s.rep = clamp(s.rep + 1.5, 0, 100); this.game.emit('rep'); }) },
        { label: '📣 Anunciar novidades (+15% de procura por 3 dias)', act: () => done('🎤 Vem novidade nos campos!', 'Tem muita coisa boa chegando. Quem vier jogar essa semana vai ver!', () => { s.pressBoost = { until: d + 3, f: 1.15 }; }) },
        { label: '😏 Mandar um recado para o rival', act: () => done('🎤 Dono provoca a concorrência', 'Campo bom é aqui. O resto é terrão!', () => { s.rep = clamp(s.rep + (Math.random() < 0.6 ? 1 : -1), 0, 100); this.game.emit('rep'); s.cityFacts.rival = 'Rival responde às provocações do dono dos campos'; }) },
      ],
    });
  }
  demandFactor() { const p = this.state.pressBoost; return p && this.game.time.day <= p.until ? p.f : 1; }

  // ---------- Confete ----------
  confettiAt(x, z, colors) {
    const n = 140;
    const geo = new THREE.PlaneGeometry(0.09, 0.05);
    const matl = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide });
    const mesh = new THREE.InstancedMesh(geo, matl, n);
    const parts = [];
    const col = new THREE.Color();
    for (let i = 0; i < n; i++) {
      parts.push({ p: new THREE.Vector3(x + rand(-3.5, 3.5), rand(3, 6.5), z + rand(-2.5, 2.5)), v: rand(0.5, 1.1), r: new THREE.Euler(rand(0, 6), rand(0, 6), 0), s: rand(2, 6) });
      mesh.setColorAt(i, col.set(pick(colors)));
    }
    mesh.frustumCulled = false;
    this.game.world.scene.add(mesh);
    const c = { mesh, parts, t: 9 };
    this.confetti.push(c);
    return c;
  }
  update(dt) {
    if (this.flashT > 0) { this.flashT -= dt; if (this.flashT <= 0) this.flashLight.intensity = 0; }
    const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), one = new THREE.Vector3(1, 1, 1);
    this.confetti = this.confetti.filter((c) => {
      c.t -= dt;
      if (c.t <= 0) { c.mesh.removeFromParent(); c.mesh.geometry.dispose(); c.mesh.material.dispose(); c.mesh.dispose(); return false; }
      c.parts.forEach((p, i) => {
        p.p.y -= p.v * dt; p.p.x += Math.sin(c.t * 2 + i) * dt * 0.3;
        if (p.p.y < 0.03) p.p.y = 0.03;
        else { p.r.x += p.s * dt; p.r.y += p.s * 0.7 * dt; }
        m4.compose(p.p, q.setFromEuler(p.r), one); c.mesh.setMatrixAt(i, m4);
      });
      c.mesh.instanceMatrix.needsUpdate = true;
      return true;
    });
  }
}
