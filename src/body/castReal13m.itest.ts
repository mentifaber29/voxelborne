// Round 13m (docs/phases/13m.md): mc.castPortal on the real places where the z1 runs' casts failed, stood or were cut (the owner,
// 2026-11-28: "make sure the new portal casting is covered by itests with scenarios from real worlds, that the casting which
// failed there before works there then"). Each place is a fixture 13m-<run>-cast: the box read from the seed mcagent-eval (every
// pool server runs it; dumpSite on server 2, whose world had none of these chunks), the run's kept world (world.<run>-death, read
// from its region files on disk) outside the boxes of the run's frames and wherever the seed or the kept world has lava or water
// (the lake as generated: the cells the run's casts scooped, the water's obsidian and the frames undone; the run's ways to the
// lake, its digs, kept); z11m-s8 kept no world: the seed, the bot's way before the call dug from its trace. The bot starts where
// the run's began the call, with the run's kit (the trace's state and armour at the call), mobs off, the reflexes and the
// standstill watch on as in the run; calls of mc.castPortal in programs as the model's, again after a cut or a failure (up to
// CAST13M_CALLS), until lit. A place whose run was cut (the standstill watch, a reflex) is cut once where the run's was (the
// cast's trail line CUT, castPortal's "cast_mark"), then called again: the resume (step 8 at the water of the cut call).
// One CAST13M line per rep: lit, calls, seconds, walks (the pathfinder's goals set), the front stand's use, lava hurts, falls,
// standstill cuts, each call's outcome. CAST13M_CASES (comma list, default all), CAST13M_REPS (1), CAST13M_TREE (the log's
// name), CAST13M_ASSERT=0 logs only. The places are laid at their own coordinates (forceloaded, removed after).
import assert from "node:assert/strict";
import { after, before, beforeEach, test } from "node:test";
import { Vec3 } from "vec3";
import { forgetCasts } from "./castMemory";
import { forgetLavaEscapes } from "./lavaEscape";
import { setReacting } from "./reacting";
import { readyShield } from "./shield";
import { forgetStandstills } from "./standstill";
import { openArena, type Arena } from "./testing/arena";
import { eventually, sleep } from "./testing/helpers";
import { laySite, readSite, unloadSite } from "./testing/siteFixture";
import { iron1Knobs } from "./ironReserve";

// iron1: this file measures the cast at real places, not the iron reserve: the top-up before the lava search (ironTopUp.ts) off.
iron1Knobs.topUp = false;

interface RealCase {
  id: string;
  /** The fixture of the place; or `built`: a place built by commands (the box it fills). */
  site?: string;
  built?: { box: { x0: number; y0: number; z0: number; x1: number; y1: number; z1: number }; commands: string[] };
  /** Where the run's bot stood when the call began (the trace's last result before it). */
  start: [number, number, number];
  /** The armour worn (head, chest, legs, feet; null none), a shield in the offhand. */
  armor: Array<string | null>;
  /** The rest of the inventory at the call (the trace's state). */
  items: Record<string, number>;
  /** A trail line of the cast to cut the first call at, as the run's was cut. */
  cut?: RegExp;
  /** The run's own outcome at the place, for the log. */
  run: string;
}

const IRON = ["iron_helmet", "iron_chestplate", "iron_leggings", "iron_boots"];
/**
 * 13m, built: a lake short of lava on its top but deep (the owner's word: "more come free under them"), in the open air over a
 * stone ground (y 100) far out: still lava 3 wide (x 9105 to 9107), 6 long (z 9103 to 9108), 3 deep (y 98 to 100), walled by the
 * ground's stone. An edge of 4 at x 9105 (the frame's plane), the shore x 9104; off the frame only the 6 top cells at x 9107 (and
 * none 8 to 16 off the shore): the line's finder leaves it ("too little lava past the water's run"), its fetches take the top
 * only. From the front stand (9106, 101, 9106) the top's 6 and 9 under them are in the bucket's reach.
 */
