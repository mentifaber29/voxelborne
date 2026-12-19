// Round 22e, part one (docs/phases/22e.md): the death of z22e (main 69573e66, 2026-12-07, 93.6 min, "slain by Zombie" at (1052,
// -13, -79)). Full iron, an iron sword and a shield, three stone pickaxes (no iron one), at a zombie dungeon in a deepslate cave at
// night. The model fought beside the spawner (the reflexes' put-out, a stone pickaxe's dig, held back while mobs stood at hand or
// about it and blows came: spawners.ts judgePutOut), the defend was cut at 12 (fleeAt with two within 8), and at 10.7 the group's
// flight began ("3 zombie (nearest 0.6), 1 skeleton").
// It ran north toward the cave past the zombies, was hit twice in the first two blocks, and 20a's rule cut it (flightWay.ts `dig`:
// hit on the way below ground with a striker at hand: into the wall). The nook planned there was two cells of deepslate, 1.15 s
// each with a stone pickaxe on the ground (five times that in the air): "digging the deepslate for the nook did not finish within
// 4 s", six blows (10.7 to 4) with the shield down and the zombies' knock-back between the digs. Then the walls where it stood,
// "3 to place, 1 held ... south a zombie in it": two more blows, dead, 9 s in all without the shield and without a strike back.
// The site's drill (spawnerCave22e.itest.ts, the line) ran the flight north to the cave's far side when no dig-in cut it.
//
// The owner's word (2026-12-07): never wall in with a mob in a cell; strike it out first, with the sword or the fist; never stand
// there without the shield when it may fight. So (`heldCellKnobs`, HELDCELL22E=off for the line):
// - `nookBlows`: the 19c/20a nook is not begun with a striker at hand when its digs together take more than NOOK_BLOWS_MS on the
//   ground (one blow's interval and a bit: z19c-s3's two stone cells with the iron pickaxe were 0.6 to 0.8 s, the measure 19c's
//   quickest tool rests on; z22e's deepslate with a stone pickaxe 2.3 s nominal and never done under the blows).
// - `noWallsHeld`: not in a nook, the walls where the bot stands are not begun with a mob in one of their cells or a striker
//   within WALLS_BEYOND (21b's rule for its low walls, healFirst.ts: the walls' clicks take its blows): in a flight (the group's,
//   the low-health one's legs) the flight goes on, as with no walls that close (20a3's `onIfNot`); elsewhere the shielded fight at
//   hand first (caveStand: the shield up till its blow lands on it, then the sword), then the walls where they close with none held.
// - `heldFirst`: in any walls (reflexes.ts bunker), a cell a striker at hand holds is cleared before the free ones, and with the
//   sword from its first round at the sword's full charge, the shield up toward it between (10m4's clearing, its rounds from the
//   first: the owner's "strike it out first"); 8n's two hits with the block where no sword is carried (the fist's knock-back).

/** 22e part one: each off is the line (HELDCELL22E=off: all three). */
export const heldCellKnobs = {
  nookBlows: (process.env.HELDCELL22E ?? "on").trim().toLowerCase() !== "off",
  noWallsHeld: (process.env.HELDCELL22E ?? "on").trim().toLowerCase() !== "off",
  heldFirst: (process.env.HELDCELL22E ?? "on").trim().toLowerCase() !== "off"
};

/** The nook's digs together at most this long on the ground with a striker at hand (a zombie swings every 20 ticks). */
export const NOOK_BLOWS_MS = 1200;

/** `nookBlows` (pure): whether a nook whose cells take `digMs` each is begun; any length with no striker at hand. */
export function nookUnderBlows(digMs: readonly number[], strikerAtHand: boolean, knob = heldCellKnobs.nookBlows): boolean {
  if (!knob || !strikerAtHand) return true;
  return digMs.reduce((a, b) => a + b, 0) <= NOOK_BLOWS_MS;
}

/**
 * `noWallsHeld` (pure): what follows where no nook was made. "walls": the walls where the bot stands (none held, no striker
 * within `beyond`, or the knob off); "flight": the flight goes on (`inFlight`); "fight": the shielded fight at hand first.
 */
export function wallsHereWay(s: { held: number; strikerAt: number | null; inFlight: boolean; beyond: number }, knob = heldCellKnobs.noWallsHeld): "walls" | "flight" | "fight" {
  if (!knob) return "walls";
  const atHand = s.strikerAt !== null && s.strikerAt <= s.beyond;
  if (s.held === 0 && !atHand) return "walls";
  return s.inFlight ? "flight" : "fight";
}

