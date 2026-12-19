// The body's side of room in a full inventory (round 8j; roomChoice.ts says why). The body decides when (a gathering's
// reserve of ROOM_RESERVE free slots run down, a drop that lies for want of a slot, between programs at the reserve),
// waits for a safe moment, asks the model what can go (the advisor the brain set, roomChoice.ts) and throws that out
// as a player does (a stack out of the inventory screen, the Q key), the way with THROW_ROOM open blocks and no water or
// lava where it lands, away from what it goes for next (the drop, the prey), so that it does not walk over it and pick
// it up again. What it threw, and the model's reason, go to the call's result, the events and the trace.
//
// 8t: the request goes out ahead (the owner, 2026-11-23, translated: "The model call for making room can run earlier,
// as you said, so that the answer is there right away"). With the free slots down to ROOM_AHEAD_AT the same request
// goes out in the background while the bot goes on (roomAhead, on each change of the inventory); nothing is thrown
// then. Its answer is kept with what it was asked about, and the need (makeRoom, where 8j asked) throws by it at once
// while it holds: the same advisor and step, every item it names still carried in the count named, none of them what
// the call in flight gathers now. Otherwise the need asks again as 8j did. A request still out at the need is waited
// for, as 8j waited for its own.
//
// 20f2 (docs/phases/20f2.md), the owner's word of 2026-12-04 on 20f's questions (z20d-s5: 0 free slots from about
// 301 min, the task's 40 requests used up at 270.8, 113 needs refused by the cap from 286.5 to 499.8, nine crafts thrown on the
// ground): "the throw-out model requests must never go unasked because of limits"; and for a craft, as a safety net, the body
// makes room itself. So, each behind makeRoomKnobs:
// - the cap of 40 is gone (roomAdvisor.ts roomAdvisorKnobs.uncapped). In its place, against a request asked again and again with
//   nothing coming of it, only this guard (again): a request at the need or ahead that got no answer (failed or timed out, not
//   stopped by its caller) is not asked again for the same items (what it was for: its wanted, else its asking) within
//   ROOM_SAME_AGAIN_MS; the next need for them is told so (a pearl's, 10l's must, is asked all the same);
// - the net: a need asked with `net` (a craft's result, crafting.ts; the logs of a take, legLogs.ts) is the model's first; when
//   its answer fails, names nothing carried, or frees no slot (or the model said "nothing to spare" for the same things lately,
//   or failed for them within the guard's time), the body throws the least needed stack itself (10l's bodyThrow and
//   leastNeeded: spoil no kit line names first, then plain blocks beyond the kit's 32, ...). Never with no model at all (8j: no
//   room by guessing);
// - endKeeps: in the End run the throw never takes a blaze rod or blaze powder, whatever the model names (roomChoice.ts
//   END_RUN_KEEPS).
//
// 20f3 (docs/phases/20f3.md), the owner's word of 2026-12-04 on 20f2's questions ("Yes, adopt all the recommendations
// as they are"), each behind makeRoomKnobs:
// - endEyes: in the End run the eyes of ender and the ender pearls are kept as the rods and the powder are (roomChoice.ts
//   END_RUN_EYE_KEEPS), whatever the model names;
// - endBlocks: the body's own throw (bodyThrow, leastNeeded) keeps the End's gate's 192 plain blocks in the End run with no way
//   of arrows (endKit.ts endKitNeeds' blocksWanted) from the stronghold on (junk.ts endBlocksKept: 20g2's mark, the junk
//   reflex's own test), before it the kit's 32 (plainKeptOf).
//
// dia1 (docs/phases/dia1.md), the owner's word of 2026-12-07 (diamondPlan.ts has it; z22a threw 18 diamonds at y -54 in full
// iron, "not used by the goal, plan, base kit, or pack kit lines"): the diamonds become gear first. While the diamonds carried
// cover an open piece of diamond gear (diamondPlan.ts diamondsKept), the request (at the need and ahead) leaves them out of
// the inventory it shows, an answer asked ahead that names them is dropped (aheadStale), and the throw keeps them whatever is
// named (throwOrder's keep): the quiet moment between programs makes the gear (diamondGear.ts, looked at before the room's
// chore), never a program's room need. Once they cover none the rest is the model's to name. No word of the request changed.
// DIAMOND_ROOM=off: the line.
//
// dia1, part two (roomReserves.ts has the owner's words of 2026-12-07 and z22a's loop: a spare pickaxe named, thrown, made again
// by the body, named again): the request states the reserves the body keeps, each wanted and carried (requestOf, reserveWords),
// and the throw skips what of them the answer names (reserveCheck before throwOrder): a tool beyond its reserve goes, the most
// worn and the worst first, never one kept; a count only down to its want. What was skipped is said in the room's line and its
// event (`reserveKept`). An answer that named only reserves is no "kept everything": the 20f2 net throws after it for a craft or
// a take, the must's (10l) for a pearl, and the same need is not asked again within ROOM_SAME_AGAIN_MS (20f2's guard, its own
// words). The body's own throw (bodyThrow, leastNeeded) takes the pickaxe or sword beyond the reserve, the worst first.
// ROOM_RESERVE_WORDS=off: no lines; ROOM_RESERVE_CHECK=end: skipped in the End run only; =off: the line's throw.
//
// throw1 (docs/phases/throw1.md), the owner's question of 2026-12-15 (translated: "when he throws things away he sometimes throws them
// right in front of himself and picks them up again at once; do I at least have a check that throws these items away again without
// a model call?"). Toby's settlement run on pool server 2: mc.gatherFood went down a coal vein for fuel, and at four needs in 100 s
// the model was asked and named the same 192 dirt each time (15 s and about 1,500 output tokens a call); each throw lay where the
// vein's next steps went and was picked up again. Only the junk (room1's junkFirst) and the junk reflex's own throws were thrown
// again without the model. Now, behind makeRoomKnobs.back: the item entities of the model's throw are remembered with where they
// were thrown from and along which way; a stack of them the bot picks up again (the server's pickup of that entity) is thrown out
// again at the next need by the body before the model is asked, while the task's step is the one the model named it in and within
// ROOM_BACK_MS, whole stacks up to the count that came back, never what the call gathers, keeps, holds back or food (BACK_WHY in
// the room's line); with the free slots above ROOM_RESERVE after it the model is not asked for the rest of the need's want (its
// word in this step left the inventory there; a pearl's must is asked all the same). Every throw of the room (the junk first, the back, the model's) goes away from where a throw within
// THROW_BACK_NEAR of here came back (backAway). makeRoomKnobs.veinAway: the vein's need throws away from the vein's last dug cells
// (where it goes on), not only from its first block. ROOM_BACK=off, ROOM_VEIN_AWAY=off: the line.
//
// throw2 (docs/phases/throw2.md), the owner's word of 2026-12-16 after the cloud batch tobycm10 (translated: "he should not always walk
// straight back into what he throws away, or at least, when he walks over it and picks it up again, throw it away again directly").
// In its first 31 traces the 5 s inventory records show 128 stacks picked up again within 8 blocks of where the body had thrown them: 92 of the
// junk reflex's throws (junk.ts, which throw1 did not know: the model was asked about them at the next need, 23 times naming the kind
// that had come back) and 30 of the model's; throw1 threw the model's again only at the next need, 29 s after the pickup in the median
// (262 s at most), and the junk reflex its own only between programs (67 s in the median). 88 of the 128 came back inside a call
// (a strip mine's walks, a cave's, a goTo, the gathering's hunt; the strip mine's throw named nothing to throw away from, and in a
// tunnel the most open way is the tunnel). Now, behind makeRoomKnobs.atOnce:
// - throwBack: what came back of the room's throws (the model's, the body's again, the junk first and the net's, each remembered with
//   its step) and of the junk reflex's (junk.ts junkCameBack) is thrown out again at once, whatever the free slots: at the next step
//   of the call that picked it up (the strip mine's checks, the cave's, the vein's, the collect's and the hunt's room points, which name
//   where the work goes on), at a need before anything else, and between programs (roomWantedBetween); the count that came back, by
//   the reserve check and throwOrder as the model's answer is thrown (never what the call gathers, keeps, holds back, a reserve or
//   food; the room's only in the step it was thrown in); no model asked (BACK_AT_ONCE_WHY in the room's line and its events).
// - makeRoomKnobs.stripAway (ROOM_STRIP_AWAY=off: the line): the strip mine's room throws away from the tunnel ahead (its next
//   steps), where before it named nothing.
// - the room's record counts a part of a stack as thrown before the toss: after it, mineflayer's slot held what was left (the trace's
//   "threw out 4 cobbled_deepslate" for 64 thrown, said so to the model too).
// ROOM_BACK_AT_ONCE=off: throw1's line (at the next need, the model's throws only).
import type { Bot } from "mineflayer";
import type { Entity } from "prismarine-entity";
import { Vec3 } from "vec3";
import { countInventory, normalizeDimension, type Vec3Like } from "../core/worldState";
import { aim } from "./aim";
import { STRING_KEPT_WHY, bowKitKnobs } from "./bowKit";
import { isEndRun, strongholdOnFor } from "./bowLock";
import { GRAVEL_KEPT_WHY, gravelKeptByRoom, legGravelKnobs } from "./gravelKit";
import { guarded, sleep, type ActionContext } from "./context";
import { DIAMONDS_KEPT_WHY, diamondGearKnobs, diamondsKept } from "./diamondPlan";
import { endKitNeeds, endKitViewOf } from "./endKit";
import { THROW_BACK_NEAR, THROW_ROOM, endBlocksKept, junkBackOut, junkBackSince, junkCameBack } from "./junk";
import { END_RUN_EYE_KEEPS, END_RUN_KEEPS, JUNK_FIRST_WHY, PLAIN_KEPT_END, ROOM_RESERVE, ROOM_WANT, itemsWords, junkFirst, kitLines, leastNeeded, mustPick, namesItem, plainKeptNow, roomAdvisorOf, roomKitKnobs, slotsFreed, throwOrder, type RoomAdvisor, type RoomAnswer, type RoomOutcome, type RoomRequest, type RoomSlot, type Toss } from "./roomChoice";
import { plainNamesOf, reserveCheck, reserveCheckOn, reserveWords, reservesOf, roomReserveKnobs, spareOf, type ReserveView } from "./roomReserves";
import { FOOD_KEPT_WHY, foodForPearl, foodKeeps } from "./roomFood";
import { DANGEROUS, notSafeToTidy, safetyOf } from "./tidy";
import { waitingOnPurpose } from "./standstill";

/** No hostile this near for a throw (a second or two standing), no shooter of DANGEROUS this near in its sight. */
export const ROOM_CLEAR_OF = 8;
export const ROOM_CLEAR_OF_SHOOTERS = 16;
/** After an answer that threw nothing, the same kinds carried are not asked about again for this long. */
export const ROOM_QUIET_MS = 120_000;
/** A request the model has not answered in this time makes no room. */
export const ROOM_TIMEOUT_MS = 25_000;

const knob = (name: string): boolean => (process.env[name] ?? "on").trim().toLowerCase() !== "off";
/** 20f2 (docs/phases/20f2.md): ROOM_NET=off, ROOM_SAME_AGAIN=off, ROOM_END_KEEPS=off: the line. */
export const makeRoomKnobs = {
  /** The body's own throw for a craft's result or a take's logs when the model's answer fails or names nothing. */
  net: knob("ROOM_NET"),
  /** After a request with no answer, the same items not asked again within ROOM_SAME_AGAIN_MS (the cap's place). */
  again: knob("ROOM_SAME_AGAIN"),
  /** In the End run no blaze rod or blaze powder thrown for room. */
  endKeeps: knob("ROOM_END_KEEPS"),
  /** 20f3: in the End run no eye of ender or ender pearl thrown for room either. */
  endEyes: knob("ROOM_END_EYES"),
  /** 20f3: the body's own throw keeps the End's 192 plain blocks from the stronghold on (no way of arrows). */
  endBlocks: knob("ROOM_END_BLOCKS"),
  /** throw1: what the model named and the bot picked up again thrown out again without the model; throws away from where one came back. */
  back: knob("ROOM_BACK"),
  /** throw1: the vein's need throws away from the vein's last dug cells too (blocks.ts). */
  veinAway: knob("ROOM_VEIN_AWAY"),
  /** throw2: what came back of the room's and the junk reflex's throws thrown again at once (the call's next step), whatever the free slots. */
  atOnce: knob("ROOM_BACK_AT_ONCE"),
  /** throw2: the strip mine's room throws away from the tunnel ahead (stripMine.ts), where it named nothing before. */
  stripAway: knob("ROOM_STRIP_AWAY")
};
/** 20f2: a request with no answer is not asked again for the same items within this. */
export const ROOM_SAME_AGAIN_MS = 60_000;

