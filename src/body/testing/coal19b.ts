// Round 19b (docs/phases/19b.md): z19c-s3's place (the line e8efd24d, server 3, 38.4 to 38.6 min) before the model's
// mc.collect("coal_ore", 3, { maxDistance: 24 }) dug the coal ore under the bot's feet, an open cave's roof one block thick,
// and the bot fell 15.9 into the cave's water. From the fixture 19b-z19c-s3-cave (read offline from a copy of the death
// world's region file, saved after the death): the two coal ores that call dug in the fall record's last 5 s put back. For
// collectFall19b.itest.ts and floorDig19b.test.ts.
import type { SiteFixture } from "./fixtures/dumpSite";
import { readSite } from "./siteFixture";
import { withCells } from "./stair16o";

export const SITE19B = "19b-z19c-s3-cave";

/**
 * The coal ore the bot stood on and dug ("air -8595 50 -19204 1012 ms before" the landing): the cave's roof over a drop of 12
 * cells of air to a waterfall's water at y 37 (the cave's pool at y 31 to 36 under it). The bot's 2.45 s on it before the
 * fall are a coal ore's dig with the wooden pickaxe it held.
 */
export const FLOOR_COAL = { x: -8595, y: 50, z: -19204 };
/** The coal ore dug 3.5 s before ("air -8596 51 -19205 4476 ms before"), whose drop the walk onto FLOOR_COAL went to. */
export const SIDE_COAL = { x: -8596, y: 51, z: -19205 };
/** Where the bot stood on FLOOR_COAL (the fall record's "from"), after the walk to SIDE_COAL's drop. */
export const STAND = { x: -8594.5, y: 51, z: -19203.5 };
/**
 * Where the bot stood before that walk (the fall record's first ticks, the state at 38.49 min): the call's first ore dug,
 * its drop picked up there. SIDE_COAL was dug from here.
 */
export const WALK_FROM = { x: -8594.5, y: 51, z: -19201.6 };

const coal = (p: { x: number; y: number; z: number }): { x: number; y: number; z: number; state: string } => ({ ...p, state: "minecraft:coal_ore" });

/** The place with the bot on FLOOR_COAL (SIDE_COAL dug already, as in the run then): FLOOR_COAL put back (a copy). */
export function atTheStand(death: SiteFixture = readSite(SITE19B)): SiteFixture {
  return withCells(death, [coal(FLOOR_COAL)]);
}

/** The place with the bot at WALK_FROM: both coal ores put back (a copy). */
export function beforeTheWalk(death: SiteFixture = readSite(SITE19B)): SiteFixture {
  return withCells(death, [coal(FLOOR_COAL), coal(SIDE_COAL)]);
}
