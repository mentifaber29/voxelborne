// 14i on z13d-s4's walk to the stronghold (seed mcagent-eval, the same on every pool server), with no food at all: the
// owner's word of 2026-11-29, "if he has no food at all any more, he should gather 24 again on the way". 13y's drill
// (wayFood13y.itest.ts) with the food cleared: the run's kit (iron armour, a shield, an iron sword and pickaxe, 14 eyes,
// 32 cobblestone, the wood reserve's 16 logs) and WAY_14I_BEEF cooked beef (0: none), a run for the dragon, the vanilla
// profile, the reflexes on; the animals within 96 killed, then group A (3 cows, 2 pigs) put 8 to 16 off the start and,
// once the search names the second throw's spot, group B (2 cows) 8 off the walk there, half way; then mc.findStronghold
// (maxSeconds 540, as a run's call, again while time is left) for WAY_14I_SECONDS (900) in every arm alike. Each rep
// starts at its own spot of the walk (WAY_14I_STARTS: 228.3's plains, 224.2's cows), so a rep's gathering finds the
// world's animals there, not ground an earlier rep hunted.
// Line: wayFoodKnobs.gather off (13y: the prey in sight within 28 on the legs); fix: on, the gathering's legs outward as
// mc.gatherFood's own (a way along the walk for them, measured as the round's first fix against this one as "plain", was
// dropped: the record's section 3). Measured: the prey killed (all, by the client's entityDead within 8 of
// the bot; A and B among them), the meals and raw at the end, when the second line and the corner were got, the stage
// at the end, the gathering's time, the blocks gained toward the stronghold's start (-6092, 5860), throws, deaths.
// Printed as `14I ...` lines; asserted only that the line gathers never, that with no food the fix gathers in every rep
// and that with food carried (WAY_14I_BEEF) it never does.
// Parts by env: WAY_14I_REPS (2), WAY_14I_ARMS ("line,fix"), WAY_14I_BEEF (0), WAY_14I_LOGS (16),
// WAY_14I_SECONDS (900), WAY_14I_TIME (1000), WAY_14I_STARTS.
// Run with: npx tsx tools/coordinator/lockrun.ts 1 "14i way" --limit 120 -- npx tsx --test --test-concurrency=1 --test-force-exit src/body/wayFood14i.itest.ts
import assert from "node:assert/strict";
import { after, before, describe, test } from "node:test";
import { Vec3 } from "vec3";
import { countMeals } from "../core/meals";
import { countInventory } from "../core/worldState";
import { setEndRun } from "./bowLock";
import { rawCarried } from "./cook";
import { lookedOver } from "./gatherFood";
import { inventoryCount } from "./items";
import { OPEN, VANILLA, setPerception } from "./perception";
import { forgetStronghold, strongholdTimes } from "./strongholdSearch";
import { openArena, type Arena } from "./testing/arena";
import { eventually, sleep } from "./testing/helpers";
import { forgetWayGathering, wayFoodKnobs, wayGatheringOpen } from "./wayFood";
import { summonArmed } from "./testing/spawnHand";

const REPS = Number(process.env.WAY_14I_REPS ?? 2);
const ARMS = (process.env.WAY_14I_ARMS ?? "line,fix").split(",").map((s) => s.trim()) as Arm[];
const BEEF = Number(process.env.WAY_14I_BEEF ?? 0);
/** The wood reserve a run carries (woodReserve.ts: never under 32 planks, 16 logs at the start and each restock): the table and the fuel come from beyond its 8 logs. */
const LOGS = Number(process.env.WAY_14I_LOGS ?? 16);
const SECONDS = Number(process.env.WAY_14I_SECONDS ?? 900);
const TIME = Number(process.env.WAY_14I_TIME ?? 1000);
const STARTS = (process.env.WAY_14I_STARTS ?? "-6330,4930;-6426,4506").split(";").map((s) => {
  const [x, z] = s.split(",").map(Number);
  return { x, z };
});
/** z13d-s4's stronghold: its start's staircase (13y section 1). */
const STRONGHOLD = { x: -6092, z: 5860 };
const PREY_TYPES = ["cow", "pig", "sheep", "chicken", "rabbit", "mooshroom"];

let arena: Arena;
const ow = (c: string): Promise<string> => arena.cmd(`execute in minecraft:overworld run ${c}`);
const r1 = (n: number): number => Math.round(n * 10) / 10;

