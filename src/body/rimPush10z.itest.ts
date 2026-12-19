// Round 10z on the server (docs/phases/10z.md): two deaths in the Nether with the bot's own knockback (10n), both into
// the lava, laid again from fixtures of their own places.
//   - z10q-s8 (the line 5b621b0, server 8, 115.2 min): out of the portal at z10q's ledge (1173.5, 66, 369.5) a zombie that
//     came through after the bot struck it in the portal's frame; its blows pushed the bot east over the frame's rim, 37
//     down into the lava sea. The defend reaction ended "stopped: in lava", the model's next program (mc.findFortress,
//     queued during the fight) started 4 ms later, and escape_lava waited 3.3 s for it to let go (its await ignored the
//     abort): it began at health 2. The fixture 10z-z10q-ledge (read on server 8 after the run); the portal's blocks laid
//     as air (a player standing in a portal 4 s is carried through).
//   - z10p-s3 (the line 1ad63ef, server 3, 156.3 min): mc.findFortress stood the bot still (3.9 s, the pathfinder
//     thinking) on the end of its own bridge of netherrack one block wide, 11 over the lava sea; a ghast's fireball from
//     the south-south-east struck the guard's raised shield (no hurt) and burst there: the floor gone (3 netherrack
//     dropped) and the burst's push (0.3 up, 0.3 across) carried the bot 1.8 north-north-west, 12 down into the lava.
//     The fixture 10z-z10p-rim (a copy of server 3's region file); the bridge's two blocks the burst took laid again, the
//     burst's fire put out.
// Cases (RIM10Z names them, a comma list, all by default; RIM10Z_REPS the reps of each, default 2):
//   zombie    z10q's ledge, the run's kit, the bot where the first blow left it in the frame (1173.6, 66, 368.6), a
//             zombie in the frame's other cell (the run's 21118), the bot standing in a program (mc.wait, the model's next
//             one 4 s after a cut): 20 s. Measured: the falls, into the lava or not, the pushes, the reactions.
//   zombies   the same with a second zombie on the step west of the frame (1172.5, 67, 368.5).
//   zombies-wake  the same, the two summoned still (no AI) and woken 0.6 s on: in "zombies" the step's zombie struck within
//             0.1 s of its summoning now and then, before the reflexes' first tick (on every tree).
//   handover  a pool of lava two deep with a shore 3 off (built in the overworld's sky east of the arena), the run's kit,
//             health 16 (the run's at its landing): a zombie that cannot die nor move at hand, the defend reaction on it;
//             the model's next program queued (a program that ignores its abort, as findFortress's model call did),
//             then the bot set over the pool's middle: into the lava, the defend cut "in lava". Measured: when the
//             queued program started (in the lava or not), when escape_lava began, the health then, out or dead.
//   ghast     z10p's bridge end, the run's kit (a shield on), the bot walked there from the tower's top (its trail the way
//             back), a program standing (the pathfinder's think: mc.wait); a ghast (still, no AI) 31 off to the
//             south-south-east as the run's came, its fireballs fired by the test at the bot every 3 s from its muzzle:
//             25 s. Measured: falls, lava, the reactions, the hits back.
//             Round 11n2 (docs/phases/11n2.md): each shot plays the ghast's shot sound first (RIM10Z_SOUND, default on; 0:
//             the drill as 10z wrote it, every fireball unheard and from a silent ghast). Since 20c4 (shotSight.ts
//             shotSightKnobs.ghasts) the vanilla profile reads a ghast's fireball only once seen, or its shot heard; a ghast's
//             shot carries its sound (level event 1016), the run's too. The sound does not mend this case (it falls on main
//             with it too): the shot is heard and turned to, but its fireball flies under the netherrack at (2497, 44, -887),
//             4.5 south of the bot just over its eyes, which hides the fireball's middle (what shotSight.ts projectileInView
//             reads) from the bot's eyes till about 5 off; and at the ghast's place (44) its eyes do not see the bot's (a
//             ghast of the game fires only with that line open). An open point of 11n2's record; for its round:
//             RIM10Z_SEEN, RIM10Z_LOOK (the look and the line to each fireball a tick), RIM10Z_GHAST_Y (the ghast's feet).
//             Round 9t2 (docs/phases/9t2.md), the owner's word (2026-12-05, "Ghast at y 42"): the ghast's feet at 42 by
//             default, where a ghast of the game fires from (its eyes see the bot's) and its fireball's middle is in the bot's
//             sight from its start; 10z's place by RIM10Z_GHAST_Y=44. rimPush10z.test.ts pins the geometry on the fixture.
// One MEASURE line a rep. Asserted (RIM10Z_ASSERT, default on): alive, no fall into the lava (handover: alive). Needs a
// running server (MC_SERVER, under lockrun); the Nether places are laid from the fixtures at their own coordinates.
import assert from "node:assert/strict";
import { after, before, beforeEach, test } from "node:test";
import { Vec3 } from "vec3";
import type { Vec3Like } from "../core/worldState";
import { recordFalls, type FallRecord } from "./fallLog";
import { inLavaNow } from "./lavaEscape";
import { OPEN, VANILLA, setPerception } from "./perception";
import { setReacting } from "./reacting";
import { shotSightKnobs } from "./shotSight";
import { bodyLook, cellInfo, entityInView, entityRenderDistance, eyePosition, inFrustum, lineOfSight, viewDistance } from "./sight";
import { lastGhastShot } from "./blastFloor";
import { readyShield } from "./shield";
import { onFire } from "./threats";
import { openArena, type Arena } from "./testing/arena";
import { inDim, useArena } from "./testing/falls";
import { arenaHelpers, eventually, sleep } from "./testing/helpers";
import { laySite, readSite, unloadSite } from "./testing/siteFixture";

