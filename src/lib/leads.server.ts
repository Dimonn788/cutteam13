import { validateLead, buildTelegramMessage } from "./leads";
import { getTelegramConfig, sendTelegramText } from "./telegram.server";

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

  if (!getTelegramConfig())
    return reply({ error: "Сервис заявок ещё не настроен. Напишите нам в Telegram." }, 503);

  const results = await sendTelegramText(buildTelegramMessage(result.data));
  let delivered = 0;
  for (const outcome of results) {
    if (outcome.ok) {
      delivered++;
      continue;
    }
    console.error(`Telegram delivery failed for chat ${outcome.chatId}:`, outcome.error);
  }
  if (delivered === 0)
    return reply({ error: "Не получилось доставить сообщение. Попробуйте позже." }, 502);
  return reply({ ok: true });
}