const POOL = {
  box: { x0: 9092, y0: 94, z0: 9094, x1: 9116, y1: 112, z1: 9118 },
  commands: ["fill 9092 94 9094 9116 112 9118 minecraft:air", "fill 9092 94 9094 9116 100 9118 minecraft:stone", "fill 9105 98 9103 9107 100 9108 minecraft:lava"]
};
const CASES: RealCase[] = [
  {
    id: "pool13m",
    built: POOL,
    start: [9100.5, 101, 9105.5],
    armor: ["iron_helmet", "iron_chestplate", "iron_leggings", "iron_boots"],
    items: { iron_pickaxe: 1, stone_pickaxe: 1, cobblestone: 64, water_bucket: 1, flint_and_steel: 1, cooked_beef: 16, iron_sword: 1 },
    run: "built: a lake 3 deep with 6 top cells off the frame"
  },
  {
    id: "z12d-s8",
    site: "13m-z12d-s8-cast",
    start: [13106.5, -54, -18563.3],
    armor: IRON,
    items: { furnace: 1, raw_gold: 1, iron_ingot: 86, stick: 42, cooked_mutton: 2, feather: 2, cooked_beef: 12, white_wool: 1, cooked_chicken: 4, oak_boat: 2, water_bucket: 1, cobbled_deepslate: 222, flint_and_steel: 1, arrow: 11, flint: 2, cooked_porkchop: 20, bone: 3, shield: 2, golden_helmet: 1, oak_door: 3, gravel: 27, crafting_table: 1, stone_pickaxe: 1, iron_sword: 1, cooked_rabbit: 3, iron_pickaxe: 1 },
    // The run: step 10's fifth cell's fetch, the water up and back to (0,1,4) from the helper's top till the standstill watch cut it.
    cut: /^\S+ step 10 \(lava into \(1,3,2\)\)/,
    run: "a room; cut by the standstill watch at 188 s in step 10, step 8 'it is air', cut again at 49 s, lit at the 4th call, 5.0 min"
  },
  {
    id: "z12c-s7",
    site: "13m-z12c-s7-cast",
    start: [-4470.5, -54, 13955.3],
    armor: IRON,
    items: { brown_wool: 2, oak_door: 3, gold_ingot: 4, bow: 1, gravel: 5, stick: 5, flint_and_steel: 1, iron_sword: 1, sandstone: 49, oak_boat: 1, raw_iron: 11, furnace: 3, feather: 1, cooked_porkchop: 6, torch: 3, cooked_chicken: 2, mangrove_planks: 2, andesite: 30, cooked_mutton: 9, cooked_beef: 1, ender_pearl: 1, arrow: 8, bone: 6, cooked_rabbit: 1, iron_pickaxe: 1, flint: 2, cobbled_deepslate: 128, coal: 5, diorite: 6, water_bucket: 1, crafting_table: 2, cobblestone: 31, stone_pickaxe: 2 },
    // The run: step 10's first fetch done, the bot in the water's column (0,1,3), till the standstill watch cut it.
    cut: /^\S+ lava for step 10 \(lava into \(1,0,2\)\)/,
    run: "a 3-long edge; cut by the standstill watch at 246 s in step 10, step 8 '(0,1,2) in sight from none', cut again, step 8 'water cannot be dug', lit at the 7th call, 9.5 min"
  },
  {
    id: "z11y-s7",
    site: "13m-z11y-s7-cast",
    start: [5857.5, -33, -10748.5],
    armor: IRON,
    items: { cobbled_deepslate: 1, stone_pickaxe: 2, torch: 3, oak_door: 3, coal: 23, stone_sword: 1, rotten_flesh: 3, cooked_beef: 19, gold_ingot: 1, flint: 7, bone: 2, cooked_porkchop: 15, gravel: 16, flint_and_steel: 1, raw_gold: 2, raw_iron: 6, cooked_mutton: 2, furnace: 1, leather_boots: 1, black_wool: 1, golden_helmet: 1, raw_copper: 23, stick: 5, water_bucket: 1, crafting_table: 1, cobblestone: 127, spruce_boat: 1, sweet_berries: 59, iron_sword: 1 },
    run: "3-long edges, then a room: step 10 'no face', 'no firm ground behind the shore at (-1,0,2)' twice, a standstill cut, step 8 water, step 9 air, escape_lava, step 4 water; lit at the 12th call, 11.6 min"
  },
  {
    // z11y-s7 from where its bot cast at the first frame (its second call's start, the frame (5843, -56, -10776) beside it): the
    // line's search from the first call's start takes a room beside the lake here (as the fix's); from here the 3-long edge.
    id: "z11y-s7e",
    site: "13m-z11y-s7-cast",
    start: [5844.5, -53, -10774.5],
    armor: IRON,
    items: { cobbled_deepslate: 1, stone_pickaxe: 2, torch: 3, oak_door: 3, coal: 23, stone_sword: 1, rotten_flesh: 3, cooked_beef: 19, gold_ingot: 1, flint: 7, bone: 2, cooked_porkchop: 15, gravel: 16, flint_and_steel: 1, raw_gold: 2, raw_iron: 6, cooked_mutton: 2, furnace: 1, leather_boots: 1, black_wool: 1, golden_helmet: 1, raw_copper: 23, stick: 5, water_bucket: 1, crafting_table: 1, cobblestone: 127, spruce_boat: 1, sweet_berries: 59, iron_sword: 1 },
    run: "its frame at the 3-long edge (5843, -56, -10776): step 10 'no face', then 'no firm ground behind the shore at (-1,0,2)', a standstill cut, step 8 water; lit at the 12th call at another frame, 11.6 min"
  },
  {
    id: "z11m-s8",
    site: "13m-z11m-s8-cast",
    start: [4584.5, -54, 8704.5],
    armor: IRON,
    items: { oak_planks: 1, light_gray_wool: 2, stone_pickaxe: 4, cobbled_deepslate: 364, furnace: 2, cooked_chicken: 2, coal: 21, cooked_beef: 6, cooked_porkchop: 11, flint: 5, water_bucket: 1, flint_and_steel: 1, rotten_flesh: 4, raw_iron: 2, gravel: 24, feather: 1, stone_sword: 1, string: 1, cobblestone: 107, oak_door: 3, cooked_mutton: 4, tuff: 37 },
    run: "a 3-long edge: step 10 'no firm ground behind the shore at (-1,0,2)' after 303 s, lit at the 2nd call (52 s), 6.0 min"
  },
  {
    id: "z11r-s2",
    site: "13m-z11r-s2-cast",
    start: [-2217.5, -54, -5028.5],
    armor: IRON,
    items: { iron_sword: 1, spruce_door: 3, oak_log: 5, feather: 6, white_wool: 1, light_gray_wool: 1, flint: 3, cooked_chicken: 5, arrow: 13, oak_boat: 1, furnace: 1, bone: 1, chicken: 1, shield: 2, baked_potato: 41, flint_and_steel: 1, raw_gold: 5, stick: 5, iron_pickaxe: 1, oak_door: 1, cooked_beef: 10, diamond_sword: 1, gravel: 16, water_bucket: 1, rotten_flesh: 2, cooked_mutton: 3, gold_ingot: 5, stone_pickaxe: 1, cobblestone: 43, cobbled_deepslate: 85, carrot: 35 },
    run: "twice 'too little lava past the water's run' (14 and 22 still lava seen); a room: a dig timeout, step 10 '(1,0,3) is air', step 8 obsidian, a standstill cut, step 9 'no face', step 4 'no still lava in reach'; never lit there (76 min)"
  },
  {
    id: "z11o-s7",
    site: "13m-z11o-s7-cast",
    start: [-12841.6, 84, 9161.2],
    armor: IRON,
    items: { iron_chestplate: 1, coal: 17, feather: 10, birch_planks: 26, bone: 1, birch_door: 3, arrow: 1, cooked_porkchop: 2, furnace: 1, flint_and_steel: 1, birch_boat: 1, raw_copper: 17, stick: 1, moss_block: 5, cooked_beef: 10, gravel: 9, cooked_chicken: 5, stone_pickaxe: 1, chicken: 2, leather_leggings: 1, crafting_table: 1, water_bucket: 1, cobblestone: 128, stone_sword: 1, iron_pickaxe: 1 },
    // The run: step 10's second cell's lava fetched, the defend reflex cut it (a zombie).
    cut: /^\S+ lava for step 10 \(lava into \(1,0,3\)\)/,
    run: "a 3-long edge in the open: cut by the defend reflex at 123 s in step 10, step 8 'water cannot be dug', two more reflex cuts, lit at the 5th call, 4.2 min"
  },
  {
    id: "z11q-s6",
    site: "13m-z11q-s6-cast",
    start: [6274.5, 78, 11887.4],
    armor: [null, "iron_chestplate", "iron_leggings", "iron_boots"],
    items: { oak_planks: 10, wooden_pickaxe: 1, oak_door: 3, coal: 8, white_wool: 4, rotten_flesh: 1, oak_log: 2, cooked_chicken: 4, feather: 6, flint: 3, cooked_mutton: 14, chicken: 1, arrow: 1, gravel: 16, flint_and_steel: 1, iron_pickaxe: 1, bone: 2, andesite: 7, stick: 3, stone_sword: 1, birch_log: 1, oak_boat: 1, stone_pickaxe: 2, cobblestone: 152, water_bucket: 1, cooked_porkchop: 18, granite: 17, furnace: 1 },
    // The run: step 10's sixth cell's lava fetched, the pour into the bot's own cell (12u's), escape_lava cut it.
    cut: /^\S+ lava for step 10 \(lava into \(1,3,3\)\)/,
    run: "an edge of 4 in the open: escape_lava cut it at 121 s in step 10 (the pour into its own cell, before 12u), step 8 'water cannot be dug', lit at the 3rd call, 2.5 min"
  }
];

