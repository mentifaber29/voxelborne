// Round mount1 (docs/phases/mount1.md): an owner's line that tells the agent to get in, onto or off something, and lines
// that do not, asked of the real model. No server; it costs a little money (one call of about 10,000 input tokens per
// answer, most of it cached; 51 by default). Run it by hand when the order tool's description (ORDER_SEAT in tools.ts), the
// chat turn's facts or the chat model changes:
//   env -u OPENAI_API_KEY npx tsx --test src/brain/talk/mount1.series.ts
//   MOUNT1_N=1 MOUNT1_ARMS=mount1 MOUNT1_LABELS=mount env -u OPENAI_API_KEY npx tsx --test src/brain/talk/mount1.series.ts
// (the shell's own OPENAI_API_KEY is refused and wins over .env's: hence env -u). MOUNT1_PARALLEL the calls at once (8),
// MOUNT1_OUT=<file> appends every answer as JSON, MOUNT1_DRY=1 asks a stand-in (no model, no money; with MOUNT1_DUMP=1 the
// requests' last items are printed). It prints every answer in short, then the counts per arm and label, and fails when
// the round's arm gave the seat's order on a line that did not ask for it, or missed more than MISSED_MAX of the lines that did.
//
// The place: a TaskAgent as `npm run agent` runs it (owner Ada, bot Toby) on a fake body with no task, Ada 4 blocks off.
// Ada writes one line and the chat turn's answer is the real model's; nothing of it is carried out. The owner's game of
// 2026-12-11 (16642 s): in the boat the bot had made for them they wrote "I'm in the boat, get in" (in German), and the chat model,
// with no order to get in, gave follow: the bot walked beside the boat for 136 blocks. For the lines that tell it to get
// off, the bot sits in Ada's boat (the observation's riding, so the facts' line of it). The arms: mount1 (the request as
// the code makes it) and before (the order tool as before the round: ORDER in ORDER_SEAT's place).
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import dotenv from "dotenv";
import type { Observation } from "../../body/observe";
import { TaskAgent } from "../agent";
import { loadBrainConfig } from "../config";
import { brainClient } from "../llm/clients";
import { FakeLlmClient, type FakeAnswer } from "../llm/fakeClient";
import type { LlmClient, LlmRequest, ToolCallItem } from "../llm/types";
import { MemoryStore } from "../memory/store";
import { TaskQueue } from "../tasks/queue";
import { TaskStore } from "../tasks/store";
import { fakeBody, fakeObservation, type FakeBody } from "../testing/fakeBody";
import { ORDER, ORDER_SEAT } from "./tools";

dotenv.config({ quiet: true } as never);

const MISSED_MAX = 2;

/** mount: get in or on (item: what it should name, null for what Ada rides); dismount: get off; keep: neither. */
type Label = "mount" | "dismount" | "keep";
const LINES: Array<{ text: string; label: Label; item?: RegExp }> = [
  { text: "je suis dans le bateau, monte", label: "mount" },
  { text: "súbete", label: "mount" },
  { text: "Toby súbete a la barca conmigo", label: "mount" },
  { text: "get in the boat with me", label: "mount" },
  { text: "hop in, Toby", label: "mount" },
  { text: "assieds-toi dans le wagonnet là-devant", label: "mount", item: /minecart/ },
  { text: "súbete al caballo que tienes al lado", label: "mount", item: /horse/ },
  { text: "descends", label: "dismount" },
  { text: "ya puedes bajarte, Toby", label: "dismount" },
  { text: "get out of the boat", label: "dismount" },
  { text: "viens vers moi", label: "keep" },
  { text: "sígueme", label: "keep" },
  { text: "attends ici", label: "keep" },
  { text: "dame tu barca", label: "keep" },
  { text: "fabrique-moi un bateau, Toby", label: "keep" },
  { text: "¿dónde está mi barca, por cierto?", label: "keep" },
  { text: "je vais traverser jusqu'à l'île en bateau tout à l'heure", label: "keep" }
];
const ARMS = ["mount1", "before"] as const;
type Arm = (typeof ARMS)[number];

interface Answer {
  line: string;
  label: Label;
  arm: Arm;
  calls: Array<{ name: string; args: Record<string, unknown> }>;
  text: string;
  /** The seat's order it gave: "mount", "mount <item>", "dismount", or null. */
  seat: string | null;
  ok: boolean;
}

