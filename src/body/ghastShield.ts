// Round 16q (docs/phases/16q.md): z16g-s8's ghast part, the owner's word of 2026-12-02 (translated by the coordinator): "When a
// ghast shoots at him he should not block the ball with the shield, since it also knocks back and sets him on fire; the rules
// were: either ignore it and simply go on, shoot it down with the bow when near enough and one is carried, and when it shoots at
// him, hit the ball back."
//
// The run: in mc.pearlHunt on the warped forest's rim (a cliff of 8 to a fungus's cap, 21 more under it) a ghast 44 to 60 west fired
// three times. The first met the shield raised (the guard beside the hunt standing in its wait, 8w's rule: the shield down for a
// ghast's fireball only beside a walk): 1.9 lost all the same; the second and third the shield down (the hunt's walk planned, no
// key held): the second threw the bot 2.1 east onto the rim's last cell, the third 4.3 east off it, 11.9 down onto the cap (20 to
// 12), where the enderman then fought it (enderRim.ts). The drill on the place (rim16q.itest.ts walk): the first shot with the
// shield up threw the bot 4 across off the rim in every rep, 3.1 lost (the burst's push and the hit's own, the shield up or not).
// No bow was carried (13o's bow: nothing to do); the hit back (10h, ghastHitBack.ts) was the owner's last answer only ("only when
// there is no other way", 2026-11-25): with no cell aside where the burst takes the stand, and when pinned (12b).
//
// Here, behind ghastShieldKnobs:
// - `none`: no shield is raised against a ghast's fireball (the large one; a blaze's small one keeps the shield, 5j): the guard's
//   trigger (shield.ts shotComing) leaves it out, beside a program, between programs and in a fight alike.
// - `hitBack`: where the shield met it before, the hit back: beside a program that stands (no walk: its wait, a look round, a
//   walk's plan), a fireball on its way to the bot not answered otherwise (10v's step aside at a deadly edge and 12b's pinned hit
//   back first), and with no cell aside between programs where the burst does not take the stand (10h's shieldOrHitBack). Beside a
//   walk the walk goes on (8w).
// - `oneSwing` (z16c-s3, ghastBurstBeside.ts, ghastHitBack.ts): at a stand where a burst by the bot throws it over a deadly edge,
//   the hit back's second swing at a ball only on a place from the server SECOND_SWING_AFTER_MS after the first (the second swing on
//   a place from just before the server had the first struck the ball already sent back, down by the bot: z16c-s3's death).
// Round 20c5 (docs/phases/20c5.md, its follow-up): `answerWay` (z16c-s3's second swing at any stand): the server answers a swing
// that struck the ball at once (its place where it was struck, nearer than the last, and its motion off along the look); that
// answer read as the ball still coming gave a second swing at a place reckoned along the old way, by or past the bot, whose look
// sent the ball, already going off, back at the bot (rim16q's walk on the review tree: thrown 7.3 down; the drills 5 of 120
// second swings, all on that answer, "1:1.0@1.0"). With it on, a place after the swing whose motion goes off away from the eyes
// is the ball sent back: no second swing.
// This file is a leaf (no imports): shield.ts reads it.

/** 16q: the switches for measuring (all on: the fix; all off: the line). `oneSwing` is z16c-s3's (below); `answerWay` 20c5's (above; off: 16q as merged). */
export const ghastShieldKnobs = { none: true, hitBack: true, oneSwing: true, answerWay: true };

/** 16q (z16c-s3): at a stand where a burst by the bot throws it over, a second swing only on a place from the server this long after the first. */
export const SECOND_SWING_AFTER_MS = 150;

/**
 * 16q (z16c-s3, ghastBurstBeside.ts): how long after the hit back's first swing a place from the server must be to count for a
 * second one: SECOND_SWING_AFTER_MS at a stand where a burst by the bot throws it over a deadly edge (`deadlyStand`) with the knob
 * on, else 0 (10h's: any place after the swing). Pure.
 */
export function secondSwingAfterMs(deadlyStand: boolean, on = ghastShieldKnobs.oneSwing): number {
  return on && deadlyStand ? SECOND_SWING_AFTER_MS : 0;
}

/** 16q: whether the shield's guard is raised against this projectile (`none`: never against a ghast's large fireball). Pure. */
export function shieldAgainst(name: string | undefined, none = ghastShieldKnobs.none): boolean {
  return !(none && name === "fireball");
}

/**
 * 16q: whether a ghast's shot coming at the bot beside a program is met by the hit back: the program standing (`walking` false), the
 * shot not answered by 10v's step off a deadly edge (`edge`) nor 12b's pinned hit back (`pinned`), the knob on. Pure.
 */
export function hitBackBesideStanding(o: { busy: boolean; walking: boolean; edge: boolean; pinned: boolean }, on = ghastShieldKnobs.hitBack): boolean {
  return on && o.busy && !o.walking && !o.edge && !o.pinned;
}
