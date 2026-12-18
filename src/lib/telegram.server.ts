import { resolveTelegramChatIds } from "./leads";

const TELEGRAM_API_BASE = "https://api.telegram.org";
const TELEGRAM_TIMEOUT_MS = 10_000;

export interface TelegramConfig {
  token: string;
  chatIds: string[];
}

export interface TelegramSendResult {
  chatId: string;
  ok: boolean;
  messageId?: number;
  error?: string;
}

export function getTelegramConfig(): TelegramConfig | null {
  const token = (process.env["TELEGRAM_BOT_TOKEN"] ?? "").trim();
  const configuredChatIds = [process.env["TELEGRAM_CHAT_IDS"], process.env["TELEGRAM_CHAT_ID"]]
    .map((value) => (value ?? "").trim())
    .filter(Boolean)
    .join(",");
  if (!token || !configuredChatIds) return null;
  return { token, chatIds: resolveTelegramChatIds(configuredChatIds) };
}

function telegramApiBase() {
  return (process.env["TELEGRAM_API_BASE"] || TELEGRAM_API_BASE).replace(/\/+$/, "");
}

export interface TelegramUpdate {
  update_id: number;
  message?: {
    message_id?: number;
    date?: number;
    text?: string;
    chat?: { id?: number | string };
    reply_to_message?: { message_id?: number };
  };
}

export async function fetchTelegramUpdates(
  token: string,
  offset: number,
): Promise<TelegramUpdate[]> {
  const url = `${telegramApiBase()}/bot${token}/getUpdates?timeout=0&offset=${offset}&allowed_updates=${encodeURIComponent(JSON.stringify(["message"]))}`;
  const response = await fetch(url, { method: "GET", signal: AbortSignal.timeout(3000) });
  if (!response.ok) return [];
  const data = (await response.json().catch(() => null)) as {
    ok?: boolean;
    result?: TelegramUpdate[];
  } | null;
  return data?.ok === true && Array.isArray(data.result) ? data.result : [];
}

export async function sendTelegramText(
  text: string,
  replyTo?: Record<string, number>,
): Promise<TelegramSendResult[]> {
  const config = getTelegramConfig();
  if (!config) return [];
  return Promise.all(
    config.chatIds.map(async (chatId): Promise<TelegramSendResult> => {
      try {
        const payload: Record<string, unknown> = {
          chat_id: chatId,
          text,
          disable_web_page_preview: true,
        };
        const replyToMessageId = replyTo?.[chatId];
        if (replyToMessageId) payload["reply_to_message_id"] = replyToMessageId;
        const response = await fetch(`${telegramApiBase()}/bot${config.token}/sendMessage`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
          signal: AbortSignal.timeout(TELEGRAM_TIMEOUT_MS),
        });
        if (!response.ok) {
          const details = await response.text().catch(() => "");
          throw new Error(
            `Telegram API rejected chat ${chatId} (status ${response.status})${details ? `: ${details.slice(0, 200)}` : ""}`,
          );
        }
        const delivered = (await response.json().catch(() => null)) as {
          ok?: boolean;
          result?: { message_id?: number };
        } | null;
        if (delivered?.ok !== true) {
          throw new Error(`Telegram API returned ok=false for chat ${chatId}`);
        }
        const messageId = delivered.result?.message_id;
        return {
          chatId,
          ok: true,
          ...(typeof messageId === "number" ? { messageId } : {}),
        };
      } catch (error) {
        return {
          chatId,
          ok: false,
          error: error instanceof Error ? error.message : String(error),
        };
      }
    }),
  );
}
