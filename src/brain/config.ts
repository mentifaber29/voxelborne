import path from "node:path";
import dotenv from "dotenv";
import { type CustomProvider, providersFile, readCustomProviders } from "./llm/customProviders";
import { REASONING_EFFORTS, type ReasoningEffort } from "./llm/openaiClient";
import { LISTEN_MODES, type ListenMode } from "./talk/desk";

dotenv.config();

/** src/brain -> repository root, the same from tsx and from dist/. */
const REPO_ROOT = path.resolve(__dirname, "..", "..");

export const DEFAULT_BRAIN_MODEL = "gpt-6-luna";
export const DEFAULT_COMPACT_AT_TOKENS = 100_000;

/** llm1: who answers the model calls, BRAIN_PROVIDER; openai unless set. llm2: openrouter, compatible. llm3: gemini. */
export const LLM_PROVIDERS = ["openai", "anthropic", "gemini", "openrouter", "compatible"] as const;
export type LlmProvider = (typeof LLM_PROVIDERS)[number];

/**
 * Per provider: the variable of its API key (and whether one is needed), the model without
 * BRAIN_MODEL (none: BRAIN_MODEL is needed, a model of OpenRouter's hundreds or of a server).
 */
export const PROVIDER_DEFAULTS: Record<LlmProvider, { keyVariable: string; keyNeeded: boolean; model: string | null }> = {
  openai: { keyVariable: "OPENAI_API_KEY", keyNeeded: true, model: DEFAULT_BRAIN_MODEL },
  anthropic: { keyVariable: "ANTHROPIC_API_KEY", keyNeeded: true, model: "claude-opus-5-5" },
  gemini: { keyVariable: "GEMINI_API_KEY", keyNeeded: true, model: "gemini-3.8-flash" },
  openrouter: { keyVariable: "OPENROUTER_API_KEY", keyNeeded: true, model: null },
  // A local server takes no key; a paid API behind the same format takes BRAIN_API_KEY.
  compatible: { keyVariable: "BRAIN_API_KEY", keyNeeded: false, model: null }
};

export interface BrainConfig {
  /** llm1: BRAIN_PROVIDER; the planning step uses the same provider. llm4: or an entry's name of the providers file (`custom`). */
  provider: LlmProvider | (string & {});
  /** llm4: the entry of llm-providers.json that BRAIN_PROVIDER names, when it names no built-in provider. */
  custom?: CustomProvider;
  /** The provider's key (OPENAI_API_KEY, ANTHROPIC_API_KEY, OPENROUTER_API_KEY, BRAIN_API_KEY); empty for a server without one. */
  apiKey: string;
  /** llm2: BRAIN_BASE_URL, the server of `compatible` (e.g. http://127.0.0.1:11434/v1 for Ollama). */
  baseUrl?: string;
  model: string;
  /** Unset: no effort is sent and the model uses its default. */
  reasoningEffort?: ReasoningEffort;
  /** Root of the persistent memory, one directory per world inside. */
  memoryDir: string;
  /** Compact a context once an answer's input reached this many tokens; 0 never compacts. */
  compactAtInputTokens: number;
  /**
   * While waiting for a task, dig in for the night (src/brain/idle.ts). On unless BRAIN_IDLE_SHELTER=off:
   * in round 2's measurement the reflexes alone lost a night by a river (4 deaths); dug in, none.
   */
  idleShelter: boolean;
  /**
   * Players who may give the agent tasks and orders in the game's chat, from BRAIN_OWNERS (names,
   * comma or space separated). Default none: then every player gets an answer at most.
   */
  owners: string[];
  /** Other agents of the team that run elsewhere, from BRAIN_TEAM (names, as BRAIN_OWNERS). Default none. */
  teammates: string[];
  /**
   * 12c, BRAIN_LISTEN: auto (default) hears every public line of an owner while only owners and
   * agents are online, and needs to be addressed once anyone else is; owners always hears them;
   * addressed needs the bot's name, a whisper or a reply, as before. Non-owners need addressing in every mode.
   */
  listen: ListenMode;
  /** The planning step's model, which decides a split into sub-agents (5h2): BRAIN_PLANNER_MODEL, default the working model. */
  plannerModel: string;
  /** Its effort: BRAIN_PLANNER_REASONING_EFFORT; unset, the working model's effort when it is the same model, else none sent. */
  plannerReasoningEffort?: ReasoningEffort;
}

