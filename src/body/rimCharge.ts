// Round 11d (z10s-s5, the line 7f184d0, 192.2 min, "tried to swim in lava"; docs/phases/11d.md).
//
// In the Nether in full iron with three shields, mc.findFortress walked the bot up a slope of single jumps onto a ledge 23 over
// a lava lake; a hoglin heard for 5 s about 5 off struck it there from 2.8 blocks, the first blow, no reaction before it (the
// defend reflex takes a mob from 3.5, and a hoglin closes from there to its reach between two of the reflexes' looks): its
// throw carried the bot about 7 across while it fell 26 into the lava. 10z's step out of a blow's push (edge.ts
// stepOutOfThePush) runs only once defend begins, after the first blow; and in the drill on the place (hoglinRim11d.itest)
// the line's shield fight at the rim took its blocked blows' pushes (a hoglin's blocked blow still pushes 0.6 to 2.2) until
// one carried it over.
//
// So a mob that strikes coming at the bot (in sight, nearer by RIM_COMING_GAIN within RIM_COMING_MS, within RIM_CHARGE_LOOK
// and beyond the defend reflex's 3.5) where its blow's push, by its kind (fightEdge.ts blowCarriesOver: a hoglin's 6 and its
// throw's ways), carries the bot over a deadly edge: before it is at hand, off that stand to the nearest one clear of its
// push within RIM_STAND_REACH (the step by the keys facing it, the shield up; beyond two a short walk), else back along the
// way it came to the nearest point clear of it (10v's pushClearPointBack, not toward it); then the shield toward it there,
// the sword in the window after its blow (shield.ts fightMeleeWithShield: no chase, the stand held). The walk the program
// was on is cut by it: the bot does not walk on along the rim at it.
//
// Round 19d8 (the owner's 183, docs/phases/19d8.md): where off_the_rim would find no stand within reach clear of the push and no
// way back, a mob coming is read out to RIM_CHARGE_FAR_LOOK (10) instead of RIM_CHARGE_LOOK (8), so that 19d6's fence before the
// first blow (rimFence.ts rimNoStandKnobs.before, its gate at 7.3) has the time for its clicks: from beyond 8 the look of 8 every
// 250 ms read the hoglin 6.9 to 8.0 off (some 1.1 nearer a look), the gate shut in about half the charges; read out to 10, 8.9
// to 10. Elsewhere the look is 8, as before (rimChargeKnobs.far).
import type { Bot } from "mineflayer";
import { goals } from "mineflayer-pathfinder";
import { Vec3 } from "vec3";
import type { Vec3Like } from "../core/worldState";
import { chooseWeapon } from "./combat";
import { sleep, waitFor, type ActionContext } from "./context";
import { COMING_DY, stepOutOfThePush, walkOffTheRim } from "./edge";
import { blowsCarryOver, PUSH_MOBS_WITHIN, pushClearPointBack, pushClearStandRead, pushKeepOf } from "./fightEdge";
import { mobsAtHand } from "./flightStall";
import { lavaBeside } from "./nav";
import type { EntityInfo } from "./observe";
import { blowLandedNow, fenceThePush, fenceWindowNow, firstFenceSeen, guardTheRim, holdForTheBlow, otherHoglinsOff, pairWaitFor, rimNoStandKnobs, toTheMiddle } from "./rimFence";
import { carriesShield, fightMeleeWithShield, fightWithShield, shieldedPlain, shieldInOffHand } from "./shield";
import { STRIKER_FIGHT_MS, strikerAtHand, watchBlows } from "./chaseStriker";
import { isDead } from "./threats";
import { entityInReach } from "./vanilla";

