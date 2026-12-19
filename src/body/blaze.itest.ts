// The fight at the blaze spawner (phase 5j): the shield raised against a charging blaze, a stand
// with cover. Needs a running server (npm run server:up).
import assert from "node:assert/strict";
import { after, before, beforeEach, describe, test } from "node:test";
import { Vec3 } from "vec3";
import { shippedPacks } from "../brain/packs/library";
import { attack } from "./combat";
import { goTo } from "./nav";
import { neutralSwingKnobs } from "./neutralSwing";
import { fightWithShield, readyShield } from "./shield";
import { openArena, type Arena } from "./testing/arena";
import { arenaHelpers, eventually } from "./testing/helpers";
import { summonArmed } from "./testing/spawnHand";

let arena: Arena;
const h = arenaHelpers(() => arena);
const reflexes = (cursor: number): Array<{ name: string; detail: string }> =>
  arena.body.events.since(cursor).flatMap((e) => (e.type === "reflex" ? [{ name: e.name, detail: e.detail }] : []));

before(async () => {
  arena = await openArena("BlazeTestBot");
});

after(async () => {
  arena?.body.reflexes.stop();
  await arena?.reset().catch(() => undefined);
  await arena?.close();
});

beforeEach(async () => {
  arena.body.reflexes.stop();
  await arena.body.reflexes.settled();
  await arena.reset();
});

/** Health lost, and the number of hits, while `run` runs. */
async function damageDuring(run: () => Promise<void>): Promise<{ hits: number; lost: number }> {
  let last = arena.bot.health;
  let hits = 0;
  let lost = 0;
  const onHealth = (): void => {
    if (arena.bot.health < last - 0.01) {
      hits += 1;
      lost += last - arena.bot.health;
    }
    last = arena.bot.health;
  };
  arena.bot.on("health", onHealth);
  try {
    await run();
  } finally {
    arena.bot.removeListener("health", onHealth);
  }
  return { hits, lost: Math.round(lost * 10) / 10 };
}

describe("a shield against blaze fireballs (5j)", () => {
  test("a blaze charging 9 blocks off, a shield carried: the guard reflex puts it in the off hand and raises it; hardly a hit in 25 s", async () => {
    // The reflexes on before the blaze comes, as in a game: the shield goes to the off hand when a
    // shooter is within 32, long before its first burst. (Summoned at 9 blocks with the reflexes off,
    // its first burst came while the shield was still being put on: 1 hit and its burning, 7.5 lost.)
    const cursor = arena.body.events.cursor();
    arena.body.reflexes.start();
    await h.give("shield");
    const spot = arena.at(0, 1, 9);
    await h.run(`summon minecraft:blaze ${spot.x + 0.5} ${spot.y} ${spot.z + 0.5} {PersistenceRequired:1b}`);
    await eventually(() => Object.values(arena.bot.entities).some((e) => e.name === "blaze"), "the blaze");
    const timer = setInterval(() => {
      if (arena.bot.health < 9) void arena.cmd("effect give {bot} minecraft:instant_health 1 3 true");
    }, 200);
    let result = { hits: 0, lost: 0 };
    try {
      result = await damageDuring(() => new Promise((r) => setTimeout(r, 25000)));
    } finally {
      clearInterval(timer);
      arena.body.reflexes.stop();
      await arena.body.reflexes.settled();
    }
    const guards = reflexes(cursor).filter((e) => e.name === "guard");
    assert.ok(guards.length >= 1, JSON.stringify(reflexes(cursor)));
    assert.equal(arena.bot.inventory.slots[45]?.name, "shield", "in the off hand");
    // Without a shield the same blaze hit 4 of 9 times in 25 s (6.5 damage).
    console.log("GUARD", JSON.stringify(result), JSON.stringify(guards));
    assert.ok(result.hits <= 1, `${result.hits} hits, ${result.lost} lost: ${JSON.stringify(reflexes(cursor))}`);
  });
});

