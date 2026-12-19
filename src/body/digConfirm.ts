// Round 17k (docs/phases/17k.md), the owner's word of 2026-12-02 on the walk on from the lava bridge's far end in z17a-s1's
// place ("have it checked first why the walk there then breaks off after the bridge, that really should not happen at all"):
// the walk stood at the top of the plugin's own tower in the basalt over the bridge, "no progress for 12 s" (7 of 49 walks across
// on server 3, with and without 17k's bridge change). Traced (bridgeBlock17k.itest.ts, BRIDGE17K_TRACE): the pathfinder's digs of
// that basalt were done for the client and not for the server. mineflayer ends a dig by its own clock and puts air in the cell of
// its world when the time is up (digging.js finishDigging); a server a few ticks behind has the dig short of its 70 % at that end
// and keeps it to finish by itself (the server's delayed destroy), its progress counted from the dig's start with
// whatever the hand holds at each tick. The tower's next step took the netherrack at once (both in the hotbar: no click, so none of
// mineflayer's own wait after a dig), and the server finished the basalt as by hand, 6.25 s from the start (1.25 x 5); a second dig
// in that time was dropped (one late dig at a time). The client walked into cells it held air and the server held basalt: put
// back at each move, jumping in place till the stuck watch.
// A player keeps the pickaxe on a block till it breaks, and a vanilla client puts a block it broke back when the server has not
// broken it (its prediction handler), and the player digs again. So here, for a dig in a walk (the pathfinder following a goal),
// beside the dig (its promise ends as before, at the client's end):
//   - the hand is kept (bot.equip of another item waits) till the server has said the cell changed (a block_change or
//     multi_block_change for it, its chunk sent anew), DIG_CONFIRM_MS at most after the client's end: the server's late dig ends
//     with the pickaxe, ticks later;
//   - no word by then: the block is put back in the client's world as the server still has it (the plugin, its path's block
//     changed, plans again and digs it again). For DIG_PUT_BACK_MS from a cell's first dig not taken, no longer (a cell the client
//     holds solid that the server has as air would be put back and dug for good): after it the client's air is kept as before.
// (A first form held the dig's promise till the word: the plugin's own digging flag, cleared by the client's end, let it begin the
// next dig meanwhile and the late end cleared the flag of that one: two digs at once, one aborted, 5 s more a walk.)
// Only the walk's digs (the owner's case); a knob, digConfirmKnobs.on (off: as before, the line of the drill).
import type { Bot } from "mineflayer";
import { Vec3 } from "vec3";
import type { Vec3Like } from "../core/worldState";
import { ActionError } from "./errors";

export const digConfirmKnobs = { on: true };
/** A dig the server has not said a word of this long after the client's end of it was not taken (ms). */
export const DIG_CONFIRM_MS = 1500;
/** A cell's block is put back for this long from its first dig not taken (ms); after it, the client's air is kept. */
export const DIG_PUT_BACK_MS = 16000;

/** 17k: per bot, when each cell's first dig not taken was (its key "x,y,z"). */
const firstNotTaken = new WeakMap<Bot, Map<string, number>>();
/** 17k: per bot, the walk's dig whose server word is waited for (the hand kept till then). */
const awaiting = new WeakMap<Bot, Promise<void>>();
const handHeld = new WeakSet<Bot>();

/**
 * 17k: bot.equip of another item into the hand waits while a walk's dig waits for the server's word (confirmDig), DIG_CONFIRM_MS at
 * most and its put-back: the server's late dig ends with the pickaxe in its hand, not with the next step's block. The item already
 * in the hand (the next dig's pickaxe) does not wait. Equips that wait, and those asked while some wait, go one after the other (the
 * place's netherrack and the next dig's pickaxe released together moved items by clicks at once: mineflayer's view of the inventory
 * went wrong, a pickaxe "none carried" in two reps). Installed once (vanilla.ts, with the dig's rule); the knob off: no wait.
 */
export function installHandHold(bot: Bot): void {
  if (handHeld.has(bot)) return;
  handHeld.add(bot);
  const raw = bot as unknown as { equip: (item: unknown, destination: unknown) => Promise<void> };
  if (typeof raw.equip !== "function") return;
  const equip = raw.equip.bind(bot);
  let queue: Promise<unknown> = Promise.resolve();
  let queued = 0;
  raw.equip = (item: unknown, destination: unknown): Promise<void> => {
    const wait = digConfirmKnobs.on && destination === "hand" ? awaiting.get(bot) : undefined;
    const type = typeof item === "number" ? item : (item as { type?: number } | null)?.type;
    const waits = wait !== undefined && (type === undefined || type !== bot.heldItem?.type);
    if (!waits && (queued === 0 || destination !== "hand")) return equip(item, destination);
    queued++;
    const run = queue.then(async () => {
      if (waits) await wait;
      return equip(item, destination);
    });
    queue = run.then(
      () => undefined,
      () => undefined
    ).then(() => {
      queued--;
    });
    return run;
  };
}

/** 17k: whether a cell whose dig was not taken now is put back: within DIG_PUT_BACK_MS of its first dig not taken (`first`, or none). */
export function putBack(first: number | null, now: number, windowMs = DIG_PUT_BACK_MS): boolean {
  return first === null || now - first < windowMs;
}

export type DigWord = "taken" | "wait" | "not taken";

/**
 * 17k: what a dig whose client end came `sinceEnd` ms ago comes to, from the server's last word on its cell since the dig began
 * (`said`: the state id it sent, or null: none) and the cell's state before the dig: taken when the server said another state;
 * not taken when it said none other by `confirmMs` (the same state said back is no break).
 */
