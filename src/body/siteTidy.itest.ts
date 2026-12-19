// w16: on a building site the body takes its helper blocks down again (placed.ts tidyBuildSite, tidy.ts), on a server:
// a program pillars up four and ends; with the site's switch on the clean-up comes down and takes the blocks back,
// with it off the pillar stands as before (a program's blocks are the model's). Needs a running server; MC_SERVER.
//   npx tsx tools/coordinator/lockrun.ts <server> tidy -- npx tsx --test --test-concurrency=1 --test-force-exit src/body/siteTidy.itest.ts
import assert from "node:assert/strict";
import { after, before, beforeEach, test } from "node:test";
import { inventoryCount } from "./items";
import { tidyBuildSite } from "./placed";
import { openArena, type Arena } from "./testing/arena";
import { arenaHelpers, eventually, sleep } from "./testing/helpers";

let arena: Arena;
const h = arenaHelpers(() => arena);

before(async () => {
  arena = await openArena("TidyBot");
});
after(async () => {
  tidyBuildSite(arena.bot, false);
  await arena?.reset().catch(() => undefined);
  await arena?.close();
});
beforeEach(async () => {
  tidyBuildSite(arena.bot, false);
  arena.body.reflexes.stop();
  await arena.body.reflexes.settled();
  await arena.reset();
});

const column = (): string[] => [0, 1, 2, 3].map((dy) => h.nameAt(arena.at(0, dy, 0)) ?? "?");

test("a building site: the pillar a program stepped up on is come down and taken back once the program has ended", async (t) => {
  tidyBuildSite(arena.bot, true);
  await h.give("dirt", 8);
  const out = await arena.body.runProgram(`await mc.pillar(4); return mc.observe().position;`, { timeoutMs: 40_000 });
  assert.equal(out.status, "ok");
  assert.deepEqual(column(), ["dirt", "dirt", "dirt", "dirt"], "up on four dirt");
  const cursor = arena.body.events.cursor();
  arena.body.reflexes.start();
  await eventually(() => arena.body.events.since(cursor).some((e) => e.type === "reflex" && e.name === "clean_up"), "the clean-up after the program", 45_000);
  await eventually(() => column().every((n) => n !== "dirt"), "the pillar gone", 30_000);
  arena.body.reflexes.stop();
  await arena.body.reflexes.settled();
  await sleep(500);
  const lines = arena.body.events.since(cursor).flatMap((e) => (e.type === "reflex" ? [`${e.name}: ${e.detail}`] : []));
  t.diagnostic(`${lines.join(" | ")}; column ${column().join(",")}; dirt ${inventoryCount(arena.bot, "dirt")}; y ${arena.bot.entity.position.y.toFixed(1)}`);
  assert.ok(Math.abs(arena.bot.entity.position.y - arena.origin.y) < 0.6, "back on the floor");
  assert.ok(inventoryCount(arena.bot, "dirt") >= 7, `its blocks back in the inventory: ${inventoryCount(arena.bot, "dirt")} of 8`);
});

test("no building site: a program's pillar stands, as before w16 (the model's own)", async (t) => {
  await h.give("dirt", 8);
  const out = await arena.body.runProgram(`await mc.pillar(4); return 1;`, { timeoutMs: 40_000 });
  assert.equal(out.status, "ok");
  const cursor = arena.body.events.cursor();
  arena.body.reflexes.start();
  await sleep(15_000);
  arena.body.reflexes.stop();
  await arena.body.reflexes.settled();
  const lines = arena.body.events.since(cursor).flatMap((e) => (e.type === "reflex" ? [`${e.name}: ${e.detail}`] : []));
  t.diagnostic(`${lines.join(" | ")}; column ${column().join(",")}`);
  assert.deepEqual(column(), ["dirt", "dirt", "dirt", "dirt"]);
  assert.ok(!lines.some((l) => l.startsWith("clean_up")), "no clean-up of a program's blocks");
});