describe("a stand at the spawner (5j)", () => {
  const helper = shippedPacks().get("nether")!.helpers.find((x) => x.name === "blazeStand")!;

  test("two blazes by a spawner: the stand is walled in except towards the spawner, and fought from (45 s)", async () => {
    await h.wearIron();
    await h.give("iron_sword");
    await h.give("bow");
    await h.give("arrow", 64);
    await h.give("cobblestone", 64);
    await h.give("shield");
    const spawner = arena.at(0, 1, 7);
    await h.setBlock(arena.at(0, 0, 7), "stone");
    await h.setBlock(spawner, "spawner");
    await eventually(() => h.nameAt(spawner) === "spawner", "the spawner at the client");
    for (const dx of [-2, 2]) {
      const p = arena.at(dx, 2, 7);
      await h.run(`summon minecraft:blaze ${p.x + 0.5} ${p.y} ${p.z + 0.5} {PersistenceRequired:1b}`);
    }
    const cursor = arena.body.events.cursor();
    arena.body.reflexes.start();
    const timer = setInterval(() => {
      if (arena.bot.health < 6) void arena.cmd("effect give {bot} minecraft:instant_health 1 3 true");
    }, 200);
    let value: Record<string, unknown> = {};
    let hurt = { hits: 0, lost: 0 };
    const interruptions: string[] = [];
    try {
      hurt = await damageDuring(async () => {
        // As the model does after an interruption (a reflex on the way to the stand): call it again.
        for (let call = 0; call < 4; call++) {
          const result = await arena.body.runProgram(`return await helpers.blazeStand({ spawner: ${JSON.stringify(spawner)}, minutes: 0.75 });`, { timeoutMs: 150000, helpers: [helper] });
          interruptions.push(result.status === "ok" ? "ok" : String((result.error as { message?: string })?.message).slice(0, 120));
          if (result.status === "ok") {
            value = result.value as Record<string, unknown>;
            break;
          }
          await arena.body.reflexes.settled();
        }
      });
    } finally {
      clearInterval(timer);
      arena.body.reflexes.stop();
      await arena.body.reflexes.settled();
    }
    console.log("STAND", JSON.stringify(value), JSON.stringify(hurt), JSON.stringify(interruptions), JSON.stringify(reflexes(cursor).map((e) => e.name)));
    assert.ok(interruptions.length <= 3, JSON.stringify(interruptions));
    assert.equal(value.ready, true, JSON.stringify(value));
    const stand = value.stand as { x: number; y: number; z: number };
    // Walled at head height on 5 of the 8 sides (all but the three facing the spawner), whichever
    // call built the walls: a call after an interruption takes the stand already walled (built 0).
    const walls = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]].filter(([dx, dz]) => !["air", "cave_air"].includes(h.nameAt(new Vec3(stand.x + dx, stand.y + 1, stand.z + dz)) ?? "air")).length;
    assert.ok(walls >= 5, `${walls} walls at head height: ${JSON.stringify(value)}`);
    const d = Math.hypot(stand.x - spawner.x, stand.z - spawner.z);
    assert.ok(d >= 5 && d <= 9.5, `the stand ${d.toFixed(1)} from the spawner`);
    // Kills are not asserted: in this arena the two blazes hover by the spawner under the roof, and
    // 45 s gave 0 or 1 (and 0 to the open fight below).
  });
});

describe("the same two blazes fought in the open, for comparison (5j, a measurement)", () => {
  test("a program that attacks blaze after blaze for 45 s, no shield, no stand", async () => {
    await h.wearIron();
    await h.give("iron_sword");
    await h.give("bow");
    await h.give("arrow", 64);
    await h.give("cobblestone", 64);
    const spawner = arena.at(0, 1, 7);
    for (const dx of [-2, 2]) {
      const p = arena.at(dx, 2, 7);
      await h.run(`summon minecraft:blaze ${p.x + 0.5} ${p.y} ${p.z + 0.5} {PersistenceRequired:1b}`);
    }
    const cursor = arena.body.events.cursor();
    arena.body.reflexes.start();
    const timer = setInterval(() => {
      if (arena.bot.health < 6) void arena.cmd("effect give {bot} minecraft:instant_health 1 3 true");
    }, 200);
    let killed = 0;
    let hurt = { hits: 0, lost: 0 };
    try {
      hurt = await damageDuring(async () => {
        const until = Date.now() + 45000;
        while (Date.now() < until) {
          const result = await arena.body.runProgram("const b = mc.nearbyEntities({ name: 'blaze', maxDistance: 24 })[0]; if (!b) { await mc.wait(1000); return 0; } const r = await mc.attack(b.id, { timeoutMs: 15000 }); return r.killed ? 1 : 0;", { timeoutMs: 20000 });
          if (result.status === "ok") killed += Number(result.value);
          else await arena.body.reflexes.settled();
        }
      });
    } finally {
      clearInterval(timer);
      arena.body.reflexes.stop();
      await arena.body.reflexes.settled();
    }
    console.log("OPEN", JSON.stringify({ killed, ...hurt }), JSON.stringify(reflexes(cursor).map((e) => e.name)), spawner);
  });
});

