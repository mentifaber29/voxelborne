// Server drill of round 26e2 (docs/phases/26e2.md; netherOut.ts outCookKnobs): z26f's food at 163.66 min in the Nether, the
// body's cook running. z26f (snapshot of 94a8e02d, test server 6): 15 cooked meals (13 beef, 2 mutton) and 4 raw porkchops, a
// furnace and 22 coal carried, 1,134 blocks from the visit's portal (the mark of the way back 16); the Nether food watch cut the
// pearl hunt to cook the porkchops, and the same result said "FOOD OUT: 15 meals, under the mark of 16 ... walk to the portal";
// the model's walk came 29 s later (its turn 8.9 s, then the settle limit's 20 s) and cut the cook at 2 of 4; 17 meals, the line
// gone, the walk went on for 21 minutes, and 13h's gate at the portal refused it ("the kit and food are fine").
// Here: a walled crimson nylium site in the Nether (barriers round and over it, as 14h's drills), z26f's kit (iron armour and a
// golden helmet, a shield in the off hand, a diamond sword, an iron pickaxe, and its food, furnace, coal, table, wood, 7 rods
// and no pearls), the End run (13h's gate: the pearls open), the visit's portal 1,134 blocks south. The reflexes on, then:
//  A. mc.pearlHunt({ pearls: 14, minutes: 1, back: false }) at once, as the run's call (cut by the watch's cook, or stopped by
//     the hunt's own stop for food);
//  B. 9 s after A's end (the model's turn), mc.goTo 10 blocks off, the model's walk: Body holds it for the cook 20 s at most.
// Sampled every 250 ms to RUN_MS: the FOOD OUT line (netherOut.ts outLine, the observation's), the latch (outLatched: 13h's food
// exception and 19e's fortress lock read it), the gate's refusal (netherExit.ts exitRefusalOf); and A's and B's results (their
// observation's FOOD OUT, A's stoppedBecause). The line (outCookKnobs.on false) against the fix (on), alternating, OUT26E2_REPS a
// side (3). Run: OUT26E2_REPS=3 npm run test:file -- --keep src/body/netherOut26e2.itest.ts
// Measured (docs/phases/26e2.md, test server 2, 3 reps a side): the line said FOOD OUT and held the latch (the fortress's food
// lock with it) from 0.0 s to the cook's fetch at 29.5 to 29.8 s (116 or 117 of about 297 samples), the gate open all that
// time; A stopped by the hunt's own food stop at 0.1 s, FOOD OUT in its observation. The fix: no FOOD OUT, no latch and the gate
// refused ("food fine") in every sample; A cut by the watch's cook at 0.3 to 5.1 s, as z26f's was. Before cook.ts's start record
// the first fix arm read FOOD OUT in 3 samples (0.8 s): the furnace set down, the porkchops put in, the load not set yet.
import assert from "node:assert/strict";
import { after, before, beforeEach, describe, test } from "node:test";
import { countMeals } from "../core/meals";
import { countInventory } from "../core/worldState";
import { fortressFoodKnobs } from "./bastion";
import { setEndRun } from "./bowLock";
import { forgetCooking } from "./cook";
import { exitRefusalOf } from "./netherExit";
import { forgetNetherFood, netherFoodKnobs } from "./netherFoodWatch";
import { forgetOutLatch, netherOutKnobs, outCookKnobs, outLatched, outLine } from "./netherOut";
import { openArena, type Arena } from "./testing/arena";
import { fillIn, inDim, useArena } from "./testing/falls";
import { eventually, sleep } from "./testing/helpers";
import { noteNetherArrival } from "./warpedForest";

let arena: Arena;

/** The site: a crimson nylium floor 2·HALF+1 across at TOP-1, air to TOP+8, barriers round and over it (14h's, elsewhere). */
const SITE = { x: 1760, z: 1760, top: 40, half: 16 };
/** z26f's portal from where it stood at 163.66: 241 west and 1,108 south, 1,134 blocks (the mark 16). */
const PORTAL = { x: SITE.x - 241, y: 43, z: SITE.z + 1108 };
/** How long each rep is sampled from A's start. */
const RUN_MS = Math.max(40_000, Number(process.env.OUT26E2_RUN_MS ?? 75_000));

