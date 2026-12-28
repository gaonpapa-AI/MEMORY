/*
 * 전극제조 레시피 엔진 (공통)
 * recipes/*.js 가 window.RECIPES 에 등록한 레시피를 읽어
 * 입력 폼 → calc() → 단계별 배합표·작업순서·코팅 결과표를 그린다.
 */
{
  const RECIPES = window.RECIPES || [];
  const KEY = 'electrode-recipe-v1';
  const $ = s => document.querySelector(s);
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const num = (x, d = 3) => typeof x === 'number' && isFinite(x)
    ? x.toLocaleString('ko-KR', { minimumFractionDigits: d, maximumFractionDigits: d }) : '–';
  const pct = x => typeof x === 'number' && isFinite(x) ? `${+(x * 100).toFixed(2)}%` : '';
  const toNum = s => { const n = parseFloat(String(s).replace(/,/g, '')); return isFinite(n) ? n : null; };

  let state = { id: null, inputs: {}, logs: {} };
  let result = null;

  const store = {
    load() { try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch { return {}; } },
    save() { try { localStorage.setItem(KEY, JSON.stringify(state)); } catch { } }
  };

  const cur = () => RECIPES.find(r => r.id === state.id) || RECIPES[0];
  const raw = (r, i) => state.inputs[r.id]?.[i.id] ?? i.def;
  const logs = r => (state.logs[r.id] ||= {});

  function values(r) {
    const v = {};
    for (const i of r.inputs) {
      const x = raw(r, i);
      if (i.type === 'text') v[i.id] = String(x ?? '');
      else {
        const n = toNum(x);
        v[i.id] = n == null ? (i.optional ? null : 0) : i.type === 'pct' ? n / 100 : n;
      }
    }
    return v;
  }

  // ---------- 라이브러리
  function renderLib() {
    const q = $('#q').value.trim().toLowerCase();
    const r0 = cur();
    $('#chips').innerHTML = RECIPES
      .filter(r => !q || `${r.name} ${r.category} ${r.description}`.toLowerCase().includes(q))
      .map(r => `<button type="button" class="chip" data-id="${esc(r.id)}" aria-pressed="${r === r0}">${esc(r.name)}<small>${esc(r.category || '')}</small></button>`)
      .join('') || '<span>검색 결과가 없습니다.</span>';
    $('#rdesc').textContent = r0?.description || '';
  }

  // ---------- 입력 폼
  function renderInputs() {
    const r = cur();
    const groups = [...new Set(r.inputs.map(i => i.group))];
    $('#inputs').innerHTML = groups.map(g => `<fieldset><legend>${esc(g)}</legend>${r.inputs.filter(i => i.group === g).map(field).join('')}</fieldset>`).join('');

    function field(i) {
      const id = `in-${r.id}-${i.id}`;
      const unit = i.type === 'pct' ? '%' : i.unit || '';
      const box = i.type === 'text'
        ? `<input id="${id}" data-k="${esc(i.id)}" type="text" value="${esc(raw(r, i))}">`
        : `<span class="u"><input id="${id}" data-k="${esc(i.id)}" type="number" step="any" inputmode="decimal" value="${esc(raw(r, i))}"${i.optional ? ' placeholder="비움"' : ''}>${unit ? `<em>${esc(unit)}</em>` : ''}</span>`;
      return `<div class="f"><label for="${id}">${esc(i.label)}</label>${i.type === 'text' && unit ? `<span class="u">${box}<em>${esc(unit)}</em></span>` : box}${i.note ? `<small>${esc(i.note)}</small>` : ''}</div>`;
    }
  }

  // ---------- 결과
  function renderOut() {
    const r = cur();
    try { result = r.calc(values(r)); }
    catch (e) { result = null; $('#stages').textContent = `계산 오류: ${e.message}`; return; }
    const L = logs(r);

    $('#summary').innerHTML = result.summary.map(s =>
      `<div class="fig"><span>${esc(s.label)}</span><b>${num(s.value, s.digits ?? 3)}</b><i>${esc(s.unit || '')}</i></div>`).join('');
    $('#checks').innerHTML = (result.checks || []).map(c => `<li class="${c.ok ? '' : 'no'}">${esc(c.label)}</li>`).join('');

    $('#stages').innerHTML = result.stages.map((st, si) => `
      <section class="stage">
        <h3>${esc(st.name)}</h3>
        ${st.note ? `<p class="note">${esc(st.note)}</p>` : ''}
        ${st.materials ? matTable(st) : ''}
        <div class="scroll"><table class="stack">
          <thead><tr><th>원료 · 공정</th><th>계산식량(g)</th><th>실제투입량(g)</th><th>편차</th><th>RPM</th><th>온도</th><th>시각</th><th>특기 사항</th></tr></thead>
          <tbody>${st.steps.map((p, pi) => stepRow(p, `${si}-${pi}`)).join('')}</tbody>
        </table></div>
      </section>`).join('');

    renderCoating(r, L);

    function matTable(st) {
      return `<div class="scroll mat"><table class="stack">
        <thead><tr><th>원료명</th><th>TYPE</th><th>Purity</th><th>고형분(g)</th><th>투입량(g)</th></tr></thead>
        <tbody>${st.materials.map(m => `<tr><td><b>${esc(m.name)}</b></td><td>${esc(m.type || '')}</td><td class="n">${pct(m.purity)}</td><td class="n">${m.solid == null ? '' : num(m.solid)}</td><td class="n c">${num(m.amount)}</td></tr>`).join('')}</tbody>
        ${st.totals ? `<tfoot>${st.totals.map(t => `<tr><td colspan="4">${esc(t.label)}</td><td class="n c">${num(t.value)}</td></tr>`).join('')}</tfoot>` : ''}
      </table></div>`;
    }

    function stepRow(p, k) {
      const g = f => esc(L[`${k}-${f}`] ?? '');
      const inp = (f, cls, type = 'text') => `<input id="lg-${r.id}-${k}-${f}" data-log="${k}-${f}" class="${cls}" type="${type}"${type === 'number' ? ' step="any" inputmode="decimal"' : ''} value="${g(f)}" aria-label="${esc(p.name)} ${f}">`;
      const isNum = typeof p.amount === 'number';
      return `<tr data-row="${k}" data-calc="${isNum ? p.amount : ''}">
        <td><b>${esc(p.name)}</b></td>
        <td class="n c">${isNum ? num(p.amount, p.digits ?? 4) : esc(p.text ?? '')}</td>
        <td>${isNum ? inp('act', 'num', 'number') : ''}</td>
        <td class="dev">${isNum ? devText(p.amount, L[`${k}-act`]) : ''}</td>
        <td>${inp('rpm', 'sm')}</td><td>${inp('temp', 'sm')}</td><td>${inp('time', 'sm')}</td>
        <td>${p.note ? `${esc(p.note)} ` : ''}${inp('note', '')}</td>
      </tr>`;
    }
  }

  function devText(calc, act) {
    const a = toNum(act ?? '');
    if (a == null || !calc) return '';
    const d = (a - calc) / calc;
    return `${d >= 0 ? '+' : ''}${(d * 100).toFixed(2)}%`;
  }

  function renderCoating(r, L) {
    const c = result.coating;
    if (!c) { $('#coating').innerHTML = ''; return; }
    const rows = (L.coat ||= Array.from({ length: 4 }, () => ({})));
    $('#coating').innerHTML = `
      <section class="stage">
        <h3>전극 Coating</h3>
        <div class="cond">${c.conditions.map(([k, v]) => `<div><span>${esc(k)}</span>${esc(v || '–')}</div>`).join('')}</div>
        <p class="target">Target 전극 무게 <b>${num(c.target, 4)}</b> g</p>
        <div class="scroll"><table class="stack">
          <thead><tr><th>MEA 제조번호</th><th>촉매층+필름(g)</th><th>필름(g)</th><th>촉매층(g)</th><th>Target−실제(g)</th><th>Pt Loading(mg/cm²)</th><th>달성률</th><th>Remark</th></tr></thead>
          <tbody>${rows.map((x, i) => coatRow(x, i)).join('')}</tbody>
        </table></div>
        <button type="button" id="addcoat" class="ghost add">행 추가</button>
      </section>`;

    function coatRow(x, i) {
      const inp = (f, cls, type) => `<input id="ct-${r.id}-${i}-${f}" data-coat="${i}" data-f="${f}" class="${cls}" type="${type}"${type === 'number' ? ' step="any" inputmode="decimal"' : ''} value="${esc(x[f] ?? '')}" aria-label="코팅 ${i + 1} ${f}">`;
      return `<tr data-coatrow="${i}">
        <td>${inp('no', 'sm', 'text')}</td><td>${inp('tot', 'num', 'number')}</td><td>${inp('film', 'num', 'number')}</td>
        ${coatCells(x)}
        <td>${inp('remark', '', 'text')}</td></tr>`;
    }
  }

  function coatCells(x) {
    const c = result.coating;
    const t = toNum(x.tot ?? ''), f = toNum(x.film ?? '');
    if (t == null || f == null) return '<td class="n"></td><td class="n"></td><td class="n"></td><td class="n"></td>';
    const layer = t - f, ld = c.toLoading(layer), rate = ld / c.loading;
    const off = Math.abs(rate - 1) > 0.05 ? ' bad' : '';
    return `<td class="n c">${num(layer, 4)}</td><td class="n">${num(c.target - layer, 4)}</td><td class="n c">${num(ld, 3)}</td><td class="n dev${off}">${(rate * 100).toFixed(1)}%</td>`;
  }

  // ---------- 복사 (엑셀에 붙여넣기 가능한 탭 구분 표)
  function tsv() {
    const r = cur(), L = logs(r), out = [[r.name], []];
    out.push(...result.summary.map(s => [s.label, num(s.value, s.digits ?? 3), s.unit || '']), []);
    result.stages.forEach((st, si) => {
      out.push([st.name]);
      if (st.materials) {
        out.push(['원료명', 'TYPE', 'Purity', '고형분(g)', '투입량(g)']);
        st.materials.forEach(m => out.push([m.name, m.type || '', pct(m.purity), m.solid == null ? '' : num(m.solid), num(m.amount)]));
        (st.totals || []).forEach(t => out.push([t.label, '', '', '', num(t.value)]));
      }
      out.push(['원료 · 공정', '계산식량(g)', '실제투입량(g)', 'RPM', '온도', '시각', '특기 사항']);
      st.steps.forEach((p, pi) => {
        const g = f => L[`${si}-${pi}-${f}`] ?? '';
        out.push([p.name, typeof p.amount === 'number' ? num(p.amount, p.digits ?? 4) : p.text ?? '', g('act'), g('rpm'), g('temp'), g('time'), [p.note, g('note')].filter(Boolean).join(' ')]);
      });
      out.push([]);
    });
    if (result.coating) out.push(['Target 전극 무게(g)', num(result.coating.target, 4)]);
    return out.map(row => row.join('\t')).join('\n');
  }

  function say(t) { $('#msg').textContent = t; clearTimeout(say.t); say.t = setTimeout(() => ($('#msg').textContent = ''), 3000); }

  function pick(id) {
    if (!RECIPES.some(r => r.id === id)) return;
    state.id = id;
    store.save();
    if (location.hash.slice(1) !== id) history.replaceState(null, '', `#${id}`);
    renderLib(); renderInputs(); renderOut();
  }

  // ---------- 이벤트
  $('#q').addEventListener('input', renderLib);
  $('#chips').addEventListener('click', e => { const b = e.target.closest('.chip'); if (b) pick(b.dataset.id); });
  addEventListener('hashchange', () => pick(location.hash.slice(1)));

  $('#inputs').addEventListener('input', e => {
    const k = e.target.dataset.k; if (!k) return;
    const r = cur();
    (state.inputs[r.id] ||= {})[k] = e.target.value;
    store.save(); renderOut();
  });

  $('#reset').addEventListener('click', () => {
    delete state.inputs[cur().id]; store.save(); renderInputs(); renderOut(); say('기본값으로 되돌렸습니다.');
  });

  $('#clear').addEventListener('click', e => {
    const b = e.currentTarget;
    const disarm = () => { delete b.dataset.armed; b.textContent = '기록 지우기'; };
    if (b.dataset.armed) { delete state.logs[cur().id]; store.save(); renderOut(); say('기록을 지웠습니다.'); disarm(); return; }
    b.dataset.armed = 1; b.textContent = '한 번 더 누르면 삭제';
    setTimeout(disarm, 3000);
  });

  $('#copy').addEventListener('click', async () => {
    if (!result) return;
    try { await navigator.clipboard.writeText(tsv()); say('복사했습니다. 엑셀에 붙여넣기 하세요.'); }
    catch { say('복사가 막혀 있습니다.'); }
  });

  $('#out').addEventListener('input', e => {
    const t = e.target, r = cur(), L = logs(r);
    if (t.dataset.log) {
      L[t.dataset.log] = t.value; store.save();
      if (t.dataset.log.endsWith('-act')) {
        const tr = t.closest('tr');
        tr.querySelector('.dev').textContent = devText(+tr.dataset.calc, t.value);
      }
    } else if (t.dataset.coat) {
      const i = +t.dataset.coat;
      L.coat[i] = { ...L.coat[i], [t.dataset.f]: t.value }; store.save();
      const tr = t.closest('tr'), cells = [...tr.children];
      const tmp = document.createElement('tr'); tmp.innerHTML = coatCells(L.coat[i]);
      [...tmp.children].forEach((td, j) => cells[3 + j].replaceWith(td));
    }
  });

  $('#out').addEventListener('click', e => {
    if (e.target.id !== 'addcoat') return;
    const r = cur(); logs(r).coat.push({}); store.save(); renderOut();
  });

  // 모바일 표: 셀마다 머리글 이름을 붙인다
  const labeler = new MutationObserver(() => {
    for (const c of document.querySelectorAll('.stack td:not([data-l])')) {
      let i = 0, p = c; while ((p = p.previousElementSibling)) i += p.colSpan;
      c.dataset.l = c.closest('table').rows[0].cells[i]?.textContent || '';
    }
  });
  labeler.observe(document.body, { childList: true, subtree: true });

  // ---------- 시작
  function start(hot) {
    const saved = hot && hot.id ? hot : store.load();
    state = { id: null, inputs: {}, logs: {}, ...saved };
    if (!RECIPES.length) { $('#stages').textContent = '등록된 레시피가 없습니다.'; return; }
    const h = location.hash.slice(1);
    pick(RECIPES.some(r => r.id === h) ? h : (cur()?.id || RECIPES[0].id));
  }
  const hot = window.claude?.hot;
  hot?.snapshot?.(() => state);
  hot?.ready ? hot.ready(start) : start(hot?.data ?? null);
}
