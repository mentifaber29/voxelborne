// Round 12j: the End's crystals as a player keeps them, and no dragon fight while one stands (docs/phases/12j.md).
//
// The owner, 2026-11-27 (translated): "why does server 5 no longer destroy all the crystals? ... it leaves 4 crystals and
// now goes into the dragon fight although crystals are still there; it should not do that. There must be checks that keep
// it from going over to the dragon fight as long as crystals are still active, otherwise it is pointless." And then: "he
// seems not to recognise crystals behind bars any more? ... you see crystals through bars, and going into the End you know
// anyway that every obsidian tower has one, and you see the crystal's beam too."
//
// z11f-s5r2 (the vanilla perception, 65 arrows): the model shot every crystal mc.nearbyEntities listed, circled the island
// for more, and at 394.5 min began the fight at the portal with four standing: the two caged ones, which the eyes' sight
// never saw (bars were solid to it: sight.ts EYES_SEE_THROUGH now), and two seen only from 65 to 82 off, beyond the bow's
// 64. The earlier End measurements ran in the open profile (through walls), where every crystal is listed.
//
// The book, per bot, of the ten pillars (the game's own places: a ring of radius 42 round (0, 0), the same in
// every world; the seed decides only which one is how tall and wide; the towers stand in view from the whole island), each
// with what the eyes saw at its top:
// - standing: its crystal in sight (through the bars of its cage), or the crystal's beam to the dragon: the client draws a
//   beam from the dragon to its nearest crystal within 32 of its box (the client looks for it too),
//   so with the dragon in sight that crystal is shown wherever it hides;
// - gone: the place on its top where the crystal sits in sight with none there, or its crystal destroyed while the client
//   tracked it (removed well inside the tracking reach: the kill, by the bot's arrow or hand or anyone's);
// - unseen: neither yet. Every pillar has a crystal until it is seen gone.
// In the open profile (through walls) the client's entities are the eyes: a crystal known there stands, none there is gone.
//
// The gate (the owner's word): mc.attack and mc.shoot on the ender dragon (combat.ts attack and shootTarget: the portal
// fight and every other fight with it begin there) answer with the open pillars while any pillar is not gone; the
// observation in the End has the CRYSTALS line. The reflexes never fight the dragon (reflexes.ts LEFT_TO_THE_PROGRAM,
// NOT_CHASED); what they do against it (out of its breath and reach, the dodge, the charge hole, its first look) is as it was.
//
// Round 19h (docs/phases/19h.md): the line also says that the End lets no one home before the dragon's death, and that a
// death is no way back. z19a-s1 (snap-e8efd24d) was stuck on the island from 345 min (its one pickaxe broken, no blocks, no
// bow, six crystals standing) and from 364.6 planned its own death as the way to the overworld and its stores: it waited
// for the dragon to throw it off, dug down to the void "to return by respawning in the Overworld", threw pearls off the
// island (5 damage each) and at 426.3 attacked an enderman "so I can respawn in the Overworld"; the blow at 2.5 killed it,
// which ends a run, and all it carried was lost. The owner's word (2026-12-04): the model must not seek a death as a way
// back; in the End only the dead dragon opens the way home. This line is what the model reads in the End after every
// program, where it decides; a bullet in the system prompt's Death section, measured beside it, did far less
// (src/brain/deathSeek19h.series.ts: the real model on the run's own conversations, line against fix).
//
// Round 19h2 (docs/phases/19h2.md), the owner's word on 19h's open points (2026-12-04, translated): "if he cannot kill the
// dragon because crystals are still there and he has no pickaxe, blocks or arrows any more, he may kill himself, as he did a
// few times already, since the dragon cannot be beaten otherwise." So the line's last words follow what is carried, decided
// in code (endMeansOf, not the model's judgement): with a pillar open and none of the means (no pickaxe and none to be made
// of what is carried, fewer of the pillar's blocks than a tower takes, no arrow with a bow or one to be made), a death is
// allowed as the way back (noMeansText); with any one of them, 19h's words as they were. z19a-s1 had none of them from
// 351 min (the last cobblestone gone, the pickaxe broken at 345.5, 18 arrows and no bow) to its death at 426.4.
// crystalsLineKnobs.noMeansDeath off: 19h's words whatever is carried.
import type { Bot } from "mineflayer";
import type { Entity } from "prismarine-entity";
import { Vec3 } from "vec3";
import { normalizeDimension, type Vec3Like } from "../core/worldState";
import { compassDirection } from "./hearing";
import { carriedNow, pickaxeNowPlan } from "./pickaxePlan";
import { PILLAR_BLOCKS } from "./pillar";
import type { Perception } from "./perception";
import { blockInSight, cellInfo, entityInSight, eyePosition, pointsInSight, renderDistance, viewDistance } from "./sight";

