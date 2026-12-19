// 11z: where the prompt, the API reference, the packs and the mining give-up's hold say that lava lakes are found by
// mining at their depth, they also say that a lake seen before and kept comes first (the LAVA LAKE line), and that
// mc.stripMine and mc.exploreCave with want lava are met at once by one (z11f-s5 dug down for a lake 37 blocks from the
// one its eyes had kept). The words that say the lakes are found by mining stay as they were.
import assert from "node:assert/strict";
import { test } from "node:test";
import { ACTING } from "../apiReference";
import { MINE_ON_WORDS } from "../loop";
import { SYSTEM_PROMPT } from "../prompt";
import { shippedPacks } from "./library";

test("11z: the prompt's ore line: a lava lake seen before goes first, the mining rule as it was", () => {
  const facts = SYSTEM_PROMPT.split("\n").find((l) => l.startsWith("- Iron ore is most common round y 16")) ?? "";
  assert.ok(facts.includes("the lava lakes' tops at y -55 (a lake seen before goes first: the LAVA LAKE line). Ore and lava lakes are found by mining at their depth with mc.stripMine (the example below)"), facts);
});

test("11z: the API lines of mc.stripMine and mc.exploreCave: lava wanted, a lake seen before is found at once", () => {
  assert.match(ACTING.stripMine, /lava: true: stops one over the still lava of a lake for mc\.castPortal; one seen before: at once\)/);
  assert.match(ACTING.exploreCave, /lava: true: a lake to cast at, one seen before: at once\)/);
});

test("11z: the packs: obsidian (a lake seen comes first, named before the buckets, the calls dig for no other), caves (want lava met at once), nether (a lake seen before first)", () => {
  const library = shippedPacks();
  const obsidian = library.get("obsidian")!.text;
  assert.match(obsidian, /A lake for the cast is found as ore is, by mining at its depth in your own shafts and tunnels/, "the mining rule kept");
  assert.match(obsidian, /Lava seen before is a known place, not a guess, and comes first: .*a lake fit for the cast even before you carry its buckets, with what the cast still needs\), mc\.stripMine or mc\.exploreCave\(\{ want: \{ lava: true \} \}\) digs and explores for no other while one is kept within 160 blocks/);
  const caves = library.get("caves")!.text;
  assert.ok(caves.includes("A lava lake seen before comes first (the LAVA LAKE line): with one kept within 160 blocks, want lava is met at once (the call names it, mc.castPortal() goes there) and the call digs or explores only for the ore."), "caves");
  assert.ok(caves.includes("Ore and lava lakes are found by mining at their depth in your own shafts and tunnels"), "the mining rule kept");
  assert.match(library.get("nether")!.text, /the pack "obsidian" says where and how \(a lake seen before goes first: the LAVA LAKE line\)/);
});

test("11z: the hold's words on a mining give-up: a lava lake seen before comes first", () => {
  assert.match(MINE_ON_WORDS, /call it again to go on\)\. A lava lake seen before \(the LAVA LAKE line\) comes first: mc\.castPortal\(\) goes there itself\. Not a walk over the surface/);
});
