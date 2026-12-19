// Round 20e6 on the server (docs/phases/20e6.md): the owner's word on 20e4's questions 3 and 5 (2026-12-05): with neither a
// sword nor shears carried, no dig through a cobweb's outline (cobweb.ts cobwebKnobs.digPast, vanilla.ts webHeldDig) and no walk
// over a web (cobwebKnobs.overWebs, webWalks.ts keepWalksOffWebs), measured line against fix in the sky arena (easy, by day, no
// mob, the reflexes off: the dig or the walk alone). Arms (WEBWALK20E6_ARMS "line,fix", alternating rep by rep): `line` both knobs
// off (20e4's code), `fix` on. Kits (WEBWALK20E6_KITS "none,sword"): `none` an iron pickaxe held (slot 1), 64 cobblestone (slot 2);
// `sword` and an iron sword (slot 3). WEBWALK20E6_REPS reps of each (2). The cases (WEBWALK20E6 "dig,bridge,beside"):
//   dig     20e3's `sight` place (webDigs20e3.itest.ts): in stone, the bot in a cell (0, 3, 0), a cobweb at (1, 4, 0) before the
//           eyes, iron ore at (2, 4, 0) behind it (its west face the only one open, every line to it through the web); the dig as
//           the walks make it (mineflayer's bot.dig(block, true) through the dig patch, no line-of-sight dig before it).
//   bridge  two stone stands 3 high (x -7..-4 and 4..7, z -2..2, their tops at y 2), a gap of 7 between them, cobwebs at y 0 under
//           the whole gap (x -3..3, z -4..4: a bridge's block at y 2 has the web two under it), a walkway of stone at y 2 round
//           it (z 6, x -7..7) and the arena's floor at y -1; the bot on the west stand (-5, 3, 0); mc.goTo the east one
//           (5, 3, 0), range 0. The line's way bridges straight over the webs (nav.ts bridgeOverDropCost reads a web as air:
//           the floor 3 under the gap makes it no drop).
//   beside  the same with the webs beside the straight way only (x -3..3, z -4..-2 and 2..4): the column under the straight
//           bridge (z 0) open to the floor; a way where no web is under the move is still found.
// One MEASURE line a case: the outcome, the time, the dig's or the walk's figures (the ore, the webs left; reached, the blocks
// placed and those over a web, the plans with a move over a web (path_update read by webWalks.ts's moveOverWeb), the dig patch's
// refusals, the ticks in a web, the lowest feet).
//   MC_SERVER=8 npx tsx tools/coordinator/lockrun.ts 8 "20e6 web walks" --limit 60 -- npx tsx --test --test-concurrency=1 --test-force-exit src/body/webWalks20e6.itest.ts
import { after, before, test } from "node:test";
import { Vec3 } from "vec3";
import { cobwebKnobs } from "./cobweb";
import { stopNavigation } from "./nav";
import { OPEN, VANILLA, setPerception } from "./perception";
import { setReacting } from "./reacting";
import { openArena, type Arena } from "./testing/arena";
import { arenaHelpers, eventually, sleep } from "./testing/helpers";
import { moveOverWeb, type FallAt, type PlanMove } from "./webWalks";

const ONLY = (process.env.WEBWALK20E6 ?? "dig,bridge,beside").split(",").map((s) => s.trim()).filter(Boolean);
const ARMS = (process.env.WEBWALK20E6_ARMS ?? "line,fix").split(",").map((s) => s.trim()).filter(Boolean);
const KITS = (process.env.WEBWALK20E6_KITS ?? "none,sword").split(",").map((s) => s.trim()).filter(Boolean);
const REPS = Number(process.env.WEBWALK20E6_REPS ?? 2);
const WALK_MS = 40000;
const TAG = "webwalk20e6";

let arena: Arena;
const h = arenaHelpers(() => arena);
const r1 = (n: number): number => Math.round(n * 10) / 10;

function applyArm(arm: string): void {
  cobwebKnobs.digPast = arm === "fix";
  cobwebKnobs.overWebs = arm === "fix";
}

before(async () => {
  arena = await openArena("WebWalkBot20e6");
  setPerception(arena.bot, VANILLA);
  console.log(`WEBWALK20E6 difficulty: ${await arena.cmd("difficulty")}`);
});