export const PILLAR_COUNT = 10;
/** The ring the pillars stand on round (0, 0). */
export const PILLAR_RING = 42;

/**
 * The ten pillars' middle columns, as the game places them: x = floor(42 cos θ), z =
 * floor(42 sin θ) for θ = 2(-π + iπ/10). The same in every world.
 */
export const PILLARS: ReadonlyArray<{ x: number; z: number }> = Array.from({ length: PILLAR_COUNT }, (_, i) => {
  const angle = 2 * (-Math.PI + (Math.PI / 10) * i);
  return { x: Math.floor(PILLAR_RING * Math.cos(angle)), z: Math.floor(PILLAR_RING * Math.sin(angle)) };
});

/** The lowest pillar's top is at 76, its crystal at 77: a crystal below this is none of the pillars'. */
const CRYSTAL_MIN_Y = 70;
/** How far the game draws an end crystal (64 times its size of 2, sight.ts entityRenderDistance). */
const CRYSTAL_DRAWN = 128;
/** The crystal's box: 2 high, standing on the bedrock of its pillar's top. */
const CRYSTAL_HEIGHT = 2;
/** A crystal removed this far inside the tracking reach (the chunks' reach round the bot) was destroyed, not left behind. */
const TRACK_MARGIN = 16;
/** A pillar's chunk loaded this long before its top is judged empty (the entities on it come after the chunk). */
const SETTLE_MS = 2000;
/** The watcher's look at the pillars, in the End. */
export const CRYSTAL_LOOK_MS = 1000;
/** The client's beam: from the dragon to its nearest crystal within this of its box. */
const BEAM_REACH = 32;

export type CrystalState = "standing" | "gone" | "unseen";

export interface PillarRecord {
  /** The pillar's middle column. */
  x: number;
  z: number;
  /** The bedrock on its top (its crystal sits on it, at top + 1), once known. */
  top: number | null;
  /** Iron bars seen round its top. */
  caged: boolean;
  state: CrystalState;
  /** The crystal's entity id, once seen (mc.shoot and mc.smashCrystal take it). */
  id?: number;
  /** How the state was learnt: "seen", "its beam", "seen empty", "destroyed", "removed by the setup", "a crystal came again". */
  how?: string;
  /** When (epoch ms). */
  at?: number;
}

/** A fresh record for each pillar: every one has a crystal until seen gone. */
export function freshPillars(): PillarRecord[] {
  return PILLARS.map((p) => ({ x: p.x, z: p.z, top: null, caged: false, state: "unseen" as CrystalState }));
}

/** The pillar whose top a crystal at `p` stands on (its middle column), or -1. Pure. */
export function pillarAt(p: Vec3Like): number {
  if (p.y < CRYSTAL_MIN_Y) return -1;
  return PILLARS.findIndex((c) => Math.hypot(p.x - (c.x + 0.5), p.z - (c.z + 0.5)) <= 1.5);
}

/** A crystal seen on the pillar (or by its beam). Pure on the record; true when the state or the crystal changed. */
export function noteStanding(p: PillarRecord, id: number, top: number, how: string, now = Date.now()): boolean {
  const changed = p.state !== "standing" || p.id !== id;
  p.top = top;
  // Seen beats the beam: a later beam does not hide that it was seen.
  if (changed || (how === "seen" && p.how !== "seen")) {
    p.state = "standing";
    p.id = id;
    p.how = how;
    p.at = now;
    return true;
  }
  return false;
}

/** The pillar's crystal known gone. Pure on the record. */
export function noteGone(p: PillarRecord, how: string, now = Date.now()): boolean {
  if (p.state === "gone") return false;
  p.state = "gone";
  p.id = undefined;
  p.how = how;
  p.at = now;
  return true;
}

