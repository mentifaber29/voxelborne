// Round carry1 (docs/phases/carry1.md) on the server, line against fix: with no pickaxe carried, the crafting table's niche dug
// by hand (placeRoom.ts tableHoleByHand, the owner's word of 2026-12-16). pc4-02 at 75.98 min: at the bottom of a stair one wide
// in stone (mc.digDown), its last pickaxe broken, a crafting table, cobblestone and sticks carried; pickaxe_first and early_gear
// both "no spot beside the bot to set the crafting_table down that leaves the way open".
//
// The place: the arena filled with rock (CARRY1_ROCK, default stone; the case `deepslate` in deepslate), a stair one wide going
// down to the east, three steps, each three high; the bot at its bottom, the way behind it open, the four sides rock. Carried: a
// crafting table, 3 cobblestone, 2 sticks, no pickaxe. Reflexes off but in `gear`. The arms (CARRY1_ARM "line", "fix" or
// "both"): the line tableHoleKnobs.hand off, the fix on. The cases (CARRY1_CASES, a comma list, default all; CARRY1_REPS each,
// default 2):
//   digdown    pickaxe_first by the model's mc.digDown(y - 2, east), as pc4-02: the line ends missing_tool with no pickaxe;
//              the fix makes one (the niche dug by hand, the table taken back) and the stair reaches its target;
//   deepslate  the same in deepslate (hardness 3: 15 s by hand);
//   gear       early_gear between programs, the reflexes on (pc4-02's second failure at 75.98 min);
//   craft      the model's mc.craft("stone_pickaxe");
//   nearby     the model's mc.placeNearby("crafting_table") (blocks.ts placeNearby's last way, the owner's second word);
//   furnace    mc.placeNearby("furnace"): refused in both arms, no stone dug by hand (only the crafting table);
//   mine       pickaxe_first by mc.mine of the rock ahead at the feet: the niche is not the block mined (pickaxePlan.ts
//              pickaxeMadeFor), and its cobblestone is picked up with the new pickaxe.
// Every rep is printed as CARRY1 {...}.
//   npm run test:file -- src/body/tableHoleCarry1.itest.ts
import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { Vec3 } from "vec3";
import type { Vec3Like } from "../core/worldState";
import { tableHoleKnobs } from "./placeRoom";
import { openArena, type Arena } from "./testing/arena";
import { arenaHelpers, eventually, sleep } from "./testing/helpers";

const CASES = (process.env.CARRY1_CASES ?? "digdown,deepslate,gear,craft,nearby,furnace,mine").split(",").map((s) => s.trim()).filter(Boolean);
const REPS = Number(process.env.CARRY1_REPS ?? 2);
const ARM = (process.env.CARRY1_ARM ?? "both").trim().toLowerCase();
const ARMS = ARM === "both" ? ["line", "fix"] : [ARM];

let arena: Arena;
const h = arenaHelpers(() => arena);
const say = (data: Record<string, unknown>): void => console.log(`CARRY1 ${JSON.stringify(data)}`);
const carried = (): Record<string, number> => {
  const out: Record<string, number> = {};
  for (const item of arena.bot.inventory.items()) out[item.name] = (out[item.name] ?? 0) + item.count;
  return out;
};
const pickaxes = (): number => arena.bot.inventory.items().filter((i) => i.name.endsWith("_pickaxe")).length;
const lines = (cursor: number): string[] => arena.body.events.since(cursor).flatMap((e) => (e.type === "reflex" ? [`${e.name}: ${e.detail.slice(0, 300)}`] : []));

/** The stair's cells, bottom first: the bot's cell at (0, 4, 0) and three high, then (-1, 5, 0) and (-2, 6, 0), each three high. */
const STEPS = [0, 1, 2].map((i) => ({ dx: -i, y: 4 + i }));
const bottom = (): Vec3Like => arena.at(0, 4, 0);
const stairCells = (): Vec3Like[] => STEPS.flatMap((s) => [0, 1, 2].map((up) => arena.at(s.dx, s.y + up, 0)));

