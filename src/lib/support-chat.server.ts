import { createHash, randomBytes } from "node:crypto";

import { fetchTelegramUpdates, getTelegramConfig, sendTelegramText } from "./telegram.server";

export const SUPPORT_CHAT_COOKIE = "cutteam13_support";
const PROJECT_NAME = "cutteam13";
const COOKIE_MAX_AGE_SECONDS = 60 * 60 * 24 * 30;
const CONVERSATION_TTL_MS = 1000 * 60 * 60 * 24 * 7;
const MAX_CONVERSATIONS = 1000;
const MAX_MESSAGES_PER_CONVERSATION = 200;
const MAX_MESSAGE_LENGTH = 2000;
const MAX_BODY_BYTES = 8 * 1024;
const CONVERSATION_ID_PATTERN = /^[a-f0-9]{16,32}$/;

export type SupportMessageRole = "visitor" | "support";

export interface SupportMessage {
  id: string;
  role: SupportMessageRole;
  text: string;
  createdAt: string;
}

export interface SupportConversationView {
  id: string;
  createdAt: string;
  messages: SupportMessage[];
}

interface StoredConversation {
  id: string;
  createdAt: number;
  updatedAt: number;
  ipKey: string | null;
  messages: SupportMessage[];
  telegramMessageIds: Record<string, number>;
}

interface SupportStore {
  conversations: Map<string, StoredConversation>;
  byIp: Map<string, string>;
  threads: Map<string, string>;
  updateOffset: number;
}

function getStore(): SupportStore {
  const globalStore = globalThis as typeof globalThis & {
    __cutteam13SupportStore?: SupportStore;
  };
  return (globalStore.__cutteam13SupportStore ??= {
    conversations: new Map(),
    byIp: new Map(),
    threads: new Map(),
    updateOffset: 0,
  });
}

export function resetSupportChatStore() {
  const store = getStore();
  store.conversations.clear();
  store.byIp.clear();
  store.threads.clear();
  store.updateOffset = 0;
}

function jsonResponse(body: object, status = 200, cookie?: string) {
  const headers: Record<string, string> = {
    "Cache-Control": "no-store",
    "X-Content-Type-Options": "nosniff",
  };
  if (cookie) headers["Set-Cookie"] = cookie;
  return Response.json(body, { status, headers });
}

export function supportChatMethodNotAllowed() {
  return Response.json(
    { error: "Метод не поддерживается." },
    { status: 405, headers: { Allow: "GET, POST" } },
  );
}

function removeConversation(store: SupportStore, conversation: StoredConversation) {
  store.conversations.delete(conversation.id);
  if (conversation.ipKey && store.byIp.get(conversation.ipKey) === conversation.id) {
    store.byIp.delete(conversation.ipKey);
  }
  for (const [key, conversationId] of store.threads) {
    if (conversationId === conversation.id) store.threads.delete(key);
  }
}

function purgeExpired(now: number) {
  const store = getStore();
  for (const conversation of store.conversations.values()) {
    if (now - conversation.updatedAt > CONVERSATION_TTL_MS) {
      removeConversation(store, conversation);
    }
  }
  if (store.conversations.size <= MAX_CONVERSATIONS) return;
  const oldest = [...store.conversations.values()].sort((a, b) => a.updatedAt - b.updatedAt);
  const excess = store.conversations.size - MAX_CONVERSATIONS;
  for (let index = 0; index < excess; index++) {
    const conversation = oldest[index];
    if (!conversation) break;
    removeConversation(store, conversation);
  }
}

function parseCookies(header: string | null): Record<string, string> {
  const result: Record<string, string> = {};
  if (!header) return result;
  for (const part of header.split(";")) {
    const separator = part.indexOf("=");
    if (separator < 0) continue;
    const name = part.slice(0, separator).trim();
    const value = part.slice(separator + 1).trim();
    if (!name) continue;
    try {
      result[name] = decodeURIComponent(value);
    } catch {
      result[name] = value;
    }
  }
  return result;
}

function isSecureRequest(request: Request) {
  const forwardedProto = request.headers
    .get("x-forwarded-proto")
    ?.split(",")[0]
    ?.trim()
    .toLowerCase();
  return forwardedProto === "https" || new URL(request.url).protocol === "https:";
}

