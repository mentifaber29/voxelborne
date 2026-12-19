// sync1 (docs/phases/sync1.md): what the body does now, read from the observation (bodyNow.ts), on a server. Toby's case of
// 2026-12-11 (from 208.9 min): mc.enterPortal at the end portal mined the stronghold's stone bricks for the End's towers
// (endKit.ts, 14d) and said so only at its end, which no cut call reached. Here the End kit's mining in the arena between two
// walls of stone bricks, no arrow, cut by its signal once the first brick is in: said at its start, named in the observation
// while it runs, said at its cut; and none of it with bodyNowKnobs.said off. Then the night hole the idle routine names
// (shelterHole.ts shelterAt) and a reaction set with why and limit, as the observation reads them.
// Every line the record reads is printed as SYNC1 {...}.
import assert from "node:assert/strict";
import { after, before, beforeEach, test } from "node:test";
import { Vec3 } from "vec3";
import { bodyNowKnobs } from "./bodyNow";
import { setEndRun } from "./bowLock";
import { shelterAt } from "./shelterHole";
import { endKitAtPortal, endKitNeeds, endKitPickaxeKnobs, endKitViewOf } from "./endKit";
import { observeAs } from "./perception";
import { setReacting } from "./reacting";
import { openArena, type Arena } from "./testing/arena";
import { eventually, sleep } from "./testing/helpers";

let arena: Arena;
const vec = (p: { x: number; y: number; z: number }): Vec3 => new Vec3(p.x, p.y, p.z);
const say = (what: string, data: Record<string, unknown>): void => console.log(`SYNC1 ${JSON.stringify({ what, ...data })}`);

before(async () => {
  arena = await openArena("BodyNowSync1");
  await arena.cmd("difficulty easy");
});

after(async () => {
  arena?.body.reflexes.stop();
  bodyNowKnobs.said = true;
  setEndRun(arena.bot, false);
  setReacting(arena.bot, null);
  shelterAt(arena.bot, null);
  await arena?.reset().catch(() => undefined);
  await arena?.close();
});

beforeEach(async () => {
  arena.body.reflexes.stop();
  await arena.body.reflexes.settled();
  await arena.reset();
});

function carried(): Record<string, number> {
  const out: Record<string, number> = {};
  for (const item of arena.bot.inventory.items()) out[item.name] = (out[item.name] ?? 0) + item.count;
  return out;
}