/** 11d: a mob that strikes is looked at for a charge this far (a hoglin closes 8 in about 2 s). */
export const RIM_CHARGE_LOOK = 8;
/** 19d8: where no stand is within reach and no way back (rimFarChargeOf), this far (the owner's 183: read 8.9 to 10 off). */
export const RIM_CHARGE_FAR_LOOK = 10;
/** 19d8: the closing watch notes the mobs this far (reflexes.ts): two looks at one coming before it is RIM_CHARGE_FAR_LOOK off. */
export const RIM_CHARGE_NOTE = RIM_CHARGE_FAR_LOOK + 2;
/**
 * 19d8 (docs/phases/19d8.md): the switch for measuring. `far` on (the fix): a charge read beyond RIM_CHARGE_LOOK out to
 * RIM_CHARGE_FAR_LOOK is answered where off_the_rim would find no stand within reach and no way back (rimFarChargeOf); off (the
 * line): only within RIM_CHARGE_LOOK, everywhere. Either way the reading beyond the look is made and told (`rim_charge`).
 */
export const rimChargeKnobs = { far: true };
/** 11d: nearer than this the defend reflex has it (reflexes.ts DEFEND_RANGE), its own step out of the push first. */
export const RIM_CHARGE_FROM = 3.5;
/** 11d: a mob is coming at the bot when it got this much nearer within RIM_COMING_MS. */
export const RIM_COMING_GAIN = 0.5;
export const RIM_COMING_MS = 1200;
/** 11d: the stands looked at this far across for a mob still coming (beyond two a short walk). */
export const RIM_STAND_REACH = 3;
/** 11d: back along the way it came only with the mob still this far (a walk with it nearer gives it its blow from behind). */
export const RIM_BACK_FROM = 4.5;
/** 11d: the reaction at most this long: the step or the walk back, and the shield toward the mob until it is at hand and fought. */
export const RIM_REACTION_MS = 20000;
/** 11d: the shield fight from the stand at most this long. */
const RIM_FIGHT_MS = 15000;
/** 11d: the way back at most this long. */
const RIM_BACK_MS = 3000;
/** 11d: the shield held toward the mob coming at most this long before it is in reach (a hoglin closes 8 in about 2 s). */
const RIM_BRACE_MS = 4000;
/** 11d: a mob whose answer found no stand nor a way back is not answered so again before this. */
export const RIM_QUIET_MS = 4000;
/** 11d: the kinds with a fight of their own in the reflexes before the defend reflex (cubeFight.ts, silverfish.ts), not answered so. */
const OWN_FIGHTS = new Set(["slime", "magma_cube", "silverfish"]);

interface Sample {
  t: number;
  d: number;
}

/** 11d: each mob's distances at the reflexes' looks (the last RIM_COMING_MS and a little), for whether it is coming at the bot. */
export class ClosingWatch {
  private readonly seen = new Map<number, Sample[]>();

  /** The distances of `mobs` now; mobs not among them are forgotten. */
  note(mobs: ReadonlyArray<{ id: number; distance: number }>, now = Date.now()): void {
    const ids = new Set<number>();
    for (const m of mobs) {
      ids.add(m.id);
      const list = this.seen.get(m.id) ?? [];
      list.push({ t: now, d: m.distance });
      while (list.length > 0 && now - list[0].t > RIM_COMING_MS + 500) list.shift();
      this.seen.set(m.id, list);
    }
    for (const id of [...this.seen.keys()]) if (!ids.has(id)) this.seen.delete(id);
  }

  /** Whether the mob got RIM_COMING_GAIN nearer within RIM_COMING_MS (its farthest then against its last). */
  coming(id: number, now = Date.now()): boolean {
    const list = (this.seen.get(id) ?? []).filter((s) => now - s.t <= RIM_COMING_MS);
    if (list.length < 2) return false;
    const last = list[list.length - 1].d;
    return Math.max(...list.map((s) => s.d)) - last >= RIM_COMING_GAIN;
  }
  /** 14k2 (witherClimb.ts): how many looks at the mob fall within RIM_COMING_MS (fewer than two: its coming is not read yet). */
  looks(id: number, now = Date.now()): number {
    return (this.seen.get(id) ?? []).filter((s) => now - s.t <= RIM_COMING_MS).length;
  }
}

type BlockLookup = (p: Vec3) => { name: string; boundingBox: string } | null;

/**
 * 11d: the feet's place for the push: where the bot stands, or under a jump (a slope's single steps) the floor's level it
 * jumped from (the highest block within 1.6 under it); null in a fall or with nothing under.
 */
