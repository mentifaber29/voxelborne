// Round 8r, a new golden helmet in the Nether (the owner's word, 2026-11-23: "if anything he should get a new one in
// the Nether from gold nuggets ... if before finding the warped forest he already has none left, he should get a new
// one; if he is already in the forest farming pearls, he should not make a new one, but quickly finish the pearls and
// go back"), without a server: the status's kit line (earlyGear.ts kitWords, netherGoldWords) in the Nether with the
// golden helmet worn out or gone, unchanged elsewhere and for the other pieces; the nether pack's line.
// z4b-s2: the golden helmet from 97 to 1 % in the pearl hunt's 65 minutes, broken at 205.4 min, no gold carried; the
// line said only "golden_helmet 1 % left: a new one needs 5 gold_ingot (0 carried)".
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { NETHER_GOLD_FIRST, NETHER_GOLD_RULE, kitWords, netherGoldWords, type GearView } from "./earlyGear";
import { netherGoldKnobs } from "./netherGold";

// 15a: these pin the line's words (8r's "no new one in the pearl hunt", 11s's first job); the owner's word of 2026-11-30 (a gold
// piece always worn in the Nether) and its words are netherGold15a.test.ts's.
netherGoldKnobs.piece = "off";

const KIT_ON = { head: "golden_helmet", torso: "iron_chestplate", legs: "iron_leggings", feet: "iron_boots" };
function view(carried: Record<string, number>, more: Partial<GearView> = {}): GearView {
  return { worn: { ...KIT_ON }, offHand: "shield", carried, tableNear: false, free: 4, wornLeft: { head: 0.9, torso: 0.9, legs: 0.9, feet: 0.9 }, pickaxes: [{ name: "stone_pickaxe", left: 0.8 }, { name: "stone_pickaxe", left: 1 }], dimension: "the_nether", ...more };
}
const allOf = (v: GearView): Record<string, number> => {
  const all = { ...v.carried };
  for (const w of Object.values(v.worn)) if (w) all[w] = (all[w] ?? 0) + 1;
  if (v.offHand) all[v.offHand] = (all[v.offHand] ?? 0) + 1;
  return all;
};
const words = (v: GearView): string | null => kitWords(v, allOf(v));
/** The Nether kit z4b-s2 carried: no gold, wood for a table. */
const CARRIED = { stone_sword: 1, oak_log: 8, cooked_beef: 20, iron_helmet: 1, netherrack: 40 };

test("8r: the owner's rule in a few words: nether gold, the crafts, only before the pearl hunt, in the forest already finish the pearls", () => {
  assert.match(NETHER_GOLD_RULE, /^gold from nether_gold_ore \(any pickaxe; 2 to 6 gold_nugget a block, 9 an ingot, 45 a helmet: mc\.craft\("gold_ingot", 5\), then mc\.craft\("golden_helmet"\) at a crafting table\)/);
  assert.match(NETHER_GOLD_RULE, /only before the pearl hunt in the warped forest; in the forest for pearls already, no new one: finish them, then back \(or make it before the rods\)$/);
  assert.ok(NETHER_GOLD_RULE.length < 320, `short: ${NETHER_GOLD_RULE.length}`);
});

test("8r: in the Nether the golden helmet worn out (z4b-s2 at 1 %), no gold: the 7p words as before, then the owner's rule", () => {
  const v = view(CARRIED, { wornLeft: { ...view({}).wornLeft, head: 0.01 } });
  const line = words(v);
  assert.equal(
    line,
    `Kit wearing out (the body makes these again itself when it can): golden_helmet 1 % left: a new one needs 5 gold_ingot (0 carried). A new golden helmet in the Nether (0 gold_ingot, 0 gold_nugget carried): ${NETHER_GOLD_RULE}.`
  );
  // Nuggets and ingots carried are counted in the words; under 5 ingots it is still the rule.
  const some = words(view({ ...CARRIED, gold_ingot: 2, gold_nugget: 13 }, { wornLeft: { head: 0.1 } }));
  assert.match(some ?? "", /golden_helmet 10 % left: a new one needs 5 gold_ingot \(2 carried\)\. A new golden helmet in the Nether \(2 gold_ingot, 13 gold_nugget carried\): gold from nether_gold_ore/);
});

