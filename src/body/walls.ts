// Round 7d: the break-off's way out and its walls, pure for the tests (reflexes.ts's shutInBy and bunker use them).
//
// The way out (wayOutCells): the cells a bot could walk, drop, swim or sink to from where it stands. As the flight's
// reachableCells (reflexes.ts), and more: water is a way (a cell of water with room for the head is swum through, a
// column of it climbed or sunk through, a fall into it is no fall), a fall ends where it lands (3 blocks at most onto
// the ground, any height into water), and a carpet on the floor is walked on, not climbed. z1n-s5 (10.635 min): on
// the top of its own 7-high dirt pillar (the plugin's tower in the model's mc.attack) in a waterfall, zombies swimming
// at it from the east, the line's search saw "a pocket of 1 cells shut in all round": the water round the pillar's
// top was no floor and the drop more than 3 blocks; the water was the way down, and the zombies' way in.
//
// The walls (planWalls): the 8 cells round the feet (4 sides, the feet and the head), what each holds and whether a
// player could fill it from where it stands: a block it may replace, no mob's box in it, and a solid face beside it
// that the eyes see (never the underside of a block over a feet cell, nor a side of the block under the feet: those
// need a lean over the edge). A feet cell over a 1-block step down is filled on a base block in the step. z1n-s5: 6 of
// the 8 cells had nothing to place against (water and air round the pillar's top), the other 2 held zombies, and the
// walls' 8 tries placed nothing ("0 blocks placed, 8 cells left open").
//
// 13n, the roof over the head (roofOf): the cell over the head cell, where it is open to the side at its own height and a
// player could fill it from inside (the underside of the rock over it, or a block beside it at its height: both faces in
// sight from the eyes), against skeletons about. z12h-s8 (13.2 min, bare, health 0.4, no food, at night in a lush cave): the
// 8v break-off walled it in a pit one deep in the cave floor ("north 1 to place"), the 8 cells closed; the cell over the
// head was air under the cave's rock and open to the cave on three sides at its height, the cave floor east of it a block
// over the head wall. A skeleton stood there at the window, a block from the bot (its sword struck it from inside the walls
// for 7 s), and another one's arrow came in through it 30 s into the hold: shot dead in its "walled in" walls.

//
// 13q, the roof against blazes where nothing is there to place it against (roofStepOf): z12c-s7 (296.2 min, the Nether, the
// line dd97504) was walled in by a blaze spawner's cage room, its eight cells closed, the cell over the head open to the
// room's air over it and beside it: no roof can be placed from inside. A fireball's fire came in over the top (the run's
// death followed from it; 13q's drill: with the fire punched out where it stands, two more fireballs over the top in 90 s
// took the bot from 14.6 to 1.4 in two of three reps). A player puts one block on a wall's top in a jump (the top face is in
// sight while the eyes are over it) and then the roof against that block's side from the cell.
//
// 27b, a side over a drop closed as a player bridges (edgeHelperOf; docs/phases/27b.md): z27a (176.7 min, a broken fortress
// bridge's end in the Nether, three wither skeletons) was walled in by flee_group's no-way end in a notch one under the bridge's
// floor, "south over a drop" (7d's and wall3's rule: a side over a drop counts as a wall, nothing placed there). The roof's
// jump lowered the shield, a wither skeleton one up at the diagonal struck the body at the jump's top, and its knock carried
// the body out over the open south side: 27 down. The owner (2026-12-12): such a side is no wall any more; the bot sneaks out
// over it a little, sets a helper block under its feet there (against the side of the block it stands on), steps back into
// its cell and sets the two blocks on the helper: walled in for real, the roof's jump safe.

/**
 * 10m4 (docs/phases/10m4.md; the owner's answer 190 of 2026-12-05, 8v2's point 3: "5 to place, 1 held ... east a zombie in it",
 * 7 blows while the walls went up, dead): the walls with a zombie in a wall cell. 8n's way (the owner's word of 2026-11-23): a
 * mob in the cell gets two hits with the block in the hand, its knock-back out of the cell, then the block, at most CLEAR_ROUNDS
 * rounds (reflexes.ts bunker clearCell). A zombie at hand comes back into the cell at once: the server test on the place
 * (caveShooters20a3.itest.ts `cell`, the line) had the five free cells in 1 s, then ten hits with the block in 3.8 s, the zombie
 * never out of the cell at a click, its blows on; the cell closed only after the hold's sword had killed it (13.9 s, 11 blows,
 * 13.5 to 2.5). So (`sword`): a mob that strikes at hand (reflexes.ts plainStriker: a zombie's kind) still in the cell after the
 * first round's two hits gets the next rounds with the sword (combat.ts chooseWeapon), as a player strikes it down there, then
 * the block; each strike at the sword's full charge (combat.ts cooldownMs since it came into the hand or the walls' last swing),
 * the shield up toward the mob between, as the hold's fightAtHand has it (the first probe struck at the block hits' pace, 0.2 to
 * 0.6 s apart, and eight hits left the zombie alive). The zombie stands in a pocket there: the cell beyond it is shut at its
 * head's height, so no hit's knock-back moves it out (the site's map). Measured on the place (caveShooters20a3.itest.ts `cell`,
 * 12 reps an arm): the first zombie dead sooner (5.6 to 9.3 s against 8.6 to 12.6 s), but a second at hand steps into the cell
 * as it falls, and the walls' time and blows came out the same (closed 8 of 12 against 9 of 12, 5.9 blows against 5.7 till
 * closed, one death in the fix's arm under two zombies' blows at a half-closed cell). So off by default, the code kept for the
 * owner's word (docs/phases/10m4.md, section 7). WALLS10M4_STRIKER=on: the sword's rounds.
 */
export const wallStrikerKnobs = {
  sword: (process.env.WALLS10M4_STRIKER ?? "off").trim().toLowerCase() === "on"
};

/**
 * 10m4 (pure): whether a wall cell's clearing round (`round`: 1 the first) at a mob in it is with the weapon: `sword` on, a mob
 * that strikes at hand (`striker`), a weapon carried (`weapon`), after the first round (that one with the block, 8n's).
 */
export function clearWithWeapon(r: { round: number; striker: boolean; weapon: boolean }): boolean {
  return wallStrikerKnobs.sword && r.striker && r.weapon && r.round >= 2;
}

/** 13n: the roof over the head against skeletons (roofOf); WALL_ROOF=off gives the line's walls (the server test's knob). */
export const roofKnobs = {
  on: (process.env.WALL_ROOF ?? "on").trim().toLowerCase() !== "off",
  /** 13q: the roof against blazes too, a block put on a wall's top in a jump first where nothing else holds it (WALL_ROOF_BLAZES=off: 13n's). */
  blazes: (process.env.WALL_ROOF_BLAZES ?? "on").trim().toLowerCase() !== "off",
  /**
   * 18k, the owner's word of 2026-12-03 (docs/phases/18k.md): "... jump up briefly and place a third block on one of the four sides,
   * against which he can then afterwards place a block directly above himself, and so is really completely walled in and safe;
   * this can moreover hold for all walling-in reflexes, since so far he is always still open and vulnerable from above": the roof
   * (13n's cell over the head, 13q's block on a wall's top in a jump where nothing holds it) in every break-off's walls, not only
   * with skeletons, blazes or climbers about (WALL_ROOF_ALWAYS=off: 13n's and 13q's gates).
   */
  always: (process.env.WALL_ROOF_ALWAYS ?? "on").trim().toLowerCase() !== "off"
};

