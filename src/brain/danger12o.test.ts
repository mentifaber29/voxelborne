// 12o, the owner's word (2026-11-27, z11j-s4): danger in the Nether (lava, a fall, mobs, a basalt delta's magma cubes, a
// ghast) is no reason to leave it, nor to go back through its portal: walk out of the dangerous area and search on; the
// smallest magma cubes let be. The words the model reads: the system prompt's scare line (11w's, extended) and the pack
// "nether".
import assert from "node:assert/strict";
import { test } from "node:test";
import { shippedPacks } from "./packs/library";
import { SYSTEM_PROMPT, TEAM_SYSTEM_PROMPT } from "./prompt";

test("12o the system prompt: a scare or danger, a basalt delta too, changes no plan and is no reason to leave the Nether; walk out of the area", () => {
  for (const prompt of [SYSTEM_PROMPT, TEAM_SYSTEM_PROMPT]) {
    assert.ok(prompt.includes("A scare or danger (lava, a fall, a fight, a basalt delta) changes no plan and is no reason to leave the Nether: heal, walk out of the dangerous area and go on."));
    assert.equal(prompt.split("changes no plan").length - 1, 1, "said once (11w's line extended, not doubled)");
  }
});

test("12o the pack nether: danger no reason to leave, the same portal leads back to the same place, the delta walked out of, the smallest cubes let be", () => {
  const nether = shippedPacks().packs.find((p) => p.id === "nether");
  assert.ok(nether);
  const text = nether.text;
  assert.match(text, /- Danger is no reason to leave the Nether \(the owner's word\): lava, a fall, mobs, a basalt delta's magma cubes, a ghast\. Leave the dangerous area on foot and search on; do not go back through the portal because it is dangerous: it and any new portal within about 128 blocks of its overworld side lead back into the same place/);
  assert.match(text, /A basalt delta \(basalt and blackstone floors, magma blocks, lava pools, magma cubes; the fog grey-violet\) is walked out of, not searched through: mc\.findFortress turns its legs toward the ground beyond it in sight/);
  assert.match(text, /Big and medium magma cubes it fights in melee/);
  assert.match(text, /The smallest it lets be \(the owner's word: one hit of anything kills one, they drop no magma cream; a blow of theirs takes 1\.1 in iron, 2\.5 bare, and pushes 1\.4 blocks as any mob's\): no fight, no chase, no cut of your program for them; one that strikes the bot is struck once where it stands and the program goes on; one at hand whose push would carry the bot over a deadly edge is fought as before\./);
  assert.doesNotMatch(text, /Magma cubes it fights in melee to the end, the splits too/, "the old rule gone");
});
