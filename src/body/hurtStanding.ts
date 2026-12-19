// Round 9m, the death of z9g-s6 (2026-11-24, 125.35 min, server 6, the line e181d7a, "slain by Zombie" at (10242, 63,
// 6097)): full iron, a shield in the off hand, an iron sword, 18 meals, at night at the surface. The low-health flight
// ("health 11/20 with zombie 0.8 blocks away") ran 21 blocks north and ended there, no hostile within 14; its rest
// (reflexes.ts recover) went to eat and waited for the hand, which a program's digDown had held since 88.37 min (its dig
// made a pickaxe inside the hand's hold, and the pickaxe's craft waited for the same hand: never let go). A zombie came
// 6 s later and hit the standing bot 10 times in 14 s, 10.2 to 0.1, the shield down; the rest's loop, which ends at a
// hostile within 5, never came round, and no other reflex cut a flight. The death's await is fixed where it is (the
// hand's wait honours the meal's abort and the rest's meal has a time, context.ts and reflexes.ts eatWithin); this is the
// watch for any other: any reaction that holds the bot standing while a mob strikes it is cut, its await left behind.
//
// The rule (pure, hurtStanding): a reaction that has run STAND_WINDOW_MS, in the last STAND_WINDOW_MS the bot moved
// less than STAND_MOVE from where it is, hit STAND_HITS times or more by a mob, and no deliberate stand in that window:
// a fight's reaction, the walls, a hole, a pillar or the fight at hand of a flight (standingOnPurpose), a raised shield
// or a meal under way (the hand in use), walls round the bot. A reaction begun within STAND_CHAIN_MS of a watched one that
// ended uncut carries on its window (flights that end at once again and again stand as one). Then the reaction is cut at
// once (no grace for its await)
// and the next reflex decides: with a weapon and a mob that strikes at hand, the fight where it stands by the shield rule
// (8y's stuckFight.ts fightWhereStuck); else whatever the tick finds.
//
// Round 9u, the owner's word (2026-11-24): after such a cut, in danger the flight first, then the situation read as ever
// (from a group it keeps away, a single mob it may fight). "In danger" is the tick's own reading, nothing new: the 5r
// group's flight (readDanger, with 7z's crowd and 8p's full kit), or the low-health flight (fleeAt with a mob within 8).
// Then no fight at the cut: the tick goes on to its own answer (the group's flight, the low-health flight and its kin),
// and the reaction it starts is the flight after the cut. That flight is bounded so that cut, flee, cut does not go round:
// cut again itself (or a reaction carried on from it, STAND_CHAIN_MS), or ended where it began with a mob at hand
// (reflexes.ts, 7h's FLIGHT_GAIN), its cut is answered with the fight where it stands (afterCut, below).
import type { Bot } from "mineflayer";
import { movedWithin, type Sample } from "./flightStall";
import { ownPushes, type OwnPush } from "./motionFix";

/** 9m: the window the bot is watched in: this long standing while hit. */
export const STAND_WINDOW_MS = 2000;
/** 9m: moved less than this in the window (from where it is now) stands. */
export const STAND_MOVE = 0.5;
/** 9m: this many blows of a mob in the window (its own: not its arrow, fireball or potion; reflexes.ts onDamageEvent). */
export const STAND_HITS = 2;
/** 9m: the positions are noted this often while a reaction runs. */
export const STAND_SAMPLE_MS = 100;
/**
 * 9m: a reaction that begins this soon after one the watch saw end (neither deliberate nor cut) carries on its window:
 * flights that end at once again and again (the server test's "fence": the line's flight in a pen began every second,
 * ended 0.2 s later, "4 legs unreachable", 11 hits standing, dead in 3 of 3) stand as one.
 */
export const STAND_CHAIN_MS = 1500;

/**
 * 9m: reactions whose standing is their job: the fights (with or without the shield), the guard, the walls (break_off),
 * the holes (dig_in, go_below), the climb's pillar, the creeper's shield, the bed, the meal for a fire, and those that
 * save a life from something worse than a blow (lava, fire, air, magma, the dragon's).
 */