export function standingFeet(blockAt: BlockLookup, position: Vec3Like, onGround: boolean): Vec3Like | null {
  if (onGround) return position;
  for (let dy = 0; dy <= 1.6; dy += 0.4) {
    const y = Math.floor(position.y - 0.01 - dy);
    if (blockAt(new Vec3(Math.floor(position.x), y, Math.floor(position.z)))?.boundingBox === "block") return { x: position.x, y: y + 1, z: position.z };
  }
  return null;
}

export interface RimCharge {
  /** The nearest of them. */
  id: number;
  ids: number[];
  why: string;
  /** 19d6: how far off the nearest was seen (the reflex's reading), for the fence before its first blow (offTheRim). */
  distance?: number;
}

/**
 * 11d: of `mobs` (those that strike, in sight, coming at the bot, within RIM_CHARGE_LOOK and beyond RIM_CHARGE_FROM; not a
 * slime, a magma cube or a silverfish: their own fights), the ones whose blow's push, from where each is through `feet`,
 * carries the bot over a deadly edge by its kind (fightEdge.ts blowsCarryOver, up to COMING_DY above or below): the answer's
 * words, or null with none. Pure.
 */
export function rimChargeOf(blockAt: BlockLookup, feet: Vec3Like, mobs: ReadonlyArray<{ id: number; name: string; position: Vec3Like; distance: number }>, health: number, look = RIM_CHARGE_LOOK): RimCharge | null {
  // 19d8: `look`, RIM_CHARGE_FAR_LOOK for the reading beyond the line's (rimFarChargeOf).
  const far = mobs.filter((m) => !OWN_FIGHTS.has(m.name) && m.distance > RIM_CHARGE_FROM && m.distance <= look);
  const pushing = blowsCarryOver(blockAt, feet, far.map((m) => ({ x: m.position.x, y: m.position.y, z: m.position.z, id: m.id, name: m.name, distance: m.distance })), health, COMING_DY).sort((a, b) => a.distance - b.distance);
  if (pushing.length === 0) return null;
  const first = pushing[0];
  return {
    id: first.id,
    ids: pushing.map((m) => m.id),
    why: `${first.name} ${first.distance} blocks away coming at the bot, its blow's push (${pushKeepOf(first.name)} across) over a deadly edge from where the bot stands: off it before the blow`,
    distance: first.distance
  };
}

/**
 * 19d8 (pure): of `mobs` (those that strike, coming at the bot, in sight, beyond RIM_CHARGE_LOOK), rimChargeOf out to
 * RIM_CHARGE_FAR_LOOK, and `noWay`: off_the_rim begun now would find no stand within RIM_STAND_REACH clear of their push (edge.ts
 * stepOutOfThePush's reading: fightEdge.ts pushClearStandRead against them and the mobs `atHand`, by the blocked push where
 * `blocked`, a shield carried) and no point of the way back (`trail`) clear of the nearest one's push (offTheRim's:
 * pushClearPointBack, not toward it, `deadly` the lava beside). Null with no charge.
 */
export function rimFarChargeOf(blockAt: BlockLookup, feet: Vec3Like, mobs: ReadonlyArray<{ id: number; name: string; position: Vec3Like; distance: number }>, atHand: ReadonlyArray<Vec3Like & { name?: string }>, health: number, blocked: boolean, trail: readonly Vec3Like[], deadly: (p: Vec3Like) => boolean): { charge: RimCharge; noWay: boolean } | null {
  const charge = rimChargeOf(blockAt, feet, mobs, health, RIM_CHARGE_FAR_LOOK);
  if (!charge) return null;
  const pushing = charge.ids.flatMap((id) => mobs.filter((m) => m.id === id));
  const standMobs = [...atHand, ...pushing.map((m) => ({ x: m.position.x, y: m.position.y, z: m.position.z, name: m.name }))];
  if (pushClearStandRead(blockAt, feet, standMobs, health, RIM_STAND_REACH, blocked)) return { charge, noWay: false };
  const nearest = pushing[0].position;
  const back = pushClearPointBack(blockAt, trail, feet, nearest, health, deadly, { kind: pushing[0].name, notToward: nearest, blocked });
  return { charge, noWay: back === null };
}

