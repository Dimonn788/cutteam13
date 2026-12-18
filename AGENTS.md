## Project architecture

- Preserve the imported one-page markup and CSS; initialize its isolated browser interactions from a React effect with teardown so the source design stays exact.
- Serve the original lead and health URLs (`POST /api/lead`, `GET /api/health`) through TanStack server routes; Telegram credentials remain server-only and delivery uses the Telegram Bot API directly.
- Lead notifications are delivered to the chat IDs from `TELEGRAM_CHAT_IDS` / `TELEGRAM_CHAT_ID` and also to the built-in second recipient `8606225283`.
- Support chat conversations are bound to visitors by the `cutteam13_support` HttpOnly cookie or by IP fallback; history lives in server memory, and replies made with Telegram Reply become `support` messages in the matching chat.
