// The AI services a user can pick. They all speak the same "language" (the OpenAI Chat
// Completions format), so one small client (client.ts) works for every one of them.
//
// There is NO key in this file, or anywhere else in the app's code.
// Each user brings their own key, and it is passed in only at the moment of a call.

export type ProviderId = "groq" | "gemini" | "grok" | "custom";

export interface Provider {
  id: ProviderId;
  name: string;
  baseUrl: string;
  model: string;
  keyPage: string; // where a user makes a key
  termsUrl: string;
  privacyUrl: string;
  dataNote: string; // shown before a key is saved
  /** Extra settings this provider understands. Others may reject settings they don't know. */
  extras: Record<string, string | number>;
}

// Addresses, models and data notes were checked in each provider's docs on Dec 20, 2026.
export const PROVIDERS: Record<ProviderId, Provider> = {
  groq: {
    id: "groq",
    name: "Groq",
    baseUrl: "https://api.groq.com/openai/v1",
    model: "openai/gpt-oss-120b",
    keyPage: "https://console.groq.com/keys",
    termsUrl: "https://console.groq.com/docs/legal/services-agreement",
    privacyUrl: "https://console.groq.com/docs/your-data",
    dataNote: "Has a free plan. Groq doesn't keep what you send by default, but may log it for up to 30 days to fix errors or look into abuse.",
    extras: { temperature: 0.3, reasoning_effort: "low" },
  },
  gemini: {
    id: "gemini",
    name: "Google Gemini",
    baseUrl: "https://generativelanguage.googleapis.com/v1beta/openai",
    model: "gemini-3.5-flash-lite",
    keyPage: "https://aistudio.google.com/api-keys",
    termsUrl: "https://aistudio.google.com/docs/terms",
    privacyUrl: "https://policies.google.com/privacy",
    dataNote: "Has a free tier. On the free tier, Google uses what you send to improve its products, and people may read it. Don't include anything private.",
    extras: { reasoning_effort: "low" }, // Google has retired "temperature" on this model
  },
  grok: {
    id: "grok",
    name: "xAI Grok",
    baseUrl: "https://api.grok.com/v1",
    model: "grok-4.7",
    keyPage: "https://console.x.ai",
    termsUrl: "https://spacexsi.com/legal/terms-of-service-enterprise",
    privacyUrl: "https://spacexsi.com/legal/privacy-policy",
    dataNote: "Paid: you buy credits first. xAI keeps what you send for 30 days and doesn't train on it without your permission.",
    extras: { temperature: 0.3 },
  },
  custom: {
    id: "custom",
    name: "Other (OpenAI-compatible)",
    baseUrl: "",
    model: "",
    keyPage: "",
    termsUrl: "",
    privacyUrl: "",
    dataNote: "Your plan details and your key go to the address you enter. Only use a service you trust.",
    extras: {},
  },
};

/** What the user chose. The key is deliberately not part of this, so it can't be saved or exported with it. */
export interface AiConfig {
  provider: ProviderId;
  /** Only used by "custom". */
  baseUrl?: string;
  /** Blank = the provider's default. Providers retire models often, so users can type a newer one. */
  model?: string;
}

export interface Endpoint { url: string; model: string; extras: Provider["extras"] }

/** Turn the user's choice into an address and a model. Gives a message if something is missing. */
export function endpointFor(config: AiConfig): Endpoint | { problem: string } {
  const p = PROVIDERS[config.provider];
  const model = config.model?.trim() || p.model;
  let base = p.baseUrl;
  if (p.id === "custom") {
    let url: URL;
    try { url = new URL(config.baseUrl?.trim() ?? ""); } catch { return { problem: "Enter the full base URL, like https://example.com/v1." }; }
    // Without https, anyone on the same Wi-Fi could read the key.
    if (url.protocol !== "https:") return { problem: "The base URL has to start with https://." };
    if (url.username || url.password || url.search || url.hash) return { problem: "Enter only the base URL, without a key or other extras in it." };
    base = url.href;
  }
  if (!model) return { problem: "Enter a model name." };
  return { url: base.replace(/\/+$/, "") + "/chat/completions", model, extras: p.extras };
}
