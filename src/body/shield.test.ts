// The shield's decisions (phase 5j): mc.attack on a blaze goes through the shield melee only with a
// shield carried and the blaze in sword reach; a blaze's charge read from its flags byte.
import assert from "node:assert/strict";
import { test } from "node:test";
import type { Bot } from "mineflayer";
import type { Entity } from "prismarine-entity";
import { Vec3 } from "vec3";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { charging, drawingAt, incomingProjectile, shieldFightFor, shieldKind, strike, sweepKnobs, sweepWouldHit } from "./shield";

function fakeBot(items: string[], offHand?: string): Bot {
  const slots: Array<{ name: string } | null> = new Array(46).fill(null);
  items.forEach((name, i) => (slots[9 + i] = { name }));
  if (offHand) slots[45] = { name: offHand };
  return {
    entity: { position: new Vec3(0, 64, 0) },
    inventory: { slots, items: () => slots.slice(9, 45).filter((s): s is { name: string } => s !== null) }
  } as unknown as Bot;
}
const mob = (name: string, distance: number, flags?: number): Entity => ({ name, position: new Vec3(distance, 64, 0), metadata: flags === undefined ? [] : Object.assign([], { 16: flags }) }) as unknown as Entity;

test("mc.attack goes the shield's way for a melee or projectile mob in reach with a shield carried; without a shield, out of reach, or a plain or axe mob the old way", () => {
  const reach = (bot: Bot, e: Entity): boolean => e.position.distanceTo(bot.entity.position) <= 3;
  assert.equal(shieldFightFor(fakeBot(["iron_sword", "shield"]), mob("blaze", 4), () => false), false, "a blaze 4 off, hovering out of the sword's reach: the old way");
  assert.equal(shieldFightFor(fakeBot(["iron_sword", "shield"]), mob("wither_skeleton", 4), () => false), true, "a melee mob 4 off: it comes to the sword");
  assert.equal(shieldFightFor(fakeBot(["iron_sword", "shield"]), mob("blaze", 3), reach), true, "a shield in the bag");
  assert.equal(shieldFightFor(fakeBot(["iron_sword"], "shield"), mob("blaze", 3), reach), true, "a shield in the off hand");
  assert.equal(shieldFightFor(fakeBot(["iron_sword"]), mob("blaze", 3)), false, "no shield: the old way");
  assert.equal(shieldFightFor(fakeBot(["iron_sword", "shield"]), mob("blaze", 8)), false, "out of sword reach: the old way (it shoots)");
  assert.equal(shieldFightFor(fakeBot(["iron_sword", "shield"]), mob("wither_skeleton", 2)), true, "a melee mob");
  // 7s: the zombie kind by the shield rule (z1w-s1, z1o-open-s7: every zombie's blow on a lowered shield); other plain mobs as before.
  assert.equal(shieldFightFor(fakeBot(["iron_sword", "shield"]), mob("zombie", 2)), true, "a zombie: the shield rule (7s)");
  assert.equal(shieldFightFor(fakeBot(["stone_sword", "shield"]), mob("husk", 4)), true, "a husk 4 off: it comes to the sword (7s)");
  assert.equal(shieldFightFor(fakeBot(["stone_sword"]), mob("zombie", 2)), false, "a zombie, no shield: the old way");
  assert.equal(shieldFightFor(fakeBot(["iron_sword", "shield"]), mob("drowned", 2)), false, "a drowned: run from, not by the shield rule");
  assert.equal(shieldFightFor(fakeBot(["iron_sword", "shield"]), mob("spider", 2)), false, "a spider: a plain mob, a few hits");
  assert.equal(shieldFightFor(fakeBot(["iron_sword", "shield"]), mob("piglin_brute", 2)), false, "an axe: the shield not relied on");
});

test("the shield's kinds, the user's rule: melee, projectile, plain, axe", () => {
  for (const name of ["wither_skeleton", "hoglin", "zoglin", "enderman", "zombified_piglin"]) assert.equal(shieldKind({ name }), "melee", name);
  for (const name of ["blaze", "skeleton", "stray", "bogged", "pillager", "ghast"]) assert.equal(shieldKind({ name }), "projectile", name);
  for (const name of ["zombie", "husk", "drowned", "spider", "magma_cube", "slime"]) assert.equal(shieldKind({ name }), "plain", name);
  for (const name of ["piglin_brute", "vindicator"]) assert.equal(shieldKind({ name }), "axe", name);
  assert.equal(shieldKind({ name: "piglin", heldItem: { name: "crossbow" } }), "projectile", "a piglin with a crossbow");
  assert.equal(shieldKind({ name: "piglin", heldItem: { name: "golden_sword" } }), "melee", "a piglin with a sword");
});

