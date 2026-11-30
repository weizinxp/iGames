// Salvamento automático com IndexedDB (com reserva em localStorage)
const DB_NAME = 'football-grounds-tycoon';
const STORE = 'saves';
const KEY = 'autosave';

export class SaveSystem {
  constructor() { this.db = null; this.lastSave = null; }

  async init() {
    try {
      this.db = await new Promise((resolve, reject) => {
        const req = indexedDB.open(DB_NAME, 1);
        req.onupgradeneeded = () => req.result.createObjectStore(STORE);
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => reject(req.error);
      });
    } catch (e) {
      console.warn('IndexedDB indisponível, usando localStorage', e);
      this.db = null;
    }
  }
  _tx(mode, fn) {
    return new Promise((resolve, reject) => {
      const tx = this.db.transaction(STORE, mode);
      const req = fn(tx.objectStore(STORE));
      tx.oncomplete = () => resolve(req.result);
      tx.onerror = () => reject(tx.error);
    });
  }
  async load() {
    if (this.db) {
      try { const d = await this._tx('readonly', (s) => s.get(KEY)); if (d) return d; } catch (e) { console.warn(e); }
    }
    try { const j = localStorage.getItem(DB_NAME); return j ? JSON.parse(j) : null; } catch (e) { return null; }
  }
  async save(state) {
    const data = JSON.parse(JSON.stringify(state));
    data.savedAt = Date.now();
    let ok = false;
    if (this.db) {
      try { await this._tx('readwrite', (s) => s.put(data, KEY)); ok = true; } catch (e) { console.warn(e); }
    }
    if (!ok) {
      try { localStorage.setItem(DB_NAME, JSON.stringify(data)); ok = true; } catch (e) { /* sem espaço */ }
    }
    if (ok) this.lastSave = new Date();
    return ok;
  }
  async clear() {
    if (this.db) { try { await this._tx('readwrite', (s) => s.delete(KEY)); } catch (e) { /* */ } }
    try { localStorage.removeItem(DB_NAME); } catch (e) { /* */ }
  }
}
