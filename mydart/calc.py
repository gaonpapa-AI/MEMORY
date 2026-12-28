"""화면에 나오는 모든 계산. AI에게도 여기서 나온 값을 그대로 준다."""
from .dart import N_VIEW


def money(v):
    if v is None:
        return "—"
    a, s = abs(v), "−" if v < 0 else ""
    if round(a / 1e8) >= 10000:
        return f"{s}{a / 1e12:,.1f}조"
    if a >= 1e8 or a == 0:
        return f"{s}{a / 1e8:,.0f}억"
    return f"{s}{a / 1e8:.1f}억"


def change(cur, base):
    """1년 전(또는 직전 분기)과 비교한 결과. text는 짧은 표기, words는 문장용."""
    if cur is None or base is None:
        return {"dir": "none", "text": "—", "words": None, "pct": None}
    d = "up" if cur > base else "down" if cur < base else "flat"
    if base > 0 and cur >= 0:
        pct = (cur - base) / base * 100
        if cur > base * 3:
            return {"dir": d, "text": f"{cur / base:,.1f}배", "words": f"{cur / base:,.1f}배로 늘", "pct": pct}
        if abs(pct) < 0.05:
            return {"dir": "flat", "text": "0.0%", "words": "거의 그대로", "pct": pct}
        return {"dir": d, "text": f"{pct:+.1f}%".replace("-", "−"),
                "words": f"{abs(pct):.1f}% {'늘' if pct > 0 else '줄'}", "pct": pct}
    if base <= 0 < cur:
        t = "흑자전환"
    elif cur < 0 <= base:
        t = "적자전환"
    else:
        t = "적자축소" if d == "up" else "적자확대" if d == "down" else "그대로"
    words = {"흑자전환": "흑자로 돌아서", "적자전환": "적자로 돌아서", "적자축소": "적자가 줄", "적자확대": "적자가 커", "그대로": "거의 그대로"}[t]
    return {"dir": d, "text": t, "words": words, "pct": None}


PAST = {"늘": "늘었", "줄": "줄었", "돌아서": "돌아섰", "커": "커졌"}


def _end(words, tail):
    """'12.9% 늘' + '어요' → '12.9% 늘었어요'"""
    if words == "거의 그대로":
        return "거의 그대로" + {"고": "이고", "지만": "지만", "어요": "예요"}[tail]
    for k, v in PAST.items():
        if words.endswith(k):
            return words[:-len(k)] + v + tail
    return words


def _is_loss_phrase(c):
    return c["text"] in ("적자축소", "적자확대")


def summary(cur, base):
    r, o, n = (change(cur[k], base[k]) for k in ("rev", "op", "net"))
    out = ""
    if r["words"]:
        joint = "고" if r["dir"] == o["dir"] or not o["words"] or "flat" in (r["dir"], o["dir"]) else "지만"
        if o["words"]:
            more = ""
            if r["dir"] == o["dir"] and r["pct"] is not None and o["pct"] is not None and abs(o["pct"]) > abs(r["pct"]) * 1.2:
                more = "그보다 더 크게 "
            out = f"매출은 {_end(r['words'], joint)}, 영업이익은 {more}{_end(o['words'], '어요')}."
        else:
            out = f"매출은 {_end(r['words'], '어요')}."
    if n["words"]:
        same = o["dir"] == n["dir"]
        lead = "순이익도" if same else "하지만 순이익은" if "none" not in (o["dir"],) and n["dir"] != "flat" else "순이익은"
        out += f" {lead} {_end(n['words'], '어요')}."
    return out.strip() or "1년 전과 비교할 숫자가 비어 있어요."


def qoq(cur, prev):
    r, o = change(cur["rev"], prev["rev"]), change(cur["op"], prev["op"])
    if not r["words"] or not o["words"]:
        return "직전 분기 숫자가 비어 있어 비교하지 못했어요."
    joint = "고" if r["dir"] == o["dir"] or "flat" in (r["dir"], o["dir"]) else "지만"
    return f"직전 분기({prev['year']}년 {prev['q']}분기)보다 매출은 {_end(r['words'], joint)}, 영업이익은 {_end(o['words'], '어요')}."


def ratio(a, b):
    return None if a is None or not b else a / b * 100


def metrics(d):
    out = {k: d[k] for k in ("rev", "cogs", "sga", "op", "pretax", "net")}
    out.update(opm=ratio(d["op"], d["rev"]), npm=ratio(d["net"], d["rev"]),
               cogsr=ratio(d["cogs"], d["rev"]), sgar=ratio(d["sga"], d["rev"]))
    return out


