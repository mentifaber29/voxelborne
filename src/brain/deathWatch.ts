import { deathLoss, type DeathLoss } from "../body/deathLoss";
import type { BodyEvent } from "../body/events";
import { GATHER_CALL, GATHER_MEALS, GOLD_AT_PORTAL, GOLD_WAY, KIT_EXTRAS, KIT_FOOD, netherKitCheck } from "../body/netherKit";
import { kitAheadOf } from "../body/netherOut";
import type { Observation } from "../body/observe";
import type { Vec3Like } from "../core/worldState";
import { DEATH_MESSAGE_MS, isOwnDeathLine, matchDeaths } from "./deaths";
import { relativeTo } from "./memory/digest";
import { FOOD_NAMES } from "./render";

/**
 * What code knows after a death, kept where the model sees it (phase 5e). The body's death event
 * says where the bot died and what it carried, the respawn where it is now, and the server's death
 * line how it died. What a player drops lies where they died for five minutes (6000 ticks), then
 * it is gone; in lava it burns at once, in the void it is lost (5i: a death by fire outside the lava
 * leaves them lying, src/body/deathLoss.ts). Until then every observation
 * says where the things are, how far, how long they last, and, once the bot is near enough to see
 * the spot, whether any still lie there. Before 5e the model was told once, in the result of the
 * program the death cut short, and gave up with half its time unused (docs/phases/5e.md, part A).
 */

/** Items a player drops lie this long (vanilla: 6000 ticks). */
export const ITEM_LIFETIME_MS = 5 * 60_000;
/** A death stays in the observation this long after its things are gone, so the model learns they are. */
const SHOW_GONE_FOR_MS = 3 * 60_000;
/** Within this of the spot the bot sees the items lying there (the observation lists entities within 32). */
const SEE_SPOT = 16;
/**
 * Right after the respawn the client has not got the entities around yet: d2's first run was told
 * "None lie at the spot" 1 s after its death, 12 blocks from things it then picked up. Seeing the
 * spot empty counts from this long after the death on, and twice, this far apart.
 */
const LOOK_AFTER_DEATH_MS = 10_000;
const LOOK_AGAIN_MS = 2_000;
/** Items lying this close to the spot are the bot's. */
const SPOT_RADIUS = 8;
/** Deaths within this of each other and this long count as one place, again. */
const REPEAT_RADIUS = 8;
const REPEAT_WINDOW_MS = 10 * 60_000;
/** A death this close to where a portal trip arrived in the Nether is a death at the arrival portal (5i). */
const ARRIVAL_RADIUS = 12;

export type { DeathLoss };

export interface DeathRecord {
  /** Epoch ms of the death. */
  at: number;
  position: Vec3Like;
  dimension: string;
  carried: Record<string, number>;
  /** The server's death line, e.g. "EvalBot was slain by Zombie". */
  message?: string;
  respawn?: { position: Vec3Like; dimension: string };
  /** Known from the death line and the lava at the death: what it carried burned in the lava or fell into the void. */
  lost: DeathLoss;
  /** Dead in the lava itself (the body's death event). */
  inLava?: boolean;
  /** Lava next to the death cell: some of what it dropped may have landed in it. */
  lavaBeside?: boolean;
  /** Fire in or beside the death cell. */
  fireBeside?: boolean;
  /** Set once the bot stood near the spot and saw nothing of its things lying there (two looks). */
  seenEmptyAt?: number;
  /** The first of those two looks. */
  emptyLookAt?: number;
}

/**
 * Whether the things are gone at once (src/body/deathLoss.ts, 5i): dead in the lava itself (the
 * death line "tried to swim in lava", or the feet in lava at the death, as after a fall into it),
 * or out of the world. A death by fire outside the lava ("burned to death", "went up in flames")
 * leaves them lying: before 5i "went up in flames" and "walked into fire" counted as burned.
 */
export function lossOf(message: string | undefined, inLava?: boolean): DeathLoss {
  return deathLoss(message, inLava);
}

/** Lava beside the death cell: the drops scatter, and what lands in it burns; the look at the spot tells. */
function lavaBesideLine(record: DeathRecord): string {
  const lava = record.lavaBeside && !record.inLava ? " Lava is beside the spot: what fell into it burned, the rest lies there; near the spot the observation says whether any is left." : "";
  // 5i: n3 went back into the soul fire that had killed it, twice.
  const fire = record.fireBeside && !record.inLava ? " Fire burns at the spot (soul fire on soul sand or soil never goes out): take them from beside it, never standing in it, or put the fire out first (mine the block under it)." : "";
  return lava + fire;
}

