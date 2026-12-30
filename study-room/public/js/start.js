// PC에 뜨는 안내 창: 태블릿 주소와 QR
import { h, btn, dialog } from './dom.js';
const box = document.getElementById('guide');
const postLocal = url => fetch(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}' });
const qr = svg => { const d = h('div.qr', { role: 'img', 'aria-label': '태블릿 접속용 QR코드' }); d.innerHTML = svg; return d; };

async function draw() {
  const i = await (await fetch('/api/info')).json(), [t, ...more] = i.tablets;
  box.replaceChildren(...[
    h('h1', null, h('img', { src: '/icons/icon-192.png', alt: '' }), '나만의 공부방이 켜졌어요'),
    t ? h('section.card.qrbox', null, qr(t.qr), h('div', null, h('p', null, '태블릿 카메라로 QR코드를 비추거나, 인터넷 앱 주소창에 아래 주소를 넣어 주세요.'), h('p.addr', null, t.url), h('p.muted', null, 'PC와 태블릿이 같은 와이파이에 있어야 해요. 처음 한 번 ‘Windows 보안’ 창이 뜨면 ‘개인 네트워크’를 고르고 [허용]을 눌러 주세요.'),
      more.length > 0 && h('details', null, h('summary', null, '이 주소로 안 열리나요?'), h('p', null, '아래 주소도 해 보세요.'), more.map(m => h('p', null, h('strong', null, m.url))))))
      : h('section.card', null, h('h2', null, '와이파이에 연결되어 있지 않아요'), h('p', null, 'PC를 와이파이나 랜선에 연결하면 여기에 태블릿용 주소가 나타나요.'), btn('line', 'retry', '다시 찾기', draw)),
    h('section.card', null, h('div.choicebtns', null, h('a.btn.navy', { href: '/' }, '이 PC에서 공부하기'),
      i.local && btn('line', 'key', '부모 비밀번호 지우기', async () => { if (await dialog('부모 비밀번호를 지울까요?', '태블릿에서 부모 모드를 누르면 새로 정할 수 있어요. 학습 기록은 그대로예요.', [['그만두기', false, 'line'], ['지우기', true, 'orange']])) { await postLocal('/api/pin-reset'); dialog('지웠어요', '태블릿이 PC와 연결되면 바로 적용돼요.', [['확인', 1, 'navy']]); } }),
      i.local && btn('line', 'close', '공부방 끄기', async () => { if (await dialog('공부방을 끌까요?', '설치한 태블릿 앱은 PC가 꺼져 있어도 공부할 수 있고, 기록은 다음에 연결되면 저절로 옮겨져요.', [['그만두기', false, 'line'], ['끄기', true, 'orange']])) { await postLocal('/api/quit'); box.replaceChildren(h('section.card', null, h('h1', null, '공부방을 껐어요'), h('p', null, '이 창은 닫아도 돼요. 다시 켜려면 ‘나만의 공부방’을 더블클릭하세요.'))); } })),
      h('p.muted.small', null, `이 창은 닫아도 공부방은 계속 켜져 있어요. 지금까지 쌓인 기록 ${i.records}개.`)),
    i.problems.length > 0 && h('section.card', null, h('h2', null, `학습 자료에서 고칠 곳이 ${i.problems.length}개 있어요`), h('p', null, '아래 문제는 앱에서 빼 두었어요.'), h('ul', null, i.problems.slice(0, 20).map(p => h('li', null, `${p.file} ${p.item || ''} — ${p.why}`)))),
  ].filter(Boolean));
}
draw().catch(() => box.append(h('p', null, '주소를 불러오지 못했어요. 새로 고침을 눌러 주세요.')));