/** 20f2: what a need is for, as the guard keys it: the items it gathers, else what asks. */
export function roomNeedKey(wanted: readonly string[], asking: string): string {
  return wanted.length > 0 ? [...new Set(wanted)].sort().join(",") : asking;
}

/**
 * 20f2: the items the room's throw never takes now (the End run's rods and powder; 20f3: its eyes and pearls too). room1
 * (bowKit.ts bowKitKnobs.string): and the End run's string, the bow's.
 */
export function roomKeeps(bot: Bot): ReadonlySet<string> {
  if (!isEndRun(bot)) return new Set();
  const keeps = new Set<string>(!makeRoomKnobs.endKeeps ? [] : makeRoomKnobs.endEyes ? [...END_RUN_KEEPS, ...END_RUN_EYE_KEEPS] : END_RUN_KEEPS);
  if (bowKitKnobs.string) keeps.add("string");
  if (gravelKeptNow(bot)) keeps.add("gravel");
  return keeps;
}

/**
 * endbow2 (gravelKit.ts gravelKeptByRoom, legGravelKnobs.room): the gravel the way to the stronghold gathered for the End's
 * arrows' flint is not thrown for room again: in the End run from the stronghold on, while no more than the junk rule's 16 are
 * carried, the model's word for it is refused (GRAVEL_KEPT_WHY) and the body's own throw looks past it (bodyThrow).
 */
export function gravelKeptNow(bot: Bot): boolean {
  if (!legGravelKnobs.room || !isEndRun(bot)) return false;
  return gravelKeptByRoom({ room: true, endRun: true, strongholdOn: strongholdOnFor(bot), gravel: countInventory(bot.inventory.slots).gravel ?? 0 });
}

/**
 * dia1 (diamondPlan.ts diamondsKept, diamondGearKnobs.room): what the request leaves out and the throw keeps now, whatever the
 * moment: the diamonds while they cover an open piece of diamond gear (the quiet moment between programs makes it,
 * diamondGear.ts); none once they cover none.
 */
export function roomHeldBack(bot: Bot): ReadonlySet<string> {
  return diamondsKept(countInventory(bot.inventory.slots));
}

/** dia1: why each item the throw keeps is kept (throwOrder's words; the End run's own words by default). room1: the string's. */
const KEEP_WHY: Readonly<Record<string, string>> = { diamond: DIAMONDS_KEPT_WHY, string: STRING_KEPT_WHY, gravel: GRAVEL_KEPT_WHY };

/**
 * 20f3 (makeRoomKnobs.endBlocks): the plain blocks the body's own throw keeps now: the End's 192 (PLAIN_KEPT_END) in the End run
 * from the stronghold on (junk.ts endBlocksKept, the junk reflex's test) while the End's kit wants the towers' blocks (no way
 * of arrows: endKit.ts endKitNeeds' blocksWanted, 19k2's 32 arrows with a bow), else the kit's 32 (PLAIN_KEPT). room1
 * (roomChoice.ts roomKitKnobs.plain): the kit's are 192 everywhere (plainKeptNow), the End's no fewer.
 */
export function plainKeptOf(bot: Bot): number {
  const kit = plainKeptNow();
  if (!makeRoomKnobs.endBlocks || !endBlocksKept(bot)) return kit;
  return endKitNeeds(endKitViewOf(bot)).blocksWanted > 0 ? Math.max(kit, PLAIN_KEPT_END) : kit;
}

/** dia1, part two: the bot's side of the reserves (roomReserves.ts): its stacks, what it wears, where it is, the End run's marks. */
export function reserveViewOf(bot: Bot): ReserveView {
  return {
    stacks: stacksOf(bot),
    worn: [5, 6, 7, 8, 45].map((i) => bot.inventory.slots[i]?.name ?? null),
    dimension: normalizeDimension(bot.game?.dimension),
    endRun: isEndRun(bot),
    endKit: endBlocksKept(bot),
    plainKept: plainKeptOf(bot)
  };
}

/** Free slots in the main inventory and the hotbar. */
export function freeSlotsOf(bot: Bot): number {
  let free = 0;
  for (let i = bot.inventory.inventoryStart; i < bot.inventory.inventoryEnd; i++) if (!bot.inventory.slots[i]) free += 1;
  return free;
}

/** Room for one more of `name`: a free slot, or a stack of it with room. */
export function roomForItem(bot: Bot, name: string): boolean {
  for (let i = bot.inventory.inventoryStart; i < bot.inventory.inventoryEnd; i++) {
    const item = bot.inventory.slots[i];
    if (!item) return true;
    if (item.name === name && item.count < (item.stackSize ?? 64)) return true;
  }
  return false;
}

/** The carried stacks with their slots (the main inventory and the hotbar). */
export function stacksOf(bot: Bot): Array<{ slot: number; name: string; count: number; uses?: string }> {
  const out: Array<{ slot: number; name: string; count: number; uses?: string }> = [];
  for (let i = bot.inventory.inventoryStart; i < bot.inventory.inventoryEnd; i++) {
    const item = bot.inventory.slots[i] as (NonNullable<Bot["inventory"]["slots"][number]> & { maxDurability?: number; durabilityUsed?: number }) | null;
    if (!item) continue;
    const max = item.maxDurability ?? 0;
    out.push({ slot: i, name: item.name, count: item.count, ...(max > 0 ? { uses: `${Math.max(0, max - (item.durabilityUsed ?? 0))}/${max}` } : {}) });
  }
  return out;
}

// ---- what asks for room ------------------------------------------------------------------------------

/** What the call in flight is about, for the request: its name and what it gathers. */
export interface RoomPurpose {
  asking: string;
  wanted: string[];
}

const purposes = new WeakMap<Bot, RoomPurpose[]>();

/** Runs `work` with `purpose` named in any request for room made inside it (a pickup's, a vein's). */
export async function withRoomPurpose<T>(bot: Bot, purpose: RoomPurpose, work: () => Promise<T>): Promise<T> {
  let list = purposes.get(bot);
  if (!list) purposes.set(bot, (list = []));
  list.push(purpose);
  try {
    return await work();
  } finally {
    const i = list.lastIndexOf(purpose);
    if (i >= 0) list.splice(i, 1);
  }
}

/** The purposes in flight, outermost first, joined; null when none. */
export function roomPurposeOf(bot: Bot): RoomPurpose | null {
  const list = purposes.get(bot);
  if (!list || list.length === 0) return null;
  return { asking: list.map((p) => p.asking).join(" > "), wanted: [...new Set(list.flatMap((p) => p.wanted))] };
}

// ---- where and when ----------------------------------------------------------------------------------

const LIQUID = /^(water|lava|bubble_column|kelp|kelp_plant|seagrass|tall_seagrass)$/;

/** Why a throw is not safe now (a second or two in place, the inventory screen open), or null. */
export function roomUnsafe(bot: Bot): string | null {
  if (!bot.entity) return "not in the world";
  if (!bot.entity.onGround) return "not on the ground";
  const feet = bot.blockAt(bot.entity.position.floored());
  const head = bot.blockAt(bot.entity.position.offset(0, 1.62, 0).floored());
  if ((feet && LIQUID.test(feet.name)) || (head && LIQUID.test(head.name))) return "in water";
  const s = safetyOf(bot);
  if (s.burning) return "burning";
  if (s.projectile) return `a ${s.projectile} coming`;
  const near = s.hostiles.find((h) => h.distance <= ROOM_CLEAR_OF || (DANGEROUS.has(h.name) && h.seesBot && h.distance <= ROOM_CLEAR_OF_SHOOTERS));
  if (near) return `${near.name} ${Math.round(near.distance)} blocks away`;
  return null;
}

/**
 * The yaw to throw along: of the 8 ways, one with THROW_ROOM or more open cells at the feet and the eyes (junk.ts's
 * rule: in a 1-wide tunnel what is thrown lies at the feet), no water or lava in them nor where the items land (the
 * first block under the cells 2 and 3 out, 10 down at most), and the furthest from `away` (what the bot goes for
 * next: walked over, the items are picked up again). Null when there is none.
 */
export function roomYaw(bot: Pick<Bot, "entity" | "blockAt">, away: readonly Vec3Like[] = []): number | null {
  const p = bot.entity.position;
  const cell = (x: number, y: number, z: number) => bot.blockAt(new Vec3(Math.floor(x), Math.floor(y), Math.floor(z)));
  const open = (x: number, y: number, z: number): boolean => {
    const b = cell(x, y, z);
    return !!b && b.boundingBox === "empty" && !LIQUID.test(b.name);
  };
  let best: { yaw: number; score: number } | null = null;
  for (let k = 0; k < 8; k++) {
    const yaw = (k * Math.PI) / 4;
    // mineflayer's yaw: 0 faces -z, a quarter turn faces -x.
    const dx = -Math.sin(yaw);
    const dz = -Math.cos(yaw);
    let room = 0;
    for (let d = 1; d <= 4; d++) {
      if (!open(p.x + dx * d, p.y + 0.1, p.z + dz * d) || !open(p.x + dx * d, p.y + 1.62, p.z + dz * d)) break;
      room = d;
    }
    if (room < THROW_ROOM) continue;
    let wet = false;
    for (const d of [2, 3]) {
      for (let down = 1; down <= 10; down++) {
        const b = cell(p.x + dx * d, p.y + 0.1 - down, p.z + dz * d);
        if (!b) break;
        if (LIQUID.test(b.name)) {
          wet = true;
          break;
        }
        if (b.boundingBox !== "empty") break;
      }
    }
    if (wet) continue;
    let apart = Math.PI;
    for (const a of away) {
      const ax = a.x - p.x;
      const az = a.z - p.z;
      const len = Math.hypot(ax, az);
      if (len < 0.5) continue;
      apart = Math.min(apart, Math.acos(Math.max(-1, Math.min(1, (dx * ax + dz * az) / len))));
    }
    const score = apart * 10 + room;
    if (!best || score > best.score) best = { yaw, score };
  }
  return best ? best.yaw : null;
}

// ---- the record --------------------------------------------------------------------------------------

export interface RoomMade {
  /** What went out, by item. */
  thrown: Array<{ item: string; count: number }>;
  /** The model's reason (empty when it was not asked). */
  reason: string;
  freeBefore: number;
  freeAfter: number;
  /** Why no room was made, when none was. */
  skipped?: string;
  /** True when asking again now would not help: no model, the model kept everything, or it threw and room is made. */
  final: boolean;
  /** The item entities the throw made: no pickup goes for them. */
  thrownIds: number[];
  /** The request's own time (the model's), when one was made or used. */
  ms?: number;
  /** 8t: how long this call stood for the model's answer: 0 with an answer asked ahead and ready. */
  waitedMs?: number;
  /** room1 (roomKitKnobs.junkFirst): the junk the body threw first, before the model was asked (in `thrown` too). */
  junk?: Array<{ item: string; count: number }>;
  /** throw1 (makeRoomKnobs.back): what the model had named and the bot picked up again, thrown again by the body (in `thrown` too). */
  again?: Array<{ item: string; count: number }>;
  /** throw2 (makeRoomKnobs.atOnce): what came back of the body's throws, thrown again at once (in `thrown` too). */
  atOnce?: Array<{ item: string; count: number }>;
}