/**
 * Bare within a blaze spawner's 16 blocks (5j: in 5i's n3 run 08-48 seven of eleven deaths were
 * blazes within two minutes of a respawn beside the fortress, with no armour and a golden or no
 * sword; r1 run 3 went to the spawner twice with a wooden sword and no armour). A hard line, in
 * every observation while it holds.
 */
/** The blocks a nether fortress is built of. */
const FORTRESS_BLOCKS = new Set(["nether_bricks", "nether_brick_fence", "nether_brick_stairs", "nether_brick_slab"]);

/** Food enough for a fight at a fortress: a few meals. */
const FULL_SET_FOOD = 4;

/**
 * What of the full set for a fortress the bot lacks (5l, the user's rule: no fortress walk without
 * the full set: armour on, a sword, a pickaxe, a shield, food): empty when it has all. The pickaxe
 * since 5l's run D: an 8-high pillar with no pickaxe was no way down, and blazes shot the bot there.
 */
function missingGear(kit: Kit): string[] {
  return [
    kit.armour < 2 ? (kit.armour === 0 ? "no armour" : "one piece of armour") : "",
    kit.sword < 2 ? (kit.swordName ? `only a ${kit.swordName}` : "no sword") : "",
    kit.pickaxe ? "" : "no pickaxe",
    kit.shield ? "" : "no shield",
    kit.food >= FULL_SET_FOOD ? "" : kit.food === 0 ? "no food" : `${kit.food} food`
  ].filter(Boolean);
}

function joined(parts: string[]): string {
  return parts.length <= 1 ? parts.join("") : `${parts.slice(0, -1).join(", ")} and ${parts[parts.length - 1]}`;
}

const FULL_SET = "armour on (two pieces or more), a stone or better sword, a pickaxe, a shield (6 planks and 1 iron ingot) and food";

function spawnerLine(observation: Observation): string {
  const spawner = observation.blocks.find((b) => b.name === "spawner");
  if (!spawner) return fortressLine(observation);
  const kit = kitOf(observation.inventory);
  const inv = observation.inventory;
  const missing = missingGear(kit);
  if (missing.length === 0) {
    // Rods carried and health falling: out of the fight first (5j: 4 rods lost in one death at 3 min).
    const rods = inv.blaze_rod ?? 0;
    if (rods >= 1 && observation.health < 14) return `SPAWNER ${Math.round(spawner.distance)} blocks away, ${rods} blaze rod${rods === 1 ? "" : "s"} carried, health ${Math.round(observation.health)}/20: leave the fight now, behind blocks (out of every blaze's sight, or walled in), and eat until health is full before going on; a death here costs the rods.`;
    return "";
  }
  const planks = Object.entries(inv).filter(([k]) => k.endsWith("_planks")).reduce((n, [, v]) => n + v, 0);
  const craft = !kit.shield && (inv.iron_ingot ?? 0) >= 1 && planks >= 6 ? ` You carry an iron ingot and planks: craft the shield (mc.craft("shield"), a crafting table by you) away from it.` : "";
  return `SPAWNER ${Math.round(spawner.distance)} blocks away, and you have ${joined(missing)}: blazes kill a player at their spawner without the full set. Leave its 16 blocks now, and come back only with ${FULL_SET}.${craft} Do not fetch things lying within its 16 blocks: count them as lost and get the gear new (make it, or the spare kit by the overworld portal).`;
}

/**
 * At a fortress without the full set (5j: after a respawn above the fortress the bot went down into
 * it for a chest with nothing, and a wither skeleton killed it twice; 5l, the user's rule: no
 * fortress walk without armour on, a sword, a shield and food). A hard line like SPAWNER.
 */
function fortressLine(observation: Observation): string {
  const brick = observation.blocks.find((b) => FORTRESS_BLOCKS.has(b.name));
  if (!brick) return "";
  const missing = missingGear(kitOf(observation.inventory));
  if (missing.length === 0) return "";
  return `FORTRESS ${Math.round(brick.distance)} blocks away, and you have ${joined(missing)}: its wither skeletons and blazes kill a player without the full set in seconds. Do not go into it, not for a chest nor for things you left there (count those as lost); come back only with ${FULL_SET}. Get the gear new away from it: make it (a stone sword from 2 cobblestone or blackstone and 1 stick, a stone pickaxe from 3 and 2 sticks, sticks from planks of crimson or warped stems), or the spare kit by the overworld portal.`;
}

