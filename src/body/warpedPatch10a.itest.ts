// Round 10a, the owner's addition on the server: a small patch of warped forest is no forest; the hunt looks round
// there for more, and does not keep walking back to it. The owner, 2026-11-25 (translated): "only a small
// patch of warped forest should not count as a forest when hardly any endermen spawn there; he should look round whether
// there is more warped forest, but if not, not keep walking to that one patch". In z9x-s6 the model called
// mc.pearlHunt({ forest: (-1937, 63, -2104) }) again and again: a patch of the warped forest's biome at a basalt delta's
// edge (on the shared seed `locate biome` finds no other warped forest within 300 of it), "no enderman in sight" each
// time.
//
// The site: a real warped forest of the seed (PATCH10A_FOREST, a place on its floor found with `locate biome` and the
// round's judge script on server 1), its ground as generated; a start some way from it (PATCH10A_START), and by the start
// a patch built by command while the bot is away (3 by 3 warped nylium, a stem, roots, its biome cells set to the warped
// forest's): what z9x-s6 met, put where a real forest is in reach. The bot in the run's Nether kit (fire resistance and
// resistance, so the delta's fires and the fights do not end a rep), the vanilla profile, the reflexes on; the Nether's
// own mobs as they come (no sweep: the endermen are the point).
// The program as z9x-s6's model sent it: `return await mc.pearlHunt({ pearls: 14, minutes: 3, forest: <the patch> })`, called
// again whenever it ends or a reflex cuts it, for PATCH10A_MINUTES (default 12). Measured: each call's
// walks (to the forest given, to the forest seen, the search), the seconds spent within 16 of the patch and in the real
// forest (40 or more from the patch with its blocks within 8), the endermen within 48 there, the pearls. The patch is put
// 60 or more from the forest's nearest block (a patch by a forest is that forest's edge: warpedForest.ts forestLeftWhy). The file names only what the line has too
// (the round's functions by a dynamic import), so it runs on the line for the A/B; PATCH10A_ASSERT=0 measures only.
// Needs a running server (npm run server:up).
import assert from "node:assert/strict";
import { after, before, beforeEach, describe, test } from "node:test";
import { Vec3 } from "vec3";
import type { Vec3Like } from "../core/worldState";
import { forgetPearlHunt } from "./pearlHunt";
import { arriveAsByPortal } from "../eval/setup";
import { forgetSearch } from "./fortressSearch";
import { OPEN, VANILLA, setPerception } from "./perception";
import { setReacting } from "./reacting";
import { readyShield } from "./shield";
import { openArena, type Arena } from "./testing/arena";
import { inDim, useArena } from "./testing/falls";
import { arenaHelpers, eventually, sleep } from "./testing/helpers";
import { resetWarpedForest } from "./warpedForest";

const REPS = Number(process.env.PATCH10A_REPS ?? 1);
const ONLY = (process.env.PATCH10A ?? "").split(",").filter(Boolean);
const want = (name: string): boolean => ONLY.length === 0 || ONLY.includes(name);
/** The patch case's places are the site's (a real forest of the seed found on the server): without them it is skipped (the coordinator's review: a chain without them put the bot at (0, 0, 0) and it fell out of the world). */
const SITE = ["PATCH10A_FOREST", "PATCH10A_START", "PATCH10A_PATCH"].every((k) => process.env[k]);

const LABEL = process.env.PATCH10A_LABEL ?? "";
const ASSERT = process.env.PATCH10A_ASSERT !== "0";
const MINUTES = Number(process.env.PATCH10A_MINUTES ?? 12);
const parse = (s: string | undefined, fallback: Vec3Like): Vec3Like => {
  if (!s) return fallback;
  const [x, y, z] = s.split(",").map(Number);
  return { x, y, z };
};
const FOREST = parse(process.env.PATCH10A_FOREST, { x: 0, y: 0, z: 0 });
/** The "ground" case's arrival column, far from any fortress and forest (fortressMemory9a's first start). */
const GROUND = parse(process.env.PATCH10A_GROUND, { x: -19962, y: 0, z: 2977 });
/** The "ground" case: each search's time, called again after a reflex's cut as the model does. */
const GROUND_SECONDS = Number(process.env.PATCH10A_GROUND_SECONDS ?? 150);
const START = parse(process.env.PATCH10A_START, { x: 0, y: 0, z: 0 });
/** The patch: its floor's corner (3 by 3 from there), at the start's floor level, PATCH10A_PATCH or 12 from the start away from the forest. */
const PATCH = parse(process.env.PATCH10A_PATCH, { x: 0, y: 0, z: 0 });

