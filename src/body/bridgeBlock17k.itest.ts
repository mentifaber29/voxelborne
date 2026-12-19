// Round 17k on the server (docs/phases/17k.md): the way back over the Nether's lava sea, where the lava bridge failed at one block
// and no second way was found (z17a-s1, f6d87da5, server 1, 152.9 min). The arms (BRIDGE17K_ARM "line" or "fix", default fix):
// lavaBridge.ts bridgeBlockKnobs.retry off (the line: one click a block) or on. BRIDGE17K_DIG "off" or "on" (default on):
// digConfirm.ts digConfirmKnobs.on, the second part of the round (the walk on from the bridge's end stood at the top of its tower:
// a server behind the client's dig clock finished the basalt with the next step's netherrack in its hand, 6 s late or never, and
// the client walked into ghost air; a walk's dig is now done when the server says so, the hand kept till then).
// The place (fixtures/sites/17k-z17a-s1-sea, read offline from server-data/world.z17a-s1-death, patched in the server's own Nether
// where it lies), as the run had it at 152.7 min: the death world's later blocks round the shore taken out (pillars, scaffolds,
// the failed bridge's five blocks), the run's first bridge (netherrack at y 33, x -2088, z 128 to 143) kept. The bot on its end at
// (-2087.5, 34, 143.6) facing south, the run's kit at 152.7 min (the pickaxe and sword new: the run's were worn to 25 and 2 uses),
// health 20, food 20, vanilla perception, the reflexes and the standstill watch on; the program the model wrote:
// `mc.goTo({ x: -2083, y: 33, z: 241 }, { range: 8, timeoutMs: 240000 })` (the portal 98 south), 300 s.
// The cases (BRIDGE17K names them, a comma list; BRIDGE17K_REPS the reps of each, default 4):
//   strider  the run's: a strider (no AI: it stays where it is put) on the lava under the bridge's sixth block, (-2087.5, 31.5,
//            149.5), its box up into that block's cell (31.5 to 33.2); it "walks on" (put 2 east, out of the cell) 1.5 s after the
//            bot comes to the fifth block's edge (z 149.1 or more): in the run it was out of the cell 1.3 s after the give-up.
//            BRIDGE17K_MOVE_MS sets that delay (a later one, 5000: the box waited out at the edge, not merely clicked past).
//   stays    the same strider, never moved: the honest give-up (what is in the cell). No AI: a blow does not push it either (the
//            game moves no mob without AI), so 18a's blows kill it.
//   still    18a: a strider with its AI but no speed of its own (movement_speed 0): it stands where it is put, as one standing on
//            there, and a blow pushes it as any (the knockback's case alone).
//   wander   a strider with its AI on, put in the same place: it goes as striders go.
//   clear    no strider: the walk alone (how far the place lets it go, and why not).
//   far      no strider, the bridge of 32 already built (to z 175) and the bot on its far end: the walk on from there alone
//            (17k's second part: the stall at the tower's top over the bridge, docs/phases/17k.md section 4).
// BRIDGE17K_STRIKE "off" or "on" (default on), round 18a (docs/phases/18a.md): lavaBridge.ts bridgeBlockKnobs.strike, a strider in
// the cell struck off the line (off: waited out, 17k's way; the line of 18a's drill). It acts with the arm `fix` (17k's retry) only.
// BRIDGE17K_INJECT=hand (the second part, docs/phases/17k.md section 4): a server whose hand is not the client's from a dig's
// start: from the moment the bot's tower over the bridge reaches feet 43.5 (the basalt over it next), for INJECT_MS, a hotbar pick
// of the client's pickaxe slot goes to the server as the pick of a slot with netherrack (the client digs with the pickaxe in its
// own view, the server with netherrack: basalt's 6.25 s, a second dig dropped); after it the server is told the client's slot.
// The put-back's case alone (the hand kept does not help there).
// BRIDGE17K_HOTBAR=run: the kit with the pickaxe in the hotbar's first slot, as the run's hotbar had it (152.8 min): the next
// step's block is taken by a hotbar pick, no click (the stall's case). BRIDGE17K_TICK_RATE=n: the server's tick rate set to n
// (`/tick rate`) for the walk and 20 again after it: a server some ticks behind the client's dig clock, made sure of.
// BRIDGE17K_TRACE=1 adds the walk's own events, the bot's place each second, the plugin's plans, every dig and place asked
// with its outcome to the rep's lines (BRIDGE17K_LOG), the server's own block changes and position corrections round the tower
// over the bridge (TOWER), and for a rep that did not end ok its last 15 s tick by tick and the blocks round the bot as the
// client sees them and as the server has them.
// Measured (one MEASURE line a rep): how the program ended, the seconds, where (and how far from the portal), the blocks placed,
// the legs said (walk_leg), the bridge's lines (lava_bridge), died, the lowest health, ticks in lava.
// Needs a running server (MC_SERVER, under lockrun; measured on server 3, docs/phases/17k.md sections 3 and 4):
//   BRIDGE17K=strider BRIDGE17K_ARM=line npx tsx tools/coordinator/lockrun.ts 3 "17k strider line" --limit 60 --
//     npx tsx --test --test-concurrency=1 --test-force-exit src/body/bridgeBlock17k.itest.ts
//   BRIDGE17K=far BRIDGE17K_HOTBAR=run BRIDGE17K_TICK_RATE=8 BRIDGE17K_DIG=off npx tsx tools/coordinator/lockrun.ts 3 "17k slow" ...
import fs from "node:fs";
import path from "node:path";
import { after, before, beforeEach, test } from "node:test";
import { Vec3 } from "vec3";
import type { Vec3Like } from "../core/worldState";
import { digConfirmKnobs } from "./digConfirm";
import { bridgeBlockKnobs, forgetLavaBridgePause } from "./lavaBridge";
import { stopNavigation } from "./nav";
import { OPEN, VANILLA, setPerception } from "./perception";
import { setReacting } from "./reacting";
import { readyShield } from "./shield";
import { openArena, type Arena } from "./testing/arena";
import type { SiteFixture } from "./testing/fixtures/dumpSite";
import { eventually, sleep } from "./testing/helpers";
import { patchSite, readSite, unloadSite } from "./testing/siteFixture";

