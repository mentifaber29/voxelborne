// Round dia1, part two (docs/phases/dia1.md), the owner's word of 2026-12-07 (translated): "Why did server 1 just throw away its
// second iron pickaxe? Reserves should never be thrown away, so the model shouldn't either. At the least the model should be
// told, in a throw-out request, what the reserves are and how much of them is there. Then the model should not decide to throw
// an iron pickaxe when it sees that 1/1 spare pickaxes are in the inventory." And on the same day: "The throwing away of pickaxes
// seems to be a bigger problem. It was more or less an endless loop: it threw away the spare, the body then crafted it again
// automatically, then it was thrown away again, and so on. That way the whole stock gets used up very fast. So it must be made
// quite clear to the model, for throwing away, what the reserves are and what must not go. For the End-run-specific behaviour
// it would probably also make sense to refuse the model's throw-outs of reserves, i.e. just skip them."
//
// z22a (snap-69573e66): the room's request told the model the base kit in fixed words ("Pickaxes: two of stone or better
// carried, the second the spare"); the model counted any two and named the better one, and the throw took the first slot of the
// name. A spare thrown is one the body makes again (earlyGear.ts's spare pickaxe: 3 cobblestone or 3 iron, two sticks, a table
// set down): stone pickaxes made at 84.5, 87.6, 94.6, 114.9, thrown at 86.4, 90.3, 99.7 (two), 115.0 (two); a spare iron one made
// at 102.5 and named at 102.7; at 133.2 in the Nether the iron one of 51 % thrown and the one of 4 % kept, a new spare made at
// 134.4, thrown at 137.1, made again at 139.1.
//
// So, pure, for the room (makeRoom.ts):
// - reservesOf: each reserve the body's rules keep, read from the code that keeps it (no number retyped here): the pickaxes
//   (earlyGear.ts PICKAXES_KEPT; from the stronghold on in the End run endKit.ts END_PICKAXES with END_PICKAXE_USES), the best
//   sword, the shields (netherKit.ts KIT_SHIELDS, the off hand's counted), the golden helmet (worn counted), the bucket
//   (betterSword.ts BUCKETS_KEPT), the boats (KIT_BOATS), the doors (doorPlan.ts DOORS_MADE), the iron (ironBudget.ts: the
//   gear the iron carried still makes and the reserve, ironReserveOf), the plain blocks (plainKeptOf: 32, the End's 192), the
//   stone for spare pickaxes (pickaxePlan.ts STONE_KEPT; in the Nether 20d2's overworld stone by cobbleSpare), the wood
//   (woodReserve.ts WOOD_RESERVE_MIN planks' worth), the coal (vein.ts COAL_LOW), a cooking station and the kit's crafting table;
//   each with what it wants and what is carried. room1 (bowKit.ts): in the End run the bow, one (the plain blocks' 192: roomChoice.ts
//   plainKeptNow).
// - reserveWords: those carried, as short lines for the request (roomAdvisor.ts roomText), the model told they are kept and
//   that what is thrown of them the body only makes again.
// - reserveCheck: the model's answer with what would cut a reserve under its want taken out, whatever is named (the project's
//   rule: the model decides, code checks). A tool (pickaxe, sword, shield, helmet, boat) is kept by the piece, the best first:
//   a named one goes only from the pieces beyond the reserve, the most worn and the worst first (throwOrder's slots); a count
//   (iron, blocks, wood, coal, doors, buckets) by the whole, what the answer names trimmed down to what lies beyond.
// Knobs: ROOM_RESERVE_WORDS=off, the request without the lines; ROOM_RESERVE_CHECK=end, the check only in the End run (the
// owner's least), =off, the line's throw.
//
// Round 25b, part three (docs/phases/25b.md), the owner's word of 2026-12-10 on z25e (translated): "look at why he had no spare
// pickaxe, that is why he had no iron left, for example; I once had the behaviour that he always made a pickaxe and at the next
// throw threw it away again, in a loop, so all his pickaxes were always gone; check that this was not the case." It was not:
// z25e's six iron pickaxes wore out (five) or went worn (one of 7 % at 107.7), its three stone ones thrown were all worn (15 %,
// 15 %, 11 %) beyond the two best, and no throw was followed by a make. What went was the stone: at 152.7 in the Nether, with
// 10 iron ingots carried (the iron reserve in full: 20d2's cobbleSpare then wants no overworld stone), the room's answer threw
// all of it (128 cobblestone, 36 cobbled deepslate), the plain blocks' 32 met by diorite, granite and andesite. The 10 ingots
// went into two iron pickaxes (156.5, 184.9) and a sword (161.3); the fortress search's tunnels wore both out by 191.7, and the
// bot dug on with seven wooden pickaxes (a minute each) from 2 ingots and no stone. A throw is not undone in the Nether, where
// no overworld stone lies, while the iron is the next pickaxes' and is spent. So, behind roomReserveKnobs.netherStone
// (ROOM_RESERVE_NETHER_STONE=off: the line), the room's stone reserve in the Nether is held whatever iron is carried (the
// pickaxes' uses still free it, SPARE_USES_ENOUGH); the towers, bridges and seals keep 20d2's rule as it is.
//
// Round 25b2 (docs/phases/25b2.md), the owner's answer of 2026-12-10 to 25b's question (translated): "Yes, build
// both in. He can keep 32 cobblestone in the Nether straight away, since he usually carries some anyway, but it should not be
// added to the Nether gate." So with roomReserveKnobs.netherStone on, in the Nether the room's throw keeps NETHER_STONE_KEPT of
// the overworld's stone (cobblestone and cobbled deepslate together), whatever iron or pickaxes' uses are carried; off, 20d2's
// reserve as before 25b (STONE_KEPT, none with the iron reserve or enough uses). It is the throw's rule alone: the bot keeps what
// it carries, nothing fetches stone for it, and nothing before the Nether asks for it (netherKit.ts and the gates untouched).
// The stone is there to be used: the pickaxes, the towers, bridges, pillars and seals take it as 20d2 and 20d3 let them.
import { ironBudget, ironReserveOf } from "./ironBudget";
import { BUCKETS, BUCKETS_KEPT, SWORD_RANK } from "./betterSword";
import { bowKitKnobs } from "./bowKit";
import { DOORS_MADE } from "./doorPlan";
import { PICKAXES_KEPT } from "./earlyGear";
import { END_PICKAXES, END_PICKAXE_USES, MAX_USES, towerKeepKnobs } from "./endKit";
import { BOAT, KIT_BOATS, KIT_SHIELDS } from "./netherKit";
import { OVERWORLD_STONES, PICKAXE_STONES, STONE_KEPT, cobbleKeepKnobs, cobbleSpare } from "./pickaxePlan";
import { PILLAR_BLOCKS } from "./pillar";
import { PLAIN, type RoomAnswer } from "./roomChoice";
import { tableKitKnobs } from "./tableKit";
import { WORN_TOOL, tierRank } from "./tools";
import { COAL_LOW } from "./vein";
import { WOOD_RESERVE_MIN, planksOf, woodKind } from "./woodReserve";

