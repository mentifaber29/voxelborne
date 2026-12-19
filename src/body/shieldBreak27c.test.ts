// Round 27c (docs/phases/27c.md): the use of a shield that broke let go when no shield goes up in its place (shield.ts
// shieldBreakKnobs.release, releaseAtBreak). z27c at 241.71 min: the meal cut by a blaze's hit left the cooked porkchop in the
// main hand, the guard raised the last shield, it blocked a fireball and broke; the line sent no release (the porkchop read as a
// use of the main hand), the server kept using the empty off hand, and both later meals timed out.
import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { test } from "node:test";
import type { Bot } from "mineflayer";
import { OFF_HAND_BREAK_EVENT, releaseAtBreak, shieldBreakKnobs, watchShieldBreak } from "./shield";

/** z27c's hands at the break: the porkchop in the main hand, the last shield up in the off hand, `spare` more shields carried. */
function z27cBot(spare: number, held = "cooked_porkchop") {
  const slots: Array<{ name: string; count: number; slot: number; durabilityUsed?: number } | null> = new Array(46).fill(null);
  slots[45] = { name: "shield", count: 1, slot: 45, durabilityUsed: 335 };
  for (let i = 0; i < spare; i++) slots[10 + i] = { name: "shield", count: 1, slot: 10 + i };
  slots[38] = { name: held, count: 16, slot: 38 };
  const inventory = Object.assign(new EventEmitter(), { slots, items: () => slots.slice(9, 45).filter((s): s is NonNullable<typeof s> => s !== null) });
  const calls: string[] = [];
  const bot = {
    entity: { id: 7, position: { distanceTo: () => 99 } },
    entities: {},
    health: 11.6,
    heldItem: { name: held },
    usingHeldItem: true,
    registry: { foodsByName: { cooked_porkchop: {} } },
    _client: new EventEmitter(),
    inventory,
    async equip(item: { slot: number }, where: string) {
      calls.push(`equip ${item.slot} ${where}`);
      slots[45] = { name: "shield", count: 1, slot: 45 };
      slots[item.slot] = null;
    },
    activateItem(off: boolean) {
      calls.push(`activate ${off}`);
    },
    deactivateItem() {
      calls.push("deactivate");
      bot.usingHeldItem = false;
    }
  };
  return { bot, calls, inventory, slots };
}

/** The server's break: the off hand's break event, then the emptied slot. */
async function breakShield(f: ReturnType<typeof z27cBot>): Promise<void> {
  f.bot._client.emit("entity_status", { entityId: 7, entityStatus: OFF_HAND_BREAK_EVENT });
  const old = f.slots[45];
  f.slots[45] = null;
  f.inventory.emit("updateSlot", 45, old, null);
  await new Promise((r) => setTimeout(r, 10));
}

test("releaseAtBreak (pure): with the knob every break that puts no shield up lets the use go; the line only a raise read as the shield's (27c)", () => {
  assert.equal(releaseAtBreak(false, true), true, "z27c: the porkchop in the main hand, read as not raised: let go");
  assert.equal(releaseAtBreak(true, true), true);
  assert.equal(releaseAtBreak(false, false), false, "the line: no release");
  assert.equal(releaseAtBreak(true, false), true, "the line: raised and nothing usable held");
});

test("z27c's break: the last shield breaks while up with the porkchop in the main hand: the use let go (fix), kept (line) (27c)", async () => {
  const was = shieldBreakKnobs.release;
  try {
    for (const knob of [true, false]) {
      shieldBreakKnobs.release = knob;
      const f = z27cBot(0);
      const said: string[] = [];
      const stop = watchShieldBreak(f.bot as unknown as Bot, (text) => said.push(text));
      await breakShield(f);
      stop();
      assert.deepEqual(f.calls, knob ? ["deactivate"] : [], `knob ${knob}`);
      assert.match(said[0], /no other shield carried/);
    }
  } finally {
    shieldBreakKnobs.release = was;
  }
});

test("a next shield carried: put on and raised as before, no release (5r unchanged by 27c)", async () => {
  const f = z27cBot(1, "iron_sword");
  const said: string[] = [];
  const stop = watchShieldBreak(f.bot as unknown as Bot, (text) => said.push(text));
  await breakShield(f);
  stop();
  assert.deepEqual(f.calls, ["equip 10 off-hand", "activate true"]);
  assert.match(said[0], /the next one put on in \d+ ms and raised \(0 more carried\)/);
});

test("a next shield that cannot be put on: the use of the emptied off hand let go (fix), nothing (line) (27c)", async () => {
  const was = shieldBreakKnobs.release;
  try {
    for (const knob of [true, false]) {
      shieldBreakKnobs.release = knob;
      const f = z27cBot(1);
      f.bot.equip = async () => {
        throw new Error("the window was closed");
      };
      const said: string[] = [];
      const stop = watchShieldBreak(f.bot as unknown as Bot, (text) => said.push(text));
      await breakShield(f);
      stop();
      assert.deepEqual(f.calls, knob ? ["deactivate"] : [], `knob ${knob}`);
      assert.match(said[0], /could not be put on/);
    }
  } finally {
    shieldBreakKnobs.release = was;
  }
});