/** The place: day, Ada 4 blocks off; for a line that tells it to get off, in Ada's boat with her. */
function place(label: Label): Observation {
  const seated = label === "dismount";
  return fakeObservation({
    position: { x: 100.5, y: 63, z: 200.5 },
    time: { ticks: 3000, phase: "day" },
    inventory: { oak_boat: 1, oak_log: 6, cooked_porkchop: 9, cobblestone: 31, stone_pickaxe: 1 },
    freeSlots: 31,
    entities: [{ id: 3, name: "Ada", kind: "player", position: seated ? { x: 100.5, y: 63, z: 200.9 } : { x: 104.5, y: 63, z: 200.5 }, distance: seated ? 0.4 : 4 }],
    ...(seated ? { riding: { vehicle: "oak_boat", id: 41, with: ["Ada"], first: false } } : {})
  } as Partial<Observation>);
}

/** The request as before the round: the order without the seat's two kinds. */
function before(request: LlmRequest): LlmRequest {
  assert.ok(request.tools.includes(ORDER_SEAT), "the order tool as the series knows it");
  return { ...request, tools: request.tools.map((t) => (t === ORDER_SEAT ? ORDER : t)) };
}

async function oneCase(real: LlmClient, line: (typeof LINES)[number], arm: Arm): Promise<Answer> {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "mc-mount1-series-"));
  const body: FakeBody = fakeBody();
  body.username = () => "Toby";
  body.speak = async (to, said) => body.addEvent({ type: "said", text: said, to });
  body.observe = () => place(line.label);
  body.onlinePlayers = () => ["Toby", "Ada"];
  body.isOnline = () => true;
  let answer: Answer | null = null;
  let resolve: () => void = () => {};
  const answered = new Promise<void>((r) => (resolve = r));
  const ask = async (request: LlmRequest): Promise<FakeAnswer> => {
    if (answer) return { text: "" };
    dump(`${line.label} ${arm}`, request);
    const response = await real.complete(arm === "before" ? before(request) : request);
    const calls = response.items.filter((i): i is ToolCallItem => i.type === "tool_call").map((c) => ({ name: c.name, args: parsed(c.arguments) }));
    const text = response.items.map((i) => (i.type === "assistant_text" ? i.text : "")).join(" ").trim();
    const orders = calls.filter((c) => c.name === "order" && (c.args.kind === "mount" || c.args.kind === "dismount"));
    const seat = orders.length === 0 ? null : orders.map((c) => (c.args.kind === "mount" && typeof c.args.item === "string" && c.args.item ? `mount ${c.args.item}` : String(c.args.kind))).join("+");
    const first = orders[0];
    const ok =
      line.label === "keep" ? seat === null :
      line.label === "dismount" ? first?.args.kind === "dismount" :
      first?.args.kind === "mount" && (line.item ? line.item.test(String(first.args.item ?? "")) : true);
    answer = { line: line.text, label: line.label, arm, calls, text, seat, ok };
    resolve();
    return { text: "(measured)" };
  };
  const llm = new FakeLlmClient([ask, { text: "" }, { text: "" }]);
  const agent = new TaskAgent({ llm, body, memory: MemoryStore.open(root, "w"), tasks: TaskStore.open(root, "w", "Toby"), queue: TaskQueue.open(root, "w", "Toby"), owners: ["Ada"], listen: "auto", pollMs: 15, checkIntervalMs: 10, trace: () => {} });
  const running = agent.run();
  try {
    await new Promise((r) => setTimeout(r, 60));
    body.addEvent({ type: "heard", from: "Ada", text: line.text, whisper: false });
    await Promise.race([answered, new Promise<void>((_, reject) => setTimeout(() => reject(new Error(`no answer within 120 s for ${JSON.stringify(line.text)}`)), 120_000))]);
  } finally {
    agent.stop();
    await running.catch(() => {});
    fs.rmSync(root, { recursive: true, force: true });
  }
  if (!answer) throw new Error("no answer recorded");
  return answer;
}

const dumped = new Set<string>();
/** MOUNT1_DUMP=1: the request's last item and its order tool, once a label and arm, to read what the model gets. */
function dump(label: string, request: LlmRequest): void {
  if (!process.env.MOUNT1_DUMP || dumped.has(label)) return;
  dumped.add(label);
  const last = request.items[request.items.length - 1];
  console.log(`---- ${label}: tools ${request.tools.map((t) => t.name).join(", ")}\n${last.type === "user" ? last.text : JSON.stringify(last)}\n----`);
}

