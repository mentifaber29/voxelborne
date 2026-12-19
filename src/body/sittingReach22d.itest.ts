// Round 22d on the server (docs/phases/22d.md): the sitting dragon's reach across, measured (22d's A, and 21g2's question 1:
// is a bot at feet 63 under a dragon at 66.1 to 66.8 on z21a's plateau hit?). sittingHarm.ts reckons from the game's rule that
// sitting it hurts only within its head's and neck's boxes, each grown by 1: at most 9.46 across from its middle at any
// heading, and in front of its head out of reach from about 8.7 on; the reach the bot kept from it was 12.5 (the wings' push).
// Here the game says it, as 4n's drill did beside the portal (dragonReach.itest.ts): zombies with NoAI and NoGravity in rings
// round the sitting dragon, 8 to 11 out every half block on 24 bearings a ring (the rings' bearings staggered so no two touch),
// their feet 2.5 below the dragon's height (the whole of their 1.95 within the boxes' height: the reach across alone), what
// each loses a hit of its head or neck (10; undead, no breath is held here). The dragon lands of itself on the island
// laid; the bot (a player: the dragon scans for one) stands 14.5 out on a bearing, the dragon held scanning (phase 6) turns
// to it, then held roaring (phase 7) it does not turn: the probes' losses are counted in each window, with what
// sittingHarm.ts says of each probe (inSittingHarm at the dragon's yaw as the client has it), so a hurt where the reckoning
// says none is seen. Then the bot itself is the probe (a player's 1.8, resistance IV: a hit of 6 on easy is 1.2): on the
// island's ground at 7.5 to 10.5 out along the dragon's heading, in front of its head, held roaring, hurt or not.
//   LOW22D_ISLAND z21a (default: the fixture 21g-z21a-portal, its pillar's top at 65), z22d (22d-z22d-portal, 63), eval (the
//                 test server's own island, 68, nothing laid)
//   LOW22D_BEARINGS the bot's bearings, degrees from east (+x) towards south (+z), default 22.5,45,0: an axis, a diagonal (the
//                 neck's corner reaches farthest) and between; the player probe on the first (z21a's plateau at 63 there)
// Nothing is asserted beyond the probes standing and the dragon sitting: this is the measurement A asks for.
import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import type { Bot } from "mineflayer";
import type { Entity } from "prismarine-entity";
import { Vec3 } from "vec3";
import { RconClient } from "../server/rcon";
import { loadEvalConfig } from "../eval/config";
import { connectBot, disconnect } from "../eval/runner";
import { prepareBot } from "../eval/setup";
import { dragonHead, isDragon } from "./dragon";
import { inSittingHarm, touchesAcross } from "./sittingHarm";
import { laySite, readClientBox, readSite, unloadSite } from "./testing/siteFixture";

const ISLAND_SAID = (process.env.LOW22D_ISLAND ?? "z21a").trim().toLowerCase();
const ISLAND = ISLAND_SAID === "eval" ? "eval" : ISLAND_SAID === "z22d" ? "z22d" : "z21a";
const SITE = ISLAND === "z22d" ? "22d-z22d-portal" : ISLAND === "z21a" ? "21g-z21a-portal" : null;
const TOP = ISLAND === "z22d" ? 63 : ISLAND === "z21a" ? 65 : 68;
const BEARINGS = (process.env.LOW22D_BEARINGS ?? "22.5,45,0").split(",").map(Number).filter(Number.isFinite);
const RINGS = [8, 8.5, 9, 9.5, 10, 10.5, 11];
const PER_RING = 24;
const PROBE_BELOW = 2.5;
const SITTING = new Set([5, 6, 7]);