/**
 * 25a (docs/phases/25a.md; z25d at 93.1 min): the walls are clicked from where the bot stands (planWalls: "whether a player could
 * fill it from where it stands"), but a side's click went through blocks.ts place(), which walks into position when no face is in
 * sight: on its own pillar's top in the roof hole of a fortress corridor, the feet 3 over the floor, the north cell's only face (the
 * corridor's wall) was hidden from the eyes by the roof's block over it (the plan's sight is the face's side only), and the walk to
 * click it dug that roof block and dropped the bot into the corridor beside the wither skeleton at 9 health: four blows in 3 s,
 * dead. 13n's roof is clicked from the cell only (stayPut); `stay` keeps every side's click so (no walk out of the walls: the cell
 * is refused, the rest of the walls go on). WALLSTAY25A=off: the line.
 * 25a2 (docs/phases/25a2.md; 25a's open point 6, taken with its recommendation by the owner's standing word; his rule: walls fast
 * and without gaps): `stay` on every side left a side open where the walk to a hidden face had closed it (14u's z13n once in 7
 * reps, the north side, alive at 8.2; 0 of 6 without it). So `narrow`: a side's click stays where the bot stands only where the
 * walk to it would leave the bot's stand over a drop, the side's column with no floor under its feet cell nor one under that (a
 * pillar's top, a ledge's open side: z25d's north and south cells over the corridor, its floor 3 down); every other side's click
 * walks as before 25a. WALLSTAY25A2=off: 25a's stay on every side.
 */
export const wallStayKnobs = {
  stay: (process.env.WALLSTAY25A ?? "on").trim().toLowerCase() !== "off",
  narrow: (process.env.WALLSTAY25A2 ?? "on").trim().toLowerCase() !== "off"
};

/**
 * 25a2 (pure): whether the walls' click of a side's `cell` stays where the bot stands (blocks.ts place's `stayPut`): `stay` on, and
 * with `narrow` only where the cell's column beside the walls' `feet` has no floor under the feet's height nor one under that (the
 * walk into it falls 2 or more off the stand). The base cell of a step down (its floor 2 under the feet) walks, as the line.
 */
export function wallClickStays(lookup: CellLookup, feet: Point, cell: Point, knobs: { stay: boolean; narrow: boolean } = wallStayKnobs): boolean {
  if (!knobs.stay) return false;
  if (!knobs.narrow) return true;
  const solid = (y: number): boolean => lookup(cell.x, y, cell.z)?.boundingBox === "block";
  return !solid(feet.y - 1) && !solid(feet.y - 2);
}

/**
 * 25a2 (docs/phases/25a2.md; 25a's open point 3, taken by the owner's standing word; his rules: never stand without the shield
 * where fighting is allowed, never walled in with a mob in the cell): in z25d the walls' click dropped the bot off its pillar's
 * top into the corridor beside the wither skeleton (3 down, a cell over), and `break_off` went on clicking its plan's cells round
 * the old cell from the floor for 5.7 s, the shield down for each click, four blows. 8v5 answers a knock into a cell beside at the
 * walls' height and follow() a drop in the cell's own column; nothing answered a fall or a knock off the stand. So `answer`: the
 * bot landed in another column OFF_STAND_DROP or more under the walls' cell (off a pillar's top or a ledge: the plan's "over a
 * drop"), the plan is dropped: the shield up toward the one at hand and the reaction ends with its words, so the reflexes read
 * the place anew (the low-health order: flee, else up a pillar, else the walls with a roof round the cell it is in; at hand, the
 * shield's fight). A step of one down, a walk to click on the walls' height (the line's, `narrow`'s other sides): as before.
 * WALLFALL25A2=off: the line.
 */
export const wallFallKnobs = {
  answer: (process.env.WALLFALL25A2 ?? "on").trim().toLowerCase() !== "off"
};

/** 25a2: a fall off the walls' stand counts from this far down (planWalls's "over a drop": no floor at the feet's height nor under it). */
export const OFF_STAND_DROP = 2;

/**
 * 25a2 (pure): the walls' stand left by a fall, its words; null with the knob off, not landed, in the walls' cell's column
 * (follow's drop in it), or less than OFF_STAND_DROP under the walls' height. `pos` the bot's position.
 */
export function offStandOf(feet: Point, pos: Point, landed: boolean, answer = wallFallKnobs.answer): string | null {
  if (!answer || !landed) return null;
  const at = { x: Math.floor(pos.x), y: Math.floor(pos.y), z: Math.floor(pos.z) };
  const down = feet.y - at.y;
  if ((at.x === feet.x && at.z === feet.z) || down < OFF_STAND_DROP) return null;
  return `fell ${down} off its stand to (${at.x}, ${at.y}, ${at.z})`;
}

/**
 * 8v5 (docs/phases/8v5.md; the owner's word of 2026-12-05 on 8v2's open point 2, his Q189): a hit's knock-back out of the walls'
 * cell while they go up. 8v2's measures (3 of 27 walls, the only ones that did not close): an arrow struck during the build (the
 * shield down for a click) and pushed the bot one cell over, into a cell of the walls' plan; the plan stayed round the old cell
 * (follow() follows a change of height only), every click there was refused ("where the bot's own body is: a player places no
 * block into itself"), and after 10 to 14 s "walls on 3 of 4 sides where it stood" with the bot beside them, in the open.
 * The answer (WALLS_KNOCK): `back` steps back to the middle of the walls' cell (as the walls' start does: a body over a cell's
 * edge keeps the block from going in there); `anew` takes the cell it was pushed into as the walls' cell, plans them round it and
 * steps to its middle; `off` is the line.
 */
export type KnockAnswer = "off" | "back" | "anew" | "near";
/**
 * wall3 (docs/phases/wall3.md; tobyclara1 run 13, the owner's word of 2026-12-11): `near`, the default since. A wither skeleton
 * stood in the walls' cell itself (at 72.7, -183.3 in the cell 72, -184), its blows pushed the bot west to the rim of a drop of
 * 7, and `back` walked it into the skeleton three times in 3.3 s, the shield down for each step ("knocked out of its cell to
 * (71, 64, -184): back into its cell"), a blow at each, 13 to 0. The owner: not the first cell as the walls' place once pushed
 * out of it, the one it is in or the next, never back to the cell where the mob is. So the cell it stands in now, else the
 * nearest cell round the body it can stand in (knockStepOf's `cells`: a floor, the feet and head free, no hazard), never one a
 * mob's box is in; the walls' own cell only where it is that nearest and free. None: no step (the walls' loop goes on from
 * where the body stands). WALLS_KNOCK=back, the line.
 */
