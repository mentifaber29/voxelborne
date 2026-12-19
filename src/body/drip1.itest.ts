// Round drip1 on the server (docs/phases/drip1.md): pc2-04 (z1-complete-minecraft, 2026-12-16, vanilla perception) at two places
// read from its recording (replaySite.ts), each laid at its own coordinates in the test server's overworld, and stalagmites in
// the sky arena.
// Arms (DRIP1_ARMS, a comma list; the case's default below), alternating rep by rep on the same server:
//   line   dripstone.ts dripstoneKnobs.shape off and shield.ts plainQuietKnobs.others off (the code before the round);
//   fix    both on;
//   shape  the shape on, the window's quiet rule off (the line of part 1 with part 2's fix in it).
// Cases (DRIP1_CASES, a comma list, "probe,site,pocket,ledge" by default; DRIP1_REPS the reps of each arm, 3):
//   probe   12 stalagmites 3 high (base, frustum, tip) on the arena's stone floor, the bot walked into each with the forward key
//           alone (1.5 s, no sprint) from the east along x and from the south along z, its box across the stalagmite's middle
//           as the game has it: where it stopped against the box the game has (dripstone.ts dripShapes) and how often the
//           server put it back (a position packet). Arms line,fix.
//   site    pc2-04's stand at 3484 s (fixture drip1-pc2-04-stall, the recording at 3483 s): the bot at (544.58, 6, 401.46),
//           the model's mc.mine of the iron ore at (543, 8, 409) as its program had it (12.6 s, "no progress for 12 s at
//           (544.3, 7, 404.6)", 197 position packets). The program's limit 60 s, the standstill watch on. Arms line,fix.
//   pocket  pc2-04's death (fixture drip1-pc2-04-pocket, the recording at 3660 s): the bot in the stalagmite pocket at (533.70, 6,
//           406.29) at the run's 66.3 s before the death: health 18.4, food 17, iron armour, a shield, a worn stone sword; the
//           three zombies where the recording has them then (one on the ledge at (535.17, 7, 406.76) that never swung in the
//           run, one at (535.17, 7, 406.14) beside it, one at (533.27, 7, 406.80) on the dripstone block's edge); the reflexes
//           on, 60 s. Arms shape,fix.
//   ledge   the same, the zombie on the ledge held where the recording has it (NoAI: in the run it stood there from 65.4 s before
//           the death to the death and never swung), the other two free. Ends when those two are dead, the bot is, or at 60 s.
//           Arms shape,fix.
// One MEASURE line a rep. Needs a test server: DRIP1_CASES=probe npm run test:file -- src/body/drip1.itest.ts (DRIP1_ARMS too).
import { after, before, test } from "node:test";
import { Vec3 } from "vec3";
import { stopHits, watchHits } from "../eval/hits";
import { forgetCaution } from "./caution";
import { dripShapes, dripstoneKnobs } from "./dripstone";
import { stopNavigation } from "./nav";
import { OPEN, VANILLA, setPerception } from "./perception";
import { setReacting } from "./reacting";
import { plainQuietKnobs, readyShield } from "./shield";
import { openArena, type Arena } from "./testing/arena";
import type { SiteFixture } from "./testing/fixtures/dumpSite";
import { arenaHelpers, eventually, sleep } from "./testing/helpers";
import { laySite, patchSite, readSite, unloadSite } from "./testing/siteFixture";

const ONLY = (process.env.DRIP1_CASES ?? "probe,site,pocket,ledge").split(",").map((s) => s.trim()).filter(Boolean);
const REPS = Number(process.env.DRIP1_REPS ?? 3);
const ARMS_OF = (fallback: string): string[] => (process.env.DRIP1_ARMS ?? fallback).split(",").map((s) => s.trim()).filter(Boolean);
const TAG = "drip1";

let arena: Arena;
const h = arenaHelpers(() => arena);
let deaths = 0;
const r2 = (n: number): number => Math.round(n * 100) / 100;
const ow = (c: string): Promise<string> => arena.cmd(`execute in minecraft:overworld run ${c}`);

function setArm(arm: string): void {
  dripstoneKnobs.shape = arm === "fix" || arm === "shape";
  plainQuietKnobs.others = arm === "fix";
}

function result(arm: string, name: string, rep: number, data: Record<string, unknown>): void {
  console.log(`MEASURE ${TAG} ${arm} ${name} ${rep} ${JSON.stringify(data)}`);
}