let bot: Bot;
let rcon: RconClient;
const trace = (): void => undefined;
const sleep = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));
const inEnd = (c: string): Promise<string> => rcon.send(`execute in minecraft:the_end run ${c}`);
const numbers = (reply: string): number[] => [...reply.replace(/^.*entity data: /, "").matchAll(/-?\d+(\.\d+)?(E-?\d+)?/g)].map((m) => Number(m[0]));
const dragonData = async (path: string): Promise<number[]> => numbers(await inEnd(`data get entity @e[type=minecraft:ender_dragon,limit=1] ${path}`));
const r1 = (v: number): number => Math.round(v * 10) / 10;
const r2 = (v: number): number => Math.round(v * 100) / 100;

before(async () => {
  const config = loadEvalConfig();
  rcon = await RconClient.connect({ host: config.rconHost, port: config.rconPort, password: config.rconPassword, timeoutMs: 60000 });
  bot = await connectBot({ ...config, botUsername: "ReachProbeBot" });
  bot.on("error", () => undefined);
});

after(async () => {
  await inEnd("kill @e[tag=reach22d]").catch(() => undefined);
  await prepareBot(bot, rcon, undefined, { x: 512, z: 512 }, trace).catch(() => undefined);
  await disconnect(bot);
  rcon?.close();
});

function dragonEntity(): Entity | null {
  return Object.values(bot.entities).find((e) => isDragon(e) && !!e.position) ?? null;
}

/** The feet's height on the ground at (x, z) as the client sees it (from 100 down), null when not loaded. */
function standY(x: number, z: number): number | null {
  for (let y = 100; y > 40; y--) {
    const below = bot.blockAt(new Vec3(Math.floor(x), y - 1, Math.floor(z)));
    if (below?.boundingBox === "block" && bot.blockAt(new Vec3(Math.floor(x), y, Math.floor(z)))?.boundingBox === "empty" && bot.blockAt(new Vec3(Math.floor(x), y + 1, Math.floor(z)))?.boundingBox === "empty") return y;
  }
  return null;
}

function pillarTop(): number | null {
  for (let y = 90; y > 40; y--) if (bot.blockAt(new Vec3(0, y, 0))?.name === "bedrock") return y;
  return null;
}

interface Probe {
  tag: string;
  at: Vec3;
  r: number;
}