test("a projectile coming at the bot is the trigger: one flying at it, not one flying past, away, or lying still", () => {
  const withEntities = (entities: unknown[]): Bot => ({ ...fakeBot([]), entities: Object.fromEntries(entities.map((e, i) => [i, e])) }) as unknown as Bot;
  const arrow = (x: number, z: number, vx: number, vz: number) => ({ id: 1, name: "arrow", position: new Vec3(x, 65, z), velocity: new Vec3(vx, 0, vz) });
  assert.ok(incomingProjectile(withEntities([arrow(6, 0, -1, 0)])), "at it from 6");
  assert.equal(incomingProjectile(withEntities([arrow(6, 4, -1, 0)])), null, "passing 4 to the side");
  assert.equal(incomingProjectile(withEntities([arrow(6, 0, 1, 0)])), null, "flying away");
  assert.equal(incomingProjectile(withEntities([arrow(6, 0, 0, 0)])), null, "lying still");
  assert.equal(incomingProjectile(withEntities([arrow(20, 0, -1, 0)])), null, "too far yet");
});

test("a blaze's small fireball comes with no velocity: its course from its position updates, kept between them for up to 1 s", (t) => {
  t.mock.timers.enable({ apis: ["Date"] });
  const fireball = { id: 7, name: "small_fireball", position: new Vec3(0.5, 65.4, 9.5), velocity: new Vec3(0, 0, 0) };
  const bot = { ...fakeBot([]), entities: { 7: fireball } } as unknown as Bot;
  assert.equal(incomingProjectile(bot), null, "just spawned: no course yet");
  t.mock.timers.tick(150);
  fireball.position = new Vec3(0.55, 65.4, 9.0);
  assert.equal(incomingProjectile(bot)?.id, 7, "the first update: coming at the bot");
  t.mock.timers.tick(50);
  assert.equal(incomingProjectile(bot)?.id, 7, "the next tick, no update: still coming");
  t.mock.timers.tick(1200);
  assert.equal(incomingProjectile(bot), null, "no update for over 1 s: no longer counted");
  const past = { id: 8, name: "small_fireball", position: new Vec3(4, 65.4, 9.5), velocity: new Vec3(0, 0, 0) };
  const bot2 = { ...fakeBot([]), entities: { 8: past } } as unknown as Bot;
  incomingProjectile(bot2);
  t.mock.timers.tick(150);
  past.position = new Vec3(4, 65.4, 9.0);
  assert.equal(incomingProjectile(bot2), null, "a course 4 blocks to the side: not");
});

test("a skeleton drawing its bow (the hand-active bit of metadata 8) within 16 and in sight is a shot coming; not idle, not too far, not behind a wall", () => {
  const bot = (entities: unknown[]): Bot => ({ ...fakeBot([]), entities: Object.fromEntries(entities.map((e, i) => [i + 2, e])) }) as unknown as Bot;
  const open = (): boolean => true;
  const walled = (): boolean => false;
  const skeleton = (x: number, flags: number | undefined) => ({ id: 2, name: "skeleton", height: 1.99, position: new Vec3(x, 64, 0), metadata: flags === undefined ? [] : Object.assign([], { 8: flags }) });
  assert.equal(drawingAt(bot([skeleton(8, 1)]), open)?.name, "skeleton", "drawing at 8");
  assert.equal(drawingAt(bot([skeleton(8, 0)]), open), null, "not drawing");
  assert.equal(drawingAt(bot([skeleton(8, undefined)]), open), null, "no flags yet");
  assert.equal(drawingAt(bot([skeleton(20, 1)]), open), null, "drawing at 20: too far");
  assert.equal(drawingAt(bot([skeleton(8, 1)]), walled), null, "behind a wall");
  assert.equal(drawingAt(bot([{ ...skeleton(8, 1), name: "piglin", heldItem: { name: "golden_sword" } }]), open), null, "a piglin with a sword uses no bow");
  assert.equal(drawingAt(bot([{ ...skeleton(8, 1), name: "piglin", heldItem: { name: "crossbow" } }]), open)?.name, "piglin", "a piglin charging its crossbow");
});

test("a blaze charges while bit 1 of its flags byte (metadata 16) is set", () => {
  assert.equal(charging(mob("blaze", 5, 1)), true);
  assert.equal(charging(mob("blaze", 5, 0)), false);
  assert.equal(charging(mob("blaze", 5)), false, "no metadata yet");
});