before(async () => {
  arena = await openArena("DripBot1");
  arena.bot.on("death", () => {
    deaths += 1;
  });
  setPerception(arena.bot, VANILLA);
  await arena.cmd("gamerule spawn_mobs false");
});

after(async () => {
  setArm("fix");
  arena?.body.reflexes.stop();
  if (arena) stopHits(arena.bot);
  if (arena) setPerception(arena.bot, OPEN);
  await arena?.cmd("gamerule spawn_mobs true").catch(() => undefined);
  for (const s of [STALL, POCKET]) {
    const K = s.kept;
    await ow(`kill @e[type=!minecraft:player,x=${K.x0 - 8},y=${K.y0 - 8},z=${K.z0 - 8},dx=${K.x1 - K.x0 + 16},dy=${K.y1 - K.y0 + 16},dz=${K.z1 - K.z0 + 16}]`).catch(() => undefined);
    await unloadSite((c) => arena.cmd(c), s).catch(() => undefined);
  }
  await arena?.cmd("tp {bot} 8200.5 200 8200.5").catch(() => undefined);
  await sleep(1500);
  await arena?.reset().catch(() => undefined);
  await arena?.close();
});

async function quiet(): Promise<void> {
  const bot = arena.bot;
  arena.body.reflexes.stop();
  await arena.body.reflexes.settled();
  setReacting(bot, null);
  stopNavigation(bot);
  bot.clearControlStates();
  if (bot.health <= 0 || !bot.entity) await eventually(() => bot.health > 0 && !!bot.entity, "respawned", 20000).catch(() => undefined);
}

/** The server's corrections of the bot's place (position packets) while `f` runs. */
async function counting<T>(f: () => Promise<T>): Promise<{ value: T; corrections: number }> {
  let n = 0;
  const client = (arena.bot as unknown as { _client: { on(e: string, f: () => void): void; removeListener(e: string, f: () => void): void } })._client;
  const count = (): void => {
    n++;
  };
  client.on("position", count);
  try {
    const value = await f();
    return { value, corrections: n };
  } finally {
    client.removeListener("position", count);
  }
}

const DRIP = (thickness: string): string => `minecraft:pointed_dripstone[thickness=${thickness},vertical_direction=up,waterlogged=false]`;
// eslint-disable-next-line @typescript-eslint/no-require-imports
const BlockFor = require("prismarine-block")("1.21.11");
const BASE_DATA = BlockFor.fromString(DRIP("base"), 0).shapes as number[][];

for (const arm of ARMS_OF("line,fix")) {
  test(`drip1 probe ${arm}: the bot walked into single stalagmites, where it stops and whether the server puts it back`, { skip: !ONLY.includes("probe"), timeout: 1_800_000 }, async () => {
    setArm(arm);
    const bot = arena.bot;
    const o = arena.origin;
    const cells: Array<{ x: number; y: number; z: number }> = [];
    for (const dx of [-9, -5, -1, 3, 7, 10]) for (const dz of [-8, 6]) cells.push({ x: o.x + dx, y: o.y, z: o.z + dz });
    for (let rep = 1; rep <= REPS; rep++) {
      await quiet();
      await arena.reset();
      for (const c of cells) {
        await arena.cmd(`setblock ${c.x} ${c.y} ${c.z} ${DRIP("base")}`);
        await arena.cmd(`setblock ${c.x} ${c.y + 1} ${c.z} ${DRIP("frustum")}`);
        await arena.cmd(`setblock ${c.x} ${c.y + 2} ${c.z} ${DRIP("tip")}`);
      }
      await eventually(() => cells.every((c) => bot.blockAt(new Vec3(c.x, c.y + 2, c.z))?.name === "pointed_dripstone"), "the stalagmites at the client", 8000);
      let met = 0;
      let pushedBack = 0;
      let corrections = 0;
      const misses: number[] = [];
      for (const c of cells) {
        const box = dripShapes(BASE_DATA, c.x, c.z)[0];
        for (const along of ["x", "z"] as const) {
          // From the east along x (facing -x: the game's yaw 90) or from the south along z (facing -z: yaw 180), the box across the
          // middle of the stalagmite's box as the game has it: there the data's box ends 0 to 0.25 short of the game's.
          const mid = along === "x" ? c.z + (box[2] + box[5]) / 2 : c.x + (box[0] + box[3]) / 2;
          const start = along === "x" ? { x: c.x + 2.3, z: mid } : { x: mid, z: c.z + 2.3 };
          await arena.cmd(`tp {bot} ${start.x} ${o.y} ${start.z} ${along === "x" ? 90 : 180} 0`);
          await eventually(() => Math.abs(bot.entity.position.x - start.x) < 0.01 && Math.abs(bot.entity.position.z - start.z) < 0.01 && bot.entity.onGround, "at the start", 5000);
          await sleep(300);
          await bot.look(along === "x" ? Math.PI / 2 : 0, 0, true);
          const { corrections: n } = await counting(async () => {
            bot.setControlState("forward", true);
            await sleep(1500);
            bot.setControlState("forward", false);
            await sleep(700);
          });
          const face = along === "x" ? c.x + box[3] + 0.3 : c.z + box[5] + 0.3;
          const stop = along === "x" ? bot.entity.position.x : bot.entity.position.z;
          misses.push(r2(stop - face));
          if (Math.abs(stop - face) < 0.02) met++;
          if (n > 0) pushedBack++;
          corrections += n;
        }
      }
      result(arm, "probe", rep, { approaches: cells.length * 2, metTheBox: met, pushedBack, corrections, stopMinusFace: misses });
    }
  });
}

