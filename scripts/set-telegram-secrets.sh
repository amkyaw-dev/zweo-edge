#!/usr/bin/env bash
# Zero MT — set Telegram bot credentials as Cloudflare Worker secrets.
#
# Requires `npx wrangler login` (Cloudflare account) already done, and the
# Telegram bot token. The secret value is piped to wrangler on stdin so it is
# not logged by shell history.
#
#   TELEGRAM_BOT_TOKEN='9111327398:AAE...' ./scripts/set-telegram-secrets.sh
#   TELEGRAM_CHAT_ID='<your chat id>' TELEGRAM_BOT_TOKEN=... ./scripts/set-telegram-secrets.sh
#
# Secrets set:
#   TELEGRAM_BOT_TOKEN   (required; codes are sent from this bot)
#   TELEGRAM_CHAT_ID     (optional; if unset, Admin Panel "Telegram ချိတ်ဆက်မည်"
#                         discovers the chat id from the bot's /start message)
#   TELEGRAM_WEBHOOK_SECRET (optional; header secret for /api/telegram/webhook)
set -euo pipefail
cd "$(dirname "$0")/../cloudflare"

TOKEN="${TELEGRAM_BOT_TOKEN:-}"
CHAT_ID="${TELEGRAM_CHAT_ID:-}"
WEBHOOK_SECRET="${TELEGRAM_WEBHOOK_SECRET:-}"

if [ -z "$TOKEN" ]; then
  echo "usage: TELEGRAM_BOT_TOKEN=... [TELEGRAM_CHAT_ID=...] [TELEGRAM_WEBHOOK_SECRET=...] $0" >&2
  exit 1
fi

printf '%s' "$TOKEN" | npx wrangler secret put TELEGRAM_BOT_TOKEN --name zero
if [ -n "$CHAT_ID" ]; then
  printf '%s' "$CHAT_ID" | npx wrangler secret put TELEGRAM_CHAT_ID --name zero
fi
if [ -n "$WEBHOOK_SECRET" ]; then
  printf '%s' "$WEBHOOK_SECRET" | npx wrangler secret put TELEGRAM_WEBHOOK_SECRET --name zero
fi

echo "Secrets updated. Then point the bot at the Worker:"
echo "  TELEGRAM_BOT_TOKEN='...' TELEGRAM_WEBHOOK_SECRET='...' WORKER_URL='https://zero.amkyaw-dev.workers.dev' ./scripts/set-telegram-webhook.sh"