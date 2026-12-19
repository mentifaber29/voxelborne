// The village watcher (6h, the owner's word of 2026-11-20): "it has to walk about looking for chickens
// anyway, so it can look out for villages at the same time; if it finds one it can trade there". In the
// overworld, every few seconds, the signs of a village in sight: villagers, a bell, beds, workstations
// (a villager's job sites), dirt paths. A village is a villager or a bell in sight, or two kinds of the
// rest; it is told once as a "village" event (memory keeps it as a place, the observation names it once
// in a VILLAGE line) with what was seen, the villagers by profession: a fletcher sells arrows, an
// unemployed one becomes a fletcher at a fletching table placed near it (trade.ts).
import type { Bot } from "mineflayer";
import { Vec3 } from "vec3";
import { normalizeDimension, type Vec3Like } from "../core/worldState";
import type { NewBodyEvent } from "./events";
import { inSightOnly, perceptionOf } from "./perception";
import { placedAt } from "./placed";
import { blockInSight, entityInSight, eyePosition } from "./sight";
import { WORKSTATION, lookText, villagerLook } from "./villagers";

/** Signs within this many blocks count (a village's houses lie within some 50 of its bell). */
export const VILLAGE_RANGE = 48;
/** How often it looks, at the least (longer when a look costs more: 50 times its time). */
export const VILLAGE_LOOK_MS = 5000;
/** A village found within this of one told already is that one. */
export const SAME_VILLAGE = 128;
/** Candidates of each kind of sign block looked at for sight in one look, nearest first (a village's dirt paths alone are dozens). */
const SIGHT_CHECKS = 12;

export type SignKind = "villager" | "bell" | "bed" | "workstation" | "dirt_path";

export interface VillageSigns {
  villager: number;
  bell: number;
  bed: number;
  workstation: number;
  dirt_path: number;
}

export interface VillageSeen {
  signs: VillageSigns;
  /** The villagers seen, by what their robe shows ("fletcher (novice)", "unemployed", "a child"). */
  villagers: Record<string, number>;
  /** Workstations seen, by block. */
  workstations: Record<string, number>;
  /** Where to go: the bell, else the nearest villager, else the middle of the signs. */
  position: Vec3Like;
}

const WORKSTATIONS = new Set(Object.values(WORKSTATION));

export function signKind(block: string): SignKind | null {
  if (block === "bell") return "bell";
  if (block.endsWith("_bed")) return "bed";
  if (block === "dirt_path") return "dirt_path";
  if (WORKSTATIONS.has(block)) return "workstation";
  return null;
}

/** Whether the signs make a village: a villager or a bell, or two kinds of the rest (three dirt paths count as a kind). */
export function isVillage(signs: VillageSigns): boolean {
  if (signs.villager > 0 || signs.bell > 0) return true;
  const kinds = (signs.bed > 0 ? 1 : 0) + (signs.workstation > 0 ? 1 : 0) + (signs.dirt_path >= 3 ? 1 : 0);
  return kinds >= 2;
}

/** "3 villagers (fletcher (novice), 2 unemployed), a bell, 4 beds, workstations: composter, lectern, 12 dirt paths". */
export function signsText(seen: Pick<VillageSeen, "signs" | "villagers" | "workstations">): string {
  const parts: string[] = [];
  const s = seen.signs;
  const by = Object.entries(seen.villagers).map(([what, n]) => (n > 1 ? `${n} ${what}` : what));
  if (s.villager > 0) parts.push(`${s.villager} villager${s.villager === 1 ? "" : "s"}${by.length ? ` (${by.join(", ")})` : ""}`);
  if (s.bell > 0) parts.push(s.bell === 1 ? "a bell" : `${s.bell} bells`);
  if (s.bed > 0) parts.push(`${s.bed} bed${s.bed === 1 ? "" : "s"}`);
  const ws = Object.keys(seen.workstations);
  if (ws.length > 0) parts.push(`workstations: ${ws.join(", ")}`);
  if (s.dirt_path > 0) parts.push(`${s.dirt_path} dirt path${s.dirt_path === 1 ? "" : "s"}`);
  return parts.join(", ");
}

interface WatchState {
  known: Vec3Like[];
  timer: ReturnType<typeof setTimeout> | null;
}

const watches = new WeakMap<Bot, WatchState>();