// --- The two places of pc2-04.

const STALL = readSite("drip1-pc2-04-stall");
const POCKET = readSite("drip1-pc2-04-pocket");
const laid = new Set<string>();

/** The place as `site` has it: laid once whole, then put back cell by cell; no mob or item in it. */
async function placeBack(site: SiteFixture, at: { x: number; y: number; z: number }): Promise<void> {
  const bot = arena.bot;
  const K = site.kept;
  const area = `x=${K.x0 - 8},y=${K.y0 - 8},z=${K.z0 - 8},dx=${K.x1 - K.x0 + 16},dy=${K.y1 - K.y0 + 16},dz=${K.z1 - K.z0 + 16}`;
  await ow(`tp {bot} ${at.x} ${K.y1 + 40} ${at.z} 0 0`);
  await eventually(() => bot.game?.dimension?.includes("overworld") === true && bot.blockAt(new Vec3(K.x0, K.y0, K.z0)) !== null && bot.blockAt(new Vec3(K.x1, K.y1, K.z1)) !== null, "the box seen", 120000);
  const name = site.name ?? String(K.x0);
  if (!laid.has(name)) {
    await laySite(ow, site);
    laid.add(name);
    await sleep(2500);
  }
  await ow(`kill @e[type=!minecraft:player,${area}]`);
  await patchSite(ow, site, (p) => bot.blockAt(p));
  await ow(`kill @e[type=!minecraft:player,${area}]`);
}

/** pc2-04's kit (as near as the trace says): iron armour, the shield in the off hand, a worn stone sword, pickaxes, meals. */
async function kit(at: { x: number; y: number; z: number }, yaw: number, health: number, food: number): Promise<void> {
  const bot = arena.bot;
  await ow(`tp {bot} ${at.x} ${at.y} ${at.z} ${yaw} 0`);
  await eventually(() => bot.entity.onGround && Math.abs(bot.entity.position.x - at.x) < 0.1 && Math.abs(bot.entity.position.z - at.z) < 0.1, "at the start", 10000);
  await arena.cmd("clear {bot}");
  for (const [slot, item] of [["head", "iron_helmet[damage=22]"], ["chest", "iron_chestplate[damage=20]"], ["legs", "iron_leggings[damage=22]"], ["feet", "iron_boots[damage=22]"]] as const) {
    await arena.cmd(`item replace entity {bot} armor.${slot} with minecraft:${item}`);
  }
  await arena.cmd("give {bot} minecraft:stone_sword[damage=111]");
  await arena.cmd("give {bot} minecraft:stone_pickaxe[damage=40]");
  await arena.cmd("give {bot} minecraft:stone_pickaxe[damage=90]");
  await h.give("cooked_beef", 24);
  await h.give("cobblestone", 64);
  await h.give("torch", 16);
  await arena.cmd("item replace entity {bot} weapon.offhand with minecraft:shield");
  await readyShield(bot).catch(() => false);
  await eventually(() => bot.inventory.slots[45]?.name === "shield" && bot.inventory.items().some((i) => i.name === "stone_sword"), "the kit on", 10000);
  const sword = bot.inventory.items().find((i) => i.name === "stone_sword");
  if (sword) await bot.equip(sword, "hand").catch(() => undefined);
  await arena.cmd("effect clear {bot}");
  await arena.cmd("effect give {bot} minecraft:instant_health 1 10 true");
  await arena.cmd("effect give {bot} minecraft:hunger 4 255 true");
  await eventually(() => bot.food <= food, "food down", 15000).catch(() => undefined);
  await arena.cmd("effect clear {bot} minecraft:hunger");
  await arena.cmd("effect give {bot} minecraft:instant_health 1 10 true");
  await eventually(() => bot.health >= 19.9, "full health", 8000).catch(() => undefined);
  await sleep(1200);
  for (let attempt = 0; attempt < 3 && bot.health > health + 0.3; attempt++) {
    await arena.cmd(`damage {bot} ${Math.max(0.5, bot.health - health)} minecraft:magic`);
    await eventually(() => bot.health <= health + 0.3, `health ${health}`, 3000).catch(() => undefined);
    if (bot.health > health + 0.3) await sleep(600);
  }
  forgetCaution(bot);
  await ow(`tp {bot} ${at.x} ${at.y} ${at.z} ${yaw} 0`);
  await sleep(300);
}

