import fs from "node:fs";
import path from "node:path";
import { LockBusyError, fileSignature, withFileLock, writeAtomic } from "../brain/memory/files";
import type { LlmClient, LlmRequest, LlmResponse, LlmUsage } from "../brain/llm/types";
import { costOf } from "./price";
import { SettingsError, readSettings, settingsFile } from "./settings";
import type { BudgetView, ControlSettings, ModelPrice, UsageByModel, UsageKind, UsageMinute, UsageReport, UsageRow, UsageSource, UsageTotal } from "./types";

/**
 * The owner's budget: a hard limit in tokens and in dollars over every model call of
 * `npm run agent`, counted since the owner last reset it, over all its processes (one per server).
 *
 * - The spending is a ledger file beside the settings (`<BRAIN_MEMORY_DIR>/budget.json`): tokens
 *   by model and the dollars they cost at the price of the moment, added under the files' lock
 *   after every call, so two agent processes add up.
 * - The limits and prices are read from the settings file whenever it changed, so a change in the
 *   dashboard holds at once, in every process.
 * - Tokens count as the loop's own token limit counts them: every input token, cached ones too,
 *   plus output.
 * - Since w9 it is one budget over the agents and the build pipeline: every call is also counted by
 *   who made it (an agent, its planning step, a design, the pipeline's composer and drafter, which
 *   the planner reports through `POST /control/usage`), by building, and by minute, for the
 *   dashboard's usage tab; the planner asks `GET /control/budget/allow` before its calls.
 * - Since 6v the eval runs are in it too (kind "eval", src/control/evalUsage.ts), in the statistics
 *   only: their calls go to the sources, buildings and minutes like any, but their tokens and
 *   dollars are kept apart (`eval`), so the limit never counts them and never stops a run. The
 *   top-level figures stay the limit's, as a process of before reads them.
 */

export const LEDGER_FILE_NAME = "budget.json";

/** The one kind outside the limit (6v): an eval run's calls are in the statistics only. */
export const UNLIMITED_KIND: UsageKind = "eval";

interface Attributed {
  kind: UsageKind;
  who: string;
  label: string;
  byModel: Record<string, UsageByModel>;
}

interface Minute extends UsageMinute {
  /** 6v: of these, the eval runs'. */
  eval?: UsageMinute;
}

/** 6v: the eval runs' tokens and dollars, apart from the limit's. */
interface EvalPart {
  dollars: number;
  unpricedTokens: number;
  byModel: Record<string, UsageByModel>;
}

interface Ledger {
  version: 1;
  /** ISO time of the last reset. */
  since: string;
  /** What the limit counts: every call but the eval runs' (6v). */
  dollars: number;
  unpricedTokens: number;
  byModel: Record<string, UsageByModel>;
  /** w9: by who made the call ("agent:Bot", "drafter:cottage-one"); absent in a ledger of before. */
  bySource?: Record<string, Attributed>;
  /** w9: by building ("<plan>/<plot>", "design/<name>"). */
  byBuilding?: Record<string, Attributed>;
  /** w9: per minute, UTC "YYYY-MM-DDTHH:MM", every call. */
  byMinute?: Record<string, Minute>;
  /** 6v: the eval runs' calls, never under the limit; absent in a ledger of before. */
  eval?: EvalPart;
}

const emptyMinute = (): UsageMinute => ({ calls: 0, tokens: 0, cachedInputTokens: 0, dollars: 0 });

function addMinute(into: UsageMinute, from: UsageMinute): void {
  into.calls += from.calls;
  into.tokens += from.tokens;
  into.cachedInputTokens += from.cachedInputTokens;
  into.dollars += from.dollars;
}

/** Minutes the ledger keeps (two days of calls); the oldest go first. */
const MAX_MINUTES = 2880;

/** Where a call is counted when its client says nothing of who made it. */
const DEFAULT_SOURCE: UsageSource = { kind: "agent", who: "agent" };

const sourceKey = (s: UsageSource): string => `${s.kind}:${s.who}`;

function addAttributed(into: Record<string, Attributed>, key: string, head: Omit<Attributed, "byModel">, from: Record<string, UsageByModel>): void {
  const row = (into[key] ??= { ...head, byModel: {} });
  for (const [model, u] of Object.entries(from)) addTo(row.byModel, model, u);
}

