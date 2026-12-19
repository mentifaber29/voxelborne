// Every life in the arena measured (5u), from the bot's own client, for the trace only: nothing of
// it reaches the agent. A life runs from the drill's or level's beginning (or a respawn) to a death
// or the run's end; at each end an `arena_life` record: the rods (most carried, at the end), the
// lowest health and the time below 6, the meals (food rises) and the health healed, the blocks dug
// within reach (nether bricks and the fortress's other blocks apart, the owner's needless tunnels),
// the blocks placed (the walls), and for a drill the path every half second with the nearest
// hostile. The hits, the reactions and the death message are the trace's own records (hurt,
// reaction_start, chat), joined by time in lives.ts.
import type { Bot } from "mineflayer";
import type { Block } from "prismarine-block";
import type { Entity } from "prismarine-entity";

const REACH = 6.5;
const SAMPLE_MS = 500;
const FORTRESS = /nether_brick/;
const FLUID_OR_FIRE = /^(air|cave_air|void_air|lava|water|fire|soul_fire|bubble_column|light)$/;
const HOSTILE = new Set(["blaze", "wither_skeleton", "skeleton", "magma_cube", "ghast", "zombified_piglin", "piglin", "piglin_brute", "hoglin", "wither", "enderman", "drowned", "zombie", "guardian"]);

export interface LifeRecord {
  life: number;
  /** Seconds since the arena's beginning. */
  from: number;
  to: number;
  end: "death" | "run end";
  at: number[] | null;
  rodsMost: number;
  rodsAtEnd: number;
  minHealth: number;
  belowSixSeconds: number;
  minFood: number;
  meals: number;
  healed: number;
  dug: Record<string, number>;
  fortressDug: number;
  placed: Record<string, number>;
  /** Drills: [seconds, x, y, z, health, nearest hostile's distance, its kind]. */
  path?: Array<[number, number, number, number, number, number | null, string | null]>;
}

const r1 = (v: number): number => Math.round(v * 10) / 10;

export class LifeMeter {
  private life = 0;
  private current: LifeRecord | null = null;
  private lastHealth = 20;
  private lastFood = 20;
  private lowSince: number | null = null;
  private sampler: NodeJS.Timeout | null = null;
  private readonly began = Date.now();
  private readonly listeners: Array<[string, (...a: never[]) => void]> = [];

  constructor(
    private readonly bot: Bot,
    private readonly trace: (type: string, data?: Record<string, unknown>) => void,
    private readonly withPath: boolean
  ) {}

  private seconds(): number {
    return r1((Date.now() - this.began) / 1000);
  }

  private on(event: string, fn: (...a: never[]) => void): void {
    (this.bot as unknown as { on(e: string, f: (...a: never[]) => void): void }).on(event, fn);
    this.listeners.push([event, fn]);
  }

  start(): void {
    this.open();
    this.on("health", () => this.onHealth());
    this.on("death", () => this.close("death"));
    this.on("spawn", () => {
      if (!this.current) this.open();
    });
    this.on("blockUpdate", ((oldBlock: Block | null, newBlock: Block | null) => this.onBlock(oldBlock, newBlock)) as never);
    this.sampler = setInterval(() => this.sample(), SAMPLE_MS);
  }

  /** Ends the life that runs (the run's end) and lets go of the bot. */
  stop(): void {
    if (this.sampler) clearInterval(this.sampler);
    this.sampler = null;
    if (this.current) this.close("run end");
    for (const [event, fn] of this.listeners) (this.bot as unknown as { removeListener(e: string, f: unknown): void }).removeListener(event, fn);
    this.listeners.length = 0;
  }

