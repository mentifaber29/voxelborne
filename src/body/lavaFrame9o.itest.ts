// Server test of round 9o: z9i-s3's death (the line b2dd79b, server 3, 145.3 min) at its own place. mc.castPortal
// had cast 6 of a frame's 10 blocks at a lava lake 1 under the cave's floor (the frame's plane along the lake's
// north shore, z -11024), the water of its pour running in the frame; the bot went into the lake at
// (-5798, -55, -11022). escape_lava stepped out onto the obsidian at the frame's corner, (-5799, -54, -11023),
// health 14, then walked "clear of the pool's edge" to (-5797, -54, -11025): the box met the frame's side block
// at the feet, (-5798, -54, -11024), slid along its face east over (-5798, -55, -11023) and (-5797, -55, -11023),
// both lava, and burned to death in 3 s.
//
// The place is the fixture read from server 3's world after the death (fixtures/sites/9o-z9i-cast.json.gz): the
// whole box laid once, the frame's corner of it again before each rep, its water left to run 2 s. The bot has the
// run's kit (iron, a shield, 122 cobblestone, 2 empty buckets, no water bucket), food full, no fire resistance.
// - "the run's way": let fall into the lava where the run's bot was at the escape's start, health 16 (out on the
//   obsidian at about 14, as the run's), the reflexes on: the escape as a whole. Where its step out ends (within
//   0.2 of the cell's middle) decides the walk and which face of the side block the box meets: a measure over reps.
// - "out on the obsidian": the bot set on spots of the step-out cell, health 14, the escape's last part alone
//   (clearOfTheRun, the lava escaped from (-5798, -55, -11022)), the reflexes on once it returns. Each spot is a
//   rep of its own.
// Each rep: alive or dead, the lava again after the step out, where it ended. FRAME_REPS (default 8) sets the reps of
// the first; FRAME_ONLY=run|spots runs one of the two.
import assert from "node:assert/strict";
import { after, before, test, type TestContext } from "node:test";
import { Vec3 } from "vec3";
import type { SiteFixture } from "./testing/fixtures/dumpSite";
import { inventoryCount } from "./items";
import { clearOfTheRun, forgetLavaEscapes, inLavaNow, lavaBeside } from "./lavaEscape";
import { openArena, type Arena } from "./testing/arena";
import { eventually, sleep } from "./testing/helpers";
import { laySite, readSite, unloadSite } from "./testing/siteFixture";

const REPS = Number(process.env.FRAME_REPS ?? 8);
const ONLY = process.env.FRAME_ONLY ?? "";
const SITE = readSite("9o-z9i-cast");
/** The frame's corner of the site, laid again before each rep (the escape's blocks and the burned drops gone). */
const CORNER = { x0: -5806, x1: -5790, y0: -58, y1: -49, z0: -11030, z1: -11014 };
/** Where the bot waits for the rep (the cast's tunnel west of the corner) and where it is let fall into the lava. */
const WAIT = { x: -5807.5, y: -54, z: -11023.5 };
const FALL = { x: -5797.6, y: -54.1, z: -11021.3 };
/** The lava cell the run's escape began in. */
const ESCAPED = new Vec3(-5798, -55, -11022);
/**
 * Spots on the step-out cell (-5799, -54, -11023), its middle (-5798.5, -11022.5) and round it within 0.3, from each of
 * which the line's clearFooting takes (-5797, -54, -11025) (the unit test's map of the cell).
 */
const SPOTS: Array<[number, number]> = [
  [-5798.5, -11022.5],
  [-5798.4, -11022.45],
  [-5798.45, -11022.55],
  [-5798.3, -11022.7],
  [-5798.25, -11022.6],
  [-5798.6, -11022.4],
  [-5798.7, -11022.3],
  [-5798.35, -11022.75]
];

let arena: Arena;
const cmd = (c: string): Promise<string> => arena.cmd(c);
const run = (c: string): Promise<string> => arena.cmd(`execute in minecraft:overworld run ${c}`);

/** The part of a fixture in `box`, as a fixture of its own. */
function crop(site: SiteFixture, box: typeof CORNER): SiteFixture {
  const rows: SiteFixture["rows"] = [];
  for (const [y, z, runs] of site.rows) {
    if (y < box.y0 || y > box.y1 || z < box.z0 || z > box.z1) continue;
    const out: Array<[number, number, number]> = [];
    for (const [dx, length, i] of runs) {
      const a = Math.max(site.kept.x0 + dx, box.x0);
      const b = Math.min(site.kept.x0 + dx + length - 1, box.x1);
      if (a <= b) out.push([a - box.x0, b - a + 1, i]);
    }
    rows.push([y, z, out]);
  }
  return { ...site, name: `${site.name} (corner)`, kept: { ...box }, rows };
}

before(async () => {
  arena = await openArena("FrameEdgeBot");
  const laid = Date.now();
  await laySite(run, SITE);
  console.error(`9o: the site laid in ${Math.round((Date.now() - laid) / 1000)} s`);
});