before(async () => {
  arena = await openArena("Way14iBot");
  setPerception(arena.bot, VANILLA);
  setEndRun(arena.bot, true);
  arena.body.reflexes.start();
  // An arm cut off before (a job killed) leaves its animals' chunks forced loaded: let go round each start.
  for (const s of STARTS) await ow(`forceload remove ${s.x - 112} ${s.z - 112} ${s.x + 112} ${s.z + 112}`).catch(() => undefined);
});

after(async () => {
  wayFoodKnobs.hunt = true;
  wayFoodKnobs.gather = true;
  if (arena) await letGoForced();
  arena?.body.reflexes.stop();
  if (arena) {
    setEndRun(arena.bot, false);
    setPerception(arena.bot, OPEN);
  }
  await ow("kill @e[tag=way14i]").catch(() => undefined);
  await arena?.cmd("gamemode survival {bot}").catch(() => undefined);
  await arena?.reset().catch(() => undefined);
  await arena?.close();
});

/** On the ground at (x, z) (spreadplayers: the top block there, the range widened until one is dry); off a tree's top. */
async function onSurface(x: number, z: number): Promise<void> {
  await arena.cmd("gamemode survival {bot}");
  let out = "";
  let range = 2;
  // Up to 64: a start among beaches and sea finds the dry ground nearest it.
  for (; range <= 64; range *= 2) {
    out = await ow(`spreadplayers ${x} ${z} 0 ${range} false {bot}`);
    if (/Spread 1 (player|entit)/.test(out)) break;
  }
  assert.match(out, /Spread 1 (player|entit)/, `no dry ground at ${x}, ${z}: ${out}`);
  await eventually(() => Math.hypot(arena.bot.entity.position.x - x, arena.bot.entity.position.z - z) < range + 2 && arena.bot.entity.onGround, `on the ground near ${x}, ${z}`, 30000);
  await sleep(3000);
  const feet = arena.bot.entity.position.floored();
  if (/leaves|_log$/.test(arena.bot.blockAt(feet.offset(0, -1, 0))?.name ?? "")) {
    for (let r = 2; r <= 12; r += 2) {
      const spot = [[r, 0], [-r, 0], [0, r], [0, -r]].map(([dx, dz]) => ({ x: feet.x + dx, z: feet.z + dz })).find((c) => groundAt(c.x, c.z) !== null && !/leaves|_log$/.test(arena.bot.blockAt(new Vec3(c.x, groundAt(c.x, c.z)! - 1, c.z))?.name ?? ""));
      if (!spot) continue;
      await ow(`tp {bot} ${spot.x + 0.5} ${groundAt(spot.x, spot.z)} ${spot.z + 0.5}`);
      await eventually(() => arena.bot.entity.onGround && Math.hypot(arena.bot.entity.position.x - spot.x - 0.5, arena.bot.entity.position.z - spot.z - 0.5) < 1, "off the tree", 10000);
      await sleep(1500);
      break;
    }
  }
}

/** The top of a column as the client has it: the y to stand on (over a full block, not water or leaves), or null. */
function groundAt(x: number, z: number): number | null {
  const bot = arena.bot;
  const here = Math.floor(bot.entity.position.y);
  for (let y = here + 24; y >= here - 24; y--) {
    const b = bot.blockAt(new Vec3(x, y, z));
    if (!b) return null;
    if (b.name === "air" || b.name === "cave_air" || b.name === "short_grass" || b.name === "tall_grass" || /flower|fern|bush/.test(b.name)) continue;
    if (/water|lava|leaves/.test(b.name) || b.boundingBox !== "block") return null;
    return y + 1;
  }
  return null;
}

const forced: string[] = [];

async function letGoForced(): Promise<void> {
  for (const area of forced.splice(0)) await ow(`forceload remove ${area}`).catch(() => undefined);
}

const putIds: Record<"A" | "B", Set<number>> = { A: new Set(), B: new Set() };
const seenDead = new Set<number>();

async function idOfPut(kind: string, x: number, y: number, z: number): Promise<number | null> {
  const t0 = Date.now();
  while (Date.now() - t0 < 3000) {
    for (const e of Object.values(arena.bot.entities)) {
      if (e.name !== kind || !e.position || putIds.A.has(e.id) || putIds.B.has(e.id)) continue;
      if (Math.hypot(e.position.x - x, e.position.y - y, e.position.z - z) < 2) return e.id;
    }
    await sleep(100);
  }
  return null;
}

