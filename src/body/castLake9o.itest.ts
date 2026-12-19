// Server test of round 9o (a measurement): mc.castPortal at z9i-s3's lake (the line b2dd79b, server 3), where the
// run's second call (142.8 min) walked into the lake at (-5798, -55, -11022) after 150 s, at step 10 of the scheme
// (2 of its 6 pours made). The place is the fixture read from server 3's world after the death
// (fixtures/sites/9o-z9i-cast.json.gz), laid where it lies, then set back to before the call by the scheme
// (castPortal.ts's head; the run's frame: (0,0,0) at (-5798, -56, -11025), the lake +z, along -x, every one of its 6
// helper blocks where the dump has cobblestone): the lake's top whole again, the edge's 4 cells (1,0..3,1) at
// z -11024 but its west end (1,3,1) at (-5801, -55, -11024) (the cast's result, steps done, began "the edge made 4
// long": that one rock, the floor of the tunnel's last cell, dug and filled), and (2,1,1) (2,2,1), which the first
// water turned, and the five cells the buckets took; the frame's floor (1,1..2,0) the rock it was dug from; the water,
// the obsidian and the cobblestone over the lake's level air (the cave; the run's eight digs along the cave's west
// side for a stand are left dug). CAST9O_EDGE=four sets (1,3,1) lava too, CAST9O_EDGE=rock the whole edge rock (the
// round's first try: the shore one row further north than the run's). With CAST9O_START=run the call's own tunnel east (z -11024, x -5827 to -5804, two
// high) is rock again, the bot at the call's start (-5827.5, -54, -11022.5) facing east, the first call's tunnel north
// kept in its cast memory. By default (CAST9O_START=end) the bot starts at the tunnel's end facing the cave, the
// tunnel open: the cast's walks and pours at the lake alone; CAST9O_START=door at its last cell, (-5801, -54, -11024),
// where the run's tunnel stopped with the lake's edge ahead of its doorway (144.40).
// The run's kit (iron, a shield, a water bucket and a bucket, 128 cobblestone, the iron pickaxe 15 uses from
// broken, two stone pickaxes); fire resistance worn and the reflexes off, as castSite.itest: a touch of lava is
// counted (with where and the walk that led there), not a death. Peaceful (the cave's mobs). CAST9O_REPS (1). 12a: the
// kit's buckets are one water bucket (the owner's word); CAST_KIT=line gives the run's two (testing/castBuckets.ts).
import { after, before, test } from "node:test";
import { Vec3 } from "vec3";
import { castPortal } from "./castPortal";
import { castMemory, forgetCasts, noteWalked } from "./castMemory";
import { openArena, type Arena } from "./testing/arena";
import { eventually, sleep } from "./testing/helpers";
import { laySite, readSite, siteCells, unloadSite } from "./testing/siteFixture";
import { bucketsLeft, castBucketGives } from "./testing/castBuckets";

const REPS = Number(process.env.CAST9O_REPS ?? 1);
const START = ["run", "door"].includes(process.env.CAST9O_START ?? "") ? (process.env.CAST9O_START as "run" | "door") : "end";
const EDGE = process.env.CAST9O_EDGE === "rock" ? "rock" : process.env.CAST9O_EDGE === "four" ? "four" : "three";
const SITE = readSite("9o-z9i-cast");

let arena: Arena;
let difficulty = "easy";
const cmd = (c: string): Promise<string> => arena.cmd(c);
const run = (c: string): Promise<string> => arena.cmd(`execute in minecraft:overworld run ${c}`);

before(async () => {
  arena = await openArena("CastLakeBot");
  difficulty = /is (\w+)/.exec(await cmd("difficulty"))?.[1]?.toLowerCase() ?? "easy";
  await cmd("difficulty peaceful");
});

after(async () => {
  await cmd(`difficulty ${difficulty}`).catch(() => undefined);
  // The place as the death left it again, for the escape's test.
  await laySite(run, SITE).catch(() => undefined);
  await unloadSite(run, SITE).catch(() => undefined);
  await arena?.reset().catch(() => undefined);
  await arena?.close();
});

