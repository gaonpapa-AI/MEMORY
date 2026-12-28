"""DART에서 연결 손익계산서를 받아 '그 분기 석 달치' 숫자로 정리한다."""
import csv
import datetime as dt
import io
import json
import os
import re
import urllib.parse
import xml.etree.ElementTree as ET
import zipfile

from .common import DATA, ROOT, UserError, fetch, log, read_json, safe_name, write_bytes, write_json

API = os.environ.get("MYDART_API", "https://opendart.fss.or.kr/api")
REPORT = {1: "11013", 2: "11012", 3: "11014", 4: "11011"}
REPORT_NAME = {1: "1분기보고서", 2: "반기보고서", 3: "3분기보고서", 4: "사업보고서"}
MONTH_Q = {"03": 1, "06": 2, "09": 3, "12": 4}
N_QUARTERS, N_VIEW = 12, 8
KEYS = ["rev", "cogs", "sga", "op", "pretax", "net", "opex", "tax", "disc"]


# ---------- 인증키와 요청 ----------
def api_key():
    k = os.environ.get("DART_API_KEY", "").strip()
    if not k:
        try:
            text = (ROOT / ".env").read_bytes().decode("utf-8-sig", "replace")
        except OSError:
            text = ""
        m = re.search(r"^\s*(?:export\s+)?DART_API_KEY\s*=\s*(.+?)\s*$", text, re.M)
        k = m[1].strip("\"'") if m else ""
    if not k:
        raise UserError("DART 인증키를 찾지 못했어요. 이 폴더의 .env 파일에 DART_API_KEY=인증키 를 적어 주세요.")
    return k


STATUS = {
    "010": "DART 인증키가 등록되지 않은 키예요. .env 파일을 확인해 주세요.",
    "011": "DART 인증키를 지금 쓸 수 없는 상태예요.",
    "012": "이 PC의 IP에서는 이 인증키를 쓸 수 없어요.",
    "020": "오늘 DART에 요청할 수 있는 횟수를 다 썼어요. 내일 다시 열어 주세요.",
    "800": "DART가 점검 중이에요. 잠시 뒤 다시 열어 주세요.",
}


def call(path, **params):
    q = urllib.parse.urlencode({"crtfc_key": api_key(), **params})
    try:
        raw = fetch(f"{API}/{path}?{q}")
    except ConnectionError as e:
        raise UserError(f"DART에 연결하지 못했어요 ({e}). 인터넷 연결을 확인해 주세요.") from None
    if path.endswith(".xml"):
        return raw
    try:
        d = json.loads(raw)
    except ValueError:
        raise UserError("DART가 알아볼 수 없는 답을 보냈어요. 잠시 뒤 다시 열어 주세요.") from None
    st = d.get("status")
    if st == "013":
        return None
    if st != "000":
        raise UserError(STATUS.get(st, f"DART가 요청을 거절했어요 (코드 {st})."))
    return d


def corp_code(stock):
    path = DATA / "원본" / "회사번호.json"
    table = read_json(path, {})
    if stock not in table:
        raw = call("corpCode.xml")
        try:
            z = zipfile.ZipFile(io.BytesIO(raw))
            root = ET.fromstring(z.read(z.namelist()[0]))
        except (zipfile.BadZipFile, ET.ParseError):
            m = re.search(rb"<status>(\d+)</status>", raw)
            raise UserError(STATUS.get(m[1].decode() if m else "", "DART 회사 목록을 받지 못했어요.")) from None
        table = {(e.findtext("stock_code") or "").strip(): e.findtext("corp_code").strip() for e in root.iter("list")}
        table.pop("", None)
        write_json(path, table)
    if stock not in table:
        raise UserError(f"종목코드 {stock}인 상장회사를 DART에서 찾지 못했어요. 관심기업.txt를 확인해 주세요.")
    return table[stock]


def disclosures(corp, kind, since):
    out, page = [], 1
    while True:
        d = call("list.json", corp_code=corp, bgn_de=f"{since:%Y%m%d}", end_de=f"{dt.date.today():%Y%m%d}",
                 pblntf_ty=kind, last_reprt_at="N", page_no=page, page_count=100)
        if not d:
            return out
        out += d.get("list", [])
        if page >= int(d.get("total_page") or 1):
            return out
        page += 1


