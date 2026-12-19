// Round 17c (docs/phases/17c.md), the owner's word of 2026-12-02 on death 3: "also take in the desert skeletons, parched, as
// the fix for 3", and "so to protect against pillagers and parched, the bot, when he has armour and a shield, should go about
// it exactly as against skeletons, block, sprint at them, kill".
//
// z17d-s5 (2026-12-02, the line f6d87da5, server 5; 52.9 min, "slain by Zombie"), its part at 31.6 to 32.2 min: at night on a
// desert shore, no armour, a stone sword, food 8 and nothing to eat, a parched (1.21.11's skeleton of the desert: a bow, its
// arrows of Weakness) shot the bot from 12.1 blocks. The defend reflex went for it (two arrows, 19 to 13.5, as for a skeleton
// alone above the flight's health), then at 10.5 with the parched 2.9 off the low-health branch took it for a mob that strikes:
// not cover from a shooter out of its sight (reflexes.ts SHOOTERS: "running from them does not help, being out of their sight
// does") but the flight from a melee mob, 18 blocks west in a straight line in its sight, three arrows (10.5 to 3); at 3 the
// walls, held 447 s with nothing to eat. The parched stood in two lists only (shooterFight.ts SKELETON_KINDS, respawnNight.ts
// SHOOTERS); every other list of the skeleton's kind left it out (shield.ts: no shield's kind for it, no draw seen; caution.ts:
// no walking shooter in the group read; tidy.ts: not dangerous to a chore; ...).
//
// So the parched is in each list where a skeleton, a stray and a bogged are, by that list's meaning (a shooter, a walking one,
// one that draws a bow, one dangerous to a chore, its reach a skeleton's 16), behind one knob: `parchedKnobs.shooter` on (the
// fix), off the line's lists (PARCHED_SHOOTER=off). The lists' own names and the places that read them are unchanged: each such
// list is made by `withParched` (its `has` answers the parched while the knob is on), a reach by name looked up `asSkeleton`.
// Not changed: idle.ts's BURN_IN_THE_SUN (a parched does not burn by day: the drill's one kept its 16 health 6 s in the open at
// noon, as round 9l's desert drill saw), spawners.ts's kinds (no spawner makes one), the sounds of caves.ts.
import { sleep, type ActionContext } from "./context";

/**
 * 17c: `shooter`, the parched in the shooter lists of the skeleton's kind (on); off, the line's lists without it
 * (PARCHED_SHOOTER=off). `weakCover`, under the Weakness its arrows give, no fight at hand with a walking shooter whose sword's
 * hit the Weakness leaves at WEAK_HIT_MAX or less: out of its sight instead, and the low-health flight from one by 13w's bare rules
 * (on till out of its sight or 24 off, no rest in its sight) (on; PARCHED_WEAK_COVER=off). `weakWalls`, so
 * weakened at night at the surface, 8v's walls from the flight's health on, not first at its critical 6 (on; PARCHED_WEAK_WALLS=off).
 * 17c2: `weakFlee`, weakened so (any Weakness, weakHit), no fight with what strikes or shoots but WEAK_STILL_FOUGHT's kinds: the
 * flight of a bot with no weapon (13w's from a walking shooter) instead of the defend's chase, the low-health branch's fight at
 * hand and 8v's cycle, a fight under way so ended, mc.attack at a hostile refused with the reason (on; PARCHED_WEAK_FLEE=off).
 * 18e: `weakIron`, weakened so is a hit under WEAK_HIT_UNDER (2): the iron sword's 2 under Weakness I fights on everywhere (17c's
 * cover and night walls, 17c2's flight, mc.attack); off, 17c's "WEAK_HIT_MAX or less" (on; PARCHED_WEAK_IRON=off). `weakStand`,
 * the stands where there is no way away fight on weakened while the hit does damage; with a hit of none (weakNoHarm), 8v's walls
 * where they close and the hold in them until the Weakness is gone (on; PARCHED_WEAK_STAND=off).
 */
