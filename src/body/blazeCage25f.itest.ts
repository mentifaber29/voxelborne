// Round 25f on the server (docs/phases/25f.md, blazeCage.ts cageFinishKnobs): the cage's last rods farmed in one go under the
// mark of the way back. z25f (snap-dfcd9f95) stopped for food at 241.4 min with 3 of 7 rods and 16 meals, the visit's portal
// 2769 blocks off (the mark 16); a defend got the 4th, and the way out for food and back took the rest of the run. Here the
// arena's far spawner (blazeCageFood8x.itest.ts's setUp, the spawner on), the visit's portal noted 2800 blocks west (the mark
// 16), 4 of 7 rods carried and 15 meals, called as the model calls it (again after "time" or a cut), line (CAGE_FINISH=off)
// against fix: the line refuses at the call (15 under the 16 kept), the fix goes in and farms the 3 rods. And 6 meals with
// the same rods: refused at once in both arms (25f2: the owner's "leave at 6, not under 6"; 25f's case had 5). At the cage
// between calls the FOOD OUT line is read too. And the stop in the farm, z25f's own: 17 meals at the call, the bar brought
// under 18 so that the cage eats one before going in (16 left, at the mark): the line builds and stops at once in the farm, the
// fix farms the 3 rods. 25f2: a rep whose build got the rods, ate to 6 meals or under (the build's own stop, cageBuildFoodKnobs)
// or did not close is skipped before any assertion of the calls (the review's red: a line rep whose build got 8 rods, its
// first call cut by a defend). 25f2's follow-up (the coordinator's word after the review): the file ends green in its default
// run (both arms). The line arm is the round's case on the line, a death or the stop at 16 among it: it is measured and
// printed (MEASURE [25f-cage] line ...), never asserted; only the setup's own checks hold on it. The fix arm is asserted,
// its death check with it. A rep that died prints the cage's last 15 lines unfiltered (`lastLines`).
// Run it alone: npm run test:file -- --keep src/body/blazeCage25f.itest.ts  (CF25F_REPS=..., CF25F_ARM=line|fix,
// CF25F_CASE=call|farm)
import assert from "node:assert/strict";
import { after, before, describe, test } from "node:test";
import { Vec3 } from "vec3";
import { countInventory } from "../core/worldState";
import { countMeals } from "../core/meals";
import { openArena, type Arena } from "./testing/arena";
import { eventually, sleep } from "./testing/helpers";
import { readyShield } from "./shield";
import * as cage from "./blazeCage";
import { placeOf, resetArena, toWorld } from "../eval/arena/ground";
import { SPAWNERS } from "../eval/arena/knobs";
import { forgetOutLatch, outLatched, outLine } from "./netherOut";
import { noteNetherArrival, resetWarpedForest } from "./warpedForest";

const REPS = Number(process.env.CF25F_REPS ?? 3);
const CASES = ((c: string): Array<"call" | "farm"> => (c === "call" ? ["call"] : c === "farm" ? ["farm"] : ["call", "farm"]))((process.env.CF25F_CASE ?? "all").trim().toLowerCase());
const ARMS = ((a: string): Array<"line" | "fix"> => (a === "line" ? ["line"] : a === "fix" ? ["fix"] : ["line", "fix"]))((process.env.CF25F_ARM ?? "both").trim().toLowerCase());

let arena: Arena;
const place = placeOf("copy");
const nether = (command: string): Promise<string> => arena.cmd(`execute in minecraft:the_nether run ${command}`);
const FAR = toWorld(SPAWNERS[1], place);
/** Below the far spawner's stairs, on its bridge (blazeCage.itest.ts's FAR_FOOT). */
const FAR_FOOT = { x: FAR.x - 5 + 0.5, y: 60, z: FAR.z + 0.5 };

before(async () => {
  arena = await openArena("CageFinishBot");
});

after(async () => {
  arena?.body.reflexes.stop();
  await arena?.cmd("gamemode survival {bot}").catch(() => undefined);
  await arena?.reset().catch(() => undefined);
  await arena?.close();
});

/** 25f2: a stop for food above 6 meals (6.1 and up): the finish holds there. */
const ABOVE_SIX = /^food: (?:6\.[1-9]|[7-9]|\d\d)/;
const meals = (): number => Math.round(countMeals(countInventory(arena.bot.inventory.slots)) * 10) / 10;
const rods = (): number => arena.bot.inventory.items().filter((i) => i.name === "blaze_rod").reduce((n, i) => n + i.count, 0);
const killBlazes = (): Promise<string> => nether(`kill @e[type=minecraft:blaze,x=${FAR.x - 70},y=40,z=${FAR.z - 40},dx=110,dy=60,dz=80]`);

