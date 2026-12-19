// Round 16q (docs/phases/16q.md): z16c-s3 (ad423e5a, server 3, 165.3 min, burned in the lava of the Nether). For about 70 s a
// ghast 25 to 45 north and below kept shooting at the bot on a netherrack rim over a lava lake; the reflexes hit a dozen balls back
// there (12b's "no way out by count"); the last one struck back burst 1 from the bot and its push threw it 9.7 down into the lava.
// The hit back's swings at it: "[1:1.5@5.3 1:2.4@1.3]", a second swing on a place from the server just after the first. The drill
// on the place (rim16q.itest.ts pin): the line 2 of 8 dead, both after such a second swing ("1:1.7 1:2.1", "1:1.6 1:1.4"), its ball
// bursting 0.9 to 1.1 from the bot; every ball that burst by the bot in the drills (5 of 5) had one.
//
// burstBesideClear: whether such a burst (by the bot, on the ghast's side) throws it over a deadly edge, 10v's reading. Where it
// does, the hit back swings a second time only on a place from the server well after the first (ghastHitBack.ts, ghastShield.ts
// oneSwing): the place that showed the ball "still coming" came before the server had the swing, and the second swing struck
// the ball already sent back down by the bot.
import type { Vec3 } from "vec3";
import type { Vec3Like } from "../core/worldState";
import { PUSH_KEEP, pushCarriesOver } from "./fightEdge";

/** 16q: a burst beside the bot is read along the shot's way across and this much to either side of it (degrees). */
const BURST_SPREAD = [0, 30, -30];

/**
 * 16q (z16c-s3): whether a burst beside the bot at `feet`, its ball come from `from` (the ghast's eyes), throws it over no deadly
 * edge: 10v's reading (fightEdge.ts pushCarriesOver: a drop the health does not outlive, lava or fire) within PUSH_KEEP along the
 * way from `from` through the feet across and BURST_SPREAD off it. The run's burst came 1 from the bot on the ghast's side (a ball
 * struck a second time), its push along the shot's way over the rim. Pure but for the lookup.
 */
export function burstBesideClear(lookup: (p: Vec3) => { name: string; boundingBox: string } | null, feet: Vec3Like, health: number, from: { x: number; z: number }): boolean {
  const way = { x: feet.x - from.x, z: feet.z - from.z };
  if (Math.hypot(way.x, way.z) < 0.2) return true;
  return BURST_SPREAD.every((deg) => {
    const a = (deg * Math.PI) / 180;
    const turned = { x: way.x * Math.cos(a) - way.z * Math.sin(a), z: way.x * Math.sin(a) + way.z * Math.cos(a) };
    return !pushCarriesOver(lookup, feet, turned, health, PUSH_KEEP);
  });
}
