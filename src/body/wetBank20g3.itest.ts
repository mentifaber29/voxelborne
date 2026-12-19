// Round 20g3 (docs/phases/20g3.md) on the server: mc.gatherFood's stone and coal for a furnace at a bank. 20g2 made the fetch
// skip every stone and coal ore block water touches (seaFood20g2.itest.ts: the dives at z13d-s4's beach), also a river's or a
// lake's bank stone a player takes from dry land without diving (20g2's open point 2). The owner's word of 2026-12-05
// (20g2's question 2): avoid it only where he would have to swim for it; a block mined from a dry stand (in reach and in
// sight from the eyes, the stand on land) is fine, one that needs a swim or a stand in the water stays skipped. The arms
// (BANK20G3_ARMS, default "line,fix"): gatherFood.ts wetBankKnobs.on false (the line: 20g2's skip of every cell water touches)
// or true (the fix: a dry stand that has it in reach and in sight and its drop taken from land, the walk there with no step
// into the water); 20g2's waterFirstKnobs.on in both.
// The place: the sky arena (testing/arena.ts) with its roof taken off and its stone floor made dirt, a bank of dirt and grass
// (x -12..0 of the arena's centre, its top at y +2, the stands at +3) beside a pool 3 deep (x +1..+12, water at y 0..+2) over
// a dirt floor; no stone, no coal ore, no tree anywhere else (none dry within 32). The cases (BANK20G3, default all three):
//   bank   the bank's edge (x 0) at the water's top (y +2): stone for z -9..+2 (12, the water beside each), coal ore for z +4,
//          +5; under the first five (y +1) stone too, whose drops the falling water that fills their cells once the upper
//          ones are dug holds on the bottom (a dive); the line skips them all (gets none), the fix mines the upper ones and
//          the coal from the bank and leaves the lower ones;
//   floor  stone (15) and 2 coal ore on the pool's floor (y -1) 4 to 6 out, 3 under the water: out of reach from the bank,
//          only a dive takes them; skipped in both arms;
//   isle   an isle of stone (2 by 3, y 0 to +2, a coal ore on its top) 7 and 8 out, the water 6 wide between: dry stands on
//          the isle, none on the bank, only a swim gets there; skipped in both arms (the fix's walk with no step into the
//          water finds no way).
// The bot on the bank 4 west of its edge; an iron pickaxe, a crafting table, 15 cooked beef and 3 raw, no furnace, no cobblestone,
// no fuel; day, mobs off, the vanilla profile, the reflexes on; `mc.gatherFood({ meals: <the 18 cooked>, maxSeconds })`, one
// program a rep (Body.runProgram). Measured (one BANK20G3 line a rep): how it ended, the seconds, the gathering's own lines
// (stone, coal, fuel, water) with their seconds, the cobblestone and coal carried, a furnace placed, the beef cooked, the lowest
// feet (the bank's stands at +3; the pool's swimmer at +2.x), the samples with water at the feet or the head (a swim), deaths.
// Asserted: fix bank: 8 cobblestone or more got (or a furnace placed), none of the lower stones mined, the feet never in the
// water and never lower than the bank; line bank: none got; floor and isle, both arms: nothing got, and no water at the
// feet or the head before the stone fetch's line (the fetch swims for none). No mob is summoned.
// Needs a running server (MC_SERVER, under lockrun):
//   npx tsx tools/coordinator/lockrun.ts 1 "20g3 bank" --limit 60 -- npx tsx --test --test-concurrency=1 --test-force-exit src/body/wetBank20g3.itest.ts
import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { Vec3 } from "vec3";
import { countMeals } from "../core/meals";
import { countInventory } from "../core/worldState";
import { holdsWater } from "./breathing";
import { rawCarried } from "./cook";
import { lookedOver, waterFirstKnobs, wetBankKnobs } from "./gatherFood";
import { stopNavigation } from "./nav";
import { OPEN, VANILLA, setPerception } from "./perception";
import { placedBlocks } from "./placed";
import { setReacting } from "./reacting";
import { openArena, type Arena } from "./testing/arena";
import { eventually, sleep } from "./testing/helpers";