/** The ground reset with the spawner on, the bot at the far spawner's foot: iron worn, an iron sword, the cage's blocks, `beef` cooked beef and 4 rods. */
async function setUp(beef: number): Promise<void> {
  arena.body.reflexes.stop();
  await arena.body.reflexes.settled();
  await arena.reset();
  await resetArena(arena.cmd, place, "blaze");
  const bot = arena.bot;
  await nether(`forceload add ${Math.floor(FAR_FOOT.x) - 24} ${Math.floor(FAR_FOOT.z) - 24} ${Math.floor(FAR_FOOT.x) + 24} ${Math.floor(FAR_FOOT.z) + 24}`);
  await nether(`tp ${bot.username} ${FAR_FOOT.x} ${FAR_FOOT.y} ${FAR_FOOT.z} 90 0`);
  await eventually(() => String(bot.game.dimension).includes("nether") && bot.entity.position.distanceTo(new Vec3(FAR_FOOT.x, FAR_FOOT.y, FAR_FOOT.z)) < 1 && bot.entity.onGround, "the bot at the spawner's foot", 30000);
  await eventually(() => bot.blockAt(new Vec3(FAR.x, FAR.y, FAR.z))?.name === "spawner", "the fortress at the client", 15000);
  await arena.cmd("clear {bot}");
  for (const [slot, item] of [["head", "golden_helmet"], ["chest", "iron_chestplate"], ["legs", "iron_leggings"], ["feet", "iron_boots"]]) await arena.cmd(`item replace entity {bot} armor.${slot} with minecraft:${item}`);
  // blazeCageFood8x's kit with an iron sword (the farm's 3 rods sooner) and z25f's 4 rods.
  const kit: Array<[string, number]> = [["iron_sword", 2], ["shield", 3], ["stone_pickaxe", 2], ["cobbled_deepslate", 64], ["cobbled_deepslate", 49], ["netherrack", 19], ["crafting_table", 1], ["blaze_rod", 4], ["cooked_beef", beef]];
  for (const [item, n] of kit) if (n > 0) await arena.cmd(`give {bot} minecraft:${item} ${n}`);
  await eventually(() => bot.inventory.items().some((i) => i.name === "cooked_beef") && rods() === 4, "the kit", 8000);
  await readyShield(bot);
  await arena.cmd("effect give {bot} minecraft:instant_health 1 10 true");
  await arena.cmd("effect give {bot} minecraft:saturation 1 10 true");
  // The visit's portal 2800 blocks west: the mark of the way back 16 (netherOut.ts), as z25f's 2769.
  noteNetherArrival(bot, { x: FAR.x - 2800, y: FAR.y, z: FAR.z });
  forgetOutLatch(bot);
  await sleep(500);
}

interface Call {
  status: string;
  ready?: boolean;
  stoppedBecause?: string;
  why?: string;
  next?: string;
  rods?: number;
  killed?: number;
  seconds?: number;
  error?: string;
  /** The observation's FOOD OUT line after the call, and whether the latch was set. */
  foodOut?: string;
  latched?: boolean;
}

/** mc.blazeCage({ spawner, rods: 7, minutes: 4 }) as the model calls it: again after "time" or a cut, up to `calls`. */
async function cageCalls(calls: number): Promise<Call[]> {
  const out: Call[] = [];
  for (let i = 0; i < calls; i++) {
    const r = await arena.body.runProgram(`const r = await mc.blazeCage(${JSON.stringify({ spawner: FAR, rods: 7, minutes: 4 })}); return { ready: r.ready, stoppedBecause: r.stoppedBecause, why: r.why, next: r.next, rods: r.rods, killed: r.killed, seconds: r.seconds };`, { timeoutMs: 600000 });
    const seen = { foodOut: outLine(arena.bot).slice(0, 160), latched: outLatched(arena.bot) !== null };
    if (r.status === "ok") {
      const v = r.value as Record<string, unknown>;
      out.push({ status: "ok", ready: v.ready as boolean, stoppedBecause: v.stoppedBecause as string, why: v.why as string | undefined, next: v.next as string | undefined, rods: v.rods as number, killed: v.killed as number, seconds: v.seconds as number, ...seen });
      if (v.ready === false || v.stoppedBecause !== "time") break;
      continue;
    }
    const error = String((r.error as { message?: string } | undefined)?.message ?? r.error).slice(0, 200);
    out.push({ status: r.status, error, ...seen });
    if (r.status !== "interrupted" || /died/.test(error)) break;
    await arena.body.reflexes.settled();
  }
  return out;
}

