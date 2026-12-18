# Zero MT — Cloudflare Worker Deploy လမ်းညွှန်

**Zero MT (Zero Myanmar Technology)** — HTML + Pico.css + JS → TTS + Auth + PWA,
Cloudflare Worker (Durable Objects + Static Assets) ပေါ်မှာ 24/7 အလုပ်လုပ်ပါတယ်။

## ဖိုင်ဖွဲ့စည်းပုံ

### Worker (`src/`)
- `src/index.js` — entry; routes: pages (ASSETS), `/tts`, `/tts-srt`, `/health`, `/api/*` (incl. `GET /api/downloads`, admin `POST /api/admin/downloads`)
- `src/auth.js` — password SHA-256, HMAC session cookie, admin credentials
- `src/auth_do.js` — `AuthDO` Durable Object (registered users + downloads items persistent store)
- `src/edge.js` — edge-tts protocol (SSML, WebSocket messages, audio)
- `src/ws.js` — RFC6455 WebSocket client (custom headers) over `cloudflare:sockets`
- `src/drm.js` — `Sec-MS-GEC` token (CS64 + custom SHA-256) — Python edge-tts ရဲ့ port

### Site (`public/` → Static Assets)
- `index.html` — motion hero + Get Started
- `login.html`, `register.html`, `reset.html` — auth pages
- `tts.html` — Text→MP3 + SRT→audio (login လိုတယ်)
- `download.html` — Download page — items (app / website links) `/api/downloads` ကနေ dynamic ဆွဲပြတယ်
- `about.html` — About + contact
- `admin.html` — Admin panel — Downloads manager (add / edit / reorder / hide / delete) + registered users
- `js/app.js` — auth helpers, EN/MY language switch, nav, PWA install
- `css/custom.css` — motion + styling (Pico.css CDN)
- `sw.js`, `manifest.webmanifest`, `icons/` — **PWA** (installable, offline shell)
- `files/` — downloadable guides / sample.srt

## Deploy (သင့် PC / Terminal မှာ)

```bash
cd cloudflare
npm install
npx wrangler login     # Cloudflare account ဝင်ပါ
npx wrangler deploy     # ထုတ်လိုက်ပါ
```

URL: `https://zeromt-edge-tts.<your-subdomain>.workers.dev`

Optional — session signing secret:
```bash
npx wrangler secret put AUTH_SECRET
```
(မထည့်လည်း default secret တစ်ခု ရှိပြီး အလုပ်လုပ်ပါတယ်)

## Admin (User မမြင်ရ / Admin Menu ကနေသာ)

`/admin` page မှာ မေးခွန်း «အချစ်ဆုံးသူနာမည် ဘာလည်း» ကို ဖြေပြီး
တွဲဖက်အချက်အလက်တွေ ထည့်ရပါမယ်:

- စကားဝှက်မေးခွန်း ဖြေ: `dondon`
- Gmail: `aung.thuyrain.at449@gmail.com`
- Password: `449530@mK`

အောင်မြင်ရင် admin session cookie ရပြီး user စာရင်းကို ကြည့်နိုင်ပါတယ်။
Admin credentials က `src/auth.js` (နဲ့ Python အတွက် `app.py`) ထဲမှာရှိပါတယ်။

## API

- `POST /api/register` — `{"username","gmail","password"}`
- `POST /api/login` — `{"gmail","password"}` → session cookie
- `POST /api/logout`
- `POST /api/reset` — `{"gmail","password"}`
- `GET /api/me` — `{"ok","user","admin"}`
- `POST /api/admin/check` — `{"secret","gmail","password"}`
- `POST /api/admin/users` — (admin cookie) → `{"users":[...]}` (pwdHash မပါ)
- `POST /tts` — `{"text","voice","rate","pitch","volume"}` → MP3
- `POST /tts-srt` — `{"srt_text","voice","rate","pitch","volume"}` → `{count, cues:[...]}`
- `GET /health`

## Local preview (Python — `app.py`)

`app.py` က အလားတူ endpoints ကို FastAPI + `users.json` နဲ့ mirror လုပ်ပါတယ်
(Worker နဲ့ တူညီတဲ့ JSON shapes၊ static အဖြစ် `cloudflare/public/` ကို serve):

```bash
python3 -m uvicorn app:app --host 0.0.0.0 --port 12000
```

## စမ်းသပ်ဖို့

```bash
node test/drm-compare.mjs   # DRM token vs Python — 7/7 OK
node test/run.mjs       # live Bing E2E → MP3
npx wrangler deploy --dry-run # bundle check
```