function buildCookie(conversationId: string, request: Request) {
  const parts = [
    `${SUPPORT_CHAT_COOKIE}=${conversationId}`,
    "Path=/",
    "HttpOnly",
    "SameSite=Lax",
    `Max-Age=${COOKIE_MAX_AGE_SECONDS}`,
  ];
  if (isSecureRequest(request)) parts.push("Secure");
  return parts.join("; ");
}

function getClientIp(request: Request) {
  const realIp = request.headers.get("x-real-ip")?.trim();
  if (realIp) return realIp;
  const forwarded = request.headers.get("x-forwarded-for");
  if (forwarded) {
    const parts = forwarded
      .split(",")
      .map((part) => part.trim())
      .filter(Boolean);
    const last = parts.at(-1);
    if (last) return last;
  }
  return request.headers.get("cf-connecting-ip")?.trim() ?? "";
}

function getIpKey(request: Request): string | null {
  const ip = getClientIp(request);
  if (!ip) return null;
  return createHash("sha256").update(`cutteam13:${ip}`).digest("hex").slice(0, 32);
}

function resolveConversation(request: Request) {
  const now = Date.now();
  purgeExpired(now);
  const store = getStore();
  const cookies = parseCookies(request.headers.get("cookie"));
  const cookieId = cookies[SUPPORT_CHAT_COOKIE];
  const validCookieId = cookieId && CONVERSATION_ID_PATTERN.test(cookieId) ? cookieId : null;
  const ipKey = getIpKey(request);

  let conversation: StoredConversation | undefined;
  if (validCookieId) conversation = store.conversations.get(validCookieId);
  if (!conversation && ipKey) {
    const ipConversationId = store.byIp.get(ipKey);
    if (ipConversationId) conversation = store.conversations.get(ipConversationId);
  }
  if (!conversation) {
    const id = validCookieId ?? randomBytes(8).toString("hex");
    conversation = {
      id,
      createdAt: now,
      updatedAt: now,
      ipKey,
      messages: [],
      telegramMessageIds: {},
    };
    store.conversations.set(id, conversation);
  }
  conversation.updatedAt = now;
  if (ipKey) {
    conversation.ipKey = ipKey;
    store.byIp.set(ipKey, conversation.id);
  }
  return { conversation, cookie: buildCookie(conversation.id, request) };
}

function serializeConversation(conversation: StoredConversation): SupportConversationView {
  return {
    id: conversation.id,
    createdAt: new Date(conversation.createdAt).toISOString(),
    messages: conversation.messages.map((message) => ({ ...message })),
  };
}

async function readJsonBody(
  request: Request,
): Promise<{ body?: unknown; error?: string; status?: number }> {
  const contentType = request.headers.get("content-type") ?? "";
  if (!contentType.toLowerCase().startsWith("application/json")) {
    return { error: "Неподдерживаемая кодировка запроса.", status: 415 };
  }
  if (/charset=/i.test(contentType) && !/charset=["']?utf-8["']?(?:;|$)/i.test(contentType)) {
    return { error: "Неподдерживаемая кодировка запроса.", status: 415 };
  }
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
        if (bytes > MAX_BODY_BYTES) {
          await reader.cancel();
          return { error: "Слишком большой запрос.", status: 413 };
        }
        raw += decoder.decode(chunk.value, { stream: true });
      }
      raw += decoder.decode();
    }
  } catch {
    return { error: "Некорректный запрос.", status: 400 };
  }
  try {
    return { body: JSON.parse(raw) };
  } catch {
    return { error: "Некорректный JSON в запросе.", status: 400 };
  }
}

function validateMessage(body: unknown): { text?: string; error?: string } {
  if (body === null || typeof body !== "object" || Array.isArray(body)) {
    return { error: "Некорректный формат запроса." };
  }
  const rawText = (body as Record<string, unknown>)["text"];
  if (typeof rawText !== "string") return { error: "Напишите сообщение." };
  const text = rawText.replace(/\r\n?/g, "\n").trim();
  if (!text) return { error: "Напишите сообщение." };
  if (text.length > MAX_MESSAGE_LENGTH) {
    return { error: `Сообщение не должно превышать ${MAX_MESSAGE_LENGTH} символов.` };
  }
  return { text };
}

function buildSupportTelegramText(conversationId: string, text: string) {
  return [
    "💬 Сообщение в поддержку",
    `Проект: ${PROJECT_NAME}`,
    `Чат: #${conversationId.slice(0, 8)}`,
    `Сообщение: ${text}`,
    "↩️ Ответьте на это сообщение в Telegram, чтобы ответ появился в чате на сайте.",
  ].join("\n");
}

