// Round 18i on the server (docs/phases/18i.md): mc.castPortal at z18b-s2's lake (59 to 64 min), where step 10 failed three
// times at (1,3,3), "stayed lava (taken back): the water does not reach it": leaf litter stood in the helper's cell (0,2,2), step 7
// took it for its helper, the water of step 9 washed it away and fell past y 3 to the shore (castPathRules' note, 5m), and the calls
// back at the frame took step 7 as done; the second call's kit fill walked to the frame's own water and towered on the front stand's
// way (2,1,2) (2,1,3).
// The place (fixtures/sites/18i-z18b-s2-cast): the box as the seed mcagent-eval generates it (dumpSite on server 8, whose world
// had none of these chunks), laid at its own coordinates on server 2. The run's world (server-data-2/world.z18b-s2-death, read
// offline) differs from it outside the bot's work too: its plants (leaf litter, grass) at 116 cells of the box came out otherwise.
// The frame the run took: origin (1260, 70, 4717), lake +z, along +x. The bot starts where the run's first call began
// (1259.5, 72, 4713.4) with the run's kit at the call (59.2 min), vanilla perception, mobs off, the reflexes and the standstill
// watch on; mc.castPortal in programs as the model's, again after a failure (up to CAST18I_CALLS, 3 s between), until lit.
// The arms (CAST18I_ARM, castPortal.ts castHelperKnobs): "line" (all off), "fix" (all on, as shipped), "recheck", "last",
// "callback" (each alone).
// The cases (CAST18I, a comma list): "seed" (the place exactly as dumped), "run" (the call as the run's: the place with leaf litter in
// the helper's cell (0,2,2), as the run's step 7 met it: docs/phases/18i.md section 2), "gone" (the run's frame as its first call
// left it: cast to step 9 but (1,3,3), the water at (0,1,4), (0,2,2) not there, the bot on the front stand with the empty bucket as
// the run's second call began; every call a call back at a frame begun).
// One CAST18I line per rep: lit, calls, seconds, each call's outcome; CAST18I_TRACE=1 adds every dig and place in the frame's box
// with its caller, and the box's block changes ((0,2,2) and the front stand's way first) with the cast's last trail line.
//   CAST18I=run CAST18I_ARM=line npx tsx tools/coordinator/lockrun.ts 2 "18i run line" --limit 60 --
//     npx tsx --test --test-concurrency=1 --test-force-exit src/body/castHelper18i.itest.ts
import assert from "node:assert/strict";
import { after, before, beforeEach, test } from "node:test";
import { Vec3 } from "vec3";
import { castHelperKnobs } from "./castPortal";
import { forgetCasts } from "./castMemory";
import { forgetLavaEscapes } from "./lavaEscape";
import { OPEN, VANILLA, setPerception } from "./perception";
import { setReacting } from "./reacting";
import { readyShield } from "./shield";
import { forgetStandstills } from "./standstill";
import { openArena, type Arena } from "./testing/arena";
import { eventually, sleep } from "./testing/helpers";
import { laySite, readSite, unloadSite } from "./testing/siteFixture";
import { iron1Knobs } from "./ironReserve";

// iron1: this file measures the cast at its places, not the iron reserve: the top-up before the lava search (ironTopUp.ts) off.
iron1Knobs.topUp = false;

const ONLY = (process.env.CAST18I ?? "run").split(",").map((s) => s.trim()).filter(Boolean);
const ARM = (process.env.CAST18I_ARM ?? "fix").trim().toLowerCase();
const REPS = Number(process.env.CAST18I_REPS ?? 4);
const CALLS = Number(process.env.CAST18I_CALLS ?? 4);
const TRACE = process.env.CAST18I_TRACE === "1";
const CHECK = process.env.CAST18I_ASSERT !== "0";
const BUDGET_MS = Number(process.env.CAST18I_BUDGET_S ?? 600) * 1000;

/** The run's frame: origin, lake +z, along +x. Scheme (x, z, y) to world (1260 + z, 70 + y, 4717 + x). */
const O = { x: 1260, y: 70, z: 4717 };
const W = (x: number, z: number, y: number): Vec3 => new Vec3(O.x + z, O.y + y, O.z + x);
const S = (p: { x: number; y: number; z: number }): string => `(${Math.floor(p.z) - O.z},${Math.floor(p.x) - O.x},${Math.floor(p.y) - O.y})`;
const inBox = (p: { x: number; y: number; z: number }): boolean => {
  const [x, z, y] = [Math.floor(p.z) - O.z, Math.floor(p.x) - O.x, Math.floor(p.y) - O.y];
  return x >= -2 && x <= 3 && z >= -1 && z <= 4 && y >= 0 && y <= 5;
};
const START: [number, number, number] = [1259.5, 72, 4713.4];
/** z18b-s2's inventory at the call (59.16 min), worn iron armour, a shield in the off hand. */
const KIT: Record<string, number> = {
  crafting_table: 1, furnace: 2, cooked_chicken: 17, stone_pickaxe: 1, cooked_mutton: 21, iron_sword: 1, cobblestone: 107, chicken: 1,
  water_bucket: 1, oak_planks: 4, oak_log: 5, feather: 20, white_wool: 6, oak_boat: 2, stick: 2, coal: 19, oak_door: 3, golden_helmet: 1,
  cooked_beef: 18, iron_pickaxe: 1, flint_and_steel: 1, gravel: 9, birch_planks: 2, birch_log: 2, cooked_porkchop: 8, leather: 2, raw_gold: 2,
  rotten_flesh: 2, stone_sword: 1
};
const IRON = ["iron_helmet", "iron_chestplate", "iron_leggings", "iron_boots"];