/** A nether portal this near in the observation's blocks brings the PORTAL line. */
const PORTAL_LINE_WITHIN = 16;

/**
 * 6a: by a nether portal in the overworld without the full set (r1 R190: back through the portal
 * after a death in the Nether with iron boots, one shield and stone tools, no golden helmet and no
 * food, under its own plan step "Rebuild a complete Nether kit"; piglins shot it down). A hard line
 * like FORTRESS; the body refuses the way in (mc.enterPortal throws missing_kit). 7v: a golden helmet carried counts
 * (the body puts it on at the portal; outside the Nether it wears the iron one), said when the line is there. 11s (the
 * owner's word, 2026-11-27): no golden helmet is part of the set; without one the line says it is the Nether's (GOLD_WAY).
 * 19j: what going back to the work left in the Nether wants carried in (the observation's foodAhead, netherOut.ts), said
 * beside the gate's food and with the full set too: a word, not a refusal (the gate stays the owner's 16).
 */
export function portalLine(observation: Observation): string {
  const portal = observation.blocks.find((b) => b.name === "nether_portal" && b.distance <= PORTAL_LINE_WITHIN);
  if (!portal) return "";
  const ahead = kitAheadOf(observation.foodAhead);
  // 19j2: the gate's meals on the End run's first way in (the observation's netherFoodGate, netherFirstFood.ts).
  const kit = netherKitCheck({ worn: observation.armor, items: observation.inventory }, ahead, observation.netherFoodGate);
  if (kit.missing.length === 0) {
    const more = ahead && kit.food.meals < ahead.need ? ` But ${ahead.words}, and you carry ${kit.food.meals}: get the rest first, in one go by day (mc.gatherFood(): with no meals given it stops at ${GATHER_MEALS}).` : "";
    if (!kit.short.length && !more) return "";
    return `NETHER PORTAL ${Math.round(portal.distance)} blocks away: the full set is there${kit.goldCarried ? ` (${GOLD_AT_PORTAL})` : ""}${kit.short.length ? `; the Nether kit also carries ${KIT_EXTRAS}, and you have ${joined(kit.short)}` : ""}.${more}`;
  }
  return `NETHER PORTAL ${Math.round(portal.distance)} blocks away, and you have ${joined(kit.missing)}: the body does not go into the Nether without the full set (mc.enterPortal throws missing_kit; standing in the portal, the bot steps out). Make first, here in the overworld: ${kit.make.join("; ")}.${kit.goldHelmet ? "" : ` ${GOLD_WAY}`}${kit.short.length ? ` The kit also carries ${KIT_EXTRAS}: you have ${joined(kit.short)}.` : ""}`;
}

/**
 * 6n, the owner's word (2026-11-21): once the bot has all its standard gear, it goes up first and gets its food,
 * rather than fetch a piece or two at a time and go back to the portal again and again. In the overworld, away
 * from a portal (the PORTAL line says it there), with every part of the Nether set but the food: get it now, in
 * one go, before the descent to cast or to the portal. Empty otherwise.
 */
export function netherFoodLine(observation: Pick<Observation, "dimension" | "armor" | "inventory" | "blocks">): string {
  if (observation.dimension !== "overworld") return "";
  if (observation.blocks.some((b) => b.name === "nether_portal" && b.distance <= PORTAL_LINE_WITHIN)) return "";
  const kit = netherKitCheck({ worn: observation.armor, items: observation.inventory });
  // 14s3: the reserve's iron short beside the food leaves the food's line as it was (the PORTAL line and the gate say the iron).
  if (kit.food.short === 0 || kit.missing.length - (kit.iron.short > 0 ? 1 : 0) !== 1) return "";
  const raw = kit.food.raw;
  if (raw >= kit.food.short) return "";
  return `NETHER KIT: all of the full set but the food (${kit.food.meals} of ${KIT_FOOD} meals${raw > 0 ? `, ${raw} raw carried` : ""}). Get it now, all of it in one go, before you go down to cast a portal or to one: ${GATHER_CALL}. Then go down.`;
}

const SWORDS: Record<string, number> = { wooden_sword: 1, golden_sword: 1, stone_sword: 2, iron_sword: 3, diamond_sword: 4, netherite_sword: 5 };
const PLAIN_BLOCKS = /^(cobblestone|cobbled_deepslate|netherrack|blackstone|dirt|stone|andesite|diorite|granite|tuff|basalt|deepslate)$/;