/** 8t: a request made ahead (roomAhead), with what it was asked about. */
interface Ahead {
  advisor: RoomAdvisor;
  /** The advisor's stamp when asked (the goal and the step). */
  stamp: string | null;
  request: RoomRequest;
  /** What was carried of each item when asked: the answer's counts are of these. */
  carried: Record<string, number>;
  t0: number;
  /** The answer or why none, once the request is settled; null while it is out. */
  outcome: { answer: RoomAnswer | null; error?: string; tokens: { in: number; out: number }; ms: number } | null;
  /** Settles with the outcome (never rejects). */
  settled: Promise<void>;
}

interface Book {
  /** room1: `body`, a throw of the body's own words (the junk first), not the model's answer. */
  log: Array<{ t: number; thrown: Array<{ item: string; count: number }>; reason: string; asking: string; kept?: boolean; body?: boolean }>;
  /** The kinds carried when the model last threw nothing, and when. */
  quiet: { kinds: string; until: number; reason: string } | null;
  /** A request is out (at the need or ahead): never a second one. */
  pending: boolean;
  calls: number;
  /** 8t: the request asked ahead, out or answered, until the need uses it or it no longer holds. */
  ahead: Ahead | null;
  /** 8t: a makeRoom under way (its throw changes the inventory): nothing asked ahead meanwhile. */
  making: number;
  /** 20f2: the needs whose request got no answer lately (roomNeedKey), until when, and why. */
  failed: Map<string, { until: number; error: string; words?: string }>;
}

const books = new WeakMap<Bot, Book>();

function bookOf(bot: Bot): Book {
  let book = books.get(bot);
  if (!book) books.set(bot, (book = { log: [], quiet: null, pending: false, calls: 0, ahead: null, making: 0, failed: new Map() }));
  return book;
}

/** 20f2: the need's request got no answer: not asked again for the same items within ROOM_SAME_AGAIN_MS. */
function noteFailed(book: Book, key: string, error: string, words?: string): void {
  if (!makeRoomKnobs.again) return;
  const now = Date.now();
  book.failed.set(key, { until: now + ROOM_SAME_AGAIN_MS, error, ...(words ? { words } : {}) });
  for (const [k, f] of book.failed) if (f.until <= now) book.failed.delete(k);
}

/** 20f2: why the need for `key` is not asked again now (its request got no answer lately), or null. */
function failedLately(book: Book, key: string): string | null {
  if (!makeRoomKnobs.again) return null;
  const f = book.failed.get(key);
  if (!f || f.until <= Date.now()) return null;
  return `asked ${Math.round((Date.now() - (f.until - ROOM_SAME_AGAIN_MS)) / 1000)} s ago for the same (${key.slice(0, 80)}): ${f.words ?? `the model gave no answer (${f.error.slice(0, 100)})`}`;
}

/** For the tests: the requests made for a bot (at the need and ahead), and whether one asked ahead is kept or out. */
export function roomRequests(bot: Bot): { calls: number; pending: boolean; ahead: "none" | "out" | "kept" } {
  const book = bookOf(bot);
  return { calls: book.calls, pending: book.pending, ahead: !book.ahead ? "none" : book.ahead.outcome ? "kept" : "out" };
}

/** For the tests: forgets the room record of a bot. */
export function forgetRoom(bot: Bot): void {
  books.delete(bot);
  thrownBy.delete(bot);
  const named = namedBooks.get(bot);
  if (named) {
    named.throws = [];
    named.back = [];
    delete named.lookedAt;
    delete named.sawPickup;
  }
}

// ---- throw1: what the model named and came back ---------------------------------------------------------------

/** throw1: a stack the model named and the bot picked up again is thrown again by the body within this, in the same step. */
export const ROOM_BACK_MS = 600_000;
/** throw1: the room's words for a stack thrown again (model-facing: the room's line, its events). */
export const BACK_WHY = "picked up again after the model named it to go: thrown out again by the body, the model not asked";

interface NamedThrow {
  t: number;
  at: Vec3Like;
  yaw: number;
  /** The advisor's stamp (the goal and the step) when it was thrown. */
  stamp: string | null;
  ids: Set<number>;
  back: boolean;
}

interface NamedBook {
  throws: NamedThrow[];
  /** Stacks of a remembered throw the bot picked up again, not thrown out since. */
  back: Array<{ name: string; count: number; t: number; stamp: string | null }>;
  /** throw2: when throwBack last looked at what came back, and the newest pickup it saw then (backPending: a newer one, or BACK_LOOK_MS). */
  lookedAt?: number;
  sawPickup?: number;
}

const namedBooks = new WeakMap<Bot, NamedBook>();

const droppedStackOf = (entity: Entity): { name: string; count: number } | null => {
  try {
    const item = (entity as unknown as { getDroppedItem?: () => { name: string; count: number } | null }).getDroppedItem?.();
    return item ? { name: item.name, count: item.count } : null;
  } catch {
    return null;
  }
};

/** throw1: an item entity the bot picked up, noted when it is one of a remembered throw's (pure on the book). */
export function noteNamedBack(book: NamedBook, id: number, stack: { name: string; count: number } | null, now: number): void {
  book.throws = book.throws.filter((t) => now - t.t < ROOM_BACK_MS);
  const from = book.throws.find((t) => t.ids.has(id));
  if (!from) return;
  from.ids.delete(id);
  from.back = true;
  if (stack) book.back.push({ name: stack.name, count: stack.count, t: now, stamp: from.stamp });
  if (book.back.length > 60) book.back.splice(0, book.back.length - 60);
}

function namedBookOf(bot: Bot): NamedBook {
  let book = namedBooks.get(bot);
  if (!book) {
    const made: NamedBook = { throws: [], back: [] };
    namedBooks.set(bot, made);
    book = made;
    if (typeof bot.on === "function") {
      bot.on("playerCollect", (collector: Entity, collected: Entity) => {
        if (!bot.entity || collector?.id !== bot.entity.id) return;
        noteNamedBack(made, collected.id, droppedStackOf(collected), Date.now());
      });
    }
  }
  return book;
}

/** throw1: a throw of the model's word (or one of the body's again) remembered: its item entities, from where, along which way. */
function rememberNamed(bot: Bot, yaw: number, ids: readonly number[], stamp: string | null): void {
  if ((!makeRoomKnobs.back && !makeRoomKnobs.atOnce) || ids.length === 0 || !bot.entity) return;
  const book = namedBookOf(bot);
  const p = bot.entity.position;
  book.throws.push({ t: Date.now(), at: { x: p.x, y: p.y, z: p.z }, yaw, stamp, ids: new Set(ids), back: false });
  if (book.throws.length > 40) book.throws.splice(0, book.throws.length - 40);
}

/**
 * throw1 (pure): the points a throw from `here` goes away from: where the throws from within THROW_BACK_NEAR of here that came back
 * landed about (3 blocks out along their way).
 */
export function backAwayOf(throws: ReadonlyArray<Pick<NamedThrow, "at" | "yaw" | "back">>, here: Vec3Like): Vec3Like[] {
  return throws
    .filter((t) => t.back && Math.hypot(t.at.x - here.x, t.at.y - here.y, t.at.z - here.z) <= THROW_BACK_NEAR)
    .map((t) => ({ x: t.at.x - Math.sin(t.yaw) * 3, y: t.at.y, z: t.at.z - Math.cos(t.yaw) * 3 }));
}

/** throw1: what a throw of the room goes away from: what the call names, and where a throw from here came back. */
function awayOf(bot: Bot, ask: RoomAsk): Vec3Like[] {
  const away = ask.away ?? [];
  if ((!makeRoomKnobs.back && !makeRoomKnobs.atOnce) || !bot.entity) return [...away];
  const book = namedBooks.get(bot);
  return book ? [...away, ...backAwayOf(book.throws, bot.entity.position)] : [...away];
}

/**
 * throw1 (pure): of the stacks carried, the whole ones the body throws again: of each kind that came back in `stamp`'s step within
 * ROOM_BACK_MS, the stacks whose counts together are no more than what came back, the largest first; none of a kind `keep` names.
 */
export function backStacks<S extends { slot: number; name: string; count: number }>(stacks: readonly S[], back: ReadonlyArray<{ name: string; count: number; t: number; stamp: string | null }>, stamp: string | null, keep: (name: string) => boolean, now = Date.now()): S[] {
  const came = new Map<string, number>();
  for (const b of back) if (now - b.t < ROOM_BACK_MS && b.stamp === stamp && !keep(b.name)) came.set(b.name, (came.get(b.name) ?? 0) + b.count);
  const out: S[] = [];
  for (const [name, n] of came) {
    let left = n;
    for (const st of stacks.filter((x) => x.name === name).sort((a, b) => b.count - a.count)) {
      if (st.count > left) continue;
      out.push(st);
      left -= st.count;
    }
  }
  return out;
}

/** throw1: the stacks thrown again now (backStacks with the bot's step and what it keeps); none with the knob off or no model. */
export function backStacksOf(bot: Bot, wanted: readonly string[] = []): ReturnType<typeof stacksOf> {
  if (!makeRoomKnobs.back) return [];
  const book = namedBooks.get(bot);
  const advisor = roomAdvisorOf(bot);
  if (!book || book.back.length === 0 || !advisor) return [];
  book.back = book.back.filter((b) => Date.now() - b.t < ROOM_BACK_MS);
  const stacks = stacksOf(bot);
  const food = foodKeeps(stacks, (name) => !!(bot.registry as { foodsByName?: Record<string, unknown> } | undefined)?.foodsByName?.[name]);
  const keep = new Set([...(roomPurposeOf(bot)?.wanted ?? []), ...wanted, ...roomKeeps(bot), ...roomHeldBack(bot), ...food]);
  return backStacks(stacks, book.back, stampOf(advisor), (name) => keep.has(name));
}

/** throw1: what was thrown again is no longer back (the counts taken off the oldest first). */
function backThrown(bot: Bot, thrown: ReadonlyArray<{ item: string; count: number }>): void {
  const book = namedBooks.get(bot);
  if (!book) return;
  for (const { item, count } of thrown) {
    let left = count;
    for (const b of book.back) {
      if (b.name !== item || left <= 0) continue;
      const take = Math.min(b.count, left);
      b.count -= take;
      left -= take;
    }
  }
  book.back = book.back.filter((b) => b.count > 0);
}

/** For the tests: the room's memory of the model's throws for a bot (remember one, note a pickup, what came back). */
export function namedMemory(bot: Bot): {
  remember: (yaw: number, ids: number[], stamp: string | null) => void;
  collected: (id: number, stack: { name: string; count: number } | null) => void;
  back: () => Array<{ name: string; count: number }>;
} {
  const book = namedBookOf(bot);
  return {
    remember: (yaw, ids, stamp) => rememberNamed(bot, yaw, ids, stamp),
    collected: (id, stack) => noteNamedBack(book, id, stack, Date.now()),
    back: () => book.back.map((b) => ({ name: b.name, count: b.count }))
  };
}

// ---- throw2: what came back, thrown out again at once ------------------------------------------------------------

/** throw2: the room's words for what came back and went out again at once (model-facing: the room's line, its events, roomWords). */
export const BACK_AT_ONCE_WHY = "picked up again after the body threw it out: thrown out again at once by the body, the model not asked";
/** throw2: with stacks come back and no pickup since throwBack last looked, it looks again after this (what it kept may go now). */
export const BACK_LOOK_MS = 5_000;
/** throw2: what the reflex's room chore asks as (reflexes.ts): between programs the room is made at ROOM_RESERVE free or fewer. */
const BETWEEN_PROGRAMS = "between programs";

