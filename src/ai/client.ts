// The one place that talks to an AI provider. The phone calls the provider directly.
//
// Key safety rules for this file:
//  - the key arrives as an argument, is used in one header, and is never stored
//  - nothing here logs anything, and provider error text is never passed on

import { endpointFor, type AiConfig } from "./providers";
import type { Message } from "./prompts";

export type AiResult<T> = { ok: true; data: T } | { ok: false; error: string };
const fail = (error: string) => ({ ok: false as const, error });

const TIMEOUT_MS = 30_000;
const MAX_REPLY_CHARS = 100_000;
const BAD_REPLY = "The AI's answer didn't make sense this time. Try again, or use the option without AI.";

/** Send messages and get the JSON object the AI replied with. Its contents are NOT checked yet (see validate.ts). */
export async function askForJson(config: AiConfig, key: string, messages: Message[], fetcher: typeof fetch = fetch): Promise<AiResult<Record<string, unknown>>> {
  const endpoint = endpointFor(config);
  if ("problem" in endpoint) return fail(endpoint.problem);
  key = key.trim();
  if (!key) return fail("Add your AI key in Settings first.");
  if (!/^[\x21-\x7e]+$/.test(key)) return fail("That key has spaces or odd characters in it. Copy it again.");

  let status: number, body: string;
  try {
    const res = await fetcher(endpoint.url, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${key}` },
      body: JSON.stringify({ model: endpoint.model, messages, response_format: { type: "json_object" }, ...endpoint.extras }),
      signal: AbortSignal.timeout(TIMEOUT_MS),
      redirect: "error", // never let another address receive the key
      credentials: "omit",
      referrerPolicy: "no-referrer",
      cache: "no-store",
    });
    status = res.status;
    body = await res.text();
  } catch (e) {
    return fail(e instanceof DOMException && e.name === "TimeoutError"
      ? "The AI took too long to answer. Try again in a minute."
      : "Couldn't reach the AI. Check your internet connection.");
  }
  if (status < 200 || status > 299) return fail(friendlyError(status, body));
  return readReply(body);
}

/** Pick our own short message. The body is only searched for clues, never shown. */
function friendlyError(status: number, body: string) {
  if (body.includes("FREE_TIER_VERIFICATION_REQUIRED")) return "Google wants you to verify your project first. Open Google AI Studio and follow the steps there.";
  // Groq answers 401 for a wrong key. Gemini and Grok answer 400 and mention the API key.
  if (status === 401 || status === 403 || (status === 400 && /api[ _]key/i.test(body))) return "Your AI key didn't work. Check it in Settings.";
  if (status === 402) return "Your AI account is out of credits.";
  if (status === 404) return "The AI model wasn't found. It may have been retired. Check the model name in Settings.";
  if (status === 413) return "That's too much to send at once for your AI plan. Try fewer notes or a shorter time span.";
  if (status === 429) return "You've reached your AI provider's limit for now. Wait a bit, or use the option without AI.";
  if (status >= 500) return "The AI service is having trouble right now. Try again later.";
  return "The AI couldn't handle that request. Check the provider and model in Settings.";
}

function readReply(body: string): AiResult<Record<string, unknown>> {
  if (body.length > MAX_REPLY_CHARS) return fail(BAD_REPLY);
  try {
    const content: unknown = JSON.parse(body)?.choices?.[0]?.message?.content;
    if (typeof content !== "string") return fail(BAD_REPLY);
    // Some models wrap JSON in ``` marks even when asked not to.
    const data: unknown = JSON.parse(content.trim().replace(/^```(?:json)?\s*|\s*```$/g, ""));
    if (typeof data !== "object" || data === null || Array.isArray(data)) return fail(BAD_REPLY);
    return { ok: true, data: data as Record<string, unknown> };
  } catch {
    return fail(BAD_REPLY);
  }
}
