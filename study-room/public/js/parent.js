import { h, icon, btn, dialog } from './dom.js';
import * as core from './core.js';
import { store, saveSettings, sync, post, local, uid, importEvents, pendingCount } from './store.js';
import { sha256 } from './sha256.js';

const hash = (pin, salt) => sha256(`${salt}:${pin}`);
const LOCK_MS = 30000, WEB = !!self.STUDY_WEB;

/** 숫자판으로 네 자리 받기 */
function askPin(root, title, note, onDone, onBack, extra) {
  let v = '';
  const dots = h('div.pins', { 'aria-label': '입력한 자리 수' }), msg = h('p.muted', { role: 'status' }, note);
  const draw = () => dots.replaceChildren(...[0, 1, 2, 3].map(i => h('i', { class: i < v.length ? 'on' : '' })));
  const press = k => { if (k === '지움') v = v.slice(0, -1); else if (v.length < 4) v += k; draw(); if (v.length === 4) { const p = v; v = ''; setTimeout(() => { draw(); onDone(p, t => { msg.textContent = t; msg.className = 'warn'; }); }, 120); } };
  draw();
  root.replaceChildren(h('div.pinwrap', null, h('section.card.pin', null, icon('lock', 'navy'), h('h1', null, title), msg, dots,
    h('div.pad', null, ['1', '2', '3', '4', '5', '6', '7', '8', '9'].map(k => h('button', { type: 'button', onclick: () => press(k) }, k)), h('button.word', { type: 'button', onclick: onBack }, '돌아가기'), h('button', { type: 'button', onclick: () => press('0') }, '0'), h('button.word', { type: 'button', onclick: () => press('지움') }, '지움')), extra)));
}

function newPin(root, title, then, back) {
  askPin(root, title, '숫자 네 자리를 정해 주세요', first => askPin(root, '한 번 더 눌러 주세요', '같은 숫자를 다시 눌러 확인해요', (second, warn) => {
    if (first !== second) { warn('두 번이 서로 달라요. 처음부터 다시 정할게요.'); return setTimeout(() => newPin(root, title, then, back), 1200); }
    const salt = uid(); saveSettings({ pin: { salt, hash: hash(first, salt) } }); then();
  }, back), back);
}

/** 웹 버전에는 PC 창이 없어서, 어른만 풀 만한 곱셈으로 비밀번호를 새로 정한다 */
function forgot(root, then, back) {
  const a = 34 + Math.floor(Math.random() * 60), b = 36 + Math.floor(Math.random() * 60);
  askPin(root, `${a} × ${b} = ?`, '어른인지 확인할게요. 답 네 자리를 눌러 주세요', (p, warn) => {
    if (+p === a * b) return newPin(root, '새 비밀번호 만들기', then, back);
    warn('답이 달라요. 새 문제를 낼게요.'); setTimeout(() => forgot(root, then, back), 1200);
  }, back);
}

export function openParent(root, subjects, back) {
  const enter = () => dashboard(root, subjects, back);
  if (!store.settings.pin) return newPin(root, '부모 비밀번호 만들기', enter, back);
  askPin(root, '부모 비밀번호', '네 자리를 눌러 주세요', (p, warn) => {
    const g = local.get('tries', { n: 0, until: 0 });
    if (Date.now() < g.until) return warn(`${Math.ceil((g.until - Date.now()) / 1000)}초 뒤에 다시 해 주세요`);
    if (hash(p, store.settings.pin.salt) === store.settings.pin.hash) { local.set('tries', { n: 0, until: 0 }); return enter(); }
    const n = g.n + 1; local.set('tries', n >= 5 ? { n: 0, until: Date.now() + LOCK_MS } : { n, until: 0 });
    warn(n >= 5 ? '다섯 번 달라서 30초 동안 쉬어 갈게요' : '비밀번호가 달라요.' + (WEB ? '' : ' 잊었다면 PC의 공부방 창에서 지울 수 있어요.'));
  }, back, WEB && btn('line', 'key', '비밀번호를 잊었어요', () => forgot(root, enter, back)));
}