/** A grown animal put on the ground near (x, z), tagged; false when no dry ground was found within 4. */
async function put(kind: string, x: number, z: number, tag: "way14iA" | "way14iB"): Promise<boolean> {
  for (let dx = 0; dx <= 4; dx += 2) {
    for (const [ox, oz] of [[dx, 0], [0, dx], [-dx, 0], [0, -dx]]) {
      const y = groundAt(Math.round(x + ox), Math.round(z + oz));
      if (y === null) continue;
      const out = await summonArmed(ow, `summon minecraft:${kind} ${Math.round(x + ox) + 0.5} ${y} ${Math.round(z + oz) + 0.5} {Tags:["way14i","${tag}"],PersistenceRequired:1b}`);
      if (/Summoned/.test(out)) {
        const area = `${Math.round(x + ox - 16)} ${Math.round(z + oz - 16)} ${Math.round(x + ox + 16)} ${Math.round(z + oz + 16)}`;
        forced.push(area);
        await ow(`forceload add ${area}`);
        const id = await idOfPut(kind, Math.round(x + ox) + 0.5, y, Math.round(z + oz) + 0.5);
        if (id !== null) putIds[tag === "way14iB" ? "B" : "A"].add(id);
        return true;
      }
    }
  }
  return false;
}

async function kit(): Promise<void> {
  await arena.cmd("clear {bot}");
  await arena.cmd("effect clear {bot}");
  await arena.cmd("effect give {bot} minecraft:instant_health 1 10 true");
  await arena.cmd("effect give {bot} minecraft:saturation 1 10 true");
  for (const [item, n] of [["iron_sword", 1], ["iron_pickaxe", 1], ["stone_pickaxe", 1], ["cobblestone", 32], ["ender_eye", 14], ["water_bucket", 1], ["oak_log", LOGS]] as const) await arena.cmd(`give {bot} minecraft:${item} ${n}`);
  if (BEEF > 0) await arena.cmd(`give {bot} minecraft:cooked_beef ${BEEF}`);
  await arena.cmd("item replace entity {bot} armor.head with minecraft:iron_helmet");
  await arena.cmd("item replace entity {bot} armor.chest with minecraft:iron_chestplate");
  await arena.cmd("item replace entity {bot} armor.legs with minecraft:iron_leggings");
  await arena.cmd("item replace entity {bot} armor.feet with minecraft:iron_boots");
  await arena.cmd("item replace entity {bot} weapon.offhand with minecraft:shield");
  await eventually(() => inventoryCount(arena.bot, "cooked_beef") === BEEF && inventoryCount(arena.bot, "ender_eye") === 14, "the kit", 10000);
}

/** line: wayFoodKnobs.gather off (13y); fix: on. */
type Arm = "line" | "fix";

interface Rep {
  arm: Arm;
  start: string;
  killed: number;
  aKilled: number;
  bKilled: number;
  meals: number;
  raw: number;
  /** When the second line was got (the search's lines, a throw a reflex cut included), and the stage at the end. */
  secondThrowS: number | null;
  locatedS: number | null;
  stage: string;
  gatherS: number;
  gatherings: number;
  hunts: number;
  throws: number;
  fromStart: number;
  /** Blocks nearer the stronghold's start at the end than at the start. */
  gained: number;
  deaths: number;
  seconds: number;
}