/** dia1: the reserves' lines in the request (words) and the throw's check of them (check: everywhere, the End run only, none). */
export const roomReserveKnobs: { words: boolean; check: "on" | "end" | "off"; netherStone: boolean } = {
  words: (process.env.ROOM_RESERVE_WORDS ?? "on").trim().toLowerCase() !== "off",
  // 25b, 25b2: the overworld's stone kept from the room's throw in the Nether (NETHER_STONE_KEPT), whatever iron or pickaxes are
  // carried; off (ROOM_RESERVE_NETHER_STONE=off): the line, 20d2's reserve.
  netherStone: (process.env.ROOM_RESERVE_NETHER_STONE ?? "on").trim().toLowerCase() !== "off",
  check: ((v: string) => (v === "off" || v === "end" ? v : "on"))((process.env.ROOM_RESERVE_CHECK ?? "on").trim().toLowerCase())
};

/** 25b2 (the owner's word): the overworld's stone (cobblestone, cobbled deepslate) the room's throw keeps in the Nether. */
export const NETHER_STONE_KEPT = 32;

/** One carried stack (the 36 slots): its slot, name, count and, for a tool, its uses left of its uses ("29/59"). */
export interface ReserveStack {
  slot: number;
  name: string;
  count: number;
  uses?: string;
}