/** z26f's items at 163.66 that bear on the food, the cook, the gate and the kit (its armour worn and the shield in the off hand besides). */
const Z26F_ITEMS: Array<[string, number]> = [
  ["cooked_beef", 13], ["cooked_mutton", 2], ["porkchop", 4], ["coal", 22], ["furnace", 1], ["crafting_table", 1], ["spruce_planks", 9], ["oak_log", 4],
  ["blaze_rod", 7], ["iron_ingot", 4], ["shield", 2], ["diamond_sword", 1], ["iron_pickaxe", 1], ["stone_sword", 1], ["netherrack", 64], ["cobbled_deepslate", 1],
  ["flint_and_steel", 1], ["water_bucket", 1], ["spruce_boat", 1], ["bow", 1], ["arrow", 12]
];

async function buildSite(): Promise<void> {
  const { x, z, top, half } = SITE;
  await inDim("the_nether", `forceload add ${x - half - 1} ${z - half - 1} ${x + half + 1} ${z + half + 1}`);
  await fillIn("the_nether", { x: x - half - 1, y: top - 2, z: z - half - 1 }, { x: x + half + 1, y: top + 9, z: z + half + 1 }, "minecraft:barrier");
  await fillIn("the_nether", { x: x - half, y: top, z: z - half }, { x: x + half, y: top + 8, z: z + half }, "minecraft:air");
  await fillIn("the_nether", { x: x - half, y: top - 1, z: z - half }, { x: x + half, y: top - 1, z: z + half }, "minecraft:crimson_nylium");
}

const inSite = (): string => `x=${SITE.x - SITE.half - 1},y=${SITE.top - 2},z=${SITE.z - SITE.half - 1},dx=${2 * SITE.half + 2},dy=12,dz=${2 * SITE.half + 2}`;

async function toSite(): Promise<void> {
  const bot = arena.bot;
  await inDim("the_nether", `tp ${bot.username} ${SITE.x + 0.5} ${SITE.top} ${SITE.z + 0.5} 180 0`);
  await eventually(() => String(bot.game.dimension).includes("nether") && Math.abs(bot.entity.position.x - (SITE.x + 0.5)) < 0.6 && bot.entity.onGround, "at the Nether site", 20000);
}

async function z26fKit(): Promise<void> {
  for (const [slot, item] of [["head", "golden_helmet"], ["chest", "iron_chestplate"], ["legs", "iron_leggings"], ["feet", "iron_boots"]]) {
    await arena.cmd(`item replace entity {bot} armor.${slot} with minecraft:${item}`);
  }
  await arena.cmd("item replace entity {bot} weapon.offhand with minecraft:shield");
  for (const [item, n] of Z26F_ITEMS) await arena.cmd(`give {bot} minecraft:${item} ${n}`);
  await eventually(() => Z26F_ITEMS.every(([item, n]) => (inv()[item] ?? 0) >= n), "z26f's kit", 10000);
}

const inv = (): Record<string, number> => countInventory(arena.bot.inventory.slots);
const meals = (): number => Math.round(countMeals(inv()) * 10) / 10;

before(async () => {
  arena = await openArena("NetherOut26e2");
  useArena(arena);
  await buildSite();
});

after(async () => {
  outCookKnobs.on = true;
  setEndRun(arena?.bot, false);
  arena?.body.reflexes.stop();
  await inDim("the_nether", `kill @e[type=!minecraft:player,${inSite()}]`).catch(() => undefined);
  await inDim("the_nether", `forceload remove ${SITE.x - SITE.half - 1} ${SITE.z - SITE.half - 1} ${SITE.x + SITE.half + 1} ${SITE.z + SITE.half + 1}`).catch(() => undefined);
  await arena?.reset().catch(() => undefined);
  await arena?.close();
});