export const DELIBERATE_REACTIONS: ReadonlySet<string> = new Set([
  "defend",
  "answer_hit",
  "fight_close",
  "shoot_back",
  "fight_cubes",
  "endermen",
  // endbow2 (spiders.ts): the spider watcher's fight, as the endermen's.
  "spiders",
  "fight_witch",
  "fight_shooters",
  "guard",
  // span1 (ghastBridge.ts): the ghast faced on a bridge one block wide, its fireballs hit back; no walk off the bridge.
  "face_ghast",
  "break_spawner",
  "break_off",
  "dig_in",
  "go_below",
  "nook",
  "climb_away",
  // 21b (healFirst.ts): the pillar out of reach instead of the melee.
  "pillar_up",
  "creeper_blast",
  "sleep",
  "eat_burning",
  "surface",
  "escape_lava",
  "out_of_fire",
  "off_magma",
  "out_of_breath",
  "out_of_dragon_reach",
  "free_head",
  "dodge_fireball",
  "out_of_portal",
  "put_out_fire",
  // 11r: the hole against the dragon's charge (dragonCharge.ts): its blows on the bot standing in it are what it is for; and
  // the way off a tower or pillar at low health, which waits out the pass under way.
  "charge_hole",
  "leave_height",
  // 16n (hurtingBlock.ts): the way out of a hurting block stands while it breaks powder snow, a bush or a rose round the body.
  "off_hurting_block",
  // 20e (webCut.ts): the cut out of a cobweb stands while it cuts the webs round the body.
  "cut_web",
  // 20e2 (webCut.ts): the way out of a cobweb with no sword or shears: a walk at a web's pace, the hand where it gets nowhere.
  "leave_web"
]);

export interface StandRead {
  now: number;
  /** When the reaction began. */
  since: number;
  /** The bot's positions while it ran (the last STAND_WINDOW_MS at least). */
  samples: ReadonlyArray<Sample>;
  /** When a mob hit the bot while it ran. */
  hits: ReadonlyArray<number>;
  /** The last time a deliberate stand was seen (0: never in this reaction). */
  deliberateAt: number;
  /**
   * 9u: the flight after a cut (reflexes.ts): where it began and how near to it is no way away yet (7h's FLIGHT_GAIN). Under
   * that, the bot stands there however it moves about (9u's server test, "group" in the first round: the way out through
   * the water stood at the water's edge, 0.4 to 0.7 in each 2 s, three blows).
   */
  from?: { x: number; y: number; z: number; within: number };
  /** 10n: the blows' pushes on the bot (motionFix.ts ownPushes), taken out of its way (ownWay). */
  pushes?: ReadonlyArray<OwnPush>;
}

/**
 * 10n: a blow throws the bot (its velocity packet read as sent since 10n, as a player's client takes it): a zombie's blow,
 * 0.4 a tick across, carried it 1.99 blocks in about 16 ticks (motion10n.itest.ts, server 2). Without taking that out, a
 * bot hit twice in STAND_WINDOW_MS moves more than STAND_MOVE however it stands (cutFlee9u on the fix: no cut in 3 of 4).
 */
export const KNOCK_SPAN = 5;
/** 10n: a push's moves come within this long after its packet. */
export const KNOCK_MS = 800;

/**
 * 10n (pure): the positions with each push taken out: within KNOCK_MS after it, the moves along its way, up to KNOCK_SPAN
 * times its speed across (never more than the bot moved that way: against a wall nothing is taken; a flight's own way
 * beyond the push stays), and every move up or down (the blow's hop: 0.36 up, a block high and down again within 0.6 s,
 * which held the cut off until the bot had landed; cutFlee9u's pairlow, the low-health flight began first).
 */