function addMinutes(into: Record<string, Minute>, from: Record<string, Minute>): void {
  for (const [minute, m] of Object.entries(from)) {
    const row = (into[minute] ??= emptyMinute());
    addMinute(row, m);
    if (m.eval) addMinute((row.eval ??= emptyMinute()), m.eval);
  }
  const keys = Object.keys(into);
  if (keys.length > MAX_MINUTES) for (const k of keys.sort().slice(0, keys.length - MAX_MINUTES)) delete into[k];
}

/** Adds `from`'s attributed parts (sources, buildings, minutes) and its eval runs' part into `into`. */
function addParts(into: Ledger, from: Ledger): void {
  if (from.bySource) for (const [k, a] of Object.entries(from.bySource)) addAttributed((into.bySource ??= {}), k, { kind: a.kind, who: a.who, label: a.label }, a.byModel);
  if (from.byBuilding) for (const [k, a] of Object.entries(from.byBuilding)) addAttributed((into.byBuilding ??= {}), k, { kind: a.kind, who: a.who, label: a.label }, a.byModel);
  if (from.byMinute) addMinutes((into.byMinute ??= {}), from.byMinute);
  if (from.eval) {
    const part = (into.eval ??= emptyEval());
    for (const [model, u] of Object.entries(from.eval.byModel)) addTo(part.byModel, model, u);
    part.dollars += from.eval.dollars;
    part.unpricedTokens += from.eval.unpricedTokens;
  }
}

const emptyEval = (): EvalPart => ({ dollars: 0, unpricedTokens: 0, byModel: {} });

/** A part summed: its calls and tokens by model, its dollars as counted at the price of each call. */
function totalOf(part: EvalPart): UsageTotal {
  const sum = sumOf(part.byModel);
  return { ...sum, dollars: part.dollars, tokens: tokensOf(sum), unpricedTokens: part.unpricedTokens };
}

/** Whether a ledger part holds no call (what a process holds back). */
const noCalls = (l: Ledger): boolean => Object.keys(l.byModel).length === 0 && Object.keys(l.eval?.byModel ?? {}).length === 0;

function sumOf(byModel: Record<string, UsageByModel>): UsageByModel {
  const out = emptyUsage();
  for (const u of Object.values(byModel)) addTo({ x: out }, "x", u);
  return out;
}

const emptyUsage = (): UsageByModel => ({ calls: 0, inputTokens: 0, cachedInputTokens: 0, outputTokens: 0, dollars: 0 });

/** The model's name without its provider: "openai:gpt-6-luna" is "gpt-6-luna". */
export function modelName(clientName: string): string {
  const i = clientName.indexOf(":");
  return i === -1 ? clientName : clientName.slice(i + 1);
}

export { costOf };

const tokensOf = (u: { inputTokens: number; outputTokens: number }): number => u.inputTokens + u.outputTokens;

function addTo(into: Record<string, UsageByModel>, model: string, usage: UsageByModel): void {
  const row = (into[model] ??= emptyUsage());
  row.calls += usage.calls;
  row.inputTokens += usage.inputTokens;
  row.cachedInputTokens += usage.cachedInputTokens;
  if (usage.cacheWriteTokens) row.cacheWriteTokens = (row.cacheWriteTokens ?? 0) + usage.cacheWriteTokens;
  row.outputTokens += usage.outputTokens;
  row.dollars = row.dollars === null || usage.dollars === null ? null : row.dollars + usage.dollars;
}

/** A thousands-separated whole number, for the messages. */
const whole = (n: number): string => Math.round(n).toLocaleString("en-US");

export interface BudgetOptions {
  /** BRAIN_MEMORY_DIR: the settings file and the ledger are there. */
  root: string;
  now?: () => Date;
}

export class Budget {
  readonly ledgerFile: string;
  private readonly now: () => Date;
  /** Spent by this process and not yet in the ledger file (its lock was busy). */
  private pending: Ledger;
  /** This process since its start, never reset. */
  private readonly own: { dollars: number; unpricedTokens: number; byModel: Record<string, UsageByModel> } = { dollars: 0, unpricedTokens: 0, byModel: {} };
  private ledgerCache: { signature: string | null; ledger: Ledger & { broken?: string } } | null = null;
  private readonly startedAt: string;
  private settingsCache: { signature: string | null; settings: ControlSettings; error: string | null } | null = null;
  private readonly models = new Set<string>();
  private readonly selfPriced = new Set<string>();
  private readonly listeners = new Set<() => void>();

