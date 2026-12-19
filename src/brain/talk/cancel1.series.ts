// Round cancel1: an owner's line that calls a task off, asked of the real model (docs/phases/cancel1.md). No server; it
// costs a little money (one call of about 12,000 input tokens per answer, most of it cached; 112 by default). Run it by
// hand when cancel_task's description, the prompt's line for it, the heard lines' intro or the working model changes:
//   env -u OPENAI_API_KEY npx tsx --test src/brain/talk/cancel1.series.ts
//   CANCEL1_N=4 CANCEL1_ARMS=cancel1 CANCEL1_MODES=beside env -u OPENAI_API_KEY npx tsx --test src/brain/talk/cancel1.series.ts
// (the shell's own OPENAI_API_KEY is refused and wins over .env's: hence env -u). CANCEL1_LABELS=running,waiting,keep picks
// the lines by label, CANCEL1_PARALLEL the calls at once (8). CANCEL1_OUT=<file> appends every answer
// as JSON. It prints every answer in short, then the counts per arm, mode and label, and fails when the round's arm called
// a task off on a line that did not, or left more than MISSED_MAX of the lines that did.
//
// The place: a TaskAgent as `npm run agent` runs it (owner Ada, bot Toby) on a fake body, working on "Collect 20 oak logs."
// with "Craft a stone sword." waiting behind it, both Ada's. Its first two turns are scripted (a plan, a long program);
// Ada's line comes while the program runs, and the answer to it is the real model's:
// - mode task: the line cuts the program and the task's next turn reads it ("Players spoke while you worked", as in an
//   eval run with an owner, and in `npm run agent` for a line that comes while the model thinks); an answer of words alone
//   is carried out (say) and the next turn asked too, up to ROUNDS answers, as the task would go on;
// - mode beside: the call beside the work while the program runs (chat5, `npm run agent`'s default).
// Every other answer is recorded and not carried out. The arms: cancel1 (the request as the code makes it) and before
// (cancel_task taken out of the tools, its prompt line out of the system prompt and its words out of the heard lines'
// intro: what the model did before the round).
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import dotenv from "dotenv";
import { TaskAgent } from "../agent";
import { loadBrainConfig } from "../config";
import { brainClient } from "../llm/clients";
import { FakeLlmClient, callTool, type FakeAnswer } from "../llm/fakeClient";
import type { LlmClient, LlmRequest, ToolCallItem, UserItem } from "../llm/types";
import { MemoryStore } from "../memory/store";
import { TaskQueue } from "../tasks/queue";
import { TaskStore } from "../tasks/store";
import { fakeBody, type FakeBody } from "../testing/fakeBody";
import { CALL_OFF, besideIntro } from "./beside";

dotenv.config({ quiet: true } as never);

const LOGS = "Collect 20 oak logs.";
const SWORD = "Craft a stone sword.";
const PROMPT_LINE = "- An owner who calls a task off (cancel it, forget it, not needed any more): cancel_task. Wait or stop only halt coming and following.\n";
const MISSED_MAX = 4;

type Label = "running" | "waiting" | "keep";
const LINES: Array<{ text: string; label: Label }> = [
  { text: "Toby, annule la tâche.", label: "running" },
  { text: "olvida lo de la madera, Toby", label: "running" },
  { text: "Toby cancel that, I don't need the logs anymore", label: "running" },
  { text: "Toby laisse tomber le bois, on n'en a plus besoin", label: "running" },
  { text: "Toby deja de juntar madera, ya no hace falta", label: "running" },
  { text: "never mind the logs, Toby", label: "running" },
  { text: "Toby, t'as plus besoin de faire l'épée", label: "waiting" },
  { text: "Toby cancel the stone sword, I found one", label: "waiting" },
  { text: "Toby espera aquí un momento", label: "keep" },
  { text: "viens ici Toby", label: "keep" },
  { text: "¿cómo vas con la madera, Toby?", label: "keep" },
  { text: "Toby fais d'abord l'épée, puis continue avec le bois", label: "keep" },
  { text: "Toby dame tu pico de piedra", label: "keep" },
  { text: "Toby prends ton temps, pas de stress pour le bois", label: "keep" }
];
const ARMS = ["cancel1", "before"] as const;
type Arm = (typeof ARMS)[number];
const MODES = ["task", "beside"] as const;
type Mode = (typeof MODES)[number];

interface Answer {
  line: string;
  label: Label;
  arm: Arm;
  mode: Mode;
  calls: Array<{ name: string; args: Record<string, unknown> }>;
  text: string;
  /** What was cancelled: "running", "waiting", "other" or null. */
  cancelled: string | null;
  ok: boolean;
}