const CASES = (process.env.BANK20G3 ?? "bank,floor,isle").split(",").map((s) => s.trim()).filter(Boolean);
const ARMS = (process.env.BANK20G3_ARMS ?? "line,fix").split(",").map((s) => s.trim()).filter(Boolean);
const REPS = Number(process.env.BANK20G3_REPS ?? 3);
/** The call's time: the bank's fix cooks its 3 beef (30 s) after the fetches; floor and isle end their fetch in seconds. */
const SECONDS: Record<string, number> = { bank: Number(process.env.BANK20G3_SECONDS ?? 120), floor: Number(process.env.BANK20G3_SECONDS ?? 60), isle: Number(process.env.BANK20G3_SECONDS ?? 60) };

let arena: Arena;
let deaths = 0;
const say = (data: Record<string, unknown>): void => console.log(`BANK20G3 ${JSON.stringify(data)}`);
const r1 = (n: number): number => Math.round(n * 10) / 10;
const ow = (c: string): Promise<string> => arena.cmd(`execute in minecraft:overworld run ${c}`);

/** Relative to the arena's centre: its floor at -1, the bank's top at +2. */
function abs(dx: number, dy: number, dz: number): { x: number; y: number; z: number } {
  return { x: arena.origin.x + dx, y: arena.origin.y + dy, z: arena.origin.z + dz };
}
async function fill(a: [number, number, number], b: [number, number, number], block: string): Promise<void> {
  const p = abs(...a);
  const q = abs(...b);
  let reply = "";
  for (let attempt = 0; attempt < 40; attempt++) {
    reply = await ow(`fill ${p.x} ${p.y} ${p.z} ${q.x} ${q.y} ${q.z} minecraft:${block}`);
    if (/^Successfully filled|^No blocks were filled/.test(reply)) return;
    await sleep(100);
  }
  throw new Error(`fill of ${block} answered "${reply}"`);
}

const BANK_TOP = 2;
const START = { dx: -3.5, dy: BANK_TOP + 1, dz: 0.5 };

before(async () => {
  arena = await openArena("Bank20g3Bot");
  arena.bot.on("death", () => {
    deaths += 1;
  });
  await arena.cmd("difficulty easy");
  await arena.cmd("gamerule spawn_mobs false");
  setPerception(arena.bot, VANILLA);
});

after(async () => {
  waterFirstKnobs.on = true;
  wetBankKnobs.on = true;
  arena?.body.reflexes.stop();
  if (arena) setPerception(arena.bot, OPEN);
  await arena?.cmd("gamerule spawn_mobs true").catch(() => undefined);
  await arena?.reset().catch(() => undefined);
  await arena?.close();
});

async function quiet(): Promise<void> {
  const bot = arena.bot;
  arena.body.reflexes.stop();
  await arena.body.reflexes.settled();
  setReacting(bot, null);
  stopNavigation(bot);
  bot.clearControlStates();
  if (bot.health <= 0 || !bot.entity) await eventually(() => bot.health > 0 && !!bot.entity, "respawned", 20000).catch(() => undefined);
}