  constructor(private readonly options: BudgetOptions) {
    this.now = options.now ?? (() => new Date());
    this.ledgerFile = path.join(options.root, LEDGER_FILE_NAME);
    this.startedAt = this.now().toISOString();
    this.pending = this.emptyLedger();
  }

  private emptyLedger(): Ledger {
    return { version: 1, since: this.now().toISOString(), dollars: 0, unpricedTokens: 0, byModel: {} };
  }

  /** The settings as the file has them now (a file broken meanwhile keeps the last good ones, and says so). */
  settings(): ControlSettings {
    const file = settingsFile(this.options.root);
    const signature = fileSignature(file);
    if (this.settingsCache && this.settingsCache.signature === signature) return this.settingsCache.settings;
    try {
      this.settingsCache = { signature, settings: readSettings(this.options.root).settings, error: null };
    } catch (error) {
      if (!(error instanceof SettingsError) || !this.settingsCache) throw error;
      this.settingsCache = { ...this.settingsCache, signature, error: error.message };
    }
    return this.settingsCache.settings;
  }

  /**
   * The ledger file; none yet is nothing spent since this process started. One that cannot be read
   * counts as spent (`broken`): a hard limit must not start from zero because its file went bad.
   */
  private readLedger(): Ledger & { broken?: string } {
    const signature = fileSignature(this.ledgerFile);
    if (this.ledgerCache && this.ledgerCache.signature === signature) return this.ledgerCache.ledger;
    let ledger: Ledger & { broken?: string };
    if (signature === null) {
      ledger = { ...this.emptyLedger(), since: this.startedAt };
    } else {
      try {
        const raw = JSON.parse(fs.readFileSync(this.ledgerFile, "utf8")) as Ledger;
        if (!raw || raw.version !== 1 || typeof raw.since !== "string" || typeof raw.byModel !== "object" || typeof raw.dollars !== "number") throw new Error("not a ledger of version 1");
        ledger = raw;
      } catch (error) {
        ledger = { ...this.emptyLedger(), broken: error instanceof Error ? error.message : String(error) };
      }
    }
    this.ledgerCache = { signature, ledger };
    return ledger;
  }

  /** The ledger as it stands, with what this process still holds back. */
  private spentNow(): Ledger & { broken?: string } {
    const file = this.readLedger();
    const out: Ledger & { broken?: string } = {
      ...file,
      byModel: structuredClone(file.byModel),
      bySource: structuredClone(file.bySource ?? {}),
      byBuilding: structuredClone(file.byBuilding ?? {}),
      byMinute: structuredClone(file.byMinute ?? {}),
      eval: structuredClone(file.eval ?? emptyEval()),
      dollars: file.dollars + this.pending.dollars,
      unpricedTokens: file.unpricedTokens + this.pending.unpricedTokens
    };
    for (const [model, u] of Object.entries(this.pending.byModel)) addTo(out.byModel, model, u);
    addParts(out, this.pending);
    return out;
  }

  /**
   * A model the process uses (the working model, the planner's): listed when it has no price,
   * unless its client says what each call cost (llm4: `selfPriced`, OpenRouter, a local server, an
   * entry of the providers file with the model's price).
   */
  use(clientName: string, selfPriced = false): void {
    this.models.add(modelName(clientName));
    if (selfPriced) this.selfPriced.add(modelName(clientName));
  }

  priceOf(clientName: string): ModelPrice | null {
    return this.settings().prices[modelName(clientName)] ?? null;
  }

  /** Models in use without a price while a dollar limit is set: their dollars cannot be counted. */
  unpricedModels(): string[] {
    const s = this.settings();
    if (s.budget.maxDollars === null) return [];
    return [...this.models].filter((m) => !s.prices[m] && !this.selfPriced.has(m));
  }