async function oneArm(arm: Arm, start: { x: number; z: number }): Promise<Rep> {
  const bot = arena.bot;
  wayFoodKnobs.hunt = true;
  wayFoodKnobs.gather = arm !== "line";
  forgetStronghold(bot);
  forgetWayGathering(bot);
  lookedOver(bot, true);
  await ow("kill @e[tag=way14i]");
  await onSurface(start.x, start.z);
  await ow(`time set ${TIME}`);
  await ow("weather clear");
  for (const t of PREY_TYPES) await ow(`execute at ${bot.username} run kill @e[type=minecraft:${t},distance=..96]`);
  await ow(`execute at ${bot.username} run kill @e[type=minecraft:item,distance=..32]`);
  await kit();
  const at = bot.entity.position.clone();
  putIds.A.clear();
  putIds.B.clear();
  seenDead.clear();
  let killed = 0;
  const killedKinds: Record<string, number> = {};
  const onDead = (e: { id: number; name?: string; position?: Vec3 }): void => {
    if (putIds.A.has(e.id) || putIds.B.has(e.id)) seenDead.add(e.id);
    if (e.name && PREY_TYPES.includes(e.name) && e.position && bot.entity && e.position.distanceTo(bot.entity.position) <= 8) {
      killed++;
      killedKinds[e.name] = (killedKinds[e.name] ?? 0) + 1;
    }
  };
  bot.on("entityDead", onDead as never);
  let aPut = 0;
  for (const [kind, angle, d] of [["cow", 0.3, 9], ["cow", 1.9, 12], ["cow", 3.6, 15], ["pig", 4.6, 10], ["pig", 5.6, 13]] as const) {
    if (await put(kind, at.x + Math.cos(angle) * d, at.z + Math.sin(angle) * d, "way14iA")) aPut++;
  }
  await sleep(2000);
  const t0 = Date.now();
  let bPut = 0;
  let hunts = 0;
  let gatherings = 0;
  let gatherMs = 0;
  let gatherFrom = 0;
  let secondAt: number | null = null;
  let locatedAt: number | null = null;
  const steps: string[] = [];
  let bPending: { x: number; z: number } | null = null;
  const onStep = (line: string): void => {
    steps.push(`${Math.round((Date.now() - t0) / 1000)}s ${line}`);
    if (/^on the way, the End's food/.test(line)) hunts++;
    if (/^no food left on the way/.test(line)) {
      gatherings++;
      gatherFrom = Date.now();
    }
    if (/^the gathering on the way/.test(line) && gatherFrom > 0) {
      gatherMs += Date.now() - gatherFrom;
      gatherFrom = 0;
    }
    const m = /^to \((-?\d+), (-?\d+)\) for the second throw/.exec(line);
    if (m && !bPending && bPut === 0) bPending = { x: Number(m[1]), z: Number(m[2]) };
  };
  bot.on("stronghold_search" as never, onStep as never);
  const onGather = (data: Record<string, unknown>): void => {
    if (data.start || data.end || data.left || data.avoid || data.stone || data.fuel || data.coal) console.log(`14I   gather_food ${Math.round((Date.now() - t0) / 1000)}s ${JSON.stringify(data).slice(0, 300)}`);
    // Its legs, where they went.
    else if (data.leg) console.log(`14I   gather_food ${Math.round((Date.now() - t0) / 1000)}s leg ${String(data.leg)}${typeof data.moved === "number" ? ` ${data.moved}` : ""}${data.failed ? ` failed: ${String(data.failed).slice(0, 60)}` : ""}${data.stopped ? ` stopped: ${String(data.stopped).slice(0, 60)}` : ""} at (${Math.round(bot.entity.position.x)}, ${Math.round(bot.entity.position.z)})`);
  };
  bot.on("gather_food" as never, onGather as never);
  const placer = setInterval(() => {
    if (!bPending) return;
    const to = bPending;
    bPending = null;
    const p = bot.entity.position;
    const dx = to.x - p.x;
    const dz = to.z - p.z;
    const len = Math.hypot(dx, dz) || 1;
    const mid = { x: p.x + dx * 0.5 - (dz / len) * 8, z: p.z + dz * 0.5 + (dx / len) * 8 };
    void (async () => {
      for (const off of [0, 3]) if (await put("cow", mid.x + off, mid.z - off, "way14iB")) bPut++;
      console.log(`14I   group B: ${bPut} cows put at (${Math.round(mid.x)}, ${Math.round(mid.z)}), the spot (${to.x}, ${to.z})`);
    })();
  }, 250);
  // The second line and the corner as the search's memory has them (a throw a reflex cut says nothing in the steps but
  // keeps its line: the fed rep's "throw 4 (the second, ...)" after two cut ones).
  const watch = setInterval(() => {
    const t = strongholdTimes(bot);
    if (secondAt === null && (t?.lines ?? 0) >= 2) secondAt = Date.now();
    if (locatedAt === null && t?.located) locatedAt = Date.now();
  }, 500);
  let deaths = 0;
  let stage = "-";
  const stops: string[] = [];
  try {
    while (Date.now() - t0 < SECONDS * 1000 - 20_000) {
      const left = Math.max(30, Math.min(540, Math.round(SECONDS - (Date.now() - t0) / 1000)));
      const r = await arena.body.runProgram(`return await mc.findStronghold({ maxSeconds: ${left} });`, { timeoutMs: (left + 60) * 1000 });
      const v = r.value as { stage?: string; stoppedBecause?: string } | undefined;
      // A gathering cut with the program (a reflex) ends its part here.
      if (gatherFrom > 0) {
        gatherMs += Date.now() - gatherFrom;
        gatherFrom = 0;
      }
      if (v?.stage) stage = v.stage;
      stops.push(`${Math.round((Date.now() - t0) / 1000)}s ${r.status}${v?.stage ? ` ${v.stage}` : ""}${v?.stoppedBecause ? `: ${v.stoppedBecause.slice(0, 80)}` : r.error ? `: ${String(r.error.message).slice(0, 80)}` : ""}`);
      if (r.death) {
        deaths++;
        break;
      }
      if (r.status === "ok" && v?.stoppedBecause && v.stoppedBecause !== "time") break;
      await sleep(1000);
    }
  } finally {
    clearInterval(placer);
    clearInterval(watch);
    bot.removeListener("stronghold_search" as never, onStep as never);
    bot.removeListener("gather_food" as never, onGather as never);
  }
  const seconds = Math.round((Date.now() - t0) / 1000);
  if (gatherFrom > 0) gatherMs += Date.now() - gatherFrom;
  await sleep(1500);
  bot.removeListener("entityDead", onDead as never);
  const inv = countInventory(bot.inventory.slots);
  const rep: Rep = {
    arm,
    start: `${start.x},${start.z}`,
    killed,
    aKilled: [...putIds.A].filter((id) => seenDead.has(id)).length,
    bKilled: [...putIds.B].filter((id) => seenDead.has(id)).length,
    meals: r1(countMeals(inv)),
    raw: rawCarried(inv, { ores: false }).reduce((n, r) => n + r.count, 0),
    secondThrowS: secondAt !== null ? Math.round((secondAt - t0) / 1000) : null,
    locatedS: locatedAt !== null ? Math.round((locatedAt - t0) / 1000) : null,
    stage,
    gatherS: Math.round(gatherMs / 1000),
    gatherings,
    hunts,
    throws: strongholdTimes(bot)?.throws ?? 0,
    fromStart: Math.round(Math.hypot(bot.entity.position.x - at.x, bot.entity.position.z - at.z)),
    gained: Math.round(Math.hypot(at.x - STRONGHOLD.x, at.z - STRONGHOLD.z) - Math.hypot(bot.entity.position.x - STRONGHOLD.x, bot.entity.position.z - STRONGHOLD.z)),
    deaths,
    seconds
  };
  console.log(`14I ${arm} at (${rep.start}): killed ${killed} (${Object.entries(killedKinds).map(([k, n]) => `${n} ${k}`).join(", ") || "none"}; A ${rep.aKilled}/${aPut}, B ${rep.bKilled}/${bPut}), meals ${rep.meals}, raw ${rep.raw}, second line ${rep.secondThrowS ?? "-"} s, located ${rep.locatedS ?? "-"} s, stage ${stage}, gathering ${rep.gatherS} s in ${gatherings} (open at the end: ${wayGatheringOpen(bot)}), hunts ${hunts}, throws ${rep.throws}, ${rep.fromStart} blocks from the start, ${rep.gained} nearer the stronghold, deaths ${deaths}, ${seconds} s; ${stops.join(" | ")}`);
  for (const s of steps.slice(0, 40)) console.log(`14I   ${s}`);
  await ow("kill @e[tag=way14i]");
  await letGoForced();
  return rep;
}

describe("14i: no food at all on z13d-s4's walk to the stronghold: the End's 24 gathered on the way", { timeout: 4 * 60 * 60 * 1000 }, () => {
  test(`line against fix, ${REPS} reps each, ${BEEF} cooked beef carried`, async () => {
    const reps: Rep[] = [];
    for (let rep = 0; rep < REPS; rep++) {
      const start = STARTS[rep % STARTS.length];
      for (const arm of ARMS) reps.push(await oneArm(arm, start));
    }
    const of = (arm: string): Rep[] => reps.filter((r) => r.arm === arm);
    const sum = (arm: string, f: (r: Rep) => number): number => of(arm).reduce((n, r) => n + f(r), 0);
    console.log(`14I total: line ${sum("line", (r) => r.killed)} killed, meals ${sum("line", (r) => r.meals)}, raw ${sum("line", (r) => r.raw)}; fix ${sum("fix", (r) => r.killed)} killed, meals ${sum("fix", (r) => r.meals)}, raw ${sum("fix", (r) => r.raw)}, gathering ${sum("fix", (r) => r.gatherS)} s`);
    for (const r of of("line")) assert.equal(r.gatherings, 0, "the line gathers never");
    if (BEEF > 0) for (const r of of("fix")) assert.equal(r.gatherings, 0, "with food carried the fix is 13y's");
    // With no food the fix gathers in every rep; what it gets is the world's (the first A/B: the line's in-sight hunt took
    // 25 raw on 224.2's plains, the fix's gathering 9 meals and 16 raw), so the food is measured, not asserted.
    if (BEEF === 0) for (const r of reps.filter((x) => x.arm !== "line")) assert.ok(r.gatherings > 0, `with no food the ${r.arm} gathers`);
  });
});
