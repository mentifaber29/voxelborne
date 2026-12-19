// Round tower1 (docs/phases/tower1.md, endKit.ts): the End kit's brick mining leaves the end portal's place alone, and in the
// End's keep the throws keep the End's 192 as the kit and the gate count them (pillar.ts PILLAR_BLOCKS, of any kinds
// together). The cases are tobycm9-13's (6e1f0e28) at the portal room, 137.8 to 138.6 min: the junk reflex's throw at 8,267 s,
// the room's 2 stone bricks at 8,295 s, and the kit's bricks dug at the frames from (-1498, -5, 138). The server test is
// tower1.itest.ts. tower1b: the kit digs only from 16 short, and the gate takes fewer short (the owner's answer of 2026-12-16).
// tower1c: no brick at the portal where the pickaxes make the gate's way; a spare that makes it is made first.
import assert from "node:assert/strict";
import { test } from "node:test";
import { END_BLOCKS_NO_ARROWS, END_BLOCKS_SHORT_DUG, PORTAL_CLEAR, blocksToDig, blocksWayHolds, bricksAtPortal, byThePortal, endBlocksShortKnobs, endGateCheck, endKitNeeds, endKitPickaxeKnobs, endKitPortalKnobs, frameBoxOf, keepTowerBlocks, pickaxesWayHolds, spareMakesWay, towerBlocksIn, towerKeepKnobs, type EndKitView } from "./endKit";
import { junkSurplus } from "./junk";
import { ISLAND_GROUND, TOWER_RESERVE, endStoneHold, endStoneHoldKnobs, towerTakes, type EndStoneView } from "./endStoneHold";
import { PILLAR_BLOCKS } from "./pillar";
import { PLAIN, leastNeeded } from "./roomChoice";
import { plainNamesOf, reserveCheck, reservesOf, type ReserveView } from "./roomReserves";

/** tobycm9-13's frame ring: x -1503..-1499, z 136..140, y -6 (the twelve frames, no corners). */
const RING = [
  ...[-1502, -1501, -1500].flatMap((x) => [{ x, y: -6, z: 136 }, { x, y: -6, z: 140 }]),
  ...[137, 138, 139].flatMap((z) => [{ x: -1503, y: -6, z }, { x: -1499, y: -6, z }])
];

test("tower1: the frame ring's box and the portal's place round it, at any height", () => {
  assert.equal(endKitPortalKnobs.clear, true, "on by default");
  assert.equal(PORTAL_CLEAR, 2);
  assert.equal(frameBoxOf([]), null);
  const box = frameBoxOf(RING);
  assert.deepEqual(box, { minX: -1503, maxX: -1499, minZ: 136, maxZ: 140 });
  // The bricks the kit dug in the run: the step it stood on, the floor round the frames, the ceiling over the portal.
  for (const cell of [{ x: -1498, y: -6, z: 138 }, { x: -1498, y: -6, z: 139 }, { x: -1499, y: -2, z: 138 }, { x: -1499, y: -2, z: 139 }, { x: -1497, y: -2, z: 139 }, { x: -1499, y: -6, z: 133 + 1 }, { x: -1498, y: -6, z: 137 }]) {
    assert.equal(byThePortal(box!, cell), true, `(${cell.x}, ${cell.y}, ${cell.z}) is by the portal`);
  }
  // (-1499, -6, 133) is 3 off the ring's z 136: out of the place.
  assert.equal(byThePortal(box!, { x: -1499, y: -6, z: 133 }), false);
  assert.equal(byThePortal(box!, { x: -1496, y: -6, z: 138 }), false, "3 off the ring's x -1499");
  assert.equal(byThePortal(box!, { x: -1497, y: 30, z: 142 }), true, "the corner's column, high up");
  assert.equal(byThePortal(box!, { x: -1495.5, y: 0, z: 138.5 }), false);
  assert.equal(byThePortal(box!, { x: -1497.5, y: 0, z: 138.5 }), true, "a cell's position floored");
  assert.equal(byThePortal(box!, { x: -1496, y: 0, z: 138 }, 3), true, "the margin given");
});