  /**
   * Adds one call's usage: to this process's totals and to the ledger (later, when its lock is busy
   * now), by model, by who made it (`source`, w9), by building and by minute. An eval run's call
   * (kind "eval", 6v) goes to the ledger's eval part instead of the limit's figures.
   */
  record(clientName: string, usage: LlmUsage, source: UsageSource = DEFAULT_SOURCE): void {
    const model = modelName(clientName);
    this.models.add(model);
    const dollars = costOf(this.priceOf(clientName), usage);
    const row: UsageByModel = { calls: 1, inputTokens: usage.inputTokens, cachedInputTokens: usage.cachedInputTokens, ...(usage.cacheWriteTokens ? { cacheWriteTokens: usage.cacheWriteTokens } : {}), outputTokens: usage.outputTokens, dollars };
    const limited = source.kind !== UNLIMITED_KIND;
    // The limit's figures, or the eval runs' apart from them.
    const part: EvalPart = limited ? this.pending : (this.pending.eval ??= emptyEval());
    addTo(this.own.byModel, model, row);
    addTo(part.byModel, model, row);
    const head = { kind: source.kind, who: source.who, label: source.who };
    addAttributed((this.pending.bySource ??= {}), sourceKey(source), head, { [model]: row });
    if (source.building) addAttributed((this.pending.byBuilding ??= {}), source.building, { ...head, label: source.label ?? source.who }, { [model]: row });
    const minute = this.now().toISOString().slice(0, 16);
    const one: UsageMinute = { calls: 1, tokens: tokensOf(usage), cachedInputTokens: usage.cachedInputTokens, dollars: dollars ?? 0 };
    addMinutes((this.pending.byMinute ??= {}), { [minute]: limited ? one : { ...one, eval: { ...one } } });
    if (dollars === null) {
      this.own.unpricedTokens += tokensOf(usage);
      part.unpricedTokens += tokensOf(usage);
    } else {
      this.own.dollars += dollars;
      part.dollars += dollars;
    }
    this.flush();
    for (const listener of this.listeners) listener();
  }

  /** Writes what this process holds back into the ledger; keeps it for the next call when the lock is busy. */
  flush(): boolean {
    if (noCalls(this.pending)) return true;
    try {
      fs.mkdirSync(path.dirname(this.ledgerFile), { recursive: true });
      withFileLock(this.ledgerFile, () => {
        this.ledgerCache = null;
        const read = this.readLedger();
        // A ledger that cannot be read is left for the owner to look at and reset, not overwritten.
        if (read.broken) throw new LockBusyError(`the ledger cannot be read: ${read.broken}`);
        const ledger: Ledger = structuredClone(read);
        for (const [model, u] of Object.entries(this.pending.byModel)) addTo(ledger.byModel, model, u);
        addParts(ledger, this.pending);
        ledger.dollars += this.pending.dollars;
        ledger.unpricedTokens += this.pending.unpricedTokens;
        writeAtomic(this.ledgerFile, ledger);
        this.ledgerCache = null;
      });
    } catch (error) {
      if (error instanceof LockBusyError) return false;
      throw error;
    }
    this.pending = this.emptyLedger();
    return true;
  }

  /** Starts counting again from now, for every process (the dashboard's reset). */
  reset(): void {
    fs.mkdirSync(path.dirname(this.ledgerFile), { recursive: true });
    withFileLock(this.ledgerFile, () => writeAtomic(this.ledgerFile, this.emptyLedger()));
    this.pending = this.emptyLedger();
    this.ledgerCache = null;
    for (const listener of this.listeners) listener();
  }

  /** Why no model call may be made now (a limit reached), or null. */
  exhausted(): string | null {
    const { budget } = this.settings();
    if (budget.maxTokens === null && budget.maxDollars === null) return null;
    const spent = this.spentNow();
    if (spent.broken) return `the owner's budget cannot be counted: its ledger ${this.ledgerFile} cannot be read (${spent.broken}); reset the budget in the dashboard`;
    const since = spent.since.slice(0, 16).replace("T", " ");
    const where = `raise or reset it in the dashboard, or in ${settingsFile(this.options.root)}`;
    const tokens = Object.values(spent.byModel).reduce((n, u) => n + tokensOf(u), 0);
    if (budget.maxTokens !== null && tokens >= budget.maxTokens) return `the owner's budget is spent: ${whole(tokens)} of ${whole(budget.maxTokens)} tokens since ${since} UTC (${where})`;
    if (budget.maxDollars !== null && spent.dollars >= budget.maxDollars) return `the owner's budget is spent: $${spent.dollars.toFixed(4)} of $${budget.maxDollars.toFixed(2)} since ${since} UTC (${where})`;
    return null;
  }