export interface ReserveView {
  stacks: ReadonlyArray<ReserveStack>;
  /** What is worn and in the off hand (null for none): a shield in the off hand, a helmet on the head count for their reserve. */
  worn: ReadonlyArray<string | null>;
  dimension: string;
  /** bowLock.ts isEndRun: the End run (the dragon's goal). */
  endRun: boolean;
  /** junk.ts endBlocksKept: the End run from the stronghold on (the End's pickaxes). */
  endKit: boolean;
  /** makeRoom.ts plainKeptOf: the plain blocks kept (32; the End's 192). */
  plainKept: number;
}

export interface Reserve {
  /** In the words: "pickaxes". */
  what: string;
  want: number;
  /** Carried (the 36 slots and what is worn), in the reserve's unit (planks' worth for the wood). */
  carried: number;
  /** A reserve of tools: the slots kept, the best first, and those beyond it, the worst first. */
  kept?: number[];
  beyond?: number[];
  /** A reserve of counts: its names carried, the most kept first, and each one's worth in the unit. */
  names?: string[];
  weight?: (name: string) => number;
}

const shareOf = (uses: string | undefined): number => {
  const m = /^(\d+)\/(\d+)$/.exec(uses ?? "");
  return m ? Number(m[1]) / Math.max(1, Number(m[2])) : 1;
};
/** A tool's uses left; with none given, a whole one's of its material (endKit.ts endKitNeeds' way). */
const usesOf = (s: ReserveStack): number => {
  const m = /^(\d+)\//.exec(s.uses ?? "");
  return m ? Number(m[1]) : (MAX_USES[s.name.split("_")[0]] ?? 0);
};

/** A reserve of tools kept by the piece: the best `want` (less those worn) kept, the rest beyond. */
function toolReserve(what: string, view: ReserveView, is: (name: string) => boolean, better: (a: ReserveStack, b: ReserveStack) => number, want: (best: ReserveStack[]) => number): Reserve | null {
  const worn = view.worn.filter((n): n is string => !!n && is(n)).length;
  const pieces = view.stacks.filter((s) => is(s.name)).sort((a, b) => better(a, b) || a.slot - b.slot);
  const wanted = want(pieces);
  if (wanted <= 0) return null;
  const keep = Math.max(0, wanted - worn);
  return { what, want: wanted, carried: pieces.length + worn, kept: pieces.slice(0, keep).map((s) => s.slot), beyond: pieces.slice(keep).reverse().map((s) => s.slot) };
}

/** A reserve of counts kept by the whole: `names` the most kept first. */
function countReserve(what: string, view: ReserveView, names: readonly string[], want: number, weight: (name: string) => number = () => 1): Reserve | null {
  if (want <= 0) return null;
  const carried = view.stacks.filter((s) => names.includes(s.name)).reduce((n, s) => n + s.count * weight(s.name), 0);
  const here = names.filter((n) => view.stacks.some((s) => s.name === n));
  return { what, want, carried, names: here, weight };
}

/** The pickaxes best first (7p): of stone or better with WORN_TOOL left, then by tier, then by the share left. */
export function pickaxeBetter(a: ReserveStack, b: ReserveStack): number {
  const good = (s: ReserveStack): number => (tierRank(s.name) >= 1 && shareOf(s.uses) >= WORN_TOOL ? 1 : 0);
  return good(b) - good(a) || tierRank(b.name) - tierRank(a.name) || shareOf(b.uses) - shareOf(a.uses);
}

