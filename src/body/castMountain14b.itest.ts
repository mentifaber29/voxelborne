// Round 14b (docs/phases/14b.md): mc.castPortal's walk to a lava lake seen before that lies high above the bot, on the real
// place of z13e-s5 (line df303ec1, server 5, 2026-11-29, the first unassisted run that killed the dragon). At 132.6 min the bot
// stood in a crack of a mountain at (-19657.6, 84, -3971.4), the lake it had seen at 107.4 min (65 still lava, fit for the
// cast) on the mountain's top at y 111, 28 over it and 20 across. The call ran 300 s and lit nothing: its walk to the lake
// found no way in 81 s ("no path"; the plan with lava bridges found one over the ground in full, "success, 101 moves", and
// threw it away: "none with a lava bridge either"), and the search after it dug down a stair to y 5. The portal was lit 13
// minutes later, after a cave, a night and seven calls cut by creepers.
// The place is the fixture 14b-z13e-s5-mountain: the run's kept world read from its region files, the run's own work in the box
// after the call undone by the seed's cells (dumpSite.ts on a pool server that had never generated them); the run's walk there
// dug and set nothing in the box, so it is the place at the call. Laid at its own coordinates before each rep, the world round
// it the seed's. The bot first stands where it saw the lake (the lake kept and judged by the eyes as in the run), then at the
// call's start with the run's kit (the trace's state at 132.6 min), mobs off, the day, the vanilla profile, the reflexes and
// the standstill watch on. Calls of mc.castPortal({ maxSeconds: 480 }) as the model's (its search has 300 s), up to
// CAST14B_CALLS, within CAST14B_BUDGET_S, until lit.
// One CAST14B line per rep: tree, lit, calls, seconds to the portal, the lowest y the bot reached, the walk's notes, each
// call's outcome. The line and the fix alternate per rep by the knobs (CAST14B_TREES, default "line,fix"; the fix's knobs:
// lavaBridge.ts landWayKnobs.walk, castFind.ts tripKnobs.groundFirst). CAST14B_REPS (pairs), CAST14B_ASSERT=0 logs only.
//   npx tsx tools/coordinator/lockrun.ts <n> "14b mountain" -- npx tsx --test --test-concurrency=1 --test-force-exit src/body/castMountain14b.itest.ts
import assert from "node:assert/strict";
import { after, before, beforeEach, test } from "node:test";
import { Vec3 } from "vec3";
import { forgetCasts } from "./castMemory";
import { tripKnobs } from "./castFind";
import { landWayKnobs } from "./lavaBridge";
import { forgetLavaEscapes } from "./lavaEscape";
import { forgetLavaLakes, lakeBook } from "./lavaLakes";
import { setPerception } from "./perception";
import { setReacting } from "./reacting";
import { readyShield } from "./shield";
import { forgetStandstills } from "./standstill";
import { openArena, type Arena } from "./testing/arena";
import { eventually, sleep } from "./testing/helpers";
import { laySite, readSite, siteCells, unloadSite } from "./testing/siteFixture";
import { iron1Knobs } from "./ironReserve";

// iron1: this file measures the cast at its places, not the iron reserve: the top-up before the lava search (ironTopUp.ts) off.
iron1Knobs.topUp = false;

const SITE = "14b-z13e-s5-mountain";
/**
 * Where the call began (the goTo's end before it); CAST14B_START=foot: the mountain's south foot outside the crack, where the bot
 * came by at 132.45 min, (-19655.5, 77, -3947.5).
 */
