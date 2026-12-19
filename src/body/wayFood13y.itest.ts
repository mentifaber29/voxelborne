// 13y on z13d-s4's own walk (seed mcagent-eval, the same on every pool server): the plains at (-6330, 4930) where the run's
// mc.findStronghold walked past 4 cows and 3 pigs 10 to 15 off at 228.3 min with 5 meals, on its way to the stronghold at
// (-6096, 5856). Each arm: the run's kit there (iron armour, a shield, an iron sword and pickaxe, 14 eyes, 5 cooked beef),
// a run for the dragon (setEndRun), the vanilla profile, the reflexes on; the animals about killed, then group A (3 cows,
// 2 pigs) put 8 to 16 off the start and, once the search names the second throw's spot, group B (2 cows) 8 off the walk
// there, about half way; mc.findStronghold for WAY_13Y_SECONDS (150) in all. Line: wayFoodKnobs.hunt off (the legs walk
// past every animal); fix: on. Measured: A and B killed, the raw and cooked meat gained, the meals, throws, the blocks
// from the start, the hunt's step lines, deaths. Printed as `13Y ...` lines; asserted only that the line kills none and
// the fix more than the line.
// Parts by env: WAY_13Y_REPS (2), WAY_13Y_ARMS ("line,fix"), WAY_13Y_NIGHT=1 (the time 14,000: the run's night, full gear).
// Run with: npx tsx tools/coordinator/lockrun.ts 1 "13y way" --limit 60 -- npx tsx --test --test-concurrency=1 --test-force-exit src/body/wayFood13y.itest.ts
import assert from "node:assert/strict";
import { after, before, describe, test } from "node:test";
import { Vec3 } from "vec3";
import { countMeals } from "../core/meals";
import { countInventory } from "../core/worldState";
import { setEndRun } from "./bowLock";
import { lookedOver } from "./gatherFood";
import { inventoryCount } from "./items";
import { OPEN, VANILLA, setPerception } from "./perception";
import { forgetStronghold, strongholdTimes } from "./strongholdSearch";
import { openArena, type Arena } from "./testing/arena";
import { eventually, sleep } from "./testing/helpers";
import { wayFoodKnobs } from "./wayFood";
import { summonArmed } from "./testing/spawnHand";

const REPS = Number(process.env.WAY_13Y_REPS ?? 2);
const ARMS = (process.env.WAY_13Y_ARMS ?? "line,fix").split(",").map((s) => s.trim()) as Array<"line" | "fix">;
const NIGHT = process.env.WAY_13Y_NIGHT === "1";
const SECONDS = Number(process.env.WAY_13Y_SECONDS ?? 150);
const START = { x: -6330, z: 4930 };
const PREY_TYPES = ["cow", "pig", "sheep", "chicken", "rabbit", "mooshroom"];
const MEAT = ["beef", "porkchop", "cooked_beef", "cooked_porkchop"];

let arena: Arena;
const ow = (c: string): Promise<string> => arena.cmd(`execute in minecraft:overworld run ${c}`);
const r1 = (n: number): number => Math.round(n * 10) / 10;

before(async () => {
  arena = await openArena("Way13yBot");
  setPerception(arena.bot, VANILLA);
  setEndRun(arena.bot, true);
  arena.body.reflexes.start();
});

after(async () => {
  wayFoodKnobs.hunt = true;
  if (arena) await letGoForced();
  arena?.body.reflexes.stop();
  if (arena) {
    setEndRun(arena.bot, false);
    setPerception(arena.bot, OPEN);
  }
  await ow("kill @e[tag=way13y]").catch(() => undefined);
  await arena?.cmd("gamemode survival {bot}").catch(() => undefined);
  await arena?.reset().catch(() => undefined);
  await arena?.close();
});

