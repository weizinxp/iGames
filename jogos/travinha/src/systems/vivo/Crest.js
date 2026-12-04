// Escudo do clube (um desenho só para o jogo inteiro): formato, fundo, símbolo, iniciais, borda,
// estrelas e faixa com o ano. Usado no painel, carteirinha de sócio, CT, ônibus, placas e monumentos.
import { canvasTex } from '../../world/Builders.js';

export const SHAPES = { escudo: 'Escudo', classico: 'Clássico', frances: 'Francês', redondo: 'Redondo', oval: 'Oval', losango: 'Losango', hexagono: 'Hexágono', moderno: 'Moderno' };
export const PATTERNS = { faixa: 'Faixa diagonal', liso: 'Liso', vertical: 'Listras verticais', horizontal: 'Listras horizontais', metade: 'Meio a meio', xadrez: 'Xadrez', cruz: 'Cruz', centro: 'Faixa no meio', chevron: 'V' };
export const SYMBOL_ICON = {
  estrela: '⭐', bola: '⚽', leao: '🦁', tigre: '🐯', lobo: '🐺', urso: '🐻', galo: '🐓', passaro: '🦅', cavalo: '🐴', touro: '🐂',
  dragao: '🐉', cobra: '🐍', peixe: '🐟', raio: '⚡', fogo: '🔥', coroa: '👑', castelo: '🏰', ancora: '⚓', sol: '☀️', montanha: '⛰️',
  arvore: '🌳', trevo: '🍀', onda: '🌊', coracao: '❤️', trofeu: '🏆', nenhum: '—',
};
export const SYMBOLS = Object.keys(SYMBOL_ICON);
export const BORDERS = { ouro: '#f4d03f', prata: '#cfd6dc', branco: '#ffffff', preto: '#1c1c1c', cor: null };

export function initials(name) {
  const w = name.split(/\s+/).filter((x) => x.length > 2 && !/^(dos|das|del|the)$/i.test(x));
  return (w.length >= 2 ? w[0][0] + w[1][0] : (w[0] || name).slice(0, 2)).toUpperCase();
}
// tudo que define o escudo, com valores padrão para saves antigos
export function crestOfClub(club) {
  const c = club.crest || {};
  return { shape: 'escudo', symbol: 'estrela', pattern: 'faixa', border: 'ouro', stars: 0, ribbon: false, year: 2024, showIni: true, ...c, ini: (c.ini || initials(club.name)).slice(0, 3).toUpperCase(), colors: club.colors, name: club.name };
}
export function crestOf(state) { return crestOfClub(state.club); }

function path(x, shape, s) {
  x.beginPath();
  const P = (pts) => { x.moveTo(pts[0][0] * s, pts[0][1] * s); for (const p of pts.slice(1)) x.lineTo(p[0] * s, p[1] * s); x.closePath(); };
  if (shape === 'redondo') x.arc(s / 2, s / 2, s * 0.44, 0, Math.PI * 2);
  else if (shape === 'oval') x.ellipse(s / 2, s / 2, s * 0.36, s * 0.46, 0, 0, Math.PI * 2);
  else if (shape === 'losango') P([[0.5, 0.04], [0.94, 0.5], [0.5, 0.96], [0.06, 0.5]]);
  else if (shape === 'hexagono') P([[0.5, 0.04], [0.9, 0.27], [0.9, 0.73], [0.5, 0.96], [0.1, 0.73], [0.1, 0.27]]);
  else if (shape === 'moderno') { const r = s * 0.16; x.roundRect(s * 0.1, s * 0.08, s * 0.8, s * 0.84, r); }
  else if (shape === 'classico') { x.moveTo(s * 0.1, s * 0.08); x.lineTo(s * 0.9, s * 0.08); x.lineTo(s * 0.9, s * 0.55); x.quadraticCurveTo(s * 0.9, s * 0.85, s / 2, s * 0.96); x.quadraticCurveTo(s * 0.1, s * 0.85, s * 0.1, s * 0.55); x.closePath(); }
  else if (shape === 'frances') { x.moveTo(s * 0.1, s * 0.08); x.lineTo(s * 0.9, s * 0.08); x.lineTo(s * 0.9, s * 0.62); x.quadraticCurveTo(s * 0.9, s * 0.8, s * 0.62, s * 0.8); x.lineTo(s / 2, s * 0.96); x.lineTo(s * 0.38, s * 0.8); x.quadraticCurveTo(s * 0.1, s * 0.8, s * 0.1, s * 0.62); x.closePath(); }
  else { x.moveTo(s * 0.12, s * 0.06); x.quadraticCurveTo(s / 2, s * 0.14, s * 0.88, s * 0.06); x.lineTo(s * 0.88, s * 0.5); x.quadraticCurveTo(s * 0.84, s * 0.82, s / 2, s * 0.96); x.quadraticCurveTo(s * 0.16, s * 0.82, s * 0.12, s * 0.5); x.closePath(); }
}
function pattern(x, p, c2, s) {
  x.fillStyle = c2;
  if (p === 'faixa') { x.beginPath(); x.moveTo(0, s * 0.62); x.lineTo(s, s * 0.32); x.lineTo(s, s * 0.47); x.lineTo(0, s * 0.77); x.fill(); }
  else if (p === 'vertical') for (let i = 1; i < 8; i += 2) x.fillRect((i * s) / 8, 0, s / 8, s);
  else if (p === 'horizontal') for (let i = 1; i < 8; i += 2) x.fillRect(0, (i * s) / 8, s, s / 8);
  else if (p === 'metade') x.fillRect(s / 2, 0, s / 2, s);
  else if (p === 'xadrez') for (let i = 0; i < 6; i++) for (let j = 0; j < 6; j++) if ((i + j) % 2) x.fillRect((i * s) / 6, (j * s) / 6, s / 6, s / 6);
  else if (p === 'cruz') { x.fillRect(s * 0.42, 0, s * 0.16, s); x.fillRect(0, s * 0.42, s, s * 0.16); }
  else if (p === 'centro') x.fillRect(0, s * 0.4, s, s * 0.22);
  else if (p === 'chevron') { x.beginPath(); x.moveTo(0, s * 0.3); x.lineTo(s / 2, s * 0.62); x.lineTo(s, s * 0.3); x.lineTo(s, s * 0.46); x.lineTo(s / 2, s * 0.78); x.lineTo(0, s * 0.46); x.fill(); }
}
const contrast = (hex) => { const n = parseInt((hex || '#000000').slice(1), 16); return ((n >> 16) * 0.3 + ((n >> 8) & 255) * 0.59 + (n & 255) * 0.11) > 150 ? '#1c1c1c' : '#ffffff'; };