/** Where the bot stood at 3483.0 s of the recording, before the program (it walked from there at 3484). */
const STALL_START = { x: 544.577, y: 6, z: 401.462 };

for (let rep = 1; rep <= REPS; rep++) {
  for (const arm of ARMS_OF("line,fix")) {
    test(`drip1 site ${arm} ${rep}: pc2-04's mc.mine of the iron ore at (543, 8, 409) from its stand of 3484 s`, { skip: !ONLY.includes("site"), timeout: 400_000 }, async () => {
      setArm(arm);
      const bot = arena.bot;
      await quiet();
      await placeBack(STALL, STALL_START);
      await arena.cmd("time set 1000");
      await kit(STALL_START, 0, 20, 20);
      const t0 = Date.now();
      const code = 'const r = await mc.mine({ x: 543, y: 8, z: 409 });\nreturn { ok: true };';
      const { value: r, corrections } = await counting(() => arena.body.runProgram(code, { timeoutMs: 60000, standstill: true }).catch((e: unknown) => ({ status: "threw", error: { message: String(e) }, logs: [] }) as never));
      const res = r as { status: string; error?: { message?: string } };
      const seconds = (Date.now() - t0) / 1000;
      await quiet();
      const p = bot.entity.position;
      const ore = bot.blockAt(new Vec3(543, 8, 409))?.name;
      const dug = bot.blockAt(new Vec3(543, 7, 404))?.name;
      result(arm, "site", rep, { status: res.status, error: (res.error?.message ?? "").slice(0, 160), seconds: r2(seconds), corrections, oreThere: ore, stalagmiteAt_543_7_404: dug, end: { x: r2(p.x), y: r2(p.y), z: r2(p.z) } });
    });
  }
}

/** The bot's place and the zombies' at 66.3 s before pc2-04's death (the recording's 3665.3 s), the defend's start. */
const POCKET_BOT = { x: 533.7, y: 6, z: 406.29 };
const POCKET_ZOMBIES: Array<[number, number, number, string]> = [
  [535.17, 7, 406.76, "ledge"],
  [535.17, 7, 406.14, "beside"],
  [533.27, 7, 406.8, "edge"]
];