function knockAnswerOf(raw: string | undefined): KnockAnswer {
  const v = (raw ?? "near").trim().toLowerCase();
  return v === "off" || v === "anew" || v === "back" ? v : "near";
}
export const knockKnobs: { answer: KnockAnswer } = { answer: knockAnswerOf(process.env.WALLS_KNOCK) };
/** 8v5: off its cell's middle by more than this, the body (half-width 0.3) is in a cell beside it: a block is refused there. */
export const KNOCK_OFF = 0.2;
/** 8v5: the steps back (or anew) in one walls at most: a knock each, not a walk that does not get there tried for ever. */
export const KNOCK_STEPS = 3;

/**
 * 22e12 (docs/phases/22e12.md; 22e11's open point 2, taken with its recommendation by the owner's standing word): the floats' slack
 * on KNOCK_OFF. A body pressed against a full block beside its cell stands 0.2 off the middle (half a cell less its half-width),
 * and the floats make that a hair more or less by where it stands: in z19c-s3's cave stream, against the east rock at x -8590.3,
 * 0.2000000000007 (22e11's drill). Over KNOCK_OFF so, it never counted as centred there (knockedOut in reflexes.ts), and a later
 * knock out of the cell was not answered; once centred, the same press against a block of its own cell (its wall, the rock) was
 * taken for a knock: "knocked out of its cell to <its own cell>: back into its cell", the shield down for a step of 0.2 and one of
 * the KNOCK_STEPS used (22e10's and 22e11's skelcell and group logs: 16 of the 25 steps into its own cell began from a body 0.20
 * off at x or z .30 or .70, against a block). So, with the knob on, within KNOCK_OFF + KNOCK_SLACK is in the middle. The slack is
 * far under any real push off it (a knock moves the body a tenth of a block or more a tick) and over the floats' error anywhere in
 * the world (a position's last bit is about 4e-9 at 30 million). KNOCKSLACK22E12=off, the line.
 */
export const knockSlackKnobs = {
  on: (process.env.KNOCKSLACK22E12 ?? "on").trim().toLowerCase() !== "off"
};
/** 22e12: the floats' slack added to KNOCK_OFF (blocks). */
export const KNOCK_SLACK = 1e-6;

/** 22e12 (pure): whether a body `off` its walls' cell's middle (the larger of x and z) is within KNOCK_OFF of it, the slack added with the knob on. */
export function withinKnockOff(off: number, slack = knockSlackKnobs.on): boolean {
  return off <= KNOCK_OFF + (slack ? KNOCK_SLACK : 0);
}

/**
 * 22e12 (docs/phases/22e12.md; 22e11's open point 1, taken with its recommendation by the owner's standing word): no wait for a
 * shot to pass before a walls' click at critical health among several drawing shooters near. bunker's letShotPass (5n) holds each
 * click up to 1.5 s while a shot is coming at the bot, the shield up toward it; with two or three skeletons at 1 to 5 blocks one
 * of them is always drawing, so the wait runs out at nearly every block (22e10's and 22e11's skelcell and group logs: 60 gaps of
 * 0.9 s or more from a block to the next click at health 6 or under with the shield up and no hit struck, the median 1.5 s, and
 * the second skeleton within 8 at 58 of them), and the zombie walks in at a side still open: 22e11's fix c9 rep 5 (the blocks 1.5 s apart after the follow, the zombie in at the open side,
 * dead at 10.3 s), 22e10's review `group` rep 4 (6 blocks, 4 blows at the still open walls, dead at 9.3 s). The shield faces one
 * drawer; the others' arrows came from behind all the same (22e10: 12 of 20 after the plan). 10e's rule among many blazes is the
 * same: no wait between the blocks, the shield up between the clicks (wallFire.ts; 8 blocks in 1.8 to 2.9 s against 1.4 to 1.8 s
 * a block). So, with the knob on, a click goes without the wait where the health is at 8v's critical health (shooterKnobs.wallsAt,
 * the walls' own, 6) or under and NO_WAIT_DRAWERS or more walking shooters holding a bow or a crossbow stand within
 * NO_WAIT_WITHIN, in sight and known; the shield down for the click alone and up again after it, as ever. SHOTWAIT22E12=off, the line.
 */
export const shotWaitKnobs = {
  drawers: (process.env.SHOTWAIT22E12 ?? "on").trim().toLowerCase() !== "off"
};
/** 22e12: "several" drawers: with one, the wait for its shot leaves a free second before its next draw (easy: a shot each 2 s). */
export const NO_WAIT_DRAWERS = 2;
/** 22e12: the drawers counted this near (blocks): the second one stood within 8 at 58 of the drills' 60 critical waits. */
export const NO_WAIT_WITHIN = 8;

/**
 * 22e12 (pure): whether a walls' click goes without the wait for a shot to pass: the knob on, `health` at or under `criticalAt`
 * (8v's wallsAt), and NO_WAIT_DRAWERS or more of `drawers` (the distances of the walking shooters with a bow in sight) within
 * NO_WAIT_WITHIN.
 */
export function clickWithoutWait(s: { health: number; criticalAt: number; drawers: ReadonlyArray<number> }, on = shotWaitKnobs.drawers): boolean {
  return on && s.health <= s.criticalAt && s.drawers.filter((d) => d <= NO_WAIT_WITHIN).length >= NO_WAIT_DRAWERS;
}

export interface KnockStep {
  /** The walls' cell to stand in the middle of: the old one (back), or the one it was pushed into (anew). */
  feet: Point;
  /** The walls planned anew round `feet`. */
  anew: boolean;
  /** The cell the body is in now. */
  from: Point;
}

/**
 * 8v5, pure: where the walls go on after a knock, else null. `feet` the walls' cell, `pos` the bot's position (landed). Null with
 * the knob off, with the body within KNOCK_OFF of the cell's middle (22e12: and the floats' slack, withinKnockOff), after a change
 * of height (follow()'s) and farther than the
 * cells round the walls' (not a knock). Else `back`: the walls' own cell; `anew`: the cell the body is in, where it is another
 * (a body over the edge of its own cell steps to the middle of it either way).
 */
export function knockStepOf(feet: Point, pos: Point, answer: KnockAnswer = knockKnobs.answer, cells?: KnockCells): KnockStep | null {
  if (answer === "off") return null;
  const off = Math.max(Math.abs(pos.x - (feet.x + 0.5)), Math.abs(pos.z - (feet.z + 0.5)));
  // 22e12: within KNOCK_OFF and the floats' slack (a body pressed against a block beside its cell).
  if (withinKnockOff(off)) return null;
  const from = { x: Math.floor(pos.x), y: Math.floor(pos.y), z: Math.floor(pos.z) };
  if (from.y !== feet.y || Math.abs(from.x - feet.x) > 1 || Math.abs(from.z - feet.z) > 1) return null;
  // wall3: the cell it is in, else the nearest it can stand in round the body; none with a mob's box in it.
  if (answer === "near" && cells) {
    const pick = nearKnockCell(feet.y, pos, cells);
    if (!pick) return null;
    const back = pick.x === feet.x && pick.z === feet.z;
    return back ? { feet: { x: feet.x, y: feet.y, z: feet.z }, anew: false, from } : { feet: pick, anew: true, from };
  }
  const moved = from.x !== feet.x || from.z !== feet.z;
  return answer === "anew" && moved ? { feet: from, anew: true, from } : { feet: { x: feet.x, y: feet.y, z: feet.z }, anew: false, from };
}