describe("a blaze in sword reach (5j)", () => {
  async function setUp(shield: boolean): Promise<number> {
    await h.wearIron();
    await h.give("iron_sword");
    if (shield) await h.give("shield");
    const p = arena.at(0, 1, 2);
    await h.run(`summon minecraft:blaze ${p.x + 0.5} ${p.y} ${p.z + 0.5} {PersistenceRequired:1b}`);
    await eventually(() => Object.values(arena.bot.entities).some((e) => e.name === "blaze"), "the blaze");
    return Object.values(arena.bot.entities).find((e) => e.name === "blaze")!.id;
  }
  const ctx = () => arena.body.context(new AbortController().signal);

  test("fought with the shield up through its bursts: it dies, the bot lives", async () => {
    const id = await setUp(true);
    let outcome = { killed: false, text: "" };
    const hurt = await damageDuring(async () => {
      outcome = await fightWithShield(ctx(), id, "iron_sword", 20000);
    });
    console.log("SHIELDFIGHT", JSON.stringify(outcome), JSON.stringify(hurt), arena.bot.health);
    assert.ok(arena.bot.health > 0);
  });

  test("the same blaze fought with mc.attack's fight, no shield, for comparison", async () => {
    const id = await setUp(false);
    let killed = "";
    const hurt = await damageDuring(async () => {
      const r = await attack(ctx(), id, { timeoutMs: 20000, heal: false }).catch((e: unknown) => ({ killed: String(e) }));
      killed = String(r.killed);
    });
    console.log("PLAINFIGHT", killed, JSON.stringify(hurt), arena.bot.health);
  });
});