/** 19d8: one reading of a charge, for the drills (a `rim_charge` event, as `fence_clicks`); no model reads it. */
export interface RimChargeRead {
  /** How far off the nearest one was read (the charge's `distance`). */
  distance: number;
  /** The look it was read in: RIM_CHARGE_LOOK (the line's charge) or RIM_CHARGE_FAR_LOOK (beyond the line's look). */
  look: number;
  /** Beyond the line's look: no stand within reach and no way back (rimFarChargeOf); null within it. */
  noWay: boolean | null;
  /** Answered: within the line's look always; beyond it with rimChargeKnobs.far where `noWay`. */
  acted: boolean;
  ids: number[];
}

function chargeReadLine(bot: Bot, what: RimChargeRead): void {
  try {
    (bot as unknown as { emit(event: string, what: RimChargeRead): void }).emit("rim_charge", what);
  } catch {
    // the drill's trouble only
  }
}

/**
 * 11d: the mobs that strike within RIM_CHARGE_LOOK that are coming at the bot (`watch`), in sight (`seen`), not quieted
 * (`quiet`: a time until which a mob is not answered so again), and no enderman about (10l, the owner's word: no move on a
 * narrow place while one is aggro): rimChargeOf for them where the bot stands; null otherwise.
 * 19d8 (rimChargeKnobs.far, the owner's 183; docs/phases/19d8.md): with none within RIM_CHARGE_LOOK, those coming beyond it out
 * to RIM_CHARGE_FAR_LOOK (no enderman within it either): rimFarChargeOf, answered only where off_the_rim would find no stand within
 * reach and no way back along `trail` (the reflexes' track, offTheRim's). Read and told (`rim_charge`) with the knob off too.
 */
export function rimChargeNow(bot: Bot, watch: ClosingWatch, seen: (e: EntityInfo) => boolean, quiet: ReadonlyMap<number, number>, now = Date.now(), trail: readonly Vec3Like[] = []): RimCharge | null {
  if (!bot.entity) return null;
  const lookup = (p: Vec3) => bot.blockAt(p);
  const feet = standingFeet(lookup, bot.entity.position, bot.entity.onGround);
  if (!feet) return null;
  // 19d8: the mobs out to RIM_CHARGE_FAR_LOOK; those within RIM_CHARGE_LOOK (as mobsAtHand reads it) the line's.
  const me = bot.entity.position;
  const about = mobsAtHand(bot, RIM_CHARGE_FAR_LOOK);
  const within = (e: EntityInfo): boolean => {
    const p = bot.entities[e.id]?.position;
    return !!p && me.distanceTo(p) <= RIM_CHARGE_LOOK;
  };
  const near = about.filter(within);
  if (near.some((e) => e.name === "enderman")) return null;
  const answerable = (e: EntityInfo): boolean => watch.coming(e.id, now) && (quiet.get(e.id) ?? 0) <= now && !!bot.entities[e.id] && !isDead(bot, bot.entities[e.id]) && seen(e);
  const coming = near.filter(answerable);
  if (coming.length > 0) {
    const charge = rimChargeOf(lookup, feet, coming, bot.health);
    if (charge) chargeReadLine(bot, { distance: charge.distance ?? 0, look: RIM_CHARGE_LOOK, noWay: null, acted: true, ids: charge.ids });
    if (charge) return charge;
  }
  // 19d8: none within the look: one coming from beyond it (read in both arms, answered with the knob).
  if (about.some((e) => e.name === "enderman")) return null;
  const beyond = about.filter((e) => !within(e) && answerable(e));
  if (beyond.length === 0) return null;
  const atHand = mobsAtHand(bot, PUSH_MOBS_WITHIN).flatMap((e) => (bot.entities[e.id] && !isDead(bot, bot.entities[e.id]) ? [{ x: e.position.x, y: e.position.y, z: e.position.z, name: e.name }] : []));
  const deadly = (p: Vec3Like): boolean => lavaBeside(lookup, new Vec3(Math.floor(p.x), Math.floor(p.y + 0.2), Math.floor(p.z)));
  const far = rimFarChargeOf(lookup, feet, beyond, atHand, bot.health, carriesShield(bot), trail, deadly);
  if (!far) return null;
  const acted = rimChargeKnobs.far && far.noWay;
  chargeReadLine(bot, { distance: far.charge.distance ?? 0, look: RIM_CHARGE_FAR_LOOK, noWay: far.noWay, acted, ids: far.charge.ids });
  return acted ? far.charge : null;
}

