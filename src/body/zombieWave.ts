// Round 10m, the owner's word (2026-11-25, asked whether zombies coming one after another out of the same cave
// mouth at a bot without armour count as a group): "Yes, as a group". Out of full gear, zombies that come one after
// another from the same place, the next coming while the bot fights the one before, are a group: the flight (flee
// first), not the fight one by one; with it the flight goes back up the bot's own stair or tunnel, not into the open
// cave. 7z's rule (plainCrowd.ts: three at hand a crowd bare, one zombie or two fought) and 8p's (the full kit fights up
// to five) stay for what is not a wave and for the geared bot.
//
// z10b-s2 (the line ec38750, 12.5 min, "slain by Zombie"): at night, below ground at y 16, no armour, no shield, a stone
// sword; its stair had broken into a cave, and three zombies came out of it one after another: A at hand from 12.07
// (the defend at it), B striking from 12.18 while A was fought (A killed at 12.24), C striking from 12.30 while B was
// fought (B killed at 12.32), then C fought from 13.7 to 6.3. Each fight was the defend reflex's alone (two at hand at
// most: no crowd by 7z), 20 to 6.3 over three; the low-health flight at 6.3 went into the open cave and died there.
// By this rule the flight comes when B (or C) comes while the one before is fought: at 16 to 20 health, not at 6.3.
//
// The read (pure: WaveBook, waveOf): each zombie (husk, zombie villager; not a baby, which outruns a flight: loneFast.ts)
// is noted once it is near (WAVE_NEAR, in sight or at hand): where it was then (`from`), when (`firstNear`), when it was
// last near, and when it first came at hand (WAVE_AT_HAND: the fight with it). One follows another when it first came
// near WAVE_FOUGHT_MS or more after that one came at hand and no later than WAVE_AFTER_MS after that one was last near (it
// comes while the one before is fought, or just killed), from the same place (their `from` within WAVE_SAME_PLACE). A wave
// is such a chain; it holds while one that followed is near now. Two that come together (both near before either is at
// hand, or at hand within a second of each other) are no wave: 7z's two at hand. Records go WAVE_KEEP_MS after they were last near (z10b-s2's three within 25 s), so a wave holds
// that long at most after its first ones are gone, and one alone after it is fought again (the shield rule).
import type { Vec3Like } from "../core/worldState";

/** The wave's kinds: the zombies that walk up and strike (the drowned have 6d's rule; spiders 7l/7r's). */
export const WAVE_KINDS: ReadonlySet<string> = new Set(["zombie", "husk", "zombie_villager"]);
/** One counts once it is this near (the defend reflex's reach for one that hit, reflexes.ts ATTACKER_RANGE), in sight or at hand. */
export const WAVE_NEAR = 8;
/** At hand: the fight with it (plainCrowd.ts CROWD_AT_HAND). */
export const WAVE_AT_HAND = 3;
/**
 * The next one follows when it first comes near no later than this after the one before was last near (it comes while
 * that one is fought, or just after it was killed). z10b-s2: B came while A was fought, C while B was.
 */
export const WAVE_AFTER_MS = 10000;
/**
 * And no sooner than this after the one before came at hand (its fight begun): two that come at once (7z's crowd case
 * "drop", four summoned at hand in one tick: read as a wave of 4 before this) are 7z's, not one after another.
 */
export const WAVE_FOUGHT_MS = 1000;
/** The same place: where they first came near within this of each other (a cave's mouth, a dungeon's door). */
export const WAVE_SAME_PLACE = 8;
/** A record is kept this long after it was last near: z10b-s2's three came within 25 s of the first heard. */
export const WAVE_KEEP_MS = 25000;
/** This many in a wave are a group (the one fought or just killed and the next coming). */
export const WAVE_GROUP = 2;
/** One that followed is about while it was near this recently (the reflexes' tick is 250 ms). */
export const WAVE_ABOUT_MS = 750;

/** What the tick sees of one of the wave's kinds near the bot. */
export interface WaveSight {
  id: number;
  name: string;
  position: Vec3Like;
  distance: number;
  /** In the bot's sight, or able to reach it (the tick's hittable). */
  seen: boolean;
  /** A baby (it outruns a flight on foot: loneFast.ts fastStriker): no part of a wave. */
  fast?: boolean;
}

