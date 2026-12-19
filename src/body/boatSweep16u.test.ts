// Round 16u (boatSweep.ts, docs/phases/16u.md): z16b-s2 (the line ad423e5a, server 2, 225.4 min). The enderman watcher's trap
// fetched its boat by a warped forest with six calm zombified piglins about: the diamond sword's hit at full charge on the ground,
// vanilla's sweep from it hurt the piglin by the boat, its kind turned on the bot, dead 28 s later. Now a sword's hit on a boat
// with a mob to spare in the sweep's reach is made off the ground (5j's strike); else as before.
import assert from "node:assert/strict";
import type { Bot } from "mineflayer";
import type { Entity } from "prismarine-entity";
import { afterEach, test } from "node:test";
import { Vec3 } from "vec3";
import { OFF_GROUND_MS, boatSweepKnobs, boatSweepSpares, hitOffGround } from "./boatSweep";
import type { ActionContext } from "./context";

const knobsWere = { ...boatSweepKnobs };
afterEach(() => {
  Object.assign(boatSweepKnobs, knobsWere);
});

let nextId = 100;
const mob = (name: string, x: number, y: number, z: number, width = 0.6, height = 1.95): Entity => ({ id: nextId++, name, position: new Vec3(x, y, z), width, height }) as unknown as Entity;
/** The run's boat (boat_down at -38.82 s): a boat's box is 1.375 across and 0.5625 high. */
const runBoat = (): Entity => mob("spruce_boat", 1691.9, 63, -995.21, 1.375, 0.5625);

function fakeBot(at: Vec3, others: Entity[]): Bot {
  const self = { id: 1, name: "player", position: at, onGround: true, width: 0.6, height: 1.8 };
  const entities: Record<number, unknown> = { 1: self };
  for (const e of others) entities[e.id] = e;
  return { entity: self, entities } as unknown as Bot;
}

test("16u: z16b-s2's break: the piglin by the boat is in the sweep's reach of a sword's hit, and only of a sword's", () => {
  const boat = runBoat();
  // #50509 at the break: by the boat (1.6 across it in z), 2.6 from the bot where the run's stood at -28.17 s.
  const piglin = mob("zombified_piglin", 1692.0, 63, -993.6);
  const bot = fakeBot(new Vec3(1693.1, 63, -996.0), [boat, piglin]);
  assert.equal(boatSweepSpares(bot, boat, "diamond_sword")?.id, piglin.id, "the run's hit: the sweep's 1 on the piglin");
  assert.equal(boatSweepSpares(bot, boat, "iron_sword")?.id, piglin.id);
  assert.equal(boatSweepSpares(bot, boat, "iron_pickaxe"), null, "no sword, no sweep: as before");
  assert.equal(boatSweepSpares(bot, boat, "diamond_axe"), null, "an axe sweeps nothing");
  assert.equal(boatSweepSpares(bot, boat, null), null, "the fist");
  boatSweepKnobs.offGround = false;
  assert.equal(boatSweepSpares(bot, boat, "diamond_sword"), null, "the knob off: the line's hit from where it stands");
});

test("16u: what the sweep would not touch is hit as before", () => {
  const boat = runBoat();
  const bot = (others: Entity[], at = new Vec3(1693.1, 63, -996.0)): Bot => fakeBot(at, [boat, ...others]);
  // Where the observation had it 0.3 s after the break (2.8 off the boat's middle in z): out of the widened box.
  assert.equal(boatSweepSpares(bot([mob("zombified_piglin", 1692.0, 63, -992.4)]), boat, "diamond_sword"), null);
  // By the boat but 3 or more from the bot (vanilla: within 3 of the player only).
  assert.equal(boatSweepSpares(bot([mob("zombified_piglin", 1692.0, 63, -993.6)], new Vec3(1695.5, 63, -996.5)), boat, "diamond_sword"), null);
  // A mob that is not spared (a zombie: hurt, it is no group's call).
  assert.equal(boatSweepSpares(bot([mob("zombie", 1692.0, 63, -993.6)]), boat, "diamond_sword"), null);
  // Above the box's 0.25 (a piglin on a block 1 over the boat's top).
  assert.equal(boatSweepSpares(bot([mob("zombified_piglin", 1692.0, 64.9, -993.6)]), boat, "diamond_sword"), null);
  // The other spared kinds by the boat: an enderman (the trap's own), a piglin.
  assert.ok(boatSweepSpares(bot([mob("enderman", 1690.5, 63, -995.2, 0.6, 2.9)]), boat, "diamond_sword"));
  assert.ok(boatSweepSpares(bot([mob("piglin", 1692.0, 63, -993.6)]), boat, "diamond_sword"));
});

/** A bot whose jump takes (or not): the ground let go on the tick after the jump key, the hits counted with the ground then. */
function jumpingBot(jumps: boolean): { bot: Bot; hits: Array<{ onGround: boolean }>; jump: () => boolean } {
  const boat = runBoat();
  const piglin = mob("zombified_piglin", 1692.0, 63, -993.6);
  const bot = fakeBot(new Vec3(1693.1, 63, -996.0), [boat, piglin]) as unknown as Bot & { entity: { onGround: boolean } };
  const hits: Array<{ onGround: boolean }> = [];
  let jump = false;
  Object.assign(bot, {
    attack: () => hits.push({ onGround: bot.entity.onGround }),
    setControlState: (control: string, state: boolean) => {
      if (control !== "jump") return;
      jump = state;
      if (state && jumps) setTimeout(() => (bot.entity.onGround = false), 30);
    }
  });
  return { bot, hits, jump: () => jump };
}
const ctxOf = (bot: Bot): ActionContext => ({ bot, signal: new AbortController().signal }) as unknown as ActionContext;

test("16u: the hit off the ground is made from the jump, the jump let go; no jump to be had, no hit", async () => {
  const up = jumpingBot(true);
  const boat = Object.values(up.bot.entities).find((e) => e.name === "spruce_boat")!;
  assert.equal(await hitOffGround(ctxOf(up.bot), boat), true);
  assert.deepEqual(up.hits, [{ onGround: false }], "one hit, off the ground");
  assert.equal(up.jump(), false, "the jump let go");
  const ceiling = jumpingBot(false);
  const t = Date.now();
  assert.equal(await hitOffGround(ctxOf(ceiling.bot), Object.values(ceiling.bot.entities).find((e) => e.name === "spruce_boat")!), false);
  assert.ok(Date.now() - t >= OFF_GROUND_MS - 50, "waited for the jump");
  assert.deepEqual(ceiling.hits, [], "no hit on the ground beside the piglin");
  assert.equal(ceiling.jump(), false, "the jump let go");
});
