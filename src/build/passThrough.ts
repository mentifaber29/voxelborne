import type { Bot } from "mineflayer";
import { Vec3 } from "vec3";
import type { Vec3Like } from "../core/worldState";
import type { BlockData } from "./blockData";
import { formatBlockState, isAir, isLiquid, isReplaceable, isUnseen, type BlockState } from "./blockState";
import { placementOf } from "./materials";
import { eachCell, type Structure } from "./schematic";
import { setblockCommand } from "./stateSetter";

/**
 * What the pathfinder may do with the blocks of a finished build (the owner, 2026-11-19): dig
 * through them only when there is no other way ("it can be that there really is no other way
 * out"), and put each one back right behind the bot, one block deep at a time: "if an agent breaks
 * something built to get through, it also puts these blocks right back behind itself, so it really
 * only ever goes one block deep and then sets the two it broke back again".
 *
 * The pathfinder digs a built block as any other: no cost is put on it, since mineflayer-pathfinder
 * has no working way to (`exclusionAreasBreak` under 100 adds nothing and from 100 forbids; a step
 * cost of 2 or more on a wall's cells already loses the only way through, w2c's probes). Any built block that turns to air or water while no build
 * runs (`paused`: a build's hands dig on purpose) is remembered, whoever dug it: the pathfinder,
 * a walk's own way through (the body's walks dig outside the pathfinder's `isMining` too, w2c's
 * test), the model. Once the bot's body is out of that cell (it has stepped on), the block goes back
 * in its exact state, by a command on the bot's own server, with the item the dig gave taken out of
 * the inventory again. Without a command channel it is said in the trace.
 *
 * Only a dig the bot itself can have made (ct8): a built block that goes further off than a
 * player's arm reaches (`OWN_DIG_REACH`) is somebody else's work and stays as they left it. The
 * town's run of 2026-12-01: Leo's package of a main street dug one cell of a lane that Marie had
 * built ((361, 66, -1048): gravel in the lane's target, air in the street's). Marie stood forty
 * blocks off with no build of her own running, her guard took the cell for one dug through and set
 * the gravel again three seconds later, four times, and the street's package stayed at "1 cell
 * left" for half an hour.
 */

/**
 * How far from the bot's eyes a built block can be for its dig to be the bot's own: a survival
 * player's reach of 4.5 and the body's width, with room for the step it took since.
 */
export const OWN_DIG_REACH = 6;


const PLAYER_NAME = /^[A-Za-z0-9_]{1,16}$/;

export class BuiltGuard {
  private readonly built = new Map<string, { pos: Vec3Like; state: BlockState }>();
  /** Dug built blocks to put back: once the bot has been through the cell and is out of it again (`entered`). */
  private readonly pending = new Map<string, { pos: Vec3Like; state: BlockState; entered: boolean; since: number }>();
  private busy = false;
  private installed = false;
  private readonly undo: Array<() => void> = [];

  constructor(
    private readonly bot: Bot,
    private readonly data: BlockData,
    private readonly send: ((command: string) => Promise<string>) | null,
    private readonly log?: (event: Record<string, unknown>) => void,
    /** True while a build runs: its hands dig and place built cells on purpose. */
    private readonly paused: () => boolean = () => false
  ) {}

  /** Every block of a finished build, from now on dug by the pathfinder only when it must, and put back. */
  add(structure: Structure, origin: Vec3Like): void {
    for (const c of eachCell(structure)) {
      if (isAir(c.state) || isUnseen(c.state) || isLiquid(c.state)) continue;
      const pos = { x: origin.x + c.x, y: origin.y + c.y, z: origin.z + c.z };
      this.built.set(key(pos), { pos, state: c.state });
    }
    this.install();
  }

  /** site5: a build taken down (build_take_down): its blocks are no build's any more, and a dig of one is put back no more. */
  forget(structure: Structure, origin: Vec3Like): void {
    for (const c of eachCell(structure)) {
      const k = key({ x: origin.x + c.x, y: origin.y + c.y, z: origin.z + c.z });
      this.built.delete(k);
      this.pending.delete(k);
    }
  }

  /** How many built blocks are known (for a test). */
  get size(): number {
    return this.built.size;
  }

