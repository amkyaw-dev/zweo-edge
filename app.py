import base64
import hashlib
import hmac
import io
import json
import re
import time
from pathlib import Path

import edge_tts
import miniaudio
import numpy as np
import wave as _wave
from fastapi import FastAPI, HTTPException, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, JSONResponse, Response
from fastapi.staticfiles import StaticFiles

app = FastAPI(title="Zero MT — Zero Myanmar Technology")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_methods=["*"],
    allow_headers=["*"],
)

VOICES = ["my-MM-ThihaNeural", "my-MM-NilarNeural"]

# Input limits (match cloudflare/src/index.js; this Python backend has no
# 50-subrequest budget, so SRT decks can be much larger).
LIMITS = {
    "textChars": 5000,
    "srtBytes": 200000,
    "srtCues": 800,
    "cueChars": 500,
}

ROOT = Path(__file__).parent
# Flutter web frontend (built with --base-href /). Falls back to the legacy
# static site in cloudflare/public when flutter_app/build/web_local is absent.
FLUTTER_DIR = ROOT / "flutter_app" / "build" / "web_local"
FLUTTER_MODE = (FLUTTER_DIR / "index.html").exists()
PUBLIC_DIR = FLUTTER_DIR if FLUTTER_MODE else ROOT / "cloudflare" / "public"
LEGACY_PUBLIC = ROOT / "cloudflare" / "public"
USERS_FILE = ROOT / "users.json"
DOWNLOADS_FILE = ROOT / "downloads.json"
SESSION_SECRET = "zv-my-voice-2026-session-secret"

ADMIN = {
    "secret": "dondon",
    "gmail": "aung.thuyrain.at449@gmail.com",
    "password": "449530@mK",
}

for _m in ("css", "js", "icons"):
    _d = PUBLIC_DIR / _m
    if _d.exists():
        app.mount(f"/{_m}", StaticFiles(directory=_d), name=_m)
app.mount("/files", StaticFiles(directory=LEGACY_PUBLIC / "files"), name="files")


# ---------------- auth helpers ----------------
def _sha256(s: str) -> str:
    return hashlib.sha256(s.encode("utf-8")).hexdigest()


def _sign(data: str) -> str:
    return hmac.new(SESSION_SECRET.encode(), data.encode(), hashlib.sha256).hexdigest()


def _make_session(payload: dict) -> str:
    data = base64.urlsafe_b64encode(json.dumps(payload).encode()).decode().rstrip("=")
    return f"{data}.{_sign(data)}"


def _verify_session(token: str | None) -> dict | None:
    if not token or "." not in token:
        return None
    data, sig = token.rsplit(".", 1)
    if not hmac.compare_digest(_sign(data), sig):
        return None
    try:
        pad = "=" * (-len(data) % 4)
        return json.loads(base64.urlsafe_b64decode(data + pad))
    except Exception:
        return None


def _load_users() -> dict:
    if USERS_FILE.exists():
        try:
            return json.loads(USERS_FILE.read_text(encoding="utf-8"))
        except Exception:
            return {}
    return {}


def _save_users(users: dict):
    USERS_FILE.write_text(json.dumps(users, ensure_ascii=False, indent=2), encoding="utf-8")


def _current(request: Request) -> dict | None:
    auth = request.headers.get("Authorization", "")
    if auth.startswith("Bearer "):
        return _verify_session(auth[7:].strip())
    return _verify_session(request.cookies.get("session"))


def _set_cookie(resp: Response, request: Request, token: str, max_age: int):
    resp.set_cookie(
        "session",
        token,
        max_age=max_age,
        httponly=True,
        samesite="lax",
        secure=request.url.scheme == "https",
        path="/",
    )


# ---------------- TTS ----------------
def _normalize(value: str, name: str, unit: str):
    pattern = rf"[+-]?\d+{re.escape(unit)}"
    if not re.fullmatch(pattern, value):
        raise HTTPException(400, f"'{name}' format invalid, e.g. +20%, -30Hz, +0%")
    if not value.startswith(("+", "-")):
        value = "+" + value
    return value


