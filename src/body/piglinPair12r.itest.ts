// Round 12r (docs/phases/12r.md): z11l-s5's death (line 60a725e, server 5, 90.9 min, "slain by Piglin" in the Nether): full
// iron with an iron helmet (no gold worn: the piglins hostile), an iron sword, 3 shields. The measure of the piglins' group
// rule (piglinPair.ts) and the blow from aside in off_the_rim (rimCharge.ts), on a flat Nether floor built high in the
// test server's Nether (netherrack 41 by 41 at y 99, barriers round it and over it; spawning off).
// Cases (PIGLIN12R, a comma list; "pig1,pig2,pig3,pig2low,rim" by default; PIGLIN12R_REPS the reps of each, 3):
//   pig1, pig2, pig3  1, 2 or 3 piglins with golden swords 5 to 6 off, the run's kit at health 20, the reflexes on, 40 s;
//   pig2low           two piglins, one at hand (1.3 off, as the run's at the defend's start) and one 5 off, health 10, 40 s;
//   rim               the run's moment before: the bot 1 from the floor's east rim (40 down beyond it), a hoglin 7.8 off west
//                     coming (off_the_rim's trigger), a piglin 9 off north-west walking up (the run's came to the bot's side
//                     while off_the_rim faced the hoglin); health 17.5; 30 s.
//   brace             off_the_rim itself (rimCharge.ts offTheRim, called as the reflex calls it; the reflexes off): the bot 1
//                     from the rim, a hoglin held 6.4 off west (no AI: it never comes, the brace waits its 4 s), a piglin 1.6 off
//                     north (its AI on, angered: at hand at once, it strikes); health 17.5; the reaction to its end. The rim case's own
//                     trigger did not come in the built place (the hoglin struck first; section 8).
//   wsb-wood, wsb-stone, wsb-iron  z11n-s5 (12r's third death): the bot beside a nether-brick wall (a fortress's), a wither
//                     skeleton 2 off with a stone sword, three blazes 5 to 8 off; z11n-s5's kit with its wooden sword, or a stone
//                     or an iron one; health 18.9; 45 s.
// One PIGLIN12R line a rep: death, the lowest health, the blows taken (the shield up or down), the bot's strikes, the kills,
// the reactions. PIGLIN12R_TREE names the tree in the lines. Needs a running server (lockrun).
//   npx tsx tools/coordinator/lockrun.ts 8 "12r piglins" -- npx tsx --test --test-concurrency=1 src/body/piglinPair12r.itest.ts
import { after, before, test } from "node:test";
import { stopHits, watchHits } from "../eval/hits";
import { forgetCaution } from "./caution";
import { stopNavigation } from "./nav";
import { setReacting } from "./reacting";
import { offTheRim } from "./rimCharge";
import { readyShield } from "./shield";
import { openArena, type Arena } from "./testing/arena";
import { arenaHelpers, eventually, sleep } from "./testing/helpers";
import { summonArmed } from "./testing/spawnHand";

const ONLY = (process.env.PIGLIN12R ?? "pig1,pig2,pig3,pig2low,brace,wsb-wood,wsb-stone,wsb-iron").split(",").map((s) => s.trim()).filter(Boolean);
const REPS = Number(process.env.PIGLIN12R_REPS ?? 3);
const TREE = process.env.PIGLIN12R_TREE ?? "fix";

// The fix's limit for measuring (PIGLIN12R_MOST: piglinPair.ts piglinKnobs.most); the line has no such module.
if (process.env.PIGLIN12R_MOST) {
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    (require("./piglinPair") as { piglinKnobs: { most: number } }).piglinKnobs.most = Number(process.env.PIGLIN12R_MOST);
  } catch {
    // the line
  }
}

let arena: Arena;
const h = arenaHelpers(() => arena);
let deaths = 0;
const nether = (c: string): Promise<string> => arena.cmd(`execute in minecraft:the_nether run ${c}`);
/** The floor's middle (the feet), its top at y 99. */
const C = { x: 4200, y: 100, z: 4200 };
const R = 20;
const AREA = `x=${C.x - R - 8},y=${C.y - 45},z=${C.z - R - 8},dx=${2 * R + 16},dy=60,dz=${2 * R + 16}`;
let built = false;