test("tower1: the towers' blocks as the gate counts them, and a throw cut to keep them", () => {
  assert.equal(towerKeepKnobs.gateCount, true, "on by default");
  // The bricks count, dripstone, calcite, sandstone and mud do not.
  assert.equal(towerBlocksIn({ cobblestone: 178, stone_bricks: 2, mossy_stone_bricks: 1, dripstone_block: 5, calcite: 3, sandstone: 4, mud: 2, gravel: 6 }), 181);
  assert.ok(PILLAR_BLOCKS.includes("stone_bricks") && !PLAIN.includes("stone_bricks"), "the room's list has no bricks: the line's gap");
  // 8,267 s: what the junk reflex carried before its throw (297 of its plain blocks, 2 stone bricks beside).
  const carried = { cobblestone: 178, cobbled_deepslate: 10, netherrack: 71, andesite: 20, dripstone_block: 5, stone_bricks: 2, leaf_litter: 4 };
  const surplus = junkSurplus(carried, () => false, 192);
  const all = (list: ReadonlyArray<{ name: string; count: number }>, name: string): number => list.filter((s) => s.name === name).reduce((n, s) => n + s.count, 0);
  // The reflex's own list keeps 192 of its kinds (dripstone among them) and throws the rest.
  const thrown = (list: ReadonlyArray<{ name: string; count: number }>): Record<string, number> => Object.fromEntries(list.map((s) => [s.name, s.count]));
  const left = (list: ReadonlyArray<{ name: string; count: number }>): Record<string, number> => {
    const out: Record<string, number> = { ...carried };
    for (const s of list) out[s.name] -= s.count;
    return out;
  };
  const lineLeft = towerBlocksIn(left(surplus));
  const cut = keepTowerBlocks(carried, surplus, 192);
  const cutLeft = towerBlocksIn(left(cut));
  assert.ok(cutLeft >= 192, `the cut keeps the gate's 192 (${cutLeft}; ${JSON.stringify(thrown(cut))})`);
  assert.ok(towerBlocksIn(carried) - cutLeft > 0, "what lies above them still goes");
  assert.equal(cutLeft, Math.max(192, lineLeft), "never more kept than the gate's 192 or the line's");
  assert.equal(all(cut, "leaf_litter"), all(surplus, "leaf_litter"), "the spoil goes as before");
  // A throw at the keep's edge: 191 carried, nothing of the towers' blocks goes, the rest does.
  const edge = { cobblestone: 178, cobbled_deepslate: 4, netherrack: 7, stone_bricks: 2, oak_sapling: 1 };
  assert.deepEqual(keepTowerBlocks(edge, [{ name: "stone_bricks", count: 2 }, { name: "oak_sapling", count: 1 }], 192), [{ name: "oak_sapling", count: 1 }]);
  // 200 carried: 8 go, in the list's order.
  assert.deepEqual(keepTowerBlocks({ cobblestone: 190, netherrack: 10 }, [{ name: "netherrack", count: 10 }, { name: "cobblestone", count: 5 }], 192), [{ name: "netherrack", count: 8 }]);
  // Over 3 stacks, of any kinds: what lies above goes (283 carried, 91 above: all of both).
  assert.deepEqual(keepTowerBlocks({ cobblestone: 178, andesite: 20, diorite: 50, netherrack: 35 }, [{ name: "diorite", count: 50 }, { name: "netherrack", count: 35 }], 192), [{ name: "diorite", count: 50 }, { name: "netherrack", count: 35 }]);
});

const viewOf = (stacks: ReserveView["stacks"], more: Partial<ReserveView> = {}): ReserveView => ({ stacks, worn: [null, null, null, null, "shield"], dimension: "overworld", endRun: true, endKit: true, plainKept: 192, ...more });