const ONLY = (process.env.BRIDGE17K ?? "strider").split(",").map((s) => s.trim()).filter(Boolean);
const REPS = Number(process.env.BRIDGE17K_REPS ?? 4);
const ARM = (process.env.BRIDGE17K_ARM ?? "fix").trim().toLowerCase();
const MOVE_MS = Number(process.env.BRIDGE17K_MOVE_MS ?? 1500);
const DIG = (process.env.BRIDGE17K_DIG ?? "on").trim().toLowerCase();
/** 18a: bridgeBlockKnobs.strike, "off" or "on". */
const STRIKE = (process.env.BRIDGE17K_STRIKE ?? "on").trim().toLowerCase();
const INJECT = (process.env.BRIDGE17K_INJECT ?? "").trim().toLowerCase() === "hand";
const HOTBAR_RUN = (process.env.BRIDGE17K_HOTBAR ?? "").trim().toLowerCase() === "run";
const TICK_RATE = Number(process.env.BRIDGE17K_TICK_RATE ?? 0);
/** How long the injected hand lasts (ms). */
const INJECT_MS = Number(process.env.BRIDGE17K_INJECT_MS ?? 30000);
/** The injected hand: until when, and what it did (the rep's lines). */
const injected: { until: number; picks: number; say: ((line: string) => void) | null } = { until: 0, picks: 0, say: null };
const LOG_DIR = process.env.BRIDGE17K_LOG ?? "";
const TRACE = process.env.BRIDGE17K_TRACE === "1" || process.env.BRIDGE17K_TRACE === "2";
/** BRIDGE17K_TRACE=2: also the server's hand at each dig, asked over RCON (two commands a dig: more load). */
const TRACE_HAND = process.env.BRIDGE17K_TRACE === "2";
/** The walk's own events, said with BRIDGE17K_TRACE (nav.ts, walkOn.ts). */
const WALK_EVENTS = ["staged_walk", "partial_walked", "tower_replan", "place_cost_replan", "wedged_replan", "idle_replan", "lava_replan", "mode_replan", "surface_replan", "plan_held", "search_on", "search_stuck", "step_held", "edge_hold", "walk_mode",
  "path_reset", "jump_held", "corner_centred", "recentre_kept", "tower_floor_kept", "jump_kept", "floor_dig_held", "stale_jump", "onto_its_block", "lava_read_step", "pickaxe_first", "work_slice_held"];
/** With TRACE: where the dig and place wrappers say what was asked and how it went (the rep's lines), or nowhere between reps. */
let sink: ((line: string) => void) | null = null;
const TAG = "bridge17k";

let arena: Arena;
let deaths = 0;
const nether = (c: string): Promise<string> => arena.cmd(`execute in minecraft:the_nether run ${c}`);

const PORTAL = { x: -2083, y: 33, z: 241 };
const START = { x: -2087.5, y: 34, z: 143.6 };
/** With TRACE: the server's block changes in this box are said (the tower's top over the bridge, where the walk stood). */
const TOWER = { x0: -2090, x1: -2085, y0: 44, y1: 51, z0: 162, z1: 167 };
/** The far end of the bridge of 32 (the case `far`). */
const START_FAR = { x: -2087.5, y: 34, z: 175.6 };
/** A barrier cell over the box (its top y 62) to stand on while the place is put back (the start lies over the lava sea). */
const PARK = { x: -2084.5, y: 65, z: 190.5 };
/** The strider under the sixth block (-2088, 33, 149), and where it walks on to. */
const STRIDER = { x: -2087.5, y: 31.5, z: 149.5 };
const STRIDER_ON = { x: -2085.5, y: 31.5, z: 150.5 };
/** The death world's blocks round the shore that came after 152.7 min (all the bot's: the lava sea has none there): air. */
const LATER = { x0: -2092, x1: -2084, y0: 32, y1: 45, z0: 128, z1: 152 };
/** The run's first bridge (151.97 min, 32 from z 111 to 143), netherrack at y 33: in the box from z 128. */
const BRIDGE = { x: -2088, y: 33, z0: 128, z1: 143 };

/** z17a-s1's inventory at 152.7 min (worn: a golden helmet, iron chest, legs and boots; a shield in the off hand). */
const KIT: Array<[string, number]> = [
  ["netherrack", 64], ["netherrack", 47], ["cobblestone", 17], ["coal", 23], ["ender_pearl", 14], ["birch_log", 10], ["iron_ingot", 7], ["cooked_beef", 5], ["flint", 5], ["raw_gold", 5],
  ["warped_roots", 5], ["arrow", 4], ["warped_nylium", 4], ["oak_door", 3], ["warped_fungus", 3], ["white_wool", 3], ["cooked_porkchop", 2], ["crafting_table", 2], ["oak_boat", 2],
  ["shield", 1], ["stick", 2], ["feather", 1], ["flint_and_steel", 1], ["furnace", 1], ["iron_helmet", 1], ["iron_pickaxe", 1], ["iron_sword", 1], ["stone_sword", 1],
  ["warped_stem", 1], ["warped_wart_block", 1], ["water_bucket", 1]
];
/** The kit as given: with BRIDGE17K_HOTBAR=run the pickaxe first (the hotbar's first slot, as in the run). */
const KIT_GIVEN: Array<[string, number]> = HOTBAR_RUN ? [["iron_pickaxe", 1], ...KIT.filter(([item]) => item !== "iron_pickaxe")] : KIT;
const BUILD = new Set(["cobblestone", "netherrack", "cobbled_deepslate", "blackstone", "stone", "dirt", "andesite", "diorite", "granite", "deepslate", "end_stone", "basalt"]);
const built = (): number => arena.bot.inventory.items().filter((i) => BUILD.has(i.name)).reduce((n, i) => n + i.count, 0);
const carried = (): number => arena.bot.inventory.items().reduce((n, i) => n + i.count, 0);

