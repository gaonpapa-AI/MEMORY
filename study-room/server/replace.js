// 켜기 전에 실행한다. 예전 버전이 켜져 있으면 기록을 옮겨 받고 끈다.
// 끝낼 때 0: 같은 버전이 이미 켜져 있음(새로 켜지 않는다) / 3: 새로 켜면 됨
import path from 'node:path';
import { ROOT, programVersion } from './version.js';
import { Records } from './records.js';
const HOME = `http://127.0.0.1:${Number(process.env.STUDY_PORT) || 8800}`;
const call = (p, body) => fetch(HOME + p, { signal: AbortSignal.timeout(5000), ...(body && { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }) });
const ping = async () => { try { const r = await (await call('/api/ping')).json(); return r.app === 'study-room' ? r : null; } catch { return null; } };

const now = await ping();
if (!now) process.exit(3);
if (now.version === programVersion()) process.exit(0);
try {
  const old = await (await call('/api/sync', { events: [], log: '', cursor: 0 })).json();
  if (!Array.isArray(old.events)) throw new Error('no records');
  const mine = new Records(process.env.STUDY_RECORDS || path.join(ROOT, 'data', 'records'));
  mine.add(old.events); mine.saveSettings(old.settings);
  await call('/api/quit', {});
} catch { process.exit(0); } // 기록을 못 옮기면 끄지 않고 그대로 둔다
for (let k = 0; k < 40; k++) { if (!await ping()) process.exit(3); await new Promise(r => setTimeout(r, 250)); }
process.exit(0);
