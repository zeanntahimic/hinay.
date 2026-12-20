// The AI client: addresses, errors and odd replies. Run with: npm test.
// No internet or key needed: a fake "fetch" plays the AI provider.

import { describe, expect, it, vi } from "vitest";
import { askForJson } from "../src/ai/client";
import { endpointFor, type AiConfig } from "../src/ai/providers";
import { askHinay, testKey } from "../src/ai/tasks";

const KEY = "test-key-not-real-123";
const access = { config: { provider: "groq" } as AiConfig, key: KEY };
const provider = (content: string) => vi.fn<typeof fetch>(async () => new Response(JSON.stringify({ choices: [{ message: { content } }] })));
const failing = (status: number, body: string) => vi.fn<typeof fetch>(async () => new Response(body, { status }));

describe("addresses", () => {
  it("only allows https for a custom address", () => {
    const custom = (baseUrl: string) => endpointFor({ provider: "custom", baseUrl, model: "m" });
    expect(custom("http://example.com/v1")).toHaveProperty("problem");
    expect(custom("javascript:alert(1)")).toHaveProperty("problem");
    expect(custom("https://example.com/v1?key=abc")).toHaveProperty("problem");
    expect(custom("https://example.com/v1/")).toHaveProperty("url", "https://example.com/v1/chat/completions");
  });
});

describe("when the call goes wrong", () => {
  it("does nothing without a key", async () => {
    const f = provider("{}");
    expect((await testKey({ ...access, key: " " }, f)).ok).toBe(false);
    expect(f).not.toHaveBeenCalled();
  });
  it.each(["not json", "{}", '{"message":"hi","add":"everything"}', "[1,2]", "null", '{"sessions":', ""])("handles a malformed answer: %s", async (reply) => {
    expect((await askHinay(access, { name: "rebalance" }, "", provider(reply))).ok).toBe(false);
  });
  it.each([
    [401, "x", /key didn't work/], [400, '{"error":"Incorrect API key provided"}', /key didn't work/], [400, "Please pass a valid API key", /key didn't work/],
    [429, "x", /limit/], [404, "x", /model/], [500, "x", /trouble/], [403, "FREE_TIER_VERIFICATION_REQUIRED", /verify/],
  ])("gives a friendly message for error %i", async (status, body, message) => {
    const r = await testKey(access, failing(status, body));
    expect(r).toMatchObject({ ok: false, error: expect.stringMatching(message) });
  });
  it("never shows the provider's own error text or the key", async () => {
    const r = await testKey(access, failing(500, `stack trace ${KEY}`));
    expect(JSON.stringify(r)).not.toMatch(/stack trace|test-key/);
  });
  it("handles no internet", async () => {
    const r = await testKey(access, vi.fn<typeof fetch>(async () => { throw new TypeError("Failed to fetch"); }));
    expect(r).toMatchObject({ ok: false, error: expect.stringContaining("internet") });
  });
  it("reads JSON wrapped in code marks", async () => {
    const r = await askForJson(access.config, KEY, [], provider('```json\n{"ok":true}\n```'));
    expect(r).toEqual({ ok: true, data: { ok: true } });
  });
});