/**
 * tower1 (endKit.ts towerKeepKnobs.gateCount): the kinds the plain blocks' reserve counts. In the End's keep (endKit: from the
 * stronghold on) the End's gate's, the towers' blocks (pillar.ts PILLAR_BLOCKS: the stronghold's bricks, soul sand and the wart
 * blocks too; no dripstone, calcite, sandstone or mud), so that the 192 the gate wants are the 192 kept; else the room's PLAIN.
 * tobycm9-13 at 8295.3: the model named 2 stone bricks with 191 of the gate's blocks carried, and nothing kept them (no PLAIN).
 */
export function plainNamesOf(view: Pick<ReserveView, "endKit">): readonly string[] {
  return view.endKit && towerKeepKnobs.gateCount ? PILLAR_BLOCKS : PLAIN;
}

/** The reserves the body's rules keep now, with what each wants and what is carried (pure). */
export function reservesOf(view: ReserveView): Reserve[] {
  const all: Record<string, number> = {};
  for (const s of view.stacks) all[s.name] = (all[s.name] ?? 0) + s.count;
  for (const n of view.worn) if (n) all[n] = (all[n] ?? 0) + 1;
  const byUses = (a: ReserveStack, b: ReserveStack): number => shareOf(b.uses) - shareOf(a.uses);
  const pickaxeUses = view.stacks.filter((s) => s.name.endsWith("_pickaxe")).reduce((n, s) => n + usesOf(s), 0);
  const nether = view.dimension === "the_nether";
  const bucketOrder = ["water_bucket", "bucket", "lava_bucket"];
  const buckets = [...new Set(view.stacks.map((s) => s.name).filter((n) => BUCKETS.test(n)))].sort((a, b) => (bucketOrder.indexOf(a) + 1 || 99) - (bucketOrder.indexOf(b) + 1 || 99));
  const doors = [...new Set(view.stacks.map((s) => s.name).filter((n) => /_door$/.test(n) && woodKind(n.replace(/_door$/, "_planks")) !== null))];
  // Wood: overworld kinds first (a boat's), logs before planks, the larger stacks first.
  const wood = [...new Set(view.stacks.map((s) => s.name).filter((n) => woodKind(n) !== null))].sort(
    (a, b) => Number(/^(crimson|warped)/.test(a)) - Number(/^(crimson|warped)/.test(b)) || planksOf(b, 1) - planksOf(a, 1) || (all[b] ?? 0) - (all[a] ?? 0)
  );
  const stones = nether ? OVERWORLD_STONES : PICKAXE_STONES;
  // 20d2: in the Nether the overworld's stone only while neither the iron reserve nor the pickaxes' uses are enough.
  // 25b2 (roomReserveKnobs.netherStone): NETHER_STONE_KEPT of it, whatever iron or pickaxes are carried (a throw is not undone
  // there, where no overworld stone lies).
  const nether20d2 = (): number => (cobbleSpare(all, { dimension: view.dimension, pickaxeUses }, cobbleKeepKnobs.nether) === Infinity ? 0 : STONE_KEPT);
  const stoneWant = !nether ? STONE_KEPT : roomReserveKnobs.netherStone ? NETHER_STONE_KEPT : nether20d2();
  const list = [
    toolReserve("pickaxes", view, (n) => n.endsWith("_pickaxe"), pickaxeBetter, (best) => {
      if (!view.endKit) return PICKAXES_KEPT;
      // 14d: in the End run from the stronghold on, END_PICKAXES good ones with END_PICKAXE_USES uses together.
      let n = 0;
      let uses = 0;
      for (const p of best) {
        n += 1;
        if (tierRank(p.name) >= 1 && shareOf(p.uses) >= WORN_TOOL) uses += usesOf(p);
        if (n >= END_PICKAXES && uses >= END_PICKAXE_USES) return n;
      }
      return Math.max(END_PICKAXES, n);
    }),
    toolReserve("sword", view, (n) => SWORD_RANK[n] !== undefined, (a, b) => SWORD_RANK[b.name] - SWORD_RANK[a.name] || byUses(a, b), () => 1),
    toolReserve("shields", view, (n) => n === "shield", byUses, () => KIT_SHIELDS),
    toolReserve("golden helmet", view, (n) => n === "golden_helmet", byUses, () => 1),
    // room1 (bowKit.ts bowKitKnobs.bow, the owner's word of 2026-12-12: a bow belongs to the End run's base kit): one bow kept in the
    // End run, the best; a second one beyond it may go.
    toolReserve("bow", view, (n) => n === "bow", byUses, () => (view.endRun && bowKitKnobs.bow ? 1 : 0)),
    toolReserve("boats", view, (n) => BOAT.test(n), () => 0, () => KIT_BOATS),
    countReserve("bucket", view, buckets, BUCKETS_KEPT),
    countReserve("doors", view, doors, DOORS_MADE),
    countReserve("iron ingots and raw iron", view, ["iron_ingot", "raw_iron"], ironBudget(all).wanted + ironReserveOf()),
    countReserve("plain blocks", view, plainNamesOf(view), view.plainKept),
    countReserve(`stone for spare pickaxes (${stones.join(", ")})`, view, stones, stoneWant),
    countReserve("wood in planks' worth (a log 4)", view, wood, WOOD_RESERVE_MIN, (n) => planksOf(n, 1)),
    countReserve("coal", view, ["coal", "charcoal"], COAL_LOW),
    countReserve("furnace or smoker", view, ["furnace", "smoker"], 1),
    countReserve("crafting table", view, ["crafting_table"], tableKitKnobs.kit || tableKitKnobs.hold ? 1 : 0)
  ];
  return list.filter((r): r is Reserve => r !== null);
}