/** A crystal came onto a pillar known gone (the dragon respawned, the pillars rebuilt): open again until seen. Pure. */
export function noteCameAgain(p: PillarRecord, now = Date.now()): boolean {
  if (p.state !== "gone") return false;
  p.state = "unseen";
  p.how = "a crystal came again";
  p.at = now;
  return true;
}

/** Whether a crystal removed `flat` blocks across from the bot was destroyed: well inside the tracking reach. Pure. */
export function destroyedInReach(flat: number, render: number): boolean {
  return flat <= render - TRACK_MARGIN;
}

/** The pillars not known gone. Pure. */
export function openPillars(pillars: readonly PillarRecord[]): PillarRecord[] {
  return pillars.filter((p) => p.state !== "gone");
}

/** One open pillar in words: its place, top and cage, what was seen there, how far and which way from `here`. Pure. */
export function pillarText(p: PillarRecord, here: Vec3Like | null): string {
  const where = `(${p.x}, ${p.z})${p.top !== null ? ` top ${p.top}` : ""}${p.caged ? " caged" : ""}`;
  const what = p.state === "standing" ? `crystal #${p.id}${p.how === "its beam" ? " shown by its beam to the dragon" : " seen"}` : "not seen yet";
  if (!here) return `${where}: ${what}`;
  const at = { x: p.x + 0.5, y: here.y, z: p.z + 0.5 };
  return `${where}: ${what}, ${Math.round(Math.hypot(at.x - here.x, at.z - here.z))} ${compassDirection(here, at)}`;
}

/** 19h: the CRYSTALS line's words on the way home (noWayBack off: the line as it was). 19h2: noMeansDeath (off: 19h's words whatever is carried). */
export const crystalsLineKnobs = { noWayBack: true, noMeansDeath: true };

/**
 * 19h2: fewer of the pillar's blocks than this make no tower to a crystal: the lowest pillar's top is at 76 in every world
 * (the game's pillars: 76 + 3 i), the island's ground by the ring about y 60, and the stand beside it a block under
 * the top (crystalHand.ts).
 */
export const END_TOWER_BLOCKS = 16;
/** A bow: 3 string and 3 sticks at a crafting table. */
const BOW_STRING = 3;
const BOW_STICKS = 3;
const ARROW_NAMES = ["arrow", "spectral_arrow", "tipped_arrow"];

/** 19h2: what is carried that clears a crystal in the End (pure, of the carried items' counts). */
export interface EndMeans {
  /** A pickaxe carried, or one the body makes of what is carried before a dig (pickaxePlan.ts pickaxeNowPlan): end stone for the towers. */
  pickaxe: "carried" | "made" | null;
  /** The pillar's blocks carried (pillar.ts PILLAR_BLOCKS), end stone among them. */
  blocks: number;
  /** Arrows of any kind. */
  arrows: number;
  /** A bow or a crossbow carried, or a bow of what is carried (3 string, 3 sticks or the planks for them, a crafting table carried or its 4 planks). */
  bow: "carried" | "made" | null;
}

/** 19h2: the means carried (pure). */
export function endMeansOf(carried: Readonly<Record<string, number>>): EndMeans {
  const has = (name: string): number => carried[name] ?? 0;
  const names = Object.keys(carried).filter((n) => has(n) > 0);
  const pickaxe = names.some((n) => n.endsWith("_pickaxe")) ? "carried" : pickaxeNowPlan(carried).plan ? "made" : null;
  const blocks = PILLAR_BLOCKS.reduce((n, name) => n + has(name), 0);
  const arrows = ARROW_NAMES.reduce((n, name) => n + has(name), 0);
  let bow: EndMeans["bow"] = has("bow") + has("crossbow") > 0 ? "carried" : null;
  if (!bow && has("string") >= BOW_STRING) {
    const planks = names.filter((n) => n.endsWith("_planks")).reduce((s, n) => s + has(n), 0) + 4 * names.filter((n) => /_(log|wood|stem|hyphae)$/.test(n)).reduce((s, n) => s + has(n), 0);
    const sticks = has("stick") >= BOW_STICKS ? 0 : 2 * Math.ceil((BOW_STICKS - has("stick")) / 4);
    if (planks >= sticks + (has("crafting_table") > 0 ? 0 : 4)) bow = "made";
  }
  return { pickaxe, blocks, arrows, bow };
}