interface Kit {
  armour: number;
  gold: boolean;
  shield: number;
  sword: number;
  swordName?: string;
  food: number;
  blocks: number;
  /** Pickaxes carried (5l, the user's rule: always one; the way down from a pillar, out of a wall). */
  pickaxe: number;
}

/**
 * The parts of an inventory (worn armour included) that the way through the Nether needs. 11k: no bow and no arrows
 * (the Nether is done without them, the owner's choice; and the End needs no count of arrows, the owner's word of
 * 2026-11-26): a death with them asks for neither back before the portal.
 */
function kitOf(items: Record<string, number>): Kit {
  const kit: Kit = { armour: 0, gold: false, shield: 0, sword: 0, food: 0, blocks: 0, pickaxe: 0 };
  for (const [name, count] of Object.entries(items)) {
    if (/_(helmet|chestplate|leggings|boots)$/.test(name)) {
      kit.armour += count;
      if (name.startsWith("golden_")) kit.gold = true;
    }
    const tier = SWORDS[name] ?? 0;
    if (tier > kit.sword) {
      kit.sword = tier;
      kit.swordName = name;
    }
    if (FOOD_NAMES.test(name) && name !== "rotten_flesh") kit.food += count;
    if (PLAIN_BLOCKS.test(name)) kit.blocks += count;
    if (name === "shield") kit.shield += count;
    if (name.endsWith("_pickaxe")) kit.pickaxe += count;
  }
  return kit;
}

const pos = (p: Vec3Like): string => `(${Math.floor(p.x)}, ${Math.floor(p.y)}, ${Math.floor(p.z)})`;

/**
 * After a fall the things lie at the foot of the drop (5i: r1 run 2 was thrown down 46 blocks in the
 * Nether, went back down for its things and died in the lava there).
 */
function fallLine(record: DeathRecord): string {
  if (!record.message || !/fell from a high place|doomed to fall|hit the ground too hard|fell off|fell while/i.test(record.message)) return "";
  return " A fall: they lie at the foot of the drop. Get down there another way than over the same edge, and look for lava there before you step in.";
}

function duration(ms: number): string {
  const s = Math.max(0, Math.round(ms / 1000));
  return s < 90 ? `${s} s` : `${Math.floor(s / 60)} min ${s % 60} s`;
}

function items(carried: Record<string, number>, max = 10): string {
  const entries = Object.entries(carried).sort((a, b) => b[1] - a[1]);
  const shown = entries.slice(0, max).map(([n, c]) => `${n} ${c}`).join(", ");
  return entries.length > max ? `${shown} and ${entries.length - max} more kinds` : shown || "nothing";
}

/** Where a death's things stand now. */
export type DeathState = { kind: "lying"; leftMs: number } | { kind: "burned" | "void" | "expired" | "not_there" | "back" };

/** The bot carries again most of what it died with: it picked its things up. */
function carriedAgain(carried: Record<string, number>, inventory: Record<string, number>): boolean {
  const kinds = Object.entries(carried);
  if (kinds.length === 0) return false;
  const back = kinds.filter(([name, count]) => (inventory[name] ?? 0) >= count).length;
  return back >= Math.ceil(kinds.length * 0.8);
}

export class DeathWatch {
  private cursor: number;
  private readonly records: DeathRecord[] = [];
  /** Where portal trips arrived in the Nether, the latest last. */
  private readonly arrivals: Vec3Like[] = [];
  private pendingLines: Array<Extract<BodyEvent, { type: "chat" }>> = [];

  constructor(
    private readonly body: { eventCursor(): number; eventsSince(cursor: number): BodyEvent[]; username?(): string },
    private readonly now: () => number = Date.now
  ) {
    this.cursor = body.eventCursor();
  }

