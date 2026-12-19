import { createHash, randomUUID } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import type { Bot } from "mineflayer";
import type { Vec3Like } from "../core/worldState";
import type { BlockData } from "./blockData";
import { formatBlockState, type BlockState } from "./blockState";
import { readSchematic, stateAt, writeSchematic, SchematicError, type Structure } from "./schematic";
import { fillCommand, setblockCommand } from "./stateSetter";
import { WorldApiRequestError, captureBox, checkInWorld, type Box, type WorldPlacement, type WorldReader, type WorldView } from "./worldApi";

/**
 * Round w8: the planner's admin mode on a vanilla server, without the Fabric mod (the owner's
 * decision of 2026-11-18: "capture through an observer bot, placement through server commands, in
 * admin mode only and never by the agent"). This is the write side of the planner's world API
 * (`settlement_planner/world_client.py`: `/world/apply`, `/world/undo`, `/world/arm`), as the mod
 * serves it on 1.20.1 (`WorldApiServer`, `BuildApplicationService`, `BuildPlan`), served by
 * src/build/worldApi.ts over an observer bot's view and written by RCON:
 *
 * - **apply**: the box as the observer sees it is the snapshot (the caller's undo record, returned
 *   and forgotten, as the mod does); the cells where the schematic's state differs, outside the
 *   keep regions, are written, each in exactly the schematic's state: `setblock ... strict` and,
 *   for a box of cells that all want one state, `fill ... strict` (no neighbour updates: a stair's
 *   shape, a fence's sides, water and sand stay as the schematic says; the owner's rule that a block
 *   with states ends in exactly its state). Every command runs `execute in` the request's dimension.
 *   The call returns once the observer shows every written cell (so the next capture reads them);
 *   a cell it does not show is written once more, and what is still off is counted in the answer.
 * - A cell whose state the server has no block for (a draft's invented `minecraft:oak_bed`, w8's
 *   model run) is not written: it stays as the world has it, and the answer names the state and
 *   its cells (`unplaceable`). The mod puts air there; refusing the whole apply instead lost a paid
 *   building in w8's run.
 * - **undo**: a snapshot written back, the same diff without keeps (the mod's `restore`).
 * - **arm**: placement is off unless an operator opened a window (at most `maxArmSeconds`), and it
 *   shuts itself. The mod's window is opened in game (by its arm command); a vanilla server has no such
 *   command, so the window is opened where the backend is started (src/build/adminRun.ts: `--arm`,
 *   and `arm <s>` typed into its terminal). Over HTTP it can only be shut, as with the mod: the
 *   planner may not open the gate it is held by.
 *
 * Only an admin backend has a placement: the world API an agent's own bot serves for the planner
 * in agents mode (src/build/packageTools.ts) has none and refuses every write.
 *
 * Block entities are not copied, as the mod's capture does not copy them: a chest the planner
 * replaces loses its contents, and one an undo puts back is empty.
 */

/** One cell to write: where, what the observer showed there, the state it is to have. */
export interface Change {
  pos: Vec3Like;
  before: BlockState;
  after: BlockState;
}

/** The game's limit for one fill (the gamerule's default). */
export const MAX_FILL_CELLS = 32_768;
/** The mod's default window (worldApiMaxArmSeconds). */
export const MAX_ARM_SECONDS = 3_600;

const sameState = (a: BlockState, b: BlockState): boolean => formatBlockState(a) === formatBlockState(b);

/**
 * The state as the game holds it: the block's current name (a 1.20.1 draft's "grass" is 1.21.11's
 * "short_grass", a rename and never a substitute) and every property, the ones the schematic leaves
 * out at the block's default (what the mod's BlockStateStrings.parse and `setblock` both make of a
 * bare name). Throws a 400 for a block or a property this version does not have (planChanges
 * leaves such a cell as the world has it, and names it).
 */
