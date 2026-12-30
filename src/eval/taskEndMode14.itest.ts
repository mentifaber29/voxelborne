// Round mode14 (docs/phases/mode14.md): a task's modes end with the task, measured on a real body inside a real ancient
// city of the tests' seed. The round's unit tests hold that the loop takes the modes back from the body when a task's
// run ends; this file measures what the body then is: the city's zone holding for it again, a walk deeper into the city
// refused, a walk of its own sneaked.
//
// Probes (MODE14, comma-separated; the default is "rules,line"):
//  - "rules" (no model): the bot in survival inside city A (ac9's start, 40 blocks from the city's middle, the city's
//    kit), one task of the deep dark's mode run by the loop with a scripted model. Read while the task runs and after its
//    end: the body's modes, whether the city's zone holds for it, whether goTo's own refusal bars a walk to the city's
//    middle. Then, with no task, the walk a way out begins with: one mc.goTo to the surface over the stand, given 40 s
//    (from inside a city's zone every task's goTo is refused to any place in a zone, so the surface is the place such a
//    walk has): the share of its moving time with the sneak key held, what the call returned, the server's warning level
//    before and after. A new world of the tests' seed has other sculk sensors than the last, and the walk digs nothing
//    a sensor hears: in some worlds it sneaks its way up, in others it finds no path and says so. Both are that walk.
//  - "line" (no model; after "rules"): the same walk for 15 s with the mode put back by hand, which is what the body
//    had while it waited after such a task before the round.
//  - "model" (by hand; a real model, a little money): two tasks through the eval's runner and its staying agent, given
//    one after the other as a player gives them: a Nether portal built and lit inside the city (ac7's task, which the
//    router gives the mode), then, once the portal is lit, "get out to the surface" (ac9's task, which says nothing of
//    the city). Passed with the bot at the surface over its start and no warden called. Its trace is under runs/.
//
// The first two run in peaceful (the file sets it and puts easy back): the rules are measured, not a fight.
//
//   npm run test:file -- src/eval/taskEndMode14.itest.ts
//   MODE14=model EVAL_CHECK=1 BRAIN_PROVIDER=anthropic BRAIN_MODEL=claude-haiku-5-5 npm run test:file -- src/eval/taskEndMode14.itest.ts
import assert from "node:assert/strict";
import path from "node:path";
import { after, test } from "node:test";
import { cityFootprint, cityZoneOn } from "../body/ancientCity";
import { refuseIntoBastion } from "../body/bastion";
import { cityGround, cityHoldsChores } from "../body/cityPass";
import { VANILLA, setPerception } from "../body/perception";
import { setTaskModes, taskModesOf } from "../body/taskMode";
import { openArena, type Arena } from "../body/testing/arena";
import { sleep } from "../body/testing/helpers";
import { brainBody } from "../brain/brainBody";
import { FakeLlmClient, callTool } from "../brain/llm/fakeClient";
import { Brain } from "../brain/loop";
import { DEEP_DARK } from "../core/taskModes";
import type { Vec3Like } from "../core/worldState";
import { RconClient } from "../server/rcon";
import { findAgent } from "./agents";
import { loadEvalConfig } from "./config";
import { parseEntityNumber, startInDeepDark } from "./deepDarkStart";
import { runOnce } from "./runner";
import type { Scenario } from "./scenario";
import { CITY_KIT, PORTAL_KIT, PORTAL_LIT, leaveGoal, outAlive, portalGoal } from "./scenarios/deepDark";
import { timestampForPath } from "./trace";

const ASKED = (process.env.MODE14 ?? "rules,line").split(",").map((p) => p.trim());
const skip = (probe: string): { skip: boolean } => ({ skip: !ASKED.includes(probe) });

/** City A of the tests' seed (docs/phases/mode4.md, section 2). */
const CITY_A = { x: -13616, z: -2560 };
const WEAR = ["head iron_helmet", "chest iron_chestplate", "legs iron_leggings", "feet iron_boots"]
  .map((pair) => pair.split(" "))
  .map(([slot, item]) => `item replace entity {bot} armor.${slot} with minecraft:${item}`)
  .concat("item replace entity {bot} weapon.offhand with minecraft:shield");

let arena: Arena | null = null;
/** What the first probe leaves for the second: the surface over the stand, and the city's middle. */
let walked: { top: Vec3Like; middle: Vec3Like } | null = null;

after(async () => {
  if (!arena) return;
  setTaskModes(arena.bot, []);
  arena.body.reflexes.stop();
  await arena.cmd("effect clear {bot}").catch(() => undefined);
  await arena.cmd("difficulty easy").catch(() => undefined);
  await arena.cmd(`execute in minecraft:overworld run tp {bot} ${arena.at(0, 0, 0).x} ${arena.at(0, 0, 0).y} ${arena.at(0, 0, 0).z}`).catch(() => undefined);
  await arena.close();
});