const ONLY = (process.env.RIM10Z ?? "").split(",").filter(Boolean);
const want = (name: string): boolean => ONLY.length === 0 || ONLY.includes(name);
const REPS = Number(process.env.RIM10Z_REPS ?? 2);
const CHECK = process.env.RIM10Z_ASSERT !== "0";
const TREE = process.env.RIM10Z_TREE ?? "fix";
/** RIM10Z_SOUND (11n2, docs/phases/11n2.md; default on): the ghast case's shots carry the ghast's shot sound; 0: unheard. */
const SOUND = process.env.RIM10Z_SOUND !== "0";
/** RIM10Z_SEEN "on" or "off" (11n2): sets shotSight.ts shotSightKnobs.ghasts (off: every ghast's fireball read wherever it flies, as before 20c4). */
const SEEN = process.env.RIM10Z_SEEN ?? "";
/** RIM10Z_LOOK=1 (11n2): the look and the fireballs a tick (Watch.looks), for the cause's check. */
const LOOK = process.env.RIM10Z_LOOK === "1";
/** RIM10Z_GHAST_Y (11n2; 9t2, docs/phases/9t2.md, the owner's word: default 42, where its eyes see the bot's; 44 is 10z's place, where they do not): the ghast's feet. */
const GHAST_Y = Number(process.env.RIM10Z_GHAST_Y ?? 42);
const TAG = "rim10z";
/**
 * RIM10Z_FOREIGN (9t2, docs/phases/9t2.md; default "kill"): the ghast case kills every ghast but its own within FOREIGN_RANGE of
 * the bridge's end, at the lay and with each sweep. Server 1's Nether keeps a ghast of its own 84 to 120 off there (the probe:
 * one in each of 6 reps); in rim42-s1 rep 2 a shot heard 60 off and a fireball seen 56 off came beside the drill's 3-s rhythm,
 * and the bot fell 14.9 into the lava. "keep": the world's ghasts stay.
 */
const KILL_FOREIGN = (process.env.RIM10Z_FOREIGN ?? "kill").trim().toLowerCase() !== "keep";
const FOREIGN_RANGE = 160;
/** 10z2: the feet's trail is kept this long from a rep's start (RIM10Z_TRAIL_MS). */
const TRAIL_MS = Number(process.env.RIM10Z_TRAIL_MS ?? 4000);

let arena: Arena;
const h = arenaHelpers(() => arena);
const nether = (c: string): Promise<string> => inDim("the_nether", c);
const r1 = (n: number): number => Math.round(n * 10) / 10;
const falls: FallRecord[] = [];
let deaths = 0;
/** The bot's own velocity packets with this much across or more (a blow's push is about 0.4), read raw. */
const PUSH_ACROSS = 0.05;
const pushes: Array<{ t: number; x: number; y: number; z: number }> = [];
const explosions: Array<{ t: number; x: number; y: number; z: number }> = [];

const LEDGE = readSite("10z-z10q-ledge");
const RIM = readSite("10z-z10p-rim");
const boxOf = (f: typeof LEDGE): string => `x=${f.kept.x0},y=${f.kept.y0},z=${f.kept.z0},dx=${f.kept.x1 - f.kept.x0},dy=${f.kept.y1 - f.kept.y0 + 20},dz=${f.kept.z1 - f.kept.z0}`;

/** z10q: where the first blow left the bot in the portal's frame, the zombie's cell beside it, the step west. */
const IN_FRAME = { x: 1173.6, y: 66, z: 368.6 };
const ZOMBIE_FRAME = { x: 1173.4, y: 66, z: 369.4 };
const ZOMBIE_STEP = { x: 1172.5, y: 67, z: 368.5 };
/** z10p: the bridge's end, the tower's top, the ghast (31 off to the south-south-east, the run's push the other way; 11n2: its feet at GHAST_Y). */
const BRIDGE_END = { x: 2495.5, y: 42, z: -891.5 };
const TOWER_TOP = { x: 2495.5, y: 42, z: -889.5 };
const GHAST_AT = { x: 2505.5, y: GHAST_Y, z: -862.5 };
const GHAST_EYE = 2.6;

function result(name: string, rep: number, data: Record<string, unknown>): void {
  console.log(`MEASURE ${TAG} ${TREE} ${name} ${rep} ${JSON.stringify(data)}`);
}

before(async () => {
  arena = await openArena("RimPushBot");
  useArena(arena);
  recordFalls(arena.bot, (fall) => falls.push(fall));
  arena.bot.on("death", () => {
    deaths += 1;
  });
  setPerception(arena.bot, VANILLA);
  if (SEEN) shotSightKnobs.ghasts = SEEN === "on";
  const client = (arena.bot as unknown as { _client: { on(e: string, f: (p: Record<string, unknown>) => void): void } })._client;
  // Raw, after the client's own handlers: the packet's motion as sent (blocks a tick).
  client.on("entity_velocity", (p) => {
    const v = p.velocity as { x: number; y: number; z: number } | undefined;
    if (!arena.bot.entity || p.entityId !== arena.bot.entity.id || !v) return;
    if (Math.hypot(v.x, v.z) >= PUSH_ACROSS) pushes.push({ t: Date.now(), x: v.x, y: v.y, z: v.z });
  });
  client.on("explosion", (p) => {
    const k = p.playerKnockback as { x: number; y: number; z: number } | undefined;
    if (k && Math.hypot(k.x, k.y, k.z) > 0.01) explosions.push({ t: Date.now(), x: k.x, y: k.y, z: k.z });
  });
});

