// door2: mc.findStronghold in real strongholds of the tests' seed, from the start's spiral to the portal room, in the vanilla
// profile with the reflexes on: what it does with the wooden doors in its way (docs/phases/door2.md). The line dug each of
// them (4.5 s a door with no axe); the fix opens it by walking into it. Each rep in the stronghold as it generated
// (strongholdCopy.ts: cloned to a store before the first, cloned back before each).
// Parts, by DOOR2_PARTS (comma-separated; rooms when unset, the suite's):
//   rooms: from the start to the portal room. Asserted for the fix: no dry wooden door dug, one opened at least, the room found.
//   wet:   a wooden door of the first corridors with water on both its sides: no doorway, the pickaxe as before.
// DOOR2_SITES: origins to locate a stronghold from, "x,z;x,z" (5000,0 when unset). DOOR2_ARMS: line,fix (fix when unset).
// DOOR2_REPS (1). DOOR2_S: the seconds of a search at most (420). DOOR2_STEPS=1: the search's steps and each door as it opens and
// shuts. DOOR3=off: the walk shuts a door by its distance alone (doorWalk.ts, docs/phases/door3.md).
// Run with: npm run test:file -- src/body/strongholdDoor.itest.ts
import assert from "node:assert/strict";
import { after, before, describe, test } from "node:test";
import { Vec3 } from "vec3";
import { parseLocate } from "../eval/setup";
import { opensByHand } from "./doorWalk";
import { OPEN, VANILLA, setPerception } from "./perception";
import { strongholdDoorKnobs } from "./strongholdDoor";
import { forgetStronghold, strongholdTimes } from "./strongholdSearch";
import { forgetStrongholdSightings } from "./strongholdSight";
import { openArena, type Arena } from "./testing/arena";
import { arenaHelpers, eventually, sleep } from "./testing/helpers";
import { STORE_SHIFT, keep, restore, stored, strongholdBox, type StrongholdCopy } from "./testing/strongholdCopy";

const PARTS = new Set((process.env.DOOR2_PARTS ?? "rooms").split(","));
const SITES = (process.env.DOOR2_SITES ?? "5000,0").split(";").map((s) => s.split(",").map(Number) as [number, number]);
const ARMS = (process.env.DOOR2_ARMS ?? "fix").split(",") as Array<"line" | "fix">;
const REPS = Number(process.env.DOOR2_REPS ?? 1);
const SEARCH_S = Number(process.env.DOOR2_S ?? 420);

let arena: Arena;
const h = arenaHelpers(() => arena);
const send = (c: string): Promise<string> => arena.cmd(`execute in minecraft:overworld run ${c}`);
const say = (s: string): void => console.log(`DOOR2 ${s}`);
const id = (p: { x: number; y: number; z: number }): string => `${p.x},${p.y},${p.z}`;

before(async () => {
  arena = await openArena("Door2Bot");
});

after(async () => {
  strongholdDoorKnobs.open = true;
  arena?.body.reflexes.stop();
  if (arena) setPerception(arena.bot, OPEN);
  await arena?.cmd("gamemode survival {bot}").catch(() => undefined);
  await arena?.reset().catch(() => undefined);
  await arena?.close();
});

interface Site {
  copy: StrongholdCopy;
  start: Vec3;
  doors: Vec3[];
}
const sites = new Map<string, Site>();

/** The stronghold nearest an origin: its copy made, a cell of the start's spiral to stand on, its wooden doors. */
async function siteAt(origin: [number, number]): Promise<Site> {
  const known = sites.get(origin.join());
  if (known) return known;
  const out = await arena.cmd(`execute in minecraft:overworld positioned ${origin[0]} 64 ${origin[1]} run locate structure minecraft:stronghold`);
  const at = parseLocate(out);
  assert.ok(at, out);
  const corner = { x: at.x, z: at.z };
  const bot = arena.bot;
  await arena.cmd("gamemode spectator {bot}");
  await send(`tp {bot} ${corner.x + 4} 0 ${corner.z + 4}`);
  await sleep(12_000);
  const { box, column, bricks } = strongholdBox(bot, corner);
  const copy: StrongholdCopy = { corner, box, column, shift: STORE_SHIFT };
  const t0 = Date.now();
  if (!(await stored(send, copy))) await keep(send, copy);
  const air = (p: Vec3): boolean => /^(cave_)?air$/.test(bot.blockAt(p)?.name ?? "");
  let start: Vec3 | null = null;
  for (let y = 50; y > -60 && !start; y--) {
    for (let dx = 2; dx <= 6 && !start; dx++) {
      for (let dz = 2; dz <= 6 && !start; dz++) {
        const p = new Vec3(corner.x + dx, y, corner.z + dz);
        if (air(p) && air(p.offset(0, 1, 0)) && /stone_brick|smooth_stone/.test(bot.blockAt(p.offset(0, -1, 0))?.name ?? "")) start = p;
      }
    }
  }
  assert.ok(start, "a cell of the start's spiral");
  const doors = bot.findBlocks({ matching: bot.registry.blocksByName.oak_door.id, maxDistance: 120, count: 400 }).filter((p) => p.y < 52 && bot.blockAt(p)?.getProperties().half === "lower");
  say(`site (${corner.x}, ${corner.z}): ${bricks} of its blocks, ${doors.length} oak doors, the start at (${id(start)}), its copy kept in ${Math.round((Date.now() - t0) / 1000)} s`);
  const site = { copy, start, doors };
  sites.set(origin.join(), site);
  return site;
}

