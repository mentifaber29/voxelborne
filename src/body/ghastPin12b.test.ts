// Round 12b (docs/phases/12b.md): z11e-s1's death in a ghast's fire. The count of "no way out" (ghastPin.ts pinnedWhy), the
// meal while burning (burningMealWhy, chooseFood's saturation), the fire at the feet, and the place (the fixture 12b-z11e-fire,
// read from server 1's region file at the death): the ghast's sight there and the ground out of it; the step aside across the
// ball's line there, not along it (ghastDodge.ts onItsWay).
import assert from "node:assert/strict";
import { test } from "node:test";
import type { Bot } from "mineflayer";
import { Vec3 } from "vec3";
import { DAMAGE_TYPES } from "../eval/hits";
import type { GhastShot } from "./blastFloor";
import { nearestOnLine, stepAsideCells } from "./fireball";
import { chooseFood } from "./food";
import { GHAST_EYE, outOfSightCell, seenInCell } from "./ghastAway";
import { ON_ITS_WAY, asideCells, onItsWay } from "./ghastDodge";
import { BURN_MEAL_HEALTH, FIREBALL_TYPE_ID, FIRE_HURT_MS, IN_FIRE_TYPE_ID, LAVA_TYPE_ID, MOB_EXPLOSION_TYPE_ID, ON_FIRE_TYPE_ID, PINNED_MS, burningMealWhy, fireAtFeet, pinnedWhy, type GhastBurst } from "./ghastPin";
import { readSite, siteLookup } from "./testing/siteFixture";

// eslint-disable-next-line @typescript-eslint/no-require-imports
const mcData = require("minecraft-data")("1.21.11");

test("12b: the damage type ids ghastPin.ts reads are the server's (src/eval/hits.ts DAMAGE_TYPES)", () => {
  assert.equal(DAMAGE_TYPES[FIREBALL_TYPE_ID], "fireball");
  assert.equal(DAMAGE_TYPES[IN_FIRE_TYPE_ID], "in_fire");
  assert.equal(DAMAGE_TYPES[LAVA_TYPE_ID], "lava");
  assert.equal(DAMAGE_TYPES[ON_FIRE_TYPE_ID], "on_fire");
  // A mob's blast (the trace's "player_explosion" with the ghast its cause, z11e-s1 at -77.2 s).
  assert.equal(DAMAGE_TYPES[MOB_EXPLOSION_TYPE_ID], "player_explosion");
});

/** z11e-s1's last 30 s, in seconds before the death (the trace's hurts by the ghast, its dodges: step_aside, ghast_away). */
const T0 = 100000;
const at = (s: number): number => T0 + s * 1000;
const RUN_BURSTS: GhastBurst[] = [-23.6, -20.2, -9.2, -5.9].map((s) => ({ t: at(s), how: "hit" as const }));
const RUN_DODGES = [-27.78, -18.83].map(at);