after(async () => {
  arena?.body.reflexes.stop();
  if (arena) setPerception(arena.bot, OPEN);
  for (const f of [LEDGE, RIM]) {
    await nether(`kill @e[type=!minecraft:player,${boxOf(f)}]`).catch(() => undefined);
    await unloadSite((c) => nether(c), f).catch(() => undefined);
  }
  await h.run(`forceload remove ${pool().x - 6} ${pool().z - 6} ${pool().x + 12} ${pool().z + 6}`).catch(() => undefined);
  await arena?.cmd("execute in minecraft:overworld run tp {bot} 8200.5 200 8200.5").catch(() => undefined);
  await sleep(1500);
  await arena?.reset().catch(() => undefined);
  await arena?.close();
});

beforeEach(async () => {
  arena.body.reflexes.stop();
  await arena.body.reflexes.settled();
  setReacting(arena.bot, null);
  if (arena.bot.health <= 0) await eventually(() => arena.bot.health > 0 && !!arena.bot.entity, "respawned", 20000).catch(() => undefined);
  await arena.reset();
});

/** z10q-s8's and z10p-s3's kit: a golden helmet, iron, an iron sword, a shield in the off hand, blocks, food. */
async function kit(shield = true): Promise<void> {
  for (const [slot, item] of [["head", "golden_helmet"], ["chest", "iron_chestplate"], ["legs", "iron_leggings"], ["feet", "iron_boots"]] as const) {
    await arena.cmd(`item replace entity {bot} armor.${slot} with minecraft:${item}`);
  }
  await h.give("iron_sword");
  await h.give("stone_pickaxe", 2);
  await h.give("cobblestone", 49);
  await h.give("netherrack", 64);
  await h.give("cooked_porkchop", 19);
  if (shield) {
    await h.give("shield", 3);
    await readyShield(arena.bot);
    await eventually(() => arena.bot.inventory.slots[45]?.name === "shield", "the shield on");
  }
  await eventually(() => arena.bot.inventory.slots[6]?.name === "iron_chestplate", "the armour on");
}

async function toPlace(dim: "the_nether" | "overworld", p: Vec3Like, yaw = 0): Promise<void> {
  const bot = arena.bot;
  await arena.cmd(`execute in minecraft:${dim} run tp ${bot.username} ${p.x} ${p.y} ${p.z} ${yaw} 0`);
  await eventually(() => String(bot.game.dimension).includes(dim === "the_nether" ? "nether" : "overworld") && Math.abs(bot.entity.position.x - p.x) < 0.05 && Math.abs(bot.entity.position.z - p.z) < 0.05, "at the place", 30000);
}

/** Full health and food. */
async function heal(): Promise<void> {
  await arena.cmd("effect give {bot} minecraft:instant_health 1 10 true");
  await arena.cmd("effect give {bot} minecraft:saturation 1 10 true");
  await eventually(() => arena.bot.health >= 19.9 && arena.bot.food >= 20, "full health and food", 5000).catch(() => undefined);
}

interface Watch {
  t0: number;
  started: string[];
  ended: string[];
  programs: string[];
  falls: string[];
  lavaTicks: number;
  firstLava: number | null;
  lowest: number;
  minHealth: number;
  died: boolean;
  pushes: string[];
  explosions: string[];
  /** The blocks in the body's cells at the first tick in lava, and the lava escape's lines. */
  lavaAt: string;
  escapes: string[];
  /** 11n2: the turns toward a shot heard (reflexes.ts turnToBigShot's sound_turn lines). */
  turns: string[];
  /** 11n2 (RIM10Z_LOOK=1): each tick with a fireball within 40: the look, the fireball's distance, in the view (sight.ts entityInView), the frustum, the line from the eyes to its middle and the first cell that stops it, the view and draw distances, the last ghast shot read. */
  looks: string[];
  /** 10z2: 10z's step out of the push (push_stand, push_step) and the feet every 100 ms over the first 4 s. */
  steps: string[];
  trail: string[];
  stop(): void;
}

