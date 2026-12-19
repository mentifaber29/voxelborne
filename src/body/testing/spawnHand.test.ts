// Round bows1 (docs/phases/bows1.md): the hand a drill's summon gives a mob (spawnHand.ts). Round bows2 (docs/phases/bows2.md):
// the piglin's crossbow (the owner's question 89), the main hand put in beside a helmet, and summonArmed's reading of the hand
// back from the server (here against a scripted server).
import assert from "node:assert/strict";
import { test } from "node:test";
import { armed, armSummon, handToProve, parseSummon, proveHands, spawnHand, spawnHandKnobs, summonArmed, testCount, unproven } from "./spawnHand";

const BOW = `equipment:{mainhand:{id:"minecraft:bow",count:1}}`;

test("bows1: the spawn's weapon by kind, none for a kind with none; bows2: the piglin's crossbow", () => {
  assert.equal(spawnHand("skeleton"), BOW);
  assert.equal(spawnHand("parched"), BOW);
  assert.equal(spawnHand("wither_skeleton"), `equipment:{mainhand:{id:"minecraft:stone_sword",count:1}}`);
  assert.equal(spawnHand("piglin_brute"), `equipment:{mainhand:{id:"minecraft:golden_axe",count:1}}`);
  assert.equal(spawnHand("zombified_piglin"), `equipment:{mainhand:{id:"minecraft:golden_sword",count:1}}`);
  assert.equal(spawnHand("zombie"), "");
  assert.equal(spawnHand("drowned"), "");
  assert.equal(spawnHand("piglin"), `equipment:{mainhand:{id:"minecraft:crossbow",count:1}}`);
  assert.equal(spawnHand("piglin", "minecraft:golden_sword"), `equipment:{mainhand:{id:"minecraft:golden_sword",count:1}}`);
  assert.equal(spawnHand("drowned", "trident"), `equipment:{mainhand:{id:"minecraft:trident",count:1}}`);
});

test("bows1: armed adds the hand into the summon's compound, and leaves a compound with its own main hand; bows2: beside a helmet", () => {
  assert.equal(armed("skeleton", "{PersistenceRequired:1b}"), `{PersistenceRequired:1b,${BOW}}`);
  assert.equal(armed("skeleton", `{PersistenceRequired:1b,Tags:["a","b"]}`), `{PersistenceRequired:1b,Tags:["a","b"],${BOW}}`);
  assert.equal(armed("skeleton", ""), `{${BOW}}`);
  assert.equal(armed("skeleton", "{}"), `{${BOW}}`);
  assert.equal(armed("zombie", "{PersistenceRequired:1b,IsBaby:0b}"), "{PersistenceRequired:1b,IsBaby:0b}");
  assert.equal(armed("zombie", ""), "");
  const own = `{PersistenceRequired:1b,equipment:{mainhand:{id:"minecraft:iron_sword",count:1}}}`;
  assert.equal(armed("skeleton", own), own);
  // bows2: before, a compound with a helmet only kept its skeleton bare.
  assert.equal(
    armed("skeleton", `{PersistenceRequired:1b,equipment:{head:{id:"minecraft:carved_pumpkin",count:1}}}`),
    `{PersistenceRequired:1b,equipment:{mainhand:{id:"minecraft:bow",count:1},head:{id:"minecraft:carved_pumpkin",count:1}}}`
  );
  assert.equal(armed("skeleton", `{equipment:{}}`), `{equipment:{mainhand:{id:"minecraft:bow",count:1}}}`);
  assert.equal(armed("piglin", "{IsImmuneToZombification:1b}", "crossbow"), `{IsImmuneToZombification:1b,equipment:{mainhand:{id:"minecraft:crossbow",count:1}}}`);
  assert.equal(armed("piglin", "{IsImmuneToZombification:1b}"), `{IsImmuneToZombification:1b,equipment:{mainhand:{id:"minecraft:crossbow",count:1}}}`);
  assert.throws(() => armed("skeleton", "PersistenceRequired:1b"));
});

test("bows1: SPAWN_HAND=off gives no hand (the drills before bows1); bows2: and proves none", async () => {
  const was = spawnHandKnobs.on;
  spawnHandKnobs.on = false;
  try {
    assert.equal(spawnHand("skeleton"), "");
    assert.equal(armed("skeleton", "{PersistenceRequired:1b}"), "{PersistenceRequired:1b}");
    assert.equal(armed("piglin", "{IsImmuneToZombification:1b}", "crossbow"), "{IsImmuneToZombification:1b}");
    const sent: string[] = [];
    const out = await summonArmed(async (c) => (sent.push(c), "Summoned new Skeleton"), "summon minecraft:skeleton 1 2 3 {NoAI:1b}");
    assert.equal(out, "Summoned new Skeleton");
    assert.deepEqual(sent, ["summon minecraft:skeleton 1 2 3 {NoAI:1b}"]);
  } finally {
    spawnHandKnobs.on = was;
  }
});