/** The commands that set the laid place back to before the call (see the head). */
function beforeTheCall(): string[] {
  const out: string[] = [];
  for (const { p, state } of siteCells(SITE)) {
    const near = p.x >= -5804 && p.x <= -5794 && p.z >= -11028 && p.z <= -11016 && p.y >= -57 && p.y <= -50;
    if (!near) continue;
    const name = state.replace(/\[.*$/, "");
    // The lake's top: still lava again where the buckets took it or the water turned it.
    const edge = EDGE !== "rock" && p.y === -55 && p.z === -11024 && p.x >= (EDGE === "four" ? -5801 : -5800) && p.x <= -5798;
    if ((p.y === -55 && p.z >= -11023 && (name === "minecraft:obsidian" || (name === "minecraft:lava" && !/level=0\]/.test(state)))) || edge) out.push(`setblock ${p.x} ${p.y} ${p.z} minecraft:lava`);
    // The frame's cells at the lake's level and under it: the shore's rock.
    else if (p.y <= -55 && /minecraft:(obsidian|water|cobblestone)/.test(name)) out.push(`setblock ${p.x} ${p.y} ${p.z} minecraft:deepslate`);
    // Over it: the cave.
    else if (p.y >= -54 && /minecraft:(obsidian|water|cobblestone)/.test(name)) out.push(`setblock ${p.x} ${p.y} ${p.z} minecraft:air`);
  }
  if (START === "run") out.push("fill -5827 -54 -11024 -5804 -53 -11024 minecraft:deepslate");
  return out;
}

