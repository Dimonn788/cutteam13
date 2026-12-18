import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { handleLead } from "../lib/leads.server";

const order = { type: "order", name: "Тест", contact: "@test", service: "Превью", terms: true };

function makeRequest(body: unknown = order, headers: Record<string, string> = {}) {
  return new Request("http://localhost:3000/api/lead", {
    method: "POST",
    headers: { "content-type": "application/json; charset=utf-8", ...headers },
    body: JSON.stringify(body),
  });
}

type FetchArgs = [input: RequestInfo | URL, init?: RequestInit];

describe("POST /api/lead delivery", () => {
  beforeEach(() => {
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

  it("sends the lead directly to Telegram for the configured chat and 8606225283", async () => {
    const fetchMock = vi.fn(async (_input: RequestInfo | URL, _init?: RequestInit) =>
      Response.json({ ok: true }),
    );
    vi.stubGlobal("fetch", fetchMock);

    const response = await handleLead(makeRequest());

    expect(response.status).toBe(200);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    const calls = (fetchMock.mock.calls as FetchArgs[]).map(([url, init]) => ({
      url: String(url),
      body: JSON.parse(String(init?.body)) as { chat_id: string; text: string },
    }));
    expect(calls.map((call) => call.url)).toEqual([
      "https://telegram.test/botTEST_TOKEN/sendMessage",
      "https://telegram.test/botTEST_TOKEN/sendMessage",
    ]);
    expect(calls.map((call) => call.body.chat_id)).toEqual(["111", "8606225283"]);
    expect(calls[0]?.body.text).toContain("Новая заявка");
  });

  it("accepts browser requests behind a reverse proxy with a public Origin", async () => {
    const fetchMock = vi.fn(async () => Response.json({ ok: true }));
    vi.stubGlobal("fetch", fetchMock);

    const response = await handleLead(
      makeRequest(order, {
        origin: "https://team-cut.layero.app",
        host: "localhost:3000",
        "x-forwarded-host": "team-cut.layero.app",
        "x-forwarded-proto": "https",
      }),
    );

    expect(response.status).toBe(200);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("still succeeds when one of the recipients fails", async () => {
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => {});
    const fetchMock = vi.fn(async (_input: RequestInfo | URL, init?: RequestInit) => {
      const body = JSON.parse(String(init?.body)) as { chat_id: string };
      return body.chat_id === "8606225283"
        ? new Response("chat not found", { status: 400 })
        : Response.json({ ok: true });
    });
    vi.stubGlobal("fetch", fetchMock);

    const response = await handleLead(makeRequest());

    expect(response.status).toBe(200);
    expect(consoleError).toHaveBeenCalledWith(
      "Telegram delivery failed for chat 8606225283:",
      expect.stringContaining("status 400"),
    );
  });

  it("returns 502 when Telegram rejects delivery to every recipient", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const fetchMock = vi.fn(async () => new Response("unauthorized", { status: 401 }));
    vi.stubGlobal("fetch", fetchMock);

    const response = await handleLead(makeRequest());

    expect(response.status).toBe(502);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("returns 503 without calling Telegram when credentials are not configured", async () => {
    vi.stubEnv("TELEGRAM_BOT_TOKEN", "");
    const fetchMock = vi.fn(async () => Response.json({ ok: true }));
    vi.stubGlobal("fetch", fetchMock);

    const response = await handleLead(makeRequest());

    expect(response.status).toBe(503);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("does not call Telegram for a filled honeypot", async () => {
    const fetchMock = vi.fn(async () => Response.json({ ok: true }));
    vi.stubGlobal("fetch", fetchMock);

    const response = await handleLead(makeRequest({ ...order, hp_website: "spam" }));

    expect(response.status).toBe(200);
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