def income_table(cur, base):
    """억원으로 반올림해도 위에서 아래로 더하고 뺀 값이 딱 맞게 만든다.
    합계 줄(매출·매출총이익·영업이익·세전이익·순이익)을 반올림하고, 사이 줄은 그 차이로 적는다."""
    e = lambda v: None if v is None else round(v / 1e8)

    def column(d):
        rev, op, pre, net = e(d["rev"]), e(d["op"]), e(d["pretax"]), e(d["net"])
        gp = e(d["rev"] - d["cogs"]) if d["cogs"] is not None else None
        sub = lambda a, b: a - b if a is not None and b is not None else None
        disc = e(d["disc"])
        return dict(rev=rev, cogs=sub(rev, gp), gp=gp, sga=sub(gp, op) if d["sga"] is not None else None,
                    opex=sub(rev, op) if d["opex"] is not None else None, op=op, other=sub(pre, op), pretax=pre,
                    tax=sub(pre + disc, net) if None not in (d["tax"], pre, disc, net) else None, disc=disc, net=net)

    a, b = column(cur), column(base)
    split = any(d["cogs"] is not None for d in (cur, base))
    names = [("rev", "매출", 1)]
    names += [("cogs", "− 매출원가", 0), ("gp", "매출총이익", 1), ("sga", "− 판관비", 0)] if split else [("opex", "− 영업비용", 0)]
    names += [("op", "영업이익", 1), ("other", "± 금융·기타·지분법손익", 0), ("pretax", "세전이익", 1), ("tax", "− 법인세", 0)]
    if a["disc"] or b["disc"]:
        names.append(("disc", "± 중단영업손익", 0))
    names.append(("net", "순이익", 1))
    rows = []
    for k, label, total in names:
        x, y = a[k], b[k]
        rows.append({"key": k, "label": label, "total": bool(total), "cur": x, "base": y,
                     "curp": ratio(x, a["rev"]), "basep": ratio(y, b["rev"]),
                     "diff": None if None in (x, y) else x - y, "chg": change(x, y)})
    return rows


def bridge(cur, base):
    """영업이익이 달라진 만큼을 판매 규모·원가율·판관비율(또는 영업비용률)로 나눈다."""
    if None in (cur["rev"], cur["op"], base["rev"], base["op"]) or not cur["rev"] or not base["rev"]:
        return None
    r1, r0, o1, o0 = cur["rev"], base["rev"], cur["op"], base["op"]
    split = all(d[k] is not None for d in (cur, base) for k in ("cogs", "sga"))
    steps = [{"key": "vol", "label": "판매 규모", "value": (r1 - r0) * o0 / r0}]
    for k, label in ([("cogs", "원가율"), ("sga", "판관비율")] if split else [("opex", "영업비용률")]):
        # 영업비용 = 매출 − 영업이익 (정의 그대로라서 늘 맞는다)
        c1, c0 = (cur[k], base[k]) if split else (r1 - o1, r0 - o0)
        steps.append({"key": k, "label": label, "value": -(c1 / r1 - c0 / r0) * r1,
                      "p1": c1 / r1 * 100, "p0": c0 / r0 * 100, "c1": c1, "c0": c0})
    total = sum(s["value"] for s in steps)
    why = "" if split else "매출원가와 판관비를 나눠 확인할 수 없어 영업비용률 하나로 합쳤어요."
    return {"start": o0, "end": o1, "rev1": r1, "rev0": r0, "steps": steps, "delta": o1 - o0, "sum": total,
            "ok": abs(total - (o1 - o0)) < 1e6, "split": split, "why": why}


def views(state):
    """최근 8개 분기 각각의 화면 값."""
    qs = state["quarters"]
    out = {}
    for i in range(max(4, len(qs) - N_VIEW), len(qs)):
        cur, base, prev = qs[i], qs[i - 4], qs[i - 1]
        notes = list(dict.fromkeys(cur["notes"] + [f"(작년) {n}" for n in base["notes"] if n not in cur["notes"]]))
        out[cur["key"]] = {
            "year": cur["year"], "q": cur["q"], "base": base["key"], "report_date": cur["report_date"], "announced": cur["announced"],
            "source": cur["source"], "notes": notes, "summary": summary(cur, base), "qoq": qoq(cur, prev),
            "kpi": {k: {"cur": cur[k], "base": base[k], "margin": ratio(cur[k], cur["rev"]),
                        "margin0": ratio(base[k], base["rev"]), "chg": change(cur[k], base[k])} for k in ("rev", "op", "net")},
            "table": income_table(cur, base), "bridge": bridge(cur, base)}
    return out