const START: [number, number, number] = process.env.CAST14B_START === "foot" ? [-19655.5, 77, -3947.5] : [-19657.6, 84, -3971.4];
/** Where the eyes saw the lake at 107.4 min (the trace's lava_lake_seen "from"). */
const SEEN_FROM: [number, number, number] = [-19690.5, 111, -4006.5];
const ARMOR = ["iron_helmet", "iron_chestplate", "iron_leggings", "iron_boots"];
/** The trace's state at 132.62 min (the egg and the grass block the room reflex threw out before the call left out). */
const ITEMS: Record<string, number> = {
  feather: 4, spruce_door: 3, ender_pearl: 1, cooked_mutton: 25, spruce_log: 4, bow: 1, white_wool: 5, coal: 13, stone_pickaxe: 2,
  cooked_porkchop: 30, gravel: 16, flint_and_steel: 1, raw_gold: 19, cooked_chicken: 4, raw_iron: 1, arrow: 28, oak_planks: 10,
  spruce_planks: 4, oak_boat: 2, cooked_beef: 3, gold_ingot: 1, iron_pickaxe: 1, furnace: 1, stone_sword: 1, golden_helmet: 1,
  crafting_table: 1, cobblestone: 35, water_bucket: 1, sweet_berries: 6, oak_log: 6
};
const TREES = (process.env.CAST14B_TREES ?? "line,fix").split(",").map((s) => s.trim()).filter(Boolean);
const REPS = Number(process.env.CAST14B_REPS ?? 1);
const CALLS = Number(process.env.CAST14B_CALLS ?? 3);
const BUDGET_MS = Number(process.env.CAST14B_BUDGET_S ?? 720) * 1000;
const CHECK = process.env.CAST14B_ASSERT !== "0";
/** Seconds the bot stays where it saw the lake after the lake is judged fit (the look's record goes on meanwhile). */
const LOOK_S = Number(process.env.CAST14B_LOOK_S ?? 0);

let arena: Arena;
let deaths = 0;
const site = readSite(SITE);
const K = site.kept;
/** The lake's lava as laid (the fixture's lava cells at y 109 and over). */
const LAVA_CELLS = siteCells(site).filter((c) => /^minecraft:lava/.test(c.state) && c.p.y >= 109).map((c) => c.p);
const AREA = `x=${K.x0},y=${K.y0 - 70},z=${K.z0},dx=${K.x1 - K.x0},dy=${K.y1 - K.y0 + 80},dz=${K.z1 - K.z0}`;
const run = (c: string): Promise<string> => arena.cmd(`execute in minecraft:overworld run ${c}`);
const at1 = (n: number): number => Math.round(n * 10) / 10;

/** The trees: "line" both knobs off, "fix" both on; "walk" landWayKnobs.walk alone, "ground" tripKnobs.groundFirst alone. */
function setTree(tree: string): void {
  landWayKnobs.walk = tree === "fix" || tree === "walk";
  tripKnobs.groundFirst = tree === "fix" || tree === "ground";
}

before(async () => {
  arena = await openArena("CastHillBot");
  arena.bot.on("death", () => {
    deaths += 1;
  });
  await arena.cmd("gamerule spawn_mobs false");
  setPerception(arena.bot, { mode: "vanilla" });
});

after(async () => {
  arena?.body.reflexes.stop();
  setTree("fix");
  await arena?.cmd("gamerule spawn_mobs true").catch(() => undefined);
  await unloadSite(run, site).catch(() => undefined);
  await arena?.reset().catch(() => undefined);
  await arena?.close();
});

beforeEach(async () => {
  arena.body.reflexes.stop();
  await arena.body.reflexes.settled();
  setReacting(arena.bot, null);
  await arena.reset();
  forgetLavaEscapes(arena.bot);
  forgetCasts(arena.bot);
  forgetLavaLakes(arena.bot);
  forgetStandstills(arena.bot);
});

async function kit(): Promise<void> {
  await arena.cmd("clear {bot}");
  const slots = ["head", "chest", "legs", "feet"];
  for (let i = 0; i < 4; i++) await arena.cmd(`item replace entity {bot} armor.${slots[i]} with minecraft:${ARMOR[i]}`);
  await arena.cmd("give {bot} minecraft:shield 1");
  await eventually(() => arena.bot.inventory.items().some((i) => i.name === "shield"), "a shield");
  await readyShield(arena.bot);
  await eventually(() => arena.bot.inventory.slots[45]?.name === "shield", "the shield on");
  for (const [item, n] of Object.entries(ITEMS)) for (let left = n; left > 0; left -= 64) await arena.cmd(`give {bot} minecraft:${item} ${Math.min(64, left)}`);
  await sleep(1500);
}

