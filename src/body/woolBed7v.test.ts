// Round 7v, the bed of mixed wool (the owner's word, 2026-11-22: z1y-s7 on server 7 carried 2 white_wool,
// 1 black_wool and 37 birch planks and made no bed at night), without a server: the wool's plan (woolDye.ts), the
// bed's makings with it (nightBed.ts), and the words when it cannot be done.
import assert from "node:assert/strict";
import { test } from "node:test";
import { NIGHT_FROM, NIGHT_TO } from "./bed";
import { bedMakings } from "./nightBed";
import { BED_NIGHT_FROM, BED_NIGHT_TO, bedWoolLine, woolFor, woolWords } from "./woolDye";

/** z1y-s7's wool and wood at nightfall (9.6 min). */
const Z1Y_S7 = { white_wool: 2, black_wool: 1, birch_planks: 37, stone_pickaxe: 1, stone_sword: 1 };

test("7v: mixed wool, no dye nor bone: no bed (as on the line); a bone, bone meal, white dye or a lily of the valley: the black one dyed white", () => {
  assert.deepEqual(woolFor(Z1Y_S7), { wool: null });
  assert.equal(bedMakings(Z1Y_S7, false), null);
  assert.deepEqual(woolFor({ ...Z1Y_S7, bone: 1 }).dye, { wool: "white_wool", dye: "white_dye", from: ["black_wool"], dyeToMake: 1, boneMealToMake: 1 });
  assert.deepEqual(woolFor({ ...Z1Y_S7, bone_meal: 2 }).dye, { wool: "white_wool", dye: "white_dye", from: ["black_wool"], dyeToMake: 1, boneMealToMake: 0 });
  assert.deepEqual(woolFor({ ...Z1Y_S7, white_dye: 1 }).dye, { wool: "white_wool", dye: "white_dye", from: ["black_wool"], dyeToMake: 0, boneMealToMake: 0 });
  assert.deepEqual(woolFor({ ...Z1Y_S7, lily_of_the_valley: 1 }).dye, { wool: "white_wool", dye: "white_dye", from: ["black_wool"], dyeToMake: 1, boneMealToMake: 0 });
  // The bed's makings with it: the table made of the birch, the white bed.
  const makings = bedMakings({ ...Z1Y_S7, bone: 1 }, false);
  assert.ok(makings);
  assert.equal(makings.bed, "white_bed");
  assert.equal(makings.table, "made");
  assert.deepEqual(makings.dye?.from, ["black_wool"]);
});

test("7v: the colour of the most wool whose dye is there; any colour's own dye; the fewest of a colour dyed first; 3 of one colour as before", () => {
  // 2 red and 1 white: red with a red dye; with a bone only, white (2 dyed, a bone's 3 bone meal).
  assert.deepEqual(woolFor({ red_wool: 2, white_wool: 1, red_dye: 1 }).dye, { wool: "red_wool", dye: "red_dye", from: ["white_wool"], dyeToMake: 0, boneMealToMake: 0 });
  assert.deepEqual(woolFor({ red_wool: 2, white_wool: 1, bone: 1 }).dye, { wool: "white_wool", dye: "white_dye", from: ["red_wool", "red_wool"], dyeToMake: 2, boneMealToMake: 2 });
  // One each of three: white with two dyes, the others in turn.
  assert.deepEqual(woolFor({ white_wool: 1, black_wool: 1, red_wool: 1, bone: 1 }).dye?.from, ["black_wool", "red_wool"]);
  // No wool of the dye's colour at all: three dyed.
  assert.deepEqual(woolFor({ black_wool: 1, red_wool: 1, blue_wool: 1, lime_dye: 3 }).dye, { wool: "lime_wool", dye: "lime_dye", from: ["black_wool", "blue_wool", "red_wool"], dyeToMake: 0, boneMealToMake: 0 });
  // Not enough dye: none.
  assert.deepEqual(woolFor({ red_wool: 1, white_wool: 1, black_wool: 1, white_dye: 1 }), { wool: null });
  // Fewer than 3 wool in all: dye does not help.
  assert.deepEqual(woolFor({ white_wool: 2, bone: 5 }), { wool: null });
  // 3 of one colour: no dye, the makings as before (no dye key).
  assert.deepEqual(woolFor({ white_wool: 3, black_wool: 1, bone: 1 }), { wool: "white_wool" });
  assert.deepEqual(bedMakings({ white_wool: 3, oak_planks: 3 }, true), { wool: "white_wool", bed: "white_bed", logs: [], table: "near" });
});

test("7v: the words when the wool makes no bed: what is carried and what would do it; none when it can or there is no wool", () => {
  assert.equal(woolWords(Z1Y_S7), "2 white_wool and 1 black_wool: a bed wants 3 wool of one colour: one more white sheep, or a bone (bone meal, white dye) to dye the black_wool white");
  assert.equal(woolWords({ red_wool: 2, white_wool: 1 }), "2 red_wool and 1 white_wool: a bed wants 3 wool of one colour: one more red sheep, or a red_dye to dye the white_wool red");
  assert.equal(woolWords({ white_wool: 1, black_wool: 1, red_wool: 1 }), "1 white_wool, 1 black_wool and 1 red_wool: a bed wants 3 wool of one colour: 2 more white sheep, or 2 white dye (a bone makes 3 bone meal, a white dye each) to dye the black_wool and red_wool white");
  assert.equal(woolWords({ white_wool: 2 }), "2 white_wool: a bed wants 3 wool of one colour: one more white sheep");
  assert.equal(woolWords({ ...Z1Y_S7, bone: 1 }), null, "the body dyes it");
  assert.equal(woolWords({ white_wool: 3 }), null);
  assert.equal(woolWords({ oak_planks: 3 }), null);
});

test("7v: the observation's Bed line at night in the overworld only, not with a bed carried", () => {
  assert.equal(bedWoolLine(Z1Y_S7, "overworld", 14000), "Bed: 2 white_wool and 1 black_wool: a bed wants 3 wool of one colour: one more white sheep, or a bone (bone meal, white dye) to dye the black_wool white; the body then makes the bed and sleeps itself.");
  assert.equal(bedWoolLine(Z1Y_S7, "overworld", 6000), null, "by day");
  assert.equal(bedWoolLine(Z1Y_S7, "overworld", 24000 + 14000), bedWoolLine(Z1Y_S7, "overworld", 14000), "the day count wraps");
  assert.equal(bedWoolLine(Z1Y_S7, "the_nether", 14000), null);
  assert.equal(bedWoolLine({ ...Z1Y_S7, red_bed: 1 }, "overworld", 14000), null);
  assert.equal(BED_NIGHT_FROM, NIGHT_FROM);
  assert.equal(BED_NIGHT_TO, NIGHT_TO);
});
