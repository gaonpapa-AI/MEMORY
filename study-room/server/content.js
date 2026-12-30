// data/<과목>/ 폴더를 읽어 공통 형식으로 정리한다. 폴더에 단원 파일만 넣으면 과목이 켜진다.
import fs from 'node:fs';
import path from 'node:path';

const SOON = [['english', '영어'], ['math', '수학'], ['korean', '국어']];
const SKIP = new Set(['records', 'cache']);
const TYPES = ['word', 'choice', 'sentence', 'lesson'];
const str = v => typeof v === 'string' && v.trim() !== '';
const readJson = f => JSON.parse(fs.readFileSync(f, 'utf8').replace(/^\uFEFF/, ''));

export function checkItem(it) {
  if (!it || typeof it !== 'object') return '문제 형식이 아니에요';
  if (!str(it.id)) return 'id(고유 이름)가 없어요';
  if (!TYPES.includes(it.type)) return `type은 ${TYPES.join(' / ')} 중 하나여야 해요`;
  if (!str(it.question)) return 'question(질문)이 비어 있어요';
  if (!str(it.answer)) return 'answer(정답)가 비어 있어요';
  if (!str(it.meaning)) return 'meaning(쉬운 해설)이 비어 있어요';
  if (it.tags !== undefined && !Array.isArray(it.tags)) return 'tags는 목록이어야 해요';
  if (it.example !== undefined && !str(it.example?.text)) return 'example(예문)에 text가 없어요';
  if (it.steps !== undefined && (!Array.isArray(it.steps) || !it.steps.length || !it.steps.every(s => str(s?.say) && (s.show === undefined || str(s.show))))) return 'steps(풀이과정)는 { "say": "설명", "show": "식" } 꼴의 목록이어야 해요';
  if (it.type === 'lesson' && !it.steps) return 'lesson(풀이 배우기)에는 steps(풀이과정)가 필요해요';
  if (it.input !== undefined && !/^-?\d+(\.\d+)?$/.test(it.input?.answer)) return 'input의 answer는 숫자로 써 주세요';
  if (it.type === 'choice' || it.type === 'lesson') {
    if (!Array.isArray(it.wrong) || !it.wrong.length || !it.wrong.every(str)) return 'wrong(틀린 보기)이 필요해요';
    if (new Set([it.answer, ...it.wrong]).size !== it.wrong.length + 1) return '보기가 서로 겹쳐요';
  }
  if (it.type === 'sentence') {
    const p = it.pieces || it.answer.split(/\s+/);
    if (!Array.isArray(p) || p.length < 3 || !p.every(str)) return '문장은 세 조각 이상이어야 해요';
    if (it.blank) {
      const b = it.blank;
      if (!str(b.answer) || !it.answer.includes(b.answer)) return 'blank의 정답이 문장 안에 없어요';
      if (!Array.isArray(b.wrong) || !b.wrong.length || !b.wrong.every(str) || b.wrong.includes(b.answer)) return 'blank의 틀린 보기를 확인해 주세요';
    }
  }
  return null;
}

export function loadContent(dataDir) {
  const problems = [], blanks = [], subjects = [], ids = new Set();
  const dirs = fs.readdirSync(dataDir, { withFileTypes: true })
    .filter(d => d.isDirectory() && !/^[._]/.test(d.name) && !SKIP.has(d.name)).map(d => d.name);
  for (const [id] of SOON) if (!dirs.includes(id)) dirs.push(id);
  for (const id of dirs) {
    const dir = path.join(dataDir, id), soon = SOON.findIndex(s => s[0] === id);
    let meta = {}, files = [];
    try { files = fs.readdirSync(dir).filter(f => f.endsWith('.json') && f !== 'subject.json').sort(); } catch { /* 폴더가 없으면 '준비 중' */ }
    try { if (fs.existsSync(path.join(dir, 'subject.json'))) meta = readJson(path.join(dir, 'subject.json')); }
    catch { problems.push({ file: `${id}/subject.json`, why: '파일을 읽을 수 없어요(쉼표나 따옴표를 확인해 주세요)' }); }
    const units = [], words = new Map();
    for (const f of files) {
      const file = `${id}/${f}`;
      let u;
      try { u = readJson(path.join(dir, f)); } catch { problems.push({ file, why: '파일을 읽을 수 없어요(쉼표나 따옴표를 확인해 주세요)' }); continue; }
      if (!Array.isArray(u?.items)) { problems.push({ file, why: 'items(문제 목록)가 없어요' }); continue; }
      const unit = { id: u.unit?.id || `${id}-${f.slice(0, -5)}`, order: u.unit?.order ?? units.length + 1, title: u.unit?.title || f.slice(0, -5), grade: u.grade ?? null, items: [] };
      for (const it of u.items) {
        let why = checkItem(it);
        if (!why && ids.has(it.id)) why = '같은 id가 이미 있어요';
        if (!why && it.type === 'word') {
          if (words.has(it.question) || words.has('=' + it.answer)) why = '낱말이나 뜻이 다른 문제와 겹쳐요';
          else { words.set(it.question, 1); words.set('=' + it.answer, 1); }
        }
        if (why) { problems.push({ file, item: it?.id || '(이름 없음)', why }); continue; }
        ids.add(it.id);
        if (it.type === 'word' && it.sound === '') blanks.push({ file, item: it.id, word: it.question, field: 'sound(비슷한 소리)' });
        unit.items.push({ tags: [], ...it, subject: id, grade: unit.grade, unitId: unit.id });
      }
      if (unit.items.length) units.push(unit);
    }
    units.sort((a, b) => a.order - b.order);
    subjects.push({
      id, name: meta.name || SOON[soon]?.[1] || id, order: meta.order ?? (soon < 0 ? 50 : soon + 1),
      speechLang: meta.speechLang || 'ko-KR', itemName: meta.itemName || '카드', dailyCards: meta.dailyCards > 0 ? meta.dailyCards : null,
      levels: Array.isArray(meta.levels) ? meta.levels.filter(l => str(l?.id) && str(l.name) && Array.isArray(l.grades) && units.some(u => l.grades.includes(u.grade))) : [], defaultLevel: meta.defaultLevel || null,
      modes: Array.isArray(meta.modes) && meta.modes.length ? meta.modes
        : [{ id: 'cards', name: '카드', desc: '보고 익혀요' }, { id: 'quiz', name: '문제 풀기', desc: '알맞은 답을 골라요' }, { id: 'build', name: '문장 만들기', desc: '순서대로 맞춰요' }],
      ready: units.length > 0, units,
    });
  }
  subjects.sort((a, b) => a.order - b.order);
  return { subjects, problems, blanks };
}

export const findItem = (content, subjectId, itemId) => {
  const subject = content.subjects.find(s => s.id === subjectId);
  for (const u of subject?.units || []) { const item = u.items.find(i => i.id === itemId); if (item) return { subject, item }; }
  return null;
};