test("tower1: the room's check keeps the gate's 192 in the End's keep: tobycm9-13's 2 stone bricks at 8,295 s", () => {
  // The inventory at 8,295 s (the gate's 191: 178 cobblestone, 4 cobbled deepslate, 7 netherrack, 2 stone bricks).
  const stacks = [
    { slot: 9, name: "cobblestone", count: 64 },
    { slot: 10, name: "cobblestone", count: 64 },
    { slot: 11, name: "cobblestone", count: 50 },
    { slot: 12, name: "cobbled_deepslate", count: 4 },
    { slot: 13, name: "netherrack", count: 7 },
    { slot: 14, name: "stone_bricks", count: 2 },
    { slot: 15, name: "oak_sapling", count: 1 },
    { slot: 16, name: "oak_door", count: 1 },
    { slot: 17, name: "spruce_door", count: 3 },
    { slot: 36, name: "iron_pickaxe", count: 1, uses: "132/250" },
    { slot: 37, name: "stone_pickaxe", count: 1, uses: "131/131" }
  ];
  const answer = { items: [{ item: "stone_bricks", count: 2 }, { item: "oak_sapling", count: 1 }, { item: "oak_door", count: 1 }], reason: "not needed" };
  const view = viewOf(stacks);
  assert.equal(plainNamesOf(view), PILLAR_BLOCKS);
  assert.equal(plainNamesOf({ endKit: false }), PLAIN, "before the stronghold: the room's own");
  const plain = reservesOf(view).find((r) => r.what === "plain blocks");
  assert.equal(plain?.carried, 191);
  const fix = reserveCheck(answer, view);
  assert.deepEqual(fix.answer.items.map((i) => i.item), ["oak_sapling", "oak_door"], "the bricks kept");
  assert.ok(fix.kept.some((k) => /^stone_bricks 2 \(plain blocks: 192 wanted, 191 carried\)/.test(k)), fix.kept.join(" / "));
  towerKeepKnobs.gateCount = false;
  try {
    const line = reserveCheck(answer, view);
    assert.deepEqual(line.answer.items.map((i) => i.item), ["stone_bricks", "oak_sapling", "oak_door"], "the line: thrown");
    assert.equal(reservesOf(view).find((r) => r.what === "plain blocks")?.carried, 189);
  } finally {
    towerKeepKnobs.gateCount = true;
  }
  // Above the 192 the bricks go as any block does.
  const more = viewOf([...stacks.filter((s) => s.slot !== 11), { slot: 11, name: "cobblestone", count: 64 }]);
  assert.deepEqual(reserveCheck(answer, more).answer.items.map((i) => i.item), ["stone_bricks", "oak_sapling", "oak_door"]);
});

test("tower1: the room's own throw in the End's keep: soul sand and the wart blocks are towers' blocks, not spoil", () => {
  const stacks = [
    { slot: 9, name: "soul_sand", count: 10 },
    { slot: 10, name: "cobblestone", count: 64 },
    { slot: 11, name: "cobblestone", count: 64 },
    { slot: 12, name: "cobblestone", count: 62 },
    { slot: 36, name: "iron_pickaxe", count: 1, uses: "200/250" },
    { slot: 37, name: "stone_pickaxe", count: 1, uses: "131/131" },
    { slot: 38, name: "stone_pickaxe", count: 1, uses: "20/131" }
  ];
  assert.equal(leastNeeded(stacks, 192)?.name, "soul_sand", "the line: spoil");
  const fix = leastNeeded(stacks, 192, undefined, PILLAR_BLOCKS);
  assert.equal(fix?.name, "stone_pickaxe", "the towers' 200 kept: a pickaxe beyond the kit's 2 goes first");
  assert.equal(fix?.slot, 38);
  // Above the keep the least wanted kind goes (the gate's list's last first).
  const above = [...stacks, { slot: 13, name: "mossy_stone_bricks", count: 20 }];
  assert.equal(leastNeeded(above, 192, undefined, PILLAR_BLOCKS)?.name, "mossy_stone_bricks");
});

test("tower1: the kit's count at the portal is the gate's (towerBlocksIn): 189 of 192 at tobycm9-13's portal", () => {
  const need = endKitNeeds({ carried: { cobblestone: 178, cobbled_deepslate: 4, netherrack: 7, gravel: 6 }, arrows: 2, pickaxes: [{ name: "iron_pickaxe", left: 0.53 }, { name: "stone_pickaxe", left: 1 }], food: 20, meals: 40 } as never);
  assert.equal(need.blocks, 189);
});

