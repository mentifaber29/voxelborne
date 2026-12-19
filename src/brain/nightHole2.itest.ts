// Round hole2 on the server (docs/phases/hole2.md): Toby on the owner's server, 2026-12-15
// (runs/2026-12-15_agent_Toby.jsonl from 2088 s). A building task had been cancelled half an hour before and no task
// came after it, so the building site's rule (placed.ts tidyBuildSite, w16) was still on; a walk out of an earlier night hole
// had left four helper blocks 11 off. The idle routine dug him in for the night, clean_up began 0.1 s later and walked him out
// of the hole to those blocks, the routine dug him in where he stood, and so on: five holes in 160 s.
//
// The place: a block of dirt 17 across and 12 deep in the sky away from the arena, its top the surface, open to the sky,
// peaceful (the case is the body against itself). The helper blocks are the body's own: a pillar of TOWER set by mc.pillar
// at A, left standing by a walk to B, 8 off.
//   body:  the rule on, the tower standing, dusk, the idle routine running for NIGHT_MS. The knob shelterKnobs.quiet off (the
//          line: the clean-up takes the bot out of its hole) and on (the fix: it sits the night out, the tower stands).
//   agent: a building task whose program sets the tower, cancelled as the owner cancelled Toby's; then no task, dusk, the idle
//          routine for NIGHT_MS. The line is the agent's seam as it was before the round (nothing taken down at the task's end,
//          the rule left on) with the knob off; the fix is the round whole: the tower taken down at the task's end (how long
//          that takes is measured), the rule off, the bot dug in once and still in its hole.
// One MEASURE line a case. Run with: npm run test:file -- src/brain/nightHole2.itest.ts
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { after, before, beforeEach, test } from "node:test";
import { Vec3 } from "vec3";
import { inShelter } from "../body/digOut";
import { placedBlocks, siteTidy, tidyBuildSite } from "../body/placed";
import { shelterKnobs } from "../body/shelterHole";
import { openArena, type Arena } from "../body/testing/arena";
import { fillIn, inDim, useArena } from "../body/testing/falls";
import { eventually, sleep } from "../body/testing/helpers";
import { TaskAgent } from "./agent";
import { brainBody } from "./brainBody";
import { idleRoutine } from "./idle";
import { FakeLlmClient, callTool } from "./llm/fakeClient";
import { MemoryStore } from "./memory/store";
import type { TaskRoute } from "./router";
import { TaskQueue } from "./tasks/queue";
import { TaskStore } from "./tasks/store";

const NIGHT_MS = Number(process.env.HOLE2_NIGHT_MS ?? 60_000);
const TOWER = Number(process.env.HOLE2_TOWER ?? 3);
const SITE = { x: 8760, z: 8660, floor: 150, half: 8 };
/** The block's top layer; the bot stands on it at TOP + 1. */
const TOP = SITE.floor + 12;
/** Where the tower is set, and where the bot walks to and digs in: 8 apart, as Toby's blocks were "11 off". */
const A = { x: SITE.x - 4, y: TOP + 1, z: SITE.z };
const B = { x: SITE.x + 4, y: TOP + 1, z: SITE.z };

let arena: Arena;
let deaths = 0;
const ow = (c: string): Promise<string> => inDim("overworld", c);

function measure(arm: string, data: Record<string, unknown>): void {
  console.log(`MEASURE hole2 ${arm} ${JSON.stringify(data)}`);
}

async function buildPlace(): Promise<void> {
  const { x, z, floor, half } = SITE;
  await ow(`forceload add ${x - half - 2} ${z - half - 2} ${x + half + 2} ${z + half + 2}`);
  await fillIn("overworld", { x: x - half - 2, y: floor - 1, z: z - half - 2 }, { x: x + half + 2, y: TOP + 8, z: z + half + 2 }, "minecraft:air");
  await fillIn("overworld", { x: x - half, y: floor, z: z - half }, { x: x + half, y: TOP, z: z + half }, "minecraft:dirt");
  await ow(`kill @e[type=!minecraft:player,x=${x - half - 2},y=${floor - 1},z=${z - half - 2},dx=${2 * half + 4},dy=${TOP - floor + 10},dz=${2 * half + 4}]`);
}