async function rep(arm: "line" | "fix", beef: number, label: string, hungry = false): Promise<{ calls: Call[]; deaths: number; lines: string[]; rodsEnd: number; mealsEnd: number; s: number; built: { rods: number; meals: number; closed: boolean } | null }> {
  const was = cage.cageFinishKnobs.on;
  cage.cageFinishKnobs.on = arm === "fix";
  const lines: string[] = [];
  let deaths = 0;
  // The rods and meals when the cage stood (its first "built:" line): the farm case is reached only so (the spawner is on
  // while the cage is built, and a long build among blazes gets rods and eats meals of its own).
  let built: { rods: number; meals: number; closed: boolean } | null = null;
  const onLine = (line: string): void => {
    lines.push(line);
    if (!built && /: built: /.test(line)) built = { rods: rods(), meals: meals(), closed: /, closed/.test(line) };
  };
  const onDeath = (): void => void deaths++;
  try {
    await setUp(beef);
    if (hungry) {
      // The bar under 18: the cage's meal before going in (blazeCage.ts startMealWhy) takes the meals to the mark.
      await arena.cmd("effect give {bot} minecraft:hunger 10 255 true");
      await eventually(() => arena.bot.food <= 16, "the bar down", 30000);
      await arena.cmd("effect clear {bot} minecraft:hunger");
    }
    const t0 = Date.now();
    arena.bot.on("blaze_cage" as never, onLine as never);
    arena.bot.on("death", onDeath);
    arena.body.reflexes.start();
    const calls = await cageCalls(5);
    arena.body.reflexes.stop();
    await arena.body.reflexes.settled();
    const s = Math.round((Date.now() - t0) / 1000);
    const out = { calls, deaths, lines: lines.filter((l) => /25f|farmed:|built:|food/.test(l)).slice(0, 12), rodsEnd: rods(), mealsEnd: meals(), s, built };
    console.log(`MEASURE [25f-cage] ${JSON.stringify({ label, arm, beef, built, rodsEnd: out.rodsEnd, mealsEnd: out.mealsEnd, deaths, s, calls: calls.map((c) => ({ status: c.status, ready: c.ready, stopped: c.stoppedBecause, why: c.why?.slice(0, 140), next: c.next?.slice(0, 100), rods: c.rods, killed: c.killed, seconds: c.seconds, error: c.error, foodOut: c.foodOut, latched: c.latched })), lines: out.lines, ...(deaths > 0 ? { lastLines: lines.slice(-15).map((l) => l.slice(0, 220)) } : {}) })}`);
    return out;
  } finally {
    cage.cageFinishKnobs.on = was;
    arena.bot.removeListener("blaze_cage" as never, onLine as never);
    arena.bot.removeListener("death", onDeath);
    arena.body.reflexes.stop();
    resetWarpedForest(arena.bot);
    await killBlazes().catch(() => undefined);
  }
}

