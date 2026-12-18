#!/usr/bin/env bash
# Zero MT — set Telegram bot credentials + email bridge as Cloudflare Worker secrets.
#
# Requires `npx wrangler login` (Cloudflare account) already done. Each secret
# value is piped to wrangler on stdin so it is not logged by shell history.
#
#   TELEGRAM_BOT_TOKEN='9111327398:AAE...' \
#   GAS_MAIL_URL='https://script.google.com/macros/s/.../exec' \
#   ./scripts/set-telegram-secrets.sh
#
# Secrets set:
#   TELEGRAM_BOT_TOKEN   (required; codes are sent from this bot)
#   GAS_MAIL_URL         (optional; Apps Script Web App that emails the code —
#                         use when you want the code sent to the user's email)
#   TELEGRAM_CHAT_ID     (optional; if unset, Admin Panel "Telegram ချိတ်ဆက်မည်"
#                         discovers the chat id from the bot's /start message)
#   TELEGRAM_WEBHOOK_SECRET (optional; header secret for /api/telegram/webhook)
#
# Delivery: if GAS_MAIL_URL is set the code is emailed to the account gmail;
# otherwise it falls back to Telegram (when a chat id is configured).
set -euo pipefail
cd "$(dirname "$0")/../cloudflare"

TOKEN="${TELEGRAM_BOT_TOKEN:-}"
GAS_URL="${GAS_MAIL_URL:-}"
CHAT_ID="${TELEGRAM_CHAT_ID:-}"
WEBHOOK_SECRET="${TELEGRAM_WEBHOOK_SECRET:-}"

if [ -z "$TOKEN" ] && [ -z "$GAS_URL" ]; then
  echo "usage: TELEGRAM_BOT_TOKEN=... [GAS_MAIL_URL=...] [TELEGRAM_CHAT_ID=...] [TELEGRAM_WEBHOOK_SECRET=...] $0" >&2
  exit 1
fi

if [ -n "$TOKEN" ]; then
  printf '%s' "$TOKEN" | npx wrangler secret put TELEGRAM_BOT_TOKEN --name zero
fi
if [ -n "$GAS_URL" ]; then
  printf '%s' "$GAS_URL" | npx wrangler secret put GAS_MAIL_URL --name zero
fi
if [ -n "$CHAT_ID" ]; then
  printf '%s' "$CHAT_ID" | npx wrangler secret put TELEGRAM_CHAT_ID --name zero
fi
if [ -n "$WEBHOOK_SECRET" ]; then
  printf '%s' "$WEBHOOK_SECRET" | npx wrangler secret put TELEGRAM_WEBHOOK_SECRET --name zero
fi

echo "Secrets updated. Then point the bot at the Worker:"
echo "  TELEGRAM_BOT_TOKEN='...' TELEGRAM_WEBHOOK_SECRET='...' WORKER_URL='https://zero.amkyaw-dev.workers.dev' ./scripts/set-telegram-webhook.sh"