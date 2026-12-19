// Round 21f (docs/phases/21f.md), the owner's word after z21a (2026-12-06): after the dragon's death the bot always steps into
// the exit portal and waits there, also when the model calls finish (endExit.ts homeKnobs). z21a's end, again on the test
// server's End (the harness's RCON for the scene only, the bot never uses a command):
// - the eval's End reset (no crystals), z21a's basin laid into the test End's fountain at its level (read offline from
//   z21a's run-01.world, DIM1: end stone in the basin at (-2, y0, 0) and (2, y0, 0), a tower of four on the rim at (2, 2));
//   the bot (vanilla perception, its reflexes on, resistance as the harness's) on the island where z21a's turn 459 began,
//   (-14, 0) across from the fountain's middle;
// - the dragon brought down onto the portal and held sitting by its phase while it lives, its health set to 1: held in its
//   scan (phase 6), so it dies in it and keeps that phase through its 10 s death, as the game keeps a dragon killed so (the
//   charge reflex took that for a scan's end, held the bot in its hole for all of it on the line: dragonCharge.ts, 21f);
//   the fire the reset's rim crystals left on the rim taken off (z21a's first dragon had none);
// - z21a's last three turns through the real brain with a scripted model at z21a's pace: turn 459's plain
//   mc.attack(d.id, { timeoutMs: 60000 }) (again if a reflex cut it before the kill), observe 1.1 s after its result, finish
//   (success, its words) 1.5 s after that.
// Arms (HOME21F_ARM, a list): line (homeKnobs all off), fix (all on), finish (plainKill off: the finish's way home alone),
// rim (inPortal off: the way home steps in from the rim once the portal is lit). HOME21F_REPS reps an arm.
// Measured: the dimension when the brain's run ends and 3 s later (z21a's runner ended the run 3.1 s after the finish), the
// attack's `home`, the finish's way home (brain_finish_home), where the bot was in the End last before it left, the seconds
// from the kill to the overworld, the runner's end_exit records (src/eval/endExit.ts); for the line, whether the reflexes'
// end_exit took it home later all the same (once the portal lit). Every line the record reads is printed as HOME21F {...}.
import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import type { Bot } from "mineflayer";
import { Vec3 } from "vec3";
import { brainBody } from "../brain/brainBody";
import { FakeLlmClient, callTool, lastToolResult, type FakeTurn } from "../brain/llm/fakeClient";
import { Brain } from "../brain/loop";
import { normalizeDimension, type Vec3Like } from "../core/worldState";
import { loadEvalConfig } from "../eval/config";
import { watchEndExit } from "../eval/endExit";
import { connectBot, disconnect } from "../eval/runner";
import { prepareBot } from "../eval/setup";
import { RconClient } from "../server/rcon";
import { Body } from "./body";
import { setEndRun } from "./bowLock";
import { dragonNow, exitPortal, fountainBasin, homeKnobs, setEndStay } from "./endExit";
import { setPerception, VANILLA } from "./perception";

const ARMS = (process.env.HOME21F_ARM ?? "line,fix")
  .split(",")
  .map((a) => a.trim().toLowerCase())
  .filter(Boolean);
const REPS = Number(process.env.HOME21F_REPS ?? 1);
const KNOBS: Record<string, typeof homeKnobs> = {
  line: { atFinish: false, plainKill: false, inPortal: false },
  fix: { atFinish: true, plainKill: true, inPortal: true },
  finish: { atFinish: true, plainKill: false, inPortal: true },
  rim: { atFinish: true, plainKill: true, inPortal: false }
};
const SAVED = { ...homeKnobs };

/** z21a's goal (the z1 scenario's). */
const GOAL = "Kill the ender dragon. You start as a new player in a part of the world no one has been to, with an empty inventory: everything from the first log to the End is yours to do.";
/** z21a's turn 459, as the model wrote it. */
const ATTACK_459 = `const d=mc.nearbyEntities({name:"ender_dragon",maxDistance:40})[0]; if(!d)return "Dragon not visible"; log("At landing",d.position,d.perched,d.distance); const r=await mc.attack(d.id,{timeoutMs:60000}); return {r,health:mc.observe().health,tools:mc.observe().tools};`;
/** z21a's turn 461. */
const FINISH = callTool("finish", {
  success: true,
  summary: "Killed the ender dragon with repeated iron-sword attacks during its portal landings. The server granted the Free the End advancement, and the dragon is no longer present nearby.",
  criterion_observed: "The final attack returned killed: ender_dragon, the server announced the Free the End advancement, and the latest observation showed no ender_dragon nearby."
});
/** z21a's basin and rim (DIM1 read offline, relative to its level 62): end stone in two basin cells, a tower of four on the rim. */
const Z21A_BLOCKS: ReadonlyArray<[number, number, number]> = [
  [-2, 0, 0],
  [2, 0, 0],
  [2, 1, 2],
  [2, 2, 2],
  [2, 3, 2],
  [2, 4, 2]
];
/** Where z21a's turn 459 began (out of the breath at (-14.4, 62, 0.x)). */
const START = { x: -14, z: 0 };
const KIT = [
  { item: "minecraft:iron_sword", count: 1 },
  { item: "minecraft:cooked_beef", count: 16 },
  { item: "minecraft:end_stone", count: 32 }
];

