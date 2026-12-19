import { Body } from "../../body/body";
import { brainBody } from "../../brain/brainBody";
import { idleRoutine } from "../../brain/idle";
import { orderProgram, orderRepeats } from "../../brain/talk/orders";
import type { Order } from "../../brain/talk/tools";
import { setGiveRecipients } from "../../body/give";
import { NO_USAGE, type AgentAdapter, type AgentFinish } from "./agent";

/**
 * Hand-written programs for the ladder scenarios, run through the same `run_program`
 * an LLM will use. No LLM involved: this shows that the body's actions are enough to
 * solve a scenario, so a later failure of the LLM agent is the brain's, not the body's.
 */
const MAKE_WOODEN_PICKAXE = `
  // One wood type only: the recipe data wants all planks of a craft to be the same kind.
  const [tree] = mc.findBlocks("*_log", { maxDistance: 64 });
  if (!tree) throw new Error("no tree within 64 blocks");
  const planks = tree.name.replace(/_log$/, "_planks");
  // collect() counts blocks mined; a log high in a tree can drop out of reach. What counts is the inventory.
  for (let tries = 0; (mc.inventory()[tree.name] ?? 0) < 3 && tries < 8; tries++) {
    await mc.collect(tree.name, 1, { maxDistance: 64 });
  }
  await mc.craft(planks, 12);
  await mc.craft("crafting_table");
  await mc.placeNearby("crafting_table");
  await mc.craft("stick", 4);
  await mc.craft("wooden_pickaxe");
  log("inventory", mc.inventory());
`;

/**
 * Helpers for the staged programs below. Every stage starts by looking at the inventory and
 * only does what is still missing, so a stage can simply run again after an interruption.
 */
const STAGE_HELPERS = `
  const inv = () => mc.inventory();
  const has = (item) => inv()[item] ?? 0;
  const count = (suffix) => Object.entries(inv()).filter(([name]) => name.endsWith(suffix)).reduce((sum, [, n]) => sum + n, 0);
  const anyPickaxe = (...names) => names.some((name) => has(name) > 0);
  // placeNearby wants a free cell on solid ground with air above. In a tunnel there is none,
  // so dig one out next to the bot, at foot and head height, and try again.
  async function placeHere(item) {
    try {
      return await mc.placeNearby(item);
    } catch (e) {
      if (e.code !== "cannot_place") throw e;
      const p = mc.observe().position;
      const feet = { x: Math.floor(p.x), y: Math.floor(p.y), z: Math.floor(p.z) };
      for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const cell = { x: feet.x + dx, y: feet.y, z: feet.z + dz };
        if (!mc.blockAt({ ...cell, y: cell.y - 1 })?.solid) continue;
        try {
          for (const dy of [0, 1]) {
            const block = mc.blockAt({ ...cell, y: cell.y + dy });
            if (block && !block.name.endsWith("air")) await mc.mine(block.position, { allowNoDrop: true });
          }
          return await mc.placeNearby(item);
        } catch (inner) {
          if (inner.code === "aborted") throw inner;
          log("could not clear a spot", JSON.stringify(cell), inner.code);
        }
      }
      throw e;
    }
  }
  async function ensureTable() {
    if (mc.findBlocks("crafting_table", { maxDistance: 12 }).length > 0) return;
    if (has("crafting_table") === 0) await mc.craft("crafting_table");
    await placeHere("crafting_table");
  }
  async function ensureSticks(n) {
    if (has("stick") < n) await mc.craft("stick", n - has("stick"));
  }
`;

/** Wood, stone, iron, smelting and the pickaxe, each a program of its own. */
const IRON_PICKAXE_STAGES: Array<{ name: string; timeoutMs: number; code: string }> = [
  {
    name: "wood",
    timeoutMs: 420000,
    code: `
  // 9 planks for the wooden tools, 16 to spare: crafting tables on the way, sticks, furnace fuel.
  const needed = (anyPickaxe("wooden_pickaxe", "stone_pickaxe") ? 0 : 9) + 16;
  const wood = () => count("_planks") + 4 * count("_log");
  if (wood() < needed) {
    // Keep to the wood type already carried, so crafts never need to mix types.
    const carried = Object.keys(inv()).find((n) => n.endsWith("_log")) ?? Object.keys(inv()).find((n) => n.endsWith("_planks"))?.replace(/_planks$/, "_log");
    const [tree] = mc.findBlocks(carried && mc.findBlocks(carried, { maxDistance: 64 }).length > 0 ? carried : "*_log", { maxDistance: 64 });
    if (!tree) throw new Error("no tree within 64 blocks");
    for (let tries = 0; wood() < needed && tries < 16; tries++) {
      await mc.collect(tree.name, 1, { maxDistance: 64 });
    }
  }
  for (const [name, n] of Object.entries(inv())) {
    if (name.endsWith("_log")) await mc.craft(name.replace(/_log$/, "_planks"), 4 * n);
  }
  if (!anyPickaxe("wooden_pickaxe", "stone_pickaxe")) {
    await ensureTable();
    await ensureSticks(2);
    await mc.craft("wooden_pickaxe");
  }
  return inv();
`
  },
  {
    name: "stone",
    timeoutMs: 360000,
    code: `
  // 3 cobblestone for the pickaxe, 8 for the furnace.
  const needed = (has("stone_pickaxe") > 0 ? 0 : 3) + (has("furnace") > 0 ? 0 : 8);
  // collect() would take the nearest stone even at the bottom of a lake; pick dry stone instead.
  const wet = (p) => [[0, 1, 0], [1, 0, 0], [-1, 0, 0], [0, 0, 1], [0, 0, -1]].some(([dx, dy, dz]) => mc.blockAt({ x: p.x + dx, y: p.y + dy, z: p.z + dz })?.name === "water");
  const skipped = new Set();
  for (let tries = 0; has("cobblestone") < needed && tries < 40; tries++) {
    const stone = mc.findBlocks("stone", { maxDistance: 32, count: 80 }).find((b) => !skipped.has(JSON.stringify(b.position)) && !wet(b.position));
    if (!stone) throw new Error("no dry stone within 32 blocks");
    try {
      await mc.mine(stone.position);
    } catch (e) {
      // cannot_dig: sand or gravel above that the body will not dig into its own head.
      if (!["unreachable", "stuck", "failed", "timeout", "cannot_dig"].includes(e.code)) throw e;
      skipped.add(JSON.stringify(stone.position));
    }
  }
  if (has("stone_pickaxe") === 0) {
    await ensureTable();
    await ensureSticks(2);
    await mc.craft("stone_pickaxe");
  }
  return inv();
`
  },
  {
    name: "iron",
    timeoutMs: 600000,
    code: `
  const want = Math.max(0, 3 - has("iron_ingot"));
  const skipped = new Set();
  for (let round = 0; has("raw_iron") < want && round < 4; round++) {
    const ores = mc.findBlocks("*iron_ore", { maxDistance: 64, count: 24 }).filter((o) => !skipped.has(JSON.stringify(o.position)));
    log("round", round, "iron ore candidates", ores.length, ores[0] ? JSON.stringify(ores[0].position) + " " + ores[0].distance : "");
    if (ores.length === 0) throw new Error("no reachable iron ore within 64 blocks");
    for (const ore of ores.slice(0, 8)) {
      if (has("raw_iron") >= want) break;
      try {
        const result = await mc.mine(ore.position);
        log("mined", result.mined.name, "at", JSON.stringify(ore.position), "got", JSON.stringify(result.collected));
      } catch (e) {
        if (!["unreachable", "stuck", "not_found", "failed", "timeout", "cannot_dig"].includes(e.code)) throw e;
        skipped.add(JSON.stringify(ore.position));
        log("skipped", JSON.stringify(ore.position), e.code, e.message);
      }
    }
  }
  return inv();
`
  },
  {
    name: "smelt",
    timeoutMs: 300000,
    code: `
  const toSmelt = Math.min(has("raw_iron"), Math.max(0, 3 - has("iron_ingot")));
  if (toSmelt > 0) {
    if (mc.findBlocks("furnace", { maxDistance: 12 }).length === 0) {
      if (has("furnace") === 0) {
        await ensureTable();
        await mc.craft("furnace");
      }
      await placeHere("furnace");
    }
    const result = await mc.smelt("raw_iron", toSmelt);
    log("smelted", JSON.stringify(result));
  }
  return inv();
`
  },
  {
    name: "pickaxe",
    timeoutMs: 120000,
    code: `
  await ensureTable();
  await ensureSticks(2);
  await mc.craft("iron_pickaxe");
  return inv();
`
  }
];

