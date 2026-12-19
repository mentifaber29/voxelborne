// Round bows3 (docs/phases/bows3.md): the skills that meet piglins measured against piglins with crossbows (the owner's 151,
// 2026-12-05: "not for the sword piglins' skills, but there should of course also be tests etc. against crossbow piglins": the sword
// piglins' drills keep their golden swords; the skills get drills against crossbow piglins too). Every piglin here is summoned
// through summonArmed with no hand named: the crossbow written in and read back from the server (bows2's question 89).
//
// The place: a flat Nether floor built high in the test server's Nether (netherrack 41 by 41 at y 99, barriers round it and
// over it; natural spawning off), as piglinPair12r's. The kit: the runs' when crossbow piglins shot them (z17h-s9 81.0, z19g-s8
// 92.6, z20c-s3 125.8 and 132.3, z20g-s8 203.9: iron armour with an iron helmet, no gold worn, a shield in the off hand and two
// more, an iron sword), health 20, food 17 (no regeneration in the measure). The vanilla perception (the whole run's). The
// reflexes on. A piglin made angry at the bot by a blow of 0.5 "by" it (anger(): a summoned one takes its time to notice a
// player with no gold), except in the gold case.
// Cases (BOWS3, a comma list; default "x1,x2,x3,mix,walk,gold,brute,hoglin"; BOWS3_REPS the reps of each arm, default 4):
//   x1     one crossbow piglin 7 off west, the bot facing it; 40 s or none left;
//   x2     two, 7 off west and 6.7 off north-west;
//   x3     three (z20g-s8's three shooters), 7 off west, north-west and south-west;
//   mix    a crossbow piglin 7 off west and a piglin with a golden sword 5 off north-west (12r's pair rule fights swords only);
//   walk   the model's walk across the floor and back, three legs between 16 west and 16 east (z20g-s8's walk for the portal
//          through piglins with no gold worn: the guard beside a walk, 20d's walks round piglins), a crossbow piglin 6 off the
//          walk's line half way; 40 s or the walk's end;
//   gold   a golden helmet worn (piglins neutral), two crossbow piglins not angered 3 off the walk's line, the same walk: they
//          leave the bot alone (no bolt, no reaction to them).
//   brute  a golden helmet worn, a piglin brute (its golden axe) 9 off west coming, two crossbow piglins not angered 5 off
//          north and south: the flight from the brute (5j, 14g) among them; 30 s;
//   brute0 the same with no piglin (not in the default): the brute's flight alone on this floor, the comparison;
//   hoglin a golden helmet worn, a hoglin angered 6 off west (a crimson forest's), two crossbow piglins not angered 6 off north
//          and south (piglins hunt hoglins: their bolts in the fight's way); the hoglin fought; 30 s or none hostile left.
// Arms (BOWS3_ARMS, a comma list, default "line,fix"; the first turned every other rep), piglinBolts.ts piglinBoltKnobs: "line"
// both off (main's rules), "cycle" the crossbow piglin in 8v's cycle only, "loaded" the loaded crossbow read as a draw only, "fix"
// both on.
// Measured a rep: dead or not, the lowest health, the bolts shot (arrows spawned within 24 of the bot), the bolts that hit (the
// shield up or down), the bolts blocked (the shield's sound at the bot), the blows (up or down), the piglins killed and when,
// the bot's strikes, the walk's end, the reactions and their ends. One BOWS3 line a rep, a SUM line an arm and case at the end.
// Not asserted (a measurement).
// BOWS3_LATE (ms, default 0): in x1, x2, x3 and mix the reflexes start that long after the anger (a first bolt in before them, as
// from a piglin out of the view); BOWS3_TRACE=on: the reflexes' reading of the cycle every 250 ms for a rep's first 4 s.
// Run: BOWS3=x1 npx tsx tools/coordinator/lockrun.ts 8 "bows3 x1" --limit 60 -- npx tsx --test --test-concurrency=1 --test-force-exit src/body/crossbowPiglinBows3.itest.ts
import { after, before, test } from "node:test";
import { Vec3 } from "vec3";
import { stopHits, watchHits } from "../eval/hits";
import { forgetBastions } from "./bastion";
import { forgetCaution } from "./caution";
import { soundName } from "./hearing";
import { forgetMobs, knownHostiles, mobKnown } from "./mobKnown";
import { stopNavigation } from "./nav";
import { OPEN, VANILLA, setPerception } from "./perception";
import { cycleTakes, holdsCrossbow, loadedCrossbow, piglinBoltKnobs } from "./piglinBolts";
import { setReacting } from "./reacting";
import { readyShield } from "./shield";
import { entityInSight } from "./sight";
import { openArena, type Arena } from "./testing/arena";
import { arenaHelpers, eventually, sleep } from "./testing/helpers";
import { summonArmed } from "./testing/spawnHand";
import { lastAttacker } from "./threats";