const md = d => `${+d.slice(5, 7)}/${+d.slice(8)}`;
const mins = ms => ms > 0 && ms < 60000 ? '1분 미만' : `${Math.round(ms / 60000)}분`;

function chart(s, goal) {
  const max = Math.max(goal, ...s.perDay.map(p => p.ms / 60000)) * 1.15, n = s.perDay.length, note = h('p.muted.small', { 'aria-live': 'polite' }, `점선은 하루 목표 ${goal}분이에요. 막대를 누르면 그날 기록이 보여요.`);
  const show = p => () => { note.textContent = `${md(p.day)}  ${mins(p.ms)} · 문제 ${p.solved}개${p.solved ? ` · 정답률 ${Math.round(p.correct / p.solved * 100)}%` : ''}`; };
  return h('div', null, h('div.chart', { class: n > 10 ? 'many' : '' }, h('div.goalline', { style: `bottom:${goal / max * 100}%` }),
    s.perDay.map((p, i) => h('button.col', { type: 'button', 'aria-label': `${md(p.day)} ${mins(p.ms)}, 문제 ${p.solved}개`, onclick: show(p), onpointerenter: show(p), onfocus: show(p) }, h('i', { style: `height:${p.ms / 60000 / max * 100}%` }), h('span', null, n <= 10 || (n - 1 - i) % 5 === 0 ? md(p.day) : '')))), note);
}

const save = (name, type, text) => {
  if (WEB) { if (self.studyDownloads) self.studyDownloads.save({ filename: name, data: new Blob([text], { type }) }).catch(() => {}); else dialog('저장할 수 없어요', '이 화면에서는 파일을 저장할 수 없어요. 링크를 만든 계정으로 로그인해 열어 주세요.', [['확인', 1, 'navy']]); return; }
  const a = h('a', { href: URL.createObjectURL(new Blob([text], { type })), download: name }); document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 5000); };