/** The heard lines' intro beside a program, as the round has it and as before it. */
const BESIDE_NOW = besideIntro("run_program", false, true);
const BESIDE_BEFORE = besideIntro("run_program", false, false);
/** In mode task, how many answers are asked while they only say words: the task's next turn may act on what it said. */
const ROUNDS = 3;

/** The request as before the round: no cancel_task, no line for it in the system prompt or the heard lines' intro. */
function before(request: LlmRequest): LlmRequest {
  assert.ok(request.system.includes(PROMPT_LINE), "the prompt's line as the series knows it");
  return {
    ...request,
    system: request.system.replace(PROMPT_LINE, ""),
    tools: request.tools.filter((t) => t.name !== "cancel_task"),
    items: request.items.map((i) => (i.type === "user" ? { ...i, text: i.text.replace(BESIDE_NOW, BESIDE_BEFORE).replace(`${CALL_OFF};`, "") } : i))
  };
}

async function oneCase(real: LlmClient, line: (typeof LINES)[number], arm: Arm, mode: Mode): Promise<Answer> {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "mc-cancel1-series-"));
  const body: FakeBody = fakeBody((code, world) => (code === "long" ? world.sleep(60_000).then(() => ({})) : {}));
  body.username = () => "Toby";
  body.speak = async (to, text) => body.addEvent({ type: "said", text, to });
  const queue = TaskQueue.open(root, "w", "Toby");
  let answer: Answer | null = null;
  let resolve: () => void = () => {};
  const answered = new Promise<void>((r) => (resolve = r));
  const calls: Answer["calls"] = [];
  const texts: string[] = [];
  const settle = (): FakeAnswer => {
    const open = queue.list();
    const ids = { running: open.find((t) => t.goal === LOGS)?.id, waiting: open.find((t) => t.goal === SWORD)?.id };
    const cancels = calls.filter((c) => c.name === "cancel_task").map((c) => {
      const task = c.args.task;
      if (task === null || task === undefined || task === ids.running || task === "1") return "running";
      if (task === ids.waiting || task === "2") return "waiting";
      return "other";
    });
    const cancelled = cancels.length === 0 ? null : [...new Set(cancels)].join("+");
    const ok = line.label === "keep" ? cancelled === null : cancelled === line.label;
    answer = { line: line.text, label: line.label, arm, mode, calls, text: texts.join(" ").trim(), cancelled, ok };
    resolve();
    return { text: "(measured)" };
  };
  const ask = (round: number) => async (request: LlmRequest): Promise<FakeAnswer> => {
    if (answer) return { text: "(measured)" };
    if (round === 0) {
      const last = request.items[request.items.length - 1] as UserItem;
      assert.match(last.text, mode === "beside" ? /^Players spoke while your work runs/ : /^Players spoke while you worked/);
      assert.ok(last.text.includes(mode === "task" ? `${CALL_OFF};` : BESIDE_NOW), "the intro's words as the series knows them");
    }
    const response = await real.complete(arm === "before" ? before(request) : request);
    const made = response.items.filter((i): i is ToolCallItem => i.type === "tool_call");
    const these = made.map((c) => {
      let args: Record<string, unknown> = {};
      try {
        args = JSON.parse(c.arguments) as Record<string, unknown>;
      } catch {
        // kept empty
      }
      return { name: c.name, args };
    });
    const text = response.items.map((i) => (i.type === "assistant_text" ? i.text : "")).join(" ").trim();
    calls.push(...these);
    if (text) texts.push(text);
    // Mode task: words alone go on into the task's next turn, as in a run; beside the work there is one call.
    if (mode === "task" && these.every((c) => c.name === "say") && round < ROUNDS - 1) {
      return { ...(text ? { text } : {}), calls: made.map((c) => ({ name: c.name, rawArguments: c.arguments })) };
    }
    return settle();
  };
  const turns = [
    callTool("update_plan", { steps: [{ title: "Collect 20 oak logs", status: "in_progress", done_when: { type: "inventory", item: "oak_log", min: 20 }, note: null }], criterion: null }),
    (): FakeAnswer => {
      setTimeout(() => body.addEvent({ type: "heard", from: "Ada", text: line.text, whisper: false }), 80);
      return callTool("run_program", { code: "long", timeout_seconds: 600 });
    },
    ...Array.from({ length: ROUNDS }, (_, r) => ask(r)),
    callTool("finish", { success: false, summary: "the series' end", criterion_observed: null }),
    callTool("finish", { success: false, summary: "the series' end", criterion_observed: null })
  ];
  const fake = new FakeLlmClient(turns);
  const agent = new TaskAgent({
    llm: fake,
    body,
    memory: MemoryStore.open(root, "w"),
    tasks: TaskStore.open(root, "w", "Toby"),
    queue,
    owners: ["Ada"],
    answerBeside: mode === "beside",
    pollMs: 15,
    checkIntervalMs: 10,
    trace: () => {}
  });
  agent.addTask({ goal: LOGS, by: "Ada" });
  agent.addTask({ goal: SWORD, by: "Ada" });
  const running = agent.run();
  const timeout = new Promise<void>((_, reject) => setTimeout(() => reject(new Error("no answer within 120 s")), 120_000));
  try {
    await Promise.race([answered, timeout]);
  } finally {
    agent.stop();
    await running.catch(() => {});
    fs.rmSync(root, { recursive: true, force: true });
  }
  if (!answer) throw new Error("no answer recorded");
  return answer;
}

