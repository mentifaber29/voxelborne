// Round 12y (z11w-s6, 90.7 min, "discovered the floor was lava"): walled in by flee_group's no-way walls on a magma block,
// held there 21 s at 0.4 a half second. The decision: the sneak held while the body stands on magma during the walls and
// their hold (magmaSneak.ts), let go off it and at the end; nested holds share one; a sneak someone else set is left alone.
import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { test } from "node:test";
import type { Bot } from "mineflayer";
import { Vec3 } from "vec3";
import { holdSneakOnMagma, onMagmaNow, sneakingOnMagma } from "./magmaSneak";

function fakeBot(floor: () => string): Bot & { tickNow(): void; controls: Record<string, boolean> } {
  const controls: Record<string, boolean> = {};
  const bot = Object.assign(new EventEmitter(), {
    entity: { position: new Vec3(0.5, 64, 0.5), onGround: true },
    controls,
    blockAt: (p: Vec3) => (p.y === 63 ? { name: floor(), boundingBox: "block", position: p } : { name: "air", boundingBox: "empty", position: p }),
    getControlState: (k: string) => !!controls[k],
    setControlState: (k: string, v: boolean) => {
      controls[k] = v;
    },
    tickNow() {
      (this as unknown as EventEmitter).emit("physicsTick");
    }
  });
  return bot as unknown as Bot & { tickNow(): void; controls: Record<string, boolean> };
}

test("12y onMagmaNow: on the ground on a magma block, not in the air, not on basalt", () => {
  let floor = "magma_block";
  const bot = fakeBot(() => floor);
  assert.equal(onMagmaNow(bot), true);
  floor = "basalt";
  assert.equal(onMagmaNow(bot), false);
  floor = "magma_block";
  (bot.entity as { onGround: boolean }).onGround = false;
  assert.equal(onMagmaNow(bot), false);
});

test("12y holdSneakOnMagma: the sneak on while on magma (said once), off on basalt, off at the release; nested holds share one", async () => {
  let floor = "magma_block";
  const bot = fakeBot(() => floor);
  const said: string[] = [];
  const release = holdSneakOnMagma(bot, (t) => said.push(t));
  assert.equal(bot.controls.sneak, true, "at once");
  assert.deepEqual(said, ["on a magma block: sneaking while it stands there (magma does not burn a sneaking player)"]);
  floor = "basalt";
  bot.tickNow();
  assert.equal(bot.controls.sneak, false, "off the magma: let go");
  floor = "magma_block";
  bot.tickNow();
  assert.equal(bot.controls.sneak, true);
  assert.equal(said.length, 1, "said once a hold");
  // Nested: the inner's end keeps the outer's hold.
  await sneakingOnMagma(bot, async () => {
    bot.tickNow();
    assert.equal(bot.controls.sneak, true);
  });
  bot.tickNow();
  assert.equal(bot.controls.sneak, true, "the outer still holds");
  release();
  assert.equal(bot.controls.sneak, false, "released: let go");
  bot.tickNow();
  assert.equal(bot.controls.sneak, false, "no listener left");
  assert.equal(bot.listenerCount("physicsTick"), 0);
});

test("12y holdSneakOnMagma: a sneak another holds (the off_magma reflex's) is not let go by the hold's end", () => {
  const bot = fakeBot(() => "magma_block");
  bot.setControlState("sneak", true);
  const release = holdSneakOnMagma(bot);
  release();
  assert.equal(bot.controls.sneak, true);
});
