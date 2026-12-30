import vm from "node:vm";
import type { McApi } from "./api";
import { ActionError } from "./errors";

export type ProgramStatus =
  /** Ran to the end. */
  | "ok"
  /** Threw: an action failed (ActionError code) or the code itself is wrong. */
  | "error"
  /** Hit its time limit. */
  | "timeout"
  /** Stopped from outside, e.g. by a reflex; the error says why. */
  | "interrupted";

export interface ProgramError {
  /** An ActionError code, or "program_error" / "syntax_error" for mistakes in the code. */
  code: string;
  message: string;
  data?: Record<string, unknown>;
  /** Line in the program where it happened, when known. For an error inside a helper, the line that called it. */
  line?: number;
  /** Set when the error happened inside a helper: its name and the line within the helper's code. */
  helper?: { name: string; line?: number };
}

/** A named function the program can call as `helpers.<name>(...)`. `code` is a function expression. */
export interface HelperSource {
  name: string;
  code: string;
}

export interface ProgramOutcome {
  status: ProgramStatus;
  /** What the program returned, reduced to JSON. */
  value?: unknown;
  error?: ProgramError;
  /** What the program wrote with log(). */
  logs: string[];
}

export const DEFAULT_PROGRAM_TIMEOUT_MS = 120000;
export const MAX_PROGRAM_TIMEOUT_MS = 600000;

const SYNC_NAMES = ["observe", "inventory", "findBlocks", "blockAt", "nearbyEntities", "recipes", "toolsFor", "nearestLand"] as const;
const ASYNC_NAMES = [
  "goTo",
  "sneakTo",
  "buryWarden",
  "fightGolem",
  "fightWither",
  "mine",
  "collect",
  "place",
  "placeNearby",
  "craft",
  "smelt",
  "equip",
  "eat",
  "attack",
  "wait",
  "chestContents",
  "deposit",
  "withdraw",
  "sleep",
  "digDown",
  "pillar",
  "useOn",
  "wearArmor",
  "enterPortal",
  "shoot",
  "smashCrystal",
  "useItem",
  "chat",
  "whisper",
  "give",
  "breathe",
  "bridge",
  "obsidian",
  "castPortal",
  "findFortress",
  "boatDown",
  "findSpawner",
  "findStronghold",
  "blazeCage",
  "keepSpawner",
  "pearlHunt",
  "gatherFood",
  "exploreCave",
  "stripMine",
  "trade",
  "mount",
  "dismount"
] as const;

/** Every name the sandbox's `mc` offers. */
export const MC_NAMES: ReadonlyArray<keyof McApi> = [...SYNC_NAMES, ...ASYNC_NAMES];
// The compiler refuses a method of McApi that the sandbox does not offer.
type NotOffered = Exclude<keyof McApi, (typeof SYNC_NAMES)[number] | (typeof ASYNC_NAMES)[number]>;
const everyMethodOffered: [NotOffered] extends [never] ? true : NotOffered = true;
void everyMethodOffered;

const HELPER_NAME = /^[A-Za-z_$][\w$]{0,40}$/;
const HELPER_FILE = /helper:([A-Za-z_$][\w$]*)\.js:(\d+)/;

const MAX_LOG_LINES = 200;
const MAX_LOG_LINE_LENGTH = 500;
const MAX_VALUE_LENGTH = 4000;
/** How long a stopped program gets to unwind before it is reported anyway. */
const UNWIND_GRACE_MS = 3000;
/** A stopped program that keeps calling actions gets this many refusals, then its calls never return. */
const REFUSALS_BEFORE_PARKING = 20;

/**
 * Runs inside the sandbox and builds `mc`, `log` and `console` there. Everything crosses the
 * boundary as JSON text, so the program only ever holds objects of its own realm and has no
 * handle on the host (no require, process, timers or network).
 */
const BOOTSTRAP = `(function (host) {
  const decode = (json) => {
    const reply = JSON.parse(json);
    if (reply.err) {
      const error = new Error(reply.err.message);
      error.name = "ActionError";
      error.code = reply.err.code;
      error.data = reply.err.data;
      throw error;
    }
    return reply.ok;
  };
  const show = (value) => {
    if (typeof value === "string") return value;
    if (value instanceof Error) return value.name + ": " + value.message;
    try { const text = JSON.stringify(value); return text === undefined ? String(value) : text; } catch { return String(value); }
  };
  const mc = {};
  for (const name of host.syncNames) {
    mc[name] = (...args) => decode(host.callSync(name, JSON.stringify(args)));
  }
  for (const name of host.asyncNames) {
    mc[name] = (...args) => new Promise((resolve) => host.callAsync(name, JSON.stringify(args), resolve)).then(decode);
  }
  const log = (...args) => { host.log(args.map(show).join(" ")); };
  globalThis.mc = Object.freeze(mc);
  globalThis.log = log;
  globalThis.console = Object.freeze({ log, info: log, warn: log, error: log, debug: log });
})`;