/**
 * throw2 (pure): what the body throws out again of what came back, as an answer (the reserve check and throwOrder take it as they
 * take the model's): of each kind that came back of the room's throws in `stamp`'s step within ROOM_BACK_MS, the count that came
 * back; of the junk reflex's (`junk`: junk.ts junkCameBack, its spoil now up to what came back), that count; none of a kind `keep`
 * names. The items in the order they came back.
 */
export function backAnswer(back: ReadonlyArray<{ name: string; count: number; t: number; stamp: string | null }>, stamp: string | null, junk: ReadonlyArray<{ name: string; count: number }>, keep: (name: string) => boolean, now = Date.now()): RoomAnswer {
  const came = new Map<string, number>();
  for (const b of back) if (now - b.t < ROOM_BACK_MS && b.stamp === stamp && !keep(b.name)) came.set(b.name, (came.get(b.name) ?? 0) + b.count);
  for (const j of junk) if (j.count > 0 && !keep(j.name)) came.set(j.name, (came.get(j.name) ?? 0) + j.count);
  return { items: [...came].map(([item, count]) => ({ item, count })), reason: BACK_AT_ONCE_WHY };
}

/**
 * throw2: whether something came back to throw out again now: a pickup of a remembered throw (the room's or the junk reflex's) since
 * throwBack last looked, or BACK_LOOK_MS since it did with some still back. Cheap: a call asks it at each of its steps.
 */
export function backPending(bot: Bot, now = Date.now()): boolean {
  if (!makeRoomKnobs.atOnce) return false;
  const newest = newestPickup(bot, now);
  if (newest === 0) return false;
  const book = namedBooks.get(bot);
  return newest > (book?.sawPickup ?? 0) || now - (book?.lookedAt ?? 0) >= BACK_LOOK_MS;
}

/** throw2: the newest pickup of a remembered throw still back (the room's or the junk reflex's), 0 when none. */
function newestPickup(bot: Bot, now = Date.now()): number {
  const book = namedBooks.get(bot);
  let newest = junkBackSince(bot);
  if (book) for (const b of book.back) if (now - b.t < ROOM_BACK_MS && b.t > newest) newest = b.t;
  return newest;
}

/** throw2: looked at what came back now: backPending waits for a newer pickup or BACK_LOOK_MS. */
function lookedAtBack(bot: Bot): void {
  const book = namedBookOf(bot);
  book.lookedAt = Date.now();
  book.sawPickup = newestPickup(bot);
}

const edibleOf = (bot: Bot) => (name: string): boolean => !!(bot.registry as { foodsByName?: Record<string, unknown> } | undefined)?.foodsByName?.[name];

/**
 * throw2: the throws of what came back now: backAnswer with the bot's step, never what the call gathers (`wanted` and the purposes in
 * flight), what the throw keeps or holds back, or food; then the reserve check (a plain block only beyond the 192 kept, a tool only
 * beyond its reserve) and throwOrder, as the model's answer goes. Null when nothing came back.
 */
function backOrderOf(bot: Bot, wanted: readonly string[] = []): { tosses: Toss[]; kept: string[] } | null {
  if (!makeRoomKnobs.atOnce) return null;
  const book = namedBookOf(bot);
  book.back = book.back.filter((b) => Date.now() - b.t < ROOM_BACK_MS);
  const junk = junkCameBack(bot);
  if (book.back.length === 0 && junk.length === 0) return null;
  const stacks = stacksOf(bot);
  const keeps = new Set([...roomKeeps(bot), ...roomHeldBack(bot), ...foodKeeps(stacks, edibleOf(bot))]);
  const keep = new Set([...(roomPurposeOf(bot)?.wanted ?? []), ...wanted, ...keeps]);
  const advisor = roomAdvisorOf(bot);
  const answer = backAnswer(book.back, advisor ? stampOf(advisor) : null, junk, (name) => keep.has(name));
  if (answer.items.length === 0) return { tosses: [], kept: [] };
  const view = reserveViewOf(bot);
  const check = reserveCheckOn(view) ? reserveCheck(answer, view) : null;
  const order = throwOrder(check ? check.answer : answer, stacks, keeps, KEEP_WHY, check ? { reserved: check.reserved, rank: check.rank } : undefined);
  return { tosses: order.tosses, kept: [...order.kept, ...(check?.kept ?? [])] };
}

/** throw2: the slots throwBack would free now (roomAhead counts them as free); 0 with the knob off or nothing come back. */
function backSlotsOf(bot: Bot, wanted: readonly string[]): number {
  return slotsFreed(backOrderOf(bot, wanted)?.tosses ?? []);
}

/**
 * The room's throws along `yaw` (the hand held, turned as a player turns: aim.ts): each toss's stack, whole or a part. What went out,
 * and the item entities it made. throw2: a part's count is taken before the toss (mineflayer's slot holds what is left after it).
 */
async function tossAlong(ctx: ActionContext, yaw: number, tosses: readonly Toss[]): Promise<{ list: Array<{ item: string; count: number }>; ids: number[] }> {
  const { bot } = ctx;
  const thrown = new Map<string, number>();
  const ids: number[] = [];
  const onSpawn = (e: Entity): void => {
    if (e.name === "item" && e.position && bot.entity && e.position.distanceTo(bot.entity.position) < 3) ids.push(e.id);
  };
  bot.on("entitySpawn", onSpawn);
  try {
    await ctx.hand.run(async () => {
      if (bot.usingHeldItem) bot.deactivateItem();
      await aim(bot, yaw, 0, { signal: ctx.signal });
      for (const t of tosses) {
        const item = bot.inventory.slots[t.slot];
        if (!item || item.name !== t.item) continue;
        const n = Math.min(t.count, item.count);
        if (t.whole && item.count === t.count) await guarded(ctx, bot.tossStack(item), { timeoutMs: 5000, what: `throwing out ${t.item}` });
        else await guarded(ctx, bot.toss(item.type, null, n), { timeoutMs: 5000, what: `throwing out ${t.item}` });
        thrown.set(t.item, (thrown.get(t.item) ?? 0) + n);
      }
    });
    await sleep(ctx, 300);
  } finally {
    bot.removeListener("entitySpawn", onSpawn);
  }
  return { list: [...thrown].map(([item, count]) => ({ item, count })), ids };
}

/**
 * throw2 (makeRoomKnobs.atOnce): what came back of the body's throws (backOrderOf) thrown out again at once, whatever the free slots,
 * the way the room throws (away from what the call names, its next steps, and from where a throw from here came back), at a moment
 * the room calls safe; no model asked. A call asks it at each of its steps (backPending first), makeRoom at a need before anything
 * else (`force`: whatever backPending says). Null when nothing came back to throw or it is not the moment (the next step looks again).
 * Its items are no drops to go for (noteThrown) and are remembered as the room's throw: what comes back of them goes out again too.
 */
export async function throwBack(ctx: ActionContext, ask: RoomAsk = {}, force = false): Promise<RoomMade | null> {
  const { bot } = ctx;
  if (!makeRoomKnobs.atOnce || !bot.entity) return null;
  if (!force && !backPending(bot)) return null;
  if (roomUnsafe(bot)) return null;
  lookedAtBack(bot);
  const order = backOrderOf(bot, ask.wanted ?? []);
  if (!order || order.tosses.length === 0) return null;
  const yaw = roomYaw(bot, awayOf(bot, ask));
  if (yaw === null) return null;
  const want = ask.want ?? ROOM_WANT;
  const purpose = roomPurposeOf(bot);
  const asking = [purpose?.asking, ask.asking].filter(Boolean).join(" > ") || "a gathering";
  const wanted = [...new Set([...(purpose?.wanted ?? []), ...(ask.wanted ?? [])])];
  const freeBefore = freeSlotsOf(bot);
  const { list, ids } = await tossAlong(ctx, yaw, order.tosses);
  noteThrown(bot, ids);
  if (list.length === 0) return null;
  backThrown(bot, list);
  junkBackOut(bot, list.map((x) => x.item));
  const advisor = roomAdvisorOf(bot);
  rememberNamed(bot, yaw, ids, advisor ? stampOf(advisor) : null);
  lookedAtBack(bot);
  const freeAfter = freeSlotsOf(bot);
  const book = bookOf(bot);
  book.log.push({ t: Date.now(), thrown: list, reason: BACK_AT_ONCE_WHY, asking, body: true });
  if (book.log.length > 50) book.log.splice(0, book.log.length - 50);
  emit(bot, { asking, wanted, free: freeBefore, want, body: true, back: true, atOnce: true, why: BACK_AT_ONCE_WHY, thrown: list, freeAfter, ...(order.kept.length > 0 ? { kept: order.kept } : {}) });
  if (!ask.quiet) ctx.report?.({ type: "reflex", name: "room", detail: `${asking}: threw out ${itemsWords(list)} again at once, free slots ${freeBefore} to ${freeAfter} (${BACK_AT_ONCE_WHY})` });
  return { thrown: list, atOnce: list, reason: BACK_AT_ONCE_WHY, freeBefore, freeAfter, final: freeAfter >= want, thrownIds: ids };
}

/** Two room-makings of one need as one record: the first's free slots before, both throws, the second's end. */
function joinMade(a: RoomMade | null, b: RoomMade | null): RoomMade | null {
  if (!a) return b;
  if (!b) return a;
  const junk = [...(a.junk ?? []), ...(b.junk ?? [])];
  const again = [...(a.again ?? []), ...(b.again ?? [])];
  const atOnce = [...(a.atOnce ?? []), ...(b.atOnce ?? [])];
  return {
    ...b,
    reason: b.reason || a.reason,
    freeBefore: a.freeBefore,
    thrown: [...a.thrown, ...b.thrown],
    thrownIds: [...a.thrownIds, ...b.thrownIds],
    ...(junk.length > 0 ? { junk } : {}),
    ...(again.length > 0 ? { again } : {}),
    ...(atOnce.length > 0 ? { atOnce } : {})
  };
}

// ---- 10l: what the body threw is no drop to pick up --------------------------------------------------------

/**
 * The item entities a room's throw made, per bot, with when: kept THROWN_KEEP_MS. 10l (z10a-s5, 205.7 to 210.3 min): in
 * the warped forest each kill's pickup (combat.ts collectFromDeath takes every item within 6 of the death) went for the
 * junk the last kill's room had thrown there (warped nylium, roots, basalt, rabbit hide, a stone pickaxe, wool), asked the
 * model for room for it and threw the next lot: 9 of the task's 40 requests in 5 minutes, and at the cap no room for a
 * pearl. pickUpNewDrops (blocks.ts) leaves these alone, as a player does not pick up what they just threw away.
 */
const thrownBy = new WeakMap<Bot, Map<number, number>>();
export const THROWN_KEEP_MS = 600_000;

export function noteThrown(bot: Bot, ids: readonly number[]): void {
  if (ids.length === 0) return;
  let m = thrownBy.get(bot);
  if (!m) thrownBy.set(bot, (m = new Map()));
  const now = Date.now();
  for (const id of ids) m.set(id, now);
  for (const [id, t] of m) if (now - t > THROWN_KEEP_MS) m.delete(id);
}

/** The ids of the item entities the body's room threw lately (none to go for). */
export function thrownByBody(bot: Bot): ReadonlySet<number> {
  const m = thrownBy.get(bot);
  if (!m) return new Set();
  const now = Date.now();
  return new Set([...m].filter(([, t]) => now - t <= THROWN_KEEP_MS).map(([id]) => id));
}

/** What was thrown out since `since`, in words with the model's reasons; null when nothing was. */
export function roomThrownSince(bot: Bot, since: number): string | null {
  const log = bookOf(bot).log.filter((e) => e.t >= since && e.thrown.length > 0);
  if (log.length === 0) return null;
  return log.map((e) => `threw out ${itemsWords(e.thrown)} (${e.body ? e.reason : `the model: ${e.reason || "no reason given"}`})`).join("; ");
}

