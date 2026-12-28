"""나만의 DART: 내 PC에서만 열리는 작은 웹 서버."""
import json
import os
import re
import socketserver
import sys
import threading
import time
import urllib.parse
import urllib.request
import webbrowser
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

if __package__ in (None, ""):
    sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
    __package__ = "mydart"
    import mydart  # noqa: F401

from . import briefing, calc, dart, price  # noqa: E402
from .common import UserError, companies, log  # noqa: E402

PORT = 8800
URL = f"http://127.0.0.1:{PORT}"
APP = "my-dart"
STATIC = Path(__file__).resolve().parent / "static"
TYPES = {".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8",
         ".woff2": "font/woff2", ".svg": "image/svg+xml"}
CHECK_EVERY = 600  # 새 보고서 확인은 회사마다 10분에 한 번이면 충분하다
_locks, _checked, _guard = {}, {}, threading.Lock()


# ---------- 화면이 닫히면 저절로 꺼지기 ----------
class Life:
    """열린 화면 수를 센다. 화면이 닫히면 15초, 신호 없이 끊기면(절전 탭 등) 10분 뒤 끈다."""
    CLOSED, LOST, START = 15, 600, 180

    def __init__(self):
        self.lock, self.open, self.deadline = threading.Lock(), 0, time.monotonic() + self.START

    def enter(self):
        with self.lock:
            self.open += 1

    def leave(self):
        with self.lock:
            self.open -= 1
            if not self.open:
                self.deadline = time.monotonic() + self.LOST
                if time.monotonic() - getattr(self, "said_bye", -99) < 8:
                    self.deadline = time.monotonic() + self.CLOSED

    def bye(self):
        with self.lock:
            self.said_bye = time.monotonic()
            if self.open <= 1:
                self.deadline = time.monotonic() + self.CLOSED

    def touch(self):
        with self.lock:
            self.deadline = max(self.deadline, time.monotonic() + 60)

    def over(self):
        with self.lock:
            return self.open <= 0 and time.monotonic() > self.deadline


life = Life()


def find(code):
    for c in companies():
        if c["code"] == code:
            return c
    raise UserError("관심 기업 목록에 없는 회사예요.")


def company_payload(code, check):
    c = find(code)
    with _guard:
        lock = _locks.setdefault(code, threading.Lock())
    warn = ""
    if check:
        with lock:
            if time.monotonic() - _checked.get(code, -CHECK_EVERY) >= CHECK_EVERY or not dart.load(c):
                try:
                    dart.refresh(c)
                    _checked[code] = time.monotonic()
                except UserError as e:
                    warn = str(e)
    state = dart.load(c)
    rows, pwarn = price.prices(c, refresh=check)
    if not state:
        return {**c, "empty": True, "warn": warn, "price": rows}
    return {**c, "updated": state["updated"], "warn": " ".join(x for x in (warn, pwarn) if x), "price": rows,
            "quarters": [{"key": d["key"], "year": d["year"], "q": d["q"], "announced": d["announced"], "m": calc.metrics(d)} for d in state["quarters"]],
            "views": calc.views(state)}


def briefing_payload(code, key, begin, force):
    c = find(code)
    state = dart.load(c)
    view = calc.views(state).get(key) if state else None
    if not view:
        raise UserError("아직 실적이 없는 분기예요.")
    d = next(q for q in state["quarters"] if q["key"] == key)
    return briefing.start(c, d, view, force) if begin else briefing.status(c, d)


