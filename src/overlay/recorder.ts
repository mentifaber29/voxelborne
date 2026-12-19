import type { Bot } from "mineflayer";
import { programLabel, type OverlayItem } from "./state";

/**
 * The trace records the overlay needs at a video's resolution (ov1), written when something
 * changes, from mineflayer's own events and the body's: the hotbar by slot, the held slot, the
 * armour and the off-hand, health and food, a program's start and end, the mc actions in flight, a
 * reflex's start and end and a meal's.
 *
 * Only listens: no packet, no wait, no RCON, nothing the agent reads. A burst of slot updates (a
 * window's whole contents, a craft) is one record, written a moment later from a timer of its own;
 * the hotbar at most every HOTBAR_MIN_MS. What src/overlay/state.ts reads of each record is listed
 * there; docs/phases/ov1.md has the contract.
 */

export type TraceWrite = (type: string, data: Record<string, unknown>) => void;

/** Player inventory window slots (mineflayer, 1.21): armour 5-8, the hotbar 36-44, the off-hand 45. */
const ARMOR_SLOTS = { head: 5, chest: 6, legs: 7, feet: 8 } as const;
const HOTBAR_START = 36;
const OFFHAND_SLOT = 45;
/** The hotbar's record at most this often (a dig's pickups change counts every few ticks). */
export const HOTBAR_MIN_MS = 200;
/** An mc action's end is written this much later; the same action begun again within it goes on. */
export const CALL_END_HOLD_MS = 250;

interface SlotLike {
  name?: string;
  count?: number;
  maxDurability?: number;
  durabilityUsed?: number | null;
}

export function itemOf(v: unknown): OverlayItem | null {
  if (!v || typeof v !== "object") return null;
  const item = v as SlotLike;
  if (typeof item.name !== "string" || !item.name || item.name === "air") return null;
  const out: OverlayItem = { name: item.name, count: typeof item.count === "number" ? item.count : 1 };
  try {
    const max = item.maxDurability;
    if (typeof max === "number" && max > 0) {
      const used = typeof item.durabilityUsed === "number" ? item.durabilityUsed : 0;
      out.dur = Math.round(Math.max(0, (max - used) / max) * 100) / 100;
    }
  } catch {
    // an item whose components cannot be read shows no bar
  }
  return out;
}

/** The run's anchor for a later video: the wall clock now, and the world's age as the client has it. */
export function clockNow(bot: Bot | null, t0EpochMs?: number): Record<string, unknown> {
  const time = (bot as { time?: { age?: unknown; timeOfDay?: unknown } } | null)?.time;
  const num = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) ? v : null);
  return {
    epochMs: Date.now(),
    ...(t0EpochMs !== undefined ? { t0EpochMs } : {}),
    gameAge: num(time?.age),
    timeOfDay: num(time?.timeOfDay)
  };
}

interface Hud {
  hotbar: Array<OverlayItem | null>;
  held: number | null;
  equipment: { head: OverlayItem | null; chest: OverlayItem | null; legs: OverlayItem | null; feet: OverlayItem | null; offhand: OverlayItem | null };
}

function readHud(bot: Bot): Hud {
  const slots = (bot.inventory?.slots ?? []) as unknown[];
  const hotbar: Array<OverlayItem | null> = [];
  for (let i = 0; i < 9; i++) hotbar.push(itemOf(slots[HOTBAR_START + i]));
  const held = typeof bot.quickBarSlot === "number" ? bot.quickBarSlot : null;
  return {
    hotbar,
    held,
    equipment: {
      head: itemOf(slots[ARMOR_SLOTS.head]),
      chest: itemOf(slots[ARMOR_SLOTS.chest]),
      legs: itemOf(slots[ARMOR_SLOTS.legs]),
      feet: itemOf(slots[ARMOR_SLOTS.feet]),
      offhand: itemOf(slots[OFFHAND_SLOT])
    }
  };
}

export interface RecorderOptions {
  /** Epoch ms of the trace's t = 0 (TraceWriter.startedAt), for overlay_start's clock. */
  t0EpochMs?: number;
}