  /** Reads the body's events since the last call. */
  sync(): void {
    const events = this.body.eventsSince(this.cursor);
    this.cursor = this.body.eventCursor();
    if (events.length === 0) return;
    const { deaths, unused } = matchDeaths(events, this.body.username?.(), this.pendingLines);
    this.pendingLines = unused.filter((l) => this.now() - l.t <= 10_000);
    let d = 0;
    for (let i = 0; i < events.length; i++) {
      const e = events[i];
      if (e.type === "death") {
        const seen = deaths[d++];
        const respawn = events.slice(i + 1).find((x) => x.type === "respawn");
        this.records.push({
          at: e.t,
          position: e.position,
          dimension: e.dimension,
          carried: { ...e.carried },
          ...(seen?.message ? { message: seen.message } : {}),
          ...(respawn && respawn.type === "respawn" ? { respawn: { position: respawn.position, dimension: respawn.dimension } } : {}),
          ...(e.inLava ? { inLava: true } : {}),
          ...(e.lavaBeside ? { lavaBeside: true } : {}),
          ...(e.fireBeside ? { fireBeside: true } : {}),
          lost: lossOf(seen?.message, e.inLava)
        });
      } else if (e.type === "dimension") {
        if (e.to === "the_nether" && !this.arrivals.some((a) => relativeTo(a, e.position).distance <= ARRIVAL_RADIUS)) this.arrivals.push(e.position);
      } else if (e.type === "respawn") {
        const last = this.records[this.records.length - 1];
        if (last && !last.respawn) last.respawn = { position: e.position, dimension: e.dimension };
      } else if (e.type === "chat") {
        // A death line that came in a later read than its death: the death learns how it happened.
        const last = this.records[this.records.length - 1];
        const name = this.body.username?.();
        if (last && !last.message && name && isOwnDeathLine(e, name) && Math.abs(e.t - last.at) <= DEATH_MESSAGE_MS) {
          last.message = e.message;
          last.lost = lossOf(e.message, last.inLava);
        }
      }
    }
  }

  /** Every death seen, oldest first. */
  all(): readonly DeathRecord[] {
    this.sync();
    return this.records;
  }

  /** The deaths since `t` (epoch ms). */
  since(t: number): DeathRecord[] {
    return this.all().filter((r) => r.at >= t);
  }

  latest(): DeathRecord | null {
    const all = this.all();
    return all[all.length - 1] ?? null;
  }

  /** Where this death's things stand now; `observation` lets the bot look at the spot when near. */
  state(record: DeathRecord, observation?: Observation): DeathState {
    if (record.lost) return { kind: record.lost };
    if (observation && carriedAgain(record.carried, observation.inventory)) return { kind: "back" };
    const left = record.at + ITEM_LIFETIME_MS - this.now();
    if (left <= 0) return { kind: "expired" };
    if (observation && observation.dimension === record.dimension && Object.keys(record.carried).length > 0) {
      const near = relativeTo(observation.position, record.position).distance <= SEE_SPOT;
      const looking = this.now() - record.at >= LOOK_AFTER_DEATH_MS;
      if (near && looking) {
        const lying = observation.entities.some((e) => e.name === "item" && relativeTo(e.position, record.position).distance <= SPOT_RADIUS);
        if (!lying) {
          record.emptyLookAt ??= this.now();
          if (record.seenEmptyAt === undefined && this.now() - record.emptyLookAt >= LOOK_AGAIN_MS) record.seenEmptyAt = this.now();
        } else {
          delete record.emptyLookAt;
          delete record.seenEmptyAt;
        }
      }
      if (record.seenEmptyAt !== undefined) return { kind: "not_there" };
    }
    return { kind: "lying", leftMs: left };
  }

  /**
   * The lines for the observation: the latest death, while its things last and for a while after,
   * and an earlier one whose things still lie there (n3's second run died four times within five
   * minutes, and its gear lay at the first spot while the latest death had little on it); empty
   * when there is none to tell.
   */
  line(observation: Observation): string {
    this.noteSpawners(observation);
    const all = this.all();
    const lines: string[] = [];
    for (let i = all.length - 1; i >= 0 && lines.length < 3; i--) {
      const record = all[i];
      if (this.now() - record.at > ITEM_LIFETIME_MS + SHOW_GONE_FOR_MS) break;
      const latest = i === all.length - 1;
      if (!latest && this.state(record, observation).kind !== "lying") continue;
      const text = this.recordLine(record, observation);
      if (text) lines.push(text);
    }
    const loads = this.stationLoadsLine(observation);
    if (loads) lines.push(loads);
    const kit = this.kitLine(observation);
    if (kit) lines.push(kit);
    const bare = this.bareAmongLine(observation);
    if (bare) lines.unshift(bare);
    return lines.join("\n");
  }

  /**
   * 7x: what the bot had in a furnace when it died (the model's smelt it cut, a load left behind; cook.ts): a furnace
   * keeps it (it does not vanish as dropped things do), and the body does not fetch it from the respawn far off.
   */
  stationLoadsLine(observation: Observation): string {
    if (!this.latest()) return "";
    const left = (observation.stationLoads ?? []).filter((l) => l.death);
    if (left.length === 0) return "";
    const where = (l: { position: Vec3Like; dimension: string }): string => (l.dimension === observation.dimension ? `${pos(l.position)}, ${relativeTo(observation.position, l.position).text} from here` : `${pos(l.position)} in ${l.dimension}`);
    const what = left.map((l) => `${l.text} in the ${l.kind} at ${where(l)}`).join("; ");
    return `Left in a station when you died: ${what}. A furnace keeps them (they do not vanish as dropped things do); the body does not fetch them after a death: go back for them yourself when the way is safe, or go on without them.`;
  }