function dashboard(root, subjects, back) {
  let range = 7, week = 0;
  const items = new Map(subjects.flatMap(s => s.units.flatMap(u => u.items)).map(i => [i.id, i])), head = i => i.type === 'sentence' ? [i.answer, i.question] : [i.question, i.answer];
  const stats = h('div.stats'), brief = h('section.card.brief'), settings = h('section.card.settings'), linked = h('p.muted.small');

  const drawStats = () => {
    const today = core.dayOf(), s = core.summary(store.events, core.addDays(today, 1 - range), today), top = s.topWrong.filter(w => items.has(w.item)).slice(0, 6);
    const tile = (a, b, c) => h('div.card.tile', null, h('span', null, a), h('b', null, b), h('small', null, c));
    stats.replaceChildren(
      h('div.tiles', null, tile('학습 시간', mins(s.ms), `${s.days}일 공부했어요`), tile('푼 문제', `${s.solved}개`, `맞힌 문제 ${s.correct}개`), tile('정답률', s.accuracy === null ? '-' : `${s.accuracy}%`, '처음 풀었을 때 기준'), tile('연속 학습', `${core.streak(store.events, today)}일`, `가장 길게 ${core.bestStreak(store.events)}일`)),
      h('section.card', null, h('h2', null, `하루 학습 시간 (최근 ${range}일)`), chart(s, store.settings.goalMinutes)),
      h('section.card', null, h('h2', null, '자주 틀리는 내용'), top.length ? h('ul.weak', null, top.map(w => { const [a, b] = head(items.get(w.item)); return h('li', null, h('b', null, a), h('span', null, b), h('em', null, `${w.solved}번 중 ${w.wrong}번`)); })) : h('p.muted', null, '이 기간에는 틀린 문제가 없어요.')));
  };

  const drawBrief = async (refresh = false) => {
    const from = core.addDays(core.weekStart(core.dayOf()), -7 * week), s = core.summary(store.events, from, core.addDays(from, 6)), words = s.topWrong.filter(w => items.has(w.item)).slice(0, 5), mine = week;
    const paint = (t, busy) => brief.replaceChildren(...[
      h('div.between', null, h('h2', null, '주간 학습 브리핑'), h('div.seg', { role: 'group', 'aria-label': '주 고르기' }, ['이번 주', '지난주'].map((n, k) => h('button', { type: 'button', 'aria-pressed': String(week === k), onclick: () => { week = k; drawBrief(); } }, n)))),
      h('p.numbers', null, `${md(from)}~${md(core.addDays(from, 6))} · ${s.days}일 · ${mins(s.ms)} · 문제 ${s.solved}개 · 정답률 ${s.accuracy === null ? '-' : s.accuracy + '%'}`),
      h('p', null, t.summary),
      words.length > 0 && h('div', null, h('h3', null, '가장 헷갈려한 내용'), h('p.words', null, words.map(w => h('b', null, head(items.get(w.item)).join(' · '))))),
      words.length > 0 && t.confused && h('p', null, t.confused), h('h3', null, '다음 주 집에서 해 볼 한 줄 팁'), h('p.tipline', null, t.tip),
      h('div.between', null, h('p.muted.small', { 'aria-live': 'polite' }, busy ? 'AI가 글을 다듬고 있어요. 기다리지 않아도 괜찮아요.' : t.source === 'basic' ? '기본 안내 글이에요.' : `AI가 쓴 글이에요. 숫자는 앱이 계산했어요.${t.stale ? ' 새 기록이 더 생겼어요.' : ''}`), t.stale && !busy && btn('line', 'retry', '새로 쓰기', () => drawBrief(true))),
    ].filter(Boolean));
    const basic = core.basicBriefing(s), key = `brief:${from}`, old = local.get(key);
    paint(old || basic, s.solved + s.cards > 0);
    if (!(s.solved + s.cards)) return;
    try { await sync(); const t = await post('/api/briefing', { week: from, refresh }, 65000); if (mine !== week) return; if (t.source !== 'basic') local.set(key, t); paint(t.source === 'basic' && old ? old : t, false); }
    catch { if (mine === week) paint(old || basic, false); }
  };

  const drawSettings = () => {
    const step = (name, key, min, max, by, unit) => h('div.setrow', null, h('span', null, name), h('div.stepper', null, h('button', { type: 'button', 'aria-label': `${name} 줄이기`, disabled: store.settings[key] <= min, onclick: () => set(key, -by) }, '−'), h('b', null, `${store.settings[key]}${unit}`), h('button', { type: 'button', 'aria-label': `${name} 늘리기`, disabled: store.settings[key] >= max, onclick: () => set(key, by) }, '+')));
    const set = (key, d) => { saveSettings({ [key]: store.settings[key] + d }); drawSettings(); drawStats(); };
    const level = s => h('div.setrow', null, h('span', null, `${s.name} 수준`, h('small', null, '바꿔도 기록과 복습할 문제는 그대로 남아요.')), h('div.seg', { role: 'group', 'aria-label': `${s.name} 수준` }, s.levels.map(l => h('button', { type: 'button', 'aria-pressed': String(core.levelOf(s, store.settings).id === l.id), onclick: () => { saveSettings({ levels: { ...store.settings.levels, [s.id]: l.id } }); drawSettings(); } }, l.name, h('small', null, l.desc)))));
    const file = h('input', { type: 'file', accept: '.json,application/json', class: 'hidden', onchange: async () => {
      try { const d = JSON.parse(await file.files[0].text()); if (d.app !== 'study-room' || !Array.isArray(d.events)) throw 0; const n = await importEvents(d.events); await sync(); drawStats(); drawBrief(); await dialog('불러왔어요', `새 기록 ${n}개를 더했어요. 이미 있던 기록은 그대로예요.`, [['확인', 1, 'navy']]); }
      catch { await dialog('불러오지 못했어요', '이 앱에서 만든 백업 파일인지 확인해 주세요.', [['확인', 1, 'navy']]); }
      file.value = '';
    } });
    const backup = () => save(`공부방-백업-${core.dayOf()}.json`, 'application/json', JSON.stringify({ app: 'study-room', version: 1, savedAt: new Date().toISOString(), events: store.events }));
    const cell = v => { v = String(v ?? ''); if (/^[=+\-@]/.test(v)) v = "'" + v; return `"${v.replace(/"/g, '""')}"`; };
    const R = { correct: '정답', wrong: '오답', known: '알아요', unsure: '헷갈려요', spoken: '따라 말함', practice: '다시 연습' };
    const csv = () => save(`공부방-기록-${core.dayOf()}.csv`, 'text/csv', '\uFEFF' + [['날짜', '과목', '문제', '정답', '결과', '걸린 시간(초)'], ...store.events.filter(core.isActivity).sort((a, b) => a.t - b.t).map(e => { const i = items.get(e.item); return [e.day, subjects.find(s => s.id === e.subject)?.name || e.subject, i?.question || e.item, i?.answer, R[e.result] || e.result, Math.round(e.ms / 1000)]; })].map(r => r.map(cell).join(',')).join('\r\n'));
    settings.replaceChildren(...[h('h2', null, '설정'), step('하루 학습 시간 목표', 'goalMinutes', 5, 60, 5, '분'), step('하루 카드 목표', 'wordGoal', 5, 30, 5, '장'),
      ...subjects.filter(s => s.ready && s.levels?.length > 1).map(level),
      !WEB && h('div.setrow', null, h('span', null, '마이크로 발음 듣기', h('small', null, '켜면 아이 목소리가 기기 회사(구글·애플)의 음성 인식으로 보내질 수 있어요. 앱은 목소리를 저장하지 않아요.')), h('button.switch', { type: 'button', role: 'switch', 'aria-checked': String(store.settings.mic), 'aria-label': '마이크로 발음 듣기', onclick: () => { saveSettings({ mic: !store.settings.mic }); drawSettings(); } }, h('i'))),
      h('h3', null, '내보내기와 백업'), h('div.row.wrap', null, btn('line', 'print', '백업 파일 만들기', backup), btn('line', 'print', '표(엑셀)로 저장', csv), btn('line', 'retry', '백업 불러오기', () => file.click()), btn('line', 'key', '비밀번호 바꾸기', () => newPin(root, '새 비밀번호 만들기', () => dashboard(root, subjects, back), () => dashboard(root, subjects, back))), file), linked].filter(Boolean));
    drawLinked();
  };
  const drawLinked = () => { if (WEB) { linked.textContent = pendingCount() ? '이 기기에 저장됨 · 인터넷에 연결되면 내 계정에도 저절로 저장돼요' : '이 기기와 내 계정에 모두 저장됐어요'; return; } linked.textContent = pendingCount() ? `이 기기에 저장됨 · PC로 보낼 기록 ${pendingCount()}개 (공부방 PC와 연결되면 저절로 보내요)` : store.lastSync ? 'PC와 이 기기에 모두 저장됐어요' : '이 기기에 저장됨'; };

  const seg = h('div.seg', { role: 'group', 'aria-label': '기간' }), drawSeg = () => seg.replaceChildren(...[7, 30].map(n => h('button', { type: 'button', 'aria-pressed': String(range === n), onclick: () => { range = n; drawSeg(); drawStats(); } }, `최근 ${n}일`)));
  drawSeg(); drawStats(); drawSettings(); drawBrief();
  root.replaceChildren(h('div.parentwrap', null, h('header', null, h('button.round', { type: 'button', 'aria-label': '아이 화면으로', onclick: back }, icon('back')), h('h1', null, '부모 모드'), seg), h('div.pcols', null, stats, h('div.pside', null, brief, settings))));
  scrollTo(0, 0); sync().then(c => { drawLinked(); if (c && linked.isConnected) { drawStats(); drawSettings(); } });
}