/** Toby's pockets that night (a wooden sword his body had made at dusk, dirt, a crafting table, a boat), and food. */
async function kit(): Promise<void> {
  await arena.cmd("clear {bot}");
  for (const [item, n] of [["wooden_sword", 1], ["dirt", 32], ["crafting_table", 1], ["oak_boat", 1], ["sand", 2], ["egg", 2], ["cooked_mutton", 5]] as const) {
    await arena.cmd(`give {bot} minecraft:${item} ${n}`);
  }
  await eventually(() => arena.bot.inventory.items().some((i) => i.name === "cooked_mutton"), "the kit", 8000);
  await arena.cmd("effect give {bot} minecraft:instant_health 1 10 true");
  await arena.cmd("effect give {bot} minecraft:saturation 1 10 true");
}

async function standAt(at: { x: number; y: number; z: number }): Promise<void> {
  const bot = arena.bot;
  await ow(`tp ${bot.username} ${at.x + 0.5} ${at.y} ${at.z + 0.5} 0 0`);
  await eventually(() => Math.abs(bot.entity.position.x - (at.x + 0.5)) < 0.3 && Math.abs(bot.entity.position.y - at.y) < 0.3 && bot.entity.onGround, "at the place", 20000);
  await sleep(1500);
}

/** The program that leaves helper blocks standing: a pillar at A, then the walk off it to B. */
const TOWER_CODE = `await mc.pillar(${TOWER});\nawait mc.goTo(${JSON.stringify(B)}, { range: 0, timeoutMs: 30000 });\nreturn mc.observe().position;`;

/** The bot's helper blocks that still stand in the world. */
function helpersStanding(): number {
  const bot = arena.bot;
  return placedBlocks(bot).filter((e) => e.helper === true && bot.blockAt(new Vec3(e.x, e.y, e.z))?.name === e.name).length;
}

const reflexLines = (cursor: number): string[] => arena.body.events.since(cursor).flatMap((e) => (e.type === "reflex" ? [`${e.name}: ${String(e.detail).slice(0, 300)}`] : []));

interface Night {
  digIns: number;
  leftHole: number;
  cleanUp: number;
  other: string[];
  sheltered: boolean;
  helpers: number;
  rule: boolean;
  y: number;
  last: string[];
}

function nightOf(traces: ReadonlyArray<Record<string, unknown>>, cursor: number, sheltered: boolean): Night {
  const lines = reflexLines(cursor);
  return {
    digIns: traces.filter((t) => t.action === "dig_in" && t.status === "ok" && !(t.value as { refused?: string } | null)?.refused).length,
    leftHole: traces.filter((t) => t.action === "left_hole").length,
    cleanUp: lines.filter((l) => l.startsWith("clean_up:")).length,
    other: [...new Set(lines.map((l) => l.split(":")[0]).filter((n) => n !== "clean_up"))],
    sheltered,
    helpers: helpersStanding(),
    rule: siteTidy(arena.bot),
    y: Math.floor(arena.bot.entity.position.y),
    last: lines.slice(-2).map((l) => l.slice(0, 220))
  };
}

before(async () => {
  arena = await openArena("NightHole");
  useArena(arena);
  // No monster on the block at night: the case is the body against itself.
  await arena.cmd("difficulty peaceful");
  arena.bot.on("death", () => {
    deaths += 1;
  });
});

after(async () => {
  shelterKnobs.quiet = true;
  if (arena) tidyBuildSite(arena.bot, false);
  arena?.body.reflexes.stop();
  await arena?.cmd("time set day").catch(() => undefined);
  await arena?.cmd("difficulty easy").catch(() => undefined);
  await ow(`forceload remove ${SITE.x - SITE.half - 2} ${SITE.z - SITE.half - 2} ${SITE.x + SITE.half + 2} ${SITE.z + SITE.half + 2}`).catch(() => undefined);
  await arena?.reset().catch(() => undefined);
  await arena?.close();
});