let syncInFlight = false;

export async function syncTelegramReplies(): Promise<void> {
  if (syncInFlight) return;
  const config = getTelegramConfig();
  const store = getStore();
  if (!config || store.threads.size === 0) return;
  syncInFlight = true;
  try {
    const updates = await fetchTelegramUpdates(config.token, store.updateOffset);
    for (const update of updates) {
      if (typeof update.update_id === "number") {
        store.updateOffset = Math.max(store.updateOffset, update.update_id + 1);
      }
      const message = update.message;
      if (!message || typeof message.text !== "string") continue;
      const chatId = message.chat?.id !== undefined ? String(message.chat.id) : "";
      const replyToMessageId = message.reply_to_message?.message_id;
      if (!chatId || typeof replyToMessageId !== "number") continue;
      if (!config.chatIds.includes(chatId)) continue;
      const conversationId = store.threads.get(`${chatId}:${replyToMessageId}`);
      if (!conversationId) continue;
      const conversation = store.conversations.get(conversationId);
      if (!conversation) continue;
      const text = message.text.replace(/\r\n?/g, "\n").trim().slice(0, MAX_MESSAGE_LENGTH);
      if (!text) continue;
      const messageId = `tg-${update.update_id}`;
      if (conversation.messages.some((item) => item.id === messageId)) continue;
      conversation.messages.push({
        id: messageId,
        role: "support",
        text,
        createdAt:
          typeof message.date === "number"
            ? new Date(message.date * 1000).toISOString()
            : new Date().toISOString(),
      });
      if (conversation.messages.length > MAX_MESSAGES_PER_CONVERSATION) {
        conversation.messages.splice(
          0,
          conversation.messages.length - MAX_MESSAGES_PER_CONVERSATION,
        );
      }
      conversation.updatedAt = Date.now();
    }
  } catch {
    /* Telegram polling errors must not break the chat. */
  } finally {
    syncInFlight = false;
  }
}

export async function handleSupportChatRequest(request: Request): Promise<Response> {
  if (request.method === "GET") {
    void syncTelegramReplies();
    const { conversation, cookie } = resolveConversation(request);
    return jsonResponse(
      { ok: true, conversation: serializeConversation(conversation) },
      200,
      cookie,
    );
  }
  if (request.method !== "POST") return supportChatMethodNotAllowed();

  const parsed = await readJsonBody(request);
  if (parsed.error || parsed.status) {
    return jsonResponse({ error: parsed.error ?? "Некорректный запрос." }, parsed.status ?? 400);
  }
  const validated = validateMessage(parsed.body);
  if (!validated.text)
    return jsonResponse({ error: validated.error ?? "Напишите сообщение." }, 400);

  if (!getTelegramConfig()) {
    return jsonResponse(
      { error: "Сервис поддержки ещё не настроен. Напишите менеджеру в Telegram." },
      503,
    );
  }

  const { conversation, cookie } = resolveConversation(request);
  const results = await sendTelegramText(
    buildSupportTelegramText(conversation.id, validated.text),
    conversation.telegramMessageIds,
  );
  const store = getStore();
  let delivered = 0;
  for (const outcome of results) {
    if (outcome.ok) {
      delivered++;
      if (outcome.messageId) {
        store.threads.set(`${outcome.chatId}:${outcome.messageId}`, conversation.id);
        if (!conversation.telegramMessageIds[outcome.chatId] || outcome.replyAnchorReset) {
          conversation.telegramMessageIds[outcome.chatId] = outcome.messageId;
        }
      }
      continue;
    }
    console.error(`Telegram delivery failed for chat ${outcome.chatId}:`, outcome.error);
  }
  if (delivered === 0) {
    return jsonResponse(
      { error: "Не получилось отправить сообщение. Попробуйте позже или напишите в Telegram." },
      502,
      cookie,
    );
  }

  conversation.messages.push({
    id: randomBytes(8).toString("hex"),
    role: "visitor",
    text: validated.text,
    createdAt: new Date().toISOString(),
  });
  if (conversation.messages.length > MAX_MESSAGES_PER_CONVERSATION) {
    conversation.messages.splice(0, conversation.messages.length - MAX_MESSAGES_PER_CONVERSATION);
  }
  conversation.updatedAt = Date.now();
  return jsonResponse({ ok: true, conversation: serializeConversation(conversation) }, 200, cookie);
}
