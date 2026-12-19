// The respawn anchor of the Nether starts (4m): a death after the bot dug away its start cell, the
// one free cell beside the anchor, still respawns in the Nether, on top of the anchor. In 5e's d4
// (R338) the bot dug down from its start, and its next death woke it at the overworld's world
// spawn. Run with: npm run test:body
import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { Vec3 } from "vec3";
import { normalizeDimension, type Vec3Like } from "../core/worldState";
import { openArena, type Arena } from "../body/testing/arena";
import { eventually, sleep } from "../body/testing/helpers";
import { anchorSpawnInNether } from "./setup";

let arena: Arena;
/** Far from anything in the Nether: a block of netherrack is carved there for each test. */
const C: Vec3Like = { x: 8200, y: 80, z: 8200 };
const nether = (command: string): Promise<string> => arena.cmd(`execute in minecraft:the_nether run ${command}`);
const nameAt = (p: Vec3Like): string | undefined => arena.bot.blockAt(new Vec3(p.x, p.y, p.z))?.name;

before(async () => {
  arena = await openArena("AnchorTestBot");
  await nether(`forceload add ${C.x - 8} ${C.z - 8} ${C.x + 8} ${C.z + 8}`);
});

after(async () => {
  await nether(`forceload remove ${C.x - 8} ${C.z - 8} ${C.x + 8} ${C.z + 8}`).catch(() => undefined);
  await arena?.reset().catch(() => undefined);
  await arena?.close();
});

test("a start in a tunnel two high: after the bot digs down from its start cell, a death still respawns it in the Nether, on the anchor", async () => {
  // Netherrack all round; a tunnel two high of two cells: the start S and the cell east of it E.
  await nether(`fill ${C.x - 4} ${C.y - 5} ${C.z - 4} ${C.x + 4} ${C.y + 4} ${C.z + 4} minecraft:netherrack`);
  await nether(`fill ${C.x} ${C.y} ${C.z} ${C.x + 1} ${C.y + 1} ${C.z} minecraft:air`);
  await nether(`tp {bot} ${C.x + 0.5} ${C.y} ${C.z + 0.5}`);
  await eventually(
    () => normalizeDimension(arena.bot.game?.dimension) === "the_nether" && arena.bot.entity.onGround && Math.abs(arena.bot.entity.position.x - (C.x + 0.5)) < 0.3 && nameAt({ x: C.x, y: C.y - 1, z: C.z }) === "netherrack" && nameAt({ x: C.x + 1, y: C.y + 2, z: C.z }) === "netherrack",
    "the bot in the tunnel in the Nether",
    20000
  );
  assert.equal(await anchorSpawnInNether(arena.bot, (command) => arena.cmd(command)), true);
  const anchor = { x: C.x + 1, y: C.y, z: C.z };
  await eventually(() => nameAt(anchor) === "respawn_anchor", "the anchor in the free cell beside the start");
  await eventually(() => nameAt({ x: anchor.x, y: anchor.y + 1, z: anchor.z }) === "air" && nameAt({ x: anchor.x, y: anchor.y + 2, z: anchor.z }) === "air", "its top free, two high");
  // The bot digs down where it stands, three deep: its start cell has no floor any more.
  await nether(`fill ${C.x} ${C.y - 3} ${C.z} ${C.x} ${C.y - 1} ${C.z} minecraft:air`);
  await eventually(() => arena.bot.entity.position.y < C.y - 2.5 && arena.bot.entity.onGround, "the bot at the bottom of its shaft");
  const cursor = arena.body.events.cursor();
  await arena.cmd("kill {bot}");
  await eventually(() => arena.body.events.since(cursor).some((e) => e.type === "respawn"), "the respawn", 20000);
  await sleep(500);
  const respawn = arena.body.events.since(cursor).find((e) => e.type === "respawn");
  assert.ok(respawn && respawn.type === "respawn");
  assert.equal(respawn.dimension, "the_nether", `respawned at (${respawn.position.x}, ${respawn.position.y}, ${respawn.position.z}) in ${respawn.dimension}`);
  const p = respawn.position;
  assert.ok(Math.hypot(p.x - (anchor.x + 0.5), p.z - (anchor.z + 0.5)) < 1.5 && Math.abs(p.y - (anchor.y + 1)) < 1, `on the anchor: (${p.x}, ${p.y}, ${p.z})`);
});