/** The last room-making (thrown or kept) since `since`, for the observation. */
export function lastRoom(bot: Bot, since = 0): Book["log"][number] | null {
  const log = bookOf(bot).log.filter((e) => e.t >= since);
  return log[log.length - 1] ?? null;
}

/** Room made this recently is named in the observation. */
export const ROOM_SAID_MS = 180_000;

/**
 * The observation's ROOM line: room made lately (what went out and the model's reason, or that it kept everything), and
 * at the reserve the rule in a few words; null when neither.
 */
export function roomLine(bot: Bot, free: number, now = Date.now()): string | null {
  const last = lastRoom(bot, now - ROOM_SAID_MS);
  const ago = last ? `${Math.round((now - last.t) / 1000)} s ago` : "";
  const made = !last ? "" : last.thrown.length > 0 ? `${ago} it threw out ${itemsWords(last.thrown)} for ${last.asking} (${last.body ? last.reason : `the model: ${last.reason || "no reason given"}`})` : `${ago} the model kept everything for ${last.asking} (${last.reason || "no reason given"})`;
  if (free > ROOM_RESERVE) return made ? `ROOM: ${made}.` : null;
  const rule = roomAdvisorOf(bot)
    ? "when a gathering, a pickup or the time between programs needs a slot, the body asks the model what the task can spare and throws that out"
    : "no model to ask what can go: the body throws nothing out by itself beyond the spoil blocks";
  return `ROOM (${free} free slot${free === 1 ? "" : "s"}): ${rule}${made ? `; ${made}` : ""}.`;
}

function emit(bot: Bot, data: Record<string, unknown>): void {
  try {
    (bot.emit as (event: string, data: unknown) => boolean)("room_made", data);
  } catch {
    // a listener's trouble is not the room's
  }
}

const kindsOf = (stacks: ReadonlyArray<{ name: string }>): string => [...new Set(stacks.map((s) => s.name))].sort().join(",");

/** After an answer that kept everything, the same kinds carried are not asked about for a while (8j). */
const quietFor = (book: Book, kinds: string): boolean => !!book.quiet && book.quiet.kinds === kinds && Date.now() < book.quiet.until;

/**
 * The request for room: what asks and what it gathers, the free slots and how many are wanted, the slots, the worn, the kit.
 * room1: `leaveOut`, the kinds the body throws first (junkStacksOf) when the request goes out ahead of them: not shown.
 */
function requestOf(bot: Bot, stacks: ReturnType<typeof stacksOf>, asking: string, wanted: string[], free: number, want: number, must = false, leaveOut: ReadonlySet<string> = new Set()): RoomRequest {
  const at = (i: number): string | null => bot.inventory.slots[i]?.name ?? null;
  // dia1: the diamonds left out while they make gear (roomHeldBack): the model does not name them.
  const held = roomHeldBack(bot);
  // dia1, part two: the reserves the body keeps, wanted and carried (roomReserveKnobs.words).
  const view = roomReserveKnobs.words ? reserveViewOf(bot) : null;
  const reserves = view ? reserveWords(reservesOf(view), view.stacks, reserveCheckOn(view)) : null;
  return {
    asking,
    wanted,
    free,
    slotsWanted: want,
    slots: stacks.filter((s) => !held.has(s.name) && !leaveOut.has(s.name)).map((s): RoomSlot => ({ name: s.name, count: s.count, ...(s.uses ? { uses: s.uses } : {}) })),
    worn: { head: at(5), chest: at(6), legs: at(7), feet: at(8), offhand: at(45) },
    kit: kitLines(),
    dimension: normalizeDimension(bot.game?.dimension),
    ...(must ? { must: true } : {}),
    ...(reserves ? { reserves } : {})
  };
}

// ---- 8t: asked ahead ---------------------------------------------------------------------------------

/**
 * 8t: at this many free slots or fewer the request goes out ahead, in the background: two more than where a gathering
 * asks at the need (free under ROOM_RESERVE), one more than between programs and in a cave (at ROOM_RESERVE). The z4
 * runs' 98 requests (1.3 to 19.7 s, median 10 s, every one stood through): from 3 free to the need took longer than the
 * request in 90 (from 2: 79, from 4: 95); the step changed in between in 16 (from 4: 25). docs/phases/8t.md.
 */
export const ROOM_AHEAD_AT = ROOM_RESERVE + 1;

/**
 * 8t: the free slots a request ahead asks for: as many freed as a request at the need would ask for (ROOM_WANT from
 * ROOM_RESERVE - 1 free), so that the throw at the need leaves ROOM_WANT free as 8j's did.
 */
export function aheadWant(free: number): number {
  return Math.max(ROOM_WANT, free + ROOM_WANT - (ROOM_RESERVE - 1));
}

function stampOf(advisor: RoomAdvisor): string | null {
  try {
    return advisor.stamp?.() ?? null;
  } catch {
    return null;
  }
}

const itemName = (item: string): string => item.replace(/^minecraft:/, "").trim();

function carriedOf(stacks: ReadonlyArray<{ name: string; count: number }>): Record<string, number> {
  const out: Record<string, number> = {};
  for (const s of stacks) out[s.name] = (out[s.name] ?? 0) + s.count;
  return out;
}

/**
 * 8t: the request for room made ahead: with the free slots down to ROOM_AHEAD_AT and a model to ask, none out, no
 * answer kept for this step (one kept from another advisor or an older step is dropped), not after the model kept
 * everything for the same things carried (8j's pause), and no room being made, the request goes out in the background
 * with the inventory as it is now; its answer is kept for the need (makeRoom). Nothing is thrown here. True when a
 * request went out.
 */
export function roomAhead(bot: Bot): boolean {
  if (!bot.entity || bot.health <= 0) return false;
  const advisor = roomAdvisorOf(bot);
  if (!advisor) return false;
  const book = bookOf(bot);
  if (book.pending || book.making > 0) return false;
  const purpose = roomPurposeOf(bot);
  // room1 (junkStacksOf): the junk the need throws first counts as free here, and the request goes out without it.
  const junk = junkStacksOf(bot, purpose?.wanted ?? []);
  const junkKinds = new Set(junk.map((s) => s.name));
  // throw1 (backStacksOf): and the stacks that came back, which the need throws again before it asks. throw2: what throwBack frees.
  const near = freeSlotsOf(bot) + junk.length;
  const free = near > ROOM_AHEAD_AT ? near : near + (makeRoomKnobs.atOnce ? backSlotsOf(bot, purpose?.wanted ?? []) : backStacksOf(bot, purpose?.wanted ?? []).length);
  if (free > ROOM_AHEAD_AT) return false;
  if (book.ahead) {
    // Kept for this step: the need throws by it (or finds what it names gone, and asks again then).
    if (book.ahead.advisor === advisor && book.ahead.stamp === stampOf(advisor)) return false;
    book.ahead = null;
  }
  const stacks = stacksOf(bot);
  if (quietFor(book, kindsOf(stacks.filter((s) => !junkKinds.has(s.name))))) return false;
  // 20f2: not again for the same items while their last request's failure is fresh.
  const key = roomNeedKey(purpose?.wanted ?? [], purpose?.asking || "a gathering");
  if (failedLately(book, key)) return false;
  const request = requestOf(bot, stacks, purpose?.asking || "a gathering", purpose?.wanted ?? [], free, aheadWant(free), false, junkKinds);
  const ahead: Ahead = { advisor, stamp: stampOf(advisor), request, carried: carriedOf(stacks), t0: Date.now(), outcome: null, settled: Promise.resolve() };
  book.pending = true;
  book.calls += 1;
  book.ahead = ahead;
  const settle = (outcome: NonNullable<Ahead["outcome"]>): void => {
    ahead.outcome = outcome;
    book.pending = false;
    // 20f2: no answer: the same items not asked again within the guard's time.
    if (!outcome.answer) noteFailed(book, key, outcome.error ?? "none");
  };
  let call: Promise<RoomOutcome>;
  try {
    // Not the call's signal: the answer outlives the call that was running (the next gathering uses it).
    call = advisor.advise(request, AbortSignal.timeout(ROOM_TIMEOUT_MS));
  } catch (e) {
    call = Promise.reject(e);
  }
  ahead.settled = call.then(
    (o) => settle({ answer: o.answer, ...(o.error ? { error: o.error } : {}), tokens: { in: o.inputTokens, out: o.outputTokens }, ms: Date.now() - ahead.t0 }),
    (e: unknown) => settle({ answer: null, error: e instanceof Error ? e.message : String(e), tokens: { in: 0, out: 0 }, ms: Date.now() - ahead.t0 })
  );
  return true;
}

/** 8t: the request ahead looked at after each change of the inventory (body.ts, with the body's other watchers). */
export function watchRoomAhead(bot: Bot): void {
  let queued = false;
  bot.inventory.on("updateSlot", () => {
    if (queued) return;
    queued = true;
    setImmediate(() => {
      queued = false;
      try {
        roomAhead(bot);
      } catch {
        // the next change looks again
      }
    });
  });
}

/**
 * 8t: why an answer asked ahead does not hold now, or null when it does: asked of another advisor (another task), no
 * answer, the step changed since, an item it names carried now in fewer than it named (gone or used), or what the call
 * in flight gathers now and did not gather then. 14d: or a tool or armour piece (a stack of one with its uses, as the
 * request showed it) it names a part of, of which fewer are carried now than when asked: which one the model meant to
 * go, and how many it meant to stay, the answer does not say. z13i-s3 (df303ec1, 297.1 min): asked with three stone
 * pickaxes carried, one at 9 % ("two stone pickaxes remain"), the worn one broke at 297.9 and the need at 298.8 threw one
 * of the two whole ones on that answer, 30 s before the End, where the last one broke with 4 crystals left.
 * ROOM_AHEAD_TOOLS=off: the line's rule. dia1: or an item the throw holds back now (`held`, roomHeldBack: the diamonds while they
 * make gear), named when it was not yet held back: asked anew, the request leaves it out. Or the diamonds held back when it was
 * asked (left out of its request) and not now, still carried: the rest after the gear, which the model never saw (the dia1
 * server test: asked ahead while the gear's table stood, the room after it kept the last diamond): asked anew, they are shown.
 */
export function aheadStale(ahead: Pick<Ahead, "advisor" | "stamp" | "carried" | "outcome" | "request">, advisor: RoomAdvisor, stacks: ReadonlyArray<{ name: string; count: number }>, wanted: readonly string[], held: ReadonlySet<string> = new Set()): string | null {
  if (ahead.advisor !== advisor) return "asked of another task's model";
  const answer = ahead.outcome?.answer;
  if (!answer) return `no answer (${(ahead.outcome?.error ?? "none").slice(0, 120)})`;
  if (ahead.stamp !== stampOf(advisor)) return "the step changed since";
  const now = carriedOf(stacks);
  if (diamondGearKnobs.make && diamondGearKnobs.room && (ahead.carried.diamond ?? 0) > 0 && (now.diamond ?? 0) > 0 && !held.has("diamond") && !(ahead.request.slots ?? []).some((s) => s.name === "diamond")) {
    return "diamond: held back when asked, the rest the model's now";
  }
  for (const { item, count } of answer.items) {
    const name = itemName(item);
    if (!name || !(count > 0)) continue;
    if (wanted.includes(name) && !ahead.request.wanted.includes(name)) return `${name} is what the bot gathers now`;
    if (held.has(name)) return `${name}: kept for diamond gear now`;
    const named = Math.min(count, ahead.carried[name] ?? 0);
    if ((now[name] ?? 0) < named) return `${name}: ${named} named, ${now[name] ?? 0} carried now`;
    const was = ahead.carried[name] ?? 0;
    const tool = (ahead.request.slots ?? []).some((s) => s.name === name && s.uses !== undefined);
    if (aheadToolsOn() && tool && count < was && (now[name] ?? 0) < was) return `${name}: ${count} of ${was} named, ${now[name] ?? 0} carried now`;
  }
  return null;
}

