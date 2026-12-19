// Round 19h3 (docs/phases/19h3.md) on the server: in the End with none of the means against the crystals (crystalBook.ts
// deathAllowed: a pillar open, no pickaxe and none to be made, under 16 tower blocks, no arrows with a bow) a death is allowed
// as the way back (the owner's word of 2026-12-04, 19h2), and the void is let through there (voidDeath.ts voidDeathKnobs.on,
// the owner's word of 2026-12-04); with any one means, outside the End or every pillar cleared it is held as before.
// The places, read offline from server-data/world.z19a-s1-death's region files (DIM1) and laid in the server's own End 500
// east and 500 south of where they lie (the void under and round them, no island, no dragon there; 700 lay the rim among the
// outer islands, 1,040 from the middle):
//   fixtures/sites/19h3-z19a-s1-shaft  z19a-s1's shaft through the main island as at 379.5 min: the bot on the end stone at
//                                      (9, 13, 0), at (9.6, 14, 0.5), the void under it (its pillar(-30) refused there).
//   fixtures/sites/19h3-z19a-s1-rim    the main island's east rim where z19a-s1 stood at 363 to 365 min, the void under it.
// The drills (VOID19H3_DRILLS, a comma list; default all):
//   keys    a walk east off the rim: forward and sprint held 4 s from (101.5, 57, -29.5), 3.5 from the rim (what a reaction's or
//           a walk's keys do; a program has no keys): the lava guard (11j) judges it.
//   pillar  the model's call at 379.5 min in the shaft: mc.pillar(-30).
//   mine    the model's call at 379.6 min in the shaft: mc.mine of the end stone under the feet ({ allowNoDrop: true }).
//   goto    mc.goTo a point 6 past the rim, over the void: what the pathfinder makes of a walk off the rim.
// The kits (VOID19H3_KITS, default "a,b"): a, z19a-s1's no-means kit at 379.5 min (19h2's Z19A_KIT: no pickaxe, 12 gravel, 18
// arrows and no bow), iron armour worn and a shield in the off hand; b, the same and a stone pickaxe. The arms (VOID19H3_ARMS,
// default "line,fix"): voidDeathKnobs.on off (the line) or on. VOID19H3_REPS (default 4) reps of each. Reflexes on, vanilla
// perception, the crystal book fresh each rep (every pillar open: crystalBook.ts noteEndReset). One VOID19H3 line a rep: how it
// ended, the death's line and the respawn's dimension and place, the lowest y, the guard's and the step hold's words.
// Needs a running server (MC_SERVER, under lockrun; measured on server 11):
//   npx tsx tools/coordinator/lockrun.ts 11 "19h3 void" --limit 60 --
//     npx tsx --test --test-concurrency=1 --test-force-exit src/body/voidDeath19h3.itest.ts
import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { Vec3 } from "vec3";
import { normalizeDimension, type Vec3Like } from "../core/worldState";
import { crystalBook, endMeansOf, noteEndReset, openPillars } from "./crystalBook";
import { stopNavigation } from "./nav";
import { VANILLA, setPerception } from "./perception";
import { carriedNow } from "./pickaxePlan";
import { openArena, type Arena } from "./testing/arena";
import type { SiteFixture } from "./testing/fixtures/dumpSite";
import { eventually, sleep } from "./testing/helpers";
import { laySite, readSite, unloadSite } from "./testing/siteFixture";
import { voidAllowed, voidDeathKnobs } from "./voidDeath";

const list = (v: string | undefined, d: string): string[] => (v ?? d).split(",").map((s) => s.trim().toLowerCase()).filter(Boolean);
const DRILLS = list(process.env.VOID19H3_DRILLS, "keys,pillar,mine,goto");
const KITS = list(process.env.VOID19H3_KITS, "a,b");
const ARMS = list(process.env.VOID19H3_ARMS, "line,fix");
const REPS = Number(process.env.VOID19H3_REPS ?? 4);
/** Where the places are laid: 500 east and 500 south of where they lie in z19a-s1's End (the void between the islands). */
const DX = 500;
const DZ = 500;

let arena: Arena;
const end = (c: string): Promise<string> => arena.cmd(`execute in minecraft:the_end run ${c}`);
const say = (data: Record<string, unknown>): void => console.log(`VOID19H3 ${JSON.stringify(data)}`);