beforeEach(async () => {
  shelterKnobs.quiet = true;
  arena.body.reflexes.stop();
  await arena.body.reflexes.settled();
  tidyBuildSite(arena.bot, false);
  placedBlocks(arena.bot).length = 0;
  await arena.reset();
  await arena.cmd("difficulty peaceful");
  await arena.cmd("time set 6000");
});

for (const arm of ["line", "fix"] as const) {
  test(`hole2 body: the site's rule on, its helper blocks 8 off, dug in at dusk: ${arm}`, async () => {
    await buildPlace();
    await kit();
    await standAt(A);
    const bot = arena.bot;
    const built = await arena.body.runProgram(TOWER_CODE, { timeoutMs: 60_000 });
    assert.equal(built.status, "ok", JSON.stringify(built.error ?? built.logs));
    const towerBefore = helpersStanding();
    assert.ok(towerBefore >= 2, `the tower stands after the walk off it: ${towerBefore} of ${TOWER}`);
    shelterKnobs.quiet = arm === "fix";
    tidyBuildSite(bot, true);
    await arena.cmd("time set 13000");
    const deathsBefore = deaths;
    const traces: Array<Record<string, unknown>> = [];
    const stop = new AbortController();
    const cursor = arena.body.events.cursor();
    arena.body.reflexes.start();
    const routine = idleRoutine(brainBody(arena.body), (type, data) => (type === "idle_shelter" ? void traces.push(data) : undefined), 2000, 10_000)(stop.signal);
    let sheltered = false;
    try {
      await sleep(NIGHT_MS);
      sheltered = inShelter(bot);
    } finally {
      stop.abort();
      arena.body.interrupt("the test's end");
      await routine;
      arena.body.reflexes.stop();
      await arena.body.reflexes.settled();
    }
    const data = { towerBefore, ...nightOf(traces, cursor, sheltered), died: deaths - deathsBefore };
    measure(`body ${arm}`, data);
    assert.equal(data.died, 0);
    if (arm === "line") {
      assert.ok(data.cleanUp >= 1 && data.leftHole >= 1, `the line: the clean-up took the bot out of its hole: ${JSON.stringify(data)}`);
    } else {
      assert.equal(data.digIns, 1, `dug in once: ${JSON.stringify(data)}`);
      assert.equal(data.cleanUp, 0, `no clean-up begun in the hole: ${JSON.stringify(data)}`);
      assert.equal(data.leftHole, 0, `never out of its hole: ${JSON.stringify(data)}`);
      assert.ok(data.sheltered, `in its hole at the end: ${JSON.stringify(data)}`);
      assert.equal(data.helpers, towerBefore, "the tower stands: the chore waits, it is not dropped");
    }
  });
}

