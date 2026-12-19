// Server test of phase 4i: after a death in the End, the breath reflex leaves the End's clouds
// behind. mineflayer keeps them listed after the respawn, and right after it the bot's position is
// still the death's; the reflex then dug and walked at the overworld's spawn (4i round 1 run 3: five
// falls of 27 blocks there in 15 s).
import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { openArena, type Arena } from "./testing/arena";
import { eventually, sleep } from "./testing/helpers";

let arena: Arena;
const END = { x: 600, y: 60, z: 0 };
const inEnd = (command: string): Promise<string> => arena.cmd(`execute in minecraft:the_end run ${command}`);

async function fillInEnd(lo: string, hi: string, block: string): Promise<void> {
  for (let attempt = 0; attempt < 100; attempt++) {
    const reply = await inEnd(`fill ${lo} ${hi} ${block}`);
    if (/^Successfully filled|^No blocks were filled/.test(reply)) return;
    await sleep(100);
  }
  throw new Error("could not build the pad in the End");
}

before(async () => {
  arena = await openArena("BreathRespawnBot");
});

after(async () => {
  arena?.body.reflexes.stop();
  await inEnd(`forceload remove ${END.x - 4} ${END.z - 4} ${END.x + 4} ${END.z + 4}`).catch(() => undefined);
  await arena?.reset().catch(() => undefined);
  await arena?.close();
});

test("after a death among breath clouds in the End, no breath reflex in the overworld it respawns in", async () => {
  await inEnd(`forceload add ${END.x - 4} ${END.z - 4} ${END.x + 4} ${END.z + 4}`);
  await fillInEnd(`${END.x - 4} ${END.y - 1} ${END.z - 4}`, `${END.x + 4} ${END.y - 1} ${END.z + 4}`, "minecraft:stone");
  await fillInEnd(`${END.x - 4} ${END.y} ${END.z - 4}`, `${END.x + 4} ${END.y + 4} ${END.z + 4}`, "minecraft:air");
  await inEnd(`tp {bot} ${END.x + 0.5} ${END.y} ${END.z + 0.5}`);
  await eventually(() => String(arena.bot.game?.dimension ?? "").includes("the_end") && Math.abs(arena.bot.entity.position.x - (END.x + 0.5)) < 1 && arena.bot.entity.onGround, "the bot in the End", 30000);
  // Clouds all over the pad, as a dragon's fireballs leave them.
  for (const [dx, dz] of [[0, 0], [3, 0], [-3, 0], [0, 3], [0, -3]]) {
    await inEnd(`summon minecraft:area_effect_cloud ${END.x + 0.5 + dx} ${END.y} ${END.z + 0.5 + dz} {Radius:3.0f,Duration:600,potion_contents:{potion:"minecraft:harming"},custom_particle:{type:"dragon_breath"}}`);
  }
  await eventually(() => Object.values(arena.bot.entities).filter((e) => e.name === "area_effect_cloud").length >= 5, "the clouds at the client", 10000);
  arena.body.reflexes.start();
  await sleep(500);
  // The death, with the clouds about; the respawn at the arena in the overworld.
  const respawned = new Promise<void>((resolve) => arena.bot.once("spawn", () => resolve()));
  await arena.cmd("kill {bot}");
  await respawned;
  await eventually(() => String(arena.bot.game?.dimension ?? "").includes("overworld") && arena.bot.health > 0, "respawned in the overworld", 20000);
  const cursor = arena.body.events.cursor();
  await eventually(() => Math.abs(arena.bot.entity.position.x - arena.origin.x) < 20, "at the overworld's spawn", 10000);
  const at = arena.bot.entity.position.clone();
  await sleep(6000);
  const breath = arena.body.events.since(cursor).filter((e) => e.type === "reflex" && e.name === "out_of_breath");
  arena.body.reflexes.stop();
  assert.deepEqual(breath, [], "no breath reflex after the respawn");
  assert.ok(arena.bot.entity.position.distanceTo(at) < 2, `stayed where it respawned: from ${at} to ${arena.bot.entity.position}`);
});
