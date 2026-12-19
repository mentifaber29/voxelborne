import type { Vec3Like } from "../core/worldState";
import { reasonKey } from "./reactionLoop";

/**
 * Round rloop1 (docs/phases/rloop1.md): the net under a reaction of the body that begins again and again and gets nowhere.
 *
 * The cases, two runs of the cloud's batch tobycm5 on 2026-12-14, each mended narrowly the same day (head2, hog1):
 *  - run 10: held on a boat's top with the head in a grass block, `free_head` began 556 times in 74 minutes, each ended at its
 *    8 s and the next began milliseconds later; no hurt after the first, the bot never moved;
 *  - run 55: on a pillar's top with a hoglin across a gap that could not reach it, `defend` began 27 times in 5.4 minutes, no hit
 *    either way, health 20 throughout.
 * Each start cut the model's program (they had the body for 50 to 135 ms), so the model could not get away and gave up. The nets
 * that existed looked elsewhere: reactionLoop.ts (stuck1) holds chores only, never a fight, a flight or a rescue, and only
 * writes in an eval run; the model's check (src/brain/stuck.ts) counts no interrupted call. The owner's word for this round: a
 * net for reactions that are stuck, the loop broken when exactly the same repeats too often, and nothing wanted caught by it.
 *
 * What counts, read off the 322 whole runs at hand (runs/cloud, 14 of them to the dragon's death; `reactionLockReplay.ts` runs
 * this file over a trace). Four things together, and all of them have to hold from the first start of a chain to its latest:
 *  1. **the same reaction for the same reason** (its words with the numbers out, reactionLoop.ts reasonKey) at the same mob,
 *     where it names one;
 *  2. **back to back**: every reaction of the body since the chain began started within `againMs` of the end of the one before,
 *     so no program of the model's had the body for longer than that. This is what tells a lock from a repeat: surfacing for air
 *     21 times in 7 minutes of work under water left the programs 56 % of the time, a fight with magma cubes half of it; the two
 *     cases left them 0.3 and 0.5 %;
 *  3. **nothing changed**: the bot within `near` blocks of where the chain began, in the same dimension, its health and all it
 *     carries the same, no hurt taken, no blow taken on the shield, no blow dealt, and the mob it is about within `near` of
 *     where it stood. A fight that lands a hit, a flight that gets somewhere, a meal, a shot (an arrow less), a dig that drops
 *     its block, a mob that comes nearer: each is a change and the chain begins anew;
 *  4. **for long**: `starts` starts and `spanMs` from the first to the latest. The longest such chain in the 14 runs that killed
 *     the dragon is 36 s (`show_to_dragon`, 20 starts while the dragon flies in); the rule asks for two and a half times that.
 *
 * What it does with one found (`lockKnobs.mode` on): the reaction **waits**. It does not begin again for that reason at that
 * mob for `holdMs`, or until the bot is `leave` blocks from where it circled, or until the danger acts, whichever comes first;
 * the reflexes' tick ends where it would have begun it, so nothing of the body's own that comes after it in the tick begins in
 * its place under an assumption that does not hold (a chore with the mob still at hand), and the model's programs have the body
 * uncut. The body says so once as the event "loop_hold". The run under way is never cut for it.
 *
 * Never held while its danger acts (the owner's limit). A hold ends at once, and the reaction begins as ever at the same tick,
 * when the bot is hurt (any hurt of the server's), takes a blow on its shield, has less health than when the hold began, is in
 * lava, burns or runs out of air, or when the mob it is about has moved `targetMoved` from where it stood (it comes, or it
 * found a way). And no chain can form while any of that happens: each is a change. So what is held is a reaction that for
 * `spanMs` protected the bot from nothing that touched it, and it is held only for as long as that stays so.
 * One thing more ends a hold, because the tick ends at a held reaction and what comes after it in the tick (a flight from a
 * group, the shield toward another mob) would wait with it: another hostile mob the bot knows that is within `mobsWithin`
 * blocks and was not when the hold began, or has come `targetMoved` nearer since.
 *
 * RLOOP1=off: nothing is looked at. RLOOP1=watch: a finding goes into the trace ("reaction_lock") and nothing waits.
 */
export const LOCK_RULES = {
  /** A reaction that began this often ... */
  starts: 5,
  /** ... over at least this long from the first start to the latest ... */
  spanMs: 90_000,
  /** ... each reaction of the body since then within this long of the end of the one before (no program had the body longer) ... */
  againMs: 2000,
  /** ... with the bot, and the mob it is about, within this many blocks of where they were: it circles. */
  near: 2,
  /** It waits this long ... */
  holdMs: 5 * 60_000,
  /** ... or until the bot is this far from where it circled ... */
  leave: 3,
  /** ... or until the mob it is about is this far from where it stood. */
  targetMoved: 1.5,
  /** ... or until another hostile mob the bot knows is within this many blocks that was not, or is `targetMoved` nearer. */
  mobsWithin: 8
};