interface Rep {
  found: boolean;
  roomS: number | null;
  seconds: number;
  woodDug: number;
  ironDug: number;
  opened: number;
  /** door3 (doorWalk.ts; DOOR3=off the line): a door opened shut again with the bot not in its doorway since. */
  early: number;
  walls: number;
  tunnels: number;
  deaths: number;
  died: boolean;
  why: string;
  lines: string[];
  digs: string[];
}

async function search(site: Site, which: "line" | "fix"): Promise<Rep> {
  const bot = arena.bot;
  strongholdDoorKnobs.open = which === "fix";
  arena.body.reflexes.stop();
  await arena.body.reflexes.settled();
  await arena.cmd("gamemode survival {bot}");
  await arena.cmd("clear {bot}");
  await arena.cmd("effect clear {bot}");
  for (const [item, n] of [["iron_pickaxe", 1], ["iron_pickaxe", 1], ["iron_sword", 1], ["cobblestone", 64], ["cooked_beef", 32], ["water_bucket", 1], ["acacia_door", 3], ["ender_eye", 12]] as const) await arena.cmd(`give {bot} minecraft:${item} ${n}`);
  await h.wearIron();
  await arena.cmd("item replace entity {bot} weapon.offhand with minecraft:shield");
  // The doors are what is measured, not the stronghold's mobs.
  await arena.cmd("effect give {bot} minecraft:resistance 900 3 true");
  await arena.cmd("effect give {bot} minecraft:saturation 1 10 true");
  await send(`tp {bot} ${site.start.x + 0.5} ${site.start.y} ${site.start.z + 0.5}`);
  await eventually(() => bot.entity.position.distanceTo(site.start) < 3, "in the start", 10_000);
  await sleep(3000);
  setPerception(bot, VANILLA);
  forgetStronghold(bot);
  forgetStrongholdSightings(bot);
  arena.body.reflexes.start();
  const t0 = Date.now();
  const lines: string[] = [];
  const digs: string[] = [];
  const opens = new Set<string>();
  const ahead = new Map<string, Vec3>();
  let early = 0;
  let wood = 0;
  let iron = 0;
  let deaths = 0;
  const onStep = (line: string): void => void lines.push(`${((Date.now() - t0) / 1000).toFixed(1)} ${line}`);
  const onUpdate = (old: { name?: string; position?: Vec3; getProperties?: () => Record<string, unknown> } | null, now: { name?: string; getProperties?: () => Record<string, unknown> } | null): void => {
    if (!old?.position || !old.name?.endsWith("_door") || old.name === "acacia_door" || old.position.distanceTo(bot.entity.position) > 8) return;
    if (old.getProperties?.().half !== "lower") return;
    if (now?.name === "air" || now?.name === "cave_air") {
      if (opensByHand(old.name)) wood++;
      else iron++;
      digs.push(`${((Date.now() - t0) / 1000).toFixed(1)} ${old.name} ${id(old.position)}`);
    } else if (now?.name === old.name && opensByHand(old.name) && String(now.getProperties?.().open) !== String(old.getProperties().open)) {
      const at = id(old.position);
      if (String(now.getProperties?.().open) === "true") {
        opens.add(at);
        ahead.set(at, old.position);
        lines.push(`${((Date.now() - t0) / 1000).toFixed(1)} door ${at} opens`);
      } else {
        if (ahead.delete(at)) early++;
        lines.push(`${((Date.now() - t0) / 1000).toFixed(1)} door ${at} shuts`);
      }
    }
  };
  const inDoorway = (): void => {
    const p = bot.entity.position;
    for (const [at, cell] of ahead) if (Math.floor(p.x) === cell.x && Math.floor(p.z) === cell.z) ahead.delete(at);
  };
  const onDeath = (): void => void deaths++;
  bot.on("stronghold_search" as never, onStep as never);
  bot.on("blockUpdate", onUpdate as never);
  bot.on("physicsTick", inDoorway);
  bot.on("death", onDeath);
  let found = false;
  let why = "";
  try {
    while (!found && deaths === 0 && Date.now() - t0 < SEARCH_S * 1000) {
      const left = Math.max(20, Math.round(SEARCH_S - (Date.now() - t0) / 1000));
      const r = await arena.body.runProgram(`return await mc.findStronghold({ maxSeconds: ${left} });`, { timeoutMs: (left + 10) * 1000 });
      const v = r.value as { found?: boolean; stoppedBecause?: string } | undefined;
      found = v?.found === true;
      why = `${r.status}${v?.stoppedBecause ? `, ${v.stoppedBecause.slice(0, 140)}` : ""}${r.error ? `, ${r.error.message.slice(0, 140)}` : ""}`;
      if (r.status === "ok" && !found) break;
    }
  } finally {
    bot.removeListener("stronghold_search" as never, onStep as never);
    bot.removeListener("blockUpdate", onUpdate as never);
    bot.removeListener("physicsTick", inDoorway);
    bot.removeListener("death", onDeath);
    arena.body.reflexes.stop();
    await arena.body.reflexes.settled();
    setPerception(bot, OPEN);
    strongholdDoorKnobs.open = true;
  }
  const roomMs = strongholdTimes(bot)?.portalRoomMs;
  const count = (re: RegExp): number => lines.filter((l) => re.test(l)).length;
  return { found, roomS: roomMs === undefined ? null : Math.round(roomMs / 1000), seconds: Math.round((Date.now() - t0) / 1000), woodDug: wood, ironDug: iron, opened: opens.size, early, walls: count(/through its wall at/), tunnels: count(/a tunnel toward/), deaths, died: deaths > 0, why, lines, digs };
}