async function give(item: string, n: number): Promise<void> {
  const name = item.replace(/\[.*$/, "");
  const had = carried()[name] ?? 0;
  await arena.cmd(`give {bot} minecraft:${item} ${n}`);
  await eventually(() => (carried()[name] ?? 0) >= had + n, `${n} ${item}`, 5000);
}

for (const said of [false, true]) {
  test(`sync1 the End kit's mining at the portal, cut after its first brick, bodyNowKnobs.said=${said}`, async () => {
    bodyNowKnobs.said = said;
    // tower1c: its two stone pickaxes make the gate's way, and with END_KIT_PICKAXE_WAY on no brick is mined: off here.
    endKitPickaxeKnobs.endStone = false;
    setEndRun(arena.bot, true);
    try {
      const a = arena.at.bind(arena);
      for (const dz of [4, -4]) {
        const lo = a(-6, 0, dz);
        const hi = a(6, 3, dz);
        await arena.cmd(`fill ${lo.x} ${lo.y} ${lo.z} ${hi.x} ${hi.y} ${hi.z} minecraft:stone_bricks`);
      }
      // The walls as the bot sees them before the kit looks (after the arena's reset its blocks come a moment later).
      await eventually(
        () => [4, -4].every((dz) => [-6, 0, 6].every((dx) => [0, 3].every((dy) => arena.bot.blockAt(vec(a(dx, dy, dz)))?.name === "stone_bricks"))),
        "the two walls of stone bricks seen",
        10_000
      );
      // Two stone pickaxes (no spare made, their uses enough), a sword, food: the kit's mining alone, for 42 blocks.
      await give("stone_pickaxe", 2);
      await give("iron_sword", 1);
      await give("cooked_beef", 16);
      await give("cobblestone", 150);
      const before = endKitNeeds(endKitViewOf(arena.bot));
      assert.equal(before.blocksWanted - before.blocks, 42);
      const cursor = arena.body.events.cursor();
      const controller = new AbortController();
      const run = endKitAtPortal(arena.body.context(controller.signal)).then(
        () => "ended",
        (error: unknown) => `threw: ${error instanceof Error ? error.message : String(error)}`
      );
      // While it mines: the observation's line (said) or none.
      let during: string | undefined;
      const t0 = Date.now();
      while (Date.now() - t0 < 60_000 && (carried().stone_bricks ?? 0) < 1) {
        during ??= observeAs(arena.bot).bodyNow;
        await sleep(100);
      }
      during ??= observeAs(arena.bot).bodyNow;
      const bricks = carried().stone_bricks ?? 0;
      controller.abort("sync1: cut as a reflex cuts a program");
      const outcome = await run;
      await sleep(200);
      const lines = arena.body.events.since(cursor).filter((e) => e.type === "reflex" && e.name === "end_kit").map((e) => (e as { detail: string }).detail);
      const afterNow = observeAs(arena.bot).bodyNow;
      say("cut", { said, bricks, outcome, during: during ?? null, lines, afterNow: afterNow ?? null });
      assert.ok(bricks >= 1, `a brick mined before the cut (${bricks})`);
      assert.match(outcome, /^threw/, "the cut ends the kit as before");
      assert.equal(afterNow, undefined, "nothing named once the step is over");
      if (said) {
        assert.match(during ?? "", /^Your body now, inside mc\.enterPortal: mining the stronghold's stone bricks about the end portal for the End's towers before it steps in \(no bow with 32 arrows: 192 blocks wanted, \d+ carried now\), \d+ s so far of at most 300 s; then it steps in; a call cut here goes on with the rest at the next mc\.enterPortal\.$/);
        assert.equal(lines.length, 2, lines.join(" | "));
        assert.match(lines[0], /^at the end portal: no bow with 32 arrows: mining 42 of the stronghold's stone bricks about the portal for the End's towers before the step in \(150 of 192 blocks carried; at most 5 min a call\); a call cut meanwhile goes on with the rest at the next mc\.enterPortal$/);
        assert.match(lines[1], /^at the end portal: the mining for the End's towers cut \(\d+ of 192 blocks carried now\); the next mc\.enterPortal mines the rest before the step in$/);
      } else {
        assert.equal(during, undefined, "the line before sync1: nothing while it mines");
        assert.deepEqual(lines, [], "the line before sync1: nothing said when cut");
      }
    } finally {
      bodyNowKnobs.said = true;
      endKitPickaxeKnobs.endStone = true;
      setEndRun(arena.bot, false);
    }
  });
}

test("sync1 the night hole the idle routine names, and a reaction with why and limit, as the observation reads them", async () => {
  await sleep(300);
  const p = arena.bot.entity.position;
  const hole = { x: Math.floor(p.x), y: Math.floor(p.y), z: Math.floor(p.z) };
  assert.equal(observeAs(arena.bot).bodyNow, undefined, "nothing done, nothing said");
  shelterAt(arena.bot, hole);
  const inHole = observeAs(arena.bot).bodyNow;
  setReacting(arena.bot, "defend", hole.y, { why: "silverfish 2 blocks away", limitMs: 25_000 });
  const reacting = observeAs(arena.bot).bodyNow;
  setReacting(arena.bot, null);
  shelterAt(arena.bot, { ...hole, x: hole.x + 10 });
  const away = observeAs(arena.bot).bodyNow;
  shelterAt(arena.bot, null);
  say("hole", { hole, inHole: inHole ?? null, reacting: reacting ?? null, away: away ?? null });
  assert.equal(inHole, `Your body now, by itself: in the hole it dug for the night while you wait for a task, at (${hole.x}, ${hole.y}, ${hole.z}), three below the ground with a block over its head, until the morning; a task or an order takes it out at once.`);
  assert.match(reacting ?? "", /^Your body now, by itself: the reflex defend \(silverfish 2 blocks away\), 0 s so far of at most 25 s; a program starts once it has let go\.$/);
  assert.equal(away, undefined, "a hole named elsewhere: the bot is not in it");
});
