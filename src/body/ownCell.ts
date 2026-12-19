// Round cell1 (docs/phases/cell1.md): cm4c-01's death (the line a555372c, 14.7 min, "Toby was slain by Zombie" at (-254, 61,
// -827), at night, no armour, no shield, a stone sword). The bot stood at the foot of its strip mine's entrance, a hole one
// wide and two deep. The group's flight (24a2) found no way away and walled it in where it stood (two blocks placed, the roof
// refused three times), and the walls' own fight killed the zombie villager that had come into the hole. At 878.5 s the walls
// ended, at health 10. A zombie then came down into the bot's own cell and struck it four times in three seconds (880.2 to
// 883.1 s), 10 to 0, and the bot struck not once after 878.2 s. The tick answered every time with the low-health flight
// (eight reactions of 1 to 2 ms each): held by 17e's cave lock ("no way away but into the open cave, out of gear for it: held"),
// and with the walls of the hole round the bot (20a's `walled`) none of the held flight's answers was asked (17e's stand, 17e2's
// pillar, 19c's dig-in, 22e2's walls), nor a dig-in after it; the rest ended at once ("a hostile came close again"). 16o's fight
// in the own column, the cornered fight and the shut-in fight all stand back for walls round the bot (sealedAround), gap1's
// hand-over too, and wall1's fight inside the walls is the hold's, which is read below the reflexes' answers (wall3): with the
// flight answering every tick it never had a turn.
//
// The rule, the owner's word of 2026-12-14 ("if a mob stands in his own block, if fleeing is not possible he has to fight
// it instead of just standing there"; narrowed the same day: "a hostile mob, of course, only one that attacks him"): a flight
// that was not possible (held by the cave lock where it began, or the bot shut in by walls on its four sides) with a hostile
// mob in the bot's own cell that attacks the bot is followed by the fight against that mob first, where the bot stands: the
// best weapon carried, each strike at its full charge, the shield up between the strikes where one is carried (shield.ts
// fightMeleeWithShield, as wall1's fight inside the walls), until the mob is dead or out of the cell. Then the flight's end as
// before (the held flight's answers, the rest).
//
// "In the bot's own cell": the mob stands in the bot's block, its middle in the column of the bot's feet cell and its box
// within the feet cell or the head cell. Not the box's overlap alone: in the open every mob that touches the bot overlaps its
// cell, and the fight would come before 17e2's pillar, 19c's dig-in and 22e2's walls, which were measured as they are.
// "Attacks the bot": hostile by the body's read (observe.ts kindOf: a neutral mob only after its own attack) and a hit of its
// own on the bot in the body's hit memory (threats.ts recentHits: the server names who dealt each hurt, for an arrow the one
// who shot it), within ATTACKS_WITHIN_MS. A mob that never struck the bot is not fought by this rule, whatever its kind; nor
// one of a kind to spare that is calm (spareCell.ts).
// witch1 (unnamedHarm.ts, docs/phases/witch1.md; tobycm10's run 12, a witch in the bot's walled shaft): or, for a kind whose harm
// the server names no one for (HARMS_UNNAMED: a witch's splashes, the poison and wither ticks after a cave spider's, a bogged's or
// a wither skeleton's hit), such a harm of the bot within UNNAMED_WITHIN_MS (a hurt of the effect kinds with no cause, a harmful
// effect gained) while it stands in the bot's cell.
//
// Which kinds (the owner's second word of 2026-12-14: "why are some mobs excluded, then? What if a skeleton stands in the
// block ... or just as well an enderman or a brute"): every kind. The round's first filter (the zombie kind and the kinds
// the walls keep out) was this code's choice, not his rule: a skeleton that shoots from the bot's cell, a blaze, a spider, a
// brute, an enderman are fought alike, by the one fight. Held back (NOT_FOUGHT_IN_CELL): the warden (his rule: never
// fought), the iron golem (7o: run from, never fought) and the dragon (the End's fight is the program's); and a small magma
// cube (his rule: let be).
//
// The creeper (his third word: "Yes, hit the creeper anyway, even if it probably does no good, but maybe it has little
// health and dies after one hit"): it never strikes, so "attacks the bot" is its fuse (the swell the client is
// told, creeper.ts fusing). A fusing creeper is the creeper reaction's (creeper_blast preempts every reaction that does not
// save the life), so its strikes are that reaction's too: creeper.ts meetOne asks creeperStruckInCell where it has read that
// no run gets out of the blast (no step leads away, or a pit's bottom: the creeper reaction's own read of "the flight is not
// possible"), and strikeCreeperInCell strikes it at the weapon's full charge until it is dead, fuses no more, is out of the
// cell or goes off. The reaction's rules stay as they are: with a shield the step clear of a deadly drop comes first and
// the strikes end SHIELD_LEAD_MS before the blast, the shield then up facing it; without one the strikes stand where the
// pit's roof block and the wait under it stood (a roof over a creeper inside the pit keeps nothing off). The flight's end
// above never takes a creeper (ownCellFoe): one actor.
//
// The flight that never comes back (the continuation of the round, ownCellKnobs.start): in gear there is no cave lock, and
// the low-health flight from a piglin brute in the bot's hole walked legs of 0.4 to 0.6 blocks a second into the hole's walls
// ("stood still with a mob at hand, another way each time") while the brute struck, until the bot died: the flight's end,
// where the fight above is asked, was never reached (cell1.itest.ts, case brute: 4 of 4 dead with the fight at the end only).
// Walls round the bot (sealedAround: no walk leaves its cell) are the flight that is not possible as surely at its start and
// in its course as at its end, so (reflexes.ts fleeOrCellFoe) such a flight is not begun, or is cut, while walls stand round
// the bot with a mob that attacks it in its own cell, and the fight at its end comes at once. The cave lock's `held` stays an
// end's read: it is known only when the flight was refused.
//
// The fight's look: with the mob's box round the bot's eyes, the reach's point (what the shield fights turn the look to each
// 50 ms) jumps with every step of either, the look never settles, and xh2's gate holds each blow for its 300 ms: the sword's
// blows came 0.95 s apart in the drill and the bot died with the zombie one blow short. So this fight leaves the look as it is
// while the look the server has meets the mob's box (xh2's own keep rule; ownCellKnobs.steady) and turns it only when it does not.
//
// ownCellKnobs.fight (CELL1=off: the line a555372c, no fight at the flight's end and no strike at a creeper in the cell);
// ownCellKnobs.steady (CELL1_STEADY=off: the fight with the look turned each 50 ms); ownCellKnobs.creeper (CELL1_CREEPER=off:
// the creeper reaction as the line has it). Measured on the built case: cell1.itest.ts.
import type { Bot } from "mineflayer";
import { chooseWeapon } from "./combat";
import { sleep, type ActionContext } from "./context";
import { fusing } from "./creeper";
import { hitAllowed, sentLookOn } from "./fightLook";
import { standingOnPurpose } from "./hurtStanding";
import { strikeGapMs } from "./pickaxeFight";
import { fightMeleeWithShield, shieldedPlain } from "./shield";
import { deathOf } from "./threats";
import { unnamedHarmKnobs } from "./unnamedHarm";
import { entityInReach } from "./vanilla";

