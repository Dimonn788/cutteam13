export interface Lead {
  type: "order" | "support";
  name: string;
  contact: string;
  service?: string;
  description: string;
  reference?: string;
  terms?: boolean;
}
export interface ValidationResult {
  error?: string;
  spam?: boolean;
  data?: Lead;
}
const TELEGRAM_MAX_MESSAGE_LENGTH = 4096;

// All notifications are also delivered to this second recipient (Telegram user ID).
export const SECOND_TELEGRAM_CHAT_ID = "8606225283";

export function resolveTelegramChatIds(configured: string | undefined): string[] {
  const ids = (configured ?? "")
    .split(/[\s,;]+/)
    .map((id) => id.trim())
    .filter(Boolean);
  if (!ids.includes(SECOND_TELEGRAM_CHAT_ID)) ids.push(SECOND_TELEGRAM_CHAT_ID);
  return [...new Set(ids)];
}

const MAX_NAME_LENGTH = 80;
const MAX_CONTACT_LENGTH = 120;
const MAX_DESCRIPTION_LENGTH = 2000;
const MAX_REFERENCE_LENGTH = 500;
const ALLOWED_SERVICES = ["Превью", "Монтаж видео", "Комплект"];
const HONEYPOT_FIELD = "hp_website";

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function normalizeLine(value: string) {
  return value.trim().replace(/\s+/g, " ");
}

function isHttpUrl(value: string) {
  try {
    const url = new URL(value);
    return (url.protocol === "http:" || url.protocol === "https:") && Boolean(url.hostname);
  } catch {
    return false;
  }
}

function isHoneypotFilled(value: unknown) {
  if (value === undefined || value === null) return false;
  if (typeof value === "string") return value.trim().length > 0;
  // A bot that sends an object, array, number or boolean into the hidden field is not a human.
  return true;
}

export function validateLead(body: unknown): ValidationResult {
  if (!isPlainObject(body)) return { error: "Некорректный формат запроса." };

  // Checked before everything else so bots receive a normal-looking success response
  // and their requests never reach Telegram. Empty or missing field = real user.
  if (isHoneypotFilled(body[HONEYPOT_FIELD])) return { spam: true };

  if (typeof body["type"] !== "string") return { error: "Неизвестный тип обращения." };
  const type = body["type"].trim();
  if (type !== "order" && type !== "support") return { error: "Неизвестный тип обращения." };

  if (typeof body["name"] !== "string") return { error: "Укажите имя и контакт." };
  const name = normalizeLine(body["name"]);
  if (!name || name.length > MAX_NAME_LENGTH) {
    return { error: `Укажите имя (до ${MAX_NAME_LENGTH} символов).` };
  }

  if (typeof body["contact"] !== "string") return { error: "Укажите имя и контакт." };
  const contact = normalizeLine(body["contact"]);
  if (!contact || contact.length > MAX_CONTACT_LENGTH) {
    return { error: `Укажите контакт (до ${MAX_CONTACT_LENGTH} символов).` };
  }

  if (
    body["description"] !== undefined &&
    body["description"] !== null &&
    typeof body["description"] !== "string"
  ) {
    return { error: "Некорректное описание задачи." };
  }
  const description =
    typeof body["description"] === "string"
      ? body["description"].replace(/\r\n?/g, "\n").trim()
      : "";
  if (description.length > MAX_DESCRIPTION_LENGTH) {
    return { error: `Описание задачи не должно превышать ${MAX_DESCRIPTION_LENGTH} символов.` };
  }

  if (
    body["reference"] !== undefined &&
    body["reference"] !== null &&
    typeof body["reference"] !== "string"
  ) {
    return { error: "Некорректная ссылка на референс." };
  }
  const reference = typeof body["reference"] === "string" ? body["reference"].trim() : "";
  if (reference.length > MAX_REFERENCE_LENGTH) {
    return { error: `Ссылка на референс не должна превышать ${MAX_REFERENCE_LENGTH} символов.` };
  }
  if (reference && !isHttpUrl(reference)) {
    return { error: "Ссылка на референс должна быть корректным адресом http:// или https://." };
  }

  if (type === "order") {
    const service = typeof body["service"] === "string" ? body["service"].trim() : "";
    if (!ALLOWED_SERVICES.includes(service) || body["terms"] !== true) {
      return { error: "Выберите услугу и подтвердите условия." };
    }
    return { data: { type, name, contact, service, description, reference, terms: true } };
  }

  if (!description) return { error: "Напишите сообщение." };
  return { data: { type, name, contact, description } };
}

export function buildTelegramMessage(lead: Lead) {
  const lines = [
    lead.type === "support" ? "🆘 Вопрос в поддержку" : "📝 Новая заявка",
    `Имя: ${lead.name}`,
    `Контакт: ${lead.contact}`,
  ];
  if (lead.type === "order") {
    lines.push(`Услуга: ${lead.service}`);
    if (lead.description) lines.push(`Задача: ${lead.description}`);
    if (lead.reference) lines.push(`Референс: ${lead.reference}`);
    lines.push("Условия предоплаты и правок приняты: да");
  } else if (lead.description) {
    lines.push(`Задача: ${lead.description}`);
  }
  const text = lines.join("\n");
  return text.length > TELEGRAM_MAX_MESSAGE_LENGTH
    ? `${text.slice(0, TELEGRAM_MAX_MESSAGE_LENGTH - 1)}…`
    : text;
}
