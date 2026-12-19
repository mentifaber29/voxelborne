import type { IdleRoutine } from "./agent";
import type { BrainBody } from "./brainBody";
import type { TraceFn } from "./loop";
import { PILLAR_BLOCKS } from "../body/pillar";

/**
 * What a player does at night with nothing to do and no shelter near: dig down where it stands (or,
 * where the ground will not do, on ground nearby that will), put a block over its head, and wait for
 * the morning; then dig the roof and climb out, on a pillar or by steps dug into the side. Done by
 * code while the agent waits, so that waiting costs no model call. Only today's actions: `pillar`
 * (down by digging, up by jump and place), `place`, `mine`, `goTo`. Three down, not two: with the
 * feet two below the ground the cell over the head is above the ground, with nothing beside it to
 * place a block against; three down, the roof goes into the ground's own level.
 */

/** Monsters walk from dusk; the ones that burn are gone a while after sunrise (ticks of the day). */
export const SHELTER_FROM = 12500;
export const SHELTER_UNTIL = 1000;

export function isNight(ticks: number): boolean {
  const t = ((ticks % 24000) + 24000) % 24000;
  return t >= SHELTER_FROM || t < SHELTER_UNTIL;
}

type Cell = { x: number; y: number; z: number };

/**
 * What goes over the head, in this order: blocks a pillar is not built of first (so the blocks for
 * coming out stay), then the pillar blocks; never sand or gravel, which would fall onto the head.
 */
const ROOF_FIRST = ["andesite", "diorite", "granite", "tuff", "calcite", "coarse_dirt", "rooted_dirt", "sandstone", "mud_bricks"];

/**
 * Dig in for the night: three down and a block over the head, in the ground's own level. Where the
 * bot stands when that ground will do; else the nearest standing place within `radius` blocks whose
 * ground does: three diggable solid blocks under the feet and a fourth to stand on, solid all round
 * the cells the bot will stand in (sealed in), no water or lava beside any of it, and none of the
 * `avoid` places (where a dig-in failed before). Among them first one whose dug blocks are enough,
 * with what the bot carries, to build its way out again (three). A refusal says why and where.
 */
