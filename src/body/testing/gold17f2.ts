// Round 17f2 (docs/phases/17f2.md): two veins of nether gold ore set into the roof of z17f-s7's place (testing/gold17f.ts, the
// death world's box with the run's changes put back) where it is netherrack, for the owner's answers to 17f: gold in a ceiling
// within 12 blocks of the bot with a floor under it is walked under and built up to, farther it is left. The place has no such
// vein of its own (its roof's ores over a floor are 13 or more from any stand of its open cavern: the arrival's six over open
// space 23 deep, the roof vein over the chimney to the lava sea): these are set where the roof hangs 8 over the floor west of
// the cavern (NEAR) and 10 over it beside the run's climb (FAR).
type Cell = readonly [number, number, number];

/** A vein of three in the roof 8 over the floor at y 76, 8 across from START_NEAR_17F2 (11.1 to 11.7 from its feet). */
export const NEAR_VEIN_17F2: ReadonlyArray<Cell> = [[-2072, 84, 2363], [-2072, 84, 2362], [-2071, 84, 2362]];
/** The bot's stand on the cavern's floor for NEAR: the open cavern over it (13 to its roof). */
export const START_NEAR_17F2 = { x: -2063.5, y: 76, z: 2363.5 };
/** A vein of three in the roof 10 over the floor at y 75, 14.8 to 15.5 from the run's stand (gold17f.ts FLOOR_17F). */
export const FAR_VEIN_17F2: ReadonlyArray<Cell> = [[-2076, 85, 2355], [-2076, 85, 2356], [-2075, 85, 2356]];
/** The ore of each the model's program names. */
export const NEAR_ORE_17F2 = { x: -2072, y: 84, z: 2363 };
export const FAR_ORE_17F2 = { x: -2076, y: 85, z: 2355 };