test("the sword's sweep: a mob to spare whose box meets the target's widened by 1, within 3 of the bot, is in its reach; a hostile one, a far one or one beyond 3 is not", () => {
  const blaze = { id: 2, name: "blaze", width: 0.6, height: 1.8, position: new Vec3(2, 64, 0) } as unknown as Entity;
  const near = (name: string, x: number, z: number) => ({ id: 3, name, width: 0.6, height: 1.95, position: new Vec3(x, 64, z) });
  const bot = (others: unknown[]): Bot => ({ ...fakeBot([]), entities: Object.fromEntries([[2, blaze], ...others.map((e, i) => [i + 3, e])]) }) as unknown as Bot;
  assert.equal(sweepWouldHit(bot([near("zombified_piglin", 2, 1.2)]), blaze)?.name, "zombified_piglin", "1.2 beside it");
  assert.equal(sweepWouldHit(bot([near("zombified_piglin", 2, 2.5)]), blaze), null, "2.5 beside it: out of the sweep");
  assert.equal(sweepWouldHit(bot([near("zombie", 2, 1.2)]), blaze), null, "a hostile one: no matter");
  assert.equal(sweepWouldHit(bot([near("piglin", 3.5, 0.8)]), blaze), null, "3.6 from the bot");
  assert.equal(sweepWouldHit(bot([]), blaze), null, "nothing beside it");
});

test("8o: a silverfish beside the target is spared the sweep (hurt, it calls its kind out of the stone), by the knob", () => {
  const target = { id: 2, name: "silverfish", width: 0.4, height: 0.3, position: new Vec3(1, 64, 0) } as unknown as Entity;
  const other = { id: 3, name: "silverfish", width: 0.4, height: 0.3, position: new Vec3(1, 64, 0.9) };
  const bot = (others: unknown[]): Bot => ({ ...fakeBot([]), entities: Object.fromEntries([[2, target], ...others.map((e, i) => [i + 3, e])]) }) as unknown as Bot;
  assert.equal(sweepKnobs.silverfish, true);
  assert.equal(sweepWouldHit(bot([other]), target)?.name, "silverfish", "0.9 beside it");
  assert.equal(sweepWouldHit(bot([{ ...other, position: new Vec3(1, 64, 1.5) }]), target), null, "1.5 beside it: beyond the box widened by 1");
  assert.equal(sweepWouldHit(bot([{ ...other, name: "endermite" }]), target), null, "an endermite: no matter");
  sweepKnobs.silverfish = false;
  try {
    assert.equal(sweepWouldHit(bot([other]), target), null, "the knob off: as before");
  } finally {
    sweepKnobs.silverfish = true;
  }
});

test("strike: near a mob to spare, on the ground it jumps and holds the hit; off the ground (a jump, swimming, a ladder) it hits; with none to spare it hits at once", () => {
  const blaze = { id: 2, name: "blaze", width: 0.6, height: 1.8, position: new Vec3(2, 64, 0) } as unknown as Entity;
  const piglin = { id: 3, name: "zombified_piglin", width: 0.6, height: 1.95, position: new Vec3(2, 64, 1.2) };
  const make = (onGround: boolean, others: unknown[]) => {
    const calls: string[] = [];
    const bot = {
      ...fakeBot([]),
      entity: { position: new Vec3(0, 64, 0), onGround, velocity: new Vec3(0, 0.2, 0) },
      entities: Object.fromEntries([[2, blaze], ...others.map((e, i) => [i + 3, e])]),
      attack: () => calls.push("attack"),
      setControlState: (c: string, v: boolean) => calls.push(`${c} ${v}`)
    } as unknown as Bot;
    return { bot, calls };
  };
  const ground = make(true, [piglin]);
  assert.equal(strike(ground.bot, blaze), false, "on the ground beside a piglin: no hit yet");
  assert.deepEqual(ground.calls, ["jump true"]);
  (ground.bot.entity as { onGround: boolean }).onGround = false;
  assert.equal(strike(ground.bot, blaze), true, "up: the hit");
  assert.deepEqual(ground.calls, ["jump true", "jump false", "attack"]);
  const swimming = make(false, [piglin]);
  assert.equal(strike(swimming.bot, blaze), true, "off the ground already (swimming, a ladder): at once");
  assert.deepEqual(swimming.calls, ["attack"]);
  const plain = make(true, []);
  assert.equal(strike(plain.bot, blaze), true, "none to spare: at once, on the ground");
  assert.deepEqual(plain.calls, ["attack"]);
});

test("mc.attack's own fight loop hits through strike (combat.ts): every sword hit near a mob to spare is made off the ground", () => {
  const source = readFileSync(join(__dirname, "combat.ts"), "utf8");
  assert.match(source, /struck = dragon \? \(bot\.attack\(swingTarget\), true\) : strike\(bot, swingTarget\)/);
  // The only other hit there is the dragon's (its head, from a tower top: no jumps there).
  assert.equal(source.match(/bot\.attack\(/g)?.length, 1);
});
