// 18j (docs/phases/18j.md): no rest in a blaze's fire. z18b-s2 (b04da667, server 2, 157.1 min, "burned to a crisp while
// fighting Blaze"): by a fortress's bridge with full iron and the golden helmet, no shield (the last one broke at 152.4, no
// wood for another), the low-health flight began at health 9 from a blaze 7.5 off behind the bridge's pillar ("health 9/20
// with blaze 7.5 blocks away") and ran 10 blocks north along the bridge, out of the cover take_cover had found, until none
// was within 14 (the flight's end, SAFE_DISTANCE). There four blazes over a second spawner's room 16 to 20 south-east and
// one 35 south-west saw it. The rest after the flight (reflexes.ts recover: eat and stay put until health 14, ended only by
// a hostile within 5, a witch, a walking shooter for a bare bot, a trident) stood at (244.9, 64, 734.7) 16 s: three
// fireballs (from 35, 21 and 16 off), burning without a pause, health 9 to 0, the food bar full.
//
// A player at low health in blazes' sight does not rest there: out of their sight first (5l, reflexes.ts: "Distance does
// not help against what shoots; being out of its sight does"), then the meal and the wait. So, narrowly, in the rest after
// a flight (recover; not on a climb's top, which is out of reach by its own rule): while a blaze within its fire's reach
// (its follow range, climbRule.ts SHOOT_RANGE: 48) sees the bot's eyes, the rest takes cover first: the nearest spot out of
// the sight of every blaze that sees it (take_cover's coverFrom, its candidates: the way the bot came within 20 and the
// cells round it), at most REST_COVERS times; still in a blaze's sight after those, the rest ends (the reflexes and the
// program go on; the words say why). blazeRestKnobs.cover off: the line's rest.
import { SHOOT_RANGE } from "./climbRule";

/** The round's switch (the line: off, the rest as before). */
export const blazeRestKnobs = { cover: true };

/** A blaze's fire reaches what it follows (its follow range): the rest is not taken in its sight this near. */
export const BLAZE_REST_RANGE = SHOOT_RANGE.blaze;

/** Covers one rest takes at most; still in a blaze's sight after them, the rest ends. */
export const REST_COVERS = 3;

export type RestStep = "rest" | "cover" | "end";

/**
 * 18j (pure): what the rest after a flight does now: "rest" (as before: the meal, the wait), "cover" (out of the blazes'
 * sight first) or "end" (no rest in their fire after REST_COVERS covers). `seeing`: the blazes within BLAZE_REST_RANGE whose
 * eyes see the bot's; `outOfReach`: the rest on a climb's top (never moved from there); `covers`: taken in this rest so far.
 */
export function restInBlazeFire(o: { on: boolean; outOfReach: boolean; seeing: number; covers: number }): RestStep {
  if (!o.on || o.outOfReach || o.seeing === 0) return "rest";
  return o.covers < REST_COVERS ? "cover" : "end";
}
