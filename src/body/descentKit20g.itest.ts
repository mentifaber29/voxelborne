// Round 20g (docs/phases/20g.md) on the server: the End's wood and food before the way down to the stronghold (descentKit.ts,
// strongholdSearch.ts descend), the owner's word of 2026-12-04, line against fix. The search is staged in the arena: the
// stronghold's point preset (as if the lines had crossed there, 14x's presetStrongholdPoint) so that its start's column is 4
// west and 4 north of the arena's middle, the bot 5 farther out (7 off the column, within NEAR_WALK), the End run on, the
// vanilla profile, the reflexes off; mc.findStronghold() as the model calls it (Body.runProgram). The arena's floor over its
// barrier shell takes the first stair step and stops the stair, so "down" is the search's first line of the way down (over
// the start, the column's scan, the staircase), with what is carried then; the program is interrupted 2 s after it.
// The cases (DESCENT20G, a comma list, default z20d,none,enough,cut; DESCENT20G_REPS each, default 3):
//   z20d    z20d-s5's kit at the descent (419.6 min: no pickaxe, 1 stick, a crafting table, 24 arrows and a bow, 1 flint,
//           88 of the pillar's blocks, 16 cooked porkchops and a cooked beef, 2 raw chicken and 5 raw rabbit, a furnace and
//           14 coal), its armour and shield worn; two oak trunks of 5 logs 21 to 26 blocks off the bot (a pair a rep;
//           beyond legLogs.ts's 12, within DESCENT_WOOD_SIGHT's 32), on the arena's floor;
//   none    the same kit with no tree: the fix stops with the hold's words, the bot still up;
//   enough  a kit with nothing short (a diamond pickaxe, 18 cooked porkchops, a crafting table): down at once in both arms;
//   cut     the cut restock (the 14i neighbour on the fix): the none case's kit and place, the program interrupted
//           CUT_S (5) s into the call (in mc.gatherFood's cooking), then mc.findStronghold() again, cut the same way; the
//           line here is descentKitKnobs.cutHold off (the restock begun again), the fix on (the hold at once).
// The arms (DESCENT20G_ARM "line", "fix" or "both", default both): descentKitKnobs.on false (the line) or true. Every rep is
// printed as DESCENT20G {...}. z20d-s5's 36 stacks fill the 36 slots, as they did in the run (its iron armour and one of its 2
// shields worn): a log's drop asks the brain's room advisor what can go (makeRoom.ts, 8j). The arena has no model, so a stand-in
// names the plain spoil (the rotten flesh, the bones, the seeds, the roots), the fewest first, two kinds a request.
// Needs a running server (MC_SERVER, under lockrun):
//   npx tsx tools/coordinator/lockrun.ts 9 "20g descent" --limit 60 -- npx tsx --test --test-concurrency=1 --test-force-exit src/body/descentKit20g.itest.ts
import assert from "node:assert/strict";
import { after, before, beforeEach, test } from "node:test";
import { countMeals } from "../core/meals";
import { normalizeDimension } from "../core/worldState";
import { bowKitKnobs } from "./bowKit";
import { setEndRun } from "./bowLock";
import { DESCENT_HOLD, descentKitCheck, descentKitKnobs, forgetDescentRestock } from "./descentKit";
import { endKitViewOf } from "./endKit";
import { logsWorth } from "./legLogs";
import { OPEN, VANILLA, setPerception } from "./perception";
import { forgetStronghold, presetStrongholdPoint } from "./strongholdSearch";
import { forgetRoom } from "./makeRoom";
import { roomKitKnobs, setRoomAdvisor, type RoomAdvisor, type RoomRequest } from "./roomChoice";
import { openArena, type Arena } from "./testing/arena";
import { eventually, sleep } from "./testing/helpers";

// room1 (roomChoice.ts roomKitKnobs, bowKit.ts bowKitKnobs): this file pins older rounds' cases on their own inventories (bones,
// spider eyes, plain blocks between the kit's 32 and 192, string and no bow in the End run), so room1's rules are at their line
// here; room1.itest.ts measures them against it.
roomKitKnobs.plain = false;
roomKitKnobs.junkFirst = false;
bowKitKnobs.anywhere = false;
bowKitKnobs.string = false;
bowKitKnobs.bow = false;

const CASES = (process.env.DESCENT20G ?? "z20d,none,enough,cut").split(",").map((s) => s.trim()).filter(Boolean);
const REPS = Number(process.env.DESCENT20G_REPS ?? 3);
const ARM = (process.env.DESCENT20G_ARM ?? "both").trim().toLowerCase();
const ARMS = ARM === "both" ? ["line", "fix"] : [ARM];
/** The search's time bound of a call (the fix's restock: the logs, the cooking of 7 raw, the walk back). */
const MAX_SECONDS = Number(process.env.DESCENT20G_SECONDS ?? 360);
/** The cut case: the program interrupted this many seconds into each call. */
const CUT_S = Number(process.env.DESCENT20G_CUT_S ?? 5);