export function ownWay(samples: ReadonlyArray<Sample>, pushes: ReadonlyArray<OwnPush>): Sample[] {
  const left = pushes.map((p) => {
    const speed = Math.hypot(p.x, p.z);
    return { t: p.t, ux: speed > 0 ? p.x / speed : 0, uz: speed > 0 ? p.z / speed : 0, left: KNOCK_SPAN * speed };
  });
  const out: Sample[] = [];
  let dx = 0;
  let dy = 0;
  let dz = 0;
  for (let i = 0; i < samples.length; i++) {
    const s = samples[i];
    const p = samples[i - 1];
    if (p) {
      let mx = s.x - p.x;
      let mz = s.z - p.z;
      if (left.some((b) => s.t > b.t && p.t < b.t + KNOCK_MS)) dy += s.y - p.y;
      for (const b of left) {
        if (b.left <= 0 || s.t <= b.t || p.t >= b.t + KNOCK_MS) continue;
        const along = mx * b.ux + mz * b.uz;
        if (along <= 0) continue;
        const take = Math.min(along, b.left);
        b.left -= take;
        mx -= take * b.ux;
        mz -= take * b.uz;
        dx += take * b.ux;
        dz += take * b.uz;
      }
    }
    out.push({ t: s.t, x: s.x - dx, y: s.y - dy, z: s.z - dz });
  }
  return out;
}

/** 9m (pure): the words of the cut when the reaction holds the bot standing while a mob strikes it; null otherwise. */
export function hurtStanding(r: StandRead): string | null {
  if (r.now - r.since < STAND_WINDOW_MS) return null;
  if (r.deliberateAt > 0 && r.now - r.deliberateAt < STAND_WINDOW_MS) return null;
  const hits = r.hits.filter((t) => t >= r.since && r.now - t <= STAND_WINDOW_MS).length;
  if (hits < STAND_HITS) return null;
  // 10n: the bot's own way, the blows' pushes taken out.
  const window = ownWay(
    r.samples.filter((s) => s.t >= r.since && r.now - s.t <= STAND_WINDOW_MS),
    r.pushes ?? []
  );
  if (window.length === 0) return null;
  const moved = movedWithin(window, r.now, STAND_WINDOW_MS);
  if (moved < STAND_MOVE) return `stood ${moved.toFixed(1)} in ${STAND_WINDOW_MS / 1000} s, hit ${hits} times by a mob`;
  const last = window[window.length - 1];
  const away = r.from ? Math.hypot(last.x - r.from.x, last.y - r.from.y, last.z - r.from.z) : Infinity;
  if (!r.from || away >= r.from.within) return null;
  return `${away.toFixed(1)} from where the flight began after ${((r.now - r.since) / 1000).toFixed(1)} s, hit ${hits} times by a mob in ${STAND_WINDOW_MS / 1000} s`;
}

/**
 * 9u (pure): the answer to a cut, with a weapon carried and a mob that strikes at hand (reflexes.ts, the tick). `group`:
 * the tick's group flight would run now (5r's readDanger flees, the flight not held off); `low`: the tick's low-health
 * flight would (fleeAt, a mob within 8); `ofCutFlight`: the cut is of the flight after an earlier cut (or of a reaction
 * carried on from it), or that flight ended where it began with a mob at hand; `webbed`: the bot's box in a cobweb (8y's
 * measure: 0.1 a second, cobweb.ts bodyInWeb), where a flight is the same stuck flight again. "flight": no fight here,
 * the tick's own flight next; "fight": the fight where it stands (stuckFight.ts), as 9m's.
 */
export function afterCut(r: { group: boolean; low: boolean; ofCutFlight: boolean; webbed?: boolean }): "flight" | "fight" {
  return (r.group || r.low) && !r.ofCutFlight && !r.webbed ? "flight" : "fight";
}

