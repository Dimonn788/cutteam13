import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  handleSupportChatRequest,
  resetSupportChatStore,
  SUPPORT_CHAT_COOKIE,
  syncTelegramReplies,
} from "../lib/support-chat.server";

type FetchArgs = [input: RequestInfo | URL, init?: RequestInit];

interface ChatResponse {
  ok?: boolean;
  error?: string;
  conversation?: {
    id: string;
    createdAt: string;
    messages: Array<{ id: string; role: string; text: string; createdAt: string }>;
  };
}

function makeRequest(
  method: "GET" | "POST",
  options: { cookie?: string; ip?: string; body?: unknown; headers?: Record<string, string> } = {},
) {
  const headers: Record<string, string> = { ...options.headers };
  if (options.cookie) headers["cookie"] = options.cookie;
  if (options.ip) headers["x-real-ip"] = options.ip;
  if (options.body !== undefined) headers["content-type"] = "application/json; charset=utf-8";
  return new Request("http://localhost:3000/api/support/chat", {
    method,
    headers,
    ...(options.body !== undefined ? { body: JSON.stringify(options.body) } : {}),
  });
}

function cookiePair(setCookie: string | null) {
  if (!setCookie) throw new Error("Missing Set-Cookie header");
  return setCookie.split(";")[0] ?? "";
}

function mockTelegram(handler?: (url: string, init?: RequestInit) => Promise<Response>) {
  let nextMessageId = 100;
  const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    if (handler) return handler(String(input), init);
    nextMessageId++;
    return Response.json({ ok: true, result: { message_id: nextMessageId } });
  });
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

function sentMessages(fetchMock: ReturnType<typeof mockTelegram>) {
  return (fetchMock.mock.calls as FetchArgs[]).map(([url, init]) => ({
    url: String(url),
    body: JSON.parse(String(init?.body)) as {
      chat_id: string;
      text: string;
      reply_to_message_id?: number;
    },
  }));
}