test("12b: no way out by count: two bursts at the bot and two dodges from the ghast within 20 s", () => {
  assert.equal(PINNED_MS, 20000);
  // The run as it was: at the shot of -18.8 (ghast_away) two bursts but one dodge; at the shot of -4.5 four bursts in 20 s but
  // one dodge (ghast_away at -18.8; the step aside at -27.8 is 23 s back).
  assert.equal(pinnedWhy(RUN_BURSTS, RUN_DODGES, at(-18.9)), null);
  assert.equal(pinnedWhy(RUN_BURSTS, RUN_DODGES, at(-4.6)), null);
  // With the wait's walk out of sight at -8.6 (12b: the model's mc.wait in the ghast's sight) a second dodge: the shot that hit
  // at -5.9 (seen about 1.5 s before) is hit back.
  const why = pinnedWhy(RUN_BURSTS, [...RUN_DODGES, at(-8.6)], at(-7.4));
  assert.ok(why, "pinned");
  assert.match(why as string, /^no way out by count: 3 of the ghast's bursts \(3 hitting it\) and 2 dodges from it in the last 20 s/);
  // One burst, or the dodges older than 20 s: not.
  assert.equal(pinnedWhy([{ t: at(-9.2), how: "hit" }], [at(-18.8), at(-8.6)], at(-7.4)), null);
  assert.equal(pinnedWhy(RUN_BURSTS, [at(-40), at(-30)], at(-7.4)), null);
  // A fire at the feet counts as a burst at the bot.
  assert.match(pinnedWhy([{ t: at(-12), how: "fire" }, { t: at(-6), how: "hit" }], [at(-15), at(-9)], at(-5)) as string, /2 of the ghast's bursts \(1 hitting it, 1 setting fire at its feet\)/);
});

test("12b: a fire at the feet: in or beside the body's cells (half a block round), the feet's level, one under and one over", () => {
  const p = { x: -820.29, y: 39, z: -294.06 };
  assert.equal(fireAtFeet(p, { x: -821, y: 39, z: -294 }), true);
  assert.equal(fireAtFeet(p, { x: -820, y: 40, z: -295 }), true);
  assert.equal(fireAtFeet(p, { x: -820, y: 38, z: -294 }), true, "a level down beside");
  assert.equal(fireAtFeet(p, { x: -823, y: 39, z: -294 }), false, "two cells off");
  assert.equal(fireAtFeet(p, { x: -820, y: 39, z: -296 }), false, "two cells off along z");
  assert.equal(fireAtFeet(p, { x: -820, y: 41, z: -294 }), false, "over the head's level");
});

test("12b: the meal while burning with the health falling at 14 or under is the one that heals; elsewhere the gap's (8z)", () => {
  assert.equal(BURN_MEAL_HEALTH, 14);
  // z11e-s1's meal at -11.9 s: food 19, health 9.5, the last on_fire hurt 0.6 s before (the flag about to drop).
  assert.ok(burningMealWhy(false, 600, 9.5, 1));
  assert.ok(burningMealWhy(true, Infinity, 12, 1));
  assert.equal(burningMealWhy(true, 0, 15, 1), null, "over 14: the gap's");
  assert.equal(burningMealWhy(false, FIRE_HURT_MS + 500, 9.5, 1), null, "not burning lately");
  assert.equal(burningMealWhy(true, 0, 9.5, 0), null, "the health not falling");
  // The run's food at the death: the gap's choice at 19 is the melon slice, the healing one the cooked porkchop (12.8).
  const food = [["melon_slice", 64], ["cooked_mutton", 11], ["cooked_chicken", 5], ["cooked_porkchop", 4], ["rotten_flesh", 2], ["porkchop", 1]] as const;
  const bot = { food: 19, inventory: { slots: [...new Array(9).fill(null), ...food.map(([name, count]) => ({ name, count }))] }, registry: mcData } as unknown as Bot;
  assert.equal(chooseFood(bot), "melon_slice");
  assert.equal(chooseFood(bot, false, "saturation"), "cooked_porkchop");
  const muttonOnly = { food: 19, inventory: { slots: [...new Array(9).fill(null), { name: "melon_slice", count: 64 }, { name: "cooked_mutton", count: 11 }] }, registry: mcData } as unknown as Bot;
  assert.equal(chooseFood(muttonOnly, false, "saturation"), "cooked_mutton");
  // (minecraft-data's saturationRatio is twice the vanilla saturation: melon 2.4 for 1.2, mutton 19.2 for 9.6, a porkchop 25.6
  // for 12.8; the order chooseFood sorts by is vanilla's.)
  assert.equal(mcData.foodsByName.melon_slice.saturationRatio / 2, 1.2);
  assert.ok(Math.abs(mcData.foodsByName.cooked_mutton.saturationRatio / 2 - 9.6) < 1e-3);
});

test("12b: z11e-s1's place: the ghast's eyes see the stands of the last 25 s; ground out of its sight within 12 by the walk", () => {
  const site = readSite("12b-z11e-fire");
  assert.equal(site.dim, "the_nether");
  const raw = siteLookup(site);
  const air = raw(new Vec3(-820, 45, -320));
  assert.equal(air?.name, "air");
  // The place as the drill lays it: the fires out.
  const lookup = (p: Vec3): ReturnType<typeof raw> => {
    const b = raw(p);
    return b && /fire/.test(b.name) ? air : b;
  };
  // The run's fires about the stands (the bursts of its last 25 s: 14 of them in x -826 to -819, z -299 to -292).
  let fires = 0;
  for (let x = -826; x <= -819; x++) for (let z = -299; z <= -292; z++) for (let y = 36; y <= 41; y++) if (/fire/.test(raw(new Vec3(x, y, z))?.name ?? "")) fires += 1;
  assert.equal(fires, 14);
  // The drill's ghast (its hold, 4 over the stands, 42 to 45 off) and the run's at its last two hits.
  const ghasts = [{ x: -798, y: 44, z: -330 }, { x: -793.6, y: 43.1, z: -319.8 }, { x: -799.5, y: 54.4, z: -330.9 }];
  const stands = [{ x: -824.5, y: 38, z: -296.5 }, { x: -819.5, y: 38, z: -294.6 }, { x: -820.3, y: 39, z: -294.1 }];
  for (const g of ghasts) {
    const eyes = { x: g.x, y: g.y + GHAST_EYE, z: g.z };
    for (const s of stands) assert.ok(seenInCell(lookup as never, eyes, new Vec3(Math.floor(s.x), Math.floor(s.y), Math.floor(s.z)), s.y), `the ghast at ${JSON.stringify(g)} sees ${JSON.stringify(s)}`);
  }
  // From out_of_fire's end at -8.75 (where the model's mc.wait stood): ground out of the drill ghast's sight, by the walk.
  const away = outOfSightCell(lookup as never, { x: -820.29, y: 39, z: -294.06 }, { x: -798, y: 44 + GHAST_EYE, z: -330 }, { health: 9 });
  assert.ok(away, "ground out of its sight");
  assert.ok((away as { cost: number }).cost <= 12, `within 12 by the walk: ${(away as { cost: number }).cost}`);
});

type Look = (p: Vec3) => { name: string; boundingBox: string } | null;
const botAt = (lookup: Look, at: Vec3): Bot => ({ entity: { id: 1, position: at, onGround: true, velocity: new Vec3(0, 0, 0) }, entities: {}, health: 20, registry: mcData, blockAt: (p: Vec3) => lookup(p) }) as unknown as Bot;
/** A ghast's fireball at the bot's middle as vanilla fires it (4 out along the ghast's look, 0.5 over its middle), 20 on its way. */
function shotFrom(ghastFeet: Vec3, at: Vec3): GhastShot {
  const middle = at.offset(0, 0.9, 0);
  const ghast = ghastFeet.offset(0, 2, 0);
  const look = new Vec3(middle.x - ghast.x, 0, middle.z - ghast.z).normalize();
  const mouth = ghast.offset(look.x * 4, 0.5, look.z * 4);
  const dir = middle.minus(mouth).normalize();
  return { key: "f1", ghast: null, fireball: { id: 2 }, from: mouth.plus(dir.scaled(20)), dir, eta: 1.8, why: "" } as unknown as GhastShot;
}

test("12b: the step aside goes across the ball's line, not along it towards the ghast (z11e-s1's pocket mouth after the model's goTo)", () => {
  const raw = siteLookup(readSite("12b-z11e-fire"));
  const air = raw(new Vec3(-820, 45, -320));
  // The place as the drill lays it (the fires out).
  const lookup: Look = (p) => {
    const b = raw(p.floored());
    return b && /fire/.test(b.name) ? air : b;
  };
  // The stand the model's mc.goTo({x:-818,z:-295},{range:2}) left the bot on in the field; the drill's ghast at its hold.
  const stand = new Vec3(-818.4, 37, -295.6);
  const bot = botAt(lookup, stand);
  const shot = shotFrom(new Vec3(-798, 44, -330), stand);
  const burst = nearestOnLine(shot.from, shot.dir, stand.offset(0, 0.9, 0)).point;
  const fromBurst = (c: Vec3): number => Math.hypot(c.x + 0.5 - burst.x, c.z + 0.5 - burst.z);
  const offLine = (c: Vec3): number => nearestOnLine(shot.from, shot.dir, c.offset(0.5, 0.9, 0.5)).distance;
  // The line's step there: (-818, 37, -299) (the field's (-817.5, 37, -298.5), a direct hit in 4 of 4), "3 across" from the
  // burst's point but 2.95 along the line towards the ghast: the ball's line 1 off the body.
  const along = new Vec3(-818, 37, -299);
  assert.ok(stepAsideCells(bot, burst, 3, new Vec3(shot.dir.x, 0, shot.dir.z).normalize(), []).some((c) => c.equals(along)), "a cell of the search");
  assert.ok(fromBurst(along) >= 3, `${fromBurst(along)} from the burst's point`);
  assert.ok(offLine(along) < 1.1, `${offLine(along)} off the line`);
  assert.equal(onItsWay(shot, along), true);
  // Now: none on its way, still a cell aside; the first the field's (-818.5, 37, -299.5) (the burst 4.6 off the bot each time).
  const cells = asideCells(bot, shot);
  assert.ok(cells.length > 0, "a cell aside");
  for (const c of cells) assert.ok(offLine(c) >= ON_ITS_WAY && fromBurst(c) >= 3 - 1e-9, `${c}: ${offLine(c)} off the line, ${fromBurst(c)} from the burst`);
  assert.ok(cells[0].equals(new Vec3(-819, 37, -300)), `${cells[0]}`);
});

test("12b: on open ground the step aside is straight across as before; no cell along the ball's line either way", () => {
  // Netherrack to y 63, air over it; a ghast 40 to the north, 6 up.
  const ground: Look = (p) => (Math.floor(p.y) <= 63 ? { name: "netherrack", boundingBox: "block" } : { name: "air", boundingBox: "empty" });
  const stand = new Vec3(0.5, 64, 0.5);
  const shot = shotFrom(new Vec3(0.5, 68, -40), stand);
  const cells = asideCells(botAt(ground, stand), shot);
  assert.ok(cells[0].equals(new Vec3(3, 64, 0)), `${cells[0]}`);
  // Along it: towards the ghast and away from it (the ball flies on past the bot's place to the floor).
  for (const c of [new Vec3(0, 64, -3), new Vec3(0, 64, 3), new Vec3(1, 64, -3)]) {
    assert.equal(onItsWay(shot, c), true, `${c} on its way`);
    assert.ok(!cells.some((x) => x.equals(c)), `${c} not stepped to`);
  }
  for (const c of cells) assert.ok(Math.abs(c.x + 0.5 - stand.x) >= 2, `${c} across`);
});
