export function h(tag, props, ...kids) {
  const [name, ...cls] = tag.split('.'), el = document.createElement(name || 'div');
  if (cls.length) el.className = cls.join(' ');
  for (const [k, v] of Object.entries(props || {})) {
    if (v === null || v === undefined || v === false) continue;
    if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k === 'class') el.className += ' ' + v;
    else if (k === 'style') el.style.cssText = v;
    else if (k in el && typeof v !== 'string' && k !== 'list') el[k] = v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  for (const c of kids.flat(3)) if (c !== null && c !== undefined && c !== false) el.append(c);
  return el;
}
const P = {
  home: '<path d="M4 11.5 12 5l8 6.5V19a1 1 0 0 1-1 1h-4.5v-5h-5v5H5a1 1 0 0 1-1-1z"/>',
  box: '<path d="M5 8.5h14V19a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1zM4 5h16v3.5H4zM10 12.5h4"/>',
  star: '<path d="m12 4 2.4 5 5.5.7-4 3.8 1 5.4L12 16.200l-4.900 2.700 1-5.400-4-3.800 5.500-.7z"/>',
  lock: '<rect x="6" y="11" width="12" height="9" rx="2"/><path d="M8.500 11V8.500a3.500 3.500 0 0 1 7 0V11"/>',
  sound: '<path d="M5 9.500v5h3l4 3.500V6L8 9.500zM15.500 9.200a4 4 0 0 1 0 5.600M18 6.800a7.500 7.500 0 0 1 0 10.400"/>',
  slow: '<path d="M4 16.500h14.500a2 2 0 0 0 1.500-3.300M4 16.500c0-5 2.700-8.500 6.500-8.500s6 3.200 6 6.500M16.500 14.500V9.500M7 16.500V19M14.500 16.500V19"/>',
  close: '<path d="m6 6 12 12M18 6 6 18"/>', check: '<path d="m5 12.500 4.500 4.500L19 7.500"/>', next: '<path d="M5 12h13M13 7l5 5-5 5"/>', back: '<path d="M19 12H6M11 7l-5 5 5 5"/>',
  cards: '<rect x="4" y="7" width="12" height="13" rx="2"/><path d="M8 7V5.500A1.500 1.500 0 0 1 9.500 4H18a2 2 0 0 1 2 2v9.500a1.500 1.500 0 0 1-1.500 1.500H16"/>',
  quiz: '<path d="M5 14v-2a7 7 0 0 1 14 0v2"/><rect x="3.500" y="13.500" width="4" height="6" rx="1.500"/><rect x="16.500" y="13.500" width="4" height="6" rx="1.500"/>',
  lesson: '<path d="M4 19.500h4.500v-4.500H13v-4.500h4.500V6H20.500M8 9.500 11.500 6M8.500 5.500H12V9"/>',
  pencil: '<path d="m5 19 1-4L16 5l3 3L9 18zM14 7l3 3M12.500 19.500H19.500"/>', write: '<rect x="5" y="3.500" width="14" height="17" rx="2.500"/><path d="M8.500 7.500h7M9 12h.01M12 12h.01M15 12h.01M9 16h.01M12 16h.01M15 16h.01"/>',
  build: '<rect x="3.500" y="5" width="7" height="5.500" rx="1.500"/><rect x="13.500" y="5" width="7" height="5.500" rx="1.500"/><rect x="3.500" y="14" width="11" height="5.500" rx="1.500"/>',
  speak: '<rect x="9.500" y="3.500" width="5" height="10" rx="2.500"/><path d="M6 11.500a6 6 0 0 0 12 0M12 17.500V20.500"/>',
  bulb: '<path d="M9.500 17.500h5M10 20.500h4M8.800 14.500a5.500 5.500 0 1 1 6.400 0c-.5.400-.7 1-.7 1.500h-5c0-.5-.2-1.100-.7-1.500z"/>',
  retry: '<path d="M5 12a7 7 0 1 0 2.200-5M5 4.500V8.500h4"/>', flame: '<path d="M12 3.500c.5 3.500 5.500 5 5.500 10a5.500 5.500 0 0 1-11 0c0-2 1-3.200 2-4.200.3 1.500 1 2.200 1.700 2.400C10 9 10.500 6 12 3.500z"/>',
  print: '<path d="M12 4v11M7.500 10.500 12 15l4.500-4.500M5 19.500h14"/>', key: '<path d="M8 12h.01M12 12h.01M16 12h.01"/><rect x="3.500" y="7" width="17" height="10" rx="2.500"/>',
};
export function icon(name, cls = '') {
  const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  s.setAttribute('viewBox', '0 0 24 24'); s.setAttribute('class', 'i ' + cls); s.setAttribute('aria-hidden', 'true'); s.innerHTML = P[name] || '';
  return s;
}
export const btn = (cls, ic, label, onclick, props = {}) => h('button.btn', { type: 'button', class: cls, onclick, ...props }, ic && icon(ic), h('span', null, label));

/** 물어보는 작은 창 */
export function dialog(title, body, buttons) {
  return new Promise(ok => {
    const before = document.activeElement;
    const done = v => { wrap.remove(); removeEventListener('keydown', esc); before?.focus?.(); ok(v); };
    const esc = e => { if (e.key === 'Escape') done(null); };
    const box = h('div.dialog', { role: 'dialog', 'aria-modal': 'true', 'aria-label': title }, h('h2', null, title), typeof body === 'string' ? h('p', null, body) : body,
      h('div.row', null, buttons.map(([label, v, cls]) => h('button.btn', { type: 'button', class: cls || '', onclick: () => done(v) }, label))));
    const wrap = h('div.veil', null, box);
    document.body.append(wrap); addEventListener('keydown', esc); box.querySelector('button').focus();
  });
}

/** 수준 고르기 드롭다운. 초등학교·중학교처럼 group이 같은 것끼리 묶어 보여 준다. */
export function levelPicker(subject, current, onpick) {
  const groups = new Map();
  for (const l of subject.levels) groups.set(l.group || '', [...(groups.get(l.group || '') || []), l]);
  const el = h('select.level', { 'aria-label': `${subject.name} 수준`, onchange: () => onpick(el.value) },
    [...groups].flatMap(([g, list]) => { const o = list.map(l => h('option', { value: l.id }, l.name)); return g ? [h('optgroup', { label: g }, o)] : o; }));
  el.value = current;
  return el;
}