function report(label: string, r: Rep): void {
  say(`${label}: ${r.found ? `portal room in ${r.roomS} s` : `NOT found in ${r.seconds} s`}; wooden doors dug ${r.woodDug}, opened ${r.opened}, shut before the bot was through ${r.early}; iron doors dug ${r.ironDug}; walls ${r.walls}, tunnel steps ${r.tunnels}; deaths ${r.deaths}; ${r.why}`);
  for (const d of r.digs) say(`${label}   dug ${d}`);
  for (const l of r.lines) if (/door/.test(l) || process.env.DOOR2_STEPS) say(`${label}   step ${l.slice(0, 200)}`);
}

describe("door2: the search's way through a stronghold's wooden doors", { timeout: 3 * 60 * 60 * 1000 }, () => {
  for (const origin of SITES) {
    for (let rep = 1; rep <= REPS; rep++) {
      for (const which of ARMS) {
        test(`rooms: the stronghold nearest (${origin.join(", ")}), ${which} ${rep}`, { skip: !PARTS.has("rooms") }, async () => {
          const site = await siteAt(origin);
          await arena.cmd("gamemode spectator {bot}");
          await restore(send, site.copy);
          const r = await search(site, which);
          report(`rooms (${site.copy.corner.x}, ${site.copy.corner.z}) ${which} ${rep}`, r);
          if (which !== "fix") return;
          assert.equal(r.woodDug, 0, `no wooden door dug: ${r.digs.join("; ")}`);
          assert.ok(r.opened >= 1, "a wooden door opened");
          assert.equal(r.found, true, `the portal room found: ${r.why}`);
        });
      }
    }
  }

  test("wet: a wooden door with water on both its sides is no doorway: dug as before, the search goes on", { skip: !PARTS.has("wet") }, async () => {
    const site = await siteAt(SITES[0]);
    for (const which of ARMS) {
      await arena.cmd("gamemode spectator {bot}");
      await restore(send, site.copy);
      // The wooden doors within 40 of the start: the air within 2 of each, at the feet's and the head's height, flooded.
      const near = site.doors.filter((d) => d.distanceTo(site.start) <= 40);
      for (const d of near) await send(`fill ${d.x - 2} ${d.y} ${d.z - 2} ${d.x + 2} ${d.y + 1} ${d.z + 2} minecraft:water replace minecraft:cave_air`);
      await sleep(5000);
      const r = await search(site, which);
      report(`wet (${near.length} doors flooded) ${which}`, r);
      if (which === "fix") assert.equal(r.died, false);
    }
  });
});