async function stair(rock: string): Promise<void> {
  await arena.reset();
  await h.fill(arena.at(-12, 0, -12), arena.at(12, 8, 12), rock);
  for (const c of stairCells()) await h.setBlock(c, "air");
  const b = bottom();
  await h.run(`tp ${arena.bot.username} ${b.x + 0.5} ${b.y} ${b.z + 0.5} -90 0`);
  await eventually(
    () => {
      const p = arena.bot.entity.position;
      return Math.abs(p.x - (b.x + 0.5)) < 0.2 && Math.abs(p.z - (b.z + 0.5)) < 0.2 && Math.floor(p.y) === b.y && arena.bot.entity.onGround && h.nameAt({ x: b.x + 1, y: b.y, z: b.z }) === rock && h.nameAt({ x: b.x, y: b.y, z: b.z + 1 }) === rock;
    },
    "the bot at the stair's bottom, the rock at the client",
    10000
  );
  await sleep(300);
  for (const [item, n] of [["crafting_table", 1], ["cobblestone", 3], ["stick", 2]] as const) await h.give(item, n);
}

const wayOpen = (): boolean => stairCells().every((c) => h.nameAt(c) === "air");
const errorOf = (r: { error?: { code: string; message: string } | null }): string | null => (r.error ? `${r.error.code}: ${r.error.message.slice(0, 300)}` : null);

before(async () => {
  arena = await openArena("Carry1Bot");
  await arena.cmd("difficulty peaceful");
  await arena.cmd("time set day");
});

after(async () => {
  arena?.body.reflexes.stop();
  tableHoleKnobs.hand = true;
  await arena?.cmd("difficulty easy").catch(() => undefined);
  await arena?.reset().catch(() => undefined);
  await arena?.close();
});