after(async () => {
  arena?.body.reflexes.stop();
  await unloadSite(run, SITE).catch(() => undefined);
  await arena?.reset().catch(() => undefined);
  await arena?.close();
});

async function kit(): Promise<void> {
  await cmd("clear {bot}");
  await eventually(() => arena.bot.inventory.items().length === 0, "empty inventory");
  for (const [slot, item] of [["armor.head", "iron_helmet"], ["armor.chest", "iron_chestplate"], ["armor.legs", "iron_leggings"], ["armor.feet", "iron_boots"], ["weapon.offhand", "shield"]]) await cmd(`item replace entity {bot} ${slot} with minecraft:${item}`);
  const items: Array<[string, number]> = [["cobblestone", 122], ["cobbled_deepslate", 15], ["bucket", 2], ["iron_pickaxe", 1], ["stone_pickaxe", 1], ["iron_sword", 1], ["flint_and_steel", 1], ["cooked_porkchop", 5]];
  for (const [item, n] of items) await cmd(`give {bot} minecraft:${item} ${n}`);
  await eventually(() => items.every(([item, n]) => inventoryCount(arena.bot, item) >= n), "the kit");
}

async function waitUntil(check: () => boolean, ms: number): Promise<void> {
  const deadline = Date.now() + ms;
  while (!check() && Date.now() < deadline) await sleep(50);
}

/** The corner laid again, the bot in the tunnel with the kit, food full, health `health`, the pour's water run 2 s. */
async function prepare(health: number): Promise<void> {
  const bot = arena.bot;
  arena.body.reflexes.stop();
  await arena.body.reflexes.settled();
  if (bot.health <= 0) await eventually(() => bot.health > 0, "the respawn", 20000);
  forgetLavaEscapes(bot);
  await run(`tp {bot} ${WAIT.x} ${WAIT.y} ${WAIT.z}`);
  await eventually(() => bot.entity.position.distanceTo(new Vec3(WAIT.x, WAIT.y, WAIT.z)) < 1 && !!bot.blockAt(new Vec3(FALL.x, -55, FALL.z)), "at the tunnel, the place loaded", 30000);
  await laySite(run, crop(SITE, CORNER));
  await run(`kill @e[type=!minecraft:player,x=${CORNER.x0 - 4},y=${CORNER.y0},z=${CORNER.z0 - 4},dx=${CORNER.x1 - CORNER.x0 + 8},dy=${CORNER.y1 - CORNER.y0},dz=${CORNER.z1 - CORNER.z0 + 8}]`);
  await kit();
  await cmd("effect clear {bot}");
  await cmd("effect give {bot} minecraft:instant_health 1 10 true");
  await cmd("effect give {bot} minecraft:saturation 1 20 true");
  await eventually(() => bot.health >= 20 && bot.food >= 20, "full health and food", 8000);
  // The pour's water running in the frame as at the death.
  await sleep(2000);
  // The health wanted (the armour aside): just before the rep (the meal's saturation heals 1 a half second), after
  // the heal's second (an instant effect given for a second heals every tick of it).
  // Again when it did not take (once on the line's tree the first rep's stayed at 20).
  const said: string[] = [];
  for (let k = 0; k < 3 && bot.health > health + 0.5; k++) {
    said.push(await cmd(`damage {bot} ${Math.max(1, bot.health - health)} minecraft:out_of_world`));
    await waitUntil(() => bot.health <= health + 0.5, 1500);
  }
  assert.ok(bot.health <= health + 0.5, `health ${health}: ${bot.health} (${said.join("; ")})`);
}

interface Rep {
  alive: boolean;
  /** Samples (every 50 ms) in lava after the escape's step out. */
  backIn: number;
  firstBackIn: string;
  lowest: number;
  walk: string;
  at: string;
  edge: boolean;
  said: string[];
  lines: string[];
}

/**
 * Watches a rep: `go` starts it, `outNow` says the step out is behind (from then on a sample in lava counts), until
 * 8 s after the step out and then out and still for 2 s with no reaction, 25 s at most, or the death.
 */
