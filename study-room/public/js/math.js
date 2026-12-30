// 수식·그림·풀이과정 그리기. 자료에 steps(풀이과정)나 picture(그림)가 있으면 어느 과목이든 쓸 수 있다.
import { h, icon, btn } from './dom.js';
import { plain } from './core.js';

/** 글 속의 {3/4}는 위아래로 쌓은 분수로, 줄바꿈은 새 줄로 바꾼다. */
export function rich(text) {
  const out = [];
  String(text).split(/(\{[^{}]*\/[^{}]*\}|\n)/).forEach(t => {
    if (t === '\n') return out.push(h('br'));
    if (!/^\{.*\/.*\}$/.test(t)) return t && out.push(t);
    const k = t.lastIndexOf('/');
    out.push(h('span.frac', { role: 'img', 'aria-label': plain(t) }, h('span', null, t.slice(1, k)), h('span', null, t.slice(k + 1, -1))));
  });
  return out;
}

const NAVY = '#244c7a', SOFT = '#dbe5f0', INK = '#26313d', ORANGE = '#d95d1e', GRAY = '#c9c5b9';
const T = (x, y, s, o = {}) => `<text x="${x}" y="${y}" font-size="${o.size || 17}" font-weight="650" fill="${o.fill || INK}" text-anchor="${o.at || 'middle'}">${s}</text>`;
const n2 = n => (n < 0 ? `−${-n}` : `${n}`);
const DRAW = {
  // 똑같이 나눈 막대
  bar({ rows, each }) {
    const w = 260, gap = 50;
    return [w + 60, rows.length * gap + 4, rows.map(([k, n], r) => { const y = r * gap + 6, c = w / n; return (n > 12
      ? `<rect x="2" y="${y}" width="${w}" height="36" rx="6" fill="#fff" stroke="${NAVY}" stroke-width="2"/><rect x="2" y="${y}" width="${c * k}" height="36" rx="6" fill="${NAVY}"/>`
      : Array.from({ length: n }, (_, i) => `<rect x="${2 + i * c}" y="${y}" width="${c}" height="36" fill="${i < k ? NAVY : '#fff'}" stroke="${i < k ? '#fff' : NAVY}" stroke-width="2"/>${each ? T(2 + i * c + c / 2, y + 24, each, { fill: i < k ? '#fff' : INK }) : ''}`).join('') + `<rect x="2" y="${y}" width="${w}" height="36" fill="none" stroke="${NAVY}" stroke-width="2"/>`) + T(w + 32, y + 15, k, { size: 16 }) + `<path d="M${w + 20} ${y + 19}h24" stroke="${INK}" stroke-width="2"/>` + T(w + 32, y + 35, n, { size: 16 }); }).join('')];
  },
  // 곱셈을 나누어 보는 넓이 그림
  split({ w: [a, b], h: k }) {
    const wa = 180, wb = 70, H = 74;
    return [300, 112, `<rect x="36" y="26" width="${wa}" height="${H}" fill="${SOFT}" stroke="${NAVY}" stroke-width="2"/><rect x="${36 + wa}" y="26" width="${wb}" height="${H}" fill="#fdeee5" stroke="${ORANGE}" stroke-width="2"/>` + T(36 + wa / 2, 18, a) + T(36 + wa + wb / 2, 18, b) + T(18, 68, k) + T(36 + wa / 2, 68, `${a} × ${k}`) + T(36 + wa + wb / 2, 68, `${b} × ${k}`)];
  },
  shape({ shape, w, h: k, lw = `${w}cm`, lh = `${k}cm` }) {
    const r = Math.min(200 / w, 110 / k), W = Math.max(80, w * r), H = Math.max(50, k * r), x = 60, y = 8, s = shape === 'para' ? 32 : 0;
    const d = { rect: `M${x} ${y}h${W}v${H}h${-W}z`, para: `M${x + s} ${y}h${W}l${-s} ${H}h${-W}z`, tri: `M${x + W * .35} ${y}L${x + W} ${y + H}H${x}z` }[shape], hx = shape === 'rect' ? 0 : shape === 'para' ? x + s : x + W * .35;
    return [x + W + s + 14, H + 34, `<path d="${d}" fill="${SOFT}" stroke="${NAVY}" stroke-width="2.500" stroke-linejoin="round"/>` + (hx ? `<path d="M${hx} ${y}V${y + H}" stroke="${ORANGE}" stroke-width="2" stroke-dasharray="5 4"/>` + T(hx + 6, y + H / 2 + 8, lh, { at: 'start', fill: '#a8430f' }) : T(x - 8, y + H / 2 + 5, lh, { at: 'end' })) + T(x + W / 2, y + H + 21, lw)];
  },
  tri3({ a, b }) {
    const ta = Math.tan(a * Math.PI / 180), tb = Math.tan(b * Math.PI / 180);
    let ax = 0, bx = 200, cx = a === 90 ? 0 : b === 90 ? 200 : 200 * tb / (ta + tb), cy = a === 90 ? 200 * tb : cx * ta;
    const lo = Math.min(ax, cx), hi = Math.max(bx, cx), k = Math.min(220 / (hi - lo), 110 / cy), X = v => 34 + (v - lo) * k, base = 32 + cy * k;
    const lab = (x, y, s, o) => { const gx = (X(ax) + X(bx) + X(cx)) / 3, gy = (base * 2 + base - cy * k) / 3, d = Math.hypot(gx - x, gy - y); return T(x - (gx - x) / d * 20, y - (gy - y) / d * 18 + 5, s, o); };
    return [(hi - lo) * k + 74, base + 28, `<path d="M${X(ax)} ${base}L${X(bx)} ${base}L${X(cx)} ${base - cy * k}z" fill="${SOFT}" stroke="${NAVY}" stroke-width="2.500" stroke-linejoin="round"/>` + lab(X(ax), base, `${a}°`) + lab(X(bx), base, `${b}°`) + lab(X(cx), base - cy * k, '?', { fill: '#a8430f', size: 18 })];
  },
  // 수직선에서 뛰기
  line({ from, to, jumps }) {
    const W = 340, X = v => 16 + (v - from) / (to - from) * (W - 32), y = 74, step = to - from > 16 ? 5 : to - from > 10 ? 2 : 1;
    let s = `<path d="M4 ${y}H${W - 4}" stroke="${INK}" stroke-width="2"/>`;
    for (let v = from; v <= to; v++) { const end = v === 0 || jumps.some(j => j.includes(v)), near = jumps.flat().some(q => q !== v && Math.abs(q - v) < step); s += `<path d="M${X(v)} ${y - 5}v10" stroke="${INK}" stroke-width="1.500"/>` + (end || (v % step === 0 && !near) ? T(X(v), y + 24, n2(v), { size: 14, fill: end ? NAVY : '#5c6773' }) : ''); }
    jumps.forEach(([a, b], i) => { if (a === b) return; const c = i ? ORANGE : NAVY, top = i ? 36 : 8; s += `<path d="M${X(a)} ${y - 8}V${top + 14}H${X(b)}V${y - 9}m-5-7l5 7 5-7" fill="none" stroke="${c}" stroke-width="2.500" stroke-linejoin="round"/>` + T(X(a) + (X(b) - X(a)) * (i ? .72 : .5), top + 9, (b - a > 0 ? '+' : '−') + Math.abs(b - a), { size: 14, fill: i ? '#a8430f' : NAVY }); });
    return [W, y + 30, s];
  },
  graph({ a, b, pts }) {
    const xs = [0, ...pts.map(p => p[0])], ys = [0, b, ...pts.map(p => p[1])], x0 = Math.min(...xs) - 2, x1 = Math.max(...xs) + 2, y0 = Math.min(...ys) - 2, y1 = Math.max(...ys) + 2, W = 250, H = 170;
    const X = v => (v - x0) / (x1 - x0) * W, Y = v => H - (v - y0) / (y1 - y0) * H, f = x => a * x + b;
    const cut = [(y0 - b) / a, (y1 - b) / a].sort((p, q) => p - q), l = Math.max(x0, cut[0]), r = Math.min(x1, cut[1]);
    let s = ''; for (let v = x0; v <= x1; v++) s += `<path d="M${X(v)} 0V${H}" stroke="#eceae2"/>`; for (let v = y0; v <= y1; v++) s += `<path d="M0 ${Y(v)}H${W}" stroke="#eceae2"/>`;
    s += `<path d="M0 ${Y(0)}H${W}M${X(0)} 0V${H}" stroke="${GRAY}" stroke-width="2"/><path d="M${X(l)} ${Y(f(l))}L${X(r)} ${Y(f(r))}" stroke="${NAVY}" stroke-width="3" stroke-linecap="round"/>` + T(W - 8, Y(0) - 6, 'x', { size: 14 }) + T(X(0) + 10, 13, 'y', { size: 14 });
    for (const [x, y] of pts) { const left = X(x) > W - 60; s += `<circle cx="${X(x)}" cy="${Y(y)}" r="6" fill="${ORANGE}" stroke="#fff" stroke-width="2"/>` + T(X(x) + (left ? -10 : 10), Y(y) + (a > 0 ? (left ? -8 : 18) : (left ? 18 : -8)), `(${n2(x)}, ${n2(y)})`, { size: 14, at: left ? 'end' : 'start', fill: '#a8430f' }); }
    return [W, H, s];
  },
};
export function picture(p) {
  if (!p || !DRAW[p.kind]) return null;
  const [w, H, s] = DRAW[p.kind](p), el = h('div.picture', { 'aria-hidden': 'true' });
  el.innerHTML = `<svg viewBox="0 0 ${Math.ceil(w)} ${Math.ceil(H)}" style="max-width:${Math.ceil(w * 1.15)}px">${s}</svg>`;
  return el;
}