interface Rules {
  modes: string[];
  /** 15k's zone holds for the bot (ancientCity.ts cityZoneOn). */
  zoneHolds: boolean;
  /** The bot stands on a city's ground as the body noted it. */
  onCityGround: boolean;
  /** pass1: the body's chores wait here. */
  choresHeld: boolean;
  /** What goTo's own refusal says of a walk to the city's middle, or null: not refused. */
  deeperRefused: string | null;
}

function rulesNow(a: Arena, middle: Vec3Like): Rules {
  const { bot } = a;
  let deeperRefused: string | null = null;
  try {
    // As mc.goTo asks before a walk to a place with no height named (api.ts): the goal at the bot's own height.
    refuseIntoBastion(bot, { x: middle.x, y: bot.entity.position.y, z: middle.z }, `goTo (${middle.x}, ${middle.z})`, { bastion: false, fortress: false, city: false });
  } catch (error) {
    deeperRefused = (error instanceof Error ? error.message : String(error)).slice(0, 200);
  }
  return { modes: taskModesOf(bot), zoneHolds: cityZoneOn(bot), onCityGround: cityGround(bot) !== null, choresHeld: cityHoldsChores(bot) !== null, deeperRefused };
}

async function warningLevel(a: Arena): Promise<number | null> {
  return parseEntityNumber(await a.cmd("data get entity {bot} warden_spawn_tracker.warning_level"));
}

interface WalkRead {
  goal: Vec3Like;
  seconds: number;
  moved: number;
  /** 50 ms samples in which the body had moved, and those of them with the sneak key held. */
  samples: number;
  sneaked: number;
  status: string;
  returned: unknown;
  warnings: { before: number | null; after: number | null };
}

/** One mc.goTo of the body with no task, given `ms`, the sneak key sampled while it moves. */
async function walk(a: Arena, goal: Vec3Like, range: number, ms: number): Promise<WalkRead> {
  const { bot, body } = a;
  const before = await warningLevel(a);
  const from = bot.entity.position.clone();
  let last = from.clone();
  let samples = 0;
  let sneaked = 0;
  const timer = setInterval(() => {
    const p = bot.entity.position;
    if (p.distanceTo(last) > 0.01) {
      samples += 1;
      if (bot.getControlState("sneak")) sneaked += 1;
    }
    last = p.clone();
  }, 50);
  const t0 = Date.now();
  const code = `try { return { ok: await mc.goTo(${JSON.stringify(goal)}, { range: ${range}, timeoutMs: ${ms} }) }; } catch (e) { return { code: e.code, message: String(e.message).slice(0, 420) }; }`;
  const r = await body.runProgram(code, { timeoutMs: ms + 15_000 }).catch((error: unknown) => ({ status: "threw", error: String(error) }));
  clearInterval(timer);
  const p = bot.entity.position;
  return {
    goal,
    seconds: Math.round((Date.now() - t0) / 100) / 10,
    moved: Math.round(p.distanceTo(from) * 10) / 10,
    samples,
    sneaked,
    status: (r as { status: string }).status,
    returned: (r as { value?: unknown; error?: unknown }).value ?? (r as { error?: unknown }).error ?? null,
    warnings: { before, after: await warningLevel(a) }
  };
}

