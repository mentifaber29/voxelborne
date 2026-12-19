import type { ProgramResult } from "../../body/body";
import type { BodyEvent, NewBodyEvent } from "../../body/events";
import type { Observation } from "../../body/observe";
import type { WorldState } from "../../core/worldState";
import type { BrainBody } from "../brainBody";

export function fakeObservation(overrides: Partial<Observation> = {}): Observation {
  return {
    position: { x: 10.5, y: 64, z: -3.5 },
    dimension: "overworld",
    time: { ticks: 1000, phase: "day" },
    health: 20,
    food: 20,
    oxygen: 20,
    inWater: false,
    burning: false,
    onGround: true,
    heldItem: null,
    armor: { head: null, chest: null, legs: null, feet: null, offhand: null },
    inventory: {},
    freeSlots: 36,
    tools: [],
    blocks: [
      { name: "grass_block", count: 300, nearest: { x: 10, y: 63, z: -4 }, distance: 1 },
      { name: "oak_log", count: 12, nearest: { x: 14, y: 64, z: -1 }, distance: 4.5 }
    ],
    entities: [],
    ...overrides
  };
}

export interface ProgramWorld {
  inventory: Record<string, number>;
  /** Tells inventory watchers that the inventory changed, as an arriving item would. */
  inventoryChanged(): void;
  addEvent(event: NewBodyEvent): void;
  /** Resolves after `ms`, or early when the program is interrupted (then `interrupted` is set). */
  sleep(ms: number): Promise<void>;
  readonly interrupted: string | null;
}

export type ProgramBehaviour = (code: string, world: ProgramWorld) => Promise<Partial<ProgramResult>> | Partial<ProgramResult>;

export interface FakeBody extends BrainBody {
  inventory: Record<string, number>;
  programs: Array<{ code: string; timeoutMs: number; helpers: string[]; standstill?: boolean }>;
  interrupts: string[];
  addEvent(event: NewBodyEvent): void;
}

/** A body without a server: programs do whatever `behaviour` says, the world is an inventory. */
export function fakeBody(behaviour: ProgramBehaviour = () => ({})): FakeBody {
  const events: BodyEvent[] = [];
  const watchers = new Set<() => void>();
  let wake: (() => void) | null = null;
  let interrupted: string | null = null;
  const addEvent = (event: NewBodyEvent): void => {
    events.push({ t: Date.now(), ...event } as BodyEvent);
  };
  const body: FakeBody = {
    inventory: {},
    programs: [],
    interrupts: [],
    addEvent,
    async runProgram(code, options) {
      body.programs.push({ code, timeoutMs: options.timeoutMs, helpers: (options.helpers ?? []).map((h) => h.name), ...(options.standstill !== undefined ? { standstill: options.standstill } : {}) });
      interrupted = null;
      const startedAt = Date.now();
      const world: ProgramWorld = {
        get inventory() {
          return body.inventory;
        },
        set inventory(value) {
          body.inventory = value;
        },
        addEvent,
        inventoryChanged: () => {
          for (const watcher of watchers) watcher();
        },
        sleep: (ms) =>
          new Promise<void>((resolve) => {
            const timer = setTimeout(done, ms);
            function done(): void {
              clearTimeout(timer);
              wake = null;
              resolve();
            }
            wake = done;
          }),
        get interrupted() {
          return interrupted;
        }
      };
      const partial = await behaviour(code, world);
      const result: ProgramResult = {
        status: "ok",
        logs: [],
        events: [],
        durationMs: Date.now() - startedAt,
        observation: body.observe(),
        ...partial
      };
      if (interrupted && !partial.status) {
        result.status = "interrupted";
        result.error = { code: "aborted", message: `the program was interrupted: ${interrupted}` };
      }
      return result;
    },
    observe: () => fakeObservation({ inventory: { ...body.inventory } }),
    snapshot(): WorldState {
      return {
        position: { x: 10.5, y: 64, z: -3.5 },
        dimension: "overworld",
        health: 20,
        food: 20,
        inventory: { ...body.inventory },
        blockAt: () => "air"
      };
    },
    eventCursor: () => events.length,
    eventsSince: (cursor) => events.slice(cursor),
    interrupt(reason) {
      body.interrupts.push(reason);
      interrupted = reason;
      wake?.();
      return true;
    },
    watchInventory(listener) {
      watchers.add(listener);
      return () => {
        watchers.delete(listener);
      };
    }
  };
  return body;
}