  /**
   * Respawned with nothing among hostile mobs (5j: an n3 run respawned bare beside the fortress
   * among piglins, its golden helmet lost with the first death, and died eight times in 2.5
   * minutes, each time sent back to its things among them). First in the places line.
   */
  bareAmongLine(observation: Observation): string {
    const latest = this.latest();
    if (!latest?.respawn || this.now() - latest.at > 5 * 60_000) return "";
    const kit = kitOf(observation.inventory);
    if (kit.sword >= 2 || kit.armour >= 2) return "";
    const near = observation.entities.filter((e) => e.kind === "hostile" && e.distance <= 16);
    if (near.length === 0) return "";
    const names = [...new Set(near.map((e) => e.name))].join(", ");
    const gold = near.some((e) => e.name === "piglin") && !Object.keys(observation.inventory).some((k) => k.startsWith("golden_") && /(helmet|chestplate|leggings|boots)$/.test(k)) ? " (no gold worn: piglins attack on sight)" : "";
    return `BARE AMONG ${near.length} hostile mob${near.length === 1 ? "" : "s"} (${names}) after the respawn${gold}: get away from them first, 30 blocks or more, out of their sight; do not go back to your things while they stand there, and fight none of them bare. Arm (a sword, armour) away from them, then come back.`;
  }

  /**
   * Back in the overworld after deaths in the Nether: what of the kit it died with it lacks now
   * (5i: r1 run 3 lost its iron kit in the lava at 6 minutes, went back through the portal three
   * times with a wooden or stone sword, no armour and no food, and died there three times more).
   * Shown in every overworld observation until it carries that much again.
   */
  kitLine(observation: Observation): string {
    if (observation.dimension === "the_nether") return spawnerLine(observation);
    if (observation.dimension !== "overworld") return "";
    const portal = portalLine(observation);
    const kit = this.overworldKitLine(observation);
    return [portal, kit].filter(Boolean).join("\n");
  }

  private overworldKitLine(observation: Observation): string {
    const nether = this.records.filter((r) => r.dimension === "the_nether" && Object.keys(r.carried).length > 0);
    if (nether.length === 0) return this.fightKitLine(observation);
    const then = nether.map((r) => kitOf(r.carried)).reduce((a, b) => ({
      armour: Math.max(a.armour, b.armour),
      gold: a.gold || b.gold,
      shield: Math.max(a.shield, b.shield),
      sword: b.sword > a.sword ? b.sword : a.sword,
      swordName: b.sword > a.sword ? b.swordName : a.swordName,
      food: Math.max(a.food, b.food),
      blocks: Math.max(a.blocks, b.blocks),
      pickaxe: Math.max(a.pickaxe, b.pickaxe)
    }));
    const now = kitOf(observation.inventory);
    const missing: string[] = [];
    if (now.sword < then.sword) missing.push(`${/^[aeiou]/.test(then.swordName ?? "") ? "an" : "a"} ${then.swordName} or as good (you carry ${now.swordName ?? "no sword"})`);
    if (now.armour < Math.min(then.armour, 4)) missing.push(`armour (${then.armour} pieces then, ${now.armour} now)`);
    // 11s (the owner's word, 2026-11-27): no golden piece got here: the helmet is made in the Nether (its status line).
    // 6n: the food in one go at the surface (mc.gatherFood), not a piece at a time.
    if (now.food < Math.min(then.food, KIT_FOOD)) missing.push(`food (${then.food} then, ${now.food} now: mc.gatherFood() at the surface by day gets it in one go)`);
    if (now.blocks < Math.min(then.blocks, 32)) missing.push(`blocks to build and cover lava with (${then.blocks} then, ${now.blocks} now)`);
    // 5l: always one, whatever the bot died with (the way down from a pillar, out of a wall).
    if (now.pickaxe === 0) missing.push("a pickaxe (always carry one: the way down from a pillar, out of walls)");
    if (missing.length === 0) return "";
    const deaths = nether.length === 1 ? "You died in the Nether" : `You died ${nether.length} times in the Nether`;
    return `KIT: ${deaths}, with more than you carry now. Missing: ${missing.join("; ")}. Get these here in the overworld before you go back through the portal to go on with the task: what killed you there kills you again with less. Go in with less only for a quick fetch of your things lying near the arrival portal.`;
  }