export function fullState(state: BlockState, data: BlockData): BlockState {
  if (state.name.includes(":")) throw new WorldApiRequestError(400, "bad_request", `${state.name} is no block of this server`);
  const current = data.current(state.name);
  if (!current) throw new WorldApiRequestError(400, "bad_request", `minecraft:${state.name} is no block of Minecraft ${data.version}`);
  const name = current.name;
  const allowed = data.states(name) ?? {};
  for (const [key, value] of Object.entries(state.properties)) {
    const values = allowed[key];
    if (!values) throw new WorldApiRequestError(400, "bad_request", `minecraft:${name} has no property ${key} (in ${formatBlockState(state)})`);
    if (values.length > 0 && !values.includes(value)) throw new WorldApiRequestError(400, "bad_request", `minecraft:${name} has no ${key}=${value} (in ${formatBlockState(state)})`);
  }
  const merged: Record<string, string> = { ...(data.defaults?.(name) ?? {}), ...state.properties };
  // Sorted, as the game prints a state: one state is one text, in a command too.
  return { name, properties: Object.fromEntries(Object.keys(merged).sort().map((k) => [k, merged[k]!])) };
}

const inside = (b: Box, p: Vec3Like): boolean => p.x >= b.min.x && p.x <= b.max.x && p.y >= b.min.y && p.y <= b.max.y && p.z >= b.min.z && p.z <= b.max.z;

export const sizeOfBox = (b: Box): Vec3Like => ({ x: b.max.x - b.min.x + 1, y: b.max.y - b.min.y + 1, z: b.max.z - b.min.z + 1 });

/** A state of the schematic this server cannot hold, and how many cells name it. */
export interface Unplaceable {
  state: string;
  cells: number;
  why: string;
}

export interface PlannedChanges {
  changes: Change[];
  /**
   * What the server has no block or state for (a draft's invented `minecraft:oak_bed`): those cells
   * are left as the world has them, never something else put there, and named here. The mod puts
   * air in their place (its BlockStateStrings.parse) and logs it.
   */
  unplaceable: Unplaceable[];
  /** The box as it is to stand after the write: the schematic's states whole, an unplaceable cell as it was. */
  target: Structure;
}

/**
 * The cells to write, as the mod's BuildPlan.create: every cell whose state differs from the world's
 * (both whole states), but none inside a keep region. `before` is the box as the observer sees it,
 * `target` the schematic of the same size; the target's states are checked and completed first.
 */
export function planChanges(before: Structure, target: Structure, box: Box, keeps: Box[], data: BlockData): PlannedChanges {
  const size = sizeOfBox(box);
  for (const [s, what] of [[before, "the world's box"], [target, "the schematic"]] as const) {
    if (s.size.x !== size.x || s.size.y !== size.y || s.size.z !== size.z) {
      throw new WorldApiRequestError(400, "bad_request", `${what} is ${s.size.x}x${s.size.y}x${s.size.z}, the box ${size.x}x${size.y}x${size.z}`);
    }
  }
  const why = new Map<number, string>();
  const palette = target.palette.map((s, i) => {
    try {
      return fullState(s, data);
    } catch (error) {
      if (!(error instanceof WorldApiRequestError)) throw error;
      why.set(i, error.message);
      return null;
    }
  });
  const counted = new Map<number, number>();
  const changes: Change[] = [];
  const cells = new Uint32Array(target.cells.length);
  const out: BlockState[] = [];
  const ids = new Map<string, number>();
  const id = (st: BlockState): number => {
    const k = formatBlockState(st);
    let n = ids.get(k);
    if (n === undefined) ids.set(k, (n = out.push(st) - 1));
    return n;
  };
  for (let y = 0; y < size.y; y++) {
    for (let z = 0; z < size.z; z++) {
      for (let x = 0; x < size.x; x++) {
        const i = x + size.x * (z + size.z * y);
        const p = target.cells[i]!;
        const after = palette[p];
        const was = stateAt(before, x, y, z);
        if (!after) {
          counted.set(p, (counted.get(p) ?? 0) + 1);
          cells[i] = id(was);
          continue;
        }
        cells[i] = id(after);
        if (sameState(was, after)) continue;
        const pos = { x: box.min.x + x, y: box.min.y + y, z: box.min.z + z };
        if (keeps.some((k) => inside(k, pos))) continue;
        changes.push({ pos, before: was, after });
      }
    }
  }
  const unplaceable = [...counted].map(([p, n]) => ({ state: formatBlockState(target.palette[p]!), cells: n, why: why.get(p)! }));
  return { changes, unplaceable, target: { ...target, palette: out, cells } };
}

/** One command and the cells it writes. */
export interface PlannedCommand {
  command: string;
  kind: "fill" | "setblock";
  changes: Change[];
}