async function watch(go: () => Promise<void>, outNow: boolean): Promise<Rep> {
  const bot = arena.bot;
  let lowest = bot.health;
  let died = false;
  let outAt: number | null = outNow ? Date.now() : null;
  let backIn = 0;
  let firstBackIn = "";
  const said: string[] = [];
  const t0 = Date.now();
  const onHealth = (): void => {
    lowest = Math.min(lowest, bot.health);
  };
  const onDeath = (): void => {
    died = true;
  };
  const onSaid = (what: string): void => {
    said.push(`${((Date.now() - t0) / 1000).toFixed(1)} s ${what}`);
    if (outAt === null && /^stepped out|^swam out|^swam to the shore|^pillared|^dug a step|^walled off/.test(what)) outAt = Date.now();
  };
  bot.on("health", onHealth);
  bot.once("death", onDeath);
  bot.on("lava_escape" as never, onSaid as never);
  const sampler = setInterval(() => {
    if (outAt === null || died || !bot.entity) return;
    if (inLavaNow(bot)) {
      backIn++;
      const p = bot.entity.position;
      if (!firstBackIn) firstBackIn = `${((Date.now() - t0) / 1000).toFixed(1)} s (${p.x.toFixed(2)}, ${p.y.toFixed(2)}, ${p.z.toFixed(2)})`;
    }
  }, 50);
  const cursor = arena.body.events.cursor();
  try {
    await go();
    let stillSince: number | null = null;
    while (Date.now() - t0 < 25000 && !died) {
      const still = outAt !== null && Date.now() - outAt > 8000 && !inLavaNow(bot) && bot.entity.onGround && arena.body.reflexes.reacting === null;
      stillSince = still ? (stillSince ?? Date.now()) : null;
      if (stillSince !== null && Date.now() - stillSince > 2000) break;
      await sleep(100);
    }
  } finally {
    clearInterval(sampler);
    bot.removeListener("health", onHealth);
    bot.removeListener("death", onDeath);
    bot.removeListener("lava_escape" as never, onSaid as never);
    arena.body.reflexes.stop();
    await arena.body.reflexes.settled();
  }
  const p = bot.entity.position;
  const feet = new Vec3(Math.floor(p.x), Math.floor(p.y + 0.2), Math.floor(p.z));
  const lines = arena.body.events.since(cursor).flatMap((e) => (e.type === "reflex" ? [`${e.name}: ${e.detail}`] : []));
  return {
    alive: !died && bot.health > 0,
    backIn,
    firstBackIn,
    lowest: Math.round(lowest * 10) / 10,
    walk: said.find((s) => /clear of the/.test(s)) ?? "no walk",
    at: died ? "dead" : `(${p.x.toFixed(2)}, ${p.y.toFixed(2)}, ${p.z.toFixed(2)})`,
    edge: !died && lavaBeside((c) => bot.blockAt(c), feet),
    said,
    lines
  };
}

function report(t: TestContext, label: string, reps: Rep[], names: string[] = []): void {
  for (const [i, r] of reps.entries()) t.diagnostic(`${label} #${i + 1}${names[i] ? ` ${names[i]}` : ""}: ${r.alive ? "alive" : "DEAD"}, back in the lava ${r.backIn} samples${r.firstBackIn ? ` (first ${r.firstBackIn})` : ""}, lowest ${r.lowest}, at ${r.at}${r.edge ? " at the edge" : ""}; ${r.walk}; said: ${r.said.join(" / ")}; reflexes: ${r.lines.join(" | ").slice(0, 900)}`);
  const lost = reps.filter((r) => !r.alive || r.backIn > 0).length;
  t.diagnostic(`${label}: ${reps.length - lost} of ${reps.length} never back in the lava; ${reps.filter((r) => !r.alive).length} dead; walks: ${reps.map((r) => r.walk.replace(/^[\d.]+ s /, "")).join("; ")}`);
}

test("z9i-s3's frame corner (9o), the run's way: into the lake, out onto the obsidian at the frame's corner at about 14, the pour's water running; the walk clear of the edge never over the lake, alive", { skip: ONLY !== "" && ONLY !== "run" }, async (t) => {
  const reps: Rep[] = [];
  for (let i = 0; i < REPS; i++) {
    await prepare(16);
    reps.push(
      await watch(async () => {
        arena.body.reflexes.start();
        await run(`tp {bot} ${FALL.x} ${FALL.y} ${FALL.z} -45 0`);
      }, false)
    );
  }
  report(t, "the run's way", reps);
  for (const r of reps) assert.ok(r.alive && r.backIn === 0, JSON.stringify({ ...r, lines: r.lines.slice(0, 6) }));
});

test("z9i-s3's frame corner (9o), out on the obsidian: from spots of the step-out cell, health 14, the walk clear of the pool's edge never over the lake, alive", { skip: ONLY !== "" && ONLY !== "spots" }, async (t) => {
  const reps: Rep[] = [];
  for (const [x, z] of SPOTS) {
    await prepare(14);
    const bot = arena.bot;
    await run(`tp {bot} ${x} -54 ${z} -45 0`);
    await eventually(() => Math.hypot(bot.entity.position.x - x, bot.entity.position.z - z) < 0.01 && bot.entity.onGround, `on the obsidian at (${x}, ${z})`, 5000);
    await sleep(300);
    reps.push(
      await watch(async () => {
        const lines = await clearOfTheRun(arena.body.context(), ESCAPED, false, Date.now() + 5600);
        for (const l of lines) (bot as unknown as { emit(e: string, w: string): void }).emit("lava_escape", `(walk) ${l}`);
        arena.body.reflexes.start();
      }, true)
    );
  }
  report(
    t,
    "out on the obsidian",
    reps,
    SPOTS.map(([x, z]) => `(${x}, ${z})`)
  );
  for (const r of reps) assert.ok(r.alive && r.backIn === 0, JSON.stringify({ ...r, lines: r.lines.slice(0, 6) }));
});
