// Round 25b, part two (docs/phases/25b.md, magmaFight.ts): the fight on a magma floor goes on. The decisions are pure: the magma's
// cut spares the defend, off_magma waits for a fight at hand (a blow within 3 s, a medium or big cube in the cube fight's reach)
// at most FIGHT_WAIT_MS, and the fight sneaks on the magma while it stands. z25e's numbers: the medium cube (size 2) 4.7 off when
// the defend began, 2.3 to 1.2 off through off_magma's 5 blows; touchRadius(2) + 2 = 3.65 (reflexes.ts CUBE_FIGHT_FROM).
import assert from "node:assert/strict";
import { test } from "node:test";
import type { Bot } from "mineflayer";
import { touchRadius } from "./cubeFight";
import { FIGHT_WAIT_GAP_MS, FIGHT_WAIT_MS, fightAtHand, fightSneakHeld, holdFightSneak, magmaCutSpares, magmaFightHold, releaseFightSneak, sneakFits, STRUCK_MS, type MagmaFightView } from "./magmaFight";

const REACH = touchRadius(2) + 2;
const view = (more: Partial<MagmaFightView> = {}): MagmaFightView => ({ armed: true, fighting: false, sealed: false, low: false, struck: null, cubes: [], ...more });

test("25b magma fight: the magma's cut spares the defend (knob on), the line cuts it; other reactions as before", () => {
  assert.equal(magmaCutSpares("defend", false, true), true);
  assert.equal(magmaCutSpares("defend", false, false), false, "the line: z25e's defend 'stopped: standing on magma'");
  for (const name of ["off_magma", "free_head", "cook", undefined]) assert.equal(magmaCutSpares(name, false, true), false, String(name));
});

test("25b magma fight (the review's red, magmaWalls12y rep 6): at low health no fight holds off_magma, the cut spares no defend", () => {
  // Rep 6: flee_group found no way out (25.5 s), off_magma began at 26.1 and was cut at 26.4 and 27.1 for "a medium magma cube
  // 3.1 blocks away", "flee: health 4/20 with magma_cube 3.3 blocks away" at 27.7, dead at 31.3.
  const rep6 = view({ cubes: [{ size: 2, distance: 3.1, reach: REACH }] });
  assert.match(fightAtHand(rep6)!, /a medium magma cube 3.1 blocks away/, "above the mark: the fight first");
  assert.equal(fightAtHand({ ...rep6, low: true }), null, "at or under fleeAt: no fight at hand, off_magma walks");
  assert.equal(fightAtHand(view({ low: true, struck: { name: "magma_cube", distance: 2.3, msAgo: 400 } })), null, "a blow at low health: no fight either");
  assert.equal(magmaCutSpares("defend", true, true), false, "the defend at low health: the magma cuts it as before 25b");
});

test("25b magma fight: a fight at hand: a blow within 3 s, or a medium or big cube in the cube fight's reach", () => {
  assert.equal(fightAtHand(view()), null, "nothing about");
  assert.match(fightAtHand(view({ struck: { name: "magma_cube", distance: 2.3, msAgo: 400 } }))!, /magma_cube 2.3 blocks away struck the bot/, "z25e's first blow in off_magma");
  assert.equal(fightAtHand(view({ struck: { name: "magma_cube", distance: 2.3, msAgo: STRUCK_MS } })), null, "3 s on: over");
  assert.match(fightAtHand(view({ cubes: [{ size: 2, distance: 3.3, reach: REACH }] }))!, /a medium magma cube 3.3 blocks away/);
  assert.equal(fightAtHand(view({ cubes: [{ size: 2, distance: 4.7, reach: REACH }] })), null, "z25e's cube at the defend's start: beyond the cube fight's reach");
  assert.equal(fightAtHand(view({ cubes: [{ size: 1, distance: 1.0, reach: touchRadius(1) + 2 }] })), null, "a small one is let be (12o)");
  assert.match(fightAtHand(view({ cubes: [{ size: 4, distance: 4.0, reach: touchRadius(4) + 2 }] }))!, /a big magma cube/);
  const near = view({ struck: { name: "magma_cube", distance: 2.3, msAgo: 400 }, cubes: [{ size: 2, distance: 2.3, reach: REACH }] });
  assert.equal(fightAtHand({ ...near, armed: false }), null, "unarmed: no fight (the reflexes' own `armed`)");
  assert.equal(fightAtHand({ ...near, fighting: true }), null, "the program's own fight");
  assert.equal(fightAtHand({ ...near, sealed: true }), null, "walled in");
});

