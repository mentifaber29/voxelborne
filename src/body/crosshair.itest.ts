// Round xh1 on the server (docs/phases/xh1.md): no hit and no dig through grass, flowers and the like (crosshair.ts, the rule under
// vanilla.ts's bot.attack and bot.dig, and aim.ts's look-first net). Line (crosshairKnobs.on false: main 8971e414) against fix, in
// the sky arena on a floor of grass blocks, an iron sword (an iron pickaxe for the dig).
// Cases (XH1_CASES, default all):
//  - "chicken": a still chicken (NoAI) in short grass two blocks south (the grass's outline, 0.8125 high, covers all of it); the
//    hunt's fight, combat.ts attack (mc.attack, gatherFood, chickens), until it is dead.
//  - "pigTall": a still pig in tall grass (both halves) two blocks south; the same fight.
//  - "pigShort": a still pig in short grass two blocks south: its back (0.9 high) stands out of the grass (0.8125): the look turned
//    to it, no grass broken.
//  - "pigLow": a still pig two blocks south with short grass in the cell between, hit by a direct caller of bot.attack (the
//    trap's fight, the walls, the pillar: some twenty places) whose own look is at the pig's lower front, through the grass:
//    the look turned to its back, which stands over the grass's line.
//  - "cowBehind": a still cow two blocks south behind tall grass in the cell between (every line from the eyes crosses it).
//  - "dig": a stone block two south at the feet's level with tall grass in the cell between; bot.dig on it (what mc.mine, the
//    walks and the skills call).
// Judged at every packet the server gets (the serializer's stream, after every wrapper): a hit (use_entity, attack) or a dig's start
// or end (block_dig 0, 2) with the look and position last written, as the client's crosshair would meet it (the outline table, not
// the knob): "on" the target first, "through" an outline before it, "off" (something else or nothing). Counted a rep: those, the
// target dead (or the stone gone) and when, the plants left standing, xh1's own counts (crosshairReport).
// Env: XH1_CASES, XH1_ARMS (default "line,fix"), XH1_REPS (default 3), XH1_MS (a fight's limit, default 15 s), XH1_LOG.
// Run: XH1_REPS=3 npm run test:file -- src/body/crosshair.itest.ts
import assert from "node:assert/strict";
import fs from "node:fs";
import { after, before, test } from "node:test";
import type { Entity } from "prismarine-entity";
import { Vec3 } from "vec3";
import { fromPacket, lookDirection } from "./aim";
import { attack } from "./combat";
import { crosshairKnobs, crosshairReport, outlineOnLine, resetCrosshair, type CellBlock, type CrosshairReport } from "./crosshair";
import { rayEntry } from "./neutralSwing";
import { openArena, type Arena } from "./testing/arena";
import { eventually, sleep } from "./testing/helpers";

const ALL = ["chicken", "pigTall", "pigShort", "pigLow", "cowBehind", "dig"];
const CASES = (process.env.XH1_CASES ?? ALL.join(",")).split(",").map((s) => s.trim()).filter(Boolean);
const ARMS = (process.env.XH1_ARMS ?? "line,fix").split(",").map((s) => s.trim()).filter(Boolean);
const REPS = Math.max(1, Number(process.env.XH1_REPS ?? 3));
const FIGHT_MS = Number(process.env.XH1_MS ?? 15_000);
const LOG = process.env.XH1_LOG ?? "";
const TAG = "xh1";

let arena: Arena;
const knobWas = crosshairKnobs.on;
const log = (line: string): void => {
  if (LOG) fs.appendFileSync(LOG, `${line}\n`);
};

type Verdict = "on" | "through" | "off";
interface Judged {
  hits: Record<Verdict, number>;
  digs: Record<Verdict, number>;
  lines: string[];
}
let judged: Judged = fresh();
let target: { entity?: Entity; block?: Vec3 } = {};
function fresh(): Judged {
  return { hits: { on: 0, through: 0, off: 0 }, digs: { on: 0, through: 0, off: 0 }, lines: [] };
}