function encodeError(error: unknown): string {
  if (error instanceof ActionError) {
    return JSON.stringify({ err: error.toJSON() });
  }
  const message = error instanceof Error ? `${error.name}: ${error.message}` : String(error);
  return JSON.stringify({ err: { code: "failed", message: `internal error: ${message}`, data: {} } });
}

function encodeValue(value: unknown): string {
  return JSON.stringify({ ok: value === undefined ? null : value });
}

/** JSON turns a skipped optional argument into null; give the actions their `undefined` back. */
function decodeArgs(json: string): unknown[] {
  const args = JSON.parse(json) as unknown[];
  return args.map((arg) => (arg === null ? undefined : arg));
}

/**
 * Where in the program (and in which helper) an error happened, from its stack. The innermost
 * frame that belongs to the program or a helper decides; the program line is the first program
 * frame, which for an error inside a helper is the line that called it.
 */
export function locateError(stack: string): { line?: number; helper?: { name: string; line?: number } } {
  const out: { line?: number; helper?: { name: string; line?: number } } = {};
  for (const frame of stack.split("\n")) {
    const inProgram = /program\.js:(\d+)/.exec(frame);
    const inHelper = HELPER_FILE.exec(frame);
    if (inHelper && out.line === undefined && !out.helper) {
      out.helper = { name: inHelper[1], line: Number(inHelper[2]) };
    } else if (inProgram && out.line === undefined) {
      out.line = Number(inProgram[1]);
    }
  }
  return out;
}

/**
 * Each program's realm, by its own Promise.prototype (an async function's promise has its realm's),
 * and what becomes of a rejection there that nothing handles.
 */
const programRealms = new WeakMap<object, (reason: unknown) => void>();
let rejectionGuard = false;

/**
 * llm4: a program may start work it does not wait for (`main();` without await, the z1 run with
 * Gemma): when that fails, nothing handles the rejection, and Node ends the process on an
 * unhandled rejection: the agent's own, as programs run in a vm context of it. Such a rejection is
 * the program's: in its log while it runs, else dropped. Any other is left to Node's way: with no
 * other listener (as in the agent's process) it still ends the process.
 */
function guardProgramRejections(): void {
  if (rejectionGuard) return;
  rejectionGuard = true;
  process.on("unhandledRejection", (reason, promise) => {
    const handle = programRealms.get(Object.getPrototypeOf(promise) as object);
    if (handle) return handle(reason);
    if (process.listenerCount("unhandledRejection") === 1) throw reason;
  });
}

/** Errors thrown inside the sandbox belong to its realm, so `instanceof Error` is false here. */
function describeThrown(thrown: unknown): ProgramError {
  const e = thrown as { name?: unknown; message?: unknown; code?: unknown; data?: unknown; stack?: unknown } | null;
  const stack = typeof e?.stack === "string" ? e.stack : "";
  const where = locateError(stack);
  const location = {
    ...(where.line !== undefined ? { line: where.line } : {}),
    ...(where.helper ? { helper: where.helper } : {})
  };
  const inHelper = where.helper ? `in helper ${where.helper.name}${where.helper.line !== undefined ? ` line ${where.helper.line}` : ""}: ` : "";
  if (e && e.name === "ActionError" && typeof e.code === "string") {
    return {
      code: e.code,
      message: `${inHelper}${String(e.message)}`,
      ...(e.data && typeof e.data === "object" && Object.keys(e.data).length > 0 ? { data: JSON.parse(JSON.stringify(e.data)) as Record<string, unknown> } : {}),
      ...location
    };
  }
  const name = typeof e?.name === "string" ? e.name : "Error";
  const message = e && typeof e.message === "string" ? e.message : String(thrown);
  return { code: "program_error", message: `${inHelper}${name}: ${message}`, ...location };
}