describe("the shield by mob kind, the user's rule (5j)", () => {
  const ctx = () => arena.body.context(new AbortController().signal);

  test("projectile: a skeleton shooting from a pen 8 blocks off, a shield carried, the reflexes on: the guard raises it at its draws, hardly a hit in 20 s", async () => {
    // The bot armed (unarmed, the flight comes first). The skeleton with a bow in `equipment` (since
    // 1.21.5 /summon with NBT gives none, and HandItems is gone: before, it came to punch) and penned
    // in by fences 8 blocks off (1.5 high: it shoots over them, cannot jump them).
    await h.give("iron_sword");
    await h.give("shield");
    await h.run("time set midnight");
    const spot = arena.at(0, 0, 8);
    await h.run(`fill ${spot.x - 1} ${spot.y} ${spot.z - 1} ${spot.x + 1} ${spot.y} ${spot.z + 1} minecraft:oak_fence`);
    await h.run(`setblock ${spot.x} ${spot.y} ${spot.z} minecraft:air`);
    await summonArmed(h.run, `summon minecraft:skeleton ${spot.x + 0.5} ${spot.y} ${spot.z + 0.5} {PersistenceRequired:1b,equipment:{mainhand:{id:"minecraft:bow",count:1}}}`);
    await eventually(() => Object.values(arena.bot.entities).some((e) => e.name === "skeleton"), "the skeleton");
    const cursor = arena.body.events.cursor();
    // What the bot sees: the skeleton's draws (the hand-active bit), the arrows, the shield up.
    const seen = { draws: 0, arrows: new Set<number>(), raised: 0 };
    let drawing = false;
    let up = false;
    const watch = (): void => {
      const skeleton = Object.values(arena.bot.entities).find((e) => e.name === "skeleton");
      const flags = (skeleton?.metadata as unknown[] | undefined)?.[8];
      const now = typeof flags === "number" && (flags & 1) === 1;
      if (now && !drawing) seen.draws += 1;
      drawing = now;
      for (const e of Object.values(arena.bot.entities)) if (e.name === "arrow") seen.arrows.add(e.id);
      if (arena.bot.usingHeldItem && !up) seen.raised += 1;
      up = !!arena.bot.usingHeldItem;
    };
    arena.bot.on("physicsTick", watch);
    arena.body.reflexes.start();
    const timer = setInterval(() => {
      if (arena.bot.health < 9) void arena.cmd("effect give {bot} minecraft:instant_health 1 3 true");
    }, 200);
    let hurt = { hits: 0, lost: 0 };
    try {
      hurt = await damageDuring(() => new Promise((r) => setTimeout(r, 20000)));
    } finally {
      clearInterval(timer);
      arena.bot.removeListener("physicsTick", watch);
      arena.body.reflexes.stop();
      await arena.body.reflexes.settled();
    }
    // old3 (docs/phases/old3.md): since 8v (the owner's word of 2026-11-23 on skeletons: the shield up until an arrow strikes
    // it, then at one with the sword until it is dead) a skeleton is met by `fight_shooters` in place of 5j's guard, the
    // sword and the shield carried; its block is the guard's shield at the draws. Either counts as the shield raised at them.
    const guards = reflexes(cursor).filter((e) => e.name === "guard" || (e.name === "fight_shooters" && /the shield up until an arrow strikes it/.test(e.detail)));
    console.log("SKELETON", JSON.stringify(hurt), `draws ${seen.draws}, arrows ${seen.arrows.size}, shield raised ${seen.raised}`, JSON.stringify(reflexes(cursor).map((e) => `${e.name}: ${e.detail.slice(0, 100)}`)));
    assert.ok(guards.length >= 1, JSON.stringify(reflexes(cursor)));
    assert.ok(seen.raised >= 1, `the shield never raised: ${JSON.stringify(reflexes(cursor))}`);
    assert.ok(hurt.hits <= 2, JSON.stringify(hurt));
  });

  test("melee: a wither skeleton at hand, the shield between its swings: dead, little lost", async () => {
    await h.wearIron();
    await h.give("iron_sword");
    await h.give("shield");
    await h.run("time set midnight");
    const spot = arena.at(2, 0, 0);
    await summonArmed(h.run, `summon minecraft:wither_skeleton ${spot.x + 0.5} ${spot.y} ${spot.z + 0.5} {PersistenceRequired:1b,equipment:{mainhand:{id:"minecraft:stone_sword",count:1}}}`);
    await eventually(() => Object.values(arena.bot.entities).some((e) => e.name === "wither_skeleton"), "the wither skeleton");
    const id = Object.values(arena.bot.entities).find((e) => e.name === "wither_skeleton")!.id;
    let outcome = { killed: false, text: "" };
    const hurt = await damageDuring(async () => {
      outcome = await fightWithShield(ctx(), id, "iron_sword", 20000);
    });
    console.log("WITHER", JSON.stringify(outcome), JSON.stringify(hurt));
    assert.equal(outcome.killed, true, outcome.text);
    assert.ok(hurt.lost <= 6, JSON.stringify(hurt));
  });

  test("plain: a zombie at hand with a shield carried: mc.attack's own fight, a few hits", async () => {
    await h.give("iron_sword");
    await h.give("shield");
    await h.run("time set midnight");
    const spot = arena.at(2, 0, 0);
    await h.run(`summon minecraft:zombie ${spot.x + 0.5} ${spot.y} ${spot.z + 0.5} {PersistenceRequired:1b}`);
    // The one summoned at hand (5n: at midnight one of the night's own, 31 blocks off on the ground under
    // the arena, was found first, and the fight ended "out of reach").
    const atHand = (): { id: number } | undefined => Object.values(arena.bot.entities).find((e) => e.name === "zombie" && e.position.distanceTo(arena.bot.entity.position) < 4);
    await eventually(() => atHand() !== undefined, "the zombie");
    const id = atHand()!.id;
    const result = await attack(ctx(), id, { timeoutMs: 15000, heal: false });
    assert.equal(result.killed, "zombie");
    assert.equal(arena.bot.usingHeldItem, false, "no shield up");
  });
});

