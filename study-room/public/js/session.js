// 학습 화면. 과목 이름을 모른 채 '문제 형식'만 보고 움직이므로 새 과목에도 그대로 쓰인다.
import { h, icon, btn, dialog } from './dom.js';
import { plain, choicesFor, piecesOf, shuffle, basicTip, STEP_CAP_MS } from './core.js';
import { rich, picture, stepList, solution } from './math.js';
import { speak, stopSpeak, canSpeak, canListen, listen, heardWell } from './audio.js';
import { record, store, local, post } from './store.js';

const PRAISE = ['맞았어요!', '잘했어요!', '바로 그거예요!', '정답이에요!'];
const speakOf = item => item.type === 'word' ? item.question : item.answer;

export function listenButtons(text, lang, big = false) {
  if (!canSpeak(lang)) return h('p.muted.novoice', null, '이 기기에는 읽어 주는 목소리가 없어요. 글자를 보며 공부해요.');
  const play = slow => e => { const b = e.currentTarget; b.classList.add('on'); speak(text, lang, { slow, onend: () => b.classList.remove('on') }); };
  return h('div.listen', { class: big ? 'big' : '' }, btn('navy', 'sound', '듣기', play(false)), btn('line', 'slow', '느리게', play(true)));
}

/** 풀이과정을 한 단계씩 보여 주는 창 */
export const openSolution = item => { stopSpeak(); return dialog('풀이 과정', solution(item), [['알겠어요', true, 'line']]); };

/** 쉽게 다시 보기: 기본 설명을 바로 보여 주고, AI 설명이 오면 바꿔 끼운다. */
export function openTip(item, subject) {
  if (item.steps) return openSolution(item); // 계산은 검산해 둔 풀이를 그대로 쓴다
  const lang = subject.speechLang, box = h('div.tip'), note = h('p.muted.small', { 'aria-live': 'polite' });
  const draw = t => box.replaceChildren(...[
    h('div.tipword', null, h('b', null, item.type === 'word' ? item.question : item.answer), h('span', null, item.type === 'word' ? item.answer : item.question)),
    h('section', null, h('h3', null, icon('bulb'), '힌트'), h('p', null, t.hint)),
    t.sound && h('section', null, h('h3', null, icon('sound'), '소리'), h('p', null, t.sound)),
    t.example && h('section', null, h('h3', null, icon('cards'), '이렇게 써요'), h('p.ex', { lang }, t.example), t.exampleMeaning && h('p', null, t.exampleMeaning), item.type !== 'choice' && listenButtons(t.example, lang)),
  ].filter(Boolean));
  const key = `tip:${item.id}`, saved = local.get(key);
  draw(saved || basicTip(item));
  if (!saved) {
    note.textContent = '더 쉬운 설명을 찾아보고 있어요…';
    post('/api/explain', { subject: item.subject, item: item.id }, 65000)
      .then(t => { if (t.source !== 'basic') { local.set(key, t); if (box.isConnected) draw(t); } note.textContent = ''; }).catch(() => { note.textContent = ''; });
  }
  stopSpeak();
  return dialog('쉽게 다시 보기', h('div', null, box, note), [['알겠어요', true, 'navy']]);
}