const CASES = (process.env.BOWS3 ?? "x1,x2,x3,mix,walk,gold,brute,hoglin").split(",").map((s) => s.trim()).filter(Boolean);
const REPS = Math.max(1, Number(process.env.BOWS3_REPS ?? 4));
const ARMS = (process.env.BOWS3_ARMS ?? "line,fix").split(",").map((s) => s.trim()).filter(Boolean);
const FIGHT_MS = Number(process.env.BOWS3_MS ?? 40_000);
/** The fights' cases: ms after the anger with the reflexes still off (a first bolt in before they start; default 0). */
const LATE_MS = Number(process.env.BOWS3_LATE ?? 0);
/** BOWS3_TRACE=on: the reflexes' reading of the cycle every 250 ms for the first 4 s of a rep (the diagnosis). */
const TRACE = (process.env.BOWS3_TRACE ?? "off").trim() === "on";
const TAG = "bows3";

let arena: Arena;
const h = arenaHelpers(() => arena);
let deaths = 0;
const nether = (c: string): Promise<string> => arena.cmd(`execute in minecraft:the_nether run ${c}`);
/** The floor's middle (the feet), its top at y 99. */
const C = { x: 4700, y: 100, z: 4700 };
const R = 20;
const AREA = `x=${C.x - R - 8},y=${C.y - 45},z=${C.z - R - 8},dx=${2 * R + 16},dy=60,dz=${2 * R + 16}`;
let built = false;
const r1 = (n: number): number => Math.round(n * 10) / 10;

/** The round's knobs by the arm (piglinBolts.ts): "line" both off (main's rules), "cycle" the cycle only, "loaded" the loaded read only, "fix" both on. */
function applyArm(arm: string): void {
  piglinBoltKnobs.cycle = arm === "fix" || arm === "cycle";
  piglinBoltKnobs.loaded = arm === "fix" || arm === "loaded";
}

before(async () => {
  arena = await openArena("XbowPiglinBot");
  arena.bot.on("death", () => {
    deaths += 1;
  });
  await arena.cmd("gamerule spawn_mobs false");
  setPerception(arena.bot, VANILLA);
});

after(async () => {
  applyArm("fix");
  arena?.body.reflexes.stop();
  if (arena) stopHits(arena.bot);
  summary();
  if (arena) setPerception(arena.bot, OPEN);
  await arena?.cmd("gamerule spawn_mobs true").catch(() => undefined);
  await nether(`kill @e[type=!minecraft:player,${AREA}]`).catch(() => undefined);
  await nether(`forceload remove ${C.x - R - 6} ${C.z - R - 6} ${C.x + R + 6} ${C.z + R + 6}`).catch(() => undefined);
  await arena?.cmd("execute in minecraft:overworld run tp {bot} 8200.5 200 8200.5").catch(() => undefined);
  await sleep(1500);
  await arena?.reset().catch(() => undefined);
  await arena?.close();
});

async function fill(x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, block: string): Promise<void> {
  let reply = "";
  for (let attempt = 0; attempt < 100; attempt++) {
    reply = await nether(`fill ${x0} ${y0} ${z0} ${x1} ${y1} ${z1} minecraft:${block}`);
    if (/^Successfully filled|^No blocks were filled/.test(reply)) return;
    await sleep(100);
  }
  throw new Error(`fill answered "${reply}"`);
}