def _ts(h, m, s, ms):
    return int(h) * 3600 + int(m) * 60 + int(s) + int(ms) / 1000


def parse_srt(content: str):
    cues = []
    for block in re.split(r"\n\s*\n", content.strip()):
        lines = [l.strip() for l in block.splitlines() if l.strip()]
        if len(lines) < 2:
            continue
        time_idx = next((i for i, l in enumerate(lines) if "-->" in l), None)
        if time_idx is None:
            continue
        m = re.match(
            r"(\d{1,3}):(\d{2}):(\d{2})[,.](\d{1,3})\s*-->\s*(\d{1,3}):(\d{2}):(\d{2})[,.](\d{1,3})",
            lines[time_idx],
        )
        if not m:
            continue
        start = _ts(*m.group(1, 2, 3, 4))
        end = _ts(*m.group(5, 6, 7, 8))
        text = re.sub(r"<[^>]+>", "", " ".join(lines[time_idx + 1:])).replace("\ufeff", "")
        if text.strip():
            cues.append((start, end, text.strip()))
    return cues


async def _synth_bytes(text: str, voice: str, rate: str, pitch: str, volume: str) -> bytes:
    tts = edge_tts.Communicate(text, voice, rate=rate, pitch=pitch, volume=volume)
    buf = io.BytesIO()
    async for chunk in tts.stream():
        if chunk["type"] == "audio":
            buf.write(chunk["data"])
    return buf.getvalue()


def _decode_pcm(mp3: bytes) -> tuple[int, np.ndarray]:
    d = miniaudio.decode(mp3, output_format=miniaudio.SampleFormat.SIGNED16)
    a = np.frombuffer(d.samples, dtype=np.int16)
    if d.nchannels > 1:
        a = a.reshape(-1, d.nchannels).mean(axis=1).astype(np.int16)
    return d.sample_rate, a


def _write_wav(mono: np.ndarray, sr: int) -> bytes:
    bio = io.BytesIO()
    with _wave.open(bio, "wb") as w:
        w.setnchannels(1)
        w.setsampwidth(2)
        w.setframerate(sr)
        w.writeframes(mono.astype("<i2").tobytes())
    return bio.getvalue()


# ---------------- downloads (apps & links) ----------------
DOWNLOAD_ICONS = [
    "app", "android", "desktop", "web", "api", "audio",
    "file", "srt", "video", "tool", "shield", "music",
]

SEED_DOWNLOADS = [
    {"id": "seed-android", "title": "Zero MT — Android", "desc": "Android အဖို့ Text-to-Speech အက်ပ်။", "url": "", "label": "APK ဒေါင်းလုဒ်", "icon": "android", "visible": True},
    {"id": "seed-desktop", "title": "Zero MT — Desktop", "desc": "Windows / macOS / Linux desktop အက်ပ်။", "url": "", "label": "Installer ဒေါင်းလုဒ်", "icon": "desktop", "visible": True},
    {"id": "seed-srt-tool", "title": "SRT Reader Tool", "desc": "စာတန်းဖိုင်တွေကနေ voice-over အသံဖန်တီးပါ။", "url": "/tts", "label": "ဖွင့်မည်", "icon": "srt", "visible": True},
    {"id": "seed-api-guide", "title": "REST API လမ်းညွှန်", "desc": "ကိုယ်ပိုင် app ကနေ TTS API ကို ခေါ်ပါ။", "url": "/files/api-guide.txt", "label": "လမ်းညွှန် (.txt)", "icon": "api", "visible": True},
    {"id": "seed-voices", "title": "အသံများစာရင်း", "desc": "ရရှိနိုင်တဲ့ မြန်မာအသံများနှင့် parameter များ။", "url": "/files/voices.txt", "label": "အသံစာရင်း", "icon": "audio", "visible": True},
    {"id": "seed-sample-srt", "title": "နမူနာ SRT ဖိုင်", "desc": "SRT tool စမ်းဖို့ နမူနာ စာတန်းဖိုင်။", "url": "/files/sample.srt", "label": "sample.srt", "icon": "file", "visible": True},
]