export function digWord(said: number | null, before: number, sinceEnd: number, confirmMs = DIG_CONFIRM_MS): DigWord {
  if (said !== null && said !== before) return "taken";
  return sinceEnd >= confirmMs ? "not taken" : "wait";
}

/** 17k: the cell of a multi_block_change record (a section's coordinates and the record: state << 12 | x << 8 | z << 4 | y). */
export function multiRecordCell(section: Vec3Like, record: number | bigint): { cell: Vec3Like; state: number } {
  const v = typeof record === "bigint" ? record : BigInt(Math.trunc(record));
  return {
    cell: { x: section.x * 16 + Number((v >> 8n) & 15n), y: section.y * 16 + Number(v & 15n), z: section.z * 16 + Number((v >> 4n) & 15n) },
    state: Number(v >> 12n)
  };
}

export interface CellWatch {
  /** The state the server last said for the cell since the watch began, or null. */
  said(): number | null;
  stop(): void;
}

type PacketSource = { on(event: string, fn: (packet: never) => void): void; removeListener(event: string, fn: (packet: never) => void): void };

/** 17k: the server's own word on one cell from now on (its packets, not the client's guesses): a block change, a chunk sent anew. */
export function watchCell(bot: Bot, cell: Vec3Like): CellWatch {
  const client = (bot as unknown as { _client: PacketSource })._client;
  let said: number | null = null;
  const same = (p: Vec3Like): boolean => p.x === cell.x && p.y === cell.y && p.z === cell.z;
  const onBlock = (packet: { location: Vec3Like; type: number }): void => {
    if (same(packet.location)) said = packet.type;
  };
  const onMulti = (packet: { chunkCoordinates: Vec3Like; records: Array<number | bigint> }): void => {
    for (const record of packet.records) {
      const r = multiRecordCell(packet.chunkCoordinates, record);
      if (same(r.cell)) said = r.state;
    }
  };
  // A chunk sent anew carries the cell too: what the client's world has once it is loaded.
  const onChunk = (packet: { x: number; z: number }): void => {
    if (packet.x !== Math.floor(cell.x / 16) || packet.z !== Math.floor(cell.z / 16)) return;
    setImmediate(() => {
      const b = bot.blockAt(new Vec3(cell.x, cell.y, cell.z));
      if (b) said = b.stateId;
    });
  };
  client.on("block_change", onBlock as never);
  client.on("multi_block_change", onMulti as never);
  client.on("map_chunk", onChunk as never);
  return {
    said: () => said,
    stop: () => {
      client.removeListener("block_change", onBlock as never);
      client.removeListener("multi_block_change", onMulti as never);
      client.removeListener("map_chunk", onChunk as never);
    }
  };
}

/**
 * 17k: after the client's end of a walk's dig (mineflayer's air in its cell), the server's word waited for DIG_CONFIRM_MS, the hand
 * kept meanwhile (installHandHold); none: the block put back as it was (`before`, its state id), said as the bot's
 * "dig_unconfirmed" event, and ActionError cannot_dig (vanilla.ts runs it beside the dig and lets that go: the put-back is the word
 * the plugin plans on).
 */
export async function confirmDig(bot: Bot, watch: CellWatch, cell: Vec3Like, before: number, name: string): Promise<void> {
  const settling = settleDig(bot, watch, cell, before, name);
  // The hand waits for the word and the put-back both (a step after it plans on the block put back).
  const held = settling.then(
    () => undefined,
    () => undefined
  );
  awaiting.set(bot, held);
  try {
    await settling;
  } finally {
    if (awaiting.get(bot) === held) awaiting.delete(bot);
  }
}

async function settleDig(bot: Bot, watch: CellWatch, cell: Vec3Like, before: number, name: string): Promise<void> {
  const end = Date.now();
  let taken = false;
  try {
    for (;;) {
      const word = digWord(watch.said(), before, Date.now() - end);
      if (word === "taken") {
        taken = true;
        break;
      }
      if (word === "not taken") break;
      await new Promise((resolve) => setTimeout(resolve, 25));
    }
  } finally {
    watch.stop();
  }
  if (taken) return;
  const at = `(${cell.x}, ${cell.y}, ${cell.z})`;
  const firsts = firstNotTaken.get(bot) ?? new Map<string, number>();
  firstNotTaken.set(bot, firsts);
  const key = `${cell.x},${cell.y},${cell.z}`;
  const now = Date.now();
  for (const [k, t] of firsts) if (now - t > 4 * DIG_PUT_BACK_MS) firsts.delete(k);
  const first = firsts.get(key) ?? null;
  if (first === null) firsts.set(key, now);
  if (!putBack(first, now)) {
    bot.emit("dig_unconfirmed" as never, `${name} at ${at}: no word of the server in ${DIG_CONFIRM_MS / 1000} s, ${Math.round((now - first!) / 1000)} s after the first such dig there: the client's air kept` as never);
    return;
  }
  // Put back only over the client's own air (a word of the server's since, or a chunk, would have been taken above).
  const seen = bot.blockAt(new Vec3(cell.x, cell.y, cell.z));
  if (seen && seen.stateId !== before && seen.boundingBox === "empty") (bot as unknown as { _updateBlockState(p: Vec3, state: number): void })._updateBlockState(new Vec3(cell.x, cell.y, cell.z), before);
  bot.emit("dig_unconfirmed" as never, `${name} at ${at}: no word of the server in ${DIG_CONFIRM_MS / 1000} s; put back, to be dug again` as never);
  throw new ActionError("cannot_dig", `the server did not take the dig of ${name} at ${at} (no word of it in ${DIG_CONFIRM_MS / 1000} s): the block is still there, dig it again`, { block: { name, position: { x: cell.x, y: cell.y, z: cell.z } } });
}