export function runSession({ root, title, steps, subjects, onEnd }) {
  let i = 0, shown = 0, hiddenAt = 0, away = 0, answered = 0;
  const queue = [...steps], total = steps.length, done = [];
  const vis = () => { if (document.hidden) { hiddenAt = Date.now(); stopSpeak(); } else if (hiddenAt) { away += Date.now() - hiddenAt; hiddenAt = 0; } };
  document.addEventListener('visibilitychange', vis);
  const bar = h('div.fill'), count = h('span.count'), label = h('h1'), body = h('div.stage'), foot = h('div.foot', { 'aria-live': 'polite' });
  const close = async () => {
    stopSpeak();
    if (!answered || await dialog('여기서 쉴까요?', '지금까지 한 공부는 모두 저장됐어요.', [['계속할래요', false, 'navy'], ['쉴래요', true, 'line']])) finish(false);
  };
  root.replaceChildren(h('div.session', null,
    h('header', null, h('button.round', { type: 'button', 'aria-label': '그만하기', onclick: close }, icon('close')), label, h('div.bar', { role: 'progressbar', 'aria-label': '진행' }, bar), count), body, foot));

  function finish(complete) { stopSpeak(); document.removeEventListener('visibilitychange', vis); onEnd({ complete, done }); }
  const spent = () => Math.min(STEP_CAP_MS, Math.max(0, Date.now() - shown - away));
  async function save(step, result) {
    answered++;
    const e = { subject: step.item.subject, item: step.item.id, mode: step.mode, result: step.again && (result === 'correct' || result === 'wrong') ? 'practice' : result, ms: spent() };
    done.push(e); await record(e);
  }
  function next() {
    i++; if (i >= queue.length) return finish(true); show();
  }
  function show() {
    const step = queue[i], subject = subjects.find(s => s.id === step.item.subject), lang = subject.speechLang;
    stopSpeak(); shown = Date.now(); away = 0;
    label.textContent = step.again ? '한 번 더 해 봐요' : step.label || title;
    bar.style.width = `${Math.min(100, i / queue.length * 100)}%`; count.textContent = `${i + 1} / ${queue.length}`;
    foot.replaceChildren(); foot.className = 'foot';
    let locked = false;
    const grade = async (ok, step2, answerText) => {
      if (locked) return; locked = true;
      await save(step2, ok ? 'correct' : 'wrong');
      if (!ok && !step2.again) queue.push({ ...step2, again: true });
      foot.className = 'foot ' + (ok ? 'ok' : 'no');
      foot.replaceChildren(h('div.say', null, icon(ok ? 'check' : 'retry'), h('div', null, h('b', null, ok ? PRAISE[answered % PRAISE.length] : '괜찮아요, 다시 만나면 돼요'), !ok && h('span', null, '정답은 ', h('strong', null, rich(answerText))))),
        h('div.row', null, step2.item.steps ? btn(ok ? 'line' : 'orange', 'lesson', '풀이 보기', () => openSolution(step2.item)) : !ok && btn('line', 'bulb', '쉽게 다시 보기', () => openTip(step2.item, subject)), btn(ok ? 'green' : step2.item.steps ? 'line' : 'orange', 'next', '다음', next, { 'data-next': '' })));
      foot.querySelector('[data-next]').focus({ preventScroll: true });
    };
    body.className = 'stage ' + step.engine;
    body.replaceChildren(...ENGINES[step.engine]({ step, item: step.item, subject, lang, save, next, grade, foot, pool: subject.units.flatMap(u => u.items) }).filter(Boolean));
    body.scrollTop = 0;
  }
  show();
}

