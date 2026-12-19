// Round 10w: a lava lake is still lava; a lava fall is none. The owner, 2026-11-26 (translated): "Right
// now, as soon as a lava block is seen, the cast-portal skill is triggered. Server 1 saw a lava fall and then said it
// would cast the portal, then it dug a tunnel straight ahead for minutes. A lava fall should not directly trigger that
// lava for a portal has been found; only when it really is a lake with several full lava blocks and not just flowing
// lava. Change it so that a lava fall does not trigger the portal cast."
// z10n-s1 (line ddba47e, 98.0 min): a reflex broke the bot's fall 11 blocks into a cave at y 0; the observation said
// "lava 11 @(10 east)" among the blocks in sight and "Heard: lava east ~10"; the model: "I found lava and am casting the
// Nether portal", mc.castPortal; 167.8 s later "no site for the cast found (0 still lava seen, 162 flowing; ... towards
// the lava heard east: an opening into a cave below; ... tunnelled 72 blocks (64 dug))". All of it a lava fall.
// What counts as lava for the cast, everywhere the body says or decides that it was found (the observation's lava,
// the lake memory, mc.stripMine's and mc.exploreCave's want { lava }, mc.castPortal's own search):
//  - flowing lava (levels 1 to 15: a fall, a stream, its spread over a floor) never: no source to fill a bucket at, and
//    water over it makes cobblestone, not obsidian;
//  - a source that runs off alone (a spring: flowing lava out of it at its sides or under it, no still lava beside it at
//    its level) is the top of a fall: one block, no lake. "Lava falls usually come from a source above; whether that
//    source is a lake is a matter of what is seen" (the coordinator's brief): a lake's edge that spills has its lake's
//    still lava beside it;
//  - other still lava is a lake's: a block of it in sight is enough to dig it free (9c, the owner's fourth word), and
//    LAKE_TOPS still tops or more together at one level are a lake the size the cast needs.
import type { Bot } from "mineflayer";
import { Vec3 } from "vec3";
import type { Vec3Like } from "../core/worldState";

export type LavaState = "still" | "flowing" | null;
/** The lava at a cell: "still" (a source, level 0), "flowing" (levels 1 to 15, a falling cell among them), null (no lava, or not loaded). */
export type LavaAt = (x: number, y: number, z: number) => LavaState;

/** Still tops together at one level that make a lake the size the cast needs (caves.ts EDGE_LAKE_SEEN: lakeFit judges none below it). */
export const LAKE_TOPS = 8;

const SIDES: ReadonlyArray<[number, number]> = [[1, 0], [-1, 0], [0, 1], [0, -1]];

/** The world's lava by state id: the lava block's states are its levels, 0 (a source) first. () => null in a registry with none. */
export function lavaAtOf(bot: Bot): LavaAt {
  const lava = bot.registry?.blocksByName?.lava as unknown as { minStateId?: number; maxStateId?: number } | undefined;
  const world = bot.world as unknown as { getBlockStateId?(p: Vec3): number | null | undefined } | undefined;
  if (!lava || lava.minStateId === undefined || lava.maxStateId === undefined || !world?.getBlockStateId) return () => null;
  const min = lava.minStateId;
  const max = lava.maxStateId;
  const at = new Vec3(0, 0, 0);
  return (x, y, z) => {
    const id = world.getBlockStateId!(at.set(x, y, z));
    if (id === null || id === undefined || id < min || id > max) return null;
    return id === min ? "still" : "flowing";
  };
}

/**
 * Whether the still lava at `p` is a spring, the source of a fall or a stream (pure on `lavaAt`): flowing lava out of it
 * at one of its four sides or under it, and no still lava beside it at its level nor under it (a lake's cell has its
 * lake round it or under it). False for anything not still lava.
 */
export function isSpring(p: Vec3Like, lavaAt: LavaAt): boolean {
  if (lavaAt(p.x, p.y, p.z) !== "still") return false;
  const under = lavaAt(p.x, p.y - 1, p.z);
  if (under === "still") return false;
  let runs = under === "flowing";
  for (const [dx, dz] of SIDES) {
    const s = lavaAt(p.x + dx, p.y, p.z + dz);
    if (s === "still") return false;
    if (s === "flowing") runs = true;
  }
  return runs;
}