describe("Support chat API", () => {
  beforeEach(() => {
    resetSupportChatStore();
    vi.stubEnv("TELEGRAM_BOT_TOKEN", "TEST_TOKEN");
    vi.stubEnv("TELEGRAM_CHAT_ID", "111");
    vi.stubEnv("TELEGRAM_CHAT_IDS", "");
    vi.stubEnv("TELEGRAM_API_BASE", "https://telegram.test");
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("creates a conversation and stores it in an HttpOnly cookie", async () => {
    const response = await handleSupportChatRequest(makeRequest("GET", { ip: "203.0.113.10" }));
    expect(response.status).toBe(200);
    const setCookie = response.headers.get("set-cookie");
    expect(setCookie).toContain(`${SUPPORT_CHAT_COOKIE}=`);
    expect(setCookie).toContain("Path=/");
    expect(setCookie).toContain("HttpOnly");
    expect(setCookie).toContain("SameSite=Lax");
    expect(setCookie).toContain("Max-Age=");
    expect(setCookie).not.toContain("Secure");

    const body = (await response.json()) as ChatResponse;
    expect(body.ok).toBe(true);
    expect(body.conversation?.id).toMatch(/^[a-f0-9]{16}$/);
    expect(body.conversation?.messages).toEqual([]);
  });

  it("marks the cookie Secure behind an HTTPS proxy", async () => {
    const response = await handleSupportChatRequest(
      makeRequest("GET", { ip: "203.0.113.12", headers: { "x-forwarded-proto": "https" } }),
    );
    expect(response.headers.get("set-cookie")).toContain("Secure");
  });

  it("keeps the conversation bound to the cookie even when the IP changes", async () => {
    const firstGet = await handleSupportChatRequest(makeRequest("GET", { ip: "203.0.113.11" }));
    const cookie = cookiePair(firstGet.headers.get("set-cookie"));
    const conversationId = ((await firstGet.json()) as ChatResponse).conversation?.id;
    const fetchMock = mockTelegram();

    const firstPost = await handleSupportChatRequest(
      makeRequest("POST", { cookie, ip: "203.0.113.11", body: { text: "Привет" } }),
    );
    expect(firstPost.status).toBe(200);
    const firstBody = (await firstPost.json()) as ChatResponse;
    expect(firstBody.conversation?.id).toBe(conversationId);
    expect(firstBody.conversation?.messages).toHaveLength(1);
    expect(firstBody.conversation?.messages[0]).toMatchObject({ role: "visitor", text: "Привет" });

    let calls = sentMessages(fetchMock);
    expect(calls.map((call) => call.body.chat_id)).toEqual(["111", "8606225283"]);
    expect(calls[0]?.url).toBe("https://telegram.test/botTEST_TOKEN/sendMessage");
    expect(calls[0]?.body.text).toContain("Привет");
    expect(calls[0]?.body.text).toContain("Чат: #");
    expect(calls[0]?.body.reply_to_message_id).toBeUndefined();

    const secondPost = await handleSupportChatRequest(
      makeRequest("POST", { cookie, ip: "198.51.100.77", body: { text: "Второе сообщение" } }),
    );
    expect(secondPost.status).toBe(200);
    const secondBody = (await secondPost.json()) as ChatResponse;
    expect(secondBody.conversation?.id).toBe(conversationId);
    expect(secondBody.conversation?.messages.map((message) => message.text)).toEqual([
      "Привет",
      "Второе сообщение",
    ]);

    calls = sentMessages(fetchMock);
    expect(calls).toHaveLength(4);
    expect(calls[2]?.body.reply_to_message_id).toBe(101);
    expect(calls[3]?.body.reply_to_message_id).toBe(102);
  });

  it("resets a stale Telegram reply anchor and still delivers the message", async () => {
    let chat111InitialSent = false;
    const fetchMock = vi.fn(async (_input: RequestInfo | URL, init?: RequestInit) => {
      const body = JSON.parse(String(init?.body)) as {
        chat_id: string;
        reply_to_message_id?: number;
      };
      if (body.chat_id === "111") {
        if (body.reply_to_message_id === 101) {
          return new Response(
            JSON.stringify({
              ok: false,
              error_code: 400,
              description: "Bad Request: message to be replied not found",
            }),
            { status: 400, headers: { "content-type": "application/json" } },
          );
        }
        if (body.reply_to_message_id === 301) {
          return Response.json({ ok: true, result: { message_id: 401 } });
        }
        if (!body.reply_to_message_id) {
          const id = chat111InitialSent ? 301 : 101;
          chat111InitialSent = true;
          return Response.json({ ok: true, result: { message_id: id } });
        }
        throw new Error(`Unexpected chat 111 payload: ${JSON.stringify(body)}`);
      }
      if (body.chat_id === "8606225283") {
        if (!body.reply_to_message_id)
          return Response.json({ ok: true, result: { message_id: 102 } });
        if (body.reply_to_message_id === 102) {
          return Response.json({ ok: true, result: { message_id: 202 } });
        }
        throw new Error(`Unexpected chat 8606225283 payload: ${JSON.stringify(body)}`);
      }
      throw new Error(`Unexpected chat: ${body.chat_id}`);
    });
    vi.stubGlobal("fetch", fetchMock);

    const cookie = cookiePair(
      (await handleSupportChatRequest(makeRequest("GET", { ip: "203.0.113.15" }))).headers.get(
        "set-cookie",
      ),
    );
    const first = await handleSupportChatRequest(
      makeRequest("POST", { cookie, ip: "203.0.113.15", body: { text: "Первое" } }),
    );
    expect(first.status).toBe(200);

    const second = await handleSupportChatRequest(
      makeRequest("POST", { cookie, ip: "203.0.113.15", body: { text: "Второе" } }),
    );
    expect(second.status).toBe(200);

    const third = await handleSupportChatRequest(
      makeRequest("POST", { cookie, ip: "203.0.113.15", body: { text: "Третье" } }),
    );
    expect(third.status).toBe(200);
    const thirdBody = (await third.json()) as ChatResponse;
    expect(thirdBody.conversation?.messages.map((message) => message.text)).toEqual([
      "Первое",
      "Второе",
      "Третье",
    ]);

    const chat111Payloads = sentMessages(fetchMock)
      .filter((call) => call.body.chat_id === "111")
      .map((call) => ({ text: call.body.text, reply: call.body.reply_to_message_id }));
    const chat860Payloads = sentMessages(fetchMock)
      .filter((call) => call.body.chat_id === "8606225283")
      .map((call) => ({ text: call.body.text, reply: call.body.reply_to_message_id }));

    expect(chat111Payloads.map((payload) => payload.reply)).toEqual([
      undefined,
      101,
      undefined,
      301,
    ]);
    expect(chat111Payloads.every((payload) => payload.text.includes("Сообщение:"))).toBe(true);
    expect(chat860Payloads.map((payload) => payload.reply)).toEqual([undefined, 102, 102]);
  });

  it("keeps the conversation bound to the IP when cookies are not sent", async () => {
    const firstGet = await handleSupportChatRequest(makeRequest("GET", { ip: "203.0.113.20" }));
    const conversationId = ((await firstGet.json()) as ChatResponse).conversation?.id;

    const secondGet = await handleSupportChatRequest(makeRequest("GET", { ip: "203.0.113.20" }));
    const secondBody = (await secondGet.json()) as ChatResponse;
    expect(secondBody.conversation?.id).toBe(conversationId);
    expect(cookiePair(secondGet.headers.get("set-cookie"))).toBe(
      `${SUPPORT_CHAT_COOKIE}=${conversationId}`,
    );

    mockTelegram();
    const post = await handleSupportChatRequest(
      makeRequest("POST", { ip: "203.0.113.20", body: { text: "Без куки" } }),
    );
    expect(post.status).toBe(200);
    const postBody = (await post.json()) as ChatResponse;
    expect(postBody.conversation?.id).toBe(conversationId);
    expect(postBody.conversation?.messages.map((message) => message.text)).toEqual(["Без куки"]);

    const otherIp = await handleSupportChatRequest(makeRequest("GET", { ip: "203.0.113.21" }));
    expect(((await otherIp.json()) as ChatResponse).conversation?.id).not.toBe(conversationId);
  });

  it("uses the last X-Forwarded-For address and prefers X-Real-IP", async () => {
    const first = await handleSupportChatRequest(
      makeRequest("GET", { headers: { "x-forwarded-for": "10.0.0.1, 203.0.113.30" } }),
    );
    const firstId = ((await first.json()) as ChatResponse).conversation?.id;

    const second = await handleSupportChatRequest(
      makeRequest("GET", {
        headers: { "x-real-ip": "203.0.113.30", "x-forwarded-for": "10.0.0.9" },
      }),
    );
    expect(((await second.json()) as ChatResponse).conversation?.id).toBe(firstId);
  });

  it("does not send or store invalid messages", async () => {
    const fetchMock = mockTelegram();
    const empty = await handleSupportChatRequest(
      makeRequest("POST", { ip: "203.0.113.40", body: { text: "   " } }),
    );
    expect(empty.status).toBe(400);
    expect(((await empty.json()) as ChatResponse).error).toBe("Напишите сообщение.");

    const tooLong = await handleSupportChatRequest(
      makeRequest("POST", { ip: "203.0.113.40", body: { text: "x".repeat(2001) } }),
    );
    expect(tooLong.status).toBe(400);

    const wrongType = await handleSupportChatRequest(
      new Request("http://localhost:3000/api/support/chat", {
        method: "POST",
        headers: { "content-type": "text/plain", "x-real-ip": "203.0.113.40" },
        body: JSON.stringify({ text: "Привет" }),
      }),
    );
    expect(wrongType.status).toBe(415);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("returns 503 without credentials and 502 when every recipient fails", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    vi.stubEnv("TELEGRAM_BOT_TOKEN", "");
    const noFetch = mockTelegram();
    const notConfigured = await handleSupportChatRequest(
      makeRequest("POST", { ip: "203.0.113.50", body: { text: "Привет" } }),
    );
    expect(notConfigured.status).toBe(503);
    expect(noFetch).not.toHaveBeenCalled();

    vi.stubEnv("TELEGRAM_BOT_TOKEN", "TEST_TOKEN");
    const failedFetch = mockTelegram(async () => new Response("unauthorized", { status: 401 }));
    const failed = await handleSupportChatRequest(
      makeRequest("POST", { ip: "203.0.113.50", body: { text: "Привет" } }),
    );
    expect(failed.status).toBe(502);
    expect(failedFetch).toHaveBeenCalledTimes(2);

    const history = await handleSupportChatRequest(makeRequest("GET", { ip: "203.0.113.50" }));
    expect(((await history.json()) as ChatResponse).conversation?.messages).toEqual([]);
  });

  it("adds a Telegram reply from a recipient chat to the bound conversation", async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url.includes("/getUpdates")) {
        const offset = Number(new URL(url).searchParams.get("offset") ?? "0");
        if (offset > 10) return Response.json({ ok: true, result: [] });
        return Response.json({
          ok: true,
          result: [
            {
              update_id: 10,
              message: {
                message_id: 900,
                date: 1_700_000_000,
                chat: { id: 111 },
                reply_to_message: { message_id: 101 },
                text: "Ответ поддержки",
              },
            },
            {
              update_id: 11,
              message: {
                message_id: 901,
                date: 1_700_000_005,
                chat: { id: 999 },
                reply_to_message: { message_id: 101 },
                text: "Ответ из чужого чата",
              },
            },
          ],
        });
      }
      const body = JSON.parse(String(init?.body)) as { chat_id: string };
      return Response.json({
        ok: true,
        result: { message_id: body.chat_id === "111" ? 101 : 102 },
      });
    });
    vi.stubGlobal("fetch", fetchMock);

    const firstGet = await handleSupportChatRequest(makeRequest("GET", { ip: "203.0.113.60" }));
    const cookie = cookiePair(firstGet.headers.get("set-cookie"));
    const conversationId = ((await firstGet.json()) as ChatResponse).conversation?.id;

    const post = await handleSupportChatRequest(
      makeRequest("POST", { cookie, ip: "203.0.113.60", body: { text: "Вопрос" } }),
    );
    expect(post.status).toBe(200);

    await syncTelegramReplies();

    const history = await handleSupportChatRequest(
      makeRequest("GET", { cookie, ip: "203.0.113.60" }),
    );
    const historyBody = (await history.json()) as ChatResponse;
    expect(historyBody.conversation?.id).toBe(conversationId);
    expect(
      historyBody.conversation?.messages.map((message) => ({
        role: message.role,
        text: message.text,
      })),
    ).toEqual([
      { role: "visitor", text: "Вопрос" },
      { role: "support", text: "Ответ поддержки" },
    ]);

    const updatesCall = (fetchMock.mock.calls as FetchArgs[]).find(([url]) =>
      String(url).includes("/getUpdates"),
    );
    expect(String(updatesCall?.[0])).toContain("/botTEST_TOKEN/getUpdates");
  });

  it("rejects unsupported methods", async () => {
    const response = await handleSupportChatRequest(
      new Request("http://localhost:3000/api/support/chat", { method: "DELETE" }),
    );
    expect(response.status).toBe(405);
    expect(response.headers.get("allow")).toBe("GET, POST");
  });
});