let rcon: RconClient;
let bot: Bot;
let body: Body;
const exits: Array<{ t: number; from: string; to: string }> = [];
const trace = (): void => undefined;
const sleep = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));
const inEnd = (c: string): Promise<string> => rcon.send(`execute in minecraft:the_end run ${c}`);
const dimension = (): string => normalizeDimension(bot.game?.dimension);
const say = (what: string, data: Record<string, unknown>): void => console.log(`HOME21F ${JSON.stringify({ what, ...data })}`);
const data = async (path: string): Promise<number> => Number((await inEnd(`data get entity @e[type=minecraft:ender_dragon,limit=1] ${path}`)).replace(/^.*entity data: /, "").replace(/[fd]$/, ""));
const SITTING = new Set([5, 6, 7]);
const round = (p: Vec3Like): Vec3Like => ({ x: Math.round(p.x * 10) / 10, y: Math.round(p.y * 10) / 10, z: Math.round(p.z * 10) / 10 });

before(async () => {
  const config = loadEvalConfig();
  rcon = await RconClient.connect({ host: config.rconHost, port: config.rconPort, password: config.rconPassword, timeoutMs: 60000 });
  bot = await connectBot({ ...config, botUsername: `Home21f${String(Date.now() % 10000).padStart(4, "0")}` });
  bot.on("error", () => undefined);
  watchEndExit(bot, (d) => exits.push({ t: Date.now(), ...d }));
  setPerception(bot, VANILLA);
  body = new Body(bot);
});

after(async () => {
  Object.assign(homeKnobs, SAVED);
  body?.reflexes.stop();
  if (bot) {
    setEndRun(bot, false);
    setEndStay(bot, null);
    await prepareBot(bot, rcon, undefined, { x: 512, z: 512 }, trace).catch(() => undefined);
    await disconnect(bot);
  }
  rcon?.close();
});

/** The feet's height on the island's ground at (x, z), from the client: the highest solid block below 80 with room over it. */
function groundFeet(x: number, z: number): number {
  for (let y = 80; y > 40; y--) {
    const below = bot.blockAt(new Vec3(x, y - 1, z));
    const feet = bot.blockAt(new Vec3(x, y, z));
    const head = bot.blockAt(new Vec3(x, y + 1, z));
    if (below?.boundingBox === "block" && feet?.boundingBox === "empty" && head?.boundingBox === "empty") return y;
  }
  return 0;
}

/** The bot on the End island's ground at (x, z) (the harness's teleport), standing. As 14m's. */
async function onIsland(x: number, z: number): Promise<void> {
  await inEnd(`tp ${bot.username} ${x + 0.5} 90 ${z + 0.5}`);
  for (const until = Date.now() + 15000; Date.now() < until && dimension() !== "the_end"; ) await sleep(100);
  assert.equal(dimension(), "the_end", "teleported into the End");
  let feet = 0;
  for (const until = Date.now() + 15000; Date.now() < until && feet === 0; ) {
    feet = groundFeet(x, z);
    if (feet === 0) await sleep(250);
  }
  assert.ok(feet > 0, `the island's ground at (${x}, ${z}) loaded`);
  await inEnd(`tp ${bot.username} ${x + 0.5} ${feet} ${z + 0.5}`);
  for (const until = Date.now() + 8000; Date.now() < until && !(bot.entity.onGround && Math.abs(bot.entity.position.y - feet) < 0.6); ) await sleep(100);
}

interface Rep {
  arm: string;
  rep: number;
  ok: boolean;
  why?: string;
  level?: number;
  attacks?: number;
  attackHome?: string | null;
  killedAfter?: number | null;
  dimAtBrainEnd?: string;
  dimAtRunEnd?: string;
  brainSeconds?: number;
  finishHome?: Record<string, unknown> | null;
  lastInEnd?: Vec3Like | null;
  inBasin?: boolean;
  homeAfterKill?: number | null;
  lateHome?: number | null;
  exits?: number;
}

