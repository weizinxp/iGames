// "Bairro vivo": junta as novidades (ambulantes, escolinha, manutenção, Seleção, torcida organizada,
// churrasco, concorrência, estoque e estacionamento) e liga cada uma no jogo
import { Ambulantes } from './Ambulantes.js';
import { Escolinha } from './Escolinha.js';
import { Manutencao } from './Manutencao.js';
import { Festas } from './Festas.js';
import { Torcida } from './Torcida.js';
import { Negocios } from './Negocios.js';
import { CT } from './CT.js';
import { Patrocinio } from './Patrocinio.js';
import { Clube } from './Clube.js';
import { Cidade } from './Cidade.js';
import { Legado } from './Legado.js';
import { Lazer } from './Lazer.js';
import { Estadio } from './Estadio.js';
import { EstadioVida } from './EstadioVida.js';

export class Vivo {
  constructor(game) {
    this.game = game;
    game.state.vivo ||= {};
    this.parts = [new Ambulantes(game), new Escolinha(game), new Manutencao(game), new Festas(game), new Torcida(game), new Negocios(game), new CT(game), new Patrocinio(game), new Clube(game), new Cidade(game), new Legado(game), new Lazer(game), new Estadio(game), new EstadioVida(game)];
    for (const p of this.parts) this[p.key] = p;
  }
  update(dt) {
    for (const p of this.parts) {
      try { p.update(dt); } catch (e) { if (!p._err) { p._err = true; console.warn('vivo:', p.key, e); } }
    }
  }
  satPenalty(b) { return this.parts.reduce((a, p) => a + (p.satPenalty?.(b) || 0), 0); }
  teamHtml() { return this.parts.map((p) => p.teamHtml?.() || '').join(''); }
  lotHtml(id) { return this.parts.map((p) => p.lotHtml?.(id) || '').join(''); }
  // só as partes pedidas (a Gestão é dividida em abas)
  manageHtml(keys = null, title = '🏘️ Bairro e negócios') {
    const inner = this.parts.filter((p) => !keys || keys.includes(p.key)).map((p) => p.manageHtml?.() || '').join('');
    return inner ? `<div class="sec"><h3>${title}</h3>${inner}</div>` : '';
  }
  onAction(act, a, panelId) {
    for (const p of this.parts) if (p.onAction?.(act, a, panelId)) return true;
    return false;
  }
}