export const parchedKnobs = {
  shooter: (process.env.PARCHED_SHOOTER ?? "on").trim().toLowerCase() !== "off",
  weakCover: (process.env.PARCHED_WEAK_COVER ?? "on").trim().toLowerCase() !== "off",
  weakWalls: (process.env.PARCHED_WEAK_WALLS ?? "on").trim().toLowerCase() !== "off",
  weakFlee: (process.env.PARCHED_WEAK_FLEE ?? "on").trim().toLowerCase() !== "off",
  weakIron: (process.env.PARCHED_WEAK_IRON ?? "on").trim().toLowerCase() !== "off",
  weakStand: (process.env.PARCHED_WEAK_STAND ?? "on").trim().toLowerCase() !== "off"
};

export const PARCHED = "parched";

/** A list of mob names whose `has` answers the parched too while parchedKnobs.shooter is on (iteration: the names given). */
class WithParched extends Set<string> {
  override has(name: string): boolean {
    return super.has(name) || (name === PARCHED && parchedKnobs.shooter);
  }
}

/** 17c: a shooter list of the skeleton's kind, the parched in it while parchedKnobs.shooter is on. */
export function withParched(names: Iterable<string>): ReadonlySet<string> {
  return new WithParched(names);
}

// ---- the Weakness of its arrows -------------------------------------------------------------------------------------------
//
// The server drill (parched17c.itest.ts "sun", 1.21.11 on easy): a parched's arrow puts Weakness I on the bot for 30 s, again
// with each arrow; its health is 16. A level of Weakness takes 4 off a melee hit (the attack damage's modifier): the stone sword's
// 5 is 1, a wooden or golden sword's 4 is 0, an iron sword's 6 is 2. The drill's "near" (the run's low-health moment, the bot
// weakened by its three arrows, the parched 3.2 off) with the parched a shooter only: the low-health branch fought it at hand
// ("within reach, fought rather than hidden from", 5i's rule for a skeleton beside the bot): "parched is still alive after 10 s"
// in 3 of 4 fights, health 10.5 to 1 in one, one more dead after its cover found none. A fight it cannot win at hand is none:
// cover from it (out of its sight), as from a shooter further off.

/**
 * A melee hit's damage by the weapon (1.21: the base 1 with the weapon's own), none carried a fist's 1. 18e: the copper ones of
 * 1.21.9 (combat.ts chooseWeapon's tier between stone and golden; the copper material's bonus a stone one's: its sword 5, its
 * axe 9): before, read as a fist's (a copper sword's hit under Weakness I 0, not its 1).
 */
const WEAPON_HIT: Readonly<Record<string, number>> = {
  wooden_sword: 4, golden_sword: 4, stone_sword: 5, copper_sword: 5, iron_sword: 6, diamond_sword: 7, netherite_sword: 8,
  wooden_axe: 7, golden_axe: 7, stone_axe: 9, copper_axe: 9, iron_axe: 9, diamond_axe: 9, netherite_axe: 10
};
/** What a level of Weakness takes off a melee hit. */
export const WEAKNESS_PER_LEVEL = 4;
/** 17c: under the Weakness a hit this small or less (a parched's 16 health in 8 hits or more) is no fight at hand with a shooter. */
export const WEAK_HIT_MAX = 2;
/**
 * 18e (docs/phases/18e.md), the owner's word of 2026-12-03 on 17c2's question 1 ("under 2" or "2 or less", the iron sword's 2
 * under Weakness I): "yes, keep fighting with the iron sword under weakness". With
 * parchedKnobs.weakIron a hit under this is weak (the stone sword's 1, a wooden or golden one's 0); the iron sword's 2 fights.
 */
export const WEAK_HIT_UNDER = 2;