let arena: Arena;
const say = (data: Record<string, unknown>): void => console.log(`DESCENT20G ${JSON.stringify(data)}`);
const r1 = (n: number): number => Math.round(n * 10) / 10;

before(async () => {
  arena = await openArena("Descent20gBot");
  await arena.cmd("difficulty easy");
  setPerception(arena.bot, VANILLA);
});

after(async () => {
  setRoomAdvisor(arena.bot, null);
  setEndRun(arena.bot, false);
  setPerception(arena.bot, OPEN);
  descentKitKnobs.on = true;
  descentKitKnobs.cutHold = true;
  forgetDescentRestock(arena.bot);
  forgetStronghold(arena.bot);
  await arena?.reset().catch(() => undefined);
  await arena?.close();
});

beforeEach(async () => {
  await arena.reset();
  await eventually(() => normalizeDimension(arena.bot.game?.dimension) === "overworld", "in the overworld", 10000);
});

function carried(): Record<string, number> {
  const out: Record<string, number> = {};
  for (const item of arena.bot.inventory.items()) out[item.name] = (out[item.name] ?? 0) + item.count;
  return out;
}

async function give(item: string, n: number): Promise<void> {
  const name = item.replace(/\[.*$/, "");
  const had = carried()[name] ?? 0;
  for (let left = n; left > 0; left -= 64) await arena.cmd(`give {bot} minecraft:${item} ${Math.min(64, left)}`);
  await eventually(() => (carried()[name] ?? 0) >= had + n, `${n} ${item}`, 5000);
}

/** z20d-s5's inventory over the start's column at 419.6 min (the trace's state line); the armour and the shield worn. */
const Z20D_KIT: Array<[string, number]> = [
  ["coal", 14], ["terracotta", 13], ["nether_bricks", 2], ["granite", 20], ["shield", 1], ["feather", 28], ["brown_wool", 3], ["furnace", 1], ["arrow", 24], ["string", 8],
  ["blaze_rod", 1], ["iron_ingot", 1], ["bone", 10], ["warped_roots", 3], ["stick", 1], ["rotten_flesh", 9], ["flint", 1], ["blackstone", 2], ["wheat_seeds", 2], ["cooked_beef", 1],
  ["soul_sand", 9], ["gold_ingot", 1], ["orange_terracotta", 1], ["crafting_table", 1], ["gold_nugget", 8], ["cooked_porkchop", 16], ["golden_helmet", 1], ["cobbled_deepslate", 9],
  ["stone_sword", 1], ["water_bucket", 1], ["bow", 1], ["chicken", 2], ["sandstone", 3], ["rabbit", 5], ["netherrack", 46], ["ender_eye", 16]
];
const ENOUGH_KIT: Array<[string, number]> = [["diamond_pickaxe", 1], ["cooked_porkchop", 18], ["crafting_table", 1], ["stone_sword", 1], ["water_bucket", 1], ["ender_eye", 12]];
const WORN: Array<[string, string]> = [["armor.head", "iron_helmet"], ["armor.chest", "iron_chestplate"], ["armor.legs", "iron_leggings"], ["armor.feet", "iron_boots"], ["weapon.offhand", "shield"]];

/** The stand-in for the brain's room advisor (roomChoice.ts): the plain spoil, the fewest first, two kinds a request. */
const SPOIL = ["rotten_flesh", "bone", "wheat_seeds", "warped_roots"];
const roomAdvisor: RoomAdvisor = {
  advise: async (request: RoomRequest) => {
    const items = request.slots
      .filter((s) => SPOIL.includes(s.name))
      .sort((a, b) => a.count - b.count)
      .slice(0, 2)
      .map((s) => ({ item: s.name, count: s.count }));
    return { answer: { items, reason: "no use for the dragon" }, ms: 0, inputTokens: 0, outputTokens: 0 };
  }
};

/** The stronghold's point (a chunk's corner) and its start's column: 4 west and 4 north of the arena's middle. */
const CORNER = { x: 8192, z: 8192 };
/** The bot's start: 9 west and 9 north of the middle (7 off the column). */
const START = { dx: -9, dz: -9 };
/**
 * The trees: oak trunks of 5 logs on the floor, a cap of leaves; 21 to 26 off the bot's start. A pair a rep, in turn: a tree
 * legLogs.ts leaves for 3 min (a take that failed) is not the next rep's (its book is the bot's, kept across the reps).
 */
const TREES = [
  [{ dx: 9, dz: 9 }, { dx: 9, dz: 5 }],
  [{ dx: 5, dz: 9 }, { dx: 9, dz: 1 }],
  [{ dx: 1, dz: 9 }, { dx: 7, dz: 7 }]
];

async function plantTrees(rep: number): Promise<void> {
  for (const t of TREES[(rep - 1) % TREES.length]) {
    const lo = arena.at(t.dx, 0, t.dz);
    await arena.cmd(`fill ${lo.x} ${lo.y} ${lo.z} ${lo.x} ${lo.y + 4} ${lo.z} minecraft:oak_log`);
    await arena.cmd(`fill ${lo.x - 1} ${lo.y + 5} ${lo.z - 1} ${lo.x + 1} ${lo.y + 5} ${lo.z + 1} minecraft:oak_leaves[persistent=true]`);
  }
  const ids = [arena.bot.registry.blocksByName.oak_log.id];
  await eventually(() => arena.bot.findBlocks({ matching: ids, maxDistance: 40, count: 20 }).length === 10, "the 10 logs seen", 5000);
}

interface Line {
  s: number;
  line: string;
}

for (const name of CASES.filter((c) => c !== "cut")) {
  for (const arm of ARMS) {
    for (let rep = 1; rep <= REPS; rep++) {
      test(`20g the way down, ${name}, ${arm} rep ${rep}`, async () => {
        const bot = arena.bot;
        descentKitKnobs.on = arm === "fix";
        descentKitKnobs.cutHold = true;
        forgetDescentRestock(bot);
        setEndRun(bot, true);
        // The room's record of an earlier rep (its quiet time, an answer asked ahead) is not this one's.
        forgetRoom(bot);
        setRoomAdvisor(bot, roomAdvisor);
        for (const [slot, item] of WORN) await arena.cmd(`item replace entity {bot} ${slot} with minecraft:${item}`);
        for (const [item, n] of name === "enough" ? ENOUGH_KIT : Z20D_KIT) await give(item, n);
        if (name === "z20d") await plantTrees(rep);
        const st = arena.at(START.dx, 0, START.dz);
        await arena.cmd(`tp {bot} ${st.x + 0.5} ${st.y} ${st.z + 0.5} 0 0`);
        await eventually(() => Math.abs(bot.entity.position.x - (st.x + 0.5)) < 0.3 && Math.abs(bot.entity.position.z - (st.z + 0.5)) < 0.3 && bot.entity.onGround, "at the start", 5000);
        await sleep(500);
        forgetStronghold(bot);
        presetStrongholdPoint(bot, CORNER, "the lines", 2);
        const before = descentKitCheck(endKitViewOf(bot));
        const t0 = Date.now();
        const lines: Line[] = [];
        let down: { s: number; logs: number; meals: number; short: boolean; line: string } | null = null;
        let stopAfter: ReturnType<typeof setTimeout> | undefined;
        let lowest = bot.entity.position.y;
        const onLine = (line: string): void => {
          const s = r1((Date.now() - t0) / 1000);
          lines.push({ s, line });
          if (!down && /^over the start|^the column at|^the staircase/.test(line)) {
            const inv = carried();
            down = { s, logs: logsWorth(inv), meals: countMeals(inv), short: descentKitCheck(endKitViewOf(bot)).short, line: line.slice(0, 120) };
            // The way down begun is what is measured: the rep ends 2 s after (the arena's barrier under its floor stops the stair).
            stopAfter = setTimeout(() => arena.body.interrupt("the way down begun: the rep's end"), 2000);
          }
        };
        const sampler = setInterval(() => (lowest = Math.min(lowest, bot.entity.position.y)), 250);
        bot.on("stronghold_search" as never, onLine as never);
        let result: Record<string, unknown> = {};
        try {
          const r = await arena.body.runProgram(`return await mc.findStronghold({ maxSeconds: ${MAX_SECONDS} });`, { timeoutMs: (MAX_SECONDS + 60) * 1000 });
          const v = (r.value ?? {}) as Record<string, unknown>;
          result = { status: r.status, stage: v.stage, stoppedBecause: typeof v.stoppedBecause === "string" ? v.stoppedBecause : null };
        } finally {
          clearInterval(sampler);
          if (stopAfter) clearTimeout(stopAfter);
          bot.removeListener("stronghold_search" as never, onLine as never);
          setRoomAdvisor(bot, null);
        }
        const after = carried();
        const restock = lines.filter((l) => /^before the way down/.test(l.line));
        const d = down as { s: number; logs: number; meals: number; short: boolean; line: string } | null;
        const row = {
          case: name,
          arm,
          rep,
          before: { woodShort: before.wood.short, logsWanted: before.wood.logs, foodShort: before.food.short, meals: before.food.meals, mealsWanted: before.food.wanted },
          down: d,
          restock: restock.map((l) => `${l.s}s ${l.line.slice(0, 200)}`),
          end: { s: r1((Date.now() - t0) / 1000), stage: result.stage, stopped: typeof result.stoppedBecause === "string" ? result.stoppedBecause.slice(0, 260) : null, logs: logsWorth(after), meals: countMeals(after), raw: (after.chicken ?? 0) + (after.rabbit ?? 0), lowestY: r1(lowest) }
        };
        say(row);
        if (arm === "line" || name === "enough") {
          assert.equal(restock.length, 0, "no restock");
          assert.ok(d, "down at once");
          if (name !== "enough") assert.equal(d!.logs, 0, "down with no wood");
        } else if (name === "z20d") {
          assert.ok(restock.length > 0, "the restock up top");
          assert.ok(d, "down after the restock");
          assert.equal(d!.short, false, "the wood and the food carried at the way down");
          assert.ok(d!.logs >= before.wood.logs, `${d!.logs} logs' worth carried at the way down`);
        } else {
          assert.equal(d, null, "not down");
          assert.ok(String(result.stoppedBecause ?? "").startsWith(DESCENT_HOLD), `held: ${String(result.stoppedBecause)}`);
          assert.equal(result.stage, "located");
        }
      });
    }
  }
}

// The cut restock: two calls, each interrupted CUT_S s in; the line (cutHold off) begins the restock again, the fix holds.
if (CASES.includes("cut")) {
  for (const arm of ARMS) {
    for (let rep = 1; rep <= REPS; rep++) {
      test(`20g a cut restock, ${arm} rep ${rep}`, async () => {
        const bot = arena.bot;
        descentKitKnobs.on = true;
        descentKitKnobs.cutHold = arm === "fix";
        forgetDescentRestock(bot);
        setEndRun(bot, true);
        forgetRoom(bot);
        setRoomAdvisor(bot, roomAdvisor);
        for (const [slot, item] of WORN) await arena.cmd(`item replace entity {bot} ${slot} with minecraft:${item}`);
        for (const [item, n] of Z20D_KIT) await give(item, n);
        const st = arena.at(START.dx, 0, START.dz);
        await arena.cmd(`tp {bot} ${st.x + 0.5} ${st.y} ${st.z + 0.5} 0 0`);
        await eventually(() => Math.abs(bot.entity.position.x - (st.x + 0.5)) < 0.3 && Math.abs(bot.entity.position.z - (st.z + 0.5)) < 0.3 && bot.entity.onGround, "at the start", 5000);
        await sleep(500);
        forgetStronghold(bot);
        presetStrongholdPoint(bot, CORNER, "the lines", 2);
        const t0 = Date.now();
        const lines: Line[] = [];
        const onLine = (line: string): void => void lines.push({ s: r1((Date.now() - t0) / 1000), line });
        bot.on("stronghold_search" as never, onLine as never);
        const calls: Array<{ call: number; status: string; s: number; stage: unknown; stopped: string | null; restocks: number; meals: number }> = [];
        try {
          for (let call = 1; call <= 2; call++) {
            const from = lines.length;
            const c0 = Date.now();
            const cut = setTimeout(() => arena.body.interrupt("20g's cut: the program ended in the restock"), CUT_S * 1000);
            try {
              const r = await arena.body.runProgram(`return await mc.findStronghold({ maxSeconds: ${MAX_SECONDS} });`, { timeoutMs: (MAX_SECONDS + 60) * 1000 });
              const v = (r.value ?? {}) as Record<string, unknown>;
              calls.push({
                call,
                status: r.status,
                s: r1((Date.now() - c0) / 1000),
                stage: v.stage,
                stopped: typeof v.stoppedBecause === "string" ? v.stoppedBecause : null,
                restocks: lines.slice(from).filter((l) => /restocked up top first/.test(l.line)).length,
                meals: countMeals(carried())
              });
            } finally {
              clearTimeout(cut);
            }
            await sleep(1000);
          }
        } finally {
          bot.removeListener("stronghold_search" as never, onLine as never);
          setRoomAdvisor(bot, null);
        }
        say({ case: "cut", arm, rep, calls: calls.map((c) => ({ ...c, stopped: c.stopped?.slice(0, 400) ?? null })), lines: lines.map((l) => `${l.s}s ${l.line.slice(0, 160)}`) });
        assert.equal(calls[0].status, "interrupted", "the first call cut");
        assert.equal(calls[0].restocks, 1, "the first call's restock");
        if (arm === "line") {
          assert.equal(calls[1].restocks, 1, "the line begins the restock again");
          assert.equal(calls[1].status, "interrupted", "and is cut again");
        } else {
          assert.equal(calls[1].restocks, 0, "the fix begins none");
          assert.match(String(calls[1].stopped ?? ""), /was cut before its end/, "the hold's words name the cut");
          assert.ok(String(calls[1].stopped ?? "").startsWith(DESCENT_HOLD));
          assert.equal(calls[1].stage, "located");
        }
      });
    }
  }
}