/**
 * 11d: the answer: off the stand before the blow (edge.ts stepOutOfThePush with the coming mobs, stands within
 * RIM_STAND_REACH), else back along the way it came to the nearest point clear of the nearest one's push (not toward it,
 * no lava beside) while it is still RIM_BACK_FROM off; then the shield toward it until it is at hand and fought where the bot
 * stands (fightMeleeWithShield; none without a shield). `noWay(id)`: neither a stand nor a way back for that mob.
 * 11p: the fight's rim guard after each swing at hand (rimFence.ts guardTheRim: the fence where a hoglin's blocked blows push
 * the bot over a deadly edge). Not before the hoglin is at hand: seen coming at 4 to 5 it strikes 0.3 to 0.5 s later, and the
 * fence's clicks then met its first blow open (the drill's corner, rimFence11p.itest): the shield toward it first.
 * 19d4 (docs/phases/19d4.md, rimNoStandKnobs, the owner's word): where no stand is within reach and no way back was walked, a
 * blow that came during the step back into the cell or the brace (before the fight's guard listens) is answered at once in its
 * window by the guard (the fence first, else the way back, else 13d's step back in) instead of 13d's step alone; the fight's
 * guard is off_the_rim's (`early`: the fence in the window after the swings of the hoglins at hand, the way back along `trail`).
 * 19d6 (docs/phases/19d6.md, rimNoStandKnobs.before, the owner's word): where no stand is within reach, no way back was walked and
 * the hoglins coming were seen FIRST_FENCE_FROM (7.3) or more off (the charge's `distance`, none other about nearer): the fence
 * before their first blow (rimFence.ts fence's `before`: each click only while it and the shield's raise end before the nearest
 * can strike), then 13d's step, the brace and the fight as before, from the fenced cell. Seen nearer, 11p's word above holds.
 */