export function digInCode(avoid: Cell[] = [], radius = 12): string {
  return `
const PILLAR = ${JSON.stringify(PILLAR_BLOCKS)};
const ROOF_FIRST = ${JSON.stringify(ROOF_FIRST)};
const AVOID = ${JSON.stringify(avoid)};
const RADIUS = ${radius};
const at = () => { const p = mc.observe().position; return { x: Math.floor(p.x), y: Math.floor(p.y), z: Math.floor(p.z) }; };
const off = (c, dx, dy, dz) => ({ x: c.x + dx, y: c.y + dy, z: c.z + dz });
const cache = new Map();
const block = (c) => {
  const key = c.x + "," + c.y + "," + c.z;
  if (!cache.has(key)) cache.set(key, mc.blockAt(c));
  return cache.get(key);
};
const nameAt = (c) => block(c)?.name ?? "unloaded";
const solid = (c) => block(c)?.solid === true;
const LIQUID = new Set(["water", "lava"]);
const SIDES = [[1, 0], [-1, 0], [0, 1], [0, -1]];
const NOT_DUG = new Set(["bedrock", "barrier", "obsidian", "crying_obsidian", "reinforced_deepslate", "end_portal_frame", "spawner", "chest", "trapped_chest", "barrel", "furnace", "crafting_table"]);
const inv = mc.inventory();
const pickaxe = Object.keys(inv).some((n) => n.endsWith("_pickaxe"));
// What a dug block gives that a pillar is built of: dirt by hand, stone and the like only with a pickaxe.
const DIRT = new Set(["dirt", "grass_block", "podzol", "mycelium", "dirt_path", "farmland"]);
const STONE = new Set(["stone", "cobblestone", "deepslate", "cobbled_deepslate", "netherrack", "blackstone", "end_stone"]);
const gives = (n) => (DIRT.has(n) || (pickaxe && STONE.has(n)) ? 1 : 0);
const carried = PILLAR.reduce((n, b) => n + (inv[b] ?? 0), 0);
let p = at();
// In a hole or a cave already (leaves over the head do not count: mobs walk under trees).
const over = block(off(p, 0, 2, 0));
if (over?.solid && !over.name.endsWith("leaves")) return { already: "a block over the head: " + over.name, at: p };
const avoided = (c) => AVOID.some((a) => Math.abs(a.x - c.x) <= 1 && Math.abs(a.z - c.z) <= 1 && Math.abs(a.y - c.y) <= 3);
// The ground under a standing place, or null when it will not do.
const ground = (c) => {
  if (solid(c) || solid(off(c, 0, 1, 0)) || !solid(off(c, 0, -1, 0))) return null;
  if (LIQUID.has(nameAt(c)) || LIQUID.has(nameAt(off(c, 0, 1, 0)))) return null;
  let blocks = 0;
  for (let d = 1; d <= 3; d++) {
    const n = nameAt(off(c, 0, -d, 0));
    if (!solid(off(c, 0, -d, 0)) || NOT_DUG.has(n)) return null;
    blocks += gives(n);
  }
  if (!solid(off(c, 0, -4, 0))) return null;
  // Water or lava beside it, from the head's level down to the floor, would run into the hole.
  for (let d = -1; d <= 4; d++) for (const [dx, dz] of SIDES) if (LIQUID.has(nameAt(off(c, dx, -d, dz)))) return null;
  for (let d = 2; d <= 3; d++) for (const [dx, dz] of SIDES) if (!solid(off(c, dx, -d, dz))) return null;
  return blocks;
};
const enough = (place) => carried + place.blocks >= 3;
// Ring by ring outwards, until the bot's own place will do, or three others with blocks enough.
const places = [];
let columns = 0;
for (let r = 0; r <= RADIUS; r++) {
  const good = places.filter(enough);
  if (good.length >= 3 || good.some((place) => place.distance === 0)) break;
  for (let dx = -r; dx <= r; dx++) for (let dz = -r; dz <= r; dz++) {
    if (Math.max(Math.abs(dx), Math.abs(dz)) !== r) continue;
    // Now and then a pause, so a long search does not hold up the bot's own ticks.
    if (++columns % 40 === 0) await mc.wait(0);
    for (let dy = 3; dy >= -4; dy--) {
      const c = off(p, dx, dy, dz);
      if (avoided(c)) continue;
      const blocks = ground(c);
      if (blocks !== null) places.push({ c, blocks, distance: Math.hypot(dx, 2 * dy, dz) });
    }
  }
}
places.sort((a, b) => (enough(a) ? 0 : 1) - (enough(b) ? 0 : 1) || a.distance - b.distance);
if (places.length === 0) return { refused: "no ground to dig into within " + RADIUS + " blocks (three solid under the feet, sealed all round, no water)", at: p };
const tried = [];
for (const place of places.slice(0, 3)) {
  const c = place.c;
  if (c.x !== p.x || c.y !== p.y || c.z !== p.z) {
    try {
      await mc.goTo(c, { range: 0, timeoutMs: 30000 });
    } catch (e) {
      log("cannot get to", c, e.code);
      tried.push(c);
      continue;
    }
    p = at();
    if (p.x !== c.x || p.y !== c.y || p.z !== c.z) { tried.push(c); continue; }
  }
  try {
    await mc.pillar(-3);
  } catch (e) {
    return { refused: "could not dig down: " + e.message, at: c, tried };
  }
  const q = at();
  const items = mc.inventory();
  const roof = ROOF_FIRST.find((n) => (items[n] ?? 0) > 0) ?? Object.keys(items).find((n) => n.endsWith("_planks")) ?? PILLAR.find((n) => (items[n] ?? 0) > 0);
  if (!roof) return { dug: q, roof: "no block to put over the head", hole: q, tried };
  await mc.place(roof, off(q, 0, 2, 0));
  return { dug: q, roof, hole: q, moved: tried.length > 0 || place.distance > 0, blocksForOut: PILLAR.reduce((n, b) => n + (mc.inventory()[b] ?? 0), 0), searched: columns, tried };
}
return { refused: "could not get to ground to dig into", at: p, tried };
`;
}

/**
 * Out of the hole in the morning: the roof dug, then up on a pillar of carried blocks as far as
 * they go, and the rest of the way, or all of it when there are none, by steps dug into the side of
 * the hole and walked up one at a time, as a player without blocks does.
 */