let arena: Arena;
let deaths = 0;
const run = (c: string): Promise<string> => arena.cmd(`execute in minecraft:overworld run ${c}`);
const at1 = (n: number): number => Math.round(n * 10) / 10;

function setArm(): void {
  castHelperKnobs.recheck = ARM === "fix" || ARM === "recheck";
  castHelperKnobs.lastResort = ARM === "fix" || ARM === "last";
  castHelperKnobs.callBack = ARM === "fix" || ARM === "callback";
}

before(async () => {
  arena = await openArena("CastHelperBot");
  arena.bot.on("death", () => {
    deaths += 1;
  });
  await arena.cmd("gamerule spawn_mobs false");
  setPerception(arena.bot, VANILLA);
});

after(async () => {
  arena?.body.reflexes.stop();
  castHelperKnobs.recheck = true;
  castHelperKnobs.lastResort = true;
  castHelperKnobs.callBack = true;
  if (arena) setPerception(arena.bot, OPEN);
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

/** The kit; `waterInFrame`: the water bucket's water stands in the frame (an empty bucket carried instead). */
async function kit(waterInFrame = false): Promise<void> {
  await arena.cmd("clear {bot}");
  const slots = ["head", "chest", "legs", "feet"];
  for (let i = 0; i < 4; i++) await arena.cmd(`item replace entity {bot} armor.${slots[i]} with minecraft:${IRON[i]}`);
  await arena.cmd("give {bot} minecraft:shield 1");
  await eventually(() => arena.bot.inventory.items().some((i) => i.name === "shield"), "a shield");
  await readyShield(arena.bot);
  await eventually(() => arena.bot.inventory.slots[45]?.name === "shield", "the shield on");
  for (const [item, n] of Object.entries(KIT)) for (let left = n; left > 0; left -= 64) await arena.cmd(`give {bot} minecraft:${waterInFrame && item === "water_bucket" ? "bucket" : item} ${Math.min(64, left)}`);
  await sleep(1500);
}

/**
 * The run's frame as its first call left it (the case gone), set by command over the place as generated: the frame's obsidian but
 * `missing` (scheme cells), the water's obsidian beyond it, the tower and (1,0,4), the helper (0,3,2) and, unless `noHelper`,
 * (0,2,2), the edge's opening air, the cells of step 8 air, the water at (0,1,4). The front stand's way (2,1,2) open: the run's
 * second call put its cobblestones there itself (docs/phases/18i.md section 1, item 6).
 */
async function frameAsLeft(missing: Array<[number, number, number]>, noHelper: boolean): Promise<void> {
  const set = (c: [number, number, number], block: string): Promise<string> => run(`setblock ${W(...c).x} ${W(...c).y} ${W(...c).z} ${block}`);
  const frame: Array<[number, number, number]> = [[1, 1, 0], [1, 2, 0], [1, 0, 1], [1, 0, 2], [1, 0, 3], [1, 3, 1], [1, 3, 2], [1, 3, 3], [1, 1, 4], [1, 2, 4]];
  for (const c of frame) await set(c, missing.some((m) => m.join() === c.join()) ? "minecraft:air" : "minecraft:obsidian");
  // The water's obsidian beyond the frame (step 2's (2,1,1), step 3's (2,2,1)).
  await set([2, 1, 1], "minecraft:obsidian");
  await set([2, 2, 1], "minecraft:obsidian");
  for (const c of [[0, 0, 2], [0, 0, 3], [0, 0, 4], [1, 0, 4], [0, 3, 2]] as Array<[number, number, number]>) await set(c, "minecraft:cobblestone");
  await set([0, 2, 2], noHelper ? "minecraft:air" : "minecraft:cobblestone");
  for (const c of [[1, 1, 1], [1, 2, 1], [1, 1, 2], [1, 2, 2], [1, 1, 3], [1, 2, 3], [0, 1, 2], [0, 1, 3], [-1, 1, 2]] as Array<[number, number, number]>) await set(c, "minecraft:air");
  await set([0, 1, 4], "minecraft:water");
}

for (const kind of ONLY) {
  const site = readSite("18i-z18b-s2-cast");
  const K = site.kept;
  const AREA = `x=${K.x0},y=${K.y0},z=${K.z0},dx=${K.x1 - K.x0},dy=${K.y1 - K.y0 + 10},dz=${K.z1 - K.z0}`;
  for (let rep = 1; rep <= REPS; rep++) {
    test(`18i castPortal at z18b-s2's lake, ${kind}, arm ${ARM}, rep ${rep}`, { timeout: BUDGET_MS + 300_000 }, async (t) => {
      setArm();
      const bot = arena.bot;
      const commands = await laySite(run, site);
      await run(`kill @e[type=!minecraft:player,${AREA}]`);
      await kit(kind === "gone");
      // The run's world: a block that is no full block in the helper's cell (leaf litter, as round it), as the run's step 7 met it.
      if (kind === "run") await run(`setblock ${W(0, 2, 2).x} ${W(0, 2, 2).y} ${W(0, 2, 2).z} minecraft:leaf_litter[facing=north,segment_amount=2]`);
      if (kind === "gone") await frameAsLeft([[1, 3, 3]], true);
      // The calls back begin where the run's second call began: on the front stand (2,2,2).
      const [sx, sy, sz] = kind === "gone" ? [W(2, 2, 2).x + 0.5, W(2, 2, 2).y, W(2, 2, 2).z + 0.5] : START;
      await run(`tp {bot} ${sx} ${sy} ${sz}`);
      await eventually(() => bot.entity.position.distanceTo(new Vec3(sx, sy, sz)) < 1.5, "at the call's start", 30000);
      await eventually(() => bot.blockAt(W(1, 0, 1)) !== null && bot.blockAt(new Vec3(K.x1, K.y0, K.z1)) !== null, "the place seen", 60000);
      await sleep(2500);
      await run(`kill @e[type=!minecraft:player,${AREA}]`);
      await arena.cmd("effect clear {bot}");
      await arena.cmd("effect give {bot} minecraft:saturation 1 20 true");
      if (kind === "gone") {
        // The frame begun, in the bot's book as the first call left it (a call back at it resumes it).
        const { noteCastFrame } = await import("./lavaLakes");
        const lava: Vec3[] = [];
        for (let x = 2; x <= 6; x++) for (let z = -1; z <= 6; z++) if (bot.blockAt(W(x, z, 1))?.name === "lava") lava.push(W(x, z, 1));
        const plan = { frame: { origin: new Vec3(O.x, O.y, O.z), lake: new Vec3(0, 0, 1), along: new Vec3(1, 0, 0) }, three: false, digs: [] } as never;
        const steps = ["1 helper at (1,2,1)", "2 water at (1,1,1): (1,0,1) obsidian", "3 helper away: (1,3,1) obsidian", "4 floor (1,1,0) (1,2,0) obsidian", "5 tower (0,0,2..4)", "6 block at (1,0,4)", "7 helpers (0,2,2) (0,3,2)", "9 water moved to (0,1,4)"];
        const f = noteCastFrame(bot, plan, lava, steps);
        f.why = "step 10 (lava into (1,3,3)): (1,3,3) stayed lava (taken back): the water does not reach it";
      }
      const deathsBefore = deaths;
      arena.body.reflexes.start();
      const t0 = Date.now();
      const marks: string[] = [];
      const trace: string[] = [];
      const say = (line: string): void => {
        if (trace.length < 600) trace.push(`${at1((Date.now() - t0) / 1000)} ${line}`);
      };
      const onMark = (line: string): void => {
        marks.push(line);
      };
      bot.on("cast_mark" as never, onMark as never);
      const last = (): string => (marks.length ? marks[marks.length - 1].replace(/ @\(.*$/, "").slice(0, 90) : "-");
      // The digs and places in the frame's box, with their callers; the box's block changes.
      const origDig = bot.dig.bind(bot);
      const origPlace = bot.placeBlock.bind(bot);
      const caller = (): string =>
        (new Error().stack ?? "")
          .split("\n")
          .slice(2)
          .filter((l) => /src[\\/]body/.test(l) && !/castHelper18i/.test(l))
          .slice(0, 4)
          .map((l) => l.replace(/^\s*at /, "").replace(/\(.*[\\/](\w+\.ts):(\d+):\d+\)/, "$1:$2").replace(/^.*[\\/](\w+\.ts):(\d+):\d+$/, "$1:$2"))
          .join(" < ");
      if (TRACE) {
        (bot as unknown as { dig: unknown }).dig = (block: { position: Vec3; name: string }, ...rest: unknown[]) => {
          if (inBox(block.position)) say(`DIG ${block.name} ${S(block.position)} [${last()}] ${caller()}`);
          return (origDig as (...a: unknown[]) => Promise<void>)(block, ...rest);
        };
        (bot as unknown as { placeBlock: unknown }).placeBlock = (ref: { position: Vec3 }, face: Vec3) => {
          const p = ref.position.plus(face);
          if (inBox(p)) say(`PLACE ${S(p)} [${last()}] ${caller()}`);
          return origPlace(ref as never, face);
        };
      }
      const onBlock = (old: { name: string; position: Vec3 } | null, now: { name: string; position: Vec3 }): void => {
        if (!TRACE || !now || !inBox(now.position) || old?.name === now.name) return;
        const key = S(now.position);
        const watched = ["(0,2,2)", "(0,3,2)", "(2,1,2)", "(2,1,3)"].includes(key);
        if (!watched && (now.name === "water" || old?.name === "water")) return;
        say(`${watched ? "WATCH " : ""}${key} ${old?.name ?? "?"} -> ${now.name} [${last()}] @${S(bot.entity.position)}`);
      };
      bot.on("blockUpdate", onBlock as never);
      const outcomes: string[] = [];
      let lit = false;
      let calls = 0;
      let litAt = 0;
      const code = "try { const r = await mc.castPortal({ maxSeconds: 480 }); return { lit: r.lit, seconds: r.seconds, resumed: r.resumed ? true : false, steps: r.steps }; } catch (e) { return { error: String((e && e.message) || e).slice(0, 500) }; }";
      try {
        while (calls < CALLS && Date.now() - t0 < BUDGET_MS && deaths === deathsBefore) {
          calls++;
          const from = marks.length;
          await arena.body.reflexes.settled();
          const out = await arena.body.runProgram(code, { timeoutMs: 560_000, standstill: true });
          const raw = typeof out.value === "string" ? (() => { try { return JSON.parse(out.value as string); } catch { return { error: String(out.value) }; } })() : out.value;
          const v = ((raw as { truncated?: boolean; preview?: string } | null)?.truncated ? { error: (raw as { preview: string }).preview } : raw ?? {}) as { lit?: boolean; seconds?: number; error?: string; resumed?: boolean };
          const cells = `(0,2,2) ${bot.blockAt(W(0, 2, 2))?.name}, (1,3,3) ${bot.blockAt(W(1, 3, 3))?.name}, (2,1,2) ${bot.blockAt(W(2, 1, 2))?.name}`;
          if (out.status !== "ok") outcomes.push(`call ${calls}: ${out.status} ${(out.error?.message ?? "").slice(0, 160)} [${cells}]`);
          else if (v.error) outcomes.push(`call ${calls}: ${v.error.slice(0, 220)} [${cells}] [its trail: ${marks.slice(Math.max(from, marks.length - 6)).map((m) => m.replace(/ @\(.*$/, "").slice(0, 110)).join(" / ")}]`);
          else {
            outcomes.push(`call ${calls}: lit ${v.lit} in ${v.seconds} s${v.resumed ? " (resumed)" : ""} [${cells}]`);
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
        bot.removeListener("cast_mark" as never, onMark as never);
        bot.removeListener("blockUpdate", onBlock as never);
        (bot as unknown as { dig: unknown }).dig = origDig;
        (bot as unknown as { placeBlock: unknown }).placeBlock = origPlace;
        arena.body.reflexes.stop();
      }
      const died = deaths > deathsBefore;
      const portal = bot.findBlocks({ matching: bot.registry.blocksByName.nether_portal.id, maxDistance: 32, count: 1 }).length > 0;
      const recheck = marks.filter((m) => /18i/.test(m)).map((m) => m.replace(/ @\(.*$/, "").replace(/^\S+ /, "").slice(0, 140));
      t.diagnostic(`CAST18I ${kind} arm=${ARM} rep=${rep}: lit=${lit && portal} calls=${calls} seconds=${Math.round(((litAt || Date.now()) - t0) / 1000)} dead=${died} laid=${commands}; ${outcomes.join(" | ")}${recheck.length ? `; 18i: ${recheck.join(" / ")}` : ""}`);
      if (TRACE) {
        t.diagnostic(`CAST18I ${kind} trace: ${trace.join(" | ")}`);
        t.diagnostic(`CAST18I ${kind} trail: ${marks.map((m) => m.slice(0, 150)).join(" | ")}`);
      } else t.diagnostic(`CAST18I ${kind} trail: ${marks.slice(-25).map((m) => m.slice(0, 150)).join(" | ")}`);
      await unloadSite(run, site);
      if (CHECK) {
        assert.equal(died, false, "the bot died");
        assert.ok(lit && portal, `the portal lit (${outcomes.join(" | ")})`);
      }
    });
  }
}
