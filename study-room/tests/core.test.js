import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import * as c from '../public/js/core.js';
import { sha256 } from '../public/js/sha256.js';
import { loadContent } from '../server/content.js';
import { Records } from '../server/records.js';
import { checkText, AI } from '../server/ai.js';

let n = 0;
const ev = (day, item, result, ms = 6000) => ({ id: 'e' + ++n, t: n, day, subject: 'english', item, mode: 'quiz', result, ms });
const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'study-'));

test('틀린 문제는 1일, 3일, 7일 뒤에 나오고 세 번 맞히면 졸업한다', () => {
  const e = [ev('2026-01-01', 'a', 'wrong')], st = () => c.reviewStates(e).get('a');
  assert.equal(st().due, '2026-01-02');
  e.push(ev('2026-01-01', 'a', 'correct')); assert.equal(st().due, '2026-01-02', '같은 날 맞혀도 약속한 날은 그대로');
  e.push(ev('2026-01-02', 'a', 'correct')); assert.equal(st().due, '2026-01-05');
  e.push(ev('2026-01-05', 'a', 'correct')); assert.equal(st().due, '2026-01-12');
  assert.equal(c.reviewLists(e, '2026-01-11').due.length, 0); assert.equal(c.reviewLists(e, '2026-01-12').due.length, 1);
  e.push(ev('2026-01-12', 'a', 'correct')); assert.equal(st().active, false);
  e.push(ev('2026-01-20', 'a', 'wrong')); assert.equal(st().due, '2026-01-21');
});
test('많이 틀린 문제가 먼저 나온다', () => {
  const e = [ev('2026-01-01', 'a', 'wrong'), ev('2026-01-01', 'b', 'wrong'), ev('2026-01-01', 'b', 'wrong')];
  assert.deepEqual(c.reviewLists(e, '2026-01-02').due.map(x => x.item), ['b', 'a']);
});
test('정답률·시간·연속 학습일', () => {
  const e = [ev('2025-12-30', 'a', 'correct'), ev('2025-12-31', 'a', 'correct'), ev('2026-01-01', 'a', 'wrong', 9e6), ev('2026-01-01', 'b', 'correct'), ev('2026-01-01', 'b', 'practice')];
  const s = c.summary(e, '2026-01-01', '2026-01-01');
  assert.equal(s.accuracy, 50); assert.equal(s.solved, 2); assert.equal(s.ms, 90000 + 12000);
  assert.equal(c.streak(e, '2026-01-01'), 3); assert.equal(c.streak(e, '2026-01-02'), 3); assert.equal(c.streak(e, '2026-01-03'), 0);
  assert.equal(c.summary([], '2026-01-01', '2026-01-07').accuracy, null);
  assert.equal(c.weekStart('2026-01-04'), '2025-12-29');
});
test('별은 하루에 종류마다 하나', () => {
  const e = Array.from({ length: 10 }, (_, i) => ev('2026-01-01', 'w' + i, 'known')), st = c.DEFAULT_SETTINGS;
  assert.deepEqual(c.newStars(e, st, '2026-01-01'), ['cards']);
  e.push({ ...ev('2026-01-01', 'cards', 'star'), id: 'star-2026-01-01-cards' }); assert.deepEqual(c.newStars(e, st, '2026-01-01'), []);
});
test('영어 자료: 단어 320, 문장 128, 단원 16, 보기 겹침 없음', () => {
  const r = loadContent(new URL('../data', import.meta.url).pathname.replace(/^\/([A-Z]:)/, '$1')); assert.deepEqual(r.problems, []);
  const en = r.subjects.find(s => s.id === 'english'), items = en.units.flatMap(u => u.items);
  assert.equal(en.units.length, 16); assert.equal(items.filter(i => i.type === 'word').length, 320); assert.equal(items.filter(i => i.type === 'sentence').length, 128);
  assert.deepEqual(c.unitsOf(en, c.DEFAULT_SETTINGS).map(u => u.grade), [5, 5, 6, 6, 6]); assert.equal(c.unitsOf(en, { levels: { english: 'basic' } }).length, 5); assert.equal(c.unitsOf({ units: en.units }, {}).length, 16); assert.deepEqual(en.levels.map(l => c.unitsOf(en, { levels: { english: l.id } }).length), [5, 5, 2, 2, 2]); assert.deepEqual([4, 7, 9].map(c.gradeName), ['4학년', '중1', '중3']);
  for (const i of items.filter(x => x.type === 'word')) for (const f of ['question', 'answer']) for (let k = 0; k < 5; k++) {
    const o = c.choicesFor(i, items, f); assert.equal(new Set(o).size, 4); assert.ok(o.includes(i[f]));
    if (i.question === 'hair') assert.ok(!o.includes('head'));
  }
});
test('수학 자료: 모든 문제에 풀이가 있고, 풀이의 식과 답이 맞는다', () => {
  const m = loadContent(new URL('../data', import.meta.url).pathname.replace(/^\/([A-Z]:)/, '$1')).subjects.find(s => s.id === 'math'), items = m.units.flatMap(u => u.items);
  assert.equal(m.units.length, 16); assert.equal(items.filter(i => i.type === 'choice').length, 240); assert.equal(items.filter(i => i.type === 'lesson').length, 54); assert.equal(m.dailyCards, 3);
  assert.deepEqual(m.levels.map(l => c.unitsOf(m, { levels: { math: l.id } }).length), [5, 5, 2, 2, 2]);
  // 숫자만 있는 식은 이 검사에서 따로 다시 계산해 본다
  const val = t => { const e = t.replace(/ \((cm²|%)\)|°/g, '').replace(/%/g, '/100').replace(/,(?=\d{3})/g, '').replace(/(\d)\{(\d+)\/(\d+)\}/g, '($1+$2/$3)').replace(/\{([^{}]+)\/([^{}]+)\}/g, '(($1)/($2))').replace(/²/g, '**2').replace(/³/g, '**3').replace(/−/g, '-').replace(/×/g, '*').replace(/÷/g, '/'); return /^[\d\s.+*/()-]+$/.test(e) && /\d/.test(e) ? Function(`return ${e}`)() : null; };
  let n = 0;
  for (const i of items) {
    assert.ok(i.steps?.length >= 3, i.id); assert.ok(i.wrong.length >= 2 && !i.wrong.includes(i.answer), i.id);
    for (const t of [...i.steps.map(s => s.show || ''), i.question.endsWith('= ?') ? i.question.replace('?', i.answer) : '']) for (const one of t.split(/,\s{2}|→/)) {
      const v = one.split('=').map(val); if (v.length > 1 && v.every(x => x !== null)) { n++; for (const x of v) assert.ok(Math.abs(x - v[0]) < 1e-9, `${i.id}: ${t}`); }
    }
    if (i.question.endsWith('= ?')) for (const w of i.wrong) { const a = val(i.answer), b = val(w); if (a !== null && b !== null) assert.ok(Math.abs(a - b) > 1e-9, `${i.id} 보기 ${w}`); }
  }
  assert.ok(n > 500, `다시 계산한 식 ${n}개`);
  assert.equal(c.plain('1{3/5} + {−3 ± √5/2}'), '1 3/5 + (−3 ± √5)/2');
  const e = [1, 2, 3].map(k => ({ ...ev('2026-01-01', 'l' + k, 'known'), subject: 'math' })), st = c.DEFAULT_SETTINGS;
  assert.deepEqual(c.newStars(e, st, '2026-01-01', m), ['cards']); assert.deepEqual(c.newStars(e, st, '2026-01-01', { id: 'english' }), []);
});
test('파일만 넣으면 새 과목이 켜지고, 잘못된 문제는 빠진다', () => {
  const d = tmp(); fs.mkdirSync(d + '/math'); assert.equal(loadContent(d).subjects.find(s => s.id === 'math').ready, false);
  const t = JSON.parse(fs.readFileSync(new URL('../data/_template/math-unit-01.json', import.meta.url), 'utf8')); t.items.push({ id: 'x', type: 'choice', question: '1+1' });
  fs.writeFileSync(d + '/math/unit-01.json', '\uFEFF' + JSON.stringify(t)); fs.writeFileSync(d + '/math/unit-02.json', '{bad');
  const r = loadContent(d), m = r.subjects.find(s => s.id === 'math'); assert.ok(m.ready); assert.equal(m.units[0].items.length, 2); assert.equal(r.problems.length, 2);
});
test('기록은 다시 켜도 남고 겹쳐 쌓이지 않는다', () => {
  const d = tmp(), r = new Records(d), a = ev('2026-01-01', 'a', 'wrong'); assert.equal(r.add([a, a, { id: 'bad' }]), 1);
  fs.appendFileSync(d + '/events.jsonl', '{"broken'); const r2 = new Records(d); assert.equal(r2.events.length, 1); r2.add([ev('2026-01-01', 'b', 'wrong')]); assert.equal(new Records(d).events.length, 2);
  r2.saveSettings({ ...r2.settings, pin: { salt: 's', hash: 'h' }, updatedAt: 9e15 }); r2.resetPin(); assert.equal(new Records(d).settings.pin, null);
});
test('sha256', () => { for (const s of ['', 'abc', '가나다'.repeat(40)]) assert.equal(sha256(s), crypto.createHash('sha256').update(s).digest('hex')); });
test('AI 글 검사: 어려운 말, 꾸중, 숫자를 거른다', () => {
  const s = { speechLang: 'en-US' }, i = { type: 'word', question: 'apple' }, ok = { hint: '빨간 과일을 떠올려요.', sound: '입을 크게 벌려요.', example: 'I like this apple.', exampleMeaning: '나는 이 사과가 좋아요.' };
  assert.ok(checkText('explain', ok, i, s));
  for (const bad of [{ example: 'The apple is dead.' }, { example: 'I like it.' }, { hint: '왜 이것도 몰라요' }, { example: '사과 apple' }, { hint: 'x'.repeat(200) }, { sound: null }]) assert.equal(checkText('explain', { ...ok, ...bad }, i, s), null);
  assert.equal(checkText('briefing', { summary: '정답률이 90%예요.', confused: '', tip: '함께 읽어요.' }), null);
});
test('한 번 만든 설명은 저장해 두고 AI를 다시 부르지 않는다', async () => {
  const cacheDir = tmp(), s = { id: 'english', name: '영어', speechLang: 'en-US' }, i = { id: 'x', type: 'word', question: 'apple', answer: '사과', meaning: '과일이에요.' };
  let calls = 0; const make = () => { const a = new AI({ env: { AI_MODE: 'claude' }, cacheDir }); a.callClaude = async () => { calls++; return { hint: '과일이에요.', sound: '', example: 'I eat an apple.', exampleMeaning: '사과를 먹어요.' }; }; return a; };
  assert.equal((await make().explain(s, i)).source, 'ai'); assert.equal((await make().explain(s, i)).source, 'saved'); assert.equal(calls, 1);
  const bad = new AI({ env: { AI_MODE: 'claude', CLAUDE_COMMAND: 'no-such-command' }, cacheDir: tmp() }); assert.equal((await bad.explain(s, i)).source, 'basic');
});