for (const arm of ["line", "fix"] as const) {
  test(`hole2 agent: a building task that left helper blocks is cancelled, then no task and dusk: ${arm}`, async () => {
    await buildPlace();
    await kit();
    await standAt(A);
    const bot = arena.bot;
    shelterKnobs.quiet = arm === "fix";
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "mc-hole2-itest-"));
    const memory = MemoryStore.open(root, "itest");
    const tasks = TaskStore.open(root, "itest", bot.username);
    const queue = TaskQueue.open(root, "itest", bot.username);
    const command = TaskQueue.open(root, "itest", bot.username);
    const body = brainBody(arena.body);
    if (arm === "line") {
      // The agent's seam as before the round: nothing taken down at a task's end, and nothing turns the rule off.
      const set = body.siteTidy!;
      delete body.tidyHelpers;
      body.siteTidy = (on) => {
        if (on) set(true);
      };
    }
    const shelter: Array<Record<string, unknown>> = [];
    const all: Array<{ type: string; data: Record<string, unknown>; at: number }> = [];
    const trace = (type: string, data: Record<string, unknown>): void => {
      all.push({ type, data, at: Date.now() });
      if (type === "idle_shelter") shelter.push(data);
    };
    // One program: the tower, the walk off it, then a wait the cancel cuts. (Two programs would leave the body free for a
    // moment between them, and the site's clean-up could begin there and take the tower before the case starts.)
    const llm = new FakeLlmClient([callTool("run_program", { code: `${TOWER_CODE.replace(/\nreturn [^\n]*$/, "")}\nawait mc.wait(240000);\nreturn 1;`, timeout_seconds: 300 })]);
    const atB = (): boolean => Math.abs(bot.entity.position.x - (B.x + 0.5)) < 1.5 && Math.abs(bot.entity.position.z - (B.z + 0.5)) < 1.5 && Math.abs(bot.entity.position.y - B.y) < 0.5 && bot.entity.onGround;
    const route: TaskRoute = { groups: ["building"], agents: null, by: "model", why: "the test's word" };
    const agent = new TaskAgent({ llm, body, memory, tasks, queue, router: { route: async () => route }, idle: idleRoutine(body, trace, 2000, 10_000), trace });
    const deathsBefore = deaths;
    arena.body.reflexes.start();
    const goal = "Build a fishing village here with 10 buildings.";
    const task = queue.add({ goal, by: "itest" }).task;
    const running = agent.run();
    let night: Night | null = null;
    let towerBefore = 0;
    let cursor = 0;
    let sheltered = false;
    try {
      await eventually(() => atB() && helpersStanding() >= 2, "the tower set and the bot off it, at its place", 90_000);
      towerBefore = helpersStanding();
      assert.ok(towerBefore >= 2, `the tower stands after the walk off it: ${towerBefore} of ${TOWER}`);
      assert.equal(siteTidy(bot), true, "the task builds: the site's rule is on");
      // Cancelled as from the dashboard, while the task waits.
      await sleep(1500);
      command.cancel(task.id, "dashboard");
      await eventually(() => all.some((t) => t.type === "agent_idle_start"), "the task ended and the agent waits", 120_000);
      cursor = arena.body.events.cursor();
      await arena.cmd("time set 13000");
      await sleep(NIGHT_MS);
      sheltered = inShelter(bot);
      night = nightOf(shelter, cursor, sheltered);
    } finally {
      agent.stop();
      arena.body.interrupt("the test's end");
      await running;
      arena.body.reflexes.stop();
      await arena.body.reflexes.settled();
    }
    const ended = all.find((t) => t.type === "agent_task_end");
    const left = all.find((t) => t.type === "agent_site_left");
    const idle = all.find((t) => t.type === "agent_idle_start");
    const data = {
      outcome: ended?.data.outcome ?? null,
      towerBefore,
      tidied: left ? { did: String(left.data.did).slice(0, 160), seconds: left.data.seconds, cut: left.data.cut ?? null, error: left.data.error ?? null } : null,
      endToIdleS: ended && idle ? Math.round((idle.at - ended.at) / 100) / 10 : null,
      ...night,
      died: deaths - deathsBefore
    };
    measure(`agent ${arm}`, data);
    assert.equal(data.died, 0);
    assert.equal(data.outcome, "cancelled");
    assert.ok(night);
    if (arm === "line") {
      // Whether the clean-up begins before the first dig-in or after it is a matter of a tick here (the body is free for a
      // moment at the task's end); that it takes the bot out of its hole is the body's case above. Here: the rule outlives
      // its task, and with no task the clean-up works.
      assert.equal(night.rule, true, "the line: the rule stayed on with no task");
      assert.ok(night.cleanUp >= 1, `the line: the site's clean-up with no task: ${JSON.stringify(data)}`);
    } else {
      assert.ok(data.tidied && !data.tidied.error, `the tower taken down at the task's end: ${JSON.stringify(data)}`);
      assert.equal(night.rule, false, "the rule ended with the task");
      assert.equal(night.helpers, 0, `no helper block left standing: ${JSON.stringify(data)}`);
      assert.equal(night.digIns, 1, `dug in once: ${JSON.stringify(data)}`);
      assert.equal(night.cleanUp, 0, `no clean-up with no task: ${JSON.stringify(data)}`);
      assert.equal(night.leftHole, 0, `never out of its hole: ${JSON.stringify(data)}`);
      assert.ok(night.sheltered, `in its hole at the end: ${JSON.stringify(data)}`);
    }
  });
}