// ---- 10m2: a shooter the bot knows of, in the group read at the cut ------------------------------------------------
// Round 10m2 (docs/phases/10m2.md), the owner's word on bows1's question 5 (2026-12-05): 9u's group flight holds there, a fight
// where it stands is not wanted. bows1's armed drill (cutFlee9u "group", once in 7): fight_close at the cut with three zombies
// at 0.5 to 1.6 and the skeleton's arrow 0.5 s before, the group read a crowd again 0.8 s later. 10m2's "grouparrow" (the
// skeleton led in first, on the line 2 of 6): the skeleton 7 off in the bot's view (mobKnown.ts "seen": its body in the view
// with an open line), the lines from its feet + 1 and from its eyes to the bot's eyes blocked by the forest site's blocks, no arrow.
// The group read counts a walking shooter only while that one line is clear (reflexes.ts readDanger's `seen`); without it
// the full kit's fight (8p: up to 5 zombies) took the three zombies where the bot stood. With `known` on, at the cut a
// shooter within the read's reach counts too where the reflexes know it by sight or by its arrow (mobKnown.ts howKnown "seen"
// or "hit", HIT_KNOWN_MS): the shooter a player at the cut sees, or was shot by; and so does the tick's own group read in the
// tick that answered the cut with the group's flight (reflexes.ts cutFlightNext.group: with the cut's read alone the defend's
// fight followed in 3 of 8, that read leaving the skeleton out). The tick's other reads, and every other tick's, as before.
export const cutShooterKnobs = { known: process.env.CUT10M2_SHOOTER !== "off" };
/** 10m2: how a shooter is known (mobKnown.ts KnownHow) that makes it count in the group read at a cut. */
export const CUT_SHOOTER_KNOWN: ReadonlySet<string> = new Set(["seen", "hit"]);

/** 10m2 (pure): a shooter in the group read at the cut: in the read's line of sight, or known by sight or by its arrow (the knob on). */
export function shooterCountsAtCut(inSight: boolean, how: string | null, on = cutShooterKnobs.known): boolean {
  return inSight || (on && how !== null && CUT_SHOOTER_KNOWN.has(how));
}

// ---- 10m3: the crowd at the cut counted a block wider ---------------------------------------------------------------
// Round 10m3 (docs/phases/10m3.md), the owner's word on 10m2's question 3 (his 170, 2026-12-05: "yes, small"): the cut's
// group read counts the crowd a little wider, by the knockback's block. 10m2's first fix met it in 2 of 16 reps of cutFlee9u
// ("group" rep 1: zombies 1.3, 2.6 and 3.5 off, a skeleton 5.8 off in sight; "grouparrow" rep 2: 0.8, 2.2 and 3.3, the skeleton
// 6.5): the blows before the cut had carried the bot about a block, the third zombie stood beyond 7z's at hand (plainCrowd.ts
// CROWD_AT_HAND 3), two at hand with a shooter are no crowd in armour (7z: three), so the line's fight where it stands
// (fight_close) came next, and 2 s later the group read's crowd cut it for the group's flight. With `wide` on, the group read
// at a cut, and in the tick that answered it with the group's flight (as 10m2's shooter), counts the crowd's kinds within
// CROWD_AT_HAND + CUT_CROWD_KNOCK (4): the one a blow's knockback has just put beyond 3 is of the crowd that holds the bot.
// Every other read of the group (every other tick's, every other reaction's) as before.
export const cutCrowdKnobs = { wide: process.env.CUT10M3_WIDE !== "off" };
/** 10m3: the knockback's block: a zombie's blow carries the bot about this far (10m2: the third zombie at 3.3 and 3.5 after it). */
export const CUT_CROWD_KNOCK = 1;

/** 10m3 (pure): the reach of the crowd at hand in the group read at a cut: `atHand` (plainCrowd.ts CROWD_AT_HAND) and the knockback's block, with the knob on. */
export function cutCrowdAt(atHand: number, on = cutCrowdKnobs.wide): number {
  return on ? atHand + CUT_CROWD_KNOCK : atHand;
}

// ---- deliberate stands inside a reaction that may be cut -------------------------------------------------------

const purposes = new WeakMap<Bot, string[]>();

/**
 * 9m: `work` as a deliberate stand (the walls, a pillar, the fight at hand inside a flight): the watch cuts no reaction
 * while it runs, nor for STAND_WINDOW_MS after it.
 */
export async function standingOnPurpose<T>(bot: Bot, why: string, work: () => Promise<T>): Promise<T> {
  const list = purposes.get(bot) ?? [];
  purposes.set(bot, list);
  list.push(why);
  try {
    return await work();
  } finally {
    const i = list.lastIndexOf(why);
    if (i >= 0) list.splice(i, 1);
    lastPurpose.set(bot, Date.now());
  }
}

const lastPurpose = new WeakMap<Bot, number>();