/** The floor: netherrack at y 99 from x -R to R, 3 deep; barriers round it and over it (8 up), the inside air. */
async function build(): Promise<void> {
  if (built) return;
  await nether(`forceload add ${C.x - R - 6} ${C.z - R - 6} ${C.x + R + 6} ${C.z + R + 6}`);
  await nether(`tp {bot} ${C.x + 0.5} ${C.y + 4} ${C.z + 0.5}`);
  await eventually(() => arena.bot.game?.dimension?.includes("nether") === true, "in the Nether", 30000);
  await sleep(2000);
  const [x0, x1, z0, z1] = [C.x - R, C.x + R, C.z - R, C.z + R];
  for (let y = C.y - 4; y <= C.y + 9; y += 7) await fill(x0 - 1, y, z0 - 1, x1 + 1, Math.min(C.y + 9, y + 6), z1 + 1, "barrier");
  for (let y = C.y; y <= C.y + 8; y += 5) await fill(x0, y, z0, x1, Math.min(C.y + 8, y + 4), z1, "air");
  await fill(x0, C.y - 3, z0, x1, C.y - 1, z1, "netherrack");
  built = true;
}

async function quiet(): Promise<void> {
  const bot = arena.bot;
  arena.body.interrupt("bows3: the rep's end");
  arena.body.reflexes.stop();
  await arena.body.reflexes.settled();
  setReacting(bot, null);
  stopNavigation(bot);
  bot.clearControlStates();
  if (bot.health <= 0 || !bot.entity) await eventually(() => bot.health > 0 && !!bot.entity, "respawned", 20000).catch(() => undefined);
}

function worn(item: string, left: number): string {
  const max = arena.bot.registry.itemsByName[item]?.maxDurability ?? 0;
  return `minecraft:${item}[minecraft:damage=${Math.max(0, Math.round(max * (1 - left)))}]`;
}

/** The runs' kit (z20g-s8's at 203.8 and the like): iron armour, `head` on it, a shield in the off hand and two more, an iron sword in hand. */
async function atStart(x: number, z: number, yaw: number, head: string): Promise<void> {
  const bot = arena.bot;
  await build();
  await nether(`kill @e[type=!minecraft:player,${AREA}]`);
  await nether(`tp {bot} ${x} ${C.y} ${z} ${yaw} 0`);
  await eventually(() => bot.entity.onGround && Math.abs(bot.entity.position.x - x) < 0.1 && Math.abs(bot.entity.position.z - z) < 0.1, "at the start", 10000);
  await arena.cmd("clear {bot}");
  for (const [slot, item, left] of [["head", head, 0.89], ["chest", "iron_chestplate", 0.6], ["legs", "iron_leggings", 0.57], ["feet", "iron_boots", 0.51]] as const) await arena.cmd(`item replace entity {bot} armor.${slot} with ${worn(item, left)}`);
  await arena.cmd(`item replace entity {bot} weapon.offhand with ${worn("shield", 0.63)}`);
  // old3b (docs/phases/old3b.md, job N4): the off hand's shield at the client before the give counts shields (h.give waits for
  // exactly the count before it plus 2, every slot counted: a shield that came into the off hand after that count was read made
  // it 3, "timed out waiting for: 2 shield in inventory" in 2 of 8 arms, the setup's race, no behaviour in it).
  await eventually(() => bot.inventory.slots[45]?.name === "shield", "the off hand's shield at the client", 5000);
  await arena.cmd(`give {bot} ${worn("iron_sword", 0.8)}`);
  for (const [item, n] of [["shield", 2], ["cooked_porkchop", 12], ["cobblestone", 64], ["netherrack", 40], ["water_bucket", 1], ["stone_pickaxe", 1], ["iron_pickaxe", 1]] as Array<[string, number]>) await h.give(item, n);
  await readyShield(bot).catch(() => false);
  const sword = bot.inventory.items().find((i) => i.name === "iron_sword");
  if (sword) await bot.equip(sword, "hand").catch(() => undefined);
  await arena.cmd("effect clear {bot}");
  await arena.cmd("effect give {bot} minecraft:instant_health 1 10 true");
  // Food 17 (the bar under 18: no regeneration in the measure), then the health full.
  await arena.cmd("effect give {bot} minecraft:hunger 4 255 true");
  await eventually(() => bot.food <= 17, "food down", 15000).catch(() => undefined);
  await arena.cmd("effect clear {bot} minecraft:hunger");
  await arena.cmd("effect give {bot} minecraft:instant_health 1 10 true");
  await eventually(() => bot.health >= 19.9, "full health", 8000).catch(() => undefined);
  forgetCaution(bot);
  forgetMobs(bot);
  // The brute case's brute makes a bastion's zone here (bastion.ts, a brute seen): the next case's walk would be refused in it.
  forgetBastions(bot);
  setPerception(bot, VANILLA);
  await sleep(500);
  // A health drop of the setup (the body's "damage" event) still within the reflexes' 3 s at the rep's start read as a hit
  // ("attacked by piglin": the defend on the nearest piglin, its attacker the last arm's): waited out first (seen in x3's
  // second arms, the line's and the fix's alike).
  const since = arena.body.msSinceDamage();
  if (since < 3500) {
    console.log(`BOWS3 setup: a health drop ${since} ms before the rep's start, waited out`);
    await sleep(3500 - since);
  }
}