beforeEach(async () => {
  outCookKnobs.on = true;
  netherOutKnobs.mark = "way";
  netherFoodKnobs.watch = "on";
  netherFoodKnobs.retry = "guarded";
  arena.body.reflexes.stop();
  await arena.body.reflexes.settled();
  await arena.reset();
  await buildSite();
  await inDim("the_nether", `kill @e[type=!minecraft:player,${inSite()}]`);
  await sleep(300);
  await inDim("the_nether", `kill @e[type=!minecraft:player,${inSite()}]`);
  await toSite();
  forgetNetherFood(arena.bot);
  forgetCooking(arena.bot);
  forgetOutLatch(arena.bot);
  await sleep(500);
});

/** One sample: the FOOD OUT line shown, the latch, the gate's refusal, the meals and the raw carried. */
interface Sample {
  t: number;
  line: string;
  latched: number | null;
  refused: boolean;
  meals: number;
  raw: number;
}

/** The changes of one field over the samples, as "0.0 s on, 23.5 s off". */
function changes(samples: readonly Sample[], key: (s: Sample) => string): string {
  const out: string[] = [];
  let was: string | null = null;
  for (const s of samples) {
    const now = key(s);
    if (now !== was) out.push(`${(s.t / 1000).toFixed(1)} s ${now}`);
    was = now;
  }
  return out.join(", ");
}