test("25b magma fight: off_magma waits FIGHT_WAIT_MS at most for the fight at hand, a new wait after a gap", () => {
  let wait = { since: 0, seen: 0 };
  const look = (atHand: boolean, now: number): boolean => {
    const { held, ...w } = magmaFightHold(atHand, wait, now);
    wait = w;
    return held;
  };
  assert.equal(look(false, 1000), false, "none at hand: off_magma as before");
  assert.equal(look(true, 2000), true, "the first look: held");
  for (let t = 2250; t < 2000 + FIGHT_WAIT_MS; t += 250) assert.equal(look(true, t), true, `a tick at ${t}`);
  assert.equal(look(true, 2000 + FIGHT_WAIT_MS), false, "no fight began in time: off_magma goes");
  assert.equal(look(true, 2000 + FIGHT_WAIT_MS + 250), false, "and stays free while the wait goes on");
  const later = 2000 + FIGHT_WAIT_MS + 250 + FIGHT_WAIT_GAP_MS + 1;
  assert.equal(look(true, later), true, "a look after a gap: a new wait");
  assert.equal(look(false, later + 250), false);
  assert.deepEqual(wait, { since: 0, seen: 0 }, "none at hand ends the wait");
});

test("25b magma fight: the sneak fits standing on the magma, not stepping, not off it", () => {
  assert.equal(sneakFits(true, false), true);
  assert.equal(sneakFits(true, true), false, "a step or a jump: no sneak (a third of a walk)");
  assert.equal(sneakFits(false, false), false);
});

/** A bot of the physics tick and the controls only, standing on a magma block (or not), for the hold. */
function fakeBot(onMagma: () => boolean): Bot & { tick(): void } {
  const controls: Record<string, boolean> = {};
  const listeners: Array<() => void> = [];
  const bot = {
    entity: { onGround: true, position: { x: 0.5, y: 65, z: 0.5, offset: (x: number, y: number, z: number) => ({ x: 0.5 + x, y: 65 + y, z: 0.5 + z, floored: () => ({ x: 0 + x, y: 65 + y, z: 0 + z }) }), floored: () => ({ x: 0, y: 65, z: 0 }) } },
    blockAt: (p: { y: number }) => (p.y < 65 && p.y >= 64 && onMagma() ? { name: "magma_block", boundingBox: "block" } : p.y < 65 && p.y >= 64 ? { name: "netherrack", boundingBox: "block" } : { name: "air", boundingBox: "empty" }),
    getControlState: (c: string) => !!controls[c],
    setControlState: (c: string, v: boolean) => void (controls[c] = v),
    on: (e: string, f: () => void) => void (e === "physicsTick" && listeners.push(f)),
    removeListener: (e: string, f: () => void) => {
      const i = listeners.indexOf(f);
      if (i >= 0) listeners.splice(i, 1);
    },
    tick: () => listeners.forEach((f) => f())
  };
  return bot as unknown as Bot & { tick(): void };
}

test("25b magma fight: the hold sneaks on the magma while standing, lets go to step and off it, and at the release", () => {
  let magma = true;
  const bot = fakeBot(() => magma);
  holdFightSneak(bot);
  holdFightSneak(bot);
  assert.equal(fightSneakHeld(bot), true);
  bot.tick();
  assert.equal(bot.getControlState("sneak"), true, "standing on the magma: sneaking");
  bot.setControlState("forward", true);
  bot.tick();
  assert.equal(bot.getControlState("sneak"), false, "a step: let go");
  bot.setControlState("forward", false);
  bot.tick();
  assert.equal(bot.getControlState("sneak"), true);
  magma = false;
  bot.tick();
  assert.equal(bot.getControlState("sneak"), false, "off the magma: let go");
  magma = true;
  bot.tick();
  releaseFightSneak(bot);
  assert.equal(bot.getControlState("sneak"), false, "the release lets it go");
  assert.equal(fightSneakHeld(bot), false);
  bot.setControlState("sneak", true);
  releaseFightSneak(bot);
  assert.equal(bot.getControlState("sneak"), true, "a sneak the hold did not set is not touched");
});
