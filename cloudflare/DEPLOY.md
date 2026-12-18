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

### Reset Code / Telegram Bot (@Zero_Reset_Bot)

Password reset (reset code), Telegram code login နဲ့ Telegram code register တို့အတွက်
6 လုံး ကုဒ်တွေကို Telegram bot ကနေ ပို့ပေးပါတယ်။ Secrets ၂ ခု ထည့်ရပါမယ်:

```bash
cd cloudflare
printf '%s' '<BOT_TOKEN>' | npx wrangler secret put TELEGRAM_BOT_TOKEN --name zero
printf '%s' '<YOUR_TELEGRAM_CHAT_ID>' | npx wrangler secret put TELEGRAM_CHAT_ID --name zero
```

- `TELEGRAM_BOT_TOKEN` — bot token (မထည့်ရင် `/api/tg/code`, `/api/reset/request` က 503 ပြန်မယ်)
- `TELEGRAM_CHAT_ID` — (optional) admin chat id။ မထည့်ရင် Admin Panel ရဲ့
  Reset Code Bot card မှာ "Telegram ချိတ်ဆက်မည်" နှိပ်ပြီး bot ကို `/start`
  ပို့ထားတဲ့ chat ကို ချိတ်ဆက်နိုင်ပါတယ် (getUpdates ကနေ ရှာဖွေပေးတယ်)
- `TELEGRAM_WEBHOOK_SECRET` — (optional) `/api/telegram/webhook` ရဲ့ header secret

Bot ရဲ့ self-service command တွေ (`/login <gmail>`, `/register <gmail>`,
`/reset <gmail>` — code ကို ဖို့ထားတဲ့ chat ထဲ တိုက်ရိုက် reply ပေးတယ်) ကို သုံးဖို့
webhook သတ်မှတ်ပေးပါ:

```bash
curl -s -X POST "https://api.telegram.org/bot<BOT_TOKEN>/setWebhook"   --data-urlencode "url=https://zero.amkyaw-dev.workers.dev/api/telegram/webhook"   --data-urlencode 'allowed_updates=["message"]'
```

`scripts/set-telegram-secrets.sh` နဲ့ `scripts/set-telegram-webhook.sh` ကလည်း
အလိုအလျောက် လုပ်ပေးပါတယ်။

### Email နဲ့ ကုဒ် ပို့မည် (Google Apps Script)

Telegram မဟုတ်ဘဲ **Email** နဲ့ 6 လုံး ကုဒ် ပို့ချင်ရင် Google Apps Script Web App
(`GAS_MAIL_URL`) ကို secret အနေနဲ့ ထည့်ပါ (ပို့မည့် email က user တို့ရဲ့ gmail ပါ):

```bash
printf '%s' 'https://script.google.com/macros/s/.../exec' | npx wrangler secret put GAS_MAIL_URL --name zero
```

**Apps Script ကုဒ်** — `cloudflare/apps-script-email-code.gs` မှာ အပြည့်အစုံ ရေးပေးထားပါတယ်
(script.google.com မှာ ဖွင့်ထားတဲ့ project ထဲကို paste ပြီး Deploy ▸ Web app လုပ်ရုံပါပဲ)။
Backend က JSON POST ပို့ပါတယ် — Apps Script `doPost(e)` ထဲမှာ
`JSON.parse(e.postData.contents)` နဲ့ ဖတ်ပါ (field: `email`/`to`/`gmail`/`recipient`,
`code`, `subject`, `body`/`message`):

```js
function doPost(e) {
  var d = JSON.parse(e.postData.contents);
  var to = d.email || d.to || d.gmail || d.recipient;
  MailApp.sendEmail(to, d.subject || "Zero MT - code", d.body || d.message || "Your code: " + d.code);
  return ContentService.createTextOutput(JSON.stringify({ ok: true }))
    .setMimeType(ContentService.MimeType.JSON);
}
```

**Email ပို့ပြီးတဲ့အခါ `{ "ok": true }` ပြန်ရပါမယ်။** `{ "ok": false, "error": "..." }`
ပြန်ရင် backend က အဲဒီ error ကို ယူပြီး 503 detail မှာ ပြပေးပါတယ်။

**အရေးကြီး — Access setting**: Web app ကို **Deploy → Manage deployments → edit → Who has access:
"Anyone"** ဆိုပြီး deploy လုပ်ထားပါ။ အခု လက်ရှိ URL က anonymous ကနေ ခေါ်ရင် **HTTP 401** ပြန်ပါတယ်
(Google login page ဖြစ်နေ) — ဒါကြောင့် Anyone access မဖွင့်ရသေးတဲ့အထိ email ပို့လို့ မရပါဘူး။

Delivery option: `GAS_MAIL_URL` ရှိရင် email ကို ဦးစားပေး၊ မရှိရင် Telegram (chat id ရှိမှ)။
နှစ်ခုလုံး မရရင် `/api/tg/code`, `/api/reset/request` က 503 ပြန်ပါတယ်။

## Admin (User မမြင်ရ / Admin Menu ကနေသာ)

`/admin` page မှာ မေးခွန်း «အချစ်ဆုံးသူနာမည် ဘာလည်း» ကို ဖြေပြီး
တွဲဖက်အချက်အလက်တွေ ထည့်ရပါမယ်:

- စကားဝှက်မေးခွန်း ဖြေ: `dondon`
- Gmail: `aung.thuyrain.at449@gmail.com`
- Password: `449530@mK`

အောင်မြင်ရင် admin session cookie ရပြီး user စာရင်းကို ကြည့်နိုင်ပါတယ်။
Admin credentials က `src/auth.js` (နဲ့ Python အတွက် `app.py`) ထဲမှာရှိပါတယ်။

## API

- `POST /api/register` — `{"username","gmail","password"}` (password only)
- `POST /api/login` — `{"gmail","password"}` → session cookie
- `POST /api/tg/code` — `{"gmail","purpose":"login|register|reset"}` → Telegram ကုဒ် ပို့ပေးမယ်
- `POST /api/login/tg` — `{"gmail","code"}` → Telegram code login → session cookie
- `POST /api/register/tg` — `{"gmail","code","username","password"}` → Telegram code register
- `POST /api/reset/request` — `{"gmail"}` → reset code ကို Telegram မှာ ပို့ပေးမယ်
- `POST /api/reset/confirm` (alias `/api/reset`) — `{"gmail","code","password"}` → code နဲ့ password ပြောင်းမယ်
- `POST /api/logout`
- `GET /api/me` — `{"ok","user","admin"}`
- `POST /api/admin/check` — `{"secret","gmail","password"}`
- `POST /api/admin/users` — (admin cookie) → `{"users":[...]}` (pwdHash မပါ)
- `POST /api/admin/telegram` — (admin cookie) `{"action":"status|link|test|unlink"}` — reset bot ချိတ်ဆက်မှု
- `POST /api/telegram/webhook` — Telegram bot updates (login/register/reset command များ)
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