/** wall3: what knockStepOf's `near` reads of the cells round the body. */
export interface KnockCells {
  /** A body stands in the cell: a floor under it, its feet and head cells free, no hazard (standsIn). */
  stands(c: Point): boolean;
  /** A mob's box is in the cell. */
  held(c: Point): boolean;
}

/**
 * wall3 (pure): the walls' cell after a knock with `near`: of the nine cells at `y` round the body's cell, nearest to `pos`
 * (the cell's middle) first, the first a body stands in that no mob's box is in. Null: none.
 */
export function nearKnockCell(y: number, pos: Point, cells: KnockCells): Point | null {
  const bx = Math.floor(pos.x);
  const bz = Math.floor(pos.z);
  const round: Array<Point & { d: number }> = [];
  for (let dx = -1; dx <= 1; dx++) {
    for (let dz = -1; dz <= 1; dz++) {
      const c = { x: bx + dx, y, z: bz + dz };
      round.push({ ...c, d: Math.hypot(pos.x - (c.x + 0.5), pos.z - (c.z + 0.5)) });
    }
  }
  round.sort((a, b) => a.d - b.d);
  const pick = round.find((c) => cells.stands(c) && !cells.held(c));
  return pick ? { x: pick.x, y: pick.y, z: pick.z } : null;
}

/**
 * wall3 (pure): a body stands in `c`: the block under it full (not one it may not stand on: magma, a campfire, lava), the feet and
 * the head cells with nothing that holds a body (no full block) and no hazard (lava, fire, powder snow, a web, a berry bush).
 */
export function standsIn(lookup: CellLookup, c: Point): boolean {
  const floor = lookup(c.x, c.y - 1, c.z);
  if (!floor || floor.boundingBox !== "block" || BAD_FLOORS.has(floor.name)) return false;
  return [0, 1].every((dy) => {
    const b = lookup(c.x, c.y + dy, c.z);
    return !!b && b.boundingBox !== "block" && !HAZARDS.has(b.name);
  });
}

export type CellLookup = (x: number, y: number, z: number) => { name: string; boundingBox: string } | null | undefined;
export interface Point {
  x: number;
  y: number;
  z: number;
}

/** Not stood in or walked through (as the flight's FLIGHT_HAZARDS). */
const HAZARDS = new Set(["lava", "fire", "soul_fire", "powder_snow", "sweet_berry_bush", "cobweb"]);
/** Not stood on as a refuge (as the flight's FLIGHT_BAD_FLOORS). */
const BAD_FLOORS = new Set(["magma_block", "campfire", "soul_campfire", "lava"]);
/** Water, and what grows in it. */
export const WET = new Set(["water", "bubble_column", "seagrass", "tall_seagrass", "kelp", "kelp_plant"]);
/**
 * 10u: the plants of the Nether's forests that a placed block does not replace in vanilla (not in the game's
 * #replaceable: 1.21.11's data/minecraft/tags/block/replaceable.json) but one click breaks (no hardness, no collision):
 * a wall's cell holding one is broken, then filled (the owner: plants are no wall).
 */
export const WALL_PLANTS: ReadonlySet<string> = new Set(["twisting_vines", "twisting_vines_plant", "weeping_vines", "weeping_vines_plant", "warped_fungus", "crimson_fungus"]);
/**
 * old3b (docs/phases/old3b.md; bruteFlight14g's floor of z13o-s4): a stair in a wall's cell is no wall. Its half-height step
 * leaves a quarter of the cell open at the eyes' height, and the walls took it for a wall: the bunker there had a bottom stair
 * (facing east) for its south head cell, "walled in where it stood (5 blocks placed)", four sides two high and the roof, and a
 * piglin brute one up south of it saw the bot's eyes through the stair's open upper quarter (a ray through the run's blocks from
 * its eyes at each 0.25 s of the probe: clear from 1.6 to 3.3 south, every swing within 0.5 s after such a look), stepped to
 * the diagonal and struck: 9 blows in 22 s, dead (job L1, the probe's noleave rep 4; F5's fix rep 1 the same, 10 blows). The
 * owner's walls are without gaps (8n). With `dig` such a cell is a cell to fill (`digFirst` in planWalls: a stair the carried
 * tools dig within PARTIAL_DIG_MS, never by hand), the stair dug out and the block put in its place, in the brute's no-way end's
 * hold once the walls stand (reflexes.ts noWayEnd, bruteWalls.ts stairAgain): its first form dug it while the walls went up
 * (job L2: the dig's second held them open, the brute came into the bot's cell, a death and two reps down to 6.4 and 7.4).
 * `dig` false: the line (the stair a wall). Stairs only: the slabs' halves are states the plan's lookup does not read.
 */
export const partialWallKnobs = { dig: (process.env.PARTIALWALL_OLD3B ?? "on").trim().toLowerCase() !== "off" };
/** old3b: the most a stair in a wall's cell may take to dig with what is carried for it to be dug and filled. */
export const PARTIAL_DIG_MS = 1000;
/** old3b: a block in a wall's cell that leaves part of the cell open (a stair). */
export function partialWall(name: string): boolean {
  return name.endsWith("_stairs");
}

/**
 * 27c (docs/phases/27c.md; z27c, snap-ea5cfa01, 242.0 min, "fireballed by Blaze" beside the blaze spawner (258, 63, -261)): the
 * break-off "walled in where it stood (3 blocks placed)" at (259, 63, -259), its east side at the head a nether brick fence
 * (260, 64, -259) joined only south. A fence's box is a block's to the plan (boundingBox "block"), so the side read closed; its
 * post and one bar leave the cell's north half open, and the blaze 4 east and 2 lower struck the bot through it (a ray trace of
 * the blaze's shots against the death world's shapes: 5.6 and 23.8 of 100 shots hit at the bot's last two places, none with a
 * block in the fence's cell). The owner's word of 2026-12-12: a single fence is no wall; one joined to its neighbours closes the
 * side, one standing alone is open to shots. So a fence closes a wall's side only when its bars run across the whole cell: joined
 * at both ends of the side's line (north and south for an east or west side, east and west for a north or south side; the bar is
 * 1.5 high across the cell). With `dig` the walls dig such a fence out with a carried tool that does it within FENCE_DIG_MS
 * (never by hand) and put a block in its place, once the open cells are filled (reflexes.ts bunkerNow). FENCEWALL27C=off: the
 * line (every fence a wall).
 */