// desenha o escudo num contexto 2D, a partir do canto (ox, oy), com tamanho s
export function drawCrest(x, cr, ox = 0, oy = 0, s = 256) {
  const [c1, c2] = cr.colors;
  const border = BORDERS[cr.border] || c2;
  x.save(); x.translate(ox, oy);
  // o escudo ocupa um pouco menos quando tem estrelas em cima ou faixa embaixo
  const top = cr.stars ? s * 0.12 : 0, bot = cr.ribbon ? s * 0.1 : 0, k = (s - top - bot) / s;
  x.save(); x.translate((s - s * k) / 2, top); x.scale(k, k);
  path(x, cr.shape, s); x.fillStyle = c1; x.fill();
  x.save(); path(x, cr.shape, s); x.clip(); pattern(x, cr.pattern, c2, s); x.restore();
  x.lineWidth = s * 0.055; x.strokeStyle = border; path(x, cr.shape, s); x.stroke();
  x.textAlign = 'center'; x.textBaseline = 'middle';
  const hasSym = cr.symbol !== 'nenhum', hasIni = cr.showIni !== false && cr.ini;
  if (hasSym) { x.font = `${Math.round(s * (hasIni ? 0.3 : 0.44))}px system-ui`; x.fillText(SYMBOL_ICON[cr.symbol] || '⭐', s / 2, hasIni ? s * 0.33 : s * 0.5); }
  if (hasIni) {
    x.font = `bold ${Math.round(s * (cr.ini.length > 2 ? 0.2 : 0.25))}px system-ui`;
    x.lineWidth = s * 0.03; x.strokeStyle = contrast(contrast(c1)); x.fillStyle = contrast(c1);
    const y = hasSym ? s * 0.67 : s * 0.52;
    x.strokeText(cr.ini, s / 2, y); x.fillText(cr.ini, s / 2, y);
  }
  x.restore();
  // estrelas dos títulos em cima
  if (cr.stars) { x.font = `${Math.round(s * 0.1)}px system-ui`; x.textAlign = 'center'; x.textBaseline = 'middle'; const n = Math.min(5, cr.stars); for (let i = 0; i < n; i++) x.fillText('⭐', s / 2 + (i - (n - 1) / 2) * s * 0.12, s * 0.06); }
  // faixa com o ano de fundação
  if (cr.ribbon) {
    const y = s - bot * 0.95, h = bot * 0.9;
    x.fillStyle = border; x.beginPath(); x.moveTo(s * 0.12, y); x.lineTo(s * 0.88, y); x.lineTo(s * 0.82, y + h / 2); x.lineTo(s * 0.88, y + h); x.lineTo(s * 0.12, y + h); x.lineTo(s * 0.18, y + h / 2); x.closePath(); x.fill();
    x.fillStyle = contrast(border); x.font = `bold ${Math.round(h * 0.62)}px system-ui`; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(`DESDE ${cr.year}`, s / 2, y + h / 2 + 1);
  }
  x.restore();
}
export function crestDataURL(club, size = 64) {
  const c = document.createElement('canvas'); c.width = c.height = size;
  drawCrest(c.getContext('2d'), crestOfClub(club), 0, 0, size);
  return c.toDataURL();
}
// textura com o escudo (fundo transparente)
export function crestTex(state, size = 256) {
  const cr = crestOf(state);
  return canvasTex(size, size, (x) => { x.clearRect(0, 0, size, size); drawCrest(x, cr, 0, 0, size); });
}
// faixa com escudo + nome (portal, fachada, ônibus)
export function nameplateTex(state, label, bg = '#1c1c1c', w = 1024, h = 192) {
  const cr = crestOf(state);
  return canvasTex(w, h, (x) => {
    x.fillStyle = bg; x.fillRect(0, 0, w, h);
    x.fillStyle = cr.colors[0]; x.fillRect(0, h - 14, w, 14);
    drawCrest(x, cr, 18, 10, h - 28);
    x.fillStyle = '#ffffff'; x.font = `bold ${Math.round(h * 0.34)}px system-ui`; x.textAlign = 'left'; x.textBaseline = 'middle';
    let t = label; while (x.measureText(t).width > w - h - 40 && t.length > 4) t = t.slice(0, -1);
    x.fillText(t, h + 10, h / 2);
  });
}
