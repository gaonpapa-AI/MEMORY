// 학습 자료 검사: node tools/check-data.js
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadContent } from '../server/content.js';
const c = loadContent(path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'data'));
for (const s of c.subjects) {
  const n = t => s.units.reduce((a, u) => a + u.items.filter(i => i.type === t).length, 0);
  console.log(`${s.name}: ${s.ready ? `단원 ${s.units.length}개, 낱말 ${n('word')}개, 문장 ${n('sentence')}개, 고르기 ${n('choice')}개, 풀이 배우기 ${n('lesson')}개` : '준비 중'}`);
}
if (c.blanks.length) console.log(`\n확신이 없어 비워 둔 곳 ${c.blanks.length}개:\n` + c.blanks.map(b => `  ${b.file}  ${b.word}  ${b.field}`).join('\n'));
if (c.problems.length) { console.log(`\n고쳐야 할 곳 ${c.problems.length}개(앱에서는 자동으로 빠집니다):\n` + c.problems.map(p => `  ${p.file} ${p.item || ''}: ${p.why}`).join('\n')); process.exitCode = 1; }
else console.log('\n문제 없음');