/** What a rep saw, from now on (falls of 4 or more, the lava, the reactions, the programs, the pushes). */
function watch(origin: Vec3Like): Watch {
  const bot = arena.bot;
  const t0 = Date.now();
  const falls0 = falls.length;
  const pushes0 = pushes.length;
  const explosions0 = explosions.length;
  const deaths0 = deaths;
  const at = (): string => `${((Date.now() - t0) / 1000).toFixed(2)}s`;
  const where = (): string => `(${r1(bot.entity.position.x - origin.x)},${r1(bot.entity.position.y - origin.y)},${r1(bot.entity.position.z - origin.z)})`;
  const w: Watch = {
    t0,
    started: [],
    ended: [],
    programs: [],
    falls: [],
    lavaTicks: 0,
    firstLava: null,
    lowest: bot.entity.position.y,
    minHealth: bot.health,
    died: false,
    pushes: [],
    explosions: [],
    lavaAt: "",
    escapes: [],
    turns: [],
    looks: [],
    steps: [],
    trail: [],
    stop: () => undefined
  };
  const onStart = (d: { name: string; why: string }): void => void w.started.push(`${at()} ${d.name} ${where()} h${r1(bot.health)}: ${String(d.why).slice(0, 170)}`);
  const onEnd = (d: { name: string; outcome: string }): void => void w.ended.push(`${at()} ${d.name} ${where()}: ${String(d.outcome).slice(0, 170)}`);
  const lava = (): boolean => !!(bot.entity as typeof bot.entity & { isInLava?: boolean }).isInLava;
  // The reflexes' own reading (the server's rule), not the physics' flag (a tick behind).
  const onProgram = (): void => void w.programs.push(`${at()} start ${where()}${inLavaNow(bot) ? " IN LAVA" : ""} h${r1(bot.health)}`);
  const onProgramEnd = (d: { status: string; ms: number }): void => void w.programs.push(`${at()} end ${d.status} after ${d.ms} ms`);
  const onTick = (): void => {
    if (!bot.entity?.position) return;
    if (LOOK && w.looks.length < 80) {
      for (const e of Object.values(bot.entities)) {
        if (e.name !== "fireball" || !e.position) continue;
        const d = e.position.distanceTo(bot.entity.position);
        if (d > 40) continue;
        const last = lastGhastShot(bot);
        // Why out: the frustum, the line from the eyes to the fireball's middle (the first cell that stops it, or a cell not loaded), the reach.
        const eye = eyePosition(bot);
        const mid = e.position.offset(0, (e.height ?? 1) / 2, 0);
        let stop = "-";
        for (let k = 1; k < 400; k++) {
          const f = k / 400;
          const c = { x: Math.floor(eye.x + (mid.x - eye.x) * f), y: Math.floor(eye.y + (mid.y - eye.y) * f), z: Math.floor(eye.z + (mid.z - eye.z) * f) };
          const info = cellInfo(bot, c.x, c.y, c.z);
          if (!info) { stop = `unloaded@${c.x},${c.y},${c.z}`; break; }
          if (info.full || info.boxes) { stop = `${info.name}@${c.x},${c.y},${c.z}`; break; }
        }
        const why = `fr ${inFrustum(eye, bodyLook(bot), mid) ? 1 : 0} los ${lineOfSight(bot, eye, mid) ? 1 : 0} stop ${stop} view ${r1(viewDistance(bot))} rd ${r1(entityRenderDistance(e))} h ${e.height} at ${r1(e.position.x)},${r1(e.position.y)},${r1(e.position.z)}`;
        w.looks.push(`${at()} yaw ${Math.round((bot.entity.yaw * 180) / Math.PI)} pitch ${Math.round((bot.entity.pitch * 180) / Math.PI)} fb#${e.id} ${r1(d)} ${entityInView(bot, e) ? "IN" : "out"} read ${last ? `${((last.t - t0) / 1000).toFixed(2)}s` : "-"} ${why}`);
      }
    }
    w.lowest = Math.min(w.lowest, bot.entity.position.y);
    if (bot.health > 0) w.minHealth = Math.min(w.minHealth, bot.health);
    if (lava()) {
      w.lavaTicks += 1;
      if (w.firstLava === null) {
        w.firstLava = Date.now();
        const p = bot.entity.position;
        const cells: string[] = [];
        for (const dy of [0, 1]) for (const dx of [-0.3, 0.3]) for (const dz of [-0.3, 0.3]) {
          const c = new Vec3(Math.floor(p.x + dx), Math.floor(p.y + dy), Math.floor(p.z + dz));
          const k = `${c.x},${c.y},${c.z}:${bot.blockAt(c)?.name ?? "?"}`;
          if (!cells.includes(k)) cells.push(k);
        }
        w.lavaAt = `${at()} at (${r1(p.x)},${r1(p.y)},${r1(p.z)}) ${cells.join(" ")}`;
      }
    }
  };
  const onEscape = (what: string): void => void w.escapes.push(`${at()} ${String(what).slice(0, 200)}`);
  const onTurn = (line: string): void => void w.turns.push(`${at()} ${where()} ${String(line).slice(0, 160)}`);
  bot.on("sound_turn" as never, onTurn as never);
  bot.on("reaction_start" as never, onStart as never);
  bot.on("reaction_end" as never, onEnd as never);
  bot.on("program_start" as never, onProgram as never);
  bot.on("program_end" as never, onProgramEnd as never);
  bot.on("physicsTick", onTick);
  bot.on("lava_escape" as never, onEscape as never);
  const onStand = (d: { cell: Vec3Like | null; push: string | null; feet: Vec3Like }): void => void w.steps.push(`${at()} stand ${d.cell ? `(${d.cell.x},${d.cell.y},${d.cell.z})` : "none"} ${d.push ?? ""} from (${r1(d.feet.x)},${r1(d.feet.y)},${r1(d.feet.z)})`);
  const onStep = (d: { cell: Vec3Like; fast: boolean; ms: number; there: boolean; via?: Vec3Like | null; viaTaken?: boolean; cleared?: boolean }): void =>
    void w.steps.push(`${at()} step (${d.cell.x},${d.cell.y},${d.cell.z}) ${d.there ? "there" : "NOT there"} ${d.ms} ms${d.fast ? " fast" : ""} at ${where()}${d.via ? ` via (${d.via.x},${d.via.y},${d.via.z}) ${d.viaTaken ? "taken" : "read"}${d.cleared ? " cleared" : " NOT cleared"}` : ""}`);
  bot.on("push_stand" as never, onStand as never);
  bot.on("push_step" as never, onStep as never);
  let lastTrail = 0;
  const onTrail = (): void => {
    const now = Date.now();
    if (now - t0 > TRAIL_MS || now - lastTrail < 100 || !bot.entity?.position) return;
    lastTrail = now;
    const p = bot.entity.position;
    const c = bot.controlState;
    const keys = (["forward", "back", "left", "right", "jump", "sneak"] as const).filter((k) => c[k]).map((k) => k[0]).join("");
    const zs = Object.values(bot.entities).filter((e) => e.name === "zombie" && e.position.distanceTo(p) < 5).map((e) => `z(${e.position.x.toFixed(1)},${e.position.y.toFixed(1)},${e.position.z.toFixed(1)})`).join(" ");
    w.trail.push(`${at()} (${p.x.toFixed(2)},${p.y.toFixed(2)},${p.z.toFixed(2)})${bot.entity.onGround ? "" : " air"}${keys ? ` ${keys}` : ""}${bot.usingHeldItem ? " U" : ""} h${r1(bot.health)} ${zs}`);
  };
  bot.on("physicsTick", onTrail);
  // 10z2: the bot's own hurts (a blow that came through the shield or past it), with the shield's state then.
  const onHurt = (e: { id: number }): void => {
    if (e.id === bot.entity?.id) w.steps.push(`${at()} HURT h${r1(bot.health)}${bot.usingHeldItem ? " U" : ""} ${where()}`);
  };
  bot.on("entityHurt" as never, onHurt as never);
  w.stop = () => {
    bot.removeListener("lava_escape" as never, onEscape as never);
    bot.removeListener("sound_turn" as never, onTurn as never);
    bot.removeListener("push_stand" as never, onStand as never);
    bot.removeListener("push_step" as never, onStep as never);
    bot.removeListener("physicsTick", onTrail);
    bot.removeListener("entityHurt" as never, onHurt as never);
    bot.removeListener("reaction_start" as never, onStart as never);
    bot.removeListener("reaction_end" as never, onEnd as never);
    bot.removeListener("program_start" as never, onProgram as never);
    bot.removeListener("program_end" as never, onProgramEnd as never);
    bot.removeListener("physicsTick", onTick);
    w.died = deaths > deaths0;
    w.falls = falls.slice(falls0).filter((f) => f.blocks >= 4).map((f) => `${f.blocks} from (${r1(f.from.x - origin.x)},${r1(f.from.y - origin.y)},${r1(f.from.z - origin.z)}) into ${f.landedIn}`);
    w.pushes = pushes.slice(pushes0).map((p) => `${((p.t - t0) / 1000).toFixed(2)}s (${p.x.toFixed(2)},${p.y.toFixed(2)},${p.z.toFixed(2)})`);
    w.explosions = explosions.slice(explosions0).map((p) => `${((p.t - t0) / 1000).toFixed(2)}s (${p.x.toFixed(2)},${p.y.toFixed(2)},${p.z.toFixed(2)})`);
  };
  return w;
}