export const fenceWallKnobs = { dig: (process.env.FENCEWALL27C ?? "on").trim().toLowerCase() !== "off" };
/** 27c: the most a fence in a wall's cell may take to dig with what is carried for it to be dug and filled. */
export const FENCE_DIG_MS = 1000;
/** 27c: a fence (not a gate). */
export function fenceBlock(name: string): boolean {
  return name.endsWith("_fence");
}
/** 27c (pure): a fence in the wall's cell of the side (dx, dz) whose bars do not close it: not joined at both ends of the side's line. */
export function fenceLeavesSideOpen(name: string, props: Readonly<Record<string, unknown>> | null | undefined, dx: number, dz: number): boolean {
  if (!fenceBlock(name)) return false;
  const joined = (side: string): boolean => props?.[side] === true || props?.[side] === "true";
  return dx !== 0 ? !(joined("north") && joined("south")) : !(joined("east") && joined("west"));
}
/** 27c (pure): the cells of the walls round `feet` (the four sides at the feet and the head) that hold a fence leaving its side open. */
export function openFencesOf(read: (x: number, y: number, z: number) => { name: string; props?: Readonly<Record<string, unknown>> | null } | null | undefined, feet: Point): Point[] {
  const out: Point[] = [];
  for (const [dx, dz] of WALL_SIDES) {
    for (const dy of [0, 1]) {
      const c = { x: feet.x + dx, y: feet.y + dy, z: feet.z + dz };
      const b = read(c.x, c.y, c.z);
      if (b && fenceLeavesSideOpen(b.name, b.props, dx, dz)) out.push(c);
    }
  }
  return out;
}
/**
 * A carpet's sixteenth of a block: walked on, its cell stood in (the head has room under a ceiling 2 above the floor).
 * The flight's search takes it for a full block, so in a low lush cave a moss carpet was a wall.
 */
const THIN = new Set(["moss_carpet", "pale_moss_carpet"]);
const thin = (name: string): boolean => THIN.has(name) || name.endsWith("_carpet");
/** A fall onto the ground this high hurts nothing. */
export const SAFE_FALL = 3;
/** A fall is followed this far down at most. */
const MAX_FALL = 48;

export interface WayCell extends Point {
  steps: number;
  /** On a floor that burns (magma, a campfire): walked over, no refuge. */
  hot?: boolean;
  /** In water with no floor under it: swum. */
  swim?: boolean;
}

function rules(lookup: CellLookup) {
  const open = (x: number, y: number, z: number): boolean => {
    const b = lookup(x, y, z);
    return !!b && (b.boundingBox === "empty" || thin(b.name)) && !HAZARDS.has(b.name);
  };
  const wet = (x: number, y: number, z: number): boolean => {
    const b = lookup(x, y, z);
    return !!b && WET.has(b.name);
  };
  const floor = (x: number, y: number, z: number): boolean => {
    const f = lookup(x, y - 1, z);
    return !!f && f.boundingBox === "block" && !thin(f.name) && f.name !== "lava";
  };
  const standable = (x: number, y: number, z: number): boolean => floor(x, y, z) && open(x, y, z) && open(x, y + 1, z);
  const swimmable = (x: number, y: number, z: number): boolean => wet(x, y, z) && open(x, y, z) && open(x, y + 1, z);
  const node = (x: number, y: number, z: number): boolean => standable(x, y, z) || swimmable(x, y, z);
  /** Down the column from (x, y, z), itself open: where the fall ends well (water at any depth, ground within SAFE_FALL), else null. */
  const fall = (x: number, y: number, z: number, safe = SAFE_FALL): number | null => {
    for (let k = 1; k <= MAX_FALL; k++) {
      const yy = y - k;
      if (!open(x, yy, z)) return null;
      if (swimmable(x, yy, z)) return yy;
      if (standable(x, yy, z)) return k <= safe ? yy : null;
    }
    return null;
  };
  return { open, wet, floor, standable, swimmable, node, fall };
}

/**
 * Where a bot in the air (a jump, a fall, a step down under way) comes down: the feet cell itself when it can stand or
 * swim there, else the first cell down its column that it can (any height). The search and the walls start there.
 */
export function landingOf(lookup: CellLookup, feet: Point): Point {
  const r = rules(lookup);
  if (r.node(feet.x, feet.y, feet.z) || !r.open(feet.x, feet.y, feet.z)) return feet;
  const y = r.fall(feet.x, feet.y, feet.z, MAX_FALL);
  return y === null ? feet : { x: feet.x, y, z: feet.z };
}

/**
 * The cells a bot can walk, drop, swim or sink to from `feet` (breadth first, each with its steps): a standable cell
 * (a solid floor that is not lava, feet and head free of hazards and blocks, a carpet no block), a cell of water with
 * room for the head, a step up of 1 with head room (out of the water onto a bank too), a fall to where it ends well,
 * up and down a column of water; mobs are no obstacle. At most `maxNodes`, within `maxRadius` across; `enclosed` when
 * it found them all within both.
 */
export function wayOutCells(lookup: CellLookup, feet: Point, maxNodes = 2500, maxRadius = 48): WayCell[] & { enclosed: boolean } {
  const r = rules(lookup);
  const seen = new Set<string>([`${feet.x},${feet.y},${feet.z}`]);
  const out: WayCell[] = [];
  const queue: WayCell[] = [{ x: feet.x, y: feet.y, z: feet.z, steps: 0, ...(r.swimmable(feet.x, feet.y, feet.z) && !r.floor(feet.x, feet.y, feet.z) ? { swim: true } : {}) }];
  let edge = false;
  const push = (from: WayCell, x: number, y: number, z: number): void => {
    const key = `${x},${y},${z}`;
    if (seen.has(key)) return;
    seen.add(key);
    const floorName = lookup(x, y - 1, z)?.name ?? "";
    const swim = !r.standable(x, y, z);
    queue.push({ x, y, z, steps: from.steps + 1, ...(BAD_FLOORS.has(floorName) && !swim ? { hot: true } : {}), ...(swim ? { swim: true } : {}) });
  };
  while (queue.length > 0 && out.length < maxNodes) {
    const c = queue.shift()!;
    out.push(c);
    for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nx = c.x + dx;
      const nz = c.z + dz;
      if (Math.abs(nx - feet.x) > maxRadius || Math.abs(nz - feet.z) > maxRadius) {
        edge = true;
        continue;
      }
      let ny: number | null = null;
      if (r.node(nx, c.y, nz)) ny = c.y;
      else if (r.open(c.x, c.y + 2, c.z) && r.node(nx, c.y + 1, nz)) ny = c.y + 1;
      else if (r.open(nx, c.y, nz) && r.open(nx, c.y + 1, nz)) ny = r.fall(nx, c.y, nz);
      if (ny !== null) push(c, nx, ny, nz);
    }
    // Up and down a column of water: swum up, sunk down.
    if (r.wet(c.x, c.y, c.z)) {
      if (r.swimmable(c.x, c.y + 1, c.z)) push(c, c.x, c.y + 1, c.z);
      if (r.swimmable(c.x, c.y - 1, c.z)) push(c, c.x, c.y - 1, c.z);
    }
  }
  return Object.assign(out, { enclosed: !edge && out.length < maxNodes && queue.length === 0 });
}

