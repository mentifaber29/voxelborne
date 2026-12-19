// Round xh2 on the server (docs/phases/xh2.md): the look in a fight (fightLook.ts), line (fightLookKnobs both off: 3764d829, wdig1, with
// dig1b before it) against fix, in the sky arena. combat.ts's attack with a wooden sword and no shield (the fight with no shield), the bot
// unhurt (resistance), cosmetics off (the test runner's default).
// Cases (XH2_CASES, default all):
//  - "husk": a husk (it walks at the bot and strikes) 6 blocks north, the bot facing east: it comes into reach by itself.
//  - "pig": a pig 3 blocks north, the bot facing east: struck, it flees, and the fight chases it.
// Judged from the packets the bot writes (the serializer's own write, after every wrapper), each hit (use_entity, mouse 1, at the
// target):
//  - its look (the last look written before it) on the target's box from the eyes then, as the server reads the hit;
//  - the turn in the 150 ms before it (the look written then against its look): a watcher's client steps another player's head
//    over 3 ticks (1.21.11), so a hit with a turn over 20 degrees in that time is seen mid-swing;
// and over the fight, the movement packets written while the target was in reach (3 from the eyes to its box): the share whose look
// met its box, and the swings (a turn of more than 20 degrees from the packet before).
// Env: XH2_CASES, XH2_ARMS (default "line,fix"), XH2_REPS (default 3), XH2_LOG.
// Run: XH2_REPS=3 npm run test:file -- src/body/fightLook.itest.ts
import assert from "node:assert/strict";
import fs from "node:fs";
import { after, before, test } from "node:test";
import type { Entity } from "prismarine-entity";
import { Vec3 } from "vec3";
import { fromPacket, lookAngle, lookDirection, type Look } from "./aim";
import { attack } from "./combat";
import { fightLookKnobs, fightLookReport, settleKnobs, type FightLookReport } from "./fightLook";
import { boxOfEntity, rayEntry } from "./neutralSwing";
import { nearbyEntities } from "./observe";
import { openArena, type Arena } from "./testing/arena";
import { eventually, sleep } from "./testing/helpers";

const ALL = ["husk", "pig"];
const CASES = (process.env.XH2_CASES ?? ALL.join(",")).split(",").map((s) => s.trim()).filter(Boolean);
const ARMS = (process.env.XH2_ARMS ?? "line,fix").split(",").map((s) => s.trim()).filter(Boolean);
const REPS = Math.max(1, Number(process.env.XH2_REPS ?? 3));
const LOG = process.env.XH2_LOG ?? "";
const SWING_DEG = 20;
const WATCH_MS = 150;

let arena: Arena;
const knobsWere = { ...fightLookKnobs };
const log = (line: string): void => {
  if (LOG) fs.appendFileSync(LOG, `${line}\n`);
};

interface Written {
  t: number;
  look: Look;
  feet: Vec3;
  movement: boolean;
}
let written: Written[] = [];
let target: Entity | null = null;
interface HitSeen {
  t: number;
  on: boolean;
  turn150: number;
  on150: boolean;
}
let hits: HitSeen[] = [];
let inReachPackets = 0;
let inReachOn = 0;
let inReachSwings = 0;

function meets(feet: Vec3, look: Look, e: Entity): boolean {
  const t = rayEntry(feet.offset(0, 1.62, 0), lookDirection(look), boxOfEntity(e));
  return t !== null && t <= 3;
}

function boxDistance(eyes: Vec3, e: Entity): number {
  const b = boxOfEntity(e);
  const c = (v: number, lo: number, hi: number): number => Math.max(lo, Math.min(hi, v));
  return eyes.distanceTo(new Vec3(c(eyes.x, b.min.x, b.max.x), c(eyes.y, b.min.y, b.max.y), c(eyes.z, b.min.z, b.max.z)));
}

function watchPackets(): void {
  const bot = arena.bot;
  const client = bot._client as unknown as { serializer: { write: (packet: { name: string; params: Record<string, unknown> }) => boolean } };
  const write = client.serializer.write.bind(client.serializer);
  let feet: Vec3 | null = null;
  let look: Look | null = null;
  client.serializer.write = (packet) => {
    const { name, params } = packet;
    const now = Date.now();
    if ((name === "position" || name === "position_look") && typeof params.x === "number") feet = new Vec3(params.x, params.y as number, params.z as number);
    if ((name === "look" || name === "position_look") && typeof params.yaw === "number") look = fromPacket({ yaw: params.yaw, pitch: params.pitch as number });
    const movement = name === "position" || name === "position_look" || name === "look" || name === "flying";
    if (movement && look) {
      const f = feet ?? bot.entity.position.clone();
      const prev = written.length > 0 ? written[written.length - 1] : null;
      written.push({ t: now, look, feet: f, movement: true });
      const e = target ? bot.entities[target.id] : null;
      if (e && boxDistance(f.offset(0, 1.62, 0), e) <= 3) {
        inReachPackets += 1;
        if (meets(f, look, e)) inReachOn += 1;
        if (prev && lookAngle(prev.look, look) > SWING_DEG) inReachSwings += 1;
      }
    }
    if (name === "use_entity" && target && params.target === target.id && params.mouse === 1 && look) {
      const e = bot.entities[target.id] ?? target;
      const f = feet ?? bot.entity.position.clone();
      const before = [...written].reverse().find((w) => w.t <= now - WATCH_MS) ?? written[0];
      hits.push({ t: now, on: meets(f, look, e), turn150: before ? lookAngle(before.look, look) : 0, on150: before ? meets(before.feet, before.look, e) : false });
    }
    return write(packet);
  };
}