def _now_ms() -> int:
    return int(time.time() * 1000)


def _sorted_downloads(items: list) -> list:
    return sorted(items, key=lambda x: (x.get("order", 0), x.get("createdAt", 0)))


def _save_downloads(items: list):
    DOWNLOADS_FILE.write_text(json.dumps(items, ensure_ascii=False, indent=2), encoding="utf-8")


def _load_downloads() -> list:
    if DOWNLOADS_FILE.exists():
        try:
            data = json.loads(DOWNLOADS_FILE.read_text(encoding="utf-8"))
            if isinstance(data, list):
                return data
        except Exception:
            pass
    now = _now_ms()
    items = []
    for i, seed in enumerate(SEED_DOWNLOADS, 1):
        items.append({**seed, "order": i, "createdAt": now, "updatedAt": now})
    _save_downloads(items)
    return items


def _valid_download_url(url: str) -> bool:
    if not url:
        return True
    if url.startswith("/") and not url.startswith("//"):
        return True
    return bool(re.match(r"^https?://", url, re.I))


def _clean_download(body: dict, existing: dict | None):
    title = str(body.get("title", "")).strip()[:120]
    desc = str(body.get("desc", "")).strip()[:400]
    url = str(body.get("url", "")).strip()[:500]
    label = str(body.get("label", "")).strip()[:80]
    icon = str(body.get("icon", "app")).strip().lower()
    visible = body.get("visible", True) is not False
    if not title:
        return None, "ခေါင်းစဉ် (title) ထည့်ပါ"
    if not _valid_download_url(url):
        return None, "URL မမှန်ပါ — http(s):// သို့မဟုတ် / လမ်းကြောင်း ဖြစ်ရမယ်"
    if icon not in DOWNLOAD_ICONS:
        icon = "app"
    now = _now_ms()
    item = dict(existing or {})
    item.update({"title": title, "desc": desc, "url": url, "label": label, "icon": icon, "visible": visible})
    item.setdefault("id", "itm_" + hashlib.md5(f"{title}-{now}".encode()).hexdigest()[:10])
    item.setdefault("createdAt", now)
    item["updatedAt"] = now
    return item, None


def _public_download(item: dict) -> dict:
    return {k: v for k, v in item.items() if k not in ("createdAt", "updatedAt")}


# ---------------- pages / static ----------------
PAGES = {} if FLUTTER_MODE else {
    "/": "index.html",
    "/login": "login.html",
    "/register": "register.html",
    "/reset": "reset.html",
    "/tts": "tts.html",
    "/download": "download.html",
    "/about": "about.html",
    "/admin": "admin.html",
}


def _page(name: str):
    path = PUBLIC_DIR / name
    if not path.exists():
        raise HTTPException(404, "page not found")
    return FileResponse(path)


for route, filename in PAGES.items():
    app.add_api_route(route, (lambda fn=filename: _page(fn)), methods=["GET"])


if not FLUTTER_MODE:
    @app.get("/sw.js")
    def service_worker():
        return FileResponse(PUBLIC_DIR / "sw.js", media_type="text/javascript")

    @app.get("/manifest.webmanifest")
    def manifest():
        return FileResponse(PUBLIC_DIR / "manifest.webmanifest", media_type="application/manifest+json")


@app.get("/health")
async def health():
    return {"status": "ok", "voices": VOICES}


@app.middleware("http")
async def no_cache_shell(request: Request, call_next):
    resp = await call_next(request)
    p = request.url.path
    if p == "/sw.js" or p == "/manifest.webmanifest" or p in PAGES:
        resp.headers["Cache-Control"] = "no-cache, no-store, must-revalidate"
    return resp


# ---------------- auth API ----------------
@app.get("/api/me")
async def api_me(request: Request):
    s = _current(request)
    if not s:
        return JSONResponse({"ok": False})
    return JSONResponse({"ok": True, "user": s.get("user"), "admin": bool(s.get("admin"))})