/** From an iron pickaxe to a diamond: a staircase down to y -53, then search and mine. */
const DIAMOND_STAGES: Array<{ name: string; timeoutMs: number; code: string }> = [
  {
    name: "descend",
    timeoutMs: 600000,
    code: `
  if (has("diamond") > 0) return inv();
  // Stone for the staircase, the iron pickaxe for the diamond: keep spare stone pickaxes made from what the digging brings.
  async function spareStonePickaxes(n) {
    if (has("stone_pickaxe") >= 1) return;
    const stone = Math.max(has("cobblestone"), has("cobbled_deepslate"));
    if (stone < 3 * n) return;
    const tableHere = mc.findBlocks("crafting_table", { maxDistance: 4 }).length > 0;
    if (!tableHere) await placeHere("crafting_table");
    await ensureSticks(2 * n);
    for (let i = 0; i < n; i++) await mc.craft("stone_pickaxe");
    if (!tableHere) {
      const [table] = mc.findBlocks("crafting_table", { maxDistance: 5 });
      if (table) await mc.mine(table.position);
    }
    log("crafted", n, "stone pickaxes");
  }
  const directions = ["north", "east", "south", "west"];
  let turn = 0;
  for (let attempt = 0; attempt < 20 && mc.observe().position.y > -50; attempt++) {
    await spareStonePickaxes(2);
    // Below y -54 the underground lakes are lava; just above that is a good level.
    const result = await mc.digDown(-53, { direction: directions[turn % 4], maxSteps: 30 });
    log("digDown", JSON.stringify(result.position), result.direction, result.steps, "steps", result.stoppedBecause ?? "reached");
    if (result.reached) break;
    if (result.stoppedBecause && result.stoppedBecause.startsWith("the step limit")) continue;
    turn += 1;
    // Every direction blocked here: move a few blocks along the level and try again.
    if (turn % 4 === 0) {
      const p = mc.observe().position;
      await mc.goTo({ x: p.x + 6, y: p.y, z: p.z + 6 }, { range: 2 }).catch((e) => log("move", e.code));
    }
  }
  return { position: mc.observe().position, inventory: inv() };
`
  },
  {
    name: "diamond",
    timeoutMs: 600000,
    code: `
  const skipped = new Set();
  const legs = [[24, 0], [0, 24], [-24, 0], [0, -24]];
  for (let round = 0; has("diamond") === 0 && round < 10; round++) {
    const ores = mc.findBlocks("*diamond_ore", { maxDistance: 32, count: 20 }).filter((o) => !skipped.has(JSON.stringify(o.position)));
    log("round", round, "diamond ore", ores.length, ores[0] ? JSON.stringify(ores[0].position) : "");
    for (const ore of ores.slice(0, 6)) {
      if (has("diamond") > 0) break;
      try {
        const r = await mc.mine(ore.position);
        log("mined", r.mined.name, JSON.stringify(r.collected));
      } catch (e) {
        if (!["unreachable", "stuck", "not_found", "lava_nearby", "timeout", "failed"].includes(e.code)) throw e;
        skipped.add(JSON.stringify(ore.position));
        log("skipped", JSON.stringify(ore.position), e.code);
      }
    }
    if (has("diamond") > 0) break;
    // None in reach: tunnel along the level to see new ground.
    const p = mc.observe().position;
    const [dx, dz] = legs[round % 4];
    await mc.goTo({ x: p.x + dx, y: p.y, z: p.z + dz }, { range: 3, timeoutMs: 90000 }).catch((e) => log("tunnel", e.code, e.message));
  }
  return inv();
`
  }
];

/**
 * A nether portal from carried obsidian: a frame 4 wide and 5 high three blocks south of the
 * bot, cleared first, with cobblestone under the bottom row where the ground dips. Then light it
 * and go through.
 */