after(async () => {
  applyArm("fix");
  if (arena) setPerception(arena.bot, OPEN);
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
}

const cell = (dx: number, dy: number, dz: number): Vec3 => new Vec3(arena.origin.x + dx, arena.origin.y + dy, arena.origin.z + dz);
const rel = (p: { x: number; y: number; z: number }): string => `(${p.x - arena.origin.x}, ${p.y - arena.origin.y}, ${p.z - arena.origin.z})`;

/** The kit: an iron pickaxe held (slot 1), 64 cobblestone (slot 2), with `sword` an iron sword (slot 3). */
async function kit(which: string): Promise<void> {
  const bot = arena.bot;
  await arena.cmd("item replace entity {bot} hotbar.0 with minecraft:iron_pickaxe");
  await arena.cmd("item replace entity {bot} hotbar.1 with minecraft:cobblestone 64");
  if (which === "sword") await arena.cmd("item replace entity {bot} hotbar.2 with minecraft:iron_sword");
  await eventually(() => bot.inventory.slots[36]?.name === "iron_pickaxe" && bot.inventory.slots[37]?.name === "cobblestone" && (which === "none" || bot.inventory.slots[38]?.name === "iron_sword"), "the kit", 8000);
  if (bot.quickBarSlot === 0) bot.setQuickBarSlot(1);
  bot.setQuickBarSlot(0);
}

/** A fill relative to the middle. */
async function fill(x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, block: string): Promise<void> {
  const o = arena.origin;
  await h.run(`fill ${o.x + x0} ${o.y + y0} ${o.z + z0} ${o.x + x1} ${o.y + y1} ${o.z + z1} minecraft:${block}`);
}

/** The bot to `feet` (relative), facing east, until the client has it there. */
async function putBot(feet: [number, number, number]): Promise<void> {
  const bot = arena.bot;
  const [x, y, z] = feet;
  await arena.cmd(`tp {bot} ${arena.origin.x + x + 0.5} ${arena.origin.y + y} ${arena.origin.z + z + 0.5} -90 0`);
  await eventually(() => Math.abs(bot.entity.position.x - (arena.origin.x + x + 0.5)) < 0.05 && Math.abs(bot.entity.position.y - (arena.origin.y + y)) < 0.05 && bot.entity.onGround, "in its cell", 8000);
  await sleep(500);
}

/** The place of a case laid; its webs (relative cells). */
async function setUp(name: string): Promise<Array<[number, number, number]>> {
  if (name === "dig") {
    await fill(-10, 0, -6, 10, 7, 6, "stone");
    for (const [x, y, z, b] of [[0, 3, 0, "air"], [0, 4, 0, "air"], [1, 4, 0, "cobweb"], [2, 4, 0, "iron_ore"]] as Array<[number, number, number, string]>) await fill(x, y, z, x, y, z, b);
    await eventually(() => arena.bot.blockAt(cell(2, 4, 0))?.name === "iron_ore" && arena.bot.blockAt(cell(1, 4, 0))?.name === "cobweb", "the case's blocks", 8000);
    await putBot([0, 3, 0]);
    return [[1, 4, 0]];
  }
  // bridge, beside: the two stands, the walkway, the webs.
  await fill(-7, 0, -2, -4, 2, 2, "stone");
  await fill(4, 0, -2, 7, 2, 2, "stone");
  await fill(-7, 2, 6, 7, 2, 6, "stone");
  await fill(-7, 0, 3, -4, 2, 6, "stone");
  await fill(4, 0, 3, 7, 2, 6, "stone");
  const webs: Array<[number, number, number]> = [];
  for (let x = -3; x <= 3; x++) for (let z = -4; z <= 4; z++) if (name === "bridge" || Math.abs(z) >= 2) webs.push([x, 0, z]);
  if (name === "bridge") await fill(-3, 0, -4, 3, 0, 4, "cobweb");
  else {
    await fill(-3, 0, -4, 3, 0, -2, "cobweb");
    await fill(-3, 0, 2, 3, 0, 4, "cobweb");
  }
  await eventually(() => arena.bot.blockAt(cell(3, 0, 4))?.name === "cobweb" && arena.bot.blockAt(cell(7, 2, 6))?.name === "stone", "the case's blocks", 8000);
  await putBot([-5, 3, 0]);
  return webs;
}

async function walkCase(name: string, arm: string, kitName: string, rep: number): Promise<void> {
  const bot = arena.bot;
  await quiet();
  await arena.reset();
  applyArm(arm);
  await kit(kitName);
  const webs = await setUp(name);
  const t0 = Date.now();
  const secs = (): string => ((Date.now() - t0) / 1000).toFixed(1);
  const held: string[] = [];
  const onHeld = (what: unknown): void => void held.push(`${secs()}s ${String(what).slice(0, 200)}`);
  bot.on("web_dig_held" as never, onHeld as never);
  // The plans read move by move (webWalks.ts moveOverWeb) and the ticks in a web, the lowest feet.
  const fallAt: FallAt = (x, y, z) => {
    const b = bot.blockAt(new Vec3(x, y, z));
    if (!b) return "stop";
    if (b.name === "cobweb") return "web";
    return b.boundingBox !== "empty" || b.name === "water" || b.name === "lava" ? "stop" : "open";
  };
  let plans = 0;
  let overPlans = 0;
  const overMoves: string[] = [];
  const onPath = (r: { path?: PlanMove[] }): void => {
    plans += 1;
    const p = bot.entity?.position;
    if (!p || !r.path) return;
    let prev: PlanMove = { x: Math.floor(p.x), y: Math.floor(p.y), z: Math.floor(p.z) };
    let over = false;
    for (const node of r.path) {
      // The plan's nodes as cells: the plugin moves a node to its cell's middle once planned (postProcessPath).
      const n: PlanMove = { ...node, x: Math.floor(node.x), y: Math.floor(node.y), z: Math.floor(node.z) };
      const web = moveOverWeb(fallAt, prev, n);
      if (web) {
        over = true;
        const tag = `${rel(prev)}->${rel(n)} over ${rel(web)}`;
        if (overMoves.length < 6 && !overMoves.includes(tag)) overMoves.push(tag);
      }
      prev = n;
    }
    if (over) overPlans += 1;
  };
  bot.on("path_update" as never, onPath as never);
  let webTicks = 0;
  let lowest = bot.entity.position.y;
  const onTick = (): void => {
    const p = bot.entity?.position;
    if (!p) return;
    lowest = Math.min(lowest, p.y);
    for (let y = Math.floor(p.y); y <= Math.floor(p.y + 1.79); y++) if (bot.blockAt(new Vec3(Math.floor(p.x), y, Math.floor(p.z)))?.name === "cobweb") {
      webTicks += 1;
      break;
    }
  };
  bot.on("physicsTick", onTick);
  let outcome = "";
  let figures: Record<string, unknown> = {};
  try {
    if (name === "dig") {
      const ore = bot.blockAt(cell(2, 4, 0));
      try {
        await Promise.race([bot.dig(ore!, true), sleep(30000).then(() => Promise.reject(new Error("no end in 30 s")))]);
        outcome = "dug";
      } catch (error) {
        outcome = `refused: ${error instanceof Error ? error.message.slice(0, 300) : String(error)}`;
        bot.stopDigging();
      }
      figures = { ore: bot.blockAt(cell(2, 4, 0))?.name ?? "?" };
    } else {
      const goal = cell(5, 3, 0);
      const r = await arena.body.runProgram(`await mc.goTo({x:${goal.x},y:${goal.y},z:${goal.z}},{range:0,timeoutMs:${WALK_MS}}); return mc.observe().position;`, { timeoutMs: WALK_MS + 5000 });
      const err = (r as { error?: { code?: string; message?: string } }).error;
      outcome = `${r.status}${err ? ` ${err.code ?? ""}: ${String(err.message).slice(0, 300)}` : ""}`;
      const o = arena.origin;
      const placed: string[] = [];
      const placedOverWeb: string[] = [];
      for (let x = -3; x <= 3; x++)
        for (let y = 1; y <= 4; y++)
          for (let z = -5; z <= 5; z++) {
            if (bot.blockAt(cell(x, y, z))?.name !== "cobblestone") continue;
            placed.push(`${x},${y},${z}`);
            if (webs.some(([wx, , wz]) => wx === x && wz === z)) placedOverWeb.push(`${x},${y},${z}`);
          }
      const at = bot.entity.position;
      figures = { reached: Math.abs(at.x - (o.x + 5.5)) < 0.8 && Math.abs(at.z - (o.z + 0.5)) < 0.8 && Math.abs(at.y - (o.y + 3)) < 0.6, end: rel(at.floored()), placed: placed.length, placedOverWeb, plans, overPlans, overMoves };
    }
  } finally {
    bot.removeListener("web_dig_held" as never, onHeld as never);
    bot.removeListener("path_update" as never, onPath as never);
    bot.removeListener("physicsTick", onTick);
  }
  const left = webs.filter(([x, y, z]) => bot.blockAt(cell(x, y, z))?.name === "cobweb").length;
  const data = { outcome, seconds: r1((Date.now() - t0) / 1000), websLaid: webs.length, websLeft: left, digsHeld: held, webTicks, lowest: r1(lowest - arena.origin.y), ...figures };
  console.log(`MEASURE ${TAG} ${name} ${kitName} ${arm} ${rep} ${JSON.stringify(data)}`);
}

for (const name of ONLY) {
  for (const kitName of KITS) {
    for (let rep = 1; rep <= REPS; rep++) {
      for (const arm of ARMS) {
        test(`web walks 20e6 ${name} ${kitName} ${arm} ${rep}: no dig through a web's outline, no walk over a web, with no cutter`, { timeout: 120_000 }, async () => {
          await walkCase(name, arm, kitName, rep);
        });
      }
    }
  }
}