describe("piglins and the golden helmet, brutes (5j, the user's rules)", () => {
  // Armed as they spawn in the Nether (a /summon with NBT gives them nothing): a golden sword, a brute a golden axe.
  const piglin = (x: number, z: number, kind = "piglin"): Promise<string> => {
    const p = arena.at(x, 0, z);
    const weapon = kind === "piglin_brute" ? "golden_axe" : "golden_sword";
    return summonArmed(h.run, `summon minecraft:${kind} ${p.x + 0.5} ${p.y} ${p.z + 0.5} {PersistenceRequired:1b,IsImmuneToZombification:1b,equipment:{mainhand:{id:"minecraft:${weapon}",count:1}}}`);
  };

  test("no gold worn, nothing in hand: piglins are hostile, the bot runs, fights none", async () => {
    await piglin(5, 0);
    await piglin(5, 2);
    await eventually(() => Object.values(arena.bot.entities).filter((e) => e.name === "piglin").length === 2, "the piglins");
    const cursor = arena.body.events.cursor();
    arena.body.reflexes.start();
    await eventually(() => reflexes(cursor).some((e) => e.name === "flee"), "a flight", 15000);
    arena.body.reflexes.stop();
    await arena.body.reflexes.settled();
    assert.ok(!reflexes(cursor).some((e) => e.name === "defend" || e.name === "fight_close"), JSON.stringify(reflexes(cursor)));
  });

  test("a golden helmet worn: the piglins stay neutral, a walk passes them untouched", async () => {
    await arena.cmd("item replace entity {bot} armor.head with minecraft:golden_helmet");
    await piglin(2, 1);
    await piglin(2, -1);
    await eventually(() => Object.values(arena.bot.entities).filter((e) => e.name === "piglin").length === 2, "the piglins");
    const cursor = arena.body.events.cursor();
    arena.body.reflexes.start();
    const hurt = await damageDuring(async () => {
      await goTo(arena.body.context(new AbortController().signal), arena.at(8, 0, 0), { range: 1, timeoutMs: 20000 });
      await new Promise((r) => setTimeout(r, 3000));
    });
    arena.body.reflexes.stop();
    await arena.body.reflexes.settled();
    assert.equal(hurt.hits, 0, JSON.stringify(hurt));
    assert.ok(!reflexes(cursor).some((e) => e.name === "flee" || e.name === "defend"), JSON.stringify(reflexes(cursor)));
  });

  test("a piglin brute (an axe: a shield is no help) comes near: the bot runs even armed with a shield", async () => {
    await h.wearIron();
    await arena.cmd("item replace entity {bot} armor.head with minecraft:golden_helmet");
    await h.give("iron_sword");
    await h.give("shield");
    await piglin(5, 0, "piglin_brute");
    await eventually(() => Object.values(arena.bot.entities).some((e) => e.name === "piglin_brute"), "the brute");
    const cursor = arena.body.events.cursor();
    arena.body.reflexes.start();
    await eventually(() => reflexes(cursor).some((e) => e.name === "flee" || e.name === "defend"), "a reaction", 15000);
    arena.body.reflexes.stop();
    await arena.body.reflexes.settled();
    assert.equal(reflexes(cursor).find((e) => e.name === "flee" || e.name === "defend")?.name, "flee", JSON.stringify(reflexes(cursor)));
  });
});

describe("a magma pit with no way off (5j)", () => {
  test("a one-wide shaft with a magma floor, no blocks, no pickaxe: the reflex sneaks on it, hardly a hit in 20 s", async () => {
    // n3 in the control's world: respawned bare, a goTo dropped the bot into a magma pit, three deaths
    // there in 50 s ("discovered the floor was lava"); a sneaking player takes no harm from magma.
    await h.fill(arena.at(-6, -2, -6), arena.at(6, 1, 6), "stone");
    await h.fill(arena.at(0, 0, 0), arena.at(0, 3, 0), "air");
    await h.setBlock(arena.at(0, -1, 0), "magma_block");
    await h.run(`tp {bot} ${arena.origin.x + 0.5} ${arena.origin.y} ${arena.origin.z + 0.5}`);
    const cursor = arena.body.events.cursor();
    arena.body.reflexes.start();
    let hurt = { hits: 0, lost: 0 };
    try {
      hurt = await damageDuring(() => new Promise((r) => setTimeout(r, 20000)));
    } finally {
      arena.body.reflexes.stop();
      await arena.body.reflexes.settled();
    }
    const magma = reflexes(cursor).filter((e) => e.name === "off_magma");
    console.log("MAGMA", JSON.stringify(hurt), JSON.stringify(magma.map((e) => e.detail.slice(0, 160))), `sneak ${arena.bot.getControlState("sneak")}`);
    assert.match(magma[0]?.detail ?? "", /sneaking on it/, JSON.stringify(magma));
    assert.ok(hurt.hits <= 4, JSON.stringify(hurt));
  });
});