const ENGINES = {
  cards({ step, item, lang, save, next, foot }) {
    let once = false;
    const pick = r => async () => { if (once) return; once = true; await save(step, r); next(); };
    foot.replaceChildren(btn('line-orange big', 'retry', '헷갈려요', pick('unsure')), btn('navy big', 'check', '알아요', pick('known')));
    return [h('article.card.wordcard', null,
      h('div.word', { lang, class: item.question.length > 9 ? 'long' : '' }, item.question), item.sound && h('p.sound', null, `비슷한 소리: ${item.sound}`),
      h('p.mean', null, item.answer), h('p.easy', null, item.meaning), listenButtons(item.question, lang)),
    item.example && h('article.card.excard', null, h('h2', null, '이렇게 써요'), h('p.ex', { lang }, item.example.text), item.example.meaning && h('p.exko', null, item.example.meaning), listenButtons(item.example.text, lang))];
  },

  quiz({ step, item, lang, grade, pool, subject }) {
    const word = item.type === 'word', voice = canSpeak(lang), sound = step.listen && word && voice;
    // 소리를 못 내는 기기에서는 글자를 보고 뜻 고르기로 바꾼다
    const field = word && step.ask === 'word' && (sound || !step.listen) ? 'question' : 'answer';
    const right = item[field], shown = field === 'question' && !sound ? item.answer : item.question;
    const opts = choicesFor(item, pool, field);
    const list = h('div.choices', { class: opts.some(o => plain(o).length > 14) ? 'wide' : '' }, opts.map(o => h('button.choice', { type: 'button', value: o, lang: field === 'question' ? lang : null, onclick: e => {
      if (list.dataset.done) return; list.dataset.done = '1';
      for (const b of list.children) { b.disabled = true; if (b.value === right) b.classList.add('right'); }
      if (o !== right) e.currentTarget.classList.add('miss');
      if (reveal) reveal.classList.remove('hide'); grade(o === right, step, word ? `${item.question} = ${item.answer}` : right);
    } }, h('span', null, rich(o)))));
    const reveal = sound && h('p.reveal.hide', { lang }, item.question);
    let ask;
    if (sound) {
      const play = slow => () => speak(item.question, lang, { slow });
      ask = h('div.ask', null, h('p.q', null, field === 'question' ? '잘 듣고 알맞은 단어를 골라요' : '잘 듣고 알맞은 뜻을 골라요'),
        h('div.listen.center', null, h('button.speaker', { type: 'button', 'aria-label': '소리 듣기', onclick: play(false) }, icon('sound')), btn('line', 'slow', '느리게', play(true))), reveal);
      setTimeout(() => list.isConnected && !list.dataset.done && speak(item.question, lang), 350);
    } else ask = h('div.ask', null, h('p.q', null, word ? (field === 'question' ? `알맞은 ${subject.itemName}을(를) 골라요`.replace('을(를)', josa(subject.itemName)) : '알맞은 뜻을 골라요') : item.ask || '알맞은 답을 골라요'),
      word ? h('div.word', { lang: field === 'question' ? null : lang, class: shown.length > 9 ? 'long' : '' }, shown) : problem(item));
    return [ask, list];
  },

  // 풀이 배우기: 문제를 먼저 보고, 풀이를 한 단계씩 펼친다
  lesson({ step, item, save, next, foot }) {
    let once = false; const s = stepList(item), total = item.steps.length;
    const pick = r => async () => { if (once) return; once = true; await save(step, r); next(); };
    const start = h('p.muted.think', null, '먼저 어떻게 풀지 잠깐 생각해 봐요. 그다음 풀이를 한 단계씩 펼쳐요.'), key = h('p.key.hidden', null, icon('bulb'), h('span', null, rich(item.meaning)));
    const more = btn('navy big', 'lesson', '풀이 시작', () => {
      start.remove();
      if (s.more()) more.lastElementChild.textContent = `다음 단계 (${total - s.left}/${total})`;
      else { key.classList.remove('hidden'); foot.replaceChildren(btn('line-orange big', 'retry', '헷갈려요', pick('unsure')), btn('navy big', 'check', '알겠어요', pick('known'))); }
    });
    foot.replaceChildren(more);
    return [h('article.card.lq', null, item.title && h('h2', null, item.title), problem(item, true), item.ask && h('p', null, item.ask), key), h('article.card.ls', null, start, s.list)];
  },

  // 직접 답 쓰기: 숫자판으로 답을 쓴다
  write({ step, item, grade, foot }) {
    let v = '', fin = false; const { answer, unit = '' } = item.input, out = h('b.typed', { 'aria-live': 'polite' }), x = unit === 'x';
    const box = h('div.answerbox', null, x && 'x = ', out, !x && unit);
    const ok = btn('navy big', 'check', '다 썼어요', () => { fin = true; const good = Number(v) === Number(answer); box.classList.add(good ? 'right' : 'miss'); for (const b of pad.children) b.disabled = true; grade(good, step, item.answer); });
    const draw = () => { out.textContent = v.replace('-', '−') || '\u00a0'; ok.disabled = !/\d/.test(v); };
    const press = k => () => { if (fin) return; if (k === '←') v = v.slice(0, -1); else if (k === '−') v = v.startsWith('-') ? v.slice(1) : '-' + v; else if (v.replace('-', '').length < 7) v += k; draw(); };
    const pad = h('div.pad.numpad', null, ['1', '2', '3', '4', '5', '6', '7', '8', '9', item.grade > 6 ? '−' : '', '0', '←'].map(k => k ? h('button', { type: 'button', 'aria-label': { '←': '지우기', '−': '빼기 부호' }[k], onclick: press(k) }, k) : h('span')));
    draw(); foot.replaceChildren(ok);
    return [h('div.ask', null, h('p.q', null, '숫자를 눌러 답을 써요'), problem(item), box), pad];
  },

  build({ step, item, lang, grade, foot }) {
    if (step.blank && item.blank) return ENGINES.blank({ step, item, lang, grade, foot });
    const pieces = piecesOf(item); let order = shuffle(pieces.map((_, k) => k));
    if (order.every((k, n) => k === n)) order.reverse();
    const picked = []; let fin = false;
    const line = h('div.line', { lang, 'aria-label': '만든 문장' }), tray = h('div.tray', { lang });
    const ok = btn('navy big', 'check', '다 됐어요', () => {
      fin = true; const made = picked.map(k => pieces[k]).join(' '), good = made === pieces.join(' ');
      line.classList.add(good ? 'right' : 'miss'); for (const b of [...line.children, ...tray.children]) b.disabled = true;
      grade(good, step, pieces.join(' ')); if (good) speak(item.answer, lang);
    });
    const draw = () => {
      line.replaceChildren(...(picked.length ? picked.map(k => h('button.piece.in', { type: 'button', onclick: () => { if (!fin) { picked.splice(picked.indexOf(k), 1); draw(); } } }, pieces[k])) : [h('span.muted', { lang: 'ko' }, '아래 조각을 순서대로 톡톡 눌러요')]));
      tray.replaceChildren(...order.map(k => h('button.piece', { type: 'button', disabled: picked.includes(k), onclick: () => { if (!fin && !picked.includes(k)) { picked.push(k); draw(); } } }, pieces[k])));
      ok.disabled = picked.length !== pieces.length;
    };
    draw(); foot.replaceChildren(ok);
    return [h('div.ask', null, h('p.q', null, '이 뜻이 되도록 문장을 만들어요'), h('p.ko', null, item.question)), line, tray];
  },

  blank({ step, item, lang, grade, foot }) {
    const b = item.blank, at = item.answer.search(new RegExp(`(?<![A-Za-z])${b.answer.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![A-Za-z])`));
    const gap = h('span.gap', null, '\u00a0'), sentence = h('p.blankline', { lang }, item.answer.slice(0, at), gap, item.answer.slice(at + b.answer.length));
    const opts = shuffle([b.answer, ...b.wrong]);
    const list = h('div.choices', { lang }, opts.map(o => h('button.choice', { type: 'button', onclick: e => {
      if (list.dataset.done) return; list.dataset.done = '1'; gap.textContent = b.answer; gap.classList.add('full');
      for (const c of list.children) { c.disabled = true; if (c.textContent === b.answer) c.classList.add('right'); }
      if (o !== b.answer) e.currentTarget.classList.add('miss');
      grade(o === b.answer, step, item.answer); if (o === b.answer) speak(item.answer, lang);
    } }, o)));
    return [h('div.ask', null, h('p.q', null, '빈칸에 알맞은 말을 골라요'), h('p.ko', null, item.question), sentence), list];
  },

  speak({ step, item, lang, save, next, foot }) {
    const text = speakOf(item), ko = item.type === 'word' ? item.answer : item.question, out = h('p.heard', { 'aria-live': 'polite' }); let once = false;
    foot.replaceChildren(btn('navy big', 'check', '따라 말했어요', async () => { if (once) return; once = true; await save(step, 'spoken'); next(); }));
    const mic = store.settings.mic && canListen() && btn('line', 'speak', '내 목소리 들려주기', async () => {
      stopSpeak(); mic.disabled = true; out.textContent = '듣고 있어요. 지금 말해 보세요!';
      try { out.textContent = heardWell(text, await listen(lang)) ? '또박또박 잘 들렸어요!' : '좋아요! 느리게 듣고 한 번 더 해 볼까요?'; }
      catch (e) { out.textContent = e.message === 'not-allowed' ? '마이크를 쓸 수 없어요. 듣고 따라 말하기만 해도 충분해요.' : '소리가 작았나 봐요. 조금 더 크게 말해 볼까요?'; }
      mic.disabled = false;
    });
    return [h('article.card.wordcard', null, h('div.word', { lang, class: text.length > 20 ? 'xlong' : text.length > 9 ? 'long' : '' }, text), item.sound && h('p.sound', null, `비슷한 소리: ${item.sound}`), h('p.mean.soft', null, ko), listenButtons(text, lang)),
      h('article.card.how', null, h('ol', null, h('li', null, '눈으로 보며 한 번 들어요'), h('li', null, '느리게 듣고 천천히 따라 말해요'), h('li', null, '보통 빠르기로 크게 말해요')), mic, out)];
  },
};
const problem = (item, all) => { const n = Math.max(...plain(item.question.replace(/\n/g, '\n\n')).split(', , ').map(t => t.length)); return h('div.problem', null, h('div.word', { class: n > 24 ? 'text' : n > 12 ? 'xlong' : 'long' }, rich(item.question)), (all || item.picture?.before) && picture(item.picture)); };
const josa = w => ((w.charCodeAt(w.length - 1) - 0xac00) % 28 ? '을' : '를');
