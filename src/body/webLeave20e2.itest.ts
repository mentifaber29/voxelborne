// Round 20e2 on the server (docs/phases/20e2.md): the owner's word of 2026-12-04 on 20e's questions 2 to 4, measured
// line against fix in the sky arena (server 1, easy, by day, no mob). Arms (WEB20E2_ARMS "line,fix", alternating rep by rep):
// `line` 20e's code as merged (cobwebKnobs.shears, .walkOut, .mineCutter and .bareHand off; 20e's knobs on), `fix` the round's knobs on.
// Kits (WEB20E2_KITS "none,shears"): `none` a stone pickaxe held (slot 1) and 16 cobblestone (slot 2), no sword; `shears` the
// same and shears in slot 3. WEB20E2_REPS reps of each arm (2). WEB20E2 the cases (a comma list, default "floor,air,pit,walk,mine"):
//   floor  the bot standing on the floor in a column of two cobwebs (its feet's and its head's cells), open ground round it; no
//          program, the reflexes on: the time to the box out of every web (WEB20E2_FLOOR_MS 12 s at most).
//   air    a block of cobwebs 3 by 3 by 3 on the floor, the bot put into its middle 1.2 over the floor (in the air in the webs, as
//          the corridor's webs of z20a-s1 held the box): the time to out (WEB20E2_AIR_MS 30 s at most).
//   pit    a pit one cell across and two deep in stone with a cobweb in both its cells, the bot on its floor (no stand clear of
//          webs within reach on foot: the hand's case): the time to out, the pickaxe's uses (WEB20E2_PIT_MS 55 s at most).
//   walk   the floor case's column, the "model's" mc.goTo 6 east (no reaction wanted while the walk carries the box out): the
//          time to there, the reactions (a program a reaction interrupted: the reaction watched to the box out).
//   mine   no web round the bot; the "model's" mc.mine of a cobweb set 2 east on the floor (reflexes off), and mc.collect
//          ("cobweb") of it: the outcome, its error, its time, the web gone or not, what was gained, the pickaxe's uses.
// One MEASURE line a rep.
//   MC_SERVER=1 npx tsx tools/coordinator/lockrun.ts 1 "20e2 webs" --limit 40 -- npx tsx --test --test-concurrency=1 --test-force-exit src/body/webLeave20e2.itest.ts
import { after, before, test } from "node:test";
import { Vec3 } from "vec3";
import { cobwebKnobs } from "./cobweb";
import { stopNavigation } from "./nav";
import { OPEN, VANILLA, setPerception } from "./perception";
import { setReacting } from "./reacting";
import { openArena, type Arena } from "./testing/arena";
import { arenaHelpers, eventually, sleep } from "./testing/helpers";

const ONLY = (process.env.WEB20E2 ?? "floor,air,pit,walk,mine").split(",").map((s) => s.trim()).filter(Boolean);
const ARMS = (process.env.WEB20E2_ARMS ?? "line,fix").split(",").map((s) => s.trim()).filter(Boolean);
const KITS = (process.env.WEB20E2_KITS ?? "none,shears").split(",").map((s) => s.trim()).filter(Boolean);
const REPS = Number(process.env.WEB20E2_REPS ?? 2);
const MS: Record<string, number> = {
  floor: Number(process.env.WEB20E2_FLOOR_MS ?? 12_000),
  air: Number(process.env.WEB20E2_AIR_MS ?? 30_000),
  pit: Number(process.env.WEB20E2_PIT_MS ?? 55_000),
  walk: Number(process.env.WEB20E2_WALK_MS ?? 20_000)
};
const TAG = "web20e2";

let arena: Arena;
const h = arenaHelpers(() => arena);
const r1 = (n: number): number => Math.round(n * 10) / 10;
const fmt = (p: { x: number; y: number; z: number }): string => `(${r1(p.x)},${r1(p.y)},${r1(p.z)})`;

function applyArm(arm: string): void {
  const on = arm === "fix";
  cobwebKnobs.shears = on;
  cobwebKnobs.walkOut = on;
  cobwebKnobs.mineCutter = on;
  cobwebKnobs.bareHand = on;
}