/** 17c: the melee hit of `weapon` under Weakness of `level` (0: none), never under 0. Pure. */
export function hitUnderWeakness(weapon: string | null, level: number): number {
  return Math.max(0, (weapon ? (WEAPON_HIT[weapon] ?? 1) : 1) - WEAKNESS_PER_LEVEL * Math.max(0, level));
}

/**
 * 17c: weakened (`level` of Weakness) so that `weapon`'s hit is WEAK_HIT_MAX or less: no fight it wins at hand. 18e
 * (parchedKnobs.weakIron): under WEAK_HIT_UNDER, the iron sword's 2 under Weakness I not weak. Pure.
 */
export function weakHit(weapon: string | null, level: number): boolean {
  if (level <= 0) return false;
  const hit = hitUnderWeakness(weapon, level);
  return parchedKnobs.weakIron ? hit < WEAK_HIT_UNDER : hit <= WEAK_HIT_MAX;
}

/** 17c: whether a weakened bot (`level` of Weakness) with `weapon` keeps out of a fight at hand with a walking shooter. Pure. */
export function weakAtHand(weapon: string | null, level: number): boolean {
  return parchedKnobs.weakCover && weakHit(weapon, level);
}

// The drill's "far" and "near" with the cover (weakAtHand): it did not shake the parched either. It kept 2 to 4 off the bot
// through the cover's two blocks, the flights and the cover again ("built 2 blocks of cover; out of its sight; a hostile came
// close again", the next arrow), as it kept to the run's flight; one of six dead on either arm in "far", the rest down to 2 to 4.5
// before 8v's walls at 6 or less, which held where they went up. The owner's word for the night (2026-12-02): "at night he is
// supposed to wall himself in when he had to flee too often and has nothing to defend himself with or to eat". Weakened so,
// its sword is nothing to defend itself with: at night at the surface 8v's walls (the skeletons' "walled in at once with blocks") from the flight's health on,
// where they close all round (reflexes.ts shooterAnswerNow): walls on three sides at the run's shore, the water's side open, did
// not keep it off (it walked round to the open side and shot on).

/**
 * 17c: the health from which 8v's walls go up against the skeleton's kind for a bot weakened so (weakHit) at night at the surface:
 * the flight's (`fleeAt`), when over 8v's own `wallsAt`; null where 8v's own holds (by day, not weakened so, the knob off). Pure.
 */
export function weakWallsAt(s: { night: boolean; weapon: string | null; level: number; wallsAt: number; fleeAt: number }): number | null {
  if (!parchedKnobs.weakWalls || !s.night || !weakHit(s.weapon, s.level) || s.fleeAt <= s.wallsAt) return null;
  return s.fleeAt;
}

/** The bot's level of Weakness now (0: none). */
export function weaknessOf(bot: { registry: unknown; entity: { effects?: unknown } }): number {
  const id = (bot.registry as { effectsByName?: Record<string, { id: number } | undefined> }).effectsByName?.Weakness?.id;
  const effects = bot.entity?.effects as Record<number, { amplifier?: number } | undefined> | undefined;
  const on = id === undefined ? undefined : effects?.[id];
  return on ? (on.amplifier ?? 0) + 1 : 0;
}