export type LockMode = "on" | "watch" | "off";

function modeOf(raw: string | undefined): LockMode {
  const value = (raw ?? "on").trim().toLowerCase();
  return value === "off" || value === "watch" ? value : "on";
}

/** rloop1's switch (RLOOP1=off|watch; on unless set): the same for an eval run, `npm run agent` and a server test. */
export const lockKnobs: { mode: LockMode } = { mode: modeOf(process.env.RLOOP1) };

/** What the body knows of itself when a reaction begins (reactionLockSigns.ts reads it from the bot; the replay from a trace). */
export interface LockSigns {
  at: number;
  position: Vec3Like;
  dimension: string;
  health: number;
  /** All it carries as one text, the same for the same items. */
  inventory: string;
  /** Counts that only go up: hurts taken, blows taken on the shield, blows dealt. */
  hurts: number;
  blocked: number;
  dealt: number;
  /** The mob the reaction is about, where it names one; its place null when the bot does not have it (any more). */
  target?: { id: number; position: Vec3Like | null } | null;
}

/** A hostile mob the bot knows, and how far it is. */
export interface LockMob {
  id: number;
  distance: number;
}

/** What the body knows when a held reaction is asked to begin. */
export interface LockNow {
  at: number;
  position: Vec3Like;
  dimension: string;
  health: number;
  hurts: number;
  blocked: number;
  /** A danger that acts on the bot now, in words (in lava, burning, out of air), or null. */
  danger: string | null;
  /** Where the mob the reaction is about is now; null when it is not there. */
  target?: Vec3Like | null;
  /** The hostile mobs the bot knows within LOCK_RULES.mobsWithin. */
  mobs?: ReadonlyArray<LockMob>;
}

export interface LockFinding {
  name: string;
  /** The reason as the reaction last gave it. */
  why: string;
  starts: number;
  seconds: number;
  at: Vec3Like;
  /** The key of what waits (the reaction, its reason, its mob). */
  key: string;
}

/** What `held` says of a reaction asked to begin. */
export type LockAnswer = { state: "free" } | { state: "held"; words: string } | { state: "lifted"; why: string };

interface Chain {
  first: LockSigns;
  starts: number;
}

interface Hold {
  until: number;
  position: Vec3Like;
  dimension: string;
  health: number;
  hurts: number;
  blocked: number;
  target: Vec3Like | null;
  targetId: number | null;
  /** The hostile mobs known near when the hold began: id to distance. */
  mobs: Map<number, number>;
  words: string;
}

function apart(a: Vec3Like, b: Vec3Like): number {
  return Math.max(Math.abs(a.x - b.x), Math.abs(a.y - b.y), Math.abs(a.z - b.z));
}

function place(p: Vec3Like): string {
  return `(${Math.round(p.x)}, ${Math.round(p.y)}, ${Math.round(p.z)})`;
}

/** The key of "the same reaction": its name, its reason with the numbers out, the mob it is about. */
export function lockKey(name: string, why: string, target?: number | null): string {
  return `${name}|${reasonKey(why)}|${target ?? ""}`;
}

/** Whether nothing changed from `first` to `now` (rule 3 above). Pure. */
export function nothingChanged(first: LockSigns, now: LockSigns, rules: typeof LOCK_RULES = LOCK_RULES): boolean {
  if (first.dimension !== now.dimension || apart(first.position, now.position) > rules.near) return false;
  if (Math.abs(first.health - now.health) > 0.05 || first.inventory !== now.inventory) return false;
  if (first.hurts !== now.hurts || first.blocked !== now.blocked || first.dealt !== now.dealt) return false;
  const a = first.target ?? null;
  const b = now.target ?? null;
  if (a === null || b === null) return a === b;
  if (a.id !== b.id) return false;
  if (a.position === null || b.position === null) return a.position === b.position;
  return apart(a.position, b.position) <= rules.near;
}

/** What the body says once when it holds a reaction: an event's detail, read by the model. */
export function lockWords(found: LockFinding, rules: typeof LOCK_RULES = LOCK_RULES): string {
  return `${found.name} began ${found.starts} times in ${Math.round(found.seconds)} s at ${place(found.at)}, each right after the last, for the same reason (${found.why.slice(0, 140)}) and nothing changed: the bot in the same place, no hit taken or dealt, health and inventory the same. It circles, so it waits now: for ${Math.round(rules.holdMs / 60_000)} min, or until the bot is ${rules.leave} blocks from here, or until something hurts the bot, what it is about moves or another mob comes near. Your programs are not cut for it meanwhile. What it was after is still so: deal with it in a program or get away from here another way`;
}

/** The watch of one bot's reactions. Pure: it is told each start and each end and asked before the next start. */
export class ReactionLocks {
  private chains = new Map<string, Chain>();
  private readonly holds = new Map<string, Hold>();
  /** When a reaction of the body last ended; null before the first. */
  private lastEnd: number | null = null;
  /** Reactions under way (a reaction that preempts another begins before that one's end is told). */
  private running = 0;