/** 19h2: whether any of the means is carried (pure): a pickaxe, a tower's blocks, or arrows with a bow. */
export function endMeansLeft(m: EndMeans): boolean {
  return m.pickaxe !== null || m.blocks >= END_TOWER_BLOCKS || (m.arrows > 0 && m.bow !== null);
}

/** 19h2: a death allowed as the way back: a pillar open and none of the means (crystalsLineKnobs.noMeansDeath). Pure. */
export function deathAllowed(open: number, m: EndMeans): boolean {
  return crystalsLineKnobs.noMeansDeath && open > 0 && !endMeansLeft(m);
}

/** 19h2: what is missing, in words (pure). */
export function noMeansWhy(m: EndMeans): string {
  return `no pickaxe and none to be made, ${m.blocks} of the ${END_TOWER_BLOCKS} blocks a tower takes, ${m.arrows > 0 ? `${m.arrows} arrows and no bow` : "no arrows"}`;
}

/** 19h2: the means carried, in words, each with its call (pure; empty with none). */
export function endMeansWords(m: EndMeans): string {
  const parts: string[] = [];
  if (m.arrows > 0 && m.bow) parts.push(m.bow === "carried" ? `${m.arrows} arrows and a bow (mc.shoot(id))` : `${m.arrows} arrows and a bow to make of what you carry (3 string and 3 sticks at a crafting table)`);
  if (m.pickaxe) parts.push(`a pickaxe${m.pickaxe === "made" ? " made of what you carry" : ""} (end stone for the towers: mc.collect("end_stone", n), then mc.smashCrystal(id))`);
  if (m.blocks >= END_TOWER_BLOCKS) parts.push(`${m.blocks} blocks for the towers (mc.smashCrystal(id))`);
  return parts.join("; ");
}

/** 19h2: the line's last words with none of the means and a pillar open: a death is allowed as the way back (the owner's word). */
export function noMeansText(m: EndMeans): string {
  return `Home only through the exit portal the dragon's death lights; no other portal leads back. Nothing you carry clears a crystal (${noMeansWhy(m)}), and nothing in the End makes one: the dragon cannot be beaten from here, so a death is allowed now as the way back: you respawn in the overworld with nothing (all you carry is lost), restock there and come back through the end portal.`;
}

/** 19h2: whether the CRYSTALS line has a pillar open (false with none, or no line: out of the End). */
export function pillarsOpenIn(line: string | null | undefined): boolean {
  return !!line && line.startsWith("CRYSTALS: ") && !line.startsWith(`CRYSTALS: all ${PILLAR_COUNT} pillars cleared`);
}

/** 19h: the way home out of the End, at the end of the CRYSTALS line while a crystal may stand (the owner's word, 2026-12-04). */
export const NO_WAY_BACK_19H =
  "Home only through the exit portal the dragon's death lights; no other portal leads back, and dying on purpose is never a way (not the void, not a blow of the dragon or a mob): it loses all you carry and may end the run. Stuck, keep alive, out of harm's way, and make do with what is here.";

/** What to do about the open pillars (the refusal's and the line's last words). */
const TO_CLEAR =
  "mc.shoot(id) a crystal seen (from up to 64, also where its pillar's edge hides it now; a caged one from the ground through a corner of its cage), mc.smashCrystal(id) with no arrows, no tower of your own; a top not seen yet: look at it from farther out across the island (a crystal's beam to the dragon near it shows it too)";

/** The CRYSTALS line of the observation in the End. Pure. 19h2: `means`, what is carried (none given: 19h's words). */
export function crystalsLineText(pillars: readonly PillarRecord[], here: Vec3Like | null, means?: EndMeans): string {
  const open = openPillars(pillars);
  if (open.length === 0) return `CRYSTALS: all ${PILLAR_COUNT} pillars cleared: the dragon fight is open.`;
  // 19h2: none of the means carried: a death allowed as the way back, instead of 19h's words.
  const way = means && deathAllowed(open.length, means) ? ` ${noMeansText(means)}` : crystalsLineKnobs.noWayBack ? ` ${NO_WAY_BACK_19H}` : "";
  // Short at the end: the line comes with every observation in the End (the gate's answer says the whole of what to do).
  return `CRYSTALS: ${PILLAR_COUNT - open.length} of ${PILLAR_COUNT} pillars cleared (each has a crystal until seen gone or destroyed); open: ${open.map((p) => pillarText(p, here)).join("; ")}. No dragon fight before all ${PILLAR_COUNT} are cleared: mc.shoot(id) each crystal seen (a caged one too), a top not seen yet looked at from farther out.${way}`;
}

