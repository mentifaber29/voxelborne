// Round web1 (docs/phases/web1.md): a dig of a cobweb is met on the web (aim.ts lookMeets, webDigKnobs), so dig1's watch keeps it. With
// the game's own block states; mineflayer's raycast never meets a web (no collision shape), which the fake world's ray does here.
import assert from "node:assert/strict";
import { test } from "node:test";
import type { Bot } from "mineflayer";
import type { Block } from "prismarine-block";
import { Vec3 } from "vec3";
import { lookMeets, lookToward, webDigKnobs, type Look } from "./aim";

/* eslint-disable @typescript-eslint/no-require-imports */
const BlockFor = require("prismarine-block")("1.21.11") as { fromProperties(name: string, props: Record<string, unknown>, biome: number): Block };
/* eslint-enable @typescript-eslint/no-require-imports */

/** A bot over `cells` ("x,y,z": a block's name), air round them; the ray meets the first full block of `solid` at the distance given. */
function botOver(cells: Record<string, string>, solid: { cell: Vec3; distance: number } | null = null): Bot {
  const blockAt = (p: Vec3): Block => Object.assign(BlockFor.fromProperties(cells[`${p.x},${p.y},${p.z}`] ?? "air", {}, 0), { position: p.clone() });
  const raycast = (from: Vec3, dir: Vec3): unknown => (solid ? { position: solid.cell, face: 4, intersect: from.plus(dir.scaled(solid.distance)) } : null);
  return { blockAt, world: { raycast } } as unknown as Bot;
}

const EYES = new Vec3(0.5, 1.62, 0.5);
const WEB = new Vec3(2, 1, 0);
const dig = (cell: Vec3): { block: Vec3; face: null } => ({ block: cell, face: null });
const toMiddle = (cell: Vec3): Look => lookToward(EYES, cell.offset(0.5, 0.5, 0.5));

test("web1: a dig's look meets its cobweb (the library's web beside the shelves); with the knob off none does (dig1's line)", () => {
  const bot = botOver({ "2,1,0": "cobweb" });
  assert.equal(lookMeets(bot, EYES, toMiddle(WEB), dig(WEB)), true);
  webDigKnobs.on = false;
  try {
    assert.equal(lookMeets(bot, EYES, toMiddle(WEB), dig(WEB)), false, "the line");
  } finally {
    webDigKnobs.on = true;
  }
});

test("web1: from inside the web (the box hanging in it) every look meets it", () => {
  const own = new Vec3(0, 1, 0);
  const bot = botOver({ "0,1,0": "cobweb", "0,0,0": "cobweb" });
  for (const look of [{ yaw: 0, pitch: 0 }, { yaw: 2.5, pitch: -Math.PI / 2 }, { yaw: -1, pitch: 1.2 }]) assert.equal(lookMeets(bot, EYES, look, dig(own)), true, JSON.stringify(look));
});

test("web1: not past the web, not beyond the reach, not behind a block or a plant, not a place's click", () => {
  const web = { "2,1,0": "cobweb" };
  assert.equal(lookMeets(botOver(web), EYES, toMiddle(new Vec3(2, 1, 3)), dig(WEB)), false, "a look past it");
  const far = new Vec3(6, 1, 0);
  assert.equal(lookMeets(botOver({ "6,1,0": "cobweb" }), EYES, toMiddle(far), dig(far)), false, "5.5 off");
  assert.equal(lookMeets(botOver({ ...web, "1,1,0": "stone" }, { cell: new Vec3(1, 1, 0), distance: 0.5 }), EYES, toMiddle(WEB), dig(WEB)), false, "a stone before it");
  assert.equal(lookMeets(botOver({ ...web, "3,1,0": "stone" }, { cell: new Vec3(3, 1, 0), distance: 2.5 }), EYES, toMiddle(WEB), dig(WEB)), true, "a stone behind it");
  assert.equal(lookMeets(botOver({ ...web, "1,1,0": "powder_snow" }), EYES, toMiddle(WEB), dig(WEB)), false, "powder snow before it");
  assert.equal(lookMeets(botOver(web), EYES, toMiddle(WEB), { block: WEB, face: 4, place: true }), false, "a place");
});

test("web1: a block behind a web is met through it as before (xh1 leaves the web out; 20e4 and 20e6 aim past it)", () => {
  const stone = new Vec3(3, 1, 0);
  assert.equal(lookMeets(botOver({ "2,1,0": "cobweb", "3,1,0": "stone" }, { cell: stone, distance: 2.5 }), EYES, toMiddle(stone), dig(stone)), true);
});
