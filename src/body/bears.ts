// Round 7o: polar bears (z1v-s6b on the line d6432ed, 29.2 to 29.5 min: "slain by Polar Bear"). mc.gatherFood({meals:
// 24}) walked 740 blocks over 22 legs on the ice of a frozen ocean, and its last leg ended among seven polar bears, two of
// them 6.4 and 7.9 blocks off, which the body saw as animals. 3 s later an adult hit the bot from a block; the defend
// reflex fought it with a stone sword and its chase went south toward a second family, whose adult came from 19 blocks;
// 20 to 8 in 3.4 s; the flight ran 29 blocks in 12 s (its last leg 2.4 a second) and a bear caught it there: dead.
//
// The game's polar bear: an adult with a cub within its box grown 8 across and 4 up and down takes a player within 10 as
// its target (half its follow range of 20) and keeps it while within 10 and seen; hurt, it fights back within 20; a cub
// hurt sets every adult within 20 on whoever hurt it. 30 health, 6 a blow (4 on easy, 9 on hard) once a second; at 1.25
// times its speed of 0.25 it runs about 4.3 a second, and a sprint's 5.6 is only just more (the pathfinder's flight made
// 2.4 to 4.5 in the death). Its reach ends at its own height (1.4) and it climbs nothing: a pillar 2 high is out of it.
//
// So: an adult with a cub near is hostile to the body's eyes (observe.ts) and its cub is shown as one (render.ts); walks
// keep BEAR_CLEAR from a family where they can (nav.ts's step cost, bearStepCost); the gathering holds within BEAR_CLEAR
// of an angry adult (gearDanger.ts) and its legs pass no family within BEAR_CLEAR (gatherFood.ts's leg choice); the
// reflexes never fight a bear, walk off from an adult about its cub within KEEP_CLEAR before it comes, and against one
// coming at the bot go up a pillar out of its reach where one can go up, else away (bearAnswer.ts).
// Pure but for what reads `bot.entities`.
import type { Bot } from "mineflayer";
import type { Entity } from "prismarine-entity";

/** An animal's baby flag in the metadata (index 16 in 1.21). */
const BABY = 16;
/** Vanilla: the cub within the adult's box grown 8 across (its half width 0.7 on top) and 4 up and down. */
export const CUB_NEAR = 8.7;
export const CUB_NEAR_DY = 4;
/** Vanilla: such an adult takes a player within this as its target (half its follow range of 20). */
export const BEAR_REACH = 10;
/** Walks, the gathering's legs and the gathering keep this far from a bear family (an angry adult) where they can. */
export const BEAR_CLEAR = 16;
/** The reflexes walk off from an adult about its cub nearer than this (its 10 and a margin), before it comes. */
export const KEEP_CLEAR = 12;
/** One this near (or an angry one within KEEP_CLEAR, or one that just hit the bot) is coming: the pillar, else away. */
export const BEAR_AT_HAND = 6;
/** What a step within BEAR_CLEAR of a family member costs a walk (nav.ts): round them where that is not much longer. */
export const BEAR_STEP_COST = 2;

type Mob = Pick<Entity, "name" | "metadata" | "position">;

/** A polar bear cub (its baby flag set). */
export function isPolarCub(entity: Pick<Entity, "name" | "metadata">): boolean {
  return entity.name === "polar_bear" && (entity.metadata as unknown[] | undefined)?.[BABY] === true;
}

/** Whether `cub` is within an adult's reach for its cub rule: CUB_NEAR across, CUB_NEAR_DY up or down. */
function cubBy(adult: { x: number; y: number; z: number }, cub: { x: number; y: number; z: number }): boolean {
  return Math.hypot(cub.x - adult.x, cub.z - adult.z) <= CUB_NEAR && Math.abs(cub.y - adult.y) <= CUB_NEAR_DY;
}

/** An adult polar bear with a cub near (vanilla's: it takes a player within BEAR_REACH as its target). */
export function bearWithCub(entities: Iterable<Mob>, bear: Mob): boolean {
  if (bear.name !== "polar_bear" || isPolarCub(bear) || !bear.position) return false;
  for (const e of entities) {
    if (e === bear || !e.position || !isPolarCub(e)) continue;
    if (cubBy(bear.position, e.position)) return true;
  }
  return false;
}

