// 학습 기록 저장: 태블릿(IndexedDB)에 먼저 저장하고, PC와 연결되면 data/records에도 똑같이 쌓는다.
import { DEFAULT_SETTINGS, dayOf } from './core.js';

const LS = 'study-room:';
export const local = {
  get(k, d = null) { try { const v = localStorage.getItem(LS + k); return v === null ? d : JSON.parse(v); } catch { return d; } },
  set(k, v) { try { localStorage.setItem(LS + k, JSON.stringify(v)); return true; } catch { return false; } },
};
export const uid = () => [...crypto.getRandomValues(new Uint8Array(12))].map(b => b.toString(16).padStart(2, '0')).join('');

let db = null, busy = null;
export const store = { events: [], ids: new Set(), settings: { ...DEFAULT_SETTINGS, ...local.get('settings', {}) }, lastSync: local.get('lastSync', 0), online: false };
const waiting = new Set(local.get('waiting', [])); // 아직 PC에 못 보낸 기록

const openDb = () => new Promise((ok, no) => {
  const r = indexedDB.open('study-room', 1);
  r.onupgradeneeded = () => r.result.createObjectStore('events', { keyPath: 'id' });
  r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); r.onblocked = () => no(new Error('blocked'));
});
const put = list => new Promise((ok, no) => {
  const tx = db.transaction('events', 'readwrite'), s = tx.objectStore('events');
  for (const e of list) s.put(e);
  tx.oncomplete = ok; tx.onerror = tx.onabort = () => no(tx.error);
});

export async function openStore() {
  let saved = [];
  try {
    db = await openDb();
    saved = await new Promise((ok, no) => { const r = db.transaction('events').objectStore('events').getAll(); r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });
    navigator.storage?.persist?.().catch(() => {});
  } catch { db = null; }
  for (const e of [...saved, ...local.get('events', [])]) take(e);
}
const take = e => { if (!e?.id || store.ids.has(e.id)) return false; store.ids.add(e.id); store.events.push(e); return true; };

async function keep(list) {
  try { if (!db) throw 0; await put(list); }
  catch { local.set('events', store.events); } // IndexedDB를 못 쓰는 기기
}

export async function record(e) {
  const ev = { id: uid(), t: Date.now(), day: dayOf(), ms: 0, ...e };
  if (!take(ev)) return null;
  waiting.add(ev.id); local.set('waiting', [...waiting]);
  await keep([ev]);
  return ev;
}
export async function importEvents(list) {
  const fresh = list.filter(e => e && typeof e.id === 'string' && Number.isFinite(e.t) && /^\d{4}-\d\d-\d\d$/.test(e.day) && typeof e.item === 'string' && typeof e.result === 'string' && typeof e.mode === 'string' && typeof e.subject === 'string').filter(take);
  for (const e of fresh) waiting.add(e.id);
  local.set('waiting', [...waiting]); await keep(fresh);
  return fresh.length;
}
export function saveSettings(patch) {
  store.settings = { ...store.settings, ...patch, updatedAt: Math.max(Date.now(), store.settings.updatedAt + 1) };
  local.set('settings', store.settings);
  sync();
}
export const pendingCount = () => waiting.size;

export async function post(url, body, ms = 8000) {
  const c = new AbortController(), t = setTimeout(() => c.abort(), ms);
  try {
    const r = await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body), signal: c.signal });
    if (!r.ok) throw new Error('HTTP ' + r.status);
    return await r.json();
  } finally { clearTimeout(t); }
}

/** PC와 기록 맞추기. 실패해도 공부에는 아무 영향이 없다. */
export function sync() {
  return busy ||= (async () => {
    try {
      let more = true, changed = false;
      while (more) {
        const send = store.events.filter(e => waiting.has(e.id)).slice(0, 500), mark = local.get('mark', {});
        const r = await post('/api/sync', { events: send, settings: store.settings, log: mark.log, cursor: mark.cursor });
        const fresh = r.events.filter(take);
        if (fresh.length) { await keep(fresh); changed = true; }
        for (const e of send) waiting.delete(e.id);
        // 서버 기록이 새로 만들어졌다면, 이 기기에만 있는 기록을 다시 보낸다
        if (r.log !== mark.log) { const has = new Set(r.events.map(e => e.id)); for (const e of store.events) if (!has.has(e.id)) waiting.add(e.id); }
        local.set('mark', { log: r.log, cursor: r.cursor }); local.set('waiting', [...waiting]);
        if (r.settings?.updatedAt > store.settings.updatedAt) { store.settings = { ...DEFAULT_SETTINGS, ...r.settings }; local.set('settings', store.settings); changed = true; }
        more = waiting.size > 0 && send.length + (r.log !== mark.log ? 1 : 0) > 0;
      }
      store.online = true; store.lastSync = Date.now(); local.set('lastSync', store.lastSync);
      return changed;
    } catch { store.online = false; return false; } finally { busy = null; }
  })();
}
