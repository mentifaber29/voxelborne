// Round shield2 (docs/phases/shield2.md): the guard's shield as a reaction takes the bot (reflexes.ts shieldBeside). A shield the
// guard holds up as fight_shooters is chosen stays up, and the fight takes it as it begins (shieldHoldKnobs on); lowered for the
// fight to raise it again (a fresh use, the shield's 5 ticks again) with the knob off, the line 01b60278; every other reaction as
// before.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { guardAtReaction, shieldHoldKnobs } from "./shield";

test("shield2: the guard's shield is kept for fight_shooters with the knob on, lowered with it off", () => {
  assert.equal(shieldHoldKnobs.on, true, "on by default (the fix)");
  assert.equal(guardAtReaction("fight_shooters", true), "keep");
  assert.equal(guardAtReaction("fight_shooters", false), "end");
});

test("shield2: every other reaction that keeps no guard beside it lowers the guard's shield as before", () => {
  for (const reaction of ["flee", "flee_group", "hit_back", "shoot_ghast", "escape_lava", "take_cover", "creeper_blast", "defend"]) {
    assert.equal(guardAtReaction(reaction, true), "end", reaction);
    assert.equal(guardAtReaction(reaction, false), "end", reaction);
  }
});

test("shield2: shieldBeside lowers the guard's shield only where guardAtReaction says end; fightShooters takes it as it begins", () => {
  const reflexes = readFileSync(join(__dirname, "reflexes.ts"), "utf8");
  assert.match(reflexes, /if \(reaction !== "guard" && guardAtReaction\(reaction\) === "end"\) endGuard\(bot\);/);
  const fight = readFileSync(join(__dirname, "shooterFight.ts"), "utf8");
  const start = fight.indexOf("export async function fightShooters(");
  const take = fight.indexOf("takeGuardShield(bot);", start);
  const firstRaise = fight.indexOf("bot.activateItem(true)", start);
  assert.ok(start >= 0 && take > start && take < firstRaise, "takeGuardShield before the fight's first raise");
});
