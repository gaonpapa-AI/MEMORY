"""공통 도구: 폴더 위치, 파일 저장, 인터넷 요청, 기록."""
import datetime as dt
import json
import os
import re
import ssl
import tempfile
import threading
import time
import urllib.error
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
DATA = Path(os.environ.get("MYDART_DATA") or ROOT / "data")
UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0 Safari/537.36"
_log_lock = threading.Lock()


class UserError(Exception):
    """화면에 그대로 보여줘도 되는, 쉬운 말로 쓴 오류."""


def log(msg):
    """data/기록.log 에 남긴다. 인증키가 섞이면 가린다."""
    msg = re.sub(r"crtfc_key=[^&\s]+", "crtfc_key=***", str(msg))
    try:
        with _log_lock:
            DATA.mkdir(parents=True, exist_ok=True)
            p = DATA / "기록.log"
            if p.exists() and p.stat().st_size > 1_000_000:
                p.unlink()
            with open(p, "a", encoding="utf-8") as f:
                f.write(f"{dt.datetime.now():%Y-%m-%d %H:%M:%S} {msg}\n")
    except OSError:
        pass


def write_bytes(path, raw):
    """쓰다 만 파일이 남지 않게, 임시 파일에 다 쓴 뒤 바꿔치기한다."""
    path = Path(path)
    path.parent.mkdir(parents=True, exist_ok=True)
    fd, tmp = tempfile.mkstemp(dir=path.parent, suffix=".tmp")
    try:
        with os.fdopen(fd, "wb") as f:
            f.write(raw)
        for i in range(5):
            try:
                os.replace(tmp, path)
                return
            except PermissionError:
                if i == 4:
                    raise
                time.sleep(0.1)
    except BaseException:
        try:
            os.unlink(tmp)
        except OSError:
            pass
        raise


def write_json(path, obj):
    write_bytes(path, json.dumps(obj, ensure_ascii=False, indent=1).encode("utf-8"))


def read_json(path, default=None):
    try:
        return json.loads(Path(path).read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return default


def _legacy_context():
    # 인증서 확인은 그대로 하되, 오래된 암호 방식만 쓰는 서버와도 연결되게 한다.
    ctx = ssl.create_default_context()
    ctx.set_ciphers("DEFAULT:@SECLEVEL=1")
    ctx.options |= getattr(ssl, "OP_LEGACY_SERVER_CONNECT", 0x4)
    return ctx


def fetch(url, timeout=25, tries=3, headers=None):
    """주소의 내용을 받는다. 오류 문구에는 주소(인증키 포함 가능)를 넣지 않는다."""
    last = "연결 오류"
    ctx = None
    for i in range(tries):
        try:
            req = urllib.request.Request(url, headers={"User-Agent": UA, **(headers or {})})
            with urllib.request.urlopen(req, timeout=timeout, context=ctx) as r:
                return r.read()
        except urllib.error.HTTPError as e:
            last = f"HTTP {e.code}"
            if e.code in (400, 401, 403, 404):
                break
        except (urllib.error.URLError, OSError, ValueError) as e:
            reason = getattr(e, "reason", e)
            last = type(reason).__name__
            if isinstance(reason, ssl.SSLError) and not isinstance(reason, ssl.SSLCertVerificationError):
                ctx = _legacy_context()
        if i < tries - 1:
            time.sleep(0.8 * (i + 1))
    raise ConnectionError(last)


def companies():
    out = []
    try:
        raw = (ROOT / "관심기업.txt").read_bytes()
    except OSError:
        raise UserError("관심기업.txt 파일을 찾지 못했어요.")
    try:
        text = raw.decode("utf-8-sig")
    except UnicodeDecodeError:
        text = raw.decode("cp949", "replace")
    for line in text.splitlines():
        line = line.strip()
        if not line or line.startswith("#"):
            continue
        m = re.match(r"(.+?)[,\s]+(\w{6})$", line)
        if m and m[2].upper() not in [c["code"] for c in out]:
            out.append({"name": m[1].strip(), "code": m[2].upper()})
    return out


def safe_name(c):
    return re.sub(r'[\\/:*?"<>|]', "_", c["name"]) + "_" + c["code"]