/** `heldFirst` (pure): whether the clearing round `round` (1 the first) at a mob in a wall cell is with the weapon. */
export function strikeOutWith(r: { round: number; striker: boolean; weapon: boolean }, knob = heldCellKnobs.heldFirst): boolean {
  return knob && r.striker && r.weapon && r.round >= 1;
}

// Round 22e10 (docs/phases/22e10.md; 22e8's open point 3, taken with its recommendation by the owner's standing word): the walls
// of the break-off and of the flight's no-way end with a skeleton in one of their cells, at critical health under the arrows.
// 22e8's group drill (z22e's recorded cave: two zombies at hand, three skeletons, iron chestplate, shield, stone sword) died four
// times in such walls after its shielded fights: A2 at 2.5 and B14 at 2.5 ("south a skeleton in it"), C9 at 4.1, the review's
// rep 3 at 5.9 ("east a skeleton in it"). That cell got 8n's two hits with the block a round, up to five rounds, the shield down
// for each. On the round's forced onset on the place (caveDigIn19c.itest.ts `skelcell`, the traces' four places and healths) the
// block's hits left the skeleton in its cell for seconds, a block off the bot (r3: 7 of 13 cells filled, 1.6 to 8.4 s after the
// plan), while the sword's hit moved it out (struck at once: 6 of 6 filled within 2.7 s). The owner's word: never
// wall in with a mob in a cell, strike it out first, with the sword or the fist (22e); a skeleton is blocked until its arrow
// hits, then struck; never without the shield where a fight is allowed. So (`shooterCellKnobs`, SHOOTERCELL22E10=off for the
// line):
// - `sword`: a cell a walking shooter (a skeleton's kind, a pillager) holds is struck with the sword from the first round at the
//   sword's full charge when its turn in the walls' order comes (the sides toward the shooters first, as ever); between the
//   strikes the shield is up toward the shot that comes (else the nearest shooter in sight), and the strike waits on while that
//   shooter's own bow is drawn, its arrow on the shield first, SHOT_HOLD_MS past the charge at most. At r3 5 of 6 cells filled
//   against the line's 2 of 6 in the same job (deaths 9 of 12 against 10 of 12 over r3 and a2; at 2.5 the first hurt kills on
//   either arm). The first form took that cell before the free ones too (22e's `heldFirst` for the striker): deaths as the
//   line's (10 of 16 each) and more hurts after the plan (38 against 32), the bot facing the held one while the others came
//   round; so the order stays the line's.
// - `keepWalls`: the flight's walls at its no-way end, going up or held (reflexes.ts noWayEnd), are not cut by 8v's "critical
//   health: the walls first" (the review's rep 3: cut 2.6 s into them, the shooters' walls begun anew from nothing in the cave's
//   flowing water, the zombie back in a cell of them by then).

/** 22e10: each off is the line (SHOOTERCELL22E10=off: both). */
export const shooterCellKnobs = {
  sword: (process.env.SHOOTERCELL22E10 ?? "on").trim().toLowerCase() !== "off",
  keepWalls: (process.env.SHOOTERCELL22E10 ?? "on").trim().toLowerCase() !== "off"
};

/** 22e10 `sword`: the most the strike at a shooter in a wall cell waits on its drawn bow past the sword's full charge. */
export const SHOT_HOLD_MS = 1500;

/** 22e10 `sword` (pure): whether the clearing round `round` (1 the first) at a walking shooter in a wall cell is with the weapon. */
export function shooterOutWith(r: { round: number; shooter: boolean; weapon: boolean }, knob = shooterCellKnobs.sword): boolean {
  return knob && r.shooter && r.weapon && r.round >= 1;
}

/**
 * 22e10 `sword` (pure): whether the sword's strike at a mob in a wall cell still waits at `now`, the shield up: the charge not full
 * (`due`, as before), or a shooter's own bow drawn up to SHOT_HOLD_MS past it.
 */
export function strikeWaits(s: { now: number; due: number; shooter: boolean; drawn: boolean }, knob = shooterCellKnobs.sword): boolean {
  if (s.now < s.due) return true;
  return knob && s.shooter && s.drawn && s.now < s.due + SHOT_HOLD_MS;
}