export async function offTheRim(ctx: ActionContext, charge: RimCharge, trail: readonly Vec3Like[], noWay: (id: number) => void): Promise<string> {
  const { bot } = ctx;
  // 12r: the blows on the bot noted (chaseStriker.ts; the reflexes install it at their start too).
  watchBlows(bot);
  // 19d6: the hoglins as the reaction begins: the coming one as the reflex saw it, the others about now.
  const seenFar = rimNoStandKnobs.before && firstFenceSeen(charge.distance, otherHoglinsOff(bot, charge.ids));
  const parts: string[] = [];
  // Up a slope of single steps the look may come mid-jump: the step from the ground.
  await waitFor(ctx, () => bot.entity.onGround, 800, 25);
  const step = await stepOutOfThePush(ctx, { coming: charge.ids, reach: RIM_STAND_REACH, keepShield: true });
  parts.push(step || "its push clear where the bot stands now");
  const mob = bot.entities[charge.id];
  if (/no stand within/.test(step) && mob?.position && !isDead(bot, mob)) {
    const here = bot.entity.position.clone();
    const lookup = (p: Vec3) => bot.blockAt(p);
    const off = mob.position.distanceTo(here);
    const back = off >= RIM_BACK_FROM ? pushClearPointBack(lookup, trail, here, mob.position, bot.health, (p) => lavaBeside(lookup, new Vec3(Math.floor(p.x), Math.floor(p.y + 0.2), Math.floor(p.z))), { kind: mob.name, notToward: mob.position, blocked: carriesShield(bot) }) : null;
    if (back) {
      try {
        // 12t (z11o-s7): as the body walks it now (edge.ts walkOffTheRim: a plan that places or digs is walked on foot
        // instead). The usual plan towered twice in place at the rim, the shield down, and the hoglin's open blow met the body
        // mid-jump.
        await walkOffTheRim(ctx, new goals.GoalNear(back.x, back.y, back.z, 0.5), RIM_BACK_MS, "off the rim");
        parts.push(`back the way it came to (${Math.round(back.x)}, ${Math.round(back.y)}, ${Math.round(back.z)}), where its push is clear`);
      } catch (error) {
        if (ctx.signal.aborted) throw error;
        parts.push(`the way back to (${Math.round(back.x)}, ${Math.round(back.y)}, ${Math.round(back.z)}) did not get there`);
      }
    } else {
      noWay(charge.id);
      parts.push(off >= RIM_BACK_FROM ? "no point of the way back clear of its push" : `it is ${Math.round(off * 10) / 10} off, no walk back with it so near`);
    }
  }
  const target = bot.entities[charge.id];
  if (!target || isDead(bot, target) || !carriesShield(bot)) bot.deactivateItem();
  // 19d6 (rimNoStandKnobs.before, the owner's word on 19d4's second question): no stand and no way back walked, the hoglins seen
  // 7.3 or more off: the fence now, before their first blow, not in the window after it (rimFence11p's corner and pair: that first
  // blow, at the step or the brace before any fence, carried the bot over). A fence cut short gets its rest after the first blow
  // (19d4's), the fight's guard as before.
  if (seenFar && target && !isDead(bot, target) && carriesShield(bot) && /no stand within/.test(step) && !/back the way it came to/.test(parts.join(" "))) {
    const first = await fenceThePush(ctx, { coming: charge.ids, weapon: chooseWeapon(bot), before: true });
    if (first) parts.push(first);
  }
  // 13d: no stand and the bot still where it stood (no way back walked): the feet to the middle of the cell under them first, the
  // shield toward it (rimFence.ts toTheMiddle), while it comes (the goTo left the bot at the rim's very edge in 12t's drill).
  if (target && !isDead(bot, target) && carriesShield(bot) && /no stand within/.test(step) && !/back the way it came to/.test(parts.join(" "))) {
    // 19d4 (rimNoStandKnobs.fence, docs/phases/19d4.md): a hoglin's blow during this step (at the shield's fifth of the pace, 0.8
    // off: some 1.3 s) ends it once its push has landed (blowLandedNow), the window after that blow open: the guard's fence below
    // begins in it, not 0.8 s later (rimFence11p's pair on the first fix: the fence begun 0.78 to 0.80 s after the first blow, the
    // second hoglin at hand 0.2 to 0.5 s later, its clicks cut after 0 or 1 block in 3 of 3 reps).
    const stop = rimNoStandKnobs.fence ? (): boolean => blowLandedNow(bot) : undefined;
    const middle = await toTheMiddle(ctx, { coming: charge.ids, keepShield: true, stop });
    if (middle) parts.push(middle);
  }
  if (target && !isDead(bot, target) && carriesShield(bot)) {
    // 12r (z11l-s5, 90.9 min: the shield toward a hoglin coming, a piglin at hand beside it struck three times, 17.5 to 10,
    // nothing struck back): another's blow at hand while the shield faces this one is answered first, 12h's striker rule
    // (chaseStriker.ts) inside the reaction: that one fought by the shield fight at hand, then this one again.
    const aside = (): { id: number; name?: string } | null => {
      if (!rimKnobs.aside) return null;
      const s = strikerAtHand(bot);
      return s && s.id !== charge.id ? s : null;
    };
    const weapon = chooseWeapon(bot);
    // 11p: the fight's rim guard after each of its swings (its blocked blows' pushes add up: the drill's stand on the plateau
    // walked off its far rim so).
    // 19d4: off_the_rim's (`early`): the fence in the window after the swings of the hoglins at hand, else the way back (`trail`).
    const early = rimNoStandKnobs.fence || rimNoStandKnobs.back;
    const rimGuard = (): Promise<string> => guardTheRim(ctx, { coming: charge.ids, weapon, early, trail });
    // 13d: the sword waits for its blow while its open blow carries the bot over (no swing by the quiet rule).
    const holdForBlow = (m: { name?: string; position?: Vec3 }): boolean => holdForTheBlow(bot, m);
    const asides: string[] = [];
    const t0 = Date.now();
    // The shield up toward it while it comes (the sword's window is after its blow: fightMeleeWithShield from when it is in
    // reach, or its quiet count, run while the mob came from 6 off, lowered the shield as it arrived: the drill's walk 2).
    let braced = await braceFor(ctx, charge.id, aside);
    // 13d: a blow during the brace (before the fight's rim guard listens: 11p's "swing before the fight") may have left the feet
    // off their place: back into the cell before the fight (rimFence.ts toTheMiddle; nothing when they are in it).
    // 19d4: with no stand and no way back walked, in the window after that blow: the guard now (the fence first, else the way
    // back, else that step), not only the step: the fight's guard waits for the next swing, a blow later (rimFence11p's corner).
    const noStand = /no stand within/.test(step) && !/back the way it came to/.test(parts.join(" "));
    const guardNow = early && noStand && fenceWindowNow(bot).open;
    const inAgain = guardNow ? await rimGuard() : await toTheMiddle(ctx, { coming: charge.ids, keepShield: true });
    if (inAgain) braced = `${braced}; ${inAgain}`;
    let fought: { killed: boolean; text: string; aside?: number } = { killed: false, text: "" };
    for (let round = 0; round < 4 && Date.now() - t0 < RIM_FIGHT_MS; round++) {
      const other = aside();
      if (other) {
        bot.deactivateItem();
        const r = await fightWithShield(ctx, other.id, weapon, STRIKER_FIGHT_MS, { rimGuard, holdForBlow, pairWait: pairWaitFor(bot) });
        asides.push(`${other.name ?? "another"} struck from aside: ${r.text}`);
        const again = bot.entities[charge.id];
        if (!again || isDead(bot, again)) break;
        if (!entityInReach(bot, again).ok) braced = await braceFor(ctx, charge.id, aside);
        continue;
      }
      fought = await fightMeleeWithShield(ctx, charge.id, weapon, Math.max(1000, RIM_FIGHT_MS - (Date.now() - t0)), shieldedPlain, { rimGuard, aside, holdForBlow, pairWait: pairWaitFor(bot) });
      if (fought.aside === undefined) break;
    }
    parts.push(`the shield toward it${braced}: ${fought.text || "not fought"}${asides.length ? `; ${asides.join("; ")}` : ""}`);
  }
  return parts.join("; ");
}