/** The gate's answer to a fight with the dragon: null with every pillar cleared, else why not and the open pillars. Pure. */
export function fightRefusal(pillars: readonly PillarRecord[], here: Vec3Like | null): { message: string; data: Record<string, unknown> } | null {
  const open = openPillars(pillars);
  if (open.length === 0) return null;
  return {
    message: `no fight with the dragon while an end crystal may stand (they heal it): ${PILLAR_COUNT - open.length} of ${PILLAR_COUNT} pillars cleared; open: ${open.map((p) => pillarText(p, here)).join("; ")}. Clear them first: ${TO_CLEAR}.`,
    data: {
      cleared: PILLAR_COUNT - open.length,
      open: open.map((p) => ({ pillar: { x: p.x, z: p.z }, ...(p.top !== null ? { top: p.top } : {}), caged: p.caged, crystal: p.state === "standing" ? { id: p.id, how: p.how } : "not seen yet" }))
    }
  };
}

interface Book {
  pillars: PillarRecord[];
  /** Crystal ids the client knew before its last respawn (a world left), until the server sends them again. */
  stale: Set<number>;
  /** When each pillar's chunk was first found loaded, while it stays loaded. */
  loadedAt: Map<number, number>;
  listening: boolean;
  watching: boolean;
  stopWatch?: () => void;
}

const books = new WeakMap<Bot, Book>();
/** The profile each bot's looks use (perception.ts perceptionOf, given by the Body; not imported: perception.ts reads observe.ts, which says this file's line). */
const profiles = new WeakMap<Bot, () => Perception>();

const inEnd = (bot: Bot): boolean => normalizeDimension(bot.game?.dimension) === "the_end";
const isCrystal = (e: Entity | null | undefined): e is Entity => !!e && e.name === "end_crystal" && !!e.position;

function bookOf(bot: Bot): Book {
  let book = books.get(bot);
  if (!book) books.set(bot, (book = { pillars: freshPillars(), stale: new Set(), loadedAt: new Map(), listening: false, watching: false }));
  if (!book.listening && typeof bot.on === "function") {
    book.listening = true;
    const b = book;
    // The kill: a crystal of a pillar removed while the client tracked it.
    bot.on("entityGone", (entity: Entity) => {
      if (!isCrystal(entity)) return;
      const stale = b.stale.delete(entity.id);
      if (stale || !inEnd(bot) || !bot.entity?.position) return;
      const i = pillarAt(entity.position);
      if (i < 0) return;
      const flat = Math.hypot(entity.position.x - bot.entity.position.x, entity.position.z - bot.entity.position.z);
      if (destroyedInReach(flat, renderDistance(bot)) && noteGone(b.pillars[i], "destroyed")) tell(bot, i, b.pillars[i]);
    });
    // A crystal sent (again): no longer stale; on a pillar known gone, the pillars were rebuilt.
    bot.on("entitySpawn", (entity: Entity) => {
      if (!isCrystal(entity)) return;
      b.stale.delete(entity.id);
      if (!inEnd(bot)) return;
      const i = pillarAt(entity.position);
      if (i >= 0 && noteCameAgain(b.pillars[i])) tell(bot, i, b.pillars[i]);
    });
    // A world left (a death, a portal): the crystals the client knew are stale until sent again, its chunks are gone.
    bot.on("respawn", () => {
      for (const e of Object.values(bot.entities)) if (isCrystal(e)) b.stale.add(e.id);
      b.loadedAt.clear();
    });
  }
  return book;
}

/** For the trace (runner.ts "crystal_book"): a pillar's state changed. Nothing in the body reads it. */
function tell(bot: Bot, i: number, p: PillarRecord): void {
  try {
    const cleared = PILLAR_COUNT - openPillars(bookOf(bot).pillars).length;
    (bot.emit as (event: string, data: unknown) => boolean)("crystal_book", { index: i, pillar: { x: p.x, z: p.z }, top: p.top, caged: p.caged, state: p.state, id: p.id ?? null, how: p.how ?? null, cleared });
  } catch {
    // a listener's trouble is not the book's
  }
}