/** 22e10 `keepWalls` (pure): whether 8v's walls cut of a flight from shooters is held back: the flight's own no-way-end walls under way. */
export function noWayWallsKept(noWayWallsUp: boolean, knob = shooterCellKnobs.keepWalls): boolean {
  return knob && noWayWallsUp;
}

// Round 28b, part 1 (docs/phases/28b.md): the death of z28f (snap-c8d85c7e, 2026-12-12, 154.9 min, "slain by Wither Skeleton" at
// (-401, 60, -595) on a Nether fortress's bridge). Full gear (a golden helmet, iron chestplate and leggings, diamond boots, a diamond
// sword, the shield) at health 20: the group's flight from three wither skeletons ("weight 3.5 of 3": a blaze 13.9 off with them)
// ran 30 blocks west along the bridge; at its crossing a blaze 2.4 off ahead, the three behind: no way away from them (22e), the
// walls where it stood (reflexes.ts noWayEnd: "7 to place, 0 held, can close"). The blaze's fireball knocked the bot a cell east,
// toward them; the walls were planned anew round that cell ("5 to place"), and the three came into its cells and into the bot's own:
// five blocks placed, the held west cell struck with the block (8n's hits), the shield down at each, seven blows in 5.5 s, dead.
// What did not act: 22e7's and 22e8's fight first (caveFlight.ts groupHeld, nearFight) reads the zombie kind only (the shield rule's
// "plain"; a wither skeleton is its "melee") and only before the walls begin; bunker with `wallsFirst` fights nothing at hand between
// its blocks (8n); and 22e's `heldFirst` strikes only the zombie kind out of a cell with the sword.
// The owner's word (2026-12-12): "when the cells are full he must not just go on walling, but should block and fight, or flee on."
// So (`heldFightKnobs.on`, HELDFIGHT28B=off for the line), in the flight's walls at its no-way end (noWayEnd's bunker, its option
// `heldFight`), before each block and in the wait after them: a mob of the shield rule's kind that strikes (shield.ts shieldKind
// "melee": a wither skeleton) in the bot's own cells, in a cell of the walls, or at hand within WALLS_BEYOND (healFirst.ts, 21b's
// mark: within it the walls' clicks take its blows) is met by the shield fight (shield.ts fightMeleeWithShield: the shield up until
// its blow lands on it, then the sword), the one in the bot's own cells first, then one in a cell, then the nearest; at most
// HELD_FIGHTS in one walls, then the walls go on. A calm mob to spare (26c, spareCell.ts) is none; no shield in the off hand: the walls
// as before (the owner's word of 2026-12-06: no shield, no melee against Nether mobs). Its flight onward is not built (no way away
// was the walls' reason: the flight's own read).

/** 28b part 1: the shield fight at a striker that holds the flight's walls (HELDFIGHT28B=off: the line). */
export const heldFightKnobs = {
  on: (process.env.HELDFIGHT28B ?? "on").trim().toLowerCase() !== "off"
};

/** 28b: the shield fights in one walls at most (three wither skeletons, z28f's; caveFlight.ts CAVE_MOUTH_FIGHTS's count). */
export const HELD_FIGHTS = 3;
/** 28b: one shield fight at most this long (a diamond sword's three strikes after three blows on the shield, and some). */
export const HELD_FIGHT_MS = 8000;

/** 28b: where a striker stands for the walls: in the bot's own cells, in a cell of the walls, at hand within WALLS_BEYOND; else null. */
export type HeldPlace = "own" | "cell" | "near";

const HELD_RANK: Record<HeldPlace, number> = { own: 0, cell: 1, near: 2 };

/**
 * 28b (pure): the striker the flight's walls meet with the shield fight before the next block, else null: the knob on, a shield in
 * the off hand, fewer than HELD_FIGHTS so far; of `foes` (each its shield kind, whether to spare it, its place and distance) one
 * of the "melee" kind, not to spare, with a place: the bot's own cells first, then a cell of the walls, then at hand; the nearer first.
 */
export function heldFightFoe<T extends { kind: string; spare: boolean; place: HeldPlace | null; distance: number }>(foes: readonly T[], s: { shield: boolean; fights: number }, knob = heldFightKnobs.on): T | null {
  if (!knob || !s.shield || s.fights >= HELD_FIGHTS) return null;
  const held = foes.filter((f) => f.kind === "melee" && !f.spare && f.place !== null);
  held.sort((a, b) => HELD_RANK[a.place as HeldPlace] - HELD_RANK[b.place as HeldPlace] || a.distance - b.distance);
  return held[0] ?? null;
}
