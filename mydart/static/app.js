"use strict";
const $ = (id) => document.getElementById(id);
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => "&#" + c.charCodeAt(0) + ";");
const UP = "#d63a26", DOWN = "#1f5fbf", PRICE = "#a8651a", LINES = ["#111111", "#0f8a7e", "#7a5bb5"];
const METRICS = [["rev", "매출"], ["cogs", "매출원가"], ["sga", "판관비"], ["op", "영업이익"], ["pretax", "세전이익"], ["net", "순이익"],
  ["opm", "영업이익률"], ["npm", "순이익률"], ["cogsr", "원가율"], ["sgar", "판관비율"]];
const NAME = Object.fromEntries(METRICS), isPct = (k) => ["opm", "npm", "cogsr", "sgar"].includes(k);
const S = { list: [], code: null, data: null, key: null, picks: ["op"], price: true, brief: null, poll: 0, seq: 0, tried: {} };

/* ---------- 숫자 적는 법 ---------- */
const comma = (v, d = 0) => v.toLocaleString("ko-KR", { minimumFractionDigits: d, maximumFractionDigits: d });
function money(v) {
  if (v == null) return "—";
  const a = Math.abs(v), s = v < 0 ? "−" : "";
  if (Math.round(a / 1e8) >= 10000) return s + comma(a / 1e12, 1) + "조";
  return s + (a >= 1e8 || a === 0 ? comma(a / 1e8) : comma(a / 1e8, 1)) + "억";
}
const signed = (v) => (v > 0 ? "+" : "") + money(v);
const pct = (v, d = 1) => (v == null ? "—" : comma(v, d).replace("-", "−") + "%");
const show = (k, v) => (isPct(k) ? pct(v) : money(v));
const intText = (v) => (v == null ? "—" : comma(v).replace("-", "−"));
const qText = (key) => `${key.slice(0, 4)}년 ${key[5]}분기`;
const cls = (c) => (c.dir === "up" || c.dir === "down" ? c.dir : "");

async function api(path, opt) {
  const r = await fetch(path, opt);
  return r.json();
}

/* ---------- 회사 고르기 ---------- */
function drawList() {
  $("list").innerHTML = S.list.map((c) => `<button type="button" data-code="${esc(c.code)}" aria-current="${c.code === S.code}">${esc(c.name)}<small>${esc(c.code)}</small></button>`).join("");
}
async function openCompany(code) {
  const seq = ++S.seq;
  S.code = code; S.data = null; S.brief = null; clearTimeout(S.poll);
  try { localStorage.setItem("code", code); } catch { /* 저장이 막힌 브라우저 */ }
  drawList(); closePanel(); draw();
  $("msg").textContent = "불러오는 중이에요…";
  let had = false;
  try {
    const saved = await api(`/api/company/${code}?saved=1`);
    if (seq !== S.seq) return;
    if (saved.views) { had = true; accept(saved); $("msg").textContent = "DART에서 새 보고서를 확인하고 있어요…"; }
    else $("msg").textContent = "DART에서 실적을 받고 있어요. 처음에는 1분쯤 걸려요…";
    const now = await api(`/api/company/${code}`);
    if (seq !== S.seq) return;
    accept(now);
    $("msg").textContent = now.error || now.warn || "";
  } catch {
    if (seq === S.seq) $("msg").textContent = "앱과 연결이 끊겼어요. '나만의 DART'를 다시 더블클릭해 주세요." + (had ? " (저장된 실적을 보여드리고 있어요)" : "");
  }
}
function accept(d) {
  if (!d.views) { S.data = null; S.failed = d.error || d.warn; draw(); S.failed = ""; return; }
  const before = S.data, keys = Object.keys(d.views);
  const wasLast = !before || S.key === Object.keys(before.views).pop();
  S.data = d;
  if (wasLast && before || !keys.includes(S.key)) S.key = keys[keys.length - 1];
  draw(); loadBrief();
}