export interface WaveMob {
  id: number;
  name: string;
  /** Where it was when it first came near. */
  from: Vec3Like;
  firstNear: number;
  lastNear: number;
  /** When it first came at hand, or null. */
  atHand: number | null;
}

export interface WaveRead {
  /** The wave's mobs, those gone (killed) within WAVE_KEEP_MS with them. */
  count: number;
  /** Of them, those near now. */
  about: number;
  ids: number[];
}

const across = (a: Vec3Like, b: Vec3Like): number => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);

/** Whether `m` follows `p` (pure): it first came near WAVE_FOUGHT_MS or more after `p` came at hand, within WAVE_AFTER_MS of `p` last near, from the same place. */
export function follows(m: WaveMob, p: WaveMob): boolean {
  return m.id !== p.id && p.atHand !== null && m.firstNear - p.atHand >= WAVE_FOUGHT_MS && m.firstNear <= p.lastNear + WAVE_AFTER_MS && across(m.from, p.from) <= WAVE_SAME_PLACE;
}

/**
 * The wave about the bot now (pure): of the records, the chains of ones that follow another (follows); the largest that
 * has one that followed near now (within WAVE_ABOUT_MS), when it counts WAVE_GROUP or more; else null.
 */
export function waveOf(mobs: ReadonlyArray<WaveMob>, now: number): WaveRead | null {
  const live = mobs.filter((m) => now - m.lastNear <= WAVE_KEEP_MS);
  const links = new Map<number, Set<number>>(live.map((m) => [m.id, new Set<number>()]));
  const followers = new Set<number>();
  for (const m of live) {
    for (const p of live) {
      if (!follows(m, p)) continue;
      links.get(m.id)!.add(p.id);
      links.get(p.id)!.add(m.id);
      followers.add(m.id);
    }
  }
  let best: WaveRead | null = null;
  const done = new Set<number>();
  for (const m of live) {
    if (done.has(m.id)) continue;
    const chain: WaveMob[] = [];
    const queue = [m.id];
    done.add(m.id);
    while (queue.length > 0) {
      const id = queue.shift()!;
      chain.push(live.find((x) => x.id === id)!);
      for (const next of links.get(id) ?? []) {
        if (done.has(next)) continue;
        done.add(next);
        queue.push(next);
      }
    }
    if (chain.length < WAVE_GROUP) continue;
    if (!chain.some((x) => followers.has(x.id) && now - x.lastNear <= WAVE_ABOUT_MS)) continue;
    const read = { count: chain.length, about: chain.filter((x) => now - x.lastNear <= WAVE_ABOUT_MS).length, ids: chain.map((x) => x.id) };
    if (!best || read.count > best.count) best = read;
  }
  return best;
}

/** The records of one bot's waves: noted each tick (note), read by the group read (read). */
export class WaveBook {
  private readonly mobs = new Map<number, WaveMob>();

  /** The tick's sight of the wave's kinds near the bot at `now`. A record begins with one in sight (or at hand) within WAVE_NEAR. */
  note(now: number, sights: ReadonlyArray<WaveSight>): void {
    for (const s of sights) {
      if (!WAVE_KINDS.has(s.name) || s.fast || s.distance > WAVE_NEAR) continue;
      const atHand = s.distance <= WAVE_AT_HAND;
      let m = this.mobs.get(s.id);
      if (!m) {
        if (!s.seen && !atHand) continue;
        m = { id: s.id, name: s.name, from: { x: s.position.x, y: s.position.y, z: s.position.z }, firstNear: now, lastNear: now, atHand: null };
        this.mobs.set(s.id, m);
      }
      if (!s.seen && !atHand) continue;
      m.lastNear = now;
      if (atHand && m.atHand === null) m.atHand = now;
    }
    for (const [id, m] of this.mobs) if (now - m.lastNear > WAVE_KEEP_MS) this.mobs.delete(id);
  }

  read(now: number): WaveRead | null {
    return waveOf([...this.mobs.values()], now);
  }

  /** The records (for the tests and the trace). */
  records(): WaveMob[] {
    return [...this.mobs.values()];
  }

  forget(): void {
    this.mobs.clear();
  }
}

