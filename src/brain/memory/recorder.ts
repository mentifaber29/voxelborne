import type { BodyEvent } from "../../body/events";
import type { Vec3Like } from "../../core/worldState";
import { matchesName } from "../../core/conditions";
import type { MemoryStore, Place, PlaceKind, TakenBack } from "./store";
import { LockBusyError } from "./files";

const KIND_OF_BLOCK: Array<[pattern: string, kind: PlaceKind]> = [
  ["crafting_table", "crafting_table"],
  ["furnace", "furnace"],
  ["chest", "chest"],
  ["trapped_chest", "chest"],
  ["barrel", "chest"],
  ["*_bed", "bed"],
  // 9c: a nether portal mc.castPortal lit (castPortal.ts reports it as placed).
  ["nether_portal", "portal"]
];

/**
 * 19h2 (docs/phases/19h2.md), the owner's word (2026-12-04): the End's arrival is not recorded as a portal home. The end
 * portal sets the bot down on the obsidian platform at (100, 49, 0), where no portal stands; z19a-s1 (snap-e8efd24d) had it
 * in memory as "portal to overworld at 100,49,0 ... leads back to overworld" and tried mc.enterPortal there 3 times
 * (347.9, 357.8, 365.5 min). leaveOut off: recorded as both ends of any other trip.
 */
export const endArrivalKnobs = { leaveOut: true };

const key = (p: Vec3Like): string => `${Math.floor(p.x)},${Math.floor(p.y)},${Math.floor(p.z)}`;

function items(carried: Record<string, number>): string {
  const entries = Object.entries(carried);
  return entries.length === 0 ? "nothing" : entries.map(([name, count]) => `${name} ${count}`).join(", ");
}

/** Where events come from: the loop's body, or anything else with the same two methods. */
export interface EventSource {
  eventCursor(): number;
  eventsSince(cursor: number): BodyEvent[];
}

/**
 * Writes into memory what code can see for itself: where the bot died and what it carried,
 * where it placed a crafting table, furnace, chest or bed, both ends of every portal trip, and
 * what a chest held when the bot last had it open. Reads events with its own cursor, so nothing
 * is recorded twice and nothing is missed between contexts.
 */
export class MemoryRecorder {
  private cursor: number;
  /** Items taken out of what a finished task delivered, since the last takeTakenBack. */
  private taken: TakenBack[] = [];

  constructor(
    private readonly memory: MemoryStore,
    private readonly events: EventSource,
    /** Hears of a sync that stopped at a busy lock (for the trace). */
    private readonly onBusy?: (message: string) => void
  ) {
    this.cursor = events.eventCursor();
  }

  /**
   * Records everything that happened since the last call; returns what was saved. When memory's
   * lock is busy (another agent writes it), the event it was at and the ones after it wait for the
   * next call, and this one returns what it saved: a busy lock after a program must not turn the
   * program's result into an error, nor end a task at its start (5e part 0).
   */
  sync(): Place[] {
    const end = this.events.eventCursor();
    const events = this.events.eventsSince(this.cursor);
    const first = end - events.length;
    this.cursor = end;
    const saved: Place[] = [];
    for (let i = 0; i < events.length; i++) {
      try {
        this.record(events, i, saved);
      } catch (error) {
        if (!(error instanceof LockBusyError)) throw error;
        this.cursor = first + i;
        this.onBusy?.(error.message);
        break;
      }
    }
    return saved;
  }