const ENTER_NETHER = `
  if (mc.observe().dimension === "the_nether") return "already there";
  const p = mc.observe().position;
  const air = (c) => { const b = mc.blockAt(c); return b && (b.name.endsWith("air") || b.name === "nether_portal"); };
  // The flattest spot nearby: the four cells under the frame solid, as few blocks in the frame to clear as possible.
  let best = null;
  for (let ox = -6; ox <= 6; ox++) for (let oz = -6; oz <= 6; oz++) for (const alongX of [true, false]) {
    if (Math.abs(ox) < 2 && Math.abs(oz) < 2) continue;
    const bx = Math.floor(p.x) + ox, bz = Math.floor(p.z) + oz;
    // Ground level at the first column: the lowest free cell above solid ground, near the bot's height.
    let gy = null;
    for (let y = Math.floor(p.y) + 3; y >= Math.floor(p.y) - 3; y--) {
      if (mc.blockAt({ x: bx, y: y - 1, z: bz })?.solid && air({ x: bx, y, z: bz })) { gy = y; break; }
    }
    if (gy === null) continue;
    const cell = (dx, dy) => (alongX ? { x: bx + dx, y: gy + dy, z: bz } : { x: bx, y: gy + dy, z: bz + dx });
    let supports = 0, toClear = 0;
    for (let dx = 0; dx < 4; dx++) {
      if (mc.blockAt(cell(dx, -1))?.solid) supports++;
      for (let dy = 0; dy <= 4; dy++) if (!air(cell(dx, dy))) toClear++;
    }
    const score = (4 - supports) * 10 + toClear + Math.hypot(ox, oz) * 0.1;
    if (!best || score < best.score) best = { score, cell };
  }
  if (!best) throw new Error("no spot for a portal frame within 6 blocks");
  const at = best.cell;
  log("frame at", JSON.stringify(at(0, 0)), "score", best.score);
  if (mc.findBlocks("nether_portal", { maxDistance: 16 }).length === 0) {
    for (let dx = 0; dx < 4; dx++) for (let dy = 0; dy <= 4; dy++) {
      const c = at(dx, dy);
      const b = mc.blockAt(c);
      if (!air(c) && b.name !== "obsidian") await mc.mine(c, { allowNoDrop: true });
    }
    for (let dx = 0; dx < 4; dx++) {
      const below = at(dx, -1);
      if (mc.blockAt(below).solid) continue;
      // Fill a dip from its bottom up.
      const deeper = { ...below, y: below.y - 1 };
      if (!mc.blockAt(deeper).solid) await mc.place("cobblestone", deeper).catch((e) => log("fill", e.code));
      await mc.place("cobblestone", below);
    }
    const frame = [];
    for (let dx = 0; dx < 4; dx++) frame.push(at(dx, 0));
    for (let dy = 1; dy <= 3; dy++) frame.push(at(0, dy), at(3, dy));
    for (let dx = 0; dx < 4; dx++) frame.push(at(dx, 4));
    // The pathfinder may have used the dug-up dirt as scaffolding in the frame meanwhile: clear again right before.
    const clear = async (c) => { if (!air(c) && mc.blockAt(c).name !== "obsidian") await mc.mine(c, { allowNoDrop: true }); };
    for (const c of frame) {
      if (mc.blockAt(c).name === "obsidian") continue;
      await clear(c);
      await mc.place("obsidian", c);
    }
    for (let dx = 1; dx <= 2; dx++) for (let dy = 1; dy <= 3; dy++) await clear(at(dx, dy));
    const lit = await mc.useOn("flint_and_steel", at(1, 1));
    log("lit", JSON.stringify(lit.changed));
  }
  return await mc.enterPortal();
`;

/** Water over the lava pool, the water back into the bucket, then the obsidian; again where lava is left. */
const MAKE_OBSIDIAN = `
  const has = () => mc.inventory().obsidian ?? 0;
  const free = (c) => { const b = mc.blockAt(c); return b && b.name.endsWith("air"); };
  const tried = new Set();
  for (let round = 0; has() < 10 && round < 8; round++) {
    // A dry cell on solid ground beside the pool, at the level above the lava: water poured there runs over the lava.
    let spot = null;
    for (const lava of mc.findBlocks("lava", { maxDistance: 24, count: 64 })) {
      for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const c = { x: lava.position.x + dx, y: lava.position.y + 1, z: lava.position.z + dz };
        const floor = mc.blockAt({ ...c, y: c.y - 1 });
        if (free(c) && floor && floor.solid && !tried.has(JSON.stringify(c))) { spot = c; break; }
      }
      if (spot) break;
    }
    if (spot) {
      tried.add(JSON.stringify(spot));
      const poured = await mc.useOn("water_bucket", spot);
      log("poured", JSON.stringify(spot), JSON.stringify(poured.changed));
      await mc.wait(1500);
      const back = await mc.useOn("bucket", spot);
      log("took the water back", back.item.after);
      await mc.wait(2000);
    }
    const want = 10 - has();
    if (want > 0 && mc.findBlocks("obsidian", { maxDistance: 24 }).length > 0) {
      try {
        await mc.collect("obsidian", want, { maxDistance: 24 });
      } catch (e) {
        if (e.code !== "not_found") throw e;
        log("obsidian left that is safe to dig:", JSON.stringify(e.data));
      }
    }
    if (!spot && has() < 10 && mc.findBlocks("obsidian", { maxDistance: 24 }).length === 0) break;
  }
  return mc.inventory();
`;

/** Blaze rods with the bow: to the spawner, shoot every blaze in sight, heal in between. The count comes from the goal. */
const BLAZE_RODS_WITH_BOW = `
  const want = Number((GOAL.match(/Obtain (\\d+) blaze rods/) ?? [])[1] ?? 1);
  const rods = () => mc.inventory().blaze_rod ?? 0;
  for (let leg = 0; rods() < want && leg < 60; leg++) {
    if (mc.observe().health < 12) {
      if (mc.observe().food < 20) await mc.eat().catch(() => undefined);
      await mc.wait(6000);
      continue;
    }
    const blazes = mc.nearbyEntities({ name: "blaze", maxDistance: 32 });
    if (blazes.length > 0 && (mc.inventory().arrow ?? 0) > 0) {
      try {
        const r = await mc.shoot(blazes[0].id, { shots: 6, timeoutMs: 30000 });
        log("shot", JSON.stringify(r));
      } catch (e) {
        if (!["not_found", "timeout", "unreachable"].includes(e.code)) throw e;
        log("shoot", e.code, e.message);
        await mc.attack(blazes[0].id, { timeoutMs: 20000 }).catch((e2) => log("attack", e2.code));
      }
      // Rods dropped out of the way: pick up what lies close.
      for (const item of mc.nearbyEntities({ name: "item", maxDistance: 12 })) {
        if (item.item?.name === "blaze_rod") await mc.goTo(item.position, { range: 0, timeoutMs: 15000 }).catch(() => undefined);
      }
      continue;
    }
    const [spawner] = mc.findBlocks("spawner", { maxDistance: 128, count: 1 });
    if (spawner && spawner.distance > 8) {
      await mc.goTo(spawner.position, { range: 6, timeoutMs: 240000 }).catch((e) => log("to spawner", e.code, e.message));
    } else if (spawner) {
      await mc.wait(4000);
    } else {
      const bricks = mc.findBlocks("nether_bricks", { maxDistance: 96, count: 40 });
      if (bricks.length === 0) throw new Error("no fortress blocks within 96");
      const far = bricks[bricks.length - 1];
      await mc.goTo(far.position, { range: 3, timeoutMs: 180000 }).catch((e) => log("to bricks", e.code, e.message));
    }
  }
  return mc.inventory();
`;