/** 14d: an answer asked ahead drops when a tool it names a part of went down since (ROOM_AHEAD_TOOLS=off: the line's rule). */
export const aheadToolsOn = (): boolean => (process.env.ROOM_AHEAD_TOOLS ?? "on").trim().toLowerCase() !== "off";

/** 8t: the answer asked ahead in today's counts: an item named with all that was carried of it is all of it now. */
export function aheadAnswer(ahead: Pick<Ahead, "carried" | "outcome">, stacks: ReadonlyArray<{ name: string; count: number }>): RoomAnswer {
  const answer = ahead.outcome?.answer ?? { items: [], reason: "" };
  const now = carriedOf(stacks);
  return {
    reason: answer.reason,
    items: answer.items.map(({ item, count }) => {
      const name = itemName(item);
      const was = ahead.carried[name] ?? 0;
      return { item: name, count: was > 0 && count >= was ? Math.max(count, now[name] ?? 0) : count };
    })
  };
}

/** Resolves when `settled` does, or at once when `signal` stops. */
function untilSettled(settled: Promise<void>, signal: AbortSignal): Promise<void> {
  if (signal.aborted) return Promise.resolve();
  return new Promise((resolve) => {
    const stop = (): void => resolve();
    signal.addEventListener("abort", stop, { once: true });
    void settled.then(() => {
      signal.removeEventListener("abort", stop);
      resolve();
    });
  });
}

// ---- asking and throwing -----------------------------------------------------------------------------

export interface RoomAsk {
  /** Free slots wished for after (default ROOM_WANT). */
  want?: number;
  /** What the call gathers besides its purpose's (a drop's name). */
  wanted?: string[];
  /** Besides the purposes in flight (default "a gathering"). */
  asking?: string;
  /** What the bot goes for next: thrown away from it. */
  away?: Vec3Like[];
  /** No event of its own (a reaction's line carries the outcome). */
  quiet?: boolean;
  /**
   * 10l: room for a MUST_PICK item (a pearl, a rod, an eye): asked of the model past the task's cap and past its last
   * "nothing to spare"; with no answer, or one that frees no slot, the body throws the least needed stack itself.
   */
  must?: boolean;
  /**
   * 20f2 (makeRoomKnobs.net): room for a craft's result or a take's logs: the model asked first, as ever; when its answer
   * fails, names nothing carried or frees no slot (or it said "nothing to spare" lately, or failed for the same within the
   * guard's time), the body throws the least needed stack itself (bodyThrow), as for a pearl.
   */
  net?: boolean;
}

/**
 * Makes room: asks the model what can go (roomChoice.ts) and throws that out, at a safe moment, where it lands out of
 * reach. Never throws by guessing: with no model, no answer, or an answer that names nothing carried, nothing goes.
 * 8t: an answer asked ahead (roomAhead) is thrown by at once while it holds (aheadStale), one still out waited for.
 */
export async function makeRoom(ctx: ActionContext, ask: RoomAsk = {}): Promise<RoomMade> {
  const book = bookOf(ctx.bot);
  book.making += 1;
  try {
    const want = ask.want ?? ROOM_WANT;
    // throw2 (makeRoomKnobs.atOnce): what came back of the body's throws out again first, whatever the free slots.
    const cameBack = makeRoomKnobs.atOnce && newestPickup(ctx.bot) > 0;
    const once = await throwBack(ctx, ask, true);
    if (once && once.freeAfter >= want) return once;
    // throw2: between programs the room is made at ROOM_RESERVE free or fewer (roomWantedBetween): above it the chore came for
    // what came back alone, and ends here.
    const freeNow = freeSlotsOf(ctx.bot);
    if (ask.asking === BETWEEN_PROGRAMS && (once || cameBack) && freeNow > ROOM_RESERVE) return once ? { ...once, final: true } : { thrown: [], reason: "", freeBefore: freeNow, freeAfter: freeNow, final: true, thrownIds: [], skipped: "room enough between programs" };
    // room1 (roomKitKnobs.junkFirst): the junk first, by the body; the model only for the slots it leaves short.
    const junk = await junkFirstThrow(ctx, ask, book);
    if (junk && junk.freeAfter >= want) return joinMade(once, junk)!;
    // throw1 (makeRoomKnobs.back): then what the model named and came back, by the body again.
    const back = await backThrow(ctx, ask, book);
    const first = joinMade(joinMade(once, junk), back);
    if (!first) return await makeRoomNow(ctx, ask, book);
    if (first.freeAfter >= want) return first;
    // throw1, throw2: the model's word in this step left the inventory there: above the reserve it is not asked again for a slot or two.
    if ((back || once) && first.freeAfter > ROOM_RESERVE && ask.must !== true) return { ...first, final: true };
    return joinMade(first, await makeRoomNow(ctx, ask, book))!;
  } finally {
    book.making -= 1;
  }
}

/**
 * room1 (roomChoice.ts junkFirst, roomKitKnobs.junkFirst): the stacks the room throws first now. None with the knob off or with no
 * model to ask (8j: without one the body throws nothing by guessing); never a kind the call gathers (`wanted` and the purposes
 * in flight), the task's goal or step names (the advisor's stamp), nor one the throw keeps or holds back.
 */
export function junkStacksOf(bot: Bot, wanted: readonly string[] = []): ReturnType<typeof stacksOf> {
  if (!roomKitKnobs.junkFirst) return [];
  const advisor = roomAdvisorOf(bot);
  if (!advisor) return [];
  const words = stampOf(advisor) ?? "";
  const keep = new Set([...(roomPurposeOf(bot)?.wanted ?? []), ...wanted, ...roomKeeps(bot), ...roomHeldBack(bot)]);
  return junkFirst(stacksOf(bot), (name) => keep.has(name) || namesItem(words, name));
}

/**
 * room1, the owner's word of 2026-12-12 ("first throw away useless things he really does not need, like spider eyes or bones"):
 * the junk (junkStacksOf) thrown whole by the body before the model is asked, the way the room throws (away from what the bot
 * goes for, out of its own reach), at a moment the room calls safe. Null when there is room enough, no junk, or it is not the
 * moment (the rest of makeRoom says why). Its items are no drops to go for (noteThrown).
 */
async function junkFirstThrow(ctx: ActionContext, ask: RoomAsk, book: Book): Promise<RoomMade | null> {
  const { bot } = ctx;
  const want = ask.want ?? ROOM_WANT;
  const freeBefore = freeSlotsOf(bot);
  if (freeBefore >= want) return null;
  const junk = junkStacksOf(bot, ask.wanted ?? []);
  if (junk.length === 0 || roomUnsafe(bot)) return null;
  const yaw = roomYaw(bot, awayOf(bot, ask)) ?? (ask.must === true ? bot.entity.yaw : null);
  if (yaw === null) return null;
  const purpose = roomPurposeOf(bot);
  const asking = [purpose?.asking, ask.asking].filter(Boolean).join(" > ") || "a gathering";
  const wanted = [...new Set([...(purpose?.wanted ?? []), ...(ask.wanted ?? [])])];
  const thrown = new Map<string, number>();
  const thrownIds: number[] = [];
  const onSpawn = (e: Entity): void => {
    if (e.name === "item" && e.position && bot.entity && e.position.distanceTo(bot.entity.position) < 3) thrownIds.push(e.id);
  };
  bot.on("entitySpawn", onSpawn);
  try {
    await ctx.hand.run(async () => {
      if (bot.usingHeldItem) bot.deactivateItem();
      await aim(bot, yaw, 0, { signal: ctx.signal });
      for (const s of junk) {
        const item = bot.inventory.slots[s.slot];
        if (!item || item.name !== s.name) continue;
        const count = item.count;
        await guarded(ctx, bot.tossStack(item), { timeoutMs: 5000, what: `throwing out ${s.name}` });
        thrown.set(s.name, (thrown.get(s.name) ?? 0) + count);
      }
    });
    await sleep(ctx, 300);
  } finally {
    bot.removeListener("entitySpawn", onSpawn);
  }
  noteThrown(bot, thrownIds);
  const list = [...thrown].map(([item, count]) => ({ item, count }));
  if (list.length === 0) return null;
  // throw2: remembered as the room's throws are: what comes back of it goes out again at once.
  if (makeRoomKnobs.atOnce) {
    const advisor = roomAdvisorOf(bot);
    rememberNamed(bot, yaw, thrownIds, advisor ? stampOf(advisor) : null);
  }
  const freeAfter = freeSlotsOf(bot);
  book.log.push({ t: Date.now(), thrown: list, reason: JUNK_FIRST_WHY, asking, body: true });
  if (book.log.length > 50) book.log.splice(0, book.log.length - 50);
  emit(bot, { asking, wanted, free: freeBefore, want, body: true, junkFirst: true, why: JUNK_FIRST_WHY, thrown: list, freeAfter });
  if (!ask.quiet) ctx.report?.({ type: "reflex", name: "room", detail: `${asking}: threw out ${itemsWords(list)} first, free slots ${freeBefore} to ${freeAfter} (${JUNK_FIRST_WHY})` });
  return { thrown: list, junk: list, reason: JUNK_FIRST_WHY, freeBefore, freeAfter, final: freeAfter >= want, thrownIds };
}

/**
 * throw1 (makeRoomKnobs.back): the stacks the model named that the bot picked up again (backStacksOf), thrown whole by the body before
 * the model is asked, the way the room throws and away from where a throw from here came back (awayOf), at a moment the room calls
 * safe. Null when there is room enough, nothing came back, or it is not the moment. Its items are no drops to go for (noteThrown),
 * and remembered as the model's throw was: what comes back of them again is thrown again too.
 */
async function backThrow(ctx: ActionContext, ask: RoomAsk, book: Book): Promise<RoomMade | null> {
  const { bot } = ctx;
  const want = ask.want ?? ROOM_WANT;
  const freeBefore = freeSlotsOf(bot);
  if (freeBefore >= want) return null;
  const again = backStacksOf(bot, ask.wanted ?? []);
  if (again.length === 0 || roomUnsafe(bot)) return null;
  const yaw = roomYaw(bot, awayOf(bot, ask)) ?? (ask.must === true ? bot.entity.yaw : null);
  if (yaw === null) return null;
  const purpose = roomPurposeOf(bot);
  const asking = [purpose?.asking, ask.asking].filter(Boolean).join(" > ") || "a gathering";
  const wanted = [...new Set([...(purpose?.wanted ?? []), ...(ask.wanted ?? [])])];
  const thrown = new Map<string, number>();
  const thrownIds: number[] = [];
  const onSpawn = (e: Entity): void => {
    if (e.name === "item" && e.position && bot.entity && e.position.distanceTo(bot.entity.position) < 3) thrownIds.push(e.id);
  };
  bot.on("entitySpawn", onSpawn);
  try {
    await ctx.hand.run(async () => {
      if (bot.usingHeldItem) bot.deactivateItem();
      await aim(bot, yaw, 0, { signal: ctx.signal });
      for (const s of again) {
        const item = bot.inventory.slots[s.slot];
        if (!item || item.name !== s.name || item.count !== s.count) continue;
        await guarded(ctx, bot.tossStack(item), { timeoutMs: 5000, what: `throwing out ${s.name}` });
        thrown.set(s.name, (thrown.get(s.name) ?? 0) + s.count);
      }
    });
    await sleep(ctx, 300);
  } finally {
    bot.removeListener("entitySpawn", onSpawn);
  }
  noteThrown(bot, thrownIds);
  const list = [...thrown].map(([item, count]) => ({ item, count }));
  if (list.length === 0) return null;
  backThrown(bot, list);
  const advisor = roomAdvisorOf(bot);
  rememberNamed(bot, yaw, thrownIds, advisor ? stampOf(advisor) : null);
  const freeAfter = freeSlotsOf(bot);
  book.log.push({ t: Date.now(), thrown: list, reason: BACK_WHY, asking, body: true });
  if (book.log.length > 50) book.log.splice(0, book.log.length - 50);
  emit(bot, { asking, wanted, free: freeBefore, want, body: true, back: true, why: BACK_WHY, thrown: list, freeAfter });
  if (!ask.quiet) ctx.report?.({ type: "reflex", name: "room", detail: `${asking}: threw out ${itemsWords(list)} again, free slots ${freeBefore} to ${freeAfter} (${BACK_WHY})` });
  return { thrown: list, again: list, reason: BACK_WHY, freeBefore, freeAfter, final: freeAfter >= want, thrownIds };
}