class Handler(BaseHTTPRequestHandler):
    protocol_version = "HTTP/1.1"

    def log_message(self, *a):
        pass

    def send(self, code, body, ctype="application/json; charset=utf-8", cache="no-store"):
        if not isinstance(body, bytes):
            body = json.dumps(body, ensure_ascii=False).encode("utf-8")
        self.send_response(code)
        self.send_header("Content-Type", ctype)
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", cache)
        self.send_header("X-Content-Type-Options", "nosniff")
        self.send_header("Content-Security-Policy", "default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; frame-ancestors 'none'")
        self.end_headers()
        self.wfile.write(body)

    def local(self):
        """이 PC의 이 화면에서 온 요청만 받는다."""
        ok = {f"127.0.0.1:{PORT}", f"localhost:{PORT}"}
        origin = self.headers.get("Origin")
        return self.headers.get("Host") in ok and (not origin or origin.split("//")[-1] in ok)

    def handle_any(self, post):
        if not self.local():
            return self.send(403, {"error": "허용하지 않는 요청"})
        path = urllib.parse.unquote(urllib.parse.urlsplit(self.path).path)
        q = dict(urllib.parse.parse_qsl(urllib.parse.urlsplit(self.path).query))
        try:
            if path == "/api/ping":
                life.touch()
                return self.send(200, {"app": APP})
            if path == "/api/bye" and post:
                life.bye()
                return self.send(200, {})
            if path == "/api/alive":
                return self.alive()
            if path == "/api/companies":
                return self.send(200, companies())
            m = re.fullmatch(r"/api/company/(\w{6})", path)
            if m:
                return self.send(200, company_payload(m[1], check="saved" not in q))
            m = re.fullmatch(r"/api/briefing/(\w{6})/(\d{4}Q[1-4])", path)
            if m:
                return self.send(200, briefing_payload(m[1], m[2], post, "again" in q))
            f = (STATIC / (path.lstrip("/") or "index.html")).resolve()
            if not post and STATIC in f.parents and f.is_file():
                return self.send(200, f.read_bytes(), TYPES.get(f.suffix, "application/octet-stream"),
                                 "max-age=604800" if f.suffix == ".woff2" else "no-store")
            self.send(404, {"error": "없는 주소"})
        except UserError as e:
            self.send(200, {"error": str(e)})
        except (BrokenPipeError, ConnectionError):
            self.close_connection = True
        except Exception as e:
            log(f"오류 {path}: {type(e).__name__}: {e}")
            self.send(500, {"error": "앱에 문제가 생겼어요. data 폴더의 기록.log에 남겨 뒀어요."})

    def do_GET(self):
        self.handle_any(False)

    def do_POST(self):
        n = int(self.headers.get("Content-Length") or 0)
        if n > 10000:
            self.close_connection = True
            return self.send(413, {"error": "너무 큰 요청"})
        self.rfile.read(n)
        self.handle_any(True)

    def alive(self):
        """화면이 열려 있는 동안 이어지는 연결. 끊기면 화면이 닫힌 것."""
        self.close_connection = True
        self.send_response(200)
        self.send_header("Content-Type", "text/event-stream")
        self.send_header("Cache-Control", "no-store")
        self.send_header("Connection", "close")
        self.end_headers()
        life.enter()
        try:
            while True:
                self.wfile.write(b": hi\n\n")
                self.wfile.flush()
                time.sleep(2)
        except OSError:
            pass
        finally:
            life.leave()


class Server(ThreadingHTTPServer):
    daemon_threads = True
    # 윈도우에서 켜 두면 같은 주소로 앱이 두 개 켜질 수 있어서 끈다
    allow_reuse_address = os.name != "nt"

    def server_bind(self):
        socketserver.TCPServer.server_bind(self)  # 기본 동작은 PC 이름을 찾느라 몇 초씩 걸릴 수 있어 건너뛴다
        self.server_name, self.server_port = self.server_address[:2]

    def handle_error(self, request, client_address):
        pass


def already_running():
    try:
        opener = urllib.request.build_opener(urllib.request.ProxyHandler({}))
        with opener.open(URL + "/api/ping", timeout=2) as r:
            return json.loads(r.read()).get("app") == APP
    except (OSError, ValueError):
        return False


def message(text):
    if os.name == "nt":
        import ctypes
        ctypes.windll.user32.MessageBoxW(None, text, "나만의 DART", 0x40)
    else:
        log(text)


def show():
    if not os.environ.get("MYDART_NO_BROWSER"):
        webbrowser.open(URL)


def main():
    if already_running():
        return show()
    try:
        srv = Server(("127.0.0.1", PORT), Handler)
    except OSError:
        time.sleep(1.5)
        if already_running():  # 거의 동시에 두 번 눌렀을 때
            return show()
        return message(f"다른 프로그램이 {PORT}번 주소를 쓰고 있어서 열 수 없어요.\n그 프로그램을 끄거나 PC를 다시 시작한 뒤 눌러 주세요.")
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    log("앱을 켰어요.")
    show()
    while not life.over():
        time.sleep(1)
    briefing.stop_all()
    log("화면이 닫혀서 앱을 껐어요.")


if __name__ == "__main__":
    try:
        main()
    except Exception as e:
        log(f"켜지 못함: {type(e).__name__}: {e}")
        message("앱을 켜다가 문제가 생겼어요.\ndata 폴더의 기록.log 파일에 이유를 남겨 뒀어요.")
