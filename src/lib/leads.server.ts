import { validateLead, buildTelegramMessage, resolveTelegramChatIds } from "./leads";

const TELEGRAM_API_BASE = "https://api.telegram.org";
const TELEGRAM_TIMEOUT_MS = 10_000;

const reply = (body: object, status = 200) =>
  Response.json(body, {
    status,
    headers: { "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" },
  });
export function methodNotAllowed() {
  return Response.json(
    { error: "Метод не поддерживается." },
    { status: 405, headers: { Allow: "POST" } },
  );
}

function telegramApiBase() {
  return (process.env["TELEGRAM_API_BASE"] || TELEGRAM_API_BASE).replace(/\/+$/, "");
}

async function sendTelegramMessage(token: string, chatId: string, text: string): Promise<void> {
  const response = await fetch(`${telegramApiBase()}/bot${token}/sendMessage`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ chat_id: chatId, text, disable_web_page_preview: true }),
    signal: AbortSignal.timeout(TELEGRAM_TIMEOUT_MS),
  });
  if (!response.ok) {
    const details = await response.text().catch(() => "");
    throw new Error(
      `Telegram API rejected chat ${chatId} (status ${response.status})${details ? `: ${details.slice(0, 200)}` : ""}`,
    );
  }
  const delivered = (await response.json().catch(() => null)) as { ok?: boolean } | null;
  if (delivered?.ok !== true) throw new Error(`Telegram API returned ok=false for chat ${chatId}`);
}

export async function handleLead(request: Request): Promise<Response> {
  // Don't compare Origin with request.url: behind a reverse proxy (Layero) the request URL
  // is the internal container address while Origin is the public site. Cross-origin browser
  // JSON posts are still blocked by the JSON content-type check below and the lack of CORS headers.
  const contentType = request.headers.get("content-type") ?? "";
  if (!contentType.toLowerCase().startsWith("application/json"))
    return reply({ error: "Неподдерживаемая кодировка запроса." }, 415);
  if (/charset=/i.test(contentType) && !/charset=["']?utf-8["']?(?:;|$)/i.test(contentType))
    return reply({ error: "Неподдерживаемая кодировка запроса." }, 415);
  let raw = "";
  try {
    const reader = request.body?.getReader();
    if (reader) {
      let bytes = 0;
      const decoder = new TextDecoder();
      while (true) {
        const chunk = await reader.read();
        if (chunk.done) break;
        bytes += chunk.value.byteLength;
        if (bytes > 20 * 1024) {
          await reader.cancel();
          return reply({ error: "Слишком большой запрос." }, 413);
        }
        raw += decoder.decode(chunk.value, { stream: true });
      }
      raw += decoder.decode();
    }
  } catch {
    return reply({ error: "Некорректный запрос." }, 400);
  }
  let body: unknown;
  try {
    body = JSON.parse(raw);
  } catch {
    return reply({ error: "Некорректный JSON в запросе." }, 400);
  }
  const result = validateLead(body);
  if (result.error) return reply({ error: result.error }, 400);
  if (result.spam) return reply({ ok: true });
  if (!result.data) return reply({ error: "Некорректный запрос." }, 400);

  const token = (process.env["TELEGRAM_BOT_TOKEN"] ?? "").trim();
  const configuredChatIds = [process.env["TELEGRAM_CHAT_IDS"], process.env["TELEGRAM_CHAT_ID"]]
    .map((value) => (value ?? "").trim())
    .filter(Boolean)
    .join(",");
  if (!token || !configuredChatIds)
    return reply({ error: "Сервис заявок ещё не настроен. Напишите нам в Telegram." }, 503);

  const chatIds = resolveTelegramChatIds(configuredChatIds);
  const text = buildTelegramMessage(result.data);
  const results = await Promise.allSettled(
    chatIds.map((chatId) => sendTelegramMessage(token, chatId, text)),
  );
  let delivered = 0;
  for (let index = 0; index < results.length; index++) {
    const outcome = results[index];
    if (!outcome) continue;
    if (outcome.status === "fulfilled") {
      delivered++;
      continue;
    }
    const reason = outcome.reason;
    console.error(
      `Telegram delivery failed for chat ${chatIds[index]}:`,
      reason instanceof Error ? reason.message : reason,
    );
  }
  if (delivered === 0)
    return reply({ error: "Не получилось доставить сообщение. Попробуйте позже." }, 502);
  return reply({ ok: true });
}