  /**
   * After an overworld death whose things are gone (5i: r1 run 4 burned its whole kit in its own
   * lava at 1.8 minutes, before the Nether): the sword and armour it had, while it has less.
   */
  private fightKitLine(observation: Observation): string {
    const gone = this.records.filter((r) => r.dimension === "overworld" && Object.keys(r.carried).length > 0 && ["burned", "void", "expired", "not_there"].includes(this.state(r, observation).kind));
    if (gone.length === 0) return "";
    const then = kitOf(gone.reduce((best, r) => (kitOf(r.carried).armour + kitOf(r.carried).sword > kitOf(best).armour + kitOf(best).sword ? r.carried : best), gone[0].carried));
    const now = kitOf(observation.inventory);
    const missing: string[] = [];
    if (now.sword < then.sword) missing.push(`${/^[aeiou]/.test(then.swordName ?? "") ? "an" : "a"} ${then.swordName} or as good (you carry ${now.swordName ?? "no sword"})`);
    if (now.armour < Math.min(then.armour, 4)) missing.push(`armour (${then.armour} pieces then, ${now.armour} now)`);
    if (missing.length === 0) return "";
    return `KIT: what you died with is gone, and you carry less. Missing: ${missing.join("; ")}. Get them back before you go where it is dangerous (the Nether, caves, the night): with less, the next fight there is lost.`;
  }

  /** Blaze spawners and fortress blocks the observations showed (the Nether), for the things' line. */
  private readonly spawners: Vec3Like[] = [];
  private readonly fortress: Vec3Like[] = [];

  private noteSpawners(observation: Observation): void {
    if (observation.dimension !== "the_nether") return;
    for (const b of observation.blocks) {
      if (!b.nearest) continue;
      const list = b.name === "spawner" ? this.spawners : FORTRESS_BLOCKS.has(b.name) ? this.fortress : null;
      if (!list) continue;
      // One point in each 8 blocks is enough to say "by the fortress".
      if (!list.some((s) => relativeTo(s, b.nearest!).distance <= 8)) list.push({ ...b.nearest });
      if (list.length > 64) list.shift();
    }
  }

  /**
   * Things that lie in or by a fortress (within 16 of its blocks or of a spawner): lost (5l, the
   * user's rule: too dangerous to fetch and carry on with partial protection; new gear instead. In
   * the 5j review runs, after each first death at a spawner, the model sent the bot back for them
   * and it died again: 7 of the 11 blaze deaths were bare).
   */
  private fortressThingsLine(record: DeathRecord): string {
    if (record.dimension !== "the_nether") return "";
    const spawner = this.spawners.find((s) => relativeTo(s, record.position).distance <= 16);
    const fort = spawner ?? this.fortress.find((s) => relativeTo(s, record.position).distance <= 16);
    if (!fort) return "";
    const where = spawner ? `${Math.round(relativeTo(spawner, record.position).distance)} blocks from the blaze spawner at ${pos(spawner)}` : "in or by the fortress";
    return ` They lie ${where}: count them as lost, and do not go back for them (too dangerous to fetch with less than the full set). Come back to the fortress only with ${FULL_SET}, made or fetched new away from it (the spare kit by the overworld portal).`;
  }

