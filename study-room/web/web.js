// 웹 링크 버전에서만 쓰는 연결 부품. PC 서버 대신 이 페이지의 저장 공간에 기록을 쌓는다.
// app.js보다 먼저 실행되어야 한다. 앱 코드는 PC 버전과 똑같다.
self.STUDY_WEB = true;
const use = name => Promise.resolve().then(() => self.claude?.use(name)).catch(() => null);
use('tts').then(t => { self.studyTts = t; });
use('downloads').then(d => { self.studyDownloads = d; });

const LOG = 'web', DAY_CHUNK = 800;
const later = ms => new Promise((_, no) => setTimeout(() => no(new Error('timeout')), ms));
let device; try { device = localStorage.getItem('study-room:device'); } catch { /* 저장소를 못 쓰는 브라우저 */ }
if (!device) { device = [...crypto.getRandomValues(new Uint8Array(6))].map(b => b.toString(16).padStart(2, '0')).join(''); try { localStorage.setItem('study-room:device', device); } catch { /* 이번 한 번만 쓴다 */ } }

const place = (async () => {
  const [db, user] = await Promise.all([use('db'), use('user')]), id = user && await user.id().catch(() => null);
  // 이 주소 아래는 로그인한 본인만 읽을 수 있다
  return db && id ? { days: db.doc(`data/users/${id}/lists`).collection('events'), settings: db.doc(`data/users/${id}/settings`) } : null;
})();

async function readDoc(ref) {
  const s = await ref.get();
  if (!s.exists && s.metadata?.fromCache) throw new Error('not confirmed'); // 아직 모를 때 덮어쓰지 않는다
  return s.exists ? s.data() : null;
}
// 하루·기기마다 문서 하나. 같은 문서에 두 기기가 동시에 쓰지 않는다.
async function saveEvents(days, events) {
  const byDay = new Map();
  for (const e of events) byDay.set(e.day, [...(byDay.get(e.day) || []), e]);
  for (const [day, list] of byDay) for (let n = 0, rest = list; rest.length; n++) {
    const ref = days.doc(`${day}-${device}-${n}`), old = (await readDoc(ref))?.events || [], ids = new Set(old.map(e => e.id));
    rest = rest.filter(e => !ids.has(e.id));
    const room = Math.max(0, DAY_CHUNK - old.length), add = rest.slice(0, room);
    if (add.length) await ref.set({ day, events: [...old, ...add] });
    rest = rest.slice(room);
  }
}
let readAt = 0;
async function sync(b) {
  const p = await place;
  if (!p) throw new Error('no store');
  if (b.events?.length) await saveEvents(p.days, b.events);
  let events = [];
  if (b.log !== LOG || Date.now() - readAt > 300000) {
    const snap = await p.days.get();
    if (snap.metadata?.fromCache && snap.empty) throw new Error('not confirmed');
    events = snap.docs.flatMap(d => d.data().events || []); readAt = Date.now();
  }
  let settings = await readDoc(p.settings);
  if (b.settings?.updatedAt > (settings?.updatedAt || 0)) { settings = JSON.parse(JSON.stringify(b.settings)); await p.settings.set(settings); }
  return { log: LOG, cursor: 0, events: JSON.parse(JSON.stringify(events)), settings: settings && JSON.parse(JSON.stringify(settings)) };
}

const real = self.fetch.bind(self), json = v => new Response(JSON.stringify(v), { headers: { 'content-type': 'application/json' } });
self.fetch = async (url, o) => {
  if (url === '/api/content') return real('content.json', { cache: 'no-cache' });
  if (url === '/api/sync') return json(await Promise.race([sync(JSON.parse(o.body)), later(7500)]));
  if (typeof url === 'string' && url.startsWith('/api/')) throw new Error('PC 버전에서만 되는 기능'); // 앱이 기본 설명을 쓴다
  return real(url, o);
};