function knobsFromEnv(): { fight: boolean; steady: boolean; creeper: boolean; start: boolean } {
  const v = (process.env.CELL1 ?? "").trim().toLowerCase();
  const on = (name: string): boolean => (process.env[name] ?? "on").trim().toLowerCase() !== "off";
  return { fight: !(v === "off" || v === "line"), steady: on("CELL1_STEADY"), creeper: on("CELL1_CREEPER"), start: on("CELL1_START") };
}

/**
 * cell1: `fight`, at a flight that was not possible, the mob that attacks the bot in its own cell fought first (off: the line
 * a555372c). `steady`, in that fight the look left while it meets the mob's box (shield.ts MeleeShieldOptions.steadyLook; off:
 * turned to the reach's point each 50 ms as the other shield fights do, the measure's middle arm). `creeper`, with `fight`: a
 * creeper fusing in the bot's own cell, no run out of its blast, struck (off: the creeper reaction as the line has it).
 * `start`, with `fight`: no flight begun, or the flight cut, while walls stand round the bot (reflexes.ts sealedAround) with
 * such a mob in its cell, so that the fight at the flight's end comes at once (reflexes.ts fleeOrCellFoe; off: the fight only
 * where the flight came back by itself, the round's first form).
 */
export const ownCellKnobs = knobsFromEnv();