  constructor(private readonly rules: typeof LOCK_RULES = LOCK_RULES) {}

  /**
   * A reaction began. A finding when this start makes its chain `starts` long over `spanMs`; the count begins anew then.
   * Nothing waits for a finding alone: `hold` it (RLOOP1=watch only looks).
   */
  started(name: string, why: string, signs: LockSigns): LockFinding | null {
    const { starts, spanMs, againMs } = this.rules;
    // Rule 2: the body free for longer than `againMs` since the last reaction's end: every chain is over.
    if (this.running === 0 && (this.lastEnd === null || signs.at - this.lastEnd > againMs)) this.chains.clear();
    this.running += 1;
    const key = lockKey(name, why, signs.target?.id);
    const chain = this.chains.get(key);
    if (!chain || !nothingChanged(chain.first, signs, this.rules)) {
      this.chains.set(key, { first: copy(signs), starts: 1 });
      return null;
    }
    chain.starts += 1;
    if (chain.starts < starts || signs.at - chain.first.at < spanMs) return null;
    const found: LockFinding = { name, why, starts: chain.starts, seconds: (signs.at - chain.first.at) / 1000, at: { ...signs.position }, key };
    this.chains.set(key, { first: copy(signs), starts: 1 });
    return found;
  }

  /** A reaction ended (any of the body's). */
  ended(at: number): void {
    this.running = Math.max(0, this.running - 1);
    this.lastEnd = at;
  }

  /**
   * The reaction found circling waits from now on, at the place and with the bot as `signs` has them; `mobs`: the hostile
   * mobs the bot knows near now.
   */
  hold(found: LockFinding, signs: LockSigns, mobs: ReadonlyArray<LockMob> = []): void {
    this.holds.set(found.key, {
      until: signs.at + this.rules.holdMs,
      position: { ...signs.position },
      dimension: signs.dimension,
      health: signs.health,
      hurts: signs.hurts,
      blocked: signs.blocked,
      target: signs.target?.position ? { ...signs.target.position } : null,
      targetId: signs.target?.id ?? null,
      mobs: new Map(mobs.map((m) => [m.id, m.distance])),
      words: `${found.name} waits: it began ${found.starts} times in ${Math.round(found.seconds)} s at ${place(found.at)} for the same reason with nothing changed`
    });
  }

  /** Whether any reaction waits (the reflexes read the bot only then). */
  get holding(): boolean {
    return this.holds.size > 0;
  }

  /**
   * Whether the reaction waits now. Its hold is over ("lifted", said once) when its time is, the bot has left the place, the
   * danger acts (a hurt, a blow on the shield, less health, `now.danger`), its mob has moved or is gone, or another mob came.
   */
  held(name: string, why: string, target: number | null | undefined, now: LockNow): LockAnswer {
    const key = lockKey(name, why, target);
    // A hold nobody asked for any more (its reason gone) is dropped when its time is over.
    for (const [other, h] of this.holds) if (other !== key && now.at >= h.until) this.holds.delete(other);
    const hold = this.holds.get(key);
    if (!hold) return { state: "free" };
    const lifted = this.liftedWhy(hold, now);
    if (lifted === null) return { state: "held", words: hold.words };
    this.holds.delete(key);
    // What made it wait is over: its count begins anew.
    this.chains.delete(key);
    return { state: "lifted", why: lifted };
  }

  private liftedWhy(hold: Hold, now: LockNow): string | null {
    const { leave, targetMoved, mobsWithin } = this.rules;
    if (now.at >= hold.until) return "its time is over";
    if (now.dimension !== hold.dimension || apart(hold.position, now.position) > leave) return "the bot left the place";
    if (now.hurts > hold.hurts) return "the bot was hurt";
    if (now.blocked > hold.blocked) return "a blow came on the shield";
    if (now.health < hold.health - 0.05) return "the health went down";
    if (now.danger) return now.danger;
    if (hold.target) {
      if (!now.target) return "what it is about is gone";
      if (apart(hold.target, now.target) > targetMoved) return "what it is about moved";
    } else if (hold.targetId !== null && now.target) return "what it is about is back";
    for (const mob of now.mobs ?? []) {
      if (mob.id === hold.targetId || mob.distance > mobsWithin) continue;
      const was = hold.mobs.get(mob.id);
      if (was === undefined) return "another mob came near";
      if (mob.distance < was - targetMoved) return "another mob came nearer";
    }
    return null;
  }

  /** Everything forgotten (a death: the body begins anew). */
  reset(): void {
    this.chains.clear();
    this.holds.clear();
    this.lastEnd = null;
    this.running = 0;
  }
}

function copy(signs: LockSigns): LockSigns {
  return { ...signs, position: { ...signs.position }, target: signs.target ? { id: signs.target.id, position: signs.target.position ? { ...signs.target.position } : null } : null };
}