test("8r: in the Nether the golden helmet gone (none worn nor carried): its own sentence, the iron one worn or the head bare (11s: the first job)", () => {
  // z4b-s2 after 205.4 min: the body put on the carried iron helmet (early_gear, 207.9). 11s, the owner's word
  // (2026-11-27): the arrival without one (no gold needed for the way in) reads the same: its gold is the first job.
  const { iron_helmet: _carried, ...rest } = CARRIED;
  const iron = view(rest, { worn: { ...KIT_ON, head: "iron_helmet" } });
  assert.equal(words(iron), `No golden helmet in the Nether (piglins attack anyone wearing no gold: keep away from them until it is on; 0 gold_ingot, 0 gold_nugget carried, 0 of 5 ingots' worth): ${NETHER_GOLD_FIRST}.`);
  assert.match(NETHER_GOLD_FIRST, /^the first job here, before the fortress or the pearls: nether_gold_ore near you \(in the netherrack; any pickaxe, 2 to 6 gold_nugget a block, mc\.mine takes its vein\) until 45 nuggets' worth with what you carry \(9 an ingot\); the body then makes the ingots and the helmet itself \(a crafting table carried, or wood for one\) and puts it on\. In the warped forest for pearls already: none, finish them, then back$/);
  // The head bare, nuggets carried: counted in ingots' worth.
  const bare = view({ ...CARRIED, gold_nugget: 30 }, { worn: { ...KIT_ON, head: null }, wornLeft: { torso: 0.9 } });
  assert.match(words(bare) ?? "", /^No golden helmet in the Nether \(piglins attack anyone wearing no gold: keep away from them until it is on; 0 gold_ingot, 30 gold_nugget carried, 3 of 5 ingots' worth\): the first job here/);
  // Raw gold carried: said, to smelt (not counted: it wants a furnace).
  assert.match(words(view({ ...rest, raw_gold: 2, gold_nugget: 9 }, { worn: { ...KIT_ON, head: "iron_helmet" } })) ?? "", /; 0 gold_ingot, 9 gold_nugget carried, 2 raw_gold \(smelt it: an ingot each\), 1 of 5 ingots' worth\): the first job here/);
  // 5 ingots carried, or the nuggets for them: the body makes it (goldHelmetPlan), the craft said as the other way.
  const ingots = view({ ...rest, gold_ingot: 5 }, { worn: { ...KIT_ON, head: "iron_helmet" } });
  assert.equal(words(ingots), "No golden helmet in the Nether (piglins attack anyone wearing no gold: keep away from them until it is on; 5 gold_ingot, 0 gold_nugget carried, 5 of 5 ingots' worth): the body makes it itself between programs (a crafting table carried, or wood for one), or mc.craft(\"golden_helmet\") at a crafting table.");
  const nuggets = view({ ...rest, gold_ingot: 1, gold_nugget: 40 }, { worn: { ...KIT_ON, head: "iron_helmet" } });
  assert.match(words(nuggets) ?? "", /1 gold_ingot, 40 gold_nugget carried, 5 of 5 ingots' worth\): the body makes it itself between programs \(a crafting table carried, or wood for one\), or mc\.craft\("gold_ingot", 4\) of the nuggets, then mc\.craft\("golden_helmet"\) at a crafting table\.$/);
  // One carried: the body puts it on (7v headStep), nothing to say.
  assert.equal(words(view({ ...rest, golden_helmet: 1 }, { worn: { ...KIT_ON, head: "iron_helmet" } })), null);
  // With another worn piece wearing out, both: the 7p line first, then this.
  const both = words(view(rest, { worn: { ...KIT_ON, head: "iron_helmet" }, wornLeft: { head: 0.9, feet: 0.05 } }));
  assert.match(both ?? "", /^Kit wearing out \(the body makes these again itself when it can\): iron_boots 5 % left: a new one needs 4 iron_ingot \(0 carried\)\. No golden helmet in the Nether /);
});

test("8r: in the Nether nothing new while the golden helmet holds, has a spare, or the body makes it again itself (5 ingots)", () => {
  assert.equal(words(view(CARRIED)), null, "worn at 90 %");
  assert.equal(netherGoldWords(view(CARRIED, { wornLeft: { head: 0.2 } })), null, "at the 20 % mark: not worn out yet");
  // A new one made by the rule and carried (the old one worn until it breaks, then the body puts the new one on, 7v
  // headStep): said so, no rule, not "needs 5 gold_ingot" again; outside the Nether as before.
  const spare = view({ ...CARRIED, golden_helmet: 1 }, { wornLeft: { head: 0.05 } });
  assert.equal(words(spare), "Kit wearing out (the body makes these again itself when it can): golden_helmet 5 % left: a new one carried (the body puts it on when this one breaks).");
  assert.equal(words({ ...spare, dimension: "overworld" }), "Kit wearing out (the body makes these again itself when it can): golden_helmet 5 % left: a new one needs 5 gold_ingot (0 carried).");
  // 5 gold ingots and wood for a table: the body makes it again itself (7p), no line at all.
  assert.equal(words(view({ ...CARRIED, gold_ingot: 5 }, { wornLeft: { head: 0.05 } })), null);
  // 5 ingots but no table to hand: the 7p words as before (a crafting table and a free slot), no rule.
  const noTable = view({ cooked_beef: 20, gold_ingot: 5 }, { wornLeft: { head: 0.05 } });
  assert.equal(words(noTable), "Kit wearing out (the body makes these again itself when it can): golden_helmet 5 % left: a new one needs 5 gold_ingot (5 carried), a crafting table and a free slot.");
});

test("8r: outside the Nether the words are as before: the overworld, the End, a nether portal, no world", () => {
  for (const dimension of ["overworld", "the_end", undefined]) {
    const worn = view(CARRIED, { dimension, wornLeft: { head: 0.14 } });
    assert.equal(words(worn), "Kit wearing out (the body makes these again itself when it can): golden_helmet 14 % left: a new one needs 5 gold_ingot (0 carried).", String(dimension));
    // No golden helmet at all (the iron one worn): nothing said.
    const { iron_helmet: _c, ...rest } = CARRIED;
    assert.equal(words(view(rest, { dimension, worn: { ...KIT_ON, head: "iron_helmet" } })), null, String(dimension));
  }
  // In a nether portal in the overworld (the head's rule holds there, 7v): still no Nether words.
  assert.equal(netherGoldWords({ ...view({}, { dimension: "overworld", worn: { ...KIT_ON, head: "iron_helmet" } }), ...{ inPortal: true } }), null);
  // The raw name the server gives is read as the Nether too.
  assert.match(netherGoldWords(view({}, { dimension: "minecraft:the_nether", worn: { ...KIT_ON, head: null } })) ?? "", /^No golden helmet in the Nether/);
});

test("8r: other pieces' words are unchanged in the Nether", () => {
  const v = view({ iron_ingot: 1, raw_iron: 3, ...CARRIED }, { wornLeft: { head: 0.9, torso: 0.1, feet: 0.05 }, pickaxes: [{ name: "iron_pickaxe", left: 0.3 }] });
  const line = words(v) ?? "";
  assert.match(line, /^Kit wearing out \(the body makes these again itself when it can\): iron_chestplate 10 % left: a new one needs 8 iron_ingot \(1 carried, smelt raw_iron \(3 carried\)\); iron_boots 5 % left: a new one needs 4 iron_ingot \(1 carried, smelt raw_iron \(3 carried\)\); one pickaxe \(iron_pickaxe, 30 %\), no spare: /);
  assert.doesNotMatch(line, /golden|nether_gold/);
  const chain = view(CARRIED, { worn: { ...KIT_ON, torso: "chainmail_chestplate" }, wornLeft: { torso: 0.05 } });
  assert.equal(words(chain), "Kit wearing out (the body makes these again itself when it can): chainmail_chestplate 5 % left: no crafting table makes one, wear another chestplate.");
});

test("8r: the nether pack says the owner's rule where the golden helmet is described (11s: the line opens with its new way)", () => {
  const text = fs.readFileSync(path.join(__dirname, "..", "..", "packs", "nether.md"), "utf8");
  const line = text.split("\n").find((l) => l.startsWith("- The golden helmet (piglins")) ?? "";
  assert.match(line, /Worn out or gone in the Nether, make a new one there of nether gold only before the pearl hunt in the warped forest \(mc\.craft\("gold_ingot", 5\) of 45 nuggets, then mc\.craft\("golden_helmet"\) at a crafting table; the body wears it\); already in the forest for pearls, no new one \(the owner's rule\): finish the pearls and go back \(9g: or, with the rods still to get, make it then, before the search goes on\)\./);
  // 11s, the owner's word (2026-11-27): out of the way in, not made in the overworld; the Nether's first job without one.
  assert.match(line, /^- The golden helmet \(piglins other than brutes leave its wearer alone\) is no part of the way in, and no gold is mined or searched for it in the overworld \(the owner's word\)/);
  assert.match(line, /In the Nether without one it is the first job, before the fortress or the pearls: nether_gold_ore near the arrival/);
});
