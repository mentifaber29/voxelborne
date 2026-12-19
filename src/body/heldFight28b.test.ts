// Round 28b (docs/phases/28b.md), the pure parts: part 1, the shield fight at a striker that holds the flight's walls (heldCell.ts
// heldFightFoe); part 2, a fire in a flight's walls punched out, not cut for (wallFire.ts fireKeepsFlightWalls, wallsGoingUp).
import assert from "node:assert/strict";
import { test } from "node:test";
import type { Bot } from "mineflayer";
import { shieldKind } from "./shield";
import { HELD_FIGHTS, HELD_FIGHT_MS, heldFightFoe, type HeldPlace } from "./heldCell";
import { fireCutsReaction, fireKeepsFlightWalls, wallsGoingUp, wallsGoingUpOf } from "./wallFire";

interface Foe {
  id: number;
  kind: string;
  spare: boolean;
  place: HeldPlace | null;
  distance: number;
}

const foe = (id: number, name: string, place: HeldPlace | null, distance: number, spare = false): Foe => ({ id, kind: shieldKind({ name }), spare, place, distance });

// z28f (snap-c8d85c7e, 154.764 min): knocked from (-403, 60, -596) to (-402, 60, -596) by the blaze's fireball, the walls planned
// anew round it ("5 to place"); #25609 at (-401.8, 60, -595.4) in the bot's own cell, #25597 at (-402.6, 60, -595.5) in the west
// cell (-403, 60, -596), #25598 at (-401.6, 60, -596.2) a cell south, and the blaze #25599 2.4 off west.
const z28f = (): Foe[] => [foe(25597, "wither_skeleton", "cell", 0.8), foe(25598, "wither_skeleton", "cell", 0.7), foe(25609, "wither_skeleton", "own", 0.5), foe(25599, "blaze", "near", 2.4)];

test("28b: z28f's three wither skeletons in the walls' cells and its own: the one in its own cell first, the shield fight", () => {
  assert.equal(shieldKind({ name: "wither_skeleton" }), "melee");
  assert.equal(heldFightFoe(z28f(), { shield: true, fights: 0 }, true)?.id, 25609);
  // then the nearer one in a cell, then the other
  assert.equal(heldFightFoe(z28f().filter((f) => f.id !== 25609), { shield: true, fights: 1 }, true)?.id, 25598);
  assert.equal(heldFightFoe(z28f().filter((f) => f.id === 25597 || f.id === 25599), { shield: true, fights: 2 }, true)?.id, 25597);
  assert.equal(HELD_FIGHTS, 3);
  assert.ok(HELD_FIGHT_MS >= 5000 && HELD_FIGHT_MS <= 10000);
});

test("28b: the line (knob off), no shield in the off hand, the fights used up: the walls as before", () => {
  assert.equal(heldFightFoe(z28f(), { shield: true, fights: 0 }, false), null, "the line: 8n's hits with the block");
  assert.equal(heldFightFoe(z28f(), { shield: false, fights: 0 }, true), null, "no shield, no melee against Nether mobs (the owner, 2026-12-06)");
  assert.equal(heldFightFoe(z28f(), { shield: true, fights: HELD_FIGHTS }, true), null, "HELD_FIGHTS in one walls, then the walls");
});

test("28b: only the shield rule's strikers with a place: a blaze, a zombie (22e's own way), a calm mob to spare, a far one are none", () => {
  assert.equal(heldFightFoe([foe(1, "blaze", "own", 0.5)], { shield: true, fights: 0 }, true), null, "a blaze is fought by the walls' own fight at hand");
  assert.equal(heldFightFoe([foe(1, "zombie", "cell", 0.8)], { shield: true, fights: 0 }, true), null, "the zombie kind: 22e's strike out (heldCell.ts heldFirst)");
  assert.equal(heldFightFoe([foe(1, "zombified_piglin", "cell", 0.8, true)], { shield: true, fights: 0 }, true), null, "26c: a calm one to spare");
  assert.equal(heldFightFoe([foe(1, "wither_skeleton", null, 3.6)], { shield: true, fights: 0 }, true), null, "beyond WALLS_BEYOND and in no cell");
  assert.equal(heldFightFoe([foe(1, "piglin_brute", "near", 2.2)], { shield: true, fights: 0 }, true), null, "an axe's kind: not the shield's fight");
  assert.equal(heldFightFoe([foe(1, "wither_skeleton", "near", 2.2), foe(2, "wither_skeleton", "cell", 1.4)], { shield: true, fights: 0 }, true)?.id, 2, "a cell before at hand");
  assert.equal(heldFightFoe([foe(1, "wither_skeleton", "near", 2.2)], { shield: true, fights: 0 }, true)?.id, 1);
});

test("28b part 2: a fire leaves a flight's walls under way uncut; every other reaction as before", () => {
  assert.equal(fireKeepsFlightWalls(true, true, true), true);
  assert.equal(fireKeepsFlightWalls(true, false, true), false, "a flight's walk, no walls: out of the fire as ever");
  assert.equal(fireKeepsFlightWalls(false, true, true), false, "a break-off's walls (not a flight): the cut as before, 10e's among many blazes aside");
  assert.equal(fireKeepsFlightWalls(true, true, false), false, "the line");
  // 10e's own exception stays as it was.
  assert.equal(fireCutsReaction("break_off", true), false);
  assert.equal(fireCutsReaction("flee_group", false), true);
});

test("28b part 2: the walls marked as under way while bunker runs, nested and through a throw", async () => {
  const bot = {} as Bot;
  assert.equal(wallsGoingUpOf(bot), false);
  await wallsGoingUp(bot, async () => {
    assert.equal(wallsGoingUpOf(bot), true);
    await wallsGoingUp(bot, async () => assert.equal(wallsGoingUpOf(bot), true));
    assert.equal(wallsGoingUpOf(bot), true, "the outer walls still under way");
  });
  assert.equal(wallsGoingUpOf(bot), false);
  await assert.rejects(wallsGoingUp(bot, async () => {
    throw new Error("cut");
  }));
  assert.equal(wallsGoingUpOf(bot), false);
});