export function digOutCode(hole: Cell): string {
  return `
const PILLAR = ${JSON.stringify(PILLAR_BLOCKS)};
const TOP = ${hole.y + 3};
const at = () => { const p = mc.observe().position; return { x: Math.floor(p.x), y: Math.floor(p.y), z: Math.floor(p.z) }; };
const blocks = () => PILLAR.reduce((n, b) => n + (mc.inventory()[b] ?? 0), 0);
const start = at();
const roof = { x: start.x, y: start.y + 2, z: start.z };
if (mc.blockAt(roof)?.solid) await mc.mine(roof, { allowNoDrop: true });
let pillared = 0;
const need = TOP - at().y;
if (need > 0 && blocks() > 0) {
  try {
    pillared = (await mc.pillar(Math.min(need, blocks()))).placed;
  } catch (e) {
    pillared = e.data?.placed ?? 0;
    log("pillar", e.code, e.message);
  }
}
const SIDES = [[1, 0], [-1, 0], [0, 1], [0, -1]];
let way = null;
let steps = 0;
while (at().y < TOP && steps < 6) {
  const f = at();
  const order = way ? [way, ...SIDES.filter((s) => s !== way)] : SIDES;
  let moved = false;
  for (const d of order) {
    const floor = { x: f.x + d[0], y: f.y, z: f.z + d[1] };
    const step = { x: f.x + d[0], y: f.y + 1, z: f.z + d[1] };
    const open = [{ x: f.x, y: f.y + 2, z: f.z }, step, { x: step.x, y: step.y + 1, z: step.z }];
    if (!mc.blockAt(floor)?.solid) continue;
    if (open.some((c) => ["water", "lava"].includes(mc.blockAt(c)?.name))) continue;
    try {
      for (const c of open) if (mc.blockAt(c)?.solid) await mc.mine(c, { allowNoDrop: true });
      await mc.goTo(step, { range: 0, timeoutMs: 15000 });
    } catch (e) {
      log("step", d, e.code, e.message);
      continue;
    }
    if (at().y === step.y) {
      way = d;
      moved = true;
      steps += 1;
      break;
    }
  }
  if (!moved) throw new Error("stuck in the hole, " + (TOP - f.y) + " below the ground: no side to dig a step into");
}
return { out: mc.observe().position, pillared, steps };
`;
}

function sleep(ms: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve) => {
    if (signal.aborted) return resolve();
    const timer = setTimeout(done, ms);
    function done(): void {
      clearTimeout(timer);
      signal.removeEventListener("abort", done);
      resolve();
    }
    signal.addEventListener("abort", done);
  });
}

/**
 * The idle routine: every few seconds it looks at the time of day; at dusk it digs in, in the
 * morning it comes out. A task that comes aborts it (the agent interrupts a program it runs); the
 * task's context then starts wherever the bot is, in the hole or not, as the observation says.
 */
/** Hostiles the morning sun burns: once it is up they need no waiting for. The others do. */
const BURN_IN_THE_SUN = new Set(["zombie", "zombie_villager", "skeleton", "stray", "bogged", "phantom"]);
/** Not out of the hole while a hostile the sun does not burn is this close (a witch throws from further, a creeper blows up nearer). */
export const WAIT_WITHIN = 8;

/** In the morning, the hostile to wait in the hole for, or undefined when the way out is clear. */
export function waitInTheHoleFor(entities: Array<{ name: string; kind: string; distance: number }>): { name: string; distance: number } | undefined {
  return entities.find((e) => e.kind === "hostile" && e.distance <= WAIT_WITHIN && !BURN_IN_THE_SUN.has(e.name));
}

/**
 * 6p: with a bed carried, the body's own bed near or the makings of one (src/body/nightBed.ts), the night
 * is the bed's: the body sleeps between programs once nothing is near, and the routine does not dig in
 * meanwhile. Only for this long from the night's start: a sleep that did not come about in it (monsters
 * about all the while, no spot for the bed) leaves the night to the dig-in as before.
 */
export const BED_FIRST_MS = 90000;