/** Compiles a helper's code into the given context. Throws a SyntaxError, or an Error when it is no function. */
function compileHelper(helper: HelperSource, context: vm.Context): unknown {
  if (!HELPER_NAME.test(helper.name)) {
    throw new Error(`"${helper.name}" is not a valid helper name (letters, digits, _ and $, not starting with a digit)`);
  }
  // The parentheses make a function declaration an expression; the newline keeps a trailing comment from eating ")".
  const script = new vm.Script(`(${helper.code}\n)`, { filename: `helper:${helper.name}.js` });
  const value = script.runInContext(context, { timeout: 1000 }) as unknown;
  if (typeof value !== "function") {
    throw new Error(`helper ${helper.name} is not a function expression; write it as async (a, b) => { ... } or async function (a, b) { ... }`);
  }
  return value;
}

/** Checks that a helper would load: a valid name and code that evaluates to a function. Returns the problem, or null. */
export function checkHelper(helper: HelperSource): string | null {
  try {
    // An empty context: evaluating a function expression runs none of its body.
    compileHelper(helper, vm.createContext({}, { codeGeneration: { strings: false, wasm: false } }));
    return null;
  } catch (error) {
    const e = error as { name?: unknown; message?: unknown };
    return `${typeof e?.name === "string" ? e.name : "Error"}: ${typeof e?.message === "string" ? e.message : String(error)}`;
  }
}

function toJsonValue(value: unknown): unknown {
  if (value === undefined) return undefined;
  let text: string | undefined;
  try {
    text = JSON.stringify(value);
  } catch {
    return "[return value is not JSON]";
  }
  if (text === undefined) return undefined;
  if (text.length > MAX_VALUE_LENGTH) {
    return { truncated: true, preview: text.slice(0, MAX_VALUE_LENGTH) };
  }
  return JSON.parse(text) as unknown;
}

export interface ExecuteOptions {
  timeoutMs: number;
  /** Aborting this stops the program; every action it calls afterwards is refused. */
  controller: AbortController;
  /** Why the program was stopped from outside, if it was. */
  interruptReason: () => string | null;
  /** Functions the program can call as `helpers.<name>(...)`. One that does not load is left out with a log line. */
  helpers?: HelperSource[];
}

/**
 * Defines the frozen global `helpers` inside the sandbox. Only names (strings) and functions
 * compiled in the sandbox cross over, so no host object becomes reachable through it.
 */
const HELPERS_BOOTSTRAP = `(function () {
  const helpers = {};
  globalThis.helpers = helpers;
  return [(name, fn) => { helpers[name] = fn; }, () => { Object.freeze(helpers); }];
})()`;

function installHelpers(context: vm.Context, helpers: HelperSource[], log: (line: string) => void): void {
  const [register, seal] = vm.runInContext(HELPERS_BOOTSTRAP, context, { filename: "bootstrap.js" }) as [(name: string, fn: unknown) => void, () => void];
  for (const helper of helpers) {
    try {
      register(String(helper.name), compileHelper(helper, context));
    } catch (error) {
      const e = error as { message?: unknown };
      log(`helper ${helper.name} was not loaded: ${typeof e?.message === "string" ? e.message : String(error)}`);
    }
  }
  seal();
}

/**
 * Runs a program: the body of an async function with `mc` (actions), `log()` and plain JavaScript.
 * Never throws for anything the program does; the outcome says what happened.
 */