/** 한 단계씩 펼쳐지는 풀이. more()는 한 단계를 더 보여 주고 남은 단계 수를 돌려준다. */
export function stepList(item) {
  const list = h('ol.steps', { 'aria-live': 'polite' }); let n = 0;
  const end = () => h('li.fin', null, h('b', null, '답 '), h('strong', null, rich(item.answer)));
  return { list, get left() { return item.steps.length - n; }, more() {
    const s = item.steps[n++]; list.querySelector('.now')?.classList.remove('now');
    list.append(h('li.now', null, h('div', null, h('p', null, rich(s.say)), s.show && h('p.show', null, rich(s.show)))));
    if (n === item.steps.length) list.append(end());
    list.lastElementChild.scrollIntoView?.({ block: 'nearest' });
    return item.steps.length - n;
  } };
}

/** 풀이 보기 창에 들어가는 내용 */
export function solution(item) {
  const s = stepList(item), key = h('p.key.hidden', null, icon('bulb'), h('span', null, rich(item.meaning)));
  const go = all => { do s.more(); while (all && s.left); if (!s.left) { row.remove(); key.classList.remove('hidden'); } };
  const row = h('div.row.wrap', null, btn('navy', 'next', '다음 단계', () => go(false)), btn('line', '', '한 번에 보기', () => go(true)));
  const box = h('div.sol', null, h('p.solq', null, rich(item.question)), picture(item.picture), s.list, row, key);
  go(false); return box;
}