/* ---------- 기간 ---------- */
function drawPeriod() {
  const keys = S.data ? Object.keys(S.data.views) : [];
  const years = [...new Set(keys.map((k) => k.slice(0, 4)))].reverse();
  $("year").disabled = !keys.length;
  $("year").innerHTML = years.map((y) => `<option value="${y}" ${S.key?.startsWith(y) ? "selected" : ""}>${y}년</option>`).join("");
  const y = S.key?.slice(0, 4);
  $("qs").innerHTML = [1, 2, 3, 4].map((q) => {
    const k = `${y}Q${q}`, on = keys.includes(k);
    const later = keys.length && k > keys[keys.length - 1];
    return `<button type="button" data-key="${k}" ${on ? "" : `disabled title="${later ? "아직 실적이 없어요" : "최근 8개 분기까지만 볼 수 있어요"}"`} aria-pressed="${on && k === S.key}">Q${q}</button>`;
  }).join("");
  $("vs").textContent = S.data ? `비교: ${qText(S.data.views[S.key].base)}` : "";
}
function setKey(k) { S.key = k; S.brief = null; clearTimeout(S.poll); draw(); loadBrief(); }

/* ---------- 카드 ---------- */
function drawKpis(v) {
  const c = S.list.find((x) => x.code === S.code) || { name: "", code: "" };
  const day = v && (v.announced || v.report_date.replace(/(\d{4})(\d\d)(\d\d)/, "$1-$2-$3"));
  let h = `<div class="kpi name"><div class="t">${esc(c.code)}</div><div class="v">${esc(c.name)}</div><div class="b"><span>${v ? qText(S.key) + (day ? ` · ${day.replaceAll("-", ".")} ${v.announced ? "발표" : "보고서"}` : "") : "&nbsp;"}</span></div></div>`;
  for (const k of ["rev", "op", "net"]) {
    const x = v?.kpi[k];
    const sub = !x ? "&nbsp;" : k === "rev" ? `작년 ${money(x.base)}` : `${k === "op" ? "영업이익률" : "순이익률"} ${pct(x.margin)} <span title="작년 같은 분기">(작년 ${pct(x.margin0)})</span>`;
    h += `<div class="kpi"><div class="t">${NAME[k]}</div><div class="v">${x ? money(x.cur) : "—"}</div><div class="b"><span>${sub}</span>${x ? `<b class="${cls(x.chg)}">${esc(x.chg.text)}</b>` : ""}</div></div>`;
  }
  $("kpis").innerHTML = h;
}

/* ---------- 눈금 ---------- */
function ticks(lo, hi, n) {
  if (lo === hi) { lo -= Math.abs(lo) * 0.1 || 1; hi += Math.abs(hi) * 0.1 || 1; }
  const raw = (hi - lo) / n, mag = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((s) => s >= raw * 0.999);
  const out = [];
  for (let t = Math.floor(lo / step) * step; t < hi + step * 0.999; t += step) out.push(Math.abs(t) < step / 1e6 ? 0 : t);
  return out;
}
const tickMoney = (v) => (v === 0 ? "0" : Math.abs(v) >= 1e12 ? comma(v / 1e12, Number.isInteger(+(v / 1e12).toFixed(6)) ? 0 : +(v / 1e11).toFixed(6) % 1 ? 2 : 1).replace("-", "−") + "조" : comma(v / 1e8).replace("-", "−") + "억");

