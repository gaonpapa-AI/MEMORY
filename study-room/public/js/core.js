// 점수·정답률·연속 학습일·복습 날짜 계산. AI는 여기에 전혀 관여하지 않는다.
// 화면(태블릿)과 PC 서버가 똑같은 파일을 함께 쓴다.

export const REVIEW_DAYS = [1, 3, 7];      // 틀린 뒤 1일 → 3일 → 7일 뒤에 다시
export const QUIZ_GOAL = 10;               // 퀴즈 1세트
export const DEFAULT_SETTINGS = { goalMinutes: 10, wordGoal: 10, mic: false, levels: {}, pin: null, updatedAt: 0 };
export const STEP_CAP_MS = 90_000;         // 한 문제를 오래 켜 둬도 최대 90초만 학습 시간으로 센다

const pad = n => String(n).padStart(2, '0');
export const dayOf = (t = Date.now()) => { const d = new Date(t); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
export const addDays = (day, n) => new Date(Date.parse(day + 'T00:00:00Z') + n * 864e5).toISOString().slice(0, 10);
export const diffDays = (a, b) => Math.round((Date.parse(b + 'T00:00:00Z') - Date.parse(a + 'T00:00:00Z')) / 864e5);
export const weekStart = day => addDays(day, -((new Date(day + 'T00:00:00Z').getUTCDay() + 6) % 7)); // 월요일

export const isGraded = e => e.result === 'correct' || e.result === 'wrong';
export const isActivity = e => e.result !== 'star';
const byTime = (a, b) => a.t - b.t || (a.id < b.id ? -1 : 1);

/** 문제마다 복습 상태를 기록에서 다시 계산한다. */
export function reviewStates(events) {
  const map = new Map();
  for (const e of [...events].sort(byTime)) {
    if (!isGraded(e) && e.result !== 'unsure') continue;
    let s = map.get(e.item);
    if (!s) map.set(e.item, s = { item: e.item, subject: e.subject, wrong: 0, correct: 0, unsure: 0, stage: 0, due: null, active: false, last: e.day });
    s.last = e.day;
    if (e.result === 'correct') {
      s.correct++;
      if (s.active && e.day >= s.due) {
        s.stage++;
        if (s.stage >= REVIEW_DAYS.length) { s.active = false; s.due = null; }
        else s.due = addDays(e.day, REVIEW_DAYS[s.stage]);
      }
    } else {
      s[e.result]++;
      s.active = true; s.stage = 0; s.due = addDays(e.day, REVIEW_DAYS[0]);
    }
  }
  return map;
}

/** 우선순위: 많이 틀릴수록, 약속한 날이 많이 지날수록 먼저. */
export const priority = (s, today) => s.wrong * 2 + s.unsure + Math.max(0, diffDays(s.due, today));

export function reviewLists(events, today, exists = () => true) {
  const active = [...reviewStates(events).values()].filter(s => s.active && exists(s.item));
  return {
    due: active.filter(s => s.due <= today).sort((a, b) => priority(b, today) - priority(a, today) || (a.item < b.item ? -1 : 1)),
    later: active.filter(s => s.due > today).sort((a, b) => (a.due < b.due ? -1 : a.due > b.due ? 1 : b.wrong - a.wrong)),
  };
}

export function streak(events, today) {
  const days = new Set(events.filter(isActivity).map(e => e.day));
  let d = days.has(today) ? today : addDays(today, -1), n = 0;
  while (days.has(d)) { n++; d = addDays(d, -1); }
  return n;
}

export function bestStreak(events) {
  let best = 0, run = 0, prev = null;
  for (const d of [...new Set(events.filter(isActivity).map(e => e.day))].sort()) {
    run = prev && addDays(prev, 1) === d ? run + 1 : 1;
    best = Math.max(best, run); prev = d;
  }
  return best;
}

export function summary(events, from, to) {
  const perDay = [], idx = new Map();
  for (let d = from; d <= to; d = addDays(d, 1)) { idx.set(d, perDay.length); perDay.push({ day: d, ms: 0, solved: 0, correct: 0, cards: 0 }); }
  const items = new Map();
  for (const e of events) {
    const p = perDay[idx.get(e.day)];
    if (!p || !isActivity(e)) continue;
    p.ms += Math.min(e.ms || 0, STEP_CAP_MS);
    if (e.result === 'known' || e.result === 'unsure') p.cards++;
    if (!isGraded(e)) continue;
    p.solved++;
    const it = items.get(e.item) || { item: e.item, wrong: 0, solved: 0 };
    it.solved++;
    if (e.result === 'correct') p.correct++; else it.wrong++;
    items.set(e.item, it);
  }
  const sum = k => perDay.reduce((a, p) => a + p[k], 0);
  const solved = sum('solved'), correct = sum('correct'), ms = sum('ms');
  return {
    from, to, perDay, ms, minutes: Math.round(ms / 60000), solved, correct, wrong: solved - correct, cards: sum('cards'),
    accuracy: solved ? Math.round(correct / solved * 100) : null,
    days: perDay.filter(p => p.ms || p.solved || p.cards).length,
    topWrong: [...items.values()].filter(i => i.wrong).sort((a, b) => b.wrong - a.wrong || b.wrong / b.solved - a.wrong / a.solved || (a.item < b.item ? -1 : 1)),
  };
}

/** 카드 목표는 과목마다 다를 수 있어 지금 과목의 것만 세고, 문제와 시간은 모든 과목을 더한다. */
export const cardGoal = (settings, subject) => subject?.dailyCards || settings.wordGoal;
export function today(events, settings, day, subject = null) {
  const s = summary(events, day, day);
  const goals = {
    cards: { now: subject ? summary(events.filter(e => e.subject === subject.id), day, day).cards : s.cards, goal: cardGoal(settings, subject) },
    quiz: { now: s.solved, goal: QUIZ_GOAL },
    time: { now: Math.floor(s.ms / 60000), goal: settings.goalMinutes },
  };
  for (const g of Object.values(goals)) g.done = g.now >= g.goal;
  return { ...s, goals };
}

/** 새로 받을 별. id가 날짜+종류라서 같은 별을 두 번 받을 수 없다. */
export function newStars(events, settings, day, subject = null) {
  const have = new Set(events.filter(e => e.result === 'star').map(e => e.id));
  return Object.entries(today(events, settings, day, subject).goals)
    .filter(([k, g]) => g.done && !have.has(`star-${day}-${k}`)).map(([k]) => k);
}

export function badges(events) {
  const best = bestStreak(events), stars = events.filter(e => e.result === 'star').length;
  const met = new Set(events.filter(e => e.result === 'known' || e.result === 'unsure').map(e => e.item)).size;
  const ev = [...reviewStates(events).values()];
  const cleared = ev.filter(s => !s.active && (s.wrong || s.unsure)).length;
  return [
    { id: 'first', name: '첫걸음', desc: '공부를 시작했어요', now: Math.min(best, 1), goal: 1 },
    { id: 'streak3', name: '3일 꾸준히', desc: '3일 이어서 공부', now: best, goal: 3 },
    { id: 'streak7', name: '7일 꾸준히', desc: '7일 이어서 공부', now: best, goal: 7 },
    { id: 'streak30', name: '30일 꾸준히', desc: '30일 이어서 공부', now: best, goal: 30 },
    { id: 'cards30', name: '카드 30장', desc: '새 카드 30장 만나기', now: met, goal: 30 },
    { id: 'cards100', name: '카드 100장', desc: '새 카드 100장 만나기', now: met, goal: 100 },
    { id: 'stars30', name: '별 30개', desc: '별 30개 모으기', now: stars, goal: 30 },
    { id: 'clear5', name: '복습 대장', desc: '복습 5개 끝까지 해내기', now: cleared, goal: 5 },
  ].map(b => ({ ...b, now: Math.min(b.now, b.goal), done: b.now >= b.goal }));
}

/** AI가 없거나 늦을 때 바로 보여 주는 기본 설명. 학습 자료에 있는 말만 쓴다. */
export function basicTip(item) {
  return {
    hint: item.meaning,
    sound: item.sound ? `‘${item.sound}’와 비슷하게 들려요. 느리게 듣고 따라 해 봐요.`
      : item.type === 'choice' ? '' : '느리게 듣기를 누르고, 들리는 대로 천천히 따라 해 봐요.',
    example: item.example?.text || '', exampleMeaning: item.example?.meaning || '', source: 'basic',
  };
}

export function basicBriefing(s) {
  if (!s.solved && !s.cards) return {
    summary: '이 주에는 아직 학습 기록이 없어요. 하루 한 번 앱을 열어 보는 것부터 가볍게 시작해 보세요.',
    confused: '', tip: '아이가 고른 카드 몇 장만 함께 읽어 보세요.', source: 'basic' };
  const good = s.accuracy === null || s.accuracy >= 80;
  return {
    summary: good ? '한 주 동안 스스로 꾸준히 공부했어요. 배운 내용을 차분히 잘 익혀 가고 있어요.'
      : '한 주 동안 새로운 내용에 열심히 도전했어요. 지금은 익숙해지는 중이니 천천히 반복하면 충분해요.',
    confused: s.topWrong.length ? '아래 내용은 조금 더 자주 만나면 좋아요. 복습함에서 알맞은 날에 다시 나와요.' : '특별히 헷갈려한 내용이 없었어요.',
    tip: s.topWrong.length ? '식사 시간이나 산책할 때, 헷갈려한 내용을 하나씩 떠올리며 가볍게 이야기해 보세요.' : '이번에 배운 내용을 집 안에서 찾아보는 놀이를 해 보세요.',
    source: 'basic' };
}

export function shuffle(a, rnd = Math.random) {
  a = [...a];
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
}

/** 보기 만들기: 같은 단원의 다른 낱말에서 고르고, 헷갈리게 겹치는 뜻(avoid)은 뺀다. */
export function choicesFor(item, pool, field = 'answer', n = 4, rnd = Math.random) {
  if (item.wrong) return shuffle([item.answer, ...shuffle(item.wrong, rnd).slice(0, n - 1)], rnd);
  const seen = new Set([item[field]]), out = [];
  const ok = pool.filter(p => p.type === 'word' && p.id !== item.id && !(item.avoid || []).includes(p.question) && !(p.avoid || []).includes(item.question));
  const near = p => (p.unitId === item.unitId ? 2 : 0) + (p.tags?.some(t => item.tags?.includes(t)) ? 1 : 0);
  for (const p of shuffle(ok, rnd).sort((a, b) => near(b) - near(a))) {
    if (seen.has(p[field])) continue;
    seen.add(p[field]); out.push(p[field]);
    if (out.length === n - 1) break;
  }
  return shuffle([item[field], ...out], rnd);
}

/** 학년 번호를 부르는 말로. 7~9는 중학교, 10~12는 고등학교 */
export const gradeName = g => g > 9 ? `고${g - 9}` : g > 6 ? `중${g - 6}` : `${g}학년`;

/** 지금 고른 수준과 그 수준의 단원. 수준이 없는 과목은 모든 단원을 쓴다. */
export const levelOf = (subject, settings) => { const l = subject.levels || []; return l.find(x => x.id === settings.levels?.[subject.id]) || l.find(x => x.id === subject.defaultLevel) || l[0] || null; };
export function unitsOf(subject, settings) { const l = levelOf(subject, settings); return l ? subject.units.filter(u => l.grades.includes(u.grade)) : subject.units; }

/** 수식 표시 {3/4}를 한 줄 글자 3/4로. 목록·기록 파일·AI에 쓴다. */
export const plain = t => String(t).replace(/(\d?)\{([^{}]*)\/([^{}]*)\}/g, (_, w, a, b) => { const top = /[ ±]/.test(a) ? `(${a})` : a; return w ? `${w} ${top}/${b}` : `${top}/${b}`; }).replace(/\n/g, ', ');

export const piecesOf = item => item.pieces || item.answer.split(/\s+/);

/** 카드 고르기: 헷갈려한 것 → 처음 보는 것 → 오래전에 본 것 */
export function pickItems(items, events, n) {
  const last = new Map();
  for (const e of [...events].sort(byTime)) if (isActivity(e)) last.set(e.item, e);
  const rank = i => { const e = last.get(i.id); return !e ? 1 : e.result === 'unsure' || e.result === 'wrong' ? 0 : 2; };
  return items.map((i, k) => ({ i, k, r: rank(i), t: last.get(i.id)?.t || 0 }))
    .sort((a, b) => a.r - b.r || (a.r === 1 ? a.k - b.k : a.t - b.t || a.k - b.k)).slice(0, n).map(x => x.i);
}