async function makeRoomNow(ctx: ActionContext, ask: RoomAsk, book: Book): Promise<RoomMade> {
  const { bot } = ctx;
  const want = ask.want ?? ROOM_WANT;
  const must = ask.must === true;
  // 20f2: the body's own throw after the model's word, for a craft's result or a take's logs.
  const net = ask.net === true && makeRoomKnobs.net;
  const freeBefore = freeSlotsOf(bot);
  let waitedMs = 0;
  const done = (extra: Partial<RoomMade> & { skipped?: string }): RoomMade => ({ thrown: [], reason: "", freeBefore, freeAfter: freeSlotsOf(bot), final: false, thrownIds: [], ...(waitedMs > 0 ? { waitedMs } : {}), ...extra });
  if (freeBefore >= want) return done({ skipped: "room enough", final: true });
  const advisor = roomAdvisorOf(bot);
  // 10l: room for a MUST_PICK item is made whatever the model does: the body's own throw (bodyThrow) where it has none to give.
  if (!advisor) return must ? bodyThrow(ctx, ask, book, freeBefore, "no model to ask") : done({ skipped: "no model to ask what can go (nothing is thrown out by guessing)", final: true });
  // 8t: a request asked ahead of this advisor and still out is waited for below (the need is now, as 8j waited for its own).
  if (book.pending && !(book.ahead && !book.ahead.outcome && book.ahead.advisor === advisor)) return must ? bodyThrow(ctx, ask, book, freeBefore, "a request for room is under way") : done({ skipped: "a request for room is under way" });
  const unsafe = roomUnsafe(bot);
  if (unsafe) return done({ skipped: `not now: ${unsafe}` });
  if (!must && roomYaw(bot, ask.away) === null) return done({ skipped: "no room round the bot to throw into (3 open blocks, no water or lava)" });
  const purpose = roomPurposeOf(bot);
  const asking = [purpose?.asking, ask.asking].filter(Boolean).join(" > ") || "a gathering";
  const wanted = [...new Set([...(purpose?.wanted ?? []), ...(ask.wanted ?? [])])];
  let answer: RoomAnswer | null = null;
  let error: string | undefined;
  let tokens = { in: 0, out: 0 };
  let ms = 0;
  /** 8t: the request asked ahead, for the trace: what it was asked with, and why it was dropped. */
  let ahead: Record<string, unknown> | undefined;
  const key = roomNeedKey(wanted, asking);
  const kept = book.ahead;
  if (kept) {
    if (kept.advisor === advisor && !kept.outcome) {
      const w0 = Date.now();
      await untilSettled(kept.settled, ctx.signal);
      waitedMs += Date.now() - w0;
      if (ctx.signal.aborted) return done({ skipped: "stopped while the model was asked", ms: waitedMs });
    }
    // Used now, or asked anew below: either way not kept for another need.
    if (book.ahead === kept) book.ahead = null;
    const stacksNow = stacksOf(bot);
    const stale = aheadStale(kept, advisor, stacksNow, wanted, roomHeldBack(bot));
    ahead = { asking: kept.request.asking, free: kept.request.free, want: kept.request.slotsWanted, ms: kept.outcome?.ms, agoMs: Date.now() - kept.t0, ...(stale ? { dropped: stale } : {}) };
    if (!stale && kept.outcome) {
      answer = aheadAnswer(kept, stacksNow);
      tokens = kept.outcome.tokens;
      ms = kept.outcome.ms;
    }
  }
  const kinds = kindsOf(stacksOf(bot));
  if (!answer) {
    if (!must && book.quiet && quietFor(book, kinds)) {
      const words = `asked ${Math.round((Date.now() - (book.quiet.until - ROOM_QUIET_MS)) / 1000)} s ago with the same things carried: nothing to spare (the model: ${book.quiet.reason})`;
      // 20f2: the model's word stands; for a craft's result or a take's logs the body's own throw after it.
      if (net) return bodyThrow(ctx, { ...ask, asking }, book, freeBefore, words);
      return done({ skipped: words, reason: book.quiet.reason, final: true });
    }
    // 20f2 (makeRoomKnobs.again): the same items' request got no answer lately: not asked again so soon (a pearl's is).
    const lately = must ? null : failedLately(book, key);
    if (lately) {
      if (net) return bodyThrow(ctx, { ...ask, asking }, book, freeBefore, lately);
      return done({ skipped: `${lately}: not asked again yet`, ms: 0 });
    }
    const request = requestOf(bot, stacksOf(bot), asking, wanted, freeBefore, want, must);
    book.pending = true;
    book.calls += 1;
    const t0 = Date.now();
    try {
      // 10k: the model's answer waited for: a wait of its own (standstill.ts).
      const outcome = await waitingOnPurpose(bot, "the model choosing what to throw out", () => advisor.advise(request, AbortSignal.any([ctx.signal, AbortSignal.timeout(ROOM_TIMEOUT_MS)])));
      answer = outcome.answer;
      error = outcome.error;
      tokens = { in: outcome.inputTokens, out: outcome.outputTokens };
    } catch (e) {
      error = e instanceof Error ? e.message : String(e);
    } finally {
      book.pending = false;
    }
    ms = Date.now() - t0;
    waitedMs += ms;
    if (ctx.signal.aborted) return done({ skipped: "stopped while the model was asked", ms });
    if (!answer) {
      emit(bot, { asking, wanted, free: freeBefore, want, ms, waitedMs, tokens, error: (error ?? "no answer").slice(0, 200), ...(ahead ? { ahead } : {}) });
      noteFailed(book, key, error ?? "none");
      if (must) return bodyThrow(ctx, ask, book, freeBefore, `the model gave no answer (${(error ?? "none").slice(0, 120)})`);
      if (net) return bodyThrow(ctx, { ...ask, asking }, book, freeBefore, `the model gave no answer (${(error ?? "none").slice(0, 120)})`);
      return done({ skipped: `the model gave no answer (${(error ?? "none").slice(0, 120)}): nothing thrown out`, ms });
    }
  }
  // dia1, part two (roomReserves.ts reserveCheck, roomReserveKnobs.check): what the answer names of the reserves is taken out;
  // of a tool's pieces the throw takes only those beyond its reserve, the most worn and the worst first.
  const view = reserveViewOf(bot);
  const check = reserveCheckOn(view) ? reserveCheck(answer, view) : null;
  const reserveKept = check?.kept ?? [];
  // dia1: the diamonds kept while they make gear (roomHeldBack), beside the End run's keeps. 25f (roomFood.ts, roomFoodKnobs.keep):
  // and food, whatever the model names: "kept by the body: sweet_berries (food: never thrown out)" in the room's line.
  const named = check ? check.answer : answer;
  const foodKept = foodKeeps(stacksOf(bot), (name) => !!(bot.registry as { foodsByName?: Record<string, unknown> } | undefined)?.foodsByName?.[name]);
  const keepWhy = foodKept.size > 0 ? { ...KEEP_WHY, ...Object.fromEntries([...foodKept].map((n) => [n, FOOD_KEPT_WHY])) } : KEEP_WHY;
  const order = throwOrder(named, stacksOf(bot), new Set([...roomKeeps(bot), ...roomHeldBack(bot), ...foodKept]), keepWhy, check ? { reserved: check.reserved, rank: check.rank } : undefined);
  const foodNamed = [...new Set(named.items.map((i) => i.item.replace(/^minecraft:/, "").trim()))].filter((n) => foodKept.has(n));
  const keptWords = [...order.kept, ...reserveKept];
  const reserveField = reserveKept.length > 0 ? { reserveKept } : {};
  if (order.tosses.length === 0 && must) {
    emit(bot, { asking, wanted, free: freeBefore, want, ms, waitedMs, tokens, answer, refused: order.refused, ...reserveField, ...(ahead ? { ahead } : {}) });
    return bodyThrow(ctx, ask, book, freeBefore, reserveKept.length > 0 ? `the model named only reserves the body keeps (${reserveKept.join(", ")})` : foodNamed.length > 0 ? `the model named only food, never thrown out (${foodNamed.join(", ")})` : `the model named nothing carried to throw (${answer.reason || "no reason given"})`);
  }
  // dia1, part two: the model named only reserves: no "kept everything" (it would have thrown); the same need not asked again
  // within ROOM_SAME_AGAIN_MS (20f2's guard), the net's throw after it for a craft's result or a take's logs.
  if (order.tosses.length === 0 && reserveKept.length > 0) {
    // 25f: and the food it named, kept too (roomFood.ts).
    const words = `the model named only reserves the body keeps (${reserveKept.join(", ")})${foodNamed.length > 0 ? ` and food, never thrown out (${foodNamed.join(", ")})` : ""}`;
    noteFailed(book, key, "reserves only", words);
    emit(bot, { asking, wanted, free: freeBefore, want, ms, waitedMs, tokens, answer, refused: order.refused, kept: keptWords, ...reserveField, ...(ahead ? { ahead } : {}) });
    if (!ask.quiet) ctx.report?.({ type: "reflex", name: "room", detail: `${asking}: ${freeBefore} free slots; ${words}${order.refused.length ? `; named but not carried: ${order.refused.join(", ")}` : ""}` });
    if (net) return bodyThrow(ctx, { ...ask, asking }, book, freeBefore, words);
    return done({ reason: answer.reason, skipped: `${words}: nothing thrown out`, ms });
  }
  // 25f (roomFood.ts): the model named only food, which the body keeps: nothing else carried is spare by its word, so as "kept
  // everything" (8j's quiet for the same things carried; final: a gathering with no slot for its food stops, gatherFood.ts), in
  // the words of the food kept; for a craft's result or a take's logs the net's throw after it (leastNeeded: never food).
  if (order.tosses.length === 0 && foodNamed.length > 0) {
    const words = `the model named only food, never thrown out (${foodNamed.join(", ")})`;
    // The ROOM line's (roomLine: "the model kept everything for <asking> (only food named, ...)") and the quiet's reason.
    const reason = `only food named, never thrown out (${foodNamed.join(", ")})`;
    book.quiet = { kinds, until: Date.now() + ROOM_QUIET_MS, reason };
    book.log.push({ t: Date.now(), thrown: [], reason, asking, kept: true });
    emit(bot, { asking, wanted, free: freeBefore, want, ms, waitedMs, tokens, answer, refused: order.refused, kept: keptWords, ...(ahead ? { ahead } : {}) });
    if (!ask.quiet) ctx.report?.({ type: "reflex", name: "room", detail: `${asking}: ${freeBefore} free slots; ${words}${order.refused.length ? `; named but not carried: ${order.refused.join(", ")}` : ""}` });
    if (net) return bodyThrow(ctx, { ...ask, asking }, book, freeBefore, words);
    return done({ reason: answer.reason, skipped: `${words}: nothing thrown out`, final: true, ms });
  }
  if (order.tosses.length === 0) {
    book.quiet = { kinds, until: Date.now() + ROOM_QUIET_MS, reason: answer.reason };
    book.log.push({ t: Date.now(), thrown: [], reason: answer.reason, asking, kept: true });
    emit(bot, { asking, wanted, free: freeBefore, want, ms, waitedMs, tokens, answer, refused: order.refused, ...(order.kept.length ? { kept: order.kept } : {}), ...(ahead ? { ahead } : {}) });
    // 20f2: the model named nothing to throw; for a craft's result or a take's logs the body's own throw after its word.
    if (net) {
      if (!ask.quiet) ctx.report?.({ type: "reflex", name: "room", detail: `${asking}: ${freeBefore} free slots; the model kept everything (${answer.reason || "no reason given"})${order.kept.length ? `; kept by the body: ${order.kept.join(", ")}` : ""}` });
      return bodyThrow(ctx, { ...ask, asking }, book, freeBefore, `the model named nothing to throw (${answer.reason || "no reason given"})`);
    }
    if (!ask.quiet) ctx.report?.({ type: "reflex", name: "room", detail: `${asking}: ${freeBefore} free slots; the model kept everything (${answer.reason || "no reason given"})${order.refused.length ? `; named but not carried: ${order.refused.join(", ")}` : ""}${order.kept.length ? `; kept by the body: ${order.kept.join(", ")}` : ""}` });
    return done({ reason: answer.reason, skipped: `the model kept everything (${answer.reason || "no reason given"})`, final: true, ms });
  }
  // The moment again after the wait for the answer: still safe, still a way to throw along (10l: for a MUST_PICK item
  // where it looks now, the slot first).
  const unsafeNow = roomUnsafe(bot);
  const yaw = unsafeNow ? null : (roomYaw(bot, awayOf(bot, ask)) ?? (must ? bot.entity.yaw : null));
  if (unsafeNow || yaw === null) return done({ reason: answer.reason, skipped: `the model's answer came, but ${unsafeNow ? `not now: ${unsafeNow}` : "no room round the bot to throw into"}`, ms });
  // Turned as a player turns (8b, aim.ts: at most TURN_DEG_PER_TICK a tick), resolved once the server has the look: thrown before it,
  // the items go the old way (junk.ts). throw2: a part's count as it was before the toss (tossAlong).
  const { list, ids: thrownIds } = await tossAlong(ctx, yaw, order.tosses);
  const freeAfter = freeSlotsOf(bot);
  noteThrown(bot, thrownIds);
  // throw1: what of it the bot picks up again is thrown again by the body, while the step is this one.
  rememberNamed(bot, yaw, thrownIds, stampOf(advisor));
  book.log.push({ t: Date.now(), thrown: list, reason: answer.reason, asking });
  if (book.log.length > 50) book.log.splice(0, book.log.length - 50);
  emit(bot, { asking, wanted, free: freeBefore, want, ms, waitedMs, tokens, answer, thrown: list, freeAfter, refused: order.refused, clipped: order.clipped, ...(keptWords.length ? { kept: keptWords } : {}), ...reserveField, ...(ahead ? { ahead } : {}) });
  const said = `${asking}: threw out ${itemsWords(list)}, free slots ${freeBefore} to ${freeAfter} (the model: ${answer.reason || "no reason given"})${order.refused.length ? `; named but not carried: ${order.refused.join(", ")}` : ""}${keptWords.length ? `; kept by the body: ${keptWords.join(", ")}` : ""}`;
  if (!ask.quiet) ctx.report?.({ type: "reflex", name: "room", detail: said });
  const made: RoomMade = { thrown: list, reason: answer.reason, freeBefore, freeAfter, final: true, thrownIds, ms, waitedMs };
  // 10l: the model's throw freed no slot (parts of stacks): the body's own throw for the MUST_PICK item. 20f2: and for a
  // craft's result or a take's logs (net).
  if ((must || net) && freeAfter === 0) {
    const more = await bodyThrow(ctx, ask, book, freeBefore, "the model's throw freed no slot");
    return { ...more, thrown: [...list, ...more.thrown], reason: answer.reason, thrownIds: [...thrownIds, ...more.thrownIds], ms, waitedMs };
  }
  return made;
}

