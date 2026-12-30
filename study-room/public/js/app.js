import { h, icon, btn, levelPicker } from './dom.js';
import * as core from './core.js';
import { store, openStore, record, sync, local, saveSettings } from './store.js';
import { voicesReady } from './audio.js';
import { rich } from './math.js';
import { runSession, openTip } from './session.js';
import { openParent } from './parent.js';

const app = document.getElementById('app');
const state = { subjects: [], subject: local.get('subject', 'english'), unit: {}, view: 'home', inSession: false };
const day = () => core.dayOf();
const subj = () => state.subjects.find(s => s.id === state.subject && s.ready) || state.subjects.find(s => s.ready);
const allItems = () => new Map(state.subjects.flatMap(s => s.units.flatMap(u => u.items)).map(i => [i.id, i]));
const FITS = { cards: i => i.type === 'word', quiz: i => i.type === 'word' || i.type === 'choice', build: i => i.type === 'sentence', speak: i => i.type === 'word' || i.type === 'sentence', lesson: i => i.type === 'lesson', write: i => !!i.input && i.type === 'choice' };
const COUNT = { cards: 10, quiz: core.QUIZ_GOAL, build: 6, speak: 6, lesson: 3, write: 6 };

function frame(...content) {
  const s = subj();
  const nav = (id, ic, name, n) => h('button.nav', { type: 'button', 'aria-current': state.view === id ? 'page' : null, onclick: () => go(id) }, icon(ic), h('span', null, name), n > 0 && h('i.dot', { 'aria-label': `${n}개` }, String(n)));
  const due = core.reviewLists(store.events, day(), id => allItems().has(id)).due.length;
  app.replaceChildren(h('div.shell', null,
    h('aside', null,
      h('div.brand', null, h('img', { src: '/icons/icon-192.png', alt: '', width: '40', height: '40' }), h('b', null, '나만의 공부방')),
      h('nav.subjects', { 'aria-label': '과목' }, state.subjects.map(x => h('button.subject', { type: 'button', disabled: !x.ready, 'data-subject': x.id, 'aria-pressed': String(x.id === s?.id), onclick: () => { state.subject = x.id; local.set('subject', x.id); go('home'); } }, h('span', null, x.name), !x.ready && h('small', null, icon('lock'), '준비 중')))),
      h('nav.menu', { 'aria-label': '메뉴' }, nav('home', 'home', '오늘의 학습'), nav('review', 'box', '복습함', due), nav('stars', 'star', '내 별'))),
    h('main', null, h('header.top', null, h('h1', null, { home: '오늘의 학습', review: '오답 노트와 복습함', stars: '내 별과 뱃지' }[state.view]),
      state.view === 'home' && s?.levels?.length > 1 && h('label.pick', null, h('span', null, '학년'), levelPicker(s, core.levelOf(s, store.settings).id, id => { saveSettings({ levels: { ...store.settings.levels, [s.id]: id } }); state.unit[s.id] = null; home(); document.querySelector('.level')?.focus(); })),
      btn('line parent', 'lock', '부모 모드', () => { state.inSession = true; openParent(app, state.subjects, () => { state.inSession = false; go('home'); }); })), h('div.content', { class: state.view }, content))));
}
function go(view) { if (state.stale && !state.inSession) return location.reload(); state.view = view; ({ home, review, stars })[view](); scrollTo(0, 0); }

function modeSteps(subject, mode, items, n = COUNT[mode.id]) {
  const fit = items.filter(FITS[mode.id] || (() => false));
  return core.pickItems(fit, store.events, n).map((item, k) => ({ engine: mode.id, mode: mode.id, item, label: mode.name, listen: mode.listen, ask: k % 2 ? 'word' : 'answer', blank: k % 2 === 1 }));
}
const reviewStep = item => { const m = state.subjects.find(s => s.id === item.subject).modes.find(x => x.id === 'quiz'); return { engine: item.type === 'sentence' ? 'build' : 'quiz', mode: 'review', item, label: '다시 만나는 문제', listen: false, ask: 'answer', blank: false, m }; };