for (const kase of ["pocket", "ledge"] as const) for (let rep = 1; rep <= REPS; rep++) {
  for (const arm of ARMS_OF("shape,fix")) {
    const held = kase === "ledge" ? ", the one on the ledge held" : "";
    test(`drip1 ${kase} ${arm} ${rep}: pc2-04's last 66 s in the stalagmite pocket, three zombies${held}, the reflexes on`, { skip: !ONLY.includes(kase), timeout: 400_000 }, async () => {
      setArm(arm);
      const bot = arena.bot;
      await quiet();
      await placeBack(POCKET, POCKET_BOT);
      await arena.cmd("time set 1000");
      await kit(POCKET_BOT, 0, 18.4, 17);
      const K = POCKET.kept;
      const area = `x=${K.x0 - 8},y=${K.y0 - 8},z=${K.z0 - 8},dx=${K.x1 - K.x0 + 16},dy=${K.y1 - K.y0 + 16},dz=${K.z1 - K.z0 + 16}`;
      for (const [x, y, z, tag] of POCKET_ZOMBIES) {
        const still = kase === "ledge" && tag === "ledge" ? "NoAI:1b," : "";
        const out = await ow(`summon minecraft:zombie ${x} ${y} ${z} {${still}PersistenceRequired:1b,CanPickUpLoot:0b,IsBaby:0b,Tags:["drip1","${tag}"]}`);
        if (!/Summoned/.test(out)) throw new Error(out);
      }
      for (const slot of ["armor.head", "armor.chest", "armor.legs", "armor.feet", "weapon.mainhand", "weapon.offhand"]) await ow(`item replace entity @e[tag=drip1] ${slot} with minecraft:air`);
      await eventually(() => Object.values(bot.entities).filter((e) => e.name === "zombie").length >= 3, "the zombies at the client", 8000);
      const ids = new Map<number, string>();
      for (const e of Object.values(bot.entities)) {
        if (e.name !== "zombie") continue;
        const near = POCKET_ZOMBIES.map(([x, y, z, tag]) => ({ tag, d: Math.hypot(e.position.x - x, e.position.y - y, e.position.z - z) })).sort((a, b) => a.d - b.d)[0];
        ids.set(e.id, near.tag);
      }
      // The measures: strikes (bot.attack), blows taken, swings of each zombie, the zombies dead, the health, the reactions.
      const reactions: string[] = [];
      const onStart = (d: { name: string; why?: string }): void => void reactions.push(`${((Date.now() - t0) / 1000).toFixed(1)} ${d.name} h ${bot.health.toFixed(1)}`);
      const ends: string[] = [];
      const onEnd = (d: { name: string; outcome?: string }): void => void ends.push(`${((Date.now() - t0) / 1000).toFixed(1)} ${d.name} -> ${String(d.outcome ?? "").slice(0, 100)}`);
      const swings: Record<string, number> = {};
      const onSwing = (e: { id: number }): void => {
        const tag = ids.get(e.id);
        if (tag) swings[tag] = (swings[tag] ?? 0) + 1;
      };
      const dead: string[] = [];
      const onDead = (e: { id: number }): void => {
        const tag = ids.get(e.id);
        if (tag && !dead.includes(tag)) dead.push(`${tag}@${((Date.now() - t0) / 1000).toFixed(1)}`);
      };
      const hurts = { blows: 0, damage: 0 };
      watchHits(bot, (type, data) => {
        if (type !== "hurt" || !data) return;
        const d = data as { damage: string; health: [number, number] };
        if (d.damage !== "mob_attack") return;
        hurts.blows += 1;
        hurts.damage += Math.max(0, d.health[0] - d.health[1]);
      });
      let strikes = 0;
      const attack = bot.attack.bind(bot);
      bot.attack = ((target: never, ...rest: never[]) => {
        strikes += 1;
        return (attack as (...a: unknown[]) => unknown)(target, ...rest);
      }) as typeof bot.attack;
      bot.on("reaction_start" as never, onStart as never);
      bot.on("reaction_end" as never, onEnd as never);
      bot.on("entitySwingArm" as never, onSwing as never);
      bot.on("entityDead" as never, onDead as never);
      const startHealth = bot.health;
      const startFood = bot.food;
      let lowest = bot.health;
      const onTick = (): void => {
        lowest = Math.min(lowest, bot.health);
      };
      bot.on("physicsTick", onTick);
      const deaths0 = deaths;
      const t0 = Date.now();
      try {
        arena.body.reflexes.start();
        const done = (): boolean => (kase === "ledge" ? ["edge", "beside"].every((t) => dead.some((d) => d.startsWith(`${t}@`))) : dead.length >= 3);
        while (Date.now() - t0 < 60_000 && deaths === deaths0 && !done()) await sleep(250);
      } finally {
        bot.removeListener("physicsTick", onTick);
        bot.attack = attack;
        stopHits(bot);
        for (const [ev, f] of [["reaction_start", onStart], ["reaction_end", onEnd], ["entitySwingArm", onSwing], ["entityDead", onDead]] as const) bot.removeListener(ev as never, f as never);
        arena.body.interrupt("the rep's end");
        await quiet();
      }
      const died = deaths > deaths0;
      result(arm, kase, rep, {
        alive: !died,
        food: startFood,
        seconds: r2((Date.now() - t0) / 1000),
        health: { start: r2(startHealth), lowest: died ? 0 : r2(lowest), end: died ? 0 : r2(bot.health) },
        zombiesDead: dead,
        strikes,
        blows: hurts.blows,
        lost: r2(hurts.damage),
        swings,
        reactions: reactions.slice(0, 14),
        ends: ends.slice(0, 14)
      });
      if (died) await eventually(() => bot.health > 0, "respawned", 20000).catch(() => undefined);
      await ow(`kill @e[type=!minecraft:player,${area}]`).catch(() => undefined);
    });
  }
}