# ---------- 손익계산서 읽기 ----------
def num(s):
    s = str(s or "").replace(",", "").strip()
    neg = s.startswith("(") and s.endswith(")")
    s = s.strip("()")
    try:
        v = int(float(s)) if "." in s else int(s)
    except ValueError:
        return None
    return -v if neg else v


def _id(r):
    return re.sub(r"^(ifrs-full|ifrs|dart)_", "", r.get("account_id") or "")


def _nm(r):
    s = re.sub(r"\([^)]*\)|\s", "", r.get("account_nm") or "")
    return re.sub(r"^[ⅠⅡⅢⅣⅤⅥⅦⅧⅨⅩIVX\d]+[.．]", "", s)


MATCH = {
    "rev": (["Revenue"], r"매출액?|영업수익|수익"),
    "cogs": (["CostOfSales"], r"매출원가"),
    "gp": (["GrossProfit"], r"매출총(이익|손실|손익)"),
    "sga": (["TotalSellingGeneralAdministrativeExpenses", "SellingGeneralAndAdministrativeExpense"], r"판매비[와및]?(일반)?관리비|판매관리비"),
    "opex": (["OperatingExpense", "OperatingExpenses"], r"영업비용"),
    "op": (["OperatingIncomeLoss", "ProfitLossFromOperatingActivities"], r"영업(이익|손실|손익)"),
    "pretax": (["ProfitLossBeforeTax"], r"(법인세(비용)?차감전|세전).*"),
    "tax": (["IncomeTaxExpenseContinuingOperations"], r"(계속영업)?법인세(비용|수익|비용수익)?"),
    "disc": (["ProfitLossFromDiscontinuedOperations"], r"(세후)?중단영업(이익|손실|손익|순이익|순손실|순손익)"),
    "net": (["ProfitLoss"], r"(연결)?(당기|분기|반기)?(연결)?순(이익|손실|손익)"),
}


def _find(rows, key):
    ids, pat = MATCH[key]
    for test in (lambda r: _id(r) in ids, lambda r: re.fullmatch(pat, _nm(r))):
        hits = [r for r in rows if test(r)]
        if hits:
            return hits[0]
    return None


def income_rows(rows):
    """별도 손익계산서(IS)가 있으면 그것, 없으면 포괄손익계산서(CIS)를 쓴다."""
    for div in ("IS", "CIS"):
        part = [r for r in rows if r.get("sj_div") == div]
        if part and _find(part, "op"):
            return sorted(part, key=lambda r: num(r.get("ord")) or 0)
    return []


def eok(v):
    return f"{abs(v) / 1e8:,.0f}억"


def tolerance(rev):
    # 회사가 백만원 단위로 반올림해 적은 데서 생기는 차이만 눈감아 준다.
    return max(10_000_000, abs(rev) * 1e-6)