@app.post("/api/logout")
async def api_logout():
    resp = JSONResponse({"ok": True})
    resp.delete_cookie("session", path="/")
    return resp


@app.post("/api/register")
async def api_register(request: Request):
    body = await request.json()
    gmail = str(body.get("gmail", "")).strip().lower()
    password = str(body.get("password", ""))
    username = str(body.get("username", "")).strip()
    if not gmail or not re.fullmatch(r"[^@\s]+@[^@\s]+\.[^@\s]+", gmail):
        return JSONResponse({"detail": "Gmail မမှန်ပါ"}, status_code=400)
    if len(password) < 6:
        return JSONResponse({"detail": "စကားဝှက် အနည်းဆုံး ၆ လုံး ရှိရပါမယ်"}, status_code=400)
    users = _load_users()
    if gmail in users:
        return JSONResponse({"detail": "ဒီ Gmail နဲ့ အကောင့်ရှိပြီးသားပါ"}, status_code=409)
    now = int(time.time() * 1000)
    users[gmail] = {
        "gmail": gmail,
        "username": username or gmail.split("@")[0],
        "pwdHash": _sha256(password),
        "createdAt": now,
        "updatedAt": now,
    }
    _save_users(users)
    return JSONResponse({"ok": True})


@app.post("/api/login")
async def api_login(request: Request):
    body = await request.json()
    gmail = str(body.get("gmail", "")).strip().lower()
    password = str(body.get("password", ""))
    stored = _load_users().get(gmail)
    if not stored or stored.get("pwdHash") != _sha256(password):
        return JSONResponse({"detail": "Gmail သို့မဟုတ် စကားဝှက် မမှန်ပါ"}, status_code=401)
    token = _make_session({"user": {"gmail": stored["gmail"], "username": stored["username"]}})
    resp = JSONResponse({"ok": True, "token": token})
    _set_cookie(resp, request, token, 60 * 60 * 24 * 7)
    return resp


@app.post("/api/reset")
async def api_reset(request: Request):
    body = await request.json()
    gmail = str(body.get("gmail", "")).strip().lower()
    password = str(body.get("password", ""))
    users = _load_users()
    if gmail not in users:
        return JSONResponse({"detail": "ဒီ Gmail နဲ့ အကောင့် မရှိပါ"}, status_code=404)
    if len(password) < 6:
        return JSONResponse({"detail": "စကားဝှက် အနည်းဆုံး ၆ လုံး ရှိရပါမယ်"}, status_code=400)
    users[gmail]["pwdHash"] = _sha256(password)
    users[gmail]["updatedAt"] = int(time.time() * 1000)
    _save_users(users)
    return JSONResponse({"ok": True})


@app.post("/api/admin/check")
async def api_admin_check(request: Request):
    body = await request.json()
    if not (
        str(body.get("secret", "")).strip().lower() == ADMIN["secret"]
        and str(body.get("gmail", "")).strip().lower() == ADMIN["gmail"]
        and str(body.get("password", "")) == ADMIN["password"]
    ):
        return JSONResponse({"detail": "Admin အချက်အလက် မမှန်ပါ"}, status_code=401)
    token = _make_session({"admin": True})
    resp = JSONResponse({"ok": True, "admin": True, "token": token})
    _set_cookie(resp, request, token, 60 * 60 * 24)
    return resp


@app.post("/api/admin/users")
async def api_admin_users(request: Request):
    s = _current(request)
    if not s or not s.get("admin"):
        return JSONResponse({"detail": "Unauthorized"}, status_code=401)
    users = list(_load_users().values())
    for u in users:
        u.pop("pwdHash", None)
    return JSONResponse({"users": users})


# ---------------- downloads API ----------------
@app.get("/api/downloads")
async def api_downloads():
    items = _sorted_downloads(_load_downloads())
    return JSONResponse({"items": [_public_download(x) for x in items if x.get("visible", True)]})


