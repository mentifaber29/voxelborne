// Round 17k (docs/phases/17k.md), the second part: a walk's dig is done when the server says so (digConfirm.ts). The pure word on
// a dig, on the numbers of the stall traced at the tower over z17a-s1's lava sea (basalt at (-2087, 48, 164) dug for the client,
// the server's word on it the basalt back, or none), and the cell of a multi_block_change record.
import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { test } from "node:test";
import { Vec3 } from "vec3";
import { DIG_CONFIRM_MS, DIG_PUT_BACK_MS, confirmDig, digConfirmKnobs, digWord, installHandHold, multiRecordCell, putBack, watchCell } from "./digConfirm";

const BASALT = 197; // any state id: the cell's before
const AIR = 0;

test("17k: the server's air for the cell is the dig taken, at once and late", () => {
  assert.equal(digWord(AIR, BASALT, 0), "taken");
  assert.equal(digWord(AIR, BASALT, 5000), "taken");
  // Another state than before (lava flowing in, a block of another kind): the cell changed, taken.
  assert.equal(digWord(12345, BASALT, 100), "taken");
});

test("17k: no word, or the same block said back, is waited for, then the dig not taken", () => {
  assert.equal(digWord(null, BASALT, 0), "wait");
  assert.equal(digWord(null, BASALT, DIG_CONFIRM_MS - 1), "wait");
  assert.equal(digWord(null, BASALT, DIG_CONFIRM_MS), "not taken");
  // The server's "abort destroying since another started" sends the basalt back: no break.
  assert.equal(digWord(BASALT, BASALT, 200), "wait");
  assert.equal(digWord(BASALT, BASALT, DIG_CONFIRM_MS + 10), "not taken");
});

test("17k: a multi_block_change record's cell and state (state << 12 | x << 8 | z << 4 | y)", () => {
  // Section (-131, 3, 10) holds x -2096..-2081, y 48..63, z 160..175: (-2087, 48, 164) is x 9, y 0, z 4 in it.
  const record = (BASALT << 12) | (9 << 8) | (4 << 4) | 0;
  assert.deepEqual(multiRecordCell({ x: -131, y: 3, z: 10 }, record), { cell: { x: -2087, y: 48, z: 164 }, state: BASALT });
  assert.deepEqual(multiRecordCell({ x: -131, y: 3, z: 10 }, BigInt(record)), { cell: { x: -2087, y: 48, z: 164 }, state: BASALT });
});

/** A bot as far as the watch and the confirmation go: its packets, its world of one cell, its events. */
function fakeBot(cellState: number): { bot: never; client: EventEmitter; cell: { state: number }; said: string[] } {
  const client = new EventEmitter();
  const cell = { state: cellState };
  const said: string[] = [];
  const bot = Object.assign(new EventEmitter(), {
    _client: client,
    blockAt: () => ({ stateId: cell.state, boundingBox: cell.state === AIR ? "empty" : "block" }),
    _updateBlockState: (_p: Vec3, state: number) => {
      cell.state = state;
    },
    equipped: [] as Array<{ item: string; at: number }>,
    equip(this: { equipped: Array<{ item: string; at: number }> }, item: string): Promise<void> {
      this.equipped.push({ item, at: Date.now() });
      return Promise.resolve();
    }
  });
  bot.on("dig_unconfirmed", (s: string) => said.push(s));
  return { bot: bot as never, client, cell, said };
}

test("17k: the server's block_change of the cell to air before the client's end: taken, nothing put back", async () => {
  const { bot, client, cell } = fakeBot(BASALT);
  const watch = watchCell(bot, { x: -2087, y: 48, z: 164 });
  client.emit("block_change", { location: { x: -2087, y: 48, z: 164 }, type: AIR });
  cell.state = AIR;
  await confirmDig(bot, watch, { x: -2087, y: 48, z: 164 }, BASALT, "basalt");
  assert.equal(cell.state, AIR);
  assert.equal(client.listenerCount("block_change"), 0);
});

test("17k: no word of the server: the basalt put back over the client's own air, cannot_dig, the event said", async () => {
  const { bot, client, cell, said } = fakeBot(BASALT);
  const watch = watchCell(bot, { x: -2087, y: 48, z: 164 });
  // Another cell's change is no word on this one.
  client.emit("block_change", { location: { x: -2088, y: 48, z: 164 }, type: AIR });
  cell.state = AIR; // mineflayer's own air at the client's end
  const t0 = Date.now();
  await assert.rejects(confirmDig(bot, watch, { x: -2087, y: 48, z: 164 }, BASALT, "basalt"), /did not take the dig of basalt at \(-2087, 48, 164\)/);
  assert.ok(Date.now() - t0 >= DIG_CONFIRM_MS - 50);
  assert.equal(cell.state, BASALT);
  assert.equal(said.length, 1);
  assert.equal(client.listenerCount("block_change"), 0);
  assert.equal(client.listenerCount("multi_block_change"), 0);
  assert.equal(client.listenerCount("map_chunk"), 0);
});