test(`mc.castPortal at z9i-s3's lake (9o), from ${START === "run" ? "the call's start in the first call's tunnel" : START === "door" ? "the tunnel's last cell" : "the call's tunnel's end at the cave"}, the edge ${EDGE}: where the cast's walks touch the lava`, async (t) => {
  const bot = arena.bot;
  for (let i = 0; i < REPS; i++) {
    const laid = Date.now();
    await run(`tp {bot} -5835.5 -40 -11030.5`);
    await laySite(run, SITE);
    const edits = beforeTheCall();
    for (const c of edits) await run(c);
    await run(`kill @e[type=!minecraft:player,x=${SITE.kept.x0},y=${SITE.kept.y0},z=${SITE.kept.z0},dx=${SITE.kept.x1 - SITE.kept.x0},dy=${SITE.kept.y1 - SITE.kept.y0},dz=${SITE.kept.z1 - SITE.kept.z0}]`);
    forgetCasts(bot);
    await cmd("clear {bot}");
    for (const [slot, item] of [["armor.head", "iron_helmet"], ["armor.chest", "iron_chestplate"], ["armor.legs", "iron_leggings"], ["armor.feet", "iron_boots"], ["weapon.offhand", "shield"]]) await cmd(`item replace entity {bot} ${slot} with minecraft:${item}`);
    for (const g of [...castBucketGives([["water_bucket", 1], ["bucket", 1]]).map(([item, n]) => `${item} ${n}`), "flint_and_steel 1", "cobblestone 128", "gravel 13", "iron_pickaxe[damage=235] 1", "stone_pickaxe 2", "iron_sword 1", "cooked_porkchop 5", "cooked_rabbit 4", "crafting_table 1", "acacia_planks 22", "oak_log 1", "furnace 1", "coal 20"]) await cmd(`give {bot} minecraft:${g}`);
    const start = START === "run" ? { x: -5827.5, y: -54, z: -11022.5 } : START === "door" ? { x: -5800.5, y: -54, z: -11023.5 } : { x: -5804.5, y: -54, z: -11023.5 };
    await run(`tp {bot} ${start.x} ${start.y} ${start.z} -90 0`);
    await eventually(() => bot.entity.position.distanceTo(new Vec3(start.x, start.y, start.z)) < 1 && !!bot.blockAt(new Vec3(-5798, -55, -11022)), "at the start, the place loaded", 30000);
    await eventually(() => bot.entity.onGround, "on the ground", 10000);
    if (START === "run") {
      // The first call's tunnel north from (-5828, -54, -10959) to here, 64 blocks in legs of 24 (castFind's LEG).
      const m = castMemory(bot);
      for (let z = -10959; z >= -11023; z--) noteWalked(m, new Vec3(-5828, -54, z));
      for (const [z, n] of [[-10959, 24], [-10983, 24], [-11007, 16]]) m.legs.push({ from: new Vec3(-5828, -54, z), way: [0, -1], blocks: n, why: "no lava heard" });
    }
    await cmd("effect give {bot} minecraft:fire_resistance 900 0 true");
    await cmd("effect give {bot} minecraft:saturation 1 20 true");
    await sleep(1500);
    t.diagnostic(`rep ${i + 1}: laid and set back (${edits.length} edits) in ${Math.round((Date.now() - laid) / 1000)} s; the bot at (${start.x}, ${start.y}, ${start.z})`);
    // The walk's trace: the position, the held item and the keys every 100 ms; the 50 before each first touch of
    // lava are told, and the body's own lines (step_held, recentre_kept) as they come.
    const t0 = Date.now();
    const ring: string[] = [];
    const touches: string[] = [];
    let inLava = 0;
    let wasIn = false;
    const lines: string[] = [];
    const onLine = (kind: string) => (what: string): void => {
      if (lines.length < 80) lines.push(`${((Date.now() - t0) / 1000).toFixed(1)} s ${kind}: ${what}`);
    };
    const held = onLine("step_held");
    const kept = onLine("recentre_kept");
    bot.on("step_held" as never, held as never);
    bot.on("recentre_kept" as never, kept as never);
    const watch = setInterval(() => {
      const p = bot.entity.position;
      const c = bot.controlState;
      const keys = (["forward", "back", "left", "right", "jump", "sprint", "sneak"] as const).filter((k) => c[k]).join("+");
      ring.push(`${((Date.now() - t0) / 1000).toFixed(1)} (${p.x.toFixed(2)}, ${p.y.toFixed(2)}, ${p.z.toFixed(2)}) ${bot.heldItem?.name ?? "-"} ${keys}${bot.entity.onGround ? "" : " air"}`);
      if (ring.length > 50) ring.shift();
      const now = Boolean((bot.entity as unknown as { isInLava?: boolean }).isInLava);
      if (now) inLava++;
      if (now && !wasIn && touches.length < 4) touches.push(`touch ${touches.length + 1} at ${((Date.now() - t0) / 1000).toFixed(1)} s, (${p.x.toFixed(2)}, ${p.y.toFixed(2)}, ${p.z.toFixed(2)}); before it: ${ring.join(" | ")}`);
      wasIn = now;
    }, 100);
    let outcome = "";
    let trail: string[] = [];
    try {
      outcome = await castPortal(arena.body.context(), { maxSeconds: 420 }).then(
        (r) => `lit: ${JSON.stringify(r).slice(0, 600)}`,
        (e: unknown) => {
          const data = ((e as { data?: Record<string, unknown> }).data ?? {}) as Record<string, unknown>;
          trail = (data.trail as string[] | undefined) ?? [];
          return `error: ${e instanceof Error ? e.message : String(e)}`.slice(0, 900);
        }
      );
    } finally {
      clearInterval(watch);
      bot.removeListener("step_held" as never, held as never);
      bot.removeListener("recentre_kept" as never, kept as never);
    }
    const portal = bot.findBlocks({ matching: bot.registry.blocksByName.nether_portal.id, maxDistance: 24, count: 20 }).length;
    t.diagnostic(`rep ${i + 1}: ${outcome}; ${Math.round((Date.now() - t0) / 1000)} s; in lava ${inLava} samples (100 ms); ${portal} portal blocks; ${bucketsLeft(bot)}`);
    if (trail.length) t.diagnostic(`rep ${i + 1} trail: ${trail.join(" | ")}`);
    for (const x of touches) t.diagnostic(`rep ${i + 1} ${x}`);
    if (lines.length) t.diagnostic(`rep ${i + 1} body lines: ${lines.join(" | ")}`);
  }
});
