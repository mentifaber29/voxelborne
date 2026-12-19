import { evaluate, type Condition } from "../core/conditions";
import type { WorldState } from "../core/worldState";
import type { JsonSchema } from "./llm/types";

export type StepStatus = "pending" | "in_progress" | "done";
const STATUSES: StepStatus[] = ["pending", "in_progress", "done"];

/**
 * What code saw of the programs that ran while a step was the current one. Kept with the plan so
 * that a later context, or a later process, does not repeat what already failed.
 */
export interface StepTries {
  programs: number;
  ok: number;
  errors: number;
  timeouts: number;
  interrupted: number;
  deaths: number;
  /** The latest programs that did not end ok, newest last, at most MAX_FAILURES_KEPT. */
  failures: Array<{ at: string; what: string }>;
}

export interface PlanStep {
  title: string;
  status: StepStatus;
  doneWhen?: Condition;
  /** The condition held at some moment since the step was set. Sticky: a later craft may use the items up. */
  verified: boolean;
  /** ISO time code first saw the condition hold. */
  verifiedAt?: string;
  /** Detail of the latest evaluation, e.g. "inventory *_log 2/3". */
  lastCheck?: string;
  /** The model's own note: what was tried on the step and how it went. */
  note?: string;
  /** Recorded by code: the programs run while this was the current step. */
  tries?: StepTries;
}

/** How a program ended, as far as a step's record of tries cares. */
export interface TryOutcome {
  status: "ok" | "error" | "timeout" | "interrupted";
  error?: { code: string; message: string; line?: number };
  died?: boolean;
}

/** Arguments of update_plan or a condition that do not have the expected shape. */
export class PlanInputError extends Error {}

const MAX_STEPS = 20;
const MAX_CONDITION_DEPTH = 5;