/** An entity's box, as the game's: `width` across, `height` up from its feet. */
export interface Box {
  minX: number;
  minY: number;
  minZ: number;
  maxX: number;
  maxY: number;
  maxZ: number;
}
export function boxOf(p: Point, width: number, height: number): Box {
  return { minX: p.x - width / 2, minY: p.y, minZ: p.z - width / 2, maxX: p.x + width / 2, maxY: p.y + height, maxZ: p.z + width / 2 };
}
/** A box in the cell (x, y, z): the game refuses a block there. */
export function inCell(b: Box, x: number, y: number, z: number): boolean {
  const e = 1e-3;
  return b.maxX > x + e && b.minX < x + 1 - e && b.maxY > y + e && b.minY < y + 1 - e && b.maxZ > z + e && b.minZ < z + 1 - e;
}

export type WallCellState = "wall" | "fill" | "mob" | "float" | "stuck" | "unloaded";
export interface WallCell extends Point {
  /** -1 a base block in a step down under the feet cell, 0 the feet, 1 the head. */
  level: -1 | 0 | 1;
  state: WallCellState;
  /** Whether it can be filled (for a mob's cell: once the mob is out of it), counting a cell planned under it. */
  supported: boolean;
  /** Supported by a face beside it now, without the planned cell under it: it can be filled first. */
  own: boolean;
  mob?: string;
  wet?: boolean;
  /** 10u: a plant in it that a placed block does not replace but one click breaks (breakFirst): broken, then filled. */
  plant?: string;
  /** old3b: a stair in it (digFirst): dug out, then filled. */
  dig?: string;
  /** 27b: the helper under a side over a drop (edgeHelperOf): clicked on the side of the floor block, leaning out over the edge. */
  edge?: boolean;
}
export type WallSideState = "closed" | "fill" | "held" | "drop" | "open";
export interface WallSide {
  dx: number;
  dz: number;
  name: string;
  state: WallSideState;
  /** The cells to fill, in order (a base first, then the feet, then the head). */
  cells: WallCell[];
  why: string;
}
export interface WallPlan {
  feet: Point;
  sides: WallSide[];
  /** Cells that can be filled now. */
  toFill: number;
  /** Sides with a mob in a cell. */
  held: number;
  /** Every side closed, fillable, held by a mob (filled once it is out) or over a drop no walker comes up, and at most one held. */
  canClose: boolean;
  why: string;
}
export const WALL_SIDES: ReadonlyArray<[number, number, string]> = [
  [1, 0, "east"],
  [-1, 0, "west"],
  [0, 1, "south"],
  [0, -1, "north"]
];
/**
 * The most sides a mob may hold for the walls still to be worth it: that one fought at the walls (one at a time), its
 * cell filled once free. Two held are two striking at once, walls or not (z1o-s1 at 15.445: a zombie at the north and
 * one at the east, "walled in", four blows in 2.8 s, 10 to 1).
 */
export const HELD_SIDES_MAX = 1;
const EYE = 1.62;

/**
 * 27b (docs/phases/27b.md), the owner's word of 2026-12-12 after z27a: "also change it at an edge so that it no longer counts as a
 * wall, he should simply build it shut by sneaking out over it a bit and then setting a sort of helper block there under his
 * feet and then going back into the box and setting the 2 blocks above this block as well, that way he is then really walled
 * in and can also jump up without worry". `helper` on: a side over a drop (planWalls's "over a drop") is a side to
 * fill where edgeHelperOf finds its helper: the helper under its feet cell first (the walls' click there leans out over the edge,
 * sneaking: blocks.ts place's leanOver), then its feet and head cells on it. Where no helper goes (or its click was refused three
 * times: planWalls's `edge`), the side stays "over a drop" as before (counted shut by 7d's walls and wall3's hold), its words
 * saying why. WALLEDGE27B=off: the line, wall3's drop rule for every such side.
 */
/**
 * 27b `order`: when the walls close such a side (the helper, then its feet and head cells; reflexes.ts bunker, edgeSidesOrdered).
 * "last" (the default): after the other sides, the box closed round the bot before it leans out (the owner's "and then going back
 * into the box and setting the 2 blocks above this block as well, that way he is then really walled in"). "turn": at its turn in their
 * order, as every side; "first": before the others (WALLEDGE27B_ORDER). In the drill at z27a's notch, the skeletons coming from the
 * side across from the drop, at the run's timing: "last" 4 of 6 alive, walled in at 3.2 to 4.2 s where the lean (1.4 to 1.5 s)
 * came before the first blow; "turn" 4 of 9 alive (the line 4 of 9) and never walled in at its cell (the side toward them still
 * open during the lean: they stepped into the bot's cell and pushed it out onto its helper); "first" 0 of 3 (docs/phases/27b.md).
 */
export type EdgeOrder = "turn" | "first" | "last";
const edgeOrderOf = (v: string | undefined): EdgeOrder => {
  const o = (v ?? "last").trim().toLowerCase();
  return o === "first" || o === "turn" ? o : "last";
};
export const edgeWallKnobs: { helper: boolean; order: EdgeOrder } = {
  helper: (process.env.WALLEDGE27B ?? "on").trim().toLowerCase() !== "off",
  order: edgeOrderOf(process.env.WALLEDGE27B_ORDER)
};

/**
 * 27b: the walls' sides (as [dx, dz], in the walls' order) with a side whose helper goes under its edge put after the others
 * ("last"), before them ("first") or left at its turn ("turn"); the rest keep their order.
 */
export function edgeSidesOrdered(sides: ReadonlyArray<[number, number]>, plan: WallPlan, order: EdgeOrder = edgeWallKnobs.order): Array<[number, number]> {
  const out = sides.map(([dx, dz]) => [dx, dz] as [number, number]);
  if (order === "turn") return out;
  const edge = ([dx, dz]: [number, number]): number => (plan.sides.some((s) => s.dx === dx && s.dz === dz && s.cells.some((c) => c.edge)) ? 1 : 0);
  const sign = order === "first" ? -1 : 1;
  return out.sort((a, b) => sign * (edge(a) - edge(b)));
}

/** 27b: the helper block under a side over a drop, and what its click is against. */
export interface EdgeHelper extends Point {
  /** The block clicked: the one under the bot's feet. */
  against: Point;
  /** The face of `against` clicked, toward the side (its normal). */
  face: Point;
}

const LAVA_OR_FIRE = new Set(["lava", "fire", "soul_fire"]);

/**
 * 27b (pure): where the helper of the side (`dx`, `dz`) of the walls round `feet` goes, a side over a drop: the cell under the
 * side's feet cell, set against the side face of the full block the bot stands on, which the eyes see once the body leans out
 * over that edge sneaking (the body's middle past the face's plane; sneaking keeps it on its block). Its `why` where it cannot
 * go: no full block under the feet to click (`against`), the helper's cell not one a block may replace, lava there, a mob's box
 * in it, or no room for the lean (the side's feet or head cell not empty, lava or fire in it, a mob's box in it).
 */