before(async () => {
  arena = await openArena("FightLook_xh2");
  await arena.cmd("difficulty easy");
  await arena.cmd("gamerule spawn_mobs false");
  await arena.cmd("time set day");
  if (LOG) fs.writeFileSync(LOG, "");
  watchPackets();
});

after(async () => {
  Object.assign(fightLookKnobs, knobsWere);
  await arena?.cmd("gamerule spawn_mobs true").catch(() => undefined);
  await arena?.reset().catch(() => undefined);
  await arena?.close();
});

interface Rep {
  arm: string;
  name: string;
  killed: boolean;
  outcome: string;
  ms: number;
  hits: number;
  hitsOn: number;
  hitsMidSwing: number;
  hitsOn150: number;
  maxTurn150: number;
  inReachPackets: number;
  inReachOn: number;
  inReachSwings: number;
  report: FightLookReport;
}

async function rep(name: string, arm: string): Promise<Rep> {
  const bot = arena.bot;
  const fix = arm === "fix";
  fightLookKnobs.keep = fix;
  fightLookKnobs.gate = fix;
  await arena.reset();
  await arena.cmd("item replace entity {bot} hotbar.0 with minecraft:wooden_sword");
  await arena.cmd("effect give {bot} minecraft:resistance 120 4 true");
  await eventually(() => bot.inventory.slots[36]?.name === "wooden_sword", "the sword", 8000);
  bot.setQuickBarSlot(0);
  const o = arena.at(0, 0, 0);
  await arena.cmd(`tp {bot} ${o.x + 0.5} ${o.y} ${o.z + 0.5} -90 0`);
  await sleep(300);
  const at = name === "husk" ? arena.at(0, 0, -6) : arena.at(0, 0, -3);
  await arena.cmd(`execute in minecraft:overworld run summon minecraft:${name} ${at.x + 0.5} ${at.y} ${at.z + 0.5}`);
  await eventually(() => nearbyEntities(bot, { name, maxDistance: 12 }).length > 0, `the ${name}`, 8000);
  const id = nearbyEntities(bot, { name, maxDistance: 12 })[0].id;
  target = bot.entities[id];
  written = [];
  hits = [];
  inReachPackets = 0;
  inReachOn = 0;
  inReachSwings = 0;
  const before = { ...fightLookReport(bot) };
  const t0 = Date.now();
  let outcome = "killed";
  let killed = false;
  try {
    const r = await attack(arena.body.context(new AbortController().signal), target, { timeoutMs: 30000 });
    killed = !!r.killed;
  } catch (e) {
    outcome = e instanceof Error ? e.message : String(e);
  }
  const ms = Date.now() - t0;
  const after = fightLookReport(bot);
  const diff = Object.fromEntries(Object.entries(after).map(([k, v]) => [k, v - (before as unknown as Record<string, number>)[k]])) as unknown as FightLookReport;
  const r: Rep = {
    arm,
    name,
    killed,
    outcome,
    ms,
    hits: hits.length,
    hitsOn: hits.filter((h) => h.on).length,
    hitsMidSwing: hits.filter((h) => h.turn150 > SWING_DEG).length,
    hitsOn150: hits.filter((h) => h.on150).length,
    maxTurn150: Math.round(Math.max(0, ...hits.map((h) => h.turn150))),
    inReachPackets,
    inReachOn,
    inReachSwings,
    report: diff
  };
  log(`REP ${JSON.stringify(r)}`);
  for (const h of hits) log(`  hit +${h.t - t0} ms: ${h.on ? "on" : "off"}, turn in 150 ms ${h.turn150.toFixed(0)}, on 150 ms before ${h.on150}`);
  target = null;
  bot.clearControlStates();
  return r;
}

test("xh2: in a fight the look stays on the mob and each hit goes out with the look on its box, line against fix", { timeout: 60 * 60 * 1000 }, async () => {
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
      const share = sum((r) => r.inReachPackets) > 0 ? Math.round((100 * sum((r) => r.inReachOn)) / sum((r) => r.inReachPackets)) : 0;
      const keys = Object.keys(rs[0]?.report ?? {}) as Array<keyof FightLookReport>;
      const report = Object.fromEntries(keys.map((k) => [k, sum((r) => r.report[k])]));
      const line = `MEASURE ${name} ${arm}: killed ${rs.filter((r) => r.killed).length}/${rs.length}, ms ${rs.map((r) => r.ms).join("/")}, hits ${sum((r) => r.hits)} (on ${sum((r) => r.hitsOn)}, mid-swing ${sum((r) => r.hitsMidSwing)}, widest turn in 150 ms ${Math.max(...rs.map((r) => r.maxTurn150))}), in reach ${sum((r) => r.inReachPackets)} packets, look on the box ${share}%, swings ${sum((r) => r.inReachSwings)}, xh2 ${JSON.stringify(report)}${rs.some((r) => !r.killed) ? `, outcomes ${[...new Set(rs.map((r) => r.outcome))].join(" | ")}` : ""}`;
      console.log(line);
      log(line);
    }
  }
  for (const r of reps.filter((x) => x.arm === "fix")) {
    assert.equal(r.killed, true, `${r.name} fix: ${r.outcome}`);
    assert.equal(r.hitsOn, r.hits, `${r.name} fix: a hit off the box`);
    // settle1 (docs/phases/settle1.md, the owner's word of 2026-12-14: strike as soon as the look is on the mob, no calm look first):
    // with settleKnobs.strikeOnBox a hit may go out mid-swing; the look on the box above still holds. SETTLE1=off: xh2's settling.
    if (!settleKnobs.strikeOnBox) assert.equal(r.hitsMidSwing, 0, `${r.name} fix: a hit mid-swing`);
  }
});