const WANT = (process.env.CAST13M_CASES ?? "").split(",").map((s) => s.trim()).filter(Boolean);
const REPS = Number(process.env.CAST13M_REPS ?? 1);
const CALLS = Number(process.env.CAST13M_CALLS ?? 6);
const TREE = process.env.CAST13M_TREE ?? "fix";
const CHECK = process.env.CAST13M_ASSERT !== "0";
/** The longest a place is given in all its calls (the run's slowest place took 11.6 min). */
const BUDGET_MS = Number(process.env.CAST13M_BUDGET_S ?? 900) * 1000;

let arena: Arena;
let deaths = 0;
const run = (c: string): Promise<string> => arena.cmd(`execute in minecraft:overworld run ${c}`);
const at1 = (n: number): number => Math.round(n * 10) / 10;

before(async () => {
  arena = await openArena("CastRealBot");
  arena.bot.on("death", () => {
    deaths += 1;
  });
  await arena.cmd("gamerule spawn_mobs false");
});

after(async () => {
  arena?.body.reflexes.stop();
  await arena?.cmd("gamerule spawn_mobs true").catch(() => undefined);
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
  forgetStandstills(arena.bot);
});

async function kit(c: RealCase): Promise<void> {
  await arena.cmd("clear {bot}");
  const slots = ["head", "chest", "legs", "feet"];
  for (let i = 0; i < 4; i++) {
    const item = c.armor[i];
    await arena.cmd(`item replace entity {bot} armor.${slots[i]} with ${item ? `minecraft:${item}` : "minecraft:air"}`);
  }
  await arena.cmd("give {bot} minecraft:shield 1");
  await eventually(() => arena.bot.inventory.items().some((i) => i.name === "shield"), "a shield");
  await readyShield(arena.bot);
  await eventually(() => arena.bot.inventory.slots[45]?.name === "shield", "the shield on");
  for (const [item, n] of Object.entries(c.items)) {
    for (let left = n; left > 0; left -= 64) await arena.cmd(`give {bot} minecraft:${item} ${Math.min(64, left)}`);
  }
  await sleep(1500);
}