/** Ender pearls: fight the nearest enderman in melee (arrows do not hit them), pick up the pearls. */
const ENDER_PEARLS = `
  const want = Number((GOAL.match(/Obtain (\\d+) ender pearls/) ?? [])[1] ?? 1);
  const pearls = () => mc.inventory().ender_pearl ?? 0;
  for (let round = 0; pearls() < want && round < 40; round++) {
    if (mc.observe().health < 12) {
      if (mc.observe().food < 20) await mc.eat().catch(() => undefined);
      await mc.wait(6000);
      continue;
    }
    const [enderman] = mc.nearbyEntities({ name: "enderman", maxDistance: 48 });
    if (!enderman) {
      // None in sight: walk a stretch through the forest.
      const p = mc.observe().position;
      const [dx, dz] = [[24, 0], [0, 24], [-24, 0], [0, -24]][round % 4];
      await mc.goTo({ x: p.x + dx, y: p.y, z: p.z + dz }, { range: 4, timeoutMs: 60000 }).catch((e) => log("walk", e.code));
      continue;
    }
    try {
      const r = await mc.attack(enderman.id, { timeoutMs: 40000 });
      log("fought", JSON.stringify(r));
    } catch (e) {
      if (!["not_found", "timeout", "unreachable", "stuck"].includes(e.code)) throw e;
      log("fight", e.code, e.message);
    }
    for (const item of mc.nearbyEntities({ name: "item", maxDistance: 16 })) {
      if (item.item?.name === "ender_pearl") await mc.goTo(item.position, { range: 0, timeoutMs: 20000 }).catch(() => undefined);
    }
  }
  return mc.inventory();
`;

/**
 * The stronghold by two throws: an eye from here, a second one 60 blocks to the side, the
 * crossing of the two lines. There the staircase down, then the portal room by sight.
 */
const FIND_STRONGHOLD = `
  const near = () => mc.findBlocks("end_portal_frame", { maxDistance: 16, count: 1 }).length > 0;
  if (near()) return "already there";
  async function throwEye() {
    const r = await mc.useItem("ender_eye");
    log("eye", JSON.stringify(r.eye));
    return { at: mc.observe().position, d: r.eye.direction };
  }
  const a = await throwEye();
  // Sideways to the first direction, 60 blocks; the other side if that way is blocked.
  const side = { x: -a.d.z, z: a.d.x };
  for (const sign of [1, -1]) {
    await mc.goTo({ x: a.at.x + sign * side.x * 60, z: a.at.z + sign * side.z * 60 }, { range: 4, timeoutMs: 120000 }).catch((e) => log("side", sign, e.code));
    const p = mc.observe().position;
    if (Math.hypot(p.x - a.at.x, p.z - a.at.z) >= 40) break;
  }
  const b = await throwEye();
  // a.at + s * a.d = b.at + t * b.d
  const det = a.d.x * -b.d.z - a.d.z * -b.d.x;
  if (Math.abs(det) < 0.05) throw new Error("the two throws are parallel");
  const rx = b.at.x - a.at.x, rz = b.at.z - a.at.z;
  const s = (rx * -b.d.z - rz * -b.d.x) / det;
  let target = { x: a.at.x + s * a.d.x, z: a.at.z + s * a.d.z };
  log("estimate", JSON.stringify(target), "from", Math.round(s), "blocks along the first line");
  for (let leg = 0; leg < 6 && !near(); leg++) {
    const p = mc.observe().position;
    const dist = Math.hypot(target.x - p.x, target.z - p.z);
    if (dist > 24) {
      // Walk most of the way at the surface level the pathfinder likes, then check with another eye.
      const step = Math.min(dist - 8, 160);
      const to = { x: p.x + ((target.x - p.x) / dist) * step, z: p.z + ((target.z - p.z) / dist) * step };
      await mc.goTo(to, { range: 6, timeoutMs: 240000 }).catch((e) => log("walk", e.code, e.message));
      if (Math.hypot(target.x - mc.observe().position.x, target.z - mc.observe().position.z) > 40) {
        const c = await throwEye();
        const det2 = c.d.x * -a.d.z - c.d.z * -a.d.x;
        if (Math.abs(det2) > 0.05) {
          const qx = a.at.x - c.at.x, qz = a.at.z - c.at.z;
          const u = (qx * -a.d.z - qz * -a.d.x) / det2;
          target = { x: c.at.x + u * c.d.x, z: c.at.z + u * c.d.z };
          log("estimate now", JSON.stringify(target));
        }
      }
      continue;
    }
    // Over it: down the staircase, then to the frames the search can see.
    const frames = mc.findBlocks("end_portal_frame", { maxDistance: 96, count: 1 });
    if (frames.length > 0) {
      await mc.goTo(frames[0].position, { range: 8, timeoutMs: 300000 }).catch((e) => log("to frames", e.code, e.message));
      continue;
    }
    const down = await mc.digDown(Math.max(-40, mc.observe().position.y - 40), { maxSteps: 60 });
    log("down", JSON.stringify(down.position), down.stoppedBecause ?? "");
    const deeper = mc.findBlocks("end_portal_frame", { maxDistance: 96, count: 1 });
    if (deeper.length > 0) await mc.goTo(deeper[0].position, { range: 8, timeoutMs: 300000 }).catch((e) => log("to frames", e.code, e.message));
  }
  return { position: mc.observe().position, near: near() };
`;

/** Every frame that lacks an eye gets one, then through the portal. */
const ENTER_END = `
  const frames = mc.findBlocks("end_portal_frame", { maxDistance: 24, count: 12 });
  log("frames", frames.length);
  for (const f of frames) {
    const b = mc.blockAt(f.position);
    if (b.properties && b.properties.eye) continue;
    const r = await mc.useOn("ender_eye", f.position);
    log("eye into", JSON.stringify(f.position), JSON.stringify(r.properties ?? r.changed));
  }
  return await mc.enterPortal();
`;

/** w1: kill sheep until three wool are of one colour, walking further out when none is in sight; then the bed. */
const BED_FROM_SHEEP = `
  const wool = () => Object.entries(mc.inventory()).filter(([name]) => name.endsWith("_wool")).sort((a, b) => b[1] - a[1]);
  const legs = [[32, 0], [0, 32], [-32, 0], [-32, 0], [0, -32], [0, -32], [32, 0], [32, 0], [0, 32]];
  let leg = 0;
  for (let round = 0; round < 40 && (wool()[0]?.[1] ?? 0) < 3; round++) {
    const [sheep] = mc.nearbyEntities({ name: "sheep", maxDistance: 48 });
    if (!sheep) {
      const p = mc.observe().position;
      const [dx, dz] = legs[leg++ % legs.length];
      log("no sheep in sight; walking", dx, dz);
      await mc.goTo({ x: p.x + dx, z: p.z + dz }, { range: 4, timeoutMs: 60000 }).catch((e) => log("walk", e.code));
      continue;
    }
    try {
      const r = await mc.attack(sheep.id, { timeoutMs: 30000 });
      log("sheep", JSON.stringify(r.collected));
    } catch (e) {
      if (!["not_found", "timeout", "unreachable", "stuck"].includes(e.code)) throw e;
      log("fight", e.code);
    }
  }
  const [best] = wool();
  if (!best || best[1] < 3) throw new Error("no three wool of one colour: " + JSON.stringify(wool()));
  if (mc.findBlocks("crafting_table", { maxDistance: 12 }).length === 0) await mc.placeNearby("crafting_table");
  await mc.craft(best[0].replace(/_wool$/, "_bed"));
  return mc.inventory();
`;