test("17k: the hand is kept while the server's word on a walk's dig is waited for: the next step's equip comes after it", async () => {
  const { bot, client } = fakeBot(BASALT);
  installHandHold(bot);
  const watch = watchCell(bot, { x: -2088, y: 46, z: 164 });
  const confirming = confirmDig(bot, watch, { x: -2088, y: 46, z: 164 }, BASALT, "basalt");
  const t0 = Date.now();
  const equipping = (bot as unknown as { equip(item: string, destination: string): Promise<void> }).equip("netherrack", "hand");
  setTimeout(() => client.emit("block_change", { location: { x: -2088, y: 46, z: 164 }, type: AIR }), 200);
  await Promise.all([confirming, equipping]);
  const equipped = (bot as unknown as { equipped: Array<{ item: string; at: number }> }).equipped;
  assert.equal(equipped.length, 1);
  assert.ok(equipped[0].at - t0 >= 190, `the equip came ${equipped[0].at - t0} ms in`);
  // With no dig waited for, at once.
  const t1 = Date.now();
  await (bot as unknown as { equip(item: string, destination: string): Promise<void> }).equip("iron_pickaxe", "hand");
  assert.ok(equipped[1].at - t1 < 50);
});

test("17k: the item already in the hand (the next dig's pickaxe) is not held back", async () => {
  const { bot, client } = fakeBot(BASALT);
  installHandHold(bot);
  (bot as unknown as { heldItem: { type: number } }).heldItem = { type: 812 };
  const watch = watchCell(bot, { x: -2087, y: 48, z: 164 });
  const confirming = confirmDig(bot, watch, { x: -2087, y: 48, z: 164 }, BASALT, "basalt");
  const t0 = Date.now();
  await (bot as unknown as { equip(item: { type: number }, destination: string): Promise<void> }).equip({ type: 812 }, "hand");
  assert.ok(Date.now() - t0 < 50);
  client.emit("block_change", { location: { x: -2087, y: 48, z: 164 }, type: AIR });
  await confirming;
});

test("17k: equips held by a dig go one after the other when released (the place's block, then the next dig's pickaxe)", async () => {
  const client = new EventEmitter();
  const spans: Array<{ item: string; start: number; end: number }> = [];
  const bot = Object.assign(new EventEmitter(), {
    _client: client,
    blockAt: () => ({ stateId: AIR, boundingBox: "empty" }),
    _updateBlockState: () => undefined,
    async equip(item: string): Promise<void> {
      const start = Date.now();
      await new Promise((resolve) => setTimeout(resolve, 60));
      spans.push({ item, start, end: Date.now() });
    }
  }) as never;
  installHandHold(bot);
  const watch = watchCell(bot, { x: -2088, y: 47, z: 164 });
  const confirming = confirmDig(bot, watch, { x: -2088, y: 47, z: 164 }, BASALT, "basalt");
  const equip = (bot as unknown as { equip(item: string, destination: string): Promise<void> }).equip;
  const both = Promise.all([equip.call(bot, "netherrack", "hand"), equip.call(bot, "iron_pickaxe", "hand")]);
  setTimeout(() => client.emit("block_change", { location: { x: -2088, y: 47, z: 164 }, type: AIR }), 100);
  await Promise.all([confirming, both]);
  assert.deepEqual(spans.map((x) => x.item), ["netherrack", "iron_pickaxe"]);
  assert.ok(spans[1].start >= spans[0].end, "the second began after the first ended");
});

test("17k: a cell is put back within its window from the first dig not taken, then the client's air kept", () => {
  assert.equal(putBack(null, 1000), true);
  // Basalt by hand on the server's side: 6.25 s; the window covers it, and deepslate's 15 s.
  assert.equal(putBack(1000, 1000 + 6250), true);
  assert.equal(putBack(1000, 1000 + 15000), true);
  // A cell the client holds solid that the server has as air would be dug for good: not after the window.
  assert.equal(putBack(1000, 1000 + DIG_PUT_BACK_MS), false);
});

test("17k: the knob on", () => {
  assert.equal(digConfirmKnobs.on, true);
  assert.equal(DIG_CONFIRM_MS, 1500);
  assert.equal(DIG_PUT_BACK_MS, 16000);
});
