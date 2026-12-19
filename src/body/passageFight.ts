// Round 16o, the death of z16f-s7 (2026-12-02, 53.1 min, server 7, the line ad423e5a, vanilla perception, "slain by Zombie"
// at (-13687, 69, -1881), docs/phases/16o.md): night, no armour (leather boots), a stone sword, no shield, 395 cobblestone.
// The model's own mc.digDown stair went down from the surface at (-13688, 75, -1888) along +z, and a zombie came down the
// open stair after it. At the stair's foot (-13688, 69, -1882), the step ahead not dug, the defend began at 12.8 with the
// zombie 2.7 off on the step above, struck it three times (the sword's wear: 67 to 64 uses) and took two blows (12.8 to 7.9),
// and was cut at 8 (fleeAt). The hand-over, 6a's cornered branch ("in a one-wide passage with its only way out through 1
// zombie"), found no cell back (the foot of a stair has none) and took the pillar: "4 up, out of their reach, the floor beside
// it 2 over its own, 3 of the ceiling dug first". The zombie stood on the step above with its box 0.4 into the bot's own
// column (its centre at z -1881.9, the column's edge at -1882): no block of a pillar goes into a cell a mob's box is in (7h),
// no wall closes round a cell a mob stands in, and the only way out was through it. Not one ceiling block came out in 3 s
// under its blows: 7.9, 5.4, 3.9, 1.4, dead.
//
// The owner's word (2026-12-02): stuck below 12, really unable to get away because a mob stands in the bot's own cell (no
// flight, no climb, no walls), the bot fights it, even without a shield, rather than doing what does not help; only then.
// So (pure): at the low-health reflex's turn (reflexes.ts), under STUCK_BELOW, in a one-wide passage (walled at head height on
// 5 of its 8 sides: the stair) with only the plain melee kind about and a weapon carried, the mob whose box is in the bot's own
// column (its feet cell and the cells over it a climb needs: the owner's "right on the same square"; no block goes in under
// the bot, no wall closes round it, and in a one-wide passage it goes where the bot goes) is fought with what the bot has (the
// defend's fight: the shield by the mob's kind when one is carried, else the sword's chase), not climbed or run from under its
// blows. And the cornered break-off's climb is watched for the same (a mob that comes into the column before the bot is up). A
// mob off its column (the walls or the climb still possible there), walls that go up (7h's back-off with its walls one cell
// back, the passage closed with no cell held), a drowned (the owner's word: run from it always), or health 12 or more: the line.

/** Under this health (the owner's 12) the stuck bot fights; at or over it the line. */
export const STUCK_BELOW = 12;
/** The bot's own column from its feet cell up: its feet, its head and the cells a climb out of their reach goes through. */
export const COLUMN_UP = 3;

/** The switch for measuring (docs/phases/16o.md): `stuck` on, the fight when stuck; off, the line's pillar under its blows. */
export const passageKnobs = { stuck: true };

/** A mob as the stuck test reads it: its feet's position and its box. */
export interface StuckMob {
  id: number;
  name: string;
  x: number;
  y: number;
  z: number;
  width: number;
  height: number;
}

/** Whether the mob's box is in the bot's own column (pure): over its feet cell, from the feet up COLUMN_UP cells. */
export function inColumn(feet: { x: number; y: number; z: number }, m: StuckMob): boolean {
  const half = m.width / 2;
  const across = Math.min(m.x + half, feet.x + 1) - Math.max(m.x - half, feet.x);
  const along = Math.min(m.z + half, feet.z + 1) - Math.max(m.z - half, feet.z);
  const up = Math.min(m.y + m.height, feet.y + COLUMN_UP) - Math.max(m.y, feet.y);
  return across > 0 && along > 0 && up > 0;
}

/**
 * 16o: the mob to fight when the bot is stuck, or null (pure). `health` the bot's; `passage` a one-wide passage with only the
 * plain melee kind about and a weapon carried; `wallsIn` the walls can go up (7h's back-off with its walls one cell back, or
 * the passage closed toward them with no cell held); `feet` the bot's feet cell; `mobs` the hostiles about, nearest first.
 */
export function stuckInPassage(s: { health: number; passage: boolean; wallsIn: boolean; feet: { x: number; y: number; z: number }; mobs: ReadonlyArray<StuckMob> }): StuckMob | null {
  if (!passageKnobs.stuck || s.health >= STUCK_BELOW || !s.passage || s.wallsIn) return null;
  return s.mobs.find((m) => m.name !== "drowned" && inColumn(s.feet, m)) ?? null;
}
