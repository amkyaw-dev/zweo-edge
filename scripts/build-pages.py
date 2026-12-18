#!/usr/bin/env python3
"""Build the static Zero MT site for GitHub Pages.

GitHub Pages serves a project site from a sub-path (https://<user>.github.io/<repo>/),
while the Worker / FastAPI app serves it from the domain root. This build copies
`cloudflare/public/` into `dist/` and rewrites root-absolute URLs to relative ones
so the same pages work under the `/zweo-edge/` prefix.

The Pages build is front-end only: /api/* and /tts* do not exist there, so the
download page falls back to the bundled `downloads.json` seed list.
"""
from __future__ import annotations

import json
import shutil
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
SRC = ROOT / "cloudflare" / "public"
OUT = ROOT / "dist"

# Backend (Cloudflare Worker) used by the static GitHub Pages front-end.
API_BASE = "https://zero.amkyaw-dev.workers.dev"

PAGE_MAP = {
    "tts": "tts.html",
    "download": "download.html",
    "about": "about.html",
    "admin": "admin.html",
    "login": "login.html",
    "register": "register.html",
    "reset": "reset.html",
}

SEED_DOWNLOADS = [
    {"id": "seed-android", "title": "Zero MT — Android", "desc": "Android အဖို့ Text-to-Speech အက်ပ်။", "url": "", "label": "APK ဒေါင်းလုဒ်", "icon": "android", "visible": True, "order": 1},
    {"id": "seed-desktop", "title": "Zero MT — Desktop", "desc": "Windows / macOS / Linux desktop အက်ပ်။", "url": "", "label": "Installer ဒေါင်းလုဒ်", "icon": "desktop", "visible": True, "order": 2},
    {"id": "seed-srt-tool", "title": "SRT Reader Tool", "desc": "စာတန်းဖိုင်တွေကနေ voice-over အသံဖန်တီးပါ။", "url": "/tts", "label": "ဖွင့်မည်", "icon": "srt", "visible": True, "order": 3},
    {"id": "seed-api-guide", "title": "REST API လမ်းညွှန်", "desc": "ကိုယ်ပိုင် app ကနေ TTS API ကို ခေါ်ပါ။", "url": "/files/api-guide.txt", "label": "လမ်းညွှန် (.txt)", "icon": "api", "visible": True, "order": 4},
    {"id": "seed-voices", "title": "အသံများစာရင်း", "desc": "ရရှိနိုင်တဲ့ မြန်မာအသံများနှင့် parameter များ။", "url": "/files/voices.txt", "label": "အသံစာရင်း", "icon": "audio", "visible": True, "order": 5},
    {"id": "seed-sample-srt", "title": "နမူနာ SRT ဖိုင်", "desc": "SRT tool စမ်းဖို့ နမူနာ စာတန်းဖိုင်။", "url": "/files/sample.srt", "label": "sample.srt", "icon": "file", "visible": True, "order": 6},
]


def rewrite_site(text: str) -> str:
    """Root-absolute asset / page URLs -> relative (works under any sub-path)."""
    for prefix in ("css/", "js/", "icons/", "files/"):
        text = text.replace(f'"/{prefix}', f'"{prefix}')
    text = text.replace('"/manifest.webmanifest"', '"manifest.webmanifest"')

    for route, file in PAGE_MAP.items():
        text = text.replace(f'href="/{route}"', f'href="{file}"')
        text = text.replace(f'href="/{route}?', f'href="{file}?')
        text = text.replace(f'location.href = "/{route}"', f'location.href = "{file}"')
        text = text.replace(f'location.href = "/{route}?', f'location.href = "{file}?')
        text = text.replace(f'["/{route}",', f'["{file}",')
        text = text.replace(f'|| "/{route}"', f'|| "{file}"')
        text = text.replace(f': "/{route}"', f': "{file}"')

    text = text.replace('href="/"', 'href="index.html"')
    text = text.replace('location.href = "/"', 'location.href = "index.html"')
    text = text.replace('.register("/sw.js"', '.register("sw.js"')
    return text


def rewrite_sw(text: str) -> str:
    text = text.replace('  "/",\n', '  "index.html",\n')
    for route, file in PAGE_MAP.items():
        text = text.replace(f'  "/{route}",\n', f'  "{file}",\n')
    for prefix in ("css/", "js/", "icons/"):
        text = text.replace(f'  "/{prefix}', f'  "{prefix}')
    text = text.replace('  "/manifest.webmanifest",', '  "manifest.webmanifest",')
    text = text.replace('caches.match("/")', 'caches.match("index.html")')
    return text


def rewrite_manifest(text: str) -> str:
    text = text.replace('"start_url": "/"', '"start_url": "./"')
    text = text.replace('"scope": "/"', '"scope": "./"')
    text = text.replace('"/icons/', '"icons/')
    return text


def local_seed_url(url: str) -> str:
    if url == "/tts":
        return "tts.html"
    if url.startswith("/"):
        return url.lstrip("/")
    return url


def main() -> None:
    if OUT.exists():
        shutil.rmtree(OUT)
    OUT.mkdir(parents=True)

    for item in SRC.iterdir():
        if item.name == "_headers":  # Cloudflare Pages only
            continue
        dest = OUT / item.name
        if item.is_dir():
            shutil.copytree(item, dest)
        else:
            shutil.copy2(item, dest)

    for html in OUT.glob("*.html"):
        html.write_text(rewrite_site(html.read_text(encoding="utf-8")), encoding="utf-8")

    app_js = OUT / "js" / "app.js"
    app_js.write_text(rewrite_site(app_js.read_text(encoding="utf-8")), encoding="utf-8")

    # API base for the static host (GitHub Pages has no backend of its own)
    (OUT / "config.js").write_text(f'window.ZEROMT_API = "{API_BASE}";\n', encoding="utf-8")
    for html in OUT.glob("*.html"):
        t = html.read_text(encoding="utf-8")
        if "js/app.js" in t and "config.js" not in t:
            t = t.replace('<script src="js/app.js', '<script src="config.js"></script>\n  <script src="js/app.js', 1)
            html.write_text(t, encoding="utf-8")

    sw = OUT / "sw.js"
    sw_text = rewrite_sw(sw.read_text(encoding="utf-8"))
    sw_text = sw_text.replace('  "js/app.js', '  "config.js",\n  "js/app.js', 1)
    sw.write_text(sw_text, encoding="utf-8")

    manifest = OUT / "manifest.webmanifest"
    manifest.write_text(rewrite_manifest(manifest.read_text(encoding="utf-8")), encoding="utf-8")

    items = [{**seed, "url": local_seed_url(seed["url"])} for seed in SEED_DOWNLOADS]
    (OUT / "files" / "downloads.json").write_text(
        json.dumps({"items": items}, ensure_ascii=False, indent=2), encoding="utf-8"
    )
    (OUT / ".nojekyll").write_text("", encoding="utf-8")

    files = sorted(p.relative_to(OUT).as_posix() for p in OUT.rglob("*") if p.is_file())
    print(f"dist ready: {len(files)} files")
    for f in files:
        print(" ", f)


if __name__ == "__main__":
    main()