/** w2: the chest's position and the count come from the goal. */
const CHEST_TARGET = `
  const [, wantText, cx, cy, cz] = GOAL.match(/Put (\\d+) iron ingots into the chest at x=(-?\\d+), y=(-?\\d+), z=(-?\\d+)/);
  const WANT = Number(wantText);
  const CHEST = { x: Number(cx), y: Number(cy), z: Number(cz) };
`;

/**
 * w2: iron ore until raw iron and ingots make the count. With none in range it goes down towards
 * y 16; where that is blocked (water on every side), or ore after ore cannot be reached, it walks
 * 24 blocks on and looks again.
 */
const IRON_FOR_CHEST = `
  const skipped = new Set();
  const enough = () => has("raw_iron") + has("iron_ingot") >= WANT;
  const legs = [[24, 0], [0, 24], [-24, 0], [0, -24]];
  let leg = 0;
  const moveOn = async () => {
    const p = mc.observe().position;
    const [dx, dz] = legs[leg++ % legs.length];
    log("moving on", dx, dz);
    await mc.goTo({ x: p.x + dx, y: p.y, z: p.z + dz }, { range: 3, timeoutMs: 90000 }).catch((e) => log("move", e.code));
  };
  for (let round = 0; !enough() && round < 14; round++) {
    const ores = mc.findBlocks("*iron_ore", { maxDistance: 64, count: 24 }).filter((o) => !skipped.has(JSON.stringify(o.position)));
    log("round", round, "iron ore candidates", ores.length);
    if (ores.length === 0) {
      const y = mc.observe().position.y;
      if (y > 20) {
        const down = await mc.digDown(16, { maxSteps: 60 }).catch((e) => ({ reached: false, stoppedBecause: e.code }));
        log("down", JSON.stringify(down.position ?? null), down.stoppedBecause ?? "reached");
        if (mc.observe().position.y < y - 3) continue;
      }
      await moveOn();
      continue;
    }
    let unreachableInARow = 0;
    for (const ore of ores.slice(0, 10)) {
      if (enough()) break;
      try {
        const result = await mc.mine(ore.position);
        unreachableInARow = 0;
        log("mined", result.mined.name, "got", JSON.stringify(result.collected));
      } catch (e) {
        if (!["unreachable", "stuck", "not_found", "failed", "timeout", "cannot_dig", "lava_nearby"].includes(e.code)) throw e;
        skipped.add(JSON.stringify(ore.position));
        log("skipped", JSON.stringify(ore.position), e.code);
        if (++unreachableInARow >= 3) break;
      }
    }
    if (unreachableInARow >= 3) await moveOn();
  }
  return inv();
`;

/** w2: smelt what is needed, with coal, in the kit's furnace placed here. */
const SMELT_FOR_CHEST = `
  const toSmelt = Math.min(has("raw_iron"), Math.max(0, WANT - has("iron_ingot")));
  if (toSmelt > 0) {
    if (mc.findBlocks("furnace", { maxDistance: 12 }).length === 0) {
      if (has("furnace") === 0) {
        await ensureTable();
        await mc.craft("furnace");
      }
      await placeHere("furnace");
    }
    const result = await mc.smelt("raw_iron", toSmelt, has("coal") > 0 ? { fuel: "coal" } : {});
    log("smelted", JSON.stringify(result));
  }
  return inv();
`;

/** w2: back to the chest and in with the ingots. */
const DEPOSIT_IN_CHEST = `
  // deposit walks to the chest itself; from a cave the first walk can stall, so try again from nearer.
  for (let attempt = 0; attempt < 4; attempt++) {
    try {
      const r = await mc.deposit({ iron_ingot: WANT }, { position: CHEST });
      return r.chest.items;
    } catch (e) {
      if (!["stuck", "unreachable", "timeout"].includes(e.code) || attempt === 3) throw e;
      log("to the chest", e.code, e.message);
      await mc.goTo({ x: CHEST.x, y: CHEST.y + 1, z: CHEST.z }, { range: 4 + 2 * attempt, timeoutMs: 120000 }).catch((e2) => log("walk", e2.code));
    }
  }
`;

/** w5 to w7: the count and the chest from the goal. */
const COBBLE_TARGET = `
  const [, wantText, cx, cy, cz] = GOAL.match(/Put (\\d+) cobblestone into the chest at x=(-?\\d+), y=(-?\\d+), z=(-?\\d+)/);
  const WANT = Number(wantText);
  const CHEST = { x: Number(cx), y: Number(cy), z: Number(cz) };
`;

/** w5 to w7: dry stone mined until there is enough cobblestone (any pickaxe digs it). */
const COBBLE_FOR_CHEST = `
  const wet = (p) => [[0, 1, 0], [1, 0, 0], [-1, 0, 0], [0, 0, 1], [0, 0, -1]].some(([dx, dy, dz]) => mc.blockAt({ x: p.x + dx, y: p.y + dy, z: p.z + dz })?.name === "water");
  const skipped = new Set();
  for (let tries = 0; has("cobblestone") < WANT && tries < 40; tries++) {
    const stone = mc.findBlocks("stone", { maxDistance: 32, count: 80 }).find((b) => !skipped.has(JSON.stringify(b.position)) && !wet(b.position));
    if (!stone) throw new Error("no dry stone within 32 blocks");
    try {
      await mc.mine(stone.position);
    } catch (e) {
      if (!["unreachable", "stuck", "failed", "timeout", "cannot_dig"].includes(e.code)) throw e;
      skipped.add(JSON.stringify(stone.position));
    }
  }
  return inv();
`;

/**
 * w5 to w7: to the chest first (from a pit the pathfinder builds its way up with the cobblestone
 * carried), more stone mined there if the way used some, then into the chest; the walk tried again
 * from nearer when it stalls.
 */
const COBBLE_IN_CHEST = `
  await mc.goTo({ x: CHEST.x, y: CHEST.y + 1, z: CHEST.z }, { range: 3, timeoutMs: 180000 }).catch((e) => log("walk", e.code));
  ${COBBLE_FOR_CHEST.replace("return inv();", "")}
  for (let attempt = 0; attempt < 4; attempt++) {
    try {
      const r = await mc.deposit({ cobblestone: WANT }, { position: CHEST });
      return r.chest.items;
    } catch (e) {
      if (!["stuck", "unreachable", "timeout"].includes(e.code) || attempt === 3) throw e;
      log("to the chest", e.code, e.message);
      await mc.goTo({ x: CHEST.x, y: CHEST.y + 1, z: CHEST.z }, { range: 4 + 2 * attempt, timeoutMs: 120000 }).catch((e2) => log("walk", e2.code));
    }
  }
`;

