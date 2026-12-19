import type { Bot } from "mineflayer";
import { countInventory, normalizeDimension, type Vec3Like } from "../core/worldState";
import { lavaAtDeath } from "./deathLoss";
import { roundPos } from "./nav";
import { nearbyEntities } from "./observe";

/** Things that happened to the bot rather than things it did. `t` is epoch milliseconds. */
export type BodyEvent = { t: number } & (
  | { type: "damage"; amount: number; health: number }
  /** `carried` is what the bot had on it shortly before; it now lies at `position` for about five minutes. */
  | {
      type: "death";
      position: Vec3Like;
      dimension: string;
      carried: Record<string, number>;
      /** Dead in the lava itself (its feet or body in it): what it carried burned there (5i). */
      inLava?: boolean;
      /** Lava next to the death cell: some of what it dropped may have landed in it. */
      lavaBeside?: boolean;
      /** Fire in or beside the death cell (soul fire on soul sand or soil does not go out). */
      fireBeside?: boolean;
      /** The hostiles within 12 at the death, by name (5x: what may still stand there after the respawn). */
      hostiles?: Record<string, number>;
    }
  /** Back in the world after a death. Only after a death: going through a portal is a "dimension" event. */
  | { type: "respawn"; position: Vec3Like; dimension: string }
  /** The bot went into another dimension alive (a portal, a teleport): where it left and where it arrived. */
  | { type: "dimension"; from: string; to: string; fromPosition: Vec3Like; position: Vec3Like }
  /**
   * Chat and system lines. `source` is where the server put the line: "chat" for player chat
   * (the bot's own included), "system" for server messages such as advancements and deaths,
   * "game_info" for the action bar.
   */
  | { type: "chat"; message: string; source: string }
  /** A line another player typed: in public chat, or as a whisper to the bot (`whisper`). The sender is the server's. */
  | { type: "heard"; from: string; text: string; whisper: boolean }
  /** A line the bot said: whispered to a player (`to`), or in public chat (`to` null). */
  | { type: "said"; text: string; to: string | null }
  /** A reflex took over or acted on its own, e.g. ate, fled, fought back. */
  | { type: "reflex"; name: string; detail: string }
  /**
   * pvp1 (playerFoe.ts): a real player hit the bot. `hits`: that player's hits within the last half minute, this one
   * included; `foe`: the body treats it as a foe now (`became`: from this hit on), for `minutes` more.
   */
  | { type: "struck"; by: string; hits: number; foe: boolean; became: boolean; minutes: number; health: number }
  /** The bot placed a block worth remembering: a crafting table, furnace, chest or bed. */
  | { type: "placed"; block: string; position: Vec3Like; dimension: string }
  /** The bot had a chest or barrel open (to look, deposit or withdraw); `items` is what it held when closed. */
  | { type: "container"; block: string; position: Vec3Like; dimension: string; items: Record<string, number> }
  /** 6h: a village came into sight (villageWatch.ts), told once: where, how far, what was seen (`text`). */
  | {
      type: "village";
      position: Vec3Like;
      dimension: string;
      distance: number;
      signs: { villager: number; bell: number; bed: number; workstation: number; dirt_path: number };
      villagers: Record<string, number>;
      workstations: Record<string, number>;
      text: string;
    }
  /**
   * 8x: the blaze cage left for food (blazeCage.ts; the owner: "he should of course remember the blaze cage, so as to get
   * the remaining blaze rods again easily afterwards"): its spawner, the rods carried of those wanted, the meals left, the
   * cell outside its opened wall (the way back in) when it left by one.
   */
  | { type: "cage"; position: Vec3Like; dimension: string; rods: number; wanted: number; meals: number; entry: Vec3Like | null }
  | { type: "disconnected"; reason: string }
);

/** Distributive Omit, so each variant keeps its own fields. */
export type NewBodyEvent = BodyEvent extends infer E ? (E extends { t: number } ? Omit<E, "t"> : never) : never;

const MAX_EVENTS = 500;
/** How often the inventory is noted while the bot is alive, so a death can say what was lost. */
const CARRIED_SAMPLE_MS = 1000;
/**
 * On death the server empties the inventory, and that update can arrive a moment before the
 * health update that says the bot died. An inventory that turns empty this soon after it was
 * full is taken to be that, not something the bot did.
 */
const SUDDEN_EMPTY_MS = 2000;

/**
 * Collects events from the moment it is created. Readers remember a cursor and ask for
 * everything since, so a program result can carry exactly what happened while it ran.
 */