describe("the sword's sweep at the spawner (5j)", () => {
  // n3 at the bisect fortress twice: the defend reflex's hits on a blaze, then "attacked by
  // zombified_piglin" and the group after it. A zombified piglin 1 block beside a blaze, both held
  // still (NoAI: the piglin's anger is still kept, in AngerTime).
  const setUp = async (): Promise<{ blazeId: number }> => {
    await h.wearIron();
    await h.give("iron_sword");
    await h.give("shield");
    const b = arena.at(0, 0, 2);
    await h.run(`summon minecraft:blaze ${b.x + 0.5} ${b.y} ${b.z + 0.5} {NoAI:1b,PersistenceRequired:1b}`);
    await summonArmed(h.run, `summon minecraft:zombified_piglin ${b.x + 1.5} ${b.y} ${b.z + 0.5} {NoAI:1b,PersistenceRequired:1b,equipment:{mainhand:{id:"minecraft:golden_sword",count:1}}}`);
    await eventually(() => ["blaze", "zombified_piglin"].every((n) => Object.values(arena.bot.entities).some((e) => e.name === n)), "the blaze and the piglin");
    // The newest: the bot may still list the last test's dead one.
    return { blazeId: Math.max(...Object.values(arena.bot.entities).filter((e) => e.name === "blaze").map((e) => e.id)) };
  };
  const piglinHurt = async (): Promise<string> => {
    const health = await arena.cmd("data get entity @e[type=minecraft:zombified_piglin,limit=1] Health");
    const anger = await arena.cmd("data get entity @e[type=minecraft:zombified_piglin,limit=1] AngerTime");
    return `${health.replace(/.*data: /, "health ")}, ${anger.includes("data:") ? anger.replace(/.*data: /, "anger ") : "no anger"}`;
  };

  // old3 (docs/phases/old3.md): since nm1 (the owner's word of 2026-12-07: no hit may touch a mob to spare that is not its
  // target) every bot.attack of the body makes a hit beside a mob to spare from a jump (neutralSwing.ts, under vanilla.ts's
  // bot.attack), so a "plain" hit sweeps nothing any more. The comparison is the hit without that rule: nm1's sweep half off
  // (NEUTRAL_SWING=crosshair, its own knob) for this test alone.
  test("plain full-charge hits on the blaze, for comparison (nm1's sweep rule off): the sweep hurts the piglin beside it", async () => {
    const { blazeId } = await setUp();
    const blaze = arena.bot.entities[blazeId];
    const sweep = neutralSwingKnobs.sweep;
    neutralSwingKnobs.sweep = false;
    try {
      for (let i = 0; i < 3; i++) {
        await arena.bot.lookAt(blaze.position.offset(0, 1, 0), true);
        arena.bot.attack(blaze);
        await new Promise((r) => setTimeout(r, 700));
      }
    } finally {
      neutralSwingKnobs.sweep = sweep;
    }
    const hurt = await piglinHurt();
    console.log("SWEEP plain:", hurt);
    assert.doesNotMatch(hurt, /health 20/, hurt);
  });

  test("mc.attack's own fight on a magma cube with a zombified piglin beside it (no shield): the hits come from a jump, the piglin untouched", async () => {
    await h.wearIron();
    await h.give("iron_sword");
    const c = arena.at(0, 0, 2);
    await h.run(`summon minecraft:magma_cube ${c.x + 0.5} ${c.y} ${c.z + 0.5} {NoAI:1b,PersistenceRequired:1b,Size:1}`);
    await summonArmed(h.run, `summon minecraft:zombified_piglin ${c.x + 1.5} ${c.y} ${c.z + 0.5} {NoAI:1b,PersistenceRequired:1b,equipment:{mainhand:{id:"minecraft:golden_sword",count:1}}}`);
    await eventually(() => ["magma_cube", "zombified_piglin"].every((n) => Object.values(arena.bot.entities).some((e) => e.name === n)), "the cube and the piglin");
    const cubeId = Math.max(...Object.values(arena.bot.entities).filter((e) => e.name === "magma_cube").map((e) => e.id));
    const result = await attack(arena.body.context(new AbortController().signal), cubeId, { timeoutMs: 15000, heal: false });
    const hurt = await piglinHurt();
    console.log("SWEEP cube:", JSON.stringify(result), hurt);
    assert.equal(result.killed, "magma_cube", JSON.stringify(result));
    assert.match(hurt, /health 20/, hurt);
  });

  test("fightWithShield on the blaze: the hits come from a jump, the piglin beside it untouched", async () => {
    const { blazeId } = await setUp();
    const result = await fightWithShield(arena.body.context(new AbortController().signal), blazeId, "iron_sword", 12000);
    const hurt = await piglinHurt();
    console.log("SWEEP shield:", JSON.stringify(result), hurt);
    assert.match(hurt, /health 20/, hurt);
    assert.match(result.text, /[1-9]\d* hits/, JSON.stringify(result));
  });
});