/* ---------- 분기 트렌드 ---------- */
const T = (iso) => Date.parse(iso + "T00:00:00Z");
const endOf = (y, q) => Date.UTC(y, q * 3, 0);
function drawTrend(v) {
  const box = $("chart"), d = S.data;
  $("picks").innerHTML = METRICS.map(([k, n]) => {
    const i = S.picks.indexOf(k), none = d && d.quarters.every((q) => q.m[k] == null);
    return `<button type="button" data-pick="${k}" aria-pressed="${i >= 0}" ${none || (i < 0 && S.picks.length >= 3) ? `disabled title="${none ? "이 회사는 따로 공시하지 않아요" : "세 개까지 고를 수 있어요"}"` : ""}><i style="${i >= 0 ? `background:${LINES[i]};border-color:${LINES[i]}` : ""}"></i>${n}</button>`;
  }).join("") + `<hr><button type="button" data-pick="price" aria-pressed="${S.price}"><i style="${S.price ? `background:${PRICE};border-color:${PRICE}` : ""}"></i>주가</button>`;
  if (!v) { box.innerHTML = ""; $("legend").innerHTML = ""; return; }
  const Q = d.quarters.map((q) => ({ ...q, t: endOf(q.year, q.q) })), cur = Q.find((q) => q.key === S.key), base = Q.find((q) => q.key === v.base);
  const W = box.clientWidth, H = box.clientHeight, L = 56, R = S.price && d.price.length ? 58 : 14, top = 20, bot = 24;
  const t0 = Q[0].t - 40 * 864e5;
  const t1 = Math.max(Q[11].t + 25 * 864e5, d.price.length ? T(d.price[d.price.length - 1][0]) + 7 * 864e5 : 0, ...Q.map((q) => (q.announced ? T(q.announced) + 10 * 864e5 : 0)));
  const X = (t) => L + ((t - t0) / (t1 - t0)) * (W - L - R), clampY = (y) => Math.max(top + 10, Math.min(H - bot - 4, y));
  const scale = (vals, n) => { const tk = ticks(Math.min(...vals), Math.max(...vals), n); const a = tk[0], b = tk[tk.length - 1]; return { tk, y: (x) => H - bot - ((x - a) / (b - a)) * (H - top - bot) }; };
  const won = S.picks.filter((k) => !isPct(k)), rate = S.picks.filter(isPct);
  const all = (ks) => ks.flatMap((k) => Q.map((q) => q.m[k])).filter((x) => x != null);
  const sWon = all(won).length ? scale(all(won), 4) : null, sRate = all(rate).length ? scale(all(rate), 4) : null;
  const left = sWon || sRate;
  let g = "";
  if (left) for (const t of left.tk) g += `<line x1="${L}" x2="${W - R}" y1="${left.y(t)}" y2="${left.y(t)}" stroke="${t === 0 ? "#b5b5b0" : "#ecece9"}"/><text x="${L - 7}" y="${left.y(t) + 4}" text-anchor="end" fill="#777" font-size="12">${sWon ? tickMoney(t) : comma(t, t % 1 ? 1 : 0).replace("-", "−") + "%"}</text>`;
  Q.forEach((q) => { if (q.announced) g += `<line x1="${X(T(q.announced))}" x2="${X(T(q.announced))}" y1="${top}" y2="${H - bot}" stroke="#bcbcb6" stroke-dasharray="3 3"/>`; });
  const gap = (X(Q[1].t) - X(Q[0].t));
  Q.forEach((q, i) => {
    const on = q === cur || q === base;
    if (gap < 40 && (11 - i) % 2 && !on || gap < 40 && !on && [Q[i - 1], Q[i + 1]].some((z) => z && (z === cur || z === base))) return;
    g += `<text x="${X(q.t)}" y="${H - 6}" text-anchor="middle" font-size="12" fill="${on ? "#111" : "#777"}" font-weight="${on ? 700 : 400}">${String(q.year).slice(2)}.${q.q}Q</text>`;
  });
  let pr = null;
  const P = S.price ? d.price.filter((p) => T(p[0]) >= t0 && T(p[0]) <= t1) : [];
  if (P.length > 1) {
    pr = scale(P.map((p) => p[1]), 4);
    for (const t of pr.tk) g += `<text x="${W - R + 7}" y="${pr.y(t) + 4}" fill="${PRICE}" font-size="12">${comma(t)}</text>`;
    g += `<text x="${W - R + 7}" y="11" fill="${PRICE}" font-size="11">주가(원)</text>`;
    g += `<path fill="none" stroke="${PRICE}" stroke-width="1.5" stroke-linejoin="round" d="${P.map((p, i) => `${i ? "L" : "M"}${X(T(p[0])).toFixed(1)} ${pr.y(p[1]).toFixed(1)}`).join("")}"/>`;
  }
  const used = [], tags = [];
  S.picks.forEach((k, i) => {
    const s = isPct(k) ? sRate : sWon; if (!s) return;
    let path = "", pen = false, dots = "";
    for (const q of Q) {
      const y = q.m[k]; if (y == null) { pen = false; continue; }
      path += `${pen ? "L" : "M"}${X(q.t).toFixed(1)} ${s.y(y).toFixed(1)}`; pen = true;
      const on = q === cur || q === base;
      dots += `<circle cx="${X(q.t)}" cy="${s.y(y)}" r="${on ? 4.5 : 2.5}" fill="${LINES[i]}" stroke="#fff" stroke-width="${on ? 2 : 1}"/>`;
    }
    g += `<path fill="none" stroke="${LINES[i]}" stroke-width="2" stroke-linejoin="round" d="${path}"/>${dots}`;
    for (const q of [base, cur]) {
      if (q.m[k] != null) used.push({ x: X(q.t), y: s.y(q.m[k]) + 4, w: 10 });
    }
    tags.push([k, s, LINES[i]]);
  });
  tags.forEach(([k, s, color]) => {
    for (const q of [base, cur]) {
      if (q.m[k] == null) continue;
      const at = Q.indexOf(q), side = [Q[at - 1], Q[at + 1]].filter((z) => z && z.m[k] != null).map((z) => s.y(z.m[k]) - s.y(q.m[k]));
      const dip = side.length && side.reduce((a, b) => a + b, 0) < 0;  // 골짜기면 숫자를 아래에 적어 선과 겹치지 않게
      const txt = show(k, q.m[k]), w = txt.length * 8.5;
      const slope = side.length === 2 && side[0] * side[1] < 0 ? Math.sign(side[0]) : 0;  // 오르내리는 중이면 선의 반대쪽으로 비켜 적는다
      const x = Math.max(L + w / 2, Math.min(W - R - w / 2, X(q.t) - slope * w * 0.5));
      const free = (y) => !used.some((u) => Math.abs(u.x - x) < (u.w + w) / 2 && Math.abs(u.y - y) < 15);
      const y0 = s.y(q.m[k]);
      const y = (dip ? [y0 + 20, y0 - 11, y0 + 36, y0 - 27] : [y0 - 11, y0 + 20, y0 - 27, y0 + 36]).concat(y0 - 43, y0 - 59).map(clampY).find(free) ?? clampY(y0 - 11);
      used.push({ x, y, w });
      g += `<text x="${x}" y="${y}" text-anchor="middle" font-size="13" font-weight="700" fill="${color}" stroke="#fff" stroke-width="4" paint-order="stroke">${txt}</text>`;
    }
  });
  g += `<line id="hair" y1="${top}" y2="${H - bot}" stroke="#777" visibility="hidden"/>`;
  box.innerHTML = `<svg width="${W}" height="${H}" role="img" aria-label="최근 12개 분기 ${esc(S.picks.map((k) => NAME[k]).join(", "))} 추이">${g}</svg>`;
  const lastP = P[P.length - 1];
  $("legend").innerHTML = S.picks.map((k, i) => `<span><i style="border-color:${LINES[i]}"></i>${NAME[k]}${sWon && isPct(k) ? " <small>(눈금 따로)</small>" : ""}<b>${show(k, cur.m[k])}</b></span>`).join("")
    + (lastP ? `<span title="${lastP[0]} 기준"><i style="border-color:${PRICE}"></i>주가<b>${comma(lastP[1])}원</b></span>` : "")
    + (Q.some((q) => q.announced) ? `<span><i style="border-top:1px dashed #888"></i>실적 발표일</span>` : "");
  box.onmousemove = (e) => {
    const x = e.clientX - box.getBoundingClientRect().left;
    if (x < L - 10 || x > W - R + 10) return box.onmouseleave();
    const q = Q.reduce((a, b) => (Math.abs(X(b.t) - x) < Math.abs(X(a.t) - x) ? b : a));
    const hair = $("hair"); hair.setAttribute("x1", X(q.t)); hair.setAttribute("x2", X(q.t)); hair.setAttribute("visibility", "visible");
    const near = P.length ? P.reduce((a, b) => (Math.abs(T(b[0]) - q.t) < Math.abs(T(a[0]) - q.t) ? b : a)) : null;
    tip(e, `<b>${qText(q.key)}</b>` + S.picks.map((k) => `<div><span>${NAME[k]}</span><b>${show(k, q.m[k])}</b></div>`).join("")
      + (near ? `<div><span>분기 말 주가</span><b>${comma(near[1])}원</b></div>` : "") + (q.announced ? `<div><span>실적 발표</span><b>${q.announced}</b></div>` : ""));
  };
  box.onmouseleave = () => { $("tip").hidden = true; $("hair")?.setAttribute("visibility", "hidden"); };
}
function tip(e, h) {
  const t = $("tip"); t.innerHTML = h; t.hidden = false;
  t.style.left = Math.min(e.clientX + 14, innerWidth - t.offsetWidth - 8) + "px";
  t.style.top = Math.max(8, Math.min(e.clientY + 14, innerHeight - t.offsetHeight - 8)) + "px";
}