/** One look round: the signs in sight now (the open profile: all the client knows of within the range). */
export function lookForVillage(bot: Bot): VillageSeen | null {
  const sighted = inSightOnly(perceptionOf(bot));
  const eye = eyePosition(bot);
  const here = bot.entity.position;
  const signs: VillageSigns = { villager: 0, bell: 0, bed: 0, workstation: 0, dirt_path: 0 };
  const villagers: Record<string, number> = {};
  const workstations: Record<string, number> = {};
  const points: Vec3[] = [];
  let bell: Vec3 | null = null;
  let nearestVillager: { p: Vec3; d: number } | null = null;
  for (const entity of Object.values(bot.entities)) {
    if (entity.name !== "villager" || !entity.position || entity === bot.entity) continue;
    const d = here.distanceTo(entity.position);
    if (d > VILLAGE_RANGE) continue;
    if (sighted && !entityInSight(bot, entity, eye, VILLAGE_RANGE)) continue;
    const look = villagerLook(entity);
    signs.villager += 1;
    if (look) villagers[lookText(look)] = (villagers[lookText(look)] ?? 0) + 1;
    points.push(entity.position.clone());
    if (!nearestVillager || d < nearestVillager.d) nearestVillager = { p: entity.position.clone(), d };
  }
  const names = ["bell", ...WORKSTATIONS, "dirt_path"];
  const ids = names.map((n) => bot.registry.blocksByName[n]?.id).filter((id): id is number => id !== undefined);
  for (const block of Object.values(bot.registry.blocksByName)) if (block.name.endsWith("_bed")) ids.push(block.id);
  const cells = bot.findBlocks({ matching: ids, maxDistance: VILLAGE_RANGE, count: 200 }).sort((a, b) => a.distanceSquared(here) - b.distanceSquared(here));
  const looked: Record<SignKind, number> = { villager: 0, bell: 0, bed: 0, workstation: 0, dirt_path: 0 };
  for (const cell of cells) {
    const block = bot.blockAt(cell);
    if (!block) continue;
    const kind = signKind(block.name);
    if (!kind) continue;
    // A bed is two blocks: its head counts.
    if (kind === "bed" && block.getProperties?.().part === "foot") continue;
    // The bot's own (a table it placed to make a fletcher, a bed it slept in) is no sign.
    if (placedAt(bot, cell)) continue;
    if (sighted) {
      if (looked[kind] >= SIGHT_CHECKS) continue;
      looked[kind] += 1;
      if (!blockInSight(bot, cell, eye, VILLAGE_RANGE)) continue;
    }
    signs[kind] += 1;
    if (kind === "workstation") workstations[block.name] = (workstations[block.name] ?? 0) + 1;
    if (kind === "bell") bell ??= cell.clone();
    points.push(cell.clone());
  }
  if (!isVillage(signs)) return null;
  const middle = points.reduce((s, p) => s.plus(p), new Vec3(0, 0, 0)).scaled(1 / Math.max(1, points.length));
  const at = bell ?? nearestVillager?.p ?? middle;
  return { signs, villagers, workstations, position: { x: Math.floor(at.x), y: Math.floor(at.y), z: Math.floor(at.z) } };
}

/** The villages told already on this bot (one event each). */
export function villagesKnown(bot: Bot): Vec3Like[] {
  return watches.get(bot)?.known ?? [];
}

/** For the server tests: the villages told forgotten, so the next look tells them again. */
export function forgetVillages(bot: Bot): void {
  const state = watches.get(bot);
  if (state) state.known.length = 0;
}

/**
 * Looks round every VILLAGE_LOOK_MS (longer when a look costs more) in the overworld and tells each new
 * village once through `report`. Stops when the bot ends.
 */
export function watchVillages(bot: Bot, report: (event: NewBodyEvent) => void, everyMs = VILLAGE_LOOK_MS): void {
  if (watches.has(bot)) return;
  const state: WatchState = { known: [], timer: null };
  watches.set(bot, state);
  let stopped = false;
  const next = (ms: number): void => {
    if (stopped) return;
    state.timer = setTimeout(look, ms);
    state.timer.unref?.();
  };
  const look = (): void => {
    let cost = 0;
    try {
      if (bot.entity?.position && normalizeDimension(bot.game?.dimension) === "overworld") {
        const t0 = Date.now();
        const seen = lookForVillage(bot);
        cost = Date.now() - t0;
        if (seen && !state.known.some((k) => Math.hypot(k.x - seen.position.x, k.z - seen.position.z) <= SAME_VILLAGE)) {
          state.known.push(seen.position);
          const distance = Math.round(bot.entity.position.distanceTo(new Vec3(seen.position.x, seen.position.y, seen.position.z)));
          report({ type: "village", position: seen.position, dimension: "overworld", distance, signs: { ...seen.signs }, villagers: seen.villagers, workstations: seen.workstations, text: signsText(seen) });
          bot.emit("village_seen" as never, { position: seen.position, distance, text: signsText(seen) } as never);
        }
      }
    } catch {
      // a look that failed is no reason to stop looking
    }
    next(Math.max(everyMs, cost * 50));
  };
  bot.once("end", () => {
    stopped = true;
    if (state.timer) clearTimeout(state.timer);
  });
  next(everyMs);
}
