// Barramento de eventos simples usado por todos os sistemas
export class EventSystem {
  constructor() { this.handlers = new Map(); }
  on(evt, fn) {
    if (!this.handlers.has(evt)) this.handlers.set(evt, []);
    this.handlers.get(evt).push(fn);
    return () => this.off(evt, fn);
  }
  off(evt, fn) {
    const list = this.handlers.get(evt);
    if (!list) return;
    const i = list.indexOf(fn);
    if (i >= 0) list.splice(i, 1);
  }
  emit(evt, data) {
    const list = this.handlers.get(evt);
    if (!list) return;
    for (const fn of [...list]) {
      try { fn(data); } catch (e) { console.error(`[evento ${evt}]`, e); }
    }
  }
}