/** A piglin through summonArmed: no hand named, the crossbow written in and read back (`sword`: the golden sword named). */
async function summonPiglin(x: number, z: number, sword = false): Promise<void> {
  const nbt = `{PersistenceRequired:1b,CanPickUpLoot:0b,IsImmuneToZombification:1b,Tags:["${TAG}"]}`;
  const out = await summonArmed(nether, `summon minecraft:piglin ${x} ${C.y} ${z} ${nbt}`, sword ? "golden_sword" : undefined);
  if (!/Summoned/.test(out)) throw new Error(out);
}
/** Every piglin about made angry at the bot (a blow of 0.5 by it: the runs' were hostile with no gold worn). */
async function anger(): Promise<void> {
  await nether(`execute as @e[type=minecraft:piglin,${AREA}] run damage @s 0.5 minecraft:player_attack by ${arena.bot.username}`);
}

interface Out {
  arm: string;
  died: boolean;
  lowest: number;
  bolts: number;
  boltHits: { up: number; down: number };
  blocked: number;
  blows: { up: number; down: number };
  lost: number;
  kills: number;
  killedAt: number[];
  left: number;
  strikes: number;
  walk: string;
  reactions: string[];
  ends: string[];
  seconds: number;
}
const outs = new Map<string, Out[]>();