/** The bot's: an adult polar bear with a cub near. */
export function withCub(bot: Bot, entity: Entity): boolean {
  return entity.name === "polar_bear" && bearWithCub(Object.values(bot.entities), entity);
}

export interface FamilyMember {
  id: number;
  x: number;
  y: number;
  z: number;
  cub: boolean;
}

/** The members of the bear families among `entities` (an adult with a cub near, and the cubs by one) within `within` of `from`. Pure. */
export function familyMembers(entities: ReadonlyArray<Mob & { id: number }>, from: { x: number; y: number; z: number }, within: number): FamilyMember[] {
  const bears = entities.filter((e) => e.name === "polar_bear" && e.position);
  const cubs = bears.filter((e) => isPolarCub(e));
  if (cubs.length === 0) return [];
  const adults = bears.filter((e) => !isPolarCub(e));
  const out: FamilyMember[] = [];
  for (const b of bears) {
    const p = b.position;
    if (Math.hypot(p.x - from.x, p.z - from.z) > within) continue;
    const cub = isPolarCub(b);
    const kin = cub ? adults.some((a) => cubBy(a.position, p)) : cubs.some((c) => cubBy(p, c.position));
    if (kin) out.push({ id: b.id, x: p.x, y: p.y, z: p.z, cub });
  }
  return out;
}

/** The bot's bear families within `within`. */
export function bearFamilies(bot: Bot, within: number): FamilyMember[] {
  if (!bot.entity) return [];
  return familyMembers(Object.values(bot.entities) as Array<Mob & { id: number }>, bot.entity.position, within);
}

/**
 * The headings (the compass index, 0 north, clockwise) whose way `leg` long from `here` comes within `clear` of a member,
 * nearer than it is now (a way off from one the bot stands near is open). Pure.
 */
export function headingsTowardBears(here: { x: number; z: number }, members: ReadonlyArray<{ x: number; z: number }>, leg: number, clear = BEAR_CLEAR): Set<number> {
  const out = new Set<number>();
  for (let i = 0; i < 8; i++) {
    const a = (i * Math.PI) / 4;
    const vx = Math.sin(a);
    const vz = -Math.cos(a);
    for (const m of members) {
      const now = Math.hypot(m.x - here.x, m.z - here.z);
      const t = Math.max(0, Math.min(leg, (m.x - here.x) * vx + (m.z - here.z) * vz));
      const d = Math.hypot(here.x + vx * t - m.x, here.z + vz * t - m.z);
      if (d < clear && d < now - 0.5) {
        out.add(i);
        break;
      }
    }
  }
  return out;
}

/** Whether a point is clear of every member: BEAR_CLEAR across (or more than 8 up or down). */
export function clearOfBears(p: { x: number; y?: number; z: number }, members: ReadonlyArray<{ x: number; y: number; z: number }>, clear = BEAR_CLEAR): boolean {
  return !members.some((m) => (p.y === undefined || Math.abs(p.y - m.y) <= 8) && Math.hypot(p.x - m.x, p.z - m.z) < clear);
}

const stepCache = new WeakMap<Bot, { at: number; members: FamilyMember[] }>();

/**
 * nav.ts's step rule: a step within BEAR_CLEAR of a family member (looked up again every half second) costs
 * BEAR_STEP_COST, so a walk goes round them where that is not much longer; none about, 0.
 */
export function bearStepCost(bot: Bot): (block: { position?: { x: number; y: number; z: number } }) => number {
  return (block) => {
    const p = block.position;
    if (!p) return 0;
    const now = Date.now();
    let cached = stepCache.get(bot);
    if (!cached || now - cached.at > 500) {
      cached = { at: now, members: bearFamilies(bot, 96) };
      stepCache.set(bot, cached);
    }
    if (cached.members.length === 0) return 0;
    return clearOfBears({ x: p.x + 0.5, y: p.y, z: p.z + 0.5 }, cached.members) ? 0 : BEAR_STEP_COST;
  };
}