/** The fixture as the run had the place at 152.7 min (LATER air but its lava, BRIDGE netherrack to z `bridgeTo`). */
function at152(site: SiteFixture, bridgeTo = BRIDGE.z1): SiteFixture {
  const palette = [...site.palette];
  const index = (state: string): number => {
    let i = palette.indexOf(state);
    if (i < 0) {
      i = palette.length;
      palette.push(state);
    }
    return i;
  };
  const AIR = index("minecraft:air");
  const ROCK = index("minecraft:netherrack");
  const K = site.kept;
  const rows: SiteFixture["rows"] = site.rows.map(([y, z, runs]) => {
    const cells: number[] = new Array(K.x1 - K.x0 + 1);
    for (const [dx, length, i] of runs) for (let k = 0; k < length; k++) cells[dx + k] = i;
    if (y >= LATER.y0 && y <= LATER.y1 && z >= LATER.z0 && z <= LATER.z1) {
      for (let x = LATER.x0; x <= LATER.x1; x++) if (!/lava/.test(palette[cells[x - K.x0]])) cells[x - K.x0] = AIR;
    }
    if (y === BRIDGE.y && z >= BRIDGE.z0 && z <= bridgeTo) cells[BRIDGE.x - K.x0] = ROCK;
    const out: Array<[number, number, number]> = [];
    for (let dx = 0; dx < cells.length; dx++) {
      if (out.length && out[out.length - 1][2] === cells[dx]) out[out.length - 1][1]++;
      else out.push([dx, 1, cells[dx]]);
    }
    return [y, z, out];
  });
  return { ...site, palette, rows };
}

const SITE = at152(readSite("17k-z17a-s1-sea"));
/** The case `far`: the bridge of 32 south from z 143 built too (netherrack at y 33 to z 175). */
const SITE_FAR = at152(readSite("17k-z17a-s1-sea"), 175);