// ---- the flight's way: the bot's own, not the open cave -----------------------------------------------------------
// 10d's open point 2 (z10b-s2's low-health flight, 12.38): the open flight's pick (reflexes.ts pickRefuge: the group's
// distance less the steps) took the cave's floor 16 off at a dozen steps over the bot's one-wide stair, whose cells 8
// across lie 20 and more steps up: into the dark, toward a skeleton it did not know. 10d's proposal, now the owner's
// word with the waves: out of full gear, a refuge in an open cave is passed over while the bot's own way (its trail's
// cells: its stair, its tunnel) offers one.

export interface RefugeCell {
  x: number;
  y: number;
  z: number;
}

/** The cells of the trail (the bot's feet as it walked): each point's cell and, mid-jump, the one under it. */
export function trailCells(trail: ReadonlyArray<Vec3Like>): Set<string> {
  const cells = new Set<string>();
  for (const p of trail) {
    const x = Math.floor(p.x);
    const z = Math.floor(p.z);
    const y = Math.floor(p.y + 0.05);
    cells.add(`${x},${y},${z}`);
    if (p.y - y > 0.3) cells.add(`${x},${y - 1},${z}`);
  }
  return cells;
}

/**
 * The refuge pick's weighing out of full gear (pure): `own` whether a cell is on the bot's own way, `cave` whether it is
 * an open cave's. reflexes.ts pickRefuge takes it: while one of its candidates is on the own way and no cave's, the
 * cave's candidates are passed over.
 */
export interface OwnWay {
  own: (c: RefugeCell) => boolean;
  cave: (c: RefugeCell) => boolean;
}

// ---- 10m2: the wave's retreat past its own zombies -----------------------------------------------------------------
// Round 10m2 (docs/phases/10m2.md), the owner's word on bows1's question 4 (2026-12-05: a round of its own for the wave's
// flight) and his standing rule (2026-11-18, feedback-flee-first: "running through the mobs IS a way out; no other reflex
// may block it"). On today's main the defend's chase after zombie A carries the bot 6 blocks into the open cave before the
// wave is read (3.7 to 3.9 s, B in sight as it comes out where the cave meets the stair's pit): B, and A at hand, stand by
// the trail's way back to the stair. The retreat's stop short of a mob on its way (reflexes.ts wayBack, 5j's STOP_SHORT,
// made against wither skeletons) cut every point of it: "best none", the leg back off into the cave, the open flight's
// legs, 20a's dig-in under the blows (the line on server 11: 0 of 4 up the stair, lowest 20, 17.5, 2.8, 1.3, one dead).
// With `through` on, in a wave's flight (retreat's `pressed`) the wave's own kinds (WAVE_KINDS: slow, they strike at hand
// only) stop no point of the way back: the retreat runs past them up its own way; every other hostile stops it as before,
// and the point is still the one farthest from them all (wayBack's weighing, unchanged). With that alone (8 reps): up the
// stair 6 of 8; in 2 the point found up the second stair, 6.6 and 6.8 from the nearest zombie with the bot 5.1 and 4.7 from
// it, was no leg by the retreat's margin (3 farther than the bot stands, 5j's), and the leg back off went into the cave as on
// the line. So in a wave's flight the margin is WAVE_RETREAT_GAIN: a point farther from them than the bot at all (its own way
// leads on up from there, the next leg its next ten points).
export const waveFlightKnobs = { through: process.env.WAVE10M2_THROUGH !== "off" };
/** 10m2: a wave's retreat takes a point this much farther from the hostiles than the bot stands (the line's margin: 3). */
export const WAVE_RETREAT_GAIN = 1;
/** 10m2: the line's margin of a retreat's point (reflexes.ts retreat, 5j). */
export const RETREAT_GAIN = 3;

/** 10m2: whether a hostile of `name` is run past in a wave's retreat (wayBack's `passable`): the wave's own kinds, with waveFlightKnobs.through on. */
export function passedInWave(name: string | undefined, through = waveFlightKnobs.through): boolean {
  return through && !!name && WAVE_KINDS.has(name);
}

/** 10m2 (pure): the margin a retreat's point must gain over where the bot stands: WAVE_RETREAT_GAIN in a wave's flight (`pressed`) with the knob on, else the line's. */
export function retreatGain(pressed: boolean, through = waveFlightKnobs.through): number {
  return pressed && through ? WAVE_RETREAT_GAIN : RETREAT_GAIN;
}