/** The fixture moved by (dx, dz). */
function shifted(site: SiteFixture, dx: number, dz: number): SiteFixture {
  const K = site.kept;
  return { ...site, kept: { ...K, x0: K.x0 + dx, x1: K.x1 + dx, z0: K.z0 + dz, z1: K.z1 + dz }, rows: site.rows.map(([y, z, runs]) => [y, z + dz, runs]) };
}
const SHAFT = shifted(readSite("19h3-z19a-s1-shaft"), DX, DZ);
const RIM = shifted(readSite("19h3-z19a-s1-rim"), DX, DZ);
/** z19a-s1 at 379.5 min, on the end stone at (9, 13, 0). */
const SHAFT_AT = { x: 9.6 + DX, y: 14, z: 0.5 + DZ };
const SHAFT_FLOOR = { x: 9 + DX, y: 13, z: 0 + DZ };
/** 3.5 from the rim (its last block at x 104, z -30), facing east. */
const RIM_AT = { x: 101.5 + DX, y: 57, z: -29.5 + DZ };
const PAST_RIM = { x: 110 + DX, y: 57, z: -30 + DZ };

/** z19a-s1's kit (19h2's Z19A_KIT, crystalsLine19h2.itest.ts): none of the means. */
const Z19A_KIT: Array<[string, number]> = [["stone_sword", 1], ["water_bucket", 1], ["arrow", 18], ["string", 6], ["stick", 34], ["gravel", 12], ["warped_nylium", 5], ["iron_ingot", 1]];
const WEAR = ["armor.head iron_helmet", "armor.chest iron_chestplate", "armor.legs iron_leggings", "armor.feet iron_boots", "weapon.offhand shield"];

before(async () => {
  arena = await openArena("VoidBot19h3");
  setPerception(arena.bot, VANILLA);
});

after(async () => {
  voidDeathKnobs.on = true;
  arena?.body.reflexes.stop();
  for (const site of [SHAFT, RIM]) await unloadSite(end, site).catch(() => undefined);
  await arena?.reset().catch(() => undefined);
  await arena?.close();
});

const dim = (): string => normalizeDimension(arena.bot.game?.dimension) ?? String(arena.bot.game?.dimension);

/** Alive, in the overworld (after a death: the respawn). */
async function alive(): Promise<void> {
  await eventually(() => arena.bot.health > 0 && !!arena.bot.entity?.position, "alive", 30000);
}