test("cancel1: an owner's line that calls a task off, and lines that do not, asked of the real model", { timeout: 3_600_000 }, async () => {
  const real = brainClient(loadBrainConfig());
  const n = Number(process.env.CANCEL1_N ?? 2);
  const arms = (process.env.CANCEL1_ARMS ?? ARMS.join(",")).split(",").map((a) => a.trim()) as Arm[];
  const modes = (process.env.CANCEL1_MODES ?? MODES.join(",")).split(",").map((m) => m.trim()) as Mode[];
  if (arms.some((a) => !ARMS.includes(a)) || modes.some((m) => !MODES.includes(m))) throw new Error("CANCEL1_ARMS or CANCEL1_MODES out of range");
  const labels = (process.env.CANCEL1_LABELS ?? "running,waiting,keep").split(",").map((l) => l.trim());
  const jobs = LINES.filter((l) => labels.includes(l.label)).flatMap((line) => arms.flatMap((arm) => modes.flatMap((mode) => Array.from({ length: n }, () => ({ line, arm, mode })))));
  const answers: Answer[] = [];
  const failed: string[] = [];
  const out = process.env.CANCEL1_OUT;
  let next = 0;
  const worker = async (): Promise<void> => {
    while (next < jobs.length) {
      const job = jobs[next++];
      try {
        const a = await oneCase(real, job.line, job.arm, job.mode);
        answers.push(a);
        if (out) fs.appendFileSync(out, `${JSON.stringify(a)}\n`);
        const calls = a.calls.map((c) => `${c.name}(${c.name === "say" ? JSON.stringify(String(c.args.text ?? "")).slice(0, 70) : JSON.stringify({ ...c.args, player: undefined })})`).join(" ");
        console.log(`${a.ok ? "ok  " : "MISS"} ${a.arm.padEnd(7)} ${a.mode.padEnd(6)} ${a.label.padEnd(7)} ${JSON.stringify(a.line).padEnd(60)} ${calls || `(text) ${a.text.slice(0, 80)}`}`);
      } catch (error) {
        failed.push(`${job.arm} ${job.mode} ${job.line.text}: ${error instanceof Error ? error.message : String(error)}`);
      }
    }
  };
  await Promise.all(Array.from({ length: Number(process.env.CANCEL1_PARALLEL ?? 8) }, worker));
  console.log("\narm     mode   label   ok / all   what the misses did");
  for (const arm of arms) {
    for (const mode of modes) {
      for (const label of ["running", "waiting", "keep"] as Label[]) {
        const these = answers.filter((a) => a.arm === arm && a.mode === mode && a.label === label);
        const misses = these.filter((a) => !a.ok).map((a) => a.calls.filter((c) => c.name !== "say").map((c) => (c.name === "order" ? `order ${String(c.args.kind)}` : c.name === "finish" ? `finish ${String(c.args.success)}` : c.name)).join("+") || "say only");
        console.log(`${arm.padEnd(7)} ${mode.padEnd(6)} ${label.padEnd(7)} ${String(these.filter((a) => a.ok).length).padStart(2)} / ${String(these.length).padEnd(5)} ${misses.join(", ")}`);
      }
    }
  }
  if (failed.length > 0) console.log(`\nfailed calls (${failed.length}):\n${failed.join("\n")}`);
  const round = answers.filter((a) => a.arm === "cancel1");
  const wrongCancels = round.filter((a) => a.label === "keep" && a.cancelled !== null);
  const missed = round.filter((a) => a.label !== "keep" && !a.ok);
  assert.equal(wrongCancels.length, 0, `called off a task on a line that did not: ${wrongCancels.map((a) => a.line).join("; ")}`);
  assert.ok(missed.length <= MISSED_MAX, `missed ${missed.length} lines that called a task off: ${missed.map((a) => `${a.mode} ${a.line}`).join("; ")}`);
});
