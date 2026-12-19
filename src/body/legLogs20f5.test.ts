// Round 20f5 (docs/phases/20f5.md): the owner's word of 2026-12-05 on 20f4's questions (the coordinator's 145 to 147),
// the decisions of legLogs.ts and descentKit.ts on stand-in bots:
// - 146 (legLogsKnobs.endPlayers, LEG_LOGS_END_PLAYERS=off: the line): the End run's own takes keep off players' logs by 20f4's
//   rule, a trunk whose lowest log is within 32 of a foreign player left, measured from the trunk (145 stays): the leg
//   (logsOnTheWay), 20f2's any stage (the watcher, legLogsWanted) and the restock before the descent (descentKit.ts woodUpTop);
//   each looks past such a trunk to the next one; the restock's words say why it took none.
// - 147 (a build of its own running in the background into a next task that is no building task): no change in legLogs.ts (the
//   build's idle hold keeps every chore off, reflexes.ts); measured on the server (legLogs20f5.itest.ts, build).
import assert from "node:assert/strict";
import { test } from "node:test";
import type { Bot } from "mineflayer";
import { Vec3 } from "vec3";
import type { Vec3Like } from "../core/worldState";
import { setEndRun } from "./bowLock";
import { woodUpTop } from "./descentKit";
import type { ActionContext } from "./context";
import { LEG_LOGS, PLAYER_KEEP_OFF, judgeLegLogs, legLogsKnobs, legLogsWanted, logsOnTheWay, playersKept, type LegLogsWatch } from "./legLogs";
import type { SiteFixture } from "./testing/fixtures/dumpSite";
import { siteBot, siteWorld } from "./testing/siteWorld";

// ---- the pure judge -------------------------------------------------------------------------------------------------------------

const watch = (over: Partial<LegLogsWatch> = {}): LegLogsWatch => ({
  endRun: true,
  anyStage: true,
  dimension: "overworld",
  carried: {},
  busy: false,
  calls: [],
  ownWood: false,
  free: true,
  fighting: false,
  now: 0,
  cutQuietUntil: 0,
  unsafe: () => null,
  trunk: () => ({ at: { x: 0, y: 64, z: 0 }, name: "oak_log", distance: 6 }),
  ...over
});
const at31 = { x: 31.5, y: 64, z: 0.5 };
const at33 = { x: 33.5, y: 64, z: 0.5 };

test("20f5 the knob: on (the fix); the keep-off 20f4's 32", () => {
  assert.equal(legLogsKnobs.endPlayers, true);
  assert.equal(PLAYER_KEEP_OFF, 32);
});

test("20f5 (146) the End run's take (20f2's any stage): no trunk within 32 of a foreign player with endPlayers, as before without", () => {
  assert.equal(judgeLegLogs(watch({ foreign: [at31], endPlayers: true })), null, "a player 31 from the trunk: none");
  assert.equal(judgeLegLogs(watch({ foreign: [at33], endPlayers: true }))?.want, LEG_LOGS, "33: taken");
  assert.equal(judgeLegLogs(watch({ foreign: [], endPlayers: true }))?.want, LEG_LOGS, "alone: taken");
  assert.equal(judgeLegLogs(watch({ foreign: [at31], endPlayers: false }))?.want, LEG_LOGS, "the line (Q122): the End run's take near a player");
});

test("20f5 (146) the leg (an eye carried): the same rule; the 'everywhere' rule keeps 20f4's, whatever endPlayers says", () => {
  const leg = watch({ anyStage: false, carried: { ender_eye: 12 } });
  assert.equal(judgeLegLogs({ ...leg, foreign: [at31], endPlayers: true }), null);
  assert.match(judgeLegLogs({ ...leg, foreign: [at31], endPlayers: false })?.why ?? "", /^on the way to the stronghold/, "the line");
  const everywhere = watch({ endRun: false, anyStage: false, everywhere: true, stoneStood: true });
  assert.equal(judgeLegLogs({ ...everywhere, foreign: [at31], endPlayers: false }), null, "20f4's rule outside the End run");
  assert.equal(judgeLegLogs({ ...everywhere, foreign: [at33], endPlayers: true })?.want, LEG_LOGS);
});

// ---- the looks on a stand-in world ----------------------------------------------------------------------------------------------
// A flat stone floor (its top y 63), two oak trunks of 4 logs: A at (8, 64, 3), 8.5 from the bot's eyes (within 12: the near
// look), B at (28, 64, 3), 27.7 off (the wider look, 32). The bot at (0.5, 64, 0.5) in the End run's overworld, 12 eyes and no
// wood. A foreign player P at (-20.5, 64, 3.5): A 28.5 from it (kept off), B 48.5 (free). Q at (18.5, 64, 3.5): both within 32.

const BOX = { x0: 0, x1: 40, y0: 60, y1: 72, z0: 0, z1: 8 };
const TRUNKS = [{ x: 8, z: 3 }, { x: 28, z: 3 }];
const FIXTURE: SiteFixture = {
  name: "20f5-two-trunks",
  dim: "overworld",
  kept: BOX,
  from: "made by legLogs20f5.test.ts",
  palette: ["minecraft:oak_log[axis=y]"],
  rows: TRUNKS.flatMap((t) => [64, 65, 66, 67].map((y): [number, number, Array<[number, number, number]>] => [y, t.z, [[t.x - BOX.x0, 1, 0]]]))
};
const WORLD = siteWorld(FIXTURE, (_x, y) => (y <= 63 ? "minecraft:stone" : "minecraft:air"));
const P = { x: -20.5, y: 64, z: 3.5 };
const Q = { x: 18.5, y: 64, z: 3.5 };