test("tower1, part two: the model's mc.collect of end stone waits while the towers' blocks carried reach the tallest tower left and 32", () => {
  assert.equal(endStoneHoldKnobs.hold, true, "on by default");
  assert.equal(TOWER_RESERVE, 32);
  // A tower as smashCrystal builds it: to a block under the top, the cover's 2.
  assert.equal(ISLAND_GROUND, 60);
  assert.equal(towerTakes(103, 60), 44);
  assert.equal(towerTakes(103, 62), 42);
  assert.equal(towerTakes(76, 62), 15);
  assert.equal(towerTakes(60, 62), 2, "from above the top: the cover alone");
  const ten = Array.from({ length: 10 }, () => ({ top: null }));
  const at = (carried: Record<string, number>, more: Partial<EndStoneView> = {}): string | null => endStoneHold({ endRun: true, inEnd: true, block: "end_stone", carried, open: ten, feetY: 62, ...more });
  // tobycm9-13's digs at 184, 123 and 122 carried (the tallest left 44 from the island's ground at 60: 76 and more wait).
  for (const carried of [{ cobblestone: 170, cobbled_deepslate: 4, netherrack: 7, stone_bricks: 3 }, { cobblestone: 112, netherrack: 7, cobbled_deepslate: 4 }, { cobblestone: 111, netherrack: 7, cobbled_deepslate: 4 }, { cobblestone: 76 }] as Record<string, number>[]) {
    const why = at(carried);
    assert.ok(why, JSON.stringify(carried));
    assert.match(why!, /^no end stone dug now: \d+ blocks for the towers carried, any kind of them builds a tower \(mc\.smashCrystal takes end stone first where carried\), and that is more than the tallest tower left takes from the island's ground \(44\) and 32 kept; use them first, dig end stone when fewer than 76 are left$/);
  }
  // Its dig at 75 (148.4 min, six crystals left), its digs after 150.6 min (0 to 26 carried), and g3-few-arrows' at 8.1 min
  // (24 cobblestone): they dig.
  for (const carried of [{ cobblestone: 64, netherrack: 7, cobbled_deepslate: 4 }, {}, { end_stone: 26 }, { cobblestone: 24 }] as Record<string, number>[]) assert.equal(at(carried), null, JSON.stringify(carried));
  // On a pillar's top or a tower the tower is reckoned from the ground all the same (smashCrystal's refusal and this one
  // never meet): 75 carried at y 100 digs; a foot lower than the ground counts from there.
  assert.equal(at({ cobblestone: 75 }, { feetY: 100 }), null);
  assert.ok(at({ cobblestone: 76 }, { feetY: 100 }));
  assert.equal(at({ cobblestone: 76 }, { feetY: 55 }), null);
  assert.ok(at({ cobblestone: 81 }, { feetY: 55 }));
  // g3-few-arrows at 2.9 min: 122 cobblestone, before its first tower: waits.
  assert.ok(at({ cobblestone: 122 }));
  // Lower pillars left: the tallest of them counts (79 from the ground: 20 and 32).
  assert.equal(at({ cobblestone: 51 }, { open: [{ top: 76 }, { top: 79 }] }), null);
  assert.ok(at({ cobblestone: 52 }, { open: [{ top: 76 }, { top: 79 }] }));
  // Not the End run, not in the End, not end stone, no crystal standing: as before.
  assert.equal(at({ cobblestone: 122 }, { endRun: false }), null);
  assert.equal(at({ cobblestone: 122 }, { inEnd: false }), null);
  assert.equal(at({ cobblestone: 122 }, { block: "obsidian" }), null);
  assert.equal(at({ cobblestone: 122 }, { open: [] }), null);
  assert.ok(at({ cobblestone: 122 }, { block: "minecraft:end_stone" }));
  // Dripstone, calcite and the like count for no tower.
  assert.equal(at({ cobblestone: 60, calcite: 30, dripstone_block: 30 }), null);
});

test("tower1b: the kit digs the towers' blocks only from 16 short, and the gate takes fewer short: tobycm9-13's 189", () => {
  assert.equal(endBlocksShortKnobs.from16, true, "on by default");
  assert.equal(END_BLOCKS_SHORT_DUG, 16);
  // The run's portal: 189 of 192 (the spare pickaxe's 3 out of them), no arrow: nothing dug, the gate's way of the blocks holds.
  const run = { cobblestone: 178, cobbled_deepslate: 4, netherrack: 7, arrow: 2, iron_pickaxe: 2, cooked_beef: 20 };
  const need = endKitNeeds({ pickaxes: [], carried: run, arrows: 2, food: 20 });
  assert.deepEqual([need.blocks, need.blocksWanted], [189, END_BLOCKS_NO_ARROWS]);
  assert.equal(blocksToDig(need.blocks, need.blocksWanted), 0, "3 short: none dug");
  assert.equal(endGateCheck({ pickaxes: [], carried: run, arrows: 2, food: 20 }).ways.blocks, true, "3 short: the blocks' way");
  // The border: 15 short is none, 16 short is all 16, more is all of it (to the 192, as before); with arrows nothing.
  assert.deepEqual([177, 176, 170, 100, 192, 250].map((b) => blocksToDig(b, END_BLOCKS_NO_ARROWS)), [0, 16, 22, 92, 0, 0]);
  assert.equal(blocksToDig(100, 0), 0, "the arrows' way wants no blocks");
  assert.deepEqual([177, 176, 191, 192].map(blocksWayHolds), [true, false, true, true]);
  // The gate at 176 still refuses with no other way, and names the 16 to the 192 (the words as before).
  const base = { stone_sword: 1, water_bucket: 1, cooked_beef: 12, stone_pickaxe: 1 };
  const stone = [{ name: "stone_pickaxe", left: 1, uses: 131 }];
  const at = (cobblestone: number) => endGateCheck({ pickaxes: stone, carried: { ...base, cobblestone }, arrows: 0, food: 20 });
  assert.deepEqual(at(177).missing, [], "15 short with one stone pickaxe: in");
  assert.equal(at(176).ways.blocks, false);
  assert.match(at(176).make[0], /16 blocks more: the stronghold's stone bricks, mc\.collect\("stone_bricks", 16\)/);
  // END_BLOCKS_SHORT=off: tower1's line, any shortfall dug and the gate at the full 192.
  endBlocksShortKnobs.from16 = false;
  try {
    assert.deepEqual([191, 177, 192].map((b) => blocksToDig(b, END_BLOCKS_NO_ARROWS)), [1, 15, 0]);
    assert.deepEqual([191, 192].map(blocksWayHolds), [false, true]);
    assert.equal(blocksToDig(need.blocks, need.blocksWanted), 3, "the line digs the run's 3");
  } finally {
    endBlocksShortKnobs.from16 = true;
  }
});

test("tower1c: no bricks at the portal where the pickaxes make the gate's way, the blocks short are the End's end stone", () => {
  assert.equal(endKitPickaxeKnobs.endStone, true, "on by default");
  type Picks = EndKitView["pickaxes"];
  const stone = { name: "stone_pickaxe", left: 1, uses: 131 };
  const worn = { name: "stone_pickaxe", left: 0.1, uses: 13 };
  const iron = { name: "iron_pickaxe", left: 1, uses: 250 };
  // 19k's third way, as the gate has it: 2 of stone (copper counted as stone) or 1 of iron or better, none worn.
  const cases: Array<[Picks, boolean]> = [
    [[], false],
    [[stone], false],
    [[stone, stone], true],
    [[stone, worn], false],
    [[iron], true],
    [[{ name: "diamond_pickaxe", left: 1 }], true],
    [[{ name: "copper_pickaxe", left: 1 }, stone], true],
    [[{ name: "wooden_pickaxe", left: 1 }, stone], false],
    [[{ name: "golden_pickaxe", left: 1 }, stone], false]
  ];
  const base = { stone_sword: 1, water_bucket: 1, cooked_beef: 12, cobblestone: 128 };
  for (const [pickaxes, way] of cases) {
    assert.equal(pickaxesWayHolds(pickaxes), way, JSON.stringify(pickaxes));
    assert.equal(endGateCheck({ pickaxes, carried: base, arrows: 0, food: 20 }).ways.pickaxes, way, `the gate's: ${JSON.stringify(pickaxes)}`);
  }
  // A spare made of what is carried makes the way: beside one of stone a stone one, beside none an iron one; never where it holds.
  assert.equal(spareMakesWay([stone], "stone_pickaxe"), true);
  assert.equal(spareMakesWay([], "stone_pickaxe"), false);
  assert.equal(spareMakesWay([], "iron_pickaxe"), true);
  assert.equal(spareMakesWay([stone, stone], "stone_pickaxe"), false, "the way holds already");
  // The owner's case: one pickaxe and its spare, 2 stacks (128) and no arrow: no brick at the portal; one alone: the 64 as before.
  const view = (pickaxes: Picks, carried: Record<string, number>, arrows = 0): EndKitView => ({ pickaxes, carried, arrows, food: 20 });
  assert.equal(bricksAtPortal(view([stone, stone], base)), 0, "a pickaxe and its spare: the 64 are the End's end stone");
  assert.equal(bricksAtPortal(view([iron], base)), 0, "one of iron: the gate's way too");
  assert.equal(bricksAtPortal(view([stone], base)), 64, "one of stone and no spare: the bricks as before");
  assert.equal(bricksAtPortal(view([stone, worn], base)), 64, "a worn one is no spare");
  assert.equal(bricksAtPortal(view([], base)), 64);
  assert.equal(bricksAtPortal(view([stone], { ...base, cobblestone: 180 })), 0, "12 short: tower1b's none");
  assert.equal(bricksAtPortal(view([stone], { ...base, bow: 1, arrow: 32 }, 32)), 0, "the arrows' way: none wanted");
  endKitPickaxeKnobs.endStone = false;
  try {
    assert.equal(bricksAtPortal(view([stone, stone], base)), 64, "END_KIT_PICKAXE_WAY=off: tower1b's line, the 64 mined");
    assert.equal(bricksAtPortal(view([iron], base)), 64);
  } finally {
    endKitPickaxeKnobs.endStone = true;
  }
});