/**
 * The commands that write these changes: the cells that want one state merged into boxes (along x,
 * then z, then y, each box only cells of that state that are to change, at most MAX_FILL_CELLS),
 * a box of one cell a setblock. Bottom up. Every command `strict` and `execute in` the dimension.
 */
export function commandsFor(changes: Change[], dimension: string, maxFill = MAX_FILL_CELLS): PlannedCommand[] {
  const key = (p: Vec3Like): string => `${p.x},${p.y},${p.z}`;
  const groups = new Map<string, Map<string, Change>>();
  for (const c of changes) {
    const k = formatBlockState(c.after);
    let g = groups.get(k);
    if (!g) groups.set(k, (g = new Map()));
    g.set(key(c.pos), c);
  }
  const out: Array<PlannedCommand & { at: Vec3Like }> = [];
  for (const group of groups.values()) {
    const left = new Map(group);
    const ordered = [...group.values()].sort((a, b) => a.pos.y - b.pos.y || a.pos.z - b.pos.z || a.pos.x - b.pos.x);
    for (const start of ordered) {
      if (!left.has(key(start.pos))) continue;
      const { x, y, z } = start.pos;
      const has = (dx: number, dy: number, dz: number): boolean => left.has(`${x + dx},${y + dy},${z + dz}`);
      let lx = 1;
      while (lx < maxFill && has(lx, 0, 0)) lx++;
      let lz = 1;
      while (lx * (lz + 1) <= maxFill && Array.from({ length: lx }, (_, i) => has(i, 0, lz)).every(Boolean)) lz++;
      let ly = 1;
      const layer = (dy: number): boolean => {
        for (let i = 0; i < lx; i++) for (let k = 0; k < lz; k++) if (!has(i, dy, k)) return false;
        return true;
      };
      while (lx * lz * (ly + 1) <= maxFill && layer(ly)) ly++;
      const cells: Change[] = [];
      for (let dy = 0; dy < ly; dy++) {
        for (let k = 0; k < lz; k++) {
          for (let i = 0; i < lx; i++) {
            const p = `${x + i},${y + dy},${z + k}`;
            cells.push(left.get(p)!);
            left.delete(p);
          }
        }
      }
      const to = { x: x + lx - 1, y: y + ly - 1, z: z + lz - 1 };
      const single = cells.length === 1;
      out.push({
        at: start.pos,
        kind: single ? "setblock" : "fill",
        command: single ? setblockCommand(start.pos, start.after, dimension, true) : fillCommand(start.pos, to, start.after, dimension, true),
        changes: cells
      });
    }
  }
  out.sort((a, b) => a.at.y - b.at.y || a.at.z - b.at.z || a.at.x - b.at.x);
  return out.map(({ at: _at, ...c }) => c);
}

/** What the server answers a write it did (or one it had nothing to do for: the cell was that state already). */
export const WRITE_DONE = /^(Changed the block|Could not set the block|Successfully filled|No blocks were filled)/i;

/** The placement window, as the mod's PlacementArming: opened by an operator, read from the clock, shut early on request. */
export class ArmWindow {
  private until: number | null = null;

  constructor(
    readonly maxSeconds = MAX_ARM_SECONDS,
    private readonly clock: () => number = Date.now
  ) {
    if (!(maxSeconds >= 1)) throw new Error("the longest window is at least one second");
  }

  /** Opens it for `seconds`, clamped to 1 .. maxSeconds; returns the seconds granted. */
  arm(seconds: number): number {
    const granted = Math.min(this.maxSeconds, Math.max(1, Math.floor(seconds)));
    this.until = this.clock() + granted * 1000;
    return granted;
  }

  disarm(): void {
    this.until = null;
  }

  get armed(): boolean {
    return this.until !== null && this.clock() < this.until;
  }

  /** Rounded up, so an open window never reads as zero. */
  get secondsRemaining(): number {
    if (this.until === null) return 0;
    const ms = this.until - this.clock();
    return ms <= 0 ? 0 : Math.ceil(ms / 1000);
  }
}