  /** One event into memory; what it saved goes into `saved`. */
  private record(events: readonly BodyEvent[], i: number, saved: Place[]): void {
    const event = events[i];
    if (event.type === "death") {
      const respawn = events.slice(i + 1).find((e) => e.type === "respawn");
      const elsewhere = respawn && respawn.type === "respawn" && respawn.dimension !== event.dimension ? ` in ${respawn.dimension}` : "";
      const back = respawn && respawn.type === "respawn" ? `; respawned at ${key(respawn.position)}${elsewhere}` : "";
      saved.push(
        this.memory.savePlace({
          name: `death at ${key(event.position)}`,
          kind: "death",
          position: event.position,
          dimension: event.dimension,
          note: `died carrying ${items(event.carried)}; the items despawn about five minutes after death${back}`,
          auto: true
        }).place
      );
    } else if (event.type === "dimension") {
      // Both ends of the trip: the way back starts at the arrival portal, and the portal left
      // behind is the way back into this dimension next time.
      saved.push(
        this.memory.savePlace({
          name: `portal to ${event.to} at ${key(event.fromPosition)}`,
          kind: "portal",
          position: event.fromPosition,
          dimension: event.from,
          note: `leads to ${event.to}, arriving at ${key(event.position)}`,
          auto: true
        }).place
      );
      // 14m: the End's exit portal takes the bot to its spawn (src/body/endExit.ts), where no portal stands.
      if (event.from === "the_end") return;
      // 19h2: the way into the End is one way: its arrival platform is no portal back (endArrivalKnobs).
      if (event.to === "the_end" && endArrivalKnobs.leaveOut) return;
      saved.push(
        this.memory.savePlace({
          name: `portal to ${event.from} at ${key(event.position)}`,
          kind: "portal",
          position: event.position,
          dimension: event.to,
          note: `leads back to ${event.from}, arriving near ${key(event.fromPosition)}`,
          auto: true
        }).place
      );
    } else if (event.type === "placed") {
      const kind = KIND_OF_BLOCK.find(([pattern]) => matchesName(pattern, event.block))?.[1];
      if (!kind) return;
      saved.push(
        this.memory.savePlace({ name: `${event.block} at ${key(event.position)}`, kind, position: event.position, dimension: event.dimension, auto: true }).place
      );
    } else if (event.type === "village") {
      // 6h: a village the watcher saw (villageWatch.ts), once; one within SAME_VILLAGE of a known one is that one.
      const known = this.memory.places.some((p) => p.kind === "village" && p.dimension === event.dimension && Math.hypot(p.position.x - event.position.x, p.position.z - event.position.z) <= 128);
      if (!known) {
        saved.push(this.memory.savePlace({ name: `village at ${key(event.position)}`, kind: "village", position: event.position, dimension: event.dimension, note: `seen: ${event.text}`, auto: true }).place);
      }
    } else if (event.type === "cage") {
      // 8x: the blaze cage left for food, one place a spawner (the newest call's rods): the way back to the rest of the rods.
      saved.push(
        this.memory.savePlace({
          name: `blaze cage at ${key(event.position)}`,
          kind: "resource",
          position: event.position,
          dimension: event.dimension,
          note: `the blaze cage round this spawner, left for food at ${event.rods} of ${event.wanted} rods with ${event.meals} meals${event.entry ? `; the way in: its opened wall by ${key(event.entry)}` : ""}; it stands: mc.blazeCage({ spawner: { x: ${event.position.x}, y: ${event.position.y}, z: ${event.position.z} } }) walks in, closes it and farms on`,
          auto: true
        }).place
      );
    } else if (event.type === "container") {
      // What it held is known only from this look; the place makes the chest show up in digests and observations.
      this.taken.push(...this.memory.recordContainer(event).takenBack);
      const known = this.memory.places.some((p) => p.dimension === event.dimension && key(p.position) === key(event.position));
      if (!known) {
        saved.push(this.memory.savePlace({ name: `${event.block} at ${key(event.position)}`, kind: "chest", position: event.position, dimension: event.dimension, auto: true }).place);
      }
    }
  }

  /** What was taken out of a finished task's delivery since the last call (the loop tells the model). */
  takeTakenBack(): TakenBack[] {
    const taken = this.taken;
    this.taken = [];
    return taken;
  }
}

/** The note for the model after a program took items out of a delivery. */
export function takenBackNote(taken: readonly TakenBack[]): string {
  if (taken.length === 0) return "";
  const lines = taken.map(
    (t) => `${t.count} ${t.item} out of the container at (${t.position.x}, ${t.position.y}, ${t.position.z}), which the finished task "${t.delivery.goal}" (${t.delivery.by}'s, for ${t.delivery.for}) delivered there`
  );
  return `Note: this program took ${lines.join("; and ")}. That is not a store for other tasks: put them back unless your own task says to take them from there.`;
}