/** dia1: whether the throw skips the reserves now (roomReserveKnobs.check: everywhere, the End run only, never). */
export function reserveCheckOn(view: Pick<ReserveView, "endRun">, knob: "on" | "end" | "off" = roomReserveKnobs.check): boolean {
  return knob === "on" || (knob === "end" && view.endRun);
}

/**
 * The reserves carried, for the request: a head and a line each ("pickaxes: 2 wanted, 3 carried, 1 beyond: iron_pickaxe (uses
 * 10/250)"). `skips`: the throw skips them (reserveCheckOn), said so; else the model is only asked not to name them. Null when
 * none is carried.
 */
export function reserveWords(reserves: readonly Reserve[], stacks: ReadonlyArray<ReserveStack>, skips: boolean): { head: string; lines: string[] } | null {
  const lines = reserves
    .filter((r) => r.carried > 0)
    .map((r) => {
      const over = r.carried - r.want;
      const beyond = (r.beyond ?? []).map((slot) => stacks.find((s) => s.slot === slot)).filter((s): s is ReserveStack => !!s);
      const pieces = over > 0 && beyond.length > 0 ? `: ${beyond.map((s) => `${s.name}${s.uses ? ` (uses ${s.uses})` : ""}`).join(", ")}` : "";
      // A count's surplus that no whole stack of it fits in frees no slot when named (the series at 133.2: the second crafting
      // table, one stack of 2, named in 5 of 6 answers with the bare "1 beyond", 3 of 4 slots freed): said so.
      const weight = r.weight ?? (() => 1);
      const noSlot = over > 0 && r.names !== undefined && !stacks.some((s) => r.names!.includes(s.name) && s.count * weight(s.name) <= over);
      return `${r.what}: ${r.want} wanted, ${r.carried} carried${over > 0 ? `, ${over} beyond${pieces}${noSlot ? ", but in a kept stack: naming it frees no slot" : ""}` : ""}`;
    });
  if (lines.length === 0) return null;
  const head = skips
    ? "Reserves the body keeps by its rules (wanted and carried): it skips them in an answer, as what is thrown of them it only makes again; only what lies beyond can go, the most worn first:"
    : "Reserves the body keeps by its rules (wanted and carried): never throw them out below what is wanted, as what is thrown of them it only makes again; only what lies beyond can go, the most worn first:";
  return { head, lines };
}