test(`22d: the sitting dragon's reach across on ${ISLAND}'s island, by probes in rings and by the bot in front of its head`, async (t) => {
  await prepareBot(bot, rcon, { end: { crystals: false } }, undefined, trace);
  for (const e of ["resistance 900 3", "fire_resistance 900 0", "regeneration 900 1"]) await rcon.send(`effect give ${bot.username} minecraft:${e} true`);
  const send = (c: string): Promise<string> => inEnd(c);
  const site = SITE ? readSite(SITE) : null;
  const backup = site ? readClientBox(bot, site.kept, "the tests' island") : null;
  const probes: Probe[] = [];
  let hold: NodeJS.Timeout | null = null;
  const holdPhase = async (phase: number): Promise<void> => {
    if (hold) clearInterval(hold);
    hold = setInterval(() => void inEnd(`data merge entity @e[type=minecraft:ender_dragon,limit=1] {DragonPhase:${phase}}`).catch(() => undefined), 1000);
    await inEnd(`data merge entity @e[type=minecraft:ender_dragon,limit=1] {DragonPhase:${phase}}`);
  };
  try {
    if (site) await laySite(send, site);
    for (let wait = 0; wait < 60 && pillarTop() !== TOP; wait++) await sleep(250);
    assert.equal(pillarTop(), TOP, "the island's pillar");
    const b0 = (BEARINGS[0] * Math.PI) / 180;
    const placeBot = async (bearing: number, out: number): Promise<Vec3> => {
      const x = Math.cos(bearing) * out;
      const z = Math.sin(bearing) * out;
      const y = standY(x, z) ?? TOP - 2;
      await inEnd(`tp ${bot.username} ${r2(x)} ${y} ${r2(z)}`);
      return new Vec3(x, y, z);
    };
    await placeBot(b0, 14.5);
    await sleep(2000);
    // Down of itself onto the portal.
    await inEnd("data merge entity @e[type=minecraft:ender_dragon,limit=1] {DragonPhase:2}");
    const deadline = Date.now() + 120000;
    while (Date.now() < deadline && !SITTING.has((await dragonData("DragonPhase"))[0])) await sleep(400);
    assert.ok(SITTING.has((await dragonData("DragonPhase"))[0]), "it sat down");
    await holdPhase(6);
    await sleep(3000);
    const pos = await dragonData("Pos");
    const dy = pos[1];
    t.diagnostic(`sitting at ${pos.map(r2).join(", ")} on ${ISLAND}'s island (pillar top ${pillarTop()}), probes' feet at ${r2(dy - PROBE_BELOW)}`);
    // The probes, in every free place of the rings.
    let n = 0;
    for (let k = 0; k < RINGS.length; k++) {
      for (let j = 0; j < PER_RING; j++) {
        const a = ((j + (k % 2) * 0.5) * 2 * Math.PI) / PER_RING;
        const at = new Vec3(pos[0] + Math.cos(a) * RINGS[k], dy - PROBE_BELOW, pos[2] + Math.sin(a) * RINGS[k]);
        const free = [0, 1, 2].every((h) => (bot.blockAt(new Vec3(Math.floor(at.x), Math.floor(at.y) + h, Math.floor(at.z)))?.boundingBox ?? "block") === "empty");
        if (!free) continue;
        const tag = `r22d${n++}`;
        await inEnd(`summon minecraft:zombie ${r2(at.x)} ${r2(at.y)} ${r2(at.z)} {NoAI:1b,NoGravity:1b,Silent:1b,IsBaby:0b,PersistenceRequired:1b,CanPickUpLoot:0b,Invulnerable:0b,Tags:["reach22d","${tag}"],attributes:[{id:"minecraft:max_health",base:1024}],Health:1024f}`);
        probes.push({ tag, at, r: RINGS[k] });
      }
    }
    t.diagnostic(`${probes.length} probes`);
    assert.ok(probes.length > 60, `probes placed: ${probes.length}`);
    const health = async (): Promise<Map<string, number>> => {
      const m = new Map<string, number>();
      for (const p of probes) {
        const v = numbers(await inEnd(`data get entity @e[tag=${p.tag},limit=1] Health`))[0];
        m.set(p.tag, Number.isFinite(v) ? v : Number.NaN);
      }
      return m;
    };
    const back = async (): Promise<void> => {
      for (const p of probes) await inEnd(`tp @e[tag=${p.tag},limit=1] ${r2(p.at.x)} ${r2(p.at.y)} ${r2(p.at.z)}`);
    };
    // The probe's bearing from the dragon's middle, from its head's (as the client has it): 0 straight ahead.
    const offHead = (d: Entity, at: Vec3): number => {
      const h = dragonHead(d);
      const ahead = Math.atan2(h.z - d.position.z, h.x - d.position.x);
      const to = Math.atan2(at.z - d.position.z, at.x - d.position.x);
      let off = ((to - ahead) * 180) / Math.PI;
      while (off > 180) off -= 360;
      while (off < -180) off += 360;
      return Math.round(off);
    };
    const report = (label: string, before: Map<string, number>, afterward: Map<string, number>, d: Entity | null, reckoned: boolean): void => {
      const hurt = probes.filter((p) => (before.get(p.tag) ?? 0) - (afterward.get(p.tag) ?? 0) > 0.5);
      const lines = hurt.map((p) => `${p.r}@${d ? offHead(d, p.at) : "?"}° -${r1((before.get(p.tag) ?? 0) - (afterward.get(p.tag) ?? 0))}`);
      const farthest = hurt.length ? Math.max(...hurt.map((p) => Math.hypot(p.at.x - (d?.position.x ?? 0), p.at.z - (d?.position.z ?? 0)))) : 0;
      let said = "";
      if (reckoned && d) {
        const yaw = d.yaw ?? 0;
        const feet = (p: Probe): Vec3 => p.at;
        const missed = hurt.filter((p) => !inSittingHarm(d.position, yaw, feet(p)));
        const spared = probes.filter((p) => !hurt.includes(p) && inSittingHarm(d.position, yaw, feet(p)));
        const turnSpared = probes.filter((p) => !hurt.includes(p) && touchesAcross(d.position, yaw, { x: p.at.x, z: p.at.z }, 0));
        said = `; sittingHarm at its yaw: hurt where it says none ${missed.length}${missed.length ? ` (${missed.map((p) => `${p.r}@${offHead(d, p.at)}°`).join(" ")})` : ""}, none where it says hurt ${spared.length}${spared.length ? ` (${spared.map((p) => `${p.r}@${offHead(d, p.at)}°`).join(" ")})` : ""}; touchesAcross (with the turn to each) says hurt, none: ${turnSpared.length}`;
      }
      t.diagnostic(`${label}: dragon ${d ? `(${r2(d.position.x)}, ${r2(d.position.y)}, ${r2(d.position.z)}) yaw ${r2(d.yaw ?? 0)} head (${r2(dragonHead(d).x)}, ${r2(dragonHead(d).z)})` : "-"}; hurt ${hurt.length}, farthest ${r2(farthest)} across: ${lines.join(" ")}${said}`);
    };
    for (const deg of BEARINGS) {
      const bearing = (deg * Math.PI) / 180;
      await back();
      await placeBot(bearing, 14.5);
      let h0 = await health();
      await holdPhase(6);
      await sleep(4000);
      let h1 = await health();
      report(`bot at ${deg}°, held scanning (its turn to the bot)`, h0, h1, dragonEntity(), false);
      await back();
      await holdPhase(7);
      await sleep(1000);
      h0 = await health();
      await sleep(8000);
      h1 = await health();
      report(`bot at ${deg}°, held roaring (no turn)`, h0, h1, dragonEntity(), true);
    }
    await inEnd("kill @e[tag=reach22d]");
    // The bot itself in front of its head, on the ground, held roaring.
    await placeBot(b0, 14.5);
    await holdPhase(6);
    await sleep(4000);
    await holdPhase(7);
    await sleep(1000);
    const d = dragonEntity();
    assert.ok(d, "the dragon seen");
    const h = dragonHead(d);
    const ahead = Math.atan2(h.z - d.position.z, h.x - d.position.x);
    const rows: string[] = [];
    for (const out of [7.5, 8, 8.5, 9, 9.5, 10, 10.5]) {
      const x = d.position.x + Math.cos(ahead) * out;
      const z = d.position.z + Math.sin(ahead) * out;
      const y = standY(x, z);
      if (y === null) continue;
      await inEnd(`tp ${bot.username} ${r2(x)} ${y} ${r2(z)}`);
      await sleep(600);
      let hurts = 0;
      let prev = bot.health;
      const onHealth = (): void => {
        if (bot.health < prev - 0.1) hurts += 1;
        prev = bot.health;
      };
      bot.on("health", onHealth);
      await sleep(4000);
      bot.removeListener("health", onHealth);
      const reckoned = inSittingHarm(d.position, d.yaw ?? 0, new Vec3(x, y, z));
      rows.push(`${out} out at feet ${y} (the dragon at ${r2(d.position.y)}, ${r2(d.position.y - y)} above): ${hurts} hurt(s), sittingHarm says ${reckoned ? "hurt" : "none"}`);
    }
    t.diagnostic(`the bot in front of its head (bearing ${r1((ahead * 180) / Math.PI)}°): ${rows.join(" | ")}`);
  } finally {
    if (hold) clearInterval(hold);
    await inEnd("kill @e[tag=reach22d]").catch(() => undefined);
    for (const type of ["area_effect_cloud", "dragon_fireball", "item"]) await inEnd(`kill @e[type=minecraft:${type},x=0,y=64,z=0,distance=..60]`).catch(() => undefined);
    await inEnd(`tp ${bot.username} 100.5 49 0.5`).catch(() => undefined);
    if (backup && site) {
      await laySite(send, backup);
      await unloadSite(send, site);
    }
  }
});