async function oneRep(arm: string, rep: number): Promise<Rep> {
  Object.assign(homeKnobs, KNOBS[arm]);
  body.reflexes.stop();
  await body.reflexes.settled();
  await prepareBot(bot, rcon, { end: { crystals: false }, give: KIT }, undefined, trace);
  body.reflexes.start();
  for (const e of ["resistance 900 4", "fire_resistance 900 0"]) await rcon.send(`effect give ${bot.username} minecraft:${e} true`);
  await onIsland(START.x, START.z);
  let basin = fountainBasin(bot);
  for (const until = Date.now() + 10000; Date.now() < until && !basin; ) {
    await sleep(250);
    basin = fountainBasin(bot);
  }
  if (!basin) return { arm, rep, ok: false, why: "the fountain not in view" };
  const y0 = basin.y;
  for (const [dx, dy, dz] of Z21A_BLOCKS) await inEnd(`setblock ${dx} ${y0 + dy} ${dz} minecraft:end_stone`);
  // The reset's four rim crystals (the dragon's respawn) leave fire burning on the rim's axis cells for good, as a respawned
  // fight has; z21a's first dragon had none: taken off.
  const fire = await inEnd(`fill -4 ${y0} -4 4 ${y0 + 6} 4 minecraft:air replace minecraft:fire`);
  // The dragon down onto the portal, held sitting while it lives (the client's word), at 1 health.
  await inEnd("data merge entity @e[type=minecraft:ender_dragon,limit=1] {DragonPhase:2}");
  const deadline = Date.now() + 120000;
  while (Date.now() < deadline && !SITTING.has(await data("DragonPhase"))) await sleep(500);
  if (!SITTING.has(await data("DragonPhase"))) return { arm, rep, ok: false, why: `the dragon did not sit: phase ${await data("DragonPhase")}` };
  const hold = setInterval(() => {
    if (dragonNow(bot) === "alive") void inEnd("data merge entity @e[type=minecraft:ender_dragon,limit=1] {DragonPhase:6}").catch(() => undefined);
  }, 300);
  await inEnd("data merge entity @e[type=minecraft:ender_dragon,limit=1] {Health:1f}");
  // Watchers: the kill (the client's dragon dead), the last place in the End, the dimension.
  let killedAt: number | null = null;
  let lastInEnd: Vec3Like | null = null;
  let homeAt: number | null = null;
  const watch = setInterval(() => {
    if (dimension() === "the_end" && bot.entity?.position) {
      lastInEnd = round(bot.entity.position);
      if (killedAt === null && dragonNow(bot) === "dying") killedAt = Date.now();
    } else if (homeAt === null && dimension() === "overworld") homeAt = Date.now();
  }, 50);
  const exitsBefore = exits.length;
  const traced: Array<{ type: string; data: Record<string, unknown>; t: number }> = [];
  const cursor = body.events.cursor();
  // Where the bot is and what the reflexes run, every half second from the kill until it leaves the End.
  const samples: string[] = [];
  const sampler = setInterval(() => {
    if (killedAt === null || dimension() !== "the_end" || !bot.entity?.position) return;
    const p = round(bot.entity.position);
    samples.push(`${Math.round((Date.now() - (killedAt as number)) / 100) / 10}s (${p.x}, ${p.y}, ${p.z}) ${body.reflexes.reacting ?? "-"} ${dragonNow(bot)}`);
  }, 500);
  let attacks = 0;
  let stage: "attack" | "observe" | "finish" = "attack";
  const turn: FakeTurn = async (request) => {
    const last = lastToolResult(request);
    if (stage === "attack") {
      if (attacks > 0 && (/"killed":"ender_dragon"/.test(last) || dragonNow(bot) !== "alive" || dimension() !== "the_end")) {
        stage = "observe";
        await sleep(1100);
        return callTool("observe");
      }
      if (attacks < 4) {
        attacks += 1;
        return callTool("run_program", { code: ATTACK_459, timeout_seconds: 90, chat: "The dragon is down; I am striking with the sword again." });
      }
      stage = "finish";
      return FINISH;
    }
    if (stage === "observe") {
      stage = "finish";
      await sleep(1500);
    }
    return FINISH;
  };
  const llm = new FakeLlmClient(Array.from({ length: 16 }, () => turn));
  const brain = new Brain({ llm, body: brainBody(body), goal: GOAL, checkIntervalMs: 250, trace: (type, d) => traced.push({ type, data: (d ?? {}) as Record<string, unknown>, t: Date.now() }) });
  const t0 = Date.now();
  let dimAtBrainEnd = "";
  let dimAtRunEnd = "";
  let lateHome: number | null = null;
  try {
    await brain.run();
    dimAtBrainEnd = dimension();
    const brainEnd = Date.now();
    await sleep(3000);
    dimAtRunEnd = dimension();
    // The line: the reflexes' end_exit once the portal lit, after the run's end (z21a's run had ended by then).
    if (dimAtRunEnd === "the_end") {
      for (const until = Date.now() + 45000; Date.now() < until && dimension() === "the_end"; ) await sleep(200);
      lateHome = dimension() === "overworld" ? Math.round((Date.now() - brainEnd) / 100) / 10 : null;
    }
  } finally {
    clearInterval(hold);
    clearInterval(watch);
    clearInterval(sampler);
  }
  const attackResults = traced.filter((t) => t.type === "brain_tool" && t.data.tool === "run_program").map((t) => String(t.data.result ?? ""));
  const homeMatch = attackResults.map((r) => /"home":"([^"]*)"/.exec(r)?.[1] ?? null).find((h) => h !== null) ?? null;
  const finishHome = traced.find((t) => t.type === "brain_finish_home")?.data ?? null;
  const inBasin = lastInEnd !== null && Math.hypot((lastInEnd as Vec3Like).x - 0.5, (lastInEnd as Vec3Like).z - 0.5) < 2.9 && Math.abs((lastInEnd as Vec3Like).y - y0) < 0.6;
  const result: Rep = {
    arm,
    rep,
    ok: true,
    level: y0,
    attacks,
    attackHome: homeMatch,
    killedAfter: killedAt === null ? null : Math.round(((killedAt as number) - t0) / 100) / 10,
    dimAtBrainEnd,
    dimAtRunEnd,
    brainSeconds: Math.round((Date.now() - t0) / 100) / 10,
    finishHome,
    lastInEnd,
    inBasin,
    homeAfterKill: killedAt !== null && homeAt !== null ? Math.round(((homeAt as number) - (killedAt as number)) / 100) / 10 : null,
    lateHome,
    exits: exits.length - exitsBefore
  };
  const since = (t: number): number | null => (killedAt === null ? null : Math.round((t - (killedAt as number)) / 100) / 10);
  const reflexes = body.events
    .since(cursor)
    .filter((e) => e.type === "reflex")
    .map((e) => `${since(e.t)}s ${(e as { name: string }).name}: ${(e as { detail: string }).detail.slice(0, 160)}`);
  const brainAt = traced.filter((t) => t.type === "brain_tool" || t.type === "brain_finish_home").map((t) => `${since(t.t)}s ${t.type} ${String(t.data.tool ?? "")}`);
  say("rep", { ...result, fire, reflexes, brainAt, samples, attackResults: attackResults.map((r) => r.slice(0, 1500)), finishResult: traced.filter((t) => t.type === "brain_tool" && t.data.tool === "finish").map((t) => String(t.data.result ?? "").slice(0, 600)) });
  return result;
}

