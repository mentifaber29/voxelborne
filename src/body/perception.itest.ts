// The perception profiles on the server (phase 5g): what open and vanilla let a program see, and
// what the bot hears and how far. Needs a running server (npm run server:up).
import assert from "node:assert/strict";
import { after, before, beforeEach, describe, test } from "node:test";
import { openArena, type Arena } from "./testing/arena";
import { arenaHelpers, eventually, sleep } from "./testing/helpers";
import { OPEN, VANILLA, observeAs, setPerception } from "./perception";
import { heardSounds, soundsKept } from "./hearing";
import { summonArmed } from "./testing/spawnHand";

let arena: Arena;
const h = arenaHelpers(() => arena);
const mc = () => arena.body.api();

before(async () => {
  arena = await openArena("SeeTestBot");
});

after(async () => {
  setPerception(arena.bot, OPEN);
  await arena?.reset().catch(() => undefined);
  await arena?.close();
});

beforeEach(async () => {
  setPerception(arena.bot, OPEN);
  await arena.reset();
});

/** A stone wall 3 blocks east of the bot, 5 wide and 4 high, as the client has it. */
async function wallEast(block = "stone"): Promise<void> {
  await h.fill(arena.at(3, 0, -2), arena.at(3, 3, 2), block);
  await eventually(() => [arena.at(3, 0, -2), arena.at(3, 3, 2), arena.at(3, 1, 0)].every((p) => h.nameAt(p) === block), `the ${block} wall at the client`);
}

describe("in sight only (vanilla)", () => {
  test("findBlocks and blockAt: an ore behind a stone wall is found by open, not by vanilla; behind glass by both", async () => {
    await h.setBlock(arena.at(6, 0, 0), "diamond_ore");
    await wallEast();
    const ore = arena.at(6, 0, 0);
    assert.equal(mc().findBlocks("diamond_ore").length, 1, "open sees through the wall");
    setPerception(arena.bot, VANILLA);
    assert.equal(mc().findBlocks("diamond_ore").length, 0, "vanilla does not");
    assert.equal(mc().blockAt(ore)?.name, "unseen");
    assert.equal(mc().blockAt(arena.at(3, 1, 0))?.name, "stone", "the wall itself is in sight");
    await wallEast("glass");
    await eventually(() => mc().findBlocks("diamond_ore").length === 1, "the ore through glass");
    assert.equal(mc().blockAt(ore)?.name, "diamond_ore");
  });

  test("nearbyEntities and the observation: a zombie behind the wall is listed by open only", async () => {
    await wallEast();
    const spot = arena.at(6, 0, 0);
    await h.run(`summon minecraft:zombie ${spot.x + 0.5} ${spot.y} ${spot.z + 0.5} {NoAI:1b,PersistenceRequired:1b}`);
    await eventually(() => mc().nearbyEntities({ name: "zombie" }).length === 1, "the zombie (open)");
    setPerception(arena.bot, VANILLA);
    assert.equal(mc().nearbyEntities({ name: "zombie" }).length, 0);
    const o = observeAs(arena.bot);
    assert.equal(o.entities.filter((e) => e.name === "zombie").length, 0);
    assert.equal(o.perception?.mode, "vanilla");
    assert.ok(o.f3 && o.f3.entities.loaded >= 1 && o.f3.entities.inSight === 0, JSON.stringify(o.f3));
    assert.ok(!o.blocks.some((b) => b.name === "diamond_ore"));
    await assert.rejects(mc().attack({ name: "zombie" }), /no zombie in sight/);
  });

  test("collect takes only ores in sight: none behind the wall, the one in the open", async () => {
    await h.give("iron_pickaxe");
    await h.setBlock(arena.at(6, 0, 0), "iron_ore");
    await wallEast();
    setPerception(arena.bot, VANILLA);
    await assert.rejects(mc().collect("iron_ore", 1, { maxDistance: 12 }), /no more in sight/);
    await h.setBlock(arena.at(-3, 0, 0), "iron_ore");
    const result = await mc().collect("iron_ore", 1, { maxDistance: 12 });
    assert.equal(result.mined, 1);
    assert.equal(h.nameAt(arena.at(6, 0, 0)), "iron_ore", "the one behind the wall is still there");
  });

  test("the pie chart counts a chest behind the wall, by its direction only", async () => {
    await h.setBlock(arena.at(6, 0, 0), "chest");
    await wallEast();
    setPerception(arena.bot, VANILLA);
    const o = observeAs(arena.bot);
    assert.equal(o.pieChart?.sectors.east, 1, JSON.stringify(o.pieChart));
    assert.equal(mc().findBlocks("chest").length, 0, "but it is not seen");
  });
});