export function edgeHelperOf(
  lookup: CellLookup,
  feet: Point,
  dx: number,
  dz: number,
  mobs: ReadonlyArray<{ name: string; box: Box }>,
  replaceable: (name: string) => boolean
): { helper: EdgeHelper; why?: undefined } | { helper?: undefined; why: string } {
  const against = { x: feet.x, y: feet.y - 1, z: feet.z };
  const cell = { x: feet.x + dx, y: feet.y - 1, z: feet.z + dz };
  const floor = lookup(against.x, against.y, against.z);
  if (!floor || floor.boundingBox !== "block" || thin(floor.name) || LAVA_OR_FIRE.has(floor.name)) return { why: "no block under the feet to click" };
  const h = lookup(cell.x, cell.y, cell.z);
  if (!h) return { why: "its cell not loaded" };
  if (LAVA_OR_FIRE.has(h.name)) return { why: `${h.name} in its cell` };
  if (!replaceable(h.name) || WET.has(h.name)) return { why: `${h.name} in its cell` };
  const mobIn = (x: number, y: number, z: number): string | undefined => mobs.find((m) => inCell(m.box, x, y, z))?.name;
  const inHelper = mobIn(cell.x, cell.y, cell.z);
  if (inHelper) return { why: `a ${inHelper} in its cell` };
  for (const dy of [0, 1]) {
    const b = lookup(cell.x, feet.y + dy, cell.z);
    if (!b || b.boundingBox !== "empty" || LAVA_OR_FIRE.has(b.name) || WET.has(b.name)) return { why: `no room to lean out (${b?.name ?? "not loaded"} beside the ${dy === 0 ? "feet" : "head"})` };
    const mob = mobIn(cell.x, feet.y + dy, cell.z);
    if (mob) return { why: `no room to lean out (a ${mob} beside the ${dy === 0 ? "feet" : "head"})` };
  }
  return { helper: { ...cell, against, face: { x: dx, y: 0, z: dz } } };
}

/**
 * The walls round `feet` (the bot standing in the middle of that cell): each side's cells and what they hold, what can
 * be filled now, and whether the walls can close. `mobs`: the boxes of what stands in the way of a block (mobs,
 * players, boats; not items). `replaceable`: a block a placed one may take the place of (air, water, grass).
 * 10u: `breakFirst`: a plant a placed block does not replace in vanilla but one click breaks (the Nether forests'
 * vines and fungi: WALL_PLANTS): a cell holding one is filled as an empty one, the plant broken first (z10m-s7 at 179.07:
 * "south twisting_vines_plant in the way, north twisting_vines_plant in the way", the walls given up).
 */
export function planWalls(
  lookup: CellLookup,
  feet: Point,
  mobs: ReadonlyArray<{ name: string; box: Box }>,
  replaceable: (name: string) => boolean,
  breakFirst: (name: string) => boolean = () => false,
  digFirst: (name: string, cell: Point) => boolean = () => false,
  edge: (helper: Point) => boolean = () => true
): WallPlan {
  const eye = { x: feet.x + 0.5, y: feet.y + EYE, z: feet.z + 0.5 };
  const solid = (x: number, y: number, z: number): boolean => lookup(x, y, z)?.boundingBox === "block";
  const OFFSETS: Array<[number, number, number]> = [[0, -1, 0], [0, 1, 0], [1, 0, 0], [-1, 0, 0], [0, 0, 1], [0, 0, -1]];
  /** A solid face beside the cell that the eyes see (the face's outer side towards them), or a cell planned under it. */
  const supported = (t: Point): boolean => {
    for (const [ox, oy, oz] of OFFSETS) {
      if (!solid(t.x + ox, t.y + oy, t.z + oz)) continue;
      // The shared face's centre, and its normal pointing into the cell (-offset).
      const fx = t.x + 0.5 + ox * 0.5;
      const fy = t.y + 0.5 + oy * 0.5;
      const fz = t.z + 0.5 + oz * 0.5;
      if ((eye.x - fx) * -ox + (eye.y - fy) * -oy + (eye.z - fz) * -oz > 0.01) return true;
    }
    return false;
  };
  const classify = (t: Point, level: -1 | 0 | 1, plannedBelow: boolean): WallCell => {
    const b = lookup(t.x, t.y, t.z);
    const cell = (state: WallCellState, extra: Partial<WallCell> = {}): WallCell => ({ ...t, level, state, supported: false, own: false, ...extra });
    if (!b) return cell("unloaded");
    const plant = !replaceable(b.name) && b.boundingBox !== "block" && breakFirst(b.name) ? { plant: b.name } : {};
    // old3b (partialWallKnobs): a stair that is dug out first is a cell to fill (its support read as for an empty one).
    const dug = !replaceable(b.name) && b.boundingBox === "block" && digFirst(b.name, t) ? { dig: b.name } : {};
    if (!replaceable(b.name) && !plant.plant && !dug.dig) return b.boundingBox === "block" && !thin(b.name) ? cell("wall", { supported: true, own: true }) : cell("stuck");
    const own = supported(t);
    const sup = own || plannedBelow;
    const mob = mobs.find((m) => inCell(m.box, t.x, t.y, t.z));
    if (mob) return cell("mob", { mob: mob.name, supported: sup, own, ...plant, ...dug });
    if (sup) return cell("fill", { supported: true, own, ...plant, ...dug });
    // old3b: a stair with nothing to place against once dug stays a wall, as before.
    if (dug.dig) return cell("wall", { supported: true, own: true });
    return cell("float", WET.has(b.name) ? { wet: true, ...plant } : plant);
  };
  const filled = (c: WallCell): boolean => c.state === "wall" || c.state === "fill" || (c.state === "mob" && c.supported);
  /** No floor for a walker in the side's column at the feet's level or one under it (7d's "over a drop"). */
  const overDrop = (x: number, z: number): boolean => lookup(x, feet.y - 1, z)?.boundingBox === "empty" && !WET.has(lookup(x, feet.y - 1, z)?.name ?? "") && !solid(x, feet.y - 2, z);
  const sides: WallSide[] = [];
  for (const [dx, dz, name] of WALL_SIDES) {
    const x = feet.x + dx;
    const z = feet.z + dz;
    let c0 = classify({ x, y: feet.y, z }, 0, false);
    let base: WallCell | null = null;
    // A step down beside the feet: a base block in it first (on the lower floor, seen over the edge), then the feet's.
    if (c0.state === "float" && !c0.wet) {
      const b = classify({ x, y: feet.y - 1, z }, -1, false);
      if (b.state === "fill" || (b.state === "mob" && b.supported)) {
        base = b;
        c0 = classify({ x, y: feet.y, z }, 0, true);
      }
    }
    // 27b (edgeHelperOf, edgeWallKnobs): over a drop, the helper under the feet cell, clicked leaning out over the edge, then the
    // feet's and the head's on it; where none goes (or `edge` refuses it: tried and refused), the side over a drop as before.
    let edgeWhy = "";
    if (edgeWallKnobs.helper && !base && c0.state === "float" && !c0.wet && overDrop(x, z)) {
      const e = edgeHelperOf(lookup, feet, dx, dz, mobs, replaceable);
      if (e.helper && edge(e.helper)) {
        base = { x: e.helper.x, y: e.helper.y, z: e.helper.z, level: -1, state: "fill", supported: true, own: true, edge: true };
        c0 = classify({ x, y: feet.y, z }, 0, true);
      } else edgeWhy = e.why ?? "its click refused 3 times";
    }
    const c1 = classify({ x, y: feet.y + 1, z }, 1, filled(c0));
    const cells = [...(base ? [base] : []), c0, c1];
    const mob = cells.find((c) => c.state === "mob");
    let state: WallSideState;
    let why: string;
    // Over a drop: no floor for a walker at the feet's level or one under it (a zombie one lower still reaches the bot).
    const dropBelow = c0.state === "float" && !c0.wet && overDrop(x, z);
    if (cells.every((c) => c.state === "wall")) {
      state = "closed";
      why = "stands";
    } else if (mob && cells.every((c) => filled(c))) {
      state = "held";
      why = `a ${mob.mob} in it`;
    } else if (cells.every((c) => filled(c))) {
      state = "fill";
      why = `${cells.filter((c) => c.state === "fill").length} to place`;
      // 27b: the helper under the edge (the side over a drop).
      if (base?.edge) why = `over a drop, ${why} (a helper under its edge first)`;
    } else if (dropBelow) {
      state = "drop";
      why = "over a drop";
      // 27b: why no helper goes there (the line's words with the knob off).
      if (edgeWhy) why = `over a drop (no helper: ${edgeWhy})`;
    } else {
      state = "open";
      const bad = cells.find((c) => !filled(c))!;
      why =
        bad.state === "mob"
          ? `a ${bad.mob} in it, nothing to place against`
          : bad.state === "stuck"
            ? `${lookup(bad.x, bad.y, bad.z)?.name ?? "something"} in the way`
            : bad.state === "unloaded"
              ? "not loaded"
              : `nothing to place against${bad.wet ? " (water)" : ""}`;
    }
    sides.push({ dx, dz, name, state, cells, why });
  }
  const toFill = sides.reduce((n, s) => n + s.cells.filter((c) => c.state === "fill").length, 0);
  const held = sides.filter((s) => s.state === "held").length;
  const canClose = sides.every((s) => s.state !== "open") && held <= HELD_SIDES_MAX;
  const why = sides
    .filter((s) => s.state !== "closed")
    .map((s) => `${s.name} ${s.why}`)
    .join(", ");
  return { feet, sides, toFill, held, canClose, why: why || "walled in already" };
}