for (const c of CASES.filter((x) => WANT.length === 0 || WANT.includes(x.id))) {
  const site = c.site ? readSite(c.site) : null;
  const K = site ? site.kept : c.built!.box;
  const AREA = `x=${K.x0},y=${K.y0},z=${K.z0},dx=${K.x1 - K.x0},dy=${K.y1 - K.y0 + 10},dz=${K.z1 - K.z0}`;
  for (let rep = 1; rep <= REPS; rep++) {
    test(`castPortal at ${c.id}'s place ${rep}: lit (the run: ${c.run})`, { timeout: BUDGET_MS + 240_000 }, async (t) => {
      const bot = arena.bot;
      let commands = 0;
      if (site) commands = await laySite(run, site);
      else {
        await run(`forceload add ${K.x0} ${K.z0} ${K.x1} ${K.z1}`);
        for (const cmd of c.built!.commands) {
          for (let i = 0; i < 100 && !/^Successfully|^No blocks/.test(await run(cmd)); i++) await sleep(200);
          commands++;
        }
      }
      await run(`kill @e[type=!minecraft:player,${AREA}]`);
      await kit(c);
      const [sx, sy, sz] = c.start;
      await run(`tp {bot} ${sx} ${sy} ${sz}`);
      await eventually(() => bot.entity.position.distanceTo(new Vec3(sx, sy, sz)) < 1.5, "at the call's start", 30000);
      const corners: Vec3[] = [];
      for (let x = K.x0; x <= K.x1 + 15; x += 16) for (let z = K.z0; z <= K.z1 + 15; z += 16) corners.push(new Vec3(Math.min(x, K.x1), K.y0, Math.min(z, K.z1)));
      await eventually(() => corners.every((p) => bot.blockAt(p) !== null), "the place seen", 60000);
      await sleep(2500);
      await run(`kill @e[type=!minecraft:player,${AREA}]`);
      await arena.cmd("effect clear {bot}");
      await arena.cmd("effect give {bot} minecraft:saturation 1 20 true");
      const deathsBefore = deaths;
      arena.body.reflexes.start();
      const t0 = Date.now();
      let walks = 0;
      let lastGoal: unknown = null;
      const onGoal = (goal: unknown): void => {
        if (goal && goal !== lastGoal) walks++;
        lastGoal = goal ?? lastGoal;
      };
      bot.on("goal_updated" as never, onGoal as never);
      const marks: string[] = [];
      let cutDone = !c.cut;
      let cutAt = "";
      const onMark = (line: string): void => {
        marks.push(line);
        if (!cutDone && c.cut!.test(line)) {
          cutDone = true;
          cutAt = line.slice(0, 120);
          arena.body.interrupt(`13m drill: cut where ${c.id}'s call was cut`);
        }
      };
      bot.on("cast_mark" as never, onMark as never);
      // CAST13M_DEBUG=1: the digs and the walks' goals with the time and where the bot stood, one line each (the site's dig-out says no marks).
      const debug: string[] = [];
      const dbg = (what: string) => (x: unknown): void => {
        if (process.env.CAST13M_DEBUG !== "1" || debug.length > 400) return;
        const p = bot.entity.position;
        const b = x as { position?: Vec3; name?: string; x?: number; y?: number; z?: number; constructor?: { name?: string } } | null;
        // A goal's class and its cell only: a goal can hold the world (GoalPlaceBlock), whose text would hold the event loop.
        const goal = what === "goal" && b ? ` ${b.constructor?.name ?? "goal"} ${b.x ?? ""},${b.y ?? ""},${b.z ?? ""}` : "";
        debug.push(`${at1((Date.now() - t0) / 1000)} ${what} ${what === "goal" ? "" : (b?.name ?? "")}${what !== "goal" && b?.position ? ` ${b.position}` : ""} @(${at1(p.x)},${at1(p.y)},${at1(p.z)})${goal}`);
      };
      const onDig = dbg("dug");
      const onAbort = dbg("dig_aborted");
      const onGoalDbg = dbg("goal");
      bot.on("diggingCompleted", onDig);
      bot.on("diggingAborted", onAbort);
      bot.on("goal_updated" as never, onGoalDbg as never);
      const hurts: string[] = [];
      let lavaHurts = 0;
      let otherHurts = 0;
      let lastHealth = bot.health;
      const onHealth = (): void => {
        if (bot.health < lastHealth) {
          const p = bot.entity.position;
          const feet = bot.blockAt(p.floored())?.name ?? "?";
          const head = bot.blockAt(p.floored().offset(0, 1, 0))?.name ?? "?";
          const inLava = feet === "lava" || head === "lava" || (bot.entity as unknown as { isInLava?: boolean }).isInLava === true;
          if (inLava) lavaHurts++;
          else otherHurts++;
          hurts.push(`${at1((Date.now() - t0) / 1000)} s ${at1(lastHealth)}->${at1(bot.health)} ${feet}/${head} at (${at1(p.x)}, ${at1(p.y)}, ${at1(p.z)})`);
        }
        lastHealth = bot.health;
      };
      bot.on("health", onHealth);
      const reactions: string[] = [];
      const onReaction = (r: { name?: string; why?: string }): void => {
        if (reactions.length < 30) reactions.push(`${at1((Date.now() - t0) / 1000)} s ${r?.name}: ${String(r?.why ?? "").slice(0, 80)}`);
      };
      bot.on("reaction_start" as never, onReaction as never);
      const outcomes: string[] = [];
      let lit = false;
      let calls = 0;
      let cuts = 0;
      let litAt = 0;
      const code = "try { const r = await mc.castPortal({ maxSeconds: 480 }); return { lit: r.lit, at: r.at, lake: r.lake, along: r.along, seconds: r.seconds, room: !!r.room, fetches: r.fetches }; } catch (e) { return { error: String((e && e.message) || e).slice(0, 400) }; }";
      try {
        while (calls < CALLS && Date.now() - t0 < BUDGET_MS && deaths === deathsBefore) {
          calls++;
          const marksFrom = marks.length;
          await arena.body.reflexes.settled();
          const out = await arena.body.runProgram(code, { timeoutMs: 560_000, standstill: true });
          const raw = typeof out.value === "string" ? (() => { try { return JSON.parse(out.value as string); } catch { return { error: String(out.value) }; } })() : out.value;
          const v = ((raw as { truncated?: boolean; preview?: string } | null)?.truncated ? { error: (raw as { preview: string }).preview } : raw ?? {}) as { lit?: boolean; seconds?: number; room?: boolean; error?: string; fetches?: unknown };
          if (out.status === "interrupted") {
            if (/standstill/.test(out.error?.message ?? "")) cuts++;
            outcomes.push(`call ${calls}: interrupted (${(out.error?.message ?? "").replace(/^aborted: the program was interrupted: /, "").slice(0, 140)}) [its trail: ${marks.slice(Math.max(marksFrom, marks.length - 10)).map((m) => m.slice(0, 150)).join(" / ")}]`);
          } else if (out.status !== "ok") outcomes.push(`call ${calls}: ${out.status} ${out.error?.message?.slice(0, 200) ?? ""}`);
          else if (v.error) outcomes.push(`call ${calls}: ${v.error.slice(0, 260)} [its trail: ${marks.slice(Math.max(marksFrom, marks.length - 8)).map((m) => m.replace(/ @\(.*$/, "").slice(0, 110)).join(" / ")}]`);
          else {
            outcomes.push(`call ${calls}: lit ${v.lit} in ${v.seconds} s${v.room ? " (a room)" : ""} ${JSON.stringify(v.fetches ?? {})}`);
            if (v.lit) {
              lit = true;
              litAt = Date.now();
              break;
            }
          }
          // The model's next turn.
          await sleep(3000);
        }
        await sleep(3000);
      } finally {
        bot.removeListener("goal_updated" as never, onGoal as never);
        bot.removeListener("cast_mark" as never, onMark as never);
        bot.removeListener("diggingCompleted", onDig);
        bot.removeListener("diggingAborted", onAbort);
        bot.removeListener("goal_updated" as never, onGoalDbg as never);
        if (debug.length) t.diagnostic(`CAST13M ${c.id} debug: ${debug.join(" | ")}`);
        bot.removeListener("health", onHealth);
        bot.removeListener("reaction_start" as never, onReaction as never);
        arena.body.reflexes.stop();
      }
      const died = deaths > deathsBefore;
      const portal = bot.findBlocks({ matching: bot.registry.blocksByName.nether_portal.id, maxDistance: 48, count: 1 }).length > 0;
      const fronts = marks.filter((m) => /onto the front stand/.test(m)).length;
      const leftFront = marks.filter((m) => /not from the front stand/.test(m)).map((m) => m.replace(/^\S+ /, "").slice(0, 140));
      t.diagnostic(
        `CAST13M ${c.id} tree=${TREE} rep=${rep}: lit=${lit && portal} calls=${calls} seconds=${Math.round(((litAt || Date.now()) - t0) / 1000)} walks=${walks} front=${fronts}${leftFront.length ? ` left(${leftFront.join(" / ")})` : ""} lavaHurts=${lavaHurts} otherHurts=${otherHurts} standstills=${cuts} dead=${died}${cutAt ? ` cut at "${cutAt}"` : c.cut ? " (no cut: its line never came)" : ""}; laid ${commands}; ${outcomes.join(" | ")}`
      );
      if (hurts.length) t.diagnostic(`CAST13M ${c.id} hurts: ${hurts.slice(0, 16).join(" | ")}`);
      if (reactions.length) t.diagnostic(`CAST13M ${c.id} reactions: ${reactions.join(" | ")}`);
      t.diagnostic(`CAST13M ${c.id} trail: ${marks.slice(-30).map((m) => m.slice(0, 160)).join(" | ")}`);
      if (site) await unloadSite(run, site);
      else await run(`forceload remove ${K.x0} ${K.z0} ${K.x1} ${K.z1}`).catch(() => undefined);
      if (CHECK) {
        assert.equal(died, false, "the bot died");
        assert.ok(lit && portal, `the portal lit at ${c.id}'s place (${outcomes.join(" | ")})`);
      }
    });
  }
}