before(async () => {
  arena = await openArena("Bridge17k");
  if (INJECT) {
    // The client's hotbar picks, as the server gets them while the injection lasts: its pickaxe slot sent as a netherrack slot.
    const bot = arena.bot;
    const raw = (bot as unknown as { _client: { write: (name: string, params: Record<string, unknown>) => void } })._client;
    const write = raw.write.bind(raw);
    raw.write = (name: string, params: Record<string, unknown>): void => {
      if (name === "held_item_slot" && Date.now() < injected.until) {
        const wanted = Number(params.slotId);
        if (/_pickaxe$/.test(bot.inventory.slots[36 + wanted]?.name ?? "")) {
          const other = [0, 1, 2, 3, 4, 5, 6, 7, 8].find((k) => bot.inventory.slots[36 + k]?.name === "netherrack");
          if (other !== undefined) {
            injected.picks++;
            injected.say?.(`[inject] the client picks slot ${wanted} (its pickaxe), the server is sent slot ${other} (netherrack)`);
            write(name, { ...params, slotId: other });
            return;
          }
        }
      }
      write(name, params);
    };
  }
  arena.bot.on("death", () => {
    deaths += 1;
  });
  setPerception(arena.bot, VANILLA);
  if (TRACE) {
    // What the client sends of its inventory: window clicks (slot, button, mode, the slots it changed) and hotbar picks.
    const raw = (arena.bot as unknown as { _client: { write: (name: string, params: Record<string, unknown>) => void } })._client;
    const write = raw.write.bind(raw);
    const itemName = (item: unknown): string => {
      const i = item as { itemId?: number; itemCount?: number; present?: boolean } | null;
      if (!i || !i.itemCount) return "empty";
      return `${(arena.bot as unknown as { registry: { items: Record<number, { name: string } | undefined> } }).registry.items[i.itemId ?? -1]?.name ?? i.itemId} x${i.itemCount}`;
    };
    raw.write = (name: string, params: Record<string, unknown>): void => {
      if (name === "window_click") {
        const changed = (params.changedSlots as Array<{ location: number; item: unknown }> | undefined) ?? [];
        sink?.(`[client click] window ${params.windowId} slot ${params.slot} button ${params.mouseButton} mode ${params.mode} state ${params.stateId}: ${changed.map((c) => `${c.location}=${itemName(c.item)}`).join(" ")} cursor ${itemName(params.cursorItem)}`);
      } else if (name === "held_item_slot") sink?.(`[client hotbar] slot ${params.slotId}`);
      write(name, params);
    };
    (raw as unknown as { on(e: string, f: (p: Record<string, unknown>) => void): void }).on("set_slot", (packet) => {
      if (Number(packet.windowId) === 0 || Number(packet.windowId) === -2) sink?.(`[server slot] window ${packet.windowId} state ${packet.stateId} slot ${packet.slot} ${itemName(packet.item)}`);
    });
    (raw as unknown as { on(e: string, f: (p: Record<string, unknown>) => void): void }).on("set_player_inventory", (packet) => sink?.(`[server slot] player inventory ${packet.slotId} ${itemName(packet.contents)}`));
    (raw as unknown as { on(e: string, f: (p: Record<string, unknown>) => void): void }).on("window_items", (packet) => {
      if (Number(packet.windowId) === 0) sink?.(`[server items] state ${packet.stateId}: ${(packet.items as unknown[]).map((it, k) => [k, itemName(it)] as const).filter(([, n]) => n !== "empty").map(([k, n]) => `${k}=${n}`).join(" ")}`);
    });
    (raw as unknown as { on(e: string, f: (p: Record<string, unknown>) => void): void }).on("held_item_slot", (packet) => sink?.(`[server hotbar] slot ${packet.slot}`));
    // Every dig and place asked (the pathfinder's own among them), over vanilla.ts's rules: what, and how it went.
    const b = arena.bot as unknown as Record<"dig" | "placeBlock", (...a: unknown[]) => Promise<unknown>>;
    for (const fn of ["dig", "placeBlock"] as const) {
      const inner = b[fn].bind(arena.bot);
      b[fn] = (...a: unknown[]): Promise<unknown> => {
        const block = a[0] as { name?: string; position?: Vec3Like } | null;
        const face = fn === "placeBlock" ? (a[1] as Vec3Like | undefined) : undefined;
        const what = `${fn === "dig" ? "dig" : "place against"} ${block?.name ?? "?"} at ${block?.position ? `${block.position.x},${block.position.y},${block.position.z}` : "?"}${face ? ` face ${face.x},${face.y},${face.z}` : ""}`;
        const t = Date.now();
        // A dig: the hand as the client has it and as the server has it (its slot and whether it holds the pickaxe) as it begins.
        if (fn === "dig" && TRACE_HAND) {
          const bot = arena.bot;
          const client = `client slot ${bot.quickBarSlot} ${bot.heldItem?.name ?? "hand"}`;
          void Promise.all([
            arena.cmd(`data get entity ${bot.username} SelectedItemSlot`).catch(() => "?"),
            arena.cmd(`execute if items entity ${bot.username} weapon.mainhand minecraft:iron_pickaxe`).catch(() => "?")
          ]).then(([slot, pick]) => sink?.(`[hand] ${what}: ${client}; server slot ${/(-?\d+)\s*$/.exec(slot.trim())?.[1] ?? slot.slice(0, 60)} ${/passed/i.test(pick) ? "iron_pickaxe" : /failed/i.test(pick) ? "not the pickaxe" : pick.slice(0, 60)}`));
        }
        const out = inner(...a);
        out.then(() => sink?.(`[${fn}] ${what}: done in ${Date.now() - t} ms`), (e: unknown) => sink?.(`[${fn}] ${what}: ${e instanceof Error ? e.message : String(e)}`.slice(0, 300)));
        return out;
      };
    }
  }
  await arena.cmd("difficulty easy");
  await arena.cmd("gamerule spawn_mobs false");
  await arena.cmd("time set day");
});

after(async () => {
  arena?.body.reflexes.stop();
  arena?.bot.clearControlStates();
  if (arena) setPerception(arena.bot, OPEN);
  bridgeBlockKnobs.retry = true;
  bridgeBlockKnobs.strike = true;
  digConfirmKnobs.on = true;
  if (TICK_RATE > 0) await arena?.cmd("tick rate 20").catch(() => undefined);
  await arena?.cmd("gamerule spawn_mobs true").catch(() => undefined);
  await nether("kill @e[type=minecraft:strider,tag=k17]").catch(() => undefined);
  await unloadSite((c) => nether(c), SITE).catch(() => undefined);
  await arena?.cmd("execute in minecraft:overworld run tp {bot} 8200.5 200 8200.5").catch(() => undefined);
  await sleep(1500);
  await arena?.reset().catch(() => undefined);
  await arena?.close();
});