def read_column(rows, field):
    """보고서의 한 칸(field)을 읽고, 더하고 빼서 맞는지 확인한 값만 돌려준다."""
    rows = income_rows(rows)
    if not rows:
        return None
    line = {k: _find(rows, k) for k in MATCH}
    v = {k: num(r.get(field)) if r else None for k, r in line.items()}
    if v["rev"] is None or v["op"] is None:
        return None
    out = {k: v[k] for k in ("rev", "op", "pretax", "net")}
    out.update(cogs=None, sga=None, opex=None, tax=None, disc=None)
    notes = []
    rev, op, tol = v["rev"], v["op"], tolerance(v["rev"])
    near = lambda a, b: abs(a - b) <= tol

    def between(first):
        """first 줄과 영업이익 사이에 있는 비용 줄들."""
        i, j = rows.index(first), rows.index(line["op"])
        skip = [line["cogs"], line["gp"], line["opex"]]
        return [r for r in rows[i + 1:j] if r not in skip and num(r.get(field)) is not None]

    if v["cogs"] is not None:
        cogs = abs(v["cogs"])
        gp = rev - cogs
        if v["gp"] is not None and not near(gp, v["gp"]):
            notes.append(f"매출에서 매출원가를 빼면 매출총이익과 {eok(gp - v['gp'])} 달라서 매출원가와 판관비를 비워 뒀어요.")
        else:
            out["cogs"] = cogs
            want = gp - op
            if v["sga"] is not None and near(abs(v["sga"]), want):
                out["sga"] = abs(v["sga"])
            else:
                start = line["gp"] or line["cogs"]
                parts = between(start) if rows.index(start) < rows.index(line["op"]) else []
                no_total = [r for r in parts if r is not line["sga"]]
                for group in (no_total, parts):
                    if group and near(sum(abs(num(r[field])) for r in group), want):
                        out["sga"] = want
                        notes.append("판관비는 " + "·".join(_nm(r) for r in group) + "를 더한 값이에요.")
                        break
                else:
                    if v["sga"] is not None:
                        notes.append(f"매출−매출원가−판관비가 영업이익과 {eok(want - abs(v['sga']))} 달라서 판관비를 비워 뒀어요.")
                    else:
                        notes.append("판관비 줄을 찾지 못해 비워 뒀어요.")
        out["opex"] = rev - op
    else:
        parts = between(line["rev"]) if rows.index(line["rev"]) < rows.index(line["op"]) else []
        listed = v["opex"] is not None and near(abs(v["opex"]), rev - op)
        if listed or (parts and near(sum(abs(num(r[field])) for r in parts), rev - op)):
            out["opex"] = rev - op
            notes.append("매출원가와 판관비를 따로 공시하지 않고 영업비용으로 묶어 공시하는 회사예요.")
        else:
            notes.append("매출에서 비용을 빼도 영업이익과 맞지 않아 비용 칸을 비워 뒀어요.")

    if v["pretax"] is not None and v["net"] is not None:
        disc = v["disc"] or 0
        for sign in (1, -1):
            if v["tax"] is not None and near(v["pretax"] - sign * v["tax"] + disc, v["net"]):
                out["tax"], out["disc"] = sign * v["tax"], disc
                break
        else:
            notes.append("세전이익에서 법인세를 빼도 순이익과 맞지 않아 법인세를 비워 뒀어요.")
    out["notes"] = notes
    return out


def minus(a, b):
    out = {k: a[k] - b[k] if a[k] is not None and b[k] is not None else None for k in KEYS}
    out["notes"] = list(dict.fromkeys(a["notes"] + b["notes"]))
    return out


# ---------- 분기 숫자 만들기 ----------
class Book:
    """받아 둔 보고서들에서 분기 숫자를 꺼낸다. reports[(연도, 분기)] = 행 목록"""

    def __init__(self, reports):
        self.reports = reports
        self.memo = {}

    def col(self, year, q, field):
        k = (year, q, field)
        if k not in self.memo:
            rows = self.reports.get((year, q))
            self.memo[k] = read_column(rows, field) if rows else None
        return self.memo[k]

    def cumulative(self, y, q, vintage):
        """y년 1월부터 q분기까지의 누적. vintage는 그 숫자가 적힌 보고서의 연도."""
        if q == 4:
            return self.col(vintage, 4, "thstrm_amount" if vintage == y else "frmtrm_amount")
        pre = "thstrm" if vintage == y else "frmtrm"
        c = self.col(vintage, q, pre + "_add_amount")
        if c is None and q == 1:
            c = self.col(vintage, 1, "thstrm_amount" if vintage == y else "frmtrm_q_amount")
        return c

    def three_months(self, y, q, vintage):
        c = self.col(vintage, q, "thstrm_amount" if vintage == y else "frmtrm_q_amount")
        if q == 1:
            return c or self.cumulative(y, 1, vintage)
        cum = self.cumulative(y, q, vintage)
        looks_cumulative = c and cum and c["rev"] == cum["rev"] and c["op"] == cum["op"]
        if c and not looks_cumulative:
            return c
        prev = self.cumulative(y, q - 1, vintage)
        if cum and prev:
            d = minus(cum, prev)
            d["notes"].append(f"보고서에 누적만 있어 {q}분기 누적에서 {q - 1}분기 누적을 빼서 구했어요.")
            return d
        return None

    def quarter(self, y, q):
        if q < 4:
            for vintage in (y + 1, y):
                d = self.three_months(y, q, vintage)
                if d:
                    d = {**d, "notes": list(d["notes"])}
                    d["source"] = f"{vintage}년 {REPORT_NAME[q]}"
                    first = self.three_months(y, q, y) if vintage != y else None
                    self._mark_restated(d, first)
                    return d
            return None
        picks = []
        for part in (4, 3):
            for vintage in (y + 1, y):
                c = self.cumulative(y, part, vintage)
                if c:
                    picks.append((vintage, c))
                    break
        if len(picks) < 2:
            return None
        (va, annual), (vn, nine) = picks
        d = minus(annual, nine)
        d["source"] = f"{va}년 사업보고서 − {vn}년 3분기보고서(9월 누적)"
        a0, n0 = self.cumulative(y, 4, y), self.cumulative(y, 3, y)
        self._mark_restated(d, minus(a0, n0) if a0 and n0 else None)
        if va == y and vn != y and n0:
            gap = {k: nine[k] - n0[k] for k in ("rev", "op", "net") if nine[k] is not None and n0[k] is not None}
            if any(abs(g) > tolerance(nine["rev"]) for g in gap.values()):
                word = {"rev": "매출", "op": "영업이익", "net": "순이익"}
                txt = ", ".join(f"{word[k]} {'+' if g > 0 else '−'}{eok(g)}" for k, g in gap.items() if abs(g) >= 5e7)
                d["notes"].append(f"9월 누적만 나중에 고쳐졌고({txt}) 1년 전체는 아직이라, 4분기에 그 차이가 섞여 있어요.")
        return d

    @staticmethod
    def _mark_restated(d, first):
        d["restated"] = bool(first) and any(
            d[k] is not None and first[k] is not None and abs(d[k] - first[k]) > 5e7 for k in ("rev", "op", "net"))