/**
 * How a flight was not possible: "held", by 17e's cave lock within HELD_WITHIN of where it began (caveFlight.ts heldByCaveLock);
 * "walled", the bot shut in on its four sides at the feet and the head (reflexes.ts sealedAround: its own walls, a hole's).
 */
export type FlightEnd = "held" | "walled";

/** CELL1_TRACE=1: each fight in the own cell said on the console too (a server test of a neighbour that prints no reactions). */
const traced = (process.env.CELL1_TRACE ?? "").trim() === "1";

/** A hit of the mob's own on the bot within this long: it attacks the bot (the body's hit memory, threats.ts HIT_MEMORY_MS). */
export const ATTACKS_WITHIN_MS = 30000;
/**
 * witch1: a harm that names no one within this long counts for a mob of HARMS_UNNAMED in the bot's cell: the poison's ticks come
 * every 1.25 s, Wither I's every 2 s, a splash's effect at once; a harm of before (the cell empty then) is not this mob's.
 */
export const UNNAMED_WITHIN_MS = 5000;
/**
 * witch1: the kinds whose harm reaches the bot with no one named (unnamedHarm.ts): a witch's splash potions (poison, weakness,
 * slowness; only harming names it), and the poison or wither ticks after a cave spider's bite, a bogged's arrow, a wither
 * skeleton's blow (their hits are named, their effects' ticks are not).
 */
export const HARMS_UNNAMED: ReadonlySet<string> = new Set(["witch", "cave_spider", "bogged", "wither_skeleton"]);
/** The fight in the own cell lasts this long at most (16o's fight in the own column, PASSAGE_FIGHT_MS). */
export const OWN_CELL_FIGHT_MS = 14000;
/** The mob out of the cell this long: the fight ends (a blow's lift and a knock inside the cell are shorter). */
export const OUT_OF_CELL_MS = 400;

/** A mob about the bot as the rule reads it. */
export interface CellMob {
  id: number;
  name: string;
  /** Its feet. */
  x: number;
  y: number;
  z: number;
  height: number;
  /** Hostile by the body's read (observe.ts kindOf: a neutral mob only once it attacked). */
  hostile: boolean;
  /** A magma cube of the smallest size (smallCubes.ts smallMagmaCube: let be, the owner's rule). */
  smallCube: boolean;
  /** A calm mob of a kind to spare (spareCell.ts spareInCell). */
  spared: boolean;
  /** How long ago its last hit on the bot was (threats.ts recentHits), in ms; null: none known. */
  struckAgo: number | null;
  /** witch1: how long ago the bot's last harm that names no one was (unnamedHarm.ts), in ms; null or absent: none known. */
  unnamedAgo?: number | null;
}

/** Whether the mob stands in the bot's own cell (pure): its middle in the feet cell's column, its box within the feet or the head cell. */
export function inOwnCell(feet: { x: number; y: number; z: number }, m: { x: number; y: number; z: number; height: number }): boolean {
  return Math.floor(m.x) === feet.x && Math.floor(m.z) === feet.z && m.y < feet.y + 2 && m.y + m.height > feet.y;
}

/**
 * The kinds this rule does not fight: the warden (the owner's standing rule: never fought, threats.ts NEVER_FOUGHT), the iron
 * golem (7o: run from, never fought) and the dragon (the End's fight is the program's). A creeper is struck, by the creeper
 * reaction (creeperStruckInCell), never at a flight's end (ownCellFoe).
 */
export const NOT_FOUGHT_IN_CELL: ReadonlySet<string> = new Set(["warden", "iron_golem", "ender_dragon"]);

/** Whether a mob of this kind is fought in the bot's own cell (pure): every kind but NOT_FOUGHT_IN_CELL's and a small magma cube. */
export function kindFoughtInCell(name: string, smallCube: boolean): boolean {
  return !NOT_FOUGHT_IN_CELL.has(name) && !smallCube;
}

/**
 * Whether the mob attacks the bot (pure): hostile, and a hit of its own on the bot within `within`; witch1 (`unnamed`, the knob):
 * or a kind of HARMS_UNNAMED and a harm of the bot that names no one within UNNAMED_WITHIN_MS (the caller asks it of a mob in
 * the bot's own cell).
 */