/** 오늘 학습: 복습 → 카드 → 퀴즈 → 문장 → 말하기 */
function todaySteps(s) {
  const map = allItems(), items = core.unitsOf(s, store.settings).flatMap(u => u.items), t = core.today(store.events, store.settings, day(), s);
  const steps = core.reviewLists(store.events, day(), id => map.get(id)?.subject === s.id).due.slice(0, 5).map(x => reviewStep(map.get(x.item)));
  const mode = id => s.modes.find(m => m.id === id);
  const left = Math.max(0, core.cardGoal(store.settings, s) - t.goals.cards.now), study = mode('cards') || mode('lesson');
  const cards = study ? modeSteps(s, study, items, left || (study.id === 'cards' ? 5 : 1)) : [];
  steps.push(...cards);
  if (mode('quiz')) {
    const seen = new Set(cards.map(c => c.item.id)), extra = store.events.filter(e => e.day === day() && e.mode === 'cards').map(e => map.get(e.item)).filter(i => i?.subject === s.id);
    const pool = [...new Map([...cards.map(c => c.item), ...extra].filter(FITS.quiz).map(i => [i.id, i])).values()], hand = mode('write') ? 3 : 0, n = core.QUIZ_GOAL - hand;
    const pick = [...core.shuffle(pool).slice(0, n)];
    for (const i of core.pickItems(items.filter(FITS.quiz), store.events, n * 3)) if (pick.length < n && !seen.has(i.id) && !pick.includes(i)) pick.push(i);
    steps.push(...pick.map((item, k) => ({ engine: 'quiz', mode: 'quiz', item, label: mode('quiz').name, listen: mode('quiz').listen, ask: k % 2 ? 'word' : 'answer' })));
    if (hand) steps.push(...modeSteps(s, mode('write'), items.filter(i => !pick.includes(i)), hand));
  }
  if (mode('build')) steps.push(...modeSteps(s, mode('build'), items, 4));
  if (mode('speak')) steps.push(...modeSteps(s, mode('speak'), items.filter(i => i.type === 'sentence'), 3));
  return steps;
}

function start(title, steps) {
  if (!steps.length) return;
  state.inSession = true;
  const before = core.badges(store.events).filter(b => b.done).map(b => b.id);
  runSession({ root: app, title, steps, subjects: state.subjects, onEnd: async ({ done }) => {
    const fresh = core.newStars(store.events, store.settings, day(), subj());
    for (const k of fresh) await record({ id: `star-${day()}-${k}`, subject: 'all', item: k, mode: 'star', result: 'star' });
    state.inSession = false; sync();
    if (done.length) reward(done, fresh, core.badges(store.events).filter(b => b.done && !before.includes(b.id))); else go(state.view);
  } });
}

const starsOf = d => new Set(store.events.filter(e => e.result === 'star' && e.day === d).map(e => e.item));
const STAR_NAMES = s => [['cards', s?.dailyCards ? `${s.itemName} ${s.dailyCards}개` : `${s?.itemName || '카드'} 카드 ${store.settings.wordGoal}장`], ['quiz', `문제 ${core.QUIZ_GOAL}개 (1세트)`], ['time', `공부 ${store.settings.goalMinutes}분`]];

/** 공부방 창문: 오늘 받은 별이 창밖에 뜬다 */
function windowArt(got) {
  const star = (x, y, r, on) => `<path transform="translate(${x} ${y}) scale(${r})" d="m0-10 2.900 6.300 6.900.8-5.100 4.700 1.400 6.800L0 5.200l-6.100 3.400 1.400-6.800-5.100-4.700 6.900-.8z" fill="${on ? '#f2c14e' : 'none'}" stroke="${on ? '#f2c14e' : '#8fa9c6'}" stroke-width="1.200" stroke-linejoin="round" ${on ? '' : 'stroke-dasharray="2.500 2"'}/>`;
  const el = h('div.window', { role: 'img', 'aria-label': `오늘 받은 별 ${got.size}개` });
  el.innerHTML = `<svg viewBox="0 0 220 190"><rect x="14" y="8" width="192" height="134" rx="10" fill="#244c7a"/><path d="M14 118c30-22 58-20 88-6s64 8 104-10v30a10 10 0 0 1-10 10H24a10 10 0 0 1-10-10z" fill="#1b3a5f"/>${star(58, 56, 1.7, got.has('cards'))}${star(110, 38, 1.7, got.has('quiz'))}${star(162, 60, 1.7, got.has('time'))}<path d="M110 8v134M14 75h192" stroke="#fff" stroke-width="5" opacity=".16"/><rect x="14" y="8" width="192" height="134" rx="10" fill="none" stroke="#c9b48f" stroke-width="7"/><rect x="2" y="142" width="216" height="11" rx="4" fill="#c9b48f"/><rect x="40" y="128" width="46" height="14" rx="3" fill="#d95d1e"/><rect x="46" y="116" width="42" height="12" rx="3" fill="#f7f6f2"/><path d="M160 142v-16h20v16z" fill="#fff"/><path d="M170 126c0-14-10-16-13-15 0 8 5 13 13 15zm0 0c0-14 10-18 13-17 0 9-5 15-13 17z" fill="#2b8a3e"/></svg>`;
  return el;
}

function goalRow(name, g) {
  return h('li', { class: g.done ? 'done' : '' }, h('span.tick', null, g.done && icon('check')), h('span.name', null, name), h('span.meter', null, h('i', { style: `width:${Math.min(100, g.now / g.goal * 100)}%` })), h('b', null, `${Math.min(g.now, g.goal)}/${g.goal}`));
}