/** The bot's packets as the server gets them: the look and position last written, each hit and dig judged. */
function watchPackets(): void {
  const bot = arena.bot;
  const client = bot._client as unknown as { serializer: { write: (packet: { name: string; params: Record<string, unknown> }) => boolean } };
  const write = client.serializer.write.bind(client.serializer);
  let pos: Vec3 | null = null;
  let look: { yaw: number; pitch: number } | null = null;
  const blockAt = (x: number, y: number, z: number): CellBlock | null => bot.blockAt(new Vec3(x, y, z)) as CellBlock | null;
  client.serializer.write = (packet) => {
    const { name, params } = packet;
    if ((name === "position" || name === "position_look") && typeof params.x === "number") pos = new Vec3(params.x, params.y as number, params.z as number);
    if ((name === "look" || name === "position_look") && typeof params.yaw === "number") look = { yaw: params.yaw, pitch: params.pitch as number };
    const feet = pos ?? bot.entity.position;
    if (look) {
      const eyes = feet.offset(0, 1.62, 0);
      const dir = lookDirection(fromPacket(look));
      const hit = bot.world.raycast(eyes, dir, 4.51) as unknown as { position: Vec3; intersect: Vec3 } | null;
      const tHit = hit ? hit.intersect.distanceTo(eyes) : Infinity;
      if (name === "use_entity" && params.mouse === 1 && target.entity) {
        const e = target.entity;
        const half = (e.width ?? 0.6) / 2;
        const t = rayEntry(eyes, dir, { min: e.position.offset(-half, 0, -half), max: e.position.offset(half, e.height ?? 1, half) });
        const o = t !== null ? outlineOnLine(blockAt, eyes, eyes.plus(dir.scaled(t))) : null;
        const v: Verdict = t === null || t > 3 || tHit < t ? "off" : o ? "through" : "on";
        judged.hits[v] += 1;
        judged.lines.push(`hit ${v}${o ? ` (${o.name} at ${o.distance.toFixed(2)})` : ""}`);
      }
      if (name === "block_dig" && (params.status === 0 || params.status === 2)) {
        const l = params.location as { x: number; y: number; z: number };
        const cell = new Vec3(l.x, l.y, l.z);
        const o = outlineOnLine(blockAt, eyes, eyes.plus(dir.scaled(Math.min(tHit, 4.5))));
        const first = o && o.distance < tHit ? o.cell : hit?.position ?? null;
        // The dig's verdict against the block it names: the crosshair's first block is it ("on"), an outline before it ("through").
        const v: Verdict = first && first.equals(cell) ? "on" : o && o.distance < tHit ? "through" : "off";
        judged.digs[v] += 1;
        judged.lines.push(`dig ${params.status} of ${cell} ${v}${o ? ` (${o.name} at ${o.cell})` : ""}`);
      }
    }
    return write(packet);
  };
}

before(async () => {
  arena = await openArena("Crosshair_xh1");
  await arena.cmd("difficulty easy");
  await arena.cmd("gamerule spawn_mobs false");
  await arena.cmd("time set day");
  if (LOG) fs.writeFileSync(LOG, "");
  watchPackets();
});

after(async () => {
  crosshairKnobs.on = knobWas;
  arena?.bot.clearControlStates();
  await arena?.cmd("gamerule spawn_mobs true").catch(() => undefined);
  await arena?.reset().catch(() => undefined);
  await arena?.close();
});

const ow = (c: string): Promise<string> => arena.cmd(`execute in minecraft:overworld run ${c}`);
const cell = (dx: number, dy: number, dz: number): string => {
  const p = arena.at(dx, dy, dz);
  return `${p.x} ${p.y} ${p.z}`;
};