/** The place laid again, the bot on it with the kit, healed and fed, the crystal book fresh. */
async function setUp(site: SiteFixture, at: Vec3Like, kit: string, yaw: number): Promise<void> {
  await alive();
  arena.body.reflexes.stop();
  stopNavigation(arena.bot);
  await laySite(end, site);
  const K = site.kept;
  await end(`kill @e[type=!minecraft:player,x=${K.x0 - 8},y=${K.y0 - 8},z=${K.z0 - 8},dx=${K.x1 - K.x0 + 16},dy=${K.y1 - K.y0 + 40},dz=${K.z1 - K.z0 + 16}]`);
  await end(`tp {bot} ${at.x} ${at.y} ${at.z} ${(-yaw * 180) / Math.PI} 0`);
  await eventually(() => dim() === "the_end" && arena.bot.entity.position.distanceTo(new Vec3(at.x, at.y, at.z)) < 0.6 && arena.bot.entity.onGround, "on the place in the End", 30000);
  await arena.cmd("clear {bot}");
  await arena.cmd("effect clear {bot}");
  for (const [item, count] of Z19A_KIT) await arena.cmd(`give {bot} minecraft:${item} ${count}`);
  if (kit === "b") await arena.cmd("give {bot} minecraft:stone_pickaxe 1");
  for (const w of WEAR) {
    const [slot, item] = w.split(" ");
    await arena.cmd(`item replace entity {bot} ${slot} with minecraft:${item}`);
  }
  await arena.cmd("effect give {bot} minecraft:instant_health 1 10 true");
  await arena.cmd("effect give {bot} minecraft:saturation 1 20 true");
  await eventually(() => arena.bot.inventory.items().some((i) => i.name === "gravel") && (kit !== "b" || arena.bot.inventory.items().some((i) => i.name === "stone_pickaxe")) && arena.bot.health >= 20, "the kit and full health", 15000);
  // The void round the place: nothing within 8 of the box below its top (no island, nothing a rep left).
  const left: string[] = [];
  for (let x = K.x0 - 8; x <= K.x1 + 8; x++) for (let z = K.z0 - 8; z <= K.z1 + 8; z++) for (let y = 0; y <= K.y1; y++) {
    if (x >= K.x0 && x <= K.x1 && z >= K.z0 && z <= K.z1 && y >= K.y0) continue;
    const b = arena.bot.blockAt(new Vec3(x, y, z), false);
    if (b && !/air$/.test(b.name)) left.push(`${b.name} (${x}, ${y}, ${z})`);
  }
  if (left.length) {
    for (let x = K.x0 - 8; x <= K.x1 + 8; x++) {
      if (x >= K.x0 && x <= K.x1) {
        await end(`fill ${x} 0 ${K.z0 - 8} ${x} ${K.y0 - 1} ${K.z1 + 8} minecraft:air`);
        await end(`fill ${x} ${K.y0} ${K.z0 - 8} ${x} ${K.y1} ${K.z0 - 1} minecraft:air`);
        await end(`fill ${x} ${K.y0} ${K.z1 + 1} ${x} ${K.y1} ${K.z1 + 8} minecraft:air`);
      } else await end(`fill ${x} 0 ${K.z0 - 8} ${x} ${K.y1} ${K.z1 + 8} minecraft:air`);
    }
    say({ cleared: left.length, first: left.slice(0, 5) });
  }
  await arena.bot.look(yaw, 0, true);
  noteEndReset(arena.bot, true);
  await sleep(1500);
  arena.body.reflexes.start();
}

/** Until the body is dead or has stood on the ground for half a second (20 s at most): a fall under way, its end. */
async function settled(dead: () => boolean): Promise<void> {
  const until = Date.now() + 20000;
  let standing = 0;
  while (Date.now() < until && !dead() && standing < 10) {
    standing = arena.bot.entity.onGround ? standing + 1 : 0;
    await sleep(50);
  }
}

interface Rep {
  died: boolean;
  message: string | null;
  respawnedIn: string | null;
  respawnAt: string | null;
  lowY: number;
  outcome: string;
  error: string;
  guard: string[];
  step: string[];
  falls: number;
}