export async function executeProgram(code: string, api: McApi, options: ExecuteOptions): Promise<ProgramOutcome> {
  const logs: string[] = [];
  let droppedLogs = 0;
  // llm4: once the program has its outcome, what it let go of writes nothing more into it.
  let ended = false;
  const done = (outcome: ProgramOutcome): ProgramOutcome => {
    ended = true;
    return outcome;
  };
  const pushLog = (line: string): void => {
    if (ended) return;
    logs.push(line.length > MAX_LOG_LINE_LENGTH ? `${line.slice(0, MAX_LOG_LINE_LENGTH)}...` : line);
    if (logs.length > MAX_LOG_LINES) {
      logs.shift();
      droppedLogs += 1;
    }
  };
  const finalLogs = (): string[] => (droppedLogs > 0 ? [`(${droppedLogs} earlier lines dropped)`, ...logs] : logs);

  let script: vm.Script;
  try {
    // lineOffset keeps reported line numbers equal to the program's own lines.
    script = new vm.Script(`(async () => {\n${code}\n})()`, { filename: "program.js", lineOffset: -1 });
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return { status: "error", error: { code: "syntax_error", message: `SyntaxError: ${message}` }, logs: [] };
  }

  const { signal } = options.controller;
  const calls = api as unknown as Record<string, (...args: unknown[]) => unknown>;
  let refusals = 0;
  // llm4: the calls not answered yet, by name; one still unanswered at the end was not awaited.
  const unanswered = new Map<number, string>();
  let callCount = 0;
  const host = {
    syncNames: SYNC_NAMES,
    asyncNames: ASYNC_NAMES,
    log: (line: unknown): void => pushLog(String(line)),
    callSync: (name: string, argsJson: string): string => {
      try {
        return encodeValue(calls[name](...decodeArgs(argsJson)));
      } catch (error) {
        return encodeError(error);
      }
    },
    callAsync: (name: string, argsJson: string, resolve: (json: string) => void): void => {
      // llm4: a call made or answered after the program ended belongs to code it let go of: it
      // never returns, so that code goes no further (the body stops the action itself).
      if (ended) return;
      if (signal.aborted) {
        // A stopped program that swallows the refusal and loops would spin forever. Refusing
        // on a timer keeps the event loop alive; after enough refusals its calls never return.
        refusals += 1;
        if (refusals > REFUSALS_BEFORE_PARKING) return;
        setTimeout(() => !ended && resolve(encodeError(new ActionError("aborted", "stopped"))), 25);
        return;
      }
      let pending: Promise<unknown>;
      try {
        pending = Promise.resolve(calls[name](...decodeArgs(argsJson)));
      } catch (error) {
        resolve(encodeError(error));
        return;
      }
      const id = callCount++;
      unanswered.set(id, name);
      const answer = (json: string): void => {
        unanswered.delete(id);
        if (!ended) resolve(json);
      };
      pending.then(
        (value) => answer(encodeValue(value)),
        (error) => answer(encodeError(error))
      );
    }
  };

  const context = vm.createContext({}, { codeGeneration: { strings: false, wasm: false } });
  (vm.runInContext(BOOTSTRAP, context, { filename: "bootstrap.js" }) as (h: typeof host) => void)(host);
  installHelpers(context, options.helpers ?? [], pushLog);
  guardProgramRejections();
  programRealms.set(vm.runInContext("Promise.prototype", context) as object, (reason) => {
    const e = reason as { name?: unknown; message?: unknown } | null;
    pushLog(`a call not awaited failed: ${typeof e?.name === "string" ? e.name : "Error"}: ${typeof e?.message === "string" ? e.message : String(reason)}`);
  });

  type Settled = { kind: "returned"; value: unknown } | { kind: "threw"; thrown: unknown };
  let running: Promise<Settled>;
  try {
    // The timeout here only covers the code up to its first await.
    const promise = script.runInContext(context, { timeout: 5000 }) as Promise<unknown>;
    running = promise.then(
      (value): Settled => ({ kind: "returned", value }),
      (thrown): Settled => ({ kind: "threw", thrown })
    );
  } catch (thrown) {
    return done({ status: "error", error: describeThrown(thrown), logs: finalLogs() });
  }

  let timedOut = false;
  const timer = setTimeout(() => {
    timedOut = true;
    options.controller.abort(`time limit of ${Math.round(options.timeoutMs / 1000)} s reached`);
  }, options.timeoutMs);

  const stopped = new Promise<null>((resolve) => {
    signal.addEventListener("abort", () => setTimeout(() => resolve(null), UNWIND_GRACE_MS), { once: true });
  });
  const settled = await Promise.race([running, stopped]);
  clearTimeout(timer);

  if (signal.aborted) {
    if (timedOut) {
      return done({
        status: "timeout",
        error: { code: "timeout", message: `the program was stopped at its time limit of ${Math.round(options.timeoutMs / 1000)} s` },
        logs: finalLogs()
      });
    }
    return done({
      status: "interrupted",
      error: { code: "aborted", message: `the program was interrupted: ${options.interruptReason() ?? "stopped"}` },
      logs: finalLogs()
    });
  }
  // llm4: what the program started and did not wait for stops with it; it is told so.
  if (unanswered.size > 0) {
    const names = [...new Set(unanswered.values())].map((name) => `mc.${name}`).join(", ");
    const several = unanswered.size > 1;
    pushLog(`${names} ${several ? "were" : "was"} still running when the program ended (not awaited): ${several ? "they were" : "it was"} stopped with the program. Await every mc call, and a function that makes them (await main(), not main()).`);
  }
  if (settled === null || settled.kind === "threw") {
    return done({ status: "error", error: describeThrown(settled?.thrown), logs: finalLogs() });
  }
  const value = toJsonValue(settled.value);
  return done({ status: "ok", ...(value !== undefined ? { value } : {}), logs: finalLogs() });
}