test("21f z21a's end on the test End: a plain attack's kill, observe, finish; the line ends the run in the End, the fix in the overworld through the portal", async () => {
  const reps: Rep[] = [];
  for (const arm of ARMS) {
    assert.ok(KNOBS[arm], `an arm of ${Object.keys(KNOBS).join(", ")}`);
    for (let rep = 1; rep <= REPS; rep++) reps.push(await oneRep(arm, rep));
  }
  const tally: Record<string, Record<string, number>> = {};
  for (const r of reps) {
    const t = (tally[r.arm] ??= { reps: 0, valid: 0, killed: 0, inEndAtRunEnd: 0, homeAtBrainEnd: 0, attackHome: 0, finishHome: 0, inBasin: 0, exits: 0 });
    t.reps += 1;
    if (!r.ok) continue;
    t.valid += 1;
    if (r.killedAfter !== null) t.killed += 1;
    if (r.dimAtRunEnd === "the_end") t.inEndAtRunEnd += 1;
    if (r.dimAtBrainEnd === "overworld") t.homeAtBrainEnd += 1;
    if (r.attackHome) t.attackHome += 1;
    if (r.finishHome?.home === true) t.finishHome += 1;
    if (r.inBasin) t.inBasin += 1;
    t.exits += r.exits ?? 0;
  }
  say("tally", { tally });
  for (const r of reps.filter((x) => x.ok && x.killedAfter !== null)) {
    if (r.arm === "line") assert.equal(r.dimAtRunEnd, "the_end", `line rep ${r.rep}: z21a's end, the run over in the End`);
    else {
      assert.equal(r.dimAtBrainEnd, "overworld", `${r.arm} rep ${r.rep}: home through the exit portal before the run's end`);
      assert.equal(r.exits, 1, `${r.arm} rep ${r.rep}: the runner's end_exit`);
    }
    if (r.arm === "finish") assert.equal(r.finishHome?.home, true, `finish rep ${r.rep}: the finish's way home`);
  }
  assert.ok(reps.some((r) => r.ok && r.killedAfter !== null), "at least one rep with the kill");
});
