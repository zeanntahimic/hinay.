// What the screens use: build the messages, ask the AI, check the answer.

import { askForJson, type AiResult } from "./client";
import { buildMessages, type Task } from "./prompts";
import type { AiConfig } from "./providers";
import { checkSuggestions, hasRightShape, type Suggestions } from "./validate";

/** The user's provider choice and key, read just before a call. */
export interface AiAccess { config: AiConfig; key: string }

/** Ask for suggestions. Nothing is saved: the result is for a preview. */
export async function askHinay(access: AiAccess, task: Task, pasted = "", fetcher?: typeof fetch): Promise<AiResult<Suggestions>> {
  const messages = buildMessages(task, pasted);
  if ("problem" in messages) return { ok: false, error: messages.problem };
  const reply = await askForJson(access.config, access.key, messages, fetcher);
  if (!reply.ok) return reply;
  if (!hasRightShape(reply.data)) return { ok: false, error: "The AI's answer didn't make sense this time. Try again, or use the option without AI." };
  return { ok: true, data: checkSuggestions(reply.data, task, pasted) };
}

/** For the "Test my key" button: the smallest possible call, with no planner data in it. */
export async function testKey(access: AiAccess, fetcher?: typeof fetch): Promise<AiResult<null>> {
  const reply = await askForJson(access.config, access.key, [{ role: "user", content: 'Reply with this JSON only: {"ok":true}' }], fetcher);
  return reply.ok ? { ok: true, data: null } : reply;
}