  /** Called after every recorded call and every reset (the dashboard's stream). */
  onChange(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  /**
   * The usage tab's overview (w9): the ledger since the last reset, by model, source, building and
   * minute; since 6v every figure with the eval runs, and the limit's and the eval runs' apart.
   */
  report(): UsageReport {
    const spent = this.spentNow();
    const rows = (from: Record<string, Attributed> | undefined): UsageRow[] =>
      Object.entries(from ?? {})
        .map(([key, a]) => ({ key, kind: a.kind, who: a.who, label: a.label, total: sumOf(a.byModel), byModel: a.byModel }))
        .sort((x, y) => tokensOf(y.total) - tokensOf(x.total));
    const evalPart = spent.eval ?? emptyEval();
    const limited = totalOf(spent);
    const evals = totalOf(evalPart);
    const byModel = structuredClone(spent.byModel);
    for (const [model, u] of Object.entries(evalPart.byModel)) addTo(byModel, model, u);
    const all = sumOf(byModel);
    return {
      since: spent.since,
      now: this.now().toISOString(),
      limits: { ...this.settings().budget },
      exhausted: this.exhausted(),
      total: { ...all, dollars: limited.dollars + evals.dollars, tokens: tokensOf(all), unpricedTokens: limited.unpricedTokens + evals.unpricedTokens },
      limited,
      eval: evals,
      byModel,
      evalByModel: evalPart.byModel,
      bySource: rows(spent.bySource),
      byBuilding: rows(spent.byBuilding),
      timeline: Object.entries(spent.byMinute ?? {})
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([minute, m]) => ({ minute, calls: m.calls, tokens: m.tokens, cachedInputTokens: m.cachedInputTokens, dollars: m.dollars, eval: m.eval ?? emptyMinute() })),
      ledgerFile: this.ledgerFile
    };
  }

  view(): BudgetView {
    const spent = this.spentNow();
    const evals = totalOf(spent.eval ?? emptyEval());
    return {
      limits: { ...this.settings().budget },
      spent: { since: spent.since, tokens: Object.values(spent.byModel).reduce((n, u) => n + tokensOf(u), 0), dollars: spent.dollars, unpricedTokens: spent.unpricedTokens, byModel: spent.byModel },
      eval: { calls: evals.calls, tokens: evals.tokens, dollars: evals.dollars, unpricedTokens: evals.unpricedTokens },
      process: { tokens: Object.values(this.own.byModel).reduce((n, u) => n + tokensOf(u), 0), dollars: this.own.dollars, unpricedTokens: this.own.unpricedTokens, byModel: structuredClone(this.own.byModel) },
      exhausted: this.exhausted(),
      unpricedModels: this.unpricedModels(),
      ledgerFile: this.ledgerFile
    };
  }
}

/** A request refused because the owner's budget is spent. Not a failure on the way: it is not tried again. */
export class BudgetSpentError extends Error {
  constructor(reason: string) {
    super(reason);
    this.name = "BudgetSpentError";
  }
}

/**
 * The client every model call of the agent process goes through: before a call it refuses when the
 * budget is spent, after it adds the usage. `limit()` is what the loop asks before each turn
 * (LlmClient.limit), so a task ends as a limit, its plan kept, instead of failing in a call.
 */
export function budgetedClient(inner: LlmClient, budget: Budget, source: UsageSource = DEFAULT_SOURCE): BudgetedClient {
  budget.use(inner.name, inner.selfPriced === true);
  return {
    name: inner.name,
    ...(inner.selfPriced ? { selfPriced: true } : {}),
    // warm1: a keep-alive goes through here too, so its read is counted as any call's.
    ...(inner.warms ? { warms: true } : {}),
    limit: () => budget.exhausted(),
    async complete(request: LlmRequest): Promise<LlmResponse> {
      const spent = budget.exhausted();
      if (spent) throw new BudgetSpentError(spent);
      const response = await inner.complete(request);
      budget.record(inner.name, response.usage, source);
      return response;
    },
    as: (other) => budgetedClient(inner, budget, other)
  };
}

/** A budgeted client that can count its calls for another (w9: a sub-agent on its root's client). */
export interface BudgetedClient extends LlmClient {
  as(source: UsageSource): BudgetedClient;
}

/** The client counting for `source` when it is a budgeted one; any other client as it is. */
export function attributedTo(client: LlmClient, source: UsageSource): LlmClient {
  const as = (client as Partial<BudgetedClient>).as;
  return typeof as === "function" ? as.call(client, source) : client;
}