export function attacksTheBot(m: { hostile: boolean; struckAgo: number | null; name?: string; unnamedAgo?: number | null }, within = ATTACKS_WITHIN_MS, unnamed = unnamedHarmKnobs.on): boolean {
  if (!m.hostile) return false;
  if (m.struckAgo !== null && m.struckAgo <= within) return true;
  return unnamed && m.name !== undefined && HARMS_UNNAMED.has(m.name) && m.unnamedAgo !== undefined && m.unnamedAgo !== null && m.unnamedAgo <= UNNAMED_WITHIN_MS;
}

/**
 * cell1 (pure): the mob to fight first at a flight's end, or null. `flight` how the flight was not possible (null: it was
 * possible, or it was no flight's end); `feet` the bot's feet cell; `mobs` those about. A mob in the bot's own cell that
 * attacks the bot, of any kind but the ones held back (kindFoughtInCell) and not one to spare; of several, the one that
 * struck last (witch1: one whose hit was named before one that harms unnamed).
 */
export function ownCellFoe<T extends CellMob>(s: { flight: FlightEnd | null; feet: { x: number; y: number; z: number }; mobs: ReadonlyArray<T> }, knob = ownCellKnobs.fight): T | null {
  if (!knob || s.flight === null) return null;
  // A creeper is the creeper reaction's (creeperStruckInCell): one actor.
  const foes = s.mobs.filter((m) => m.name !== "creeper" && kindFoughtInCell(m.name, m.smallCube) && !m.spared && attacksTheBot(m) && inOwnCell(s.feet, m));
  if (foes.length === 0) return null;
  return foes.reduce((a, b) => ((b.struckAgo ?? Infinity) < (a.struckAgo ?? Infinity) ? b : a));
}

/**
 * cell1 (pure), the creeper reaction's question: whether a creeper is struck where the bot stands. It is in the bot's own
 * cell and fusing (a creeper never strikes: its fuse is its attack), and no run gets out of its blast (`shut`: the creeper
 * reaction's read, no step leads away or a pit's bottom, and no sprint by it gets out).
 */
export function creeperStruckInCell(s: { feet: { x: number; y: number; z: number }; creeper: { x: number; y: number; z: number; height: number }; fusing: boolean; shut: boolean }, knob = ownCellKnobs.fight && ownCellKnobs.creeper): boolean {
  return knob && s.fusing && s.shut && inOwnCell(s.feet, s.creeper);
}

/** The strikes at a creeper in the cell go on this long at most (its fuse is 1.5 s; one that stopped and began again). */
const CREEPER_STRIKES_MS = 4000;

/**
 * cell1: the strikes at the creeper fusing in the bot's own cell (creeper.ts meetOne, where creeperStruckInCell says so):
 * the best weapon carried, each strike at its full charge (one in hand already is charged; one equipped now after its
 * charge), the look turned to it only where the look the server has does not meet its box. Until it is dead, gone (its
 * blast), fuses no more, is out of the cell, or `leadMs` before its blast (the shield's lead, where one is carried: the
 * caller raises it then; 0: until the blast). Its words.
 */
export async function strikeCreeperInCell(ctx: ActionContext, id: number, leadMs: number): Promise<string> {
  const { bot } = ctx;
  const t0 = Date.now();
  const weapon = chooseWeapon(bot);
  const gap = strikeGapMs(weapon);
  let ready = t0;
  if (weapon && bot.heldItem?.name !== weapon) {
    const item = bot.inventory.items().find((i) => i.name === weapon);
    if (item) {
      await bot.equip(item, "hand").catch(() => undefined);
      ready = Date.now() + gap;
    }
  }
  const p = bot.entity.position;
  const head = `the creeper fusing in the bot's own cell, no way out of its blast: struck where the bot stands with ${weapon ?? "the hand"}`;
  const begun = `at (${Math.floor(p.x)}, ${Math.floor(p.y)}, ${Math.floor(p.z)}), health ${Math.round(bot.health * 10) / 10}: ${head} (#${id})`;
  (bot as unknown as { emit(event: string, what: string): void }).emit("own_cell", begun);
  if (traced) console.log(`CELL1 ${begun}`);
  let swings = 0;
  let end = "";
  while (!end) {
    const e = bot.entities[id];
    const f = fusing(bot).find((x) => x.id === id);
    if (deathOf(bot, id)) end = "killed it";
    else if (!e?.position || e.isValid === false) end = "it went off";
    else if (!f) end = "it fuses no more";
    else if (leadMs > 0 && f.msLeft < leadMs) end = `${Math.max(0, Math.round(f.msLeft))} ms before its blast`;
    else if (!bot.entity || !inOwnCell({ x: Math.floor(bot.entity.position.x), y: Math.floor(bot.entity.position.y + 0.2), z: Math.floor(bot.entity.position.z) }, { x: e.position.x, y: e.position.y, z: e.position.z, height: e.height ?? 1.7 })) end = "it is out of the cell";
    else if (Date.now() - t0 > CREEPER_STRIKES_MS) end = "it has not gone off yet";
    if (end || !e) break;
    const reach = entityInReach(bot, e);
    if (Date.now() >= ready && reach.ok) {
      if (!sentLookOn(bot, e)) await bot.lookAt(reach.point, true).catch(() => undefined);
      if (hitAllowed(bot, e)) {
        bot.attack(e);
        swings += 1;
        ready = Date.now() + gap;
      }
    }
    await sleep(ctx, 50);
  }
  const text = `${head}: ${swings} strike${swings === 1 ? "" : "s"}, ${end}`;
  if (traced) console.log(`CELL1 ended: ${swings} strikes, ${end}; health ${Math.round(bot.health * 10) / 10}`);
  return text;
}