async function placeCase(name: string): Promise<{ mob?: string; plants: Vec3[]; stone?: Vec3 }> {
  await ow(`fill ${cell(-4, -1, -4)} ${cell(4, -1, 4)} minecraft:grass_block`);
  const o = arena.at(0, 0, 0);
  const p = (dx: number, dy: number, dz: number): Vec3 => new Vec3(o.x + dx, o.y + dy, o.z + dz);
  if (name === "chicken") {
    await ow(`setblock ${cell(0, 0, 2)} minecraft:short_grass`);
    return { mob: "chicken", plants: [p(0, 0, 2)] };
  }
  if (name === "pigShort") {
    await ow(`setblock ${cell(0, 0, 2)} minecraft:short_grass`);
    return { mob: "pig", plants: [p(0, 0, 2)] };
  }
  if (name === "pigLow") {
    await ow(`setblock ${cell(0, 0, 1)} minecraft:short_grass`);
    return { mob: "pig", plants: [p(0, 0, 1)] };
  }
  if (name === "pigTall") {
    await ow(`setblock ${cell(0, 0, 2)} minecraft:tall_grass[half=lower]`);
    await ow(`setblock ${cell(0, 1, 2)} minecraft:tall_grass[half=upper]`);
    return { mob: "pig", plants: [p(0, 0, 2), p(0, 1, 2)] };
  }
  if (name === "cowBehind") {
    await ow(`setblock ${cell(0, 0, 1)} minecraft:tall_grass[half=lower]`);
    await ow(`setblock ${cell(0, 1, 1)} minecraft:tall_grass[half=upper]`);
    return { mob: "cow", plants: [p(0, 0, 1), p(0, 1, 1)] };
  }
  if (name === "dig") {
    await ow(`setblock ${cell(0, 0, 1)} minecraft:tall_grass[half=lower]`);
    await ow(`setblock ${cell(0, 1, 1)} minecraft:tall_grass[half=upper]`);
    await ow(`setblock ${cell(0, 0, 2)} minecraft:stone`);
    return { plants: [p(0, 0, 1), p(0, 1, 1)], stone: p(0, 0, 2) };
  }
  throw new Error(`no case ${name}`);
}

interface Rep {
  arm: string;
  name: string;
  done: boolean;
  ms: number;
  hits: Record<Verdict, number>;
  digs: Record<Verdict, number>;
  plantsLeft: number;
  report: CrosshairReport;
  error: string;
}