@app.post("/api/admin/downloads")
async def api_admin_downloads(request: Request):
    s = _current(request)
    if not s or not s.get("admin"):
        return JSONResponse({"detail": "Unauthorized"}, status_code=401)
    body = await request.json()
    action = str(body.get("action", "list"))
    items = _sorted_downloads(_load_downloads())

    if action == "list":
        return JSONResponse({"items": items})

    if action == "save":
        raw = body.get("item") or {}
        target_id = str(raw.get("id", "")).strip()
        existing = next((x for x in items if x.get("id") == target_id), None) if target_id else None
        item, err = _clean_download(raw, existing)
        if err:
            return JSONResponse({"detail": err}, status_code=400)
        if existing:
            items = [item if x.get("id") == item["id"] else x for x in items]
        else:
            item["order"] = max((x.get("order", 0) for x in items), default=0) + 1
            items.append(item)
        _save_downloads(items)
        return JSONResponse({"ok": True, "item": item, "items": _sorted_downloads(items)})

    if action == "toggle":
        target_id = str(body.get("id", "")).strip()
        for x in items:
            if x.get("id") == target_id:
                x["visible"] = not x.get("visible", True)
                x["updatedAt"] = _now_ms()
                _save_downloads(items)
                return JSONResponse({"ok": True, "items": _sorted_downloads(items)})
        return JSONResponse({"detail": "item not found"}, status_code=404)

    if action == "delete":
        target_id = str(body.get("id", "")).strip()
        items = [x for x in items if x.get("id") != target_id]
        _save_downloads(items)
        return JSONResponse({"ok": True, "items": items})

    if action == "reorder":
        ids = [str(x) for x in (body.get("ids") or [])]
        by_id = {x.get("id"): x for x in items}
        ordered = [by_id[i] for i in ids if i in by_id]
        seen = set(ids)
        rest = [x for x in items if x.get("id") not in seen]
        final = ordered + rest
        for i, x in enumerate(final, 1):
            x["order"] = i
        _save_downloads(final)
        return JSONResponse({"ok": True, "items": final})

    return JSONResponse({"detail": "unknown action"}, status_code=400)


# ---------------- TTS API ----------------
@app.post("/tts")
async def tts(request: Request):
    body = await request.json()
    text = str(body.get("text", ""))
    if not text.strip():
        raise HTTPException(400, "text is required")
    if len(text) > LIMITS["textChars"]:
        raise HTTPException(413, f"စာလုံး {LIMITS['textChars']} လုံး ထက်မပိုစေရပါ (ထည့်ထားသည် {len(text)} လုံး)")
    voice = body.get("voice", "my-MM-ThihaNeural")
    if voice not in VOICES:
        raise HTTPException(400, f"voice must be one of {VOICES}")
    rate = _normalize(body.get("rate", "+0%"), "rate", "%")
    volume = _normalize(body.get("volume", "+0%"), "volume", "%")
    pitch = _normalize(body.get("pitch", "+0Hz"), "pitch", "Hz")
    data = await _synth_bytes(text, voice, rate, pitch, volume)
    return Response(content=data, media_type="audio/mpeg")


