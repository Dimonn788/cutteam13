# CutTeam13

Одностраничный сайт студии превью и монтажа видео. Исходные разметка, стили и изображения сохранены; заявки и вопросы из форм уходят в Telegram через серверный маршрут `POST /api/lead`.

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

## API

- `POST /api/lead` — заявки и вопросы в поддержку. Поля проверяются на сервере, honeypot `hp_website` отсекает ботов без отправки в Telegram.
- `GET /api/health` — проверка живости сервера.

## Структура

- `src/lib/site-markup.html`, `src/lib/site-behavior.js`, `src/styles.css` — исходная вёрстка, поведение и стили лендинга.
- `public/works/*.svg` — демонстрационные превью работ.
- `src/routes/` — страницы и серверные маршруты TanStack Start.
- `src/lib/leads.ts`, `src/lib/leads.server.ts` — валидация заявок и отправка в Telegram.
- `src/server.ts`, `src/start.ts` — серверная обёртка и middleware.