test("bows2: a summon command's parts, with and without an execute before it, a place, an NBT", () => {
  assert.deepEqual(parseSummon("summon minecraft:skeleton 1.5 64 -3.5 {PersistenceRequired:1b}"), { prefix: "", kind: "skeleton", at: "1.5 64 -3.5", nbt: "{PersistenceRequired:1b}" });
  assert.deepEqual(parseSummon("execute in minecraft:the_nether run summon minecraft:wither_skeleton ~ ~1 ~-2"), { prefix: "execute in minecraft:the_nether run ", kind: "wither_skeleton", at: "~ ~1 ~-2", nbt: "" });
  assert.deepEqual(parseSummon("summon piglin"), { prefix: "", kind: "piglin", at: null, nbt: "" });
  assert.deepEqual(parseSummon(`summon minecraft:zombie {NoAI:1b, Tags:["a b"]}`), { prefix: "", kind: "zombie", at: null, nbt: `{NoAI:1b, Tags:["a b"]}` });
  assert.equal(parseSummon("kill @e[type=minecraft:skeleton]"), null);
});

test("bows2: armSummon gives the hand in the NBT, keeps a summon without NBT for the game's own gear, but a piglin's dice made explicit", () => {
  assert.equal(armSummon("summon minecraft:skeleton 1 2 3 {NoAI:1b}").command, `summon minecraft:skeleton 1 2 3 {NoAI:1b,${BOW}}`);
  assert.equal(armSummon("summon minecraft:skeleton 1 2 3").command, "summon minecraft:skeleton 1 2 3");
  assert.equal(armSummon("summon minecraft:wither_skeleton 1 2 3").command, "summon minecraft:wither_skeleton 1 2 3");
  assert.equal(armSummon("summon minecraft:piglin 1 2 3").command, `summon minecraft:piglin 1 2 3 {equipment:{mainhand:{id:"minecraft:crossbow",count:1}}}`);
  assert.equal(armSummon("summon minecraft:piglin 1 2 3", "golden_sword").command, `summon minecraft:piglin 1 2 3 {equipment:{mainhand:{id:"minecraft:golden_sword",count:1}}}`);
  assert.equal(armSummon("summon minecraft:zombie 1 2 3 {NoAI:1b}").command, "summon minecraft:zombie 1 2 3 {NoAI:1b}");
  assert.equal(armSummon("summon minecraft:zombie 1 2 3").command, "summon minecraft:zombie 1 2 3");
  assert.equal(armSummon("summon minecraft:drowned 1 2 3 {IsBaby:0b}", "trident").command, `summon minecraft:drowned 1 2 3 {IsBaby:0b,equipment:{mainhand:{id:"minecraft:trident",count:1}}}`);
  const own = `execute in minecraft:the_nether run summon minecraft:wither_skeleton 1 2 3 {equipment:{mainhand:{id:"minecraft:stone_sword",count:1}}}`;
  assert.equal(armSummon(own).command, own);
  assert.throws(() => armSummon("setblock 1 2 3 stone"));
});

test("bows2: the hand to prove: the NBT's own, the one named, the kind's, none", () => {
  assert.equal(handToProve(parseSummon(`summon minecraft:drowned 1 2 3 {equipment:{mainhand:{id:"minecraft:trident",count:1}}}`)!), "trident");
  assert.equal(handToProve(parseSummon("summon minecraft:skeleton 1 2 3")!), "bow");
  assert.equal(handToProve(parseSummon("summon minecraft:piglin 1 2 3 {}")!, "golden_sword"), "golden_sword");
  assert.equal(handToProve(parseSummon("summon minecraft:zombie 1 2 3")!), null);
  assert.equal(handToProve(parseSummon("summon minecraft:blaze 1 2 3 {NoAI:1b}")!), null);
});

test("bows2: testCount reads execute if entity's reply", () => {
  assert.equal(testCount("Test passed, count: 3"), 3);
  assert.equal(testCount("Test passed"), 1);
  assert.equal(testCount("Test failed"), 0);
});