/** w3: torches from the kit, then one every 6 floor cells along the staircase and the tunnel, found from the entrance. */
const LIGHT_THE_MINE = `
  const [, ex, ey, ez] = GOAL.match(/is at x=(-?\\d+), y=(-?\\d+), z=(-?\\d+)/);
  const entrance = { x: Number(ex), y: Number(ey), z: Number(ez) };
  if ((mc.inventory().torch ?? 0) < 12) await mc.craft("torch", 16);
  const free = (p) => { const b = mc.blockAt(p); return b && (b.name.endsWith("air") || b.name.endsWith("torch")); };
  // The floor cells, column by column eastwards: the lowest free cell with a solid block under it.
  const floor = [];
  for (let dx = 0, y = entrance.y + 1; dx < 80; dx++) {
    let found = null;
    for (let cy = y + 1; cy >= y - 2; cy--) {
      const cell = { x: entrance.x + dx, y: cy, z: entrance.z };
      const under = mc.blockAt({ ...cell, y: cy - 1 });
      if (free(cell) && under && under.solid) { found = cell; break; }
    }
    if (!found) break;
    floor.push(found);
    y = found.y;
  }
  log("mine floor cells", floor.length, "from", JSON.stringify(floor[0]), "to", JSON.stringify(floor[floor.length - 1]));
  let placed = 0;
  for (let i = 4; i < floor.length; i += 6) {
    const cell = floor[i];
    if (mc.blockAt(cell)?.name.endsWith("torch")) continue;
    await mc.goTo(floor[Math.max(0, i - 2)], { range: 1, timeoutMs: 120000 });
    await mc.place("torch", cell);
    placed += 1;
  }
  const last = floor[floor.length - 1];
  if (last && !mc.blockAt(last)?.name.endsWith("torch")) {
    await mc.goTo(floor[floor.length - 3], { range: 1, timeoutMs: 120000 });
    await mc.place("torch", last);
    placed += 1;
  }
  return { placed, cells: floor.length, torchesLeft: mc.inventory().torch ?? 0 };
`;

interface ScriptEntry {
  matches: RegExp;
  /** Programs run one after the other; the run fails at the first that does not end "ok". */
  stages: Array<{ name: string; code: string; timeoutMs: number }>;
  /**
   * How often the stages start over from the first one after a stage was interrupted (a reflex,
   * a death) or timed out. Only for staged entries whose stages skip work that is already done.
   */
  restarts?: number;
}

const single = (matches: RegExp, timeoutMs: number, code: string): ScriptEntry => ({ matches, stages: [{ name: "main", code, timeoutMs }] });

const PROGRAMS: ScriptEntry[] = [
  // The second ladder first: its goals mention stone pickaxes and iron too.
  { matches: /^make a bed\./i, stages: [{ name: "bed", code: BED_FROM_SHEEP, timeoutMs: 600000 }], restarts: 4 },
  {
    matches: /^put \d+ iron ingots into the chest at/i,
    stages: [
      { name: "iron", code: `${STAGE_HELPERS}${CHEST_TARGET}${IRON_FOR_CHEST}`, timeoutMs: 600000 },
      { name: "smelt", code: `${STAGE_HELPERS}${CHEST_TARGET}${SMELT_FOR_CHEST}`, timeoutMs: 300000 },
      { name: "deposit", code: `${STAGE_HELPERS}${CHEST_TARGET}${DEPOSIT_IN_CHEST}`, timeoutMs: 360000 }
    ],
    // A fight interrupts a stage after a second or two, again and again while the mobs keep coming.
    restarts: 12
  },
  { matches: /^i need light down in the mine/i, stages: [{ name: "torches", code: LIGHT_THE_MINE, timeoutMs: 600000 }], restarts: 4 },
  {
    matches: /^put \d+ cobblestone into the chest at/i,
    stages: [
      { name: "cobblestone", code: `${STAGE_HELPERS}${COBBLE_TARGET}${COBBLE_FOR_CHEST}`, timeoutMs: 300000 },
      { name: "deposit", code: `${STAGE_HELPERS}${COBBLE_TARGET}${COBBLE_IN_CHEST}`, timeoutMs: 360000 }
    ],
    restarts: 12
  },
  // The Nether rungs come first: their goals mention a diamond pickaxe too.
  single(/get into the nether/i, 300000, ENTER_NETHER),
  { matches: /obtain 10 obsidian/i, stages: [{ name: "obsidian", code: MAKE_OBSIDIAN, timeoutMs: 600000 }], restarts: 2 },
  { matches: /blaze rods?\. you are in the nether/i, stages: [{ name: "blaze_rods", code: BLAZE_RODS_WITH_BOW, timeoutMs: 600000 }], restarts: 8 },
  { matches: /ender pearls\. you are in a warped forest/i, stages: [{ name: "ender_pearls", code: ENDER_PEARLS, timeoutMs: 600000 }], restarts: 4 },
  { matches: /find the stronghold/i, stages: [{ name: "stronghold", code: FIND_STRONGHOLD, timeoutMs: 600000 }], restarts: 4 },
  // Silverfish from the portal room's spawner interrupt it; it skips the frames already filled when it starts over.
  { matches: /enter the end\. you are in a stronghold/i, stages: [{ name: "enter_end", code: ENTER_END, timeoutMs: 300000 }], restarts: 8 },
  {
    matches: /diamond.*empty inventory/i,
    stages: [...IRON_PICKAXE_STAGES, ...DIAMOND_STAGES].map((stage) => ({ ...stage, code: `${STAGE_HELPERS}${stage.code}` })),
    restarts: 4
  },
  {
    matches: /diamond/i,
    stages: DIAMOND_STAGES.map((stage) => ({ ...stage, code: `${STAGE_HELPERS}${stage.code}` })),
    restarts: 4
  },
  {
    matches: /iron pickaxe/i,
    stages: IRON_PICKAXE_STAGES.map((stage) => ({ ...stage, code: `${STAGE_HELPERS}${stage.code}` })),
    restarts: 4
  },
  single(
    /stone pickaxe/i,
    600000,
    `${MAKE_WOODEN_PICKAXE}
  // Stone drops cobblestone only when mined with a pickaxe; mine() picks it on its own. collect()
  // counts blocks mined, not items gained (a drop can fall out of reach): until three are carried.
  for (let tries = 0; (mc.inventory().cobblestone ?? 0) < 3 && tries < 6; tries++) {
    await mc.collect("stone", 3 - (mc.inventory().cobblestone ?? 0), { maxDistance: 32 });
  }
  // The table may be out of reach by now: back to it when it is near, else a new one (3 planks are
  // left after the wooden pickaxe, one short of a table: a log more when needed).
  if (mc.findBlocks("crafting_table", { maxDistance: 12 }).length === 0) {
    const [table] = mc.findBlocks("crafting_table", { maxDistance: 48 });
    if (table) {
      await mc.goTo(table.position, { range: 3 });
    } else {
      const planks = Object.entries(mc.inventory()).find(([n, c]) => n.endsWith("_planks") && c >= 4);
      if (!planks) {
        const got = await mc.collect("*_log", 1, { maxDistance: 48 });
        const wood = Object.keys(got.collected).find((n) => n.endsWith("_log"));
        if (wood) await mc.craft(wood.replace(/_log$/, "_planks"), 4);
      }
      await mc.craft("crafting_table");
      await mc.placeNearby("crafting_table");
    }
  }
  await mc.craft("stone_pickaxe");
  log("inventory", mc.inventory());
`
  ),
  // mount1 (v1-into-a-boat): into the boat that lies there, and seated until the run's check has seen it.
  single(/^a boat lies on the ground/i, 60000, `const got = await mc.mount("boat"); await mc.wait(8000); return got;`),
  // mount2 (v3-ride-to-a-place; mount3: v4-ride-up-a-terrace, the same program): onto the saddled horse, ridden to the place, and seated there until the run's check has seen it.
  single(
    /^a tame horse with a saddle/i,
    110000,
    `
  const [, x, z] = GOAL.match(/ride it to x=(-?\\d+), z=(-?\\d+)/);
  const got = await mc.mount("horse");
  log("on it", got.text);
  const rode = await mc.goTo({ x: Number(x), z: Number(z) }, { range: 2, timeoutMs: 90000 });
  log("rode", rode);
  await mc.wait(8000);
  return rode;
`
  ),
  single(/wooden pickaxe/i, 400000, MAKE_WOODEN_PICKAXE),
  single(
    /\blog\b/i,
    170000,
    `
  const result = await mc.collect("*_log", 1, { maxDistance: 64 });
  log("collected", result.collected);
`
  ),
  // "Place a cobblestone block at exactly x=.., y=.., z=.."
  single(
    /place a (\w+) block at exactly x=(-?\d+), y=(-?\d+), z=(-?\d+)/i,
    110000,
    `
  const [, item, x, y, z] = GOAL.match(/place a (\\w+) block at exactly x=(-?\\d+), y=(-?\\d+), z=(-?\\d+)/i);
  const target = { x: Number(x), y: Number(y), z: Number(z) };
  // Build a pillar from the ground up to the target. Levels inside the ground are occupied and skipped.
  let level = target.y;
  while (level > target.y - 8 && !mc.blockAt({ x: target.x, y: level - 1, z: target.z }).solid) level -= 1;
  for (; level <= target.y; level++) {
    await mc.place(item, { x: target.x, y: level, z: target.z });
  }
  log("placed up to", target);
`
  )
];