export interface AdminPlacementOptions {
  reader: WorldReader;
  data: BlockData;
  /** Server commands (RCON). */
  send: (command: string) => Promise<string>;
  /** Brings a box into the observer's view (src/build/adminWorld.ts eyeView); without it the box must be loaded. */
  view?: WorldView;
  window: ArmWindow;
  /**
   * Where the snapshot of an apply waits while it is written (`<placementId>.schem`), removed once
   * the answer is out: if the write breaks off and cannot be taken back, it is the undo record.
   */
  journalDir?: string;
  /** How long the observer may take to show what was written (default 5 s plus 2 ms a cell, at most 60 s). */
  showTimeoutMs?: (cells: number) => number;
  log?: (event: Record<string, unknown>) => void;
  /** Told of every write that went in, for a record of what the planner placed (src/build/adminCheck.ts). */
  onWrite?: (write: WriteEvent) => void;
}

/** One apply or undo as it went in: the box before, and the schematic it was to show (its states whole). */
export interface WriteEvent {
  kind: "apply" | "undo";
  placementId: string | null;
  dimension: string;
  box: Box;
  keeps: Box[];
  before: Structure;
  target: Structure;
  changed: number;
  mismatched: number;
}

const sleep = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));

/** A write the server stopped taking (RCON gone): 503, and whether what went in was taken back. */
export class WriteBroken extends WorldApiRequestError {
  constructor(
    message: string,
    readonly rolledBack: boolean
  ) {
    super(503, "world_unreachable", message);
  }
}