  private recordLine(record: DeathRecord, observation: Observation): string {
    if (Object.keys(record.carried).length === 0) return "";
    const age = this.now() - record.at;
    if (age > ITEM_LIFETIME_MS + SHOW_GONE_FOR_MS) return "";
    const state = this.state(record, observation);
    // In or by a fortress the things are lost, also when the bot carries the same again (a kit given
    // anew at the respawn, 5l's rekitOnRespawn, reads as the things back).
    const lost = state.kind === "lying" || state.kind === "back" ? this.fortressThingsLine(record) : "";
    if (lost && age <= ITEM_LIFETIME_MS) {
      const at = observation.dimension === record.dimension ? `${pos(record.position)}, ${relativeTo(observation.position, record.position).text} from here` : pos(record.position);
      return `Your things from the death ${duration(age)} ago at ${at}: ${items(record.carried)}.${lost}`;
    }
    if (state.kind === "back") return "";
    const where =
      observation.dimension === record.dimension ? `${pos(record.position)}, ${relativeTo(observation.position, record.position).text} from here` : `${pos(record.position)} in ${record.dimension} (you are in ${observation.dimension})`;
    const head = `Your things from the death ${duration(age)} ago at ${where}: ${items(record.carried)}.`;
    // Deaths at about the same place, again and again: the way back there is what kills the bot (5f:
    // r1 drowned 12 times in one water-filled shaft, going back each time for what lay there; 5e's n2
    // and n3 died 8 and 10 times in one corridor).
    const here = this.records.filter((r) => r.dimension === record.dimension && this.now() - r.at <= REPEAT_WINDOW_MS && relativeTo(r.position, record.position).distance <= REPEAT_RADIUS).length;
    const again = (here >= 2 ? ` You died ${here} times there in the last ${Math.round(REPEAT_WINDOW_MS / 60_000)} minutes${record.message ? ` (${record.message})` : ""}: going back there the same way kills you again. Leave the things, or come another way (another side, full health, the danger dealt with first).` : "") + this.arrivalLine(record);
    switch (state.kind) {
      case "lying": {
        if (again) return `${head} They lie there for about ${duration(state.leftMs)} more.${again}${lavaBesideLine(record)}${fallLine(record)}`;
        return `${head} They lie there for about ${duration(state.leftMs)} more (5 min after the death they are gone). Go back for them while they last when the way is short and safe (helpers.pickUpAround(${pos(record.position)}) walks over them), or go on without them: the respawn is a fresh start.${lavaBesideLine(record)}${fallLine(record)}`;
      }
      case "burned":
        return `${head} They burned in the lava there (${record.message ?? "died in lava"}): gone, do not go back for them. Rebuild what you lost, or take spares from your base.`;
      case "void":
        return `${head} They fell into the void: gone. Rebuild what you lost, or take spares from your base.`;
      case "expired":
        return `${head} Gone: 5 minutes have passed. Rebuild what you lost, or take spares from your base.`;
      case "not_there":
        return `${head} None lie at the spot now (picked up, burned or taken). What you do not carry again, rebuild or take from your base.`;
    }
  }

  /**
   * A death near the portal the bot arrived through in the Nether (5i: in 5g's r1 three deaths at a
   * lava-ringed arrival with piglins and hoglins round it, each after coming back through it unarmed).
   */
  private arrivalLine(record: DeathRecord): string {
    if (record.dimension !== "the_nether") return "";
    const portal = this.arrivals.find((a) => relativeTo(a, record.position).distance <= ARRIVAL_RADIUS);
    if (!portal) return "";
    const there = this.records.filter((r) => r.dimension === "the_nether" && relativeTo(r.position, portal).distance <= ARRIVAL_RADIUS).length;
    const count = there >= 2 ? `${there} deaths` : "a death";
    return ` That is ${count} at the arrival portal at ${pos(portal)}: its other end leads back to it. Come back through it only armed and armoured, a golden piece worn if you carry one (piglins), with stone or netherrack to cover lava, and leave the portal at once; or build a new portal in the overworld 200 blocks or more from the old one: it leads to another place in the Nether.`;
  }

  /**
   * For the give-up rule: the latest death in words with numbers, and the things of an earlier one
   * when the latest had nothing on it (n3's second run was told "your things (nothing) lie at ...").
   */
  summary(observation?: Observation): string {
    const latest = this.latest();
    if (!latest) return "";
    const how = latest.message ? ` (${latest.message})` : "";
    const died = `You died ${duration(this.now() - latest.at)} ago${how}`;
    if (Object.keys(latest.carried).length > 0) return `${died}; ${this.thingsText(latest, observation)}.`;
    const earlier = [...this.all()].reverse().find((r) => Object.keys(r.carried).length > 0 && this.state(r, observation).kind === "lying");
    return earlier ? `${died}, carrying nothing; from the death ${duration(this.now() - earlier.at)} ago, ${this.thingsText(earlier, observation)}.` : `${died}, carrying nothing.`;
  }

  private thingsText(record: DeathRecord, observation?: Observation): string {
    const state = this.state(record, observation);
    return (
      state.kind === "lying" ? `your things (${items(record.carried, 6)}) lie at ${pos(record.position)} for about ${duration(state.leftMs)} more` :
      state.kind === "burned" ? "your things burned in the lava" :
      state.kind === "void" ? "your things fell into the void" :
      state.kind === "expired" ? "your things are gone (5 minutes passed)" :
      state.kind === "back" ? "you carry your things again" :
      "none of your things lie at the spot any more"
    );
  }
}
