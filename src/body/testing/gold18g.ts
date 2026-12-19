// Round 18g (docs/phases/18g.md): the places on z17f-s7's real place (testing/gold17f.ts, the death world's box with the run's
// changes put back) for the owner's answers to 17f2's questions (ceilingGold.ts ceilingGoldKnobs.overhead and .open):
// - OVERHEAD: a vein of three set into the cavern's roof where it hangs 13 over the floor at y 75, right over the bot's stand
//   (the place has no ore 12 to 14 over its cavern's floor of its own); no lava open to the air within 8 of it.
// - LAVA: one ore set into the roof 14 over the floor at y 65 north of the cavern, right over the bot's stand; the place's own
//   lava fall at x -2058, z 2332 (y 55 to 79) runs 8 across from that stand.
// - ARRIVAL: the arrival's six ores of the place's own (gold17f.ts ARRIVAL_ORES_17F) in the roof 13 and 14 over the edge of the
//   portal's ledge at y 66 (the drop of 23 to the cavern beside it); the lava there (-2036, 65, 2356) is a pocket shut in the rock.
// - OPEN: a vein of three set into the roof over the drop east of the portal's ledge (no floor under it: open down past y 55),
//   7.1 to 8.0 from the top of the mound beside the portal.
type Cell = readonly [number, number, number];

/** The vein in the cavern's roof (13 and 14 over the floor at y 75), and the ore the model's program names (its bottom face open). */
export const OVERHEAD_VEIN_18G: ReadonlyArray<Cell> = [[-2067, 88, 2353], [-2068, 88, 2353], [-2067, 89, 2353]];
export const OVERHEAD_ORE_18G = { x: -2067, y: 88, z: 2353 };
/** The bot's stand right under it on the cavern's floor (13 under the named ore: 13.5 off, a build up of 8). */
export const OVERHEAD_START_18G = { x: -2066.5, y: 75, z: 2353.5 };

/** The ore in the roof 14 over the floor at y 65, and the bot's stand right under it (14.5 off, a build up of 9). */
export const LAVA_ORE_18G = { x: -2064, y: 79, z: 2340 };
export const LAVA_START_18G = { x: -2063.5, y: 65, z: 2340.5 };
/** The place's own lava fall nearest to it (8 across from the stand). */
export const LAVA_FALL_18G = { x: -2058, y: 79, z: 2332 };

/** The bot's stand at the edge of the portal's ledge, right under the arrival's six (13 and 14 over its feet). */
export const ARRIVAL_EDGE_18G = { x: -2033.5, y: 66, z: 2352.5 };

/** The vein in the roof over the drop east of the portal's ledge, and the ore the model's program names. */
export const OPEN_VEIN_18G: ReadonlyArray<Cell> = [[-2031, 77, 2352], [-2031, 77, 2353], [-2030, 77, 2353]];
export const OPEN_ORE_18G = { x: -2031, y: 77, z: 2352 };
/** The bot's stand on the top of the mound beside the portal (7.1 from the named ore, 5 under it). */
export const OPEN_START_18G = { x: -2034.5, y: 72, z: 2350.5 };
