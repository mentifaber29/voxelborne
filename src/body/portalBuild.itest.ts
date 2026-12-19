// The nether pack's buildNetherPortal on the server (phase 5i): on flat ground, with and without
// corner obsidian (the temporary corners stay), and on ground one step uneven; each lit, the portal block there. Needs a running
// server (npm run server:up).
import assert from "node:assert/strict";
import { after, before, beforeEach, describe, test } from "node:test";
import { shippedPacks } from "../brain/packs/library";
import { openArena, type Arena } from "./testing/arena";
import { arenaHelpers, eventually } from "./testing/helpers";

let arena: Arena;
const h = arenaHelpers(() => arena);
const helper = shippedPacks().get("nether")!.helpers.find((x) => x.name === "buildNetherPortal")!;

before(async () => {
  arena = await openArena("PortalTestBot");
});

after(async () => {
  await arena?.reset().catch(() => undefined);
  await arena?.close();
});

beforeEach(async () => {
  await arena.reset();
});

async function build(args: Record<string, unknown>): Promise<Record<string, unknown>> {
  const result = await arena.body.runProgram(`return await helpers.buildNetherPortal(${JSON.stringify(args)});`, { timeoutMs: 180000, helpers: [helper] });
  assert.equal(result.status, "ok", JSON.stringify(result.error));
  return result.value as Record<string, unknown>;
}

describe("buildNetherPortal (5i)", () => {
  test("flat ground, 10 obsidian: temporary corners of cobblestone, left in place; lit", async () => {
    await h.give("obsidian", 10);
    await h.give("cobblestone", 8);
    await h.give("flint_and_steel");
    await h.give("diamond_pickaxe");
    const at = arena.at(3, 0, 2);
    const result = await build({ at, axis: "x" });
    assert.equal(result.lit, true, JSON.stringify(result));
    assert.equal(result.placed, 10);
    assert.equal(result.temporary, 4);
    await eventually(() => h.nameAt(arena.at(4, 1, 2)) === "nether_portal", "the portal block");
    assert.equal(h.nameAt(at), "cobblestone", "the temporary corner stays (mining it dug the frame block in the way, 5i)");
  });

  test("flat ground, 14 obsidian: the corners of obsidian; lit, along z", async () => {
    await h.give("obsidian", 14);
    await h.give("cobblestone", 3);
    await h.give("flint_and_steel");
    const at = arena.at(-4, 0, -2);
    const result = await build({ at, axis: "z" });
    assert.equal(result.lit, true, JSON.stringify(result));
    assert.equal(result.placed, 14);
    assert.equal(h.nameAt(arena.at(-4, 4, 1)), "obsidian", "a top corner");
    await eventually(() => h.nameAt(arena.at(-4, 1, -1)) === "nether_portal", "the portal block");
  });

  test("ground one step uneven, no spot given: it picks one, digs the higher ground free, lit", async () => {
    // Ground in stripes: one block higher at every odd x, so any frame along x spans a step.
    for (let x = -11; x <= 11; x += 2) await h.fill(arena.at(x, 0, -11), arena.at(x, 0, 11), "stone");
    await eventually(() => h.nameAt(arena.at(11, 0, 11)) === "stone", "the stripes at the client");
    await h.give("obsidian", 10);
    await h.give("dirt", 8);
    await h.give("flint_and_steel");
    await h.give("diamond_pickaxe");
    const result = await build({ axis: "x" });
    assert.equal(result.lit, true, JSON.stringify(result));
    const portal = result.portal as { x: number; y: number; z: number };
    await eventually(() => h.nameAt(portal) === "nether_portal", "the portal block");
  });
});
