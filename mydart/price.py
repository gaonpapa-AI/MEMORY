"""네이버 증권에서 주 단위 주가를 받는다."""
import csv
import datetime as dt
import io
import os
import re

from .common import DATA, fetch, log, read_json, safe_name, write_bytes, write_json

URL = os.environ.get("MYDART_PRICE", "https://fchart.stock.naver.com/sise.nhn")
URL2 = "https://api.finance.naver.com/siseJson.naver"


def _download(code):
    today = dt.date.today()
    start = today - dt.timedelta(days=3 * 366 + 30)
    try:
        t = fetch(f"{URL}?symbol={code}&timeframe=week&count=170&requestType=0").decode("euc-kr", "replace")
        rows = [m.split("|") for m in re.findall(r'<item data="([^"]+)"', t)]
    except ConnectionError:
        rows = []
    if not rows:
        t = fetch(f"{URL2}?symbol={code}&requestType=1&startTime={start:%Y%m%d}&endTime={today:%Y%m%d}&timeframe=week").decode("utf-8", "replace")
        rows = [[x.strip(" \"'") for x in m.split(",")] for m in re.findall(r"\[([^\[\]]+)\]", t)]
    out = {}
    for r in rows:
        if len(r) > 4 and re.fullmatch(r"\d{8}", r[0]) and re.fullmatch(r"\d+(\.\d+)?", r[4]) and float(r[4]) > 0:
            d = f"{r[0][:4]}-{r[0][4:6]}-{r[0][6:]}"
            if d >= start.isoformat():
                out[d] = int(float(r[4]))
    return sorted(out.items())


def prices(c, refresh=True):
    """[[날짜, 종가], ...] 와 문제가 있으면 한 줄 안내."""
    path = DATA / "주가" / (safe_name(c) + ".json")
    saved = read_json(path, {})
    now = dt.datetime.now()
    fresh = saved and now - dt.datetime.fromisoformat(saved["updated"]) < dt.timedelta(hours=1)
    if fresh or not refresh:
        return saved.get("rows", []), ""
    try:
        rows = _download(c["code"])
        if not rows:
            raise ConnectionError("빈 응답")
    except ConnectionError as e:
        log(f"주가 실패 {c['code']}: {e}")
        return saved.get("rows", []), "네이버 증권에서 주가를 받지 못했어요." + (" 전에 받아 둔 주가예요." if saved else "")
    write_json(path, {"updated": now.isoformat(timespec="seconds"), "rows": rows})
    buf = io.StringIO()
    w = csv.writer(buf, lineterminator="\r\n")
    w.writerow(["날짜(주)", "종가"])
    w.writerows(rows)
    try:
        write_bytes(path.with_suffix(".csv"), buf.getvalue().encode("utf-8-sig"))
    except PermissionError:
        pass
    return rows, ""