let arena: Arena;
const h = arenaHelpers(() => arena);
let deaths = 0;
const nether = (c: string): Promise<string> => inDim("the_nether", c);
const flat = (a: Vec3Like, b: Vec3Like): number => Math.hypot(a.x - b.x, a.z - b.z);

before(async () => {
  arena = await openArena("Patch10aBot");
  useArena(arena);
  arena.bot.on("death", () => {
    deaths += 1;
  });
});

after(async () => {
  arena?.body.reflexes.stop();
  setPerception(arena.bot, OPEN);
  await arena?.cmd("execute in minecraft:overworld run tp {bot} 8200.5 200 8200.5").catch(() => undefined);
  await sleep(1500);
  await arena?.reset().catch(() => undefined);
  await arena?.close();
});

beforeEach(async () => {
  arena.body.reflexes.stop();
  await arena.body.reflexes.settled();
  setReacting(arena.bot, null);
  await arena.reset().catch(async () => {
    await sleep(3000);
    await arena.reset();
  });
  forgetPearlHunt(arena.bot);
  forgetSearch(arena.bot);
  resetWarpedForest(arena.bot);
});

/** The patch, built while the bot is in the overworld (it comes with its chunks, as a patch of the seed's does). */
async function buildPatch(): Promise<void> {
  const { x, y, z } = PATCH;
  await nether(`forceload add ${x - 8} ${z - 8} ${x + 8} ${z + 8}`);
  await nether(`fill ${x} ${y} ${z} ${x + 2} ${y} ${z + 2} minecraft:warped_nylium`);
  await nether(`fill ${x} ${y + 1} ${z} ${x + 2} ${y + 3} ${z + 2} minecraft:air`);
  await nether(`setblock ${x + 1} ${y + 1} ${z + 1} minecraft:warped_stem`);
  await nether(`setblock ${x} ${y + 1} ${z} minecraft:warped_roots`);
  await nether(`setblock ${x + 2} ${y + 1} ${z + 2} minecraft:warped_roots`);
  await nether(`fillbiome ${x} ${y - 2} ${z} ${x + 3} ${y + 3} ${z + 3} minecraft:warped_forest`);
  await nether(`forceload remove ${x - 8} ${z - 8} ${x + 8} ${z + 8}`);
}

async function kit(): Promise<void> {
  for (const [slot, item] of [["head", "golden_helmet"], ["chest", "iron_chestplate"], ["legs", "iron_leggings"], ["feet", "iron_boots"]]) {
    await arena.cmd(`item replace entity {bot} armor.${slot} with minecraft:${item}`);
  }
  await h.give("iron_sword");
  await h.give("iron_pickaxe");
  await h.give("stone_pickaxe");
  await h.give("shield", 3);
  await h.give("oak_boat", 2);
  await h.give("cooked_beef", 24);
  await h.give("netherrack", 64);
  await h.give("oak_log", 8);
  await readyShield(arena.bot);
  await eventually(() => arena.bot.inventory.slots[45]?.name === "shield" && arena.bot.inventory.slots[5]?.name === "golden_helmet", "the kit on");
  await arena.cmd("effect give {bot} minecraft:fire_resistance 1800 0 true");
  await arena.cmd("effect give {bot} minecraft:resistance 1800 1 true");
}

const count = (name: string): number => arena.bot.inventory.items().filter((i) => i.name === name).reduce((n, i) => n + i.count, 0);

type Hooks = { sightingsToHunt?: (bot: unknown) => unknown[] } | null;

