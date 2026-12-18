#!/usr/bin/env bash
# Zero MT — point @Zero_Reset_Bot at the Worker's /api/telegram/webhook so the
# bot can reply with 6-digit codes for /login, /register and /reset.
#
#   TELEGRAM_BOT_TOKEN='9111327398:AAE...' \
#   TELEGRAM_WEBHOOK_SECRET='<same value as the Worker secret>' \
#   WORKER_URL='https://zero.amkyaw-dev.workers.dev' \
#   ./scripts/set-telegram-webhook.sh
set -euo pipefail

TOKEN="${TELEGRAM_BOT_TOKEN:-}"
URL="${WORKER_URL:-}"
SECRET="${TELEGRAM_WEBHOOK_SECRET:-}"

if [ -z "$TOKEN" ] || [ -z "$URL" ]; then
  echo "usage: TELEGRAM_BOT_TOKEN=... WORKER_URL=... [TELEGRAM_WEBHOOK_SECRET=...] $0" >&2
  exit 1
fi

curl -s -X POST "https://api.telegram.org/bot$TOKEN/setWebhook" \
  --data-urlencode "url=$URL/api/telegram/webhook" \
  --data-urlencode 'allowed_updates=["message"]' \
  ${SECRET:+--data-urlencode "secret_token=$SECRET"}
echo