/**
 * Player names, comma or space separated (BRAIN_OWNERS, BRAIN_TEAM, --owner, --bot, --teammate);
 * throws on a name the game would not allow, saying where it came from.
 */
export function parseOwners(raw: string | undefined, source = "BRAIN_OWNERS"): string[] {
  const names = (raw ?? "").split(/[\s,]+/).map((n) => n.trim()).filter(Boolean);
  for (const name of names) {
    if (!/^\w{1,16}$/.test(name)) throw new Error(`${source}: "${name}" is not a player name (1 to 16 letters, digits or _)`);
  }
  return [...new Set(names)];
}

/** BRAIN_LISTEN or --listen (12c): auto, owners or addressed; empty is auto. Throws on anything else, saying where it came from. */
export function parseListenMode(raw: string | undefined, source = "BRAIN_LISTEN"): ListenMode {
  const value = (raw ?? "").trim().toLowerCase();
  if (!value) return "auto";
  if (!(LISTEN_MODES as readonly string[]).includes(value)) throw new Error(`${source} must be one of ${LISTEN_MODES.join(", ")} or empty, got "${value}"`);
  return value as ListenMode;
}

/** BRAIN_MEMORY_DIR resolved, default memory/ of the repository; needs no API key (the queue commands use it). */
export function memoryRoot(env: NodeJS.ProcessEnv = process.env): string {
  return path.resolve((env.BRAIN_MEMORY_DIR ?? "").trim() || path.join(REPO_ROOT, "memory"));
}

/**
 * BRAIN_PROVIDER read and checked (llm1); openai when unset. llm4: a name that is no built-in
 * provider is an entry of the providers file (src/brain/llm/customProviders.ts), read only then.
 */
export function providerOf(env: NodeJS.ProcessEnv = process.env): { provider: LlmProvider; custom?: undefined } | { provider: string; custom: CustomProvider } {
  const raw = (env.BRAIN_PROVIDER ?? "").trim().toLowerCase();
  if (!raw) return { provider: "openai" };
  if ((LLM_PROVIDERS as readonly string[]).includes(raw)) return { provider: raw as LlmProvider };
  const file = providersFile(env);
  const entries = readCustomProviders(file, LLM_PROVIDERS);
  const custom = entries?.[raw];
  if (custom) return { provider: raw, custom };
  const own = entries && Object.keys(entries).length > 0 ? `one of ${file}'s entries (${Object.keys(entries).join(", ")})` : `an entry of ${file} (${entries ? "it has none" : "there is no such file"})`;
  throw new Error(`BRAIN_PROVIDER must be one of ${LLM_PROVIDERS.join(", ")}, ${own} or empty, got "${raw}"`);
}

/**
 * Reads BRAIN_PROVIDER and its key (OPENAI_API_KEY or ANTHROPIC_API_KEY), BRAIN_MODEL,
 * BRAIN_REASONING_EFFORT, BRAIN_MEMORY_DIR and BRAIN_COMPACT_AT_TOKENS. Throws with a message
 * that says what to set; the message never contains the key.
 */