export class EventLog {
  private readonly events: BodyEvent[] = [];
  /** Sequence number of events[0]; older events were dropped. */
  private base = 0;
  private lastHealth: number;
  private carried: { items: Record<string, number>; at: number } = { items: {}, at: 0 };
  /**
   * The server announces a death's respawn and a trip through a portal with the same packet, and
   * mineflayer emits "spawn" for both. A death in between is what tells them apart.
   */
  private dead = false;
  private dimension: string;
  /** Where the bot was when the server announced the new world; the position still is the old one then. */
  private leaving: { dimension: string; position: Vec3Like } | null = null;

  constructor(private readonly bot: Bot) {
    this.lastHealth = bot.health ?? 20;
    this.dimension = normalizeDimension(bot.game?.dimension);
    this.noteCarried();

    bot.on("health", () => {
      const health = bot.health;
      if (health > 0) this.noteCarried();
      if (health < this.lastHealth - 0.01 && health > 0) {
        this.add({ type: "damage", amount: Math.round((this.lastHealth - health) * 10) / 10, health: Math.round(health * 10) / 10 });
      }
      this.lastHealth = health;
    });
    bot.on("death", () => {
      this.dead = true;
      let lava = { inLava: false, lavaBeside: false, fireBeside: false };
      try {
        lava = lavaAtDeath(bot);
      } catch {
        // no world to look at: not known
      }
      const hostiles: Record<string, number> = {};
      try {
        for (const e of nearbyEntities(bot, { kind: "hostile", maxDistance: 12 })) hostiles[e.name] = (hostiles[e.name] ?? 0) + 1;
      } catch {
        // no entities to look at
      }
      this.add({ type: "death", position: roundPos(bot.entity.position), dimension: this.dimension, carried: { ...this.carried.items }, ...(lava.inLava ? { inLava: true } : {}), ...(lava.lavaBeside ? { lavaBeside: true } : {}), ...(lava.fireBeside ? { fireBeside: true } : {}), ...(Object.keys(hostiles).length ? { hostiles } : {}) });
      this.carried = { items: {}, at: Date.now() };
    });
    bot.on("respawn", () => {
      this.leaving = { dimension: this.dimension, position: roundPos(bot.entity.position) };
    });
    bot.on("spawn", () => {
      this.lastHealth = bot.health ?? 20;
      const now = normalizeDimension(bot.game?.dimension);
      const position = roundPos(bot.entity.position);
      if (this.dead) {
        this.dead = false;
        this.add({ type: "respawn", position, dimension: now });
      } else if (now !== this.dimension) {
        const from = this.leaving ?? { dimension: this.dimension, position };
        this.add({ type: "dimension", from: from.dimension, to: now, fromPosition: from.position, position });
      }
      this.dimension = now;
      this.leaving = null;
    });
    bot.on("messagestr", (message, position) => {
      this.add({ type: "chat", message: String(message).slice(0, 300), source: String(position ?? "chat") });
    });
    const sampler = setInterval(() => {
      if (bot.health > 0) this.noteCarried();
    }, CARRIED_SAMPLE_MS);
    // What arrives (a pickup, a craft) is noted at once: in 5e's d2 and d3 the harness killed the bot
    // the moment it held its second raw iron, and the death said raw_iron 1, the second sample
    // not yet taken. Losses are left to the sampler: a death empties the slots one by one first.
    bot.inventory?.on?.("updateSlot", (_slot: number, oldItem: { name: string; count: number } | null, newItem: { name: string; count: number } | null) => {
      if (bot.health > 0 && !this.dead && newItem && (!oldItem || oldItem.name !== newItem.name || newItem.count > oldItem.count)) this.noteCarried();
    });
    bot.on("end", (reason) => {
      clearInterval(sampler);
      this.add({ type: "disconnected", reason: String(reason) });
    });
  }

  private noteCarried(): void {
    const items = countInventory(this.bot.inventory?.slots ?? []);
    const now = Date.now();
    const suddenlyEmpty = Object.keys(items).length === 0 && Object.keys(this.carried.items).length > 0 && now - this.carried.at < SUDDEN_EMPTY_MS;
    if (!suddenlyEmpty) this.carried = { items, at: now };
  }

  add(event: NewBodyEvent): void {
    this.events.push({ t: Date.now(), ...event } as BodyEvent);
    if (this.events.length > MAX_EVENTS) {
      const drop = this.events.length - MAX_EVENTS;
      this.events.splice(0, drop);
      this.base += drop;
    }
  }

  /** Position to pass to `since` later. */
  cursor(): number {
    return this.base + this.events.length;
  }

  since(cursor: number): BodyEvent[] {
    return this.events.slice(Math.max(0, cursor - this.base));
  }

  /** Milliseconds since the last event of that type, or Infinity. */
  msSince(type: BodyEvent["type"]): number {
    for (let i = this.events.length - 1; i >= 0; i--) {
      if (this.events[i].type === type) return Date.now() - this.events[i].t;
    }
    return Number.POSITIVE_INFINITY;
  }
}
