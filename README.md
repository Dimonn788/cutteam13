# CutTeam13

Одностраничный сайт студии превью и монтажа видео. Исходные разметка, стили и изображения сохранены; заявка из формы уходит в Telegram через `POST /api/lead`, а поддержка работает через встроенный чат.

## Стек

- TanStack Start + TanStack Router
- React 19 и TypeScript
- Vite 8 и Nitro (Node-сервер)
- Vitest и Testing Library

## Локальный запуск

Требуется Node.js 22.9+.

```sh
npm install
cp .env.example .env
npm run dev
```

Заполните `.env`:

- `TELEGRAM_BOT_TOKEN` — токен бота из @BotFather.
- `TELEGRAM_CHAT_ID` — chat ID основного получателя (можно несколько ID через запятую) или `TELEGRAM_CHAT_IDS` для списка.
- Уведомления всегда дополнительно отправляются второму получателю с ID `8606225283`. Чтобы Telegram доставлял ему сообщения, он должен запустить бота (нажать `/start`).
- `TELEGRAM_API_BASE` — необязательный адрес Telegram Bot API (по умолчанию `https://api.telegram.org`).

Если хотя бы один получатель принял сообщение, заявка считается доставленной; ошибки по остальным получателям пишутся в серверный лог.

## Скрипты

```sh
npm run dev        # локальная разработка
npm run build      # production-сборка в .output
npm run start      # запуск собранного Node-сервера (.output/server/index.mjs)
npm test           # тесты
npm run typecheck  # проверка типов
npm run lint       # ESLint
```

## Чат поддержки

- Кнопка чата находится в правом нижнем углу; история переписки привязана к посетителю через HttpOnly-cookie `cutteam13_support` (30 дней) или, если cookie не приходят, через IP (`X-Real-IP` / последний адрес `X-Forwarded-For`).
- Каждое сообщение отправляется получателям в Telegram с номером чата; сообщения одного чата группируются ответами к первому сообщению.
- Чтобы ответить клиенту, ответьте (Reply) в Telegram на сообщение бота — ответ появится в чате на сайте. Для этого бот не должен иметь настроенный webhook (используется `getUpdates`).
- История хранится в памяти серверного процесса и сбрасывается при перезапуске/деплое.

## API

- `POST /api/lead` — заявки и вопросы в поддержку. Поля проверяются на сервере, honeypot `hp_website` отсекает ботов без отправки в Telegram.
- `GET /api/support/chat` — получить историю чата (создаёт чат и cookie при первом обращении).
- `POST /api/support/chat` — отправить сообщение `{ "text": "..." }` в поддержку.
- `GET /api/health` — проверка живости сервера.

## Структура

- `src/lib/site-markup.html`, `src/lib/site-behavior.js`, `src/styles.css` — исходная вёрстка, поведение и стили лендинга.
- `public/works/*.svg` — демонстрационные превью работ.
- `src/routes/` — страницы и серверные маршруты TanStack Start.
- `src/lib/leads.ts`, `src/lib/leads.server.ts` — валидация заявок и отправка в Telegram.
- `src/server.ts`, `src/start.ts` — серверная обёртка и middleware.