/** JSON Schema of a Condition from src/core/conditions.ts, written for strict mode. */
export const CONDITION_SCHEMA_DEFS: JsonSchema = {
  position: {
    type: "object",
    properties: { x: { type: "number" }, y: { type: "number" }, z: { type: "number" } },
    required: ["x", "y", "z"],
    additionalProperties: false
  },
  condition: {
    anyOf: [
      {
        type: "object",
        description: "At least `min` items whose name matches `item` (\"*\" wildcard, e.g. \"*_log\") in the inventory.",
        properties: { type: { type: "string", enum: ["inventory"] }, item: { type: "string" }, min: { type: "integer" } },
        required: ["type", "item", "min"],
        additionalProperties: false
      },
      {
        type: "object",
        description: "The block at `pos` matches `block` (\"*\" wildcard allowed).",
        properties: { type: { type: "string", enum: ["blockAt"] }, pos: { $ref: "#/$defs/position" }, block: { type: "string" } },
        required: ["type", "pos", "block"],
        additionalProperties: false
      },
      {
        type: "object",
        description: "The bot is within `range` blocks of `pos`.",
        properties: { type: { type: "string", enum: ["near"] }, pos: { $ref: "#/$defs/position" }, range: { type: "number" } },
        required: ["type", "pos", "range"],
        additionalProperties: false
      },
      {
        type: "object",
        description: "A block matching `block` (\"*\" wildcard) is within `range` blocks of the bot (range at most 64), e.g. an end_portal_frame.",
        properties: { type: { type: "string", enum: ["blockNear"] }, block: { type: "string" }, range: { type: "number" } },
        required: ["type", "block", "range"],
        additionalProperties: false
      },
      {
        type: "object",
        description:
          "What the chest or barrel at `pos` held when the bot last looked into it (mc.chestContents, mc.deposit or mc.withdraw): at least `min` items matching `item`. Code cannot see into a chest otherwise.",
        properties: { type: { type: "string", enum: ["chest"] }, pos: { $ref: "#/$defs/position" }, item: { type: "string" }, min: { type: "integer" } },
        required: ["type", "pos", "item", "min"],
        additionalProperties: false
      },
      {
        type: "object",
        description: "The bot is in this dimension: overworld, the_nether or the_end.",
        properties: { type: { type: "string", enum: ["dimension"] }, name: { type: "string" } },
        required: ["type", "name"],
        additionalProperties: false
      },
      {
        type: "object",
        description: "All of the conditions hold (all) or at least one does (any).",
        properties: { type: { type: "string", enum: ["all", "any"] }, of: { type: "array", items: { $ref: "#/$defs/condition" } } },
        required: ["type", "of"],
        additionalProperties: false
      }
    ]
  }
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function requireString(value: unknown, path: string): string {
  if (typeof value !== "string" || value.trim() === "") {
    throw new PlanInputError(`${path} must be a non-empty string, got ${JSON.stringify(value)}`);
  }
  return value.trim();
}

function requireNumber(value: unknown, path: string, min: number): number {
  if (typeof value !== "number" || !Number.isFinite(value) || value < min) {
    throw new PlanInputError(`${path} must be a number >= ${min}, got ${JSON.stringify(value)}`);
  }
  return value;
}

function requirePos(value: unknown, path: string): { x: number; y: number; z: number } {
  if (!isRecord(value)) throw new PlanInputError(`${path} must be {x, y, z}, got ${JSON.stringify(value)}`);
  const [x, y, z] = (["x", "y", "z"] as const).map((k) => requireNumber(value[k], `${path}.${k}`, Number.NEGATIVE_INFINITY));
  return { x, y, z };
}

const stripNamespace = (name: string): string => name.replace(/^minecraft:/, "");

/** Checks a condition the model wrote and returns it in the form `evaluate` expects. */
export function parseCondition(value: unknown, path = "done_when", depth = 0): Condition {
  if (depth > MAX_CONDITION_DEPTH) throw new PlanInputError(`${path} is nested too deeply`);
  if (!isRecord(value)) throw new PlanInputError(`${path} must be a condition object, got ${JSON.stringify(value)}`);
  switch (value.type) {
    case "inventory":
      return { type: "inventory", item: stripNamespace(requireString(value.item, `${path}.item`)), min: requireNumber(value.min, `${path}.min`, 0) };
    case "blockAt":
      return { type: "blockAt", pos: requirePos(value.pos, `${path}.pos`), block: stripNamespace(requireString(value.block, `${path}.block`)) };
    case "near":
      return { type: "near", pos: requirePos(value.pos, `${path}.pos`), range: requireNumber(value.range, `${path}.range`, 0) };
    case "blockNear":
      return { type: "blockNear", block: stripNamespace(requireString(value.block, `${path}.block`)), range: Math.min(64, requireNumber(value.range, `${path}.range`, 0)) };
    case "dimension":
      return { type: "dimension", name: stripNamespace(requireString(value.name, `${path}.name`)) };
    case "chest":
      return { type: "chest", pos: requirePos(value.pos, `${path}.pos`), item: stripNamespace(requireString(value.item, `${path}.item`)), min: requireNumber(value.min, `${path}.min`, 0) };
    case "all":
    case "any": {
      if (!Array.isArray(value.of) || value.of.length === 0) {
        throw new PlanInputError(`${path}.of must be a non-empty list of conditions`);
      }
      return { type: value.type, of: value.of.map((c, i) => parseCondition(c, `${path}.of[${i}]`, depth + 1)) };
    }
    default:
      throw new PlanInputError(`${path}.type must be one of inventory, blockAt, near, blockNear, dimension, chest, all, any; got ${JSON.stringify(value.type)}`);
  }
}

export interface StepInput {
  title: string;
  status: StepStatus;
  doneWhen?: Condition;
  /** The model's note; absent keeps the note the step had. */
  note?: string;
}

const MAX_NOTE = 300;
const MAX_CRITERION = 400;
/** Failed programs kept per step; with 20 steps the plan stays small enough to go into a context whole. */
export const MAX_FAILURES_KEPT = 3;
const MAX_FAILURE_TEXT = 200;

function optionalText(value: unknown, path: string, max: number): string | undefined {
  if (value === undefined || value === null) return undefined;
  if (typeof value !== "string") throw new PlanInputError(`${path} must be a string or null, got ${JSON.stringify(value)}`);
  const text = value.trim();
  if (text.length > max) throw new PlanInputError(`${path} is ${text.length} characters long; keep it under ${max}`);
  return text || undefined;
}

export function parseSteps(args: unknown): StepInput[] {
  const steps = isRecord(args) ? args.steps : undefined;
  if (!Array.isArray(steps) || steps.length === 0) {
    throw new PlanInputError("steps must be a non-empty list");
  }
  if (steps.length > MAX_STEPS) {
    throw new PlanInputError(`a plan has at most ${MAX_STEPS} steps, got ${steps.length}`);
  }
  return steps.map((raw, i) => {
    const path = `steps[${i}]`;
    if (!isRecord(raw)) throw new PlanInputError(`${path} must be an object`);
    const status = raw.status;
    if (typeof status !== "string" || !STATUSES.includes(status as StepStatus)) {
      throw new PlanInputError(`${path}.status must be one of ${STATUSES.join(", ")}, got ${JSON.stringify(status)}`);
    }
    const step: StepInput = { title: requireString(raw.title, `${path}.title`), status: status as StepStatus };
    if (raw.done_when !== undefined && raw.done_when !== null) {
      step.doneWhen = parseCondition(raw.done_when, `${path}.done_when`);
    }
    const note = optionalText(raw.note, `${path}.note`, MAX_NOTE);
    if (note) step.note = note;
    return step;
  });
}

/** update_plan's criterion: what will show that a goal code cannot check is reached; null keeps the stored one. */
export function parseCriterion(args: unknown): string | undefined {
  return optionalText(isRecord(args) ? args.criterion : undefined, "criterion", MAX_CRITERION);
}

const sameKey = (step: { title: string; doneWhen?: Condition }): string => `${step.title.toLowerCase()}|${JSON.stringify(step.doneWhen ?? null)}`;

/**
 * Which earlier step each new one is, so that what code recorded for a step survives an update:
 * the same title and condition first; then the same title (a changed condition must hold again);
 * then the same condition under another title, which a model writes when it rewords a step (in round
 * 1 a retitled step started with no tries). A step without a condition is never matched by its
 * condition alone. Every earlier step is matched once, the first that fits in order.
 */
export function matchSteps(
  earlier: readonly PlanStep[],
  inputs: readonly StepInput[]
): Array<{ step: PlanStep; how: "same" | "title" | "condition" } | undefined> {
  const used = new Set<PlanStep>();
  const result: Array<{ step: PlanStep; how: "same" | "title" | "condition" } | undefined> = inputs.map(() => undefined);
  const pass = (how: "same" | "title" | "condition", fits: (old: PlanStep, input: StepInput) => boolean): void => {
    inputs.forEach((input, i) => {
      if (result[i]) return;
      const found = earlier.find((old) => !used.has(old) && fits(old, input));
      if (!found) return;
      used.add(found);
      result[i] = { step: found, how };
    });
  };
  pass("same", (old, input) => sameKey(old) === sameKey(input));
  pass("title", (old, input) => old.title.toLowerCase() === input.title.toLowerCase());
  pass("condition", (old, input) => !!old.doneWhen && !!input.doneWhen && JSON.stringify(old.doneWhen) === JSON.stringify(input.doneWhen));
  return result;
}

const LABEL: Record<StepStatus, string> = { pending: "pending", in_progress: "in progress", done: "done" };

const clip = (text: string, max: number): string => (text.length > max ? `${text.slice(0, max)}...` : text);

/** "3 min ago" from an ISO time. */
export function ago(iso: string, now: Date): string {
  const seconds = (now.getTime() - Date.parse(iso)) / 1000;
  if (!Number.isFinite(seconds) || seconds < 60) return "just now";
  const minutes = Math.round(seconds / 60);
  return minutes < 120 ? `${minutes} min ago` : `${Math.round(minutes / 60)} h ago`;
}

function emptyTries(): StepTries {
  return { programs: 0, ok: 0, errors: 0, timeouts: 0, interrupted: 0, deaths: 0, failures: [] };
}

const copyStep = (step: PlanStep): PlanStep => JSON.parse(JSON.stringify(step)) as PlanStep;

/** "4 programs: 1 ok, 2 errors, 1 interrupted, 1 death; latest: 3 min ago error unreachable ...". */
export function triesText(tries: StepTries, now: Date, failuresShown = 2): string {
  const parts = [`${tries.ok} ok`];
  if (tries.errors) parts.push(`${tries.errors} error${tries.errors === 1 ? "" : "s"}`);
  if (tries.timeouts) parts.push(`${tries.timeouts} timed out`);
  if (tries.interrupted) parts.push(`${tries.interrupted} interrupted`);
  if (tries.deaths) parts.push(`${tries.deaths} death${tries.deaths === 1 ? "" : "s"}`);
  const failures = tries.failures.slice(-failuresShown).map((f) => `${ago(f.at, now)} ${f.what}`);
  return `${tries.programs} program${tries.programs === 1 ? "" : "s"} (${parts.join(", ")})${failures.length > 0 ? `; latest failures: ${failures.join(" | ")}` : ""}`;
}

export interface PlanOptions {
  now?: () => Date;
  /** Called after every change worth saving: an update, a step done, a program recorded. */
  onChange?: () => void;
}

/**
 * The model's plan. Steps with a `doneWhen` condition are done when code says so: the
 * condition is evaluated against the world on every update and check, and once it has held
 * the step stays done. A step the model calls done whose condition never held is not done.
 * Code also keeps, per step, when its condition first held and what the programs run for it
 * did; the model can add a note. All of it is saved, so a later process can go on from it.
 */
export class Plan {
  private steps: PlanStep[] = [];
  private criterionText: string | undefined;
  private readonly now: () => Date;

  constructor(private readonly options: PlanOptions = {}) {
    this.now = options.now ?? (() => new Date());
  }

  get current(): readonly PlanStep[] {
    return this.steps;
  }

  /** What the model said will show that the goal is reached, when code cannot check it. */
  get criterion(): string | undefined {
    return this.criterionText;
  }

  /** Takes over steps saved by an earlier context or process. */
  restore(steps: readonly PlanStep[], criterion?: string): void {
    this.steps = steps.map(copyStep);
    this.criterionText = criterion;
  }

  /** A copy of the steps, for the plan file. */
  saved(): PlanStep[] {
    return this.steps.map(copyStep);
  }

  /**
   * True when the plan would have no stated end: its last step has no condition and no criterion
   * is stored or given. Such a plan is refused.
   */
  lacksEnd(inputs: readonly StepInput[], criterion: string | undefined): boolean {
    const last = inputs[inputs.length - 1];
    return !!last && !last.doneWhen && !(criterion ?? this.criterionText);
  }

  /** Replaces the plan and reports, step by step, what the checks say. */
  update(inputs: StepInput[], state: WorldState, criterion?: string): string {
    const matches = matchSteps(this.steps, inputs);
    if (criterion) this.criterionText = criterion;
    const at = this.now().toISOString();
    const lines: string[] = [];
    this.steps = inputs.map((input, i) => {
      const match = matches[i];
      // Same condition (with the same title or renamed): what code saw of it holds. Same title only: the note and tries.
      const earlier = match && match.how !== "title" ? match.step : undefined;
      const similar = match?.step;
      const step: PlanStep = { title: input.title, status: input.status, verified: earlier?.verified ?? false };
      if (earlier?.verifiedAt) step.verifiedAt = earlier.verifiedAt;
      if (input.doneWhen) step.doneWhen = input.doneWhen;
      const note = input.note ?? similar?.note;
      if (note) step.note = note;
      if (similar?.tries) step.tries = JSON.parse(JSON.stringify(similar.tries)) as StepTries;
      const n = `${i + 1}.`;
      if (!step.doneWhen) {
        lines.push(`${n} [${LABEL[step.status]}] ${step.title} (no check)`);
        return step;
      }
      const check = evaluate(step.doneWhen, state);
      step.lastCheck = check.detail;
      if (check.ok && !step.verified) {
        step.verified = true;
        step.verifiedAt = at;
      }
      if (step.verified) {
        step.status = "done";
        lines.push(`${n} [done] ${step.title} (check ${check.ok ? "holds" : "held earlier"}: ${check.detail})`);
      } else if (input.status === "done") {
        step.status = "in_progress";
        lines.push(`${n} [NOT DONE] ${step.title}: you marked it done, but its check fails: ${check.detail}. Kept as in progress.`);
      } else {
        lines.push(`${n} [${LABEL[step.status]}] ${step.title} (check: ${check.detail})`);
      }
      return step;
    });
    this.options.onChange?.();
    const next = this.next();
    const end = this.criterionText ? [`Criterion for the end: ${this.criterionText}`] : [];
    return [`Plan stored, ${this.steps.length} steps:`, ...lines, ...end, next ? `Next: ${next}` : "Every step is done."].join("\n");
  }

  /**
   * Evaluates the conditions of the steps not yet done. Steps whose condition holds become
   * done; their numbers (1-based) are returned.
   */
  check(state: WorldState): number[] {
    const newlyDone: number[] = [];
    const at = this.now().toISOString();
    this.steps.forEach((step, i) => {
      if (step.verified || !step.doneWhen) return;
      const check = evaluate(step.doneWhen, state);
      step.lastCheck = check.detail;
      if (check.ok) {
        step.verified = true;
        step.verifiedAt = at;
        step.status = "done";
        newlyDone.push(i + 1);
      }
    });
    if (newlyDone.length > 0) this.options.onChange?.();
    return newlyDone;
  }

  /** The step programs work on now: the first in progress, else the first not done; -1 when none. */
  currentIndex(): number {
    const index = this.steps.findIndex((s) => s.status === "in_progress");
    return index >= 0 ? index : this.steps.findIndex((s) => s.status !== "done");
  }

  /** Notes what a program run for step `index` (0-based) came to. */
  recordTry(index: number, outcome: TryOutcome): void {
    const step = this.steps[index];
    if (!step) return;
    const tries = (step.tries ??= emptyTries());
    tries.programs += 1;
    if (outcome.status === "ok") tries.ok += 1;
    else if (outcome.status === "error") tries.errors += 1;
    else if (outcome.status === "timeout") tries.timeouts += 1;
    else tries.interrupted += 1;
    if (outcome.died) tries.deaths += 1;
    if (outcome.status !== "ok") {
      const error = outcome.error ? `${outcome.error.code}${outcome.error.line !== undefined ? ` at line ${outcome.error.line}` : ""}: ${outcome.error.message}` : "";
      const what = `${outcome.died ? "died; " : ""}${outcome.status}${error ? ` ${error}` : ""}`;
      tries.failures.push({ at: this.now().toISOString(), what: clip(what.replace(/\s+/g, " "), MAX_FAILURE_TEXT) });
      if (tries.failures.length > MAX_FAILURES_KEPT) tries.failures.splice(0, tries.failures.length - MAX_FAILURES_KEPT);
    }
    this.options.onChange?.();
  }

  /** One line about the plan for a tool result: what just got done and what comes next. */
  progress(newlyDone: number[]): string {
    if (this.steps.length === 0) return "Plan: none yet. Call update_plan.";
    const parts = newlyDone.map((n) => {
      const step = this.steps[n - 1];
      return `step ${n} "${step.title}" is now done (${step.lastCheck ?? "checked"})`;
    });
    const next = this.next();
    parts.push(next ? `next: ${next}` : "every step is done");
    return `Plan: ${parts.join("; ")}.`;
  }

  /** The whole plan with each step's status and latest check. */
  describe(): string {
    if (this.steps.length === 0) return "Plan: none yet.";
    const lines = this.steps.map((step, i) => {
      const check = step.doneWhen ? ` (check${step.verified ? " held" : ""}: ${step.lastCheck ?? "not evaluated"})` : " (no check)";
      return `${i + 1}. [${LABEL[step.status]}] ${step.title}${check}`;
    });
    const next = this.next();
    return ["Plan:", ...lines, next ? `Next: ${next}` : "Every step is done."].join("\n");
  }

  /**
   * The plan for the start of a fresh context (a compaction, a resumed task): for every step
   * what was (done, and when code saw its check hold) and what is (whether its check holds now),
   * with what was tried on it and the note. A step done before may not hold now, after a death
   * or a craft that used its items up: the model has to see that and decide.
   */
  describeNow(state: WorldState, heading = "Plan, each step with what was (when its check held) and what is (its check now):"): string {
    if (this.steps.length === 0) return "Plan: none yet.";
    const now = this.now();
    // A step whose check holds now is done from now on, as any check would make it.
    this.check(state);
    const lines: string[] = [];
    this.steps.forEach((step, i) => {
      let line = `${i + 1}. [${LABEL[step.status]}] ${step.title}.`;
      if (step.doneWhen) {
        const check = evaluate(step.doneWhen, state);
        step.lastCheck = check.detail;
        const was = step.verified ? `held ${step.verifiedAt ? ago(step.verifiedAt, now) : "earlier"}` : "never held";
        line += ` Was: ${was}. Now: ${check.ok ? "holds" : "does NOT hold"} (${check.detail}).`;
      } else {
        line += step.status === "done" ? " No check; marked done." : " No check.";
      }
      lines.push(line);
      if (step.tries && step.tries.programs > 0 && step.status !== "done") lines.push(`   Tried: ${triesText(step.tries, now)}.`);
      if (step.note) lines.push(`   Note: ${step.note}`);
    });
    const end = this.criterionText ? [`Criterion for the end: ${this.criterionText}`] : [];
    const next = this.next();
    return [heading, ...lines, ...end, next ? `Next: ${next}` : "Every step is done."].join("\n");
  }

  private next(): string | null {
    const i = this.currentIndex();
    if (i < 0) return null;
    const step = this.steps[i];
    const check = step.doneWhen ? ` (check: ${step.lastCheck ?? "not evaluated"})` : "";
    return `step ${i + 1} "${step.title}"${check}`;
  }
}
