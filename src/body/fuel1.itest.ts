// Round fuel1 on the server (docs/phases/fuel1.md): the body's cooking beside a program's mc.smelt never takes that smelt's
// fuel (smeltKeep.ts). stone1b's run 3 (runs/stone1b/fix, 14.6 min): mc.smelt("raw_iron", 3, { fuel: "coal" }) with 1 coal and
// 8 porkchops carried; the cook reflex made a smoker beside the smelt's furnace and put that coal into it, and the smelt failed
// with "internal error: Error: Can't find coal in slots [3 - 39]".
// Cases (FUEL1_CASES, all by default), each on both arms (FUEL1_ARMS, default "line,fix": smeltKeepKnobs.on off and on); a
// furnace stands beside the bot, a smoker is carried, the reflexes run:
//  - "coal": 3 raw iron, 1 coal, 8 porkchops. Line: the coal in the smoker, the smelt fails. Fix: 3 ingots, the coal the smelt's.
//  - "wood": the same and 16 oak planks beyond the reserve. Fix: 3 ingots, and the porkchops cooked on the planks beside it.
// Run with: npm run test:file -- src/body/fuel1.itest.ts
import assert from "node:assert/strict";
import { after, before, beforeEach, describe, test } from "node:test";
import { forgetCooking } from "./cook";
import { inventoryCount } from "./items";
import { smeltKeepKnobs } from "./smeltKeep";
import { openArena, type Arena } from "./testing/arena";
import { arenaHelpers, sleep } from "./testing/helpers";

const CASES = (process.env.FUEL1_CASES ?? "coal,wood").split(",").map((s) => s.trim()).filter(Boolean);
const ARMS = (process.env.FUEL1_ARMS ?? "line,fix").split(",").map((s) => s.trim()).filter(Boolean);

let arena: Arena;
const h = arenaHelpers(() => arena);
const count = (name: string): number => inventoryCount(arena.bot, name);
const cookEvents = (cursor: number): string[] => arena.body.events.since(cursor).flatMap((e) => (e.type === "reflex" && e.name === "cook" ? [e.detail] : []));

before(async () => {
  arena = await openArena("Fuel1Bot");
});

after(async () => {
  smeltKeepKnobs.on = true;
  arena?.body.reflexes.stop();
  await arena?.reset().catch(() => undefined);
  await arena?.close();
});

beforeEach(async () => {
  arena.body.reflexes.stop();
  await arena.body.reflexes.settled();
  forgetCooking(arena.bot);
  delete process.env.COOK_WATCH;
  await arena.reset();
});

async function smeltWith(t: { diagnostic: (s: string) => void }, arm: string, kit: Array<[string, number]>) {
  await h.setBlock(arena.at(2, 0, 0), "furnace");
  for (const [item, n] of [["smoker", 1], ["raw_iron", 3], ["coal", 1], ["porkchop", 8], ["stone_pickaxe", 1], ...kit] as Array<[string, number]>) await h.give(item, n);
  arena.body.reflexes.start();
  const cursor = arena.body.events.cursor();
  const t0 = Date.now();
  const r = await arena.body.runProgram(`return await mc.smelt("raw_iron", 3, { fuel: "coal" });`, { timeoutMs: 120_000 });
  const seen = {
    arm,
    status: r.status,
    error: r.error ? `${r.error.code ?? ""}: ${r.error.message}` : undefined,
    seconds: (Date.now() - t0) / 1000,
    iron_ingot: count("iron_ingot"),
    raw_iron: count("raw_iron"),
    coal: count("coal"),
    porkchop: count("porkchop"),
    cooked: count("cooked_porkchop"),
    planks: count("oak_planks"),
    cook: cookEvents(cursor)
  };
  t.diagnostic(JSON.stringify(seen));
  arena.body.reflexes.stop();
  await arena.body.reflexes.settled();
  await sleep(500);
  return seen;
}

for (const arm of ARMS) {
  describe(`fuel1: the cook reflex keeps off the smelt's fuel (${arm} arm)`, () => {
    const fix = arm === "fix";
    beforeEach(() => {
      smeltKeepKnobs.on = fix;
    });
    if (CASES.includes("coal")) {
      test(`coal: mc.smelt("raw_iron", 3, { fuel: "coal" }) with 1 coal and 8 porkchops (${arm})`, { timeout: 180_000 }, async (t) => {
        const seen = await smeltWith(t, arm, []);
        if (fix) {
          assert.equal(seen.status, "ok", seen.error);
          assert.equal(seen.iron_ingot, 3);
          assert.ok(!seen.cook.some((l) => /with 1 coal/.test(l)), "the coal not the cook reflex's");
        } else {
          assert.notEqual(seen.status, "ok", "the line: the coal went to the smoker");
          assert.equal(seen.iron_ingot, 0);
        }
      });
    }
    if (CASES.includes("wood")) {
      test(`wood: the same with 16 oak planks beyond the reserve (${arm})`, { timeout: 180_000 }, async (t) => {
        const seen = await smeltWith(t, arm, [["oak_planks", 16], ["oak_log", 8]]);
        if (fix) {
          assert.equal(seen.status, "ok", seen.error);
          assert.equal(seen.iron_ingot, 3);
          assert.ok(!seen.cook.some((l) => /with 1 coal/.test(l)), "the coal not the cook reflex's");
        }
      });
    }
  });
}
