# Zero MT — Zero Myanmar Technology

Myanmar TTS web app. Edge-tts voices `my-MM-ThihaNeural` / `my-MM-NilarNeural` with
rate/pitch/volume + SRT support. Frontend: Pico CSS, SVG icons, fonts Newsreader/Inter/JetBrains Mono,
palette bg `#060a13`, brand `#2fe6ff` `#5b8cff` `#2ce6a6` `#ffd166`. No emoji.

## Deployments
- **Backend + app host**: Cloudflare Worker `zero` -> https://zero.amkyaw-dev.workers.dev
  - Source: `cloudflare/` (`src/index.js` router/API, `src/edge.js`+`ws.js`+`drm.js` edge-tts via
    raw WebSocket, `src/auth_do.js` Durable Object for users/downloads).
  - Deploy: `cd cloudflare && npx wrangler deploy` (secrets via env: CLOUDFLARE_API_TOKEN, CLOUDFLARE_ACCOUNT_ID).
  - `wrangler.toml` uses `run_worker_first = true` so POST `/tts` is not answered by the asset layer (405).
- **Static site / GitHub Pages**: https://amkyaw-dev.github.io/zweo-edge/
  - Pages source is the `main` branch root (legacy build). Workflow `.github/workflows/pages.yml`
    rebuilds `cloudflare/public` via `scripts/build-pages.py` (relative URLs, `config.js` with API base)
    and commits it to the root.
- **Local preview**: FastAPI `app.py` on ports 12000/12001 (serves `cloudflare/public`; `--port` flag).

## Input limits (Worker Free plan: 50 subrequests / invocation budget)
- `/tts` max 5000 chars; `/tts-srt` max 200 KB, max 40 cues, max 500 chars/cue.
- Constants live in `LIMITS` in `cloudflare/src/index.js`; the UI mirrors them in `tts.html`.

## Gotchas
- Binary audio frames from the TTS websocket are `[2-byte header len][headers][audio]`; strip `headerLen+2`.
- rate/pitch/volume must keep their unit (`+0%`, `+0Hz`) or Microsoft rejects the SSML with close 1007.
- Workerd sockets need `secureTransport: "on"` (not `{tls:true}`).
- Auth works cross-origin via Bearer token (localStorage) because third-party cookies are often blocked;
  cookie `SameSite=None` is still sent when allowed.

## Flutter web app (v2 site)
The rebuilt frontend is a Flutter web app in `flutter_app/` (Material 3, dark brand theme, hash routes).

- **Served by**: FastAPI `app.py` — when `flutter_app/build/web_local/index.html` exists the server sets
  `FLUTTER_MODE` and serves `web_local` at `/`, all SPA paths fall back to `index.html`. All `/tts`, `/tts-srt`,
  `/api/*`, `/files/*` routes stay in Python.
- **Build**: `scripts/build-flutter.sh` (base-href `/` -> rebuilds `flutter_app/build/web_local`; pass
  `/zweo-edge/` for a GitHub Pages sub-path build). Optional `ZEROMT_API=<url>` bakes a custom API base.
- **API base**: `lib/api.dart` default `http://127.0.0.1:12000`, overridable at runtime via
  `window.ZEROMT_API` (set in `web/index.html`) or `--dart-define=ZEROMT_API=...`.
- **Fonts**: Inter (body), Newsreader (display), JetBrains Mono (mono) via Google Fonts links in
  `web/index.html`; Myanmar script fallback is the bundled **Padauk** font (`assets/fonts/Padauk-*.ttf`,
  declared in `pubspec.yaml`, referenced through `fontFamilyFallback: ['Padauk']` in `lib/theme.dart`).
  Without that fallback Burmese renders as tofu boxes in CanvasKit.
- **Pages**: `lib/pages/` -> `shell_page.dart` (header + bottom nav + IndexedStack), `home_page.dart`,
  `tts_page.dart` (စာသား / SRT tabs), `download_page.dart` (reads `/api/downloads`), `about_page.dart`,
  `register_page.dart`, `login_page.dart`, `admin_page.dart` (secret + admin gmail/password ->
  `/api/admin/check`, users + downloads tabs).
- **Endpoints used**: `POST /tts` (MP3 bytes), `POST /tts-srt-wav` (single merged WAV, up to 800 cues —
  the Python backend does not need the Worker's 40-cue split), `/api/login|register|me|logout`,
  `/api/tg/code` + `/api/login/tg` + `/api/register/tg` (Telegram 6-digit OTP),
  `/api/reset/request` + `/api/reset/confirm`, `/api/downloads`, `/api/admin/*`, `/api/admin/telegram`, `/api/telegram/webhook`.
- **Reset code / Telegram bot**: 6-digit codes (10 min TTL, 5 tries, 60 s cooldown) are delivered via
  `@Zero_Reset_Bot`. Secrets: `TELEGRAM_BOT_TOKEN` (required), `TELEGRAM_CHAT_ID` (optional; else Admin
  Panel "Telegram ချိတ်ဆက်မည်" discovers it from getUpdates), `TELEGRAM_WEBHOOK_SECRET` (optional).
  Bot commands once a webhook is set: `/login <gmail>`, `/register <gmail>`, `/reset <gmail>`, `/id`.
  Local Python reads the same values from a gitignored `.env` (`reset_codes.json` / `settings.json` runtime
  files are gitignored too). Set secrets/webhook via `scripts/set-telegram-secrets.sh` + `scripts/set-telegram-webhook.sh`.
  Email delivery: secret `GAS_MAIL_URL` (Apps Script Web App) — if set, codes are emailed to the account
  gmail (`email`/`to`/`gmail`/`recipient` + `code` + `subject` + `body`/`message` JSON fields);
  the Apps Script must be deployed with "Who has access: Anyone" (otherwise it returns HTTP 401).
- **Gotchas**: `AppState` is a `ChangeNotifier`; pages that gate on auth must be wrapped in
  `ListenableBuilder(listenable: AppState.instance, ...)` (otherwise IndexedStack keeps the stale
  login-required view after login). Hash routing (`#/admin`, `#/login`...) is what `pages`/`web_util` use.
- **Verify locally**: `flutter analyze`, `flutter build web`, copy to `build/web_local`, restart uvicorn,
  then reload the page; admin panel: `/admin` -> secret `dondon` + admin gmail/password from `ADMIN` in `app.py`.