before(async () => {
  arena = await openArena("WebBot20e2");
  setPerception(arena.bot, VANILLA);
  console.log(`WEB20E2 difficulty: ${await arena.cmd("difficulty")}`);
});

after(async () => {
  applyArm("fix");
  arena?.body.reflexes.stop();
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

/** The kit: a stone pickaxe held (slot 1), 16 cobblestone (slot 2), with `shears` shears (slot 3). */
async function kit(which: string): Promise<void> {
  const bot = arena.bot;
  await arena.cmd("item replace entity {bot} hotbar.0 with minecraft:stone_pickaxe");
  await arena.cmd("item replace entity {bot} hotbar.1 with minecraft:cobblestone 16");
  if (which === "shears") await arena.cmd("item replace entity {bot} hotbar.2 with minecraft:shears");
  await eventually(() => bot.inventory.slots[36]?.name === "stone_pickaxe" && bot.inventory.slots[37]?.name === "cobblestone" && (which !== "shears" || bot.inventory.slots[38]?.name === "shears"), "the kit", 8000);
  if (bot.quickBarSlot === 0) bot.setQuickBarSlot(1);
  bot.setQuickBarSlot(0);
}

const at = (dx: number, dy: number, dz: number): Vec3 => {
  const p = arena.at(dx, dy, dz);
  return new Vec3(p.x, p.y, p.z);
};

/** The cobweb cells the bot's box is in now (the game's rule: any cell its box overlaps). */
function websAbout(): string[] {
  const bot = arena.bot;
  const p = bot.entity.position;
  const out: string[] = [];
  const e = 1e-3;
  for (let x = Math.floor(p.x - 0.3 + e); x <= Math.floor(p.x + 0.3 - e); x++)
    for (let y = Math.floor(p.y + e); y <= Math.floor(p.y + 1.8 - e); y++)
      for (let z = Math.floor(p.z - 0.3 + e); z <= Math.floor(p.z + 0.3 - e); z++) if (bot.blockAt(new Vec3(x, y, z))?.name === "cobweb") out.push(`${x - arena.origin.x},${y - arena.origin.y},${z - arena.origin.z}`);
  return out;
}

/** Lays a case's cells (relative to the arena's middle) and waits until the client has the last of them. */
async function lay(cells: Array<[number, number, number, string]>): Promise<void> {
  for (const [dx, dy, dz, block] of cells) await h.run(`setblock ${arena.origin.x + dx} ${arena.origin.y + dy} ${arena.origin.z + dz} minecraft:${block}`);
  const [dx, dy, dz, block] = cells[cells.length - 1];
  await eventually(() => arena.bot.blockAt(at(dx, dy, dz))?.name === block, "the case's blocks", 8000);
}

function pickaxeUses(): number | null {
  const p = arena.bot.inventory.items().find((i) => i.name === "stone_pickaxe");
  return p ? (p.maxDurability ?? 0) - (p.durabilityUsed ?? 0) : null;
}

interface Watch {
  t0: number;
  lines: string[];
  started: Record<string, number>;
  firstOutMs: number | null;
  webTicks: number;
  longest: number;
  run: number;
  minHealth: number;
  stop(): void;
}

function watch(): Watch {
  const bot = arena.bot;
  const t0 = Date.now();
  const secs = (): string => ((Date.now() - t0) / 1000).toFixed(2);
  const w: Watch = { t0, lines: [], started: {}, firstOutMs: null, webTicks: 0, longest: 0, run: 0, minHealth: bot.health, stop: () => undefined };
  const onTick = (): void => {
    if (!bot.entity) return;
    const webs = websAbout();
    if (webs.length > 0) {
      w.webTicks += 1;
      w.run += 1;
      w.longest = Math.max(w.longest, w.run);
    } else {
      w.run = 0;
      if (w.firstOutMs === null) w.firstOutMs = Date.now() - t0;
    }
  };
  bot.on("physicsTick", onTick);
  const on = <T>(event: string, f: (d: T) => void): (() => void) => {
    bot.on(event as never, f as never);
    return () => bot.removeListener(event as never, f as never);
  };
  const offs = [
    on<{ name: string; why: string }>("reaction_start", (d) => {
      w.started[d.name] = (w.started[d.name] ?? 0) + 1;
      w.lines.push(`${secs()}s start ${d.name} ${fmt(bot.entity.position)}: ${String(d.why).slice(0, 220)}`);
    }),
    on<{ name: string; outcome: string }>("reaction_end", (d) => void w.lines.push(`${secs()}s end ${d.name} ${fmt(bot.entity.position)}: ${String(d.outcome).slice(0, 420)}`)),
    on<unknown>("health", () => void (w.minHealth = Math.min(w.minHealth, bot.health)))
  ];
  w.stop = () => {
    for (const off of offs) off();
    bot.removeListener("physicsTick", onTick);
  };
  return w;
}

/** The case's place laid and the bot put in it (the arena's floor is y -1, the bot's feet at 0). */
async function setUp(name: string): Promise<{ x: number; y: number; z: number }> {
  if (name === "floor" || name === "walk") {
    await lay([
      [0, 0, 0, "cobweb"],
      [0, 1, 0, "cobweb"]
    ]);
    return { x: 0.5, y: 0, z: 0.5 };
  }
  if (name === "air") {
    await h.run(`fill ${arena.origin.x - 1} ${arena.origin.y} ${arena.origin.z - 1} ${arena.origin.x + 1} ${arena.origin.y + 2} ${arena.origin.z + 1} minecraft:cobweb`);
    await eventually(() => arena.bot.blockAt(at(1, 2, 1))?.name === "cobweb", "the webs", 8000);
    return { x: 0.5, y: 1.2, z: 0.5 };
  }
  if (name === "pit") {
    // The floor raised two round the pit's cell: stone from -1 to 1 in x and z at y 0 and 1, the pit's two cells webs.
    await h.run(`fill ${arena.origin.x - 1} ${arena.origin.y} ${arena.origin.z - 1} ${arena.origin.x + 1} ${arena.origin.y + 1} ${arena.origin.z + 1} minecraft:stone`);
    await lay([
      [0, 0, 0, "cobweb"],
      [0, 1, 0, "cobweb"]
    ]);
    return { x: 0.5, y: 0, z: 0.5 };
  }
  throw new Error(`no case ${name}`);
}

async function webCase(name: string, arm: string, kitName: string, rep: number): Promise<void> {
  const bot = arena.bot;
  await quiet();
  await arena.reset();
  applyArm(arm);
  await kit(kitName);
  const start = await setUp(name);
  // Into the webs from above the arena's floor: a teleport into the cell (the box overlaps the webs at once).
  await arena.cmd(`tp {bot} ${arena.origin.x + start.x} ${arena.origin.y + start.y} ${arena.origin.z + start.z} 90 20`);
  await eventually(() => Math.abs(bot.entity.position.x - (arena.origin.x + start.x)) < 0.05 && Math.abs(bot.entity.position.y - (arena.origin.y + start.y)) < 0.3, "in the webs", 8000);
  const uses0 = pickaxeUses();
  const w = watch();
  const cap = MS[name];
  arena.body.reflexes.start();
  let program = "";
  let goal: Vec3 | null = null;
  try {
    if (name === "walk") {
      goal = at(6, 0, 0);
      const r = await arena.body.runProgram(`await mc.goTo({x:${goal.x},y:${goal.y},z:${goal.z}},{range:0}); return mc.observe().position;`, { timeoutMs: cap });
      const err = (r as { error?: { code?: string; message?: string } }).error;
      program = `${((Date.now() - w.t0) / 1000).toFixed(2)}s ${r.status}${err ? ` ${err.code}: ${String(err.message).slice(0, 200)}` : ""}`;
      // A program a reaction interrupted: the reaction watched to its end (the box out of the webs for a second, or the cap).
      while (r.status !== "ok" && Date.now() - w.t0 < cap && !(w.firstOutMs !== null && w.run === 0 && Date.now() - w.t0 > w.firstOutMs + 1000)) await sleep(100);
    } else {
      // Out once no cell of the box has been a web for a second (the line stays to the cap).
      while (Date.now() - w.t0 < cap && !(w.firstOutMs !== null && w.run === 0 && Date.now() - w.t0 > w.firstOutMs + 1000)) await sleep(100);
    }
  } finally {
    await quiet();
    w.stop();
  }
  const pos = bot.entity.position;
  const data = {
    outS: w.firstOutMs === null ? null : r1(w.firstOutMs / 1000),
    inAtEnd: websAbout(),
    longestWebS: r1(w.longest / 20),
    started: w.started,
    minHealth: r1(w.minHealth),
    end: fmt({ x: pos.x - arena.origin.x, y: pos.y - arena.origin.y, z: pos.z - arena.origin.z }),
    held: bot.heldItem?.name ?? "hand",
    pickaxeUsed: uses0 !== null && pickaxeUses() !== null ? uses0 - (pickaxeUses() as number) : null,
    ...(program ? { program, atGoal: goal ? r1(pos.distanceTo(goal.offset(0.5, 0, 0.5))) : null } : {}),
    lines: w.lines
  };
  console.log(`MEASURE ${TAG} ${name} ${kitName} ${arm} ${rep} ${JSON.stringify(data)}`);
}

async function mineCase(arm: string, kitName: string, rep: number, how: "mine" | "collect"): Promise<void> {
  const bot = arena.bot;
  await quiet();
  await arena.reset();
  applyArm(arm);
  await kit(kitName);
  const web = at(2, 0, 0);
  await lay([[2, 0, 0, "cobweb"]]);
  const before = Object.fromEntries(bot.inventory.items().map((i) => [i.name, i.count]));
  const uses0 = pickaxeUses();
  const t0 = Date.now();
  const code = how === "mine" ? `return await mc.mine({x:${web.x},y:${web.y},z:${web.z}});` : `return await mc.collect("cobweb", 1);`;
  const r = await arena.body.runProgram(code, { timeoutMs: 60_000 });
  const err = (r as { error?: { code?: string; message?: string } }).error;
  const after = Object.fromEntries(bot.inventory.items().map((i) => [i.name, i.count]));
  const gained = Object.fromEntries(Object.entries(after).filter(([n, c]) => c !== (before[n] ?? 0)).map(([n, c]) => [n, c - (before[n] ?? 0)]));
  const data = {
    status: r.status,
    error: err ? `${err.code}: ${String(err.message).slice(0, 260)}` : null,
    seconds: r1((Date.now() - t0) / 1000),
    webAfter: bot.blockAt(web)?.name ?? null,
    gained,
    held: bot.heldItem?.name ?? "hand",
    pickaxeUsed: uses0 !== null && pickaxeUses() !== null ? uses0 - (pickaxeUses() as number) : null
  };
  console.log(`MEASURE ${TAG} ${how} ${kitName} ${arm} ${rep} ${JSON.stringify(data)}`);
}

for (const name of ["floor", "air", "pit", "walk"]) {
  if (!ONLY.includes(name)) continue;
  for (const kitName of KITS) {
    for (let rep = 1; rep <= REPS; rep++) {
      for (const arm of ARMS) {
        test(`20e2 ${name} ${kitName} ${arm} ${rep}: in a cobweb with no sword`, { timeout: 180_000 }, async () => {
          await webCase(name, arm, kitName, rep);
        });
      }
    }
  }
}

if (ONLY.includes("mine")) {
  for (const kitName of KITS) {
    for (let rep = 1; rep <= REPS; rep++) {
      for (const arm of ARMS) {
        test(`20e2 mine ${kitName} ${arm} ${rep}: the model's mc.mine of a cobweb`, { timeout: 120_000 }, async () => {
          await mineCase(arm, kitName, rep, "mine");
        });
      }
    }
  }
  for (const arm of ARMS) {
    test(`20e2 collect none ${arm}: the model's mc.collect("cobweb") with no sword or shears`, { timeout: 120_000 }, async () => {
      await mineCase(arm, "none", 1, "collect");
    });
  }
}
