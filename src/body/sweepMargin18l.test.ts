// Round 18l (docs/phases/18l.md): the sword's sweep read with the client's lag on a mob's position (shield.ts sweepKnobs.margin).
// z18e-s6 (the line b04da667, 264.7 min, "slain by Zombified Piglin"): at its fortress's spawner (-1652, 63, 1870) mc.blazeCage's
// fend struck a blaze from the ground with a zombified piglin walking down off the spawner beside it, read at the box's edge
// (1.60 across from the blaze in the log, 1.6 or more to the client: out); at the server it was in, the sweep's 1 hurt it and its
// group turned on the bot. The numbers are the drill's (sweep18l.itest.ts, the line's second set, rep 1 at 16.77 s).
import assert from "node:assert/strict";
import { test } from "node:test";
import type { Bot } from "mineflayer";
import type { Entity } from "prismarine-entity";
import { Vec3 } from "vec3";
import { strike, sweepKnobs, sweepWouldHit } from "./shield";

const blaze = { id: 2, name: "blaze", width: 0.6, height: 1.8, position: new Vec3(-1654.1, 64, 1872.7) } as unknown as Entity;
const piglin = (x: number, y: number, z: number): Entity => ({ id: 3, name: "zombified_piglin", width: 0.6, height: 1.95, position: new Vec3(x, y, z) }) as unknown as Entity;
const botAt = (feet: Vec3, others: Entity[], onGround = true): Bot => {
  const controls: Record<string, boolean> = {};
  const attacked: Entity[] = [];
  return {
    entity: { position: feet, onGround },
    entities: Object.fromEntries([[2, blaze], ...others.map((e) => [e.id, e])]),
    setControlState: (k: string, v: boolean) => (controls[k] = v),
    attack: (t: Entity) => attacked.push(t),
    controls,
    attacked
  } as unknown as Bot;
};
const withMargin = <T>(m: number, f: () => T): T => {
  const was = sweepKnobs.margin;
  sweepKnobs.margin = m;
  try {
    return f();
  } finally {
    sweepKnobs.margin = was;
  }
};
const feet = new Vec3(-1652.4, 63, 1869.9);

test("18l: z18e-s6's piglin walking down off the spawner at the sweep's edge: out on the line's exact read, spared with the margin", () => {
  const atEdge = piglin(-1652.49, 63.8, 1871.5);
  assert.equal(withMargin(0, () => sweepWouldHit(botAt(feet, [atEdge]), blaze)), null, "the line: 1.61 across from the blaze, at the box's edge (1.6), out");
  assert.equal(withMargin(0.5, () => sweepWouldHit(botAt(feet, [atEdge]), blaze))?.name, "zombified_piglin", "the fix: within the margin of the box, spared");
  assert.equal(sweepKnobs.margin, 0.5, "the fix is the default");
  // A tick on at its 0.28 a tick toward the blaze it is in the box on either read: the server's view at the blow.
  const aTickOn = piglin(-1652.72, 63.8, 1871.68);
  assert.equal(withMargin(0, () => sweepWouldHit(botAt(feet, [aTickOn]), blaze))?.name, "zombified_piglin", "a tick on: in the box");
});

test("18l: the margin across, up and down and from the bot for the Nether's piglins; beyond it nothing, other mobs by the exact read", () => {
  const b = { ...blaze, position: new Vec3(2.4, 64, 0) } as unknown as Entity;
  const bot = (p: Entity): Bot => ({ entity: { position: new Vec3(0, 64, 0), onGround: true }, entities: { 2: b, 3: p } }) as unknown as Bot;
  const at = (x: number, y: number, z: number): Entity => piglin(x, y, z);
  // Across: the box's 1.6, the margin's 2.1.
  assert.equal(withMargin(0, () => sweepWouldHit(bot(at(2.4, 64, 1.8)), b)), null, "1.8 across, the line: out");
  assert.equal(withMargin(0.5, () => sweepWouldHit(bot(at(2.4, 64, 1.8)), b))?.name, "zombified_piglin", "1.8 across, the fix: spared");
  assert.equal(withMargin(0.5, () => sweepWouldHit(bot(at(2.4, 64, 2.2)), b)), null, "2.2 across: beyond the margin too");
  // From the bot: 3 and 3.5 (feet to feet).
  assert.equal(withMargin(0, () => sweepWouldHit(bot(at(3.2, 64, 0.5)), b)), null, "3.24 from the bot, the line: out");
  assert.equal(withMargin(0.5, () => sweepWouldHit(bot(at(3.2, 64, 0.5)), b))?.name, "zombified_piglin", "3.24 from the bot, the fix: spared");
  assert.equal(withMargin(0.5, () => sweepWouldHit(bot(at(3.6, 64, 0.5)), b)), null, "3.63 from the bot: beyond the margin too");
  // Up: the box's top 64 + 1.8 + 0.25, the margin's half a block over it.
  assert.equal(withMargin(0, () => sweepWouldHit(bot(at(2.4, 66.2, 1)), b)), null, "standing 2.2 up, the line: over the box");
  assert.equal(withMargin(0.5, () => sweepWouldHit(bot(at(2.4, 66.2, 1)), b))?.name, "zombified_piglin", "standing 2.2 up, the fix: spared");
  // A piglin (gold worn: neutral) as a zombified one; an enderman by the exact read only (LAG_READ: the Nether's piglins).
  assert.equal(withMargin(0.5, () => sweepWouldHit(bot({ ...at(2.4, 64, 1.8), name: "piglin" } as unknown as Entity), b))?.name, "piglin", "a piglin 1.8 across, the fix: spared");
  assert.equal(withMargin(0.5, () => sweepWouldHit(bot({ ...at(2.4, 64, 1.8), name: "enderman" } as unknown as Entity), b)), null, "an enderman 1.8 across: the exact read, out");
  assert.equal(withMargin(0.5, () => sweepWouldHit(bot({ ...at(2.4, 64, 1.2), name: "enderman" } as unknown as Entity), b))?.name, "enderman", "an enderman 1.2 across: in the box, spared as before");
  // A hostile mob is never spared.
  assert.equal(withMargin(0.5, () => sweepWouldHit(bot({ ...at(2.4, 64, 1.8), name: "zombie" } as unknown as Entity), b)), null, "a zombie: no matter");
});

test("18l: strike with the margin: on the ground beside the piglin at the edge it jumps and holds the blow; up, it strikes", () => {
  const atEdge = piglin(-1652.49, 63.8, 1871.5);
  const ground = botAt(feet, [atEdge]) as unknown as { controls: Record<string, boolean>; attacked: Entity[] } & Bot;
  assert.equal(strike(ground, blaze), false, "on the ground: no blow yet");
  assert.equal(ground.controls.jump, true, "the jump");
  assert.equal(ground.attacked.length, 0);
  (ground.entity as unknown as { onGround: boolean }).onGround = false;
  assert.equal(strike(ground, blaze), true, "up: the blow");
  assert.deepEqual(ground.attacked, [blaze]);
  assert.equal(ground.controls.jump, false, "the jump let go");
  const line = botAt(feet, [atEdge]) as unknown as { controls: Record<string, boolean>; attacked: Entity[] } & Bot;
  assert.equal(withMargin(0, () => strike(line, blaze)), true, "the line: the blow from the ground at once (the sweep that angered them)");
});