/** The crystals the client has now on pillars, by pillar: sent in this world, not removed. */
function crystalsOnPillars(bot: Bot, book: Book): Map<number, Entity> {
  const out = new Map<number, Entity>();
  for (const e of Object.values(bot.entities)) {
    if (!isCrystal(e) || (e as { isValid?: boolean }).isValid === false || book.stale.has(e.id)) continue;
    const i = pillarAt(e.position);
    if (i < 0) continue;
    const had = out.get(i);
    const c = PILLARS[i];
    if (!had || Math.hypot(e.position.x - c.x - 0.5, e.position.z - c.z - 0.5) < Math.hypot(had.position.x - c.x - 0.5, had.position.z - c.z - 0.5)) out.set(i, e);
  }
  return out;
}

/** The bedrock on the pillar's top: the tower's height, in view from the whole island. Null where its chunk is not loaded. */
function columnTop(bot: Bot, x: number, z: number): number | null {
  for (let y = 120; y >= CRYSTAL_MIN_Y; y--) {
    const info = cellInfo(bot, x, y, z);
    if (!info) return null;
    if (info.name === "bedrock") return y;
  }
  return null;
}

/** The cage's bars round the top that the eyes can see from afar: the middle of each wall a block over the top, and the roof's middle. */
function cageCells(p: PillarRecord): Vec3[] {
  const t = p.top as number;
  return [new Vec3(p.x + 2, t + 1, p.z), new Vec3(p.x - 2, t + 1, p.z), new Vec3(p.x, t + 1, p.z + 2), new Vec3(p.x, t + 1, p.z - 2), new Vec3(p.x, t + 3, p.z)];
}

/**
 * One look at the ten pillars from the eyes (the watcher's, and before the gate's answer and the line): each pillar's
 * crystal in sight, its top's crystal place in sight with none there, its cage, and the dragon's beam.
 */
export function lookAtPillars(bot: Bot, now = Date.now()): void {
  if (!bot.entity?.position || !inEnd(bot)) return;
  const book = bookOf(bot);
  const profile = profiles.get(bot)?.() ?? { mode: "open" as const };
  const sight = profile.mode === "vanilla" || profile.throughWalls === false;
  const eye = eyePosition(bot);
  const reach = Math.min(viewDistance(bot), CRYSTAL_DRAWN);
  const render = renderDistance(bot);
  const here = bot.entity.position;
  const crystals = crystalsOnPillars(bot, book);
  for (let i = 0; i < PILLAR_COUNT; i++) {
    const p = book.pillars[i];
    // Its chunk: loaded since when (the entities on it come after the chunk).
    if (cellInfo(bot, p.x, CRYSTAL_MIN_Y, p.z) === null) {
      book.loadedAt.delete(i);
      continue;
    }
    if (!book.loadedAt.has(i)) book.loadedAt.set(i, now);
    if (p.top === null) p.top = columnTop(bot, p.x, p.z);
    let changed = false;
    const crystal = crystals.get(i);
    if (crystal) {
      if (!sight || entityInSight(bot, crystal, eye, reach, true)) changed = noteStanding(p, crystal.id, Math.floor(crystal.position.y + 1e-6) - 1, "seen", now);
    } else if (p.state !== "gone" && p.top !== null && now - (book.loadedAt.get(i) ?? now) >= SETTLE_MS) {
      const flat = Math.hypot(p.x + 0.5 - here.x, p.z + 0.5 - here.z);
      // Through walls: no crystal known well inside the tracking reach. In sight: its place on the top seen, empty.
      const empty = sight ? pointsInSight(bot, new Vec3(p.x + 0.5, p.top + 1, p.z + 0.5), CRYSTAL_HEIGHT, eye, reach, true) : destroyedInReach(flat, render);
      if (empty) changed = noteGone(p, "seen empty", now);
    }
    if (!p.caged && p.top !== null) {
      const bars = cageCells(p).filter((c) => cellInfo(bot, c.x, c.y, c.z)?.name === "iron_bars");
      if (bars.length > 0 && (!sight || bars.some((c) => blockInSight(bot, c, eye, reach, false, true)))) {
        p.caged = true;
        changed = true;
      }
    }
    if (changed) tell(bot, i, p);
  }
  // The beam: the client draws it from the dragon to its nearest crystal within 32 of its box, wherever that one hides.
  const dragon = Object.values(bot.entities).find((e) => e?.name === "ender_dragon" && !!e.position && (e as { isValid?: boolean }).isValid !== false);
  if (dragon && (!sight || entityInSight(bot, dragon, eye, viewDistance(bot), true))) {
    const d = dragon.position;
    const half = (dragon.width ?? 16) / 2 + BEAM_REACH;
    const near = (c: Vec3): boolean => Math.abs(c.x - d.x) <= half && Math.abs(c.z - d.z) <= half && c.y >= d.y - BEAM_REACH && c.y <= d.y + (dragon.height ?? 8) + BEAM_REACH;
    // The nearest of all the crystals the client has (one off the pillars, on the exit portal, takes the beam as well).
    let nearest: Entity | null = null;
    for (const e of Object.values(bot.entities)) {
      if (!isCrystal(e) || (e as { isValid?: boolean }).isValid === false || book.stale.has(e.id) || !near(e.position)) continue;
      if (!nearest || e.position.distanceSquared(d) < nearest.position.distanceSquared(d)) nearest = e;
    }
    const i = nearest ? pillarAt(nearest.position) : -1;
    if (nearest && i >= 0) {
      const p = book.pillars[i];
      if (noteStanding(p, nearest.id, Math.floor(nearest.position.y + 1e-6) - 1, p.state === "standing" && p.how === "seen" && p.id === nearest.id ? "seen" : "its beam", now)) tell(bot, i, p);
    }
  }
}