interface ScriptTask {
  goal: string;
  urgent: boolean;
}

/**
 * Hand-written programs, no LLM, with a queue as the brain agent has one: the scenario's goal first,
 * later tasks in turn, an urgent one interrupting a normal one (which starts its stages again
 * afterwards; they skip what the inventory shows done), and, unless BRAIN_IDLE_SHELTER=off, the idle
 * routine while nothing is left.
 */
/**
 * What the script agent makes of an owner's line, by plain patterns (the brain agent asks the model):
 * a task it has a program for, a question about where it is or what it does, or a quick order.
 */
export function readScriptLine(text: string): { kind: "task"; goal: string } | { kind: "where" } | { kind: "doing" } | { kind: "unclear" } | { kind: "order"; order: Omit<Order, "player"> } | null {
  const t = text.toLowerCase();
  if (/where are you/.test(t)) return { kind: "where" };
  if (/what are you doing|what do you do/.test(t)) return { kind: "doing" };
  const give = /give me (\d+|all|a|an|one)?\s*(?:of )?(?:your )?([a-z_ ]+?)\s*(?:,|\.|\?|!|please|$)/.exec(t);
  if (give) {
    const n = give[1] === "all" ? "all" : /^\d+$/.test(give[1] ?? "") ? Number(give[1]) : 1;
    return { kind: "order", order: { kind: "give", item: give[2].trim().replace(/ /g, "_"), count: n } };
  }
  // mount1: the seat's two orders.
  if (/\bget (in|on)\b|hop in/.test(t)) return { kind: "order", order: { kind: "mount", ...(/horse/.test(t) ? { item: "horse" } : /minecart/.test(t) ? { item: "minecart" } : {}) } };
  if (/\bget (out|off)\b/.test(t)) return { kind: "order", order: { kind: "dismount" } };
  if (/follow me/.test(t)) return { kind: "order", order: { kind: "follow" } };
  if (/come here|come to me/.test(t)) return { kind: "order", order: { kind: "come" } };
  if (/\bstop\b|wait here|stay here/.test(t)) return { kind: "order", order: { kind: "wait" } };
  if (/stone pickaxe/.test(t)) return { kind: "task", goal: "Obtain a stone pickaxe." };
  if (/something to dig|a tool|dig with/.test(t)) return { kind: "unclear" };
  return null;
}

