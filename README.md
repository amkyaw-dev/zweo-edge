# Zero MT — Zero Myanmar Technology (`zweo-edge`)

Myanmar text-to-speech web app — edge-tts voices `my-MM-ThihaNeural` / `my-MM-NilarNeural`,
rate / pitch / volume tuning, SRT → audio, accounts, admin panel, PWA.

## Project layout

| Path | What it is |
|---|---|
| `cloudflare/` | **Production** — Cloudflare Worker + Durable Objects + Static Assets |
| `cloudflare/src/` | Worker entry (`index.js`), auth (`auth.js`), `AuthDO` (users + download items), edge-tts (`edge.js`, `ws.js`, `drm.js`) |
| `cloudflare/public/` | Site: `index.html`, `tts.html`, `download.html`, `about.html`, `admin.html`, `login.html`, `register.html`, `reset.html`, `css/custom.css`, `js/app.js`, `sw.js`, `manifest.webmanifest`, `icons/`, `files/` |
| `app.py` | Local / Render mirror — same API implemented in FastAPI |
| `render.yaml`, `Dockerfile`, `requirements.txt` | FastAPI deploy config |
| `cloudflare/DEPLOY.md` | Worker deploy guide (Myanmar) |
| `cloudflare/test/` | Node scripts for edge-tts / DRM checks |

## Deploy

Worker (production):

```bash
cd cloudflare
npm install
npx wrangler login
npx wrangler deploy
```

Local FastAPI mirror: `pip install -r requirements.txt && uvicorn app:app --port 8000`

## API

- `POST /tts` — text → MP3 audio
- `POST /tts-srt` — SRT file/text → per-cue MP3 (base64)
- `GET /health` — status + voice list
- `GET /api/me`, `POST /api/login`, `POST /api/register`, `POST /api/reset`, `POST /api/logout`
- `GET /api/downloads` — visible download items (apps / website links)
- `POST /api/admin/check`, `POST /api/admin/users` — admin session required
- `POST /api/admin/downloads` — admin actions: `list`, `save`, `toggle`, `delete`, `reorder`

Storage: `AuthDO` Durable Object on the Worker, `users.json` / `downloads.json` on the FastAPI mirror (not committed).

## Hosting

- Cloudflare Worker: `cloudflare/` (`npx wrangler deploy`)
- GitHub Pages (static front-end): https://amkyaw-dev.github.io/zweo-edge/ — built from `cloudflare/public` by `.github/workflows/pages.yml`