/** The program the bot stands in until `until`; a cut one is followed by the model's next after `turnMs`. */
async function standing(until: number, turnMs: number): Promise<void> {
  while (Date.now() < until - 500) {
    const left = until - Date.now();
    const r = await arena.body.runProgram(`await mc.wait(${Math.max(500, left - 300)}); return "waited";`, { timeoutMs: left + 2000 }).catch(() => null);
    if (r?.status === "interrupted") await sleep(turnMs);
    else await sleep(300);
    if (arena.bot.health <= 0) return;
  }
}

function summary(w: Watch, origin: Vec3Like): Record<string, unknown> {
  const p = arena.bot.entity.position;
  return {
    died: w.died,
    falls: w.falls,
    lavaTicks: w.lavaTicks,
    lowest: r1(w.lowest - origin.y),
    minHealth: r1(w.minHealth),
    at: `(${r1(p.x - origin.x)},${r1(p.y - origin.y)},${r1(p.z - origin.z)})`,
    pushes: w.pushes,
    explosions: w.explosions,
    lavaAt: w.lavaAt,
    escapes: w.escapes.slice(0, 6),
    turns: w.turns,
    ...(LOOK ? { looks: w.looks } : {}),
    started: w.started,
    ended: w.ended,
    programs: w.programs,
    steps: w.steps,
    trail: w.trail
  };
}

// ---- z10q-s8: the zombie's blows in the portal's frame --------------------------------------------------------------


async function layTheLedge(): Promise<void> {
  const t0 = Date.now();
  // A lavafall 7 south of the frame (its source at 1174, 120, 376, over the box) falls past the ledge into the sea; laySite's
  // first fill of each slice stops it at the box's top and it floods the ledge. Its source and its column over the box gone
  // (it is none of the death's), its flow in the box cleared after the lay.
  await nether("setblock 1174 120 376 minecraft:netherrack");
  await nether("fill 1174 73 375 1174 120 375 minecraft:air");
  await laySite((c) => nether(c), LEDGE);
  const K = LEDGE.kept;
  for (let y = K.y0 + 10; y <= K.y1; y += 15) {
    for (let level = 1; level <= 15; level++) await nether(`fill ${K.x0} ${y} ${K.z0} ${K.x1} ${Math.min(K.y1, y + 14)} ${K.z1} minecraft:air replace minecraft:lava[level=${level}]`).catch(() => undefined);
  }
  // The portal's blocks as air (the frame stays): a player in a portal 4 s is carried through.
  await nether("fill 1173 66 368 1173 68 369 minecraft:air");
  await nether(`kill @e[type=!minecraft:player,${boxOf(LEDGE)}]`);
  console.log(`${TAG}: laid z10q's ledge in ${Math.round((Date.now() - t0) / 1000)} s`);
}