// ---- 17c2: weakened so, no fight: the flight ---------------------------------------------------------------------------------
//
// Round 17c2 (docs/phases/17c2.md), the owner's word of 2026-12-02 on 17c's open point 2 (only the low-health branch and the
// night's walls read the Weakness; the defend's chase, 8v's kill phase after an arrow through and mc.attack fought on weakened at
// the sword's full count): "yes, weakened, the behaviour should be the same as with the parched, under 2 damage does nothing
// and he should flee". And on the night: "no, walling in at night should stay as it is now" (17c's weakWalls unchanged).
//
// One threshold with 17c's: weakHit, the weapon's hit under the Weakness WEAK_HIT_MAX (2) or less (the stone sword's 1, a wooden
// or golden one's 0, an iron one's 2; a diamond one's 3 and every axe fight on). The owner says "under 2"; the only weapon the two
// readings part on is the iron sword under Weakness I (2): weak here, as in 17c (the record's question to the owner).
// So weakened so, with a weapon (a bot with none is bare on the line already), the reflexes take the bot for one with no weapon
// as far as a fight goes (reflexes.ts): the flight of a bare bot from what is near or hit it (13w's from a walking shooter: on till
// out of its sight or 24 off), not the defend's chase, not the low-health branch's fight at hand, not 8v's cycle; a defend or that
// fight under way is ended once the Weakness comes (boundedByWeakness), and the model's mc.attack at a hostile is refused, or ended,
// with the reason (weakAttackRefusal). Not the stands where a flight was measured to fail and that keep the bot where it is by
// their own rules (16o's stuck in a passage, 7l's lone fast striker, 7r's spider pair, 12r's kin and 15m's shut-in stand, 9m's
// fight where it was held standing, 12x's lone wither skeleton), nor the bow (a Weakness takes nothing off an arrow), nor the
// kinds below.

/**
 * 17c2: the kinds still fought weakened, by the owner's own rules for them: an enderman is never run from (15c: "never flee
 * from endermen", it teleports after whoever runs), silverfish are fought on (8o: no wall, pillar or flight keeps them off).
 */
export const WEAK_STILL_FOUGHT: ReadonlySet<string> = new Set(["enderman", "silverfish"]);

/** 17c2: weakened (`level`) so that `weapon`'s hit is WEAK_HIT_MAX or less, a weapon carried: no fight, the flight (knob on). Pure. */
export function weakFlees(weapon: string | null, level: number): boolean {
  return parchedKnobs.weakFlee && weapon !== null && weakHit(weapon, level);
}

/** 17c2: weakFlees, and `name` not of WEAK_STILL_FOUGHT: that one is not fought. Pure. */
export function weakFleesFrom(name: string, weapon: string | null, level: number): boolean {
  return weakFlees(weapon, level) && !WEAK_STILL_FOUGHT.has(name);
}

const ROMAN = ["", "I", "II", "III", "IV", "V"];

/** 17c2: the words for a bot so weakened: "weakened (Weakness I, 24 s left: the stone_sword's hit 1)". Pure. */
export function weakWords(weapon: string | null, level: number, leftMs: number | null): string {
  const left = leftMs === null ? "" : `, ${Math.ceil(leftMs / 1000)} s left`;
  return `weakened (Weakness ${ROMAN[level] ?? level}${left}: the ${weapon ?? "hand"}'s hit ${hitUnderWeakness(weapon, level)})`;
}

/**
 * 17c2: what mc.attack says at a hostile while so weakened (the model's own call: refused, or a fight under way ended, with the
 * reason, not a silent flight). `health` the mob's, when known. Pure.
 */
export function weakAttackRefusal(s: { weapon: string | null; level: number; leftMs: number | null; target: string; health?: number }): string {
  const hit = hitUnderWeakness(s.weapon, s.level);
  const health = s.health === undefined ? "" : `, the ${s.target} has ${Math.round(s.health * 10) / 10} health`;
  const until = s.leftMs === null ? "" : ` (${Math.ceil(s.leftMs / 1000)} s)`;
  return `weakened (Weakness ${ROMAN[s.level] ?? s.level}): your ${s.weapon ?? "hand"}'s hit does ${hit}${health}: no fight now; get away from it (out of its reach, out of a shooter's sight) until the weakness ends${until}`;
}

type EffectBot = { registry: unknown; entity: { effects?: unknown }; on?: unknown };
type EffectListener = (entity: unknown, effect: { id: number; duration: number; amplifier: number }) => void;

function weaknessId(bot: EffectBot): number | undefined {
  return (bot.registry as { effectsByName?: Record<string, { id: number } | undefined> }).effectsByName?.Weakness?.id;
}

const weakSeen = new WeakMap<object, { at: number; duration: number; amplifier: number }>();
const weakWatched = new WeakSet<object>();