/** The pillars as the book has them now (a copy), after a look (`look` false: as they are, for a test). */
export function crystalBook(bot: Bot, look = true): PillarRecord[] {
  if (look) lookAtPillars(bot);
  return bookOf(bot).pillars.map((p) => ({ ...p }));
}

/** The CRYSTALS line now (the observation's, in the End), or null elsewhere. */
export function crystalsLine(bot: Bot): string | null {
  if (!bot.entity?.position || !inEnd(bot)) return null;
  lookAtPillars(bot);
  return crystalsLineText(bookOf(bot).pillars, bot.entity.position, endMeansOf(carriedNow(bot)));
}

/** The gate (combat.ts): why no fight with the dragon starts now, or null when every pillar is cleared (or out of the End). */
export function dragonFightRefusal(bot: Bot): { message: string; data: Record<string, unknown> } | null {
  if (!bot.entity?.position || !inEnd(bot)) return null;
  lookAtPillars(bot);
  return fightRefusal(bookOf(bot).pillars, bot.entity.position);
}

/**
 * The eval's End reset (setup.ts startInEnd), told as the game shows it to one who watched it: with the crystals (the
 * respawn sequence rebuilt every pillar) each pillar open until seen; without them (the goal says they are destroyed
 * already) each one gone.
 */
export function noteEndReset(bot: Bot, crystals: boolean): void {
  const book = bookOf(bot);
  book.pillars = freshPillars();
  if (!crystals) for (const p of book.pillars) noteGone(p, "removed by the setup");
}

/** The watcher: in the End, a look at the pillars every CRYSTAL_LOOK_MS. Install once (Body), with the bot's perception profile. */
export function watchCrystals(bot: Bot, profile: () => Perception, everyMs = CRYSTAL_LOOK_MS): void {
  profiles.set(bot, profile);
  const book = bookOf(bot);
  if (book.watching) return;
  book.watching = true;
  let stopped = false;
  let timer: ReturnType<typeof setTimeout> | null = null;
  const next = (ms: number): void => {
    if (stopped) return;
    timer = setTimeout(look, ms);
    timer.unref?.();
  };
  const look = (): void => {
    let cost = 0;
    try {
      if (bot.entity?.position && inEnd(bot)) {
        const t0 = Date.now();
        lookAtPillars(bot);
        cost = Date.now() - t0;
      }
    } catch {
      // a look that failed is no reason to stop looking
    }
    next(Math.max(everyMs, cost * 50));
  };
  book.stopWatch = () => {
    stopped = true;
    if (timer) clearTimeout(timer);
    book.watching = false;
    book.stopWatch = undefined;
  };
  bot.once?.("end", () => book.stopWatch?.());
  next(everyMs);
}