/** A scripted server: every command logged, each answered by the first rule that matches it. */
function server(rules: Array<[RegExp, string]>): { run: (c: string) => Promise<string>; sent: string[] } {
  const sent: string[] = [];
  return {
    sent,
    run: async (c: string) => {
      sent.push(c);
      for (const [re, out] of rules) if (re.test(c)) return out;
      return "";
    }
  };
}

test("bows2: summonArmed sends the armed summon and reads the hand back at its spot, in its dimension", async () => {
  const s = server([
    [/ summon /, "Summoned new Wither Skeleton"],
    [/ as @e/, "Test passed"]
  ]);
  const out = await summonArmed(s.run, "execute in minecraft:the_nether run summon minecraft:wither_skeleton 1.5 60 -2.5 {PersistenceRequired:1b}");
  assert.equal(out, "Summoned new Wither Skeleton");
  assert.deepEqual(s.sent, [
    `execute in minecraft:the_nether run summon minecraft:wither_skeleton 1.5 60 -2.5 {PersistenceRequired:1b,equipment:{mainhand:{id:"minecraft:stone_sword",count:1}}}`,
    `execute in minecraft:the_nether run execute positioned 1.5 60 -2.5 as @e[type=minecraft:wither_skeleton,distance=..2,sort=nearest,limit=1] if entity @s[nbt={equipment:{mainhand:{id:"minecraft:stone_sword"}}}]`
  ]);
});

test("bows2: summonArmed throws with the mob's hand when the server left it bare or gave another", async () => {
  const bare = server([
    [/^summon /, "Summoned new Skeleton"],
    [/ as @e/, "Test failed"],
    [/if entity @e\[type=minecraft:skeleton,distance=\.\.2,sort=nearest,limit=1\]$/, "Test passed, count: 1"],
    [/data get entity/, "Found no elements matching equipment.mainhand.id"]
  ]);
  await assert.rejects(summonArmed(bare.run, `summon minecraft:skeleton 1 2 3 {HandItems:[{id:"minecraft:bow",count:1},{}]}`), /a skeleton summoned by the drill holds nothing, not its bow/);
  const other = server([
    [/^summon /, "Summoned new Piglin"],
    [/ as @e/, "Test failed"],
    [/if entity @e\[type=minecraft:piglin,distance=\.\.2,sort=nearest,limit=1\]$/, "Test passed, count: 1"],
    [/data get entity/, `Piglin has the following entity data: "minecraft:golden_sword"`]
  ]);
  await assert.rejects(summonArmed(other.run, "summon minecraft:piglin 1 2 3"), /a piglin summoned by the drill holds golden_sword, not its crossbow/);
});

test("bows2: no mob at the spot or no summon is said as unproven, not thrown; a kind with no hand to prove is not read", async () => {
  const before = unproven.length;
  const away = server([
    [/^summon /, "Summoned new Skeleton"],
    [/ as @e/, "Test failed"],
    [/if entity/, "Test failed"]
  ]);
  await summonArmed(away.run, "summon minecraft:skeleton 1 2 3");
  const failed = server([[/^summon /, "Unable to summon entity"]]);
  assert.equal(await summonArmed(failed.run, "summon minecraft:skeleton 1 2 3"), "Unable to summon entity");
  assert.equal(failed.sent.length, 1);
  assert.equal(unproven.length, before + 2);
  const zombie = server([[/^summon /, "Summoned new Zombie"]]);
  await summonArmed(zombie.run, "summon minecraft:zombie 1 2 3 {NoAI:1b}");
  assert.deepEqual(zombie.sent, ["summon minecraft:zombie 1 2 3 {NoAI:1b}"]);
});

test("bows2: proveHands reads a hand given by item replace: all hold it, or how many do not", async () => {
  const ok = server([
    [/nbt=!/, "Test failed"],
    [/if entity/, "Test passed, count: 2"]
  ]);
  await proveHands(ok.run, "@e[type=minecraft:skeleton,tag=t]", "minecraft:bow");
  assert.deepEqual(ok.sent, ["execute if entity @e[type=minecraft:skeleton,tag=t]", `execute if entity @e[type=minecraft:skeleton,tag=t,nbt=!{equipment:{mainhand:{id:"minecraft:bow"}}}]`]);
  const one = server([
    [/nbt=!/, "Test passed, count: 1"],
    [/if entity/, "Test passed, count: 2"]
  ]);
  await assert.rejects(proveHands(one.run, "@e[type=minecraft:skeleton,tag=t]", "bow"), /1 of 2 mobs of @e\[type=minecraft:skeleton,tag=t\] hold no bow/);
  await assert.rejects(proveHands(one.run, "@s", "bow"), /not an @e/);
});