  private install(): void {
    if (this.installed) return;
    const pathfinder = (this.bot as unknown as { pathfinder?: { isMining?: () => boolean } }).pathfinder;
    // A bot without events (a test's stand-in) has nothing to guard.
    if (typeof (this.bot as { on?: unknown }).on !== "function") return;
    this.installed = true;
    const onUpdate = (old: { name?: string } | null, now: { name?: string; position?: Vec3Like } | null): void => {
      const p = now?.position;
      if (!p || !now?.name || this.paused()) return;
      const known = this.built.get(key(p));
      if (!known || old?.name !== known.state.name) return;
      const there = { name: now.name, properties: {} };
      if (!(isAir(there) || isLiquid(there) || isReplaceable(there))) return;
      const eyes = this.bot.entity.position.offset(0, 1.62, 0);
      const off = eyes.distanceTo(new Vec3(p.x + 0.5, p.y + 0.5, p.z + 0.5));
      if (off > OWN_DIG_REACH) {
        // Not this bot's dig: another agent's build took the cell on purpose, and it is theirs now.
        this.built.delete(key(p));
        this.log?.({ type: "built_taken_afar", cell: key(p), block: formatBlockState(known.state, { namespaced: false }), blocksOff: Math.round(off) });
        return;
      }
      this.pending.set(key(p), { ...known, entered: false, since: Date.now() });
      this.log?.({ type: "built_dug_through", cell: key(p), block: formatBlockState(known.state, { namespaced: false }), pathfinder: pathfinder?.isMining?.() === true });
    };
    const onTick = (): void => {
      if (this.pending.size === 0) return;
      for (const p of this.pending.values()) if (!p.entered && this.inBody(p.pos)) p.entered = true;
      if (!this.busy) void this.restoreBehind();
    };
    this.bot.on("blockUpdate", onUpdate);
    this.bot.on("physicsTick", onTick);
    this.undo.push(() => {
      this.bot.off("blockUpdate", onUpdate);
      this.bot.off("physicsTick", onTick);
    });
  }

  /** Off the bot again: its rule and its listeners (a test's tools, a body that goes). */
  dispose(): void {
    for (const u of this.undo.splice(0)) u();
    this.installed = false;
  }

  /** The bot's body in that cell, or touching it (its 0.6 wide, 1.8 high box). */
  private inBody(p: Vec3Like): boolean {
    const e = this.bot.entity.position;
    return e.x + 0.3 > p.x && e.x - 0.3 < p.x + 1 && e.z + 0.3 > p.z && e.z - 0.3 < p.z + 1 && e.y + 1.8 > p.y && e.y < p.y + 1;
  }

  /** The blocks the bot has stepped past, back in their state: the two of an opening together once it is one block on. */
  private async restoreBehind(): Promise<void> {
    this.busy = true;
    try {
      for (const [k, { pos, state, entered, since }] of [...this.pending]) {
        if (this.inBody(pos)) continue;
        // Behind the bot: it went through and is out again. Not yet: a cell dug ahead of it, which
        // its next step goes into. An opening it never used: once it is off, or after a minute.
        const away = this.bot.entity.position.distanceTo(new Vec3(pos.x + 0.5, pos.y, pos.z + 0.5)) > 4;
        if (!entered && !(away && Date.now() - since > 3000) && Date.now() - since < 60_000) continue;
        const now = this.bot.blockAt(new Vec3(pos.x, pos.y, pos.z));
        const there = now ? { name: now.name, properties: {} } : null;
        this.pending.delete(k);
        if (!there || !(isAir(there) || isReplaceable(there) || isLiquid(there))) continue;
        if (!this.send || !PLAYER_NAME.test(this.bot.username)) {
          this.log?.({ type: "built_not_restored", cell: k, why: "no command channel to the bot's server" });
          continue;
        }
        const items = Object.entries(placementOf(state, this.data).items);
        let paid = true;
        for (const [item, n] of items) {
          const out = await this.send(`clear ${this.bot.username} minecraft:${item} ${n}`);
          if (!/^Removed/i.test(out)) paid = false;
        }
        const out = await this.send(setblockCommand(pos, state, String(this.bot.game?.dimension ?? "overworld"), true));
        this.log?.({ type: "built_restored", cell: k, block: formatBlockState(state, { namespaced: false }), paid, ok: /^Changed the block|^Could not set/i.test(out) });
      }
    } catch (error) {
      this.log?.({ type: "built_restore_failed", why: error instanceof Error ? error.message : String(error) });
    } finally {
      this.busy = false;
    }
  }
}

const key = (p: Vec3Like): string => `${p.x},${p.y},${p.z}`;