function standIn(name: string, players: Array<{ username: string; at: Vec3Like }>): Bot {
  const bot = siteBot(WORLD, new Vec3(0.5, 64, 0.5)) as unknown as Record<string, unknown> & { entity: Record<string, unknown> };
  Object.assign(bot.entity, { type: "player", username: name, onGround: true, height: 1.8, metadata: [], effects: {} });
  const entities: Record<number, unknown> = { 1: bot.entity };
  players.forEach((p, i) => (entities[2 + i] = { id: 2 + i, type: "player", name: "player", username: p.username, position: new Vec3(p.at.x, p.at.y, p.at.z), height: 1.8, metadata: [] }));
  const items = [{ name: "ender_eye", count: 12, slot: 9 }];
  Object.assign(bot, {
    username: name,
    entities,
    players: {},
    health: 20,
    food: 20,
    inventory: { slots: Object.assign(new Array(46).fill(null), { 9: items[0] }), items: () => items },
    findBlocks: (o: { matching: number[]; maxDistance: number; count: number }) => {
      const out: Vec3[] = [];
      const from = (bot.entity.position as Vec3).clone();
      for (let x = BOX.x0; x <= BOX.x1; x++)
        for (let y = BOX.y0; y <= BOX.y1; y++)
          for (let z = BOX.z0; z <= BOX.z1; z++) {
            const p = new Vec3(x, y, z);
            const b = WORLD.getBlock(p);
            if (b && o.matching.includes(b.type) && p.offset(0.5, 0.5, 0.5).distanceTo(from) <= o.maxDistance) out.push(p);
          }
      return out.sort((a, b) => a.distanceTo(from) - b.distanceTo(from)).slice(0, o.count);
    }
  });
  setEndRun(bot, true);
  return bot as unknown as Bot;
}

test("20f5 (146) playersKept: the foreign players and the look's keep; none when off or alone", () => {
  const bot = standIn("Steve20f5a", [{ username: "Ada20f5", at: P }]);
  const on = playersKept(bot, true);
  assert.deepEqual(on.foreign, [P]);
  assert.equal(on.keep?.({ x: 8, y: 64, z: 3 }), false, "A, 28.5 from Ada: kept off");
  assert.equal(on.keep?.({ x: 28, y: 64, z: 3 }), true, "B, 48.5 from Ada: free");
  const off = playersKept(bot, false);
  assert.deepEqual([off.foreign, off.keep], [[], undefined], "the knob off: no keep");
  const alone = playersKept(standIn("Steve20f5b", []), true);
  assert.deepEqual([alone.foreign, alone.keep], [[], undefined], "alone: no keep");
});

test("20f5 (146) the leg's look (logsOnTheWay): past A near a player to B; the line takes A", () => {
  const bot = standIn("Steve20f5c", [{ username: "Ada20f5", at: P }]);
  const fix = logsOnTheWay(bot, 1_000_000, false);
  assert.deepEqual(fix?.at, { x: 28, y: 64, z: 3 }, `the fix: B, the next trunk beyond 32 of the player: ${fix?.why}`);
  assert.equal(fix?.far, true, "the wider look's walk");
  assert.match(fix?.why ?? "", /^on the way to the stronghold with 0 logs' worth/);
  legLogsKnobs.endPlayers = false;
  try {
    const line = logsOnTheWay(bot, 1_000_000, false);
    assert.deepEqual(line?.at, { x: 8, y: 64, z: 3 }, "the line: A, the nearest");
  } finally {
    legLogsKnobs.endPlayers = true;
  }
  const both = logsOnTheWay(standIn("Steve20f5d", [{ username: "Ada20f5", at: Q }]), 1_000_000, false);
  assert.equal(both, null, "both trunks within 32 of the player: none");
});

test("20f5 (146) the End run's watcher (20f2's any stage, legLogsWanted): past A near a player to B; the line takes A", () => {
  const host = { busy: false, fighting: false, hand: { locked: false } };
  const bot = standIn("Steve20f5e", [{ username: "Ada20f5", at: P }]);
  const fix = legLogsWanted(bot, host, 2_000_000);
  assert.deepEqual(fix?.at, { x: 28, y: 64, z: 3 }, `the fix: ${fix?.why}`);
  legLogsKnobs.endPlayers = false;
  try {
    const line = legLogsWanted(standIn("Steve20f5f", [{ username: "Ada20f5", at: P }]), host, 2_000_000);
    assert.deepEqual(line?.at, { x: 8, y: 64, z: 3 }, "the line: A");
  } finally {
    legLogsKnobs.endPlayers = true;
  }
  assert.equal(legLogsWanted(standIn("Steve20f5g", [{ username: "Ada20f5", at: Q }]), host, 2_000_000), null, "both near the player: none");
});

test("20f5 (146) the restock's wood up top (woodUpTop): every tree in sight near a player: none taken, the words say why", async () => {
  const bot = standIn("Steve20f5h", [{ username: "Ada20f5", at: Q }]);
  const steps: string[] = [];
  const ctx = { bot, signal: new AbortController().signal } as unknown as ActionContext;
  const r = await woodUpTop(ctx, 4, (line) => steps.push(line));
  assert.equal(r.took, 0);
  assert.equal(r.words, "no tree in sight within 32 of (1, 64, 1) but within 32 of another player (oak_log at (8, 64, 3): a player's logs, left)");
  assert.deepEqual(steps, [`before the way down: ${r.words}`]);
});
