// Round 12j (docs/phases/12j.md), server tests in the End as z1 meets it: the vanilla perception, the reset's island with
// its 10 crystals on their pillars (the two cages whole: the respawn sequence rebuilds every pillar), the dragon flying.
// 1. z11f-s5r2's case: six crystals destroyed, the two caged and the two tallest left; the model's call for the fight at
//    the portal must answer with the open pillars (no fight), the observation's CRYSTALS line must say 6 of 10; with all
//    destroyed the same call starts the fight as before.
// 2. The owner's "you see crystals through bars": from four places on the island the eyes find the caged crystals (the
//    lists the model reads), and mc.shoot(id) takes each through a corner of its cage (the arrow's line keeps the bars).
// Every line the record reads is printed as CRYSTALS12J {...}. Nothing here imports the round's own files: the same file
// runs on the line (its snapshot) for line against fix.
import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import type { Bot } from "mineflayer";
import type { Entity } from "prismarine-entity";
import { RconClient } from "../server/rcon";
import { loadEvalConfig } from "../eval/config";
import { connectBot, disconnect } from "../eval/runner";
import { prepareBot } from "../eval/setup";
import { Body } from "./body";
import { crystalCage } from "./crystalShot";
import { VANILLA, setPerception } from "./perception";

let bot: Bot;
let rcon: RconClient;
const trace = (): void => undefined;
const sleep = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));
const inEnd = (c: string): Promise<string> => rcon.send(`execute in minecraft:the_end run ${c}`);
const say = (what: string, data: Record<string, unknown>): void => console.log(`CRYSTALS12J ${JSON.stringify({ what, ...data })}`);

before(async () => {
  const config = loadEvalConfig();
  rcon = await RconClient.connect({ host: config.rconHost, port: config.rconPort, password: config.rconPassword, timeoutMs: 60000 });
  bot = await connectBot({ ...config, botUsername: "CrystalGateBot" });
  bot.on("error", () => undefined);
});

after(async () => {
  await prepareBot(bot, rcon, undefined, { x: 512, z: 512 }, trace).catch(() => undefined);
  await disconnect(bot);
  rcon?.close();
});

const KIT = [
  { item: "minecraft:iron_sword", count: 1 },
  { item: "minecraft:bow", count: 1 },
  { item: "minecraft:arrow", count: 64 },
  { item: "minecraft:diamond_pickaxe", count: 1 },
  { item: "minecraft:end_stone", count: 64 },
  { item: "minecraft:cooked_beef", count: 16 },
  { item: "minecraft:water_bucket", count: 1 }
];
const WEAR_IRON = ["head iron_helmet", "chest iron_chestplate", "legs iron_leggings", "feet iron_boots"].map((pair) => {
  const [slot, item] = pair.split(" ");
  return `item replace entity {bot} armor.${slot} with minecraft:${item}`;
});

/** The pillars' crystals the client has (the harness's view, through walls). */
const pillarCrystals = (): Entity[] => Object.values(bot.entities).filter((e) => e.name === "end_crystal" && e.position && Math.hypot(e.position.x, e.position.z) > 30 && (e as { isValid?: boolean }).isValid !== false);

/** On the ground at (x, z) of the island, standing. */
async function standAt(x: number, z: number): Promise<void> {
  await inEnd(`spreadplayers ${x} ${z} 0 1 false ${bot.username}`);
  for (let i = 0; i < 100 && !(bot.entity.onGround && Math.hypot(bot.entity.position.x - x, bot.entity.position.z - z) < 3); i++) await sleep(100);
  await sleep(1500);
}

/** The End reset with its crystals, the kit and iron worn, the vanilla perception, kept alive (resistance), on the island at (25, 0). */
async function onTheIsland(): Promise<Body> {
  await prepareBot(bot, rcon, { end: {}, give: KIT, commands: WEAR_IRON }, undefined, trace);
  setPerception(bot, VANILLA);
  for (const e of ["resistance 900 4", "fire_resistance 900 0", "regeneration 900 1"]) await rcon.send(`effect give ${bot.username} minecraft:${e} true`);
  await standAt(25, 0);
  const cages = pillarCrystals().map((c) => crystalCage(bot, c)).filter((c) => c !== null);
  say("reset", { crystals: pillarCrystals().length, cages: cages.map((c) => ({ at: [c.x, c.y, c.z], bars: c.bars })) });
  return new Body(bot, { reflexes: false });
}

/** The model's call of z11f-s5r2 (394.5 min): the dragon in sight, then the fight at the portal. Whether the fight started, and how the call ended. */
async function fightCall(body: Body, timeoutMs: number): Promise<{ started: boolean; status: string; error: string | null; code: string | null; ms: number; crystalsLine: string | null }> {
  const code = `let d; for (let i = 0; i < 40 && !d; i++) { d = mc.nearbyEntities({ name: "ender_dragon", maxDistance: 250 })[0]; if (!d) await mc.wait(500); }
if (!d) return "no dragon in sight";
return await mc.attack(d.id, { atPortal: true, timeoutMs: ${timeoutMs} });`;
  let started = false;
  const watch = setInterval(() => {
    if (body.activity.portalFight) started = true;
  }, 50);
  const t0 = Date.now();
  const r = await body.runProgram(code, { timeoutMs: timeoutMs + 30000 }).finally(() => clearInterval(watch));
  const error = r.error as { code?: string; message?: string } | undefined;
  return { started, status: r.status, error: error?.message ?? null, code: error?.code ?? null, ms: Date.now() - t0, crystalsLine: (r.observation as { crystals?: string }).crystals ?? null };
}