  private open(): void {
    this.life += 1;
    // At a respawn the client may still hold the dead body's 0 until the game's health packet.
    this.lastHealth = this.bot.health > 0 ? this.bot.health : 20;
    this.lastFood = this.bot.health > 0 ? (this.bot.food ?? 20) : 20;
    this.lowSince = this.lastHealth < 6 ? Date.now() : null;
    this.current = {
      life: this.life,
      from: this.seconds(),
      to: this.seconds(),
      end: "run end",
      at: null,
      rodsMost: 0,
      rodsAtEnd: 0,
      minHealth: r1(this.lastHealth),
      belowSixSeconds: 0,
      minFood: this.lastFood,
      meals: 0,
      healed: 0,
      dug: {},
      fortressDug: 0,
      placed: {},
      ...(this.withPath ? { path: [] } : {})
    };
    this.sample();
  }

  private close(end: LifeRecord["end"]): void {
    const life = this.current;
    if (!life) return;
    this.sample();
    if (this.lowSince !== null) life.belowSixSeconds = r1(life.belowSixSeconds + (Date.now() - this.lowSince) / 1000);
    this.lowSince = null;
    life.to = this.seconds();
    life.end = end;
    const p = this.bot.entity?.position;
    life.at = p ? [Math.round(p.x), Math.round(p.y), Math.round(p.z)] : null;
    if (end === "death") life.minHealth = 0;
    this.current = null;
    try {
      this.trace("arena_life", { ...life });
    } catch {
      // the trace is closed
    }
  }

  private onHealth(): void {
    const life = this.current;
    if (!life) return;
    const health = this.bot.health;
    const food = this.bot.food;
    if (health > this.lastHealth && health > 0) life.healed = r1(life.healed + health - this.lastHealth);
    if (food > this.lastFood) life.meals += 1;
    if (health > 0) life.minHealth = Math.min(life.minHealth, r1(health));
    life.minFood = Math.min(life.minFood, food);
    if (health < 6 && health > 0 && this.lowSince === null) this.lowSince = Date.now();
    if (health >= 6 && this.lowSince !== null) {
      life.belowSixSeconds = r1(life.belowSixSeconds + (Date.now() - this.lowSince) / 1000);
      this.lowSince = null;
    }
    this.lastHealth = health;
    this.lastFood = food;
  }

  private onBlock(oldBlock: Block | null, newBlock: Block | null): void {
    const life = this.current;
    const me = this.bot.entity?.position;
    if (!life || !oldBlock || !newBlock || !me || oldBlock.type === newBlock.type) return;
    const p = newBlock.position;
    if (Math.hypot(p.x + 0.5 - me.x, p.y + 0.5 - (me.y + 1.62), p.z + 0.5 - me.z) > REACH) return;
    const wasSolid = !FLUID_OR_FIRE.test(oldBlock.name);
    const isSolid = !FLUID_OR_FIRE.test(newBlock.name);
    if (wasSolid && !isSolid) {
      life.dug[oldBlock.name] = (life.dug[oldBlock.name] ?? 0) + 1;
      if (FORTRESS.test(oldBlock.name)) life.fortressDug += 1;
    } else if (!wasSolid && isSolid) {
      life.placed[newBlock.name] = (life.placed[newBlock.name] ?? 0) + 1;
    }
  }

  private sample(): void {
    const life = this.current;
    if (!life || !this.bot.entity) return;
    const rods = this.bot.inventory?.items().filter((i) => i.name === "blaze_rod").reduce((n, i) => n + i.count, 0) ?? 0;
    life.rodsMost = Math.max(life.rodsMost, rods);
    life.rodsAtEnd = rods;
    if (life.path) {
      const me = this.bot.entity.position;
      let nearest: Entity | null = null;
      let d = Infinity;
      for (const e of Object.values(this.bot.entities)) {
        if (!e.position || !HOSTILE.has(e.name ?? "") || e === this.bot.entity) continue;
        const dd = e.position.distanceTo(me);
        if (dd < d) {
          d = dd;
          nearest = e;
        }
      }
      life.path.push([this.seconds(), r1(me.x), r1(me.y), r1(me.z), r1(this.bot.health), nearest ? r1(d) : null, nearest?.name ?? null]);
    }
  }
}
