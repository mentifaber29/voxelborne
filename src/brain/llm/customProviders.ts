import fs from "node:fs";
import path from "node:path";
import { parseModelPrice } from "../../control/price";
import type { ModelPrice } from "../../control/types";

/**
 * llm4: the owner's own providers, from a file (`llm-providers.json`): any number of entries, each
 * a name, an API format the agent already speaks, an address, the variable of its key and the
 * prices of its models. `BRAIN_PROVIDER=<name>` picks one per run, as a built-in provider. The file
 * holds no key, only the name of the variable in `.env` that does.
 *
 *   {
 *     "providers": {
 *       "vllm": { "format": "chat", "baseUrl": "http://192.168.1.20:8000/v1", "model": "qwen3-32b" },
 *       "deepseek": {
 *         "format": "anthropic", "baseUrl": "https://api.deepseek.com/anthropic", "keyVariable": "DEEPSEEK_API_KEY",
 *         "model": "deepseek-chat", "prices": { "deepseek-chat": { "input": 0.28, "cachedInput": 0.028, "output": 0.42 } }
 *       }
 *     }
 *   }
 *
 * llm5: a model's prices may hold `long`, the same prices for a call whose prompt is over 100,000 tokens.
 */

/** The API formats an entry may speak: the clients of llm1 to llm3 at another address. */
export const CUSTOM_FORMATS = ["chat", "responses", "anthropic", "gemini"] as const;
export type CustomFormat = (typeof CUSTOM_FORMATS)[number];

export interface CustomProvider {
  /** What BRAIN_PROVIDER says: lowercase letters, digits, `-`, `_` and `.`. */
  name: string;
  /** chat: Chat Completions (`/chat/completions`); responses: OpenAI's Responses API; anthropic: the Messages API; gemini: generateContent. */
  format: CustomFormat;
  /** The server's address as its SDK wants it; needed for chat, else the vendor's own address. */
  baseUrl?: string;
  /** The variable in `.env` that holds the key; unset: the server takes none. */
  keyVariable?: string;
  /** The model without BRAIN_MODEL. */
  model?: string;
  /** By model name as the server knows it (`:` and `/` allowed): what its calls cost; one without costs nothing on this machine, else is unpriced. */
  prices: Record<string, ModelPrice>;
}

export const PROVIDERS_FILE_NAME = "llm-providers.json";

/** BRAIN_PROVIDERS_FILE, or llm-providers.json, against the working directory (where .env is read too). */
export function providersFile(env: NodeJS.ProcessEnv = process.env): string {
  return path.resolve((env.BRAIN_PROVIDERS_FILE ?? "").trim() || PROVIDERS_FILE_NAME);
}

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);

const ENTRY_FIELDS = ["format", "baseUrl", "keyVariable", "model", "prices"] as const;

/** The entries of a providers file's content; throws saying which entry and field is wrong. `builtIn` names may not be taken. */
export function parseCustomProviders(raw: unknown, where: string, builtIn: readonly string[]): Record<string, CustomProvider> {
  const fail = (message: string): Error => new Error(`${where}: ${message}`);
  if (!isRecord(raw) || !isRecord(raw.providers)) throw fail(`must be { "providers": { "<name>": { "format", "baseUrl", "keyVariable", "model", "prices" } } }`);
  const out: Record<string, CustomProvider> = {};
  for (const [name, entry] of Object.entries(raw.providers)) {
    if (!/^[a-z0-9][a-z0-9._-]{0,39}$/.test(name)) throw fail(`"${name}" is not a provider name (lowercase letters, digits, - _ and ., at most 40)`);
    if (builtIn.includes(name)) throw fail(`"${name}" is a built-in provider; give the entry another name`);
    if (!isRecord(entry)) throw fail(`${name} must be an object`);
    const unknown = Object.keys(entry).filter((key) => !(ENTRY_FIELDS as readonly string[]).includes(key));
    if (unknown.length > 0) throw fail(`${name}: unknown field ${unknown.map((key) => `"${key}"`).join(", ")} (the fields: ${ENTRY_FIELDS.join(", ")})`);
    const text = (key: "format" | "baseUrl" | "keyVariable" | "model"): string | undefined => {
      const v = entry[key];
      if (v === undefined || v === null) return undefined;
      if (typeof v !== "string" || !v.trim()) throw fail(`${name}.${key} must be a text`);
      return v.trim();
    };
    const format = text("format");
    if (!format || !(CUSTOM_FORMATS as readonly string[]).includes(format)) throw fail(`${name}.format must be one of ${CUSTOM_FORMATS.join(", ")}, got ${JSON.stringify(entry.format ?? null)}`);
    const baseUrl = text("baseUrl");
    if (baseUrl !== undefined && !/^https?:\/\/[^\s]+$/i.test(baseUrl)) throw fail(`${name}.baseUrl must be an http(s) address, got "${baseUrl}"`);
    if (format === "chat" && baseUrl === undefined) throw fail(`${name}.baseUrl is needed for the chat format: the server's address up to /v1 (e.g. http://127.0.0.1:11434/v1)`);
    const keyVariable = text("keyVariable");
    if (keyVariable !== undefined && !/^[A-Za-z_][A-Za-z0-9_]*$/.test(keyVariable)) throw fail(`${name}.keyVariable must be the name of a variable in .env (e.g. DEEPSEEK_API_KEY), not the key`);
    const model = text("model");
    if (model !== undefined && /\s/.test(model)) throw fail(`${name}.model "${model}" is not a model name`);
    const prices: Record<string, ModelPrice> = {};
    if (entry.prices !== undefined) {
      if (!isRecord(entry.prices)) throw fail(`${name}.prices must be an object of model name to { input, cachedInput, output }`);
      for (const [modelName, price] of Object.entries(entry.prices)) {
        if (!modelName.trim() || /\s/.test(modelName)) throw fail(`${name}.prices: "${modelName}" is not a model name`);
        prices[modelName] = parseModelPrice(price, `${name}.prices.${modelName}`, fail);
      }
    }
    out[name] = { name, format: format as CustomFormat, ...(baseUrl !== undefined ? { baseUrl } : {}), ...(keyVariable !== undefined ? { keyVariable } : {}), ...(model !== undefined ? { model } : {}), prices };
  }
  return out;
}

/** The file's entries, or null when there is no file; throws on a file that cannot be read or is wrong. */
export function readCustomProviders(file: string, builtIn: readonly string[]): Record<string, CustomProvider> | null {
  let text: string;
  try {
    text = fs.readFileSync(file, "utf8");
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return null;
    throw new Error(`${file}: cannot be read (${error instanceof Error ? error.message : String(error)})`);
  }
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch (error) {
    throw new Error(`${file}: not JSON (${error instanceof Error ? error.message : String(error)})`);
  }
  return parseCustomProviders(raw, file, builtIn);
}

/** Whether a base URL is this machine (a local server, which costs nothing). */
export function isLocal(baseURL: string): boolean {
  try {
    return ["localhost", "127.0.0.1", "[::1]", "::1"].includes(new URL(baseURL).hostname);
  } catch {
    return false;
  }
}