beforeEach(async () => {
  await quiet();
  bridgeBlockKnobs.retry = ARM !== "line";
  bridgeBlockKnobs.strike = STRIKE !== "off";
  digConfirmKnobs.on = DIG !== "off";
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

async function toPlace(p: Vec3Like, yaw = 0): Promise<void> {
  const bot = arena.bot;
  await nether(`tp ${bot.username} ${p.x.toFixed(3)} ${p.y.toFixed(3)} ${p.z.toFixed(3)} ${yaw} 0`);
  await eventually(() => String(bot.game.dimension).includes("nether") && Math.abs(bot.entity.position.x - p.x) < 0.05 && Math.abs(bot.entity.position.z - p.z) < 0.05, "at the place", 30000);
}

/** The place put back as the run had it, the bot parked over it (its client seeing the box), the mobs round it killed. */
async function putBack(site: SiteFixture): Promise<void> {
  const bot = arena.bot;
  await nether(`fill ${PARK.x - 1.5} ${PARK.y} ${PARK.z - 1.5} ${PARK.x + 1.5} ${PARK.y + 2} ${PARK.z + 1.5} minecraft:air`).catch(() => undefined);
  await nether(`setblock ${Math.floor(PARK.x)} ${PARK.y - 1} ${Math.floor(PARK.z)} minecraft:barrier`).catch(() => undefined);
  await toPlace(PARK);
  const K = site.kept;
  await eventually(() => [[K.x0, K.z0], [K.x1, K.z0], [K.x0, K.z1], [K.x1, K.z1]].every(([x, z]) => !!bot.blockAt(new Vec3(x, K.y0, z)) && !!bot.blockAt(new Vec3(x, K.y1, z))), "the place's chunks at the client", 60000);
  await sleep(800);
  const set = await patchSite((c) => nether(c), site, (p) => bot.blockAt(p), 3, 1500);
  if (set.some((n) => n > 0)) console.log(`${TAG}: patched ${set.join("+")} cells`);
  await nether(`kill @e[type=!minecraft:player,x=${K.x0 - 64},y=${K.y0 - 16},z=${K.z0 - 64},dx=${K.x1 - K.x0 + 128},dy=${K.y1 - K.y0 + 64},dz=${K.z1 - K.z0 + 128}]`).catch(() => undefined);
}

async function giveKit(): Promise<void> {
  const bot = arena.bot;
  // Cleared once more when the client still shows items (a wander rep's third setup timed out here, after a walk that stalled on a pillar).
  bot.closeWindow(bot.currentWindow ?? bot.inventory);
  await arena.cmd("clear {bot}");
  await eventually(() => bot.inventory.items().length === 0, "empty inventory", 8000).catch(async () => {
    const said = await arena.cmd("clear {bot}");
    await eventually(() => bot.inventory.items().length === 0, "empty inventory (cleared again)", 8000).catch(() => {
      // The server has none (its own word), the client's view keeps some it was never told of (17k section 4): the view
      // emptied to the server's, so the rep starts as the server has it.
      console.log(`${TAG}: the clear said "${said}"; the client still has ${bot.inventory.items().map((i) => `${i.name} x${i.count} in ${i.slot}`).join(", ")}; cursor ${bot.inventory.selectedItem?.name ?? "none"}; window ${bot.currentWindow?.type ?? "none"}: emptied to the server's`);
      for (const item of bot.inventory.items()) bot.inventory.updateSlot(item.slot, null as never);
    });
  });
  for (const [item, n] of KIT_GIVEN) await arena.cmd(`give {bot} minecraft:${item} ${n}`);
  const total = KIT_GIVEN.reduce((s, [, n]) => s + n, 0);
  await eventually(() => carried() >= total, "the kit", 10000);
  await arena.cmd("item replace entity {bot} armor.head with minecraft:golden_helmet");
  await arena.cmd("item replace entity {bot} armor.chest with minecraft:iron_chestplate");
  await arena.cmd("item replace entity {bot} armor.legs with minecraft:iron_leggings");
  await arena.cmd("item replace entity {bot} armor.feet with minecraft:iron_boots");
  await arena.cmd("item replace entity {bot} weapon.offhand with minecraft:shield");
  await readyShield(bot).catch(() => false);
  await eventually(() => bot.inventory.slots[45]?.name === "shield", "the kit on", 8000);
  const held = bot.inventory.items().find((i) => i.name === "netherrack");
  if (held) await bot.equip(held, "hand").catch(() => undefined);
  await arena.cmd("effect clear {bot}");
  await arena.cmd("effect give {bot} minecraft:instant_health 1 10 true");
  await arena.cmd("effect give {bot} minecraft:saturation 1 20 true");
  await eventually(() => bot.health >= 20 && bot.food >= 20, "health and food full", 8000);
}

const r1 = (n: number): number => Math.round(n * 10) / 10;

/**
 * The client's inventory against the server's (RCON's `data get entity`, the vanilla slots 0-35 as window slots 36-44 and
 * 9-35): the slots where they differ, "window slot: client / server". The stall at the tower's top came with a client that held
 * the pickaxe where the server held something else.
 */
async function inventoryAgainstServer(): Promise<string[]> {
  const bot = arena.bot;
  const text = await arena.cmd(`data get entity ${bot.username} Inventory`).catch(() => "");
  const server = new Map<number, string>();
  const re = /Slot: (\d+)b/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(text))) {
    const vanilla = Number(m[1]);
    const id = /id: "minecraft:([a-z_]+)"/.exec(text.slice(m.index, m.index + 400))?.[1] ?? "?";
    if (vanilla <= 35) server.set(vanilla <= 8 ? vanilla + 36 : vanilla, id);
  }
  const out: string[] = [];
  for (let slot = 9; slot <= 44; slot++) {
    const client = bot.inventory.slots[slot]?.name ?? "empty";
    const there = server.get(slot) ?? "empty";
    if (client !== there) out.push(`${slot}: ${client} / ${there}`);
  }
  return out;
}