/** 6p: a jump of the time from the night to the morning (a sleep, the night skipped) within this much real time. */
const WOKE_JUMP_MS = 60000;

export function idleRoutine(body: BrainBody, trace: TraceFn = () => undefined, everyMs = 5000, retryMs = 60000): IdleRoutine {
  return async (signal) => {
    let dugIn = false;
    // 6p: when this night began for the routine, whether the bed was given its chance, and the last time seen.
    let nightSince = 0;
    let bedSaid = false;
    let lastTicks: { ticks: number; at: number } | null = null;
    let wokeAt = 0;
    let hole: Cell | null = null;
    let lastNear = 0;
    let lastWait = 0;
    // Places where a dig-in failed this night, and how many failed in a row.
    const avoid: Cell[] = [];
    let misses = 0;
    let heldSaid = false;
    let calmSaid = false;
    // hole1: the body knows the hole while the bot sits in it (its climb out from below ground with no pickaxe is for a
    // cave, not for this shelter: digOut.ts), and no longer once it is out or the routine ends (a task came).
    const shelter = (cell: Cell | null): void => {
      try {
        body.shelter?.(cell);
      } catch {
        // a body without the switch
      }
    };
    signal.addEventListener("abort", () => shelter(null), { once: true });
    while (!signal.aborted) {
      // A build in the background (src/body/holds.ts): no dig-in or dig-out while it moves the bot.
      const held = body.idleHeld?.() ?? null;
      if (held) {
        if (!heldSaid) trace("idle_shelter", { action: "held", status: "ok", detail: `${held}: the shelter waits` });
        heldSaid = true;
        await sleep(everyMs, signal);
        continue;
      }
      heldSaid = false;
      const seen = body.observe();
      const here = seen.position;
      // For the record: a hostile within the reflexes' flee range while the bot sits in its hole (at most every 30 s).
      const near = dugIn ? seen.entities.find((e) => e.kind === "hostile" && e.distance <= 6) : undefined;
      if (near && Date.now() - lastNear >= 30000) {
        lastNear = Date.now();
        trace("idle_shelter", { action: "hostile_near", status: "ok", detail: `${near.name} ${near.distance} blocks away while dug in` });
      }
      // Not in its hole any more (a death, a reflex's flight): it has to dig in again.
      if (dugIn && hole && Math.hypot(here.x - (hole.x + 0.5), here.y - hole.y, here.z - (hole.z + 0.5)) > 1.5) {
        trace("idle_shelter", { action: "left_hole", status: "ok", detail: `no longer in the hole at (${hole.x}, ${hole.y}, ${hole.z})` });
        dugIn = false;
        hole = null;
        shelter(null);
      }
      const ticks = body.observe().time.ticks;
      const t = ((ticks % 24000) + 24000) % 24000;
      // 6p: the time jumped from the night into the morning (the body slept): the night is over, the
      // morning's burning hour no reason to dig in.
      if (lastTicks && lastTicks.ticks >= 12000 && t < 2000 && Date.now() - lastTicks.at <= WOKE_JUMP_MS) wokeAt = Date.now();
      lastTicks = { ticks: t, at: Date.now() };
      // peace1 (src/body/peace.ts, the owner's word): on peaceful no mob comes at night, so no hole for it (Toby's settlement run
      // dug in and out three times); a hole it sits in when the server turns peaceful is left as in the morning.
      const calm = seen.peaceful === true && isNight(ticks);
      if (calm && !calmSaid) trace("idle_shelter", { action: "peaceful", status: "ok", detail: "the server is on peaceful: no hole for the night" });
      calmSaid = calm;
      const night = isNight(ticks) && !(wokeAt > 0 && t < SHELTER_UNTIL) && !calm;
      if (!night) {
        nightSince = 0;
        bedSaid = false;
        if (t >= SHELTER_UNTIL) wokeAt = 0;
      } else if (nightSince === 0) nightSince = Date.now();
      // 6p: the bed first (nightBed.ts): no dig-in while the body may still sleep tonight.
      if (night && !dugIn && Date.now() - nightSince < BED_FIRST_MS && body.canSleepTonight?.()) {
        if (!bedSaid) trace("idle_shelter", { action: "bed_first", status: "ok", detail: "a bed or its makings carried: the body sleeps the night away when nothing is near; no dig-in meanwhile" });
        bedSaid = true;
        await sleep(everyMs, signal);
        continue;
      }
      if (!night && misses > 0) {
        // A new day: last night's failed places may do tonight.
        avoid.length = 0;
        misses = 0;
      }
      if (night !== dugIn && !night && !hole) {
        // Sheltered without a hole of its own (a cave, a block over the head): nothing to come out of.
        trace("idle_shelter", { action: "dig_out", status: "ok", value: null, error: null, detail: "come out in the morning: nothing to come out of, it was not in a hole of its own" });
        dugIn = false;
      } else if (night !== dugIn && !night && waitInTheHoleFor(seen.entities)) {
        // Morning, but a witch, a creeper, a spider or the like stands by the hole: stay in, look again in a few seconds.
        const keep = waitInTheHoleFor(seen.entities) as { name: string; distance: number };
        if (Date.now() - lastWait >= 30000) {
          lastWait = Date.now();
          trace("idle_shelter", { action: "wait_in_hole", status: "ok", detail: `morning, but ${keep.name} ${keep.distance} blocks away: staying in the hole` });
        }
      } else if (night !== dugIn) {
        const radius = Math.min(12 + 4 * misses, 20);
        const code = night ? digInCode(avoid, radius) : digOutCode(hole as Cell);
        // sync1 (src/body/bodyNow.ts): while it digs, the model is told so (asked then, it said "I'm not doing anything right now").
        const over = body.routineDoing?.(night ? "digging itself in for the night (a spot near, three down, a block over its head)" : "coming out of the hole it dug for the night, as the morning has come");
        const result = await body.runProgram(code, { timeoutMs: night ? 120000 : 180000 }).finally(() => over?.());
        if (signal.aborted) return;
        const what = night ? "dig in for the night" : "come out in the morning";
        const value = result.value as { hole?: Cell; refused?: string; at?: Cell; tried?: Cell[] } | undefined;
        trace("idle_shelter", {
          action: night ? "dig_in" : "dig_out",
          status: result.status,
          value: result.value ?? null,
          error: result.error ?? null,
          detail: `${what}: ${result.status}${value?.refused ? ` (not dug: ${value.refused})` : ""}${result.error ? ` (${result.error.code}: ${result.error.message.slice(0, 160)})` : ""}`
        });
        if (result.status === "ok" && !value?.refused) {
          dugIn = night;
          hole = night ? (value?.hole ?? null) : null;
          shelter(hole);
          misses = 0;
        } else {
          // Not the same way at the same place again: where it failed is left out of the next search,
          // which looks further each time. Tried again in a minute, not every few seconds.
          if (night) {
            const p = body.observe().position;
            for (const c of [value?.at ?? { x: Math.floor(p.x), y: Math.floor(p.y), z: Math.floor(p.z) }, ...(value?.tried ?? [])]) {
              if (!avoid.some((a) => a.x === c.x && a.y === c.y && a.z === c.z)) avoid.push(c);
            }
            if (avoid.length > 20) avoid.splice(0, avoid.length - 20);
            misses += 1;
          }
          await sleep(Math.max(everyMs, retryMs), signal);
        }
      }
      await sleep(everyMs, signal);
    }
  };
}

/**
 * 6g: with really no task, walk about a little (src/body/wander.ts): by day, in the overworld, on safe
 * flat ground a few blocks round its place, stopped at once by a task, a reflex, a hit or the night.
 * Pure cosmetics; only the agent's own CLI wires it (MC_COSMETICS=on), never an eval run.
 */
export function wanderRoutine(body: BrainBody, trace: TraceFn = () => undefined): IdleRoutine {
  return async (signal) => {
    await body.wander?.(signal, trace);
  };
}

/** Idle routines side by side (the shelter and the wander), all ended by the one signal; undefined with none. */
export function alongside(...routines: Array<IdleRoutine | null | undefined>): IdleRoutine | undefined {
  const all = routines.filter((r): r is IdleRoutine => typeof r === "function");
  if (all.length === 0) return undefined;
  if (all.length === 1) return all[0];
  return async (signal) => {
    await Promise.all(all.map((r) => r(signal)));
  };
}