/** 12r: the switch for measuring (docs/phases/12r.md): another's blow at hand answered first in off_the_rim. */
export const rimKnobs = { aside: true };

/** 11d: the shield up facing the mob until it is in the sword's reach (RIM_BRACE_MS at most); words for the outcome. 12r: ended by `aside` (another struck at hand). */
async function braceFor(ctx: ActionContext, id: number, aside: () => { id: number; name?: string } | null = () => null): Promise<string> {
  const { bot } = ctx;
  const until = Date.now() + RIM_BRACE_MS;
  // Up at once (the step left it up, or a walk lowered it): a raised shield blocks after a quarter second (the drill's walks to a
  // stand beyond two, the hoglin's blow came as it arrived). In reach: left up for fightMeleeWithShield, which raises it at its
  // first look (no window yet): the server does not start a use already under way again, so that quarter second does not
  // begin anew as the mob arrives.
  const raised = shieldInOffHand(bot);
  if (raised) bot.activateItem(true);
  let keep = false;
  try {
    for (;;) {
      const mob = bot.entities[id];
      if (!mob?.position || isDead(bot, mob)) return "";
      if (entityInReach(bot, mob).ok) {
        keep = raised;
        return raised ? ", held up as it came" : "";
      }
      if (Date.now() >= until || ctx.signal.aborted || bot.health <= 0) return ", it did not come within reach";
      const other = aside();
      if (other) return `, cut by the blow of ${other.name ?? "another"} at hand`;
      await bot.lookAt(mob.position.offset(0, (mob.height ?? 1.8) * 0.8, 0), true);
      await sleep(ctx, 50);
    }
  } finally {
    if (raised && !keep) bot.deactivateItem();
  }
}