for (const kind of ["zombie", "zombies", "zombies-wake"] as const) {
  for (let rep = 1; rep <= REPS; rep++) {
    test(`${kind} ${rep}: z10q's ledge, ${kind === "zombie" ? "a zombie" : kind === "zombies" ? "two zombies" : "two zombies, awake 0.6 s on,"} at the bot in the portal's frame over the lava sea: no fall`, { skip: !want(kind), timeout: 300_000 }, async () => {
      const bot = arena.bot;
      await layTheLedge();
      await kit();
      await toPlace("the_nether", IN_FRAME, 90);
      await eventually(() => bot.entity.onGround, "on the ground", 10000);
      await heal();
      await nether(`kill @e[type=!minecraft:player,${boxOf(LEDGE)}]`);
      await sleep(500);
      const w = watch(IN_FRAME);
      arena.body.reflexes.start();
      // zombies-wake: summoned still, their AI on 0.6 s later (the reflexes' first looks; summoned at hand with their AI on, the
      // step's zombie strikes within 0.1 s, before any tick, on every tree).
      const still = kind === "zombies-wake" ? "NoAI:1b," : "";
      const zombie = (p: Vec3Like): string => `summon minecraft:zombie ${p.x} ${p.y} ${p.z} {${still}PersistenceRequired:1b,CanPickUpLoot:0b,IsBaby:0b,Tags:["${TAG}"],Rotation:[90f,0f]}`;
      await nether(zombie(ZOMBIE_FRAME));
      if (kind !== "zombie") await nether(zombie(ZOMBIE_STEP));
      if (still) setTimeout(() => void nether(`execute as @e[type=minecraft:zombie,tag=${TAG}] run data merge entity @s {NoAI:0b}`).catch(() => undefined), 600);
      const sweep = setInterval(() => void nether(`kill @e[type=!minecraft:player,type=!minecraft:zombie,type=!minecraft:item,${boxOf(LEDGE)}]`).catch(() => undefined), 3000);
      try {
        await standing(Date.now() + 20000, 4000);
      } finally {
        clearInterval(sweep);
      }
      // A fall under way, or the lava's end, before the record.
      await sleep(1500);
      arena.body.reflexes.stop();
      await arena.body.reflexes.settled();
      w.stop();
      const zombiesLeft = (await nether(`execute if entity @e[type=minecraft:zombie,tag=${TAG},${boxOf(LEDGE)}]`).catch(() => "")).match(/Count: (\d+)/)?.[1] ?? "?";
      result(kind, rep, { ...summary(w, IN_FRAME), zombiesLeft });
      await nether(`kill @e[type=!minecraft:player,${boxOf(LEDGE)}]`);
      if (w.died) await eventually(() => bot.health > 0 && !!bot.entity, "respawned", 20000).catch(() => undefined);
      if (CHECK) {
        assert.ok(!w.died, "alive");
        assert.ok(!w.falls.some((f) => / into lava$/.test(f)), `no fall into the lava: ${w.falls.join("; ")}`);
        assert.equal(w.lavaTicks, 0, "never in the lava");
      }
    });
  }
}

// ---- the hand-over: a reaction cut "in lava", the model's next program queued -------------------------------------

/** The pool: 75 east of the arena, 30 up. */
const pool = (): Vec3Like => ({ x: arena.origin.x + 75, y: arena.origin.y + 30, z: arena.origin.z });
const rel = (s: Vec3Like, dx: number, feet: number, dz = 0): Vec3Like => ({ x: s.x + dx, y: s.y + feet, z: s.z + dz });

/** The shore x -4..-1 (feet 0), the lava two deep x 0..6, z -3..3 (its top at feet -1), stone under, barriers round. */
async function buildPool(): Promise<void> {
  const s = pool();
  await h.run(`forceload add ${s.x - 6} ${s.z - 6} ${s.x + 12} ${s.z + 6}`);
  await h.run(`kill @e[type=!minecraft:player,x=${s.x - 6},y=${s.y - 6},z=${s.z - 6},dx=18,dy=14,dz=12]`);
  await h.fill(rel(s, -6, -5, -6), rel(s, 12, 6, 6), "air");
  await h.fill(rel(s, -5, -4, -4), rel(s, 8, -4, 4), "stone");
  await h.fill(rel(s, -4, -3, -4), rel(s, -1, -1, 4), "stone");
  await h.fill(rel(s, 7, -3, -4), rel(s, 8, -1, 4), "stone");
  await h.fill(rel(s, 0, -3, -4), rel(s, 6, -3, 4), "stone");
  await h.fill(rel(s, 0, -3, -4), rel(s, 6, -1, -4), "stone");
  await h.fill(rel(s, 0, -3, 4), rel(s, 6, -1, 4), "stone");
  await h.fill(rel(s, -5, -3, -5), rel(s, 9, 5, -5), "barrier");
  await h.fill(rel(s, -5, -3, 5), rel(s, 9, 5, 5), "barrier");
  await h.fill(rel(s, -5, -3, -5), rel(s, -5, 5, 5), "barrier");
  await h.fill(rel(s, 9, -3, -5), rel(s, 9, 5, 5), "barrier");
  await h.fill(rel(s, 0, -2, -3), rel(s, 6, -1, 3), "lava");
  await eventually(() => h.nameAt(rel(s, -1, -1)) === "stone" && h.nameAt(rel(s, 3, -1)) === "lava" && h.nameAt(rel(s, 3, -2)) === "lava" && h.nameAt(rel(s, 3, -3)) === "stone", "the pool at the client", 20000);
}