def qkey(y, q):
    return f"{y}Q{q}"


def shift(y, q, n):
    i = y * 4 + q - 1 + n
    return i // 4, i % 4 + 1


def quarter_end(y, q):
    return dt.date(y + (q == 4), q * 3 % 12 + 1, 1) - dt.timedelta(days=1)


def announcement_dates(items):
    """'연결재무제표 기준 잠정실적' 공시일. 분기마다 가장 이른 날."""
    out = {}
    for it in items:
        nm = re.sub(r"\s", "", it.get("report_nm", ""))
        if "연결재무제표" not in nm or "잠정" not in nm or "정정" in nm or "자회사" in nm:
            continue
        d = dt.datetime.strptime(it["rcept_dt"], "%Y%m%d").date()
        y, q = shift(d.year, (d.month - 1) // 3 + 1, -1)
        if (d - quarter_end(y, q)).days > 75:
            continue
        k = qkey(y, q)
        if k not in out or d.isoformat() < out[k]:
            out[k] = d.isoformat()
    return out


def refresh(c):
    """DART에서 새 보고서를 확인하고, 바뀐 것만 다시 받아 정리해서 저장한다."""
    corp = corp_code(c["code"])
    since = dt.date(dt.date.today().year - 5, 1, 1)
    folder = DATA / "원본" / safe_name(c)
    index = {}
    for it in disclosures(corp, "A", since):
        m = re.search(r"(사업|반기|분기)보고서\s*\((\d{4})\.(\d{2})\)", it.get("report_nm", ""))
        if not m:
            continue
        q = MONTH_Q.get(m[3])
        if not q or (m[1] == "사업") != (q == 4) or (m[1] == "반기") != (q == 2):
            raise UserError(f"{c['name']}은(는) 12월 결산이 아니라서 아직 보여드릴 수 없어요.")
        e = index.setdefault((int(m[2]), q), {"rcept_no": "", "date": it["rcept_dt"]})
        e["rcept_no"] = max(e["rcept_no"], it["rcept_no"])
        e["date"] = min(e["date"], it["rcept_dt"])
    if not index:
        raise UserError(f"{c['name']}의 정기보고서를 DART에서 찾지 못했어요.")
    last = max(index)
    first = shift(*last, -(N_QUARTERS))  # 최신 보고서에 연결 숫자가 아직 없을 때를 대비해 한 분기 더
    reports, missing = {}, []
    for (y, q), e in sorted(index.items()):
        if y < first[0]:
            continue
        path = folder / f"{y}_{REPORT[q]}.json"
        saved = read_json(path)
        if not saved or saved.get("rcept_no") != e["rcept_no"]:
            d = call("fnlttSinglAcntAll.json", corp_code=corp, bsns_year=y, reprt_code=REPORT[q], fs_div="CFS")
            rows = [r for r in (d or {}).get("list", []) if r.get("sj_div") in ("IS", "CIS")]
            fresh = {"rcept_no": e["rcept_no"], "rows": rows}
            age = (dt.date.today() - dt.datetime.strptime(e["rcept_no"][:8], "%Y%m%d").date()).days
            if rows or age > 7:
                write_json(path, fresh)
            elif saved:
                fresh = saved  # 막 나온 정정본이 아직 준비되지 않았으면 이전 것을 쓴다
            saved = fresh
        reports[(y, q)] = saved["rows"]
        if not saved["rows"]:
            missing.append((y, q))
    book = Book(reports)
    while last not in reports or not book.quarter(*last):
        last = shift(*last, -1)
        if last < first:
            raise UserError(f"{c['name']}의 연결 손익계산서를 DART에서 찾지 못했어요. 연결 재무제표가 없는 회사일 수 있어요.")
    dates = announcement_dates(disclosures(corp, "I", since))
    quarters = []
    for i in range(N_QUARTERS - 1, -1, -1):
        y, q = shift(*last, -i)
        d = book.quarter(y, q)
        rep = index.get((y, q), {})
        if d is None:
            why = "연결 손익계산서가 DART에 없어요." if (y, q) in missing or (y, q) not in index else "보고서에서 매출과 영업이익을 확인하지 못했어요."
            d = {**{k: None for k in KEYS}, "notes": [why], "source": "", "restated": False}
        d.update(key=qkey(y, q), year=y, q=q, announced=dates.get(qkey(y, q)),
                 rcept_no=rep.get("rcept_no", ""), report_date=rep.get("date", ""))
        quarters.append(d)
    state = {**c, "quarters": quarters, "updated": dt.datetime.now().isoformat(timespec="seconds")}
    write_json(DATA / "실적" / (safe_name(c) + ".json"), state)
    save_csv(c, quarters)
    return state


def load(c):
    return read_json(DATA / "실적" / (safe_name(c) + ".json"))


HEAD = ["회사", "종목코드", "분기", "매출", "매출원가", "판관비", "영업이익", "세전이익", "순이익", "영업비용", "법인세", "중단영업손익",
        "실적발표일", "숫자 출처", "나중에 고친 숫자", "메모"]


def save_csv(c, quarters):
    buf = io.StringIO()
    w = csv.writer(buf, lineterminator="\r\n")
    w.writerow(HEAD)
    for d in quarters:
        w.writerow([c["name"], c["code"], f"{d['year']}년 {d['q']}분기"] + [d[k] for k in KEYS]
                   + [d["announced"], d["source"], "예" if d["restated"] else "", " ".join(d["notes"])])
    try:
        write_bytes(DATA / "실적" / (safe_name(c) + ".csv"), buf.getvalue().encode("utf-8-sig"))
    except PermissionError:
        log(f"{c['name']} CSV가 엑셀에서 열려 있어 저장하지 못했어요.")


def main():
    """터미널에서 `python -m mydart.dart` : 모두 받아서 표로 보여준다."""
    from .common import companies
    for c in companies():
        try:
            qs = refresh(c)["quarters"]
        except UserError as e:
            print(f"\n## {c['name']}: {e}")
            continue
        print(f"\n## {c['name']} ({c['code']}) 단위 억원\n분기 | 매출 | 매출원가 | 판관비 | 영업이익 | 세전이익 | 순이익 | 발표일")
        for d in qs:
            cells = ["" if d[k] is None else f"{d[k] / 1e8:,.0f}" for k in KEYS[:6]]
            print(" | ".join([d["key"] + ("*" if d["restated"] else "")] + cells + [d["announced"] or ""]))
        for n in dict.fromkeys(f"{n} [{d['key']}]" for d in qs for n in d["notes"]):
            print(" -", n)


if __name__ == "__main__":
    main()
