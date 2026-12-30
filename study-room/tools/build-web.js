// 웹 링크 버전 만들기: node tools/build-web.js  → dist-web 폴더
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadContent } from '../server/content.js';
const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..'), OUT = path.join(ROOT, 'dist-web'), at = f => path.join(ROOT, f);
fs.rmSync(OUT, { recursive: true, force: true });
const edit = (from, to, pairs = []) => {
  let s = fs.readFileSync(at(from), 'utf8');
  for (const [a, b] of pairs) { if (a instanceof RegExp ? !a.test(s) : !s.includes(a)) throw new Error(`${from}: 바꿀 곳을 찾지 못했어요: ${a}`); s = a instanceof RegExp ? s.replace(a, b) : s.replaceAll(a, b); }
  fs.mkdirSync(path.dirname(path.join(OUT, to)), { recursive: true }); fs.writeFileSync(path.join(OUT, to), s);
};
edit('public/index.html', 'index.html', [
  ['<link rel="manifest" href="/manifest.json">\n', ''], ['"/', '"'],
  ['<title>나만의 공부방</title>', '<title>나만의 공부방</title>\n<meta name="claude:search" content="초등학교 3학년부터 중학교 3학년까지를 위한 영어·수학 학습 앱. 단어 카드, 듣기 퀴즈, 문장 만들기, 따라 말하기로 매일 공부하고, 수학은 풀이과정을 한 단계씩 펼쳐 보며 익힌다. 틀린 문제는 1일, 3일, 7일 뒤 다시 나온다. 초등학교와 중학교 수준을 드롭다운에서 고를 수 있다. 별과 뱃지, PIN으로 잠그는 부모 모드가 있다. 미색 바탕에 남색 단추. Kids English and math flashcards, quiz and spaced repetition.">'],
  ['<script type="module" src="js/app.js">', '<script type="module" src="js/web.js"></script>\n<script type="module" src="js/app.js">'],
]);
edit('public/css/app.css', 'css/app.css', [['url(/fonts/', 'url(../fonts/']]);
edit('public/js/app.js', 'js/app.js', [["'/icons/", "'icons/"], [/  if \('serviceWorker' in navigator[\s\S]*?\n  \}\n/, '']]);
for (const f of ['core', 'store', 'audio', 'dom', 'math', 'session', 'sha256', 'parent']) edit(`public/js/${f}.js`, `js/${f}.js`);
edit('web/web.js', 'js/web.js');
const { subjects, problems } = loadContent(at('data'));
if (problems.length) throw new Error('학습 자료에 고칠 곳이 있어요. npm run check로 확인해 주세요.');
fs.writeFileSync(path.join(OUT, 'content.json'), JSON.stringify({ subjects }, null, 1));
for (const f of ['icons/icon-192.png', 'icons/apple-touch-icon.png', 'fonts/PretendardVariable.woff2', 'fonts/LICENSE.txt']) { fs.mkdirSync(path.dirname(path.join(OUT, f)), { recursive: true }); fs.copyFileSync(at('public/' + f), path.join(OUT, f)); }
console.log('dist-web 폴더에 만들었어요');
