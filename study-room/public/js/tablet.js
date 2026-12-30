import { h, btn } from './dom.js';
const box = document.getElementById('guide'), ipad = /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
let secure = '';
const STEPS = {
  android: ['아래 단추로 이 PC의 인증서를 받아요. ‘받은 파일’에 study-room이 생겨요.', '설정 앱을 열고 돋보기에 ‘CA 인증서’를 검색해 눌러요. (갤럭시: 보안 및 개인정보 보호 → 기타 보안 설정 → 디바이스에 저장된 인증서 설치 → CA 인증서) 안내가 나오면 ‘무시하고 설치’를 누르고 study-room을 골라요.'],
  ios: ['Safari에서 아래 단추를 누르고 ‘허용’을 눌러요.', '설정 앱 맨 위 ‘프로필이 다운로드됨’ → 설치를 누르고, 이어서 설정 → 일반 → 정보 → 맨 아래 ‘인증서 신뢰 설정’에서 My Study Room을 켜요.'],
};
const HOME = { android: '열린 화면에서 크롬 오른쪽 위 점 세 개(⋮) → ‘홈 화면에 추가’ → ‘설치’를 눌러요.', ios: '열린 화면에서 Safari의 공유 단추(네모에서 위로 나가는 화살표) → ‘홈 화면에 추가’ → ‘추가’를 눌러요.' };

function draw(kind) {
  const result = h('p', { role: 'status' });
  const check = async () => {
    result.className = ''; result.textContent = '확인하고 있어요…';
    try { const r = await fetch(secure + '/api/ping', { signal: AbortSignal.timeout?.(6000) }); if (!r.ok) throw 0; result.className = 'ready'; result.textContent = '준비됐어요! 다음으로 넘어가요.'; open.classList.remove('hidden'); }
    catch { result.className = 'warn'; result.textContent = '아직 인증서가 켜지지 않았어요. 2번을 한 번 더 확인해 주세요.'; }
  };
  const open = h('a.btn.navy.hidden', { href: secure + '/' }, '설치할 화면 열기');
  box.replaceChildren(h('h1', null, h('img', { src: '/icons/icon-192.png', alt: '' }), '나만의 공부방'),
    h('section.card', null, h('h2', null, '설치 없이 바로 공부하기'), h('p', null, 'PC의 공부방이 켜져 있을 때 바로 쓸 수 있어요.'), h('a.btn.navy', { href: '/' }, '바로 공부하기')),
    h('section.card', null, h('div.between', null, h('h2', null, '앱으로 설치하기 (처음 한 번만)'), h('div.seg', { role: 'group', 'aria-label': '기기' }, [['android', '갤럭시 탭'], ['ios', '아이패드']].map(([k, n]) => h('button', { type: 'button', 'aria-pressed': String(k === kind), onclick: () => draw(k) }, n)))),
      h('p', null, '설치하면 PC나 인터넷이 꺼져 있어도 이미 받은 공부를 할 수 있어요. 부모님이 해 주세요.'),
      h('ol', null,
        h('li', null, h('div', null, h('p', null, STEPS[kind][0]), h('a.btn.line', { href: '/study-room.crt', download: kind === 'android' ? 'study-room.crt' : null }, '인증서 받기'))),
        h('li', null, h('p', null, STEPS[kind][1])),
        h('li', null, h('div', null, h('p', null, '잘 됐는지 확인해요.'), btn('line', 'check', '확인하기', check), result, open)),
        h('li', null, h('p', null, HOME[kind]))),
      h('details', null, h('summary', null, '인증서가 무엇인가요? 안전한가요?'), h('p', null, '태블릿은 믿을 수 있는 주소에서만 앱 설치를 허락해요. 이 인증서는 “우리 집 PC를 믿어요”라는 표시예요. 이 PC에서만 만들어졌고, 집 안 주소에만 쓸 수 있게 막아 두어 다른 웹사이트에는 쓸 수 없어요. 기기에서 ‘네트워크가 모니터링될 수 있다’는 안내가 나올 수 있는데, 직접 추가한 인증서가 있을 때 늘 나오는 말이에요. 필요 없어지면 설정에서 지우면 돼요.'))));
}
const info = await (await fetch('/api/info')).json();
secure = `https://${location.hostname}:${info.tlsPort}`;
draw(ipad ? 'ios' : 'android');