export interface RoofCell extends Point {
  /** "fill": a block can go in now; "mob": a mob's box in it (hit out of it first, as a wall cell's). */
  state: "fill" | "mob";
  mob?: string;
  /** The sides it is open to at its height (east, west, south, north). */
  open: string[];
  why: string;
}

/**
 * 13n: the cell over the head cell of `feet` as a window that a block closes, else null: a block may replace what is in it
 * (not water: the head's way up to air there, placeRefusal), it is open to the side at its own height (a cell beside it
 * that is not a full block: an arrow comes in there over the head wall), and a player could fill it from the cell (the
 * underside of a full block over it, or the side of one beside it at its height; the eyes are under the one and inside the
 * column of the other, so both faces are in sight). A cell open only upward (a shaft) and one with nothing to place
 * against (the open sky over walls on flat ground) are none: as the line (5l: the shield at what comes over the top).
 */
export function roofOf(lookup: CellLookup, feet: Point, mobs: ReadonlyArray<{ name: string; box: Box }>, replaceable: (name: string) => boolean): RoofCell | null {
  const x = feet.x;
  const y = feet.y + 2;
  const z = feet.z;
  const b = lookup(x, y, z);
  if (!b || !replaceable(b.name) || WET.has(b.name) || WET.has(lookup(x, feet.y + 1, z)?.name ?? "")) return null;
  const solid = (cx: number, cy: number, cz: number): boolean => lookup(cx, cy, cz)?.boundingBox === "block";
  const open = WALL_SIDES.filter(([dx, dz]) => !solid(x + dx, y, z + dz)).map(([, , name]) => name);
  if (open.length === 0) return null;
  const faces = (solid(x, y + 1, z) ? 1 : 0) + (4 - open.length);
  if (faces === 0) return null;
  const mob = mobs.find((m) => inCell(m.box, x, y, z));
  const toward = `open to the ${open.join(", ")} over the head wall`;
  return mob ? { x, y, z, state: "mob", mob: mob.name, open, why: `${toward}, a ${mob.name} in it` } : { x, y, z, state: "fill", open, why: toward };
}

export interface RoofStep extends Point {
  /** The side whose wall's top it stands on (east, west, south, north). */
  side: string;
}

/**
 * 13q: where a block put on a wall's top in a jump gives the roof over the head something to be placed against, else null
 * (pure): only where the cell over the head is a window (a block may replace what is in it, dry, as roofOf's) that no face
 * holds a roof in (no full block over it, none beside it at its height: roofOf null) and is open over it (room for the
 * jump's head); the cell on a wall's top beside it: one a block may replace, dry, no mob's box in it, over a full block (the
 * head's wall). The sides in `order` (the walls' own, toward the shooters first), else east, west, south, north.
 */
export function roofStepOf(lookup: CellLookup, feet: Point, mobs: ReadonlyArray<{ name: string; box: Box }>, replaceable: (name: string) => boolean, order: ReadonlyArray<readonly [number, number]> = WALL_SIDES.map(([dx, dz]) => [dx, dz] as const)): RoofStep | null {
  const x = feet.x;
  const y = feet.y + 2;
  const z = feet.z;
  const b = lookup(x, y, z);
  if (!b || !replaceable(b.name) || WET.has(b.name) || WET.has(lookup(x, feet.y + 1, z)?.name ?? "")) return null;
  const solid = (cx: number, cy: number, cz: number): boolean => lookup(cx, cy, cz)?.boundingBox === "block";
  if (solid(x, y + 1, z) || WALL_SIDES.some(([dx, dz]) => solid(x + dx, y, z + dz))) return null;
  for (const [dx, dz] of order) {
    const name = WALL_SIDES.find(([sx, sz]) => sx === dx && sz === dz)?.[2] ?? "";
    const c = lookup(x + dx, y, z + dz);
    if (!c || !replaceable(c.name) || WET.has(c.name) || c.boundingBox !== "empty") continue;
    if (!solid(x + dx, feet.y + 1, z + dz)) continue;
    if (mobs.some((m) => inCell(m.box, x + dx, y, z + dz))) continue;
    return { x: x + dx, y, z: z + dz, side: name };
  }
  return null;
}

/** What blocks a block's place: living things, boats and minecarts; not items, orbs, arrows or clouds. */
export function keepsBlocksOut(entity: { type?: string; name?: string }): boolean {
  const type = entity.type ?? "";
  if (["mob", "hostile", "animal", "passive", "ambient", "player", "living", "water_creature"].includes(type)) return true;
  const name = entity.name ?? "";
  return /(_boat|_raft|minecart)$/.test(name) || name === "minecart";
}