export function loadBrainConfig(env: NodeJS.ProcessEnv = process.env): BrainConfig {
  const { provider, custom } = providerOf(env);
  // llm4: an entry names its key's variable (none: a server without a key) and its model.
  const { keyVariable, keyNeeded, model: defaultModel } = custom
    ? { keyVariable: custom.keyVariable ?? "", keyNeeded: custom.keyVariable !== undefined, model: custom.model ?? null }
    : PROVIDER_DEFAULTS[provider as LlmProvider];
  const apiKey = keyVariable ? (env[keyVariable] ?? "").trim() : "";
  if (!apiKey && keyNeeded) {
    throw new Error(provider === "openai" ? "brain agent needs OPENAI_API_KEY in .env" : `brain agent needs ${keyVariable} in .env (BRAIN_PROVIDER=${provider}${custom ? `, from ${providersFile(env)}` : ""})`);
  }
  const baseUrl = (env.BRAIN_BASE_URL ?? "").trim();
  if (provider === "compatible") {
    if (!baseUrl) throw new Error("BRAIN_PROVIDER=compatible needs BRAIN_BASE_URL, the server's OpenAI-compatible address (e.g. http://127.0.0.1:11434/v1 for Ollama, http://127.0.0.1:1234/v1 for LM Studio)");
    if (!/^https?:\/\/[^\s]+$/i.test(baseUrl)) throw new Error(`BRAIN_BASE_URL must be an http(s) address, got "${baseUrl}"`);
  }
  const model = (env.BRAIN_MODEL ?? "").trim() || defaultModel;
  if (!model && custom) throw new Error(`BRAIN_PROVIDER=${provider} needs BRAIN_MODEL or a "model" in its entry in ${providersFile(env)}`);
  if (!model) throw new Error(`BRAIN_PROVIDER=${provider} needs BRAIN_MODEL: ${provider === "openrouter" ? "an OpenRouter model id, e.g. anthropic/claude-haiku-5-5" : "the server's model name, e.g. gemma4:26b"}`);
  const effort = (env.BRAIN_REASONING_EFFORT ?? "").trim().toLowerCase();
  if (effort && !(REASONING_EFFORTS as readonly string[]).includes(effort)) {
    throw new Error(`BRAIN_REASONING_EFFORT must be one of ${REASONING_EFFORTS.join(", ")} or empty, got "${effort}"`);
  }
  // Claude models think adaptively; there is no effort without thinking.
  const noNone = (value: string, variable: string): void => {
    if (provider === "anthropic" && value === "none") throw new Error(`${variable} none is not available with BRAIN_PROVIDER=anthropic: Claude models always think; low is the least`);
    if (custom?.format === "anthropic" && value === "none") throw new Error(`${variable} none is not available with BRAIN_PROVIDER=${provider}: Anthropic's format asks for adaptive thinking; low is the least`);
  };
  noNone(effort, "BRAIN_REASONING_EFFORT");
  const memoryDir = memoryRoot(env);
  const compactRaw = (env.BRAIN_COMPACT_AT_TOKENS ?? "").trim();
  const compactAtInputTokens = compactRaw === "" ? DEFAULT_COMPACT_AT_TOKENS : Number(compactRaw);
  if (!Number.isInteger(compactAtInputTokens) || compactAtInputTokens < 0) {
    throw new Error(`BRAIN_COMPACT_AT_TOKENS must be a whole number of tokens (0 turns compaction off), got "${compactRaw}"`);
  }
  const shelterRaw = (env.BRAIN_IDLE_SHELTER ?? "").trim().toLowerCase();
  if (shelterRaw && !["on", "off"].includes(shelterRaw)) throw new Error(`BRAIN_IDLE_SHELTER must be on or off, got "${shelterRaw}"`);
  const owners = parseOwners(env.BRAIN_OWNERS);
  const teammates = parseOwners(env.BRAIN_TEAM, "BRAIN_TEAM");
  const listen = parseListenMode(env.BRAIN_LISTEN);
  const plannerModel = (env.BRAIN_PLANNER_MODEL ?? "").trim() || model;
  const plannerEffort = (env.BRAIN_PLANNER_REASONING_EFFORT ?? "").trim().toLowerCase() || (plannerModel === model ? effort : "");
  if (plannerEffort && !(REASONING_EFFORTS as readonly string[]).includes(plannerEffort)) throw new Error(`BRAIN_PLANNER_REASONING_EFFORT must be one of ${REASONING_EFFORTS.join(", ")} or empty, got "${plannerEffort}"`);
  noNone(plannerEffort, "BRAIN_PLANNER_REASONING_EFFORT");
  // A BRAIN_MODEL left in .env for the other provider fails at start, not at the first call.
  for (const [variable, name] of [["BRAIN_MODEL", model], ["BRAIN_PLANNER_MODEL", plannerModel]] as const) {
    const family = /^(gpt-|o\d)/i.test(name) ? "openai" : /^claude-/i.test(name) ? "anthropic" : /^gemini-/i.test(name) ? "gemini" : null;
    const named = { openai: "an OpenAI", anthropic: "a Claude", gemini: "a Gemini" } as const;
    // OpenRouter's ids and a server's names may be of any family.
    const other = family && family !== provider && Object.hasOwn(named, provider) ? named[family] : null;
    if (other) throw new Error(`${variable} "${name}" is ${other} model, but BRAIN_PROVIDER is ${provider}: set ${variable} to one of ${provider}'s models or leave it unset`);
  }
  return { provider, ...(custom ? { custom } : {}), apiKey, ...(provider === "compatible" ? { baseUrl } : {}), model, memoryDir, compactAtInputTokens, idleShelter: shelterRaw !== "off", owners, teammates, listen, plannerModel, ...(plannerEffort ? { plannerReasoningEffort: plannerEffort as ReasoningEffort } : {}), ...(effort ? { reasoningEffort: effort as ReasoningEffort } : {}) };
}