/** The admin placement the world API serves (`/world/apply`, `/world/undo`, `/world/arm`). */
export function adminPlacement(options: AdminPlacementOptions): WorldPlacement {
  const { reader, data, send, view, window } = options;
  const log = (type: string, e: Record<string, unknown> = {}): void => options.log?.({ type, ...e });
  const showTimeout = options.showTimeoutMs ?? ((n: number) => Math.min(60_000, 5_000 + 2 * n));

  const state = (): { placementEnabled: true; armed: boolean; secondsRemaining: number; maxArmSeconds: number } => ({
    placementEnabled: true,
    armed: window.armed,
    secondsRemaining: window.secondsRemaining,
    maxArmSeconds: window.maxSeconds
  });

  const requireArmed = (): void => {
    if (!window.armed) throw new WorldApiRequestError(409, "not_armed", "placement is disarmed; open a window where the admin backend runs (type arm <seconds> into its terminal, or start it with --arm <seconds>)");
  };

  /** The cells the observer does not show as wanted. */
  const notShown = (changes: Change[]): Change[] =>
    changes.filter((c) => {
      const now = reader.blockAt(c.pos.x, c.pos.y, c.pos.z);
      return !now || !sameState(now, c.after);
    });

  const waitShown = async (changes: Change[], ms: number): Promise<Change[]> => {
    const deadline = Date.now() + ms;
    let off = notShown(changes);
    while (off.length > 0 && Date.now() < deadline) {
      await sleep(50);
      off = notShown(off);
    }
    return off;
  };

  /**
   * Writes the changes and waits until the observer shows them; a cell still off is written once
   * more by itself. A command the server refuses is no reason to stop: its cells are counted.
   * Throws only when the commands cannot be sent at all (RCON gone), after taking back what it can.
   */
  const write = async (changes: Change[], dimension: string, what: string): Promise<{ commands: number; fills: number; refused: string[]; mismatched: Change[]; ms: number }> => {
    const started = Date.now();
    const planned = commandsFor(changes, dimension);
    const refused: string[] = [];
    const sent: PlannedCommand[] = [];
    try {
      for (const c of planned) {
        sent.push(c);
        const reply = await send(c.command);
        if (!WRITE_DONE.test(reply)) refused.push(`${c.command.replace(/^execute in \S+ run /, "")}: ${reply.slice(0, 160)}`);
      }
    } catch (error) {
      const reason = error instanceof Error ? error.message : String(error);
      log("admin_write_broken", { what, sent: sent.length, of: planned.length, reason });
      // Take back what went in (each cell to what the observer showed before), so that the world
      // is as the caller still believes it; if that breaks too, the journal keeps the snapshot.
      let back = 0;
      try {
        for (const c of commandsFor(sent.flatMap((s) => s.changes).map((ch) => ({ pos: ch.pos, before: ch.after, after: ch.before })), dimension)) {
          await send(c.command);
          back++;
        }
      } catch {
        throw new WriteBroken(`the server stopped taking commands after ${sent.length} of ${planned.length} (${reason}); ${back} taken back, the rest stays as written`, false);
      }
      throw new WriteBroken(`the server stopped taking commands after ${sent.length} of ${planned.length} (${reason}); what was written is taken back`, true);
    }
    let off = await waitShown(changes, showTimeout(changes.length));
    if (off.length > 0) {
      log("admin_write_again", { what, cells: off.length, first: off.slice(0, 5).map((c) => ({ pos: c.pos, want: formatBlockState(c.after) })) });
      for (const c of off) await send(setblockCommand(c.pos, c.after, dimension, true));
      off = await waitShown(off, 3_000);
    }
    const ms = Date.now() - started;
    log("admin_written", { what, cells: changes.length, commands: planned.length, fills: planned.filter((c) => c.kind === "fill").length, refused: refused.length, mismatched: off.length, ms });
    if (refused.length > 0) log("admin_refused", { what, commands: refused.slice(0, 10) });
    return { commands: planned.length, fills: planned.filter((c) => c.kind === "fill").length, refused, mismatched: off, ms };
  };

  const decode = (base64: unknown, name: string, box: Box): Structure => {
    if (typeof base64 !== "string" || base64.length === 0) throw new WorldApiRequestError(400, "bad_request", `${name} is missing`);
    let s: Structure;
    try {
      s = readSchematic(new Uint8Array(Buffer.from(base64, "base64")));
    } catch (error) {
      if (error instanceof SchematicError) throw new WorldApiRequestError(400, "bad_request", `${name}: ${error.message}`);
      throw error;
    }
    const size = sizeOfBox(box);
    if (s.size.x !== size.x || s.size.y !== size.y || s.size.z !== size.z) throw new WorldApiRequestError(400, "bad_request", `${name} is ${s.size.x}x${s.size.y}x${s.size.z}, the box ${size.x}x${size.y}x${size.z}`);
    return s;
  };

  /** The box in view, in the request's dimension, inside the world's height; what it holds now. */
  const look = async (box: Box, dimension: string | null): Promise<{ before: Structure; dimension: string }> => {
    if (view) await view.ensure({ minX: box.min.x, minZ: box.min.z, maxX: box.max.x, maxZ: box.max.z, y: box.max.y }, dimension);
    const want = dimension ? (dimension.includes(":") ? dimension : `minecraft:${dimension}`) : reader.dimension;
    if (want !== reader.dimension) throw new WorldApiRequestError(400, "bad_request", `the observer is in ${reader.dimension}, not ${want}`);
    checkInWorld(reader, box, "box");
    return { before: captureBox(reader, box), dimension: want };
  };

  return {
    state,
    disarm() {
      window.disarm();
      log("admin_disarmed", {});
      return state();
    },

    async apply({ box, schematic, keeps, placementId, dimension }) {
      requireArmed();
      const target = decode(schematic, "schematic", box);
      const id = placementId ?? randomUUID();
      const { before, dimension: dim } = await look(box, dimension);
      const { changes, unplaceable, target: standing } = planChanges(before, target, box, keeps, data);
      if (unplaceable.length > 0) log("admin_unplaceable", { placementId: id, states: unplaceable });
      // Re-checked before the first write: a window that shut while the box was read stays shut.
      requireArmed();
      const snapshot = writeSchematic(before);
      const journal = options.journalDir ? path.join(options.journalDir, `${id.replace(/[^A-Za-z0-9-]/g, "_")}.schem`) : null;
      if (journal) {
        fs.mkdirSync(path.dirname(journal), { recursive: true });
        fs.writeFileSync(journal, snapshot);
      }
      let written: Awaited<ReturnType<typeof write>>;
      try {
        written = await write(changes, dim, `apply ${id}`);
      } catch (error) {
        // Taken back: the world is as before and the journal says nothing. Not taken back: it is the undo record.
        if (journal && error instanceof WriteBroken && error.rolledBack) fs.rmSync(journal, { force: true });
        if (journal && fs.existsSync(journal)) log("admin_journal_kept", { placementId: id, journal });
        throw error;
      }
      if (journal) fs.rmSync(journal, { force: true });
      options.onWrite?.({ kind: "apply", placementId: id, dimension: dim, box, keeps, before, target: standing, changed: changes.length, mismatched: written.mismatched.length });
      log("admin_apply", { placementId: id, box, keeps: keeps.length, changed: changes.length, commands: written.commands, fills: written.fills, mismatched: written.mismatched.length, refused: written.refused.length, ms: written.ms });
      return {
        placementId: id,
        dimension: dim,
        box: boxJson(box),
        changedBlocks: changes.length,
        keptRegions: keeps.length,
        snapshot: snapshot.toString("base64"),
        snapshotSha256: createHash("sha256").update(snapshot).digest("hex"),
        // Additive, the vanilla backend's own: what it took to write, and what the observer does not show as wanted.
        commands: written.commands,
        mismatchedBlocks: written.mismatched.length,
        refusedCommands: written.refused.length,
        // States the server has no block for, their cells left as they were.
        unplaceable
      };
    },

    async undo({ box, snapshot, dimension }) {
      requireArmed();
      const target = decode(snapshot, "snapshot", box);
      const { before, dimension: dim } = await look(box, dimension);
      requireArmed();
      const { changes, unplaceable, target: standing } = planChanges(before, target, box, [], data);
      if (unplaceable.length > 0) log("admin_unplaceable", { undo: true, states: unplaceable });
      const written = await write(changes, dim, "undo");
      options.onWrite?.({ kind: "undo", placementId: null, dimension: dim, box, keeps: [], before, target: standing, changed: changes.length, mismatched: written.mismatched.length });
      log("admin_undo", { box, restored: changes.length, commands: written.commands, mismatched: written.mismatched.length, ms: written.ms });
      return { dimension: dim, box: boxJson(box), restoredBlocks: changes.length, mismatchedBlocks: written.mismatched.length };
    }
  };
}