function home() {
  const s = subj(); if (!s) return frame(h('p.empty', null, '학습 자료를 찾지 못했어요. 인터넷과 공부방 PC를 확인하고 다시 열어 주세요.'));
  const t = core.today(store.events, store.settings, day(), s), names = STAR_NAMES(s), n = core.streak(store.events, day());
  const due = core.reviewLists(store.events, day(), id => allItems().has(id)).due.length;
  const units = core.unitsOf(s, store.settings), cur = units.find(u => u.id === state.unit[s.id]) || null, items = cur ? cur.items : units.flatMap(u => u.items);
  const d = new Date(), total = store.events.filter(e => e.result === 'star').length, all = Object.values(t.goals).every(g => g.done);
  frame(
    h('section.card.hero', null,
      h('div.herotext', null, h('p.date', null, `${d.getMonth() + 1}월 ${d.getDate()}일 ${'일월화수목금토'[d.getDay()]}요일`),
        h('h2', null, all ? '오늘 목표를 다 이뤘어요!' : t.solved || t.cards ? '이어서 해 볼까요?' : '오늘은 이만큼 해 봐요'),
        h('ul.goals', null, names.map(([k, name]) => goalRow(name, t.goals[k]))),
        btn('navy start', 'next', all ? '조금 더 하기' : '오늘 학습 시작', () => start('오늘 학습', todaySteps(s)))),
      windowArt(starsOf(day()))),
    h('div.side', null,
      h('button.card.stat', { type: 'button', onclick: () => go('stars') }, icon('flame', 'orange'), h('span', null, '연속 학습'), h('b', null, `${n}일`)),
      h('button.card.stat', { type: 'button', onclick: () => go('stars') }, icon('star', 'gold'), h('span', null, '모은 별'), h('b', null, `${total}개`)),
      h('button.card.stat.reviewbtn', { type: 'button', onclick: () => go('review') }, icon('box', 'navy'), h('span', null, '오답 복습'), h('b', null, due ? `${due}개` : '없음'))),
    h('section.practice', null,
      h('div.units', { role: 'group', 'aria-label': '단원 고르기' }, [null, ...units].map(u => h('button.chip', { type: 'button', 'aria-pressed': String((u?.id || null) === (cur?.id || null)), onclick: () => { state.unit[s.id] = u?.id || null; const x = document.querySelector('.units').scrollLeft; home(); document.querySelector('.units').scrollLeft = x; } }, u ? u.title : '모든 단원', u?.grade && h('small', null, core.gradeName(u.grade))))),
      h('div.modes', null, s.modes.filter(m => items.some(FITS[m.id] || (() => false))).map(m => h('button.card.mode', { type: 'button', 'data-mode': m.id, onclick: () => start(m.name, modeSteps(s, m, items)) }, icon(m.icon || m.id, 'navy'), h('b', null, m.name), h('span', null, m.desc))))));
}

function review() {
  const map = allItems(), { due, later } = core.reviewLists(store.events, day(), id => map.has(id));
  const when = d => { const n = core.diffDays(day(), d); return n <= 0 ? '오늘' : n === 1 ? '내일' : `${n}일 뒤`; };
  const row = s => { const i = map.get(s.item), sub = state.subjects.find(x => x.id === i.subject), en = i.type !== 'sentence';
    return h('li.card.rv', { 'data-item': i.id }, h('div', null, h('b', { lang: sub.speechLang }, rich(en ? i.question : i.answer)), h('span', null, rich(en ? i.answer : i.question))), h('span.tag', { class: s.due <= day() ? 'now' : '' }, when(s.due)), h('small', null, s.wrong ? `${s.wrong}번 틀림` : '헷갈려요'), btn('line', i.steps ? 'lesson' : 'bulb', i.steps ? '풀이 보기' : '쉽게 다시 보기', () => openTip(i, sub))); };
  const empty = !due.length && !later.length;
  frame(
    h('section.card.rvhead', null, h('div', null, h('h2', null, due.length ? `오늘 다시 만날 문제가 ${due.length}개 있어요` : empty ? '복습함이 비어 있어요' : '오늘 할 복습은 다 했어요'),
      h('p', null, '틀리거나 헷갈린 문제는 1일, 3일, 7일 뒤에 다시 나와요. 세 번 맞히면 졸업이에요.')),
    due.length ? btn('orange start', 'retry', '복습 시작', () => start('복습', due.slice(0, 10).map(s => reviewStep(map.get(s.item)))))
      : later.length ? btn('line start', 'retry', '미리 연습하기', () => start('미리 연습', later.slice(0, 10).map(s => ({ ...reviewStep(map.get(s.item)), again: true })))) : null),
    empty ? h('p.empty', null, '문제를 풀다가 틀린 것이 있으면 여기에 저절로 모여요.') : h('ul.rvlist', null, [...due, ...later].map(row)));
}