describe("hearing", () => {
  test("a zombie's groan behind a wall is heard, with its direction", async () => {
    await wallEast();
    setPerception(arena.bot, VANILLA);
    const spot = arena.at(8, 0, 0);
    await h.run(`playsound minecraft:entity.zombie.ambient hostile @a ${spot.x} ${spot.y} ${spot.z} 1 1`);
    await eventually(() => heardSounds(arena.bot).some((s) => s.what === "zombie"), "the groan", 4000);
    const groan = heardSounds(arena.bot).find((s) => s.what === "zombie");
    assert.equal(groan?.direction, "east");
    assert.equal(groan?.distance, 10);
    assert.ok(observeAs(arena.bot).heard?.some((s) => s.what === "zombie"));
  });

  test("measured: how far a sound of each volume carries (the server sends within 16 blocks, times the volume above 1)", async () => {
    const o = arena.origin;
    const rows: string[] = [];
    // Straight up from the arena: open sky, nothing in between, in loaded chunks.
    for (const [volume, heard, unheard] of [
      [1, [12, 15], [17, 20]],
      [0.3, [12, 15], [17]],
      [2, [24, 31], [33]],
      [5, [60, 78], [82]]
    ] as Array<[number, number[], number[]]>) {
      for (const d of [...heard, ...unheard]) {
        const before = soundsKept(arena.bot).length;
        await h.run(`playsound minecraft:entity.creeper.primed hostile @a ${o.x + 0.5 + d} ${o.y} ${o.z + 0.5} ${volume} 1`);
        await sleep(700);
        const got = soundsKept(arena.bot).slice(before).some((s) => s.name === "entity.creeper.primed");
        rows.push(`volume ${volume} at ${d}: ${got ? "heard" : "not heard"}`);
        assert.equal(got, heard.includes(d), rows.join("; "));
      }
    }
    console.log(`hearing ranges: ${rows.join("; ")}`);
  });

  test("measured: mobs' own sounds: a zombie's groans within 16 blocks, none beyond", async () => {
    const o = arena.origin;
    const put = async (kind: string, d: number): Promise<void> => {
      // Those beyond the arena's walls stand on a barrier block each, east of it.
      await h.run(`setblock ${o.x + d} ${o.y - 1} ${o.z} minecraft:barrier`);
      await summonArmed(h.run, `summon minecraft:${kind} ${o.x + d + 0.5} ${o.y} ${o.z + 0.5} {NoAI:1b,PersistenceRequired:1b,Tags:["hear${kind}${d}"],active_effects:[{id:"minecraft:fire_resistance",duration:4000,amplifier:0}]}`);
    };
    const zombies = [8, 14, 18, 24];
    const ghasts = [60, 75, 95];
    for (const d of zombies) await put("zombie", d);
    for (const d of ghasts) await put("ghast", d);
    const start = soundsKept(arena.bot).length;
    const from = (what: string, d: number, since: number, event?: string) =>
      soundsKept(arena.bot).slice(since).filter((s) => s.name.startsWith(`entity.${what}.`) && (!event || s.name.endsWith(event)) && Math.abs(s.position.x - (o.x + d + 0.5)) < 2.5).length;
    await sleep(45_000);
    const groans = zombies.map((d) => `${d}: ${from("zombie", d, start)}`).join(", ");
    // Each death plays its sound once, at the mob: killed one by one.
    const deaths: string[] = [];
    const heardDeath: Record<string, boolean> = {};
    for (const [kind, d] of [...zombies.map((d) => ["zombie", d] as const), ...ghasts.map((d) => ["ghast", d] as const)]) {
      const before = soundsKept(arena.bot).length;
      await h.run(`kill @e[tag=hear${kind}${d}]`);
      await sleep(800);
      heardDeath[`${kind}${d}`] = from(kind, d, before, ".death") > 0;
      deaths.push(`${kind} ${d}: ${heardDeath[`${kind}${d}`] ? "heard" : "not heard"}`);
    }
    console.log(`mob sounds: groans in 45 s by distance ${groans}; deaths ${deaths.join(", ")}`);
    assert.ok(from("zombie", 8, start) + from("zombie", 14, start) > 0, groans);
    assert.equal(from("zombie", 18, start) + from("zombie", 24, start), 0, groans);
    // The deaths are printed, not checked: in three runs a death's sound came as a packet only some
    // of the times (a zombie's at 14 twice, at 8 never; a ghast's at 60 twice, at 75 once), never
    // from beyond the ranges below. Only that is checked.
    assert.ok(!heardDeath.zombie18 && !heardDeath.zombie24 && !heardDeath.ghast95, deaths.join(", "));
  });
});