/** When each Weakness the bot got was sent (its duration counts from then), watched from the first read on (as poison.ts's). */
function watchWeakness(bot: EffectBot): void {
  if (weakWatched.has(bot) || typeof bot.on !== "function") return;
  weakWatched.add(bot);
  const on = (bot.on as (event: string, listener: EffectListener) => unknown).bind(bot);
  on("entityEffect", (entity, effect) => {
    if (entity === bot.entity && effect.id === weaknessId(bot)) weakSeen.set(bot, { at: Date.now(), duration: effect.duration, amplifier: effect.amplifier });
  });
  on("entityEffectEnd", (entity, effect) => {
    if (entity === bot.entity && effect.id === weaknessId(bot)) weakSeen.delete(bot);
  });
}

/** 17c2: the Weakness's time left on the bot in ms (null: none, or of no known end). */
export function weaknessLeftMs(bot: EffectBot, now = Date.now()): number | null {
  const id = weaknessId(bot);
  const effects = bot.entity?.effects as Record<number, { amplifier?: number; duration?: number } | undefined> | undefined;
  const effect = id === undefined ? undefined : effects?.[id];
  if (!effect) return null;
  watchWeakness(bot);
  let n = weakSeen.get(bot);
  // Not seen arriving (the first read, before the watch): counted from now.
  if (!n || n.duration !== (effect.duration ?? -1) || n.amplifier !== (effect.amplifier ?? 0)) {
    n = { at: now, duration: effect.duration ?? -1, amplifier: effect.amplifier ?? 0 };
    weakSeen.set(bot, n);
  }
  return n.duration < 0 ? null : Math.max(0, n.duration * 50 - (now - n.at));
}

/** 17c2: weakWords for the bot now with `weapon`. */
export function weakWordsOf(bot: EffectBot, weapon: string | null): string {
  return weakWords(weapon, weaknessOf(bot), weaknessLeftMs(bot));
}

/** 17c2: how often a fight under way looks at the Weakness. */
const WEAK_LOOK_MS = 100;

/**
 * 17c2: a fight's own signal (as waterThreats.ts boundedAgainstDrowned, rearm.ts boundedBySwordBreak): aborted once the bot is
 * weakened so (weakFleesFrom `target`, the weapon read by `weapon` at each look), the reason the weak words with "no fight, away
 * from it"; `why()` names it then. The knob off or a kind still fought: the fight's own context.
 */
export function boundedByWeakness<C extends { bot: EffectBot; signal: AbortSignal }>(ctx: C, s: { target: string; weapon: () => string | null }): { ctx: C; why: () => string | null; stop: () => void } {
  if (!parchedKnobs.weakFlee || WEAK_STILL_FOUGHT.has(s.target)) return { ctx, why: () => null, stop: () => undefined };
  const { bot } = ctx;
  const inner = new AbortController();
  const onAbort = (): void => inner.abort(ctx.signal.reason);
  if (ctx.signal.aborted) inner.abort(ctx.signal.reason);
  else ctx.signal.addEventListener("abort", onAbort);
  let why: string | null = null;
  const timer = setInterval(() => {
    if (inner.signal.aborted) return;
    const weapon = s.weapon();
    if (!weakFleesFrom(s.target, weapon, weaknessOf(bot))) return;
    why = `${weakWordsOf(bot, weapon)}: no fight, away from the ${s.target}`;
    inner.abort(why);
  }, WEAK_LOOK_MS);
  return {
    ctx: { ...ctx, signal: inner.signal },
    why: () => why,
    stop: () => {
      clearInterval(timer);
      ctx.signal.removeEventListener("abort", onAbort);
    }
  };
}