function stars() {
  const today = day(), days = Array.from({ length: 7 }, (_, i) => core.addDays(core.weekStart(today), i)), n = core.streak(store.events, today);
  const studied = new Set(store.events.filter(core.isActivity).map(e => e.day));
  frame(h('section.card.week', null, h('h2', null, n ? `${n}일째 이어서 공부하고 있어요` : '오늘 공부하면 1일째예요'),
    h('div.days', null, days.map((d, i) => { const k = starsOf(d).size; return h('div', { class: (d === today ? 'today ' : '') + (studied.has(d) ? 'did' : '') }, h('span', null, '월화수목금토일'[i]), icon(studied.has(d) ? 'check' : 'star'), h('b', null, k ? `별 ${k}` : '·')); }))),
  h('section.badges', null, core.badges(store.events).map(b => h('div.card.badge', { class: b.done ? 'got' : '' }, icon(b.done ? 'star' : 'lock'), h('b', null, b.name), h('span', null, b.desc), h('small', null, b.done ? '받았어요' : `${b.now} / ${b.goal}`)))));
}

function reward(done, fresh, newBadges) {
  const t = core.today(store.events, store.settings, day()), got = starsOf(day()), map = allItems(), graded = done.filter(core.isGraded), ok = graded.filter(e => e.result === 'correct').length;
  const good = [...new Set(done.filter(e => e.result === 'correct' || e.result === 'known').map(e => e.item))].map(id => map.get(id)).filter(i => i?.type === 'word' || i?.title).slice(0, 6);
  const names = Object.fromEntries(STAR_NAMES(subj()));
  app.replaceChildren(h('div.rewardwrap', null, h('section.card.reward', null, windowArt(got),
    h('div', null, h('h1', null, got.size === 3 ? '오늘 공부를 다 해냈어요' : '오늘도 한 걸음 나아갔어요'),
      h('p.lead', null, fresh.length ? `새 별: ${fresh.map(k => names[k]).join(', ')}` : graded.length ? `이번에 ${graded.length}문제 중 ${ok}문제를 맞혔어요.` : '차근차근 잘하고 있어요.'),
      h('dl', null, [['오늘 공부', t.goals.time.now ? `${t.goals.time.now}분` : '1분 미만'], ['푼 문제', `${t.solved}개`], ['맞힌 문제', `${t.correct}개`], ['연속 학습', `${core.streak(store.events, day())}일`]].map(([a, b]) => h('div', null, h('dt', null, a), h('dd', null, b)))),
      newBadges.length > 0 && h('p.newbadge', null, icon('star', 'gold'), `새 뱃지: ${newBadges.map(b => b.name).join(', ')}`),
      good.length > 0 && h('p.words', null, h('span', null, '오늘 잘한 것'), good.map(i => h('b', null, i.title || i.question))),
      h('div.row', null, btn('navy start', 'home', '홈으로', () => go('home')), core.reviewLists(store.events, day(), id => map.has(id)).later.length > 0 && btn('line start', 'box', '복습함 보기', () => go('review')))))));
  scrollTo(0, 0);
}

async function loadContent() {
  for (let k = 0; k < 2; k++) try { const r = await fetch('/api/content'); if (r.ok) { const c = await r.json(); local.set('content', c); return c.subjects; } } catch { /* 저장된 자료를 쓴다 */ }
  return local.get('content')?.subjects || [];
}

async function boot() {
  if ('serviceWorker' in navigator && window.isSecureContext) {
    const had = !!navigator.serviceWorker.controller; // 새 화면이 받아지면 공부가 끝난 뒤 저절로 바꾼다
    navigator.serviceWorker.addEventListener('controllerchange', () => { if (!had) return; state.stale = true; if (!state.inSession && !document.querySelector('.veil,.rewardwrap')) location.reload(); });
    navigator.serviceWorker.register('/sw.js').catch(() => {});
  }
  [state.subjects] = await Promise.all([loadContent(), openStore(), voicesReady()]);
  go('home');
  const again = async () => { if (await sync() && !state.inSession && !document.querySelector('.veil,.rewardwrap')) go(state.view); };
  again(); setInterval(again, 60000); addEventListener('online', again);
  let last = day(); // 앱을 켜 둔 채 날짜가 바뀌면 화면을 새로 그린다
  document.addEventListener('visibilitychange', () => { if (!document.hidden) { again(); if (day() !== last && !state.inSession) { last = day(); go(state.view); } } });
}
boot().catch(() => app.replaceChildren(h('p.empty', null, '문제가 생겼어요. 화면을 닫았다가 다시 열어 주세요.')));