/** On the ground at (x, z) (spreadplayers: the top block there, the range widened until one is dry). */
async function onSurface(x: number, z: number): Promise<void> {
  await arena.cmd("gamemode survival {bot}");
  let out = "";
  let range = 2;
  for (; range <= 16; range *= 2) {
    out = await ow(`spreadplayers ${x} ${z} 0 ${range} false {bot}`);
    if (/Spread 1 (player|entit)/.test(out)) break;
  }
  assert.match(out, /Spread 1 (player|entit)/, `no dry ground at ${x}, ${z}: ${out}`);
  await eventually(() => Math.hypot(arena.bot.entity.position.x - x, arena.bot.entity.position.z - z) < range + 2 && arena.bot.entity.onGround, `on the ground near ${x}, ${z}`, 30000);
  await sleep(3000);
  // spreadplayers takes a tree's top too (the first day rep's fix stood on one at y 70: the animals below out of sight, a pig
  // "out of reach"): onto the ground beside it then, as a run's bot walks.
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

/** The areas forced loaded round the animals put ("x1 z1 x2 z2"), let go after each arm's count. */
const forced: string[] = [];

async function letGoForced(): Promise<void> {
  for (const area of forced.splice(0)) await ow(`forceload remove ${area}`).catch(() => undefined);
}

/**
 * The animals put in this arm by group, by their ids as the bot's client knows them, and those the client saw die (its
 * entityDead): the kills counted where they happen. A count over RCON (`execute if entity`) said none left in both arms
 * of the first night rep, the line's too, whose bot never hit one: not a measure.
 */
const putIds: Record<"A" | "B", Set<number>> = { A: new Set(), B: new Set() };
const seenDead = new Set<number>();

/** The id of the animal of `kind` just put at (x, y, z), as the client sees it come, or null within 3 s. */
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
async function put(kind: string, x: number, z: number, tag: string): Promise<boolean> {
  for (let dx = 0; dx <= 4; dx += 2) {
    for (const [ox, oz] of [[dx, 0], [0, dx], [-dx, 0], [0, -dx]]) {
      const y = groundAt(Math.round(x + ox), Math.round(z + oz));
      if (y === null) continue;
      const out = await summonArmed(ow, `summon minecraft:${kind} ${Math.round(x + ox) + 0.5} ${y} ${Math.round(z + oz) + 0.5} {Tags:["way13y","${tag}"],PersistenceRequired:1b}`);
      if (/Summoned/.test(out)) {
        // Its chunk kept loaded (and its neighbours: it wanders), so the count at the end finds it wherever the bot went.
        const area = `${Math.round(x + ox - 16)} ${Math.round(z + oz - 16)} ${Math.round(x + ox + 16)} ${Math.round(z + oz + 16)}`;
        forced.push(area);
        await ow(`forceload add ${area}`);
        const id = await idOfPut(kind, Math.round(x + ox) + 0.5, y, Math.round(z + oz) + 0.5);
        if (id !== null) putIds[tag === "way13yB" ? "B" : "A"].add(id);
        return true;
      }
    }
  }
  return false;
}

/** The RCON count of a group left (printed beside the client's count, not used). */
async function rconLeft(tag: string): Promise<string> {
  return (await ow(`execute if entity @e[tag=${tag}]`)).trim();
}

function killedOf(group: "A" | "B"): number {
  return [...putIds[group]].filter((id) => seenDead.has(id)).length;
}

async function kit(): Promise<void> {
  await arena.cmd("clear {bot}");
  await arena.cmd("effect clear {bot}");
  await arena.cmd("effect give {bot} minecraft:instant_health 1 10 true");
  await arena.cmd("effect give {bot} minecraft:saturation 1 10 true");
  for (const [item, n] of [["iron_sword", 1], ["iron_pickaxe", 1], ["stone_pickaxe", 1], ["cobblestone", 32], ["cooked_beef", 5], ["ender_eye", 14], ["water_bucket", 1], ["oak_log", 4]] as const) await arena.cmd(`give {bot} minecraft:${item} ${n}`);
  await arena.cmd("item replace entity {bot} armor.head with minecraft:iron_helmet");
  await arena.cmd("item replace entity {bot} armor.chest with minecraft:iron_chestplate");
  await arena.cmd("item replace entity {bot} armor.legs with minecraft:iron_leggings");
  await arena.cmd("item replace entity {bot} armor.feet with minecraft:iron_boots");
  await arena.cmd("item replace entity {bot} weapon.offhand with minecraft:shield");
  await eventually(() => inventoryCount(arena.bot, "cooked_beef") === 5 && inventoryCount(arena.bot, "ender_eye") === 14, "the kit", 10000);
}

interface Rep {
  arm: "line" | "fix";
  aKilled: number;
  bKilled: number;
  bPut: number;
  meat: number;
  meals: number;
  throws: number;
  fromStart: number;
  hunts: number;
  deaths: number;
  stops: string[];
}

async function oneArm(arm: "line" | "fix"): Promise<Rep> {
  const bot = arena.bot;
  wayFoodKnobs.hunt = arm === "fix";
  forgetStronghold(bot);
  lookedOver(bot, true);
  await ow("kill @e[tag=way13y]");
  await onSurface(START.x, START.z);
  await ow(`time set ${NIGHT ? 14000 : 1000}`);
  await ow("weather clear");
  for (const t of PREY_TYPES) await ow(`execute at ${bot.username} run kill @e[type=minecraft:${t},distance=..96]`);
  await ow(`execute at ${bot.username} run kill @e[type=minecraft:item,distance=..32]`);
  await kit();
  const at = bot.entity.position.clone();
  putIds.A.clear();
  putIds.B.clear();
  seenDead.clear();
  const onDead = (e: { id: number }): void => {
    if (putIds.A.has(e.id) || putIds.B.has(e.id)) seenDead.add(e.id);
  };
  bot.on("entityDead", onDead);
  // Group A: 3 cows and 2 pigs 8 to 16 off the start.
  let aPut = 0;
  for (const [kind, angle, d] of [["cow", 0.3, 9], ["cow", 1.9, 12], ["cow", 3.6, 15], ["pig", 4.6, 10], ["pig", 5.6, 13]] as const) {
    if (await put(kind, at.x + Math.cos(angle) * d, at.z + Math.sin(angle) * d, "way13yA")) aPut++;
  }
  await sleep(2000);
  const meat0 = MEAT.reduce((n, m) => n + inventoryCount(bot, m), 0);
  // Group B: once the second throw's spot is named, 2 cows 8 off the walk about half way there.
  let bPut = 0;
  let hunts = 0;
  const steps: string[] = [];
  let bPending: { x: number; z: number } | null = null;
  const onStep = (line: string): void => {
    steps.push(line);
    if (/^on the way, the End's food/.test(line)) hunts++;
    const m = /^to \((-?\d+), (-?\d+)\) for the second throw/.exec(line);
    if (m && !bPending && bPut === 0) bPending = { x: Number(m[1]), z: Number(m[2]) };
  };
  bot.on("stronghold_search" as never, onStep as never);
  // gatherFood's own notes on a prey left (its why), as the trace would have them.
  const onGather = (data: Record<string, unknown>): void => {
    if (data.left || data.avoid) console.log(`13Y   gather_food ${JSON.stringify(data).slice(0, 240)}`);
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
      for (const off of [0, 3]) if (await put("cow", mid.x + off, mid.z - off, "way13yB")) bPut++;
      console.log(`13Y   group B: ${bPut} cows put at (${Math.round(mid.x)}, ${Math.round(mid.z)}), the spot (${to.x}, ${to.z})`);
    })();
  }, 250);
  const t0 = Date.now();
  let deaths = 0;
  const stops: string[] = [];
  try {
    while (Date.now() - t0 < SECONDS * 1000 - 10_000) {
      const left = Math.max(20, Math.round(SECONDS - (Date.now() - t0) / 1000));
      const r = await arena.body.runProgram(`return await mc.findStronghold({ maxSeconds: ${left} });`, { timeoutMs: (left + 30) * 1000 });
      const v = r.value as { stage?: string; stoppedBecause?: string } | undefined;
      stops.push(`${r.status}${v?.stage ? ` ${v.stage}` : ""}${v?.stoppedBecause ? `: ${v.stoppedBecause.slice(0, 80)}` : r.error ? `: ${String(r.error.message).slice(0, 80)}` : ""}`);
      if (r.death) {
        deaths++;
        break;
      }
      if (r.status === "ok" && v?.stoppedBecause && v.stoppedBecause !== "time") break;
      await sleep(1000);
    }
  } finally {
    clearInterval(placer);
    bot.removeListener("stronghold_search" as never, onStep as never);
    bot.removeListener("gather_food" as never, onGather as never);
  }
  await sleep(1500);
  bot.removeListener("entityDead", onDead);
  console.log(`13Y   ids known: A ${putIds.A.size} of ${aPut}, B ${putIds.B.size} of ${bPut}; RCON: A "${await rconLeft("way13yA")}", B "${await rconLeft("way13yB")}"`);
  const inv = countInventory(bot.inventory.slots);
  const rep: Rep = {
    arm,
    aKilled: killedOf("A"),
    bKilled: killedOf("B"),
    bPut,
    meat: MEAT.reduce((n, m) => n + (inv[m] ?? 0), 0) - meat0,
    meals: r1(countMeals(inv)),
    throws: strongholdTimes(bot)?.throws ?? 0,
    fromStart: Math.round(Math.hypot(bot.entity.position.x - at.x, bot.entity.position.z - at.z)),
    hunts,
    deaths,
    stops
  };
  console.log(`13Y ${arm}: A ${rep.aKilled}/${aPut} killed, B ${rep.bKilled}/${bPut}, meat +${rep.meat}, meals ${rep.meals}, raw ${["beef", "porkchop"].reduce((n, m) => n + (inv[m] ?? 0), 0)}, throws ${rep.throws}, ${rep.fromStart} blocks from the start, hunts ${hunts}, deaths ${deaths}; ${stops.join(" | ")}`);
  for (const s of steps.filter((l) => /End's food|second throw|throw \d/.test(l)).slice(0, 14)) console.log(`13Y   ${s}`);
  await ow("kill @e[tag=way13y]");
  await letGoForced();
  return rep;
}

describe("13y: the End's food on z13d-s4's walk to the stronghold", { timeout: 2 * 60 * 60 * 1000 }, () => {
  test(`line against fix, ${REPS} reps each, ${NIGHT ? "by night in full gear" : "by day"}`, async () => {
    const reps: Rep[] = [];
    for (let rep = 0; rep < REPS; rep++) {
      for (const arm of ARMS) reps.push(await oneArm(arm));
    }
    const sum = (arm: string, f: (r: Rep) => number): number => reps.filter((r) => r.arm === arm).reduce((n, r) => n + f(r), 0);
    const killed = (r: Rep): number => r.aKilled + r.bKilled;
    console.log(`13Y total: line ${sum("line", killed)} killed, meat +${sum("line", (r) => r.meat)}; fix ${sum("fix", killed)} killed, meat +${sum("fix", (r) => r.meat)}`);
    if (ARMS.includes("line")) assert.equal(sum("line", killed), 0, "the line takes no animal on the walk");
    if (ARMS.includes("fix") && ARMS.includes("line")) assert.ok(sum("fix", killed) > sum("line", killed), "the fix takes the prey on the walk");
  });
});