/** The place for a case, on the arena rebuilt: no roof, a dirt floor, the bank and the pool, the case's stone. */
async function lay(name: string): Promise<void> {
  const bot = arena.bot;
  await arena.reset();
  // Out of the way of the bank's fill (the reset leaves the bot at the centre, in the bank's cells), held up meanwhile.
  const up = abs(-6, 6, 0.5);
  await arena.cmd("effect give {bot} minecraft:slow_falling 30 0 true");
  await ow(`tp {bot} ${up.x + 0.5} ${up.y} ${up.z} -90 0`);
  // The roof off (an open sky over the bank, as outdoors), the stone floor dirt.
  await fill([-13, 9, -13], [13, 9, 13], "air");
  await fill([-12, -1, -12], [12, -1, 12], "dirt");
  await fill([-12, 0, -12], [0, BANK_TOP - 1, 12], "dirt");
  await fill([-12, BANK_TOP, -12], [0, BANK_TOP, 12], "grass_block");
  await fill([1, 0, -12], [12, BANK_TOP, 12], "water");
  if (name === "bank") {
    await fill([0, BANK_TOP, -9], [0, BANK_TOP, 2], "stone");
    await fill([0, BANK_TOP - 1, -9], [0, BANK_TOP - 1, -5], "stone");
    await fill([0, BANK_TOP, 4], [0, BANK_TOP, 5], "coal_ore");
  } else if (name === "floor") {
    await fill([4, -1, -2], [6, -1, 2], "stone");
    await fill([5, -1, 4], [5, -1, 4], "coal_ore");
    await fill([5, -1, -4], [5, -1, -4], "coal_ore");
  } else if (name === "isle") {
    await fill([7, 0, -1], [8, BANK_TOP, 1], "stone");
    await fill([7, BANK_TOP, 0], [7, BANK_TOP, 0], "coal_ore");
  }
  await ow(`kill @e[type=minecraft:item,x=${abs(-13, -2, -13).x},y=${abs(-13, -2, -13).y},z=${abs(-13, -2, -13).z},dx=26,dy=14,dz=26]`);
  const probe = name === "bank" ? abs(0, BANK_TOP, -1) : name === "floor" ? abs(4, -1, 0) : abs(8, BANK_TOP, 1);
  await eventually(() => bot.blockAt(new Vec3(probe.x, probe.y, probe.z))?.name === "stone" && bot.blockAt(new Vec3(abs(6, 1, 0).x, abs(6, 1, 0).y, abs(6, 1, 0).z))?.name === "water", "the place at the client", 10000);
  placedBlocks(bot).length = 0;
  lookedOver(bot, true);
}

function carried(): Record<string, number> {
  return countInventory(arena.bot.inventory.slots);
}

async function kitUp(): Promise<void> {
  const bot = arena.bot;
  await arena.cmd("clear {bot}");
  for (const [item, n] of [["iron_pickaxe", 1], ["crafting_table", 1], ["cooked_beef", 15], ["beef", 3]] as Array<[string, number]>) await arena.cmd(`give {bot} minecraft:${item} ${n}`);
  await eventually(() => (carried().beef ?? 0) === 3 && (carried().cooked_beef ?? 0) === 15 && (carried().iron_pickaxe ?? 0) === 1, "the kit", 8000);
  await arena.cmd("effect clear {bot}");
  await arena.cmd("effect give {bot} minecraft:instant_health 1 10 true");
  await arena.cmd("effect give {bot} minecraft:saturation 1 10 true");
  await eventually(() => bot.health >= 19.9 && bot.food >= 20, "full health and food", 8000).catch(() => undefined);
}

async function placeAt(): Promise<void> {
  const bot = arena.bot;
  const at = abs(START.dx, START.dy, START.dz);
  for (let attempt = 0; ; attempt++) {
    await ow(`tp {bot} ${at.x.toFixed(2)} ${at.y.toFixed(2)} ${at.z.toFixed(2)} -90 20`);
    const there = await eventually(() => Math.abs(bot.entity.position.x - at.x) < 0.5 && Math.abs(bot.entity.position.z - at.z) < 0.5 && bot.entity.onGround, "at the start", 5000).then(() => true, () => false);
    if (there) return;
    if (attempt >= 3) throw new Error(`not at the start: at ${bot.entity.position}`);
    await sleep(500);
  }
}

/** The case's blocks still in place (the client's view): stone and coal ore anywhere in the arena; the bank's lower stones. */
function left(): { stone: number; coal: number; lower: number } {
  const bot = arena.bot;
  const ids = (n: string): number[] => [bot.registry.blocksByName[n].id];
  const cells = (n: string): Vec3[] => bot.findBlocks({ matching: ids(n), maxDistance: 32, count: 64 }).filter((p) => Math.abs(p.x - arena.origin.x) <= 12 && Math.abs(p.z - arena.origin.z) <= 12);
  const stone = cells("stone");
  return { stone: stone.length, coal: cells("coal_ore").length, lower: stone.filter((p) => p.y === arena.origin.y + BANK_TOP - 1 && p.x === arena.origin.x).length };
}