/**
 * cell1: the fight against `foe` in the bot's own cell, where the bot stands: the best weapon carried (none: the hand), each
 * strike at its full charge, the shield up between the strikes where one is carried (shield.ts fightMeleeWithShield), until
 * it is dead, gone, out of the cell for OUT_OF_CELL_MS (`inCell`), or OWN_CELL_FIGHT_MS are over. Its words.
 */
export async function fightInOwnCell(ctx: ActionContext, foe: { id: number; name: string }, flight: FlightEnd, inCell: () => boolean): Promise<string> {
  const { bot } = ctx;
  return standingOnPurpose(bot, "the fight in its own cell", () => fightThere(ctx, bot, foe, flight, inCell));
}

async function fightThere(ctx: ActionContext, bot: Bot, foe: { id: number; name: string }, flight: FlightEnd, inCell: () => boolean): Promise<string> {
  const health0 = bot.health;
  const t0 = Date.now();
  const weapon = chooseWeapon(bot);
  const head = `a ${foe.name} that attacks the bot stands in its own cell, the flight ${flight === "held" ? "held" : "shut in by the walls round it"}: fought where it stands with ${weapon ?? "the hand"}`;
  // For the trace (the eval's runner writes it as `own_cell`): the fight's start, also where a death cuts the reaction's words.
  const p = bot.entity.position;
  const begun = `at (${Math.floor(p.x)}, ${Math.floor(p.y)}, ${Math.floor(p.z)}), health ${Math.round(bot.health * 10) / 10}: ${head} (#${foe.id})`;
  (bot as unknown as { emit(event: string, what: string): void }).emit("own_cell", begun);
  if (traced) console.log(`CELL1 ${begun}`);
  const leg = new AbortController();
  const onAbort = (): void => leg.abort(ctx.signal.reason);
  if (ctx.signal.aborted) leg.abort(ctx.signal.reason);
  ctx.signal.addEventListener("abort", onAbort, { once: true });
  let outSince = 0;
  let left = false;
  const look = setInterval(() => {
    if (left || !bot.entity) return;
    if (inCell()) outSince = 0;
    else outSince ||= Date.now();
    if (outSince && Date.now() - outSince >= OUT_OF_CELL_MS) {
      left = true;
      leg.abort("the mob is out of the bot's cell");
    }
  }, 50);
  let text = "";
  try {
    text = (await fightMeleeWithShield({ ...ctx, signal: leg.signal }, foe.id, weapon, OWN_CELL_FIGHT_MS, shieldedPlain, { steadyLook: ownCellKnobs.steady })).text;
  } catch (error) {
    if (ctx.signal.aborted || !left) throw error;
    text = `it is out of the cell after ${Math.round((Date.now() - t0) / 100) / 10} s`;
  } finally {
    clearInterval(look);
    ctx.signal.removeEventListener("abort", onAbort);
  }
  if (traced) console.log(`CELL1 ended: ${text}; health ${Math.round(health0 * 10) / 10} to ${Math.round(bot.health * 10) / 10}`);
  return `${head}: ${text}; health ${Math.round(health0)} to ${Math.round(bot.health)}`;
}