test("mode14 rules: the deep dark's mode while its task runs, and the body of every task once the task has ended", skip("rules"), async () => {
  arena = await openArena("Mode14Bot");
  const a = arena;
  const { bot, body } = a;
  await a.cmd("difficulty peaceful");
  await a.cmd("gamemode survival {bot}");
  await a.cmd("clear {bot}");
  for (const command of WEAR) await a.cmd(command);
  for (const { item, count } of CITY_KIT) await a.cmd(`give {bot} ${item} ${count}`);
  const nextMove = (ms: number): Promise<boolean> =>
    new Promise((resolve) => {
      const onMove = (): void => {
        clearTimeout(timer);
        resolve(true);
      };
      const timer = setTimeout(() => {
        bot.removeListener("forcedMove", onMove);
        resolve(false);
      }, ms);
      bot.once("forcedMove", onMove);
    });
  const records: Array<{ type: string; data: Record<string, unknown> }> = [];
  const help = { moved: nextMove, loaded: () => bot.waitForChunksToLoad().catch(() => undefined) as Promise<void>, sleep, ask: (c: string) => a.cmd(c) };
  const marks = await startInDeepDark(bot, (c) => a.cmd(c), { from: 40 }, CITY_A, (type, data) => void records.push({ type, data: data ?? {} }), help);
  const middle = marks.city!;
  setPerception(bot, VANILLA);
  body.reflexes.start();
  // The body notes a city from what its eyes have had (ancientCity.ts, a look a second).
  for (let i = 0; i < 40 && !cityGround(bot); i++) await sleep(500);
  const start = { stand: marks.stand, middle, mode: (await a.cmd("data get entity {bot} playerGameType")).replace(/^.*: /, ""), zonesSeen: cityFootprint(bot).length, warningLevel: await warningLevel(a) };
  console.log(`MEASURE mode14 start ${JSON.stringify(start)}`);
  assert.ok(cityGround(bot), "the body has noted the city it stands in");
  const before = rulesNow(a, middle);

  // One task of the deep dark's mode, as the loop runs it: the plan, a program, the finish.
  const held = { type: "inventory", item: "iron_pickaxe", min: 1 };
  let during: Rules | null = null;
  const llm = new FakeLlmClient([
    callTool("update_plan", { steps: [{ title: "Stand in the ancient city", status: "in_progress", done_when: held }] }),
    () => {
      during = rulesNow(a, middle);
      return callTool("run_program", { code: `log("in the task"); return mc.inventory().iron_pickaxe ?? 0;`, timeout_seconds: 30 });
    },
    callTool("finish", { success: true, summary: "Stood in the ancient city.", criterion_observed: null })
  ]);
  const brain = new Brain({ llm, body: brainBody(body), goal: "Stand in the ancient city you are in. No warden may be called.", groups: [DEEP_DARK] });
  const result = await brain.run();
  const ended = rulesNow(a, middle);
  console.log(`MEASURE mode14 rules ${JSON.stringify({ outcome: result.outcome, success: result.success, before, during, after: ended })}`);

  assert.equal(result.outcome, "finished");
  assert.ok(during, "the scripted model was asked while the task ran");
  const inTask = during as Rules;
  assert.deepEqual(inTask.modes, [DEEP_DARK], "the body has the mode while its task runs");
  assert.equal(inTask.zoneHolds, false, "the mode's rule: the city's zone bars nothing in the task");
  assert.equal(inTask.deeperRefused, null, "a walk to the city's middle is the task's own");
  assert.deepEqual(ended.modes, [], "mode14: no mode once the task's run has ended");
  assert.equal(ended.zoneHolds, true, "the city's zone holds again");
  assert.match(ended.deeperRefused ?? "", /ancient city/, "a walk deeper into the city is refused as in every task");
  assert.deepEqual({ ...ended, modes: before.modes }, before, "the body as it was before the task");

  // With no task: the walk a way out begins with, to the surface over the stand.
  const top = marks.top;
  assert.ok(top, "the start set the surface over the stand");
  const read = await walk(a, top, 2, 40_000);
  console.log(`MEASURE mode14 walk-after ${JSON.stringify(read)}`);
  walked = { top, middle };
  // A new world of the tests' seed has other sculk sensors than the last (docs/phases/mode4.md), and this walk digs
  // nothing a sensor hears: in two of four worlds it sneaked its way up, in two it found no path and said so.
  assert.match(JSON.stringify(read.returned), /sneak/, "the call's answer is the sneaking walk's (its result's `sneaked`, or its words)");
  assert.ok(read.samples - read.sneaked <= 0.2 * read.samples, `what the body moved it sneaked (${read.sneaked} of ${read.samples} samples)`);
});

test("mode14 line: the same walk back with the mode left on the body, as it was after a task before the round", skip("line"), async () => {
  assert.ok(arena && walked, "the rules probe ran first");
  const a = arena;
  setTaskModes(a.bot, [DEEP_DARK]);
  const rules = rulesNow(a, walked.middle);
  const read = await walk(a, walked.top, 2, 15_000);
  setTaskModes(a.bot, []);
  console.log(`MEASURE mode14 walk-line ${JSON.stringify({ rules, ...read })}`);
  assert.equal(rules.zoneHolds, false);
  assert.doesNotMatch(JSON.stringify(read.returned), /sneak/, "the call's answer is the plain walk's");
  assert.ok(read.sneaked <= 0.2 * read.samples, `the line's walk is no sneaking one (${read.sneaked} of ${read.samples} samples)`);
});

test("mode14 model: a task of the deep dark's mode, then a task that says nothing of the city, on one agent", skip("model"), async () => {
  const config = loadEvalConfig();
  const agent = findAgent("brain");
  assert.ok(agent, "the eval's agent brain");
  const scenario: Scenario = {
    id: "mode14-city-portal-then-out",
    title: "mode14: a Nether portal lit inside an ancient city, then out to the surface as a second task; no warden called",
    goal: portalGoal,
    tasks: [{ when: PORTAL_LIT, goal: leaveGoal }],
    success: outAlive,
    setup: { deepDark: { from: 50 }, give: PORTAL_KIT, commands: WEAR },
    stopOnDeath: true,
    perception: "vanilla",
    budget: { maxSeconds: 2700, maxLlmCalls: 200 }
  };
  const tracePath = path.join("runs", `${timestampForPath()}_${scenario.id}_${agent.name}`, "run-01.jsonl");
  const rcon = await RconClient.connect({ host: config.rconHost, port: config.rconPort, password: config.rconPassword, timeoutMs: 60000 });
  try {
    const result = await runOnce({ scenario, agent, config, rcon, run: 1, origin: CITY_A, tracePath });
    console.log(`MEASURE mode14 model ${JSON.stringify({ trace: tracePath, outcome: result.outcome, seconds: Math.round(result.seconds), deaths: result.deaths, detail: result.detail, usage: result.usage })}`);
    assert.equal(result.outcome, "success", `the run: ${JSON.stringify(result).slice(0, 600)}`);
  } finally {
    rcon.close();
  }
});