for (const name of CASES) {
  for (const arm of ARMS) {
    test(`20g3 ${name}: mc.gatherFood's stone and coal at a bank, ${arm} (${REPS} reps)`, { timeout: REPS * ((SECONDS[name] ?? 90) + 180) * 1000 }, async () => {
      const bot = arena.bot;
      waterFirstKnobs.on = true;
      wetBankKnobs.on = arm === "fix";
      for (let rep = 1; rep <= REPS; rep++) {
        await quiet();
        await lay(name);
        await kitUp();
        await arena.cmd("time set 1000");
        await placeAt();
        await sleep(500);
        const before = left();
        const inv0 = carried();
        const target = Math.round(countMeals({ ...inv0, beef: 0, cooked_beef: (inv0.cooked_beef ?? 0) + (inv0.beef ?? 0) }));
        arena.body.reflexes.start();
        const deathsBefore = deaths;
        const t0 = Date.now();
        const s = (): number => r1((Date.now() - t0) / 1000);
        const lines: Array<{ s: number; [k: string]: unknown }> = [];
        const onNote = (data: Record<string, unknown>): void => {
          const key = Object.keys(data)[0];
          if (["water", "stone", "fuel", "coal", "end"].includes(key)) {
            const body = key === "end" ? { end: { stoppedBecause: (data.end as { stoppedBecause?: string }).stoppedBecause } } : JSON.parse(JSON.stringify(data, (k, v) => (k === "why" && typeof v === "string" ? v.slice(0, 400) : v)));
            lines.push({ s: s(), ...body });
          }
        };
        bot.on("gather_food" as never, onNote as never);
        // BANK20G3_DEBUG=1: each plan of the pathfinder (its goal's end, the blocks it places or breaks) with its second.
        const plans: string[] = [];
        const onPath = (res: { status: string; path: Array<{ x: number; y: number; z: number; toPlace?: unknown[]; toBreak?: unknown[] }> }): void => {
          const end = res.path[res.path.length - 1];
          const places = res.path.reduce((n, q) => n + (q.toPlace?.length ?? 0), 0);
          const breaks = res.path.reduce((n, q) => n + (q.toBreak?.length ?? 0), 0);
          const from = bot.entity.position;
          const goal = (bot as unknown as { pathfinder: { goal: { constructor: { name: string }; x?: number; y?: number; z?: number; goals?: unknown[] } | null } }).pathfinder.goal;
          const goalWords = goal ? `${goal.constructor.name}${goal.goals ? `(${goal.goals.length})` : goal.x !== undefined ? `(${goal.x - arena.origin.x},${(goal.y ?? 0) - arena.origin.y},${(goal.z ?? 0) - arena.origin.z})` : ""}` : "-";
          plans.push(`${goalWords} ` + `${s()}:${res.status}:${r1(from.x - arena.origin.x)},${r1(from.y - arena.origin.y)},${r1(from.z - arena.origin.z)}->${end ? `${end.x - arena.origin.x},${end.y - arena.origin.y},${end.z - arena.origin.z}` : "-"}${places ? ` place ${places}` : ""}${breaks ? ` break ${breaks}` : ""}`);
        };
        if (process.env.BANK20G3_DEBUG === "1") bot.on("path_update" as never, onPath as never);
        let minY = bot.entity.position.y;
        let minAir = 20;
        const wetAt: number[] = [];
        // The last positions before the first sample in the water (relative to the centre), said with the rep.
        const trail: string[] = [];
        let wetTrail: string[] | null = null;
        const sampler = setInterval(() => {
          if (!bot.entity) return;
          const p = bot.entity.position;
          minY = Math.min(minY, p.y);
          minAir = Math.min(minAir, bot.oxygenLevel ?? 20);
          trail.push(`${s()}:${r1(p.x - arena.origin.x)},${r1(p.y - arena.origin.y)},${r1(p.z - arena.origin.z)}`);
          if (trail.length > 8) trail.shift();
          const feet = p.floored();
          if (holdsWater(bot.blockAt(feet)) || holdsWater(bot.blockAt(feet.offset(0, 1, 0)))) {
            wetAt.push(s());
            wetTrail ??= [...trail];
          }
        }, 250);
        let r;
        try {
          r = await arena.body.runProgram(`return await mc.gatherFood({ meals: ${target}, maxSeconds: ${SECONDS[name] ?? 90} });`, { timeoutMs: ((SECONDS[name] ?? 90) + 60) * 1000 });
        } finally {
          clearInterval(sampler);
          bot.removeListener("gather_food" as never, onNote as never);
          bot.removeListener("path_update" as never, onPath as never);
        }
        const inv = carried();
        const reflexes = r.events.filter((e) => e.type === "reflex").map((e) => (e as { name: string }).name);
        const value = r.value as { stoppedBecause?: string; cooked?: number; meals?: number } | undefined;
        const furnaces = bot.findBlocks({ matching: [bot.registry.blocksByName.furnace.id], maxDistance: 32, count: 4 }).length;
        const after = left();
        const stoneLine = lines.find((l) => "stone" in l) as { s: number; stone: { got?: number } } | undefined;
        // The fetches' own counts, all their lines (a fetch short of its need comes again).
        const gotOf = (k: "stone" | "coal"): number => lines.filter((l) => k in l).reduce((n, l) => n + ((l as unknown as Record<string, { got?: number }>)[k].got ?? 0), 0);
        const stoneGot = gotOf("stone");
        const coalGot = gotOf("coal");
        say({
          case: name,
          arm,
          rep,
          status: r.status,
          ...(r.error ? { error: String(r.error.message ?? r.error).slice(0, 200) } : {}),
          seconds: s(),
          reflexes: [...new Set(reflexes)],
          minY: r1(minY - arena.origin.y),
          minAir,
          wet: wetAt.length,
          firstWet: wetAt[0] ?? null,
          ...(wetTrail ? { wetTrail } : {}),
          stoneGot,
          coalGot,
          cobblestone: inv.cobblestone ?? 0,
          coal: inv.coal ?? 0,
          furnaces,
          cooked: (inv.cooked_beef ?? 0) - (inv0.cooked_beef ?? 0),
          raw: rawCarried(inv).reduce((n, x) => n + x.count, 0),
          mined: { stone: before.stone - after.stone, coal: before.coal - after.coal, lower: before.lower - after.lower },
          stopped: value?.stoppedBecause ?? null,
          died: deaths > deathsBefore,
          at: { x: r1(bot.entity.position.x - arena.origin.x), y: r1(bot.entity.position.y - arena.origin.y), z: r1(bot.entity.position.z - arena.origin.z) },
          lines: lines.slice(0, 10),
          ...(plans.length ? { plans: plans.slice(0, 60) } : {})
        });
        if (arm === "fix" && name === "bank") {
          assert.ok(stoneGot >= 8 || furnaces > 0, `the bank's stone mined from the bank: ${JSON.stringify(lines)}`);
          assert.equal(before.lower - after.lower, 0, "none of the lower stones (their drops held on the bottom)");
          assert.equal(wetAt.length, 0, `never in the water: first at ${wetAt[0]} s`);
          assert.ok(minY - arena.origin.y >= BANK_TOP + 0.9, `never lower than the bank's stands: ${r1(minY - arena.origin.y)}`);
        }
        if (arm === "line" && name === "bank") assert.equal(stoneGot + coalGot, 0, `the line skips the bank's: ${JSON.stringify(lines)}`);
        if (name !== "bank") {
          assert.equal(stoneGot, 0, `none of the ${name}'s stone: ${JSON.stringify(lines)}`);
          assert.equal(coalGot, 0, `none of the ${name}'s coal: ${JSON.stringify(lines)}`);
          const fetched = stoneLine?.s ?? s();
          assert.ok(!wetAt.some((t) => t <= fetched), `no swim for the ${name}'s stone (water at the feet or the head at ${wetAt.filter((t) => t <= fetched).join(", ")} s, the fetch's line at ${fetched} s)`);
        }
        await quiet();
      }
    });
  }
}