describe("the shield in mc.attack's own fight (5j, the user's rule)", () => {
  test("a blaze the sword cannot reach (the bot on a barrier pillar 5 high, no bow): mc.attack's own fight raises the shield at its fireballs, hardly a hit", async () => {
    await h.give("iron_sword");
    await h.give("shield");
    await readyShield(arena.bot);
    const base = arena.at(0, 0, 0);
    await h.fill({ x: base.x, y: base.y, z: base.z }, { x: base.x, y: base.y + 4, z: base.z }, "barrier");
    await h.run(`tp {bot} ${base.x + 0.5} ${base.y + 5} ${base.z + 0.5}`);
    await eventually(() => arena.bot.entity.onGround && arena.bot.entity.position.y >= base.y + 4.9, "on the pillar", 10000);
    const spot = arena.at(0, 5, 8);
    await h.run(`summon minecraft:blaze ${spot.x + 0.5} ${spot.y} ${spot.z + 0.5} {PersistenceRequired:1b}`);
    await eventually(() => Object.values(arena.bot.entities).some((e) => e.name === "blaze"), "the blaze");
    const blazeId = Math.max(...Object.values(arena.bot.entities).filter((e) => e.name === "blaze").map((e) => e.id));
    let raised = 0;
    let up = false;
    const watch = setInterval(() => {
      const now = !!arena.bot.usingHeldItem && arena.bot.heldItem?.name === "iron_sword";
      if (now && !up) raised += 1;
      up = now;
    }, 50);
    const timer = setInterval(() => {
      if (arena.bot.health < 9) void arena.cmd("effect give {bot} minecraft:instant_health 1 3 true");
    }, 200);
    // Called again when it gives up (out of reach for 8 s), as a program or the defend reflex does, for 25 s.
    const outcomes: string[] = [];
    const t0 = Date.now();
    const hurt = await damageDuring(async () => {
      while (Date.now() - t0 < 25000 && !outcomes.some((o) => o.startsWith("killed"))) {
        outcomes.push(
          await attack(arena.body.context(new AbortController().signal), blazeId, { timeoutMs: 25000 - (Date.now() - t0), heal: false }).then(
            (r) => `killed ${r.killed}`,
            (e) => String(e instanceof Error ? e.message : e).slice(0, 60)
          )
        );
      }
    });
    const outcome = outcomes.join(" | ");
    clearInterval(watch);
    clearInterval(timer);
    console.log("ATTACKGUARD", JSON.stringify(hurt), `raised ${raised}`, outcome);
    assert.ok(raised >= 1, `raised ${raised}: ${outcome}`);
    // Without the shield the same blaze hit 4 of 9 fireballs in 25 s (6.5 lost); a hit sets the bot alight (a hit a second).
    assert.ok(hurt.lost <= 5, `${JSON.stringify(hurt)}, raised ${raised}: ${outcome}`);
  });
});