/* ---------- 브리핑 ---------- */
async function loadBrief(post = false, again = false) {
  clearTimeout(S.poll);
  const code = S.code, key = S.key, url = `/api/briefing/${code}/${key}`;
  const same = () => code === S.code && key === S.key;
  try {
    let b = await api(url + (again ? "?again=1" : ""), post ? { method: "POST" } : {});
    if (!same()) return;
    const latest = key === Object.keys(S.data.views).pop();
    if (b.status === "none" && latest && !S.tried[code + key]) { S.tried[code + key] = 1; b = await api(url, { method: "POST" }); if (!same()) return; }
    S.brief = b; drawBrief();
    if (b.status === "running") S.poll = setTimeout(loadBrief, 2500);
  } catch { if (same()) { S.brief = { status: "error", message: "앱과 연결이 끊겼어요." }; drawBrief(); } }
}
function drawBrief() {
  const v = S.data?.views[S.key], b = S.brief || { status: "loading" };
  $("briefmeta").innerHTML = "";
  if (!v) { $("briefbody").innerHTML = ""; return; }
  const btn = (t, again) => `<button type="button" class="btn" data-brief="${again ? "again" : "start"}">${t}</button>`;
  let mid = "", next = "";
  if (b.status === "running") mid = `<div class="pend">${esc(b.step)}… 1~3분쯤 걸려요.</div>`;
  else if (b.status === "none") mid = `<div class="pend">이 분기에 이익이 왜 달라졌는지 뉴스에서 찾아볼까요? ${btn("이유 찾기")}</div>`;
  else if (b.status === "error") mid = `<div class="pend">${esc(b.error || b.message)} ${btn("다시 찾기", true)}</div>`;
  else if (b.error) mid = `<div class="pend">${esc(b.error)}</div>`;
  else if (b.status === "done") {
    mid = b.reasons.length ? `<ul class="reasons">` + b.reasons.map((r) => `<li><span class="${r.effect === "up" ? "up" : "down"}" role="img" aria-label="${r.effect === "up" ? "이익을 늘림" : "이익을 줄임"}">${r.effect === "up" ? "▲" : "▼"}</span><div>${esc(r.text)} ${link(r)}</div></li>`).join("") + "</ul>"
      : `<div class="pend">이유를 찾지 못했어요. ${esc(b.why)} ${btn("다시 찾기", true)}</div>`;
    next = `<div class="rowline"><b>다음에 볼 것</b><span>${esc(b.next.text)}${b.next.url ? " " + link(b.next) : ""}</span></div>`;
    if (b.reasons.length) $("briefmeta").textContent = `기사 ${b.opened}건 확인 · ${b.created.slice(0, 10).replaceAll("-", ".")} 작성`;
  }
  $("briefbody").innerHTML = `<p class="lead">${esc(v.summary)}</p>${mid}<div class="rowline"><b>직전 분기</b><span>${esc(v.qoq)}</span></div>${next}`;
}
const link = (r) => (/^https?:\/\//.test(r.url) ? `<a class="src" href="${esc(r.url)}" target="_blank" rel="noopener noreferrer" title="${esc(r.title)}">${esc(r.outlet)} ${esc(r.date.replaceAll("-", "."))}</a>` : "");

/* ---------- 손익계산서 ---------- */
function drawTable(v) {
  if (!v) { $("table").innerHTML = ""; return; }
  $("table").innerHTML = `<table><thead><tr><th>항목</th><th>당기 (${S.key.slice(2, 4)}.${v.q}Q)</th><th class="p">비중</th><th>전기 (${v.base.slice(2, 4)}.${v.q}Q)</th><th class="p">비중</th><th>증감</th><th>증감률</th></tr></thead><tbody>`
    + v.table.map((r) => `<tr class="${r.total ? "total" : ""}"><td>${esc(r.label)}</td><td>${intText(r.cur)}</td><td class="p">${pct(r.curp)}</td><td>${intText(r.base)}</td><td class="p">${pct(r.basep)}</td><td>${r.diff > 0 ? "+" : ""}${intText(r.diff)}</td><td class="${cls(r.chg)}">${esc(r.chg.text)}</td></tr>`).join("") + "</tbody></table>"
    + (v.notes.length ? `<div class="note" title="${esc(v.notes.join("\n"))}">${esc(v.notes.join(" "))}</div>` : "");
}

/* ---------- 폭포 차트 ---------- */
function drawFall(v) {
  const box = $("fall"), b = v?.bridge;
  $("calcbtn").disabled = !b;
  if (!b) { box.innerHTML = v ? `<p class="empty">매출이나 영업이익 숫자가 비어 있어 그릴 수 없어요.</p>` : ""; return; }
  const W = box.clientWidth, H = box.clientHeight, top = 26, bot = b.why ? 62 : 44, L = 4, R = 4;
  const bars = [{ n: "작년 영업이익", s: qText(v.base), a: 0, z: b.start, c: "#8b8b86", t: money(b.start) }];
  let at = b.start;
  for (const s of b.steps) {
    bars.push({ n: s.label, s: s.p1 == null ? "매출 " + v.kpi.rev.chg.text : `${pct(s.p0)} → ${pct(s.p1)}`, a: at, z: at + s.value, c: s.value >= 0 ? UP : DOWN, t: signed(s.value), step: 1 });
    at += s.value;
  }
  bars.push({ n: "이번 영업이익", s: qText(S.key), a: 0, z: b.end, c: "#111", t: money(b.end) });
  const vals = bars.flatMap((x) => [x.a, x.z]), lo = Math.min(0, ...vals), hi = Math.max(0, ...vals), pad = lo < 0 ? 18 : 0;
  const Y = (x) => H - bot - pad - ((x - lo) / (hi - lo || 1)) * (H - top - bot - pad);
  const slot = (W - L - R) / bars.length, bw = Math.min(96, slot * 0.62);
  let g = "";
  bars.forEach((x, i) => {
    const cx = L + slot * (i + 0.5), y = Math.min(Y(x.a), Y(x.z)), h = Math.max(1.5, Math.abs(Y(x.a) - Y(x.z)));
    const neg = x.z < x.a;
    g += `<rect x="${cx - bw / 2}" y="${y}" width="${bw}" height="${h}" fill="${x.c}"><title>${esc(x.n)} ${x.t}</title></rect>`;
    if (i < bars.length - 1) g += `<line x1="${cx + bw / 2}" x2="${cx + slot - bw / 2}" y1="${Y(x.z)}" y2="${Y(x.z)}" stroke="#999" stroke-dasharray="2 2"/>`;
    const below = neg && Y(x.z) + 17 < H - bot + 2;
    g += `<text x="${cx}" y="${below ? y + h + 16 : y - 7}" text-anchor="middle" font-size="${W < 420 ? 13 : 15}" font-weight="700" fill="${x.step ? x.c : "#111"}" stroke="#fff" stroke-width="3" paint-order="stroke">${x.t}</text>`;
    g += `<text x="${cx}" y="${H - bot + 19}" text-anchor="middle" font-size="${W < 420 ? 11 : 13}" font-weight="600" fill="#222">${esc(x.n)}</text>`;
    if (W >= 420) g += `<text x="${cx}" y="${H - bot + 36}" text-anchor="middle" font-size="12" fill="#777">${esc(x.s)}</text>`;
  });
  g += `<line x1="${L}" x2="${W - R}" y1="${Y(0)}" y2="${Y(0)}" stroke="#777"/>`;
  if (b.why) g += `<text x="${L}" y="${H - 4}" font-size="12" fill="#666">${esc(b.why)}</text>`;
  box.innerHTML = `<svg width="${W}" height="${H}" role="img" aria-label="영업이익이 ${signed(b.delta)} 달라진 이유">${g}</svg>`;
}
const p2 = (v) => pct(v, 2);
function openPanel() {
  const v = S.data?.views[S.key], b = v?.bridge; if (!b) return;
  const c = (x) => `<span class="${x > 0 ? "up" : x < 0 ? "down" : ""}">${signed(x)}</span>`;
  let h = `<p>${qText(S.key)} 영업이익이 1년 전보다 ${c(b.delta)} 달라졌어요. 이것을 막대 ${b.steps.length}개로 나눠요.</p>`;
  for (const s of b.steps) {
    if (s.key === "vol") h += `<section><h3>${s.label}${c(s.value)}</h3><p>매출이 달라진 만큼 × 작년 영업이익률</p><div class="f">(${money(b.rev1)} − ${money(b.rev0)}) × ${p2((b.start / b.rev0) * 100)}<br>= ${signed(b.rev1 - b.rev0)} × ${p2((b.start / b.rev0) * 100)} = <b>${signed(s.value)}</b></div></section>`;
    else {
      const n = { cogs: "매출원가", sga: "판관비", opex: "영업비용" }[s.key], down = s.p1 < s.p0;
      h += `<section><h3>${s.label}${c(s.value)}</h3><p>매출에서 ${n}가 차지하는 비율이 달라진 만큼 × 올해 매출</p>`.replace("영업비용가", "영업비용이")
        + `<div class="f">작년 ${money(s.c0)} ÷ ${money(b.rev0)} = ${p2(s.p0)}<br>올해 ${money(s.c1)} ÷ ${money(b.rev1)} = ${p2(s.p1)}<br>(${p2(s.p0)} − ${p2(s.p1)}) × ${money(b.rev1)} = <b>${signed(s.value)}</b></div><p>${s.label}이 ${down ? "내려가서 이익이 늘었어요" : "올라가서 이익이 줄었어요"}.</p></section>`;
    }
  }
  h += `<section><h3>모두 더하면${c(b.sum)}</h3><div class="f">${b.steps.map((s) => signed(s.value)).join(" ").replace(/ \+/g, " + ").replace(/ −/g, " − ")} = <b>${signed(b.sum)}</b><br>실제: ${money(b.end)} − ${b.start < 0 ? `(${money(b.start)})` : money(b.start)} = <b>${signed(b.delta)}</b></div><p>${b.ok ? "막대를 더한 값이 실제로 달라진 영업이익과 같아요." : "막대의 합이 실제와 맞지 않아요. 숫자를 확인해 주세요."} 화면의 숫자는 짧게 줄여 적어서, 직접 계산하면 끝자리가 조금 다를 수 있어요.</p>${b.why ? `<p>${esc(b.why)}</p>` : ""}</section><section><h3>숫자 출처</h3><p>DART 연결 손익계산서 · ${esc(v.source)}</p></section>`;
  $("panelbody").innerHTML = h; $("panel").hidden = $("shade").hidden = false; $("closebtn").focus();
}
function closePanel() { if ($("panel").hidden) return; $("panel").hidden = $("shade").hidden = true; $("calcbtn").focus(); }

/* ---------- 그리기와 누르기 ---------- */
function draw() {
  const v = S.data?.views[S.key];
  drawPeriod(); drawKpis(v); drawTrend(v); drawBrief(); drawTable(v); drawFall(v);
  if (!v && S.failed) $("briefbody").innerHTML = `<p class="empty">${esc(S.failed)}</p>`;
}
function charts() { const v = S.data?.views[S.key]; drawTrend(v); drawFall(v); }
$("list").onclick = (e) => { const b = e.target.closest("button"); if (b) openCompany(b.dataset.code); };
$("qs").onclick = (e) => { const b = e.target.closest("button"); if (b) setKey(b.dataset.key); };
$("year").onchange = (e) => {
  const ks = Object.keys(S.data.views).filter((k) => k.startsWith(e.target.value)), want = e.target.value + S.key.slice(4);
  setKey(ks.includes(want) ? want : ks[ks.length - 1]);
};
$("picks").onclick = (e) => {
  const k = e.target.closest("button")?.dataset.pick; if (!k) return;
  if (k === "price") S.price = !S.price;
  else if (!S.picks.includes(k)) S.picks.push(k);
  else if (S.picks.length > 1) S.picks = S.picks.filter((x) => x !== k);
  charts(); document.querySelector(`[data-pick="${k}"]`)?.focus();
};
$("briefbody").onclick = (e) => { const m = e.target.closest("[data-brief]")?.dataset.brief; if (m) { S.brief = { status: "running", step: "시작하고 있어요" }; drawBrief(); loadBrief(true, m === "again"); } };
$("calcbtn").onclick = openPanel; $("closebtn").onclick = $("shade").onclick = closePanel;
addEventListener("keydown", (e) => {
  if ($("panel").hidden) return;
  if (e.key === "Escape") closePanel();
  if (e.key === "Tab") { e.preventDefault(); $("closebtn").focus(); }
});
let rt; new ResizeObserver(() => { cancelAnimationFrame(rt); rt = requestAnimationFrame(charts); }).observe($("chart"));

/* 화면이 열려 있는 동안 앱에 알린다. 닫으면 앱도 잠시 뒤 꺼진다. */
let live; const hello = () => { live?.close(); live = new EventSource("/api/alive"); };
hello();
addEventListener("pagehide", () => { navigator.sendBeacon("/api/bye"); live.close(); });
addEventListener("pageshow", (e) => { if (e.persisted) hello(); });

(async () => {
  try { S.list = await api("/api/companies"); } catch { S.list = []; }
  if (!Array.isArray(S.list) || !S.list.length) { $("msg").textContent = S.list.error || "관심기업.txt에 회사를 한 곳 이상 적어 주세요."; S.list = []; return; }
  let last = null; try { last = localStorage.getItem("code"); } catch { /* 저장이 막힌 브라우저 */ }
  openCompany(S.list.some((c) => c.code === last) ? last : S.list[0].code);
})();