const boxJson = (b: Box): { min: number[]; max: number[] } => ({ min: [b.min.x, b.min.y, b.min.z], max: [b.max.x, b.max.y, b.max.z] });

const PLAYER_NAME = /^[A-Za-z0-9_]{1,16}$/;

export interface EyeViewOptions {
  /** The widest square of columns one look brings in: well inside the server's view distance (10 chunks: 128). */
  reach?: number;
  /** How long chunks may take to arrive after a move (default 30 s). */
  timeoutMs?: number;
  log?: (event: Record<string, unknown>) => void;
}

/**
 * The observer as the planner's eyes: a bot in spectator mode that the backend moves (`tp`, by
 * RCON) over a box the planner asks about, until the chunks round it are loaded, the way a person
 * goes to look. Spectator: it touches nothing and nothing touches it. A move into land nobody has
 * been to makes the server generate it, as a player's walk would.
 */
export function eyeView(bot: Bot, reader: WorldReader, send: (command: string) => Promise<string>, options: EyeViewOptions = {}): WorldView {
  if (!PLAYER_NAME.test(bot.username)) throw new Error(`not a player name for a command: ${JSON.stringify(bot.username)}`);
  const reach = options.reach ?? 128;
  const timeoutMs = options.timeoutMs ?? 30_000;
  return {
    reach,
    async ensure(area, dimension) {
      const want = dimension ? (dimension.includes(":") ? dimension : `minecraft:${dimension}`) : reader.dimension;
      const chunks: Array<[number, number]> = [];
      for (let cx = Math.floor(area.minX / 16); cx <= Math.floor(area.maxX / 16); cx++) for (let cz = Math.floor(area.minZ / 16); cz <= Math.floor(area.maxZ / 16); cz++) chunks.push([cx * 16, cz * 16]);
      const ready = (): boolean => reader.dimension === want && chunks.every(([x, z]) => reader.loaded(x, z));
      if (ready()) return;
      const x = Math.floor((area.minX + area.maxX) / 2) + 0.5;
      const z = Math.floor((area.minZ + area.maxZ) / 2) + 0.5;
      const y = reader.dimension === want && Number.isFinite(bot.entity?.position?.y) ? Math.floor(bot.entity.position.y) : Math.min(reader.maxY, (area.y ?? 100) + 16);
      const started = Date.now();
      const reply = await send(`execute in ${want} run tp ${bot.username} ${x} ${y} ${z}`);
      if (!/^Teleported/i.test(reply)) throw new WorldApiRequestError(503, "world_unreachable", `the observer could not be moved there: ${reply.slice(0, 160)}`);
      const deadline = started + timeoutMs;
      while (!ready() && Date.now() < deadline) await sleep(100);
      const loaded = chunks.filter(([cx, cz]) => reader.dimension === want && reader.loaded(cx, cz)).length;
      options.log?.({ type: "eye_moved", to: { x: Math.floor(x), y, z: Math.floor(z) }, dimension: want, chunks: chunks.length, loaded, ms: Date.now() - started });
    }
  };
}