describe("a flight's way back (5j)", () => {
  test("unarmed, zombies coming from the east, a wither skeleton beside the way back: the way back stops short of it, then the flight runs on past it to open ground (5j2)", async () => {
    // A passage walked in from the north (the way back), a niche beside it at z -6 with a wither
    // skeleton held still in it, and zombies along a corridor from the east. 5j n3: twice "went 12
    // blocks back the way it came; ... nearest wither_skeleton 0.8 blocks away", and dead.
    // 5j2 (docs/phases/5j2.md, the owner's question 153): 5j asked "never within 2.5 of it" of the whole flight. That held only
    // while the flight stood: on the line before 7s (d29cd2a5) the retreat's short leg went 0 blocks, the flight ended there, a
    // zombie came to 0.4 and hit the bot (18/20), and the standoff left it so for 20 s; since 7s (7869efe7) the test failed on
    // every line. The owner's rule (feedback-flee-first: 5r, 2026-11-18, "running through the mobs IS a way out", only the terrain
    // makes no way out; 2026-12-04 after z20e-s6, "never 0 blocks": the way back shut, another free way, else walls or a dig-in):
    // the way back along the trail still stops short of the wither skeleton (wayBack's 5j rule, wayBack.test.ts), and the flight
    // goes on from there (7s's switch after the stalled short leg, 20a's onwardAfterBack) over open ground, by the only way out:
    // the passage north past the niche (the corridor east ends shut at x 10).
    const fill = (a: { x: number; y: number; z: number }, b: { x: number; y: number; z: number }, block: string) => h.fill(a, b, block);
    await fill(arena.at(-6, 0, -11), arena.at(10, 3, 6), "stone");
    await fill(arena.at(0, 0, -11), arena.at(0, 1, 4), "air");
    await fill(arena.at(1, 0, -6), arena.at(1, 1, -6), "air");
    await fill(arena.at(1, 0, 4), arena.at(9, 1, 4), "air");
    await eventually(() => h.nameAt(arena.at(0, 0, -9)) === "air" && h.nameAt(arena.at(5, 0, 4)) === "air", "the passages");
    arena.body.reflexes.start();
    const ctx = arena.body.context(new AbortController().signal);
    await goTo(ctx, arena.at(0, 0, -10), { range: 0 });
    await goTo(ctx, arena.at(0, 0, 4), { range: 0 });
    const start = arena.bot.entity.position.clone();
    const w = arena.at(1, 0, -6);
    // bows2 (docs/phases/bows2.md): armed as a real one and proven, the owner's question 84 (bows1 kept it bare: NoAI, it never strikes; the way reads its kind, not its hand).
    await summonArmed(h.run, `summon minecraft:wither_skeleton ${w.x + 0.5} ${w.y} ${w.z + 0.5} {NoAI:1b,PersistenceRequired:1b}`);
    await eventually(() => Object.values(arena.bot.entities).some((e) => e.name === "wither_skeleton"), "the wither skeleton");
    const wither = Object.values(arena.bot.entities).find((e) => e.name === "wither_skeleton")!;
    let closest = Infinity;
    const track = setInterval(() => {
      closest = Math.min(closest, arena.bot.entity.position.distanceTo(wither.position));
    }, 50);
    const cursor = arena.body.events.cursor();
    try {
      for (const dx of [5, 7]) {
        const z = arena.at(dx, 0, 4);
        await h.run(`summon minecraft:zombie ${z.x + 0.5} ${z.y} ${z.z + 0.5} {PersistenceRequired:1b,active_effects:[{id:"minecraft:fire_resistance",duration:2000,amplifier:0},{id:"minecraft:slowness",duration:2000,amplifier:1}]}`);
      }
      await eventually(() => reflexes(cursor).some((e) => e.name === "flee"), "a flight", 25000);
    } finally {
      clearInterval(track);
      arena.body.reflexes.stop();
      await arena.body.reflexes.settled();
    }
    const flight = reflexes(cursor).find((e) => e.name === "flee")!.detail;
    const flights = JSON.stringify(reflexes(cursor).map((e) => `${e.name}: ${e.detail}`));
    const end = arena.bot.entity.position;
    const o = arena.at(0, 0, 0);
    const cell = { x: Math.floor(end.x) - o.x, z: Math.floor(end.z) - o.z };
    const zombies = Object.values(arena.bot.entities).filter((e) => e.name === "zombie" && e.isValid !== false);
    const nearestZombie = zombies.length ? Math.min(...zombies.map((e) => e.position.distanceTo(end))) : Infinity;
    console.log("WAYBACK", `closest to the wither skeleton ${closest.toFixed(1)}, moved ${end.distanceTo(start).toFixed(1)}, ended at (${cell.x}, ${cell.z}), nearest zombie ${nearestZombie.toFixed(1)}`, flights);
    // The way back along the trail stops short of it (5j): it went less than halfway to the niche (10 off).
    const back = /went (\d+) blocks back the way it came/.exec(flight);
    assert.ok(back && Number(back[1]) < 5, `the way back: ${flights}`);
    // Never "0 blocks" (the owner's 2026-12-04): on out of the passages onto the open floor, away from the zombies.
    assert.ok(end.distanceTo(start) >= 8, `moved ${end.distanceTo(start).toFixed(1)}: ${flights}`);
    assert.ok(cell.x < -6 || cell.x > 10 || cell.z < -11 || cell.z > 6, `still in the passages at (${cell.x}, ${cell.z}): ${flights}`);
    assert.ok(nearestZombie >= 8, `nearest zombie ${nearestZombie.toFixed(1)}: ${flights}`);
  });
});