export const scriptAgent: AgentAdapter = {
  name: "script",
  description: "Hand-written programs run through run_program, no LLM. Shows what the body's actions can do.",
  async start({ bot, goal, trace, owners = [] }) {
    if (goal.trim() && !PROGRAMS.some((p) => p.matches.test(goal))) {
      throw new Error(`script agent has no program for the goal "${goal}"`);
    }
    const body = new Body(bot);
    const shelter = (process.env.BRAIN_IDLE_SHELTER ?? "").trim().toLowerCase() !== "off";
    const queue: ScriptTask[] = goal.trim() ? [{ goal, urgent: false }] : [];
    const ended: Array<{ goal: string; outcome: string; claimedSuccess?: boolean; summary: string }> = [];
    let current: ScriptTask | null = null;
    let setAside = false;
    let stopped = false;
    let idleSince: number | null = null;
    let wake: (() => void) | null = null;
    // Talking, by patterns: owners' tasks and orders, answers from what the script knows, anyone else refused.
    setGiveRecipients(bot, owners);
    const isOwner = (name: string): boolean => owners.some((o) => o.toLowerCase() === name.toLowerCase());
    const byOf = new Map<ScriptTask, string>();
    let pendingOrder: Order | null = null;
    let runningOrder: Order | null = null;
    const toldOff = new Map<string, number>();
    let heardCursor = body.events.cursor();
    const whisperTo = (player: string, text: string): void => {
      void body
        .api()
        .whisper(player, text)
        .then(() => trace("talk_said", { to: player, whisper: true, text }), (error: unknown) => trace("talk_said_error", { error: String(error) }));
    };
    const hear = setInterval(() => {
      const events = body.events.since(heardCursor);
      heardCursor = body.events.cursor();
      for (const e of events) {
        if (e.type !== "heard") continue;
        const addressed = e.whisper || e.text.toLowerCase().includes(bot.username.toLowerCase());
        trace("talk_heard", { from: e.from, text: e.text, whisper: e.whisper, owner: isOwner(e.from), addressed });
        if (!addressed) continue;
        if (!isOwner(e.from)) {
          // An answer at most, once a minute, never obedience.
          if (Date.now() - (toldOff.get(e.from) ?? 0) >= 60000) {
            toldOff.set(e.from, Date.now());
            whisperTo(e.from, "Sorry, I take tasks and orders only from my owners.");
          }
          continue;
        }
        const read = readScriptLine(e.text);
        if (!read) {
          whisperTo(e.from, "I did not understand that.");
        } else if (read.kind === "where") {
          const p = bot.entity.position;
          whisperTo(e.from, `I am at (${Math.round(p.x)}, ${Math.round(p.y)}, ${Math.round(p.z)}).`);
        } else if (read.kind === "doing") {
          whisperTo(e.from, current ? `I am working on: ${current.goal}` : runningOrder ? `I am on your order: ${runningOrder.kind}` : "Nothing; I wait for a task.");
        } else if (read.kind === "unclear") {
          whisperTo(e.from, "Which tool should I make: a stone pickaxe or a shovel?");
        } else if (read.kind === "task") {
          const task: ScriptTask = { goal: read.goal, urgent: false };
          byOf.set(task, e.from);
          queue.push(task);
          idleSince = null;
          whisperTo(e.from, `Got it: ${read.goal.replace(/\.$/, "")}.`);
          wake?.();
        } else if (read.order.kind === "wait") {
          pendingOrder = null;
          if (runningOrder) body.interrupt(`${e.from} said wait`);
          whisperTo(e.from, "Stopping here.");
        } else {
          pendingOrder = { ...read.order, player: e.from } as Order;
          if (runningOrder) body.interrupt("a new order");
          whisperTo(
            e.from,
            read.order.kind === "come" ? "On my way to you." :
            read.order.kind === "follow" ? "Following you." :
            read.order.kind === "mount" ? (read.order.item ? `Getting onto the ${read.order.item}.` : "Getting in with you.") :
            read.order.kind === "dismount" ? "Getting off." :
            `Coming to hand you ${String(read.order.count)} ${String(read.order.item)}.`
          );
          idleSince = null;
          wake?.();
        }
      }
    }, 400);

    /** One task's stages; "set_aside" when an urgent task interrupted it. */
    const runTask = async (task: ScriptTask): Promise<{ outcome: string; claimedSuccess?: boolean; summary: string }> => {
      const entry = PROGRAMS.find((p) => p.matches.test(task.goal));
      if (!entry) return { outcome: "gave_up", claimedSuccess: false, summary: `no program for "${task.goal}"` };
      let restarts = 0;
      for (let i = 0; i < entry.stages.length && !stopped; i++) {
        const stage = entry.stages[i];
        // The program gets the task text as a constant; everything else it must find out through mc.
        const code = `const GOAL = ${JSON.stringify(task.goal)};\n${stage.code}`;
        const result = await body.runProgram(code, { timeoutMs: stage.timeoutMs });
        trace("program_result", {
          goal: task.goal,
          stage: stage.name,
          status: result.status,
          error: result.error,
          value: result.value,
          logs: result.logs,
          durationMs: result.durationMs,
          events: result.events.filter((e) => e.type !== "chat"),
          inventory: result.observation.inventory
        });
        if (result.status === "ok") continue;
        if (setAside) return { outcome: "set_aside", summary: "an urgent task came" };
        if (!stopped && (result.status === "interrupted" || result.status === "timeout") && restarts < (entry.restarts ?? 0)) {
          restarts += 1;
          trace("script_restart", { stage: stage.name, restarts, reason: result.error?.message ?? result.status });
          // After a death the client needs a moment for the respawn and the emptied inventory.
          await new Promise((resolve) => setTimeout(resolve, 3000));
          i = -1;
          continue;
        }
        const where = entry.stages.length > 1 ? ` in stage ${stage.name}` : "";
        return { outcome: "gave_up", claimedSuccess: false, summary: `${result.status}${where}: ${result.error?.message ?? "no details"}` };
      }
      return stopped ? { outcome: "stopped", summary: "stopped" } : { outcome: "finished", claimedSuccess: true, summary: "the programs ran" };
    };

    const waitForTask = async (): Promise<void> => {
      const since = Date.now();
      idleSince = since;
      trace("agent_idle_start", { llmCalls: 0 });
      const routine = new AbortController();
      const running = shelter ? idleRoutine(brainBody(body), trace)(routine.signal) : Promise.resolve();
      await new Promise<void>((resolve) => {
        wake = resolve;
      });
      wake = null;
      routine.abort("a task came");
      body.interrupt("a task came");
      await running.catch(() => undefined);
      trace("agent_idle_end", { seconds: (Date.now() - since) / 1000, llmCallsDuring: 0 });
      idleSince = null;
    };

    const finished = (async (): Promise<AgentFinish> => {
      while (!stopped) {
        if (pendingOrder) {
          const order: Order = pendingOrder;
          pendingOrder = null;
          runningOrder = order;
          trace("agent_order_start", { ...order });
          for (let round = 0; round < orderRepeats(order) && !stopped && runningOrder === order && !pendingOrder; round++) {
            const result = await body.runProgram(orderProgram(order), { timeoutMs: order.kind === "follow" ? 600000 : 90000 });
            trace("agent_order_end", { ...order, status: result.status, value: result.value ?? null, error: result.error ?? null });
            if (result.status !== "timeout") break;
          }
          runningOrder = null;
          continue;
        }
        const index = queue.findIndex((t) => t.urgent);
        const next = queue.splice(index >= 0 ? index : 0, 1)[0];
        if (!next) {
          await waitForTask();
          continue;
        }
        current = next;
        setAside = false;
        trace("agent_task_start", { goal: next.goal, urgent: next.urgent });
        const end = await runTask(next);
        current = null;
        trace("agent_task_end", { goal: next.goal, ...end });
        const by = byOf.get(next);
        if (by && end.outcome !== "set_aside" && end.outcome !== "stopped") whisperTo(by, end.outcome === "finished" ? `Done: ${next.goal.replace(/\.$/, "")}.` : `I gave up on ${next.goal.replace(/\.$/, "")}: ${end.summary}`.slice(0, 200));
        if (end.outcome === "set_aside") {
          // Back in front of the normal tasks; the urgent one is taken first.
          queue.unshift(next);
          continue;
        }
        ended.push({ goal: next.goal, ...end });
      }
      return { claimedSuccess: false, note: "stopped" };
    })();

    return {
      finished,
      stop: async () => {
        stopped = true;
        clearInterval(hear);
        body.interrupt("the run ended");
        wake?.();
      },
      usage: () => NO_USAGE,
      addTask: (task) => {
        queue.push(task);
        // Not idle from this moment: the harness reads it at once.
        idleSince = null;
        if (task.urgent && current && !current.urgent) {
          setAside = true;
          body.interrupt("an urgent task came");
        }
        wake?.();
      },
      status: () => ({ idleSince, ended: [...ended] })
    };
  }
};
