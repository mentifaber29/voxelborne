// The body's own station taken back never breaks obsidian or a portal's frame (round 20d4, docs/phases/20d4.md).
//
// 20d3 (docs/phases/20d3.md, tableKit.ts round) made the fetch of a table a cut left walk round on foot to where the table is in
// reach and in sight, and its dig spare obsidian (TABLE_FETCH_SPARED, blocks.ts MineOptions.spare): in 15a's hbroken drill the
// fetch's dig (cook.ts digBack, blocks.ts mine) walked only to reach, then dug what lay between the eyes and the table, the
// arrival portal's frame (41 s with an iron pickaxe, the portal broken). Its question 3 asked about the body's other
// take-backs, which dig the same way and still dug as before; the recommendation was "no, until a case shows it".
//
// The owner's word (2026-12-05, his 142, against the recommendation, translated): the other take-backs spare
// obsidian NOW, not only after a case: 9i's at a program's end, 6s's, 7x's furnace. None of them breaks obsidian or a portal's
// frame. They walk round, else leave the station: for a table, a new one from the 4 planks kept (19g4); for a furnace the round
// says what it chose and why.
//
// What digs a station of the body's own back, all through cook.ts digBack (its drop made sure of, 6l):
// - crafting.ts takeStationBack: 9i's kept table (releaseTable: before the program's next call that is not a craft or a look,
//   at the program's end, a body job's end), 6s's own table of a craft (craftAtOwnTable), 6s's own furnace of mc.smelt (7x's
//   load left there is fetched by the cook), 19g6's arm-up table (armUp.ts), 20d3's fetch;
// - cook.ts packStation: the body's own furnace or smoker after its load (6j, 6l, 10g's hold, 7x's fetch back of a load left);
//   cook.ts getStation: the table set down to make the cook's furnace (6l);
// - nightBed.ts: the table set down to make the bed, the bed taken up in the morning.
// Each digs with blocks.ts mine: a walk to reach when the block is beyond 4.5 (the walk's pathfinder digs what is cheapest,
// obsidian too), then clearLineTo digs whatever lies between the eyes and the block (up to 6), obsidian too. A station just set
// down is in sight, so the line digs nothing then; it meets obsidian when the bot is no longer where it set the station down
// with the station in sight (9i's kept table after the bot moved, a reflex's move) or a frame was built between. 7x's fetch
// back walks to its furnace before (cook.ts fetchLoad: a cheap way by wayTo, then withStation's walk into sight), with the
// bot's movements, which dig: obsidian with a diamond pickaxe costs the pathfinder about 29 (1 + 3 x 9.4 s), so a way of 38 or
// more through one obsidian passes 7x's check (cost at most 1.6 x the length + 6) and is dug.
//
// So, one knob (stationBackKnobs.spare, STATION_BACK_SPARE=off: the line), in digBack for every take-back:
// - the dig spares STATION_SPARED (obsidian, crying obsidian: a Nether portal's frame, a ruined portal's; the portal block and
//   an End portal's frame cannot be dug at all) in its line (clearLineTo's refusal, 20d3's) and in its own walk to reach
//   (blocks.ts digOne: the walk's movements never break them);
// - 7x's way check and its walk to the furnace (cook.ts fetchLoad) break none of them either (blocks.ts walkSparing): no way
//   left: "not reachable on foot ...: left for now", the load waits as with any dear way;
// - a dig refused at one of them walks round on foot (crafting.ts walkRoundTo, 20d3's: nothing dug or built) to where the
//   station is in reach and in sight, and digs it from there; what else lies in the way is dug as before (a player digs the
//   dirt before its own table too);
// - no such stand: the station is left standing (cannot_dig, the caller's "left it standing (...; remembered)"); a table is then
//   made again of the 4 planks' worth kept while none is carried (19g4's craft), a furnace of 8 cobblestone (or cobbled
//   deepslate, blackstone) when a smelt or the cook needs one and none is carried (6s's, 6l's make), as with no furnace near:
//   8 stone a pickaxe gets in seconds, a frame broken may cut the way home and obsidian dug with an iron pickaxe drops nothing.
//   Neither is noted for 19g2's fetch (the owner named the new table of the planks; 20d3's rule: a dig refused is not tried again).
import type { Vec3Like } from "../core/worldState";
import { ActionError } from "./errors";
import { TABLE_FETCH_SPARED } from "./tableKit";

const on = (name: string): boolean => (process.env[name] ?? "on").trim().toLowerCase() !== "off";

/** 20d4: the take-backs of the body's own stations spare obsidian and a portal's frame (the owner's 142). */
export const stationBackKnobs = {
  /** Every take-back's dig (cook.ts digBack) spares STATION_SPARED, walks round on foot when it meets one, else leaves the station; 7x's way to its furnace spares them too. */
  spare: on("STATION_BACK_SPARE")
};

/** 20d4: what no take-back breaks for its station: 20d3's list (obsidian, crying obsidian). */
export const STATION_SPARED: readonly string[] = TABLE_FETCH_SPARED;

/**
 * 20d4 (pure): what a take-back's dig spares: with the knob STATION_SPARED and the caller's own `given` (20d3's fetch passes
 * TABLE_FETCH_SPARED); the line: the caller's only (nothing but for 20d3's fetch).
 */
export function stationBackSpare(given?: readonly string[], knob = stationBackKnobs.spare): readonly string[] | undefined {
  if (!knob) return given;
  return given ? [...new Set([...STATION_SPARED, ...given])] : STATION_SPARED;
}

/**
 * 20d4 (pure): the spared block a refused dig met (blocks.ts clearLineTo's cannot_dig "..., which is not broken for it", its
 * `inTheWay`), or null: any other failure is the dig's as before. The walk round's cue.
 */
export function sparedMet(error: unknown, spare: readonly string[] | undefined): { name: string; position: Vec3Like } | null {
  if (!spare || spare.length === 0 || !(error instanceof ActionError) || error.code !== "cannot_dig") return null;
  const way = (error.data as { inTheWay?: { name?: unknown; position?: Vec3Like } } | undefined)?.inTheWay;
  if (!way || typeof way.name !== "string" || !way.position || !spare.includes(way.name)) return null;
  return { name: way.name, position: { x: way.position.x, y: way.position.y, z: way.position.z } };
}

/** 20d4: why a take-back left its station: the spared block in the way, and no stand on foot with the station in sight. */
export function stationRoundWords(item: string, at: Vec3Like, met: { name: string; position: Vec3Like }, why: string): string {
  const p = (v: Vec3Like): string => `(${v.x}, ${v.y}, ${v.z})`;
  return `${item} at ${p(at)} is behind ${met.name} at ${p(met.position)}, which is not broken for it, and no way round on foot to where it is in sight (${why})`;
}
