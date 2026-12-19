// hole2 (docs/phases/hole2.md), the owner's word of 2026-12-15: in its night hole the body begins only what saves it. Toby,
// runs/2026-12-15_agent_Toby.jsonl from 2088 s: dug in for the night at (-481, 64, -195), clean_up 0.1 s later walked
// him out of the hole to four helper blocks 11 off; five holes in 160 s. The decision is quietInHole (shelterHole.ts): the
// chores between programs wait while the bot sits in the hole the idle routine named. The tick's line (reflexes.ts, beside
// the hold of a build in the background) is measured on a server: src/brain/nightHole2.itest.ts.
import assert from "node:assert/strict";
import { test } from "node:test";
import type { Bot } from "mineflayer";
import { quietInHole, shelterAt, shelterKnobs } from "./shelterHole";

const botAt = (x: number, y: number, z: number): Bot => ({ entity: { position: { x, y, z } } }) as unknown as Bot;

test("hole2: the chores wait while the bot sits in the hole the idle routine named, and no longer once it is out or the hole is un-named", () => {
  // Toby's first hole of the circle: the floor cell he stood in.
  const hole = { x: -481, y: 64, z: -195 };
  const bot = botAt(-480.5, 64, -194.5);
  assert.equal(quietInHole(bot), false, "no hole named: the chores as ever");
  shelterAt(bot, hole);
  assert.equal(quietInHole(bot), true, "in its hole");
  // The routine's own measure (inHole): within 1.5 of the floor cell's middle.
  const p = bot.entity.position;
  p.x = -480.3;
  p.y = 64.4;
  assert.equal(quietInHole(bot), true, "a little off the middle, on a jump");
  // A flight took it out (the routine sees that within its five seconds and un-names the hole): the chores at once.
  p.x = -478.5;
  p.y = 67;
  assert.equal(quietInHole(bot), false, "out at the surface beside it");
  p.x = -480.5;
  p.y = 64;
  // A task or an order came: the routine ends and un-names the hole, so an owner's word works at night as before.
  shelterAt(bot, null);
  assert.equal(quietInHole(bot), false, "the hole un-named");
});

test("hole2: the knob off is the line before; a bot not in the game yet has no hole to sit in", () => {
  const bot = botAt(10.5, 61, -3.5);
  shelterAt(bot, { x: 10, y: 61, z: -4 });
  const was = shelterKnobs.quiet;
  shelterKnobs.quiet = false;
  try {
    assert.equal(quietInHole(bot), false);
  } finally {
    shelterKnobs.quiet = was;
  }
  assert.equal(quietInHole(bot), true);
  const none = { entity: undefined } as unknown as Bot;
  shelterAt(none, { x: 10, y: 61, z: -4 });
  assert.equal(quietInHole(none), false);
});