export interface ReserveCheck {
  /** The answer with what would cut a reserve taken out (an item cut to 0 left out), in its order. */
  answer: RoomAnswer;
  /** The slots the throw never takes (the reserves' tools kept). */
  reserved: Set<number>;
  /** The reserves' tools beyond: the higher, the sooner thrown (the most worn and the worst first). */
  rank: Map<number, number>;
  /** What was taken out and why: "iron_pickaxe 1 (pickaxes: 2 wanted, 2 carried)". */
  kept: string[];
  /** The tools beyond the pickaxes' and the sword's reserve, the worst first (roomChoice.ts leastNeeded). */
  spare: { pickaxe: number[]; sword: number[] };
}

/** dia1 (pure): the model's answer checked against the reserves (reservesOf): nothing named cuts one under its want. */
export function reserveCheck(answer: RoomAnswer, view: ReserveView, reserves: readonly Reserve[] = reservesOf(view)): ReserveCheck {
  const asked = new Map<string, number>();
  for (const { item, count } of answer.items) {
    const name = item.replace(/^minecraft:/, "").trim();
    if (!name || !Number.isFinite(count) || count <= 0) continue;
    asked.set(name, (asked.get(name) ?? 0) + Math.floor(count));
  }
  const carriedOf = (name: string): number => view.stacks.filter((s) => s.name === name).reduce((n, s) => n + s.count, 0);
  const kept: string[] = [];
  const reserved = new Set<number>();
  const rank = new Map<number, number>();
  const say = (name: string, n: number, r: Reserve): void => {
    if (n > 0) kept.push(`${name} ${n} (${r.what}: ${r.want} wanted, ${r.carried} carried)`);
  };
  for (const r of reserves) {
    if (r.kept && r.beyond) {
      for (const slot of r.kept) reserved.add(slot);
      r.beyond.forEach((slot, i) => rank.set(slot, r.beyond!.length - i));
      for (const [name, n] of asked) {
        const pieces = view.stacks.filter((s) => s.name === name);
        if (!pieces.some((s) => r.kept!.includes(s.slot) || r.beyond!.includes(s.slot))) continue;
        const may = pieces.filter((s) => r.beyond!.includes(s.slot)).length;
        const now = Math.min(n, carriedOf(name));
        if (now > may) {
          asked.set(name, may);
          say(name, now - may, r);
        }
      }
      continue;
    }
    const names = r.names ?? [];
    const weight = r.weight ?? (() => 1);
    const named = names.filter((n) => (asked.get(n) ?? 0) > 0);
    if (named.length === 0) continue;
    let excess = named.reduce((t, n) => t + Math.min(asked.get(n) ?? 0, carriedOf(n)) * weight(n), 0) - Math.max(0, r.carried - r.want);
    // Trimmed from the most kept first: what the answer names of the least kept goes as named.
    for (const name of named) {
      if (excess <= 0) break;
      const now = Math.min(asked.get(name) ?? 0, carriedOf(name));
      const less = Math.min(now, Math.ceil(excess / weight(name)));
      if (less <= 0) continue;
      asked.set(name, now - less);
      excess -= less * weight(name);
      say(name, less, r);
    }
  }
  const items: RoomAnswer["items"] = [];
  for (const [item, count] of asked) if (count > 0) items.push({ item, count });
  return { answer: { items, reason: answer.reason }, reserved, rank, kept, spare: spareOf(reserves) };
}

/** The pickaxes and the swords beyond their reserves, the worst first (the body's own throw, roomChoice.ts leastNeeded). */
export function spareOf(reserves: readonly Reserve[]): { pickaxe: number[]; sword: number[] } {
  const beyond = (what: string): number[] => [...(reserves.find((r) => r.what === what)?.beyond ?? [])];
  return { pickaxe: beyond("pickaxes"), sword: beyond("sword") };
}