// ---- 18e: the stands while weakened: the fight while the hit does damage, else the walls till the Weakness is gone -----------
//
// Round 18e (docs/phases/18e.md), the owner's word of 2026-12-03 on 17c2's question 2 (the stands 17c2 left as they were: 16o's
// stuck fight in a passage, 7l's lone fast striker, 7r's spider pair, 12r's kin and 15m's shut-in stand, 9m's fight where a
// reaction held the bot standing, 12x's lone wither skeleton, the witch with no way round; each where a flight was measured to
// fail or cannot be had): "for the other fight cases, if e.g. he cannot get away he should fight, otherwise wall himself
// in if he cannot deal any damage and wait until the weakness is gone".
// So in those stands a weakened bot whose hit still does damage fights as on the line (the stone sword's 1 under Weakness I);
// one whose hit does none (the game's attack: an attack damage of 0 neither hurts nor pushes: a wooden or golden sword
// under Weakness I) is walled in where 8v's walls close all round with no cell held (a mob in a wall's cell cannot be struck out
// of it with a hit of none), and held in them until the Weakness is gone (waitOutWeakness); where they cannot close, the stand
// as before. The stands' own gear: 7l's, 7r's and 12x's an iron sword or better (2 or more under Weakness I), 12r's and 15m's
// and the witch fight's a stone or copper one or better (1 or more): under a survival Weakness (I: a parched's arrow, a witch's
// splash) only 16o's and 9m's stands (any weapon) meet a hit of none; 16o's has no walls by its own reading (the mob in the
// bot's own column).

/** 18e: under the Weakness a hit this small or less does no damage at all (the owner's "no damage"). */
export const WEAK_NO_HARM_MAX = 0;

/** 18e: weakened (`level`) so that `weapon`'s hit does no damage (WEAK_NO_HARM_MAX), a weapon carried (knob weakStand). Pure. */
export function weakNoHarm(weapon: string | null, level: number): boolean {
  return parchedKnobs.weakStand && level > 0 && weapon !== null && hitUnderWeakness(weapon, level) <= WEAK_NO_HARM_MAX;
}

/** 18e: a stand against `name` walled instead (weakNoHarm), not with WEAK_STILL_FOUGHT's kinds (no wall keeps them off). Pure. */
export function weakStandWalls(name: string, weapon: string | null, level: number): boolean {
  return weakNoHarm(weapon, level) && !WEAK_STILL_FOUGHT.has(name);
}

/** 18e: the hold in the walls ends with the Weakness, at most this long (a witch's splash of Weakness lasts up to 67 s). */
export const WEAK_HOLD_MAX_MS = 90_000;
/** 18e: and this long after the Weakness's end read at its start (the effect's end packet comes with the server's tick). */
const WEAK_HOLD_SLACK_MS = 1500;

/**
 * 18e: held where the bot stands while the Weakness lasts (`walled` true: its walls still round it), at most WEAK_HOLD_MAX_MS.
 * What it came to, for the model.
 */
export async function waitOutWeakness(ctx: ActionContext, walled: () => boolean): Promise<string> {
  const { bot } = ctx;
  const t0 = Date.now();
  const left = weaknessLeftMs(bot);
  const until = t0 + Math.min(WEAK_HOLD_MAX_MS, left === null ? WEAK_HOLD_MAX_MS : left + WEAK_HOLD_SLACK_MS);
  const secs = (): number => Math.round((Date.now() - t0) / 1000);
  while (weaknessOf(bot) > 0) {
    if (!walled()) return `out of the walls after ${secs()} s (a wall gone), still weakened: the reflexes have it`;
    if (Date.now() >= until) return `held in the walls ${secs()} s, the Weakness not gone (the hold's limit): the reflexes have it`;
    await sleep(ctx, 250);
  }
  return `held in the walls ${secs()} s until the Weakness was gone: the full hit again (out of the walls by digging one)`;
}

/** 17c: the name a list keyed by the skeleton's kind reads for `name` (a reach): the parched as a skeleton while the knob is on. */
export function asSkeleton(name: string): string {
  return name === PARCHED && parchedKnobs.shooter ? "skeleton" : name;
}