/** 25f2: the line arm's word, printed and never asserted: what the line did, and whether that was the round's case on the line. */
function lineSaid(label: string, out: Awaited<ReturnType<typeof rep>>, caseSeen: boolean, caseWords: string): void {
  const first = out.calls[0];
  const last = out.calls[out.calls.length - 1];
  const did = out.deaths > 0 ? `died (${out.deaths})` : first?.status !== "ok" ? `first call ${first?.status ?? "none"}: ${first?.error ?? ""}` : first.ready === false ? `refused: ${String(first.why).slice(0, 90)}` : `stopped: ${String(last?.stoppedBecause).slice(0, 90)}`;
  console.log(`MEASURE [25f-cage] line ${label}: ${caseSeen ? `the round's case on the line (${caseWords})` : `not the case (${caseWords})`}; ${did}; rods ${out.rodsEnd}, meals ${out.mealsEnd}, ${out.s} s`);
}

describe("25f: the cage's last rods under the mark of the way back", () => {
  for (const arm of ARMS) {
    for (let r = 1; r <= REPS && CASES.includes("call"); r++) {
      test(`25f ${arm} rep ${r}: 4 of 7 rods, 15 meals, the mark 16: ${arm === "fix" ? "in, the 3 rods farmed" : "refused at the call (15 under the 16 kept)"}`, async () => {
        const out = await rep(arm, 15, `15 meals rep ${r}`);
        const first = out.calls[0];
        if (arm === "line") {
          // Measured, never asserted (25f2's follow-up): the line refuses at the call, 15 under the 16 kept.
          lineSaid(`15 meals rep ${r}`, out, first?.status === "ok" && first.ready === false && /^only 15 meals: 16 are kept for the way out and back to the portal/.test(String(first.why)), "refused at the call, 15 under the 16 kept");
          return;
        }
        assert.equal(out.deaths, 0, "no death");
        assert.equal(first?.status, "ok", JSON.stringify(out.calls));
        assert.notEqual(first.ready, false, `refused: ${first.why}`);
        const last = out.calls[out.calls.length - 1];
        // The rods, or a stop at 6 meals or under (25f2: the owner's "leave at 6"): never a stop for food above 6.
        if (out.rodsEnd < 7) assert.ok(/^food: /.test(String(last.stoppedBecause)) ? out.mealsEnd <= 6 : true, JSON.stringify(out.calls));
        assert.ok(out.calls.every((c) => !ABOVE_SIX.test(String(c.stoppedBecause))), `no stop for food above 6 meals: ${JSON.stringify(out.calls)}`);
        assert.ok(out.rodsEnd >= 7 || out.mealsEnd <= 6, `the rods (${out.rodsEnd}) or 6 meals or under (${out.mealsEnd})`);
      });
    }
    if (CASES.includes("call")) test(`25f2 ${arm}: 4 of 7 rods, 6 meals: refused at the call, out at once`, async () => {
      const out = await rep(arm, 6, "6 meals");
      const first = out.calls[0];
      if (arm === "line") {
        lineSaid("6 meals", out, first?.status === "ok" && first.ready === false && /^only 6 meals: 16 are kept/.test(String(first.why)), "refused at the call, 6 under the 16 kept");
        return;
      }
      assert.equal(out.deaths, 0, "no death");
      assert.equal(first?.status, "ok", JSON.stringify(out.calls));
      assert.equal(first.ready, false, JSON.stringify(first));
      assert.match(String(first.why), /^only 6 meals: 16 are kept/);
      assert.match(String(first.next ?? ""), /get food now/);
      assert.match(String(first.foodOut ?? ""), /^FOOD OUT: 6 meals/, "the FOOD OUT line at the cage too");
    });
    for (let r = 1; r <= REPS && CASES.includes("farm"); r++) {
      test(`25f ${arm} farm rep ${r}: 4 of 7 rods, 17 meals and a meal before going in (16, the mark): ${arm === "fix" ? "the 3 rods farmed" : "the stop for food in the farm"}`, async (t) => {
        const out = await rep(arm, 17, `farm rep ${r}`, true);
        if (arm === "fix") assert.equal(out.deaths, 0, "no death");
        const first = out.calls[0];
        // The case is the farm's stop: a cage built and closed with 1 to 3 rods missing and more than 6 meals. A build not closed
        // (the arena's blazes about it), or one that got the rods or ate to 6 meals or under itself (25f2: the build's own stop
        // there), is not this case: said, skipped, before the calls are asserted (25f2: the review's red, a line rep whose build
        // got 8 rods with its first call cut by a defend failed on the status before its skip).
        const b = out.built;
        const notReached = !b ? (first?.status === "ok" ? "no cage built" : null) : !b.closed ? "the cage not closed" : b.rods >= 7 ? `the build got the rods (${b.rods})` : b.meals <= 6 ? `the build ate to ${b.meals} meals` : null;
        if (arm === "line") {
          // Measured, never asserted (25f2's follow-up): z25f's stop at 16 in the farm, a death in the build or on the way out
          // among the line's runs (25f2's neighbours: two of three line reps died).
          const last = out.calls[out.calls.length - 1];
          const stopAt16 = /^food: 1[0-6](\.\d)? meals left, 16 kept/.test(String(last?.stoppedBecause)) && out.rodsEnd < 7;
          lineSaid(`farm rep ${r}`, out, !notReached && stopAt16, notReached ? `not reached: ${notReached}` : "the stop for food in the farm at the mark 16");
          return;
        }
        if (notReached) {
          console.log(`MEASURE [25f-cage] not reached: ${out.calls.length} calls, ${notReached}`);
          t.skip(`not reached: ${notReached}`);
          return;
        }
        assert.equal(first?.status, "ok", JSON.stringify(out.calls));
        assert.notEqual(first.ready, false, `refused: ${first.why}`);
        assert.ok(out.calls.every((c) => !ABOVE_SIX.test(String(c.stoppedBecause))), `no stop for food above 6 meals: ${JSON.stringify(out.calls)}`);
        assert.ok(out.rodsEnd >= 7 || out.mealsEnd <= 6, `the rods (${out.rodsEnd}) or 6 meals or under (${out.mealsEnd})`);
      });
    }
  }
});