describe("10a: a patch of warped forest is no forest; the hunt does not keep walking back to it", () => {
  for (let rep = 1; rep <= REPS; rep++) {
    test(`patch ${rep}: the model's calls with the patch given, a real forest of the seed in reach`, { skip: !want("patch") || (!SITE && "PATCH10A_FOREST, PATCH10A_START and PATCH10A_PATCH not given (the record's section on the site)"), timeout: (MINUTES + 6) * 60_000 }, async () => {
      const bot = arena.bot;
      const mod = (await import(`./warpedForest${""}`).catch(() => null)) as Hooks;
      await buildPatch();
      await kit();
      setPerception(bot, VANILLA);
      await nether(`tp ${bot.username} ${START.x + 0.5} ${START.y} ${START.z + 0.5}`);
      await eventually(() => String(bot.game.dimension).includes("nether") && flat(bot.entity.position, { x: START.x + 0.5, y: 0, z: START.z + 0.5 }) < 1 && bot.blockAt(new Vec3(PATCH.x + 1, PATCH.y, PATCH.z + 1))?.name === "warped_nylium", "at the start, the patch at the client", 30000);
      await sleep(3500);
      resetWarpedForest(bot);
      forgetPearlHunt(bot);
      forgetSearch(bot);
      const deathsBefore = deaths;
      const lines: string[] = [];
      const onLine = (l: unknown): void => {
        lines.push(`${Math.round((Date.now() - t0) / 1000)} ${String(l)}`);
      };
      bot.on("pearl_hunt" as never, onLine as never);
      const t0 = Date.now();
      const patchMid = { x: PATCH.x + 1, y: PATCH.y, z: PATCH.z + 1 };
      let atPatch = 0;
      let inForest = 0;
      let firstInForest: number | null = null;
      let endermenSeen = 0;
      // In the real forest: 40 or more from the patch with the forest's blocks within 8 (the F3 biome's name is empty on
      // this server: the record's section 8).
      const kinds = ["warped_nylium", "warped_stem", "warped_wart_block", "warped_roots", "nether_sprouts", "twisting_vines", "warped_fungus"];
      const ids = kinds.map((k) => bot.registry.blocksByName[k]?.id).filter((v): v is number => v !== undefined);
      const sampler = setInterval(() => {
        const p = bot.entity.position;
        if (flat(p, patchMid) <= 16) atPatch += 1;
        if (flat(p, patchMid) >= 40 && bot.findBlocks({ matching: ids, maxDistance: 8, count: 1 }).length > 0) {
          inForest += 1;
          firstInForest ??= Math.round((Date.now() - t0) / 1000);
          if (Object.values(bot.entities).some((e) => e.name === "enderman" && e.position.distanceTo(p) <= 48)) endermenSeen += 1;
        }
      }, 1000);
      const calls: Array<{ at: number; status: string; stoppedBecause?: string; walkedToPatch: boolean; left?: string; error?: string }> = [];
      try {
        arena.body.reflexes.start();
        while (Date.now() - t0 < MINUTES * 60_000 && deaths === deathsBefore) {
          const from = lines.length;
          const left = MINUTES * 60_000 - (Date.now() - t0);
          if (left < 20_000) break;
          const r = await arena.body.runProgram(`return await mc.pearlHunt({ pearls: 14, minutes: ${Math.max(0.5, Math.min(3, (left - 10_000) / 60_000)).toFixed(2)}, forest: { x: ${patchMid.x}, y: ${patchMid.y}, z: ${patchMid.z} } });`, { timeoutMs: 600_000 });
          const v = (r.value ?? {}) as { stoppedBecause?: string; left?: string };
          const mine = lines.slice(from);
          calls.push({ at: Math.round((Date.now() - t0) / 1000), status: r.status, ...(v.stoppedBecause ? { stoppedBecause: v.stoppedBecause } : {}), walkedToPatch: mine.some((l) => l.includes(`to the forest given at (${patchMid.x}, ${patchMid.y}, ${patchMid.z})`)), ...(v.left ? { left: v.left } : {}), ...(r.error ? { error: `${r.error.code}: ${r.error.message.slice(0, 120)}` } : {}) });
          console.log(`${LABEL} PATCH ${rep} CALL ${calls.length} @${calls[calls.length - 1].at}s ${r.status} ${v.stoppedBecause ?? r.error?.message.slice(0, 100) ?? ""}; to the patch: ${calls[calls.length - 1].walkedToPatch}; ${mine.slice(0, 14).map((l) => l.slice(0, 170)).join(" | ")}`);
          await sleep(500);
        }
      } finally {
        clearInterval(sampler);
        bot.removeListener("pearl_hunt" as never, onLine as never);
        arena.body.reflexes.stop();
        await arena.body.reflexes.settled();
        setPerception(bot, OPEN);
      }
      const toPatchAfterFirst = calls.slice(1).filter((c) => c.walkedToPatch).length;
      const huntable = mod?.sightingsToHunt?.(bot)?.length;
      console.log(`${LABEL} PATCH ${rep} RESULT: ${calls.length} calls in ${Math.round((Date.now() - t0) / 1000)} s; walks to the patch after the first call: ${toPatchAfterFirst} of ${calls.length - 1}; ${atPatch} s within 16 of the patch, ${inForest} s in the real forest (first at ${firstInForest ?? "-"} s), ${endermenSeen} s with an enderman within 48 there; pearls ${count("ender_pearl")}; alive ${deaths === deathsBefore}; forests to hunt ${huntable ?? "(the line)"}; at (${bot.entity.position.x.toFixed(1)}, ${bot.entity.position.y.toFixed(1)}, ${bot.entity.position.z.toFixed(1)})`);
      assert.ok(deaths === deathsBefore, "alive");
      if (!ASSERT) return;
      assert.equal(toPatchAfterFirst, 0, "no walk back to the patch after the first call");
      assert.ok(firstInForest !== null, "the real forest reached");
    });
  }

  // The owner, 2026-11-25: does the pearl hunt's forest search avoid the places visited already? The fortress
  // search walks first (150 s), then the hunt with no forest known searches outward for one (150 s): how much of the
  // hunt's way lies on the ground the fortress search covered (its 16 by 16 cells within 48 of its way). The line's forest
  // search has a memory of its own (none of that ground); the fix's counts the fortress search's ground as searched.
  for (let rep = 1; rep <= REPS; rep++) {
    test(`ground ${rep}: after a fortress search, the hunt's search for a forest on new ground`, { skip: !want("ground"), timeout: 900_000 }, async () => {
      const bot = arena.bot;
      await arena.cmd("effect give {bot} minecraft:resistance 600 4 true");
      await arena.cmd("effect give {bot} minecraft:fire_resistance 600 0 true");
      const why = await arriveAsByPortal(bot, (c) => arena.cmd(c), { x: GROUND.x, z: GROUND.z });
      assert.equal(why, null, `the arrival by ${GROUND.x},${GROUND.z}`);
      await kit();
      await arena.cmd("effect give {bot} minecraft:resistance 600 4 true");
      await arena.cmd("effect give {bot} minecraft:saturation 600 0 true");
      setPerception(bot, VANILLA);
      await sleep(3500);
      forgetSearch(bot);
      forgetPearlHunt(bot);
      resetWarpedForest(bot);
      const start = bot.entity.position.clone();
      const cellOf = (x: number, z: number): string => `${Math.floor(x / 16)},${Math.floor(z / 16)}`;
      const fortressCells = new Set<string>();
      const huntTrack: Array<{ x: number; z: number }> = [];
      let phase: "fortress" | "hunt" = "fortress";
      const sampler = setInterval(() => {
        const p = bot.entity.position;
        if (phase === "fortress") {
          for (let dx = -3; dx <= 3; dx++) for (let dz = -3; dz <= 3; dz++) if (Math.hypot(dx * 16, dz * 16) <= 48) fortressCells.add(cellOf(p.x + dx * 16, p.z + dz * 16));
        } else huntTrack.push({ x: p.x, z: p.z });
      }, 500);
      const legs: string[] = [];
      const onTrail = (l: unknown): void => {
        const line = String(l);
        if (/the leg|round at .* leg 1 /.test(line) && legs.length < 12) legs.push(line.slice(0, 140));
      };
      bot.on("fortress_search" as never, onTrail as never);
      arena.body.reflexes.start();
      // Each search for its time, called again when a reflex cut it (the search goes on where it stopped).
      const runFor = async (code: (left: number) => string): Promise<{ last: Awaited<ReturnType<typeof arena.body.runProgram>>; calls: number }> => {
        const until = Date.now() + GROUND_SECONDS * 1000;
        let last: Awaited<ReturnType<typeof arena.body.runProgram>> | null = null;
        let calls = 0;
        while (Date.now() < until - 10_000) {
          calls += 1;
          last = await arena.body.runProgram(code(Math.round((until - Date.now()) / 1000)), { timeoutMs: GROUND_SECONDS * 1000 + 60_000 });
          if (last.status === "ok") break;
          await sleep(1000);
        }
        return { last: last!, calls };
      };
      let fortress: Awaited<ReturnType<typeof arena.body.runProgram>>;
      let hunt: Awaited<ReturnType<typeof arena.body.runProgram>>;
      let calls = "";
      try {
        const f = await runFor((left) => `return await mc.findFortress({ maxSeconds: ${Math.max(10, left)} });`);
        fortress = f.last;
        const after = bot.entity.position.clone();
        phase = "hunt";
        legs.push("--- the hunt");
        const h = await runFor((left) => `return await mc.pearlHunt({ pearls: 1, minutes: ${(Math.max(30, left) / 60).toFixed(2)} });`);
        hunt = h.last;
        calls = `${f.calls} fortress calls, ${h.calls} hunt calls`;
        const onOld = huntTrack.filter((p) => fortressCells.has(cellOf(p.x, p.z))).length;
        let walked = 0;
        for (let i = 1; i < huntTrack.length; i++) walked += Math.hypot(huntTrack[i].x - huntTrack[i - 1].x, huntTrack[i].z - huntTrack[i - 1].z);
        const end = bot.entity.position;
        const fv = (fortress.value ?? {}) as { found?: boolean; walked?: number; seconds?: number; heading?: string };
        const hv = (hunt.value ?? {}) as { stoppedBecause?: string; search?: { walked?: number; found?: boolean } };
        console.log(`${LABEL} GROUND ${rep} RESULT: ${calls}; the fortress search ${fortress.status} found ${String(fv.found)} walked ${String(fv.walked)} in ${String(fv.seconds)} s (heading ${String(fv.heading)}), ${Math.round(Math.hypot(after.x - start.x, after.z - start.z))} from the start, ${fortressCells.size} cells within 48 of its way; the hunt ${hunt.status} ${hv.stoppedBecause ?? hunt.error?.message.slice(0, 80) ?? ""}, its search walked ${String(hv.search?.walked ?? "-")}, ${Math.round(walked)} blocks sampled, **${onOld} of ${huntTrack.length} samples (${Math.round((100 * onOld) / Math.max(1, huntTrack.length))} %) on the fortress search's ground**, ended ${Math.round(Math.hypot(end.x - after.x, end.z - after.z))} from where the hunt began and ${Math.round(Math.hypot(end.x - start.x, end.z - start.z))} from the start`);
        console.log(`${LABEL} GROUND ${rep} LEGS: ${legs.join(" | ")}`);
        const fl = fortress.value as { stoppedBecause?: string; signs?: string[] } | undefined;
        console.log(`${LABEL} GROUND ${rep} WHY: the fortress search ${fl?.stoppedBecause ?? fortress.error?.message.slice(0, 120) ?? "-"}; the hunt's log: ${((hunt.value as { log?: string[] } | undefined)?.log ?? []).join(" | ")}`);
      } finally {
        clearInterval(sampler);
        bot.removeListener("fortress_search" as never, onTrail as never);
        arena.body.reflexes.stop();
        await arena.body.reflexes.settled();
        setPerception(bot, OPEN);
      }
    });
  }
});