async function standAt(p: [number, number, number], what: string): Promise<void> {
  const bot = arena.bot;
  await run(`tp {bot} ${p[0]} ${p[1]} ${p[2]}`);
  await eventually(() => bot.entity.position.distanceTo(new Vec3(p[0], p[1], p[2])) < 1.5, what, 30000);
  const corners: Vec3[] = [];
  for (let x = K.x0; x <= K.x1 + 15; x += 16) for (let z = K.z0; z <= K.z1 + 15; z += 16) corners.push(new Vec3(Math.min(x, K.x1), K.y0, Math.min(z, K.z1)));
  await eventually(() => corners.every((c) => bot.blockAt(c) !== null), `${what}: the place loaded`, 60000);
  await eventually(() => bot.entity.onGround, `${what}: on the ground`, 10000);
}

for (let rep = 1; rep <= REPS; rep++) {
  for (const tree of TREES) {
    test(`castPortal from the crack to the lake on the mountain (z13e-s5 at 132.6 min), ${tree} ${rep}: lit`, { timeout: BUDGET_MS + 300_000 }, async (t) => {
      const bot = arena.bot;
      setTree(tree);
      const commands = await laySite(run, site);
      await run(`kill @e[type=!minecraft:player,${AREA}]`);
      await kit();
      // The lake seen and kept as in the run (the eyes' watcher, the vanilla profile), then the call's start.
      await standAt(SEEN_FROM, "where the lake was seen");
      await eventually(() => lakeBook(bot).lakes.some((l) => l.fit === "edge" || l.fit === "room"), "the lake kept and judged fit", 30000);
      const lake = lakeBook(bot).lakes.find((l) => l.fit);
      // The look's record: the tops kept, and the fixture's lava cells as the client holds them (lava; still), at the fit and
      // CAST14B_LOOK_S seconds on.
      const lavaHeld = (): string => {
        let lava = 0;
        let still = 0;
        for (const c of LAVA_CELLS) {
          const b = bot.blockAt(c);
          if (b?.name !== "lava") continue;
          lava++;
          if (b.metadata === 0) still++;
        }
        return `${lava}/${still} of ${LAVA_CELLS.length}`;
      };
      const looks = [`fit ${lake?.cells.size ?? 0} tops, client lava ${lavaHeld()}`];
      for (let s = 1; s <= LOOK_S; s++) {
        await sleep(1000);
        looks.push(`${s} s ${lakeBook(bot).lakes.find((l) => l.fit)?.cells.size ?? 0} tops, ${lavaHeld()}`);
      }
      await standAt(START, "at the call's start");
      await sleep(2000);
      looks.push(`at the start ${lakeBook(bot).lakes.find((l) => l.fit)?.cells.size ?? 0} tops, ${lavaHeld()}`);
      t.diagnostic(`CAST14B ${tree} ${rep} look: ${looks.join(" | ")}`);
      await run(`kill @e[type=!minecraft:player,${AREA}]`);
      await arena.cmd("time set day");
      await arena.cmd("effect clear {bot}");
      await arena.cmd("effect give {bot} minecraft:saturation 1 20 true");
      const deathsBefore = deaths;
      arena.body.reflexes.start();
      const t0 = Date.now();
      const marks: string[] = [];
      const onMark = (line: string): void => {
        marks.push(line);
      };
      const notes: string[] = [];
      let digs = 0;
      const onDig = (): void => {
        digs++;
      };
      const where = (): string => {
        const q = bot.entity.position;
        return `(${Math.floor(q.x)}, ${Math.floor(q.y)}, ${Math.floor(q.z)}), ${digs} dug`;
      };
      const onNote = (what: string): void => {
        notes.push(`${at1((Date.now() - t0) / 1000)} s at ${where()} lava_bridge: ${String(what).slice(0, 220)}`);
      };
      const onLeg = (what: string): void => {
        notes.push(`${at1((Date.now() - t0) / 1000)} s at ${where()} walk_leg: ${String(what).slice(0, 220)}`);
      };
      bot.on("cast_mark" as never, onMark as never);
      bot.on("lava_bridge" as never, onNote as never);
      bot.on("walk_leg" as never, onLeg as never);
      bot.on("diggingCompleted", onDig);
      let lowest = bot.entity.position.y;
      let highest = bot.entity.position.y;
      const track = setInterval(() => {
        const y = bot.entity?.position.y;
        if (typeof y === "number") {
          lowest = Math.min(lowest, y);
          highest = Math.max(highest, y);
        }
      }, 500);
      const reactions: string[] = [];
      const onReaction = (r: { name?: string; why?: string }): void => {
        if (reactions.length < 20) reactions.push(`${at1((Date.now() - t0) / 1000)} s ${r?.name}: ${String(r?.why ?? "").slice(0, 80)}`);
      };
      bot.on("reaction_start" as never, onReaction as never);
      const outcomes: string[] = [];
      let lit = false;
      let calls = 0;
      let litAt = 0;
      const code = "try { const r = await mc.castPortal({ maxSeconds: 480 }); return { lit: r.lit, at: r.at, seconds: r.seconds, room: !!r.room }; } catch (e) { return { error: String((e && e.message) || e).slice(0, 700) }; }";
      try {
        while (calls < CALLS && Date.now() - t0 < BUDGET_MS && deaths === deathsBefore) {
          calls++;
          await arena.body.reflexes.settled();
          const out = await arena.body.runProgram(code, { timeoutMs: 560_000, standstill: true });
          const raw = typeof out.value === "string" ? (() => { try { return JSON.parse(out.value as string); } catch { return { error: String(out.value) }; } })() : out.value;
          const v = ((raw as { truncated?: boolean; preview?: string } | null)?.truncated ? { error: (raw as { preview: string }).preview } : raw ?? {}) as { lit?: boolean; seconds?: number; room?: boolean; error?: string };
          const when = `${at1((Date.now() - t0) / 1000)} s`;
          if (out.status === "interrupted") outcomes.push(`call ${calls} (${when}): interrupted (${(out.error?.message ?? "").replace(/^aborted: the program was interrupted: /, "").slice(0, 160)})`);
          else if (out.status !== "ok") outcomes.push(`call ${calls} (${when}): ${out.status} ${out.error?.message?.slice(0, 300) ?? ""}`);
          else if (v.error) outcomes.push(`call ${calls} (${when}): ${v.error.slice(0, 700)}`);
          else {
            outcomes.push(`call ${calls} (${when}): lit ${v.lit} in ${v.seconds} s${v.room ? " (a room)" : ""}`);
            if (v.lit) {
              lit = true;
              litAt = Date.now();
              break;
            }
          }
          await sleep(3000);
        }
        await sleep(2000);
      } finally {
        clearInterval(track);
        bot.removeListener("cast_mark" as never, onMark as never);
        bot.removeListener("lava_bridge" as never, onNote as never);
        bot.removeListener("walk_leg" as never, onLeg as never);
        bot.removeListener("diggingCompleted", onDig);
        bot.removeListener("reaction_start" as never, onReaction as never);
        arena.body.reflexes.stop();
      }
      const died = deaths > deathsBefore;
      const portal = bot.findBlocks({ matching: bot.registry.blocksByName.nether_portal.id, maxDistance: 48, count: 1 }).length > 0;
      const p = bot.entity.position;
      t.diagnostic(
        `CAST14B tree=${tree} rep=${rep}${process.env.CAST14B_START ? ` start=${process.env.CAST14B_START}` : ""}: lit=${lit && portal} calls=${calls} seconds=${Math.round(((litAt || Date.now()) - t0) / 1000)} lowestY=${Math.floor(lowest)} highestY=${Math.floor(highest)} end=(${at1(p.x)}, ${at1(p.y)}, ${at1(p.z)}) dead=${died} dug=${digs} lakeAfter=${lake ? `${lake.cells.size} tops ${lake.fit}` : "none"}; laid ${commands}; ${outcomes.join(" | ")}`
      );
      t.diagnostic(`CAST14B ${tree} ${rep} walk: ${notes.slice(0, 30).join(" | ")}`);
      if (reactions.length) t.diagnostic(`CAST14B ${tree} ${rep} reactions: ${reactions.join(" | ")}`);
      t.diagnostic(`CAST14B ${tree} ${rep} trail: ${marks.slice(-24).map((m) => m.slice(0, 160)).join(" | ")}`);
      if (CHECK && tree === "fix") {
        assert.equal(died, false, "the bot died");
        assert.ok(lit && portal, `the portal lit at the mountain's lake (${outcomes.join(" | ")})`);
      }
    });
  }
}
