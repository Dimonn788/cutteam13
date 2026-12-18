import { describe, expect, it } from "vitest";
import {
  validateLead,
  buildTelegramMessage,
  resolveTelegramChatIds,
  SECOND_TELEGRAM_CHAT_ID,
} from "../lib/leads";

const order = { type: "order", name: "Тест", contact: "@test", service: "Превью", terms: true };

describe("Imported lead rules", () => {
  it("requires the source service and accepted terms", () => {
    expect(validateLead({ ...order, terms: false }).error).toBeTruthy();
    expect(validateLead({ ...order, service: "Other" }).error).toBeTruthy();
    expect(validateLead(order).data?.service).toBe("Превью");
  });
  it("requires a support message", () => {
    expect(validateLead({ ...order, type: "support" }).error).toBe("Напишите сообщение.");
    expect(
      validateLead({ ...order, type: "support", description: "Вопрос" }).data?.description,
    ).toBe("Вопрос");
  });
  it("silently discards filled honeypots before validation", () => {
    expect(validateLead({ hp_website: "bot" })).toEqual({ spam: true });
    expect(validateLead({ hp_website: {} })).toEqual({ spam: true });
  });
  it("preserves field limits", () => {
    for (const [field, limit] of [
      ["name", 80],
      ["contact", 120],
      ["description", 2000],
    ] as const) {
      expect(validateLead({ ...order, [field]: "x".repeat(limit) }).data).toBeTruthy();
      expect(validateLead({ ...order, [field]: "x".repeat(limit + 1) }).error).toBeTruthy();
    }
  });
  it("accepts a free-form reference up to 500 characters", () => {
    expect(validateLead({ ...order, reference: "dzen.ru/video" }).data?.reference).toBe(
      "dzen.ru/video",
    );
    expect(validateLead({ ...order, reference: "https://example.com" }).data?.reference).toBe(
      "https://example.com",
    );
    expect(validateLead({ ...order, reference: "x".repeat(500) }).data?.reference).toHaveLength(
      500,
    );
    expect(validateLead({ ...order, reference: "x".repeat(501) }).error).toBeTruthy();
  });
  it("rejects invalid input types", () => {
    expect(validateLead([]).error).toBeTruthy();
    expect(validateLead({ ...order, name: 42 }).error).toBeTruthy();
    expect(validateLead({ ...order, description: {} }).error).toBeTruthy();
    expect(validateLead({ ...order, reference: {} }).error).toBeTruthy();
  });
  it("normalizes names and preserves message content", () => {
    const lead = validateLead({
      ...order,
      name: "  Тест   Клиент  ",
      description: " Задача\r\nдва ",
    }).data;
    expect(lead?.name).toBe("Тест Клиент");
    expect(lead?.description).toBe("Задача\nдва");
    if (!lead) throw new Error("Missing lead");
    expect(buildTelegramMessage(lead)).toContain("Условия предоплаты и правок приняты: да");
  });
});

describe("Telegram recipients", () => {
  it("always includes the second recipient 8606225283", () => {
    expect(SECOND_TELEGRAM_CHAT_ID).toBe("8606225283");
    expect(resolveTelegramChatIds("123456789")).toEqual(["123456789", "8606225283"]);
    expect(resolveTelegramChatIds("123456789, 8606225283")).toEqual(["123456789", "8606225283"]);
    expect(resolveTelegramChatIds(undefined)).toEqual(["8606225283"]);
  });

  it("supports several configured chat IDs and removes duplicates", () => {
    expect(resolveTelegramChatIds(" 111 ; 222, 111 ")).toEqual(["111", "222", "8606225283"]);
    expect(resolveTelegramChatIds("8606225283")).toEqual(["8606225283"]);
  });
});