/**
 * 10l: the body's own throw for a MUST_PICK item (the owner's word: a pearl is never left; "the LLM must throw something
 * away", and when its answer fails, aborted, timed out or at the task's cap, the body does): the least needed stack
 * (roomChoice.ts leastNeeded: spoil first, then plain blocks beyond the kit's 32), whole, the way the room throws (away
 * from the item where there is room round the bot, else where it looks). Not when it is not safe to stand a moment
 * (roomUnsafe: the caller asks again). Its items are no drops to go for (noteThrown).
 */
async function bodyThrow(ctx: ActionContext, ask: RoomAsk, book: Book, freeBefore: number, why: string): Promise<RoomMade> {
  const { bot } = ctx;
  const base = { reason: "", freeBefore, final: false, thrownIds: [] as number[] };
  const unsafe = roomUnsafe(bot);
  if (unsafe) return { ...base, thrown: [], freeAfter: freeSlotsOf(bot), skipped: `${why}; the body's own throw not now: ${unsafe}` };
  // 20f3: the End's 192 plain blocks kept from the stronghold on (plainKeptOf). dia1, part two: a pickaxe or a sword only beyond
  // its reserve, the worst first (roomReserves.ts spareOf).
  const view = reserveViewOf(bot);
  // 25f2 (roomFood.ts foodForPearl, the owner's word): nothing else to spare and a lying ender pearl wanted: one food stack, the
  // one of the fewest meals.
  // endbow2 (gravelKeptNow): the way's gravel is no spoil to throw.
  const stacks = gravelKeptNow(bot) ? view.stacks.filter((s) => s.name !== "gravel") : view.stacks;
  const choice = leastNeeded(stacks, plainKeptOf(bot), reserveCheckOn(view) ? spareOf(reservesOf(view)) : undefined, plainNamesOf(view)) ?? foodForPearl(view.stacks, ask.wanted ?? [], (name) => !!(bot.registry as { foodsByName?: Record<string, unknown> } | undefined)?.foodsByName?.[name]);
  if (!choice) return { ...base, thrown: [], freeAfter: freeSlotsOf(bot), skipped: `${why}; nothing the kit can spare to throw` };
  const yaw = roomYaw(bot, ask.away) ?? bot.entity.yaw;
  const thrownIds: number[] = [];
  const onSpawn = (e: Entity): void => {
    if (e.name === "item" && e.position && bot.entity && e.position.distanceTo(bot.entity.position) < 3) thrownIds.push(e.id);
  };
  bot.on("entitySpawn", onSpawn);
  let count = 0;
  try {
    await ctx.hand.run(async () => {
      if (bot.usingHeldItem) bot.deactivateItem();
      await aim(bot, yaw, 0, { signal: ctx.signal });
      const item = bot.inventory.slots[choice.slot];
      if (!item || item.name !== choice.name) return;
      count = item.count;
      await guarded(ctx, bot.tossStack(item), { timeoutMs: 5000, what: `throwing out ${choice.name}` });
    });
    await sleep(ctx, 300);
  } finally {
    bot.removeListener("entitySpawn", onSpawn);
  }
  noteThrown(bot, thrownIds);
  // throw2: remembered as the room's throws are: what comes back of it goes out again at once.
  if (makeRoomKnobs.atOnce) {
    const advisor = roomAdvisorOf(bot);
    rememberNamed(bot, yaw, thrownIds, advisor ? stampOf(advisor) : null);
  }
  const list = count > 0 ? [{ item: choice.name, count }] : [];
  const reason = `the body's own throw (${why}): ${choice.why}`;
  const freeAfter = freeSlotsOf(bot);
  book.log.push({ t: Date.now(), thrown: list, reason, asking: ask.asking ?? "a pickup" });
  if (book.log.length > 50) book.log.splice(0, book.log.length - 50);
  emit(bot, { asking: ask.asking ?? "a pickup", wanted: ask.wanted ?? [], free: freeBefore, body: true, why, thrown: list, freeAfter });
  if (!ask.quiet) ctx.report?.({ type: "reflex", name: "room", detail: `${ask.asking ?? "a pickup"}: ${list.length ? `threw out ${itemsWords(list)}` : "threw nothing"}, free slots ${freeBefore} to ${freeAfter} (${reason})` });
  return { ...base, thrown: list, reason, freeAfter, final: true, thrownIds };
}

/**
 * 8j, between programs: whether to ask for room now (the reason), or null: the free slots down to ROOM_RESERVE, a model
 * to ask, none asked about the same things carried lately with nothing to spare, safe by the chores' rule (tidy.ts) and
 * a way to throw along.
 */
export function roomWantedBetween(bot: Bot): string | null {
  if (!bot.entity || bot.health <= 0) return null;
  const free = freeSlotsOf(bot);
  // throw2 (makeRoomKnobs.atOnce): what came back of the body's throws goes out again between programs whatever the free slots.
  let again: Toss[] = [];
  if (backPending(bot)) {
    again = backOrderOf(bot)?.tosses ?? [];
    // Nothing of it to throw (kept by its rules): looked at; the next pickup or BACK_LOOK_MS looks again.
    if (again.length === 0) lookedAtBack(bot);
  }
  if (free > ROOM_RESERVE && again.length === 0) return null;
  if (!roomAdvisorOf(bot) && again.length === 0) return null;
  const book = bookOf(bot);
  if (book.pending) return null;
  if (again.length === 0 && book.quiet && book.quiet.kinds === kindsOf(stacksOf(bot)) && Date.now() < book.quiet.until) return null;
  if (notSafeToTidy(bot) || roomUnsafe(bot)) return null;
  if (roomYaw(bot) === null) return null;
  if (again.length > 0 && free > ROOM_RESERVE) return `${itemsWords(again.map((t) => ({ item: t.item, count: t.count })))} picked up again after the body threw it out: out again`;
  return `${free} free slot${free === 1 ? "" : "s"}: the model asked what can go`;
}

/**
 * A made room in a few words for a result or a reaction's line. room1: the junk thrown first said apart from the model's. throw2: and
 * what came back, thrown again at once.
 */
export function roomWords(made: RoomMade): string {
  const once = made.atOnce ?? [];
  if (once.length > 0) {
    const ours = new Set(once);
    const rest: RoomMade = { ...made, thrown: made.thrown.filter((x) => !ours.has(x)) };
    delete rest.atOnce;
    const first = `threw out ${itemsWords(once)} again at once (${BACK_AT_ONCE_WHY})`;
    if (rest.thrown.length === 0) return `${first}, free slots ${made.freeBefore} to ${made.freeAfter}${made.skipped ? `; then no more room made: ${made.skipped}` : ""}`;
    return `${first}; then ${roomWords(rest)}`;
  }
  const junk = made.junk ?? [];
  if (junk.length > 0) {
    const rest = made.thrown.slice(junk.length);
    const first = `threw out ${itemsWords(junk)} first (${JUNK_FIRST_WHY})`;
    if (rest.length > 0) return `${first}, then ${itemsWords(rest)}, free slots ${made.freeBefore} to ${made.freeAfter} (the model: ${made.reason || "no reason given"})`;
    return `${first}, free slots ${made.freeBefore} to ${made.freeAfter}${made.skipped ? `; then no more room made: ${made.skipped}` : ""}`;
  }
  if (made.thrown.length > 0) return `threw out ${itemsWords(made.thrown)}, free slots ${made.freeBefore} to ${made.freeAfter} (the model: ${made.reason || "no reason given"})`;
  return `no room made: ${made.skipped ?? "nothing thrown out"}`;
}

/**
 * Room for a drop that lies for want of a slot (`name`, where it lies): made when there is none. True when it fits
 * now. `wanted` adds the drop to what the call gathers.
 */
export async function roomForDrop(ctx: ActionContext, name: string, at?: Vec3Like): Promise<{ fits: boolean; made?: RoomMade }> {
  if (roomForItem(ctx.bot, name)) return { fits: true };
  // 10l: a pearl, a rod or an eye (MUST_PICK): room is made whatever the model's answer (makeRoom's must).
  const must = mustPick(name);
  const made = await makeRoom(ctx, { wanted: [name], asking: `a ${name} lying with no slot for it`, ...(at ? { away: [at] } : {}), ...(must ? { must, want: 1 } : {}) });
  return { fits: roomForItem(ctx.bot, name), made };
}
