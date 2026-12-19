// The pathfinder's step costs that depend on the world alone, cached (5k). The plugin asks its step
// rules for every block of every move it weighs: in a basalt delta some 60 times a visited node,
// 817,529 calls in a 10 s search that visited 13,151 nodes, 7 of its 10 s in lavaStepCost and
// cliffEdgeStepCost, each cell asked about 33 times over; the search timed out, and goTo made 48
// blocks in 120 s. With the costs cached per cell the same search found its way in 2.2 s and goTo
// made 58 blocks in 24.5 s.
//
// Two kinds of store, one set of listeners per bot:
// - per cell (`cell`): a rule that reads the cell's own column below it (lava down to the Nether's
//   floor, the floor under the cell), the 8 columns round it below and at its level (lava beside,
//   drops beside, railings, the void). A block that changes forgets every cached cell at its height
//   or above in its own column and the 8 round it. Nothing above a cell is read, so a change above
//   forgets nothing below it.
// - per column (`column`): a verdict on a column from a top down (5j's deadly drop, which it kept for
//   a second; folded in here). A block that changes forgets the tops at its height or above in its
//   column.
// A chunk loaded or unloaded forgets its columns and the ring round them (what was "unloaded, not
// known to be a drop" is known now); a respawn or a change of dimension forgets all. A cached cost
// must never outlive what it was read from: a stale "safe" over lava is the dangerous way round.
// Rules that change with time or with where the bot stands (the dragon's reach, the breath clouds,
// 5j's gate on the edge cost by the bot's distance) are not for these stores: such a gate is asked
// on every call, outside the cached verdict.
import type { Bot } from "mineflayer";
import type { Vec3 } from "vec3";

export type StepRule = (block: { position?: Vec3 }) => number;

export interface CachedStepCost extends StepRule {
  /** Cells cached now. */
  size(): number;
  /** Lookups answered from the cache, and computed. */
  stats(): { hits: number; misses: number };
}

export interface WorldStepCache {
  /** One step rule: the sum of `rules`, cached per cell. */
  cell(rules: StepRule[]): CachedStepCost;
  /** A verdict on the column from (x, top, z) down, cached per column top. */
  column<A, T>(verdict: (a: A, x: number, top: number, z: number) => T): (a: A, x: number, top: number, z: number) => T;
  clear(): void;
}

/** Past this many entries a store starts again (a long walk would otherwise keep every cell it weighed). */
export const STEP_COST_CACHE_MAX = 400000;

type Events = { on(event: string, listener: (...args: unknown[]) => void): void };

/** Entries by column ("x,z"), then by height. */
class Store<T> {
  private readonly columns = new Map<string, Map<number, T>>();
  private entries = 0;
  constructor(private readonly ring: number) {}
  get(x: number, y: number, z: number): T | undefined {
    return this.columns.get(`${x},${z}`)?.get(y);
  }
  set(x: number, y: number, z: number, value: T): void {
    if (this.entries >= STEP_COST_CACHE_MAX) this.clear();
    const key = `${x},${z}`;
    let column = this.columns.get(key);
    if (!column) this.columns.set(key, (column = new Map()));
    if (!column.has(y)) this.entries++;
    column.set(y, value);
  }
  size(): number {
    return this.entries;
  }
  clear(): void {
    this.columns.clear();
    this.entries = 0;
  }
  private forgetColumn(x: number, z: number, fromY: number): void {
    const key = `${x},${z}`;
    const column = this.columns.get(key);
    if (!column) return;
    for (const y of [...column.keys()]) {
      if (y < fromY) continue;
      column.delete(y);
      this.entries--;
    }
    if (column.size === 0) this.columns.delete(key);
  }
  /** A block changed at (x, y, z): what was read from it is gone. */
  changed(x: number, y: number, z: number): void {
    for (let dx = -this.ring; dx <= this.ring; dx++) for (let dz = -this.ring; dz <= this.ring; dz++) this.forgetColumn(x + dx, z + dz, y);
  }
  chunk(corner: { x: number; z: number }): void {
    for (let x = corner.x - 1; x <= corner.x + 16; x++) for (let z = corner.z - 1; z <= corner.z + 16; z++) this.forgetColumn(x, z, -Infinity);
  }
}

const caches = new WeakMap<object, WorldStepCache>();

/** The bot's stores and their listeners (one set per bot, however often it is asked for). */
export function worldStepCache(bot: Bot): WorldStepCache {
  const known = caches.get(bot);
  if (known) return known;
  const stores: Array<Store<unknown>> = [];
  const events = bot as unknown as Events;
  events.on("blockUpdate", (...args: unknown[]) => {
    const [before, after] = args as Array<{ position?: Vec3 } | null>;
    const p = after?.position ?? before?.position;
    if (p) for (const s of stores) s.changed(Math.floor(p.x), Math.floor(p.y), Math.floor(p.z));
  });
  const onChunk = (...args: unknown[]): void => {
    const corner = args[0] as { x: number; z: number } | undefined;
    if (corner) for (const s of stores) s.chunk(corner);
  };
  events.on("chunkColumnLoad", onChunk);
  events.on("chunkColumnUnload", onChunk);
  const clear = (): void => {
    for (const s of stores) s.clear();
  };
  events.on("respawn", clear);
  events.on("spawn", clear);

  const cache: WorldStepCache = {
    cell(rules) {
      const store = new Store<number>(1);
      stores.push(store as Store<unknown>);
      let hits = 0;
      let misses = 0;
      const rule = ((block: { position?: Vec3 }): number => {
        const p = block.position;
        const compute = (): number => rules.reduce((sum, r) => sum + r(block), 0);
        if (!p) return compute();
        const cached = store.get(p.x, p.y, p.z);
        if (cached !== undefined) {
          hits++;
          return cached;
        }
        misses++;
        const cost = compute();
        store.set(p.x, p.y, p.z, cost);
        return cost;
      }) as CachedStepCost;
      rule.size = () => store.size();
      rule.stats = () => ({ hits, misses });
      return rule;
    },
    column<A, T>(verdict: (a: A, x: number, top: number, z: number) => T) {
      const store = new Store<T>(0);
      stores.push(store as Store<unknown>);
      return (a: A, x: number, top: number, z: number): T => {
        const cached = store.get(x, top, z);
        if (cached !== undefined) return cached;
        const value = verdict(a, x, top, z);
        store.set(x, top, z, value);
        return value;
      };
    },
    clear
  };
  caches.set(bot, cache);
  return cache;
}

/** One rule: the sum of `rules`, cached per cell and forgotten as above (the bot's own stores). */
export function cachedStepCost(bot: Bot, rules: StepRule[]): CachedStepCost {
  return worldStepCache(bot).cell(rules);
}
