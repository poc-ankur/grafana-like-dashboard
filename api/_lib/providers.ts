/**
 * Which model service /api/assistant talks to, and how.
 *
 * Two are supported: OpenRouter (which has free models, and is the default when
 * its key is set) and Anthropic. Each has its own request and reply shape, and
 * this is the one place that knows them, so the handler stays the same and each
 * can be tested without a network. Whichever answers, the output goes through
 * the same trimming here and the same catalog validation in the browser.
 *
 * Deliberately sends nothing about the app or its owner (no site, no project
 * name) to the model service: only the request and the catalog.
 */

import { DEFAULT_MODEL, MAX_OUTPUT_TOKENS } from "./assistant.js";

export type Provider = "openrouter" | "anthropic";

export interface UpstreamConfig {
  provider: Provider;
  key: string;
  model: string;
}

type Env = Record<string, string | undefined>;

/**
 * OpenRouter's free router: it picks a free model that is currently available,
 * so the demo does not break when one specific free model is retired or busy.
 */
export const DEFAULT_OPENROUTER_MODEL = "openrouter/free";

/**
 * Room for a reasoning model to think and still answer. `openrouter/free` can
 * route to one, and with only a few hundred tokens it spent them all thinking
 * and returned an empty reply (seen live), which looked like a broken endpoint.
 */
export const OPENROUTER_MAX_TOKENS = 1500;

export const OPENROUTER_URL = "https://openrouter.ai/api/v1/chat/completions";
export const ANTHROPIC_URL = "https://api.anthropic.com/v1/messages";

/**
 * NL_PANEL_PROVIDER picks one explicitly. Otherwise the provider is whichever
 * key is present, OpenRouter first (it can be free). No key means no model: the
 * caller answers 503 and the app falls back to its local grammar.
 */
export function resolveUpstream(env: Env | undefined): UpstreamConfig | null {
  if (!env) return null;
  const keys: Record<Provider, string | undefined> = {
    openrouter: env.OPENROUTER_API_KEY?.trim() || undefined,
    anthropic: env.ANTHROPIC_API_KEY?.trim() || undefined,
  };

  const asked = env.NL_PANEL_PROVIDER?.trim().toLowerCase();
  const provider: Provider | undefined =
    asked === "openrouter" || asked === "anthropic" ? asked : keys.openrouter ? "openrouter" : keys.anthropic ? "anthropic" : undefined;
  if (!provider || !keys[provider]) return null;

  const fallbackModel = provider === "openrouter" ? DEFAULT_OPENROUTER_MODEL : DEFAULT_MODEL;
  return { provider, key: keys[provider], model: env.NL_PANEL_MODEL?.trim() || fallbackModel };
}

export interface UpstreamRequest {
  url: string;
  headers: Record<string, string>;
  body: string;
}

/** Older models answer 400 to a request that sets it. */
const takesEffort = (model: string) => !/claude-(3|haiku-4|sonnet-4-[0-5]|sonnet-4-2|opus-4-[0-4]|opus-4-2)/.test(model);

export function buildUpstreamRequest(config: UpstreamConfig, system: string, user: string): UpstreamRequest {
  if (config.provider === "openrouter") {
    return {
      url: OPENROUTER_URL,
      headers: { "content-type": "application/json", authorization: `Bearer ${config.key}` },
      body: JSON.stringify({
        model: config.model,
        max_tokens: OPENROUTER_MAX_TOKENS,
        // The same words should be read the same way every time.
        temperature: 0,
        messages: [
          { role: "system", content: system },
          { role: "user", content: user },
        ],
      }),
    };
  }

  return {
    url: ANTHROPIC_URL,
    headers: { "content-type": "application/json", "x-api-key": config.key, "anthropic-version": "2023-06-01" },
    body: JSON.stringify({
      model: config.model,
      max_tokens: MAX_OUTPUT_TOKENS,
      // Choosing one of a few intents needs little thought, and someone is waiting.
      ...(takesEffort(config.model) ? { output_config: { effort: "low" } } : {}),
      system,
      messages: [{ role: "user", content: user }],
    }),
  };
}

/**
 * A reply body as JSON. For a slow model OpenRouter sends keep-alive comment
 * lines (": OPENROUTER PROCESSING") ahead of the real body so the connection
 * does not time out, and a plain JSON parse of that fails. Comment lines are the
 * ones starting with ":"; everything else is the body. Throws when there is no
 * JSON left, like JSON.parse.
 */
export function parseReplyBody(raw: string): unknown {
  return JSON.parse(
    raw
      .split("\n")
      .filter((line) => !line.startsWith(":"))
      .join("\n")
      .trim(),
  );
}

/** The model's text from a parsed reply, or "" when the reply has none. */
export function extractText(provider: Provider, data: unknown): string {
  if (typeof data !== "object" || data === null) return "";
  if (provider === "openrouter") {
    const content = (data as { choices?: Array<{ message?: { content?: unknown } }> }).choices?.[0]?.message?.content;
    return typeof content === "string" ? content : "";
  }
  // A refusal can carry text, and it is not an answer.
  if ((data as { stop_reason?: unknown }).stop_reason === "refusal") return "";
  const parts = (data as { content?: Array<{ type?: string; text?: unknown }> }).content;
  const text = Array.isArray(parts) ? parts.find((p) => p?.type === "text")?.text : undefined;
  return typeof text === "string" ? text : "";
}
