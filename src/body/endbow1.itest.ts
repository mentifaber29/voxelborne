// Round endbow1 (docs/phases/endbow1.md) on the server: the arrows a bot carries into the End, line against fix. An end portal
// built in the arena as 19k's (endGate19k.itest.ts: 3 by 3 end_portal blocks 4 to 6 south of the bot, the 12 frames round it),
// the End run on (bowLock.ts setEndRun), the reflexes off, the gate's kit whole by the blocks' way (2 stone pickaxes, 192
// cobblestone, a stone sword, a water bucket, 12 cooked beef), and on top of it what a run carried at its step in (the trace's
// state there). mc.enterPortal() as the model calls it (Body.runProgram, the standstill watch on as in the brain's loop).
// The arms (ENDBOW1_ARM "line", "fix" or "both", default both): endBowKnobs.everyFlint and gravelFlint both off (the line
// f3546ef2) or both on. The cases (ENDBOW1, a comma list, default all; ENDBOW1_REPS each, default 4):
//   z25a   a bow, 35 arrows, 2 feathers, 1 flint, 3 sticks, no flint and steel, no gravel: 13o's flint alone;
//   cm4ga  cm4ga-03: a bow, 4 arrows, 5 feathers, 1 flint, 16 gravel, 1 stick, 4 planks, 9 logs, no flint and steel;
//   z29c   z29c: a bow, 2 arrows, 19 feathers, no flint, 16 gravel, 2 sticks, 3 planks, 2 logs.
// The line: in the End with the arrows it came with. The fix: the flint kept made into arrows (z25a 39), the flint of the
// gravel made at the portal and the arrows of it (cm4ga up to 24, z29c up to 66), then in the End; no gravel block left
// standing about the portal. Every rep is printed as ENDBOW1 {...}.
//   npm run test:file -- --keep src/body/endbow1.itest.ts
import assert from "node:assert/strict";
import { after, before, beforeEach, test } from "node:test";
import { normalizeDimension } from "../core/worldState";
import { setEndRun } from "./bowLock";
import { endBowKnobs } from "./endBow";
import { openArena, type Arena } from "./testing/arena";
import { eventually, sleep } from "./testing/helpers";

const CASES = (process.env.ENDBOW1 ?? "z25a,cm4ga,z29c").split(",").map((s) => s.trim()).filter(Boolean);
const REPS = Number(process.env.ENDBOW1_REPS ?? 4);
const ARM = (process.env.ENDBOW1_ARM ?? "both").trim().toLowerCase();
const ARMS = ARM === "both" ? ["line", "fix"] : [ARM];

let arena: Arena;
const say = (data: Record<string, unknown>): void => console.log(`ENDBOW1 ${JSON.stringify(data)}`);
const dimension = (): string => normalizeDimension(arena.bot.game?.dimension);

before(async () => {
  arena = await openArena("EndBow1");
  await arena.cmd("difficulty easy");
});

after(async () => {
  setEndRun(arena.bot, false);
  endBowKnobs.everyFlint = true;
  endBowKnobs.gravelFlint = true;
  await arena?.reset().catch(() => undefined);
  await arena?.close();
});

