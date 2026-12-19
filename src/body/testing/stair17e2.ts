// Round 17e2 (docs/phases/17e2.md): z17d-s5's place before the model's second mc.digDown (3144.9 s), from 17e's fixture
// 17e-z17d-s5-stair (read after the death): the second stair's 22 cells filled again, the flight's tower block and the
// cobblestone the call put into the first stair's floor taken out. For caveStair17e2.itest.ts and caveStair17e2.test.ts.
import type { SiteFixture } from "./fixtures/dumpSite";
import { readSite } from "./siteFixture";
import { withCells } from "./stair16o";

export const SITE17E = "17e-z17d-s5-stair";
const X = -7887;

/**
 * The second stair's cells: the 7 steps north from the junction (feet 56, z 13563) to feet 49 at z 13556, and the two cells of
 * the 8th step it dug (its head room and feet at z 13555). Their blocks are the badlands' bands at their height, read off the
 * column beside (x -7888, the same y and z); they add up to what the run's inventory gained in that call (the state records at
 * 3142.7 and 3177.9 s): terracotta 9, light gray terracotta 6, white terracotta 3, orange terracotta 2, andesite 2.
 */
export const SECOND_STAIR: ReadonlyArray<{ x: number; y: number; z: number; state: string }> = (
  [
    [56, 13562, "terracotta"], [55, 13562, "light_gray_terracotta"],
    [56, 13561, "terracotta"], [55, 13561, "light_gray_terracotta"], [54, 13561, "white_terracotta"],
    [55, 13560, "light_gray_terracotta"], [54, 13560, "white_terracotta"], [53, 13560, "light_gray_terracotta"],
    [54, 13559, "white_terracotta"], [53, 13559, "light_gray_terracotta"], [52, 13559, "terracotta"],
    [53, 13558, "light_gray_terracotta"], [52, 13558, "terracotta"], [51, 13558, "terracotta"],
    [52, 13557, "terracotta"], [51, 13557, "terracotta"], [50, 13557, "orange_terracotta"],
    [51, 13556, "terracotta"], [50, 13556, "orange_terracotta"], [49, 13556, "andesite"],
    [50, 13555, "terracotta"], [49, 13555, "andesite"]
  ] as Array<[number, number, string]>
).map(([y, z, block]) => ({ x: X, y, z, state: `minecraft:${block}` }));

/** The flight's tower block (the death world's only block of the flight) and the call's cobblestone in the first stair's floor. */
export const AFTER_THE_CALL: ReadonlyArray<{ x: number; y: number; z: number; state: string }> = [
  { x: -7891, y: 48, z: 13580, state: "minecraft:air" },
  { x: X, y: 49, z: 13573, state: "minecraft:air" }
];

/** The place when the second digDown began (a copy). */
export function beforeTheSecondStair(death: SiteFixture = readSite(SITE17E)): SiteFixture {
  return withCells(death, [...SECOND_STAIR, ...AFTER_THE_CALL]);
}

/** Where the call began: the stairs' junction, where the flight before it had left the bot ("now at (-7886.5, 56, 13563.3)"). */
export const JUNCTION = { x: -7886.5, y: 56, z: 13563.5 };