/** The model's next program, queued during the fight: it ignores its abort (its calls' refusals swallowed), as findFortress's model call did for 3.3 s. */
const DEAF_PROGRAM = `for (let i = 0; i < 400; i++) { try { await mc.wait(100); } catch (e) {} } return "done";`;

for (let rep = 1; rep <= REPS; rep++) {
  test(`handover ${rep}: the defend reaction cut "in lava" with the model's next program queued: escape_lava first, no program in the lava`, { skip: !want("handover"), timeout: 300_000 }, async () => {
    const bot = arena.bot;
    await buildPool();
    await kit(false);
    const s = pool();
    await toPlace("overworld", { x: s.x - 1.5, y: s.y, z: s.z + 0.5 }, 90);
    await eventually(() => bot.entity.onGround, "on the shore", 20000);
    await eventually(() => !onFire(bot.entity), "not burning", 10000).catch(() => console.log(`${TAG}: still burning on the shore`));
    await heal();
    // The run's health at its landing (15.7): 4 taken by starving's damage (no armour reads it).
    for (let i = 0; i < 5 && bot.health > 16.1; i++) {
      const out = await arena.cmd("damage {bot} 4 minecraft:starve");
      await eventually(() => bot.health <= 16.1, "health 16", 1500).catch(() => console.log(`${TAG}: damage: ${out}, health ${bot.health}`));
    }
    const w = watch({ x: s.x, y: s.y, z: s.z });
    arena.body.reflexes.start();
    // A zombie at hand that neither moves nor dies: the defend reaction holds on it.
    await h.run(`summon minecraft:zombie ${s.x - 2.5} ${s.y} ${s.z + 0.5} {NoAI:1b,Invulnerable:1b,PersistenceRequired:1b,Silent:1b,Tags:["${TAG}"]}`);
    let defendAt = 0;
    const onStart = (d: { name: string }): void => {
      if (d.name === "defend" && !defendAt) defendAt = Date.now();
    };
    bot.on("reaction_start" as never, onStart as never);
    let queued: Promise<unknown> | null = null;
    let escapeAt = 0;
    let escapeHealth = 0;
    const onEscape = (d: { name: string }): void => {
      if (d.name === "escape_lava" && !escapeAt) {
        escapeAt = Date.now();
        escapeHealth = bot.health;
      }
    };
    bot.on("reaction_start" as never, onEscape as never);
    let outAt = 0;
    try {
      await eventually(() => defendAt > 0, "the defend reaction on the zombie", 8000);
      await sleep(400);
      // The model's next program, queued while the fight runs (the run: 0.8 s before the fall).
      queued = arena.body.runProgram(DEAF_PROGRAM, { timeoutMs: 60000 }).catch(() => null);
      await sleep(300);
      // The push: into the lava 1.5 off the shore (the lip at x 0).
      await h.run(`tp {bot} ${s.x + 1.5} ${s.y + 1} ${s.z + 0.5}`);
      const until = Date.now() + 12000;
      while (Date.now() < until && bot.health > 0) {
        const e = bot.entity as typeof bot.entity & { isInLava?: boolean };
        if (w.firstLava !== null && !e.isInLava && e.onGround) {
          outAt = Date.now();
          break;
        }
        await sleep(50);
      }
      await sleep(1000);
    } finally {
      bot.removeListener("reaction_start" as never, onStart as never);
      bot.removeListener("reaction_start" as never, onEscape as never);
      arena.body.reflexes.stop();
      await arena.body.reflexes.settled();
      // The queued program to its end (it may start only now, after the reflexes): cut until it has let go.
      let over = false;
      void queued?.then(() => (over = true));
      for (let i = 0; i < 60 && queued && !over; i++) {
        arena.body.interrupt("the case's end");
        await sleep(200);
      }
      w.stop();
    }
    const lavaAt = w.firstLava;
    const programInLava = w.programs.some((p) => p.includes("IN LAVA"));
    result("handover", rep, {
      died: w.died,
      programInLava,
      escapeAfterLavaS: lavaAt && escapeAt ? r1((escapeAt - lavaAt) / 1000) : null,
      escapeHealth: r1(escapeHealth),
      outAfterLavaS: lavaAt && outAt ? r1((outAt - lavaAt) / 1000) : null,
      lavaTicks: w.lavaTicks,
      minHealth: r1(w.minHealth),
      lavaAt: w.lavaAt,
      escapes: w.escapes.slice(0, 6),
      started: w.started,
      ended: w.ended,
      programs: w.programs
    });
    await h.run(`kill @e[type=minecraft:zombie,tag=${TAG}]`).catch(() => undefined);
    if (w.died) await eventually(() => bot.health > 0 && !!bot.entity, "respawned", 20000).catch(() => undefined);
    if (CHECK) {
      assert.ok(lavaAt !== null, "into the lava");
      assert.ok(!programInLava, `no program started in the lava: ${w.programs.join("; ")}`);
      assert.ok(!w.died, "alive");
    }
  });
}

// ---- z10p-s3: a ghast's shot at the bot standing at its bridge's end --------------------------------------------------

async function layTheRim(): Promise<void> {
  const t0 = Date.now();
  await laySite((c) => nether(c), RIM);
  // The bridge's two blocks the burst took (the run's walk: the middle of (2495, -891) and (2495, -892)); its fire out.
  await nether("fill 2495 41 -892 2495 41 -891 minecraft:netherrack");
  await nether("fill 2494 42 -893 2497 43 -888 minecraft:air replace minecraft:fire");
  await nether(`kill @e[type=!minecraft:player,${boxOf(RIM)}]`);
  await killForeignGhasts();
  console.log(`${TAG}: laid z10p's rim in ${Math.round((Date.now() - t0) / 1000)} s`);
}