async function measure(name: string, arm: string, rep: number, ms: number, program?: { code: string }, holds?: () => boolean): Promise<Out> {
  const bot = arena.bot;
  const out: Out = { arm, died: false, lowest: bot.health, bolts: 0, boltHits: { up: 0, down: 0 }, blocked: 0, blows: { up: 0, down: 0 }, lost: 0, kills: 0, killedAt: [], left: 0, strikes: 0, walk: "", reactions: [], ends: [], seconds: 0 };
  const t0 = Date.now();
  const sec = (): string => ((Date.now() - t0) / 1000).toFixed(1);
  // The reactions under way (a walk's rep goes on through the one that cut it, to its end).
  let active = 0;
  let quietAt = Date.now();
  const onStart = (d: { name: string; why?: string }): void => {
    active += 1;
    out.reactions.push(`${sec()} ${d.name}: ${String(d.why ?? "").slice(0, 90)}`);
  };
  const onEnd = (d: { name: string; outcome?: string }): void => {
    active = Math.max(0, active - 1);
    if (active === 0) quietAt = Date.now();
    out.ends.push(`${sec()} ${d.name} -> ${String(d.outcome ?? "").slice(0, 160)}`);
  };
  const onHeld = (words: unknown): void => void out.reactions.push(`${sec()} cycle_held: ${String(words).slice(0, 90)}`);
  bot.on("reaction_start" as never, onStart as never);
  bot.on("reaction_end" as never, onEnd as never);
  bot.on("cycle_held" as never, onHeld as never);
  const traced: string[] = [];
  const trace = TRACE
    ? setInterval(() => {
        if (Date.now() - t0 > 4000 || !bot.entity) return;
        const r = arena.body.reflexes as unknown as { cycleKindsNow(): ReadonlySet<string>; shooterAnswerNow(h: unknown[], hit?: unknown, engaged?: boolean, own?: boolean): unknown; host: { msSinceDamage(): number } };
        const kinds = r.cycleKindsNow();
        const pigs = Object.values(bot.entities).filter((e) => e.name === "piglin" && e.position).map((e) => `${e.id}@${r1(e.position.distanceTo(bot.entity.position))} known ${mobKnown(bot, e)} sight ${entityInSight(bot, e)} xbow ${holdsCrossbow(e as never)} takes ${cycleTakes(bot, kinds, e)}`);
        // The tick's own list (reflexes.ts: the known hostiles within FLEE_DISTANCE, 16).
        const hostiles = knownHostiles(bot, 16) as unknown[];
        let answer: unknown;
        try {
          answer = r.shooterAnswerNow(hostiles);
        } catch (e) {
          answer = `threw ${String(e).slice(0, 80)}`;
        }
        const hit = lastAttacker(bot);
        traced.push(`${sec()} kinds [${[...kinds].join(",")}] dmg ${r.host.msSinceDamage()} ms ago, last attacker ${hit ? `${hit.name}#${hit.id} ${Date.now() - hit.t} ms ago` : "-"}; answer ${JSON.stringify(answer)?.slice(0, 200)}; ${pigs.join(" | ")}`);
      }, 250)
    : null;
  watchHits(bot, (type, data) => {
    if (type !== "hurt" || !data) return;
    const d = data as { damage: string; shield: string; health: [number, number]; cause?: { name?: string } | null };
    out.lost += Math.max(0, d.health[0] - d.health[1]);
    const up = d.shield === "up" ? "up" : "down";
    if (d.damage === "arrow") out.boltHits[up] += 1;
    else if (d.damage === "mob_attack") out.blows[up] += 1;
  });
  const onSpawn = (e: { name?: string; position?: Vec3 }): void => {
    if (e.name === "arrow" && e.position && bot.entity && e.position.distanceTo(bot.entity.position) <= 24) out.bolts += 1;
  };
  bot.on("entitySpawn", onSpawn as never);
  const client = bot._client as unknown as { on(e: string, f: (p: Record<string, unknown>) => void): void; removeListener(e: string, f: (p: Record<string, unknown>) => void): void };
  const onSound = (p: Record<string, unknown>): void => {
    if (!bot.entity) return;
    const s = (soundName(bot, p.sound as never, p.soundId as number | undefined) ?? "").replace(/^minecraft:/, "");
    const at = { x: Number(p.x) / 8, z: Number(p.z) / 8 };
    if (/shield\.block/.test(s) && Math.hypot(at.x - bot.entity.position.x, at.z - bot.entity.position.z) <= 2) out.blocked += 1;
  };
  client.on("sound_effect", onSound);
  const attack = bot.attack.bind(bot);
  bot.attack = ((target: never, ...rest: never[]) => {
    out.strikes += 1;
    return (attack as (...a: unknown[]) => unknown)(target, ...rest);
  }) as typeof bot.attack;
  const piglinIds = new Set<number>();
  const onDead = (e: { id: number }): void => {
    if (!piglinIds.has(e.id)) return;
    out.kills += 1;
    out.killedAt.push(r1((Date.now() - t0) / 1000));
  };
  bot.on("entityDead" as never, onDead as never);
  const onTick = (): void => {
    if (!bot.entity?.position) return;
    out.lowest = Math.min(out.lowest, bot.health);
    for (const e of Object.values(bot.entities)) if (e.name === "piglin") piglinIds.add(e.id);
  };
  bot.on("physicsTick", onTick);
  const deaths0 = deaths;
  const alive = (): number => Object.values(bot.entities).filter((e) => e.name === "piglin" && e.isValid !== false && e.position && bot.entity && e.position.distanceTo(bot.entity.position) < 48 && (e.health ?? 1) > 0).length;
  try {
    arena.body.reflexes.start();
    const run = program ? arena.body.runProgram(program.code, { timeoutMs: ms }).then((r) => `${r.status}${r.error ? `: ${JSON.stringify(r.error).slice(0, 160)}` : ""}`, (e: unknown) => `threw ${String(e).slice(0, 160)}`) : null;
    let walked: string | null = null;
    let walkedAt = 0;
    if (run) void run.then((w) => ((walked = w), (walkedAt = Date.now())));
    while (Date.now() - t0 < ms && deaths === deaths0) {
      await sleep(250);
      if (!program && (holds ? !holds() : alive() === 0)) break;
      // A program's rep: over 2 s after the program's end with no reaction under way (one that cut the walk runs to its end).
      // (both clocks: the reaction that cut the walk is told a moment after the program's end)
      if (program && walked !== null && active === 0 && Date.now() - Math.max(quietAt, walkedAt) >= 2000) break;
    }
    if (run) {
      if (walked === null) arena.body.interrupt("bows3: time up");
      out.walk = walked ?? `${await run} (cut at the rep's end)`;
    }
    await sleep(500);
  } finally {
    bot.removeListener("physicsTick", onTick);
    if (trace) clearInterval(trace);
    bot.removeListener("cycle_held" as never, onHeld as never);
    bot.attack = attack;
    stopHits(bot);
    client.removeListener("sound_effect", onSound);
    bot.removeListener("entitySpawn", onSpawn as never);
    for (const [e, f] of [["reaction_start", onStart], ["reaction_end", onEnd], ["entityDead", onDead]] as const) bot.removeListener(e as never, f as never);
    await quiet();
  }
  out.died = deaths > deaths0;
  if (out.died) out.lowest = 0;
  out.left = out.died ? -1 : alive();
  out.seconds = Math.round((Date.now() - t0) / 1000);
  console.log(`BOWS3 ${name} ${arm} rep ${rep}: ${out.died ? "DIED" : "alive"}; lowest ${r1(out.lowest)}, lost ${r1(out.lost)}; bolts ${out.bolts}, hit ${out.boltHits.up + out.boltHits.down} (shield up ${out.boltHits.up}, down ${out.boltHits.down}), blocked ${out.blocked}; blows ${out.blows.up + out.blows.down} (up ${out.blows.up}, down ${out.blows.down}); killed ${out.kills} (at ${out.killedAt.join(",") || "-"} s), left ${out.left}; strikes ${out.strikes}${program ? `; walk ${out.walk}` : ""}; ${out.seconds} s; reactions ${out.reactions.length}: ${out.reactions.join(" | ").slice(0, 900)} || ends: ${out.ends.join(" | ").slice(0, 1400)}`);
  if (traced.length > 0) console.log(`BOWS3 TRACE ${name} ${arm} rep ${rep}:\n${traced.join("\n")}`);
  if (out.died) await eventually(() => bot.health > 0, "respawned", 20000).catch(() => undefined);
  await nether(`kill @e[type=!minecraft:player,${AREA}]`).catch(() => undefined);
  outs.set(`${name} ${arm}`, [...(outs.get(`${name} ${arm}`) ?? []), out]);
  return out;
}

function summary(): void {
  for (const [k, os] of outs) {
    const sum = (f: (o: Out) => number): number => r1(os.reduce((a, o) => a + f(o), 0));
    console.log(`BOWS3 SUM ${k} (${os.length} reps): died ${os.filter((o) => o.died).length}; lowest ${os.map((o) => r1(o.lowest)).join(",")}; lost ${sum((o) => o.lost)}; bolts ${sum((o) => o.bolts)}, hit ${sum((o) => o.boltHits.up + o.boltHits.down)} (up ${sum((o) => o.boltHits.up)}), blocked ${sum((o) => o.blocked)}; blows ${sum((o) => o.blows.up + o.blows.down)}; killed ${sum((o) => o.kills)}, all killed in ${os.filter((o) => !o.died && o.left === 0).length} (at ${os.filter((o) => !o.died && o.left === 0).map((o) => o.killedAt[o.killedAt.length - 1] ?? "-").join(",")} s); strikes ${sum((o) => o.strikes)}`);
  }
}

/** The arms of a rep, the first one turned every other rep. */
const armsOf = (rep: number): string[] => (rep % 2 === 1 ? ARMS : [...ARMS].reverse());
const piglinsAt = (k: number): number => Object.values(arena.bot.entities).filter((e) => e.name === "piglin").length;

const FIGHTS: Record<string, Array<{ dx: number; dz: number; sword?: boolean }>> = {
  x1: [{ dx: -7, dz: 0 }],
  x2: [{ dx: -7, dz: 0 }, { dx: -6, dz: -3.5 }],
  x3: [{ dx: -7, dz: 0 }, { dx: -6, dz: -3.5 }, { dx: -6, dz: 3.5 }],
  mix: [{ dx: -7, dz: 0 }, { dx: -4.5, dz: -2.5, sword: true }]
};

for (let rep = 1; rep <= REPS; rep++) {
  for (const [name, mobs] of Object.entries(FIGHTS)) {
    test(`bows3 ${name} ${rep}: ${mobs.length} piglin${mobs.length === 1 ? "" : "s"} (${mobs.map((m) => (m.sword ? "a golden sword" : "a crossbow")).join(", ")}), angered, the runs' kit with an iron helmet, the reflexes on`, { skip: !CASES.includes(name), timeout: 600_000 }, async () => {
      for (const arm of armsOf(rep)) {
        await atStart(C.x + 0.5, C.z + 0.5, 90, "iron_helmet");
        applyArm(arm);
        for (const m of mobs) await summonPiglin(C.x + 0.5 + m.dx, C.z + 0.5 + m.dz, m.sword);
        await eventually(() => piglinsAt(mobs.length) >= mobs.length, "the piglins at the client", 8000);
        await anger();
        if (LATE_MS > 0) await sleep(LATE_MS);
        await measure(name, arm, rep, FIGHT_MS);
      }
    });
  }

  test(`bows3 walk ${rep}: mc.goTo across the floor and back, three legs, a crossbow piglin 6 off the line half way, angered, no gold worn`, { skip: !CASES.includes("walk"), timeout: 600_000 }, async () => {
    for (const arm of armsOf(rep)) {
      await atStart(C.x + 0.5 - 16, C.z + 0.5, -90, "iron_helmet");
      applyArm(arm);
      await summonPiglin(C.x + 0.5, C.z + 0.5 + 6);
      await eventually(() => piglinsAt(1) >= 1, "the piglin at the client", 8000);
      await anger();
      const [east, west] = [C.x + 16, C.x - 16];
      const leg = (x: number): string => `await mc.goTo({ x: ${x}, y: ${C.y}, z: ${C.z} });`;
      await measure("walk", arm, rep, FIGHT_MS, { code: `${leg(east)} ${leg(west)} ${leg(east)} return "there";` });
    }
  });

  test(`bows3 gold ${rep}: a golden helmet worn, two crossbow piglins 3 off the walk's line not angered, mc.goTo past them: left alone`, { skip: !CASES.includes("gold"), timeout: 600_000 }, async () => {
    for (const arm of armsOf(rep)) {
      await atStart(C.x + 0.5 - 16, C.z + 0.5, -90, "golden_helmet");
      applyArm(arm);
      await summonPiglin(C.x + 0.5, C.z + 0.5 + 3);
      await summonPiglin(C.x + 0.5 + 2, C.z + 0.5 - 3);
      await eventually(() => piglinsAt(2) >= 2, "the piglins at the client", 8000);
      await sleep(3000);
      const goal = new Vec3(C.x + 16, C.y, C.z);
      await measure("gold", arm, rep, 30_000, { code: `await mc.goTo({ x: ${goal.x}, y: ${goal.y}, z: ${goal.z} }); await mc.wait(8000); return "there";` });
    }
  });

  for (const brute of ["brute", "brute0"]) test(`bows3 ${brute} ${rep}: a golden helmet worn, a piglin brute 9 off coming, ${brute === "brute" ? "two crossbow piglins not angered 5 off" : "no piglin (the comparison)"}: the flight`, { skip: !CASES.includes(brute), timeout: 600_000 }, async () => {
    for (const arm of armsOf(rep)) {
      await atStart(C.x + 0.5, C.z + 0.5, 90, "golden_helmet");
      applyArm(arm);
      if (brute === "brute") {
        await summonPiglin(C.x + 0.5, C.z + 0.5 - 5);
        await summonPiglin(C.x + 0.5, C.z + 0.5 + 5);
      }
      const out = await summonArmed(nether, `summon minecraft:piglin_brute ${C.x + 0.5 - 9} ${C.y} ${C.z + 0.5} {PersistenceRequired:1b,IsImmuneToZombification:1b,Tags:["${TAG}"]}`);
      if (!/Summoned/.test(out)) throw new Error(out);
      await eventually(() => piglinsAt(2) >= (brute === "brute" ? 2 : 0) && Object.values(arena.bot.entities).some((e) => e.name === "piglin_brute"), "the brute and the piglins at the client", 8000);
      // No program: the reflexes alone for 30 s (a program's wait would end at their first reaction); brute0 runs the 30 s too
      // (its loop ends early only with no piglin left, so it is held by the brute's own count).
      await measure(brute, arm, rep, 30_000, undefined, brute === "brute0" ? () => Object.values(arena.bot.entities).some((e) => e.name === "piglin_brute") : undefined);
    }
  });

  test(`bows3 hoglin ${rep}: a golden helmet worn, a hoglin angered 6 off, two crossbow piglins not angered 6 off: the hoglin fought among them`, { skip: !CASES.includes("hoglin"), timeout: 600_000 }, async () => {
    for (const arm of armsOf(rep)) {
      await atStart(C.x + 0.5, C.z + 0.5, 90, "golden_helmet");
      applyArm(arm);
      await summonPiglin(C.x + 0.5 - 1, C.z + 0.5 - 6);
      await summonPiglin(C.x + 0.5 - 1, C.z + 0.5 + 6);
      const out = await nether(`summon minecraft:hoglin ${C.x + 0.5 - 6} ${C.y} ${C.z + 0.5} {PersistenceRequired:1b,IsImmuneToZombification:1b,Tags:["${TAG}"]}`);
      if (!/Summoned/.test(out)) throw new Error(out);
      await eventually(() => piglinsAt(2) >= 2 && Object.values(arena.bot.entities).some((e) => e.name === "hoglin"), "the hoglin and the piglins at the client", 8000);
      await nether(`execute as @e[type=minecraft:hoglin,${AREA}] run damage @s 0.5 minecraft:player_attack by ${arena.bot.username}`);
      await measure("hoglin", arm, rep, 30_000);
    }
  });
}

// The probe (BOWS3=probe, not in the default): what the client reads of a crossbow piglin's shot cycle. One piglin 7 off west,
// angered, its AI on; the reflexes off, the bot facing it with the shield held up all through (it lives); 20 s. Each change of
// the piglin's living-entity flags (metadata 8: the hand in use), its charging flag (metadata 18) and its held
// crossbow's components (charged_projectiles), and each arrow's spawn, with the time.
test("bows3 probe: a crossbow piglin's shot cycle as the client reads it (the hand in use, the charging flag, the crossbow's charged_projectiles, the bolt)", { skip: !CASES.includes("probe"), timeout: 300_000 }, async () => {
  const bot = arena.bot;
  await atStart(C.x + 0.5, C.z + 0.5, 90, "iron_helmet");
  await summonPiglin(C.x + 0.5 - 7, C.z + 0.5);
  await eventually(() => piglinsAt(1) >= 1, "the piglin at the client", 8000);
  const pig = Object.values(bot.entities).find((e) => e.name === "piglin")!;
  await bot.lookAt(pig.position.offset(0, 1.6, 0), true);
  bot.activateItem(true);
  await anger();
  const t0 = Date.now();
  const lines: string[] = [];
  let last = "";
  const read = (): string => {
    const md = (pig.metadata ?? []) as unknown[];
    const held = pig.heldItem as unknown as { name?: string; componentMap?: Map<string, { data?: unknown }> } | null;
    const charged = held?.componentMap?.get("charged_projectiles");
    // The component's data as the protocol has it (SlotComponent: { projectiles: Slot[] }).
    const items = (charged?.data as { projectiles?: unknown[] } | undefined)?.projectiles?.length ?? 0;
    return `flags8 ${String(md[8])} charging18 ${String(md[18])} held ${held?.name ?? "-"} components [${[...(held?.componentMap?.keys() ?? [])].join(",")}] charged ${charged ? items : "none"} loaded ${loadedCrossbow(pig as never)} d ${r1(pig.position.distanceTo(bot.entity.position))}`;
  };
  const onTick = (): void => {
    const now = read();
    if (now !== last) lines.push(`${((Date.now() - t0) / 1000).toFixed(2)} ${now}`);
    last = now;
  };
  const onSpawn = (e: { name?: string }): void => {
    if (e.name === "arrow") lines.push(`${((Date.now() - t0) / 1000).toFixed(2)} ARROW spawned`);
  };
  bot.on("physicsTick", onTick);
  bot.on("entitySpawn", onSpawn as never);
  try {
    while (Date.now() - t0 < 20_000) {
      await sleep(250);
      if (pig.isValid !== false) await bot.lookAt(pig.position.offset(0, 1.6, 0), true);
    }
  } finally {
    bot.removeListener("physicsTick", onTick);
    bot.removeListener("entitySpawn", onSpawn as never);
    bot.deactivateItem();
  }
  console.log(`BOWS3 PROBE ${lines.length} changes:\n${lines.join("\n")}`);
  await nether(`kill @e[type=!minecraft:player,${AREA}]`).catch(() => undefined);
});