beforeEach(async () => {
  arena.body.reflexes.stop();
  await arena.body.reflexes.settled();
  await arena.reset();
  await eventually(() => dimension() === "overworld", "back in the overworld", 10000);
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

/** The portal 4 to 6 south of the bot (x -1 to 1), its frames round it facing in, their eyes in (19k's). */
async function buildPortal(): Promise<void> {
  const a = arena.at.bind(arena);
  const set = async (dx: number, dz: number, block: string): Promise<void> => {
    const p = a(dx, 0, dz);
    await arena.cmd(`setblock ${p.x} ${p.y} ${p.z} ${block}`);
  };
  for (const dx of [-1, 0, 1]) {
    await set(dx, 3, "minecraft:end_portal_frame[facing=south,eye=true]");
    await set(dx, 7, "minecraft:end_portal_frame[facing=north,eye=true]");
  }
  for (const dz of [4, 5, 6]) {
    await set(-2, dz, "minecraft:end_portal_frame[facing=east,eye=true]");
    await set(2, dz, "minecraft:end_portal_frame[facing=west,eye=true]");
  }
  const lo = a(-1, 0, 4);
  const hi = a(1, 0, 6);
  await arena.cmd(`fill ${lo.x} ${lo.y} ${lo.z} ${hi.x} ${hi.y} ${hi.z} minecraft:end_portal`);
  const portal = arena.bot.registry.blocksByName.end_portal.id;
  await eventually(() => arena.bot.findBlocks({ matching: portal, maxDistance: 16, count: 9 }).length === 9, "the 9 end_portal blocks seen", 5000);
}

const WORN: Array<[string, string]> = [["armor.head", "iron_helmet"], ["armor.chest", "iron_chestplate"], ["armor.legs", "iron_leggings"], ["armor.feet", "iron_boots"], ["weapon.offhand", "shield"]];
/** The gate's kit by the blocks' way: nothing of it is the round's. */
const GATE: Array<[string, number]> = [["stone_pickaxe", 1], ["stone_pickaxe", 1], ["cobblestone", 192], ["stone_sword", 1], ["water_bucket", 1], ["cooked_beef", 12], ["crafting_table", 1]];
/** What the runs carried for the bow at their step into the End (the trace's last state before it). */
const KITS: Record<string, Array<[string, number]>> = {
  z25a: [["bow", 1], ["arrow", 35], ["feather", 2], ["flint", 1], ["stick", 3], ["oak_planks", 3], ["oak_log", 25]],
  cm4ga: [["bow", 1], ["arrow", 4], ["feather", 5], ["flint", 1], ["gravel", 16], ["stick", 1], ["oak_planks", 4], ["oak_log", 9], ["string", 4]],
  z29c: [["bow", 1], ["arrow", 2], ["feather", 19], ["gravel", 16], ["stick", 2], ["oak_planks", 3], ["oak_log", 2], ["string", 1]]
};
/** The arrows at the step in on the line, and the most the fix can make of the kit. */
const ARROWS: Record<string, { line: number; most: number; flint: number }> = {
  z25a: { line: 35, most: 39, flint: 0 },
  cm4ga: { line: 4, most: 24, flint: 4 },
  z29c: { line: 2, most: 66, flint: 16 }
};

for (const name of CASES) {
  for (const arm of ARMS) {
    for (let rep = 1; rep <= REPS; rep++) {
      test(`endbow1 the arrows at the step into the End, ${name}, ${arm} rep ${rep}: ${arm === "line" ? "in with the arrows carried" : "the flint kept and the flint of the gravel made into arrows first"}`, async () => {
        endBowKnobs.everyFlint = arm === "fix";
        endBowKnobs.gravelFlint = arm === "fix";
        setEndRun(arena.bot, true);
        try {
          await buildPortal();
          for (const [slot, item] of WORN) await arena.cmd(`item replace entity {bot} ${slot} with minecraft:${item}`);
          for (const [item, n] of [...GATE, ...KITS[name]]) await give(item, n);
          const had = carried();
          const feet = arena.bot.entity.position.floored();
          const t0 = Date.now();
          const r = await arena.body.runProgram("return await mc.enterPortal();", { timeoutMs: 600_000, standstill: true });
          const seconds = Math.round((Date.now() - t0) / 100) / 10;
          await sleep(500);
          const c = carried();
          const err = r.error as { code?: string; message?: string } | undefined;
          const kit = r.events.filter((e) => e.type === "reflex" && (e as { name?: string }).name === "end_kit").map((e) => String((e as { detail?: string }).detail ?? ""));
          const madeLine = kit.find((l) => /flint made of the gravel carried/.test(l)) ?? null;
          const rounds = Number(/in (\d+) rounds?/.exec(madeLine ?? "")?.[1] ?? 0);
          const flintMade = Number(/(\d+) of \d+ flint made/.exec(madeLine ?? "")?.[1] ?? 0);
          const flintSeconds = Number(/\(([\d.]+) s,/.exec(madeLine ?? "")?.[1] ?? 0);
          // The gravel left standing where it was set down (the arena's box about the bot's start), asked of the server.
          const left = await arena.cmd(`fill ${feet.x - 5} ${feet.y - 1} ${feet.z - 5} ${feet.x + 5} ${feet.y + 3} ${feet.z + 5} minecraft:air replace minecraft:gravel`).catch(() => "");
          say({
            case: name, arm, rep, status: r.status, dimension: dimension(), error: err ? `${err.code}: ${String(err.message ?? "").slice(0, 200)}` : null, seconds, standstill: r.standstill ? true : false,
            arrowsBefore: had.arrow ?? 0, arrows: c.arrow ?? 0, flintBefore: had.flint ?? 0, flint: c.flint ?? 0, gravel: c.gravel ?? 0, feather: c.feather ?? 0, stick: c.stick ?? 0,
            flintMade, rounds, flintSeconds, roundSeconds: rounds > 0 ? Math.round((flintSeconds / rounds) * 100) / 100 : null, endKit: kit.map((l) => l.slice(0, 260)), left: left.slice(0, 80)
          });
          assert.equal(r.status, "ok", JSON.stringify(err));
          assert.equal(dimension(), "the_end");
          assert.equal(c.bow ?? 0, 1);
          const want = ARROWS[name];
          if (arm === "line") {
            assert.equal(c.arrow ?? 0, want.line, "the line makes none here");
            assert.equal(c.gravel ?? 0, had.gravel ?? 0);
            assert.equal(c.flint ?? 0, had.flint ?? 0);
          } else {
            // Every flint carried and made is in an arrow, a feather and a stick with it.
            assert.equal(c.flint ?? 0, 0, "no flint left over");
            assert.equal(c.arrow ?? 0, want.line + 4 * ((had.flint ?? 0) + flintMade), `the arrows of ${had.flint ?? 0} flint carried and ${flintMade} made`);
            assert.ok((c.arrow ?? 0) <= want.most);
            // A gravel block gives its flint or itself back: none lost.
            assert.equal((c.gravel ?? 0) + flintMade, had.gravel ?? 0, "no gravel lost");
            assert.doesNotMatch(left, /Successfully filled/, "no gravel block left standing");
            if (want.flint > 0) assert.ok(flintMade >= 1, `flint made of the gravel: ${madeLine}`);
            if (name === "cm4ga") assert.equal(flintMade, want.flint, `all 4 within the limit: ${madeLine}`);
          }
        } finally {
          setEndRun(arena.bot, false);
        }
      });
    }
  }
}