async function rep(name: string, n: number): Promise<void> {
  const bot = arena.bot;
  await quiet();
  await putBack(name === "far" ? SITE_FAR : SITE);
  await giveKit();
  await nether("kill @e[type=minecraft:strider,tag=k17]").catch(() => undefined);
  await toPlace(name === "far" ? START_FAR : START, 0);
  await eventually(() => bot.entity.onGround, "on the bridge", 10000);
  if (name !== "clear" && name !== "far") {
    // 18a: `still` keeps its AI (a blow's push moves it) with no speed of its own.
    const ai = name === "wander" ? "" : name === "still" ? 'attributes:[{id:"minecraft:movement_speed",base:0.0d}],' : "NoAI:1b,";
    await nether(`summon minecraft:strider ${STRIDER.x} ${STRIDER.y} ${STRIDER.z} {${ai}PersistenceRequired:1b,Silent:1b,Tags:["k17"],Rotation:[90f,0f]}`);
    await eventually(() => Object.values(bot.entities).some((e) => e.name === "strider"), "the strider seen", 8000).catch(() => undefined);
  }
  forgetLavaBridgePause(bot);
  await sleep(1000);
  const startDesync = TRACE ? await inventoryAgainstServer() : [];
  if (startDesync.length) console.log(`${TAG}: rep ${n}: the client's inventory is not the server's before the walk: ${startDesync.join("; ")}`);
  const t0 = Date.now();
  const ms = (): string => ((Date.now() - t0) / 1000).toFixed(1);
  const lines: string[] = [];
  const bridges: string[] = [];
  let legs = 0;
  let unconfirmed = 0;
  let lavaTicks = 0;
  let lowest = bot.health;
  // 18a: the strider's last place and whether it is gone (killed), read each tick.
  const striderSeen: { at: Vec3Like | null; gone: boolean } = { at: null, gone: false };
  let moved: number | null = null;
  let edgeAt: number | null = null;
  const blocks0 = built();
  let placed = 0;
  let last = blocks0;
  const said = (event: string) => (...a: unknown[]): void => {
    const text = a.map((x) => (typeof x === "string" ? x : JSON.stringify(x)?.slice(0, 200) ?? "")).join(" ").slice(0, 400);
    const p = bot.entity?.position;
    lines.push(`${ms()} ${p ? `${p.x.toFixed(1)},${p.y.toFixed(1)},${p.z.toFixed(1)}` : "?"} [${event}] ${text}`);
    if (event === "walk_leg") legs += 1;
    if (event === "dig_unconfirmed") unconfirmed += 1;
    if (event === "lava_bridge") bridges.push(text.slice(0, 160));
  };
  const events = ["walk_leg", "lava_bridge", "reaction_start", "reaction_end", "fall", "lava_escape", "boat_down", "standstill", "lava_guard", "dig_unconfirmed", ...(TRACE ? WALK_EVENTS : [])].map((e) => [e, said(e)] as const);
  let traced = 0;
  // TRACE: the last 15 s tick by tick, the plugin's plans as they change, the dig and place lines (repeats counted).
  const ring: string[] = [];
  const KEYS: Array<[string, string]> = [["forward", "F"], ["back", "B"], ["left", "L"], ["right", "R"], ["jump", "J"], ["sprint", "S"], ["sneak", "N"]];
  let lastSaid = "";
  let repeats = 0;
  const flush = (): void => {
    if (repeats > 0) lines.push(`${ms()} [repeated ${repeats} times more]`);
    repeats = 0;
  };
  if (TRACE) {
    sink = (line: string): void => {
      if (line === lastSaid) {
        repeats++;
        return;
      }
      flush();
      lastSaid = line;
      const p = bot.entity?.position;
      lines.push(`${ms()} ${p ? `${p.x.toFixed(2)},${p.y.toFixed(2)},${p.z.toFixed(2)}` : "?"} ${line}`);
    };
  }
  let lastPlan = "";
  type PlanNode = { x: number; y: number; z: number; parkour?: boolean; toBreak?: Vec3Like[]; toPlace?: Array<Vec3Like & { dx?: number; dy?: number; dz?: number; jump?: boolean }> };
  const onPlan = (r: { status?: string; path?: PlanNode[] }): void => {
    const path = r?.path ?? [];
    const head = path.slice(0, 4).map((n) => `${n.x},${n.y},${n.z}${n.parkour ? "J" : ""}${n.toBreak?.length ? ` dig ${n.toBreak.map((b) => `${b.x},${b.y},${b.z}`).join(" ")}` : ""}${n.toPlace?.length ? ` place ${n.toPlace.map((b) => `${b.x + (b.dx ?? 0)},${b.y + (b.dy ?? 0)},${b.z + (b.dz ?? 0)}${b.jump ? "^" : ""}`).join(" ")}` : ""}`).join(" | ");
    const text = `[plan] ${r?.status} ${path.length} moves: ${head}`;
    if (text === lastPlan) return;
    lastPlan = text;
    sink?.(text);
  };
  if (TRACE) bot.on("path_update" as never, onPlan as never);
  // TRACE: what the server itself says (not the client's own guess after a dig): block changes in TOWER, its corrections of the
  // bot's place (a teleport back).
  const registry = (bot as unknown as { registry: { blocksByStateId: Record<number, { name: string } | undefined> } }).registry;
  const inTower = (x: number, y: number, z: number): boolean => x >= TOWER.x0 && x <= TOWER.x1 && y >= TOWER.y0 && y <= TOWER.y1 && z >= TOWER.z0 && z <= TOWER.z1;
  const onBlockPacket = (packet: { location: Vec3Like; type: number }): void => {
    const l = packet.location;
    if (inTower(l.x, l.y, l.z)) sink?.(`[server block] ${l.x},${l.y},${l.z} ${registry.blocksByStateId[packet.type]?.name ?? packet.type}`);
  };
  const onMultiPacket = (packet: { chunkCoordinates: { x: number; y: number; z: number }; records: Array<number | bigint | [number, number]> }): void => {
    const c = packet.chunkCoordinates;
    for (const r of packet.records) {
      const v = typeof r === "bigint" ? r : Array.isArray(r) ? (BigInt(r[0]) << 32n) | BigInt(r[1] >>> 0) : BigInt(r);
      const state = Number(v >> 12n);
      const x = c.x * 16 + Number((v >> 8n) & 15n);
      const z = c.z * 16 + Number((v >> 4n) & 15n);
      const y = c.y * 16 + Number(v & 15n);
      if (inTower(x, y, z)) sink?.(`[server block] ${x},${y},${z} ${registry.blocksByStateId[state]?.name ?? state} (multi)`);
    }
  };
  const onPositionPacket = (packet: { x: number; y: number; z: number; flags?: unknown }): void => {
    sink?.(`[server position] ${packet.x.toFixed(2)},${packet.y.toFixed(2)},${packet.z.toFixed(2)} ${JSON.stringify(packet.flags ?? null).slice(0, 80)}`);
  };
  const client = (bot as unknown as { _client: { on(e: string, f: (...a: never[]) => void): void; removeListener(e: string, f: (...a: never[]) => void): void } })._client;
  if (TRACE) {
    client.on("block_change", onBlockPacket);
    client.on("multi_block_change", onMultiPacket);
    client.on("position", onPositionPacket);
  }
  for (const [e, f] of events) bot.on(e as never, f as never);
  injected.until = 0;
  injected.picks = 0;
  injected.say = (line: string): void => {
    lines.push(`${ms()} ${line}`);
  };
  let injectedAt: number | null = null;
  const onTick = (): void => {
    const e = bot.entity as typeof bot.entity & { isInLava?: boolean };
    if (!e?.position) return;
    if (e.isInLava) lavaTicks++;
    if (INJECT && injectedAt === null && e.position.y >= 43.5 && Math.abs(e.position.x + 2087.5) < 0.5 && Math.abs(e.position.z - 164.5) < 0.5) {
      injectedAt = Date.now();
      injected.until = injectedAt + INJECT_MS;
      lines.push(`${ms()} [inject] the server's hand is not the client's for ${INJECT_MS / 1000} s from here (feet ${e.position.y.toFixed(2)})`);
      setTimeout(() => {
        injected.until = 0;
        const raw = (bot as unknown as { _client: { write: (name: string, params: Record<string, unknown>) => void } })._client;
        raw.write("held_item_slot", { slotId: bot.quickBarSlot });
        lines.push(`${ms()} [inject] over: the server is told the client's slot ${bot.quickBarSlot} again (${injected.picks} picks sent wrong)`);
      }, INJECT_MS);
    }
    if (TRACE) {
      const keys = KEYS.filter(([k]) => bot.controlState[k as keyof typeof bot.controlState]).map(([, l]) => l).join("") || "-";
      const digging = (bot as unknown as { targetDigBlock?: { name: string; position: Vec3 } | null }).targetDigBlock;
      ring.push(`${ms()} ${e.position.x.toFixed(2)},${e.position.y.toFixed(2)},${e.position.z.toFixed(2)} ${e.onGround ? "g" : "a"} ${keys} yaw ${e.yaw.toFixed(2)} pitch ${e.pitch.toFixed(2)} v ${e.velocity.x.toFixed(2)},${e.velocity.y.toFixed(2)},${e.velocity.z.toFixed(2)} ${bot.heldItem?.name ?? "hand"}${digging ? ` digging ${digging.name} ${digging.position}` : ""}`);
      if (ring.length > 300) ring.shift();
    }
    if (TRACE && Date.now() - traced >= 1000) {
      traced = Date.now();
      lines.push(`${ms()} ${e.position.x.toFixed(1)},${e.position.y.toFixed(1)},${e.position.z.toFixed(1)} [at] ${e.onGround ? "ground" : "air"} ${bot.heldItem?.name ?? "hand"} goal ${bot.pathfinder?.goal ? "set" : "none"}`);
    }
    lowest = Math.min(lowest, bot.health);
    if (name !== "clear" && name !== "far") {
      const s = Object.values(bot.entities).find((x) => x.name === "strider" && x.position && x.position.distanceTo(new Vec3(STRIDER.x, STRIDER.y, STRIDER.z)) < 24);
      if (s) striderSeen.at = { x: s.position.x, y: s.position.y, z: s.position.z };
      else if (striderSeen.at) striderSeen.gone = true;
    }
    const b = built();
    if (b < last) placed += last - b;
    last = b;
    if (name === "strider" && edgeAt === null && e.position.z >= 149.1 && e.position.z < 151) {
      edgeAt = Date.now();
      setTimeout(() => {
        moved = Date.now() - t0;
        void nether(`tp @e[type=minecraft:strider,tag=k17] ${STRIDER_ON.x} ${STRIDER_ON.y} ${STRIDER_ON.z}`).catch(() => undefined);
        lines.push(`${ms()} [test] the strider put out of the cell, to (${STRIDER_ON.x}, ${STRIDER_ON.y}, ${STRIDER_ON.z})`);
      }, MOVE_MS);
    }
  };
  bot.on("physicsTick", onTick);
  const deathsBefore = deaths;
  arena.body.reflexes.start();
  let status = "";
  if (TICK_RATE > 0) lines.push(`${ms()} [tick rate] ${await arena.cmd(`tick rate ${TICK_RATE}`).catch((e: unknown) => String(e))}`);
  try {
    const r = await arena.body.runProgram(`const r = await mc.goTo({ x: ${PORTAL.x}, y: ${PORTAL.y}, z: ${PORTAL.z} }, { range: 8, timeoutMs: 240000 });\nreturn { position: r.position, distance: r.distance };`, { timeoutMs: 300000, standstill: true });
    status = r.status === "ok" ? `ok ${JSON.stringify(r.value ?? null).slice(0, 120)}` : `${r.status}: ${r.error?.message ?? ""}`;
  } catch (error) {
    status = `threw ${error instanceof Error ? error.message : String(error)}`;
  } finally {
    bot.removeListener("physicsTick", onTick);
    for (const [e, f] of events) bot.removeListener(e as never, f as never);
    if (TICK_RATE > 0) await arena.cmd("tick rate 20").catch(() => undefined);
    bot.removeListener("path_update" as never, onPlan as never);
    client.removeListener("block_change", onBlockPacket);
    client.removeListener("multi_block_change", onMultiPacket);
    client.removeListener("position", onPositionPacket);
    flush();
    sink = null;
  }
  if (TRACE && !status.startsWith("ok")) {
    // The blocks round the bot as its client has them (from 2 under the feet to 4 over, 2 round), and the last ticks.
    const f = bot.entity.position.floored();
    const letter = (b: { name: string; boundingBox: string } | null): string => (!b ? " " : b.name === "air" || b.name === "cave_air" ? "." : b.name === "lava" ? "~" : b.name === "netherrack" ? "n" : b.name === "basalt" ? "b" : b.name === "magma_block" ? "m" : b.name === "blackstone" ? "k" : b.boundingBox === "empty" ? "," : "#");
    for (let dy = 4; dy >= -2; dy--) {
      const rows: string[] = [];
      for (let dz = -2; dz <= 2; dz++) {
        let row = "";
        for (let dx = -2; dx <= 2; dx++) row += letter(bot.blockAt(f.offset(dx, dy, dz)));
        rows.push(row);
      }
      lines.push(`[blocks y ${f.y + dy}, x ${f.x - 2}..${f.x + 2} across, z ${f.z - 2}..${f.z + 2} down] ${rows.join(" / ")}`);
    }
    // The same cells as the server has them (air or not), beside the client's, round the tower's top.
    for (let y = 49; y >= 46; y--) {
      const rows: string[] = [];
      for (let z = 163; z <= 165; z++) {
        let server = "";
        let seen = "";
        for (let x = -2089; x <= -2086; x++) {
          const answer = await nether(`execute if block ${x} ${y} ${z} minecraft:air`).catch(() => "?");
          server += /passed/i.test(answer) ? "." : /failed/i.test(answer) ? "#" : "?";
          const b = bot.blockAt(new Vec3(x, y, z));
          seen += !b ? "?" : b.boundingBox === "empty" ? "." : "#";
        }
        rows.push(`z ${z}: server ${server} client ${seen}`);
      }
      lines.push(`[server and client y ${y}, x -2089..-2086] ${rows.join(" / ")}`);
    }
    lines.push(`[inventory: client / server] ${(await inventoryAgainstServer()).join("; ") || "the same"}`);
    lines.push("[ticks]", ...ring);
  }
  const seconds = (Date.now() - t0) / 1000;
  // 18a: with TRACE every rep's inventory against the server's at the end (a strike's sword taken into the hand and the blocks
  // back are window clicks: whether the client's view kept the server's).
  const endDesync = TRACE ? await inventoryAgainstServer() : [];
  if (endDesync.length) lines.push(`[inventory at the end: client / server] ${endDesync.join("; ")}`);
  await sleep(500);
  await quiet();
  const p = bot.entity.position;
  const toGoal = Math.hypot(PORTAL.x - p.x, PORTAL.y - p.y, PORTAL.z - p.z);
  const nowBuilt = built();
  if (nowBuilt < last) placed += last - nowBuilt;
  const died = deaths !== deathsBefore;
  const data = {
    status: status.slice(0, 420),
    seconds: r1(seconds),
    at: [r1(p.x), r1(p.y), r1(p.z)],
    toPortal: r1(toGoal),
    placed,
    legs,
    unconfirmed,
    startDesync: TRACE ? startDesync.length : undefined,
    endDesync: TRACE ? endDesync.slice(0, 6) : undefined,
    injected: INJECT ? injected.picks : undefined,
    died,
    lowest: r1(lowest),
    lavaTicks,
    strider: name === "strider" ? { edgeAt: edgeAt === null ? null : r1((edgeAt - t0) / 1000), movedAt: moved === null ? null : r1(moved / 1000) } : undefined,
    striderEnd: striderSeen.at ? { at: [r1(striderSeen.at.x), r1(striderSeen.at.y), r1(striderSeen.at.z)], gone: striderSeen.gone } : undefined,
    bridges: bridges.filter((b) => /^(bridging|across|bridge given up|the block|a strider|the bot|no way|a lava gap|the way goes)/.test(b)).slice(0, 30)
  };
  console.log(`MEASURE ${TAG} ${ARM} strike-${STRIKE} dig-${DIG}${HOTBAR_RUN ? " hotbar-run" : ""}${TICK_RATE > 0 ? ` tps-${TICK_RATE}` : ""} ${name}${name === "strider" && MOVE_MS !== 1500 ? `@${MOVE_MS}` : ""} ${n} ${JSON.stringify(data)}`);
  if (LOG_DIR) {
    fs.mkdirSync(LOG_DIR, { recursive: true });
    fs.writeFileSync(path.join(LOG_DIR, `${ARM}-strike-${STRIKE}-dig-${DIG}${HOTBAR_RUN ? "-hotbar" : ""}${TICK_RATE > 0 ? `-tps${TICK_RATE}` : ""}-${name}${name === "strider" && MOVE_MS !== 1500 ? `@${MOVE_MS}` : ""}-${n}.txt`), `${JSON.stringify(data)}\n${status}\n${lines.join("\n")}\n`);
  }
  await nether("kill @e[type=minecraft:strider,tag=k17]").catch(() => undefined);
  if (died || bot.health <= 0) await eventually(() => bot.health > 0 && !!bot.entity, "respawned", 20000).catch(() => undefined);
}

for (const name of ["strider", "stays", "still", "wander", "clear", "far"]) {
  if (!ONLY.includes(name)) continue;
  test(`17k ${name} (${ARM}, 18a strike ${STRIKE})`, { timeout: REPS * 420000 + 120000 }, async () => {
    for (let n = 1; n <= REPS; n++) await rep(name, n);
  });
}