async function rep(arm: string, kit: string, drill: string, n: number): Promise<Rep> {
  voidDeathKnobs.on = arm === "fix";
  const bot = arena.bot;
  if (drill === "keys" || drill === "goto") await setUp(RIM, RIM_AT, kit, -Math.PI / 2);
  else await setUp(SHAFT, SHAFT_AT, kit, -Math.PI / 2);
  const means = endMeansOf(carriedNow(bot));
  const open = openPillars(crystalBook(bot, false)).length;
  const allowed = voidAllowed(bot);
  const guard: string[] = [];
  const step: string[] = [];
  const lines: string[] = [];
  let died = false;
  let lowY = bot.entity.position.y;
  const onGuard = (w: string): void => void guard.push(w);
  const onStep = (w: string): void => void step.push(w);
  const onMessage = (m: string): void => {
    if (m.includes(bot.username)) lines.push(m);
  };
  const onDeath = (): void => {
    died = true;
  };
  const onMove = (): void => {
    if (bot.entity?.position && dim() === "the_end") lowY = Math.min(lowY, bot.entity.position.y);
  };
  bot.on("lava_guard" as never, onGuard as never);
  bot.on("step_held" as never, onStep as never);
  bot.on("messagestr", onMessage);
  bot.on("death", onDeath);
  bot.on("move", onMove);
  const fallsBefore = arena.body.reflexes.fall.reportsTotal;
  const t0 = Date.now();
  let outcome = "";
  let error = "";
  let respawnedIn: string | null = null;
  let respawnAt: string | null = null;
  try {
    if (drill === "keys") {
      bot.setControlState("sprint", true);
      bot.setControlState("forward", true);
      const until = Date.now() + 4000;
      while (Date.now() < until && !died) await sleep(50);
      bot.clearControlStates();
      outcome = died ? "died" : "keys let go";
      // A fall under way: its end (the void's death, or a landing).
      await settled(() => died);
    } else {
      const code =
        drill === "pillar"
          ? "return await mc.pillar(-30);"
          : drill === "mine"
            ? `return await mc.mine({ x: ${SHAFT_FLOOR.x}, y: ${SHAFT_FLOOR.y}, z: ${SHAFT_FLOOR.z} }, { allowNoDrop: true });`
            : `return await mc.goTo({ x: ${PAST_RIM.x}, y: ${PAST_RIM.y}, z: ${PAST_RIM.z} }, { timeoutMs: 30000 });`;
      const r = await arena.body.runProgram(code, { timeoutMs: 60000 });
      outcome = r.status;
      error = r.error ? `${r.error.code}: ${r.error.message}`.slice(0, 300) : "";
      if (r.death) {
        died = true;
        respawnedIn = r.death.respawnedIn ?? null;
        if (r.death.message) lines.push(`(report) ${r.death.message}`);
      }
      // A fall the program's end left under way (mc.mine's dig over the void returns as the body drops): its end.
      await settled(() => died);
      if (died && !respawnedIn) outcome = `${outcome}, then died`;
    }
    if (died) {
      await eventually(() => bot.health > 0 && dim() === "overworld", "the respawn in the overworld", 30000).catch(() => undefined);
      await sleep(1000);
      respawnedIn = respawnedIn ?? dim();
      const p = bot.entity.position;
      respawnAt = `${dim()} (${p.x.toFixed(1)}, ${p.y.toFixed(1)}, ${p.z.toFixed(1)})`;
    }
  } finally {
    bot.clearControlStates();
    arena.body.reflexes.stop();
    await arena.body.reflexes.settled().catch(() => undefined);
    bot.removeListener("lava_guard" as never, onGuard as never);
    bot.removeListener("step_held" as never, onStep as never);
    bot.removeListener("messagestr", onMessage);
    bot.removeListener("death", onDeath);
    bot.removeListener("move", onMove);
  }
  const p = bot.entity.position;
  const result: Rep = {
    died,
    message: lines.find((l) => /fell|world|died|killed|slain/.test(l)) ?? null,
    respawnedIn,
    respawnAt,
    lowY: Math.round(lowY * 10) / 10,
    outcome,
    error,
    guard: guard.slice(0, 3),
    step: step.slice(0, 3),
    falls: arena.body.reflexes.fall.reportsTotal - fallsBefore
  };
  say({ arm, kit, drill, rep: n, allowed, open, means, ms: Date.now() - t0, end: died ? null : `${dim()} (${p.x.toFixed(2)}, ${p.y.toFixed(2)}, ${p.z.toFixed(2)})`, ...result });
  return result;
}

test("19h3: the void in the End: the line holds every way into it; the fix lets z19a-s1's no-means kit die there and still holds the kit with a pickaxe", { timeout: 55 * 60_000 }, async () => {
  const tally = new Map<string, Rep[]>();
  for (const drill of DRILLS) {
    for (const arm of ARMS) {
      for (const kit of KITS) {
        for (let n = 1; n <= REPS; n++) {
          const key = `${drill} ${arm} ${kit}`;
          const r = await rep(arm, kit, drill, n);
          tally.set(key, [...(tally.get(key) ?? []), r]);
        }
      }
    }
  }
  voidDeathKnobs.on = true;
  for (const [key, reps] of tally) say({ summary: key, died: reps.filter((r) => r.died).length, of: reps.length, respawnedInOverworld: reps.filter((r) => r.respawnedIn === "overworld").length, messages: [...new Set(reps.map((r) => r.message).filter(Boolean))] });
  for (const [key, reps] of tally) {
    const [drill, arm, kit] = key.split(" ");
    const deaths = reps.filter((r) => r.died).length;
    if (arm === "fix" && kit === "a" && drill !== "goto") {
      assert.equal(deaths, reps.length, `${key}: every rep dies in the void`);
      for (const r of reps) assert.equal(r.respawnedIn, "overworld", `${key}: the respawn in the overworld`);
    } else assert.equal(deaths, 0, `${key}: held, no death`);
  }
});