@app.post("/tts-srt")
async def tts_srt(request: Request):
    body = await request.json()
    voice = body.get("voice", "my-MM-ThihaNeural")
    if voice not in VOICES:
        raise HTTPException(400, f"voice must be one of {VOICES}")
    srt_text = str(body.get("srt_text", ""))
    if not srt_text.strip():
        raise HTTPException(400, "srt_text is required")
    rate = _normalize(body.get("rate", "+0%"), "rate", "%")
    volume = _normalize(body.get("volume", "+0%"), "volume", "%")
    pitch = _normalize(body.get("pitch", "+0Hz"), "pitch", "Hz")

    if len(srt_text.encode("utf-8")) > LIMITS["srtBytes"]:
        raise HTTPException(413, f"SRT ဖိုင် {LIMITS['srtBytes'] // 1024} KB ထက် မကြီးစေရပါ")
    cues = parse_srt(srt_text)
    if not cues:
        raise HTTPException(400, "could not parse SRT — check timestamp format")
    if len(cues) > LIMITS["srtCues"]:
        raise HTTPException(413, f"စာတန်း (cue) {LIMITS['srtCues']} ခု ထက်မပိုစေရပါ (မိမိဖိုင် {len(cues)} ခု ရှိသည်)")
    for i, (_, _, text) in enumerate(cues, 1):
        if len(text) > LIMITS["cueChars"]:
            raise HTTPException(413, f"cue {i} စာသား {LIMITS['cueChars']} လုံး ထက်မပိုစေရပါ")

    result = []
    for i, (start, end, text) in enumerate(cues):
        try:
            audio = await _synth_bytes(text, voice, rate, pitch, volume)
        except Exception as e:
            return JSONResponse({"detail": f"cue {i + 1} failed: {e}"}, status_code=502)
        result.append({
            "index": i + 1,
            "start": start,
            "end": end,
            "mime": "audio/mpeg",
            "audioB64": base64.b64encode(audio).decode(),
        })
    return JSONResponse({"count": len(result), "cues": result})


@app.post("/tts-srt-wav")
async def tts_srt_wav(request: Request):
    """Synthesize an SRT deck and return a single merged WAV (for Flutter / simple players)."""
    body = await request.json()
    voice = body.get("voice", "my-MM-ThihaNeural")
    if voice not in VOICES:
        raise HTTPException(400, f"voice must be one of {VOICES}")
    srt_text = str(body.get("srt_text", ""))
    if not srt_text.strip():
        raise HTTPException(400, "srt_text is required")
    rate = _normalize(body.get("rate", "+0%"), "rate", "%")
    volume = _normalize(body.get("volume", "+0%"), "volume", "%")
    pitch = _normalize(body.get("pitch", "+0Hz"), "pitch", "Hz")
    if len(srt_text.encode("utf-8")) > LIMITS["srtBytes"]:
        raise HTTPException(413, f"SRT ဖိုင် {LIMITS['srtBytes'] // 1024} KB ထက် မကြီးစေရပါ")

    cues = parse_srt(srt_text)
    if not cues:
        raise HTTPException(400, "could not parse SRT — check timestamp format")
    if len(cues) > LIMITS["srtCues"]:
        raise HTTPException(413, f"စာတန်း (cue) {LIMITS['srtCues']} ခု ထက်မပိုစေရပါ (မိမိဖိုင် {len(cues)} ခု ရှိသည်)")

    decoded = []
    sample_rate = 24000
    for i, (start, end, text) in enumerate(cues):
        if len(text) > LIMITS["cueChars"]:
            raise HTTPException(413, f"cue {i + 1} စာသား {LIMITS['cueChars']} လုံး ထက်မပိုစေရပါ")
        try:
            mp3 = await _synth_bytes(text, voice, rate, pitch, volume)
            sr, pcm = _decode_pcm(mp3)
        except Exception as e:
            return JSONResponse({"detail": f"cue {i + 1} failed: {e}"}, status_code=502)
        sample_rate = sr
        decoded.append((start, end, pcm))

    total_ms = int((max(c[1] for c in cues) + 0.25) * 1000)
    total = int(total_ms * sample_rate / 1000)
    buf = np.zeros(total, dtype=np.int16)
    for start, _end, pcm in decoded:
        off = int(start * sample_rate)
        n = min(len(pcm), total - off)
        if n <= 0:
            continue
        chunk = buf[off:off + n].astype(np.int32) + pcm[:n].astype(np.int32)
        buf[off:off + n] = np.clip(chunk, -32768, 32767).astype(np.int16)

    return Response(content=_write_wav(buf, sample_rate), media_type="audio/wav")


if FLUTTER_MODE:
    @app.get("/{full_path:path}", include_in_schema=False)
    async def flutter_spa(full_path: str):
        target = FLUTTER_DIR / full_path
        if full_path and target.is_file():
            return FileResponse(target)
        return FileResponse(FLUTTER_DIR / "index.html")