test("z11f-s5r2's case: six destroyed, the two caged and the two tallest standing: the fight at the portal is refused with the four open pillars; all destroyed, it starts", async (t) => {
  const body = await onTheIsland();
  try {
    // As z11f's shots from the ground left them: the crystals at 77 and 86 to 98 gone (six), at 80 and 83 (the caged) and
    // 101 and 104 (the tallest) standing. Selected by their boxes (2 high from their feet).
    await inEnd("kill @e[type=minecraft:end_crystal,x=-60,y=86,z=-60,dx=120,dy=12,dz=120]");
    await inEnd("kill @e[type=minecraft:end_crystal,x=-60,y=77,z=-60,dx=120,dy=0,dz=120]");
    await sleep(1500);
    const standing = pillarCrystals().map((c) => ({ id: c.id, at: [c.position.x, c.position.y, c.position.z], caged: crystalCage(bot, c) !== null }));
    say("left", { standing });
    assert.equal(standing.length, 4, `four standing: ${JSON.stringify(standing)}`);
    const refused = await fightCall(body, 20000);
    say("with four standing", refused);
    t.diagnostic(JSON.stringify(refused));
    assert.equal(refused.started, false, "no fight at the portal with crystals standing");
    assert.equal(refused.code, "failed", refused.error ?? refused.status);
    assert.match(refused.error ?? "", /^no fight with the dragon while an end crystal may stand \(they heal it\): 6 of 10 pillars cleared; open: /);
    for (const s of standing) assert.ok((refused.error ?? "").includes(`(${Math.floor(s.at[0])}, ${Math.floor(s.at[2])}) top ${Math.floor(s.at[1]) - 1}`), `names the pillar at ${s.at}`);
    assert.match(refused.crystalsLine ?? "", /^CRYSTALS: 6 of 10 pillars cleared/);
    assert.ok(refused.ms < 15000, `answered at once, not after a fight (${refused.ms} ms)`);
    // All destroyed: the same call is the fight as before.
    await inEnd("kill @e[type=minecraft:end_crystal,x=0,y=64,z=0,distance=..200]");
    await sleep(1500);
    const fought = await fightCall(body, 12000);
    say("all destroyed", fought);
    t.diagnostic(JSON.stringify(fought));
    assert.equal(fought.started, true, `the fight at the portal started: ${fought.status} ${fought.error}`);
    assert.doesNotMatch(fought.error ?? "", /no fight with the dragon/);
    assert.match(fought.crystalsLine ?? "", /^CRYSTALS: all 10 pillars cleared: the dragon fight is open\./);
  } finally {
    body.reflexes.stop();
  }
});

test("whole cages: the eyes find both caged crystals through their bars from the island, and mc.shoot(id) takes each through a corner of its cage", async (t) => {
  const body = await onTheIsland();
  try {
    const caged = pillarCrystals().filter((c) => crystalCage(bot, c) !== null);
    const cages = caged.map((c) => crystalCage(bot, c)!);
    // The owner's guess, checked: every cage whole (73 bars) after the reset, as the game rebuilds it.
    assert.equal(caged.length, 2, "two caged crystals");
    for (const cage of cages) assert.equal(cage.bars, 73, `the cage at (${cage.x}, ${cage.y}, ${cage.z}) whole`);
    // Found: what the lists the model reads have from four places on the island, a look of 3 s at each.
    const found = new Map<number, string[]>();
    for (const [x, z] of [[25, 0], [0, 25], [-25, 0], [0, -25]]) {
      await standAt(x, z);
      const r = await body.runProgram(`return mc.nearbyEntities({ name: "end_crystal", maxDistance: 200 }).map((e) => e.id);`, { timeoutMs: 10000 });
      const ids = (Array.isArray(r.value) ? r.value : []) as number[];
      for (const id of ids) found.set(id, [...(found.get(id) ?? []), `${x},${z}`]);
      say("look", { from: [x, z], listed: ids, caged: caged.map((c) => ({ id: c.id, listed: ids.includes(c.id) })), line: (r.observation as { crystals?: string }).crystals ?? null });
    }
    const cagedFound = caged.filter((c) => found.has(c.id));
    say("found", { crystals: pillarCrystals().length, listedOnce: found.size, cagedFound: cagedFound.map((c) => ({ id: c.id, from: found.get(c.id) })) });
    t.diagnostic(`listed ${found.size} of ${pillarCrystals().length}; caged found ${cagedFound.length} of 2`);
    // Destroyed: each caged one the eyes found, by the model's call.
    const shots: Array<Record<string, unknown>> = [];
    for (const c of cagedFound) {
      const t0 = Date.now();
      const r = await body.runProgram(`return await mc.shoot(${c.id}, { timeoutMs: 180000 });`, { timeoutMs: 200000 });
      const shot = { id: c.id, at: [c.position.x, c.position.y, c.position.z], status: r.status, value: r.value ?? null, error: r.error?.message ?? null, gone: bot.entities[c.id] !== c, seconds: Math.round((Date.now() - t0) / 100) / 10 };
      shots.push(shot);
      say("shot", shot);
      t.diagnostic(JSON.stringify(shot));
    }
    assert.equal(cagedFound.length, 2, "both caged crystals found by the eyes");
    for (const s of shots) assert.equal(s.gone, true, `the caged crystal ${s.id} destroyed: ${s.status} ${s.error ?? JSON.stringify(s.value)}`);
  } finally {
    body.reflexes.stop();
  }
});