/** Starts writing the overlay's records for `bot`; returns the function that stops it. */
export function recordOverlay(bot: Bot, write: TraceWrite, options: RecorderOptions = {}): () => void {
  const safeWrite: TraceWrite = (type, data) => {
    try {
      write(type, data);
    } catch {
      // the trace's trouble is never the agent's
    }
  };
  const last = { hotbar: "", held: -1 as number | null, equipment: "", vitals: "" };
  let hotbarAt = 0;
  let dirty = { hotbar: false, equipment: false };
  let flushTimer: NodeJS.Timeout | null = null;
  const timers = new Set<NodeJS.Timeout>();
  const later = (ms: number, run: () => void): NodeJS.Timeout => {
    const timer = setTimeout(() => {
      timers.delete(timer);
      run();
    }, ms);
    timer.unref?.();
    timers.add(timer);
    return timer;
  };

  const flush = (): void => {
    flushTimer = null;
    let hud: Hud;
    try {
      hud = readHud(bot);
    } catch {
      return;
    }
    if (dirty.equipment) {
      dirty.equipment = false;
      const json = JSON.stringify(hud.equipment);
      if (json !== last.equipment) {
        last.equipment = json;
        safeWrite("equipment", { ...hud.equipment });
      }
    }
    if (dirty.hotbar) {
      const wait = hotbarAt + HOTBAR_MIN_MS - Date.now();
      if (wait > 0) {
        schedule(wait);
        return;
      }
      dirty.hotbar = false;
      const json = JSON.stringify(hud.hotbar);
      if (json !== last.hotbar) {
        last.hotbar = json;
        hotbarAt = Date.now();
        safeWrite("hotbar", { slots: hud.hotbar });
      }
    }
  };
  const schedule = (ms = 0): void => {
    if (flushTimer) return;
    flushTimer = later(ms, flush);
  };

  const onSlot = (slot: number): void => {
    if (slot >= HOTBAR_START && slot < HOTBAR_START + 9) dirty.hotbar = true;
    else if (slot === OFFHAND_SLOT || (slot >= ARMOR_SLOTS.head && slot <= ARMOR_SLOTS.feet)) dirty.equipment = true;
    else return;
    schedule();
  };
  const onHeld = (): void => {
    const held = typeof bot.quickBarSlot === "number" ? bot.quickBarSlot : null;
    if (held === null || held === last.held) return;
    last.held = held;
    safeWrite("held", { slot: held });
  };
  const onHealth = (): void => {
    const health = typeof bot.health === "number" ? Math.round(bot.health * 2) / 2 : null;
    const food = typeof bot.food === "number" ? bot.food : null;
    const json = `${health}/${food}`;
    if (json === last.vitals) return;
    last.vitals = json;
    safeWrite("vitals", { health, food });
  };
  /** After a respawn or a dimension change the client gets the whole inventory again. */
  const onRespawn = (): void => {
    dirty = { hotbar: true, equipment: true };
    schedule();
  };

  // A program's start and end (Body.runProgram), with a short label instead of its code.
  const onProgramStart = (code: unknown): void => {
    const text = typeof code === "string" ? code : "";
    const { label, calls } = programLabel(text);
    safeWrite("program_start", { label, calls, chars: text.length });
  };
  const onProgramEnd = (data: unknown): void => safeWrite("program_end", typeof data === "object" && data !== null ? { ...(data as Record<string, unknown>) } : {});

  // The mc actions in flight (calls.ts trackCalls): one start and one end per stretch of the same action.
  const inFlight = new Map<string, number>();
  const endsHeld = new Map<string, NodeJS.Timeout>();
  const onCall = (data: unknown): void => {
    const o = (typeof data === "object" && data !== null ? data : {}) as { name?: unknown; phase?: unknown };
    if (typeof o.name !== "string") return;
    const name = o.name;
    const n = inFlight.get(name) ?? 0;
    if (o.phase === "start") {
      inFlight.set(name, n + 1);
      if (n > 0) return;
      const held = endsHeld.get(name);
      if (held) {
        // Begun again at once (a dig in a loop): the stretch goes on, no end and no new start.
        clearTimeout(held);
        timers.delete(held);
        endsHeld.delete(name);
        return;
      }
      safeWrite("mc_call", { name, phase: "start" });
      return;
    }
    if (n <= 0) return;
    if (n > 1) {
      inFlight.set(name, n - 1);
      return;
    }
    inFlight.delete(name);
    endsHeld.set(
      name,
      later(CALL_END_HOLD_MS, () => {
        endsHeld.delete(name);
        safeWrite("mc_call", { name, phase: "end", heldMs: CALL_END_HOLD_MS });
      })
    );
  };
  const forward = (type: string) => (data: unknown): void => safeWrite(type, typeof data === "object" && data !== null ? { ...(data as Record<string, unknown>) } : {});

  const on: Array<[string, (...args: never[]) => void]> = [
    ["heldItemChanged", onHeld],
    ["health", onHealth],
    ["respawn", onRespawn],
    ["spawn", onRespawn],
    ["program_start", onProgramStart],
    ["program_end", onProgramEnd],
    ["mc_call", onCall],
    ["reaction_start", forward("reaction_start")],
    ["reaction_end", forward("reaction_end")],
    // rloop1 (src/body/reactionLock.ts): a reaction found circling, and its hold's end.
    ["reaction_lock", forward("reaction_lock")],
    ["reaction_lock_end", forward("reaction_lock_end")],
    ["meal_start", forward("meal_start")],
    ["meal_end", forward("meal_end")]
  ];
  const emitter = bot as unknown as { on(e: string, f: (...a: never[]) => void): void; removeListener(e: string, f: (...a: never[]) => void): void };
  for (const [event, listener] of on) emitter.on(event, listener);
  const inventory = bot.inventory as unknown as { on(e: string, f: (slot: number) => void): void; removeListener(e: string, f: (slot: number) => void): void } | undefined;
  inventory?.on("updateSlot", onSlot);

  // The whole HUD once, with the clock: a trace's reader starts from it.
  try {
    const hud = readHud(bot);
    last.hotbar = JSON.stringify(hud.hotbar);
    last.equipment = JSON.stringify(hud.equipment);
    last.held = hud.held;
    hotbarAt = Date.now();
    const health = typeof bot.health === "number" ? Math.round(bot.health * 2) / 2 : null;
    const food = typeof bot.food === "number" ? bot.food : null;
    last.vitals = `${health}/${food}`;
    safeWrite("overlay_start", {
      clock: clockNow(bot, options.t0EpochMs),
      hotbar: hud.hotbar,
      held: hud.held,
      armor: { head: hud.equipment.head, chest: hud.equipment.chest, legs: hud.equipment.legs, feet: hud.equipment.feet },
      offhand: hud.equipment.offhand,
      health,
      food,
      dimension: (bot as { game?: { dimension?: unknown } }).game?.dimension ?? null
    });
  } catch {
    // a bot without an inventory yet: the first slot update writes the hotbar
  }

  return () => {
    for (const [event, listener] of on) emitter.removeListener(event, listener);
    inventory?.removeListener("updateSlot", onSlot);
    for (const timer of timers) clearTimeout(timer);
    timers.clear();
    endsHeld.clear();
    flushTimer = null;
  };
}