/** Whether the lava at `p` is a lake's: still, and not a spring. Pure on `lavaAt`. */
export function isLakeLava(p: Vec3Like, lavaAt: LavaAt): boolean {
  return lavaAt(p.x, p.y, p.z) === "still" && !isSpring(p, lavaAt);
}

/** The sizes of the groups of tops together at one level (4-connected), biggest first. Pure. */
export function topGroups(tops: Iterable<Vec3Like>): number[] {
  const byKey = new Map<string, Vec3Like>();
  for (const t of tops) byKey.set(`${t.x},${t.y},${t.z}`, t);
  const done = new Set<string>();
  const sizes: number[] = [];
  for (const [k0, t0] of byKey) {
    if (done.has(k0)) continue;
    done.add(k0);
    const group = [t0];
    for (let i = 0; i < group.length; i++) {
      for (const [dx, dz] of SIDES) {
        const k = `${group[i].x + dx},${group[i].y},${group[i].z + dz}`;
        const n = byKey.get(k);
        if (n && !done.has(k)) {
          done.add(k);
          group.push(n);
        }
      }
    }
    sizes.push(group.length);
  }
  return sizes.sort((a, b) => b - a);
}

/** The lava in sight, sorted: the lake's tops (still, no lava over them, not springs), the springs, the flowing cells. */
export interface LavaSight {
  tops: Vec3Like[];
  springs: number;
  flowing: number;
}

/** The lava cells in sight sorted by what they are (pure on `lavaAt`). */
export function sortLava(cells: Iterable<Vec3Like>, lavaAt: LavaAt): LavaSight {
  const tops: Vec3Like[] = [];
  let springs = 0;
  let flowing = 0;
  for (const c of cells) {
    const s = lavaAt(c.x, c.y, c.z);
    if (s === "flowing") flowing++;
    else if (s === "still") {
      if (isSpring(c, lavaAt)) springs++;
      else if (lavaAt(c.x, c.y + 1, c.z) === null) tops.push(c);
    }
  }
  return { tops, springs, flowing };
}

/** What the lava in sight is, in a few words for the observation's block line (pure): a lake, a few still tops, or a fall. */
export function lavaWord(s: LavaSight): string {
  const biggest = topGroups(s.tops)[0] ?? 0;
  if (biggest >= LAKE_TOPS) return `a lava lake: ${biggest} still at its top`;
  if (s.tops.length > 0) return `${s.tops.length} still at the top: a lake's, the rest of it out of sight`;
  if (s.springs > 0) return `a lava fall: flowing from ${s.springs === 1 ? "a single source" : `${s.springs} single sources`} in the rock, no lake for the cast`;
  if (s.flowing > 0) return "flowing only: a lava fall or stream, no lake for the cast";
  return "";
}

/** The observation's note on the lava among the blocks (the cells in sight, or all in the box for the open profile). */
export function lavaNote(bot: Bot, cells: readonly Vec3Like[]): string {
  return lavaWord(sortLava(cells, lavaAtOf(bot)));
}

/** castFind's rule: no lake's still lava seen in the call, only a fall or a stream (flowing tops, springs): no lake for the cast here. Pure. */
export function onlyFall(s: { lakeTops: number; flowing: number; springs: number }): boolean {
  return s.lakeTops === 0 && (s.flowing > 0 || s.springs > 0);
}

/**
 * castFind's word when only a fall or a stream is in sight (pure): what is seen, why it is no lake for the cast, and the
 * next step: a lake seen before (`far`, the cast's own word) or the strip mine at the lakes' depth.
 */
export function fallOnlyWords(f: { flowing: number; springs: number; done: readonly string[]; far: string }): string {
  const from = f.springs > 0 ? `, from ${f.springs === 1 ? "a single source" : `${f.springs} single sources`} in the rock` : "";
  const done = f.done.length > 0 ? ` (${f.done.join("; ")})` : "";
  const next = f.far || " Next: mc.stripMine({ want: { lava: true } }) (at y -54 it tunnels on with shafts and stops only at a lake's still lava), then mc.castPortal() there.";
  return `no lava lake for the cast in sight: only flowing lava (${f.flowing} blocks in sight${from}), a lava fall or stream, no lake; the cast needs a lake's still lava, several blocks together at their top${done}.${next}`;
}