for (const name of ["digdown", "deepslate"]) {
  if (!CASES.includes(name)) continue;
  const rock = name === "deepslate" ? "deepslate" : (process.env.CARRY1_ROCK ?? "stone");
  for (const arm of ARMS) {
    for (let rep = 1; rep <= REPS; rep++) {
      test(`carry1 ${name} (${rock}), ${arm} ${rep}: mc.digDown at the stair's bottom with no pickaxe: ${arm === "line" ? "missing_tool, none made" : "a stone pickaxe made over a niche dug by hand, the stair on to its target"}`, { timeout: 180000 }, async () => {
        tableHoleKnobs.hand = arm === "fix";
        await stair(rock);
        const target = bottom().y - 2;
        const cursor = arena.body.events.cursor();
        const t0 = Date.now();
        const r = await arena.body.runProgram(`return await mc.digDown(${target}, { direction: "east" });`, { timeoutMs: 150000 });
        const s = (Date.now() - t0) / 1000;
        const said = { case: name, arm, rep, status: r.status, s: Number(s.toFixed(1)), error: errorOf(r), reached: (r.value as { reached?: boolean } | undefined)?.reached ?? null, y: Math.floor(arena.bot.entity.position.y), carried: carried(), wayOpen: wayOpen(), lines: lines(cursor) };
        say(said);
        if (arm === "line") {
          assert.equal(r.status, "error", JSON.stringify(said));
          assert.match(said.error ?? "", /^missing_tool: (stone|deepslate) drops nothing without a tool/);
          assert.equal(pickaxes(), 0);
          assert.ok(said.lines.some((l) => /could not be made \(no spot beside the bot to set the crafting_table down/.test(l)), said.lines.join(" | "));
          return;
        }
        assert.equal(r.status, "ok", JSON.stringify(said));
        assert.equal(said.reached, true);
        assert.equal(said.y, target);
        assert.equal(said.carried.stone_pickaxe, 1);
        assert.equal(said.carried.crafting_table, 1, "the table taken back");
        assert.ok(said.wayOpen, "the way behind open");
        assert.ok(said.lines.some((l) => /made a stone_pickaxe of 3 cobblestone/.test(l)), said.lines.join(" | "));
      });
    }
  }
}

if (CASES.includes("gear")) {
  for (const arm of ARMS) {
    for (let rep = 1; rep <= REPS; rep++) {
      test(`carry1 gear, ${arm} ${rep}: early_gear between programs at the stair's bottom: ${arm === "line" ? "no pickaxe made" : "a stone pickaxe made"}`, { timeout: 180000 }, async () => {
        tableHoleKnobs.hand = arm === "fix";
        await stair("stone");
        await h.give("stone_sword", 1);
        const cursor = arena.body.events.cursor();
        const t0 = Date.now();
        let s: number | null = null;
        let began: number | null = null;
        arena.body.reflexes.start();
        try {
          const until = Date.now() + 90000;
          while (Date.now() < until) {
            if (pickaxes() > 0 && arena.body.reflexes.reacting === null) {
              s = (Date.now() - t0) / 1000;
              break;
            }
            if (began === null && arena.body.reflexes.reacting === "early_gear") began = (Date.now() - t0) / 1000;
            // The line: one early_gear that could not set the table down is the case.
            if (arm === "line" && arena.body.reflexes.reacting === null && lines(cursor).some((l) => /^early_gear: .*no spot beside the bot to set the crafting_table down/.test(l))) break;
            await sleep(250);
          }
        } finally {
          arena.body.reflexes.stop();
          await arena.body.reflexes.settled();
        }
        const said = { case: "gear", arm, rep, began, s: s === null ? null : Number(s.toFixed(1)), carried: carried(), wayOpen: wayOpen(), lines: lines(cursor) };
        say(said);
        if (arm === "line") {
          assert.equal(pickaxes(), 0, JSON.stringify(said));
          assert.ok(said.lines.some((l) => /^early_gear: .*no spot beside the bot to set the crafting_table down/.test(l)), said.lines.join(" | "));
          return;
        }
        assert.equal(said.carried.stone_pickaxe, 1, JSON.stringify(said));
        assert.equal(said.carried.crafting_table, 1, "the table taken back");
        assert.ok(said.wayOpen, "the way behind open");
      });
    }
  }
}

if (CASES.includes("craft")) {
  for (const arm of ARMS) {
    for (let rep = 1; rep <= REPS; rep++) {
      test(`carry1 craft, ${arm} ${rep}: the model's mc.craft("stone_pickaxe") at the stair's bottom: ${arm === "line" ? "cannot_place" : "made, the table back"}`, { timeout: 120000 }, async () => {
        tableHoleKnobs.hand = arm === "fix";
        await stair("stone");
        const cursor = arena.body.events.cursor();
        const t0 = Date.now();
        const r = await arena.body.runProgram(`return await mc.craft("stone_pickaxe", 1);`, { timeoutMs: 90000 });
        const said = { case: "craft", arm, rep, status: r.status, s: Number(((Date.now() - t0) / 1000).toFixed(1)), error: errorOf(r), carried: carried(), wayOpen: wayOpen(), lines: lines(cursor) };
        say(said);
        if (arm === "line") {
          assert.equal(r.status, "error", JSON.stringify(said));
          assert.match(said.error ?? "", /^cannot_place: no spot beside the bot to set the crafting_table down that leaves the way open/);
          assert.equal(pickaxes(), 0);
          return;
        }
        assert.equal(r.status, "ok", JSON.stringify(said));
        assert.equal(said.carried.stone_pickaxe, 1);
        assert.equal(said.carried.crafting_table, 1, "the table taken back");
        assert.ok(said.wayOpen, "the way behind open");
      });
    }
  }
}

if (CASES.includes("nearby")) {
  for (const arm of ARMS) {
    for (let rep = 1; rep <= REPS; rep++) {
      test(`carry1 nearby, ${arm} ${rep}: the model's mc.placeNearby("crafting_table") at the stair's bottom: ${arm === "line" ? "cannot_place" : "set into a niche dug by hand (the kit takes it back at the program's end)"}`, { timeout: 120000 }, async () => {
        tableHoleKnobs.hand = arm === "fix";
        await stair("stone");
        const cursor = arena.body.events.cursor();
        const t0 = Date.now();
        const r = await arena.body.runProgram(`return await mc.placeNearby("crafting_table");`, { timeoutMs: 90000 });
        const at = (r.value as { placed?: { position?: Vec3Like } } | undefined)?.placed?.position ?? null;
        const said = { case: "nearby", arm, rep, status: r.status, s: Number(((Date.now() - t0) / 1000).toFixed(1)), error: errorOf(r), at, there: at ? h.nameAt(at) : null, carried: carried(), wayOpen: wayOpen(), lines: lines(cursor) };
        say(said);
        if (arm === "line") {
          assert.equal(r.status, "error", JSON.stringify(said));
          assert.match(said.error ?? "", /^cannot_place: /);
          assert.equal(said.carried.crafting_table, 1);
          return;
        }
        assert.equal(r.status, "ok", JSON.stringify(said));
        assert.equal((r.value as { placed?: { name?: string } } | undefined)?.placed?.name, "crafting_table");
        // A table mc.placeNearby set down is the kit's (crafting.ts, 9i): taken back after its use, here at the program's end.
        assert.ok(said.lines.some((l) => /the crafting table mc\.placeNearby put at .*took it back after its use/.test(l)), said.lines.join(" | "));
        assert.equal(said.carried.crafting_table, 1, "taken back by the kit");
        assert.ok(said.wayOpen, "the way behind open");
        assert.ok(at && Math.abs(at.x - bottom().x) + Math.abs(at.z - bottom().z) === 1 && at.y - bottom().y >= 0 && at.y - bottom().y <= 1, `a niche beside the feet: ${JSON.stringify(at)}`);
      });
    }
  }
}

if (CASES.includes("furnace")) {
  for (const arm of ARMS) {
    test(`carry1 furnace, ${arm}: mc.placeNearby("furnace") at the stair's bottom with no pickaxe: cannot_place in both arms (the owner's rule kept for every other item)`, { timeout: 120000 }, async () => {
      tableHoleKnobs.hand = arm === "fix";
      await stair("stone");
      await h.give("furnace", 1);
      const t0 = Date.now();
      const r = await arena.body.runProgram(`return await mc.placeNearby("furnace");`, { timeoutMs: 60000 });
      const b = bottom();
      const sides = [[1, 0, 0], [0, 0, 1], [0, 0, -1], [1, 1, 0], [0, 1, 1], [0, 1, -1]].map(([dx, dy, dz]) => h.nameAt({ x: b.x + dx, y: b.y + dy, z: b.z + dz }));
      const said = { case: "furnace", arm, status: r.status, s: Number(((Date.now() - t0) / 1000).toFixed(1)), error: errorOf(r), sides, carried: carried() };
      say(said);
      assert.equal(r.status, "error", JSON.stringify(said));
      assert.match(said.error ?? "", /^cannot_place: /);
      assert.equal(said.carried.furnace, 1);
      assert.ok(sides.every((n) => n === "stone"), "no stone dug by hand for a furnace");
    });
  }
}

if (CASES.includes("mine")) {
  for (const arm of ARMS) {
    for (let rep = 1; rep <= REPS; rep++) {
      test(`carry1 mine, ${arm} ${rep}: mc.mine of the stone ahead at the feet: ${arm === "line" ? "missing_tool" : "a pickaxe made over a niche beside it, the stone mined with it"}`, { timeout: 120000 }, async () => {
        tableHoleKnobs.hand = arm === "fix";
        await stair("stone");
        const ahead = { ...bottom(), x: bottom().x + 1 };
        const cursor = arena.body.events.cursor();
        const t0 = Date.now();
        const r = await arena.body.runProgram(`return await mc.mine(${JSON.stringify(ahead)});`, { timeoutMs: 90000 });
        const said = { case: "mine", arm, rep, status: r.status, s: Number(((Date.now() - t0) / 1000).toFixed(1)), error: errorOf(r), collected: (r.value as { collected?: unknown } | undefined)?.collected ?? null, ahead: h.nameAt(ahead), carried: carried(), wayOpen: wayOpen(), lines: lines(cursor) };
        say(said);
        if (arm === "line") {
          assert.equal(r.status, "error", JSON.stringify(said));
          assert.match(said.error ?? "", /^missing_tool: stone drops nothing without a tool/);
          assert.equal(pickaxes(), 0);
          return;
        }
        assert.equal(r.status, "ok", JSON.stringify(said));
        assert.equal(said.ahead, "air");
        assert.deepEqual(said.collected, { cobblestone: 1 }, "the mined stone's drop, with the new pickaxe");
        assert.equal(said.carried.stone_pickaxe, 1);
        assert.equal(said.carried.crafting_table, 1, "the table taken back");
        // The niche was not the block mined: a cell beside the feet was dug.
        const sides = [new Vec3(0, 0, 1), new Vec3(0, 0, -1), new Vec3(0, 1, 1), new Vec3(0, 1, -1), new Vec3(1, 1, 0)].map((d) => h.nameAt({ x: bottom().x + d.x, y: bottom().y + d.y, z: bottom().z + d.z }));
        assert.ok(sides.includes("air"), `a niche beside: ${JSON.stringify(sides)}`);
      });
    }
  }
}
