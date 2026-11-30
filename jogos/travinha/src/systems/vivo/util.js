// Ferramentas comuns do "bairro vivo": gente andando, fumacinha, notícia no jornal
import * as THREE from 'three';
import { SIDEWALK_N, SKINS, HAIRS, CASUAL } from '../../config.js';
import { rand, pick } from '../../utils.js';
import { Character, casualLook } from '../../world/Character.js';

export const BIG_KINDS = ['torneio', 'liga', 'grande'];
export const isBigGame = (b) => !!b && !b.noMatch && (BIG_KINDS.includes(b.kind) || b.classico);
export const frontOf = (def) => def.cz + def.d / 2;

// pessoa comum (look é mesclado na roupa sorteada)
export function person(game, look = {}, x = 0, z = SIDEWALK_N, parent = null) {
  // a roupa sorteada vem primeiro; o que foi pedido (uniforme, colete...) sempre vale
  const c = new Character({ ...casualLook({ shirt: pick(CASUAL), skin: pick(SKINS), hair: pick(HAIRS), scale: rand(0.93, 1.06) }), ...look });
  c.setPos(x, z); c.root.position.y = z > -5.6 ? 0.16 : 0.02;
  (parent || game.world.scene).add(c.root);
  return c;
}

// segue uma lista de pontos; devolve true quando chegou no fim
export function walk(p, ws, speed = 1.3) {
  const t = p.path?.[0];
  if (!t) return true;
  if (p.c.moveTo(t.x, t.z, speed, ws, 0.12)) p.path.shift();
  p.c.root.position.y = p.c.pos.z > -5.6 ? 0.16 : 0.02;
  return !p.path.length;
}

// fumacinha (churrasquinho, churrasqueira): bolinhas cinza subindo e sumindo
export function smoke(parent, x, y, z, n = 6) {
  const mat = new THREE.MeshBasicMaterial({ color: '#d9d9d9', transparent: true, opacity: 0.5, depthWrite: false });
  const geo = new THREE.SphereGeometry(0.12, 6, 5);
  const puffs = [];
  for (let i = 0; i < n; i++) { const m = new THREE.Mesh(geo, mat.clone()); m.userData.t = i / n; parent.add(m); puffs.push(m); }
  return {
    tick(dt) {
      for (const m of puffs) {
        m.userData.t = (m.userData.t + dt * 0.35) % 1;
        const k = m.userData.t;
        m.position.set(x + Math.sin(k * 7 + m.id) * 0.12 * k, y + k * 1.6, z + Math.cos(k * 5) * 0.1 * k);
        m.scale.setScalar(0.6 + k * 1.6);
        m.material.opacity = 0.45 * (1 - k);
      }
    },
    dispose() { geo.dispose(); for (const m of puffs) { m.material.dispose(); m.removeFromParent(); } },
  };
}

// notícia comum no jornal do bairro
export function news(game, title, text, quote) {
  game.city?.ensure?.();
  const s = game.state;
  (s.news ||= []).unshift({ day: game.time.day, title, text, ...(quote ? { quote } : {}) });
  s.news = s.news.slice(0, 12);
}

// libera uma lista de bonecos
export function disposeAll(list) { for (const p of list) (p.c || p).dispose?.(); list.length = 0; }