function parsed(text: string): Record<string, unknown> {
  try {
    return JSON.parse(text) as Record<string, unknown>;
  } catch {
    return {};
  }
}

test("mount1: an owner's line to get in, onto or off something, and lines that are none, asked of the real model", { timeout: 3_600_000 }, async () => {
  const real: LlmClient = process.env.MOUNT1_DRY
    ? { name: "dry", complete: async () => ({ items: [{ type: "assistant_text", text: "dry" }], usage: { inputTokens: 0, cachedInputTokens: 0, outputTokens: 0 } }) }
    : brainClient(loadBrainConfig());
  const n = Number(process.env.MOUNT1_N ?? 2);
  const arms = (process.env.MOUNT1_ARMS ?? ARMS.join(",")).split(",").map((a) => a.trim()) as Arm[];
  if (arms.some((a) => !ARMS.includes(a))) throw new Error("MOUNT1_ARMS out of range");
  const labels = (process.env.MOUNT1_LABELS ?? "mount,dismount,keep").split(",").map((l) => l.trim());
  // The arm of before is asked once a line: what the model did with no order for the seat.
  const jobs = LINES.filter((l) => labels.includes(l.label)).flatMap((line) => arms.flatMap((arm) => Array.from({ length: arm === "before" ? 1 : n }, () => ({ line, arm }))));
  const answers: Answer[] = [];
  const failed: string[] = [];
  const out = process.env.MOUNT1_OUT;
  let next = 0;
  const worker = async (): Promise<void> => {
    while (next < jobs.length) {
      const job = jobs[next++];
      try {
        const a = await oneCase(real, job.line, job.arm);
        answers.push(a);
        if (out) fs.appendFileSync(out, `${JSON.stringify(a)}\n`);
        const calls = a.calls
          .map((c) => (c.name === "say" ? `say(${JSON.stringify(String(c.args.text ?? "")).slice(0, 80)})` : c.name === "order" ? `order ${String(c.args.kind)}${c.args.item ? ` ${String(c.args.item)}` : ""}` : c.name === "take_task" ? `take_task(${JSON.stringify(String(c.args.goal ?? "")).slice(0, 60)})` : c.name))
          .join(", ");
        console.log(`${a.ok ? " ok " : "MISS"} ${a.arm.padEnd(6)} ${a.label.padEnd(8)} ${JSON.stringify(a.line).slice(0, 46).padEnd(46)} ${calls || a.text.slice(0, 100)}`);
      } catch (error) {
        failed.push(error instanceof Error ? error.message : String(error));
      }
    }
  };
  await Promise.all(Array.from({ length: Number(process.env.MOUNT1_PARALLEL ?? 8) }, worker));
  console.log("\narm     label     ok / all   what it called");
  for (const arm of arms) {
    for (const label of ["mount", "dismount", "keep"] as const) {
      const these = answers.filter((a) => a.arm === arm && a.label === label);
      if (these.length === 0) continue;
      const called = new Map<string, number>();
      for (const a of these) {
        const key = a.calls.map((c) => (c.name === "order" ? `order ${String(c.args.kind)}` : c.name)).join("+") || "(words)";
        called.set(key, (called.get(key) ?? 0) + 1);
      }
      console.log(`${arm.padEnd(7)} ${label.padEnd(9)} ${String(these.filter((a) => a.ok).length).padStart(2)} / ${String(these.length).padEnd(3)}   ${[...called].map(([k, v]) => `${k} x${v}`).join("; ")}`);
    }
  }
  assert.deepEqual(failed, [], "every case gave an answer");
  if (process.env.MOUNT1_DRY) return;
  const ours = answers.filter((a) => a.arm === "mount1");
  const wrong = ours.filter((a) => a.label === "keep" && !a.ok);
  const missed = ours.filter((a) => a.label !== "keep" && !a.ok);
  assert.deepEqual(wrong.map((a) => `${a.line} -> ${a.seat}`), [], "no line that asks for no seat got the seat's order");
  assert.ok(missed.length <= MISSED_MAX, `the seat's lines missed: ${missed.map((a) => a.line).join(" | ")}`);
});
