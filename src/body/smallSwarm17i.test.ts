// Round 17i (docs/phases/17i.md): z17g-s8's death (the line f6d87da5, server 8, 187.0 min, the Nether, "slain by Magma Cube"):
// fight_cubes killed a big cube and its five medium splits and let their twelve small splits be (12o); a dozen small cubes
// struck the bot 17 times in 27 s, 20 to 0. The owner's word (2026-12-02): "kill small magma cubes from 3 on with
// the sword." The decisions: which small cube is about the bot (smallCubeAbout, SWARM_RADIUS), from how many on they are
// fought (swarmFought, smallSwarmKnobs), and the cube fight's let-be with a swarm about (fightLetsBe).
import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { afterEach, test } from "node:test";
import type { Bot } from "mineflayer";
import type { Entity } from "prismarine-entity";
import { Vec3 } from "vec3";
import { touchRadius } from "./cubeFight";
import { fightLetsBe, smallCubeAbout, smallSwarmKnobs, SWARM_RADIUS, swarmFought } from "./smallCubes";
import { trackAttackers } from "./threats";

const small = { name: "magma_cube" };
const medium = { name: "magma_cube", metadata: Object.assign([], { 16: 2 }) as unknown[] };
const slime = { name: "slime" };
const FEET = { x: 2202.7, y: 69, z: 1433.3 };

afterEach(() => {
  smallSwarmKnobs.on = true;
  smallSwarmKnobs.from = 3;
});

test("17i SWARM_RADIUS: a small cube's touch and the reflex's 2 past it (5x CUBE_FIGHT_FROM), about 3.4", () => {
  assert.ok(Math.abs(SWARM_RADIUS - (touchRadius(1) + 2)) < 1e-9);
  assert.ok(SWARM_RADIUS > 3.3 && SWARM_RADIUS < 3.5, String(SWARM_RADIUS));
});

test("17i smallCubeAbout: a small magma cube within SWARM_RADIUS of the feet (3D); not further, not a medium one or a slime", () => {
  const at = (dx: number, dy: number, dz: number) => ({ x: FEET.x + dx, y: FEET.y + dy, z: FEET.z + dz });
  // z17g-s8's blows came from 1.0 to 2.4 off.
  for (const [dx, dy, dz] of [[1, 0, 0], [0.3, 1.1, -2.2], [2.4, 0, 0], [0, 0, -3.3], [2, 2, 1.5]]) assert.equal(smallCubeAbout(FEET, { ...small, position: at(dx, dy, dz) }), true, `${dx},${dy},${dz}`);
  for (const [dx, dy, dz] of [[3.5, 0, 0], [0, 3.5, 0], [2.5, 2.5, 0], [-6, 0, 2]]) assert.equal(smallCubeAbout(FEET, { ...small, position: at(dx, dy, dz) }), false, `${dx},${dy},${dz}`);
  assert.equal(smallCubeAbout(FEET, { ...medium, position: at(1, 0, 0) }), false, "a medium one is fight_cubes' as ever");
  assert.equal(smallCubeAbout(FEET, { ...slime, position: at(1, 0, 0) }), false, "the owner's word is about magma cubes");
  assert.equal(smallCubeAbout(FEET, small), false, "no position: not about");
  assert.equal(smallCubeAbout(FEET, undefined), false);
});

test("17i swarmFought: from three small cubes about on they are fought (the owner's 'ab 3'); fewer as 12o; the knob off: never", () => {
  assert.equal(swarmFought(0), false);
  assert.equal(swarmFought(1), false);
  assert.equal(swarmFought(2), false, "two: 12o's let be, the swat");
  assert.equal(swarmFought(3), true);
  assert.equal(swarmFought(12), true, "z17g-s8's dozen");
  smallSwarmKnobs.on = false;
  assert.equal(swarmFought(12), false, "the line: 12o");
});

/** A bot at FEET whose fight sees `cubes` (fightLetsBe's `seen`), its attackers tracked (12o's swat window). */
function rig(cubes: Entity[]): { bot: Bot; seen: (bot: Bot) => Entity[] } {
  const me = { id: 1, name: "EvalBot", position: new Vec3(FEET.x, FEET.y, FEET.z) } as unknown as Entity;
  const bot = Object.assign(new EventEmitter(), { entity: me, entities: Object.fromEntries(cubes.map((c) => [c.id, c])) as Record<number, Entity> }) as unknown as Bot;
  trackAttackers(bot);
  return { bot, seen: () => cubes };
}
const cube = (id: number, kind: object, dx: number, dz: number, dy = 0): Entity => ({ id, ...kind, position: new Vec3(FEET.x + dx, FEET.y + dy, FEET.z + dz) }) as unknown as Entity;

test("17i fightLetsBe: three or more small cubes about the bot: none let be (the sword kills them); two about: 12o's let be", () => {
  const three = [cube(11, small, 1.2, 0), cube(12, small, -2, 1), cube(13, small, 0.5, -2.8)];
  const a = rig(three);
  const swarm = fightLetsBe(a.bot, false, a.seen)!;
  for (const c of three) assert.equal(swarm(c), false, `small #${c.id}: fought`);
  const far = cube(14, small, 6, 0);
  assert.equal(swarm(far), true, "a small one 6 off: not waited for (12o's let be)");
  assert.equal(swarm(cube(15, medium, 2, 0)), false, "a medium one: fought as ever");

  const two = [cube(21, small, 1.2, 0), cube(22, small, -2, 1), cube(23, small, 5, 0)];
  const b = rig(two);
  const pair = fightLetsBe(b.bot, false, b.seen)!;
  for (const c of two) assert.equal(pair(c), true, `small #${c.id}: two about (the third 5 off), let be as 12o`);
  b.bot.emit("entityHurt", b.bot.entity, two[0]);
  assert.equal(pair(two[0]), false, "12o kept: the one that just struck is struck");
});

test("17i fightLetsBe: a fight that met a swarm kills the small ones about the bot to the last one (its kills bring it under three: those about still fought, a far one not); a new fight reads it again; the knob off and the cubes wanted as before", () => {
  const cubes = [cube(31, small, 1, 0), cube(32, small, -1.5, 1), cube(33, small, 0, -2), cube(34, small, 5, 3)];
  const r = rig(cubes);
  const letBe = fightLetsBe(r.bot, false, r.seen)!;
  assert.equal(letBe(cubes[0]), false);
  // Two killed (gone from what the fight sees); read again after the read's 40 ms.
  cubes.splice(1, 2);
  const until = Date.now() + 60;
  while (Date.now() < until) {
    // wait out the swarm read's 40 ms
  }
  assert.equal(letBe(cubes[0]), false, "one left about: this fight met the swarm, still fought");
  assert.equal(letBe(cubes[1]), true, "the one 5.8 off: not waited for");
  const next = fightLetsBe(r.bot, false, r.seen)!;
  assert.equal(next(cubes[0]), true, "the next fight with one about: let be (12o)");
  assert.equal(next(cubes[1]), true);

  smallSwarmKnobs.on = false;
  const full = [cube(41, small, 1, 0), cube(42, small, -1.5, 1), cube(43, small, 0, -2), cube(44, small, 2, 2)];
  const off = rig(full);
  const line = fightLetsBe(off.bot, false, off.seen)!;
  for (const c of full) assert.equal(line(c), true, "the line: every small one let be");
  smallSwarmKnobs.on = true;
  assert.equal(fightLetsBe(off.bot, true, off.seen), null, "the cubes wanted: every one fought (no let-be)");
});
