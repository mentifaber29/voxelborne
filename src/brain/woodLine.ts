// The observation's WOOD line (round 6c, the owner's rule: wood always carried, src/body/woodReserve.ts
// has the amount and why): named in every observation while the reserve is short, as the FORTRESS and
// SPAWNER lines of deathWatch.ts are while the kit is short.
import type { Vec3Like } from "../core/worldState";
import { WOOD_RESERVE_MIN, WOOD_RESERVE_MIN_LOGS, WOOD_RESERVE_TARGET_LOGS, woodReserve } from "../body/woodReserve";

// 7y, the death of z1y-s1 (4e533de): the run began in the badlands with nothing and no tree in sight. For 15 minutes the
// model walked +90/+35, +120/+100, -140/+120, toward (11600, -20200), then south to the sea, then west and back, a new
// way after every flight; the bot never carried a log and died at the first night. The nearest trees (the wooded
// badlands, oaks on the plateaus) lay 430 blocks north-east of the start (locate on the server afterwards), the way its
// fourth walk had begun before a flight turned it. What a player does with no tree in sight: looks for green from a
// rise (from afar a tree shows by its leaves, the trunk hidden inside them), else picks one way and keeps to it. So
// with no wood carried and no tree within 16 at the surface the line says that (SEARCH_WORDS).

/** 7y: the search for the first tree, said while no wood is carried and none is in sight within 16 at the surface. */
export const SEARCH_WORDS =
  'No tree here. From afar a tree shows by its leaves (the trunk is hidden in them): look with mc.findBlocks("*_leaves", { maxDistance: 128 }) from a rise, and "grass_block" shows where the land is green. With none in sight pick one way, toward any green, away from sand, terracotta and open sea, and keep to it in a straight line for 300 to 1000 blocks (deserts, badlands and oceans end), looking again from each rise; after a flight go on the same way, not a new one. Dead bushes give sticks but no planks.';

/**
 * The observation's line when the reserve is short (in the overworld and the Nether; not in the
 * End, which has no wood): what is carried, what it is for, and how to restock. Empty when it holds.
 */
export function woodLine(observation: { dimension: string; inventory: Record<string, number>; blocks?: Array<{ name: string; distance: number; nearest?: Vec3Like }>; f3?: { light?: { sky?: number } } }): string {
  const { dimension } = observation;
  if (dimension !== "overworld" && dimension !== "the_nether") return "";
  const r = woodReserve(observation.inventory);
  const boat = r.boatKinds.length > 0;
  if (r.planks >= WOOD_RESERVE_MIN && (boat || dimension === "the_nether")) return "";
  const has = r.carried.length ? `${r.carried.map((c) => `${c.count} ${c.name}`).join(", ")} (${r.planks} planks' worth)` : "no wood";
  const what = `keep ${WOOD_RESERVE_MIN} planks' worth or more (${WOOD_RESERVE_MIN_LOGS} logs) for crafting tables, sticks, shields and a boat`;
  if (dimension === "the_nether") {
    const stems = observation.blocks?.find((b) => /^(crimson|warped)_stem$/.test(b.name));
    const where = stems ? ` (${stems.name} ${Math.round(stems.distance)} blocks off)` : "";
    return `WOOD short: you carry ${has}; ${what}. Here crimson or warped stems${where} make planks, sticks, a table and a shield, but no boat (boats need overworld wood): restock ${WOOD_RESERVE_TARGET_LOGS} overworld logs when back.`;
  }
  const logs = observation.blocks?.find((b) => /_log$/.test(b.name) && !b.name.startsWith("stripped_"));
  const where = logs ? ` (${logs.name} ${Math.round(logs.distance)} blocks off)` : "";
  const short = r.planks < WOOD_RESERVE_MIN ? `you carry ${has}` : `you carry ${has}, but not 5 planks of one overworld kind for a boat`;
  // 7y: none carried, no log or leaves within 16, under the sky (the sky light at the feet; unknown counts as open).
  const tree = observation.blocks?.some((b) => (/_log$/.test(b.name) && !b.name.startsWith("stripped_")) || /_leaves$/.test(b.name));
  const open = (observation.f3?.light?.sky ?? 15) >= 8;
  const search = r.carried.length === 0 && !tree && open ? ` ${SEARCH_WORDS}` : "";
  return `WOOD short: ${short}; ${what}. Restock at the nearest trees${where} to ${WOOD_RESERVE_TARGET_LOGS} logs (mc.collect("*_log", n)) before you go deep down or into the Nether, and after a death as part of the rebuild.${search}`;
}
