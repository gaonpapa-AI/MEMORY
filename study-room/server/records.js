// 학습 기록을 PC의 data/records 폴더에 한 줄씩 덧붙여 쌓는다(지우거나 덮어쓰지 않음).
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { DEFAULT_SETTINGS } from '../public/js/core.js';

const RESULTS = new Set(['correct', 'wrong', 'known', 'unsure', 'spoken', 'practice', 'star']);
const s = (v, n) => typeof v === 'string' && v.length > 0 && v.length <= n;

export function cleanEvent(e) {
  if (!e || !s(e.id, 80) || !Number.isFinite(e.t) || !/^\d{4}-\d\d-\d\d$/.test(e.day) || Number.isNaN(Date.parse(e.day))) return null;
  if (!s(e.subject, 40) || !s(e.item, 80) || !s(e.mode, 20) || !RESULTS.has(e.result)) return null;
  return { id: e.id, t: e.t, day: e.day, subject: e.subject, item: e.item, mode: e.mode, result: e.result, ms: Math.max(0, Math.min(Number(e.ms) || 0, 600000)) };
}
export function cleanSettings(x) {
  if (!x || !Number.isFinite(x.updatedAt)) return null;
  const int = (v, a, b, d) => Number.isFinite(v) ? Math.min(b, Math.max(a, Math.round(v))) : d;
  return { goalMinutes: int(x.goalMinutes, 5, 60, 10), wordGoal: int(x.wordGoal, 5, 30, 10), mic: x.mic === true,
    levels: Object.fromEntries(Object.entries(x.levels && typeof x.levels === 'object' ? x.levels : {}).filter(([k, v]) => /^[\w-]{1,40}$/.test(k) && k !== '__proto__' && s(v, 40)).slice(0, 30)), updatedAt: x.updatedAt,
    pin: x.pin && s(x.pin.salt, 64) && s(x.pin.hash, 64) ? { salt: x.pin.salt, hash: x.pin.hash } : null };
}

export class Records {
  constructor(dir) {
    fs.mkdirSync(dir, { recursive: true });
    this.file = path.join(dir, 'events.jsonl'); this.settingsFile = path.join(dir, 'settings.json');
    this.events = []; this.ids = new Set();
    let raw = '';
    try { raw = fs.readFileSync(this.file, 'utf8'); } catch { /* 첫 실행 */ }
    for (const line of raw.split('\n')) {
      try { const e = cleanEvent(JSON.parse(line)); if (e && !this.ids.has(e.id)) { this.ids.add(e.id); this.events.push(e); } } catch { /* 깨진 줄은 건너뜀 */ }
    }
    if (raw && !raw.endsWith('\n')) fs.appendFileSync(this.file, '\n');
    this.log = crypto.randomUUID(); // 서버를 다시 켜면 태블릿이 처음부터 맞춰 보게 한다
    this.settings = { ...DEFAULT_SETTINGS };
    try { this.settings = cleanSettings(JSON.parse(fs.readFileSync(this.settingsFile, 'utf8'))) || this.settings; } catch { /* 기본값 */ }
  }
  add(list) {
    const fresh = [];
    for (const x of Array.isArray(list) ? list : []) { const e = cleanEvent(x); if (e && !this.ids.has(e.id)) { this.ids.add(e.id); fresh.push(e); } }
    if (fresh.length) {
      try { fs.appendFileSync(this.file, fresh.map(e => JSON.stringify(e) + '\n').join('')); }
      catch (err) { for (const e of fresh) this.ids.delete(e.id); throw err; }
      this.events.push(...fresh);
    }
    return fresh.length;
  }
  saveSettings(x) {
    const n = cleanSettings(x);
    if (!n || n.updatedAt <= this.settings.updatedAt) return;
    fs.writeFileSync(this.settingsFile + '.tmp', JSON.stringify(n, null, 2)); fs.renameSync(this.settingsFile + '.tmp', this.settingsFile);
    this.settings = n;
  }
  resetPin() { this.saveSettings({ ...this.settings, pin: null, updatedAt: Math.max(Date.now(), this.settings.updatedAt + 1) }); }
  since(log, cursor) {
    const from = log === this.log && Number.isInteger(cursor) && cursor >= 0 ? cursor : 0;
    return { log: this.log, cursor: this.events.length, events: this.events.slice(from), settings: this.settings };
  }
}