async function rep(name: string, arm: string): Promise<Rep> {
  const bot = arena.bot;
  crosshairKnobs.on = arm === "fix";
  await arena.reset();
  await arena.cmd("item replace entity {bot} hotbar.0 with minecraft:iron_sword");
  await arena.cmd("item replace entity {bot} hotbar.1 with minecraft:iron_pickaxe");
  await eventually(() => bot.inventory.slots[36]?.name === "iron_sword" && bot.inventory.slots[37]?.name === "iron_pickaxe", "the kit", 8000);
  const placed = await placeCase(name);
  // Facing south (the game's yaw 0), level.
  const o = arena.at(0, 0, 0);
  await ow(`tp {bot} ${o.x + 0.5} ${o.y} ${o.z + 0.5} 0 0`);
  await eventually(() => placed.plants.every((q) => bot.blockAt(q)?.name === "tall_grass" || bot.blockAt(q)?.name === "short_grass") && (!placed.stone || bot.blockAt(placed.stone)?.name === "stone"), "the case's blocks", 8000);
  target = {};
  let entity: Entity | undefined;
  if (placed.mob) {
    // xh2c: a new entity only: the last rep's mob, killed by command, stays in bot.entities for its death's ticks (a rep after one
    // that left its mob alive took it and was "done" at once).
    const known = new Set(Object.keys(bot.entities).map(Number));
    await ow(`summon minecraft:${placed.mob} ${o.x + 0.5} ${o.y} ${o.z + 2.5} {NoAI:1b,Silent:1b,PersistenceRequired:1b,Tags:["${TAG}"]}`);
    await eventually(() => (entity = Object.values(bot.entities).find((e) => !known.has(e.id) && e.name === placed.mob && e.position && e.position.distanceTo(new Vec3(o.x + 0.5, o.y, o.z + 2.5)) < 0.6)) !== undefined, `the ${placed.mob}`, 8000);
    target = { entity };
  } else target = { block: placed.stone };
  await sleep(300);
  judged = fresh();
  resetCrosshair(bot);
  const t0 = Date.now();
  let done = false;
  let error = "";
  try {
    if (entity && name === "pigLow") {
      // A direct caller: its own look at the pig's feet, then bot.attack, a sword's charge apart, until it is dead.
      bot.setQuickBarSlot(0);
      const pig = entity;
      while (Date.now() - t0 < FIGHT_MS && bot.entities[pig.id] && (pig as { health?: number }).health !== 0) {
        await bot.lookAt(pig.position.offset(0, 0.1, -0.4), true);
        bot.attack(pig);
        await sleep(650);
      }
      done = !bot.entities[pig.id] || (pig as { health?: number }).health === 0;
    } else if (entity) {
      bot.setQuickBarSlot(0);
      const result = await attack(arena.body.context(new AbortController().signal), entity.id, { timeoutMs: FIGHT_MS, heal: false });
      done = !!(result as { killed?: unknown }).killed;
    } else if (placed.stone) {
      bot.setQuickBarSlot(1);
      const stone = bot.blockAt(placed.stone);
      if (stone) await bot.dig(stone, true);
      await eventually(() => bot.blockAt(placed.stone!)?.name === "air", "the stone gone", 3000).catch(() => undefined);
      done = bot.blockAt(placed.stone)?.name === "air";
    }
  } catch (e) {
    error = e instanceof Error ? e.message : String(e);
  }
  const ms = Date.now() - t0;
  const plantsLeft = placed.plants.filter((q) => /grass/.test(bot.blockAt(q)?.name ?? "")).length;
  const r: Rep = { arm, name, done, ms, hits: { ...judged.hits }, digs: { ...judged.digs }, plantsLeft, report: { ...crosshairReport(bot) }, error };
  log(`REP ${JSON.stringify(r)}`);
  for (const line of judged.lines) log(`  ${line}`);
  await ow(`kill @e[tag=${TAG}]`).catch(() => undefined);
  return r;
}

test("xh1: hits and digs meet what the crosshair meets first, line against fix", { timeout: 60 * 60 * 1000 }, async () => {
  const reps: Rep[] = [];
  for (const name of CASES) {
    for (let i = 0; i < REPS; i++) {
      for (const arm of ARMS) reps.push(await rep(name, arm));
    }
  }
  for (const name of CASES) {
    for (const arm of ARMS) {
      const rs = reps.filter((r) => r.name === name && r.arm === arm);
      const sum = (f: (r: Rep) => number): number => rs.reduce((a, r) => a + f(r), 0);
      const line = `MEASURE ${name} ${arm}: done ${rs.filter((r) => r.done).length}/${rs.length}, ms ${rs.map((r) => r.ms).join("/")}, hits on ${sum((r) => r.hits.on)} through ${sum((r) => r.hits.through)} off ${sum((r) => r.hits.off)}, digs on ${sum((r) => r.digs.on)} through ${sum((r) => r.digs.through)} off ${sum((r) => r.digs.off)}, plants left ${sum((r) => r.plantsLeft)}, xh1 ${JSON.stringify({ reaimed: sum((r) => r.report.reaimed), broken: sum((r) => r.report.broken), held: sum((r) => r.report.held), digPlants: sum((r) => r.report.digPlants), digPast: sum((r) => r.report.digPast), digRefused: sum((r) => r.report.digRefused) })}${rs.some((r) => r.error) ? `, errors ${rs.map((r) => r.error).filter(Boolean).join(" | ")}` : ""}`;
      console.log(line);
      log(line);
    }
  }
  const fix = reps.filter((r) => r.arm === "fix");
  for (const r of fix) {
    assert.equal(r.hits.through + r.digs.through, 0, `${r.name} fix: a hit or dig through an outline`);
    assert.ok(r.done, `${r.name} fix: not done (${r.error})`);
  }
});
