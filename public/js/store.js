// Where the hub keeps its data. Local first: nothing leaves your computer.
//
// - Run as the local app (node server.js or start.command): state is saved to
//   data/state.json and every note to data/vault/*.md, in the app's folder on
//   this computer. The vault is plain Markdown you can open in Obsidian.
// - Served as a plain static site (hosted later, or any static server): the
//   same state and notes are kept in this browser's IndexedDB instead.
//
// Both stores have the same shape, so the rest of the app doesn't care which
// one it got. A hosted sync backend can be added later as a third store.

const LEGACY_KEY = 'agenthub.v1'; // per-agent prefs from before the app had a store

export async function openStore() {
  try {
    const r = await fetch('api/health', { cache: 'no-store', signal: AbortSignal.timeout(4000) });
    const h = r.ok && (await r.json());
    if (h?.app === 'agent-hub') return new ServerStore(h);
  } catch {}
  return new BrowserStore();
}

class ServerStore {
  constructor(h) {
    this.kind = 'local';
    this.where = h.dataDir;
    this.vault = h.vaultDir;
  }
  async loadState() {
    const r = await fetch('api/state', { cache: 'no-store' });
    if (!r.ok) throw new Error(`Could not load state (${r.status})`);
    return migrate(await r.json());
  }
  async saveState(s) { await put('api/state', s); }
  async clearState() { await fetch('api/state', { method: 'DELETE', headers: { 'Content-Type': 'application/json' } }); }
  async writeNote(p, text) { await put(`api/vault/${encodePath(p)}`, { text }); }
  async readNote(p) {
    const r = await fetch(`api/vault/${encodePath(p)}`, { cache: 'no-store' });
    return r.ok ? r.text() : null;
  }
  async allNotes() { return null; } // already on disk in the vault folder
}

async function put(url, body) {
  const r = await fetch(url, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  if (!r.ok) throw new Error(`Save failed (${r.status})`);
}
const encodePath = (p) => p.split('/').map(encodeURIComponent).join('/');

class BrowserStore {
  constructor() {
    this.kind = 'browser';
    this.where = 'this browser (IndexedDB)';
    this.db = null;
  }
  open() {
    this.db ||= new Promise((res, rej) => {
      const q = indexedDB.open('agent-hub', 1);
      q.onupgradeneeded = () => { q.result.createObjectStore('kv'); q.result.createObjectStore('notes'); };
      q.onsuccess = () => res(q.result);
      q.onerror = () => rej(q.error);
    });
    return this.db;
  }
  async tx(store, mode, fn) {
    const db = await this.open();
    return new Promise((res, rej) => {
      const t = db.transaction(store, mode);
      const req = fn(t.objectStore(store));
      t.oncomplete = () => res(req?.result);
      t.onerror = () => rej(t.error);
    });
  }
  async loadState() { return migrate(await this.tx('kv', 'readonly', (s) => s.get('state'))); }
  async saveState(s) { await this.tx('kv', 'readwrite', (o) => o.put(s, 'state')); }
  async clearState() { await this.tx('kv', 'readwrite', (o) => o.delete('state')); }
  async writeNote(p, text) { await this.tx('notes', 'readwrite', (o) => o.put(text, p)); }
  async readNote(p) { return (await this.tx('notes', 'readonly', (o) => o.get(p))) ?? null; }
  async allNotes() {
    const keys = await this.tx('notes', 'readonly', (o) => o.getAllKeys());
    const vals = await this.tx('notes', 'readonly', (o) => o.getAll());
    return Object.fromEntries(keys.map((k, i) => [k, vals[i]]));
  }
}

// Bring older saved data up to the current shape.
function migrate(s) {
  if (!s || typeof s !== 'object') s = null;
  if (!s) {
    s = { version: 2 };
    try {
      const old = JSON.parse(localStorage.getItem(LEGACY_KEY));
      if (old?.agents) s.prefs = { agents: old.agents };
    } catch {}
  }
  s.version = 2;
  s.prefs ||= { agents: {} };
  s.prefs.agents ||= {};
  s.settings ||= {};
  return s;
}