describe("26e2: z26f's food at 163.66 in the Nether, the body's cook running: what FOOD OUT, the latch and the gate say over time", () => {
  const reps = Math.max(1, Number(process.env.OUT26E2_REPS ?? 3));
  for (let rep = 1; rep <= reps; rep++) {
    for (const arm of rep % 2 === 1 ? (["line", "fix"] as const) : (["fix", "line"] as const)) {
      test(`${arm} (outCookKnobs.on ${arm === "fix"}), rep ${rep}: the hunt, the model's walk 9 s after, ${RUN_MS / 1000} s sampled`, { timeout: RUN_MS + 120_000 }, async (t) => {
        const bot = arena.bot;
        outCookKnobs.on = arm === "fix";
        await z26fKit();
        setEndRun(bot, true);
        noteNetherArrival(bot, PORTAL);
        const start = { meals: meals(), raw: inv().porkchop ?? 0 };
        const samples: Sample[] = [];
        const notes: string[] = [];
        const t0 = Date.now();
        const at = (): string => `${((Date.now() - t0) / 1000).toFixed(1)} s`;
        const sample = (): void => {
          const latch = outLatched(bot);
          samples.push({ t: Date.now() - t0, line: outLine(bot), latched: latch?.mark ?? null, refused: exitRefusalOf(bot) !== null, meals: meals(), raw: inv().porkchop ?? 0 });
        };
        const listen = (event: string) => (data: unknown): void => void notes.push(`${at()} ${event} ${JSON.stringify(data).slice(0, 220)}`);
        const handlers = (["nether_food", "cook_watch", "reaction_start", "reaction_end"] as const).map((e) => [e, listen(e)] as const);
        for (const [e, h] of handlers) bot.on(e as never, h as never);
        sample();
        const timer = setInterval(sample, 250);
        let a: Awaited<ReturnType<Arena["body"]["runProgram"]>> | null = null;
        let b: Awaited<ReturnType<Arena["body"]["runProgram"]>> | null = null;
        let bStart = 0;
        let bEnd = 0;
        try {
          arena.body.reflexes.start();
          a = await arena.body.runProgram(`const r = await mc.pearlHunt({ pearls: 14, minutes: 1, back: false }); return { stoppedBecause: r.stoppedBecause, next: r.next };`, { timeoutMs: 80_000 });
          const aEnd = Date.now() - t0;
          notes.push(`${at()} A ${a.status} ${String((a.error as { message?: string } | undefined)?.message ?? "").slice(0, 160)}`);
          await sleep(9000);
          bStart = Date.now() - t0;
          b = await arena.body.runProgram(`await mc.goTo({ x: ${SITE.x - 10}, y: ${SITE.top}, z: ${SITE.z} }, { range: 1 }); return "walked";`, { timeoutMs: 60_000 });
          bEnd = Date.now() - t0;
          notes.push(`${at()} B ${b.status} (A ended at ${(aEnd / 1000).toFixed(1)} s)`);
          while (Date.now() - t0 < RUN_MS) await sleep(250);
        } finally {
          clearInterval(timer);
          arena.body.reflexes.stop();
          await arena.body.reflexes.settled();
          for (const [e, h] of handlers) bot.removeListener(e as never, h as never);
        }
        sample();
        const end = { meals: meals(), raw: inv().porkchop ?? 0, cooked: inv().cooked_porkchop ?? 0, furnace: inv().furnace ?? 0 };
        const aValue = a?.value as { stoppedBecause?: string; next?: string } | undefined;
        const shown = samples.filter((s) => s.line !== "");
        // The line and the gate agree at each sample: a FOOD OUT shown is latched and not refused at the portal's gate.
        const disagree = samples.filter((s) => s.line !== "" && (s.latched === null || s.refused)).length;
        const lockFood = samples.filter((s) => fortressFoodKnobs.lock && s.latched !== null).length;
        t.diagnostic(`26E2 ${arm} rep ${rep}: meals ${start.meals} (raw ${start.raw}) to ${end.meals} (raw ${end.raw}, cooked porkchop ${end.cooked}, furnace ${end.furnace}); FOOD OUT in ${shown.length} of ${samples.length} samples; latched in ${samples.filter((s) => s.latched !== null).length} (the fortress's food lock with it ${lockFood}); refused in ${samples.filter((s) => s.refused).length}; line and gate disagree in ${disagree}`);
        t.diagnostic(`26E2 ${arm} rep ${rep} A: ${a?.status}${a?.status === "ok" ? "" : ` (${String((a?.error as { message?: string } | undefined)?.message ?? "").slice(0, 140)})`}, ${((a?.durationMs ?? 0) / 1000).toFixed(1)} s; stoppedBecause "${(aValue?.stoppedBecause ?? "").slice(0, 120)}"; its observation's FOOD OUT: ${a?.observation.foodOut ? `"${a.observation.foodOut.slice(0, 90)}"` : "none"}`);
        t.diagnostic(`26E2 ${arm} rep ${rep} B: ${b?.status} from ${(bStart / 1000).toFixed(1)} to ${(bEnd / 1000).toFixed(1)} s; its observation's FOOD OUT: ${b?.observation.foodOut ? `"${b.observation.foodOut.slice(0, 90)}"` : "none"}`);
        t.diagnostic(`26E2 ${arm} rep ${rep} FOOD OUT: ${changes(samples, (s) => (s.line ? s.line.slice(0, 40) : "none"))}`);
        t.diagnostic(`26E2 ${arm} rep ${rep} latch: ${changes(samples, (s) => (s.latched === null ? "none" : `mark ${s.latched}`))}; gate: ${changes(samples, (s) => (s.refused ? "refused" : "open"))}; meals: ${changes(samples, (s) => `${s.meals}+${s.raw} raw`)}`);
        for (const n of notes.filter((n) => /nether_food|cook_watch|reaction_(start|end).*(nether_food|cook|settle)|^\S+ s [AB] /.test(n))) t.diagnostic(`26E2 ${arm} rep ${rep} note ${n}`);
        assert.ok(bot.health > 0, "alive");
        assert.equal(disagree, 0, "the line and the gate agree");
        if (arm === "fix") {
          assert.equal(shown.length, 0, "no FOOD OUT while the body's cook brings the meals over the mark");
          assert.equal(a?.observation.foodOut, undefined, "none in the hunt's result");
          assert.doesNotMatch(aValue?.stoppedBecause ?? "", /^food/, "the hunt not stopped for food");
          assert.equal(samples.filter((s) => s.latched !== null).length, 0, "nothing latched");
        }
      });
    }
  }
});