before(async () => {
  arena = await openArena("PiglinPairBot");
  arena.bot.on("death", () => {
    deaths += 1;
  });
  await arena.cmd("gamerule spawn_mobs false");
});

after(async () => {
  arena?.body.reflexes.stop();
  stopHits(arena.bot);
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

/** The floor: netherrack at y 99 from x -R to R; east of it a strip 5 wide open 40 down (the rim's drop); barriers round all and over it. */
async function build(): Promise<void> {
  if (built) return;
  await nether(`forceload add ${C.x - R - 6} ${C.z - R - 6} ${C.x + R + 6} ${C.z + R + 6}`);
  await nether(`tp {bot} ${C.x + 0.5} ${C.y + 4} ${C.z + 0.5}`);
  await eventually(() => arena.bot.game?.dimension?.includes("nether") === true, "in the Nether", 30000);
  await sleep(2000);
  const [x0, x1, z0, z1] = [C.x - R, C.x + R, C.z - R, C.z + R];
  // The shell: barriers from 60 to 108 round the floor and the strip, the inside air.
  for (let y = C.y - 41; y <= C.y + 8; y += 8) await fill(x0 - 1, y, z0 - 1, x1 + 6, Math.min(C.y + 8, y + 7), z1 + 1, "barrier");
  for (let y = C.y - 40; y <= C.y + 7; y += 8) await fill(x0, y, z0, x1 + 5, Math.min(C.y + 7, y + 7), z1, "air");
  // The floor, and under it netherrack to the strip's bottom (the strip stays open).
  await fill(x0, C.y - 1, z0, x1, C.y - 1, z1, "netherrack");
  await fill(x0, C.y - 41, z0, x1 + 5, C.y - 41, z1, "netherrack");
  built = true;
}

async function quiet(): Promise<void> {
  const bot = arena.bot;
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

/** z11l-s5's kit (its state at -8 s): full iron with an iron helmet, a shield in the off hand and two more, an iron sword, its food and blocks. */
/**
 * 12r's third death (z11n-s5, the wsb cases): a golden helmet, iron chestplate, leggings and boots, a fresh shield and a spare,
 * the run's wooden sword (its iron one worn out, the stone spare thrown out for room) or `sword`; 11 cooked beef, 86 netherrack.
 */
interface Kit {
  head: string;
  sword: string;
  items: Array<[string, number]>;
}
const KIT_Z11L: Kit = { head: "iron_helmet", sword: "iron_sword", items: [["shield", 2], ["cooked_porkchop", 13], ["cooked_mutton", 4], ["cobblestone", 64], ["netherrack", 33], ["cobbled_deepslate", 48], ["water_bucket", 1], ["stone_pickaxe", 2], ["bow", 1], ["arrow", 4]] };
const kitZ11n = (sword: string): Kit => ({ head: "golden_helmet", sword, items: [["shield", 1], ["cooked_beef", 11], ["netherrack", 64], ["netherrack", 22], ["ender_pearl", 12], ["water_bucket", 1], ["wooden_pickaxe", 1], ["oak_door", 3]] });

async function atStart(x: number, z: number, yaw: number, health: number, kit: Kit = KIT_Z11L): Promise<void> {
  const bot = arena.bot;
  await build();
  await nether(`kill @e[type=!minecraft:player,${AREA}]`);
  await nether(`tp {bot} ${x} ${C.y} ${z} ${yaw} 0`);
  await eventually(() => bot.entity.onGround && Math.abs(bot.entity.position.x - x) < 0.1 && Math.abs(bot.entity.position.z - z) < 0.1, "at the start", 10000);
  await arena.cmd("clear {bot}");
  for (const [slot, item, left] of [["head", kit.head, 0.87], ["chest", "iron_chestplate", 0.91], ["legs", "iron_leggings", 0.91], ["feet", "iron_boots", 0.89]] as const) await arena.cmd(`item replace entity {bot} armor.${slot} with ${worn(item, left)}`);
  await arena.cmd(`item replace entity {bot} weapon.offhand with ${worn("shield", 0.86)}`);
  await arena.cmd(`give {bot} ${worn(kit.sword, 0.8)}`);
  for (const [item, n] of kit.items) await h.give(item, n);
  await readyShield(bot).catch(() => false);
  const sword = bot.inventory.items().find((i) => i.name === kit.sword);
  if (sword) await bot.equip(sword, "hand").catch(() => undefined);
  await arena.cmd("effect clear {bot}");
  await arena.cmd("effect give {bot} minecraft:instant_health 1 10 true");
  // Food 17 (the bar under 18: no regeneration in the measure), then the health.
  await arena.cmd("effect give {bot} minecraft:hunger 4 255 true");
  await eventually(() => bot.food <= 17, "food down", 15000).catch(() => undefined);
  await arena.cmd("effect clear {bot} minecraft:hunger");
  await arena.cmd("effect give {bot} minecraft:instant_health 1 10 true");
  await eventually(() => bot.health >= 19.9, "full health", 8000).catch(() => undefined);
  await sleep(1200);
  for (let attempt = 0; attempt < 3 && bot.health > health + 0.5; attempt++) {
    await arena.cmd(`damage {bot} ${Math.max(0.5, bot.health - health)} minecraft:magic`);
    await eventually(() => bot.health <= health + 0.5, `health ${health}`, 3000).catch(() => undefined);
    if (bot.health > health + 0.5) await sleep(600);
  }
  if (bot.health > health + 0.5) throw new Error(`the health ${bot.health} not brought to ${health}`);
  forgetCaution(bot);
  await sleep(300);
}

async function summon(type: string, x: number, z: number, data = ""): Promise<void> {
  const out = await summonArmed(nether, `summon minecraft:${type} ${x} ${C.y} ${z} {PersistenceRequired:1b,CanPickUpLoot:0b,IsImmuneToZombification:1b${data}}`);
  if (!/Summoned/.test(out)) throw new Error(out);
}
/** Every piglin about made angry at the bot (a blow of 0.5 by it: the run's were hostile with no gold worn; summoned ones take their time to notice). */
async function anger(): Promise<void> {
  await nether(`execute as @e[type=minecraft:piglin,${AREA}] run damage @s 0.5 minecraft:player_attack by ${arena.bot.username}`);
}
const SWORD = `,equipment:{mainhand:{id:"minecraft:golden_sword",count:1}}`;

interface Rep {
  died: boolean;
  lowestHealth: number;
  hurts: { up: number; down: number; none: number; damage: number };
  strikes: number;
  kills: string[];
  reactions: string[];
}

async function measure(name: string, n: number, ms: number, tags: string[], run?: () => Promise<unknown>): Promise<Rep> {
  const bot = arena.bot;
  const reactions: string[] = [];
  const onStart = (d: { name: string; why?: string }): void => void reactions.push(`${d.name}: ${String(d.why ?? "").slice(0, 70)}`);
  const ends: string[] = [];
  const onEnd = (d: { name: string; outcome?: string }): void => void ends.push(`${d.name} -> ${String(d.outcome ?? "").slice(0, 120)}`);
  bot.on("reaction_start" as never, onStart as never);
  bot.on("reaction_end" as never, onEnd as never);
  const hurts = { up: 0, down: 0, none: 0, damage: 0 };
  watchHits(bot, (type, data) => {
    if (type !== "hurt" || !data) return;
    const d = data as { damage: string; shield: string; health: [number, number] };
    if (d.damage !== "mob_attack") return;
    hurts[d.shield === "up" ? "up" : d.shield === "down" ? "down" : "none"] += 1;
    hurts.damage += Math.max(0, d.health[0] - d.health[1]);
  });
  let strikes = 0;
  const attack = bot.attack.bind(bot);
  bot.attack = ((target: never, ...rest: never[]) => {
    strikes += 1;
    return (attack as (...a: unknown[]) => unknown)(target, ...rest);
  }) as typeof bot.attack;
  const kills: string[] = [];
  const ids = new Map<number, string>();
  const onGone = (e: { id: number }): void => {
    const was = ids.get(e.id);
    if (was) kills.push(was);
  };
  bot.on("entityDead" as never, onGone as never);
  const startHealth = bot.health;
  let lowestHealth = bot.health;
  let lowestY = bot.entity.position.y;
  const onTick = (): void => {
    if (!bot.entity?.position) return;
    lowestHealth = Math.min(lowestHealth, bot.health);
    lowestY = Math.min(lowestY, bot.entity.position.y);
    for (const e of Object.values(bot.entities)) if (e !== bot.entity && tags.includes(e.name ?? "")) ids.set(e.id, e.name ?? "");
  };
  bot.on("physicsTick", onTick);
  const deaths0 = deaths;
  try {
    if (run) {
      ends.push(String(await Promise.race([run().then((r) => `run -> ${String(r).slice(0, 300)}`, (e: unknown) => `run threw ${String(e).slice(0, 200)}`), sleep(ms).then(() => "run: time up")])));
    } else arena.body.reflexes.start();
    const t0 = Date.now();
    while (!run && Date.now() - t0 < ms && deaths === deaths0) {
      await sleep(250);
      const alive = Object.values(bot.entities).filter((e) => e !== bot.entity && tags.includes(e.name ?? "") && e.isValid !== false && e.position && e.position.distanceTo(bot.entity.position) < 48);
      if (alive.length === 0) break;
    }
    await sleep(500);
  } finally {
    bot.removeListener("physicsTick", onTick);
    bot.attack = attack;
    stopHits(bot);
    for (const [e, f] of [["reaction_start", onStart], ["reaction_end", onEnd], ["entityDead", onGone]] as const) bot.removeListener(e as never, f as never);
    await quiet();
  }
  const died = deaths > deaths0;
  const r: Rep = { died, lowestHealth: died ? 0 : lowestHealth, hurts, strikes, kills, reactions };
  console.log(`PIGLIN12R ${TREE} ${name} ${n}: ${died ? "DIED" : "alive"}; health start ${startHealth.toFixed(1)} lowest ${r.lowestHealth.toFixed(1)} end ${(died ? 0 : bot.health).toFixed(1)}; lowest y ${lowestY.toFixed(1)}; blows ${hurts.up + hurts.down + hurts.none} (shield up ${hurts.up}, down ${hurts.down}, none ${hurts.none}; ${hurts.damage.toFixed(1)} lost); strikes ${strikes}; killed ${kills.join(",") || "none"}; reactions ${reactions.length}: ${reactions.join(" | ")} || ends: ${ends.join(" | ")}`);
  if (died) await eventually(() => bot.health > 0, "respawned", 20000).catch(() => undefined);
  await nether(`kill @e[type=!minecraft:player,${AREA}]`).catch(() => undefined);
  return r;
}

/** The fortress wall for the wsb cases: nether bricks 13 long, 3 high, along z = C.z - 3. */
async function fortressWall(): Promise<void> {
  await fill(C.x - 6, C.y, C.z - 3, C.x + 6, C.y + 2, C.z - 3, "nether_bricks");
}

/**
 * The strip east of the floor open 40 down (the brace's rim) or filled to the floor's level (the wsb cases: z11n-s5's corridor had
 * no drop; the first wsb reps' flights ran east 20 and were knocked off its rim, "doomed to fall").
 */
async function strip(open: boolean): Promise<void> {
  await fill(C.x + R + 1, C.y - 40, C.z - R, C.x + R + 5, C.y - 1, C.z + R, open ? "air" : "netherrack");
}

for (let n = 1; n <= REPS; n++) {
  for (const sword of ["wooden_sword", "stone_sword", "iron_sword"]) {
    const name = `wsb-${sword.replace("_sword", "").replace("wooden", "wood")}`;
    test(`piglins ${name} ${n}: z11n-s5's moment, a wither skeleton 2 off and three blazes by a fortress wall, the kit with a ${sword}, health 18.9`, { skip: !ONLY.includes(name), timeout: 300_000 }, async () => {
      await build();
      await strip(false);
      await fortressWall();
      await atStart(C.x + 0.5, C.z - 1.5, 90, 18.9, kitZ11n(sword));
      await summon("wither_skeleton", C.x + 2.5, C.z - 1.5, `,equipment:{mainhand:{id:"minecraft:stone_sword",count:1}}`);
      for (const [dx, dz] of [[-4.5, 3.5], [5.5, 4.5], [0.5, 7.5]]) await nether(`summon minecraft:blaze ${C.x + dx} ${C.y + 2} ${C.z + dz} {PersistenceRequired:1b}`);
      await eventually(() => Object.values(arena.bot.entities).some((e) => e.name === "wither_skeleton") && Object.values(arena.bot.entities).filter((e) => e.name === "blaze").length >= 3, "the wither skeleton and the blazes at the client", 8000);
      await measure(name, n, 45000, ["wither_skeleton", "blaze"]);
    });
  }

  for (const k of [1, 2, 3]) {
    test(`piglins pig${k} ${n}: ${k} piglin${k === 1 ? "" : "s"} with golden swords 5 to 6 off, full iron, an iron sword and a shield, health 20`, { skip: !ONLY.includes(`pig${k}`), timeout: 300_000 }, async () => {
      await atStart(C.x + 0.5, C.z + 0.5, 90, 20);
      const spots: Array<[number, number]> = [[-5, 0], [-5, 2], [-4.5, -3]];
      for (const [dx, dz] of spots.slice(0, k)) await summon("piglin", C.x + 0.5 + dx, C.z + 0.5 + dz, SWORD);
      await eventually(() => Object.values(arena.bot.entities).filter((e) => e.name === "piglin").length >= k, "the piglins at the client", 8000);
      await anger();
      await measure(`pig${k}`, n, 40000, ["piglin"]);
    });
  }

  test(`piglins pig2low ${n}: two piglins, one at hand (1.3 off) and one 5 off, full iron, health 10 (the run's at the defend's start)`, { skip: !ONLY.includes("pig2low"), timeout: 300_000 }, async () => {
    await atStart(C.x + 0.5, C.z + 0.5, 90, 10);
    await summon("piglin", C.x + 0.5 - 1.3, C.z + 0.5, SWORD);
    await summon("piglin", C.x + 0.5 - 5, C.z + 0.5 + 1.5, SWORD);
    await eventually(() => Object.values(arena.bot.entities).filter((e) => e.name === "piglin").length >= 2, "the piglins at the client", 8000);
    await anger();
    await measure("pig2low", n, 40000, ["piglin"]);
  });

  test(`piglins rim ${n}: 1 from the floor's east rim (40 down), a hoglin 7.8 off west coming, a piglin 9 off north-west walking up, health 17.5`, { skip: !ONLY.includes("rim"), timeout: 300_000 }, async () => {
    await atStart(C.x + R - 0.5, C.z + 0.5, 90, 17.5);
    // The reflexes on before the hoglin comes (11d reads its closing in over 1.2 s).
    arena.body.reflexes.start();
    await sleep(500);
    await summon("hoglin", C.x + R - 0.5 - 7.8, C.z + 0.5);
    await summon("piglin", C.x + R - 0.5 - 6, C.z + 0.5 - 6.5, SWORD);
    await eventually(() => Object.values(arena.bot.entities).some((e) => e.name === "hoglin") && Object.values(arena.bot.entities).some((e) => e.name === "piglin"), "the hoglin and the piglin at the client", 8000);
    await measure("rim", n, 30000, ["piglin", "hoglin"]);
  });

  test(`piglins brace ${n}: off_the_rim braced for a hoglin held 6.4 off, a piglin at hand beside it striking: answered or not`, { skip: !ONLY.includes("brace"), timeout: 300_000 }, async () => {
    const bot = arena.bot;
    await build();
    await strip(true);
    await atStart(C.x + R - 0.5, C.z + 0.5, 90, 17.5);
    await summon("hoglin", C.x + R - 0.5 - 6.4, C.z + 0.5, ",NoAI:1b");
    await summon("piglin", C.x + R - 0.5 - 0.3, C.z + 0.5 - 1.6, SWORD);
    await eventually(() => Object.values(bot.entities).some((e) => e.name === "hoglin") && Object.values(bot.entities).some((e) => e.name === "piglin"), "the hoglin and the piglin at the client", 8000);
    const hoglin = Object.values(bot.entities).find((e) => e.name === "hoglin")!;
    await anger();
    await measure("brace", n, 30000, ["piglin"], async () => {
      setReacting(bot, "off_the_rim");
      try {
        return await offTheRim(arena.body.context(new AbortController().signal), { id: hoglin.id, ids: [hoglin.id], why: "hoglin 6.4 blocks away coming at the bot (the drill)" }, [], () => undefined);
      } finally {
        setReacting(bot, null);
      }
    });
  });
}