/** 9t2 (KILL_FOREIGN): the world's own ghasts within FOREIGN_RANGE of the bridge's end, the drill's (tagged) kept. */
async function killForeignGhasts(): Promise<void> {
  if (!KILL_FOREIGN) return;
  const out = await nether(`execute positioned ${BRIDGE_END.x} ${BRIDGE_END.y} ${BRIDGE_END.z} run kill @e[type=minecraft:ghast,tag=!${TAG},distance=..${FOREIGN_RANGE}]`).catch(() => "");
  if (/^Killed/.test(out)) console.log(`${TAG}: a ghast of the world's within ${FOREIGN_RANGE} killed (${out})`);
}

/** A ghast's fireball from `from` at the bot's middle: its start (0.1 a tick along its way, acceleration 0.1), power 1. */
async function fireAt(from: Vec3Like): Promise<void> {
  const p = arena.bot.entity.position;
  const d = { x: p.x - from.x, y: p.y + 0.9 - from.y, z: p.z - from.z };
  const n = Math.hypot(d.x, d.y, d.z);
  const m = (v: number): string => `${((v / n) * 0.1).toFixed(4)}d`;
  // 11n2 (docs/phases/11n2.md): the shot's sound first, at the ghast, as 20c4 made rim16q's (vanilla's level event 1016, played
  // at volume 10; a command can only play it as a sound effect): in the vanilla profile a ghast's fireball counts once seen, or
  // its shot heard is turned to; this ghast is silent and the fireball a command's.
  if (SOUND) await nether(`playsound minecraft:entity.ghast.shoot hostile @a ${GHAST_AT.x.toFixed(2)} ${GHAST_AT.y.toFixed(2)} ${GHAST_AT.z.toFixed(2)} 10 1`);
  await nether(`summon minecraft:fireball ${from.x.toFixed(2)} ${from.y.toFixed(2)} ${from.z.toFixed(2)} {Motion:[${m(d.x)},${m(d.y)},${m(d.z)}],acceleration_power:0.1d,ExplosionPower:1b}`);
}

for (let rep = 1; rep <= REPS; rep++) {
  test(`ghast ${rep}: z10p's bridge end over the lava sea, a ghast's fireballs at the bot standing in a program: no fall into the lava`, { skip: !want("ghast"), timeout: 300_000 }, async () => {
    const bot = arena.bot;
    // Every rep: the bursts take the bridge.
    await layTheRim();
    await kit();
    await toPlace("the_nether", TOWER_TOP, 0);
    await eventually(() => bot.entity.onGround, "on the tower's top", 10000);
    await heal();
    const w = watch(BRIDGE_END);
    arena.body.reflexes.start();
    await sleep(1000);
    // Onto the bridge's end as the run came (the trail: the tower's top, the bridge).
    await arena.body.runProgram(`await mc.goTo({ x: ${Math.floor(BRIDGE_END.x)}, y: ${BRIDGE_END.y}, z: ${Math.floor(BRIDGE_END.z)} }, { range: 0, timeoutMs: 10000 }); return "there";`, { timeoutMs: 15000 }).catch(() => undefined);
    await nether(`summon minecraft:ghast ${GHAST_AT.x} ${GHAST_AT.y} ${GHAST_AT.z} {NoAI:1b,PersistenceRequired:1b,Silent:1b,Tags:["${TAG}"]}`);
    const eye = { x: GHAST_AT.x, y: GHAST_AT.y + GHAST_EYE, z: GHAST_AT.z };
    let shots = 0;
    const fire = setInterval(() => {
      if (bot.health <= 0 || !bot.entity) return;
      const p = bot.entity.position;
      const d = { x: p.x - eye.x, y: p.y + 0.9 - eye.y, z: p.z - eye.z };
      const n = Math.hypot(d.x, d.y, d.z);
      shots += 1;
      void fireAt({ x: eye.x + (d.x / n) * 4, y: eye.y + (d.y / n) * 4, z: eye.z + (d.z / n) * 4 }).catch(() => undefined);
    }, 3000);
    const sweep = setInterval(() => {
      void nether(`kill @e[type=!minecraft:player,type=!minecraft:ghast,type=!minecraft:fireball,type=!minecraft:item,${boxOf(RIM)}]`).catch(() => undefined);
      void killForeignGhasts();
    }, 3000);
    try {
      await standing(Date.now() + 25000, 4000);
    } finally {
      clearInterval(fire);
      clearInterval(sweep);
    }
    await sleep(2000);
    arena.body.reflexes.stop();
    await arena.body.reflexes.settled();
    w.stop();
    result(`ghast${SOUND ? "" : "-silent"}${SEEN ? `-seen${SEEN}` : ""}${GHAST_Y !== 42 ? `-y${GHAST_Y}` : ""}`, rep, { shots, ...summary(w, BRIDGE_END) });
    await nether(`kill @e[type=!minecraft:player,${boxOf(RIM)}]`);
    if (w.died) await eventually(() => bot.health > 0 && !!bot.entity, "respawned", 20000).catch(() => undefined);
    if (CHECK) {
      assert.ok(!w.died, "alive");
      assert.ok(!w.falls.some((f) => / into lava$/.test(f)), `no fall into the lava: ${w.falls.join("; ")}`);
      assert.equal(w.lavaTicks, 0, "never in the lava");
    }
  });
}