/** 9m: the deliberate stand under way inside a reaction (standingOnPurpose), or null. */
export function standPurpose(bot: Bot): string | null {
  const list = purposes.get(bot);
  return list && list.length > 0 ? list[list.length - 1] : null;
}

/** 9m: when the last deliberate stand of standingOnPurpose ended (0: none yet). */
export function purposeEndedAt(bot: Bot): number {
  return lastPurpose.get(bot) ?? 0;
}

// ---- the watch ---------------------------------------------------------------------------------------------------

/** 9m: what a watch hands on to the next reaction's (STAND_CHAIN_MS): its window's start, positions, hits and stands. */
export interface StandCarry {
  since: number;
  samples: Sample[];
  hits: number[];
  deliberateAt: number;
}

/**
 * 9m: one reaction's watch: its positions every STAND_SAMPLE_MS, the mobs' hits (`hit()`, from the reflexes' damage
 * events), the deliberate stands (`deliberate()` read at each sample). `cut` resolves with the words once hurtStanding
 * holds; `onCut` hears them first (the reflexes abort the reaction there), with the window's start (9u: `since`, the same
 * for the reactions of one chain).
 */
export class StandWatch {
  readonly since: number;
  readonly cut: Promise<string>;
  private samples: Sample[] = [];
  private hits: number[] = [];
  private deliberateAt = 0;
  private timer: NodeJS.Timeout | null = null;
  private resolve!: (why: string) => void;
  private fired: string | null = null;

  constructor(
    private readonly bot: Bot,
    private readonly name: string,
    private readonly deliberate: () => string | null,
    private readonly onCut: (why: string, since: number) => void,
    carry: StandCarry | null = null,
    /** 9u: the flight after a cut: where it began, and how near to it is no way away (hurtStanding's `from`). */
    private readonly from: { x: number; y: number; z: number; within: number } | null = null
  ) {
    this.cut = new Promise<string>((resolve) => {
      this.resolve = resolve;
    });
    this.since = carry?.since ?? Date.now();
    if (carry) {
      this.samples = [...carry.samples];
      this.hits = [...carry.hits];
      this.deliberateAt = carry.deliberateAt;
    }
  }

  /** What the next reaction's watch carries on (STAND_CHAIN_MS). */
  carry(): StandCarry {
    return { since: this.since, samples: [...this.samples], hits: [...this.hits], deliberateAt: this.deliberateAt };
  }

  /** Starts the watch; a reaction of DELIBERATE_REACTIONS is never watched. */
  start(): this {
    if (this.timer || DELIBERATE_REACTIONS.has(this.name)) return this;
    this.sample();
    this.timer = setInterval(() => this.sample(), STAND_SAMPLE_MS);
    return this;
  }

  stop(): void {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
  }

  /** A mob hit the bot now. */
  hit(t = Date.now()): void {
    if (!this.timer) return;
    this.hits.push(t);
    this.sample();
  }

  /** The words it was cut with, or null. */
  get firedWith(): string | null {
    return this.fired;
  }

  private sample(): void {
    const p = this.bot.entity?.position;
    if (!p || this.fired) return;
    const now = Date.now();
    this.samples.push({ t: now, x: p.x, y: p.y, z: p.z });
    while (this.samples.length > 0 && now - this.samples[0].t > STAND_WINDOW_MS + 1000) this.samples.shift();
    while (this.hits.length > 0 && now - this.hits[0] > STAND_WINDOW_MS + 1000) this.hits.shift();
    if (this.deliberate() !== null) this.deliberateAt = now;
    this.deliberateAt = Math.max(this.deliberateAt, purposeEndedAt(this.bot) > this.since ? purposeEndedAt(this.bot) : 0);
    const why = hurtStanding({ now, since: this.since, samples: this.samples, hits: this.hits, deliberateAt: this.deliberateAt, pushes: ownPushes(this.bot, now - STAND_WINDOW_MS - KNOCK_MS), ...(this.from ? { from: this.from } : {}) });
    if (!why) return;
    this.fired = why;
    this.stop();
    (this.bot as unknown as { emit(event: string, data: unknown): void }).emit("hurt_standing", { name: this.name, why });
    this.onCut(why, this.since);
    this.resolve(why);
  }
}
